# Database design

PostgreSQL is the source of truth for identities, shop approval, repair state, quotes, stock and customer history. Prisma maps singular model names to physical tables such as `repair_quotes`. SQL columns use the Prisma field names, including quoted camel-case identifiers.

The [Prisma schema](../packages/database/prisma/schema.prisma) defines the relations. The [initial SQL migration](../packages/database/prisma/migrations/202612140001_init/migration.sql) also contains partial unique indexes and check constraints. Deploy migrations with `npm run db:migrate`. A schema push alone omits these protections. Generate the TypeScript client with `npm run db:generate`.

## Connections and privileges

- `DATABASE_URL` is the API and worker connection. A direct or session-pooler connection works for a persistent process. With Supabase transaction pooling, use the transaction-pooler URI for the project and include `pgbouncer=true`. Set a conservative Prisma `connection_limit` per instance and budget for the API, worker and migrations together.
- `DIRECT_URL` is the migration connection. Use the project's direct PostgreSQL connection when reachable, or its session pooler if the network needs IPv4. Do not run migrations through transaction pooling. On a local PostgreSQL server, both variables can point to the same database.
- Use the provider's TLS settings and URL-encode credentials. Keep all database URLs server-side. Use a protected database role for the API and a separate role with DDL privileges for migrations where practical. Apply the Supabase access policies from [deployment](DEPLOYMENT.md) before exposing a hosted project.
- The public client authenticates through Supabase. Application roles, active status and membership come from protected PostgreSQL records. The API enforces ownership for its database role, including when that role bypasses RLS. Hosted clients only need authorized Realtime reads and signed media access.

## Relationships

```mermaid
erDiagram
  USER ||--o| PROFILE : has
  USER ||--o| SHOP_MEMBER : joins
  REPAIR_SHOP ||--o{ SHOP_MEMBER : authorizes
  REPAIR_SHOP ||--o{ SHOP_VERIFICATION : submits
  REPAIR_SHOP }o--o{ REPAIR_CATEGORY : supports
  DEVICE_CATEGORY ||--o{ DEVICE_MODEL : groups
  USER ||--o{ DEVICE : owns
  DEVICE_MODEL ||--o{ DEVICE : identifies
  DEVICE ||--o{ REPAIR_REQUEST : needs
  REPAIR_SHOP ||--o{ REPAIR_REQUEST : receives
  REPAIR_CATEGORY ||--o{ REPAIR_REQUEST : classifies
  REPAIR_REQUEST ||--o{ REPAIR_REQUEST_IMAGE : attaches
  REPAIR_REQUEST ||--o| DIAGNOSIS : records
  REPAIR_REQUEST ||--o{ REPAIR_STATUS_HISTORY : advances
  REPAIR_REQUEST ||--o{ REPAIR_QUOTE : receives
  REPAIR_QUOTE ||--o{ QUOTE_LINE_ITEM : specifies
  REPAIR_QUOTE ||--o{ REPAIR_RECOMMENDATION : evaluates
  REPAIR_REQUEST ||--o| REPAIR_JOB : tracks
  REPAIR_QUOTE ||--o| REPAIR_JOB : authorizes
  REPAIR_SHOP ||--o{ INVENTORY_PART : owns
  INVENTORY_PART ||--o{ QUOTE_LINE_ITEM : prices
  INVENTORY_PART ||--o{ PART_COMPATIBILITY : supports
  DEVICE_MODEL ||--o{ PART_COMPATIBILITY : matches
  INVENTORY_PART ||--o{ INVENTORY_RESERVATION : holds
  REPAIR_JOB ||--o{ INVENTORY_RESERVATION : reserves
  INVENTORY_PART ||--o{ INVENTORY_MOVEMENT : logs
  REPAIR_JOB |o--o{ INVENTORY_MOVEMENT : causes
  REPAIR_JOB ||--o{ REPAIR_PART_USED : installs
  INVENTORY_PART ||--o{ REPAIR_PART_USED : supplies
  REPAIR_JOB ||--o| SERVICE_RECORD : completes
  SERVICE_RECORD ||--o| WARRANTY : issues
  REPAIR_JOB ||--o| REVIEW : verifies
  REPAIR_REQUEST ||--o{ DISPUTE : reports
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ AUDIT_LOG : acts
```

All entity IDs are UUIDs. The implicit Prisma relation linking shops and repair categories uses a composite join key. Entity timestamps use millisecond precision with time zone. Device purchase dates use calendar dates. Financial amounts use integer paise. The API bounds individual entered amounts and quote totals at 2,000,000,000 paise, below PostgreSQL's signed 32-bit limit.

## Data ownership and preservation

| Area | Rule |
| --- | --- |
| Accounts | One profile and at most one shop membership per account. A shop may have multiple technicians. Hosted user IDs match verified Supabase subjects. Local password hashes exist only in development mode. |
| Devices | The catalogue deduplicates an exact device type, brand and model tuple. Device archiving hides a device from intake while retaining its service history. Device serials are encrypted and omitted from responses. |
| Shops | A verification record stores submitted details and the eventual decision. Editing a shop starts a new review. Shop device types are a two-value enum array. Repair categories use a many-to-many association. |
| Requests | Each request references one customer, owned device, category and shop. A customer-scoped idempotency key rejects repeated submissions. A partial unique index limits a request to one unresolved dispute. |
| Quotes | Multiple options from the assigned shop are supported. A partial unique index allows at most one accepted quote per request. Cost checks reconcile the stored total. Quote lines snapshot part name and unit cost so later inventory edits cannot reprice a proposal. |
| Jobs | Unique request and quote IDs bind each job to its chosen quote. The request owns the lifecycle state. Service records and reviews have unique job IDs. A zero-day handover creates no warranty. |
| Reviews | The database enforces the 1–5 scale and one review per job. The service checks customer ownership and completion. Only published reviews on completed jobs contribute to public ratings. |
| Intelligence | A recommendation belongs to one quote. Each evaluation persists a version, input and policy snapshot, factors, ratio and explanation. Later changes do not overwrite a prior evaluation. |
| Audit and notices | Administration writes an audit entry with actor and target in the same transaction as the change. Repair transitions persist notifications with the state change. A unique nullable deduplication key supports repeatable reminders. |

The initial migration installs device types and common repair categories. Fictional shops, accounts, quotes and reviews are created only by the guarded demo seed.

## Repair transactions

The [request repository](../apps/api/src/modules/requests/repository.ts) first scopes a request to the caller. A mutation then locks the request row using a parameterized `SELECT … FOR UPDATE`, rereads state and checks the action and actor. The workflow runs at PostgreSQL `READ COMMITTED` isolation. The state update also checks the request version and increments it. A status-history entry records the prior and next states, actor and timestamp. Successive events within one transaction receive strictly increasing timestamps.

The service creates the job, changes quote status, reserves stock, updates history and persists notices inside the same transaction. The caller receives success after commit. A duplicate acceptance of the already accepted quote returns current state. A conflicting acceptance fails.

## Stock accounting

`available = onHand − reserved`. The database requires `0 ≤ reserved ≤ onHand` and `consumed ≥ 0`. Consumed stock is cumulative. It has already left the on-hand count. The API labels zero availability as out of stock, one to three as low and larger balances as in stock.

| Movement | On hand | Reserved | Consumed |
| --- | --- | --- | --- |
| ADJUST | Signed adjustment | Unchanged | Unchanged |
| RESERVE | Unchanged | + quantity | Unchanged |
| RELEASE | Unchanged | − quantity | Unchanged |
| CONSUME | − quantity | − quantity | + quantity |

1. A quote references distinct items from its shop. The service checks exact device-model compatibility at quotation and again at reservation.
2. The [inventory service](../apps/api/src/modules/inventory/service.ts) locks every part row in UUID order, including when technicians supplied the lines in opposite orders. Inventory edits use the same row locks. It checks the full bundle before changing any stock.
3. A shortage commits the customer's approval and an awaiting-parts transition, with no holds. A technician can retry after replenishment. A compatibility failure aborts acceptance.
4. Cancellation before work starts releases unused holds. Entering quality check records installation, consumes each hold and writes installed part references. A retry cannot consume it twice.
5. Unique job/part pairs protect reservations and installed quantities. A unique job/part/movement-type combination protects ledger writes. Ordinary adjustments use a null job ID and may repeat.

The stock ledger records movement magnitudes except for signed adjustments. Application services maintain agreement between the ledger, reservations and counters. Database bounds protect the counters even under direct SQL updates. Direct manual writes can still desynchronize those tables and should be restricted.

## Indexes and verification

Customer/shop plus status indexes support dashboard filters. Request and creation-time indexes support timeline reads. Additional indexes cover member lookup, model compatibility, quote options, expiration scans, review publication, unread notifications and audit targets. Run `npm run test:integration` against the disposable PostgreSQL harness to exercise real partial indexes, stock bounds, final-unit races, cancellation and duplicate installation attempts.
