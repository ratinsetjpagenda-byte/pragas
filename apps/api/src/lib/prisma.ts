import { PrismaClient } from '@prisma/client';
import { ehProducao } from '../env.js';
import { logger } from './logger.js';

export const prisma = new PrismaClient({
  log: ehProducao
    ? [{ emit: 'event', level: 'warn' }, { emit: 'event', level: 'error' }]
    : [{ emit: 'event', level: 'warn' }, { emit: 'event', level: 'error' }],
});

prisma.$on('warn', (e) => logger.warn({ prisma: e.message }, 'prisma warn'));
prisma.$on('error', (e) => logger.error({ prisma: e.message }, 'prisma error'));

export async function desconectarPrisma() {
  await prisma.$disconnect();
}
