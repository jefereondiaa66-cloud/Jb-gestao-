#!/usr/bin/env node
// V316 · Aprimoramento do controle de ponto e jornada (prompt do dono de 23/12/2026).
// Programa real (saida/claude.html), banco simulado e pessoas FICTÍCIAS: nada é lido nem gravado no banco de verdade.
// Confere, no computador e no celular, o que mudou nas listas do Controle de jornada.
// Uso: npm install --no-save playwright && node scripts/construir.mjs && node scripts/testar-ponto-v316.mjs   (FOTOS=pasta guarda as telas)
import { existsSync, readFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });

/* ---------- pessoas e batidas de exemplo: sexta-feira, 15/01/2027, 12:10 ---------- */
const AGORA = '2027-01-15T12:10:00-03:00', HOJE = '2027-01-15';
const dias = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'];
const P = [['alice', 'Alice Monteiro Lopes', 'Produção'], ['caio', 'Caio Barros Teixeira', 'Produção'], ['debora', 'Débora Nunes Prado', 'Administrativo'], ['fabio', 'Fábio Rezende Moura', 'Manutenção'],
  ['helena', 'Helena Duarte Sales', 'Pátio e expedição'], ['ivo', 'Ivo Campos Neri', 'Produção'], ['larissa', 'Larissa Meireles Paz', 'Pátio e expedição'], ['murilo', 'Murilo Antunes Farias', 'Produção']];
const N = ['07:00', '11:00', '13:00', '17:24'];
const muda = {
  caio: { '2027-01-05': ['07:30', '11:00', '13:00', '17:24'], '2027-01-12': ['07:12', '11:01', '13:00', '17:24'] },
  debora: { '2027-01-06': null, '2027-01-13': null }, fabio: { '2027-01-07': null },
  helena: { '2027-01-08': ['06:59', '11:02', '12:58', null] },
  ivo: { '2027-01-11': ['06:40', '11:00', '13:00', '17:24'], '2027-01-13': ['07:00', '11:00', '12:40', '17:25'] },
  larissa: { '2027-01-12': ['07:00', '11:00', '13:00', '16:24'], '2027-01-14': ['07:00', '11:00', '13:20', '17:24'] },
};
const hoje = { alice: ['06:58', '11:02'], caio: ['07:25', '11:00'], debora: ['07:00'], fabio: ['06:57'], helena: ['07:01', '11:03'], ivo: ['06:59', '11:01'], larissa: ['07:02'], murilo: ['07:00'] };
const K = ['entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida'], items = {};
const poe = (id, d, t) => K.forEach((k, i) => { if (!t[i]) return; const m = 'pm' + d.replace(/-/g, '') + id + '-' + k; items[m] = { id: m, funcionarioId: id, data: d, k, hora: t[i], em: new Date(d + 'T' + t[i] + ':13-03:00').toISOString(), origem: 'facial', fase: 'oficial', nsr: 1 }; });
P.forEach(([id]) => { dias.forEach((d) => { const t = muda[id] && d in muda[id] ? muda[id][d] : N; if (t) poe(id, d, t); }); poe(id, HOJE, hoje[id] || []); });
const DOCS = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Responsável pelo DP', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { dono: 'u_DONO', vidroTodos: true }],
  ...P.map(([id, nome, setor], i) => ['funcionarios', id, { id, nome, matricula: String(101 + i).padStart(4, '0'), situacao: 'Ativo', cargo: 'Serviços Gerais', setor, admissao: '2025-03-03', tipoContratacao: 'Empregado CLT', formaRemuneracao: id === 'murilo' ? 'Diária' : 'Mensal fixo', entrada: '07:00', saida: '17:24', intervalo: 120 }]),
  ...P.map(([id]) => ['sensivel', id, id === 'murilo' ? { id, valorDiaria: 80 } : { id, salario: 2100 }]),
  ['config', 'empresa', { pontoFacial: { fase: 'oficial' }, empresa: { razao: 'Cerâmica Exemplo Ltda', cidade: 'Exemplo' } }],
  ['pontoMarcacoes', '2027-01-s0', { chave: '2027-01-s0', items }],
  ...P.map(([id], i) => ['rostos', id, { id, funcionarioId: id, ativo: true, modelo: 'face-api 1.7.15', cods: [0, 1, 2].map((k) => Buffer.from(Int16Array.from({ length: 128 }, (_, n) => Math.round(Math.sin((i + 1) * 7.3 + n * (k + 1.7)) * 2600)).buffer).toString('base64')), termo: { em: '2026-12-28T12:00:00.000Z', por: 'u_DONO' }, cadastradoEm: '2026-12-28T12:00:00.000Z', cadastradoPor: 'u_DONO' }]),
  ['jorCfg', 'cfg', { id: 'cfg', inicio: '2027-01-04', horarios: [{ id: 'geral-20261216', desde: '2026-12-16', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', func: '', setor: '' }], isentos: [], feriados: [] }]];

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
  await page.goto(base + '/saida/claude.html'); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado && DATA.funcionarios.length > 5 && DATA.jorCfg.length, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const ir = async (h, espera = 800) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(espera); await page.evaluate(() => window.scrollTo(0, 0)); };
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + (cel ? '-celular' : '-computador') + '.png'), fullPage: true }); };
  return { page, ctx, ir, foto };
}
try {
  /* ---------- listas do Controle de jornada: nome no tamanho certo, sem ícone morto, sem texto por cima ---------- */
  for (const cel of [false, true]) {
    const onde = cel ? 'celular' : 'computador', t = await abrir(cel), { page, ir } = t;
    console.log('Listas do Controle de jornada · ' + onde);
    await page.evaluate(() => JB_JORNADA.decidir('caio-2027-01-05', 'Aprovado', 5, '')); await page.waitForTimeout(400);
    await ir('#/jornada/painel'); await t.foto('painel');
    let x = await page.evaluate(() => { const b = document.querySelector('#jnCorpo table.jn-tab td.lc-t b'); return b ? { px: parseFloat(getComputedStyle(b).fontSize), nome: b.textContent } : null; });
    ok(x && x.px >= 13 && x.px <= 16, 'Painel: o nome da pessoa na lista tem letra de 13 a 16 px (' + (x && x.px) + ' px)', x);
    x = await page.evaluate(() => { const td = document.querySelector('#jnCorpo table.jn-tab td.lc-t'); const c = getComputedStyle(td); return { borda: c.borderBottomWidth, pad: c.paddingBottom }; });
    ok(x.borda === '0px' && x.pad === '0px', 'Painel: o título do cartão não tem risco nem espaço a mais embaixo', x);
    await ir('#/jornada/descontos'); await t.foto('descontos');
    x = await page.evaluate(() => ({ icones: document.querySelectorAll('#jnCorpo table.jn-tab .vc-rac').length, menus: document.querySelectorAll('#jnCorpo table.jn-tab .jbl-m').length, linhas: document.querySelectorAll('#jnCorpo table.jn-tab tbody tr').length }));
    ok(x.icones === 0 && x.menus > 0 && x.linhas > 0, 'Descontos: as linhas não têm os quatro ícones sem função; o menu "⋯" continua', x);
    x = await page.evaluate(() => [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].map((tr) => { const n = tr.querySelector('td.lc-t b'), s = tr.querySelector('td.lc-s'); if (!n || !s) return null; const a = n.getBoundingClientRect(), b = s.getBoundingClientRect(), c = tr.getBoundingClientRect();
      return { nome: n.textContent, cruza: !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1), fora: b.right > c.right + 1 || b.left < c.left - 1 }; }).filter(Boolean));
    ok(x.length > 0 && x.every((r) => !r.cruza && !r.fora), 'Descontos: a etiqueta da situação não fica por cima do nome nem sai do cartão', x.filter((r) => r.cruza || r.fora));
    x = await page.evaluate(() => [...document.querySelectorAll('#jnCorpo .tabwrap')].map((w) => getComputedStyle(w).webkitMaskImage || getComputedStyle(w).maskImage));
    ok(x.length > 0 && x.every((m) => !m || m === 'none'), 'Descontos: a lista em cartões não leva o esmaecido de rolagem na borda', x);
    await ir('#/jornada/espelho'); await page.evaluate(() => { const s = document.querySelector('#jnCorpo [data-u=func]'); s.value = 'caio'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(600); await t.foto('espelho');
    x = await page.evaluate(() => [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].slice(0, 6).map((tr) => (tr.querySelector('td.lc-t') || {}).textContent || ''));
    ok(x.length === 6 && x.every((s) => /^\d\d\/\d\d /.test(s.trim())), 'Espelho: o título de cada dia é a data (antes era a hora da entrada)', x);
    x = await page.evaluate(() => { const tr = [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].find((r) => /04\/01/.test(r.textContent)); return tr ? [...tr.cells].filter((c) => c.classList.contains('lc-d')).map((c) => c.dataset.l + '=' + c.textContent.trim()) : null; });
    ok(x && x.includes('Entrada=07:00') && x.includes('Saída final=17:24'), 'Espelho: as quatro batidas aparecem com o nome de cada uma', x);
    await ir('#/jornada/fechamento');
    x = await page.evaluate(() => { const b = document.querySelector('#jnCorpo [data-a="fechar"]'); return b ? { travado: b.disabled, opaco: +getComputedStyle(b).opacity } : null; });
    ok(x && x.travado && x.opaco < 0.6, 'Fechamento: o botão Fechar travado aparece apagado', x);
    await t.ctx.close();
  }
  ok(!errosTodos.length, 'nenhum erro de programa', errosTodos.slice(0, 5));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} de ${total} conferências falharam.` : `\nControle de ponto (V316): tudo certo, ${total} conferências.`);
process.exit(falhas ? 1 : 0);
