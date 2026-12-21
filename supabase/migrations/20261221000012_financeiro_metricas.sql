-- 0012 — Métricas de faturamento (somente admin).
-- Mensal (Locatário): para cada dia ativo da sala, valor vigente no dia ÷ dias do mês.
--   Fechamentos e dias sem expediente contam, porque o aluguel é do mês.
-- Por hora (Sublocatário): horas × valor gravado na reserva (reservas_valores).
-- Reservas entram pelo dia de início em America/Sao_Paulo.

-- Interno: dias em que cada sala estava ativa (ativa_desde e salas_inatividade).
create function public.financeiro_sala_dias(p_de date, p_ate date, p_salas uuid[])
returns table (sala_id uuid, dia date)
language sql stable set search_path = public as $$
  select s.id, d::date
  from public.salas s
  cross join generate_series(p_de, p_ate, interval '1 day') d
  where d::date >= s.ativa_desde
    and (p_salas is null or s.id = any (p_salas))
    and not exists (
      select 1 from public.salas_inatividade i
      where i.sala_id = s.id and d::date >= i.de and (i.ate is null or d::date < i.ate)
    );
$$;

-- Interno: reservas do período com horas e valor gravado.
create function public.financeiro_reservas(p_de date, p_ate date, p_salas uuid[])
returns table (reserva_id uuid, sala_id uuid, cliente_id uuid, dia date, status text,
               categoria text, horas numeric, valor_hora numeric)
language sql stable set search_path = public as $$
  select r.id, r.sala_id, r.cliente_id, (r.inicio at time zone 'America/Sao_Paulo')::date,
         r.status::text, s.categoria::text,
         (extract(epoch from (r.fim - r.inicio)) / 3600)::numeric,
         rv.valor_hora
  from public.reservas r
  join public.salas s on s.id = r.sala_id
  left join public.reservas_valores rv on rv.reserva_id = r.id
  where (r.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate
    and (p_salas is null or r.sala_id = any (p_salas));
$$;

revoke execute on function public.financeiro_sala_dias(date, date, uuid[]),
  public.financeiro_reservas(date, date, uuid[]) from public, anon, authenticated;

create function public.financeiro_mensal_dias(p_de date, p_ate date, p_salas uuid[] default null)
returns table (sala_id uuid, dia date, valor numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  select sd.sala_id, sd.dia,
         public.valor_mensal_vigente(sd.sala_id, sd.dia)
           / extract(day from (date_trunc('month', sd.dia) + interval '1 month - 1 day'))::numeric
  from public.financeiro_sala_dias(p_de, p_ate, p_salas) sd
  join public.salas s on s.id = sd.sala_id
  where s.categoria = 'locatario';
end;
$$;

create function public.financeiro_kpis(p_de date, p_ate date, p_salas uuid[] default null)
returns table (
  faturamento_total numeric, faturamento_mensal numeric, faturamento_hora numeric,
  receita_perdida numeric, receita_por_hora_reservada numeric,
  reservas_sem_valor int, salas_sem_valor int
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_mensal numeric;
  v_hora numeric;
begin
  perform public.exigir_admin();
  select coalesce(sum(m.valor), 0), count(distinct m.sala_id) filter (where m.valor is null)
    into v_mensal, salas_sem_valor
  from public.financeiro_mensal_dias(p_de, p_ate, p_salas) m;

  select coalesce(sum(r.horas * r.valor_hora) filter (where r.status = 'confirmada'), 0),
         coalesce(sum(r.horas * r.valor_hora) filter (where r.status = 'cancelada'), 0),
         sum(r.horas) filter (where r.status = 'confirmada' and r.valor_hora is not null),
         count(*) filter (where r.status = 'confirmada' and r.categoria = 'sublocatario' and r.valor_hora is null)
    into v_hora, receita_perdida, receita_por_hora_reservada, reservas_sem_valor
  from public.financeiro_reservas(p_de, p_ate, p_salas) r;

  faturamento_mensal := round(v_mensal, 2);
  faturamento_hora := round(v_hora, 2);
  faturamento_total := round(v_mensal + v_hora, 2);
  receita_perdida := round(receita_perdida, 2);
  receita_por_hora_reservada := round(v_hora / nullif(receita_por_hora_reservada, 0), 2);
  return next;
end;
$$;

create function public.financeiro_por_sala(p_de date, p_ate date, p_salas uuid[] default null)
returns table (sala_id uuid, nome text, cor text, categoria text, valor numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  with ativas as (
    select distinct sd.sala_id from public.financeiro_sala_dias(p_de, p_ate, p_salas) sd
  ),
  mensal as (
    select m.sala_id, sum(m.valor) as v from public.financeiro_mensal_dias(p_de, p_ate, p_salas) m group by 1
  ),
  hora as (
    select r.sala_id, sum(r.horas * r.valor_hora) as v
    from public.financeiro_reservas(p_de, p_ate, p_salas) r
    where r.status = 'confirmada'
    group by 1
  )
  select s.id, s.nome, s.cor, s.categoria::text,
         round(coalesce(m.v, 0) + coalesce(h.v, 0), 2)
  from public.salas s
  left join mensal m on m.sala_id = s.id
  left join hora h on h.sala_id = s.id
  where s.id in (select a.sala_id from ativas a) or h.sala_id is not null
  order by 5 desc, s.nome;
end;
$$;

create function public.financeiro_evolucao(p_de date, p_ate date, p_salas uuid[] default null, p_granularidade text default 'semana')
returns table (periodo date, mensal numeric, hora numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  v_trunc text := case when p_granularidade = 'mes' then 'month' else 'week' end;
begin
  perform public.exigir_admin();
  return query
  with m as (
    select date_trunc(v_trunc, x.dia)::date as p, sum(x.valor) as v
    from public.financeiro_mensal_dias(p_de, p_ate, p_salas) x group by 1
  ),
  h as (
    select date_trunc(v_trunc, r.dia)::date as p, sum(r.horas * r.valor_hora) as v
    from public.financeiro_reservas(p_de, p_ate, p_salas) r
    where r.status = 'confirmada'
    group by 1
  )
  select coalesce(m.p, h.p), round(coalesce(m.v, 0), 2), round(coalesce(h.v, 0), 2)
  from m full join h on h.p = m.p
  order by 1;
end;
$$;

-- ranking_clientes ganha a coluna valor (por hora das reservas + parte do mensal das salas liberadas).
drop function public.ranking_clientes(date, date, uuid[], int);

create function public.ranking_clientes(p_de date, p_ate date, p_salas uuid[] default null, p_limite int default 10)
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
  mensal_sala as (
    select m.sala_id, sum(m.valor) as v
    from public.financeiro_mensal_dias(p_de, p_ate, p_salas) m
    group by 1
    having sum(m.valor) > 0
  ),
  parte as (
    select cs.cliente_id, sum(ms.v / (select count(*) from public.clientes_salas x where x.sala_id = cs.sala_id)) as v
    from public.clientes_salas cs
    join mensal_sala ms on ms.sala_id = cs.sala_id
    group by 1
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

revoke execute on function
  public.financeiro_mensal_dias(date, date, uuid[]),
  public.financeiro_kpis(date, date, uuid[]),
  public.financeiro_por_sala(date, date, uuid[]),
  public.financeiro_evolucao(date, date, uuid[], text),
  public.ranking_clientes(date, date, uuid[], int)
from public, anon;
grant execute on function
  public.financeiro_mensal_dias(date, date, uuid[]),
  public.financeiro_kpis(date, date, uuid[]),
  public.financeiro_por_sala(date, date, uuid[]),
  public.financeiro_evolucao(date, date, uuid[], text),
  public.ranking_clientes(date, date, uuid[], int)
to authenticated, service_role;
