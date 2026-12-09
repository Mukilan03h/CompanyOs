# ADR-0002: Generic record store with JSONB, driven by metadata

**Status:** accepted

## Context
The user requirement is that *everything* is dynamic: admins create objects, fields, rules and workflows at runtime. Per-object tables would need DDL migrations for every configuration change, and would make custom objects second-class.

## Decision
All business records live in one `records` table: typed system columns (`object_api_name`, `status`, `owner_id`, `account_id`, `number`, `version`, `workflow_version`, `pending_approval_id`) plus a `data JSONB` column validated and coerced by the kernel against the published `ObjectDef`. Object definitions live in `object_defs` (published and draft) with immutable history in `config_versions`.

## Consequences
* Standard and custom objects use exactly the same code path, API, UI, permissions and audit.
* Publishing configuration is a row update, not a migration. Rollback is a republish.
* Query performance relies on expression and GIN indexes on hot JSONB paths. Analytics read through the same permission predicates.
* Referential integrity for lookups is enforced in the kernel, not by foreign keys.
