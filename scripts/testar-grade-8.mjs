#!/usr/bin/env node
// Teste da grade de 8 pontos (V362), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
//   1. os espaços das telas ficam na régua do 8 (ou do 4, no detalhe miúdo)
//   2. telas de todos os setores, no computador e no celular: mesmos botões, nada passa da largura, nenhum texto passa a ser
//      cortado e nenhuma lista fica muito mais comprida
//   3. janelas de lançamento: mesmos campos, nada passa da largura
//   4. impressão, folha de documento, planilha e cupom guardam a medida de sempre
//   5. a chave é só do dono, grava só config/aparencia → grade8, vale na hora e o aparelho lembra
//   6. as páginas próprias da nuvem levam a mesma régua
// TODAS=1 confere todas as telas que o programa tem no código (demora uns minutos).
// Uso: node scripts/construir.mjs && node scripts/testar-grade-8.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { FORA_DA_GRADE } from './grade-8.mjs';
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

const iniciar = ({ codigo, docs, uid, dono, modo, grade }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO', 'u_OUTRA'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, ...(grade === false ? { grade8: false } : {}), tema: { m: modo, p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: uid, name: 'Pessoa Teste', avatarUrl: '', isOwner: dono, canEdit: true }), id: async () => uid, isOwner: () => dono, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir({ w = 1360, h = 860, uid = 'u_DONO', dono = true, modo = 'claro', rota = 'setores', grade, lembra } = {}) {
  const cel = w < 600;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date('2026-11-20T10:00:00-03:00') });
  if (lembra) await page.addInitScript(() => { try { localStorage.setItem('jb_espacos', '0'); } catch (e) {} });
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, uid, dono, modo, grade });
  await page.goto(base + '/saida/claude.html#/' + rota);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  return page;
}
const ir = async (page, r) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(350); };

const medidor = () => {
  const H = document.documentElement;
  const ver = () => ({ larg: H.scrollWidth - innerWidth, alt: document.querySelector('#conteudo').scrollHeight,
    bot: [...document.querySelectorAll('#conteudo button,#conteudo a,#conteudo input,#conteudo select')].filter((e) => e.offsetParent).length,
    cort: [...document.querySelectorAll('#conteudo *')].filter((e) => e.offsetParent && !e.childElementCount && e.textContent.trim().length > 1 && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis' && /hidden|clip/.test(getComputedStyle(e).overflowX)).map((e) => e.textContent.trim().slice(0, 30)) });
  window.__grade = (fora) => {
    H.classList.add('sem-grade'); const a = ver(); H.classList.remove('sem-grade'); const d = ver(); let t = 0, b = 0;
    for (const e of document.querySelectorAll('#conteudo *')) { if (!e.offsetParent || e.closest('svg,' + fora)) continue; const c = getComputedStyle(e), caixa = /^(checkbox|radio)$/.test(e.type || '');
      const v = [c.paddingTop, c.paddingBottom, c.paddingLeft, c.paddingRight, ...(caixa ? [] : [c.marginTop, c.marginBottom]), ...(/flex|grid/.test(c.display) ? [c.rowGap, c.columnGap] : [])];
      for (const x of v) { const n = Math.abs(parseFloat(x)); if (!n) continue; t++; if (n <= 1.5 || n % 4 === 0) b++; } }
    return { a, d, t, b, corta: d.cort.filter((x) => !a.cort.includes(x)) };
  };
};
const ROTAS = ['setores', 'setor-producao', 'pmaromba', 'pfornadas', 'pdiario', 'setor-vendas', 'vendas', 'precos', 'setor-financeiro', 'fpagar', 'fcentral', 'fcal', 'setor-lenha', 'pagar', 'lenhaDiario', 'setor-combustivel', 'combEntrega', 'despEnt', 'frota', 'pnEstoque', 'setor-almox', 'almProdutos', 'almEstoque', 'almoco', 'setor-barro', 'barroCusto', 'setor-paletes', 'setor-fiscal', 'setor-control', 'ctlDRE', 'ctlCustos', 'jbc', 'painel', 'funcionarios', 'feriasctrl', 'alertas', 'folha', 'jornada', 'relatorios', 'pontoGestao', 'config'];
const rotasTodas = () => { const s = readFileSync(join(RAIZ, 'app/jb-gestao.html'), 'utf8'); return [...new Set([...s.matchAll(/['"`]#\/([A-Za-z][\w-]*)/g)].map((m) => m[1]))].filter((r) => r !== 'undefined'); };
async function varrer(page, rotas, nome) {
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' }); await page.evaluate(medidor);
  const p = { bot: [], larg: [], corta: [], alt: [] }; let t = 0, b = 0;
  for (const r of rotas) { await ir(page, r); const x = await page.evaluate((f) => window.__grade(f), FORA_DA_GRADE); t += x.t; b += x.b;
    if (x.a.bot !== x.d.bot) p.bot.push(r); if (x.d.larg > Math.max(1, x.a.larg)) p.larg.push(r + ' ' + x.d.larg); if (x.corta.length) p.corta.push(r + ': ' + x.corta.slice(0, 2).join(' | ')); if (x.a.alt > 900 && x.d.alt > x.a.alt * 1.18) p.alt.push(r + ' ' + Math.round((x.d.alt / x.a.alt - 1) * 100) + '%'); }
  ok(b / t > 0.98, `${nome}: ${(b / t * 100).toFixed(1)}% dos espaços na régua em ${rotas.length} telas`);
  ok(!p.bot.length, `${nome}: os mesmos botões e campos de antes ${p.bot.join(' ')}`);
  ok(!p.larg.length, `${nome}: nada passa da largura da tela ${p.larg.join(' ')}`);
  ok(!p.corta.length, `${nome}: nenhum texto passou a ser cortado ${p.corta.slice(0, 6).join(' ;; ')}`);
  ok(!p.alt.length, `${nome}: nenhuma tela ficou muito mais comprida ${p.alt.join(' ')}`);
  ok(!page.erros.length, `${nome}: sem erro de página ${page.erros.slice(0, 2).join(' | ')}`);
}

try {
  const rotas = process.env.TODAS ? rotasTodas() : ROTAS;
  console.log('\n1 e 2. telas de todos os setores');
  const page = await abrir(); await varrer(page, rotas, 'computador');
  const cel = await abrir({ w: 390, h: 844 }); await varrer(cel, rotas, 'celular');
  const botoes = (p) => p.evaluate(() => [...document.querySelectorAll('#conteudo .acoes .btn:not(.min)')].filter((e) => e.offsetParent).map((e) => [parseFloat(getComputedStyle(e).minHeight), e.getBoundingClientRect().height]));
  for (const r of ['setor-combustivel', 'setor-almox', 'setor-producao', 'fpagar', 'funcionarios']) { await ir(page, r); await ir(cel, r); await page.waitForTimeout(300); const a = await botoes(page), b = await botoes(cel);
    ok(a.length && b.length && a.every((x) => x[0] % 8 === 0 && x[1] >= 40) && b.every((x) => x[0] % 8 === 0 && x[1] >= 48), `${r}: botões do alto na régua, com 40 ou mais no computador e 48 ou mais no celular`); }

  console.log('\n3. janelas de lançamento');
  for (const [p, n] of [[page, 'computador'], [cel, 'celular']]) for (const [r, t] of [['setor-combustivel', 'Novo abastecimento'], ['setor-combustivel', 'Lançar perda'], ['setor-paletes', 'Nova movimentação'], ['funcionarios', 'Nova admissão'], ['despEnt', 'Lançar despesa de entrega']]) {
    await p.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove())); await ir(p, 'setores'); await ir(p, r);
    await p.locator('#conteudo button:visible, #conteudo a:visible').filter({ hasText: t }).first().click(); await p.waitForTimeout(700);
    const x = await p.evaluate(() => { const v = [...document.querySelectorAll('.veu')].pop(); const m = () => [[...v.querySelectorAll('button,a,input,select,textarea')].filter((e) => e.offsetParent).length, [...v.querySelectorAll('input,select,textarea,.btn')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length]; const H = document.documentElement; H.classList.add('sem-grade'); const a = m(); H.classList.remove('sem-grade'); return [a, m()]; });
    ok(x[0][0] === x[1][0] && x[1][0] > 5 && x[1][1] === 0, `${n}: ${t} com os mesmos ${x[1][0]} campos e botões, tudo dentro da tela`);
  }
  await cel.context().close(); await page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));

  console.log('\n4. impressão, documento e cupom');
  const medida = () => { const d = document.createElement('div'); d.innerHTML = '<div class="painel" id="gA"></div><div class="fvd" id="gB"><div style="padding:var(--jbg14,14px)"></div></div><div class="cupom" id="gC"><div class="cp-sep"></div></div>'; document.querySelector('#conteudo').append(d); const raiz = getComputedStyle(document.documentElement).getPropertyValue('--jbg14').trim(); const r = [raiz, getComputedStyle(d.querySelector('#gB>div')).paddingTop, getComputedStyle(d.querySelector('.cp-sep')).marginTop]; d.remove(); return r; };
  ok(JSON.stringify(await page.evaluate(medida)) === '["16px","14px","7px"]', 'na tela a régua vale; na folha de documento e no cupom, a medida de sempre');
  await page.emulateMedia({ media: 'print' }); ok(JSON.stringify(await page.evaluate(medida)) === '["","14px","7px"]', 'na impressão a régua não existe: sai igual a antes'); await page.emulateMedia({ media: 'screen' });

  console.log('\n5. a chave do dono');
  await ir(page, 'config'); const chave = page.locator('#grade8Chk');
  ok(await chave.count() === 1 && await chave.isChecked(), 'o dono vê a chave, já marcada');
  const antes = await page.evaluate(() => JSON.stringify(APARENCIA)); await chave.uncheck(); await page.waitForTimeout(500);
  const dep = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('sem-grade'), ap: JSON.stringify(APARENCIA), g: getComputedStyle(document.documentElement).getPropertyValue('--jbg14').trim(), l: localStorage.getItem('jb_espacos') }));
  const A = JSON.parse(antes), D = JSON.parse(dep.ap); delete D.grade8; delete A.grade8;
  ok(dep.cls && dep.g === '' && dep.l === '0', 'desmarcar volta aos espaços de antes na hora');
  ok(JSON.stringify(A) === JSON.stringify(D) && JSON.parse(dep.ap).grade8 === false, 'grava só o campo grade8');
  await chave.check(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => !document.documentElement.classList.contains('sem-grade') && localStorage.getItem('jb_espacos') === null), 'marcar liga de novo');
  const outra = await abrir({ uid: 'u_OUTRA', dono: false, rota: 'config' });
  ok(await outra.locator('#grade8Chk').count() === 0, 'outra pessoa não vê a chave');
  ok(await outra.evaluate(async () => { await JB_ESPACOS.definir(false); return !document.documentElement.classList.contains('sem-grade'); }), 'nem consegue desligar'); await outra.context().close();
  const desl = await abrir({ grade: false, lembra: true }); ok(await desl.evaluate(() => document.documentElement.classList.contains('sem-grade')), 'desligada pelo dono: abre desligada'); await desl.context().close();
  const volt = await abrir({ lembra: true }); ok(await volt.evaluate(() => !document.documentElement.classList.contains('sem-grade')), 'aparelho que lembrava desligada acompanha quando o dono religa'); await volt.context().close();

  console.log('\n6. páginas da nuvem');
  for (const f of ['motorista', 'funcionario', 'admin', 'ponto']) { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true }); await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); const p = await c.newPage(); await p.goto(`${base}/dist/${f}.html`); await p.waitForTimeout(500);
    const x = await p.evaluate(() => [getComputedStyle(document.documentElement).getPropertyValue('--jbg14').trim(), document.documentElement.scrollWidth - innerWidth]); ok(x[0] === '16px' && x[1] <= 1, `${f}: mesma régua e nada passa da largura`); await c.close(); }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exitCode = falhas ? 1 : 0;
