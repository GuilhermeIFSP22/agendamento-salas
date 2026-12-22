-- 0018 — Séries: cancelar e alterar "esta e as próximas".
-- Funções security invoker: cada sessão é um UPDATE comum sob RLS e gatilhos
-- (validar_reserva, conflito, regra das 24h, financeiro, auditoria).
-- Cada sessão roda numa subtransação: os erros esperados viram itens de "falhas"
-- e as demais seguem; qualquer outro erro aborta a operação inteira.

create function public.cancelar_serie_a_partir(p_reserva uuid, p_motivo text default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_base public.reservas%rowtype;
  v_alvo record;
  v_n int;
  v_canceladas int := 0;
  v_pedidos int := 0;
  v_falhas jsonb := '[]'::jsonb;
  v_data text;
begin
  select * into v_base from public.reservas where id = p_reserva;
  if not found then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_base.serie_id is null then
    raise exception 'NAO_E_SERIE' using errcode = 'P0001';
  end if;

  for v_alvo in
    select id, inicio from public.reservas
    where serie_id = v_base.serie_id and status = 'confirmada' and inicio >= v_base.inicio
    order by inicio
  loop
    v_data := to_char(v_alvo.inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD');
    begin
      update public.reservas set status = 'cancelada' where id = v_alvo.id;
      get diagnostics v_n = row_count;
      v_canceladas := v_canceladas + v_n;
    exception when raise_exception then
      if sqlerrm = 'CANCELAMENTO_REQUER_ACEITE' then
        -- Profissional com menos de 24h: vira pedido de cancelamento.
        begin
          perform public.solicitar_cancelamento(v_alvo.id, p_motivo);
          v_pedidos := v_pedidos + 1;
        exception when raise_exception then
          if sqlerrm = 'PEDIDO_JA_EXISTE' then
            v_falhas := v_falhas || jsonb_build_object('data', v_data, 'motivo', 'pedido_pendente');
          elsif sqlerrm = 'RESERVA_ENCERRADA' then
            -- Sessão já em andamento: não há mais o que pedir.
            v_falhas := v_falhas || jsonb_build_object('data', v_data, 'motivo', 'passado');
          else
            raise;
          end if;
        end;
      elsif sqlerrm = 'PASSADO_SOMENTE_ADMIN' then
        v_falhas := v_falhas || jsonb_build_object('data', v_data, 'motivo', 'passado');
      else
        raise;
      end if;
    end;
  end loop;

  return jsonb_build_object('canceladas', v_canceladas, 'pedidos_criados', v_pedidos, 'falhas', v_falhas);
end;
$$;

create function public.alterar_serie_a_partir(
  p_reserva uuid,
  p_sala uuid,
  p_titulo text,
  p_observacoes text,
  p_cliente uuid,
  p_desloc_inicio interval,
  p_desloc_fim interval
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
  -- Assim a série não esbarra nas próprias sessões que ainda não andaram.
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
          observacoes = p_observacoes,
          cliente_id = p_cliente,
          inicio = inicio + v_di,
          fim = fim + v_df
      where id = v_id;
      get diagnostics v_n = row_count;
      v_alteradas := v_alteradas + v_n;
    exception
      when exclusion_violation then
        v_motivo := 'ocupado';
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

  -- A série guarda a regra atual (sala, horário e título).
  if v_alteradas > 0 then
    update public.series
    set sala_id = coalesce(p_sala, sala_id),
        titulo = coalesce(p_titulo, titulo),
        hora_inicio = hora_inicio + v_di,
        hora_fim = hora_fim + v_df
    where id = v_base.serie_id;
  end if;

  select coalesce(jsonb_agg(f order by f ->> 'data'), '[]'::jsonb) into v_falhas
  from jsonb_array_elements(v_falhas) f;

  return jsonb_build_object('alteradas', v_alteradas, 'falhas', v_falhas);
end;
$$;

revoke execute on function public.cancelar_serie_a_partir(uuid, text),
  public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval) from public, anon;
grant execute on function public.cancelar_serie_a_partir(uuid, text),
  public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval) to authenticated, service_role;
