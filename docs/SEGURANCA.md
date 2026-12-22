# Segurança

O que protege o sistema, onde está no código e como foi verificado.
Cada item marcado ✅ tem teste automatizado (`apps/api/tests`) ou foi conferido na stack de produção.

## Acesso e sessão

| Proteção | Como | Verificado |
|---|---|---|
| Senha com **argon2id** (parâmetros OWASP) | `lib/tokens.ts` | ✅ hash nunca aparece em resposta |
| Mesma mensagem para e-mail inexistente e senha errada | não revela quem tem conta | ✅ teste |
| **Bloqueio da conta** após 5 senhas erradas, por 15 min — nem a senha certa entra | `auth/rotas.ts` | ✅ teste |
| **Rate limit** do login por IP (10 a cada 5 min), além do limite global | API + nginx | ✅ teste e manual |
| Token de acesso de **15 min**, só na memória da aba | `web/lib/api.ts` | ✅ teste de navegador: nada no storage |
| Refresh token em **cookie `HttpOnly; Secure; SameSite=Strict`**, restrito a `/api/v1/auth` | JavaScript não lê, outro site não dispara | ✅ conferido em produção |
| **Rotação do refresh token** com detecção de roubo: token reutilizado derruba todas as sessões | `auth/rotas.ts` | ✅ teste |
| Trocar senha, desativar usuário ou redefinir senha encerra as sessões | | ✅ |
| Não dá para remover o último administrador | `equipe/rotas.ts` | ✅ teste |

## Autorização e isolamento

| Proteção | Verificado |
|---|---|
| 4 papéis fixos checados **na API** em cada rota. O menu do frontend só esconde — quem protege é a API. | ✅ teste por papel |
| Técnico só enxerga as próprias OS; nas dos outros recebe **404**, não 403 (não confirma que existe) | ✅ teste |
| Técnico não recebe valores nem parcelas — nem na consulta, nem nas respostas das ações | ✅ teste de regressão |
| **Multi-tenant:** o id da empresa vem sempre do token, nunca do que o cliente envia. Toda consulta filtra por ele. | ✅ usuário de outra empresa não vê nada |
| Referências recebidas (cliente, endereço, técnico) são conferidas como sendo da mesma empresa antes de gravar | ✅ |

## Localização dos endereços

| Proteção | Verificado |
|---|---|
| Coordenadas do endereço só podem ser definidas pelo **escritório** e toda alteração é auditada | ✅ teste |

A prova de presença em campo (QR com GPS, assinatura) saiu junto com o app de campo
em 22/12/2026: a execução é registrada no app do Benu.

## Borda e infraestrutura

| Proteção | Verificado |
|---|---|
| Cabeçalhos: CSP só com scripts do próprio domínio, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (câmera e GPS bloqueados: o site não usa) | ✅ produção |
| nginx não anuncia versão; `.env`, `.git` e arquivos ocultos bloqueados | ✅ 403 |
| `X-Forwarded-For` **sobrescrito** pelo nginx e só aceito de rede interna — cliente não falsifica IP para fugir do rate limit | ✅ |
| Banco, Redis e API **sem porta publicada** em produção | ✅ inacessíveis de fora |
| Containers sem root, filesystem só-leitura, `no-new-privileges`, `cap_drop: ALL` | ✅ |
| Origem fora da lista de CORS não recebe cabeçalho (e não gera erro 500) | ✅ teste |
| Limite de tamanho do corpo (1 MB) e timeouts no nginx | configurado |
| A API **recusa subir em produção** com o segredo de exemplo | ✅ conferido |

## Dados e logs

| Proteção | Verificado |
|---|---|
| Toda entrada validada com **zod** antes de tocar no banco; Prisma usa consultas parametrizadas | ✅ |
| CPF/CNPJ validados pelos dígitos verificadores | ✅ teste |
| Erro interno não devolve SQL, stack ou nome de coluna — só mensagem e código para o suporte | ✅ teste |
| Senha, token, cookie e hash **redigidos** antes de chegar ao log | ✅ zero ocorrências da senha no log de produção |
| `x-request-id` vindo de fora só é aceito com formato de id (impede injetar linhas falsas no log) | ✅ teste |
| Auditoria de ações sensíveis: agendamento, reagendamento, cancelamento, confirmação, coordenadas, equipe, leitura do Benu | ✅ |
| Dinheiro em centavos e quantidades em centésimos — sem erro de arredondamento de float | |
| Nada de negócio é apagado de verdade (soft delete) | |
| Backup diário com checagem de dump vazio | ✅ restaurado e conferido |

## O que ainda NÃO existe

Não é para esconder — é a lista do que fazer antes de crescer:

- **Autenticação em dois fatores** para administrador.
- **Varredura de dependências** automática (Dependabot / `npm audit` em CI) e **CI** rodando os testes a cada push.
- **Teste de invasão** por terceiro.
- **Upload de fotos** ainda não implementado — quando for, precisa de validação de tipo real do arquivo, limite de tamanho e armazenamento fora do container.
- **Cofre de segredos**: hoje ficam no `.env.production` do servidor (com `chmod 600`).
- **Monitoramento e alerta** (erro 500, disco, backup que falhou) — os logs existem, ninguém é avisado.
- **LGPD**: política de retenção, exportação e exclusão de dados de cliente a pedido.
