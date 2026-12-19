-- 0001 — Schema core: perfis, salas, clientes, reservas e anti-conflito.
create extension if not exists btree_gist;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text,
  role text not null default 'basic' check (role in ('admin', 'basic')),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.salas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  capacidade int check (capacidade is null or capacidade > 0),
  descricao text,
  cor text not null default '#3b82f6',
  ativa boolean not null default true,
  ativa_desde date not null default current_date,
  desativada_em date,
  created_at timestamptz not null default now()
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  documento text,
  email text,
  telefone text,
  profile_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.reservas (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas (id),
  cliente_id uuid references public.clientes (id) on delete set null,
  titulo text not null check (char_length(titulo) between 1 and 120),
  observacoes text,
  inicio timestamptz not null,
  fim timestamptz not null,
  status text not null default 'confirmada' check (status in ('confirmada', 'cancelada')),
  criado_por uuid not null references public.profiles (id),
  cancelado_em timestamptz,
  cancelado_por uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reservas_fim_apos_inicio check (fim > inicio),
  constraint reservas_sem_conflito exclude using gist (
    sala_id with =,
    tstzrange(inicio, fim, '[)') with &&
  ) where (status = 'confirmada')
);

create index reservas_inicio_idx on public.reservas (inicio);
create index reservas_criado_por_idx on public.reservas (criado_por);

-- Perfil criado automaticamente no cadastro de um usuário.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nome, email, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email, 'basic');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger reservas_set_updated_at
  before update on public.reservas
  for each row execute function public.set_updated_at();
