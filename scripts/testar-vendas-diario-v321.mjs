#!/usr/bin/env node
// Teste do Relatório diário de vendas (V321): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere vendas, milheiros,
// recebimentos, falta receber (igual a Contas a receber), vendedor, cancelamento, estorno, troca de dia, e que nada é gravado. FOTOS=<pasta> guarda capturas.
// Uso: node scripts/construir.mjs && node scripts/testar-vendas-diario-v321.mjs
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
const P = (id, qtd, preco, un = 'milheiro') => ({ produtoId: id, nome: 'Tijolo de teste', unidade: un, qtd, preco, total: qtd * preco });
const pg = (id, data, valor, forma, extra) => ({ id, data, valor, forma, contaId: '__caixa', por: 'u_DONO', em: data + 'T15:00:00.000Z', ...extra });
const venda = (id, numero, data, cli, vend, item, pagamentos, extra) => ['vendas', id, { id, setor: 'vendas', numero, data, vencimento: data, status: 'Concluída', clienteId: 'cl_' + cli, cliente: { nome: 'Cliente ' + cli }, itens: [item], subtotal: item.total,
  desconto: 0, frete: 0, outros: 0, total: item.total, condicao: 'À vista', forma: 'PIX', pagamentos, vendedor: 'v_' + vend, vendedorNome: vend, criadoPor: 'u_DONO', criadoEm: data + 'T12:00:00.000Z', ...extra }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p1', { id: 'p1', setor: 'vendas', nome: 'Tijolo de teste', unidade: 'milheiro', precoVenda: 800, controlaEstoque: 'Não', situacao: 'Ativo' }],
  ...['A', 'B', 'C'].map((x) => ['clientes', 'cl_' + x, { id: 'cl_' + x, tipoPessoa: 'Física', nome: 'Cliente ' + x, situacao: 'Ativo' }]),
  /* véspera: A comprou 5.000 e pagou 2.000 no dia e 1.000 hoje; um recebimento de 300 foi estornado hoje */
  venda('v1', 1, ontem, 'A', 'Luis', P('p1', 5, 1000), [pg('g1', ontem, 2000, 'PIX'), pg('g2', hoje, 1000, 'Dinheiro'), pg('g3', ontem, 300, 'PIX', { estornado: { motivo: 'lançado errado', em: agora } })]),
  /* hoje: B paga na hora; A fica devendo; C cancelada */
  venda('v2', 2, hoje, 'B', 'Lennon', P('p1', 1.5, 800), [pg('g4', hoje, 1200, 'PIX')], { criadoEm: agora }),
  venda('v3', 3, hoje, 'A', 'Luiz', P('p1', 7, 800), [], { criadoEm: agora }),
  venda('v4', 4, hoje, 'C', 'Osvaldo', P('p1', 9, 800), [], { criadoEm: agora, status: 'Cancelada', cancelamento: { motivo: 'desistiu', em: agora, por: 'u_DONO' } }),
  /* digitada hoje com data de ontem */
  venda('v5', 5, ontem, 'C', 'Osvaldo', P('p1', 1, 700), [pg('g5', ontem, 700, 'PIX', { em: agora })], { criadoEm: agora }),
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
    docs.filter((d) => !['vendas'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['vendas'].includes(d[0])));
  await page.waitForFunction(() => DATA.vendas.length === 5 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Relatório diário de vendas');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['vendas', 'fin', 'clientes', 'produtos'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const R = await page.evaluate(([h, o]) => { const V = VENDAS_DIARIO_V321; return { D: V.dados(h), O: V.dados(o), aberto: titulosReceberV().filter((x) => x.status !== 'Cancelado').reduce((n, x) => n + x.saldo, 0), fat: vendasFatV({ ini: h, fim: h }).reduce((n, x) => n + x.total, 0), txt: V.texto(h) }; }, [hoje, ontem]);
  const { D, O } = R;
  ok(D.t.v === 6800 && D.t.mil === 8.5 && D.ven.length === 2 && D.t.v === R.fat, `vendeu 6.800 e 8,5 milheiros, sem a cancelada, igual a "Vendas do dia" (${D.t.v}, ${D.t.mil})`);
  ok(D.t.rec === 2200 && D.rec.length === 2 && D.rec.filter((x) => !x.daVenda).length === 1, `recebeu 1.200 da venda de hoje e 1.000 da venda de ontem (${D.t.rec})`);
  ok(D.t.falta === 7600 && D.t.falta === R.aberto && D.falta.length === 1 && D.falta[0].desde === ontem, `falta receber 7.600, um cliente só, igual a Contas a receber (${D.t.falta}, ${R.aberto})`);
  ok(O.t.falta === 3000 && O.t.v === 5700 && O.t.rec === 2700, `ontem: faltava receber 3.000 antes do recebimento de hoje (${O.t.falta})`);
  ok(D.vend.length === 2 && D.vend[0].vend === 'Luiz' && O.vend.some((x) => x.vend === 'Luiz') && !O.vend.some((x) => x.vend === 'Luis'), 'por vendedor, com Luis e Luiz como a mesma pessoa');
  ok(D.des.length === 2 && D.des.some((x) => x.k === 'Cancelou' && x.v === 7200) && D.des.some((x) => x.k === 'Estornou' && x.v === 300), 'cancelamento e estorno feitos no dia');
  ok(D.out.length === 1 && /Cliente C/.test(D.out[0].oq), 'o que foi digitado hoje com data de ontem sai à parte');
  ok(/Vendeu: \*R\$\s6\.800,00\*/.test(R.txt) && /Cliente A · Luiz · 7 milheiros · R\$\s5\.600,00 \(A receber\)/.test(R.txt), 'resumo para o WhatsApp');
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  await page.evaluate(() => { SV = 'vendas'; JBNAV.ir('#/setor-vendas'); }); await page.waitForSelector('.vs-atalhos a[href="#/vendasDiario"]', { timeout: 15000 }); await page.waitForTimeout(900); await foto('vendas-inicio');
  await page.click('.vs-atalhos a[href="#/vendasDiario"]'); await page.waitForSelector('.ld-g'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => /6\.800,00/.test(document.querySelector('.ld-ks').textContent) && document.documentElement.scrollWidth <= innerWidth), 'o botão no início abre o relatório de hoje, sem rolagem lateral no celular'); await foto('vendas-celular');
  await page.setViewportSize({ width: 1300, height: 900 }); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral no computador'); await foto('vendas-computador');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-ld-n="-1"]'); await page.waitForFunction((o) => location.hash === '#/vendasDiario/' + o && /5\.700,00/.test(document.querySelector('.ld-ks').textContent), ontem, { timeout: 8000 });
  ok(true, 'a seta mostra o dia anterior');
  await page.evaluate(() => JBNAV.subst('#/vendasDiario/2020-01-15')); await page.waitForFunction(() => /não foi lançado: venda nem recebimento/.test((document.querySelector('.ld-vz') || {}).textContent || ''), null, { timeout: 8000 });
  ok(await page.evaluate(() => /Vendeu\s*R\$\s0,00/.test(document.querySelector('.ld-ks').textContent) && /Milheiros\s*0/.test(document.querySelector('.ld-ks').textContent)), 'dia sem nada: zeros e uma frase');
  await page.evaluate((h) => JBNAV.subst('#/vendasDiario/' + h), hoje); await page.waitForTimeout(400);
  const doc = await page.evaluate(async () => { const x = []; const e0 = exportar; exportar = function (...a) { const r = e0(a[0], a[1], a[2], a[3], a[4], { ...a[5], devolver: true }); x.push([a[4], r.paisagem, r.blocos.filter((b) => b.titulo).map((b) => b.titulo)]); return r; }; document.querySelector('[data-ld-env]').click(); await new Promise((r) => setTimeout(r, 200)); [...document.querySelectorAll('button')].find((b) => /Visualizar o relatório/.test(b.textContent)).click(); exportar = e0; return x; });
  ok(doc.length === 1 && /Relatório diário de vendas/.test(doc[0][0]) && !doc[0][1] && doc[0][2].length === 4, `documento em pé, com as partes (${doc[0][2].join(', ')})`);
  await page.evaluate(() => { UIRV.id = 'rv_dia'; UIRV.setor = 'vendas'; JBNAV.ir('#/relvendas'); }); await page.waitForFunction(() => location.hash === '#/vendasDiario', null, { timeout: 8000 });
  ok(true, 'o nome na lista de relatórios abre a tela');
  await page.evaluate(() => { UIRV.id = ''; JBNAV.ir('#/relvendas'); }); await page.waitForTimeout(700);
  ok(await page.evaluate(() => location.hash === '#/relvendas' && UIRV.id === 'rv_periodo'), 'Relatórios continua abrindo a lista, sem pular para o diário');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
