# Deployment guide

## Current deployment

FixoWise uses Vercel project `fixgrid-15bb1`, Firebase email/password authentication and Firestore, and pooled Neon PostgreSQL in Singapore. The Vercel project serves Next.js and Express together. PostgreSQL stores encrypted private photos. The scheduled function at `/api/cron/reminders` checks for expiring warranties daily at 03:00 UTC. It requires the Vercel cron bearer secret. The local Redis worker is optional for this deployment.

### Update the live site

1. Run `npm ci`, `npm run db:generate`, `npm run typecheck`, `npm run lint`, `npm test` and `npm run test:integration` at the repository root.
2. Review any pending migrations and apply them with `npm run db:migrate` using the direct Neon URL. Never run the local demo seed on Neon.
3. Run `node scripts/prepare-vercel.mjs` at the root. It copies web sources, bundles the API, pins dependencies and generates Vercel configuration in `.local/production`. Never copy the root environment file into this directory.
4. From `.local/production`, run `vercel link --project fixgrid-15bb1 --scope adarshxzs-projects --yes` if unlinked. Confirm the target, then run `vercel deploy --prod`. This project uses manual CLI deployments.
5. Check `/api/health`, `/api/v1/shops?page=1`, `/signup` and `/login`. Anonymous requests to `/api/v1/auth/me` and `/api/cron/reminders` should return 401.

Keep DATABASE_URL, DATA_KEY, JWT_SECRET and CRON_SECRET sensitive and production-only. DATA_KEY must match the encryption key used for existing photos and device serials. Use the pooled database URL for the API. Keep DIRECT_URL only in the migration environment. Set both auth modes to firebase, TRUST_PROXY_HOPS to 1, WEB_ORIGIN to the public HTTPS origin, NEXT_PUBLIC_API_URL to /api/v1, and the three NEXT_PUBLIC_FIREBASE settings to the registered web app values. The public web settings are built into the client.

## Alternative Supabase hosting plan

| Component | Suggested deployment | Constraint |
| --- | --- | --- |
| Web | Vercel Next.js project with root directory `apps/web` | Use an eligible [Vercel plan](https://vercel.com/docs/plans/hobby). Public configuration is fixed during the build. |
| API | Node.js 22 web service on Render, built from the monorepo root | A [free web service](https://render.com/docs/free) can sleep after 15 idle minutes. Allow for cold starts in a demo. Choose an always-on instance for predictable latency. |
| Auth, PostgreSQL, Storage and Realtime | One dedicated Supabase project per environment | [Free projects](https://supabase.com/pricing) can pause after a week of inactivity. Check storage, backup, connection and Realtime quotas before launch. |
| Reminders | Separate persistent Node background worker and Redis-compatible Render Key Value with persistence and a no-eviction policy | Free [Key Value](https://render.com/docs/key-value) lacks persistence. Budget for the [worker and store](https://render.com/pricing) or use the scheduled option below. |

The API does not host WebSockets. Browsers connect directly to Supabase Realtime. Neither an ephemeral web filesystem nor a frontend serverless function stores photos or runs the continuous worker.

## 1. PostgreSQL and Supabase

1. Create an empty project. Keep public Data API access disabled or restricted during migration. Set up a protected PostgreSQL migration role owning the FixoWise tables, with schema creation privileges, access to `auth.uid()` and permission to grant SELECT to the authenticated role. For the simplest staging setup use the project's database owner. A different runtime role must be explicitly authorized for application tables and their RLS requirements. Never publish its credentials.
2. Copy connection strings from the project's Connect panel. Use the direct TLS URL or session pooler on port 5432 as `DIRECT_URL`. A persistent API can use the session pooler as `DATABASE_URL`. For transaction pooling, use port 6543 and add `pgbouncer=true` to the runtime URL. Start with a small connection budget such as `connection_limit=3` per process, allow capacity for migrations and adjust to the provider limit. Percent-encode passwords and require TLS. See [Supabase's Prisma guide](https://supabase.com/docs/guides/database/prisma).
3. From a clean release checkout with the two target URLs supplied by the deployment secret store, run the commands below. Check the displayed target before deploying. Do not run the local setup or seed commands.

```sh
npm ci --include=dev
npm run db:generate
npm run db:migrate
```

4. Run [realtime.sql](../packages/database/supabase/realtime.sql) in the Supabase SQL editor as project owner. It checks both read policies, publishes only the two needed application tables and creates a private `repair-images` bucket. Verify there are no broader project storage policies. Realtime must authorize reads with the user's JWT. Review [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes). The SQL assumes a fresh, dedicated project with the standard Auth roles, storage schema and publication.
5. Enable email/password sign-in and require confirmation. Configure the site URL as the exact HTTPS web origin. Allow the same origin's `/auth/callback` and its query-bearing variants for `next` and `recovery=1`. Keep the standard PKCE-compatible confirmation and recovery link templates. Use the same browser to start and complete each flow. Configure an email sender for the expected volume. Verify the signing key uses ES256 or RS256 and the [JWKS endpoint](https://supabase.com/docs/guides/auth/jwts) returns the active public key. Legacy symmetric signing is unsupported.

## 2. Configure the services

The names below correspond to [.env.example](../.env.example). In hosting dashboards set each variable individually. Never upload the local file. Use URLs without trailing slashes.

| Process | Variables |
| --- | --- |
| Web, build time | `NEXT_PUBLIC_AUTH_MODE=supabase`, `NEXT_PUBLIC_API_URL=https://<api-host>/api/v1`, `NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from project API settings |
| API | `NODE_ENV=production`, `AUTH_MODE=supabase`, `WEB_ORIGIN=https://<web-host>`, provider `PORT`, `DATABASE_URL`, `SUPABASE_URL` matching the public project URL, server-only `SUPABASE_SERVICE_ROLE_KEY` for storage, `DATA_KEY` containing 64 random hex characters |
| Database release job | `DATABASE_URL` and `DIRECT_URL` for the same target. Prisma generation and validation may also need both in the build environment. |
| Worker | `NODE_ENV=production`, `DATABASE_URL`, `REDIS_URL` from private service networking or a TLS Redis endpoint |
| Optional explanation layer on API | `LLM_URL` for the full HTTPS chat completions endpoint, `LLM_MODEL`, `LLM_API_KEY`. All three must be present. [Policy settings](REPAIR_INTELLIGENCE.md) are also read by the API. |

Generate the encryption key once using a secret manager or `openssl rand -hex 32` in a private terminal. Back it up separately. Local JWT and demo passwords are unnecessary in production. Set `TRUST_PROXY_HOPS=1` only when there is exactly one trusted reverse proxy that overwrites forwarding headers. Confirm rate limiting works for separate client IPs before launch.

## 3. Build and release

- **API and background worker** use Node 22.12 or newer at repository root. Build each with `npm ci --include=dev && npm run db:generate && npm run build -w @fixgrid/api`. Run `npm run db:migrate` once as a release step with the migration credentials. Start the API with `npm run start:api` and set the health path to `/health`. Start the background worker with `npm run start:worker`. Check its logs for a completed reminder scan. Keep the API and database in nearby regions.
- **Web** uses the Next.js preset, root directory `apps/web`, and access to workspace files outside that directory. Use the root lockfile. If manual commands are needed, set install to `cd ../.. && npm ci --include=dev` and build to `npm run build` from the web directory. Rebuild for every public environment change. Set the production domain to match the Auth and CORS origins. A standalone Node host can run `npm run start:web` after a root build.
- **Scheduled alternative** uses a managed scheduler on a Node host to execute `npm run start:reminders` hourly against the compiled bundle with DATABASE_URL. Configure failure alerts and retries in that scheduler. The command processes the same time window and uses the same unique deduplication key. This option lacks BullMQ queue history and its built-in retry schedule. A sleeping web process alone cannot reliably deliver reminders.
- **CI** runs the [GitHub Actions workflow](../.github/workflows/ci.yml) for pushes and pull requests. Require a successful run before releasing the corresponding revision. Connect the chosen hosts to that repository for deployments once credentials, domains and billing choices are available.

## 4. Provision the first admin

Use a new dedicated customer account and complete email confirmation and first login. Check the intended email and UUID against the Supabase Authentication panel. The project owner can then run the following one-time SQL in the SQL editor after replacing both placeholders. Never use a UUID supplied by an unverified requester. The transaction checks for a confirmed identity, no existing admin and no devices. It records the exceptional bootstrap on the new account.

```sql
DO $$
DECLARE
  principal uuid := '<confirmed-auth-uuid>';
  expected text := '<verified-email>';
BEGIN
  IF EXISTS (SELECT 1 FROM public.users WHERE role = 'ADMIN') THEN
    RAISE EXCEPTION 'Admin already exists';
  END IF;
  UPDATE public.users AS u
  SET role = 'ADMIN', "updatedAt" = now()
  FROM auth.users AS a
  WHERE u.id = principal AND a.id = u.id AND u.active
    AND u.role = 'CUSTOMER' AND u.demo = false
    AND lower(u.email) = lower(expected) AND lower(a.email) = lower(expected)
    AND a.email_confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.devices d WHERE d."userId" = principal);
  IF NOT FOUND THEN RAISE EXCEPTION 'Identity check failed'; END IF;
  INSERT INTO public.audit_logs
    (id,"actorId",action,entity,"entityId",reason,"updatedAt")
  VALUES (gen_random_uuid(),principal,'ADMIN_BOOTSTRAP','User',principal,
          'Initial provisioning by database owner',now());
END $$;
```

Sign in again and verify the administration dashboard. Never expose a public admin signup flag.

## 5. Release checks and recovery

- Require HTTP 200 from the API health check and confirm that the directory loads from the deployed web origin. Check that the API's allowed origin exactly matches the frontend.
- Exercise confirmation, recovery, token renewal, upload, denial to an unrelated user and signed URL expiry. Open two authorized sessions and a third unrelated session. Verify instant updates and read isolation. Polling can mask a failed Realtime subscription, so inspect the live channel as well.
- Repeat the [test walkthrough](TESTING.md) using designated staging accounts. Verify worker delivery, retries and deduplication. Verify backup retention and perform a restore drill before accepting real customer data.
- Record the source revision, migrations and last known good release. Roll back compatible application versions if needed. For schema problems use a reviewed corrective migration or restore from a verified backup. Never reset a production database to repair a failed deployment.
