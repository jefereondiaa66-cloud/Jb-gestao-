#!/usr/bin/env node
// Teste da hierarquia visual (V366 e V372), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
// Pedido do dono: "todos os painéis como antigamente, só com essa mudança". Compara tela por tela, com a hierarquia desligada e ligada:
//   1. peça por peça, só o botão principal e o número principal mudam: cartões, ícones, cores, letras, larguras, listas e filtros são os mesmos
//   2. os mesmos botões, links e campos, os mesmos textos e os mesmos números, na mesma ordem dentro da página
//   3. todo botão continua tocável, nada passa da largura da tela e o número principal cabe inteiro; há no máximo um principal por tela
//   4. o lançamento de venda e as janelas ficam como estão
//   5. é fixa (V374): não há chave, e nem o que a chave antiga guardou no banco ou no aparelho desliga
//   6. nas telas mais usadas o número principal aparece mesmo maior que os outros, no celular e no computador
// TODAS=1 confere todas as telas que o programa tem (demora uns minutos); SO=pc, SO=390 ou SO=340 confere só uma largura; TELAS=a,b confere só essas.
// Uso: node scripts/construir.mjs && node scripts/testar-hierarquia.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((rq, res) => {
  const p = join(RAIZ, decodeURIComponent(rq.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const DOCS = gerarDadosSinteticos(1, 7);

const iniciar = ({ codigo, docs, uid, dono, modo, hier, antiga }) => {
  /* desligada só aqui no teste, para comparar com o desenho de antes */
  if (hier === false) { const t = () => { if (document.documentElement) document.documentElement.classList.add('sem-hier'); else requestAnimationFrame(t); }; t(); document.addEventListener('DOMContentLoaded', t); }
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO', 'u_OUTRA'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, ...(antiga ? { hierarquia: false } : {}), tema: { m: modo, p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: uid, name: 'Pessoa Teste', avatarUrl: '', isOwner: dono, canEdit: true }), id: async () => uid, isOwner: () => dono, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch(existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {});
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

async function abrir({ w = 1360, h = 860, uid = 'u_DONO', dono = true, modo = 'claro', rota = 'setores', hier, antiga, dia = '2026-11-20T10:00:00-03:00' } = {}) {
  const cel = w < 600;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date(dia) });
  if (antiga) await page.addInitScript(() => { try { localStorage.setItem('jb_hierarquia', '0'); } catch (e) {} });
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, uid, dono, modo, hier, antiga });
  await page.goto(base + '/saida/claude.html#/' + rota);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  return page;
}

/* na mesma tela, sem e com as camadas: botões, largura, texto ilegível e desfoque fora das barras */
const medidor = () => {
  const P = (c) => { let m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(c); if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]]; m = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/.exec(c); return m ? [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]] : null; };
  const sobre = (a, b) => a.map((v, i) => (i < 3 ? v * a[3] + b[i] * (1 - a[3]) : 1));
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const H = document.documentElement; let k = 0;
  window.__ler = () => {
    const esc = H.dataset.jbtemaModo === 'escuro', sem = H.classList.contains('sem-camadas'), R = {};
    const fundo = (e) => { const p = []; for (let x = e; x && x !== H; x = x.parentElement) { const c = getComputedStyle(x), b = P(c.backgroundColor);
      if (/gradient/.test(c.backgroundImage)) { const g = [...c.backgroundImage.matchAll(/rgba?\([^)]*\)|color\(srgb[^)]*\)/g)].map((m) => P(m[0])).filter(Boolean); if (g.length) p.push([0, 1, 2, 3].map((i) => g.reduce((s, v) => s + v[i], 0) / g.length)); }
      if (b && b[3] > 0) p.push(b); if (p.length && p[p.length - 1][3] >= 0.995) break; }
      let f = esc ? [20, 28, 34, 1] : sem ? [244, 244, 246, 1] : [232, 224, 220, 1]; for (let i = p.length - 1; i >= 0; i--) f = sobre(p[i], f); return f; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const t = n.nodeValue.trim(), e = n.parentElement; if (t.length < 2 || !e || /^(SCRIPT|STYLE|OPTION|NOSCRIPT)$/.test(e.tagName)) continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top > 4000) continue; const c = getComputedStyle(e); if (c.visibility === 'hidden' || +c.opacity < 0.3) continue;
      const f = fundo(e), fg = P(c.color); if (!fg) continue; e.__k = e.__k || ++k; R[e.__k] = [con(sobre(fg, f), f), t.slice(0, 30), e.tagName + '.' + String(e.className).slice(0, 30)]; }
    return R; };
};

const ir = async (page, r) => { await page.evaluate((x) => { document.querySelectorAll('.veu,.cpv-veu').forEach((v) => v.remove()); JBNAV.ir('#/' + x); }, r); await page.waitForTimeout(420); await page.evaluate(() => { document.querySelectorAll('.veu,.cpv-veu').forEach((v) => v.remove()); }); };

/* o que a tela mostra: botões e campos, textos e números, sem depender da ordem */
const retrato = () => {
  const C = document.querySelector('#conteudo'), vis = (e) => e.offsetParent !== null, t = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  const nome = (e) => [e.tagName, t(e).slice(0, 60) || e.getAttribute('aria-label') || e.id || e.name || e.className.replace(/\s*hv-\S+/g, '').slice(0, 30), e.getAttribute('href') || ''].join('|');
  const ordem = [...C.querySelectorAll('button,a[href],input,select,textarea,label.btn,[role=button]')].filter(vis).map(nome), inter = [...ordem].sort();
  const numeros = (C.innerText.match(/-?\d[\d.,]*/g) || []).sort();
  return { ordem: ordem.join(' > '), inter, texto: C.textContent.replace(/\s+/g, '').split('').sort().join('').length, numeros, larg: document.documentElement.scrollWidth - innerWidth, alt: C.scrollHeight };
};
/* cada peça da tela, com a aparência que ela tem: na mesma página, com a hierarquia desligada e ligada. Devolve o que mudou fora do principal */
const pecas = () => {
  const H = document.documentElement, els = [...document.querySelectorAll('#conteudo *,#camada *')].filter((e) => !e.closest('.hv-p,.hv-num') && !/^(SCRIPT|STYLE|OPTION)$/.test(e.tagName));
  const P = ['display', 'visibility', 'opacity', 'position', 'fontSize', 'fontWeight', 'fontFamily', 'color', 'backgroundColor', 'backgroundImage', 'borderTopWidth', 'borderTopColor', 'borderLeftWidth', 'borderLeftColor', 'borderRadius', 'boxShadow', 'paddingTop', 'paddingLeft', 'textAlign', 'textTransform', 'letterSpacing', 'order', 'gridColumnStart', 'gridColumnEnd', 'gridTemplateColumns', 'flexWrap', 'alignItems', 'stroke', 'filter', 'transform'];
  const ler = () => els.map((e) => { const c = getComputedStyle(e), b = getComputedStyle(e, '::before'), a = getComputedStyle(e, '::after'), o = {}; for (const k of P) o[k] = c[k]; o.antes = b.content + b.display; o.depois = a.content + a.display; o.larg = Math.round(e.getBoundingClientRect().width); return o; });
  H.classList.add('sem-hier'); const x = ler(); H.classList.remove('sem-hier'); const y = ler(), R = [];
  els.forEach((e, i) => { const fila = e.matches('.hv-ac,.hv-ac>.acoes'), noTopo = !!e.closest('.hv-ac') || !!e.closest('.hv-ult'), emb = !!(e.parentElement && e.closest('.hv-emb') && !e.matches('.hv-emb')); for (const k in x[i]) { if (x[i][k] === y[i][k]) continue;
    if (emb && /^(larg|gridColumn)/.test(k)) continue;   /* cartão principal estreito: o número e o texto dele vão para a linha de baixo do ícone */
   
    if (k === 'larg' && (noTopo || Math.abs(x[i][k] - y[i][k]) <= 1 || e.contains(document.querySelector('#conteudo .hv-ac')) || (e.parentElement && e.parentElement.querySelector(':scope>.hv-ac')) || e.closest('.sec-id,.c2-ola') || e.tagName === 'svg')) continue; if (fila && /^(alignItems|flexWrap|display|gridTemplateColumns)$/.test(k)) continue; if (e.matches('.hv-ult') && /^gridColumn/.test(k)) continue; if (k === 'gridTemplateColumns' && e.matches('.sec-cab,.c2-ola,.c2-acoes-dest')) continue;
    R.push((e.className && e.className.baseVal === undefined ? e.tagName + '.' + String(e.className).slice(0, 30) : e.tagName) + ' "' + e.textContent.trim().slice(0, 18) + '" ' + k + ': ' + String(x[i][k]).slice(0, 24) + ' → ' + String(y[i][k]).slice(0, 24)); } });
  return R;
};
/* com a hierarquia ligada: botões cobertos, número cortado, quantos botões principais */
const exame = () => {
  const C = document.querySelector('#conteudo'), vis = (e) => e.offsetParent !== null, y0 = scrollY, cobertos = [];
  const bs = [...C.querySelectorAll('.hv-ac .btn,.hv-at>*,.hv-1,.sec-cab .btn,.c2-ola button,.c2-ola a,.jbmes button')].filter(vis).slice(0, 60);
  for (const b of bs) { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const h = document.elementFromPoint(x, y); if (!h || !(b.contains(h) || h.contains(b)) && !h.closest('#c2mob,#top,.toast,header')) cobertos.push(b.textContent.trim().slice(0, 30) + ' ← ' + (h ? h.className || h.tagName : 'fora')); }
  scrollTo(0, y0);
  const caixas = [...C.querySelectorAll('.hv-ac .btn,.hv-ac,.sec-cab .sec-id')].filter(vis).map((e) => [e, e.getBoundingClientRect()]); const sobre = [];
  for (let i = 0; i < caixas.length; i++) for (let k = i + 1; k < caixas.length; k++) { const [a, p] = caixas[i], [b, q] = caixas[k]; if (a.contains(b) || b.contains(a)) continue; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3) sobre.push(a.textContent.trim().slice(0, 20) + ' × ' + b.textContent.trim().slice(0, 20)); }
  const fora = (e) => { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.left < b.left - 2 || a.right > b.right + 2; };
  const corta = [...C.querySelectorAll('.hv-num,.hv-ac .btn')].filter((e) => vis(e) && fora(e)).map((e) => e.textContent.trim().slice(0, 24));
  const pr = [...C.querySelectorAll('.hv-ac.hv-l .hv-p')].find(vis), lin = pr && pr.closest('.hv-l'); const peq = innerWidth <= 700 && pr && pr.getBoundingClientRect().width < lin.getBoundingClientRect().width * 0.95 ? Math.round(pr.getBoundingClientRect().width) + ' de ' + Math.round(lin.getBoundingClientRect().width) : '';
  return { cobertos, sobre, corta, peq, p: [...C.querySelectorAll('.hv-p')].filter(vis).length, n1: [...C.querySelectorAll('.hv-1')].filter(vis).length, tem: [...C.querySelectorAll('.hero:not(.pm-lanc),.resumo,.kpis,.vdp-fks3,.vdp-fks4,.vdp-fks5,.v265-kpis')].filter(vis).length };
};
const falta = (a, b) => { const m = new Map(); b.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return a.filter((x) => { const n = m.get(x) || 0; if (n) { m.set(x, n - 1); return false; } return true; }); };
const ROTAS = ['setores', 'setor-producao', 'pmaromba', 'pmarpainel', 'pfornadas', 'setor-vendas', 'vendas', 'painelvendas', 'setor-financeiro', 'fpagar', 'fcentral', 'fBoletos', 'fResumo', 'fLenha', 'setor-lenha', 'compras', 'pagar', 'lenhaDiario', 'setor-combustivel', 'combEntrega', 'despEnt', 'frota', 'pneus', 'setor-almox', 'almProdutos', 'almEntradas', 'almEstoque', 'setor-barro', 'barroCons', 'setor-paletes', 'setor-fiscal', 'setor-control', 'ctlCustos', 'ctlPE', 'jbc', 'setor-fichas', 'painel', 'funcionarios', 'folha', 'jornada', 'pontoGestao', 'extrato', 'config'];
async function todas(page) { const s = readFileSync(join(RAIZ, 'app/jb-gestao.html'), 'utf8'); const fixas = [...s.matchAll(/['"`]#\/([A-Za-z][\w-]*)/g)].map((m) => m[1]).filter((r) => r !== 'undefined');
  const mods = await page.evaluate(() => Object.keys(MODS)); /* fora: ia abre a Inteligência por cima de qualquer tela; diagnostico mostra a hora em que rodou */ return [...new Set([...ROTAS, ...fixas, ...mods, 'ficha/f0048', 'venda/vd00037', 'compra/cmp00375', 'setor-fiscal/notas', 'setor-fiscal/relatorios', 'setor-fiscal/config', 'clRel/estoque', 'clRel/fornecedores', 'combEntrega/lista', 'jbcperm', 'fReceber', 'resumo-dia'])].filter((r) => !/^(ia|diagnostico)$/.test(r)); }

async function varrer(tam, nome) {
  const off = await abrir({ ...tam, hier: false }), on = await abrir(tam);
  const css = { content: '*,*::before,*::after{transition:none!important;animation:none!important}' }; await off.addStyleTag(css); await on.addStyleTag(css); await on.evaluate(medidor);
  const rotas = process.env.TELAS ? process.env.TELAS.split(',') : process.env.TODAS ? await todas(on) : ROTAS, p = { inter: [], num: [], larg: [], cob: [], sobre: [], corta: [], um: [], marca: [], ruim: [], peq: [], mudou: [], ordem: [] };
  for (const r of rotas) {
    await Promise.all([ir(off, r), ir(on, r)]); let a = await off.evaluate(retrato), d = await on.evaluate(retrato);
    for (let k = 0; k < 5 && (falta(a.inter, d.inter).length || falta(a.numeros, d.numeros).length || a.texto !== d.texto || a.ordem !== d.ordem); k++) { await on.waitForTimeout(500); await off.waitForTimeout(500); a = await off.evaluate(retrato); d = await on.evaluate(retrato); }
    const fi = falta(a.inter, d.inter), fn = falta(a.numeros, d.numeros); let e = await on.evaluate(exame);
    if (e.tem && !e.n1) { await on.waitForTimeout(900); e = await on.evaluate(exame); }
    if (fi.length) p.inter.push(r + ': ' + fi.slice(0, 3).join(' ; ')); if (fn.length || a.texto !== d.texto) p.num.push(r + ': ' + fn.slice(0, 4).join(' ') + (a.texto !== d.texto ? ' texto ' + a.texto + '→' + d.texto : ''));
    if (d.larg > 1) p.larg.push(r + ' ' + d.larg); if (e.cobertos.length) p.cob.push(r + ': ' + e.cobertos.slice(0, 2).join(' ; ')); if (e.sobre.length) p.sobre.push(r + ': ' + e.sobre.slice(0, 2).join(' ; ')); if (e.corta.length) p.corta.push(r + ': ' + e.corta.slice(0, 2).join(' ; '));
    if (e.p > 1 || e.n1 > 1) p.um.push(r + ' ' + e.p + '/' + e.n1); if (e.peq) p.peq.push(r + ' ' + e.peq); if (e.tem && !e.n1) p.marca.push(r);
    const z = await on.evaluate(() => { const H = document.documentElement; H.classList.add('sem-hier'); const x = window.__ler(); H.classList.remove('sem-hier'); const y = window.__ler(), R = []; for (const i in y) if (y[i][0] < 3.5 && x[i] && y[i][0] < x[i][0] * 0.88) R.push(y[i][0].toFixed(2) + ' "' + y[i][1] + '"'); return R; });
    if (a.ordem !== d.ordem) p.ordem.push(r); const mu = await on.evaluate(pecas); if (mu.length) p.mudou.push(r + ' (' + mu.length + '): ' + mu.slice(0, 2).join(' | '));
    if (z.length) p.ruim.push(r + ': ' + z.slice(0, 2).join(' | '));
  }
  const m = (l) => l.slice(0, process.env.TODAS ? 40 : 8).join('\n        ');
  ok(!p.mudou.length, `${nome}: peça por peça, só o botão e o número principais mudam ${m(p.mudou)}`);
  ok(!p.inter.length, `${nome}: os mesmos botões, links e campos em ${rotas.length} telas ${m(p.inter)}`);
  ok(!p.ordem.length, `${nome}: tudo no mesmo lugar dentro da página ${m(p.ordem)}`);
  ok(!p.num.length, `${nome}: os mesmos textos e números ${m(p.num)}`);
  ok(!p.larg.length, `${nome}: nada passa da largura da tela ${m(p.larg)}`);
  ok(!p.cob.length, `${nome}: todo botão continua tocável ${m(p.cob)}`);
  ok(!p.sobre.length, `${nome}: nada em cima de nada no alto da tela ${m(p.sobre)}`);
  ok(!p.corta.length, `${nome}: número e botão aparecem inteiros ${m(p.corta)}`);
  ok(!p.um.length, `${nome}: no máximo um botão e um número principais por tela ${m(p.um)}`);
  ok(!p.peq.length, `${nome}: o botão principal ocupa a largura no celular, também depois de a tela se arrumar ${m(p.peq)}`);
  ok(!p.marca.length, `${nome}: toda tela com painel de números tem o principal ${m(p.marca)}`);
  ok(!p.ruim.length, `${nome}: nenhum texto fica ilegível ${m(p.ruim)}`);
  ok(!on.erros.length, `${nome}: sem erro de página ${on.erros.slice(0, 2).join(' | ')}`);
  await off.context().close(); return on;
}

try {
  console.log('\n1. telas, antes e depois');
  const so = process.env.SO; if (so) { await varrer(so === 'pc' ? {} : { w: +so, h: 800 }, so === 'pc' ? 'computador' : so + ' de largura'); throw null; }
  const pc = await varrer({}, 'computador'), cel = await varrer({ w: 390, h: 844 }, 'celular');

  console.log('\n2. o que foi combinado');
  await ir(cel, 'setor-combustivel');
  let e = await cel.evaluate(() => { const b = document.querySelector('.hv-p'), o = [...document.querySelectorAll('.hv-ac .btn:not(.hv-p)')].filter((x) => x.offsetParent); return { t: b.textContent.trim(), alt: b.offsetHeight, primeiro: o.every((x) => x.getBoundingClientRect().top >= b.getBoundingClientRect().bottom - 1), menor: o.every((x) => x.offsetHeight < b.offsetHeight), kpis: [...document.querySelectorAll('.hero>.kpi')].filter((x) => x.offsetParent).length, ic: [...document.querySelectorAll('.hero>.kpi>.ic')].filter((x) => x.offsetParent).length, mes: !!document.querySelector('#svCorpo>.jbmes input[type=month],.jbmes input[type=month]'), rel: [...document.querySelectorAll('.ld-ini')].some((x) => x.offsetParent) }; });
  ok(e.t === 'Novo abastecimento' && e.primeiro && e.menor && e.alt >= 56, `Combustível: "Novo abastecimento" vem primeiro e é o maior (${e.alt} de altura)`); ok(e.kpis >= 10 && e.ic === e.kpis, `os ${e.kpis} cartões de número estão lá, cada um com o seu ícone`); ok(e.mes && e.rel, 'o mês e o Relatório diário continuam no lugar deles');
  await cel.locator('.jbmes [data-jbmes="-1"]').click(); await cel.waitForTimeout(700); ok(/outubro de 2026/.test(await cel.locator('.jbmes').textContent()), 'e o mês continua trocando');
  await ir(cel, 'setor-vendas'); e = await cel.evaluate(() => { const f = (q) => parseFloat(getComputedStyle(document.querySelector(q)).fontSize); return { p: f('.hv-num'), o: Math.max(...[...document.querySelectorAll('.hero>.kpi:not(.hv-1)>.v')].map((x) => parseFloat(getComputedStyle(x).fontSize))), nv: document.querySelector('.hv-at>.hv-p').textContent.trim(), rot: [...document.querySelectorAll('.vc-tab tbody tr:first-child td')].map((x) => getComputedStyle(x, '::before').content).filter((x) => x !== 'none').length }; });
  ok(/^nova venda/i.test(e.nv) && e.p >= e.o * 1.5, `Vendas: "Nova venda" em destaque e o número principal maior (${e.p} contra ${e.o})`); ok(await cel.evaluate(() => document.querySelectorAll('.vc-lanc .jlp').length > 3), 'a lista do setor é a dos cartões (V368), sem depender da hierarquia');
  { const tarja = []; for (const r of ['setor-combustivel', 'setor-vendas', 'setor-financeiro', 'setor-barro', 'setor-almox']) { await ir(cel, r); if (await cel.evaluate(() => [...document.querySelectorAll('#conteudo .hero>.kpi:first-child>.delta,#conteudo .c2-kdest>.delta')].some((x) => x.offsetParent && !/, 0\)$/.test(getComputedStyle(x).backgroundColor)))) tarja.push(r); } ok(!tarja.length, 'o cartão em destaque não tem tarja escura atrás do texto pequeno ' + tarja.join(' ')); }
  await ir(cel, 'vendas'); ok(await cel.evaluate(() => { const b = document.querySelector('.hv-p').getBoundingClientRect(), t = document.querySelector('.sec-cab h1').getBoundingClientRect(); return b.top < t.bottom && b.left > t.right - 2; }), 'nas listas do celular o botão continua ao lado do título');
  await ir(cel, 'setor-producao'); await cel.waitForTimeout(400); ok(await cel.evaluate(() => { const b = document.querySelector('.hv-p'); return /Lançar/.test(b.textContent) && b.offsetHeight >= 56 && b.offsetWidth > 300; }), 'Produção: "Lançar" na largura toda');
  await ir(pc, 'venda/nova'); ok(await pc.evaluate(() => !document.querySelector('#conteudo [class*="hv-"]')), 'lançamento de venda: sem nenhuma mudança');

  /* onde ele mais trabalha: o número principal tem de ser visivelmente maior que os outros da tela */
  for (const [pg, onde] of [[cel, 'celular'], [pc, 'computador']]) for (const r of ['setor-combustivel', 'setor-vendas', 'setor-producao', 'setor-lenha', 'setor-financeiro', 'setor-almox', 'setor-paletes', 'setor-fiscal', 'setor-control']) {
    await ir(pg, r); await pg.waitForTimeout(500);
    const z = await pg.evaluate(() => { const f = (x) => parseFloat(getComputedStyle(x).fontSize), v = (x) => x && x.offsetParent !== null, C = document.querySelector('#conteudo'), n = [...C.querySelectorAll('.hv-num,.hv-1>.v,.pp-hero .pp-kv')].find(v); if (!n) return { t: 0, o: 0 };
      const outros = [...C.querySelectorAll('.kpi>.v,.pp-k b')].filter((x) => v(x) && x !== n && !x.contains(n)).map(f), k = n && n.closest('.hv-1,.kpi') || n; const a = document.createRange(); a.selectNodeContents(n); return { n: n && n.innerText.replace(/\s+/g, ' ').slice(0, 24), t: f(n), o: outros.length ? Math.max(...outros) : 0, cabe: a.getBoundingClientRect().right <= k.getBoundingClientRect().right + 1 }; });
    ok(z.n && z.t >= z.o * 1.12 && z.cabe, `${onde}, ${r}: "${z.n}" aparece maior (${Math.round(z.t)} contra ${Math.round(z.o)}) e inteiro`);
  }

  console.log('\n3. é fixa');
  await ir(pc, 'config'); ok(await pc.locator('#hierarquiaChk').count() === 0, 'não há chave para desligar');
  const antiga = await abrir({ antiga: true, rota: 'setor-combustivel' }); await antiga.waitForTimeout(500);
  ok(await antiga.evaluate(() => APARENCIA.hierarquia === false && !document.documentElement.classList.contains('sem-hier') && !!document.querySelector('#conteudo .hv-p') && !!document.querySelector('#conteudo .hv-num') && localStorage.getItem('jb_hierarquia') === null), 'desligada pela chave antiga, no banco e no aparelho: aparece do mesmo jeito'); await antiga.context().close();
  const outra = await abrir({ uid: 'u_OUTRA', dono: false, rota: 'setor-combustivel' }); await outra.waitForTimeout(400); ok(await outra.evaluate(() => !!document.querySelector('#conteudo .hv-p') && !!document.querySelector('#conteudo .hv-num')), 'vale para as outras pessoas também'); await outra.context().close();

  console.log('\n4. modo escuro e impressão');
  const esc = await abrir({ modo: 'escuro', rota: 'setor-combustivel' }); await esc.evaluate(medidor); const ru = [];
  for (const r of ['setor-combustivel', 'setor-vendas', 'setor-financeiro', 'setor-control', 'ctlCustos', 'fBoletos', 'folha', 'setores']) { await ir(esc, r); const z = await esc.evaluate(() => { const y = window.__ler(), H = document.documentElement; H.classList.add('sem-hier'); const x = window.__ler(); H.classList.remove('sem-hier'); return Object.keys(y).filter((i) => y[i][0] < 3 && x[i] && y[i][0] < x[i][0] * 0.88).map((i) => y[i][0].toFixed(2) + ' "' + y[i][1] + '"'); }); if (z.length) ru.push(r + ': ' + z.slice(0, 3).join(' | ')); }
  ok(!ru.length, 'modo escuro continua legível ' + ru.join('\n        ')); await esc.context().close();
  await ir(pc, 'setor-combustivel'); await pc.emulateMedia({ media: 'print' }); ok(await pc.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.hv-p')).minHeight || 0) !== 50), 'na impressão nada disso vale');
} catch (e) { if (e) falhas++; if (e) console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
/* V372: o dono viu a hierarquia sumir. Em dia com movimento o valor não cabia ao lado do ícone e ficava MENOR que os vizinhos; e o botão perdia o destaque depois de girar o celular */
if (!process.env.SO && !process.env.TELAS) {
  console.log('\n5. dia com movimento, telas de notebook e celular girado');
  const S = ['setor-vendas', 'setor-lenha', 'setor-almox', 'setor-financeiro', 'setor-barro', 'setor-paletes', 'setor-fiscal', 'setor-control', 'painel', 'setor-combustivel', 'setor-producao'];
  const num = () => { const v = (e) => e && e.getClientRects().length > 0, q = ':scope>.v,:scope>.vdp-fkv,:scope>.vdp-iv,:scope>b,:scope>strong,:scope>div>b', c = document.querySelector('#conteudo .hv-1'), n = c && c.querySelector(q); if (!v(n)) return null; const f = (e) => parseFloat(getComputedStyle(e).fontSize), o = [...c.parentElement.children].filter((x) => x !== c && v(x)).map((x) => x.querySelector(q)).filter(v).map(f), g = document.createRange(); g.selectNodeContents(n); return { t: n.textContent.trim().slice(0, 18), f: f(n), viz: Math.max(0, ...o), cabe: n.children.length > 0 || (g.getBoundingClientRect().width <= n.getBoundingClientRect().width + (getComputedStyle(n).textOverflow === 'ellipsis' ? 0.15 : 1) && n.scrollWidth <= n.clientWidth + 1), lc: c.clientWidth }; };
  for (const [w, h] of [[1280, 800], [1366, 768], [1920, 1000], [390, 844]]) {
    const p = await abrir({ w, h, dia: '2026-11-18T16:00:00-03:00' }), mal = [], corta = [], bot = [];
    for (const r of S) { await ir(p, r); await p.waitForTimeout(1500); const x = await p.evaluate(num); if (x) { if (!x.cabe) corta.push(`${r}: ${x.t}`); if (x.viz && x.f < x.viz * 1.25) mal.push(`${r}: ${x.t} com ${x.f} contra ${x.viz}`); }
      const b = await p.evaluate(() => { const a = [...document.querySelectorAll('#conteudo .hv-ac .hv-p')].find((e) => e.offsetParent), o = [...document.querySelectorAll('#conteudo .hv-ac .btn:not(.hv-p)')].filter((e) => e.offsetParent).map((e) => e.offsetHeight); return a && o.length ? [a.offsetHeight, Math.max(...o)] : null; }); if (b && b[0] < b[1] + 8) bot.push(`${r}: ${b[0]} contra ${b[1]}`); }
    ok(!mal.length, `${w}: o número principal é bem maior que os vizinhos ${mal.join(' | ')}`); ok(!corta.length, `${w}: e aparece inteiro ${corta.join(' | ')}`); ok(!bot.length, `${w}: o botão principal é bem maior que os outros ${bot.join(' | ')}`);
    if (w === 390) { const mede = () => p.evaluate(() => { const b = [...document.querySelectorAll('#conteudo .hv-p')].find((e) => e.offsetParent), n = document.querySelector('#conteudo .hv-num'); return [b && b.offsetWidth, b && b.offsetHeight, n && getComputedStyle(n).fontSize].join(' '); }), virou = [];
      for (const r of ['setor-combustivel', 'setor-almox', 'setor-financeiro', 'setor-producao', 'setor-vendas', 'setor-lenha']) { await ir(p, r); await p.waitForTimeout(1300); const a = await mede(); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(700); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(900); const d = await mede(); if (a !== d) virou.push(`${r}: ${a} → ${d}`); }
      ok(!virou.length, `celular girado e desvirado: tudo volta igual ${virou.join(' | ')}`); }
    ok(!p.erros.length, `${w}: sem erro de página ${p.erros.slice(0, 2).join(' | ')}`); await p.context().close();
  }
}
await browser.close(); http.close();
console.log(falhas ? `\nHierarquia visual: ${falhas} falha(s).` : '\nHierarquia visual: tudo certo.'); process.exit(falhas ? 1 : 0);
