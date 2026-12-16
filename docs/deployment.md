# VPS Deployment Guide

One-time setup that takes a fresh Ubuntu 22.04 / 24.04 VPS to a server ready for automated deploys. Background: [ADR-0011](adr/0011-self-hosted-vps-with-docker-compose.md). Spec and tickets: [.scratch/vps-deployment/](../.scratch/vps-deployment).

Production topology: Caddy (HTTPS, the only public port) -> Next.js frontend -> Express backend, with Supabase as the database. Files: [deploy/compose.yml](../deploy/compose.yml), [deploy/Caddyfile](../deploy/Caddyfile), [deploy/.env.example](../deploy/.env.example), [backend/.env.example](../backend/.env.example).

Placeholders used below: `<domain>` (for example `news.example.com`), `<vps-ip>`, `<owner>` (GitHub owner of the repo).

**Env files are never committed.** `.env` and `backend.env` hold secrets and live only on the server (and in your password manager). `deploy/.gitignore` and the root `.gitignore` keep them out of git.

## 1. Prepare the server

Run as `root` (or with `sudo`) on a fresh VPS. Keep your current SSH session open until step 1.4 is verified.

### 1.1 Install Docker Engine and the Compose plugin

Official apt repository (see <https://docs.docker.com/engine/install/ubuntu/>):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
docker --version && docker compose version
```

### 1.2 Create the non-root `deploy` user

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
```

Members of the `docker` group can control Docker, which is effectively root on this machine. That is acceptable for a dedicated deploy user, but never reuse its key for anything else.

### 1.3 Generate the deploy key pair and install the public key

Generate the key on **your own machine** (not on the VPS), dedicated to this deployment, with no passphrase because GitHub Actions cannot type one:

```bash
ssh-keygen -t ed25519 -C "newsbit-github-actions-deploy" -f ./newsbit_deploy -N ""
```

- `newsbit_deploy.pub` (public) goes into the deploy user's `authorized_keys`.
- `newsbit_deploy` (private) goes into the GitHub secret `VPS_SSH_KEY` (section 3). Delete the local copy afterwards or keep it only in a password manager.

Install the public key on the VPS (paste the single line from `newsbit_deploy.pub`):

```bash
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "ssh-ed25519 AAAA... newsbit-github-actions-deploy" | sudo tee -a /home/deploy/.ssh/authorized_keys
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

Also add your own personal public key to the same file if you want to log in as `deploy` by hand.

### 1.4 Harden SSH lightly (without locking yourself out)

Before disabling passwords, confirm key login works. From your machine, in a **new** terminal:

```bash
ssh -i ./newsbit_deploy deploy@<vps-ip> 'docker ps'
```

It must print an empty container table without asking for a password. Also confirm your own admin login still works with a key (not a password). Only then:

```bash
sudo tee /etc/ssh/sshd_config.d/10-newsbit.conf > /dev/null <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sudo sshd -t && sudo systemctl reload ssh
```

Notes:

- `sshd -t` validates the config before reload; a typo cannot cut you off.
- Keep the existing session open and test a fresh login in a second terminal before closing anything.
- Some providers ship `/etc/ssh/sshd_config.d/50-cloud-init.conf` with `PasswordAuthentication yes`. sshd uses the first value it reads, and files are read in lexical order, so `10-newsbit.conf` wins. Check with `sudo sshd -T | grep -i passwordauthentication`.
- If you run SSH on a non-default port, set `VPS_PORT` (section 3) and allow that port in ufw instead of 22.

### 1.5 Firewall: SSH, 80, 443 only

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp    # HTTP/3, published by compose.yml
sudo ufw enable
sudo ufw status verbose
```

Docker writes its own iptables rules, so a container port published with `ports:` is reachable from the internet **even if ufw denies it**. That is why in `compose.yml` only Caddy publishes ports and the backend and frontend use `expose:` (internal Docker network only). Never add `ports:` to those services.

### 1.6 Create the deploy directory

```bash
sudo mkdir -p /opt/newsbit
sudo chown deploy:deploy /opt/newsbit
```

From here on, work as the `deploy` user: `sudo -iu deploy` (or `ssh deploy@<vps-ip>`).

## 2. Env files on the server

Both files live in the deploy directory, are never committed, and should be mode 600:

```bash
cd /opt/newsbit
touch .env backend.env && chmod 600 .env backend.env
```

### 2.1 `/opt/newsbit/.env` (read by Compose for `${...}` interpolation)

Start from [deploy/.env.example](../deploy/.env.example):

| Key | Production value |
| --- | --- |
| `SITE_ADDRESS` | The production domain **without scheme**, for example `news.example.com`. A bare domain makes Caddy obtain a Let's Encrypt certificate automatically. Do not write `https://` or a port. |
| `IMAGE_REPOSITORY` | `ghcr.io/josephineangelina07-sys/artificial-intelligence-lf01-kelompok1`. GHCR image names must be lowercase. Compose appends `/backend` and `/frontend`. |
| `IMAGE_TAG` | The commit SHA to run. The deploy workflow sets it on every deploy (see "Automated deploy" below); for the manual smoke run use `local`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL (Project Settings > API). Public value; used as a frontend **build** argument. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The Supabase anon (public) key from the same page. Public value; build argument. |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain>`. Build argument for manual builds only; automated deploys take it from the `PRODUCTION_URL` variable. Used for absolute link-preview image URLs. |

### 2.2 `/opt/newsbit/backend.env` (backend runtime config, passed to the container)

Start from [backend/.env.example](../backend/.env.example). Every key in that file, with its production value:

| Key | Production value / where to get it |
| --- | --- |
| `PORT` | Leave as is. `compose.yml` forces `PORT=3006` for the container. |
| `CORS_ORIGIN` | `https://<domain>` (scheme included, no trailing slash). |
| `DATABASE_URL` | Supabase **transaction pooler** (PgBouncer, port `6543`) connection string. Used by the running app. See 2.3. |
| `SUPABASE_URL` | Same project URL as `NEXT_PUBLIC_SUPABASE_URL`. |
| `SUPABASE_ANON_KEY` | Same anon key as `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `DAILY_QUOTA_LIMIT` | `15` (default), adjust if the Story Chat quota should differ. |
| `UNLIMITED_QUOTA_EMAILS` | Empty (default: nobody). Comma-separated emails of developer **User**s who skip the **DailyQuota**, for example `dev@example.com,qa@example.com`. Matched case-insensitively against the verified Supabase email after trimming; blank entries are ignored. Their chat questions and FactCheck runs are never charged or refunded, and every QuotaStatus they get reports `unlimited: true`. This lifts NewsBit's own DailyQuota only: their calls still cost OpenRouter and Tavily money and still count toward the per-minute rate limits. The backend logs how many emails are configured, never the emails. |
| `INGEST_SECRET` | A long random string, for example `openssl rand -hex 32`. Must equal the GitHub secret `INGEST_SECRET` (section 3). |
| `OPENROUTER_API_KEY` | Your OpenRouter key (<https://openrouter.ai/keys>). |
| `OPENROUTER_MODEL` | `openai/gpt-oss-120b` (default). |
| `INGEST_MAX_ARTICLES_PER_TOPIC` | `20` (default). |
| `INGEST_MAX_GENERAL_ARTICLES` | `60` (default). |
| `TAVILY_API_KEY` | Tavily web search key (<https://app.tavily.com>). Leave empty to switch Story fact-checks off. |
| `FACT_CHECK_MAX_TOKENS` | `1024` (default). `max_tokens` for the fact-check claim and explanation LLM calls. Does not cap the stance calls. An output cut off at this limit, or one that is not valid JSON or does not match the schema, is retried once (as for every fact-check LLM call); a second failure fails the run and refunds the **DailyQuota**. Must be a positive integer; the backend refuses to start otherwise. |
| `FACT_CHECK_STANCE_MAX_TOKENS` | `4096` (default). `max_tokens` for each fact-check stance-labelling call (one per batch, see `FACT_CHECK_STANCE_BATCH_SIZE`); the stance calls need more room than the others. A truncated, non-JSON or off-schema output is retried once. Must be a positive integer; the backend refuses to start otherwise. |
| `FACT_CHECK_STANCE_BATCH_SIZE` | `4` (default). Sources per stance-labelling call. The up to 12 candidate sources are split into batches of this size that run in parallel, each with its own retry. A batch that still fails is labelled irrelevant and the run goes on (warn log `Stance batch failed; its sources count as IRRELEVANT`, and `degradedBatches` in the `Fact-check completed` log); only when every batch fails does the run fail and refund the **DailyQuota**. Must be a positive integer; the backend refuses to start otherwise. |
| `FACT_CHECK_STANCE_MODEL` | Empty (default: `OPENROUTER_MODEL`). OpenRouter model for stance labelling only, for example `openai/gpt-oss-20b`. The claim and explanation calls keep `OPENROUTER_MODEL`. |
| `OPENROUTER_FACT_CHECK_PROVIDER_ORDER` | Empty (default: OpenRouter picks the provider). Comma-separated OpenRouter provider slugs to try first for the fact-check LLM calls, for example `deepinfra,together`; sent as `provider.order`. Fallbacks stay on and `require_parameters` stays `true`, so a provider that cannot honour the strict JSON schema is still skipped. Does not affect ingest or chat. Names may contain only letters, digits, `.`, `_`, `/` and `-`, with no blank entries; the backend refuses to start otherwise. Find the provider that produced unusable output in the `provider` field of the `OpenRouter completion usage` and `OpenRouter JSON output unusable; retrying once` logs. |
| `OPENROUTER_FACT_CHECK_PROVIDER_IGNORE` | Empty (default: no provider excluded). Comma-separated OpenRouter provider slugs never used for the fact-check LLM calls, for example `novita`; sent as `provider.ignore`. Same format and fail-fast rule as `OPENROUTER_FACT_CHECK_PROVIDER_ORDER`. Does not affect ingest or chat. |
| `FACT_CHECK_RECHECK_COOLDOWN_HOURS` | `6` (default). Hours after a Belum jelas (`UNCLEAR`) or Rendah (`LOW`) FactCheck before any signed-in User may re-check it. A Story updated in place can be re-checked at once. Must be a positive integer; the backend refuses to start otherwise. |
| `FACT_CHECK_QUOTA_COST` | `3` (default). **DailyQuota** units one FactCheck run costs, for a first run and a re-check alike. A run is refused with 429 unless the **User** has that many units left, and a failed run refunds all of them. Chat questions still cost 1. Must be a positive integer; the backend refuses to start otherwise. |
| `CUSTOM_DIGEST_QUOTA_COST` | `5` (default). **DailyQuota** units one **Custom Topic** request costs (ADR-0015). Refunded in full if the request fails or finds no articles. Needs `TAVILY_API_KEY`; without it the feature is off (503). Must be a positive integer; the backend refuses to start otherwise. |
| `CUSTOM_DIGEST_MAX_ARTICLES` | `20` (default and maximum, Tavily's limit). Most articles one **Custom Digest** collects. Positive integer. |
| `CUSTOM_DIGEST_MAX_STORIES` | `5` (default). Most **Story** items one **Custom Digest** holds. Positive integer. |
| `CUSTOM_DIGEST_RETENTION_DAYS` | `30` (default). Days a **Custom Digest** is kept. Expired ones are hidden at once and deleted, with their Stories, chats, bookmarks and FactChecks, the next time the internal ingest trigger runs. Positive integer. |
| `ENABLE_IN_PROCESS_CRON` | `false`. The GitHub Actions workflow [daily-ingest.yml](../.github/workflows/daily-ingest.yml) triggers every IngestRun; the server must not also schedule one. |
| `RATE_LIMIT_PUBLIC_PER_MINUTE` | `120` (default). |
| `RATE_LIMIT_INGEST_PER_MINUTE` | `6` (default). |
| `TRUST_PROXY` | **Placeholder `2`** (two proxy hops: Caddy, then Next.js). The final value is verified in [ticket 06](../.scratch/vps-deployment/issues/06-production-ingest-and-proxy-trust.md); until then rate limiting may see the wrong client IP. |
| `DIRECT_DATABASE_URL` | **Extra key, not in `.env.example`.** Supabase direct or session-pooler connection (port `5432`). Used **only** to run migrations: the deploy workflow runs `prisma migrate deploy` in a one-off container with `DATABASE_URL` overridden by this value. The app ignores it. See 2.3. |

Backend values that must never reach git or the images: everything in this file.

Write values **without quotes** (`DATABASE_URL=postgresql://...`, not `DATABASE_URL='postgresql://...'`). The deploy script reads `DIRECT_DATABASE_URL` as plain text, so quotes become part of the URL and Prisma fails with `P1013: The scheme is not recognized`.

### 2.3 Supabase connection strings

Open the Supabase dashboard, your project, **Connect** (top bar). The dialog lists the connection strings; copy them from there rather than building them by hand, and replace the password placeholder with your database password (URL-encode special characters).

- **`DATABASE_URL`**: the *Transaction pooler* string (host is the project's pooler host, port `6543`, user `postgres.<project-ref>`). Prisma uses the `pg` driver adapter here, so no extra query parameters are needed.
- **`DIRECT_DATABASE_URL`**: the *Direct connection* (port `5432`) or the *Session pooler* (pooler host, port `5432`). Migrations need a session-capable connection because PgBouncer's transaction mode breaks some migration statements. **Prefer the Session pooler** if your VPS has no IPv6: Supabase's direct host is IPv6-only unless the IPv4 add-on is enabled.

If anything here differs from what the Connect dialog shows, trust the dialog.

Quick format check (does not touch the database):

```bash
grep -E '^(DATABASE_URL|DIRECT_DATABASE_URL)=' /opt/newsbit/backend.env | sed -E 's#(://[^:]+:)[^@]+@#\1***@#'
```

## 3. GitHub repository secrets and variables

Repository **Settings > Secrets and variables > Actions**.

| Name | Type | Used by | Value |
| --- | --- | --- | --- |
| `VPS_HOST` | Secret | Deploy workflow | VPS IP or hostname. |
| `VPS_USER` | Secret | Deploy workflow | `deploy`. |
| `VPS_SSH_KEY` | Secret | Deploy workflow | Full contents of the **private** key `newsbit_deploy` from 1.3, including the `BEGIN`/`END` lines. |
| `VPS_KNOWN_HOSTS` | Secret | Deploy workflow | The server's SSH host key line(s), so the runner can verify it is talking to your VPS. How to produce it: see "Automated deploy". |
| `VPS_PORT` | Secret (optional) | Deploy workflow | SSH port; omit if it is 22. |
| `PRODUCTION_URL` | Variable | Deploy workflow smoke check, and frontend image build arg `NEXT_PUBLIC_SITE_URL` | `https://<domain>` (a trailing slash is ignored). Link previews (WhatsApp, Facebook, X) use it to build the absolute `og:image` URL. |
| `DEPLOY_ENABLED` | Variable | [ci.yml](../.github/workflows/ci.yml) | Set to `true` to deploy on every push to `main`. Leave unset until the smoke run in section 5 has passed. |
| `NEXT_PUBLIC_SUPABASE_URL` | Variable | Deploy workflow, as frontend image build arg | Same as in `/opt/newsbit/.env`. Public value (it is inlined in the browser bundle). The workflow reads `vars.`, so create it as a variable. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Variable | Deploy workflow, as frontend image build arg | Same as in `/opt/newsbit/.env`. Public value. Create it as a variable. |
| `INGEST_SECRET` | Secret | [daily-ingest.yml](../.github/workflows/daily-ingest.yml) | **Must equal** `INGEST_SECRET` in `backend.env`. |
| `INGEST_API_URL` | Secret (the existing workflow reads `secrets.`) | daily-ingest.yml | `https://<domain>`. |

Notes:

- Pushing images to GHCR uses the built-in `GITHUB_TOKEN` (with `packages: write` in the workflow), so **no registry secret is needed**.
- Pulling on the VPS needs a GHCR login. The deploy workflow logs in on the VPS with the run's short-lived `GITHUB_TOKEN` during each deploy and logs out again afterwards. For the manual smoke run in section 5 you build locally and do not pull, so no login is needed. If you later pull by hand, either:
  - create a classic personal access token with only the `read:packages` scope and run `echo "$TOKEN" | docker login ghcr.io -u <github-username> --password-stdin`; or
  - make the two packages (`.../backend`, `.../frontend`) public under the repository's Packages settings, which needs no login.
- The set/ownership of these names is also listed in the tickets; if a ticket changes a name, update this table.

## 4. DNS

Before the first start, create records at your DNS provider:

| Type | Name | Value |
| --- | --- | --- |
| `A` | `<domain>` | `<vps-ip>` (IPv4) |
| `AAAA` | `<domain>` | the VPS IPv6 address, only if the VPS has one and you want IPv6 |

Caddy requests its certificate from Let's Encrypt on first start and needs the domain to resolve to this server, with ports 80 and 443 reachable. Without correct DNS the certificate request fails and retries with backoff.

Check propagation:

```bash
dig +short A <domain>
dig +short AAAA <domain>
# or, without dig:
nslookup <domain>
getent hosts <domain>
```

The answer must be your VPS address. If you use Cloudflare, set the record to "DNS only" (grey cloud) at least for the first certificate issuance.

## 5. First manual smoke run

Run this once, **before** enabling automated deploys (`DEPLOY_ENABLED`), to prove the server works. This one-time path **builds the images on the VPS** from a clone of the repository instead of pulling them.

### 5.1 Layout

`compose.yml` uses build contexts `../backend` and `../frontend` and `env_file: ./backend.env`, plus `.env` for interpolation, all relative to the `deploy/` folder that contains it. So the smoke run needs the repo clone with the env files next to `compose.yml`. We keep the real env files in `/opt/newsbit` (where the automated deploy will look for them later) and symlink them into the clone:

```text
/opt/newsbit/
  .env                  <- real file (section 2.1)
  backend.env           <- real file (section 2.2)
  src/                  <- git clone of the repo (smoke run only)
    backend/            <- build context ../backend
    frontend/           <- build context ../frontend
    deploy/
      compose.yml
      Caddyfile
      .env              -> symlink to /opt/newsbit/.env
      backend.env       -> symlink to /opt/newsbit/backend.env
```

Automated deploys copy `compose.yml`, `Caddyfile` and `remote-deploy.sh` straight into `/opt/newsbit/` and run from there with images pulled from GHCR; the `src/` clone is then no longer needed (and `IMAGE_TAG=local` in `.env` is overwritten by the first deploy).

```bash
cd /opt/newsbit
git clone https://github.com/josephineangelina07-sys/artificial-intelligence-lf01-kelompok1.git src
ln -s /opt/newsbit/.env /opt/newsbit/src/deploy/.env
ln -s /opt/newsbit/backend.env /opt/newsbit/src/deploy/backend.env
```

(If the repository is private, clone with a personal access token or a read-only deploy key for GitHub; this is separate from the SSH key in 1.3.)

Fill in `/opt/newsbit/.env` and `/opt/newsbit/backend.env` now (section 2). For the smoke run use `IMAGE_TAG=local`. With `IMAGE_REPOSITORY` set to the GHCR path, the locally built images are tagged `ghcr.io/.../backend:local` and `.../frontend:local`; nothing is pushed.

### 5.2 Low-memory VPS: add swap first

Building the Next.js and Prisma images on a VPS with 1 GB RAM or less can be killed by the out-of-memory killer. Add a swap file before building:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

### 5.3 Run migrations, start the stack, check health

```bash
cd /opt/newsbit/src/deploy

# 1. Apply migrations with the direct/session connection (not the PgBouncer URL).
#    Read the value from backend.env without sourcing the file (safe with special characters).
DIRECT_DATABASE_URL="$(grep -E '^DIRECT_DATABASE_URL=' backend.env | cut -d= -f2-)"
export DIRECT_DATABASE_URL
docker compose build backend
docker compose run --rm --no-deps -e DATABASE_URL="$DIRECT_DATABASE_URL" backend npx prisma migrate deploy

# 2. Build the remaining image and start everything.
docker compose up -d --build

# 3. Wait for Caddy to get the certificate (first start can take a minute), then check.
docker compose ps
curl -fsS https://<domain>/api/v1/health
```

If the quoting looks unusual: the `$DIRECT_DATABASE_URL` is expanded by your shell before Docker sees it, so the one-off container gets the direct URL as `DATABASE_URL`, overriding the PgBouncer value from `backend.env`.

Success: `docker compose ps` shows `backend` as `healthy` and `frontend` and `caddy` as running, and `curl` returns HTTP 200 JSON over HTTPS. Then open `https://<domain>/` in a browser. The Digest will be empty until the first IngestRun (ticket 06 wires the scheduled one; to try it earlier, run the "Daily NewsBit Ingest" workflow manually once `INGEST_API_URL` and `INGEST_SECRET` are set).

Troubleshooting:

- `curl` fails with a TLS error: `docker compose logs caddy` shows the certificate request. Almost always DNS not propagated yet, or ports 80/443 blocked at the provider's firewall.
- Backend not healthy: `docker compose logs backend` (most often a bad `DATABASE_URL` or missing key in `backend.env`).
- Migration fails to connect: check you used the 5432 string and that the VPS can reach it (IPv6 note in 2.3).
- Migration fails with `P3018` and `column ... already exists`: the schema was changed outside Prisma Migrate. Check that the database already has everything the migration's SQL would create, then record it with `prisma migrate resolve --applied <migration name>` in the same one-off container and run `migrate deploy` again.
- Editing env files during the smoke run: edit the real files in `/opt/newsbit`, not the links in `src/deploy`. `sed -i` on a link replaces it with a separate copy, and the automated deploy never sees the change.
- Google login ends up on `localhost`: in Supabase, **Authentication > URL Configuration**, set **Site URL** to `https://<domain>` and add `https://<domain>/**` to **Redirect URLs**.

## 6. Automated deploy

Once the server is ready (sections 1 to 5), every push to `main` is deployed without manual steps.

### What happens on push to `main`

[ci.yml](../.github/workflows/ci.yml) runs `backend-check`, `frontend-check` and `docker-build`. When all three pass, and the repository variable `DEPLOY_ENABLED` is `true`, its `deploy` job calls the reusable workflow [deploy.yml](../.github/workflows/deploy.yml). Pull requests and other branches never deploy.

1. **Build and push.** Both images are built with the GitHub Actions cache and pushed to GHCR as `ghcr.io/<owner>/<repo>/{backend,frontend}` tagged with the full commit SHA and `latest`.
2. **Ship config.** `deploy/compose.yml`, `deploy/Caddyfile`, `deploy/remote-deploy.sh` and `deploy/prune-images.sh` are copied to `/opt/newsbit/` with `scp`, so server config changes ship like code.
3. **Deploy on the VPS** (`remote-deploy.sh`, over SSH): log in to GHCR with the run's short-lived token (passed on stdin, logged out afterwards), pull the images for the SHA, run `prisma migrate deploy` in a one-off backend container using `DIRECT_DATABASE_URL`, write `IMAGE_REPOSITORY` and `IMAGE_TAG` into `/opt/newsbit/.env`, then `docker compose up -d --no-build`. If the migration fails the script stops before any running service is touched, so the previous version keeps serving, and `.env` still points at the old tag.
4. **Smoke check.** The runner polls `$PRODUCTION_URL/api/v1/health` every 5 seconds for up to 3 minutes (through Caddy, Next.js and the backend). On timeout it prints `docker compose ps` and the last 100 log lines of all containers from the VPS and fails.
5. **Prune old images** (`prune-images.sh`), only after the smoke check passed. The VPS keeps the images of the running release and of the one before it; all other NewsBit images are removed.

Only one deploy runs at a time (concurrency group `production-deploy`). A running deploy is never cancelled; if several pushes arrive meanwhile, only the newest one runs next.

Because the old version keeps running between the migration and the restart, migrations must stay compatible with the previous release (see [dev-setup.md](dev-setup.md)).

### One-time GitHub configuration

Besides `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, optional `VPS_PORT` and the `NEXT_PUBLIC_SUPABASE_*` variables from section 3:

1. **`VPS_KNOWN_HOSTS` (secret).** The workflow uses `StrictHostKeyChecking=yes`, so it needs the server's host key. On a trusted machine (not the CI runner), run:

   ```bash
   ssh-keyscan -p <port> <host>      # for port 22: ssh-keyscan <vps-ip>
   ```

   The `ssh-keyscan` shipped with Windows can fail with `unsupported KEX method` and print no key. In that case, after logging in once, copy the server's line from `%USERPROFILE%\.ssh\known_hosts`.

   Compare the fingerprint with the one the server reports, for example from the provider console or `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the VPS, against `ssh-keyscan -p <port> <host> | ssh-keygen -lf -` on your machine. Only if they match, save the output lines as the secret value.
2. **`PRODUCTION_URL` (variable).** `https://<domain>`.
3. **`DEPLOY_ENABLED` (variable).** Set to `true` after the smoke run in section 5 passed. Until then pushes stay green and nothing is deployed. Set it to anything else to pause deploys.

The first automated deploy replaces the locally built `IMAGE_TAG=local` in `/opt/newsbit/.env` by the commit SHA. If the GHCR packages are private, no extra setup is needed: the deploy logs in with the workflow token. The repository must be allowed to publish packages (the workflow requests `packages: write`).

### Reading a failed run

Open the run in the **Actions** tab; the `deploy` job of ci.yml expands into `build` and `deploy` jobs of the called workflow.

- **`build` red:** a Docker build or GHCR push error; the step log has it.
- **"Missing required secrets or variables":** the step names what to add (section 3).
- **SSH step fails with host key or permission errors:** `VPS_KNOWN_HOSTS` is stale or wrong (for example after reinstalling the server), or `VPS_SSH_KEY` does not match the `authorized_keys` of the deploy user.
- **"Deploy on the VPS" red:** the log is the output of `remote-deploy.sh`. A failing `prisma migrate deploy` means the previous version is still running unchanged. Fix the migration and push again.
- **"Smoke check" red:** the new version was started but did not answer HTTP 200 in time. The step prints `docker compose ps` and the recent logs of all containers. Typical causes: bad `backend.env` value, a certificate not issued yet (see section 5 troubleshooting), or a crashing container. Note that migrations have already been applied at this point.

### Rollback

Use this when a deploy broke the site and you want the earlier version back quickly.

1. Find the SHA of the last good commit: `git log --oneline main`, or the commit shown next to an earlier green run in the **Actions** tab.
2. **Actions** tab > **Deploy** > **Run workflow**. Keep the branch on `main`, paste the SHA (full, or at least 7 characters) and run. From a terminal: `gh workflow run Deploy -f sha=<sha>`.

The run reuses the images already in GHCR: nothing is built and no migrations run. It pulls, restarts and smoke-checks like any deploy. If that commit has no images (it was never deployed), the run fails before touching the server.

To **roll forward** again, run the same workflow with `sha` left **empty**. It builds and deploys the latest `main`, including migrations. This path does not run the CI checks, so use it only when the latest CI run on `main` passed them.

Things to know:

- **Rollback does not reverse migrations.** The database keeps the newer schema, which is why migrations must stay compatible with the previous release.
- Only the images go back. `compose.yml`, `Caddyfile` and the deploy scripts are taken from the current `main`, and `backend.env` stays as it is on the server.
- The next push to `main` deploys that new commit over your rollback. Revert or fix the bad commit before pushing.

## 7. Day-2 checks

```bash
cd /opt/newsbit                   # smoke run before the first automated deploy: /opt/newsbit/src/deploy
docker compose ps                 # state and health of the three services
docker compose logs --tail=100 -f # all services; add a name (backend, frontend, caddy) to filter
docker compose restart backend
df -h && docker system df         # disk usage
docker builder prune              # once, to drop the build cache left by the manual smoke run
```

Logs are rotated by Docker (`json-file`, 10 MB x 3 per container).

### Caddy certificates

Caddy stores its certificates and account in the named volume `caddy_data` (and config in `caddy_config`). **Do not delete these volumes**, and do not run `docker compose down -v`: re-issuing certificates repeatedly can hit Let's Encrypt rate limits. Plain `docker compose down` and `up` are safe.

## 8. What comes next

A later ticket builds on the automated deploy:

- [06: Production ingest and proxy trust](../.scratch/vps-deployment/issues/06-production-ingest-and-proxy-trust.md): scheduled ingest against production and the final `TRUST_PROXY` value.
