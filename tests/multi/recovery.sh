#!/usr/bin/env bash
# Rehearses the whole life of a backup on a throwaway server, with the real commands: npm run test:recovery
# Set up a "production" database, back it up encrypted, delete an account, lose the database, recover, and check that everyone's data,
# the access rules and the deletion are all there. The administrator is no superuser, as on Neon.
# PG_BIN and PGBOUNCER: see server.sh. pg_dump, pg_restore, gpg and script must be installed too.
set -euo pipefail
if [ -z "${MULTI_TEST_SERVER:-}" ]; then PIPELINE=0 exec tests/multi/server.sh "$0"; fi
port=$((55432 + SERVER_NUMBER)) work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unset PLANNER_DATABASE_URL AUTH_DATABASE_URL VERCEL CI
address() { echo "postgres://$1:x@127.0.0.1:$port/$2"; }
as() { local who=$1 db=$2; shift 2; psql -q -At -v ON_ERROR_STOP=1 "$(address "$who" "$db")" "$@"; }
# A person at a terminal, who types the other arguments, one line at a time.
typed() {
  local command=$1; shift
  (for line; do sleep 3; echo "$line"; done; sleep 2) | script -qec "$command" /dev/null 2>&1 | tr -d '\r'
}
say() { echo "✓ $*"; }
stop() { echo "✗ $*"; exit 1; }
expect() { grep -qF -- "$2" <<< "$1" || stop "expected \"$2\" in: $1"; }

as postgres planner -c "create role boss login createrole createdb bypassrls" -c "create database live owner boss" -c "create database checked" -c "create database recovered owner boss"
as boss live -f db/roles.sql
for role in migrator app auth maintenance; do as boss live -c "alter role planner_$role login"; done
export PRODUCTION_MIGRATION_URL; PRODUCTION_MIGRATION_URL=$(address boss live)
expect "$(typed "npx tsx scripts/label-db.ts production" "production 127.0.0.1")" "Labelled."
PRODUCTION_MIGRATION_URL=$(address planner_migrator live)
expect "$(typed "npx tsx scripts/migrate-production.ts --apply" "migrate 127.0.0.1 live")" "Succeeded"
say "an administrator without superuser rights can set up roles, label and tables"

expect "$(typed "npx tsx scripts/invite.ts --production" "boss@example.com" "invite owner 127.0.0.1 live")" "Invited"
as planner_auth live -c "insert into invites (email) values ('ann@example.com'), ('bob@example.com'), ('cam@example.com')" \
  -c "insert into users (name, email, email_verified) values ('Boss', 'boss@example.com', true), ('Ann', 'ann@example.com', true), ('Bob', 'bob@example.com', true), ('Cam', 'cam@example.com', true)" \
  -c "insert into feedback (user_id, message) select id, 'hello' from users"
[ "$(as postgres live -c "select role from users where email = 'boss@example.com'")" = owner ] || stop "no owner"
as postgres live <<'SQL'
insert into planning_years (user_id, year, word) select id, 2027, 'Brave' from users;
insert into preferences (user_id, active_year) select id, 2027 from users;
insert into planner_options (user_id, group_key, label) select id, 'goal_area', 'Health' from users;
insert into habits (user_id, name) select id, 'Walk ' || name from users;
insert into habit_logs (user_id, habit_id, date) select user_id, id, date '2027-01-01' + d from habits, generate_series(1, 50) d;
insert into point_events (user_id, source, points, date) select id, 'task:' || i, 10, '2027-01-02' from users, generate_series(1, 50) i;
insert into tasks (user_id, title, due_date) select id, name || ' täsk ✓ ' || i, '2027-01-02' from users, generate_series(1, 200) i;
insert into goals (user_id, year, title) select id, 2027, 'Goal' from users;
insert into goal_subtasks (user_id, goal_id, title) select user_id, id, 'Step' from goals;
insert into journal (user_id, date, title, body) select id, '2027-01-02', 'Day', E'two\nlines' from users;
insert into content (user_id, title) select id, 'Idea' from users;
insert into transactions (user_id, date, kind, category, amount) select id, '2027-01-02', 'Expense', 'Food', 1234567890123 from users;
insert into health_logs (user_id, date) select id, '2027-01-02' from users;
insert into reviews (user_id, month) select id, '2027-01' from users;
insert into events (user_id, title, date) select id, 'Event', '2027-01-02' from users;
insert into month_plans (user_id, month, theme) select id, '2027-01', 'Focus' from users;
insert into vision_items (user_id, title) select id, 'Dream' from users;
SQL
contents() { # a fingerprint of every row of every table, without the people in $2
  for table in $(as postgres "$1" -c "select tablename from pg_tables where schemaname = 'public' and tablename <> 'deleted_accounts' order by 1"); do
    column=$(case $table in users) echo id;; invites) echo accepted_by;; *) as postgres "$1" -c "select coalesce(max(column_name), '') from information_schema.columns where table_name = '$table' and column_name = 'user_id'";; esac)
    as postgres "$1" -c "select '$table', count(*), md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from $table t ${column:+where $column is distinct from ${2:-null}::uuid}"
  done
}
contents live > "$work/before"
[ "$(cut -d'|' -f2 "$work/before" | grep -c '^0$')" -le 4 ] || stop "some planner tables are empty, so this proves nothing"

if pg_dump --format=custom --file="$work/bad" "$PRODUCTION_MIGRATION_URL" 2> /dev/null; then stop "the migration role made a dump"; fi
pg_dump --format=custom --file="$work/live.dump" "$(address planner_maintenance live)"
export GNUPGHOME="$work/keys"; mkdir -m 700 "$GNUPGHOME"
gpg --batch --quiet --pinentry-mode loopback --passphrase rehearsal --symmetric --cipher-algo AES256 "$work/live.dump"
if grep -qa "ann@example.com" "$work/live.dump.gpg"; then stop "the encrypted dump is readable"; fi
mv "$work/live.dump" "$work/original"
if gpg --batch --quiet --pinentry-mode loopback --passphrase wrong --output "$work/x" --decrypt "$work/live.dump.gpg" 2> /dev/null; then stop "any passphrase opens the dump"; fi
gpg --batch --quiet --pinentry-mode loopback --passphrase rehearsal --output "$work/live.dump" --decrypt "$work/live.dump.gpg"
expect "$(RESTORE_CHECK_URL=$(address postgres checked) npx tsx scripts/verify-backup.ts "$work/live.dump")" "tasks: 800"
diff "$work/before" <(contents checked) || stop "the checked copy differs"
say "the backup role dumps everything; encrypted, decrypted and restored, every row of every table is the same"

# After the dump, Ann deletes her account. The list of ids is all that has to outlive the database.
ann=$(as planner_auth live -c "select id from users where email = 'ann@example.com'")
as planner_auth live -c "delete from users where id = '$ann'"
as planner_maintenance live -c "select id from deleted_accounts" > "$work/deleted.txt"
[ "$(cat "$work/deleted.txt")" = "$ann" ] || stop "the deletion was not remembered"
as postgres planner -c "drop database live"
contents checked "'$ann'" > "$work/expected"

# Recovery, as in README.md.
as boss recovered -f db/roles.sql -c "grant planner_migrator to current_user with inherit true, set true"
pg_restore --exit-on-error --single-transaction --dbname="$(address boss recovered)" "$work/live.dump"
as boss recovered -c "revoke planner_migrator from current_user"
as boss recovered -c "grant select, delete on users to boss" 2> /dev/null && stop "the administrator still has the rights of the tables' owner"
as planner_auth recovered -c "create temporary table x (id uuid)" 2> /dev/null && stop "the sign-in role can create tables"
as planner_auth recovered -c "delete from users where id = any (string_to_array('$(paste -sd, "$work/deleted.txt")', ',')::uuid[])"
diff "$work/expected" <(contents recovered) || stop "something of the deleted account is left, or something of someone else is missing"
say "recovered with its owner, rights and rules, and the account deleted after the dump is gone again"

expect "$(as planner_app recovered -c "select count(*) from tasks")" 0
bob=$(as planner_auth recovered -c "select id from users where email = 'bob@example.com'")
[ "$(as planner_app recovered -c "begin" -c "select set_config('app.user_id', '$bob', true)" -c "select count(*), min(title) from tasks" | tail -1)" = "200|Bob täsk ✓ 1" ] || stop "Bob does not see his own tasks"
as planner_auth recovered -c "select * from tasks" 2> /dev/null && stop "the sign-in role can read tasks"
as planner_auth recovered -c "insert into users (name, email, email_verified) values ('X', 'stranger@example.com', true)" 2> /dev/null && stop "a stranger got an account"
as planner_auth recovered -c "delete from users where role = 'owner'" 2> /dev/null && stop "the owner can be deleted"
as boss recovered -c "comment on database recovered is 'planner-environment=development'"
NON_PRODUCTION_DB_HOSTS=127.0.0.1 PLANNER_DATABASE_URL=$(address planner_app recovered) AUTH_DATABASE_URL=$(address planner_auth recovered) \
  npx tsx -e 'import("./db/multi-user.ts").then(async (m) => (await (m.default ?? m).connectMultiUser()).close())' || stop "the app refuses the recovered database"
PRODUCTION_MIGRATION_URL=$(address planner_migrator recovered)
as boss recovered -c "comment on database recovered is 'planner-environment=production'"
expect "$(npx tsx scripts/migrate-production.ts)" "Pending   none"
say "in the recovered database the app starts, people see only their own data, and invites and the owner are protected"
