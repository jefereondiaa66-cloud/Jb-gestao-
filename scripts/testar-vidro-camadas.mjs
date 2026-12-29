#!/usr/bin/env node
// Teste do visual "vidro em camadas" (V355), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
//   1. entra sozinho para quem usa o Vidro claro: fundo colorido parado, telas transparentes por cima dele
//   2. telas de todos os setores, no computador e no celular: mesmos botões de antes, nada passa da largura,
//      nenhum texto fica ilegível por causa do visual e as placas não desfocam (só as barras)
//   3. janelas: a de lançamento tem fundo limpo; a pequena deixa a tela aparecer atrás (antes ficava chapada)
//   4. a chave é só do dono, grava só config/aparencia → vidroCamadas, vale na hora e o aparelho lembra
//   5. modo escuro e Controladoria (que tem claro e escuro próprios) continuam legíveis
//   6. na impressão nada disso aparece
// TODAS=1 confere todas as telas que o programa tem no código (demora uns minutos).
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-camadas.mjs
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

const iniciar = ({ codigo, docs, uid, dono, modo, camadas }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO', 'u_OUTRA'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, ...(camadas === false ? { vidroCamadas: false } : {}), tema: { m: modo, p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: uid, name: 'Pessoa Teste', avatarUrl: '', isOwner: dono, canEdit: true }), id: async () => uid, isOwner: () => dono, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

async function abrir({ w = 1360, h = 860, uid = 'u_DONO', dono = true, modo = 'claro', rota = 'setores', camadas, lembra } = {}) {
  const cel = w < 600;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date('2026-11-20T10:00:00-03:00') });
  if (lembra) await page.addInitScript(() => { try { localStorage.setItem('jb_camadas', '0'); } catch (e) {} });
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, uid, dono, modo, camadas });
  await page.goto(base + '/saida/claude.html#/' + rota);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  return page;
}
const ir = async (page, r) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(350); };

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
  window.__comparar = () => {
    const bot = () => [...document.querySelectorAll('#conteudo button,#conteudo a,#conteudo input,#conteudo select')].filter((e) => e.offsetParent).length;
    H.classList.add('sem-camadas'); const a = window.__ler(), ba = bot(); H.classList.remove('sem-camadas'); const d = window.__ler(), bd = bot(), ruim = [];
    for (const i in d) if (d[i][0] < 3.5 && a[i] && d[i][0] < a[i][0] * 0.88) ruim.push(d[i][0].toFixed(2) + ' "' + d[i][1] + '" ' + d[i][2]);
    const desf = [...document.querySelectorAll('#conteudo *')].filter((e) => !e.closest('.ctl-top,.cl-menu') && getComputedStyle(e).backdropFilter !== 'none').length;
    return { ruim, bot: [ba, bd], larg: H.scrollWidth - innerWidth, desf }; };
};
const ROTAS = ['setores', 'setor-producao', 'pmaromba', 'pfornadas', 'setor-vendas', 'vendas', 'precos', 'setor-financeiro', 'fpagar', 'fcentral', 'fcal', 'setor-lenha', 'pagar', 'lenhaDiario', 'setor-combustivel', 'combEntrega', 'despEnt', 'frota', 'pnEstoque', 'setor-almox', 'almProdutos', 'almEstoque', 'almoco', 'setor-barro', 'barroCusto', 'barroReb', 'setor-paletes', 'setor-fiscal', 'setor-control', 'ctlDRE', 'ctlCustos', 'jbc', 'jbcset', 'painel', 'funcionarios', 'folha', 'jornada', 'relatorios', 'pontoGestao', 'config'];
const rotasTodas = () => { const s = readFileSync(join(RAIZ, 'app/jb-gestao.html'), 'utf8'); return [...new Set([...s.matchAll(/['"`]#\/([A-Za-z][\w-]*)/g)].map((m) => m[1]))].filter((r) => r !== 'undefined'); };

async function varrer(page, rotas, nome) {
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' }); await page.evaluate(medidor);
  const p = { ruim: [], bot: [], larg: [], desf: [] };
  for (const r of rotas) { await ir(page, r); const x = await page.evaluate(() => window.__comparar());
    if (x.ruim.length) p.ruim.push(r + ': ' + x.ruim.slice(0, 2).join(' | ')); if (x.bot[0] !== x.bot[1]) p.bot.push(r); if (x.larg > 1) p.larg.push(r + ' ' + x.larg); if (x.desf) p.desf.push(r + ' ' + x.desf); }
  ok(!p.ruim.length, `${nome}: nenhum texto fica ilegível em ${rotas.length} telas ${p.ruim.slice(0, 6).join(' ;; ')}`);
  ok(!p.bot.length, `${nome}: os mesmos botões e campos de antes ${p.bot.join(' ')}`);
  ok(!p.larg.length, `${nome}: nada passa da largura da tela ${p.larg.join(' ')}`);
  ok(!p.desf.length, `${nome}: as placas não desfocam, só as barras ${p.desf.slice(0, 6).join(' ')}`);
  ok(!page.erros.length, `${nome}: sem erro de página ${page.erros.slice(0, 2).join(' | ')}`);
}

try {
  const rotas = process.env.TODAS ? rotasTodas() : ROTAS;
  console.log('\n1. entra sozinho');
  const page = await abrir();
  const est = () => page.evaluate(() => { const g = (s, p) => getComputedStyle(document.querySelector(s), p); return { cls: document.documentElement.className, main: g('.main').backgroundColor, corpo: g('body').backgroundColor, luz: g('body', '::before').backgroundImage, pos: g('body', '::before').position, topo: g('#top').backdropFilter, cartao: g('.spot-card').boxShadow }; });
  let e = await est();
  ok(/vis-vc/.test(e.cls) && !/sem-camadas/.test(e.cls), 'ligado para quem está no Vidro claro');
  ok(e.main === 'rgba(0, 0, 0, 0)' && e.corpo === 'rgba(0, 0, 0, 0)' && /radial-gradient/.test(e.luz) && e.pos === 'fixed', 'o fundo colorido aparece e fica parado');
  ok(/blur/.test(e.topo) && e.cartao !== 'none', 'a barra do topo desfoca o que passa atrás e o cartão tem profundidade');

  console.log('\n2. telas de todos os setores');
  await varrer(page, rotas, 'computador');
  const cel = await abrir({ w: 390, h: 844 }); await varrer(cel, rotas, 'celular'); await cel.context().close();
  /* V364: no celular o topo é cheio; o que rola por trás não aparece atrás do nome do setor (nem na faixa Módulos/Novo do Pessoal) */
  for (const modo of ['claro', 'escuro']) { const c = await abrir({ w: 390, h: 844, modo }), vaza = [];
    for (const r of ['setor-combustivel', 'setor-vendas', 'setor-producao', 'setor-control', 'painel', 'funcionarios']) { await ir(c, r);
      const t = await c.evaluate(() => { const cor = (x) => { const m = /rgba?\(([^)]+)\)|color\(srgb([^)]+)\)/.exec(x); if (!m) return 0; const v = (m[1] || m[2]).split(/[ ,/]+/).filter(Boolean); return v.length > 3 ? +v[3] : 1; };
        const h = document.querySelector('header#top'), g = getComputedStyle(h), f = getComputedStyle(h, '::after'); return { topo: cor(g.backgroundColor), faixa: document.body.classList.contains('dp-cel') ? cor(f.backgroundImage) : 1 }; });
      if (t.topo < 1 || t.faixa < 1) vaza.push(`${r} topo ${t.topo} faixa ${t.faixa}`); }
    ok(!vaza.length, `celular, modo ${modo}: o cabeçalho não deixa aparecer o texto de trás ${vaza.join(' | ')}`); await c.context().close(); }

  console.log('\n3. janelas');
  await ir(page, 'setor-combustivel'); await page.locator('#svCorpo .c2-ola').getByText('Novo abastecimento').first().click(); await page.waitForTimeout(700);
  let j = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.veu.jan')); return { img: c.backgroundImage, bf: c.backdropFilter, cor: c.backgroundColor }; });
  ok(/radial-gradient/.test(j.img) && j.bf === 'none' && !/, 0\)$/.test(j.cor), 'janela de lançamento: fundo limpo, sem borrão');
  await page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove())); await ir(page, 'setores'); await ir(page, 'setor-combustivel');
  await page.locator('.pd350-b').click(); await page.waitForTimeout(500);
  j = await page.evaluate(() => { const v = document.querySelector('.veu:not(.jan)'); return { cor: getComputedStyle(v).backgroundColor, jan: getComputedStyle(v.querySelector('.modal')).backgroundColor }; });
  ok(+(/, ([\d.]+)\)$/.exec(j.cor) || [0, 1])[1] < 0.6, 'janela pequena: a tela continua aparecendo atrás ' + j.cor); ok(!/, 0(\.\d+)?\)$/.test(j.jan), 'e a janela em si é cheia, para ler bem');
  await page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));

  console.log('\n4. a chave do dono');
  await ir(page, 'config'); const chave = page.locator('#vidroCamadasChk');
  ok(await chave.count() === 1 && await chave.isChecked(), 'o dono vê a chave, já marcada');
  const antes = await page.evaluate(() => JSON.stringify(APARENCIA));
  await chave.uncheck(); await page.waitForTimeout(500);
  const dep = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('sem-camadas'), ap: JSON.stringify(APARENCIA), main: getComputedStyle(document.querySelector('.main')).backgroundColor, l: localStorage.getItem('jb_camadas') }));
  const A = JSON.parse(antes), D = JSON.parse(dep.ap); delete D.vidroCamadas; delete A.vidroCamadas;
  ok(dep.cls && dep.main !== 'rgba(0, 0, 0, 0)' && dep.l === '0', 'desmarcar volta ao Vidro claro de antes na hora');
  ok(JSON.stringify(A) === JSON.stringify(D) && JSON.parse(dep.ap).vidroCamadas === false, 'grava só o campo vidroCamadas');
  await chave.check(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => !document.documentElement.classList.contains('sem-camadas') && localStorage.getItem('jb_camadas') === null), 'marcar liga de novo');
  const outra = await abrir({ uid: 'u_OUTRA', dono: false, rota: 'config' });
  ok(await outra.locator('#vidroCamadasChk').count() === 0, 'outra pessoa não vê a chave');
  ok(await outra.evaluate(async () => { await JB_CAMADAS.definir(false); return !document.documentElement.classList.contains('sem-camadas'); }), 'nem consegue desligar'); await outra.context().close();
  const desl = await abrir({ camadas: false, lembra: true }); ok(await desl.evaluate(() => document.documentElement.classList.contains('sem-camadas')), 'desligado pelo dono: abre desligado'); await desl.context().close();
  const volt = await abrir({ lembra: true }); ok(await volt.evaluate(() => !document.documentElement.classList.contains('sem-camadas')), 'aparelho que lembrava desligado acompanha quando o dono religa'); await volt.context().close();

  console.log('\n5. modo escuro e Controladoria');
  const esc = await abrir({ modo: 'escuro' }); await varrer(esc, ['setores', 'setor-producao', 'setor-combustivel', 'fpagar', 'painel', 'almProdutos', 'setor-control', 'ctlDRE', 'ctlCustos'], 'escuro'); await esc.context().close();

  console.log('\n6. impressão');
  await page.emulateMedia({ media: 'print' });
  ok(await page.evaluate(() => !/radial/.test(getComputedStyle(document.body, '::before').backgroundImage)), 'o fundo colorido não sai na impressão');
} catch (err) { console.error(err); falhas++; }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nVidro em camadas: tudo certo');
process.exit(falhas ? 1 : 0);
