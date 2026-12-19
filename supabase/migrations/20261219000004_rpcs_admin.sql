-- 0004 — RPCs administrativas. Mudanças que deixariam reservas futuras fora
-- das regras são bloqueadas com RESERVAS_FUTURAS_AFETADAS (DETAIL = JSON de ids).

create function public.exigir_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'SOMENTE_ADMIN' using errcode = 'P0001';
  end if;
end;
$$;

-- Períodos em que uma sala esteve inativa: [de, ate). ate null = ainda inativa.
create table public.salas_inatividade (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas (id) on delete cascade,
  de date not null,
  ate date,
  check (ate is null or ate >= de)
);
create index salas_inatividade_sala_idx on public.salas_inatividade (sala_id);
alter table public.salas_inatividade enable row level security;
create policy salas_inatividade_select on public.salas_inatividade for select to authenticated using (public.is_admin());

create function public.hoje_sp() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create function public.bloquear_se_afetadas(p_ids uuid[]) returns void
language plpgsql as $$
begin
  if coalesce(array_length(p_ids, 1), 0) > 0 then
    raise exception 'RESERVAS_FUTURAS_AFETADAS'
      using errcode = 'P0001', detail = to_jsonb(p_ids)::text;
  end if;
end;
$$;

-- Reservas confirmadas ainda não encerradas de uma sala.
create function public.reservas_afetadas_sala(p_sala uuid) returns setof public.reservas
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
    select * from public.reservas
    where sala_id = p_sala and status = 'confirmada' and fim > now()
    order by inicio;
end;
$$;

-- Valida o formato do JSON de horários.
create function public.validar_horarios(p_horarios jsonb) returns void
language plpgsql immutable as $$
declare
  k text;
  v jsonb;
begin
  if jsonb_typeof(p_horarios) <> 'object' then
    raise exception 'HORARIO_INVALIDO' using errcode = 'P0001';
  end if;
  for k, v in select * from jsonb_each(p_horarios) loop
    if k !~ '^[0-6]$' then
      raise exception 'HORARIO_INVALIDO' using errcode = 'P0001';
    end if;
    if jsonb_typeof(v) = 'null' then
      continue;
    end if;
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2
       or (v ->> 0) !~ '^\d{2}:\d{2}$' or (v ->> 1) !~ '^\d{2}:\d{2}$'
       or (v ->> 0)::time >= (v ->> 1)::time then
      raise exception 'HORARIO_INVALIDO' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

-- Reservas futuras que ficariam fora de um novo horário com vigência p_vigente_desde.
-- Só considera os dias governados pela nova versão (até a próxima versão já agendada).
create function public.reservas_afetadas_horario(p_vigente_desde date, p_horarios jsonb)
returns setof public.reservas
language plpgsql stable security definer set search_path = public as $$
declare
  v_ate date;
begin
  perform public.exigir_admin();
  select min(vigente_desde) into v_ate from public.horarios_funcionamento where vigente_desde > p_vigente_desde;
  return query
    with r as (
      select res.*,
             (res.inicio at time zone 'America/Sao_Paulo') as ini_l,
             (res.fim at time zone 'America/Sao_Paulo') as fim_l
      from public.reservas res
      where res.status = 'confirmada' and res.fim > now()
    )
    select r.id, r.sala_id, r.cliente_id, r.titulo, r.observacoes, r.inicio, r.fim, r.status,
           r.criado_por, r.cancelado_em, r.cancelado_por, r.created_at, r.updated_at
    from r
    where r.ini_l::date >= p_vigente_desde
      and (v_ate is null or r.ini_l::date < v_ate)
      and (
        jsonb_typeof(p_horarios -> extract(dow from r.ini_l)::int::text) is distinct from 'array'
        or r.ini_l::time < (p_horarios -> extract(dow from r.ini_l)::int::text ->> 0)::time
        or r.fim_l::time > (p_horarios -> extract(dow from r.ini_l)::int::text ->> 1)::time
      )
    order by r.inicio;
end;
$$;

create function public.reservas_afetadas_fechamento(p_data date) returns setof public.reservas
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return query
    select * from public.reservas
    where status = 'confirmada' and fim > now()
      and (inicio at time zone 'America/Sao_Paulo')::date = p_data
    order by inicio;
end;
$$;

create function public.desativar_sala(p_sala uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  perform public.bloquear_se_afetadas(array(select id from public.reservas_afetadas_sala(p_sala)));
  update public.salas set ativa = false, desativada_em = public.hoje_sp() where id = p_sala and ativa;
  if found then
    insert into public.salas_inatividade (sala_id, de) values (p_sala, public.hoje_sp());
  end if;
end;
$$;

create function public.reativar_sala(p_sala uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  update public.salas set ativa = true, desativada_em = null where id = p_sala and not ativa;
  update public.salas_inatividade set ate = public.hoje_sp() where sala_id = p_sala and ate is null;
end;
$$;

create function public.salvar_horario(p_vigente_desde date, p_horarios jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  if p_vigente_desde < public.hoje_sp() then
    raise exception 'VIGENCIA_NO_PASSADO' using errcode = 'P0001';
  end if;
  perform public.validar_horarios(p_horarios);
  perform public.bloquear_se_afetadas(array(select id from public.reservas_afetadas_horario(p_vigente_desde, p_horarios)));
  insert into public.horarios_funcionamento (vigente_desde, horarios, criado_por)
  values (p_vigente_desde, p_horarios, auth.uid())
  on conflict (vigente_desde) do update set horarios = excluded.horarios, criado_por = excluded.criado_por;
end;
$$;

create function public.criar_fechamento(p_data date, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  perform public.bloquear_se_afetadas(array(select id from public.reservas_afetadas_fechamento(p_data)));
  insert into public.fechamentos (data, motivo) values (p_data, coalesce(p_motivo, ''))
  on conflict (data) do update set motivo = excluded.motivo;
end;
$$;

revoke execute on function public.desativar_sala(uuid), public.reativar_sala(uuid),
  public.salvar_horario(date, jsonb), public.criar_fechamento(date, text),
  public.reservas_afetadas_sala(uuid), public.reservas_afetadas_horario(date, jsonb),
  public.reservas_afetadas_fechamento(date) from anon;
