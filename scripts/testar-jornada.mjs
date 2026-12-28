#!/usr/bin/env node
// V280 · Controle de jornada (8h24 por dia, 42 h por semana). Programa real, banco simulado, pessoas fictícias.
// V352 · sem tolerância: todo minuto fora do horário aparece; só o desconto no salário segue o limite da CLT, art. 58, § 1º.
// O relógio do navegador fica em 01/03/2027 para o mês de fevereiro/2027 já ter terminado.
// Uso: npm install --no-save playwright && node scripts/construir.mjs && node scripts/testar-jornada.mjs   (FOTOS=pasta guarda as telas)
import { existsSync, readFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const M = '2027-02', D = (n) => M + '-' + String(n).padStart(2, '0');
const uteis = Array.from({ length: 28 }, (_, i) => D(i + 1)).filter((d) => ![0, 6].includes(new Date(d + 'T12:00').getDay()));
const nomes = { exato: 'Ana Exata', tol: 'Beto Tolerancia', atraso: 'Caio Atrasado', almoco: 'Davi Almoco', saida: 'Edu Saida', falta: 'Fabio Falta', atest: 'Gil Atestado', incomp: 'Hugo Incompleto', inter: 'Ivo Intervalo', comp: 'Joao Compensa', soma: 'Kaua Soma', folga: 'Lia Folga', ferias: 'Mara Ferias', prest: 'Nilo Prestador', prod: 'Otto Producao', exemplo: 'Paulo Exemplo' };
const N = ['07:00', '11:00', '13:00', '17:24'];
const muda = {
  tol: { [D(1)]: ['07:05', '11:00', '13:05', '17:24'], [D(2)]: ['07:04', '11:00', '13:00', '17:20'], [D(3)]: ['07:01', '11:00', '13:00', '17:24'] },
  atraso: { [D(1)]: ['07:06', '11:00', '13:00', '17:24'], [D(2)]: ['07:30', '11:00', '13:00', '17:24'], [D(3)]: ['07:10', '11:00', '13:00', '17:34'] },
  almoco: { [D(1)]: ['07:00', '11:00', '13:20', '17:24'] }, saida: { [D(1)]: ['07:00', '11:00', '13:00', '16:24'] },
  falta: { [D(3)]: null, [D(4)]: null }, atest: { [D(3)]: null }, incomp: { [D(1)]: ['07:00', '11:00', null, '17:24'], [D(2)]: ['07:00', null, null, '17:24'] },
  inter: { [D(1)]: ['07:00', '11:00', '11:40', '16:04'] }, comp: { [D(1)]: ['07:00', '11:00', '13:00', '16:54'], [D(4)]: ['07:00', '11:00', '13:00', '17:54'] },
  soma: { [D(1)]: ['07:05', '10:56', '13:05', '17:24'] }, folga: { [D(6)]: N, [D(10)]: null }, ferias: Object.fromEntries(uteis.map((d) => [d, null])), prod: { [D(3)]: null },
  exemplo: { [D(2)]: ['07:10', '11:00', '13:00', '17:24'], [D(3)]: ['07:00', '11:00', '13:24', '17:24'] },
};
const K = ['entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida'], items = {};
for (const id in nomes) for (const d of Array.from({ length: 28 }, (_, i) => D(i + 1))) {
  const t = muda[id] && d in muda[id] ? muda[id][d] : uteis.includes(d) ? N : null; if (!t) continue;
  K.forEach((k, i) => { if (!t[i]) return; const m = 'pm' + d.replace(/-/g, '') + id + '-' + k; items[m] = { id: m, funcionarioId: id, data: d, k, hora: t[i], em: new Date(d + 'T' + t[i] + ':13').toISOString(), origem: 'facial', fase: 'oficial', nsr: 1 }; });
}
const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono Teste', papel: 'admin', ativo: true }],
  ...Object.entries(nomes).map(([id, nome], i) => ['funcionarios', id, { id, nome, matricula: String(100 + i), situacao: 'Ativo', cargo: 'Ajudante', setor: i % 2 ? 'Forno' : 'Produção', admissao: '2025-01-02', tipoContratacao: id === 'prest' ? 'Prestador de serviços autônomo (pessoa física)' : 'Empregado CLT', formaRemuneracao: id === 'prod' ? 'Por produção' : 'Mensal fixo' }]),
  ...Object.keys(nomes).filter((x) => x !== 'prod').map((id) => ['sensivel', id, { id, salario: 2100 }]),
  ['ferias', 'fe1', { id: 'fe1', funcionarioId: 'ferias', inicio: D(1), dias: 28, fim: D(28), situacao: 'Em gozo' }],
  ['config', 'empresa', { pontoFacial: { fase: 'oficial' }, empresa: { razao: 'Cerâmica Teste', cidade: 'Teste' } }],
  ['pontoMarcacoes', M + '-s0', { chave: M + '-s0', items }],
  ['jorCfg', 'cfg', { id: 'cfg', inicio: '2027-01-04', horarios: [{ id: 'h1', desde: '2026-12-16', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', func: '', setor: '' }], isentos: [], feriados: [{ data: D(12), nome: 'Feriado de teste' }] }]];
delete items['x']; for (const id in nomes) for (const k of K) delete items['pm' + D(12).replace(/-/g, '') + id + '-' + k];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[(p.match(/\.[a-z]+$/) || [''])[0]] || 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;
let falhas = 0, total = 0; const ok = (c, m, x) => { total++; console.log('  ' + (c ? '✔' : '✘') + ' ' + m + (c ? '' : '  → ' + JSON.stringify(x))); if (!c) falhas++; };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, timezoneId: 'America/Fortaleza' }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(), erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('console', (m) => { if (/jornada/i.test(m.text()) && m.type() === 'error') erros.push(m.text()); });
  await page.clock.setFixedTime(new Date('2027-03-01T10:00:00-03:00'));
  await page.addInitScript(({ codigo, docs }) => { const srv = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')')({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: 'Dono' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) }; }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html'); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado && DATA.funcionarios.length > 10 && DATA.jorCfg.length, null, { timeout: 60000 });
  const dia = (f, d) => page.evaluate(([f, d]) => { const { f: _, ajs, ...x } = JB_JORNADA.dia(F(f), d); return x; }, [f, d]);
  const sem = (f, d) => page.evaluate(([f, d]) => { const { f: _, ds, ...x } = JB_JORNADA.semana(F(f), d); return x; }, [f, d]);
  const its = (f) => page.evaluate((f) => JB_JORNADA.itensDesconto(F(f), '2027-02').map(({ f: _, ...i }) => i), f);
  const aj = (r) => page.evaluate((r) => JB_JORNADA.salvarAjuste(r), r), dec = (...a) => page.evaluate((a) => JB_JORNADA.decidir(...a), a), folha = (f) => page.evaluate((f) => { const i = itemFolha(F(f), '2027-02', { descontarAtrasos: true }); return { faltas: i.descFaltas, atrasos: i.descAtrasos, total: i.total }; }, f);
  let x, y;
  console.log('Cálculo do dia e da semana');
  x = await dia('exato', D(1)); ok(x.prev === 504 && x.trab === 504 && x.bruto === 0 && x.cumpriu, 'jornada de exatamente 8h24: cumprida, déficit 0', x);
  x = await sem('exato', D(1)); ok(x.previstoTotal === 2520 && x.trab === 2520 && x.cumpriu42 && x.pct === 100, 'semana de exatamente 42 h: cumprida, 100%', x);
  x = await dia('tol', D(1)); y = await dia('tol', D(2)); ok(x.bruto === 10 && x.falt === 10 && x.atr === 10 && !x.cumpriu && x.sit === 'Faltaram 10 min' && y.falt === 8 && y.atr === 4 && y.sai === 4 && !y.cumpriu, 'V352 · sem tolerância: 5 + 5 e 4 + 4 min aparecem inteiros e o dia não conta como cumprido', [x, y]);
  ok(x.desc === 0 && y.desc === 0 && !(await its('tol')).length, 'V352 · até 5 min por batida e 10 no dia: nada vai para a lista de descontos (CLT, art. 58, § 1º)', [x.desc, y.desc]);
  x = await dia('tol', D(3)); ok(x.bruto === 1 && x.falt === 1 && x.atr === 1 && x.desc === 0 && !x.cumpriu && x.sit === 'Faltaram 1 min', 'V352 · bateu 07:01: aparece com 1 minuto de atraso, sem desconto', x);
  x = await sem('tol', D(1)); ok(x.atr === 15 && x.sai === 4 && x.bruto === 19 && x.desc === 0 && !x.cumpriu42 && !x.ok, 'V352 · na semana, 15 min de atraso e 4 de saída antecipada; não cumpriu as 42 h; nada a descontar', x);
  x = await dia('atraso', D(1)); y = await dia('atraso', D(2)); ok(x.desc === 6 && y.desc === 30 && y.atr === 30, 'atraso acima da tolerância: 6 min e 30 min, por inteiro', [x, y]);
  x = await dia('soma', D(1)); ok(x.bruto === 14 && x.falt === 14 && x.desc === 14, 'três diferenças de até 5 min que somam 14: passa dos 10 do dia', x);
  x = await dia('atraso', D(3)); ok(x.dev.e === 10 && x.desc === 0, 'atrasou 10 min e saiu 10 min depois: cumpriu as 8h24, nada a descontar', x);
  x = await dia('almoco', D(1)); ok(x.dev.ib === 20 && x.atr === 20 && x.inc.length === 1, 'retorno atrasado do almoço: 20 min e aviso de almoço excedido', x);
  x = await dia('saida', D(1)); ok(x.sai === 60 && x.atr === 0 && x.trab === 444, 'saída antecipada de 1 h: trabalhou 7h24', x);
  x = await dia('falta', D(3)); ok(x.falta && x.desc === 504 && x.trab === 0, 'falta injustificada: 8h24', x);
  x = await dia('incomp', D(1)); y = await dia('incomp', D(2)); ok(x.incompleto && x.desc === 0 && x.pend.length === 1 && y.incompleto && y.desc === 0, 'marcação incompleta: vira pendência, sem desconto', [x, y]);
  x = await dia('inter', D(1)); ok(x.inter === 40 && /menos que 1 hora/.test(x.inc.join()), 'almoço de 40 min: aviso de intervalo menor que 1 hora', x);
  x = await dia('exato', D(12)); ok(x.prev === 0 && x.desc === 0 && /Feriado/.test(x.sit), 'feriado não gera falta', x);
  ok(await page.evaluate(() => JB_JORNADA.feriado('2027-03-26') === 'Sexta-feira Santa' && JB_JORNADA.feriado('2027-04-21') && !JB_JORNADA.feriado('2027-02-09')), 'feriados nacionais reconhecidos (Sexta-feira Santa de 2027 em 26/03)');
  x = await dia('exato', D(6)); y = await dia('exato', D(7)); ok(x.prev === 0 && y.prev === 0 && !x.desc && !y.desc, 'sábado e domingo não geram falta', [x, y]);
  x = await dia('folga', D(6)); ok(x.exced === 504 && x.pend.length === 1 && x.desc === 0, 'trabalho no sábado: tempo guardado e enviado para conferência', x);
  x = await dia('ferias', D(3)); ok(x.sit === 'Férias' && x.desc === 0, 'férias lançadas no DP não geram falta', x);
  x = await sem('exemplo', D(1)); ok(x.trab === 2486 && x.bruto === 34 && x.desc === 34, 'exemplo do pedido: 41h26 na semana, déficit de 34 min', x);
  x = await sem('comp', D(1)); ok(x.bruto === 30 && x.desc === 30 && x.exced === 30, 'sobra de 30 min num dia NÃO apaga sozinha a falta de 30 min de outro', x);
  console.log('Justificativas e compensação');
  ok((await aj({ funcionarioId: 'atest', tipo: 'atestado', data: D(3), motivo: 'Atestado entregue' })) === '' && !(await dia('atest', D(3))).desc && !(await its('atest')).length, 'atestado médico: sem falta e sem desconto');
  ok((await aj({ funcionarioId: 'folga', tipo: 'folga', data: D(10), motivo: 'Folga combinada' })) === '' && !(await dia('folga', D(10))).desc, 'folga autorizada: sem desconto');
  ok(/acordo/i.test(await aj({ funcionarioId: 'comp', tipo: 'compensacao', data: D(1), dataComp: D(4), min: 30, motivo: 'Compensou' })), 'compensação sem acordo é recusada');
  ok(/só há/.test(await aj({ funcionarioId: 'comp', tipo: 'compensacao', data: D(1), dataComp: D(5), min: 30, acordo: 'Acordo ou convenção coletiva', motivo: 'Compensou' })), 'compensação com dia sem sobra é recusada');
  ok((await aj({ funcionarioId: 'comp', tipo: 'compensacao', data: D(1), dataComp: D(4), min: 30, acordo: 'Acordo individual escrito (mesmo mês)', motivo: 'Compensou' })) === '' && (await dia('comp', D(1))).desc === 0, 'compensação autorizada: zera o desconto');
  ok(/só (há|tem)/.test(await aj({ funcionarioId: 'comp', tipo: 'compensacao', data: D(2), dataComp: D(4), min: 30, acordo: 'Acordo ou convenção coletiva', motivo: 'De novo' })), 'a mesma sobra não compensa duas vezes');
  ok(/já existe/.test(await aj({ funcionarioId: 'incomp', tipo: 'esquecimento', data: D(1), marcas: { entrada: '06:50' }, motivo: 'troca' })), 'marcação original não pode ser trocada');
  ok((await aj({ funcionarioId: 'incomp', tipo: 'esquecimento', data: D(1), marcas: { retornoIntervalo: '13:00' }, motivo: 'Esqueceu' })) === '' && (await dia('incomp', D(1))).trab === 504, 'esquecimento de marcação: completa o dia e a original fica');
  console.log('Descontos, folha e fechamento');
  x = await folha('falta'); ok(x.faltas === 0 && x.atrasos === 0, 'sem aprovação, a folha não desconta nada', x);
  x = await its('falta'); ok(x.length === 3 && x.filter((i) => i.tipo === 'dsr').length === 1 && x.every((i) => i.valor === 70), 'duas faltas na mesma semana: 2 dias (R$ 70,00 cada) e UM descanso semanal sugerido', x);
  x = await its('atraso'); ok(x.find((i) => i.min === 30).valor === 5, 'atraso de 30 min: R$ 2.100 ÷ 210 ÷ 2 = R$ 5,00', x);
  x = await its('prod'); ok(x.length && x.every((i) => i.semFixo), 'quem recebe por produção não tem desconto de salário', x);
  ok(/não pode passar/.test(await dec('falta-' + D(3), 'Aprovado', 90, '')), 'valor maior que o calculado é recusado');
  ok((await dec('falta-' + D(3), 'Aprovado', 70, '')) === '' && (await dec('falta-' + D(3), 'Aprovado', 70, '')) === '', 'aprovar duas vezes o mesmo desconto…');
  x = await folha('falta'); ok(x.faltas === 70, '…desconta uma vez só: R$ 70,00', x);
  await dec('dsr-falta-' + D(1), 'Aprovado', 70, ''); x = await folha('falta'); y = await page.evaluate(() => holerite('falta', '2027-02', { descontarAtrasos: true }).descontos.filter((i) => /^50/.test(i.cod)).map((i) => [i.cod, i.v]));
  ok(x.faltas === 140 && x.total === 1960 && JSON.stringify(y) === '[["501",70],["503",70]]', 'folha e holerite iguais: falta 70 + descanso 70, total 1.960', [x, y]);
  ok(/por que/.test(await dec('falta-' + D(4), 'Dispensado', 0, '')), 'dispensar exige motivo');
  await aj({ funcionarioId: 'falta', tipo: 'atestado', data: D(3), motivo: 'Chegou depois' }); x = await folha('falta'); ok(x.faltas === 70, 'atestado entregue depois: o desconto aprovado do dia sai da folha sozinho (fica só o descanso)', x);
  ok(/Ainda há/.test(await page.evaluate(() => JB_JORNADA.fecharMes('2027-02'))), 'não fecha o mês com pendência');
  ok((await dia('exato', '2026-12-10')).desc === 0 && (await page.evaluate(() => JB_JORNADA.folha('exato', '2026-11'))) === null, 'antes do início do controle: sem falta, e a folha antiga segue a regra antiga');
  console.log('Telas');
  const poe = (u, v) => page.evaluate(([u, v]) => { const e = document.querySelector('#jnCorpo [data-u="' + u + '"]'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [u, v]);   // o programa mostra o calendário compacto por cima do campo
  const ir = async (a) => { await page.evaluate((a) => { location.hash = '#/jornada/' + a; }, a); await page.waitForTimeout(900); };
  const estado = () => page.evaluate(() => ({ t: (document.querySelector('#jnCorpo') || {}).innerText || '', sobra: document.documentElement.scrollWidth - innerWidth, erro: /Não foi possível montar/.test(document.body.innerText) }));
  await page.evaluate(() => { location.hash = '#/jornada/espelho'; }); await page.waitForTimeout(500);
  for (const [vp, nome] of [[{ width: 1360, height: 900 }, 'pc'], [{ width: 390, height: 844 }, 'cel'], [{ width: 1360, height: 900 }, 'vidro']]) { await page.setViewportSize(vp); if (nome === 'vidro') await page.evaluate(() => { APARENCIA = { ...(APARENCIA || {}), versao: { ...((APARENCIA || {}).versao || {}) } }; document.documentElement.classList.add('vis-vc'); JB_VIDRO_DP.vestir(); });
    for (const a of ['painel', 'semana', 'espelho', 'ajustes', 'descontos', 'fechamento', 'relatorios', 'horarios']) { await ir(a);
      if (a === 'painel') { await poe('dia', D(3)); await page.waitForTimeout(500); await page.click('[data-a="kpi"][data-id="ausentes"]'); await page.waitForTimeout(400); }
      if (a === 'semana') { for (let i = 0; i < 8 && !(await estado()).t.includes('01/02/2027'); i++) { await page.click('[data-a="semAnt"]'); await page.waitForTimeout(150); } }
      if (['ajustes', 'descontos', 'fechamento'].includes(a)) { await poe('mes', M); await page.waitForTimeout(400); }
      if (['espelho', 'relatorios'].includes(a)) { await poe('de', D(1)); await page.waitForTimeout(400); await poe('ate', D(28)); await page.waitForTimeout(500); }
      if (a === 'espelho') { await poe('func', 'exemplo'); await page.waitForTimeout(400); }
      const e = await estado(); ok(e.t.length > 60 && !e.erro && e.sobra <= 1, 'tela ' + a + ({ pc: ' no computador', cel: ' no celular', vidro: ' no Vidro claro' })[nome], { ...e, t: e.t.slice(0, 80) }); if (FOTOS) await page.screenshot({ path: join(FOTOS, nome + '-' + a + '.png'), fullPage: false }); } }
  await page.setViewportSize({ width: 1360, height: 900 }); await ir('painel'); ok((await page.$$('.jn-kp7 [data-a="kpi"]')).length === 7 && (await page.$$('.jn-mais [data-a="kpi"]')).length === 6, 'painel com os 7 indicadores principais e 6 na linha menor (V326), todos abrindo a lista');
  x = await page.evaluate((M) => JB_JORNADA.relatorios.map((k) => { const r = JB_JORNADA.relatorio(k, { mes: M, func: '', setor: '', busca: '', de: '', ate: '' }); return [k, r.cols.length, r.rows.length]; }), M); ok(x.length === 13 && x.every((r) => r[1] > 3 && r[2] > 0), 'os 13 relatórios têm linhas (V326: mais a presença de quem está fora do controle): ' + x.map((r) => r[0] + ' ' + r[2]).join(', '), x);
  x = await page.evaluate((M) => { const r = JB_JORNADA.relatorio('espelho', { mes: M, func: 'exemplo' }); const d = exportar('pdf', 'x', r.cols, r.rows, r.titulo, { devolver: true }); return !!(d && d.blocos.length); }, M); ok(x, 'espelho monta o documento do PDF');
  console.log('V352 · sem tolerância nas telas, nos relatórios e nos avisos');
  await ir('painel'); await poe('dia', D(3)); await page.waitForTimeout(500); await page.click('[data-a="kpi"][data-id="atrasados"]'); await page.waitForTimeout(400); x = (await estado()).t;
  ok(/Beto Tolerancia/.test(x) && /Atraso de 1 min na entrada/.test(x) && !/toler[âa]ncia\b/i.test(x.replace(/Beto Tolerancia/g, '')) && !/mais de 5/.test(x), 'painel: quem bateu 07:01 está em Atrasados, com "Atraso de 1 min na entrada"', x.slice(0, 900));
  x = await page.evaluate((D) => { const g = (k) => JB_JORNADA.relatorio(k, { mes: '2027-02', func: 'tol', setor: '', busca: '', de: '', ate: '' }).rows.find((r) => r.data === D); return [g('atrasos'), g('diaria'), g('espelho'), g('saidas')]; }, D(3));
  ok(x[0] && x[0].e === 1 && x[0].atr === 0 && x[1].ok === 'Não' && x[2].atr === 1 && x[2].desc === 0 && /Atraso de 1 min na entrada/.test(x[2].just) && !x[3], 'relatórios: 1 min de atraso, 0 descontável, jornada não cumprida e o motivo no espelho', x);
  x = await page.evaluate((D) => JB_JORNADA.relatorio('saidas', { mes: '2027-02', func: 'tol' }).rows.find((r) => r.data === D), D(2)); ok(x && x.s === 4 && x.sai === 0, 'relatório de saídas antecipadas: 4 min aparecem, 0 descontável', x);
  await ir('horarios'); x = (await estado()).t; ok(/Sem tolerância/.test(x) && /art\. 58/.test(x), 'as regras dizem que não há tolerância e que o desconto segue a CLT', x.slice(-900));
  x = await page.evaluate(() => { const ant = DATA.diario, r = (id, data, entrada) => ({ id, funcionarioId: 'exato', data, tipo: 'Presença normal', entrada, saidaIntervalo: '11:00', retornoIntervalo: '13:00', saida: '17:24', setor: 'Produção' });
    const f = F('exato'), a0 = [f.entrada, f.saida, f.intervalo]; f.entrada = '07:00'; f.saida = '17:24'; f.intervalo = 120; DATA.diario = [...ant, r('dd1', '2026-12-28', '07:03'), r('dd2', '2026-12-29', '07:20'), r('dd3', '2026-11-10', '07:03')];
    const c = ['dd1', 'dd2', 'dd3'].map((i) => { const y = calcDia(DATA.diario.find((q) => q.id === i)); return [y.atraso, y.atrasoLegal]; }), e = extratoMes('exato', '2026-12', { descontarAtrasos: true }), i = itemFolha(f, '2026-12', { descontarAtrasos: true });
    DATA.diario = ant; [f.entrada, f.saida, f.intervalo] = a0; return { c, min: e.atrasoMin, desc: e.atrasoDesc, folha: i.descAtrasos, vh: e.vh }; });
  ok(JSON.stringify(x.c) === '[[3,0],[20,20],[0,0]]', 'Gestão do ponto e Diário: 07:03 mostra 3 min desde o horário novo (16/12/2026); meses antigos ficam como estavam', x);
  ok(x.min === 23 && x.desc === 20 && Math.abs(x.folha - Math.round(20 / 60 * x.vh * 100) / 100) < 0.011, 'folha de mês sem o controle: mostra 23 min e desconta só os 20 que a lei deixa', x);
  console.log('Fechamento do mês');
  x = await page.evaluate(async () => { const m = '2027-02', o = []; for (const f of DATA.funcionarios) { for (let i = 1; i <= 28; i++) { const d = m + '-' + String(i).padStart(2, '0'); if (ehPrestador(f.tipoContratacao)) continue; const x = JB_JORNADA.dia(f, d); if (x.pend.length) o.push(await JB_JORNADA.salvarAjuste(x.incompleto ? { funcionarioId: f.id, tipo: 'justificada', data: d, motivo: 'Conferido no teste' } : { funcionarioId: f.id, tipo: 'conferido', data: d, motivo: 'Conferido no teste' })); }
      for (const i of JB_JORNADA.itensDesconto(f, m)) if (i.st !== 'Aprovado' && !i.semFixo) o.push(await JB_JORNADA.decidir(i.id, 'Dispensado', 0, 'Dispensado no teste')); } return [o.filter(Boolean), await JB_JORNADA.fecharMes(m)]; });
  ok(!x[0].length && x[1] === '', 'com tudo conferido e decidido, o mês fecha', x);
  ok(/fechado/.test(await dec('falta-' + D(4), 'Aprovado', 70, '')) && /fechado/.test(await aj({ funcionarioId: 'saida', tipo: 'atestado', data: D(1), motivo: 'tarde demais' })), 'mês fechado: não aceita novo desconto nem ajuste');
  x = await folha('falta'); ok(x.faltas === 70, 'a folha usa os descontos travados no fechamento', x);
  ok((await page.evaluate(() => JB_JORNADA.reabrirMes('2027-02', 'teste'))) === '' && !(await page.evaluate(() => JB_JORNADA.fechado('2027-02'))), 'reabrir funciona e fica registrado');
  x = await page.evaluate(() => { const p = APP.papel; APP.papel = 'consulta'; const a = pode('jornada'); APP.papel = 'financeiro'; const b = [pode('jornada'), pode('jornada', 'e')]; APP.papel = p; return [a, ...b]; }); ok(JSON.stringify(x) === '[false,true,false]', 'permissões: consulta não vê; financeiro vê e não altera', x);
  x = await page.evaluate(() => [JB_JORNADA.erroHorario({ e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', desde: '2027-03-01' }), JB_JORNADA.erroHorario({ e: '07:00', ia: '11:30', ib: '13:00', s: '16:54', desde: '2027-03-01' }), JB_JORNADA.erroHorario({ e: '07:00', ia: '11:00', ib: '13:00', s: '17:00', desde: '2027-03-01' })]); ok(x[0] === '' && x[1] === '' && /8h24/.test(x[2]), 'horário só é aceito quando dá exatamente 8h24', x);
  ok((await page.evaluate(() => Object.keys(window.__srv.estado.docs.get('pontoMarcacoes/2027-02-s0').dados.items).length)) === Object.keys(items).length, 'as marcações originais continuam todas iguais');
  ok(!erros.length, 'nenhum erro de programa', erros);
} catch (e) { ok(false, 'erro no teste: ' + (e.stack || e)); }
await browser.close(); http.close(); console.log((falhas ? falhas + ' falha(s) em ' : 'Controle de jornada: tudo certo, ') + total + ' conferências'); process.exit(falhas ? 1 : 0);
