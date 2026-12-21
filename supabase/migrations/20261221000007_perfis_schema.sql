-- 0007 — Perfis (admin, secretária, profissional), categoria de sala,
-- salas liberadas por cliente e pedidos de acesso pendentes.

-- Perfis: "basic" passa a se chamar "profissional"; nova "secretaria".
alter table public.profiles drop constraint profiles_role_check;
update public.profiles set role = 'profissional' where role = 'basic';
alter table public.profiles
  add constraint profiles_role_check check (role in ('admin', 'secretaria', 'profissional'));
alter table public.profiles alter column role set default 'profissional';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nome, email, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email, 'profissional');
  return new;
end;
$$;

-- Categoria da sala: quem faz as locações.
alter table public.salas
  add column categoria text not null default 'locatario'
  check (categoria in ('locatario', 'sublocatario'));

-- Um login liga-se a no máximo um cliente.
create unique index clientes_profile_id_key on public.clientes (profile_id) where profile_id is not null;

-- Salas que cada cliente (profissional) pode locar.
create table public.clientes_salas (
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  sala_id uuid not null references public.salas (id) on delete cascade,
  primary key (cliente_id, sala_id)
);
create index clientes_salas_sala_idx on public.clientes_salas (sala_id);

-- Pedidos de acesso pendentes (aprovar vira cliente; recusar apaga).
create table public.solicitacoes_acesso (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null,
  telefone text not null,
  ip_hash text,
  created_at timestamptz not null default now()
);
create unique index solicitacoes_acesso_email_key on public.solicitacoes_acesso (lower(email));
create index solicitacoes_acesso_ip_idx on public.solicitacoes_acesso (ip_hash, created_at);

alter table public.clientes_salas enable row level security;
alter table public.solicitacoes_acesso enable row level security;

-- Funções auxiliares de acesso -------------------------------------------------
create function public.is_secretaria() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'secretaria' and ativo);
$$;

create function public.is_profissional() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'profissional' and ativo);
$$;

create function public.meu_cliente_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.clientes where profile_id = auth.uid() and auth.uid() is not null;
$$;

create function public.sala_sublocatario(p_sala uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.salas where id = p_sala and categoria = 'sublocatario');
$$;

create function public.pode_ver_sala(p_sala uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (public.is_secretaria() and public.sala_sublocatario(p_sala))
      or (public.is_profissional() and exists (
            select 1 from public.clientes_salas cs
            where cs.sala_id = p_sala and cs.cliente_id = public.meu_cliente_id()));
$$;

create function public.eh_minha_reserva(p_criado_por uuid, p_cliente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_criado_por = auth.uid()
      or (p_cliente is not null and p_cliente = public.meu_cliente_id());
$$;

revoke execute on function public.is_secretaria(), public.is_profissional(), public.meu_cliente_id(),
  public.sala_sublocatario(uuid), public.pode_ver_sala(uuid), public.eh_minha_reserva(uuid, uuid)
  from public, anon;
