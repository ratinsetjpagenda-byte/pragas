# Ratinset — CRM de controle de pragas

Substitui o Benu. Carteira de clientes, contratos com cadência de visitas, agenda e
Ordem de Serviço, com app de campo em que o técnico **comprova a ida ao cliente**
lendo QR no local com GPS.

É um **CRM, não um ERP**: cuida do relacionamento com o cliente e da *prova* do
serviço executado. Estoque, produto aplicado e financeiro ficaram fora do escopo —
quem controla isso é o sistema contábil da empresa.

```
apps/api   → API (Node 22 · Fastify · Prisma · PostgreSQL 16 · Redis)
apps/web   → Frontend (React 19 · Vite · Tailwind 4) — escritório e app de campo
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
| App de campo | http://localhost:5173/campo (entre como técnico) |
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
>
> Para ver o fluxo completo de QR, entre como **gilson** e abra a OS das 11:00 do
> Supermercado Rede Norte. Sem câmera no computador, use "Etiqueta danificada?
> Digitar código": pontos `RAT-PT-00001` a `00004`. O GPS precisa estar perto de
> −7.1500, −34.8750.

O código em `apps/api/src` e `apps/web/src` recarrega sozinho ao salvar.

---

## O que o sistema faz

**Carteira** — cliente PF/PJ com múltiplos endereços, telefones e contatos. A busca
acha por nome, razão social, número do cliente, CPF/CNPJ e telefone (pelos dígitos,
ignorando máscara). Prospecto é separado de cliente ativo.

**Contratos** — vigência, gestor da conta e um **Plano de Ação** que define a cadência
de visitas (mensal a anual) e conta previstas × executadas. O botão "Gerar agenda"
cria as OS do mês a partir do plano.

**Agenda e OS** — agendamento com detecção de conflito de horário do técnico. O
Responsável Técnico da empresa entra sozinho em toda OS e é quem assina o certificado.

**Prova de presença** — o coração do sistema. O QR prova *qual* ponto; o GPS prova
*onde*. QR de outro endereço é recusado, e leitura fora do raio também. Etiqueta
danificada pode ser digitada, mas o GPS continua sendo conferido e a leitura fica
marcada como digitada — o relatório de presença conta as duas separadamente.

**Conclusão travada** — a OS só fecha com check-in feito, todos os pontos do local
lidos (quando o serviço tem pontos fixos) e assinatura do cliente desenhada na tela.

---

## Testes

Banco **separado**, em memória — os testes nunca tocam no banco de desenvolvimento.

```bash
cp .env.test.example .env.test
docker compose -f docker-compose.test.yml up -d
cd apps/api && npm install && npm test
```

41 testes cobrindo as regras que importam: GPS no check-in, QR de ponto (inclusive QR
de outro cliente e leitura longe do local), travas de fechamento da OS, a OS sem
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
