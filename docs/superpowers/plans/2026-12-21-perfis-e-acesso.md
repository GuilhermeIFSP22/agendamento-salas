# Perfis, categorias de sala e pedido de acesso — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar os perfis por Admin, Secretária e Profissional. Criar a categoria Locatário/Sublocatário nas salas. Criar a página pública de pedido de acesso, aprovado pelo admin com escolha de salas. Restringir no banco o que cada perfil vê, com o profissional enxergando as reservas dos outros só como "Ocupado".

**Architecture:** A regra de acesso fica no Postgres: duas migrations novas, uma de schema e funções auxiliares, outra de RLS e RPCs. A interface só espelha essas regras. O pedido público é gravado por uma RPC que só o `service_role` executa, chamada por uma Server Action. A aprovação envia o convite pelo Supabase Auth Admin e depois chama uma RPC transacional. Se a RPC falhar, o usuário recém-convidado é removido. Os blocos "Ocupado" vêm de uma RPC `security definer` que devolve só sala, início e fim.

**Tech Stack:** Next.js 16 (App Router), Supabase (Postgres, Auth, RLS, Realtime), react-big-calendar, Zod 4, Vitest + PGlite nos testes de banco.

**Spec:** [docs/superpowers/specs/2026-12-21-perfis-e-acesso-design.md](../specs/2026-12-21-perfis-e-acesso-design.md)

## Global Constraints

- Perfis no banco e no código: `admin`, `secretaria`, `profissional`. O valor `basic` deixa de existir.
- Rótulos na tela: "Administrador", "Secretária", "Profissional". Categorias: "Locatário", "Sublocatário", "Misto", "—".
- Valores de `salas.categoria`: `locatario` | `sublocatario`. O default é `locatario`.
- Rota pública do pedido: `/solicitar-acesso`.
- Mensagem única depois de enviar o pedido: "Pedido enviado. Você vai receber um e-mail quando o acesso for aprovado."
- Texto do bloco de terceiros na agenda: "Ocupado". Agenda vazia do profissional: "Nenhuma sala liberada para você ainda".
- Recarga dos blocos "Ocupado": ao voltar para a aba (`visibilitychange`) e a cada 30 000 ms.
- Limite do pedido público: 5 pedidos por hora por IP (hash do IP).
- Interface em pt-BR e fuso `America/Sao_Paulo`, como no resto do projeto.
- Este Next.js tem mudanças incompatíveis com versões anteriores. Antes de usar `headers()`, Server Actions ou rotas, leia o guia correspondente em `node_modules/next/dist/docs/` (ver `AGENTS.md`).
- `anon` continua sem acesso a tabelas e funções. Toda função nova recebe `revoke execute ... from public, anon`, e a de pedido público também é revogada de `authenticated`.
- Comandos de teste: `npx vitest run <arquivo>`. Se o Node não for achado, use `$env:Path += ";$env:LOCALAPPDATA\Programs\nodejs"` no PowerShell.

## Review Focus

1. Profissional tentando ler título ou cliente de reserva alheia direto pela API (`select` em `reservas`). Esperado: nenhuma linha. Teste na Task 2.
2. Secretária arrastando uma reserva de sala Sublocatário para uma sala Locatário. Esperado: recusado. Teste na Task 2.
3. Mesmo e-mail pedindo acesso duas vezes, ou e-mail que já tem login. Esperado: nenhum pedido duplicado e a mesma resposta na tela. Teste na Task 3.
4. Convite enviado, mas a RPC de aprovação falha. Esperado: o usuário recém-criado no Auth é removido e o pedido continua pendente. Teste na Task 6.
5. Profissional trocando o `cliente_id` de uma reserva dele para outro cliente. Esperado: recusado. Teste na Task 2.

---

### Task 1: Schema de perfis, categoria, liberações e pedidos

**Files:**
- Create: `supabase/migrations/20261221000007_perfis_schema.sql`
- Modify: `tests/db/harness.ts`
- Test: `tests/db/07_perfis_schema.test.ts`

**Interfaces:**
- Produces (SQL):
  - `profiles.role` com check `in ('admin','secretaria','profissional')` e default `'profissional'`. As linhas `basic` viram `profissional`, e `handle_new_user` grava `'profissional'`.
  - `salas.categoria text not null default 'locatario' check (categoria in ('locatario','sublocatario'))`.
  - Índice único parcial `clientes_profile_id_key` em `clientes(profile_id) where profile_id is not null`.
  - `clientes_salas(cliente_id uuid references clientes on delete cascade, sala_id uuid references salas on delete cascade, primary key (cliente_id, sala_id))`.
  - `solicitacoes_acesso(id uuid pk default gen_random_uuid(), nome text not null, email text not null, telefone text not null, ip_hash text, created_at timestamptz not null default now())`, com índice único em `lower(email)`.
  - RLS ativado nas duas tabelas novas (as policies vêm na Task 2).
  - Funções `security definer`, `stable`, `search_path = public`:
    - `is_secretaria() returns boolean`: role secretaria e ativo.
    - `is_profissional() returns boolean`: role profissional e ativo.
    - `meu_cliente_id() returns uuid`.
    - `sala_sublocatario(p_sala uuid) returns boolean`.
    - `pode_ver_sala(p_sala uuid) returns boolean`: admin sempre; secretária se a sala é sublocatário; profissional se existe a linha em `clientes_salas` para `meu_cliente_id()`.
    - `eh_minha_reserva(p_criado_por uuid, p_cliente uuid) returns boolean`: `p_criado_por = auth.uid() or (p_cliente is not null and p_cliente = meu_cliente_id())`.
- Produces (harness):
  - `createUser(db, { nome, role?: 'admin'|'secretaria'|'profissional', ativo? })`, com default `'profissional'`.
  - `createProfissional(db, { nome, salas: string[] }): Promise<{ id: string; clienteId: string }>`: cria o usuário, um cliente com `profile_id` e as linhas em `clientes_salas`.

- [ ] **Step 1: Escrever os testes que falham** em `tests/db/07_perfis_schema.test.ts`:
  - `novo usuário nasce profissional`: `createUser` sem role → `select role from profiles` = `'profissional'`.
  - `role basic é rejeitado`: `update profiles set role='basic'` → rejeita com código `23514`.
  - `sala nasce locatario e aceita sublocatario, mas rejeita outro valor` (`23514`).
  - `um login só se liga a um cliente`: o segundo cliente com o mesmo `profile_id` → `23505`.
  - `pedido duplicado por e-mail com caixa diferente é rejeitado`: `Ana@x.com` depois de `ana@x.com` → `23505`.
  - `pode_ver_sala`, com `as(db, user, ...)`:
    - admin → true em sala locatario;
    - secretária → true em sublocatario e false em locatario;
    - profissional (`createProfissional` com `[salaA]`) → true em salaA e false em salaB;
    - profissional desativado → false em salaA.
  - `eh_minha_reserva`: o profissional dono por `criado_por` → true; por `cliente_id` → true; outro → false.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/db/07_perfis_schema.test.ts`. Esperado: FAIL (coluna, tabela ou função inexistente).

- [ ] **Step 3: Escrever a migration `20261221000007_perfis_schema.sql`** com o que está em Interfaces. A ordem do rename importa: drop do check antigo (`profiles_role_check`), `update ... set role='profissional' where role='basic'`, novo check, novo default e `create or replace function handle_new_user`. Funções novas com `revoke execute ... from public, anon`.

- [ ] **Step 4: Atualizar `tests/db/harness.ts`** com o novo tipo de role, o default `'profissional'` e `createProfissional`.

- [ ] **Step 5: Rodar e ver passar.** `npx vitest run tests/db/07_perfis_schema.test.ts`. Esperado: PASS.

- [ ] **Step 6: Commit.** `git add supabase/migrations/20261221000007_perfis_schema.sql tests/db/harness.ts tests/db/07_perfis_schema.test.ts && git commit -m "perfis: schema de roles, categoria de sala, liberações e pedidos"`

---

### Task 2: RLS por perfil e blocos "Ocupado"

**Files:**
- Create: `supabase/migrations/20261221000008_perfis_rls.sql`
- Modify: `tests/db/03_rls.test.ts`, `tests/db/02_regras.test.ts`, `tests/db/04_rpcs_admin.test.ts`, `tests/db/05_metricas.test.ts`, `tests/db/01_core.test.ts`
- Test: `tests/db/08_perfis_rls.test.ts`

**Interfaces:**
- Consumes: as funções da Task 1 e `createProfissional`.
- Produces (SQL):
  - Policies substituídas (drop e create), exatamente como no spec 5.3:
    - `salas_select` usa `pode_ver_sala(id)`.
    - `reservas_select` = `is_admin() or (is_secretaria() and sala_sublocatario(sala_id)) or (is_profissional() and pode_ver_sala(sala_id) and eh_minha_reserva(criado_por, cliente_id))`.
    - `reservas_insert` = `criado_por = auth.uid() and (is_admin() or (is_secretaria() and sala_sublocatario(sala_id)) or (is_profissional() and pode_ver_sala(sala_id) and cliente_id = meu_cliente_id()))`.
    - `reservas_update`: `using` igual ao select; `with check` = `is_admin() or (is_secretaria() and sala_sublocatario(sala_id)) or (is_profissional() and pode_ver_sala(sala_id) and cliente_id = meu_cliente_id())`.
    - `clientes_select` = `is_admin() or is_secretaria() or (is_ativo() and profile_id = auth.uid())`.
    - `clientes_insert` = `is_admin() or is_secretaria()`.
    - `clientes_salas` e `solicitacoes_acesso`: `for all` só `is_admin()`.
  - `agenda_ocupado(p_de timestamptz, p_ate timestamptz) returns table (sala_id uuid, inicio timestamptz, fim timestamptz)`: `security definer`, só para usuário ativo. Devolve as reservas confirmadas que cruzam `[p_de, p_ate)`, em salas onde `pode_ver_sala`, **excluindo** as que satisfazem `eh_minha_reserva`.

- [ ] **Step 1: Escrever os testes que falham** em `tests/db/08_perfis_rls.test.ts`. Cenário: salaSub (sublocatario), salaLoc (locatario), profissional P com `[salaSub]`, profissional Q com `[salaSub]`, secretária S e admin. Uma reserva de Q em salaSub e uma do admin em salaLoc.
  - `profissional não lê reserva alheia`: P `select titulo from reservas` → 0 linhas (Review Focus 1).
  - `profissional vê alheia só como ocupado`: P `select * from agenda_ocupado(...)` → 1 linha com exatamente as colunas `sala_id, inicio, fim`.
  - `profissional cria só em sala liberada e em nome do próprio cliente`:
    - salaSub com o próprio `clienteId` → ok;
    - salaLoc → `42501`;
    - salaSub com `cliente_id` de Q → `42501`.
  - `profissional não troca o cliente da própria reserva` (Review Focus 5): update `cliente_id` para o de Q → 0 linhas afetadas ou `42501`.
  - `profissional edita reserva criada pela secretária para ele`: S cria em salaSub com `cliente_id` de P; P altera o título → 1 linha.
  - `profissional perde a reserva quando a sala é retirada`: depois de `delete from clientes_salas`, P → 0 linhas.
  - `secretária vê só salas e reservas sublocatario`: `select from salas` → só salaSub; `select from reservas` → só a de Q.
  - `secretária não move reserva para sala locatario` (Review Focus 2): update `sala_id = salaLoc` → 0 linhas ou `42501`.
  - `secretária cadastra cliente; profissional não`, e `profissional lê só o próprio cliente`.
  - `admin vê tudo`.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/db/08_perfis_rls.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Escrever a migration `20261221000008_perfis_rls.sql`** com as policies e a função de Interfaces.

- [ ] **Step 4: Rodar e ver passar.** Esperado: PASS.

- [ ] **Step 5: Ajustar os testes antigos às novas regras.**
  - Em `02`, `04` e `05`, todo ator não admin que insere ou altera reservas vira `createProfissional(db, { nome, salas: [sala] })`, e os inserts dele passam `cliente_id: clienteId`.
  - Em `03`, troque `todos os usuários ativos veem todas as reservas` por `profissional vê apenas as próprias reservas`. Troque `básico cadastra cliente mas não edita` pela versão com secretária. Renomeie "básico" para "profissional" nos nomes dos testes.

- [ ] **Step 6: Rodar toda a suíte de banco.** `npx vitest run tests/db`. Esperado: tudo PASS, exceto `06_seed`, que fica para a Task 9 (anote se falhar).

- [ ] **Step 7: Commit.** `git commit -m "perfis: RLS por perfil e agenda_ocupado"` com os arquivos acima.

---

### Task 3: RPCs de pedido, aprovação e liberação de salas

**Files:**
- Create: `supabase/migrations/20261221000009_perfis_rpcs.sql`
- Modify: `src/lib/reservas/errors.ts`, `tests/lib/reservas/errors.test.ts`
- Test: `tests/db/09_perfis_rpcs.test.ts`

**Interfaces:**
- Produces (SQL, todas `security definer`):
  - `registrar_solicitacao(p_nome text, p_email text, p_telefone text, p_ip_hash text) returns void`. Executável **só** por `service_role` (revogada de `public, anon, authenticated`). Não faz nada, sem erro, se:
    - já existe um profile com `lower(email)` igual;
    - já existe um pedido com esse e-mail;
    - `p_ip_hash` tem 5 ou mais pedidos em `now() - interval '1 hour'`.

    Caso contrário, insere o pedido.
  - `aprovar_solicitacao(p_solicitacao uuid, p_profile uuid, p_salas uuid[]) returns uuid` (retorna o id do cliente). Só para admin (`exigir_admin()`). Erros:
    - `SALAS_OBRIGATORIAS` se o array vier vazio ou nulo;
    - `SOLICITACAO_NAO_ENCONTRADA` se o pedido não existir.

    Se existir um cliente com `profile_id is null` e `lower(email)` igual, liga o login a ele. Senão, cria o cliente (nome, email, telefone, profile_id). Atualiza o profile (`role='profissional'`, `nome`), grava `clientes_salas` e apaga o pedido. Tudo na mesma transação.
  - `definir_salas_cliente(p_cliente uuid, p_salas uuid[]) returns void`. Só para admin. Substitui o conjunto de salas e dá `SALAS_OBRIGATORIAS` se vier vazio.
  - `reservas_futuras_fora(p_cliente uuid, p_salas uuid[]) returns int`. Só para admin. Conta as reservas confirmadas com `fim > now()` e `cliente_id = p_cliente` em salas fora de `p_salas`.
- Produces (TS): `POR_MENSAGEM` ganha `SALAS_OBRIGATORIAS: 'Selecione ao menos uma sala.'` e `SOLICITACAO_NAO_ENCONTRADA: 'Este pedido não existe mais.'`.

- [ ] **Step 1: Escrever os testes que falham** em `tests/db/09_perfis_rpcs.test.ts`. As chamadas como `service_role` usam `set local role service_role`.
  - `registrar_solicitacao`:
    - `grava pedido`;
    - `ignora e-mail repetido com outra caixa` (1 linha no total, sem erro; Review Focus 3);
    - `ignora e-mail que já tem login`;
    - `sexto pedido do mesmo ip na hora é ignorado` (5 linhas);
    - `authenticated não executa` (`42501`).
  - `aprovar_solicitacao`:
    - `cria cliente ligado, salas e remove pedido`;
    - `liga a cliente existente sem login com o mesmo e-mail` (a contagem de clientes não muda);
    - `exige ao menos uma sala` (mensagem `SALAS_OBRIGATORIAS`);
    - `não-admin não aprova` (`SOMENTE_ADMIN`).
  - `definir_salas_cliente substitui o conjunto`.
  - `reservas_futuras_fora conta só futuras confirmadas do cliente fora das salas mantidas`: 1 futura em salaB, 1 passada em salaB e 1 cancelada → retorna 1 ao manter só `[salaA]`.
  - Em `errors.test.ts`: as duas mensagens novas.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/db/09_perfis_rpcs.test.ts tests/lib/reservas/errors.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Escrever a migration e as mensagens** de Interfaces.

- [ ] **Step 4: Rodar e ver passar.** Esperado: PASS.

- [ ] **Step 5: Commit.** `git commit -m "perfis: RPCs de pedido de acesso, aprovação e liberação de salas"`

---

### Task 4: Perfis no código (tipos, acesso, permissões, sessão)

**Files:**
- Modify: `src/lib/auth/access.ts`, `src/lib/types/domain.ts`, `src/lib/auth/session.ts`, `src/lib/reservas/permissions.ts`, `src/lib/reservas/calendar.ts`
- Create: `src/lib/acesso/categoria.ts`
- Test: `tests/lib/auth/access.test.ts`, `tests/lib/reservas/permissions.test.ts`, `tests/lib/reservas/calendar.test.ts`, `tests/lib/acesso/categoria.test.ts`

**Interfaces:**
- Produces:
  - `type Role = 'admin' | 'secretaria' | 'profissional'`.
  - `PUBLIC_ROUTES` inclui `'/solicitar-acesso'`.
  - `ROTULO_PERFIL: Record<Role, string>` em `access.ts`.
  - `Profile` ganha `cliente_id: string | null`. `getSessionProfile` busca o cliente com `profile_id = id` (`maybeSingle`).
  - `Sala` ganha `categoria: 'locatario' | 'sublocatario'`.
  - `canEditReserva(r: { criado_por: string; cliente_id: string | null; fim: string; status: string }, user: { id: string; role: Role; cliente_id: string | null }, now: Date): boolean`:
    - admin: sempre (se confirmada);
    - secretária: `fim >= now`;
    - profissional: `(criado_por === id || (cliente_id !== null && cliente_id === user.cliente_id)) && fim >= now`.
  - `canCreateAt`: mesma assinatura, com regra "não admin não cria no passado".
  - `CalendarEvent` ganha `ocupado: boolean`, e `reserva` passa a ser `Reserva | null`. O user de `toCalendarEvent` inclui `cliente_id`.
  - `toOcupadoEvent(o: { sala_id: string; inicio: string; fim: string }): CalendarEvent`: `id` = `ocupado-${sala_id}-${inicio}`, `title` = `'Ocupado'`, `color` = `'#94a3b8'`, `editable` = false, `ocupado` = true, `reserva` = null.
  - Em `src/lib/acesso/categoria.ts`:
    - `type CategoriaCliente = 'locatario' | 'sublocatario' | 'misto' | null`;
    - `categoriaDoCliente(salaIds: string[], salas: Pick<Sala,'id'|'categoria'>[]): CategoriaCliente`;
    - `ROTULO_CATEGORIA: Record<'locatario'|'sublocatario'|'misto', string>`;
    - `agruparPorCategoria<T extends Pick<Sala,'categoria'>>(salas: T[]): { locatario: T[]; sublocatario: T[] }`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `access.test.ts`:
    - `/solicitar-acesso` → `'ok'` sem login;
    - `secretaria` e `profissional` em `/admin` → `'forbidden'`;
    - em `/agenda` → `'ok'`.
  - `permissions.test.ts` (troque `basic` por `profissional`):
    - `profissional edita reserva cujo cliente é ele, criada por outra pessoa`;
    - `secretária edita reserva futura de outra pessoa`;
    - `secretária não edita reserva encerrada`.
  - `calendar.test.ts`: `toOcupadoEvent` produz `title 'Ocupado'`, `editable false`, `ocupado true` e `reserva null`.
  - `categoria.test.ts`:
    - `[]` → null;
    - só locatario → `'locatario'`;
    - só sub → `'sublocatario'`;
    - as duas → `'misto'`;
    - `agruparPorCategoria` separa e preserva a ordem.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/lib`. Esperado: FAIL nos testes novos.

- [ ] **Step 3: Implementar o que está em Interfaces.** Depois rode `npx tsc --noEmit` e corrija os chamadores que quebrarem (Agenda, ReservaPainel, ListaView, layouts). A troca de `basic` na interface fica para as Tasks 7–9, mas o projeto precisa compilar ao fim desta task.

- [ ] **Step 4: Rodar e ver passar.** `npx vitest run tests/lib` e `npx tsc --noEmit`. Esperado: PASS, sem erros de tipo.

- [ ] **Step 5: Commit.** `git commit -m "perfis: tipos, rotas, permissões e categoria no código"`

---

### Task 5: Página pública "Solicitar acesso"

**Files:**
- Create: `src/app/(auth)/solicitar-acesso/page.tsx`, `src/lib/acesso/solicitacao.ts`
- Modify: `src/app/(auth)/actions.ts`, `src/components/layout/AuthForm.tsx`, `src/app/(auth)/login/page.tsx`
- Test: `tests/lib/acesso/solicitacao.test.ts`

**Interfaces:**
- Consumes: `registrar_solicitacao` (Task 3), `createAdminClient()` de `src/lib/supabase/admin.ts`.
- Produces:
  - `solicitacaoSchema` (Zod): `nome` com trim de 1 a 120; `email` válido, com trim e em minúsculas; `telefone` com trim de 8 a 40.
  - `MENSAGEM_PEDIDO_ENVIADO`, com o texto exato de Global Constraints.
  - `hashIp(ip: string, segredo: string): string`: sha256 hex de `${segredo}:${ip}`.
  - `ipDaRequisicao(h: Headers): string`: o primeiro item de `x-forwarded-for`, com `'desconhecido'` como fallback.
  - `solicitarAcesso(_: FormState, formData: FormData): Promise<FormState>` em `(auth)/actions.ts`:
    - honeypot `site` preenchido → retorna a mensagem sem gravar;
    - dados inválidos → `{ error }`;
    - senão, chama a RPC pelo admin client com `p_ip_hash = hashIp(ip, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '')` e retorna `{ message: MENSAGEM_PEDIDO_ENVIADO }`.
  - `AuthForm`:
    - `footer` passa a ser `{ href; label }[]`;
    - nova prop `honeypot?: boolean`, que renderiza `<input name="site" tabIndex={-1} autoComplete="off" aria-hidden className="hidden">`;
    - campo com `type: 'tel'` permitido.
  - O login ganha um segundo link no footer: "Não tem acesso? Solicite aqui" → `/solicitar-acesso`.

- [ ] **Step 1: Escrever os testes que falham** em `tests/lib/acesso/solicitacao.test.ts`:
  - o schema normaliza `' Ana@X.com '` para `'ana@x.com'`;
  - o schema rejeita telefone com menos de 8 caracteres;
  - `hashIp` é determinístico e muda com o segredo;
  - `ipDaRequisicao` pega o primeiro IP de `'1.1.1.1, 2.2.2.2'` e devolve `'desconhecido'` sem o header.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/lib/acesso/solicitacao.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Implementar os helpers, a action, a página e os ajustes no AuthForm e no login.** A página tem o título "Solicitar acesso", a descrição "Preencha seus dados. O administrador vai analisar o pedido.", o botão "Enviar pedido" e o footer "Já tenho acesso" → `/login`.

- [ ] **Step 4: Rodar e ver passar.** Depois rode `npx tsc --noEmit`. Esperado: PASS.

- [ ] **Step 5: Verificação manual.** Com `npm run dev`, abra `/solicitar-acesso` deslogado: a página abre sem redirecionar para o login. Envie duas vezes com o mesmo e-mail: a mesma mensagem aparece e só existe 1 linha em `solicitacoes_acesso`.

- [ ] **Step 6: Commit.** `git commit -m "perfis: página pública de solicitar acesso"`

---

### Task 6: Admin → Clientes (pedidos, aprovação e salas)

**Files:**
- Create: `src/lib/acesso/aprovar.ts`, `src/components/admin/SalasLiberadasDialog.tsx`, `src/components/admin/PedidosAcesso.tsx`
- Modify: `src/app/(app)/admin/clientes/actions.ts`, `src/app/(app)/admin/clientes/page.tsx`, `src/components/admin/ClientesAdmin.tsx`
- Test: `tests/lib/acesso/aprovar.test.ts`

**Interfaces:**
- Consumes: as RPCs da Task 3; `categoriaDoCliente`, `agruparPorCategoria` e `ROTULO_CATEGORIA` (Task 4); `alterarAtivo(id, ativo)` de `admin/usuarios/actions.ts`.
- Produces:
  - `aprovarComCompensacao(deps: { convidar: () => Promise<{ ok: true; userId: string } | { ok: false; error: string }>; vincular: (userId: string) => Promise<{ ok: true } | { ok: false; error: string }>; remover: (userId: string) => Promise<void> }): Promise<{ ok: true } | { ok: false; error: string }>`. Se `vincular` falhar, chama `remover(userId)` e devolve o erro do vínculo.
  - Actions em `clientes/actions.ts`, todas via `comAdmin` e com `revalidatePath('/admin/clientes')`:
    - `aprovarSolicitacao(id: string, salaIds: string[]): Promise<AdminResult>`. Recusa se `salaIds` vier vazio ou se o e-mail já tiver profile ("Já existe um usuário com este e-mail."). Usa `inviteUserByEmail` com `redirectTo: ${site}/auth/callback?next=/nova-senha` e `data: { nome }`, depois `rpc('aprovar_solicitacao')`, e em caso de falha `admin.auth.admin.deleteUser`.
    - `recusarSolicitacao(id: string): Promise<AdminResult>`: apaga a linha.
    - `contarReservasFora(clienteId: string, salaIds: string[]): Promise<AdminResult<number>>`.
    - `salvarSalasCliente(clienteId: string, salaIds: string[]): Promise<AdminResult>`.
  - `SalasLiberadasDialog`, props `{ titulo: string; salas: Sala[]; iniciais: string[]; aviso?: string; onConfirmar: (ids: string[]) => Promise<void>; onClose: () => void; aberto: boolean }`:
    - checkbox "Todas as salas" com estado indeterminado;
    - grupos "Sublocatário" e "Locatário";
    - botão de confirmar desabilitado com 0 marcadas.
  - `PedidosAcesso`, props `{ pedidos: { id; nome; email; telefone; created_at }[]; salas: Sala[] }`: só renderiza se houver pedidos. Tem Aprovar (abre o dialog) e Recusar (com AlertDialog de confirmação).
  - A tabela de `ClientesAdmin` ganha as colunas Categoria, Salas (quantidade) e Acesso ("Ativo", "Desativado" ou "sem login"), mais os botões "Salas" e "Desativar/Reativar acesso" nas linhas com login.
  - Em "Salas", antes de salvar, chama `contarReservasFora`. Se o resultado for maior que 0, o dialog mostra o aviso "Este profissional tem N reserva(s) futura(s) nas salas removidas. Elas continuam valendo, mas ele deixa de vê-las." e pede confirmação.

- [ ] **Step 1: Escrever os testes que falham** em `tests/lib/acesso/aprovar.test.ts`:
  - `sucesso não chama remover`;
  - `falha no convite não chama vincular nem remover`;
  - `falha no vínculo remove o usuário convidado e devolve o erro do vínculo` (Review Focus 4).

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/lib/acesso/aprovar.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Implementar `aprovar.ts`, as actions e os componentes.** A página carrega:
  - `clientes` com `profile_id`, `profiles(ativo)` e `clientes_salas(sala_id)`;
  - `solicitacoes_acesso` ordenado por `created_at`;
  - `salas` ativas com `categoria`.

  Bloqueie as actions no modo demonstração, como `convidarUsuario` já faz.

- [ ] **Step 4: Rodar e ver passar.** Rode também `npx tsc --noEmit`.

- [ ] **Step 5: Verificação manual** com `npm run dev` como admin:
  - o pedido da Task 5 aparece em Clientes;
  - Aprovar com 0 salas fica desabilitado;
  - aprovar com 2 salas cria a linha "Sublocatário · 2 · Ativo" e envia o e-mail;
  - Recusar remove o pedido.

- [ ] **Step 6: Commit.** `git commit -m "perfis: pedidos de acesso e salas liberadas na aba Clientes"`

---

### Task 7: Admin → Salas (categoria) e Admin → Usuários (admin/secretária)

**Files:**
- Modify: `src/app/(app)/admin/salas/actions.ts`, `src/components/admin/SalasAdmin.tsx`, `src/app/(app)/admin/salas/page.tsx`, `src/app/(app)/admin/usuarios/actions.ts`, `src/components/admin/UsuariosAdmin.tsx`, `src/app/(app)/admin/usuarios/page.tsx`

**Interfaces:**
- Produces:
  - `SalaInput` ganha `categoria: 'locatario' | 'sublocatario'`, validada no schema Zod da action.
  - `conviteSchema.role` e `alterarPerfil` passam a aceitar `z.enum(['admin','secretaria'])`. O convite de secretária grava `role: 'secretaria'` depois do convite, como já acontece com o admin.
  - A página de usuários lista só `role in ('admin','secretaria')`.

- [ ] **Step 1: Implementar.**
  - **Salas:** o formulário ganha "Categoria", um `NativeSelect` com Locatário/Sublocatário. A tabela ganha a coluna "Categoria" (Badge), e "Nova sala" vem com default `locatario`.
  - **Usuários:** o seletor oferece Administrador/Secretária, com rótulos vindos de `ROTULO_PERFIL`.

- [ ] **Step 2: Verificar.** `npx tsc --noEmit` sem erros e `npx vitest run` todo verde. Manualmente: trocar a Sala 5 para Sublocatário aparece na coluna, e convidar uma secretária a mostra na lista como "Secretária".

- [ ] **Step 3: Commit.** `git commit -m "perfis: categoria nas salas e usuários admin/secretária"`

---

### Task 8: Agenda por perfil

**Files:**
- Modify: `src/app/(app)/agenda/page.tsx`, `src/components/agenda/Agenda.tsx`, `src/components/agenda/ReservaModal.tsx`, `src/components/agenda/ReservaPainel.tsx`, `src/app/(app)/layout.tsx`

**Interfaces:**
- Consumes: `agenda_ocupado` (Task 2); `toOcupadoEvent`, `canEditReserva`, `ROTULO_PERFIL` e `Profile.cliente_id` (Task 4).
- Produces:
  - `Agenda` recebe `profile: Pick<Profile,'id'|'role'|'cliente_id'>`.
  - `ReservaModal` ganha `clienteFixo?: Cliente | null`. Quando presente, o campo Cliente mostra o nome só para leitura, sem o ClienteCombobox, e o envio usa `clienteFixo.id`.

- [ ] **Step 1: Implementar.**
  - **page.tsx:** repassa `cliente_id`. As salas e os clientes já chegam filtrados pelo RLS.
  - **Agenda, só para profissional:**
    - carrega `rpc('agenda_ocupado', { p_de, p_ate })` para o intervalo visível;
    - recarrega a cada 30 000 ms e em `visibilitychange` quando `document.visibilityState === 'visible'`;
    - junta os resultados com `toOcupadoEvent` aos eventos;
    - ignora `onSelectEvent` quando `e.ocupado`, e `eventPropGetter` adiciona a classe `agenda-evento--ocupado` (cinza, cursor padrão, em `agenda.css`);
    - sem nenhuma sala ativa, em vez do calendário mostra um card com "Nenhuma sala liberada para você ainda".
  - **ReservaModal, para profissional:** além da consulta atual de `reservas` da sala no dia, chama `agenda_ocupado` para o mesmo dia e soma os dois resultados em `ocupados`. Assim, as opções de horário não oferecem slots tomados por outras pessoas. `clienteFixo` = o cliente do profissional (vem em `props.clientes`, que pelo RLS contém só ele).
  - **ReservaPainel:** passa a aceitar `canEditReserva` com `cliente_id`.
  - **layout.tsx:**
    - `ROTULO` passa a ser `ROTULO_PERFIL`;
    - o cabeçalho mostra `{nome} · {ROTULO_PERFIL[role]}` para todos os perfis;
    - o banner de demonstração mostra links "Ver como …" para os outros dois perfis (`outrosPerfis` da Task 9; até lá, deixe o link apontando para `admin`).

- [ ] **Step 2: Verificar.** `npx tsc --noEmit` e `npx vitest run`, tudo verde. A verificação manual na interface fica para o fim da Task 9, com a seed.

- [ ] **Step 3: Commit.** `git commit -m "perfis: agenda por perfil com blocos Ocupado"`

---

### Task 9: Seed, modo demonstração e README

**Files:**
- Modify: `supabase/seed.sql`, `src/lib/demo.ts`, `src/app/demo/perfil/route.ts`, `src/app/(app)/layout.tsx`, `README.md`
- Test: `tests/db/06_seed.test.ts`, `tests/lib/demo.test.ts`

**Interfaces:**
- Produces:
  - Os e-mails de demonstração viram `{ admin: 'admin@teste.local', secretaria: 'secretaria@teste.local', profissional: 'profissional@teste.local' }`.
  - `outrosPerfis(role: Role): Role[]` (os dois perfis diferentes de `role`, na ordem admin, secretaria, profissional) substitui `outroPerfil`.
  - `/demo/perfil?como=` aceita os três perfis, com `admin` como fallback.
  - Seed:
    - usuário `a…02` = `profissional@teste.local` ("Profissional Teste");
    - novo usuário `a…03` = `secretaria@teste.local` ("Secretária Teste");
    - Sala 5 e Sala 6 com `categoria = 'sublocatario'`;
    - novo cliente "Profissional Teste" (`profile_id` = `a…02`) com Sala 5 e Sala 6 liberadas;
    - 2 linhas em `solicitacoes_acesso` (nomes e e-mails fictícios `@exemplo`).

    As reservas continuam sendo geradas como hoje.

- [ ] **Step 1: Atualizar os testes para falhar.**
  - `06_seed`:
    - os profiles esperados são `admin@teste.local/admin`, `profissional@teste.local/profissional` e `secretaria@teste.local/secretaria`;
    - `auth.identities` tem 3 linhas;
    - novo teste: `profissional de teste tem cliente ligado e 2 salas sublocatario liberadas`;
    - novo teste: `há 2 pedidos de acesso pendentes`.
  - `demo.test.ts`: `outrosPerfis('secretaria')` → `['admin','profissional']`.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/db/06_seed.test.ts tests/lib/demo.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Implementar a seed, `demo.ts`, a rota de demonstração e os links do banner** (`layout.tsx`).

- [ ] **Step 4: Atualizar o `README.md`.**
  - Troque os perfis e os logins de teste.
  - Acrescente a seção "Pedido de acesso": o link `/solicitar-acesso` para o site da empresa, o texto sugerido para o template de convite no Supabase ("Seu acesso ao Agendamento de Salas foi liberado. Clique para criar sua senha.") e o aviso do limite de e-mail do SMTP padrão.

- [ ] **Step 5: Rodar toda a suíte.** `npx vitest run` e `npx tsc --noEmit`. Esperado: tudo PASS.

- [ ] **Step 6: Verificação manual completa** com `npm run dev` em modo demonstração:
  - **Profissional:** vê só as Salas 5 e 6. As reservas de outros aparecem cinza, como "Ocupado", e não abrem. Ele cria uma reserva com o cliente fixo.
  - **Secretária:** vê só as Salas 5 e 6, com todos os detalhes, e não vê os menus Dashboard e Administração.
  - **Admin:** vê os 2 pedidos em Clientes.

- [ ] **Step 7: Commit.** `git commit -m "perfis: seed, modo demonstração e README"`
