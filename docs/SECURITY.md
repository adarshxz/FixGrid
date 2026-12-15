# Security model

## Identity and session boundaries

Hosted access tokens are verified with the configured project's asymmetric JWKS using ES256 or RS256. The issuer must match the project Auth URL. Audience must include `authenticated`. Subject must be a UUID and the token must contain issuance and expiry claims. Anonymous tokens are refused. Enable email confirmation in the project. The API trusts the project to enforce the email sign-in policy.

Initial onboarding accepts a boolean repair-shop preference. A role field from a client or editable metadata cannot grant admin access. Each request reloads application role, membership and active status. Deactivation takes effect for subsequent requests even when the JWT remains valid. Supabase sign-out removes the local SDK session. Previously issued hosted access tokens can remain usable until expiry unless the account is disabled in FixoWise. Use short token lifetimes and protect browser storage against untrusted scripts.

The browser uses PKCE and explicit code exchange. Confirmation and recovery links should open in the originating browser. Post-authentication destinations are restricted to local dashboard paths. The API accepts bearer tokens, with no ambient authentication cookie. Hosted mode allows only WEB_ORIGIN. Local mode also allows the equivalent localhost or 127.0.0.1 address on the same port. The frontend restricts embedding, form actions, base URLs, camera, microphone and referrers. Review a nonce-based script policy before introducing any third-party scripts.

Local sign-in uses Node scrypt with random salts, timing-safe verification and an eight-hour signed token in session storage. Logout increments a database version and invalidates all local tokens for that account. Local auth is rejected in production and requires loopback web and database configuration. The seed refuses hosted targets and requires distinct generated admin credentials. Never connect a demo cluster to deployed services.

## Authorization

| Resource | Policy |
| --- | --- |
| Devices and serials | Customers own their devices. A populated repair history prevents changing the registered model. Archival preserves records. Serial values use AES-256-GCM with random 96-bit nonces and a server-only 32-byte DATA_KEY. The API returns only a presence flag. |
| Requests, quotes and records | Customer or assigned shop scope, with admin oversight. Mutations require a permitted actor and lifecycle action. Approved membership is rechecked for technician progress. |
| Inventory | A technician operates within the shop derived from membership. Compatibility and quantity checks occur under a database lock. |
| Reviews | A completed repair, matching customer and no prior review are required. Public responses omit reviewer IDs and moderation reasons. |
| Administration | Admin router guard plus transactional audit entries for verification, moderation, account status, categories and dispute resolution. Operators cannot suspend themselves via the API. |
| Realtime | [Access migration](../packages/database/prisma/migrations/202612140002_access/migration.sql) enables RLS on application tables and revokes client writes. Hosted clients can select their own notifications and authorized repair history. Security-definer predicates use an empty search path, fully qualified objects and the verified subject. Keep fixgrid_private outside exposed schemas. |

The Prisma connection is privileged. Express ownership checks remain necessary even with client row policies. Restrict database credentials to server processes, restrict migration access separately and isolate environments. Do not grant browser roles access to raw application tables or storage objects. Access to the verification text is limited to the shop and administrators.

## Uploads, abuse and logs

A customer can upload one JPEG, PNG or WebP per request, at most 5 MiB. The decoder checks format against MIME, limits decoded pixels to 32 million, normalizes orientation and exports a metadata-stripped JPEG at most 2048 pixels on either axis. A generated key is scoped to an owner. References require an existing object. A technician can obtain a signed link only for an image associated with their shop's request or its device. Admin access also requires a linked record. Links are bearer capabilities valid for five minutes. Treat them as sensitive during that period.

Helmet protects API responses. Limits are 600 API requests per minute per IP, 40 local login or registration attempts per minute per IP and 30 uploads per minute per customer. In-memory counters reset on restart and are per-process. Use a trusted upstream limiter when scaling. Configure proxy trust only for a known network path. Pino logs route templates, status, timing and request ID. Restrict host and proxy logs as well, especially URL query strings. Set log retention and data deletion procedures before real use.

## Operational checks

- Keep the server storage key, encryption key, database URLs, Redis credentials, demo passwords and model key out of source control and web build variables. Store DATA_KEY in a secret manager and back it up separately. Rotating it requires a controlled re-encryption migration.
- Verify SQL policies, private bucket permissions and Realtime with different identities on staging. The disposable suite exercises SQL roles with a local JWT subject function. It cannot prove hosted publication or storage configuration.
- Monitor failed jobs and health checks. Restore backups in staging to verify recovery. Restrict DB operators because direct changes can bypass workflow rules and the application audit trail.
- Review dependency advisories, rate limits, encryption-key recovery and stale storage objects before a live release. A passing test suite cannot establish absence of security defects.
