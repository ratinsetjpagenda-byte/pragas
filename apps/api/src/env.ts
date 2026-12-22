import 'dotenv/config';
import { z } from 'zod';

/**
 * Toda variável de ambiente passa por aqui. Se faltar algo ou vier errado,
 * o processo morre na subida com mensagem clara — nunca em produção às 3h da manhã.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().optional(),

  // Segredos: exigimos tamanho mínimo real. 32 chars aleatórios, no mínimo.
  JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa de pelo menos 32 caracteres'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(30),

  // No Render, sem configurar nada, vale o endereço público do próprio serviço.
  CORS_ORIGINS: z.string().default(process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173'),
  // Redes das quais aceitamos X-Forwarded-For (sintaxe do proxy-addr).
  // Um número ("1", "2") quer dizer quantos proxies confiar — é o caso do Render,
  // onde o IP do balanceador não é fixo e não dá para listar a rede.
  TRUST_PROXY: z
    .string()
    .default('loopback,uniquelocal')
    .transform((v) => (/^\d+$/.test(v) ? Number(v) : v)),
  // Pasta com o build do frontend. Definida, a própria API entrega o site
  // (serviço único no Render). Vazia, quem entrega o site é o nginx.
  WEB_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_JANELA: z.string().default('1 minute'),
  LOGIN_MAX_TENTATIVAS: z.coerce.number().int().positive().default(5),
  // Limite por IP no endpoint de login (janela de 5 min). Contra força bruta distribuída entre contas.
  LOGIN_RATE_MAX: z.coerce.number().int().positive().default(10),
  LOGIN_BLOQUEIO_MIN: z.coerce.number().int().positive().default(15),

  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(1_048_576), // 1 MB

  // Raio em metros em que a leitura do QR é aceita. GPS de celular erra 10–50 m;
  // em galpão e subsolo pode passar de 100 m. 300 m é folgado sem abrir brecha.
  GEOFENCE_METROS: z.coerce.number().int().positive().default(300),
  // Sem sinal de GPS: bloquear ou só registrar? 'bloquear' é o mais seguro.
  GEOFENCE_SEM_GPS: z.enum(['bloquear', 'registrar']).default('registrar'),
  SEED_SENHA_PADRAO: z.string().min(8).default('Ratinset@2026'),

  EXPOR_DOCS: z.coerce.boolean().default(true),

  // Leitura das OS do Benu ERP. Sem token, a integração fica desligada.
  // O token é a "Chave Integração de API" de um funcionário (vale até trocar a senha dele).
  BENU_TOKEN: z.string().min(20).optional(),
  BENU_EMPRESA: z.string().default('ratinset'), // slug da empresa que recebe as OS
  BENU_URL: z.string().url().default('https://www.benuerp.com.br/new/servicos'),
  BENU_INTERVALO_MIN: z.coerce.number().int().min(5).default(15),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const problemas = parsed.error.issues
    .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
    .join('\n');
  // Sem logger ainda: isso acontece antes de tudo.
  console.error(`\n[env] Configuração inválida:\n${problemas}\n`);
  process.exit(1);
}

export const env = parsed.data;

export const ehProducao = env.NODE_ENV === 'production';
export const ehTeste = env.NODE_ENV === 'test';

export const origensPermitidas = env.CORS_ORIGINS.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

/**
 * Em produção o segredo padrão do repositório não pode passar.
 * É o erro mais comum e mais caro em deploy apressado.
 */
// Inclui os valores dos arquivos .example: copiar o .env de desenvolvimento para produção é o erro mais provável.
const SEGREDOS_PROIBIDOS = ['dev-segredo-local', 'teste-segredo', 'troque-este-segredo', 'changeme', 'secret', '<TROCAR'];
if (ehProducao && SEGREDOS_PROIBIDOS.some((s) => env.JWT_SECRET.includes(s))) {
  console.error('\n[env] JWT_SECRET ainda é o valor de exemplo. Gere um novo antes de subir em produção.\n');
  process.exit(1);
}
