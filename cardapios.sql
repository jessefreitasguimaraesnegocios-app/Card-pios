begin;
create schema cardapios;
revoke all on schema cardapios from public,anon,authenticated,service_role;
create role cardapios_api login noinherit connection limit 10;
create table cardapios.stores(
 id text primary key, data text not null check(jsonb_typeof(data::jsonb)='object'),
 revision integer not null default 1
);
create table cardapios.payments(tx text primary key, "orderId" text unique not null);
create table cardapios.cycles(ref text primary key);
create table cardapios.imports(source text primary key, imported_at timestamptz default now(), counts jsonb not null);
revoke all on all tables in schema cardapios from public,anon,authenticated,service_role;
grant usage on schema cardapios to cardapios_api;
grant select, insert on all tables in schema cardapios to cardapios_api;
grant update(data,revision) on cardapios.stores to cardapios_api;
commit;
