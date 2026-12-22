# Repetir: novas opções (diária, anual, personalizada; limite 12 meses) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** O campo Repetir passa a ter Não repetir · Todos os dias · Toda semana · A cada 2 semanas · Todo mês · Todos os anos · Personalizado. O limite das séries passa a 12 meses.

**Spec:** `docs/superpowers/specs/2026-12-21-reservas-recorrentes-design.md` §7 (Revisão 2).

## Global Constraints

- `Frequencia = 'diaria' | 'semanal' | 'quinzenal' | 'mensal' | 'anual' | 'personalizada'`; `Unidade = 'dia' | 'semana' | 'mes'`; `dias_semana`: inteiros 0 (dom) a 6 (sáb), ordenados e sem repetição.
- Limite: `data_fim <= data_inicio + interval '12 months'` (Postgres limita ao último dia do mês). A mensagem do front passa a ser "A série pode durar no máximo 12 meses.".
- **Diária:** gera só os dias com horário vigente aberto (`faixa_do_dia(dia).abre is not null`). Os dias fechados não entram em criadas nem em puladas. Fechamento → `fechado`.
- **Anual:** mesmo dia e mês. Data inexistente → `dia_inexistente`, com data = dia 1 daquele mês.
- **Personalizada:** `intervalo` ≥ 1 (máx. 52).
  - `unidade = 'dia'`: data_inicio + N·k.
  - `unidade = 'semana'`: semana ISO (segunda) de data_inicio + N·k semanas, nos `dias_semana`; datas < data_inicio são ignoradas; ≥ 1 dia obrigatório.
  - `unidade = 'mes'`: mesmo dia a cada N meses; mês sem o dia → `dia_inexistente`.
- Ordem das datas sempre crescente; `serie_ordem` = índice 1..N das ocorrências previstas, incluindo `dia_inexistente`. Os dias fechados da diária não contam.
- Erros novos: `SERIE_REGRA_INVALIDA` (P0001) para personalizada sem unidade, unidade semana sem dias, intervalo < 1 ou > 52, ou frequência desconhecida. Front: "Regra de repetição inválida.".
- Padrões de "após N sessões": diaria 30, semanal 12, quinzenal 6, mensal 6, anual 2, personalizada 6.

## Contrato DB ↔ front

- `series`: novas colunas `intervalo int not null default 1 check (intervalo between 1 and 52)`, `unidade text null check (unidade in ('dia','semana','mes'))`, `dias_semana int[] null`. Check de `frequencia` atualizado. Check do limite 12 meses (troca `series_limite_6_meses` por `series_limite_12_meses`).
- `criar_serie(p_sala, p_cliente, p_titulo, p_observacoes, p_frequencia, p_data_inicio, p_data_fim, p_hora_inicio, p_hora_fim, p_intervalo int default 1, p_unidade text default null, p_dias_semana int[] default null) returns jsonb`. Mesmo formato de retorno. Drop da assinatura antiga e create da nova; grants como antes.

### Task A: Banco (migration `20261222000020_repetir_opcoes.sql`, testes `tests/db/18_repetir_opcoes.test.ts`)

- [ ] Testes (RED):
  - diária de terça 2030-03-05 a seg 2030-03-11, horário seg–sex → criadas 03-05..03-08 e 03-11, puladas [] (fim de semana ignorado);
  - diária com fechamento 03-06 → pulada `fechado`;
  - anual 2028-02-29 → 2029-02-28 (limite): criada 2028-02-29, `dia_inexistente` 2029-02-01; anual 2030-03-05..2031-03-05 → 2 criadas;
  - personalizada semana N=1 [1,3] de 2030-03-04 a 2030-03-13 → 03-04, 03-06, 03-11, 03-13;
  - personalizada semana N=3 [2] de 2030-03-05 a 2030-04-30 → 03-05, 03-26, 04-16;
  - personalizada dia N=2 de 2030-03-04 a 2030-03-10 → 03-04, 03-06, 03-08 criadas; 03-10 (domingo) `fora_do_horario`;
  - personalizada mês N=2 de 2030-01-31 a 2030-07-31 → 01-31 e 05-31 criadas, 03-31 criada, `dia_inexistente` nenhum (31 existe em jan/mar/mai/jul): esperado 01-31, 03-31, 05-31, 07-31;
  - limite: série de 12 meses aceita; 12 meses + 1 dia → `23514`;
  - `SERIE_REGRA_INVALIDA` para personalizada sem unidade e para semana sem dias;
  - semanal antiga continua funcionando (chamada sem os parâmetros novos).
- [ ] Migration (GREEN), `npx vitest run tests/db` todo verde, commit `feat(series): novas opções de repetição no banco`.

### Task B: Front (lib + schema + action + RepetirCampos)

- [ ] `gerarDatas(regra: RegraSerie, inicio, fim, aberto?: (iso: string) => boolean): DataSerie[]`, com `RegraSerie = { frequencia; intervalo?; unidade?; dias_semana? }`. `aberto` filtra a diária (padrão: tudo aberto). `dataFimPorSessoes(regra, inicio, n, aberto?)`, `limiteFim` = +12 meses, `previaSerie(regra, inicio, fim, hIni, hFim, aberto?)` com textos: diária "todos os dias de funcionamento"; anual "todo ano em dd/MM"; personalizada "a cada N semanas, segundas e quartas" / "a cada N dias" / "a cada N meses, dia D". Testes com os mesmos casos da Task A.
- [ ] `serieInputSchema` aceita `intervalo`, `unidade`, `dias_semana`, com refinements da regra e do limite de 12 meses. `criarSerie` envia `p_intervalo`, `p_unidade`, `p_dias_semana`. `mapDbError(SERIE_REGRA_INVALIDA)`.
- [ ] `RepetirCampos`: 7 opções; Personalizado mostra "A cada [N] [dias|semanas|meses]" e, em semanas, botões dos dias; `aberto` derivado de horários e fechamentos (props novas `horarios`, `fechamentos`). Testes de componente: opções presentes; "Todo dia de semana" ausente; personalizado semanas exige dia; prévia diária ignora fins de semana.
- [ ] `npm test`, `npm run build`, commit `feat(series): repetir com todas as opções no formulário`.
