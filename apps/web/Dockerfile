# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund

# ── Desenvolvimento com hot reload (docker-compose.yml)
FROM deps AS dev
COPY . .
ENV API_PROXY=http://api:3333
EXPOSE 5173
CMD ["npm", "run", "dev"]

# ── Build
FROM deps AS build
COPY . .
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ── Produção: só os arquivos estáticos + nginx sem root
FROM nginxinc/nginx-unprivileged:1.27-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY proxy_api.conf /etc/nginx/proxy_api.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
