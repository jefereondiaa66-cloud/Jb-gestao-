#!/usr/bin/env node
// Teste de ponta a ponta da V328 (Despesa com combustível: cartões que abrem a consulta, filtros, ordem, relatório do filtro e volta),
// no navegador, com o programa REAL (saida/claude.html) e o banco central simulado. Dados só de teste (fictícios), em memória.
// Pedido do Jefferson (24/12/2026). Roda no celular (390) e no computador (1300).
// Uso: node scripts/construir.mjs && node scripts/testar-consulta-combustivel-v328.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const p2 = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const br = (s) => s.split('-').reverse().join('/');
const agora = new Date(), H = iso(agora), M = H.slice(0, 7), A = H.slice(0, 4);
const antes = iso(new Date(agora.getFullYear(), agora.getMonth(), 0)), MA = antes.slice(0, 7);
const rs = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const montar = (comHoje) => {
  const t = [];
  const add = (data, valor, benef, desc, extra = {}) => t.push({ id: 't' + (t.length + 1), tipo: 'titulo', data, numero: 300 + t.length, categoria: 'Combustível para entrega', beneficiario: benef, beneficiarioNome: benef, descricao: desc, valor, vencimento: data, contaId: '__caixa', pagamentos: [{ id: 'p' + t.length, data, valor, forma: 'Dinheiro', contaId: '__caixa', quitacao: true }], setorOrigem: 'Geral (Financeiro)', ...extra });
  if (comHoje) { add(H, 100.1, 'Posto Alfa', 'Gasolina do carro'); add(H, 50.25, 'Posto Beta', 'Diesel S10 do caminhão', { motorista: 'Motorista Um' }); }
  add(M + '-01', 300, 'Posto Alfa', 'Abastecimento do caminhão'); add(M + '-01', 20, 'Posto Gama', 'Combustível de terceiro', { categoria: 'Combustível para terceiros' });
  add(antes, 77.7, 'Posto Alfa', 'Mês anterior');
  add(M + '-01', 999, 'Posto Alfa', 'Cancelado, não conta', { cancelado: true });
  for (let i = 0; i < 100; i++) add(`${A}-01-${p2(1 + (i % 9))}`, 10 + i, 'Posto Delta', 'Janeiro ' + i);
  return t;
};
const http = createServer((req, res) => {
  const p = join(RAIZ, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir(cel, comHoje) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  const T = montar(comHoje);
  const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
    ['locais', 'v1', { id: 'v1', nome: 'Caminhão Teste', tipo: 'Caminhão', setor: 'combustivel', setorTrabalho: 'Entrega', situacao: 'Ativo' }],
    ['produtos', 'p1', { id: 'p1', nome: 'Diesel S500', setor: 'combustivel', unidade: 'L', tipoItem: 'Combustível' }],
    ['consumos', M + '-s0', { chave: M + '-s0', items: { c1: { id: 'c1', setor: 'combustivel', data: M + '-01', hora: '08:00', localId: 'v1', produtoId: 'p1', unidade: 'L', quantidade: 10, custoTotal: 80, operador: 'Motorista Dois', abastecidoEm: 'Veículo da empresa (entrega e administrativo)' } } }],
    ['fin', M + '-s0', { chave: M + '-s0', items: { __caixa: { id: '__caixa', nome: 'Caixa (dinheiro)', tipo: 'conta', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 0, dataSaldoInicial: A + '-01-01', data: A + '-01-01' }, ...Object.fromEntries(T.map((x) => [x.id, x])) } }]];
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && (DATA.fTitulos || []).length > 50 && DATA.consumos.length, null, { timeout: 40000 });
  await page.evaluate(() => { JBNAV.ir('#/combEntrega'); }); await page.waitForSelector('.dc-kpi');
  /* o que cada período tem de dar, contado aqui fora do programa (a bomba só entra a partir de 01/12/2026) */
  const todos = [...T.filter((x) => !x.cancelado), ...(M >= '2026-12' ? [{ data: M + '-01', valor: 80 }] : [])];
  return { page, soma: (f) => { const l = todos.filter(f); return { n: l.length, v: rs(l.reduce((a, x) => a + x.valor, 0)) }; } };
}
const topo = (page) => page.$eval('.dc-tot', (e) => e.innerText.replace(/\s+/g, ' '));
const confere = (tx, e) => tx.includes('R$ ' + e.v) && new RegExp(`(^|\\s)${e.n} lançamento`).test(tx);
const card = async (page, i) => page.locator('.dc-kpi').nth(i);
const painel = async (page) => { await page.evaluate(() => JBNAV.ir('#/combEntrega')); await page.waitForSelector('.dc-kpi'); await page.waitForTimeout(250); };
try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const { page, soma } = await abrir(cel, true); const nome = cel ? 'cel' : 'pc';
    await page.waitForTimeout(1200); await page.screenshot({ path: `/tmp/v328-${nome}-painel.png`, fullPage: true });
    /* 1. cartões */
    const casos = [['Hoje', (x) => x.data === H, br(H)], ['Mês', (x) => x.data.startsWith(M), '01/' + M.slice(5) + '/' + A], ['Ano', (x) => x.data.startsWith(A), '01/01/' + A + ' a 31/12/' + A]];
    for (let i = 0; i < 3; i++) {
      const k = await card(page, i); const tx = (await k.innerText()).replace(/\s+/g, ' '); const e = soma(casos[i][1]);
      /* toca no canto do cartão, longe do valor e do ícone */
      const b = await k.boundingBox(); await k.click({ position: { x: b.width - 8, y: b.height - 8 } }); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(300);
      const t = await topo(page); ok(confere(tx, e) && confere(t, e) && t.includes(casos[i][2]), `cartão ${casos[i][0]}: ${e.n} e R$ ${e.v} no cartão e na consulta (${t})`);
      const h = await page.evaluate(() => [...document.querySelectorAll('.veu')].length); ok(h === 0 && (await page.evaluate(() => location.hash)) === '#/combEntrega/lista', 'abre a consulta, sem janela por cima');
      if (i < 2) { await page.evaluate(() => JBNAV.voltar()); await page.waitForSelector('.dc-kpi'); await page.waitForTimeout(250); }
    }
    /* 2. filtros */
    const ano = soma((x) => x.data.startsWith(A));
    ok((await page.$$('.dc-tab tbody tr[data-id]')).length === 50 && /faltam/.test(await page.innerText('.pg-mais')), `lista grande abre 50 e o total conta todas (${ano.n})`);
    await page.click('.dc-per[data-v="mes"]'); await page.fill('#dcBusca', 'posto alfa'); await page.waitForTimeout(500);
    const alfa = soma((x) => x.data.startsWith(M) && x.beneficiario === 'Posto Alfa'); let t = await topo(page);
    ok(confere(t, alfa) && t.includes('01/' + M.slice(5)), `pesquisa "posto alfa" dentro do mês, sem perder o período: ${t}`);
    ok(await page.evaluate(() => document.activeElement.id === 'dcBusca'), 'a pesquisa não perde o foco');
    const chips = await page.$$eval('.dc-chip', (x) => x.map((y) => y.innerText.trim())); ok(chips.length === 2, `filtros ativos à vista: ${chips.join(' | ')}`);
    await page.waitForTimeout(300); await page.screenshot({ path: `/tmp/v328-${nome}-consulta.png`, fullPage: true });
    /* relatório com o filtro */
    const doc = await page.evaluate(async () => { const v0 = verDoc; let D = null; verDoc = (d) => { D = d; }; document.querySelector('.dc-rel').click(); verDoc = v0; return D && JSON.stringify(D); });
    ok(!!doc && doc.includes('POSTO ALFA') && !doc.includes('Posto Beta') && !doc.includes('POSTO BETA') && doc.includes(alfa.v) && doc.includes('"Período"') && !doc.includes('Mês anterior'), 'o relatório sai só com o fornecedor e o mês filtrados, com total e período');
    await page.click('.dc-chip[data-tira="busca"]'); await page.waitForTimeout(200); ok(confere(await topo(page), soma((x) => x.data.startsWith(M))), 'tirar só a pesquisa mantém o período');
    if (cel) { ok(!(await page.isVisible('#dcS_forn')), 'no celular os filtros começam recolhidos'); await page.click('.lc-fbt'); await page.waitForTimeout(200); }
    /* seletores: o filtro recolhido abre em "Mais filtros" */
    await page.selectOption('#dcS_forn', 'POSTO ALFA'); await page.waitForTimeout(200); ok(confere(await topo(page), alfa), 'filtro por fornecedor');
    const mais = await page.$('.jbf-mais'); if (cel) { ok(await page.isVisible('#dcS_setor') && await page.isVisible('.jbf-per'), 'o botão de filtros abre todos eles'); await page.screenshot({ path: '/tmp/v328-cel-filtros.png' }); } else if (mais) { const antesM = await page.isVisible('#dcS_setor'); await mais.click(); await page.waitForTimeout(150); ok(!antesM && await page.isVisible('#dcS_setor'), 'os outros filtros ficam recolhidos e abrem em "Mais filtros"'); await page.screenshot({ path: `/tmp/v328-${nome}-filtros.png` }); } else ok(false, 'botão "Mais filtros"');
    await page.selectOption('#dcS_comb', 'Gasolina'); await page.waitForTimeout(200); ok(confere(await topo(page), soma((x) => x.descricao === 'Gasolina do carro')), 'filtro por combustível junto com fornecedor e mês');
    await page.click('.dc-limpa'); await page.waitForTimeout(300); ok(confere(await topo(page), soma(() => true)) && !(await page.$('.dc-chip')) && (await page.inputValue('#dcDe')) === '' && (await page.inputValue('#dcS_forn')) === '', 'Limpar filtros volta a mostrar tudo');
    if (M >= '2026-12') { await page.selectOption('#dcS_veic', { index: 1 }); await page.waitForTimeout(200); ok(confere(await topo(page), { n: 1, v: '80,00' }), 'filtro por veículo (bomba)'); await page.click('.dc-limpa'); await page.waitForTimeout(200); }
    /* datas digitadas e pelo calendário padrão */
    await page.click('.jbf-per'); await page.waitForSelector('.jbf-pop'); await page.fill('.jbf-pop [data-c="de"]', A + '-01-02'); await page.fill('.jbf-pop [data-c="ate"]', A + '-01-04'); await page.click('.jbf-pop .ok'); await page.waitForTimeout(400);
    t = await topo(page); ok(confere(t, soma((x) => x.data >= A + '-01-02' && x.data <= A + '-01-04')) && t.includes('02/01/' + A + ' a 04/01/' + A), `data inicial e final: ${t}`);
    await page.click('.dc-per[data-v="mesAnt"]'); await page.waitForTimeout(200); ok(confere(await topo(page), soma((x) => x.data.startsWith(MA))), 'atalho Mês anterior');
    /* ordem */
    await page.click('.dc-per[data-v="ano"]'); await page.waitForTimeout(300); await page.click('.jbf-ord'); await page.waitForTimeout(200);
    await page.locator('.dc-pop >> text=/^Valor/').first().click(); await page.waitForTimeout(300);
    const v1 = await page.$$eval('.dc-tab tbody tr[data-id] td[data-l="Valor"]', (x) => x.slice(0, 5).map((y) => +y.textContent.replace(/[^\d,]/g, '').replace(',', '.')));
    ok(v1[0] === 300 && v1.every((x, i) => !i || x <= v1[i - 1]), `ordem por valor, do maior para o menor: ${v1.join(', ')}`);
    /* abrir e voltar */
    await page.click('.pg-mais button'); await page.waitForTimeout(300); const linha = (await page.$$('.dc-tab tbody tr[data-id]'))[70]; await linha.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); const y = await page.evaluate(() => scrollY), id = await linha.getAttribute('data-id');
    await linha.click({ position: { x: 20, y: 12 } }); await page.waitForTimeout(900); ok((await page.evaluate(() => location.hash)) === '#/fTitulos/' + id, 'tocar no lançamento abre os detalhes'); await page.screenshot({ path: `/tmp/v328-${nome}-detalhe.png` });
    /* fecha como a pessoa fecha: o botão Fechar da janela, ou Voltar */
    const fechou = await page.evaluate(() => { const b = document.querySelector('.cpv-veu [data-cpv-x],.cpv-veu [aria-label="Fechar"],#camada [data-fechar]'); if (b) { b.click(); return b.outerHTML.slice(0, 80); } return ''; }); await page.waitForTimeout(700);
    if (!(await page.$('.dc-tot'))) { console.log('    (Fechar levou a ' + await page.evaluate(() => location.hash) + ' · ' + fechou + ')'); await page.evaluate(() => JBNAV.voltar()); }
    await page.waitForSelector('.dc-tot'); await page.waitForTimeout(700); const y2 = await page.evaluate(() => scrollY);
    ok(confere(await topo(page), ano) && (await page.$('.dc-per[data-v="ano"].on')) && Math.abs(y2 - y) < 60, `ao voltar, os filtros e a posição continuam (${Math.round(y)} → ${Math.round(y2)})`);
    ok((await page.$$eval('.dc-tab tbody tr[data-id] td[data-l="Valor"]', (x) => x[0].textContent)).includes('300,00'), 'e a ordem também');
    /* indicadores por tipo e por motorista; Ver todos; pesquisa do painel */
    await painel(page); await page.locator('.bloco li a', { hasText: 'Combustível para terceiros' }).last().click(); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(300);
    ok(confere(await topo(page), { n: 1, v: '20,00' }), 'tocar num tipo mostra os lançamentos dele no mês');
    await painel(page); await page.locator('.bloco h3', { hasText: 'Últimos lançamentos' }).locator('a').click(); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(300); ok(confere(await topo(page), soma(() => true)), '"Ver todos" abre a consulta completa');
    await painel(page); await page.fill('.dc-ir-b', 'gama'); await page.click('.dc-ir button'); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(300); ok(confere(await topo(page), { n: 1, v: '20,00' }), 'pesquisar no painel abre a consulta já pesquisada');
    /* o cartão e o "Ver todos" do início do Setor de Combustível */
    await page.evaluate(() => JBNAV.ir('#/setor-combustivel')); await page.waitForSelector('a.kpi[href="#/combEntrega/lista"]'); await page.waitForTimeout(500);
    await page.locator('a.kpi[href="#/combEntrega/lista"]').click(); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(300); ok(confere(await topo(page), soma((x) => x.data.startsWith(M))), 'cartão do início do setor abre a consulta do mês');
    /* nada cobre a última linha nem passa da largura */
    await page.click('.dc-limpa'); await page.waitForTimeout(300); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(400);
    const g = await page.evaluate(() => { const b = document.querySelector('.pg-mais button'), r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { livre: !!e && b.contains(e), larg: document.documentElement.scrollWidth - innerWidth }; });
    ok(g.livre && g.larg <= 1, `o fim da lista não fica coberto e nada passa da largura (${JSON.stringify(g)})`); await page.screenshot({ path: `/tmp/v328-${nome}-fim.png` });
    /* relatório de verdade na tela */
    await page.click('.dc-per[data-v="mes"]'); await page.waitForTimeout(200); await page.evaluate(() => scrollTo(0, 0)); await page.click('.dc-rel'); await page.waitForTimeout(1500); await page.getByRole('button', { name: 'Gerar relatório' }).click(); await page.waitForTimeout(2500); await page.screenshot({ path: `/tmp/v328-${nome}-relatorio.png`, fullPage: true }); ok(/DESPESA COM COMBUST/i.test(await page.innerText('body')), 'o relatório abre para ver e imprimir');
    ok(page.erros.length === 0, `sem erros de JavaScript (${page.erros.slice(0, 2).join(' | ')})`); await page.context().close();
    /* período sem registros */
    const z = await abrir(cel, false); const e0 = soma(() => false); if (H !== M + '-01') { const k = await card(z.page, 0); ok(/R\$\s0,00/.test(await k.innerText()), 'cartão Hoje zerado'); await k.click(); await z.page.waitForSelector('.dc-tot'); await z.page.waitForTimeout(400); ok(confere(await topo(z.page), e0) && /Não há lançamentos neste período/.test(await z.page.innerText('.dc-tab')), 'zerado também abre e avisa que não há lançamentos'); const av = await z.page.evaluate(() => { const r = document.querySelector('.dc-tab td.vazio').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + 12); return !!e && !!e.closest('.dc-tab'); }); ok(av, 'o aviso aparece na primeira tela, sem ficar atrás do menu de baixo'); await z.page.screenshot({ path: `/tmp/v328-${nome}-vazio.png` }); }
    await z.page.context().close();
  }
} catch (e) { console.error('ERRO NO TESTE', e); falhas++; } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo'); process.exit(falhas ? 1 : 0);
