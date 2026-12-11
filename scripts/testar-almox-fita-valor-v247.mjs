#!/usr/bin/env node
// Teste de ponta a ponta da V247 (11/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   Produto cujo valor é só o de REFERÊNCIA (estimativa/pesquisa, sem compra com preço) não era "sem valor"; por isso a ficha não tinha
//   o botão "Pôr valor" e não dava para pôr o preço certo (caso da Fita PET: R$ 150 de pesquisa × 100 rolos = R$ 15.000).
//   1. ficha com valor só de referência: botão "Corrigir valor" e aviso "(referência)"
//   2. produto sem nenhum valor continua com "Pôr valor"; produto com compra lançada com preço não ganha nenhum dos dois
//   3. "Corrigir valor" abre com o valor de hoje já preenchido e a explicação; salvar grava o preço novo, o valor do estoque muda
//      e a fonte antiga ("pesquisa na internet") deixa de valer
// Uso: node scripts/construir.mjs && node scripts/testar-almox-fita-valor-v247.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const foto = { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 };
const base0 = { jbt: 'item', foto, unidade: 'rolo', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' };
const reg = {
  /* valor só de referência: pesquisa na internet, sem compra com preço */
  i_fita: { ...base0, id: 'i_fita', codigo: 'MAT-902', nome: 'Fita PET para arquear paletes teste', marca: 'Marca Teste', categoria: 'Material de produção', custoRef: 150, custoRefFonte: 'Pesquisa de preço na internet (teste)' },
  /* nenhum valor */
  i_crepe: { ...base0, id: 'i_crepe', codigo: 'PEC-902', nome: 'Fita crepe teste', categoria: 'Peças e manutenção' },
  /* compra lançada com preço: o valor vem da compra */
  i_comp: { ...base0, id: 'i_comp', codigo: 'PEC-903', nome: 'Fita de compra teste', categoria: 'Peças e manutenção', custoRef: 99 },
  aj1: { id: 'aj1', jbt: 'ajuste', itemId: 'i_fita', tipo: 'entrada', qtd: 100, data: hoje, motivo: 'Contagem pelo cadastro por foto', criadoEm: '2026-11-01T09:00:00.000Z' },
  aj2: { id: 'aj2', jbt: 'ajuste', itemId: 'i_crepe', tipo: 'entrada', qtd: 5, data: hoje, motivo: 'Saldo inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z' },
  fo1: { id: 'fo1', jbt: 'fornecedor', nome: 'Fornecedor Teste', ativo: true, criadoEm: '2026-11-01T09:00:00.000Z' },
  en1: { id: 'en1', jbt: 'entrada', data: hoje, fornecedorId: 'fo1', nota: '1', itens: [{ itemId: 'i_comp', qtd: 10, preco: 20 }], frete: 0, total: 200, forma: 'vista', parcelas: [], criadoEm: '2026-11-01T09:00:00.000Z' },
};
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const grupos = {};
Object.values(reg).forEach((r) => { const k = mes + '-s' + (hashTxt(r.id) % 6); (grupos[k] = grupos[k] || { chave: k, items: {} }).items[r.id] = r; });
const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }]];
Object.entries(grupos).forEach(([k, d]) => docs.push(['alm', k, d]));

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
try {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.almItens.length === 3 && DATA.almEntradas.length === 1, null, { timeout: 30000 });
  const foto = (n) => page.screenshot({ path: join(OUT, 'fita-valor-v247-' + n + '.png') });
  const abrir = async (id) => { await page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove())); await page.evaluate((id) => ALMOX_V52.abrirProduto(id), id); await page.waitForSelector('.veu .modal .apr-fi', { timeout: 8000 }); await page.waitForTimeout(300); };
  const botoes = () => page.evaluate(() => [...document.querySelectorAll('.veu .modal .apr-fi-ac button, .veu .modal .apr-fi-ac label.btn')].map((b) => b.innerText.trim()).filter(Boolean));
  const texto = () => page.evaluate(() => (document.querySelector('.veu .modal') || document.body).innerText);
  const item = (id) => page.evaluate((id) => { const i = DATA.almItens.find((x) => x.id === id); const e = ALMOX_V52.estI(id); return { custoRef: i.custoRef, fonte: i.custoRefFonte || '', cm: e.cm, valor: e.valor }; }, id);

  console.log('1. Valor só de referência: a ficha oferece "Corrigir valor"');
  await abrir('i_fita');
  const b1 = await botoes(); const t1 = await texto();
  ok(b1.includes('Corrigir valor'), 'a ficha da fita tem o botão "Corrigir valor" (botões: ' + b1.join(', ') + ')');
  ok(!b1.includes('Pôr valor'), 'não mostra "Pôr valor" (o produto não está sem valor)');
  ok(/R\$\s*150,00\s*\(referência\)/.test(t1) && /R\$\s*15\.000,00\s*\(referência\)/.test(t1), 'avisa que R$ 150,00 e R$ 15.000,00 são valores de referência');
  await foto('1-ficha-fita');

  console.log('2. Sem valor: "Pôr valor"; com compra lançada: nenhum dos dois');
  await abrir('i_crepe');
  const b2 = await botoes(); const t2 = await texto();
  ok(b2.includes('Pôr valor') && !b2.includes('Corrigir valor'), 'produto sem nenhum valor continua com "Pôr valor"');
  ok(!/\(referência\)/.test(t2), 'e sem o aviso de referência');
  await abrir('i_comp');
  const b3 = await botoes(); const t3 = await texto();
  ok(!b3.includes('Pôr valor') && !b3.includes('Corrigir valor'), 'produto com compra lançada com preço não ganha botão de valor (o valor vem da compra)');
  ok(/R\$\s*20,00/.test(t3) && !/\(referência\)/.test(t3), 'mostra o custo da compra (R$ 20,00), sem o aviso de referência');

  console.log('3. Corrigir o valor da fita');
  await abrir('i_fita');
  await page.locator('.veu .modal [data-f="valor"]').click();
  await page.waitForSelector('[data-vl]', { timeout: 8000 }); await page.waitForTimeout(300);
  const t4 = await texto(); const v0 = await page.inputValue('[data-vl]');
  ok(/Corrigir o valor · Fita PET/.test(t4), 'a janela se chama "Corrigir o valor · Fita PET…"');
  ok(v0 === '150,00', `já vem o valor de hoje preenchido (R$ 150,00; veio "${v0}")`);
  ok(/valor de referência: Pesquisa de preço na internet \(teste\)/.test(t4) && /não é preço de compra/.test(t4), 'explica que é valor de referência de pesquisa, não preço de compra');
  await foto('2-corrigir');
  await page.fill('[data-vl]', '92,50');
  await page.waitForTimeout(900);
  await page.locator('.veu [data-ok]').last().click();
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.id === 'i_fita'); return i && +i.custoRef === 92.5; }, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const f = await item('i_fita');
  ok(f.custoRef === 92.5 && f.cm === 92.5, 'o preço novo (R$ 92,50) foi gravado e é o custo do produto');
  ok(f.valor === 9250, `o valor do estoque passou para R$ 9.250,00 (100 × R$ 92,50; deu ${f.valor})`);
  ok(/^Valor informado no estoque em /.test(f.fonte), 'a fonte antiga ("pesquisa na internet") deixou de valer: "' + f.fonte + '"');
  await abrir('i_fita');
  const t5 = await texto();
  ok(/R\$\s*92,50/.test(t5) && !/R\$\s*150,00/.test(t5), 'a ficha mostra o preço novo');
  await foto('3-depois');

  console.log('4. "Pôr valor" do produto sem valor segue funcionando');
  await abrir('i_crepe');
  await page.locator('.veu .modal [data-f="valor"]').click();
  await page.waitForSelector('[data-vl]', { timeout: 8000 }); await page.waitForTimeout(300);
  ok((await page.inputValue('[data-vl]')) === '', 'o campo vem vazio');
  await page.fill('[data-vl]', '7,00'); await page.waitForTimeout(900);
  await page.locator('.veu [data-ok]').last().click();
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.id === 'i_crepe'); return i && +i.custoRef === 7; }, null, { timeout: 10000 });
  ok((await item('i_crepe')).custoRef === 7, 'o valor R$ 7,00 foi gravado');

  ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { console.error(e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
