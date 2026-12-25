#!/usr/bin/env node
// V333 · Balanço Patrimonial na Controladoria: nasce vazio (mesmo com meses e balanço digitados em Lançamentos), estrutura
// pedida, saldos digitados, totais, redutora, conferência, contas novas, sem classificação, comparação e períodos, norma por
// ano, PDF/Excel, permissão, celular, e nada muda nos outros registros. Programa REAL, banco simulado e dados FICTÍCIOS.
// Uso: node scripts/construir.mjs && node scripts/testar-balanco-v333.mjs     (FOTOS=pasta guarda imagens das telas)
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const falso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const http = createServer((rq, res) => {
  const p = join(RAIZ, decodeURIComponent(rq.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
/* meses com balanço digitado em Lançamentos do mês: nada disso pode aparecer no módulo novo */
const v = { produzidos: 400, perdas: 10, vendidos: 380, receita: 200000, lenha: 40000, mod: 30000, caixa: 77777, receber: 66666, estoques: 55555, imob: 444444, fornecedores: 33333, obrig: 22222, empCP: 11111, empLP: 99999, pl: 477777 };
const DOCS = ['2026-11', '2026-12'].map((m) => ['ctl', 'm' + m, { id: 'm' + m, tipo: 'mes', mes: m, v, obs: '', semSetores: true, fech: '', hist: [] }])
  .concat([['ctl', 'b1', { id: 'b1', tipo: 'bem', nome: 'Bem Teste', grupo: 'producao', valor: 120000, vida: 60, data: '2026-01-01' }], ['config', 'aparencia', { dono: 'u_DONO' }]]);
const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  try { localStorage.setItem('jb_ctl_mes', '2026-12'); } catch (e) {}
};
const browser = await chromium.launch(); let falhas = 0;
const ok = (c, m, d) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      ' + JSON.stringify(d).slice(0, 900)); } };
async function abrir(vp) {
  const ctx = await browser.newContext(vp.width < 700 ? { viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: vp });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: falso, docs: DOCS });
  await page.goto(base + '/saida/claude.html#/setor-control');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.BALANCO_CTL, null, { timeout: 40000 });
  await page.waitForTimeout(1500); await page.evaluate(() => JBNAV.ir('#/ctlBal')); await page.waitForSelector('.bp table');
  await page.evaluate(() => { window.B = {
    d: (ms) => new Promise((r) => setTimeout(r, ms)),
    tx: (s) => (document.querySelector(s) || {}).innerText || '',
    aba: async (k) => { document.querySelector('[data-bp-aba=' + k + ']').click(); await B.d(250); },
    lin: (n) => { const t = [...document.querySelectorAll('.bp table tr')].find((x) => x.cells[0].innerText.trim() === n); return t ? [...t.cells].slice(1).map((x) => x.innerText.trim()) : null; },
    por: async (id, val) => { const e = document.querySelector('#' + id); e.value = val; e.dispatchEvent(new Event('change', { bubbles: true })); await B.d(250); },
    salvo: async () => { for (let i = 0; i < 100 && APP.central && APP.central.estado().pendentes; i++) await B.d(100); await B.d(300); },
    saldos: async (o, notas, cf) => { await B.aba('bal'); document.querySelector('#bpEd').click(); await B.d(250);
      for (const [k, x] of Object.entries(o)) { const i = document.querySelector('[data-bp-s="' + k + '"]'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }
      for (const [k, x] of Object.entries(notas || {})) { const i = document.querySelector('[data-bp-n="' + k + '"]'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }
      if (cf) document.querySelector('#bpCf').click(); document.querySelector('#bpSalvar').click(); await B.d(500); await B.salvo(); },
    conta: async (o) => { await B.aba('contas'); (o.id ? document.querySelector('[data-bp-e="' + o.id + '"]') : document.querySelector('#bpNova')).click(); await B.d(400); const m = document.querySelector('.veu');
      if (o.nome) m.querySelector('#bqN').value = o.nome; if ('pai' in o) m.querySelector('#bqP').value = o.pai; if (o.tipo) m.querySelector('#bqT').value = o.tipo; m.querySelector('[data-ok]').click(); await B.d(500); await B.salvo();
      const ab = !!document.querySelector('.veu'); document.querySelectorAll('.veu').forEach((x) => x.remove()); const t = [...document.querySelectorAll('#toasts .toast')].pop(); return { ab, t: t ? t.textContent : '' }; },
    outros: () => JSON.stringify([...window.__srv.estado.docs.entries()].filter(([k, d]) => !/^(diagnostico|log)\//.test(k) && !/^bp/.test((d.dados || {}).tipo || '')).map(([k, d]) => [k, d.versao, d.dados]).sort()),
  }; });
  return { ctx, page, erros };
}
try {
  const A = await abrir({ width: 1366, height: 900 }), p = A.page;
  const foto = async (n, pg = p) => { if (FOTOS) { await pg.waitForTimeout(300); await pg.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); } };
  const antes = await p.evaluate(() => B.outros());
  console.log('\n1. nasce vazio e com a estrutura pedida');
  const a = await p.evaluate(() => ({ t: B.tx('.bp'), tr: [...document.querySelectorAll('.bp table tr')].map((x) => x.cells[0].innerText.trim()), vals: [...document.querySelectorAll('.bp td.num')].map((x) => x.innerText.trim()), th: [...document.querySelectorAll('.bp th')].map((x) => x.textContent), st: BALANCO_CTL.conferir('2026-12-31').st, n: DATA.ctl.filter((x) => /^bp/.test(x.tipo)).length, menu: [...document.querySelectorAll('#ctlMenu a')].filter((x) => x.getAttribute('href') === '#/ctlBal').length }));
  ok(a.vals.length > 100 && a.vals.every((x) => x === '—') && a.n === 0, 'todas as linhas vazias, mesmo com meses, bens e balanço digitados em Lançamentos', a.vals.filter((x) => x !== '—'));
  ok(a.st === 'sem' && /Não conferido/.test(a.t) && !/Conferido/.test(a.t.replace(/Não conferido/g, '')), 'sem saldos, aparece "Não conferido"');
  const pede = ['ATIVO', 'Ativo Circulante', 'Caixa e Equivalentes de Caixa', 'Bancos e Aplicações Financeiras', 'Contas a Receber', 'Clientes', 'Estoques', 'Impostos a Recuperar', 'Outros Créditos', 'Ativo Não Circulante', 'Realizável a Longo Prazo', 'Investimentos', 'Imobilizado', 'Máquinas e Equipamentos', 'Veículos', 'Móveis e Utensílios', 'Intangível', '(−) Depreciação e Amortização Acumuladas', 'PASSIVO', 'Passivo Circulante', 'Fornecedores', 'Obrigações Fiscais', 'Impostos a Recolher', 'Obrigações Trabalhistas', 'Obrigações Sociais', 'Empréstimos e Financiamentos', 'Outras Obrigações', 'Passivo Não Circulante', 'Empréstimos e Financiamentos de Longo Prazo', 'Obrigações de Longo Prazo', 'PATRIMÔNIO LÍQUIDO', 'Capital Social', 'Reservas de Capital', 'Reservas de Lucros', 'Ajustes de Avaliação Patrimonial', 'Lucros ou Prejuízos Acumulados', 'Resultado do Exercício'];
  ok(pede.every((x) => a.tr.includes(x)) && a.tr.filter((x) => x === 'Outras Obrigações').length === 2, 'todas as contas do pedido estão na estrutura', pede.filter((x) => !a.tr.includes(x)));
  ok(a.th.join('|') === 'Descrição|Nota|30/11/2026|31/12/2026|Variação R$|Variação %' && a.menu === 1, 'as seis colunas pedidas e um item no menu', a.th);
  await foto('1-vazio');

  console.log('\n2. saldos digitados, totais e conferência');
  await p.evaluate(() => B.saldos({ ac_cx: '1.000,00', ac_cl: '5.000,50', an_mq: '10.000,00', an_dp: '2.000,00', pc_fo: '4.000,50', pl_cs: '9.000,00' }, { an_mq: '3' }));
  const b = await p.evaluate(() => ({ at: B.lin('TOTAL DO ATIVO'), ppl: B.lin('TOTAL DO PASSIVO + PATRIMÔNIO LÍQUIDO'), cr: B.lin('Contas a Receber'), dp: B.lin('(−) Depreciação e Amortização Acumuladas'), mq: B.lin('Máquinas e Equipamentos'), es: B.lin('Estoques'), c: BALANCO_CTL.conferir('2026-12-31') }));
  ok(b.at[2] === '14.000,50' && b.cr[2] === '5.000,50' && b.dp[2] === '(2.000,00)' && b.mq[0] === '3' && b.es[2] === '—', 'subgrupos somam, a redutora diminui, a nota aparece e conta em branco continua "—"', b);
  ok(b.c.st === 'inc' && b.c.faltam.length > 0 && b.c.dif === 1000, 'com contas em branco não confere e mostra a diferença até aqui', { st: b.c.st, dif: b.c.dif });
  await p.evaluate(() => B.saldos({}, {}, true));
  ok(await p.evaluate(() => BALANCO_CTL.conferir('2026-12-31').st === 'div' && /Divergente/.test(B.tx('.bp-sit')) && /1\.000,00/.test(B.tx('.bp-sit'))), 'diferença entre Ativo e Passivo + PL aparece como "Divergente"');
  await foto('2-divergente');
  await p.evaluate(() => B.saldos({ pl_cs: '10.000,00' }));
  ok(await p.evaluate(() => BALANCO_CTL.conferir('2026-12-31').st === 'ok' && B.lin('TOTAL DO PASSIVO + PATRIMÔNIO LÍQUIDO')[2] === '14.000,50'), 'igualdade fechada: "Conferido"');
  const inc = await p.evaluate(async () => { const r = {}; await B.saldos({ ac_cx: '-1.000,00', ac_es: '2.000,00' }); r.neg = BALANCO_CTL.conferir('2026-12-31'); await B.saldos({ ac_cx: '1.000,00', ac_es: '0', pl_re: '500,00', pl_cs: '9.500,00' }); r.res = BALANCO_CTL.conferir('2026-12-31'); await B.saldos({ pl_re: '0', pl_cs: '10.000,00' }); r.fim = BALANCO_CTL.conferir('2026-12-31').st;
    document.querySelector('#bpEd').click(); await B.d(200); const i = document.querySelector('[data-bp-s=ac_cx]'); i.value = 'abc'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#bpSalvar').click(); await B.d(300); r.abc = !!document.querySelector('#bpSalvar') && DATA.ctl.find((x) => x.tipo === 'bpsaldo').s.ac_cx === 1000; renderTela(); await B.d(200); r.rasc = document.querySelector('[data-bp-s=ac_cx]').value === 'abc'; document.querySelector('#bpDesc').click(); await B.d(200); return r; });
  ok(inc.neg.st === 'rev' && /saldo negativo/.test(inc.neg.incons.join()) && inc.res.st === 'rev' && /31\/12/.test(inc.res.incons.join()) && inc.fim === 'ok', 'saldo negativo em conta de ativo e resultado aberto em 31/12 pedem revisão', [inc.neg.incons, inc.res.incons]);
  ok(inc.abc && inc.rasc, 'valor inválido não é gravado e o que foi digitado não se perde se a tela atualizar', inc);

  console.log('\n3. contas novas');
  const cta = await p.evaluate(async () => { const r = {}; const K = () => DATA.ctl.filter((x) => x.tipo === 'bpconta'); r.sub = await B.conta({ nome: 'Adiantamentos', pai: 'ac', tipo: 'sub' }); const s = K()[0]; r.fi = await B.conta({ nome: 'Adiantamento a Fornecedores', pai: s.id, tipo: 'conta' }); r.st1 = BALANCO_CTL.conferir('2026-12-31').st;
    r.dup = await B.conta({ nome: 'estoques', pai: 'ac', tipo: 'conta' }); r.com = await B.conta({ nome: 'Dentro do caixa', pai: 'ac_cx', tipo: 'conta' }); r.n = K().length;
    r.so = await B.conta({ nome: 'Conta solta', pai: '', tipo: 'conta' }); r.tx = B.tx('.bp table'); r.st2 = BALANCO_CTL.conferir('2026-12-31'); return r; });
  await foto('3-contas');
  ok(!cta.sub.ab && !cta.fi.ab && cta.st1 === 'inc', 'cria subgrupo e conta; conta nova sem saldo volta o balanço para "Não conferido"', cta);
  ok(cta.dup.ab && /Já existe/.test(cta.dup.t) && cta.com.ab && /já tem saldo/.test(cta.com.t) && cta.n === 2, 'recusa nome repetido e conta dentro de outra que já tem saldo');
  ok(/SEM CLASSIFICAÇÃO/.test(cta.tx) && cta.st2.soltas.length === 1 && /1 conta\(s\) sem classificação/.test(cta.st2.tx), 'conta sem classificação gera alerta e fica fora dos totais');
  const cl = await p.evaluate(async () => { const s = DATA.ctl.find((x) => x.nome === 'Conta solta'); await B.conta({ id: s.id, pai: 'pc' }); const f = DATA.ctl.find((x) => x.nome === 'Adiantamento a Fornecedores'); await B.saldos({ [f.id]: '300,00', [s.id]: '300,00' }); return { l: B.lin('Adiantamentos'), at: B.lin('TOTAL DO ATIVO')[2], st: BALANCO_CTL.conferir('2026-12-31').st }; });
  ok(cl.l[2] === '300,00' && cl.at === '14.300,50' && cl.st === 'ok', 'depois de classificada e com saldo, entra nos totais', cl);

  console.log('\n4. períodos e comparação');
  const pe = await p.evaluate(async () => { const r = {}; await B.por('bpFim', '2026-11-15'); r.fim = BALANCO_CTL.estado.fim; await B.saldos({ ac_cx: '800,00', pl_cs: '1.000,00' }); await B.por('bpFim', '2026-12-31'); await B.por('bpIni', '2026-12-01'); r.cx = B.lin('Caixa e Equivalentes de Caixa'); r.cs = B.lin('Capital Social');
    await B.por('bpViz', 'trimestral'); r.tri = [BALANCO_CTL.estado.ini, BALANCO_CTL.estado.fim, BALANCO_CTL.dataCmp()]; await B.por('bpViz', 'anual'); r.anu = [BALANCO_CTL.estado.ini, BALANCO_CTL.dataCmp()];
    await B.por('bpCmp', 'ano'); r.ano = BALANCO_CTL.dataCmp(); await B.por('bpCmp', 'data'); await B.por('bpCd', '2026-11-10'); r.data = BALANCO_CTL.dataCmp(); r.cd = B.lin('Caixa e Equivalentes de Caixa')[1];
    await B.por('bpCmp', 'ini'); await B.por('bpViz', 'mensal'); await B.por('bpIni', '2027-02-01'); r.inv = BALANCO_CTL.estado.ini; r.norma = [BALANCO_CTL.norma('2026-12-31'), BALANCO_CTL.norma('2027-01-31')]; return r; });
  ok(pe.fim === '2026-11-30' && pe.cx.slice(1).join('|') === '800,00|1.000,00|200,00|25,0%' && pe.cs[4] === '900,0%', 'saldo anterior, atual, variação em valor e em %', pe);
  ok(pe.tri.join() === '2026-10-01,2026-12-31,2026-09-30' && pe.anu.join() === '2026-01-01,2025-12-31' && pe.ano === '2025-12-31' && pe.data === '2026-11-30' && pe.cd === '800,00' && pe.inv === '2026-12-01', 'mensal, trimestral, anual, ano anterior e outra data; data inicial depois da final é recusada', pe);
  ok(/CPC 26/.test(pe.norma[0]) && /CPC 51/.test(pe.norma[1]), 'a norma acompanha o exercício (CPC 26 até 2026, CPC 51 a partir de 2027)');
  await foto('4-balanco');
  for (const k of ['conf', 'int']) { await p.evaluate((x) => B.aba(x), k); await foto('5-' + k); }
  ok(await p.evaluate(() => /Desligada/.test(B.tx('#bpC')) && BALANCO_CTL.INTEGRACAO.ativa === false && Object.isFrozen(BALANCO_CTL.INTEGRACAO)), 'integração desligada');

  console.log('\n5. documento, permissão e resto do sistema');
  const doc = await p.evaluate(async () => { await B.aba('bal'); const D = BALANCO_CTL.documento(); const r = { t: D.tipo, n: D.blocos[0].tabela.body.length, l: BALANCO_CTL.linhas().length, nota: D.notaFinal }; verDoc(D, { voltar: '#/ctlBal' }); await B.d(1200); r.tela = document.body.innerText.includes('TOTAL DO ATIVO') && document.body.innerText.includes('14.300,50'); return r; });
  await foto('6-documento');

  ok(doc.tela && doc.n === doc.l && /nenhum valor foi importado/.test(doc.nota), 'documento com as mesmas linhas da tela', doc);
  const perm = await p.evaluate(async () => { JBNAV.ir('#/ctlBal'); await B.d(700); const e = PERM.ctlBal.e, g = PERM.ctlBal; PERM.ctlBal = { v: ['admin'], e: [] }; renderTela(); await B.d(300); const r = { v: !!document.querySelector('.bp table'), ed: !!document.querySelector('#bpEd') }; PERM.ctlBal = g; return { ...r, p: g.v.join() + '|' + e.join() }; });
  ok(perm.p === 'admin|admin' && perm.v, 'mesma permissão do setor (administrador)', perm);
  const depois = await p.evaluate(() => B.outros());
  ok(antes === depois, 'nenhum outro registro do banco foi criado, mudado ou apagado');
  ok(await p.evaluate(() => { const s = window.__srv.estado.docs; return [...s.values()].filter((d) => /^bp/.test((d.dados || {}).tipo || '')).every((d) => ['bpsaldo', 'bpconta'].includes(d.dados.tipo)) && !/ctl\/bp/.test(CONTROLADORIA.montarBackup().meses.toString()); }), 'só os dois tipos próprios foram gravados');
  ok(A.erros.length === 0, 'nenhum erro de página', A.erros); await A.ctx.close();

  console.log('\n6. celular');
  const M = await abrir({ width: 390, height: 844 });
  await M.page.evaluate(() => B.saldos({ ac_cx: '1.234.567,89', an_mq: '1.000,00', an_dp: '1.000,00', pl_cs: '1.234.567,89' }, {}, true)); await foto('7-celular', M.page);
  const mb = await M.page.evaluate(() => ({ l: document.documentElement.scrollWidth <= innerWidth + 1, st: BALANCO_CTL.conferir('2026-12-31').st, atual: (() => { const t = [...document.querySelectorAll('.bp th')][3].getBoundingClientRect(); return t.right <= innerWidth + 1; })() }));
  ok(mb.l && mb.st === 'ok' && mb.atual, 'cabe na largura do celular, com o saldo atual à vista sem rolar', mb);
  await M.page.evaluate(() => { document.querySelector('#bpEd').click(); }); await foto('8-celular-digitar', M.page);
  ok(await M.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('[data-bp-s]').getBoundingClientRect().right <= innerWidth) && M.erros.length === 0, 'no celular o campo do saldo aparece sem rolar de lado; sem erro', M.erros);
} catch (e) { falhas++; console.error(e); } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
