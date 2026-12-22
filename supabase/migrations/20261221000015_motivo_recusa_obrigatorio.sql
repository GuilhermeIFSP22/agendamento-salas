-- 0015 — Recusar um pedido de cancelamento exige informar o motivo.

create or replace function public.decidir_cancelamento(p_pedido uuid, p_aceitar boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_p public.cancelamentos_solicitados%rowtype;
  v_r public.reservas%rowtype;
begin
  select * into v_p from public.cancelamentos_solicitados where id = p_pedido for update;
  if not found then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  select * into v_r from public.reservas where id = v_p.reserva_id for update;
  if not (public.is_admin() or (public.is_secretaria() and public.sala_sublocatario(v_r.sala_id))) then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_p.status <> 'pendente' or v_r.inicio <= now() or v_r.status <> 'confirmada' then
    raise exception 'PEDIDO_ENCERRADO' using errcode = 'P0001';
  end if;
  if p_aceitar then
    -- O trigger fechar_pedido_ao_cancelar marca o pedido como aceito por quem decidiu.
    update public.reservas set status = 'cancelada' where id = v_r.id;
  else
    if nullif(btrim(p_motivo), '') is null then
      raise exception 'MOTIVO_RECUSA_OBRIGATORIO' using errcode = 'P0001';
    end if;
    update public.cancelamentos_solicitados
    set status = 'recusado', decidido_por = auth.uid(), decidido_em = now(),
        decidido_por_perfil = (select role::text from public.profiles where id = auth.uid()),
        motivo_recusa = btrim(p_motivo)
    where id = p_pedido;
  end if;
end;
$$;
