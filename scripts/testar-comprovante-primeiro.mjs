#!/usr/bin/env node
// Teste de ponta a ponta da V214 (comprovante primeiro), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados fictícios.
//  - tocar num lançamento (qualquer setor) abre PRIMEIRO o comprovante; embaixo: Ver lançamento, Editar, Imprimir, PDF, Compartilhar
//  - "Ver lançamento" abre o formulário só para leitura (com Editar dentro); "Editar" abre o formulário de sempre
//  - cadastros (veículo, funcionário) continuam abrindo direto
//  - Movimentações e compromissos do Financeiro também abrem o comprovante primeiro
//  - nada é gravado ao abrir, ver ou fechar o comprovante
// Uso: node scripts/construir.mjs && node scripts/testar-comprovante-primeiro.mjs   (JB_FOTOS=/pasta guarda as telas em PNG)
//  - compromisso do Financeiro (contas a pagar) também tem o comprovante
// Uso: node scripts/construir.mjs && node scripts/testar-comprovante-lancamento.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const req = createRequire(import.meta.url);
const { chromium } = req('playwright');
const acharLib = (nome) => { for (const base of [RAIZ, process.cwd(), process.env.JB_LIBS || '']) { if (!base) continue; const p = join(base, 'node_modules', nome); if (existsSync(p)) return p; } return null; };
const LIB_PDF = acharLib('jspdf/dist/jspdf.umd.min.js'), LIB_TAB = acharLib('jspdf-autotable/dist/jspdf.plugin.autotable.min.js');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const D = '2026-11-13';
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  // cor escolhida pelo dono (azul): o cupom não pode pegar a cor
  ['config', 'aparencia', { dono: 'u_DONO', tema: { p: 'azul', m: 'claro', v: 'cc', em: '2026-11-13T00:00:00.000Z' } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', fantasia: 'Empresa Exemplo', cnpj: '11.222.333/0001-81', endereco: 'Rodovia Exemplo, km 1', cidade: 'Cidade Exemplo/MA', telefone: '(99) 99999-0000', responsavel: 'Responsável Exemplo' } }],
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Um', situacao: 'Ativo', setor: 'Queima', cargo: 'Forneiro', matricula: '0012', admissao: '2024-03-01', tipoContratacao: 'CLT' }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_cam', { id: 'l_cam', setor: 'combustivel', nome: 'Caminhão Teste', tipo: 'Caminhão', controleUso: 'Hodômetro (km)', situacao: 'Ativo' }],
  ['consumos', '2026-11-s0', { chave: '2026-11-s0', items: { c1: { id: 'c1', setor: 'combustivel', data: D, hora: '19:40', produtoId: 'p_s10', localId: 'l_cam', quantidade: 73, unidade: 'L', origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', anterior: 237, atual: 164, custoUnit: 7.49, custoTotal: 546.77, operador: 'Motorista Exemplo', medidor: 15230, obs: 'Abastecimento de teste', criadoEm: '2026-11-13T22:40:00.000Z', criadoPor: 'u_DONO' } } }],
  ['fin', '2026-11-s0', { chave: '2026-11-s0', items: { t1: { id: 't1', tipo: 'titulo', numero: 12, data: D, descricao: 'Conta de energia de outubro', categoria: 'Energia', setorOrigem: 'Geral (Financeiro)', beneficiarioTipo: 'Outro', beneficiario: 'Concessionária Exemplo', beneficiarioNome: 'Concessionária Exemplo', valor: 1500, vencimento: '2026-11-20', formaPrevista: 'PIX', pagamentos: [{ id: 'pg1', data: D, valor: 500, forma: 'PIX' }], criadoEm: '2026-11-13T12:00:00.000Z', criadoPor: 'u_DONO' } } }],
];

const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => {
    const u = r.request().url();
    if (/jspdf(\.umd)?(\.min)?\.js/.test(u) && !/autotable/.test(u)) return LIB_PDF ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(LIB_PDF) }) : r.abort();
    if (/autotable/.test(u)) return LIB_TAB ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(LIB_TAB) }) : r.abort();
    return r.abort();
  });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    // eslint-disable-next-line no-eval
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: { erro: { tipo: 'configuracao', mensagem: 'simulado' } } }) });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true, null, { timeout: 30000 });
  await page.waitForFunction(() => APP.carregado === true && DATA.consumos.length === 1 && DATA.fTitulos.length === 1, null, { timeout: 20000 });
  const espera = (ms) => page.waitForTimeout(ms);
  const foto = () => page.evaluate(() => JSON.stringify([DATA.consumos, DATA.fin, DATA.locais, DATA.log.length]));
  const antes = await foto();
  const pasta = process.env.JB_FOTOS || '';
  const tela = async (nome) => { if (pasta) await page.screenshot({ path: join(pasta, nome + '.png') }); };
  const ir = (h) => page.evaluate((x) => JBNAV.ir(x), h);
  const painel = () => page.evaluate(() => { const v = document.querySelector('.cpv-veu'); return v ? { t: v.innerText.replace(/[  ]/g, ' '), botoes: [...v.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean), hash: location.hash } : null; });

  console.log('Abastecimento (Setor de Combustível): o comprovante vem primeiro');
  await page.evaluate(() => { marcarSetor('combustivel'); JBNAV.ir('#/setor-combustivel'); }); await espera(500);
  await ir('#/consumos'); await ir('#/consumos/c1');
  await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  let p = await painel();
  ok(p && !(await page.$('#camada .gaveta')), 'abre o comprovante, e o formulário não abre junto');
  ok(/ABASTECIMENTO/i.test(p.t) && p.t.includes('R$ 546,77') && p.t.includes('Diesel S10') && p.t.includes('Caminhão Teste') && p.t.includes('13/11/2026'), 'mostra o abastecimento: combustível, veículo, data e o custo em destaque');
  ok(/empresa exemplo ltda/i.test(p.t) && p.t.includes('11.222.333/0001-81'), 'cabeçalho com a empresa e o CNPJ');
  ok(/n[ãa]o [ée] documento fiscal/i.test(p.t), 'avisa que não é documento fiscal');
  ok(['Ver lançamento', 'Imprimir', 'PDF', 'Compartilhar', 'Excluir'].every((b) => p.botoes.includes(b)), 'embaixo: Ver lançamento, Imprimir, PDF, Compartilhar e Excluir');
  ok(!p.botoes.includes('Editar'), 'abastecimento não se edita (regra do módulo): não aparece Editar');
  ok(await page.evaluate(() => document.activeElement && /Ver lançamento/.test(document.activeElement.textContent)), 'o foco já fica no botão principal (teclado)');
  await espera(400); await tela('1-comprovante-desktop');
  await page.setViewportSize({ width: 390, height: 800 }); await espera(500); await tela('2-comprovante-celular');
  const cel = await page.evaluate(() => { const c = document.querySelector('.cpv').getBoundingClientRect(); const b = document.querySelector('.cpv-pe').getBoundingClientRect(); return { larg: Math.round(c.width), cabe: b.bottom <= innerHeight + 1, rolagemLateral: document.querySelector('.cpv-bandeja').scrollWidth > document.querySelector('.cpv-bandeja').clientWidth + 1 }; });
  ok(cel.larg >= 388 && cel.cabe && !cel.rolagemLateral, 'no celular ocupa a largura da tela, os botões cabem e não rola de lado');
  await page.setViewportSize({ width: 1280, height: 900 });

  console.log('Ver lançamento e Editar');
  await page.click('[data-cpv-ver]'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  let g = await page.evaluate(() => ({ painel: !!document.querySelector('.cpv-veu'), hash: location.hash, desabilitados: [...document.querySelectorAll('#camada [data-k]')].filter((e) => e.disabled || e.readOnly).length, salvar: !!document.querySelector('#camada [data-acao="salvar"]'), editar: !!document.querySelector('#camada [data-acao="editarV214"]'), fechar: (document.querySelector('#camada .gav-pe [data-fechar]') || {}).textContent }));
  ok(!g.painel && g.hash === '#/consumos/c1', '"Ver lançamento" fecha o comprovante e abre o lançamento');
  ok(g.desabilitados > 3 && !g.salvar && !g.editar && g.fechar === 'Fechar', 'abre só para leitura: campos travados, sem Salvar (abastecimento não se edita)');
  await tela('3-lancamento-so-leitura');
  await page.evaluate(() => fecharRota(true)); await espera(500);
  ok(await page.evaluate(() => location.hash === '#/consumos' && !document.querySelector('#camada .gaveta') && !document.querySelector('.cpv-veu')), 'fechar o lançamento volta para a lista');

  console.log('Lançamento que se edita (Financeiro): Ver lançamento x Editar');
  await ir('#/fTitulos'); await ir('#/fTitulos/t1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  p = await painel();
  ok(p && p.botoes.includes('Ver lançamento') && p.botoes.includes('Editar') && /Concession[áa]ria Exemplo/.test(p.t), 'comprovante do lançamento do Financeiro tem Ver lançamento e Editar');
  const ord = await page.evaluate(() => { const o = [...document.querySelectorAll('.cpv-pe button')].map((b) => b.textContent.trim()); return o.indexOf('Ver lançamento') < o.indexOf('Editar'); });
  ok(ord, '"Ver lançamento" vem antes de "Editar"');
  await espera(400); await tela('1b-comprovante-financeiro');
  await page.click('[data-cpv-ver]'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  g = await page.evaluate(() => ({ painel: !!document.querySelector('.cpv-veu'), desab: [...document.querySelectorAll('#camada [data-k]')].filter((e) => e.disabled || e.readOnly).length, salvar: !!document.querySelector('#camada [data-acao="salvar"]'), editar: !!document.querySelector('#camada [data-acao="editarV214"]'), fechar: (document.querySelector('#camada .gav-pe [data-fechar]') || {}).textContent }));
  ok(!g.painel && g.desab > 3 && !g.salvar && g.editar && g.fechar === 'Fechar', '"Ver lançamento" abre só para leitura: campos travados, sem Salvar, com o botão Editar');
  await tela('3b-lancamento-so-leitura');
  await page.click('#camada [data-acao="editarV214"]'); await espera(500);
  g = await page.evaluate(() => ({ hash: location.hash, salvar: !!document.querySelector('#camada [data-acao="salvar"]'), editar: !!document.querySelector('#camada [data-acao="editarV214"]'), livres: [...document.querySelectorAll('#camada [data-k]')].filter((e) => !e.disabled && !e.readOnly).length }));
  ok(g.hash === '#/fTitulos/t1' && g.salvar && !g.editar && g.livres > 3, '"Editar" dentro do lançamento libera os campos e mostra Salvar');
  await page.evaluate(() => fecharRota(true)); await espera(500);
  ok(await page.evaluate(() => location.hash === '#/fTitulos' && !document.querySelector('#camada .gaveta') && !document.querySelector('.cpv-veu')), 'fechar o lançamento volta para a lista');
  await ir('#/fTitulos'); await ir('#/fTitulos/t1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  await page.click('[data-cpv-ed]'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  g = await page.evaluate(() => ({ painel: !!document.querySelector('.cpv-veu'), salvar: !!document.querySelector('#camada [data-acao="salvar"]'), editar: !!document.querySelector('#camada [data-acao="editarV214"]') }));
  ok(!g.painel && g.salvar && !g.editar, '"Editar" do comprovante abre direto o formulário de sempre, editável');
  await page.evaluate(() => fecharRota(true)); await espera(400);

  console.log('Fechar, Esc e voltar');
  await ir('#/consumos'); await ir('#/consumos/c1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  await page.click('[data-cpv-x]'); await espera(500);
  ok(await page.evaluate(() => location.hash === '#/consumos' && !document.querySelector('.cpv-veu')), 'o X do comprovante volta para a lista');
  await ir('#/consumos'); await ir('#/consumos/c1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  await page.keyboard.press('Escape'); await espera(500);
  ok(await page.evaluate(() => location.hash === '#/consumos' && !document.querySelector('.cpv-veu')), 'Esc fecha o comprovante e volta para a lista');
  await ir('#/consumos'); await ir('#/consumos/c1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  await page.evaluate(() => JBNAV.voltar()); await espera(600);
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu') && location.hash !== '#/consumos/c1'), 'o botão Voltar do navegador fecha o comprovante');

  console.log('Imprimir, PDF e voltar ao comprovante');
  await ir('#/consumos'); await ir('#/consumos/c1'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  await page.click('[data-cpv-doc]'); await page.waitForSelector('#fvdDoc', { timeout: 8000 });
  const dc = await page.evaluate(() => ({ hash: location.hash, painel: !!document.querySelector('.cpv-veu'), cupom: !!document.querySelector('#fvdDoc.cupom') }));
  ok(dc.hash === '#/documento' && !dc.painel && dc.cupom, '"Cupom / A4" abre o documento completo (cupom 80/58 mm ou A4)');
  await page.click('.fv-topo a.btn'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  ok(await page.evaluate(() => location.hash === '#/consumos/c1'), '"Voltar" do documento reabre o comprovante do mesmo lançamento');

  console.log('Cadastros abrem direto');
  await ir('#/locais/l_cam'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 });
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu') && !!document.querySelector('#camada [data-acao="salvar"]')), 'cadastro de veículo abre direto no formulário');
  await page.evaluate(() => fecharRota(true)); await espera(400);
  await ir('#/funcionarios/f1'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu')), 'ficha do funcionário abre direto no formulário');
  await page.evaluate(() => fecharRota(true)); await espera(400);

  console.log('Setor Pessoal (lançamento do DP)');
  await page.evaluate(() => { DATA.horasExtras.push({ id: 'he1', funcionarioId: 'f1', data: '2026-11-12', horas: 2, tipo: 'Hora extra 50%', obs: 'Teste do comprovante', criadoEm: '2026-11-12T20:00:00.000Z', criadoPor: 'u_DONO' }); });
  await ir('#/horasExtras/he1'); await espera(800);
  p = await painel();
  ok(p && /Funcion[áa]rio Exemplo Um/.test(p.t) && p.botoes.includes('Ver lançamento'), 'lançamento do Setor Pessoal também abre o comprovante primeiro' + (p ? '' : ' (não abriu)'));
  await tela('4-comprovante-dp');
  if (p) { await page.keyboard.press('Escape'); await espera(400); }
  await page.evaluate(() => { DATA.ferias.push({ id: 'fe1', funcionarioId: 'f1', inicio: '2026-12-01', dias: 30, fim: '2007-01-01', criadoEm: '2026-11-12T20:00:00.000Z', criadoPor: 'u_DONO' }); DATA.almItens.push({ id: 'ai1', nome: 'Rolamento Teste', categoria: 'Peças', unidade: 'un', data: '2026-11-10', ativo: true, criadoEm: '2026-11-10T12:00:00.000Z' }); });
  await ir('#/ferias/fe1'); await espera(800);
  p = await painel();
  ok(p && /F[ÉE]RIAS/i.test(p.t) && p.botoes.includes('Ver lançamento'), 'férias (evento do Setor Pessoal, sem campo "data") também abrem o comprovante primeiro' + (p ? '' : ' (não abriu)'));
  await tela('4b-comprovante-ferias');
  if (p) { await page.keyboard.press('Escape'); await espera(400); }
  await ir('#/almItens/ai1'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu') && !!document.querySelector('#camada [data-acao="salvar"]')), 'item do almoxarifado (cadastro com data de cadastro) abre direto no formulário');
  await page.evaluate(() => fecharRota(true)); await espera(400);

  console.log('Menu de três pontos da lista');
  await ir('#/horasExtras'); await page.waitForSelector('#corpoLista tbody tr[data-lc] .jbl-m', { timeout: 10000 });
  await page.click('#corpoLista tbody tr[data-lc] .jbl-m');
  await page.click('.dc-pop button:has-text("Editar")'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu') && !!document.querySelector('#camada [data-acao="salvar"]')), 'menu de três pontos › Editar abre direto o formulário, editável');
  await page.evaluate(() => fecharRota(true)); await espera(500);
  await page.waitForSelector('#corpoLista tbody tr[data-lc] .jbl-m', { timeout: 10000 });
  await page.click('#corpoLista tbody tr[data-lc] .jbl-m');
  await page.click('.dc-pop button:has-text("Visualizar")'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  p = await painel();
  ok(p && p.botoes.includes('Ver lançamento') && p.botoes.includes('Editar') && !(await page.$('#camada .gaveta')), 'menu de três pontos › Visualizar abre o comprovante (e não o formulário)');
  await page.keyboard.press('Escape'); await espera(400);
  await page.click('#corpoLista tbody tr[data-lc] .jbl-m');
  const exc = await page.evaluate(() => !![...document.querySelectorAll('.dc-pop button')].find((b) => /Excluir/.test(b.innerText)));
  if (exc) { await page.click('.dc-pop button.perigo'); await page.waitForSelector('.veu .modal [data-r="0"]', { timeout: 8000 }); ok(/Tem certeza/.test(await page.textContent('.veu .modal')), 'menu de três pontos › Excluir pede a confirmação de sempre (e cancelar não apaga)'); await page.click('.veu .modal [data-r="0"]'); await espera(500); await page.evaluate(() => { if (GAV) fecharRota(true); }); await espera(400); }
  else await page.keyboard.press('Escape');

  console.log('Movimentações');
  await ir('#/movCombustivel'); await page.waitForSelector('tr.mv-ln[data-mv], tr[data-mv]', { timeout: 8000 });
  await page.click('tr[data-mv] td:nth-child(2)'); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  p = await painel();
  ok(p && /MOVIMENTA/i.test(p.t) && p.botoes.includes('Ver lançamento'), 'tocar numa movimentação abre o comprovante da movimentação, com Ver lançamento');
  await tela('5-comprovante-movimentacao');
  await page.click('[data-cpv-ver]'); await page.waitForSelector('#camada .gaveta', { timeout: 8000 }); await espera(300);
  ok(await page.evaluate(() => /#\/consumos\/c1/.test(location.hash) && !document.querySelector('#camada [data-acao="salvar"]')), '"Ver lançamento" da movimentação abre o lançamento de origem, só para leitura');
  await page.evaluate(() => fecharRota(true)); await espera(400);

  console.log('Financeiro: compromisso');
  await ir('#/fpagar'); await page.waitForSelector('tr[data-oref]', { timeout: 8000 });
  await page.evaluate(() => { const tds = [...document.querySelectorAll('tr[data-oref] td')].filter((t) => t.offsetParent); console.log('   células visíveis:', tds.map((t) => (t.dataset.l || '?') + '=' + t.textContent.trim().slice(0, 18)).join(' | ')); });
  await page.locator('tr[data-oref]').first().click({ position: { x: 60, y: 20 } }); await page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 });
  p = await painel();
  ok(p && /COMPROMISSO/i.test(p.t) && p.t.includes('R$ 1.500,00') && p.t.includes('Concessionária Exemplo'), 'tocar num compromisso abre o comprovante dele (valor, beneficiário)');
  await tela('6-comprovante-compromisso');
  await page.click('[data-cpv-ver]'); await espera(700);
  ok(await page.evaluate(() => !document.querySelector('.cpv-veu') && !!GAV && GAV.mod === '_fin'), '"Ver lançamento" abre a janela do compromisso');
  await page.evaluate(() => fecharRota(true)); await espera(400);

  console.log('Segurança');
  ok((await foto()) === antes, 'abrir, ver e fechar o comprovante não alterou nenhum registro nem o histórico');
  ok(erros.length === 0, 'nenhum erro de página' + (erros.length ? ': ' + erros.join(' | ') : ''));
} catch (e) { falhas++; console.error('  ✘ erro no teste:', e && e.message); }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} conferência(s) falharam.` : '\nTudo certo: comprovante primeiro (V214).');
process.exit(falhas ? 1 : 0);
