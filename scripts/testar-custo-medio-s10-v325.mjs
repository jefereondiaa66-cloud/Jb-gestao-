#!/usr/bin/env node
// Teste do Custo médio ponderado do S10 com a compra do Barro (V325): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere a média
// refeita a cada chegada, a saída que não muda a média, o S500 igual, a compra cancelada e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-custo-medio-s10-v325.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const agora = new Date().toISOString();
const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const comp = (id, numero, data, prod, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'combustivel', numero, data, vencimento: data, status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome: 'Posto Exemplo' }, itens: [{ produtoId: prod, nome: prod, unidade: 'L', qtd, preco, total: qtd * preco, baixaEstoque: true }],
  subtotal: qtd * preco, total: qtd * preco, forma: 'PIX', condicao: 'A prazo', pagamentos: [], criadoEm: data + 'T12:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const ab = (id, data, hora, prod, quantidade) => ['consumos', id, { id, setor: 'combustivel', produtoId: prod, data, hora, quantidade, unidade: 'L', custoUnit: 8.3, custoTotal: quantidade * 8.3, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', criadoEm: data + 'T15:00:00.000Z', criadoPor: 'u_DONO' }];
const P = (id, nome) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo', custoBuscar: 0.3 }];
const bar = (id, d) => ['barro', id, { id, jbt: 'dsl', combustivel: 'Diesel S10', criadoPor: 'u_DONO', ...d }];
const D = (n) => { const d = new Date(Date.now() - n * 86400000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  P('s10', 'Diesel S10'), P('s500', 'Diesel S500'),
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', situacao: 'Ativo' }],
  comp('c1', 1, D(9), 's10', 1000, 8), ab('a1', D(8), '09:00', 's10', 800), comp('s1', 2, D(9), 's500', 1000, 7), comp('s2', 3, D(2), 's500', 1000, 6), ab('a2', D(5), '09:00', 's500', 900),
  /* sobram 200 L a 8,00; o Barro recebe 800 L a 6,00: (1.600 + 4.800) / 1.000 = 6,40 */
  bar('bc1', { tipo: 'compra', numero: 1, data: D(6), litros: 800, precoL: 6, total: 4800, status: 'Comprado', criadoEm: D(6) + 'T12:00:00.000Z' }),
  bar('be1', { tipo: 'entrada', data: D(6), hora: '10:00', litros: 800, compraId: 'bc1', criadoEm: D(6) + 'T13:00:00.000Z' }),
  ab('a3', D(4), '09:00', 's10', 500),
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => !['compras', 'consumos', 'barro'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras', 'consumos', 'barro'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 3 && DATA.consumos.length === 3 && DATA.barro.length === 2 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Custo médio do S10 (V325)');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'produtos'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const c = (id) => page.evaluate((x) => custoPartes(x), id); const cc = async () => (await c('s10')).custo;
  const mais = async (col, rec) => page.evaluate(([k, r]) => { DATA[k] = [...DATA[k], r]; }, [col, rec]);
  let x = await c('s10');
  ok(x.media === 6.4 && x.buscar === 0 && x.custo === 6.4, `S10: 200 L a 8,00 e 800 L a 6,00 dão 6,40, sem frete (${x.media}, ${x.custo})`);
  x = await c('s500'); ok(x.media === 6.5 && x.custo === 6.8, `S500, sem compra no Barro, continua com a média de todas as compras (${x.media})`);
  ok(await page.evaluate(() => saldoP('s10')) === 500, 'o saldo do estoque não muda');
  await mais('consumos', ab('x1', D(3), '08:00', 's10', 250)[2]); ok(await cc() === 6.4, 'a saída não muda a média');
  await mais('compras', comp('x2', 9, D(1), 's10', 750, 7.4)[2]); ok((await c('s10')).media === 7.15, `compra nova no Combustível também refaz a média: 250 L a 6,40 e 750 L a 7,40 = 7,15 (${(await c('s10')).media})`);
  x = await c('s10'); ok(x.buscar === 0.225 && x.custo === 7.375, `a compra do Combustível traz os 0,30 só nos litros dela: 750 de 1.000 = 0,225 (${x.buscar}, ${x.custo})`);
  await page.evaluate(() => { DATA.compras = DATA.compras.map((v) => v.id === 'x2' ? { ...v, status: 'Cancelada', cancelamento: { em: v.criadoEm } } : v); }); ok(await cc() === 6.4, 'compra cancelada sai da conta');
  await page.evaluate(() => { DATA.barro = []; }); ok((await c('s10')).media === 8, 'sem compra no Barro, a conta é a de antes');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
