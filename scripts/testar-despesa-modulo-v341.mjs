#!/usr/bin/env node
// Teste de ponta a ponta da V341 (Setor de Combustível): a despesa com combustível é lançada, salva e fechada dentro do setor, tem o módulo
// dela com os lançamentos por dia, todo lançamento do setor tem um botão em Módulos, os indicadores não listam produto por produto e
// "Lançamentos do setor" aparece como extrato. Programa REAL (saida/claude.html), banco central simulado e dados fictícios, em memória.
// Pedido do Jefferson (26/12/2026). Roda no computador (1300) e no celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-despesa-modulo-v341.mjs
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
  despMes: som(Object.values(desp).filter((x) => x.tipo === 'desp' && noMes(x) && x.st !== 'rejeitado'), (x) => x.valor),
  alMes: { v: som(Object.values(al).filter((x) => noMes(x) && !x.cancelado), (x) => x.valor), n: Object.values(al).filter((x) => noMes(x) && !x.cancelado).length },
  despCombMes: som(Object.values(desp).filter((x) => noMes(x) && x.st !== 'rejeitado' && x.tipoDesp === 'combustivel'), (x) => x.valor),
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
try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const p = await abrir(cel);
    const ir = async (r) => { await p.evaluate((r) => JBNAV.ir('#/' + r), r); await p.waitForTimeout(1400); };
    const onde = () => p.evaluate(() => ({ h: location.hash, t: ((document.querySelector('#conteudo h1') || {}).textContent || '').trim(), s: ((document.querySelector('#c2snome .c3-nl') || {}).textContent || '').trim() }));
    const cabe = async (rot) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${rot}: cabe na largura da tela`);
    const lancar = async () => { await p.evaluate(() => document.querySelector('.jb-ent-novo').click()); await p.waitForSelector('#c_motoristaNome'); await p.waitForTimeout(500); };

    /* 1. todo lançamento tem o seu módulo */
    await ir('setor-combustivel');
    const mod = await p.evaluate(() => [...document.querySelectorAll('#c2mega [data-f]:not([data-c2rel])')].map((a) => a.getAttribute('href')));
    for (const r of ['consumos', 'combEntrega', 'abLenha', 'combLenha', 'compras', 'despEnt']) ok(mod.filter((h) => h === '#/' + r).length === 1, `Módulos tem #/${r}, uma vez`);
    ok(!mod.some((h) => /#\/(rebBarro|compraBarro|abastBarro)$/.test(h)), 'Módulos sem as três telas do barro (V345: ficam em Abastecimentos, Compras e no Setor do Barro)');

    /* 2. indicadores sem a lista de produtos */
    const ind = await p.evaluate(() => [...document.querySelectorAll('#conteudo .hero .kpi')].map((k) => k.innerText.replace(/\s+/g, ' ')));
    const cus = ind.find((x) => /Custo abastecido em/.test(x)) || '', dre = ind.find((x) => /Custo na DRE/.test(x)) || '';
    ok(/ abastecimentos?$/.test(cus) && !/S10|S500/.test(cus), `custo do mês só com o número de abastecimentos: ${cus}`);
    ok(/total R\$/.test(dre) && !/\(|fornecedor/.test(dre), `custo na DRE sem a explicação: ${dre}`);

    /* 3. lançamentos do setor como extrato, por dia, com os mesmos botões */
    const x = await p.evaluate(() => ({ n: document.querySelectorAll('.vc-lanc .xl-l').length, d: [...document.querySelectorAll('.vc-lanc .xl-d')].map((e) => e.textContent), b: document.querySelectorAll('.vc-lanc .xl-l:first-of-type [data-vca]').length, tab: document.querySelectorAll('.vc-lanc table').length }));
    ok(x.n === 8 && x.tab === 0, `8 lançamentos no quadro: ${x.n}`); ok(/^Hoje/.test(x.d[0] || ''), `separados por dia: ${x.d.join(' | ')}`); ok(x.b >= 3, `comprovante, imprimir e compartilhar na linha: ${x.b}`);
    await cabe('início');
    await p.evaluate(() => { const e = document.querySelector('.vc-lanc .xl-l'); e.querySelector('.jlp-c').click(); e.querySelector('[data-vca=ver]').click(); }); await p.waitForTimeout(1200);
    ok(await p.evaluate(() => /COMPROVANTE/i.test(document.body.innerText)), '“Ver” na ficha do cartão abre o comprovante (V368)'); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    if (!/^#\/setor-combustivel/.test((await onde()).h)) await ir('setor-combustivel');

    /* 4. abrir, cancelar e salvar a despesa sem sair do Combustível */
    await lancar(); let o = await onde(); ok(/Combustível/.test(o.s) && !/Contas a pagar/.test(o.t), `ao abrir, a tela de trás é do Combustível: ${o.s} · ${o.t}`);
    await p.evaluate(() => [...document.querySelectorAll('#camada [data-fechar]')].pop().click()); await p.waitForTimeout(1200); o = await onde(); ok(o.h === '#/setor-combustivel', `Cancelar volta para onde estava: ${o.h}`);
    await lancar(); await p.fill('#c_motoristaNome', 'Motorista Novo'); await p.fill('#c_valor', '150,00'); await p.waitForTimeout(400); await p.locator('#camada [data-acao="salvar"]').click(); await p.waitForTimeout(700); await p.locator('.modal button', { hasText: 'Salvar assim mesmo' }).click({ timeout: 3000 }).catch(() => {});
    await p.waitForFunction(() => (DATA.fTitulos || []).some((t) => t.motorista === 'Motorista Novo'), null, { timeout: 15000 }); await p.waitForTimeout(1800);
    o = await onde(); ok(o.h === '#/combEntrega' && /Combustível/.test(o.s), `Salvar leva para a Despesa com combustível: ${o.h} · ${o.s}`);
    const t = await p.evaluate(() => (DATA.fTitulos || []).filter((t) => t.motorista === 'Motorista Novo'));
    ok(t.length === 1 && t[0].valor === 150 && t[0].categoria === 'Combustível para entrega', 'gravou uma vez só no Financeiro (V349: junto com a despesa de entrega, que é a mesma)');

    /* 5. lançamentos do dia */
    const dia = () => p.evaluate(() => ({ t: document.querySelector('.dc-dia').innerText.replace(/\s+/g, ' '), n: document.querySelectorAll('.dc-dia .xl-l').length, v: document.querySelector('.dc-dia .dc-tot b').textContent.replace(/\s+/g, ' ') }));
    let d = await dia(); ok(/Hoje, /.test(d.t) && /Motorista Novo/.test(d.t), 'o lançamento aparece no dia de hoje'); ok(d.n === 3 && d.v === rs(830), `total do dia confere (280 + 150 + 400 da despesa de entrega, V349): ${d.n} · ${d.v}`);
    await p.evaluate(() => document.querySelectorAll('[data-dcdia]')[1].click()); await p.waitForTimeout(300); d = await dia(); ok(d.n === 3 && d.v === rs(1079), `outro dia (469 + 360 + 250 da despesa de entrega, V349): ${d.n} · ${d.v}`);
    await cabe('Despesa com combustível');
    await p.evaluate(() => { const i = document.querySelector('.dc-dia-i'); i.value = '2020-01-01'; i.dispatchEvent(new Event('change')); }); await p.waitForTimeout(300); d = await dia(); ok(d.n === 0 && /Nenhuma despesa/.test(d.t), 'dia sem lançamento avisa');
    await p.evaluate(() => document.querySelectorAll('[data-dcdia]')[0].click()); await p.waitForTimeout(300);
    await p.evaluate(() => [...document.querySelectorAll('.dc-dia .xl-l')].find((e) => /Motorista Novo/.test(e.textContent)).querySelector('[data-jlp-a=ver]').click()); await p.waitForTimeout(1400);
    o = await onde(); ok(/^#\/deLanc\//.test(o.h) && /Combustível/.test(o.s), `abrir o lançamento continua no Combustível: ${o.h.slice(0, 12)} · ${o.s}`);
    await p.locator('#svCorpo a.btn.min', { hasText: 'Despesa com combustível' }).click(); await p.waitForTimeout(1300); o = await onde(); ok(o.h === '#/combEntrega', `fechar volta para a Despesa: ${o.h}`);

    /* 6. pelo Financeiro nada muda */
    await ir('fTitulos/novo'); o = await onde(); ok(/Financeiro/.test(o.s), `compromisso comum continua no Financeiro: ${o.s}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(1200); o = await onde(); ok(o.h === '#/fTitulos', `e fecha no Financeiro: ${o.h}`);
    ok(p.erros.length === 0, `sem erro na página ${p.erros.slice(0, 2).join(' | ')}`);
    await p.context().close();
  }
} catch (e) { console.error('ERRO NO TESTE', e); falhas++; } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
