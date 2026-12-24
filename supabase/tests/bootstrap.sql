-- Test harness ONLY. Never run on an existing Supabase project.
create role anon nologin;
create role supabase_auth_admin nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
-- The display media migration registers its private bucket during replay.
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,created_at timestamptz default now(),not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid(),auth.jwt() to authenticated,anon;
-- Supabase Realtime, as far as Talk uses it: private broadcast topics checked by policies on realtime.messages.
-- send() records the signal here so tests can read exactly what a listener would receive.
create schema realtime;
create table realtime.messages(id uuid primary key default gen_random_uuid(),topic text not null,extension text not null,payload jsonb,event text,private boolean default false,inserted_at timestamp not null default now());
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic',true),'') $$;
create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language sql as $$
 insert into realtime.messages(topic,extension,payload,event,private) values(topic,'broadcast',payload,event,private) $$;
grant usage on schema realtime to authenticated;
grant select on realtime.messages to authenticated;
grant execute on function realtime.topic() to authenticated;
