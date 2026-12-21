-- 0014 — Cancelamento com menos de 24h: pedido com aceite da secretária ou do admin.
-- O profissional não cancela direto quando faltam menos de 24h; ele pede. Quem decide:
-- admin (qualquer sala) ou secretária (salas Sublocatário). A primeira decisão vale.
-- "Expirado" (pendente com a reserva já iniciada) é calculado na leitura.

create table public.cancelamentos_solicitados (
  id uuid primary key default gen_random_uuid(),
  reserva_id uuid not null references public.reservas (id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  solicitado_por uuid not null references public.profiles (id),
  motivo text check (motivo is null or char_length(motivo) <= 500),
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado', 'desistido')),
  decidido_por uuid references public.profiles (id),
  -- Perfil de quem decidiu (o profissional não lê os perfis da equipe).
  decidido_por_perfil text,
  decidido_em timestamptz,
  motivo_recusa text check (motivo_recusa is null or char_length(motivo_recusa) <= 500),
  visto_pelo_solicitante boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index cancelamentos_um_pendente on public.cancelamentos_solicitados (reserva_id) where status = 'pendente';
create index cancelamentos_cliente_idx on public.cancelamentos_solicitados (cliente_id);

alter table public.cancelamentos_solicitados enable row level security;
create policy cancelamentos_select on public.cancelamentos_solicitados for select to authenticated using (
  public.is_admin()
  or (public.is_secretaria() and exists (
        select 1 from public.reservas r where r.id = reserva_id and public.sala_sublocatario(r.sala_id)))
  or (public.is_profissional() and cliente_id = public.meu_cliente_id())
);
revoke insert, update, delete on public.cancelamentos_solicitados from authenticated;
revoke all on public.cancelamentos_solicitados from anon;

alter publication supabase_realtime add table public.cancelamentos_solicitados;

-- Regras na própria reserva --------------------------------------------------
create function public.regra_cancelamento_reserva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_profissional() then
    return new;
  end if;
  -- Com menos de 24h (ou já iniciada), o profissional não cancela direto.
  -- (Reserva já encerrada segue a regra de passado de validar_reserva.)
  if new.status = 'cancelada' and old.status = 'confirmada' and old.fim >= now()
     and old.inicio < now() + interval '24 hours' then
    raise exception 'CANCELAMENTO_REQUER_ACEITE' using errcode = 'P0001';
  end if;
  -- Com pedido pendente, o profissional não remarca (precisa desistir antes).
  if (new.inicio is distinct from old.inicio or new.fim is distinct from old.fim or new.sala_id is distinct from old.sala_id)
     and exists (select 1 from public.cancelamentos_solicitados where reserva_id = old.id and status = 'pendente') then
    raise exception 'CANCELAMENTO_PENDENTE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger reservas_regra_cancelamento
  before update on public.reservas
  for each row execute function public.regra_cancelamento_reserva();

-- Reserva cancelada (pelo aceite ou direto por admin/secretária): o pedido pendente vira aceito.
create function public.fechar_pedido_ao_cancelar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update public.cancelamentos_solicitados
    set status = 'aceito', decidido_por = auth.uid(), decidido_em = now(),
        decidido_por_perfil = (select role::text from public.profiles where id = auth.uid())
    where reserva_id = new.id and status = 'pendente';
  end if;
  return null;
end;
$$;

create trigger reservas_fechar_pedido
  after update of status on public.reservas
  for each row execute function public.fechar_pedido_ao_cancelar();

-- RPCs ------------------------------------------------------------------------
create function public.solicitar_cancelamento(p_reserva uuid, p_motivo text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_r public.reservas%rowtype;
  v_id uuid;
begin
  select * into v_r from public.reservas where id = p_reserva for update;
  if not found or not public.is_profissional() or v_r.cliente_id is distinct from public.meu_cliente_id() then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_r.status <> 'confirmada' or v_r.inicio <= now() then
    raise exception 'RESERVA_ENCERRADA' using errcode = 'P0001';
  end if;
  if v_r.inicio >= now() + interval '24 hours' then
    raise exception 'CANCELAMENTO_DIRETO' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cancelamentos_solicitados where reserva_id = p_reserva and status = 'pendente') then
    raise exception 'PEDIDO_JA_EXISTE' using errcode = 'P0001';
  end if;
  insert into public.cancelamentos_solicitados (reserva_id, cliente_id, solicitado_por, motivo)
  values (p_reserva, v_r.cliente_id, auth.uid(), nullif(btrim(p_motivo), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.decidir_cancelamento(p_pedido uuid, p_aceitar boolean, p_motivo text default null) returns void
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
    update public.cancelamentos_solicitados
    set status = 'recusado', decidido_por = auth.uid(), decidido_em = now(),
        decidido_por_perfil = (select role::text from public.profiles where id = auth.uid()),
        motivo_recusa = nullif(btrim(p_motivo), '')
    where id = p_pedido;
  end if;
end;
$$;

create function public.desistir_cancelamento(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_p public.cancelamentos_solicitados%rowtype;
begin
  select * into v_p from public.cancelamentos_solicitados where id = p_pedido for update;
  if not found or not public.is_profissional() or v_p.cliente_id is distinct from public.meu_cliente_id() then
    raise exception 'SEM_PERMISSAO' using errcode = '42501';
  end if;
  if v_p.status <> 'pendente' then
    raise exception 'PEDIDO_ENCERRADO' using errcode = 'P0001';
  end if;
  update public.cancelamentos_solicitados
  set status = 'desistido', decidido_por = auth.uid(), decidido_em = now(), decidido_por_perfil = 'profissional',
      visto_pelo_solicitante = true
  where id = p_pedido;
end;
$$;

-- O profissional abriu a aba: decididos e expirados deixam de contar no sino.
create function public.marcar_cancelamentos_vistos() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.cancelamentos_solicitados p
  set visto_pelo_solicitante = true
  from public.reservas r
  where r.id = p.reserva_id
    and p.cliente_id = public.meu_cliente_id()
    and not p.visto_pelo_solicitante
    and (p.status <> 'pendente' or r.inicio <= now());
end;
$$;

revoke execute on function public.regra_cancelamento_reserva(), public.fechar_pedido_ao_cancelar()
  from public, anon, authenticated;
revoke execute on function public.solicitar_cancelamento(uuid, text), public.decidir_cancelamento(uuid, boolean, text),
  public.desistir_cancelamento(uuid), public.marcar_cancelamentos_vistos() from public, anon;
grant execute on function public.solicitar_cancelamento(uuid, text), public.decidir_cancelamento(uuid, boolean, text),
  public.desistir_cancelamento(uuid), public.marcar_cancelamentos_vistos() to authenticated;
