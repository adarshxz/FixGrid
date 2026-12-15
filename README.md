# FixGrid

**Repair Smarter. Waste Less.**

FixGrid coordinates smartphone and laptop repairs. A customer can choose a verified shop, compare itemised options, track work and keep a service record. A technician can quote from compatible stock and reserve parts without overselling them. A cost comparison explains how much of a replacement price the repair would consume.

[Architecture](docs/ARCHITECTURE.md) · [Project report](docs/MAJOR_PROJECT_REPORT.md) · [API](docs/API_REFERENCE.md) · [Deployment](docs/DEPLOYMENT.md)

[Open FixGrid](https://fixgrid-15bb1.vercel.app/) · [Find a repair shop](https://fixgrid-15bb1.vercel.app/shops)

## Firebase development

With Neon configured, run `npm run dev` from the workspace root. Only run `npm run db:local` when using a local PostgreSQL connection. Open [signup](http://127.0.0.1:3000/signup), choose Customer or Repair shop, verify the email and log in. The local demo credentials work only in local auth mode.

Set both auth modes to `firebase` and use the three public web settings listed in [the environment example](.env.example). Enable Email/Password in Firebase Authentication and publish [these rules](firestore.rules) on the default Firestore database. The API validates Firebase ID tokens and reads the account's initial name and role choice with the user's token. After provisioning, PostgreSQL controls role assignments. Firestore also synchronizes dashboard refreshes between sessions of the same verified user. Updates from other accounts appear through polling.

Use a dedicated PostgreSQL database for each Firebase project. For Neon, put the pooled connection in DATABASE_URL and the direct connection in DIRECT_URL. Keep both in the ignored root .env and require TLS. Run `npm run db:migrate` on a new database and avoid the demo seed.

Firebase mode compresses each photo to JPEG and encrypts it with AES-256-GCM before writing to the private_photos table. Back up DATA_KEY securely and keep it stable across deployments. Losing it makes stored photos unreadable. Keep a separate strong JWT_SECRET for five-minute photo preview links. Share these links only with authorized viewers. The encrypted photo limit is 30 MiB per account and 600 MiB overall, shared with the same PostgreSQL plan as the repair records. Production requires a same-origin /api/v1 reverse proxy for photo previews. No Firebase service account key is needed.

## Start a local demonstration

Use Node.js 22.12 or newer, npm and a regular user account. Run commands at the repository root. No hosted account or AI key is needed. A fresh install downloads native binaries for PostgreSQL, Prisma, Sharp and Next.js.

**First terminal, fresh checkout**

```sh
npm ci
npm run setup:local
npm run db:generate
npm run db:local
```

Leave PostgreSQL running. The setup command creates a private, ignored `.env` once. If this workspace is already configured, keep the existing file and skip setup. A local server already on port 55432 should be reused. Retain its password for later restarts.

**Second terminal**

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

Open [FixGrid](http://localhost:3000), [repair shops](http://localhost:3000/shops) or the [API health check](http://localhost:4000/health). Use `localhost` for the web address to match the API's allowed origin. Stop each foreground process with Ctrl+C. On subsequent starts, run `npm run db:local`, apply any new migrations, then run `npm run dev` in a second terminal.

### Optional Docker services and reminders

With Docker Compose, `docker compose up -d --wait` starts PostgreSQL and Redis instead of the embedded server. The two Postgres modes use separate data directories and the same port. Choose one. Run the same migration, seed and dev commands against the selected database. If already using embedded Postgres, `docker compose up -d --wait redis` starts Redis alone. Use `docker compose stop` to stop these services.

Run `npm run worker` in a third terminal with Redis available. The worker schedules hourly checks for warranties expiring within seven days. Without Redis, run `npm run reminders:once` to perform the same check manually. A recurring scheduler is needed for automatic reminders. The API commits repair notifications directly with each change, independently of the worker.

## Demo accounts

All seeded people, shops, locations, diagnostics, reviews, warranty terms and prices are fictional. Profiles and demo listings are labelled. The seed accepts local development databases only. Running it again leaves the existing demonstration intact.

| Sign-in email | Role | Password variable in the local .env |
| --- | --- | --- |
| customer@demo.fixgrid.test | Customer with requests, quotes and a completed repair | DEMO_PASSWORD |
| customer2@demo.fixgrid.test | Second customer for isolation checks | DEMO_PASSWORD |
| technician@demo.fixgrid.test | Approved shop | DEMO_PASSWORD |
| technician2@demo.fixgrid.test | Pending shop | DEMO_PASSWORD |
| admin@demo.fixgrid.test | Administrator | DEMO_ADMIN_PASSWORD |

Use the generated values privately. Never share the file. Local sessions are tab scoped. For simultaneous roles, use separate browser profiles or independent tabs opened directly at the login URL.

![Customer dashboard with fictional devices, requests and notifications](docs/images/customer.png)

### Interview walkthrough

1. Sign in as the first customer. Open **Quotes** and inspect the two fictional display estimates. Enter your own comparison price. Expand **Factors and assumptions** to inspect policy inputs.
2. For a new request, add a **Dell Inspiron 15 3520** laptop. Choose Battery, describe the symptoms and select Circuit House (Demo). The exact model has compatible stock in the seed.
3. Sign in as the approved technician. Open **Incoming requests**, start review, record findings and create a quote. Add a compatible battery, labor, expected life and terms. Optionally submit an alternative quote.
4. Approve one offer as the customer. Check the reserved count in **Inventory**. Progress the repair as the technician. Starting quality check records the installation. At handover, record actual work, cost and coverage.
5. Return to **Service history** as the customer. Inspect the record and submit one verified review. As admin, review the pending application, verify its directory visibility after approval and inspect **Audit logs**.

Local screens refresh after mutations and periodically while open. A configured Supabase project adds authorized Realtime events, email confirmation, password recovery and private storage. Use [the hosted setup guide](docs/DEPLOYMENT.md) for those services.

## Engineering checks

| Command | What it checks |
| --- | --- |
| `npm run typecheck` and `npm run lint` | Strict TypeScript, ESLint and Next.js rules |
| `npm test` | Decision thresholds, fallback output, lifecycle, warranty, quote and inventory rules |
| `npm run test:integration` | Supertest, real migrations, concurrent transactions, private uploads, JWT checks, reminder deduplication and row policies |
| `npm run test:e2e` | Six browser journeys with a fresh PostgreSQL cluster. Install Chromium with `npx playwright install chromium` if needed |
| `npm run build` | Prisma generation, Express and job bundles, Next.js production build |
| `npm run openapi` | Regenerate the [machine-readable specification](docs/openapi.json) |

## Project map

- [Web](apps/web/src) contains Next.js App Router pages, dashboard features, TanStack Query hooks, Tailwind, shadcn-style UI primitives, React Hook Form, Lucide and Recharts.
- [API](apps/api/src) contains Express routers, domain services, Pino logging, identity checks, storage and the BullMQ worker.
- [Database](packages/database/prisma) contains the Prisma schema and PostgreSQL migrations. [Shared](packages/shared/src) contains Zod contracts and types.
- [Database design](docs/DATABASE_DESIGN.md), [repair intelligence](docs/REPAIR_INTELLIGENCE.md), [security](docs/SECURITY.md) and [testing](docs/TESTING.md) explain implementation choices and remaining checks.

## Scope and release status

One request is submitted to one shop. A shop can offer multiple quotes. Comparing different shops requires separate requests. One technician account belongs to at most one shop, and multiple member records can authorize staff at that shop. There is no staff invitation UI. An administrator reviews registration evidence manually. A verified listing does not certify workmanship.

The local application has been tested against synthetic records. Hosted release, provider email delivery, Storage, Realtime, external model output, Docker Compose and GitHub-hosted CI still need environment-specific verification. See [deployment](docs/DEPLOYMENT.md) for required values, launch checks and provider constraints.
