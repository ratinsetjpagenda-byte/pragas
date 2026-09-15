import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../env.js';
import {
  assinarAccessToken,
  conferirSenha,
  gerarRefreshToken,
  hashRefreshToken,
  hashSenha,
} from '../../lib/tokens.js';
import { ErroApp, ErroNaoAutenticado, ErroValidacao } from '../../lib/erros.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';

const loginSchema = z.object({
  email: z.string().email('E-mail inválido.'),
  senha: z.string().min(1, 'Informe a senha.'),
  tenant: z.string().min(1).optional(), // slug; opcional se o e-mail for único na base
});

const refreshSchema = z.object({ refreshToken: z.string().min(10).optional() });

/**
 * Refresh token no navegador vai em cookie httpOnly: nenhum script da página
 * consegue ler — nem um injetado por XSS. SameSite=Strict impede que outro site
 * dispare a renovação (CSRF). Path restrito: o cookie só viaja para /auth.
 *
 * Clientes que não são navegador (app nativo, integrações, testes) continuam
 * recebendo o token no corpo. O front web avisa com o header x-cliente: web.
 */
const COOKIE_RT = 'rt';
const opcoesCookie = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api/v1/auth',
  maxAge: env.REFRESH_TTL_DIAS * 86_400,
});
const ehWeb = (headers: Record<string, unknown>) => headers['x-cliente'] === 'web';

const trocarSenhaSchema = z.object({
  senhaAtual: z.string().min(1),
  novaSenha: z
    .string()
    .min(10, 'A nova senha precisa de pelo menos 10 caracteres.')
    .regex(/[a-zA-Z]/, 'Use ao menos uma letra.')
    .regex(/\d/, 'Use ao menos um número.'),
});

export default async function rotasAuth(app: FastifyInstance) {
  /**
   * Login. Rate limit próprio e bem mais apertado que o global:
   * é a porta que sofre ataque de força bruta.
   */
  app.post(
    '/login',
    {
      config: { rateLimit: { max: env.LOGIN_RATE_MAX, timeWindow: '5 minutes' } },
    },
    async (req, rep) => {
      const { email, senha, tenant } = loginSchema.parse(req.body);

      const usuario = await prisma.usuario.findFirst({
        where: {
          email: email.toLowerCase(),
          deletedAt: null,
          ...(tenant ? { tenant: { slug: tenant } } : {}),
        },
        include: { tenant: true },
      });

      // Mensagem propositalmente genérica: dizer "e-mail não existe" entrega
      // ao atacante a lista de quem tem conta.
      const generico = ErroNaoAutenticado('E-mail ou senha incorretos.');

      if (!usuario || !usuario.ativo || !usuario.tenant.ativo) {
        // Gasta tempo parecido com o caminho feliz para não vazar por timing.
        await conferirSenha(
          '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2E$0000000000000000000000000000000',
          senha,
        );
        throw generico;
      }

      if (usuario.bloqueadoAte && usuario.bloqueadoAte > new Date()) {
        const min = Math.ceil((usuario.bloqueadoAte.getTime() - Date.now()) / 60000);
        throw new ErroApp(
          429,
          'CONTA_BLOQUEADA',
          `Muitas tentativas. Tente novamente em ${min} minuto(s).`,
        );
      }

      const ok = await conferirSenha(usuario.senhaHash, senha);

      if (!ok) {
        const falhas = usuario.falhasLogin + 1;
        const bloquear = falhas >= env.LOGIN_MAX_TENTATIVAS;
        await prisma.usuario.update({
          where: { id: usuario.id },
          data: {
            falhasLogin: bloquear ? 0 : falhas,
            bloqueadoAte: bloquear
              ? new Date(Date.now() + env.LOGIN_BLOQUEIO_MIN * 60_000)
              : null,
          },
        });
        req.log.warn({ email, falhas, bloquear }, 'tentativa de login falhou');
        throw generico;
      }

      const { accessToken, refreshToken } = await abrirSessao(req, usuario.id, {
        tenantId: usuario.tenantId,
        papel: usuario.papel,
        nome: usuario.nome,
      });

      await prisma.usuario.update({
        where: { id: usuario.id },
        data: { falhasLogin: 0, bloqueadoAte: null, ultimoLogin: new Date() },
      });

      req.log.info({ usuarioId: usuario.id, papel: usuario.papel }, 'login efetuado');

      rep.setCookie(COOKIE_RT, refreshToken, opcoesCookie());
      return rep.send({
        accessToken,
        ...(ehWeb(req.headers) ? {} : { refreshToken }),
        usuario: {
          id: usuario.id,
          nome: usuario.nome,
          email: usuario.email,
          papel: usuario.papel,
          cargo: usuario.cargo,
          tenant: { id: usuario.tenant.id, nome: usuario.tenant.nome, slug: usuario.tenant.slug },
        },
      });
    },
  );

  /**
   * Renovação com ROTAÇÃO: o refresh usado é revogado e um novo é emitido.
   * Se um token já usado voltar a aparecer, é sinal de roubo — derrubamos
   * todas as sessões daquele usuário.
   */
  app.post('/refresh', { config: { rateLimit: { max: 60, timeWindow: '5 minutes' } } }, async (req, rep) => {
    const corpo = refreshSchema.parse(req.body ?? {});
    const refreshToken = corpo.refreshToken ?? req.cookies[COOKIE_RT];
    if (!refreshToken) throw ErroNaoAutenticado('Sessão expirada. Entre novamente.');
    const tokenHash = hashRefreshToken(refreshToken);

    const sessao = await prisma.sessao.findUnique({
      where: { tokenHash },
      include: { usuario: { include: { tenant: true } } },
    });

    if (!sessao) throw ErroNaoAutenticado('Sessão inválida. Entre novamente.');

    if (sessao.revogadaEm) {
      req.log.error({ usuarioId: sessao.usuarioId }, 'refresh token reutilizado: revogando tudo');
      await prisma.sessao.updateMany({
        where: { usuarioId: sessao.usuarioId, revogadaEm: null },
        data: { revogadaEm: new Date() },
      });
      throw ErroNaoAutenticado('Sessão encerrada por segurança. Entre novamente.');
    }

    if (sessao.expiraEm < new Date()) {
      throw ErroNaoAutenticado('Sessão expirada. Entre novamente.');
    }
    if (!sessao.usuario.ativo || !sessao.usuario.tenant.ativo) {
      throw ErroNaoAutenticado('Usuário inativo.');
    }

    const novo = await abrirSessao(req, sessao.usuarioId, {
      tenantId: sessao.usuario.tenantId,
      papel: sessao.usuario.papel,
      nome: sessao.usuario.nome,
    });

    await prisma.sessao.update({
      where: { id: sessao.id },
      data: { revogadaEm: new Date(), substituiId: novo.sessaoId },
    });

    rep.setCookie(COOKIE_RT, novo.refreshToken, opcoesCookie());
    return rep.send({
      accessToken: novo.accessToken,
      ...(ehWeb(req.headers) ? {} : { refreshToken: novo.refreshToken }),
    });
  });

  app.post('/logout', { preHandler: [app.autenticar] }, async (req, rep) => {
    const body = z.object({ refreshToken: z.string().optional() }).parse(req.body ?? {});
    const token = body.refreshToken ?? req.cookies[COOKIE_RT];
    rep.clearCookie(COOKIE_RT, { path: '/api/v1/auth' });
    if (token) {
      await prisma.sessao.updateMany({
        where: { tokenHash: hashRefreshToken(token), revogadaEm: null },
        data: { revogadaEm: new Date() },
      });
    } else {
      await prisma.sessao.updateMany({
        where: { usuarioId: contexto(req).id, revogadaEm: null },
        data: { revogadaEm: new Date() },
      });
    }
    return rep.send({ ok: true });
  });

  app.get('/eu', { preHandler: [app.autenticar] }, async (req) => {
    const u = contexto(req);
    const usuario = await prisma.usuario.findFirst({
      where: { id: u.id, tenantId: u.tenantId, deletedAt: null },
      select: {
        id: true, nome: true, email: true, papel: true, cargo: true, telefone: true,
        registroCRQ: true, comissaoPct: true, ultimoLogin: true,
        tenant: { select: { id: true, nome: true, slug: true } },
      },
    });
    if (!usuario) throw ErroNaoAutenticado();
    return usuario;
  });

  app.post('/trocar-senha', { preHandler: [app.autenticar] }, async (req, rep) => {
    const { senhaAtual, novaSenha } = trocarSenhaSchema.parse(req.body);
    const u = contexto(req);

    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: u.id } });
    if (!(await conferirSenha(usuario.senhaHash, senhaAtual))) {
      throw ErroValidacao('Senha atual incorreta.');
    }
    if (await conferirSenha(usuario.senhaHash, novaSenha)) {
      throw ErroValidacao('A nova senha precisa ser diferente da atual.');
    }

    await prisma.usuario.update({
      where: { id: u.id },
      data: { senhaHash: await hashSenha(novaSenha) },
    });

    // Trocou a senha: derruba as outras sessões.
    await prisma.sessao.updateMany({
      where: { usuarioId: u.id, revogadaEm: null },
      data: { revogadaEm: new Date() },
    });

    await auditar(req, { acao: 'auth.trocar_senha', entidade: 'Usuario', entidadeId: u.id });
    return rep.send({ ok: true, mensagem: 'Senha alterada. Entre novamente.' });
  });
}

async function abrirSessao(
  req: { ip: string; headers: Record<string, unknown> },
  usuarioId: string,
  dados: { tenantId: string; papel: 'ADMIN' | 'OPERADOR' | 'RT' | 'TECNICO'; nome: string },
) {
  const accessToken = await assinarAccessToken({
    sub: usuarioId,
    tid: dados.tenantId,
    papel: dados.papel,
    nome: dados.nome,
  });

  const refreshToken = gerarRefreshToken();
  const sessao = await prisma.sessao.create({
    data: {
      usuarioId,
      tokenHash: hashRefreshToken(refreshToken),
      expiraEm: new Date(Date.now() + env.REFRESH_TTL_DIAS * 86_400_000),
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 250),
    },
  });

  return { accessToken, refreshToken, sessaoId: sessao.id };
}
