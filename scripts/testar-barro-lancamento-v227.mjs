#!/usr/bin/env node
// Teste de ponta a ponta da V227, no navegador, com o programa REAL (saida/claude.html) e o banco central simulado
// (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca nos dados reais da Concretiza.
//  Setor do Barro: Central de lançamentos; uma carrada por vez (caçamba do cadastro do setor) com ticket; várias de uma vez;
//  outras despesas com ticket; abastecimento com ticket; as telas do diesel abrem DENTRO do Barro; caçamba com cadastro completo.
// Uso: node scripts/construir.mjs && node scripts/testar-barro-lancamento-v227.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
const [D1, D2] = +hoje.slice(8, 10) >= 3 ? [dia(-2), dia(-1)] : [hoje, hoje];
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const carr = (lid, mot, cac, qtd, valor, forma, tipo) => ({ lid, motoristaId: mot, cacambaId: cac, qtd, valor, ton: 12, motTipo: tipo, forma });
const maq = (mid, loc, op, hi, hf, h, lt, prop, m, d, a) => ({ mid, localId: loc, operador: op, horIni: hi, horFim: hf, horas: h, litrosAuto: false, tanque: false, litros: lt, precoLitro: 6, propriedade: prop, manutHora: m, deprecHora: d, aluguelHora: a });
const baseD = { combustivel: 'Diesel S10', criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { id: 'empresa', abasTopo: false }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, moModo: 'hora', moHora: 0, moDiaria: 0,
      maquinas: { l_esc: { manutHora: 10, deprecHora: 5, aluguelHora: 0 }, l_arr: { manutHora: 0, deprecHora: 0, aluguelHora: 120 } }, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', distanciaKm: 6, ativo: true, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Terceiro Teste', tipo: 'Terceirizado', formaPag: 'Por carrada', valorCarrada: 150, pix: 'pix-teste', ativo: true, ...R },
    mt2: { id: 'mt2', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Proprio Teste', tipo: 'Próprio', formaPag: 'Salário fixo', ativo: true, ...R },
    cc1: { id: 'cc1', jbt: 'cacamba', data: '2026-01-02', placa: 'TST1A23', propriedade: 'De terceiro', motoristaId: 'mt1', tonCarrada: 12, ativo: true, ...R },
    mt3: { id: 'mt3', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Diaria Teste', tipo: 'Terceirizado', formaPag: 'Por diária', valorDiaria: 120, ativo: true, ...R },
    cc2: { id: 'cc2', jbt: 'cacamba', data: '2026-01-02', placa: 'TST2B34', propriedade: 'De terceiro', motoristaId: 'mt3', tonCarrada: 10, ativo: true, ...R } } }],
  ['locais', 'l_outro', { id: 'l_outro', setor: 'combustivel', nome: 'Caminhao Entrega Teste', tipo: 'Veículo', setorTrabalho: 'Entrega', situacao: 'Ativo', propriedade: 'Própria' }],
  ['barro', hoje.slice(0, 7) + '-s0', { chave: hoje.slice(0, 7) + '-s0', items: {
    e1: { id: 'e1', jbt: 'ext', data: D1, jazidaId: 'jz1', responsavel: 'Teste', obs: 'Obs de teste', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, outros: [], ...R,
      carradas: [carr('c1', 'mt1', 'cc1', 5, 150, 'Por carrada', 'Terceirizado'), carr('c2', 'mt2', '', 3, 0, 'Salário fixo', 'Próprio')],
      maquinas: [maq('m1', 'l_esc', 'Op Teste', 100, 106, 6, 60, 'Própria', 10, 5, 0)] },
    e2: { id: 'e2', jbt: 'ext', data: D2, jazidaId: 'jz1', responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, outros: [], ...R,
      carradas: [carr('c3', 'mt1', 'cc1', 4, 150, 'Por carrada', 'Terceirizado')],
      maquinas: [maq('m2', 'l_arr', 'Op Arr', null, null, 4, 20, 'Arrendada', 0, 0, 120)] },
    mv1: { id: 'mv1', jbt: 'mov', tipo: 'venda', data: D2, ton: 36, carradas: 3, cliente: 'Comprador Teste', valorVenda: 1500, motivo: '', obs: '', ...R },
    cp1: { id: 'cp1', jbt: 'dsl', tipo: 'compra', data: D1, numero: 1, fornecedor: 'Posto Teste', litros: 4000, precoL: 6.2, total: 24800, status: 'Comprado', ...baseD },
    en1: { id: 'en1', jbt: 'dsl', tipo: 'entrada', data: D1, hora: '06:30', litros: 4000, responsavel: 'Responsável Teste', compraId: 'cp1', estAnt: 0, qtdAdd: 4000, estNovo: 4000, ...baseD },
    sa1: { id: 'sa1', jbt: 'dsl', tipo: 'saida', origem: 'abastecimento', data: D2, hora: '07:10', litros: 180, localId: 'l_esc', operador: 'Op Teste', precoL: 6.2, custo: 1116, estAnt: 4000, qtdAdd: -180, estNovo: 3820, ...baseD } } }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Máquina', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['locais', 'l_arr', { id: 'l_arr', setor: 'combustivel', nome: 'Pa Arrendada Teste', tipo: 'Máquina', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Arrendada' }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const enderecoBase = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0, passou = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (c) passou++; else falhas++; };

async function abrir(largura) {
  const ctx = await browser.newContext({ viewport: { width: largura || 1280, height: 1500 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, dados }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    dados.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, dados: docs });
  await page.goto(enderecoBase + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      ir: async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); },
      comp: () => { const v = document.querySelector('.cpv-veu'); return v ? v.textContent.replace(/\s+/g, ' ') : ''; },
      btn: () => [...document.querySelectorAll('.cpv-veu .cpv-main button')].map((b) => b.textContent.trim()),
      banco: () => JSON.stringify(__srv.estado.docs),
    };
  });
  return { ctx, page, erros };
}
const semErros = (erros) => { const rel = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e)); ok(rel.length === 0, rel.length ? 'erros de JavaScript: ' + rel.slice(0, 3).join(' | ') : 'sem erros de JavaScript'); };
const comp = (page) => page.evaluate(() => T.comp());
const fechaComp = async (page) => { await page.evaluate(() => { const x = document.querySelector('.cpv-veu [data-cpv-x]'); if (x) x.click(); }); await page.waitForTimeout(500); };
const hash = (page) => page.evaluate(() => location.hash);


const extQtd = (page) => page.evaluate(() => DATA.barroExt.length);
const veu = (page) => page.evaluate(() => (document.querySelector('.cpv-veu') || { textContent: '' }).textContent.replace(/\s+/g, ' '));
{ const { page, erros } = await abrir(1280);
  console.log('— Central de lançamentos dentro do Barro');
  await page.evaluate(() => T.ir('#/barroCentral'));
  const abas = await page.evaluate(() => [...document.querySelectorAll('.sv-abas a')].map((a) => a.textContent.trim()));
  ok(abas.some((t) => /Central de lançamentos/.test(t)), 'a aba Central de lançamentos aparece no setor');
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('#svCorpo a')].map((a) => a.getAttribute('href')));
  ok(['#/barroCarrada', '#/barroAbast', '#/barroReb', '#/barroCompra', '#/barroOutras', '#/barroExt/nova', '#/barroPagar'].every((h) => hrefs.includes(h)), 'a Central leva a cada módulo, todos dentro do Barro');
  ok(!hrefs.some((h) => /^#\/(rebBarro|compraBarro|abastBarro|clLanc)/.test(h || '')), 'nenhum atalho da Central leva ao Setor de Combustível');
  semErros(erros);

  console.log('— Lançar carrada (uma por vez, com ticket)');
  await page.evaluate(() => T.ir('#/barroCarrada'));
  const opcCac = await page.evaluate(() => [...document.querySelectorAll('#cbCac option')].map((o) => o.textContent));
  ok(opcCac.some((t) => /TST1A23/.test(t)) && opcCac.some((t) => /TST2B34/.test(t)), 'a caçamba só lista as cadastradas no setor');
  ok(!opcCac.some((t) => /Caminhao Entrega Teste/.test(t)), 'veículo de outro setor não aparece');
  const mot0 = await page.evaluate(() => [...document.querySelectorAll('#cbMot option')].map((o) => o.textContent));
  ok(mot0.some((t) => /Motorista Terceiro Teste/.test(t)), 'os motoristas vêm do cadastro do setor');
  await page.locator('#cbJaz').selectOption('jz1');
  await page.locator('#cbCac').selectOption('cc1');
  ok((await page.locator('#cbMot').inputValue()) === 'mt1', 'escolher a caçamba traz o motorista dela');
  ok((await page.locator('#cbVal').inputValue()) === '150', 'o valor da carrada vem do cadastro');
  ok(/12/.test(await page.locator('#cbResumo').textContent()), 'o resumo mostra as 12 toneladas da caçamba');
  const n0 = await extQtd(page);
  await page.locator('#cbOk').click(); await page.waitForTimeout(900);
  ok((await extQtd(page)) === n0 + 1, 'lançar uma carrada grava um lançamento');
  const r1 = await page.evaluate(() => { const e = DATA.barroExt.filter((x) => x.origem === 'carrada').slice(-1)[0]; return e && { n: e.carradas.length, q: e.carradas[0].qtd, v: e.carradas[0].valor, t: e.carradas[0].ton, m: e.carradas[0].motoristaId, c: e.carradas[0].cacambaId, tot: e.totCarradas, ton: e.totTon, j: e.jazidaId }; });
  ok(r1 && r1.n === 1 && r1.q === 1 && r1.v === 150 && r1.t === 12 && r1.m === 'mt1' && r1.c === 'cc1' && r1.tot === 1 && r1.ton === 12 && r1.j === 'jz1', 'o lançamento tem 1 carrada, 12 t, R$ 150, motorista e caçamba certos');
  const tk = await veu(page);
  ok(/extração de barro/i.test(tk) && /TST1A23/.test(tk) && /Motorista Terceiro Teste/.test(tk), 'o ticket da carrada abre na hora, com motorista e placa');
  await fechaComp(page);
  ok((await hash(page)) === '#/barroCarrada', 'fechar o ticket volta para a tela de lançar carrada');
  ok((await page.locator('#cbCac').inputValue()) === 'cc1', 'a caçamba continua escolhida para a próxima carrada');

  console.log('— Várias de uma vez (cada uma com seu lançamento)');
  const n1 = await extQtd(page);
  await page.locator('#cbQtd').fill('3'); await page.waitForTimeout(200);
  ok(/Lançar 3 carradas/.test(await page.locator('#cbOk').textContent()), 'o botão passa a dizer Lançar 3 carradas');
  await page.locator('#cbOk').click(); await page.waitForFunction(() => location.hash === '#/barroLanc', null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(400);
  ok((await extQtd(page)) === n1 + 3, 'três carradas viram três lançamentos');
  const tres = await page.evaluate(() => DATA.barroExt.filter((x) => x.origem === 'carrada').slice(-3).map((e) => e.carradas[0].qtd + '|' + e.id));
  ok(tres.every((t) => t.startsWith('1|')) && new Set(tres.map((t) => t.split('|')[1])).size === 3, 'cada uma tem 1 carrada e o seu próprio código');
  ok((await hash(page)) === '#/barroLanc', 'depois de lançar várias, abre a lista de lançamentos');
  await page.evaluate(() => T.ir('#/barroExt/' + DATA.barroExt.filter((x) => x.origem === 'carrada').slice(-1)[0].id));
  ok(/extração de barro/i.test(await veu(page)), 'cada carrada da lista abre o seu ticket');
  await fechaComp(page);
  const pag = await page.evaluate(() => DATA.barroExt.reduce((n, e) => n + (e.carradas || []).filter((l) => l.motoristaId === 'mt1').length, 0));
  ok(pag >= 4, 'cada carrada do terceirizado gera o seu item em Motoristas a pagar (' + pag + ')');

  console.log('— Motorista por diária: não lança carrada solta (evita pagar a diária em dobro)');
  await page.evaluate(() => T.ir('#/barroCarrada'));
  await page.locator('#cbJaz').selectOption('jz1'); await page.locator('#cbCac').selectOption('cc2');
  ok(/diária/i.test(await page.locator('#cbResumo').textContent()), 'o resumo avisa que o motorista recebe por diária');
  const n2 = await extQtd(page);
  await page.locator('#cbOk').click(); await page.waitForTimeout(500);
  ok((await extQtd(page)) === n2, 'nada é gravado para o motorista por diária');
  semErros(erros);

  console.log('— Outras despesas (lançamento com ticket)');
  await page.evaluate(() => T.ir('#/barroOutras'));
  await page.locator('#obJaz').selectOption('jz1'); await page.locator('#obTipo').selectOption('Peças'); await page.locator('#obVal').fill('250'); await page.locator('#obDesc').fill('Mangueira da pá');
  const kAntes = await page.evaluate(() => DATA.barroExt.reduce((n, e) => n + (e.outros || []).reduce((m, o) => m + (+o.valor || 0), 0), 0));
  const n3 = await extQtd(page);
  await page.locator('#obOk').click(); await page.waitForTimeout(900);
  ok((await extQtd(page)) === n3 + 1, 'a despesa vira um lançamento');
  const d1 = await page.evaluate(() => DATA.barroExt.filter((x) => x.soDespesa).slice(-1)[0]);
  ok(d1 && d1.carradas.length === 0 && d1.outros.length === 1 && d1.outros[0].tipo === 'Peças' && d1.outros[0].valor === 250, 'guarda o tipo, a descrição e o valor, sem carradas');
  ok(/Peças/.test(await veu(page)) && /Mangueira da pá/.test(await veu(page)), 'o ticket da despesa abre na hora');
  await fechaComp(page);
  ok((await page.evaluate(() => DATA.barroExt.reduce((n, e) => n + (e.outros || []).reduce((m, o) => m + (+o.valor || 0), 0), 0))) - kAntes === 250, 'a despesa fica nos outros custos da extração');
  await page.evaluate((id) => T.ir('#/barroExt/' + id + '/editar'), d1.id);
  ok((await page.locator('#xOk').count()) === 1, 'a despesa abre no formulário de edição');
  await page.locator('#xOk').click(); await page.waitForFunction((id) => location.hash === '#/barroExt/' + id, d1.id, { timeout: 8000 }).catch(() => {}); await page.waitForFunction(() => !document.querySelector('#xOk'), null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(400);
  ok((await hash(page)) === '#/barroExt/' + d1.id && !(await page.evaluate(() => /Lance pelo menos uma linha/.test(document.querySelector('#conteudo').innerText))), 'editar uma despesa sem carradas salva sem pedir carrada');
  semErros(erros);
}
{ const { page, erros } = await abrir(1280);
  console.log('— Telas do diesel dentro do Barro');
  for (const [rota, texto] of [['#/barroReb', /Reabastecimento do barro/], ['#/barroCompra', /compra de combustível do barro/i], ['#/barroAbast', /Consumo de combustível do barro/]]) {
    await page.evaluate((r) => T.ir(r), rota);
    const t = await page.evaluate(() => document.getElementById('svCorpo').textContent);
    ok(texto.test(t) && (await page.locator('.sv-abas').count()) === 1 && /Setor do Barro/.test(await page.evaluate(() => document.body.textContent)), rota + ' abre dentro do Setor do Barro (com as abas do setor)');
    ok((await page.locator('.sv-abas a[aria-current="page"]').count()) === 1, rota + ': a aba da tela fica marcada');
  }
  await page.evaluate(() => T.ir('#/barroReb'));
  const antigos = await page.evaluate(() => [...document.querySelectorAll('#svCorpo a')].map((a) => a.getAttribute('href')).filter((h) => /^#\/(rebBarro|compraBarro|abastBarro)/.test(h || '')));
  ok(antigos.length > 0, 'os botões de atalho ainda têm o endereço do Combustível (a troca é feita no toque)');
  await page.locator('#svCorpo a[href="#/compraBarro"]').first().click(); await page.waitForTimeout(700);
  ok((await hash(page)) === '#/barroCompra', 'tocar no atalho dentro do Barro abre a tela aqui, não no Combustível');
  await page.evaluate(() => T.ir('#/setor-barro'));
  await page.evaluate(() => T.ir('#/barroExtracao'));
  const kp = await page.evaluate(() => [...document.querySelectorAll('#svCorpo a.kpi')].map((a) => a.getAttribute('href')));
  await page.locator('#svCorpo a.kpi[href="#/rebBarro"]').first().click().catch(() => {}); await page.waitForTimeout(700);
  ok(!/^#\/rebBarro/.test(await hash(page)) && (kp.includes('#/rebBarro') ? (await hash(page)) === '#/barroReb' : true), 'o cartão do diesel no painel da Extração abre dentro do Barro');

  console.log('— Abastecimento com ticket');
  await page.evaluate(() => T.ir('#/barroAbast'));
  const maqs = await page.evaluate(() => [...document.querySelectorAll('#abMaq option')].map((o) => o.textContent));
  ok(maqs.some((t) => /Escavadeira Teste/.test(t)) && !maqs.some((t) => /Caminhao Entrega Teste/.test(t)), 'o abastecimento lista só as máquinas cadastradas para o Barro');
  await page.locator('#abMaq').selectOption('l_esc'); await page.locator('#abLitros').fill('100'); await page.locator('#abPreco').fill('6'); await page.locator('#abOper').fill('Op Teste');
  const na = await page.evaluate(() => DATA.barroDsl.length);
  await page.locator('#abOk').click(); await page.waitForTimeout(1200);
  ok((await page.evaluate(() => DATA.barroDsl.length)) === na + 1, 'o abastecimento é um lançamento');
  const tka = await veu(page);
  ok(/Escavadeira Teste/.test(tka) && /100/.test(tka), 'o ticket do abastecimento abre na hora');
  await fechaComp(page);
  ok((await hash(page)) === '#/barroAbast', 'fechar o ticket continua na tela do abastecimento, dentro do Barro');
  semErros(erros);
}
{ const { page, erros } = await abrir(1280);
  console.log('— Caçamba: cadastro completo e só veículos do Barro');
  /* V251: o botão Novo da lista abre o cadastro rápido (caçamba com motorista); o cadastro completo abre pela rota de novo registro */
  await page.evaluate(() => T.ir('#/barroCac/novo')); await page.waitForTimeout(900);
  const rot = await page.evaluate(() => [...document.querySelectorAll('label')].map((l) => l.textContent.trim()).join(' | '));
  ok(/Tipo do veículo/.test(rot) && /Marca/.test(rot) && /Modelo/.test(rot) && /Ano/.test(rot) && /Capacidade da caçamba/.test(rot) && /De quem é/.test(rot) && /Motorista padrão/.test(rot), 'o cadastro tem tipo, marca, modelo, ano, capacidade, dono e motorista');
  const idDe = await page.evaluate(() => { const l = [...document.querySelectorAll('label')].find((x) => /^De quem é/.test(x.textContent.trim())); return l && l.getAttribute('for'); });
  await page.locator('#' + idDe).selectOption('Própria'); await page.waitForTimeout(300);
  const todosOpt = await page.evaluate(() => { const l = [...document.querySelectorAll('label')].find((x) => /Veículo cadastrado para o Barro/.test(x.textContent)); const s = l && document.getElementById(l.getAttribute('for')); return s ? [...s.options].map((o) => o.textContent) : null; });
  ok(todosOpt && todosOpt.some((t) => /Escavadeira Teste/.test(t)), 'o vínculo de veículo lista os cadastrados para o Barro');
  ok(todosOpt && !todosOpt.some((t) => /Caminhao Entrega Teste/.test(t)), 'o vínculo de veículo não lista os de outros setores');
  semErros(erros);
}
{ const { page, erros } = await abrir(390);
  console.log('— Celular');
  await page.evaluate(() => T.ir('#/barroCarrada'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'celular: Lançar carrada cabe na tela sem rolar para o lado');
  await page.evaluate(() => T.ir('#/barroCentral'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'celular: Central de lançamentos cabe na tela sem rolar para o lado');
  await page.evaluate(() => T.ir('#/barroOutras'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'celular: Outras despesas cabe na tela sem rolar para o lado');
  semErros(erros);
}
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falharam, ${passou} passaram.` : `\nTudo certo: Setor do Barro — carrada, despesas, ticket e telas do diesel dentro do setor (V227) — ${passou} verificações.`);
process.exit(falhas ? 1 : 0);
