# Pedido ao André (Benu) — criar cliente e OS pela agenda da Ratinset

**Situação:** rascunho, ainda não enviado (22/12/2026).
**Contexto:** a leitura das OS do Benu está no ar (`retornoRelatorioOS`, a cada 15 min).
Para o operacional ser feito pela agenda da Ratinset, faltam as respostas abaixo.
O que o sistema faz e não faz hoje está em [DEPLOY-RENDER.md](DEPLOY-RENDER.md), item 4b.

---

Oi, André! A integração da Ratinset já está no ar lendo as OS pelo `retornoRelatorioOS`. Obrigado pela ajuda até aqui.

Agora queremos que a agenda da Ratinset crie cliente e OS no Benu. Pelo swagger, o caminho seria:
- **cliente:** `POST /erpCrmWar/servicosCrm/cards` com `prospecto`, que devolve o `cdCliente`;
- **OS:** `POST /new/servicos/servicosOperacionais/criarServico`.

Ficaram 6 dúvidas:

1. **Código do endereço.** O `criarServico` exige `cdEndereco`, mas nem o `retornoRelatorioOS` nem a resposta do `POST /cards` devolvem esse código. Vocês conseguem incluir o `cdEndereco` nessas duas respostas? Outra saída seria um endpoint que liste os endereços de um cliente com o código de cada um. Se o caminho for o `clienteDetalhado`, qual é o `nrBdEmpresa` da Ratinset?

2. **Cliente criado pelo card.** O cliente que nasce do `prospecto` no `POST /cards` já pode receber OS pelo `criarServico`, ou precisa virar cliente de alguma outra forma antes?

3. **Funil e etapa do card.** Em qual `cdFunil` e `cdEtapa` devemos criar esses cards? Ou existe outro jeito recomendado de cadastrar cliente pela API, sem passar pelo CRM?

4. **Modelo de serviço.** Qual `cdModelo` usar no `criarServico` para "Controle de Pragas"? Nas OS lidas, o `cdModeloOs` vem sempre 1. É o mesmo código?

5. **Horário com 3 horas de diferença.** No `retornoRelatorioOS`, as horas gravadas (`hrInicio`, `hrFim`, `hrCheckinInicio`, `hrCheckinFim`) vêm 3 horas a menos do que a tela do Benu mostra. Exemplo: a OS 13414 aparece de 14:00 às 15:30 na tela e chega como `11:00:00 AM` a `12:30:00 PM`. A hora atual, que vem nos campos de check-in vazios, chega certa. Isso é esperado? No `criarServico`, devemos mandar `horaIni`/`horaFim` no horário da tela ou com a mesma diferença?

6. **Sessão do usuário.** Usar a API com a chave de um funcionário derruba o login desse mesmo funcionário no navegador ou no app? Hoje a chave é de um usuário que também usa o Benu no dia a dia, e houve uma queda de login que queremos descartar.

Também continua de pé o pedido anterior: endpoints para **alterar** (data, horário, técnico) e **cancelar** OS. Sem eles, depois de criada, a OS só pode ser mudada pela tela do Benu.

Para os testes, vamos precisar criar um cliente e uma OS de verdade. Se tiverem um cliente de teste ou uma forma de apagar depois, ajuda bastante.

Valeu!
