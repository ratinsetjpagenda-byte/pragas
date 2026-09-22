# Pendências

Duas listas: **decisões do cliente** que mudam o código, e o que foi **validado no protótipo mas ainda não foi construído**.

## 1. Decisões do cliente que o código já assumiu

Onde não havia resposta, o sistema foi para a opção mais segura. Cada uma é uma troca pequena quando o cliente decidir.

| Pergunta do kit | O que o sistema faz hoje | Onde mudar |
|---|---|---|
| **E12** — O QR fica na estação ou no produto? | **Os dois.** Tipo de serviço com `exigeQR` exige ler todos os pontos do local; produto com `exigeQR` exige ler o QR do lote. | Cadastro do tipo de serviço / produto |
| **E15** — Etiqueta danificada | Digitar o código é permitido, **mas o GPS continua sendo conferido** e a leitura fica marcada como digitada | `QrLeitor.tsx` |
| **E16** — Offline em galpão/subsolo | **Não tem.** Sem sinal, o técnico não registra. | Trabalho grande — orçar à parte |
| **E30** — Técnico vê o valor da OS? | **Não vê** | `responderOS` em `api/src/modules/os/rotas.ts` |
| Sem GPS no celular | Check-in é **aceito sem distância** (`GEOFENCE_SEM_GPS=registrar`) | `.env` → `bloquear` |
| Raio aceito | 300 m | `.env` → `GEOFENCE_METROS` |
| **E28** — Quem dá baixa manual | Administrador e operador, com confirmação e auditoria | `financeiro/rotas.ts` |
| **Formas de pagamento** | Só **PIX e boleto**. "Sem faturamento" deixou de ser escolha: vem de visita/reserva, de contrato faturado por mensalidade ou de valor zero | `agendarSchema` em `api/src/modules/os/rotas.ts` |
| **Assinatura do cliente** | Obrigatória e **desenhada no celular do técnico**; o PNG fica no banco e aparece na OS. Sem o traço a OS não fecha | `PadAssinatura.tsx` / `POST /os/:id/assinatura` |
| **E27** — Nota fiscal | Fora do sistema (zero NFS-e no Benu). Existe o **relatório mensal para o contador**, exportável em CSV | — |

## 2. Validado no protótipo, ainda não construído

Em ordem de impacto na operação:

1. **Envio de cobrança ao Asaas.** O sistema já **recebe** a confirmação de pagamento pelo webhook — e agora **guarda o histórico** de tudo que o Asaas avisou (Financeiro → Avisos do Asaas) — mas ainda **não cria** a cobrança (PIX/boleto) no Asaas. Hoje as parcelas nascem no sistema e a cobrança é feita por fora. Depende das credenciais da conta atual (pergunta M7).
2. **PDF da Ordem de Serviço e do laudo.** Depende de 2 ou 3 OS reais impressas (pergunta M4) para copiar o layout exigido.
3. **Impressão das etiquetas QR** dos pontos e dos lotes. Os códigos já são gerados; falta a folha para imprimir.
4. **Fotos do atendimento.** Precisa de armazenamento de arquivos (S3 ou similar).
5. **WhatsApp e e-mail** automáticos (confirmação de agendamento, cobrança, pesquisa de satisfação).
6. **Migração do Benu.** Script de importação por CSV — depende do corte de histórico (M1) e de o "Exportar" do Benu entregar CSV (M2).
7. **Telas de cadastro que existem só na API:** novo contrato, editar cliente, novo endereço e contato, e tipos de serviço. Hoje esses dados vêm do seed ou pela API. *(O catálogo de produtos já tem tela: Estoque → Produtos.)*
8. **Envelope / fechamento de caixa** do técnico (pergunta E25 — pode nem ser necessário).
9. **Orçamento / proposta comercial** — lacuna identificada na validação (pergunta E5).
10. **Relatório de produtividade** e **cálculo de comissão** (E26).
11. **Área do cliente** (M9) e **app offline** (E16).

## 3. Antes de ir para produção

- [ ] HTTPS configurado (sem ele, câmera, GPS e sessão não funcionam) — ver [DEPLOY.md](DEPLOY.md)
- [ ] Segredos gerados e `.env.production` com `chmod 600`
- [ ] Backup agendado **e cópia para fora do servidor**
- [ ] Restauração do backup testada uma vez
- [ ] Localização definida em todos os endereços com pontos QR ou produto controlado
- [ ] Etiquetas QR impressas e coladas nos pontos
