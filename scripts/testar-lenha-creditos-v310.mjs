#!/usr/bin/env node
// Teste dos créditos da cerâmica com os fornecedores de lenha (V310): programa REAL (saida/claude.html) e banco simulado, com dados fictícios.
// Confere quem deve, quanto, por quê, o histórico, e que nada é gravado. FOTOS=<pasta> guarda capturas.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-creditos-v310.mjs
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
const mes = hoje.slice(0, 8);
const dia = (n) => mes + String(Math.min(n, +hoje.slice(8, 10))).padStart(2, '0');
const compra = (id, numero, forn, nome, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: dia(1), vencimento: hoje, status: 'Concluída', fornecedorId: forn, fornecedor: { nome },
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha de eucalipto', unidade: 'm³', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: dia(1) + 'T08:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const F = (id, n) => ['fornecedores', id, { id, setor: 'lenha', nome: n, tipoPessoa: 'Física', situacao: 'Ativo' }];
const pg = (id, d, valor, forma) => ({ id, data: dia(d), valor, forma, contaId: 'cx', por: 'u_DONO' });
/* pagamento acima do saldo: o que passa vira adiantamento (crédito) no Financeiro, com a mesma baixa */
const adt = (id, forn, nome, d, valor, forma, baixaId) => ['fin', id, { id, tipo: 'titulo', numero: 900, data: dia(d), criadoEm: dia(d) + 'T10:00:00.000Z', criadoPor: 'u_DONO', descricao: 'Adiantamento', beneficiarioNome: nome, valor, fornecedorId: forn, categoria: 'Lenha', setorOrigem: 'Setor da Lenha',
  adiantamentoLenha: { fornecedorId: forn, baixaId }, pagamentos: [{ ...pg(id + 'p', d, valor, forma), baixaLenhaId: baixaId }] }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha de eucalipto', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  F('f_a', 'Fornecedor Exemplo A'), F('f_b', 'Fornecedor Exemplo B'), F('f_c', 'Fornecedor Exemplo C'),
  /* A: o exemplo do pedido: a cerâmica devia 8.000 e pagou 10.000 */
  compra('c_a', 1, 'f_a', 'Fornecedor Exemplo A', 100, 80, { pagamentos: [{ ...pg('pa', 2, 8000, 'PIX'), baixaLenhaId: 'bx1' }] }), adt('ad_a', 'f_a', 'Fornecedor Exemplo A', 2, 2000, 'PIX', 'bx1'),
  /* B: a cerâmica ainda deve 1.000 */
  compra('c_b', 2, 'f_b', 'Fornecedor Exemplo B', 20, 50, {}),
  /* C: recebeu 500 adiantado e já entregou 700: não deve */
  adt('ad_c', 'f_c', 'Fornecedor Exemplo C', 1, 500, 'Dinheiro', 'bx2'), compra('c_c', 3, 'f_c', 'Fornecedor Exemplo C', 14, 50, { data: dia(3) }),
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
    docs.filter((d) => !['compras', 'fin'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras', 'fin'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 3 && DATA.fin.length === 2 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Créditos da cerâmica com os fornecedores de lenha');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'fin', 'fornecedores'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const r = await page.evaluate(() => { const L = LENHA_CREDITOS_V310.devendo(); return { L: L.map((x) => [x.nome, x.ab, x.entregou, x.recebeu, x.dif]), pq: LENHA_CREDITOS_V310.porque(L[0] || {}), fin: CPL_LENHA.conta('f_a').credito }; });
  ok(r.L.length === 1 && r.L[0][0] === 'Fornecedor Exemplo A' && r.L[0][1] === 2000 && r.L[0][2] === 8000 && r.L[0][3] === 10000, `devia 8.000, pagou 10.000: A deve 2.000; B e C não aparecem (${JSON.stringify(r.L)})`);
  ok(r.fin === 2000 && r.L[0][4] === 0, 'fecha com o crédito do Financeiro');
  ok(/devia R\$\s8\.000,00 e pagou R\$\s10\.000,00 .*passou R\$\s2\.000,00/.test(r.pq), r.pq);
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  const largura = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/setor-lenha'); }); await page.waitForSelector('.lc-ini', { timeout: 15000 });
  ok(await page.evaluate(() => /1 fornecedor deve R\$\s2\.000,00/.test(document.querySelector('.lc-ini').textContent)) && await largura(), 'quadro no início da Lenha'); await foto('creditos-inicio');
  await page.click('.lc-ini h3 a'); await page.waitForSelector('.lc-t');
  ok(await page.evaluate(() => document.querySelectorAll('.lc-p .lc-i').length === 1 && /2\.000,00/.test(document.querySelector('.lc-t').textContent)) && await largura(), 'o histórico lista quem deve'); await foto('creditos-lista');
  await page.click('.lc-p .lc-i'); await page.waitForSelector('.lc-m');
  const d = await page.evaluate(() => ({ h: location.hash, m: [...document.querySelectorAll('.lc-m')].map((x) => x.textContent), o: (document.querySelector('.lc-o') || {}).textContent }));
  ok(d.h === '#/lenhaCreditos/f_a' && d.m.length === 2 && /- R\$\s10\.000,00deve R\$\s2\.000,00/.test(d.m[0]) && /\+ R\$\s8\.000,00a pagar R\$\s8\.000,00/.test(d.m[1]) && /Aqui passou a dever/.test(d.o) && await largura(), `ao tocar, mostra por que deve (${d.m.join(' | ')})`); await foto('creditos-fornecedor');
  const docsV = await page.evaluate(async () => { const x = []; const e0 = exportar; exportar = function (...a) { x.push([a[0], a[4], a[5].extras.length]); return e0(a[0], a[1], a[2], a[3], a[4], { ...a[5], devolver: true }); }; document.querySelector('[data-lc-exp]').click(); await new Promise((r) => setTimeout(r, 200)); [...document.querySelectorAll('button')].find((b) => /Visualizar na tela/.test(b.textContent)).click(); exportar = e0; return x; });
  ok(docsV.length === 1 && /Fornecedor Exemplo A/i.test(docsV[0][1]), 'o extrato dele sai em documento');
  await page.evaluate(() => { UIRV.id = 'rc_lenha_cred'; UIRV.setor = 'lenha'; JBNAV.ir('#/relvendas'); }); await page.waitForFunction(() => location.hash === '#/lenhaCreditos', null, { timeout: 8000 });
  ok(true, 'o nome na lista de relatórios abre a tela');
  ok(antes === await versao(), 'nada foi gravado nas compras, nos pagamentos e nos fornecedores');
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
