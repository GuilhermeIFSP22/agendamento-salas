-- 0010 — Ajustes da revisão.

-- "Reserva do profissional" = reserva em nome do cliente dele. Quem criou não basta:
-- se a secretária ou o admin passar a reserva para outro cliente, ela deixa de ser
-- dele (some da leitura e vira "Ocupado"), em linha com a regra de escrita.
create or replace function public.eh_minha_reserva(p_criado_por uuid, p_cliente uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_cliente is not null and p_cliente = public.meu_cliente_id();
$$;

-- Aprovação idempotente: se o mesmo pedido for aprovado duas vezes para o mesmo login
-- (duas abas/dois admins), a segunda devolve o cliente já criado em vez de falhar —
-- assim a compensação da action não apaga o login recém-aprovado.
create or replace function public.aprovar_solicitacao(p_solicitacao uuid, p_profile uuid, p_salas uuid[])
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
    select id into v_cliente from public.clientes where profile_id = p_profile;
    if v_cliente is not null then
      return v_cliente;
    end if;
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
