import { NextRequest, NextResponse } from "next/server";

const NO_INDEX_VALUE = "noindex, nofollow, noarchive";
const BASIC_AUTH_REALM = 'Basic realm="Integration"';
const ADMIN_BASIC_AUTH_REALM = 'Basic realm="Admin"';
const ENABLE_PREVIEW_BASIC_AUTH =
  process.env.ENABLE_PREVIEW_BASIC_AUTH === "true";

function addNoIndexHeader(response: NextResponse) {
  response.headers.set("X-Robots-Tag", NO_INDEX_VALUE);
  return response;
}

function isProtectedEnvironment() {
  return (
    process.env.VERCEL_ENV === "preview" ||
    process.env.VERCEL_ENV === "development"
  );
}

function isBypassedPath(pathname: string) {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/api/webhook" ||
    pathname.startsWith("/api/cron/")
  );
}

function isAdminPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function isAdminApiPath(pathname: string) {
  return pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

function getAdminBasicAuthCredentials() {
  const username = process.env.ADMIN_BASIC_AUTH_USER?.trim();
  const password = process.env.ADMIN_BASIC_AUTH_PASSWORD?.trim();

  return { username, password };
}

function decodeBasicAuthCredentials(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Basic ")) return null;

  const encoded = authHeader.slice("Basic ".length).trim();

  try {
    const decoded = atob(encoded);
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;

    return {
      username: decoded.slice(0, separator),
      password: decoded.slice(separator + 1),
    };
  } catch {
    return null;
  }
}

function isAuthorizedByBasicAuth(
  req: NextRequest,
  expectedUsername: string,
  expectedPassword: string,
) {
  const credentials = decodeBasicAuthCredentials(req);
  if (!credentials) return false;

  return (
    credentials.username === expectedUsername &&
    credentials.password === expectedPassword
  );
}

export function middleware(req: NextRequest) {
  if (
    isAdminPath(req.nextUrl.pathname) ||
    isAdminApiPath(req.nextUrl.pathname)
  ) {
    const { username, password } = getAdminBasicAuthCredentials();

    if (!username || !password) {
      return addNoIndexHeader(
        new NextResponse("Admin protection is not configured.", {
          status: 503,
        }),
      );
    }

    if (!isAuthorizedByBasicAuth(req, username, password)) {
      return addNoIndexHeader(
        new NextResponse("Authentication required.", {
          status: 401,
          headers: {
            "WWW-Authenticate": ADMIN_BASIC_AUTH_REALM,
          },
        }),
      );
    }

    return addNoIndexHeader(NextResponse.next());
  }

  if (!ENABLE_PREVIEW_BASIC_AUTH) {
    return NextResponse.next();
  }

  if (!isProtectedEnvironment()) {
    return NextResponse.next();
  }

  const username = process.env.PREVIEW_BASIC_AUTH_USER;
  const password = process.env.PREVIEW_BASIC_AUTH_PASSWORD;

  if (isBypassedPath(req.nextUrl.pathname)) {
    return addNoIndexHeader(NextResponse.next());
  }

  if (!username || !password) {
    return addNoIndexHeader(
      new NextResponse("Preview protection is not configured.", {
        status: 503,
      }),
    );
  }

  if (!isAuthorizedByBasicAuth(req, username, password)) {
    return addNoIndexHeader(
      new NextResponse("Authentication required.", {
        status: 401,
        headers: {
          "WWW-Authenticate": BASIC_AUTH_REALM,
        },
      }),
    );
  }

  return addNoIndexHeader(NextResponse.next());
}

export const config = {
  matcher: ["/:path*"],
};
