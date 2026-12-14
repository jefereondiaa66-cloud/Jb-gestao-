#!/usr/bin/env node
// Teste da V184 · relatório "Perda por forno" da Produção, no programa REAL (saida/claude.html) num Chromium, com o banco central
// simulado (scripts/lib/servidor-falso.mjs) e dados SIMULADOS (semente fixa) mais três cargas inventadas em junho de 2025, mês
// que os dados simulados não usam. Nada sai para a internet nem é gravado no banco. Confere:
//   - o relatório está na lista da Produção, logo depois de "Fornos e fornadas";
//   - o balanço do mês: o que as três cargas e a maromba inventadas somam bate com o que entrou na conta (maromba, enfornado,
//     desenfornado, perda no forno, perda no secador estimada = maromba − enfornado, perda total);
//   - a estimativa com a perda normal nas cargas sem desenforna lançada;
//   - cada carga recebe a situação certa: acima do padrão (8%), dentro do padrão (3,75%) e sem desenforna lançada;
//   - o limite vem das Configurações do setor (mudar de 5% para 10% tira a carga de 8% de "acima do padrão");
//   - a tabela de cada forno e a de cada carga somam o mesmo que o balanço;
//   - o relatório só lê: nada gravado no banco; sem erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-perda-forno.mjs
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
/* três cargas e uma maromba inventadas em junho de 2025 (os dados simulados só têm 2026), em três fornos que só o teste usa */
const FORNOS_T = ['forno-teste-1', 'forno-teste-2', 'forno-teste-3'];
FORNOS_T.forEach((id, i) => DOCS.push(['locais', id, { id, nome: 'Forno teste ' + (i + 1), tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 65, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: 'u_DONO' }]));
{
  const R = (d) => ({ criadoEm: d + 'T12:00:00.000Z', criadoPor: 'u_DONO' });
  const enf = (id, f, d, n, q) => ({ id, tipo: 'fornada', data: d, hora: '08:00', numero: n, fornoId: f, quantidade: q, situacao: 'Em enforna', confirmacao: 'Confirmada', confirmadaEm: d + 'T12:00:00.000Z', confirmadaPor: 'u_DONO', ...R(d) });
  const des = (id, f, fid, d, p1, p2) => ({ id, tipo: 'desenforna', data: d, hora: '09:00', fornoId: f, fornadaId: fid, total: p1 + p2, primeira: p1, segunda: p2, quebrados: 0, trincados: 0, outras: 0, aprovado: p1 + p2, situacao: 'Confirmado', ...R(d) });
  const itens = [enf('t-e1', FORNOS_T[0], '2025-06-10', 1, 50000), enf('t-e2', FORNOS_T[1], '2025-06-12', 1, 40000), enf('t-e3', FORNOS_T[2], '2025-06-15', 1, 30000),
    des('t-d1', FORNOS_T[0], 't-e1', '2025-06-13', 46000, 0), des('t-d2', FORNOS_T[1], 't-e2', '2025-06-14', 37000, 1500),
    { id: 't-m1', tipo: 'maromba', data: '2025-06-05', grades: 100, porGrade: 1000, bruta: 100000, liquida: 100000, perdas: 0, incompleta: 0, situacao: 'Confirmado', ...R('2025-06-05') }];
  DOCS.push(['prodFab', '2025-06-s0', { chave: '2025-06-s0', items: Object.fromEntries(itens.map((x) => [x.id, x])) }]);
}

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
const bancoSemUso = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].filter(([k]) => !/^(log|uso|diagnostico|ws)\//.test(k)).map(([k, v]) => [k, v.versao])));
try {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, dono: DONO });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 90000 });
  await page.waitForTimeout(500);
  const banco0 = await bancoSemUso(page);

  /* na lista da Produção, depois de "Fornos e fornadas" */
  const ordem = await page.evaluate(() => PRODUCAO_SETOR.RELS_P.map((r) => r.id));
  ok(ordem.indexOf('rp_perda_forno') === ordem.indexOf('rp_fornadas') + 1 && ordem.indexOf('rp_fornadas') >= 0, `Perda por forno está na lista da Produção, logo depois de "Fornos e fornadas" (${ordem.indexOf('rp_perda_forno') + 1}º de ${ordem.length})`);

  /* período de junho de 2025 (os dados simulados só têm 2026; as três cargas e a maromba inventadas estão só nele) */
  const U = { rapido: 'pers', ini: '2025-06-01', fim: '2025-06-28' };
  const calc = (limite) => page.evaluate(([U, lim]) => { const rel = PRODUCAO_SETOR.RELS_P.find((r) => r.id === 'rp_perda_forno'); const x = rel.b(U); return JSON.parse(JSON.stringify({ rows: x.rows, total: x.total, extras: x.extras.map((e) => ({ t: e.titulo, rows: e.rows, nota: e.nota })), nota: x.nota })); }, [U, limite]);
  const dep = await calc();
  const lin = dep.rows.find((r) => String(r.mes).includes('junho')) || {};
  ok(lin.mar === 100000 && lin.enf === 120000 && lin.des === 84500, `balanço de junho: saiu da maromba ${lin.mar}, enfornado ${lin.enf}, desenfornado ${lin.des} (esperado 100000 / 120000 / 84500)`);
  ok(lin.sec === -20000, `perda no secador estimada = maromba − enfornado = ${lin.sec} (negativo: o forno recebeu mais do que a maromba fez)`);
  ok(lin.perF === 35500 && lin.perT === 15500 && lin.pctF === '29,6%' && lin.pctT === '15,5%', `perda no forno ${lin.perF} (4000 + 1500 + 30000 sem desenforna), perda total ${lin.perT} = −20000 + 35500 (${lin.pctT} da maromba); ${lin.pctF} do enfornado`);
  /* estimativa: a perda normal é a das duas cargas com desenforna (4000 + 1500 de 90000 = 6,1%); aplicada aos 30000 sem desenforna dá 1833 */
  const est = (dep.extras.find((e) => String(e.t).startsWith('Estimativa')) || { rows: [], t: '' });
  const er = est.rows[0] || {};
  ok(/6,1%/.test(est.t) && er.pend === 30000 && er.eP === 1833 && er.pF2 === 7333 && er.pT2 === -12667, `estimativa: ${est.t} → perda nos 30000 sem desenforna ${er.eP}, no forno ${er.pF2}, total ${er.pT2}`);
  const cargas = (dep.extras.find((e) => e.t === 'Cargas, uma a uma') || { rows: [] }).rows.filter((r) => String(r.ini).startsWith('2025-06'));
  const sit = Object.fromEntries(cargas.map((r) => [r.ini, r.sit]));
  ok(cargas.length === 3 && sit['2025-06-10'] === 'Acima de 5%' && String(sit['2025-06-12']).startsWith('Dentro do padrão') && sit['2025-06-15'] === 'Sem desenforna lançada', `situação de cada carga: ${JSON.stringify(sit)}`);
  ok(cargas.find((r) => r.ini === '2025-06-10').pct === '8,0%' && cargas.find((r) => r.ini === '2025-06-12').pct === '3,8%', 'percentuais das cargas: 8,0% e 3,8%');
  /* de onde vem a perda do forno: o confirmado separado do que só falta lançar */
  const orig = (dep.extras.find((e) => String(e.t).startsWith('De onde vem a perda do forno')) || { rows: [] }).rows;
  ok(orig.length === 2 && orig[0].perda === 5500 && /^Perda confirmada/.test(orig[0].origem) && orig[1].perda === 30000 && /Forno teste 3 · enforna 15\/06 · carga 1/.test(orig[1].origem) && /Sem desenforna lançada/.test(orig[1].sit) && orig.reduce((a, r) => a + r.perda, 0) === lin.perF, `perda do forno aberta: ${orig.map((r) => r.origem + ' = ' + r.perda).join(' | ')} (soma = ${lin.perF})`);
  ok(lin.pend === 30000, `o balanço mostra a parte sem desenforna lançada: ${lin.pend}`);
  const fornoT = (dep.extras.find((e) => e.t === 'Perda de cada forno') || { rows: [] }).rows;
  ok(fornoT.reduce((a, r) => a + r.enf, 0) === 120000 && fornoT.reduce((a, r) => a + r.perda, 0) === 35500 && fornoT.reduce((a, r) => a + r.pend, 0) === 30000, 'tabela de cada forno soma o mesmo do balanço (enfornado 120000, perda 35500, sem desenforna 30000)');
  ok(String((dep.extras[dep.extras.length - 1] || {}).nota || '').startsWith('Como ler este relatório'), 'a explicação de cada coluna vai no último bloco, que sai também no PDF');

  /* o limite é o das Configurações do setor */
  await page.evaluate(() => { CFG = { ...CFG, producao: { ...(CFG.producao || {}), perdaLimite: 10 } }; });
  const lim10 = await calc();
  const c10 = (lim10.extras.find((e) => e.t === 'Cargas, uma a uma') || { rows: [] }).rows.find((r) => r.ini === '2025-06-10') || {};
  ok(String(c10.sit).startsWith('Dentro do padrão'), `com limite de 10% a carga de 8% fica "${c10.sit}"`);

  /* a tela de Configurações do setor tem o campo e a tela do relatório abre sem erro */
  await page.evaluate(() => JBNAV.ir('#/pcfg')); await page.waitForTimeout(700);
  ok(await page.evaluate(() => !!document.querySelector('#cp_pl')), 'Configurações do setor tem o campo "Perda normal por carga (%)"');
  await page.evaluate(() => JBNAV.ir('#/prel')); await page.waitForTimeout(1200);
  const abriu = await page.evaluate(() => { const a = document.querySelector('[data-rel="rp_perda_forno"]'); if (a) a.click(); return !!a; }); await page.waitForTimeout(1200);
  const def = (sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
  await def('[data-r="rapido"]', 'pers'); await page.waitForTimeout(700);
  await def('[data-r="ini"]', '2025-06-01'); await page.waitForTimeout(500);
  await def('[data-r="fim"]', '2025-06-30'); await page.waitForTimeout(1000);
  const tela = await page.evaluate(() => { const t = document.querySelector('table.tbl'); return { cab: t ? [...t.tHead.rows[0].cells].map((c) => c.textContent.trim()) : [], linhas: t ? [...t.tBodies[0].rows].map((r) => r.textContent.replace(/\s+/g, ' ').trim()) : [], rodape: t && t.tFoot ? t.tFoot.textContent.replace(/\s+/g, ' ').trim() : '', sw: document.documentElement.scrollWidth, iw: innerWidth }; });
  ok(abriu && tela.cab[0] === 'Mês' && tela.cab.includes('Perda total do mês') && tela.linhas.length === 1 && /junho de 2025/.test(tela.linhas[0]), `relatório abre na tela: balanço de junho de 2025 com ${tela.cab.length} colunas e a linha Total (${tela.rodape.slice(0, 60)})`);
  ok(erros.length === 0, `sem erro de JavaScript${erros.length ? ' → ' + erros.slice(0, 3).join(' · ') : ''}`);
  ok((await bancoSemUso(page)) === banco0, 'só leitura: nada foi gravado no banco');
  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n✘ ${falhas} conferência(s) falharam` : '\n✔ tudo certo');
process.exit(falhas ? 1 : 0);
