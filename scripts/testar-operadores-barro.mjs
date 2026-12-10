#!/usr/bin/env node
// Teste de ponta a ponta da V234 (Operadores das máquinas da extração), no navegador, com o programa REAL (saida/claude.html)
// e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca nos dados reais.
// Pedido do Jeferson (09/12/2026): "tem que colocar também um operador, que é o da retro… igual você fez com o das caçambas".
// Uso: node scripts/construir.mjs && node scripts/testar-operadores-barro.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['barro', hoje.slice(0, 7) + '-s0', { chave: hoje.slice(0, 7) + '-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: hoje, mostrarExtracao: true, tonCarrada: 19, valorCarrada: 150, moModo: 'hora', moHora: 0, moDiaria: 0, maquinas: {}, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: hoje, nome: 'Jazida Teste', ativo: true, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: hoje, nome: 'Motorista Teste', tipo: 'Terceirizado', formaPag: 'Por carrada', ativo: true, ...R },
    /* um lançamento ANTIGO, com o operador só como texto (sem id) */
    e0: { id: 'e0', jbt: 'ext', data: hoje, jazidaId: 'jz1', responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, outros: [], ...R,
      carradas: [], maquinas: [{ mid: 'm0', localId: 'l_retro', operador: 'Operador Teste', horIni: 10, horFim: 16, horas: 6, litrosAuto: false, tanque: false, litros: 0, precoLitro: 0, propriedade: 'Arrendada', manutHora: 0, deprecHora: 0, aluguelHora: 0, valorHora: 0 }] } } }],
  ['locais', 'l_retro', { id: 'l_retro', setor: 'combustivel', nome: 'Retro Teste', tipo: 'Retroescavadeira', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Arrendada', responsavel: 'Responsavel Antigo' }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Máquina', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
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
  const ctx = await browser.newContext({ viewport: { width: largura || 1280, height: 1600 } });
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
      ir: async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); },
      txt: () => (document.getElementById('svCorpo') || document.body).textContent.replace(/\s+/g, ' '),
      abas: () => [...document.querySelectorAll('#conteudo .sv-abas a span')].map((s) => s.textContent.trim()),
      gravados: (tipo) => { const o = []; __srv.estado.docs.forEach((d) => { if (d.colecao === 'barro') Object.values((d.dados && d.dados.items) || {}).forEach((x) => { if (x && x.jbt === tipo) o.push(x); }); }); return o; },
    };
  });
  return { ctx, page, erros };
}
const semErros = (erros) => { const rel = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e)); ok(rel.length === 0, rel.length ? 'erros de JavaScript: ' + rel.slice(0, 3).join(' | ') : 'sem erros de JavaScript'); };
const esp = (page, ms) => page.waitForTimeout(ms || 600);
const sim = async (page) => { const b = page.locator('.veu button[data-r="1"]'); let n = 0; while (await b.count() && n++ < 3) { await b.first().click(); await page.waitForTimeout(450); } };

try {
  const A = await abrir();
  const { page, erros } = A;

  console.log('1. Painel e aba');
  { const a = await page.evaluate(async () => { await T.ir('#/barroExtracao'); return { links: [...document.querySelectorAll('#svCorpo a')].map((x) => x.getAttribute('href')), abas: T.abas(), txt: T.txt() }; });
    ok(a.links.includes('#/barroOp'), 'em "Cadastros da extração" aparece Operadores');
    ok(/Operadores\s*0 ativo/.test(a.txt), 'o cartão diz 0 ativo(s) antes de cadastrar');
    ok(a.abas.includes('Operadores'), 'aba Operadores dentro da Extração (' + a.abas.join(' | ') + ')'); }

  console.log('2. Cadastrar o operador da retro');
  { await page.evaluate(() => T.ir('#/barroOp')); await esp(page, 500);
    ok(/Operadores de máquina/.test(await page.evaluate(() => T.txt())), 'a tela Operadores de máquina abre');
    await page.evaluate(() => T.ir('#/barroOp/novo')); await esp(page, 700);
    const campos = await page.evaluate(() => [...document.querySelectorAll('.veu label, .modal label, form label')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean));
    ok(['Nome', 'CPF', 'Telefone', 'Chave PIX', 'Tipo', 'Máquina padrão', 'Situação'].every((c) => campos.some((x) => x.startsWith(c))), 'campos do cadastro: ' + campos.slice(0, 9).join(' | '));
    const nome = page.locator('input[id$="nome"], input[name="nome"], [data-k="nome"]').first();
    if (await nome.count()) await nome.fill('Operador Retro Teste'); else await page.getByLabel(/^Nome/).first().fill('Operador Retro Teste');
    const maq = page.getByLabel(/Máquina padrão/).first(); await maq.selectOption({ label: 'Retro Teste · arrendada' }).catch(async () => { await maq.selectOption({ index: 1 }); });
    const salvar = page.getByRole('button', { name: /^Salvar/ }).first(); await salvar.click(); await esp(page, 900);
    const g = await page.evaluate(() => T.gravados('operador'));
    ok(g.length === 1 && g[0].nome === 'Operador Retro Teste' && g[0].maquinaId === 'l_retro' && g[0].tipo === 'Terceirizado' && g[0].ativo === true, 'gravou 1 operador Terceirizado, ativo, ligado à retro: ' + JSON.stringify(g.map((x) => [x.nome, x.tipo, x.maquinaId]))); }

  console.log('3. Repetido é recusado');
  { await page.evaluate(() => T.ir('#/barroOp/novo')); await esp(page, 700);
    await page.getByLabel(/^Nome/).first().fill('operador retro teste'); await page.getByRole('button', { name: /^Salvar/ }).first().click(); await esp(page, 700);
    const g = await page.evaluate(() => T.gravados('operador').length);
    ok(g === 1, 'nome repetido (sem acento e minúsculo) não cria outro operador (' + g + ')');
    const erroTela = await page.evaluate(() => (document.querySelector('.veu') || document.body).textContent.replace(/\s+/g, ' '));
    ok(/Já existe operador com este nome/.test(erroTela), 'a tela avisa: Já existe operador com este nome');
    const fechar = page.locator('.veu').getByRole('button', { name: /Cancelar|Fechar|Voltar/ }).first();
    if (await fechar.count()) await fechar.click(); else await page.keyboard.press('Escape');
    await esp(page, 400);
    const descartar = page.locator('.veu').getByRole('button', { name: /Descartar/ }).first();
    if (await descartar.count()) await descartar.click();
    await esp(page, 500); }

  console.log('4. Lista, painel e máquinas');
  { const a = await page.evaluate(async () => { await T.ir('#/barroOp'); const lista = T.txt(); await T.ir('#/barroExtracao'); const painel = T.txt(); await T.ir('#/barroMaq'); return { lista, painel, maq: T.txt() }; });
    ok(/Operador Retro Teste/.test(a.lista) && /Retro Teste/.test(a.lista) && /Terceirizado/.test(a.lista), 'a lista mostra nome, tipo e máquina');
    ok(/Operadores\s*1 ativo/.test(a.painel), 'o painel diz 1 ativo(s)');
    ok(/operador Operador Retro Teste/.test(a.maq), 'Máquinas e hora-máquina mostra o operador embaixo da retro'); }

  console.log('5. Lançamento da extração escolhe o operador cadastrado');
  { await page.evaluate(() => T.ir('#/barroExt/nova')); await esp(page, 700);
    await page.locator('#xAddM').click(); await esp(page, 400);
    await page.locator('select[data-mm="localId"]').first().selectOption('l_retro'); await esp(page, 500);
    const sel = page.locator('select[data-mo="operadorId"]').first();
    ok(await sel.count() === 1, 'a coluna Operador virou uma lista de cadastrados');
    const v = await sel.inputValue(); const nomeSel = await sel.evaluate((s) => s.options[s.selectedIndex].textContent);
    ok(nomeSel === 'Operador Retro Teste', 'ao escolher a retro, o operador dela já vem escolhido (' + nomeSel + ')');
    ok(await page.locator('a#xNovoOp').count() === 1, 'botão Cadastrar operador ao lado de Adicionar máquina');
    await page.locator('input[data-mm="horIni"]').first().fill('20'); await page.locator('input[data-mm="horFim"]').first().fill('25');
    await page.locator('#xJaz').selectOption('jz1');
    await page.locator('select[data-cc="motoristaId"]').first().selectOption('mt1');
    await page.locator('input[data-cc="qtd"]').first().fill('2');
    await page.locator('#xOk').click(); await esp(page, 600); await sim(page); await esp(page, 900);
    const e = await page.evaluate(() => T.gravados('ext').filter((x) => x.id !== 'e0'));
    const m = e[0] && e[0].maquinas && e[0].maquinas[0];
    ok(!!m && m.operador === 'Operador Retro Teste' && m.operadorId === v, 'gravou a linha da máquina com o nome e o id do operador: ' + JSON.stringify(m && [m.operador, m.operadorId === v])); }

  console.log('6. Lançamento antigo (só o nome digitado) continua aparecendo e conta as horas');
  { const a = await page.evaluate(async () => { await T.ir('#/barroExt/e0'); const t = T.txt(); return t; });
    ok(/Operador Teste/.test(a), 'o comprovante do lançamento antigo mostra o nome digitado na época');
    await page.evaluate(() => T.ir('#/barroExt/e0')); }

  console.log('7. Horas do operador na ficha');
  { await page.evaluate(() => T.ir('#/barroOp')); await esp(page, 500);
    await page.getByText('Operador Retro Teste').first().click(); await esp(page, 700);
    const t = await page.evaluate(() => (document.querySelector('.veu') || document.body).textContent.replace(/\s+/g, ' '));
    ok(/Horas lançadas/.test(t) && /5 h/.test(t), 'a ficha do operador mostra as horas lançadas (5 h)'); }

  semErros(erros);
  console.log('8. Celular');
  { const B = await abrir(390);
    const w = await B.page.evaluate(async () => { await T.ir('#/barroOp'); return [document.documentElement.scrollWidth, innerWidth]; });
    ok(w[0] <= w[1] + 1, 'lista de operadores cabe na tela do celular, sem rolar para o lado (' + w.join('/') + ')');
    semErros(B.erros); }
} catch (e) { console.log('  ✘ erro no teste: ' + (e && e.stack || e)); falhas++; }
await browser.close(); http.close();
console.log(`\nOperadores do barro (V234): ${passou} verificação(ões) passaram, ${falhas} falharam.`);
process.exit(falhas ? 1 : 0);
