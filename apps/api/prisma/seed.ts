/**
 * Seed de desenvolvimento e homologação.
 * Recria do zero o tenant "ratinset" com dados de exemplo.
 * Recusa rodar em produção — apagaria dados reais.
 */
import { PrismaClient, type Papel } from '@prisma/client';
import argon2 from 'argon2';
import { apagarTenant } from '../src/lib/apagar-tenant.js';

const prisma = new PrismaClient();

if (process.env.NODE_ENV === 'production' && process.env.SEED_FORCAR !== 'sim') {
  console.error('[seed] Recusado em produção. (SEED_FORCAR=sim para forçar, sabendo que apaga o tenant.)');
  process.exit(1);
}

const SENHA = process.env.SEED_SENHA_PADRAO ?? 'Ratinset@2026';
const hoje = new Date();
const dia = (n: number, h = 9, m = 0) => {
  const d = new Date(hoje); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d;
};

async function main() {
  console.log('[seed] limpando tenant ratinset…');
  const existente = await prisma.tenant.findUnique({ where: { slug: 'ratinset' } });
  if (existente) await apagarTenant(prisma, existente.id);

  const senhaHash = await argon2.hash(SENHA, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

  const t = await prisma.tenant.create({
    data: { nome: 'Ratinset Desinsetizadora', slug: 'ratinset', cnpj: '00000000000191' },
  });
  const T = t.id;

  // ── Equipe (nomes do levantamento do Benu) ──
  const pessoas: { nome: string; email: string; papel: Papel; cargo: string; crq?: string; comissao?: number }[] = [
    { nome: 'DIVALDO CRUZ ROCHA JUNIOR', email: 'divaldo@ratinset.com.br', papel: 'ADMIN', cargo: 'Sócio-administrador' },
    { nome: 'JANDOUGLAS AMÉRICO LIMA', email: 'jandouglas@ratinset.com.br', papel: 'OPERADOR', cargo: 'Comercial / Agenda', comissao: 3 },
    { nome: 'Álvaro Jader de Andrade Dantas', email: 'alvaro@ratinset.com.br', papel: 'RT', cargo: 'Responsável Técnico', crq: 'CRQ 15.201.443' },
    { nome: 'Damião Rosenildo da Silva', email: 'damiao@ratinset.com.br', papel: 'TECNICO', cargo: 'Técnico aplicador', comissao: 5 },
    { nome: 'Gildivan da Silva Ferreira', email: 'gildivan@ratinset.com.br', papel: 'TECNICO', cargo: 'Técnico aplicador', comissao: 5 },
    { nome: 'Gilson da Silva Ferreira', email: 'gilson@ratinset.com.br', papel: 'TECNICO', cargo: 'Técnico aplicador', comissao: 5 },
    { nome: 'Márcio Gomes da Silva', email: 'marcio@ratinset.com.br', papel: 'TECNICO', cargo: 'Técnico aplicador', comissao: 5 },
    { nome: 'Telles dos Santos', email: 'telles@ratinset.com.br', papel: 'TECNICO', cargo: 'Técnico aplicador', comissao: 5 },
  ];
  const U: Record<string, string> = {};
  for (const p of pessoas) {
    const u = await prisma.usuario.create({
      data: {
        tenantId: T, nome: p.nome, email: p.email, senhaHash, papel: p.papel, cargo: p.cargo,
        registroCRQ: p.crq, comissaoPct: p.comissao ?? 0, admissao: dia(-900),
      },
    });
    U[p.email.split('@')[0]!] = u.id;
  }
  await prisma.tenant.update({ where: { id: T }, data: { responsavelTecnicoId: U.alvaro } });
  const tecnicos = ['damiao', 'gildivan', 'gilson', 'marcio', 'telles'];

  // ── Rotas ──
  const rotas = {
    norte: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Litoral Norte', bairros: 'Manaíra, Tambaú, Cabo Branco, Bessa' } }),
    centro: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Centro', bairros: 'Centro, Jaguaribe, Miramar' } }),
    empresarial: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Empresarial', bairros: 'Cristo, Distrito Industrial, BR-230' } }),
  };

  // ── Tipos de serviço (exigeQR = pontos fixos instalados no cliente) ──
  const ts = (nome: string, ramo: string, duracaoMin: number, garantiaMes: number, exigeQR = false) =>
    prisma.tipoServico.create({ data: { tenantId: T, nome, ramo, duracaoMin, garantiaMes, exigeQR } });
  const S = {
    dedetizacao: await ts('Dedetização geral', 'Controle de pragas', 90, 6),
    desratizacao: await ts('Desratização', 'Controle de pragas', 120, 3, true),
    descupinizacao: await ts('Descupinização', 'Controle de pragas', 240, 60),
    baratas: await ts('Controle de baratas', 'Controle de pragas', 60, 6),
    caixaAgua: await ts("Limpeza de caixa d'água", 'Higienização', 90, 6),
    sanitizacao: await ts('Sanitização', 'Higienização', 60, 3),
    mip: await ts('Manejo Integrado (MIP)', 'Monitoramento', 75, 1, true),
  };

  for (const nome of ['Baratas', 'Ratos e camundongos', 'Cupins de solo', 'Cupins de madeira seca', 'Formigas', 'Moscas', 'Mosquitos (Aedes)', 'Escorpiões', 'Aranhas', 'Traças', 'Pombos']) {
    await prisma.praga.create({ data: { tenantId: T, nome } });
  }

  // ── Clientes (coordenadas reais dos bairros de João Pessoa) ──
  let seqCli = 0;
  const cliente = async (d: {
    tipo: 'PF' | 'PJ'; doc: string; nome: string; razao?: string; como: string; prospecto?: boolean; obs?: string;
    end: { log: string; num: string; bairro: string; cep: string; tipo: string; rota: string; area: number; lat: number; lng: number };
    tel: string; contato: string; cargo: string; email: string;
  }) =>
    prisma.cliente.create({
      data: {
        tenantId: T, numero: `C-${String(++seqCli).padStart(4, '0')}`, tipo: d.tipo, documento: d.doc, nome: d.nome,
        razaoSocial: d.razao, comoEncontrou: d.como, prospecto: d.prospecto ?? false, observacoes: d.obs, isentoIE: d.tipo === 'PF',
        enderecos: {
          create: {
            logradouro: d.end.log, numero: d.end.num, bairro: d.end.bairro, cidade: 'João Pessoa', uf: 'PB', cep: d.end.cep,
            tipo: d.end.tipo, rotaId: d.end.rota, areaM2: d.end.area, lat: d.end.lat, lng: d.end.lng, principal: true,
          },
        },
        telefones: { create: { numero: d.tel, digitos: d.tel.replace(/\D/g, ''), tipo: 'WhatsApp', funcao: 'Contato principal' } },
        contatos: { create: { nome: d.contato, cargo: d.cargo, telefone: d.tel, email: d.email, paraOS: true } },
      },
      include: { enderecos: true },
    });

  const C = {
    mare: await cliente({ tipo: 'PJ', doc: '11222333000181', nome: 'Restaurante Maré Alta', razao: 'MARÉ ALTA GASTRONOMIA LTDA', como: 'Indicação de cliente', obs: 'Cozinha industrial. Só atende após 15h.',
      end: { log: 'Av. Cabo Branco', num: '1420', bairro: 'Cabo Branco', cep: '58045010', tipo: 'Restaurante', rota: rotas.norte.id, area: 220, lat: -7.1340, lng: -34.8260 },
      tel: '(83) 98812-4455', contato: 'Ricardo Maia', cargo: 'Gerente', email: 'contato@marealta.com.br' }),
    vilaSol: await cliente({ tipo: 'PJ', doc: '22333444000172', nome: 'Condomínio Vila do Sol', razao: 'CONDOMÍNIO RESIDENCIAL VILA DO SOL', como: 'Parceria (imobiliária)',
      end: { log: 'Rua Empresário Clóvis Rolim', num: '90', bairro: 'Manaíra', cep: '58038410', tipo: 'Condomínio', rota: rotas.norte.id, area: 1800, lat: -7.0960, lng: -34.8340 },
      tel: '(83) 99741-0032', contato: 'Marcos Tavares', cargo: 'Síndico', email: 'sindico@viladosol.com' }),
    ana: await cliente({ tipo: 'PF', doc: '52998224725', nome: 'Ana Beatriz Correia', como: 'Google', obs: 'Forro de madeira — histórico de cupim.',
      end: { log: 'Rua Silvino Lopes', num: '233', bairro: 'Tambaú', cep: '58039190', tipo: 'Casa', rota: rotas.norte.id, area: 180, lat: -7.1150, lng: -34.8250 },
      tel: '(83) 98123-7788', contato: 'Ana Beatriz Correia', cargo: 'Proprietária', email: 'anabia@gmail.com' }),
    colegio: await cliente({ tipo: 'PJ', doc: '33444555000163', nome: 'Colégio Novo Rumo', razao: 'SOCIEDADE EDUCACIONAL NOVO RUMO LTDA', como: 'Indicação de cliente', obs: 'Só em férias escolares ou sábado.',
      end: { log: 'Av. Epitácio Pessoa', num: '3100', bairro: 'Miramar', cep: '58032000', tipo: 'ESCOLA', rota: rotas.centro.id, area: 2400, lat: -7.1250, lng: -34.8420 },
      tel: '(83) 3244-8800', contato: 'Cláudia Bezerra', cargo: 'Diretora administrativa', email: 'adm@novorumo.edu.br' }),
    redeNorte: await cliente({ tipo: 'PJ', doc: '44555666000154', nome: 'Supermercado Rede Norte', razao: 'REDE NORTE COMÉRCIO DE ALIMENTOS S/A', como: 'Cliente antigo', obs: 'Exige laudo mensal para a vigilância sanitária.',
      end: { log: 'BR-230', num: 'km 22', bairro: 'Cristo', cep: '58071000', tipo: 'Supermercado', rota: rotas.empresarial.id, area: 3200, lat: -7.1500, lng: -34.8750 },
      tel: '(83) 3255-4000', contato: 'Fábio Lins', cargo: 'Gerente de compras', email: 'compras@redenorte.com' }),
    padaria: await cliente({ tipo: 'PJ', doc: '55666777000145', nome: 'Padaria Pão do Bessa', razao: 'PANIFICADORA BESSA LTDA ME', como: 'Fachada / placa',
      end: { log: 'Rua Jean Charles', num: '55', bairro: 'Bessa', cep: '58035070', tipo: 'Padaria', rota: rotas.norte.id, area: 140, lat: -7.0780, lng: -34.8330 },
      tel: '(83) 99600-1122', contato: 'Josivan Pereira', cargo: 'Proprietário', email: 'paodobessa@hotmail.com' }),
    pousada: await cliente({ tipo: 'PJ', doc: '66777888000136', nome: 'Pousada Sol Nascente', razao: 'SOL NASCENTE HOTELARIA LTDA', como: 'Google', prospecto: true, obs: 'PROSPECTO — orçamento enviado.',
      end: { log: 'Av. João Maurício', num: '780', bairro: 'Manaíra', cep: '58038000', tipo: 'HOTEL/POUSADA', rota: rotas.norte.id, area: 850, lat: -7.0985, lng: -34.8300 },
      tel: '(83) 99155-2200', contato: 'Paulo Nóbrega', cargo: 'Proprietário', email: 'reservas@solnascente.com' }),
  };

  // ── Pontos com QR no supermercado e no condomínio ──
  let seqQR = 0;
  const ponto = async (c: { id: string; enderecos: { id: string }[] }, codigo: string, tipo: string, local: string) =>
    prisma.pontoQR.create({
      data: { tenantId: T, clienteId: c.id, enderecoId: c.enderecos[0]!.id, codigoQR: `RAT-PT-${String(++seqQR).padStart(5, '0')}`, codigo, tipo, local, instaladoEm: dia(-400) },
    });
  await ponto(C.redeNorte, 'PPI-01', 'PPI (porta-isca externo)', 'Doca de recebimento');
  await ponto(C.redeNorte, 'PPI-02', 'PPI (porta-isca externo)', 'Lateral do depósito');
  await ponto(C.redeNorte, 'EM-01', 'Estação de monitoramento', 'Depósito seco');
  await ponto(C.redeNorte, 'AL-01', 'Armadilha luminosa', 'Área de manipulação');
  await ponto(C.vilaSol, 'PPI-01', 'PPI (porta-isca externo)', 'Lixeira do condomínio');
  await ponto(C.vilaSol, 'PPI-02', 'PPI (porta-isca externo)', 'Subsolo — garagem');

  // ── Contratos com Plano de Ação ──
  const ctRede = await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2024-001', clienteId: C.redeNorte.id, gestorId: U.jandouglas, dataVenda: dia(-600), inicio: dia(-590), fim: dia(500),
      renovacao: 'Automática (12m)', situacao: 'Ativo', assinado: true,
      plano: { create: [
        { tipoServicoId: S.mip.id, frequencia: 'Mensal', diaDoMes: 5, enderecos: 'Loja principal', previstas: 36, executadas: 19 },
        { tipoServicoId: S.desratizacao.id, frequencia: 'Bimestral', diaDoMes: 12, enderecos: 'Loja principal', previstas: 18, executadas: 9 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-002', clienteId: C.vilaSol.id, gestorId: U.jandouglas, dataVenda: dia(-200), inicio: dia(-190), fim: dia(175),
      renovacao: 'Em negociação', situacao: 'Ativo', assinado: true, docPendente: true,
      plano: { create: [{ tipoServicoId: S.desratizacao.id, frequencia: 'Trimestral', diaDoMes: 8, enderecos: 'Áreas comuns', previstas: 4, executadas: 2 }] },
    },
  });

  // ── Ordens de serviço ──
  let numero = 12690;
  const os = async (d: {
    cliente: { id: string; enderecos: { id: string; rotaId: string | null }[] }; tipo: { id: string; duracaoMin: number; garantiaMes: number };
    tecnico: string; quando: Date; status?: 'AGENDADO' | 'EM_ANDAMENTO' | 'CONCLUIDO'; contratoId?: string; confirmacao?: 'NAO_CONFIRMADO' | 'CONFIRMADO_MANUAL' | 'CONFIRMADO_EMAIL';
  }) => {
    const concluida = d.status === 'CONCLUIDO';
    return prisma.ordemServico.create({
      data: {
        tenantId: T, numero: ++numero, clienteId: d.cliente.id, enderecoId: d.cliente.enderecos[0]!.id, rotaId: d.cliente.enderecos[0]!.rotaId,
        tipoServicoId: d.tipo.id, tecnicoId: U[d.tecnico]!, responsavelTecnicoId: U.alvaro, contratoId: d.contratoId,
        dataAgendada: d.quando, duracaoMin: d.tipo.duracaoMin, garantiaMeses: d.tipo.garantiaMes,
        status: d.status ?? 'AGENDADO', execucao: concluida ? 'EXECUTADO' : 'PENDENTE',
        confirmacao: d.confirmacao ?? (concluida ? 'CONFIRMADO_MANUAL' : 'NAO_CONFIRMADO'),
        checkinEm: d.status && d.status !== 'AGENDADO' ? new Date(d.quando.getTime() + 3 * 60000) : null,
        checkoutEm: concluida ? new Date(d.quando.getTime() + d.tipo.duracaoMin * 60000) : null,
        assinaturaNome: concluida ? 'Responsável no local' : null, assinaturaEm: concluida ? d.quando : null,
        npsNota: concluida ? 9 : null,
      },
    });
  };

  // Histórico
  await os({ cliente: C.mare, tipo: S.baratas, tecnico: 'damiao', quando: dia(-92, 15), status: 'CONCLUIDO' });
  await os({ cliente: C.mare, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(-30, 15), status: 'CONCLUIDO' });
  await os({ cliente: C.ana, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(-20, 9), status: 'CONCLUIDO' });
  await os({ cliente: C.padaria, tipo: S.sanitizacao, tecnico: 'telles', quando: dia(-3, 15, 30), status: 'CONCLUIDO' });

  // Hoje
  await os({ cliente: C.colegio, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(0, 8), status: 'CONCLUIDO' });
  await os({ cliente: C.mare, tipo: S.baratas, tecnico: 'damiao', quando: dia(0, 15, 30), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C.redeNorte, tipo: S.desratizacao, tecnico: 'gilson', quando: dia(0, 11), contratoId: ctRede.id, confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C.ana, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(0, 13, 30) });
  await os({ cliente: C.pousada, tipo: S.dedetizacao, tecnico: 'telles', quando: dia(0, 14) });
  await os({ cliente: C.vilaSol, tipo: S.desratizacao, tecnico: 'gildivan', quando: dia(0, 16), confirmacao: 'CONFIRMADO_EMAIL' });

  // Próximos dias
  await os({ cliente: C.redeNorte, tipo: S.mip, tecnico: 'marcio', quando: dia(1, 8), contratoId: ctRede.id, confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C.padaria, tipo: S.sanitizacao, tecnico: 'telles', quando: dia(1, 10, 30) });
  await os({ cliente: C.ana, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(2, 9) });
  await os({ cliente: C.colegio, tipo: S.caixaAgua, tecnico: 'telles', quando: dia(3, 8, 30) });

  // ══════════════════════════════════════════════════════════════════
  //  VOLUME PARA DEMONSTRAÇÃO
  //
  //  Daqui para baixo tudo é aditivo. Os testes assumem coisas do bloco
  //  acima e nada aqui mexe nelas: o Rede Norte continua com 4 pontos e
  //  uma única OS agendada (a do Gilson), o Vila do Sol com 2 pontos, e
  //  o CT-2024-001 com 9 desratizações executadas.
  //
  //  O histórico ocupa a faixa de numeração ANTERIOR ao bloco acima,
  //  senão uma OS de seis meses atrás receberia número maior que a de
  //  hoje e a lista ficaria sem sentido ordenada por número.
  // ══════════════════════════════════════════════════════════════════

  const pragaId = new Map(
    (await prisma.praga.findMany({ where: { tenantId: T } })).map((p) => [p.nome, p.id]),
  );

  // ── Mais clientes ─────────────────────────────────────────────────
  const C2 = {
    petvida: await cliente({ tipo: 'PJ', doc: '77888999000127', nome: 'Hospital Veterinário PetVida', razao: 'PETVIDA SERVIÇOS VETERINÁRIOS LTDA', como: 'Indicação de cliente', obs: 'Animais no local. Avisar 24h antes e usar produto de baixa toxicidade.',
      end: { log: 'Av. Rui Barbosa', num: '512', bairro: 'Torre', cep: '58040440', tipo: 'Clínica veterinária', rota: rotas.centro.id, area: 320, lat: -7.1205, lng: -34.8565 },
      tel: '(83) 3221-7744', contato: 'Dra. Helena Marques', cargo: 'Diretora clínica', email: 'contato@petvida.vet.br' }),
    boiforte: await cliente({ tipo: 'PJ', doc: '88999000000118', nome: 'Açougue Boi Forte', razao: 'BOI FORTE COMÉRCIO DE CARNES LTDA', como: 'Fachada / placa', obs: 'Câmara fria. Exige laudo para a vigilância.',
      end: { log: 'Rua Duque de Caxias', num: '208', bairro: 'Centro', cep: '58010820', tipo: 'Açougue', rota: rotas.centro.id, area: 190, lat: -7.1180, lng: -34.8810 },
      tel: '(83) 98455-9001', contato: 'Edilson Braga', cargo: 'Proprietário', email: 'boiforte@gmail.com' }),
    tambia: await cliente({ tipo: 'PJ', doc: '99000111000109', nome: 'Praça de Alimentação Tambiá', razao: 'ADMINISTRADORA TAMBIÁ CENTER S/A', como: 'Licitação / cotação', obs: 'Doze lojas. Atendimento sempre depois das 22h.',
      end: { log: 'Av. Camilo de Holanda', num: '1500', bairro: 'Tambiá', cep: '58020720', tipo: 'Shopping', rota: rotas.centro.id, area: 4100, lat: -7.1215, lng: -34.8745 },
      tel: '(83) 3208-5500', contato: 'Rogério Cavalcanti', cargo: 'Gerente de operações', email: 'operacoes@tambiacenter.com.br' }),
    dompedro: await cliente({ tipo: 'PJ', doc: '10111222000199', nome: 'Escola Municipal Dom Pedro II', razao: 'PREFEITURA MUNICIPAL DE JOÃO PESSOA', como: 'Licitação / cotação', obs: 'Contrato público. Nota de empenho antes da execução.',
      end: { log: 'Rua das Trincheiras', num: '340', bairro: 'Jaguaribe', cep: '58015130', tipo: 'ESCOLA', rota: rotas.centro.id, area: 1600, lat: -7.1290, lng: -34.8790 },
      tel: '(83) 3218-9000', contato: 'Sandra Figueiredo', cargo: 'Gestora escolar', email: 'dompedro@educa.jp.gov.br' }),
    tapioca: await cliente({ tipo: 'PJ', doc: '12222333000188', nome: 'Tapioca da Vovó', razao: 'VOVÓ ALIMENTOS ME', como: 'Instagram', obs: 'Ponto pequeno, atende em 40 minutos.',
      end: { log: 'Av. Nego', num: '77', bairro: 'Tambaú', cep: '58039100', tipo: 'Lanchonete', rota: rotas.norte.id, area: 60, lat: -7.1105, lng: -34.8295 },
      tel: '(83) 99812-3344', contato: 'Lúcia Vieira', cargo: 'Proprietária', email: 'tapiocadavovo@gmail.com' }),
    jose: await cliente({ tipo: 'PF', doc: '39053344705', nome: 'José Carlos Varela', como: 'Indicação de cliente',
      end: { log: 'Rua Coração de Jesus', num: '119', bairro: 'Bessa', cep: '58035200', tipo: 'Casa', rota: rotas.norte.id, area: 210, lat: -7.0805, lng: -34.8370 },
      tel: '(83) 99333-1870', contato: 'José Carlos Varela', cargo: 'Proprietário', email: 'jcvarela@uol.com.br' }),
    distribuidora: await cliente({ tipo: 'PJ', doc: '13333444000177', nome: 'Distribuidora Alvorada', razao: 'ALVORADA DISTRIBUIÇÃO DE BEBIDAS LTDA', como: 'Google', obs: 'Galpão de 2.800 m². Parte do estoque fica em subsolo sem sinal de celular.',
      end: { log: 'Rodovia BR-101', num: 'km 8', bairro: 'Distrito Industrial', cep: '58082000', tipo: 'Depósito/Galpão', rota: rotas.empresarial.id, area: 2800, lat: -7.1620, lng: -34.8930 },
      tel: '(83) 3232-1100', contato: 'Wagner Dantas', cargo: 'Supervisor de logística', email: 'logistica@alvoradadist.com.br' }),
    marialima: await cliente({ tipo: 'PF', doc: '28625587887', nome: 'Maria Aparecida Lima', como: 'Google', prospecto: true, obs: 'PROSPECTO — pediu orçamento de descupinização, aguardando retorno.',
      end: { log: 'Rua Professor José Coelho', num: '45', bairro: 'Jaguaribe', cep: '58015210', tipo: 'Casa', rota: rotas.centro.id, area: 150, lat: -7.1305, lng: -34.8760 },
      tel: '(83) 98700-4512', contato: 'Maria Aparecida Lima', cargo: 'Proprietária', email: 'cidalima@gmail.com' }),
  };

  // ── Pontos com QR nos clientes novos ──────────────────────────────
  // Os seis primeiros códigos (RAT-PT-00001 a 00006) são os do bloco
  // acima e os testes dependem deles; estes entram a partir de 00007.
  await ponto(C2.tambia, 'PPI-01', 'PPI (porta-isca externo)', 'Doca de carga — lado norte');
  await ponto(C2.tambia, 'PPI-02', 'PPI (porta-isca externo)', 'Doca de carga — lado sul');
  await ponto(C2.tambia, 'PPI-03', 'PPI (porta-isca externo)', 'Compactador de lixo');
  await ponto(C2.tambia, 'EM-01', 'Estação de monitoramento', 'Corredor de serviço');
  await ponto(C2.tambia, 'AL-01', 'Armadilha luminosa', 'Praça de alimentação — centro');
  await ponto(C2.tambia, 'AL-02', 'Armadilha luminosa', 'Cozinha compartilhada');
  await ponto(C2.distribuidora, 'PPI-01', 'PPI (porta-isca externo)', 'Portaria');
  await ponto(C2.distribuidora, 'PPI-02', 'PPI (porta-isca externo)', 'Fundo do galpão');
  await ponto(C2.distribuidora, 'PPI-03', 'PPI (porta-isca externo)', 'Subsolo — doca 3');
  await ponto(C2.distribuidora, 'EM-01', 'Estação de monitoramento', 'Estoque de bebidas');
  await ponto(C2.boiforte, 'PPI-01', 'PPI (porta-isca externo)', 'Área externa dos fundos');
  await ponto(C2.boiforte, 'AL-01', 'Armadilha luminosa', 'Sala de corte');

  // ── Assinatura do cliente ─────────────────────────────────────────
  // O traço desenhado no celular, em PNG — o mesmo formato que
  // POST /os/:id/assinatura aceita. Em SVG a tela mostraria, mas o dado
  // ficaria diferente de tudo que a API é capaz de gravar.
  const RUBRICAS = [
    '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',
  ];
  const assinatura = (i: number) => `data:image/png;base64,${RUBRICAS[i % RUBRICAS.length]}`;

  // ── Conclusão completa de uma OS ──────────────────────────────────
  // Sem isto, a OS concluída fica vazia por dentro: nenhum ponto lido e
  // nenhuma assinatura numa ordem fechada, que é justamente a tela que
  // prova o serviço.
  const CONDICOES = ['Intacta', 'Consumo parcial', 'Consumo total', 'Intacta', 'Violada', 'Intacta'] as const;
  const ACOES = ['Nenhuma', 'Reposição de isca', 'Reposição de isca', 'Limpeza', 'Substituição', 'Nenhuma'] as const;

  let seqConcl = 0;
  const concluir = async (
    o: { id: string; enderecoId: string; dataAgendada: Date; duracaoMin: number },
    d: { pragas: string[]; pessoa: string; nps?: number; verificacoes?: string },
  ) => {
    const i = seqConcl++;
    const fim = new Date(o.dataAgendada.getTime() + o.duracaoMin * 60_000);
    const end = await prisma.endereco.findUniqueOrThrow({ where: { id: o.enderecoId } });

    // Coordenada da leitura: perto do endereço, variando alguns metros como
    // variaria no celular de verdade.
    const perto = (n: number) => ({
      lat: (end.lat ?? 0) + (n % 5) * 0.00018 - 0.00036,
      lng: (end.lng ?? 0) + (n % 3) * 0.00021 - 0.00021,
      dist: 25 + ((n * 37) % 120),
    });

    // Todos os pontos ativos do endereço, lidos. Um deles digitado, para a
    // ficha mostrar a diferença entre escaneado e digitado.
    const pontos = await prisma.pontoQR.findMany({
      where: { enderecoId: o.enderecoId, ativo: true, deletedAt: null },
      orderBy: { codigo: 'asc' },
    });
    for (const [n, pt] of pontos.entries()) {
      const g = perto(i + n);
      const digitado = n === 1 && i % 3 === 0;
      await prisma.oSLeitura.create({
        data: {
          ordemId: o.id, pontoId: pt.id,
          lidoEm: new Date(o.dataAgendada.getTime() + (8 + n * 6) * 60_000),
          lat: g.lat, lng: g.lng, distanciaM: g.dist, manual: digitado,
          condicao: CONDICOES[(i + n) % CONDICOES.length]!,
          acao: ACOES[(i + n) % ACOES.length]!,
          observacao: digitado ? 'Etiqueta ilegível, código digitado no app.' : null,
        },
      });
    }

    for (const nome of d.pragas) {
      const id = pragaId.get(nome);
      if (id) await prisma.oSPraga.create({ data: { ordemId: o.id, pragaId: id } });
    }

    await prisma.ordemServico.update({
      where: { id: o.id },
      data: {
        assinaturaNome: d.pessoa, assinaturaImagem: assinatura(i), assinaturaEm: fim,
        npsNota: d.nps ?? 9, verificacoes: d.verificacoes ?? null,
      },
    });
  };

  const LAUDO_SUPER =
    'Pontos de monitoramento conferidos e repostos. Recomendações ao cliente: vedar a fresta sob a porta da doca, ' +
    'retirar o entulho acumulado na lateral do depósito e manter as lixeiras tampadas. Reinspeção prevista em 30 dias.';
  const LAUDO_COZINHA =
    'Aplicação em frestas, ralos e rodapés. Recomendações: higienizar o ralo da área de preparo diariamente, ' +
    'corrigir o sifão solto sob a pia e não deixar resíduo orgânico no local após o fechamento.';

  // ── Histórico ─────────────────────────────────────────────────────
  numero = 12600; // faixa anterior à do bloco acima

  const hist: { c: typeof C.mare; t: typeof S.mip; k: string; d: number; h: number; pragas: string[]; pessoa: string; nps?: number; laudo?: string; ct?: string }[] = [
    // Supermercado Rede Norte — MIP mensal do contrato, a prova de recorrência
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -175, h: 7, pragas: ['Ratos e camundongos', 'Baratas'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -145, h: 7, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.desratizacao, k: 'gilson', d: -130, h: 8, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -115, h: 7, pragas: ['Ratos e camundongos', 'Moscas'], pessoa: 'Fábio Lins', nps: 10, laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'marcio', d: -85, h: 7, pragas: ['Ratos e camundongos'], pessoa: 'Juliana Alves', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.desratizacao, k: 'gilson', d: -70, h: 8, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -55, h: 7, pragas: ['Ratos e camundongos', 'Baratas'], pessoa: 'Fábio Lins', nps: 10, laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'marcio', d: -25, h: 7, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },

    // Praça de Alimentação Tambiá — seis pontos, o maior local
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -150, h: 22, pragas: ['Baratas', 'Ratos e camundongos', 'Moscas'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -120, h: 22, pragas: ['Baratas', 'Moscas'], pessoa: 'Rogério Cavalcanti', nps: 10, laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.baratas, k: 'damiao', d: -95, h: 22, pragas: ['Baratas'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_COZINHA },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -60, h: 22, pragas: ['Baratas', 'Ratos e camundongos'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -30, h: 22, pragas: ['Baratas'], pessoa: 'Rogério Cavalcanti', nps: 8, laudo: LAUDO_SUPER },

    // Distribuidora Alvorada — galpão com subsolo
    { c: C2.distribuidora, t: S.desratizacao, k: 'gildivan', d: -140, h: 8, pragas: ['Ratos e camundongos'], pessoa: 'Wagner Dantas', laudo: LAUDO_SUPER },
    { c: C2.distribuidora, t: S.desratizacao, k: 'gildivan', d: -80, h: 8, pragas: ['Ratos e camundongos'], pessoa: 'Wagner Dantas', nps: 9, laudo: LAUDO_SUPER },
    { c: C2.distribuidora, t: S.mip, k: 'gildivan', d: -35, h: 8, pragas: ['Ratos e camundongos', 'Aranhas'], pessoa: 'Wagner Dantas', laudo: LAUDO_SUPER },

    // Açougue Boi Forte
    { c: C2.boiforte, t: S.dedetizacao, k: 'damiao', d: -110, h: 18, pragas: ['Moscas', 'Baratas'], pessoa: 'Edilson Braga', laudo: LAUDO_COZINHA },
    { c: C2.boiforte, t: S.desratizacao, k: 'damiao', d: -50, h: 18, pragas: ['Ratos e camundongos'], pessoa: 'Edilson Braga', nps: 10, laudo: LAUDO_SUPER },

    // Condomínio Vila do Sol — contrato trimestral
    { c: C.vilaSol, t: S.desratizacao, k: 'gildivan', d: -160, h: 9, pragas: ['Ratos e camundongos'], pessoa: 'Marcos Tavares', laudo: LAUDO_SUPER },
    { c: C.vilaSol, t: S.desratizacao, k: 'gildivan', d: -75, h: 9, pragas: ['Ratos e camundongos'], pessoa: 'Marcos Tavares', nps: 8, laudo: LAUDO_SUPER },

    // Restaurante Maré Alta
    { c: C.mare, t: S.baratas, k: 'damiao', d: -155, h: 15, pragas: ['Baratas'], pessoa: 'Ricardo Maia', laudo: LAUDO_COZINHA },
    { c: C.mare, t: S.baratas, k: 'damiao', d: -122, h: 15, pragas: ['Baratas', 'Formigas'], pessoa: 'Ricardo Maia', laudo: LAUDO_COZINHA },
    { c: C.mare, t: S.dedetizacao, k: 'damiao', d: -61, h: 15, pragas: ['Baratas', 'Moscas'], pessoa: 'Ricardo Maia', nps: 10, laudo: LAUDO_COZINHA },

    // Padaria Pão do Bessa
    { c: C.padaria, t: S.sanitizacao, k: 'telles', d: -135, h: 16, pragas: ['Moscas'], pessoa: 'Josivan Pereira', laudo: LAUDO_COZINHA },
    { c: C.padaria, t: S.baratas, k: 'telles', d: -66, h: 16, pragas: ['Baratas', 'Formigas'], pessoa: 'Josivan Pereira', nps: 9, laudo: LAUDO_COZINHA },

    // Colégio Novo Rumo e Escola Dom Pedro — só em férias ou fim de semana
    { c: C.colegio, t: S.dedetizacao, k: 'telles', d: -170, h: 8, pragas: ['Baratas', 'Escorpiões'], pessoa: 'Cláudia Bezerra', laudo: LAUDO_COZINHA },
    { c: C.colegio, t: S.caixaAgua, k: 'telles', d: -100, h: 8, pragas: [], pessoa: 'Cláudia Bezerra', nps: 10 },
    { c: C2.dompedro, t: S.dedetizacao, k: 'telles', d: -90, h: 8, pragas: ['Baratas', 'Escorpiões', 'Formigas'], pessoa: 'Sandra Figueiredo', laudo: LAUDO_COZINHA },
    { c: C2.dompedro, t: S.desratizacao, k: 'gildivan', d: -40, h: 8, pragas: ['Ratos e camundongos'], pessoa: 'Sandra Figueiredo' },

    // Clientes menores
    { c: C2.petvida, t: S.dedetizacao, k: 'marcio', d: -105, h: 19, pragas: ['Formigas', 'Baratas'], pessoa: 'Dra. Helena Marques', laudo: LAUDO_COZINHA },
    { c: C2.petvida, t: S.sanitizacao, k: 'marcio', d: -45, h: 19, pragas: [], pessoa: 'Dra. Helena Marques', nps: 10 },
    { c: C2.tapioca, t: S.baratas, k: 'telles', d: -72, h: 17, pragas: ['Baratas'], pessoa: 'Lúcia Vieira', laudo: LAUDO_COZINHA },
    { c: C2.jose, t: S.descupinizacao, k: 'gilson', d: -128, h: 9, pragas: ['Cupins de solo', 'Cupins de madeira seca'], pessoa: 'José Carlos Varela', nps: 10 },
    { c: C2.jose, t: S.dedetizacao, k: 'damiao', d: -42, h: 14, pragas: ['Escorpiões', 'Aranhas'], pessoa: 'José Carlos Varela', nps: 7 },
    { c: C.ana, t: S.baratas, k: 'gilson', d: -58, h: 10, pragas: ['Baratas'], pessoa: 'Ana Beatriz Correia', nps: 9 },
  ];

  for (const h of hist) {
    const o = await os({
      cliente: h.c, tipo: h.t, tecnico: h.k, quando: dia(h.d, h.h), status: 'CONCLUIDO',
      contratoId: h.ct,
    });
    await concluir(o, { pragas: h.pragas, pessoa: h.pessoa, nps: h.nps, verificacoes: h.laudo });
  }

  // As OS concluídas do bloco acima nasceram sem produto, sem leitura e sem
  // assinatura. Uma delas é a "concluída hoje" que aparece no painel, e abrir
  // uma ordem fechada e vazia é o pior detalhe possível numa demonstração.
  const pragasPorServico: Record<string, string[]> = {
    'Desratização': ['Ratos e camundongos'],
    'Manejo Integrado (MIP)': ['Ratos e camundongos', 'Baratas'],
    'Controle de baratas': ['Baratas'],
    'Dedetização geral': ['Baratas', 'Formigas'],
    'Descupinização': ['Cupins de solo'],
    'Sanitização': [],
    "Limpeza de caixa d'água": [],
  };
  const pendentes = await prisma.ordemServico.findMany({
    where: { tenantId: T, status: 'CONCLUIDO', assinaturaImagem: null },
    include: { tipoServico: true, cliente: { include: { contatos: true } } },
  });
  for (const o of pendentes) {
    await concluir(o, {
      pragas: pragasPorServico[o.tipoServico.nome] ?? [],
      pessoa: o.cliente.contatos[0]?.nome ?? 'Responsável no local',
      verificacoes: o.tipoServico.exigeQR ? LAUDO_SUPER : LAUDO_COZINHA,
    });
  }

  // Uma não executada e uma cancelada: a lista de OS precisa dos dois estados.
  const naoExec = await os({ cliente: C2.tapioca, tipo: S.dedetizacao, tecnico: 'telles', quando: dia(-18, 17) });
  await prisma.ordemServico.update({
    where: { id: naoExec.id },
    data: {
      status: 'NAO_EXECUTADO', execucao: 'NAO_EXECUTADO',
      checkinEm: dia(-18, 17), checkinLat: -7.1105, checkinLng: -34.8295,
      motivoNaoExecucao: 'Estabelecimento fechado no horário combinado. Técnico esperou 25 minutos e registrou a ida pelo GPS. Reagendar com a proprietária.',
    },
  });

  const cancelada = await os({ cliente: C2.marialima, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(-12, 9) });
  await prisma.ordemServico.update({ where: { id: cancelada.id }, data: { status: 'CANCELADO' } });

  // ── Agenda dos próximos dias ──────────────────────────────────────
  // Volta para a faixa do bloco acima. Nada de OS AGENDADA no Rede
  // Norte: o teste de campo procura a do Gilson pelo nome do cliente.
  numero = 12704;

  await os({ cliente: C2.tambia, tipo: S.mip, tecnico: 'marcio', quando: dia(0, 22), confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.boiforte, tipo: S.desratizacao, tecnico: 'damiao', quando: dia(1, 18), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C2.distribuidora, tipo: S.desratizacao, tecnico: 'gildivan', quando: dia(1, 14), confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.petvida, tipo: S.dedetizacao, tecnico: 'marcio', quando: dia(2, 19) });
  await os({ cliente: C2.jose, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(2, 14) });
  await os({ cliente: C2.tapioca, tipo: S.baratas, tecnico: 'telles', quando: dia(3, 17) });
  await os({ cliente: C2.dompedro, tipo: S.dedetizacao, tecnico: 'telles', quando: dia(4, 8), confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.tambia, tipo: S.baratas, tecnico: 'damiao', quando: dia(5, 22) });
  await os({ cliente: C2.distribuidora, tipo: S.mip, tecnico: 'gildivan', quando: dia(6, 14) });
  await os({ cliente: C.mare, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(8, 15), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C2.petvida, tipo: S.sanitizacao, tecnico: 'marcio', quando: dia(10, 19) });

  // ── Contratos dos clientes novos ──────────────────────────────────
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-003', clienteId: C2.tambia.id, gestorId: U.jandouglas,
      dataVenda: dia(-380), inicio: dia(-370), fim: dia(-5), renovacao: 'Em negociação', situacao: 'Ativo', assinado: true, docPendente: true,
      plano: { create: [
        { tipoServicoId: S.mip.id, frequencia: 'Mensal', diaDoMes: 20, enderecos: 'Praça de alimentação e docas', previstas: 12, executadas: 12 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-004', clienteId: C2.distribuidora.id, gestorId: U.jandouglas,
      dataVenda: dia(-150), inicio: dia(-140), fim: dia(225), renovacao: 'Automática (12m)', situacao: 'Ativo', assinado: true,
      plano: { create: [
        { tipoServicoId: S.desratizacao.id, frequencia: 'Mensal', diaDoMes: 15, enderecos: 'Galpão e subsolo', previstas: 12, executadas: 4 },
        { tipoServicoId: S.mip.id, frequencia: 'Trimestral', diaDoMes: 15, enderecos: 'Galpão', previstas: 4, executadas: 1 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2024-005', clienteId: C2.boiforte.id, gestorId: U.jandouglas,
      dataVenda: dia(-500), inicio: dia(-490), fim: dia(-125), renovacao: 'Não renovar', situacao: 'Cancelado', assinado: true,
      plano: { create: [
        { tipoServicoId: S.dedetizacao.id, frequencia: 'Mensal', diaDoMes: 10, enderecos: 'Loja', previstas: 12, executadas: 11 },
      ] },
    },
  });
  const ctEscola = await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2026-006', clienteId: C2.dompedro.id, gestorId: U.jandouglas,
      dataVenda: dia(-20), inicio: dia(-10), fim: dia(355), renovacao: 'Licitação anual', situacao: 'Ativo', assinado: false, docPendente: true,
      plano: { create: [
        { tipoServicoId: S.dedetizacao.id, frequencia: 'Trimestral', diaDoMes: 25, enderecos: 'Prédio escolar', previstas: 4, executadas: 0 },
        { tipoServicoId: S.caixaAgua.id, frequencia: 'Semestral', diaDoMes: 25, enderecos: 'Reservatórios', previstas: 2, executadas: 0 },
      ] },
    },
  });

  // Segundo endereço num cliente, para a ficha mostrar que o cadastro
  // aceita mais de uma unidade no mesmo pagador.
  await prisma.endereco.create({
    data: {
      clienteId: C2.tambia.id, logradouro: 'Av. Camilo de Holanda', numero: '1500 — anexo B',
      bairro: 'Tambiá', cidade: 'João Pessoa', uf: 'PB', cep: '58020720',
      tipo: 'Depósito/Galpão', rotaId: rotas.centro.id, areaM2: 900,
      lat: -7.1220, lng: -34.8752, principal: false,
      complemento: 'Estoque central das lojas. Acesso pela rua lateral.',
    },
  });

  const totalOS = await prisma.ordemServico.count({ where: { tenantId: T } });
  const totalCli = await prisma.cliente.count({ where: { tenantId: T } });

  console.log(`[seed] pronto.
  ${totalCli} clientes · ${totalOS} ordens de serviço
  Tenant:  ratinset
  Senha de todos os usuários: ${SENHA}
  Admin:    divaldo@ratinset.com.br
  Operador: jandouglas@ratinset.com.br
  RT:       alvaro@ratinset.com.br
  Técnico:  damiao@ratinset.com.br  (e gildivan, gilson, marcio, telles)`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
