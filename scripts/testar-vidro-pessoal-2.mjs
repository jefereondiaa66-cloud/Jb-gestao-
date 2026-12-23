#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 2 (V240): telas de trabalho do setor — Ponto, Lançamentos, Folha, Férias e
// Afastamentos. Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS (scripts/lib/semente-dp.mjs).
// Confere, com a chave ligada e desligada:
//   1. chave desligada: nenhuma peça nova nas telas desta parte
//   2. cada tela tem as peças do desenho com os NÚMEROS REAIS (conferidos contra o dado cru ou contra a conta que a tela de sempre já faz)
//   3. cada controle FAZ o que promete: aba/filtro que reduz de verdade, busca, ordem, botão que abre a tela certa, cartão que leva ao lançamento,
//      botão que dispara a ação da tela de sempre (exportar, imprimir, fechar a folha), "lido" gravado igual ao de sempre
//   4. a tela de sempre continua inteira logo abaixo (mesmo elemento), os valores da folha são iguais com e sem a chave, nada é gravado só por olhar
//   5. nenhum erro de página e 390 px sem rolagem lateral
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-2.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP } from './lib/semente-dp.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  window.__imprimiu = 0; window.print = () => { window.__imprimiu++; };
  window.__abriu = []; window.open = (u) => { window.__abriu.push(String(u)); return null; };
};
const escritas = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].map(([k, v]) => [k, JSON.stringify(v).length])));
const nb = (s) => String(s).replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: sementeDP() });
  await page.goto(base + '/saida/claude.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const ir = async (r, t = 1300) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(t); };
  const q = (s) => page.evaluate((x) => !!document.querySelector(x), s);
  const n = (s) => page.evaluate((x) => document.querySelectorAll(x).length, s);
  const txt = (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
  /* os cartões de indicador de uma peça: [rótulo, valor, subtexto] */
  const kp = (sec) => page.evaluate((s) => [...document.querySelectorAll(s + ' .vdp-fk, ' + s + ' .vdp-ind')].map((e) => [(e.querySelector('.vdp-fkr,.vdp-ir') || {}).innerText, (e.querySelector('.vdp-fkv,.vdp-iv') || {}).innerText, (e.querySelector('.vdp-fks,.vdp-id') || {}).innerText].map((x) => String(x || '').replace(/\s+/g, ' ').trim())), sec);
  const linhas = (sec) => page.evaluate((s) => [...document.querySelectorAll(s + ' .vdp-tabcard tbody tr:not(.vdp-tot)')].map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()), sec);
  const clicar = async (s, t = 900) => { await page.click(s); await page.waitForTimeout(t); };
  const moeda = (v) => page.evaluate((x) => fMoeda(x), v);
  const PECAS = { pontoGestao: '.vdp-pgd', ponto: '.vdp-esp', diario: '.vdp-dia', horasExtras: '.vdp-he', lancar: '.vdp-lanc', producao: '.vdp-prod', alimentacao: '.vdp-l-alimentacao', diarias: '.vdp-l-diarias', vales: '.vdp-l-vales',
    afastamentos: '.vdp-l-afastamentos', folha: '.vdp-fol', conferencia: '.vdp-conf', quinzena: '.vdp-qz', despesas: '.vdp-cus', extrato: '.vdp-ext', ferias: '.vdp-fer', feriasvenc: '.vdp-ferc', 'pontoGestao/funcionarios': '.vdp-ros', direitos: '.vdp-dir' };

  console.log('\n1. chave desligada: telas de sempre');
  for (const r of Object.keys(PECAS)) {
    await ir(r, 900);
    ok(await page.evaluate(() => !document.body.classList.contains('vc-dp') && !document.querySelector('[class*="vdp-"]')), `${r}: sem peça nova e sem a classe vc-dp`);
  }
  /* os mesmos números da folha, com e sem a chave */
  const folhaNum = () => page.evaluate(() => { const m = UIF.mes; const it = itensFolha(m, {}); const tt = totaisFolha(it); const ex = extratoMes('f01', m, {}); return JSON.stringify({ tt, custo: custoFolhaItens(it), ex: ex.total, qz: totaisQz(itensComNatureza(UIQ.mes, UIQ.q)), esp: esperadoDia(F('f01'), hoje()) }); });
  const folhaOff = await folhaNum();
  const banco0 = await escritas(page);

  console.log('\n2. chave ligada: números da folha iguais; telas ganham as peças do desenho');
  await page.evaluate(() => definirVidro(true)); await page.waitForTimeout(1500);
  ok((await folhaNum()) === folhaOff, 'a folha, o extrato, a quinzena e a jornada dão os MESMOS números com e sem a chave');
  for (const [r, sel] of Object.entries(PECAS)) {
    await ir(r, 1500);
    ok((await q(sel)) && (await q('#conteudo>.vdp-antigo, #conteudo>.pg-abas, #conteudo>.vdp-topo')) , `${r}: peça do desenho (${sel}) e a tela de sempre logo abaixo`);
  }
  /* a tela de sempre fica no mesmo elemento: o botão de antes continua lá dentro */
  await ir('folha');
  ok(await page.evaluate(() => !!document.querySelector('#conteudo .vdp-antigo #foM') && !!document.querySelector('#bFoVer, #bFoPdf, #bFoXls')), 'Folha: o mês, a pesquisa e os botões de exportar de sempre continuam na tela de sempre');

  console.log('\n3. Ponto de hoje');
  await ir('pontoGestao', 1800);
  const PG = await page.evaluate(() => {
    const H = hoje(); const ids = new Set(DATA.funcionarios.filter((f) => f.situacao !== 'Desligado').map((f) => f.id));
    const m = DATA.pontoMarcacoes.filter((x) => x.data === H && ids.has(x.funcionarioId));
    const pres = new Set(m.map((x) => x.funcionarioId)).size;
    const rostos = new Set(JB_PONTO.rostos().filter((r) => r.ativo).map((r) => r.id));
    const sem = [...ids].filter((i) => !rostos.has(i)).length;
    const pend = m.filter((x) => x.origem === 'manual').length;
    return { pres, sem, nM: m.length, entradas: m.filter((x) => x.k === 'entrada').length, saidas: m.filter((x) => x.k === 'saida').length, inter: m.filter((x) => /Intervalo/.test(x.k)).length, pend, nr: JB_PONTO.rostos().filter((r) => r.ativo).length };
  });
  const k1 = await kp('.vdp-pgd');
  ok(k1.length === 5 && k1[0][1] === String(PG.pres) && k1[4][1] === String(PG.sem), `5 indicadores: Presentes = ${PG.pres} e Sem cadastro facial = ${PG.sem} (conferidos nas marcações e nos rostos cadastrados)`);
  ok((await n('.vdp-pgd .vdp-tabcard tbody tr:not(.vdp-tot)')) === PG.nM, `Marcações de hoje: ${PG.nM} linhas = marcações do dia`);
  await clicar('.vdp-pgd [data-vdp-pill="pg|e"]');
  ok((await n('.vdp-pgd .vdp-tabcard tbody tr:not(.vdp-tot)')) === PG.entradas && PG.entradas < PG.nM, `aba Entradas reduz a lista de ${PG.nM} para ${PG.entradas}`);
  await clicar('.vdp-pgd [data-vdp-pill="pg|i"]');
  ok((await n('.vdp-pgd .vdp-tabcard tbody tr:not(.vdp-tot)')) === PG.inter, `aba Intervalos mostra só as ${PG.inter} marcações de intervalo`);
  await clicar('.vdp-pgd [data-vdp-pill="pg|"]');
  await page.fill('.vdp-pgd input[data-vdp-q="pg"]', 'Davi'); await page.waitForTimeout(700);
  ok((await n('.vdp-pgd .vdp-tabcard tbody tr:not(.vdp-tot)')) === 1 && /Davi/.test(await txt('.vdp-pgd .vdp-tabcard tbody tr:not(.vdp-tot)')), 'a pesquisa por nome deixa só as marcações dele');
  await page.fill('.vdp-pgd input[data-vdp-q="pg"]', ''); await page.waitForTimeout(600);
  await clicar('.vdp-pgd .vdp-bexp');
  ok(await page.evaluate(() => /Exportar PDF/.test(document.body.innerText) && /Exportar Excel/.test(document.body.innerText)), 'Exportar abre o menu de sempre (visualizar, PDF e Excel)');
  await page.keyboard.press('Escape'); await page.mouse.click(5, 300); await page.waitForTimeout(300);
  ok((await txt('.sec-cab .acoes [data-vdp-x=fac]')).includes('(' + PG.nr + ')'), `botão "Cadastros faciais (${PG.nr})" mostra os cadastros ativos`);
  await clicar('.sec-cab .acoes [data-vdp-x=fac]', 1500);
  ok(/#\/pontoGestao\/funcionarios/.test(await page.evaluate(() => location.hash)), 'Cadastros faciais abre a lista de cadastros');
  console.log('  — Cadastros faciais');
  const ck = await kp('.vdp-ros');
  ok(ck[0][1] === String(PG.nr) && ck[1][1] === String(PG.sem), `Com cadastro = ${PG.nr}, Sem cadastro = ${PG.sem} (conferidos)`);
  const nRos = await n('.vdp-ros .vdp-tabcard tbody tr:not(.vdp-tot)');
  await page.fill('.vdp-ros input[data-vdp-q="rost"]', 'Aurora'); await page.waitForTimeout(700);
  ok((await n('.vdp-ros .vdp-tabcard tbody tr:not(.vdp-tot)')) === 1 && nRos > 1, 'pesquisa reduz a lista de cadastros');
  await page.fill('.vdp-ros input[data-vdp-q="rost"]', ''); await page.waitForTimeout(500);
  await ir('pontoGestao', 1500);
  const antesFalta = await n('.vdp-pgd [data-vdp-ac="pg-falta"]');
  if (antesFalta) { await page.evaluate(() => document.querySelector('.vdp-pgd [data-vdp-ac="pg-falta"]').click()); await page.waitForTimeout(1200); ok(/#\/lancar\//.test(await page.evaluate(() => location.hash)) && (await page.evaluate(() => UIL.aba)) === 'diario', '"Lançar falta" abre o lançamento do dia daquela pessoa'); }
  await ir('pontoGestao', 1500);
  if (await q('.vdp-pgd [data-vdp-ac="pg-corrigir"]')) { await page.evaluate(() => document.querySelector('.vdp-pgd [data-vdp-ac="pg-corrigir"]').click()); await page.waitForTimeout(1200);
    ok(/#\/ponto$/.test(await page.evaluate(() => location.hash)) && !!(await page.evaluate(() => UIP.func)), '"Corrigir" abre o espelho de ponto daquela pessoa'); }
  else ok(true, '(ontem não foi dia de jornada: sem jornada incompleta para corrigir)');

  console.log('\n4. Espelho de ponto');
  await ir('ponto', 1500);
  const ESP = await page.evaluate(() => { const esp = espelho(UIP.func, UIP.mes); const s = (k) => esp.reduce((a, r) => a + (+r[k] || 0), 0); return { trab: fHm(s('trab')), extra: fHm(s('extra')), atraso: fHm(s('atraso')), nome: F(UIP.func).nome, vel: [...document.querySelectorAll('#conteudo .vdp-antigo .resumo > div')].map((d) => d.innerText.replace(/\s+/g, ' ').trim()) }; });
  const ke = await kp('.vdp-esp');
  ok(ke.length === 5 && ke[0][1] === ESP.trab && ke[1][1] === ESP.extra && ke[3][1] === ESP.atraso, `Horas trabalhadas ${ESP.trab}, extras ${ESP.extra} e atrasos ${ESP.atraso} = totais do espelho (conta de sempre)`);
  ok(ESP.vel[0].startsWith(ESP.trab), 'o mesmo número aparece no quadro da tela de sempre');
  ok((await txt('.sec-cab h1')).includes(ESP.nome), 'o título traz o nome da pessoa: ' + (await txt('.sec-cab h1')));
  const f0 = await page.evaluate(() => UIP.func);
  await clicar('.sec-cab [data-vdp-x=prox]', 1300);
  ok((await page.evaluate(() => UIP.func)) !== f0 && (await txt('.sec-cab h1')) !== 'Espelho de ponto · ' + ESP.nome, '"Próximo" troca para a próxima pessoa');
  await clicar('.sec-cab [data-vdp-x=ant]', 1300);
  ok((await page.evaluate(() => UIP.func)) === f0, '"Anterior" volta');
  await page.evaluate(() => { window.__exp = null; window.__e0 = window.exportar; window.exportar = (...a) => { window.__exp = a; }; });
  await clicar('.sec-cab [data-vdp-x=imp]', 500);
  ok(await page.evaluate(() => !!window.__exp && window.__exp[0] === 'ver' && /^Espelho_/.test(window.__exp[1]) && window.__exp[3].length >= 28), '"Imprimir para assinar" aciona o Visualizar de sempre com os dias do mês');
  await page.evaluate(() => { window.exportar = window.__e0; });

  console.log('\n5. Diário de ocorrências e Faltas');
  await ir('diario', 1500);
  const DI = await page.evaluate(() => { const M = hoje().slice(0, 7); const l = DATA.diario.filter((r) => r.data.startsWith(M)); const f = l.filter((r) => /^falta/i.test(r.tipo)); return { todos: l.length, faltas: f.length, atr: l.filter((r) => calcDia(r).atraso > 0 || /atraso/i.test(r.tipo)).length }; });
  const pillN = (k) => page.evaluate((x) => +document.querySelector(`.vdp-dia [data-vdp-pill="dia|${x}"] em`).textContent, k);
  ok((await pillN('todos')) === DI.todos && (await pillN('fal')) === DI.faltas && (await pillN('atr')) === DI.atr, `contadores das abas = dados (todos ${DI.todos}, faltas ${DI.faltas}, atrasos ${DI.atr})`);
  await clicar('.vdp-dia [data-vdp-pill="dia|fal"]');
  ok((await n('.vdp-dia .vdp-tabcard tbody tr:not(.vdp-tot)')) === DI.faltas && DI.faltas >= 1, 'aba Faltas mostra só as faltas do mês');
  await clicar('.vdp-dia [data-vdp-pill="dia|todos"]');
  ok((await n('.vdp-dia .vdp-tabcard tbody tr:not(.vdp-tot)')) === Math.min(30, DI.todos), 'aba "Todos os dias" mostra os registros (30 por vez)');
  await page.evaluate(() => { ui('diario').f = { tipo: 'Falta não justificada' }; renderTela(); }); await page.waitForTimeout(1400);
  ok((await txt('.sec-cab h1')) === 'Faltas', 'com o filtro de faltas, a tela vira "Faltas" (p. 268)');
  const kf = await kp('.vdp-dia');
  ok(kf.length === 4 && kf[0][1] === String(DI.faltas), `indicador "Faltas no mês" = ${DI.faltas}`);
  const aj = await page.evaluate(() => { const M = hoje().slice(0, 7); return DATA.diario.filter((r) => r.data.startsWith(M) && r.tipo === 'Falta não justificada').reduce((a, r) => a + (temFixo(F(r.funcionarioId)) ? salarioF(r.funcionarioId) / 30 : 0), 0); });
  ok(nb(kf[3][1]) === nb(await moeda(aj)), `Desconto total = ${kf[3][1]} (salário ÷ 30 por falta não justificada)`);
  await clicar('.vdp-dia [data-vdp-pill="fal|sj"]');
  ok((await n('.vdp-dia .vdp-tabcard tbody tr:not(.vdp-tot)')) >= 1 && (await page.evaluate(() => [...document.querySelectorAll('.vdp-dia .vdp-tabcard tbody tr:not(.vdp-tot)')].every((tr) => /Sem justificativa/.test(tr.innerText)))), 'aba "Sem justificativa" só tem faltas não justificadas');
  await page.evaluate(() => { ui('diario').f = {}; renderTela(); }); await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('.vdp-dia tbody tr.clic').click()); await page.waitForTimeout(1100);
  ok(/#\/diario\/./.test(await page.evaluate(() => location.hash)), 'tocar numa linha abre o registro');

  console.log('\n6. Horas extras e banco de horas');
  await ir('horasExtras', 1500);
  const HE = await page.evaluate(() => { const M = hoje().slice(0, 7); const l = DATA.horasExtras.filter((r) => r.data.startsWith(M) && r.situacao !== 'Rejeitado'); return { h: l.reduce((a, r) => a + (+r.horas || 0), 0), v: l.reduce((a, r) => a + estimadoHE(r), 0), pes: new Set(l.map((r) => r.funcionarioId)).size, pend: l.filter((r) => /Pendente|Prevista/.test(r.situacao)).length }; });
  const kh = await kp('.vdp-he');
  ok(nb(kh[0][1]) === nb(await page.evaluate((v) => fNum(v, 1).replace(/,0$/, '') + ' h', HE.h)), `Extras no mês = ${kh[0][1]} (soma das horas lançadas)`);
  ok(nb(kh[1][1]) === nb(await moeda(HE.v)), `Custo das extras = ${kh[1][1]} (soma do valor estimado de cada lançamento)`);
  ok((await n('.vdp-he .vdp-tabcard tbody tr:not(.vdp-tot)')) === HE.pes, `${HE.pes} pessoas na tabela "Por funcionário"`);
  ok((await page.evaluate(() => document.querySelectorAll('.vdp-he .vdp-tabcard tbody tr .vdp-selo.ambar').length)) >= (HE.pend ? 1 : 0), 'quem tem extra pendente aparece com "a aprovar"');
  await page.evaluate(() => document.querySelector('.vdp-he tbody tr.clic').click()); await page.waitForTimeout(1100);
  ok(/#\/ficha\//.test(await page.evaluate(() => location.hash)), 'a linha abre a ficha da pessoa');

  console.log('\n7. Lançar para funcionário');
  await ir('lancar', 1700);
  const LA = await page.evaluate(() => { const M = hoje().slice(0, 7); const d = (c, f) => DATA[c].filter((r) => String(r[f || 'data']).startsWith(M)); return { falta: d('diario').filter((r) => /^falta/i.test(r.tipo)).length, he: d('horasExtras').filter((r) => r.situacao !== 'Rejeitado').reduce((a, r) => a + r.horas, 0), vale: d('vales').length, prod: d('producao').length, diar: d('diarias', 'dataSaida').filter((r) => r.situacao !== 'Cancelada').length, alim: d('alimentacao').length, att: d('diario').filter((r) => r.tipo === 'Falta justificada').length }; });
  const cards = await page.evaluate(() => [...document.querySelectorAll('.vdp-lanc .vdp-lc')].map((b) => [b.querySelector('b').innerText, b.querySelector('em').innerText]));
  ok(cards.length === 8, '8 cartões por tipo: ' + cards.map((c) => c[0]).join(', '));
  const cd = Object.fromEntries(cards);
  ok(cd['Falta'] === 'mês: ' + LA.falta && cd['Adiantamento / vale'] === 'mês: ' + LA.vale && cd['Produção (por grade)'] === 'mês: ' + LA.prod && cd['Diária / deslocamento'] === 'mês: ' + LA.diar && cd['Alimentação'] === 'mês: ' + LA.alim && cd['Atestado'] === 'mês: ' + LA.att, 'os números "mês: N" dos cartões batem com os lançamentos do mês');
  ok(nb(cd['Hora extra']) === nb(await page.evaluate((v) => 'mês: ' + fNum(v, Number.isInteger(v) ? 0 : 1) + ' h', LA.he)), 'Hora extra: horas do mês = ' + cd['Hora extra']);
  const abrir = async (rot) => { await ir('lancar', 1400); await page.evaluate((r) => [...document.querySelectorAll('.vdp-lanc .vdp-lc')].find((b) => b.querySelector('b').innerText === r).click(), rot); await page.waitForTimeout(1200); return page.evaluate(() => [location.hash, UIL.aba]); };
  let d = await abrir('Hora extra'); ok(/^#\/lancar/.test(d[0]) && d[1] === 'horasExtras', 'cartão Hora extra abre o lançamento já na aba de hora extra');
  d = await abrir('Falta'); ok(/^#\/lancar/.test(d[0]) && d[1] === 'diario', 'cartão Falta abre o lançamento do dia ou falta');
  d = await abrir('Adiantamento / vale'); ok(d[1] === 'vales', 'cartão Vale abre a aba de vale');
  d = await abrir('Produção (por grade)'); ok(d[1] === 'producao', 'cartão Produção abre a aba de produção');
  d = await abrir('Diária / deslocamento'); ok(/#\/diarias\/novo/.test(d[0]), 'cartão Diária abre uma nova diária');
  d = await abrir('Alimentação'); ok(/#\/alimentacao\/novo/.test(d[0]), 'cartão Alimentação abre um novo lançamento');
  await ir('lancar', 1500);
  const todosL = await n('.vdp-lanc .vdp-lt .vdp-tabcard tbody tr:not(.vdp-tot)');
  await clicar('.vdp-lanc [data-vdp-pill="lanc|vale"]');
  const so = await page.evaluate(() => [...document.querySelectorAll('.vdp-lanc .vdp-lt tbody tr')].map((t) => t.innerText));
  ok(so.length === LA.vale && so.every((t) => /Vale|Empréstimo/.test(t)) && so.length < todosL, `aba Vales reduz os últimos lançamentos de ${todosL} para ${LA.vale}`);

  console.log('\n8. Pagamento por produção, Alimentação, Diárias, Vales');
  await ir('producao', 1500);
  const PR = await page.evaluate(() => { const M = hoje().slice(0, 7); const l = DATA.producao.filter((r) => r.data.startsWith(M)); return { q: l.reduce((a, r) => a + r.quantidade, 0), pend: l.filter((r) => r.situacao === 'Pendente').length, pagar: l.filter((r) => r.situacao !== 'Pago').reduce((a, r) => a + r.quantidade * r.valorUnitario, 0) }; });
  const kpr = await kp('.vdp-prod');
  ok(kpr[0][1] === String(PR.q).replace('.', ',') && nb(kpr[2][1]) === nb(await moeda(PR.pagar)) && kpr[3][1] === String(PR.pend), `quantidade ${PR.q}, a pagar e pendentes = dados`);
  await ir('alimentacao', 1500);
  const AL = await page.evaluate(() => { const M = hoje().slice(0, 7); const l = DATA.alimentacao.filter((r) => r.data.startsWith(M)); const q = l.reduce((a, r) => a + r.quantidade, 0); return { q, cpr: l.reduce((a, r) => a + r.quantidade * r.valorUnitario, 0) / q, n: l.length, ben: l.filter((r) => /Benef/i.test(r.natureza)).length }; });
  const ka = await kp('.vdp-l-alimentacao');
  ok(ka[0][1] === String(AL.q) && nb(ka[1][1]) === nb(await moeda(AL.cpr)) && (await n('.vdp-l-alimentacao .vdp-tabcard tbody tr:not(.vdp-tot)')) === AL.n, `Refeições ${AL.q} e custo por refeição = custo ÷ quantidade`);
  await clicar('.vdp-l-alimentacao [data-vdp-pill="alimentacao|ben"]');
  ok((await n('.vdp-l-alimentacao .vdp-tabcard tbody tr:not(.vdp-tot)')) === AL.ben && AL.ben < AL.n, 'aba Benefício reduz a lista de ' + AL.n + ' para ' + AL.ben);
  await ir('diarias', 1500);
  const DG = await page.evaluate(() => { const M = hoje().slice(0, 7); const l = DATA.diarias.filter((r) => r.dataSaida.startsWith(M) && r.situacao !== 'Cancelada'); return { d: l.reduce((a, r) => a + r.quantidade, 0), v: l.reduce((a, r) => a + r.quantidade * r.valorDiaria, 0), pes: new Set(l.map((r) => r.funcionarioId)).size, pag: l.filter((r) => r.situacao === 'Paga').length, n: l.length }; });
  const kd = await kp('.vdp-l-diarias');
  ok(kd[0][1] === String(DG.d) && nb(kd[0][2]) === nb(await moeda(DG.v)) && kd[1][1] === String(DG.pes), `Diárias ${DG.d} e valor = quantidade × valor da diária`);
  await clicar('.vdp-l-diarias [data-vdp-pill="diarias|pag"]');
  ok((await n('.vdp-l-diarias .vdp-tabcard tbody tr:not(.vdp-tot)')) === DG.pag && DG.pag < DG.n, 'aba Pagas reduz a lista de ' + DG.n + ' para ' + DG.pag);
  await ir('vales', 1500);
  const VA = await page.evaluate(() => ({ ab: DATA.vales.filter((r) => r.situacao === 'A descontar').reduce((a, r) => a + r.valor, 0), n: DATA.vales.filter((r) => r.situacao === 'A descontar').length }));
  const kv = await kp('.vdp-l-vales');
  ok(nb(kv[0][1]) === nb(await moeda(VA.ab)) && kv[0][2].startsWith(String(VA.n)), `A descontar = ${kv[0][1]} (${VA.n} vales em aberto)`);
  await page.evaluate(() => document.querySelector('.vdp-l-vales tbody tr.clic').click()); await page.waitForTimeout(1100);
  ok(/#\/vales\/./.test(await page.evaluate(() => location.hash)), 'tocar num vale abre o registro');

  console.log('\n9. Afastamentos e Retorno ao trabalho');
  await ir('afastamentos', 1500);
  const AF = await page.evaluate(() => ({ agora: DATA.afastamentos.filter((r) => r.situacao === 'Em andamento').length, todos: DATA.afastamentos.length, pat: DATA.afastamentos.filter((r) => /paternid/i.test(r.tipo)).length }));
  const kaf = await kp('.vdp-l-afastamentos');
  ok(kaf[0][1] === String(AF.agora), `Afastados agora = ${AF.agora}`);
  ok((await n('.vdp-l-afastamentos .vdp-tabcard tbody tr:not(.vdp-tot)')) === AF.todos, `tabela com os ${AF.todos} afastamentos`);
  await clicar('.vdp-l-afastamentos [data-vdp-pill="afastamentos|pat"]');
  ok((await n('.vdp-l-afastamentos .vdp-tabcard tbody tr:not(.vdp-tot)')) === AF.pat, 'aba Paternidade reduz a lista');
  ok(await q('.sec-cab [data-vdp-x=exm]'), 'botão "Lançar exame" no cabeçalho');
  await page.evaluate(() => { ui('afastamentos').f = { situacao: 'Encerrado' }; renderTela(); }); await page.waitForTimeout(1400);
  ok((await txt('.sec-cab h1')) === 'Retorno ao trabalho' && (await q('.vdp-l-afr')), 'com a situação Encerrado a tela vira "Retorno ao trabalho"');
  await page.evaluate(() => { ui('afastamentos').f = {}; renderTela(); }); await page.waitForTimeout(800);

  console.log('\n10. Folha, Conferência e Quinzena');
  await ir('folha', 1800);
  const FO = await page.evaluate(() => { const m = UIF.mes; const it = itensFolha(m, {}); const tt = totaisFolha(it); const cf = custoFolhaItens(it); return { liq: tt.liquido, pessoas: it.length, bruto: tt.bruto, custo: cf.prod.comFator + cf.adm.comFator + cf.prod.semCarteira + cf.adm.semCarteira, soma: it.reduce((a, x) => a + x.total, 0), fechar: !!document.querySelector('#bFechar') }; });
  const kfo = await kp('.vdp-fol');
  ok(nb(kfo[0][1]) === nb(await moeda(FO.liq)) && nb(kfo[1][1]) === nb(await moeda(FO.bruto)) && nb(kfo[3][1]) === nb(await moeda(FO.custo)), `Líquido ${kfo[0][1]}, proventos ${kfo[1][1]} e custo ×1,29 ${kfo[3][1]} = a conta de sempre`);
  ok(Math.abs(FO.soma - FO.liq) < 0.01, 'a soma do líquido de cada pessoa = líquido total');
  ok((await n('.vdp-fol .vdp-tabcard tbody tr:not(.vdp-tot)')) === FO.pessoas, `${FO.pessoas} funcionários na folha`);
  const totTxt = await txt('.vdp-fol .vdp-tabcard tr.vdp-tot');
  ok(totTxt.includes(nb(await moeda(FO.liq))), 'a linha de total mostra o líquido total');
  await page.fill('.vdp-fol input[data-vdp-q="fol"]', 'Aurora'); await page.waitForTimeout(700);
  ok((await n('.vdp-fol .vdp-tabcard tbody tr:not(.vdp-tot)')) === 1, 'a pesquisa reduz a folha a uma pessoa');
  await page.fill('.vdp-fol input[data-vdp-q="fol"]', ''); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('.vdp-fol tbody tr.clic').click()); await page.waitForTimeout(1200);
  ok(/#\/holerite/.test(await page.evaluate(() => location.hash)) && !!(await page.evaluate(() => UIH.func)), 'a linha abre o holerite daquela pessoa');
  await ir('folha', 1500);
  ok(await page.evaluate(() => { const b = document.querySelector('.sec-cab #bFechar'); return !!b && b.classList.contains('vdp-red') && /^Fechar folha de /.test(b.innerText); }), '"Fechar folha de <mês>" é o botão de sempre (mesmo elemento, mesma ação, com o mês que vai fechar)');
  await clicar('.vdp-fol [data-vdp-ac="fol-aba"][data-i="1"]', 1400);
  ok(/#\/quinzena/.test(await page.evaluate(() => location.hash)), 'aba Quinzenal abre a folha quinzenal');
  await ir('conferencia', 1700);
  const CF = await page.evaluate(() => { const M = COMP.mes || hoje().slice(0, 7); return { hePend: DATA.horasExtras.some((r) => r.data.startsWith(M) && /Pendente|Prevista/.test(r.situacao)), inc: DATA.diario.filter((r) => r.data.startsWith(M) && r.data < hoje() && calcDia(r).incompleto).length }; });
  const itens = await page.evaluate(() => [...document.querySelectorAll('.vdp-conf .vdp-ck')].map((a) => [a.querySelector('b').innerText, a.classList.contains('ok'), a.getAttribute('href')]));
  const cont = await txt('.vdp-conf .vdp-card .vdp-n');
  ok(itens.length === 13 && cont === `${itens.filter((i) => i[1]).length} de 13`, `checklist com 13 itens e contador "${cont}" = itens marcados`);
  ok(itens.find((i) => i[0] === 'Horas extras aprovadas')[1] === !CF.hePend, 'Horas extras aprovadas só fica marcada quando não há extra pendente (' + (CF.hePend ? 'há uma pendente' : 'nenhuma') + ')');
  ok(itens.find((i) => i[0] === 'Ponto de todos completo')[1] === (CF.inc === 0), 'Ponto completo confere com as marcações sem saída (' + CF.inc + ')');
  ok((await n('.vdp-conf .vdp-al')) === 4, '"Depois de fechar" com 4 passos');
  await ir('folha', 1500);
  const avs = await txt('.sec-cab [data-vdp-x=conf]'); const nOk = itens.filter((i) => !i[1]).length;
  ok(avs.includes(`(${nOk} aviso`), `o botão "Conferência" da folha mostra os mesmos ${nOk} avisos da conferência`);
  await ir('conferencia', 1500);
  await page.evaluate(() => document.querySelector('.vdp-conf .vdp-ck').click()); await page.waitForTimeout(1100);
  ok(await page.evaluate(() => location.hash !== '#/conferencia'), 'cada item do checklist leva à tela que resolve');
  await ir('quinzena', 1700);
  const QZ = await page.evaluate(() => { const it = itensComNatureza(UIQ.mes, UIQ.q); return { n: it.length, liq: totaisQz(it).liquido }; });
  const kq = await kp('.vdp-qz');
  ok(nb(kq[0][1]) === nb(await moeda(QZ.liq)) && (await n('.vdp-qz .vdp-tabcard tbody tr:not(.vdp-tot)')) === QZ.n, `A pagar ${kq[0][1]} e ${QZ.n} pessoa(s) = quinzena de sempre`);

  console.log('\n11. Custo com pessoal, Controle do funcionário e relatórios da folha');
  await page.evaluate(async () => { const M = hoje().slice(0, 7); await lancarRegistro('despesas', { competencia: M, categoria: 'Salários', funcionarioId: 'f01', valorPrevisto: 1000, valorRealizado: 800, situacao: 'Aprovado', descricao: 'Teste (fictício)' }, null); await lancarRegistro('despesas', { competencia: M, categoria: 'Diárias', valorPrevisto: 200, valorRealizado: 200, situacao: 'Aprovado', descricao: 'Teste (fictício)' }, null); });
  const bancoX0 = await escritas(page);
  await ir('despesas', 1800);
  const kc = await kp('.vdp-cus');
  ok(nb(kc[0][1]) === nb(await moeda(1000)) && kc[3][1].includes('Salários'), `Custo do mês = ${kc[0][1]} (800 realizado + 200 realizado) e maior item = ${kc[3][1]}`);
  const cl = await linhas('.vdp-cus');
  ok(cl.length === 2 && /80%/.test(cl[0]) && /20%/.test(cl[1]), 'composição: ' + cl.join(' | '));
  await ir('extrato', 1700);
  const EX = await page.evaluate(() => { const e = extratoMes(UIE.func, UIE.mes, {}); return { tot: e.total, faltas: e.faltasNJ + e.faltasJ, linhas: e.linhas.length, sal: e.sal }; });
  const kx = await kp('.vdp-ext');
  ok(nb(kx[4][1]) === nb(await moeda(EX.tot)) && kx[3][1] === String(EX.faltas) && nb(kx[0][1]) === nb(await moeda(EX.sal)), `Prévia do líquido ${kx[4][1]}, faltas ${EX.faltas} e salário = extrato de sempre`);
  ok((await n('.vdp-ext .vdp-tabcard tbody tr:not(.vdp-tot)')) === EX.linhas, `${EX.linhas} lançamentos do mês listados`);
  const fe = await page.evaluate(() => UIE.func); await clicar('.sec-cab [data-vdp-x=prox]', 1300);
  ok((await page.evaluate(() => UIE.func)) !== fe, '"Próximo" troca de funcionário');
  await clicar('.sec-cab [data-vdp-x=prev]', 1300);
  ok(/#\/holerite/.test(await page.evaluate(() => location.hash)), '"Prévia do holerite" abre o holerite dessa pessoa');
  await page.evaluate(() => { UIR.id = 'r21'; }); await ir('relatorios', 1200); await page.evaluate(() => renderTela()); await page.waitForTimeout(1200);
  const R21 = await page.evaluate(() => { const g = RELS.find((x) => x.id === 'r21').b(); return { n: g.rows.length, mensal: g.rows.reduce((a, r) => a + r.salario / 12 * 4 / 3 + r.salario / 12, 0), acum: g.rows.reduce((a, r) => a + r.total, 0) }; });
  const k21 = await kp('.vdp-rel');
  ok(nb(k21[0][1]) === nb(await moeda(R21.mensal)) && nb(k21[1][1]) === nb(await moeda(R21.acum)) && (await n('.vdp-rel .vdp-tabcard tbody tr:not(.vdp-tot)')) === R21.n, `Provisão no mês ${k21[0][1]} = Σ salário ÷ 12 × (1 + 4/3), acumulado ${k21[1][1]} = relatório de sempre`);
  await page.evaluate(() => { UIR.id = 'r26'; renderTela(); }); await page.waitForTimeout(1500);
  const r26 = { area: await q('.vdp-rel .vdp-area'), tr: await n('.vdp-rel .vdp-tabcard tbody tr:not(.vdp-tot)'), rows: await page.evaluate(() => RELS.find((x) => x.id === 'r26').b().rows.length), nv: await n('.vdp-rel') };
  /* com menos de dois meses o gráfico não se desenha (a peça mostra o aviso); a tabela tem sempre uma linha por mês */
  ok((r26.rows < 2 || r26.area) && r26.tr === r26.rows, 'Custo da folha mês a mês: gráfico (com 2 meses ou mais) e uma linha por mês' + ((r26.rows < 2 || r26.area) && r26.tr === r26.rows ? '' : ' [gráfico ' + r26.area + ', ' + r26.tr + ' linhas na tela, ' + r26.rows + ' no relatório, ' + r26.nv + ' peça(s)]'));
  await page.evaluate(() => { UIR.id = 'r20'; renderTela(); }); await page.waitForTimeout(1500);
  const R20 = await page.evaluate(() => { const g = RELS.find((x) => x.id === 'r20').b(); return g.rows.reduce((a, r) => a + r.total, 0); });
  const k20 = await kp('.vdp-rel');
  ok(nb(k20[0][1]) === nb(await moeda(R20)), `Já lançado ${k20[0][1]} = total do relatório Folha estimada`);

  console.log('\n12. Férias, Direitos, Jornadas, Tabelas legais');
  await ir('ferias', 1800);
  const FE = await page.evaluate(() => { const H = hoje(); const l = linhasFeriasVenc(); return { agora: new Set(DATA.ferias.filter((r) => r.situacao !== 'Cancelada' && r.inicio <= H && r.fim >= H).map((r) => r.funcionarioId)).size, venc: l.filter((x) => x.aba === 'avencer').length, linhas: l.length, prog: DATA.ferias.filter((r) => r.situacao === 'Programada' && r.inicio >= H).length, prov: DATA.funcionarios.filter((f) => f.situacao !== 'Desligado' && !/PJ|aut[oô]nomo|Prestador/i.test(f.tipoContratacao) && temCarteira(f.tipoContratacao)).reduce((a, f) => a + salarioF(f.id) / 12 * 4 / 3, 0) }; });
  const kfe = await kp('.vdp-fer');
  ok(kfe[0][1] === String(FE.agora) && kfe[1][1] === String(FE.venc) && kfe[2][1] === String(FE.prog) && nb(kfe[3][1]) === nb(await moeda(FE.prov)), `Em férias ${FE.agora}, vencem em 60 dias ${FE.venc}, programadas ${FE.prog} e provisão = salário × 4/3 ÷ 12`);
  ok((await n('.vdp-fer .vdp-tabcard tbody tr:not(.vdp-tot)')) === FE.linhas, `${FE.linhas} períodos aquisitivos, como na tela Vencidas e a vencer`);
  ok((await n('.vdp-fer .vdp-gl')) >= 1 && (await n('.vdp-fer .vdp-bar')) >= FE.prog, 'a linha do tempo mostra as férias marcadas (barras) e o que vence sem programar');
  ok(await page.evaluate(() => { const b = document.querySelector('.sec-cab #bNovo'); return !!b && /Programar férias/.test(b.innerText); }), '"Programar férias" é o botão de sempre');
  await ir('feriasvenc', 1700);
  const nVenc = await pillNum(page, 'ferc|venc'), nAv = await pillNum(page, 'ferc|avenc');
  const FV = await page.evaluate(() => { const l = linhasFeriasVenc(); return { venc: l.filter((x) => x.aba === 'vencidas').length, av: l.filter((x) => x.aba === 'avencer').length }; });
  ok(nVenc === FV.venc && nAv === FV.av, `abas Vencidas (${FV.venc}) e A vencer (${FV.av}) = a classificação da tela de sempre`);
  await clicar('.vdp-ferc [data-vdp-pill="ferc|em"]');
  ok((await n('.vdp-ferc .vdp-tabcard tbody tr:not(.vdp-tot)')) === (await page.evaluate(() => DATA.ferias.filter((r) => r.situacao !== 'Cancelada' && r.inicio <= hoje() && r.fim >= hoje()).length)), 'aba Em férias mostra quem está de férias hoje');
  await ir('direitos', 1500);
  const nPessoas = await n('.vdp-dir .vdp-esc');
  ok(nPessoas >= 1, 'sem pessoa escolhida: cartão "Escolha o empregado" com ' + nPessoas + ' pessoas');
  await page.evaluate(() => document.querySelector('.vdp-dir .vdp-esc').click()); await page.waitForTimeout(1400);
  ok((await n('.vdp-dir .vdp-tabcard tbody tr:not(.vdp-tot)')) === (await page.evaluate(() => ASSUNTOS.length)) && /Direitos do empregado · /.test(await txt('.sec-cab h1')), 'com a pessoa escolhida: uma linha por assunto de direito, título com o nome');
  await page.evaluate(() => document.querySelector('.vdp-dir [data-vdp-ac="dir-aba"]').click()); await page.waitForTimeout(1200);
  ok((await page.evaluate(() => DIR.aba)) === (await page.evaluate(() => ASSUNTOS[0].id)), '"Ver o cálculo" abre o cálculo do assunto na tela de sempre');
  await page.evaluate(() => msAbrirAba(AREAS_MS[2].A.find((x) => x.l === 'Jornadas e horários'))); await page.waitForTimeout(1800);
  const JO = await page.evaluate(() => ({ j: CFG.jornadas.length, f: CFG.feriados.filter((x) => x.data.startsWith(hoje().slice(0, 4))).length, p1: DATA.funcionarios.filter((f) => f.situacao !== 'Desligado' && f.jornadaId === 'j1').length }));
  const jt = await page.evaluate(() => [...document.querySelectorAll('.vdp-jor .vdp-card')].map((c) => c.querySelectorAll('tbody tr').length));
  ok(jt[0] === JO.j && jt[1] === JO.f, `Jornadas (${JO.j}) e Feriados do ano (${JO.f}) = cadastro de Configurações`);
  ok(await page.evaluate((p) => [...document.querySelectorAll('.vdp-jor .vdp-card')][0].innerText.includes(String(p)), JO.p1), `Pessoas na jornada Comercial = ${JO.p1}`);
  await page.evaluate(() => msAbrirAba(AREAS_MS[3].A.find((x) => x.l === 'Tabelas de INSS e IRRF'))); await page.waitForTimeout(1800);
  const LG_ = await page.evaluate(() => ({ i: LG().inss.length, r: LG().irrf.length }));
  const lt = await page.evaluate(() => [...document.querySelectorAll('.vdp-leg .vdp-card')].slice(0, 2).map((c) => c.querySelectorAll('tbody tr').length));
  ok(lt[0] === LG_.i && lt[1] === LG_.r, `INSS (${LG_.i} faixas) e IRRF (${LG_.r}) = tabelas das configurações`);

  console.log('\n13. Alertas (lido, resolvidas na semana, lembretes) e Variações (PDF)');
  await ir('alertas', 1800);
  const w0 = await txt('.vdp-alt2 [data-vdp-res]');
  ok(w0 === '0', 'Resolvidas na semana começa em 0');
  const lidasAntes = await page.evaluate(() => Object.keys(PREFS.lidas || {}).length);
  await page.evaluate(() => document.querySelector('.vdp-alt2 [data-vdp-lido]').click()); await page.waitForTimeout(1500);
  const R1 = await page.evaluate(() => ({ lidas: Object.keys(PREFS.lidas || {}).length, res: Object.keys(PREFS.resolvidas || {}).length, doc: JSON.stringify([...window.__srv.estado.docs.entries()].find(([k]) => /data\/users\/u_DONO\/prefs/.test(k)) || '') }));
  ok(R1.lidas === lidasAntes + 1 && R1.res >= 1 && /resolvidas/.test(R1.doc), 'marcar como lido grava o "lido" de sempre e a data em "resolvidas" (campo novo, sem tocar nos antigos)');
  ok((await txt('.vdp-alt2 [data-vdp-res]')) === String(R1.res), 'o número "Resolvidas na semana" passa a ' + R1.res);
  const wa = await page.evaluate(() => document.querySelector('.sec-cab [data-vdp-wal]').href);
  ok(/^https:\/\/wa\.me\/\?text=/.test(wa) && decodeURIComponent(wa).includes('Pendências do Setor Pessoal'), '"Mandar lembretes" abre o WhatsApp (jeito de sempre do programa) com a lista de pendências');
  await ir('dpvariacoes', 1200);
  await page.evaluate(() => { APP.modo = 'local'; renderTela(); }); await page.waitForTimeout(1500);
  if (await q('.vdp-var [data-vdp-pdf]')) {
    await page.evaluate(() => { window.__pdf = null; const e0 = exportar; window.exportar = function (...a) { window.__pdf = a; }; });
    await clicar('.vdp-var [data-vdp-pdf]', 500);
    ok(await page.evaluate(() => !!window.__pdf && window.__pdf[0] === 'pdf' && window.__pdf[3].length === 6), 'botão PDF das Variações chama o gerador de PDF de sempre com as 6 linhas da tabela');
  } else ok(true, 'Variações: tela restrita a quem pode ver (conferida no teste da parte 1)');
  await ir('ficha/f01/cadastro', 1800);
  ok((await q('.vdp-fctr')) && (await txt('.vdp-fctr')).includes('Contrato e salário') && (await txt('.vdp-fctr')).includes('Admissão'), 'ficha › Contrato e salário mostra os dados do contrato e do salário');

  console.log('\n14. leitura, erros e celular');
  const banco2 = await escritas(page);
  const novos = JSON.parse(banco2).map((x) => x[0]).filter((k) => !JSON.parse(banco0).some((y) => y[0] === k) && !/^pontoEventos\//.test(k));
  const criados = JSON.parse(banco2).map((x) => x[0]).filter((k) => !JSON.parse(bancoX0).some((y) => y[0] === k) && !/^pontoEventos\//.test(k) && !/^data\/users\/u_DONO\/prefs/.test(k));
  ok(criados.length === 0, 'depois dos lançamentos do próprio teste, navegar, filtrar, pesquisar e abrir não gravou nada novo (só a preferência com o lido e a data de resolvida)' + (criados.length ? ' [' + criados.join(', ') + ']' : ''));
  ok(erros.length === 0, 'nenhum erro de página' + (erros.length ? ': ' + erros[0] : ''));
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(500);
  const sem = [];
  for (const r of ['pontoGestao', 'ponto', 'diario', 'horasExtras', 'lancar', 'producao', 'alimentacao', 'diarias', 'vales', 'afastamentos', 'folha', 'conferencia', 'quinzena', 'despesas', 'extrato', 'ferias', 'feriasvenc', 'direitos', 'pontoGestao/funcionarios']) {
    await ir(r, 1500);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    if (w.sw > w.iw + 1) sem.push(r + ' ' + w.sw);
  }
  ok(sem.length === 0, 'no celular (390 px) nenhuma tela desta parte tem rolagem lateral' + (sem.length ? ': ' + sem.join(', ') : ''));

  /* V304 (pedido do dono: "tem 2 fichas de cadastro, deixa só uma, que mostra quem está cadastrado e quem não está"):
     em Cadastros faciais aparece UMA lista; a tela de sempre continua montada, sem aparecer, e cada ação dela
     (cadastrar, refazer, termo, desativar, reativar, apagar) funciona pela lista nova, com a confirmação de sempre. */
  console.log('\nV304 · Cadastros faciais: uma lista só, situação por extenso e as ações de sempre');
  const visiveis = () => page.evaluate(() => { const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return { tabelas: [...document.querySelectorAll('#conteudo table')].filter(vis).length, indicadores: [...document.querySelectorAll('#conteudo .vdp-fk, #conteudo .resumo>div')].filter(vis).length,
      antiga: vis(document.querySelector('#conteudo>details.vdp-antigo')), montada: !!document.querySelector('#conteudo>details.vdp-antigo #pgTabRostos'), rola: document.documentElement.scrollWidth > innerWidth + 1,
      tracos: [...document.querySelectorAll('.vdp-ros tr.vdp-ros-sem td:nth-child(3), .vdp-ros tr.vdp-ros-sem td:nth-child(4), .vdp-ros tr.vdp-ros-sem td:nth-child(5)')].filter(vis).length }; });
  await ir('pontoGestao/funcionarios', 1800);
  const cel = await visiveis();
  ok(cel.tabelas === 1 && !cel.antiga && cel.montada && cel.indicadores === 3 && !cel.rola && cel.tracos === 0, `no celular (390 px): uma lista e um quadro de indicadores só; quem não tem cadastro mostra só o nome, a situação e o botão (${JSON.stringify(cel)})`);
  await page.setViewportSize({ width: 1366, height: 900 }); await ir('pontoGestao', 900); await ir('pontoGestao/funcionarios', 1800);
  const pc = await visiveis();
  ok(pc.tabelas === 1 && !pc.antiga && pc.montada && pc.indicadores === 3, `no computador: uma lista e um quadro de indicadores só; a tela de sempre continua montada, sem aparecer (${JSON.stringify(pc)})`);
  const banco = (id) => page.evaluate((id) => { const d = window.__srv.estado.docs.get('rostos/' + id); return d ? d.dados : null; }, id);
  const R0 = await page.evaluate(() => { const rs = JB_PONTO.rostos(), ids = DATA.funcionarios.filter((f) => f.situacao !== 'Desligado').map((f) => f.id); const tem = new Set(rs.map((r) => r.id));
    return { com: rs.filter((r) => r.ativo && ids.includes(r.id)).map((r) => r.id), sem: ids.filter((i) => !tem.has(i)), total: ids.length, semTermo: rs.filter((r) => !r.termo && ids.includes(r.id)).length, nomes: Object.fromEntries(DATA.funcionarios.map((f) => [f.id, f.nome])), setores: Object.fromEntries(DATA.funcionarios.map((f) => [f.id, f.setor || ''])) }; });
  const linhaDe = (id) => page.evaluate((id) => { const b = document.querySelector('.vdp-ros .vdp-tab [data-id="' + id + '"]'); const tr = b && b.closest('tr'); return tr ? tr.innerText.replace(/\s+/g, ' ').trim() : null; }, id);
  const esperaLinha = (id, re) => page.waitForFunction(([id, fonte]) => { const b = document.querySelector('.vdp-ros .vdp-tab [data-id="' + id + '"]'); const tr = b && b.closest('tr'); return !!tr && new RegExp(fonte).test(tr.innerText.replace(/\s+/g, ' ')); }, [id, re.source], { timeout: 12000 }).then(() => true, () => false);
  const menu = async (id, re) => { await page.click('.vdp-ros [data-vdp-ac="rost-mais"][data-id="' + id + '"]'); await page.waitForSelector('.dc-pop button');
    const itens = await page.evaluate(() => [...document.querySelectorAll('.dc-pop button')].map((b) => b.textContent.trim())); const i = itens.findIndex((t) => re.test(t)); if (i < 0) { await page.keyboard.press('Escape'); await page.mouse.click(5, 300); return itens; }
    await page.click('.dc-pop button[data-i="' + (await page.evaluate((fonte) => { const b = [...document.querySelectorAll('.dc-pop button')].find((x) => new RegExp(fonte).test(x.textContent)); return b.dataset.i; }, re.source)) + '"]'); return itens; };
  ok((await pillNum(page, 'rost|')) === R0.total && (await pillNum(page, 'rost|sem')) === R0.sem.length && (await pillNum(page, 'rost|com')) === R0.com.length && (await pillNum(page, 'rost|termo')) === R0.semTermo && !(await q('[data-vdp-pill="rost|des"]')),
    `filtros com a contagem: Todos ${R0.total}, Sem cadastro ${R0.sem.length}, Cadastrados ${R0.com.length}, Sem termo ${R0.semTermo}; "Desativados" só aparece quando há algum`);
  const [A, B] = R0.com, S = R0.sem[0];
  ok(/Cadastrado/.test(await linhaDe(A)) && /captura/.test(await linhaDe(A)) && /Não registrado/.test(await linhaDe(A)) && /Refazer/.test(await linhaDe(A)) && /Sem cadastro/.test(await linhaDe(S)) && /Cadastrar/.test(await linhaDe(S)),
    `cada pessoa com a situação por extenso: "${(await linhaDe(A)).slice(0, 90)}" e "${(await linhaDe(S)).slice(0, 70)}"`);
  await clicar('.vdp-ros [data-vdp-pill="rost|sem"]');
  const soSem = await linhas('.vdp-ros');
  ok(soSem.length === Math.min(30, R0.sem.length) && soSem.every((t) => /Sem cadastro/.test(t)), `filtro "Sem cadastro" mostra só quem falta cadastrar (${soSem.length} na tela)`);
  await clicar('.vdp-ros [data-vdp-pill="rost|com"]');
  const soCom = await linhas('.vdp-ros');
  ok(soCom.length === R0.com.length && soCom.every((t) => /Cadastrado/.test(t)), `filtro "Cadastrados" mostra só os ${R0.com.length} com cadastro`);
  await clicar('.vdp-ros [data-vdp-pill="rost|"]');
  if (R0.setores[S]) { await page.fill('.vdp-ros input[data-vdp-q="rost"]', R0.setores[S]); await page.waitForTimeout(700); const porSetor = await linhas('.vdp-ros');
    ok(porSetor.length >= 1 && porSetor.length < Math.min(30, R0.total) && porSetor.some((t) => t.includes(R0.nomes[S])), `a pesquisa também acha pelo setor ("${R0.setores[S]}": ${porSetor.length} pessoa(s))`);
    await page.fill('.vdp-ros input[data-vdp-q="rost"]', ''); await page.waitForTimeout(600); }
  const camTxt = await txt('.vdp-ros .vdp-ros-cam');
  ok(/Próximo cadastro: /.test(camTxt) && /7 etapas guiadas/.test(camTxt) && R0.sem.includes(await page.evaluate(() => document.querySelector('.vdp-ros .vdp-ros-cam').dataset.id)), `o quadro da câmera leva ao cadastro de quem ainda não tem ("${camTxt.slice(0, 60)}…")`);
  /* termo de ciência */
  const itA = await menu(A, /Registrar o termo/);
  await page.waitForSelector('#pzTermoOk', { timeout: 8000 }); await page.check('#pzTermoOk'); await page.waitForTimeout(800); await page.click('.modal [data-r="1"]');
  ok((await esperaLinha(A, /Assinado/)) && !!(await banco(A)).termo && itA.some((t) => /Desativar o reconhecimento/.test(t)) && itA.some((t) => /Apagar o cadastro facial/.test(t)) && !itA.some((t) => /Refazer/.test(t)),
    'menu "⋯" de quem tem cadastro: registrar o termo, desativar e apagar; o termo registrado aparece na linha e fica gravado no cadastro');
  /* desativar e reativar */
  await menu(B, /Desativar o reconhecimento/);
  await page.waitForSelector('.modal [data-r="1"]', { timeout: 8000 }); await page.click('.modal [data-r="1"]');
  const desOk = await esperaLinha(B, /Desativado.*Reativar/);
  const kDes = await kp('.vdp-ros');
  ok(desOk && (await banco(B)).ativo === false && kDes[0][1] === String(R0.com.length - 1) && kDes[1][1] === String(R0.sem.length) && kDes[2][1] === '1' && (await pillNum(page, 'rost|des')) === 1,
    `desativar pede a confirmação de sempre e a pessoa passa a "Desativado": Com cadastro ${kDes[0][1]}, Sem cadastro ${kDes[1][1]} (não muda), Desativados ${kDes[2][1]}`);
  const itB = await menu(B, /^nada$/);
  ok(itB.some((t) => /Refazer o cadastro/.test(t)) && itB.some((t) => /Reativar o reconhecimento/.test(t)), 'menu "⋯" de quem está desativado: refazer, reativar e apagar');
  await page.click('.vdp-ros [data-vdp-ac="rost-ato"][data-ato="reativar"][data-id="' + B + '"]');
  ok((await esperaLinha(B, /Cadastrado.*Refazer/)) && (await banco(B)).ativo === true, 'o botão Reativar devolve o reconhecimento, sem apagar nem refazer o cadastro');
  /* apagar */
  await menu(B, /Apagar o cadastro facial/);
  await page.waitForSelector('.modal [data-r="1"]', { timeout: 8000 }); await page.click('.modal [data-r="1"]');
  const apOk = await esperaLinha(B, /Sem cadastro.*Cadastrar/);
  const kAp = await kp('.vdp-ros');
  ok(apOk && (await banco(B)) === null && kAp[0][1] === String(R0.com.length - 1) && kAp[1][1] === String(R0.sem.length + 1) && kAp[2][1] === '0',
    `apagar pede a confirmação de sempre e a pessoa volta para "Sem cadastro": Com cadastro ${kAp[0][1]}, Sem cadastro ${kAp[1][1]}`);
  /* cadastrar: abre o mesmo cadastro (termo de ciência e câmera) da tela de sempre */
  await page.click('.vdp-ros .vdp-tab [data-vdp-ac="rost-cad"][data-id="' + S + '"]');
  const abriu = await page.waitForFunction(() => !!document.querySelector('#pzTermoOk') || !!document.querySelector('.pz-cad'), null, { timeout: 8000 }).then(() => true, () => false);
  ok(abriu, 'o botão Cadastrar abre o cadastro facial de sempre (termo de ciência e câmera)');
  if (await q('#pzTermoOk')) await page.click('.modal [data-r="0"]'); else await page.evaluate(() => JB_PONTO.fecharCadastro());
  await page.waitForTimeout(600);
  ok((await banco(S)) === null && (await banco(A)).ativo === true, 'cancelar o cadastro não grava nada; o cadastro dos outros não muda');

  await page.evaluate(() => definirVidro(false)); await page.waitForTimeout(1500);
  await ir('pontoGestao/funcionarios', 1500);
  ok(await page.evaluate(() => { const t = document.querySelector('#pgTabRostos'), r = t && t.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0 && !document.querySelector('.vdp-ros'); }), 'com a chave desligada, Cadastros faciais é a tela de sempre, com a lista dela');
  await ir('folha', 1200);
  ok(await page.evaluate(() => !document.body.classList.contains('vc-dp') && !document.querySelector('[class*="vdp-"]')), 'desligar a chave volta ao de sempre, sem peças novas');
  ok((await folhaNum()) === folhaOff, 'e os números da folha continuam iguais');
  await ctx.close();
} finally { await browser.close(); http.close(); }
async function pillNum(page, k) { return page.evaluate((x) => +document.querySelector(`[data-vdp-pill="${x}"] em`).textContent, k); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
