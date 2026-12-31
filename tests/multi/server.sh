#!/usr/bin/env bash
# Runs tests/multi and tests/planner on a throwaway PostgreSQL behind PgBouncer, without and with query pipelining, and removes both afterwards.
# PG_BIN: folder with initdb, pg_ctl and postgres. PGBOUNCER: the pgbouncer program. psql must be installed too.
# Without PIPELINE, runs both ways at the same time, each on its own server. With arguments, runs that command instead of the tests.
set -euo pipefail
: "${PG_BIN:?}" "${PGBOUNCER:?}"
if [ $# -eq 0 ] && [ -z "${PIPELINE:-}" ]; then
  logs=$(mktemp -d)
  PIPELINE=0 SERVER_NUMBER=0 "$0" > "$logs/0" 2>&1 & first=$!
  PIPELINE=1 SERVER_NUMBER=1 "$0" > "$logs/1" 2>&1 & second=$!
  result=0
  wait $first || result=1
  wait $second || result=1
  cat "$logs/0" "$logs/1"
  rm -rf "$logs"
  exit $result
fi
export SERVER_NUMBER=${SERVER_NUMBER:-0}
direct=$((55432 + SERVER_NUMBER)) pooled=$((56432 + SERVER_NUMBER))
dir=$(mktemp -d)
stop() {
  [ -f "$dir/bouncer.pid" ] && kill "$(cat "$dir/bouncer.pid")" || true
  "$PG_BIN/pg_ctl" -D "$dir/data" -m immediate stop > /dev/null 2>&1 || true
  rm -rf "$dir"
}
trap stop EXIT
"$PG_BIN/initdb" -D "$dir/data" -U postgres -A trust > /dev/null
"$PG_BIN/pg_ctl" -D "$dir/data" -w -l "$dir/pg.log" -o "-p $direct -c listen_addresses=127.0.0.1 -c unix_socket_directories=$dir" start > /dev/null
psql -q -h 127.0.0.1 -p $direct -U postgres -c "create database planner"
for role in planner_app planner_auth; do echo "\"$role\" \"test\""; done > "$dir/users.txt"
# Transaction mode, as on Neon. Two server connections per role, so that every test shares them.
cat > "$dir/bouncer.ini" <<INI
[databases]
planner = host=127.0.0.1 port=$direct dbname=planner
[pgbouncer]
listen_addr = 127.0.0.1
listen_port = $pooled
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
export MULTI_TEST_SERVER=1
if [ $# -gt 0 ]; then "$@"; exit; fi
echo "Pipelining: $PIPELINE"
npx vitest run tests/multi tests/planner --no-file-parallelism
