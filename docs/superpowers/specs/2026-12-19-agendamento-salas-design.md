# Sistema de Agendamento de Salas Comerciais — Design

Data: 2026-12-19
Status: aprovado (2026-12-19)

## 1. Intenção e porquê

Um site, em domínio próprio, para gerenciar reservas de salas comerciais. Hoje quem usa é a **equipe administrativa**. Mais adiante, **locatários** também poderão fazer as próprias reservas. O sistema tem duas funções:

1. **Agenda interativa:** criar, editar e excluir reservas da forma mais fluida possível, direto no calendário.
2. **Dashboards de gestão** focados em **utilização do espaço**: entender quanto, quando e quais salas são usadas, para tomar decisões sobre o espaço.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Agenda com visões de dia, semana, mês e por sala (salas em colunas lado a lado). O usuário arrasta para criar, arrasta o bloco para remarcar, estica o bloco para mudar a duração e clica para editar ou excluir.
- Nunca permitir duas reservas sobrepostas na mesma sala, nem com acessos simultâneos.
- Dois perfis de usuário: **administrador** e **básico**. Apenas o administrador vê os dashboards.
- Dashboards de ocupação com filtros por período e por sala.
- Modelo de dados preparado para a entrada futura de locatários, sem reescrita.

**Não-objetivos (fora da v1)**
- Reservas recorrentes (por exemplo, "toda terça às 14h").
- Cobrança, preços e faturamento.
- Horário de funcionamento diferente por sala.
- Autocadastro público de locatários.
- Notificações por e-mail ou WhatsApp.
- Importação de dados reais existentes. Na v1, o ambiente de teste usa **dados fictícios** (seed) gerados para alimentar agenda e dashboards (decisão do usuário).

**Anti-objetivos (o sistema fracassa se...)**
- Permitir conflitos de reserva (double booking).
- Usuário básico conseguir ver dashboards ou alterar reservas de terceiros.
- A agenda for lenta ou exigir muitos cliques para operações comuns.
- Excluir uma reserva apagar seu histórico e distorcer as análises.

## 3. Restrições

- **Banco, autenticação e permissões:** Supabase (Postgres, Supabase Auth, Row Level Security).
- **Hospedagem:** Vercel, com o domínio próprio que o usuário já possui.
- Interface em português do Brasil, fuso `America/Sao_Paulo`.

## 4. Abordagens consideradas

| Abordagem | Prós | Contras | Decisão |
|---|---|---|---|
| **A. Next.js (App Router) + Supabase** | Integração nativa com a Vercel; ações de administrador no servidor (Server Actions / Route Handlers); autenticação SSR com `@supabase/ssr`; escala bem para a fase com locatários | Um pouco mais de estrutura inicial | **Escolhida pelo usuário** |
| B. SPA React (Vite) + Supabase direto do cliente | Mais simples, deploy estático | Ações de administrador exigem Edge Functions separadas; autenticação no servidor menos integrada; cresce pior | Descartada |
| C. Low-code (Retool/Appsmith) | Rápido | Não é um site próprio no domínio do usuário e não serve para locatários | Descartada |

Biblioteca de calendário: **react-big-calendar** (gratuita, com drag and drop, redimensionamento e visão por recurso/sala). O FullCalendar foi descartado porque a visão por recurso é paga.

## 5. Decisões tomadas

### 5.1 Perfis e permissões
| Ação | Administrador | Básico |
|---|---|---|
| Ver agenda (todas as reservas) | ✔ | ✔ |
| Criar reserva | ✔ | ✔ |
| Editar/cancelar reserva própria (futura ou em andamento) | ✔ | ✔ |
| Editar/cancelar reserva de terceiros | ✔ | ✘ |
| Criar, mover, editar ou cancelar reserva **no passado** (`fim < agora`) | ✔ | ✘ |
| Cadastrar cliente rápido dentro do formulário de reserva | ✔ | ✔ |
| Editar/excluir clientes | ✔ | ✘ |
| Ver dashboards | ✔ | ✘ |
| Gerenciar salas, horário de funcionamento e usuários | ✔ | ✘ |

As permissões são aplicadas **no banco via RLS** e repetidas na interface (por exemplo, rotas `/dashboard` e `/admin` protegidas por middleware). A interface sozinha nunca é a barreira de segurança.

*Ponto em aberto para a fase com locatários (não afeta a v1):* se um locatário vai ver as reservas dos outros com detalhes ou apenas como "ocupado". O modelo de dados suporta as duas opções.

### 5.2 Modelo de dados (Postgres/Supabase)

- `profiles` — `id` (FK `auth.users`), `nome`, `email`, `role` (`admin` | `basic`), `ativo`, `created_at`.
- `salas` — `id`, `nome`, `capacidade`, `descricao`, `cor` (para exibir na agenda), `ativa` (boolean), `ativa_desde` (date), `desativada_em` (date, nulo se ativa), `created_at`. Começa com **6 salas**, e o administrador pode adicionar ou desativar salas a qualquer momento.
- `clientes` — `id`, `nome`, `documento` (opcional), `email`, `telefone`, `created_at`. Representa o locatário. Mais tarde pode ser ligado a um `profile` (`profile_id` nulo na v1).
- `reservas` — `id`, `sala_id`, `cliente_id` (opcional), `titulo`, `observacoes`, `inicio` (timestamptz), `fim` (timestamptz), `status` (`confirmada` | `cancelada`), `criado_por` (FK `profiles`), `cancelado_em`, `cancelado_por`, `created_at`, `updated_at`.
- `horarios_funcionamento` — **versionado**: `id`, `vigente_desde` (date), `horarios` (JSON por dia da semana, por exemplo `{ "1": ["08:00","18:00"], ..., "6": null, "0": null }`), `criado_por`. A versão vigente em uma data é a de maior `vigente_desde` ≤ data. Mudar o horário cria uma nova versão e não reescreve o passado. *(Decisão do Claude: mantém o histórico de ocupação correto.)*
- `fechamentos` — `id`, `data`, `motivo` (feriados e dias fechados). Esses dias não contam como horas disponíveis e não aceitam reservas. *(Decisão do Claude.)*
- `configuracoes` — linha única: granularidade de agendamento (padrão de 30 minutos).
- `reservas_historico` — auditoria: `id`, `reserva_id`, `acao` (`criada` | `alterada` | `cancelada`), `dados_antes` (jsonb), `dados_depois` (jsonb), `alterado_por`, `alterado_em`. Preenchida por trigger. *(Decisão do Claude, combinada com a regra de edição do passado.)*

**Regras no banco**
- **Anti-conflito:** constraint `EXCLUDE USING gist (sala_id WITH =, tstzrange(inicio, fim) WITH &&) WHERE (status = 'confirmada')`, com a extensão `btree_gist`. Reservas encostadas (uma termina às 10h e a outra começa às 10h) são permitidas, com intervalo `[)`.
- `CHECK (fim > inicio)`.
- **Excluir = cancelar (soft delete):** a reserva cancelada some da agenda, mas permanece para as análises.
- Reservas só podem ser criadas dentro do horário de funcionamento vigente, fora de dias de fechamento e em salas ativas (validação na Server Action e em uma trigger). Em `UPDATE`, a trigger só valida quando `inicio`, `fim` ou `sala_id` mudam. Assim, editar título ou observações e cancelar reservas antigas continua funcionando mesmo que as regras tenham mudado depois.
- **Passado:** apenas administradores criam, alteram ou cancelam reservas cujo `fim` já passou. A regra é aplicada em RLS/trigger, e na agenda o usuário básico não consegue arrastar nem criar no passado.
- **Mudanças que afetam reservas futuras** *(decisão do Claude)*: desativar uma sala, reduzir o horário de funcionamento ou cadastrar um fechamento é **bloqueado** se existirem reservas futuras confirmadas que ficariam fora da regra. O sistema lista essas reservas para o administrador remarcar ou cancelar antes de concluir a mudança.
- Um `profile` com `role = basic` é criado automaticamente via trigger no cadastro em `auth.users`.

### 5.3 Agenda (UX)
- Visões: **Dia por sala** (padrão, salas em colunas), Semana, Mês e Lista.
- **Criar:** arrastar em um intervalo vazio abre um modal pré-preenchido com sala e horário. Basta preencher o título e o cliente (opcional) e salvar.
- **Remarcar:** arrastar o bloco para outro horário ou sala. **Mudar duração:** esticar a borda do bloco.
- **Editar/cancelar:** clicar no bloco abre um painel com os detalhes e as ações. Cancelar pede confirmação.
- Atualização otimista: a mudança aparece na hora e é revertida com aviso se o banco recusar (conflito, fora do horário, sem permissão).
- Atualização em tempo real via Supabase Realtime: reservas feitas por outro usuário aparecem sem recarregar a página.
- Reservas de terceiros aparecem para usuários básicos, mas não podem ser arrastadas nem editadas.
- Filtro por sala, cor por sala e navegação rápida (hoje, anterior, próximo, seletor de data). Com cerca de 6 salas, todas cabem lado a lado na visão "Dia por sala". O filtro de salas permite reduzir as colunas se o número de salas crescer.
- O formulário de reserva tem um campo de cliente com busca e a opção "+ novo cliente" (nome e contato), disponível para os dois perfis.
- Responsivo: no celular, a visão padrão passa a ser Lista/Dia.

### 5.4 Dashboards (somente administrador)
Filtros globais: **período** (atalhos: esta semana, este mês, últimos 30/90 dias, personalizado) e **salas**.

- **Cartões (KPIs):** taxa de ocupação geral, sala mais usada, horário de pico, taxa de cancelamento e duração média das reservas.
- **Ocupação por sala:** barras horizontais com o percentual.
- **Mapa de calor dia da semana × hora:** ocupação média de cada célula.
- **Evolução no tempo:** linha da taxa de ocupação por semana ou mês.
- **Ranking de salas** (mais e menos usadas) e **ranking de clientes** por horas reservadas.

**Definição de ocupação:** `horas reservadas confirmadas ∩ horário de funcionamento ÷ horas de funcionamento disponíveis` no período. As horas disponíveis de cada dia usam a **versão do horário vigente naquele dia**, descontam `fechamentos` e só contam os dias em que a sala estava ativa (`ativa_desde` ≤ dia < `desativada_em`). Salas desativadas continuam aparecendo nos períodos em que estavam ativas. Os cálculos rodam no Postgres (views/funções RPC) e o front apenas exibe o resultado.

Biblioteca de gráficos: Recharts (escolha do builder caso haja motivo forte para outra).

### 5.5 Administração (somente administrador)
- CRUD de salas (incluindo ativar e desativar).
- CRUD de clientes.
- Horário de funcionamento (único para todas as salas, com histórico de versões), dias de fechamento e granularidade.
- Histórico de alterações de cada reserva (visível no painel da reserva para administradores).
- Usuários: convidar por e-mail (Supabase Auth invite, via Server Action com service role), definir o perfil (admin/básico) e desativar.

### 5.6 Autenticação
- Login por e-mail e senha, com recuperação de senha. Sem autocadastro público na v1: os usuários são convidados por um administrador.
- O primeiro administrador é criado por script/seed ou promovido manualmente no Supabase. Os passos ficam documentados no README.

### 5.7 Stack e deploy
- Next.js (App Router, TypeScript), Tailwind CSS e shadcn/ui, `@supabase/ssr`, react-big-calendar com addon de drag and drop, date-fns (pt-BR), Recharts, Zod para validação.
- Migrations SQL versionadas em `supabase/migrations`.
- Vercel com variáveis de ambiente do Supabase. Domínio próprio configurado na Vercel. URLs de redirect do Supabase Auth apontando para o domínio.

## 6. Deixado para o builder
- Estrutura de pastas e componentes, organização das Server Actions.
- Layout visual detalhado, paleta e tipografia (limpo e profissional, com bom contraste).
- Estratégia de testes (no mínimo: testes das regras do banco, como conflito, RLS e cálculo de ocupação, e testes das Server Actions).
- Escolha entre view e função RPC para cada métrica.
- Conteúdo dos dados fictícios (seed): 6 salas, alguns clientes, um administrador e um usuário básico de teste, e alguns meses de reservas passadas e futuras com padrões realistas (picos em certos dias e horários), para que os dashboards tenham o que mostrar.
