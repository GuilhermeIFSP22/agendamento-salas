# Agendamento de Salas Comerciais

Sistema web para reservar salas comerciais e analisar como elas são usadas.

- **Agenda interativa**: arraste para criar, arraste o bloco para remarcar, estique para mudar a duração e clique para editar ou cancelar. Tem visões de dia (com uma coluna por sala), semana, mês e lista, e atualiza em tempo real.
- **Três perfis**:
  - *administrador*: acessa tudo;
  - *secretária*: vê, cria e remarca reservas nas salas de categoria **Sublocatário**;
  - *profissional*: reserva só nas salas liberadas para ele, sempre em nome próprio, e vê as reservas dos outros apenas como "Ocupado".
- **Pedido de acesso**: o profissional pede acesso em /solicitar-acesso. O administrador aprova na aba Clientes, escolhe as salas e o sistema envia o convite por e-mail.
- **Cancelamento com menos de 24h**: o profissional pede o cancelamento, e a secretária ou o administrador aceita ou recusa. Há um sino de aviso no topo e uma aba **Cancelamentos** para acompanhar o andamento.
- **Dashboards (só administrador)**: taxa de ocupação, ocupação por sala, mapa de calor dia × hora, evolução no tempo e ranking de clientes, além do faturamento previsto (aluguéis mensais, locações por hora, receita perdida, faturamento por sala e evolução).
- **Administração**: salas (com categoria Locatário/Sublocatário e valores: mensal com histórico para Locatário, por hora para Sublocatário), clientes (com pedidos de acesso e salas liberadas), horário de funcionamento (com histórico de versões), dias de fechamento, intervalo da agenda e usuários (convite por e-mail).

As regras críticas ficam no banco (Postgres/Supabase) e valem mesmo que alguém tente burlar a interface:
- não há duas reservas sobrepostas na mesma sala;
- nada é reservado fora do horário ou em dia de fechamento;
- reservas passadas só podem ser alteradas por administradores;
- cada reserva tem histórico de alterações;
- as permissões por perfil são aplicadas com RLS.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres, Auth, Realtime) · Tailwind + shadcn/ui · react-big-calendar · Recharts · Vercel.

---

## 1. Pré-requisitos

- Node.js 20.9 ou superior
- Uma conta no [Supabase](https://supabase.com) e outra na [Vercel](https://vercel.com)
- O seu domínio

## 2. Criar o projeto no Supabase

1. No painel do Supabase, clique em **New project**. Escolha a região **South America (São Paulo)** e guarde a senha do banco.
2. Aplique as migrations, que criam as tabelas, as regras, as permissões e as funções dos dashboards. Escolha **uma** das opções:
   - **Pelo terminal (recomendado):**
     ```bash
     npx supabase login
     npx supabase link --project-ref SEU_PROJECT_REF   # o ref aparece na URL do painel
     npm run db:push
     ```
   - **Pelo painel:** abra o **SQL Editor** e execute, **na ordem**, o conteúdo de cada arquivo de `supabase/migrations/` (do `…000001` ao `…000020`).
3. Em **Authentication → Sign In / Providers**:
   - mantenha **Email** habilitado;
   - **desative "Allow new users to sign up"**. Neste sistema, os usuários entram só por convite.
4. Em **Authentication → URL Configuration**:
   - **Site URL:** `https://SEU-DOMINIO`
   - **Redirect URLs:** `https://SEU-DOMINIO/auth/callback` e, para desenvolvimento, `http://localhost:3000/auth/callback`
5. **(Recomendado) Modelos de e-mail.** Em **Authentication → Emails → Templates**, troque o link dos modelos abaixo:

   | Modelo | Link do botão |
   |---|---|
   | **Invite user** | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/nova-senha` |
   | **Reset password** | `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/nova-senha` |

   O sistema também aceita os modelos padrão, pela página `/auth/confirmar`. Ainda assim, o link com `token_hash` é mais robusto: funciona mesmo quando a pessoa abre o e-mail em outro navegador ou dispositivo.
6. Em **Project Settings → API**, copie a **Project URL**, a **anon public key** e a **service_role key**. A service_role key é secreta: nunca a exponha no navegador nem a coloque no git.

### Dados fictícios para teste (opcional)

O arquivo `supabase/seed.sql` cria:
- 6 salas e 12 clientes;
- cerca de 4 meses de reservas fictícias;
- um feriado;
- duas séries de reservas recorrentes: uma semanal criada pela secretária (Sala 6, 17h–18h), que pula a data do feriado, e uma quinzenal do profissional de teste (Sala 5, terças 9h–10h);
- três logins de teste (as Salas 5 e 6 são de Sublocatário);
- dois pedidos de acesso pendentes:

| E-mail | Senha | Perfil |
|---|---|---|
| `admin@teste.local` | `senha123` | administrador |
| `secretaria@teste.local` | `senha123` | secretária |
| `profissional@teste.local` | `senha123` | profissional (Salas 5 e 6) |

Para usar, execute o conteúdo do arquivo no **SQL Editor**.

> ⚠️ **Antes de colocar o sistema em uso real, apague esses três usuários** em *Authentication → Users*, porque as senhas são fracas e públicas. Se quiser começar com o banco limpo, apague também as reservas, os clientes e as salas fictícias. Uma alternativa melhor é usar um projeto Supabase separado só para testes.

### Pedido de acesso dos profissionais

- **Link para o site da empresa:** `https://SEU-DOMINIO/solicitar-acesso`. A página pede nome, e-mail e telefone e sempre responde "Pedido enviado", sem revelar se o e-mail já tem cadastro. O limite é de 5 pedidos por hora por endereço de rede.
- **Aprovação:** em **Administração → Clientes**, os pedidos aparecem no topo. Ao aprovar, o administrador marca as salas, e o sistema envia o mesmo convite por e-mail usado na aba Usuários. O profissional cria a senha pelo link.
- **Texto do convite:** o modelo **Invite user** é o mesmo para administradores, secretárias e profissionais. Sugestão de texto: *"Seu acesso ao Agendamento de Salas foi liberado. Clique no botão abaixo para criar sua senha."*
- **Limite de e-mails:** o envio padrão do Supabase permite poucos e-mails por hora. Para uso real, configure um SMTP próprio em **Authentication → Emails → SMTP Settings**.

### Primeiro administrador (sem usar o seed)

1. Em **Authentication → Users → Invite user**, convide o seu e-mail.
2. Aceite o convite pelo link recebido e defina sua senha.
3. No **SQL Editor**, execute:
   ```sql
   update public.profiles set role = 'admin' where email = 'seu-email@exemplo.com';
   ```

Depois disso, convide os demais usuários pelo próprio sistema, em **Administração → Usuários**.

## 3. Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha com os dados do passo 2.6
npm run dev                  # http://localhost:3000
```

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (usada só no servidor, para enviar convites) |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` em dev; `https://SEU-DOMINIO` em produção |

## 4. Publicar na Vercel com o seu domínio

1. Suba o repositório para o GitHub, GitLab ou Bitbucket.
2. Na Vercel, clique em **Add New → Project** e importe o repositório. O framework Next.js é detectado automaticamente.
3. Em **Environment Variables**, cadastre as 4 variáveis da tabela acima, com `NEXT_PUBLIC_SITE_URL=https://SEU-DOMINIO`.
4. Clique em **Deploy**.
5. Em **Settings → Domains**, adicione o seu domínio e crie no seu provedor de DNS os registros que a Vercel indicar:
   - um registro `A` para o domínio raiz;
   - ou um `CNAME` para um subdomínio como `salas.seudominio.com.br`.
6. Confira se a **Site URL** e as **Redirect URLs** do Supabase (passo 2.4) usam exatamente esse domínio, e se os modelos de e-mail do passo 2.5 foram ajustados.

### Alternativa: Netlify (bom para um ambiente de teste)

O `netlify.toml` já está no projeto. O Netlify aplica sozinho o adaptador de Next.js.

**Pelo terminal (sem precisar de repositório remoto):**
```bash
npx netlify-cli login          # abre o navegador para você entrar na sua conta
npx netlify-cli init           # cria/vincula o site (escolha "Create & configure a new project")
npx netlify-cli env:set NEXT_PUBLIC_SUPABASE_URL "..."
npx netlify-cli env:set NEXT_PUBLIC_SUPABASE_ANON_KEY "..."
npx netlify-cli env:set SUPABASE_SERVICE_ROLE_KEY "..."
npx netlify-cli env:set NEXT_PUBLIC_SITE_URL "https://SEU-SITE.netlify.app"
npx netlify-cli deploy --build --prod
```

**Pelo painel:** envie o repositório ao GitHub e use **Add new site → Import an existing project**. Depois cadastre as 4 variáveis em **Site configuration → Environment variables**.

Depois do deploy, coloque a URL `https://SEU-SITE.netlify.app` no Supabase, como **Site URL** e como Redirect URL `https://SEU-SITE.netlify.app/auth/callback` (passo 2.4). Os links de convite e de recuperação de senha dependem disso.

### Modo demonstração (ambiente de teste sem tela de login)

Com a variável **`NEXT_PUBLIC_DEMO_MODE=true`** (ou `DEMO_MODE=true` fora do Netlify), quem abre o site entra automaticamente como o administrador de teste do seed (`admin@teste.local`). Uma faixa no topo permite **ver como secretária ou profissional** e voltar. Nesse modo, o botão "Sair" some e os convites por e-mail ficam desativados.

- É preciso ter rodado o `supabase/seed.sql`, que cria os usuários de teste.
- **Qualquer pessoa com o link vira administradora dos dados de teste.** Use somente num projeto Supabase de teste, nunca com dados reais.
- Para voltar ao login normal, remova a variável (ou defina `DEMO_MODE=false`) e faça um novo deploy.

## 5. Testes

```bash
npm test          # todos os testes (unitários e regras do banco)
npm run test:db   # só as regras do banco
```

Os testes do banco usam o **PGlite**, um Postgres que roda dentro do Node, então dispensam Docker. Eles aplicam as mesmas migrations de `supabase/migrations/` sobre um stub mínimo do ambiente Supabase (`tests/db/supabase-stub.sql`).

## 6. Tipos do banco (opcional)

Para gerar os tipos TypeScript a partir do seu projeto, execute:
```bash
SUPABASE_PROJECT_ID=SEU_PROJECT_REF npm run db:types
```

## Como a ocupação é calculada

**Taxa de ocupação** = horas reservadas confirmadas ÷ horas de funcionamento disponíveis, no período e nas salas filtradas.

As horas disponíveis de cada dia seguem a **versão do horário vigente naquele dia** e:
- descontam os dias de fechamento;
- contam cada sala só nos dias em que ela existia e estava ativa.

Reservas canceladas não contam como uso, mas entram na **taxa de cancelamento**. Todos os horários são tratados no fuso **America/Sao_Paulo**.

## Valores e faturamento

Os valores são cadastrados em **Administração › Salas** e só o administrador vê (inclusive no banco, por RLS). O tipo de cobrança segue a categoria da sala:

- **Locatário: aluguel mensal.** Cada valor tem uma data "válido a partir de". Um reajuste cria uma nova versão, e os meses anteriores continuam com o valor antigo. No dashboard, o aluguel é proporcional aos dias: para cada dia em que a sala estava ativa, entra `valor do mês ÷ dias do mês`. Um mês inteiro dá exatamente o valor mensal. Fechamentos contam, porque o aluguel é do mês.
- **Sublocatário: valor por hora.** Cada reserva **guarda o valor do momento em que foi feita**. Um reajuste não muda as reservas já feitas. Remarcar o horário, mudar a duração ou trocar de sala grava o valor atual da sala. Editar só o título ou o cliente mantém o valor. Reservas futuras feitas antes de a sala ter um valor passam a usar o primeiro valor cadastrado; as reservas passadas sem valor continuam somando R$ 0.

O dashboard mostra:
- o **faturamento previsto**, que soma o aluguel mensal e as horas das reservas confirmadas multiplicadas pelo valor guardado em cada uma;
- a **receita perdida**, que é o mesmo cálculo feito sobre as reservas canceladas;
- o faturamento por sala e a evolução do faturamento.

Um aviso aparece quando há reservas ou salas sem valor cadastrado no período, e essas reservas somam R$ 0.

No ranking de clientes, o valor de cada cliente soma as locações por hora dele e uma parte do aluguel das salas Locatário liberadas para ele. O aluguel de cada dia é dividido igualmente entre os clientes que tinham a sala liberada **naquele dia**.

**O passado não muda.** O banco guarda o histórico e recusa alterações que mudariam meses anteriores:
- **Categoria:** mudar uma sala de Locatário para Sublocatário (ou o contrário) vale a partir do dia da mudança. Os dias anteriores continuam com a categoria antiga.
- **Valor mensal:** um valor que já está valendo não pode ser excluído nem alterado. Um reajuste deve começar hoje ou depois. Só um valor agendado para o futuro pode ser excluído. O primeiro valor de uma sala pode começar em uma data passada.
- **Acesso:** liberar uma sala para um cliente vale a partir do dia da liberação. Retirar o acesso não muda a divisão do aluguel nos dias anteriores.

## Cancelamento com menos de 24h

- Com **24h ou mais** de antecedência, quem pode editar a reserva cancela direto, como antes.
- Com **menos de 24h**, o **profissional** não cancela direto: ele clica em **Solicitar cancelamento** (motivo opcional). A regra vale também no banco.
- Enquanto o pedido espera, a reserva **continua valendo** e o horário segue ocupado. Na agenda, ela aparece com contorno tracejado e a marca "Cancelamento solicitado".
- **Quem decide:** o administrador (qualquer sala) ou a secretária (salas Sublocatário). Basta uma decisão.
  - **Aceitar** cancela a reserva e libera o horário. A reserva entra em "receita perdida".
  - **Recusar** mantém a reserva. Quem recusa pode escrever um motivo, que o profissional vê.
- O profissional pode **desistir** do pedido enquanto ele está pendente. Com pedido pendente, ele não pode remarcar a reserva.
- Se a reserva começar sem decisão, o pedido aparece como **Expirado**, e a reserva continuou valendo.
- Uma reserva já em andamento só pode ser cancelada pela secretária ou pelo administrador.
- **Sino:** para a secretária e o administrador, mostra quantos pedidos aguardam decisão. Para o profissional, mostra as decisões que ele ainda não viu. Abrir a aba **Cancelamentos** marca as decisões como vistas.
- Não há envio de e-mail. Os avisos aparecem só dentro do sistema e atualizam em tempo real.

## Reservas recorrentes

Para quem atende toda semana ou a cada 15 dias no mesmo horário, como um psicólogo, dá para reservar a série inteira de uma vez.

- **Como criar:** ao fazer uma reserva, marque **Repetir** e escolha a frequência:
  - **Todos os dias:** só nos dias em que a unidade funciona (pelo horário de funcionamento); dias fechados nem entram na série;
  - **Toda semana:** a cada 7 dias;
  - **A cada 2 semanas:** a cada 14 dias;
  - **Todo mês:** no mesmo dia do mês. Se o mês não tem esse dia (um dia 31, por exemplo), a data é pulada;
  - **Todos os anos:** no mesmo dia e mês (29/02 só nos anos bissextos);
  - **Personalizado:** "a cada **N** dias, semanas ou meses". Em semanas, escolha os dias (ex.: segundas e quartas).

  Depois escolha quando a série termina: **numa data** ou **após N sessões** (padrão: 30 na diária, 12 na semanal, 2 na anual e 6 nas demais). A tela mostra a prévia das datas antes de salvar.
- **Quem pode:** as mesmas regras de uma reserva comum. O administrador cria em qualquer sala, a secretária nas salas de Sublocatário e o **profissional cria a própria série** nas salas liberadas para ele.
- **Limite de 12 meses:** a última sessão pode ficar no máximo 12 meses depois da primeira. Para continuar depois disso, crie uma nova série.
- **Datas puladas:** as datas livres são reservadas e as que têm problema ficam de fora. Ao salvar, aparece um resumo com as datas puladas e o motivo de cada uma:
  - horário ocupado;
  - unidade fechada (feriado ou fechamento);
  - fora do horário de funcionamento;
  - sala inativa;
  - data no passado;
  - dia inexistente no mês.

  Se nenhuma data puder ser reservada, nada é gravado e o resumo explica o porquê.
- **Cada sessão é uma reserva comum.** Ela aparece na agenda, entra na ocupação e no faturamento e segue a regra das 24h do cancelamento.
- **"Só esta" ou "esta e as próximas":** ao editar ou cancelar uma sessão de série, o sistema pergunta o alcance:
  - **só esta:** muda ou cancela apenas aquela sessão;
  - **esta e as próximas:** aplica a mudança (por exemplo, outro horário ou outra sala) ou o cancelamento a ela e a todas as sessões seguintes da série. As sessões anteriores não mudam.

  Também aqui as datas com problema ficam de fora e aparecem no resumo. No cancelamento pelo profissional, as sessões com menos de 24h viram **pedido de cancelamento** e as outras são canceladas direto. Sessões com pedido de cancelamento pendente não são remarcadas.
- **Migrations:** em um banco que já está em uso, aplique `20261221000016_series.sql`, `20261221000017_criar_serie.sql` , `20261221000018_series_a_partir.sql`, `20261222000019_alterar_serie_ajustes.sql` e `20261222000020_repetir_opcoes.sql`, nessa ordem (ou rode `npm run db:push`).

## Estrutura

```
supabase/migrations/   schema, regras, RLS, RPCs administrativas e métricas
supabase/seed.sql      dados fictícios
src/proxy.ts           sessão + controle de acesso por perfil
src/app/(auth)/        login, recuperação e definição de senha
src/app/(app)/         agenda, dashboard e administração
src/components/        agenda, dashboard, admin e ui (shadcn)
src/lib/               regras compartilhadas (permissões, fuso, períodos, erros)
tests/                 testes unitários (tests/lib) e do banco (tests/db)
```
