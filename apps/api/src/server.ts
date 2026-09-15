import { env } from './env.js';
import { criarApp } from './app.js';
import { logger } from './lib/logger.js';
import { desconectarPrisma } from './lib/prisma.js';

async function iniciar() {
  const app = await criarApp();

  /**
   * Desligamento gracioso: ao receber SIGTERM (deploy, restart do container),
   * para de aceitar conexões, termina as requisições em andamento e fecha o banco.
   * Sem isso, uma OS sendo concluída no meio do deploy pode ficar pela metade.
   */
  let encerrando = false;
  const encerrar = async (sinal: string) => {
    if (encerrando) return;
    encerrando = true;
    logger.info({ sinal }, 'encerrando');
    const forcar = setTimeout(() => {
      logger.error('encerramento demorou demais; forçando saída');
      process.exit(1);
    }, 15_000);
    forcar.unref();
    try {
      await app.close();
      await desconectarPrisma();
      logger.info('encerrado');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'erro ao encerrar');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void encerrar('SIGTERM'));
  process.on('SIGINT', () => void encerrar('SIGINT'));
  process.on('unhandledRejection', (err) => logger.error({ err }, 'promise rejeitada sem tratamento'));
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'exceção não capturada');
    void encerrar('uncaughtException');
  });

  await app.listen({ port: env.PORT, host: env.HOST });
}

iniciar().catch((err) => {
  logger.fatal({ err }, 'falha ao iniciar a API');
  process.exit(1);
});
