#!/usr/bin/env node
// Teste de ponta a ponta da V254 (Despesa com combustível com os abastecimentos da bomba, pesquisa/filtros/relatório e lançamento curto),
// no navegador, com o programa REAL (saida/claude.html) e o banco central simulado. Dados só de teste (fictícios), em memória.
// Pedido do Jeferson (14/12/2026): os lançamentos de dezembro de entrega e administrativo (não da fábrica) vão para a Despesa com
// combustível do Setor de Combustível; o lançamento tem que ser fácil; a tela ganha barra de pesquisa, últimos lançamentos e relatório.
//  · entram só o veículo da empresa (entrega e administrativo) e o veículo do dono, de 01/12/2026 em diante; máquina da fábrica, diesel do
//    barro e terceiros ficam de fora; é só leitura (nada é gravado) e tocar na linha abre o abastecimento;
//  · pesquisa, filtros por período, origem e tipo, e o relatório;
//  · o lançamento novo aberto por aqui mostra só os campos essenciais e salva com motorista e valor (à vista, no Caixa).
// V328: a lista, a pesquisa e os filtros ficam na consulta (#/combEntrega/lista); os cenários dos cartões estão no teste da V328.
// Uso: node scripts/construir.mjs && node scripts/testar-despesa-combustivel-v254.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const it = (o) => o;
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['locais', 'v-caminhao', it({ id: 'v-caminhao', nome: 'Caminhão Teste A', tipo: 'Caminhão', setor: 'combustivel', setorTrabalho: 'Entrega', situacao: 'Ativo' })],
  ['locais', 'v-carro', it({ id: 'v-carro', nome: 'Carro Teste B', tipo: 'Carro', setor: 'combustivel', situacao: 'Ativo' })],
  ['locais', 'v-pa', it({ id: 'v-pa', nome: 'Pá Teste', tipo: 'Pá carregadeira', setor: 'combustivel', situacao: 'Ativo' })],
  ['produtos', 'p-s500', { id: 'p-s500', nome: 'Diesel S500', setor: 'combustivel', unidade: 'L', tipoItem: 'Combustível' }],
  ['consumos', '2026-12-s0', { chave: '2026-12-s0', items: {
    c1: { id: 'c1', setor: 'combustivel', data: '2026-12-08', hora: '08:00', localId: 'v-caminhao', produtoId: 'p-s500', unidade: 'L', quantidade: 100, custoTotal: 779, operador: 'Motorista Um', abastecidoEm: 'Veículo da empresa (entrega e administrativo)' },
    c2: { id: 'c2', setor: 'combustivel', data: '2026-12-09', hora: '09:00', localId: 'v-carro', produtoId: 'p-s500', unidade: 'L', quantidade: 73, custoTotal: 568.67, operador: 'Dono', usoDono: 'Trabalho', abastecidoEm: 'Veículo do dono' },
    c3: { id: 'c3', setor: 'combustivel', data: '2026-12-07', hora: '07:00', localId: 'v-pa', produtoId: 'p-s500', unidade: 'L', quantidade: 200, custoTotal: 1584, operador: 'Op', abastecidoEm: 'Máquina da fábrica' },
    c4: { id: 'c4', setor: 'combustivel', data: '2026-12-10', hora: '10:00', produtoId: 'p-s500', unidade: 'L', quantidade: 70, custoTotal: 544, abastecidoEm: 'Veículo da extração do barro' },
    c5: { id: 'c5', setor: 'combustivel', data: '2026-12-07', hora: '07:30', produtoId: 'p-s500', unidade: 'L', quantidade: 60, custoTotal: 467, abastecidoEm: 'Veículo de terceiro', categoria: 'Combustível para terceiros', foraDaProducao: true },
    c6: { id: 'c6', setor: 'combustivel', data: '2026-11-20', hora: '08:00', localId: 'v-caminhao', produtoId: 'p-s500', unidade: 'L', quantidade: 50, custoTotal: 396, abastecidoEm: 'Veículo da empresa (entrega e administrativo)' },
  } }],
  ['fin', '2026-12-s0', { chave: '2026-12-s0', items: {
    __caixa: { id: '__caixa', nome: 'Caixa (dinheiro)', tipo: 'conta', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 0, dataSaldoInicial: '2026-10-22', data: '2026-10-29' },
    t1: { id: 't1', tipo: 'titulo', data: '2026-12-05', numero: 301, categoria: 'Combustível para entrega', motorista: 'Motorista Dois', beneficiario: 'Posto Teste', beneficiarioNome: 'Posto Teste', descricao: 'Posto da cidade', valor: 250, vencimento: '2026-12-05', pagamentos: [], setorOrigem: 'Setor de Combustível' },
  } }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 30000 });
  await page.waitForFunction(() => DATA.consumos.length >= 6 && (DATA.fTitulos || []).length >= 1, null, { timeout: 20000 }).catch(() => {});
  const n = await page.evaluate(() => ({ c: DATA.consumos.length, t: (DATA.fTitulos || []).length, l: DATA.locais.length }));
  ok(n.c >= 6 && n.t >= 1, `dados fictícios carregados: ${JSON.stringify(n)}`);

  const bomba = await page.evaluate(() => (window.dcBombaV254 ? window.dcBombaV254() : null));
  ok(Array.isArray(bomba), 'dcBombaV254 existe');
  const ids = (bomba || []).map((x) => x.id).sort().join(',');
  ok(ids === 'c1,c2', `entram só caminhão de entrega e carro do dono de dezembro (c1,c2): ${ids}`);

  await page.evaluate(() => { location.hash = '#/combEntrega/lista'; });
  await page.waitForSelector('.dc-busca', { timeout: 15000 });
  const linhas = await page.$$eval('table.tbl tbody tr[data-id]', (trs) => trs.map((t) => t.innerText.replace(/\s+/g, ' ').trim()));
  console.log(linhas.map((l) => '    · ' + l).join('\n'));
  ok(linhas.length === 3, `3 lançamentos na tela (1 do Financeiro + 2 da bomba): ${linhas.length}`);
  ok(linhas.some((l) => /Bomba · entrega/.test(l)) && linhas.some((l) => /veículo do dono/.test(l)), 'tipos da bomba aparecem');
  const total = await page.$eval('table.tbl tfoot', (e) => e.innerText.replace(/\s+/g, ' '));
  ok(/1\.597,67|1597,67/.test(total), `total = 250 + 779 + 568,67 = 1.597,67 → ${total}`);

  // pesquisa
  await page.fill('.dc-busca', 'posto');
  await page.waitForTimeout(700);
  const l2 = await page.$$eval('table.tbl tbody tr[data-id]', (trs) => trs.length);
  ok(l2 === 1, `pesquisa "posto" deixa 1 lançamento: ${l2}`);
  const foco = await page.evaluate(() => document.activeElement && document.activeElement.className);
  ok(/dc-busca/.test(foco || ''), 'a barra de pesquisa mantém o foco ao digitar');
  await page.click('.dc-limpa');
  await page.waitForTimeout(300);
  // filtro por origem
  await page.evaluate(() => { const x = document.querySelector('#dcS_orig'); x.value = 'Bomba da fábrica'; x.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  const l3 = await page.$$eval('table.tbl tbody tr[data-id]', (trs) => trs.length);
  ok(l3 === 2, `origem "Bomba da fábrica" mostra 2: ${l3}`);
  await page.click('.dc-limpa');
  // tocar numa linha da bomba abre o abastecimento
  await page.waitForTimeout(300);
  await page.click('tr[data-bomba="1"]');
  await page.waitForTimeout(500);
  const h1 = await page.evaluate(() => location.hash);
  ok(/^#\/consumos\//.test(h1), `linha da bomba abre o abastecimento: ${h1}`);
  await page.evaluate(() => { location.hash = '#/combEntrega/lista'; });
  await page.waitForSelector('.dc-busca');

  // relatório
  await page.click('.dc-rel');
  await page.waitForTimeout(1200);
  const rel = await page.evaluate(() => document.body.innerText.includes('RELATÓRIO DE DESPESA COM COMBUSTÍVEL') || document.body.innerText.toUpperCase().includes('DESPESA COM COMBUSTÍVEL'));
  ok(rel, 'o relatório abriu');
  await page.screenshot({ path: '/tmp/v254-relatorio.png' });
  await page.getByRole('button', { name: 'Gerar relatório' }).click().catch(() => {});
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/v254-relatorio2.png' });
  await page.evaluate(() => { location.hash = '#/combEntrega/lista'; });
  await page.waitForSelector('.dc-busca');
  await page.screenshot({ path: '/tmp/v254-tela.png', fullPage: true });

  // lançamento curto (V349: a janela é a das Despesas de entrega, curta, e o lançamento vale para as duas telas)
  await page.evaluate(() => novoCombEntrega());
  await page.waitForTimeout(1200);
  const rot = await page.evaluate(() => [...document.querySelectorAll('.cmp label')].filter((l) => l.offsetParent !== null).map((l) => l.textContent.replace(/\s*\*\s*$/, '').trim()));
  console.log('    campos visíveis (lançamento novo, a partir daqui): ' + rot.join(' | '));
  ok(rot.length > 0 && rot.length <= 11, `lançamento curto tem ${rot.length} campos (V354: com o preço por litro e a conta)`);
  ok(!rot.some((r) => /Vencimento|Competência|Centro de custo|Setor de origem|Conta|Multa|Juros|Linha digitável/i.test(r)), 'campos técnicos escondidos');
  await page.screenshot({ path: '/tmp/v254-lancar.png', fullPage: true });

  // salva só com motorista e valor
  await page.fill('#c_motoristaNome', 'Motorista Três');
  await page.fill('#c_valor', '120,50');
  await page.waitForTimeout(400);
  await page.locator('#camada [data-acao="salvar"]').click(); await page.waitForTimeout(700);
  await page.locator('.modal button', { hasText: 'Salvar assim mesmo' }).click({ timeout: 3000 }).catch(() => {});   // nome novo parecido com outro: confirma
  await page.waitForFunction(() => (DATA.fTitulos || []).some((t) => t.motorista === 'Motorista Três'), null, { timeout: 15000 }).catch(() => {});
  const novo = await page.evaluate(() => (DATA.fTitulos || []).find((t) => t.motorista === 'Motorista Três') || null);
  ok(!!novo, 'o lançamento curto salvou só com motorista e valor');
  ok(novo && novo.categoria === 'Combustível para entrega' && +novo.valor === 120.5, `categoria e valor certos (${novo && novo.categoria} · ${novo && novo.valor})`);
  ok(novo && (novo.pagamentos || []).length === 1 && novo.contaId === '__caixa', 'já nasce pago à vista, no Caixa');
  ok(novo && novo.condicaoT === undefined && novo.vencimento === novo.data, 'vencimento igual à data (sem conta a prazo)');
  ok(erros.length === 0, `sem erros de JavaScript na página (${erros.length}) ${erros.slice(0, 3).join(' || ')}`);
} catch (e) {
  console.error('ERRO NO TESTE', e);
  falhas++;
} finally {
  await browser.close();
  http.close();
}
console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
