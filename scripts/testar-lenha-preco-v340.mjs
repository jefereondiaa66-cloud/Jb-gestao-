#!/usr/bin/env node
// Teste do preço na tela "Chegou lenha" sem a tabela por fornecedor (V340): programa REAL (saida/claude.html) e banco simulado, com dados fictícios.
// Confere que nenhum tipo mostra preço, que o campo vem da última carga do mesmo tipo, que o "Saldo anterior a pagar" nunca vira preço por m³ e que o
// valor digitado não é apagado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-preco-v340.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const antes = (n) => new Date(Date.parse(hoje) - n * 864e5).toISOString().slice(0, 10);
const SEM = [{ classe: 'Fina', preco: '' }, { classe: 'MISTURADA', preco: '' }, { classe: 'Grossa', preco: '' }];
const N = { f_saldo: 'Fornecedor Só Saldo', f_misto: 'Fornecedor Carga e Saldo', f_novo: 'Fornecedor Sem Compra' };
const compra = (id, numero, forn, d, item, classe) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: antes(d), vencimento: hoje, status: 'Concluída', fornecedorId: forn, fornecedor: { nome: N[forn] }, ...(classe ? { lenhaClasse: classe } : {}),
  itens: [item], subtotal: item.total, total: item.total, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: antes(d) + 'T08:00:00.000Z', criadoPor: 'u_DONO' }];
const lenha = (qtd, preco) => ({ produtoId: 'p_lenha', nome: 'Lenha', unidade: 'm³', qtd, preco, total: qtd * preco, baixaEstoque: true });
const saldo = (v) => ({ produtoId: '', nome: 'Saldo anterior a pagar', unidade: 'un', qtd: 1, preco: v, total: v, baixaEstoque: false });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['lenhaClasses', 'k_mist', { id: 'k_mist', nome: 'MISTURADA', situacao: 'Ativo' }],
  ...Object.entries(N).map(([id, nome]) => ['fornecedores', id, { id, setor: 'lenha', nome, tipoPessoa: 'Física', situacao: 'Ativo', lenhaClasses: SEM }]),
  compra('c1', 1, 'f_saldo', 10, saldo(21220.95)),
  compra('c2', 2, 'f_misto', 20, lenha(30, 65), 'MISTURADA'), compra('c3', 3, 'f_misto', 5, saldo(684.6)),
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  const GRAVA = ['compras'];
  await page.addInitScript(({ codigo, docs, GRAVA }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => !GRAVA.includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs, GRAVA });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => GRAVA.includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 3 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });

  console.log('Preço da lenha sem tabela por fornecedor');
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/lenhaLancar'); }); await page.waitForSelector('#lxForn', { timeout: 15000 });
  const esc = async (f) => { await page.selectOption('#lxForn', f); await page.waitForSelector('[data-cl]'); await page.waitForTimeout(250); };
  const tipo = async (t) => { await page.click(`[data-cl="${t}"]`); await page.waitForTimeout(250); };
  const preco = () => page.$eval('#lxPreco', (e) => e.value);
  const chips = () => page.$$eval('[data-cl]', (l) => l.map((x) => x.textContent.trim()));
  await esc('f_saldo');
  ok((await chips()).length >= 3 && !(await chips()).some((x) => /R\$/.test(x)), `nenhum tipo mostra preço (${(await chips()).join(', ')})`);
  ok(await preco() === '', 'fornecedor que só tem saldo anterior: campo em branco, e não o valor do saldo');
  await tipo('MISTURADA'); ok(await preco() === '', 'ao escolher o tipo, continua em branco para digitar');
  await page.fill('#lxPreco', '50,00'); await tipo('Fina'); ok(/^50,00$/.test(await preco()), 'o preço digitado não é apagado ao trocar o tipo');
  await esc('f_misto'); ok(/^65,00$/.test(await preco()), 'com carga anterior: vem o preço da última carga (R$ 65,00), não o do saldo');
  await tipo('Fina'); ok(await preco() === '', 'tipo que ele nunca entregou: em branco');
  await tipo('MISTURADA'); ok(/^65,00$/.test(await preco()), 'de volta ao tipo da última carga: R$ 65,00');
  await esc('f_novo'); ok(await preco() === '', 'fornecedor sem compra: em branco');
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
