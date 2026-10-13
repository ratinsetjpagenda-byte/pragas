# Pendências

Duas listas: **decisões do cliente** que mudam o código, e o que foi **validado no protótipo mas ainda não foi construído**.

> **Virada para CRM (13/10/2026).** O sistema deixou de ser ERP. Saíram os módulos de
> estoque, de produto aplicado e o financeiro inteiro. O que isso derrubou e o que
> ficou em aberto por causa disso está na seção 4.

## 1. Decisões do cliente que o código já assumiu

Onde não havia resposta, o sistema foi para a opção mais segura. Cada uma é uma troca pequena quando o cliente decidir.

| Pergunta do kit | O que o sistema faz hoje | Onde mudar |
|---|---|---|
| **E12** — O QR fica na estação ou no produto? | **Na estação.** Tipo de serviço com `exigeQR` exige ler todos os pontos do local. O QR de lote no frasco saiu junto com o módulo de produto. | Cadastro do tipo de serviço |
| **E15** — Etiqueta danificada | Digitar o código é permitido, **mas o GPS continua sendo conferido** e a leitura fica marcada como digitada | `QrLeitor.tsx` |
| **E16** — Offline em galpão/subsolo | **Não tem.** Sem sinal, o técnico não registra. | Trabalho grande — orçar à parte |
| Sem GPS no celular | Check-in é **aceito sem distância** (`GEOFENCE_SEM_GPS=registrar`) | `.env` → `bloquear` |
| Raio aceito | 300 m | `.env` → `GEOFENCE_METROS` |
| **Assinatura do cliente** | Obrigatória e **desenhada no celular do técnico**; o PNG fica no banco e aparece na OS. Sem o traço a OS não fecha | `PadAssinatura.tsx` / `POST /os/:id/assinatura` |
| **E27** — Nota fiscal | Fora do sistema, e agora fora do escopo: não há financeiro | — |
| **E30** — Técnico vê o valor da OS? | Não se aplica: a OS não tem valor | — |

## 2. Validado no protótipo, ainda não construído

Em ordem de impacto na operação:

1. **PDF da Ordem de Serviço e do certificado.** Depende de 2 ou 3 OS reais impressas (pergunta M4) para copiar o layout exigido.
2. **Impressão das etiquetas QR** dos pontos. Os códigos já são gerados; falta a folha para imprimir.
3. **Fotos do atendimento.** Precisa de armazenamento de arquivos (S3 ou similar).
4. **WhatsApp e e-mail** automáticos (confirmação de agendamento, pesquisa de satisfação).
5. **Migração do Benu.** Script de importação por CSV — depende do corte de histórico (M1) e de o "Exportar" do Benu entregar CSV (M2).
6. **Telas de cadastro que existem só na API:** novo contrato, editar cliente, novo endereço e contato, e tipos de serviço.
7. **Orçamento / proposta comercial** — lacuna identificada na validação (pergunta E5). Num CRM isso passa a ser central, não acessório.
8. **Relatório de produtividade** (E26).
9. **Área do cliente** (M9) e **app offline** (E16).

## 3. Antes de ir para produção

- [ ] HTTPS configurado (sem ele, câmera, GPS e sessão não funcionam) — ver [DEPLOY.md](DEPLOY.md)
- [ ] Segredos gerados e `.env.production` com `chmod 600`
- [ ] Backup agendado **e cópia para fora do servidor**
- [ ] Restauração do backup testada uma vez
- [ ] Localização definida em todos os endereços com pontos QR
- [ ] Etiquetas QR impressas e coladas nos pontos

## 4. O que a virada para CRM derrubou

Nada disso foi apagado do histórico: está em `git log` na branch `crm` e na migration
`20261013120000_crm_remove_estoque_produto_financeiro`.

| O que saiu | O que vai no lugar |
|---|---|
| Módulo de estoque (depósito, veículo por técnico, saldos, transferências, entradas por NF, descarte, ajuste de inventário) | nada — controle de estoque fica fora do sistema |
| Catálogo de produtos e lotes, e o QR de lote | nada |
| Produto aplicado na OS (`OSProduto`) | a OS registra condição e ação **por ponto**, mais as pragas-alvo |
| Equipamentos | nada |
| Financeiro inteiro: parcelas, baixa manual, inadimplência, prejuízo | nada |
| Integração com o Asaas e o histórico de avisos | nada |
| Valor, forma de pagamento e parcelas na OS | nada |
| Mensalidade e tipo de faturamento no contrato | o contrato guarda vigência e **cadência de visitas** |
| Relatório de rastreabilidade de lotes | o relatório de **presença em campo** continua |

### Perguntas que a virada abriu

1. **O laudo sanitário sobrevive sem o lote?** O Supermercado Rede Norte tem na ficha
   "exige laudo mensal para a vigilância sanitária", e a rastreabilidade do produto
   aplicado era o que sustentava esse laudo em fiscalização. Confirmar com o cliente
   o que a vigilância exige de fato no documento.
2. **Onde o produto aplicado passa a ser anotado?** Se a exigência da certificação
   permanecer, isso volta — talvez como campo de texto na OS, sem baixa de estoque.
3. **Como a empresa fatura agora?** O contrato não guarda mais valor. Se o faturamento
   passa a ser feito fora, alguém precisa dizer quais visitas foram executadas no mês —
   o Plano de Ação conta isso, mas não exporta.
4. **O orçamento/proposta entra?** É a lacuna mais visível de um CRM sem módulo comercial.
