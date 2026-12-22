-- 0020 — Repetir: diária, anual e personalizada; limite das séries passa a 12 meses.
-- * series ganha intervalo (N), unidade (dia|semana|mes) e dias_semana (0=dom..6=sáb).
-- * criar_serie ganha p_intervalo, p_unidade e p_dias_semana (com padrões: as chamadas
--   antigas continuam valendo). Comportamento das frequências antigas inalterado.
-- * Diária: só os dias com horário vigente aberto; dias fechados da semana não entram
--   nem em criadas nem em puladas, e não consomem serie_ordem.

alter table public.series
  add column intervalo int not null default 1,
  add column unidade text,
  add column dias_semana int[],
  add constraint series_intervalo check (intervalo between 1 and 52),
  add constraint series_unidade check (unidade is null or unidade in ('dia', 'semana', 'mes')),
  add constraint series_dias_semana check (dias_semana is null or dias_semana <@ array[0, 1, 2, 3, 4, 5, 6]);

alter table public.series drop constraint series_frequencia_check;
alter table public.series add constraint series_frequencia_check
  check (frequencia in ('diaria', 'semanal', 'quinzenal', 'mensal', 'anual', 'personalizada'));

alter table public.series drop constraint series_limite_6_meses;
alter table public.series add constraint series_limite_12_meses
  check (data_fim <= data_inicio + interval '12 months');

drop function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time);

create function public.criar_serie(
  p_sala uuid,
  p_cliente uuid,
  p_titulo text,
  p_observacoes text,
  p_frequencia text,
  p_data_inicio date,
  p_data_fim date,
  p_hora_inicio time,
  p_hora_fim time,
  p_intervalo int default 1,
  p_unidade text default null,
  p_dias_semana int[] default null
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_personalizada boolean := p_frequencia = 'personalizada';
  v_intervalo int := case when p_frequencia = 'personalizada' then coalesce(p_intervalo, 1) else 1 end;
  v_unidade text := case when p_frequencia = 'personalizada' then p_unidade end;
  v_dias int[];
  v_serie uuid;
  v_reserva uuid;
  v_ordem int := 0;
  v_k int := 0;
  v_i int;
  v_passo_meses int;
  v_passo_dias int;
  v_semana date;
  v_data date;
  v_mes date;
  v_dia int := extract(day from p_data_inicio)::int;
  v_datas date[] := '{}';
  v_motivos text[] := '{}';
  v_motivo text;
  v_criadas jsonb := '[]'::jsonb;
  v_puladas jsonb := '[]'::jsonb;
begin
  -- 0. Regra.
  if p_frequencia is null
     or p_frequencia not in ('diaria', 'semanal', 'quinzenal', 'mensal', 'anual', 'personalizada') then
    raise exception 'SERIE_REGRA_INVALIDA' using errcode = 'P0001';
  end if;
  if v_personalizada then
    if v_intervalo not between 1 and 52
       or v_unidade is null or v_unidade not in ('dia', 'semana', 'mes') then
      raise exception 'SERIE_REGRA_INVALIDA' using errcode = 'P0001';
    end if;
    if v_unidade = 'semana' then
      if p_dias_semana is null or cardinality(p_dias_semana) = 0
         or exists (select 1 from unnest(p_dias_semana) d where d is null or d not between 0 and 6) then
        raise exception 'SERIE_REGRA_INVALIDA' using errcode = 'P0001';
      end if;
      select array_agg(distinct d order by d) into v_dias from unnest(p_dias_semana) d;
    end if;
  end if;

  -- 1. A série. Sem permissão (RLS) → 42501 e nada fica gravado.
  insert into public.series (sala_id, cliente_id, titulo, observacoes, frequencia,
                             data_inicio, data_fim, hora_inicio, hora_fim, criado_por,
                             intervalo, unidade, dias_semana)
  values (p_sala, p_cliente, p_titulo, p_observacoes, p_frequencia,
          p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, auth.uid(),
          v_intervalo, v_unidade, v_dias)
  returning id into v_serie;

  -- 2. Ocorrências previstas, em ordem crescente (motivo preenchido = dia inexistente).
  if p_frequencia = 'diaria' then
    v_data := p_data_inicio;
    while v_data <= p_data_fim loop
      if (select f.abre from public.faixa_do_dia(v_data) f) is not null then
        v_datas := v_datas || v_data;
        v_motivos := v_motivos || null::text;
      end if;
      v_data := v_data + 1;
    end loop;

  elsif p_frequencia in ('mensal', 'anual') or v_unidade = 'mes' then
    v_passo_meses := case p_frequencia when 'mensal' then 1 when 'anual' then 12 else v_intervalo end;
    loop
      v_mes := (date_trunc('month', p_data_inicio) + make_interval(months => v_passo_meses * v_k))::date;
      exit when v_mes > p_data_fim;
      v_k := v_k + 1;
      if v_dia <= extract(day from (v_mes + interval '1 month' - interval '1 day'))::int then
        v_data := v_mes + (v_dia - 1);
        exit when v_data > p_data_fim;
        v_datas := v_datas || v_data;
        v_motivos := v_motivos || null::text;
      else
        v_datas := v_datas || v_mes; -- mês sem esse dia: registra o 1º dia do mês
        v_motivos := v_motivos || 'dia_inexistente'::text;
      end if;
    end loop;

  elsif v_unidade = 'semana' then
    -- Semanas ISO (segunda) a partir da semana de data_inicio; domingo é o último dia.
    v_semana := p_data_inicio - (extract(isodow from p_data_inicio)::int - 1);
    while v_semana <= p_data_fim loop
      foreach v_i in array (select array_agg((d + 6) % 7 order by (d + 6) % 7) from unnest(v_dias) d) loop
        v_data := v_semana + v_i;
        if v_data between p_data_inicio and p_data_fim then
          v_datas := v_datas || v_data;
          v_motivos := v_motivos || null::text;
        end if;
      end loop;
      v_semana := v_semana + 7 * v_intervalo;
    end loop;

  else
    v_passo_dias := case p_frequencia when 'semanal' then 7 when 'quinzenal' then 14 else v_intervalo end;
    v_data := p_data_inicio;
    while v_data <= p_data_fim loop
      v_datas := v_datas || v_data;
      v_motivos := v_motivos || null::text;
      v_data := v_data + v_passo_dias;
    end loop;
  end if;

  -- 3. Uma sessão por ocorrência prevista; serie_ordem = posição na lista.
  for v_i in 1 .. coalesce(array_length(v_datas, 1), 0) loop
    v_data := v_datas[v_i];
    v_motivo := v_motivos[v_i];
    v_ordem := v_i;

    if v_motivo is null then
      begin
        insert into public.reservas (sala_id, cliente_id, titulo, observacoes, inicio, fim,
                                     criado_por, serie_id, serie_ordem)
        values (p_sala, p_cliente, p_titulo, p_observacoes,
                (v_data + p_hora_inicio) at time zone 'America/Sao_Paulo',
                (v_data + p_hora_fim) at time zone 'America/Sao_Paulo',
                auth.uid(), v_serie, v_ordem)
        returning id into v_reserva;
      exception
        when exclusion_violation then
          v_motivo := 'ocupado';
        when raise_exception then
          v_motivo := case sqlerrm
            when 'DIA_FECHADO' then 'fechado'
            when 'FORA_DO_HORARIO' then 'fora_do_horario'
            when 'SALA_INATIVA' then 'sala_inativa'
            when 'PASSADO_SOMENTE_ADMIN' then 'passado'
          end;
          if v_motivo is null then
            raise;
          end if;
      end;
    end if;

    if v_motivo is null then
      v_criadas := v_criadas || jsonb_build_object('data', to_char(v_data, 'YYYY-MM-DD'), 'reserva_id', v_reserva);
    else
      v_puladas := v_puladas || jsonb_build_object('data', to_char(v_data, 'YYYY-MM-DD'), 'motivo', v_motivo);
    end if;
  end loop;

  -- 4. Nenhuma sessão: desfaz a série inteira.
  if jsonb_array_length(v_criadas) = 0 then
    raise exception 'SERIE_SEM_SESSOES' using errcode = 'P0001', detail = v_puladas::text;
  end if;

  return jsonb_build_object('serie_id', v_serie, 'criadas', v_criadas, 'puladas', v_puladas);
end;
$$;

revoke execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time, int, text, int[]) from public, anon;
grant execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time, int, text, int[]) to authenticated, service_role;
