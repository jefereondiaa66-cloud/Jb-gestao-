#!/usr/bin/env node
// Teste de ponta a ponta da V223, no navegador, com o programa REAL (saida/claude.html) e o banco central simulado
// (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca nos dados reais da Concretiza.
//  Setor do Barro com o visual novo do dia: comprovante primeiro (extração, diesel, estoque, pagamento a motorista),
//  botões Ver, Imprimir, Enviar e Editar na linha, quadro "Lançamentos do setor" no início. Só leitura: nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-barro-visual-v223.mjs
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
  /* V368: este teste guarda o desenho de antes, que volta quando o dono desliga a chave “Lançamentos em cartões” */ ['config', 'aparencia', { id: 'aparencia', cartoes: false, dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { id: 'empresa', abasTopo: false }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, moModo: 'hora', moHora: 0, moDiaria: 0,
      maquinas: { l_esc: { manutHora: 10, deprecHora: 5, aluguelHora: 0 }, l_arr: { manutHora: 0, deprecHora: 0, aluguelHora: 120 } }, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', distanciaKm: 6, ativo: true, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Terceiro Teste', tipo: 'Terceirizado', formaPag: 'Por carrada', valorCarrada: 150, pix: 'pix-teste', ativo: true, ...R },
    mt2: { id: 'mt2', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Proprio Teste', tipo: 'Próprio', formaPag: 'Salário fixo', ativo: true, ...R },
    cc1: { id: 'cc1', jbt: 'cacamba', data: '2026-01-02', placa: 'TST1A23', propriedade: 'De terceiro', motoristaId: 'mt1', tonCarrada: 12, ativo: true, ...R } } }],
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

{ const { page, erros } = await abrir(1280);
  const banco0 = await page.evaluate(() => T.banco());
  console.log('— Extração: o comprovante vem antes da página');
  await page.evaluate(() => T.ir('#/barroExt/e1'));
  let c = await comp(page);
  ok(/extração de barro/i.test(c) && /Jazida Teste/.test(c), 'abrir a extração mostra o comprovante dela');
  ok(/Motorista Terceiro Teste/.test(c) && /TST1A23/.test(c) && /Motorista Proprio Teste/.test(c), 'o comprovante traz os motoristas, a placa da caçamba e as carradas');
  ok(/Escavadeira Teste/.test(c) && /Op Teste/.test(c), 'o comprovante traz a máquina e o operador');
  ok(/CUSTO TOTAL/i.test(c) && /Custo por tonelada/i.test(c) && /Registro no sistema/i.test(c), 'custo total, custo por tonelada e registro no sistema');
  const bt = await page.evaluate(() => T.btn());
  ok(bt.some((t) => /Ver lançamento/.test(t)) && bt.some((t) => /Editar/.test(t)), 'embaixo: Ver lançamento e Editar');
  ok((await page.locator('.cpv-veu [data-cpv-imp]').count()) === 1 && (await page.locator('.cpv-veu [data-cpv-share]').count()) === 1, 'Imprimir e Compartilhar no comprovante');
  ok((await page.locator('.cpv-veu [data-cpv-del]').count()) === 1, 'Excluir no comprovante (quem pode editar)');
  await page.locator('.cpv-veu [data-cpv-ver]').click(); await page.waitForTimeout(500);
  ok((await comp(page)) === '' && (await hash(page)) === '#/barroExt/e1', 'Ver lançamento fecha o comprovante e fica na página do lançamento');
  ok(/Jazida Teste/.test(await page.evaluate(() => document.getElementById('svCorpo').textContent)), 'a página da extração aparece completa');
  console.log('— Fechar o comprovante volta para a lista');
  await page.evaluate(() => T.ir('#/barroLanc')); await page.waitForTimeout(500);
  await page.evaluate(() => T.ir('#/barroExt/e2'));
  ok(/extração de barro/i.test(await comp(page)), 'tocar numa extração da lista abre o comprovante');
  await fechaComp(page);
  ok((await hash(page)) === '#/barroLanc', 'fechar o comprovante volta para Lançamentos (sem deixar a página por baixo)');
  console.log('— Editar leva ao formulário, sem comprovante por cima');
  await page.evaluate(() => T.ir('#/barroExt/e1')); await page.locator('.cpv-veu [data-cpv-ed]').click(); await page.waitForTimeout(600);
  ok((await hash(page)) === '#/barroExt/e1/editar' && (await comp(page)) === '' && (await page.locator('#conteudo input,#conteudo select').count()) > 3, 'Editar abre o formulário de alteração');
  console.log('— Lançamentos: botões da linha');
  await page.evaluate(() => T.ir('#/barroLanc'));
  const rac = await page.locator('#conteudo table.lc tbody tr .vc-rac').count();
  ok(rac >= 2, 'cada extração da lista ganha Ver, Imprimir, Enviar e Editar (' + rac + ' linhas)');
  await page.evaluate(() => { window.__ac = []; window.acaoDocumento = (f, a) => { let d = null; try { d = f(); } catch (e) {} window.__ac.push([a, d && d.tipo, d && d.cupom && d.cupom.titulo]); }; });
  const linha = page.locator('#conteudo table.lc tbody tr').first();
  await linha.locator('[data-vcr="imp"]').click(); await linha.locator('[data-vcr="comp"]').click();
  const ac = await page.evaluate(() => window.__ac);
  ok(ac.length === 2 && ac[0][0] === 'imprimir' && ac[1][0] === 'compartilhar' && /EXTRA/i.test(ac[0][1] || '') , 'Imprimir e Enviar da linha geram o documento da extração (' + JSON.stringify(ac[0]) + ')');
  await linha.locator('[data-vcr="ver"]').click(); await page.waitForTimeout(500);
  ok(/extração de barro/i.test(await comp(page)), 'o botão Visualizar da linha abre o comprovante');
  await fechaComp(page);
  await page.evaluate(() => T.ir('#/barroLanc'));
  console.log('— Diesel do barro');
  await page.evaluate(() => T.ir('#/rebBarro'));
  const tr = page.locator('#conteudo table tbody tr', { hasText: 'Recebimento' }).first();
  await tr.locator('td.lc-t').first().click(); await page.waitForTimeout(500);
  c = await comp(page);
  ok(/Recebimento de diesel/i.test(c) && /4\.000 L/.test(c) && /Compra nº 1/.test(c), 'tocar num recebimento abre o comprovante (litros e compra de origem)');
  ok((await hash(page)) === '#/rebBarro', 'o comprovante abre por cima, sem trocar de tela');
  await fechaComp(page);
  const trA = page.locator('#conteudo table tbody tr', { hasText: 'Abastecimento' }).first();
  await trA.locator('td.lc-t').first().click(); await page.waitForTimeout(500);
  c = await comp(page);
  ok(/Abastecimento de máquina/i.test(c) && /Escavadeira Teste/.test(c) && /R\$ 1\.116,00/.test(c), 'abastecimento: máquina, litros e custo');
  await fechaComp(page);
  await page.evaluate(() => T.ir('#/compraBarro'));
  await page.locator('#conteudo table tbody tr').first().locator('td.lc-t').first().click(); await page.waitForTimeout(500);
  c = await comp(page);
  ok(/Compra de diesel/i.test(c) && /Posto Teste/.test(c) && /R\$ 24\.800,00/.test(c), 'compra: fornecedor e valor total');
  await fechaComp(page);
  console.log('— Estoque de barro e motoristas a pagar');
  await page.evaluate(() => T.ir('#/barroEst'));
  const trV = page.locator('#conteudo table tbody tr', { hasText: 'Venda' }).first();
  if (await trV.count()) { await trV.locator('td.lc-t').first().click(); await page.waitForTimeout(500); c = await comp(page);
    ok(/Venda a terceiros/i.test(c) && /Comprador Teste/.test(c) && /R\$ 1\.500,00/.test(c), 'venda do estoque: comprador, toneladas e valor'); await fechaComp(page); }
  else ok(false, 'a venda aparece na lista do estoque');
  await page.evaluate(() => T.ir('#/barroPagar'));
  const trP = page.locator('#conteudo table tbody tr', { hasText: 'Motorista Terceiro Teste' }).first();
  await trP.locator('td.lc-t').first().click(); await page.waitForTimeout(500);
  c = await comp(page);
  ok(c !== '' && /Motorista Terceiro Teste/.test(c), 'motorista a pagar: o toque na linha abre o comprovante do pagamento');
  await fechaComp(page);
  ok(((await page.locator('#conteudo table tbody tr .vc-rac').count()) >= 1), 'a lista de motoristas a pagar também ganha os botões da linha');
  console.log('— Linhas sem comprovante não ganham botões que só avisariam');
  await page.evaluate(() => T.ir('#/barroMaq'));
  ok((await page.locator('#conteudo table.lc tbody tr').count()) >= 1 && (await page.locator('#conteudo table.lc tbody tr .vc-rac').count()) === 0, 'Máquinas e hora-máquina: sem os quatro botões (não há comprovante de máquina)');
  console.log('— Início do Barro: Lançamentos do setor');
  await page.evaluate(() => T.ir('#/setor-barro'));
  const q = page.locator('.vc-lanc-barro');
  ok((await q.count()) === 1 && (await q.locator('tbody tr').count()) >= 5, 'o início ganha o quadro Lançamentos do setor com os lançamentos mais recentes');
  const chips = await q.locator('[data-vclg] button').allTextContents();
  ok(chips.some((t) => /Extração/.test(t)) && chips.some((t) => /Diesel do barro/.test(t)) && chips.some((t) => /Estoque de barro/.test(t)), 'filtros por tipo: ' + chips.join(' | '));
  await q.locator('[data-vclg] button', { hasText: 'Extração' }).click();
  ok((await q.locator('tbody tr').count()) === 2, 'o filtro Extração mostra só as duas extrações');
  await q.locator('.vc-lq').fill('Jazida'); await page.waitForTimeout(400);
  ok((await q.locator('tbody tr').count()) === 2, 'a pesquisa funciona');
  await q.locator('tbody tr').first().locator('[data-vca="ver"]').click(); await page.waitForTimeout(500);
  ok(/extração de barro/i.test(await comp(page)), 'o botão Ver da linha do quadro abre o comprovante');
  await fechaComp(page);
  await q.locator('tbody tr').first().locator('[data-vca="ir"]').click(); await page.waitForTimeout(700);
  ok(/^#\/barroExt\/e[12]$/.test(await hash(page)), 'o botão Ir para o lançamento leva à página da extração');
  console.log('— Só leitura');
  ok((await page.evaluate(() => T.banco())) === banco0, 'abrir, ver, imprimir e fechar comprovantes não gravou nada no banco');
  console.log('— Desligar');
  await page.evaluate(() => { window.JB_SEM_COMP1 = true; });
  await page.evaluate(() => T.ir('#/barroLanc')); await page.evaluate(() => T.ir('#/barroExt/e1'));
  ok((await comp(page)) === '' && /Jazida Teste/.test(await page.evaluate(() => document.getElementById('svCorpo').textContent)), 'com o comprovante desligado a extração abre direto a página, como antes');
  semErros(erros);
}
{ const { page, erros } = await abrir(390);
  console.log('— Celular');
  await page.evaluate(() => T.ir('#/barroExt/e1'));
  ok(/extração de barro/i.test(await comp(page)), 'celular: o comprovante abre');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector('.cpv-veu .cpv').getBoundingClientRect().width <= 390), 'celular: cabe na tela sem rolar para o lado');
  await fechaComp(page);
  await page.evaluate(() => T.ir('#/setor-barro'));
  ok(await page.evaluate(() => !!document.querySelector('.vc-lanc-barro') && document.documentElement.scrollWidth <= 390), 'celular: quadro Lançamentos do setor sem rolar para o lado');
  semErros(erros);
}
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falharam, ${passou} passaram.` : `\nTudo certo: Setor do Barro com o visual novo do dia (V223) — ${passou} verificações.`);
process.exit(falhas ? 1 : 0);
