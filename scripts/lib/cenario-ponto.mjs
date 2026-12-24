// Cenário de teste do ponto e da jornada (V320 em diante): programa REAL (saida/claude.html e dist/ponto.html), banco simulado
// e pessoas FICTÍCIAS. Nada é lido nem gravado no banco de verdade. Usado por scripts/testar-ponto-v320.mjs e pelos seguintes.
import { existsSync, readFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from '../construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });

/* ---------- pessoas e batidas de exemplo. "Hoje" é sexta-feira, 15/01/2027, 12:10 ---------- */
export const AGORA = '2027-01-15T12:10:00-03:00', HOJE = '2027-01-15', M = '2027-01';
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
export const DOCS = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Responsável pelo DP', papel: 'admin', ativo: true }],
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
export const norma = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, Object.keys(o[k]).sort().map((q) => [q, o[k][q]])]));
export const ORIGINAIS = norma(JSON.parse(JSON.stringify(items)));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
/* sobe o servidor dos arquivos e o navegador; devolve abrir(celular?, opções), o endereço e fim() */
export async function montar() {
  const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[(p.match(/\.[a-z]+$/) || [''])[0]] || 'application/octet-stream' }); r.end(readFileSync(p)); });
  await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;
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
  return { base, browser, errosTodos, abrir, fim: async () => { await browser.close(); http.close(); } };
}
