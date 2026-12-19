-- 0003 — Row Level Security por perfil.

create function public.is_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo);
$$;

alter table public.profiles enable row level security;
alter table public.salas enable row level security;
alter table public.clientes enable row level security;
alter table public.reservas enable row level security;
alter table public.horarios_funcionamento enable row level security;
alter table public.fechamentos enable row level security;
alter table public.configuracoes enable row level security;
alter table public.reservas_historico enable row level security;

-- profiles: cada um vê o próprio; admin vê e altera todos.
create policy profiles_select on public.profiles for select to authenticated
  using ((id = auth.uid() and ativo) or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Tabelas de configuração: leitura para ativos, escrita só admin.
create policy salas_select on public.salas for select to authenticated using (public.is_ativo());
create policy salas_write on public.salas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy horarios_select on public.horarios_funcionamento for select to authenticated using (public.is_ativo());
create policy horarios_write on public.horarios_funcionamento for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy fechamentos_select on public.fechamentos for select to authenticated using (public.is_ativo());
create policy fechamentos_write on public.fechamentos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy configuracoes_select on public.configuracoes for select to authenticated using (public.is_ativo());
create policy configuracoes_write on public.configuracoes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- clientes: ativos leem e cadastram; só admin edita/exclui.
create policy clientes_select on public.clientes for select to authenticated using (public.is_ativo());
create policy clientes_insert on public.clientes for insert to authenticated with check (public.is_ativo());
create policy clientes_update on public.clientes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy clientes_delete on public.clientes for delete to authenticated using (public.is_admin());

-- reservas: ativos leem todas; criam em nome próprio; alteram as próprias (admin: todas).
-- Sem policy de delete: exclusão = cancelamento (status).
create policy reservas_select on public.reservas for select to authenticated using (public.is_ativo());
create policy reservas_insert on public.reservas for insert to authenticated
  with check (public.is_ativo() and criado_por = auth.uid());
create policy reservas_update on public.reservas for update to authenticated
  using (public.is_admin() or (public.is_ativo() and criado_por = auth.uid()))
  with check (public.is_admin() or (public.is_ativo() and criado_por = auth.uid()));

-- histórico: só admin lê; escrita apenas pelo trigger (security definer).
create policy historico_select on public.reservas_historico for select to authenticated using (public.is_admin());

-- Anônimos não acessam nada.
revoke all on all tables in schema public from anon;

-- Realtime da agenda.
alter publication supabase_realtime add table public.reservas;
