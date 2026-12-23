#!/usr/bin/env node
// V287 (22/12/2026) · Setor da Lenha mais simples: o dia a dia na frente, o resto em "Mais funções", nada some, mesmos números,
// contas em aberto sem corte de período e volta à tela completa com um toque. Programa REAL com banco simulado e dados fictícios.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-simples-v287.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['locais', 'l_forno', { id: 'l_forno', setor: 'lenha', nome: 'Forno 1', tipo: 'Forno', situacao: 'Ativo' }],
  ['fornecedores', 'f_v', { id: 'f_v', setor: 'lenha', nome: 'VASCO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_e', { id: 'f_e', setor: 'lenha', nome: 'EDUARDO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_n', { id: 'f_n', setor: 'lenha', nome: 'NOVATO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_p', { id: 'f_p', setor: 'lenha', nome: 'PAULO AFONSO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', situacao: 'Ativo' }],
];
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
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 9000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      confirmarJanela: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"], .veu .modal [data-ok]')); const b = document.querySelector('.veu .modal [data-r="1"]') || document.querySelector('.veu .modal [data-ok]'); b.click(); await T.dorme(150); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 12000); await T.dorme(300); },
      comprar: async (setor, forn, prod, qtd, preco, extra) => {
        SV = setor; const R = novoRascunhoV(OP.compra, setor); Object.assign(R, { parteId: forn, itens: [{ produtoId: prod, qtd, preco }], condicao: 'A prazo', vencimento: extra && extra.venc || hoje(), forma: 'Boleto' }, setor === 'lenha' ? { lenhaLocal: 'chao' } : {}, extra && extra.r || {});
        RASC_V.compra = R; const antes = DATA.compras.length;
        for (let k = 0; k < 4 && !(location.hash === '#/compra/nova' && document.querySelector('#vdOk')); k++) { location.hash = '#/compra/nova'; await T.dorme(900); }
        await T.esperar(() => document.querySelector('#vdOk')); document.querySelector('#vdOk').click();
        await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]') || DATA.compras.length > antes); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        await T.esperar(() => DATA.compras.length > antes); await T.dorme(300); return DATA.compras.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0];
      },
    };
  });
  const ini = await page.evaluate(async () => {
    const out = [];
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 25.73, 65, { venc: addDias(hoje(), -3) })).total);
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 27.65, 65, { venc: addDias(hoje(), -2) })).total);
    out.push((await T.comprar('lenha', 'f_e', 'p_lenha', 28.56, 80)).total);
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 27.53, 65)).total);
    out.push((await T.comprar('lenha', 'f_p', 'p_lenha', 20, 60, { venc: addDias(hoje(), 5) })).total);
    await T.sincronizado();
    return out;
  });
  ini.push(await page.evaluate(async () => (await T.comprar('combustivel', 'f_posto', 'p_s10', 100, 6)).total));
  ini.push(await page.evaluate(async () => (await T.comprar('combustivel', 'f_posto', 'p_s10', 50, 6)).total));
  await page.evaluate(() => T.sincronizado());
  const ir = async (h, ms = 1500) => { await page.evaluate((h) => { SV = 'lenha'; JBNAV.ir(h); }, h); await page.waitForTimeout(ms); };
  const menu = () => page.evaluate(() => [...document.querySelectorAll('.cl-menu .cl-grupo')].map((g) => ({ g: g.querySelector('h4').textContent, r: [...g.querySelectorAll('a')].map((a) => a.getAttribute('href')) })));
  const trocar = async () => { await page.evaluate(() => document.querySelector('.ls287-troca').click()); await page.waitForTimeout(2000); };
  // uma entrega do mês passado ainda em aberto
  await page.evaluate(async () => { const v = DATA.compras.find((c) => c.setor === 'lenha' && c.numero === 1); await gravar('compras', { ...v, data: mesMenos(mesAtual(), 1) + '-10' }, v); await T.sincronizado(); });
  const antes = await page.evaluate(() => JSON.stringify(DATA.compras));
  await ir('#/setor-lenha', 2000);
  const simples = await menu();
  ok(simples.map((g) => g.g).join() === 'Lançar,Consultar,Relatórios,Mais funções', 'menu em quatro grupos: ' + simples.map((g) => g.g).join(', '));
  ok(simples.slice(0, 3).flatMap((g) => g.r).length <= 16, 'no máximo 16 funções na frente');
  const ini2 = await page.evaluate(() => ({ b: [...document.querySelectorAll('.ls287-b a')].map((a) => a.textContent.trim()).join(), contas: !!document.querySelector('.ls287-topo .cpf175'), ult: /Últimas compras/.test(document.querySelector('.ls287-topo').textContent), fechado: !document.querySelector('.ls287-num').open, mais: document.querySelector('.ls287-num').textContent, larg: document.documentElement.scrollWidth <= innerWidth + 1, uma: [...document.querySelectorAll('.sv-corpo .hero .kpi .v')].filter((e) => e.offsetParent).every((e) => e.getClientRects().length && e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight < 45) }));
  ok(ini2.b === 'Chegou lenha,Queimou lenha,Pagar fornecedor,Levar para a fábrica', 'quatro botões no alto: ' + ini2.b);
  ok(ini2.contas && ini2.ult && ini2.fechado, 'contas a pagar e últimas compras na frente; “Ver mais números” fechado');
  ok(/Lenha a pagar/.test(ini2.mais) && /Consumo hoje/.test(ini2.mais) && /Últimos consumos/.test(ini2.mais) && /Pendências/.test(ini2.mais), 'os outros quadros continuam em “Ver mais números”');
  const dia = await page.evaluate(() => { const k = [...document.querySelectorAll('.sv-corpo .hero')][0]; const c = [...k.querySelectorAll('.kpi')].find((e) => /Compras de hoje/.test(e.textContent)); return { t: c ? c.textContent.replace(/\s+/g, ' ').trim() : '', num: /Compras de hoje/.test(document.querySelector('.ls287-num').textContent), v: fMoeda(DATA.compras.filter((x) => x.setor === 'lenha' && x.data === hoje()).reduce((n, x) => n + x.total, 0)).replace(/\s+/g, ' ') }; });
  ok(dia.t.includes(dia.v) && !dia.num, 'V313: Compras de hoje nos Indicadores principais (' + dia.t + ')');
  if (process.env.FOTOS) { const f = process.env.FOTOS; await page.screenshot({ path: join(f, 'ind-cel.png'), fullPage: true }); await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(800); await page.screenshot({ path: join(f, 'ind-pc.png') }); await page.setViewportSize({ width: 412, height: 915 }); await page.waitForTimeout(500); }
  ok(ini2.larg && ini2.uma, 'celular: valores numa linha só e sem rolagem lateral');
  await ir('#/relvendas');
  const rel = await page.evaluate(() => ({ p: [...document.querySelectorAll('.rel-itens>[data-rel]')].map((a) => a.dataset.rel).join(), n: document.querySelectorAll('.rel-itens [data-rel]').length, t: RELS_V.filter((r) => pode(r.m) && (!r.s || r.s({ ...UIRV, setor: 'lenha' }))).length + 1 }));
  ok(rel.p === 'rc_lenha_dia,rc_lenha_m3,rc_lenha_saldo,rc_lenha_cred,rc_lenha_pag,rc_fornecedores,rc_local,rx_mov', 'oito relatórios principais');
  ok(rel.n === rel.t, 'todos os relatórios continuam na lista (' + rel.n + ')');
  const falta = await page.evaluate(() => round2(DATA.compras.filter((v) => v.setor === 'lenha').reduce((s, v) => s + finVenda(v).saldo, 0)));
  await page.evaluate(() => document.querySelector('[data-rel=rc_pagar]').click()); await page.waitForTimeout(900);
  ok(await page.evaluate((f) => UIRV.rapido === 'tudo' && document.querySelector('#conteudo').textContent.replace(/\s/g, ' ').includes(fMoeda(f).replace(/\s/g, ' ')), falta), 'Contas a pagar traz a entrega do mês passado: o total é tudo o que falta pagar');
  await page.evaluate(() => document.querySelector('[data-rel=rc_compras]').click()); await page.waitForTimeout(900);
  ok(await page.evaluate(() => UIRV.rapido === 'mes'), 'os outros relatórios continuam em “Este mês”');
  await ir('#/setor-lenha', 2000); await trocar();
  const completa = await menu();
  ok(completa.length === 7 && !(await page.evaluate(() => document.querySelector('.ls287-b,.ls287-num'))), 'voltar à tela completa: menu e início como antes');
  // V296: a metragem comprada no mês, no mesmo quadro de Compras do mês
  {const k = await page.evaluate(() => { const m = JB_MES.de('lenha'); const e = [...document.querySelectorAll('.kpi')].find((x) => /^Compras em /.test((x.querySelector('.l') || {}).textContent || '')); return { t: e ? e.querySelector('.v').textContent : '', q: fNum(LENHA_M3_V288.somar(m + '-01', m + '-31').q, 2) + ' m³' }; });
   ok(/R\$/.test(k.t) && k.t.includes(k.q), `Compras do mês: valor e metragem no mesmo quadro (${k.t})`);}
  // V288: metragem de cada fornecedor por mês (só m³; cancelada e saldo anterior fora)
  const mt = await page.evaluate(() => { const L = DATA.compras.filter((v) => v.setor === 'lenha'); const m = mesAtual(); const A = LENHA_M3_V288.somar('', ''); const b = L[0];
    DATA.compras.push({ ...b, id: 'zc', status: 'Cancelada' }, { ...b, id: 'zs', itens: [{ nome: 'Saldo anterior', qtd: 1, unidade: 'un' }] }, { ...b, id: 'zo', setor: 'combustivel' }); const B = LENHA_M3_V288.somar('', ''); DATA.compras = DATA.compras.filter((v) => !['zc', 'zs', 'zo'].includes(v.id));
    const v = A.forn.find((f) => f.nome === 'VASCO'); return { q: A.q, esp: round3(L.reduce((s, x) => s + x.itens.reduce((a, i) => a + i.qtd, 0), 0)), qb: B.q, vb: B.v, n: A.n, val: A.v, tot: round2(L.reduce((s, x) => s + x.total, 0)), meses: Object.keys(v.mes).sort().map((k) => v.mes[k].q + '×' + LENHA_M3_V288.precoMedio(v.mes[k]) + '=' + v.mes[k].v).join(), 
      soma: A.forn.every((f) => Math.abs(Object.values(f.mes).reduce((s, x) => s + x.v, 0) - f.v) < 0.005), mult: LENHA_M3_V288.precoMedio({ q: 100, v: 7000 }) }; });
  ok(mt.q === mt.esp && mt.qb === mt.q && mt.n === 5, `metros: soma as 5 entregas (${mt.q} m³); cancelada, saldo anterior e outro setor fora`);
  ok(mt.val === mt.tot && mt.vb === mt.val && mt.soma, `dinheiro: igual ao total das compras (${mt.val})`);
  ok(mt.meses === '25.73×65=1672.45,55.18×65=3586.7' && mt.mult === 70, 'VASCO por mês (metros × preço = valor): ' + mt.meses);
  await ir('#/lenhaMetragem');
  ok(await page.evaluate(() => document.querySelectorAll('.lm-p .lm-l').length === 3 && /R\$/.test(document.querySelectorAll('.lm-p .lm-t b')[1].textContent) && ['Metros', 'Preço por m³', 'Valor total'].every((t) => document.querySelector('.lm-p .lm-l').textContent.includes(t)) && document.querySelectorAll('.lm-tb tbody tr').length === 3 && document.documentElement.scrollWidth <= innerWidth + 1), 'relatório do mês: metros, preço e valor de cada fornecedor, tabela do ano, sem estourar o celular');
  {const f = await page.evaluate(async () => { const e = document.querySelector('[data-lm-forn]'); const h = document.querySelector('h1').textContent; const n0 = document.querySelectorAll('.lm-cg tbody tr').length; e.value = 'f_v'; e.onchange({ target: e }); const t = document.querySelector('.lm-p').textContent; const n1 = document.querySelectorAll('.lm-cg tbody tr').length; e.value = ''; document.querySelector('[data-lm-forn]').onchange({ target: { value: '' } }); return { h, n0, n1, so: /VASCO/.test(t) && !/EDUARDO|PAULO/.test(t) }; });
    ok(f.h === 'METRAGEM E VALOR TOTAL POR FORNECEDOR' && f.n0 === 4 && f.n1 === 2 && f.so, `nome exato, metragem por carga (${f.n0}) e filtro de um fornecedor (${f.n1})`);}
  await page.evaluate(() => { UIRV.id = 'rc_lenha_saldo'; }); await ir('#/relvendas'); await page.evaluate(() => document.querySelector('[data-rel=rc_lenha_m3]').click()); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => location.hash === '#/lenhaMetragem'), 'na aba Relatórios, o nome abre o relatório');
  /* V295: na metragem por carga, o total de cada fornecedor e, no fim, o total geral (sem contar duas vezes) */
  await page.waitForSelector('[data-lm-pdf]');
  {const s = await page.evaluate(() => { const o = window.exportar; let a; window.exportar = (...x) => { a = x; }; document.querySelector('[data-lm-pdf]').click(); window.exportar = o; const x = a[5].extras[0], T = totaisExtraRel(x), sub = x.rows.filter((r) => r._sub), cg = x.rows.filter((r) => !r._sub); const so = (l, k) => round2(soma(l, (r) => r[k]));
    const D = o('ver', 't', a[2], a[3], a[4], { ...a[5], devolver: true }); const tb = D.blocos.find((b) => b.subs); return { sub: sub.map((r) => r.forn), forn: a[3].length - 1, q: [T.q, so(sub, 'q'), so(cg, 'q')], v: [T.v, so(sub, 'v'), so(cg, 'v')], pe: tb && tb.foot[0], ng: tb && tb.subs.length }; });
   ok(s.sub.length === s.forn && s.sub.every((n) => /^Total /.test(n)) && s.ng === s.forn && s.pe === 'Total geral' && new Set(s.q.map((x) => x.toFixed(2))).size === 1 && new Set(s.v.map((x) => x.toFixed(2))).size === 1, `metragem por carga: total de cada fornecedor e total geral (${JSON.stringify(s)})`);}
  await ir('#/setor-lenha', 2000); ok(await page.evaluate(() => /VASCO/.test((document.querySelector('.lm-ini') || {}).textContent || '')), 'quadro da metragem no início');
  const S = new Set(simples.flatMap((g) => g.r)), C = new Set(completa.flatMap((g) => g.r));
  ok(S.size === C.size && [...C].every((r) => S.has(r)), 'nenhuma função some da tela simples (' + C.size + ')');
  await trocar();
  ok((await menu()).length === 4, 'e de novo à tela simples');
  await page.evaluate(() => { APP.papel = 'gerente'; APP.isOwner = false; }); await ir('#/compras', 900); await ir('#/setor-lenha', 2000);
  ok(await page.evaluate(() => !document.querySelector('.ls287-troca')), 'só o administrador troca');
  ok(await page.evaluate((a) => JSON.stringify(DATA.compras) === a, antes), 'nenhuma compra mudou');
  await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/setor-combustivel'); }); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => !document.querySelector('.ls287,.ls287-mais')), 'Combustível sem mudança');
  ok(!erros.length, 'sem erro de JavaScript ' + erros.join('; '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
