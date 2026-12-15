# FixoWise — Repair Smarter. Waste Less.

**Major project report · Computer Science**

## Abstract

FixoWise connects electronic device owners, repair technicians and platform administrators. It addresses three decisions that depend on one another. A customer needs to identify a suitable shop, understand what the technician proposes and decide whether the repair is worthwhile. The technician must know whether the shop can fulfil the approved work. The system links itemised quotations to compatible inventory and preserves the history of each decision through handover.

The implementation uses a TypeScript web client and REST API over PostgreSQL. A state machine limits repair actions to authorized actors. A reservation transaction locks affected stock rows in a consistent order and allocates a complete bundle or no parts. A configurable decision algorithm compares the quote with a replacement price supplied by the customer. An optional language model can select the evidence to emphasize without changing the decision. Local evaluation included concurrent transactions, role isolation and a browser journey from device registration to verified review.

## 1. Introduction and problem statement

A repair involves observations, estimates and commitments made at different times. A phone owner initially knows a symptom. A shop later records a diagnosis. A quotation describes the proposed work and a technician eventually records what was actually done. Combining these facts in a single editable status field would make it difficult to establish who approved a cost or which warranty was issued.

There is also a resource allocation problem. Two repair jobs can both appear feasible when the last compatible battery is on a shelf. If both customers approve the work simultaneously, independent reads of that stock count can lead to two promises for one unit. The application must associate the physical unit with only one job while explaining the shortage to the other customer.

A third problem is uncertainty. A low repair price may be unattractive if the repaired device is expected to last only a short time. A replacement cost that the customer never provided cannot support an economic recommendation. The system needs to show the inputs and explicitly return an uncertain result where appropriate.

## 2. Objectives

1. Show approved shops with capabilities, locations and reviews based on completed work.
2. Separate customer symptoms, technician findings, proposed costs and final handover details.
3. Enforce a single approved quote and safe inventory allocation under concurrent requests.
4. Explain a repair decision using recorded evidence and adjustable thresholds.
5. Preserve a digital service record with actual warranty dates and a traceable repair history.
6. Provide administrative oversight, review moderation and evidence of privileged decisions.

## 3. Existing approaches and limitations

The following comparison describes common design patterns. It is a conceptual analysis, with no claim of a market-wide user study.

| Approach | Useful property | Gap relevant to this project |
| --- | --- | --- |
| General directory | Helps a customer locate a provider | A listing alone cannot establish whether a reviewer completed a job at that shop. |
| Paper work order or separate spreadsheets | Captures findings and stock counts cheaply | Approval and stock allocation can be recorded independently and disagree under concurrent updates. |
| Price-only comparison | Makes the repair fraction easy to understand | It omits parts, support duration and expected life. |
| Free-form generated recommendation | Can communicate trade-offs in natural language | Unsupported claims are hard to reproduce or audit. |

## 4. Proposed system and requirements

Each repair request identifies one device, one issue category and one eligible shop. A shop can provide different options for that request. The customer chooses one, rejects offers or cancels before work begins. Inventory belongs to the shop and compatibility refers to exact device models.

### Functional requirements

| Actor | Main activities | Acceptance evidence |
| --- | --- | --- |
| Customer | Register and archive devices, upload photos, submit requests, compare quotes, track work, inspect records, initiate disputes and review completed jobs | The customer browser journey and ownership tests |
| Technician | Submit shop details, manage stock, diagnose, quote, retry allocation, install parts, complete quality checks and record handover | The shop registration journey and transaction tests |
| Admin | Decide applications, suspend accounts, resolve disputes, moderate reviews, manage categories and inspect activity | Mobile verification flow, HTTP authorization tests and audit log assertions |

### Non-functional requirements

- **Consistency.** Stock counters stay within database constraints, quote acceptance is unique per request and a handover has at most one service record.
- **Confidentiality.** Access is checked at the API and for direct Realtime reads. Uploaded objects remain private. Serial numbers are encrypted and absent from response bodies.
- **Recoverability.** Notification writes accompany business changes. Scheduler retries are deduplicated, and missing model output does not prevent a comparison.
- **Usability.** The interface supports light and dark themes, keyboard focus, responsive navigation, a six-step request form and reduced-motion preferences.
- **Maintainability.** Typed contracts, migrations, domain services, OpenAPI and independent test databases allow changes to be reviewed and repeated.

## 5. System architecture

```mermaid
flowchart TB
  C[Customer] --> Web[Next.js App Router]
  T[Technician] --> Web
  A[Administrator] --> Web
  Web --> Auth[Supabase Auth]
  Web --> API[Express and Zod]
  API --> S[Scoped services and lifecycle rules]
  S --> P[Prisma]
  P --> DB[(PostgreSQL)]
  S --> Store[Private image storage]
  S --> I[Deterministic classifier]
  I -. optional .-> AI[Structured explanation planner]
  DB --> R[Supabase Realtime]
  R --> Web
  Redis[(Redis)] --> Q[BullMQ worker]
  Q --> DB
```

The web application uses React Hook Form and Zod for authentication forms, TanStack Query for reads and cache invalidation, and Recharts for completion trends. Express verifies signed identities, loads the current database role and applies action-specific authorization. Prisma manages relations and transactions. A few parameterized SQL operations provide explicit locks and grouped reporting. [Architecture details](ARCHITECTURE.md) describe failure handling and module boundaries.

### Data-flow diagram

```mermaid
flowchart LR
  Owner[Customer] -->|Device and symptoms| Intake((1. Intake))
  Directory[(Verified shops and categories)] --> Intake
  Intake --> Requests[(Requests and images)]
  Requests -->|Assigned work| Quote((2. Diagnose and quote))
  Shop[Technician] -->|Findings and line items| Quote
  Quote --> Options[(Quote versions)]
  Options --> Compare((3. Compare costs))
  Owner -->|Replacement estimate| Compare
  Compare -->|Factors and decision| Owner
  Options --> Commit((4. Approve and allocate))
  Owner -->|Quote selection| Commit
  Commit <--> Inventory[(Parts and holds)]
  Commit --> Jobs[(Job and timeline)]
  Jobs --> Work((5. Repair and handover))
  Shop -->|Progress and actual terms| Work
  Work --> Inventory
  Work --> History[(Service record and warranty)]
  History -->|Proof of completed work| Review((6. Verify review))
  Owner -->|Rating and comment| Review
  Review --> Directory
  Admin[Admin] -->|Verification and moderation| Directory
  Admin --> Audit[(Audit log)]
```

## 6. Database design

### Core entity relationships

```mermaid
erDiagram
  USER ||--o| PROFILE : has
  USER ||--o{ DEVICE : owns
  USER ||--o| SHOP_MEMBER : joins
  REPAIR_SHOP ||--o{ SHOP_MEMBER : authorizes
  REPAIR_SHOP ||--o{ SHOP_VERIFICATION : submits
  DEVICE_MODEL ||--o{ DEVICE : describes
  DEVICE ||--o{ REPAIR_REQUEST : requires
  REPAIR_SHOP ||--o{ REPAIR_REQUEST : receives
  REPAIR_REQUEST ||--o| DIAGNOSIS : records
  REPAIR_REQUEST ||--o{ REPAIR_QUOTE : offers
  REPAIR_REQUEST ||--|{ REPAIR_STATUS_HISTORY : tracks
  REPAIR_QUOTE ||--o{ QUOTE_LINE_ITEM : contains
  REPAIR_QUOTE ||--o{ REPAIR_RECOMMENDATION : informs
  REPAIR_QUOTE ||--o| REPAIR_JOB : authorizes
  REPAIR_REQUEST ||--o| REPAIR_JOB : creates
  REPAIR_SHOP ||--o{ INVENTORY_PART : stocks
  DEVICE_MODEL ||--o{ PART_COMPATIBILITY : supports
  INVENTORY_PART ||--o{ PART_COMPATIBILITY : fits
  INVENTORY_PART ||--o{ INVENTORY_RESERVATION : allocates
  REPAIR_JOB ||--o{ INVENTORY_RESERVATION : holds
  REPAIR_JOB ||--o{ REPAIR_PART_USED : installs
  REPAIR_JOB ||--o| SERVICE_RECORD : produces
  SERVICE_RECORD ||--o| WARRANTY : covers
  REPAIR_JOB ||--o| REVIEW : permits
```

UUIDs identify records across the API. Foreign keys preserve ownership and join history to requests. Model compatibility is a join table. A submitted line captures name, quantity and unit price so inventory edits cannot silently reprice an existing offer. The recommendation stores the exact evaluation context as a versioned JSON snapshot. The [complete design](DATABASE_DESIGN.md) covers additional entities, indexes, unique constraints and check constraints.

## 7. Repair lifecycle and algorithms

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW
  UNDER_REVIEW --> DIAGNOSED
  UNDER_REVIEW --> UNREPAIRABLE
  DIAGNOSED --> UNREPAIRABLE
  DIAGNOSED --> QUOTE_PENDING
  QUOTE_PENDING --> QUOTE_REJECTED
  QUOTE_REJECTED --> QUOTE_PENDING
  QUOTE_PENDING --> QUOTE_ACCEPTED
  QUOTE_ACCEPTED --> AWAITING_PARTS
  AWAITING_PARTS --> QUOTE_ACCEPTED
  QUOTE_ACCEPTED --> IN_REPAIR
  IN_REPAIR --> QUALITY_CHECK
  QUALITY_CHECK --> READY_FOR_HANDOVER
  READY_FOR_HANDOVER --> COMPLETED
  SUBMITTED --> CANCELLED
  UNDER_REVIEW --> CANCELLED
  DIAGNOSED --> CANCELLED
  QUOTE_PENDING --> CANCELLED
  QUOTE_REJECTED --> CANCELLED
  QUOTE_ACCEPTED --> CANCELLED
  AWAITING_PARTS --> CANCELLED
  CANCELLED --> [*]
  COMPLETED --> [*]
  UNREPAIRABLE --> [*]
```

The guards consider both role and action. A generic progress call cannot approve a quote. Rejecting one of several open offers leaves the remaining options available. When the last valid offer is rejected, the technician may submit a revised estimate. Handover requires a work description, final cost and explicit duration. Positive coverage requires terms.

### 7.1 Quote approval and reservation

The service resolves the request under the customer's scope, locks its row and reads the latest quote state. A repeated approval of the same selected quote returns the existing outcome. A competing approval fails after the first commits. A partial unique index supplies a second enforcement point.

For each part, let H be physical on-hand units and R be held units. Available stock is H − R. The database requires 0 ≤ R ≤ H. For a bundle of distinct parts the service acquires row locks in sorted UUID order, checks compatibility, then verifies every required quantity before changing counters.

| Event for quantity q | New on-hand | New reserved | Effect |
| --- | ---: | ---: | --- |
| Reserve | H | R + q | A job-specific hold is created. |
| Cancel | H | R − q | An unused hold is released. |
| Install | H − q | R − q | Cumulative consumption increases by q. |

If a single line is short, the job records customer approval followed by awaiting parts. It holds no stock. After replenishment, a technician retries allocation. Transition to quality check consumes holds exactly once. Each movement records the actor and time. A transaction failure rolls back counters, status, events and messages together.

### 7.2 Repair decision

For a positive replacement estimate P and repair total C, the ratio is C / P. The service uses integer paise for amounts and compares the unrounded ratio. With default project policy, the first matching condition determines the result.

| Condition | Result |
| --- | --- |
| Missing price, invalid quote or insufficient feasibility evidence | Insufficient information |
| Ratio at least 70% | Replacement worth considering |
| Ratio at most 40%, compatible stock secured or available, estimated life at least 12 months and coverage at least 30 days | Repair recommended |
| Other evidence combinations | Compare options |

In the fictional browser test, ₹3,500 divided by ₹10,000 is 35%. A low ratio alone does not resolve uncertainty about usable life or warranty. The engine exposes these factors independently. A model can select a subset of the six computed statements and a question topic. Any invalid response triggers the deterministic fallback. The [policy reference](REPAIR_INTELLIGENCE.md) explains configuration and limits.

## 8. Implementation details

The customer wizard submits an idempotency key with the device, issue, symptoms, photographs and chosen shop. A unique customer/key pair prevents repeat submission. The shop receives a persistent notice. The authentication layer prevents roles from being edited via profile updates. Device photos are decoded, normalized and referenced by private keys. Signed reads expire after five minutes.

The completed service record separates the final recorded cost from the approved quote. When coverage is granted, its end is calculated from the handover time and duration. The worker scans upcoming expiry dates and inserts a unique reminder. A published rating contributes to the shop average only through a completed job. Moderation and shop approval actions leave a database audit trail. The admin dashboard shows the last six months of completed service records, including months without completions. Quote acceptance uses currently accepted quotes divided by all quotes, and displays an empty value when there are none.

## 9. Testing methodology, results and evaluation

The evaluation used synthetic Indian repair scenarios, disposable PostgreSQL 17 databases and isolated browser sessions. Each integration run created a cluster, applied both SQL migrations and seeded fictional data. The JWT suite used an ephemeral ES256 key set. RLS checks used PostgreSQL roles with a local implementation of the JWT subject function. These tests exercised application and database authorization without sending user data to external providers.

| Local check, 14 December 2026 | Observed result |
| --- | --- |
| Vitest domain suite | 19 passed |
| Supertest, database and JWT suites | 30 passed |
| Playwright on Chrome | 6 passed with retries disabled |
| TypeScript, ESLint and production compilation | Passed |
| Fresh npm install and compiled server smoke test | Health, sign-in, directory and customer dashboard passed |
| Redis 7.4.12 and BullMQ | Scheduled worker created one expiring-warranty notice on the demo database |

The last-unit tests exercised competing customers and technician retries. Only one complete bundle was reserved. The other job remained unallocated until sufficient stock became available. Tests also checked competing choices for a single request, double consumption, cancellations, role violations, private files, notification deduplication and disallowed direct database writes. [Testing notes](TESTING.md) describe reproduction.

These results establish behavior for the exercised workloads. They do not measure population-level savings, waste reduction, provider uptime, production throughput or prediction accuracy.

## 10. Limitations and future scope

The implementation handles smartphones and laptops. Model compatibility uses the recorded model identity, so inconsistent spelling can produce distinct catalogue entries. One request targets one shop. The system does not independently certify technician skill, validate market prices or predict physical failure. Its configurable thresholds are decision aids. Manual verification, registration edits requiring renewed approval and stock shortages can delay work.

No hosted release was performed. Email delivery, the live Realtime publication, provider-specific storage permissions and external model behavior need staging checks. Operational priorities include testing restoration from backups, measuring latency under representative load, reviewing upload retention and evaluating decision thresholds against consented repair outcomes. These are future evaluation activities.

## 11. Conclusion

The central engineering result is a traceable link from a customer's approval to a specific job, compatible stock and a final service record. The interface can explain why an approved job is waiting and which inputs produced a recommendation. The local tests demonstrate those links under normal use, invalid requests and contention for scarce parts. The next release gate is a verified hosted deployment following the [deployment guide](DEPLOYMENT.md).
