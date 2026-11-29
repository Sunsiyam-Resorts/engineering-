# Engineering Department Management System

An engineering department workspace with a dashboard, permanent asset register, preventive maintenance checklists, work orders, and tool issue/return tracking. The existing NFC/WebAuthn and development card-reader login remain the authentication entry point. Built with Vite, React, TypeScript, React Router, Tailwind CSS, Express, PostgreSQL/Prisma, Redis, and HttpOnly server-side sessions. Engine/water-meter readings and waste management remain future modules.

## Engineering workspace

Sign in with your existing card at `/`. A completed card login opens `/my-work` for staff and `/dashboard` for administrators; both can open **My Work** from the sidebar. Existing card enrollment, multiple cards, revocation, logout, WebAuthn verification and the explicitly enabled development reader mode remain available. Administrators open **Administration → Card access** to manage authentication cards. A setup-ticket session must finish card enrollment before it can open engineering records.

**Administration** brings **People & roles**, **Cards** and **WhatsApp** into one area, with tabs that remain available on staff profiles and card screens. Its overview also links to asset, tool and maintenance management. Shared engineering registers remain in the workspace navigation. Personal WhatsApp preferences stay in Notifications; department recipient settings are under **Administration → WhatsApp**. The interface uses consistent controls, module icons and responsive navigation; the reader-test notice can be expanded for details.

The **Administrator** role grants global access to every department module and account/settings control. Assign it through **Administration → People & roles → Access role**. The account attached to the **Administrator reader card** is named **Administrator** (renamed from `supervisor`, retaining its identity and card associations). Administrator accounts display **All rights**, and the signed-in administrator sees **Global access**. Independent technician, supervisor and management sign-offs still require different people.

No sample jobs or maintenance plans are added to the live database automatically. The dashboard shows actual records and provides empty-state actions for the first plan/job. Browser QA uses the separate disposable test database.

### Work orders

Open **Work orders → New work order** and enter a title, equipment/asset reference, description, priority, due date and assignee. You can add up to 50 custom checklist items when creating a job. Select a registered asset to link its permanent ID and history, or retain an unlinked equipment/location name for legacy records.

The normal workflow is **Open → In progress → Ready for review → Closed**. In-progress jobs can be put on hold with a required reason and resumed. Start a job to enable its checklist. Required checklist items block completion until a result is recorded; optional items do not. Each result records its author and time. Work notes are append-only and attributed to their author. The detail screen displays the latest 100 notes in chronological order.

Supervisors, managers and administrators may edit job details/assignments and cancel an active job. Submitted jobs are locked until an independent reviewer returns them for correction. Closed/cancelled jobs retain their history and cannot be reopened or have their checklist/details changed; an authorized assignee/coordinator may still append a handover note. Work orders have persistent sequential `WO-` display numbers; gaps are normal after rolled-back transactions.

Search titles, equipment or a displayed work-order number. Filter by priority, status, assignment, active work or overdue work. Lists are paginated (20 per page by default, at most 100 per request). The dashboard tiles link to the corresponding views.

### Preventive maintenance

A supervisor, manager or administrator creates a **maintenance plan** with equipment, repeat interval in days, first due date, instructions and required/optional checklist items. Any signed-in staff member can create a run assigned to themselves; a supervisor, manager or administrator can reassign it afterward. **Create work order** copies the plan's current title, instructions, equipment and checklist into a new work order. Only one open/in-progress/waiting run per plan is permitted; concurrent attempts are serialized and backed by a PostgreSQL partial unique index.

The run's checklist is a snapshot. Editing its template does not rewrite a started or completed job. The first technician submission of a completed maintenance work order sets the plan's next due date to the **department-local completion date + the current repeat interval**. Cancelling a run leaves the due date unchanged and permits a replacement run. Pausing a plan stops new runs without erasing previous work. **History** lists all runs for that plan.

The plan editor sends `expectedUpdatedAt` so an older open form cannot silently revert a schedule changed by a completed run or another administrator. On conflict, close the form, refresh the plans, and edit again. API clients may supply the same timestamp when updating plans.

This first phase shows due plans and creates their work orders on demand. It does **not** run a background scheduler or automatically issue recurring work orders. Active-plan and assignment-picker responses remain bounded to 500 records; add pagination before exceeding that department size. The administrator staff directory is separately paginated at 20 records per page.

### Asset register and inspection results

Open **Asset register** to register each physical asset once. Administrators maintain its permanent, unique uppercase asset ID, name, location/room, operating department, manufacturer, model and serial number. Staff can search the paginated register and open **Open asset**. Asset tags cannot be edited or deleted; deactivation retains historical references and blocks new links/runs. Asset edits require `expectedUpdatedAt`. Existing equipment names remain unlinked until an administrator chooses a registered asset; names are never automatically merged. The saved equipment name is a job snapshot, while the linked register holds the current equipment metadata.

Checklist templates and new work orders accept an optional **reading unit** per item (for example °C, V, bar or hours). An item with a unit requires a finite numeric reading unless marked N/A. Results are **OK**, **Defect found** or **Not applicable**. Defect and N/A require findings/reasons. Actions performed are separately selected from inspected, cleaned, lubricated, adjusted, repaired and replaced. Defects count as recorded inspections; they do not mean the equipment is repaired, safe or fit for service. Use **Create defect follow-up** to link corrective work to the recorded finding and asset. Photo attachments remain a future addition.

The migration preserves existing records and maps historical checked boxes to OK results as a compatibility interpretation; these are not newly verified inspections. Template edits affect future runs only. Numeric limits and manufacturer acceptance criteria are not inferred from the scanned forms. Calendar-month, running-hour and campaign scheduling remain future extensions; repeat intervals are still days.

### Completion and independent reviews

Every newly created job requires three recorded stages: **technician completion → supervisor verification → engineering management approval**. **Submit for review** deliberately records the signed-in person's technician confirmation and closes the editable work/checklist. Supervisor and management each use a separate confirmation form with a required review note. Supervisor verification requires SUPERVISOR or ADMIN; management closure requires MANAGER or ADMIN. Each stage must use a different account from the other stages. Assign real access roles through Staff & users; descriptive job titles do not grant permissions. Use three independent people for the full workflow. Do not share cards/accounts to satisfy this separation.

Completion, scheduling and approval are distinct: maintenance advances at technician completion, preserving the existing recurrence behavior; reviews can follow later. The work list displays **Awaiting supervisor**, **Awaiting management** or **Closed** and includes a sign-off filter. A reviewer can select **Return for correction** with a required reason. The job returns to In progress and begins a new review round; earlier decisions and submitted checklist snapshots remain available. Management approval records verified closure. Historical jobs created before the migration are clearly marked as legacy and have no retroactively fabricated sign-offs.

Review actor, stage and time come from the server session; clients cannot backdate or supply an actor. Reviews are immutable, ordered, atomically audited, and protected against duplicate/concurrent confirmations. Card login itself is not a sign-off, and these records are operational acknowledgments rather than certified legal digital signatures.

| Additional endpoint (under `/api/engineering`) | Purpose                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| GET `/assets?search=&active=true&page=1`       | Paginated asset register, 50 per page                                                |
| POST `/assets`                                 | Administrator asset registration                                                     |
| PATCH `/assets/:id`                            | Administrator edit with required `expectedUpdatedAt`; tag immutable                  |
| GET `/work-orders?assetId=…&review=PENDING`    | Asset-linked history / outstanding review filters (combinable)                       |
| POST `/work-orders/:id/reviews`                | Administrator confirmation: `{ "stage": "SUPERVISOR" or "MANAGEMENT", "note": "…" }` |

Checklist PATCH accepts `result`, `reading`, `actions`, `note`. Legacy API callers may still submit `checked` (mapped to OK/unrecorded); it cannot be combined with `result`, and reading requirements still apply. Assets are optional `assetId` links on plan/job creation and edits. Checklist definitions accept `readingUnit`.

### Tools and staff assignments

Open **Tools & assignments** in the sidebar. Administrators register each physical tool with a permanent unique tag, name, category, optional serial number and notes. Register separate units separately; a single row represents one physical tool, not a bulk stock quantity. Tags are normalized to uppercase and cannot be changed after creation, so handover history retains a stable inventory reference.

To issue a tool, choose **Issue tool**, select an active staff account and optionally enter an expected return date and handover notes. The system records the actual issue time and issuing administrator. Only an in-service tool with no outstanding assignment can be issued. A PostgreSQL partial unique index and tool-row locking prevent simultaneous issues of the same tool, including requests from different administrators.

When the physical tool is received back, an administrator chooses **Record return**, records its condition and optional notes, and confirms the receipt. The actual return time and receiving administrator are stored. A good return releases an in-service tool for another issue. A damaged return requires a description and marks the tool **Under maintenance**; it cannot be issued until an administrator restores it to service. A tool cannot be put into maintenance or retired while still issued. Retirement preserves every previous handover; there are no deletion endpoints.

The register shows current holders, optional expected return dates, availability and overdue indicators. Search by name, tag, category or serial number; filter by status or staff member. **My issued tools** shows only the signed-in user's outstanding issues. Staff can read the register/history but cannot issue tools or self-confirm physical returns. Administrators perform those custody changes.

Open a tool to see its current holder and complete, paginated issue/return history: staff member, issuing/receiving administrators, actual timestamps, expected return date, condition and notes. Returned assignments remain in history and do not appear in current-custody filters. Department-local dates/times follow `OPERATIONS_TIME_ZONE`. An expected return is overdue only after its calendar date has passed; no due date means no overdue flag. Existing assignments remain returnable even if the holder's account is subsequently deactivated.

Tool editing requires `expectedUpdatedAt` to reject stale forms. Issuing and returning also update that timestamp, preventing an old editor from overwriting newer custody changes. Partial edits preserve omitted fields, including service status and notes. Tool events appear in the dashboard's engineering activity feed.

| Tool endpoint (under `/api/engineering`) | Authorization and purpose                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| GET `/tools`                             | All authenticated staff; paginated register and department totals         |
| POST `/tools`                            | Administrator; register a physical tool                                   |
| GET `/tools/:id`                         | All authenticated staff; current custody and paginated history            |
| PATCH `/tools/:id`                       | Administrator; edit metadata/service status with `expectedUpdatedAt`      |
| POST `/tools/:id/issues`                 | Administrator; `{ staffId, workOrderId?, expectedReturnAt?, issueNote? }` |
| POST `/tools/:id/issues/:issueId/return` | Administrator; `{ condition: "GOOD" or "DAMAGED", returnNote? }`          |

Register query fields: `search`, `status=AVAILABLE|ISSUED|OVERDUE|MAINTENANCE|RETIRED`, `issuedTo=me|<staff-uuid>`, `page`, `limit`. Detail history supports `page` and `limit`. Both default to 20 entries and cap at 100. Expected return dates are optional ISO calendar dates, never earlier than the current department date. Actual timestamps, issuers and receivers cannot be provided by a client. Duplicate returns and foreign-tool assignment IDs are rejected without altering history. All routes reuse card-session verification, origin checks and the engineering rate limit; write permissions are rechecked inside the transaction and audits commit with each handover.

### Department permissions

| Capability                                                  | Technician    | Supervisor                       | Manager                          | Administrator                    |
| ----------------------------------------------------------- | ------------- | -------------------------------- | -------------------------------- | -------------------------------- |
| View shared engineering records and own inbox               | Yes           | Yes                              | Yes                              | Yes                              |
| Create jobs / maintenance runs                              | Self-assigned | Any active assignee / unassigned | Any active assignee / unassigned | Any active assignee / unassigned |
| Record results/photos and submit work                       | Assigned jobs | Assigned jobs                    | Assigned jobs                    | Any job                          |
| Edit assignments, details, due dates / cancel active jobs   | No            | Yes                              | Yes                              | Yes                              |
| Create/edit/pause maintenance plans                         | No            | Yes                              | Yes                              | Yes                              |
| Add notes / send task reminders                             | Assigned jobs | Any job                          | Any job                          | Any job                          |
| Supervisor verification / return at that stage              | No            | Yes                              | No                               | Yes                              |
| Management closure / return at that stage                   | No            | No                               | Yes, after verification          | Yes, after verification          |
| Open department attention queues                            | No            | Yes                              | Yes                              | Yes                              |
| Manage staff, roles, cards and WhatsApp contacts            | No            | No                               | No                               | Yes                              |
| Manage asset register/condition and physical tool handovers | No            | No                               | No                               | Yes                              |

Administrator retains existing operational authority, including either review stage, but cannot act at multiple stages of the same review round. Role checks and independence are enforced by Express and freshly revalidated inside mutation transactions. Supervisors/managers cannot submit another person's work or edit their checklist/photo evidence; administrators retain the earlier operational override. The active assignment directory exposes only identity, full name and role. Staff accounts are provisioned through the administrator directory or trusted operator commands.

### Dates and activity

`OPERATIONS_TIME_ZONE=Indian/Maldives` defines the department calendar; change it to an IANA time zone appropriate to the deployment. Due dates are PostgreSQL `DATE` values. A job is overdue when its due date is **before** today in that calendar; a plan is due on or before today. Event timestamps are stored as UTC instants and displayed in the department time zone. Mutation audit records commit with the affected data; dashboard activity excludes IP addresses, session data and card secrets.

### Engineering API

All endpoints are under `/api/engineering`, require a non-bootstrap card-authenticated session, use the existing origin/CSRF guard and `Cache-Control: no-store`, and have a separate Redis limit of 180 requests/minute per authenticated user. Authentication endpoints keep their original rate limit.

| Method and route                          | Purpose                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| GET `/dashboard`                          | Actual workload counts, priority jobs, next plans, status totals and recent activity |
| GET `/team`                               | Safe active-staff directory for assignments                                          |
| GET / POST `/work-orders`                 | Search/list and create jobs                                                          |
| GET / PATCH `/work-orders/:id`            | Read details and update permitted metadata/status                                    |
| PATCH `/work-orders/:id/items/:itemId`    | Record an inspection result, reading, actions and/or findings on an in-progress job  |
| POST `/work-orders/:id/comments`          | Append an attributed work note, `{ "body": "..." }`                                  |
| GET / POST `/maintenance-plans`           | List plans and create an administrator-managed plan                                  |
| PATCH `/maintenance-plans/:id`            | Update/pause/resume a plan; supports `expectedUpdatedAt`                             |
| POST `/maintenance-plans/:id/work-orders` | Create one checklist run; optional `assignedToId` obeys assignment permissions       |

The engineering migration is additive and preserves existing identities, cards and sessions. Run `npm run db:generate` and `npm run db:migrate` when updating an installation. The test instructions below now cover both authentication and engineering operations, including concurrency, permissions, stale edits, scheduling and revocation.

**Physical NFC compatibility has not been verified.** Automated tests use a software authenticator. In the default WebAuthn flow, ordinary NFC tags, card UIDs, serial numbers, NDEF data and static identifiers cannot authenticate. A card must implement FIDO2/CTAP2, discoverable credentials, and a compatible user-presence-only policy.

**Number-output readers:** explicitly enabled card-number login supports your existing keyboard-output reader in production. Static numbers are copyable bearer credentials. The separate development test flag remains blocked in production. The FIDO2 requirements below apply to the default WebAuthn flow.

## Production login with existing number-output cards

This option retains keyboard-emulating readers and existing physical cards. Anyone with a copied number can sign in as its owner. HMAC storage, HTTPS and rate limits do not prevent replay or prove possession of the original card. Enable this option only where that access model is acceptable.

Set these variables in the production backend environment (never use a `VITE_` prefix):

```dotenv
NODE_ENV=production
APP_ORIGIN=https://engineering.example.com
RP_ID=engineering.example.com
ENABLE_CARD_NUMBER_LOGIN=true
ENABLE_CARD_NUMBER_TEST_MODE=false
# Generate once with: openssl rand -hex 32; store privately and keep stable.
CARD_NUMBER_KEY=<64 hex characters>
```

Supply your production PostgreSQL/Redis URLs and existing deployment settings. Keep the key identical across API instances. Both reader flags default to false. Enabling both is rejected. Production still requires HTTPS, secure host-only HttpOnly cookies, exact-origin mutation checks and rate limits. Configure `TRUST_PROXY_HOPS` for your actual reverse proxy topology as described below.

Build with `npm run build`, apply existing migrations with `npm run db:migrate`, deploy backend and frontend together, then restart the backend and reload the app. This feature needs no new database migration. No live deployment is performed by these source changes.

For a fresh installation, use the operator administrator/setup-ticket commands below, open the one-use link and enroll your own card through **Card access → Card reader number**. Then add staff and enroll each person's card from their profile. The input accepts 4–32 decimal digits and preserves leading zeroes; focus it before scanning. An Enter suffix submits; otherwise select **Register card** or **Open workspace**. Test the exact physical reader before rollout.

Use a clean production database and enroll the existing physical cards there; do not copy development users, sessions or credentials into production. If an existing production deployment already uses these reader credentials, retain its HMAC key. The internal credential kind remains `CARD_NUMBER_TEST` for schema compatibility, including production cards; it does not activate the development flag. Production audit events are `card_number_registered` and `card_number_login`. Existing WebAuthn credentials continue working.

Verify administrator enrollment, staff sign-in, role-restricted operations, logout and revocation on the deployed HTTPS origin. Lost or copied cards must be revoked by an administrator; revocation terminates their sessions and blocks new logins. Revoked numbers cannot be reassigned. Keep a spare administrator card or use the operator recovery flow. Never log scan bodies, numbers, digests or session cookies.

To disable reader authentication, set `ENABLE_CARD_NUMBER_LOGIN=false` on every instance and restart. Reader sessions and endpoints are rejected while disabled, including operational writes. Re-enabling with the same key can restore unexpired stored sessions; revoke sessions/cards if permanent invalidation is required. Rotating `CARD_NUMBER_KEY` requires card re-enrollment and does not itself revoke existing sessions.

## Test enrollment and login with a number-output reader

This mode lets you assign one scanned card number to one authentication user, enroll multiple distinct cards per user, sign in, list cards, revoke them, and sign out. Assigning a specific card does not stop its number being copied. Use only local development/test accounts and a development database; do not move this database or its credentials into production.

In `backend/.env`, set:

```dotenv
ENABLE_CARD_NUMBER_TEST_MODE=true
# Generate a private key with: openssl rand -hex 32
CARD_NUMBER_TEST_KEY=<64 hex characters>
```

Restart the backend and reload the frontend. The amber banner confirms the mode. `NODE_ENV=production` with this flag refuses startup; endpoints and sessions for this mode are also rejected in production even if configuration is constructed manually. Set the flag to `false` to turn it off. The default remains `false` in `.env.example`.

1. Provision a local administrator and issue a one-use setup link using the operator commands below. Open that link and press **Begin card setup**.
2. On **Cards**, select **Card reader number (test only)**. For the first card, your administrator ID is filled in and locked. Enter a card name, focus **Scan card number**, and scan. If the reader sends Enter, the form submits automatically; otherwise click **Register NFC card**. Do not prefill or hardcode a card number in the app.
3. Sign out. Focus **Scan card number** on the login screen and scan the registered card. Press **Sign in with card number** if your reader does not send Enter. Manual typing is intentionally also possible in this simulator.
4. Add staff through **Staff & users → Add staff member**, then choose **Manage cards / enroll** on their profile and scan their own card. The operator command `npm run operator -- create-user <username>` remains available for trusted administrative provisioning. A number cannot be assigned twice or moved to another user, including after revocation.
5. Test revocation: it ends the card's active sessions and blocks further number-based logins. Keep a second administrator credential available before revoking your current one.

Test endpoints: `POST /api/auth/card-number/register` requires an administrator and `{ userId, label, cardNumber }`; `POST /api/auth/card-number/login` accepts `{ cardNumber }`. Numbers must be JSON strings containing 4–32 decimal digits. Leading zeroes are preserved. Both routes share origin checks and Redis rate limiting. Unknown/revoked cards return a generic authentication error. They return 404 when disabled.

Numbers are stored as HMAC-SHA-256 digests using the private environment key, not plaintext or ordinary unsalted hashes. They are excluded from card listing and audit records; audit events are explicitly named `test_card_number_registered` and `test_card_number_login`. Rotating the HMAC key requires re-enrollment because previous digests no longer match; revoke affected sessions separately. Hashing protects the database value but **does not prevent copying or replaying a scan**. This mode has no WebAuthn challenge, signature, verified user presence, or physical-card guarantee.

## Requirements and package versions

Use Node.js **24 LTS**, npm 11+, PostgreSQL 18 and Redis 8. The engine field accepts Node 22.18+ on 22.x, 24.11+ on 24.x, or 26+ to match Prisma's supported ranges. The root lockfile pins stable packages: React 19, Vite 8, React Router 7, Tailwind 4, Express 5, Prisma 7.10.1, SimpleWebAuthn server 14.1.0 / browser 14.0.0. Prisma 8's release candidate was deliberately excluded. An `effect` 3.22.5 override patches Prisma CLI's transitive dependency; validate it when upgrading Prisma.

## Install and start

Run from `nfc-auth/`:

```sh
npm ci
cp backend/.env.example backend/.env
docker compose up -d --wait
npm run db:generate
npm run db:migrate
```

The Compose services are local development dependencies, bound to loopback; their sample PostgreSQL password is not for production. The volume persists PostgreSQL data. Redis is intentionally ephemeral, so restarting it invalidates pending ceremonies and setup tickets.

Start the two apps in separate terminals:

```sh
npm run dev:backend
```

```sh
npm run dev:frontend
```

Open `http://localhost:5173`. Vite proxies `/api` to Express on port 3000. Use **localhost**, not a LAN address or `127.0.0.1`, with the sample RP/origin configuration. Phone testing requires a trusted HTTPS hostname, certificate and matching `APP_ORIGIN`/`RP_ID`; a phone's localhost points to the phone itself.

## Initial administrator and enrollment

A privileged operator with database and Redis access provisions authentication identities. These commands are not public HTTP user-management APIs.

```sh
cd backend
npm run operator -- create-admin operator
# Copy the emitted administrator UUID:
npm run operator -- setup-ticket <admin-uuid>
```

Open the emitted one-use link on a trusted device within five minutes. Press **Begin card setup**. The link is a bearer secret: deliver it privately, never put it in tickets or logs. The browser removes the fragment from its history before redemption. This extra `POST /api/auth/bootstrap` endpoint accepts only a random, one-use, operator-issued ticket whose SHA-256 hash is stored in Redis; it cannot choose a role or user. A regular user ticket cannot create an admin session.

The resulting ten-minute administrator session can enroll **only its own** first card and cannot revoke cards. After verified enrollment it rotates into a normal session tied to that card. Sign out and test the first card before issuing more credentials. Operators can issue a new setup ticket for administrator recovery after separately verifying identity; possession of database and Redis access is a privileged recovery capability.

To provision another authentication user:

```sh
npm run operator -- create-user alice
```

An authenticated administrator opens **Cards**, enters the provisioned UUID and card label, and registers the user's card while the card holder is present. Enrollment uses the administrator's browser ceremony to bind the card to the target identity. Repeat with another card to provide a spare. The target UUID and label are captured server-side in the enrollment challenge; the verification request cannot change them.

Only administrators can list or revoke credentials. Revocation is permanent at the server, ends all sessions authenticated by that credential, and prevents future logins. It does not erase the credential from the physical card. Revoking the administrator's current card signs that administrator out. Keep a spare or follow the privileged operator recovery process.

## API

All bodies are JSON. POSTs require an exact `Origin: APP_ORIGIN` header, including localhost development. Responses use `Cache-Control: no-store`. The frontend uses same-origin requests; cross-origin CORS is intentionally absent.

| Method and route                        | Authorization                     | Body / result                                                           |
| --------------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| POST `/api/auth/register/options`       | Administrator session             | `{ "userId": "uuid", "label": "Primary" }` → creation options           |
| POST `/api/auth/register/verify`        | Same administrator session        | SimpleWebAuthn registration JSON → `{ "verified": true }`               |
| POST `/api/auth/login/options`          | Public, rate limited              | `{}` → request options, no username or allow-list                       |
| POST `/api/auth/login/verify`           | Public, rate limited              | SimpleWebAuthn authentication JSON → session cookie                     |
| POST `/api/auth/logout`                 | Current cookie if present         | `{}` → 204, deletes session and pending browser ceremonies              |
| GET `/api/auth/session`                 | Current cookie if present         | User summary, bootstrap flag, expiry; anonymous gets `{ "user": null }` |
| GET `/api/auth/credentials`             | Administrator session             | Card metadata only; setup sessions see their own cards                  |
| POST `/api/auth/credentials/:id/revoke` | Administrator session             | `{}` → 204, idempotent for already revoked cards                        |
| POST `/api/auth/bootstrap`              | Single-use operator authorization | `{ "ticket": "..." }` → ten-minute HttpOnly setup session               |

Options endpoints set separate opaque HttpOnly ceremony cookies. Verify endpoints consume the corresponding Redis record with atomic `GETDEL`, even when cryptographic verification fails. Missing, expired, wrong-ceremony, and replayed challenges fail closed. Opening multiple ceremonies of the same kind in one browser replaces its ceremony cookie; restart if an earlier prompt becomes stale.

## Automated tests

Tests require **dedicated, disposable** PostgreSQL and Redis databases. They delete all rows from the test authentication and engineering tables and flush Redis database 15 before each test. They refuse a PostgreSQL database name not ending `_test` and a Redis URL not ending `/15`. Never point them at shared or production services.

With the local Compose dependencies running:

```sh
docker compose exec postgres createdb -U nfc nfc_auth_test
# Run from nfc-auth/backend. The override points migrate deploy at the test DB:
DATABASE_URL=postgresql://nfc:nfc_dev_only@localhost:5432/nfc_auth_test npm run db:migrate
cd ..
TEST_DATABASE_URL=postgresql://nfc:nfc_dev_only@localhost:5432/nfc_auth_test TEST_REDIS_URL=redis://localhost:6379/15 npm test
npm run build
```

Tests exercise real SimpleWebAuthn verification, ECDSA signatures, PostgreSQL transactions and Redis expiration/atomic consumption. They cover registration, multiple cards, username-free login without UV, unknown/revoked cards, bad signatures, replay (including simultaneous submission), expiry, wrong signed origin/RP ID, missing user presence, mismatched handles, counter rollback, unauthorized enrollment/management, session rotation/expiry/logout, concurrent revocation, HTTPS enforcement, operator tickets, CSRF origin checks, rate limiting and audit records. Test-only private keys exist only in memory in `backend/tests/authenticator.ts`.

See [SECURITY.md](SECURITY.md) for security assumptions and [COMPATIBILITY.md](COMPATIBILITY.md) for hardware acceptance testing. Software tests do not verify a physical card, reader, operating system prompt or NFC transport.

## Environment

`backend/.env.example` documents every variable. Keep the real `.env` out of source control. `APP_ORIGIN` must be one exact origin without a trailing slash; `RP_ID` is its hostname or a valid registrable parent domain, without scheme or port. Browsers enforce RP scope. Keep the same RP ID for credentials to remain usable; changing it requires re-enrollment. The server rejects non-HTTPS production origins on startup.

Defaults: 120-second challenges, eight-hour absolute sessions, five-minute setup tickets and ten-minute setup sessions. The API rate limit is 30 requests/minute per client IP, shared across instances through Redis. This includes reads; tune and load-test for real traffic and shared NATs. `TRUST_PROXY_HOPS=0` is for direct traffic; set it to your exact controlled proxy topology in production.

## Production deployment

For the Docker/PostgreSQL deployment with an HTTP origin on port 8080 behind an external HTTPS reverse proxy, use [the deployment runbook](deploy/DEPLOYMENT.md), [production Compose file](compose.production.yaml), and [pre-production results](deploy/PREPRODUCTION.md). This retains existing enrolled cards by preserving their database records and original HMAC key.

1. Use a supported Node 24 LTS image/host. Provision PostgreSQL and Redis on private networks with authentication, restrictive ACLs and encrypted connections (`postgresql` TLS connection settings / `rediss://`). Use a PostgreSQL migration owner for migrations and a least-privilege runtime role afterward. Back up PostgreSQL; pending Redis challenges need no backup.
2. Install with `npm ci`. Inject the backend environment securely: `NODE_ENV=production`, `APP_ORIGIN=https://auth.example.com`, `RP_ID=auth.example.com`, `RP_NAME`, production `DATABASE_URL` / `REDIS_URL`, and the correct `TRUST_PROXY_HOPS`. No secret belongs in `VITE_*` variables.
3. Run `npm run build`, then `npm run db:migrate` as a controlled release step before switching traffic. The build generates Prisma Client. Run `npm run start -w backend` from the release root under your service manager. Keep dev dependencies available for the migration/operator tooling, or run those from a separately secured tools image. Do not deploy Vite's development/preview server.
4. Serve `frontend/dist` as static files and proxy `/api/` to Express **under the same HTTPS origin**. Configure SPA fallback to `index.html` for `/credentials` and `/setup`; never fall back for `/api`. `deploy/nginx.conf.example` illustrates one TLS-terminating proxy. Supply a trusted certificate and deny direct public access to port 3000. The proxy must overwrite forwarded headers; this is essential for correct HTTPS and client-IP checks.
5. Production cookies use `__Host-` names, `Secure`, `HttpOnly`, `SameSite=Strict`, path `/`, and no Domain. A misconfigured HTTP request to the production API is rejected. Vite proxying is only a development arrangement.
6. Run the operator setup command inside your trusted administrative environment with the production configuration, then conduct the hardware acceptance procedure. Do not expose the operator shell or database access to browsers.
7. Monitor API availability, Redis connectivity, PostgreSQL, rate-limit rejections and `AuditLog`. Apply a retention/export policy appropriate for usernames, credential IDs and IP addresses. Restrict audit-table access, ship logs to protected storage, and alert on card revocations and operator setup issuance. Avoid logging request bodies, session cookies or setup URLs at any proxy/APM layer.
8. Schedule `cd backend && npm run operator -- cleanup` using your deployment scheduler to delete expired session rows. Regularly update and audit dependencies, verify backups, and re-run tests before upgrades. Migrations are additive here; take backups and retain the previous release for operational rollback. Keep revoked credential records to prevent accidental resurrection of old cards.

## Reference documentation

Implementation uses the [SimpleWebAuthn server](https://simplewebauthn.dev/docs/packages/server) and [browser](https://simplewebauthn.dev/docs/packages/browser) APIs, [Prisma 7 driver adapters](https://www.prisma.io/docs/orm/v7), and the [Vite guide](https://vite.dev/guide/). Device-specific constraints are documented separately; library support is not a hardware certification.

## Defect follow-up work orders

On an authorized work order, record a **Defect found** result with findings, save it, then choose **Create defect follow-up** beneath that checklist item. Set the corrective job's title, scope, priority, due date, assignee and task manager. Staff may create self-assigned follow-ups from their own inspections; administrators can assign active staff. Follow-ups can be created before or after technician completion, including legacy jobs with an explicitly recorded defect, but not from cancelled jobs or non-defect results.

The server inherits the original asset ID and equipment snapshot; the client cannot substitute an unrelated asset. A registered asset that has since gone inactive remains linkable through this corrective history. Older unlinked equipment remains unlinked; choose an asset on the original job **before** creating its first follow-up if you need a permanent asset link. Follow-ups have an immutable source checklist-item ID and a snapshot of its finding at creation. Original inspection and corrective job link to each other; each item shows its latest ten follow-ups with a link to paginated full history. The asset history includes both.

Only one open/in-progress/waiting follow-up per checklist item is permitted, and a submitted job awaiting verification also blocks new follow-ups. Work-order row locking and the `WorkOrder_one_active_defect` PostgreSQL partial unique index prevent simultaneous duplicate creation. Verified closed/cancelled corrective jobs remain visible and allow another follow-up if needed. Linked equipment references cannot be changed, and a source defect with follow-up history cannot be silently changed to OK/N/A/unrecorded. Record repairs, verification and any further findings in the corrective work. Completing the follow-up does not rewrite the original defect or declare the asset safe.

Follow-ups are separate corrective jobs, with the normal completion and independent sign-offs. They have no maintenance-plan recurrence link, so completing a repair does not reschedule the original preventive-maintenance plan.

| Endpoint under `/api/engineering`                | Purpose                                                                                                                 |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| POST `/work-orders/:id/items/:itemId/follow-ups` | Create a linked corrective job; body: `title`, optional `description`, `priority`, `dueAt`, `assignedToId`, `managerId` |
| GET `/work-orders?sourceItemId=…`                | Paginated history for one recorded defect                                                                               |
| POST `/work-orders/:id/notify`                   | Send a task notification: `{ "message": "…" }` (max 1000 characters, 10/minute per sender)                              |

## In-app and WhatsApp task notifications

The header bell opens a private **Notifications** inbox with unread counts, pagination and read acknowledgments. It refreshes every minute while visible and on focus/local updates. Only the recipient can list or mark their notifications read. Authentication, current card revocation, origin protection and the engineering API rate limit apply.

Task creation, maintenance-run creation, reassignment, actual status changes, newly recorded defects and corrective-job creation notify the assignee and manager automatically. Administrators can name an active administrator as **Task manager** on a work order or maintenance template; runs and follow-ups inherit that choice. Without a named active manager, all active administrators receive manager alerts. A recipient who is both assignee and manager gets one notification per event. Reassignment also alerts former named holders/managers so they know custody changed. The assignee or an administrator can use **Notify assignee and manager** to send a custom reminder. Ordinary staff cannot select arbitrary recipients or change inherited follow-up manager routing.

In-app alerts commit in the same database transaction as the task event. WhatsApp failures do not prevent task work: eligible sends enter a durable queue and a separate worker contacts the provider. All automatic/manual events use the same routing. Existing records are not bulk-notified by migration.

### WhatsApp business setup

**Twilio WhatsApp** is the selected provider in the example configuration. The implementation also supports Meta WhatsApp Business Cloud API. It uses an approved template rather than a personal WhatsApp login or QR-session automation. Business-initiated messages outside the customer-service window require templates: see [Meta template fundamentals](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview) and [Twilio notification templates](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates).

1. Set up your chosen business provider and get an approved task-update template with **four positional text variables**, in order: work-order number, task title, update message, task URL. Example body to submit for approval: `Engineering task update for {{1}} ({{2}}). Update: {{3}}. Open your assigned work here: {{4}}. Please contact your department if you need help.` Provider approval and account setup are external requirements, not performed by this app.
2. Configure the corresponding variables in **backend/.env**, following `.env.example`. For Meta, explicitly select a currently supported `WHATSAPP_API_VERSION`; no version is guessed. For Twilio, configure the approved `TWILIO_CONTENT_SID` and business sender. Keep tokens server-side and out of Git, the browser and logs. Set `WHATSAPP_ENABLED=true` only after setup. API startup and the worker reject incomplete enabled configuration.
3. Use a deployed HTTPS `APP_ORIGIN` that staff phones can reach. A localhost link points to the phone itself and will not open your workstation app. Task links require the usual card login; messages contain no session or sign-in tokens.
4. As an administrator, open **Notifications → Manage WhatsApp recipients**. Save each staff member's own E.164 number (for example `+960…`) and record their consent. Numbers are unique per account and visible only to administrators; ordinary inbox responses exclude destinations and provider message IDs. Staff can stop their own WhatsApp updates in the inbox. Phone ownership/consent is confirmed operationally by the administrator; this is not a phone-number verification service.
5. Run the worker alongside the API, using the **same backend environment and database**:

```sh
# Development, from nfc-auth/
npm run notifications:worker -w backend

# Production, after npm run build
npm run notifications:start -w backend
```

Run the API and worker under your process supervisor with automatic restart. The worker claims jobs using PostgreSQL `FOR UPDATE SKIP LOCKED`, fenced leases and a ten-second provider timeout. Transient network/429/5xx failures retry up to five attempts with 1-minute, 5-minute, 15-minute and 1-hour delays. Permanent errors stop retrying. Expired leases recover after crashes. Consent, current phone number and active account are rechecked before sending; opt-out/contact changes cancel queued sends. An already in-flight provider request may still complete.

Inbox entries show queued/processing, failed/skipped, or **accepted by provider**. Acceptance is not proof of delivery or reading: provider delivery webhooks are not implemented in this phase. Sending is at least once; an ambiguous provider timeout or crash after acceptance can cause a duplicate. Avoid using these alerts as proof of safety-critical acknowledgment. Retries create no duplicate in-app entries.

When WhatsApp is disabled/unconfigured, in-app alerts work normally. Opted-in recipients' WhatsApp entries are marked skipped/not configured; enabling the provider later does **not** unexpectedly send the old backlog. Opted-out recipients have no WhatsApp send. Automated tests simulate provider requests; no physical-phone delivery has been verified.

| Notification endpoint under `/api/engineering`   | Authorization                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| GET `/notifications?unread=true&page=1&limit=20` | Current user's private inbox only                                                                |
| PATCH `/notifications/:id/read` with `{}`        | Current recipient only, idempotent                                                               |
| GET `/notifications/settings`                    | Current user's opt-in and masked number; channel configuration status                            |
| POST `/notifications/whatsapp/opt-out` with `{}` | Stop current user's future WhatsApp alerts                                                       |
| GET `/notifications/contacts?search=&page=1`     | Administrator-only active-staff contact directory, 50/page                                       |
| PATCH `/notifications/contacts/:userId`          | Administrator-only `{ "number": "+…", "optedIn": true, "expectedUpdatedAt": null or timestamp }` |

## My Work, asset pages and review closure

**My Work** is the default staff landing page after the existing card sign-in. It is also available to administrators. Personal queues are server-scoped to the current account: active work, due today, overdue, waiting and submitted work awaiting review. Supervisors, managers and administrators have stage-specific queues of jobs for which they can perform the next independent review. Counts, held tools, unread notifications and a bounded list of **department-wide** due maintenance plans appear together. Shared due plans are not represented as personal assignments; **Start my inspection** creates a run assigned to the current person. Personal queues are paginated at 20 records; the tool/department-plan previews show five entries with links to full registers.

Open an asset from the register or linked work order. Its page combines equipment identity/location, assessment, outstanding job/review/defect counts and separately paginated sections for jobs, maintenance plans, recorded defects, inspection readings, condition changes and activity. Each section has 10 records/page. Summary cards apply matching filters (outstanding jobs, pending review, due plans or unresolved findings), with a clear action to show all records. Readings show the latest saved numeric value for each checklist item, with unit, author, time and source job; this is not a continuous meter-history module. Defect findings retain their original inspection. A finding is marked as verified corrective work only when a linked job is closed and there is no outstanding linked corrective job.

Asset actions prefill the permanent asset link when creating a job or maintenance plan. An administrator can record **Not assessed / In service / Restricted use / Out of service**, with a required reason and optimistic record version. Register active/inactive status remains separate from physical equipment condition. Existing assets start Not assessed; migrations do not invent an equipment assessment. Condition history records author, previous/new values, reason and server time. Job closure never automatically changes equipment condition.

The API retains `status=COMPLETED` for technician submission for compatibility; the interface labels this **Ready for review** until `closedAt` is set by management approval. Historical completed jobs without a staged-review requirement retain their existing closure meaning and are labelled legacy; actual old management approvals populate closure timestamps. No new historical signatures or snapshots are invented. New review records carry a round and APPROVED/RETURNED decision. Each technician submission retains the job/checklist snapshot for that round, and review history is append-only. Actor independence is enforced within each round.

The first submission still advances a linked preventive schedule, preserving the established completion-date recurrence rule. `scheduleAdvancedAt` prevents another advance after correction/resubmission. Closure is a separate verification event. A returned plan run still obeys the existing single-active-run guard; if another run for that plan is already active, resolve it before returning the older run. Corrections never rewrite earlier submissions. General metadata/checklist editing remains blocked during review and after final closure; attributed work notes can still be appended.

New waiting, return and review/closure events use the existing atomic in-app/WhatsApp notification routing. WhatsApp remains disabled until business provider setup is complete. Long review notes stay intact in-app; outgoing template update text is bounded to 1000 characters and links to the full job.

| Endpoint under `/api/engineering`      | Purpose                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| GET `/my-work?view=active&page=1`      | Current-user queues; view: active/today/overdue/waiting/submitted/reviews                           |
| GET `/assets/:id?view=overview&page=1` | Unified asset record; sections: overview/work/plans/defects/readings/condition/activity             |
| POST `/assets/:id/condition`           | Administrator assessment: condition, reason, expectedUpdatedAt                                      |
| PATCH `/work-orders/:id`               | Supports WAITING with required waitingReason, IN_PROGRESS to resume, and optional expectedUpdatedAt |
| POST `/work-orders/:id/reviews`        | stage, note, decision APPROVED/RETURNED, expectedRound, expectedUpdatedAt                           |

The UI sends review-round and record versions. Round-one legacy API clients may omit them; later rounds require `expectedRound` so an old request cannot accidentally review a different submission. Role-specific supervisor and manager permissions are enforced alongside the independent three-person sign-off policy. Risk-based approval policies and automatic recurrence generation remain future extensions.

## Connected workflow improvements

The work-order page has focused **Work**, **Checklist**, **Photos**, **Tools**, **Review** and **Work notes** sections. Section URLs survive reload and checklist finding links open the correct check. Large OK/Defect/N/A buttons speed up result entry; each result still requires an explicit save, including its reading, actions and findings. Optional checklist section names group consecutive checks and are copied from plan templates into each job; later template edits do not rewrite earlier jobs. “First unfinished check” moves to the first unrecorded result; progress measures recorded results, not asset fitness.

**Manager attention** (`/attention`) is available to supervisors, managers and administrators. It brings together unassigned, urgent/high-priority, overdue, awaiting-review and waiting jobs, out-of-service assets, overdue tools and failed WhatsApp deliveries. Each count opens its corresponding queue (20 records/page). A failed delivery never removes the recipient's in-app notification. A named task manager must be an active MANAGER or ADMIN. Assignment controls notification routing; any independent eligible manager can act on the department closure queue.

### Job-linked tools

Open a job's **Tools** section and choose **Issue tool for job**. An administrator selects an available tool; the receiving staff member is fixed to the current job assignee. The server rechecks both the assignment and job status while locked. Unassigned, submitted, closed or cancelled jobs cannot receive a new linked issue. The ordinary tool register continues to support issues without a job.

Each handover keeps the staff member who actually received it, even if the job is later reassigned. Job completion/cancellation never silently returns a physical tool. An administrator records its physical return using the existing condition and damage controls. The job shows up to 100 recent linked issues, and the tool's complete paginated custody history links back to the job.

### Private photo evidence

On an editable assigned job, the assignee or an administrator can upload a JPEG, PNG or WebP with a required caption and optional checklist-item link. This is also available through a compatible phone's photo picker; unsupported formats such as HEIC must be converted first. The browser requests the environment-facing camera when supported; no camera or physical-device compatibility is certified here.

Raw files are limited to **5 MB and 20 megapixels**. Sharp decodes the actual image, rejects unsupported/animated input, applies orientation, resizes to fit 1600×1600, strips source metadata and writes WebP (maximum 2 MB stored). Per-user upload rate: 10/minute. Each job allows 20 active photos and 100 lifetime uploads. Files are stored in PostgreSQL and must be included in encrypted backup, capacity and retention planning. No public upload directory or unauthenticated media URL is created.

Once work is submitted, every included photo is locked and its metadata is included in the technician's review snapshot. A return for correction permits additional photos, but cannot remove evidence from a previous submission. Earlier review snapshots link to the exact included images. Before submission, removal is a soft removal from the gallery; it does not purge stored bytes or audit history. Photo changes update the job version to prevent stale closure approvals.

Photo API prefix: `/api/engineering/work-orders/:id/photos`:

| Method | Path                       | Behavior                                                |
| ------ | -------------------------- | ------------------------------------------------------- |
| GET    | `/`                        | Authenticated photo metadata; no binary data            |
| GET    | `/:photoId/content`        | Authenticated WebP; no-store                            |
| POST   | `/?caption=...&itemId=...` | Raw image bytes with image Content-Type; assignee/admin |
| DELETE | `/:photoId`                | Soft-remove unsubmitted evidence; assignee/admin        |

The example proxy now permits 5 MB API bodies for photo uploads; JSON request parsing remains capped at 32 KB. Keep proxy access logs free of query strings for photo uploads because captions are query parameters. Department staff can read job photos under the existing shared department access policy.

### Form drafts and asset QR labels

Work-order, follow-up, maintenance-plan and checklist edits save a temporary **draft in this browser tab**. Reopening a form or job section restores a matching draft from the current sign-in. Drafts expire after 24 hours, clear after successful save or logout in that tab, and are discarded when the source record version changes. **Discard draft** restores the saved source values. Drafts are not server records, offline synchronization or a cross-device backup; files are not drafted. Save each checklist result before submission. Storage failures show a notice instead of claiming a draft was saved.

On an asset page, **QR label** generates a printable equipment label and downloadable PNG pointing to that asset's canonical page. The QR contains an asset URL, never a card identifier or login token. Opening it while signed out prompts for the existing card login, then returns to the asset. Print labels only from the final trusted HTTPS hostname: localhost/127.0.0.1 addresses cannot open the workstation app from another device. QR rendering and browser redirection were tested; physical printing/scanning remains an on-site acceptance check.

Apply both additive migrations `20261128000000_job_tools_photo_evidence` and `20261128010000_checklist_sections` with `npm run db:migrate` before serving this release. No existing cards or sessions need re-enrollment. Automated regression coverage now includes photo normalization/access/bounds, evidence preservation after correction, checklist section snapshots, job-linked custody and manager queue authorization/counts.

## Staff and user management

Administrators open **Staff & users** in the sidebar. Staff profiles and authentication users are the same account, so assignments, reviews, tool custody and cards share one stable identity. This is department account administration, not membership, payroll or HR record management.

1. Choose **Add staff member** and enter the full name, permanent username, optional staff number, job title, department and optional email. Accounts default to **Technician**. The UI explains and requires acknowledgement for coordinator/administrator grants and access changes.
2. Open **Manage cards / enroll** on the new profile to use the existing reader/FIDO2 enrollment flow. The staff member is selected automatically. General card management also has a searchable staff picker; UUID copying is no longer necessary. Card enrollment still requires administrator authorization, and physical WebAuthn enrollment requires the card holder and compatible hardware.
3. Assign work and issue tools using the existing workflows. Active staff appear in the assignment directory, with full names alongside account references. A profile shows unrevoked card count, current sessions, outstanding assigned jobs and tools still held, plus links to the full filtered registers. Manager duty counts highlight unclosed jobs and active plans.
4. Use **Edit staff account** to change profile details, access role or account status. An inactive account cannot sign in or receive new assignments/cards. Jobs, held tools, saved results and reviews remain linked; administrators reassign duties and record physical returns separately. Reactivation permits a fresh sign-in with an unrevoked card; it does not restore earlier sessions.
5. Use **End all sessions** when a workstation was left signed in. All existing sessions, including setup sessions, become invalid on the next server authorization check. Cards remain enrolled, and a fresh card login is allowed. Choosing your own account signs you out too.

The authorization roles are **TECHNICIAN**, **SUPERVISOR**, **MANAGER** and **ADMIN**; see the department permission matrix. Administrator retains staff/card administration and existing operational privileges. A descriptive job title does not itself grant permissions; the access-role field is authoritative. Department is descriptive within this shared workspace, not a tenant isolation boundary. Staff cannot open the administrator directory or access private profile emails.

Usernames remain immutable and unique using the existing case-sensitive database rule. Optional staff numbers are trimmed and normalized to uppercase, unique when present, and may contain letters, digits, `.`, `_`, `/` or `-`. No email notification/login/reset capability is enabled by storing an email. WhatsApp phone numbers and explicit consent remain in the existing notification settings.

User management uses deactivation instead of account deletion. At least one active administrator must remain, and administrators cannot demote/deactivate themselves through this UI/API. Use a second administrator for those access changes. Creating an account never creates a password, session or enrolled card. Keep operator recovery access and an independently enrolled backup administrator available.

### Staff API

Prefix: `/api/engineering/staff`. Every route requires a non-bootstrap, active administrator card session and existing origin/rate-limit guards.

| Method | Path                | Behavior                                                                                                                                        |
| ------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/`                 | Paginated/searchable directory, account counts; `search`, `status=ALL\|ACTIVE\|INACTIVE`, `role=TECHNICIAN\|SUPERVISOR\|MANAGER\|ADMIN`, `page` |
| POST   | `/`                 | Create profile: `username`, `fullName`, optional `staffNumber`, `jobTitle`, `department`, `email`, `role`                                       |
| GET    | `/:id`              | Safe profile, up to 100 recent card records, latest 10 assigned active jobs and held tools, total counts and current session count              |
| PATCH  | `/:id`              | Full editable profile, role/status and mandatory `expectedUpdatedAt`; no username changes                                                       |
| POST   | `/:id/end-sessions` | End existing sessions with mandatory `expectedUpdatedAt`                                                                                        |

The directory is 20 accounts per page. Profile changes use optimistic concurrency; stale edits return 409. Changes are audited atomically. Role/status changes and explicit session termination set a server-side revocation cutoff. Every session resolve, engineering mutation and enrollment/revocation authority check compares its server-created session time against this cutoff. Reactivation advances the cutoff again. Historical session rows expire through the existing cleanup command; their presence does not imply usable access. Existing sessions predating this release continue to work unless explicitly invalidated by an account access change.

Apply migration `20261128020000_staff_management` with `npm run db:migrate` before serving the release. The migration is additive; existing users keep their IDs, cards, roles and assignments, with blank optional profile data ready for administrator completion. Automated tests cover permissions, profile validation, duplicates, search, concurrency, fresh card enrollment/login, session invalidation across role/status changes, last-admin protection and retained custody/history.

## Operational roles and approval handoff

Use **Staff & users → Edit staff account → Access role** to assign Technician, Supervisor, Manager or Administrator. Only administrators can change roles. Saving a role change ends that person's existing sessions; they must sign in with their enrolled card again to use their new permissions. Cards and prior work/review history remain intact.

The normal handoff is **Technician submission → Supervisor verification → Manager closure**. Supervisors and managers can assign/reassign work, set due dates, cancel active jobs and maintain checklist plans. They can record results and submit tasks assigned to themselves, but cannot submit or rewrite another technician's evidence. Supervisors approve/return only at the supervisor stage. Managers approve/return only at the management stage, after supervisor approval. Administrator retains both review capabilities for continuity. Every stage still requires a distinct person, even if someone changes roles between stages or uses another card.

**My review queue** follows the current review round and role: supervisors see submissions awaiting verification, managers see verified submissions awaiting closure, and administrators see either eligible stage. Own submissions and already-used reviewers are excluded. A return opens a new correction round and keeps earlier submissions and decisions immutable.

Task assignment, status, defect and review alerts continue through the durable in-app/WhatsApp system. Designated managers may be MANAGER or ADMIN. If a designated manager is unavailable or demoted, routing falls back to active managers/administrators. A technician submission additionally notifies active supervisors so verification can begin; no individual supervisor assignment is configured yet. Supervisor verification alerts the assignee and manager for closure. WhatsApp still requires explicit recipient opt-in, provider/template configuration and the worker; this release does not enable real external delivery by itself.

Migration `20261128030000_operational_roles` renames PostgreSQL's existing USER enum value to TECHNICIAN and adds SUPERVISOR/MANAGER. Existing staff identities, cards and sessions keep their references; existing ADMIN accounts keep their authority. No card re-enrollment is required. `operator create-user` now creates a Technician. Deploy the new server/frontend and migration together during a controlled release; old binaries/API clients using USER must be updated, and reverting to an old binary requires a coordinated schema rollback/restore rather than only switching static files.

Regression coverage includes all role-stage denials, assignment/plan permissions, account/card administration restrictions, technician evidence ownership, manager prerequisites, independent actors across role changes, forced-session invalidation, correction rounds, stage-specific queues and notification/WhatsApp records. A browser walkthrough with synthetic accounts verified supervisor assignment, technician submission, supervisor verification and manager closure; physical cards and actual WhatsApp delivery remain subject to the existing acceptance checks.

## Persistent local database (restored November 29, 2026)

This workstation's development database now lives in `.local/postgres` inside
this project and listens only on `127.0.0.1:56439`, matching `backend/.env`.
It uses the existing local development role and connection configuration.
The previous `/private/tmp/nfc-auth-pg` directory lost required files during
temporary-file cleanup. Do not use `/tmp` for PostgreSQL data directories.

Run `npm run db:local:start` after restarting the workstation. Use
`npm run db:local:status` to check PostgreSQL, `npm run db:local:stop` to stop it,
and `npm run db:local:backup` to create a timestamped logical backup under
`.local/backups`. These commands never initialize or reset a database.
Redis and the backend/frontend still need to be running as described above.

Recovery evidence, the untouched surviving database files, table exports and
the verified logical backup are in `.local/recovery-20261129`. All 19 application
tables were exported. Records were restored into a clean schema with all 13
migrations, compared with their exports, and checked against all 33 foreign
keys. The original card hashing key and credential records were preserved.
The original transaction logs were used only in the isolated salvage copy;
the running database was built through migrations and logical record imports.

`.local/` is excluded from version control and can contain authentication data.
Keep an additional backup outside this workstation for protection against disk
loss. Retain the recovery evidence until you have checked your expected records.

## Telegram task notifications

Telegram is an optional channel alongside the private in-app inbox and existing WhatsApp integration. It receives the same assignment, status, defect, correction and review events using the existing assignee/supervisor/manager routing. Channel failures do not remove in-app alerts or change card authentication and role permissions.

### Legacy environment configuration

Prefer **Administration → Notifications → Telegram** for the secure write-only setup described below. The environment method remains available for existing deployments without a database configuration.

1. Create a dedicated bot using Telegram's official **@BotFather**. For this legacy method, keep its token in the backend environment/secret manager. For administrator setup, use only the dedicated write-only password field. Never put a token in a staff profile, chat, source control, screenshots or frontend build variables. See the [official bot setup](https://core.telegram.org/bots#how-do-i-create-a-bot).
2. Configure both the API and notification worker with:

```dotenv
TELEGRAM_ENABLED=true
TELEGRAM_BOT_USERNAME=your_department_bot
TELEGRAM_BOT_TOKEN=<your private BotFather token>
```

`TELEGRAM_BOT_USERNAME` excludes `@`. Startup validates the configuration without exposing the token. The worker calls `getMe` and refuses to connect if the configured username does not match the bot token. Leave `TELEGRAM_ENABLED=false` until setup is complete; no token is required while disabled. Never use the synthetic bot credentials from tests.

3. Use a dedicated bot with **no webhook and no other external getUpdates consumer**. This implementation receives commands through outbound HTTPS polling; there is no public Telegram webhook route. Telegram [getUpdates](https://core.telegram.org/bots/api#getupdates) and webhooks cannot be used together. App workers sharing the same database coordinate polling through a leased bot-specific cursor.
4. Apply migrations and build, then restart the API with the same environment. Start the shared notification worker under your process manager:

```sh
# Development, from nfc-auth/
npm run notifications:worker -w backend

# Production, after npm run build
npm run notifications:start -w backend
```

The worker runs Telegram connection polling, Telegram delivery and WhatsApp delivery in independent loops. A network failure in one channel does not stop the others. Either external channel can be enabled on its own; with both disabled the worker stays running and watches Administration for configuration changes. All task events still create private in-app notifications. Bot requests require outbound HTTPS access to `api.telegram.org`; no public inbound endpoint, user phone number or new dependency is needed.

### Secure setup in Administration (recommended)

For an existing bot, sign in with a global administrator card and open **Administration → Notifications → Telegram**. Enter its BotFather token directly in the password field, select whether delivery should be enabled, acknowledge authorization and save. The server validates the token with `getMe`, checks for an existing webhook and derives the username automatically. An existing webhook is reported without removing it. Use a dedicated bot without another polling consumer. The token is write-only: no API or administrator screen returns it after saving.

Saving, disabling and sending test notifications require an administrator card session created within the last 15 minutes. Sign out and sign in again if requested. Configuration updates use optimistic version checks, rate limiting, server-side role/session checks and audit events without secrets. Disabling is available even if the token, encryption key or Telegram service is unavailable. A disabled database setting overrides legacy environment configuration.

Tokens are encrypted at rest using AES-256-GCM, random IVs and authenticated context. Set `INTEGRATION_ENCRYPTION_KEY` to 32 cryptographically random bytes encoded as 64 hexadecimal characters in your production secret manager. For example, generate it locally with `openssl rand -hex 32`, then inject it securely; do not commit it, paste it in chat, or put it in any `VITE_*` variable. Supply the same key to the API and notification worker. Back up the key separately from the database. Losing it requires replacing the stored token; rotation requires re-encrypting the token or saving a replacement using the new key. The key cannot be set or viewed in Administration.

Development startup automatically provisions `backend/.env.integration` with mode 0600 if no key was supplied. This ignored file contains only the development key; Vite denies access to it and backend files. Production never provisions a local key. Missing or unreadable encryption configuration blocks Telegram setup without blocking card authentication.

Development API startup runs the notification runtime automatically; set `RUN_NOTIFICATION_WORKER=false` to use a dedicated process instead. Production defaults to an independent worker: run `npm run notifications:start -w backend` under your process supervisor with the same database, environment and key as the API. It watches settings even while delivery is disabled. Do not also run unrelated pollers for this bot. Administration displays a recent worker heartbeat and safe error code. Allow outbound HTTPS to `api.telegram.org` and redact token-bearing provider URLs from infrastructure telemetry.

To test both intended recipients, each staff member connects their own Telegram account through Notifications using the steps below. In Telegram setup, choose a work order with two distinct active people: its assigned staff member and its manager (MANAGER or ADMIN). The page checks both connections and bot identity, then requires explicit confirmation before sending two real private Telegram test messages. No arbitrary chat destination is accepted. A private in-app test notification is also created for each recipient; WhatsApp is not used for this test. The delivery results distinguish QUEUED, ACCEPTED, FAILED and SKIPPED. Telegram acceptance is not a read receipt: ask both people to confirm the message appeared on their devices.

Apply migration `20261129010000_admin_telegram_setup` before this release. It adds encrypted integration settings and worker heartbeat tables. Replacing the bot cancels old pending connection requests and requires affected staff to reconnect. Disabling cancels queued deliveries; messages already being sent or accepted cannot be recalled. A real bot/device delivery still needs verification after entering your actual token and connecting real recipients. Automated tests and browser QA use synthetic credentials and a simulated Bot API.

### Staff connection and consent

Open **Notifications → Telegram notifications** after the existing card sign-in:

1. Check the consent box and select **Connect Telegram**.
2. Open the generated Telegram link and press **Start** in the bot's **private** chat. The connection request expires after five minutes. Do not share the link.
3. Return to the app (or use **Refresh Telegram status**). Confirm the responding Telegram account is your own, acknowledge consent, and select **Confirm Telegram connection**. Only then do future task events enter the Telegram delivery queue.

A request is hashed in the database, bound to the requesting card session, single-claim and replaced by a new request. Starting the bot alone never enables notifications. Expired links, a different sign-in session, mismatched senders, bots, forwarded commands and group/channel chats cannot activate a connection. A private Telegram account is unique per bot/staff association; accounts are not shared across staff records. Telegram is not a login credential and cannot approve or modify work.

**Stop my Telegram updates** cancels future messages and queued deliveries; `/stop` in the bot's private chat does the same and cancels pending requests for that chat. Reconnection requires the explicit app flow again. In-app notifications, WhatsApp consent, existing cards and sessions remain intact. Deactivating staff cancels queued Telegram deliveries; workers also recheck active status, opt-in, bot identity and chat destination when claiming a delivery. Already in-flight or accepted messages cannot be recalled.

The app displays only your Telegram username and a masked chat reference. Staff cannot assign another person's chat ID, and administrators do not receive a new directory of private Telegram destinations. Role-scoped **Needs attention → Telegram delivery issues** exposes only safe delivery diagnostics and related task/account references.

### Delivery behavior and operational limits

Messages contain a work-order number, title, task update and an app link. They use plain text, disable link previews and request protected content. Telegram receives this task text after the staff member opts in; do not treat a bot message as an authenticated app action. Opening the work link still requires the existing card/session and role checks.

Delivery states are QUEUED, PROCESSING, ACCEPTED, FAILED and SKIPPED. **Accepted by Telegram** means the Bot API accepted the message; it is not a device delivery/read receipt. Each notification has separate WhatsApp and Telegram records. Provider errors are sanitized into fixed codes, with five maximum attempts, exponential backoff and Telegram's `retry_after` respected. Expired process leases recover after a crash; a stale worker cannot overwrite another worker's result. A send accepted by the provider just before a crash/network timeout can be retried, so external delivery is at least once and occasional duplicates remain possible.

New events for opted-in contacts are marked SKIPPED while Telegram is disabled, and skipped history is not replayed automatically. Queued records resume when workers restart. Changing to a different bot requires staff to reconnect; old bot/destination snapshots are rejected by the new worker. Rotating the token for the same bot preserves the bot ID and polling cursor. Administration settings take effect automatically. Restart both processes only when changing environment variables or the encryption key. Run the existing operator cleanup to remove expired Telegram connection requests as well as expired sessions.

Never log full Bot API URLs: Telegram embeds the token in the URL path. Redact them in proxies, APM and error telemetry. Do not log request/response bodies or connection links. No raw Telegram update bodies or link tokens are retained; only the minimal contact/request fields, delivery records and polling cursor are stored. Include these records in protected backups and your retention policy.

### Telegram API and validation

All API routes below are under `/api/engineering/notifications/telegram` and require the existing non-bootstrap card session, origin guard and engineering rate limits. Connection requests have an additional five-per-minute limit per user.

| Method | Path          | Behavior                                                                                      |
| ------ | ------------- | --------------------------------------------------------------------------------------------- |
| GET    | `/settings`   | Own masked connection state and pending request; no token or raw chat ID                      |
| POST   | `/link`       | `{ consent: true }`; issue a five-minute private bot link                                     |
| POST   | `/confirm`    | `{ linkId, consent: true }`; confirm the received private-chat claim in the same card session |
| POST   | `/disconnect` | `{}`; opt out and cancel queued deliveries/pending connection                                 |

Apply migration `20261129000000_telegram_notifications` with `npm run db:migrate` before serving this release. It adds contact, short-lived connection, cursor and delivery tables without altering existing cards or role assignments. Automated tests use a mocked Bot API and real isolated PostgreSQL/Redis; browser QA uses a simulated private-chat response. A real bot/device/network delivery has not been verified and must be checked after supplying production configuration. The [Telegram Bot API reference](https://core.telegram.org/bots/api) and [private deep-linking documentation](https://core.telegram.org/bots/features#deep-linking) describe the external protocol.

## Guided jobs and blocked-work follow-up

The job page shows the current review round, technician submission, independent supervisor review, manager approval and closure at the top. Previous-round decisions remain in Review & closure, and corrections reopen technician work. Historical jobs without staged review retain their original behavior. Review permissions and independent-person checks still run on the server.

The job guide brings together instructions, asset location, assignee, due date and saved required-checklist progress. Its next action changes from Start work to Continue checklist, Submit for review, and Open review & closure. The primary action remains visible at the bottom on small screens. Starting/resuming a job with checklist items opens its checklist. Submission still rejects incomplete required items and unsaved checklist drafts. Photos, tool handovers, work notes and linked defect follow-ups keep their existing permissions and evidence controls.

Putting work on hold now requires a category (parts, access, specialist, shutdown or other), an explanation, an active follow-up owner and a date on or after today in the department calendar. Blocker updates require the current job version. Technicians may choose themselves or the designated task manager; coordinators may choose another active member of staff. Assigning a follow-up owner does not reassign the work order.

The technician, manager and follow-up owner receive private in-app notifications using the existing opt-in WhatsApp/Telegram outboxes. Updating blocker details also notifies the previous owner when responsibility changes. Blocked jobs appear in My Work → Blocked / follow-ups for their technician and follow-up owner, sorted by the earliest follow-up date. Follow-up owners can update only blocker details; they cannot start, submit, reassign or close someone else's work through this permission. Supervisors and managers can update blocker details under their existing coordination rights.

Resuming work preserves the original start time and clears the active blocker fields. Cancelling also clears active blocker fields. Before/after details remain in the authentication-protected audit history. Existing free-text hold notes remain readable, with missing structured details identified for the next update. No follow-up date or owner is invented for historical records. Follow-up dates are displayed and sorted; this release does not add scheduled reminder messages.

Apply migration `20261129020000_structured_blocked_work` with `npm run db:migrate` before starting the updated API. It adds nullable blocker fields and indexes, preserving existing jobs, card credentials, sessions and notification settings. Build and deploy the frontend and backend together; old clients that submit only a free-text hold note will be asked for the new required details. Automated regression tests cover required fields, department dates, owner authorization, stale and simultaneous edits, notification routing, legacy notes and resume behavior.
