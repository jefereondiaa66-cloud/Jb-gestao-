#!/usr/bin/env node
// V320 · Aprimoramento do controle de ponto e jornada (prompt do dono de 23/12/2026), etapas 2 a 4:
//   cartão das 4 batidas (sugestão pela hora, aviso do que falta, recusa explicada), quem não tem rosto vira pendência,
//   correção do tipo da marcação num passo só, pendências numa área só, conferência em lote e fechamento explicado.
// Programa real (saida/claude.html e dist/ponto.html), banco simulado e pessoas FICTÍCIAS: nada é lido nem gravado no banco de verdade.
// Uso: npm install --no-save playwright && node scripts/construir.mjs && node scripts/testar-ponto-v320.mjs   (FOTOS=pasta guarda as telas)
import { existsSync, readFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });

/* ---------- pessoas e batidas de exemplo. "Hoje" é sexta-feira, 15/01/2027, 12:10 ---------- */
const AGORA = '2027-01-15T12:10:00-03:00', HOJE = '2027-01-15', M = '2027-01';
const dias = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'];
const P = [['alice', 'Alice Monteiro Lopes', 'Produção'], ['caio', 'Caio Barros Teixeira', 'Produção'], ['debora', 'Débora Nunes Prado', 'Administrativo'], ['fabio', 'Fábio Rezende Moura', 'Manutenção'],
  ['helena', 'Helena Duarte Sales', 'Pátio e expedição'], ['ivo', 'Ivo Campos Neri', 'Produção'], ['larissa', 'Larissa Meireles Paz', 'Pátio e expedição'], ['murilo', 'Murilo Antunes Farias', 'Produção'],
  ['olivia', 'Olívia Brandão Luz', 'Administrativo'], ['renato', 'Renato Queiroz Maia', 'Manutenção'], ['silvia', 'Sílvia Tavares Rocha', 'Pátio e expedição']];
const N = ['07:00', '11:00', '13:00', '17:24'];
const muda = {
  alice: { '2027-01-06': ['07:00', '13:02', null, '17:25'] },                       // esqueceu a saída para o almoço; a volta entrou como "saída para o almoço"
  caio: { '2027-01-05': ['07:30', '11:00', '13:00', '17:24'] },                      // atraso de 30 min
  debora: { '2027-01-06': null },                                                    // falta (tem rosto)
  helena: { '2027-01-08': ['06:59', '11:02', '12:58', null] },                       // faltou marcar a saída
  ivo: { '2027-01-11': ['06:40', '11:00', '13:00', '17:24'], '2027-01-12': ['06:30', '11:00', '13:00', '17:24'] },   // tempo a mais em dois dias
  larissa: { '2027-01-13': ['07:00', '13:00', '11:00', '17:24'] },                   // os dois tipos do almoço trocados (fora de ordem)
  olivia: { '2027-01-07': null },                                                    // falta; refez o cadastro do rosto em 12/01
  renato: Object.fromEntries(dias.slice(0, 5).map((d) => [d, null])),                // o rosto só foi cadastrado em 08/01; marca desde 11/01
  silvia: Object.fromEntries(dias.map((d) => [d, null])),                            // nunca teve rosto cadastrado e não tem marcação
};
const hoje = { alice: ['06:58', '11:02'], caio: ['07:25', '11:00'], debora: ['07:00'], fabio: ['06:57'], helena: ['07:01', '11:03'], ivo: ['06:59', '11:01'], larissa: ['07:02'], murilo: ['07:00'], olivia: [], renato: ['06:58'], silvia: [] };
const K = ['entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida'], items = {};
const poe = (id, d, t, ex = {}) => K.forEach((k, i) => { if (!t[i]) return; const m = 'pm' + d.replace(/-/g, '') + id + '-' + k; items[m] = { id: m, funcionarioId: id, data: d, k, hora: t[i], em: new Date(d + 'T' + t[i] + ':13-03:00').toISOString(), origem: 'facial', fase: 'oficial', nsr: 1, ...ex }; });
P.forEach(([id]) => { dias.forEach((d) => { const t = muda[id] && d in muda[id] ? muda[id][d] : N; if (t) poe(id, d, t); }); poe(id, HOJE, hoje[id] || []); });
poe('caio', '2027-01-09', ['07:00', '11:00', null, null]);                           // marcação num sábado
items['pm20270114helena-entrada-2'] = { id: 'pm20270114helena-entrada-2', funcionarioId: 'helena', data: '2027-01-14', k: 'entrada', hora: '07:01', em: '2027-01-14T10:01:40.000Z', origem: 'facial', fase: 'oficial', nsr: 2, rep: true };   // repetida por outro aparelho
items['pm20270114murilo-saida'] = { ...items['pm20270114murilo-saida'], origem: 'manual', motivo: 'nao_reconheceu' };                                                                                               // registro sem reconhecimento
poe('tomas', '2027-01-13', ['06:02', null, null, '15:10']); poe('tomas', '2027-01-14', ['06:00', null, null, '15:02']);   // prestador: só presença
const rosto = (id, i, em) => ['rostos', id, { id, funcionarioId: id, ativo: true, modelo: 'face-api 1.7.15', cods: [0, 1, 2].map((k) => Buffer.from(Int16Array.from({ length: 128 }, (_, n) => Math.round(Math.sin((i + 1) * 7.3 + n * (k + 1.7)) * 2600)).buffer).toString('base64')), termo: { em, por: 'u_DONO' }, cadastradoEm: em, cadastradoPor: 'u_DONO' }];
const DOCS = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Responsável pelo DP', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { dono: 'u_DONO', vidroTodos: true }],
  ...P.map(([id, nome, setor], i) => ['funcionarios', id, { id, nome, matricula: String(101 + i).padStart(4, '0'), situacao: 'Ativo', cargo: 'Serviços Gerais', setor, admissao: '2025-03-03', tipoContratacao: 'Empregado CLT', formaRemuneracao: 'Mensal fixo', entrada: id === 'debora' ? '08:00' : '07:00', saida: id === 'debora' ? '18:00' : '17:24', intervalo: 120 }]),
  ['funcionarios', 'tomas', { id: 'tomas', nome: 'Tomás Figueira Lins', matricula: '0190', situacao: 'Ativo', cargo: 'Forneiro', setor: 'Fornos', admissao: '2026-06-01', tipoContratacao: 'Prestador de serviços autônomo (pessoa física)', formaRemuneracao: 'Por produção' }],
  ...P.map(([id]) => ['sensivel', id, { id, salario: 2100 }]),
  ['config', 'empresa', { pontoFacial: { fase: 'oficial' }, empresa: { razao: 'Cerâmica Exemplo Ltda', cidade: 'Exemplo' } }],
  ['pontoMarcacoes', M + '-s0', { chave: M + '-s0', items }],
  ['pontoEventos', M + '-s0', { chave: M + '-s0', items: {
    ev1: { id: 'ev1', ts: '2027-01-08T18:00:00.000Z', uid: 'u_DONO', tipo: 'admin', acao: 'biometria_cadastrada', funcionarioId: 'renato', txt: 'Cadastro facial feito' },
    ev2: { id: 'ev2', ts: '2027-01-12T12:00:00.000Z', uid: 'u_DONO', tipo: 'admin', acao: 'biometria_atualizada', funcionarioId: 'olivia', txt: 'Cadastro facial atualizado' } } }],
  ...P.filter(([id]) => id !== 'silvia').map(([id], i) => rosto(id, i, id === 'renato' ? '2027-01-08T18:00:00.000Z' : id === 'olivia' ? '2027-01-12T12:00:00.000Z' : '2026-12-28T12:00:00.000Z')),
  ['jorCfg', 'cfg', { id: 'cfg', inicio: '2027-01-04', horarios: [{ id: 'geral-20261216', desde: '2026-12-16', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', func: '', setor: '' }], isentos: [], feriados: [] }]];
const norma = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, Object.keys(o[k]).sort().map((q) => [q, o[k][q]])]));
const ORIGINAIS = norma(JSON.parse(JSON.stringify(items)));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[(p.match(/\.[a-z]+$/) || [''])[0]] || 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;
let falhas = 0, total = 0; const ok = (c, m, x) => { total++; console.log('  ' + (c ? '✔' : '✘') + ' ' + m + (c ? '' : '  → ' + JSON.stringify(x))); if (!c) falhas++; };
const browser = await chromium.launch({ args: ['--lang=pt-BR'] });
const errosTodos = [];
async function abrir(cel, opc = {}) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'America/Fortaleza', locale: 'pt-BR' } : { viewport: { width: 1280, height: 900 }, timezoneId: 'America/Fortaleza', locale: 'pt-BR' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.on('pageerror', (e) => errosTodos.push((cel ? 'celular: ' : 'computador: ') + e.message));
  await page.clock.setFixedTime(new Date(opc.agora || AGORA));
  let docs = JSON.parse(JSON.stringify(DOCS)); if (opc.docs) docs = opc.docs(docs) || docs;
  await page.addInitScript(({ codigo, docs }) => { const srv = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')')({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Responsável pelo DP', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: 'Responsável pelo DP' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) }; }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html'); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado && DATA.funcionarios.length > 5 && DATA.jorCfg.length && JB_PONTO.rostosProntos(), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const ir = async (h, espera = 800) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(espera); await page.evaluate(() => window.scrollTo(0, 0)); };
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + (cel ? '-celular' : '-computador') + '.png'), fullPage: true }); };
  const dia = (f, d) => page.evaluate(([f, d]) => { const x = JB_JORNADA.dia(F(f), d); return { sit: x.sit, n: x.n, m: x.m, og: x.og, falta: !!x.falta, desc: x.desc, trab: x.trab, pend: x.pend, pc: x.pc, semRosto: !!x.semRosto, abonado: !!x.abonado, presenca: !!x.presenca, incompleto: !!x.incompleto, corr: x.corr, bruta: x.bruta, ausenteAgora: !!x.ausenteAgora, cumpriu: !!x.cumpriu }; }, [f, d]);
  const aj = (r) => page.evaluate((r) => JB_JORNADA.salvarAjuste(r), r);
  const tipo = (f, d, tr, mot) => page.evaluate(([f, d, tr, mot]) => JB_JORNADA.corrigirTipo(f, d, tr, mot), [f, d, tr, mot]);
  const pend = () => page.evaluate((M) => { const l = JB_JORNADA.pendencias(M), o = { total: l.length }; for (const p of l) o[p.c] = (o[p.c] || 0) + 1; return o; }, M);
  const semSobra = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1);
  return { page, ctx, ir, foto, dia, aj, tipo, pend, semSobra };
}

try {
  /* ====================== 1. o motor: quem não tem rosto, falta confirmada, presença confirmada ====================== */
  console.log('Quem não tem rosto cadastrado');
  const A = await abrir(false); let x, y;
  x = await A.dia('silvia', '2027-01-05'); ok(x.semRosto && !x.falta && x.desc === 0 && x.pend.length === 1 && x.pc[0] === 'rosto' && /Sem cadastro facial/.test(x.sit), 'sem rosto e sem marcação: não vira falta nem desconto, vira pendência "Sem cadastro facial"', x);
  x = await A.page.evaluate(() => JB_JORNADA.itensDesconto(F('silvia'), '2027-01').length); ok(x === 0, 'nenhum desconto é sugerido para quem não tinha rosto', x);
  x = await A.dia('silvia', HOJE); ok(x.semRosto && !x.ausenteAgora && x.sit === 'Sem cadastro facial' && !x.pend.length, 'hoje, quem não tem rosto aparece como "Sem cadastro facial" (não como ausente)', x);
  x = await A.dia('debora', '2027-01-06'); ok(x.falta && x.desc === 504 && !x.semRosto, 'quem tem rosto e não marcou continua como falta a decidir', x);
  x = await A.dia('olivia', '2027-01-07'); ok(x.falta && !x.semRosto, 'quem refez o cadastro depois (a data do cadastro mudou) já tinha rosto: vale a marcação facial mais antiga', x);
  x = await A.dia('renato', '2027-01-06'); y = await A.dia('renato', '2027-01-08'); ok(x.semRosto && y.semRosto && !x.falta && !y.falta, 'rosto cadastrado em 08/01: os dias antes, e o próprio dia do cadastro, ficam como pendência', [x, y]);
  x = await A.dia('renato', '2027-01-11'); ok(!x.semRosto && x.n === 4 && x.cumpriu, 'depois do cadastro, a jornada dele conta normalmente', x);
  x = await A.pend(); ok(x.total === 20 && x.rosto === 14 && x.marc === 2 && x.mais === 2 && x.ordem === 1 && x.folga === 1, 'as pendências do mês saem separadas por tipo: 14 sem rosto, 2 falta de marcação, 2 tempo a mais, 1 fora de ordem, 1 dia sem jornada', x);
  x = await A.page.evaluate((M) => { const c = JB_JORNADA.conferenciaMes(M); return [c.pend, JB_JORNADA.pendencias(M).length, JB_JORNADA.relatorio('inconsistencias', { mes: M, func: '', setor: '', busca: '', de: '', ate: '' }).rows.filter((r) => /conferir|Faltou|fora de ordem|sem jornada|rosto/.test(r.oq)).length]; }, M);
  ok(x[0] === 20 && x[1] === 20 && x[2] === 20, 'o mesmo número na aba Pendências, no Fechamento e no relatório de inconsistências', x);
  // os outros perfis não recebem os cadastros de rosto: o resultado tem de ser o mesmo, pelos atos registrados e pelas marcações faciais
  x = await A.page.evaluate(() => { const o = JB_PONTO.rostosProntos; JB_PONTO.rostosProntos = () => false; const d = (f, i) => { const x = JB_JORNADA.dia(F(f), i); return [!!x.semRosto, !!x.falta]; };
    const r = [d('silvia', '2027-01-05'), d('renato', '2027-01-06'), d('renato', '2027-01-08'), d('olivia', '2027-01-07'), d('debora', '2027-01-06'), JB_JORNADA.pendencias('2027-01').length]; JB_PONTO.rostosProntos = o; return r; });
  ok(JSON.stringify(x) === '[[true,false],[true,false],[true,false],[false,true],[false,true],20]', 'perfil que não recebe os cadastros de rosto chega ao mesmo resultado (sem dado biométrico)', x);

  console.log('Presença confirmada e falta confirmada pelo DP');
  ok(/já existe marcação/.test(await A.aj({ funcionarioId: 'helena', tipo: 'presenca', data: '2027-01-08', motivo: 'Estava na expedição' })), 'presença confirmada não vale para dia que já tem marcação (para isso existe o esquecimento)');
  ok(/motivo/i.test(await A.aj({ funcionarioId: 'silvia', tipo: 'presenca', data: '2027-01-05', motivo: '' })), 'ajuste sem motivo é recusado');
  ok((await A.aj({ funcionarioId: 'silvia', tipo: 'presenca', data: '2027-01-05', motivo: 'Trabalhou no pátio, conferido com o encarregado' })) === '', 'presença confirmada é aceita com motivo');
  x = await A.dia('silvia', '2027-01-05'); ok(x.presenca && x.abonado && !x.pend.length && x.desc === 0 && x.n === 0 && /Presença confirmada/.test(x.sit), 'o dia fica como presença confirmada, sem pendência e sem desconto, e nenhuma marcação é criada', x);
  ok((await A.aj({ funcionarioId: 'silvia', tipo: 'falta', data: '2027-01-06', motivo: 'Não veio, avisou o encarregado' })) === '', 'falta confirmada pelo DP é aceita');
  x = await A.dia('silvia', '2027-01-06'); y = await A.page.evaluate(() => { const i = JB_JORNADA.itensDesconto(F('silvia'), '2027-01'), f = JB_JORNADA.folha('silvia', '2027-01'); return [i.map((q) => q.st), f.faltas, f.vFaltas]; });
  ok(x.falta && !x.semRosto && !x.pend.length && y[0].length >= 1 && y[0].every((s) => s === 'A decidir') && y[1] === 0 && y[2] === 0, 'a falta confirmada vira desconto "A decidir": nada vai para a folha sem aprovação', [x, y]);
  ok(/já existe marcação/.test(await A.aj({ funcionarioId: 'caio', tipo: 'falta', data: '2027-01-05', motivo: 'teste' })), 'falta do dia inteiro não vale para dia com marcação');
  x = await A.pend(); ok(x.rosto === 12, 'as duas pendências tratadas saíram da lista (14 → 12)', x);

  /* ====================== 2. correção do tipo da marcação ====================== */
  console.log('Correção do tipo da marcação');
  x = await A.dia('alice', '2027-01-06'); ok(x.incompleto && /retorno do almoço/.test(x.sit) && x.m.saidaIntervalo === '13:02', 'antes: a volta do almoço entrou como "saída para o almoço" e o dia ficou incompleto', x);
  ok(/motivo/i.test(await A.tipo('alice', '2027-01-06', { saidaIntervalo: 'retornoIntervalo' }, '')), 'correção sem motivo é recusada');
  ok(/mesmo tipo/.test(await A.tipo('alice', '2027-01-06', { saidaIntervalo: 'saida' }, 'teste')), 'duas marcações com o mesmo tipo: recusada');
  ok(/fora de ordem/.test(await A.tipo('alice', '2027-01-06', { entrada: 'saida', saida: 'entrada' }, 'teste')), 'correção que deixa os horários fora de ordem: recusada');
  ok(/Nenhum tipo/.test(await A.tipo('alice', '2027-01-06', { saidaIntervalo: 'saidaIntervalo' }, 'teste')), 'sem mudança nenhuma: recusada');
  ok((await A.tipo('alice', '2027-01-06', { saidaIntervalo: 'retornoIntervalo' }, 'Marcou saída para o almoço na volta')) === '', 'a correção é aceita num passo só (sem anular e lançar de novo)');
  x = await A.dia('alice', '2027-01-06'); ok(x.m.retornoIntervalo === '13:02' && !x.m.saidaIntervalo && /saída para o almoço/.test(x.sit) && /tipo corrigido pelo DP/.test(x.og.retornoIntervalo) && x.bruta.saidaIntervalo === '13:02', 'a marcação das 13:02 passa a valer como retorno, e o espelho diz que o tipo foi corrigido', x);
  x = await A.page.evaluate(() => { const a = DATA.jorAjustes.filter((r) => r.tipo === 'tipo' && r.funcionarioId === 'alice' && !r.cancelado)[0], o = window.__srv.estado.docs.get('pontoMarcacoes/2027-01-s0').dados.items['pm20270106alice-saidaIntervalo']; return { a, o }; });
  ok(x.a && x.a.data === '2027-01-06' && x.a.troca.saidaIntervalo === 'retornoIntervalo' && x.a.horas.saidaIntervalo === '13:02' && x.a.criadoPor === 'u_DONO' && /^\d{4}-\d\d-\d\dT/.test(x.a.criadoEm) && /na volta/.test(x.a.motivo), 'a correção guarda funcionário, data, registro original, tipo corrigido, quem corrigiu, data e hora e o motivo', x.a);
  ok(x.o && x.o.k === 'saidaIntervalo' && x.o.hora === '13:02', 'a marcação original continua no banco exatamente como foi feita', x.o);
  ok((await A.aj({ funcionarioId: 'alice', tipo: 'esquecimento', data: '2027-01-06', marcas: { saidaIntervalo: '11:00' }, motivo: 'Esqueceu de marcar a saída para o almoço' })) === '', 'o que faltou é informado como esquecimento');
  x = await A.dia('alice', '2027-01-06'); ok(x.n === 4 && !x.incompleto && !x.pend.length && x.trab === 503, 'o dia fica completo: 7:00–11:00 e 13:02–17:25 (8h23)', x);
  // trocar de novo: a correção nova substitui a anterior, que fica guardada como cancelada
  ok((await A.tipo('larissa', '2027-01-13', { saidaIntervalo: 'retornoIntervalo', retornoIntervalo: 'saidaIntervalo' }, 'Os dois tipos do almoço saíram trocados')) === '', 'dois tipos trocados entre si são corrigidos de uma vez');
  x = await A.dia('larissa', '2027-01-13'); ok(x.m.saidaIntervalo === '11:00' && x.m.retornoIntervalo === '13:00' && !x.pend.length && x.trab === 504, 'horários fora de ordem resolvidos: 8h24 no dia', x);
  ok((await A.tipo('larissa', '2027-01-13', {}, 'Desfeita no teste')) === '', 'a correção pode ser desfeita');
  x = await A.dia('larissa', '2027-01-13'); y = await A.page.evaluate(() => DATA.jorAjustes.filter((r) => r.tipo === 'tipo' && r.funcionarioId === 'larissa').map((r) => [!!r.cancelado, r.canceladoPor, /Desfeita/.test(r.canceladoMotivo || '')]));
  ok(x.pc[0] === 'ordem' && y.length === 1 && y[0][0] && y[0][1] === 'u_DONO' && y[0][2], 'desfeita, o dia volta ao original; a correção continua guardada como cancelada, com quem e por quê', [x, y]);
  ok((await A.tipo('larissa', '2027-01-13', { saidaIntervalo: 'retornoIntervalo', retornoIntervalo: 'saidaIntervalo' }, 'Corrigida de novo')) === '' && (await A.dia('larissa', '2027-01-13')).trab === 504, 'e pode ser feita de novo');
  x = await A.dia('helena', '2027-01-14'); ok(x.m.entrada === '07:00' && x.n === 4 && x.trab === 504, 'marcação repetida por outro aparelho (07:01) não entra na conta do dia: vale a original das 07:00', x);

  /* ====================== 3. as telas, no computador ====================== */
  console.log('Pendências numa área só (computador)');
  await A.ir('#/jornada/ajustes', 1100);
  x = await A.page.evaluate(() => ({ chips: [...document.querySelectorAll('.jn-chip')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()), aba: (document.querySelector('.pg-abas a.on') || {}).textContent, linhas: document.querySelectorAll('#jnCorpo table.jn-tab')[0].tBodies[0].rows.length, outras: [...document.querySelectorAll('.jn-outras li b')].map((b) => b.textContent), novo: document.querySelectorAll('#conteudo [data-a="ajuste"]:not(tr):not(td button)').length }));
  ok(/Pendências/.test(x.aba) && x.chips.join('|') === 'Todas16|Falta de marcação1|Sem cadastro facial12|Tempo a mais2|Dia sem jornada1', 'a aba mostra as pendências por tipo, com a contagem de cada um: ' + x.chips.join(' · '), x);
  ok(x.linhas === 6, 'os dias sem marcação de quem não tinha rosto ficam numa linha por pessoa (6 linhas para 16 pendências)', x.linhas);
  ok(['Atraso, saída ou falta a decidir', 'Sem cadastro facial', 'Divergência de jornada', 'Duplicidade', 'Registro sem reconhecimento'].every((t) => x.outras.includes(t)), 'as outras exceções aparecem juntas: descontos a decidir, sem cadastro facial, divergência de jornada, duplicidade e registro sem reconhecimento', x.outras);
  await A.foto('v320-pendencias');
  // tratar pelo botão: a janela do ajuste já abre no tipo certo e leva à correção do tipo
  await A.page.click('tr:has-text("Helena Duarte") button:has-text("Tratar")'); await A.page.waitForSelector('.jn-mod #jaT');
  x = await A.page.evaluate(() => ({ tipo: document.getElementById('jaT').value, opcs: [...document.getElementById('jaT').options].map((o) => o.value), link: getComputedStyle(document.getElementById('jaTipo')).display !== 'none', dica: document.getElementById('jaDica').textContent }));
  ok(x.tipo === 'esquecimento' && !x.opcs.includes('tipo') && x.opcs.includes('presenca') && x.opcs.includes('falta') && x.link && /só o horário que faltou/.test(x.dica), 'Tratar abre o ajuste no tipo certo, com a explicação e o atalho "Corrigir o tipo da marcação"', x);
  await A.page.click('#jaTipo'); await A.page.waitForSelector('#jtT');
  x = await A.page.evaluate(() => ({ t: document.querySelector('.jn-mod').innerText, sels: [...document.querySelectorAll('.jn-mod select[data-k]')].map((s) => s.dataset.k + '=' + s.value) }));
  ok(/Helena Duarte Sales/.test(x.t) && /08\/01\/2027/.test(x.t) && /marcada como entrada/.test(x.t) && x.sels.join() === 'entrada=entrada,saidaIntervalo=saidaIntervalo,retornoIntervalo=retornoIntervalo' && /original não muda/.test(x.t), 'a janela mostra cada marcação original, como foi marcada e como passa a valer', x);
  await A.foto('v320-corrigir-tipo'); await A.page.click('.jn-mod [data-r="0"]'); await A.page.waitForTimeout(300);
  // conferência em lote de uma pessoa: desmarca dois dias, grava os outros
  await A.page.click('[data-a="cat"][data-id="rosto"]'); await A.page.waitForTimeout(500);
  ok((await A.page.evaluate(() => document.querySelectorAll('#jnCorpo table.jn-tab')[0].tBodies[0].rows.length)) === 2, 'o filtro por tipo mostra só as pendências daquele tipo');
  await A.page.click('tr:has-text("Sílvia Tavares") button:has-text("Tratar os")'); await A.page.waitForSelector('#jlT');
  x = await A.page.evaluate(() => ({ t: document.getElementById('jlT').textContent, n: document.querySelectorAll('.jn-li input').length, marc: document.querySelectorAll('.jn-li input:checked').length, bt: document.getElementById('jlOk').textContent }));
  ok(/Sílvia/.test(x.t) && x.n === 7 && x.marc === 7 && /Registrar 7 ajustes/.test(x.bt), 'o lote de uma pessoa lista os dias dela, todos marcados, e o botão diz quantos ajustes serão gravados', x);
  await A.page.click('#jlOk'); await A.page.waitForTimeout(300);
  ok(/motivo/i.test(await A.page.textContent('#jlE')) && (await A.page.evaluate(() => DATA.jorAjustes.filter((r) => r.tipo === 'presenca').length)) === 1, 'sem motivo, nada é gravado');
  await A.page.evaluate(() => { const c = [...document.querySelectorAll('.jn-li input')]; c[0].click(); c[1].click(); }); await A.page.waitForTimeout(200);
  ok(/Registrar 5 ajustes/.test(await A.page.textContent('#jlOk')), 'desmarcar tira o dia do lote (5 de 7)');
  await A.foto('v320-lote'); await A.page.fill('#jlO', 'Trabalhou normalmente; conferido com o encarregado do pátio');
  // o programa ignora, de propósito, um segundo toque no mesmo botão em menos de 0,7 s (clique duplo não grava duas vezes);
  // o relógio do teste é fixo, então ele anda 2 segundos aqui para o segundo toque valer
  await A.page.clock.setFixedTime(new Date(new Date(AGORA).getTime() + 2000));
  await A.page.click('#jlOk');
  await A.page.waitForFunction(() => !document.getElementById('jlT'), null, { timeout: 20000 }); await A.page.waitForTimeout(600);
  x = await A.page.evaluate(() => { const l = DATA.jorAjustes.filter((r) => r.tipo === 'presenca' && r.funcionarioId === 'silvia' && !r.cancelado); return [l.length, l.every((r) => r.criadoPor === 'u_DONO' && /encarregado/.test(r.motivo)), new Set(l.map((r) => r.data)).size]; }); y = await A.pend();
  ok(x[0] === 6 && x[1] && x[2] === 6 && y.rosto === 7, 'o lote grava um ajuste por dia marcado, com o nome de quem conferiu e o motivo; os dias desmarcados continuam pendentes', [x, y]);
  ok((await A.dia('silvia', '2027-01-04')).semRosto && (await A.dia('silvia', '2027-01-08')).presenca, 'dia desmarcado segue como pendência; dia marcado vira presença confirmada');
  ok(await A.semSobra(), 'a tela de pendências não sobra para o lado no computador');

  /* ====================== 4. as telas, no celular ====================== */
  console.log('Pendências, lote e janelas (celular)');
  const C = await abrir(true);
  await C.ir('#/jornada/ajustes', 1100);
  x = await C.page.evaluate(() => { const t = document.querySelector('#jnCorpo table.jn-tab').getBoundingClientRect(), n = document.querySelector('nav.pg-abas[data-jn]').getBoundingClientRect(), l = document.querySelector('.jn-lotes'), c = document.querySelector('.jn-chips'); return { topo: Math.round(t.top), abas: Math.round(n.height), nAbas: document.querySelectorAll('nav.pg-abas[data-jn] a').length, lotes: l ? getComputedStyle(l).display : '', chips: getComputedStyle(c).flexWrap, sobra: document.documentElement.scrollWidth - innerWidth }; });
  ok(x.topo < 760 && x.abas <= 100 && x.nAbas === 8 && x.sobra <= 1, 'no celular a lista começa na primeira tela (antes ficava além dela) e as oito áreas continuam à vista, em duas linhas', x);
  ok(x.lotes === 'none' && x.chips === 'nowrap', 'no celular os tipos ficam numa linha que desliza e o botão de lote só aparece ao escolher o tipo', x);
  await C.foto('v320-pendencias');
  await C.page.click('[data-a="cat"][data-id="mais"]'); await C.page.waitForTimeout(500);
  x = await C.page.evaluate(() => { const b = document.querySelector('[data-a="lote"][data-id="mais"]'), r = b && b.getBoundingClientRect(); return { vis: !!b && r.width > 0 && r.height > 0, txt: b ? b.textContent : '', linhas: document.querySelectorAll('#jnCorpo table.jn-tab')[0].tBodies[0].rows.length }; });
  ok(x.vis && /Conferir tempo a mais em lote \(2\)/.test(x.txt) && x.linhas === 2, 'escolhido "Tempo a mais", aparece o botão de conferir em lote', x);
  await C.page.click('[data-a="lote"][data-id="mais"]'); await C.page.waitForSelector('#jlT');
  await C.page.evaluate(() => document.querySelectorAll('.jn-li input')[1].click()); await C.page.fill('#jlO', 'Chegou mais cedo por conta própria; sem pedido de hora extra');
  x = await C.page.evaluate(() => { const b = document.getElementById('jlOk').getBoundingClientRect(), m = document.querySelector('.jn-mod').getBoundingClientRect(); return { cabe: b.bottom <= innerHeight && m.bottom <= innerHeight && m.left >= 0 && m.right <= innerWidth, bt: document.getElementById('jlOk').textContent, t: document.querySelector('.jn-mod').innerText }; });
  ok(x.cabe && /Registrar 1 ajuste$/.test(x.bt) && /Não vira hora extra/.test(x.t), 'a janela do lote cabe na tela do celular, e avisa que o tempo a mais não vira hora extra', x);
  await C.foto('v320-lote'); await C.page.click('#jlOk'); await C.page.waitForFunction(() => !document.getElementById('jlT'), null, { timeout: 20000 }); await C.page.waitForTimeout(600);
  x = await C.page.evaluate(() => DATA.jorAjustes.filter((r) => r.tipo === 'conferido' && r.funcionarioId === 'ivo').map((r) => r.data)); y = await C.pend();
  ok(x.join() === '2027-01-11' && y.mais === 1, 'gravou só o dia marcado; o outro continua na lista', [x, y]);
  ok((await C.page.evaluate(() => DATA.horasExtras ? DATA.horasExtras.length : 0)) === 0, 'conferir tempo a mais não cria hora extra');
  // a janela do ajuste e a da correção do tipo cabem na tela, com o botão de salvar alcançável
  await C.page.click('[data-a="cat"][data-id=""]'); await C.page.waitForTimeout(400);
  await C.page.click('tr:has-text("Alice Monteiro") button:has-text("Tratar")'); await C.page.waitForSelector('.jn-mod #jaT'); await C.page.waitForTimeout(300);
  x = await C.page.evaluate(() => { const m = document.querySelector('.jn-mod').getBoundingClientRect(), b = document.querySelector('.jn-mod [data-r="1"]').getBoundingClientRect(); return { m: [Math.round(m.top), Math.round(m.bottom)], b: [Math.round(b.top), Math.round(b.bottom)], vh: innerHeight }; });
  ok(x.m[0] >= 0 && x.m[1] <= x.vh && x.b[1] <= x.vh && x.b[0] > 0, 'no celular a janela do ajuste não passa da tela e o botão Salvar fica à vista (antes ficava para fora)', x);
  await C.foto('v320-ajuste'); await C.page.click('#jaTipo'); await C.page.waitForSelector('#jtT'); await C.page.waitForTimeout(300);
  x = await C.page.evaluate(() => { const m = document.querySelector('.jn-mod').getBoundingClientRect(), b = document.querySelector('.jn-mod [data-r="1"]').getBoundingClientRect(); return { m: [Math.round(m.top), Math.round(m.bottom)], b: [Math.round(b.top), Math.round(b.bottom)], vh: innerHeight, larg: Math.round(m.width) }; });
  ok(x.m[0] >= 0 && x.m[1] <= x.vh && x.b[1] <= x.vh && x.larg <= 390, 'a janela da correção do tipo cabe na tela do celular', x);
  await C.page.selectOption('#jt_saidaIntervalo', 'retornoIntervalo'); await C.page.fill('#jtO', 'Marcou saída para o almoço na volta'); await C.foto('v320-corrigir-tipo');
  await C.page.click('.jn-mod [data-r="1"]'); await C.page.waitForFunction(() => !document.getElementById('jtT'), null, { timeout: 15000 }); await C.page.waitForTimeout(600);
  x = await C.dia('alice', '2027-01-06'); ok(x.m.retornoIntervalo === '13:02' && /saída para o almoço/.test(x.sit), 'pela tela do celular a correção do tipo também vale', x);
  x = await C.page.evaluate(() => (document.querySelector('#jnCorpo') || {}).innerText || ''); ok(/Correção do tipo da marcação/.test(x) && /13:02: de Saída para o almoço para Retorno do almoço/.test(x) && /Responsável pelo DP/.test(x), 'a lista de ajustes mostra a correção: horário, de qual tipo para qual, quem fez e o motivo');
  for (const a of ['painel', 'espelho', 'ajustes', 'fechamento']) { await C.ir('#/jornada/' + a, 900); ok(await C.semSobra(), 'tela ' + a + ' sem sobra para o lado no celular'); await C.foto('v320-' + a); }

  /* ====================== 5. consistência entre painel, espelho, relatórios e fechamento ====================== */
  console.log('O mesmo registro, o mesmo resultado');
  x = await A.page.evaluate(() => { const f = F('caio'), d = '2027-01-05', X = JB_JORNADA.dia(f, d), o = { mes: '2027-01', func: 'caio', setor: '', busca: '', de: '', ate: '' };
    const e = JB_JORNADA.relatorio('espelho', o).rows.find((r) => r.data === d), di = JB_JORNADA.relatorio('diaria', o).rows.find((r) => r.data === d), at = JB_JORNADA.relatorio('atrasos', o).rows.find((r) => r.data === d), it = JB_JORNADA.itensDesconto(f, '2027-01').find((i) => i.data === d);
    return { dia: [X.trab, X.bruto, X.desc, X.atr, X.sit], esp: [e.trab, e.bruto, e.desc, e.atr, e.sit], diaria: [di.trab, di.bruto], atrasos: [at.e, at.atr], item: [it.min, it.valor] }; });
  ok(JSON.stringify(x.dia) === JSON.stringify(x.esp) && x.dia[0] === 474 && x.dia[2] === 30 && x.diaria.join() === '474,30' && x.atrasos.join() === '30,30' && x.item.join() === '30,5', 'atraso de 30 min: o mesmo número no painel, no espelho, nos relatórios e no desconto calculado (R$ 5,00)', x);
  await A.page.evaluate(() => { location.hash = '#/jornada/painel'; }); await A.page.waitForTimeout(700);
  await A.page.evaluate(() => { const e = document.querySelector('#jnCorpo [data-u="dia"]'); e.value = '2027-01-05'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await A.page.waitForTimeout(700);
  x = await A.page.evaluate(() => { const tr = [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].find((r) => /Caio Barros/.test(r.textContent)); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; });
  await A.page.evaluate(() => { location.hash = '#/jornada/espelho'; }); await A.page.waitForTimeout(700);
  await A.page.evaluate(() => { const s = document.querySelector('#jnCorpo [data-u="func"]'); s.value = 'caio'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await A.page.waitForTimeout(700);
  y = await A.page.evaluate(() => { const tr = [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].find((r) => /^\s*05\/01/.test(r.textContent)); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; });
  ok(/07:30/.test(x) && /7h54/.test(x) && /Faltaram 30 min/.test(x) && /07:30/.test(y) && /7h54/.test(y) && /Faltaram 30 min/.test(y), 'na tela, a linha do painel e a do espelho mostram a mesma entrada, o mesmo tempo trabalhado e a mesma situação', [x, y]);
  await A.page.evaluate(() => { location.hash = '#/jornada/painel'; }); await A.page.waitForTimeout(600);
  await A.page.evaluate((H) => { const e = document.querySelector('#jnCorpo [data-u="dia"]'); e.value = H; e.dispatchEvent(new Event('change', { bubbles: true })); }, HOJE); await A.page.waitForTimeout(700);
  x = await A.page.evaluate(() => { const tr = [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].find((r) => /Débora Nunes/.test(r.textContent)); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; });
  ok(/5h10/.test(x) && /até agora/.test(x) && !/0h00/.test(x), 'quem está trabalhando mostra o tempo até agora (entrou 07:00, são 12:10: 5h10), não mais "0h00"', x);

  /* ====================== 6. o cartão das 4 batidas ====================== */
  console.log('Cartão das 4 batidas: sugestão pela hora, sem criar marcação');
  const cartao = (pg, fid, marcas, hora, dia0 = '2027-01-18') => pg.evaluate(([fid, marcas, hora, dia0]) => {
    const K = ['entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida'], antes = DATA.pontoMarcacoes;
    DATA.pontoMarcacoes = antes.filter((m) => !(m.funcionarioId === fid && m.data >= '2027-01-16')).concat(Object.entries(marcas).map(([k, h]) => { const [d, hh] = h.includes(' ') ? h.split(' ') : [dia0, h]; return { id: 'pmT' + fid + k, funcionarioId: fid, data: dia0, k, hora: hh, em: new Date(d + 'T' + hh + ':00-03:00').toISOString(), origem: 'facial', fase: 'oficial', nsr: 1 }; }));
    const n = DATA.pontoMarcacoes.length, ag = new Date((hora.includes(' ') ? hora.replace(' ', 'T') : dia0 + 'T' + hora) + ':00-03:00'), c = JB_PONTO.conferir(fid, ag), r = { ok: c.ok, cod: c.cod || '', msg: c.msg || '', det: c.det || '', data: c.data || '', ks: (c.escolhas || []).map((e) => e.k), falta: ((c.escolhas || [])[0] || {}).falta || [], faltas: (c.escolhas || []).map((e) => (e.falta || []).join('+')), criou: DATA.pontoMarcacoes.length !== n };
    DATA.pontoMarcacoes = antes; return r; }, [fid, marcas, hora, dia0]);
  const casos = [
    ['sem nenhuma marcação, 07:00', {}, '07:00', 'entrada', ''],
    ['sem nenhuma marcação, 11:05', {}, '11:05', 'entrada,saidaIntervalo', ''],
    ['sem nenhuma marcação, 12:50', {}, '12:50', 'entrada,retornoIntervalo,saidaIntervalo', ''],
    ['sem nenhuma marcação, 17:20', {}, '17:20', 'entrada,saida,retornoIntervalo', ''],
    ['só a entrada, 11:02', { entrada: '07:00' }, '11:02', 'saidaIntervalo,saida,retornoIntervalo', ''],
    ['só a entrada, 12:58 (esqueceu a saída para o almoço)', { entrada: '07:00' }, '12:58', 'retornoIntervalo,saidaIntervalo,saida', 'saidaIntervalo'],
    ['só a entrada, 17:24 (esqueceu as duas do almoço)', { entrada: '07:00' }, '17:24', 'saida,saidaIntervalo,retornoIntervalo', 'saidaIntervalo+retornoIntervalo'],
    ['entrada e saída para o almoço, 13:00', { entrada: '07:00', saidaIntervalo: '11:00' }, '13:00', 'retornoIntervalo,saida', ''],
    ['entrada e saída para o almoço, 17:24 (esqueceu o retorno)', { entrada: '07:00', saidaIntervalo: '11:00' }, '17:24', 'saida,retornoIntervalo', 'retornoIntervalo'],
    ['só a saída para o almoço, 13:00 (esqueceu a entrada)', { saidaIntervalo: '11:00' }, '13:00', 'retornoIntervalo,saida', 'entrada'],
    ['três marcações, 17:24', { entrada: '07:00', saidaIntervalo: '11:00', retornoIntervalo: '13:00' }, '17:24', 'saida', ''],
  ];
  for (const [nome, marcas, hora, ks, falta] of casos) { x = await cartao(A.page, 'alice', marcas, hora); ok(x.ok && x.ks.join() === ks && x.falta.join('+') === falta && !x.criou, nome + ': sugere ' + ks.split(',')[0] + (falta ? ' e avisa o que fica faltando (' + falta + ')' : ''), x); }
  x = await cartao(A.page, 'alice', {}, '12:50'); ok(x.faltas[1] === 'entrada+saidaIntervalo', 'sem marcação às 12:50: se a pessoa trocar para "retorno", o cartão avisa que ficam faltando a entrada e a saída para o almoço', x);
  x = await cartao(A.page, 'alice', { entrada: '07:00', saidaIntervalo: '11:00', retornoIntervalo: '13:00', saida: '17:24' }, '17:40'); ok(!x.ok && x.cod === 'completa' && /já estão completas/.test(x.msg) && !x.criou, 'com as quatro feitas, a recusa diz que o dia está completo', x);
  x = await cartao(A.page, 'alice', { entrada: '07:00' }, '07:01'); ok(!x.ok && x.cod === 'duplicada' && /Já existe uma marcação neste horário/.test(x.msg) && /Você já marcou Entrada às 07:00/.test(x.det) && /menos de 2 minutos/.test(x.det) && !x.criou, 'toque repetido em seguida: recusa com o motivo (o que já está marcado e por que não gravou de novo)', x);
  x = await cartao(A.page, 'tomas', {}, '12:50'); ok(x.ok && x.ks.join() === 'entrada', 'prestador (fora do controle de jornada): a sugestão continua como sempre, começando pela entrada', x);
  x = await cartao(A.page, 'tomas', { entrada: '2027-01-18 19:00' }, '2027-01-19 02:00'); ok(x.ok && x.data === '2027-01-18' && x.ks[0] === 'saida', 'turno que passa da meia-noite (fora do controle): às 02:00 a marcação continua na jornada que começou no dia anterior', x);
  // horários diferentes entre funcionários: o do Fábio passa a ser 08:00–12:00 e 13:36–18:00 (cadastro feito pelo administrador)
  x = await A.page.evaluate(async () => { const c = JSON.parse(JSON.stringify(DATA.jorCfg.find((r) => r.id === 'cfg'))), h = { id: 'h-fabio', e: '08:00', ia: '12:00', ib: '13:36', s: '18:00', desde: '2027-01-18', func: 'fabio', setor: '' }; const er = JB_JORNADA.erroHorario(h); if (er) return er; c.horarios.push(h); return JB_JORNADA.salvarCfg(c, 'horário do Fábio (teste)'); });
  await A.page.waitForTimeout(500);
  y = await A.page.evaluate(() => [JB_JORNADA.previsto(F('fabio'), '2027-01-18').e, JB_JORNADA.previsto(F('alice'), '2027-01-18').e, JB_JORNADA.previsto(F('fabio'), '2027-01-15').e]);
  ok(x === '' && y.join() === '480,420,420', 'horário próprio de uma pessoa (08:00–18:00) vale só para ela e só a partir da data cadastrada', [x, y]);
  x = await cartao(A.page, 'fabio', { entrada: '08:00' }, '12:50'); y = await cartao(A.page, 'alice', { entrada: '07:00' }, '12:50');
  ok(x.ks[0] === 'saidaIntervalo' && y.ks[0] === 'retornoIntervalo', 'às 12:50, quem almoça das 12:00 às 13:36 recebe "saída para o almoço" e quem almoça das 11:00 às 13:00 recebe "retorno": cada um pelo seu horário', [x.ks, y.ks]);

  console.log('Aplicativo JB Ponto: a mesma sugestão');
  const ctxApp = await browser.newContext({ viewport: { width: 390, height: 800 }, timezoneId: 'America/Fortaleza', locale: 'pt-BR' }); await ctxApp.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const app = await ctxApp.newPage(); app.on('pageerror', (e) => errosTodos.push('JB Ponto: ' + e.message)); await app.clock.install({ time: new Date('2027-01-18T15:00:00Z') }); await app.goto(base + '/dist/ponto.html');
  x = await app.evaluate(() => { APP.carregado = true; JORNADA = { id: 'cfg', inicio: '2027-01-04', isentos: [], feriados: [], horarios: [{ id: 'g', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', desde: '2026-12-16', func: '', setor: '' }] };
    DATA.funcionarios = [{ id: 'f1', nome: 'Ana Teste', situacao: 'Ativo', tipoContratacao: '' }]; DATA.pontoEventos = []; const o = {}, e = esperadoDia(F('f1'), '2027-01-18');
    const v = (marcas, hora) => { DATA.pontoMarcacoes = Object.entries(marcas).map(([k, h]) => ({ id: 'm' + k, funcionarioId: 'f1', data: '2027-01-18', k, hora: h, em: new Date('2027-01-18T' + h + ':00-03:00').toISOString() })); const c = JB_PONTO.conferir('f1', new Date('2027-01-18T' + hora + ':00-03:00')); return [(c.escolhas || []).map((q) => q.k).join(), (((c.escolhas || [])[0] || {}).falta || []).join('+')]; };
    return { e, a: v({}, '12:50'), b: v({ entrada: '07:00' }, '12:58'), c: v({ entrada: '07:00', saidaIntervalo: '11:00' }, '17:24'), d: v({ entrada: '07:00' }, '11:02') }; });
  ok(x.e.ia === 660 && x.e.ib === 780 && x.e.min === 504, 'no aplicativo a jornada prevista também traz o horário do almoço', x.e);
  ok(x.a[0] === 'entrada,retornoIntervalo,saidaIntervalo' && x.b.join('|') === 'retornoIntervalo,saidaIntervalo,saida|saidaIntervalo' && x.c.join('|') === 'saida,retornoIntervalo|retornoIntervalo' && x.d[0].startsWith('saidaIntervalo'), 'o aplicativo sugere pela hora e avisa o que fica faltando, igual ao programa', x);
  await ctxApp.close();

  /* ====================== 7. fechamento explicado ====================== */
  console.log('Fechamento do mês: diz o que falta e por quê');
  const Fe = await abrir(false, { agora: '2027-02-03T10:00:00-03:00' });
  x = await Fe.page.evaluate(() => JB_JORNADA.fecharMes('2027-01'));
  ok(/^Ainda há \d+ pendência\(s\) a conferir\. A primeira: .+, \d\d\/\d\d\/2027 \(.+\)\. A lista completa está na aba Pendências\.$/.test(x), 'com pendência, o mês não fecha e a recusa diz qual é o primeiro registro e por quê: ' + x, x);
  await Fe.ir('#/jornada/fechamento', 900);
  await Fe.page.evaluate(() => { const e = document.querySelector('#jnCorpo [data-u="mes"]'); e.value = '2027-01'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await Fe.page.waitForTimeout(800);
  x = await Fe.page.evaluate(() => ({ t: document.querySelector('#jnCorpo').innerText, etapas: [...document.querySelectorAll('.jn-et li b')].map((b) => b.textContent), fechar: (document.querySelector('[data-a="fechar"]') || {}).disabled, linhas: document.querySelectorAll('#jnCorpo table.jn-tab tbody tr').length }));
  ok(x.etapas.join('|') === 'Conferência das marcações|Tratamento das pendências|Validação das informações|Geração dos relatórios|Aprovação do responsável|Fechamento do período', 'o fechamento tem as seis etapas, na ordem do trabalho', x.etapas);
  ok(/O que falta para fechar/i.test(x.t) && /Alice Monteiro Lopes/.test(x.t) && /Faltou marcar: retorno do almoço/.test(x.t) && x.fechar === true && x.linhas > 3 && /Pendências restantes: \d+/.test(x.t) && /Pessoas com pendência: \d+/.test(x.t), 'a tela lista cada registro que impede o fechamento (pessoa, data, o quê e por quê) e mostra o resumo', { fechar: x.fechar, linhas: x.linhas });
  await Fe.foto('v320-fechamento-com-pendencia');
  // resolve tudo pelo caminho de sempre (ajuste com motivo e decisão do DP) e fecha
  x = await Fe.page.evaluate(async () => { const m = '2027-01', o = [];
    for (const p of JB_JORNADA.pendencias(m)) o.push(await JB_JORNADA.salvarAjuste(p.c === 'rosto' ? { funcionarioId: p.funcionarioId, tipo: 'presenca', data: p.data, motivo: 'Conferido no teste' } : p.c === 'marc' || p.c === 'ordem' ? { funcionarioId: p.funcionarioId, tipo: 'justificada', data: p.data, motivo: 'Conferido no teste' } : { funcionarioId: p.funcionarioId, tipo: 'conferido', data: p.data, motivo: 'Conferido no teste' }));
    for (const f of DATA.funcionarios) { if (!JB_JORNADA.controlado || ehPrestador(f.tipoContratacao)) continue; for (const i of JB_JORNADA.itensDesconto(f, m)) if (i.st !== 'Aprovado' && !i.semFixo) o.push(await JB_JORNADA.decidir(i.id, 'Dispensado', 0, 'Dispensado no teste')); }
    const antes = JB_JORNADA.conferenciaMes(m); return [o.filter(Boolean), antes.pend, antes.abertos.length, await JB_JORNADA.fecharMes(m), JB_JORNADA.fechado(m)]; });
  ok(!x[0].length && x[1] === 0 && x[2] === 0 && x[3] === '' && x[4] === true, 'com tudo conferido e decidido, o mês fecha (só pelo comando do responsável)', x);
  await Fe.page.waitForTimeout(600); await Fe.ir('#/jornada/fechamento', 700); await Fe.page.evaluate(() => { const e = document.querySelector('#jnCorpo [data-u="mes"]'); e.value = '2027-01'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await Fe.page.waitForTimeout(700);
  x = await Fe.page.evaluate(() => document.querySelector('#jnCorpo').innerText);
  ok(/Fechado\./.test(x) && /Aprovado por Responsável pelo DP/.test(x) && /Pendências restantes: 0/.test(x) && !/O que falta para fechar/i.test(x), 'fechado: a tela mostra quem aprovou, quando, e o resumo sem pendência restante');
  ok(/fechado/i.test(await Fe.tipo('alice', '2027-01-06', { saidaIntervalo: 'retornoIntervalo' }, 'depois de fechar')) && /fechado/i.test(await Fe.aj({ funcionarioId: 'silvia', tipo: 'falta', data: '2027-01-04', motivo: 'depois de fechar' })), 'mês fechado não aceita correção de tipo nem ajuste novo');
  await Fe.foto('v320-fechamento-fechado');

  /* ====================== 8. nada do que existia foi tocado ====================== */
  console.log('Preservação');
  for (const [pg, nome] of [[A.page, 'computador'], [C.page, 'celular'], [Fe.page, 'fechamento']]) {
    x = norma(await pg.evaluate(() => window.__srv.estado.docs.get('pontoMarcacoes/2027-01-s0').dados.items)); ok(x === ORIGINAIS, 'as marcações originais continuam todas iguais no banco (' + nome + ')'); }
  x = await A.page.evaluate(() => DATA.jorAjustes.every((r) => r.id && r.criadoPor && r.criadoEm && (r.motivo || '').length >= 3)); ok(x, 'todo ajuste tem responsável, data e hora e motivo');
  ok(!errosTodos.length, 'nenhum erro de programa', errosTodos.slice(0, 5));
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\nPonto V320: ${falhas} falha(s) em ${total} conferências.` : `\nPonto V320: tudo certo, ${total} conferências.`);
process.exit(falhas ? 1 : 0);
