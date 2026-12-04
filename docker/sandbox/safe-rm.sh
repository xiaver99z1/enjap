#!/bin/sh
# Safe deletion wrapper for the Enjap AI Docker sandbox.
# Intercepts `rm`, `rmdir`, and `unlink` calls so AI-generated commands cannot
# permanently wipe repository files, `.git`, `.env`, or system paths.

set -eu

TRASH_ROOT="/workspace/.sandbox-trash"
AUDIT_LOG="${TRASH_ROOT}/audit.log"
REAL_RM="/bin/rm"

# Allow explicit human override inside a trusted session
if [ "${ENJAP_ALLOW_UNSAFE_RM:-0}" = "1" ]; then
  exec "$REAL_RM" "$@"
fi

mkdir -p "$TRASH_ROOT" 2>/dev/null || true

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ 2>/dev/null || echo unknown)"

log_event() {
  printf '%s | %s\n' "$TIMESTAMP" "$1" >> "$AUDIT_LOG" 2>/dev/null || true
}

found_target=0

for arg in "$@"; do
  case "$arg" in
    --)
      continue
      ;;
    -*)
      continue
      ;;
  esac

  found_target=1
  resolved="$(realpath -m "$arg" 2>/dev/null || echo "$arg")"

  case "$resolved" in
    /|/bin|/bin/*|/etc|/etc/*|/usr|/usr/*|/var|/var/*|/lib|/lib/*|/home|/home/*|/root|/root/*|/workspace|/workspace/.git|/workspace/.git/*|/workspace/.env|/workspace/.env.*|/workspace/.sandbox-trash|/workspace/.sandbox-trash/*)
      echo "[sandbox-guard] DENIED: protected path '$arg' ($resolved)." >&2
      log_event "DENIED protected target=$arg resolved=$resolved"
      exit 1
      ;;
    /workspace/*)
      if [ -e "$resolved" ] || [ -L "$resolved" ]; then
        rel="${resolved#/workspace/}"
        dest_dir="${TRASH_ROOT}/${TIMESTAMP}/$(dirname "$rel")"
        mkdir -p "$dest_dir"
        mv "$resolved" "${dest_dir}/$(basename "$rel")"
        echo "[sandbox-guard] Quarantined '$rel' -> .sandbox-trash/${TIMESTAMP}/${rel}" >&2
        log_event "QUARANTINED target=$rel dest=.sandbox-trash/${TIMESTAMP}/${rel}"
      fi
      ;;
    *)
      echo "[sandbox-guard] DENIED: deletion outside /workspace is blocked ('$arg')." >&2
      log_event "DENIED outside-workspace target=$arg resolved=$resolved"
      exit 1
      ;;
  esac
done

if [ "$found_target" -eq 0 ]; then
  echo "[sandbox-guard] Blocked deletion command with no target." >&2
  log_event "BLOCKED empty rm"
  exit 1
fi
