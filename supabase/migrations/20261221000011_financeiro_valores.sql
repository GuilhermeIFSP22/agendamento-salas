-- 0011 — Valores das salas e valor gravado em cada reserva (só admin).
-- Sublocatário: valor por hora atual (cada reserva grava o seu no momento da locação).
-- Locatário: valor mensal com data de validade (os meses passados mantêm o valor antigo).

create table public.salas_valor_hora (
  sala_id uuid primary key references public.salas (id) on delete cascade,
  valor numeric(12, 2) not null check (valor >= 0),
  atualizado_em timestamptz not null default now()
);

create table public.salas_valores_mensais (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas (id) on delete cascade,
  vigente_desde date not null,
  valor numeric(12, 2) not null check (valor >= 0),
  criado_por uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (sala_id, vigente_desde)
);

create table public.reservas_valores (
  reserva_id uuid primary key references public.reservas (id) on delete cascade,
  valor_hora numeric(12, 2) check (valor_hora is null or valor_hora >= 0)
);

alter table public.salas_valor_hora enable row level security;
alter table public.salas_valores_mensais enable row level security;
alter table public.reservas_valores enable row level security;

create policy salas_valor_hora_admin on public.salas_valor_hora for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy salas_valores_mensais_admin on public.salas_valores_mensais for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- Só leitura, e só admin: quem escreve é a trigger.
create policy reservas_valores_select on public.reservas_valores for select to authenticated
  using (public.is_admin());
revoke insert, update, delete on public.reservas_valores from authenticated;
revoke all on public.salas_valor_hora, public.salas_valores_mensais, public.reservas_valores from anon;

create function public.valor_mensal_vigente(p_sala uuid, p_dia date) returns numeric
language sql stable security definer set search_path = public as $$
  select valor from public.salas_valores_mensais
  where sala_id = p_sala and vigente_desde <= p_dia
  order by vigente_desde desc limit 1;
$$;

-- Grava o valor por hora do momento da locação (criação ou remarcação).
create function public.gravar_valor_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and new.inicio is not distinct from old.inicio
     and new.fim is not distinct from old.fim
     and new.sala_id is not distinct from old.sala_id then
    return null;
  end if;
  insert into public.reservas_valores (reserva_id, valor_hora)
  values (
    new.id,
    (select vh.valor from public.salas s
       join public.salas_valor_hora vh on vh.sala_id = s.id
      where s.id = new.sala_id and s.categoria = 'sublocatario')
  )
  on conflict (reserva_id) do update set valor_hora = excluded.valor_hora;
  return null;
end;
$$;

create trigger reservas_gravar_valor
  after insert or update of inicio, fim, sala_id on public.reservas
  for each row execute function public.gravar_valor_reserva();

-- Ao cadastrar ou reajustar o valor por hora: reservas futuras confirmadas da sala que
-- ainda estão sem valor (feitas antes de existir um preço) passam a usar o valor atual.
-- Reservas que já têm valor gravado e reservas passadas não mudam.
create function public.preencher_reservas_sem_valor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.reservas_valores (reserva_id, valor_hora)
  select r.id, new.valor
  from public.reservas r
  join public.salas s on s.id = r.sala_id and s.categoria = 'sublocatario'
  left join public.reservas_valores rv on rv.reserva_id = r.id
  where r.sala_id = new.sala_id
    and r.status = 'confirmada'
    and r.inicio >= now()
    and rv.valor_hora is null
  on conflict (reserva_id) do update set valor_hora = excluded.valor_hora;
  return null;
end;
$$;

create trigger salas_valor_hora_preencher
  after insert or update of valor on public.salas_valor_hora
  for each row execute function public.preencher_reservas_sem_valor();

-- Funções security definer sem exigir_admin(): ninguém executa direto (só as funções do dono).
revoke execute on function public.valor_mensal_vigente(uuid, date), public.gravar_valor_reserva(),
  public.preencher_reservas_sem_valor() from public, anon, authenticated;
