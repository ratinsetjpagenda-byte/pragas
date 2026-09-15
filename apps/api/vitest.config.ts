import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Carrega .env.test ANTES de qualquer import da aplicação.
    setupFiles: ['./tests/carregar-env.ts'],
    // Recria o banco de teste do zero uma vez por rodada.
    globalSetup: ['./tests/preparar-banco.ts'],
    hookTimeout: 60_000,
    testTimeout: 30_000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } }, // um banco compartilhado: sem corrida entre arquivos
    sequence: { concurrent: false },
  },
});
