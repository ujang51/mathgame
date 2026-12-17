#!/usr/bin/env bash
# Menyalakan Postgres lokal (port 54329) + menerapkan migrasi. Dipakai untuk pengujian, bukan untuk produksi.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGDATA="${PGDATA:-/tmp/ms-pg}"
BIN=/usr/lib/postgresql/16/bin
if [ ! -d "$PGDATA" ]; then
  mkdir -p "$PGDATA" && chown postgres "$PGDATA"
  su postgres -c "$BIN/initdb -D $PGDATA -A trust >/dev/null"
fi
su postgres -c "$BIN/pg_ctl -D $PGDATA -o '-p 54329 -k /tmp' -l $PGDATA/server.log -w start" || true
export PGHOST=/tmp PGPORT=54329 PGUSER=postgres
psql -qc "drop database if exists ms" postgres
psql -qc "create database ms" postgres
export PGDATABASE=ms
psql -q -v ON_ERROR_STOP=1 -f "$ROOT/tests/local/stub-supabase.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -f "$f"; done
echo "DB siap: $(psql -Atc 'select count(*) from questions') soal"
