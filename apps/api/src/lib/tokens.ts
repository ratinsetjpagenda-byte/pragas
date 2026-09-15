import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../env.js';
import type { Papel } from '@prisma/client';

const segredo = new TextEncoder().encode(env.JWT_SECRET);

export interface PayloadToken {
  sub: string; // usuarioId
  tid: string; // tenantId
  papel: Papel;
  nome: string;
}

/**
 * argon2id é o padrão recomendado atual para senha. Os parâmetros abaixo
 * seguem a faixa sugerida pela OWASP (19 MiB, 2 iterações, paralelismo 1).
 */
export const hashSenha = (senha: string) =>
  argon2.hash(senha, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

export async function conferirSenha(hash: string, senha: string) {
  try {
    return await argon2.verify(hash, senha);
  } catch {
    return false; // hash corrompido não deve derrubar o login
  }
}

export async function assinarAccessToken(p: PayloadToken) {
  return new SignJWT({ tid: p.tid, papel: p.papel, nome: p.nome })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(p.sub)
    .setIssuedAt()
    .setIssuer('ratinset')
    .setAudience('ratinset-app')
    .setExpirationTime(env.JWT_ACCESS_TTL)
    .sign(segredo);
}

export async function verificarAccessToken(token: string): Promise<PayloadToken> {
  const { payload } = await jwtVerify(token, segredo, {
    issuer: 'ratinset',
    audience: 'ratinset-app',
  });
  return {
    sub: String(payload.sub),
    tid: String(payload.tid),
    papel: payload.papel as Papel,
    nome: String(payload.nome ?? ''),
  };
}

/**
 * Refresh token: valor aleatório de 256 bits entregue ao cliente,
 * mas no banco guardamos só o SHA-256. Quem ler o banco não consegue se passar por ninguém.
 */
export const gerarRefreshToken = () => randomBytes(32).toString('base64url');
export const hashRefreshToken = (t: string) => createHash('sha256').update(t).digest('hex');
