#!/usr/bin/env node
// Teste de ponta a ponta da V331 (todo o Setor de Combustível com a mesma facilidade de consulta da Despesa com combustível):
// cada indicador abre a lista que o explica, com o mesmo total; pesquisa, período e filtros onde faltavam; relatório com o que está
// filtrado; voltar mantém a consulta. No navegador, com o programa REAL (saida/claude.html), o visual "Vidro claro" (o da produção)
// e o banco central simulado. Dados só de teste (fictícios), em memória: nada é gravado e o teste confere isso no fim.
// Pedido do Jefferson (24/12/2026). Roda no computador (1300) e no celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-combustivel-modulo-v331.mjs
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
const fimM = iso(new Date(agora.getFullYear(), agora.getMonth() + 1, 0));
const MA = iso(new Date(agora.getFullYear(), agora.getMonth(), 0)).slice(0, 7);
const som = (l, f) => Math.round(l.reduce((a, x) => a + f(x), 0) * 1000) / 1000;
const rs = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lt = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' L';

/* ---------- dados de teste (tudo inventado) ---------- */
const cons = {}, comp = {}, mov = {}, fin = {}, barro = {}, desp = {};
const ab = (id, data, hora, prod, q, custo, x = {}) => { cons[id] = { id, setor: 'combustivel', produtoId: prod, data, hora, quantidade: q, unidade: 'L', custoTotal: custo, custoUnit: +(custo / q).toFixed(4), origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', criadoEm: data + 'T' + hora + ':00.000Z', criadoPor: 'u_DONO', ...x }; };
const cp = (id, n, data, prod, nome, qtd, preco, x = {}) => { comp[id] = { id, tipoOp: 'compra', setor: 'combustivel', numero: n, data, vencimento: data, status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome: 'Posto Exemplo' }, itens: [{ produtoId: prod, nome, unidade: 'L', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'PIX', condicao: 'A prazo', criadoEm: data + 'T10:00:00.000Z', criadoPor: 'u_DONO', ...x }; };
cp('c1', 1, A + '-01-02', 's10', 'Diesel S10', 5000, 6); cp('c2', 2, A + '-01-02', 's500', 'Diesel S500', 5000, 6.5);
cp('c4', 4, MA + '-10', 's10', 'Diesel S10', 1000, 6.2); cp('c5', 5, M + '-01', 's500', 'Diesel S500', 600, 6.6, { pagamentos: [{ id: 'pg1', data: M + '-01', valor: 1000, forma: 'PIX' }] });
cp('c6', 6, H, 's10', 'Diesel S10', 300, 6.3, { vencimento: iso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 20)) });
cp('c7', 7, M + '-01', 's10', 'Diesel S10', 999, 6, { status: 'Cancelada', cancelamento: { motivo: 'teste', em: M + '-01T12:00:00.000Z', por: 'u_DONO' } });
for (let i = 0; i < 90; i++) ab('j' + i, `${MA}-${p2(3 + (i % 20))}`, p2(7 + (i % 10)) + ':00', i % 2 ? 's10' : 's500', 20 + (i % 7), (20 + (i % 7)) * 6.5, { localId: ['m1', 'm2', 'v1'][i % 3], operador: ['Operador Um', 'Operador Dois', 'Motorista Um'][i % 3] });
ab('m1a', M + '-01', '07:30', 's10', 150, 975, { localId: 'm1', operador: 'Operador Um' });
ab('m1b', M + '-01', '08:10', 's500', 60, 402, { localId: 'm2', operador: 'Operador Dois' });
ab('m1c', M + '-01', '09:00', 's500', 70, 469, { localId: 'v1', operador: 'Motorista Um', abastecidoEm: 'Veículo da empresa (entrega e administrativo)' });
ab('m1f', M + '-01', '12:00', 's10', 55, 357.5, { abastecidoEm: 'Veículo de terceiro', terceiroNome: 'Caçamba Teste', categoria: 'Combustível para terceiros', foraDaProducao: true });
ab('h1', H, '07:00', 's10', 120, 780, { localId: 'm1', operador: 'Operador Um' });
ab('h2', H, '08:00', 's500', 50, 335, { localId: 'm2', operador: 'Operador Dois' });
const lenha = (id, data, q, v, forn, prod) => ab(id, data, '10:00', prod, q, v, { abastecidoEm: 'Fornecedor de lenha', operador: 'Mot ' + forn, combLenha: { fornecedorId: 'f' + forn, fornecedorNome: 'Lenheiro ' + forn, precoUnit: +(v / q).toFixed(2), valor: v } });
lenha('L1', H, 30, 240, 'A', 's10'); lenha('L2', M + '-01', 50, 400, 'B', 's500'); lenha('L3', MA + '-10', 20, 150, 'A', 's500'); lenha('L4', MA + '-12', 10, 70, 'B', 's10');
mov.e1 = { id: 'e1', setor: 'combustivel', tipo: 'Perda', produtoId: 's10', data: M + '-01', hora: '14:00', quantidade: 12, delta: -12, unidade: 'L', motivo: 'Vazamento de teste', criadoEm: M + '-01T14:00:00.000Z', criadoPor: 'u_DONO' };
mov.e2 = { id: 'e2', setor: 'combustivel', tipo: 'Entrada', produtoId: 's500', data: MA + '-06', hora: '08:00', quantidade: 90, delta: 90, unidade: 'L', valorUnit: 6, valorEntrada: 540, integrado: true, motivo: 'Entrada de teste', criadoEm: MA + '-06T08:00:00.000Z', criadoPor: 'u_DONO' };
fin.__caixa = { id: '__caixa', nome: 'Caixa (dinheiro)', tipo: 'conta', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 0, dataSaldoInicial: A + '-01-01', data: A + '-01-01' };
const R0 = { criadoEm: A + '-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
barro.cfg = { id: 'cfg', jbt: 'config', data: A + '-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, ...R0 };
const bd = (id, o) => { barro[id] = { id, jbt: 'dsl', combustivel: 'Diesel S10', responsavel: 'Resp Barro', ...R0, ...o }; };
bd('be1', { tipo: 'entrada', data: MA + '-08', hora: '09:00', litros: 200, obs: 'Carrada de teste' });
bd('bs1', { tipo: 'saida', origem: 'abastecimento', data: MA + '-18', hora: '10:00', litros: 25, localId: 'm1', operador: 'Operador Um', precoL: 6.2, custo: 155 });
bd('bs2', { tipo: 'saida', origem: 'abastecimento', data: M + '-01', hora: '15:00', litros: 40, localId: 'm1', operador: 'Operador Um', precoL: 6.2, custo: 248 });
bd('bc1', { tipo: 'compra', numero: 1, status: 'Orçamento', data: M + '-01', fornecedor: 'Posto Barro', litros: 500, precoL: 6, total: 3000 });
bd('bc2', { tipo: 'compra', numero: 2, status: 'Comprado', data: M + '-01', compradoEm: M + '-01T13:00:00.000Z', fornecedor: 'Posto Barro', litros: 300, precoL: 6.1, total: 1830 });
bd('bc3', { tipo: 'compra', numero: 3, status: 'Comprado', data: MA + '-05', compradoEm: MA + '-05T13:00:00.000Z', fornecedor: 'Posto Barro', litros: 100, precoL: 6, total: 600 });
const dp = (id, n, data, tipoDesp, valor, st = 'aprovado') => { desp[id] = { id, tipo: 'desp', numero: n, tipoDesp, valor, data, hora: '08:00', motoristaId: 'mtA', veiculoId: 'v1', viagemId: '', avulsa: true, justificativa: 'teste', destino: ['combustivel', 'arla'].includes(tipoDesp) ? 'entregas' : 'gerais', categoria: 'Teste', st, origemLanc: 'escritorio', criadoEm: data + 'T08:00:00.000Z', criadoPor: 'u_DONO', hist: [] }; };
dp('d1', 1, H, 'combustivel', 400); dp('d2', 2, M + '-01', 'combustivel', 250); dp('d3', 3, M + '-01', 'alimentacao', 60); dp('d4', 4, M + '-01', 'pedagio', 35, 'rejeitado'); dp('d5', 5, MA + '-10', 'combustivel', 999);
const vg = (id, n, data, st, x = {}) => { desp[id] = { id, tipo: 'viagem', numero: n, data, hora: '06:10', st, motoristaId: 'mtA', veiculoId: 'v1', destino: 'Cidade ' + n, cliente: 'Cliente ' + n, kmIni: 1000, origemLanc: 'escritorio', criadoEm: data + 'T06:10:00.000Z', criadoPor: 'u_DONO', hist: [], ...x }; };
vg('vg1', 1, H, 'andamento', { carga: { tijolos: 8000, paletes: 16 } }); vg('vg2', 2, M + '-01', 'concluida', { kmFim: 1200, carga: { tijolos: 9000, paletes: 18, paletesVolta: 14, voltaEm: M + '-01T18:00:00.000Z' } }); vg('vg3', 3, MA + '-12', 'concluida', { kmFim: 1100, carga: { tijolos: 5000, paletes: 10, paletesVolta: 10, voltaEm: MA + '-12T18:00:00.000Z' } }); vg('vg4', 4, M + '-01', 'cancelada');
Object.assign(desp.d1, { viagemId: 'vg1', avulsa: false }); Object.assign(desp.d2, { viagemId: 'vg2', avulsa: false }); Object.assign(desp.d5, { viagemId: 'vg3', avulsa: false });
/* pneus: 2 em estoque (1 novo, 1 usado), 1 instalado, 1 em manutenção, 1 em reforma, 1 descartado; serviços (1 cancelado) */
const PN = [], cr = { criadoEm: MA + '-02T10:00:00.000Z', criadoPor: 'u_DONO' };
const pneu = (i, cond, valor, movs) => { const id = 'pn' + i; PN.push(['clCtrl', id, { id, tipo: 'pnPneu', codigo: 'PN-000' + i, marca: i % 2 ? 'Marca A' : 'Marca B', modelo: 'Modelo', medida: '275/80 R22.5', condicao: cond, valorUnit: valor, origem: 'Saldo inicial', dataAquisicao: MA + '-02', ...cr }]);
  [['Entrada', {}], ...movs].forEach(([t, o], j) => PN.push(['clCtrl', `pm${i}_${j}`, { id: `pm${i}_${j}`, tipo: 'pnMov', pneuId: id, tipoMov: t, data: MA + '-0' + (3 + j), hora: '10:0' + j, ...cr, ...o }])); };
pneu(1, 'Novo', 2000, []); pneu(2, 'Usado', 900, []); pneu(3, 'Novo', 1800, [['Instalação', { localId: 'v1', posicao: 'DE', km: 52000 }]]); pneu(4, 'Usado', 700, [['Envio', { destino: 'Manutenção' }]]); pneu(5, 'Usado', 600, [['Envio', { destino: 'Reforma' }]]); pneu(6, 'Usado', 500, [['Descarte', {}]]);
const srv = (id, pneuId, tipoServ, valor, situacao = 'Concluído') => PN.push(['clCtrl', id, { id, tipo: 'pnServ', pneuId, tipoServ, valor, situacao, dataEntrada: MA + '-08', dataConclusao: MA + '-09', fornecedor: 'Borracharia Teste', ...cr }]);
srv('sv1', 'pn4', 'Conserto', 120); srv('sv2', 'pn5', 'Recapagem', 450); srv('sv3', 'pn2', 'Conserto', 80); srv('sv4', 'pn2', 'Conserto', 999, 'Cancelado');
const al = {}; const ae = (id, n, data, mot, veic, placa, q, valor, x = {}) => { al[id] = { id, tipo: 'abLenha', numero: n, data, hora: '09:00', postoId: 'f1', postoNome: 'Posto Exemplo', motoristaNome: mot, veiculoNome: veic, placa, produtoId: 's10', combNome: 'Diesel S10', quantidade: q, precoLitro: +(valor / q).toFixed(3), valor, vencimento: data, condicao: 'A prazo', pagamentos: [], historico: [], criadoEm: data + 'T09:00:00.000Z', criadoPor: 'u_DONO', ...x }; };
ae('al1', 1, H, 'Transportador Um', 'Caminhão de Lenha', 'LEN1A11', 40, 280); ae('al2', 2, M + '-01', 'Transportador Dois', 'Caçamba de Lenha', 'LEN2B22', 50, 360); ae('al3', 3, MA + '-10', 'Transportador Um', 'Caminhão de Lenha', 'LEN1A11', 30, 200);
ae('al4', 4, M + '-01', 'Transportador Dois', 'Caçamba de Lenha', 'LEN2B22', 10, 90, { cancelado: true, motivoCancel: 'teste' });
const P = (id, nome, x = {}) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo', estoqueMinimo: 500, ...x }];
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  /* o visual da produção: Vidro claro para todos */
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  P('s10', 'Diesel S10', { bombaLeitura: 10000, bombaNome: 'Bomba 1', bombaLeituraEm: MA + '-01T06:00:00.000Z' }), P('s500', 'Diesel S500', { estoqueMinimo: 50000 }),
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', cnpj: '11222333000181', situacao: 'Ativo' }],
  ['locais', 'm1', { id: 'm1', setor: 'combustivel', nome: 'Pá Carregadeira Teste', tipo: 'Pá carregadeira', situacao: 'Ativo', setorTrabalho: 'Produção', controleUso: 'Horímetro (h)' }],
  ['locais', 'm2', { id: 'm2', setor: 'combustivel', nome: 'Empilhadeira Teste', tipo: 'Empilhadeira', situacao: 'Ativo', setorTrabalho: 'Lenha', controleUso: 'Horímetro (h)' }],
  ['locais', 'v1', { id: 'v1', setor: 'combustivel', nome: 'Caminhão Teste', tipo: 'Caminhão', identificacao: 'ABC1D23', situacao: 'Ativo', setorTrabalho: 'Entrega', controleUso: 'Hodômetro (km)' }],
  ['despEntCad', 'cfg', { id: 'cfg', tipo: 'cfg', aprovadores: [], regras: {} }], ['despEntCad', 'mtA', { id: 'mtA', tipo: 'motorista', nome: 'Motorista Um', situacao: 'Ativo', veiculos: ['v1'] }],
  ...Object.values(al).map((r) => ['clCtrl', r.id, r]), ...PN,
  ['compras', M + '-s0', { chave: M + '-s0', items: comp }], ['consumos', M + '-s0', { chave: M + '-s0', items: cons }], ['estoqueMov', M + '-s0', { chave: M + '-s0', items: mov }],
  ['fin', M + '-s0', { chave: M + '-s0', items: fin }], ['barro', M + '-s0', { chave: M + '-s0', items: barro }], ['despEnt', M + '-s0', { chave: M + '-s0', items: desp }],
];
/* o que cada número tem de dar, contado aqui fora do programa */
const C = Object.values(cons), noMes = (x) => x.data.startsWith(M), noAno = (x) => x.data.startsWith(A);
const E = {
  consMes: { n: C.filter(noMes).length, l: som(C.filter(noMes), (x) => x.quantidade) },
  compMes: som(Object.values(comp).filter((x) => noMes(x) && x.status !== 'Cancelada'), (x) => x.total),
  m1Mes: C.filter((x) => noMes(x) && x.localId === 'm1').length,
  semVeic: C.filter((x) => noMes(x) && !x.localId && !x.combLenha).length,
  len: (f) => { const l = C.filter((x) => x.combLenha && f(x)); return { n: l.length, v: som(l, (x) => x.combLenha.valor), l: som(l, (x) => x.quantidade) }; },
  fabS10Mes: som(C.filter((x) => noMes(x) && x.produtoId === 's10'), (x) => x.quantidade),
  /* V349: as despesas de entrega somam também o que o caminhão de entrega abasteceu na bomba (a partir de 01/12/2026) */
  bombaEnt: (f) => som(C.filter((x) => x.localId === 'v1' && x.data >= '2026-12-01' && f(x)), (x) => x.custoTotal),
  despMes: som(Object.values(desp).filter((x) => x.tipo === 'desp' && noMes(x) && x.st !== 'rejeitado'), (x) => x.valor),
  alMes: { v: som(Object.values(al).filter((x) => noMes(x) && !x.cancelado), (x) => x.valor), n: Object.values(al).filter((x) => noMes(x) && !x.cancelado).length },
  despCombMes: som(Object.values(desp).filter((x) => noMes(x) && x.st !== 'rejeitado' && x.tipoDesp === 'combustivel'), (x) => x.valor),
};

E.despMes = som([E.despMes, E.bombaEnt(noMes)], (x) => x); E.despCombMes = som([E.despCombMes, E.bombaEnt(noMes)], (x) => x);
const http = createServer((req, res) => {
  const p = join(RAIZ, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

async function abrir(cel) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.consumos.length > 50, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => {
    marcarSetor('combustivel');
    /* espia o Exportar: o que foi para o relatório (linhas e filtros), sem mudar nada do programa */
    const o = window.exportar; window.__exp = []; window.exportar = function (f, nome, cols, rows, titulo, opc) { window.__exp.push({ f, nome, n: rows.length, titulo, filtros: (opc && opc.filtros) || '' }); return o.apply(this, arguments); };
  });
  return page;
}
/* retrato do banco inteiro (menos o diagnóstico diário, que o programa grava sozinho uma vez por dia, com ou sem consulta) */
const retrato = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\b/.test(k)) o[k] = JSON.stringify(d.dados); }); return o; });

try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel); const nome = cel ? 'cel' : 'pc';
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await page.waitForTimeout(1100); };
    const txt = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
    const hash = () => page.evaluate(() => location.hash);
    const topo = () => page.evaluate(() => scrollTo(0, 0));
    const cabe = async (rot) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${rot}: a tela cabe na largura, sem rolar para o lado`);
    const kpi = (re) => page.locator('#conteudo a.kpi').filter({ hasText: re }).first();
    const fecharJanelas = async () => { await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('.veu [data-x], .veu [data-r="0"]').forEach((b) => b.click())); await page.waitForTimeout(350); };
    const exporta = async (sel) => { await page.evaluate((q) => { window.__exp.length = 0; scrollTo(0, 0); document.querySelector(q).click(); }, sel); await page.waitForTimeout(400); await page.locator('.dc-pop [role="menuitem"]').filter({ hasText: 'Visualizar' }).first().click(); await page.waitForTimeout(900); const e = await page.evaluate(() => window.__exp[0] || null); await fecharJanelas(); return e; };
    const poe = (id, v) => page.evaluate(({ id, v }) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, { id, v });
    const valor = async (loc) => (await loc.locator('.v').innerText()).replace(/\s+/g, ' ').trim();
    const antes = await retrato(page);

    /* ===== 1. Início do setor ===== */
    await ir('setor-combustivel');
    let k = kpi(/^\s*Abastecido em/); const tk = (await k.innerText()).replace(/\s+/g, ' ');
    await k.click(); await page.waitForTimeout(1100);
    let st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length, l: linhasFiltradas('consumos').reduce((s, x) => s + (+x.quantidade || 0), 0) }));
    ok((await hash()) === '#/consumos' && st.f.data_de === M + '-01' && st.f.data_ate === fimM && st.n === E.consMes.n && Math.abs(st.l - E.consMes.l) < 0.001 && tk.includes(lt(E.consMes.l)), `Início › "Abastecido no mês" abre os ${E.consMes.n} abastecimentos do mês (${lt(E.consMes.l)}, o número do cartão)`);
    /* o total do filtro aparece no alto (computador) ou no fim da lista (celular), como em toda lista do programa */
    ok((await page.evaluate((l) => [...document.querySelectorAll('#conteudo .resumo, #conteudo tfoot, #conteudo .lc-total, #conteudo .tot-lista')].some((e) => e.offsetParent !== null && e.innerText.replace(/\s+/g, ' ').includes(l)) || document.querySelector('#conteudo').innerText.replace(/\s+/g, ' ').includes('Quantidade: ' + l), lt(E.consMes.l))) && (await page.evaluate(() => document.querySelectorAll('.veu').length)) === 0, `a lista mostra o total do filtro (${lt(E.consMes.l)}), sem janela por cima`);
    await cabe('Abastecimentos'); await page.screenshot({ path: `/tmp/v331-${nome}-abastecimentos.png` });
    /* relatório com o filtro */
    await topo(); await page.evaluate(() => { window.__exp.length = 0; document.querySelector('#bCsv').click(); }); await page.waitForTimeout(400);
    await page.locator('.dc-pop [role="menuitem"]').filter({ hasText: 'Visualizar' }).first().click(); await page.waitForTimeout(900);
    let ex = await page.evaluate(() => window.__exp[0] || null);
    ok(!!ex && ex.n === E.consMes.n && ex.filtros.includes('Período: ' + br(M + '-01') + ' a ' + br(fimM)), `o relatório de Abastecimentos leva as ${E.consMes.n} linhas do filtro e diz o período (${ex && ex.filtros})`);
    await fecharJanelas();
    /* abrir um lançamento e voltar mantém o filtro */
    await page.evaluate(() => { const id = linhasFiltradas('consumos')[0].id; JBNAV.ir('#/consumos/' + id); }); await page.waitForTimeout(900);
    await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(1100);
    st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length }));
    ok((await hash()) === '#/consumos' && st.f.data_de === M + '-01' && st.n === E.consMes.n, 'abrir um abastecimento e voltar mantém o período e o resultado');
    /* "Ver todos" do início mostra tudo */
    await ir('setor-combustivel');
    await page.locator('#conteudo .bloco h3 a[data-jbir="lista"][href="#/consumos"]').last().click(); await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length }));
    const antigos = await page.evaluate(() => MODS.consumos.extra().length);   /* V345: a lista inteira traz também os lançados pelo botão antigo do barro */
    ok(!st.f.data_de && !st.f.localId && st.n === C.length + antigos, `"Ver todos" abre os ${C.length} abastecimentos e os ${antigos} do botão antigo do barro, sem filtro guardado`);
    /* o gráfico dos últimos 30 dias abre esses 30 dias */
    await ir('setor-combustivel'); const d30 = iso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 29));
    await page.locator('#conteudo .bloco h3 a[data-jbir="lista"]').filter({ hasText: 'Ver lançamentos' }).click(); await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length }));
    ok(st.f.data_de === d30 && st.f.data_ate === H && st.n === C.filter((x) => x.data >= d30 && x.data <= H).length, `gráfico dos últimos 30 dias › "Ver lançamentos" abre só eles (${st.n})`);
    /* compras do mês */
    await ir('setor-combustivel'); k = kpi(/^\s*Compras em/); const tkc = (await k.innerText()).replace(/\s+/g, ' '); await k.click(); await page.waitForTimeout(1100);
    st = await page.evaluate(() => ({ f: ui('compras').f, t: linhasFiltradas('compras').reduce((s, x) => s + (+x.total || 0), 0) }));
    ok((await hash()) === '#/compras' && st.f.status === 'Concluída' && Math.abs(st.t - E.compMes) < 0.005 && tkc.includes(rs(E.compMes)), `Início › "Compras no mês" abre as compras do mês, sem as canceladas (${rs(E.compMes)}, o número do cartão)`);
    /* por veículo e máquina */
    await ir('setor-combustivel');
    const lin = page.locator('#conteudo li a[data-jbir="lista"]').filter({ hasText: 'Pá Carregadeira Teste' }).first(); await lin.click(); await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length }));
    ok(st.f.localId === 'm1' && st.f.data_de === M + '-01' && st.n === E.m1Mes, `Início › linha da máquina abre os ${E.m1Mes} abastecimentos dela no mês`);
    await ir('setor-combustivel');
    const sem = page.locator('#conteudo li a[data-jbir="lista"]').filter({ hasText: 'Sem local' }).first();
    if (await sem.count()) { await sem.click(); await page.waitForTimeout(1000); st = await page.evaluate(() => ({ f: ui('consumos').f, n: linhasFiltradas('consumos').length })); ok(st.f._semVeic === 'Sim' && st.n === E.semVeic, `Início › "Sem local" abre os ${E.semVeic} abastecimentos sem veículo cadastrado`); await page.evaluate(() => { ui('consumos').f = {}; }); }
    else ok(false, 'Início › a linha "Sem local" aparece');

    /* ===== 2. Combustível para lenha ===== */
    await ir('setor-combustivel'); k = kpi(/^\s*Combustível para lenha/); await k.click(); await page.waitForTimeout(1200);
    const lm = E.len(noMes), la = E.len(noAno), lh = E.len((x) => x.data === H), lt0 = E.len(() => true);
    let tl = await txt('.cbl-res');
    ok((await hash()) === '#/combLenha' && tl.includes(rs(lm.v)) && tl.includes(lm.n + ' abastecimento') && tl.includes(br(M + '-01')), `Início › "Combustível para lenha" abre o mês: ${tl}`);
    const cart = (re) => page.locator('#conteudo .hero a.kpi').filter({ hasText: re }).first();
    await topo(); await cart(/^\s*Hoje/).click(); await page.waitForTimeout(700);
    ok(/Combustível para lenha de hoje/.test(await txt('.veu')) && (await txt('.veu')).includes(rs(lh.v)), 'o cartão "Hoje" segue abrindo a janela do dia, com o total de hoje');
    await fecharJanelas();
    await topo(); await cart(new RegExp('^\\s*Em ' + A)).click(); await page.waitForTimeout(700); tl = await txt('.cbl-res');
    ok(tl.includes(rs(la.v)) && tl.includes(la.n + ' abastecimento') && tl.includes('01/01/' + A + ' a 31/12/' + A), `cartão do ano: ${tl}`);
    ok((await page.evaluate(() => document.querySelectorAll('.cbl-tab tbody tr[data-id]').length)) === la.n, 'a lista traz todos os abastecimentos do período');
    await topo(); await page.locator('[data-cblf]').first().click(); await page.waitForTimeout(600); tl = await txt('.cbl-res');
    const porF = {}; C.filter((x) => x.combLenha && noMes(x)).forEach((x) => { porF[x.combLenha.fornecedorNome] = (porF[x.combLenha.fornecedorNome] || 0) + x.combLenha.valor; });
    const maior = Object.entries(porF).sort((a, b) => b[1] - a[1])[0];
    ok(tl.includes(rs(maior[1])) && (await page.evaluate(() => document.querySelector('#cblF').value)) !== '', `linha "Por fornecedor" abre só ele no mês (${maior[0]}: ${tl})`);
    await cabe('Combustível para lenha'); await page.screenshot({ path: `/tmp/v331-${nome}-lenha.png` });
    /* pesquisa, filtros juntos, limpar */
    await poe('#cblF', ''); await poe('#cblDe', ''); await poe('#cblAte', ''); await poe('#cblQ', 'lenheiro b'); await page.waitForTimeout(500); tl = await txt('.cbl-res');
    const lb = E.len((x) => x.combLenha.fornecedorNome === 'Lenheiro B');
    ok(tl.includes(rs(lb.v)) && tl.includes(lb.n + ' abastecimento') && tl.includes('todo o período'), `pesquisa por fornecedor: ${tl}`);
    await poe('#cblDe', M + '-01'); await poe('#cblAte', fimM); await page.waitForTimeout(400); tl = await txt('.cbl-res');
    const lbm = E.len((x) => x.combLenha.fornecedorNome === 'Lenheiro B' && noMes(x));
    ok(tl.includes(rs(lbm.v)) && tl.includes(lbm.n + ' abastecimento'), `pesquisa e período juntos: ${tl}`);
    /* abrir e voltar */
    await page.locator('.cbl-tab tbody tr[data-id]').first().click(); await page.waitForTimeout(300); /* V368: no celular o toque abre a ficha do cartão, e o “Ver” abre o abastecimento */ await page.evaluate(() => { const b = document.querySelector('.cbl-tab tr.jlp-on [data-vcr=ver]'); if (b) b.click(); }); await page.waitForTimeout(900); const abriu = await hash();
    await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(1100);
    ok(/^#\/consumos\//.test(abriu) && (await hash()) === '#/combLenha' && (await page.evaluate(() => document.querySelector('#cblQ').value)) === 'lenheiro b' && (await txt('.cbl-res')).includes(rs(lbm.v)), 'abrir um abastecimento e voltar mantém a pesquisa, o período e o total');
    /* relatório */
    await topo(); await page.evaluate(() => { window.__exp.length = 0; }); await page.locator('#cblExp').click(); await page.waitForTimeout(400); await page.locator('.dc-pop [role="menuitem"]').filter({ hasText: 'Visualizar' }).first().click(); await page.waitForTimeout(900);
    ex = await page.evaluate(() => window.__exp[0] || null);
    ok(!!ex && ex.n === lbm.n && /Período: /.test(ex.filtros) && /Pesquisa: lenheiro b/.test(ex.filtros), `o relatório leva só o que está filtrado (${ex && ex.n} linha(s) · ${ex && ex.filtros})`);
    const gerar = page.getByRole('button', { name: 'Gerar relatório' });
    if (await gerar.count()) { await gerar.click(); await page.waitForTimeout(2200); ok(/COMBUST[ÍI]VEL PARA LENHA/i.test(await page.innerText('body')), 'o relatório abre na tela para ver e imprimir'); await page.screenshot({ path: `/tmp/v331-${nome}-lenha-relatorio.png` }); }
    await fecharJanelas(); await page.evaluate(() => { document.querySelectorAll('.doc-fechar,[data-fechar-doc],.vd-x').forEach((b) => b.click()); }); await page.waitForTimeout(300);
    if ((await hash()) !== '#/combLenha') { await ir('combLenha'); }
    /* período sem nada e limpar */
    await poe('#cblQ', ''); await poe('#cblDe', '2001-01-01'); await poe('#cblAte', '2001-01-31'); await page.waitForTimeout(400);
    ok(/Não há abastecimentos para fornecedor de lenha neste período/.test(await txt('.cbl-tab')) && (await txt('.cbl-res')).includes('R$ 0,00'), 'período sem lançamento: total zero e o aviso "Não há abastecimentos … neste período"');
    await poe('#cblDe', ''); await poe('#cblAte', ''); await page.waitForTimeout(400);
    ok((await txt('.cbl-res')).includes(rs(lt0.v)), `sem filtro volta o total geral (${rs(lt0.v)})`);

    /* ===== 3. Estoque central de diesel ===== */
    await ir('dieselCentral');
    const tot = () => txt('.dsl-res'); const ck = (re) => page.locator('#conteudo .hero a.kpi').filter({ hasText: re }).first();
    await topo(); let c1 = ck(/Estoque atual compartilhado/); let v1 = await valor(c1); await c1.click(); await page.waitForTimeout(900);
    ok((await tot()).startsWith('+' + v1) || (await tot()).startsWith(v1), `Estoque central › "Estoque atual" abre todo o histórico e a soma dá o saldo (${v1}: ${await tot()})`);
    await topo(); c1 = ck(/Total de entradas/); v1 = await valor(c1); await c1.click(); await page.waitForTimeout(900);
    ok((await txt('#dslChips .btn.pri')).startsWith('Entradas') && (await tot()).includes('entradas ' + v1) && (await tot()).includes(br(M + '-01')), `"Total de entradas no mês": ${await tot()}`);
    await topo(); c1 = ck(/Consumido pelo Barro/); v1 = await valor(c1); await c1.click(); await page.waitForTimeout(900);
    ok(v1 === lt(40) && (await txt('#dslChips .btn.pri')).startsWith('Consumo do Barro') && (await tot()).includes('saídas ' + v1), `"Consumido pelo Barro no mês" (${v1}): ${await tot()}`);
    await topo(); c1 = ck(/Consumido pela Fábrica/); v1 = await valor(c1); await c1.click(); await page.waitForTimeout(900);
    ok(v1 === lt(E.fabS10Mes) && (await txt('#dslChips .btn.pri')).startsWith('Consumo da Fábrica') && (await tot()).includes('saídas ' + v1), `"Consumido pela Fábrica no mês" (${v1}): ${await tot()}`);
    await topo(); c1 = ck(/Saldo do mês/); v1 = await valor(c1); await c1.click(); await page.waitForTimeout(900);
    ok((await tot()).replace('+', '').startsWith(v1.replace('+', '')) && (await txt('#dslChips .btn.pri')).startsWith('Tudo'), `"Saldo do mês" (${v1}): ${await tot()}`);
    ok((await page.evaluate(() => Math.round(document.querySelector('#dslHist').getBoundingClientRect().top))) < 400, 'a tela desce até o histórico');
    /* cada linha diz quantos litros entraram ou saíram e o saldo depois (no celular o cartão escondia os litros) */
    const lit = await page.evaluate(() => { const ls = [...document.querySelectorAll('#dslTab tbody tr')]; const cel = (l, k) => [...l.cells].find((x) => x.dataset.l === k); const ve = (c) => !!c && c.offsetHeight > 0 && c.offsetWidth > 0 && c.scrollWidth <= c.clientWidth + 1;
      return { n: ls.length, litros: ls.filter((l) => ve(cel(l, 'Litros'))).length, saldo: ls.filter((l) => ve(cel(l, 'Saldo após'))).length, juntos: ls.filter((l) => { const a = cel(l, 'Litros').getBoundingClientRect(), b = cel(l, 'Saldo após').getBoundingClientRect(); return a.right <= b.left + 1 && Math.abs((a.top + a.bottom) - (b.top + b.bottom)) < 24; }).length }; });
    /* V368: no celular a linha é um cartão; os litros são o número grande e o saldo vem logo embaixo */
    if (await page.evaluate(() => matchMedia('(max-width:900px)').matches)) Object.assign(lit, await page.evaluate(() => { const ls = [...document.querySelectorAll('#dslTab tbody tr.jlp-r')], ve = (e) => !!e && e.offsetHeight > 0; const a = ls.filter((l) => ve(l.querySelector('.jlp-rv')) && / L$/.test(l.querySelector('.jlp-rv').textContent)).length, b = ls.filter((l) => ve(l.querySelector('.jlp-rq')) && /^saldo [\d.,−-]+ L$/.test(l.querySelector('.jlp-rq').textContent)).length; return { litros: a, saldo: b, juntos: Math.min(a, b) }; }));
    ok(lit.n > 0 && lit.litros === lit.n && lit.saldo === lit.n && lit.juntos === lit.n, `cada movimentação mostra os litros e o saldo após, lado a lado (${lit.litros} e ${lit.saldo} de ${lit.n})`);
    await cabe('Estoque central'); await page.screenshot({ path: `/tmp/v331-${nome}-central.png` });
    /* pesquisa sem perder o foco, botões de filtro, relatório */
    await page.evaluate(() => { const e = document.querySelector('#dslQ'); e.scrollIntoView({ block: 'center' }); e.focus(); });
    if (await page.locator('#dslQ').isVisible()) { await page.locator('#dslQ').click(); await page.keyboard.type('perda', { delay: 30 }); } else await poe('#dslQ', 'perda');
    await page.waitForTimeout(600);
    ok(/^-12 L 1 movimentação/.test(await tot()) && (await page.evaluate(() => document.querySelector('#dslQ').value)) === 'perda', `pesquisa no histórico ("perda"): ${await tot()}`);
    await page.evaluate(() => { window.__exp.length = 0; scrollTo(0, 0); document.querySelector('#dcExp').click(); }); await page.waitForTimeout(400); await page.locator('.dc-pop [role="menuitem"]').filter({ hasText: 'Visualizar' }).first().click(); await page.waitForTimeout(900);
    ex = await page.evaluate(() => window.__exp[0] || null);
    ok(!!ex && ex.n === 1 && /Período: /.test(ex.filtros) && /Pesquisa: perda/.test(ex.filtros), `o relatório do estoque central leva o filtro (${ex && ex.n} linha · ${ex && ex.filtros})`);
    await fecharJanelas();
    await poe('#dslQ', ''); await poe('#dslDe', '2001-01-01'); await poe('#dslAte', '2001-01-31'); await page.waitForTimeout(400);
    ok(/Não há movimentações neste período/.test(await txt('#dslTab')) && /^0 L 0 movimentações/.test(await tot()), 'período sem movimentação: zero e o aviso "Não há movimentações neste período"');
    /* vindo da Chegada de diesel do barro (V345: a tela fica só no Setor do Barro) */
    await page.evaluate(() => { marcarSetor('barro'); SV = 'barro'; }); await ir('barroReb'); await topo(); await page.locator('#conteudo .hero a.kpi').filter({ hasText: /Consumido pela Fábrica/ }).first().click(); await page.waitForTimeout(1300);
    ok(/^#\/(barroDiesel|dieselCentral)$/.test(await hash()) && (await txt('#dslChips .btn.pri')).startsWith('Consumo da Fábrica') && (await tot()).includes('saídas ' + lt(E.fabS10Mes)), `Chegada de diesel do barro › cartão leva ao histórico já filtrado (${await tot()})`);

    /* as mesmas telas dentro do Setor do Barro: o cartão fica no Barro e leva o filtro */
    await page.evaluate(() => { marcarSetor('barro'); SV = 'barro'; }); await ir('barroReb'); await topo(); await page.locator('#conteudo .hero a.kpi').filter({ hasText: /Consumido pelo Barro/ }).first().click(); await page.waitForTimeout(1400);
    ok(/^#\/(barroDiesel|dieselCentral)$/.test(await hash()) && (await txt('#dslChips .btn.pri')).startsWith('Consumo do Barro') && (await tot()).includes('saídas ' + lt(40)), `Setor do Barro › Reabastecimento › cartão leva ao histórico filtrado (${await hash()} · ${await tot()})`);
    await page.evaluate(() => { marcarSetor('combustivel'); SV = 'combustivel'; });

    /* ===== 4. Estoque ===== */
    await ir('estoque'); const ks = page.locator('.ce-kpis .ce-k');
    await topo(); await ks.nth(2).click(); await page.waitForTimeout(700);
    ok(/Saldo por item/.test(await txt('.ce-aba.on')) && /Só os itens sem estoque ou abaixo do mínimo \(1\)/.test(await txt('.ce-sub')) && (await page.evaluate(() => document.querySelectorAll('.ce-grade .ce-card').length)) === 1 && (await ks.nth(2).innerText()).trim().startsWith('1'), 'Estoque › "Sem estoque ou abaixo do mínimo" mostra só o item do número (1)');
    await cabe('Estoque'); await page.screenshot({ path: `/tmp/v331-${nome}-estoque.png` });
    await page.locator('#ceTodos').click(); await page.waitForTimeout(500);
    ok((await page.evaluate(() => document.querySelectorAll('.ce-grade .ce-card').length)) === 2, '"Ver todos os itens" volta a lista inteira');
    await topo(); await ks.nth(0).click(); await page.waitForTimeout(600); ok(/Saldo por item/.test(await txt('.ce-aba.on')) && (await page.evaluate(() => document.querySelectorAll('.ce-grade .ce-card').length)) === 2, '"Valor em estoque" abre o saldo de cada item');
    await topo(); await ks.nth(3).click(); await page.waitForTimeout(600); ok(/Entradas de produtos/.test(await txt('.ce-aba.on')), '"Entradas pendentes" abre as entradas');

    await page.locator('[data-ceaba="mov"]').click(); await page.waitForTimeout(700); const nMv = +(await txt('.ce-corpo .ce-sub')).split(' ')[0];
    ok(/entraram .* L · saíram .* L/.test(await txt('.ce-corpo .ce-sub')) && nMv > 90 && (await page.locator('.ce-filtros .jbf-per').isVisible()), `Estoque › Movimentações com total e período com atalhos (${await txt('.ce-corpo .ce-sub')})`);
    await poe('#ceQ', 'vazamento'); await page.waitForTimeout(900); const eMv = await exporta('#meExp');
    ok(/^1 movimentação/.test(await txt('.ce-corpo .ce-sub')) && !!eMv && eMv.n === 1 && /Pesquisa: vazamento/.test(eMv.filtros), `Estoque › o relatório agora respeita a pesquisa (antes saíam as ${nMv}): ${eMv && eMv.n} linha · ${eMv && eMv.filtros}`);
    await poe('#ceQ', ''); await page.waitForTimeout(700); await page.locator('[data-ceaba="ent"]').click(); await page.waitForTimeout(700);
    const nEn = await page.evaluate(() => document.querySelectorAll('.ce-lista .ce-ent').length); await poe('#meEDe', M + '-01'); await page.waitForTimeout(500);
    ok(nEn === 1 && /Não há entradas neste período/.test(await txt('.ce-corpo')), 'Estoque › Entradas de produtos ganhou período (e avisa quando não há)');
    await poe('#meEDe', ''); await page.waitForTimeout(500); const eEn = await exporta('#meExpE'); ok(!!eEn && eEn.n === 1 && /Período: /.test(eEn.filtros), `Estoque › Entradas de produtos ganhou relatório (${eEn && eEn.n} linha)`);

    /* ===== 5. Contas a pagar ===== */
    await ir('pagar'); const kp = (re) => page.locator('#conteudo .hero a.kpi').filter({ hasText: re }).first(); const rod = () => txt('#conteudo table tfoot');
    for (const [re, sel, fx, rot] of [[/Total comprado/, 'validas', '', 'Total comprado'], [/Total pago/, 'validas', '', 'Total pago'], [/A pagar \(a vencer\)/, 'abertas', 'avencer', 'A pagar (a vencer)'], [/^\s*Vencido/, 'Vencido', '', 'Vencido']]) {
      await topo(); const c = kp(re); const v = await valor(c); await c.click(); await page.waitForTimeout(800);
      const s2 = await page.evaluate(() => [document.querySelector('#frSt').value, document.querySelector('#frFx').value]); const r = await rod();
      ok(s2[0] === sel && s2[1] === fx && r.includes(v), `Contas a pagar › "${rot}" (${v}) filtra a lista e o total confere: ${r}`);
    }
    await cabe('Contas a pagar'); await page.screenshot({ path: `/tmp/v331-${nome}-pagar.png` });
    ex = await exporta('#frExp'); ok(!!ex && /Período: /.test(ex.filtros) && /Situação: Vencido/.test(ex.filtros), `o relatório de Contas a pagar diz os filtros (${ex && ex.filtros})`);

    /* ===== 6. Barro: compras e consumo ===== */
    await page.evaluate(() => { marcarSetor('barro'); SV = 'barro'; }); await ir('barroCompra');
    for (const [re, chip, n] of [[/Orçamentos em aberto/, 'Orçamentos', 1], [/Comprado, a receber/, 'A receber', 2], [/Comprado em /, 'Compradas em', 1]]) {
      await topo(); await page.locator('#conteudo .hero a.kpi').filter({ hasText: re }).first().click(); await page.waitForTimeout(800);
      ok((await txt('#cbLista .btn.pri')).startsWith(chip) && (await txt('#cbLista h3 .n')) === String(n), `Compra do barro › cartão abre a lista em "${chip}" com ${n} linha(s)`);
    }
    await page.locator('#cbLista [data-cbf="todas"]').click(); await page.waitForTimeout(600); await poe('#cphQ', 'posto barro'); await page.waitForTimeout(400); let tb = await txt('#cpTot');
    ok(tb.includes('R$ 5.430,00') && tb.includes('3 registros') && tb.includes('900 L'), `Compra do barro › pesquisa e total da lista: ${tb}`);
    await poe('#cphDe', M + '-01'); await poe('#cphAte', fimM); await page.waitForTimeout(400); tb = await txt('#cpTot');
    ok(tb.includes('R$ 4.830,00') && tb.includes('2 registros') && tb.includes(br(M + '-01')), `Compra do barro › pesquisa e período juntos: ${tb}`);
    ex = await exporta('#cpExp'); ok(!!ex && ex.n === 2 && /Período: /.test(ex.filtros) && /Pesquisa: posto barro/.test(ex.filtros), `Compra do barro agora tem relatório, com o filtro (${ex && ex.n} linhas · ${ex && ex.filtros})`);
    await cabe('Compra do barro'); await page.screenshot({ path: `/tmp/v331-${nome}-compraBarro.png` });
    await poe('#cphQ', ''); await poe('#cphDe', ''); await poe('#cphAte', '');
    await ir('barroReb'); tb = await txt('#rbTot'); ok(tb.startsWith('+135 L') && tb.includes('3 movimentações') && tb.includes('entradas 200 L') && tb.includes('saídas 65 L'), `Chegada de diesel do barro › total do histórico: ${tb}`);
    ok(!/Saldo central após: [\d.]+ L.*Litros|Total de \d+ linhas.*Saldo central após/.test(await txt('#rbTab tfoot')), 'o total da lista não soma mais o "Saldo central após" (somar saldos não tem sentido)');
    await poe('#rbhDe', M + '-01'); await poe('#rbhAte', fimM); await page.waitForTimeout(400); tb = await txt('#rbTot');
    ok(tb.startsWith('-40 L') && tb.includes('1 movimentação'), `Chegada de diesel do barro › período: ${tb}`);
    ex = await exporta('#rbExp'); ok(!!ex && ex.n === 1 && /Período: /.test(ex.filtros), `o relatório do Reabastecimento segue o filtro (${ex && ex.n} linha · ${ex && ex.filtros})`);
    await poe('#rbhDe', '2001-01-01'); await poe('#rbhAte', '2001-01-31'); await page.waitForTimeout(400); ok(/Não há movimentações neste período/.test(await txt('#rbTab')), 'Chegada de diesel do barro › período vazio avisa que não há movimentações');
    await poe('#rbhDe', ''); await poe('#rbhAte', ''); await page.waitForTimeout(300);
    await ir('barroAbast'); ok((await page.evaluate(() => [document.querySelector('#abhDe').value, document.querySelector('#abhAte').value].join())) === [M + '-01', fimM].join() && (await txt('#abTot')).includes('1 abastecimento'), 'Consumo do barro › a consulta começa no mês escolhido no alto');
    await poe('#abhDe', A + '-01-01'); await poe('#abhAte', A + '-12-31'); await page.waitForTimeout(400); tb = await txt('#abTot');
    ok(tb.includes('2 abastecimentos') && tb.includes('65 L') && tb.includes('R$ 403,00') && /Abastecimentos do barro · /.test(await txt('#abTit')), `Consumo do barro › o ano inteiro: ${tb}`);
    ex = await exporta('#abExp'); ok(!!ex && ex.n === 2 && ex.filtros.includes('01/01/' + A), `o relatório do Consumo do barro segue o período (${ex && ex.n} linhas)`);
    await topo(); const y0 = await page.evaluate(() => scrollY); await page.locator('#conteudo .hero a.kpi[data-abmes]').click(); await page.waitForTimeout(700);
    ok((await txt('#abTot')).includes('1 abastecimento') && (await page.evaluate(() => scrollY)) > y0 && (await txt('#abLista')).includes(lt(40)), 'Consumo do barro › o cartão do mês desce até a lista do mês, com o mesmo total (40 L)');

    /* ===== 7. Despesas de entrega ===== */
    await ir('despEnt'); let kd = page.locator('#conteudo a.kpi[data-dep=""]'); const vd = await valor(kd); await kd.click(); await page.waitForTimeout(1200);
    ok((await hash()) === '#/deLanc' && vd === rs(E.despMes) && (await txt('.de-tot')).includes(rs(E.despMes)), `Despesas de entrega › cartão do mês (${vd}) abre os lançamentos do mês com o mesmo total`);
    await ir('despEnt'); await page.locator('#conteudo li a[data-dep="combustivel"]').click(); await page.waitForTimeout(1200);
    ok((await hash()) === '#/deLanc' && (await txt('.de-tot')).includes(rs(E.despCombMes)), `linha "Por tipo" abre só o tipo no mês (${rs(E.despCombMes)})`);
    await cabe('Despesas de entrega');
    ok(await page.evaluate(() => { const t = document.querySelector('#conteudo table.lc'); const w = t.closest('.tabwrap'); const v = t.querySelector('tbody td[data-l="Valor"]').getBoundingClientRect(); return w.scrollWidth <= w.clientWidth + 1 && v.width > 0 && v.right <= innerWidth + 1; }), 'Lançamentos: o valor aparece na tela, sem rolar a lista para o lado');
    await page.screenshot({ path: `/tmp/v331-${nome}-deLanc.png` });
    if (await page.locator('.de-fbt').isVisible()) { await page.locator('.de-fbt').click(); await page.waitForTimeout(250); }   // V353: no celular, os filtros abrem no botão
    await page.locator('.de-filtros .jbf-per').click(); await page.waitForTimeout(400); const ats = await page.evaluate(() => [...document.querySelectorAll('.jbf-pre [data-at]')].map((b) => b.textContent).join(' | '));
    ok(/Hoje/.test(ats) && /7 dias/.test(ats) && /Este mês/.test(ats) && /(Mês passado|Mês anterior)/.test(ats) && /ano/i.test(ats), `Lançamentos: atalhos de período (${ats})`);
    await page.locator('.jbf-pre [data-at]').filter({ hasText: 'Hoje' }).first().click(); await page.waitForTimeout(900);
    ok((await txt('.de-tot')).includes(rs(400)) && (await page.evaluate(() => document.querySelector('[data-def] [data-f="de"]').value + document.querySelector('[data-def] [data-f="ate"]').value)) === H + H, `Lançamentos: o atalho "Hoje" filtra junto com o tipo (${(await txt('.de-tot')).slice(0, 60)})`);
    ex = await exporta('.de-exp'); ok(!!ex && ex.n === 1 && /Período: /.test(ex.filtros) && /Tipo: Combust/.test(ex.filtros), `o relatório dos lançamentos leva e diz os filtros (${ex && ex.n} linha · ${ex && ex.filtros})`);
    await page.evaluate(() => document.querySelector('.de-filtros .jbf-lim').click()); await page.waitForTimeout(900);
    ok((await page.evaluate(() => [...document.querySelectorAll('[data-def] [data-f]')].every((e) => e.value === ''))) && (await txt('.de-tot')).includes(rs(som([...Object.values(desp).filter((x) => x.tipo === 'desp' && x.st !== 'rejeitado').map((x) => x.valor), E.bombaEnt(() => true)], (x) => x))), '"Limpar" tira todos os filtros e volta o total geral');
    await ir('despEnt'); ok(!/palete/i.test(await txt('#conteudo')) && (await page.evaluate(() => document.querySelectorAll('.de-hero .kpi').length)) === 7, 'Despesas de entrega › painel sem os paletes (V353: ficam só no Setor de Paletes)');
    await ir('deViag'); await poe('[data-vf="vst"]', 'andamento'); await page.waitForTimeout(500); ok((await page.evaluate(() => document.querySelectorAll('#conteudo tr[data-vg]').length)) === 1 && !/palete/i.test(await txt('#conteudo')), 'Viagens › o filtro de situação funciona e a tela não fala de paletes');
    await poe('[data-vf="vst"]', ''); await page.waitForTimeout(500); ok((await txt('.de-tot')).includes(rs(som(['d1', 'd2', 'd5'], (k2) => desp[k2].valor))) && /3 viagens/.test(await txt('.de-tot')), `Viagens › total do gasto, sem a cancelada (${(await txt('.de-tot')).slice(0, 80)})`);
    await page.locator('[data-vf="vq"]').scrollIntoViewIfNeeded(); await page.locator('[data-vf="vq"]').click(); await page.keyboard.type('cidade 2', { delay: 120 }); await page.waitForTimeout(900);
    ok((await page.evaluate(() => document.querySelector('[data-vf="vq"]').value)) === 'cidade 2' && (await page.evaluate(() => document.activeElement && document.activeElement.dataset.vf)) === 'vq' && (await page.evaluate(() => document.querySelectorAll('#conteudo tr[data-vg]').length)) === 1, 'Viagens › a pesquisa filtra e o cursor não se perde enquanto digita');
    ex = await exporta('.de-vexp'); ok(!!ex && ex.n === 1 && /Pesquisa: cidade 2/.test(ex.filtros), `Viagens agora tem relatório, com o filtro (${ex && ex.n} linha · ${ex && ex.filtros})`);
    await cabe('Viagens'); await page.screenshot({ path: `/tmp/v331-${nome}-viagens.png` }); await poe('[data-vf="vq"]', ''); await page.waitForTimeout(500);

    /* ===== 7b. Abastecimento de lenha (tela da V329/V330): já tinha cartões, filtros e exportar; o quadro do início abre o mês dele e o relatório diz os filtros ===== */
    await ir('setor-combustivel'); const qd = await txt('.al-ini');
    await page.locator('.al-ini h3 a[data-jbir="abLenha"]').click(); await page.waitForTimeout(1200);
    const kal = () => page.evaluate(() => [...document.querySelectorAll('[data-res] .al-k b')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
    let ka2 = await kal();
    ok((await hash()) === '#/abLenha' && qd.includes(rs(E.alMes.v)) && ka2[0] === rs(E.alMes.v) && ka2[2] === String(E.alMes.n), `Início › quadro "Abastecimento de lenha" › "Ver todos" abre o mês do quadro, com o mesmo total (${ka2[0]}, ${ka2[2]} abastecimentos)`);
    await poe('.al-f [data-f="mot"]', await page.evaluate(() => [...document.querySelectorAll('.al-f [data-f="mot"] option')].find((o) => o.textContent === 'Transportador Um').value)); await page.waitForTimeout(500);
    ka2 = await kal(); ok(ka2[0] === rs(280) && ka2[2] === '1', `Abastecimento de lenha › filtro por motorista junto com o período (${ka2[0]})`);
    await page.evaluate(() => { window.__exp.length = 0; scrollTo(0, 0); document.querySelector('[data-al="exp"]').click(); }); await page.waitForTimeout(400); await page.locator('.dc-pop [role="menuitem"]').filter({ hasText: 'Visualizar' }).first().click(); await page.waitForTimeout(900);
    ex = await page.evaluate(() => window.__exp[0] || null);
    ok(!!ex && ex.n === 1 && /Período: /.test(ex.filtros) && /Motorista: Transportador Um/.test(ex.filtros), `o relatório do Abastecimento de lenha leva e diz os filtros (${ex && ex.n} linha · ${ex && ex.filtros})`);
    await fecharJanelas(); await cabe('Abastecimento de lenha');

    /* ===== 7c. Pneus: os cartões do painel, do estoque e dos custos abrem os pneus (ou serviços) que formam o número ===== */
    const pn = async (tela, re, st, cond, n, conf) => { await ir(tela); const c = page.locator('.pn-hero a.kpi').filter({ hasText: re }).first(); const v = await valor(c); await c.click(); await page.waitForTimeout(900);
      const o = await page.evaluate(() => ({ h: location.hash, st: (document.querySelector('[data-pnf] .on') || {}).dataset, cond: (document.querySelector('[data-pns="cond"]') || {}).value, n: document.querySelectorAll('.pn-card').length, rod: (document.querySelector('[data-pnrod]') || { innerText: '' }).innerText.replace(/\s+/g, ' ') }));
      ok(o.h === '#/pnPneu' && (o.st || {}).k === st && o.cond === cond && o.n === n && (conf ? o.rod.includes(v) : v === String(n)), `Pneus › ${tela} › ${re.source.replace(/[\\^$]|s\*/g, '')} (${v}) abre ${n} pneu(s): ${o.rod}`); };
    await pn('pneus', /Pneus na frota/, '_frota', '', 5); await pn('pneus', /Manutenção e reforma/, '_mr', '', 2);
    await pn('pnEstoque', /Disponíveis/, 'Em estoque', '', 2); await pn('pnEstoque', /Novos/, 'Em estoque', 'Novo', 1); await pn('pnEstoque', /Usados/, 'Em estoque', 'Usado', 1); await pn('pnEstoque', /Valor em estoque/, 'Em estoque', '', 2, 1);
    await pn('pnFin', /Valor investido/, '', '', 6, 1); await pn('pnFin', /Instalado/, 'Instalado', '', 1, 1); await pn('pnFin', /Custo total da frota/, '', '', 6, 1);
    ex = await exporta('.pn-exp'); ok(!!ex && ex.n === 6, 'Pneus › o relatório do inventário segue o filtro');
    for (const [re, g, v, n] of [[/Conserto e manutenção/, 'Conserto e manutenção', 200, 2], [/Recapagem e reforma/, 'Recapagem e reforma', 450, 1]]) { await ir('pnFin'); const c = page.locator('.pn-hero a.kpi').filter({ hasText: re }).first(); const vv = await valor(c); await c.click(); await page.waitForTimeout(1000);
      const o = await page.evaluate(() => ({ h: location.hash, f: ui('pnServ').f, n: linhasFiltradas('pnServ').length, v: linhasFiltradas('pnServ').reduce((a, r) => a + r.valor, 0) })); ok(o.h === '#/pnServ' && o.f._grupo === g && o.n === n && o.v === v && vv === rs(v), `Pneus › Custos › "${g}" (${vv}) abre os ${n} serviço(s)`); }
    await page.evaluate(() => { ui('pnServ').f = {}; });

    /* ===== 7d. Conferência das bombas: pesquisa só na lista, a conta do totalizador não muda ===== */
    await ir('bombasConf'); const rz = await txt('.v56-conf .resumo'); const l0 = await page.evaluate(() => document.querySelectorAll('.v56-conf tbody tr').length);
    await poe('#cbBus', 'operador um'); await page.waitForTimeout(900); const l1 = await page.evaluate(() => document.querySelectorAll('.v56-conf tbody tr').length);
    ok(l0 > l1 && l1 > 0 && (await txt('.v56-conf .resumo')) === rz && /Pesquisa “operador um”/.test(await txt('.v56-conf')), `Conferência das bombas › pesquisa na lista (${l0} → ${l1}) sem mexer na conta do totalizador`);
    await poe('#cbBus', ''); await page.waitForTimeout(700);

    /* ===== 8. o que já funcionava continua igual ===== */
    await ir('movCombustivel'); ok(/Movimenta/.test(await txt('#conteudo h1')), 'Movimentações abre como antes');
    await ir('frota'); ok((await page.locator('#conteudo a.kpi, #conteudo .kpi').count()) > 0, 'Veículos e máquinas abre como antes');
    await ir('combEntrega'); ok((await page.locator('.dc-kpi').count()) === 3, 'Despesa com combustível continua com os três cartões');
    ok(await page.evaluate(() => [...document.querySelectorAll('.dc-kpi .delta')].every((d) => getComputedStyle(d).backgroundColor === 'rgba(0, 0, 0, 0)')) , 'cartão em destaque sem a faixa escura atrás de "Ver lançamentos"');
    await page.screenshot({ path: `/tmp/v331-${nome}-despesa.png` });

    /* ===== 9. só consulta: nada foi gravado ===== */
    const depois = await retrato(page); const mudou = Object.keys({ ...antes, ...depois }).filter((x) => antes[x] !== depois[x]);
    ok(mudou.length === 0 && Object.keys(antes).length > 15, 'nenhum dado foi gravado, alterado ou apagado durante as consultas' + (mudou.length ? ': ' + mudou.join(', ') : ''));
    ok(page.erros.length === 0, 'sem erro de programa' + (page.erros.length ? ': ' + page.erros.join(' | ') : ''));
    await page.context().close();
  }
} catch (e) { falhas++; console.error('\nERRO NO TESTE:', e && e.stack || e); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo: o Setor de Combustível inteiro consulta, filtra e gera relatório do mesmo jeito, no celular e no computador.');
process.exit(falhas ? 1 : 0);
