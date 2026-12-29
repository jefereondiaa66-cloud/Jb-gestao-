#!/usr/bin/env node
// Teste das listas do Setor da Lenha em forma de conta (V339): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Abre as telas do
// setor no celular e no computador e confere: faixa com nome e situação, uma informação por linha, valor principal no fim, nada cortado nem fora da
// tela, os botões e o toque de sempre, os outros setores sem mudança e nada gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-listas-v339.mjs     FOTOS=<pasta> guarda capturas.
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
const N = { f_a: 'Fornecedor Exemplo A', f_b: 'Fornecedor Exemplo B', f_c: 'Fornecedor Exemplo de Nome Muito Comprido C' };
const compra = (id, numero, forn, d, m3, preco, extra) => { const total = Math.round(m3 * preco * 100) / 100; return ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: dia(d), vencimento: dia(d), status: 'Concluída', fornecedorId: forn, fornecedor: { nome: N[forn] }, lenhaLocal: 'chao',
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha misturada', unidade: 'm³', qtd: m3, preco, total, baixaEstoque: true }], subtotal: total, total, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: dia(d) + 'T08:00:00.000Z', criadoPor: 'u_DONO', ...extra }]; };
const pg = (id, d, valor, forma) => ({ id, data: dia(d), valor, forma, contaId: 'cx', por: 'u_DONO' });
const queima = (id, d, q, forno) => ['consumos', id, { id, setor: 'lenha', data: dia(d), hora: '07:00', produtoId: 'p_lenha', quantidade: q, unidade: 'm³', localId: forno, finalidade: 'Queima', operador: 'Queimador Exemplo', criadoEm: dia(d) + 'T10:00:00.000Z', criadoPor: 'u_DONO' }];
const docs = [
  /* V368: este teste guarda o desenho de antes, que volta quando o dono desliga a chave “Lançamentos em cartões” */ ['config', 'aparencia', { id: 'aparencia', cartoes: false, dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha misturada', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_f1', { id: 'l_f1', setor: 'lenha', nome: 'Forno 1', tipo: 'Forno', situacao: 'Ativo' }],
  ...Object.entries(N).map(([id, nome]) => ['fornecedores', id, { id, setor: 'lenha', nome, tipoPessoa: 'Física', situacao: 'Ativo', telefone: '(99) 90000-0000' }]),
  compra('c1', 1, 'f_a', 2, 80, 69.45, { pagamentos: [pg('g1', 5, 2000, 'PIX')] }), compra('c2', 2, 'f_b', 10, 61.61, 80), compra('c3', 3, 'f_c', 15, 27.19, 60, { pagamentos: [pg('g2', 16, 1631.4, 'Cheque')] }),
  queima('q1', 12, 46.8, 'l_f1'), queima('q2', 18, 55.2, 'l_f1'),
  ['consumos', 'u1', { id: 'u1', setor: 'combustivel', data: dia(4), hora: '09:10', produtoId: 'p_s500', quantidade: 250, unidade: 'L', operador: 'Motorista Exemplo', abastecidoEm: 'Fornecedor de lenha', combLenhaForn: 'f_a', combLenha: { fornecedorId: 'f_a', fornecedorNome: N.f_a, precoUnit: 7.9, valor: 1975 }, criadoEm: dia(4) + 'T10:00:00.000Z', criadoPor: 'u_DONO' }],
];
/* telas do setor com lista em cartões */
const TELAS = ['compras', 'consumos', 'estoque', 'movLenha', 'fornecedores', 'pagar', 'pagar/f_a', 'clPag', 'clComb', 'relvendas', 'lenhaQuitacao', 'lenhaLocais', 'locais', 'produtos', 'lcusto', 'ldiag', 'clRel/entradas', 'clRel/consumo', 'clRel/estoque', 'clRel/porFornada'];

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
  const GRAVA = ['compras', 'consumos'];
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
  await page.waitForFunction(() => DATA.compras.length === 3 && DATA.consumos.length === 3 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });

  console.log('Listas do Setor da Lenha em forma de conta');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'fornecedores', 'produtos', 'locais', 'clCtrl'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const abrir = async (r, s = 'lenha') => { await page.evaluate(([x, sv]) => { SV = sv; JBNAV.ir('#/' + x); }, [r, s]); await page.waitForTimeout(1000); };

  const conferir = () => page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const txt = (e) => e.textContent.replace(/\s+/g, ' ').trim();
    const ruim = []; let cartoes = 0;
    document.querySelectorAll('#svCorpo table.lc>tbody>tr[data-lc]:not(.lc-msg)').forEach((tr) => {
      if (!vis(tr)) return; cartoes++; const R = tr.getBoundingClientRect(); const nome = txt(tr.querySelector('.lc-t') || tr).slice(0, 24);
      const T = tr.querySelector(':scope>.lc-t'), V = tr.querySelector(':scope>.lc-v'), S = tr.querySelector(':scope>.lc-s');
      if (!T || /^[—–-]?$/.test(txt(T))) ruim.push('sem título');
      const faixa = getComputedStyle(tr, '::before'); if (faixa.backgroundColor === 'rgba(0, 0, 0, 0)') ruim.push(nome + ': sem faixa');
      const linhas = [...tr.querySelectorAll(':scope>td:is(.lc-d,.lc-g)')].filter(vis);
      linhas.forEach((td) => { const r = td.getBoundingClientRect(); if (r.width < R.width - 40) ruim.push(nome + ': linha estreita ' + td.dataset.l); if (T && r.top < T.getBoundingClientRect().bottom - 1) ruim.push(nome + ': linha em cima do nome'); if (/^[—–-]?$/.test(txt(td)) && !td.querySelector('img,svg,button')) ruim.push(nome + ': linha vazia ' + td.dataset.l); if (getComputedStyle(td, '::before').content.replace(/"/g, '') !== (td.dataset.l || '')) ruim.push(nome + ': sem o nome da linha'); });
      if (V && vis(V) && linhas.some((td) => td.getBoundingClientRect().top > V.getBoundingClientRect().top)) ruim.push(nome + ': valor fora do fim');
      if (S && vis(S) && T && S.getBoundingClientRect().left < T.getBoundingClientRect().right - 1) ruim.push(nome + ': situação em cima do nome');
      [...tr.children].filter(vis).forEach((e) => { const r = e.getBoundingClientRect(); if (r.right > R.right + 1 || r.left < R.left - 9 || r.bottom > R.bottom + 1) ruim.push(nome + ': saiu do cartão ' + e.className); if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) ruim.push(nome + ': cortado ' + e.className); });
      const bt = [...tr.querySelectorAll('.jbl-m')].find(vis), rac = [...tr.querySelectorAll('.vc-rac button')].filter(vis); if (bt && rac.length && Math.abs(bt.getBoundingClientRect().top + bt.offsetHeight / 2 - (rac[0].getBoundingClientRect().top + rac[0].offsetHeight / 2)) > 6) ruim.push(nome + ': botões em alturas diferentes');
    });
    if (document.documentElement.scrollWidth > innerWidth) ruim.push('passa da largura');
    if (innerWidth <= 700) document.querySelectorAll('#svCorpo table.tbl.cartao:not(.lc),#svCorpo table.tbl.cartao:not(.lc) :is(td,button)').forEach((e) => { if (vis(e) && e.getBoundingClientRect().right > innerWidth + 1) ruim.push('tabela sai da tela: ' + (e.dataset.l || e.className)); });
    return { cartoes, ruim: [...new Set(ruim)].slice(0, 4) };
  });

  for (const [w, h, n] of [[390, 844, 'celular'], [360, 740, 'celular pequeno'], [1024, 768, 'tablet deitado'], [1366, 820, 'computador']]) {
    await page.setViewportSize({ width: w, height: h });
    const ruins = []; let tot = 0, com = 0;
    for (const r of TELAS) {
      await abrir(r); const q = await conferir(); tot += q.cartoes; if (q.cartoes) com++;
      if (q.ruim.length) ruins.push(r + ': ' + q.ruim.join(', '));
      if (FOTOS && (w === 390 || w === 1366)) await page.screenshot({ path: join(FOTOS, (w === 390 ? 'cel-' : 'pc-') + r.replace(/\W/g, '_') + '.png'), fullPage: true });
    }
    ok(!ruins.length && com >= 18, `${n} (${w} px): ${tot} cartões em ${com} telas, no modelo novo e sem corte ${ruins.join(' | ')}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await abrir('compras');
  const c = await page.evaluate(() => { const tr = [...document.querySelectorAll('#svCorpo table.lc>tbody>tr[data-lc]')].find((x) => /Exemplo B/.test(x.textContent)); const lin = [...tr.querySelectorAll('td:is(.lc-d,.lc-g)')].filter((x) => x.offsetHeight).map((x) => x.dataset.l); return { lin, v: tr.querySelector('.lc-v').textContent.replace(/\s/g, ' '), ic: [...tr.querySelectorAll('.vc-rac button')].filter((x) => x.offsetHeight).length }; });
  ok(c.lin[0] === 'Itens' && c.lin.includes('Financeiro') && /4\.928,80/.test(c.v) && c.ic === 4, `Compras: ${c.lin.join(', ')} e o total embaixo; os quatro botões continuam`);
  await abrir('pagar');
  ok(await page.evaluate(() => { const v = document.querySelector('#svCorpo td.lc-v[data-l="Falta pagar"]'); const p = [...document.querySelectorAll('#svCorpo table.lc .btn.pri')].filter((b) => b.offsetHeight); return v.classList.contains('lj-deve') && p.length >= 2 && p.every((b) => /Pagar/.test(b.textContent)); }), 'Contas a pagar: "Falta pagar" em vermelho e o botão Pagar em cada cartão');
  await abrir('estoque');
  ok(await page.evaluate(() => { const td = [...document.querySelectorAll('#svCorpo table.lc td[data-l="Saldo"]')].find((x) => x.offsetHeight); return td && td.dataset.un === 'm³' && ![...document.querySelectorAll('#svCorpo table.lc td[data-l="Unidade"]')].some((x) => x.offsetHeight) && [...document.querySelectorAll('#svCorpo table.lc td')].some((x) => x.dataset.l === 'Custo médio' && x.offsetHeight); }), 'Estoque: unidade junto do saldo e nome da linha inteiro (Custo médio)');
  await abrir('consumos');
  ok(await page.evaluate(() => [...document.querySelectorAll('#svCorpo table.lc>tbody>tr[data-lc]>.lc-t')].every((x) => /Forno 1/.test(x.textContent))), 'Consumo: o título é o forno');
  await abrir('compras'); await page.click('#svCorpo table.lc>tbody>tr[data-lc]>.lc-t'); await page.waitForTimeout(900);
  ok(await page.evaluate(() => /^#\/compra\/c\d$/.test(location.hash)), 'tocar no cartão abre a compra, como antes');

  await page.setViewportSize({ width: 390, height: 844 }); await abrir('compras', 'combustivel');
  ok(await page.evaluate(() => !document.querySelector('.lv335') && !document.querySelector('[data-lj]')), 'os outros setores não mudam');
  await page.evaluate(() => document.documentElement.classList.remove('vis-vc')); await abrir('consumos'); await abrir('compras');
  const cl = await conferir(); ok(cl.cartoes === 3 && !cl.ruim.length, 'no visual clássico também ' + cl.ruim.join(' | '));
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
