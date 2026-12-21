# Financeiro — históricos que preservam o passado (design curto)

**Pedido (usuário, após a revisão da parte 2):** mudanças de categoria, exclusão de valores e retirada de acesso não podem alterar os dados de períodos passados; e o ranking precisa de teste de acesso para não-admin.

## Decisões
1. **Categoria com histórico.** Tabela `salas_categorias(sala_id, vigente_desde, categoria)`, gravada por trigger em `salas` (criação: desde `ativa_desde`; mudança: desde hoje em São Paulo, mesma data substitui). As métricas usam `categoria_no_dia(sala, dia)`: o aluguel só conta nos dias em que a sala era Locatário; "reserva sem valor" usa a categoria do dia da reserva. Agenda e permissões continuam com a categoria atual.
2. **Valores mensais imutáveis no passado** (opção recomendada; o usuário mandou seguir). O banco recusa:
   - excluir uma versão que já começou a valer (`vigente_desde <= hoje`) → `VALOR_EM_VIGOR`;
   - alterar uma versão que já começou, ou criar/mover uma versão para antes de hoje quando a sala já tem algum valor → `VALOR_PASSADO`.
   O **primeiro** valor de uma sala pode ter data no passado. Sem usuário autenticado (seed, service role) a regra não se aplica (*decisão do Claude*). Na tela, "Excluir" só aparece nos valores futuros, com confirmação, e a data mínima de um novo valor é hoje quando já há histórico.
3. **Acesso com histórico.** Tabela `clientes_salas_historico(cliente_id, sala_id, de, ate)`, gravada por trigger em `clientes_salas` (liberar: `de` = hoje; retirar: `ate` = hoje). Acessos já existentes entram com `de = -infinity`. O ranking divide o aluguel de cada dia entre os clientes com acesso naquele dia.
4. **Teste** de que `ranking_clientes` recusa quem não é admin.

## Abordagens consideradas
- Versionar por tabelas de histórico alimentadas por trigger (escolhida): o app não muda o jeito de gravar, e o passado fica fixo no banco.
- Congelar o faturamento mensal em fechamentos (snapshot por mês): exigiria rotina de fechamento e não cobre o período corrente.

Tabelas novas: só admin lê; ninguém escreve direto (só triggers). Migration `…000013`.
