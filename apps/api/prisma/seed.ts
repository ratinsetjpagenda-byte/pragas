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

  // ── Centros de estoque: depósito + um veículo por técnico ──
  const deposito = await prisma.centroEstoque.create({ data: { tenantId: T, nome: 'Depósito central', tipo: 'DEPOSITO' } });
  const veiculo: Record<string, string> = {};
  for (const k of tecnicos) {
    const c = await prisma.centroEstoque.create({
      data: { tenantId: T, nome: `Veículo — ${k[0]!.toUpperCase()}${k.slice(1)}`, tipo: 'VEICULO', responsavelId: U[k]! },
    });
    veiculo[k] = c.id;
  }

  // ── Rotas ──
  const rotas = {
    norte: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Litoral Norte', bairros: 'Manaíra, Tambaú, Cabo Branco, Bessa' } }),
    centro: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Centro', bairros: 'Centro, Jaguaribe, Miramar' } }),
    empresarial: await prisma.rota.create({ data: { tenantId: T, nome: 'Rota Empresarial', bairros: 'Cristo, Distrito Industrial, BR-230' } }),
  };

  // ── Tipos de serviço (exigeQR = pontos fixos instalados no cliente) ──
  // O preço saiu do catálogo (reunião de 01/10): aqui ele só alimenta os
  // valores das OS e dos contratos de exemplo.
  const PRECO: Record<string, number> = {};
  const ts = async (nome: string, ramo: string, duracaoMin: number, garantiaMes: number, reais: number, exigeQR = false) => {
    const t = await prisma.tipoServico.create({ data: { tenantId: T, nome, ramo, duracaoMin, garantiaMes, exigeQR } });
    PRECO[t.id] = reais * 100;
    return t;
  };
  const S = {
    dedetizacao: await ts('Dedetização geral', 'Controle de pragas', 90, 6, 380),
    desratizacao: await ts('Desratização', 'Controle de pragas', 120, 3, 540, true),
    descupinizacao: await ts('Descupinização', 'Controle de pragas', 240, 60, 1250),
    baratas: await ts('Controle de baratas', 'Controle de pragas', 60, 6, 420),
    caixaAgua: await ts("Limpeza de caixa d'água", 'Higienização', 90, 6, 320),
    sanitizacao: await ts('Sanitização', 'Higienização', 60, 3, 300),
    mip: await ts('Manejo Integrado (MIP)', 'Monitoramento', 75, 1, 650, true),
  };

  for (const nome of ['Baratas', 'Ratos e camundongos', 'Cupins de solo', 'Cupins de madeira seca', 'Formigas', 'Moscas', 'Mosquitos (Aedes)', 'Escorpiões', 'Aranhas', 'Traças', 'Pombos']) {
    await prisma.praga.create({ data: { tenantId: T, nome } });
  }

  // ── Produtos. exigeQR = produto controlado: técnico escaneia o QR do lote no local ──
  const prod = async (d: {
    nome: string; pa: string; fab: string; grupo: string; reg: string; dose: string; dil: string; un: string; min: number; qr?: boolean;
  }) =>
    prisma.produto.create({
      data: {
        tenantId: T, nome: d.nome, principioAtivo: d.pa, fabricante: d.fab, grupoQuimico: d.grupo,
        registroMS: d.reg, dosePadrao: d.dose, diluentePadrao: d.dil, unidade: d.un,
        estoqueMinimo: d.min * 100, exigeQR: d.qr ?? false,
      },
    });
  const P = {
    cielo: await prod({ nome: 'Cielo SC 480', pa: 'Imidacloprido 48%', fab: 'Bayer', grupo: 'Neonicotinoide', reg: 'MS 3.0234.0012', dose: '10 ml/L', dil: 'Água potável', un: 'L', min: 5 }),
    racumin: await prod({ nome: 'Racumin Pasta', pa: 'Cumatetralil 0,0375%', fab: 'Bayer', grupo: 'Anticoagulante cumarínico', reg: 'MS 3.0234.0088', dose: '20 g/ponto', dil: 'Não se aplica', un: 'kg', min: 10, qr: true }),
    premise: await prod({ nome: 'Premise 200 SC', pa: 'Imidacloprido 20%', fab: 'Bayer', grupo: 'Neonicotinoide', reg: 'MS 3.0234.0101', dose: '25 ml/L', dil: 'Água potável', un: 'L', min: 6, qr: true }),
    maxforce: await prod({ nome: 'Maxforce Gel', pa: 'Fipronil 0,05%', fab: 'Bayer', grupo: 'Fenilpirazol', reg: 'MS 3.0234.0055', dose: '0,5 g/ponto', dil: 'Não se aplica', un: 'un', min: 15 }),
    quatermon: await prod({ nome: 'Quatermon 5G', pa: 'Quaternário de amônio', fab: 'Chemotécnica', grupo: 'Quaternário de amônio', reg: 'ANVISA 30112', dose: '20 ml/L', dil: 'Água potável', un: 'L', min: 10 }),
  };

  const lote = async (produtoId: string, codigo: string, mesesValidade: number, nf: string) =>
    prisma.lote.create({
      data: {
        tenantId: T, produtoId, codigo, notaFiscal: nf,
        codigoQR: `RAT-LT-${codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`,
        fabricacao: dia(-60), validade: dia(mesesValidade * 30),
      },
    });
  const L = {
    cielo: await lote(P.cielo.id, 'CL-2609A', 18, 'NF 44120'),
    racumin: await lote(P.racumin.id, 'RC-2551B', 12, 'NF 43880'),
    premise: await lote(P.premise.id, 'PR-2588D', 2, 'NF 43110'), // vence em ~60 dias: aparece no alerta
    maxforce: await lote(P.maxforce.id, 'MX-2612C', 20, 'NF 44560'),
    quatermon: await lote(P.quatermon.id, 'QT-2604F', 14, 'NF 44210'),
  };

  // Entradas no depósito e abastecimento dos veículos (em centésimos: 10 L = 1000).
  const entrada = async (produtoId: string, loteId: string, qtd: number, nf: string) => {
    await prisma.estoqueSaldo.create({ data: { tenantId: T, centroId: deposito.id, produtoId, loteId, quantidade: qtd * 100 } });
    await prisma.movimentoEstoque.create({
      data: { tenantId: T, tipo: 'ENTRADA', produtoId, loteId, quantidade: qtd * 100, destinoId: deposito.id, documento: nf, usuarioId: U.divaldo },
    });
  };
  await entrada(P.cielo.id, L.cielo.id, 20, 'NF 44120');
  await entrada(P.racumin.id, L.racumin.id, 30, 'NF 43880');
  await entrada(P.premise.id, L.premise.id, 12, 'NF 43110');
  await entrada(P.maxforce.id, L.maxforce.id, 60, 'NF 44560');
  await entrada(P.quatermon.id, L.quatermon.id, 25, 'NF 44210');

  const abastecer = async (k: string, produtoId: string, loteId: string, qtd: number) => {
    await prisma.estoqueSaldo.update({
      where: { centroId_produtoId_loteId: { centroId: deposito.id, produtoId, loteId } },
      data: { quantidade: { decrement: qtd * 100 } },
    });
    await prisma.estoqueSaldo.create({ data: { tenantId: T, centroId: veiculo[k]!, produtoId, loteId, quantidade: qtd * 100 } });
    await prisma.movimentoEstoque.create({
      data: { tenantId: T, tipo: 'TRANSFERENCIA', produtoId, loteId, quantidade: qtd * 100, origemId: deposito.id, destinoId: veiculo[k]!, usuarioId: U.jandouglas },
    });
  };
  for (const k of tecnicos) {
    await abastecer(k, P.cielo.id, L.cielo.id, 3);
    await abastecer(k, P.racumin.id, L.racumin.id, 4);
    await abastecer(k, P.maxforce.id, L.maxforce.id, 8);
  }
  await abastecer('gilson', P.premise.id, L.premise.id, 4);
  await abastecer('telles', P.quatermon.id, L.quatermon.id, 5);

  for (const [nome, tipo, pat] of [['Pulverizador costal Jacto 20L', 'Pulverizador', 'PAT-0012'], ['Termonebulizador Swingfox', 'Nebulizador', 'PAT-0031'], ['Atomizador motorizado STIHL', 'Atomizador', 'PAT-0055']] as const) {
    await prisma.equipamento.create({ data: { tenantId: T, nome, tipo, patrimonio: pat, ultimaManut: dia(-60), proximaManut: dia(120) } });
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
      renovacao: 'Automática (12m)', faturamento: 'POR_CONTRATO', valorMensal: 240000, situacao: 'Ativo', assinado: true,
      plano: { create: [
        { tipoServicoId: S.mip.id, frequencia: 'Mensal', diaDoMes: 5, enderecos: 'Loja principal', previstas: 36, executadas: 19, valor: PRECO[S.mip.id] ?? 0 },
        { tipoServicoId: S.desratizacao.id, frequencia: 'Bimestral', diaDoMes: 12, enderecos: 'Loja principal', previstas: 18, executadas: 9, valor: PRECO[S.desratizacao.id] ?? 0 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-002', clienteId: C.vilaSol.id, gestorId: U.jandouglas, dataVenda: dia(-200), inicio: dia(-190), fim: dia(175),
      renovacao: 'Em negociação', faturamento: 'POR_SERVICO', valorMensal: 89000, situacao: 'Ativo', assinado: true, docPendente: true,
      plano: { create: [{ tipoServicoId: S.desratizacao.id, frequencia: 'Trimestral', diaDoMes: 8, enderecos: 'Áreas comuns', previstas: 4, executadas: 2, valor: PRECO[S.desratizacao.id] ?? 0 }] },
    },
  });

  // ── Ordens de serviço ──
  let numero = 12690;
  const os = async (d: {
    cliente: { id: string; enderecos: { id: string; rotaId: string | null }[] }; tipo: { id: string; duracaoMin: number; garantiaMes: number };
    tecnico: string; quando: Date; status?: 'AGENDADO' | 'EM_ANDAMENTO' | 'CONCLUIDO'; forma?: string; contratoId?: string; confirmacao?: 'NAO_CONFIRMADO' | 'CONFIRMADO_MANUAL' | 'CONFIRMADO_EMAIL';
  }) => {
    const concluida = d.status === 'CONCLUIDO';
    const valor = d.contratoId ? 0 : PRECO[d.tipo.id] ?? 0;
    const forma = d.contratoId ? 'SEM_FATURAMENTO' : d.forma ?? 'PIX';
    const o = await prisma.ordemServico.create({
      data: {
        tenantId: T, numero: ++numero, clienteId: d.cliente.id, enderecoId: d.cliente.enderecos[0]!.id, rotaId: d.cliente.enderecos[0]!.rotaId,
        tipoServicoId: d.tipo.id, tecnicoId: U[d.tecnico]!, responsavelTecnicoId: U.alvaro, contratoId: d.contratoId,
        dataAgendada: d.quando, duracaoMin: d.tipo.duracaoMin, garantiaMeses: d.tipo.garantiaMes,
        status: d.status ?? 'AGENDADO', execucao: concluida ? 'EXECUTADO' : 'PENDENTE',
        confirmacao: d.confirmacao ?? (concluida ? 'CONFIRMADO_MANUAL' : 'NAO_CONFIRMADO'),
        valor, formaPagamento: forma,
        checkinEm: d.status && d.status !== 'AGENDADO' ? new Date(d.quando.getTime() + 3 * 60000) : null,
        checkoutEm: concluida ? new Date(d.quando.getTime() + d.tipo.duracaoMin * 60000) : null,
        assinaturaNome: concluida ? 'Responsável no local' : null, assinaturaEm: concluida ? d.quando : null,
        npsNota: concluida ? 9 : null,
      },
    });
    if (valor > 0) {
      await prisma.parcela.create({
        data: {
          tenantId: T, ordemId: o.id, clienteId: d.cliente.id, vencimento: d.quando, valor, forma,
          estado: concluida && forma === 'PIX' ? 'PAGO' : 'A_VENCER', pagoEm: concluida && forma === 'PIX' ? d.quando : null,
          asaasId: forma === 'BOLETO' ? `pay_${o.numero}` : null,
        },
      });
    }
    return o;
  };

  // Histórico
  await os({ cliente: C.mare, tipo: S.baratas, tecnico: 'damiao', quando: dia(-92, 15), status: 'CONCLUIDO' });
  await os({ cliente: C.mare, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(-30, 15), status: 'CONCLUIDO' });
  await os({ cliente: C.ana, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(-20, 9), status: 'CONCLUIDO', forma: 'BOLETO' });
  await os({ cliente: C.padaria, tipo: S.sanitizacao, tecnico: 'telles', quando: dia(-3, 15, 30), status: 'CONCLUIDO' });

  // Hoje
  await os({ cliente: C.colegio, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(0, 8), status: 'CONCLUIDO', forma: 'BOLETO' });
  await os({ cliente: C.mare, tipo: S.baratas, tecnico: 'damiao', quando: dia(0, 15, 30), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C.redeNorte, tipo: S.desratizacao, tecnico: 'gilson', quando: dia(0, 11), contratoId: ctRede.id, confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C.ana, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(0, 13, 30) });
  await os({ cliente: C.pousada, tipo: S.dedetizacao, tecnico: 'telles', quando: dia(0, 14), forma: 'BOLETO' });
  await os({ cliente: C.vilaSol, tipo: S.desratizacao, tecnico: 'gildivan', quando: dia(0, 16), forma: 'BOLETO', confirmacao: 'CONFIRMADO_EMAIL' });

  // Próximos dias
  await os({ cliente: C.redeNorte, tipo: S.mip, tecnico: 'marcio', quando: dia(1, 8), contratoId: ctRede.id, confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C.padaria, tipo: S.sanitizacao, tecnico: 'telles', quando: dia(1, 10, 30) });
  await os({ cliente: C.ana, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(2, 9), forma: 'BOLETO' });
  await os({ cliente: C.colegio, tipo: S.caixaAgua, tecnico: 'telles', quando: dia(3, 8, 30), forma: 'BOLETO' });

  console.log(`[seed] pronto.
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
