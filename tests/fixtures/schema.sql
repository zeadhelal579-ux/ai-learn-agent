create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text not null unique, email_confirmed_at timestamptz,
  fixture_password text not null, user_metadata jsonb not null default '{}'
);
