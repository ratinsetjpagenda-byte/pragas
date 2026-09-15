# syntax=docker/dockerfile:1.7
# ─── Imagem da API em 3 estágios: dependências → build → runtime enxuto ───

FROM node:22-bookworm-slim AS base
# openssl: exigido pelo Prisma. ca-certificates: TLS para o banco gerenciado.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ── Dependências (camada cacheada: só refaz se package*.json mudar)
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund

# ── Build
FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build \
    && npm prune --omit=dev

# ── Desenvolvimento (usado pelo docker-compose.yml com hot reload)
FROM deps AS dev
COPY . .
RUN npx prisma generate
ENV NODE_ENV=development
EXPOSE 3333
CMD ["npm", "run", "dev"]

# ── Runtime de produção
FROM base AS prod
ENV NODE_ENV=production
# Usuário sem privilégio: se a aplicação for comprometida, o invasor não é root no container.
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app

COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/package.json ./package.json

USER app
EXPOSE 3333

HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3333/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# O container roda com filesystem só-leitura: HOME em /tmp e binário do prisma
# chamado direto (npx tentaria gravar cache e falharia).
ENV HOME=/tmp

# Aplica as migrations pendentes e sobe. Migration é idempotente: rodar de novo não faz nada.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/src/server.js"]
