# Docker Sandbox & AI Command Safety

This repository includes a multi-layer sandbox to protect your host machine, Git history, `.env` secrets, and project files from AI slop or destructive commands (such as accidental `rm -rf`, `Remove-Item`, `DROP TABLE`, or secret exfiltration).

## Layer 1: Hardened Docker Sandbox

Files:
- [`docker/sandbox/Dockerfile`](../docker/sandbox/Dockerfile)
- [`docker/sandbox/safe-rm.sh`](../docker/sandbox/safe-rm.sh)
- [`docker-compose.sandbox.yml`](../docker-compose.sandbox.yml)
- [`scripts/sandbox.ps1`](../scripts/sandbox.ps1)

### Protections Enabled
- **Unprivileged user**: Runs as UID/GID `1001` (`sandbox`), never `root`.
- **No privilege escalation**: `cap_drop: [ALL]` and `no-new-privileges:true`.
- **Read-only root filesystem**: `read_only: true` with bounded `tmpfs` mounts for `/tmp`, cache, and `pnpm` store.
- **Resource limits**: `pids_limit: 256`, `mem_limit: 4g`, `cpus: 2.0`.
- **Protected `.git` and `.env`**:
  - `.git` is mounted read-only (`:ro`) inside the container so AI cannot rewrite history, delete branches, or modify Git hooks.
  - Real `.env` is NOT mounted; `.env.example` is mounted read-only as `/workspace/.env:ro` so real Neon/BetterAuth credentials stay off-limits to untrusted commands.
- **Safe deletion (`safe-rm.sh`)**:
  - `rm`, `rmdir`, `unlink`, and `shred` are intercepted ahead of `/bin` in `PATH`.
  - Protected paths (`/`, system dirs, `/workspace`, `.git`, `.env`, `.sandbox-trash`) are hard-denied.
  - Normal file deletions inside `/workspace/*` are **quarantined** to `.sandbox-trash/<UTC_TIMESTAMP>/` instead of permanently deleted, and logged in `.sandbox-trash/audit.log`.

### Usage (Windows PowerShell)

Make sure Docker Desktop is running first:

```powershell
# Build and start the sandbox container
.\scripts\sandbox.ps1 up

# Open an interactive shell inside the sandbox
.\scripts\sandbox.ps1 shell

# Run a single command inside the sandbox
.\scripts\sandbox.ps1 exec pnpm install

# Stop the sandbox
.\scripts\sandbox.ps1 down
```

Run `git` commits/pushes and database migrations with real `.env` credentials from your trusted host shell (outside the sandbox), or temporarily adjust mounts when explicitly needed.

## Layer 2: Antigravity `PreToolUse` Command Guard

Files:
- [`.agents/hooks.json`](../.agents/hooks.json)
- [`.agents/scripts/guard-command.mjs`](../.agents/scripts/guard-command.mjs)

Even when commands run on the host via Antigravity:
- **Hard-denied**: recursive/forced deletes on root/parent/`.git`/`.env`, `git push --force`, `git reset --hard`, `git clean -f`, `DROP DATABASE`/`DROP TABLE`/`TRUNCATE TABLE`, reading `.env` secrets via shell, and pipe-to-shell remote scripts.
- **Forced confirmation**: any `rm`, `del`, `Remove-Item`, `rmdir`, or `unlink` requires explicit human approval (`force_ask`).
