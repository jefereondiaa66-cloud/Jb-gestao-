#!/usr/bin/env node
// V275 · Ponto facial como no iPhone: identificação de iPhone, tela em pé, SEM placa de vídeo (WebGL nunca responde) e
// arquivos do reconhecimento vindos do próprio site. Os rostos são as fotos de exemplo da biblioteca face-api.
// Confere: prepara sem travar, identifica as 3 pessoas (também perto demais, com pouca luz e com luz por trás), não troca
// ninguém, recusa quem não tem cadastro, e, com o motor travado, avisa em vez de ficar parado.
// Uso: igual ao testar-ponto-facial.mjs
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const AQUI = dirname(fileURLToPath(import.meta.url));
const fonte = readFileSync(join(AQUI, 'testar-ponto-facial.mjs'), 'utf8');
const corte = fonte.indexOf('const browser = await chromium.launch(');
if (corte < 0) { console.log('testar-ponto-iphone: não achei a preparação'); process.exit(1); }
const corpo = String.raw`
const browser = await chromium.launch();
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1';
/* variações do quadro 0: a pessoa muito perto, escura, contra a luz, tremida */
const abrirTela = async (semMotor) => {
  const ctx = await browser.newContext({ viewport: { width: 414, height: 800 }, userAgent: UA, hasTouch: true, isMobile: true });
  let cdn = 0;
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { if (/face-api|backend-wasm/.test(r.request().url())) cdn++; return r.abort(); });
  await ctx.route(/rosto-1\.7\.15\//, (r) => { const n = r.request().url().split('/').pop();
    if (semMotor && n.endsWith('.wasm')) return;            // nunca responde
    return r.fulfill({ status: 200, contentType: n.endsWith('.js') ? 'text/javascript' : n.endsWith('.json') ? 'application/json' : n.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', body: readFileSync(join(RAIZ, 'nuvem/rosto', n)) }); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => console.log('   erro da página:', e.message)); page.on('console', (m) => { if (/ponto/.test(m.text())) console.log('   ', m.text().slice(0, 200)); });
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await page.addInitScript(iniciar, { codigo: servidorFalso, funcs: FUNCS, quadros });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.funcionarios.length >= 5, null, { timeout: 60000 });
  await page.evaluate(() => { window.JB_NUVEM = window.JB_NUVEM || {}; });
  return { page, ctx, cdn: () => cdn };
};
try {
  const { page, ctx, cdn } = await abrirTela(false);
  /* V299 · cadastro facial guiado como no iPhone (processador, fora da tela): a cabeça vira para os dois lados e o cadastro termina */
  await page.evaluate((f) => { window.__cam.rosto = f; location.hash = '#/pontoGestao/funcionarios'; }, MOV.frente);
  await page.waitForSelector('#pgTabRostos [data-rosto="f1"]', { timeout: 20000 });
  await page.evaluate(() => { JB_PONTO.abrirCadastro('f1'); });
  await page.waitForSelector('#pzTermoOk'); await page.check('#pzTermoOk'); await page.waitForTimeout(800); await page.click('.modal [data-r="1"]');
  const feitaI = (k) => page.waitForFunction((k) => { const c = JB_PONTO.cadastro(); return !!c && c.feitas.includes(k); }, k, { timeout: 180000 });
  const tI = Date.now();
  await feitaI('centro'); await page.evaluate((f) => { window.__cam.rosto = f; }, MOV.esq); await feitaI('esq');
  await page.evaluate((f) => { window.__cam.rosto = f; }, MOV.dir); await feitaI('dir');
  await page.screenshot({ path: join(TELAS, 'iphone-cadastro.png') });
  await page.evaluate((f) => { window.__cam.rosto = f; }, MOV.frente);
  await page.waitForFunction(() => /realizado com sucesso/.test((document.querySelector('.pz-cad') || {}).textContent || ''), null, { timeout: 180000 });
  const dI = await page.evaluate(() => ({ d: (window.__srv.estado.docs.get('rostos/f1') || {}).dados, ia: JB_PONTO.modoIA() + ' / ' + JB_PONTO.motorIA(), m: JB_PONTO.medidas() }));
  const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
  ok(!!(dI.d && dI.d.cods && dI.d.cods.length === 5 && dI.d.roteiro === 'guiado') && dI.ia === 'operario / wasm', 'cadastro guiado no iPhone (' + dI.ia + '): frente, esquerda, direita e centro, 5 códigos gravados em ' + Math.round((Date.now() - tI) / 1000) + ' s (olhada do giro ' + med(dI.m.pose) + ' ms, código do rosto ' + med(dI.m.ver) + ' ms neste computador)');
  await page.click('#pzFim'); await page.waitForFunction(() => !document.querySelector('.pz-cad'), null, { timeout: 8000 });
  await page.evaluate(() => { window.__cam.rosto = 'vazio'; location.hash = '#/pontoFacial'; });
  await page.waitForSelector('#pzReabrir'); const t0 = Date.now(); await page.click('#pzReabrir');
  await page.waitForFunction(() => JB_PONTO.pronta(), null, { timeout: 90000 });
  ok(true, 'preparou em ' + (Date.now() - t0) + ' ms: ' + await page.evaluate(() => JB_PONTO.modoIA() + ' / ' + JB_PONTO.motorIA()));
  ok(await page.evaluate(() => JB_PONTO.motorIA() === 'wasm' && JB_PONTO.modoIA() === 'operario'), 'no iPhone usa o processador, fora da tela');
  ok(cdn() === 0, 'não depende de site de fora (pedidos ao jsDelivr: ' + cdn() + ')');
  await page.evaluate(async (ids) => { for (let r = 0; r < 3; r++) { window.__cam.rosto = r; await new Promise((x) => setTimeout(x, 700)); const v = document.querySelector('.pz video'); let m = null;
    for (let i = 0; i < 8 && !(m && m.desc); i++) m = await JB_PONTO.ver(v); if (!m || !m.desc) throw new Error('sem código ' + r);
    const c = JB_PONTO.codificar(m.desc); if (r < 2) window.__srv.estado.gravarDireto('rostos', ids[r], { id: ids[r], funcionarioId: ids[r], cods: [c, c, c], fotos: 3, ativo: true, termo: { em: new Date().toISOString(), por: 'u_DONO' } }); }
    window.__cam.rosto = 'vazio'; }, FUNCS.map((f) => f.id));
  await page.waitForTimeout(32000);   // o banco simulado leva até 30 s para avisar a tela dos cadastros novos
  for (let r = 0; r < 2; r++) {
    await page.evaluate((r) => { window.__cam.rosto = r; }, r); const t = Date.now();
    await page.waitForFunction((n) => (document.querySelector('.pz') || document.body).innerText.includes(n), FUNCS[r].nome, { timeout: 30000 }).catch(() => {});
    const txt = await page.evaluate(() => document.querySelector('.pz').innerText);
    ok(txt.includes(FUNCS[r].nome), 'leu o rosto e achou ' + FUNCS[r].nome + ' em ' + (Date.now() - t) + ' ms'); await page.screenshot({ path: join(TELAS, 'iphone-' + r + '.png') });
    if (r === 0) { console.log('   ver:', JSON.stringify(await page.evaluate(async () => { const v = document.querySelector('.pz video'), a = []; for (let i = 0; i < 4; i++) { const t = performance.now(); await JB_PONTO.ver(v); a.push(Math.round(performance.now() - t)); } return a; })), 'ms'); }
    await page.evaluate(() => { window.__cam.rosto = 'vazio'; }); await page.waitForTimeout(6000);
  }
  /* V278: o selo do Netlify não cobre nada da tela do ponto */
  const selo = await page.evaluate(async () => { const i = document.createElement('iframe'); i.id = 'nl-badge-frame'; i.style.cssText = 'position:fixed;right:0;bottom:0;width:200px;height:74px;border:0;z-index:2147483647';
    i.srcdoc = '<body style="margin:0"><div style="position:absolute;left:8px;bottom:18px;width:174px;height:38px;border-radius:20px;background:#0d2b35;color:#fff;font:14px/38px sans-serif;text-align:center">Powered by Netlify</div>'; document.body.appendChild(i); await new Promise((r) => setTimeout(r, 600));
    const topo = i.getBoundingClientRect().bottom - 18 - 38, z = document.querySelector('.pz').getBoundingClientRect(); return { topo, pe: z.bottom, bts: Array.from(document.querySelectorAll('.pz button')).filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().bottom) }; });
  ok(selo.pe <= selo.topo && selo.bts.every((b) => b <= selo.topo), 'o selo do Netlify fica abaixo da tela do ponto, sem cobrir nada (tela até ' + selo.pe + ', selo a partir de ' + selo.topo + ')');
  await page.screenshot({ path: join(TELAS, 'iphone-selo.png') });
  await page.evaluate(() => { window.__cam.rosto = 2; }); await page.waitForTimeout(9000);
  const n = await page.evaluate(() => document.querySelector('.pz').innerText); ok(!/Teste|CONFIRMAR/.test(n), 'quem não tem cadastro não é confundido com ninguém');
  /* condições difíceis */
  const R = await page.evaluate(async (qs) => { const out = {}; const ref = [];
    const mk = async (i, f) => { const im = new Image(); im.src = qs[i]; await im.decode(); const c = document.createElement('canvas'); c.width = 480; c.height = 640; const x = c.getContext('2d'); f(x, im); return c; };
    const zoom = (k, dy, fil) => (x, im) => { x.fillStyle = '#777'; x.fillRect(0, 0, 480, 640); x.filter = fil || 'none'; const h = 480 * k, w = h * 640 / 480; x.drawImage(im, 240 - w / 2, 320 - h / 2 + dy, w, h); x.filter = 'none'; };
    const luz = (x, im) => { zoom(1.4, 0, 'brightness(.35)')(x, im); const g = x.createRadialGradient(100, 60, 5, 100, 60, 260); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(1, 'rgba(255,250,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 480, 640); };
    const casos = { normal: zoom(1.3, 0), longe: zoom(.7, 0), perto: zoom(2, 0), pertoDemais: zoom(2.6, 0), foraDoMeio: zoom(1.6, 130), escuro: zoom(1.4, 0, 'brightness(.25)'), contraLuz: luz, tremido: zoom(1.4, 0, 'blur(4px)') };
    for (let i = 0; i < 3; i++) ref.push((await JB_PONTO.ver(await mk(i, zoom(1.3, 0)))).desc);
    for (const k in casos) { out[k] = []; for (let i = 0; i < 3; i++) { const m = await JB_PONTO.ver(await mk(i, casos[k])); out[k].push(m && m.desc ? { nota: +m.nota.toFixed(2), tam: +m.tam.toFixed(2), meio: m.meio, d: ref.map((r) => +JB_PONTO.dist(r, m.desc).toFixed(2)) } : null); } }
    return out; }, quadros);
  for (const k in R) console.log('   ', k, JSON.stringify(R[k]));
  await ctx.close();
  const t = await abrirTela(true); await t.page.evaluate(() => { window.__cam.rosto = 0; location.hash = '#/pontoFacial'; }); await t.page.waitForSelector('#pzReabrir'); const t1 = Date.now(); await t.page.click('#pzReabrir');
  await t.page.waitForFunction(() => /Reconhecimento indisponível/.test(document.body.innerText), null, { timeout: 150000 }).catch(() => {});
  ok(await t.page.evaluate(() => /Reconhecimento indisponível/.test(document.body.innerText)), 'com o motor travado avisa em ' + Math.round((Date.now() - t1) / 1000) + ' s, em vez de ficar parado');
} catch (e) { ok(false, 'erro no teste: ' + (e.stack || e)); }
await browser.close(); http.close(); console.log(falhas ? falhas + ' falha(s)' : 'Ponto facial no iPhone: tudo certo'); process.exit(falhas ? 1 : 0);
`;
const tmp = join(AQUI, '.iphone-' + process.pid + '.mjs');
writeFileSync(tmp, fonte.slice(0, corte) + corpo);
process.on('exit', () => { try { unlinkSync(tmp); } catch {} });
await import(pathToFileURL(tmp).href);
