// Prisma engine path wiring — MUST be the first import of the function entry
// (src/server/neon-function.ts) so it runs before any Prisma client module
// evaluates.
//
// The Neon Functions runtime is linux-arm64; neon/bundle-api.mjs stages the
// arm64 query engine next to the bundle, and the archive is extracted with
// this module inlined into the root index.mjs — so the engine lives next to
// this module's own URL. Point PRISMA_QUERY_ENGINE_LIBRARY at it, but ONLY
// when the Postgres client is in use (production, DATABASE_URL=postgres://);
// local dev (SQLite) resolves its own native engine from node_modules.
if (/^(postgres(ql)?|prisma):\/\//i.test(process.env.DATABASE_URL ?? '')) {
  process.env.PRISMA_QUERY_ENGINE_LIBRARY ??= new URL(
    './libquery_engine-linux-arm64-openssl-3.0.x.so.node',
    import.meta.url
  ).pathname
}
