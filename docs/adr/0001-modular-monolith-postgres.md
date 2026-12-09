# ADR-0001: Modular monolith on PostgreSQL

**Status:** accepted

## Context
The PRD needs strong transactional guarantees across objects: closing a deal creates a project, milestones and bookings atomically, and invoices are numbered gap-free. Data volumes are modest (a services company with tens of thousands of records per year), and the team is small.

## Decision
Build a single deployable (`apps/api`) with clear internal modules (kernel, records, approvals, meta, audit, relay) on one PostgreSQL 16 database. Integration goes through a transactional **outbox** (`outbox` table plus relay with HMAC-signed webhooks), not a message broker.

## Consequences
* Cross-object workflows are a single ACID transaction. No sagas.
* Module boundaries live in code. Splitting out a service later goes through the outbox.
* One database to back up, audit and secure.
