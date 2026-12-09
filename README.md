# Software Company OS (SCOS)

A **metadata-driven** operating system for a software services company: opportunity → estimate → quote → contract → project → staffing → time → invoice → cash, in one data graph.

Nothing about the business is hard-coded. Every object, field, form layout, workflow, approval chain, validation, automation, decision table, role and permission is **configuration**. Admins change it in the browser with no code. Every change is versioned, diffable and reversible. The kernel still enforces the hard invariants (money, audit, authorization, numbering) whatever the configuration says.

## Run it

```bash
pnpm install
pnpm dev          # API on :4000, web on :5173 (opens with a seeded demo tenant)
```

Open http://localhost:5173 and pick a persona. Each persona gets a different menu, data, fields and actions from the same policy engine. *Maria Lopez* is an external customer-portal user.

Other commands:

```bash
pnpm test         # kernel property tests + API scenario/security tests
pnpm typecheck
pnpm build && pnpm start   # single process: API serves the built UI on :4000
```

No database to install: without `DATABASE_URL` the API uses **PGlite** (real Postgres compiled to WASM) in `.data/pglite`. Set `DATABASE_URL=postgres://…` to use PostgreSQL 16 (see `infra/docker-compose.yml`). Delete `.data/` to reseed.

| Env | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection; omit for embedded PGlite |
| `JWT_SECRET` | Session signing secret (required in production) |
| `SCOS_DEV_LOGIN=false` | Disable the persona picker (production uses SSO) |
| `PORT` | API port (default 4000) |

## What is configurable (no code)

| Studio area | What an admin can do |
| --- | --- |
| **Objects** | Create custom objects with an icon, color, area, number pattern (`VEN-{SEQ:4}`, `INV/{FY}/{SEQ:5}`) and gap-free series |
| **Fields** | 26 types: text, money (minor units + currency), percent, lookup, user, select/multiselect with colors and dependent options, **formula**, **roll-up** (count/sum/min/max/avg with a filter), rating, tags, JSON… Each field can be required, visible or read-only *when* an expression is true, and can carry a default expression, a sensitivity class (field-level security) and a personal-data tag |
| **Layout** | Drag-and-drop sections and columns, conditional sections, and a live preview that evaluates conditions as you type |
| **Workflow** | Visual state machine editor (React Flow): states (category, color, lock, weight) and transitions (guards, required fields, comment, role restriction, approval policy, actions) |
| **Approvals** | Multi-step chains; per-step `when` conditions; any/all modes; approvers by role, person, user field or manager; void-on-change of chosen fields; four-eyes always enforced |
| **Rules** | Validations and automations on create/update/save/delete/enter-state. Actions: set field, notify, create record (idempotent, for-each), update parent, run parent transition, assign number, emit event, webhook. **Simulate** a rule against the last 90 days of data before publishing |
| **Decision tables** | Rate cards, discount bands and the like, callable from any expression via `decide("table", …)` |
| **Roles** | Object × action scope matrix (none/own/team/account/all), explicit denies, sensitive field classes, MFA, portal realm |
| **Dashboards** | KPI, bar and donut widgets over any object with an expression filter. Every number shows its lineage and respects permissions |
| **Versions** | Draft autosave, publish with a diff and a release note, history, rollback, export/import of configuration packages |

The expression language is sandboxed (Pratt parser, whitelisted functions, no prototype access) and shared by the server and the browser, so form behaviour previews exactly what the API enforces.

## Invariants the configuration cannot break

* Money is integer minor units, rounded with banker's rounding; currencies never mix silently
* Status changes only through workflow transitions; locked states reject edits; records keep the workflow version they started on
* Gap-free invoice numbers per legal entity and financial year
* Append-only, per-day **hash-chained audit log** (DB trigger blocks update/delete; chain verification is in the UI)
* Deny overrides allow; restricted fields are stripped server-side, never just hidden in the UI
* Four-eyes on approvals; delegation only to equal or higher authority
* Idempotency keys on writes; optimistic concurrency (`If-Match`) on updates
* Removing a field that holds data, or a state that records are in, is blocked at publish

## Layout

```
packages/kernel   shared TS: metadata types, expression engine, money, field coercion, authz, config validation/diff
apps/api          Fastify + Postgres/PGlite: generic record store, workflow/approval/rule engines, audit, outbox, OpenAPI
apps/web          React 19 + Vite + Tailwind v4 + motion: metadata-rendered UI and the no-code Studio
docs/adr          architecture decisions
```

OpenAPI for every object (standard and custom) is generated from metadata at `/api/v1/openapi.json`.

## Scope of this build vs. the PRD

Built: the **kernel** (Phase 0 / M0–M1) and the **MVP chain** (§7) as editable metadata:
accounts, contacts, leads, opportunities, estimate lines (rate-card decision table), quotes (margin/discount approvals), contracts, projects, milestones, RAID, change requests, workers, resource requests, bookings, time entries, expenses, invoices (GST formulas, gap-free numbering), payments (TDS), the customer portal, dashboards, the audit explorer and the full admin Studio.

Not built yet (later PRD phases, all planned to sit on the same kernel): procure-to-pay, people/HR and payroll inputs, service desk, engineering integrations (Git/CI), GRC, the AI assistant, real SSO/SCIM (Keycloak/Entra), Zoho/Tally sync, GST e-invoicing (IRP), FX revaluation, multi-entity consolidation, mobile apps, and production observability.
