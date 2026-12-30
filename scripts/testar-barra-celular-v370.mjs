#!/usr/bin/env node
// Teste da barra de baixo do celular (V370), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
//   1. o + de cada setor abre a folha "O que você quer lançar?" e cada lançamento leva à tela ou janela certa
//   2. cada tipo de usuário só vê o que pode lançar (nenhum item leva a tela sem acesso)
//   3. descendo a tela o cabeçalho e a barra encolhem, subindo voltam, e o texto não pula; no lançamento de venda, nada muda
//   4. Funções sobe de baixo, a busca filtra, e o véu, o próprio botão e o Voltar fecham só a folha
//   5. formulário com digitação não salva continua perguntando antes de sair
//   6. a chave é só do dono, grava só config/aparencia → barraNova e volta a barra de antes; no computador nada muda
// Uso: node scripts/construir.mjs && node scripts/testar-barra-celular-v370.mjs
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

const iniciar = ({ codigo, docs, uid, dono, modo, barra, papel }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO', 'u_OUTRA', 'u_X'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa Teste', papel: papel || 'admin', ativo: true, ...(papel ? { setoresVenda: ['vendas', 'lenha', 'combustivel'] } : {}) });
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, ...(barra === false ? { barraNova: false } : {}), tema: { m: modo, p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: uid, name: 'Pessoa Teste', avatarUrl: '', isOwner: dono, canEdit: true }), id: async () => uid, isOwner: () => dono, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? { upload: async () => ({ id: 'x', contentType: '', sizeBytes: 1 }) } : null) };
};

const browser = await chromium.launch(existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {});
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir({ w = 390, h = 844, uid = 'u_DONO', dono = true, modo = 'claro', rota = 'setores', barra, papel } = {}) {
  const cel = w < 900, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message))); page.on('console', (m) => { if (/V370/.test(m.text())) page.erros.push(m.text().slice(0, 160)); });
  await page.clock.install({ time: new Date('2026-11-20T10:00:00-03:00') });
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, uid, dono, modo, barra, papel });
  await page.goto(base + '/saida/claude.html#/' + rota);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 });
  await page.waitForTimeout(1200); return page;
}
const limpa = (p) => p.evaluate(() => { document.querySelectorAll('.veu,.cpv-veu,.ms-veu').forEach((v) => v.remove()); if (typeof GAV !== 'undefined' && GAV) GAV.sujo = false; JBNAV.limpo(); });
const ir = async (p, r) => { await limpa(p); await p.evaluate((x) => JBNAV.ir('#/' + x), r); await p.waitForTimeout(520); await limpa(p); };
const rolar = async (p, a, b) => { for (let i = 1; i <= 8; i++) { await p.evaluate((y) => scrollTo(0, y), a + (b - a) * i / 8); await p.waitForTimeout(35); } await p.waitForTimeout(380); };
const itens = (p) => p.evaluate(() => [...document.querySelectorAll('#jbqLanc .jbq-o')].map((e) => ({ t: e.textContent.trim(), h: e.getAttribute('href') || '', ic: !!e.querySelector('i svg'), corta: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 })));
const mais = async (p) => { await p.locator('#c2mob [data-jbq]').tap(); await p.waitForTimeout(260); };
const funcoes = (p) => p.evaluate(() => !!document.querySelector('#top>[data-c2=funcoes].ab'));
const SEM = /n[ãa]o (tem|permite|pode|d[áa]) .{0,30}(acess|permiss|criar|lan[çc]a)|sem (acesso|permiss)|perfil n[ãa]o/i;
const SETS = { 'setor-vendas': 4, 'setor-combustivel': 8, 'setor-lenha': 5, 'setor-producao': 5, 'setor-financeiro': 4, 'setor-almox': 5, 'setor-paletes': 3, 'setor-fiscal': 2 };

try {
  console.log('\n1. o + abre os lançamentos de cada setor');
  const p = await abrir();
  for (const [s, n] of Object.entries(SETS)) {
    await ir(p, s); await mais(p); const L = await itens(p); const ruim = [];
    const cabe = await p.evaluate(() => { const f = document.querySelector('.jbq-f').getBoundingClientRect(), b = document.querySelector('#c2mob .c2-fab').getBoundingClientRect(); return f.top >= 0 && f.left >= 0 && f.right <= innerWidth && f.bottom <= b.top + 1; });
    for (let i = 0; i < L.length; i++) {
      await ir(p, s); await mais(p); const h0 = await p.evaluate(() => location.hash); await p.locator('#jbqLanc .jbq-o').nth(i).tap(); await p.waitForTimeout(620);
      const d = await p.evaluate(() => ({ h: location.hash, folha: !!document.getElementById('jbqLanc') || document.body.classList.contains('jbq-on'), jan: !!document.querySelector('.veu,.cpv-veu'), txt: document.querySelector('#conteudo').innerText.slice(0, 400) + ' ' + [...document.querySelectorAll('.toast,.toasts>*')].map((x) => x.textContent).join(' ') }));
      if (d.folha) ruim.push(L[i].t + ': a folha não fechou'); if (L[i].h ? d.h !== L[i].h : d.h === h0 && !d.jan) ruim.push(L[i].t + ': foi para ' + d.h); if (SEM.test(d.txt)) ruim.push(L[i].t + ': sem acesso');
    }
    ok(L.length === n && L.every((x) => x.ic && !x.corta) && cabe && !ruim.length, `${s}: ${L.length} lançamentos, com ícone, inteiros, e cada um abre o seu (${L.map((x) => x.t).join(', ')}) ${ruim.join(' | ')}`);
  }
  await ir(p, 'despEnt'); await mais(p); ok((await itens(p))[0].t === 'Despesa de entrega', 'em Despesas de entrega, o principal do + é a despesa de entrega'); await limpa(p); await p.evaluate(() => JB_BARRA.fechar());
  await ir(p, 'setor-barro'); ok(await p.locator('#c2mob .c2-fab').count() === 0 && await p.locator('#c2mob [data-c2mobf]').count() === 1, 'setor sem lançamento direto (Barro) continua sem o +');
  await ir(p, 'setor-combustivel'); await mais(p); await p.locator('#c2mob [data-jbq]').tap(); await p.waitForTimeout(150); ok(!(await itens(p)).length, 'tocar no X fecha'); await mais(p); await p.touchscreen.tap(195, 200); await p.waitForTimeout(150); ok(!(await itens(p)).length && await p.evaluate(() => location.hash) === '#/setor-combustivel', 'tocar fora fecha e não aciona o que está atrás');
  await ir(p, 'setor-vendas'); await ir(p, 'setor-combustivel'); await mais(p); await p.goBack(); await p.waitForTimeout(500); ok(!(await itens(p)).length && await p.evaluate(() => location.hash) === '#/setor-combustivel', 'o Voltar do celular fecha a folha e fica na tela');

  console.log('\n2. cada um vê só o que pode lançar');
  for (const papel of ['vendedor', 'estoquista', 'financeiro', 'gerente', 'gestor', 'consulta']) {
    const u = await abrir({ uid: 'u_X', dono: false, papel }); const ruim = [], conta = [];
    for (const s of Object.keys(SETS)) { await ir(u, s); if (!(await u.evaluate(() => location.hash)).includes(s) || !await u.locator('#c2mob [data-jbq]').count()) continue; await mais(u); const L = await itens(u); conta.push(s.replace('setor-', '') + ' ' + L.length);
      for (let i = 0; i < L.length; i++) { await ir(u, s); await mais(u); await u.locator('#jbqLanc .jbq-o').nth(i).tap(); await u.waitForTimeout(500); const d = await u.evaluate(() => ({ h: location.hash, txt: document.querySelector('#conteudo').innerText.slice(0, 400) + ' ' + [...document.querySelectorAll('.toast,.toasts>*')].map((x) => x.textContent).join(' ') })); if (L[i].h && d.h !== L[i].h || SEM.test(d.txt)) ruim.push(s + ' › ' + L[i].t + ' → ' + d.h + ' ' + (SEM.exec(d.txt) || [''])[0]); } }
    const P = await u.evaluate(() => APP.papel), min = { vendedor: 1, estoquista: 4, financeiro: 1, gerente: 6, gestor: 1, consulta: 0 }[papel];
    ok(P === papel && conta.length >= min && !ruim.length && !u.erros.length, `${papel}: nenhum lançamento sem acesso (${conta.join(', ') || 'nenhum'}) ${ruim.join(' | ')} ${u.erros.slice(0, 2).join(' | ')}`); await u.context().close();
  }

  console.log('\n3. encolher ao rolar');
  for (const s of ['setor-combustivel', 'painel', 'vendas']) { await ir(p, s); await p.waitForTimeout(s === 'painel' ? 2500 : 300);
    const med = () => p.evaluate(() => { const t = document.querySelector('header#top').getBoundingClientRect(), b = [...document.querySelectorAll('#c2mob,#barraMob')].find((x) => x.getClientRects().length).getBoundingClientRect(), a = document.querySelector('#conteudo').getBoundingClientRect().top + scrollY; return { r: document.body.classList.contains('jb-rola'), topo: Math.round(t.bottom), barra: Math.round(b.height), chao: Math.round(innerHeight - b.bottom), doc: Math.round(a), larg: document.documentElement.scrollWidth - innerWidth }; });
    const a = await med(); await rolar(p, 0, 700); const b = await med(); await rolar(p, 700, 620); const c = await med(); await rolar(p, 620, 0);
    ok(!a.r && b.r && !c.r && b.topo <= a.topo - 40 && b.barra < a.barra && c.topo === a.topo && c.barra === a.barra, `${s}: o cabeçalho vai de ${a.topo} para ${b.topo} e a barra de ${a.barra} para ${b.barra}; subindo, voltam`); ok(a.doc === b.doc && b.larg <= 1, `${s}: o texto não pula (${a.doc} e ${b.doc}) e nada passa da largura`); }
  await ir(p, 'venda/nova'); await rolar(p, 0, 700); ok(!await p.evaluate(() => document.body.classList.contains('jb-rola')), 'lançamento de venda: fica como está');

  console.log('\n4. Funções sobe de baixo');
  for (const [s, bt] of [['setor-combustivel', '#c2mob [data-c2mobf]'], ['setor-lenha', '#c2mob [data-c2mobf]'], ['painel', '#bMenuMob']]) { await ir(p, s); await p.waitForTimeout(300); await p.locator(bt).tap(); await p.waitForTimeout(350);
    const m = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), f = r('#top>[data-c2=funcoes]>.c2-mega'), i = r('#c2filtro'), c = r('.c2-mega-corpo'), b = [...document.querySelectorAll('#c2mob,#barraMob')].find((x) => x.getClientRects().length).getBoundingClientRect(), g = getComputedStyle(document.querySelector('#top>[data-c2=funcoes]>.c2-mega')).backgroundColor; return { baixo: f.bottom <= b.top + 1 && f.bottom > innerHeight - 140, busca: i.top >= c.bottom - 2 && i.bottom <= f.bottom, cheia: !/, 0(\.\d+)?\)$/.test(g), n: document.querySelectorAll('#c2mega .c2-op').length, corta: [...document.querySelectorAll('#c2mega .c2-op')].filter((x) => x.scrollHeight > x.clientHeight + 2).map((x) => x.textContent.trim().slice(0, 30)) }; });
    ok(m.baixo && m.busca && m.cheia && m.n > 5 && !m.corta.length, `${s}: a folha sobe de baixo, cheia, com a busca embaixo (${m.n} funções) ${m.corta.join(' | ')}`);
    await p.locator(bt).tap(); await p.waitForTimeout(200); const f1 = await funcoes(p); await p.locator(bt).tap(); await p.waitForTimeout(250); const f2 = await funcoes(p); await p.touchscreen.tap(195, 125); await p.waitForTimeout(200); const f3 = await funcoes(p); ok(!f1 && f2 && !f3 && (await p.evaluate(() => location.hash)).includes(s), 'o mesmo botão fecha, e tocar fora também, sem acionar nada'); }
  await ir(p, 'setor-vendas'); await ir(p, 'setor-combustivel'); await p.locator('#c2mob [data-c2mobf]').tap(); await p.waitForTimeout(250); await p.goBack(); await p.waitForTimeout(500); ok(!await funcoes(p) && await p.evaluate(() => location.hash) === '#/setor-combustivel', 'o Voltar do celular fecha Funções e fica na tela');
  await p.locator('#c2mob [data-c2mobf]').tap(); await p.waitForTimeout(250); await p.locator('#c2filtro').fill('pneu'); const ach = await p.evaluate(() => [...document.querySelectorAll('#c2mega .c2-op[data-f]')].filter((x) => x.offsetParent).map((x) => x.textContent.trim())); ok(ach.length === 1 && ach[0] === 'Pneus', 'a busca filtra as funções'); await p.locator('#c2mega .c2-op', { hasText: 'Pneus' }).first().tap(); await p.waitForTimeout(600); ok(await p.evaluate(() => location.hash) === '#/pneus' && !await funcoes(p), 'e a função abre');

  console.log('\n5. formulário não salvo');
  await ir(p, 'compra/nova'); await p.waitForTimeout(300); const campo = p.locator('#conteudo input[type=text]:visible,#conteudo textarea:visible').first(); await campo.tap(); await p.keyboard.type('teste'); await mais(p); await p.locator('#jbqLanc .jbq-o[href="#/abLenha/novo"],#jbqLanc .jbq-o[href="#/clFoto"]').first().tap(); await p.waitForTimeout(500);
  ok(await p.locator('.veu', { hasText: 'Sair sem salvar?' }).count() === 1 && await p.evaluate(() => location.hash) === '#/compra/nova', 'pergunta antes de sair'); await limpa(p);
  ok(!p.erros.length, 'sem erro de página ' + p.erros.slice(0, 3).join(' | '));

  console.log('\n6. a chave do dono, outras larguras e o computador');
  await ir(p, 'config'); const ch = p.locator('#barraNovaChk'); ok(await ch.count() === 1 && await ch.isChecked(), 'o dono vê a chave, já marcada');
  const antes = await p.evaluate(() => JSON.stringify(APARENCIA)); await ch.uncheck(); await p.waitForTimeout(500); const dep = await p.evaluate(() => ({ ap: JSON.stringify(APARENCIA), c: document.documentElement.classList.contains('sem-barra'), l: localStorage.getItem('jb_barra') })); const A = JSON.parse(antes), B = JSON.parse(dep.ap); delete A.barraNova; delete B.barraNova;
  ok(dep.c && dep.l === '0' && JSON.stringify(A) === JSON.stringify(B) && JSON.parse(dep.ap).barraNova === false, 'desmarcar grava só o campo barraNova');
  await ir(p, 'setor-combustivel'); await rolar(p, 0, 700); ok(await p.evaluate(() => document.querySelector('#c2mob a.c2-fab').getAttribute('href') === '#/consumos/novo' && !document.body.classList.contains('jb-rola')), 'desligada: o + e a barra são os de antes'); await ir(p, 'setor-lenha'); ok(await p.evaluate(() => document.querySelector('#c2mob a.c2-fab').getAttribute('href')) === '#/lenhaPagar', 'desligada: na Lenha volta o Pagar');
  await ir(p, 'config'); await p.locator('#barraNovaChk').check(); await p.waitForTimeout(500); await ir(p, 'setor-combustivel'); ok(await p.locator('#c2mob [data-jbq]').count() === 1, 'marcar liga de novo'); await p.context().close();
  const o = await abrir({ uid: 'u_OUTRA', dono: false, rota: 'config' }); ok(await o.locator('#barraNovaChk').count() === 0 && await o.evaluate(async () => { await JB_BARRA.definir(false); return !document.documentElement.classList.contains('sem-barra'); }), 'outra pessoa não vê a chave nem consegue desligar'); await o.context().close();
  for (const [w, h, modo] of [[340, 640, 'claro'], [390, 844, 'escuro'], [768, 1024, 'claro']]) { const q = await abrir({ w, h, modo }); const ru = []; for (const s of Object.keys(SETS)) { await ir(q, s); if (!await q.locator('#c2mob [data-jbq]').isVisible()) { ru.push(s + ' sem +'); continue; } await mais(q); const L = await itens(q), t = await q.evaluate(() => { const f = document.querySelector('.jbq-f'), r = f.getBoundingClientRect(); return r.top >= 0 && r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; }); if (!t || L.some((x) => x.corta)) ru.push(s + ' ' + L.filter((x) => x.corta).map((x) => x.t)); await q.evaluate(() => JB_BARRA.fechar()); } ok(!ru.length && !q.erros.length, `${w}×${h}, ${modo}: a folha cabe e nenhum nome é cortado ${ru.join(' | ')}`); await q.context().close(); }
  const pc = await abrir({ w: 1360, h: 860 }); await ir(pc, 'setor-combustivel'); await rolar(pc, 0, 900); const t = await pc.evaluate(() => ({ r: document.body.classList.contains('jb-rola'), alt: document.querySelector('header#top').offsetHeight, mob: getComputedStyle(document.querySelector('#c2mob')).display })); await pc.locator('#top>[data-c2=funcoes]>.c2-tb').click(); await pc.waitForTimeout(300); const f = await pc.evaluate(() => { const r = document.querySelector('#top>[data-c2=funcoes]>.c2-mega').getBoundingClientRect(); return { cima: r.top < 160, veu: getComputedStyle(document.querySelector('#jbqVeu')).display }; });
  ok(!t.r && t.alt === 60 && t.mob === 'none' && f.cima && f.veu === 'none' && !pc.erros.length, 'computador: cabeçalho, Módulos e navegação como sempre'); await pc.context().close();
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\nBarra do celular: ${falhas} falha(s).` : '\nBarra do celular: tudo certo.'); process.exit(falhas ? 1 : 0);
