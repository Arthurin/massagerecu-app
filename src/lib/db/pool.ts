import { Pool } from "pg";

let cachedPool: Pool | null = null;

function resolveConnectionString(): string {
  const raw =
    process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || "";

  if (!raw) {
    throw new Error(
      "DATABASE_URL (ou POSTGRES_URL) manquant pour la connexion PostgreSQL.",
    );
  }

  return raw;
}

function getRealPool(): Pool {
  if (!cachedPool) {
    cachedPool = new Pool({
      connectionString: resolveConnectionString(),
    });
  }

  return cachedPool;
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const real = getRealPool() as any;
    const value = real[prop];
    return typeof value === "function" ? value.bind(real) : value;
  },
});
