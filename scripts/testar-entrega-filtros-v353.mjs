#!/usr/bin/env node
// Teste de ponta a ponta da V353 (Despesas de entrega sem paletes e, no celular, os filtros recolhidos num botão): a lista começa na primeira
// tela, o botão mostra quantos filtros estão ligados, o × tira um por um, a pesquisa não perde o cursor e o computador continua igual.
// Programa REAL (saida/claude.html), banco simulado, dados fictícios em memória. Pedido do Jefferson (28/12/2026). Celular (390 e 360) e computador (1300).
// Uso: node scripts/construir.mjs && node scripts/testar-entrega-filtros-v353.mjs [--fotos=pasta]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = (process.argv.find((a) => a.startsWith('--fotos=')) || '').slice(8); if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0'), A = new Date(), H = `${A.getFullYear()}-${p2(A.getMonth() + 1)}-${p2(A.getDate())}`, M = H.slice(0, 7), agora = A.toISOString();
const cr = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora };
const L = (id, nome, tipo, st, x = {}) => ['locais', id, { id, setor: 'combustivel', nome, tipo, situacao: 'Ativo', setorTrabalho: st, ...x }];
const T = (id, numero, valor, categoria, x = {}) => ({ id, tipo: 'titulo', numero, data: H, vencimento: H, valor, categoria, descricao: 'ABASTECIMENTO', beneficiarioTipo: 'Outro', beneficiario: 'POSTO TESTE', beneficiarioNome: 'POSTO TESTE', formaPrevista: 'Dinheiro', contaId: '__caixa', condicao: 'À vista', setorOrigem: 'Geral (Financeiro)',
  pagamentos: [{ id: id + '-pg', data: H, valor, forma: 'Dinheiro', contaId: '__caixa', quitacao: true, obs: 'Pago à vista no lançamento', por: 'u_DONO', em: agora }], ...cr, ...x });
const fin = { __caixa: { id: '__caixa', nome: 'Caixa (dinheiro)', tipo: 'conta', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 0, dataSaldoInicial: M + '-01', data: M + '-01' },
  fcfg: { id: 'fcfg', tipo: 'config', data: '2026-01-01', categorias: ['Combustíveis', 'Combustível para entrega', 'Combustível para terceiros', 'Fretes', 'Manutenção', 'Alimentação', 'Outras despesas'] },
  a1: T('a1', 1, 500, 'Combustível para entrega', { motorista: 'MOTORISTA ALFA', beneficiario: 'MOTORISTA ALFA', beneficiarioNome: 'MOTORISTA ALFA' }) };
const desp = {}; for (let n = 1; n <= 14; n++) desp['d' + n] = { id: 'd' + n, tipo: 'desp', numero: n, tipoDesp: n % 3 ? 'combustivel' : 'descarrego', valor: 100 + n, data: H, hora: '08:' + p2(n), motoristaId: n % 2 ? 'mt_a' : 'mt_b', veiculoId: n % 2 ? 'v1' : 'v2', viagemId: n === 1 ? 'vg1' : '', categoria: n % 3 ? 'Combustível para entrega' : 'Fretes', destino: n % 3 ? 'entregas' : 'gerais', st: n % 4 ? 'aguardando' : 'aprovado', origemLanc: 'motorista', hist: [], ...cr };
desp.vg1 = { id: 'vg1', tipo: 'viagem', numero: 1, data: H, hora: '07:00', st: 'andamento', motoristaId: 'mt_a', veiculoId: 'v1', destino: 'Cidade Exemplo', cliente: 'Cliente Teste', carga: { semCarga: false, tijolos: 8500, paletes: 20 }, hist: [], ...cr };   // paletes: viagem de antes da V353
desp.vg2 = { id: 'vg2', tipo: 'viagem', numero: 2, data: H, hora: '05:00', st: 'concluida', motoristaId: 'mt_b', veiculoId: 'v2', destino: 'Outra Cidade', carga: { semCarga: false, tijolos: 9000, paletes: 18, paletesVolta: 14 }, hist: [], ...cr };
/* cada lançamento no pedaço do mês em que o programa guarda (senão a correção gravaria num pedaço e deixaria o antigo no outro) */
const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const partes = (col, itens) => { const o = {}; Object.values(itens).forEach((r) => { const k = `${r.data.slice(0, 7)}-s${hashTxt(r.id) % 8}`; (o[k] ||= {})[r.id] = r; }); return Object.entries(o).map(([k, items]) => [col, k, { chave: k, items }]); };
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['produtos', 's10', { id: 's10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  L('v1', 'Caminhão Teste Um', 'Caminhão', 'Entrega', { identificacao: 'TST1A11' }), L('v2', 'Caminhão Teste Dois', 'Caminhão', 'Entrega', { identificacao: 'TST2B22' }),
  ['despEntCad', 'mt_a', { id: 'mt_a', tipo: 'motorista', nome: 'Motorista Alfa', situacao: 'Ativo', veiculos: ['v1'] }], ['despEntCad', 'mt_b', { id: 'mt_b', tipo: 'motorista', nome: 'Motorista Beta de Nome Comprido da Silva', situacao: 'Ativo', veiculos: ['v2'] }],
  ...partes('fin', fin), ...partes('despEnt', desp),
];
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir(w) {
  const cel = w < 900;
  const ctx = await browser.newContext(cel ? { viewport: { width: w, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(`http://127.0.0.1:${http.address().port}/saida/claude.html`);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.deMot.length > 1 && DATA.deLanc.length > 13, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => marcarSetor('combustivel'));
  return page;
}
try {
  for (const w of [390, 360, 1300]) {
    const cel = w < 900; console.log(cel ? `\nCELULAR (${w})` : `\nCOMPUTADOR (${w})`);
    const page = await abrir(w); let nf = 0;
    const esp = (ms) => page.waitForTimeout(ms), ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(1000); };
    const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${w}-${p2(++nf)}-${n}.png`) }); };
    const cabe = async (r) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${r}: cabe na largura`);
    const n = () => page.evaluate(() => document.querySelectorAll('#svCorpo tr[data-de]').length);
    const ve = (s) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && e.getBoundingClientRect().height > 1).length, s);
    const topo = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : -1; }, s);
    /* no celular, os detalhes do cartão são mostrados por estilo, a partir de data-lc-mais e data-lc-sub */
    const texto = () => page.evaluate(() => { const c = document.querySelector('#conteudo'); return c.innerText + ' ' + [...c.querySelectorAll('[data-lc-mais],[data-lc-sub]')].map((e) => (e.dataset.lcMais || '') + ' ' + (e.dataset.lcSub || '')).join(' '); });
    /* textos cortados dentro dos botões e etiquetas dos filtros */
    const corte = () => page.evaluate(() => [...document.querySelectorAll('.de-filtros :is(button,select),.de-ativos button')].filter((e) => e.offsetParent).filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1); }).map((e) => e.textContent.trim().slice(0, 30)));

    /* 1. painel sem paletes, sem buraco no fim */
    await ir('despEnt'); await foto('painel');
    const g = await page.evaluate(() => { const h = document.querySelector('.de-hero'), k = [...h.querySelectorAll('.kpi')], u = k[k.length - 1].getBoundingClientRect(), b = h.getBoundingClientRect(); return { n: k.length, buraco: Math.round(b.right - u.right), t: h.innerText }; });
    ok(g.n === 7 && g.buraco <= 24 && !/palete/i.test(await texto()), `painel: 7 indicadores, sem espaço vazio no fim (${g.buraco}px) e sem paletes`); await cabe('painel');

    /* 2. lançamentos */
    await ir('deLanc'); await foto('lancamentos'); await cabe('lançamentos');
    const total = await n(); ok(total === 15, `a lista mostra tudo do mês (${total})`);
    if (cel) {
      ok((await ve('.de-filtros select')) === 0 && (await ve('.de-filtros .jbf-per')) === 0 && (await ve('.de-filtros .de-q input')) === 1 && (await ve('.de-fbt')) === 1, 'fechado: só a pesquisa e o botão Filtros');
      const t = await topo('#svCorpo tr[data-de]'); ok(t < 780, `o primeiro lançamento aparece na primeira tela (${t}px de 780)`);
      ok((await page.textContent('.de-fbt')).replace(/\s+/g, '') === 'Filtros1' && /Período: /.test(await page.textContent('.de-ativos')), 'o botão conta 1 filtro ligado e embaixo diz qual é (o mês)');
      ok(await page.evaluate(() => { const e = document.querySelector('.de-fbt').getBoundingClientRect(), q = document.querySelector('.de-q input').getBoundingClientRect(); return e.height >= 43 && q.height >= 43 && Math.abs(e.top - q.top) < 3 && q.width > 170; }), 'pesquisa e botão na mesma linha, com altura boa para o dedo');
      await page.locator('.de-fbt').click(); await esp(250); await foto('filtros-abertos');
      ok((await ve('.de-filtros select')) === 6 && (await ve('.de-filtros .jbf-per')) === 1 && (await page.getAttribute('.de-fbt', 'aria-expanded')) === 'true' && /Fechar/.test(await page.textContent('.de-fbt')), 'tocar em Filtros abre o período e os 6 filtros'); await cabe('filtros abertos');
      ok((await corte()).length === 0, 'nada cortado nos filtros abertos' + ((await corte()).length ? ': ' + (await corte()).join(' | ') : ''));
      await page.locator('[data-f="tipo"]').selectOption('descarrego'); await esp(500);
      ok((await n()) === 4 && (await ve('.de-filtros select')) === 6, 'escolher um filtro atualiza a lista e o quadro continua aberto para escolher outro');
      await page.locator('[data-f="mot"]').selectOption('mt_b'); await esp(500); ok((await n()) === 2, 'dois filtros juntos');
      await page.locator('.de-fbt').click(); await esp(250); await foto('com-filtros');
      ok((await ve('.de-filtros select')) === 0 && /3/.test(await page.textContent('.de-fbt em')) && (await page.locator('.de-ativos .dc-chip').count()) === 3, 'fechado de novo: 3 filtros ligados, todos à vista'); await cabe('com filtros'); ok((await corte()).length === 0, 'nada cortado nas etiquetas');
      await page.locator('.de-ativos [data-tira="mot"]').click(); await esp(500); ok((await n()) === 4, 'o × tira só aquele filtro');
      await page.locator('.de-ativos [data-tira="*"]').click(); await esp(500); ok((await n()) === 15 && (await page.locator('.de-ativos').count()) === 0 && (await page.locator('.de-fbt em').count()) === 0, '"Limpar filtros" tira todos');
      await page.locator('.de-q input').click(); await page.keyboard.type('beta', { delay: 110 }); await esp(700);
      ok((await n()) === 7 && await page.evaluate(() => document.activeElement === document.querySelector('.de-q input') && document.activeElement.value === 'beta'), 'a pesquisa filtra e não perde o cursor'); await page.locator('.de-q input').fill(''); await esp(600);
      ok(await page.evaluate(() => { const t = document.querySelector('.de-tot'), a = [...t.children].map((x) => Math.round(x.getBoundingClientRect().top)); return new Set(a).size === 1 && t.scrollWidth > t.clientWidth; }), 'os totais ficam numa linha só, que corre para o lado');
    } else {
      ok((await ve('.de-fbt')) === 0 && (await ve('.de-ativos')) === 0 && (await ve('.de-filtros .jbf-per')) === 1 && (await ve('.de-filtros select')) === 2 && (await ve('.de-filtros .jbf-mais')) === 1, 'no computador a barra é a de sempre: período, 2 filtros e "Mais filtros"');
      await page.locator('[data-f="mot"]').selectOption('mt_b'); await esp(500); ok((await n()) === 7, 'o filtro do computador continua funcionando'); await page.evaluate(() => document.querySelector('.de-filtros .jbf-lim').click()); await esp(500); ok((await n()) === 15, '"Limpar" também');
    }

    /* 3. viagens */
    await ir('deViag'); await foto('viagens'); await cabe('viagens');
    { const t = (await texto()).replace(/\s+/g, ' '); ok(!/palete/i.test(t) && /8\.500 tijolos/.test(t), 'viagens: mostra os tijolos, sem paletes' + (/palete/i.test(t) ? ' · ' + t.slice(Math.max(0, t.search(/palete/i) - 60), t.search(/palete/i) + 40) : '')); }
    if (cel) {
      ok((await ve('.de-filtros select')) === 0 && (await ve('.de-fbt')) === 1, 'viagens: filtros recolhidos também');
      await page.locator('.de-fbt').click(); await esp(250); ok((await ve('.de-filtros select')) === 2, 'e abrem com um toque');
      await page.locator('[data-vf="vst"]').selectOption('concluida'); await esp(500); ok((await page.locator('#svCorpo tr[data-vg]').count()) === 1 && /Conclu/.test(await page.textContent('.de-ativos')), 'filtro por situação'); await page.locator('.de-ativos [data-tira="vst"]').click(); await esp(400);
      ok((await page.locator('#svCorpo tr[data-vg]').count()) === 2, 'o × tira'); await page.locator('.de-fbt').click();
    }
    await ir('deViag/vg2'); ok(!/palete/i.test(await texto()) && /9\.000 tijolos/.test(await texto()), 'viagem antiga, com paletes guardados: a ficha mostra só os tijolos'); await foto('viagem');
    await ir('deRel'); await cabe('relatórios'); await foto('relatorios'); if (cel) ok((await ve('.de-fbt')) === 1 && (await ve('.de-filtros select')) === 0, 'relatórios: mesmo botão');
    ok(page.erros.length === 0, 'sem erros de JavaScript' + (page.erros.length ? ': ' + page.erros.slice(0, 3).join(' | ') : ''));
    await page.context().close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
