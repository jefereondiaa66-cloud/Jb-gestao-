#!/usr/bin/env node
// Teste da V302: Setor Pessoal no celular com tudo o que tem no computador (dados fictícios, programa real num Chromium).
// Abre cada tela do DP nos dois tamanhos: todo botão visível no computador tem de estar visível no celular.
// Uso: node scripts/construir.mjs && node scripts/testar-dp-celular-v302.mjs
import { readFileSync, existsSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP, sementeDP3 } from './lib/semente-dp.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const ARQ = process.env.JB_HTML ? resolve(process.env.JB_HTML) : join(RAIZ, 'saida/claude.html');
const SECOES = process.env.JB_SECOES ? new Set(process.env.JB_SECOES.split(',').map(Number)) : null;
const roda = (n) => !SECOES || SECOES.has(n);
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  if (u === '/app.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(ARQ)); return; }
  const p = join(RAIZ, u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  window.__imprimiu = 0; window.print = () => { window.__imprimiu++; };
  window.__abriu = []; window.open = (u) => { window.__abriu.push(String(u)); return null; };
};

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const tmp = mkdtempSync(join(tmpdir(), 'jbcel-'));
const erros = [];

/* abre o programa numa página nova (tamanho, celular e chave à escolha) */
async function abrir({ w = 1280, h = 800, mobile = false, chave = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3()] });
  await page.goto(base + '/app.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 });
  await dormir(1500);
  const T = {
    page, ctx,
    ev: (f, a) => page.evaluate(f, a),
    q: (s) => page.evaluate((x) => !!document.querySelector(x), s),
    n: (s) => page.evaluate((x) => document.querySelectorAll(x).length, s),
    txt: (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s),
    ir: async (r, t = 1200) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await dormir(t); },
    abrirRel: async (id) => { await page.evaluate((i) => { UIR.id = i; UIR.extra = ''; JBNAV.ir('#/relatorios'); if (location.hash === '#/relatorios') renderTela(); }, id); await dormir(1600); },
    chave: async (v) => { await page.evaluate((x) => definirVidro(x), v); await dormir(1300); },
    fecharJanela: async () => { await page.evaluate(() => { try { if (typeof GAV !== 'undefined' && GAV) GAV.sujo = false; fecharRota(); } catch (e) { /* sem janela */ } }); await dormir(500); },
    fechar: () => ctx.close(),
  };
  if (chave) await T.chave(true);
  return T;
}

/* botões à vista (nome), com o que dá para alcançar arrastando */
const botoes = () => {
  const n = (s) => String(s || '').replace(/[▾›‹×]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  return [...new Set([...document.querySelectorAll('header.top button,#conteudo button,#conteudo a')].filter((e) => {
    const r = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 1 && r.height > 1;
  }).map((e) => n(e.textContent) || n(e.getAttribute('aria-label'))).filter(Boolean))];
};
/* só do computador de propósito: estes existem no celular com outro nome ou lugar */
const OUTRO = /^(mais filtros.*|inteligência|voltar.*|pesquisar.*|\d+\+?|fechar a aba .*|mais opções|fechar o painel da inteligência)$/;
try {
  const PC = await abrir({ w: 1366, h: 820, chave: true }), CEL = await abrir({ w: 390, h: 844, mobile: true, chave: true });
  console.log('\n1. Botões do computador no celular');
  const itens = await PC.ev(() => { const v = new Set(); return MITENS.map((x, i) => ({ i, m: x.m, l: x.l, k: JSON.stringify([x.m, x.f, x.r, x.a]) })).filter((x) => x.m && pode(x.m) && !/^(jbc|pontoFacial|config)/.test(x.m) && !MITENS[x.i].novo && !v.has(x.k) && v.add(x.k)); });
  let faltam = 0;
  for (const it of itens) {
    const r = [];
    for (const T of [PC, CEL]) { await T.ev((i) => abrirItem(i), it.i); await dormir(750); r.push(await T.ev(botoes)); }
    const tudo = r[1].join(' ¦ '); const f = r[0].filter((x) => !tudo.includes(x) && !OUTRO.test(x));
    if (f.length) { faltam++; console.log('    falta em ' + it.l + ' (' + it.m + '): ' + f.slice(0, 6).join(' | ')); }
  }
  ok(itens.length > 60 && !faltam, `${itens.length} telas: nenhum botão do computador falta no celular`);

  console.log('\n2. Cabeçalho, listas e janelas no celular');
  for (const rt of ['funcionarios', 'jornada', 'pontoGestao', 'funcArea']) {
    await CEL.ir(rt, 1200);
    const v = await CEL.ev(() => ['funcoes', 'novo', 'sinc'].map((k) => { const b = document.querySelector('#top [data-c2=' + k + ']>button'); const r = b && b.getBoundingClientRect(); return !!r && r.width > 20 && r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === b; }));
    ok(v.every(Boolean), `${rt}: Módulos, Novo e Sincronização à vista e tocáveis (${v})`);
    ok(await CEL.ev(() => document.querySelector('#barraMob').checkVisibility()), `${rt}: barra de baixo à vista`);
    ok(await CEL.ev(() => document.documentElement.scrollWidth <= innerWidth + 1), `${rt}: nada passa da largura`);
  }
  for (const [nome, T] of [['celular', CEL], ['computador', PC]]) {
    await T.ir('funcionarios', 1000); await T.page.click('#top [data-c2=novo]>button'); await dormir(400);
    ok(await T.ev(() => !document.querySelector('.vdp-veu') && [...document.querySelectorAll('#c2novo a')].some((a) => a.checkVisibility() && /Nova admissão/.test(a.textContent))), `${nome}: + Novo abre a lista de lançamentos, não os Módulos`);
    await T.page.keyboard.press('Escape'); await dormir(200);
    await T.page.click('#top [data-c2=funcoes]>button'); await dormir(400);
    ok(await T.q('.vdp-veu .vdp-mc'), `${nome}: Módulos abre a janela dos módulos`);
    await T.page.click('.vdp-veu .vdp-x'); await dormir(200);
  }
  await CEL.ir('ferias', 1200);
  ok(await CEL.ev(() => { const l = [...document.querySelectorAll('#conteudo table.lc td.lc-d')].filter((d) => d.textContent.trim() && !d.matches('.jbl-vz,.lc-vz')); return l.length > 0 && l.every((d) => d.checkVisibility()); }), 'cartões da lista mostram todas as colunas');
  await CEL.ir('contratos', 1200);
  const antes = await CEL.ev(() => [...document.querySelectorAll('#conteudo .filtros select')].filter((x) => x.checkVisibility()).length);
  await CEL.ev(() => document.querySelector('#conteudo .lc-fbt').click()); await dormir(400);
  ok((await CEL.ev(() => [...document.querySelectorAll('#conteudo .filtros select')].filter((x) => x.checkVisibility()).length)) > antes, 'Filtros mostra as listas de escolha');
  await CEL.ir('config', 1500);
  ok(await CEL.ev(() => { const l = [...document.querySelectorAll('#conteudo table.jorn td')]; return l.length > 0 && l.every((d) => d.dataset.l); }), 'jornadas: cada campo com o nome (Dia, Entrada, Saída, Intervalo)');
  await CEL.ir('vales/novo', 1500);
  ok(await CEL.ev(() => { const s = document.querySelector('#camada .vdp-jsub'); const r = s && s.getBoundingClientRect(); return !!r && r.width > 200 && r.height < 60; }), 'janela de lançamento mostra a explicação em uma ou duas linhas');
  await CEL.fecharJanela();
  await CEL.chave(false); await CEL.ir('funcionarios', 1000);
  ok(await CEL.ev(() => getComputedStyle(document.querySelector('#top [data-c2=novo]')).display === 'none'), 'sem o Vidro claro, o celular fica como sempre');
  ok(!erros.length, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { falhas++; console.error(e); }
await browser.close(); http.close(); rmSync(tmp, { recursive: true, force: true });
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
