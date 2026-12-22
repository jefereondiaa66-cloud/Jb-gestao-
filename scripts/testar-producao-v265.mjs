#!/usr/bin/env node
// Teste da V265 · Setor de Produção reestruturado (15/12/2026), no programa REAL (saida/claude.html) num Chromium,
// com o banco central simulado e dados SIMULADOS (semente fixa) mais lançamentos inventados só do teste. Nada sai para a internet.
// Confere, no computador e no celular:
//   - abas na ordem do fluxo (Painel geral, Lançar, Maromba, Controle por grade, Secador, Queima, Tijolo pronto, Máquinas,
//     Movimentações, Consultas, Relatórios, Configurações) e as rotas antigas abrindo;
//   - Queima: painel com os números das cargas, situação dos fornos, toque no número abre os lançamentos;
//     fichas (cargas e operações, filtro por responsável) e a ficha da fornada com enforna, desenforna e quantidades;
//   - Secador: painel, conferência com a maromba, "Lançar entrada" preenchido pela maromba, gravado com a origem, sem repetir;
//   - validações novas: responsável obrigatório no lançamento novo, desenforna sem carga aberta, saída maior que o saldo;
//   - Cancelar com motivo: sai das contas, fica gravado e aparece em Movimentações › Cancelados;
//   - Movimentações: filtros de forno e responsável; Painel geral com o fluxo e a conferência entre etapas;
//   - relatórios novos montam; telas cabem no celular; sem erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-producao-v265.mjs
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
const hojeIso = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // hora de Brasília
const mes = hojeIso.slice(0, 7);
const d = (n) => `${mes}-${String(n).padStart(2, '0')}`;
const DOCS = gerarDadosSinteticos(1, 7);
DOCS.push(['locais', 'fz-1', { id: 'fz-1', nome: 'Forno Z1', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: DONO }]);
DOCS.push(['locais', 'fz-2', { id: 'fz-2', nome: 'Forno Z2', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: DONO }]);
DOCS.push(['locais', 'fz-3', { id: 'fz-3', nome: 'Forno Z3', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: DONO }]);
{
  const R = (x) => ({ criadoEm: x + 'T12:00:00.000Z', criadoPor: DONO });
  const enf = (id, f, x, n, q) => ({ id, tipo: 'fornada', data: x, hora: '08:00', numero: n, fornoId: f, quantidade: q, situacao: 'Em queima', confirmacao: 'Confirmada', responsavel: 'Equipe A', ...R(x) });
  const des = (id, f, fid, x, p1, p2, fim) => ({ id, tipo: 'desenforna', data: x, hora: '09:00', fornoId: f, fornadaId: fid, total: p1 + p2 + 500, primeira: p1, segunda: p2, quebrados: 300, trincados: 200, outras: 0, situacao: 'Confirmado', responsavel: 'Equipe B', fimDes: fim, ...R(x) });
  const mar = (id, x, g) => ({ id, tipo: 'maromba', data: x, turno: '1º turno', horaInicio: '07:00', horaFim: '11:00', operador: 'Operador Teste', situacao: 'Confirmado', grades: g, porGrade: 300, incompleta: 0, perdas: 0, ...R(x) });
  const it = [enf('tz-e1', 'fz-1', d(1), 1, 30000), enf('tz-e2', 'fz-1', d(2), 2, 27000),
    des('tz-d1', 'fz-1', 'tz-e1', d(5), 30000, 1500, 'nao'), des('tz-d2', 'fz-1', 'tz-e1', d(6), 22000, 0, 'sim'),
    enf('tz-e3', 'fz-2', d(3), 1, 58000), des('tz-d3', 'fz-2', 'tz-e3', d(7), 20000, 0, 'nao'),
    mar('tm-1', d(2), 100), mar('tm-2', d(3), 90)];
  DOCS.push(['prodFab', mes + '-s0', { chave: mes + '-s0', items: Object.fromEntries(it.map((x) => [x.id, x])) }]);
}

const iniciar = ({ codigo, docs, dono }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: [dono] }); docs.forEach(([c, i, x]) => srv.estado.gravarDireto(c, i, x)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: dono, name: 'Dono Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => dono, isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries((ids || []).map((i) => [i, { name: 'Usuário ' + i }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const esperar = (page, ms) => page.waitForTimeout(ms || 500);
const ir = async (page, h) => { await page.evaluate((x) => JBNAV.ir(x), h); await esperar(page, 700); };
const txt = (page, sel) => page.evaluate((s) => ((document.querySelector(s) || {}).innerText || '').replace(/[  ]/g, ' '), sel);
const cabe = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 2);
const registroNoBanco = (page, id) => page.evaluate((id) => { for (const [k, v] of window.__srv.estado.docs.entries()) { if (!/^prodFab\//.test(k)) continue; const x = v.dados && v.dados.items && v.dados.items[id]; if (x) return x; } return null; }, id);

try {
  for (const [nome, vp] of [['computador', { width: 1366, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    console.log(`  · ${nome}`);
    const ctx = await browser.newContext({ locale: 'pt-BR', viewport: vp, timezoneId: 'America/Fortaleza' });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
    await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, dono: DONO });
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 90000 });
    await esperar(page, 600);

    /* 1. abas na ordem do fluxo, rotas antigas abrindo */
    await ir(page, '#/setor-producao');
    const abas = await page.evaluate(() => [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => a.textContent.trim()));
    const ordem = ['Painel geral', 'Relatório diário', 'Lançar', 'Maromba', 'Secador', 'Enforna', 'Queima', 'Desenforna', 'Tijolos prontos', 'Embarcado', 'Controle por grade', 'Máquinas', 'Movimentações', 'Consultas', 'Relatórios', 'Configurações'];
    ok(abas.join('|') === ordem.join('|'), 'abas na ordem do fluxo: ' + abas.join(' | '));
    for (const r of ['#/pfornadas', '#/pdesenf', '#/psecagem', '#/psecmov', '#/pmaromba', '#/plenha']) {
      await ir(page, r);
      const s = await page.evaluate(() => ({ sub: [...document.querySelectorAll('.pm-sub a')].map((a) => a.textContent.trim()), corpo: !!document.querySelector('#svCorpo .sec-cab, #svCorpo table, #svCorpo .vazio') }));
      ok(s.corpo && (s.sub.includes('Painel') || /^#\/(pfornadas|pdesenf)$/.test(r)), `rota antiga ${r} abre, com o Painel da etapa nas subtelas (${s.sub.join(', ')})`);
    }

    /* 2. Queima · painel */
    await ir(page, '#/pqueima');
    await page.click('[data-v265per] [data-r="mes"]'); await esperar(page, 400);
    const Q = await page.evaluate(() => { const U = { de: hoje().slice(0, 8) + '01', ate: hoje(), forno: '' }; const X = PROD_V265.queimaPer(U); return { enf: X.tEnf, ret: X.ret, ok: X.ok.length, bons: X.bonsOk, entrou: X.entrouOk }; });
    const q1 = await txt(page, '#svCorpo');
    ok(Q.enf >= 115000 && q1.includes(Q.enf.toLocaleString('pt-BR')) && q1.includes(Q.ret.toLocaleString('pt-BR')), `painel da Queima: enfornado ${Q.enf} e desenfornado ${Q.ret} na tela`);
    ok(/Forno Z1/.test(q1) && /Forno Z2/.test(q1) && /37\.500/.test(q1), 'situação dos fornos: Forno Z2 com 37.500 ainda no forno');
    ok(Q.ok >= 1 && /93,9%/.test(q1), `aproveitamento real das cargas encerradas na tela (Z1: 53.500 bons de 57.000 = 93,9%)`);
    await page.click('[data-ch="q_enf"]'); await esperar(page, 300);
    const jan = await page.evaluate(() => { const v = document.querySelector('.v265-veu'); return v ? { t: v.innerText, n: v.querySelectorAll('tr[data-go]').length } : null; });
    ok(!!jan && jan.n >= 3 && /Equipe A/.test(jan.t), `tocar no enfornado abre os lançamentos que formam o número (${jan && jan.n} linhas)`);
    await page.keyboard.press('Escape'); await esperar(page, 200);
    ok(await cabe(page), 'painel da Queima cabe na largura da tela');
    await page.evaluate(() => { const tr = [...document.querySelectorAll('#svCorpo tr[data-go^="#/pqfichas/f-"]')].find((t) => /Forno Z1/.test(t.textContent)); if (tr) tr.querySelector('td').click(); });
    await esperar(page, 700);
    const pf = await page.evaluate(() => ({ h: location.hash, linhas: [...document.querySelectorAll('#svCorpo tr[data-go^="#/pqficha/"]')].map((t) => t.textContent) }));
    ok(pf.h === '#/pqfichas/f-fz-1' && pf.linhas.length >= 1 && pf.linhas.every((t) => /Forno Z1/.test(t)), `tocar no forno abre as fichas só daquele forno (${pf.h}, ${pf.linhas.length})`);
    await page.evaluate(() => { PROD_V265.UIPER.fichas.forno = ''; });

    /* 3. fichas e consultas, ficha da fornada */
    await ir(page, '#/pqfichas');
    ok(/Forno Z1 · nº 1/.test(await txt(page, '#svCorpo')), 'lista de fornadas mostra a carga do Forno Z1');
    await page.evaluate(() => { const tr = [...document.querySelectorAll('#svCorpo tr[data-go]')].find((t) => /Forno Z1 · nº 1/.test(t.textContent)); if (tr) tr.querySelector('td').click(); });
    await esperar(page, 700);
    const fi = await txt(page, '#svCorpo');
    const fiDom = await page.evaluate(() => (document.querySelector('#svCorpo') || {}).textContent || '');   /* no celular a lista compacta guarda colunas no detalhe do cartão */
    ok(/#\/pqficha\/tz-e1/.test(await page.evaluate(() => location.hash)) && /57\.000/.test(fi) && /54\.500/.test(fi) && /53\.500/.test(fi) && /3\.500/.test(fi), 'ficha da fornada: entrou 57.000, saiu 54.500, bom 53.500, perda 3.500');
    ok(/Equipe A/i.test(fiDom) && /Equipe B/i.test(fiDom) && /Enfornas desta fornada/i.test(fi) && /Desenfornas desta fornada/i.test(fi), 'ficha com as enfornas, as desenfornas e os responsáveis');
    await ir(page, '#/pqfichas');
    await page.click('[data-modo="ops"]'); await esperar(page, 300);
    await page.selectOption('[data-v265per] select[data-f="resp"]', 'Equipe B'); await esperar(page, 500);
    const ops = await page.evaluate(() => [...document.querySelectorAll('#svCorpo tr[data-go]')].map((t) => t.textContent));
    ok(ops.length >= 3 && ops.every((t) => /Equipe B/.test(t)), `consulta de operações por responsável (${ops.length} desenfornas da Equipe B)`);
    await page.evaluate(() => { PROD_V265.UIPER.fichas.resp = ''; PROD_V265.UIPER.fichas.modo = 'cargas'; });

    /* 4. validações novas */
    const val = await page.evaluate(() => {
      const enf = MODS.pfornadas.validar({ id: 'x-novo', fornoId: 'fz-3', numero: 1, data: hoje(), quantidade: 1000, situacao: 'Em enforna', confirmacao: 'Confirmada' });
      const des = MODS.pdesenf.validar({ id: 'x-novo2', fornoId: 'fz-3', data: hoje(), total: 1000, situacao: 'Confirmado', responsavel: 'Fulano' });
      const mar = MODS.pmaromba.validar({ id: 'x-novo3', data: hoje(), turno: '1º turno', situacao: 'Confirmado', grades: 10, porGrade: 300 });
      const antigo = MODS.pfornadas.validar({ ...DATA.pfornadas.find((f) => f.id === 'tz-e1'), responsavel: '' });
      return { enf: enf.responsavel || '', des: des.fornoId || '', mar: mar.operador || '', antigo: antigo.responsavel || '' };
    });
    ok(/responsável/i.test(val.enf) && /operador/i.test(val.mar), 'responsável e operador obrigatórios nos lançamentos novos');
    ok(/não tem carga aberta/.test(val.des), 'desenforna de forno sem carga aberta é recusada (sem origem)');
    ok(!val.antigo, 'lançamento antigo sem responsável continua podendo ser salvo');

    /* 5. Secador: conferência com a maromba e entrada a partir dela */
    await ir(page, '#/psecpainel');
    await page.click('[data-v265per] [data-r="mes"]'); await esperar(page, 400);
    const temBt = await page.evaluate((x) => !!document.querySelector(`[data-lent="${x}"]`), d(2));
    ok(temBt, 'dia com maromba e sem entrada no secador tem "Lançar entrada"');
    if (nome === 'computador') {
      await page.click(`[data-lent="${d(2)}"]`); await page.waitForSelector('#camada [data-acao="salvar"]', { timeout: 8000 });
      const pre = await page.evaluate(() => ({ h: location.hash, g: (document.querySelector('#camada [data-k="grades"]') || {}).value, pg: (document.querySelector('#camada [data-k="porGrade"]') || {}).value }));
      ok(pre.h === '#/psecmov/novo' && +pre.g === 100 && +pre.pg === 300, `entrada aberta já preenchida pela maromba (${JSON.stringify(pre)})`);
      await page.fill('#camada #c_responsavel', 'Equipe S');
      await page.click('#camada [data-acao="salvar"]'); await esperar(page, 1500);
      const salvo = await page.evaluate(() => { const r = DATA.psecmov.find((m) => m.mov === 'Entrada no secador' && Array.isArray(m.origemMaromba) && m.origemMaromba.includes('tm-1')); return r ? { id: r.id, q: r.quantidade, resp: r.responsavel } : null; });
      ok(!!salvo && salvo.q === 30000 && salvo.resp === 'Equipe S', `entrada gravada com a origem na maromba e 30.000 tijolos (${JSON.stringify(salvo)})`);
      const banco = salvo ? await registroNoBanco(page, salvo.id) : null;
      ok(!!banco && Array.isArray(banco.origemMaromba) && banco.origemMaromba[0] === 'tm-1', 'a origem foi gravada no banco central');
      const dup = await page.evaluate(() => MODS.psecmov.validar({ id: 'x-dup', mov: 'Entrada no secador', data: hoje(), grades: 100, porGrade: 300, responsavel: 'X', origemMaromba: ['tm-1'] }).mov || '');
      ok(/já entrou no secador/.test(dup), 'a mesma maromba não entra duas vezes no secador');
      await ir(page, '#/psecpainel');
      ok(!(await page.evaluate((x) => !!document.querySelector(`[data-lent="${x}"]`), d(2))), 'depois de lançada, o dia some da lista de entradas faltando');
      /* saída do secador: grava de que entrada veio */
      const sai = await page.evaluate(async () => { const st = { ...MODS.psecmov.padrao(), id: novoId(), mov: 'Saída do secador', data: hoje(), grades: 10, porGrade: 300, responsavel: 'Equipe S' };
        const e = MODS.psecmov.validar(st); const r = await gravarRegistro('psecmov', st, null, true); return { e: Object.keys(e).filter((k) => k !== '_aviso'), orig: r.origemLotes, id: r.id }; });
      ok(sai.e.length === 0 && Array.isArray(sai.orig) && sai.orig.length >= 1, `saída nova grava a origem (entradas de onde veio): ${JSON.stringify(sai.orig)}`);

      /* 6. cancelar com motivo */
      /* lançamento feito pelo próprio programa (no bloco do banco onde ele mora) e depois cancelado */
      const idC = await page.evaluate(async () => { const st = { ...MODS.pmaromba.padrao(), id: novoId(), data: hoje(), turno: '2º turno', operador: 'Operador Teste', grades: 5, porGrade: 300, situacao: 'Confirmado' };
        await gravarRegistro('pmaromba', st, null, true); return st.id; });
      await page.waitForFunction((id) => DATA.pmaromba.some((r) => r.id === id), idC, { timeout: 8000 });
      await ir(page, '#/pmaromba/' + idC); await esperar(page, 600);
      const temCanc = await page.evaluate(() => [...document.querySelectorAll('.cpv-veu .cpv-ferr button')].some((b) => /Cancelar com motivo/.test(b.textContent)));
      ok(temCanc, 'comprovante do lançamento tem "Cancelar com motivo"');
      ok(/Histórico de alterações|Registro no sistema/i.test(await txt(page, '.cpv-veu')), 'comprovante mostra o registro e o histórico');
      await page.evaluate(() => [...document.querySelectorAll('.cpv-veu .cpv-ferr button')].find((b) => /Cancelar com motivo/.test(b.textContent)).click());
      await page.waitForSelector('#ptTxt', { timeout: 5000 });
      await page.fill('#ptTxt', 'Lançado em duplicidade no teste');
      await page.click('.veu [data-r="1"]');
      await page.waitForFunction((id) => !(DATA.pmaromba || []).some((r) => r.id === id), idC, { timeout: 8000 }).catch(() => {}); await esperar(page, 500);
      const cc = await page.evaluate((id) => ({ some: !DATA.pmaromba.some((r) => r.id === id), gravado: (DATA.prodFab.find((r) => r.id === id) || {}).cancelado === true, n: DATA.prodFab.filter((r) => r.id === id).length }), idC);
      const bc = await registroNoBanco(page, idC);
      ok(cc.some && cc.gravado && cc.n === 1 && bc && bc.cancelado === true && /duplicidade/.test(bc.motivoCancelamento), 'cancelado: sai das contas e continua gravado com o motivo');
      await ir(page, '#/movProducao');
      await page.click('[data-mvgr="can"]'); await esperar(page, 400);
      const mc = await txt(page, '[data-mvres]');
      ok(/\(cancelado\)/i.test(mc) && /Produção da maromba/i.test(mc), 'Movimentações › Cancelados mostra o lançamento cancelado');
      await page.click('[data-mvgr=""]'); await esperar(page, 300);
      ok(!/\(cancelado\)/.test(await txt(page, '[data-mvres]')), 'em "Tudo" o cancelado não aparece nem soma');
      const nc = await page.evaluate(() => PROD_V265.porQueNaoCancela('pfornadas', DATA.pfornadas.find((f) => f.id === 'tz-e1')));
      ok(/desenforna/.test(nc), 'enforna com desenforna lançada não se cancela (protege a carga)');
    }

    /* 7. Movimentações: filtros novos */
    await ir(page, '#/movProducao');
    const fs = await page.evaluate(() => [...document.querySelectorAll('[data-mvf]')].map((s) => s.dataset.mvf));
    ok(fs.includes('forno') && fs.includes('resp'), `filtros de forno e responsável (${fs.join(', ')})`);
    await page.selectOption('[data-mvf="forno"]', 'Forno Z1'); await esperar(page, 400);
    const lz = await page.evaluate(() => [...document.querySelectorAll('[data-mvres] tr.mv-ln')].map((t) => t.textContent));
    ok(lz.length >= 4 && lz.every((t) => /Forno Z1/.test(t)), `filtro por forno: só o Forno Z1 (${lz.length} linhas)`);

    /* 8. Painel geral: fluxo e conferência */
    await ir(page, '#/setor-producao');
    const fl = await page.evaluate(() => { const f = document.querySelector('.v265-fluxo'); return f ? { et: f.querySelectorAll('.v265-et').length, cf: f.querySelectorAll('.v265-cl').length, t: f.innerText } : null; });
    ok(!!fl && fl.et === 5 && fl.cf === 4, 'Painel geral: as 5 etapas do fluxo e a conferência entre elas');
    await page.click('.v265-fluxo [data-ch="conf_sec_enf"]'); await esperar(page, 300);
    ok(await page.evaluate(() => /Saída do secador × enforna/.test((document.querySelector('.v265-veu') || {}).textContent || '')), 'tocar na conferência abre o dia a dia');
    await page.keyboard.press('Escape'); await esperar(page, 200);
    ok(await cabe(page), 'Painel geral cabe na largura da tela');

    /* 9. Maromba e Secador: painéis */
    await ir(page, '#/pmarpainel');
    ok(/Por operador/i.test(await txt(page, '#svCorpo')) && /Operador Teste/.test(await txt(page, '#svCorpo')), 'painel da Maromba com produção por operador');
    ok(await cabe(page), 'painel da Maromba cabe na tela');
    await ir(page, '#/psecpainel');
    ok(/Conferência com a maromba/i.test(await txt(page, '#svCorpo')) && await cabe(page), 'painel do Secador abre e cabe na tela');

    /* 11. V266: ambientes próprios da Enforna, da Desenforna e do Secador */
    await ir(page, '#/pfornadas');
    const ae = await page.evaluate(() => ({ amb: !!document.querySelector('#svCorpo .v266-amb'), fornos: document.querySelectorAll('#svCorpo .v266-forno').length, lista: document.querySelectorAll('#svCorpo tr[data-id]').length,
      bt: !!document.querySelector('[data-nenf="fz-3"]') }));
    ok(ae.amb && ae.fornos >= 3 && ae.lista >= 3 && ae.bt, `Enforna com ambiente próprio: painel, ${ae.fornos} fornos em cartões e a lista de sempre embaixo (${ae.lista} linhas)`);
    await page.click('[data-nenf="fz-3"]'); await page.waitForSelector('#camada [data-acao="salvar"]', { timeout: 8000 });
    ok(await page.evaluate(() => (document.querySelector('#camada [data-k="fornoId"]') || {}).value === 'fz-3' && !!document.querySelector('#camada [data-campo="funcionarios"]') && /6 furos/.test(document.querySelector('#camada').textContent)), '"Enfornar" abre a enforna já no forno, com produto e funcionários envolvidos');
    await page.evaluate(() => JBNAV.voltar()); await esperar(page, 600);
    await ir(page, '#/pdesenf');
    const ad = await page.evaluate(() => ({ amb: !!document.querySelector('#svCorpo .v266-amb'), bt: document.querySelector('[data-ndes="fz-2"]'), fid: (document.querySelector('[data-ndes="fz-2"]') || {}).dataset }));
    ok(ad.amb && ad.bt && ad.fid && ad.fid.fid === 'tz-e3', 'Desenforna com ambiente próprio: o Forno Z2 aparece para desenfornar, com a fornada certa');
    await ir(page, '#/psecent');
    ok(/Entrada no secador/.test(await txt(page, '#svCorpo h1')) && await cabe(page), 'Secador › Entrada: tela própria');
    await ir(page, '#/psecsai');
    ok(await page.evaluate(() => /Saída do secador/.test((document.querySelector('#svCorpo h1') || {}).textContent || '') && (!!document.querySelector('#svCorpo td[data-l="Entrada de origem"]') || /Nenhuma saída/.test(document.querySelector('#svCorpo').textContent))), 'Secador › Saída: tela própria, cada saída com a entrada de origem');
    const subs = await page.evaluate(() => [...document.querySelectorAll('.pm-sub a')].map((a) => a.textContent.trim()));
    ok(subs.join('|') === 'Painel|Entrada|Saída|Entradas, saídas e perdas|Saldo e lotes', 'subtelas do Secador: ' + subs.join(', '));
    await ir(page, '#/movProducao');
    ok(await page.evaluate(() => !!document.querySelector('[data-mvgr="sen"]') && !!document.querySelector('[data-mvgr="ssa"]') && !!document.querySelector('[data-mvf="fornada"]')), 'Movimentações: Entrada e Saída do secador separadas e filtro por fornada');
    await ir(page, '#/setor-producao');
    ok(await page.evaluate(() => !!document.querySelector('.v265-fluxo .v266-cmp')), 'Painel geral: comparativos diário e mensal e desempenho das máquinas');
    await ir(page, '#/pmarpainel');
    ok(/Comparativo com o período anterior/i.test(await txt(page, '#svCorpo')), 'Maromba: comparativo com o período anterior');
    await ir(page, '#/ppronto');
    ok(/Produção por período/i.test(await txt(page, '#svCorpo')) && /6 furos/i.test(await txt(page, '#svCorpo')), 'Tijolo pronto: produção por período e por produto');

    /* 10. relatórios novos */
    const rel = await page.evaluate(() => ['rp_q_forno', 'rp_q_fichas', 'rp_q_comp', 'rp_sec_dia', 'rp_sec_perm', 'rp_fluxo', 'rp_resp'].map((id) => { const r = PRODUCAO_SETOR.RELS_P.find((x) => x.id === id); if (!r) return id + ': falta';
      try { const o = r.b({ ini: hoje().slice(0, 8) + '01', fim: hoje(), mes: hoje().slice(0, 7), rapido: 'mes' }); return Array.isArray(o.rows) && o.cols.length ? '' : id + ': vazio'; } catch (e) { return id + ': ' + e.message; } }).filter(Boolean));
    ok(rel.length === 0, 'os 7 relatórios novos montam' + (rel.length ? ' (' + rel.join('; ') + ')' : ''));
    await ir(page, '#/prel');
    ok(/Queima: produção e aproveitamento por forno/.test(await txt(page, '#svCorpo')), 'relatórios novos na tela Relatórios');

    ok(erros.length === 0, 'sem erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} catch (e) { console.error(e); falhas++; }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nSetor de Produção reestruturado (V265): tudo certo.');
process.exit(falhas ? 1 : 0);
