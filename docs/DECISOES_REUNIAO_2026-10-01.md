# Decisões da reunião de 01/10/2026

Extraído da transcrição automática da chamada com o cliente. A transcrição tem
falhas de reconhecimento de voz; onde a fala ficou ambígua, está marcado
**(confirmar)** em vez de virar decisão.

---

## 1. Resumo das decisões

| # | Decisão | Onde mexe | Situação |
|---|---|---|---|
| 1 | Na agenda, mostrar o **endereço ao lado do nome** do cliente | `Agenda.tsx` | ✅ feito |
| 2 | No cadastro de cliente, **só o endereço principal** e **tirar Rota** | `NovoClienteModal.tsx` | ✅ feito |
| 3 | A busca de cliente passa a filtrar também por **telefone** | `clientes/rotas.ts` | ✅ feito |
| 4 | **Produtos e serviços deixam de ter preço** no cadastro | schema + catálogo + agendamento | ✅ feito |
| 5 | O **valor é informado na OS**, junto com produto e serviço | `AgendarModal.tsx` | ✅ feito |
| 6 | **Responsável Técnico sai da tela**, mas continua gravado em toda OS | agendamento + Equipe | ✅ feito |
| 7 | **Contratos**: modelo com variáveis → envia → cliente assina → arquiva assinado | módulo novo | a fazer |
| 8 | **QR é só do porta-isca**, fixo no cliente, único por caixa, dentro dela | derruba o QR de lote | aguarda pergunta 2 |
| 9 | Conclusão da OS exige **assinatura + foto** e, havendo porta-isca, **os QR lidos** | `CampoOS.tsx` + API | falta a foto |
| 10 | **Estoque por veículo sai**; o consumo continua sendo lançado na OS | módulo de estoque | aguarda pergunta 5 |
| 11 | Hierarquia: administrador vê tudo; gerente não dá baixa | já está parcialmente feito | aguarda pergunta 7 |

---

## 2. O que cada decisão significa

### 2.1 Agenda e cadastro (itens 1 a 3)

- **Agenda**: hoje o card mostra cliente, serviço, técnico e status. Entra o
  endereço (logradouro e bairro bastam) na mesma linha do nome.
- **Cadastro de cliente**: o formulário fica com um endereço só, o principal.
  O campo **Rota sai**. Atenção: Rota não é usada só ali — ela também filtra a
  lista de clientes e é copiada para a OS (`OrdemServico.rotaId`).
  **(confirmar)** se o conceito de rota morre por inteiro ou só sai desta tela.
- **Busca**: a API já procura por nome, razão social, número do cliente e
  CPF/CNPJ. Entra o telefone — pelos dígitos, ignorando máscara, como já é
  feito com o documento.

### 2.2 Preço sai do catálogo, valor entra na OS (itens 4 e 5)

Hoje o tipo de serviço tem `valorBase`, e a OS usa esse valor quando quem
agenda não digita nada. Produto nunca teve preço.

Passa a ser: catálogo sem preço nenhum, e **o valor é digitado na OS**. Isso
torna o campo Valor obrigatório no agendamento de serviço — hoje ele é
opcional justamente porque havia um valor de tabela para cair.

### 2.3 Responsável Técnico (item 6)

A empresa tem **um** RT. Ele deixa de ser escolhido a cada OS e passa a ser
uma configuração da empresa, aplicada automaticamente a toda OS criada e
impressa no certificado. O campo some da tela de agendamento; o dado continua
gravado em cada OS, como hoje.

### 2.4 Contratos (item 7)

Fluxo pedido, do começo ao fim:

1. Buscar o cliente por nome, CPF/CNPJ ou número — a mesma busca da OS.
2. Escolher um **modelo de documento** com variáveis (nome, preço, grupo…),
   que o sistema preenche com os dados daquele cliente.
3. Gerar o documento e enviar ao cliente.
4. O cliente assina **fora do sistema** e devolve.
5. O arquivo assinado é **anexado e arquivado** no contrato.

Duas coisas que isso exige e que ainda não existem:

- um **editor de modelo** com variáveis e a geração do documento final;
- **armazenamento de arquivos** para guardar o contrato assinado — a mesma
  dependência da foto do atendimento.

**(confirmar)** o que é a variável "grupo" na fala. E se a assinatura é mesmo
fora do sistema (imprimir/assinar/escanear) ou se eles esperam assinatura
eletrônica.

### 2.5 QR: o que o cliente descreveu (item 8)

Esta é a decisão mais importante da reunião, porque **responde a pergunta E12
do kit** — que estava em aberto e que o sistema resolveu nos dois sentidos por
precaução.

O que ele descreveu:

- o QR fica **dentro da caixa de porta-isca**, no cliente;
- **cada caixa tem um código único**, e um cliente tem várias caixas;
- serve ao **controle mensal do cliente recorrente**: provar que o operador
  passou em cada porta-isca;
- é **exigência de certificação** — a auditoria do local cobra isso;
- **nem todo serviço exige**: na prática é desratização / controle de roedores.

Isso é exatamente o **Ponto QR** que já está construído. O que **não** é:
o QR do lote no frasco do produto (`Produto.exigeQR`), que foi construído como
a outra leitura possível de E12. Pelo que ele descreveu, **essa parte sai** —
nenhuma fala menciona escanear frasco.

Há um detalhe a acertar: na conversa, o gatilho foi dito das duas formas —
"quando o serviço tiver como produto esse porta-isca" e "controle de roedores".
Hoje o gatilho é o **tipo de serviço** (`TipoServico.exigeQR`), que é o mais
simples de operar. **(confirmar)** se basta marcar os serviços de roedores.

### 2.6 Conclusão da OS (item 9)

Para fechar a OS o técnico precisa de:

- **assinatura do cliente** na tela — já funciona;
- **foto** do atendimento — **ainda não existe**, depende de armazenamento de arquivos;
- **todos os QR lidos**, quando o serviço for de porta-isca — já funciona.

### 2.7 Estoque (item 10)

Aqui a transcrição tem as duas pontas, e elas puxam para lados diferentes:

- ele pediu para **tirar o estoque por técnico/veículo**;
- e descreveu que o técnico **leva produto no caminhão** e **lança na OS o que
  usou** ("50 ml disto, 20 raticidas, tantas gramas de gel").

O lançamento na OS fica — isso é o que está construído e é o que ele quer. O
que sai é o **centro de estoque por veículo** e o abastecimento do carro.

A consequência de tirar: hoje a baixa sai do estoque do veículo daquele
técnico, o que responde "quem levou o quê e quanto sobrou no carro". Sem isso,
a baixa passa a sair de um **depósito único** e esse controle acaba. A
rastreabilidade do lote até o cliente continua, porque ela vem do lançamento
na OS, não do veículo.

**(confirmar)** com ele que é isso mesmo — a fala foi do Davi, não dele, e é a
mudança que mais joga trabalho fora.

### 2.8 Permissões (item 11)

Administrador controla tudo; o gerente tem limite — a fala cita não poder dar
baixa. Hoje já existem quatro papéis (ADMIN, OPERADOR, RT, TECNICO) e a baixa
manual é de ADMIN e OPERADOR. **(confirmar)** se "gerente" é o OPERADOR de
hoje e exatamente o que ele não pode fazer.

---

## 3. O que isso derruba do que já está pronto

Vale ter claro antes de começar:

| O que sai | Por quê |
|---|---|
| QR de lote no produto (`Produto.exigeQR` e a leitura no app) | E12 respondida: o QR é da caixa, não do frasco |
| `TipoServico.valorBase` e a sugestão de preço | catálogo sem preço |
| Centro de estoque por veículo e o abastecimento | pedido explicitamente |
| Campo de RT no agendamento | vira configuração da empresa |
| Campo Rota no cadastro de cliente | pedido explicitamente |

Nada disso é perda de trabalho inútil: a leitura de QR, a prova por GPS e o
lançamento de produto continuam — muda o gatilho e de onde sai a baixa.

---

## 4. Perguntas em aberto

1. Rota morre por inteiro ou só sai da tela de cadastro?
2. O gatilho do QR é o tipo de serviço (roedores) ou a presença do porta-isca?
3. O que é a variável "grupo" no modelo de contrato?
4. O contrato é assinado no papel e escaneado, ou esperam assinatura eletrônica?
5. Confirmar que o estoque por veículo sai mesmo — ele perde o controle do carro.
6. Quantas fotos por OS, e são obrigatórias para fechar?
7. "Gerente" é o papel OPERADOR de hoje? O que exatamente ele não pode?

---

## 5. O que já foi implementado (01/10)

Itens 1 a 6, que não dependiam de nenhuma pergunta em aberto:

- **Agenda** mostra logradouro, número e bairro embaixo do nome, inclusive na visão compacta.
- **Rota** saiu do cadastro de cliente. O conceito continua existindo no resto do
  sistema até a pergunta 1 ser respondida.
- **Busca de cliente** acha por telefone. O número passou a ser guardado também
  sem máscara (`Telefone.digitos`), senão procurar `988124455` não acharia
  `(83) 98812-4455`.
- **Preço saiu do catálogo** (`TipoServico.valorBase` foi removido). O valor por
  visita de contrato passou para a linha do plano de ação, que é onde ele
  pertence: é o combinado com aquele cliente.
- **Valor virou obrigatório** no agendamento de serviço. Zero continua
  significando "não cobrar". A API recusa com mensagem explícita se faltar.
- **Responsável Técnico** sai do agendamento e vira configuração da empresa, na
  tela de Equipe. Toda OS nova nasce com ele.

Migração: `20261001120000_rt_padrao_e_catalogo_sem_preco`. Ela preenche o RT da
empresa com o RT que já existia e copia o preço de tabela para os contratos
antes de apagar a coluna, para nenhum contrato vigente perder valor.

## 6. Ordem sugerida

Primeiro o que é rápido e aparece na demonstração:

1. Endereço na agenda, Rota fora do cadastro, telefone na busca (itens 1 a 3)
2. Preço fora do catálogo e valor na OS (itens 4 e 5)
3. RT como configuração da empresa (item 6)
4. Tirar o QR de lote, deixando só o ponto (item 8)

Depois o que depende de decisão ou de infraestrutura:

5. Armazenamento de arquivos — destrava **foto** e **contrato assinado** de uma vez
6. Fotos na conclusão (item 9)
7. Reforma do estoque (item 10) — só depois da pergunta 5 respondida
8. Módulo de contratos com modelo e variáveis (item 7)

---

## 7. Virada para CRM (13/10/2026)

**Este documento descreve um ERP e ficou histórico.** O sistema passou a ser um CRM:
saíram os módulos de estoque, de produto aplicado e o financeiro inteiro.

O que isso faz com as decisões acima:

| # | Decisão de 01/10 | Situação depois da virada |
|---|---|---|
| 1 a 3 | Endereço na agenda, rota fora do cadastro, busca por telefone | ✅ continuam valendo |
| 4 e 5 | Preço sai do catálogo, valor vai para a OS | **sem efeito** — a OS não tem mais valor nenhum |
| 6 | RT como configuração da empresa | ✅ continua valendo |
| 7 | Contratos com modelo e variáveis | continua a fazer, e agora é mais central |
| 8 | QR só do porta-isca, não do lote | ✅ resolvido por consequência: o QR de lote saiu com o módulo de produto |
| 9 | Conclusão exige assinatura + foto + QR lidos | assinatura e QR ✅; **foto ainda falta** |
| 10 | Tirar estoque por veículo | ✅ saiu — e o módulo de estoque inteiro foi com ele |
| 11 | Hierarquia de permissões | ✅ continua valendo, mas "gerente não dá baixa" perdeu o objeto |

As perguntas em aberto da seção 4 que a virada **respondeu**: a 2 (gatilho do QR
continua sendo o tipo de serviço) e a 5 (o estoque saiu inteiro). A 1, a 3 e a 4
seguem abertas. A 6 (fotos) e a 7 (permissões) também.

Perguntas **novas** que a virada abriu estão na seção 4 de [PENDENCIAS.md](PENDENCIAS.md) —
a mais importante é se o laudo sanitário sobrevive sem a rastreabilidade de lote.
