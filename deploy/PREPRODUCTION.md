# Security testing and pre production results

Prepared on November 29, 2026 for the existing NFC staff engineering workspace. The user explicitly requires keeping number-output cards and the current reader, deploying with Docker and PostgreSQL, and publishing an origin port reachable by an external reverse proxy.

**Status: source changes, regression tests and deployment artifacts are ready for a Docker staging rehearsal. Public production deployment is not yet cleared.** No live internet exposure, DNS changes, container deployment, production database migration or physical-reader test was performed in this work.

## Security testing

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Backend authentication and operational regression suite | **226 tests passed in 7 files** | Real isolated PostgreSQL and Redis; TypeScript test compilation included |
| Frontend request error tests | **3 passed** | Safe messages for malformed/untrusted errors and server failures |
| Production environment helper | **6 passed** | HTTPS validation, proxy restrictions, private DB URL, key preservation, mode 600, overwrite refusal |
| Production dependencies | **0 known advisories** | `npm audit --omit=dev`; [saved result](reports/npm-audit-production.json) |
| Full dependencies including build/operator tooling | **0 known advisories** | `npm audit`; [saved result](reports/npm-audit-all.json) |
| Managed Codex Security source scan | **Unable to launch** | Prompt-only and Standard launch returned `The selected scan target changed while the scan was starting. Try again.`; target inspection itself succeeded |

Authentication regression coverage includes administrator-only enrollment, bootstrap scope, string/leading-zero handling, duplicate/revoked/unknown cards, inactive users, secure production cookies, session rotation, logout, replay behavior, origin checks, HTTPS enforcement, request rate limits, existing WebAuthn signatures/challenges, and production rejection of the development-only reader flag. Operational tests cover role/assignment enforcement, fresh authority checks, custody, review independence, concurrent edits, private notifications and provider mocks. The exact assertions are in `backend/tests/`.

New deployment tests cover readiness against PostgreSQL and Redis, sanitized failure responses, rejection of forged proxy headers with no trusted proxy, and rate limiting of unauthenticated probes before database work. These tests validate the Express application boundary; they do not prove the behavior of the unbuilt Nginx image or a real upstream proxy.

The advisory results are registry checks against the lockfile at the time of this run, not a guarantee that all dependencies are vulnerability-free. Base image operating-system packages were not scanned because the images could not be built here. No independent full source audit or penetration-test clearance is claimed; the managed source scan remains outstanding. Stored service credentials were not used for external validation, and provider calls in tests were mocked.

## Pre production checks

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Backend and frontend production build | **Passed** | Prisma generation, TypeScript compilation and Vite build |
| Fresh database initialization SQL | **Passed** | Isolated native PostgreSQL 18.6; application role verified as non-superuser, without create-database or create-role privileges |
| All 16 existing migrations as application owner | **Passed** | Isolated native PostgreSQL; no live application database changed |
| Production Compose YAML parsing | **Passed** | Ruby standard YAML parser; not Docker Compose schema/interpolation validation |
| Static deployment invariants | **Passed** | `ruby scripts/check-deployment.rb` verifies published port, private DB networks, PostgreSQL volume, HTTP listener, HTTPS forwarding, source restriction, key/context exclusions and runtime settings |
| Backup/init shell syntax | **Passed** | `sh -n` on both scripts; backup/restore inside containers still requires rehearsal |
| Docker image build and container startup | **Not run** | Docker CLI 29.9.0 installed; no reachable engine socket and no Compose plugin |
| Container Nginx configuration and HTTP startup | **Not run** | Requires Docker and target-host proxy address |
| External firewall and proxy reachability | **Not run** | Host IP, public domain and actual proxy source address are not supplied |
| Physical existing card/reader acceptance | **Not run** | Software tests cannot verify reader hardware or scan format |
| Runtime image vulnerability scan and load test | **Not run** | Requires built images and an isolated staging deployment |

The build emits a Vite chunk-size warning for a roughly 509 kB JavaScript bundle. This is a performance advisory; it did not fail the build. Local tests ran under Node 26.11.1 and npm 11.20.0. Docker targets Node 24; the container runtime path must be tested on that version during staging.

## Prepared deployment controls

- Only `web` publishes a host port: default `0.0.0.0:8080` maps to container **HTTP port 8080**. PostgreSQL, Redis and the API are not published.
- The origin accepts HTTP from an allowed external proxy source IP/CIDR and requires its HTTPS forwarding header. The external proxy example terminates public TLS and overwrites forwarding headers. The origin replaces the forwarded client chain before Express trusts a single hop.
- PostgreSQL 18 has a persistent named volume mounted at `/var/lib/postgresql`. Bootstrap creates a separate non-superuser application owner; the API does not receive the administrator password.
- API/worker containers run as the Node user, drop Linux capabilities and use read-only application filesystems with temporary writable mounts. The web image uses unprivileged Nginx without origin certificate mounts.
- API readiness checks both data services, has a per-IP limit, and returns no infrastructure details. PostgreSQL/Redis/migration startup dependencies gate API startup.
- The environment helper preserves the original card and integration encryption keys, writes mode 600, and refuses overwrite. Secret files, local databases, private keys, dumps and node modules are excluded from the build context.
- Notifications use an explicit Compose profile. Pre-production instructions keep the worker stopped to avoid replaying real queued messages from restored settings.

These are source/configuration properties. Their effective behavior through Docker NAT, mounted file permissions, the Nginx entrypoint and the real external proxy must still be exercised on the target host.

## Accepted authentication limitation

A copied static card number can authenticate as the assigned user. Manual typing is equivalent to a reader scan. There is no cryptographic proof of possession of the original card or of the human holder's identity. This is the explicitly requested production access model, not a newly discovered bypass. HMAC protects stored values; Public TLS protects browser-to-proxy transport; the proxy-to-origin HTTP hop is unencrypted; neither prevents someone replaying a number they already know. Lost or copied cards must be revoked. The UI continues to disclose this limitation.

## Remaining release gates

1. Provide the target Linux host/IP, public HTTPS domain, actual proxy source IP/CIDR and external SSL proxy configuration. Complete private configuration and run its checker.
2. Run `docker compose ... config --quiet`, build/pin images, scan those images, start the stack and verify its health and non-root/read-only operation. Never share rendered Compose output containing secrets.
3. Run `nginx -t` inside the web container. Verify origin HTTP from the allowed external proxy, public HTTPS redirects and secure cookies, rejected untrusted/forged requests, and closed database/API ports from another network.
4. Restore a final backup into a dedicated new Docker database. Preserve card records, revoked status and original HMAC key; compare counts and card ownership. Preserve the original integration encryption key. End inherited sessions. Retain the original installation for rollback.
5. Test existing administrator and staff cards with the physical reader, leading zeroes, logout, revocation, role restrictions and photo uploads on dedicated acceptance records.
6. Rehearse off-host backup/restore, restart/persistence, dependency outages and an appropriate staging load. Verify monitoring and certificate renewal.
7. Re-run the managed security source scan when its launcher is working. Review results before declaring production security clearance.

Use [the deployment runbook](DEPLOYMENT.md) for exact setup, data transfer, proxy, startup, backup and rollback procedures. No new application migration was introduced by these deployment changes.

## HTTP origin update

At the user's request, SSL now terminates only at the external reverse proxy. Compose publishes host port 8080 to web HTTP port 8080; origin TLS mounts and certificate requirements have been removed. Public `APP_ORIGIN` remains HTTPS and production secure cookies remain enabled. Proxy source restrictions and HTTPS-forwarding enforcement remain in the origin configuration. The origin HTTP hop is unencrypted; firewall restrictions do not provide encryption. Static configuration checks and all six helper tests passed for this update, including command-line validation without certificate files; Docker startup and real proxy behavior still require target-host acceptance. The earlier backend/advisory results above are historical and are not a fresh penetration-test clearance for the proxy deployment.
