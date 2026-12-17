#!/usr/bin/env node
// Teste de ponta a ponta da V269 (combustível do barro entra sozinho no custo da extração), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado. Dados FICTÍCIOS, só em memória.
// Uso: node scripts/construir.mjs && node scripts/testar-combustivel-extracao-v269.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const R = { criadoPor: 'u_DONO' };
const EM = '2026-12-01T00:00:00.000Z';
const H = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' });
const M = H.slice(0, 7), D = (n) => `${M}-${String(n).padStart(2, '0')}`;
const VB = 'Veículo da extração do barro';
const cons = (id, data, x) => ({ id, setor: 'combustivel', produtoId: 'p_s10', data, hora: '08:00', criadoEm: EM, unidade: 'L', origem: 'Estoque da fábrica', abastecidoEm: VB, ...R, ...x });
const dsl = (id, data, x) => ({ id, jbt: 'dsl', tipo: 'saida', origem: 'abastecimento', data, hora: '09:00', criadoEm: EM, combustivel: 'Diesel S10', localId: 'l_retro', ...R, ...x });
const ext = (id, data, x) => ({ id, jbt: 'ext', data, jazidaId: 'j1', criadoEm: EM, carradas: [{ lid: 'c' + id, qtd: 10, ton: 19, valor: 30, forma: 'Por carrada', motTipo: 'Terceirizado', motoristaId: 'm1' }], maquinas: [], outros: [], diarias: {}, mo: { modo: 'hora', hora: 0, diaria: 0 }, ...R, ...x });
const loc = (id, nome, st) => ['locais', id, { id, setor: 'combustivel', nome, tipo: 'Caminhão', setorTrabalho: st, controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  loc('l_retro', 'Retro teste', 'Barro'), loc('l_cac', 'Caçamba teste', 'Barro'), loc('l_pa', 'Pá teste', 'Carregamento'),
  ['consumos', M + '-s0', { chave: M + '-s0', items: {
    k1: cons('k1', D(1), { localId: 'l_cac', quantidade: 100, custoTotal: 800 }),
    k2: cons('k2', D(2), { avulsoBarro: true, operador: 'Fulano', quantidade: 50, custoUnit: 8 }),
    fab: cons('fab', D(1), { localId: 'l_pa', abastecidoEm: 'Máquina da fábrica', quantidade: 999, custoTotal: 9999 }),
    ter: cons('ter', D(1), { localId: 'l_cac', abastecidoEm: 'Veículo de terceiro', quantidade: 999, custoTotal: 9999 }) } }],
  ['barro', M + '-s0', { chave: M + '-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: D(1), mostrarExtracao: true, tonCarrada: 19, valorCarrada: 30, ...R, criadoEm: EM },
    j1: { id: 'j1', jbt: 'jazida', data: D(1), nome: 'Jazida teste', ativo: true, ...R, criadoEm: EM },
    m1: { id: 'm1', jbt: 'motorista', data: D(1), nome: 'Motorista teste', tipo: 'Terceirizado', formaPag: 'Por carrada', ativo: true, ...R, criadoEm: EM },
    x1: ext('x1', D(1)),
    d1: dsl('d1', D(1), { litros: 200, custo: 1600, precoL: 8 }),
    an: dsl('an', D(1), { litros: 777, custo: 7777, precoL: 8, anulada: true }) } }],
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

  const ler = () => page.evaluate((m) => { const k = BARRO_V57.custoPer(m + '-01', m + '-31'); return { comb: k.comb, frete: k.frete, total: k.total, litros: k.litros, n: k.solto.n, fora: k.solto.fora.length, semDia: k.semDia }; }, M);
  const tela = async (h) => page.evaluate(async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); return (document.querySelector('#svCorpo') || document.querySelector('main') || document.body).innerText.replace(/\u00a0/g, ' '); }, h);

  /* 1. 800 (caçamba) + 400 (avulso) + 1.600 (retro) = 2.800; fábrica, terceiro e anulada ficam fora */
  const a = await ler();
  ok(a.comb === 2800 && a.litros === 350 && a.n === 3 && a.frete === 300 && a.total === 3100, `combustível abastecido entra sozinho (${JSON.stringify(a)})`);
  ok(a.semDia === 400, 'sabe quanto é de dia sem carrada lançada');
  await page.evaluate(() => { SV = 'barro'; });
  const p = await tela('#/barroExtracao');
  ok(/Quanto pesou cada item/i.test(p) && /2\.800,00/.test(p) && /3\.100,00/.test(p), 'o quadro "Quanto pesou cada item" mostra o combustível e o total');
  await page.evaluate((m) => { BARRO_V57.UC.de = m + '-01'; BARRO_V57.UC.ate = m + '-28'; }, M);
  const cst = await tela('#/barroCusto');
  ok(/2\.800,00/.test(cst) && /Combustível abastecido/.test(cst), 'a tela Custo do barro mostra o mesmo, com os dias de abastecimento');
  const mq = await tela('#/barroMaq');
  ok(/Avulso \(sem caminhão\)/.test(mq) && /2\.800,00/.test(mq), 'Máquinas e hora-máquina soma o mesmo diesel');

  /* 2. abastecimento novo, lançado com o painel aberto, atualiza o quadro */
  await tela('#/barroExtracao');
  await page.evaluate((c) => { const x = { chave: c.data.slice(0, 7) + '-s1', items: { k9: c } }; __srv.estado.gravarDireto('consumos', x.chave, x); }, cons('k9', D(1), { localId: 'l_cac', hora: '11:00', quantidade: 10, custoTotal: 80 }));
  await page.waitForFunction(() => DATA.consumos.some((c) => c.id === 'k9'), null, { timeout: 45000 });
  await page.waitForTimeout(1500);
  const p2 = await page.evaluate(() => (document.querySelector('#svCorpo') || document.querySelector('main') || document.body).innerText);
  ok(/2\.880,00/.test(p2) && /3\.180,00/.test(p2), 'abastecimento novo atualiza a tabela sozinho, sem sair da tela');

  /* 3. a máquina entra na Extração do dia: o mesmo diesel não conta duas vezes */
  const dup = await page.evaluate((m) => { const e = DATA.barroExt.find((x) => x.id === 'x1'); const v = {}; const f = () => BARRO_V57.custoPer(m + '-01', m + '-31');
    e.maquinas = [{ localId: 'l_retro', litrosAuto: true, horas: 5 }]; v.auto = f().comb; v.nAuto = f().solto.n;
    e.maquinas = [{ localId: 'l_retro', litrosAuto: false, litros: 200, precoLitro: 8 }]; v.dig = f().comb; v.fora = f().solto.fora.length;
    e.maquinas = []; v.fim = f().comb; return v; }, M);
  ok(dup.auto === 2880 && dup.nAuto === 3, `máquina puxando os abastecimentos: continua 2.880 (${JSON.stringify(dup)})`);
  ok(dup.dig === 2880 && dup.fora === 1 && dup.fim === 2880, 'litros digitados para a mesma máquina e data: vale só o digitado, com aviso');

  /* 4. os relatórios batem com a tela */
  const rr = await page.evaluate((m) => { const U = BARRO_V57.UR; const o = { ...U }; const r = {};
    U.de = m + '-01'; U.ate = m + '-28'; U.jaz = '';
    for (const id of ['periodo', 'extmes', 'jazida', 'maquina', 'mensal']) { U.id = id; const R = BARRO_V57.dadosRel(); r[id] = [R.tot.total, Math.round(R.rows.reduce((a, x) => a + x.total, 0) * 100) / 100]; }
    Object.assign(U, o); return r; }, M);
  ok(['periodo', 'extmes', 'jazida', 'mensal'].every((k) => rr[k][0] === 3180 && rr[k][1] === 3180) && rr.maquina[0] === 2880 && rr.maquina[1] === 2880, `relatórios: linhas e total iguais aos da tela (${JSON.stringify(rr)})`);
  const rel = await page.evaluate((m) => BARRO_V57.custoPer(m + '-01', m + '-31', 'j1').comb, M);
  ok(rel === 0, 'com filtro de jazida o combustível (que não diz a jazida) não entra');
  for (const l of [390]) { await page.setViewportSize({ width: l, height: 844 }); await tela('#/barroExtracao'); const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(o <= 6, `celular ${l} px sem rolagem lateral nova (${o}px)`);
    const b = await page.$('.br-comp'); await b.scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.FOTO || '/tmp/v269-cel.png' }); }
  await page.setViewportSize({ width: 1280, height: 1500 }); await tela('#/barroExtracao'); await page.screenshot({ path: '/tmp/v269-pc.png' });

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nCombustível na extração (V269): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
