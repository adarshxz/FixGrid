# Testing FixoWise

## Reproduce the checks

Use Node.js 22.12 or newer and run the commands from the repository root. The test runner needs a normal user account, writable temporary storage, and permission to bind loopback ports. PostgreSQL refuses to run as root.

```sh
npm ci
npm run db:generate
npm run typecheck
npm run lint
npm test
npm run test:integration
npx playwright install chromium
npm run test:e2e
npm run build
```

On Linux CI, use `npx playwright install --with-deps chromium` when the runner lacks browser libraries. On macOS, the Playwright configuration selects system Chrome if it finds the installed app. The other supported path uses Playwright Chromium.

Run one scenario during debugging with a test title pattern.

```sh
npm run test:integration -- -t "last item"
npm run test:e2e -- --grep "laptop intake"
```

Browser failure screenshots and diagnostic context land in the ignored `test-results/` directory. These can contain entered form data and should stay private. The browser suite runs serially with retries disabled.

## Environment and isolation

`tests/postgres.ts` starts a separate PostgreSQL 17 cluster for each integration or browser command. Each cluster gets a new temporary directory, a loopback TCP port, SCRAM authentication and random credentials. The runner replaces `DATABASE_URL` and `DIRECT_URL` before invoking Prisma. It applies the committed SQL migrations, then runs the local demonstration seed in a transaction. The normal completion and failure paths stop PostgreSQL and remove the disposable cluster.

Integration tests check the disposable database marker and URL before sending requests. The seed refuses hosted or production targets, generates separate password hashes for each account, and never resets an existing user's password. The browser runner also starts Express and Next.js with dedicated loopback ports and isolates its Next.js cache in `apps/web/.next-e2e/`. It supplies fresh credentials and local API configuration. An existing development server, live Supabase credentials, Docker and an LLM key are unnecessary.

For interactive use, `npm run db:local` starts a **persistent** development cluster under `.local/postgres`. It reads the local `fixgrid` database URL from the root environment. The tests do not target this database. Retain the local database password across restarts.

## Coverage

| Suite | Evidence checked |
| --- | --- |
| [Domain rules](../apps/api/src/modules/engine.test.ts) | Cost-ratio boundaries, missing information, configurable policies, deterministic fallback for unavailable or invalid model output, role and state guards, quote validation, stock and warranty expiry |
| [HTTP and database integration](../tests/integration.test.ts) | Registration, role and ownership checks, session revocation, encrypted serials, private image access, shop verification and filtering, workflow transitions, quotes, reservations, service records, warranty, review moderation, dispute resolution, notifications, audit logs and metrics |
| [JWT middleware](../tests/supabase.test.ts) | ES256 signature and project key checks, issuer, audience, expiration, account provisioning, anonymous users, metadata edits and account suspension |
| [Playwright](../tests/workflow.spec.ts) | Browser sign-in, signup, role boundaries, shop registration and approval, audit logs, public directory filters, persistent notification state, mobile administration, theme persistence and the customer-to-shop repair journey |

The Supabase-mode suite generates an ephemeral ES256 key and substitutes only the public JWKS HTTP response. It sends signed tokens through the real API middleware and reads profiles from PostgreSQL. Its results establish application-side token checks. Live Supabase account creation and token issuance need separate validation.

## What the concurrency tests prove

1. Two simultaneous submissions with the same customer and idempotency key yield one request and one conflict. The losing transaction adds no duplicate history or notifications.
2. Two approvals for competing quotes on one request yield one accepted quote and one job. Cancellation releases the hold exactly once.
3. Two jobs race for the last component in a two-part bundle. The line order is reversed in the second quote. One job obtains the entire bundle. The other is approved financially and waits for stock with zero holds. Cancelling the first job makes a retry possible.
4. Two authorized technicians from the same shop retry different waiting jobs after a single unit is restocked. One succeeds and the other receives a conflict. Repeating the winning retry creates no additional hold or stock movement.
5. Two concurrent installation attempts produce one consumed reservation, one quantity deduction and one installed-part record. A separate direct write verifies that PostgreSQL rejects a reserved quantity above on-hand stock.
6. Simultaneous calls to the reminder service, followed by a retry, create one notification per eligible warranty. The test exercises the database deduplication and seven-day reminder window independently of the queue scheduler.

These are concurrent requests to one Express application with independent Prisma transactions. They test correctness under contention, without measuring capacity or latency under production traffic.

## Browser walkthrough

The main test uses independent browser sessions for a customer and a technician. It registers a Dell laptop, submits the six-step battery request and records the shop's findings. The shop quotes one compatible battery and labor. The customer enters a fictional ₹10,000 replacement cost and sees a 35% ratio for the ₹3,500 repair. The test inspects the recommendation, approves the quote, verifies reservation visibility, progresses through quality checks and handover, and confirms the service record and the customer's verified review.

The verification test opens separate technician, administrator and guest sessions. The guest cannot find the pending shop. After approval, the administrator sees the decision in the audit log. The technician marks the notification as read and reloads to confirm persistence. The guest filters the directory by name, location, device and category, then opens the listing and checks that private evidence and the verification reason stay out of public view.

Two tests use a 390 × 844 viewport. One checks both the pending applications and the full shop list. The other switches themes, reloads the page, chooses a shop and signs in to request an estimate. It checks that the destination still includes the selected shop. Both check for horizontal overflow.

All six browser scenarios passed locally on 14 December 2026 using Chrome on macOS, Express, Next.js in development mode and disposable PostgreSQL. Retries were disabled. The browser tests use the development-only local authentication mode.

## Checks for a configured deployment

Use a dedicated staging project and synthetic users. Keep live customer records outside the test project.

- Complete email signup, confirmation and password recovery through the configured callback URLs. Verify an expired link and an unapproved redirect destination fail safely.
- Subscribe from two customers and two shops. Only participants should see the repair update. Verify private storage, signed-link expiry, and read restrictions with unrelated authenticated users.
- Restart the worker during a reminder run and verify the same warranty generates a single notification. Check Redis connectivity, retry behavior and scheduler continuity on the selected host.
- If model assistance is enabled, inspect an actual structured response and verify that a provider outage leaves the deterministic result available.
- Check production builds with the deployed API origin, TLS, health endpoint and browser CORS behavior. Repeat the browser journey on the hosted stack, including mobile layouts and keyboard navigation.

Successful local runs do not establish hosted availability or validate provider-specific configuration.

## Additional verification on 14 December 2026

The final local run passed 19 domain tests, 30 integration and JWT tests, and six browser scenarios. The disposable database creates `anon` and `authenticated` roles and a local `auth.uid()` function before migration. The policy check switches roles to verify participant reads, suspension and denial of raw inventory and notification writes. A reminder test runs duplicate and overlapping scans against a seven-day window.

A separate Redis 7.4.12 instance on loopback ran a BullMQ scheduled scan against the local seed. It inserted one upcoming warranty notification. Separate clean-install checks built both applications, verified the compiled API health endpoint and local authentication, and loaded the shop directory and dashboard in Chrome against the compiled servers. The production dependency audit reported zero known advisories at the time of the run. Re-run these checks when dependencies or provider settings change.
