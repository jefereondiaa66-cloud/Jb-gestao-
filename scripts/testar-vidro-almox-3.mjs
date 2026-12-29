#!/usr/bin/env node
// Teste da V306 (23/12/2026): "Vidro claro" no Setor do Almoxarifado, parte 3 (consultas e cadastros), no navegador, com o
// banco central simulado (scripts/lib/servidor-falso.mjs) e só dados inventados. Confere, em 17 telas:
//   1. sem a chave Vidro claro nada da parte 3 entra; e guarda, de cada tela, os indicadores e as linhas como eram;
//   2. com a chave: os MESMOS indicadores (mesmo nome, mesmo número) e as MESMAS linhas (mesmas colunas, mesmo texto);
//      o primeiro indicador em vermelho; cada linha com um quadrado só, depois das colunas, sem ficar por cima do texto e
//      sem mudar o lugar, o tamanho nem o estilo de nada na linha; nas listas em colunas, nenhuma coluna perde largura e
//      nenhuma linha fica mais alta (o espaço entre as colunas devolve o que o quadrado tomou); o mesmo em 1024, 1366 e
//      1536 px, e no celular de 360 e 412 px;
//      a cor do quadrado pela categoria ou pelo tipo do lançamento; nada estoura a tela; o título não fica sob os botões;
//   3. o que funcionava continua: tocar na linha abre o que abria, o indicador que filtra continua filtrando, pesquisar
//      redesenha a lista e os quadrados voltam; desligar a chave com a tela aberta devolve a tela de sempre por inteiro;
//   4. com a tela parada a passada do visual não fica rodando; abrir e mexer não grava nada; numa lista comprida, as
//      linhas que chegam depois ("Mostrar mais", página seguinte) também ganham o quadrado; 390 px (celular) e
//      1280 px (computador); nenhum erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-almox-3.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const FOTOS = process.argv[2] || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docsBase = (vidro) => [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Um', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Operador Exemplo' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  /* V368: este teste guarda o desenho de antes, que volta quando o dono desliga a chave “Lançamentos em cartões” */ ['config', 'aparencia', { dono: 'u_DONO', cartoes: false }],
  ['data/users/u_DONO', 'prefs', { lidas: {}, vidroClaro: vidro }],
];
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0, total = 0; const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const titulo = (t) => console.log('\n' + t);
const erros = [];

async function abrir(largura, vidro) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(largura + ': ' + String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(largura + ': console: ' + m.text()); if (/V30[356] vidro almoxarifado/.test(m.text())) erros.push(largura + ': aviso do bloco: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase(vidro) });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
  const voltar = async () => { await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(450); };
  const hash = () => page.evaluate(() => location.hash);
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `vidro-almox3-${largura}-${n}.png`), fullPage: true }); };
  const estouro = () => page.evaluate(() => {
    const W = document.documentElement.clientWidth; const corpo = document.querySelector('#conteudo') || document.body;
    const rola = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
    const fora = [...corpo.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 1 && b.height > 1 && b.right > W + 1 && s.position !== 'fixed' && s.position !== 'absolute' && !rola(e); })
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className || '').split(' ')[0] + ' (até ' + Math.round(e.getBoundingClientRect().right) + ' px)');
    return { pagina: document.documentElement.scrollWidth > W + 1, fora };
  });
  const banco = () => page.evaluate(async () => {
    await new Promise((r) => { const t0 = Date.now(); const f = () => { try { if (APP.central.estado().pendentes === 0 || Date.now() - t0 > 8000) return r(); } catch (e) { return r(); } setTimeout(f, 100); }; f(); });
    const o = []; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\//.test(k)) o.push(k + '=' + JSON.stringify(d.dados)); }); o.sort();
    return { n: o.length, docs: o.join('\n') };
  });
  return { ctx, page, ir, voltar, hash, foto, estouro, banco };
}

/* dados inventados: 8 produtos nos três estoques, saldo inicial, uma compra de hoje, três requisições na semana, uma ferramenta emprestada */
async function semear(page) {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), ...o }, null, true);
    const d = (n) => addDias(hoje(), n); const hj = hoje(); const agora = new Date().toISOString();
    await mk({ id: 'p1', nome: 'Rolamento Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade', minimo: 10 });
    await mk({ id: 'p2', nome: 'Parafuso Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ id: 'p3', nome: 'Óleo Exemplo 68', categoria: 'Peças e manutenção', unidade: 'litro', minimo: 5 });
    await mk({ id: 'e1', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par' });
    await mk({ id: 'e2', nome: 'Capacete Exemplo', categoria: 'EPI', unidade: 'unidade', ca: '12345', caValidade: d(-10) });
    await mk({ id: 't1', nome: 'Martelo Exemplo', categoria: 'Ferramentas', unidade: 'unidade' });
    await mk({ id: 'c1', nome: 'Arroz Exemplo', categoria: 'Cozinha', unidade: 'kg' });
    await mk({ id: 'l1', nome: 'Detergente Exemplo', categoria: 'Limpeza', unidade: 'unidade' });
    const aj = (id, itemId, qtd) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id, itemId, data: d(-120), tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await aj('a1', 'p1', 3); await aj('a2', 'p2', 50); await aj('a3', 'e1', 4); await aj('a4', 'e2', 2); await aj('a5', 't1', 2); await aj('a6', 'c1', 10); await aj('a7', 'l1', 6); await aj('a8', 'p3', 40);
    await gravar('almFornecedores', { id: 'fx1', nome: 'Fornecedor Exemplo', ativo: true, criadoEm: agora }, null);
    await gravar('almEntradas', { id: 'en1', criadoEm: agora, criadoPor: 'u_DONO', data: hj, fornecedorId: 'fx1', nota: 'N-1', itens: [{ itemId: 'p1', qtd: 10, preco: 25 }, { itemId: 'c1', qtd: 20, preco: 6 }], frete: 0, total: 370, totalNota: 370, forma: 'prazo', pagoVia: '', parcelas: [{ n: 1, venc: d(10), valor: 370 }], recebedor: '', obs: '', finTitulos: [] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's1', numero: 1, data: hj, setor: 'Manutenção', solicitante: 'Funcionário Exemplo Um', itens: [{ itemId: 'p3', qtd: 8, custoUnit: 22, custoTotal: 176 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's2', numero: 2, data: d(-2), setor: 'Produção', solicitante: '', itens: [{ itemId: 'p1', qtd: 2, custoUnit: 23.85, custoTotal: 47.7 }, { itemId: 'p3', qtd: 10, custoUnit: 22, custoTotal: 220 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's3', numero: 3, data: d(-3), setor: 'Cozinha', solicitante: '', itens: [{ itemId: 'c1', qtd: 4, custoUnit: 5.67, custoTotal: 22.68 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's4', numero: 4, data: d(-20), setor: 'Pátio', solicitante: '', itens: [{ itemId: 'p2', qtd: 1, custoUnit: 1, custoTotal: 1 }] }, null);
    await gravar('almFuncionarios', { id: 'pa1', jbt: 'func', nome: 'Pessoa Exemplo Um', funcao: 'Forneiro', setor: 'Produção', ativo: true, criadoEm: agora }, null);
    await gravar('almFuncionarios', { id: 'pa2', jbt: 'func', nome: 'Pessoa Exemplo Dois', funcao: 'Motorista', setor: 'Manutenção', ativo: true, criadoEm: agora }, null);
    await gravar('almEpis', { id: 'ep1', jbt: 'epi', data: d(-5), funcId: 'pa1', itemId: 'e1', qtd: 1, motivo: 'Entrega inicial', entregador: '', ca: '', criadoEm: d(-5) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    await gravar('almEpis', { id: 'ep2', jbt: 'epi', data: d(-1), funcId: 'pa2', itemId: 'e2', qtd: 1, motivo: 'Entrega inicial', entregador: '', ca: '12345', criadoEm: d(-1) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    await gravar('almInventarios', { id: 'inv1', jbt: 'inventario', data: d(-2), responsavel: 'Pessoa Exemplo', categoria: '', status: 'aberto', contagens: { p1: 11 }, resultado: null, fechadoEm: '', criadoEm: d(-2) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    await gravar('almEmprestimos', { id: 'emp1', jbt: 'emprestimo', data: d(-10), previsao: d(-3), itemId: 't1', qtd: 1, funcId: 'f1', setor: 'Produção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 8 && DATA.almSaidas.length === 4 && DATA.almEntradas.length === 1 && DATA.almAjustes.length === 8 && DATA.almEpis.length === 2 && DATA.almFuncionarios.length === 2 && DATA.almInventarios.length === 1, null, { timeout: 15000 });
}


const TELAS = ['almEntradas', 'almReqSemana', 'almMov', 'almAjustes', 'almEpis', 'almEmprestimos', 'almFuncionarios', 'almFicha/pa1', 'almPagar', 'almItens', 'almGrupos', 'almFornecedores', 'almResp', 'almEstoque', 'almInventarios', 'almInv/inv1', 'almRel'];
/* o que a tela mostra: indicadores (nome = número) e linhas (texto das colunas), sem depender da aparência */
const retrato = (page) => page.evaluate(() => {
  const N = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\b\d{2}:\d{2}\b/g, 'HH:MM').trim();   /* a hora do lançamento muda de uma abertura para outra */
  const sv = document.querySelector('#svCorpo');
  const ind = [...sv.querySelectorAll('.resumo>div')].filter((d) => !d.closest('.vd-resumo')).map((d) => [...d.children].map((c) => c.tagName + ':' + N(c.textContent)).sort().join(' | '));
  const lin = [...sv.querySelectorAll('table.tbl>tbody>tr')].map((tr) => [...tr.cells].map((c) => N(c.textContent)).join(' ¦ '));
  const bot = [...sv.querySelectorAll('button,a.btn,select,input')].length;
  return { ind, lin, colunas: [...sv.querySelectorAll('table.tbl>tbody>tr')].map((tr) => tr.cells.length).join(','), bot };
});
const parte3 = (page) => page.evaluate(() => {
  const sv = document.querySelector('#svCorpo'); const W = document.documentElement.clientWidth;
  const linhas = [...sv.querySelectorAll('table.tbl>tbody>tr[data-lc]')];
  const k1 = [...sv.querySelectorAll('.resumo>div.val3-k1')];
  const grupos = [...sv.querySelectorAll('.resumo')].filter((g) => !g.closest('.vd-resumo'));
  const prim = grupos.length && grupos[0].children.length ? grupos[0].children[0] : null;
  const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2; };
  let sobre = 0, fora = 0, semq = 0, dup = 0, naoUlt = 0, torto = 0;
  for (const tr of linhas) {
    const q = [...tr.querySelectorAll(':scope>.val3-ri')]; if (q.length === 0) { semq++; continue; } if (q.length > 1) dup++;
    if ([...tr.cells].some((c) => q[0].compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)) naoUlt++;   /* nenhuma coluna depois do quadrado: as colunas de sempre não mudam de lugar */
    const a = q[0].getBoundingClientRect(); const r = tr.getBoundingClientRect();
    if (a.left < r.left - 1 || a.right > r.right + 1 || a.top < r.top - 1 || a.bottom > r.bottom + 1 || a.right > W + 1) fora++;
    /* lista empilhada (celular, tablet ou área estreita): o quadrado fica no alto, ao lado do nome; lista em colunas: no meio da linha */
    { const empilhada = W <= 900 || tr.closest('table').classList.contains('lc-estreito'); const noAlto = a.top - r.top >= 8 && a.top - r.top <= 22; const noMeio = Math.abs((a.top + a.bottom) / 2 - (r.top + r.bottom) / 2) <= 2; if (empilhada ? !noAlto : !noMeio) torto++; }
    /* o quadrado não pode ficar por cima de texto da linha */
    const tx = [...tr.querySelectorAll('td, .alm11-c, .alm11-c *')].filter((e) => vis(e) && !e.children.length && e.textContent.trim());
    if (tx.some((e) => { const b = e.getBoundingClientRect(); return !(b.left >= a.right - 1 || b.right <= a.left + 1 || b.top >= a.bottom - 1 || b.bottom <= a.top + 1); })) sobre++;
  }
  /* o texto de cada indicador tem de caber no próprio cartão (nem para o lado, nem para baixo) */
  const vaza = grupos.flatMap((g) => [...g.children]).filter((d) => { const r = d.getBoundingClientRect(); return d.scrollWidth > d.clientWidth + 1 || [...d.children].some((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1 || b.bottom > r.bottom + 1 || b.top < r.top - 1); }); }).map((d) => d.textContent.replace(/\s+/g, ' ').trim().slice(0, 40));
  return { vaza, kps: sv.classList.contains('val3-kps'), nk1: k1.length, k1prim: !!prim && prim.classList.contains('val3-k1'), k1fundo: k1[0] ? getComputedStyle(k1[0]).backgroundImage : '', ind: grupos.reduce((n, g) => n + g.children.length, 0),
    linhas: linhas.length, semq, dup, naoUlt, fora, sobre, torto, tons: linhas.slice(0, 12).map((tr) => { const q = tr.querySelector(':scope>.val3-ri'); return q ? q.dataset.valTom : '-'; }),
    fundoq: linhas.length && linhas[0].querySelector(':scope>.val3-ri') ? getComputedStyle(linhas[0].querySelector(':scope>.val3-ri')).backgroundImage : '', tabelas: sv.querySelectorAll('table.tbl.val3-ic').length };
});
/* tira os quadrados por um instante e mede de novo: nenhuma coluna, botão ou texto da linha pode mudar de lugar, de tamanho ou de estilo
   por causa deles (o quadrado entra depois das colunas e fora do fluxo). Depois a passada tem de pôr os quadrados de volta. */
const neutro = (page) => page.evaluate(async () => {
  const sv = document.querySelector('#svCorpo');
  const P = ['display', 'borderBottomWidth', 'borderBottomStyle', 'borderTopWidth', 'textAlign', 'justifyContent', 'alignItems', 'order', 'gridColumnStart', 'gridRowStart', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'marginTop', 'marginBottom', 'flexBasis', 'flexGrow', 'position'];
  const medir = () => [...sv.querySelectorAll('table.tbl>tbody>tr[data-lc]')].map((tr) => { const rb = tr.getBoundingClientRect();
    return Math.round(rb.width) + 'x' + Math.round(rb.height) + ' ' + [...tr.children].filter((c) => !c.classList.contains('val3-ri')).map((c) => { const b = c.getBoundingClientRect(); const cs = getComputedStyle(c); const bf = getComputedStyle(c, '::before'), af = getComputedStyle(c, '::after');
      return c.tagName + '.' + c.className + '|' + [Math.round(b.left - rb.left), Math.round(b.top - rb.top), Math.round(b.width), Math.round(b.height)].join(',') + '|' + P.map((p) => cs[p]).join(';') + '|' + bf.content + '/' + bf.display + '|' + af.content + '/' + af.display; }).join(' § '); });
  const com = medir(); const n = sv.querySelectorAll('.val3-ri').length;
  sv.querySelectorAll('.val3-ri').forEach((x) => x.remove());
  const sem = medir();   /* na mesma volta: a passada do bloco só roda depois */
  /* lista em colunas: agora tira também o espaço do quadrado (a lista como é sem a parte 3) e compara a largura de cada coluna e a
     altura de cada linha. O espaço entre as colunas devolve o que o quadrado tomou: nenhuma coluna pode perder largura. */
  const emCol = [...sv.querySelectorAll('table.tbl.val3-ic')].filter((t) => { const tr = t.querySelector(':scope>tbody>tr[data-lc]'); return tr && getComputedStyle(tr).display === 'grid'; });
  const tirar = () => emCol.flatMap((t) => [...t.querySelectorAll(':scope>tbody>tr[data-lc]')].map((tr) => ({ h: Math.round(tr.getBoundingClientRect().height), w: [...tr.cells].map((c) => c.getBoundingClientRect().width), fixo: !t.classList.contains('alm11-tab') })));
  const c1 = tirar(); emCol.forEach((t) => t.classList.remove('val3-ic', 'val3-gp')); const c0 = tirar();
  const folga = sv.querySelector('.alm11-c') ? 38 : 0; /* V322: no cartão das movimentações o nome e o resumo aparecem inteiros; com o quadrado, cada um pode ocupar uma linha a mais */ let maisAlta = 0, perda = 0; c1.forEach((x, i) => { const y = c0[i]; if (!y) return; if (x.h > y.h + folga) maisAlta++; if (x.fixo) x.w.forEach((w, j) => { if (y.w[j] - w > perda) perda = y.w[j] - w; }); });
  await new Promise((z) => setTimeout(z, 300));
  const dif = com.map((x, i) => (x === sem[i] ? -1 : i)).filter((i) => i >= 0);
  return { n, dif: dif.length, onde: dif.length ? com[dif[0]].slice(0, 160) + ' ≠ ' + String(sem[dif[0]]).slice(0, 160) : '', voltou: sv.querySelectorAll('table.tbl>tbody>tr[data-lc]>.val3-ri').length,
    colunas: c1.length, maisAlta, perda: Math.round(perda * 10) / 10, marcas: sv.querySelectorAll('table.tbl.val3-ic').length };
});
const sobreCab = (page) => page.evaluate(() => { const cab = document.querySelector('.sv-corpo .sec-cab'); if (!cab) return false; const h = cab.querySelector('h1'), ac = cab.querySelector('.acoes'); if (!h || !ac || !ac.children.length || !h.offsetParent || !ac.offsetParent) return false; const a = h.getBoundingClientRect(), b = ac.getBoundingClientRect(); return !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1); });

try {
  const ANTES = {};
  for (const largura of [1280, 390]) {
    titulo(`=== sem a chave Vidro claro · ${largura} px ===`);
    const P = await abrir(largura, false); const { page, ir } = P; await semear(page); ANTES[largura] = {};
    await page.evaluate(async () => { await gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: 'a9', itemId: 'p2', data: addDias(hoje(), -100), tipo: 'entrada', qtd: 5, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: 2, criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null); }); await page.waitForFunction(() => DATA.almAjustes.length === 9);
    let limpo = true;
    for (const t of TELAS) { await ir('#/' + t, '#svCorpo'); await page.waitForTimeout(250); ANTES[largura][t] = await retrato(page);
      const n = await page.evaluate(() => document.querySelectorAll('.val3-ri,.val3-kps,.val3-k1,.val3-lg,.val3-ic').length); if (n) { limpo = false; ok(false, `${t}: sem a chave entrou peça da parte 3 (${n})`); } }
    ok(limpo, `sem a chave nada da parte 3 entra nas ${TELAS.length} telas`);
    await P.ctx.close();
  }

  for (const largura of [1280, 390]) {
    const cel = largura < 700;
    titulo(`=== com a chave Vidro claro · ${largura} px (${cel ? 'celular' : 'computador'}) ===`);
    const P = await abrir(largura, true); const { page, ir, voltar, hash, foto, estouro, banco } = P;
    await semear(page);
    await page.evaluate(async () => { await gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: 'a9', itemId: 'p2', data: addDias(hoje(), -100), tipo: 'entrada', qtd: 5, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: 2, criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null); }); await page.waitForFunction(() => DATA.almAjustes.length === 9);
    const antes = await banco();
    const T = {};
    for (const t of TELAS) {
      await ir('#/' + t, '#svCorpo'); await page.waitForTimeout(300);
      const depois = await retrato(page); const a = ANTES[largura][t]; const p = await parte3(page); T[t] = p;
      ok(JSON.stringify(a.ind) === JSON.stringify(depois.ind), `${t}: os mesmos indicadores, com o mesmo nome e o mesmo número (${depois.ind.length})`);
      ok(JSON.stringify(a.lin) === JSON.stringify(depois.lin) && a.colunas === depois.colunas, `${t}: as mesmas linhas, com as mesmas colunas e o mesmo texto (${depois.lin.length})`);
      ok(depois.bot >= a.bot, `${t}: nenhum botão, filtro ou campo saiu (${a.bot} → ${depois.bot})`);
      ok(p.kps && (p.ind === 0 ? p.nk1 === 0 : (p.nk1 === 1 && p.k1prim && /linear-gradient/.test(p.k1fundo))), p.ind ? `${t}: indicadores em cartão, só o primeiro em vermelho` : `${t}: sem indicadores, nada a marcar`);
      ok(p.semq === 0 && p.dup === 0 && p.naoUlt === 0 && p.fora === 0 && p.sobre === 0 && p.torto === 0, p.linhas ? `${t}: cada linha com um quadrado só, depois das colunas, dentro da linha, no lugar certo (no alto na lista empilhada, no meio na lista em colunas) e sem ficar por cima do texto (${p.linhas})${p.semq + p.dup + p.naoUlt + p.fora + p.sobre + p.torto ? ' → ' + JSON.stringify({ sem: p.semq, dobro: p.dup, antesDeColuna: p.naoUlt, fora: p.fora, porCima: p.sobre, foraDoLugar: p.torto }) : ''}` : `${t}: sem linhas de lista, nada a marcar`);
      if (p.ind) ok(p.vaza.length === 0, `${t}: o texto de cada indicador cabe no próprio cartão${p.vaza.length ? ' → sai do cartão: ' + p.vaza.join(' | ') : ''}`);
      if (p.linhas) { const z = await neutro(page); ok(z.n === p.linhas && z.dif === 0 && z.voltou === p.linhas && z.marcas >= 1, `${t}: o quadrado não muda o lugar, o tamanho nem o estilo de nada na linha; tirado, volta sozinho (${z.voltou})${z.dif ? ' → ' + z.dif + ' linha(s) mudam: ' + z.onde : ''}`);
        if (z.colunas) ok(z.maisAlta === 0 && z.perda <= 1, `${t}: lista em colunas, nenhuma coluna perde largura e nenhuma linha fica mais alta por causa do quadrado (${z.colunas} linhas; maior perda ${z.perda} px; ${z.maisAlta} mais altas)`); }
      { const z = await page.evaluate(async () => { const a = JB_VIDRO_ALM.contagem().vestir; await new Promise((r) => setTimeout(r, 700)); const c = JB_VIDRO_ALM.contagem(); return { n: c.vestir - a, ms: c.ms }; });
        ok(z.n <= 2, `${t}: com a tela parada, a passada do visual não fica rodando sem parar (${z.n} em 0,7 s; a última levou ${z.ms} ms)`); }
      ok(!(await sobreCab(page)), `${t}: o título não fica por baixo dos botões`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `${t}: nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`);
      if (['almEntradas', 'almMov', 'almEpis', 'almItens', 'almEstoque', 'almPagar', 'almRel'].includes(t)) await foto(t.replace(/\W/g, '-'));
    }
    titulo('Cores dos quadrados');
    ok(T.almEntradas.linhas === 1 && T.almEntradas.tons[0] === 'slate' && /linear-gradient/.test(T.almEntradas.fundoq), `Entradas: compra de almoxarifado e cozinha juntos fica cinza (${T.almEntradas.tons.join(', ')})`);
    { const r = await (async () => { await ir('#/almItens', '#svCorpo table.tbl tr[data-lc]'); return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]')].map((tr) => [tr.dataset.id, tr.querySelector(':scope>.val3-ri').dataset.valTom]))); })();
      ok(r.c1 === 'orange' && r.l1 === 'teal' && r.e1 === 'purple' && r.t1 === 'red' && r.p1 === 'slate', `Itens: a cor é a da categoria (cozinha ${r.c1}, limpeza ${r.l1}, EPI ${r.e1}, ferramenta ${r.t1}, peças ${r.p1})`); }
    { await ir('#/almMov', '#svCorpo table.tbl tr[data-lc]'); const r = await page.evaluate(() => [...document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]')].map((tr) => (tr.querySelector('td .tag') || {}).textContent.trim() + '=' + tr.querySelector(':scope>.val3-ri').dataset.valTom));
      const de = (re) => [...new Set(r.filter((x) => re.test(x)).map((x) => x.split('=')[1]))].join(',');
      ok(de(/^Saída \(requisição\)/) === 'purple' && de(/^Entrada \(compra\)/) === 'red' && de(/^Entrada sem compra/) === 'green' && de(/^EPI/) === 'purple' && de(/^Ferramenta/) === 'slate', `Movimentações: a cor diz o tipo (saída ${de(/^Saída \(req/)}, compra ${de(/^Entrada \(compra/)}, sem compra ${de(/^Entrada sem/)}, EPI ${de(/^EPI/)}, ferramenta ${de(/^Ferramenta/)})`); }
    ok(T.almEstoque.tons.includes('orange') && T.almEstoque.tons.includes('teal'), `Saldo em tabela: a cor é a da categoria (${[...new Set(T.almEstoque.tons)].join(', ')})`);

    titulo('O que funcionava continua');
    await ir('#/almEntradas', '#svCorpo table.tbl tr[data-lc]');
    await page.evaluate(() => document.querySelector('#svCorpo table.tbl>tbody>tr[data-lc]>.val3-ri').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))); await page.waitForTimeout(600);
    ok(await hash() === '#/almEntrada/en1', 'tocar na linha (até em cima do quadrado) abre a ficha da entrada, como antes');
    await voltar(); ok(await hash() === '#/almEntradas', 'o Voltar volta UMA posição');
    await ir('#/almAjustes', '#svCorpo table.tbl tr[data-lc]');
    { const n0 = await page.evaluate(() => document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]').length);
      const r = await page.evaluate(async () => { const b = [...document.querySelectorAll('#svCorpo .resumo>[role=button], #svCorpo .resumo>.alm-ui-clic')].find((x) => /Sem preço/.test(x.textContent)); if (!b) return null; b.click(); await new Promise((z) => setTimeout(z, 700));
        const b2 = [...document.querySelectorAll('#svCorpo .resumo>[role=button], #svCorpo .resumo>.alm-ui-clic')].find((x) => /Sem preço/.test(x.textContent)); const L = [...document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]')];
        return { n: L.length, on: b2.classList.contains('on'), quad: L.every((tr) => tr.querySelectorAll(':scope>.val3-ri').length === 1), marca: getComputedStyle(b2).outlineStyle }; });
      ok(r && r.n < n0 && r.n >= 1 && r.quad, `o indicador "Sem preço" continua filtrando a lista (${n0} → ${r ? r.n : '?'}) e os quadrados voltam nas linhas novas`);
      ok(r && r.on && r.marca !== 'none', 'o indicador escolhido fica marcado');
      await page.evaluate(async () => { const b = [...document.querySelectorAll('#svCorpo .resumo>[role=button], #svCorpo .resumo>.alm-ui-clic')].find((x) => /Sem preço/.test(x.textContent)); b.click(); await new Promise((z) => setTimeout(z, 600)); });
      ok(await page.evaluate(() => document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]').length) === n0, 'tocar de novo desfaz o filtro'); }
    await ir('#/almItens', '#fq');
    { await page.fill('#fq', 'arroz'); await page.waitForTimeout(700);
      const r = await page.evaluate(() => { const L = [...document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]')]; return { n: L.length, quad: L.every((tr) => tr.querySelectorAll(':scope>.val3-ri').length === 1), tom: L[0] ? L[0].querySelector(':scope>.val3-ri').dataset.valTom : '' }; });
      ok(r.n === 1 && r.quad && r.tom === 'orange', `pesquisar redesenha a lista e o quadrado volta com a cor certa (${r.n} linha, ${r.tom})`);
      await page.fill('#fq', ''); await page.waitForTimeout(500); }
    await ir('#/almFuncionarios', '#svCorpo table.tbl tr[data-lc]');
    await page.evaluate(() => document.querySelector('#svCorpo table.tbl>tbody>tr[data-lc] td.lc-t').click()); await page.waitForTimeout(600);
    ok(/^#\/almFicha\//.test(await hash()), 'tocar no funcionário abre a ficha dele');

    /* outras larguras de tela: notebook pequeno, o notebook mais comum (1366) e tela larga; no celular, o mais estreito e o mais largo */
    titulo('Outras larguras de tela');
    const LISTAS = ['almEntradas', 'almMov', 'almEpis', 'almEmprestimos', 'almFuncionarios', 'almFicha/pa1', 'almPagar', 'almItens', 'almFornecedores', 'almEstoque', 'almInventarios'];
    for (const w of (cel ? [360, 412] : [1024, 1366, 1536])) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300);
      let linhas = 0, colunas = 0; const ruim = [];
      for (const t of LISTAS) {
        await ir('#/' + t, '#svCorpo'); await page.waitForTimeout(450);
        const p = await parte3(page); linhas += p.linhas;
        if (p.semq || p.dup || p.naoUlt || p.fora || p.sobre || p.torto) ruim.push(t + ' quadrado ' + JSON.stringify({ sem: p.semq, dobro: p.dup, fora: p.fora, porCima: p.sobre, foraDoLugar: p.torto }));
        if (p.vaza.length) ruim.push(t + ' indicador vaza: ' + p.vaza.join(' | '));
        const e = await estouro(); if (e.pagina || e.fora.length) ruim.push(t + ' estoura: ' + e.fora.join(', '));
        if (p.linhas) { const z = await neutro(page); colunas += z.colunas; if (z.dif) ruim.push(t + ' o quadrado mexe na linha'); if (z.maisAlta || z.perda > 1) ruim.push(t + ' em colunas: ' + z.maisAlta + ' linha(s) mais alta(s), perda de ' + z.perda + ' px'); if (z.voltou !== p.linhas) ruim.push(t + ' o quadrado não voltou'); }
      }
      ok(ruim.length === 0 && linhas > 20, `${w} px: quadrados no lugar, indicadores dentro do cartão, nada estoura${cel ? '' : ' e, nas listas em colunas, nenhuma coluna perde largura nem linha fica mais alta'} (${linhas} linhas${cel ? '' : ', ' + colunas + ' em colunas'})${ruim.length ? ' → ' + ruim.slice(0, 4).join(' ; ') : ''}`);
    }
    await page.setViewportSize({ width: largura, height: 900 }); await page.waitForTimeout(300);

    titulo('Desligar e ligar a chave com a tela aberta');
    for (const t of ['almItens', 'almMov', 'almAjustes']) {
      await ir('#/' + t, '#svCorpo table.tbl tr[data-lc]'); await page.waitForTimeout(250);
      await page.evaluate(() => aplicarVidro(false)); await page.waitForTimeout(700);   /* só a aparência deste aparelho: não grava a preferência */
      const s = await page.evaluate(() => ({ vis: document.documentElement.classList.contains('vis-vc'), alm: document.body.classList.contains('vc-alm'), pecas: document.querySelectorAll('#conteudo .val3-ri, #conteudo .val3-kps, #conteudo .val3-k1, #conteudo .val3-lg, #conteudo .val3-ic, #conteudo .val-faixa, #conteudo .val-q').length }));
      const r0 = await retrato(page); const a = ANTES[largura][t];
      ok(!s.vis && !s.alm && s.pecas === 0, `${t}: chave desligada com a tela aberta, não sobra peça do desenho novo (${s.pecas})`);
      ok(JSON.stringify(a.ind) === JSON.stringify(r0.ind) && JSON.stringify(a.lin) === JSON.stringify(r0.lin), `${t}: e a tela é a de sempre, com os mesmos indicadores e as mesmas linhas`);
      await page.evaluate(() => aplicarVidro(true)); await page.waitForTimeout(700);
      const v = await parte3(page);
      ok(v.kps && v.linhas > 0 && v.semq === 0 && v.dup === 0, `${t}: chave ligada de novo, os cartões e os quadrados voltam (${v.linhas} linhas)`);
    }

    const depoisB = await banco();
    ok(antes.n === depoisB.n && antes.docs === depoisB.docs, `abrir e mexer não gravou nada no banco (${antes.n} = ${depoisB.n})`);

    /* lista comprida (só agora, depois de conferir que nada tinha sido gravado): as linhas que chegam depois também ganham o quadrado */
    titulo('Lista comprida: as linhas que chegam depois');
    await page.evaluate(async () => {
      for (let i = 0; i < 45; i++) await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 'sx' + i, numero: 100 + i, data: addDias(hoje(), -(i % 20)), setor: 'Produção', solicitante: '', itens: [{ itemId: ['p1', 'p3', 'c1', 'l1'][i % 4], qtd: 1, custoUnit: 2, custoTotal: 2 }] }, null);
      for (let i = 0; i < 30; i++) await gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: 'px' + i, nome: 'Produto Volume ' + String(i).padStart(2, '0'), categoria: ['Peças e manutenção', 'EPI', 'Cozinha', 'Limpeza'][i % 4], unidade: 'unidade' }, null, true);
    });
    await page.waitForFunction(() => DATA.almSaidas.length === 49 && DATA.almItens.length === 38, null, { timeout: 30000 });
    const conta = () => page.evaluate(() => { const L = [...document.querySelectorAll('#svCorpo table.tbl>tbody>tr[data-lc]')]; return { n: L.length, q: L.filter((tr) => tr.querySelectorAll(':scope>.val3-ri').length === 1).length, id: L[0] ? L[0].dataset.id || L[0].textContent.trim().slice(0, 30) : '' }; });
    const tocar = (re) => page.evaluate(async (fonte) => { const re = new RegExp(fonte, 'i'); const b = [...document.querySelectorAll('#conteudo button, #conteudo a')].find((x) => re.test(x.textContent) && x.offsetParent); if (!b) return false; b.click(); await new Promise((z) => setTimeout(z, 800)); return true; }, re.source);
    await ir('#/almMov', '#svCorpo table.tbl tr[data-lc]'); await page.waitForTimeout(400);
    { const a = await conta(); const t = await tocar(/Mostrar mais/); const b = await conta();
      ok(a.n >= 20 && a.q === a.n && t && b.n > a.n && b.q === b.n, `Movimentações: "Mostrar mais" traz mais linhas e todas ganham o quadrado (${a.q}/${a.n} → ${b.q}/${b.n})`); }
    await ir('#/almItens', '#svCorpo table.tbl tr[data-lc]'); await page.waitForTimeout(400);
    { const a = await conta(); const t = await tocar(/^\s*Próxima/); const b = await conta();
      ok(a.n >= 20 && a.q === a.n && t && b.n >= 1 && b.q === b.n && b.id !== a.id, `Itens: a página seguinte da lista também vem com o quadrado em todas as linhas (${a.q}/${a.n} → ${b.q}/${b.n})`); }
    { const e = await estouro(); ok(!e.pagina && !e.fora.length, `lista comprida: nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`); }
    await P.ctx.close();
  }
  titulo('Erros de JavaScript');
  ok(erros.length === 0, erros.length ? erros.slice(0, 5).join('\n    ') : 'nenhum erro de JavaScript');
} finally { await browser.close(); http.close(); }
console.log(`\n${total - falhas}/${total} conferências passaram`);
process.exit(falhas ? 1 : 0);
