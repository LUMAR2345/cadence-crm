import postgres from "postgres";

/** Connection for command-line scripts. Reads DATABASE_URL from .env.local if present. */
export function connect() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* no .env.local: rely on the environment */
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Put it in .env.local (see README → Setup).");
    process.exit(1);
  }
  // prepare:false is required by Supabase's connection pooler (transaction mode)
  return postgres(url, { prepare: false, max: 1, onnotice: () => {} });
}
