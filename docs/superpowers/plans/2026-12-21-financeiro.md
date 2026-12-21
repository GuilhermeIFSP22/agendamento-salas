# Financeiro (parte 2) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar valor às salas (mensal para Locatário, por hora para Sublocatário). Gravar o valor por hora em cada reserva no momento da locação. Mostrar o faturamento previsto no dashboard.

**Architecture:** Três tabelas novas, só para admin: `salas_valor_hora`, `salas_valores_mensais` (com data de validade) e `reservas_valores` (o valor gravado por reserva, escrito só por trigger). Os cálculos ficam em RPCs `security definer` com `exigir_admin()`, e o front só exibe.

**Tech Stack:** Postgres/Supabase, Next.js 16, Recharts, Vitest + PGlite.

**Spec:** [docs/superpowers/specs/2026-12-21-financeiro-design.md](../specs/2026-12-21-financeiro-design.md)

## Global Constraints
- Valores em `numeric(12,2)`, sempre `>= 0`. Exibição com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
- Tipo de cobrança vem de `salas.categoria`: `locatario` é mensal e `sublocatario` é por hora.
- Mensal proporcional: `valor_vigente_no_dia / dias_do_mês`, para cada dia do período em que a sala está ativa (fechamentos contam).
- Só o admin lê ou escreve valores. `reservas_valores` não aceita escrita de nenhum usuário, só da trigger.
- As tabelas de valores ficam fora da publicação `supabase_realtime`.
- Testes: `npx vitest run <arquivo>`. Se o Node não for achado no PowerShell, use `$env:Path += ";$env:LOCALAPPDATA\Programs\nodejs"`.

## Review Focus
1. Uma reserva movida da sala Sublocatário A para a B. Esperado: grava o valor atual de B. Teste na Task 1.
2. Um profissional tentando inserir ou alterar `reservas_valores` direto pela API. Esperado: recusado. Teste na Task 1.
3. Um reajuste mensal no meio do período. Esperado: os dias antes usam o valor antigo, e os dias depois, o novo. Teste na Task 2.
4. Um período que corta um mês ao meio, por exemplo de 15 a 31 de março. Esperado: 17/31 do valor mensal. Teste na Task 2.
5. Uma reserva em sala Sublocatário sem valor cadastrado. Esperado: soma R$ 0 e aparece em `reservas_sem_valor`. Teste na Task 2.

---

### Task 1: Tabelas de valores e gravação na reserva
**Files:** Create `supabase/migrations/20261221000011_financeiro_valores.sql`; Test `tests/db/10_financeiro_valores.test.ts`

**Interfaces (Produces):**
- Tabelas `salas_valor_hora(sala_id pk, valor, atualizado_em)`, `salas_valores_mensais(id, sala_id, vigente_desde, valor, criado_por, created_at, unique(sala_id, vigente_desde))` e `reservas_valores(reserva_id pk → reservas on delete cascade, valor_hora numeric(12,2) null)`.
- RLS:
  - nas duas tabelas de sala, `for all` só para `is_admin()`;
  - em `reservas_valores`, só `select` para `is_admin()`, sem policy de escrita.
- Função `valor_mensal_vigente(p_sala uuid, p_dia date) returns numeric` (security definer; a maior `vigente_desde` que não passa do dia).
- Trigger `after insert or update of inicio, fim, sala_id on reservas` → função `gravar_valor_reserva()` (security definer). No INSERT, ou quando `inicio`, `fim` ou `sala_id` mudam, faz upsert em `reservas_valores` com `case when categoria='sublocatario' then (select valor from salas_valor_hora where sala_id = new.sala_id) end`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `reserva em sala por hora grava o valor atual`.
  - `reserva em sala mensal grava nulo`.
  - `editar só o título mantém o valor mesmo após reajuste`.
  - `remarcar o horário adota o valor novo`.
  - `mudar de sala adota o valor da sala nova` (Review Focus 1).
  - `sala sem valor grava nulo`.
  - `profissional e secretária não leem reservas_valores nem salas_valor_hora nem salas_valores_mensais` (0 linhas).
  - `profissional não escreve em reservas_valores` (insert com `42501`; update com 0 linhas; Review Focus 2).
  - `admin lê`.
  - `valor_mensal_vigente pega a versão certa`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Escrever a migration.**
- [ ] **Step 4: Rodar e ver passar.** Depois rode `npx vitest run tests/db` (tudo verde).
- [ ] **Step 5: Commit.** `financeiro: tabelas de valores e valor gravado na reserva`

### Task 2: Métricas financeiras
**Files:** Create `supabase/migrations/20261221000012_financeiro_metricas.sql`; Test `tests/db/11_financeiro_metricas.test.ts`

**Interfaces (Produces, todas `security definer` + `exigir_admin()`):**
- `financeiro_mensal_dias(p_de date, p_ate date, p_salas uuid[]) returns table (sala_id uuid, dia date, valor numeric)`. É a base: salas `locatario`, dias ativos (`ativa_desde` e `salas_inatividade`, como em `ocupacao_celulas`), com `valor_mensal_vigente / dias_do_mês` (nulo se não houver valor).
- `financeiro_kpis(p_de, p_ate, p_salas) returns table (faturamento_total, faturamento_mensal, faturamento_hora, receita_perdida, receita_por_hora_reservada, reservas_sem_valor int, salas_sem_valor int)`, todos numeric com 2 casas, exceto as contagens.
  - **Por hora:** reservas `confirmada` com dia (`inicio` em SP) no período: `sum(horas × valor_hora)`.
  - **Receita perdida:** o mesmo cálculo para as `cancelada`.
  - **`receita_por_hora_reservada`:** `faturamento_hora ÷ horas` das reservas confirmadas com valor (nulo se 0).
  - **`reservas_sem_valor`:** confirmadas em sala `sublocatario` com valor nulo ou sem linha.
  - **`salas_sem_valor`:** salas locatario com algum dia ativo sem valor.
- `financeiro_por_sala(...) returns table (sala_id, nome, cor, categoria, valor)`, ordenada por valor desc. Inclui salas com valor 0 que estiveram ativas.
- `financeiro_evolucao(..., p_granularidade text default 'semana') returns table (periodo date, mensal numeric, hora numeric)`.
- `ranking_clientes`: **drop e create** com a coluna nova `valor numeric`. Soma o valor por hora das reservas do cliente com a parte mensal: o valor das salas locatario liberadas (`clientes_salas`) dividido pelo número de clientes que têm aquela sala. Continua ordenado por horas e com `p_limite`.

- [ ] **Step 1: Escrever os testes que falham.** Use as datas de março de 2030 (31 dias).
  - `mês inteiro dá o valor mensal`: R$ 3.100,00 de 01 a 31/03.
  - `meio mês proporcional`: de 15 a 31/03 → 3100 × 17/31 = 1700,00 (Review Focus 4).
  - `reajuste no meio do período` (Review Focus 3): 3100 até 14/03 e 6200 a partir de 15/03 → 1400 + 3400 = 4800,00.
  - `dias de sala inativa não contam`.
  - `por hora soma horas × valor gravado` e `receita perdida soma canceladas`.
  - `reserva sem valor conta em reservas_sem_valor e soma zero` (Review Focus 5).
  - `salas_sem_valor`.
  - `financeiro_por_sala` e `financeiro_evolucao` com totais coerentes.
  - `ranking divide o mensal entre clientes da mesma sala`.
  - `não-admin recebe SOMENTE_ADMIN` e `anon não executa`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Escrever a migration.**
- [ ] **Step 4: Rodar e ver passar**, incluindo `tests/db/05_metricas.test.ts`, que usa `ranking_clientes`.
- [ ] **Step 5: Commit.** `financeiro: métricas de faturamento`

### Task 3: Valores na aba Salas
**Files:** Modify `src/lib/dashboard/periodos.ts`, `src/app/(app)/admin/salas/actions.ts`, `src/app/(app)/admin/salas/page.tsx`, `src/components/admin/SalasAdmin.tsx`; Create `src/lib/financeiro/valores.ts`; Test `tests/lib/dashboard/periodos.test.ts`, `tests/lib/financeiro/valores.test.ts`

**Interfaces:**
- `formatMoeda(v: number | null | undefined): string`: `'R$ 1.234,56'`, com `'—'` para nulo.
- `type ValorMensal = { vigente_desde: string; valor: number }` e `valorVigente(versoes: ValorMensal[], dia: string): number | null`.
- `rotuloValorSala(categoria, valorHora: number | null, mensalHoje: number | null): string`: `'R$ 80,00 / hora'`, `'R$ 3.000,00 / mês'` ou `'—'`.
- Actions (via `comAdmin`):
  - `salvarValorHora(salaId: string, valor: number | null)`: upsert, ou delete quando nulo;
  - `salvarValorMensal(salaId: string, vigenteDesde: string, valor: number)`: upsert em `(sala_id, vigente_desde)`;
  - `excluirValorMensal(id: string)`.
- A página carrega `salas_valor_hora` e `salas_valores_mensais`, e passa para `SalasAdmin` como `valores: { hora: Record<string, number>; mensais: Record<string, (ValorMensal & { id: string })[]> }`.
- `SalasAdmin`:
  - coluna "Valor";
  - no formulário, um campo conforme a categoria: "Valor por hora (R$)", ou "Valor mensal (R$)" mais "Válido a partir de" e a lista "Histórico de valores" com excluir.

  Os valores são salvos junto com "Salvar" quando preenchidos.

- [ ] **Step 1: Testes que falham:**
  - `formatMoeda(1234.5)` → `'R$ 1.234,50'` (normalize o espaço não separável no teste) e `formatMoeda(null)` → `'—'`;
  - `valorVigente` pega a maior data que não passa do dia, e devolve nulo antes da primeira;
  - `rotuloValorSala` nos três casos.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar.** Depois `npx tsc --noEmit` (só os erros de base `PageProps/LayoutProps`) e `npx eslint src`.
- [ ] **Step 5: Commit.** `financeiro: valores na aba Salas`

### Task 4: Financeiro no dashboard
**Files:** Create `src/components/dashboard/KpisFinanceiro.tsx`, `src/components/dashboard/FaturamentoPorSala.tsx`, `src/components/dashboard/EvolucaoFaturamento.tsx`; Modify `src/app/(app)/dashboard/page.tsx`, `src/components/dashboard/RankingClientes.tsx`, `src/components/dashboard/dashboard.css`

**Interfaces:**
- `type KpisFin = { faturamento_total; faturamento_mensal; faturamento_hora; receita_perdida; receita_por_hora_reservada: number | null; reservas_sem_valor: number; salas_sem_valor: number }`.
- `FaturamentoPorSala({ dados: { sala_id; nome; cor; categoria; valor }[] })`: barras horizontais no mesmo padrão de `OcupacaoPorSala`, com o rótulo em R$.
- `EvolucaoFaturamento({ dados: { periodo; mensal; hora }[]; granularidade })`: barras empilhadas no Recharts, com as séries "Aluguéis mensais" (`--viz-series-1`) e "Locações por hora" (`--viz-series-2`, nova no CSS) e legenda.
- `ClienteRanking` ganha `valor: number`, com a coluna "Valor".
- Cartões: "Faturamento previsto", "Aluguéis mensais", "Locações por hora" (detalhe: `R$ x por hora reservada`) e "Receita perdida" (detalhe: "reservas canceladas").
- Aviso: "⚠ N reservas e M salas sem valor cadastrado no período", só quando `> 0`.
- Título da página: "Dashboard de ocupação e faturamento".

- [ ] **Step 1: Ler a skill `dataviz`** antes do código dos gráficos.
- [ ] **Step 2: Implementar.** Verifique com `npx tsc --noEmit`, `npx eslint src` e `npx vitest run tests/lib`.
- [ ] **Step 3: Commit.** `financeiro: faturamento no dashboard`

### Task 5: Seed e README
**Files:** Modify `supabase/seed.sql`, `tests/db/06_seed.test.ts`, `README.md`

- Seed:
  - valores mensais das Salas 1 a 4, com início há 1 ano, e um reajuste de +10% na Sala 1 há 2 meses;
  - Salas 5 e 6 com valor por hora atual;
  - `reservas_valores` das reservas existentes nas Salas 5 e 6: valor antigo (−10%) para as reservas com início há mais de 45 dias e valor atual para o resto.
- [ ] **Step 1: Teste que falha** em `06_seed`: `financeiro de teste tem valores` → `financeiro_kpis(current_date-90, current_date+30)` como admin com `faturamento_mensal > 0`, `faturamento_hora > 0`, `reservas_sem_valor = 0` e `salas_sem_valor = 0`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar a seed.**
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Atualizar o README**: as migrations vão até `…000012`, e a seção "Valores e faturamento" explica as regras.
- [ ] **Step 6: Rodar a suíte completa.** `npx vitest run`, tudo verde.
- [ ] **Step 7: Commit.** `financeiro: seed e README`
