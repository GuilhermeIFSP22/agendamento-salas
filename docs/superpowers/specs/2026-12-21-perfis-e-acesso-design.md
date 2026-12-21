# Perfis, categorias de sala e pedido de acesso — Design

Data: 2026-12-21
Status: rascunho, aguardando aprovação
Parte 1 de 3 do pacote de mudanças pedido em 2026-12-21. As outras partes ganham design próprio depois desta:
- Parte 2: valores das salas e visão financeira no dashboard.
- Parte 3: cancelamento com menos de 24h sujeito a aceite, com notificações para a secretária e o admin.

Complementa [2026-12-19-agendamento-salas-design.md](2026-12-19-agendamento-salas-design.md). O que não é citado aqui continua como está naquele documento.

## 1. Intenção e porquê

Até aqui, só a equipe interna usava o sistema. Agora os **profissionais** que alugam as salas também vão entrar para fazer as próprias reservas. Cada profissional só deve ver e reservar as salas que o administrador liberou para ele. Também entra uma **secretária**, que cuida das salas sublocadas: vê, cria e remarca reservas nessas salas, e em nenhuma outra.

O profissional chega ao sistema por um link no site da empresa, onde pede acesso. O administrador aprova o pedido e escolhe as salas.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Três perfis: **Administrador**, **Secretária** e **Profissional**. O "básico" de hoje passa a se chamar Profissional.
- Toda sala ganha uma **categoria**: Locatário ou Sublocatário. A categoria define quem faz as locações daquela sala.
- Página pública **Solicitar acesso**, em endereço fixo, para ser colocada no site da empresa.
- O administrador aprova ou recusa os pedidos. Ao aprovar, marca as salas que o profissional pode locar, com a opção "todas as salas".
- O profissional aprovado fica cadastrado na aba **Clientes**, ligado ao seu login.
- O que cada perfil vê e altera é aplicado **no banco** (RLS), não só na tela.

**Não-objetivos (ficam para depois)**
- Preços e financeiro (parte 2).
- Cancelamento com aceite e notificações (parte 3).
- Incluir o link no site da empresa: isso é feito pelo usuário com a empresa responsável pelo site. Aqui só entregamos a página e o endereço.
- Aprovação automática ou cadastro com senha direto no pedido (opção B, descartada).

**Anti-objetivos (fracassa se...)**
- Um profissional conseguir ver ou reservar uma sala que não foi liberada para ele, inclusive chamando a API direto.
- A secretária conseguir ver ou alterar reservas de salas de locatário.
- Pedidos de acesso falsos virarem login sem passar pelo administrador.
- A página pública revelar se um e-mail já tem cadastro.

## 3. Restrições
- Mesma stack: Next.js (App Router), Supabase (Postgres, Auth, RLS), Vercel.
- O envio de e-mail usa o Supabase Auth. O SMTP padrão tem limite baixo de envios por hora. Para volume real, é preciso configurar um SMTP próprio no Supabase. Isso é configuração, não código.
- Visitantes (`anon`) continuam sem acesso a tabelas e funções (migration 0006). A página pública grava o pedido por uma Server Action no servidor, usando o service role.

## 4. Abordagens consideradas (como o profissional ganha a senha)

| Abordagem | Trade-off | Decisão |
|---|---|---|
| **A. Pedido sem senha; ao aprovar, o sistema envia convite por e-mail** | Reaproveita o `inviteUserByEmail` já usado na aba Usuários. Nenhuma conta existe antes da aprovação, e recusar é só apagar o pedido. Custo: o profissional abre o e-mail e cria a senha depois de aprovado. | **Escolhida pelo usuário** |
| B. Senha criada no pedido; conta nasce bloqueada | O profissional entra direto quando é aprovado. Em troca, qualquer pessoa com o link cria uma conta, o e-mail precisa ser confirmado antes da aprovação e as contas recusadas exigem limpeza. | Descartada |
| C. Admin cadastra tudo manualmente | Não atende ao link no site. | Descartada |

## 5. Decisões

### 5.1 Perfis e permissões

| Ação | Admin | Secretária | Profissional |
|---|---|---|---|
| Ver agenda | todas as salas | só salas **Sublocatário** | só salas **liberadas** para ele |
| Criar reserva | qualquer sala | salas Sublocatário, para qualquer cliente | salas liberadas, sempre em nome do próprio cliente |
| Editar/remarcar/cancelar | todas | qualquer reserva em sala Sublocatário | só as **dele** (ver abaixo) |
| Mexer em reserva que já terminou (`fim < agora`) | ✔ | ✘ | ✘ |
| Ver/cadastrar clientes | ✔ | ✔ (ver e cadastro rápido) | só o próprio |
| Dashboard e Administração | ✔ | ✘ | ✘ |

- "Reserva dele" significa `criado_por = ele` **ou** `cliente_id = o cliente ligado a ele`. Assim, uma reserva que a secretária ou o admin criou para o profissional também pode ser editada por ele. *(Decisão do Claude.)*
- Para o profissional, o campo Cliente do formulário de reserva vem preenchido com ele mesmo e não pode ser trocado. O banco garante isso: o profissional só insere reservas com `cliente_id` igual ao seu cliente.
- A secretária segue a mesma regra do profissional para o passado: só o admin mexe em reserva encerrada. *(Decisão do Claude.)*
- Profissional sem nenhuma sala liberada vê a agenda vazia, com a mensagem "Nenhuma sala liberada para você ainda".
- **Privacidade entre profissionais (decisão do usuário):** nas salas liberadas para ele, o profissional vê as reservas de outras pessoas só como um bloco **"Ocupado"**, sem título, cliente ou observações. Esses blocos não são clicáveis. Admin e secretária continuam vendo tudo.

### 5.2 Modelo de dados (migration nova)

- `profiles.role`: os valores passam a ser `admin`, `secretaria` e `profissional`. A migration converte `basic` em `profissional` (o sistema só tem dados fictícios, então não há usuário real a migrar; decisão do usuário) e troca o default e o `handle_new_user` para `profissional`. *(Decisão do Claude: renomear também no banco, não só na tela, para o código não carregar dois nomes.)*
- `salas.categoria text not null default 'locatario' check (categoria in ('locatario','sublocatario'))`. As salas existentes entram como `locatario`, e o admin ajusta depois.
- `clientes.profile_id` já existe (hoje sempre nulo). Passa a ligar o cliente ao login do profissional, com `unique` quando não for nulo.
- Nova tabela `clientes_salas (cliente_id, sala_id, primary key (cliente_id, sala_id))`: as salas liberadas para cada cliente. Desativar uma sala não apaga a liberação.
- Nova tabela `solicitacoes_acesso`: `id`, `nome`, `email`, `telefone`, `created_at`. Guarda só os pedidos **pendentes**. Aprovar transforma o pedido em cliente e apaga a linha; recusar só apaga. Índice único em `lower(email)` impede pedido duplicado.
- **Categoria do profissional:** não é guardada. É calculada a partir das salas liberadas: Locatário, Sublocatário, "Misto" (as duas) ou "—" (nenhuma). *(Decisão do Claude.)*

**Funções auxiliares (security definer, como `is_admin`)**
- `is_secretaria()` e `is_profissional()`.
- `meu_cliente_id()` retorna o cliente ligado a `auth.uid()`.
- `pode_ver_sala(sala_id)`: admin sempre; secretária se a sala é `sublocatario`; profissional se existe a linha em `clientes_salas` para o cliente dele.

### 5.3 Regras de acesso no banco (RLS)

- `salas` select: `pode_ver_sala(id)`. A escrita continua só do admin.
- `reservas` select:
  - **Admin:** todas.
  - **Secretária:** salas `sublocatario`.
  - **Profissional:** só as reservas **dele** (5.1).
- Os blocos "Ocupado" vêm de uma função `security definer` (por exemplo, `agenda_ocupado(p_de, p_ate)`). Ela devolve só `sala_id`, `inicio` e `fim` das reservas confirmadas de outras pessoas nas salas liberadas para o profissional. Isso é necessário porque o RLS filtra linhas, não colunas: se o profissional pudesse ler a linha, conseguiria ler o título pela API.
- **Tempo real para o profissional:** o Realtime respeita o RLS, então ele não recebe eventos das reservas dos outros. Para isso, a agenda do profissional recarrega os blocos "Ocupado" ao voltar para a aba e a cada 30 segundos. *(Decisão do Claude.)* Um conflito de horário continua barrado pelo banco, então, no pior caso, ele vê o aviso de "horário ocupado" ao salvar.
- `reservas` insert:
  - **Admin:** livre.
  - **Secretária:** sala `sublocatario`.
  - **Profissional:** `pode_ver_sala(sala_id)` e `cliente_id = meu_cliente_id()`.
  - Em todos os casos, `criado_por = auth.uid()`.
- `reservas` update:
  - **Admin:** todas.
  - **Secretária:** sala `sublocatario`, tanto antes quanto depois da mudança. Ela não pode mover uma reserva para uma sala de locatário.
  - **Profissional:** reservas dele (5.1), com a sala de destino também liberada para ele.
  - A trigger `validar_reserva` continua barrando o passado para quem não é admin.
- `clientes`:
  - **Select:** admin e secretária veem todos; o profissional vê só o próprio.
  - **Insert** (cadastro rápido): admin e secretária.
  - **Update e delete:** só o admin, como hoje.
- `clientes_salas` e `solicitacoes_acesso`: select e escrita só do admin. O pedido público é gravado pelo service role.
- O Realtime da agenda respeita o RLS, então cada pessoa só recebe eventos das reservas que pode ler.
- `canAccess` (`src/lib/auth/access.ts`): `/dashboard` e `/admin` continuam só para o admin, e `/solicitar-acesso` entra nas rotas públicas.

### 5.4 Página pública "Solicitar acesso"

- Endereço fixo: `/solicitar-acesso`. É esse link que vai para o site da empresa.
- Campos: nome, e-mail e telefone (os três obrigatórios). O botão é "Enviar pedido". A página tem o mesmo visual do login.
- Ao enviar, a pessoa vê sempre a mesma mensagem: "Pedido enviado. Você vai receber um e-mail quando o acesso for aprovado." A mensagem não muda se o e-mail já tiver cadastro ou pedido pendente, para não revelar quem está no sistema.
- Proteção contra abuso: um campo invisível (honeypot) e um limite de pedidos por IP. *(Decisão do Claude; o builder escolhe como implementar o limite.)*
- O login ganha o link "Não tem acesso? Solicite aqui".

### 5.5 Admin → Clientes

```
┌ Pedidos de acesso (2) ─────────────────────────────┐
│ Ana Souza · ana@… · (11) 9…   [Aprovar] [Recusar]  │
└────────────────────────────────────────────────────┘
Cliente        Categoria      Salas   Acesso
Ana Souza      Sublocatário   2       ● Ativo   [Salas] [Editar]
Clínica X      —              —       sem login [Editar]
```

- **Pedidos de acesso:** a seção aparece no topo só quando há pedidos pendentes.
- **Aprovar** abre um diálogo com os dados do pedido e as salas ativas agrupadas por categoria. Tem uma caixa "Todas as salas" que marca ou desmarca tudo. Pelo menos uma sala precisa estar marcada. Ao confirmar:
  1. Envia o convite (`inviteUserByEmail`, com redirect para `/nova-senha`). O e-mail tem o texto de "acesso aprovado".
  2. Cria o cliente com `profile_id` (ou liga a um cliente existente, ver abaixo) e grava as linhas em `clientes_salas`.
  3. Apaga o pedido.

  Se o convite falhar (limite de e-mail, e-mail já usado), nada é gravado e o pedido continua pendente, com a mensagem de erro.
- **Cliente com o mesmo e-mail:** se já existir um cliente sem login com aquele e-mail, o diálogo avisa e liga o login a esse cliente, em vez de criar um duplicado. Assim, o histórico de reservas dele continua junto. *(Decisão do Claude.)*
- **Recusar** pede confirmação e apaga o pedido. Nenhum e-mail é enviado.
- **Tabela de clientes:** ganha as colunas Categoria (calculada), Salas (quantidade) e Acesso (Ativo, Desativado ou "sem login").
- **[Salas]** reabre a mesma seleção de salas para mudar a liberação a qualquer momento. Remover uma sala **não** cancela as reservas futuras do profissional nela. Elas continuam valendo, mas ele deixa de vê-las e editá-las. *(Decisão do Claude; o diálogo avisa quantas reservas futuras ele tem nas salas removidas.)*
- Desativar o acesso de um profissional usa o `profiles.ativo` que já existe, por um botão nessa linha.

### 5.6 Admin → Usuários e Admin → Salas

- **Usuários:** passa a listar e convidar só **Administradores** e **Secretárias** (seletor de perfil com essas duas opções). Profissionais são geridos pela aba Clientes.
- **Salas:** o formulário ganha "Categoria" (Locatário / Sublocatário), e a tabela ganha a coluna Categoria. Mudar a categoria vale na hora para o que a secretária enxerga.

### 5.7 Agenda

- A agenda mostra só as salas que o usuário pode ver. A lista vem do banco já filtrada pelo RLS, e o filtro de salas também só lista essas.
- Arrastar, esticar e editar seguem as regras de 5.1. `canEditReserva` e `canCreateAt` (`src/lib/reservas/permissions.ts`) passam a considerar secretária e profissional, espelhando o RLS.
- O cabeçalho mostra o nome do perfil: Administrador, Secretária ou Profissional.

### 5.8 Modo demonstração e dados de teste

- A seed ganha: 2 salas da categoria Sublocatário, uma secretária de teste, um profissional de teste ligado a um cliente com algumas salas liberadas, e 2 pedidos de acesso pendentes.
- O `/demo/perfil?como=` passa a aceitar `admin`, `secretaria` e `profissional`.

## 6. Deixado para o builder
- Nomes exatos das funções e policies, e se a aprovação roda numa RPC única ou numa Server Action com passos.
- Texto do e-mail de convite (template do Supabase).
- Como implementar o limite por IP.
- Testes: no mínimo, RLS por perfil (o que cada um vê, cria e edita, inclusive tentativas diretas pela API, e que o profissional não consegue ler título nem cliente das reservas dos outros), aprovação e recusa de pedido, a página pública sem vazar se o e-mail existe, e a atualização dos testes que usam `basic`.

