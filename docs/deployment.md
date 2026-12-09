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
| `IMAGE_TAG` | The commit SHA to run. The deploy workflow ([ticket 04](../.scratch/vps-deployment/issues/04-auto-deploy-on-push-to-main.md)) sets it on every deploy; for the manual smoke run use `local`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL (Project Settings > API). Public value; used as a frontend **build** argument. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The Supabase anon (public) key from the same page. Public value; build argument. |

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
| `INGEST_SECRET` | A long random string, for example `openssl rand -hex 32`. Must equal the GitHub secret `INGEST_SECRET` (section 3). |
| `OPENROUTER_API_KEY` | Your OpenRouter key (<https://openrouter.ai/keys>). |
| `OPENROUTER_MODEL` | `openai/gpt-oss-120b` (default). |
| `INGEST_MAX_ARTICLES_PER_TOPIC` | `20` (default). |
| `INGEST_MAX_GENERAL_ARTICLES` | `60` (default). |
| `ENABLE_IN_PROCESS_CRON` | `false`. The GitHub Actions workflow [daily-ingest.yml](../.github/workflows/daily-ingest.yml) triggers every IngestRun; the server must not also schedule one. |
| `RATE_LIMIT_PUBLIC_PER_MINUTE` | `120` (default). |
| `RATE_LIMIT_INGEST_PER_MINUTE` | `6` (default). |
| `TRUST_PROXY` | **Placeholder `2`** (two proxy hops: Caddy, then Next.js). The final value is verified in [ticket 06](../.scratch/vps-deployment/issues/06-production-ingest-and-proxy-trust.md); until then rate limiting may see the wrong client IP. |
| `DIRECT_DATABASE_URL` | **Extra key, not in `.env.example`.** Supabase direct or session-pooler connection (port `5432`). Used **only** to run migrations: [ticket 04](../.scratch/vps-deployment/issues/04-auto-deploy-on-push-to-main.md) runs `prisma migrate deploy` in a one-off container with `DATABASE_URL` overridden by this value. The app ignores it. See 2.3. |

Backend values that must never reach git or the images: everything in this file.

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
| `VPS_HOST` | Secret | Deploy workflow (ticket 04) | VPS IP or hostname. |
| `VPS_USER` | Secret | Deploy workflow | `deploy`. |
| `VPS_SSH_KEY` | Secret | Deploy workflow | Full contents of the **private** key `newsbit_deploy` from 1.3, including the `BEGIN`/`END` lines. |
| `VPS_PORT` | Secret (optional) | Deploy workflow | SSH port; omit if it is 22. |
| `NEXT_PUBLIC_SUPABASE_URL` | Variable (secret also fine) | Deploy workflow, as frontend image build arg | Same as in `/opt/newsbit/.env`. Public value (it is inlined in the browser bundle). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Variable (secret also fine) | Deploy workflow, as frontend image build arg | Same as in `/opt/newsbit/.env`. Public value. |
| `INGEST_SECRET` | Secret | [daily-ingest.yml](../.github/workflows/daily-ingest.yml) | **Must equal** `INGEST_SECRET` in `backend.env`. |
| `INGEST_API_URL` | Secret (the existing workflow reads `secrets.`) | daily-ingest.yml | `https://<domain>`. |

Notes:

- Pushing images to GHCR uses the built-in `GITHUB_TOKEN` (with `packages: write` in the workflow), so **no registry secret is needed**.
- Pulling on the VPS needs a GHCR login. [Ticket 04](../.scratch/vps-deployment/issues/04-auto-deploy-on-push-to-main.md) logs in with a short-lived token during each deploy. For the manual smoke run in section 5 you build locally and do not pull, so no login is needed. If you later pull by hand, either:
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

The deploy workflow (ticket 04) does not exist yet, so the images are not in GHCR. This one-time path **builds the images on the VPS** from a clone of the repository instead of pulling them.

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

After ticket 04, the deploy workflow copies `compose.yml` and `Caddyfile` straight into `/opt/newsbit/` and runs from there with images pulled from GHCR; the `src/` clone is then no longer needed.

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

## 6. Day-2 checks

```bash
cd /opt/newsbit/src/deploy        # later: /opt/newsbit
docker compose ps                 # state and health of the three services
docker compose logs --tail=100 -f # all services; add a name (backend, frontend, caddy) to filter
docker compose restart backend
df -h && docker system df         # disk usage; images accumulate until pruning (ticket 05)
```

Logs are rotated by Docker (`json-file`, 10 MB x 3 per container).

### Caddy certificates

Caddy stores its certificates and account in the named volume `caddy_data` (and config in `caddy_config`). **Do not delete these volumes**, and do not run `docker compose down -v`: re-issuing certificates repeatedly can hit Let's Encrypt rate limits. Plain `docker compose down` and `up` are safe.

## 7. What comes next

This guide stops at "server ready". Automation is built in later tickets:

- [04: Auto deploy on push to main](../.scratch/vps-deployment/issues/04-auto-deploy-on-push-to-main.md): build and push images to GHCR, run migrations, restart the stack, smoke check.
- [05: Rollback and image pruning](../.scratch/vps-deployment/issues/05-rollback-and-image-pruning.md): roll back to a previous commit from the Actions UI (this guide gains a Rollback section).
- [06: Production ingest and proxy trust](../.scratch/vps-deployment/issues/06-production-ingest-and-proxy-trust.md): scheduled ingest against production and the final `TRUST_PROXY` value.
