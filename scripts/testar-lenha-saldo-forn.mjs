#!/usr/bin/env node
// Teste do relatório "Contas a pagar da lenha: saldo e pagamentos por fornecedor" (V203; extrato por fornecedor ao tocar na linha: V205), no navegador,
// com o programa REAL (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs).
// Os dados são de teste e só existem no banco simulado, em memória. Confere que o relatório lê os
// mesmos lançamentos de sempre (compras, pagamentos, combustível da bomba, produto do almoxarifado),
// separa dinheiro de descontos, fecha com o saldo do Financeiro e não grava nada.
//
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-saldo-forn.mjs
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
  ['fornecedores', 'f_c', { id: 'f_c', setor: 'lenha', nome: 'Fornecedor Exemplo C', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['almItens', 'it_bota', { id: 'it_bota', codigo: 'EPI-001', nome: 'Bota de teste', categoria: 'EPI', unidade: 'par', ativo: true }],
  ['almItens', 'it_luva', { id: 'it_luva', codigo: 'EPI-002', nome: 'Luva de teste', categoria: 'EPI', unidade: 'par', ativo: true }],
  /* A: R$ 5.000,00 (o exemplo do pedido): Pix 2.000 + dinheiro 1.000 + cheque 500 (um estornado fica fora) */
  compra('c_a', 1, 'f_a', 'Fornecedor Exemplo A', 100, 50, { pagamentos: [
    { id: 'pa1', data: dia(2), valor: 2000, forma: 'PIX', contaId: 'ct1', por: 'u_DONO' }, { id: 'pa2', data: dia(2), valor: 1000, forma: 'Dinheiro', contaId: 'cx', por: 'u_DONO' },
    { id: 'pa3', data: dia(3), valor: 500, forma: 'Cheque', contaId: 'ct1', por: 'u_DONO' }, { id: 'pa4', data: dia(3), valor: 700, forma: 'PIX', contaId: 'ct1', por: 'u_DONO', estornado: { motivo: 'lançado errado', em: dia(3) + 'T10:00:00.000Z' } }] }),
  /* B: R$ 1.000,00 sem nenhum pagamento; e uma compra cancelada, que não entra */
  compra('c_b', 2, 'f_b', 'Fornecedor Exemplo B', 20, 50, {}),
  compra('c_x', 3, 'f_b', 'Fornecedor Exemplo B', 10, 50, { status: 'Cancelada', cancelamento: { motivo: 'teste' } }),
  /* C: R$ 3.000,00 com uma baixa por ajuste de saldo (sem dinheiro) de 1.000 e Pix de 500 */
  compra('c_c', 4, 'f_c', 'Fornecedor Exemplo C', 60, 50, { pagamentos: [
    { id: 'pc1', data: dia(2), valor: 1000, forma: 'Baixa por ajuste de saldo', semDinheiro: true, por: 'u_DONO' }, { id: 'pc2', data: dia(3), valor: 500, forma: 'PIX', contaId: 'ct1', por: 'u_DONO' }] }),
  /* B também deve R$ 2.000,00 de uma entrega de mês anterior (o relatório vale desde o início, não só o mês) */
  compra('c_old', 5, 'f_b', 'Fornecedor Exemplo B', 40, 50, { data: '2026-10-15', vencimento: '2026-10-30', criadoEm: '2026-10-15T08:00:00.000Z' }),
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
  await page.waitForFunction(() => DATA.compras.length === 5 && DATA.consumos.length === 1 && (DATA.clCtrl || []).length === 2 && (DATA.almItens || []).length === 2 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });

  console.log('Contas a pagar da lenha: saldo e pagamentos por fornecedor');
  const versaoAntes = await page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.versao])));
  /* 1. o relatório, pela função */
  const r = await page.evaluate(() => {
    const R = RELS_V.find((x) => x.id === 'rc_lenha_saldo'); const U = { setor: 'lenha', fornecedor: '' };
    const res = R.b(U); const cta = window.CPL_LENHA.contas();
    const ordem = RELS_V.filter((x) => x.id === 'rc_lenha_saldo' || x.id === 'rc_pagar' || x.id === 'rc_lenha_pag' || x.id === 'rc_lenha_quit').map((x) => x.id);
    const um = R.b({ ...U, fornecedor: 'f_a' }); const Q = (x) => Object.fromEntries((x.extras[0] || {}).itens || []);
    return { cols: res.cols.map((c) => c.l), rows: res.rows.map(({ _doc, ...o }) => o), nota: res.nota, titulos: (res.extras || []).map((x) => x.titulo), soDoc: res.extras.every((x) => x.soDoc), nome: R.n, um: { tit: um.doc.titulo, partes: um.extras.map((x) => x.titulo), quadro: Q(um), pe: um.extras[1].pe.saldo, foot: um.extras[0].foot, nota: um.extras[1].nota, cols: um.extras[1].cols.map((c) => c.l) },

      cls: ['Cimento', 'Milheiros (tijolos)', 'PIX', 'Dinheiro', 'BOTA', 'Nota na loja', 'Baixa por ajuste de saldo', 'Outra', 'Cheque', 'Combustível da fábrica'].map((f) => modFormaSaldoL(f, false)).join(),
      saldoFin: round2(soma(cta, (x) => x.saldo)), soB: R.b({ ...U, fornecedor: 'f_b' }).rows.length, soC: R.b({ ...U, fornecedor: 'f_c' }).rows, ordem,
      comPeriodo: R.b({ setor: 'lenha', fornecedor: '', ini: '2026-12-01', fim: '2026-12-07' }).rows.length };
  });
  const L = (n) => r.rows.find((x) => x.forn === n);
  const a = L('Fornecedor Exemplo A'), b = L('Fornecedor Exemplo B'), c = L('Fornecedor Exemplo C');
  ok(r.rows.length === 3, `um fornecedor por linha (${r.rows.length}); a compra cancelada fica fora`);
ok(r.nome === 'Saldos devedores e pagamentos a fornecedores', 'nome exato pedido pelo dono');
  ok(r.cols.join('|') === 'Fornecedor|Total pago|Falta pagar', `colunas do extrato impresso (${r.cols.join(', ')})`);
  ok(r.cls === 'cim,tij,pix,din,epi,merc,out,cf,cf,comb', 'cada forma na modalidade certa; cimento e tijolos separados do dinheiro: ' + r.cls);
  ok(/^Extrato do fornecedor de lenha · Fornecedor Exemplo A · posição de /.test(r.um.tit) && r.um.partes.slice(0, 2).join('|') === 'Entregas e quanto foi pago, de que forma|Todas as entregas e pagamentos, um a um' && /^Créditos ainda não abatidos/.test(r.um.partes[2] || '') && r.um.cols.join('|') === 'Data|M³|Entrega|Descrição|Pagamento|Saldo', `um fornecedor: o extrato igual ao do papel (${r.um.partes.join(' / ')})`);
  ok(r.um.pe === 200 && /200,00/.test(r.um.foot[1]) && !Object.keys(r.um.quadro).some((k) => /Cimento|Tijolos|Loja/.test(k)) && Object.keys(r.um.quadro).length === 7, 'saldo final 200,00; sem cimento e tijolos para quem não recebeu');
  ok(a && a.bruto === 5000 && a.pix === 2000 && a.din === 1000 && a.cf === 500 && a.comb === 800 && a.epi === 500 && a.out === 0 && a.quit === 4800 && a.saldo === 200,
    `A: Pix 2.000, dinheiro 1.000, cheque 500, combustível 800, EPIs e botas 500; total pago 4.800; falta 200 (${JSON.stringify(a)})`);
  ok(b && b.bruto === 3000 && b.quit === 0 && b.saldo === 3000, `B: entrega do mês anterior entra (3.000 = 1.000 deste mês + 2.000 de outubro) (${JSON.stringify(b)})`);
  ok(c && c.bruto === 3000 && c.pix === 500 && c.din === 0 && c.out === 1000 && c.quit === 1500 && c.saldo === 1500, `C: a baixa por ajuste de saldo vai em “Ajustes”, não em dinheiro (${JSON.stringify(c)})`);
  ok(r.saldoFin === 4700 && Math.round((a.saldo + b.saldo + c.saldo) * 100) / 100 === 4700, `fecha com a conta dos fornecedores no Financeiro: ${r.saldoFin}`);
  ok(r.rows[0].forn === 'Fornecedor Exemplo B' && r.rows[1].forn === 'Fornecedor Exemplo C', 'ordem: quem mais falta pagar primeiro');
  ok(r.soB === 1 && r.soC.length === 1 && r.soC[0].forn === 'Fornecedor Exemplo C', 'filtro por fornecedor');
  ok(r.comPeriodo === 3, 'com período, ninguém com saldo some');
  ok(r.titulos.length === 9 && r.soDoc && r.titulos.filter((x) => /^Fornecedor Exemplo [ABC] · /.test(x)).length === 9, `todos: o extrato de cada fornecedor, um depois do outro (${r.titulos.length} partes)`);
  ok(!/ATENÇÃO/.test(r.um.nota || ''), 'sem diferença a conferir nos dados de teste');
  ok(r.ordem[0] === 'rc_lenha_saldo' && r.ordem.indexOf('rc_lenha_saldo') < r.ordem.indexOf('rc_pagar'), `é o primeiro do grupo “Fornecedores e pagamentos” (${r.ordem.join(' > ')})`);

  /* 1a. V309: + nas entregas e - nos pagamentos; os números não mudam */
  const sg = await page.evaluate(() => { const R = RELS_V.find((x) => x.id === 'rc_lenha_saldo'); const x = R.b({ setor: 'lenha', ini: '', fim: '', fornecedor: 'f_a' }).extras; const q = Object.fromEntries(x[0].itens); const d = document.createElement('div'); d.innerHTML = htmlExtraRel(x[1]);
    const doc = docExtratoLenhaFornV({ setor: 'lenha', ini: '', fim: '' }, 'f_a'); const t = doc.blocos.find((b) => b.cls === 'fvd-ctl');
    return { bruto: q['Entregas de lenha (valor bruto)'], formas: x[0].itens.filter(([l, v]) => !/^(Entregas|Saldo anterior)/.test(l) && v !== '—').map((i) => i[1]), foot: x[0].foot[1], body: [...d.querySelectorAll('tbody tr')].map((r) => [r.children[2].textContent, r.children[4].textContent, r.children[5].textContent]), doc: t.body.map((r) => [r[2], r[4], r[5]]), num: x[1].rows.every((r) => [r.ent, r.pago].every((v) => v === '' || typeof v === 'number')) }; });
  ok(/^\+ /.test(sg.bruto) && sg.formas.length > 0 && sg.formas.every((v) => /^- /.test(v)) && !/^[+-]/.test(sg.foot), `resumo: entregas com + e pagamentos com - (${sg.bruto} | ${sg.formas.join(' | ')} | saldo ${sg.foot})`);
  ok([sg.body, sg.doc].every((L) => L.length > 1 && L.every(([e, p, s]) => (e ? /^\+ /.test(e) && !p : /^- /.test(p)) && !/^\+/.test(s))) && sg.num, `um a um: + na entrega, - no pagamento, na tela e no documento (${sg.doc.slice(0, 3).map((x) => x.join('/')).join(' ; ')})`);

  /* 1a2. V311: só os pagamentos em vermelho (tela e documento) */
  const vm = await page.evaluate(() => { const D = docExtratoLenhaFornV({ setor: 'lenha', ini: '', fim: '' }, 'f_a'); const h = document.createElement('div'); h.innerHTML = htmlDoc(D); document.body.appendChild(h); const pg = [...h.querySelectorAll('td')].filter((t) => getComputedStyle(t).color === 'rgb(200, 20, 31)').map((t) => t.textContent); const neg = [...h.querySelectorAll('td')].filter((t) => /- R\$/.test(t.textContent)).length; h.remove();
    const x = RELS_V.find((r) => r.id === 'rc_lenha_saldo').b({ setor: 'lenha', fornecedor: 'f_a' }).extras; const d = document.createElement('div'); d.innerHTML = htmlExtraRel(x[0]) + htmlExtraRel(x[1]); const tela = [...d.querySelectorAll('.vm-pg')].map((e) => e.textContent); return { pg, neg, tela }; });
  ok(vm.neg > 5 && vm.pg.length === vm.neg + 1 && vm.pg.every((t) => !/\+/.test(t)) && vm.tela.length > 5 && vm.tela.every((t) => /^- /.test(t)), `pagamentos em vermelho, entregas e saldo não (${vm.pg.length} no documento, ${vm.tela.length} na tela)`);

  /* 1b. V293: dia da semana à esquerda da data para todos; descrição curta só para a Viviane */
  const v = await page.evaluate(() => { const le = () => controleLenhaFornV('f_a').rows.map((x) => [x.data, x.desc, x.pago, x.saldo]); const n = APP.nome; const antes = le(); APP.nome = 'Viviane Teste'; const viv = le(); APP.nome = 'Bayron Teste'; const bay = le(); APP.nome = n; const aj = () => controleLenhaFornV('f_c').rows.map((x) => x.desc).filter((x) => /juste/.test(x)).join(); const ajB = aj(); APP.nome = 'Viviane Teste'; const ajV = aj(); APP.nome = n; return { ajB, ajV, antes, viv, bay, sem: diaDataL('2026-12-22') }; });
  ok(v.sem === 'Terça 22/12/2026' && v.antes.every((x) => /^(Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado) \d\d\/\d\d\/\d{4}$/.test(x[0])), `dia da semana ao lado da data (${v.antes[0][0]})`);
  ok(v.antes.some((x) => /^Lenha · entrega nº/.test(x[1])) && JSON.stringify(v.antes) === JSON.stringify(v.bay), 'os outros usuários continuam vendo o número da entrega e a conta');
  ok(v.ajV === 'Ajuste de saldo' && v.ajB === 'Ajuste de saldo (sem dinheiro)', `ajuste de saldo: curto só para a Viviane (${v.ajV} / ${v.ajB})`);
  ok(v.viv.some((x) => x[1] === 'Lenha') && !v.viv.some((x) => /entrega nº|Caixa/.test(x[1])) && v.viv.some((x) => /^Combustível · /.test(x[1])) && v.viv.every((x, i) => x[2] === v.antes[i][2] && x[3] === v.antes[i][3]), `Viviane: descrição curta, combustível completo, mesmos valores (${v.viv.map((x) => x[1]).join(' | ')})`);

  /* 2. na tela */
  await page.evaluate(() => { location.hash = '#/lenhaSaldoForn'; });
  await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && document.querySelector('.relgrid table.tbl'), null, { timeout: 15000 });
  const tela = await page.evaluate(() => ({ aberto: (document.querySelector('.rel-itens a.on') || {}).textContent, ths: [...document.querySelectorAll('.relgrid table.tbl')[0].querySelectorAll('thead th')].map((x) => x.textContent),
    total: (document.querySelectorAll('.relgrid table.tbl')[0].querySelector('tfoot') || {}).textContent, botoes: [...document.querySelectorAll('[data-x]')].map((x) => x.dataset.x), menu: [...document.querySelectorAll('a[href="#/lenhaSaldoForn"]')].length,
    lista: [...document.querySelectorAll('.rel-itens a')].map((x) => x.textContent.trim()), periodo: (document.querySelector('.filtros [data-r="ini"]') || {}).value }));
  ok(/^Saldos devedores e pagamentos a fornecedores$/.test(tela.aberto || ''), 'o atalho abre o relatório');
  ok(['Total pago', 'Falta pagar'].every((t) => tela.ths.includes(t)), `colunas na tela (${tela.ths.join(', ')})`);
  ok(/11\.000,00|11.000/.test(tela.total || '') || /4\.700,00/.test(tela.total || ''), `linha de total (${(tela.total || '').replace(/\s+/g, ' ').slice(0, 160)})`);
  ok(tela.botoes.includes('pdf') && tela.botoes.includes('xlsx'), 'exporta PDF e Excel');
  ok(!tela.periodo, 'abre em todo o período (sem data de início)');
  { const i1 = tela.lista.findIndex((t) => /^Saldos devedores e pagamentos a fornecedores$/.test(t)), i2 = tela.lista.indexOf('Contas a pagar'); ok(i1 >= 0 && i2 >= 0 && i1 < i2, `na lista de relatórios vem antes do “Contas a pagar” genérico (${i1} < ${i2})`); }
  { const vis = await page.evaluate(() => { const th = [...document.querySelectorAll('.relgrid table.tbl')[0].querySelectorAll('thead th')].find((z) => /Falta pagar/.test(z.textContent)); const w = document.querySelector('.relgrid table.tbl').closest('.tabwrap, .relgrid') || document.body; const a = th.getBoundingClientRect(), b = w.getBoundingClientRect(); return { dir: Math.round(a.right), borda: Math.round(b.right) }; });
    ok(vis.dir <= vis.borda + 2, `a coluna “Falta pagar” aparece sem rolar para o lado (${vis.dir} <= ${vis.borda})`); }
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-tela.png'), fullPage: true });

  /* 3. atalhos: início da Lenha, tela Contas a pagar e menu */
  await page.evaluate(() => { location.hash = '#/setor-lenha'; });
  await page.waitForFunction(() => document.querySelector('.cpf175'), null, { timeout: 15000 });
  const ini = await page.evaluate(() => ({ atalho: [...document.querySelectorAll('.cpf175 a[href="#/lenhaSaldoForn"]')].map((x) => x.textContent.trim()) }));
  ok(ini.atalho.length === 1 && /saldo e pagamentos de cada fornecedor/.test(ini.atalho[0]), `Início da Lenha tem o atalho (${ini.atalho.join(' | ')})`);
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-inicio.png'), fullPage: true });
  await page.evaluate(() => { location.hash = '#/pagar'; });
  await page.waitForFunction(() => document.querySelector('#svCorpo table.fin-forn'), null, { timeout: 15000 });
  const pag = await page.evaluate(() => ({ botao: [...document.querySelectorAll('#svCorpo a.btn[href="#/lenhaSaldoForn"]')].map((x) => x.textContent.trim()) }));
  ok(pag.botao.length === 1 && /saldo e pagamentos de cada fornecedor/.test(pag.botao[0]), `Contas a pagar do Setor da Lenha tem o botão (${pag.botao.join(' | ')})`);
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-pagar.png') });
  await page.evaluate(() => { location.hash = '#/fLenha'; });
  await page.waitForFunction(() => document.querySelector('#cplExp'), null, { timeout: 15000 });
  const fin = await page.evaluate(() => ({ botao: [...document.querySelectorAll('a.btn[href="#/lenhaSaldoForn"]')].map((x) => x.textContent.trim()) }));
  ok(fin.botao.length === 1 && /Relatório de saldos e pagamentos/.test(fin.botao[0]), `Contas a pagar – Lenha (Financeiro) tem o botão (${fin.botao.join(' | ')})`);
  await page.evaluate(() => document.querySelector('a.btn[href="#/lenhaSaldoForn"]').click());
  await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && document.querySelector('.relgrid table.tbl'), null, { timeout: 15000 });
  ok(true, 'o botão abre o relatório');

  /* 4. documento (visualizar) */
  await page.evaluate(() => document.querySelector('[data-x="ver"]').click());
  await page.waitForTimeout(800);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.veu button, .modal button')].find((x) => /Gerar relatório/.test(x.textContent)); if (b) b.click(); });
  await page.waitForTimeout(1500);
  const doc = await page.evaluate(() => { const el = document.querySelector('.docv, .doc-folha, #docVer, .veu') || document.body; return el.innerText; });
  ok(/EXTRATO DOS FORNECEDORES DE LENHA/i.test(doc) && /FALTA PAGAR/i.test(doc) && /TODAS AS ENTREGAS E PAGAMENTOS/i.test(doc), 'documento abre com a tabela por fornecedor e a lista de pagamentos');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-documento.png'), fullPage: true });

  /* 4b. no celular */
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { location.hash = '#/lenhaSaldoForn'; });
  await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && document.querySelector('.relgrid table.tbl'), null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const cel = await page.evaluate(() => ({ largura: document.documentElement.scrollWidth, janela: window.innerWidth, texto: document.querySelector('.relgrid').innerText }));
  ok(cel.largura <= cel.janela + 4, `no celular a página não estoura a largura (${cel.largura} <= ${cel.janela})`);
  ok(/Fornecedor Exemplo B\s+R\$\s3\.000,00/.test(cel.texto), 'no celular aparece o fornecedor com o que falta pagar');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-celular.png'), fullPage: true });

  /* 4c. tocar num fornecedor (no celular) abre o extrato dele: ver, PDF, imprimir e compartilhar */
  await page.evaluate(() => { location.hash = '#/lenhaSaldoForn'; });
  await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && document.querySelector('.relgrid table.tbl tr[data-ri]'), null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const dica = await page.evaluate(() => [...document.querySelectorAll('.relgrid p.ajuda')].map((x) => x.textContent).join(' | '));
  ok(/Toque num fornecedor para ver o extrato dele/.test(dica), 'a tela avisa que dá para tocar no fornecedor');
  const linhas = await page.evaluate(() => [...document.querySelectorAll('.relgrid table.tbl')[0].querySelectorAll('tbody tr')].map((tr) => ({ clic: tr.classList.contains('clic'), t: tr.innerText.replace(/\s+/g, ' ').slice(0, 40) })));
  ok(linhas.length === 3 && linhas.every((l) => l.clic), `todos os fornecedores são tocáveis (${linhas.map((l) => l.clic).join(',')})`);
  await page.evaluate(() => { const tr = [...document.querySelectorAll('.relgrid table.tbl')[0].querySelectorAll('tbody tr')].find((x) => /Fornecedor Exemplo A/.test(x.innerText)); tr.scrollIntoView({ block: 'center' }); tr.click(); });
  await page.waitForSelector('.dc-pop button', { timeout: 5000 });
  const menu = await page.evaluate(() => { const p = document.querySelector('.dc-pop'); const r = p.getBoundingClientRect(); return { itens: [...p.querySelectorAll('button')].map((b) => b.firstChild.textContent.trim()), dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
  ok(['Visualizar documento', 'Gerar PDF', 'Imprimir', 'Compartilhar'].every((t) => menu.itens.includes(t)), `o toque abre o menu: ${menu.itens.join(' · ')}`);
  ok(menu.dentro, 'o menu cabe inteiro na tela do celular');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-toque-menu.png') });
  await page.evaluate(() => { const b = [...document.querySelectorAll('.dc-pop button')].find((x) => /Visualizar documento/.test(x.textContent)); b.click(); });
  await page.waitForTimeout(900);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.veu button, .modal button')].find((x) => /Gerar relatório/.test(x.textContent)); if (b) b.click(); });
  await page.waitForTimeout(1500);
  const ext = await page.evaluate(() => { const el = document.querySelector('.docv, .doc-folha, #docVer, .veu') || document.body; return el.innerText; });
  ok(/EXTRATO DO FORNECEDOR DE LENHA/i.test(ext) && /Fornecedor Exemplo A/.test(ext), 'o extrato abre com o nome do fornecedor');
  ok(/R\$\s?200,00/.test(ext) && /R\$\s?5\.000,00/.test(ext) && /R\$\s?2\.000,00/.test(ext), 'extrato de A com falta pagar 200, entregas 5.000 e Pix 2.000');
  ok(/ENTREGAS E QUANTO FOI PAGO, DE QUE FORMA/i.test(ext) && /Combust[íi]vel[^\n]*\n?[^\n]*R\$\s?800,00/.test(ext) && /EPIs e botas[^\n]*\n?[^\n]*R\$\s?500,00/.test(ext), 'o extrato mostra de que forma foi pago (Pix, dinheiro, cheque, combustível, EPIs e botas, ajustes)');
  ok(/TODAS AS ENTREGAS E PAGAMENTOS/i.test(ext) && /100 L · bomba/i.test(ext) && /Bota de teste/.test(ext), 'o extrato traz cada entrega e cada pagamento (combustível, bota…)');
  ok(/Ajustes \(baixa[^\n]*\s+—\s+Saldo final \(falta pagar\)\s+R\$\s?200,00/.test(ext), 'V277: o item 1 termina com o saldo final, embaixo dos ajustes');
  /* V276: item 2 como o controle da planilha: data, m³, valor da entrega, descrição, pagamento e saldo depois de cada linha */
  const ctl = await page.evaluate(() => ['f_a', 'f_b', 'f_c'].map((f) => { const x = controleLenhaFornV(f); const cta = window.CPL_LENHA.conta(f); return { f, rows: x.rows, pe: x.pe.saldo, cols: x.cols.map((c) => c.l), ent: round2(soma(x.rows, (r) => +r.ent || 0)), pago: round2(soma(x.rows, (r) => +r.pago || 0)), fecha: round2(cta.saldo - cta.credito) }; }));
  ok(ctl[0].cols.join('|') === 'Data|M³|Entrega|Descrição|Pagamento|Saldo', `colunas da planilha (${ctl[0].cols.join(', ')})`);
  ok(ctl.every((x) => Math.abs(x.pe - x.fecha) < 0.005 && Math.abs(x.ent - x.pago - x.pe) < 0.005 && x.rows[x.rows.length - 1].saldo === x.pe), `o saldo da última linha é o que falta pagar no Financeiro (${ctl.map((x) => x.pe).join(', ')})`);
  ok(ctl[0].rows[0].m3 === 100 && ctl[0].rows[0].ent === 5000 && ctl[0].rows[0].saldo === 5000 && ctl[0].rows.length === 7 && ctl[1].rows[0].data === 'Quinta 15/10/2026' && ctl[1].rows[1].saldo === 3000, 'cada entrega com m³ e valor, em ordem de data, com o saldo acumulado; estorno e compra cancelada ficam fora');
  const cabe = await page.evaluate(() => { const t = document.querySelector('.fvd-ctl'); if (!t) return null; const r = [...t.querySelectorAll('td')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().right); return { dir: Math.max(...r), janela: innerWidth, n: t.querySelectorAll('.c5').length }; });
  ok(cabe && cabe.n === 8 && cabe.dir <= cabe.janela, `no celular o pagamento e o saldo de cada linha cabem na tela (${JSON.stringify(cabe)})`);
  ok(/100,000/.test(ext) && /R\$\s?4\.800,00/.test(ext), 'm³ com três casas e o total pago no rodapé');
  ok(!/Fornecedor Exemplo B|Fornecedor Exemplo C/.test(ext), 'o extrato é só do fornecedor tocado');
  if (FOTOS) await page.screenshot({ path: join(FOTOS, 'saldo-fornecedores-extrato.png'), fullPage: true });

  /* 5. só leitura */
  const versaoDepois = await page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.versao])));
  ok(versaoAntes === versaoDepois, 'o relatório não gravou nada no banco');
  ok(erros.length === 0, `sem erros de JavaScript${erros.length ? ': ' + erros.join(' | ') : ''}`);
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
