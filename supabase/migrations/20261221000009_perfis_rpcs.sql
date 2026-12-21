-- 0009 — Pedido de acesso, aprovação e salas liberadas.

-- Pedido público. Executado só pelo servidor (service_role). Silencioso por
-- design: a página mostra sempre a mesma mensagem, então e-mails já
-- cadastrados, pedidos repetidos e excesso de pedidos do mesmo IP são ignorados.
create function public.registrar_solicitacao(p_nome text, p_email text, p_telefone text, p_ip_hash text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
begin
  if exists (select 1 from public.profiles where lower(email) = v_email) then
    return;
  end if;
  if p_ip_hash is not null and (
    select count(*) from public.solicitacoes_acesso
    where ip_hash = p_ip_hash and created_at > now() - interval '1 hour'
  ) >= 5 then
    return;
  end if;
  insert into public.solicitacoes_acesso (nome, email, telefone, ip_hash)
  values (trim(p_nome), v_email, trim(p_telefone), p_ip_hash)
  on conflict ((lower(email))) do nothing;
end;
$$;

revoke execute on function public.registrar_solicitacao(text, text, text, text) from public, anon, authenticated;
grant execute on function public.registrar_solicitacao(text, text, text, text) to service_role;

-- Aprovação: transforma o pedido em cliente ligado ao login recém-convidado.
create function public.aprovar_solicitacao(p_solicitacao uuid, p_profile uuid, p_salas uuid[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_sol public.solicitacoes_acesso;
  v_cliente uuid;
begin
  perform public.exigir_admin();
  if coalesce(array_length(p_salas, 1), 0) = 0 then
    raise exception 'SALAS_OBRIGATORIAS' using errcode = 'P0001';
  end if;
  select * into v_sol from public.solicitacoes_acesso where id = p_solicitacao for update;
  if not found then
    raise exception 'SOLICITACAO_NAO_ENCONTRADA' using errcode = 'P0001';
  end if;

  select id into v_cliente from public.clientes
  where profile_id is null and lower(email) = lower(v_sol.email)
  order by created_at limit 1;

  if v_cliente is null then
    insert into public.clientes (nome, email, telefone, profile_id)
    values (v_sol.nome, v_sol.email, v_sol.telefone, p_profile)
    returning id into v_cliente;
  else
    update public.clientes
    set profile_id = p_profile, telefone = coalesce(telefone, v_sol.telefone)
    where id = v_cliente;
  end if;

  update public.profiles set role = 'profissional', nome = v_sol.nome where id = p_profile;
  insert into public.clientes_salas (cliente_id, sala_id)
  select v_cliente, unnest(p_salas) on conflict do nothing;
  delete from public.solicitacoes_acesso where id = p_solicitacao;
  return v_cliente;
end;
$$;

create function public.definir_salas_cliente(p_cliente uuid, p_salas uuid[])
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  if coalesce(array_length(p_salas, 1), 0) = 0 then
    raise exception 'SALAS_OBRIGATORIAS' using errcode = 'P0001';
  end if;
  delete from public.clientes_salas where cliente_id = p_cliente and not (sala_id = any (p_salas));
  insert into public.clientes_salas (cliente_id, sala_id)
  select p_cliente, unnest(p_salas) on conflict do nothing;
end;
$$;

-- Reservas futuras do cliente que ficariam em salas retiradas dele.
create function public.reservas_futuras_fora(p_cliente uuid, p_salas uuid[])
returns int
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_admin();
  return (
    select count(*)::int from public.reservas
    where cliente_id = p_cliente
      and status = 'confirmada'
      and fim > now()
      and not (sala_id = any (coalesce(p_salas, '{}')))
  );
end;
$$;

revoke execute on function public.aprovar_solicitacao(uuid, uuid, uuid[]),
  public.definir_salas_cliente(uuid, uuid[]), public.reservas_futuras_fora(uuid, uuid[])
  from public, anon;
