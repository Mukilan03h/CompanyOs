# Domain events

Every write puts its events into the transactional `outbox` table, in the same transaction as the change. The relay (`apps/api/src/relay.ts`) POSTs each event to matching webhook subscriptions and retries failures. Each delivery carries the headers `x-scos-event: <type>` and `x-scos-signature: sha256=<HMAC-SHA256(secret, body)>`.

Outbox columns: `event_id` (UUIDv7), `type`, `version`, `actor`, `legal_entity_id`, `aggregate_type`, `aggregate_id`, `correlation_id` (request id), `causation_id`, `payload`, `occurred_at`.

| Type | When | Payload |
| --- | --- | --- |
| `records.<object>.created` | Record created (any standard or custom object) | `id, number, name, status` |
| `records.<object>.updated` | Record fields changed | `id, changed` |
| `records.<object>.deleted` | Record archived | `id` |
| `records.<object>.status_changed` | Workflow transition committed | `id, from, to, transition` |
| `approvals.<object>.requested` / `.approved` / `.rejected` | Approval lifecycle | approval and record ids |
| `webhook.requested` | `webhook` action in a rule or transition | `url`, record |
| any custom name | `emit_event` action in a rule or transition | `id, name, rule` |

Consumers must be idempotent on `event_id`. The Audit & events screen in the Studio lists the outbox with its delivery state.
