> ⚠️ **Documento histórico — não é lista de recursos.**
>
> Este é o roteiro de *perguntas* da reunião de validação de 22/09/2026. Ele descreve
> telas e campos como existiam (ou como se esperava que existissem) naquela data, e
> alguns nunca foram construídos — o laudo em PDF, por exemplo.
>
> Em **13/10/2026 o sistema virou um CRM**: os módulos de estoque, de produto aplicado
> e o financeiro inteiro saíram. As seções 2.2 (item 3, aplicação de produtos), 3.6
> (estoque e veículos) e 3.7 (financeiro) descrevem coisas que **não existem mais**.
>
> Para o estado atual, veja o [README](../README.md) e [PENDENCIAS.md](PENDENCIAS.md).

---

# Roteiro de Levantamento & Validação de Telas, Campos e Regras de Negócio
**Projeto:** Ratinset (Sistema de Controle de Pragas & Gestão Operacional)  
**Objetivo:** Guia prático para condução de reunião com o cliente via Google Meet, validação tela a tela, mapeamento de regras específicas e checklist de fluxos operacionais.

---

## 🎯 1. Estratégia de Documentação com IA

Para garantir agilidade e precisão técnica:
1. **Gravar a chamada no Google Meet** (usar transcrição nativa do Google Workspace, *tl;dv*, *Tactiq* ou gravação com Whisper).
2. **Conduzir a apresentação visual** seguindo o roteiro tela a tela abaixo.
3. **Pós-reunião com a IA:** Enviar a transcrição do áudio + anotações deste checklist. A IA irá transformar as falas do cliente em:
   - Especificação formal de regras de negócio;
   - Matriz de campos adicionais/alterados;
   - Regras específicas de produtos químicos, laudos e integrações.

---

## 📱 2. Módulo de Campo (Aplicativo do Técnico / Mobile)

### 2.1. Painel do Técnico (`/campo`)
* **Objetivo:** Exibir a jornada diária do técnico com agendamentos do dia.
* **Campos e Elementos Atuais:**
  - Número da OS (#);
  - Nome do Cliente e Tipo de Pessoa;
  - Tipo de Serviço (ex: Desratização, Desinsetização);
  - Endereço completo com bairro e cidade;
  - Horário agendado e status da OS (*Agendado, Em Andamento, Concluído*);
  - Botão de Iniciar Atendimento.
* **Checklist de Validação com o Cliente:**
  - [ ] O técnico deve ver apenas as OS do dia ou também os próximos dias da semana?
  - [ ] O técnico pode ver a rota inteira ou apenas uma OS de cada vez?
  - [ ] Necessário botão de atalho para abrir trajeto direto no Waze / Google Maps?
  - [ ] O técnico tem permissão para reagendar uma OS direto do celular?

---

### 2.2. Execução da Ordem de Serviço (`/campo/os/:id`)
* **Objetivo:** Registro detalhado de todo o serviço executado em campo com prova de presença.
* **Campos e Etapas Atuais:**
  1. **Check-in Georreferenciado:**
     - Botão de Check-in que captura Latitude, Longitude e valida a distância do raio do endereço (Geofence).
  2. **Leitura de Pontos com QR Code (Armadilhas, PPI, Caixas Porta-Iscas, Luminosas):**
     - Leitura via câmera do QR Code (ou digitação manual com flag de etiqueta danificada);
     - Condição do Ponto: `Intacta`, `Consumo parcial`, `Consumo total`, `Violada`, `Ausente`;
     - Ação Realizada: `Nenhuma`, `Reposição de isca`, `Substituição`, `Limpeza`;
     - Observações pontuais por armadilha.
  3. **Aplicação de Produtos e Químicos:**
     - Seleção do Produto e Lote presente no veículo do técnico;
     - Quantidade gasta (com unidade de medida);
     - Dose e Diluente padrão ou customizado;
     - Leitura de QR Code do Lote (para químicos controlados que exigem rastreabilidade de abertura no local);
     - Equipamento utilizado (ex: Atomizador, Pulverizador costal).
  4. **Pragas-Alvo Identificadas:**
     - Seleção múltipla de pragas tratadas (*Baratas, Ratos, Formigas, Escorpiões, Cupins, Moscas, etc.*).
  5. **Fotos e Verificações do Local:**
     - Checklist de conformidade ambiental (ralos, frestas, entulho, higienização);
     - Upload/Captura de fotos comprobatórias do atendimento.
  6. **Assinatura e Checkout:**
     - Nome legível do responsável que acompanhou o atendimento;
     - Assinatura digital na tela do celular;
     - Botão de Conclusão ou Justificativa de Não-Execução.
* **Checklist de Validação com o Cliente:**
  - [ ] Quais tipos de pontos/armadilhas a empresa utiliza?
  - [ ] Se o técnico estiver sem sinal de internet (subsolo/galpão), qual a tolerância e regra?
  - [ ] O técnico pode cadastrar novos pontos QR no cliente diretamente pelo celular?
  - [ ] Como lidar quando o cliente não está no local para assinar?

---

## 🏢 3. Módulo de Escritório e Gestão (Web / Desktop)

### 3.1. Painel Principal / Dashboard (`/`)
* **Objetivo:** Visão executiva diária e alertas de gargalos.
* **Indicadores Atuais:**
  - OS do Dia (Total, Pendentes, Concluídas);
  - OS em Atraso;
  - Faturamento / Recebíveis do Mês;
  - Alertas de Estoque Mínimo e Lotes a Vencer (90 dias).
* **Checklist de Validação com o Cliente:**
  - [ ] Quais métricas prioritárias a diretoria e a operação precisam acompanhar em tempo real?

---

### 3.2. Agenda e Agendamento de Serviços (`/agenda` + `AgendarModal`)
* **Objetivo:** Escalação da equipe técnica e criação de OS avulsas ou contratuais.
* **Campos do Formulário de Agendamento:**
  - **Cliente e Local:** Seleção do Cliente e Endereço específico de execução;
  - **Serviço:** Tipo de Serviço, Duração estimada (minutos), Prazo de Garantia (meses);
  - **Data e Horário:** Data do agendamento, Horário de início;
  - **Equipe:** Técnico responsável e Responsável Técnico (RT com registro CRQ/CREA);
  - **Instruções:** Observações e restrições de acesso para o técnico;
  - **Cobrança Inicial:** Valor (R$), Forma de Pagamento (*PIX, Boleto, Dinheiro, Cartão, Sem faturamento*), Quantidade de Parcelas (*1x a 6x*), Status de Confirmação (*Não confirmado, Confirmado manual, Por e-mail*).
* **Checklist de Validação com o Cliente:**
  - [ ] Como deve se comportar o sistema ao detectar conflito de horário do técnico (bloquear ou apenas avisar)?
  - [ ] O valor do serviço deve ser sugerido automaticamente com base no tipo de serviço ou metragem m²?
  - [ ] Existe agendamento de visitas de avaliação/orçamento sem custo?

---

### 3.3. Ordens de Serviço e Detalhe da OS (`/os` e `/os/:id`)
* **Objetivo:** Central de conferência, auditoria de execução e emissão de laudos.
* **Campos e Recursos da Ficha da OS:**
  - Identificação completa da OS e vínculo com Contrato (se houver);
  - Histórico de auditoria: Check-in/Checkout, distância do GPS em relação ao local;
  - Tabela comparativa de pontos QR: Pontos inspecionados vs Pontos pendentes;
  - Extrato de produtos e lotes baixados do veículo do técnico;
  - Visualização da assinatura do cliente e dados do Responsável Técnico (CRQ);
  - Botão de Emissão de Certificado / Laudo Sanitário em PDF.
* **Checklist de Validação com o Cliente:**
  - [ ] Quem no escritório revisa e aprova o laudo antes de disparar ao cliente?
  - [ ] Quais termos legais, advertências médicas e informações de primeiros socorros devem constar no Laudo?

---

### 3.4. Gestão de Clientes e Ficha 360° (`/clientes` e `/clientes/:id`)
* **Objetivo:** Cadastro completo de pessoas físicas e jurídicas, histórico de locais e serviços.
* **Abas e Campos Atuais:**
  - **Aba 1 - Cadastro:** Tipo (PF/PJ), Nome/Razão Social, Nome Fantasia, CPF/CNPJ, Inscrição Estadual, Isenção IE, Como conheceu a empresa, Status (Prospecto / Ativo), Observações gerais.
  - **Aba 2 - Endereços e Contatos:**
    - Múltiplos endereços por cliente;
    - Logradouro, Número, Complemento, Bairro, Cidade, UF, CEP;
    - Tipo de Imóvel (*Restaurante, Escola, Condomínio, Indústria, Residência, etc.*);
    - Área em m² e Rota operacional associada;
    - Posição Geográfica (Lat/Lng) para validação de Geofence;
    - Telefones múltiplos (WhatsApp, Celular, Fixo, Função do contato);
    - Contatos com cargo, e-mail e flag "Contato principal para envio de OS/Laudo".
  - **Aba 3 - Pontos QR:** Cadastro de todos os códigos de barras/QR instalados no endereço, tipo de ponto e localização interna.
  - **Aba 4 - Histórico:** Linha do tempo de todas as OS executadas no cliente.
  - **Aba 5 - Financeiro:** Extrato de todas as parcelas faturadas, pagas e em aberto.
* **Checklist de Validação com o Cliente:**
  - [ ] Há clientes com matriz pagadora e múltiplas unidades consumidoras de serviço?
  - [ ] É necessário armazenar documentos anexos (ex: Alvará Sanitário do cliente, plantas baixas com mapa de armadilhas)?

---

### 3.5. Contratos e Recorrências (`/contratos`)
* **Objetivo:** Controle de clientes contratuais com planos de visitas periódicas.
* **Campos Atuais:**
  - Número do Contrato e Cliente vinculado;
  - Gestor da Conta / Vendedor responsável;
  - Vigência: Data de Venda, Data de Início e Término;
  - Modelo de Faturamento: `Por Contrato (Mensalidade Fixa)` ou `Por Serviço Realizado`;
  - Valor Mensal (R$), Situação (*Ativo, Suspenso, Cancelado*), Status de Assinatura;
  - **Plano de Ação (Geração Recorrente de OS):**
    - Tipo de Serviço contratado;
    - Frequência (*Mensal, Bimestral, Trimestral, Semestral, Anual*);
    - Dia padrão do mês para agendamento;
    - Controle de visitas previstas vs executadas.
* **Checklist de Validação com o Cliente:**
  - [ ] Como funciona o reajuste anual de valores (IGP-M, IPCA, valor fixo)?
  - [ ] Se o cliente não realizar a visita no mês previsto, ela acumula ou é descartada?
  - [ ] As OS do mês devem ser geradas em lote automaticamente no início do mês?

---

### 3.6. Estoque, Lotes e Veículos (`/estoque`)
* **Objetivo:** Rastreabilidade rigorosa de defensivos químicos do almoxarifado até o cliente.
* **Estrutura e Telas Atuais:**
  - **Centros de Estoque:** Depósito Central e Veículos dos Técnicos (estoque móvel individualizado);
  - **Saldos:** Visão dinâmica por Produto × Lote × Centro de Estoque;
  - **Entrada por Nota Fiscal:** Cadastro do Lote, Data de Fabricação, Data de Validade, Número da NF de Compra, Quantidade e Depósito de Destino;
  - **Transferência (Abastecimento):** Saída do Depósito Central e Entrada no Veículo do Técnico;
  - **Consumo Automático:** Baixa automática do estoque do veículo ao finalizar a OS;
  - **Alertas:** Painel de estoque abaixo do mínimo e produtos a vencer em 90 dias.
* **Checklist de Validação com o Cliente:**
  - [ ] O que é feito com produtos vencidos ou sobras (registro de descarte/inutilização)?
  - [ ] É necessário registrar devolução de frascos vazios (logística reversa)?
  - [ ] Quem tem permissão para fazer ajustes manuais de inventário?

---

### 3.7. Financeiro e Contas a Receber (`/financeiro`)
* **Objetivo:** Controle de recebíveis decorrentes de serviços avulsos e mensalidades de contratos.
* **Campos e Funcionalidades Atuais:**
  - Listagem de Parcelas: Cliente, Documento, Valor (R$), Data de Vencimento, Forma de Pagamento;
  - Status da Parcela: `A VENCER`, `PAGO`, `EM ATRASO`, `CANCELADO`, `PREJUIZO`, `SEM FATURAMENTO`;
  - Origem da Parcela (vínculo direto com OS # ou Contrato #);
  - Baixa manual de pagamento com data de quitação e registro de auditoria;
  - Integração com Asaas para emissão de cobranças e conciliação automática via webhook.
* **Checklist de Validação com o Cliente:**
  - [ ] Quais formas de pagamento exigem compensação automática (PIX dinâmico, Boleto)?
  - [ ] Quem pode conceder abatimentos, descontos ou cancelamento de encargos?

---

### 3.8. Equipe, Responsáveis Técnicos e Comissões (`/equipe`)
* **Objetivo:** Gestão de usuários, credenciais de acesso e controle técnico sanitário.
* **Campos Atuais:**
  - Nome, E-mail, Papel de Acesso (`ADMIN`, `OPERADOR`, `RT`, `TECNICO`), Cargo;
  - CPF, Telefone de contato;
  - Registro Profissional (CRQ / CREA / CRBio) do Responsável Técnico;
  - Percentual de Comissão de Venda ou Execução (%);
  - Histórico de acessos e bloqueio de segurança.
* **Checklist de Validação com o Cliente:**
  - [ ] O cálculo de comissão incide sobre a OS executada ou sobre o valor efetivamente recebido no financeiro?
  - [ ] O Responsável Técnico precisa assinar digitalmente todas as ordens ou somente as de pragas específicas?

---

## 🔍 4. Módulos Adicionais para Validação de Demanda

Verifique se a operação do cliente demanda algum destes itens complementares:

1. **Módulo de Orçamentos / Propostas Comerciais:**
   - Emissão de propostas em PDF com tabela de preços, validade e conversão em contrato com 1 clique.
2. **Relatório de Faturamento para Contabilidade:**
   - Exportação mensal de serviços prestados para escrituração contábil e emissão de NFS-e agrupada.
3. **Portal / Área do Cliente:**
   - Acesso web exclusivo para clientes empresariais consultarem laudos vigentes, certificados e histórico de armadilhas.
4. **Acerto de Contas do Técnico (Caixa de Campo):**
   - Fechamento diário ou semanal de pagamentos recebidos em dinheiro/maquininha em campo.

---

## 📝 5. Tabela Resumo para Preenchimento Durante a Reunião

| Módulo / Tela | Status (OK / Ajustar / Criar) | Regra / Campo a Modificar | Prioridade |
|---|---|---|---|
| **Painel do Técnico (`/campo`)** | | | |
| **Execução de OS (`/campo/os/:id`)** | | | |
| **Pontos QR & Armadilhas** | | | |
| **Produtos & Rastreabilidade** | | | |
| **Agenda & Agendamento** | | | |
| **Ficha da OS & Laudo PDF** | | | |
| **Clientes & Endereços** | | | |
| **Contratos & Recorrência** | | | |
| **Estoque & Veículos** | | | |
| **Financeiro & Cobrança** | | | |
| **Equipe, RT & Comissões** | | | |
| **Orçamentos / Propostas** | | | |
