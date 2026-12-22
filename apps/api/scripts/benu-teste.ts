/**
 * Teste de leitura da API do Benu — descobre o que o retornoRelatorioOS devolve.
 *
 * O swagger do Benu documenta o filtro desse endpoint, mas declara como resposta
 * o mesmo DTO do filtro. Ou seja: não sabemos quais campos vêm em cada OS. Este
 * script faz a chamada de verdade e lista os campos encontrados.
 *
 * Só LÊ. Nenhuma chamada aqui cria, altera ou apaga nada no Benu.
 *
 * Uso (dentro de apps/api):
 *   1. coloque BENU_TOKEN=<token> no .env da raiz do projeto
 *   2. npm run benu:teste            → próximos 30 dias
 *      npm run benu:teste -- 60      → próximos 60 dias
 *
 * A resposta bruta fica em apps/api/.benu-teste/ (fora do git: tem dado de cliente).
 */
import { config } from 'dotenv';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const BASE_URL = process.env.BENU_URL ?? 'https://www.benuerp.com.br';
const ENDPOINT = '/new/servicos/servicosOperacionais/retornoRelatorioOS';
const PASTA_SAIDA = fileURLToPath(new URL('../.benu-teste/', import.meta.url));

// O Benu recebe datas como 31/12/2025.
function dataBenu(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function somaDias(d: Date, dias: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + dias);
  return r;
}

type Tentativa = { nome: string; corpo: Record<string, unknown> };

async function consulta(token: string, corpo: Record<string, unknown>) {
  const inicio = Date.now();
  const res = await fetch(BASE_URL + ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(corpo),
  });
  const texto = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(texto);
  } catch {
    // resposta não-JSON (página de login, erro HTML...) — mostramos o texto cru
  }
  return { status: res.status, ms: Date.now() - inicio, texto, json };
}

// A lista de OS pode vir solta ou dentro de um objeto ({ dados: [...] }, por exemplo).
function achaLista(json: unknown): { caminho: string; itens: unknown[] } | null {
  if (Array.isArray(json)) return { caminho: '(raiz)', itens: json };
  if (json && typeof json === 'object') {
    for (const [chave, valor] of Object.entries(json)) {
      if (Array.isArray(valor)) return { caminho: chave, itens: valor };
    }
  }
  return null;
}

// Junta os campos de todas as OS, com o tipo e um exemplo de valor.
// Objetos aninhados viram "endereco.cidade"; listas viram "pragas[]".
function mapeiaCampos(itens: unknown[]) {
  const campos = new Map<string, { tipos: Set<string>; exemplo: string; presentes: number }>();

  function visita(valor: unknown, caminho: string) {
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      for (const [k, v] of Object.entries(valor)) visita(v, caminho ? `${caminho}.${k}` : k);
      return;
    }
    if (Array.isArray(valor)) {
      registra(`${caminho}[]`, valor);
      for (const item of valor.slice(0, 3)) {
        if (item && typeof item === 'object') visita(item, `${caminho}[]`);
      }
      return;
    }
    registra(caminho, valor);
  }

  function registra(caminho: string, valor: unknown) {
    const tipo = valor === null ? 'null' : Array.isArray(valor) ? `lista(${valor.length})` : typeof valor;
    const atual = campos.get(caminho) ?? { tipos: new Set<string>(), exemplo: '', presentes: 0 };
    atual.tipos.add(tipo);
    atual.presentes++;
    if (!atual.exemplo && valor !== null && valor !== '' && !Array.isArray(valor)) {
      atual.exemplo = String(valor).slice(0, 40);
    }
    campos.set(caminho, atual);
  }

  for (const item of itens) visita(item, '');
  return campos;
}

async function main() {
  const token = process.env.BENU_TOKEN?.trim();
  if (!token) {
    console.error('Falta o BENU_TOKEN no .env da raiz do projeto.');
    process.exit(1);
  }

  const dias = Number(process.argv[2] ?? 30);
  const hoje = new Date();
  const fim = somaDias(hoje, dias);

  // Não sabemos se dtInicio/dtFim filtram pela data da OS ou pela data da venda.
  // Por isso testamos duas formas e comparamos quantas OS cada uma devolve.
  const tentativas: Tentativa[] = [
    {
      nome: 'A — só dtInicio/dtFim na janela',
      corpo: { dtInicio: dataBenu(hoje), dtFim: dataBenu(fim) },
    },
    {
      nome: 'B — dtInicio/dtFim amplos + dtAgendamento na janela',
      corpo: {
        dtInicio: dataBenu(somaDias(hoje, -730)),
        dtFim: dataBenu(somaDias(hoje, 365)),
        dtAgendamentoInicio: dataBenu(hoje),
        dtAgendamentoFim: dataBenu(fim),
      },
    },
  ];

  await mkdir(PASTA_SAIDA, { recursive: true });
  console.log(`Benu: ${BASE_URL}${ENDPOINT}`);
  console.log(`Janela: ${dataBenu(hoje)} até ${dataBenu(fim)} (${dias} dias)\n`);

  for (const [i, t] of tentativas.entries()) {
    console.log(`━━━ Tentativa ${t.nome}`);
    console.log(`Corpo: ${JSON.stringify(t.corpo)}`);

    const r = await consulta(token, t.corpo);
    const arquivo = `${PASTA_SAIDA}resposta-${i === 0 ? 'A' : 'B'}.${r.json === undefined ? 'txt' : 'json'}`;
    await writeFile(arquivo, r.json === undefined ? r.texto : JSON.stringify(r.json, null, 2));

    console.log(`HTTP ${r.status} em ${r.ms} ms — resposta salva em ${arquivo}`);

    if (r.status === 401 || r.status === 403) {
      // A chave do Benu muda quando a senha do funcionário é trocada.
      console.log('→ Chave recusada. Confira se copiou inteira e se a senha do funcionário não foi trocada.\n');
      continue;
    }
    if (r.json === undefined) {
      console.log(`→ A resposta não é JSON. Início: ${r.texto.slice(0, 200).replace(/\s+/g, ' ')}\n`);
      continue;
    }

    const lista = achaLista(r.json);
    if (!lista) {
      console.log('→ Não achei uma lista de OS na resposta. Confira o arquivo salvo.\n');
      continue;
    }

    console.log(`→ ${lista.itens.length} OS encontradas (lista em: ${lista.caminho})`);
    if (lista.itens.length === 0) {
      console.log('');
      continue;
    }

    const campos = mapeiaCampos(lista.itens);
    console.log(`→ ${campos.size} campos:\n`);
    const largura = Math.max(...[...campos.keys()].map((k) => k.length));
    for (const [nome, info] of [...campos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const cobertura = `${info.presentes}/${lista.itens.length}`.padStart(9);
      console.log(`  ${nome.padEnd(largura)}  ${cobertura}  ${[...info.tipos].join('|').padEnd(14)} ${info.exemplo}`);
    }
    console.log('');
  }

  console.log('Pronto. Me mande a saída acima (ou os arquivos de .benu-teste/) para fecharmos o mapeamento.');
}

main().catch((erro) => {
  console.error('Falhou:', erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
