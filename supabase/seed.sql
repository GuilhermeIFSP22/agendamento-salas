-- Dados FICTÍCIOS para desenvolvimento e testes.
-- NÃO rode em produção com usuários reais: cria logins de teste com senha fraca.
--   admin@teste.local        / senha123  (administrador)
--   secretaria@teste.local   / senha123  (secretária: vê as salas de Sublocatário)
--   profissional@teste.local / senha123  (profissional: Salas 5 e 6 liberadas)
-- Reservas de ~3 meses atrás até ~1 mês à frente, relativas à data de hoje,
-- mais uma série semanal (secretária) e uma quinzenal (profissional) que vão até ~6 semanas à frente.

select setseed(0.42);

-- Usuários de teste ---------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('nome', u.nome), now(), now(),
       '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'admin@teste.local', 'Administrador Teste'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'profissional@teste.local', 'Profissional Teste'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'secretaria@teste.local', 'Secretária Teste')
) as u(id, email, nome)
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email in ('admin@teste.local', 'profissional@teste.local', 'secretaria@teste.local')
on conflict (provider_id, provider) do nothing;

update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-000000000001';
update public.profiles set role = 'secretaria' where id = 'a0000000-0000-4000-8000-000000000003';

-- Salas ---------------------------------------------------------------------
-- Salas 5 e 6 são locadas por sublocatários (a secretária cuida delas) desde a criação.
insert into public.salas (nome, capacidade, descricao, cor, ativa_desde, categoria) values
  ('Sala 1', 8,  'Sala de reunião com TV e videoconferência', '#2563eb', current_date - 365, 'locatario'),
  ('Sala 2', 4,  'Sala pequena para atendimentos',           '#16a34a', current_date - 365, 'locatario'),
  ('Sala 3', 12, 'Sala ampla para treinamentos',              '#dc2626', current_date - 365, 'locatario'),
  ('Sala 4', 6,  'Sala com quadro branco',                    '#9333ea', current_date - 365, 'locatario'),
  ('Sala 5', 2,  'Cabine individual',                         '#ea580c', current_date - 365, 'sublocatario'),
  ('Sala 6', 20, 'Auditório',                                 '#0891b2', current_date - 365, 'sublocatario');

-- Clientes ------------------------------------------------------------------
insert into public.clientes (nome, email, telefone) values
  ('Alfa Consultoria',       'contato@alfa.exemplo',      '(11) 90000-0001'),
  ('Beta Advogados',         'contato@beta.exemplo',      '(11) 90000-0002'),
  ('Clínica Gama',           'contato@gama.exemplo',      '(11) 90000-0003'),
  ('Delta Tecnologia',       'contato@delta.exemplo',     '(11) 90000-0004'),
  ('Épsilon Contabilidade',  'contato@epsilon.exemplo',   '(11) 90000-0005'),
  ('Zeta Arquitetura',       'contato@zeta.exemplo',      '(11) 90000-0006'),
  ('Eta Psicologia',         'contato@eta.exemplo',       '(11) 90000-0007'),
  ('Teta Coworking',         'contato@teta.exemplo',      '(11) 90000-0008'),
  ('Iota Imóveis',           'contato@iota.exemplo',      '(11) 90000-0009'),
  ('Kappa Educação',         'contato@kappa.exemplo',     '(11) 90000-0010'),
  ('Lambda Marketing',       'contato@lambda.exemplo',    '(11) 90000-0011'),
  ('Mu Engenharia',          'contato@mu.exemplo',        '(11) 90000-0012');

-- Um feriado fictício ~3 semanas atrás (dia útil) ----------------------------
insert into public.fechamentos (data, motivo)
select d, 'Feriado (fictício)'
from generate_series(current_date - 25, current_date - 18, interval '1 day') d
where extract(isodow from d) between 1 and 5
order by d
limit 1;

-- Reservas ------------------------------------------------------------------
-- Blocos de 2 h começando em horas pares (8, 10, 12, 14, 16): sem sobreposição.
-- Probabilidade por sala + bônus em terça/quarta às 14h, penalidade às 8h.
with salas_peso as (
  select id, case nome
           when 'Sala 1' then 0.62 when 'Sala 3' then 0.58 when 'Sala 2' then 0.40
           when 'Sala 4' then 0.33 when 'Sala 5' then 0.24 else 0.18 end as peso
  from public.salas
),
dias as (
  select d::date as dia
  from generate_series(current_date - 90, current_date + 30, interval '1 day') d
  where extract(isodow from d) between 1 and 5
    and not exists (select 1 from public.fechamentos f where f.data = d::date)
),
slots as (
  select s.id as sala_id, dd.dia, h,
         s.peso
           + case when extract(isodow from dd.dia) in (2, 3) and h = 14 then 0.35 else 0 end
           - case when h = 8 then 0.15 else 0 end as p,
         random() as sorteio,
         random() as forma,
         random() as canc,
         random() as cli
  from salas_peso s
  cross join dias dd
  cross join unnest(array[8, 10, 12, 14, 16]) h
),
escolhidos as (
  select *,
         case when forma < 0.55 then 0 when forma < 0.8 then 0 else 1 end as offset_h,
         case when forma < 0.55 then 2 else 1 end as dur_h
  from slots
  where sorteio < p
),
clientes_num as (
  select id, row_number() over (order by nome) as n, count(*) over () as total from public.clientes
)
insert into public.reservas (sala_id, cliente_id, titulo, inicio, fim, status, criado_por)
select e.sala_id,
       (select c.id from clientes_num c where c.n = 1 + floor(e.cli * 1.25 * c.total)::int),
       (array['Reunião de equipe', 'Atendimento', 'Treinamento', 'Entrevista', 'Apresentação', 'Workshop'])
         [1 + floor(e.forma * 6)::int],
       (e.dia + make_time(e.h + e.offset_h, 0, 0)) at time zone 'America/Sao_Paulo',
       (e.dia + make_time(e.h + e.offset_h + e.dur_h, 0, 0)) at time zone 'America/Sao_Paulo',
       case when e.canc < 0.08 then 'cancelada' else 'confirmada' end,
       case when e.cli < 0.5 then 'a0000000-0000-4000-8000-000000000001'::uuid
            else 'a0000000-0000-4000-8000-000000000003'::uuid end
from escolhidos e;

-- Profissional de teste: cliente ligado ao login, com as salas de Sublocatário liberadas.
-- (Inserido depois das reservas para não mudar o sorteio de clientes acima.)
with c as (
  insert into public.clientes (nome, email, telefone, profile_id)
  values ('Profissional Teste', 'profissional@teste.local', '(11) 90000-0099', 'a0000000-0000-4000-8000-000000000002')
  returning id
)
insert into public.clientes_salas (cliente_id, sala_id)
select c.id, s.id from c cross join public.salas s where s.categoria = 'sublocatario';

-- Parte das reservas das salas de Sublocatário (terças e quintas) passa a ser do profissional de teste;
-- as demais aparecem para ele só como "Ocupado".
update public.reservas r
set cliente_id = (select id from public.clientes where profile_id = 'a0000000-0000-4000-8000-000000000002')
from public.salas s
where s.id = r.sala_id and s.categoria = 'sublocatario'
  and extract(isodow from r.inicio at time zone 'America/Sao_Paulo') in (2, 4);

-- Pedidos de acesso pendentes (fictícios).
insert into public.solicitacoes_acesso (nome, email, telefone, created_at) values
  ('Fernanda Lima', 'fernanda.lima@exemplo.com', '(11) 98888-0001', now() - interval '2 days'),
  ('Ricardo Souza', 'ricardo.souza@exemplo.com', '(11) 98888-0002', now() - interval '3 hours');

-- Valores (fictícios) -------------------------------------------------------
-- Locatário: aluguel mensal desde a criação das salas; Sala 1 com reajuste de 10% há 2 meses.
insert into public.salas_valores_mensais (sala_id, vigente_desde, valor, criado_por)
select s.id, current_date - 365, v.valor, 'a0000000-0000-4000-8000-000000000001'
from (values ('Sala 1', 3000.00), ('Sala 2', 1800.00), ('Sala 3', 4200.00), ('Sala 4', 2500.00)) v(nome, valor)
join public.salas s on s.nome = v.nome;
insert into public.salas_valores_mensais (sala_id, vigente_desde, valor, criado_por)
select id, (date_trunc('month', current_date) - interval '2 months')::date, 3300.00, 'a0000000-0000-4000-8000-000000000001'
from public.salas where nome = 'Sala 1';

-- Sublocatário: valor por hora atual.
insert into public.salas_valor_hora (sala_id, valor)
select s.id, v.valor
from (values ('Sala 5', 60.00), ('Sala 6', 150.00)) v(nome, valor)
join public.salas s on s.nome = v.nome;

-- As reservas acima foram criadas antes dos valores: grava o valor "do momento da locação".
-- Reservas com mais de 45 dias usam o valor antigo (10% menor); as demais, o atual.
update public.reservas_valores rv
set valor_hora = case when r.inicio < now() - interval '45 days' then round(vh.valor * 0.9, 2) else vh.valor end
from public.reservas r
join public.salas_valor_hora vh on vh.sala_id = r.sala_id
where rv.reserva_id = r.id;

-- Reservas recorrentes (fictícias) -------------------------------------------
-- O seed roda sem auth.uid(), então não usa criar_serie: grava a série e as sessões direto,
-- pulando as datas de fechamento ou ainda ocupadas. serie_ordem conta também as datas puladas.
-- Antes de cada sessão, as reservas sorteadas que batem com o horário da série são apagadas,
-- para que a única data pulada seja a do feriado.
--   * Semanal da secretária: Sala 6, 17h–18h, no dia da semana do feriado fictício,
--     12 ocorrências começando 2 semanas antes dele (a do feriado é pulada).
--   * Quinzenal do Profissional Teste (criada por ele): Sala 5, terças 9h–10h,
--     6 ocorrências a partir da primeira terça de ~3 semanas atrás.
do $$
declare
  v_cli_prof uuid := (select id from public.clientes where profile_id = 'a0000000-0000-4000-8000-000000000002');
  v_feriado date := (select min(data) from public.fechamentos);
  v_terca date := (current_date - 21) + ((9 - extract(isodow from current_date - 21)::int) % 7);
  v_serie public.series%rowtype;
  v_dia date;
  v_ordem int;
  v_ini timestamptz;
  v_fim timestamptz;
begin
  for v_serie in
    insert into public.series
      (sala_id, cliente_id, titulo, frequencia, data_inicio, data_fim, hora_inicio, hora_fim, criado_por)
    values
      ((select id from public.salas where nome = 'Sala 6'),
       (select id from public.clientes where nome = 'Eta Psicologia'),
       'Grupo terapêutico', 'semanal', v_feriado - 14, v_feriado + 7 * 9, '17:00', '18:00',
       'a0000000-0000-4000-8000-000000000003'),
      ((select id from public.salas where nome = 'Sala 5'),
       v_cli_prof, 'Atendimento quinzenal', 'quinzenal', v_terca, v_terca + 14 * 5, '09:00', '10:00',
       'a0000000-0000-4000-8000-000000000002')
    returning *
  loop
    v_ordem := 0;
    for v_dia in
      select d::date from generate_series(v_serie.data_inicio, v_serie.data_fim,
        case v_serie.frequencia when 'semanal' then interval '7 days' else interval '14 days' end) d
    loop
      v_ordem := v_ordem + 1;
      v_ini := (v_dia + v_serie.hora_inicio) at time zone 'America/Sao_Paulo';
      v_fim := (v_dia + v_serie.hora_fim) at time zone 'America/Sao_Paulo';

      -- Feriado: data pulada.
      continue when exists (select 1 from public.fechamentos where data = v_dia);

      -- Libera o horário (as reservas sorteadas acima não sabem da série); nenhuma tem pedido de cancelamento ainda.
      delete from public.reservas
      where sala_id = v_serie.sala_id and status = 'confirmada' and serie_id is null
        and tstzrange(inicio, fim, '[)') && tstzrange(v_ini, v_fim, '[)');

      -- Ocupado por outra sessão de série: data pulada.
      continue when exists (select 1 from public.reservas
        where sala_id = v_serie.sala_id and status = 'confirmada'
          and tstzrange(inicio, fim, '[)') && tstzrange(v_ini, v_fim, '[)'));

      insert into public.reservas (sala_id, cliente_id, titulo, inicio, fim, status, criado_por, serie_id, serie_ordem)
      values (v_serie.sala_id, v_serie.cliente_id, v_serie.titulo, v_ini, v_fim, 'confirmada',
              v_serie.criado_por, v_serie.id, v_ordem);
    end loop;
  end loop;
end $$;

-- Pedidos de cancelamento (fictícios) do Profissional Teste -------------------
-- Um recusado e um aceito em reservas passadas, e um pendente na próxima reserva dele.
do $$
declare
  v_cli uuid := (select id from public.clientes where profile_id = 'a0000000-0000-4000-8000-000000000002');
  v_rec public.reservas%rowtype;
  v_ace public.reservas%rowtype;
  v_pen public.reservas%rowtype;
begin
  select * into v_rec from public.reservas
  where cliente_id = v_cli and status = 'confirmada' and fim < now() order by inicio desc limit 1;
  select * into v_ace from public.reservas
  where cliente_id = v_cli and status = 'confirmada' and fim < now() and id <> v_rec.id order by inicio desc limit 1;
  select * into v_pen from public.reservas
  where cliente_id = v_cli and status = 'confirmada' and inicio > now() order by inicio limit 1;

  insert into public.cancelamentos_solicitados
    (reserva_id, cliente_id, solicitado_por, motivo, status, decidido_por, decidido_por_perfil, decidido_em,
     motivo_recusa, visto_pelo_solicitante, created_at)
  values
    (v_rec.id, v_cli, 'a0000000-0000-4000-8000-000000000002', 'Paciente pediu para remarcar.', 'recusado',
     'a0000000-0000-4000-8000-000000000003', 'secretaria', v_rec.inicio - interval '6 hours',
     'Aviso com pouca antecedência: o horário já estava reservado para você.', false, v_rec.inicio - interval '10 hours');

  update public.reservas set status = 'cancelada' where id = v_ace.id;
  update public.reservas set cancelado_por = 'a0000000-0000-4000-8000-000000000001',
                             cancelado_em = v_ace.inicio - interval '5 hours'
  where id = v_ace.id;
  insert into public.cancelamentos_solicitados
    (reserva_id, cliente_id, solicitado_por, motivo, status, decidido_por, decidido_por_perfil, decidido_em,
     visto_pelo_solicitante, created_at)
  values
    (v_ace.id, v_cli, 'a0000000-0000-4000-8000-000000000002', 'Imprevisto familiar.', 'aceito',
     'a0000000-0000-4000-8000-000000000001', 'admin', v_ace.inicio - interval '5 hours', true,
     v_ace.inicio - interval '9 hours');

  insert into public.cancelamentos_solicitados (reserva_id, cliente_id, solicitado_por, motivo, created_at)
  values (v_pen.id, v_cli, 'a0000000-0000-4000-8000-000000000002', 'Vou viajar a trabalho.', now() - interval '1 hour');
end $$;
