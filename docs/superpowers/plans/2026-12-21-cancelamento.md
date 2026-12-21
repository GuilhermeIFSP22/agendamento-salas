# Cancelamento com aceite (parte 3) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Quando o profissional cancela com menos de 24h, o cancelamento vira um pedido. A secretária ou o admin aceita ou recusa, com aviso no sino, e o profissional acompanha os pedidos numa aba.

**Architecture:** Tabela `cancelamentos_solicitados` gravada só por RPCs `security definer`. A regra das 24h é garantida por trigger em `reservas`. O front lê a tabela pelo RLS e por realtime.

**Tech Stack:** Postgres/Supabase, Next.js 16, Vitest + PGlite.

**Spec:** [docs/superpowers/specs/2026-12-21-cancelamento-design.md](../specs/2026-12-21-cancelamento-design.md)

## Global Constraints
- Limite de 24h: `inicio - now() < interval '24 hours'` e `inicio > now()`.
- Erros: `CANCELAMENTO_REQUER_ACEITE`, `CANCELAMENTO_PENDENTE`, `PEDIDO_JA_EXISTE`, `PEDIDO_ENCERRADO`, `CANCELAMENTO_DIRETO`, todos com `P0001` e traduzidos em `errors.ts`.
- Status gravados: `pendente | aceito | recusado | desistido`. `expirado` = pendente com `reserva.inicio <= now()`, calculado.
- Textos opcionais com até 500 caracteres.

## Review Focus
1. Um profissional cancelando direto pela API com menos de 24h. Esperado: recusado. Teste na Task 1.
2. Uma secretária decidindo um pedido de sala Locatário. Esperado: recusado. Teste na Task 1.
3. Uma decisão depois que a reserva começou. Esperado: `PEDIDO_ENCERRADO`. Teste na Task 1.
4. Duas decisões seguidas no mesmo pedido. Esperado: a segunda recebe `PEDIDO_ENCERRADO`. Teste na Task 1.
5. Um profissional lendo os pedidos de outro cliente. Esperado: 0 linhas. Teste na Task 1.

---

### Task 1: Banco — pedidos, regra das 24h e RPCs
**Files:** Create `supabase/migrations/20261221000014_cancelamentos.sql`; Test `tests/db/13_cancelamentos.test.ts`.

O harness ganha `minutos(n)`, um ISO de `now() + n minutos` alinhado aos 30 min dentro do expediente, para criar reservas próximas.
- RPCs:
  - `solicitar_cancelamento(p_reserva uuid, p_motivo text) returns uuid`;
  - `decidir_cancelamento(p_pedido uuid, p_aceitar boolean, p_motivo text) returns void`;
  - `desistir_cancelamento(p_pedido uuid) returns void`;
  - `marcar_cancelamentos_vistos() returns void`.
- Testes:
  - o profissional cancela direto com mais de 24h;
  - com menos de 24h, o cancelamento direto é recusado e o pedido é criado;
  - um pedido duplicado recebe `PEDIDO_JA_EXISTE`;
  - pedir com mais de 24h recebe `CANCELAMENTO_DIRETO`;
  - o admin aceita: a reserva é cancelada com `cancelado_por` = admin;
  - a secretária aceita numa sala Sublocatário;
  - a secretária é recusada numa sala Locatário;
  - recusa com motivo;
  - uma segunda decisão recebe `PEDIDO_ENCERRADO`;
  - decidir depois do início recebe `PEDIDO_ENCERRADO`;
  - desistir funciona;
  - o profissional não remarca com pedido pendente;
  - um cancelamento direto pelo admin fecha o pedido como aceito;
  - o RLS de leitura funciona por perfil;
  - ninguém escreve direto na tabela;
  - marcar como visto funciona.
- Commit: `cancelamento: pedidos com aceite no banco`.

### Task 2: Regras no front e mensagens
**Files:** Create `src/lib/cancelamentos/regras.ts`; Modify `src/lib/reservas/errors.ts`, `src/lib/types/domain.ts`; Test `tests/lib/cancelamentos/regras.test.ts`, `tests/lib/reservas/errors.test.ts`.
- `precisaAceite(inicioIso, now): boolean`
- `statusEfetivo(p, inicioIso, now)`
- `ROTULO_STATUS`
- `ordenarPedidos`
- `contarNaoVistos`

Commit: `cancelamento: regras e mensagens`.

### Task 3: Ações e agenda
**Files:** Create `src/app/(app)/cancelamentos/actions.ts`; Modify `src/components/agenda/{Agenda,ReservaPainel}.tsx`, `src/lib/reservas/calendar.ts` e o CSS.
- A agenda carrega os pedidos pendentes e assina o realtime.
- Os eventos com pedido ganham a classe `agenda-evento--pedido` e o título com o prefixo "Cancelamento solicitado".
- O painel tem as ações do spec.

Verificação: tsc, eslint e `vitest run tests/lib`. Commit: `cancelamento: pedido e decisão na agenda`.

### Task 4: Aba Cancelamentos e sino
**Files:** Create `src/app/(app)/cancelamentos/page.tsx`, `src/components/cancelamentos/{ListaPedidos,Sino}.tsx`; Modify `src/app/(app)/layout.tsx`.
- Link "Cancelamentos" para todos os perfis.
- Sino com contador em tempo real.
- Abrir a aba como profissional chama `marcar_cancelamentos_vistos`.

Commit: `cancelamento: aba e sino`.

### Task 5: Seed e README
- Seed: pedidos fictícios do Profissional Teste, um pendente, um aceito e um recusado, em reservas das Salas 5 e 6.
- `06_seed` passa a exigir 3 pedidos, sendo 1 pendente.
- README: migrations até `…000014` e uma seção "Cancelamento com menos de 24h".

Suíte completa verde. Commit: `cancelamento: seed e README`.
