#!/usr/bin/env bash
# Rebuild the LOCAL test database (plain PostgreSQL + Supabase stub). Never points at Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGPASSWORD=${PGPASSWORD:-postgres}
DB=${TEST_DB:-oiltrack_test}
psql -h localhost -U postgres -qc "drop database if exists $DB" -c "create database $DB" >/dev/null
psql -h localhost -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q -f supabase/local/supabase_stub.sql 2>/dev/null
for f in supabase/migrations/*.sql; do
  psql -h localhost -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q -1 -f "$f" || { echo "FAILED: $f"; exit 1; }
done
echo "OK: $DB rebuilt"
