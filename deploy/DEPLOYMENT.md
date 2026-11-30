# Docker deployment behind an external reverse proxy

This runbook deploys the engineering workspace with SMS-only login through MSGOwl. It uses PostgreSQL 18, Redis 8, a Node API, an optional notification worker and an Nginx origin server. The origin publishes **HTTP on the host IP and port 8080**. Your external reverse proxy terminates public HTTPS and forwards requests to the origin over HTTP. No TLS certificate is required on the Docker server. PostgreSQL, Redis and the API have no published host ports.

The deployment files are prepared. No public server, DNS record, certificate or firewall was changed here. Container startup and proxy acceptance still need verification on the target Linux host; see [pre-production results](PREPRODUCTION.md).

## Files and topology

| File | Purpose |
| --- | --- |
| `../Dockerfile` | API and static web image targets; Node 24; API runs as the node user |
| `../compose.production.yaml` | Separate production stack and persistent PostgreSQL volume |
| `production.env.example` | Private deployment settings template |
| `docker/nginx.conf.template` | HTTP origin, proxy source restrictions and normalized forwarding headers |
| `docker/postgres-init.sh` | Creates a non-superuser application database owner on a new volume |
| `external-proxy.nginx.conf.example` | Example configuration for your external proxy |
| `../scripts/production-config.py` | Prepares private settings while preserving existing keys |
| `../scripts/production-db-backup.sh` | Makes and checks a PostgreSQL logical backup |

Traffic follows `browser → external HTTPS proxy → HOST_IP:8080 over HTTP → web:8080 → api:3000 → private PostgreSQL and Redis`. Notification traffic is outbound from the API/optional worker. The production Compose file must be used explicitly; `compose.yaml` remains the local development setup. Do not merge the development Compose file into the production invocation.

## Host and network preparation

Use a Linux host with Docker Engine and Docker Compose v2 or newer. Docker must support health-based startup dependencies and completed migration dependencies. Run these commands from the repository root. Docker images require registry access during builds; outbound HTTPS is also needed when using Telegram or WhatsApp. The database volume and image storage must be on durable disks with monitored free space.

Choose the public hostname, origin host IP, origin port, and **actual source IP/CIDR of the external proxy**. Publish port 8080 on `0.0.0.0`, or set `BIND_IP` to a specific host interface. Configure the cloud firewall/security group to allow TCP 8080 only from the proxy's source IP. Keep database ports 5432/6379 and API port 3000 closed to the internet. Docker port publishing has firewall-specific behavior; test from an independent machine rather than relying on host firewall configuration alone.

The supplied Nginx origin also rejects application requests from other source addresses. Never set `TRUSTED_PROXY_CIDR=0.0.0.0/0` or trust a shared NAT gateway without verifying its effects. On the production host, confirm that Docker preserves the external proxy source address. An untrusted request with forged forwarding headers must still be rejected. The only public diagnostic exception is `/healthz`, which returns a fixed `ok` and does not query application data.

## Configure SMS login and preserve integration settings

Back up the existing database before applying the SMS migration. It deletes legacy card credentials and sessions while preserving staff and work records. Keep the current integration encryption key so saved Telegram settings remain readable.

Configure `MSGOWL_ACCESS_KEY` (REST API, message.write scope) and `MSGOWL_SENDER_ID` (approved sender) privately in `backend/.env`, then prepare the production environment:

```sh
python3 scripts/production-config.py prepare \
  --origin https://engineering.example.com \
  --proxy-cidr 203.0.113.10/32 \
  --port 8080 \
  --release-tag release-20261130-1
```

This writes `deploy/production.env` with mode 600, preserves MSGOwl configuration and the integration key, generates distinct database passwords, and refuses to overwrite a file. Transfer it privately. Existing production environment files need the new MSGOwl settings; remove obsolete card/WebAuthn variables.

Keep database passwords stable for the volume lifetime. Initialization scripts run only for an empty data directory.

## External SSL termination

Install the public HTTPS certificate on your external reverse proxy. The Docker origin uses HTTP on port 8080 and does not load certificates. Keep `APP_ORIGIN=https://your-public-domain` and `NODE_ENV=production`; public browser traffic still uses HTTPS and secure cookies. The external proxy must overwrite `X-Forwarded-Proto` with `https` and `X-Forwarded-For` with the actual client IP.

The proxy-to-origin connection is unencrypted. Restrict origin access to the actual proxy IP using the firewall and `TRUSTED_PROXY_CIDR`. A source allowlist does not encrypt traffic; a private network or VPN can protect that hop when needed. The origin rejects application traffic from untrusted source IPs or without `X-Forwarded-Proto: https`.

```sh
chmod 600 deploy/production.env
python3 scripts/production-config.py check
```

The checker verifies the public HTTPS origin, proxy CIDR, private database URL, key formats, environment permissions and MSGOwl settings. It does not require origin TLS files, contact a host or print secrets. Legacy `ORIGIN_TLS_CERT_FILE` and `ORIGIN_TLS_KEY_FILE` settings may be removed from existing environment files; Compose no longer uses them.

## Build and validate on the Docker host

Define a helper in your shell. Keep the Compose project name and `--env-file` path stable:

```sh
dc() { docker compose --env-file deploy/production.env -f compose.production.yaml "$@"; }
dc config --quiet
dc build --pull
```

Do not publish the output of `dc config`: its rendered configuration contains secrets. Image tags currently select supported major/stable streams; resolve and record immutable digests for the tested release before production rollout. Scan the **built images**, including their OS packages, using your deployment scanner. The local npm advisory check does not cover container base images.

The Docker engine was unavailable on the preparation workstation. These build and startup steps remain required release gates, rather than previously completed tests.

## Back up and transfer existing records

Before cutover, verify a recent restore rehearsal. Put the current application into maintenance, stop its API/notification worker so there are no further writes, and take a final logical backup. On the current workstation, the documented commands are:

```sh
npm run db:local:status
npm run db:local:backup
```

If the existing local database is stopped, use `npm run db:local:start` first. The backup goes to `.local/backups/`. Transfer the final verified dump privately to the new host, outside the source/build context. Keep the original database and configuration intact for rollback.

On the new Docker host, start **only** the data services:

```sh
dc up -d postgres redis
```

Restore into the **new, dedicated Docker database volume**. The following restore removes conflicting objects in its target database. Confirm the Compose project is `nfc-auth-production`, that the target is the new Docker database, and that the API/worker are stopped. Do not point this command at the current application database.

```sh
dc exec -T postgres pg_restore --clean --if-exists --no-owner --no-acl \
  --exit-on-error -U nfc -d nfc_auth < /secure/backups/final-nfc-auth.dump
dc run --rm migrate
```

Compare staff, work-order, tool, asset and audit counts with the source backup. The SMS migration intentionally removes Credential storage and existing sessions. Verify all migrations before startup.

Assign verified login numbers before opening traffic. The operator command targets an existing username and ends its current sessions:

```sh
dc run --rm api npm run operator -- set-phone <existing-admin-username> +9607XXXXXX
```

For a new installation use `create-admin <username> <phone>` instead. After the administrator signs in, assign remaining staff numbers in Staff → Edit account. Accounts without numbers cannot sign in. Notification contact numbers are not automatically trusted for login. Review synthetic/test accounts before opening traffic.

## Start the application and configure the external proxy

```sh
dc up -d api web scheduler
dc ps
dc logs --tail 100 api web migrate
```

Migration failures prevent API startup; PostgreSQL/Redis health must pass first. API readiness checks PostgreSQL and Redis and returns only `{ "ready": true }` or a failure status. Origin liveness at `/healthz` checks Nginx, not the database. The application filesystems are read-only with temporary writable mounts. The API drops Linux capabilities and runs without root privileges.

Configure your external proxy using `deploy/external-proxy.nginx.conf.example`, replacing its domain, origin IP and certificate paths. It must:

1. Redirect public HTTP to HTTPS and send HSTS on the public HTTPS response.
2. Proxy all paths, including `/api/`, to `http://ORIGIN_IP:8080`. SSL is handled on the external proxy.
3. Overwrite `Host`, `X-Forwarded-Proto: https` and `X-Forwarded-For` with the real client address. Never append untrusted incoming forwarding headers.
4. Allow request bodies up to 5 MB for photo evidence. Avoid logging request bodies, cookies, bot API URLs or query strings that may contain captions.

The origin normalizes forwarding headers again, so Express trusts exactly **one** controlled hop (`TRUST_PROXY_HOPS=1`). Do not set it to two merely because there are two proxy servers in the physical path. If another load balancer/CDN is introduced, explicitly validate the revised address and trust chain.

## Acceptance and traffic cutover

Before changing public DNS or forwarding real staff traffic:

- From the proxy host, fetch `http://ORIGIN_IP:8080` with the public Host header and `X-Forwarded-Proto: https`. Through the public hostname, `/api/health/ready` must return 200 and `ready: true`.
- From an unrelated internet source, application requests to the origin IP/port must be blocked by the firewall or return 403, even with forged `X-Forwarded-Proto` and `X-Forwarded-For`. `/healthz` may return `ok` by design.
- Confirm ports 3000, 5432 and 6379 are unreachable externally. Confirm application requests missing `X-Forwarded-Proto: https` are rejected.
- Sign in as administrator and staff using actual SMS codes delivered through the approved MSGOwl sender. Confirm leading-zero codes, roles, code expiry, resend cooldown and automatic logout after six hours.
- Confirm `__Host-nfc_session` is Secure, HttpOnly, SameSite Strict and host-only. Try cross-origin mutations, removed legacy auth routes, role-restricted actions and invalid/expired codes. Verify the 30-per-minute auth rate limit on a dedicated test source IP.
- Test logout, administrator session termination and fresh SMS login with a dedicated test account; keep local operator access available. Test work-order changes and a photo upload on disposable records.
- Rehearse a database restore to another disposable volume, restart containers to verify persistence, and verify the database and Redis failure/readiness behavior.

SMS login depends on control of the registered phone. Verify ownership when assigning or changing numbers. Protect the local operator and provider credentials.

## Notifications

The notification worker is behind the `notifications` Compose profile and is not started by the initial deployment commands. Restored **database** Telegram settings can override environment defaults; `TELEGRAM_ENABLED=false` alone does not guarantee that a worker will make no external sends. During pre-production, keep the worker stopped and avoid provider test actions with real credentials.

After inspecting saved settings, pending deliveries, staff consent and destinations, start it when operational delivery is intended:

```sh
dc --profile notifications up -d worker
```

Verify worker heartbeat under Administration. API-side notification runtime is forced off, avoiding duplicate embedded workers. WhatsApp defaults to disabled. To restore that channel, privately copy the approved provider variables from the existing backend environment into the production environment and enable `WHATSAPP_ENABLED` deliberately; Compose forwards the supported Meta/Twilio settings. The saved Telegram key must remain identical across API and worker. Starting delivery with queued records can send outstanding messages.

## Backups and recovery

Create a checked logical backup using:

```sh
sh scripts/production-db-backup.sh
```

Schedule this using your server's scheduler, copy backups to protected off-host storage, and rehearse restoration. Retain the production environment, MSGOwl credentials, integration key, certificate renewal information and image digests through protected backups. Database dumps alone cannot recover encrypted integration settings after key loss. The backup script verifies archive readability; only a restore rehearsal proves recoverability.

Periodically delete expired sessions with `dc exec -T api npm run operator -- cleanup`. Monitor container health, PostgreSQL disk usage, Redis errors, authentication rejection rates, audit retention and certificate expiry. Redis is intentionally ephemeral: restarting it loses rate counters, login abuse counters, while PostgreSQL sessions persist. Its no-eviction policy fails new transient operations rather than silently dropping rate-limit keys under memory pressure.

## Updating and rollback

Before updating, back up the database and private configuration and retain the previous images. Build and test a new unique `RELEASE_TAG`, apply migrations during maintenance, then recreate API/web. This release requires migration `20261130010000_sms_login`; it removes legacy credentials and sessions. Rollback needs the matching pre-migration database backup. Previously accumulated application migrations must still be applied.

If a release fails before new writes, stop API/web/worker and restore the previous image tag and private settings. Do not run a build when intending to reuse the old image. If the schema is incompatible, restore the matching database backup into a separate recovery volume and verify it before switching traffic. Restoring an old backup after new writes loses those writes; reconcile them explicitly. Never use `docker compose down -v` on a production stack; it deletes the persistent database volume.

## References

- [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)
- [Docker Compose networking](https://docs.docker.com/compose/how-tos/networking/)
- [Docker Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)
- [Official PostgreSQL image and PostgreSQL 18 data location](https://hub.docker.com/_/postgres)
- [Nginx trusted real client address handling](https://nginx.org/en/docs/http/ngx_http_realip_module.html)

## Updating a deployment that used origin TLS

Pull the current `main` branch rather than checking out the earlier TLS-only commit `6af6c25`. Use a new `RELEASE_TAG` in your private production environment, build the web image, and recreate only the web service:

```sh
git switch main
git pull --ff-only
dc config --quiet
dc build web
dc up -d --no-deps --force-recreate web
dc exec -T web nginx -t
dc ps
```

Update your external proxy upstream to `http://ORIGIN_IP:8080`. Retain its public SSL certificate, proxy source restriction and forwarding headers. For a transport-only update, leave the database and API settings intact; the SMS login migration is a separate schema change. Do not restore the database again or remove its volume. This change has not been started on a live host by the preparation workflow.

## Build cannot reach Debian HTTP repositories

If an older checkout fails in `apt-get update` with connection errors to `deb.debian.org:80`, pull the latest `main` and rebuild. The Dockerfile now uses the full `node:24-bookworm` image with OpenSSL and CA certificates already installed, checks both at build time, and shares that base between build and runtime. Application Docker builds no longer run APT. This increases image size relative to the slim variant. Registry access and HTTPS access to npm, Prisma and native dependency download endpoints are still required.

```sh
git pull --ff-only
dc build --pull
```

Keep the existing private environment and database volume. A failed image build does not require regenerating keys or resetting PostgreSQL. The changed base image still needs an image vulnerability scan and successful target-host build.

## Build cannot find Rolldown or other native bindings

The original lockfile omitted Linux optional packages for Rolldown, Tailwind Oxide, Lightning CSS and esbuild. The repaired lockfile includes platform packages without changing any existing package versions. Pull the current `main`, then run `dc build --pull` again. Keep the lockfile and your private production settings. Docker explicitly includes optional dependencies, validates Linux x64/arm64 lock entries, and imports native dependencies on the actual container platform before compilation. Changing the lockfile invalidates the dependency-install build layer, so clearing all Docker caches is not required.

Validation included a clean Linux x64 targeted npm install with scripts disabled (package presence verified), native imports on the development host, the production application build and a dependency advisory check. Linux native execution and the complete container build remain subject to the staging server build.

## Operations scheduler

Apply migration 20261130040000_operations_scheduler before starting the new release. Start `dc up -d scheduler` alongside API/web; it is independent of the optional notifications profile and checks due plans/reminders every minute. The API is configured with RUN_SCHEDULER=false in Compose to avoid embedding another worker. Multiple workers remain safe through database deduplication.

Department reminder time/frequency is configured in Preventive maintenance and read without restarting. BLOCKED_REMINDER_HOUR defaults to 9 in OPERATIONS_TIME_ZONE only until database settings are saved. Scheduler failures or a stale heartbeat appear on the maintenance page. Check scheduler logs and database connectivity. Start the optional notification worker separately when opted-in external delivery is intended; the scheduler itself writes durable inbox/outbox records and does not contact SMS/WhatsApp/Telegram providers directly.

During maintenance, backup or restore stop API, scheduler and notification workers so no writes continue. Include scheduler in release updates, rollback, process supervision and health monitoring. Restore a schema-compatible backup with the matching release when rolling back.

Apply migration 20261130050000_scheduler_options before deploying configurable reminder schedules and plan default technicians. The migration adds nullable plan assignments and an initially empty settings table; existing schedules retain their defaults until changed through the app.


Missing utility-reading reminders require migration `20261130070000_missing_reading_reminders`. Upgrade the API, scheduler and optional messaging worker together: inbox notifications can now target a utility meter as well as a work order. Existing meter reminders remain disabled until a coordinator configures them under Generator & water. Times display in `OPERATIONS_TIME_ZONE`; reading intervals are elapsed hours. The existing scheduler handles these reminders every minute, with the same durable inbox/outbox and heartbeat. No additional scheduled service is required.
