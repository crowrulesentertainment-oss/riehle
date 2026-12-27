#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to a disposable local PostgreSQL database with the Riehle schema loaded}"
: "${PHASE30_CONFIRM_DISPOSABLE:?Set PHASE30_CONFIRM_DISPOSABLE=YES only after confirming this is disposable}"

if [[ "$PHASE30_CONFIRM_DISPOSABLE" != "YES" ]]; then
  echo "Refusing to run: PHASE30_CONFIRM_DISPOSABLE must be YES." >&2
  exit 2
fi

# This harness intentionally refuses hosted databases. It must never target production.
case "$DATABASE_URL" in
  *localhost*|*127.0.0.1*) ;;
  *)
    echo "Refusing non-local DATABASE_URL. Use a local disposable database only." >&2
    exit 2
    ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATION="$ROOT/database/phase30-family-notification-reliability-reference.sql"
TESTS="$ROOT/database/tests/phase30-migration-contract.sql"
ROLE_TESTS="$ROOT/database/tests/phase30-role-permission-matrix.sql"

command -v psql >/dev/null || { echo "psql is required." >&2; exit 127; }
[[ -f "$MIGRATION" && -f "$TESTS" && -f "$ROLE_TESTS" ]] || { echo "Phase 30 migration/test files missing." >&2; exit 2; }

echo "Applying Phase 30 reference migration (pass 1)..."
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$MIGRATION"
echo "Reapplying Phase 30 reference migration (idempotency pass)..."
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$MIGRATION"
echo "Checking resulting schema and RLS policy contract..."
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$TESTS"
echo "Checking authenticated Owner/Admin/Adult/Member/Relative/Collaborator/Public RLS matrix..."
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$ROLE_TESTS"
echo "PASS: migration applied twice; catalog and authenticated role matrix tests passed."
