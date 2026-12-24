#!/usr/bin/env node
// Teste do Agente 09 (16/12/2026): design e navegação do Almoxarifado, no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados inventados. Confere:
//   1. o menu do setor em grupos, com as 20 abas de antes (16 direto + 4 na barra do Histórico) e o acesso novo a "Inventários";
//   2. quem não via uma aba continua sem ver (perfis), e a permissão do inventário é a de sempre (PERM.almInventarios);
//   3. cada aba abre a tela certa, marca a aba certa e o Voltar volta UMA posição (JBNAV); o Módulos e o Funções abrem o Inventários;
//   4. o Início vazio e com dados: "Para conferir no estoque" com os números das contas prontas (05, 06, 07, 08), cada um abrindo a lista
//      certa; as três caixas de aviso antigas saíram e o lembrete igual continua no PENDÊNCIAS;
//   5. 390 px (celular) e 1280 px (computador) sem nada estourando a tela;
//   6. o visual novo (classe alm-ui) só no Almoxarifado: Refeições, Estoque integrado e Paletes ficam sem ele; o CSS novo só vale dentro dele;
//   7. abrir telas não grava nada no banco; nenhum erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-design-nav-v263.mjs [pasta-das-capturas]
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

/* o menu esperado para o administrador, na ordem nova (as 4 telas de Refeições entram depois da Cozinha, por outro bloco) */
const MENU = ['Início', 'Estoque / Produtos', 'Limpeza', 'Cozinha', 'Refeições do dia', 'Relatórios das refeições', 'Histórico das refeições', 'Valor das refeições',
  'Saldo em tabela', 'Entrada de compra', 'Entrada sem compra', 'Lançar saída', 'Histórico', 'Inventários', 'EPIs', 'Ferramentas emprestadas', 'Funcionários',
  'Contas a pagar', 'Itens', 'Grupos de materiais', 'Fornecedores', 'Responsáveis', 'Relatórios'];
/* as 20 abas de antes: 16 continuam no menu (Nova entrada virou "Entrada de compra" no V213) e 4 moram na barra do Histórico */
const ANTES_NO_MENU = ['Início', 'Estoque / Produtos', 'Cozinha', 'Limpeza', 'Entrada de compra', 'Lançar saída', 'Saldo em tabela', 'EPIs', 'Funcionários',
  'Ferramentas emprestadas', 'Contas a pagar', 'Itens', 'Grupos de materiais', 'Fornecedores', 'Relatórios', 'Responsáveis'];
const ANTES_NO_HISTORICO = ['Entradas', 'Requisições', 'Movimentações', 'Ajustes'];
/* cada aba do almoxarifado: rota (m) e se é de lançar (e) — a regra de quem vê é pode(m, e ? 'e' : 'v'), a mesma da casca do setor */
const ABAS = {
  'Início': ['setor-almox'], 'Estoque / Produtos': ['almProdutos'], 'Limpeza': ['almLimpeza'], 'Cozinha': ['almCozinha'], 'Saldo em tabela': ['almEstoque'],
  'Entrada de compra': ['almEntrada', 1], 'Entrada sem compra': ['almSemCompra', 1], 'Lançar saída': ['almSaida', 1], 'Histórico': ['almEntradas'],
  'Inventários': ['almInventarios'], 'EPIs': ['almEpis'], 'Ferramentas emprestadas': ['almEmprestimos'], 'Funcionários': ['almFuncionarios'],
  'Contas a pagar': ['almPagar'], 'Itens': ['almItens'], 'Grupos de materiais': ['almGrupos'], 'Fornecedores': ['almFornecedores'], 'Responsáveis': ['almResp'], 'Relatórios': ['almRel'],
};

async function abrir(largura) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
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
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(350); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
  const voltar = async () => { await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(350); };
  const hash = () => page.evaluate(() => location.hash);
  const abas = () => page.evaluate(() => [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => a.textContent.trim()));
  const abaOn = () => page.evaluate(() => { const a = document.querySelector('.sv-abas .dir-aba.on'); return a ? a.textContent.trim() : ''; });
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `design-${largura}-${n}.png`) }); };
  /* estouro: a página não rola para o lado e nada do corpo passa da borda, a não ser dentro de uma área que rola (tabela, fileira de abas) */
  const estouro = () => page.evaluate(() => {
    const W = document.documentElement.clientWidth; const corpo = document.querySelector('#svCorpo') || document.body;
    const rola = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
    const fora = [...corpo.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.right > W + 1 && getComputedStyle(e).position !== 'fixed' && !rola(e); })
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className || '').split(' ')[0] + ' (até ' + Math.round(e.getBoundingClientRect().right) + ' px)');
    return { pagina: document.documentElement.scrollWidth > W + 1, fora };
  });
  const banco = () => page.evaluate(async () => {
    await new Promise((r) => { const t0 = Date.now(); const f = () => { try { if (APP.central.estado().pendentes === 0 || Date.now() - t0 > 8000) return r(); } catch (e) { return r(); } setTimeout(f, 100); }; f(); });
    /* o autodiagnóstico do sistema grava o resumo do dia (coleção diagnostico) sozinho, a qualquer hora: não é desta tela */
    const o = []; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\//.test(k)) o.push(k + '=' + JSON.stringify(d.dados)); }); o.sort();
    return { n: o.length, docs: o.join('\n') };
  });
  return { ctx, page, ir, voltar, hash, abas, abaOn, foto, estouro, banco };
}

/* dados inventados: 7 produtos (um abaixo do mínimo, um sem preço, um EPI sem CA, um com CA vencido, uma ferramenta emprestada e atrasada,
   cozinha e limpeza), ajustes de saldo inicial, um fornecedor e um inventário aberto */
async function semear(page) {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    const d = (n) => addDias(hoje(), n); const hj = hoje(); const agora = new Date().toISOString();
    await mk({ id: 'p1', nome: 'Rolamento Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade', minimo: 10 });
    await mk({ id: 'p2', nome: 'Parafuso Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ id: 'e1', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par' });
    await mk({ id: 'e2', nome: 'Capacete Exemplo', categoria: 'EPI', unidade: 'unidade', ca: '12345', caValidade: d(-10) });
    await mk({ id: 't1', nome: 'Martelo Exemplo', categoria: 'Ferramentas', unidade: 'unidade' });
    await mk({ id: 'c1', nome: 'Arroz Exemplo', categoria: 'Cozinha', unidade: 'kg' });
    await mk({ id: 'l1', nome: 'Detergente Exemplo', categoria: 'Limpeza', unidade: 'unidade' });
    const aj = (id, itemId, qtd, preco) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id, itemId, data: d(-120), tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: preco || '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await aj('a1', 'p1', 3, 20); await aj('a2', 'p2', 50, 0); await aj('a3', 'e1', 4, 8); await aj('a4', 'e2', 2, 30); await aj('a5', 't1', 2, 40); await aj('a6', 'c1', 10, 5); await aj('a7', 'l1', 6, 3);
    await gravar('almFornecedores', { id: 'fx1', nome: 'Fornecedor Exemplo', ativo: true, criadoEm: agora }, null);
    await gravar('almEmprestimos', { id: 'emp1', jbt: 'emprestimo', data: d(-10), previsao: d(-3), itemId: 't1', qtd: 1, funcId: 'f1', setor: 'Produção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await gravar('almInventarios', { ...MODS.almInventarios.padrao(), id: 'inv1', data: hj, status: 'aberto', responsavel: 'Pessoa Exemplo', categoria: '', contagens: {}, criadoEm: agora, criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 7 && DATA.almAjustes.length === 7 && DATA.almEmprestimos.length === 1 && DATA.almInventarios.length === 1, null, { timeout: 15000 });
}

try {
  for (const largura of [390, 1280]) {
    titulo(`=== ${largura} px (${largura < 500 ? 'celular' : 'computador'}) ===`);
    const P = await abrir(largura); const { page, ir, voltar, hash, abas, abaOn, foto, estouro, banco } = P;

    titulo('A. Início sem nenhum lançamento');
    await ir('#/setor-almox', '.almp-hero');
    let e = await estouro(); ok(!e.pagina && !e.fora.length, 'Início vazio: nada estoura a tela ' + JSON.stringify(e));
    ok(await page.locator('.alm09-sit').count() === 1 && /Para repor agora/.test(await page.innerText('.alm09-sit')) && /nada para repor/.test(await page.innerText('.alm09-sit')), 'Início vazio: "Para conferir no estoque" aparece com zero e sem inventar números');
    ok(await page.locator('.alm09-sit [data-alm09^="epi"], .alm09-sit [data-alm09^="fer"], .alm09-sit [data-alm09="ajustes"]').count() === 0, 'Início vazio: EPIs, ferramentas e ajustes só aparecem quando existem');
    await foto('inicio-vazio');

    titulo('B. Menu do setor (administrador)');
    let t = await abas();
    ok(JSON.stringify(t) === JSON.stringify(MENU), 'menu em grupos, na ordem nova: ' + t.join(' · '));
    ok(ANTES_NO_MENU.every((x) => t.includes(x)), 'as 16 abas de antes que ficam no menu continuam lá');
    ok(t.filter((x) => x === 'Inventários').length === 1 && t.indexOf('Inventários') === t.indexOf('Histórico') + 1, 'acesso novo: "Inventários" uma vez só, junto do Histórico');
    ok(!['Entradas', 'Requisições', 'Movimentações', 'Ajustes', 'Nova entrada', 'Lançamento Inteligente por Foto'].some((x) => t.includes(x)), 'nada voltou para o menu que o V213 tinha juntado (Histórico e foto da nota)');
    ok(t.indexOf('Estoque / Produtos') === 1, 'Estoque / Produtos logo depois do Início (é o atalho da barra de baixo do celular)');
    await ir('#/almEntradas', '.alm-hist-nav');
    const barra = await page.evaluate(() => [...document.querySelectorAll('.alm-hist-nav a')].map((a) => a.textContent.trim()));
    ok(JSON.stringify(barra) === JSON.stringify(ANTES_NO_HISTORICO), 'as outras 4 abas de antes (Entradas, Requisições, Movimentações e Ajustes) seguem na barra do Histórico: ' + barra.join(' · '));
    if (largura < 500) {
      await ir('#/setor-almox', '.almp-hero');
      const mob = await page.evaluate(() => [...document.querySelectorAll('#c2mob a, #c2mob button')].map((a) => a.textContent.trim()));
      ok(mob.join('|') === 'Início|Estoque|Entrada|Funções|Setores', 'barra de baixo do celular igual à de antes: ' + mob.join(' · '));
    }

    titulo('C. Dados de exemplo');
    await semear(page);
    await ir('#/setor-almox', '.alm09-sit');
    const I = await page.evaluate(() => {
      const c = {}; document.querySelectorAll('.alm09-sit [data-alm09]').forEach((d) => { c[d.dataset.alm09] = { v: d.querySelector('b').textContent.trim(), s: (d.querySelector('small') || {}).textContent || '' }; });
      const A = ALMOX_V52;
      return { c, repor: A.reposicaoAlm().length, abaixo: A.abaixoMin().length, semValor: DATA.almItens.filter((i) => A.ativo(i) && ALM_V146.semValorI(i)).length, parados: ALM08_V263.parados(90).n,
        ca: ALM07_V263.resumoCA(), fer: ALM07_V263.resumoFerramentas(), aj: ALM06_V263.resumoAjustes(), avisosVelhos: document.querySelectorAll('#svCorpo .jb-aviso-auto').length };
    });
    ok(I.c.repor && +I.c.repor.v === I.repor && I.abaixo === 1 && /1 item abaixo do mínimo/.test(I.c.repor.s), `Para repor agora: ${I.c.repor && I.c.repor.v} (conta da reposição do Agente 05: ${I.repor}; abaixo do mínimo: ${I.abaixo})`);
    ok(I.c.semvalor && +I.c.semvalor.v === I.semValor && I.semValor >= 1, `Sem valor: ${I.c.semvalor && I.c.semvalor.v} (mesmo filtro "Sem valor" do Saldo em tabela: ${I.semValor})`);
    ok(I.c.parados && +I.c.parados.v === I.parados && I.parados >= 1, `Parados há 90 dias ou mais: ${I.c.parados && I.c.parados.v} (conta do relatório do Agente 08: ${I.parados})`);
    ok(I.c['epi-vencido'] && +I.c['epi-vencido'].v === I.ca.vencido.length && I.ca.vencido.length === 1 && /1 sem CA/.test(I.c['epi-vencido'].s), `EPIs com CA vencido: ${I.c['epi-vencido'] && I.c['epi-vencido'].v} e ${I.ca.sem.length} sem CA (conta do Agente 07)`);
    ok(I.c['fer-atr'] && +I.c['fer-atr'].v === I.fer.comAlguem.length && /1 com devolução atrasada/.test(I.c['fer-atr'].s), `Ferramentas com alguém: ${I.c['fer-atr'] && I.c['fer-atr'].v}, ${I.fer.atrasadas.length} atrasada (conta do Agente 07)`);
    ok(I.c.ajustes && +I.c.ajustes.v === I.aj.semPreco && I.aj.semPreco === 1, `Ajustes sem preço: ${I.c.ajustes && I.c.ajustes.v} (conta do Agente 06: ${I.aj.semPreco})`);
    ok(I.avisosVelhos === 0, 'as três caixas de aviso antigas (mínimo, ferramenta atrasada, CA vencido) saíram do Início');
    const lemb = await page.evaluate(() => LEMBRETES_V61().map((a) => a.key));
    ok(['v61-min-', 'v61-ca-', 'v61-fer-'].every((p) => lemb.some((k) => k.startsWith(p))), 'o lembrete igual continua no botão PENDÊNCIAS (abaixo do mínimo, CA vencido e ferramenta atrasada)');
    const invIni = await page.evaluate(() => [...document.querySelectorAll('#svCorpo a[href="#/almInventarios"], #svCorpo a[href^="#/almInv/"]')].map((a) => a.closest('.c2-acesso') ? 'menu' : 'conteúdo'));
    ok(!invIni.includes('conteúdo'), 'o conteúdo do Início não ganhou cartão de inventário: o acesso é só pelo menu (que no visual novo também aparece nos Módulos do Início) ' + JSON.stringify(invIni));
    e = await estouro(); ok(!e.pagina && !e.fora.length, 'Início com dados: nada estoura a tela ' + JSON.stringify(e));
    if (largura < 500) {
      const v = await page.evaluate(() => [...document.querySelectorAll('.almp-hero .kpi .v')].map((x) => x.scrollWidth - x.clientWidth));
      ok(v.every((d) => d <= 1), 'celular: nenhum número dos indicadores principais sai cortado do cartão');
    }
    await page.evaluate(() => { const s = document.querySelector('.alm09-sit'); if (s) scrollTo(0, s.getBoundingClientRect().top + scrollY - 80); }); await page.waitForTimeout(150);
    await foto('inicio-dados');

    titulo('D. Cada número do Início abre a lista certa (e o Voltar volta ao Início)');
    const clique = async (k) => { await ir('#/setor-almox', `[data-alm09="${k}"]`); await page.click(`[data-alm09="${k}"]`); await page.waitForTimeout(500); };
    await clique('repor');
    ok(await hash() === '#/almEstoque' && await page.inputValue('#aeS') === 'Repor agora', 'Para repor agora → Saldo em tabela com a situação "Repor agora"');
    await voltar(); ok(await hash() === '#/setor-almox', 'Voltar volta ao Início');
    await clique('semvalor');
    ok(await hash() === '#/almEstoque' && await page.inputValue('#aeS') === 'Sem valor', 'Sem valor → Saldo em tabela com a situação "Sem valor"');
    await page.selectOption('#aeS', ''); await page.waitForTimeout(250);
    await clique('parados');
    ok(await hash() === '#/almRel' && /Materiais parados/.test(await page.innerText('#svCorpo')), 'Parados há 90 dias → relatório "Materiais parados"');
    await voltar(); ok(await hash() === '#/setor-almox', 'Voltar volta ao Início');
    await clique('epi-vencido');
    ok(await hash() === '#/almEpis' && /EPIs com o CA vencido/.test(await page.innerText('#svCorpo')), 'EPIs com CA vencido → EPIs, lista dos CA vencidos');
    await clique('fer-atr');
    const onTx = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((x) => x.textContent).join(' | '), sel);
    let on = await onTx('.alm07-clic.on');
    ok(await hash() === '#/almEmprestimos' && /Devolução atrasada/.test(on), 'Ferramentas → Ferramentas emprestadas com o atalho "Devolução atrasada" ligado (' + on + ')');
    await clique('ajustes');
    on = await onTx('.alm06-clic.on');
    ok(await hash() === '#/almAjustes' && /Sem preço/.test(on), 'Ajustes sem preço → Ajustes com o atalho "Sem preço" ligado (' + on + ')');
    await ir('#/setor-almox', '[data-alm09="repor"]'); await page.focus('[data-alm09="repor"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok(await hash() === '#/almEstoque', 'pelo teclado (Enter) o número também abre a lista');
    await page.selectOption('#aeS', ''); await page.waitForTimeout(250);

    titulo('E. Cada aba abre, marca a aba certa, não estoura a tela e o Voltar volta uma posição');
    const antes = await banco();
    await ir('#/setor-almox', '.almp-hero');
    const links = await page.evaluate(() => [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => ({ l: a.textContent.trim(), h: a.getAttribute('href') })));
    for (const { l, h } of links) {
      if (l === 'Início') continue;
      await ir('#/setor-almox', '.almp-hero');
      await ir(h, '#svCorpo'); await page.waitForTimeout(200);
      const r = await page.evaluate(() => ({ tx: (document.querySelector('#svCorpo') || {}).innerText || '', ui: !!document.querySelector('.spot.sv.alm-ui') }));
      const on = await abaOn(); const refeicao = /refei/i.test(l);
      const e2 = await estouro();
      ok(r.tx.trim().length > 20 && !/Não foi possível montar esta tela/.test(r.tx) && on === l && r.ui === !refeicao && !e2.pagina && !e2.fora.length,
        `${l}: abre, a aba marcada é "${on}"${refeicao ? ', sem o visual do almoxarifado (tela das Refeições)' : ''}${e2.fora.length || e2.pagina ? ' · ESTOURA ' + JSON.stringify(e2) : ''}`);
      if (!refeicao) await foto('aba-' + h.replace(/[^a-zA-Z]+/g, '-'));
      await voltar();
      ok(await hash() === '#/setor-almox', `${l}: Voltar volta ao Início (uma posição)`);
    }
    for (const [h, n] of [['#/almInv/inv1', 'Inventário aberto'], ['#/almReqSemana', 'Requisições'], ['#/almMov', 'Movimentações'], ['#/almAjustes', 'Ajustes']]) {
      await ir(h, '#svCorpo'); await page.waitForTimeout(250); const e2 = await estouro();
      ok(!e2.pagina && !e2.fora.length && !/Não foi possível montar/.test(await page.innerText('#svCorpo')), `${n}: abre sem estourar a tela ${e2.fora.length ? JSON.stringify(e2) : ''}`);
      await foto('tela-' + h.replace(/[^a-zA-Z0-9]+/g, '-'));
    }
    await ir('#/almInv/inv1', '#svCorpo'); ok(await abaOn() === 'Inventários', 'dentro de um inventário (#/almInv/…) a aba Inventários fica marcada');
    await ir('#/almInventarios', '#svCorpo'); ok(/Inventários/.test(await page.innerText('#svCorpo')) && await abaOn() === 'Inventários', 'a tela Inventários que já existia abre pela aba nova');
    const depois = await banco();
    ok(depois.docs === antes.docs, `abrir todas as telas não gravou nada no banco (${antes.n} documentos antes e ${depois.n} depois, todos iguais)`);

    titulo('F. O menu de verdade: Módulos (computador) ou Funções (celular) leva ao Inventário e o Voltar do alto volta');
    /* entra pelos Setores (o JBNAV trata "ir para a tela anterior" como Voltar; aqui a anterior é a lista de setores) */
    await ir('#/setores'); await ir('#/setor-almox', '.almp-hero');
    if (largura < 500) await page.click('#c2mob [data-c2mobf]'); else await page.click('[data-c2=funcoes] > button');
    await page.waitForTimeout(400);
    const mega = await page.evaluate(() => { const m = document.querySelector('#c2mega'); const r = m.getBoundingClientRect(); const its = [...m.querySelectorAll('.c2-mega-corpo > a.c2-op:not([data-c2rel])')];
      return { l: its.map((a) => a.textContent.trim()), fora: its.filter((a) => { const b = a.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).map((a) => a.textContent.trim()), dir: Math.round(r.right), W: innerWidth }; });
    ok(JSON.stringify(mega.l) === JSON.stringify(MENU), 'a janela de funções lista as mesmas telas, na mesma ordem');
    ok(!mega.fora.length, `nenhuma função fica escondida fora da tela (janela até ${mega.dir} px de ${mega.W})${mega.fora.length ? ': ' + mega.fora.join(', ') : ''}`);
    await foto('menu-aberto');
    await page.click('#c2mega a.c2-op[href="#/almInventarios"]'); await page.waitForTimeout(500);
    ok(await hash() === '#/almInventarios' && await abaOn() === 'Inventários', 'tocar em "Inventários" abre a tela de inventários');
    await page.click('[data-c3voltar]'); await page.waitForTimeout(500);
    const hv = await hash(); ok(hv === '#/setor-almox', 'o botão Voltar do alto volta ao Início (uma posição): ' + hv);

    titulo('G. O visual novo só no Almoxarifado');
    const css = await page.evaluate(() => { const st = document.getElementById('alm09-estilos'); const sel = []; const ler = (rs) => [...rs].forEach((r) => { if (r.cssRules && !r.selectorText) ler(r.cssRules); else if (r.selectorText) sel.push(...r.selectorText.split(',').map((s) => s.trim())); }); if (st && st.sheet) ler(st.sheet.cssRules); return sel; });
    ok(css.length > 20 && css.every((s) => /alm-ui|alm09/.test(s)), `todas as ${css.length} regras do CSS novo só valem dentro do Almoxarifado (.alm-ui) ou do bloco do Início (.alm09-sit)`);
    for (const [h, n] of [['#/almoco', 'Refeições do dia'], ['#/setor-paletes', 'Setor de Paletes'], ['#/estoqueCentral', 'Estoque integrado (Combustível)']]) {
      await ir(h); await page.waitForTimeout(300);
      ok(await page.locator('.alm-ui').count() === 0, `${n}: sem a classe alm-ui (nada muda lá)`);
    }
    if (largura > 500) {
      await ir('#/setor-paletes'); await page.waitForTimeout(300); await page.click('[data-c2=funcoes] > button'); await page.waitForTimeout(300);
      const larg = await page.evaluate(() => getComputedStyle(document.querySelector('#c2mega')).width);
      const cabe = await page.evaluate(() => { const r = document.querySelector('#c2mega').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
      ok(cabe && parseFloat(larg) <= 1040, 'V322: em outro setor a janela de funções cabe inteira na tela, até 1040 px (' + larg + ')');
      await page.keyboard.press('Escape');
    }

    titulo('H. Perfis: quem não via uma aba continua sem ver');
    const perm = await page.evaluate(() => JSON.stringify(PERM.almInventarios));
    ok(perm === JSON.stringify({ v: ['admin', 'gerente', 'estoquista', 'financeiro'], e: ['admin', 'gerente', 'estoquista'] }), 'a permissão do inventário é a de sempre: ' + perm);
    for (const papel of ['gerente', 'estoquista', 'financeiro', 'vendedor', 'consulta', 'rh']) {
      await page.evaluate((p) => { APP.papel = p; }, papel);
      await ir('#/setores'); await ir('#/setor-almox'); await page.waitForTimeout(250);
      const r = await page.evaluate((ABAS) => { const t = [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => a.textContent.trim()).filter((l) => ABAS[l]);
        const deve = Object.keys(ABAS).filter((l) => pode(ABAS[l][0], ABAS[l][1] ? 'e' : 'v')); return { t, deve, inv: pode('almInventarios') }; }, ABAS);
      const igual = r.t.length === r.deve.length && r.deve.every((x) => r.t.includes(x));
      ok(igual && r.t.includes('Inventários') === r.inv, `${papel}: vê ${r.t.length ? r.t.length + ' abas' : 'nenhuma aba'}${r.inv ? ' (com Inventários)' : ''}, exatamente as que a permissão deixa${igual ? '' : ' · veio ' + r.t.join(', ') + ' · devia ' + r.deve.join(', ')}`);
      if (papel === 'financeiro') ok(!r.t.includes('Entrada de compra') && !r.t.includes('Lançar saída') && r.t.includes('Inventários'), 'financeiro (só consulta) continua sem as abas de lançar e vê o Inventários para consultar');
    }
    await page.evaluate(() => { APP.papel = 'admin'; }); await ir('#/setores'); await ir('#/setor-almox', '.almp-hero');
    await P.ctx.close();
  }
  titulo('Erros de JavaScript');
  ok(!erros.length, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 4).join(' | ') : ''));
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.stack || e.message)); }
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências passaram${falhas ? ` · ${falhas} FALHARAM` : ''}`);
process.exit(falhas ? 1 : 0);
