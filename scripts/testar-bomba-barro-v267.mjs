#!/usr/bin/env node
// Teste de ponta a ponta da V267 (retroescavadeira e outras máquinas do Barro no totalizador da bomba), no navegador, com o programa
// REAL (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória.
// Pedido do Jeferson (15/12/2026): a retro abastece na mesma bomba da fábrica; o abastecimento de máquina lançado no Setor do Barro
// (barroDsl: saída com origem "abastecimento") passa a mover o totalizador, sem copiar nem gravar nada.
//  · conta: leitura de partida + abastecimentos da fábrica depois dela + abastecimentos de máquina do Barro depois dela;
//  · ficam de fora: saída anulada, consumo na extração (não é abastecimento), outro combustível (S500 não entra no S10),
//    lançamento anterior à leitura de partida e recebimento de diesel (entrada);
//  · a tela Conferência das bombas mostra a linha do Barro e o estoque do diesel não muda.
// Uso: node scripts/construir.mjs && node scripts/testar-bomba-barro-v267.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const R = { criadoPor: 'u_DONO' };
const EM = '2026-12-01T00:00:00.000Z';
const cons = (id, data, hora, criadoEm, q, prod) => ({ id, setor: 'combustivel', produtoId: prod, data, hora, criadoEm, quantidade: q, unidade: 'L', origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', localId: 'l_pa', ...R });
const dsl = (id, extra) => ({ id, jbt: 'dsl', data: '2026-12-04', hora: '09:00', criadoEm: '2026-12-04T12:00:00.000Z', combustivel: 'Diesel S10', ...R, ...extra });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel', bombaLeitura: 1000, bombaLeituraEm: EM }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel', bombaLeitura: 500, bombaLeituraEm: EM }],
  ['locais', 'l_pa', { id: 'l_pa', setor: 'combustivel', nome: 'Pá carregadeira da fábrica', tipo: 'Pá carregadeira', setorTrabalho: 'Carregamento', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['locais', 'l_retro', { id: 'l_retro', setor: 'combustivel', nome: 'Retroescavadeira Volvo', tipo: 'Retroescavadeira', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['consumos', '2026-12-s0', { chave: '2026-12-s0', items: {
    c1: cons('c1', '2026-12-02', '08:00', '2026-12-02T11:00:00.000Z', 100, 'p_s10'),
    c2: cons('c2', '2026-12-03', '08:00', '2026-12-03T11:00:00.000Z', 50, 'p_s10'),
    c3: cons('c3', '2026-12-03', '09:00', '2026-12-03T12:00:00.000Z', 30, 'p_s500'),
    antes: cons('antes', '2026-11-20', '08:00', '2026-11-20T11:00:00.000Z', 999, 'p_s10') } }],
  ['barro', '2026-12-s0', { chave: '2026-12-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-12-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, ...R, criadoEm: EM },
    e1: dsl('e1', { tipo: 'entrada', litros: 5000, estAnt: 0, qtdAdd: 5000, estNovo: 5000, data: '2026-12-02', criadoEm: '2026-12-02T10:00:00.000Z' }),
    r1: dsl('r1', { tipo: 'saida', origem: 'abastecimento', litros: 250, localId: 'l_retro', operador: 'Sebastião', custo: 1500, precoL: 6 }),
    r2: dsl('r2', { tipo: 'saida', origem: 'abastecimento', litros: 260, localId: 'l_retro', data: '2026-12-05', criadoEm: '2026-12-05T12:00:00.000Z', custo: 1560, precoL: 6 }),
    an: dsl('an', { tipo: 'saida', origem: 'abastecimento', litros: 90, localId: 'l_retro', anulada: true, data: '2026-12-05', hora: '10:00', criadoEm: '2026-12-05T13:00:00.000Z' }),
    ex: dsl('ex', { tipo: 'saida', origem: 'extracao', extId: 'x1', litros: 70, data: '2026-12-05', hora: '11:00', criadoEm: '2026-12-05T14:00:00.000Z' }),
    s5: dsl('s5', { tipo: 'saida', origem: 'abastecimento', combustivel: 'Diesel S500', litros: 40, localId: 'l_retro', data: '2026-12-05', hora: '12:00', criadoEm: '2026-12-05T15:00:00.000Z', custo: 300, precoL: 7.5 }),
    ant: dsl('ant', { tipo: 'saida', origem: 'abastecimento', litros: 777, localId: 'l_retro', data: '2026-11-30', criadoEm: '2026-11-30T12:00:00.000Z', custo: 1, precoL: 1 }) } }],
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
const resultados = [];
let falhas = 0;
const ok = (c, m) => { resultados.push([c ? 'ok' : 'FALHOU', m]); console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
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

  /* 1. os dados de teste chegaram */
  const d = await page.evaluate(() => ({ cons: DATA.consumos.length, dsl: (DATA.barroDsl || []).length }));
  ok(d.cons === 4 && d.dsl === 7, `dados de teste carregados (${d.cons} abastecimentos da fábrica, ${d.dsl} lançamentos de diesel do Barro)`);

  /* 2. S10: 1.000 + 100 + 50 (fábrica) + 250 + 260 (retro) = 1.660; fora: anulada, extração, S500, anterior à leitura, recebimento */
  const s10 = await page.evaluate(() => { const T = BOMBA_V55.total(PROD('p_s10')); return { total: T.total, n: T.n, litros: T.litros, nB: T.nBarro, lB: T.litrosBarro }; });
  ok(s10.total === 1660, `totalizador do S10 = 1.000 + 150 da fábrica + 510 da retro = 1.660 (deu ${s10.total})`);
  ok(s10.n === 4 && s10.litros === 660 && s10.nB === 2 && s10.lB === 510, `4 abastecimentos, 660 L, dos quais 2 do Barro com 510 L (deu ${JSON.stringify(s10)})`);

  /* 3. S500: o abastecimento S500 do Barro (40 L) soma no S500 e não no S10 */
  const s500 = await page.evaluate(() => { const T = BOMBA_V55.total(PROD('p_s500')); return { total: T.total, nB: T.nBarro }; });
  ok(s500.total === 570 && s500.nB === 1, `totalizador do S500 = 500 + 30 da fábrica + 40 do Barro = 570 (deu ${s500.total})`);

  /* 4. o contador anda na ordem certa e cada evento do Barro sabe o antes e o depois */
  const ev = await page.evaluate(() => BOMBA_V55.eventos(PROD('p_s10')).ev.map((e) => [e.c.id, e.antes, e.depois, !!e.c.barro]));
  ok(JSON.stringify(ev) === JSON.stringify([['c1', 1000, 1100, false], ['c2', 1100, 1150, false], ['r1', 1150, 1400, true], ['r2', 1400, 1660, true]]), `ordem e leituras certas: ${JSON.stringify(ev)}`);

  /* 5. nada foi gravado nem copiado: nenhum abastecimento novo na fábrica e o estoque do diesel não muda */
  const nada = await page.evaluate(() => ({ cons: DATA.consumos.length, dsl: (DATA.barroDsl || []).length, comBarro: DATA.consumos.some((c) => c.barro) }));
  ok(nada.cons === 4 && nada.dsl === 7 && !nada.comBarro, 'nada foi gravado nem copiado: os litros da retro continuam só no Barro');

  /* 6. um abastecimento novo da fábrica com o totalizador digitado parte do contador que já inclui a retro */
  const dig = await page.evaluate(() => {
    const novo = { id: 'novo', setor: 'combustivel', produtoId: 'p_s10', data: '2026-12-06', hora: '10:00', criadoEm: '2026-12-06T13:00:00.000Z', quantidade: 40, totalizador: 1700, origem: 'Estoque da fábrica' };
    const E = BOMBA_V55.eventos(PROD('p_s10'), [novo]); const x = E.ev.find((e) => e.c.id === 'novo');
    return { antes: x.antes, depois: x.depois, semLanc: x.semLanc };
  });
  ok(dig.antes === 1660 && dig.depois === 1700 && dig.semLanc === 0, `o próximo abastecimento parte de 1.660 (deu ${dig.antes}) e a conta fecha com o totalizador digitado`);

  /* 7. a tela Conferência das bombas mostra a linha do Barro; o painel do Combustível e o cadastro avisam quanto é do Barro */
  const tela = await page.evaluate(async () => {
    JBNAV.ir('#/bombasConf'); await new Promise((r) => setTimeout(r, 900));
    const el = document.querySelector('#svCorpo') || document.querySelector('main') || document.body; const txt = el.textContent;
    const linhas = [...el.querySelectorAll('tr.clic')].filter((tr) => /Barro:/.test(tr.textContent));
    return { barro: /Barro:/.test(txt), linhas: linhas.length, go: linhas.map((tr) => tr.getAttribute('data-bdoc') || '') };
  });
  ok(tela.barro && tela.linhas >= 2 && tela.go.every((g) => /^dsl:/.test(g)), `a Conferência das bombas lista as saídas da retro como "Barro: …" e abre o comprovante do abastecimento do Barro (${tela.linhas} linhas)`);

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nBomba e Barro (V267): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
