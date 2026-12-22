# Ratinset — CRM de controle de pragas

Agenda da operação ao lado do Benu ERP (lê as OS de lá), carteira de clientes e
Ordem de Serviço.

É um **CRM, não um ERP**: cuida do relacionamento com o cliente e da agenda.
Estoque, financeiro e a execução em campo (check-in, conclusão) ficam no Benu e
no app dele — a agenda daqui lê de lá.

```
apps/api   → API (Node 22 · Fastify · Prisma · PostgreSQL 16 · Redis)
apps/web   → Frontend (React 19 · Vite · Tailwind 4) — escritório
docs/      → Deploy, segurança e decisões pendentes com o cliente
infra/     → Backup do banco
ratinset.html → Protótipo aprovado na validação (referência visual)
```

---

## Desenvolvimento

Precisa de Docker Desktop aberto.

```bash
cp .env.example .env
docker compose up -d                                   # postgres, redis, api e web
docker compose exec api npx prisma migrate deploy      # cria as tabelas
docker compose exec api npx tsx prisma/seed.ts         # dados de exemplo
```

| O quê | Onde |
|---|---|
| Sistema (escritório) | http://localhost:5173 |
| Documentação da API | http://localhost:3333/docs |

**Usuários do seed** — senha de todos: `Ratinset@2026`

| Papel | E-mail |
|---|---|
| Administrador | divaldo@ratinset.com.br |
| Operador | jandouglas@ratinset.com.br |
| Responsável Técnico | alvaro@ratinset.com.br |
| Técnico | damiao@, gildivan@, **gilson@**, marcio@, telles@ratinset.com.br |

> As datas do seed são **relativas ao dia em que ele roda**: rode de novo para a
> agenda cair em hoje.

O código em `apps/api/src` e `apps/web/src` recarrega sozinho ao salvar.

---

## O que o sistema faz

**Carteira** — cliente PF/PJ com múltiplos endereços, telefones e contatos. A busca
acha por nome, razão social, número do cliente, CPF/CNPJ e telefone (pelos dígitos,
ignorando máscara). Prospecto é separado de cliente ativo.

**Leitura do Benu** — a agenda lê as OS do Benu a cada 15 min. OS do Benu é mudada
no Benu; aqui aparece com o selo "Benu" (ver docs/DEPLOY-RENDER.md, item 4b).

**Agenda e OS** — agendamento com detecção de conflito de horário do técnico. O
Responsável Técnico da empresa entra sozinho em toda OS e é quem assina o certificado.

**Execução** — check-in e conclusão são feitos no app do Benu e chegam na OS pela
leitura. O app de campo próprio (QR com GPS e assinatura) saiu em 22/12/2026.

---

## Testes

Banco **separado**, em memória — os testes nunca tocam no banco de desenvolvimento.

```bash
cp .env.test.example .env.test
docker compose -f docker-compose.test.yml up -d
cd apps/api && npm install && npm test
```

42 testes cobrindo as regras que importam: leitura do Benu (horário, remarcação,
cancelamento, OS do Benu travada aqui), conflito de horário no agendamento, a OS sem
dinheiro, RT automático, bloqueio contra força bruta, rotação de token, isolamento
entre empresas e CORS.

Checagem de tipos: `npm run typecheck` em `apps/api` e `apps/web`.

---

## Produção

Resumo abaixo. **Leia [docs/DEPLOY.md](docs/DEPLOY.md) antes** — HTTPS é obrigatório.

```bash
cp .env.production.example .env.production       # troque TODOS os <TROCAR>
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# primeira vez: cria a empresa e o administrador (a senha aparece uma única vez)
docker compose -f docker-compose.prod.yml exec api node dist/src/scripts/criar-empresa.js \
  --empresa "Ratinset Desinsetizadora" --slug ratinset \
  --nome "DIVALDO CRUZ ROCHA JUNIOR" --email divaldo@ratinset.com.br
```

As migrations rodam sozinhas a cada subida da API.

---

## Documentos

- [docs/DEPLOY.md](docs/DEPLOY.md) — servidor, HTTPS, segredos, backup, atualização
- [docs/SEGURANCA.md](docs/SEGURANCA.md) — o que protege o sistema e como foi verificado
- [docs/PENDENCIAS.md](docs/PENDENCIAS.md) — decisões do cliente que ainda mudam o código
- [docs/DECISOES_REUNIAO_2026-10-01.md](docs/DECISOES_REUNIAO_2026-10-01.md) — decisões da reunião de 01/10
