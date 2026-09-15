#!/usr/bin/env sh
# Backup diário do banco de produção. Uso: ./infra/backup.sh  (agendar no cron — ver docs/DEPLOY.md)
set -eu

DESTINO="${BACKUP_DIR:-/var/backups/ratinset}"
RETER_DIAS="${BACKUP_RETER_DIAS:-14}"
COMPOSE="docker compose -f docker-compose.prod.yml"
ARQUIVO="$DESTINO/ratinset-$(date +%F).sql.gz"

mkdir -p "$DESTINO"
chmod 700 "$DESTINO"          # o dump tem dados de clientes: só o dono do servidor lê

# pg_dump roda dentro do container: não precisa de senha nem de porta publicada.
$COMPOSE exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --clean --if-exists' \
  | gzip -9 > "$ARQUIVO.tmp"

# Dump vazio = falha silenciosa do pg_dump. Não sobrescreve o backup bom.
if [ ! -s "$ARQUIVO.tmp" ] || [ "$(gunzip -c "$ARQUIVO.tmp" | head -c 100 | wc -c)" -lt 50 ]; then
  rm -f "$ARQUIVO.tmp"
  echo "$(date -Is) ERRO: dump vazio — backup NÃO gerado" >&2
  exit 1
fi

mv "$ARQUIVO.tmp" "$ARQUIVO"
chmod 600 "$ARQUIVO"
find "$DESTINO" -name 'ratinset-*.sql.gz' -mtime +"$RETER_DIAS" -delete

echo "$(date -Is) ok: $ARQUIVO ($(du -h "$ARQUIVO" | cut -f1))"
