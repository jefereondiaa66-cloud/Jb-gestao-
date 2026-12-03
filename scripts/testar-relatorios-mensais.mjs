#!/usr/bin/env node
// Teste da V183 · relatórios com o total de cada mês, em todos os setores, no programa REAL (saida/claude.html) num
// Chromium, com o banco central simulado (scripts/lib/servidor-falso.mjs) e dados SIMULADOS (scripts/lib/dados-sinteticos.mjs,
// semente fixa, mais alguns lançamentos de paletes, almoxarifado, barro, controle por grade e refeições postos só na memória
// da página). Nada sai para a internet. Confere:
//   - cada relatório "por mês" está na lista do setor: Produção (maromba por mês e resumo da produção por mês), Lenha e
//     Combustível (consumo por mês e forno/local ou veículo/máquina), Vendas (vendas por mês), Almoxarifado (consumo e
//     compras por mês), Paletes (movimentações por mês), Barro (extração por mês), Controle por grade (Por mês) e
//     Refeições (Por mês);
//   - o total de cada mês é a soma do que os relatórios de sempre mostram para aquele mês (por dia, por setor, por
//     fornecedor, por local, por tipo, "dia a dia"...), e a linha Total é a soma do período;
//   - "Escolher o mês" dá a mesma linha daquele mês; mês que o período pega só em parte vem avisado no nome;
//   - relatório "por mês" aberto com "Este mês" passa a mostrar o ano; "Mês anterior" continua sendo aquele mês;
//   - celular: nada passa da largura da tela; sem erro de JavaScript; nada gravado no banco.
// Uso: node scripts/construir.mjs && node scripts/testar-relatorios-mensais.mjs   (FOTOS=1 guarda as capturas em saida/)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
if (!existsSync(join(RAIZ, 'saida/claude.html'))) { console.log('✘ falta saida/claude.html (rode node scripts/construir.mjs)'); process.exit(1); }

const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const DONO = 'u_DONO';
const DOCS = gerarDadosSinteticos(1, 7);

const iniciar = ({ codigo, docs, dono }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: [dono] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: dono, name: 'Dono Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => dono, isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries((ids || []).map((i) => [i, { name: 'Usuário ' + i }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrirPagina(vp) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.mobile ? 2 : 1, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, dono: DONO });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 90000 });
  await page.waitForTimeout(500);
  await page.evaluate(pôrDadosExtras);
  await page.evaluate(() => { const o = window.telaRelatorios; window.__rels = {}; window.telaRelatorios = function (el, cfg) { try { window.__rels[cfg.h1] = cfg; } catch (e) {} return o.apply(this, arguments); }; });
  return { ctx, page, erros };
}
const ir = async (page, h) => { await page.evaluate((x) => JBNAV.ir(x), h); await page.waitForTimeout(650); };
const bancoSemUso = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].filter(([k]) => !/^(log|uso|diagnostico|ws)\//.test(k)).map(([k, v]) => [k, v.versao])));

/* lançamentos fictícios que os dados simulados não têm (só na memória da página: nada vai para o banco) */
function pôrDadosExtras() {
  const R = (d) => ({ criadoEm: d + 'T12:00:00.000Z', criadoPor: 'u_DONO' });
  const cli = (DATA.clientes[0] || {}).id || 'cli-x';
  const itens = DATA.almItens.slice(0, 5);
  /* paletes: compras, consertos, saídas, devoluções (boas e quebradas), quebras, descartes e cobranças em 4 meses */
  const pal = [{ id: 'pt-t1', jbt: 'tipo', data: '2026-01-02', nome: 'Palete teste', milPorPalete: 1, valorReposicao: 50, valorCobranca: 60, situacao: 'Ativo', ...R('2026-01-02') }];
  [['2026-07-03', 40, 1600], ['2026-09-10', 20, 900]].forEach(([d, q, t], i) => pal.push({ id: 'pc-t' + i, jbt: 'compra', data: d, kind: 'compra', palTipo: 'pt-t1', qtd: q, total: t, fornecedor: 'Fornecedor de paletes', ...R(d) }));
  [['2026-08-12', 3, 75], ['2026-10-02', 2, 50]].forEach(([d, q, t], i) => pal.push({ id: 'pk-t' + i, jbt: 'compra', data: d, kind: 'conserto', palTipo: 'pt-t1', qtd: q, total: t, fornecedor: 'Oficina', ...R(d) }));
  [['2026-07-15', 'saida', { qtd: 18, clienteId: cli, origem: 'livre' }], ['2026-08-01', 'devolucao', { bom: 9, quebrado: 3, qtd: 12, clienteId: cli }], ['2026-08-20', 'quebra', { qtd: 2, origem: 'livre' }],
   ['2026-09-05', 'saida', { qtd: 10, clienteId: cli, origem: 'livre' }], ['2026-09-25', 'cobranca', { qtd: 2, total: 120, clienteId: cli }], ['2026-10-08', 'devolucao', { bom: 6, quebrado: 0, qtd: 6, clienteId: cli }],
   ['2026-10-09', 'descarte', { qtd: 1, origem: 'conserto' }]].forEach(([d, t, x], i) => pal.push({ id: 'pm-t' + i, jbt: 'mov', data: d, tipo: t, palTipo: 'pt-t1', ...x, ...R(d) }));
  DATA.pal = [...DATA.pal, ...pal];
  /* almoxarifado: requisições com custo, uma devolução em outro mês e EPIs */
  const alm = [];
  [['2026-09-04', 'Produção', 0, 3, 12.5], ['2026-09-18', 'Manutenção', 1, 2, 40], ['2026-10-06', 'Produção', 2, 5, 8], ['2026-10-21', 'Pátio e expedição', 3, 1, 95], ['2026-11-03', 'Manutenção', 4, 4, 22.75]]
    .forEach(([d, setor, k, q, cu], i) => alm.push({ id: 'as-t' + i, jbt: 'saida', data: d, setor, maquinaId: '', itens: [{ itemId: itens[k].id, qtd: q, custoUnit: cu, custoTotal: Math.round(q * cu * 100) / 100 }], ...R(d) }));
  alm.push({ id: 'ad-t0', jbt: 'devolucao', data: '2026-10-02', saidaId: 'as-t1', itens: [{ itemId: itens[1].id, qtd: 1 }], ...R('2026-10-02') });
  [['2026-09-09', 2], ['2026-10-15', 3], ['2026-11-10', 1]].forEach(([d, q], i) => alm.push({ id: 'ae-t' + i, jbt: 'epi', data: d, funcId: 'f0001', itemId: itens[0].id, qtd: q, ...R(d) }));
  DATA.alm = [...DATA.alm, ...alm];
  /* barro: extração ligada (configuração), uma jazida, um motorista por carrada e lançamentos em 3 meses */
  const barro = [{ id: 'cfg', jbt: 'config', data: '2026-01-02', mostrarExtracao: true, ...R('2026-01-02') }, { id: 'jz-t1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida teste', distanciaKm: 6, ...R('2026-01-02') },
    { id: 'mt-t1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista teste', tipo: 'Terceirizado', forma: 'Por carrada', valorCarrada: 180, ...R('2026-01-02') }];
  [['2026-08-11', 6, 12, 180, 0], ['2026-08-25', 4, 12.5, 180, 60], ['2026-09-14', 8, 11.8, 190, 0], ['2026-10-30', 5, 12, 200, 40]]
    .forEach(([d, q, ton, v, aj], i) => barro.push({ id: 'bx-t' + i, jbt: 'ext', data: d, jazidaId: 'jz-t1', carradas: [{ id: 'cl-t' + i, motoristaId: 'mt-t1', qtd: q, ton, valor: v, forma: 'Por carrada' }], maquinas: [],
      outros: [...(aj ? [{ tipo: 'Diária de ajudante', valor: aj }] : []), { tipo: 'Outro', valor: 25 }], ...R(d) }));
  DATA.barro = [...DATA.barro, ...barro];
  /* controle por grade: dois trabalhadores, lançamentos na Enforna e na Desenforna e pagamentos em 3 meses */
  DATA.prodGradeTrab = [...DATA.prodGradeTrab, { id: 'gt-t1', nome: 'Trabalhador teste 1', setor: 'Enforna', situacao: 'Ativo', ...R('2026-08-01') }, { id: 'gt-t2', nome: 'Trabalhador teste 2', setor: 'Desenforna', situacao: 'Ativo', ...R('2026-08-01') }];
  const gr = [];
  [['2026-08-04', 'gt-t1', 'Enforna', 12, 4.5], ['2026-08-05', 'gt-t2', 'Desenforna', 9, 5], ['2026-09-02', 'gt-t1', 'Enforna', 15, 4.5], ['2026-09-03', 'gt-t2', 'Desenforna', 11, 5.25], ['2026-10-01', 'gt-t1', 'Enforna', 8, 4.75]]
    .forEach(([d, t, s, g, v], i) => gr.push({ id: 'gl-t' + i, tipo: 'lanc', data: d, trabId: t, setor: s, grades: g, valorGrade: v, ...R(d) }));
  [['2026-08-20', 'gt-t1', 50], ['2026-09-20', 'gt-t2', 70], ['2026-10-10', 'gt-t1', 40]].forEach(([d, t, v], i) => gr.push({ id: 'gp-t' + i, tipo: 'pag', data: d, trabId: t, valor: v, forma: 'PIX', contaId: '', ...R(d) }));
  DATA.prodGrade = [...DATA.prodGrade, ...gr];
  /* refeições: café e almoço em dois meses (um NÃO não conta) */
  const al = [];
  [['2026-09-29', 'f0001', 'almoco', 12], ['2026-09-29', 'f0002', 'almoco', 12], ['2026-09-30', 'f0001', 'cafe', 4], ['2026-10-01', 'f0001', 'almoco', 12], ['2026-10-01', 'f0003', 'almoco', 12], ['2026-10-02', 'f0002', 'cafe', 4]]
    .forEach(([d, f, ref, v]) => al.push({ id: ref + '-' + d + '-' + f, data: d, funcionarioId: f, ref, sim: true, valor: v, hist: [[true, 'u_DONO', d + 'T12:00:00.000Z']] }));
  al.push({ id: 'almoco-2026-10-02-f0004', data: '2026-10-02', funcionarioId: 'f0004', ref: 'almoco', sim: false, valor: 12, hist: [[false, 'u_DONO', '2026-10-02T12:00:00.000Z']] });
  DATA.almoco = [...(DATA.almoco || []), ...al];
  return { pal: pal.length, alm: alm.length, barro: barro.length, grade: gr.length, almoco: al.length };
}

/* ---------- conferências feitas dentro da página (os mesmos construtores que a tela usa) ---------- */
const AJUDA = () => {
  window.__T = {
    fim: (m) => addDias(addMeses(m + '-01', 1), -1),
    mesDe: (m, U) => ({ ...U, rapido: 'pers', ini: U.ini && U.ini > m + '-01' ? U.ini : m + '-01', fim: U.fim && U.fim < addDias(addMeses(m + '-01', 1), -1) ? U.fim : addDias(addMeses(m + '-01', 1), -1) }),
    num: (v) => { if (typeof v === 'number') return v; const s = String(v == null ? '' : v).replace(/\s/g, '').replace(/[−–]/g, '-').replace(/[^\d,.-]/g, ''); return s ? +s.replace(/\./g, '').replace(',', '.') : 0; },
    igual: (a, b, tol) => Math.abs((+a || 0) - (+b || 0)) <= (tol == null ? 0.011 : tol),
    soma: (xs, f) => xs.reduce((a, x) => a + (+f(x) || 0), 0),
  };
};

const conferirProducao = (page) => page.evaluate(() => {
  const T = window.__T, P = window.PRODUCAO_SETOR, R = P.RELS_P, prob = [];
  const rel = (id) => R.find((r) => r.id === id);
  if (!rel('rp_mar_mes') || !rel('rp_mes')) return { prob: ['faltam os relatórios por mês na lista da Produção'] };
  const ordem = R.map((r) => r.id);
  if (ordem.indexOf('rp_mes') !== ordem.indexOf('rp_comp') + 1 || ordem.indexOf('rp_mar_mes') !== ordem.indexOf('rp_dia') + 1) prob.push('ordem na lista: ' + ordem.join(','));
  const U = { rapido: 'ano', ini: '2026-01-01', fim: hoje() };
  const M = rel('rp_mar_mes').b(U);
  const meses = mesesDoPeriodoV(U, DATA.pmaromba.map((r) => r.data));
  if (M.rows.length !== meses.length || meses.length < 6) prob.push(`maromba: ${M.rows.length} linhas para ${meses.length} meses`);
  const ks = ['n', 'grades', 'bruta', 'perdas', 'liq', 'ef', 'par', 'pend'];
  meses.forEach((m, i) => {
    const D = rel('rp_dia').b(T.mesDe(m, U)); const r = M.rows[i] || {};
    if (String(r.mes).indexOf(mesLongo(m)) !== 0) prob.push(`maromba: linha ${i} é "${r.mes}", esperado ${mesLongo(m)}`);
    ks.forEach((k) => { const a = T.soma(D.rows, (x) => x[k]); if (!T.igual(a, r[k], 0.001)) prob.push(`maromba ${m} ${k}: mês ${r[k]} ≠ soma dos dias ${a}`); });
    const dias = D.rows.filter((x) => x.n > 0).length; if (dias !== r.dias) prob.push(`maromba ${m}: ${r.dias} dias ≠ ${dias}`);
    if (r.ef && r.th !== Math.round(r.liq / (r.ef / 60))) prob.push(`maromba ${m}: tijolos/hora ${r.th}`);
    if (!T.igual(r.mil, Math.round(r.liq / 10) / 100, 0.001)) prob.push(`maromba ${m}: milheiros ${r.mil}`);
  });
  const DT = rel('rp_dia').b(U);
  ks.forEach((k) => { const a = T.soma(DT.rows, (x) => x[k]); if (!T.igual(a, M.total[k], 0.001)) prob.push(`maromba total ${k}: ${M.total[k]} ≠ ${a}`); });
  if (M.total.ef && M.total.th !== Math.round(M.total.liq / (M.total.ef / 60))) prob.push('maromba: tijolos/hora do total');
  /* Escolher o mês: a mesma linha */
  const mx = meses[Math.floor(meses.length / 2)]; const Ux = { rapido: 'mesesc', ini: mx + '-01', fim: T.fim(mx) };
  const Mx = rel('rp_mar_mes').b(Ux); const iX = meses.indexOf(mx);
  if (Mx.rows.length !== 1 || ks.some((k) => !T.igual(Mx.rows[0][k], M.rows[iX][k], 0.001)) || Mx.rows[0].mes !== mesLongo(mx)) prob.push(`maromba: "Escolher o mês" (${mx}) diferente da linha do ano`);
  /* resumo da produção: cada mês igual às contas do Comparativo (indicMes) */
  const S = rel('rp_mes').b(U);
  const ms2 = mesesDoPeriodoV(U, [...DATA.pmaromba, ...DATA.pparadas, ...DATA.psecmov.filter((x) => x.mov === 'Perda'), ...DATA.pfornadas, ...DATA.pdesenf, ...(DATA.consumos || []).filter((c) => c.setor === 'lenha')].map((r) => r.data));
  if (S.rows.length < 6) prob.push(`resumo: só ${S.rows.length} meses`);
  const ks2 = ['liq', 'enf', 'nEnf', 'des', 'p1', 'p2', 'perMar', 'perSec', 'perDes', 'perTot', 'pend'];
  S.rows.forEach((r, i) => { const m = ms2.find((x) => String(r.mes).indexOf(mesLongo(x)) === 0); if (!m) { prob.push('resumo: mês não achado ' + r.mes); return; }
    const X = P.indicMes(m); ks2.forEach((k) => { if (!T.igual(X[k], r[k], 0.001)) prob.push(`resumo ${m} ${k}: ${r[k]} ≠ ${X[k]}`); });
    const ap = X.aprov == null ? '—' : fNum(X.aprov, 1) + '%'; if (r.aprov !== ap) prob.push(`resumo ${m} aproveitamento ${r.aprov} ≠ ${ap}`);
    if ((X.lenha || '—') !== r.lenha) prob.push(`resumo ${m} lenha ${r.lenha} ≠ ${X.lenha}`); });
  ks2.forEach((k) => { if (!T.igual(T.soma(S.rows, (x) => x[k]), S.total[k], 0.001)) prob.push('resumo: total ' + k); });
  /* perdas e pendências num quadro logo abaixo (a tabela principal cabe na folha) */
  const Q = (S.extras || [])[0]; if (!Q || Q.rows.length !== S.rows.length || Q.rows.some((q, i) => ['perMar', 'perSec', 'perDes', 'perTot', 'pend'].some((k) => q[k] !== S.rows[i][k]) || q.mes !== S.rows[i].mes)) prob.push('resumo: quadro de perdas e pendências');
  if (S.cols.length > 10 || M.cols.length > 12) prob.push(`colunas demais para a folha: ${S.cols.length} / ${M.cols.length}`);
  const tAp = T.soma(S.rows, (x) => x.des) ? fNum((T.soma(S.rows, (x) => x.p1) + T.soma(S.rows, (x) => x.p2)) / T.soma(S.rows, (x) => x.des) * 100, 1) + '%' : '—';
  if (S.total.aprov !== tAp) prob.push('resumo: aproveitamento do total');
  /* Comparativo de um mês com produção: os números do resumo são os do Comparativo */
  const C = rel('rp_comp').b({ mes: mx }); const linhaC = (rot) => (C.rows.find((x) => x.ind === rot) || {}).atual;
  const rx = S.rows.find((x) => String(x.mes).indexOf(mesLongo(mx)) === 0) || {};
  if (linhaC('Desenfornado (tijolos)') !== fNum(Math.round(rx.des || 0))) prob.push(`resumo × Comparativo (${mx}): desenfornado ${rx.des} × ${linhaC('Desenfornado (tijolos)')}`);
  return { prob, nM: M.rows.length, nS: S.rows.length, liq: M.total.liq, des: S.total.des };
});

const conferirConsumo = (page, setor) => page.evaluate((setor) => {
  const T = window.__T, prob = []; const rel = (id) => RELS_V.find((r) => r.id === id);
  const R = rel('rc_mes_local'); if (!R) return { prob: ['falta o relatório por mês e local'] };
  const U = { ...UIRV, setor, rapido: 'ano', ini: '2026-01-01', fim: hoje(), produto: '', local: '', usuario: '', fornecedor: '', cliente: '', forma: '', stvenda: '', stfin: '' };
  const M = R.b(U); const A = rel('rc_consumo').b(U);
  if (!A.rows.length) return { prob: ['sem lançamentos de ' + setor + ' nos dados simulados'] };
  const tc = T.soma(A.rows, (x) => x.custo), tq = T.soma(A.rows, (x) => x.qtd);
  if (!T.igual(T.soma(M.rows, (x) => x.custo), tc, 0.02) || !T.igual(M.total.custo, tc, 0.02)) prob.push(`custo do período ${M.total.custo} ≠ ${tc}`);
  if (M.total.n !== A.rows.length || T.soma(M.rows, (x) => x.n) !== A.rows.length) prob.push('lançamentos do período');
  if (setor === 'combustivel' && (!T.igual(M.total.qtd, tq, 0.01) || M.total.un !== 'L')) prob.push(`litros do período ${M.total.qtd} ≠ ${tq}`);
  const meses = mesesDoPeriodoV(U, A.rows.map((x) => x.data));
  meses.forEach((m) => {
    const L = rel('rc_local').b(T.mesDe(m, U)); const rs = M.rows.filter((x) => x._m === m);
    const chave = (x) => x.local + '|' + x.un; const mapa = new Map(L.rows.map((x) => [chave(x), x]));
    if (rs.length !== L.rows.length) prob.push(`${m}: ${rs.length} locais ≠ ${L.rows.length} em "por local" do mês`);
    rs.forEach((x) => { const y = mapa.get(chave(x)); if (!y || !T.igual(y.custo, x.custo) || !T.igual(y.qtd, x.qtd, 0.001) || y.n !== x.n) prob.push(`${m} ${x.local}: ${x.qtd}/${x.custo} ≠ ${y && y.qtd}/${y && y.custo}`); });
  });
  /* "Total de cada mês" × "Consumo e compras por mês" (o que já existia) */
  const E = M.extras[0], CM = rel('rc_mes').b(U);
  E.rows.forEach((x) => { const y = CM.rows.find((z) => String(x.mes).indexOf(z.mes) === 0); if (x.n && (!y || !T.igual(y.cc, x.custo) || y.qc !== x.qtd)) prob.push(`total do mês ${x.mes}: ${x.qtd}/${x.custo} ≠ ${y && y.qc}/${y && y.cc}`); });
  /* por tipo × "Litros por tipo" / "Consumo por tipo" de cada mês */
  const I = M.extras[1]; meses.forEach((m) => { const it = rel('rc_item').b(T.mesDe(m, U)); const rs = I.rows.filter((x) => x._m === m);
    if (!T.igual(T.soma(rs, (x) => x.custo), T.soma(it.rows, (x) => x.custo), 0.02)) prob.push(`${m}: custo por tipo`); });
  /* V184: compras por mês × lista de compras do período */
  const CP = rel('rc_compras_mes'); if (!CP) prob.push('falta Compras por mês'); else {
    const K = CP.b(U), L = rel('rc_compras').b(U); const tl = T.soma(L.rows, (x) => x.total);
    if (!T.igual(K.total === true ? T.soma(K.rows, (x) => x.total) : 0, tl, 0.02)) prob.push(`compras por mês ${T.soma(K.rows, (x) => x.total)} ≠ ${tl}`);
    if (T.soma(K.rows, (x) => x.n) !== L.rows.length) prob.push('compras por mês: nº de compras');
    if (!T.igual(T.soma(K.extras[0].rows, (x) => x.total), tl, 0.02)) prob.push('compras por fornecedor e mês');
    K.rows.forEach((x) => { const L2 = rel('rc_compras').b(T.mesDe(x._m, U)); if (!T.igual(T.soma(L2.rows, (y) => y.total), x.total, 0.02)) prob.push(`compras ${x._m}: ${x.total}`); });
  }
  return { prob, meses: meses.length, nome: R.n, custo: M.total.custo };
}, setor);

const conferirVendas = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const rel = (id) => RELS_V.find((r) => r.id === id);
  const R = rel('rv_mes'); if (!R) return { prob: ['falta Vendas por mês'] };
  const U = { ...UIRV, setor: 'vendas', rapido: 'ano', ini: '2026-01-01', fim: hoje(), cliente: '', produto: '', vendedor: '', regiao: '', forma: '', usuario: '', stvenda: '', stfin: '' };
  const M = R.b(U), P = rel('rv_periodo').b(U);   /* período maior que 62 dias: "por período" já agrupa por mês */
  if (!P.rows.length) return { prob: ['sem vendas nos dados simulados'] };
  P.rows.forEach((y) => { const x = M.rows.find((z) => String(z.per).indexOf(y.per) === 0); if (!x || !['n', 'bruto', 'desc', 'frete', 'dev', 'liq', 'total', 'mil'].every((k) => T.igual(x[k], y[k]))) prob.push('mês ' + y.per); });
  if (M.rows.length < P.rows.length) prob.push('meses a menos');
  const Ux = { ...U, rapido: 'mesesc', ini: '2026-11-01', fim: '2026-11-30' }; const Mx = R.b(Ux);
  if (Mx.rows.length !== 1 || Mx.cols[0].l !== 'Mês') prob.push('Escolher o mês: devia ser uma linha só, por mês');
  return { prob, n: M.rows.length };
});

const conferirAlmox = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const cfg = window.__rels['Relatórios do almoxarifado']; if (!cfg) return { prob: ['a tela de relatórios do almoxarifado não abriu'] };
  const rel = (id) => cfg.rels.find((r) => r.id === id); if (!rel('mes')) return { prob: ['falta Consumo e compras por mês'] };
  if (cfg.rels[0].id !== 'mes') prob.push('não é o primeiro da lista');
  const U = { id: 'mes', rapido: 'tudo', ini: '', fim: '' };
  const M = rel('mes').b(U); const S = rel('setor').b(U), F = rel('forn').b(U), E = rel('epi').b(U);
  const sm = (L, k) => T.soma(L, (x) => x[k]);
  if (!T.igual(sm(M.rows, 'v'), sm(S.rows, 'v'), 0.03)) prob.push(`consumo ${sm(M.rows, 'v')} ≠ por setor ${sm(S.rows, 'v')}`);
  if (!T.igual(sm(M.rows, 'comp'), sm(F.rows, 'v'), 0.03) || !T.igual(sm(M.rows, 'pago'), sm(F.rows, 'pago'), 0.03) || !T.igual(sm(M.rows, 'saldo'), sm(F.rows, 'saldo'), 0.03)) prob.push('compras ≠ "Compras por fornecedor"');
  if (!T.igual(sm(M.rows, 'epi'), sm(E.rows, 'q'), 0.001)) prob.push('EPIs ≠ "EPIs entregues"');
  if (M.total !== true || !M.extras || !M.extras[0] || !M.extras[0].rows.length) prob.push('sem total ou sem o quadro por setor');
  const meses = ['2026-09', '2026-10', '2026-11'];
  meses.forEach((m) => { const Um = { id: 'mes', rapido: 'mesesc', ini: m + '-01', fim: T.fim(m) }; const r = M.rows.find((x) => String(x.mes).indexOf(mesLongo(m)) === 0);
    const Sm = rel('setor').b(Um), Fm = rel('forn').b(Um);
    if (!r || !T.igual(r.v, sm(Sm.rows, 'v'), 0.02) || !T.igual(r.comp, sm(Fm.rows, 'v'), 0.02)) prob.push(`${m}: ${r && r.v}/${r && r.comp} ≠ ${sm(Sm.rows, 'v')}/${sm(Fm.rows, 'v')}`);
    const porSetor = M.extras[0].rows.filter((x) => String(x.mes).indexOf(mesLongo(m)) === 0);
    Sm.rows.forEach((y) => { const x = porSetor.find((z) => z.setor === y.rot); if (!x || !T.igual(x.v, y.v, 0.02)) prob.push(`${m} setor ${y.rot}: ${x && x.v} ≠ ${y.v}`); }); });
  const out = M.rows.find((x) => String(x.mes).indexOf('outubro') === 0); if (!out || out.dev !== 1) prob.push('a devolução de 02/10 devia entrar em outubro');
  return { prob, n: M.rows.length };
});

const conferirPaletes = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const cfg = window.__rels['Relatórios de paletes']; if (!cfg) return { prob: ['a tela de relatórios de paletes não abriu'] };
  const rel = (id) => cfg.rels.find((r) => r.id === id); if (!rel('mes')) return { prob: ['falta Movimentações por mês'] };
  const U = { id: 'mes', rapido: 'tudo', ini: '', fim: '' };
  const M = rel('mes').b(U), V = rel('mov').b(U), C = rel('compras').b(U), P = rel('perdas').b(U);
  const sm = (k) => T.soma(M.rows, (x) => x[k]); const mov = (rot) => T.soma(V.rows.filter((x) => x.mov === rot), (x) => x.q);
  [['sai', 'Saída para cliente'], ['dev', 'Devolução'], ['que', 'Quebra'], ['desc', 'Descarte'], ['cob', 'Cobrança']].forEach(([k, rot]) => { if (!T.igual(sm(k), mov(rot), 0.001)) prob.push(`${k}: ${sm(k)} ≠ ${mov(rot)} (${rot})`); });
  const comp = C.rows.filter((x) => x.kind === 'Compra'), cons = C.rows.filter((x) => x.kind === 'Conserto');
  if (!T.igual(sm('comp'), T.soma(comp, (x) => x.q)) || !T.igual(sm('vcomp'), T.soma(comp, (x) => x.total)) || !T.igual(sm('cons'), T.soma(cons, (x) => x.q)) || !T.igual(sm('vcons'), T.soma(cons, (x) => x.total))) prob.push('compras e consertos');
  if (!T.igual(sm('devq'), T.soma(P.rows.filter((x) => x.mov === 'Devolvido quebrado'), (x) => x.q))) prob.push('devolvidos quebrados');
  if (!T.igual(sm('vcob'), 120)) prob.push('valor cobrado');
  const ago = M.rows.find((x) => String(x.mes).indexOf('agosto') === 0); if (!ago || ago.dev !== 12 || ago.devq !== 3 || ago.que !== 2 || ago.cons !== 3) prob.push('agosto: ' + JSON.stringify(ago));
  if (M.rows.length < 4 || M.total !== true) prob.push('meses ou total');
  return { prob, n: M.rows.length };
});

const conferirBarro = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const cfg = window.__rels['Relatórios do barro']; if (!cfg) return { prob: ['a tela de relatórios do barro não abriu'] };
  const rel = (id) => cfg.rels.find((r) => r.id === id); if (!rel('extmes')) return { prob: ['falta Extração por mês (com a extração ligada)'] };
  const U = { id: 'extmes', rapido: 'tudo', ini: '', fim: '', extra: '' };
  const M = rel('extmes').b(U), D = rel('periodo').b(U);
  const ks = ['car', 'ton', 'frete', 'comb', 'mo', 'maq', 'out', 'total'];
  ks.forEach((k) => { if (!T.igual(T.soma(M.rows, (x) => x[k]), D.total[k], 0.03) || !T.igual(M.total[k], D.total[k], 0.001)) prob.push(`total ${k}: ${M.total[k]} ≠ ${D.total[k]}`); });
  ['2026-08', '2026-09', '2026-10'].forEach((m) => { const Dm = rel('periodo').b({ ...U, ini: m + '-01', fim: T.fim(m) }); const r = M.rows.find((x) => String(x.mes).indexOf(mesLongo(m)) === 0);
    if (!r || ks.some((k) => !T.igual(r[k], Dm.total[k], 0.001)) || r.n !== Dm.rows.length || !T.igual(r.pt, Dm.total.pt, 0.001)) prob.push(`${m}: ${JSON.stringify(r)}`); });
  if (M.rows.length !== 3) prob.push(`${M.rows.length} meses (esperado 3)`);
  return { prob, n: M.rows.length, total: M.total.total };
});

const conferirGrade = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const G = window.JB_GRADE;
  const tab = (D) => { const s = D.blocos.find((b) => b.tipo === 'secao' && b.tabela); return s ? s.tabela : null; };
  const U = { tipo: 'tudo', ref: '', de: '', ate: '', setor: '', trab: '', rel: 'mes' };
  const M = tab(G.docRel(U, ['mes'])), S = tab(G.docRel(U, ['setor']));
  if (!M || M.head[0] !== 'Mês') return { prob: ['o relatório "Por mês" do controle por grade não saiu'] };
  const tot = S.body.find((r) => r[0] === 'Total'); const col = (h) => M.head.indexOf(h);
  const sm = (h) => T.soma(M.body, (r) => T.num(r[col(h)]));
  if (!T.igual(sm('Total de grades'), T.num(tot[2]), 0.001) || !T.igual(sm('Total devido'), T.num(tot[4])) || !T.igual(sm('Total pago'), T.num(tot[5]))) prob.push(`soma dos meses ≠ "Por setor": ${sm('Total de grades')}/${sm('Total devido')}/${sm('Total pago')} × ${tot.join(' | ')}`);
  if (T.num(M.foot[col('Total devido')]) !== Math.round(sm('Total devido') * 100) / 100) prob.push('linha Total');
  ['2026-08', '2026-09', '2026-10'].forEach((m) => { const Sm = tab(G.docRel({ ...U, tipo: 'mes', ref: m + '-15' }, ['setor'])); const t = Sm.body.find((r) => r[0] === 'Total'); const r = M.body.find((x) => x[0].indexOf(mesLongo(m)) === 0);
    if (!r || !T.igual(T.num(r[col('Total devido')]), T.num(t[4])) || !T.igual(T.num(r[col('Total pago')]), T.num(t[5])) || !T.igual(T.num(r[col('Total de grades')]), T.num(t[2]), 0.001)) prob.push(`${m}: ${r && r.join(' | ')} × ${t.join(' | ')}`); });
  return { prob, n: M.body.length };
});

const conferirRefeicoes = (page) => page.evaluate(() => {
  const T = window.__T, prob = []; const A = window.JB_ALMOCO;
  const R = A.dadosRel({ de: '2026-09-01', ate: '2026-10-31', fid: '', ref: '', aba: 'mes', n: 60 });
  if (!R.MS || R.MS.length !== 2) return { prob: ['refeições por mês: ' + (R.MS && R.MS.length) + ' meses'] };
  R.MS.forEach((x, i) => { const m = i ? '2026-10' : '2026-09'; const ds = R.DS.filter((d) => d.data.startsWith(m));
    ['total', 'valor', 'almoco', 'cafe', 'janta'].forEach((k) => { if (!T.igual(x[k], T.soma(ds, (d) => d[k]))) prob.push(`${m} ${k}: ${x[k]}`); });
    if (x.dias !== ds.length) prob.push(`${m}: dias`); });
  if (R.MS[0].pessoas !== 2 || R.MS[1].pessoas !== 3 || R.MS[1].almoco !== 2 || R.MS[1].cafe !== 1) prob.push('pessoas ou refeições: ' + JSON.stringify(R.MS));
  if (!T.igual(T.soma(R.MS, (x) => x.valor), R.tot.valor)) prob.push('valor total');
  return { prob, MS: R.MS.map((x) => x.mes + ': ' + x.total + ' refeições, ' + fMoeda(x.valor)).join(' · ') };
});

/* a lista de cada setor mostra o relatório novo, a tela desenha a tabela com Total e nada passa da largura */
async function verNaTela(page, rota, sel, vp, antes) {
  if (antes) await ir(page, antes);
  await ir(page, rota);
  const achou = await page.evaluate((s) => { const a = document.querySelector(s); if (a) a.click(); return !!a; }, sel); if (!achou) return { achou: false };
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const t = document.querySelector('.relgrid table.tbl') || document.querySelector('.pg-tb') || document.querySelector('.alm-tb');
    const foot = t && (t.tFoot || t.querySelector('tr.pg-fim'));
    return { achou: true, linhas: t ? t.tBodies[0].rows.length : 0, total: foot ? foot.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : '', sw: document.documentElement.scrollWidth, iw: innerWidth,
      periodo: (document.querySelector('[data-r="rapido"]') || {}).value || '', aberto: (document.querySelector('.rel-trocar b') || {}).textContent || '' };
  });
}

try {
  for (const vp of [{ width: 1366, height: 900, nome: 'computador' }, { width: 390, height: 844, nome: 'celular', mobile: true }]) {
    console.log(`\n${vp.nome}:`);
    const { ctx, page, erros } = await abrirPagina(vp);
    const banco0 = await bancoSemUso(page);
    await page.evaluate(AJUDA);

    if (!vp.mobile) {
      /* 1. as contas: cada mês = soma dos relatórios de sempre daquele mês */
      const p = await conferirProducao(page);
      ok(p.prob.length === 0, `Produção: "Produção da maromba por mês" (${p.nM} meses, ${p.liq} tijolos líquidos) = soma do "por dia" de cada mês, e "Resumo da produção por mês" (${p.nS} meses) = as contas do Comparativo${p.prob.length ? ' → ' + p.prob.slice(0, 6).join(' · ') : ''}`);
      for (const s of ['combustivel', 'lenha']) {
        const c = await conferirConsumo(page, s);
        ok(c.prob.length === 0, `${s}: "${c.nome}" (${c.meses} meses) = "por local" e "por tipo" de cada mês, total = "Abastecimentos/Consumo" do período, total de cada mês = "Consumo e compras por mês"${c.prob.length ? ' → ' + c.prob.slice(0, 6).join(' · ') : ''}`);
      }
      const v = await conferirVendas(page);
      ok(v.prob.length === 0, `Vendas: "Vendas por mês" (${v.n} meses) = "Vendas por período" agrupado por mês${v.prob.length ? ' → ' + v.prob.join(' · ') : ''}`);
      await ir(page, '#/almRel'); const a = await conferirAlmox(page);
      ok(a.prob.length === 0, `Almoxarifado: "Consumo e compras por mês" (${a.n} meses) = "Consumo por setor", "Compras por fornecedor" e "EPIs" de cada mês e do período${a.prob.length ? ' → ' + a.prob.join(' · ') : ''}`);
      await ir(page, '#/palRel'); const pl = await conferirPaletes(page);
      ok(pl.prob.length === 0, `Paletes: "Movimentações por mês" (${pl.n} meses) = "por tipo", "Compras e consertos" e "Quebras"${pl.prob.length ? ' → ' + pl.prob.join(' · ') : ''}`);
      await ir(page, '#/barroRel'); const b = await conferirBarro(page);
      ok(b.prob.length === 0, `Barro: "Extração por mês" (${b.n} meses, custo ${b.total}) = "dia a dia" de cada mês, com os mesmos custos separados${b.prob.length ? ' → ' + b.prob.join(' · ') : ''}`);
      const g = await conferirGrade(page);
      ok(g.prob.length === 0, `Controle por grade: "Por mês" (${g.n} meses) = "Por setor" de cada mês e do período${g.prob.length ? ' → ' + g.prob.join(' · ') : ''}`);
      const r = await conferirRefeicoes(page);
      ok(r.prob.length === 0, `Refeições: "Por mês" = soma dos dias (${r.MS || ''})${r.prob.length ? ' → ' + r.prob.join(' · ') : ''}`);
      /* nome do mês que o período pega só em parte */
      const rot = await page.evaluate(() => [rotMesV('2026-10', { ini: '2026-10-15', fim: '2026-11-30' }), rotMesV('2026-11', { ini: '2026-10-15', fim: '2026-11-10' }), rotMesV('2026-12', { ini: '2026-01-01', fim: hoje() }), rotMesV('2026-09', { ini: '2026-01-01', fim: hoje() })]);
      ok(rot[0] === 'outubro de 2026 (a partir de 15/10)' && rot[1] === 'novembro de 2026 (até 10/11)' && rot[2] === 'dezembro de 2026 (até ' + (await page.evaluate(() => fData(hoje()).slice(0, 5))) + ')' && rot[3] === 'setembro de 2026', `mês pego em parte vem avisado no nome: ${rot.join(' · ')}`);
    }

    /* 2. na tela: o relatório aparece na lista, abre com o ano (vindo de "Este mês"), tabela com Total, sem passar da largura */
    const telas = [
      ['Produção · maromba por mês', '#/prel', '[data-rel="rp_mar_mes"]', null, true],
      ['Produção · resumo por mês', '#/prel', '[data-rel="rp_mes"]', null, true],
      ['Combustível · consumo por mês e veículo', '#/relvendas', '[data-rel="rc_mes_local"]', '#/setor-combustivel', true],
      ['Lenha · consumo por mês e forno', '#/relvendas', '[data-rel="rc_mes_local"]', '#/setor-lenha', true],
      ['Vendas · vendas por mês', '#/relvendas', '[data-rel="rv_mes"]', '#/setor-vendas', true],
      ['Almoxarifado · consumo e compras por mês', '#/almRel', '[data-rel="mes"]', null, false],
      ['Paletes · movimentações por mês', '#/palRel', '[data-rel="mes"]', null, false],
      ['Barro · extração por mês', '#/barroRel', '[data-rel="extmes"]', null, false],
    ];
    for (const [nome, rota, sel, antes, doAno] of telas) {
      if (doAno && rota === '#/relvendas') await page.evaluate(() => { UIRV.rapido = 'mes'; UIRV.ini = hoje().slice(0, 8) + '01'; UIRV.fim = hoje(); });   /* a Produção começa em "Este mês" (o padrão) */
      const t = await verNaTela(page, rota, sel, vp, antes);
      const largura = !vp.mobile || t.sw <= t.iw + 1;
      const nomeEsperado = { 'Combustível · consumo por mês e veículo': 'Consumo por mês e veículo ou máquina', 'Lenha · consumo por mês e forno': 'Consumo por mês e forno ou local' }[nome];
      ok(t.achou && t.linhas > 0 && /^Total/.test(t.total) && largura && (!doAno || t.periodo === 'ano') && (!nomeEsperado || t.aberto === nomeEsperado), `${nome}: “${t.aberto}” na lista, ${t.linhas} linha(s) com Total${doAno ? `, abriu com "${t.periodo === 'ano' ? 'Este ano' : t.periodo}"` : ''}${vp.mobile ? `, largura ${t.sw} px` : ''}${t.achou ? '' : ' (NÃO ACHOU NA LISTA)'}`);
      if (process.env.FOTOS && nome.startsWith('Produção · maromba')) await page.screenshot({ path: join(RAIZ, `saida/relatorios-mensais-${vp.nome}.png`), fullPage: !vp.mobile });
    }
    /* "Mês anterior" continua sendo o mês anterior (é o total daquele mês) */
    await ir(page, '#/prel');
    await page.evaluate(() => { const s = document.querySelector('[data-r="rapido"]'); s.value = 'mesant'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(400);
    await page.evaluate(() => { const a = document.querySelector('[data-rel="rp_dia"]'); if (a) a.click(); }); await page.waitForTimeout(300);
    const ma = await verNaTela(page, '#/prel', '[data-rel="rp_mar_mes"]', vp);
    ok(ma.periodo === 'mesant' && ma.linhas <= 1, `com "Mês anterior", o relatório por mês continua sendo só aquele mês (${ma.linhas} linha)`);
    /* controle por grade e refeições: a aba "Por mês" */
    await ir(page, '#/pgRel'); await page.evaluate(() => { const b = document.querySelector('[data-pgrel="mes"]'); if (b) b.click(); }); await page.waitForTimeout(600);
    const gr = await page.evaluate(() => ({ th: (document.querySelector('.pg-tb th') || {}).textContent, n: document.querySelectorAll('.pg-tb tbody tr:not(.pg-fim)').length, fim: (document.querySelector('.pg-tb tr.pg-fim') || {}).textContent || '', sw: document.documentElement.scrollWidth, iw: innerWidth }));
    ok(gr.th === 'Mês' && gr.n >= 3 && /^Total/.test(gr.fim) && (!vp.mobile || gr.sw <= gr.iw + 1), `Controle por grade: aba "Por mês" com ${gr.n} meses e Total (o período passou para o ano)${vp.mobile ? `, largura ${gr.sw} px` : ''}`);
    await ir(page, '#/almocoRel'); await page.evaluate(() => { const b = document.querySelector('[data-alm-aba="mes"]'); if (b) b.click(); }); await page.waitForTimeout(600);
    const am = await page.evaluate(() => ({ th: (document.querySelector('.alm-tb th') || {}).textContent, n: document.querySelectorAll('.alm-tb tbody tr').length, fim: (document.querySelector('.alm-tb tfoot') || {}).textContent || '', sw: document.documentElement.scrollWidth, iw: innerWidth, ano: !!document.querySelector('[data-alm-r="ano"]') }));
    ok(am.th === 'Mês' && am.n >= 2 && /Total de/.test(am.fim) && am.ano && (!vp.mobile || am.sw <= am.iw + 1), `Refeições: aba "Por mês" com ${am.n} meses, Total e o botão "Este ano"${vp.mobile ? `, largura ${am.sw} px` : ''}`);

    ok((await bancoSemUso(page)) === banco0, 'nada foi gravado no banco (só leitura)');
    ok(erros.length === 0, `sem erro de JavaScript${erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  }
} catch (e) { console.error(e); falhas++; }
await browser.close(); http.close();
console.log(falhas ? `\n✘ ${falhas} falha(s)` : '\n✔ relatórios por mês conferidos');
process.exit(falhas ? 1 : 0);
