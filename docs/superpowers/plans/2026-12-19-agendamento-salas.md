# Agendamento de Salas Comerciais — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Site Next.js + Supabase hospedado na Vercel com agenda interativa de salas (criar/mover/redimensionar/editar/cancelar), dois perfis (admin/básico) e dashboards de ocupação só para admin.

**Architecture:** Regras de negócio críticas (anti-conflito, horário de funcionamento versionado, fechamentos, passado só-admin, auditoria, RLS, métricas) vivem no Postgres via migrations e são testadas com pgTAP. O Next.js (App Router) usa `@supabase/ssr`; mutações passam por Server Actions validadas com Zod; ações de admin que exigem service role (convite de usuário) rodam só no servidor. A UI consome RPCs para métricas e Supabase Realtime para a agenda.

**Tech Stack:** Next.js 15 (App Router, TypeScript), Tailwind CSS, shadcn/ui, `@supabase/supabase-js` + `@supabase/ssr`, react-big-calendar (+ addon dragAndDrop), date-fns (locale pt-BR) + `date-fns-tz`, Recharts, Zod, Vitest + Testing Library, Supabase CLI (local com Docker) + pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-19-agendamento-salas-design.md`

## Global Constraints

- Interface em português do Brasil; fuso **`America/Sao_Paulo`** em todo cálculo de data/hora (DB e front).
- Perfis: `role` ∈ `admin` | `basic`. Apenas `admin` vê `/dashboard` e `/admin`.
- Permissões aplicadas **no banco via RLS**; a UI nunca é a única barreira.
- Reservas: `status` ∈ `confirmada` | `cancelada`; "excluir" = cancelar (soft delete).
- Intervalos de reserva são `[inicio, fim)` — reservas encostadas são permitidas.
- "Passado" = `fim < now()`. Só admin cria/altera/cancela reservas no passado.
- Granularidade padrão de agendamento: **30 minutos**.
- Horário inicial seed: seg–sex `08:00–18:00`, sáb/dom fechado.
- Sem autocadastro público: usuários entram por convite de admin.
- Migrations SQL versionadas em `supabase/migrations`.
- Pré-requisitos locais: Node 20+, Docker Desktop, Supabase CLI (`npx supabase`).

**Códigos de erro do banco** (usados por triggers/RPCs e mapeados no front — Task 9):

| Código (mensagem da exception) | Significado |
|---|---|
| SQLSTATE `23P01` (exclusion) | `CONFLITO` — sobreposição na mesma sala |
| `FORA_DO_HORARIO` | fora do horário vigente ou desalinhado da granularidade |
| `DIA_FECHADO` | data em `fechamentos` |
| `SALA_INATIVA` | sala inativa |
| `PASSADO_SOMENTE_ADMIN` | básico tentando mexer no passado |
| `RESERVAS_FUTURAS_AFETADAS` | mudança admin bloqueada; `DETAIL` traz JSON de ids |

Triggers/RPCs levantam com `RAISE EXCEPTION '<CODIGO>' USING ERRCODE = 'P0001'`.

## Review Focus

1. **Fuso horário:** reserva criada às 08:00 de São Paulo chega como `11:00Z`; a validação de horário deve aceitar, e uma às 07:30 SP deve recusar — mesmo com o navegador em outro fuso. (Teste na Task 3 e Task 10.)
2. **Reserva em andamento:** usuário básico pode editar/cancelar a própria reserva que já começou mas não terminou (`inicio < now < fim`); não pode a que já terminou. (Teste na Task 3.)
3. **Arrasto concorrente:** dois usuários movendo para o mesmo horário — o segundo recebe `CONFLITO`, a UI reverte o bloco e mostra aviso. (Teste na Task 9: mapeamento de erro; Task 10: reversão otimista.)
4. **Reserva atravessando fechamento ou meia-noite:** 17:00–19:00 ou 23:00–01:00 deve ser recusada com `FORA_DO_HORARIO`. (Teste na Task 3.)
5. **Usuário desativado com sessão aberta:** `profiles.ativo = false` deve perder acesso a escrita e leitura imediatamente via RLS. (Teste na Task 4.)

---

## File Structure

```
supabase/
  config.toml
  migrations/
    0001_core_schema.sql          # profiles, salas, clientes, reservas, constraints, trigger de profile
    0002_regras_negocio.sql       # horarios_funcionamento, fechamentos, configuracoes, validação, auditoria
    0003_rls.sql                  # is_admin(), is_ativo(), policies
    0004_rpcs_admin.sql           # desativar_sala, salvar_horario, criar_fechamento (+ previews)
    0005_metricas.sql             # funções de ocupação para dashboards
  seed.sql                        # dados fictícios
  tests/
    01_core.test.sql
    02_regras.test.sql
    03_rls.test.sql
    04_rpcs_admin.test.sql
    05_metricas.test.sql
src/
  lib/supabase/{server.ts,client.ts,middleware.ts,admin.ts}
  lib/auth/{access.ts,session.ts}
  lib/reservas/{schema.ts,errors.ts,permissions.ts,calendar.ts}
  lib/dashboard/periodos.ts
  lib/types/database.ts           # gerado: supabase gen types
  middleware.ts
  app/
    (auth)/login/page.tsx, (auth)/recuperar-senha/page.tsx, auth/callback/route.ts, (auth)/nova-senha/page.tsx
    (app)/layout.tsx              # shell + nav por perfil
    (app)/agenda/{page.tsx,actions.ts}
    (app)/dashboard/page.tsx
    (app)/admin/{salas,clientes,horarios,usuarios}/{page.tsx,actions.ts}
  components/agenda/{Agenda.tsx,ReservaModal.tsx,ReservaPainel.tsx,ClienteCombobox.tsx,HistoricoReserva.tsx}
  components/dashboard/{Filtros.tsx,KpiCards.tsx,OcupacaoPorSala.tsx,Heatmap.tsx,Evolucao.tsx,Rankings.tsx}
  components/admin/ReservasAfetadasDialog.tsx
tests/ (Vitest, espelha src/lib)
README.md
```

---

### Task 1: Scaffold do projeto

**Files:**
- Create: projeto Next.js na raiz, `vitest.config.ts`, `tests/smoke.test.ts`, `.env.example`, `.gitignore`, `supabase/config.toml`

**Interfaces:**
- Produces: scripts npm `dev`, `build`, `test` (vitest run), `db:reset` (`supabase db reset`), `db:test` (`supabase test db`), `db:types` (`supabase gen types typescript --local > src/lib/types/database.ts`).

- [ ] **Step 1:** `git init`; `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*"`; `npx shadcn@latest init`; instalar `@supabase/supabase-js @supabase/ssr react-big-calendar date-fns date-fns-tz recharts zod` e dev `vitest @vitejs/plugin-react jsdom @testing-library/react @types/react-big-calendar`.
- [ ] **Step 2:** `npx supabase init`; habilitar pgTAP (já incluso no CLI). `.env.example` com `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`.
- [ ] **Step 3:** Escrever `tests/smoke.test.ts` com `expect(1 + 1).toBe(2)` e rodar `npm test` → PASS.
- [ ] **Step 4:** `npx supabase start` sobe sem erro; `npm run build` → sucesso.
- [ ] **Step 5:** Commit `chore: scaffold Next.js + Supabase + Vitest`.

---

### Task 2: Schema core e anti-conflito

**Files:**
- Create: `supabase/migrations/0001_core_schema.sql`, `supabase/tests/01_core.test.sql`

**Interfaces:**
- Produces tabelas (colunas exatas do spec §5.2): `profiles(id uuid pk → auth.users, nome text, email text, role text check in ('admin','basic') default 'basic', ativo bool default true, created_at)`, `salas(id, nome, capacidade int, descricao, cor text, ativa bool default true, ativa_desde date default current_date, desativada_em date null, created_at)`, `clientes(id, nome, documento, email, telefone, profile_id uuid null → profiles, created_at)`, `reservas(id, sala_id, cliente_id null, titulo, observacoes, inicio timestamptz, fim timestamptz, status text check in ('confirmada','cancelada') default 'confirmada', criado_por → profiles, cancelado_em, cancelado_por, created_at, updated_at)`.
- Constraint `reservas_sem_conflito EXCLUDE USING gist (sala_id WITH =, tstzrange(inicio, fim, '[)') WITH &&) WHERE (status = 'confirmada')`; `CHECK (fim > inicio)`; extensão `btree_gist`.
- Trigger `on_auth_user_created` → insere `profiles` com `role='basic'`, `nome` de `raw_user_meta_data->>'nome'`.
- Trigger `set_updated_at` em `reservas`.

- [ ] **Step 1: Testes pgTAP** em `01_core.test.sql` (helpers de dados no próprio arquivo, sem `now()` nos valores):
  - `throws_ok` inserir 2ª reserva confirmada 10:00–11:00 sobreposta a 10:30–11:30 na mesma sala → `23P01`.
  - `lives_ok` reservas encostadas 10:00–11:00 e 11:00–12:00.
  - `lives_ok` sobreposição quando a primeira está `cancelada`.
  - `lives_ok` mesma faixa em salas diferentes.
  - `throws_ok` `fim = inicio` → `23514`.
  - `is` profile criado com `role = 'basic'` após insert em `auth.users`.
- [ ] **Step 2:** `npm run db:test` → FAIL (tabelas inexistentes).
- [ ] **Step 3:** Escrever a migration.
- [ ] **Step 4:** `npm run db:reset && npm run db:test` → PASS.
- [ ] **Step 5:** Commit `feat(db): schema core com constraint anti-conflito`.

---

### Task 3: Regras de negócio — horário versionado, fechamentos, passado, auditoria

**Files:**
- Create: `supabase/migrations/0002_regras_negocio.sql`, `supabase/tests/02_regras.test.sql`

**Interfaces:**
- Consumes: tabelas da Task 2.
- Produces:
  - `horarios_funcionamento(id, vigente_desde date unique, horarios jsonb, criado_por, created_at)` — chaves `"0".."6"` (0 = domingo, `extract(dow)`), valor `["HH:MM","HH:MM"]` ou `null`.
  - `fechamentos(id, data date unique, motivo text)`.
  - `configuracoes(id int pk check (id = 1), granularidade_min int default 30)` com linha inserida.
  - `reservas_historico(id, reserva_id, acao text check in ('criada','alterada','cancelada'), dados_antes jsonb, dados_depois jsonb, alterado_por uuid, alterado_em timestamptz default now())`.
  - `horario_vigente(dia date) returns jsonb` — versão de maior `vigente_desde <= dia`.
  - `is_admin() returns boolean` (stable, security definer: `role='admin' and ativo` para `auth.uid()`; definida aqui, reutilizada na Task 4).
  - Trigger `validar_reserva` BEFORE INSERT OR UPDATE em `reservas`.
  - Trigger `auditar_reserva` AFTER INSERT OR UPDATE (acao `cancelada` quando status muda para `cancelada`; senão `alterada`).
  - Insere versão inicial de horário `vigente_desde = '2020-01-01'` com seg–sex 08:00–18:00.

Regras do `validar_reserva`, todas com datas convertidas `AT TIME ZONE 'America/Sao_Paulo'`:
1. Passado: se `auth.uid()` não nulo e não `is_admin()`, recusar com `PASSADO_SOMENTE_ADMIN` quando (INSERT com `NEW.fim < now()`) ou (UPDATE com `OLD.fim < now()`).
2. Só em INSERT, ou UPDATE onde `inicio`, `fim` ou `sala_id` mudaram, e `NEW.status = 'confirmada'`: início e fim no mesmo dia local; dia não está em `fechamentos` (`DIA_FECHADO`); sala `ativa` (`SALA_INATIVA`); horário do dia não nulo e `[inicio,fim)` contido nele, e minutos de `inicio`/`fim` múltiplos de `granularidade_min` (`FORA_DO_HORARIO`).
3. Ao mudar para `cancelada`, preencher `cancelado_em = now()`, `cancelado_por = auth.uid()`.

- [ ] **Step 1: Testes pgTAP** em `02_regras.test.sql` (simular usuário com `set local request.jwt.claims` e `set local role authenticated`; usar datas futuras fixas, ex. `2030-03-05` = terça):
  - `lives_ok` `'2030-03-05 08:00-03'`–`'09:00-03'` (= 11:00Z) — Review Focus 1.
  - `throws_ok` 07:30–08:30 local → `FORA_DO_HORARIO`.
  - `throws_ok` 17:00–19:00 local e 23:00 → 01:00 do dia seguinte → `FORA_DO_HORARIO` — Review Focus 4.
  - `throws_ok` 08:15–09:00 → `FORA_DO_HORARIO` (granularidade).
  - `throws_ok` sábado `2030-03-09` 10:00–11:00 → `FORA_DO_HORARIO`.
  - `throws_ok` dia em `fechamentos` → `DIA_FECHADO`; sala `ativa=false` → `SALA_INATIVA`.
  - Versionamento: nova versão `vigente_desde '2030-04-01'` 09:00–17:00 → 08:00 em `2030-03-05` ok, 08:00 em `2030-04-02` falha.
  - `lives_ok` UPDATE só de `titulo` numa reserva que hoje violaria o horário (inserida com trigger desabilitada/versão antiga).
  - Passado: básico insere reserva com `fim < now()` → `PASSADO_SOMENTE_ADMIN`; admin consegue.
  - Em andamento: básico cancela reserva própria com `inicio < now() < fim` → ok — Review Focus 2 (inserir como admin/sem claims antes).
  - Auditoria: após insert+update+cancel, `reservas_historico` tem 3 linhas com acoes `criada`,`alterada`,`cancelada`; `cancelado_em` não nulo.
- [ ] **Step 2:** `npm run db:test` → FAIL.
- [ ] **Step 3:** Escrever migration.
- [ ] **Step 4:** `npm run db:reset && npm run db:test` → PASS.
- [ ] **Step 5:** Commit `feat(db): horário versionado, fechamentos, regra de passado e auditoria`.

---

### Task 4: RLS

**Files:**
- Create: `supabase/migrations/0003_rls.sql`, `supabase/tests/03_rls.test.sql`

**Interfaces:**
- Consumes: `is_admin()` (Task 3).
- Produces: `is_ativo() returns boolean` (perfil do `auth.uid()` com `ativo`). RLS habilitado em todas as tabelas públicas. Policies:
  - `profiles`: select próprio ou admin; update só admin.
  - `salas`, `horarios_funcionamento`, `fechamentos`, `configuracoes`: select `is_ativo()`; insert/update/delete só `is_admin()` (as alterações sensíveis passam pelas RPCs da Task 5).
  - `clientes`: select e insert `is_ativo()`; update/delete `is_admin()`.
  - `reservas`: select `is_ativo()`; insert `is_ativo() and criado_por = auth.uid()`; update `is_admin() or (is_ativo() and criado_por = auth.uid())`; delete negado a todos (usa-se cancelamento).
  - `reservas_historico`: select `is_admin()`; sem escrita direta (trigger é security definer).
  - Publicação Realtime: `alter publication supabase_realtime add table reservas`.

- [ ] **Step 1: Testes pgTAP** (`03_rls.test.sql`) com três usuários (admin, basic A, basic B):
  - B não consegue `update` reserva de A (0 linhas afetadas); admin consegue.
  - Básico não lê `reservas_historico` (0 linhas); admin lê.
  - Básico insere cliente ok; `update` em cliente → 0 linhas.
  - Básico `insert` em `salas` → erro RLS (`42501`).
  - `delete` em reservas → 0 linhas para admin e básico.
  - Usuário com `ativo=false` lê 0 reservas e não insere — Review Focus 5.
- [ ] **Step 2:** `npm run db:test` → FAIL. **Step 3:** migration. **Step 4:** `npm run db:reset && npm run db:test` → PASS.
- [ ] **Step 5:** Commit `feat(db): políticas RLS por perfil`.

---

### Task 5: RPCs administrativas com bloqueio por reservas futuras

**Files:**
- Create: `supabase/migrations/0004_rpcs_admin.sql`, `supabase/tests/04_rpcs_admin.test.sql`

**Interfaces:**
- Produces (todas `security definer`, começam com `if not is_admin() then raise exception 'SOMENTE_ADMIN'`):
  - `reservas_afetadas_sala(p_sala uuid) returns setof reservas` — confirmadas com `inicio >= now()`.
  - `reservas_afetadas_horario(p_vigente_desde date, p_horarios jsonb) returns setof reservas` — confirmadas futuras a partir de `p_vigente_desde` que ficariam fora do novo horário.
  - `reservas_afetadas_fechamento(p_data date) returns setof reservas`.
  - `desativar_sala(p_sala uuid) returns void` — se houver afetadas, `RAISE EXCEPTION 'RESERVAS_FUTURAS_AFETADAS' USING DETAIL = <json array de ids>`; senão `ativa=false, desativada_em=current_date`.
  - `reativar_sala(p_sala uuid) returns void` — `ativa=true, ativa_desde=current_date, desativada_em=null`.
    *(Decisão do plano: reativação reinicia `ativa_desde`; o período inativo não conta nas horas disponíveis.)*
  - `salvar_horario(p_vigente_desde date, p_horarios jsonb) returns void` — mesmo bloqueio; `p_vigente_desde >= current_date`; upsert por `vigente_desde`.
  - `criar_fechamento(p_data date, p_motivo text) returns void` — mesmo bloqueio.

- [ ] **Step 1: Testes pgTAP:**
  - Com reserva futura na sala, `desativar_sala` → `throws_ok ... 'RESERVAS_FUTURAS_AFETADAS'`; após cancelar a reserva, `lives_ok` e `desativada_em = current_date`.
  - `salvar_horario` encurtando para 09:00–17:00 com reserva futura 08:00–09:00 → bloqueia; sem conflitos → nova linha criada.
  - `criar_fechamento` em dia com reserva → bloqueia.
  - Básico chamando qualquer RPC → `SOMENTE_ADMIN`.
  - `reservas_afetadas_horario` retorna exatamente a reserva conflitante.
- [ ] **Step 2–4:** FAIL → migration → PASS (`npm run db:reset && npm run db:test`).
- [ ] **Step 5:** Commit `feat(db): RPCs administrativas com bloqueio por reservas futuras`.

---

### Task 6: Funções de métricas

**Files:**
- Create: `supabase/migrations/0005_metricas.sql`, `supabase/tests/05_metricas.test.sql`

**Interfaces:**
- Todas `security definer`, `SOMENTE_ADMIN` se não admin, parâmetros `p_de date, p_ate date` (inclusivos, dias locais SP), `p_salas uuid[] default null` (null = todas).
- `horas_disponiveis_sala_dia(p_de, p_ate, p_salas) returns table(sala_id uuid, dia date, horas numeric)` — base interna: para cada dia, horário vigente (`horario_vigente`), exclui `fechamentos`, só dias com `ativa_desde <= dia and (desativada_em is null or dia < desativada_em)`.
- `horas_reservadas_sala_dia(...) returns table(sala_id, dia, horas numeric)` — confirmadas, interseção com horário vigente.
- `dashboard_kpis(...) returns table(ocupacao_geral numeric, sala_mais_usada text, pico_dow int, pico_hora int, taxa_cancelamento numeric, duracao_media_min numeric)` — `taxa_cancelamento = canceladas / total` (por `inicio` no período).
- `ocupacao_por_sala(...) returns table(sala_id uuid, nome text, cor text, horas_reservadas numeric, horas_disponiveis numeric, ocupacao numeric)` ordenado desc (serve também ao ranking de salas).
- `ocupacao_heatmap(...) returns table(dow int, hora int, ocupacao numeric)` — por célula de 1h: horas reservadas na célula / horas disponíveis na célula.
- `ocupacao_evolucao(..., p_granularidade text) returns table(periodo date, ocupacao numeric)` — `p_granularidade` ∈ `'semana'|'mes'` (`date_trunc`).
- `ranking_clientes(..., p_limite int default 10) returns table(cliente_id uuid, nome text, horas numeric, reservas int)`.
- `ocupacao` é fração 0–1, arredondada a 4 casas.

- [ ] **Step 1: Testes pgTAP** com dados fixos: 2 salas, horário seg–sex 08–18, semana `2030-03-04..2030-03-08` (50 h disponíveis/sala):
  - Sala A com 25 h reservadas, sala B 0 h → `ocupacao_por_sala` A = 0.5, B = 0; `ocupacao_geral` = 0.25.
  - Fechamento em `2030-03-06` → disponível vira 40 h/sala.
  - Sala B com `desativada_em = '2030-03-06'` → disponível de B = 20 h e B ainda aparece no resultado.
  - Reserva cancelada não conta em horas; `taxa_cancelamento` = 1/(n+1) correto.
  - Heatmap: reserva terça 14:00–16:00 → células (2,14) e (2,15) > 0, (2,10) = 0.
  - `ranking_clientes` ordena por horas desc.
  - Básico chamando `dashboard_kpis` → `SOMENTE_ADMIN`.
- [ ] **Step 2–4:** FAIL → migration → PASS.
- [ ] **Step 5:** Commit `feat(db): funções de métricas de ocupação`.

---

### Task 7: Seed fictício

**Files:**
- Create: `supabase/seed.sql`

**Interfaces:**
- Produces usuários de teste: `admin@teste.local` / `senha123` (admin), `basico@teste.local` / `senha123` (basic) — via insert em `auth.users` + `auth.identities` com `crypt()`; 6 salas (nomes "Sala 1"…"Sala 6", capacidades variadas, cores distintas); ~12 clientes; reservas de **3 meses atrás até 1 mês à frente** relativas a `current_date`, geradas com `generate_series` e `random()` com `setseed(0.42)`, enviesadas para ter picos ter/qua 14–16h e salas 1 e 3 mais usadas; ~8% canceladas; 1 fechamento (feriado) no período.
- Inserir com `session_replication_role = replica` para pular `validar_reserva` (passado) e então gerar reservas sem conflitos (slot por sala/dia/hora único).

- [ ] **Step 1:** Escrever seed.
- [ ] **Step 2:** `npm run db:reset` → sem erro; `psql` / Studio: `select count(*) from reservas` > 500; `select * from ocupacao_por_sala(...)` (como admin) mostra Sala 1 e 3 no topo.
- [ ] **Step 3:** `npm run db:test` continua PASS (testes não dependem do seed — rodam em transação com dados próprios).
- [ ] **Step 4:** `npm run db:types`.
- [ ] **Step 5:** Commit `feat(db): seed com dados fictícios`.

---

### Task 8: Autenticação, middleware e shell

**Files:**
- Create: `src/lib/supabase/{server.ts,client.ts,middleware.ts,admin.ts}`, `src/lib/auth/access.ts`, `src/lib/auth/session.ts`, `src/middleware.ts`, páginas de `(auth)`, `app/auth/callback/route.ts`, `app/(app)/layout.tsx`, `tests/lib/auth/access.test.ts`

**Interfaces:**
- `createServerClient(): SupabaseClient<Database>` (server.ts), `createBrowserClient()` (client.ts), `updateSession(req: NextRequest): Promise<NextResponse>` (middleware.ts), `createAdminClient()` (admin.ts, service role, `import 'server-only'`).
- `type Role = 'admin' | 'basic'`.
- `canAccess(pathname: string, role: Role | null): 'ok' | 'login' | 'forbidden'` (access.ts, pura).
- `getSessionProfile(): Promise<{ id: string; nome: string; role: Role; ativo: boolean } | null>` (session.ts).
- Rotas públicas: `/login`, `/recuperar-senha`, `/nova-senha`, `/auth/callback`. `/` redireciona para `/agenda`.

- [ ] **Step 1: Testes** `access.test.ts`:
  - `canAccess('/agenda', null)` → `'login'`; `canAccess('/login', null)` → `'ok'`.
  - `canAccess('/dashboard', 'basic')` → `'forbidden'`; `canAccess('/admin/salas', 'basic')` → `'forbidden'`.
  - `canAccess('/dashboard', 'admin')` → `'ok'`; `canAccess('/agenda', 'basic')` → `'ok'`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implementar; middleware usa `canAccess` (forbidden → redirect `/agenda`); perfil inativo → signOut + `/login`. Layout mostra nav: Agenda (todos), Dashboard e Admin (admin), nome do usuário e Sair. Login e-mail/senha; recuperar senha via `resetPasswordForEmail` com `redirectTo = ${NEXT_PUBLIC_SITE_URL}/auth/callback?next=/nova-senha`.
- [ ] **Step 4:** `npm test` → PASS; manual: login com `basico@teste.local` e acessar `/dashboard` → redireciona para `/agenda`.
- [ ] **Step 5:** Commit `feat: autenticação, middleware por perfil e layout`.

---

### Task 9: Server Actions de reserva

**Files:**
- Create: `src/lib/reservas/schema.ts`, `src/lib/reservas/errors.ts`, `src/app/(app)/agenda/actions.ts`, `tests/lib/reservas/{schema,errors}.test.ts`

**Interfaces:**
- `reservaInputSchema` (Zod): `{ sala_id: uuid, cliente_id: uuid | null, titulo: string 1–120, observacoes?: string ≤ 1000, inicio: ISO string, fim: ISO string }` com refinement `fim > inicio`.
- `type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }`.
- `mapDbError(err: { code?: string; message?: string; details?: string }): string` → mensagens pt-BR:
  - `23P01` → "Já existe uma reserva nessa sala nesse horário."
  - `FORA_DO_HORARIO` → "Fora do horário de funcionamento."
  - `DIA_FECHADO` → "A unidade está fechada nesse dia."
  - `SALA_INATIVA` → "Esta sala está inativa."
  - `PASSADO_SOMENTE_ADMIN` → "Apenas administradores podem alterar reservas no passado."
  - `42501` ou 0 linhas afetadas → "Você não tem permissão para alterar esta reserva."
  - default → "Não foi possível salvar. Tente novamente."
- Actions: `criarReserva(input): Promise<ActionResult<Reserva>>`, `atualizarReserva(id: string, input: Partial<ReservaInput>): Promise<ActionResult<Reserva>>`, `cancelarReserva(id: string): Promise<ActionResult<null>>`, `criarClienteRapido({ nome, email?, telefone? }): Promise<ActionResult<Cliente>>`. `criado_por` vem da sessão, nunca do input. Update/cancel usam `.select()` e tratam 0 linhas como sem permissão.

- [ ] **Step 1: Testes:** schema rejeita `fim <= inicio` e título vazio; `mapDbError` para cada código da tabela acima (inclui `{ code: '23P01' }` — Review Focus 3) e default.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: server actions de reserva com mapeamento de erros`.

---

### Task 10: Agenda interativa

**Files:**
- Create: `src/lib/reservas/permissions.ts`, `src/lib/reservas/calendar.ts`, `src/app/(app)/agenda/page.tsx`, `src/components/agenda/{Agenda,ReservaModal,ReservaPainel,ClienteCombobox,HistoricoReserva}.tsx`, `tests/lib/reservas/{permissions,calendar}.test.ts`

**Interfaces:**
- Consumes: actions da Task 9, `getSessionProfile` (Task 8).
- `canEditReserva(r: { criado_por: string; fim: Date; status: string }, user: { id: string; role: Role }, now: Date): boolean` — admin: sempre (se confirmada); básico: próprio e `fim >= now`.
- `canCreateAt(inicio: Date, fim: Date, role: Role, now: Date): boolean` — básico só se `fim >= now`.
- `toCalendarEvent(r: Reserva, salas: Sala[], user, now): { id; title; start: Date; end: Date; resourceId: string; color: string; editable: boolean }`.
- `toSaoPauloDate(iso: string): Date` / `fromSaoPauloDate(d: Date): string` — usar `date-fns-tz` para que a grade sempre represente horário de SP independente do fuso do navegador.
- `businessBounds(horarios: Horarios, dia: Date): { min: Date; max: Date } | null` — limites da grade (`min`/`max` do calendário).

Comportamento (spec §5.3):
- Visões: `day` com `resources` = salas ativas (padrão), `week`, `month`, `agenda` (Lista); no celular (<768px) padrão `agenda`. Localizer `dateFnsLocalizer` pt-BR; `step=30`, `timeslots=2`.
- `selectable`: arrastar intervalo → `ReservaModal` pré-preenchido (sala = resource). `onEventDrop`/`onEventResize` → atualização otimista no estado local, chama `atualizarReserva`; se `ok:false` reverte e mostra toast com a mensagem.
- `draggableAccessor = e => e.editable`; `resizableAccessor` idem.
- Clique no evento → `ReservaPainel` (detalhes, editar, cancelar com confirmação via `AlertDialog` do shadcn; admin vê `HistoricoReserva` lendo `reservas_historico`).
- `ClienteCombobox`: busca em `clientes` + opção "+ novo cliente" chamando `criarClienteRapido`.
- Realtime: canal `postgres_changes` em `reservas` → upsert/remover do estado local (canceladas saem da agenda).
- Filtro multi-select de salas; botões Hoje/Anterior/Próximo e seletor de data; cor do evento = `salas.cor`; dias de `fechamentos` com fundo hachurado (`dayPropGetter`).

- [ ] **Step 1: Testes:**
  - `canEditReserva`: básico próprio em andamento (`inicio<now<fim`) → true; básico próprio encerrado → false; básico de terceiro → false; admin encerrado → true; cancelada → false.
  - `canCreateAt`: básico no passado → false; admin no passado → true.
  - `toSaoPauloDate('2030-03-05T11:00:00Z')` exibe 08:00 (`getHours() === 8` no objeto zoned) com `process.env.TZ='Asia/Tokyo'` no teste — Review Focus 1.
  - `toCalendarEvent` define `resourceId = sala_id` e `editable` conforme `canEditReserva`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar helpers e componentes. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Verificação manual** (`npm run dev`, duas janelas: admin e básico): criar arrastando; mover entre salas; redimensionar; mover para cima de outra reserva → bloco volta e toast "Já existe uma reserva..." (Review Focus 3); reserva criada na janela A aparece na B sem recarregar; básico não consegue arrastar reserva do admin nem criar no passado; cancelar some da agenda.
- [ ] **Step 6:** Commit `feat: agenda interativa com drag-and-drop e realtime`.

---

### Task 11: Dashboards

**Files:**
- Create: `src/lib/dashboard/periodos.ts`, `src/app/(app)/dashboard/page.tsx`, `src/components/dashboard/{Filtros,KpiCards,OcupacaoPorSala,Heatmap,Evolucao,Rankings}.tsx`, `tests/lib/dashboard/periodos.test.ts`

**Interfaces:**
- Consumes: RPCs da Task 6 via `supabase.rpc(...)` no Server Component, filtros em `searchParams` (`de`, `ate`, `salas` csv, `preset`).
- `type Preset = 'semana' | 'mes' | '30d' | '90d' | 'custom'`.
- `resolvePeriodo(preset: Preset, hoje: Date, custom?: { de: string; ate: string }): { de: string; ate: string }` (datas `yyyy-MM-dd` em SP; semana = seg–dom corrente; mês = 1º ao último dia).
- `granularidadeEvolucao(de: string, ate: string): 'semana' | 'mes'` — `'mes'` se período > 120 dias.
- `formatPercent(x: number): string` → `0.6234` → `"62,3%"`.

Componentes (spec §5.4): KPIs (ocupação geral, sala mais usada, horário de pico "Ter 14h–15h", taxa de cancelamento, duração média "1h 30min"); barras horizontais por sala (cor da sala); heatmap dia × hora (grade CSS, linhas seg–dom, colunas da faixa do horário, intensidade por ocupação, tooltip); linha de evolução (Recharts); rankings de salas e clientes. Estados vazios com mensagem "Sem reservas no período".

- [ ] **Step 1: Testes:** `resolvePeriodo('mes', 2030-03-15)` → `{de:'2030-03-01', ate:'2030-03-31'}`; `'semana'` em uma quarta → seg–dom; `'30d'` → 29 dias antes até hoje; `granularidadeEvolucao` 90 dias → `'semana'`, 200 → `'mes'`; `formatPercent(0.6234)` → `"62,3%"`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Verificação manual:** com seed, admin vê Sala 1/3 no topo, pico ter/qua 14–16h no heatmap; trocar filtros atualiza tudo; básico em `/dashboard` → redirecionado.
- [ ] **Step 6:** Commit `feat: dashboards de ocupação`.

---

### Task 12: Administração

**Files:**
- Create: `src/app/(app)/admin/{salas,clientes,horarios,usuarios}/{page.tsx,actions.ts}`, `src/components/admin/ReservasAfetadasDialog.tsx`, `tests/app/admin/afetadas.test.ts`

**Interfaces:**
- Consumes: RPCs da Task 5; `createAdminClient()` (Task 8); `mapDbError` (Task 9).
- `parseReservasAfetadas(err): string[] | null` — extrai ids do `details` quando `message` contém `RESERVAS_FUTURAS_AFETADAS`.
- Actions: `salvarSala`, `desativarSala(id)`, `reativarSala(id)`, `salvarCliente`, `excluirCliente(id)` (bloqueia se houver reservas → sugere manter), `salvarHorario(vigente_desde, horarios)`, `criarFechamento(data, motivo)`, `removerFechamento(id)`, `convidarUsuario({ email, nome, role })` (`auth.admin.inviteUserByEmail` com `redirectTo` `/auth/callback?next=/nova-senha` + update `profiles.role`), `alterarPerfil(id, role)`, `alterarAtivo(id, ativo)` (impede o admin de se desativar/rebaixar).
- Quando uma action recebe `RESERVAS_FUTURAS_AFETADAS`, retorna `{ ok:false, error, afetadas: Reserva[] }` e a página abre `ReservasAfetadasDialog` listando sala/data/hora/título com links para a agenda naquela data.
- Página de horários mostra versão vigente, versões futuras e histórico; editor por dia da semana (fechado/abre/fecha, passos de 30 min).

- [ ] **Step 1: Testes:** `parseReservasAfetadas({ message: 'RESERVAS_FUTURAS_AFETADAS', details: '["a","b"]' })` → `['a','b']`; outra mensagem → `null`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Verificação manual:** desativar sala com reserva futura → diálogo lista a reserva; cancelar e repetir → sala some da agenda e continua no dashboard do período anterior; mudar horário com vigência futura; convidar usuário (e-mail chega no Inbucket local `http://localhost:54324`).
- [ ] **Step 6:** Commit `feat: telas administrativas`.

---

### Task 13: Deploy e documentação

**Files:**
- Create: `README.md`

**Interfaces:** nenhuma nova.

- [ ] **Step 1:** README com: setup local (`npx supabase start`, `npm run db:reset`, `.env.local`, usuários de teste); criação do projeto Supabase de produção e `npx supabase link` + `npx supabase db push` (sem seed em produção); promoção do primeiro admin (`update profiles set role='admin' where email='...'` após convite pelo dashboard do Supabase); variáveis na Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL=https://<dominio>`); domínio próprio na Vercel (Settings → Domains, registros DNS); Supabase Auth → URL Configuration (Site URL = domínio, Redirect URLs = `https://<dominio>/auth/callback`); desabilitar signup público em Auth → Providers.
- [ ] **Step 2:** `npm run lint && npm test && npm run db:test && npm run build` → tudo verde.
- [ ] **Step 3:** Commit `docs: guia de setup e deploy`.
