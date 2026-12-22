# Deploy no Render — fase de teste (plano grátis)

O cliente quer usar o sistema de graça por um tempo, para se acostumar, antes de pagar
servidor e domínio. Este é o caminho para isso. O deploy definitivo em VPS continua
descrito no [DEPLOY.md](DEPLOY.md).

Tudo fica nas contas da Ratinset: GitHub, Render e, depois, o domínio.

## Como fica montado

Um serviço só, `ratinset`, mais um banco Postgres. A própria API entrega também o site.
No docker-compose quem faz isso é o nginx, mas no Render precisa ser assim, porque:

- o login usa cookie `SameSite=Strict`, que exige site e API no mesmo endereço;
- no plano grátis o serviço dorme quando ninguém usa. Com um serviço só, o primeiro
  acesso acorda uma coisa, não duas em sequência.

Arquivos: [render.yaml](../render.yaml) cria o serviço e o banco;
[infra/render/Dockerfile](../infra/render/Dockerfile) monta a imagem.
O Redis fica de fora: sem ele, o limite de tentativas de login fica na memória, o que
basta para um servidor só.

## Limites do plano grátis

| | O que acontece | Quando importa |
|---|---|---|
| Serviço dorme | Após 15 min sem acesso. O próximo acesso leva cerca de 1 minuto. | Avise a equipe: a primeira tela do dia demora. |
| **Banco expira** | **30 dias depois de criado**, o banco grátis para de funcionar e depois é apagado. | **Antes do dia 30, faça o upgrade do banco** (passo 6). O upgrade mantém todos os dados. |
| Sem backup | O banco grátis não tem backup. | Não trate os dados do teste como definitivos até o upgrade. |

## 1. Código no GitHub da Ratinset

O repositório fica na conta da Ratinset, privado. A branch `main` é a que vai para o ar:
cada push nela faz um deploy novo, sozinho.

## 2. Criar tudo no Render

1. Entre em render.com com a conta da Ratinset.
2. **New > Blueprint**, conecte o GitHub da Ratinset e escolha o repositório.
3. O Render lê o `render.yaml` e mostra o que vai criar: o serviço `ratinset` e o banco
   `ratinset-db`, os dois no plano **Free**. Confirme em **Apply**.
4. O primeiro build leva de 5 a 10 minutos. Acompanhe em **ratinset > Logs**.
   Quando aparecer `Server listening`, o sistema está no ar.
5. O endereço fica no topo da página do serviço, algo como `https://ratinset.onrender.com`.

Ao abrir o endereço, a tela de login deve aparecer. Ainda não há usuário: é o próximo passo.

## 3. Criar a empresa e o primeiro administrador

No plano grátis não há terminal no servidor, então o script roda **do seu computador**,
apontando para o banco do Render.

1. No Render: **ratinset-db > Connect > External**, copie a **External Database URL**.
2. No PowerShell, na pasta do projeto:

```powershell
cd apps\api
$env:DATABASE_URL = "COLE_A_EXTERNAL_DATABASE_URL_AQUI?sslmode=require"
npx tsx src/scripts/criar-empresa.ts --empresa "Ratinset Desinsetizadora" --slug ratinset --nome "NOME DO ADMINISTRADOR" --email email@doadmin.com.br
Remove-Item Env:DATABASE_URL
```

A senha inicial aparece **uma única vez**. Entregue pessoalmente. No primeiro acesso, o
administrador usa **Trocar senha** e depois cadastra a equipe em **Equipe e acessos**.

O `Remove-Item` no fim tira o endereço do banco do terminal. Sem ele, qualquer comando
seguinte nesse terminal mexeria no banco de produção.

## 4. Conferir o IP

O limite de tentativas de login conta por IP. Se a API enxergar o IP de um proxy em vez
do IP de quem acessa, todo mundo divide o mesmo limite: com 10 técnicos logando de manhã,
o login trava.

Na frente da API há três proxies: a Cloudflare e dois do Render. Por isso `TRUST_PROXY=3`.
Conferido em 22/12/2026:

| `TRUST_PROXY` | IP que a API viu |
|---|---|
| 1 | `10.x`, proxy interno do Render |
| 2 | `172.6x/172.7x`, Cloudflare |
| 3 | o IP real, mesmo com `X-Forwarded-For: 6.6.6.6, 7.7.7.7` forjado |

Para conferir de novo, por exemplo depois de mudar o domínio:

```bash
curl -H "X-Forwarded-For: 6.6.6.6" "https://ENDERECO/health?teste-ip=1"
```

Em **Logs**, procure `teste-ip`. O `remoteAddress` tem que ser o seu IP
(https://meuip.com.br), nunca `6.6.6.6` nem um `10.x` ou `172.x`.

## 4b. Ligar a leitura do Benu

A agenda lê as OS do Benu sozinha (a cada 15 min e sempre que o serviço acorda).
Sem a chave, fica desligada e o resto funciona normal.

1. No Benu: RH > Cadastros > Funcionários > (funcionário) > aba Básico > **Chave Integração de API**.
   Só aparece para o próprio funcionário, com perfil de acesso total.
2. No Render: serviço `ratinset` > **Environment** > *Add Environment Variable*:
   `BENU_TOKEN` = a chave inteira. Salvar (o serviço reinicia).
3. Na agenda, como administrador, aparece **Benu: lido às HH:MM ↻**. Clicar lê na hora.

A chave vale até a senha daquele funcionário mudar. Trocou a senha → gerar a
chave nova e substituir o `BENU_TOKEN`. Se o selo ficar **⚠**, passe o mouse:
"recusou a chave" é exatamente isso.

Como funciona: OS que veio do Benu é do Benu. Data, técnico, check-in e
cancelamento são feitos lá; aqui ela aparece com o selo "Benu" e não pode
ser arrastada nem cancelada. Clientes, endereços e técnicos que não existem
aqui são criados na primeira leitura (técnico novo fica sem acesso até o
admin trocar e-mail e senha em Equipe).

## 5. Quando o cliente decidir pagar: domínio

1. Registre o domínio no Registro.br, no CNPJ da Ratinset.
2. No Render: **ratinset > Settings > Custom Domains**, adicione o domínio. O Render mostra
   o registro de DNS para criar no Registro.br. O certificado HTTPS sai sozinho.
3. Em **ratinset > Environment**, crie `CORS_ORIGINS` com o endereço novo, com `https://`.
4. Refaça a conferência do IP (passo 4) pelo domínio novo. O caminho até a API pode mudar.

## 6. Quando o cliente decidir pagar: planos

- **Banco, antes do dia 30:** **ratinset-db > Info > Update**, escolha um plano pago.
  Os dados continuam lá, e o banco passa a ter backup diário.
- **Serviço:** **ratinset > Settings > Instance Type**, escolha um plano pago.
  Ele para de dormir.
- Atualize o `plan:` no `render.yaml` para o mesmo plano escolhido. Senão, o próximo
  sync do Blueprint tenta voltar para o grátis.
