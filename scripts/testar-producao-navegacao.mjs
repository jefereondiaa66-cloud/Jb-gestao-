#!/usr/bin/env node
// Teste da V201 · Produção: resumo do lançamento, caminho e Consultas, no programa REAL (saida/claude.html) num Chromium,
// com o banco central simulado e dados SIMULADOS (semente fixa) mais duas cargas inventadas em dois fornos só do teste.
// Nada sai para a internet. Confere, no computador e no celular:
//   - tocar num lançamento abre o comprovante (V214, o mesmo de todos os setores) por cima da lista (a rota não muda) com os dados do lançamento;
//   - o menu de três pontos continua abrindo o menu de sempre, sem abrir o resumo;
//   - a carga do forno: entrou, saiu, bons, perda e ciclo batem com as cargas da tela Fornos; voltar dentro do painel;
//   - Editar abre o formulário de sempre (#/pdesenf/<id>) com os campos preenchidos;
//   - Excluir leva à mesma exclusão do formulário, com a pergunta de confirmação (o teste desiste: nada é apagado);
//   - Movimentações: tocar numa linha abre o mesmo resumo;
//   - caminho no alto (Setores › Setor de Produção › Fornos › Desenforna);
//   - Consultas: Produção, Fornos, Etapas, Pessoas e Maromba abrem; os números dos fornos batem com as cargas;
//   - fundo atrás do formulário do lançamento sem desfoque;
//   - nada gravado no banco; sem erro de JavaScript.
//   - V202 (só no banco simulado): máquina, boquilha e manutenção gravadas na coleção da Produção, por máquina e por boquilha,
//     preventiva vencida, resumo com máquina e boquilha, linha do tempo da carga, Consultas por máquina e os relatórios novos.
// Uso: node scripts/construir.mjs && node scripts/testar-producao-navegacao.mjs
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
/* dois fornos do teste e duas cargas inventadas em dezembro de 2026 (os dados simulados vão até novembro) */
DOCS.push(['locais', 'fz-1', { id: 'fz-1', nome: 'Forno Z1', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: DONO }]);
DOCS.push(['locais', 'fz-2', { id: 'fz-2', nome: 'Forno Z2', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, criadoEm: '2025-01-01T12:00:00.000Z', criadoPor: DONO }]);
{
  const R = (d) => ({ criadoEm: d + 'T12:00:00.000Z', criadoPor: DONO });
  const enf = (id, f, d, n, q) => ({ id, tipo: 'fornada', data: d, hora: '08:00', numero: n, fornoId: f, quantidade: q, situacao: 'Em queima', confirmacao: 'Confirmada', responsavel: 'Equipe A', obs: 'carga do teste', ...R(d) });
  const des = (id, f, fid, d, p1, p2, fim) => ({ id, tipo: 'desenforna', data: d, hora: '09:00', fornoId: f, fornadaId: fid, total: p1 + p2 + 500, primeira: p1, segunda: p2, quebrados: 300, trincados: 200, outras: 0, situacao: 'Confirmado', responsavel: 'Equipe B', fimDes: fim, ...R(d) });
  const it = [enf('tz-e1', 'fz-1', '2026-12-01', 1, 30000), enf('tz-e2', 'fz-1', '2026-12-02', 2, 27000),
    des('tz-d1', 'fz-1', 'tz-e1', '2026-12-05', 30000, 1500, 'nao'), des('tz-d2', 'fz-1', 'tz-e1', '2026-12-06', 22000, 0, 'sim'),
    enf('tz-e3', 'fz-2', '2026-12-03', 1, 58000), des('tz-d3', 'fz-2', 'tz-e3', '2026-12-07', 20000, 0, 'nao')];
  DOCS.push(['prodFab', '2026-12-s0', { chave: '2026-12-s0', items: Object.fromEntries(it.map((x) => [x.id, x])) }]);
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
const bancoSemUso = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].filter(([k]) => !/^(log|uso|diagnostico|ws|data\/users)\//.test(k)).map(([k, v]) => [k, v.versao])));
const esperar = (page, ms) => page.waitForTimeout(ms || 500);
const ir = async (page, h) => { await page.evaluate((x) => JBNAV.ir(x), h); await esperar(page, 700); };
const tocarLinha = (page, id) => page.evaluate((id) => { const tr = [...document.querySelectorAll('#conteudo tr[data-id]')].find((t) => t.dataset.id === id); if (!tr) return false; (tr.querySelector('td') || tr).click(); return true; }, id);

try {
  for (const [nome, vp] of [['computador', { width: 1366, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    console.log(`  · ${nome}`);
    const ctx = await browser.newContext({ locale: 'pt-BR', viewport: vp });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
    await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, dono: DONO });
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 90000 });
    await esperar(page, 600);
    const banco0 = await bancoSemUso(page);

    /* resumo do lançamento */
    await ir(page, '#/pdesenf');
    ok(await tocarLinha(page, 'tz-d1'), 'a desenforna do teste está na lista');
    await esperar(page, 400);
    const r1 = await page.evaluate(() => { const v = document.querySelector('.cpv-veu'); return { h: location.hash, txt: v ? v.innerText.replace(/[\u00a0\u202f]/g, ' ') : '', gav: !!document.querySelector('#camada .veu'),
      ed: !!document.querySelector('[data-cpv-ed]'), ver: !!document.querySelector('[data-cpv-ver]'), doc: !!document.querySelector('[data-cpv-doc]'), carga: !!document.querySelector('[data-cpv-x0]') }; });
    ok(/Forno Z1/.test(r1.txt) && r1.h === '#/pdesenf' && !r1.gav, `tocar no lançamento abre o comprovante por cima da lista, sem abrir o formulário (${r1.h})`);
    ok(/32\.000/.test(r1.txt) && /Equipe B/.test(r1.txt) && /Carga do forno/.test(r1.txt) && r1.ed && r1.ver && r1.doc && r1.carga, 'comprovante: quantidade, responsável, carga do forno, Ver lançamento, Editar, Cupom / A4 e Ver a carga completa');
    const rect = await page.evaluate(() => { const b = document.querySelector('.cpv').getBoundingClientRect(); return { w: Math.round(b.width), bottom: Math.round(b.bottom), vw: innerWidth, vh: innerHeight, centro: Math.abs((b.left + b.right) / 2 - innerWidth / 2) < 2 }; });
    if (nome === 'celular') ok(rect.bottom === rect.vh && rect.w === rect.vw, 'no celular o comprovante sobe de baixo, na largura da tela');
    else ok(rect.centro && rect.w <= 600, 'no computador o comprovante abre no centro da tela');

    /* carga do forno, com voltar dentro do painel */
    await page.click('[data-cpv-x0]'); await esperar(page, 300);
    const c1 = await page.evaluate(() => (document.querySelector('.pmr') || {}).textContent || '');
    ok(/Forno Z1 · carga nº 1/.test(c1) && /57\.000 tijolos/.test(c1) && /54\.500 tijolos/.test(c1) && /3\.500 tijolos \(6,1%\)/.test(c1) && /5 dias/.test(c1), 'carga: entrou 57.000, saiu 54.500, perda 3.500 (6,1%), ciclo de 5 dias');
    const cg = await page.evaluate(() => { const c = PROD_V114.cargas().deD['tz-d1']; return { enf: c.enf, ret: c.ret, perda: c.perda }; });
    ok(cg.enf === 57000 && cg.ret === 54500 && cg.perda === 3500, 'os números são os mesmos das cargas da tela Fornos');
    await page.click('[data-pmr-volta]'); await esperar(page, 400);
    ok(await page.evaluate(() => !document.querySelector('.pmr-veu') && /Forno Z1/.test((document.querySelector('.cpv-veu') || {}).innerText || '') && !!document.querySelector('[data-cpv-ed]')), 'Voltar na tela da carga volta para o comprovante do lançamento');

    /* Excluir: a mesma exclusão do formulário (V51), com a pergunta de confirmação; aqui o teste desiste */
    await page.click('[data-cpv-del]'); await esperar(page, 1200);
    const ex = await page.evaluate(() => { const vs = [...document.querySelectorAll('.veu')].filter((v) => /Tem certeza|excluir/i.test(v.textContent) && !v.querySelector('.gaveta'));
      const c = vs.length ? [...vs[vs.length - 1].querySelectorAll('button')].find((b) => /cancelar|não|voltar/i.test(b.textContent)) : null; if (c) c.click(); return { pergunta: vs.length > 0, cancelou: !!c, h: location.hash }; });
    ok(ex.pergunta && ex.cancelou && ex.h === '#/pdesenf/tz-d1', `Excluir abre o lançamento e faz a pergunta de confirmação de sempre (${JSON.stringify(ex)})`);
    await esperar(page, 400); await page.evaluate(() => JBNAV.voltar()); await esperar(page, 700);
    await tocarLinha(page, 'tz-d1'); await esperar(page, 400);

    /* Editar: o formulário de sempre */
    await page.click('[data-cpv-ed]'); await esperar(page, 900);
    const e1 = await page.evaluate(() => ({ h: location.hash, gav: !!document.querySelector('#camada .gaveta'), pm: !!document.querySelector('.cpv-veu'), tot: (document.querySelector('#camada [name="total"],#camada [data-k="total"] input,#camada input[data-k="total"]') || {}).value,
      bf: (() => { const v = document.querySelector('#camada .veu'); return v ? getComputedStyle(v).backdropFilter : ''; })() }));
    ok(e1.h === '#/pdesenf/tz-d1' && e1.gav && !e1.pm, `Editar abre o formulário original (${e1.h})`);
    ok(e1.bf === 'none', `fundo atrás do formulário sem desfoque (${e1.bf})`);
    await page.evaluate(() => JBNAV.voltar()); await esperar(page, 700);
    ok(await page.evaluate(() => location.hash === '#/pdesenf' && !document.querySelector('#camada .gaveta')), 'Voltar fecha o formulário e volta para a lista');

    /* menu de três pontos: continua o de sempre */
    if (nome === 'computador') {
      const m = await page.evaluate(() => { const tr = [...document.querySelectorAll('#conteudo tr[data-id]')].find((t) => t.dataset.id === 'tz-d1'); const b = tr && tr.querySelector('.jbl-m'); if (!b) return 'sem menu'; b.click(); return !!document.querySelector('.cpv-veu') ? 'abriu o resumo' : 'ok'; });
      ok(m === 'ok' || m === 'sem menu', `menu de três pontos não abre o resumo (${m})`);
      await page.keyboard.press('Escape'); await esperar(page, 200);
    }

    /* caminho no alto */
    const cam = await page.evaluate(() => (document.querySelector('#svCorpo>.pm-cam') || {}).textContent || '');
    ok(/Setores.*Setor de Produção.*Fornos.*Desenforna/.test(cam), `caminho no alto: ${cam.replace(/\s+/g, ' ')}`);

    /* Movimentações: o mesmo resumo */
    await ir(page, '#/movProducao');
    const mv = await page.evaluate(() => { const td = document.querySelector('#conteudo tr.mv-ln td'); if (!td) return 'sem linha'; td.click(); return document.querySelector('.cpv-veu') ? 'abriu' : 'não abriu'; });
    ok(mv !== 'sem linha' && mv !== 'não abriu', `Movimentações: tocar numa linha abre o resumo (${mv})`);
    await page.keyboard.press('Escape'); await esperar(page, 200);
    ok(await page.evaluate(() => !document.querySelector('.cpv-veu')), 'Esc fecha o comprovante');

    /* Consultas */
    await ir(page, '#/pcons');
    const abas = [];
    for (const a of ['prod', 'fornos', 'etapas', 'pessoas', 'maromba']) {
      await page.evaluate((a) => { const b = document.querySelector(`[data-pmc-aba="${a}"]`); if (b) b.click(); }, a); await esperar(page, 300);
      abas.push(await page.evaluate(() => !!document.querySelector('[data-pmc-res] .pmc-bl,[data-pmc-res] .pmc-kpis')));
    }
    ok(abas.every(Boolean), `Consultas: as cinco abas abrem (${abas.join(', ')})`);
    const F = await page.evaluate(() => { PROD_NAV_V201.UC.rap = 'pers'; PROD_NAV_V201.UC.ini = '2026-12-01'; PROD_NAV_V201.UC.fim = '2026-12-07'; return PROD_NAV_V201.dadosFornos('2026-12-01', '2026-12-07').filter((o) => /^fz-/.test(o.l.id)).map((o) => ({ id: o.l.id, n: o.cs.length, enf: o.enf, perda: o.perda, ciclo: o.ciclo, ab: o.aberta && o.aberta.saldo })); });
    const z1 = F.find((o) => o.id === 'fz-1') || {}, z2 = F.find((o) => o.id === 'fz-2') || {};
    ok(z1.n === 1 && z1.enf === 57000 && z1.perda === 3500 && z1.ciclo === 5 && z2.enf === 58000 && z2.ab === 37500, `Consultas › Fornos: Z1 com 57.000, perda 3.500 e ciclo de 5 dias; Z2 em desenforna com 37.500 no forno (${JSON.stringify(F)})`);
    const G = await page.evaluate(() => PROD_NAV_V201.grupos('2026-12-01', '2026-12-31', 'sem').map((g) => g[0] + '>' + g[1]).join(' '));
    ok(G.startsWith('2026-12-01>2026-12-06 2026-12-07>2026-12-13') && G.endsWith('2026-12-28>2026-12-31'), 'semanas de segunda a domingo, cortadas no período');
    await page.evaluate(() => { const b = document.querySelector('[data-pmc-aba="prod"]'); b.click(); }); await esperar(page, 300);
    const lin = await page.evaluate(() => { const tr = document.querySelector('[data-pmc^="g"]'); if (!tr) return 'sem linha'; tr.click(); return (document.querySelector('.pmr small') || {}).textContent || 'não abriu'; });
    ok(lin === 'Produção', `Consultas › Produção: tocar num período abre os lançamentos dele (${lin})`);
    await page.keyboard.press('Escape'); await esperar(page, 200);

    ok((await bancoSemUso(page)) === banco0, 'nada foi gravado no banco');

    /* V202: máquinas, boquilhas, manutenção, nomes do cadastro, linha do tempo e relatórios (só no banco simulado) */
    if (nome === 'computador') {
      await ir(page, '#/pmaq');
      ok(await page.evaluate(() => !!document.querySelector('#svCorpo .sec-cab') && /Máquinas/.test((document.querySelector('#svCorpo>.pm-cam') || {}).textContent || '')), 'tela Máquinas abre, com o caminho no alto');
      const v2 = await page.evaluate(async () => {
        const h = hoje(), d40 = new Date(Date.parse(h + 'T12:00:00Z') - 40 * 864e5).toISOString().slice(0, 10);
        await gravar('pmaq', { id: 'mq-t1', nome: 'Maromba Teste', tipoMaq: 'Maromba', situacao: 'Ativa', capHora: 9000, prevDias: 30, data: d40 });
        await gravar('pboq', { id: 'bq-t1', nome: 'Boquilha 8F', maquinaId: 'mq-t1', situacao: 'Em uso', vidaUtil: 1000000, data: d40 });
        await gravar('pmaromba', { id: 'mr-t1', tipo: 'maromba', data: h, turno: '1º turno', horaInicio: '07:00', horaFim: '11:00', grades: 30, porGrade: 1000, incompleta: 0, perdas: 0, bruta: 30000, liquida: 30000, situacao: 'Confirmado', maquinaId: 'mq-t1', boquilhaId: 'bq-t1', operador: 'Operador Teste' });
        await gravar('pmanut', { id: 'mn-t1', data: h, maquinaId: 'mq-t1', tipoMan: 'Corretiva', situacaoMan: 'Feita', servico: 'Troca do fio de corte', custo: 150.5, executor: 'Mecânico Teste' });
        const MQ = PROD_MAQ_V202;
        const doBanco = [...window.__srv.estado.docs.entries()].filter(([k]) => k.startsWith('prodFab/')).flatMap(([, v]) => Object.values((v.dados && v.dados.items) || {})).filter((x) => /^(mq|bq|mn)-t1$/.test(x.id)).map((x) => x.id + ':' + x.tipo).sort().join(',');
        const L = MQ.porMaquina(h, h).find((o) => o.id === 'mq-t1') || {};
        const pv = MQ.prevDe(MQ.MAQ('mq-t1'));
        const rel = (id) => PRODUCAO_SETOR.RELS_P.find((r) => r.id === id).b({ ini: h, fim: h });
        const rm = rel('rp_manut'), rq = rel('rp_maq'), rb = rel('rp_boq');
        const lista = !!MODS.pmaromba.fields.find((f) => f.k === 'operador' && f.t === 'lista') && MODS.pmaromba.fields.some((f) => f.k === 'maquinaId') && MODS.pparadas.fields.some((f) => f.k === 'maquinaId');
        return { doBanco, liq: L.liq, man: L.man, prev: pv && pv.st, manRows: rm.rows.length, maqRow: (rq.rows.find((r) => r.nome === 'Maromba Teste') || {}).liq, boq: (rb.rows.find((r) => r.nome === 'Boquilha 8F') || {}).liq, lista,
          nomes: MQ.nomesPessoas().includes('Operador Teste'), rels: ['rp_maq', 'rp_boq', 'rp_manut', 'rp_fornos_cmp', 'rp_resp'].every((id) => PRODUCAO_SETOR.RELS_P.some((r) => r.id === id)) };
      });
      ok(v2.doBanco === 'bq-t1:boquilha,mn-t1:manutencao,mq-t1:maquina', `máquina, boquilha e manutenção gravadas na coleção da Produção (${v2.doBanco})`);
      ok(v2.liq === 30000 && v2.man === 150.5 && v2.maqRow === 30000 && v2.boq === 30000, `por máquina e por boquilha: 30.000 tijolos e R$ 150,50 de manutenção (${JSON.stringify([v2.liq, v2.man, v2.maqRow, v2.boq])})`);
      ok(v2.prev === 've' && v2.manRows === 1, `preventiva a cada 30 dias, cadastrada há 40 sem preventiva: vencida (${v2.prev}); manutenção no relatório`);
      ok(v2.lista && v2.nomes && v2.rels, 'máquina e boquilha nos formulários, nomes do cadastro na lista e os cinco relatórios novos');
      await ir(page, '#/pmaromba');
      ok(await tocarLinha(page, 'mr-t1'), 'a maromba do teste está na lista');
      await esperar(page, 400);
      ok(await page.evaluate(() => { const t = (document.querySelector('.cpv-veu') || {}).innerText || ''; return /Maromba Teste/.test(t) && /Boquilha 8F/.test(t); }), 'comprovante da maromba mostra a máquina e a boquilha');
      await page.keyboard.press('Escape'); await esperar(page, 200);
      await ir(page, '#/pdesenf'); await tocarLinha(page, 'tz-d1'); await esperar(page, 300); await page.click('[data-cpv-x0]'); await esperar(page, 300);
      ok(await page.evaluate(() => { const t = (document.querySelector('.pmr') || {}).textContent || ''; return /Linha do tempo da carga/.test(t) && /Entrou no tijolo pronto/.test(t) && /Carga fechada/.test(t); }), 'carga do forno com a linha do tempo (enforna, desenforna, tijolo pronto, fechamento)');
      await page.keyboard.press('Escape'); await esperar(page, 200);
      await ir(page, '#/pcons'); await page.evaluate(() => { PROD_NAV_V201.UC.rap = 'mes'; document.querySelector('[data-pmc-aba="maromba"]').click(); }); await esperar(page, 400);
      ok(await page.evaluate(() => /Por máquina/.test(document.querySelector('[data-pmc-res]').textContent) && /Maromba Teste/.test(document.querySelector('[data-pmc-res]').textContent)), 'Consultas › Máquinas e paradas mostra a máquina');
      /* V204: a manutenção também aparece nas Movimentações e abre o resumo, com o comprovante de sempre */
      await ir(page, '#/pmanut');
      ok(await tocarLinha(page, 'mn-t1'), 'a manutenção do teste está na lista');
      await esperar(page, 400);
      const rm = await page.evaluate(() => ({ h: location.hash, t: (document.querySelector('.cpv-veu') || {}).innerText || '', mov: !!window.JB_MOV.montar('producao').find((r) => r.uid === 'mn:mn-t1' && r.g === 'man') }));
      ok(rm.h === '#/pmanut' && /Troca do fio de corte/.test(rm.t) && /Maromba Teste/.test(rm.t) && /Mecânico Teste/.test(rm.t) && rm.mov, 'manutenção: comprovante antes do formulário e linha nas Movimentações (grupo Manutenção)');
      await page.keyboard.press('Escape'); await esperar(page, 200);
      await ir(page, '#/pmanut/novo');
      ok(await page.evaluate(() => !!document.querySelector('#camada .gaveta [data-k="maquinaId"]') && !!document.querySelector('#camada .gaveta [data-k="servico"]')), 'formulário de manutenção abre com máquina e serviço');
      await page.evaluate(() => JBNAV.voltar()); await esperar(page, 500);
    }
    ok(erros.length === 0, 'sem erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} catch (e) { ok(false, 'teste interrompido: ' + (e && e.message)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} problema(s).` : '\nResumo do lançamento, caminho, Consultas, máquinas e manutenção da Produção: tudo certo.');
process.exit(falhas ? 1 : 0);
