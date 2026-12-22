-- 0017 — Reservas recorrentes: criar_serie.
-- Roda com as permissões de quem chama (security invoker): RLS e gatilhos de reservas
-- (validar_reserva, conflito, financeiro, auditoria) valem para cada sessão.
-- Datas indisponíveis (ocupado, fechado, fora do horário, sala inativa, passado, dia
-- inexistente no mês) são puladas e devolvidas no resumo; qualquer outro erro aborta tudo.

create function public.criar_serie(
  p_sala uuid,
  p_cliente uuid,
  p_titulo text,
  p_observacoes text,
  p_frequencia text,
  p_data_inicio date,
  p_data_fim date,
  p_hora_inicio time,
  p_hora_fim time
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_serie uuid;
  v_reserva uuid;
  v_ordem int := 0;
  v_k int := 0;
  v_data date;
  v_mes date;
  v_dia int := extract(day from p_data_inicio)::int;
  v_motivo text;
  v_criadas jsonb := '[]'::jsonb;
  v_puladas jsonb := '[]'::jsonb;
begin
  -- 1. A série. Sem permissão (RLS) → 42501 e nada fica gravado.
  insert into public.series (sala_id, cliente_id, titulo, observacoes, frequencia,
                             data_inicio, data_fim, hora_inicio, hora_fim, criado_por)
  values (p_sala, p_cliente, p_titulo, p_observacoes, p_frequencia,
          p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, auth.uid())
  returning id into v_serie;

  -- 2. Uma sessão por ocorrência prevista.
  loop
    v_motivo := null;
    if p_frequencia = 'mensal' then
      v_mes := (date_trunc('month', p_data_inicio) + make_interval(months => v_k))::date;
      if v_dia <= extract(day from (v_mes + interval '1 month' - interval '1 day'))::int then
        v_data := v_mes + (v_dia - 1);
      else
        v_data := v_mes; -- mês sem esse dia: registra o 1º dia do mês
        v_motivo := 'dia_inexistente';
      end if;
    elsif p_frequencia = 'quinzenal' then
      v_data := p_data_inicio + 14 * v_k;
    else
      v_data := p_data_inicio + 7 * v_k;
    end if;

    exit when v_data > p_data_fim;
    v_k := v_k + 1;
    v_ordem := v_ordem + 1;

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

  -- 3. Nenhuma sessão: desfaz a série inteira.
  if jsonb_array_length(v_criadas) = 0 then
    raise exception 'SERIE_SEM_SESSOES' using errcode = 'P0001', detail = v_puladas::text;
  end if;

  return jsonb_build_object('serie_id', v_serie, 'criadas', v_criadas, 'puladas', v_puladas);
end;
$$;

-- anon/public já ficam sem EXECUTE pelos default privileges (0006); explícito por clareza.
revoke execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time) from public, anon;
grant execute on function public.criar_serie(uuid, uuid, text, text, text, date, date, time, time) to authenticated, service_role;
