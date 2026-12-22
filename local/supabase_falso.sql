-- SOLO PARA PROBAR EN LA COMPUTADORA. No correr en Supabase.
-- Imita las partes de Supabase que usa el esquema: roles, usuarios, sesiones y archivos.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password 'solo-local';
grant anon, authenticated, service_role to authenticator;

-- Supabase abre por defecto todo lo que se crea en `public`. Se imita a propósito:
-- si el esquema se olvidara de cerrarlo, las pruebas de intruso lo tienen que ver.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, clave text);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now(), refreshed_at timestamp, not_after timestamptz,
  user_agent text, aal text default 'aal1');
create table auth.refresh_tokens (
  token text primary key, session_id uuid references auth.sessions (id) on delete cascade, usado boolean default false);
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade,
  friendly_name text, factor_type text default 'totp', status text default 'unverified', secret text);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text,
  unique (bucket_id, name));
alter table storage.objects enable row level security;
grant all on storage.objects to anon, authenticated, service_role;
