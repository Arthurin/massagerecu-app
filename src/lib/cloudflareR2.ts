import crypto from "crypto";
import { createLogger } from "@/lib/logger";

const logger = createLogger("cloudflare.r2");

export type UploadInvoicePdfToR2Input = {
  fileName: string;
  pdfBytes: Uint8Array | Buffer;
  keyPrefix?: string;
};

export type UploadInvoicePdfToR2Result = {
  bucket: string;
  key: string;
  etag: string | null;
  objectUrl: string | null;
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement manquante: ${name}`);
  }
  return value.trim();
}

function sanitizeFileName(fileName: string): string {
  const sanitized = fileName
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  if (!sanitized) {
    return "facture.pdf";
  }

  return sanitized.toLowerCase().endsWith(".pdf")
    ? sanitized
    : `${sanitized}.pdf`;
}

function normalizePrefix(prefix: string): string {
  return prefix.replace(/^\/+|\/+$/g, "");
}

function toAmzDate(now: Date): { amzDate: string; shortDate: string } {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const hours = String(now.getUTCHours()).padStart(2, "0");
  const minutes = String(now.getUTCMinutes()).padStart(2, "0");
  const seconds = String(now.getUTCSeconds()).padStart(2, "0");
  const shortDate = `${year}${month}${day}`;
  const amzDate = `${shortDate}T${hours}${minutes}${seconds}Z`;

  return {
    amzDate,
    shortDate,
  };
}

function sha256Hex(input: Buffer | string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function hmacSha256(key: Buffer | string, input: string): Buffer {
  return crypto.createHmac("sha256", key).update(input).digest();
}

function getSigningKey(
  secretAccessKey: string,
  shortDate: string,
  region: string,
  service: string,
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, shortDate);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function encodeObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function parseR2ErrorResponse(status: number, body: string): string {
  const compactBody = body.replace(/\s+/g, " ").trim();

  if (status === 403) {
    return "Acces refuse par Cloudflare R2 (403). Verifie les permissions du token (Object Read/Write) et le bucket cible.";
  }
  if (status === 404) {
    return "Bucket Cloudflare R2 introuvable (404). Verifie CLOUDFLARE_R2_BUCKET_NAME et CLOUDFLARE_R2_ACCOUNT_ID.";
  }
  if (status === 401) {
    return "Authentification Cloudflare R2 invalide (401). Verifie CLOUDFLARE_R2_ACCESS_KEY_ID et CLOUDFLARE_R2_SECRET_ACCESS_KEY.";
  }

  return `Upload R2 echoue (HTTP ${status}): ${compactBody || "Aucun detail"}`;
}

export async function uploadInvoicePdfToR2(
  input: UploadInvoicePdfToR2Input,
): Promise<UploadInvoicePdfToR2Result> {
  const accountId = requiredEnv("CLOUDFLARE_R2_ACCOUNT_ID");
  const accessKeyId = requiredEnv("CLOUDFLARE_R2_ACCESS_KEY_ID");
  const secretAccessKey = requiredEnv("CLOUDFLARE_R2_SECRET_ACCESS_KEY");
  const bucket = requiredEnv("CLOUDFLARE_R2_BUCKET_NAME");
  const region = process.env.CLOUDFLARE_R2_REGION?.trim() || "auto";
  const prefix = normalizePrefix(
    input.keyPrefix?.trim() ||
      process.env.CLOUDFLARE_R2_INVOICES_PREFIX?.trim() ||
      "invoices",
  );

  const safeName = sanitizeFileName(input.fileName);
  const key = prefix ? `${prefix}/${safeName}` : safeName;
  const encodedKey = encodeObjectKey(key);

  const fileBytes = Buffer.isBuffer(input.pdfBytes)
    ? input.pdfBytes
    : Buffer.from(input.pdfBytes);

  const endpoint =
    process.env.CLOUDFLARE_R2_ENDPOINT?.trim() ||
    `https://${accountId}.r2.cloudflarestorage.com`;
  const endpointWithoutTrailingSlash = endpoint.replace(/\/+$/, "");
  const url = `${endpointWithoutTrailingSlash}/${bucket}/${encodedKey}`;
  const host = new URL(endpointWithoutTrailingSlash).host;

  const now = new Date();
  const { amzDate, shortDate } = toAmzDate(now);
  const payloadHash = sha256Hex(fileBytes);

  const canonicalUri = `/${bucket}/${encodedKey}`;
  const canonicalQueryString = "";
  const canonicalHeaders =
    `content-type:application/pdf\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${shortDate}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSigningKey(secretAccessKey, shortDate, region, "s3");
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  const authorization = [
    "AWS4-HMAC-SHA256",
    `Credential=${accessKeyId}/${credentialScope},`,
    `SignedHeaders=${signedHeaders},`,
    `Signature=${signature}`,
  ].join(" ");

  let response: Response;
  try {
    response = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/pdf",
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
      },
      body: new Uint8Array(fileBytes),
    });
  } catch (error) {
    throw new Error(
      `Impossible de joindre Cloudflare R2: ${getErrorMessage(error)}`,
    );
  }

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(parseR2ErrorResponse(response.status, errorBody));
  }

  const etag = response.headers.get("etag");
  const publicBaseUrl = process.env.CLOUDFLARE_R2_PUBLIC_BASE_URL?.trim();
  const objectUrl = publicBaseUrl
    ? `${publicBaseUrl.replace(/\/+$/, "")}/${encodedKey}`
    : null;

  logger.audit({
    event: "cloudflare_r2.invoice_uploaded",
    message: "Invoice PDF uploaded to Cloudflare R2",
    context: {
      bucket,
      key,
      etag,
    },
  });

  return {
    bucket,
    key,
    etag,
    objectUrl,
  };
}
