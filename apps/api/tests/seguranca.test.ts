import { afterAll, describe, expect, it } from 'vitest';
import { api, chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';
import { apagarTenant } from '../src/lib/apagar-tenant.js';

afterAll(fechar);

describe('autenticação', () => {
  it('login devolve access e refresh token, sem vazar hash de senha', async () => {
    const r = await (await api()).inject({
      method: 'POST', url: '/api/v1/auth/login',
      payload: { email: 'divaldo@ratinset.com.br', senha: 'Ratinset@2026' },
    });
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.accessToken).toBeTruthy();
    expect(b.refreshToken).toBeTruthy();
    expect(r.body).not.toContain('senhaHash');
    expect(r.body).not.toContain('$argon2');
  });

  it('senha errada e e-mail inexistente dão a MESMA mensagem', async () => {
    const a = await chamar('POST', '/auth/login', undefined, { email: 'divaldo@ratinset.com.br', senha: 'errada' });
    const b = await chamar('POST', '/auth/login', undefined, { email: 'ninguem@ratinset.com.br', senha: 'errada' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.corpo.erro.mensagem).toBe(b.corpo.erro.mensagem);
  });

  it('bloqueia a conta após tentativas seguidas — nem a senha certa entra', async () => {
    const email = 'telles@ratinset.com.br';
    for (let i = 0; i < 5; i++) await chamar('POST', '/auth/login', undefined, { email, senha: 'errada' });
    const certa = await chamar('POST', '/auth/login', undefined, { email, senha: 'Ratinset@2026' });
    expect(certa.status).toBe(429);
    expect(certa.corpo.erro.codigo).toBe('CONTA_BLOQUEADA');
    await prisma.usuario.update({ where: { tenantId_email: { tenantId: (await prisma.tenant.findFirstOrThrow()).id, email } }, data: { bloqueadoAte: null, falhasLogin: 0 } });
  });

  it('refresh token é rotacionado e o antigo não serve mais', async () => {
    const login = await chamar('POST', '/auth/login', undefined, { email: 'jandouglas@ratinset.com.br', senha: 'Ratinset@2026' });
    const primeiro = login.corpo.refreshToken;

    const r1 = await chamar('POST', '/auth/refresh', undefined, { refreshToken: primeiro });
    expect(r1.status).toBe(200);
    expect(r1.corpo.refreshToken).not.toBe(primeiro);

    // Reuso do token antigo = sinal de roubo: derruba todas as sessões.
    const reuso = await chamar('POST', '/auth/refresh', undefined, { refreshToken: primeiro });
    expect(reuso.status).toBe(401);
    const novoTambemMorreu = await chamar('POST', '/auth/refresh', undefined, { refreshToken: r1.corpo.refreshToken });
    expect(novoTambemMorreu.status).toBe(401);
  });

  it('no navegador o refresh token só existe em cookie httpOnly — nunca no corpo', async () => {
    const app = await api();
    const login = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: { 'x-cliente': 'web' },
      payload: { email: 'alvaro@ratinset.com.br', senha: 'Ratinset@2026' },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().refreshToken).toBeUndefined(); // script da página não tem o que roubar

    const cookie = login.cookies.find((c) => c.name === 'rt');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Strict');
    expect(cookie?.path).toBe('/api/v1/auth');

    // Renova só com o cookie, sem mandar token no corpo.
    const renova = await app.inject({
      method: 'POST', url: '/api/v1/auth/refresh', headers: { 'x-cliente': 'web' },
      cookies: { rt: cookie!.value },
    });
    expect(renova.statusCode).toBe(200);
    expect(renova.json().accessToken).toBeTruthy();
    expect(renova.json().refreshToken).toBeUndefined();
  });

  it('recusa rota protegida sem token e com token forjado', async () => {
    expect((await chamar('GET', '/os')).status).toBe(401);
    expect((await chamar('GET', '/os', 'eyJhbGciOiJIUzI1NiJ9.forjado.assinatura')).status).toBe(401);
  });
});

describe('permissões por papel', () => {
  it('operador não gerencia equipe; admin gerencia', async () => {
    expect((await chamar('GET', '/equipe', await entrar('jandouglas@ratinset.com.br'))).status).toBe(403);
    expect((await chamar('GET', '/equipe', await entrar('divaldo@ratinset.com.br'))).status).toBe(200);
  });

  it('técnico não acessa financeiro nem clientes', async () => {
    const tec = await entrar('gilson@ratinset.com.br');
    expect((await chamar('GET', '/financeiro/parcelas', tec)).status).toBe(403);
    expect((await chamar('GET', '/clientes', tec)).status).toBe(403);
  });

  it('técnico só enxerga as próprias OS e recebe 404 nas dos outros', async () => {
    const tec = await entrar('gilson@ratinset.com.br');
    const admin = await entrar('divaldo@ratinset.com.br');

    const minhas = await chamar('GET', '/os?porPagina=200', tec);
    expect(minhas.corpo.itens.length).toBeGreaterThan(0);
    for (const o of minhas.corpo.itens) expect(o.tecnico.nome).toBe('Gilson da Silva Ferreira');

    const todas = await chamar('GET', '/os?porPagina=200', admin);
    const deOutro = todas.corpo.itens.find((o: { tecnico: { nome: string } }) => o.tecnico.nome !== 'Gilson da Silva Ferreira');
    expect((await chamar('GET', `/os/${deOutro.id}`, tec)).status).toBe(404);
  });

  it('não é possível tirar o único administrador', async () => {
    const admin = await entrar('divaldo@ratinset.com.br');
    const eu = await chamar('GET', '/auth/eu', admin);
    const r = await chamar('PATCH', `/equipe/${eu.corpo.id}`, admin, { papel: 'OPERADOR' });
    expect(r.status).toBe(409);
  });
});

describe('isolamento entre empresas (multi-tenant)', () => {
  it('usuário de outra empresa não enxerga nada da Ratinset', async () => {
    const outra = await prisma.tenant.create({ data: { nome: 'Outra Controladora', slug: `outra-${Date.now()}` } });
    const { hashSenha } = await import('../src/lib/tokens.js');
    await prisma.usuario.create({
      data: { tenantId: outra.id, nome: 'Intruso', email: 'intruso@outra.com', senhaHash: await hashSenha('SenhaForte123'), papel: 'ADMIN' },
    });
    const intruso = await entrar('intruso@outra.com', 'SenhaForte123');

    const clientes = await chamar('GET', '/clientes', intruso);
    expect(clientes.status).toBe(200);
    expect(clientes.corpo.total).toBe(0);

    const osRatinset = await prisma.ordemServico.findFirstOrThrow();
    expect((await chamar('GET', `/os/${osRatinset.id}`, intruso)).status).toBe(404);

    await apagarTenant(prisma, outra.id);
  });
});

describe('validação e borda', () => {
  it('CPF com dígito verificador errado é recusado', async () => {
    const r = await chamar('POST', '/clientes', await entrar('jandouglas@ratinset.com.br'), {
      tipo: 'PF', documento: '111.111.111-11', nome: 'Teste',
    });
    expect(r.status).toBe(422);
  });

  it('webhook do Asaas recusa token errado', async () => {
    const r = await (await api()).inject({
      method: 'POST', url: '/api/v1/financeiro/webhooks/asaas',
      headers: { 'asaas-access-token': 'token-errado-de-mesmo-tamanho-xx' },
      payload: { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1' } },
    });
    expect(r.statusCode).toBe(401);
  });

  it('cabeçalhos de segurança estão presentes', async () => {
    const r = await (await api()).inject({ method: 'GET', url: '/health' });
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBeTruthy();
    expect(r.headers['x-request-id']).toBeTruthy();
  });

  it('x-request-id com conteúdo malicioso é trocado por um id gerado', async () => {
    // Quebra de linha o próprio Node recusa. Aqui testamos o que passa pelo HTTP
    // mas não tem formato de id: seria escrito como texto livre no log.
    const malicioso = 'abc" admin=true <script>';
    const r = await (await api()).inject({ method: 'GET', url: '/health', headers: { 'x-request-id': malicioso } });
    const devolvido = String(r.headers['x-request-id']);
    expect(devolvido).not.toBe(malicioso);
    expect(devolvido).toMatch(/^[0-9a-f-]{36}$/); // UUID gerado pela API

    const legitimo = 'nginx-7f3a9c2e41';
    const r2 = await (await api()).inject({ method: 'GET', url: '/health', headers: { 'x-request-id': legitimo } });
    expect(r2.headers['x-request-id']).toBe(legitimo); // id do proxy com formato válido é mantido
  });

  it('erro interno não vaza detalhe técnico em rota inexistente', async () => {
    const r = await chamar('GET', '/nao-existe', await entrar('divaldo@ratinset.com.br'));
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.corpo)).not.toMatch(/prisma|stack|at \w+ \(/i);
  });
});

describe('CORS', () => {
  it('origem fora da lista não quebra a API nem recebe cabeçalho CORS', async () => {
    const r = await (await api()).inject({ method: 'GET', url: '/health', headers: { origin: 'https://site-malicioso.com' } });
    expect(r.statusCode).toBe(200); // não é falha do servidor
    expect(r.headers['access-control-allow-origin']).toBeUndefined(); // o navegador bloqueia a leitura
  });

  it('origem permitida recebe o cabeçalho com credenciais', async () => {
    const r = await (await api()).inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:5173' } });
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(r.headers['access-control-allow-credentials']).toBe('true');
  });
});
