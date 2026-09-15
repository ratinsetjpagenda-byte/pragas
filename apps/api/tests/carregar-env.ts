import { config } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ESM não tem __dirname.
const aqui = fileURLToPath(new URL('.', import.meta.url));

// .env.test fica na raiz do monorepo. override: garante que nunca rodamos contra o banco de dev.
config({ path: resolve(aqui, '../../../.env.test'), override: true });

if (!process.env.DATABASE_URL?.includes('ratinset_test')) {
  throw new Error('Os testes só rodam contra o banco ratinset_test. Confira o .env.test.');
}
