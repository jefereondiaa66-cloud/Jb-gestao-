#!/usr/bin/env node
// Teste do Agente 11 (16/12/2026): o Histórico do Almoxarifado mais bonito e mais leve (Entradas · Requisições · Movimentações · Ajustes),
// no navegador, com o banco central simulado (scripts/lib/servidor-falso.mjs), o Vidro claro ligado e só dados inventados. Confere:
//   A. ao abrir: só os 30 mais recentes e a frase "Mostrando 30 de N"; "Mostrar mais" acrescenta 30 (nas 4 abas);
//   B. faixa de período (Este mês · Mês passado · Últimos 90 dias · Tudo): filtra certo e o período escolhido vale nas 4 abas;
//   C. cartões menores agrupados por dia (Hoje, Ontem, "seg., 14/12/2026"), no máximo 2 etiquetas, os 4 ícones fora da linha;
//   D. tocar no cartão abre o mesmo comprovante de antes (com "Ver lançamento" e "Editar"); o "⋯" continua com Visualizar, Imprimir,
//      Compartilhar e Editar;
//   E. contadores de cada aba visíveis e clicáveis no celular (390 px);
//   F. exportar leva tudo o que está no filtro e no período (não só os 30 da tela) e escreve o período no arquivo;
//   G. busca, filtros e ordenar continuam (ordenar por outra coluna tira o cabeçalho do dia);
//   H. no celular, nada do que os agentes acrescentaram (classes alm0*, alm1*, alm-ui*) fica escondido nas telas do Histórico, na ficha da
//      requisição, no Saldo em tabela, nos Inventários e nas Ferramentas emprestadas;
//   I. nada é gravado só por abrir e tocar; telas de outros setores sem mudança (lista dos Paletes igual com e sem o CSS novo, paginação de
//      sempre, ganchos só nas 3 listas do Histórico, as Movimentações dos outros setores continuam de 120 em 120); zero erros de JavaScript;
//      390 e 1280 px sem rolagem para o lado.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-historico-v268.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const FOTOS = process.argv[2] || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Um', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Operador Exemplo' }],
  ['funcionarios', 'f2', { id: 'f2', nome: 'Funcionário Exemplo Dois', situacao: 'Ativo', departamento: 'Manutenção', setor: 'Manutenção', cargo: 'Mecânico Exemplo' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  /* V368: este teste guarda o desenho de antes, que volta quando o dono desliga a chave “Lançamentos em cartões” */ ['config', 'aparencia', { dono: 'u_DONO', cartoes: false }],
  ['data/users/u_DONO', 'prefs', { lidas: {}, vidroClaro: true }],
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
const ABAS = [['almEntradas', 'Entradas', 45], ['almSaidas', 'Requisições', 35], ['almMov', 'Movimentações', 0], ['almAjustes', 'Ajustes', 40]];

async function abrir(largura, altura) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: altura } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(largura + ': ' + String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(largura + ': console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `historico-${largura}-${n}.png`) }); };
  const estouro = () => page.evaluate(() => {
    const W = document.documentElement.clientWidth; const corpo = document.querySelector('#svCorpo') || document.body;
    const rola = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
    const fora = [...corpo.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.right > W + 1 && getComputedStyle(e).position !== 'fixed' && !rola(e); })
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className || '').split(' ')[0] + ' (até ' + Math.round(e.getBoundingClientRect().right) + ' px)');
    return { pagina: document.documentElement.scrollWidth > W + 1, fora };
  });
  const banco = () => page.evaluate(async () => {
    await new Promise((r) => { const t0 = Date.now(); const f = () => { try { if (APP.central.estado().pendentes === 0 || Date.now() - t0 > 8000) return r(); } catch (e) { return r(); } setTimeout(f, 100); }; f(); });
    const o = []; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\//.test(k)) o.push(k + '=' + JSON.stringify(d.dados)); }); o.sort();
    return { n: o.length, docs: o.join('\n') };
  });
  /* o que a lista mostra agora: cartões, cabeçalhos de dia, a frase "Mostrando" e o botão "Mostrar mais" */
  const lista = () => page.evaluate(() => {
    const t = document.querySelector('#svCorpo table.alm11-tab'); const trs = t ? [...t.tBodies[0].rows].filter((r) => r.classList.contains('alm11-r')) : [];
    const cont = document.querySelector('#svCorpo [data-alm11cont], #svCorpo [data-a05cont]');
    const mais = document.querySelector('#svCorpo [data-alm11mais], #svCorpo [data-mvmais]');
    return { n: trs.length, ids: trs.map((r) => r.dataset.id || r.dataset.mv), dias: trs.filter((r) => r.classList.contains('alm11-d1')).map((r) => r.dataset.alm11dia),
      cont: cont ? cont.textContent.trim() : '', mais: mais ? mais.textContent.trim() : '', per: [...document.querySelectorAll('#svCorpo [data-alm11per].on')].map((b) => b.dataset.alm11per).join(',') };
  });
  return { ctx, page, ir, foto, estouro, banco, lista };
}

/* dados inventados: 9 produtos, 3 fornecedores, 45 entradas, 35 requisições, 40 ajustes (9 saldos iniciais), 2 ferramentas emprestadas,
   1 inventário em aberto e 30 movimentos de paletes (lista de outro setor) */
async function semear(page) {
  await page.evaluate(async () => {
    const d = (n) => addDias(hoje(), n); const agora = new Date().toISOString();
    const IT = [['p1', 'Rolamento Exemplo', 'Peças e manutenção', 'unidade', 34], ['p2', 'Parafuso Exemplo', 'Peças e manutenção', 'unidade', 0.5], ['p3', 'Óleo Exemplo', 'Lubrificantes', 'litro', 27.5],
      ['e1', 'Luva Exemplo', 'EPI', 'par', 11.8], ['c1', 'Arroz Exemplo', 'Cozinha', 'kg', 6], ['c2', 'Feijão Exemplo', 'Cozinha', 'kg', 8.7], ['l1', 'Detergente Exemplo', 'Limpeza', 'unidade', 4.4],
      ['p4', 'Correia Exemplo', 'Peças e manutenção', 'unidade', 79], ['t1', 'Martelo Exemplo', 'Ferramentas', 'unidade', 40]];
    for (const [id, nome, categoria, unidade] of IT) await gravarRegistro('almItens', { ...MODS.almItens.padrao(), id, nome, categoria, unidade }, null, true);
    for (const [id, nome] of [['fA', 'Fornecedor Exemplo Alfa'], ['fB', 'Fornecedor Exemplo Beta'], ['fC', 'Fornecedor Exemplo Gama']]) await gravar('almFornecedores', { id, nome, ativo: true, criadoEm: agora }, null);
    const P = Object.fromEntries(IT.map((x) => [x[0], x[4]])); const ids = IT.map((x) => x[0]).filter((x) => x !== 't1');
    /* saldo inicial de cada produto, bem no começo */
    let k = 0;
    for (const [id] of IT) { k++; await gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: 'ai' + k, itemId: id, data: d(-420), tipo: 'entrada', qtd: 50, motivo: 'Saldo inicial', origem: '', precoUnit: k % 3 ? P[id] : '', criadoEm: d(-420) + 'T12:00:00.000Z', criadoPor: 'u_DONO' }, null); }
    const offE = [0, 0, -1, -1].concat(Array.from({ length: 41 }, (_, i) => -(2 + i * 9)));
    for (let i = 0; i < offE.length; i++) { const n = offE[i]; const a = ids[i % ids.length], b = ids[(i + 3) % ids.length]; const itens = [{ itemId: a, qtd: 4 + (i % 5), preco: P[a] }, ...(i % 2 ? [{ itemId: b, qtd: 2, preco: P[b] }] : [])];
      const tot = Math.round(itens.reduce((s, l) => s + l.qtd * l.preco, 0) * 100) / 100;
      await gravar('almEntradas', { id: 'en' + i, criadoEm: d(n) + 'T1' + (i % 10) + ':00:00.000Z', criadoPor: 'u_DONO', data: d(n), fornecedorId: ['fA', 'fB', 'fC'][i % 3], nota: i % 4 === 3 ? '' : String(4100 + i), itens, frete: 0, total: tot, totalNota: null,
        forma: i % 3 === 2 ? 'prazo' : 'vista', pagoVia: i % 3 === 2 ? '' : 'PIX', parcelas: i % 3 === 2 ? [{ n: 1, venc: d(n + 30), valor: tot }] : [], recebedor: 'Pessoa Exemplo', obs: '', finTitulos: [] }, null); }
    const offS = [0, -1].concat(Array.from({ length: 33 }, (_, i) => -(3 + i * 10)));
    const SET = [['Manutenção', 'Funcionário Exemplo Um'], ['Cozinha', 'Cozinheira Exemplo'], ['Produção', 'Funcionário Exemplo Dois'], ['Limpeza', ''], ['Pátio', 'Funcionária Exemplo Três']];
    const ordS = offS.map((n, i) => ({ n, i })).sort((x, y) => x.n - y.n);   /* número da requisição sobe com a data */
    for (let j = 0; j < ordS.length; j++) { const { n, i } = ordS[j]; const a = ids[i % ids.length]; const [setor, sol] = SET[i % SET.length];
      await gravar('almSaidas', { id: 'sa' + i, numero: j + 1, data: d(n), setor, maquinaId: '', finalidade: i % 2 ? 'Uso diário' : '', solicitante: sol, autorizado: '', entregador: i % 3 ? 'Almoxarife Exemplo' : '', obs: '',
        itens: [{ itemId: a, qtd: 1 + (i % 3), custoUnit: P[a], custoTotal: Math.round(P[a] * (1 + (i % 3)) * 100) / 100 }], criadoEm: d(n) + 'T15:00:00.000Z', criadoPor: 'u_DONO' }, null); }
    const offA = [0, -1].concat(Array.from({ length: 29 }, (_, i) => -(2 + i * 12)));
    const MOT = ['Perda', 'Sobra encontrada', 'Avaria ou quebra', 'Devolução ao estoque', 'Vencido', 'Contagem física', 'Uso sem requisição', 'Material recuperado'];
    for (let i = 0; i < offA.length; i++) { const n = offA[i]; const s = i % 2 === 0;
      await gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: 'aj' + i, itemId: ids[i % ids.length], data: d(n), tipo: s ? 'saida' : 'entrada', qtd: 1 + (i % 3), motivo: MOT[i % MOT.length], origem: '', precoUnit: !s && i % 4 === 1 ? 5 : '', criadoEm: d(n) + 'T12:00:00.000Z', criadoPor: 'u_DONO' }, null); }
    await gravar('almEmprestimos', { id: 'emp1', jbt: 'emprestimo', data: d(-10), previsao: d(-3), itemId: 't1', qtd: 1, funcId: 'f1', setor: 'Produção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await gravar('almEmprestimos', { id: 'emp2', jbt: 'emprestimo', data: d(-2), previsao: '', itemId: 't1', qtd: 1, funcId: 'f2', setor: 'Manutenção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await gravar('almInventarios', { ...MODS.almInventarios.padrao(), id: 'inv1', data: hoje(), status: 'aberto', responsavel: 'Pessoa Exemplo', categoria: '', contagens: { p1: 9, p2: 50 }, criadoEm: agora, criadoPor: 'u_DONO' }, null);
    for (let i = 0; i < 30; i++) await gravar('paleteMov', { ...MODS.paleteMov.padrao(), id: 'pm' + i, data: d(-i), qtd: 5 + i, criadoEm: agora, criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almEntradas.length === 45 && DATA.almSaidas.length === 35 && DATA.almAjustes.length === 40 && DATA.almEmprestimos.length === 2 && DATA.paleteMov.length === 30, null, { timeout: 30000 });
}
/* as faixas de período, contadas aqui à parte (sem usar o código da tela) */
const FAIXAS = `(k)=>{const h=hoje();const y=+h.slice(0,4),m=+h.slice(5,7);const p=n=>String(n).padStart(2,'0');
  if(k==='mes')return [h.slice(0,8)+'01',h];if(k==='mesp'){const py=m===1?y-1:y,pm=m===1?12:m-1;return [py+'-'+p(pm)+'-01',py+'-'+p(pm)+'-'+p(new Date(py,pm,0).getDate())]}
  if(k==='d90'){const t=new Date(y,m-1,+h.slice(8,10)-89);return [t.getFullYear()+'-'+p(t.getMonth()+1)+'-'+p(t.getDate()),h]}return ['','']}`;
const esperado = (page, mod, k) => page.evaluate(([mod, k, F]) => { const f = (0, eval)(F)(k); const ok = (d) => (!f[0] || d >= f[0]) && (!f[1] || d <= f[1]);
  if (mod === 'almMov') return JB_MOV.estado('almox').rows.filter((r) => ok(r.data)).length;
  return (mod === 'almSaidas' ? DATA.almSaidas.filter((s) => !s.cancelado) : DATA[mod]).filter((r) => ok(String(r.data || ''))).length; }, [mod, k, FAIXAS]);

try {
  for (const [largura, altura] of [[390, 844], [1280, 900]]) {
    const cel = largura < 500;
    titulo(`=== ${largura} px (${cel ? 'celular' : 'computador'}), Vidro claro ligado ===`);
    const P = await abrir(largura, altura); const { page, ir, foto, estouro, banco, lista } = P;
    ok(await page.evaluate(() => document.documentElement.classList.contains('vis-vc') && document.documentElement.classList.contains('casca2')), 'o Vidro claro está ligado (preferência do usuário) no layout novo');
    await semear(page);

    titulo('I-1. Lista de outro setor (Paletes) e a lista genérica: igual com e sem o CSS novo; paginação de sempre');
    await ir('#/paleteMov', '#corpoLista table');
    const assinatura = () => page.evaluate(() => { const c = document.querySelector('#svCorpo');
      const st = [...c.querySelectorAll('.sec-cab, .filtros, table, tbody>tr, tbody>tr>td, .pag, .resumo')].slice(0, 160).map((e) => { const s = getComputedStyle(e); return [e.tagName, s.display, s.padding, s.margin, s.fontSize, s.color, s.backgroundColor, s.gridTemplateColumns, Math.round(e.getBoundingClientRect().height)].join('|'); });
      return { html: c.innerHTML.replace(/ style="[^"]*"/g, '').replace(/data-jbm="1"/g, ''), st: st.join('\n'), linhas: c.querySelectorAll('#corpoLista tbody>tr[data-id]').length, pag: (c.querySelector('.pag') || {}).textContent || '', alm11: c.querySelectorAll('[class*="alm11"]').length }; });
    const a1 = await assinatura();
    ok(a1.linhas === 25 && /Página 1 de 2/.test(a1.pag) && a1.alm11 === 0, `Paletes: 25 linhas por página com "Página 1 de 2", como sempre, e nada do Histórico novo (${a1.linhas} linhas)`);
    await page.evaluate(() => { document.getElementById('alm11-estilos').sheet.disabled = true; renderTela(); }); await page.waitForTimeout(600);
    const a2 = await assinatura();
    await page.evaluate(() => { document.getElementById('alm11-estilos').sheet.disabled = false; renderTela(); }); await page.waitForTimeout(600);
    const a3 = await assinatura();
    ok(a2.st === a3.st, 'Paletes: o estilo de cada parte da lista (cabeçalho, filtros, cartões, células, paginação) é o mesmo com e sem o CSS novo');
    ok(a2.html === a3.html, 'Paletes: o HTML da lista é o mesmo com e sem o CSS novo');
    const css = await page.evaluate(() => { const sel = []; const ler = (rs) => [...rs].forEach((r) => { if (r.cssRules && !r.selectorText) ler(r.cssRules); else if (r.selectorText) { let d = 0, a = ''; for (const ch of r.selectorText + ',') { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { sel.push(a.trim()); a = ''; } else a += ch; } } }); ler(document.getElementById('alm11-estilos').sheet.cssRules); return sel; });
    ok(css.length > 40 && css.every((s) => /#svCorpo\.alm11|\.alm-ui #svCorpo/.test(s)), `todas as ${css.length} regras do CSS novo valem só nas telas do Histórico (#svCorpo.alm11) ou dentro do Almoxarifado (.alm-ui)` + (css.filter((s) => !/#svCorpo\.alm11|\.alm-ui #svCorpo/.test(s)).slice(0, 3).join(' | ')));
    const ganchos = await page.evaluate(() => Object.keys(MODS).filter((k) => MODS[k] && (MODS[k].visiveis || MODS[k].depoisCorpo || MODS[k].filtrosExport)).sort().join(','));
    ok(ganchos === 'almAjustes,almEntradas,almSaidas', 'os ganchos da lista genérica só existem nas 3 listas do Histórico: ' + ganchos);
    ok(await page.evaluate(() => JB_MOV.estado('lenha').lim === 120 && JB_MOV.estado('producao').lim === 120 && JB_MOV.estado('combustivel').lim === 120), 'Movimentações da Lenha, da Produção e do Combustível continuam mostrando 120 por vez');

    const antesBanco = await banco();

    titulo('A. Ao abrir: os 30 mais recentes, "Mostrando 30 de N" e "Mostrar mais" (nas 4 abas)');
    for (const [mod, nome] of ABAS) {
      await ir('#/' + mod, '#svCorpo .alm11-per'); await page.waitForTimeout(300);
      const N = mod === 'almMov' ? await page.evaluate(() => JB_MOV.estado('almox').rows.length) : await esperado(page, mod, 'tudo');
      let L = await lista();
      const recentes = await page.evaluate(([mod, ids]) => { const dt = mod === 'almMov' ? JB_MOV.estado('almox').rows : DATA[mod]; const dia = (id) => String((dt.find((r) => (r.uid || r.id) === id) || {}).data || '');
        const todas = dt.map((r) => String(r.data || '')).sort().reverse(); const mostr = ids.map(dia); return mostr.every((x, i) => i === 0 || x <= mostr[i - 1]) && mostr[mostr.length - 1] >= todas[29]; }, [mod, L.ids]);
      ok(L.n === 30 && new RegExp('^Mostrando 30 de ' + N + '\\b').test(L.cont) && recentes, `${nome}: abre com os 30 mais recentes de ${N} ("${L.cont.slice(0, 40)}…")`);
      ok(L.per === 'tudo', `${nome}: ao abrir, o período é "Tudo"`);
      ok(new RegExp('^Mostrar mais 30 \\(faltam ' + (N - 30) + '\\)').test(L.mais) || (N - 30 < 30 && new RegExp('^Mostrar mais ' + (N - 30)).test(L.mais)), `${nome}: botão "${L.mais}"`);
      if (mod === 'almEntradas' || mod === 'almMov') await foto(mod + '-abrir');
      await page.click('#svCorpo [data-alm11mais], #svCorpo [data-mvmais]'); await page.waitForTimeout(500);
      L = await lista();
      ok(L.n === Math.min(60, N) && new RegExp('^Mostrando ' + Math.min(60, N) + ' de ' + N).test(L.cont) && (N > 60 ? !!L.mais : !L.mais), `${nome}: "Mostrar mais" acrescenta mais 30 (${L.n} na tela; ${L.cont.slice(0, 30)})`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `${nome}: nada passa da borda da tela ${e.fora.length || e.pagina ? JSON.stringify(e) : ''}`);
    }

    titulo('C. Cartões menores agrupados por dia');
    await ir('#/almEntradas', '#svCorpo table.alm11-tab'); await page.waitForTimeout(300);
    const C = await page.evaluate(() => { const trs = [...document.querySelectorAll('#svCorpo tr.alm11-r')];
      const d1 = trs.filter((r) => r.classList.contains('alm11-d1'));
      const antes = getComputedStyle(d1[0], '::before').content;
      const h = trs.slice(0, 8).map((r) => Math.round(r.getBoundingClientRect().height));
      const tags = trs.map((r) => r.querySelectorAll('.alm11-g .tag').length);
      const ic = [...document.querySelectorAll('#svCorpo tr.alm11-r .vc-rac')].filter((x) => x.checkVisibility()).length;
      const m = trs.map((r) => r.querySelector('.jbl-m')).filter((x) => x && x.checkVisibility()).length;
      const tds = trs.slice(0, 5).every((r) => [...r.cells].every((td) => !td.checkVisibility()));
      const c0 = trs[0].querySelector('.alm11-c'); return { dias: d1.map((r) => r.dataset.alm11dia), antes, h, maxTags: Math.max(...tags), ic, m, n: trs.length, tds,
        t: c0.querySelector('.alm11-t').textContent, d: c0.querySelector('.alm11-d').textContent, v: c0.querySelector('.alm11-v').textContent }; });
    ok(C.dias[0] === 'Hoje' && C.dias[1] === 'Ontem' && C.dias.slice(2).every((x) => /^[a-zçáéíóúâêô]{3}\.?, \d{2}\/\d{2}\/\d{4}$/i.test(x)), 'cabeçalho do dia: Hoje, Ontem e depois "dia da semana, dd/mm/aaaa": ' + C.dias.slice(0, 4).join(' · '));
    ok(/Hoje/.test(C.antes), 'o cabeçalho "Hoje" aparece desenhado em cima do 1º cartão do dia (' + C.antes + ')');
    ok(C.h.every((x) => x <= (cel ? 124 : 70)), `cartões menores (V322: no celular o nome e o resumo aparecem inteiros, até uma linha a mais): ${C.h.join(', ')} px de altura (antes ~220 px no celular)`);
    ok(C.maxTags <= 2, 'no máximo 2 etiquetas por cartão (o resto fica na ficha)');
    ok(C.ic === 0 && C.m === C.n, `os 4 ícones saíram da linha; o "⋯" discreto continua em todos os ${C.n} cartões`);
    ok(C.tds, 'as colunas antigas ficam escondidas por baixo (o cartão novo mostra o resumo delas)');
    const e0 = await page.evaluate(() => DATA.almEntradas.find((x) => x.id === document.querySelector('#svCorpo tr.alm11-r').dataset.id));
    ok(C.t === 'Fornecedor Exemplo ' + ({ fA: 'Alfa', fB: 'Beta', fC: 'Gama' })[e0.fornecedorId] && C.d.includes('Nota ' + e0.nota) && C.v.includes(e0.total.toFixed(2).replace('.', ',')), `cartão da entrada: "${C.t}" · "${C.d}" · ${C.v}`);
    await ir('#/almAjustes', '#svCorpo table.alm11-tab'); await page.waitForTimeout(300);
    const AJ = await page.evaluate(() => [...document.querySelectorAll('#svCorpo tr.alm11-r')].slice(0, 30).map((tr) => { const a = DATA.almAjustes.find((x) => x.id === tr.dataset.id); const k = ALM06_V263 && ALM06_V263.kardex ? null : null;
      const tx = tr.querySelector('.alm11-c').textContent; return { ok: tx.includes(a.motivo) && /saldo [\d.,−-]+ → [\d.,−-]+/.test(tx) && tx.includes('por Dono') && tr.querySelector('.alm11-c').checkVisibility(), tx }; }));
    ok(AJ.every((x) => x.ok), 'Ajustes: cada cartão mostra o motivo, o saldo antes → depois e quem lançou (visível no celular também): ' + AJ[0].tx.slice(0, 70));
    await ir('#/almMov', '#svCorpo table.alm11-tab'); await page.waitForTimeout(300);
    const MV = await page.evaluate(() => { const U = JB_MOV.estado('almox'); return [...document.querySelectorAll('#svCorpo tr.alm11-r')].slice(0, 30).map((tr) => { const r = U.rows.find((x) => x.uid === tr.dataset.mv); const tx = tr.querySelector('.alm11-c').textContent;
      return !r.est || r.sDepois == null || tx.includes('→'); }); });
    ok(MV.every(Boolean), 'Movimentações: o saldo antes → depois de cada movimento continua no cartão');
    await foto('mov-cartoes');

    titulo('D. Tocar no cartão abre o mesmo comprovante de antes; o "⋯" continua com as ações');
    /* o mesmo de antes (conferido na versão anterior com os mesmos dados): entrada e requisição abrem a ficha delas (com Editar e o documento);
       ajuste abre o comprovante com "Ver lançamento" e "Editar"; movimentação abre o comprovante da movimentação */
    const ESPERA = { almEntradas: /Registro da entrada[\s\S]*Editar/, almSaidas: /Requisição para assinar[\s\S]*Editar/, almAjustes: /Ver lançamento[\s\S]*Editar|Editar[\s\S]*Ver lançamento/, almMov: /COMPROVANTE DE MOVIMENTAÇÃO/ };
    for (const [mod, nome, rota] of [['almEntradas', 'Entrada', '#/almEntrada/'], ['almSaidas', 'Requisição', '#/almSaida/'], ['almAjustes', 'Ajuste', '#/almAjustes/'], ['almMov', 'Movimentação', null]]) {
      await ir('#/' + mod, '#svCorpo tr.alm11-r .alm11-c'); await page.waitForTimeout(300);
      const id = await page.evaluate(() => { const tr = document.querySelector('#svCorpo tr.alm11-r'); return tr.dataset.id || tr.dataset.mv; });
      await page.click('#svCorpo tr.alm11-r .alm11-t'); await page.waitForTimeout(900);
      const r = await page.evaluate(() => ({ h: location.hash, v: !!document.querySelector('.cpv-veu'), tx: (document.querySelector('.cpv-veu') || document.querySelector('#svCorpo') || {}).innerText || '' }));
      ok((rota ? r.h === rota + id : r.h === '#/almMov') && r.v === (mod === 'almAjustes' || mod === 'almMov') && ESPERA[mod].test(r.tx), `${nome}: tocar no cartão abre o mesmo de antes (${r.h}${r.v ? ', comprovante' : ', ficha'}: ${r.tx.replace(/\s+/g, ' ').slice(0, 60)}…)`);
      if (mod === 'almEntradas') await foto('comprovante');
      await page.evaluate(() => { if (window.JB_COMP1) JB_COMP1.fechar(false); }); await page.waitForTimeout(300);
      await ir('#/' + mod, '#svCorpo tr.alm11-r .jbl-m'); await page.waitForTimeout(300);
      await page.click('#svCorpo tr.alm11-r .jbl-m'); await page.waitForTimeout(350);
      const it = await page.evaluate(() => [...document.querySelectorAll('.dc-pop [role=menuitem], .dc-pop button')].map((b) => (b.childNodes[0] || b).textContent.trim()));
      ok(['Visualizar', 'Imprimir', 'Compartilhar'].every((x) => it.some((y) => y.startsWith(x))) && it.some((y) => /^(Editar|Abrir|Ir para)/.test(y) || /Editar/.test(y)) || (mod === 'almMov' && ['Visualizar', 'Imprimir', 'Compartilhar'].every((x) => it.some((y) => y.startsWith(x)))),
        `${nome}: o "⋯" abre o mesmo menu de antes: ${it.join(' · ')}`);
      await page.keyboard.press('Escape'); await page.mouse.click(5, altura - 5); await page.waitForTimeout(200);
      await page.evaluate(() => { const p = document.querySelector('.dc-pop'); if (p) p.remove(); });
    }

    titulo('B. Faixa de período: filtra certo e vale nas 4 abas');
    await ir('#/almEntradas', '#svCorpo .alm11-per');
    for (const k of ['mes', 'mesp', 'd90', 'tudo']) {
      await page.click(`#svCorpo [data-alm11per="${k}"]`); await page.waitForTimeout(500);
      const N = await esperado(page, 'almEntradas', k); const L = await lista();
      const f = await page.evaluate((F) => { const st = ui('almEntradas').f; return [st.data_de || '', st.data_ate || ''].join('..'); }, FAIXAS);
      const g = await page.evaluate(([F, k]) => (0, eval)(F)(k).join('..'), [FAIXAS, k]);
      ok(L.per === k && f === g && new RegExp('^Mostrando ' + Math.min(30, N) + ' de ' + N + '\\b').test(L.cont), `Entradas · ${k}: ${N} entrada(s) entre ${g || 'o começo e hoje'} (${L.cont.slice(0, 22)})`);
    }
    await page.click('#svCorpo [data-alm11per="mesp"]'); await page.waitForTimeout(500);
    const fx = await page.evaluate((F) => (0, eval)(F)('mesp'), FAIXAS);
    for (const [mod, nome] of ABAS.slice(1)) {
      await ir('#/' + mod, '#svCorpo .alm11-per'); await page.waitForTimeout(300);
      const N = await esperado(page, mod, 'mesp'); const L = await lista();
      const de = await page.evaluate((mod) => mod === 'almMov' ? [JB_MOV.estado('almox').de, JB_MOV.estado('almox').ate] : [ui(mod).f.data_de, ui(mod).f.data_ate], mod);
      ok(L.per === 'mesp' && de[0] === fx[0] && de[1] === fx[1] && new RegExp('^Mostrando ' + Math.min(30, N) + ' de ' + N + '\\b').test(L.cont), `${nome}: o "Mês passado" tocado em Entradas vale aqui também (${N}, ${L.cont.slice(0, 22)})`);
    }
    await foto('mov-mes-passado');
    await page.click('#svCorpo [data-alm11per="tudo"]'); await page.waitForTimeout(500);
    await ir('#/almEntradas', '#svCorpo .alm11-per'); ok((await lista()).per === 'tudo' && (await lista()).cont.startsWith('Mostrando 30 de 45'), '"Tudo" tocado nas Movimentações volta a valer nas Entradas');
    /* o período escolhido à mão no "Período" da barra de filtros fica na própria aba */
    await page.evaluate(() => { const st = ui('almAjustes'); st.f.data_de = addDias(hoje(), -5); st.f.data_ate = hoje(); });
    await ir('#/almAjustes', '#svCorpo .alm11-per'); const L5 = await lista();
    ok(L5.per === '' && await page.evaluate(() => /a /.test(document.querySelector('#svCorpo .alm11-rg').textContent)), 'período escolhido à mão: nenhum botão marcado e as datas aparecem ao lado da faixa');
    await page.evaluate(() => { const st = ui('almAjustes'); delete st.f.data_de; delete st.f.data_ate; });

    titulo('F. Exportar leva tudo o que está no filtro e no período, com o período escrito');
    await page.evaluate(() => { window.__exp = []; window.__exp0 = window.exportar; window.exportar = function () { window.__exp.push([...arguments]); }; });
    const exportar = async () => { await page.evaluate(() => { window.__exp = []; document.querySelector('#bCsv').click(); }); await page.waitForTimeout(300);
      await page.evaluate(() => { const b = [...document.querySelectorAll('.dc-pop [role=menuitem], .dc-pop button')].find((x) => /Excel/.test(x.textContent)); if (b) b.click(); }); await page.waitForTimeout(300);
      return page.evaluate(() => { const a = window.__exp[0]; return a ? { n: a[3].length, titulo: a[4], filtros: (a[5] || {}).filtros || '' } : null; }); };
    for (const [mod, nome, N] of [['almEntradas', 'Entradas', 45], ['almSaidas', 'Requisições', 35], ['almAjustes', 'Ajustes', 40]]) {
      await ir('#/' + mod, '#svCorpo #bCsv'); const x = await exportar();
      ok(x && x.n === N && /Período: todo o período/.test(x.filtros), `${nome}: exportar leva as ${N} (a tela mostra 30) e escreve "${x && x.filtros}"`);
    }
    await ir('#/almEntradas', '#svCorpo .alm11-per'); await page.click('#svCorpo [data-alm11per="mesp"]'); await page.waitForTimeout(500);
    await page.evaluate(() => { const s = document.querySelector('#svCorpo select[data-f="forma"]'); s.value = 'vista'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(400);
    const NM = await page.evaluate((F) => { const f = (0, eval)(F)('mesp'); return DATA.almEntradas.filter((e) => e.data >= f[0] && e.data <= f[1] && e.forma === 'vista').length; }, FAIXAS);
    let x = await exportar();
    ok(x && x.n === NM && /Período: mês passado \(\d{2}\/\d{2}\/\d{4} a \d{2}\/\d{2}\/\d{4}\)/.test(x.filtros) && /Pagamento: À vista/.test(x.filtros), `Entradas no "Mês passado" e à vista: exporta as ${NM} do filtro e escreve "${x && x.filtros}"`);
    await page.evaluate(() => { delete ui('almEntradas').f.forma; }); await page.click('#svCorpo [data-alm11per="tudo"]'); await page.waitForTimeout(400);
    await ir('#/almMov', '#svCorpo .alm11-per');
    const dx = await page.evaluate(() => { const d = JB_MOV.dadosExport('almox'); return { n: d.rows.length, t: JB_MOV.estado('almox').rows.length, f: d.filtros }; });
    ok(dx.n === dx.t && dx.n > 30 && /Período: todo o período/.test(dx.f), `Movimentações: exportar leva as ${dx.n} (a tela mostra 30) e escreve "${dx.f}"`);
    await page.evaluate(() => { window.exportar = window.__exp0; });

    titulo('E. Contadores de cada aba visíveis e clicáveis');
    for (const [mod, nome, sel, chave] of [['almEntradas', 'Entradas', '.alm03-clic', '_doc'], ['almSaidas', 'Requisições', '.alm04-clic', null], ['almAjustes', 'Ajustes', '.alm06-clic', '_preco']]) {
      await ir('#/' + mod, '#svCorpo ' + sel);
      const v = await page.evaluate((sel) => [...document.querySelectorAll('#svCorpo ' + sel)].map((e) => e.checkVisibility() && e.getBoundingClientRect().height > 20), sel);
      ok(v.length >= 2 && v.every(Boolean), `${nome}: os ${v.length} contadores aparecem${cel ? ' no celular (numa linha que corre para o lado)' : ''}`);
      const alvo = await page.evaluate((sel) => { const tot = linhasFiltradas(lerRota().mod).length; const e = [...document.querySelectorAll('#svCorpo ' + sel)].find((x) => +x.querySelector('b').textContent > 0 && +x.querySelector('b').textContent < tot); return e ? e.getAttribute('data-a03f') || e.getAttribute('data-a04f') || e.getAttribute('data-a06f') : ''; }, sel);
      const attr = sel === '.alm03-clic' ? 'data-a03f' : sel === '.alm04-clic' ? 'data-a04f' : 'data-a06f';
      const n0 = (await lista()).cont;
      await page.locator(`#svCorpo [${attr}="${alvo}"]`).scrollIntoViewIfNeeded(); await page.click(`#svCorpo [${attr}="${alvo}"]`); await page.waitForTimeout(500);
      const n1 = (await lista()).cont; const on = await page.evaluate(([attr, alvo]) => document.querySelector(`#svCorpo [${attr}="${alvo}"]`).classList.contains('on'), [attr, alvo]);
      const esp = await page.evaluate((mod) => linhasFiltradas(mod).length, mod);
      ok(on && n1 !== n0 && new RegExp('de ' + esp + '\\b').test(n1), `${nome}: tocar no contador filtra a lista (${n0.slice(0, 22)} → ${n1.slice(0, 22)})`);
      await page.click(`#svCorpo [${attr}="${alvo}"]`); await page.waitForTimeout(400);
      ok((await lista()).cont === n0, `${nome}: tocar de novo tira o filtro`);
      if (mod === 'almEntradas') await foto('entradas-contadores');
    }
    await ir('#/almMov', '#svCorpo .alm11-mvres');
    ok(await page.evaluate(() => [...document.querySelectorAll('#svCorpo .alm11-mvres>div')].every((e) => e.checkVisibility()) && [...document.querySelectorAll('#svCorpo [data-mvgr]')].length > 3), 'Movimentações: o resumo (lançamentos, entrou, saiu) e os botões por tipo aparecem');

    titulo('G. Busca, filtros e ordenar continuam');
    await ir('#/almEntradas', '#svCorpo #fq');
    await page.evaluate(() => { const i = document.querySelector('#fq'); i.value = 'Beta'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(500);
    let L = await lista(); const nB = await page.evaluate(() => DATA.almEntradas.filter((e) => e.fornecedorId === 'fB').length);
    const tits = await page.evaluate(() => [...document.querySelectorAll('#svCorpo tr.alm11-r .alm11-t')].map((e) => e.textContent));
    ok(tits.length && tits.every((t) => /Beta/.test(t)) && new RegExp('de ' + nB + '\\b').test(L.cont), `pesquisa "Beta": só as ${nB} entradas desse fornecedor`);
    await page.evaluate(() => { const i = document.querySelector('#fq'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(400);
    await page.evaluate(() => { const s = document.querySelector('#svCorpo select[data-f="fornecedorId"]'); s.value = 'fC'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(400);
    L = await lista(); const nC = await page.evaluate(() => DATA.almEntradas.filter((e) => e.fornecedorId === 'fC').length);
    ok(new RegExp('de ' + nC + '\\b').test(L.cont), `filtro Fornecedor: ${L.cont.slice(0, 22)} (esperado ${nC})`);
    await page.evaluate(() => { delete ui('almEntradas').f.fornecedorId; renderTela(); }); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#svCorpo th[data-o="total"]').click()); await page.waitForTimeout(400);
    L = await lista(); const tot = await page.evaluate((ids) => ids.map((i) => DATA.almEntradas.find((e) => e.id === i).total), L.ids);
    ok(tot.every((v, i) => i === 0 || v >= tot[i - 1]) && !L.dias.length && L.n === 30, 'ordenar pelo Total: os cartões seguem o total e o cabeçalho do dia some (só faz sentido na ordem por data)');
    await page.evaluate(() => { ui('almEntradas').ord = ['data', 'desc']; renderTela(); }); await page.waitForTimeout(400);
    ok((await lista()).dias[0] === 'Hoje', 'de volta à ordem por data: os dias voltam');
    await ir('#/almMov', '#svCorpo table.alm11-tab');
    await page.evaluate(() => { const th = [...document.querySelectorAll('#svCorpo table.alm11-tab th')].find((x) => /^Valor/.test(x.textContent.trim())); th.click(); }); await page.waitForTimeout(300);
    ok((await lista()).dias.length === 0, 'Movimentações: "Ordenar" por Valor tira o cabeçalho do dia; os cartões continuam');
    await ir('#/almSaidas', '#svCorpo .alm11-per');

    titulo('H. Nada do que os agentes acrescentaram fica escondido');
    const TELAS = [['#/almEntradas', 'Entradas'], ['#/almSaidas', 'Requisições'], ['#/almMov', 'Movimentações'], ['#/almAjustes', 'Ajustes'], ['#/almSaida/sa0', 'Ficha da requisição'],
      ['#/almEstoque', 'Saldo em tabela'], ['#/almInventarios', 'Inventários'], ['#/almEmprestimos', 'Ferramentas emprestadas']];
    for (const [h, nome] of TELAS) {
      await ir(h, '#svCorpo'); await page.waitForTimeout(700); await page.evaluate(() => { if (window.JB_COMP1) JB_COMP1.fechar(false); }); await page.waitForTimeout(300);
      const inv = await page.evaluate(() => { const out = [];
        document.querySelectorAll('#svCorpo [class*="alm0"], #svCorpo [class*="alm1"], #svCorpo [class*="alm-ui"]').forEach((e) => {
          if (!(e.textContent || '').trim() || e.closest('.alm08-filtros') || e.closest('tr.alm11-r > td')) return;   /* a coluna antiga que o cartão novo resume (conferido acima) */
          if (getComputedStyle(e).display === 'contents') return;   /* caixa que só agrupa: os números dentro dela são conferidos um a um */
          if (!e.checkVisibility()) out.push(String(e.className).split(' ')[0] + ' «' + e.textContent.trim().slice(0, 25) + '»'); });
        return [...new Set(out)]; });
      ok(!inv.length, `${nome}: nenhum elemento novo com texto escondido${inv.length ? ' · ' + inv.slice(0, 5).join(' | ') : ''}`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `${nome}: nada passa da borda da tela ${e.fora.length || e.pagina ? JSON.stringify(e) : ''}`);
      if (cel && /Saldo|Ferramentas|Inventários|Ficha/.test(nome)) await foto('outra-' + h.replace(/[^a-zA-Z]+/g, '-'));
    }
    await ir('#/setor-almox', '.almp-hero');
    const depoisBanco = await banco();
    ok(depoisBanco.docs === antesBanco.docs, `abrir as telas, trocar de período, "Mostrar mais", contadores, pesquisa, ordenar e exportar não gravaram nada (${antesBanco.n} documentos antes e ${depoisBanco.n} depois, todos iguais)`);
    await P.ctx.close();
  }
  titulo('Erros de JavaScript');
  ok(!erros.length, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 4).join(' | ') : ''));
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.stack || e.message)); }
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências passaram${falhas ? ` · ${falhas} FALHARAM` : ''}`);
process.exit(falhas ? 1 : 0);
