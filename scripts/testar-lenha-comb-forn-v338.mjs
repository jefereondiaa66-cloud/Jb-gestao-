#!/usr/bin/env node
// Teste da tela "Combustível e produtos dos fornecedores" em forma de conta (V338): programa REAL (saida/claude.html) e banco simulado, com dados
// fictícios. Confere a conta de cada fornecedor contra o cálculo de sempre (CB_LENHA.resumoForn), os lançamentos ao abrir, os botões da linha, o
// documento, celular e computador sem corte, e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-comb-forn-v338.mjs     FOTOS=<pasta> guarda capturas.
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
const F = (id, nome) => ['fornecedores', id, { id, setor: 'lenha', nome, tipoPessoa: 'Física', situacao: 'Ativo' }];
const compra = (id, numero, forn, nome, total) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: hoje, vencimento: hoje, status: 'Concluída', fornecedorId: forn, fornecedor: { nome },
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha de eucalipto', unidade: 'm³', qtd: 10, preco: total / 10, total, baixaEstoque: true }], subtotal: total, total, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: hoje + 'T08:00:00.000Z', criadoPor: 'u_DONO' }];
const abast = (id, forn, nome, hora, litros, valor) => ['consumos', id, { id, setor: 'combustivel', data: hoje, hora, produtoId: 'p_s500', quantidade: litros, unidade: 'L', operador: 'Motorista Exemplo', abastecidoEm: 'Fornecedor de lenha', combLenhaForn: forn,
  combLenha: { fornecedorId: forn, fornecedorNome: nome, precoUnit: Math.round((valor / litros) * 100) / 100, valor }, criadoEm: hoje + 'T10:00:00.000Z', criadoPor: 'u_DONO' }];
const A = 'Fornecedor Exemplo A', B = 'Fornecedor Exemplo B', C = 'Fornecedor Exemplo de Nome Muito Comprido C';
const docs = [
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha de eucalipto', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  F('f_a', A), F('f_b', B), F('f_c', C),
  /* A: o combustível cobre a compra toda; B: ainda falta pagar; C: sem compra em aberto, vira crédito */
  compra('c_a', 1, 'f_a', A, 1500), compra('c_b', 2, 'f_b', B, 12768.95),
  abast('u1', 'f_a', A, '08:10', 100, 790), abast('u2', 'f_a', A, '14:20', 89.9, 710), abast('u3', 'f_b', B, '09:00', 503, 3973.61), abast('u4', 'f_c', C, '10:00', 38, 300),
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
    docs.filter((d) => !['compras', 'consumos'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras', 'consumos'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 2 && DATA.consumos.length === 4 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });

  console.log('Combustível e produtos dos fornecedores, em forma de conta');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'fornecedores', 'clCtrl'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const abrir = async () => { await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/clComb'); }); await page.waitForSelector('.cf-g', { timeout: 15000 }); await page.waitForTimeout(500); };
  await abrir();
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  await foto('comb-forn-celular');

  const t = await page.evaluate(() => {
    const lim = (s) => s.replace(/\s+/g, ' ').trim(); const m = (v) => lim(fMoeda(v));
    const cards = [...document.querySelectorAll('.cf-c')].map((c) => ({ fid: c.dataset.cf, st: lim(c.querySelector('.cf-s').textContent), tot: lim(c.querySelector('.cf-l .tot b').textContent), tx: lim(c.querySelector('.cf-l').textContent) }));
    const calc = cards.map((c) => { const o = CB_LENHA.resumoForn(c.fid); const x = c.tx; return x.includes(m(o.aberto)) && (!(o.comb > 0) || x.includes('− ' + m(o.comb))) && c.tot === m(o.saldo > 0.004 || !(o.credito > 0.004) ? o.saldo : o.credito); });
    const R = Object.keys(CB_LENHA.aloc().porForn).map(CB_LENHA.resumoForn);
    return { cards, calc, topo: lim(document.querySelector('.cf-r strong').textContent), soma: m(R.reduce((n, o) => n + o.saldo, 0)), quadros: document.querySelectorAll('.cf-topo .cl-totais>div').length };
  });
  ok(t.cards.length === 3 && t.calc.every(Boolean), `um cartão por fornecedor, com os mesmos números do cálculo de sempre (${t.cards.map((c) => c.tot).join(' | ')})`);
  ok(t.cards[0].fid === 'f_b' && t.cards.map((c) => c.st).sort().join() === 'Falta pagar,Nada a pagar,Tem crédito', 'quem tem mais a receber vem primeiro; situação escrita no cartão');
  ok(t.topo === t.soma && t.quadros === 4, `no alto, quanto falta pagar somado (${t.topo})`);

  await page.click('[data-cf="f_a"] summary');
  ok(await page.evaluate(() => { const c = document.querySelector('[data-cf="f_a"]'); return c.querySelectorAll('.cf-i').length === 2 && c.querySelector('.cf-is').offsetHeight > 0 && /1\.500,00/.test(c.querySelector('.cf-is p').textContent); }), 'ao tocar, abre cada abastecimento e o total');
  await page.evaluate(() => { const s = document.querySelector('[data-cbf]'); s.value = 'f_b'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.querySelectorAll('.cf-lan tbody tr').length === 1 && document.querySelector('[data-cf="f_a"] details').open), 'filtro de fornecedor na lista; o cartão aberto continua aberto');
  await page.evaluate(() => { const s = document.querySelector('[data-cbf]'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(400);

  for (const [w, h, n] of [[360, 780, 'celular pequeno'], [390, 844, 'celular'], [820, 1100, 'tablet'], [1366, 820, 'computador']]) {
    await page.setViewportSize({ width: w, height: h }); await abrir();
    const c = await page.evaluate(() => { const vaza = [...document.querySelectorAll('.cf-cab .btn,.cf-r,.cf-topo .cl-totais>div,.cf-c,.cf-c header,.cf-c li,.cf-i,.cf-lan tbody tr td,.cl-periodo')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'); const dir = document.documentElement.scrollWidth <= innerWidth; const fora = [...document.querySelectorAll('#svCorpo select,#svCorpo .btn,.cf-c b')].filter((e) => e.offsetWidth && e.getBoundingClientRect().right > innerWidth + 1); return { dir, vaza: vaza.map((e) => e.className + ':' + e.textContent.trim().slice(0, 30)), fora: fora.length }; });
    ok(c.dir && !c.vaza.length && !c.fora, `${n} (${w} px): nada cortado nem saindo da tela ${c.vaza.join(' | ')}`);
    if (w === 1366) await foto('comb-forn-computador');
  }
  await page.setViewportSize({ width: 390, height: 844 }); await abrir();

  const it = await page.evaluate(() => { const tr = document.querySelector('.cf-lan tbody tr[data-cr^="u:"]'); const D = COMB_FORN_V338.doc(tr.dataset.cr.slice(2)); return { l: JB_LANC_FILTROS.itensMenu(tr).map((x) => x.l).join(), setor: D && D.setor, tx: JSON.stringify(D), sv: SV }; });
  ok(it.l === 'Visualizar,Imprimir,Compartilhar,Abrir' && /Combust/.test(it.setor || '') && /Diesel S500/.test(it.tx) && !/removido/.test(it.tx) && it.sv === 'lenha', `os botões da linha têm o comprovante do abastecimento (${it.l}; ${it.setor})`);
  const D = await page.evaluate(() => { const g = window.exportar; const L = []; exportar = function (f, n, c, r, ti, o) { const d = { blocos: [] }; o.montar(d); L.push({ f, blocos: d.blocos.map((b) => b.titulo || b.tipo), tab: d.blocos.filter((b) => b.tipo === 'tabela').map((b) => [b.body.length, b.foot]), tipo: d.tipo, linhas: r.length, extra: o.extras[0].rows.length }); return true; };
    const escolhe = (rx) => [...document.querySelectorAll('.dc-pop button')].find((b) => rx.test(b.textContent)).click();
    document.querySelector('#cbExp').click(); escolhe(/^Visualizar/); document.querySelector('[data-cfm="f_a"]').click(); escolhe(/^Visualizar/); exportar = g; return L; });
  ok(D[0].tab.length === 2 && D[0].tab[0][0] === 3 && D[0].tab[1][0] === 4 && D[0].linhas === 4 && D[0].extra === 3, `documento com a conta de cada fornecedor e os lançamentos (${D[0].blocos.join(', ')})`);
  ok(D[1].tab.length === 1 && D[1].tab[0][0] === 2 && /EXEMPLO A$/.test(D[1].tipo), 'documento de um fornecedor só, pelo ⋯ do cartão');

  await page.click('[data-cf="f_b"] summary'); await page.click('[data-cf="f_b"] .cf-i'); await page.waitForTimeout(900);
  ok(await page.evaluate(() => location.hash === '#/consumos/u3'), 'tocar no abastecimento abre o lançamento');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
