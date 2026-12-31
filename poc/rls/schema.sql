-- Proof of concept only. Not part of the app's schema or migrations.
-- Run by a superuser on an empty local database. Passwords are for throwaway local servers.
create role poc_migrator login password 'poc' nosuperuser nobypassrls;
create role poc_app      login password 'poc' nosuperuser nobypassrls nocreatedb nocreaterole noinherit;
create role poc_auth     login password 'poc' nosuperuser nobypassrls nocreatedb nocreaterole noinherit;
revoke all on schema public from public;
grant usage on schema public to poc_app, poc_auth;
grant usage, create on schema public to poc_migrator;

set role poc_migrator;

create table users (id uuid primary key default gen_random_uuid(), name text not null);

-- Unset and empty both become null, and null matches no row. After a transaction-local value ends, PostgreSQL
-- leaves an empty text behind instead of "unset", so the nullif is needed.
create function current_user_id() returns uuid language sql stable
  return nullif(current_setting('app.user_id', true), '')::uuid;

create table goals (
  id serial primary key,
  user_id uuid not null references users on delete cascade,
  title text not null,
  unique (user_id, id)
);
create table goal_subtasks (
  id serial primary key,
  user_id uuid not null references users on delete cascade,
  goal_id integer not null,
  title text not null,
  foreign key (user_id, goal_id) references goals (user_id, id) on delete cascade
);
create index on goal_subtasks (user_id, goal_id);
create table point_events (
  user_id uuid not null references users on delete cascade,
  source text not null,
  points integer not null,
  primary key (user_id, source)
);

do $$
declare t text;
begin
  foreach t in array array['goals', 'goal_subtasks', 'point_events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    -- "(select ...)" lets PostgreSQL work the value out once per query instead of once per row.
    execute format('create policy own_select on %I for select using (user_id = (select current_user_id()))', t);
    execute format('create policy own_insert on %I for insert with check (user_id = (select current_user_id()))', t);
    execute format('create policy own_update on %I for update using (user_id = (select current_user_id())) with check (user_id = (select current_user_id()))', t);
    execute format('create policy own_delete on %I for delete using (user_id = (select current_user_id()))', t);
    -- Not TRUNCATE: row-level security does not apply to it.
    execute format('grant select, insert, update, delete on %I to poc_app', t);
  end loop;
end $$;
grant usage on all sequences in schema public to poc_app;
grant select, insert, delete on users to poc_auth;
