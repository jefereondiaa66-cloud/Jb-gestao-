#!/usr/bin/env node
// V347 · Controller Virtual (chat da Controladoria): números iguais aos do cálculo do setor, fórmula com a conta, comparação,
// falta de dado dita, conversa com contexto, conversas separadas, histórico fora dos registros, conferência dos valores escritos
// pela IA, falha da IA, laço da nuvem (jb-controller-ia), permissão, celular; e nada muda nos registros.
// Programa REAL, banco simulado, IA simulada e dados FICTÍCIOS.
// Uso: node scripts/construir.mjs && node scripts/testar-controller-ia-v347.mjs     (FOTOS=pasta guarda imagens das telas)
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
/* três meses fictícios: outubro e novembro com balanço, dezembro sem balanço; novembro vende menos e gasta mais com lenha */
const bal = { caixa: 80000, receber: 60000, estoques: 50000, imob: 440000, fornecedores: 40000, obrig: 20000, empCP: 15000, empLP: 90000, pl: 465000 };
const MESES = {
  '2026-10': { produzidos: 400, perdas: 10, vendidos: 380, estIni: 0, estIniValor: 0, receita: 200000, das: 8000, lenha: 40000, mod: 30000, adm: 12000, ...bal },
  '2026-11': { produzidos: 360, perdas: 10, vendidos: 300, estIni: 10, estIniValor: 1800, receita: 159000, das: 6360, lenha: 52000, mod: 30000, adm: 12600, ...bal, caixa: 50000 },
  '2026-12': { produzidos: 380, perdas: 5, vendidos: 370, estIni: 60, estIniValor: 14000, receita: 196100, das: 7844, lenha: 41000, mod: 30000, adm: 12000 },
};
const DOCS = Object.entries(MESES).map(([m, v]) => ['ctl', 'm' + m, { id: 'm' + m, tipo: 'mes', mes: m, v, obs: '', semSetores: true, fech: '', hist: [] }]).concat([['config', 'aparencia', { dono: 'u_DONO' }]]);
const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'controller' ? window.__ctlNuvem || null : null) };
  try { localStorage.setItem('jb_ctl_mes', '2026-11'); } catch (e) {}
};
const browser = await chromium.launch(); let falhas = 0;
const ok = (c, m, d) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      ' + JSON.stringify(d).slice(0, 1200)); } };
async function abrir(vp) {
  const ctx = await browser.newContext(vp.width < 700 ? { viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: vp });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: falso, docs: DOCS });
  await page.goto(base + '/saida/claude.html#/setor-control');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.CONTROLLER_IA, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.T = {
    d: (ms) => new Promise((r) => setTimeout(r, ms)),
    /* tabela da consulta → {linha: [valores]} */
    lin: (q, t, l) => { const x = (q.tabelas || []).filter((k) => k.titulo.includes(t)).flatMap((k) => k.linhas).find((k) => k[0].startsWith(l)); return x ? x.slice(1) : null; },
    /* tudo o que está gravado, menos diário e diagnóstico do próprio programa */
    outros: () => JSON.stringify([...window.__srv.estado.docs.entries()].filter(([k]) => !/^(diagnostico|log)\//.test(k)).map(([k, d]) => [k, d.versao, d.dados]).sort()),
    /* IA simulada: guarda o que recebeu, roda as consultas pedidas e responde o texto combinado */
    ia: (roteiro) => { window.__ped = []; let n = 0; const f = async (input, o) => { window.__ped.push(input.map((m) => ({ ...m }))); const p = roteiro[Math.min(n++, roteiro.length - 1)]; if (p.erro) throw Object.assign(new Error(p.erro), { code: p.erro });
      window.__res = []; for (const [nome, a] of p.usa || []) window.__res.push(await o.tools.find((t) => t.name === nome).execute(a)); await T.d(p.demora || 30); if (o.signal && o.signal.aborted) throw Object.assign(new Error('x'), { code: 'cancelled' });
      const tx = typeof p.texto === 'function' ? p.texto(window.__res) : p.texto; o.onText && o.onText({ text: tx }); return { text: tx, truncated: false }; }; f.limits = async () => ({ tools: { maxCount: 16 } }); APP.sample = f; },
    fim: async () => { for (let i = 0; i < 100 && CONTROLLER_IA.estado().pensando; i++) await T.d(50); await T.d(350); },
    manda: async (t) => { const c = document.querySelector('#cvTxt'); c.value = t; c.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#cvForm').requestSubmit(); await T.fim(); },
  }; });
  return { ctx, page, erros };
}
try {
  const A = await abrir({ width: 1366, height: 900 }), p = A.page;
  const foto = async (n, pg = p) => { if (FOTOS) { await pg.waitForTimeout(300); await pg.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); } };
  const antes = await p.evaluate(() => T.outros());

  console.log('\n1. números iguais aos do cálculo do setor');
  const a = await p.evaluate(() => { const C = CONTROLADORIA, R = C.calcMes('2026-11'), O = C.calcMes('2026-10'), X = CONTROLLER_IA, q = X.consultar('resultado', { inicio: '2026-11' }), c = X.consultar('comparar', { a_inicio: '2026-10', b_inicio: '2026-11' }), s = X.consultar('resultado', { inicio: '2026-10', fim: '2026-11' });
    const RS = (v) => (v < 0 ? '-' : '') + fMoeda(Math.abs(v)).replace(/\u00a0/g, ' '); const n = (x) => String(x).replace(/\u00a0/g, ' ');
    return { LL: [n(T.lin(q, 'DRE', '= Lucro líquido')[0]), RS(R.LL)], LB: [n(T.lin(q, 'DRE', '= Lucro bruto')[0]), RS(R.LB)], RL: [n(T.lin(q, 'DRE', '= Receita líquida')[0]), RS(R.RL)], RO: [n(T.lin(q, 'DRE', '= Resultado operacional')[0]), RS(R.RO)],
      soma: [n(T.lin(s, 'DRE', '= Lucro líquido')[0]), RS(R.LL + O.LL)], cmp: T.lin(c, 'Resultado dos dois', 'Lucro líquido').map(n), dif: RS(R.LL - O.LL), cA: RS(O.LL), cB: RS(R.LL), lenha: T.lin(c, 'Custos e despesas', 'Lenha').map(n), ponte: c.tabelas.map((t) => t.titulo), ll: R.LL }; });
  ok(['LL', 'LB', 'RL', 'RO'].every((k) => a[k][0] === a[k][1]) && Number.isFinite(a.ll), 'DRE de novembro igual à da tela da DRE (receita líquida, lucro bruto, operacional e líquido)', a);
  ok(a.soma[0] === a.soma[1], 'acumulado de dois meses é a soma dos meses', a.soma);
  ok(a.cmp[0] === a.cA && a.cmp[1] === a.cB && a.cmp[2].replace('+', '') === a.dif, 'comparação mostra os dois valores e a diferença certa', a.cmp);
  ok(a.lenha.some((x) => /12\.000,00/.test(x)) && a.lenha.some((x) => /30,0%/.test(x)), 'conta que subiu aparece com a diferença em R$ e em % (lenha: 40 mil → 52 mil)', a.lenha);

  console.log('\n2. indicadores com fórmula, conta e o que falta');
  const b = await p.evaluate(() => { const X = CONTROLLER_IA, q = X.consultar('indicadores', { mes: '2026-11', grupo: 'todos' }), z = X.consultar('indicadores', { mes: '2026-12', grupo: 'todos' }); const n = (x) => x && x.map((k) => String(k).replace(/\u00a0/g, ' '));
    return { lc: n(T.lin(q, 'Liquidez', 'Liquidez corrente')), ls: n(T.lin(q, 'Liquidez', 'Liquidez seca')), li: n(T.lin(q, 'Liquidez', 'Liquidez imediata')), eg: n(T.lin(q, 'Endividamento', 'Endividamento geral')), ccl: n(T.lin(q, 'Capital de giro', 'Capital circulante')), ncg: n(T.lin(q, 'Capital de giro', 'Necessidade de capital')), avs: q.avisos.join(' '), sem: JSON.stringify(z.tabelas.filter((t) => /Liquidez|Endividamento/.test(t.titulo))) + z.avisos.join(' '), futuro: X.consultar('resultado', { inicio: '2031-01' }), ruim: X.consultar('resultado', { inicio: 'novembro' }), zero: X.consultar('calcular', { contas: [{ descricao: 'teste', expressao: '10/0' }, { descricao: 'certa', expressao: '(200000 - 159000) / 200000' }, { descricao: 'maldosa', expressao: 'alert(1)' }] }) }; });
  /* ativo circulante 160.000; passivo circulante 75.000 */
  ok(b.lc[0] === '2,13' && /ativo circulante ÷ passivo circulante/.test(b.lc[1]) && /160\.000,00 ÷ R\$ 75\.000,00/.test(b.lc[2]), 'liquidez corrente com fórmula, conta e resultado', b.lc);
  ok(b.ls[0] === '1,47' && b.li[0] === '0,67' && /^85\.000|R\$ 85\.000,00/.test(b.ccl[0]), 'liquidez seca, imediata e capital circulante líquido', [b.ls, b.li, b.ccl]);
  ok(b.eg[0] === '27,5%' && /ativo cíclico − passivo cíclico/.test(b.ncg[1]) && /ESTIMATIVA/.test(b.avs), 'endividamento geral; NCG pelos prazos sai marcada como estimativa', [b.eg, b.ncg]);
  ok(/indispon[ií]vel|—/.test(b.sem) && /balan[cç]o/i.test(b.sem) && !/\d,\d\d"/.test(b.sem.split('Faixa')[1] || ''), 'mês sem balanço: não inventa liquidez, diz que falta o balanço', b.sem);
  ok(!!b.futuro.erro && !!b.ruim.erro, 'mês sem lançamento ou mal escrito vira explicação, não número', [b.futuro, b.ruim]);
  ok(/erro/.test(JSON.stringify(b.zero.tabelas[0].linhas[0])) && /20,50%/.test(JSON.stringify(b.zero.tabelas[0].linhas[1])) && /erro/.test(JSON.stringify(b.zero.tabelas[0].linhas[2])), 'calculadora: conta certa sai, divisão por zero e código são recusados', b.zero.tabelas);

  console.log('\n3. tela inicial');
  await p.evaluate(() => JBNAV.ir('#/ctlChat')); await p.waitForSelector('.cvx'); await p.waitForTimeout(500);
  const c = await p.evaluate(() => ({ s: [...document.querySelectorAll('[data-cv-s]')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()), t: document.querySelector('.cvx').innerText, campo: !!document.querySelector('#cvTxt'), menu: document.querySelectorAll('a[href="#/ctlChat"]').length }));
  const pede = ['Analisar resultado financeiro', 'Analisar indicadores de liquidez', 'Avaliar endividamento', 'Calcular necessidade de capital de giro', 'Comparar resultados mensais', 'Identificar despesas que mais cresceram', 'Avaliar a rentabilidade da empresa', 'Fazer um diagnóstico financeiro geral'];
  ok(c.s.length === 8 && pede.every((x) => c.s.some((y) => y.includes(x))), 'as oito sugestões pedidas', c.s); ok(c.campo && /nov(embro)?/i.test(c.t) && c.menu > 0, 'campo de pergunta, período à vista e entrada no menu da Controladoria');
  await foto('1-inicio');

  console.log('\n4. conversa, contexto e fontes');
  await p.evaluate(() => T.ia([{ usa: [['comparar', { a_inicio: '2026-10', b_inicio: '2026-11' }]], texto: (r) => { const l = r[0].tabelas.flatMap((t) => t.linhas).find((x) => x[0] === 'Lucro líquido'); return `O lucro líquido passou de **${l[1]}** para **${l[2]}**.\n\n| Mês | Lucro |\n|---|---|\n| out/26 | ${l[1]} |\n| nov/26 | ${l[2]} |\n\nSUGESTOES: Por que a lenha subiu? | Como está o caixa? | E em dezembro?`; } },
    { usa: [['composicao', { conta: 'lenha', inicio: '2026-11' }]], texto: 'A lenha foi de **R$ 52.000,00**, mas o frete custou R$ 7.777,77.\n\nSUGESTOES: E a mão de obra?' }]));
  await p.click('[data-cv-s="4"]'); await p.evaluate(() => T.fim());
  const d = await p.evaluate(() => ({ e: CONTROLLER_IA.estado(), t: document.querySelector('.cvx').innerText, tab: document.querySelectorAll('.cvx-ia table').length, sg: [...document.querySelectorAll('[data-cv-q]')].map((x) => x.innerText.trim()), sis: window.__ped[0][0].content, conv: window.__srv.estado.conversas.size }));
  ok(d.e.msgs.length === 2 && d.tab >= 1 && !/SUGESTOES/.test(d.t) && d.sg.includes('Por que a lenha subiu?'), 'resposta com tabela e sugestões de continuação (a linha técnica não aparece)', d.sg);
  ok(/Período analisado: out\/26 × nov\/26/.test(d.t) && /Fontes e memória de cálculo/.test(d.t) && !/Confira antes de usar/.test(d.t) && d.e.msgs[1].f.length === 1, 'a resposta mostra o período e as fontes; com todos os valores vindos das consultas não há aviso', d.t.slice(0, 900));
  ok(/Controller Virtual do JB ERP/.test(d.sis) && /Nunca invente/.test(d.sis) && /você não mexe em registros/.test(d.sis), 'as regras vão junto: consultar antes, não inventar, não lançar');
  await foto('2-resposta');
  await p.evaluate(() => T.manda('E a lenha, por que subiu?'));
  const e = await p.evaluate(() => ({ ped: window.__ped[1], t: [...document.querySelectorAll('.cvx-ia')].pop().innerText, c: [...window.__srv.estado.conversas.values()].map((x) => [x.titulo, x.msgs.length]) }));
  ok(e.ped.length >= 5 && /lucro líquido passou/i.test(JSON.stringify(e.ped)) && /E a lenha, por que subiu\?$/.test(e.ped[e.ped.length - 1].content), 'a segunda pergunta leva a conversa anterior junto', e.ped.map((m) => m.role));
  ok(/Confira antes de usar: R\$ 7\.777,77/.test(e.t.replace(/\u00a0/g, ' ')) && !/52\.000,00[^\n]*não saiu/.test(e.t), 'valor escrito pela IA que não saiu das consultas é apontado para a pessoa', e.t.slice(-400));
  ok(e.c.length === 1 && e.c[0][1] === 4, 'histórico guardado numa conversa só, fora dos registros da empresa', e.c);
  await foto('3-segunda');

  console.log('\n5. conversas separadas e histórico');
  await p.evaluate(() => { window.__txt = 'Conversa nova.'; T.ia([{ texto: 'O resultado depende do período.\n\nSUGESTOES: E outubro?' }]); document.querySelector('#cvNova').click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => T.manda('Pergunta de outra conversa'));
  const g = await p.evaluate(async () => { const n = window.__ped[0].length, j = JSON.stringify(window.__ped[0]); return { n, vaza: /lenha, por que subiu|lucro líquido passou/.test(j), c: [...window.__srv.estado.conversas.values()].map((x) => x.msgs.length) }; });
  ok(!g.vaza && g.c.length === 2, 'nova conversa começa limpa: nada da anterior vai para a IA', g);
  await p.evaluate(async () => { const h = document.querySelector('#cvHist'); if (h && h.offsetParent) h.click(); await T.d(200); const xs = [...document.querySelectorAll('[data-cv-ab]')]; xs[xs.length - 1].click(); await T.d(500); });
  const h = await p.evaluate(() => ({ m: CONTROLLER_IA.estado().msgs.map((x) => x.t.slice(0, 40)), t: document.querySelector('.cvx').innerText }));
  ok(h.m.length === 4 && /lenha/.test(h.m[2]) && /lucro líquido passou/i.test(h.t), 'conversa antiga reabre com perguntas, respostas e fontes', h.m);

  console.log('\n6. IA fora do ar: os números do sistema continuam');
  await p.evaluate(async () => { T.ia([{ erro: 'rate_limited' }]); document.querySelector('#cvNova').click(); await T.d(300); document.querySelector('[data-cv-s="1"]').click(); await T.fim(); });
  const i = await p.evaluate(() => ({ t: document.querySelector('.cvx').innerText, m: CONTROLLER_IA.estado().msgs }));
  ok(/Espere um minuto/.test(i.t) && i.m[1].f.length > 0 && /2,13/.test(i.t), 'explica a falha em português e mostra a liquidez calculada pelo sistema', i.t.slice(0, 600));

  console.log('\n7. versão da nuvem: a IA pede a consulta, o programa consulta e devolve');
  const nv = await p.evaluate(async () => { window.JB_NUVEM = { teste: true }; const vistos = []; let v = 0;
    window.JB_NUVEM_API = { rpc: async (f, x) => { vistos.push(['rpc', f, x.p_acao]); return x.p_acao === 'listar' ? { conversas: [] } : { ok: true }; } };
    window.__ctlNuvem = { perguntar: async (c, s, an) => { vistos.push(['ia', JSON.parse(JSON.stringify(c))]); an({ texto: 'x' }); if (v++ === 0) return { texto: '', parada: 'tool_use', modelo: 'm', uso: { entrada: 10, saida: 5, cache: 0 }, conteudo: [{ type: 'thinking', thinking: '', signature: 'abc' }, { type: 'tool_use', id: 't1', name: 'indicadores', input: { mes: '2026-11', grupo: 'liquidez' } }, { type: 'tool_use', id: 't2', name: 'nao_existe', input: {} }] }; return { texto: 'A liquidez corrente é 2,13.\n\nSUGESTOES: E a seca?', parada: 'end_turn', modelo: 'm', uso: { entrada: 20, saida: 5, cache: 8 }, conteudo: [{ type: 'text', text: 'x' }] }; } };
    document.querySelector('#cvNova').click(); await T.d(300); await T.manda('Como está a liquidez?'); const r = { vistos, m: CONTROLLER_IA.estado().msgs }; delete window.JB_NUVEM; delete window.JB_NUVEM_API; return r; });
  const ias = nv.vistos.filter((x) => x[0] === 'ia').map((x) => x[1]), volta = ias[1] && ias[1].mensagens;
  ok(ias.length === 2 && ias[0].sistema.includes('Controller Virtual do JB ERP') && ias[0].ferramentas.length === 9 && ias[0].ferramentas.every((f) => f.input_schema && f.name), 'primeira volta leva regras, conversa e as nove consultas');
  ok(volta && volta[volta.length - 2].content[0].type === 'thinking' && volta[volta.length - 1].content.length === 2 && /2,13/.test(volta[volta.length - 1].content[0].content) && /desconhecida/.test(volta[volta.length - 1].content[1].content), 'segunda volta devolve o resultado calculado aqui; consulta que não existe vira erro', volta && volta.slice(-1));
  ok(nv.m[1] && /2,13/.test(nv.m[1].t) && nv.vistos.some((x) => x[1] === 'jb_ctlia' && x[2] === 'gravar'), 'resposta final na tela e conversa guardada pela função própria', nv.m);

  console.log('\n8. nada mudou nos registros e as telas do setor continuam');
  const depois = await p.evaluate(() => T.outros());
  ok(depois === antes, 'nenhum documento criado, alterado ou apagado depois de todas as consultas e conversas');
  const rot = await p.evaluate(async () => { const r = {}; for (const k of ['ctlDRE', 'ctlInd', 'ctlGiro', 'ctlBal', 'setor-control']) { JBNAV.ir('#/' + k); await T.d(350); r[k] = document.querySelector('#conteudo').innerText.length; } return r; });
  ok(Object.values(rot).every((x) => x > 300), 'DRE, Indicadores, Capital de giro, Balanço e Painel abrem como antes', rot);
  const sem = await p.evaluate(async () => { const f = window.JB_MODULO_SRV; window.JB_MODULO_SRV = (m) => m !== 'controladoria'; const r = {}; try { JBNAV.ir('#/ctlDRE'); await T.d(300); r.dre = document.querySelector('#conteudo').innerText.slice(0, 200); JBNAV.ir('#/ctlChat'); await T.d(300); r.chat = document.querySelector('#conteudo').innerText.slice(0, 200); r.campo = !!document.querySelector('#cvTxt'); r.campoDre = !!document.querySelector('.ctl table'); } finally { if (f) window.JB_MODULO_SRV = f; else delete window.JB_MODULO_SRV; } return r; });
  ok(sem.campo === sem.campoDre || !sem.campo, 'o chat segue a mesma permissão das telas da Controladoria', sem);
  ok(!A.erros.length, 'sem erro de programa no computador', A.erros);

  console.log('\n9. celular');
  const B = await abrir({ width: 390, height: 844 }), q = B.page; await q.evaluate(() => JBNAV.ir('#/ctlChat')); await q.waitForSelector('.cvx'); await q.waitForTimeout(500); await foto('4-celular', q);
  await q.evaluate(() => T.ia([{ usa: [['resultado', { inicio: '2026-11' }]], texto: 'Resumo.\n\n| Linha | out/26 | nov/26 | Diferença | Variação |\n|---|---|---|---|---|\n| Receita líquida | R$ 192.000,00 | R$ 152.640,00 | -R$ 39.360,00 | -20,5% |\n\nSUGESTOES: E a lenha?' }])); await q.evaluate(() => T.manda('Como foi novembro?')); await foto('5-celular-resposta', q);
  const cel = await q.evaluate(() => { const f = document.querySelector('#cvForm').getBoundingClientRect(), b = document.querySelector('#c2mob'), br = b && b.offsetParent !== null ? b.getBoundingClientRect() : null; const cx = [...document.querySelectorAll('.cvx button')].filter((x) => x.offsetParent).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left < -1 || r.right > innerWidth + 1; }).length; return { larg: document.documentElement.scrollWidth, f: [f.top, f.bottom], b: br && br.top, cx, fonte: parseFloat(getComputedStyle(document.querySelector('#cvTxt')).fontSize) }; });
  ok(cel.larg <= 390 && cel.cx === 0, 'nada passa da largura da tela', cel); ok(cel.f[1] <= (cel.b || 844) + 1, 'o campo de pergunta fica acima da barra de baixo', cel); ok(cel.fonte >= 16, 'letra do campo não faz o iPhone dar zoom', cel.fonte);
  ok(!B.erros.length, 'sem erro de programa no celular', B.erros);
} catch (e) { falhas++; console.log('  ✘ interrompido: ' + (e && e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
