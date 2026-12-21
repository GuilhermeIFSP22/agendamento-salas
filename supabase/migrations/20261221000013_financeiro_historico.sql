-- 0013 — Históricos que preservam o passado no financeiro (só admin lê; só triggers escrevem).
-- 1) Categoria da sala por data: o aluguel só conta nos dias em que a sala era Locatário.
-- 2) Valores mensais já em vigor não são excluídos nem alterados; novas versões não voltam no tempo.
-- 3) Acesso dos clientes às salas por data: o ranking divide o aluguel de cada dia
--    entre os clientes com acesso naquele dia.

-- 1) Categoria ----------------------------------------------------------------
create table public.salas_categorias (
  sala_id uuid not null references public.salas (id) on delete cascade,
  vigente_desde date not null,
  categoria text not null check (categoria in ('locatario', 'sublocatario')),
  primary key (sala_id, vigente_desde)
);
alter table public.salas_categorias enable row level security;
create policy salas_categorias_select on public.salas_categorias for select to authenticated
  using (public.is_admin());
revoke insert, update, delete on public.salas_categorias from authenticated;
revoke all on public.salas_categorias from anon;

insert into public.salas_categorias (sala_id, vigente_desde, categoria)
select id, ativa_desde, categoria from public.salas;

create function public.registrar_categoria_sala() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_desde date;
begin
  if tg_op = 'UPDATE' and new.categoria is not distinct from old.categoria then
    return null;
  end if;
  v_desde := case when tg_op = 'INSERT' then new.ativa_desde else public.hoje_sp() end;
  insert into public.salas_categorias (sala_id, vigente_desde, categoria)
  values (new.id, v_desde, new.categoria)
  on conflict (sala_id, vigente_desde) do update set categoria = excluded.categoria;
  return null;
end;
$$;

create trigger salas_registrar_categoria
  after insert or update of categoria on public.salas
  for each row execute function public.registrar_categoria_sala();

-- Categoria vigente no dia (antes do primeiro registro, vale o primeiro).
create function public.categoria_no_dia(p_sala uuid, p_dia date) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select categoria from public.salas_categorias
      where sala_id = p_sala and vigente_desde <= p_dia order by vigente_desde desc limit 1),
    (select categoria from public.salas_categorias
      where sala_id = p_sala order by vigente_desde limit 1),
    (select categoria::text from public.salas where id = p_sala)
  );
$$;

-- 2) Valores mensais imutáveis no passado ------------------------------------
-- Sem usuário autenticado (seed, service role) a regra não se aplica.
create function public.proteger_valores_mensais() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := public.hoje_sp();
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.vigente_desde <= v_hoje then
      raise exception 'VALOR_EM_VIGOR' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.vigente_desde <= v_hoje then
    raise exception 'VALOR_PASSADO' using errcode = 'P0001';
  end if;
  if new.vigente_desde < v_hoje and exists (
       select 1 from public.salas_valores_mensais
       where sala_id = new.sala_id and (tg_op = 'INSERT' or id <> new.id)) then
    raise exception 'VALOR_PASSADO' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger salas_valores_mensais_proteger
  before insert or update or delete on public.salas_valores_mensais
  for each row execute function public.proteger_valores_mensais();

-- 3) Acesso dos clientes -----------------------------------------------------
create table public.clientes_salas_historico (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  sala_id uuid not null references public.salas (id) on delete cascade,
  de date not null,
  ate date,
  check (ate is null or ate >= de)
);
create index clientes_salas_historico_sala_idx on public.clientes_salas_historico (sala_id);
alter table public.clientes_salas_historico enable row level security;
create policy clientes_salas_historico_select on public.clientes_salas_historico for select to authenticated
  using (public.is_admin());
revoke insert, update, delete on public.clientes_salas_historico from authenticated;
revoke all on public.clientes_salas_historico from anon;

-- Acessos que já existem valem desde sempre (mantém o cálculo atual do passado).
insert into public.clientes_salas_historico (cliente_id, sala_id, de)
select cliente_id, sala_id, '-infinity'::date from public.clientes_salas;

create function public.registrar_acesso_sala() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.clientes_salas_historico (cliente_id, sala_id, de)
    values (new.cliente_id, new.sala_id, public.hoje_sp());
  else
    update public.clientes_salas_historico
    set ate = greatest(de, public.hoje_sp())
    where cliente_id = old.cliente_id and sala_id = old.sala_id and ate is null;
  end if;
  return null;
end;
$$;

create trigger clientes_salas_registrar
  after insert or delete on public.clientes_salas
  for each row execute function public.registrar_acesso_sala();

revoke execute on function public.categoria_no_dia(uuid, date), public.registrar_categoria_sala(),
  public.proteger_valores_mensais(), public.registrar_acesso_sala() from public, anon, authenticated;

-- Métricas passam a usar a categoria do dia -----------------------------------
create or replace function public.financeiro_reservas(p_de date, p_ate date, p_salas uuid[])
returns table (reserva_id uuid, sala_id uuid, cliente_id uuid, dia date, status text,
               categoria text, horas numeric, valor_hora numeric)
language sql stable set search_path = public as $$
  select r.id, r.sala_id, r.cliente_id, (r.inicio at time zone 'America/Sao_Paulo')::date,
         r.status::text,
         public.categoria_no_dia(r.sala_id, (r.inicio at time zone 'America/Sao_Paulo')::date),
         (extract(epoch from (r.fim - r.inicio)) / 3600)::numeric,
         rv.valor_hora
  from public.reservas r
  left join public.reservas_valores rv on rv.reserva_id = r.id
  where (r.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate
    and (p_salas is null or r.sala_id = any (p_salas));
$$;

create or replace function public.financeiro_mensal_dias(p_de date, p_ate date, p_salas uuid[] default null)
returns table (sala_id uuid, dia date, valor numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  select sd.sala_id, sd.dia,
         public.valor_mensal_vigente(sd.sala_id, sd.dia)
           / extract(day from (date_trunc('month', sd.dia) + interval '1 month - 1 day'))::numeric
  from public.financeiro_sala_dias(p_de, p_ate, p_salas) sd
  where public.categoria_no_dia(sd.sala_id, sd.dia) = 'locatario';
end;
$$;

-- Ranking: aluguel de cada dia dividido entre os clientes com acesso naquele dia.
create or replace function public.ranking_clientes(p_de date, p_ate date, p_salas uuid[] default null, p_limite int default 10)
returns table (cliente_id uuid, nome text, horas numeric, reservas int, valor numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  with res as (
    select r.cliente_id, sum(r.horas) as horas, count(*)::int as qtd,
           sum(coalesce(r.horas * r.valor_hora, 0)) as v
    from public.financeiro_reservas(p_de, p_ate, p_salas) r
    where r.status = 'confirmada' and r.cliente_id is not null
    group by 1
  ),
  acesso_dia as (
    select h.cliente_id, m.valor,
           count(*) over (partition by m.sala_id, m.dia) as n
    from public.financeiro_mensal_dias(p_de, p_ate, p_salas) m
    join public.clientes_salas_historico h
      on h.sala_id = m.sala_id and h.de <= m.dia and (h.ate is null or m.dia < h.ate)
    where m.valor > 0
  ),
  parte as (
    select a.cliente_id, sum(a.valor / a.n) as v from acesso_dia a group by 1
  )
  select c.id, c.nome,
         round(coalesce(res.horas, 0), 2),
         coalesce(res.qtd, 0),
         round(coalesce(res.v, 0) + coalesce(parte.v, 0), 2)
  from public.clientes c
  left join res on res.cliente_id = c.id
  left join parte on parte.cliente_id = c.id
  where res.cliente_id is not null or parte.cliente_id is not null
  order by 3 desc, c.nome
  limit p_limite;
end;
$$;
