-- 0002 — Regras de negócio: horário versionado, fechamentos, configurações,
-- validação de reservas (horário, fechamento, sala ativa, passado) e auditoria.

create table public.horarios_funcionamento (
  id uuid primary key default gen_random_uuid(),
  vigente_desde date not null unique,
  -- chaves "0".."6" (0 = domingo); valor ["HH:MM","HH:MM"] ou null (fechado)
  horarios jsonb not null,
  criado_por uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

insert into public.horarios_funcionamento (vigente_desde, horarios) values (
  '2020-01-01',
  '{"0": null, "1": ["08:00","18:00"], "2": ["08:00","18:00"], "3": ["08:00","18:00"], "4": ["08:00","18:00"], "5": ["08:00","18:00"], "6": null}'
);

create table public.fechamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null unique,
  motivo text not null default ''
);

create table public.configuracoes (
  id int primary key default 1 check (id = 1),
  granularidade_min int not null default 30 check (granularidade_min in (5, 10, 15, 20, 30, 60))
);
insert into public.configuracoes (id) values (1);

create table public.reservas_historico (
  id bigint generated always as identity primary key,
  reserva_id uuid not null references public.reservas (id) on delete cascade,
  acao text not null check (acao in ('criada', 'alterada', 'cancelada')),
  dados_antes jsonb,
  dados_depois jsonb,
  alterado_por uuid,
  alterado_em timestamptz not null default now()
);
create index reservas_historico_reserva_idx on public.reservas_historico (reserva_id);

-- Usuário atual é admin ativo?
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and ativo);
$$;

-- Horários vigentes em um dia (versão de maior vigente_desde <= dia).
create function public.horario_vigente(dia date) returns jsonb
language sql stable security definer set search_path = public as $$
  select horarios from public.horarios_funcionamento
  where vigente_desde <= dia order by vigente_desde desc limit 1;
$$;

-- Faixa [abre, fecha) de um dia, ou null se fechado (sem considerar fechamentos).
create function public.faixa_do_dia(dia date, out abre time, out fecha time)
language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb := public.horario_vigente(dia) -> extract(dow from dia)::int::text;
begin
  if v is null or jsonb_typeof(v) <> 'array' then
    abre := null; fecha := null;
  else
    abre := (v ->> 0)::time; fecha := (v ->> 1)::time;
  end if;
end;
$$;

create function public.validar_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ini timestamp := new.inicio at time zone 'America/Sao_Paulo';
  v_fim timestamp := new.fim at time zone 'America/Sao_Paulo';
  v_dia date := (new.inicio at time zone 'America/Sao_Paulo')::date;
  v_faixa record;
  v_gran int;
begin
  -- Passado: só admin cria/altera reservas que já terminaram.
  if v_uid is not null and not public.is_admin() then
    if (tg_op = 'INSERT' and new.fim < now())
       or (tg_op = 'UPDATE' and (old.fim < now() or new.fim < now())) then
      raise exception 'PASSADO_SOMENTE_ADMIN' using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status = 'cancelada' and old.status <> 'cancelada' then
    new.cancelado_em := now();
    new.cancelado_por := v_uid;
  end if;

  -- Regras de agenda: só quando a reserva (re)ocupa um horário.
  if new.status = 'confirmada' and (
       tg_op = 'INSERT'
       or new.inicio is distinct from old.inicio
       or new.fim is distinct from old.fim
       or new.sala_id is distinct from old.sala_id
       or old.status <> 'confirmada'
     ) then
    if exists (select 1 from public.fechamentos where data = v_dia) then
      raise exception 'DIA_FECHADO' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.salas where id = new.sala_id and ativa) then
      raise exception 'SALA_INATIVA' using errcode = 'P0001';
    end if;

    select * into v_faixa from public.faixa_do_dia(v_dia);
    select granularidade_min into v_gran from public.configuracoes where id = 1;

    if v_faixa.abre is null
       or v_fim::date <> v_dia
       or v_ini::time < v_faixa.abre
       or v_fim::time > v_faixa.fecha
       or (extract(epoch from v_ini::time)::int % (v_gran * 60)) <> 0
       or (extract(epoch from v_fim::time)::int % (v_gran * 60)) <> 0 then
      raise exception 'FORA_DO_HORARIO' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger reservas_validar
  before insert or update on public.reservas
  for each row execute function public.validar_reserva();

create function public.auditar_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.reservas_historico (reserva_id, acao, dados_antes, dados_depois, alterado_por)
  values (
    new.id,
    case
      when tg_op = 'INSERT' then 'criada'
      when new.status = 'cancelada' and old.status <> 'cancelada' then 'cancelada'
      else 'alterada'
    end,
    case when tg_op = 'UPDATE' then to_jsonb(old) end,
    to_jsonb(new),
    auth.uid()
  );
  return new;
end;
$$;

create trigger reservas_auditar
  after insert or update on public.reservas
  for each row execute function public.auditar_reserva();
