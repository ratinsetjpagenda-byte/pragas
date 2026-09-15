import { execSync } from 'node:child_process';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ESM não tem __dirname.
const aqui = fileURLToPath(new URL('.', import.meta.url));

/**
 * Roda uma vez antes da suíte.
 *
 * Não usamos `prisma migrate reset` (apaga o banco inteiro). O banco de teste
 * já nasce vazio no container em memória; aqui só aplicamos as migrations
 * pendentes (não-destrutivo) e o seed recria o tenant de teste do zero.
 */
export default function setup() {
  config({ path: resolve(aqui, '../../../.env.test'), override: true });
  if (!process.env.DATABASE_URL?.includes('ratinset_test')) {
    throw new Error('Recusado: DATABASE_URL não aponta para ratinset_test.');
  }
  const opts = { stdio: 'pipe' as const, env: process.env, cwd: resolve(aqui, '..') };
  execSync('npx prisma migrate deploy', opts);
  execSync('npx tsx prisma/seed.ts', opts);
}
