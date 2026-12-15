# FixoWise API reference

The [OpenAPI 3.1 document](openapi.json) describes the full REST surface, including request schemas, response fields and authentication requirements. The local API listens on `http://localhost:4000`. All paths below start with `/api/v1` except the health check. Use HTTPS for a hosted deployment.

```sh
curl --fail --silent --show-error http://localhost:4000/health
curl --fail --silent --show-error http://localhost:4000/api/v1/categories
curl --fail --silent --show-error 'http://localhost:4000/api/v1/shops?type=LAPTOP&page=1&limit=10'
```

## Identity and scope

Send the Supabase **access token** in the `Authorization: Bearer <access_token>` header. Hosted email signup, confirmation, sign-in and password recovery run through Supabase Auth. On first authenticated access, the API provisions a customer or technician profile. It subsequently loads the active account, application role and shop membership from PostgreSQL. The public signup flow cannot create administrators.

A customer's records belong to that customer. A technician's access follows their shop membership. An admin can inspect requests and service history across shops. Only the assigned shop's approved technicians can advance a repair. Only the customer who owns a request can choose a quote. Administrators have no override route for those operations.

The development-only endpoints require local mode. Signing out invalidates that account's existing local tokens. Never put tokens, passwords or signed image links in version control, analytics, exception reports or screenshots.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /health` | Public, outside version prefix | Check API and PostgreSQL connectivity |
| `POST /auth/register` | Local only | Supply name, email, password and optionally `technician: true` |
| `POST /auth/login` | Local only | Exchange email and password for a token and user summary |
| `POST /auth/logout` | Local signed-in user | Revoke local sessions |
| `GET /auth/me`, `GET /users/me` | Signed-in user | Read ID, role, email, demo flag, shop ID and profile |
| `PATCH /users/me` | Signed-in user | Supply name and optional phone and location |
| `GET /overview` | Signed-in user | Return dashboard counts and personal unread count |

## Encoding and response format

- Use JSON with `Content-Type: application/json` except for multipart uploads. The JSON body limit is 128 KiB. For cancellation and quote decisions, send an empty object or no body.
- All resource IDs are UUIDs. Supply a purchase date as `YYYY-MM-DD`. Send quote expiration as a future ISO 8601 timestamp with a time zone. Response timestamps use UTC.
- Amounts are **integer paise**. For example, a fictional ₹3,500 estimate is `350000`. The API caps amounts at 2,000,000,000 paise. A comparison ratio of `0.35` represents 35%.
- A single result uses `{"data": ...}`. A list uses `{"data": [...], "total": 42}`, where total counts all matching records. Use `page` starting at 1 and `limit` from 1 to 100. The default limit is 20. The small category catalogue returns both device and repair arrays as one result.
- Successful reads and updates return 200. Resource creation returns 201. The local signed preview returns JPEG bytes.
- Errors use `{"error":{"code":"HTTP_409","message":"This quote has expired."}}` or the corresponding status and message. Rate-limit errors use code `LIMIT`. Include the `X-Request-Id` response header when reporting a problem.

| Status | Meaning and client action |
| --- | --- |
| 400 | Correct malformed fields, missing evidence or an invalid upload. |
| 401 | Obtain a valid session before retrying. |
| 403 | Check account status, role, ownership or shop approval. |
| 404 | The record or endpoint is missing or outside the caller's visible scope. |
| 409 | Refresh state before deciding whether to retry. Examples include a duplicate request, a stale quote or an invalid transition. |
| 413 | Check body size and multipart file count. |
| 422 | Choose a matching shop, device model or compatible part. |
| 429 | Reduce request frequency and wait for the limiter to reset. |
| 500, 502 | Check the request ID, server logs and storage connectivity. Re-read state before repeating a write. |

## Catalogue, shops and devices

| Method and path | Access | Inputs and behavior |
| --- | --- | --- |
| `GET /categories` | Public | Active device and repair categories. Admins also see disabled records. |
| `GET /models` | Signed-in user | Filter by brand or model substring with `q`. |
| `POST /models` | Technician | Supply `type`, `brand` and `model` to register or reuse an exact model. |
| `GET /shops` | Public | Filter by `q` for name, `location` for entered text, `categoryId` and `type` for `SMARTPHONE` or `LAPTOP`. |
| `GET /shops/{id}` | Public for approved shops | Inspect shop details and ratings. Members and admins can also inspect private verification history. |
| `GET /shops/{id}/reviews` | Public | Published reviews tied to completed repairs. Reviewer identity and moderation reasons stay private. |
| `GET /shops/mine` | Technician | The caller's shop including verification history, or null before registration. |
| `POST /shops`, `PATCH /shops/{id}` | Technician | Supply the full `ShopInput` including private verification details. Edits require renewed approval. |
| `GET /devices`, `GET /devices/{id}` | Customer | List active devices or retrieve a specific owned device. |
| `POST /devices`, `PATCH /devices/{id}` | Customer | Create or update an owned device. Existing repair history locks its model identity. Serial numbers are write-only. |
| `DELETE /devices/{id}` | Customer | Archive the device while retaining repair records. |
| `POST /files` | Customer | Upload a single JPEG, PNG or WebP in multipart field `file` with a 5 MiB limit. Returns an opaque key. |
| `GET /files/{key}` | Authorized user | Issue a five-minute signed URL to the owner or an authorized participant. |
| `GET /files/{key}/preview` | Local signed URL | Redeem the returned signature and expiry exactly as issued. Hosted URLs point to private Supabase Storage. |

A device takes one `imageKey`. A repair request takes up to five distinct `imageKeys` uploaded by the same customer. The API checks ownership and existence before linking them. Upload keys and signed links have different purposes. Store the key in the request and fetch a fresh signed link for display.

## Repair workflow

Use the **request ID** throughout the workflow. The `/repairs/{id}` family also accepts a job ID after approval. Quote decisions take the **quote ID**. List filters `status`, `deviceId` and `hasQuotes=true|false` apply to both request and repair lists.

| Method and path | Access | Effect |
| --- | --- | --- |
| `GET /repair-requests`, `GET /repair-requests/{id}` | Scoped reader | Read requests, diagnosis, images, history, quotes, disputes and any job. |
| `POST /repair-requests` | Customer | Submit an owned device, issue category, symptoms, shop, optional photos and a new `idempotencyKey`. |
| `PATCH /repair-requests/{id}` | Customer | Edit `symptoms` while the request is still submitted. |
| `POST /repair-requests/{id}/cancel` | Customer or assigned technician | Cancel before work starts. Release holds and close outstanding or approved quotes. |
| `POST /repair-requests/{id}/disputes` | Customer | Submit `description`. Each request allows one unresolved dispute at a time. |
| `GET /repair-requests/{id}/quotes` | Scoped reader | List quotes with captured prices and line items. |
| `POST /repair-requests/{id}/quotes` | Assigned technician | Submit a quote after diagnosis. Additional options can follow while pending or after rejection. |
| `POST /quotes/{id}/accept` | Customer | Approve one unexpired quote, close competing quotes and attempt a complete reservation. |
| `POST /quotes/{id}/reject` | Customer | Reject a pending quote. The request stays pending if other unexpired options remain. |
| `GET /repairs`, `GET /repairs/{id}` | Scoped reader | List requests with jobs or retrieve a single scoped repair. |
| `GET /repairs/{id}/history` | Scoped reader | Read the chronological actor and status history. |
| `POST /repairs/{id}/transition` | Assigned technician | Perform one permitted action from the table below. |
| `POST /repairs/{id}/review` | Customer | Supply integer `rating` from 1 to 5 and `comment` of 5–2,000 characters. One review per completed job. |

The transition endpoint accepts a `status` field and the additional fields below. The service checks the current state, actor and prerequisites inside the transaction. Quote creation, decisions and cancellation have dedicated routes.

| Requested status | Allowed current state | Additional input or effect |
| --- | --- | --- |
| `UNDER_REVIEW` | `SUBMITTED` | Start review. |
| `DIAGNOSED` | `UNDER_REVIEW` | Include `findings` of 5–3,000 characters. |
| `UNREPAIRABLE` | `UNDER_REVIEW`, `DIAGNOSED` | Include `findings`. This ends the workflow. |
| `QUOTE_ACCEPTED` | `AWAITING_PARTS` | Retry reservation after restocking. Already secured jobs return their current state. |
| `IN_REPAIR` | `QUOTE_ACCEPTED` | Begin work. |
| `QUALITY_CHECK` | `IN_REPAIR` | Confirm installation. Consume each held part exactly once. |
| `READY_FOR_HANDOVER` | `QUALITY_CHECK` | Record readiness. |
| `COMPLETED` | `READY_FOR_HANDOVER` | Include `workPerformed`, `finalCost`, `warrantyDays` and, if positive, `warrantyTerms`. |

### A worked request

The following fictional example illustrates how to connect records. Replace every example UUID with the corresponding returned ID and generate a fresh idempotency UUID for each new request. Use the same key when retrying an uncertain submission. A duplicate returns 409. Refresh the request list to locate the first successful write.

`POST /api/v1/repair-requests`

```json
{
  "deviceId": "11111111-1111-4111-8111-111111111111",
  "categoryId": "22222222-2222-4222-8222-222222222222",
  "shopId": "33333333-3333-4333-8333-333333333333",
  "symptoms": "The laptop turns off when the charger is disconnected.",
  "imageKeys": [],
  "idempotencyKey": "44444444-4444-4444-8444-444444444444"
}
```

The assigned technician starts review and submits findings. The shop can then propose an option. Use a future expiry and a compatible inventory ID. The service reads the unit cost from stock and captures it on the quote line. A labour-only quote uses an empty `items` array.

`POST /api/v1/repair-requests/{requestId}/quotes`

```json
{
  "laborCost": 50000,
  "additionalCost": 0,
  "estimatedDays": 2,
  "warrantyDays": 90,
  "warrantyTerms": "Fictional coverage for a replacement battery under ordinary use.",
  "expiresAt": "2030-01-02T12:00:00+05:30",
  "expectedLifeMonths": 18,
  "items": [{ "partId": "55555555-5555-4555-8555-555555555555", "quantity": 1 }]
}
```

An example part at 300,000 paise makes a 350,000-paise quote. The customer enters a fictional replacement estimate of 1,000,000 paise to compare costs.

`POST /api/v1/intelligence/evaluate`

```json
{
  "quoteId": "66666666-6666-4666-8666-666666666666",
  "replacementCost": 1000000
}
```

The ratio in this example is 0.35. Accepting an offer is a separate action. Repeating acceptance of the same still-approved quote returns current state. A competing acceptance returns 409. A shortage returns a successful approval with `AWAITING_PARTS` and zero holds. Recheck `data.status` before offering the next action.

## Inventory, decisions and service records

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /inventory` | Technician | List the shop's stock. Optional `modelId` limits results to compatible parts. |
| `POST /inventory` | Technician | Supply name, SKU, on-hand quantity, unit cost, compatible model IDs and optional supplier reference. |
| `PATCH /inventory/{id}` | Technician | Update at least one editable field. The new on-hand count must cover reservations. |
| `GET /inventory/{id}/movements` | Technician | List stock adjustments, holds, releases and installations. |
| `POST /intelligence/evaluate` | Customer | Evaluate a quote with an optional positive replacement cost. No estimate produces an insufficient-information result. |
| `GET /repair-requests/{id}/recommendation` | Customer | Read the newest stored result across that request's quotes, or null. Match its `quoteId` to the selected offer. |
| `GET /warranties`, `GET /warranties/{id}` | Scoped reader | Read issued coverage with service record and installed parts. |
| `GET /notifications` | Signed-in user | Read personal notification history, newest first. |
| `PATCH /notifications/{id}/read` | Recipient | Mark a notice read without replacing an existing read time. |

Use `GET /repairs?status=COMPLETED` for the complete service history, including repairs without coverage. The actual handover terms live under `job.serviceRecord.warranty`. A null warranty means that no warranty was issued. See the [decision rules](REPAIR_INTELLIGENCE.md) and [stock accounting](DATABASE_DESIGN.md#stock-accounting) for the underlying calculations.

## Administration

Every route below requires an active admin account. State-changing operations write an audit record in the same transaction.

| Method and path | Purpose |
| --- | --- |
| `GET /admin/overview` | Read user, shop and repair counts, monthly completions, quote acceptance and low stock. |
| `GET /admin/shops`, `GET /admin/shops/pending` | Read all registrations or pending applications with verification history. |
| `POST /admin/shops/{id}/approve`, `POST /admin/shops/{id}/reject` | Supply `reason` to approve, decline or revoke verification. |
| `GET /admin/users`, `PATCH /admin/users/{id}` | Inspect account state or supply `active` and `reason` to change another account. |
| `GET /admin/reviews`, `PATCH /admin/reviews/{id}` | Inspect moderation history on reviews or set `status` to `PUBLISHED` or `HIDDEN` with a `reason`. |
| `GET /admin/disputes`, `PATCH /admin/disputes/{id}` | Inspect disputes or close one with a `resolution`. |
| `POST /admin/categories` | Create a repair category by `name`. |
| `PATCH /admin/categories/{id}` | Set `active` and specify `kind` as `devices` or `repairs`. |
| `GET /admin/audit-logs` | Inspect actor, action, target, timestamp and recorded reason. |

## Maintaining the specification

Run the following from the repository root after installing the workspace dependencies.

```sh
npm run db:generate
node --import tsx scripts/openapi.ts
```

The [generator](../scripts/openapi.ts) derives workflow input schemas from Zod and enumerates operations, output shapes, access boundaries and additional constraints explicitly. Update both the router and generator when routes change. Database state, authorization, expiry, stock compatibility and transaction semantics require runtime checks even if a JSON payload satisfies its schema.
