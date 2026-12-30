#!/usr/bin/env node
// Teste do modo escuro (V385), no programa REAL (saida/claude.html), num Chromium, com dados FICTÍCIOS. Nada sai para a internet.
//   1. todas as janelas de lançamento, no escuro: nenhum texto ou campo apagado e nenhum quadro branco
//   2. o mesmo com cores próprias (quadro preto e fundo vermelho), no computador e no celular
//   3. comprovante, ver e editar; a setinha dos campos de escolha não estica
//   4. no claro nada muda com o bloco ligado ou desligado
// Uso: node scripts/construir.mjs && node scripts/testar-escuro-v385.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const http = createServer((rq, res) => {
  const p = join(RAIZ, decodeURIComponent(rq.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`, EM = '2026-11-09T12:00:00.000Z';
const DOCS = gerarDadosSinteticos(1, 7).filter((d) => !(d[0] === 'config' && d[1] === 'aparencia') && !(d[0] === 'acesso' && d[1] === 'u_DONO'));
const CORES = { p: 'preto', m: '', cn: 'Cores personalizadas', c: { tx: '#EDEDED', pri: '#6B6B6B', sec: '#080808', sel: '#1F1F1F', tx2: '#BDBDBD', menu: '#000000', borda: '#2A2A2A', fundo: '#C92525', icone: '#999999', inter: '#5C5C5C', fundo2: '#060606', painel: '#0E0E0E', destaque: '#6B6B6B' } };

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

const medidor = () => {
  const P = (c) => { let m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(c); if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]]; m = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/.exec(c); return m ? [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]] : null; };
  const sobre = (a, b) => a.map((v, i) => (i < 3 ? v * a[3] + b[i] * (1 - a[3]) : 1));
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const fundo = (e) => { const q = []; for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const c = getComputedStyle(x), b = P(c.backgroundColor);
    if (/gradient/.test(c.backgroundImage) && !/^(SELECT|INPUT)$/.test(x.tagName) && !x.matches('.veu')) { const g = [...c.backgroundImage.matchAll(/rgba?\([^)]*\)|color\(srgb[^)]*\)/g)].map((m) => P(m[0])).filter(Boolean); if (g.length) q.push([0, 1, 2, 3].map((i) => g.reduce((s, v) => s + v[i], 0) / g.length)); }
    if (b && b[3] > 0) q.push(b); if (q.length && q[q.length - 1][3] >= 0.995) break; }
    let f = [20, 28, 34, 1]; for (let i = q.length - 1; i >= 0; i--) f = sobre(q[i], f); return f; };
  window.__medir = (raiz) => { const R = document.querySelector(raiz), ruim = []; if (!R) return ['não abriu'];
    const ver = (e, t) => { const g = getComputedStyle(e), f = fundo(e), c = P(g.color); if (!c || g.fontSize === '0px') return; const k = con(sobre(c, f), f); if (k < 3) ruim.push(k.toFixed(2) + ' "' + t.slice(0, 24) + '"'); };
    const w = document.createTreeWalker(R, NodeFilter.SHOW_TEXT), v = new Set(); let n;
    while ((n = w.nextNode())) { const t = n.nodeValue.trim(), e = n.parentElement; if (!t || v.has(e) || /^(SCRIPT|STYLE|OPTION)$/.test(e.tagName) || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; v.add(e); const r = e.getBoundingClientRect(); if (r.width > 1 && r.height > 1) ver(e, t); }
    R.querySelectorAll('input,select,textarea').forEach((e) => { if (/checkbox|radio|file|hidden/.test(e.type) || !e.checkVisibility()) return; ver(e, 'campo ' + (e.id || e.type));
      const g = getComputedStyle(e); if (e.tagName === 'SELECT' && /gradient/.test(g.backgroundImage) && (/auto/.test(g.backgroundSize) || /(^|, )repeat(,|$)/.test(g.backgroundRepeat))) ruim.push('setinha esticada em ' + e.id); });
    [R, ...R.querySelectorAll('*')].forEach((e) => { const r = e.getBoundingClientRect(); if (r.width * r.height < 9000 || e.closest('svg') || !e.checkVisibility()) return; const g = getComputedStyle(e), b = P(g.backgroundColor); if (((b && b[3] > 0.4) || /gradient/.test(g.backgroundImage)) && lum(fundo(e)) > 0.45) ruim.push('quadro claro ' + e.tagName + '.' + String(e.className).slice(0, 24)); });
    return ruim; };
};
async function abrir(tema, { w = 1366, h = 900 } = {}) {
  const cel = w < 600, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  const docs = [...DOCS, ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true }], ['config', 'aparencia', { dono: 'u_X', vidroTodos: true, tema: { m: 'claro', p: 'azulclaro', v: 'cc', em: EM, por: 'u_X' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }], ['data/users/u_DONO', 'prefs', { lidas: {}, tema: { ...tema, b: EM } }]];
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'), srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async () => ({}) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 }); await page.waitForTimeout(900);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' }); await page.evaluate(medidor);
  return page;
}
const ir = async (page, r, t = 420) => { await page.evaluate((x) => { document.querySelectorAll('.veu,.cpv-veu').forEach((v) => v.remove()); JBNAV.ir('#/' + x); }, r); await page.waitForTimeout(t); };
const janelas = async (page, nome, so) => {
  const mods = await page.evaluate(() => Object.keys(MODS)), ruim = []; let n = 0;
  for (const m of so || mods) { await ir(page, m + '/novo'); if (!await page.evaluate(() => !!document.querySelector('.veu.jan .gaveta'))) continue; n++; const x = await page.evaluate(() => window.__medir('.veu.jan')); if (x.length) ruim.push(m + ': ' + x.slice(0, 3).join(', ')); }
  ok(n >= (so ? so.length : 80) && !ruim.length, `${nome}: ${n} janelas de lançamento, tudo legível e sem quadro branco ${ruim.slice(0, 5).join(' ;; ')}`);
};
const ALGUMAS = ['consumos', 'compras', 'contratos', 'alimentacao', 'clientes', 'pmaromba', 'fTitulos', 'abLenha'];
try {
  console.log('\n1. modo escuro');
  let p = await abrir({ p: 'azulclaro', m: 'escuro' }); ok(await p.evaluate(() => document.documentElement.dataset.jbtemaModo === 'escuro'), 'o programa está no escuro');
  await janelas(p, 'computador'); if (FOTOS) { await ir(p, 'contratos/novo', 900); await p.screenshot({ path: join(FOTOS, 'escuro-contrato.png') }); }
  for (const [r, s] of [['frota', '.fr-filtros'], ['movCombustivel', '.mv-chips'], ['pdiario', '.v283-f']]) { await ir(p, r, 900); const x = (await p.evaluate((q) => window.__medir(q), s)).filter((t) => !/^quadro/.test(t)); ok(!x.length, `tela ${r}: legível ${x.slice(0, 4).join(', ')}`); }
  ok(!p.erros.length, 'sem erro de página ' + p.erros.slice(0, 2).join(' | ')); await p.context().close();

  console.log('\n2. cores próprias: quadro preto e fundo vermelho');
  p = await abrir(CORES); const antes = await p.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['consumos', 'produtos', 'fin'].includes(d.colecao)).map((d) => [d.id, d.versao])));
  await janelas(p, 'computador', ALGUMAS.filter((m) => m !== 'abLenha' && m !== 'compras'));
  await p.evaluate(() => { SV = 'combustivel'; }); await ir(p, 'setor-combustivel', 900); await ir(p, 'consumos/novo', 900);
  if (FOTOS) await p.screenshot({ path: join(FOTOS, 'cores-abastecimento.png') });
  ok(!(await p.evaluate(() => window.__medir('.veu.jan'))).length, 'novo abastecimento do Setor de Combustível legível');
  ok(await p.evaluate(() => { const l = getComputedStyle(document.querySelector('.veu.jan')).backgroundColor.match(/[\d.]+/g).map(Number); return (/srgb/.test(getComputedStyle(document.querySelector('.veu.jan')).backgroundColor) ? l[0] * 255 : l[0]) < 110; }), 'o fundo forte fica apagado em volta da janela');
  const abas = await p.evaluate(() => window.__medir('#jbBarra')); ok(!abas.length, 'abas do topo legíveis ' + abas.slice(0, 3).join(', '));

  console.log('\n3. comprovante, ver e editar');
  const id = await p.evaluate(() => DATA.consumos.find((x) => x.setor === 'combustivel').id); await ir(p, 'consumos', 900); await ir(p, 'consumos/' + id, 1100);
  const cp = await p.evaluate(() => window.__medir('.cpv-veu .cpv')); ok(!cp.length, 'comprovante do lançamento legível ' + cp.slice(0, 4).join(', '));
  if (FOTOS) await p.screenshot({ path: join(FOTOS, 'cores-comprovante.png') });
  await p.evaluate(() => { const b = [...document.querySelectorAll('.cpv-veu button')].find((x) => /ver lan/i.test(x.textContent)); if (b) b.click(); }); await p.waitForTimeout(900);
  const vr = await p.evaluate(() => window.__medir('.veu.jan')); ok(!vr.length, 'ver o lançamento: legível ' + vr.slice(0, 4).join(', '));
  ok(antes === await p.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['consumos', 'produtos', 'fin'].includes(d.colecao)).map((d) => [d.id, d.versao]))), 'nada foi gravado');
  ok(!p.erros.length, 'sem erro de página ' + p.erros.slice(0, 2).join(' | ')); await p.context().close();
  p = await abrir(CORES, { w: 390, h: 844 }); await janelas(p, 'celular', ['consumos', 'contratos', 'alimentacao', 'clientes', 'pmaromba']); ok(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), 'celular: nada passa da largura da tela'); await p.context().close();

  console.log('\n4. no claro nada muda');
  p = await abrir({ p: 'azulclaro', m: 'claro' }); const dif = [];
  for (const m of ['consumos', 'contratos', 'clientes']) { await ir(p, m + '/novo', 800); dif.push(...await p.evaluate((q) => { const st = document.getElementById('v385-escuro'), ler = () => [...document.querySelectorAll('.veu.jan,.veu.jan *,.aba-t,.aba-t *')].map((e) => { const g = getComputedStyle(e); return [g.color, g.backgroundColor, g.backgroundImage, g.borderTopColor, g.boxShadow, g.stroke].join('|'); });
    const a = ler(); st.disabled = true; const b = ler(); st.disabled = false; return a.map((x, i) => (x === b[i] ? null : q + ' ' + i)).filter(Boolean); }, m)); }
  ok(!dif.length, 'as mesmas cores com e sem o bloco ' + dif.slice(0, 3).join(', ')); await p.context().close();
} catch (e) { console.error(e); falhas++; }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nModo escuro: tudo certo');
process.exit(falhas ? 1 : 0);
