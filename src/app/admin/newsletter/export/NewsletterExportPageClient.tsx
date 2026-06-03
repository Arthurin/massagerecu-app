"use client";

import { FormEvent, useState } from "react";
import styles from "./page.module.scss";

function getFilenameFromDisposition(disposition: string | null): string {
  if (!disposition) return "newsletter-subscribers.csv";
  const match = disposition.match(/filename="([^"]+)"/);
  return match?.[1] ?? "newsletter-subscribers.csv";
}

async function getErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || `Erreur HTTP ${response.status}`;
  } catch {
    return `Erreur HTTP ${response.status}`;
  }
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.URL.revokeObjectURL(url);
}

export default function NewsletterExportPageClient() {
  const [secret, setSecret] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const canSubmit = secret.trim().length > 0 && !submitting;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    try {
      setSubmitting(true);
      setErrorMessage(null);
      setSuccessMessage(null);

      const response = await fetch("/api/admin/newsletter/export", {
        method: "GET",
        headers: {
          "x-admin-export-secret": secret,
        },
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const blob = await response.blob();
      const fileName = getFilenameFromDisposition(
        response.headers.get("content-disposition"),
      );
      downloadBlob(blob, fileName);
      setSuccessMessage("Export newsletter téléchargé.");
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Erreur lors de l’export newsletter",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <header className={styles.header}>
          <p className={styles.kicker}>Admin newsletter</p>
          <h1>Export CSV</h1>
          <p>
            Télécharger la liste des inscriptions newsletter dans un fichier CSV
            compatible avec Excel.
          </p>
        </header>

        <form className={styles.form} onSubmit={onSubmit}>
          <label className={styles.field}>
            <span>Secret d’export</span>
            <input
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              autoComplete="off"
              required
            />
          </label>

          {errorMessage && <p className={styles.error}>{errorMessage}</p>}
          {successMessage && <p className={styles.success}>{successMessage}</p>}

          <button
            type="submit"
            className={styles.submitButton}
            disabled={!canSubmit}
          >
            {submitting ? "Export en cours..." : "Exporter le CSV"}
          </button>
        </form>
      </section>
    </main>
  );
}
