-- 0005 — Métricas de ocupação (somente admin).
-- Base: células sala × dia × hora com horas disponíveis e reservadas.
-- Disponível = faixa do horário vigente naquele dia, sem fechamentos,
-- apenas dias em que a sala existia (ativa_desde) e não estava inativa.
-- Ocupação é fração 0–1 com 4 casas.

create function public.ocupacao_celulas(p_de date, p_ate date, p_salas uuid[] default null)
returns table (sala_id uuid, dia date, hora int, disp numeric, res numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  with dias as (
    select d::date as dia, f.abre, f.fecha
    from generate_series(p_de, p_ate, interval '1 day') d
    cross join lateral public.faixa_do_dia(d::date) f
    where f.abre is not null
      and not exists (select 1 from public.fechamentos fe where fe.data = d::date)
  ),
  sala_dias as (
    select s.id as sala_id, dd.dia, dd.abre, dd.fecha
    from public.salas s
    join dias dd on dd.dia >= s.ativa_desde
    where (p_salas is null or s.id = any (p_salas))
      and not exists (
        select 1 from public.salas_inatividade i
        where i.sala_id = s.id and dd.dia >= i.de and (i.ate is null or dd.dia < i.ate)
      )
  ),
  cel as (
    select sd.sala_id, sd.dia, h as hora,
           greatest(sd.dia + sd.abre, sd.dia + make_time(h, 0, 0)) as c_ini,
           least(sd.dia + sd.fecha, sd.dia + make_time(h, 0, 0) + interval '1 hour') as c_fim
    from sala_dias sd
    cross join generate_series(0, 23) h
  )
  select c.sala_id, c.dia, c.hora,
         round((extract(epoch from (c.c_fim - c.c_ini)) / 3600)::numeric, 4) as disp,
         coalesce((
           select round(sum(extract(epoch from (
                    least(c.c_fim, r.fim at time zone 'America/Sao_Paulo')
                    - greatest(c.c_ini, r.inicio at time zone 'America/Sao_Paulo'))) / 3600)::numeric, 4)
           from public.reservas r
           where r.sala_id = c.sala_id
             and r.status = 'confirmada'
             and r.inicio at time zone 'America/Sao_Paulo' < c.c_fim
             and r.fim at time zone 'America/Sao_Paulo' > c.c_ini
         ), 0) as res
  from cel c
  where c.c_fim > c.c_ini;
end;
$$;

create function public.ocupacao_por_sala(p_de date, p_ate date, p_salas uuid[] default null)
returns table (sala_id uuid, nome text, cor text, horas_reservadas numeric, horas_disponiveis numeric, ocupacao numeric)
language sql stable security definer set search_path = public as $$
  select s.id, s.nome, s.cor, sum(c.res), sum(c.disp),
         round(case when sum(c.disp) > 0 then sum(c.res) / sum(c.disp) else 0 end, 4)
  from public.ocupacao_celulas(p_de, p_ate, p_salas) c
  join public.salas s on s.id = c.sala_id
  group by s.id, s.nome, s.cor
  having sum(c.disp) > 0
  order by 6 desc, s.nome;
$$;

create function public.ocupacao_heatmap(p_de date, p_ate date, p_salas uuid[] default null)
returns table (dow int, hora int, ocupacao numeric)
language sql stable security definer set search_path = public as $$
  select extract(dow from c.dia)::int, c.hora,
         round(sum(c.res) / sum(c.disp), 4)
  from public.ocupacao_celulas(p_de, p_ate, p_salas) c
  group by 1, 2
  order by 1, 2;
$$;

create function public.ocupacao_evolucao(p_de date, p_ate date, p_salas uuid[] default null, p_granularidade text default 'semana')
returns table (periodo date, ocupacao numeric)
language sql stable security definer set search_path = public as $$
  select date_trunc(case when p_granularidade = 'mes' then 'month' else 'week' end, c.dia)::date,
         round(sum(c.res) / sum(c.disp), 4)
  from public.ocupacao_celulas(p_de, p_ate, p_salas) c
  group by 1
  order by 1;
$$;

create function public.dashboard_kpis(p_de date, p_ate date, p_salas uuid[] default null)
returns table (
  ocupacao_geral numeric, sala_mais_usada text, pico_dow int, pico_hora int,
  taxa_cancelamento numeric, duracao_media_min numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  with base as (
    select * from public.ocupacao_celulas(p_de, p_ate, p_salas)
  ),
  geral as (
    select coalesce(round(sum(res) / nullif(sum(disp), 0), 4), 0) as v from base
  ),
  mais as (
    select s.nome from base b join public.salas s on s.id = b.sala_id
    group by s.id, s.nome having sum(b.res) > 0
    order by sum(b.res) desc, s.nome limit 1
  ),
  pico as (
    select extract(dow from dia)::int as dow, hora from base
    group by 1, 2 having sum(res) > 0
    order by sum(res) / sum(disp) desc, sum(res) desc, 1, 2 limit 1
  ),
  res as (
    select r.status, extract(epoch from (r.fim - r.inicio)) / 60 as minutos
    from public.reservas r
    where (r.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_salas is null or r.sala_id = any (p_salas))
  )
  select (select v from geral),
         (select nome from mais),
         (select dow from pico),
         (select hora from pico),
         coalesce((select round(count(*) filter (where status = 'cancelada')::numeric / nullif(count(*), 0), 4) from res), 0),
         (select round(avg(minutos)::numeric, 1) from res where status = 'confirmada');
end;
$$;

create function public.ranking_clientes(p_de date, p_ate date, p_salas uuid[] default null, p_limite int default 10)
returns table (cliente_id uuid, nome text, horas numeric, reservas int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
  select c.id, c.nome,
         round((sum(extract(epoch from (r.fim - r.inicio))) / 3600)::numeric, 2),
         count(*)::int
  from public.reservas r
  join public.clientes c on c.id = r.cliente_id
  where r.status = 'confirmada'
    and (r.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate
    and (p_salas is null or r.sala_id = any (p_salas))
  group by c.id, c.nome
  order by 3 desc, c.nome
  limit p_limite;
end;
$$;
