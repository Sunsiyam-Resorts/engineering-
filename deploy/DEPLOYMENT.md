# Docker deployment behind an external reverse proxy

This runbook deploys the engineering workspace with the existing number-output cards and reader. It uses PostgreSQL 18, Redis 8, a Node API, an optional notification worker and an Nginx origin server. The origin publishes **HTTP on the host IP and port 8080**. Your external reverse proxy terminates public HTTPS and forwards requests to the origin over HTTP. No TLS certificate is required on the Docker server. PostgreSQL, Redis and the API have no published host ports.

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

## Preserve existing cards and configuration

Existing enrollments require **both the existing database credential records and the exact original HMAC key**. Copying only the key or only the database does not preserve access. Never generate a replacement `CARD_NUMBER_KEY` for this migration. Existing physical cards stay unchanged. WebAuthn credentials remain bound to their original RP ID; credentials enrolled for localhost require separate enrollment on a new production RP ID. This does not affect static number-output cards. The internal `CARD_NUMBER_TEST` database kind is retained for compatibility; production uses the separate `ENABLE_CARD_NUMBER_LOGIN` setting, forced on by Compose, while the development test flag is forced off.

Preserve `INTEGRATION_ENCRYPTION_KEY` as well. In the current development installation it is held in the ignored `backend/.env.integration` file. Replacing it prevents decryption of saved Telegram settings. Keep both keys in a protected backup separate from the database. Never place private configuration, certificates, database dumps or keys in a ticket or chat. The Docker build context excludes these files.

Prepare the private environment **on the trusted machine that holds the current keys**. Replace the sample hostname and proxy address before running:

```sh
python3 scripts/production-config.py prepare \
  --origin https://engineering.example.com \
  --proxy-cidr 203.0.113.10/32 \
  --port 8080 \
  --release-tag release-20261129-1
```

This writes `deploy/production.env` with mode 600, retains the original keys, generates distinct database administrator/application passwords, and refuses to overwrite an existing file. Transfer this file privately to the deployment host. An alternative is filling `deploy/production.env.example` manually, then setting mode 600. The application receives its own database password; it does not receive the PostgreSQL administrator password. The application role owns its schema for migrations but cannot administer other databases or roles.

Keep the generated database passwords stable for the volume's lifetime. Official PostgreSQL initialization scripts run only on an empty data directory; changing an environment value later does not rotate an existing database role's password.

## External SSL termination

Install the public HTTPS certificate on your external reverse proxy. The Docker origin uses HTTP on port 8080 and does not load certificates. Keep `APP_ORIGIN=https://your-public-domain` and `NODE_ENV=production`; public browser traffic still uses HTTPS and secure cookies. The external proxy must overwrite `X-Forwarded-Proto` with `https` and `X-Forwarded-For` with the actual client IP.

The proxy-to-origin connection is unencrypted. Restrict origin access to the actual proxy IP using the firewall and `TRUSTED_PROXY_CIDR`. A source allowlist does not encrypt traffic; a private network or VPN can protect that hop when needed. The origin rejects application traffic from untrusted source IPs or without `X-Forwarded-Proto: https`.

```sh
chmod 600 deploy/production.env
python3 scripts/production-config.py check
```

The checker verifies the public HTTPS origin, proxy CIDR, private database URL, key formats, environment permissions and preservation of the original card key when source configuration is available. It does not require origin TLS files, contact a host or print secrets. Legacy `ORIGIN_TLS_CERT_FILE` and `ORIGIN_TLS_KEY_FILE` settings may be removed from existing environment files; Compose no longer uses them.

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

Compare user, credential, work-order, tool, asset and audit counts with the source backup. Compare card IDs, credential owners, revocation flags and stored card digests through a private verification process; never paste digests in logs or reports. Verify the migration ledger and existing assignments. Preserve revoked cards so they cannot be resurrected. For a genuinely empty installation, skip restore and run migrations, then use operator setup.

End inherited browser sessions and pending connection requests in the restored database before opening production. This preserves enrolled cards and all work records while requiring a fresh sign-in:

```sh
dc exec -T postgres psql -U nfc -d nfc_auth -v ON_ERROR_STOP=1 \
  -c 'BEGIN; DELETE FROM "Session"; DELETE FROM "TelegramLink"; COMMIT;'
```

Retaining the current records is explicitly requested for this rollout. Review the migrated staff directory for synthetic/test users before enabling internet traffic. Do not substitute a clean database unless you intend to re-enroll the cards.

## Start the application and configure the external proxy

```sh
dc up -d api web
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
- Sign in with an existing administrator card and an existing staff card using the physical reader. Confirm leading zeroes survive and staff retain the correct roles. No re-enrollment should be required when both records and key are preserved.
- Confirm `__Host-nfc_session` is Secure, HttpOnly, SameSite Strict and host-only. Try cross-origin mutations, unauthorized enrollment, role-restricted actions and a revoked/unknown card. Verify the 30-per-minute auth rate limit on a dedicated test source IP.
- Test logout, revocation and fresh login with a dedicated spare card; do not revoke the sole administrator card. Test work-order changes and a photo upload on disposable records.
- Rehearse a database restore to another disposable volume, restart containers to verify persistence, and verify the database and Redis failure/readiness behavior.

Static card numbers remain copyable and replayable. Public HTTPS, hashing and rate limits do not change that accepted access model. Revoke lost or copied cards immediately.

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

Schedule this using your server's scheduler, copy backups to protected off-host storage, and rehearse restoration. Retain the production environment, original card key, integration key, certificate renewal information and image digests through protected backups. Database dumps alone cannot recover encrypted integration settings or reproduce card hashes after key loss. The backup script verifies archive readability; only a restore rehearsal proves recoverability.

Periodically delete expired sessions with `dc exec -T api npm run operator -- cleanup`. Monitor container health, PostgreSQL disk usage, Redis errors, authentication rejection rates, audit retention and certificate expiry. Redis is intentionally ephemeral: restarting it loses rate counters, setup tickets and pending WebAuthn challenges, while PostgreSQL sessions persist. Its no-eviction policy fails new transient operations rather than silently dropping rate-limit keys under memory pressure.

## Updating and rollback

Before updating, back up the database and private configuration and retain the previous images. Build and test a new unique `RELEASE_TAG`, apply migrations during maintenance, then recreate API/web. This Docker change adds no new database migration. Previously accumulated application migrations must still be applied.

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

Update your external proxy upstream to `http://ORIGIN_IP:8080`. Retain its public SSL certificate, proxy source restriction and forwarding headers. For this transport-only update, leave the database, card key and API settings intact. Do not restore the database again or remove its volume. This change has not been started on a live host by the preparation workflow.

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
