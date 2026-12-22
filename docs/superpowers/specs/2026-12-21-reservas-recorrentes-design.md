# Reservas recorrentes (séries) — Design

Data: 2026-12-21
Status: aguardando aprovação
Base: branch `conflito-na-agenda` (inclui perfis e acesso, financeiro e cancelamento)

## 1. Intenção e porquê

Profissionais como psicólogos atendem o mesmo paciente **toda semana** ou **a cada 15 dias**, no mesmo dia e horário. Hoje cada sessão precisa ser criada à mão. O sistema deve permitir reservar a sala de uma vez para uma **série** de sessões, como os apps de calendário fazem com a opção "Repetir".

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- No formulário de **nova reserva**, um campo **Repetir**: Não repetir · Toda semana · A cada 2 semanas · Todo mês. Mais **Termina**: em uma data ou após N sessões.
- **Datas com problema são puladas, não bloqueiam a série** (decisão do usuário). Isso vale para horário já ocupado, feriado ou fechamento, fora do funcionamento e sala inativa. Ao final, um **resumo**: "10 de 12 sessões criadas. Ficaram de fora: 25/12 (fechamento), 08/01 (horário ocupado)".
- **O profissional cria a própria série** (decisão do usuário), nas salas liberadas para ele e em nome do próprio cliente, com as mesmas regras de uma reserva avulsa. Admin e secretária também criam, dentro das permissões de cada um.
- **Cada sessão é uma reserva normal.** Aparece na agenda, conta no dashboard e no financeiro (valor gravado pelo gatilho existente), segue a regra das 24h de cancelamento e o histórico de alterações.
- **Editar e cancelar** uma sessão de série pergunta: **"Só esta sessão"** ou **"Esta e as próximas"**.

**Não-objetivos (fora desta versão)**
- Séries sem data de término e renovação automática.
- Repetição diária ou em "dias úteis", e regras personalizadas (ex.: "toda 2ª e 4ª").
- Excluir datas específicas na criação, antes de confirmar.
- Notificações por e-mail sobre a série.

**Anti-objetivos (o recurso fracassa se...)**
- Uma série furar qualquer regra que a reserva avulsa respeita (conflito, permissões, horário, 24h).
- Uma falha no meio deixar a série pela metade sem o usuário saber o que foi criado.
- Uma série prender uma sala indefinidamente.

## 3. Restrições

- Stack atual: Next.js 16 + Supabase. Migrations numeradas em sequência (a próxima é `20261221000016_…`).
- Testes do banco com PGlite (`tests/db`), sem permissões padrão (como no Supabase real).
- Fuso `America/Sao_Paulo`. Uma sessão nunca atravessa o dia.

## 4. Abordagens consideradas

| Abordagem | Prós | Contras | Decisão |
|---|---|---|---|
| **A. Tabela `series` + função no banco que gera as sessões numa operação** | Atômica. Usa exatamente as mesmas regras e permissões, porque cada sessão é um INSERT comum sob RLS e gatilhos. O resumo das puladas é consistente. Agenda, dashboard, financeiro e cancelamento não mudam. | Exige uma função SQL nova e testes | **Escolhida pelo usuário** |
| B. Site cria as sessões uma a uma (Server Action em laço) | Sem SQL novo | Não atômica: uma falha no meio deixa a série parcial. Corridas com outros usuários. Várias idas e voltas ao banco | Descartada |
| C. Guardar só a regra e expandir na leitura (estilo Google Agenda) | Séries sem fim | Conflitos, métricas, financeiro, cancelamento por sessão e RLS teriam de entender regras e exceções. Seria refazer o sistema | Descartada |

## 5. Decisões

### 5.1 Modelo de dados

- **`series`** — `id`, `sala_id`, `cliente_id` (nulo permitido), `titulo`, `observacoes`, `frequencia` (`semanal` | `quinzenal` | `mensal`), `data_inicio` (date), `data_fim` (date), `hora_inicio` (time), `hora_fim` (time), `criado_por`, `created_at`.
  - `data_fim >= data_inicio` e **`data_fim <= data_inicio + 6 meses`** (limite de segurança).
- **`reservas.serie_id`** (uuid, nulo, FK `series` `on delete set null`) e **`reservas.serie_ordem`** (int, nulo: posição prevista da sessão na série, 1..N, contando também as datas puladas).
- **RLS de `series`:** SELECT para quem enxerga ao menos uma reserva da série ou é o criador. Como as funções são security invoker (só escrevem o que o próprio usuário poderia escrever), `series` ganha policies de INSERT/UPDATE que **copiam as condições de `reservas_insert`/`reservas_update`**: admin; secretária em sala sublocatário; profissional em sala liberada com `cliente_id = meu_cliente_id()`. No pior caso, alguém cria por fora uma linha de série vazia, o que é inofensivo. Sem DELETE. *(Decisão do Claude, a partir da revisão.)*

### 5.2 Geração das datas

- **Semanal:** `data_inicio + 7·k`. **Quinzenal:** `data_inicio + 14·k`. Ambas mantêm o dia da semana de `data_inicio`.
- **Mensal:** **mesmo dia do mês** de `data_inicio`. Em meses sem esse dia (ex.: 31 em abril), a data entra no resumo como "dia inexistente no mês". *(Decisão do Claude.)*
- **Término:** por data (`data_fim`) ou por número de sessões. Neste caso, o site converte o número na data da N-ésima ocorrência antes de chamar o banco. O número máximo de sessões decorre do limite de 6 meses: cerca de 26 semanais, 13 quinzenais e 6 mensais.
- Funções puras no front (`src/lib/series/`) calculam as datas para a **prévia no formulário** ("12 sessões, de 05/01 a 23/03"). A função do banco recalcula do lado dela, e o resultado do banco é o que vale.

### 5.3 Criação: `criar_serie(...)`

- Função **`security invoker`**: roda com as permissões de quem chama, então RLS e gatilhos (`validar_reserva`, conflito, financeiro, auditoria) se aplicam a cada sessão.
- Assinatura: `criar_serie(p_sala uuid, p_cliente uuid, p_titulo text, p_observacoes text, p_frequencia text, p_data_inicio date, p_data_fim date, p_hora_inicio time, p_hora_fim time) returns jsonb`.
- Passos:
  1. Insere em `series`. Uma falha de permissão aqui aborta tudo com `42501`.
  2. Para cada data, tenta inserir a reserva num **bloco com tratamento de exceção** (subtransação). Erros esperados viram itens do resumo e a série continua:
     - `23P01` → `ocupado`; `DIA_FECHADO` → `fechado`; `FORA_DO_HORARIO` → `fora_do_horario`; `SALA_INATIVA` → `sala_inativa`; `PASSADO_SOMENTE_ADMIN` → `passado`; dia inexistente (mensal) → `dia_inexistente`.
     - Qualquer outro erro, inclusive de permissão, aborta a série inteira, sem nada criado.
  3. Se **nenhuma** sessão for criada, a série inteira é desfeita e a função levanta `SERIE_SEM_SESSOES`. A resposta traz as datas e os motivos, para o formulário mostrar.
- Retorno: `{ "serie_id": uuid, "criadas": [{ "data": "2027-01-05", "reserva_id": uuid }], "puladas": [{ "data": "2027-01-12", "motivo": "ocupado" }] }`.

### 5.4 "Esta e as próximas"

Vale para as sessões **confirmadas** da mesma série com `inicio >=` o início da sessão escolhida.

- **Cancelar esta e as próximas** — `cancelar_serie_a_partir(p_reserva uuid, p_motivo text)`, security invoker. Para cada sessão:
  - cancela normalmente;
  - se a regra das 24h impedir o profissional (`CANCELAMENTO_REQUER_ACEITE`), **cria automaticamente um pedido de cancelamento** com o motivo informado *(decisão do Claude)*;
  - outros erros entram no resumo.
  - Retorno: `{ canceladas, pedidos_criados, falhas: [{data, motivo}] }`.
- **Editar esta e as próximas** — `alterar_serie_a_partir(p_reserva uuid, p_sala uuid, p_titulo text, p_observacoes text, p_cliente uuid, p_desloc_inicio interval, p_desloc_fim interval)`, security invoker.
  - Aplica a cada sessão o mesmo deslocamento de horário (ex.: +1h, ou +2 dias se a sessão foi arrastada para outro dia), a nova sala, o título, as observações e o cliente.
  - Sessões em que a mudança esbarra numa regra (conflito, fechamento, horário, pedido de cancelamento pendente) **continuam como estavam** e entram no resumo.
  - Retorno: `{ alteradas, falhas: [{data, motivo}] }`.
  - **Ordem de atualização:** com deslocamento para frente, a função atualiza da última sessão para a primeira; para trás, da primeira para a última. Assim, mover a série inteira em uma semana não bate nas sessões da própria série que ainda não andaram. *(Decisão do Claude, a partir da revisão, com teste específico.)*
  - Quando o horário muda, atualiza também `hora_inicio`/`hora_fim` (e a sala) em `series`, como registro da regra atual *(decisão do Claude)*.
- **Só esta sessão:** usa as ações atuais (`atualizarReserva`, `cancelarReserva`, `solicitarCancelamento`). A sessão continua ligada à série.

### 5.5 Interface

- **ReservaModal (nova reserva):**
  - campo **Repetir** (select);
  - quando a série está ligada, **Termina**: "em [data]" ou "após [N] sessões", com padrão de 12 sessões no semanal, 6 no quinzenal e 6 no mensal *(decisão do Claude)*;
  - prévia em texto: "12 sessões · terças, 14:00–15:00 · de 05/01 a 23/03".
  - Os horários de início e fim continuam mostrando só os livres **no primeiro dia** da série. Os demais dias são verificados pelo banco.
- **Resumo depois de criar:** um diálogo com "X de Y sessões criadas" e a lista das datas puladas com o motivo em português, mais o botão **"Ver na agenda"**. Se nenhuma data for pulada, basta um toast.
- **Edição de uma sessão de série** (salvar no formulário, arrastar, redimensionar ou cancelar): um pequeno diálogo **"Só esta sessão" / "Esta e as próximas" / "Voltar"**. No arrastar, "Voltar" desfaz o movimento.
- **Painel da reserva:** selo "Série semanal · sessão 3 de 12". O menu de cancelar ganha "Cancelar esta e as próximas".
- **Lista (visão Lista):** ícone de repetição nas sessões de série.

### 5.6 Permissões (resumo)

| Ação | Admin | Secretária | Profissional |
|---|---|---|---|
| Criar série | qualquer sala | salas sublocatário | salas liberadas, em nome do próprio cliente |
| Editar ou cancelar "esta e as próximas" | ✔ | nas salas sublocatário | as próprias; sessões com menos de 24h viram pedido de cancelamento |

Tudo é aplicado pelo banco: as funções são security invoker sobre as policies existentes.

### 5.7 Seed e documentação

- O seed ganha uma série quinzenal do profissional de teste e uma série semanal criada pela secretária, com pelo menos uma data pulada (cai no feriado fictício).
- O README ganha uma seção "Reservas recorrentes".

## 6. Deixado para o builder

- Nomes e organização dos componentes e o texto exato dos rótulos.
- Como reaproveitar o `ReservaModal` atual para os campos de série.
- O formato interno dos mapas de motivos (DB → pt-BR), seguindo o padrão de `mapDbError`.
- Estratégia de testes, no mínimo:
  - geração das datas (front e banco);
  - criação com datas puladas;
  - permissões dos três perfis;
  - "esta e as próximas" com a regra das 24h;
  - séries sem sessões;
  - limite de 6 meses;
  - componente do diálogo "só esta / esta e as próximas".

---

## 7. Revisão 2 (2026-12-22): opções do "Repetir" iguais ao app de referência

Decisões do usuário:
- Opções: **Não repetir · Todos os dias · Toda semana · A cada 2 semanas · Todo mês · Todos os anos · Personalizado**. ("Todo dia de semana" foi retirado.)
- **Limite de duração da série: 12 meses** para todas as opções (antes 6).
- **Todos os dias** = só os dias em que a unidade funciona pelo horário vigente de cada data. Dias da semana fechados não geram sessão nem entram no resumo. Feriados e fechamentos continuam sendo pulados e reportados (`fechado`).
- **Personalizado** = "a cada **N** [dias / semanas / meses]". Em semanas, escolha de **um ou mais dias da semana** (ex.: a cada 1 semana às segundas e quartas; a cada 3 semanas às terças).

Regras de geração:
- **diária:** cada dia de `data_inicio` a `data_fim` cujo horário vigente esteja aberto.
- **anual:** mesmo dia e mês. Datas inexistentes (29/02 em ano não bissexto) → `dia_inexistente`.
- **personalizada (dia):** `data_inicio + N·k dias`, sem filtro de funcionamento (o usuário escolheu o ritmo): dias fechados viram `fora_do_horario`.
- **personalizada (semana):** semanas a partir da semana de `data_inicio` (começando na segunda), a cada N semanas, nos dias escolhidos; datas antes de `data_inicio` são ignoradas.
- **personalizada (mês):** mesmo dia do mês a cada N meses; mês sem o dia → `dia_inexistente`.

Modelo: `series.frequencia` ganha `diaria`, `anual` e `personalizada`. Novas colunas: `intervalo int` (N, padrão 1), `unidade text` (`dia|semana|mes`, só na personalizada) e `dias_semana int[]` (0=dom..6=sáb, só personalizada/semana). O check do limite passa para `data_fim <= data_inicio + 12 meses`. `criar_serie` ganha `p_intervalo`, `p_unidade` e `p_dias_semana` (com padrões) numa migration nova (0020). As séries existentes continuam válidas.

Interface: a opção Personalizado mostra "A cada [N] [dias|semanas|meses]" e, em semanas, botões S T Q Q S S D. Padrões de "após N sessões" *(decisão do Claude)*: diária 30, semanal 12, quinzenal 6, mensal 6, anual 2, personalizada 6. A prévia descreve a regra (ex.: "12 sessões · a cada semana, segundas e quartas, 10:00–11:00 · de …").
