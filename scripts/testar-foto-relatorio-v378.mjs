#!/usr/bin/env node
// V378 (30/12/2026): relatórios do Fluxo de caixa por foto no WhatsApp, igual ao resumido da Lenha — no celular abre o compartilhar com a foto,
// no computador copia; relatório comprido vira mais de uma foto. Programa REAL (saida/claude.html) e banco central simulado, com nomes e valores
// inventados. Uso: node scripts/construir.mjs && node scripts/testar-foto-relatorio-v378.mjs   (FOTOS=<pasta> guarda as imagens)
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const cod = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const http = createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(readFileSync(join(RAIZ, 'saida/claude.html'))); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${http.address().port}`;
const h = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
const FIN = {}; const por = (r) => { const k = r.data.slice(0, 7) + '-s' + (h(r.id) % 8); (FIN[k] = FIN[k] || { chave: k, items: {} }).items[r.id] = { tipo: 'regcx', saldo: false, obs: '', criadoEm: '2026-12-10T12:00:00.000Z', criadoPor: 'u_D', alteradoEm: '2026-12-10T12:00:00.000Z', alteradoPor: 'u_D', ...r }; };
/* dia 08: curto; dia 09: comprido (45 linhas), com uma descrição enorme */
por({ id: 'a1', data: '2026-12-08', ordem: 1, mov: 'E', saldo: true, soEstes: true, valor: 1000, descricao: 'SALDO DE ABERTURA', banco: 'CORA' });
por({ id: 'a2', data: '2026-12-08', ordem: 2, mov: 'E', valor: 500, descricao: 'CLIENTE EXEMPLO', banco: 'PICPAY' }); por({ id: 'a3', data: '2026-12-08', ordem: 3, mov: 'S', valor: 250, descricao: 'DESPESA EXEMPLO', banco: 'CORA' });
for (let i = 1; i <= 45; i++) por({ id: 'b' + i, data: '2026-12-09', ordem: i, mov: i % 5 ? 'S' : 'E', valor: i % 5 ? 10 : 100, descricao: i === 7 ? 'DESCRIÇÃO MUITO COMPRIDA DE EXEMPLO PARA CONFERIR QUE O TEXTO QUEBRA EM DUAS LINHAS E NUNCA SAI CORTADO NA FOTO' : 'LINHA EXEMPLO ' + i, banco: i % 5 ? 'CORA' : 'PICPAY' });
const ini = ({ codigo, FIN, modo }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: ['u_D'] });
  srv.estado.gravarDireto('acesso', 'u_D', { id: 'u_D', nome: 'Pessoa de Teste', papel: 'admin', ativo: true }); srv.estado.gravarDireto('config', 'aparencia', { id: 'aparencia', vidroTodos: true });
  Object.entries(FIN).forEach(([k, d]) => srv.estado.gravarDireto('fin', k, d)); window.__srv = srv;
  const vz = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const us = { me: async () => ({ id: 'u_D', name: 'Pessoa de Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_D', isOwner: () => true, canEdit: () => true, profiles: async (i) => Object.fromEntries(i.map((x) => [x, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vz : n === 'user' ? us : n === 'mcp' ? srv.mcp : null) };
  window.__env = []; if (modo !== 'pc') { navigator.canShare = () => true; navigator.share = async (o) => { if (modo === 'nega') throw new DOMException('x', 'NotAllowedError'); if (window.__desiste) throw new DOMException('x', 'AbortError'); window.__env.push({ text: o.text, f: await Promise.all(o.files.map(async (f) => { const im = await createImageBitmap(f); return { n: f.name, t: f.type, w: im.width, h: im.height }; })) }); }; }
};
let falhas = 0, feitas = 0; const ok = (c, m, d) => { feitas++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      detalhe: ' + JSON.stringify(d).slice(0, 900)); } };
const nav = await chromium.launch(); const erros = [];
async function abrir(modo) {
  const ctx = await nav.newContext({ ...(modo === 'pc' ? { viewport: { width: 1360, height: 900 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), timezoneId: 'America/Fortaleza', acceptDownloads: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); if (modo === 'pc') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
  const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(String(e && e.message))); p.on('console', (m) => { if (m.type() === 'error' && /foto do relat/.test(m.text())) erros.push(m.text()); });
  await p.clock.install({ time: new Date('2026-12-14T13:00:00Z') }); await p.clock.resume(); await p.addInitScript(ini, { codigo: cod, FIN, modo }); await p.goto(url);
  await p.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado, null, { timeout: 60000 }); await p.waitForTimeout(700);
  const ir = async (r) => { await p.evaluate((x) => { document.querySelectorAll('.veu,.dc-pop').forEach((v) => v.remove()); JBNAV.ir(x); }, r); await p.waitForTimeout(900); };
  const env = () => p.evaluate(() => { const x = window.__env; window.__env = []; return x; }); const avisos = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | '));
  const menu = async (sel, ...ls) => { await p.click(sel); for (const l of ls) { await p.waitForTimeout(250); await p.click(`.dc-pop button:has-text("${l}")`); } await p.waitForTimeout(1300); };
  return { ctx, p, ir, env, avisos, menu };
}
try {
  console.log('celular'); { const { ctx, p, ir, env, menu } = await abrir('cel'); const fin = () => p.evaluate(() => JSON.stringify([...(DATA.fin || []), ...(DATA.fTitulos || [])])); const antes = await fin();
    await ir('#/ffluxo/2026-12-08'); const bt = await p.evaluate(() => { const b = document.querySelector('#rxFoto'), r = b.getBoundingClientRect(); return { t: b.textContent.trim(), a: r.height, dentro: r.left >= 0 && r.right <= innerWidth }; });
    ok(bt.t === 'Enviar foto no WhatsApp' && bt.a >= 44 && bt.dentro, 'botão à vista, no tamanho do dedo', bt);
    await p.click('#rxFoto'); await p.waitForTimeout(1200); let e = await env();
    ok(e.length === 1 && e[0].f.length === 1 && e[0].f[0].t === 'image/png' && e[0].f[0].w === 1440, 'dia curto: uma foto, direto no compartilhar', e);
    ok(/08\/12\/2026/.test(e[0].text) && /Entrada: R\$\s1\.500,00/.test(e[0].text) && /Saída: R\$\s250,00/.test(e[0].text) && /Restante: R\$\s1\.250,00/.test(e[0].text), 'vai junto o texto com entrada, saída e restante', e[0].text);
    await ir('#/ffluxo/2026-12-09'); await p.click('#rxFoto'); await p.waitForTimeout(1500); e = await env(); ok(e[0].f.length === 2 && /_foto_1\.png$/.test(e[0].f[0].n) && e[0].f.every((f) => f.h <= 3800), 'dia comprido: duas fotos num envio só, no tamanho de ler', e);
    const d = await p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, f0 = g.fillText, r0 = g.fillRect, T = [], C = new Set(); g.fillText = function (t, x, y) { const w = this.measureText(t).width; T.push([t, this.textAlign === 'right' ? x - w : x, this.textAlign === 'right' ? x : x + w, this.canvas.width / 2]); C.add(this.fillStyle); return f0.apply(this, arguments); }; g.fillRect = function () { C.add(this.fillStyle); return r0.apply(this, arguments); };
      const P = { ...JB_REGCX.periodo('2026-12-09', '2026-12-09'), de: '2026-12-09', ate: '2026-12-09' }; const cv = JB_FOTO_REL.desenhar(JB_REGCX.docCaixa(P, true), { titulo: 'Fluxo de caixa', sub: 'teste' }); g.fillText = f0; g.fillRect = r0; const tx = T.map((x) => x[0]);
      return { n: cv.length, fora: T.filter((x) => x[1] < 0 || x[2] > x[3]).map((x) => x[0]), cores: [...C], linhas: Array.from({ length: 45 }, (_, i) => i + 1).filter((i) => i !== 7 && tx.filter((t) => t === 'Linha Exemplo ' + i).length !== 1), compr: tx.join(' ').includes('Nunca Sai Cortado na Foto') || /nunca sai cortado na foto/i.test(tx.join(' ')), cab: tx.filter((t) => t === 'Descrição').length, pag: tx.filter((t) => /Foto \d de 2/.test(t)).length, img: cv.map((c) => c.toDataURL()) }; });
    ok(!d.fora.length && !d.linhas.length && d.compr, 'as 45 linhas aparecem uma vez cada, sem texto cortado', [d.fora, d.linhas, d.compr]);
    ok(['#2f5597', '#c8141f', '#387640'].every((c) => d.cores.includes(c)), 'entrada azul, saída vermelha e restante verde', d.cores); ok(d.cab === 2 && d.pag === 2, 'a segunda foto repete o título das colunas e diz "Foto 2 de 2"', [d.cab, d.pag]);
    if (FOTOS) d.img.forEach((u, i) => writeFileSync(join(FOTOS, `foto-${i + 1}.png`), Buffer.from(u.split(',')[1], 'base64')));
    await p.click('[data-rxm=per]'); await p.waitForTimeout(600); await p.click('#rxFoto'); await p.waitForTimeout(1200); e = await env(); ok(e.length === 1 && e[0].f.length === 1 && /01\/12\/2026 a 14\/12\/2026/.test(e[0].text), 'por período: o resumo dos dias numa foto', e);
    await menu('#rxRel', 'Enviar foto'); e = await env(); ok(e.length === 1, 'também pelo menu Relatório', e);
    await p.evaluate(() => { window.__desiste = 1; }); await p.click('#rxFoto'); await p.waitForTimeout(900); ok(await p.evaluate(() => !document.querySelector('.jfr') && !document.querySelector('.toast.erro')), 'desistir do envio não abre nada nem mostra erro'); await p.evaluate(() => { window.__desiste = 0; });
    await ir('#/ffluxo/previsto'); await menu('#ffExp', 'ltimos 6 meses', 'Enviar foto'); e = await env(); ok(e.length === 1 && /Fluxo de caixa realizado/.test(e[0].text), 'Previsto e realizado também manda foto', e);
    await ir('#/fResumo'); await menu('#rfRel', 'Enviar foto'); e = await env(); ok(e.length === 1 && /Resumo financeiro/.test(e[0].text), 'Resumo financeiro do dia também manda foto', e);
    ok(antes === await fin(), 'mandar foto não muda nada no Financeiro'); await ctx.close(); }
  console.log('aparelho que não deixa enviar direto'); { const { ctx, p, ir } = await abrir('nega'); await ir('#/ffluxo/2026-12-08'); await p.click('#rxFoto'); await p.waitForTimeout(1300);
    const j = await p.evaluate(() => { const v = document.querySelector('.jfr'); const m = document.querySelector('.veu .modal').getBoundingClientRect(); return v && { img: v.querySelectorAll('img').length, ok: [...v.querySelectorAll('img')].every((i) => i.naturalWidth > 0), t: document.querySelector('.veu .modal').innerText, cabe: m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight + 1 }; });
    ok(j && j.img === 1 && j.ok && /Segure o dedo na foto/.test(j.t) && j.cabe, 'mostra a foto para segurar o dedo ou baixar', j);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.click('[data-fb="0"]')]); ok(dl && /\.png$/.test(dl.suggestedFilename()), 'baixa a foto', dl && dl.suggestedFilename());
    await p.click('.veu [data-r]'); ok(await p.evaluate(() => !document.querySelector('.jfr')), 'fecha a janela'); await ctx.close(); }
  console.log('computador'); { const { ctx, p, ir, avisos } = await abrir('pc'); await ir('#/ffluxo/2026-12-08'); ok((await p.textContent('#rxFoto')).trim() === 'Copiar foto para o WhatsApp', 'no computador o botão copia');
    await p.click('#rxFoto'); await p.waitForTimeout(1200); const c = await p.evaluate(async () => { const it = await navigator.clipboard.read(); const im = await createImageBitmap(await it[0].getType('image/png')); return [im.width, im.height]; }).catch((e) => String(e));
    ok(c[0] === 1440 && c[1] > 600 && /Foto copiada/.test(await avisos()), 'a foto vai para a área de transferência', [c, await avisos()]);
    await ir('#/ffluxo/2026-12-09'); await p.click('#rxFoto'); await p.waitForTimeout(1500); ok(await p.evaluate(() => document.querySelectorAll('.jfr img').length === 2 && document.querySelectorAll('.jfr [data-fc]').length === 2), 'com duas fotos, abre a janela para copiar uma de cada vez');
    if (FOTOS) await p.screenshot({ path: join(FOTOS, 'computador-duas.png') }); await p.click('[data-fc="1"]'); await p.waitForTimeout(700); const c2 = await p.evaluate(async () => { const it = await navigator.clipboard.read(); const im = await createImageBitmap(await it[0].getType('image/png')); return im.height; }); ok(c2 !== c[1], 'copia a foto escolhida', c2); await ctx.close(); }
  ok(!erros.length, 'sem erro no programa', erros);
} catch (e) { falhas++; console.error('  ✘ ' + (e && e.stack || e)); } finally { await nav.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s) em ${feitas}.` : `\nTudo certo: ${feitas} conferências.`); process.exit(falhas ? 1 : 0);
