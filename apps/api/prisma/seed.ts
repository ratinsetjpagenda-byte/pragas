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
  const equipId = new Map(
    (await prisma.equipamento.findMany({ where: { tenantId: T } })).map((e) => [e.nome, e.id]),
  );

  // ── Reposição do depósito e dos veículos ──────────────────────────
  // Precisa vir antes do histórico: cada OS concluída abaixo dá baixa de
  // verdade no veículo do técnico, e o saldo tem que existir para sair.
  const repor = async (produtoId: string, loteId: string, qtd: number, nf: string, quando: Date) => {
    await prisma.estoqueSaldo.upsert({
      where: { centroId_produtoId_loteId: { centroId: deposito.id, produtoId, loteId } },
      create: { tenantId: T, centroId: deposito.id, produtoId, loteId, quantidade: qtd * 100 },
      update: { quantidade: { increment: qtd * 100 } },
    });
    await prisma.movimentoEstoque.create({
      data: { tenantId: T, tipo: 'ENTRADA', produtoId, loteId, quantidade: qtd * 100, destinoId: deposito.id, documento: nf, usuarioId: U.divaldo, criadoEm: quando },
    });
  };
  const levar = async (k: string, produtoId: string, loteId: string, qtd: number, quando: Date) => {
    await prisma.estoqueSaldo.update({
      where: { centroId_produtoId_loteId: { centroId: deposito.id, produtoId, loteId } },
      data: { quantidade: { decrement: qtd * 100 } },
    });
    await prisma.estoqueSaldo.upsert({
      where: { centroId_produtoId_loteId: { centroId: veiculo[k]!, produtoId, loteId } },
      create: { tenantId: T, centroId: veiculo[k]!, produtoId, loteId, quantidade: qtd * 100 },
      update: { quantidade: { increment: qtd * 100 } },
    });
    await prisma.movimentoEstoque.create({
      data: { tenantId: T, tipo: 'TRANSFERENCIA', produtoId, loteId, quantidade: qtd * 100, origemId: deposito.id, destinoId: veiculo[k]!, usuarioId: U.jandouglas, criadoEm: quando },
    });
  };

  await repor(P.cielo.id, L.cielo.id, 180, 'NF 45010', dia(-170));
  await repor(P.racumin.id, L.racumin.id, 140, 'NF 45011', dia(-170));
  await repor(P.maxforce.id, L.maxforce.id, 450, 'NF 45012', dia(-168));
  await repor(P.premise.id, L.premise.id, 70, 'NF 45013', dia(-120));
  await repor(P.quatermon.id, L.quatermon.id, 90, 'NF 45014', dia(-120));
  for (const k of tecnicos) {
    await levar(k, P.cielo.id, L.cielo.id, 28, dia(-165));
    await levar(k, P.racumin.id, L.racumin.id, 22, dia(-165));
    await levar(k, P.maxforce.id, L.maxforce.id, 75, dia(-165));
  }
  // Premise e Quatermon em todos os veículos: sem isso o consumo histórico
  // de um técnico que não carrega o produto não teria de onde sair.
  for (const k of tecnicos) {
    await levar(k, P.premise.id, L.premise.id, 10, dia(-110));
    await levar(k, P.quatermon.id, L.quatermon.id, 13, dia(-110));
  }

  // ── Produto abaixo do mínimo e lote vencido: os dois alertas do painel ──
  const klerat = await prod({
    nome: 'Klerat Blocos Parafinados', pa: 'Brodifacum 0,005%', fab: 'Syngenta',
    grupo: 'Anticoagulante cumarínico', reg: 'MS 3.1234.0077', dose: '1 bloco por ponto',
    dil: 'Não se aplica', un: 'kg', min: 20, qr: true,
  });
  const loteKlerat = await lote(klerat.id, 'KL-2571E', 10, 'NF 44890');
  await entrada(klerat.id, loteKlerat.id, 8, 'NF 44890'); // 8 kg contra mínimo de 20 → alerta

  // Lote do Cielo que já venceu, com sobra no depósito: aparece como "vencido".
  const loteVelho = await lote(P.cielo.id, 'CL-2498Z', -1, 'NF 42010');
  await entrada(P.cielo.id, loteVelho.id, 6, 'NF 42010');
  await prisma.estoqueSaldo.update({
    where: { centroId_produtoId_loteId: { centroId: deposito.id, produtoId: P.cielo.id, loteId: loteVelho.id } },
    data: { quantidade: { decrement: 200 } },
  });
  await prisma.movimentoEstoque.create({
    data: {
      tenantId: T, tipo: 'DESCARTE', produtoId: P.cielo.id, loteId: loteVelho.id, quantidade: 200,
      origemId: deposito.id, usuarioId: U.alvaro, criadoEm: dia(-8),
      observacao: 'Frasco vencido inutilizado conforme procedimento. Lacre e descarte testemunhados pelo RT.',
    },
  });

  // Ajuste de inventário: a contagem física não fechou. Exige motivo.
  await prisma.estoqueSaldo.update({
    where: { centroId_produtoId_loteId: { centroId: veiculo.damiao!, produtoId: P.maxforce.id, loteId: L.maxforce.id } },
    data: { quantidade: { decrement: 300 } },
  });
  await prisma.movimentoEstoque.create({
    data: {
      tenantId: T, tipo: 'AJUSTE', produtoId: P.maxforce.id, loteId: L.maxforce.id, quantidade: 300,
      origemId: veiculo.damiao!, usuarioId: U.divaldo, documento: 'INV-2026-03', criadoEm: dia(-15),
      observacao: 'Contagem física do veículo: 3 bisnagas a menos que o sistema. Ajuste aprovado pela administração.',
    },
  });

  for (const [nome, tipo, pat, prox] of [
    ['Pulverizador costal Guarany 20L', 'Pulverizador', 'PAT-0067', -10], // manutenção vencida
    ['Polvilhadeira manual', 'Polvilhadeira', 'PAT-0072', 95],
    ['Termonebulizador IGEBA TF-35', 'Nebulizador', 'PAT-0080', 40],
  ] as const) {
    await prisma.equipamento.create({
      data: { tenantId: T, nome, tipo, patrimonio: pat, ultimaManut: dia(-200), proximaManut: dia(prox) },
    });
  }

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
  // O traço desenhado no celular é um data URL; aqui ele é sintético, só
  // para as telas não ficarem vazias no histórico.
  const TRACOS = [
    'M10 58 C 26 20 34 18 38 40 C 42 62 50 64 58 42 C 64 24 72 26 74 46 C 76 64 86 62 96 40 C 104 22 118 26 120 48 C 122 66 132 60 144 36 C 152 20 164 24 168 44 C 172 62 182 58 196 34 C 206 18 220 22 222 42 C 224 60 236 56 250 32 C 258 18 272 24 276 44 C 280 62 292 54 306 30',
    'M14 54 C 14 24 30 14 42 24 C 54 34 44 56 28 58 C 16 59 12 48 20 40 C 40 22 70 20 92 36 C 106 46 100 60 88 58 C 78 56 80 42 94 34 C 120 20 150 24 166 40 C 178 52 170 62 158 58 C 148 54 154 40 170 32 C 196 20 232 26 248 42 C 258 52 252 62 242 58 C 234 54 240 42 256 34 C 274 25 292 28 304 38',
    'M12 56 L 26 20 L 38 56 L 50 22 L 60 54 C 70 30 84 26 90 44 C 96 62 108 58 118 36 C 126 20 140 24 144 44 L 152 24 L 164 52 L 176 22 L 186 50 C 196 28 212 26 218 44 C 224 62 238 56 250 34 C 260 18 276 24 280 44 L 292 26 L 302 48',
  ];
  const assinatura = (i: number) => {
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80" viewBox="0 0 320 80">` +
      `<path d="${TRACOS[i % TRACOS.length]}" fill="none" stroke="#17233d" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  };

  // ── Conclusão completa de uma OS ──────────────────────────────────
  // Sem isto, a OS concluída fica vazia por dentro: a ficha mostra
  // "nenhum produto lançado" e nenhum ponto lido numa ordem fechada, que
  // é justamente a tela que prova o serviço.
  const CONDICOES = ['Intacta', 'Consumo parcial', 'Consumo total', 'Intacta', 'Violada', 'Intacta'] as const;
  const ACOES = ['Nenhuma', 'Reposição de isca', 'Reposição de isca', 'Limpeza', 'Substituição', 'Nenhuma'] as const;

  let seqConcl = 0;
  const concluir = async (
    o: { id: string; enderecoId: string; dataAgendada: Date; duracaoMin: number },
    d: {
      tecnico: string;
      itens: { produtoId: string; loteId: string; qtd: number; dose?: string; dil?: string; equip?: string }[];
      pragas: string[];
      pessoa: string;
      nps?: number;
      verificacoes?: string;
    },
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

    for (const it of d.itens) {
      const produto = await prisma.produto.findUniqueOrThrow({ where: { id: it.produtoId } });
      const g = perto(i + 1);
      const baixou = await prisma.estoqueSaldo.updateMany({
        where: { centroId: veiculo[d.tecnico]!, produtoId: it.produtoId, loteId: it.loteId, quantidade: { gte: it.qtd } },
        data: { quantidade: { decrement: it.qtd } },
      });
      if (baixou.count === 0) continue; // saldo acabou: não inventa estoque negativo
      await prisma.oSProduto.create({
        data: {
          ordemId: o.id, produtoId: it.produtoId, loteId: it.loteId, quantidade: it.qtd,
          dose: it.dose ?? produto.dosePadrao, diluente: it.dil ?? produto.diluentePadrao,
          equipamentoId: it.equip ? equipId.get(it.equip) ?? null : null,
          criadoEm: fim,
          // Produto controlado: o QR do lote foi lido no local.
          ...(produto.exigeQR
            ? { qrLidoEm: fim, qrLat: g.lat, qrLng: g.lng, qrDistanciaM: g.dist, qrManual: false }
            : {}),
        },
      });
      await prisma.movimentoEstoque.create({
        data: {
          tenantId: T, tipo: 'CONSUMO', produtoId: it.produtoId, loteId: it.loteId, quantidade: it.qtd,
          origemId: veiculo[d.tecnico]!, ordemId: o.id, usuarioId: U[d.tecnico]!, criadoEm: fim,
        },
      });
    }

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

  // Receitas de aplicação, para não repetir a lista em cada OS.
  const R = {
    barata: [
      { produtoId: P.cielo.id, loteId: L.cielo.id, qtd: 45, equip: 'Pulverizador costal Jacto 20L' },
      { produtoId: P.maxforce.id, loteId: L.maxforce.id, qtd: 250 },
    ],
    rato: [
      { produtoId: P.racumin.id, loteId: L.racumin.id, qtd: 60 },
    ],
    geral: [
      { produtoId: P.cielo.id, loteId: L.cielo.id, qtd: 60, equip: 'Atomizador motorizado STIHL' },
    ],
    mip: [
      { produtoId: P.racumin.id, loteId: L.racumin.id, qtd: 40 },
      { produtoId: P.maxforce.id, loteId: L.maxforce.id, qtd: 150 },
    ],
    cupim: [
      { produtoId: P.premise.id, loteId: L.premise.id, qtd: 180, equip: 'Pulverizador costal Jacto 20L' },
    ],
    higiene: [
      { produtoId: P.quatermon.id, loteId: L.quatermon.id, qtd: 70, equip: 'Pulverizador costal Jacto 20L' },
    ],
  };

  const LAUDO_SUPER =
    'Pontos de monitoramento conferidos e repostos. Recomendações ao cliente: vedar a fresta sob a porta da doca, ' +
    'retirar o entulho acumulado na lateral do depósito e manter as lixeiras tampadas. Reinspeção prevista em 30 dias.';
  const LAUDO_COZINHA =
    'Aplicação em frestas, ralos e rodapés. Recomendações: higienizar o ralo da área de preparo diariamente, ' +
    'corrigir o sifão solto sob a pia e não deixar resíduo orgânico no local após o fechamento.';

  // ── Histórico ─────────────────────────────────────────────────────
  numero = 12600; // faixa anterior à do bloco acima

  const hist: { c: typeof C.mare; t: typeof S.mip; k: string; d: number; h: number; itens: typeof R.rato; pragas: string[]; pessoa: string; nps?: number; laudo?: string; forma?: string; ct?: string }[] = [
    // Supermercado Rede Norte — MIP mensal do contrato, a prova de recorrência
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -175, h: 7, itens: R.mip, pragas: ['Ratos e camundongos', 'Baratas'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -145, h: 7, itens: R.mip, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.desratizacao, k: 'gilson', d: -130, h: 8, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -115, h: 7, itens: R.mip, pragas: ['Ratos e camundongos', 'Moscas'], pessoa: 'Fábio Lins', nps: 10, laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'marcio', d: -85, h: 7, itens: R.mip, pragas: ['Ratos e camundongos'], pessoa: 'Juliana Alves', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.desratizacao, k: 'gilson', d: -70, h: 8, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'gilson', d: -55, h: 7, itens: R.mip, pragas: ['Ratos e camundongos', 'Baratas'], pessoa: 'Fábio Lins', nps: 10, laudo: LAUDO_SUPER, ct: ctRede.id },
    { c: C.redeNorte, t: S.mip, k: 'marcio', d: -25, h: 7, itens: R.mip, pragas: ['Ratos e camundongos'], pessoa: 'Fábio Lins', laudo: LAUDO_SUPER, ct: ctRede.id },

    // Praça de Alimentação Tambiá — seis pontos, o maior local
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -150, h: 22, itens: R.mip, pragas: ['Baratas', 'Ratos e camundongos', 'Moscas'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -120, h: 22, itens: R.mip, pragas: ['Baratas', 'Moscas'], pessoa: 'Rogério Cavalcanti', nps: 10, laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.baratas, k: 'damiao', d: -95, h: 22, itens: R.barata, pragas: ['Baratas'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_COZINHA },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -60, h: 22, itens: R.mip, pragas: ['Baratas', 'Ratos e camundongos'], pessoa: 'Rogério Cavalcanti', laudo: LAUDO_SUPER },
    { c: C2.tambia, t: S.mip, k: 'marcio', d: -30, h: 22, itens: R.mip, pragas: ['Baratas'], pessoa: 'Rogério Cavalcanti', nps: 8, laudo: LAUDO_SUPER },

    // Distribuidora Alvorada — galpão com subsolo
    { c: C2.distribuidora, t: S.desratizacao, k: 'gildivan', d: -140, h: 8, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Wagner Dantas', laudo: LAUDO_SUPER },
    { c: C2.distribuidora, t: S.desratizacao, k: 'gildivan', d: -80, h: 8, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Wagner Dantas', nps: 9, laudo: LAUDO_SUPER },
    { c: C2.distribuidora, t: S.mip, k: 'gildivan', d: -35, h: 8, itens: R.mip, pragas: ['Ratos e camundongos', 'Aranhas'], pessoa: 'Wagner Dantas', laudo: LAUDO_SUPER },

    // Açougue Boi Forte
    { c: C2.boiforte, t: S.dedetizacao, k: 'damiao', d: -110, h: 18, itens: R.geral, pragas: ['Moscas', 'Baratas'], pessoa: 'Edilson Braga', laudo: LAUDO_COZINHA, forma: 'BOLETO' },
    { c: C2.boiforte, t: S.desratizacao, k: 'damiao', d: -50, h: 18, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Edilson Braga', nps: 10, laudo: LAUDO_SUPER },

    // Condomínio Vila do Sol — contrato trimestral
    { c: C.vilaSol, t: S.desratizacao, k: 'gildivan', d: -160, h: 9, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Marcos Tavares', laudo: LAUDO_SUPER },
    { c: C.vilaSol, t: S.desratizacao, k: 'gildivan', d: -75, h: 9, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Marcos Tavares', nps: 8, laudo: LAUDO_SUPER },

    // Restaurante Maré Alta
    { c: C.mare, t: S.baratas, k: 'damiao', d: -155, h: 15, itens: R.barata, pragas: ['Baratas'], pessoa: 'Ricardo Maia', laudo: LAUDO_COZINHA },
    { c: C.mare, t: S.baratas, k: 'damiao', d: -122, h: 15, itens: R.barata, pragas: ['Baratas', 'Formigas'], pessoa: 'Ricardo Maia', laudo: LAUDO_COZINHA },
    { c: C.mare, t: S.dedetizacao, k: 'damiao', d: -61, h: 15, itens: R.geral, pragas: ['Baratas', 'Moscas'], pessoa: 'Ricardo Maia', nps: 10, laudo: LAUDO_COZINHA },

    // Padaria Pão do Bessa
    { c: C.padaria, t: S.sanitizacao, k: 'telles', d: -135, h: 16, itens: R.higiene, pragas: ['Moscas'], pessoa: 'Josivan Pereira', laudo: LAUDO_COZINHA },
    { c: C.padaria, t: S.baratas, k: 'telles', d: -66, h: 16, itens: R.barata, pragas: ['Baratas', 'Formigas'], pessoa: 'Josivan Pereira', nps: 9, laudo: LAUDO_COZINHA },

    // Colégio Novo Rumo e Escola Dom Pedro — só em férias ou fim de semana
    { c: C.colegio, t: S.dedetizacao, k: 'telles', d: -170, h: 8, itens: R.geral, pragas: ['Baratas', 'Escorpiões'], pessoa: 'Cláudia Bezerra', laudo: LAUDO_COZINHA, forma: 'BOLETO' },
    { c: C.colegio, t: S.caixaAgua, k: 'telles', d: -100, h: 8, itens: R.higiene, pragas: [], pessoa: 'Cláudia Bezerra', nps: 10, forma: 'BOLETO' },
    { c: C2.dompedro, t: S.dedetizacao, k: 'telles', d: -90, h: 8, itens: R.geral, pragas: ['Baratas', 'Escorpiões', 'Formigas'], pessoa: 'Sandra Figueiredo', laudo: LAUDO_COZINHA, forma: 'BOLETO' },
    { c: C2.dompedro, t: S.desratizacao, k: 'gildivan', d: -40, h: 8, itens: R.rato, pragas: ['Ratos e camundongos'], pessoa: 'Sandra Figueiredo', forma: 'BOLETO' },

    // Clientes menores
    { c: C2.petvida, t: S.dedetizacao, k: 'marcio', d: -105, h: 19, itens: R.geral, pragas: ['Formigas', 'Baratas'], pessoa: 'Dra. Helena Marques', laudo: LAUDO_COZINHA },
    { c: C2.petvida, t: S.sanitizacao, k: 'marcio', d: -45, h: 19, itens: R.higiene, pragas: [], pessoa: 'Dra. Helena Marques', nps: 10 },
    { c: C2.tapioca, t: S.baratas, k: 'telles', d: -72, h: 17, itens: R.barata, pragas: ['Baratas'], pessoa: 'Lúcia Vieira', laudo: LAUDO_COZINHA },
    { c: C2.jose, t: S.descupinizacao, k: 'gilson', d: -128, h: 9, itens: R.cupim, pragas: ['Cupins de solo', 'Cupins de madeira seca'], pessoa: 'José Carlos Varela', nps: 10, forma: 'BOLETO' },
    { c: C2.jose, t: S.dedetizacao, k: 'damiao', d: -42, h: 14, itens: R.geral, pragas: ['Escorpiões', 'Aranhas'], pessoa: 'José Carlos Varela', nps: 7 },
    { c: C.ana, t: S.baratas, k: 'gilson', d: -58, h: 10, itens: R.barata, pragas: ['Baratas'], pessoa: 'Ana Beatriz Correia', nps: 9 },
  ];

  for (const h of hist) {
    const o = await os({
      cliente: h.c, tipo: h.t, tecnico: h.k, quando: dia(h.d, h.h), status: 'CONCLUIDO',
      forma: h.forma, contratoId: h.ct,
    });
    await concluir(o, {
      tecnico: h.k, itens: h.itens, pragas: h.pragas, pessoa: h.pessoa, nps: h.nps,
      verificacoes: h.laudo,
    });
  }

  // As OS concluídas do bloco acima nasceram sem produto, sem leitura e sem
  // assinatura. Uma delas é a "concluída hoje" que aparece no painel, e abrir
  // uma ordem fechada e vazia é o pior detalhe possível numa demonstração.
  const chavePorUsuario = new Map(Object.entries(U).map(([k, id]) => [id, k]));
  const receitaPorServico: Record<string, typeof R.rato> = {
    'Desratização': R.rato,
    'Manejo Integrado (MIP)': R.mip,
    'Controle de baratas': R.barata,
    'Dedetização geral': R.geral,
    'Descupinização': R.cupim,
    'Sanitização': R.higiene,
    "Limpeza de caixa d'água": R.higiene,
  };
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
    const k = chavePorUsuario.get(o.tecnicoId);
    if (!k) continue;
    await concluir(o, {
      tecnico: k,
      itens: receitaPorServico[o.tipoServico.nome] ?? R.geral,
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
  await prisma.parcela.updateMany({ where: { ordemId: naoExec.id }, data: { estado: 'CANCELADO' } });

  const cancelada = await os({ cliente: C2.marialima, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(-12, 9) });
  await prisma.ordemServico.update({ where: { id: cancelada.id }, data: { status: 'CANCELADO' } });
  await prisma.parcela.updateMany({ where: { ordemId: cancelada.id }, data: { estado: 'CANCELADO' } });

  // ── Agenda dos próximos dias ──────────────────────────────────────
  // Volta para a faixa do bloco acima. Nada de OS AGENDADA no Rede
  // Norte: o teste de campo procura a do Gilson pelo nome do cliente.
  numero = 12704;

  await os({ cliente: C2.tambia, tipo: S.mip, tecnico: 'marcio', quando: dia(0, 22), confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.boiforte, tipo: S.desratizacao, tecnico: 'damiao', quando: dia(1, 18), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C2.distribuidora, tipo: S.desratizacao, tecnico: 'gildivan', quando: dia(1, 14), forma: 'BOLETO', confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.petvida, tipo: S.dedetizacao, tecnico: 'marcio', quando: dia(2, 19) });
  await os({ cliente: C2.jose, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(2, 14), forma: 'BOLETO' });
  await os({ cliente: C2.tapioca, tipo: S.baratas, tecnico: 'telles', quando: dia(3, 17) });
  await os({ cliente: C2.dompedro, tipo: S.dedetizacao, tecnico: 'telles', quando: dia(4, 8), forma: 'BOLETO', confirmacao: 'CONFIRMADO_EMAIL' });
  await os({ cliente: C2.tambia, tipo: S.baratas, tecnico: 'damiao', quando: dia(5, 22) });
  await os({ cliente: C2.distribuidora, tipo: S.mip, tecnico: 'gildivan', quando: dia(6, 14), forma: 'BOLETO' });
  await os({ cliente: C.mare, tipo: S.dedetizacao, tecnico: 'damiao', quando: dia(8, 15), confirmacao: 'CONFIRMADO_MANUAL' });
  await os({ cliente: C2.petvida, tipo: S.sanitizacao, tecnico: 'marcio', quando: dia(10, 19) });

  // ── Contratos dos clientes novos ──────────────────────────────────
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-003', clienteId: C2.tambia.id, gestorId: U.jandouglas,
      dataVenda: dia(-380), inicio: dia(-370), fim: dia(-5), renovacao: 'Em negociação',
      faturamento: 'POR_CONTRATO', valorMensal: 320000, situacao: 'Ativo', assinado: true, docPendente: true,
      plano: { create: [
        { tipoServicoId: S.mip.id, frequencia: 'Mensal', diaDoMes: 20, enderecos: 'Praça de alimentação e docas', previstas: 12, executadas: 12, valor: PRECO[S.mip.id] ?? 0 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2025-004', clienteId: C2.distribuidora.id, gestorId: U.jandouglas,
      dataVenda: dia(-150), inicio: dia(-140), fim: dia(225), renovacao: 'Automática (12m)',
      faturamento: 'POR_SERVICO', valorMensal: 0, situacao: 'Ativo', assinado: true,
      plano: { create: [
        { tipoServicoId: S.desratizacao.id, frequencia: 'Mensal', diaDoMes: 15, enderecos: 'Galpão e subsolo', previstas: 12, executadas: 4, valor: PRECO[S.desratizacao.id] ?? 0 },
        { tipoServicoId: S.mip.id, frequencia: 'Trimestral', diaDoMes: 15, enderecos: 'Galpão', previstas: 4, executadas: 1, valor: PRECO[S.mip.id] ?? 0 },
      ] },
    },
  });
  await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2024-005', clienteId: C2.boiforte.id, gestorId: U.jandouglas,
      dataVenda: dia(-500), inicio: dia(-490), fim: dia(-125), renovacao: 'Não renovar',
      faturamento: 'POR_CONTRATO', valorMensal: 65000, situacao: 'Cancelado', assinado: true,
      plano: { create: [
        { tipoServicoId: S.dedetizacao.id, frequencia: 'Mensal', diaDoMes: 10, enderecos: 'Loja', previstas: 12, executadas: 11, valor: PRECO[S.dedetizacao.id] ?? 0 },
      ] },
    },
  });
  const ctEscola = await prisma.contrato.create({
    data: {
      tenantId: T, numero: 'CT-2026-006', clienteId: C2.dompedro.id, gestorId: U.jandouglas,
      dataVenda: dia(-20), inicio: dia(-10), fim: dia(355), renovacao: 'Licitação anual',
      faturamento: 'POR_CONTRATO', valorMensal: 150000, situacao: 'Ativo', assinado: false, docPendente: true,
      plano: { create: [
        { tipoServicoId: S.dedetizacao.id, frequencia: 'Trimestral', diaDoMes: 25, enderecos: 'Prédio escolar', previstas: 4, executadas: 0, valor: PRECO[S.dedetizacao.id] ?? 0 },
        { tipoServicoId: S.caixaAgua.id, frequencia: 'Semestral', diaDoMes: 25, enderecos: 'Reservatórios', previstas: 2, executadas: 0, valor: PRECO[S.caixaAgua.id] ?? 0 },
      ] },
    },
  });

  // ── Financeiro: os estados que o escritório precisa ver ───────────
  // Mensalidade de contrato, parcelamento, atraso, prejuízo e cancelada.
  let seqDoc = 0;
  const mensalidade = async (
    contratoId: string, clienteId: string, meses: number, valor: number,
    estado: 'PAGO' | 'A_VENCER' | 'EM_ATRASO' | 'PREJUIZO', forma = 'BOLETO',
  ) => {
    const venc = dia(meses * 30, 10);
    await prisma.parcela.create({
      data: {
        tenantId: T, contratoId, clienteId, numero: '1/1', vencimento: venc, valor, forma, estado,
        pagoEm: estado === 'PAGO' ? venc : null,
        asaasId: `pay_ct_${++seqDoc}`,
      },
    });
  };
  // Rede Norte: mensalidade paga nos últimos meses, a deste mês em aberto.
  for (const m of [-5, -4, -3, -2, -1]) await mensalidade(ctRede.id, C.redeNorte.id, m, 240000, 'PAGO');
  await mensalidade(ctRede.id, C.redeNorte.id, 0, 240000, 'A_VENCER');
  // Escola: primeira mensalidade do contrato novo, já vencida.
  await mensalidade(ctEscola.id, C2.dompedro.id, -1, 150000, 'EM_ATRASO');

  // Serviço avulso parcelado em 3x no boleto, uma parcela já em atraso.
  const parcelado = await os({ cliente: C2.jose, tipo: S.descupinizacao, tecnico: 'gilson', quando: dia(-33, 9), status: 'CONCLUIDO', forma: 'BOLETO' });
  await concluir(parcelado, { tecnico: 'gilson', itens: R.cupim, pragas: ['Cupins de solo'], pessoa: 'José Carlos Varela', nps: 9 });
  await prisma.parcela.deleteMany({ where: { ordemId: parcelado.id } });
  for (const [n, est] of [['1/3', 'PAGO'], ['2/3', 'EM_ATRASO'], ['3/3', 'A_VENCER']] as const) {
    const i = Number(n[0]) - 1;
    await prisma.parcela.create({
      data: {
        tenantId: T, ordemId: parcelado.id, clienteId: C2.jose.id, numero: n,
        vencimento: dia(-33 + i * 30, 10), valor: 41667 + (i === 0 ? 1 : 0), forma: 'BOLETO',
        estado: est, pagoEm: est === 'PAGO' ? dia(-31, 14) : null, asaasId: `pay_parc_${i + 1}`,
      },
    });
  }

  // Cliente que não pagou e virou prejuízo — fecha o ciclo da inadimplência.
  const perdida = await os({ cliente: C2.tapioca, tipo: S.sanitizacao, tecnico: 'telles', quando: dia(-200, 17), status: 'CONCLUIDO', forma: 'BOLETO' });
  await concluir(perdida, { tecnico: 'telles', itens: R.higiene, pragas: [], pessoa: 'Lúcia Vieira', nps: 6 });
  await prisma.parcela.updateMany({ where: { ordemId: perdida.id }, data: { estado: 'PREJUIZO' } });

  // ── Avisos do Asaas ───────────────────────────────────────────────
  // É o histórico que responde "o Asaas avisou?" quando um pagamento é
  // contestado. Inclui os casos que não são erro: reenvio e cobrança de
  // outra empresa.
  const umaPaga = await prisma.parcela.findFirst({ where: { tenantId: T, estado: 'PAGO', asaasId: { not: null } }, orderBy: { vencimento: 'desc' } });
  const umaAtrasada = await prisma.parcela.findFirst({ where: { tenantId: T, estado: 'EM_ATRASO', asaasId: { not: null } } });
  const aviso = async (d: { evento: string; asaasId?: string | null; parcelaId?: string | null; resultado: string; detalhe?: string; dias: number; valor?: number; tenant?: boolean }) =>
    prisma.eventoWebhook.create({
      data: {
        tenantId: d.tenant === false ? null : T, origem: 'ASAAS', evento: d.evento,
        asaasId: d.asaasId ?? null, parcelaId: d.parcelaId ?? null,
        resultado: d.resultado, detalhe: d.detalhe ?? null, recebidoEm: dia(d.dias, 9, 14),
        payload: { event: d.evento, payment: { id: d.asaasId ?? null, value: (d.valor ?? 240000) / 100, billingType: 'BOLETO' } },
      },
    });

  if (umaPaga) {
    await aviso({ evento: 'PAYMENT_RECEIVED', asaasId: umaPaga.asaasId, parcelaId: umaPaga.id, resultado: 'APLICADO', detalhe: 'Parcela baixada como paga.', dias: -31, valor: umaPaga.valor });
    await aviso({ evento: 'PAYMENT_RECEIVED', asaasId: umaPaga.asaasId, parcelaId: umaPaga.id, resultado: 'IGNORADO', detalhe: 'Reenvio do Asaas: a parcela já estava baixada. Não é erro.', dias: -31, valor: umaPaga.valor });
  }
  if (umaAtrasada) {
    await aviso({ evento: 'PAYMENT_OVERDUE', asaasId: umaAtrasada.asaasId, parcelaId: umaAtrasada.id, resultado: 'APLICADO', detalhe: 'Parcela marcada como em atraso.', dias: -2, valor: umaAtrasada.valor });
  }
  await aviso({ evento: 'PAYMENT_CREATED', asaasId: 'pay_ct_1', resultado: 'APLICADO', detalhe: 'Cobrança reconhecida.', dias: -34 });
  await aviso({ evento: 'PAYMENT_RECEIVED', asaasId: 'pay_desconhecido_7781', resultado: 'SEM_CORRESPONDENCIA', detalhe: 'Nenhuma parcela com este id do Asaas.', dias: -9, tenant: false });
  await aviso({ evento: 'PAYMENT_REFUNDED', asaasId: 'pay_parc_1', resultado: 'IGNORADO', detalhe: 'Evento sem tratamento automático. Conferir no extrato.', dias: -6, valor: 41668 });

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
