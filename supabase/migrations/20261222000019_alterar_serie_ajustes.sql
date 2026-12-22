-- 0019 — alterar_serie_a_partir (ajustes da revisão):
-- * NULL em sala/título/observações/cliente = manter o valor de CADA sessão
--   (antes, arrastar com "esta e as próximas" sobrescrevia observações/cliente/sala).
-- * Limpar observações/cliente só com p_limpar_observacoes / p_limpar_cliente.
-- * Deslocamentos com padrão 0; sessão que ficaria com horário inválido vira
--   falha 'horario_invalido' em vez de abortar a operação inteira.

drop function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval);

create function public.alterar_serie_a_partir(
  p_reserva uuid,
  p_sala uuid default null,
  p_titulo text default null,
  p_observacoes text default null,
  p_cliente uuid default null,
  p_desloc_inicio interval default interval '0',
  p_desloc_fim interval default interval '0',
  p_limpar_observacoes boolean default false,
  p_limpar_cliente boolean default false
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
        titulo = coalesce(p_titulo, titulo)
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

revoke execute on function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval, boolean, boolean) from public, anon;
grant execute on function public.alterar_serie_a_partir(uuid, uuid, text, text, uuid, interval, interval, boolean, boolean) to authenticated, service_role;
