/**
 * Implantação inicial: cria a empresa (tenant), o primeiro administrador e o depósito.
 *
 * Uso em produção:
 *   docker compose -f docker-compose.prod.yml exec api \
 *     node dist/src/scripts/criar-empresa.js --empresa "Ratinset Desinsetizadora" \
 *       --slug ratinset --nome "DIVALDO CRUZ ROCHA JUNIOR" --email divaldo@ratinset.com.br
 *
 * A senha NÃO é passada por argumento (ficaria no histórico do terminal):
 * é gerada aleatoriamente e mostrada uma única vez. O administrador troca no primeiro acesso.
 */
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

function arg(nome: string) {
  const i = process.argv.indexOf(`--${nome}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v && !v.startsWith('--') ? v.trim() : undefined;
}

async function main() {
  const empresa = arg('empresa');
  const slug = arg('slug')?.toLowerCase();
  const nome = arg('nome');
  const email = arg('email')?.toLowerCase();

  if (!empresa || !slug || !nome || !email) {
    console.error('Uso: criar-empresa --empresa "<nome>" --slug <slug> --nome "<admin>" --email <email>');
    process.exit(1);
  }
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) {
    console.error('slug: use só letras minúsculas, números e hífen (3 a 40).');
    process.exit(1);
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('E-mail inválido.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const existente = await prisma.tenant.findUnique({ where: { slug }, include: { _count: { select: { usuarios: true } } } });
    if (existente && existente._count.usuarios > 0) {
      console.error(`A empresa "${slug}" já existe e tem usuários. Nada foi alterado.`);
      process.exit(1);
    }

    // 18 bytes → 24 caracteres base64url: forte e fácil de digitar uma vez.
    const senha = randomBytes(18).toString('base64url');
    const senhaHash = await argon2.hash(senha, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

    await prisma.$transaction(async (tx) => {
      const t = existente ?? (await tx.tenant.create({ data: { nome: empresa, slug } }));
      await tx.usuario.create({
        data: { tenantId: t.id, nome, email, senhaHash, papel: 'ADMIN', cargo: 'Administrador' },
      });
      await tx.centroEstoque.create({ data: { tenantId: t.id, nome: 'Depósito central', tipo: 'DEPOSITO' } });
    });

    console.log(`
  Empresa criada: ${empresa} (${slug})
  Administrador:  ${email}
  Senha inicial:  ${senha}

  Esta senha não será mostrada de novo. Entregue pessoalmente e troque no primeiro acesso.
`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('Falhou:', e instanceof Error ? e.message : e);
  process.exit(1);
});
