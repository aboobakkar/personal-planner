#!/usr/bin/env bash
# Starts a throwaway PostgreSQL and PgBouncer on this computer, runs a command, then removes them.
# PG_BIN: folder with initdb, pg_ctl and postgres. PGBOUNCER: the pgbouncer program.
set -euo pipefail
: "${PG_BIN:?}" "${PGBOUNCER:?}"
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
stop() {
  [ -f "$dir/bouncer.pid" ] && kill "$(cat "$dir/bouncer.pid")" || true
  "$PG_BIN/pg_ctl" -D "$dir/data" -m immediate stop > /dev/null 2>&1 || true
  rm -rf "$dir"
}
trap stop EXIT
"$PG_BIN/initdb" -D "$dir/data" -U postgres -A trust > /dev/null
"$PG_BIN/pg_ctl" -D "$dir/data" -w -l "$dir/pg.log" -o "-p 55432 -c listen_addresses=127.0.0.1 -c unix_socket_directories=$dir" start > /dev/null
psql -q -h 127.0.0.1 -p 55432 -U postgres -c "create database poc"
psql -q -h 127.0.0.1 -p 55432 -U postgres -d poc -v ON_ERROR_STOP=1 -f "$here/schema.sql"
for role in poc_app poc_auth postgres; do echo "\"$role\" \"poc\""; done > "$dir/users.txt"
# Transaction mode, as on Neon. Two server connections per role, so that every test shares them.
cat > "$dir/bouncer.ini" <<INI
[databases]
poc = host=127.0.0.1 port=55432 dbname=poc
[pgbouncer]
listen_addr = 127.0.0.1
listen_port = 56432
unix_socket_dir =
auth_type = plain
auth_file = $dir/users.txt
pool_mode = transaction
default_pool_size = 2
max_client_conn = 500
max_prepared_statements = 1000
logfile = $dir/bouncer.log
pidfile = $dir/bouncer.pid
INI
"$PGBOUNCER" -q -d "$dir/bouncer.ini"
"$@"
