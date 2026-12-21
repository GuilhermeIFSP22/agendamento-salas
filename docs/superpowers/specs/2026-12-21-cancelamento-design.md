# Cancelamento com menos de 24h — aceite e acompanhamento (parte 3)

## Por quê
Cancelamentos em cima da hora deixam a sala vazia e viram receita perdida. O cliente quer que, nesses casos, o cancelamento passe pela secretária ou pelo administrador, com aviso dentro do sistema, e que o profissional acompanhe o andamento numa aba própria.

## Decisões do usuário
- Com menos de 24h, o cancelamento feito por quem reservou vira um **pedido**. A secretária e o admin são notificados e aceitam ou recusam.
- O profissional tem uma **aba nova** para acompanhar o status dos pedidos.
- "Siga com a implementação" depois das propostas. Por isso valem as escolhas abaixo marcadas como *proposta aprovada*.

## Regras
- **Quem precisa de aceite** *(proposta aprovada)*: só o **profissional**, ao cancelar a própria reserva com início em menos de 24h (e ainda não iniciada). Admin e secretária cancelam direto, como hoje. Com 24h ou mais, o cancelamento continua imediato.
- **Quem decide** *(proposta aprovada: um dos dois basta)*: o admin, em qualquer sala, ou a secretária, nas salas Sublocatário. A primeira decisão vale.
- **O banco garante a regra**: um profissional não consegue mudar a reserva para `cancelada` com menos de 24h (`CANCELAMENTO_REQUER_ACEITE`).
- **Pedido**: tem um motivo opcional (até 500 caracteres) e só pode haver um pedido pendente por reserva. Enquanto o pedido espera, a reserva continua valendo e o horário continua ocupado. Na agenda, a reserva aparece com a marca "Cancelamento solicitado".
- **Aceitar**: a reserva é cancelada (`cancelado_por` = quem aceitou) e entra em "receita perdida".
- **Recusar**: tem um motivo opcional, e a reserva continua valendo.
- **Desistir**: o profissional pode desistir enquanto o pedido está pendente.
- **Expirado**: um pedido pendente cuja reserva já começou é exibido como "Expirado" e não pode mais ser decidido. O status é calculado na hora, sem rotina agendada. *(Decisão do Claude.)*
- **Alterações durante o pedido** *(decisão do Claude)*:
  - o profissional não remarca uma reserva com pedido pendente (`CANCELAMENTO_PENDENTE`) e precisa desistir antes;
  - admin e secretária podem remarcar, e o pedido continua valendo para a reserva;
  - se admin ou secretária cancelarem a reserva direto, o pedido pendente fica como aceito por quem cancelou.

## Telas
- **Aba "Cancelamentos"** (`/cancelamentos`), para todos os perfis:
  - o profissional vê "Meus cancelamentos": os pedidos dele, com os pendentes primeiro e depois os mais recentes. Cada um mostra sala, data e hora, quando foi pedido, o motivo, o status (Pendente, Aceito, Recusado, Desistiu ou Expirado), quem decidiu, quando e o motivo da recusa. Os pendentes têm o botão "Desistir do cancelamento";
  - admin e secretária veem "Pedidos de cancelamento": os pendentes com Aceitar e Recusar (motivo opcional) e o histórico dos decididos.
- **Sino no topo** com um contador, atualizado em tempo real:
  - admin e secretária: pedidos pendentes não expirados que eles podem decidir;
  - profissional: pedidos decididos ou expirados que ele ainda não viu. Abrir a aba marca esses pedidos como vistos.
- **Painel da reserva**:
  - para o profissional, com menos de 24h, o botão vira "Solicitar cancelamento", com aviso e campo de motivo;
  - com pedido pendente, aparece "Cancelamento solicitado" e o botão "Desistir";
  - para admin e secretária, com pedido pendente, aparecem "Aceitar" e "Recusar" no próprio painel.
- **Sem e-mail** nesta parte, porque o sistema não tem um serviço de envio.

## Dados
- A tabela `cancelamentos_solicitados(id, reserva_id, cliente_id, solicitado_por, motivo, status pendente|aceito|recusado|desistido, decidido_por, decidido_em, motivo_recusa, visto_pelo_solicitante, created_at)` só é gravada por RPCs e triggers.
- RLS de leitura:
  - admin lê tudo;
  - secretária lê os pedidos das salas Sublocatário;
  - profissional lê os pedidos do próprio cliente.
- A tabela entra no `supabase_realtime`. Ela não guarda valores.
- RPCs: `solicitar_cancelamento`, `decidir_cancelamento`, `desistir_cancelamento`, `marcar_cancelamentos_vistos`.

## Abordagens
- **Pedido em tabela própria com RPCs** *(escolhida)*: guarda o histórico de cada pedido para a aba, e a regra fica no banco.
- **Novo status `cancelamento_pendente` na reserva**: mexeria em todas as consultas e métricas que filtram `confirmada` e não guardaria o histórico de recusas.

## Não faz parte (anotado)
- Remarcar com menos de 24h, que poderia ser usado para driblar a regra. Fica anotado para decisão futura.
- E-mail ou WhatsApp.
