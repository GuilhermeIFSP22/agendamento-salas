# Valores das salas e financeiro no dashboard — Design

Data: 2026-12-21
Status: rascunho, aguardando aprovação
Parte 2 de 3 do pacote pedido em 2026-12-21. A parte 1 (perfis e acesso) está em [2026-12-21-perfis-e-acesso-design.md](2026-12-21-perfis-e-acesso-design.md), e a parte 3 (cancelamento com aceite) vem depois.

## 1. Intenção e porquê

Hoje o dashboard mostra só quanto as salas são **usadas**. O administrador também quer saber quanto elas **rendem**: por sala, por cliente, por categoria e ao longo do tempo. Para isso, cada sala ganha um valor:
- **Sala de Locatário:** aluguel **mensal fixo**. Rende o mesmo valor todo mês, use-se ou não.
- **Sala de Sublocatário:** valor **por hora**, cobrado pelas horas reservadas.

O financeiro é um **faturamento previsto**, calculado pelas reservas e pelos aluguéis. Não é controle de caixa nem de pagamentos.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Admin → Salas: cadastrar o valor de cada sala, que é por hora ou mensal conforme a categoria.
- Toda reserva em sala por hora **grava o valor por hora do momento da locação**.
- O valor mensal das salas de Locatário fica guardado com data de início de validade. Os meses passados mantêm o valor que valia na época.
- Dashboard: cartões, gráficos e ranking financeiros, com os mesmos filtros de período e salas.

**Não-objetivos**
- Cobrança, emissão de boletos ou notas, e registro de pagamentos.
- Multa ou cobrança por cancelamento tardio, que é da parte 3 (o modelo deixa espaço para ela).
- Preço diferente por cliente, descontos e pacotes de horas.
- Mostrar valores para secretária ou profissional. O financeiro continua só para o admin.

**Anti-objetivos (fracassa se...)**
- Um reajuste de preço mudar o faturamento de períodos que já passaram.
- Uma reserva gravar o valor da sala errada depois de ser movida de sala.
- Alguém além do admin conseguir ler valores, inclusive pela API.

## 3. Restrições
- Mesma stack. Os cálculos rodam no Postgres (funções RPC `security definer` com `exigir_admin()`), e o front só exibe o resultado, como nas métricas de ocupação.
- Valores em reais, com `numeric(12,2)`. Exibição em pt-BR (`R$ 1.234,56`).
- Fuso `America/Sao_Paulo` para dias e meses.

## 4. Abordagens consideradas (como guardar o preço)

| Abordagem | Trade-off | Decisão |
|---|---|---|
| A. Tabela de preços com data de validade para todas as salas | Um padrão só para mensal e por hora. A reserva não guarda o próprio valor: o cálculo consulta o preço válido em cada dia. | Descartada |
| **B. Copiar o valor por hora para a reserva no momento da locação** | A reserva carrega o próprio valor. Para não perder o passado, o mensal precisa de um histórico separado. | **Escolhida pelo usuário** |
| C. Um campo de valor direto na sala, sem histórico | É o mais simples, mas um reajuste reescreve o passado. | Descartada |

Na abordagem B, o mensal não tem reserva onde copiar o valor. Ele fica numa tabela com data de início de validade, só para as salas de Locatário (decisão do usuário: "os meses que já passaram devem continuar com os valores antigos").

## 5. Decisões

### 5.1 Regras de valor (decisões do usuário)
- **Tipo de cobrança:** sai da categoria da sala. Locatário é mensal; Sublocatário é por hora.
- **Reserva em sala por hora** (`valor_hora` fica guardado em `reservas_valores`, ver 5.2):
  - ao ser criada, grava `valor_hora` = o valor por hora atual da sala;
  - quando `inicio`, `fim` ou `sala_id` mudam (remarcação, mudança de duração ou de sala), `valor_hora` passa a ser o valor por hora atual da sala, que é a nova sala quando ela muda;
  - editar só título, observações ou cliente mantém o valor.
- **Total da reserva:** horas × `valor_hora`, sem arredondar as horas.
- **Reserva em sala mensal:** `valor_hora` fica nulo e não soma valor, porque o locatário já paga o mês.
- **Mudança de categoria da sala:** as reservas já existentes ficam como estão. Daí em diante, criar ou remarcar segue a categoria nova. *(Decisão do Claude, segue a regra "valor do momento da locação".)*

### 5.2 Modelo de dados (migration nova)
Os valores ficam em **tabelas próprias, só do admin**, e não em colunas de `salas` e `reservas` (motivo em 5.3).

- `salas_valor_hora (sala_id uuid pk references salas on delete cascade, valor numeric(12,2) not null check (valor >= 0), atualizado_em timestamptz default now())`: o valor por hora **atual** de cada sala Sublocatário. Não precisa de histórico, porque cada reserva guarda o próprio valor.
- `salas_valores_mensais (id uuid pk, sala_id uuid references salas on delete cascade, vigente_desde date not null, valor numeric(12,2) not null check (valor >= 0), criado_por uuid references profiles, created_at timestamptz default now(), unique (sala_id, vigente_desde))`. O valor válido num dia é o da maior `vigente_desde` que não passa daquele dia, como em `horarios_funcionamento`.
- `reservas_valores (reserva_id uuid pk references reservas on delete cascade, valor_hora numeric(12,2) null)`: o valor gravado no momento da locação.
- Uma trigger `after insert or update` em `reservas`, `security definer`, grava em `reservas_valores`:
  - no INSERT, ou quando `inicio`, `fim` ou `sala_id` mudam: faz upsert com o valor de `salas_valor_hora` se a sala é `sublocatario`, ou nulo se é `locatario` ou não tem valor;
  - em qualquer outro UPDATE, não mexe.

  Como ninguém além da trigger escreve nessa tabela, nenhum usuário escolhe o próprio preço pela API.
- **Reservas que já existem:** ficam sem linha em `reservas_valores`, ou seja, valor nulo. O dashboard as conta como "sem valor" (5.4). A seed preenche os valores fictícios.

### 5.3 Quem vê os valores
- O RLS filtra linhas, não colunas. Se os valores fossem colunas de `reservas` ou `salas`, secretária e profissional poderiam lê-los pela API. O tempo real da agenda também envia a linha inteira da reserva.
- Por isso as três tabelas acima têm RLS só para admin, ficam fora da publicação de tempo real, e as tabelas `reservas` e `salas` não mudam. *(Decisão do Claude.)*
- O admin lê e grava os valores pelas Server Actions de salas (`salas_valor_hora` e `salas_valores_mensais`). `reservas_valores` só é escrita pela trigger: o RLS não dá insert, update nem delete a ninguém.

### 5.4 Cálculo (funções no banco, só admin)
- **Faturamento por hora no período:** soma de `horas × valor_hora` das reservas **confirmadas** cujo dia (`inicio` em SP) está no período, filtradas pelas salas.
- **Faturamento mensal no período:** para cada sala Locatário e cada dia do período em que ela estava ativa (mesma regra de `ativa_desde` e `salas_inatividade` da ocupação), soma `valor_mensal_vigente_no_dia ÷ número de dias daquele mês`. Um mês inteiro dá exatamente o valor mensal. Fechamentos e dias sem expediente **contam**, porque o aluguel é do mês. *(Decisão do Claude.)*
  - Uma sala Locatário sem valor mensal válido no dia não soma nada e conta como "sem valor".
- **Receita perdida com cancelamentos:** soma de `horas × valor_hora` das reservas **canceladas** em sala por hora, no período.
- **Sem valor:** quantidade de reservas confirmadas por hora com `valor_hora` nulo, mais as salas Locatário sem valor mensal no período. Serve como aviso.
- **Funções** (nomes finais ficam com o builder):
  - `financeiro_kpis(p_de, p_ate, p_salas)` → `faturamento_total`, `faturamento_mensal`, `faturamento_hora`, `receita_perdida`, `receita_por_hora_reservada` (faturamento por hora ÷ horas reservadas por hora), `reservas_sem_valor`, `salas_sem_valor`;
  - `financeiro_por_sala(...)` → `sala_id`, `nome`, `cor`, `categoria`, `valor`;
  - `financeiro_evolucao(..., p_granularidade)` → `periodo`, `mensal`, `hora`, na mesma granularidade da evolução de ocupação;
  - `ranking_clientes` ganha a coluna `valor`. A parte por hora vem das reservas do cliente. A parte mensal vem das salas Locatário liberadas para o cliente (`clientes_salas`), dividida igualmente quando a sala está liberada para mais de um cliente. A ordenação continua por horas.

### 5.5 Telas
**Admin → Salas**
- O formulário ganha um campo conforme a categoria:
  - Sublocatário: "Valor por hora (R$)".
  - Locatário: "Valor mensal (R$)" mais "Válido a partir de" (data, padrão hoje), e abaixo a lista "Histórico de valores" (data → valor). Salvar um valor com uma data que já existe substitui o daquela data. Datas futuras são permitidas, para agendar reajustes.
- A tabela ganha a coluna "Valor": `R$ 80,00 / hora`, `R$ 3.000,00 / mês` (o vigente hoje) ou "—" sem valor.

**Dashboard (só admin)**
```
[Taxa de ocupação] [Sala mais usada] [Pico] [Cancelamentos] [Duração média]
[Faturamento previsto] [Aluguéis mensais] [Locações por hora] [Receita perdida]
⚠ 12 reservas e 1 sala sem valor cadastrado no período (aparece só se houver)
┌ Faturamento por sala ┐ ┌ Evolução do faturamento (mensal + por hora) ┐
Clientes que mais reservam: Horas | Reservas | Valor
```
- O cartão "Locações por hora" mostra no detalhe a receita por hora reservada.
- Os gráficos seguem o padrão visual existente (Recharts, `ChartCard`). "Faturamento por sala" usa barras horizontais com a cor da sala. "Evolução do faturamento" usa barras empilhadas (Aluguéis mensais e Locações por hora).
- O texto do topo passa a ser "Dashboard de ocupação e faturamento", e a explicação do faturamento previsto aparece abaixo, em uma linha.

### 5.6 Dados de teste
- **Salas 1 a 4 (Locatário):** valores mensais fictícios. Um valor válido desde 1 ano atrás e um reajuste há 2 meses em pelo menos uma sala, para mostrar a mudança na evolução.
- **Salas 5 e 6 (Sublocatário):** valor por hora fictício.
- As reservas fictícias já existentes nas Salas 5 e 6 recebem `valor_hora`, e uma parte delas fica com um valor antigo, para mostrar que o valor é o do momento da locação.

### 5.7 Base de código
- A parte 2 é construída sobre a branch da parte 1 (`perfis-e-acesso`), porque usa a categoria das salas e `clientes_salas`. *(Decisão do Claude.)*

## 6. Deixado para o builder
- Nomes finais das funções, e se o cálculo mensal reaproveita a geração de dias de `ocupacao_celulas`.
- Formatação de moeda (utilitário com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`).
- Testes. No mínimo:
  - a trigger grava, mantém e atualiza `valor_hora` nos casos de 5.1, inclusive ignorando o valor enviado pelo cliente;
  - proporção do mensal: mês inteiro, mês parcial e reajuste no meio do período;
  - receita perdida;
  - divisão do mensal no ranking;
  - secretária e profissional não leem `reservas_valores`, `salas_valor_hora` nem `salas_valores_mensais`, e ninguém escreve em `reservas_valores` direto;
  - anon sem acesso às funções.
