#!/usr/bin/env node
// Teste de ponta a ponta das melhorias de INVENTÁRIO E AJUSTES do almoxarifado (alm06) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo (nada de dado real, nenhum estoque verdadeiro movido):
//   A. Inventários ANTIGOS (um aberto e um fechado, sem nenhum campo novo) abrem como sempre; só abrir as telas não grava nada
//   B. Inventário NOVO pela tela: anota o saldo de abertura e a hora de cada contagem; a rota abre direto e o voltar vai pelo JBNAV
//   C. Movimento DURANTE a contagem (compra e requisição depois de contar; compra antes de contar; produto que não foi contado;
//      "Já estava contado"): a diferença certa, o "movimentou" à vista, a busca, os filtros e o progresso
//   D. Fechar: ajustes certos (sobra e falta), saldo final = contado + o que movimentou, custo médio igual, fechar de novo não repete
//   E. PROVA DE EQUIVALÊNCIA: sem movimento durante a contagem, o inventário novo e o antigo fecham IGUAIS (mesmos ajustes, saldos, custo e valor)
//   F. Ajustes: motivo, quem lançou, saldo antes e depois, os atalhos (sem preço, saldo inicial por cadastro com foto, conciliação,
//      contagem), o comprovante com todo o rastro e a exportação; ajuste de entrada e de saída com motivo; nenhum campo novo obrigatório
//   G. Custo médio e a data do ajuste do fechamento (só mostra a conta: a decisão é do dono)
//   H. Lembrete em PENDÊNCIAS, resumo pronto para o menu, celular sem rolagem para o lado, nada gravado só por abrir as telas, zero erros de JavaScript
//   I. Catálogo grande (120 produtos): a lista mostra 50 por vez, a busca acha qualquer um e o progresso conta todos
// Uso: node scripts/construir.mjs && node scripts/testar-almox-inventario-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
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

async function abrir(largura = 1280) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  const P = {
    page, ctx,
    ir: async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 10000, state: 'attached' }); },
    foto: (n) => page.screenshot({ path: join(OUT, 'inventario-' + n + '.png'), fullPage: false }),
    texto: (sel = 'body') => page.evaluate((s) => (document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' '), sel),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
    /* tudo o que o banco central (simulado) guarda do almoxarifado e do Financeiro */
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|fin|fTitulos|titulos)/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
    fecharVeus: async () => { for (let n = 0; n < 6 && (await page.locator('.veu').count()); n++) { const b = page.locator('.veu [data-r]'); if (await b.count()) await b.last().click(); else await page.keyboard.press('Escape'); await page.waitForTimeout(250); } },
    confirmarDlg: async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 6000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); },
    espera: (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }),
  };
  return P;
}
const perto = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const est = (page, id) => page.evaluate((id) => { const e = ALMOX_V52.estI(id); return { saldo: e.saldo, cm: e.cm }; }, id);
const estTodos = (page) => page.evaluate(() => Object.fromEntries(DATA.almItens.map((i) => { const e = ALMOX_V52.estI(i.id); return [i.id, { saldo: e.saldo, cm: Math.round(e.cm * 1e6) / 1e6 }]; })));
const IDS = ['it1', 'it2', 'it3', 'it4', 'it5', 'it6'];

/* dados de exemplo: 6 produtos com UMA compra cada (saldos 20, 30, 10, 8, 6 e 5). Com `antigos`, também dois inventários ANTIGOS
   (sem nenhum campo novo): um fechado, que já gerou 2 ajustes, e um aberto com uma contagem. */
async function semear(page, antigos = false) {
  await page.evaluate(async (antigos) => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    await gravarRegistro('almGrupos', { ...MODS.almGrupos.padrao(), id: 'g1', nome: 'Fixação Exemplo', categoria: 'Peças e manutenção' }, null, true);
    await mk({ id: 'it1', nome: 'Parafuso Exemplo 10mm', categoria: 'Peças e manutenção', unidade: 'unidade', local: 'Prateleira A', grupoId: 'g1' });
    await mk({ id: 'it2', nome: 'Óleo Exemplo', categoria: 'Peças e manutenção', unidade: 'L', local: 'Prateleira B' });
    await mk({ id: 'it3', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par', local: 'Armário' });
    await mk({ id: 'it4', nome: 'Cola Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ id: 'it5', nome: 'Tinta Exemplo', categoria: 'EPI', unidade: 'L', local: 'Armário' });
    await mk({ id: 'it6', nome: 'Fita Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade', local: 'Prateleira A', grupoId: 'g1' });
    await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
    const d30 = addDias(hoje(), -30), d20 = addDias(hoje(), -20), d5 = addDias(hoje(), -5);
    await gravar('almEntradas', { id: 'eA', criadoEm: d30 + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: d30, fornecedorId: 'fA', nota: 'N-1', itens: [{ itemId: 'it1', qtd: 20, preco: 4 }, { itemId: 'it2', qtd: 30, preco: 18.8 }, { itemId: 'it3', qtd: 10, preco: 12 }, { itemId: 'it4', qtd: 8, preco: 5 }, { itemId: 'it5', qtd: 6, preco: 7 }, { itemId: 'it6', qtd: 5, preco: 3 }], frete: 0, total: 0, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
    if (antigos) {
      /* inventário ANTIGO fechado (2 ajustes) e inventário ANTIGO aberto (1 contagem): só os campos que sempre existiram */
      await gravar('almAjustes', { id: 'aFa', itemId: 'it3', data: d20, tipo: 'saida', qtd: 1, motivo: 'Inventário de ' + fData(d20), inventarioId: 'invFech', criadoEm: d20 + 'T11:00:00.000Z', criadoPor: 'u_DONO' }, null);
      await gravar('almAjustes', { id: 'aFb', itemId: 'it4', data: d20, tipo: 'entrada', qtd: 2, motivo: 'Inventário de ' + fData(d20), inventarioId: 'invFech', criadoEm: d20 + 'T11:00:00.000Z', criadoPor: 'u_DONO' }, null);
      await gravar('almInventarios', { id: 'invFech', jbt: 'inventario', data: d20, responsavel: 'Pessoa Exemplo', categoria: '', status: 'fechado', contagens: { it3: 9, it4: 10 }, resultado: { ajustes: 2, valor: -2, saldos: { it3: 10, it4: 8 }, itens: 2 }, fechadoEm: d20 + 'T11:00:00.000Z', criadoEm: d20 + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
      await gravar('almInventarios', { id: 'invAb', jbt: 'inventario', data: d5, responsavel: 'Pessoa Exemplo', categoria: '', status: 'aberto', contagens: { it1: 18 }, resultado: null, fechadoEm: '', criadoEm: d5 + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    }
  }, antigos);
  await page.waitForFunction((a) => DATA.almItens.length === 6 && DATA.almEntradas.length === 1 && DATA.almInventarios.length === (a ? 2 : 0), antigos, { timeout: 15000 });
}
/* lançamentos "durante a contagem", gravados DEPOIS do momento em que o programa anotou a contagem */
const pausa = (page, ms = 60) => page.waitForTimeout(ms);
const compra = (page, id, itemId, qtd, preco = 0) => page.evaluate(async ({ id, itemId, qtd, preco }) => {
  await gravar('almEntradas', { id, criadoEm: new Date().toISOString(), criadoPor: 'u_DONO', data: hoje(), fornecedorId: 'fA', nota: 'N-' + id, itens: [{ itemId, qtd, preco }], frete: 0, total: 0, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
}, { id, itemId, qtd, preco });
const requisicao = (page, id, numero, itemId, qtd) => page.evaluate(async ({ id, numero, itemId, qtd }) => {
  const cm = ALMOX_V52.estI(itemId).cm;
  await gravar('almSaidas', { id, numero, data: hoje(), setor: 'Manutenção', maquinaId: '', finalidade: '', solicitante: 'Fulano Exemplo', autorizado: '', entregador: '', obs: '', itens: [{ itemId, qtd, custoUnit: cm, custoTotal: cm * qtd }], criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null);
}, { id, numero, itemId, qtd });
const ajuste = (page, o) => page.evaluate(async (o) => { await gravar('almAjustes', { criadoEm: new Date().toISOString(), criadoPor: 'u_DONO', data: hoje(), ...o }, null); }, o);
const digita = async (page, id, v) => { await page.fill(`[data-ivq="${id}"]`, String(v)); };
const gravado = (page, invId, itemId) => page.waitForFunction(({ invId, itemId }) => { const v = DATA.almInventarios.find((x) => x.id === invId); return v && v.contagens && v.contagens[itemId] != null && v.contagensEm && v.contagensEm[itemId]; }, { invId, itemId }, { timeout: 15000 });
const linhaTxt = (page, id) => page.evaluate((id) => { const tr = document.querySelector(`tr[data-ivl="${id}"]`); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; }, id);
/* o relatório passa pela pergunta de sempre ("Quem é o responsável por este relatório?") e abre numa tela própria (#/documento); lê o texto e volta pelo JBNAV */
async function relatorio(P) {
  const { page } = P;
  await page.click('#ivRel'); await page.waitForSelector('.rr-modal', { timeout: 8000 }); await page.click('.rr-modal [data-r="1"]');
  await page.waitForFunction(() => location.hash === '#/documento', null, { timeout: 8000 }); await page.waitForTimeout(800);
  const t = await P.texto();
  await page.evaluate(() => JBNAV.voltar()); await page.waitForSelector('#ivRel', { timeout: 8000 }); await page.waitForTimeout(500);
  return t;
}
/* o comprovante do lançamento é uma camada própria (.cpv-veu) */
async function comprovante(P, id) {
  const { page } = P;
  await page.evaluate((id) => JBNAV.ir('#/almAjustes/' + id), id); await page.waitForSelector('.cpv-veu', { timeout: 8000 }); await page.waitForTimeout(600);
  const t = await P.texto('.cpv-veu');
  await page.evaluate(() => JB_COMP1.fechar(false)); await page.waitForTimeout(400);
  return t;
}
const norm = (aj) => aj.map((a) => `${a.itemId}|${a.tipo}|${a.qtd}|${a.motivo}|${a.data}`).sort();

/* ====================================================================================================================== */
titulo('A. Inventários ANTIGOS (aberto e fechado) abrem e funcionam como sempre; só abrir as telas não grava nada');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page, true);
    const bd0 = await P.banco();
    const dia20 = await page.evaluate(() => addDias(hoje(), -20));
    await ir('#/almInventarios', '#ivNovo');
    const lista = await page.evaluate(() => [...document.querySelectorAll('table th')].map((t) => t.textContent).join('|'));   /* os títulos das colunas (a tela no Vidro claro mostra o nome de cada coluna dentro da linha) */
    const linhaF = await page.evaluate(() => { const tr = document.querySelector('tr[data-go="#/almInv/invFech"]'); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; });
    const linhaA = await page.evaluate(() => { const tr = document.querySelector('tr[data-go="#/almInv/invAb"]'); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; });
    ok(/Fechado\s+2\s+2\s/.test(linhaF), `a lista mostra o inventário antigo fechado com 2 itens contados e 2 diferenças (${linhaF})`);
    ok(/Em aberto\s+1\s/.test(linhaA) && /1 de 6/.test(linhaA), `a lista mostra o antigo aberto com o andamento "1 de 6" (${linhaA})`);
    ok(/Situação/i.test(lista) && /Andamento/i.test(lista) && /Valor da diferença/i.test(lista), `a lista ganhou a coluna de andamento e continua com situação, itens contados, diferenças e valor (${lista})`);
    await P.foto('01-lista');

    /* antigo FECHADO */
    await ir('#/almInv/invFech', '#ivRel');
    ok(!(await page.locator('#ivFechar').count()) && !(await page.locator('#ivSalvar').count()) && !(await page.locator('[data-ivq]').count()), 'o antigo fechado abre só para ver: sem "Fechar", sem "Salvar" e sem caixas de contagem');
    const tf = await P.texto();
    ok(/fechado em/i.test(tf) && /Relatório final/i.test(tf) && /2 de 6/.test(tf) && /Ajustes gerados/i.test(tf), 'o antigo fechado mostra "fechado em", o relatório final, o progresso (2 de 6) e os ajustes gerados');
    const l3 = await linhaTxt(page, 'it3');
    ok(/9/.test(l3) && /−1/.test(l3), `o produto contado aparece com o contado e a diferença pelo saldo que ficou gravado no fechamento (${l3})`);
    ok(!(await page.locator('[data-ivm="mov"]').count()), 'o antigo não tem a faixa "Movimentaram" (ele não guardou o saldo de abertura)');
    await P.foto('02-antigo-fechado');
    const doc1 = await relatorio(P);
    ok(/RELATÓRIO DE INVENTÁRIO/i.test(doc1) && /Diferenças encontradas/i.test(doc1) && /Fechado em/i.test(doc1) && /antes de o programa anotar o saldo de abertura/i.test(doc1), 'o relatório final do antigo abre, lista as diferenças e avisa que a regra é a antiga');

    /* antigo ABERTO */
    await ir('#/almInv/invAb', '#ivFechar');
    const ta = await P.texto();
    ok(await page.inputValue('[data-ivq="it1"]') === '18' && await page.locator('[data-ivq]').count() === 6, 'o antigo aberto traz a contagem que já tinha (18 parafusos) e uma caixa para cada produto');
    const l1 = await linhaTxt(page, 'it1');
    ok(/20/.test(l1) && /−2/.test(l1), `a diferença do antigo continua contado − saldo de agora (18 − 20 = −2): ${l1}`);
    const como = await page.evaluate(() => (document.querySelector('.alm06-como') || {}).textContent || '');
    ok(/antes de o programa anotar o saldo de abertura/.test(como) && !(await page.locator('[data-ivm="mov"]').count()), 'o antigo avisa que a diferença é contra o saldo de agora e não mostra "Movimentaram"');
    ok(/1 de 6/.test(ta) && /Faltam contar/i.test(ta), 'o progresso aparece: 1 de 6 contados e 5 faltam');
    /* nenhuma gravação por abrir/rolar/filtrar */
    await page.fill('#ivQ', 'tinta'); await page.waitForTimeout(400);
    ok(await page.locator('tr[data-ivl]').count() === 1, 'a busca "tinta" deixa só o produto da tinta na lista');
    await page.fill('#ivQ', ''); await page.waitForTimeout(400);
    await page.click('[data-ivm="falta"]'); await page.waitForTimeout(250);
    ok(await page.locator('tr[data-ivl]').count() === 5, 'o botão "Faltam contar" mostra só os 5 que faltam');
    await ir('#/almAjustes'); await ir('#/almInventarios', '#ivNovo');
    ok(bd0 === await P.banco(), 'nada foi gravado só por abrir a lista, os dois inventários antigos, buscar, filtrar e abrir os ajustes');

    /* o antigo aberto fecha como sempre: diferença contra o saldo de agora */
    await ir('#/almInv/invAb', '#ivFechar');
    const A0 = await estTodos(page);
    await page.click('#ivFechar'); await page.waitForSelector('.veu .btn.pri', { timeout: 8000 });
    const conf = await P.texto('.veu');
    ok(/Fechar o inventário\?/.test(conf) && /5 itens ficaram sem contagem/.test(conf) && /1 item com diferença/.test(conf), `o aviso de fechar diz quantos ficaram sem contagem e quantos têm diferença (${conf.slice(0, 160)}...)`);
    await P.confirmarDlg();
    await P.espera(() => DATA.almInventarios.find((x) => x.id === 'invAb').status === 'fechado');
    const r = await page.evaluate(() => ({ aj: DATA.almAjustes.filter((a) => a.inventarioId === 'invAb').map((a) => ({ i: a.itemId, t: a.tipo, q: a.qtd, d: a.data, m: a.motivo })), res: DATA.almInventarios.find((x) => x.id === 'invAb').resultado, inv: DATA.almInventarios.find((x) => x.id === 'invAb') }));
    ok(r.aj.length === 1 && r.aj[0].i === 'it1' && r.aj[0].t === 'saida' && r.aj[0].q === 2 && r.aj[0].d === (await page.evaluate(() => addDias(hoje(), -5))) && /^Inventário de /.test(r.aj[0].m), 'o antigo fecha igual a antes: 1 ajuste de saída de 2 parafusos, com a DATA DO INVENTÁRIO e o motivo "Inventário de DD/MM/AAAA"');
    ok(r.res && r.res.ajustes === 1 && r.res.itens === 1 && !('regra' in r.res) && !('esperados' in r.res) && r.inv.regraRef === undefined && r.inv.abertoEm === undefined && r.inv.contagensEm === undefined, 'o resultado do antigo fica só com os campos de sempre (nenhum campo novo foi acrescentado a ele)');
    const A1 = await estTodos(page);
    ok(A1.it1.saldo === 18 && perto(A1.it1.cm, A0.it1.cm) && IDS.slice(1).every((k) => A1[k].saldo === A0[k].saldo && perto(A1[k].cm, A0[k].cm)), 'o saldo do parafuso ficou em 18 (= o contado) e nenhum custo médio mudou');
  } catch (e) { ok(false, 'erro no roteiro (A): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('B, C e D. Inventário NOVO: saldo de abertura, movimento durante a contagem, busca e filtros, fechar');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page, false);
    await ir('#/almInventarios', '#ivNovo');
    await P.foto('03-lista-vazia');
    ok(/Nenhum inventário ainda/.test(await P.texto()), 'sem inventário nenhum a lista explica como começar');
    /* ---------- B. abrir um inventário novo ---------- */
    await page.click('#ivNovo'); await page.waitForSelector('#ivD');
    ok(await page.locator('#ivC').count() === 1 && await page.locator('#ivR').count() === 1, 'a janela "Novo inventário" abre com data, responsável e categoria');
    const txtNovo = await P.texto('.veu');
    ok(/anota o saldo de cada produto/.test(txtNovo) && /movimentou/.test(txtNovo), 'a janela explica que o programa anota o saldo de cada produto e que o que movimentar não vira diferença');
    await page.fill('#ivR', 'Pessoa Exemplo');
    await page.locator('.veu .btn.pri').last().click();
    await page.waitForSelector('#ivSalvar', { timeout: 10000 });
    const inv = await page.evaluate(() => DATA.almInventarios[0]);
    ok(/#\/almInv\//.test(await page.evaluate(() => location.hash)) && inv.status === 'aberto', 'depois de criar, a tela abre direto no inventário novo (rota #/almInv/<id>)');
    ok(inv.regraRef === 'saldo-abertura' && /^\d{4}-\d\d-\d\dT/.test(inv.abertoEm) && inv.saldosAbertura && inv.saldosAbertura.it1 === 20 && inv.saldosAbertura.it2 === 30 && inv.saldosAbertura.it3 === 10 && inv.saldosAbertura.it4 === 8 && inv.saldosAbertura.it5 === 6 && inv.saldosAbertura.it6 === 5,
      'o inventário novo guardou a regra, a hora da abertura e o saldo de cada produto (20, 30, 10, 8, 6 e 5)');
    ok(Object.keys(inv.contagens || {}).length === 0 && inv.contagensEm === undefined, 'ele nasce sem nenhuma contagem e sem horas de contagem');
    const ID = inv.id;
    /* voltar pelo JBNAV e abrir direto pela rota */
    await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(500);
    ok(await page.evaluate(() => location.hash) === '#/almInventarios', 'o voltar (JBNAV.voltar) leva de volta à lista de inventários');
    await ir('#/almInv/' + ID, '#ivFechar');
    ok(/em aberto desde/.test(await P.texto()) && /0 de 6/.test(await P.texto()), 'abrir direto pela rota mostra "em aberto desde …" e o progresso 0 de 6');
    ok(await page.evaluate(() => typeof ALM06_V263.resumoInventarios === 'function' && /^Inventário: aberto desde \d\d\/\d\d\/\d{4}, 0 produtos contados de 6$/.test(ALM06_V263.resumoInventarios().texto)), 'o resumo pronto para o menu diz "Inventário: aberto desde DD/MM/AAAA, 0 produtos contados de 6"');

    /* ---------- C. contar e movimentar ---------- */
    const A0 = await estTodos(page);
    await digita(page, 'it1', 20); await gravado(page, ID, 'it1');          /* confere (20 = 20) */
    await digita(page, 'it3', 8); await gravado(page, ID, 'it3');           /* contou 8, o sistema tinha 10: falta 2 */
    const hora = await page.evaluate((ID) => DATA.almInventarios.find((x) => x.id === ID).contagensEm, ID);
    ok(Object.keys(hora).length === 2 && /^\d{4}-\d\d-\d\dT/.test(hora.it1), 'cada contagem digitada guardou a hora em que foi feita (contagensEm)');
    await pausa(page, 80);
    await compra(page, 'eB', 'it1', 10, 4);                                  /* chega compra DEPOIS de contar os parafusos */
    await requisicao(page, 'sB', 5, 'it3', 1);                                /* sai 1 luva DEPOIS de contar as luvas */
    await pausa(page, 80);
    await compra(page, 'eC', 'it2', 5, 20);                                   /* a compra do óleo chega ANTES de contar o óleo */
    await pausa(page, 80);
    await page.evaluate(() => renderTela()); await page.waitForSelector('[data-ivq="it2"]'); await page.waitForTimeout(300);
    await digita(page, 'it2', 33); await gravado(page, ID, 'it2');           /* tinha 35 (30 + 5), contou 33: faltam 2 */
    await pausa(page, 80);
    await ajuste(page, { id: 'ajMov', itemId: 'it4', tipo: 'entrada', qtd: 3, motivo: 'Devolução ao estoque' });   /* mexeu num produto que NÃO foi contado */
    await digita(page, 'it5', 10); await gravado(page, ID, 'it5');           /* a tinta: contou 10 (o sistema dizia 6) */
    await digita(page, 'it6', 7); await gravado(page, ID, 'it6');            /* a fita: contou 7 (o sistema dizia 5): sobram 2 */
    await pausa(page, 80);
    await compra(page, 'eD', 'it5', 4, 7);                                    /* lançam a compra de 4 litros de tinta DEPOIS de contar, mas o material já estava na prateleira */
    await pausa(page, 120);
    await page.evaluate(() => renderTela()); await page.waitForSelector('[data-ivq="it5"]'); await page.waitForTimeout(400);
    const SD = await estTodos(page);
    ok(SD.it1.saldo === 30 && SD.it2.saldo === 35 && SD.it3.saldo === 9 && SD.it4.saldo === 11 && SD.it5.saldo === 10 && SD.it6.saldo === 5, `saldos de agora, com os lançamentos da contagem: ${IDS.map((k) => SD[k].saldo).join(', ')}`);
    const t1 = await linhaTxt(page, 'it1'), t2 = await linhaTxt(page, 'it2'), t3 = await linhaTxt(page, 'it3'), t4 = await linhaTxt(page, 'it4'), t5 = await linhaTxt(page, 'it5'), t6 = await linhaTxt(page, 'it6');
    ok(/Confere/.test(t1) && /entrou \+10/.test(t1) && /depois de contar: \+10/.test(t1) && /não é diferença/.test(t1), `PARAFUSOS: contou 20 e DEPOIS entrou compra de 10 (saldo 30): confere e mostra "movimentou" (a regra de antes diria −10 de diferença): ${t1}`);
    ok(/−2/.test(t3) && /saiu −1/.test(t3) && /depois de contar: −1/.test(t3), `LUVAS: contou 8, o sistema tinha 10 na hora de contar e DEPOIS saiu 1 por requisição: a diferença é −2 (a regra de antes diria −1 e perderia a saída): ${t3}`);
    await P.foto('04-contagem-com-movimento');
    const esperados = await page.evaluate((ID) => { const v = DATA.almInventarios.find((x) => x.id === ID); return Object.fromEntries(['it1', 'it2', 'it3', 'it4', 'it5', 'it6'].map((k) => { const o = ALM06_V263.item(v, k, v.contagens[k]); return [k, { esp: o.esperado, mov: o.mov, dep: o.movDepois }]; })); }, ID);
    ok(esperados.it1.esp === 20 && esperados.it1.mov === 10 && esperados.it1.dep === 10, `parafusos: saldo esperado NA HORA da contagem = 20 (30 − 10 que chegaram depois); movimentou +10 desde a abertura (${JSON.stringify(esperados.it1)})`);
    ok(esperados.it3.esp === 10 && esperados.it3.mov === -1 && esperados.it3.dep === -1, `luvas: o sistema tinha 10 na hora de contar (agora 9 porque saiu 1 depois); contou 8: falta 2, e a saída de 1 continua no estoque (${JSON.stringify(esperados.it3)})`);
    ok(esperados.it2.esp === 35 && esperados.it2.mov === 5 && esperados.it2.dep === 0, `óleo: a compra chegou ANTES de contar, então o saldo esperado já é 35 e a diferença é de −2 (${JSON.stringify(esperados.it2)})`);
    ok(/falta contar/.test(t4) && /entrou \+3/.test(t4) && !/depois de contar/.test(t4), `COLA (não contada): aparece "falta contar" e "entrou +3", sem diferença: ${t4}`);
    ok(esperados.it5.esp === 6 && esperados.it5.dep === 4 && !!(await page.locator('[data-ivja="it5"]').count()), `TINTA: contou 10, a compra de 4 foi lançada depois: aparece o botão "Já estava contado" (saldo esperado ${esperados.it5.esp})`);
    ok(/\+4/.test(t5), `TINTA, antes de tocar no botão: diferença +4 (10 contados − 6 esperados): ${t5}`);
    ok(/\+2/.test(t6) && !/movimentou|entrou|saiu/.test(t6), `FITA: contou 7, o sistema tinha 5: sobram 2, sem movimento: ${t6}`);
    /* painel: progresso, faixas, filtros */
    const tx = await P.texto();
    ok(/5 de 6/.test(tx) && /83%/.test(tx), 'progresso: "5 de 6 produtos contados (83%)"');
    ok(await page.locator('.alm06-clic[data-ivm="falta"] b').innerText() === '1' && await page.locator('.alm06-clic[data-ivm="dif"] b').innerText() === '4' && await page.locator('.alm06-clic[data-ivm="mov"] b').innerText() === '5', 'as faixas: 1 falta contar, 4 com diferença e 5 movimentaram durante a contagem');
    await page.click('.alm06-clic[data-ivm="dif"]'); await page.waitForTimeout(300);
    ok(await page.locator('tr[data-ivl]').count() === 4, 'tocar em "Com diferença" deixa só os 4 produtos com diferença (óleo, luvas, tinta e fita)');
    await page.click('.alm06-clic[data-ivm="mov"]'); await page.waitForTimeout(300);
    ok(await page.locator('tr[data-ivl]').count() === 5, 'tocar em "Movimentaram durante a contagem" mostra os 5 que movimentaram');
    await page.click('.alm06-clic[data-ivm="falta"]'); await page.waitForTimeout(300);
    ok(await page.locator('tr[data-ivl]').count() === 1 && await page.locator('tr[data-ivl="it4"]').count() === 1, 'tocar em "Faltam contar" mostra só a cola');
    await page.click('[data-ivm="todos"]'); await page.waitForTimeout(250);
    await page.selectOption('#ivCat', 'EPI'); await page.waitForTimeout(250);
    ok(await page.locator('tr[data-ivl]').count() === 2, 'o filtro de categoria (EPI) deixa 2 produtos');
    await page.selectOption('#ivCat', ''); await page.selectOption('#ivGrp', 'g1'); await page.waitForTimeout(250);
    ok(await page.locator('tr[data-ivl]').count() === 2 && await page.locator('tr[data-ivl="it1"]').count() === 1, 'o filtro de grupo (Fixação Exemplo) deixa os 2 produtos do grupo');
    await page.selectOption('#ivGrp', ''); await page.selectOption('#ivLoc', 'Armário'); await page.waitForTimeout(250);
    ok(await page.locator('tr[data-ivl]').count() === 2, 'o filtro de local (Armário) deixa os 2 produtos desse local');
    await page.selectOption('#ivLoc', ''); await page.fill('#ivQ', 'parafuso'); await page.waitForTimeout(400);
    ok(await page.locator('tr[data-ivl]').count() === 1, 'a busca por "parafuso" acha o produto');
    await page.fill('#ivQ', ''); await page.waitForTimeout(400);
    ok(await page.locator('tr[data-ivl]').count() === 6, 'sem filtro, a lista volta com os 6 produtos');

    /* "Já estava contado" */
    const antesJa = await page.evaluate((ID) => DATA.almInventarios.find((x) => x.id === ID).contagens.it5, ID);
    await page.click('[data-ivja="it5"]'); await page.waitForTimeout(700);
    const aposJa = await page.evaluate((ID) => { const v = DATA.almInventarios.find((x) => x.id === ID); return { q: v.contagens.it5, em: v.contagensEm.it5, o: ALM06_V263.item(v, 'it5', v.contagens.it5) }; }, ID);
    ok(aposJa.q === antesJa && aposJa.o.esperado === 10 && aposJa.o.depois.length === 0, '"Já estava contado" só muda a hora anotada da contagem da tinta: o número contado (10) fica igual e o saldo esperado passa a ser o de agora (10)');
    ok(/Confere/.test(await linhaTxt(page, 'it5')), 'a tinta agora confere (10 = 10): o lançamento da compra não vira diferença nem fica em dobro');

    /* relatório parcial */
    const doc2 = await relatorio(P);
    ok(/RELATÓRIO DE INVENTÁRIO/i.test(doc2) && /parcial/i.test(doc2) && /Movimentaram durante a contagem/i.test(doc2) && /Diferenças encontradas/i.test(doc2) && /Produtos sem contagem \(1\)/i.test(doc2), 'o relatório parcial lista as diferenças, o que movimentou durante a contagem e o que ficou sem contar');

    /* ---------- D. fechar ---------- */
    const antes = await estTodos(page);
    const bdAntes = await page.evaluate(() => DATA.almAjustes.length);
    await page.click('#ivFechar'); await page.waitForSelector('.veu .btn.pri', { timeout: 8000 });
    const conf2 = await P.texto('.veu');
    ok(/1 item ficaram sem contagem/.test(conf2) && /3 itens com diferença/.test(conf2) && /data da contagem/.test(conf2) && /entrada ou saída depois de contados/.test(conf2), `o aviso de fechar: 1 sem contagem, 3 com diferença, a data da contagem e o que movimentou depois de contado (${conf2.slice(0, 200)}...)`);
    await P.foto('05-confirmar-fechar');
    await P.confirmarDlg();
    await P.espera((ID) => DATA.almInventarios.find((x) => x.id === ID).status === 'fechado', ID);
    await page.waitForTimeout(400);
    const fim = await page.evaluate((ID) => ({ v: DATA.almInventarios.find((x) => x.id === ID), aj: DATA.almAjustes.filter((a) => a.inventarioId === ID).map((a) => ({ i: a.itemId, t: a.tipo, q: a.qtd, d: a.data, m: a.motivo })) }), ID);
    const por = Object.fromEntries(fim.aj.map((a) => [a.i, a]));
    ok(fim.aj.length === 3 && por.it2 && por.it2.t === 'saida' && por.it2.q === 2 && por.it3 && por.it3.t === 'saida' && por.it3.q === 2 && por.it6 && por.it6.t === 'entrada' && por.it6.q === 2, `o fechamento lançou 3 ajustes certos: óleo −2, luvas −2 e fita +2 (${fim.aj.map((a) => a.i + ':' + a.t + ':' + a.q).join(', ')})`);
    ok(!por.it1 && !por.it4 && !por.it5, 'parafusos (compra depois de contar), cola (não contada) e tinta ("já estava contado") NÃO geraram ajuste');
    ok(fim.aj.every((a) => /^Inventário de \d\d\/\d\d\/\d{4}$/.test(a.m) && a.d === fim.v.data), 'todos os ajustes levam o motivo "Inventário de DD/MM/AAAA" e a data do inventário (como sempre)');
    const dep = await estTodos(page);
    ok(dep.it1.saldo === 30 && dep.it2.saldo === 33 && dep.it3.saldo === 7 && dep.it4.saldo === 11 && dep.it5.saldo === 10 && dep.it6.saldo === 7, `saldo final = contado + o que movimentou depois: parafusos 30, óleo 33, luvas 7 (8 contadas − 1 que saiu), cola 11, tinta 10 e fita 7 (${IDS.map((k) => dep[k].saldo).join(', ')})`);
    ok(IDS.every((k) => perto(dep[k].cm, antes[k].cm)), 'o custo médio de todos os produtos continua o mesmo depois de fechar');
    const res = fim.v.resultado;
    ok(res.regra === 'saldo-abertura' && res.ajustes === 3 && res.itens === 5 && res.esperados.it1 === 20 && res.esperados.it3 === 10 && res.mov.it1 === 10 && res.movDepois.it1 === 10 && res.mov.it4 === 3 && perto(res.valor, -2 * dep.it2.cm - 2 * dep.it3.cm + 2 * dep.it6.cm, 0.005), `o resultado guarda a regra, o saldo esperado de cada produto contado e o que movimentou (valor das diferenças ${res.valor})`);
    ok(fim.v.status === 'fechado' && !!fim.v.fechadoEm && !(await page.locator('#ivFechar').count()) && /Relatório final/.test(await P.texto()), 'a tela do inventário fechado mostra "Relatório final" e não deixa mais fechar nem contar');
    await P.foto('06-fechado');
    const idem = await page.evaluate(async (ID) => { const v = DATA.almInventarios.find((x) => x.id === ID); try { await ALMOX_V52.contagem.fechar(v, {}); return 'sem erro'; } catch (e) { return e.message; } }, ID);
    ok(/já foi fechada/.test(idem) && await page.evaluate(() => DATA.almAjustes.length) === bdAntes + 3, `fechar de novo é barrado (${idem}) e não repete nenhum ajuste`);
    const idem2 = await page.evaluate(async (ID) => { const v = DATA.almInventarios.find((x) => x.id === ID); try { await ALMOX_V52.contagem.salvar(v, { it1: 1 }); return 'sem erro'; } catch (e) { return e.message; } }, ID);
    ok(/já foi fechada/.test(idem2), 'depois de fechado, não se aceita mais contagem');
    const doc3 = await relatorio(P);
    ok(/Fechado em/i.test(doc3) && /Valor das diferenças/i.test(doc3) && /Movimentaram durante a contagem/i.test(doc3) && /virou um ajuste de entrada/i.test(doc3), 'o relatório final mostra o fechamento, o valor e o que movimentou');
    /* lista de inventários depois */
    await ir('#/almInventarios', '#ivNovo');
    const ln = await page.evaluate(() => document.querySelector('tbody tr').innerText.replace(/\s+/g, ' '));
    ok(/Fechado\s+5\s+3\s/.test(ln), `a lista mostra o novo como fechado, 5 contados e 3 diferenças (${ln})`);
    ok(await page.evaluate(() => /^Nenhum inventário em aberto$/.test(ALM06_V263.resumoInventarios().texto)), 'depois de fechado, o resumo para o menu diz "Nenhum inventário em aberto"');
  } catch (e) { ok(false, 'erro no roteiro (B a D): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('E. PROVA: sem movimento durante a contagem, o inventário novo e o antigo fecham IGUAIS');
{
  const contagens = { it1: 18, it2: 30, it3: 11, it5: 6, it6: 4 };   /* −2, confere, +1, confere, −1; a cola (it4) fica sem contar */
  const feito = {};
  for (const modo of ['antigo', 'novo']) {
    const P = await abrir(); const { page } = P;
    try {
      await semear(page, false);
      const r = await page.evaluate(async ({ modo, contagens }) => {
        const dia = addDias(hoje(), -2);
        let rec;
        if (modo === 'antigo') { rec = { id: 'invX', jbt: 'inventario', data: dia, responsavel: 'Pessoa Exemplo', categoria: '', status: 'aberto', contagens: {}, resultado: null, fechadoEm: '', criadoEm: dia + 'T09:00:00.000Z', criadoPor: 'u_DONO' }; }
        else { rec = ALM06_V263.novoInventario({ data: dia, responsavel: 'Pessoa Exemplo', categoria: '' }); rec.id = 'invX'; }
        await gravar('almInventarios', rec, null);
        const K = ALMOX_V52.contagem;
        const v0 = DATA.almInventarios.find((x) => x.id === 'invX');
        /* conta em dois lotes, como na tela (salvar aos poucos) e fecha levando o que ficou digitado */
        await K.salvar(v0, { it1: contagens.it1, it2: contagens.it2 });
        const v1 = DATA.almInventarios.find((x) => x.id === 'invX');
        const prevDifs = K.difs(v1, { ...v1.contagens, ...contagens });
        await K.fechar(v1, { it3: contagens.it3, it5: contagens.it5, it6: contagens.it6 });
        const fim = DATA.almInventarios.find((x) => x.id === 'invX');
        return { prev: { n: prevDifs.difs.length, valor: prevDifs.valor, sem: prevDifs.sem, contados: prevDifs.contados },
          aj: DATA.almAjustes.filter((a) => a.inventarioId === 'invX').map((a) => ({ itemId: a.itemId, tipo: a.tipo, qtd: a.qtd, motivo: a.motivo, data: a.data })),
          res: { ajustes: fim.resultado.ajustes, valor: fim.resultado.valor, itens: fim.resultado.itens, saldos: fim.resultado.saldos }, regra: fim.resultado.regra || null, ref: fim.regraRef || null,
          est: Object.fromEntries(DATA.almItens.map((i) => [i.id, { s: ALMOX_V52.estI(i.id).saldo, cm: Math.round(ALMOX_V52.estI(i.id).cm * 1e6) / 1e6, v: Math.round(ALMOX_V52.estI(i.id).valor * 100) / 100 }])), status: fim.status };
      }, { modo, contagens });
      feito[modo] = r;
    } catch (e) { ok(false, 'erro no roteiro (E, ' + modo + '): ' + (e && e.stack || e.message)); }
    await P.ctx.close();
  }
  if (feito.antigo && feito.novo) {
    const a = feito.antigo, n = feito.novo;
    ok(a.status === 'fechado' && n.status === 'fechado' && a.ref === null && a.regra === null && n.ref === 'saldo-abertura' && n.regra === 'saldo-abertura', 'um inventário foi aberto pela regra antiga (sem saldo de abertura) e o outro pela nova; os dois foram fechados');
    ok(JSON.stringify(norm(a.aj)) === JSON.stringify(norm(n.aj)) && a.aj.length === 3, `os ajustes são IGUAIS (item, tipo, quantidade, motivo e data): ${norm(a.aj).join(' ; ')}`);
    ok(JSON.stringify(a.res) === JSON.stringify(n.res), `o resultado do fechamento é igual (ajustes, valor, itens e saldos): ${JSON.stringify(n.res)}`);
    ok(JSON.stringify(a.est) === JSON.stringify(n.est), 'saldo, custo médio e valor de TODOS os produtos são iguais depois de fechar');
    ok(a.prev.n === n.prev.n && a.prev.valor === n.prev.valor && a.prev.sem === n.prev.sem && a.prev.contados === n.prev.contados, `a conta de "quantos têm diferença e quanto valem" antes de fechar também é igual (${n.prev.n} diferenças, ${n.prev.valor}, ${n.prev.sem} sem contar)`);
    ok(a.est.it1.s === 18 && a.est.it3.s === 11 && a.est.it6.s === 4 && a.est.it4.s === 8, 'e o estoque ficou como o contado (18, 11 e 4); a cola, que não foi contada, continua com 8');
  }
}

/* ====================================================================================================================== */
titulo('F. Ajustes: motivo, quem lançou, saldo antes e depois, atalhos, comprovante, exportação, entrada e saída com motivo');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page, true);
    await page.evaluate(async () => {
      const d = (n) => addDias(hoje(), -n); const em = (n) => d(n) + 'T08:00:00.000Z';
      const base = { origem: 'estoque-produtos', criadoPor: 'u_DONO' };
      await gravar('almAjustes', { ...base, id: 'f1', itemId: 'it1', data: d(12), tipo: 'entrada', qtd: 3, motivo: 'Saldo inicial (cadastro por foto)', criadoEm: em(12) }, null);
      await gravar('almAjustes', { ...base, id: 'f2', itemId: 'it2', data: d(12), tipo: 'entrada', qtd: 2, motivo: 'Saldo inicial (cadastro por foto)', precoUnit: 18, criadoEm: em(12) }, null);
      await gravar('almAjustes', { ...base, id: 'f3', itemId: 'it2', data: '2026-12-08', tipo: 'saida', qtd: 1, motivo: 'Conciliação do almoxarifado 08/12/2026', criadoEm: '2026-12-08T08:00:00.000Z' }, null);
      await gravar('almAjustes', { ...base, id: 'f4', itemId: 'it5', data: '2026-12-08', tipo: 'entrada', qtd: 1, motivo: 'Conciliação do almoxarifado 08/12/2026', criadoEm: '2026-12-08T08:00:00.000Z' }, null);
      await gravar('almAjustes', { ...base, id: 'f5', itemId: 'it6', data: d(9), tipo: 'entrada', qtd: 4, motivo: 'Contagem pelo cadastro por foto', criadoEm: em(9) }, null);
      await gravar('almAjustes', { ...base, id: 'f6', itemId: 'it5', data: d(8), tipo: 'entrada', qtd: 2, motivo: 'Corrigido em 10/12/2026: era 5', qtdOriginal: 5, corrigidoPorMov: 'mov123456', criadoEm: em(8) }, null);
      await gravar('almAjustes', { ...base, id: 'f7', itemId: 'it6', data: d(7), tipo: 'entrada', qtd: 1, motivo: 'Sobra encontrada', precoUnit: 3, responsavel: 'Fulano Exemplo', embalagem: 'Caixa com 10', lote: 'lote-1', criadoEm: em(7) }, null);
      await gravar('almAjustes', { ...base, id: 'f8', itemId: 'it1', data: d(7), tipo: 'saida', qtd: 1, motivo: 'Perda', responsavel: 'Fulano Exemplo', lote: 'lote-1', criadoEm: em(7) }, null);
    });
    await page.waitForFunction(() => DATA.almAjustes.length === 10, null, { timeout: 15000 });
    const bd0 = await P.banco();
    const T = await page.evaluate(() => { const t = DATA.almAjustes; return { total: t.length, sp: t.filter((a) => !(+a.precoUnit > 0)).length, sf: t.filter((a) => /saldo inicial/i.test(a.motivo) && /cadastro por foto/i.test(a.motivo)).length, conc: t.filter((a) => /concilia/i.test(a.motivo)).length, cont: t.filter((a) => a.inventarioId || /contagem|invent/i.test(a.motivo)).length, inv: t.filter((a) => a.inventarioId).length }; });
    await ir('#/almAjustes', '#bNovo');
    await page.waitForTimeout(500);
    const tx = await P.texto();
    ok(/Ajustes de estoque/i.test(tx) && /Conciliação do almoxarifado 08\/12\/2026/.test(tx) && /Dono/.test(tx) && /\d+ → \d+/.test(tx), 'a tela de ajustes mostra o motivo, quem lançou e o saldo do item antes → depois');
    ok(/Esta tela só consulta/.test(tx), 'a tela avisa que só consulta e não muda os ajustes antigos');
    ok(await page.locator('.alm06-clic').count() >= 4, `os atalhos clicáveis aparecem (${await page.locator('.alm06-clic').count()})`);
    const cn = async (rot) => +(await page.locator('.alm06-ind .alm06-clic', { hasText: rot }).first().locator('b').innerText());
    ok(await cn('Sem preço') === T.sp, `atalho "Sem preço" conta ${T.sp} ajustes (o mesmo que a contagem direta nos dados)`);
    ok(await cn('Saldo inicial por cadastro com foto') === T.sf && T.sf === 2, 'atalho "Saldo inicial por cadastro com foto" conta 2');
    ok(await cn('Conciliação de 08/12/2026') === T.conc && T.conc === 2, 'atalho "Conciliação de 08/12/2026" conta 2');
    ok(await cn('contagem ou inventário') === T.cont, `atalho "Ligados a contagem ou inventário" conta ${T.cont} (os dois do inventário antigo e a contagem pelo cadastro por foto)`);
    const totalTxt = async () => (await P.texto()).match(/Total de (\d+) registros?/);
    ok((await totalTxt())[1] === String(T.total), `a lista começa com todos os ${T.total} ajustes`);
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Sem preço' }).first().click(); await page.waitForTimeout(500);
    ok((await totalTxt())[1] === String(T.sp), `tocar em "Sem preço" deixa só os ${T.sp} ajustes sem preço`);
    ok(await page.locator('.alm06-ind .alm06-clic.on').count() === 1, 'o atalho escolhido fica marcado');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Sem preço' }).first().click(); await page.waitForTimeout(500);
    ok((await totalTxt())[1] === String(T.total), 'tocar de novo no mesmo atalho tira o filtro');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Saldo inicial por cadastro com foto' }).first().click(); await page.waitForTimeout(500);
    ok((await totalTxt())[1] === '2', 'o atalho do saldo inicial por cadastro com foto deixa só os 2 desse motivo');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Saldo inicial por cadastro com foto' }).first().click(); await page.waitForTimeout(400);
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Conciliação de 08/12/2026' }).first().click(); await page.waitForTimeout(500);
    ok((await totalTxt())[1] === '2', 'o atalho da conciliação de 08/12 deixa só os 2 dessa conciliação');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Conciliação de 08/12/2026' }).first().click(); await page.waitForTimeout(400);
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'contagem ou inventário' }).first().click(); await page.waitForTimeout(500);
    ok((await totalTxt())[1] === String(T.cont), `o atalho de contagem ou inventário deixa só os ${T.cont}`);
    const txc = await P.texto();
    ok(/Inventário de \d\d\/\d\d\/\d{4}/.test(txc), 'os ajustes de inventário mostram a qual inventário pertencem');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'contagem ou inventário' }).first().click(); await page.waitForTimeout(400);
    ok(/\d+ → \d+/.test(await P.texto()), 'cada ajuste mostra o saldo do item antes → depois');
    await P.foto('07-ajustes');
    /* os números mostrados batem com o extrato (movimentações): saldo depois do último ajuste de cada item = saldo de agora */
    const bate = await page.evaluate(() => { const K = ALM06_V263.extratoAjustes(); let n = 0, erro = 0; DATA.almAjustes.forEach((a) => { const k = K.get('a' + a.id); if (!k) return; n++; const q = (a.tipo === 'saida' ? -1 : 1) * a.qtd; if (Math.abs(k.depois - k.antes - q) > 1e-9) erro++; }); return { n, erro }; });
    ok(bate.n === 10 && bate.erro === 0, `o saldo "antes → depois" de cada ajuste fecha com a quantidade lançada (${bate.n} conferidos, ${bate.erro} erros)`);

    /* comprovante com todo o rastro */
    const cp = await comprovante(P, 'f6');
    ok(/Lançado por/.test(cp) && /Registrado em/.test(cp) && /Tipo de motivo/.test(cp) && /Correção ou cadastro duplicado/.test(cp) && /Quantidade original: 5/.test(cp) && /corrigida por outro lançamento/.test(cp) && /Origem: Estoque \/ Produtos/.test(cp) && /Sem preço informado/.test(cp),
      'o comprovante do ajuste corrigido mostra quando foi lançado, o tipo de motivo, a quantidade original, a correção, a origem e que está sem preço');
    ok(/Quantidade original: 5\./.test(cp) || /Quantidade original: 5 /.test(cp), 'as linhas do rastro não ficam coladas umas nas outras');
    const cp7 = await comprovante(P, 'f7');
    ok(/Lote:/.test(cp7) && /2 itens lançados juntos/.test(cp7) && /Embalagem: Caixa com 10/.test(cp7) && /Trazido por: Fulano Exemplo/.test(cp7) && /Preço informado: R\$ 3,00/.test(cp7), 'o comprovante do ajuste com lote mostra o lote, a embalagem, quem trouxe e o preço informado');
    const cpDoc = await page.evaluate(() => { const D = ALM06_V263.docAjuste(DATA.almAjustes.find((a) => a.id === 'f6')); return { meta: D.meta.map((m) => m[0]), tab: D.blocos.find((b) => b.tipo === 'tabela'), ps: D.blocos.filter((b) => b.tipo === 'p').map((b) => b.texto) }; });
    ok(['Lançado em', 'Tipo de motivo', 'Origem'].every((k) => cpDoc.meta.includes(k)) && /Saldo antes/.test(cpDoc.tab.head.join('|')) && /\d+ → \d+/.test(cpDoc.tab.body[0][5]) && cpDoc.ps.some((t) => /Quantidade original deste lançamento: 5/.test(t)), 'o documento para imprimir do ajuste leva lançado em, tipo de motivo, origem, o saldo antes → depois e a quantidade original');
    ok(await page.evaluate(() => { const D = ALM06_V263.docAjuste(DATA.almAjustes.find((a) => a.id === 'aFa')); return D.meta.some((m) => m[0] === 'Inventário' && /^Inventário de \d\d\/\d\d\/\d{4}$/.test(m[1])); }), 'o documento do ajuste de inventário diz a qual inventário pertence');

    /* exportação com todo o rastro, respeitando o filtro da tela */
    await page.evaluate(() => { window.__exp = null; window.exportar = (f, nome, cols, rows, tit, opc) => { window.__exp = { f, nome, cols: cols.map((c) => c.l), rows, tit, opc }; }; });
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Sem preço' }).first().click(); await page.waitForTimeout(500);
    await page.click('#bCsv'); await page.waitForTimeout(300);
    await page.locator('button:has-text("Visualizar")').last().click(); await page.waitForTimeout(300);
    const ex = await page.evaluate(() => window.__exp);
    ok(ex && ex.rows.length === T.sp && ['Saldo antes', 'Saldo depois', 'Situação do preço', 'Tipo de motivo', 'Quem lançou', 'Lançado em', 'Inventário', 'Origem', 'Quantidade original', 'Corrigido por outro lançamento', 'Embalagem', 'Lote'].every((c) => ex.cols.includes(c)), `a exportação leva todo o rastro (${ex && ex.cols.length} colunas) e só os ${T.sp} ajustes do filtro (${ex && ex.rows.length})`);
    ok(ex && /Preço: Sem preço/.test((ex.opc || {}).filtros || ''), `a exportação diz qual filtro estava ligado (${ex && (ex.opc || {}).filtros})`);
    ok(ex && ex.rows.every((r) => r.sp === 'sem preço') && ex.rows.some((r) => r.inv && /^Inventário de/.test(r.inv)) && ex.rows.some((r) => r.qo === 5 && r.corr === 'sim'), 'as linhas exportadas dizem "sem preço", o inventário de cada ajuste e a quantidade original das correções');
    await page.locator('.alm06-ind .alm06-clic', { hasText: 'Sem preço' }).first().click(); await page.waitForTimeout(400);

    /* ajuste de ENTRADA e de SAÍDA com motivo, lançados pela tela: nenhum campo novo é obrigatório */
    const antes = await estTodos(page);
    const lanca = async (tipo, qtd, motivo, nomeItem) => {
      await page.evaluate(() => JBNAV.ir('#/almAjustes/novo')); await page.waitForSelector('#c_qtd', { timeout: 10000 }); await page.waitForTimeout(300);
      /* o item se escolhe pela busca (digita o nome e toca no produto), como no uso de verdade */
      const bx = page.locator('input[placeholder^="Digite para buscar"]').first(); await bx.click(); await bx.fill(nomeItem); await page.waitForTimeout(400);
      await page.locator(`button:has-text("${nomeItem}")`).first().click(); await page.waitForTimeout(300);
      await page.selectOption('#c_tipo', tipo); await page.fill('#c_qtd', String(qtd)); await page.fill('#c_motivo', motivo); await page.waitForTimeout(250);
      const sal = await P.texto('.veu');
      await page.click('[data-acao="salvar"]'); await page.waitForTimeout(900);
      return sal;
    };
    const salTxt = await lanca('entrada', 3, 'Sobra encontrada', 'Cola Exemplo');
    ok(/Saldo sem este lançamento: 10/.test(salTxt) && /com este lançamento: 13/.test(salTxt), `no formulário, antes de salvar, aparece o saldo do produto com e sem este lançamento (${(salTxt.match(/Saldo sem[^·]*· com este lançamento: \d+ \w+/) || [''])[0]})`);
    await P.fecharVeus();
    await lanca('saida', 2, 'Perda', 'Luva Exemplo'); await P.fecharVeus();
    await page.waitForFunction(() => DATA.almAjustes.length === 12, null, { timeout: 10000 });
    const novos = await page.evaluate(() => DATA.almAjustes.filter((a) => !/^(f\d|aF.)$/.test(a.id)).map((a) => a)); /* os 2 lançados agora */
    const pe = novos.find((a) => a.motivo === 'Sobra encontrada' && a.itemId === 'it4'), ps = novos.find((a) => a.motivo === 'Perda' && a.itemId === 'it3');
    ok(pe && pe.tipo === 'entrada' && pe.qtd === 3 && ps && ps.tipo === 'saida' && ps.qtd === 2, 'ajuste de entrada (+3 colas) e de saída (−2 luvas) lançados pela tela, cada um com o seu motivo');
    ok(pe && ps && !('qtdOriginal' in pe) && !('corrigidoPorMov' in pe) && !pe.inventarioId && !('lote' in ps) && !('embalagem' in ps) && !('precoUnit' in pe && +pe.precoUnit > 0), `os campos novos (original, correção, inventário, lote, embalagem, preço) NÃO são obrigatórios nem aparecem sozinhos nos lançamentos novos (campos gravados: ${pe && Object.keys(pe).join(', ')})`);
    const dep = await estTodos(page);
    ok(dep.it4.saldo === antes.it4.saldo + 3 && dep.it3.saldo === antes.it3.saldo - 2 && perto(dep.it3.cm, antes.it3.cm), 'o saldo subiu 3 (colas) e desceu 2 (luvas) e o custo médio das luvas ficou igual');
    const mot = await page.evaluate(() => ALM06_V263.motivos(DATA.almAjustes.find((a) => a.motivo === 'Perda' && a.itemId === 'it3')));
    ok(Array.isArray(mot) && mot[0] === 'Outros motivos', 'um motivo comum (Perda) cai no grupo "Outros motivos" dos filtros');
    /* a lista de motivos oferecida no formulário traz sugestões, mas aceita texto livre */
    const opMot = await page.evaluate(() => MODS.almAjustes.fields.find((f) => f.k === 'motivo').op().map((x) => (Array.isArray(x) ? x[0] : x)));
    ok(['Saldo inicial', 'Sobra encontrada', 'Perda', 'Contagem física'].every((m) => opMot.includes(m)), 'o motivo do formulário oferece sugestões (saldo inicial, sobra, perda, contagem...) e continua aceitando texto livre');
    const lerNovo = await page.evaluate(() => ({ a: conferirRegistro('almAjustes', { itemId: 'it1', data: hoje(), tipo: 'entrada', qtd: 1, motivo: 'Teste' }).erros, i: conferirRegistro('almInventarios', { id: 'x', data: hoje(), responsavel: 'Pessoa', categoria: '', status: 'aberto', contagens: {}, resultado: null, fechadoEm: '' }).erros }));
    ok(Object.keys(lerNovo.a).length === 0 && Object.keys(lerNovo.i).length === 0, 'registro de ajuste e de inventário só com os campos de sempre continua válido (nada novo é obrigatório)');
    const bd1 = await P.banco();
    await ir('#/almAjustes'); await ir('#/almInventarios', '#ivNovo'); await ir('#/almInv/invAb', '#ivFechar'); await ir('#/almInv/invFech', '#ivRel'); await comprovante(P, 'f6');
    ok(bd0 !== bd1 && bd1 === await P.banco(), 'o banco mudou só pelos 2 ajustes lançados de verdade; abrir de novo as telas, os inventários e o comprovante não grava nada');
  } catch (e) { ok(false, 'erro no roteiro (F): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('G. Custo médio e a data do ajuste do fechamento: só a conta (decisão do dono)');
{
  const P = await abrir(); const { page } = P;
  try {
    await semear(page, false);
    /* Cenário: parafuso com 20 a R$ 4,00 (há 30 dias). Há 10 dias chegou compra de 20 a R$ 10,00. Hoje se fecha um inventário que sobrou 5, mas a data do inventário é de 15 dias atrás. */
    const r = await page.evaluate(async () => {
      const d = (n) => addDias(hoje(), -n);
      await gravar('almEntradas', { id: 'eG', criadoEm: d(10) + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: d(10), fornecedorId: 'fA', nota: 'N-G', itens: [{ itemId: 'it1', qtd: 20, preco: 10 }], frete: 0, total: 0, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
      const cmAntes = ALMOX_V52.estI('it1').cm, sAntes = ALMOX_V52.estI('it1').saldo;
      const hoje0 = hoje();
      const sem = (data) => { /* mesma sobra de 5 (sem preço), só muda a data */
        const aj = { id: 'ajG' + data, itemId: 'it1', data, tipo: 'entrada', qtd: 5, motivo: 'Inventário de teste', inventarioId: 'invG', criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' };
        return aj; };
      const calc = async (data) => { const a = sem(data); await gravar('almAjustes', a, null); await new Promise((r) => setTimeout(r, 300)); const e = ALMOX_V52.estI('it1'); const out = { saldo: e.saldo, cm: Math.round(e.cm * 1e4) / 1e4 }; await apagar('almAjustes', DATA.almAjustes.find((x) => x.id === a.id)); await new Promise((r) => setTimeout(r, 300)); return out; };
      const naDataDoInventario = await calc(d(15));
      const naDataDeHoje = await calc(hoje0);
      return { cmAntes: Math.round(cmAntes * 1e4) / 1e4, sAntes, naDataDoInventario, naDataDeHoje };
    });
    ok(r.sAntes === 40 && r.cmAntes > 4 && r.cmAntes < 10, `ponto de partida: 40 parafusos, custo médio R$ ${r.cmAntes} (entre 4,00 e 10,00)`);
    ok(r.naDataDoInventario.saldo === 45 && r.naDataDeHoje.saldo === 45, 'a sobra de 5 leva o saldo a 45 nos dois casos (a data não muda o saldo)');
    ok(r.naDataDoInventario.cm !== r.naDataDeHoje.cm, `MAS o custo médio muda com a data do ajuste: R$ ${r.naDataDoInventario.cm} com a data do inventário (15 dias atrás) e R$ ${r.naDataDeHoje.cm} com a data de hoje`);
    ok(true, 'CONHECIDO e NÃO alterado: o ajuste do fechamento continua levando a data do inventário; mudar isso mexeria no custo médio de datas passadas. Fica como decisão do dono (ver o relatório).');
  } catch (e) { ok(false, 'erro no roteiro (G): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('H. PENDÊNCIAS, resumo para o menu, celular, nada gravado só por abrir as telas');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page, true);
    /* a rota é a mesma para o menu: o texto vem pronto de ALM06_V263 */
    const rs = await page.evaluate(() => { const r = ALM06_V263.resumoInventarios(); return { texto: r.texto, href: r.href, n: r.abertos.length, p: r.principal && { desde: r.principal.desde, dias: r.principal.dias, c: r.principal.contados, t: r.principal.total, ref: r.principal.comReferencia, pct: r.principal.pct } }; });
    ok(/^Inventário: aberto desde \d\d\/\d\d\/\d{4}, 1 produto contado de 6$/.test(rs.texto) && rs.href === '#/almInv/invAb' && rs.n === 1 && rs.p.c === 1 && rs.p.t === 6 && rs.p.ref === false, `resumo para o menu: "${rs.texto}" e a rota do inventário (${rs.href})`);
    const aj = await page.evaluate(() => ALM06_V263.resumoAjustes());
    ok(aj.total === 2 && aj.semPreco === 2 && aj.contagem === 2 && aj.href === '#/almAjustes', `resumo dos ajustes para o menu (total ${aj.total}, sem preço ${aj.semPreco}, de contagem ${aj.contagem})`);
    const pend = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-inv-/.test(a.key)).map((a) => ({ prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota, setor: a.setor })));
    ok(pend.length === 1 && pend[0].prio === 'baixa' && pend[0].rota === '#/almInv/invAb' && pend[0].setor === 'Almoxarifado' && /Inventário do almoxarifado em aberto há 5 dias/.test(pend[0].titulo), `PENDÊNCIAS ganha 1 lembrete de baixa prioridade do inventário em aberto, que leva à contagem (${pend[0] && pend[0].titulo})`);
    ok(pend[0] && /1 de 6 produtos contados \(17%\)/.test(pend[0].det) && /nada muda no estoque/.test(pend[0].det) && /não vira diferença/.test(pend[0].det), 'o lembrete diz o andamento, que nada muda no estoque enquanto isso e que o movimento não vira diferença');
    /* fechado o inventário, o lembrete some */
    await page.evaluate(async () => { const v = DATA.almInventarios.find((x) => x.id === 'invAb'); await gravar('almInventarios', { ...JSON.parse(JSON.stringify(v)), status: 'fechado', fechadoEm: new Date().toISOString(), resultado: { ajustes: 0, valor: 0, saldos: {}, itens: 1 } }, v); });
    await page.waitForTimeout(500);
    ok((await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-inv-/.test(a.key)).length)) === 0, 'sem inventário aberto, o lembrete some');
  } catch (e) { ok(false, 'erro no roteiro (H): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

titulo('I. Catálogo grande (120 produtos): a lista mostra 50 por vez, a busca acha qualquer um e o progresso conta todos');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await page.evaluate(async () => {
      const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
      await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
      const itens = [];
      for (let k = 1; k <= 120; k++) { await mk({ id: 'big' + k, nome: 'Produto Grande ' + k, categoria: 'Peças e manutenção', unidade: 'unidade', local: 'Estante ' + (k % 5) }); itens.push({ itemId: 'big' + k, qtd: 5, preco: 2 }); }
      const d = addDias(hoje(), -9);
      await gravar('almEntradas', { id: 'eBig', criadoEm: d + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: d, fornecedorId: 'fA', nota: 'N-G', itens, frete: 0, total: 0, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
      const rec = ALM06_V263.novoInventario({ data: hoje(), responsavel: 'Pessoa Exemplo', categoria: '' }); rec.id = 'invBig'; await gravar('almInventarios', rec, null);
    });
    await page.waitForFunction(() => DATA.almItens.length === 120 && DATA.almInventarios.length === 1, null, { timeout: 30000 });
    const bd0 = await P.banco();
    await ir('#/almInv/invBig', '#ivFechar'); await page.waitForTimeout(600);
    const sa = await page.evaluate(() => DATA.almInventarios[0].saldosAbertura);
    ok(Object.keys(sa).length === 120 && sa.big7 === 5, 'o inventário novo anotou o saldo de abertura dos 120 produtos');
    ok(/0 de 120 produtos contados \(0%\)/.test(await P.texto()), 'o progresso conta todos os 120 produtos: 0 de 120');
    ok(await page.locator('tr[data-ivl]').count() === 50 && /Mostrar mais 50/.test(await page.locator('.pg-mais button').innerText()), 'a lista mostra 50 produtos por vez, com o botão "Mostrar mais 50"');
    await page.fill('#ivQ', 'Produto Grande 117'); await page.waitForTimeout(500);
    ok(await page.locator('tr[data-ivl]').count() === 1 && await page.locator('tr[data-ivl="big117"]').count() === 1, 'a busca acha um produto que não estava nos 50 primeiros');
    await digita(page, 'big117', 5); await gravado(page, 'invBig', 'big117');
    await page.fill('#ivQ', ''); await page.waitForTimeout(500);
    ok(/1 de 120 produtos contados/.test(await P.texto()) && await page.locator('.alm06-clic[data-ivm="falta"] b').innerText() === '119', 'contar um deles atualiza o progresso (1 de 120) e os que faltam (119)');
    await page.locator('.pg-mais button').click(); await page.waitForTimeout(300);
    ok(await page.locator('tr[data-ivl]').count() === 100, '"Mostrar mais" acrescenta mais 50 linhas (100 na tela)');
    await page.click('[data-ivm="falta"]'); await page.waitForTimeout(400);
    ok(await page.locator('.alm06-clic[data-ivm="falta"].on').count() === 1 && !(await page.locator('tr[data-ivl="big117"]').count()), '"Faltam contar" tira da lista o produto já contado');
    ok(bd0 !== await P.banco(), 'só a contagem digitada foi gravada');
  } catch (e) { ok(false, 'erro no roteiro (I): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

titulo('Celular: lista, inventário e ajustes sem rolagem para o lado');
{
  const P = await abrir(390); const { page, ir } = P;
  try {
    await semear(page, true);
    await page.evaluate(async () => { await gravar('almAjustes', { id: 'm1', itemId: 'it1', data: hoje(), tipo: 'entrada', qtd: 3, motivo: 'Saldo inicial (cadastro por foto)', origem: 'estoque-produtos', criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null); });
    const bd0 = await P.banco();
    await ir('#/almInventarios', '#ivNovo'); await P.foto('08-celular-lista');
    ok(await P.larg() <= 391, `a lista de inventários cabe no celular (largura ${await P.larg()})`);
    await ir('#/almInv/invAb', '#ivFechar'); await page.waitForTimeout(400); await P.foto('09-celular-inventario');
    ok(await P.larg() <= 391, `o inventário aberto cabe no celular (largura ${await P.larg()})`);
    await ir('#/almInv/invFech', '#ivRel'); await page.waitForTimeout(300);
    ok(await P.larg() <= 391, `o inventário fechado cabe no celular (largura ${await P.larg()})`);
    await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(400);
    await ir('#/almAjustes', '#bNovo'); await page.waitForTimeout(500); await P.foto('10-celular-ajustes');
    ok(await P.larg() <= 391, `os ajustes cabem no celular (largura ${await P.larg()})`);
    ok(bd0 === await P.banco(), 'nada foi gravado só por abrir as telas no celular');
  } catch (e) { ok(false, 'erro no roteiro (celular): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
