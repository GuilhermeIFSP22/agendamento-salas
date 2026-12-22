-- 0021 — Nome do paciente (texto livre) nas reservas e séries.
-- O profissional digita quem vai atender; a reserva continua no nome dele (cliente).
-- Os blocos "Ocupado" (agenda_ocupado) não expõem esse campo.

alter table public.reservas
  add column paciente text check (paciente is null or char_length(paciente) <= 120);
alter table public.series
  add column paciente text check (paciente is null or char_length(paciente) <= 120);

drop function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time, int, text, int[]);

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
  p_dias_semana int[] default null,
  p_paciente text default null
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
                             intervalo, unidade, dias_semana, paciente)
  values (p_sala, p_cliente, p_titulo, p_observacoes, p_frequencia,
          p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, auth.uid(),
          v_intervalo, v_unidade, v_dias, nullif(btrim(p_paciente), ''))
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
                                     criado_por, serie_id, serie_ordem, paciente)
        values (p_sala, p_cliente, p_titulo, p_observacoes,
                (v_data + p_hora_inicio) at time zone 'America/Sao_Paulo',
                (v_data + p_hora_fim) at time zone 'America/Sao_Paulo',
                auth.uid(), v_serie, v_ordem, nullif(btrim(p_paciente), ''))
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

revoke execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time, int, text, int[], text) from public, anon;
grant execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time, int, text, int[], text) to authenticated, service_role;

drop function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval, boolean, boolean);

create function public.alterar_serie_a_partir(
  p_reserva uuid,
  p_sala uuid default null,
  p_titulo text default null,
  p_observacoes text default null,
  p_cliente uuid default null,
  p_desloc_inicio interval default interval '0',
  p_desloc_fim interval default interval '0',
  p_limpar_observacoes boolean default false,
  p_limpar_cliente boolean default false,
  p_paciente text default null,
  p_limpar_paciente boolean default false
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_base public.reservas%rowtype;
  v_di interval := coalesce(p_desloc_inicio, interval '0');
  v_df interval := coalesce(p_desloc_fim, interval '0');
  v_ids uuid[];
  v_id uuid;
  v_inicio timestamptz;
  v_n int;
  v_alteradas int := 0;
  v_falhas jsonb := '[]'::jsonb;
  v_motivo text;
begin
  select * into v_base from public.reservas where id = p_reserva;
  if not found then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_base.serie_id is null then
    raise exception 'NAO_E_SERIE' using errcode = 'P0001';
  end if;

  -- Para frente: da última para a primeira; senão, da primeira para a última.
  if v_di > interval '0' then
    select array_agg(id order by inicio desc) into v_ids from public.reservas
    where serie_id = v_base.serie_id and status = 'confirmada' and inicio >= v_base.inicio;
  else
    select array_agg(id order by inicio asc) into v_ids from public.reservas
    where serie_id = v_base.serie_id and status = 'confirmada' and inicio >= v_base.inicio;
  end if;

  foreach v_id in array coalesce(v_ids, '{}'::uuid[]) loop
    select inicio into v_inicio from public.reservas where id = v_id;
    v_motivo := null;
    begin
      update public.reservas
      set sala_id = coalesce(p_sala, sala_id),
          titulo = coalesce(p_titulo, titulo),
          observacoes = case when p_limpar_observacoes then null else coalesce(p_observacoes, observacoes) end,
          cliente_id = case when p_limpar_cliente then null else coalesce(p_cliente, cliente_id) end,
          paciente = case when p_limpar_paciente then null else coalesce(nullif(btrim(p_paciente), ''), paciente) end,
          inicio = inicio + v_di,
          fim = fim + v_df
      where id = v_id;
      get diagnostics v_n = row_count;
      v_alteradas := v_alteradas + v_n;
    exception
      when exclusion_violation then
        v_motivo := 'ocupado';
      when check_violation then
        v_motivo := 'horario_invalido';
      when raise_exception then
        v_motivo := case sqlerrm
          when 'DIA_FECHADO' then 'fechado'
          when 'FORA_DO_HORARIO' then 'fora_do_horario'
          when 'SALA_INATIVA' then 'sala_inativa'
          when 'PASSADO_SOMENTE_ADMIN' then 'passado'
          when 'CANCELAMENTO_PENDENTE' then 'pedido_pendente'
        end;
        if v_motivo is null then
          raise;
        end if;
    end;
    if v_motivo is not null then
      v_falhas := v_falhas || jsonb_build_object(
        'data', to_char(v_inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'), 'motivo', v_motivo);
    end if;
  end loop;

  -- A série guarda a regra atual; o horário só muda se continuar válido.
  if v_alteradas > 0 then
    update public.series
    set sala_id = coalesce(p_sala, sala_id),
        titulo = coalesce(p_titulo, titulo),
        paciente = case when p_limpar_paciente then null else coalesce(nullif(btrim(p_paciente), ''), paciente) end
    where id = v_base.serie_id;
    update public.series
    set hora_inicio = hora_inicio + v_di,
        hora_fim = hora_fim + v_df
    where id = v_base.serie_id and hora_inicio + v_di < hora_fim + v_df;
  end if;

  select coalesce(jsonb_agg(f order by f ->> 'data'), '[]'::jsonb) into v_falhas
  from jsonb_array_elements(v_falhas) f;

  return jsonb_build_object('alteradas', v_alteradas, 'falhas', v_falhas);
end;
$$;

revoke execute on function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval, boolean, boolean, text, boolean) from public, anon;
grant execute on function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval, boolean, boolean, text, boolean) to authenticated, service_role;
