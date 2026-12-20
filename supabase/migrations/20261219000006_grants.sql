-- 0006 — Permissões explícitas da Data API.
-- Projetos Supabase recentes não concedem acesso automático às tabelas novas:
-- usuários logados (authenticated) recebem acesso e o RLS decide o que cada um vê;
-- visitantes (anon) não acessam tabelas nem funções.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Funções: por padrão o Postgres libera EXECUTE para PUBLIC (inclui anon).
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Objetos criados depois (futuras migrations) seguem a mesma regra.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
