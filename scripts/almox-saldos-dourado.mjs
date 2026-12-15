#!/usr/bin/env node
// Verificador "mestre dourado" do Almoxarifado (Agente 10 - Segurança e testes).
//
// O que faz: abre o programa JÁ CONSTRUÍDO (saida/claude.html) num navegador (Playwright), alimenta o banco SIMULADO com os
// registros de uma pasta de dados (os dados reais ficam FORA do repositório, em /home/claude/almox-dados-reais/) e imprime
// um resumo ESTÁVEL do estoque calculado pelo próprio programa (calcAlm): saldo, custo médio e valor de TODOS os itens,
// mais os totais de cada tipo de movimento. Rodando antes e depois de uma mudança, as saídas têm que ser idênticas.
// Não grava nada em banco nenhum: o "banco" é um servidor falso em memória (scripts/lib/servidor-falso.mjs).
//
// Uso:
//   node scripts/construir.mjs                                   (gera saida/claude.html do código atual)
//   node scripts/almox-saldos-dourado.mjs <pasta-dados> [--saida arquivo.txt] [--programa caminho/claude.html]
//   node scripts/almox-saldos-dourado.mjs --comparar dourado-base.txt dourado-novo.txt     (mostra as diferenças; sai com 1 se houver)
//
// A pasta de dados tem:  alm-shards.json  (obrigatório: lista de pacotes {id, items:{...}} da coleção alm)
//                        outros-docs.json (opcional: lista de {colecao, id, dados} de clCtrl, produtos e estoqueMov, que
//                                          entram no saldo dos itens ligados ao Combustível e no pagamento de lenha)
// Também confere o saldo e o custo médio por um cálculo INDEPENDENTE feito aqui em Node (sem usar o código do programa):
// se os dois não baterem, o resumo avisa (e o dourado em si fica marcado como "NÃO CONFERIDO").
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const args = process.argv.slice(2);
const opcao = (nome) => { const k = args.indexOf(nome); if (k < 0) return null; const v = args[k + 1]; args.splice(k, v === undefined ? 1 : 2); return v === undefined ? true : v; };

/* ---------- modo comparar ---------- */
if (args.includes('--comparar')) {
  const [a, b] = args.slice(args.indexOf('--comparar') + 1);
  if (!a || !b) { console.error('Uso: --comparar <arquivo-antes> <arquivo-depois>'); process.exit(2); }
  const la = readFileSync(a, 'utf8').split('\n'), lb = readFileSync(b, 'utf8').split('\n');
  const dif = []; const n = Math.max(la.length, lb.length);
  for (let i = 0; i < n; i++) if (la[i] !== lb[i]) dif.push({ i: i + 1, antes: la[i], depois: lb[i] });
  if (!dif.length) { console.log('IDÊNTICOS: ' + la.length + ' linhas iguais nos dois arquivos.'); process.exit(0); }
  console.log('DIFERENTES: ' + dif.length + ' linha(s) mudaram. As primeiras:');
  dif.slice(0, 40).forEach((d) => { console.log('  linha ' + d.i + '\n    antes : ' + (d.antes ?? '(não existe)') + '\n    depois: ' + (d.depois ?? '(não existe)')); });
  process.exit(1);
}

const saidaArq = opcao('--saida');
const programa = resolve(opcao('--programa') || join(RAIZ, 'saida/claude.html'));
const pasta = args[0];
if (!pasta) { console.error('Uso: node scripts/almox-saldos-dourado.mjs <pasta-dados> [--saida arquivo.txt] [--programa caminho/claude.html]'); process.exit(2); }
if (!existsSync(programa)) { console.error('Programa não encontrado: ' + programa + '\nRode antes: node scripts/construir.mjs'); process.exit(2); }
const lerJson = (nome, obrigatorio) => {
  const p = join(pasta, nome);
  if (!existsSync(p)) { if (obrigatorio) { console.error('Faltou o arquivo ' + p); process.exit(2); } return null; }
  return JSON.parse(readFileSync(p, 'utf8'));
};

/* ---------- dados de entrada ---------- */
const shards = lerJson('alm-shards.json', true);
const outros = lerJson('outros-docs.json', false) || [];
const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }]];
shards.forEach((s) => docs.push(['alm', s.id, { ...(s.resto || {}), chave: s.id, items: s.items }]));
outros.forEach((d) => docs.push([d.colecao, d.id, d.dados]));
const regs = {};   // registros vivos (não nulos), com o id da chave, por tipo (jbt)
shards.forEach((s) => Object.entries(s.items || {}).forEach(([id, v]) => { if (v && typeof v === 'object') (regs[v.jbt] = regs[v.jbt] || []).push({ ...v, id }); }));
const R = (t) => regs[t] || [];

/* ---------- cálculo INDEPENDENTE (não usa o código do programa) ---------- */
const r2 = (v) => Math.round((+v || 0) * 100) / 100, r3 = (v) => Math.round((+v || 0) * 1000) / 1000;
function calculoIndependente() {
  const prodIds = new Set(outros.filter((d) => d.colecao === 'produtos').map((d) => d.id));
  const itens = new Map(R('item').map((i) => [i.id, i]));
  const ligado = (i) => !!(i && i.produtoSetorId && prodIds.has(i.produtoSetorId));
  const destino = (e, l) => {
    if (!l) return 'almox';
    if (l.destino === 'combustivel') return l.produtoSetorId && prodIds.has(l.produtoSetorId) ? 'combustivel' : (ligado(itens.get(l.itemId)) ? 'combustivel' : 'almox');
    if (l.destino) return 'almox';
    const i = itens.get(l.itemId); if (!ligado(i) || !i.ligadoEm) return 'almox';
    return String((e && (e.criadoEm || e.createdAt)) || '') >= String(i.ligadoEm) ? 'combustivel' : 'almox';
  };
  const semPreco = (l) => !l || l.preco === '' || l.preco == null || (typeof l.preco === 'number' && isNaN(l.preco));
  const it = {}; const g = (id) => it[id] || (it[id] = { eq: 0, sq: 0, dq: 0, aq: 0, epi: 0, perda: 0, tq: 0, tr: 0, ref: 0, saldo: 0, cm: 0 });
  const LT = []; const ev = (id, d, o, q, p) => { if (id && q) LT.push({ i: id, d: String(d || ''), o: String(o || ''), q, p: p == null ? null : p }); };
  R('entrada').forEach((e) => {
    const ls = (e.itens || []).filter((l) => l && l.itemId);
    const base = ls.reduce((a, l) => a + (+l.qtd || 0) * (+l.preco || 0), 0), fr = +e.frete || 0, qt = ls.reduce((a, l) => a + (+l.qtd || 0), 0);
    ls.forEach((l) => {
      const q = +l.qtd || 0, v = q * (+l.preco || 0), f = fr ? (base > 0 ? fr * v / base : (qt > 0 ? fr * q / qt : 0)) : 0;
      if (destino(e, l) !== 'almox') return;
      g(l.itemId).eq += q;
      ev(l.itemId, e.data, e.criadoEm, q, semPreco(l) ? null : (q > 0 ? (v + f) / q : 0));
    });
  });
  R('saida').forEach((s) => (s.itens || []).forEach((l) => { if (!l || !l.itemId) return; const q = (+l.qtd || 0) - (+l.qtdSetor || 0); g(l.itemId).sq += q; ev(l.itemId, s.data, s.criadoEm, -q); }));
  R('devolucao').forEach((d) => (d.itens || []).forEach((l) => { if (l && l.itemId) { g(l.itemId).dq += +l.qtd || 0; ev(l.itemId, d.data, d.criadoEm, +l.qtd || 0); } }));
  R('ajuste').forEach((a) => {
    if (!a.itemId) return;
    if (a.tipo !== 'saida' && a.destino && a.destino !== 'almox' && a.produtoSetorId && prodIds.has(a.produtoSetorId)) return;
    const q = +a.qtd || 0; g(a.itemId).aq += a.tipo === 'saida' ? -q : q; ev(a.itemId, a.data, a.criadoEm, a.tipo === 'saida' ? -q : q);
  });
  R('epi').forEach((x) => { if (x.itemId) { g(x.itemId).epi += +x.qtd || 0; ev(x.itemId, x.data, x.criadoEm, -(+x.qtd || 0)); } });
  R('emprestimo').forEach((x) => { if (!x.itemId) return; const q = +x.qtd || 0; if (x.devData && (x.devEstado === 'Danificada' || x.devEstado === 'Perdida')) { g(x.itemId).perda += q; ev(x.itemId, x.devData, x.alteradoEm || x.criadoEm, -q); } });
  R('transf').forEach((t) => { if (!t.itemId) return; const q = +t.qtd || 0; g(t.itemId).tq += q; ev(t.itemId, t.data, '', -q); });
  outros.filter((d) => d.colecao === 'estoqueMov').forEach((d) => Object.values((d.dados && d.dados.items) || {}).forEach((m) => {
    if (m && m.almItemId && m.tipo === 'Transferência entre setores') { const q = +m.qtdAlm || 0; g(m.almItemId).tr += Math.max(0, q); if (q < 0) g(m.almItemId).tq += -q; ev(m.almItemId, m.data, '', q); }
  }));
  R('item').forEach((i) => { if (+i.custoRef > 0) g(i.id).ref = +i.custoRef; });
  const cmv = {};
  LT.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o < b.o ? -1 : a.o > b.o ? 1 : 0)).forEach((x) => {
    const s = cmv[x.i] || (cmv[x.i] = { s: 0, c: (it[x.i] && it[x.i].ref) || 0 });
    if (x.p != null && x.q > 0) { const b = Math.max(0, s.s); s.c = s.c > 0 && b > 0 ? (b * s.c + x.q * x.p) / (b + x.q) : x.p; }
    s.s += x.q;
  });
  Object.entries(it).forEach(([id, o]) => { o.saldo = r3(o.eq - o.sq + o.dq + o.aq - o.epi - o.perda - o.tq + o.tr); o.cm = cmv[id] ? cmv[id].c : (o.ref || 0); });
  return it;
}

/* ---------- navegador ---------- */
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u !== '/' && u !== '/programa.html') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(programa));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await ctx.newPage();
const erros = []; page.on('pageerror', (e) => erros.push(String((e && e.stack) || e.message)));
await page.addInitScript(({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
}, { codigo: servidorFalso, docs });
let corpo = '', hash = '', conferido = false, divergencias = [], avisos = [], resumoTela = {};
try {
  await page.goto(base + '/');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 });
  const esperado = { item: R('item').length, ajuste: R('ajuste').length, entrada: R('entrada').length, saida: R('saida').length };
  await page.waitForFunction((e) => DATA.almItens.length === e.item && DATA.almAjustes.length === e.ajuste && DATA.almEntradas.length === e.entrada && DATA.almSaidas.length === e.saida, esperado, { timeout: 60000 });
  await page.waitForTimeout(1500);   // deixa terminar qualquer acerto automático que o programa faça ao abrir
  const lido = await page.evaluate(() => {
    const E = window.ALMOX_V52; const calc = E.calcAlm(); const A = window.ALM_V146 || {};
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
    const itens = DATA.almItens.map((i) => {
      const o = E.estI(i.id); let sv = false; try { sv = !!A.semValorI(i); } catch (e) {}
      return { id: i.id, cod: i.codigo || '', nome: String(i.nome || '').slice(0, 44), cat: i.categoria || '', ativo: i.ativo !== false && i.ativo !== 'false', esc: i.categoria === 'Cozinha' ? 'coz' : i.categoria === 'Limpeza' ? 'lim' : 'alm',
        saldo: num(o.saldo), cm: num(o.cm), valor: num(o.valor), eq: num(o.eq), sq: num(o.sq), dq: num(o.dq), aq: num(o.aq), epi: num(o.epi), perda: num(o.perda), pl: num(o.pl), tq: num(o.tq), tr: num(o.tr), emp: num(o.emp), disp: num(o.disp), sv, ultEnt: o.ultEnt || '', ultSai: o.ultSai || '' };
    });
    const ids = new Set(DATA.almItens.map((i) => i.id));
    const fantasmas = Object.keys(calc).filter((id) => !ids.has(id)).map((id) => ({ id, saldo: num(calc[id].saldo), cm: num(calc[id].cm), eq: num(calc[id].eq), sq: num(calc[id].sq), aq: num(calc[id].aq), dq: num(calc[id].dq), epi: num(calc[id].epi) }));
    const soma = (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0);
    const mov = {
      entradas: { registros: DATA.almEntradas.length, linhas: soma(DATA.almEntradas, (e) => (e.itens || []).length), qtd: soma(DATA.almEntradas, (e) => soma(e.itens || [], (l) => l.qtd)), semPreco: soma(DATA.almEntradas, (e) => (e.itens || []).filter((l) => l.preco === '' || l.preco == null).length), frete: soma(DATA.almEntradas, (e) => e.frete), total: soma(DATA.almEntradas, (e) => e.total) },
      saidas: { registros: DATA.almSaidas.length, linhas: soma(DATA.almSaidas, (s) => (s.itens || []).length), qtd: soma(DATA.almSaidas, (s) => soma(s.itens || [], (l) => l.qtd)), custoGravado: soma(DATA.almSaidas, (s) => soma(s.itens || [], (l) => l.custoTotal)), valorLido: soma(DATA.almSaidas, (s) => { try { return E.valorSaida(s); } catch (e) { return 0; } }) },
      devolucoes: { registros: DATA.almDevolucoes.length, qtd: soma(DATA.almDevolucoes, (d) => soma(d.itens || [], (l) => l.qtd)) },
      ajustesEntrada: { registros: DATA.almAjustes.filter((a) => a.tipo !== 'saida').length, qtd: soma(DATA.almAjustes.filter((a) => a.tipo !== 'saida'), (a) => a.qtd) },
      ajustesSaida: { registros: DATA.almAjustes.filter((a) => a.tipo === 'saida').length, qtd: soma(DATA.almAjustes.filter((a) => a.tipo === 'saida'), (a) => a.qtd) },
      epis: { registros: DATA.almEpis.length, qtd: soma(DATA.almEpis, (x) => x.qtd) },
      emprestimos: { registros: DATA.almEmprestimos.length, abertos: DATA.almEmprestimos.filter((x) => !x.devData).length, baixados: DATA.almEmprestimos.filter((x) => x.devData && (x.devEstado === 'Danificada' || x.devEstado === 'Perdida')).length },
      inventarios: { registros: DATA.almInventarios.length, fechados: DATA.almInventarios.filter((v) => v.status === 'fechado').length },
      cadastros: { grupos: DATA.almGrupos.length, fornecedores: DATA.almFornecedores.length, funcionarios: DATA.almFuncionarios.length, itens: DATA.almItens.length },
    };
    return { itens, fantasmas, mov, versao: (document.querySelector('meta[name=jb-versao]') || {}).content || '' };
  });
  /* conferência independente */
  const ind = calculoIndependente(); conferido = true;
  lido.itens.forEach((i) => {
    const o = ind[i.id] || { saldo: 0, cm: 0 };
    if (Math.abs(o.saldo - i.saldo) > 0.0005) divergencias.push(`${i.cod || i.id}: saldo do programa ${i.saldo} x cálculo independente ${o.saldo}`);
    if (Math.abs((o.cm || 0) - i.cm) > 0.00005) divergencias.push(`${i.cod || i.id}: custo médio do programa ${i.cm} x cálculo independente ${o.cm}`);
  });
  const f = (v, d) => Number(v).toFixed(d);
  const ord = lido.itens.slice().sort((a, b) => (a.cod < b.cod ? -1 : a.cod > b.cod ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const L = [];
  L.push('# JB ERP · Almoxarifado · resumo dourado de saldos (calcAlm do programa)');
  L.push('# colunas dos itens: código | id | situação | estoque | nome | saldo | custo médio | valor | entradas | saídas | devoluções | ajustes | EPI | perdas | lenha | transf.env | transf.rec | emprestado | sem valor | últ.entrada | últ.saída');
  L.push('registros no pacote alm: ' + Object.entries(regs).map(([t, l]) => t + '=' + l.length).sort().join(' '));
  L.push('');
  L.push('## itens (' + ord.length + ')');
  ord.forEach((i) => L.push([i.cod, i.id, i.ativo ? 'ativo' : 'inativo', i.esc, i.nome, f(i.saldo, 3), f(i.cm, 6), f(i.valor, 2), f(i.eq, 3), f(i.sq, 3), f(i.dq, 3), f(i.aq, 3), f(i.epi, 3), f(i.perda, 3), f(i.pl, 3), f(i.tq, 3), f(i.tr, 3), f(i.emp, 3), i.sv ? 'SEM-VALOR' : 'com-valor', i.ultEnt, i.ultSai].join(' | ')));
  L.push('');
  L.push('## itens que aparecem em movimentos mas não existem no cadastro (' + lido.fantasmas.length + ')');
  lido.fantasmas.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach((x) => L.push([x.id, 'saldo ' + f(x.saldo, 3), 'cm ' + f(x.cm, 6), 'ent ' + f(x.eq, 3), 'sai ' + f(x.sq, 3), 'aj ' + f(x.aq, 3), 'dev ' + f(x.dq, 3), 'epi ' + f(x.epi, 3)].join(' | ')));
  L.push('');
  L.push('## valor em estoque (saldo positivo × custo médio)');
  let totalGeral = 0, comSaldo = 0, negativos = 0;
  for (const e of ['alm', 'coz', 'lim']) {
    const xs = ord.filter((i) => i.esc === e); const v = xs.reduce((a, i) => a + i.valor, 0); totalGeral += v;
    const cs = xs.filter((i) => i.saldo > 0).length; comSaldo += cs; negativos += xs.filter((i) => i.saldo < 0).length;
    L.push(`${e}: itens=${xs.length} com saldo=${cs} zerados=${xs.filter((i) => i.saldo === 0).length} negativos=${xs.filter((i) => i.saldo < 0).length} sem valor=${xs.filter((i) => i.sv).length} valor=${f(v, 2)}`);
  }
  L.push(`total: itens=${ord.length} com saldo=${comSaldo} negativos=${negativos} valor=${f(totalGeral, 2)}`);
  L.push('');
  L.push('## totais por tipo de movimento');
  Object.entries(lido.mov).forEach(([k, o]) => L.push(k + ': ' + Object.entries(o).map(([c, v]) => c + '=' + (Number.isInteger(v) ? v : f(v, 4))).join(' ')));
  corpo = L.join('\n') + '\n';
  hash = createHash('sha256').update(corpo).digest('hex');
  if (divergencias.length) avisos.push(divergencias.length + ' divergência(s) entre o programa e o cálculo independente.');
  if (erros.length) avisos.push(erros.length + ' erro(s) de script na página: ' + erros[0].slice(0, 200));
  resumoTela = { itens: ord.length, totalGeral: f(totalGeral, 2), negativos, fantasmas: lido.fantasmas.length };
} finally { await browser.close(); http.close(); }

const final = corpo + '\n# sha256 do corpo acima: ' + hash + '\n# conferência independente do saldo e do custo médio: ' + (divergencias.length ? 'NÃO CONFERIDO (' + divergencias.length + ' divergências)' : 'conferido, 0 divergências') + '\n';
if (saidaArq) { writeFileSync(saidaArq, final); }
console.log(saidaArq ? 'Resumo gravado em ' + saidaArq : final);
console.log('itens: ' + resumoTela.itens + ' · valor total: R$ ' + resumoTela.totalGeral + ' · negativos: ' + resumoTela.negativos + ' · sem cadastro: ' + resumoTela.fantasmas);
console.log('sha256: ' + hash);
console.log('conferência independente (saldo e custo médio, item a item): ' + (divergencias.length ? 'DIVERGÊNCIAS' : 'ok, sem divergências'));
divergencias.slice(0, 15).forEach((d) => console.log('  ' + d));
avisos.forEach((a) => console.log('AVISO: ' + a));
process.exit(divergencias.length || erros.length ? 1 : 0);
