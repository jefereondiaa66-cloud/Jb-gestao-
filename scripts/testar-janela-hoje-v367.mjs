#!/usr/bin/env node
// Teste da janela do dia no visual novo (V367), no programa REAL, num Chromium. Nada sai para a internet; dados FICTÍCIOS.
//   1. todo número "de hoje" dos setores abre a janela nova, em três tamanhos de tela: nada cortado, nada fora da largura, botões à vista
//   2. Combustível: litros, custo, divisão por combustível, selo, hora na frente e nome sem repetir quem abasteceu
//   3. Almoxarifado: compras divididas por grupo e situação escrita (Pago, Em aberto, Vencido)
//   4. Produção no celular: a tabela da janela diz o nome de cada campo
//   5. tocar no lançamento abre o lançamento; Setor Pessoal não tem a janela; abrir não grava nada
// Uso: node scripts/construir.mjs && node scripts/testar-janela-hoje-v367.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((rq, res) => {
  const p = join(RAIZ, decodeURIComponent(rq.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const D = '2026-11-20', R = { criadoEm: D + 'T11:00:00.000Z', criadoPor: 'u_DONO', alteradoEm: D + 'T11:00:00.000Z', alteradoPor: 'u_DONO' };
const balde = (c, l) => [c, '2026-11-s9', { chave: '2026-11-s9', items: Object.fromEntries(l.map((x) => [x.id, { ...x, ...R }])) }];
const item = (id, categoria) => ({ id, jbt: 'item', data: D, nome: 'Item ' + id, categoria, unidade: 'unidade', minimo: 0, ativo: true, local: 'Almoxarifado' });
const forn = (id, nome) => ({ id, jbt: 'fornecedor', data: D, nome, ativo: true });
const entr = (id, f, it, total, tit) => ({ id, jbt: 'entrada', data: D, fornecedorId: f, itens: [{ itemId: it, qtd: 2, preco: total / 2, total }], total, totalNota: total, nota: '1' + id.slice(1), forma: 'vista', parcelas: [{ n: 1, venc: D, valor: total }], frete: 0, pagoVia: 'PIX', finTitulos: [tit] });
const tit = (id, numero, valor, pago, vencimento) => ({ id, tipo: 'titulo', numero, data: D, descricao: 'Compra', valor, categoria: 'Peças e materiais', beneficiarioTipo: 'Outro', beneficiarioNome: 'x', vencimento, pagamentos: pago ? [{ id: 'p' + id, data: D, valor, forma: 'PIX', contaId: 'conta1' }] : [] });
const EXTRA = [
  ['locais', 'cac1', { id: 'cac1', nome: 'Caçamba Exemplo 24.250 – Motorista Exemplo', setor: 'combustivel', situacao: 'Ativo', tipo: 'Caçamba', ...R }],
  balde('consumos', [
    { id: 'jx1', data: D, hora: '08:22', setor: 'combustivel', produtoId: 'prodS500', quantidade: 150, unidade: 'L', custoTotal: 1145.13, localId: 'cac1', operador: 'Motorista Exemplo' },
    { id: 'jx2', data: D, hora: '10:05', setor: 'combustivel', produtoId: 'prodS10', quantidade: 80, unidade: 'L', custoTotal: 500, localId: 'veic02' }]),
  balde('alm', [item('i1', 'Peças e manutenção'), item('i2', 'Cozinha'), item('i3', 'Limpeza'), forn('fa', 'Casa de Peças Exemplo'), forn('fb', 'Supermercado Exemplo'), forn('fc', 'Distribuidora Exemplo'),
    entr('e1', 'fa', 'i1', 1240, 'tt1'), entr('e2', 'fb', 'i2', 862.4, 'tt2'), entr('e3', 'fc', 'i3', 214.9, 'tt3')]),
  balde('fin', [tit('tt1', 901, 1240, false, '2026-12-20'), tit('tt2', 902, 862.4, true, D), tit('tt3', 903, 214.9, false, '2026-11-10'),
    { ...tit('tt4', 904, 717, true, D), categoria: 'Combustível para entrega', motorista: 'Motorista Exemplo', descricao: 'Diesel no posto', beneficiarioNome: 'Posto Exemplo' }]),
  balde('prodFab', [
    { id: 'jh1', tipo: 'fornada', confirmacao: 'Confirmada', data: D, hora: '07:30', fornoId: 'forno01', numero: 90, quantidade: 54000, situacao: 'Confirmado', responsavel: 'Forneiro Exemplo' },
    { id: 'jh2', tipo: 'desenforna', data: D, hora: '09:10', fornoId: 'forno01', primeira: 20000, segunda: 900, quebrados: 300, trincados: 100, outras: 0, total: 21300, situacao: 'Confirmado', responsavel: 'Encarregado Exemplo' },
    { id: 'jh3', tipo: 'secagem', data: D, hora: '08:00', mov: 'Entrada no secador', grades: 40, delta: 40, responsavel: 'Operador Exemplo' },
    { id: 'jh4', tipo: 'secagem', data: D, hora: '10:00', mov: 'Saída do secador', grades: 35, delta: 35 },
    { id: 'jh5', tipo: 'pronto', embarque: true, mov: 'Saída', data: D, hora: '11:20', caminhao: 'Caminhão Exemplo', quantidade: 9000 }]),
];
const DOCS = [...gerarDadosSinteticos(1, 7), ...EXTRA];
const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: ['u_DONO'] });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  srv.estado.gravarDireto('config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, tema: { m: 'claro', p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir(w, h) {
  const cel = w < 600, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: cel, hasTouch: cel, locale: 'pt-BR', timezoneId: 'America/Fortaleza' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date(D + 'T17:17:00-03:00') });
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html#/setores');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 60000 }); await page.waitForTimeout(1200);
  return page;
}
const SEL = '[data-jbhoje],[data-rel],[data-vk="dia"],[data-vk="hoje"],[data-cpgb="hoje"],[data-almhoje]';
const ir = async (page, r) => { for (const z of r.split('>')) { await page.evaluate((x) => JBNAV.ir('#/' + x), z); await page.waitForTimeout(650); } };
const limpar = (page) => page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));
const ler = (page) => page.evaluate(() => { const m = document.querySelector('.alh-v236'); if (!m) return null; const r = m.getBoundingClientRect(), vis = (e) => getComputedStyle(e).display !== 'none';
  const fora = [...m.querySelectorAll('.alh-cab *,.alh-tot *,.alh-ul *,.acoes *')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && !e.closest('svg') && (q.right > r.right + 1 || q.left < r.left - 1); }).length;
  const corta = [...m.querySelectorAll('.alh-cab :is(h3,span),.alh-tot :is(b,span),.alh-ul :is(b,small,em),.acoes .btn')].filter((e) => vis(e) && getComputedStyle(e).display !== 'inline' && e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 30));
  const a = m.querySelector('.acoes').getBoundingClientRect();
  return { t: m.querySelector('h3').textContent, tot: ((m.querySelector('.alh-tot') || {}).innerText || '').replace(/\s+/g, ' '), itens: [...m.querySelectorAll('.alh-ul li')].map((l) => l.innerText.replace(/\s+/g, ' ')), fora, corta, bot: a.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0 }; });
const SET = ['setor-combustivel', 'setor-lenha', 'setor-vendas', 'setor-producao', 'setor-barro', 'setor-financeiro', 'setor-almox', 'deDesp', 'combEntrega', 'combLenha', 'pfornadas', 'pdesenf', 'pembarque', 'psecent', 'psecsai', 'painelvendas', 'barroCons', 'fpainel', 'setor-lenha>consumos', 'setor-combustivel>consumos'];
/* cada tela tem de abrir pelo menos estas janelas */
const TEM = { 'setor-combustivel': ['Abastecido hoje', 'Custo abastecido hoje'], 'setor-lenha': ['Compras de hoje', 'Consumo hoje'], 'setor-vendas': ['Vendas de hoje'], 'setor-producao': ['Maromba hoje', 'Desenfornado hoje'], 'setor-barro': ['Barro consumido hoje'], 'setor-financeiro': ['Pagar hoje'], 'setor-almox': ['Compras de hoje', 'Saídas de hoje'],
  deDesp: ['Despesas de hoje', 'Viagens de hoje'], combEntrega: ['Despesa com combustível de hoje'], combLenha: ['Combustível para lenha de hoje'], pfornadas: ['Enfornado hoje'], pdesenf: ['Desenfornado hoje'], pembarque: ['Embarcado hoje'], psecent: ['Entrou no secador hoje'], psecsai: ['Saiu do secador hoje'], painelvendas: ['Vendas de hoje'], fpainel: ['Programado para hoje'], 'setor-lenha>consumos': ['Consumo hoje'], 'setor-combustivel>consumos': ['Abastecido hoje'] };
try {
  for (const [nome, w, h] of [['celular (390)', 390, 844], ['celular estreito (360)', 360, 740], ['computador', 1360, 860]]) {
    console.log('\n' + nome.toUpperCase()); const page = await abrir(w, h); const V = {}, ruim = []; let n = 0;
    const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.versao]))); const antes = await versao();
    for (const s of SET) { await ir(page, s); const q = await page.evaluate((x) => [...document.querySelectorAll(x)].filter((e) => e.offsetParent).length, SEL); V[s] = [];
      for (let i = 0; i < q; i++) { await page.evaluate(([x, j]) => { const e = [...document.querySelectorAll(x)].filter((z) => z.offsetParent)[j]; if (e) e.click(); }, [SEL, i]); await page.waitForTimeout(380);
        const m = await ler(page); if (!m) { await limpar(page); await ir(page, s); continue; } n++; V[s].push(m); if (m.fora || m.corta.length || !m.bot) ruim.push(s + ' › ' + m.t + ' ' + m.corta.join('/')); await limpar(page); } }
    ok(!ruim.length, `${n} janelas abertas: nada cortado, nada fora e botões à vista ${ruim.slice(0, 5).join(' ;; ')}`);
    const falta = Object.entries(TEM).filter(([s]) => w > 600 || !s.endsWith('>consumos') /* no celular a lista esconde o resumo */).flatMap(([s, l]) => l.filter((t) => !V[s].some((m) => m.t === t)).map((t) => s + ' › ' + t)); ok(!falta.length, 'todos os setores abrem a janela nova ' + falta.join(' ;; '));
    const de = (s, t) => V[s].find((m) => m.t === t) || { tot: '', itens: [] }, c = de('setor-combustivel', 'Abastecido hoje'), k = de('setor-combustivel', 'Custo abastecido hoje');
    ok(/230 L 2 lançamentos R\$\s1\.645,13 de custo S500 150 L.* S10 80 L/.test(c.tot), 'Combustível: litros, custo e divisão por combustível (' + c.tot + ')');
    ok(c.itens.length === 2 && c.itens[1] === 'S500 Caçamba Exemplo 24.250 08:22 Motorista Exemplo 150 L R$ 1.145,13'.replace('R$ ', c.itens[1].includes('R$\u00a0') ? 'R$\u00a0' : 'R$ '), 'linha: selo, veículo sem repetir o motorista, hora, litros e valor (' + c.itens[1] + ')');
    ok(/^R\$\s1\.645,13 2 lançamentos 230 L/.test(k.tot) && /R\$\s1\.145,13 150 L$/.test(k.itens[1] || ''), 'Custo: o valor vem primeiro, com os litros embaixo');
    const a = de('setor-almox', 'Compras de hoje'); ok(/3 compras Material R\$\s1\.240,00 Cozinha R\$\s862,40 Limpeza R\$\s214,90/.test(a.tot) && a.itens.length === 3 && ['Em aberto', 'Pago', 'Vencido'].every((x) => a.itens.some((l) => l.includes(x))), 'Almoxarifado: total por grupo e situação de cada compra (' + a.tot + ')');
    { const x = de('combEntrega', 'Despesa com combustível de hoje'); ok(x.itens.some((l) => /Motorista Exemplo.*Diesel no posto.*R\$\s717,00/.test(l)), 'Despesa com combustível: a de hoje aparece na janela (' + x.tot + ' → ' + x.itens.join(' | ') + ')'); }
    ok(/54\.000 tijolos em 1 lançamento/.test(de('pfornadas', 'Enfornado hoje').tot) && /9\.000 tijolos em 1 embarque/.test(de('pembarque', 'Embarcado hoje').tot) && /Caminhão Exemplo 11:20/.test(de('pembarque', 'Embarcado hoje').itens[0] || ''), 'Produção: enfornado e embarcado de hoje, um cartão por lançamento (' + [de('pfornadas', 'Enfornado hoje'), de('pembarque', 'Embarcado hoje')].map((x) => x.tot + ' → ' + x.itens.join(' | ')).join(' ;; ') + ')');
    if (w < 600) { await ir(page, 'setor-producao'); await page.evaluate(() => document.querySelector('[data-rel="marM"]').click()); await page.waitForTimeout(500);
      const t = await page.evaluate(() => [...document.querySelectorAll('.alh-corpo tbody tr:first-child td')].filter((d) => d.offsetParent && d.textContent.trim()).map((d) => d.dataset.l || '')); ok(t.length > 3 && t.every(Boolean), 'tabela da Produção: cada número com o nome (' + t.join(', ') + ')'); await limpar(page); }
    await ir(page, 'setor-combustivel'); await page.evaluate(() => [...document.querySelectorAll('[data-jbhoje="cons-combustivel"]')].find((e) => e.offsetParent).click()); await page.waitForSelector('.alh-ul a'); await page.click('.alh-ul a'); await page.waitForTimeout(700);
    ok(/^#\/consumos\/jx/.test(await page.evaluate(() => location.hash)), 'tocar no lançamento abre o lançamento');
    await limpar(page); await ir(page, 'combEntrega'); await page.evaluate(() => document.querySelector('[data-jbhoje="dchoje"]').click()); await page.waitForSelector('.alh-v236'); const tj = (await ler(page)).tot.match(/R\$\s[\d.,]+/)[0]; await page.click('.alh-v236 .acoes a'); await page.waitForSelector('.dc-tot'); await page.waitForTimeout(400);
    ok(/^R\$ 717,00$/.test(tj) && (await page.evaluate(() => location.hash)) === '#/combEntrega/lista' && (await page.innerText('.dc-tot')).replace(/\s+/g, ' ').includes(tj) && (await page.inputValue('#dcDe')) === D && (await page.inputValue('#dcAte')) === D, '"Ver todos" leva à consulta de hoje, com o mesmo total (' + tj + ')');
    const dp = []; for (const r of ['painel', 'funcionarios', 'folha', 'pontoGestao', 'jornada', 'alimentacao']) { await limpar(page); await ir(page, r); if (await page.evaluate(() => document.querySelectorAll('[data-jbhoje],.alh-v236').length)) dp.push(r); } ok(!dp.length, 'Setor Pessoal continua como estava ' + dp.join(' '));
    const dps = JSON.parse(await versao()), a0 = new Set(JSON.parse(antes).map(String)), mud = dps.map(String).filter((x) => !a0.has(x) && !x.startsWith('diagnostico,')); /* o diário técnico do próprio programa não conta */ ok(!mud.length, 'nada foi gravado ' + mud.slice(0, 4).join(' ')); ok(!page.erros.length, 'sem erro de página ' + page.erros.slice(0, 2).join(' | ')); await page.context().close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
