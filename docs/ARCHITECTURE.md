# System architecture

FixoWise is a modular monorepo. The Express API is the authority for business data and workflows. PostgreSQL is the source of truth for identities, stock, service records and messages. A background process handles time-dependent reminders.

```mermaid
flowchart LR
  Browser[Next.js web client] -->|PKCE and sessions| Auth[Supabase Auth]
  Browser -->|REST and bearer token| API[Express API]
  API -->|public signing keys| Auth
  API -->|Prisma transactions| DB[(PostgreSQL)]
  API -->|private objects| Files[Supabase Storage]
  Files -->|short lived read URL| Browser
  DB -->|row policies| RT[Supabase Realtime]
  RT -->|invalidate cached reads| Browser
  API -->|optional structured plan| Model[LLM provider]
  Redis[(Redis)] <--> Worker[BullMQ worker]
  Worker -->|scan warranties and persist notices| DB
```

## Request path

1. The client obtains an access token. Express verifies its signature, claims and database identity. A verified first signup creates only a customer or technician. All later authorizations use the stored role, account state and shop membership.
2. Routers parse UUIDs, filters, Zod bodies and pagination. The request repository scopes reads by customer, shop or administrator. Role checks on actions are stricter than read access. A frontend navigation guard provides the corresponding dashboard experience.
3. Repair services use the same locking path to reload current state. Each action has a source, destination, authorized role and prerequisites. Changes, history and notices share a transaction. A failed transition cannot leave a successful stock movement.
4. TanStack Query invalidates reads on successful mutations and rechecks after errors. Authorized Supabase changes invalidate active queries. A 30-second polling interval and focus refresh provide recovery if an event is missed. The browser fetches the server's current representation after invalidation.
5. The directory uses approved shops with active membership and active service categories. Aggregate ratings include only published reviews linked to completed repairs. No fallback ratings, synthetic availability or market price feed enter normal operation.

## Approval and inventory

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as API
    participant P as PostgreSQL
    participant T as Technician
    C->>A: Accept quote
    A->>P: Lock owned request and reread options
    A->>P: Validate expiry and shop, close alternatives, create job
    A->>P: Lock compatible parts in UUID order
    alt Complete bundle available
        A->>P: Reserve each line and record movements
    else A line is short
        A->>P: Record approval then awaiting parts with zero holds
    end
    A->>P: Persist history and participant notifications, commit
    A-->>C: Updated request
    opt Waiting for parts
        T->>A: Replenish and retry reservation
    end
    T->>A: Start work, then quality check
    A->>P: Consume holds and record installed parts once
    T->>A: Record handover
    A->>P: Commit completion, service record and any warranty
```

The API uses integer paise. A quote captures the part name and price so later inventory changes cannot reprice a submitted option. The [database guide](DATABASE_DESIGN.md) describes constraints, version checks and lock ordering.

## Decision support

An evaluation joins a customer-owned quote to its diagnosis, device, proposed life, warranty and compatible inventory. A policy classifies the cost ratio. The optional provider can order selected facts and choose a follow-up question. The server assembles the explanation from controlled text. The result, inputs, policy and source are saved together. A comparison is a point-in-time estimate. Recalculate it after terms or stock change. See [the decision rules](REPAIR_INTELLIGENCE.md).

## Failure handling and operational boundaries

- JSON errors include an HTTP code and human-readable message. Logs identify requests without recording the body, token or signed image link. Known conflicts map to HTTP 409.
- Images are uploaded before the referencing write. A failed write can leave an unlinked private object. A deployment needs a retention period and an operator cleanup procedure that checks both device and request references.
- The hourly worker scans a seven-day window in batches of 250. A database uniqueness key protects retries, concurrent workers and manual runs. Each job permits five attempts with exponential backoff beginning at 30 seconds. Redis loss does not erase persisted notifications. A downtime interval longer than the entire reminder window may cause a missed notice.
- Local development uses scrypt credentials, loopback PostgreSQL and signed local photo reads. Hosted mode uses Supabase. Neither Redis nor an LLM is on the transaction path for ordinary repairs.
- Status and inventory writes are serialized only for the affected rows. Data-heavy list reads include related history and quotes for each record. Capacity testing and smaller list projections should precede high-volume deployment.
