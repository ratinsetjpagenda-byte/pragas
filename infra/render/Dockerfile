# syntax=docker/dockerfile:1.7
# ─── Imagem de serviço único para o Render: a API entrega também o site ───
#
# No docker-compose são dois containers (nginx + API). No plano grátis do Render
# fica um só: site e API no mesmo endereço, que é o que o cookie SameSite=Strict
# exige, e só um serviço para "acordar" depois de ficar parado.
# Contexto do build: a raiz do repositório (ver render.yaml).

FROM node:22-bookworm-slim AS base
# openssl: exigido pelo Prisma. ca-certificates: TLS para o banco gerenciado.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ── Frontend
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
# Mesmo endereço da API: caminho relativo.
ENV VITE_API_URL=/api/v1
RUN npm run build

# ── API
FROM base AS api
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/api/ ./
RUN npx prisma generate && npm run build \
    && npm prune --omit=dev

# ── Runtime
FROM base AS prod
ENV NODE_ENV=production
# Usuário sem privilégio: se a aplicação for comprometida, o invasor não é root no container.
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app

COPY --from=api --chown=app:app /app/node_modules ./node_modules
COPY --from=api --chown=app:app /app/dist ./dist
COPY --from=api --chown=app:app /app/prisma ./prisma
COPY --from=api --chown=app:app /app/package.json ./package.json
COPY --from=web --chown=app:app /web/dist ./web

USER app
ENV HOME=/tmp
ENV WEB_DIR=/app/web
# O Render informa a porta pela variável PORT; 3333 é só o padrão local.
EXPOSE 3333

# Aplica as migrations pendentes e sobe. Migration é idempotente: rodar de novo não faz nada.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/src/server.js"]
