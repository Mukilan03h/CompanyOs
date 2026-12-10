# ADR-0003: Fastify (not NestJS), PGlite for zero-setup dev

**Status:** accepted

## Decision
* **Fastify 5** for the HTTP layer: low overhead, schema-friendly, plugin model fits a modular monolith. The PRD suggested NestJS; the generic, metadata-driven API has few hand-written controllers, so a DI framework adds little.
* **PGlite** (Postgres compiled to WASM) when `DATABASE_URL` is absent, so `pnpm dev` and the test suite run without Docker. Production and staging use real PostgreSQL 16 through `pg` behind the same `Db` interface.
* **React 19 + Vite + react-router** for the SPA. **Tailwind v4** with a small token set (neutral greys, one accent, 1px borders; light and dark themes); **motion** only for short functional transitions such as drawers, tabs and drag-and-drop. **@xyflow/react** for the workflow canvas.

## Consequences
* SQL must stay Postgres-compatible (it is the same engine).
* PGlite is single-connection. Code must never issue a non-transactional query while holding a transaction.
