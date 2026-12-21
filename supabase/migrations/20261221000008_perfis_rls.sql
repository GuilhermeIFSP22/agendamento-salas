-- 0008 — RLS por perfil e blocos "Ocupado".
-- Admin: tudo. Secretária: salas Sublocatário. Profissional: salas liberadas
-- para ele e só as próprias reservas; as dos outros aparecem via agenda_ocupado.

-- salas
drop policy salas_select on public.salas;
create policy salas_select on public.salas for select to authenticated using (public.pode_ver_sala(id));

-- reservas
drop policy reservas_select on public.reservas;
drop policy reservas_insert on public.reservas;
drop policy reservas_update on public.reservas;

create policy reservas_select on public.reservas for select to authenticated using (
  public.is_admin()
  or (public.is_secretaria() and public.sala_sublocatario(sala_id))
  or (public.is_profissional() and public.pode_ver_sala(sala_id) and public.eh_minha_reserva(criado_por, cliente_id))
);

create policy reservas_insert on public.reservas for insert to authenticated with check (
  criado_por = auth.uid() and (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and cliente_id = public.meu_cliente_id())
  )
);

create policy reservas_update on public.reservas for update to authenticated
  using (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and public.eh_minha_reserva(criado_por, cliente_id))
  )
  with check (
    public.is_admin()
    or (public.is_secretaria() and public.sala_sublocatario(sala_id))
    or (public.is_profissional() and public.pode_ver_sala(sala_id) and cliente_id = public.meu_cliente_id())
  );

-- clientes
drop policy clientes_select on public.clientes;
drop policy clientes_insert on public.clientes;
create policy clientes_select on public.clientes for select to authenticated using (
  public.is_admin() or public.is_secretaria() or (public.is_ativo() and profile_id = auth.uid())
);
create policy clientes_insert on public.clientes for insert to authenticated with check (
  public.is_admin() or public.is_secretaria()
);

-- liberações e pedidos: só admin
create policy clientes_salas_admin on public.clientes_salas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy solicitacoes_admin on public.solicitacoes_acesso for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Reservas de outras pessoas nas salas que o usuário vê, sem nenhum detalhe.
create function public.agenda_ocupado(p_de timestamptz, p_ate timestamptz)
returns table (sala_id uuid, inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = public as $$
  select r.sala_id, r.inicio, r.fim
  from public.reservas r
  where public.is_ativo()
    and r.status = 'confirmada'
    and r.inicio < p_ate and r.fim > p_de
    and public.pode_ver_sala(r.sala_id)
    and not public.eh_minha_reserva(r.criado_por, r.cliente_id)
  order by r.inicio;
$$;

revoke execute on function public.agenda_ocupado(timestamptz, timestamptz) from public, anon;
