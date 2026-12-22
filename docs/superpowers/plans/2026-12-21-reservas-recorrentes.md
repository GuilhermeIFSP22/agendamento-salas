# Reservas recorrentes (séries) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar reservas semanais, quinzenais ou mensais em série, pulando e reportando as datas com problema, e editar ou cancelar "só esta" ou "esta e as próximas".

**Architecture:** Tabela `series` + `reservas.serie_id/serie_ordem`. Funções SQL `security invoker` (`criar_serie`, `cancelar_serie_a_partir`, `alterar_serie_a_partir`) inserem ou alteram reservas comuns, então RLS, gatilhos, financeiro e auditoria valem por sessão. Cada data roda numa subtransação: os erros esperados viram itens do resumo. O front calcula a prévia das datas e mostra o resumo e o diálogo de escopo.

**Tech Stack:** Next.js 16 (App Router), Supabase Postgres (plpgsql), Zod, date-fns, Vitest + PGlite + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-21-reservas-recorrentes-design.md`

## Global Constraints

- Base: branch `conflito-na-agenda`. Novas migrations: `20261221000016_series.sql`, `…017_criar_serie.sql`, `…018_series_a_partir.sql`.
- Fuso `America/Sao_Paulo`; sessão nunca atravessa o dia.
- Frequências: `semanal` (+7 dias), `quinzenal` (+14), `mensal` (mesmo dia do mês; sem esse dia no mês → `dia_inexistente`).
- Limite: `data_fim <= data_inicio + interval '6 months'`.
- Motivos de data pulada: `ocupado` (23P01), `fechado` (DIA_FECHADO), `fora_do_horario`, `sala_inativa`, `passado` (PASSADO_SOMENTE_ADMIN), `dia_inexistente`, `pedido_pendente` (CANCELAMENTO_PENDENTE, só na alteração). Qualquer outro erro aborta a operação inteira.
- Sem sessões criadas → `SERIE_SEM_SESSOES` (P0001) com `DETAIL` = JSON das puladas; nada fica gravado.
- Padrões de "Termina após N": semanal 12, quinzenal 6, mensal 6.
- Rótulos pt-BR dos motivos: ocupado → "horário ocupado"; fechado → "unidade fechada"; fora_do_horario → "fora do horário de funcionamento"; sala_inativa → "sala inativa"; passado → "data no passado"; dia_inexistente → "dia inexistente no mês"; pedido_pendente → "há pedido de cancelamento pendente".

## Review Focus

1. **Início no meio da tarde de hoje (profissional):** a primeira data com fim já passado é pulada como `passado`, e as seguintes são criadas. (Teste na Task 2.)
2. **Mover a série inteira uma semana para frente:** todas as sessões andam, sem conflito consigo mesmas. (Teste na Task 3.)
3. **Profissional cancela "esta e as próximas" começando numa sessão com menos de 24h:** a primeira vira pedido pendente e as outras são canceladas. (Teste na Task 3.)
4. **Série criada pela secretária para o cliente do profissional:** o profissional vê, edita e cancela as sessões (dono = cliente). (Teste na Task 3.)
5. **Profissional tenta criar série em sala não liberada ou para outro cliente:** a operação inteira falha com `42501` e nada fica gravado. (Teste na Task 2.)

---

## File Structure

```
supabase/migrations/20261221000016_series.sql          # tabela series, colunas em reservas, RLS
supabase/migrations/20261221000017_criar_serie.sql     # criar_serie
supabase/migrations/20261221000018_series_a_partir.sql # cancelar_/alterar_serie_a_partir
tests/db/14_series.test.ts
src/lib/series/datas.ts        # gerarDatas, dataFimPorSessoes, previaSerie
src/lib/series/motivos.ts      # ROTULO_MOTIVO, resumoTexto
src/lib/series/schema.ts       # serieInputSchema (zod)
src/app/(app)/agenda/series-actions.ts
src/components/agenda/RepetirCampos.tsx
src/components/agenda/ResumoSerieDialog.tsx
src/components/agenda/EscopoSerieDialog.tsx
tests/lib/series/{datas,motivos,schema}.test.ts
tests/components/EscopoSerieDialog.test.tsx
```

---

### Task 1: Schema de séries e RLS

**Files:** Create `supabase/migrations/20261221000016_series.sql`, `tests/db/14_series.test.ts`. Modify `src/lib/types/domain.ts`.

**Interfaces:**
- Produces:
  - `series(id uuid pk, sala_id uuid not null → salas, cliente_id uuid null → clientes, titulo text not null check 1..120, observacoes text, frequencia text check in ('semanal','quinzenal','mensal'), data_inicio date, data_fim date, hora_inicio time, hora_fim time, criado_por uuid not null → profiles, created_at)`;
  - check `hora_fim > hora_inicio`, `data_fim >= data_inicio`, `data_fim <= data_inicio + interval '6 months'`;
  - `reservas.serie_id uuid null → series on delete set null`, `reservas.serie_ordem int null`, índice em `reservas(serie_id)`;
  - RLS em `series`:
    - select: `public.is_admin() or criado_por = auth.uid() or exists (select 1 from reservas r where r.serie_id = series.id)` (o subselect já passa pelo RLS de reservas);
    - insert e update: mesmas condições de `reservas_insert`/`reservas_update` (migration 0008/0010), usando `sala_id`/`cliente_id` da série e `criado_por = auth.uid()` no insert;
    - sem policy de delete;
  - TS: `Reserva` ganha `serie_id: string | null; serie_ordem: number | null`. Novo `Serie` com as colunas acima e `Frequencia = 'semanal' | 'quinzenal' | 'mensal'`.

- [ ] **Step 1: Testes** (harness atual: `createUser`, `createProfissional`, `createSala`, `as`):
  - `throws_ok` insert em `series` com `data_fim = data_inicio + 7 meses` → `23514`.
  - Profissional insere `series` em sala liberada com o próprio cliente → ok; em sala não liberada → `42501`; com `cliente_id` de outro → `42501`.
  - Secretária: insert em sala sublocatário ok; em sala locatário → `42501`.
  - Profissional sem reservas da série alheia não a enxerga (select → 0 linhas).
- [ ] **Step 2:** `npx vitest run tests/db/14` → FAIL.
- [ ] **Step 3:** Escrever a migration e os tipos.
- [ ] **Step 4:** `npx vitest run tests/db` → PASS (os testes antigos continuam verdes).
- [ ] **Step 5:** Commit `feat(series): schema de séries e RLS`.

---

### Task 2: `criar_serie`

**Files:** Create `supabase/migrations/20261221000017_criar_serie.sql`. Modify `tests/db/14_series.test.ts`.

**Interfaces:**
- Produces: `public.criar_serie(p_sala uuid, p_cliente uuid, p_titulo text, p_observacoes text, p_frequencia text, p_data_inicio date, p_data_fim date, p_hora_inicio time, p_hora_fim time) returns jsonb`, **security invoker**, `grant execute to authenticated`.
  - Retorno: `{"serie_id": uuid, "criadas": [{"data": "yyyy-mm-dd", "reserva_id": uuid}], "puladas": [{"data": "...", "motivo": "<código>"}]}`, com datas em ordem.
  - `serie_ordem` = índice 1..N da ocorrência prevista, contando também as puladas.
  - Ocorrências mensais: para k = 0.., `make_date(ano, mes+k, dia_de_inicio)`; quando o dia não existe, registra `dia_inexistente` com a data do 1º dia daquele mês.
  - `inicio`/`fim` de cada sessão: `(data + hora) at time zone 'America/Sao_Paulo'`.
  - Cada INSERT fica em `begin … exception when … end`. Mapeie `exclusion_violation` → `ocupado`; `raise_exception` com SQLERRM nos códigos da Global Constraints → o motivo correspondente; outros → `raise` (aborta).
  - Zero criadas: `raise exception 'SERIE_SEM_SESSOES' using detail = <json puladas>`.

- [ ] **Step 1: Testes** (datas em 2030, horário seg–sex 08–18 do seed de migration; 2030-03-05 = terça):
  - Semanal 2030-03-05..2030-03-26, 10:00–11:00, admin → 4 criadas, `serie_ordem` 1..4, todas com `serie_id`.
  - Reserva prévia em 2030-03-12 10:30–11:30 → pulada `ocupado`; fechamento em 2030-03-19 → `fechado`; criadas = 2.
  - Quinzenal 2030-03-05..2030-04-02 → datas 03-05, 03-19, 04-02.
  - Mensal a partir de 2030-01-31 até 2030-04-30, num horário com sábados e domingos abertos (inserir versão de horário que abre todo dia) → criadas 01-31 e 03-31; puladas `dia_inexistente` em fevereiro e abril.
  - Todas as datas puladas → `throws_ok … 'SERIE_SEM_SESSOES'`, e `select count(*) from series` = 0.
  - Review Focus 5: profissional, sala não liberada → `42501`; `series` e `reservas` vazias.
  - Review Focus 1: profissional com uma série semanal cuja 1ª data é hoje e o horário já terminou (montar com um horário que abre o dia todo e `hora_fim` = início da hora atual arredondado) → 1ª pulada `passado`, 2ª criada.
  - O financeiro grava valor nas sessões: com `salas_valor_hora` definido, cada reserva criada tem linha em `reservas_valores`.
- [ ] **Step 2:** FAIL. **Step 3:** migration. **Step 4:** `npx vitest run tests/db` → PASS.
- [ ] **Step 5:** Commit `feat(series): criar_serie com datas puladas`.

---

### Task 3: "Esta e as próximas" no banco

**Files:** Create `supabase/migrations/20261221000018_series_a_partir.sql`. Modify `tests/db/14_series.test.ts`.

**Interfaces:**
- Produces (security invoker, `grant execute to authenticated`):
  - `public.cancelar_serie_a_partir(p_reserva uuid, p_motivo text default null) returns jsonb` → `{"canceladas": int, "pedidos_criados": int, "falhas": [{"data","motivo"}]}`.
    - Alvo: reservas `confirmada` com `serie_id` da reserva dada e `inicio >= inicio da dada`, em ordem.
    - Para cada uma: `update status = 'cancelada'`. Com `CANCELAMENTO_REQUER_ACEITE`, chama `solicitar_cancelamento(id, p_motivo)` e incrementa `pedidos_criados`; se essa chamada falhar com `PEDIDO_JA_EXISTE`, conta como falha `pedido_pendente`. Linhas sem permissão (0 afetadas) não entram em nenhuma contagem.
    - A reserva dada sem `serie_id` → `raise 'NAO_E_SERIE'`.
  - `public.alterar_serie_a_partir(p_reserva uuid, p_sala uuid, p_titulo text, p_observacoes text, p_cliente uuid, p_desloc_inicio interval, p_desloc_fim interval) returns jsonb` → `{"alteradas": int, "falhas": [{"data","motivo"}]}`.
    - Ordem: `p_desloc_inicio > interval '0'` → `order by inicio desc`; caso contrário `asc`.
    - Cada update numa subtransação; erros mapeados como em `criar_serie`, mais `CANCELAMENTO_PENDENTE` → `pedido_pendente`.
    - Depois, atualiza `series.sala_id`, `hora_inicio`/`hora_fim` (somando os deslocamentos) e `titulo`, se houver ao menos uma alterada.

- [ ] **Step 1: Testes** (as datas dependem do momento do teste: reutilize o helper `slot()` de `13_cancelamentos.test.ts` e uma versão de horário que abre o dia todo, todos os dias):
  - Review Focus 2: série semanal de 4 sessões, `alterar_serie_a_partir(sessão1, mesma sala, …, '7 days', '7 days')` → `alteradas = 4`, `falhas = []`, cada `inicio` +7 dias.
  - Alterar +1h com uma reserva alheia ocupando o novo horário da sessão 3 → `alteradas = 3`, falha `ocupado` na data da sessão 3, que mantém o horário antigo.
  - Admin `cancelar_serie_a_partir(sessão2)` → sessões 2..4 canceladas, a 1 continua confirmada.
  - Review Focus 3: profissional, série com a sessão 1 daqui a ~2h e as seguintes semanais → `cancelar_serie_a_partir(sessão1, 'alta')` → `pedidos_criados = 1`, `canceladas = 3`, pedido pendente com motivo 'alta'.
  - Review Focus 4: série criada pela secretária (sala sublocatário) com `cliente_id` do profissional → o profissional executa `alterar_serie_a_partir` com sucesso.
  - Reserva avulsa → `NAO_E_SERIE`.
- [ ] **Step 2:** FAIL. **Step 3:** migration. **Step 4:** `npx vitest run tests/db` → PASS.
- [ ] **Step 5:** Commit `feat(series): cancelar e alterar esta e as próximas`.

---

### Task 4: Regras de série no front (datas, motivos, schema)

**Files:** Create `src/lib/series/{datas,motivos,schema}.ts`, `tests/lib/series/{datas,motivos,schema}.test.ts`. Modify `src/lib/reservas/errors.ts` (+ test).

**Interfaces:**
- `gerarDatas(f: Frequencia, inicio: string, fim: string): { data: string; existe: boolean }[]`: yyyy-MM-dd; no mensal, `existe=false` para meses sem o dia, com data = 1º do mês.
- `dataFimPorSessoes(f: Frequencia, inicio: string, n: number): string`: data da n-ésima ocorrência; mensal pulando meses sem o dia não conta como ocorrência.
- `limiteFim(inicio: string): string`: inicio + 6 meses.
- `previaSerie(f, inicio, fim, horaIni, horaFim): string` → ex.: `"4 sessões · terças, 10:00–11:00 · de 05/03 a 26/03"`; quinzenal/mensal: `"a cada 2 semanas, terças"` / `"todo dia 31"`.
- `ROTULO_MOTIVO: Record<MotivoSerie, string>` (Global Constraints); `resumoTexto(criadas: number, total: number): string` → `"10 de 12 sessões criadas"`.
- `serieInputSchema` (zod): `{ sala_id, cliente_id|null, titulo 1–120, observacoes?, frequencia, data_inicio, data_fim, hora_inicio 'HH:MM', hora_fim 'HH:MM' }` com refinements: `hora_fim > hora_inicio`, `data_fim >= data_inicio`, `data_fim <= limiteFim(data_inicio)` → mensagem "A série pode durar no máximo 6 meses.".
- `mapDbError`: `SERIE_SEM_SESSOES` → "Nenhuma sessão pôde ser criada: todas as datas estão indisponíveis."; `NAO_E_SERIE` → "Esta reserva não faz parte de uma série.".

- [ ] **Step 1: Testes:**
  - `gerarDatas('quinzenal','2030-03-05','2030-04-02')` → `['2030-03-05','2030-03-19','2030-04-02']`.
  - mensal `'2030-01-31'..'2030-04-30'` → existe: [true,false,true,false].
  - `dataFimPorSessoes('semanal','2030-03-05',12)` → `'2030-05-21'`.
  - `previaSerie('semanal','2030-03-05','2030-03-26','10:00','11:00')` → `'4 sessões · terças, 10:00–11:00 · de 05/03 a 26/03'`.
  - Schema: 7 meses → erro com a mensagem; hora_fim <= hora_inicio → erro.
  - `mapDbError` dos dois códigos.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npx vitest run tests/lib` → PASS.
- [ ] **Step 5:** Commit `feat(series): regras de datas, prévia e motivos`.

---

### Task 5: Server Actions de série

**Files:** Create `src/app/(app)/agenda/series-actions.ts`.

**Interfaces:**
- `criarSerie(input: SerieInput): Promise<ActionResult<{ serieId: string; criadas: { data: string; reservaId: string }[]; puladas: { data: string; motivo: MotivoSerie }[] }>>`. Em `SERIE_SEM_SESSOES`, retorna `{ ok:false, error, puladas }` lidas do `details`.
- `cancelarSerieAPartir(reservaId: string, motivo: string | null): Promise<ActionResult<{ canceladas: number; pedidosCriados: number; falhas: {data; motivo}[] }>>`.
- `alterarSerieAPartir(reservaId: string, mudanca: { sala_id: string; titulo: string; observacoes: string | null; cliente_id: string | null; deslocInicioMin: number; deslocFimMin: number }): Promise<ActionResult<{ alteradas: number; falhas: {data; motivo}[] }>>`. Converte minutos em `interval` como `'<n> minutes'`.
- Todas: `getSessionProfile()` → NAO_LOGADO; validam com zod; `revalidatePath('/agenda')` e `'/cancelamentos'`.
- Parser puro testável em `src/lib/series/motivos.ts`: `parseResultadoSerie(json: unknown)` (camelCase) e `parsePuladas(details?: string)`. Teste em `motivos.test.ts`: JSON do banco → objeto camelCase; details malformado → `[]`.

- [ ] **Step 1:** Testes dos parsers. **Step 2:** FAIL. **Step 3:** implementar os parsers e as actions. **Step 4:** `npx vitest run tests/lib` → PASS; `npx tsc --noEmit -p .` limpo.
- [ ] **Step 5:** Commit `feat(series): server actions`.

---

### Task 6: Criar série no formulário + resumo

**Files:** Create `src/components/agenda/RepetirCampos.tsx`, `src/components/agenda/ResumoSerieDialog.tsx`. Modify `src/components/agenda/ReservaModal.tsx`, `src/components/agenda/Agenda.tsx`.

**Interfaces:**
- `RepetirCampos({ dataInicio, horaInicio, horaFim, valor, onChange })`, com `valor: { frequencia: Frequencia | null; termina: 'data' | 'sessoes'; dataFim: string; sessoes: number }`. Mostra select Repetir (Não repetir/Toda semana/A cada 2 semanas/Todo mês), radios Termina e a prévia (`previaSerie`). Ao escolher a frequência, aplica o padrão de N (12/6/6). `max` da data = `limiteFim`; N máximo = número de ocorrências até `limiteFim`.
- `ResumoSerieDialog({ resultado: { criadas; puladas; total } | null, onClose, onVerNaAgenda })`: título `resumoTexto(...)`; lista "dd/MM — rótulo" das puladas.
- ReservaModal: só na criação (sem `draft.id`) renderiza `RepetirCampos`. Ao salvar com frequência → `criarSerie`. `onSaved` passa a aceitar `Reserva[]` via nova prop `onSerieCriada(resultado)`. Sem puladas → toast "N sessões criadas"; com puladas → abre `ResumoSerieDialog`; `ok:false` com puladas → mostra o mesmo diálogo com 0 criadas.
- Agenda: após criar a série, recarrega o período visível (refetch) e inclui `serie_id, serie_ordem` em `RESERVA_CAMPOS`.

- [ ] **Step 1: Teste de componente** `tests/components/RepetirCampos.test.tsx`: escolher "Toda semana" com início 2030-03-05 mostra o padrão de 12 sessões e a prévia contendo "12 sessões"; trocar para "Termina em" 2030-03-26 mostra "4 sessões".
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npx vitest run tests/components` e `npx tsc --noEmit -p .` → PASS.
- [ ] **Step 5:** Commit `feat(series): repetir no formulário e resumo da criação`.

---

### Task 7: Escopo "só esta / esta e as próximas" na agenda

**Files:** Create `src/components/agenda/EscopoSerieDialog.tsx`, `tests/components/EscopoSerieDialog.test.tsx`. Modify `src/components/agenda/Agenda.tsx`, `ReservaModal.tsx`, `ReservaPainel.tsx`, `ListaView.tsx`.

**Interfaces:**
- `EscopoSerieDialog({ aberto: boolean, acao: 'editar' | 'cancelar', onEscolher: (e: 'so-esta' | 'proximas') => void, onVoltar: () => void })`. Botões: "Só esta sessão", "Esta e as próximas", "Voltar".
- Agenda `salvarMovimento`: se `antes.serie_id`, guarda o movimento pendente e abre o diálogo. "Só esta" → fluxo atual; "Esta e as próximas" → `alterarSerieAPartir(antes.id, { sala_id, titulo, observacoes, cliente_id, deslocInicioMin, deslocFimMin })` (diferença em minutos entre os novos e os antigos início/fim) + refetch + toast/resumo de falhas; "Voltar" → nada (o bloco volta).
- ReservaModal (edição de sessão de série): o botão Salvar abre o diálogo. "Esta e as próximas" calcula o deslocamento a partir de data/hora do formulário menos o original.
- ReservaPainel: selo `Série semanal · sessão {serie_ordem}` (quinzenal/mensal conforme a série; frequência lida via `series` por `serie_id` no painel); nas ações de cancelamento, um item extra **"Cancelar esta e as próximas"** (ConfirmarComMotivo, motivo opcional) → `cancelarSerieAPartir`, com toast "X canceladas · Y viraram pedido de cancelamento".
- ListaView: ícone `Repeat` (lucide) ao lado do título quando `e.reserva.serie_id`.

- [ ] **Step 1: Teste de componente** EscopoSerieDialog: clicar "Esta e as próximas" chama `onEscolher('proximas')`; "Voltar" chama `onVoltar`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS; `npm run build` ok.
- [ ] **Step 5:** Commit `feat(series): editar e cancelar esta e as próximas na agenda`.

---

### Task 8: Seed e README

**Files:** Modify `supabase/seed.sql`, `tests/db/06_seed.test.ts`, `README.md`.

- [ ] **Step 1: Teste do seed:** existe ao menos 1 série quinzenal com `cliente_id` do profissional de teste e 1 semanal da secretária; a semanal tem uma data a menos que as ocorrências previstas (pulada no feriado fictício).
- [ ] **Step 2:** FAIL. **Step 3:** No seed, criar as séries inserindo `series` e as reservas diretamente, com `serie_id`/`serie_ordem`, pulando as datas ocupadas ou de fechamento. O seed roda sem `auth.uid()`, então não usa `criar_serie`. Inclua a semanal na semana do feriado. README: seção "Reservas recorrentes" (como usar, limite de 6 meses, datas puladas, "esta e as próximas", migrations 0016–0018).
- [ ] **Step 4:** `npx vitest run tests/db/06` → PASS; `npm test` completo verde.
- [ ] **Step 5:** Commit `docs(series): seed e README`.
