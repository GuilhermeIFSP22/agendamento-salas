-- 0016 — Reservas recorrentes: séries e vínculo das sessões.

create table public.series (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas (id),
  cliente_id uuid references public.clientes (id) on delete set null,
  titulo text not null check (char_length(titulo) between 1 and 120),
  observacoes text,
  frequencia text not null check (frequencia in ('semanal', 'quinzenal', 'mensal')),
  data_inicio date not null,
  data_fim date not null,
  hora_inicio time not null,
  hora_fim time not null,
  criado_por uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint series_horario check (hora_fim > hora_inicio),
  constraint series_periodo check (data_fim >= data_inicio),
  constraint series_limite_6_meses check (data_fim <= data_inicio + interval '6 months')
);

alter table public.reservas
  add column serie_id uuid references public.series (id) on delete set null,
  add column serie_ordem int check (serie_ordem is null or serie_ordem > 0);

create index reservas_serie_idx on public.reservas (serie_id);

alter table public.series enable row level security;

-- Vê a série quem a criou, o admin, ou quem enxerga alguma sessão dela (RLS de reservas).
create policy series_select on public.series for select to authenticated using (
  public.is_admin()
  or criado_por = auth.uid()
  or exists (select 1 from public.reservas r where r.serie_id = series.id)
);

-- Mesmas condições de reservas_insert / reservas_update.
create policy series_insert on public.series for insert to authenticated with check (
  criado_por = auth.uid() and (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and cliente_id = public.meu_cliente_id())
  )
);

create policy series_update on public.series for update to authenticated
  using (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and public.eh_minha_reserva(criado_por, cliente_id))
  )
  with check (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and cliente_id = public.meu_cliente_id())
  );

grant select, insert, update on public.series to authenticated;
grant all on public.series to service_role;

-- reservas ganhou colunas: a função que devolve setof reservas passa a usar res.*
-- (antes listava as colunas uma a uma e quebraria com qualquer coluna nova).
create or replace function public.reservas_afetadas_horario(p_vigente_desde date, p_horarios jsonb)
returns setof public.reservas
language plpgsql stable security definer set search_path = public as $$
declare
  v_ate date;
begin
  perform public.exigir_admin();
  select min(vigente_desde) into v_ate from public.horarios_funcionamento where vigente_desde > p_vigente_desde;
  return query
    select res.*
    from public.reservas res
    cross join lateral (
      select (res.inicio at time zone 'America/Sao_Paulo') as ini_l,
             (res.fim at time zone 'America/Sao_Paulo') as fim_l
    ) l
    where res.status = 'confirmada' and res.fim > now()
      and l.ini_l::date >= p_vigente_desde
      and (v_ate is null or l.ini_l::date < v_ate)
      and (
        jsonb_typeof(p_horarios -> extract(dow from l.ini_l)::int::text) is distinct from 'array'
        or l.ini_l::time < (p_horarios -> extract(dow from l.ini_l)::int::text ->> 0)::time
        or l.fim_l::time > (p_horarios -> extract(dow from l.ini_l)::int::text ->> 1)::time
      )
    order by res.inicio;
end;
$$;
