// How long problem reports and reported chat copies are kept (privacy policy, src/strings.ts PRIVACY:
// "deleted after 12 months"). The Postgres sweeper (storage/postgres.ts) deletes anything older.
export const REPORT_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
