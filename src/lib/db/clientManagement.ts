import type { PoolClient } from "pg";
import { pool } from "./pool";
import { normalizeClientNameForMatch } from "./clients";

type InvoiceClientStatus =
  | "not_linked"
  | "updated"
  | "already_target"
  | "conflict_existing"
  | "missing";

type ActiveClient = {
  id: number;
  nomComplet: string;
  notesPerso: string | null;
  adressePostale: string | null;
  mergedIntoClientId: number | null;
};

export class ClientManagementError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
    this.name = "ClientManagementError";
  }
}

function toPositiveInt(value: unknown, fieldName: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ClientManagementError(`${fieldName} invalide`);
  }
  return parsed;
}

function toPositiveIntOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeOptionalText(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\r\n/g, "\n").trim();
  return normalized || null;
}

function combineNotes(
  targetNotes: string | null,
  sourceNotes: string | null,
  sourceName: string,
): string | null {
  if (!sourceNotes) return targetNotes;
  if (!targetNotes) return sourceNotes;
  if (targetNotes === sourceNotes) return targetNotes;

  return `${targetNotes}\n\n--- Notes provenant de ${sourceName} ---\n${sourceNotes}`;
}

async function getClients(
  client: PoolClient,
  sourceClientId: number,
  targetClientId: number,
  options?: { lock?: boolean },
): Promise<{ source: ActiveClient; target: ActiveClient }> {
  const result = await client.query<{
    id: unknown;
    nomComplet: string;
    notesPerso: string | null;
    adressePostale: string | null;
    mergedIntoClientId: unknown;
  }>(
    `
    SELECT
      id,
      nom_complet AS "nomComplet",
      notes_perso AS "notesPerso",
      adresse_postale AS "adressePostale",
      merged_into_client_id AS "mergedIntoClientId"
    FROM clients
    WHERE id = ANY($1::bigint[])
    ORDER BY id ASC
    ${options?.lock ? "FOR UPDATE" : ""}
    `,
    [[sourceClientId, targetClientId]],
  );

  const clients = new Map<number, ActiveClient>(
    result.rows.map((row) => {
      const id = toPositiveInt(row.id, "id");
      return [
        id,
        {
          id,
          nomComplet: row.nomComplet,
          notesPerso: normalizeOptionalText(row.notesPerso),
          adressePostale: normalizeOptionalText(row.adressePostale),
          mergedIntoClientId: toPositiveIntOrNull(row.mergedIntoClientId),
        },
      ];
    }),
  );

  const source = clients.get(sourceClientId);
  const target = clients.get(targetClientId);
  if (!source || !target) {
    throw new ClientManagementError("Client introuvable", 404);
  }
  if (source.mergedIntoClientId !== null) {
    throw new ClientManagementError(
      "La fiche source a déjà été fusionnée avec une autre fiche",
      409,
    );
  }
  if (target.mergedIntoClientId !== null) {
    throw new ClientManagementError(
      "La fiche cible a déjà été fusionnée avec une autre fiche",
      409,
    );
  }

  return { source, target };
}

function validateClientPair(
  sourceClientId: number,
  targetClientId: number,
): void {
  toPositiveInt(sourceClientId, "sourceClientId");
  toPositiveInt(targetClientId, "targetClientId");
  if (sourceClientId === targetClientId) {
    throw new ClientManagementError(
      "La fiche source et la fiche cible doivent être différentes",
    );
  }
}

function toCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

async function countClientReferences(
  client: PoolClient,
  clientId: number,
): Promise<{
  giftcardBuyerCount: number;
  giftcardRecipientCount: number;
  livreRecettesCount: number;
  calendarIngestionCount: number;
}> {
  const result = await client.query<{
    giftcardBuyerCount: unknown;
    giftcardRecipientCount: unknown;
    livreRecettesCount: unknown;
    calendarIngestionCount: unknown;
  }>(
    `
    SELECT
      (SELECT COUNT(*) FROM giftcards WHERE buyer_client_id = $1) AS "giftcardBuyerCount",
      (SELECT COUNT(*) FROM giftcards WHERE recipient_client_id = $1) AS "giftcardRecipientCount",
      (SELECT COUNT(*) FROM livre_recettes WHERE client_id = $1) AS "livreRecettesCount",
      (SELECT COUNT(*) FROM calendar_event_ingestions WHERE resolved_client_id = $1) AS "calendarIngestionCount"
    `,
    [clientId],
  );

  const row = result.rows[0];
  return {
    giftcardBuyerCount: toCount(row?.giftcardBuyerCount),
    giftcardRecipientCount: toCount(row?.giftcardRecipientCount),
    livreRecettesCount: toCount(row?.livreRecettesCount),
    calendarIngestionCount: toCount(row?.calendarIngestionCount),
  };
}

export async function getClientMergePreview(params: {
  sourceClientId: number;
  targetClientId: number;
}) {
  validateClientPair(params.sourceClientId, params.targetClientId);
  const client = await pool.connect();

  try {
    const { source, target } = await getClients(
      client,
      params.sourceClientId,
      params.targetClientId,
    );
    const counts = await countClientReferences(client, source.id);

    return {
      sourceClient: { id: source.id, nomComplet: source.nomComplet },
      targetClient: { id: target.id, nomComplet: target.nomComplet },
      ...counts,
      sourceNotesWillBePreserved: Boolean(source.notesPerso),
      sourceAddressWillBeCopied:
        Boolean(source.adressePostale) && !target.adressePostale,
    };
  } finally {
    client.release();
  }
}

export async function mergeClients(params: {
  sourceClientId: number;
  targetClientId: number;
  note?: string | null;
}) {
  validateClientPair(params.sourceClientId, params.targetClientId);
  const note = normalizeOptionalText(params.note);
  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const { source, target } = await getClients(
      client,
      params.sourceClientId,
      params.targetClientId,
      { lock: true },
    );

    await client.query(
      `
      INSERT INTO client_name_aliases (client_id, nom_complet, nom_normalise)
      VALUES ($1, $2, $3)
      ON CONFLICT (client_id, nom_normalise) DO NOTHING
      `,
      [
        target.id,
        source.nomComplet,
        normalizeClientNameForMatch(source.nomComplet),
      ],
    );
    await client.query(
      `
      INSERT INTO client_name_aliases (client_id, nom_complet, nom_normalise)
      SELECT $1, nom_complet, nom_normalise
      FROM client_name_aliases
      WHERE client_id = $2
      ON CONFLICT (client_id, nom_normalise) DO NOTHING
      `,
      [target.id, source.id],
    );

    const buyerResult = await client.query(
      `UPDATE giftcards SET buyer_client_id = $1 WHERE buyer_client_id = $2`,
      [target.id, source.id],
    );
    const recipientResult = await client.query(
      `UPDATE giftcards SET recipient_client_id = $1 WHERE recipient_client_id = $2`,
      [target.id, source.id],
    );
    const livreRecettesResult = await client.query(
      `UPDATE livre_recettes SET client_id = $1 WHERE client_id = $2`,
      [target.id, source.id],
    );
    const calendarResult = await client.query(
      `
      UPDATE calendar_event_ingestions
      SET resolved_client_id = $1
      WHERE resolved_client_id = $2
      `,
      [target.id, source.id],
    );

    const mergedNotes = combineNotes(
      target.notesPerso,
      source.notesPerso,
      source.nomComplet,
    );
    const mergedAddress = target.adressePostale ?? source.adressePostale;
    await client.query(
      `
      UPDATE clients
      SET notes_perso = $2,
          adresse_postale = $3
      WHERE id = $1
      `,
      [target.id, mergedNotes, mergedAddress],
    );
    await client.query(
      `
      UPDATE clients
      SET merged_into_client_id = $2,
          merged_at = NOW()
      WHERE id = $1
      `,
      [source.id, target.id],
    );

    const counts = {
      giftcardBuyerCount: buyerResult.rowCount ?? 0,
      giftcardRecipientCount: recipientResult.rowCount ?? 0,
      livreRecettesCount: livreRecettesResult.rowCount ?? 0,
      calendarIngestionCount: calendarResult.rowCount ?? 0,
    };

    await client.query(
      `
      INSERT INTO client_merge_audits (
        source_client_id,
        target_client_id,
        note,
        moved_giftcard_buyer_count,
        moved_giftcard_recipient_count,
        moved_livre_recettes_count,
        moved_calendar_ingestion_count
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [
        source.id,
        target.id,
        note,
        counts.giftcardBuyerCount,
        counts.giftcardRecipientCount,
        counts.livreRecettesCount,
        counts.calendarIngestionCount,
      ],
    );

    await client.query("COMMIT");
    transactionOpen = false;

    return {
      targetClient: { id: target.id, nomComplet: target.nomComplet },
      ...counts,
    };
  } catch (error) {
    if (transactionOpen) {
      await client.query("ROLLBACK");
    }
    throw error;
  } finally {
    client.release();
  }
}

async function reassignInvoiceClientIfCompatible(params: {
  client: PoolClient;
  livreRecettesId: number | null;
  sourceClientId: number;
  targetClientId: number;
}): Promise<InvoiceClientStatus> {
  if (!params.livreRecettesId) return "not_linked";

  const invoiceResult = await params.client.query<{ clientId: unknown }>(
    `
    SELECT client_id AS "clientId"
    FROM livre_recettes
    WHERE id = $1
    FOR UPDATE
    `,
    [params.livreRecettesId],
  );
  const invoice = invoiceResult.rows[0];
  if (!invoice) return "missing";

  const currentClientId = toPositiveIntOrNull(invoice.clientId);
  if (currentClientId === params.targetClientId) return "already_target";
  if (currentClientId !== null && currentClientId !== params.sourceClientId) {
    return "conflict_existing";
  }

  await params.client.query(
    `UPDATE livre_recettes SET client_id = $1 WHERE id = $2`,
    [params.targetClientId, params.livreRecettesId],
  );
  return "updated";
}

async function insertReassignmentAudit(params: {
  client: PoolClient;
  sourceClientId: number | null;
  targetClientId: number;
  referenceType: "giftcard_buyer" | "giftcard_recipient" | "calendar_ingestion";
  referenceId: string;
  livreRecettesId: number | null;
  invoiceClientStatus: InvoiceClientStatus;
}): Promise<void> {
  await params.client.query(
    `
    INSERT INTO client_reference_reassignment_audits (
      source_client_id,
      target_client_id,
      reference_type,
      reference_id,
      livre_recettes_id,
      invoice_client_status
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    `,
    [
      params.sourceClientId,
      params.targetClientId,
      params.referenceType,
      params.referenceId,
      params.livreRecettesId,
      params.invoiceClientStatus,
    ],
  );
}

export async function reassignGiftcardClientReference(params: {
  sourceClientId: number;
  targetClientId: number;
  giftcardId: string;
  role: "buyer" | "recipient";
}) {
  validateClientPair(params.sourceClientId, params.targetClientId);
  const giftcardId = params.giftcardId.trim();
  if (!giftcardId) {
    throw new ClientManagementError("Identifiant de carte cadeau invalide");
  }

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await getClients(client, params.sourceClientId, params.targetClientId, {
      lock: true,
    });

    const giftcardResult = await client.query<{
      buyerClientId: unknown;
      recipientClientId: unknown;
      livreRecettesId: unknown;
    }>(
      `
      SELECT
        buyer_client_id AS "buyerClientId",
        recipient_client_id AS "recipientClientId",
        livre_recettes_id AS "livreRecettesId"
      FROM giftcards
      WHERE id = $1
      FOR UPDATE
      `,
      [giftcardId],
    );
    const giftcard = giftcardResult.rows[0];
    if (!giftcard) {
      throw new ClientManagementError("Carte cadeau introuvable", 404);
    }

    const currentClientId = toPositiveIntOrNull(
      params.role === "buyer"
        ? giftcard.buyerClientId
        : giftcard.recipientClientId,
    );
    if (currentClientId !== params.sourceClientId) {
      throw new ClientManagementError(
        "Cette carte cadeau n'est plus liée à la fiche sélectionnée pour ce rôle",
        409,
      );
    }

    const column =
      params.role === "buyer" ? "buyer_client_id" : "recipient_client_id";
    await client.query(`UPDATE giftcards SET ${column} = $1 WHERE id = $2`, [
      params.targetClientId,
      giftcardId,
    ]);

    const livreRecettesId = toPositiveIntOrNull(giftcard.livreRecettesId);
    const invoiceClientStatus =
      params.role === "buyer"
        ? await reassignInvoiceClientIfCompatible({
            client,
            livreRecettesId,
            sourceClientId: params.sourceClientId,
            targetClientId: params.targetClientId,
          })
        : "not_linked";

    await insertReassignmentAudit({
      client,
      sourceClientId: params.sourceClientId,
      targetClientId: params.targetClientId,
      referenceType:
        params.role === "buyer" ? "giftcard_buyer" : "giftcard_recipient",
      referenceId: giftcardId,
      livreRecettesId,
      invoiceClientStatus,
    });

    await client.query("COMMIT");
    transactionOpen = false;
    return { giftcardId, role: params.role, invoiceClientStatus };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function assignUnlinkedGiftcardClientReference(params: {
  targetClientId: number;
  giftcardId: string;
  role: "buyer" | "recipient";
}) {
  const targetClientId = toPositiveInt(params.targetClientId, "targetClientId");
  const giftcardId = params.giftcardId.trim();
  if (!giftcardId) {
    throw new ClientManagementError("Identifiant de carte cadeau invalide");
  }

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const targetResult = await client.query<{ mergedIntoClientId: unknown }>(
      `
      SELECT merged_into_client_id AS "mergedIntoClientId"
      FROM clients
      WHERE id = $1
      FOR UPDATE
      `,
      [targetClientId],
    );
    const target = targetResult.rows[0];
    if (!target) {
      throw new ClientManagementError("Fiche cible introuvable", 404);
    }
    if (toPositiveIntOrNull(target.mergedIntoClientId) !== null) {
      throw new ClientManagementError(
        "La fiche cible a été fusionnée avec une autre fiche",
        409,
      );
    }

    const giftcardResult = await client.query<{
      buyerClientId: unknown;
      recipientClientId: unknown;
      livreRecettesId: unknown;
    }>(
      `
      SELECT
        buyer_client_id AS "buyerClientId",
        recipient_client_id AS "recipientClientId",
        livre_recettes_id AS "livreRecettesId"
      FROM giftcards
      WHERE id = $1
      FOR UPDATE
      `,
      [giftcardId],
    );
    const giftcard = giftcardResult.rows[0];
    if (!giftcard) {
      throw new ClientManagementError("Carte cadeau introuvable", 404);
    }

    const currentClientId = toPositiveIntOrNull(
      params.role === "buyer"
        ? giftcard.buyerClientId
        : giftcard.recipientClientId,
    );
    if (currentClientId !== null) {
      throw new ClientManagementError(
        "Cette carte cadeau est déjà liée à une fiche client pour ce rôle",
        409,
      );
    }

    const column =
      params.role === "buyer" ? "buyer_client_id" : "recipient_client_id";
    await client.query(`UPDATE giftcards SET ${column} = $1 WHERE id = $2`, [
      targetClientId,
      giftcardId,
    ]);

    const livreRecettesId = toPositiveIntOrNull(giftcard.livreRecettesId);
    let invoiceClientStatus: InvoiceClientStatus = "not_linked";
    if (params.role === "buyer" && livreRecettesId) {
      const invoiceResult = await client.query<{ clientId: unknown }>(
        `SELECT client_id AS "clientId" FROM livre_recettes WHERE id = $1 FOR UPDATE`,
        [livreRecettesId],
      );
      const invoice = invoiceResult.rows[0];
      if (!invoice) {
        invoiceClientStatus = "missing";
      } else if (toPositiveIntOrNull(invoice.clientId) === null) {
        await client.query(
          `UPDATE livre_recettes SET client_id = $1 WHERE id = $2`,
          [targetClientId, livreRecettesId],
        );
        invoiceClientStatus = "updated";
      } else if (toPositiveIntOrNull(invoice.clientId) === targetClientId) {
        invoiceClientStatus = "already_target";
      } else {
        invoiceClientStatus = "conflict_existing";
      }
    }

    await insertReassignmentAudit({
      client,
      sourceClientId: null,
      targetClientId,
      referenceType:
        params.role === "buyer" ? "giftcard_buyer" : "giftcard_recipient",
      referenceId: giftcardId,
      livreRecettesId,
      invoiceClientStatus,
    });

    await client.query("COMMIT");
    transactionOpen = false;
    return { giftcardId, role: params.role, invoiceClientStatus };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function reassignCalendarIngestionClientReference(params: {
  sourceClientId: number;
  targetClientId: number;
  ingestionId: number;
}) {
  validateClientPair(params.sourceClientId, params.targetClientId);
  const ingestionId = toPositiveInt(params.ingestionId, "ingestionId");
  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await getClients(client, params.sourceClientId, params.targetClientId, {
      lock: true,
    });

    const ingestionResult = await client.query<{
      resolvedClientId: unknown;
      livreRecettesId: unknown;
    }>(
      `
      SELECT
        resolved_client_id AS "resolvedClientId",
        livre_recettes_id AS "livreRecettesId"
      FROM calendar_event_ingestions
      WHERE id = $1
      FOR UPDATE
      `,
      [ingestionId],
    );
    const ingestion = ingestionResult.rows[0];
    if (!ingestion) {
      throw new ClientManagementError(
        "Réservation synchronisée introuvable",
        404,
      );
    }
    if (
      toPositiveIntOrNull(ingestion.resolvedClientId) !== params.sourceClientId
    ) {
      throw new ClientManagementError(
        "Cette réservation n'est plus liée à la fiche sélectionnée",
        409,
      );
    }

    await client.query(
      `UPDATE calendar_event_ingestions SET resolved_client_id = $1 WHERE id = $2`,
      [params.targetClientId, ingestionId],
    );

    const livreRecettesId = toPositiveIntOrNull(ingestion.livreRecettesId);
    const invoiceClientStatus = await reassignInvoiceClientIfCompatible({
      client,
      livreRecettesId,
      sourceClientId: params.sourceClientId,
      targetClientId: params.targetClientId,
    });

    await insertReassignmentAudit({
      client,
      sourceClientId: params.sourceClientId,
      targetClientId: params.targetClientId,
      referenceType: "calendar_ingestion",
      referenceId: String(ingestionId),
      livreRecettesId,
      invoiceClientStatus,
    });

    await client.query("COMMIT");
    transactionOpen = false;
    return { ingestionId, invoiceClientStatus };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
