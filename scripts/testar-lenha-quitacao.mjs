#!/usr/bin/env node
// Teste do relatório "Controle de pagamentos e formas de quitação da lenha" (V186), no navegador,
// com o programa REAL (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs).
// Os dados são de teste e só existem no banco simulado, em memória. Confere que o relatório lê os
// mesmos lançamentos de sempre (compras, pagamentos, combustível da bomba, produto do almoxarifado),
// separa dinheiro de descontos, fecha com o saldo do Financeiro e não grava nada.
//
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-quitacao.mjs
// FOTOS=<pasta> guarda capturas da tela e do documento.
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 8);
const dia = (n) => mes + String(Math.min(n, +hoje.slice(8, 10))).padStart(2, '0');
const compra = (id, numero, forn, nome, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: dia(1), vencimento: hoje, status: 'Concluída', fornecedorId: forn, fornecedor: { nome },
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha de eucalipto', unidade: 'm³', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: dia(1) + 'T08:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha de eucalipto', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['fornecedores', 'f_a', { id: 'f_a', setor: 'lenha', nome: 'Fornecedor Exemplo A', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_b', { id: 'f_b', setor: 'lenha', nome: 'Fornecedor Exemplo B', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['almItens', 'it_bota', { id: 'it_bota', codigo: 'EPI-001', nome: 'Bota de teste', categoria: 'EPI', unidade: 'par', ativo: true }],
  ['almItens', 'it_luva', { id: 'it_luva', codigo: 'EPI-002', nome: 'Luva de teste', categoria: 'EPI', unidade: 'par', ativo: true }],
  /* A: R$ 5.000,00 (o exemplo do pedido): Pix 2.000 + dinheiro 1.000 + cheque 500 (um estornado fica fora) */
  compra('c_a', 1, 'f_a', 'Fornecedor Exemplo A', 100, 50, { pagamentos: [
    { id: 'pa1', data: dia(2), valor: 2000, forma: 'PIX', contaId: 'ct1', por: 'u_DONO' }, { id: 'pa2', data: dia(2), valor: 1000, forma: 'Dinheiro', contaId: 'cx', por: 'u_DONO' },
    { id: 'pa3', data: dia(3), valor: 500, forma: 'Cheque', contaId: 'ct1', por: 'u_DONO' }, { id: 'pa4', data: dia(3), valor: 700, forma: 'PIX', contaId: 'ct1', por: 'u_DONO', estornado: { motivo: 'lançado errado', em: dia(3) + 'T10:00:00.000Z' } }] }),
  /* B: R$ 1.000,00 sem nenhum pagamento; e uma compra cancelada, que não entra */
  compra('c_b', 2, 'f_b', 'Fornecedor Exemplo B', 20, 50, {}),
  compra('c_x', 3, 'f_b', 'Fornecedor Exemplo B', 10, 50, { status: 'Cancelada', cancelamento: { motivo: 'teste' } }),
  /* combustível da bomba da fábrica para o fornecedor A: 100 L a R$ 8,00 = R$ 800,00 (lançado no Setor de Combustível) */
  ['consumos', 'ab_a', { id: 'ab_a', setor: 'combustivel', produtoId: 'p_s500', data: dia(2), hora: '09:00', quantidade: 100, unidade: 'L', abastecidoEm: 'Fornecedor de lenha', origem: 'Estoque da fábrica',
    combLenha: { fornecedorId: 'f_a', fornecedorNome: 'Fornecedor Exemplo A', precoUnit: 8, valor: 800 }, criadoEm: dia(2) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }],
  /* produtos entregues ao fornecedor A: 2 pares de bota (R$ 200,00) e 6 pares de luva (R$ 300,00) */
  ['clCtrl', 'pr_bota', { id: 'pr_bota', tipo: 'prod', fornecedorId: 'f_a', fornecedorNome: 'Fornecedor Exemplo A', data: dia(2), forma: 'Produto do almoxarifado (EPI, ferramenta, material)', origemItem: 'Comprado fora só para pagar (não estava no estoque)',
    itemId: 'it_bota', itemNome: 'Bota de teste', quantidade: 2, unidade: 'par', precoUnit: 100, valor: 200, criadoEm: dia(2) + 'T09:10:00.000Z', criadoPor: 'u_DONO' }],
  ['clCtrl', 'pr_luva', { id: 'pr_luva', tipo: 'prod', fornecedorId: 'f_a', fornecedorNome: 'Fornecedor Exemplo A', data: dia(2), forma: 'Produto do almoxarifado (EPI, ferramenta, material)', origemItem: 'Comprado fora só para pagar (não estava no estoque)',
    itemId: 'it_luva', itemNome: 'Luva de teste', quantidade: 6, unidade: 'par', precoUnit: 50, valor: 300, criadoEm: dia(2) + 'T09:20:00.000Z', criadoPor: 'u_DONO' }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => !['compras', 'consumos', 'almItens'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  /* compras, abastecimento e itens do almoxarifado entram pela função de gravar do próprio sistema (coleções agrupadas) */
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras', 'consumos', 'almItens'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 3 && DATA.consumos.length === 1 && (DATA.clCtrl || []).length === 2 && (DATA.almItens || []).length === 2 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });

  console.log('Controle de pagamentos e formas de quitação da lenha');
  const versaoAntes = await page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.versao])));
  /* 1. o relatório, pela função (mesmos números do Financeiro) */
  const r = await page.evaluate(() => {
    const R = RELS_V.find((x) => x.id === 'rc_lenha_quit'); const U = { setor: 'lenha', ini: hoje().slice(0, 8) + '01', fim: hoje(), fornecedor: '' };
    const res = R.b(U); const item = (l) => (res.extras[0].itens.find((x) => x[0].startsWith(l)) || [])[1];
    const cta = window.CPL_LENHA.contas();
    return { linhas: res.rows.map((x) => ({ forn: x.forn, obr: x.obr, bruto: x.bruto, pix: x.pix, din: x.din, chq: x.chq, fin: x.fin, comb: x.comb, epi: x.epi, bota: x.bota, out: x.out, quit: x.quit, liq: x.liq, saldo: x.saldo, dif: x.dif, sit: x.sit, obs: x.obs + ' | ' + res.extras[2].rows.filter((z) => z.forn === x.forn).map((z) => z.mod + ': ' + z.desc).join('; ') })),
      resumo: Object.fromEntries(res.extras[0].itens.map((x) => [x[0], x[1]])), desemb: item('Total efetivamente desembolsado'), bruto: item('Total geral'),
      saldoFin: round2(soma(cta, (x) => x.saldo)), pagoFin: round2(soma(cta, (x) => x.pago)), soA: R.b({ ...U, fornecedor: 'f_a' }).rows.length, fora: R.b({ ...U, ini: '2020-01-01', fim: '2020-01-31' }).rows.length,
      titulos: res.extras.map((x) => x.titulo), livres: res.extras[4].rows.length, pend: res.extras[3].rows.length, porForn: res.extras[1].rows.length };
  });
  const a = r.linhas.find((x) => x.forn === 'Fornecedor Exemplo A'), b = r.linhas.find((x) => x.forn === 'Fornecedor Exemplo B');
  ok(r.linhas.length === 2, `duas obrigações no período; a compra cancelada fica fora (${r.linhas.length})`);
  ok(a && a.bruto === 5000 && a.pix === 2000 && a.din === 1000 && a.chq === 500 && a.comb === 800 && a.epi === 300 && a.bota === 200 && a.out === 0 && a.fin === 0,
    `obrigação de R$ 5.000,00: Pix 2.000, dinheiro 1.000, cheque 500, combustível 800, EPIs 300, botas 200 (${JSON.stringify(a)})`);
  ok(a && a.quit === 4800 && a.liq === 3500 && a.saldo === 200 && a.dif === 0 && a.sit !== 'Quitado', `total quitado 4.800, líquido em dinheiro 3.500, falta 200, sem diferença; estornado fora (${a && [a.quit, a.liq, a.saldo, a.dif, a.sit]})`);
  ok(a && /bomba da fábrica/.test(a.obs) && /Bota de teste/.test(a.obs) && /Luva de teste/.test(a.obs) && /falta pagar/.test(a.obs), 'combustível e materiais identificados, pendência sinalizada');
  ok(b && b.bruto === 1000 && b.quit === 0 && b.saldo === 1000 && /Pendente|Vencido/.test(b.sit), `obrigação sem pagamento aparece inteira como pendente (${b && [b.bruto, b.quit, b.saldo, b.sit]})`);
  ok(/6\.000,00$/.test(r.bruto) && /3\.500,00$/.test(r.desemb), `resumo: obrigações ${r.bruto}, desembolsado em dinheiro ${r.desemb}`);
  ok(r.saldoFin === 1200 && r.pagoFin === 3500, `fecha com a conta dos fornecedores no Financeiro: saldo ${r.saldoFin}, pago em dinheiro ${r.pagoFin}`);
  ok(r.soA === 1 && r.fora === 0, 'filtros de favorecido e de período');
  ok(r.titulos.length === 5 && r.pend === 2 && r.porForn === 2 && r.livres === 0, `blocos: ${r.titulos.join(' | ')}`);

  /* 2. na tela: atalho do menu da Lenha, tabela, resumo e exportação */
  await page.evaluate(() => { location.hash = '#/lenhaQuitacao'; });
  await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && [...document.querySelectorAll('.rel-extra h3')].some((h) => /Resumo geral por modalidade/.test(h.textContent)), null, { timeout: 15000 });
  const tela = await page.evaluate(() => ({ aberto: (document.querySelector('.rel-itens a.on') || {}).textContent, ths: [...document.querySelectorAll('.relgrid table.tbl')[0].querySelectorAll('thead th')].map((x) => x.textContent),
    total: (document.querySelectorAll('.relgrid table.tbl')[0].querySelector('tfoot') || {}).textContent, botoes: [...document.querySelectorAll('[data-x]')].map((x) => x.dataset.x),
    filtros: [...document.querySelectorAll('.filtros [data-r]')].map((x) => x.dataset.r), menu: [...document.querySelectorAll('a[href="#/lenhaQuitacao"]')].length }));
  ok(/Controle de pagamentos e formas de quitação da lenha/.test(tela.aberto || ''), 'o atalho abre o relatório');
  ok(['Pix', 'Dinheiro', 'Cheque', 'Combustível', 'EPIs', 'Botas', 'Situação'].every((c) => tela.ths.includes(c)), `colunas por modalidade na tela (${tela.ths.join(', ')})`);
  ok(/6\.000,00/.test(tela.total || '') && /3\.500,00/.test(tela.total || ''), 'linha de total');
  ok(tela.botoes.includes('pdf') && tela.botoes.includes('xlsx') && tela.filtros.includes('rapido') && tela.filtros.includes('fornecedor') && tela.filtros.includes('ini'), `exporta PDF e Excel; filtros de período e favorecido (${tela.filtros.join(', ')})`);
  ok(tela.menu >= 1, 'atalho no menu do Setor da Lenha');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'quitacao-tela.png'), fullPage: true });
  await page.evaluate(() => document.querySelector('[data-x="ver"]').click());
  await page.waitForTimeout(800);
  /* se o sistema perguntar quem é o responsável pelo relatório, segue com o primeiro */
  await page.evaluate(() => { const b = [...document.querySelectorAll('.veu button, .modal button')].find((x) => /Gerar relatório/.test(x.textContent)); if (b) b.click(); });
  await page.waitForTimeout(1500);
  const doc = await page.evaluate(() => { const el = document.querySelector('.docv, .doc-folha, #docVer, .veu') || document.body; return el.innerText; });
  ok(/CONTROLE DE PAGAMENTOS E FORMAS DE QUITAÇÃO DA LENHA/i.test(doc) && /RESUMO GERAL POR MODALIDADE/i.test(doc) && /3\.500,00/.test(doc), 'documento (PDF) abre com a tabela e o resumo');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'quitacao-documento.png'), fullPage: true });
  if (FOTOS) { const esp = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\s*Baixar\s*$/.test(x.textContent)); if (b) b.click(); });
    const d = await esp; if (d) await d.saveAs(join(FOTOS, 'quitacao.pdf')); else console.log('  – PDF não baixado neste ambiente (bibliotecas externas bloqueadas no teste)'); }

  /* 3. só leitura: nada mudou no banco */
  const versaoDepois = await page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.versao])));
  ok(versaoAntes === versaoDepois, 'o relatório não gravou nada no banco');
  ok(erros.length === 0, `sem erros de JavaScript${erros.length ? ': ' + erros.join(' | ') : ''}`);
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
