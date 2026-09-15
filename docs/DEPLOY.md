# Deploy em produção

## 1. Servidor

Um VPS Linux com Docker basta para a Ratinset: **2 vCPU, 4 GB de RAM, 40 GB de disco**.
Libere só as portas 22 (SSH), 80 e 443 no firewall. Banco, Redis e API não publicam porta — ficam na rede interna do Docker.

## 2. HTTPS é obrigatório

Não é detalhe: sem HTTPS o sistema **não funciona**.

- O cookie de sessão é `Secure` em produção — o navegador não o guarda em HTTP, e o usuário é deslogado a cada recarga.
- A **câmera** (leitura de QR) e a **localização** (prova de presença) só são liberadas pelo navegador em HTTPS.

Caminho mais simples: **Caddy** na frente, que emite e renova o certificado sozinho.

```
# /etc/caddy/Caddyfile
app.ratinset.com.br {
    reverse_proxy 127.0.0.1:80
}
```

Com o Caddy na frente, altere no `docker-compose.prod.yml` a porta do `web` para `"127.0.0.1:80:8080"`
(só o Caddy acessa) e ative o HSTS descomentando a linha em `apps/web/nginx.conf`.

## 3. Segredos

```bash
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -base64 48     # rode uma vez para cada segredo
```

| Variável | O que colocar |
|---|---|
| `POSTGRES_PASSWORD` e a senha dentro de `DATABASE_URL` | a mesma senha forte |
| `REDIS_PASSWORD` e a senha dentro de `REDIS_URL` | a mesma senha forte |
| `JWT_SECRET` | segredo aleatório de 48+ caracteres. **A API recusa subir com o valor de exemplo.** |
| `CORS_ORIGINS` | o domínio real, com `https://` |
| `ASAAS_WEBHOOK_TOKEN` | o mesmo token configurado no painel do Asaas |

Nunca coloque o `.env.production` no git (o `.gitignore` já bloqueia).
Trocar o `JWT_SECRET` desloga todo mundo — é o procedimento de emergência se houver suspeita de vazamento.

## 4. Primeira subida

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml ps          # todos devem ficar "healthy"

docker compose -f docker-compose.prod.yml exec api node dist/src/scripts/criar-empresa.js \
  --empresa "Ratinset Desinsetizadora" --slug ratinset \
  --nome "DIVALDO CRUZ ROCHA JUNIOR" --email divaldo@ratinset.com.br
```

A senha inicial é gerada e aparece **uma única vez**. Entregue pessoalmente. No primeiro acesso,
o administrador usa **Trocar senha** (menu lateral) e depois cadastra a equipe em **Equipe e acessos**.
Cada técnico cadastrado ganha automaticamente o seu veículo de estoque.

O script recusa rodar de novo para uma empresa que já tem usuários.

## 5. Backup — configure no mesmo dia

```bash
chmod +x infra/backup.sh
crontab -e
# todo dia às 03:00
0 3 * * * cd /opt/ratinset && ./infra/backup.sh >> /var/log/ratinset-backup.log 2>&1
```

O script guarda 14 dias em `/var/backups/ratinset`. **Isso não é suficiente sozinho:** copie a pasta para
fora do servidor (outro provedor, S3, Backblaze). Backup que mora no mesmo disco some junto com ele.

**Teste a restauração pelo menos uma vez** — backup nunca restaurado não é backup:

```bash
gunzip -c /var/backups/ratinset/ratinset-AAAA-MM-DD.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T postgres psql -U ratinset -d ratinset
```

## 6. Logs

A API grava JSON estruturado (um evento por linha), com rotação automática (10 arquivos de 20 MB).

```bash
docker compose -f docker-compose.prod.yml logs -f api
docker compose -f docker-compose.prod.yml logs api | grep '"level":50'     # só erros
```

Todo erro mostrado ao usuário traz um **código para o suporte** (o `requestId`).
Com ele, `grep <código>` no log encontra exatamente o que aconteceu naquela requisição.
Senhas, tokens e cookies são redigidos antes de chegar ao log.

## 7. Atualizar

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

As migrations pendentes são aplicadas na subida da API. A API encerra as requisições em andamento
antes de desligar, então uma OS sendo concluída durante o deploy não fica pela metade.
**Faça backup antes de atualizar** quando a versão trouxer migration nova.
