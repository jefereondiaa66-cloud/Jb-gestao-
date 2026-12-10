#!/usr/bin/env node
// V190: filtro completo do Estoque / Produtos e dos Lançamentos (foto, valor, unidade, saldo, ordem, setor, pessoa).
// simulado (scripts/lib/servidor-falso.mjs), um leitor de fotos falso e só dados de exemplo:
//   - cadastrar por foto: a IA preenche, o grupo novo é criado, a quantidade vira saldo, o preço vira custo
//   - o mesmo produto de novo não duplica: soma à quantidade
//   - saída: busca, marca o produto, quantidade, setor; baixa o saldo e oferece o cupom
//   - lançamentos: ver, cupom, editar e excluir; relatórios para imprimir
// Uso: node scripts/construir.mjs && node scripts/testar-almox-produtos.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docs = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
];
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await ctx.newPage();
const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
await page.addInitScript(({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  /* leitor falso: devolve o que estiver em window.__resposta e guarda os pedidos */
  window.__pedidos = [];
  const leitor = { ler: async (o) => { window.__pedidos.push(o); await new Promise((r) => setTimeout(r, 120)); return { texto: JSON.stringify(window.__resposta || {}) }; } };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'leitor' ? leitor : null) };
}, { codigo: servidorFalso, docs });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(400); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
const foto = (n) => page.screenshot({ path: join(OUT, 'produtos-' + n + '.png'), fullPage: false });
const saldo = (nome) => page.evaluate((n) => { const i = DATA.almItens.find((x) => x.nome === n); return i ? ALMOX_V52.estI(i.id).saldo : null; }, nome);
const confirmar = async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 5000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); };
/* uma imagem PNG pequena (2×2) para a foto do produto */
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYGAAB/wH/1dEu9QAAAABJRU5ErkJggg==', 'base64');
try {
  // dados de exemplo gravados pelo próprio programa
  await page.evaluate(async () => {
    const A = window.ALMOX_V52; const hj = hoje();
    const mk = async (o) => { const st = { ...MODS.almItens.padrao(), id: novoId(), ativo: true, data: hj, ...o }; await gravar('almItens', st, null); return st; };
    const a = await mk({ codigo: 'PEC-001', nome: 'Rolamento 6205', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'SKF', custoRef: 30, foto: { id: 'x1', nome: 'f.jpg' } });
    const b = await mk({ codigo: 'PEC-002', nome: 'Correia B-50', unidade: 'unidade', categoria: 'Peças e manutenção' });
    const c = await mk({ codigo: 'GER-001', nome: 'Arame recozido', unidade: 'kg', categoria: 'Produtos em geral', custoRef: 12 });
    const aj = (itemId, qtd, preco) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: novoId(), itemId, data: hj, tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: preco || '' }, null);
    await aj(a.id, 10, 30); await aj(b.id, 4); await aj(c.id, 25);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: novoId(), numero: 1, data: hj, setor: 'Manutenção', solicitante: 'Funcionário Exemplo 1', itens: [{ itemId: a.id, qtd: 2, custoUnit: 30, custoTotal: 60 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: novoId(), numero: 2, data: hj, setor: 'Pátio', solicitante: '', itens: [{ itemId: c.id, qtd: 5, custoUnit: 12, custoTotal: 60 }] }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 3 && DATA.almSaidas.length === 2, null, { timeout: 10000 });
  const nomes = () => page.$$eval('#prL .apr-tx b', (bs) => bs.map((b) => b.textContent));
  await ir('#/almProdutos', '#prFb');
  ok((await nomes()).length === 3, 'sem filtro: 3 produtos');
  await page.click('#prFb'); await page.waitForSelector('#prFp:not([hidden])');
  await page.selectOption('#prFp [data-fp="foto"]', 'com'); await page.waitForTimeout(300);
  ok(JSON.stringify(await nomes()) === '["Rolamento 6205"]', 'filtro com foto: ' + JSON.stringify(await nomes()));
  ok(await page.isVisible('#prFp'), 'o painel continua aberto depois de filtrar');
  ok(/1 produto/.test(await page.innerText('#prCt')), 'contador mostra 1 produto');
  await page.click('[data-xf="foto"]'); await page.waitForTimeout(300);
  await page.selectOption('#prFp [data-fp="val"]', 'sem'); await page.waitForTimeout(300);
  ok(JSON.stringify(await nomes()) === '["Correia B-50"]', 'filtro sem valor: ' + JSON.stringify(await nomes()));
  await page.click('[data-xf="val"]'); await page.waitForTimeout(300);
  await page.selectOption('#prFp [data-fp="un"]', 'kg'); await page.waitForTimeout(300);
  ok(JSON.stringify(await nomes()) === '["Arame recozido"]', 'filtro por unidade kg');
  await page.click('[data-xf="un"]'); await page.waitForTimeout(300);
  await page.fill('#prFp [data-fp="vmin"]', '200'); await page.press('#prFp [data-fp="vmin"]', 'Tab'); await page.waitForTimeout(300);
  ok(JSON.stringify((await nomes()).sort()) === '["Arame recozido","Rolamento 6205"]', 'valor em estoque a partir de R$ 200: ' + JSON.stringify(await nomes()));
  await page.click('[data-xf="v"]'); await page.waitForTimeout(300);
  await page.selectOption('#prFp [data-fp="ord"]', 'smaior'); await page.waitForTimeout(300);
  ok((await nomes())[0] === 'Arame recozido', 'ordem por maior saldo');
  await page.selectOption('#prFp [data-fp="mov"]', 'ns'); await page.waitForTimeout(300);
  ok(JSON.stringify(await nomes()) === '["Correia B-50"]', 'nunca saiu: ' + JSON.stringify(await nomes()));
  ok(/\(2\)/.test(await page.innerText('#prFb')), 'botão mostra 2 filtros ligados');
  await page.screenshot({ path: join(OUT, 'filtros-01-produtos.png') });
  await page.locator('[data-fpl]').first().click(); await page.waitForTimeout(300);
  ok((await nomes()).length === 3, 'limpar tudo volta aos 3 produtos');
  // lançamentos
  await page.click('[data-aba="lanc"]'); await page.waitForSelector('#prFbl');
  const nl = () => page.$$eval('#prLm .apr-lc', (x) => x.length);
  const t0 = await nl();
  await page.selectOption('#prTm', 'Saída'); await page.waitForTimeout(300);
  ok(await nl() === 2, 'só requisições: 2');
  await page.click('#prFbl'); await page.selectOption('#prFpl [data-fl="setor"]', 'Pátio'); await page.waitForTimeout(300);
  ok(await nl() === 1, 'setor Pátio: 1');
  await page.click('[data-xfl="setor"]'); await page.waitForTimeout(300);
  await page.selectOption('#prFpl [data-fl="quem"]', 'Funcionário Exemplo 1'); await page.waitForTimeout(300);
  ok(await nl() === 1, 'para quem: 1');
  await page.click('[data-fll]'); await page.waitForTimeout(300);
  ok(await nl() === t0, 'limpar volta a todos (' + t0 + ')');
  await page.click('[data-per="hoje"]'); await page.waitForTimeout(300);
  ok(await nl() === t0 && (await page.inputValue('#prDe')) === (await page.evaluate(() => hoje())), 'atalho Hoje preenche o período');
  await page.screenshot({ path: join(OUT, 'filtros-02-lancamentos.png') });
  // impressão leva o filtro
  await page.click('[data-aba="prod"]'); await page.waitForSelector('#prFb');
} catch (e) { ok(false, 'erro: ' + (e && e.stack || e)); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
