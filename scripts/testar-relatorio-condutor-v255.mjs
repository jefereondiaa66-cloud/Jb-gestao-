#!/usr/bin/env node
// Teste de ponta a ponta da V255 (relatório "Carradas por condutor" do Setor do Barro), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado. Dados só de teste, em memória.
// Pedido do Jeferson (14/12/2026): clicar no relatório e sair uma planilha parecida com a dos condutores:
// dono da caçamba, condutor, veículo, descrição, carradas, óleo diesel e os acumulados (carradas e valor).
//  · o relatório aparece na lista do barro, com o filtro "Condutor";
//  · uma linha por dia de cada condutor, com os acumulados que recomeçam em cada condutor;
//  · o diesel é o do veículo do condutor (Combustível e tanque do barro) mais o avulso do barro no nome dele;
//  · diesel de outra máquina, abastecimento cancelado e de outro condutor NÃO entram;
//  · dia só com diesel (sem carrada) também aparece; filtro de condutor e de período valem; não grava nada.
// Uso: node scripts/construir.mjs && node scripts/testar-relatorio-condutor-v255.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const docs = [
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: { cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 19, valorCarrada: 30 } } }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_pa', { id: 'l_pa', setor: 'combustivel', nome: 'Pá carregadeira', tipo: 'Pá carregadeira', controleUso: 'Horímetro (horas)', setorTrabalho: 'Barro', situacao: 'Ativo' }],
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
const resultados = [];
let falhas = 0;
const ok = (c, m) => { resultados.push([c ? 'ok' : 'FALHOU', m]); console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext();
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });

  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
    };
  });

  console.log('Relatório Carradas por condutor');
  /* cenário igual ao das planilhas: Jhonny (próprio, caçamba da Cerâmica), Cristiano e Manuel (terceiros, com dono da caçamba) */
  const a = await page.evaluate(async () => {
    SV = 'barro';
    const dia = (n) => new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - n * 864e5).toISOString().slice(0, 10);
    const D = [dia(5), dia(4), dia(3), dia(2), dia(1)];
    const mot = async (nome, tipo, formaPag) => gravarRegistro('barroMot', { ...MODS.barroMot.padrao(), id: novoId(), nome, tipo, formaPag }, null, true);
    const mJ = await mot('Jhonny', 'Próprio', 'Salário fixo'), mC = await mot('Cristiano', 'Terceirizado', 'Por carrada'), mM = await mot('Manuel Nunes Ferreira', 'Terceirizado', 'Por carrada');
    const cac = async (placa, prop, dono, motoristaId) => gravarRegistro('barroCac', { ...MODS.barroCac.padrao(), id: novoId(), placa, marca: 'VW', modelo: '24.250', propriedade: prop, proprietario: dono, motoristaId }, null, true);
    const cJ = await cac('JHO 0001', 'Própria', '', mJ.id), cC = await cac('CRI 0002', 'De terceiro', 'Jackson-Paraibano', mC.id), cM = await cac('MAN 0003', 'De terceiro', 'Neguin', mM.id);
    await T.esperar(() => [cJ, cC, cM].every((c) => DATA.locais.some((l) => l.id === c.id)), 15000);
    await gravar('barroJaz', { id: 'jaz_t1', nome: 'Barro fraco (porteira)', ativo: true, data: D[0], criadoEm: new Date().toISOString() }, null);
    const linha = (m, c, q) => ({ lid: novoId(), motoristaId: m.id, cacambaId: c.id, qtd: q, valor: 30, ton: 19, motTipo: m.tipo, forma: m.formaPag });
    /* D0: Jhonny 24, Cristiano 40 · D1: 19, 30, Manuel 21 · D2: só Cristiano 25 · D4: Jhonny 20, Manuel 33 */
    const ext = async (id, data, ls) => gravar('barroExt', { id, data, jazidaId: 'jaz_t1', carradas: ls, diarias: {}, maquinas: [], outros: [], criadoEm: new Date().toISOString() }, null);
    await ext('ext_d0', D[0], [linha(mJ, cJ, 24), linha(mC, cC, 40)]);
    await ext('ext_d1', D[1], [linha(mJ, cJ, 19), linha(mC, cC, 30), linha(mM, cM, 21)]);
    await ext('ext_d2', D[2], [linha(mC, cC, 25)]);
    await ext('ext_d4', D[4], [linha(mJ, cJ, 20), linha(mM, cM, 33)]);
    const agora = () => new Date().toISOString();
    const cons = (o) => gravar('consumos', { id: novoId(), setor: 'combustivel', produtoId: 'p_s500', hora: '08:00', criadoEm: agora(), ...o }, null);
    /* avulso do barro no nome do Cristiano (D1) e no do Manuel (D3, dia sem carrada) */
    await cons({ abastecidoEm: window.VEIC_BARRO, avulsoBarro: true, operador: 'CRISTIANO', quantidade: 70, data: D[1] });
    await cons({ abastecidoEm: window.VEIC_BARRO, avulsoBarro: true, operador: 'Manuel Nunes Ferreira', quantidade: 200, data: D[3] });
    /* NÃO entram: avulso cancelado, avulso de outro nome, e o diesel da pá carregadeira operada pelo Jhonny */
    await cons({ abastecidoEm: window.VEIC_BARRO, avulsoBarro: true, operador: 'CRISTIANO', quantidade: 999, data: D[0], cancelado: true });
    await cons({ abastecidoEm: window.VEIC_BARRO, avulsoBarro: true, operador: 'Outro Motorista', quantidade: 888, data: D[1] });
    await cons({ abastecidoEm: 'Máquina da fábrica', localId: 'l_pa', operador: 'JHONNY', quantidade: 211, data: D[1] });
    /* diesel do veículo do Jhonny: um lançamento do Combustível (D1, 10 L) e uma saída do tanque do barro (D4, 224 L) */
    await cons({ abastecidoEm: window.VEIC_BARRO, localId: cJ.id, quantidade: 10, data: D[1] });
    await gravar('barroDsl', { id: 'dsl_t1', tipo: 'saida', origem: 'abastecimento', litros: 224, custo: 1344, precoL: 6, localId: cJ.id, data: D[4], hora: '10:00', criadoEm: agora() }, null);
    await T.dorme(500);
    return { D, mJ: mJ.id, mC: mC.id, mM: mM.id, cJ: cJ.id, cC: cC.id, cM: cM.id, antes: { ext: DATA.barroExt.length, cons: DATA.consumos.length } };
  });
  ok(Object.values(a).every(Boolean), 'cenário de teste criado (3 condutores, 3 caçambas, 4 dias de carrada e os abastecimentos)');

  /* 1. o relatório todos os condutores */
  const r = await page.evaluate((ids) => {
    const UR = BARRO_V57.UR; UR.id = 'condutor'; UR.de = ''; UR.ate = ''; UR.jaz = ''; UR.cond = '';
    const R = BARRO_V57.dadosRel();
    return { cols: R.cols.map((c) => c.l), rows: R.rows, tot: R.tot };
  }, a);
  ok(JSON.stringify(r.cols) === JSON.stringify(['Data', 'Dono da caçamba', 'Condutor', 'Veículo', 'Descrição', 'Carradas', 'Óleo diesel (L)', 'Total/carradas', 'Valor/carradas']), 'as colunas são as da planilha (data, dono, condutor, veículo, descrição, carradas, diesel e os dois acumulados)');
  const de = (nome) => r.rows.filter((x) => x.cond === nome && x.data !== 'Total');
  const sub = (nome) => r.rows.find((x) => x.cond === nome && x.data === 'Total');
  const cr = de('Cristiano'), jh = de('Jhonny'), ma = de('Manuel Nunes Ferreira');
  ok(cr.length === 3 && jh.length === 3 && ma.length === 3, `uma linha por dia de cada condutor (Cristiano ${cr.length}, Jhonny ${jh.length}, Manuel ${ma.length})`);
  ok(r.rows.map((x) => x.cond).join('|').indexOf('Cristiano') < r.rows.map((x) => x.cond).join('|').indexOf('Jhonny'), 'os condutores saem em ordem alfabética, um depois do outro');
  ok(cr.map((x) => x.car).join() === '40,30,25' && cr.map((x) => x.acar).join() === '40,70,95', `Cristiano: carradas 40, 30, 25 e acumulado 40, 70, 95 (${cr.map((x) => x.acar).join(', ')})`);
  ok(cr.map((x) => x.aval).join() === '1200,2100,2850', 'Cristiano: valor acumulado R$ 1.200, 2.100 e 2.850 (30 por carrada)');
  ok(cr[0].dsl === '' && cr[1].dsl === 70 && cr[2].dsl === '', `Cristiano: o diesel avulso de 70 L aparece só no dia dele (${cr.map((x) => x.dsl || '-').join(', ')}); o cancelado de 999 L e o do outro nome não entram`);
  ok(jh.map((x) => x.car).join() === '24,19,20' && jh.map((x) => x.acar).join() === '24,43,63', 'Jhonny: os acumulados recomeçam nele (24, 43, 63)');
  ok(jh[1].dsl === 10 && jh[2].dsl === 224, `Jhonny: diesel do veículo dele = 10 L do Combustível e 224 L do tanque do barro (${jh.map((x) => x.dsl || '-').join(', ')}); os 211 L da pá carregadeira não entram`);
  ok(ma.map((x) => x.car).join() === '21,0,33' && ma[1].dsl === 200 && ma.map((x) => x.acar).join() === '21,21,54', 'Manuel: o dia só com diesel (200 L, sem carrada) também aparece e o acumulado não muda nele');
  ok(cr[0].dono === 'Jackson-Paraibano' && ma[0].dono === 'Neguin' && jh[0].dono === 'Cerâmica', `o dono da caçamba vem do cadastro (${cr[0].dono}, ${ma[0].dono}, ${jh[0].dono})`);
  ok(/JHO 0001/.test(jh[0].veic) && /CRI 0002/.test(cr[0].veic), `o veículo é o nome da caçamba (${jh[0].veic})`);
  ok(cr[0].desc === 'Barro fraco (porteira)', 'a descrição é a jazida do lançamento');
  ok(sub('Cristiano') && sub('Cristiano').car === 95 && sub('Jhonny').car === 63 && sub('Manuel Nunes Ferreira').car === 54 && sub('Jhonny').dsl === 234 && sub('Cristiano').aval === 2850, 'cada condutor fecha com a sua linha de total (carradas, diesel e valor)');
  ok(r.tot && r.tot.car === 212 && r.tot.dsl === 504 && r.tot.aval === 6360, `o total geral soma só uma vez (${r.tot && r.tot.car} carradas, ${r.tot && r.tot.dsl} L, R$ ${r.tot && r.tot.aval})`);

  /* 2. um condutor só, e o período */
  const um = await page.evaluate((ids) => {
    const UR = BARRO_V57.UR; UR.id = 'condutor'; UR.de = ''; UR.ate = ''; UR.jaz = ''; UR.cond = ids.mC;
    const R1 = BARRO_V57.dadosRel();
    UR.de = ids.D[1]; UR.ate = ids.D[2];
    const R2 = BARRO_V57.dadosRel();
    UR.cond = ''; UR.de = ''; UR.ate = '';
    return { n1: R1.rows.length, sub1: R1.rows.some((x) => x.data === 'Total'), tot1: R1.tot, rows2: R2.rows, tot2: R2.tot };
  }, a);
  ok(um.n1 === 3 && !um.sub1 && um.tot1.car === 95, 'com um condutor escolhido saem só as linhas dele, sem linha de total repetida, e o total geral é o dele');
  ok(um.rows2.length === 2 && um.rows2[0].acar === 30 && um.rows2[1].acar === 55 && um.tot2.car === 55, 'o período corta os dias e o acumulado recomeça no começo do período (30, 55)');

  /* 3. na tela: aparece na lista, com o filtro Condutor, e a planilha na tabela */
  const t = await page.evaluate(async (ids) => {
    SV = 'barro'; location.hash = '#/barroRel'; await T.dorme(600);
    BARRO_V57.UR.id = 'condutor'; renderTela(); await T.dorme(400);
    const item = document.querySelector('[data-rel="condutor"]');
    if (item) item.click();
    await T.esperar(() => document.querySelector('select[data-r="extra"]'), 8000);
    const ini = document.querySelector('input[data-r="ini"]'); if (ini) { ini.value = '2000-01-01'; ini.dispatchEvent(new Event('change', { bubbles: true })); await T.dorme(500); }
    const sel = document.querySelector('select[data-r="extra"]');
    const opcoes = [...sel.options].map((o) => o.textContent);
    const linhasTodos = document.querySelectorAll('.tabwrap table tbody tr').length;
    const sel2 = document.querySelector('select[data-r="extra"]'); sel2.value = 'Cristiano'; sel2.dispatchEvent(new Event('change', { bubbles: true })); await T.dorme(500);
    const th = [...document.querySelectorAll('.tabwrap table thead th')].map((x) => x.textContent);
    const trs = [...document.querySelectorAll('.tabwrap table tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
    return { item: !!item, opcoes, linhasTodos, th, trs, botoes: ['pdf', 'imprimir', 'xlsx', 'csv', 'ver'].every((x) => document.querySelector('[data-x="' + x + '"]')), titulo: (document.querySelector('.rel-trocar b') || {}).textContent };
  }, a);
  ok(t.item && /Carradas por condutor/.test(t.titulo || ''), `o relatório está na lista do barro e abre (${t.titulo})`);
  ok(t.opcoes[0] === 'Condutor: todos' && t.opcoes.includes('Cristiano') && t.opcoes.includes('Jhonny') && t.opcoes.includes('Manuel Nunes Ferreira'), `tem o filtro Condutor com os três condutores (${t.opcoes.join(' | ')})`);
  ok(t.linhasTodos >= 12, `a tabela mostra a planilha de todos (${t.linhasTodos} linhas)`);
  ok(t.th.join('|').includes('Dono da caçamba') && t.th.join('|').includes('Total/carradas') && t.trs.length >= 3 && t.trs.every((x) => /Cristiano/.test(x.join(' '))), `escolhendo o Cristiano a tabela fica só com ele (${t.trs.length} linhas)`);
  ok(t.trs[0] && /Jackson-Paraibano/.test(t.trs[0].join(' ')) && /R\$/.test(t.trs[2].join(' ')), 'as linhas mostram o dono da caçamba e o valor em reais');
  ok(t.botoes, 'continuam os botões Visualizar, Exportar PDF, Imprimir, Excel e CSV');

  /* 4. só leu: nada foi gravado */
  const dep = await page.evaluate(() => ({ ext: DATA.barroExt.length, cons: DATA.consumos.length }));
  ok(dep.ext === a.antes.ext && dep.cons === a.antes.cons, 'o relatório só lê: não gravou nenhum lançamento');

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nRelatório Carradas por condutor (V255): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
