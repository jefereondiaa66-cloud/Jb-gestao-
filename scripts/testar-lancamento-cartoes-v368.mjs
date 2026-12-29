#!/usr/bin/env node
// Teste do lançamento padrão em cartões empilhados (V368), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
//   1. os quadros "Lançamentos do setor" (Produção, Vendas, Lenha, Almoxarifado, Combustível e Barro) e as listas de lançamentos usam o cartão, com cor e ícone
//   2. nada some: as mesmas linhas, na mesma ordem, com o mesmo valor, e tudo cabe na largura, do celular pequeno ao computador
//   3. no celular o toque abre a ficha (um de cada vez) e os botões Ver, Imprimir, Enviar e Editar fazem o de sempre; no computador a ficha fica ao lado
//   4. cadastros, relatórios e o Setor Pessoal não mudam; nada é gravado só de olhar
//   5. a chave é só do dono, grava só config/aparencia → cartoes, vale na hora e volta tudo como era
// Uso: node scripts/construir.mjs && node scripts/testar-lancamento-cartoes-v368.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((rq, res) => { const p = join(RAIZ, decodeURIComponent(rq.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const DOCS = gerarDadosSinteticos(1, 7), R = { criadoEm: '2026-11-20T08:00:00.000Z', criadoPor: 'u_DONO' };
DOCS.push(['barro', '2026-11-s9', { chave: '2026-11-s9', items: { cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, ...R }, jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', ativo: true, ...R },
  mv1: { id: 'mv1', jbt: 'mov', tipo: 'venda', data: '2026-11-19', ton: 36, carradas: 3, cliente: 'Comprador Teste', valorVenda: 1500, ...R }, en1: { id: 'en1', jbt: 'dsl', tipo: 'entrada', combustivel: 'Diesel S10', data: '2026-11-19', hora: '06:30', litros: 4000, responsavel: 'Resp', ...R } } }]);

const iniciar = ({ codigo, docs, uid, dono, modo, cartoes }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: ['u_DONO', 'u_OUTRA'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, ...(cartoes === false ? { cartoes: false } : {}), tema: { m: modo, p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv; const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: uid, name: 'Pessoa Teste', avatarUrl: '', isOwner: dono, canEdit: true }), id: async () => uid, isOwner: () => dono, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};
const browser = await chromium.launch(existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {});
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir({ w = 1360, h = 860, uid = 'u_DONO', dono = true, modo = 'claro', cartoes } = {}) {
  const cel = w < 600, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date('2026-11-20T10:00:00-03:00') }); await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, uid, dono, modo, cartoes });
  await page.goto(base + '/saida/claude.html#/setores'); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 }); await page.waitForTimeout(1200); return page;
}
const limpa = (p) => p.evaluate(() => document.querySelectorAll('.veu,.cpv-veu').forEach((v) => v.remove()));
const ir = async (p, r) => { await limpa(p); await p.evaluate((x) => JBNAV.ir('#/' + x), r); await p.waitForTimeout(900); };
const banco = (p) => p.evaluate(() => { const o = []; window.__srv.estado.docs.forEach((d, k) => { if (!/^(diagnostico|log|data|uso)\//.test(k)) o.push(k + '=' + JSON.stringify(d.dados)); }); return o.sort().join('\n'); });
const QUADROS = ['setor-producao', 'setor-vendas', 'setor-lenha', 'setor-almox', 'setor-combustivel', 'setor-barro'];
const LISTAS = ['vendas', 'compras', 'consumos', 'movLenha', 'movProducao', 'movCombustivel', 'almMov', 'almEntradas', 'almSaidas', 'fpagar', 'fcaixa', 'fcentral', 'fGerais', 'fdia', 'pmaromba', 'pfornadas', 'pdesenf', 'psecmov', 'barroMov', 'barroDiesel', 'dieselCentral'];
const FORA = ['clientes', 'produtos', 'almItens', 'funcionarios', 'jornada', 'relatorios', 'faud', 'fcad'];
/* o que a lista tem, sem olhar o desenho: a chave da linha e o valor */
const linhas = (p) => p.evaluate(() => [...document.querySelectorAll('#conteudo table.lc tbody tr[data-lc]')].map((r) => (r.dataset.id || r.dataset.mv || r.dataset.oref || r.dataset.mk || r.dataset.go || '') + '|' + ((r.querySelector('.lc-v') || {}).textContent || '').trim()));
const mede = (p) => p.evaluate(() => { const W = document.documentElement.clientWidth, vis = (e) => e.checkVisibility(), L = [...document.querySelectorAll('#conteudo tr.jlp-r,#conteudo .jlps>.jlp')].filter(vis), sai = [], sobre = [];
  L.slice(0, 30).forEach((r) => { const a = r.getBoundingClientRect(); if (a.right > W + 1 || a.left < -1) sai.push(r.textContent.trim().slice(0, 20));
    const T = [...r.querySelectorAll('.lc-t,.lc-v,.jlp-rv,.jlp-rn,.jlp-rq,.jlp-rx,.jlp-rd,.jlp-re,.xl-t,.xl-v')].filter((e) => vis(e) && e.textContent.trim()).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return [e.className, g.getBoundingClientRect()]; }).filter(([, b]) => b.width > 1);
    if (innerWidth <= 900 && [...r.querySelectorAll('td.lc-d,td.lc-m')].some(vis)) sobre.push('coluna antiga à vista: ' + r.textContent.trim().slice(0, 20));
    T.forEach(([c, b]) => { if (b.right > a.right + 1) sai.push(c + ' passa: ' + r.textContent.trim().slice(0, 20)); });
    for (let i = 0; i < T.length; i++) for (let k = i + 1; k < T.length; k++) { const p = T[i][1], q = T[k][1]; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4) sobre.push(T[i][0] + ' × ' + T[k][0] + ': ' + r.textContent.trim().slice(0, 20)); } });
  return { n: L.length, larg: document.documentElement.scrollWidth - W, sai: sai.slice(0, 3), sobre: sobre.slice(0, 3), semCor: L.filter((r) => !/jlp-(fabr|comb|viag|ofic|entr|lenh|perd|outr)\b/.test(r.className)).length, semIc: L.filter((r) => !r.querySelector('.jlp-ri svg,.jlp-i svg')).length }; });

try {
  const pc = await abrir(), sem = await abrir({ cartoes: false }), b0 = await banco(pc);
  console.log('1. Nada some: as mesmas linhas com e sem os cartões'); const dif = [], semCart = [];
  for (const r of LISTAS) { await ir(pc, r); await ir(sem, r); const a = await linhas(pc), b = await linhas(sem); if (!a.length || a.join() !== b.join()) dif.push(`${r} (${a.length}/${b.length})`); if (!(await pc.evaluate(() => document.querySelector('#conteudo tr.jlp-r')))) semCart.push(r); if (await sem.evaluate(() => document.querySelector('#conteudo .jlp-r,#conteudo .jlps'))) semCart.push('desligada: ' + r); }
  ok(!dif.length, `${LISTAS.length} listas com as mesmas linhas, na mesma ordem e com o mesmo valor ${dif.join(', ')}`); ok(!semCart.length, `as ${LISTAS.length} listas usam o cartão; desligada a chave, nenhuma ${semCart.join(', ')}`);
  console.log('2. Quadros "Lançamentos do setor"');
  for (const [p, n] of [[pc, 'computador']]) { const rx = []; for (const q of QUADROS) { await ir(p, q); await p.waitForFunction(() => document.querySelector('.vc-lanc .jlp'), null, { timeout: 6000 }).catch(() => {}); const x = await p.evaluate(() => { const s = document.querySelector('.vc-lanc'); return s ? { n: s.querySelectorAll('.jlp').length, tab: s.querySelectorAll('table').length, lado: !!s.querySelector('.jlp-aside .jlp-cab'), b: s.querySelectorAll('.jlp-aside .jlp-b button').length } : null; }); if (!x || !x.n || x.tab || !x.lado || x.b < 3) rx.push(q + ' ' + JSON.stringify(x)); } ok(!rx.length, `${n}: os ${QUADROS.length} setores com a pilha e a ficha do escolhido ao lado ${rx.join(' ')}`); }
  await ir(pc, 'setor-vendas'); const t1 = await pc.evaluate(() => { const c = document.querySelectorAll('.vc-lanc .jlp'); c[2].querySelector('.jlp-c').click(); return [document.querySelector('.jlp-aside strong').textContent, c[2].querySelector('.xl-t b').textContent]; }); ok(t1[0] === t1[1], 'computador: tocar num cartão troca a ficha ao lado: ' + t1[0]);
  await pc.locator('.jlp-aside .jlp-b button').first().click(); await pc.waitForTimeout(900); ok(await pc.evaluate(() => !!document.querySelector('.cpv-veu,.veu')), '“Ver” abre o comprovante'); await limpa(pc);
  await ir(pc, 'setor-vendas'); await pc.locator('.jlp-aside .jlp-b button', { hasText: 'Editar' }).click(); await pc.waitForTimeout(900); ok(/^#\/(venda|vendas|pedido)\//.test(await pc.evaluate(() => location.hash)), '“Editar” leva ao lançamento: ' + (await pc.evaluate(() => location.hash)));
  await ir(pc, 'setor-almox'); const f0 = await pc.evaluate(() => { document.querySelector('.vc-lanc [data-g="req"]').click(); return document.querySelectorAll('.vc-lanc .jlp').length; }); ok(f0 === 3, `o filtro do quadro continua valendo (Requisições: ${f0})`);

  console.log('3. Cabe na tela, com cor e ícone, sem texto em cima de texto');
  for (const [w, h] of [[1360, 860], [1024, 768], [820, 1100], [390, 844], [340, 720]]) { const p = w === 1360 ? pc : await abrir({ w, h }), rx = []; let n = 0; for (const r of [...LISTAS, ...QUADROS]) { await ir(p, r); const x = await mede(p); n += x.n; if (x.larg > 0 || x.sai.length || x.sobre.length || x.semCor || x.semIc) rx.push(r + ' ' + JSON.stringify(x)); }
    ok(!rx.length && n > 200, `${w} px: ${n} cartões em ${LISTAS.length + QUADROS.length} telas ${rx.slice(0, 5).join(' || ')}`); ok(!p.erros.length, `${w} px: nenhum erro na página ${p.erros.slice(0, 2).join(' | ')}`);
    if (w === 390) {
      console.log('4. No celular: o toque abre a ficha'); await ir(p, 'vendas'); await p.locator('tr.jlp-r').first().tap(); await p.waitForTimeout(250);
      let x = await p.evaluate(() => { const r = document.querySelector('tr.jlp-r'); return { on: r.classList.contains('jlp-on'), dl: r.querySelectorAll('.jlp-lf dl>div').length, b: [...r.querySelectorAll('.vc-rac button')].filter((e) => e.checkVisibility()).length, h: location.hash }; }); ok(x.on && x.dl >= 5 && x.b === 4 && x.h === '#/vendas', `lista: abre a ficha com ${x.dl} campos e os 4 botões, sem sair da tela`);
      await p.locator('tr.jlp-r').nth(2).locator('.jlp-ri').tap(); await p.waitForTimeout(250); ok(await p.evaluate(() => document.querySelectorAll('tr.jlp-on').length === 1 && document.querySelectorAll('.jlp-lf').length === 1 && document.querySelectorAll('tr.jlp-r')[2].classList.contains('jlp-on')), 'um aberto por vez'); await p.locator('tr.jlp-r').nth(2).locator('.jlp-ri').tap(); await p.waitForTimeout(200); ok(await p.evaluate(() => !document.querySelector('tr.jlp-on,.jlp-lf')), 'tocar de novo fecha');
      await p.locator('tr.jlp-r').first().tap(); await p.waitForTimeout(200); await p.locator('tr.jlp-on [data-vcr=ver]').tap(); await p.waitForTimeout(1000); ok(await p.evaluate(() => !!document.querySelector('.cpv-veu,.veu')), '“Ver” abre o comprovante');
      for (const [r, q] of [['vendas', 'tr.jlp-on'], ['setor-lenha', '.vc-lanc .jlp.jlp-on']]) { await ir(p, r); await p.locator(r === 'vendas' ? 'tr.jlp-r .jlp-ri' : '.vc-lanc .jlp-c').nth(1).tap(); await p.waitForTimeout(250); const k = () => p.evaluate((s) => { const e = document.querySelector(s); return e ? (e.dataset.id || e.dataset.vcl) + '|' + [...e.querySelectorAll('.jlp-lf,.jlp-f')].some((x) => x.checkVisibility()) : ''; }, q); const k0 = await k(); await p.evaluate(() => renderTela()); await p.waitForTimeout(900); const k1 = await k(); ok(/\|true$/.test(k0) && k0 === k1, `${r}: a ficha aberta continua aberta quando a tela se atualiza (${k0} → ${k1})`); }
      for (const r of ['vendas', 'almEntradas', 'fcentral']) { await ir(p, r); await p.locator('tr.jlp-r .jlp-ri').first().tap(); await p.waitForTimeout(250); await p.locator('tr.jlp-on .jbl-m').tap(); await p.waitForTimeout(400); x = await p.evaluate(() => { const m = [...document.querySelectorAll('[role=menu]')].filter((e) => e.checkVisibility()).pop(); if (!m) return null; const b = m.getBoundingClientRect(); return { n: m.querySelectorAll('button,a').length, cheio: getComputedStyle(m).backgroundColor === 'rgb(255, 255, 255)', cabe: b.left >= 0 && b.right <= innerWidth + 1 }; });
        await p.locator('tr.jlp-on .jlp-ri').tap(); await p.waitForTimeout(300); const f = await p.evaluate(() => ![...document.querySelectorAll('[role=menu]')].some((e) => e.checkVisibility())); ok(x && x.n >= 3 && x.cabe && x.cheio && f, `${r}: “Mais” abre o menu de sempre (${x && x.n} opções) e fecha`); }
      await ir(p, 'setor-almox'); await p.locator('.vc-lanc .jlp-c').nth(1).tap(); await p.waitForTimeout(250); x = await p.evaluate(() => { const c = document.querySelectorAll('.vc-lanc .jlp'); return { f: !c[1].querySelector('.jlp-f').hidden, outros: [...c].filter((e) => !e.querySelector('.jlp-f').hidden).length, a: c[1].querySelector('.jlp-c').getAttribute('aria-expanded') }; }); ok(x.f && x.outros === 1 && x.a === 'true', 'quadro do setor: a ficha abre embaixo do cartão');
      await ir(p, 'fcentral'); x = await p.evaluate(() => { const b = [...document.querySelectorAll('tr.jlp-r .btn')].find((e) => /^Pagar$/.test(e.textContent.trim()) && e.checkVisibility()); return b ? b.getBoundingClientRect().height : 0; }); ok(x >= 40, `Central de Pagamentos: o “Pagar” continua à vista no cartão fechado (${Math.round(x)} px)`);
      await ir(p, 'fBoletos'); ok(await p.evaluate(() => { const c = [...document.querySelectorAll('.bol-card')]; return c.length > 5 && c.every((e) => e.matches('.jlp-bol') && e.querySelector('[data-bolsel]')); }), 'Boletos e contas a pagar: o mesmo cartão, com a caixa de selecionar');
      await ir(p, 'almMov'); ok(await p.evaluate(() => { const r = [...document.querySelectorAll('tr.jlp-r')]; return r.length > 5 && /saldo .*→/.test(r[0].querySelector('.jlp-rx').textContent) && r.some((e) => e.classList.contains('alm11-d1')); }), 'Almoxarifado: continua com o saldo antes → depois e o dia escrito em cima');
      await ir(p, 'barroCentral'); ok(await p.evaluate(() => document.querySelectorAll('ul.jlp-ul>li[class*=jlp-]').length >= 2), '“Últimos lançamentos” dos painéis também');
      { const Q = { 'setor-almox': ['Últimas entradas', 'Últimas requisições'], 'setor-lenha': ['Últimas compras', 'Últimos consumos'], 'setor-combustivel': ['Últimas compras', 'Últimos abastecimentos'], 'setor-vendas': ['Últimas vendas e pedidos'], painelvendas: ['Últimos pedidos'], 'setor-producao': ['Enforna e desenforna de hoje'] }, sem = [];
        for (const [r, L] of Object.entries(Q)) { await ir(p, r); sem.push(...await p.evaluate(([r, L]) => L.filter((t) => { const h = [...document.querySelectorAll('#conteudo .bloco>h3')].find((x) => x.textContent.trim().startsWith(t)); const u = h && h.parentNode.querySelector(':scope>ul.lst'); return u && !(u.classList.contains('jlp-ul') && [...u.children].every((l) => /jlp-(entr|fabr|lenh|comb|viag|ofic|perd|outr)/.test(l.className))); }).map((t) => r + ': ' + t), [r, L])); }
        ok(!sem.length, 'os quadrinhos de lançamentos de todos os painéis também (V373) ' + sem.join(', ')); }
    }
    if (p !== pc) await p.context().close(); }

  console.log('5. O que não muda, e a chave do dono'); const mex = []; for (const r of FORA) { await ir(pc, r); if (await pc.evaluate(() => document.querySelector('#conteudo .jlp-r,#conteudo .jlps,#conteudo .jlp-t'))) mex.push(r); } ok(!mex.length, `cadastros, relatórios e Setor Pessoal como estavam ${mex.join(', ')}`);
  await ir(pc, 'painel'); ok(await pc.evaluate(() => !document.querySelector('#conteudo .jlp')), 'o início do Setor Pessoal não usa o cartão');
  const bx = (await banco(pc)).split('\n').filter((l) => !b0.split('\n').includes(l)); ok(!bx.length, 'olhar, abrir ficha e comprovante não gravou nada ' + bx.map((l) => l.slice(0, 200)).join(' | '));
  await ir(pc, 'config'); const tem = await pc.evaluate(() => { const e = document.createElement('div'); e.innerHTML = testadoresHtml(); return !!e.querySelector('#cartoesChk'); }); ok(tem, 'o dono vê a chave em Aparência');
  await pc.evaluate(() => JB_LP.definir(false)); await pc.waitForTimeout(800); ok(await pc.evaluate(() => APARENCIA.cartoes === false && !JB_LP.ligada()), 'desligar grava e vale na hora'); await ir(pc, 'vendas'); ok(await pc.evaluate(() => !document.querySelector('.jlp-r')), 'e a lista volta ao que era');
  const b1 = await banco(pc), d0 = b0.split('\n'), d1 = b1.split('\n').filter((l) => !d0.includes(l)); ok(d1.length === 1 && d1[0].startsWith('config/aparencia='), 'só o config/aparencia mudou'); await pc.evaluate(() => JB_LP.definir(true)); await pc.waitForTimeout(500);
  const outra = await abrir({ uid: 'u_OUTRA', dono: false }); ok(await outra.evaluate(() => { const e = document.createElement('div'); e.innerHTML = testadoresHtml(); return !e.querySelector('#cartoesChk'); }), 'quem não é o dono não vê a chave'); await outra.evaluate(() => JB_LP.definir(false)); ok(await outra.evaluate(() => JB_LP.ligada()), 'nem consegue mudar'); await ir(outra, 'vendas'); ok(await outra.evaluate(() => !!document.querySelector('tr.jlp-r')), 'e vê os cartões');
  const esc = await abrir({ modo: 'escuro', w: 390, h: 844 }), rs = []; for (const r of ['vendas', 'setor-lenha', 'fcentral']) { await ir(esc, r); const x = await mede(esc); if (!x.n || x.larg > 0 || x.sobre.length) rs.push(r + JSON.stringify(x)); } ok(!rs.length && !esc.erros.length, `no escuro também ${rs.join(' ')}`);
} catch (e) { console.error('ERRO NO TESTE', e); falhas++; } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
