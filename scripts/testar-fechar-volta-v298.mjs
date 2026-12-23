#!/usr/bin/env node
// V298: fechar o comprovante (X e Esc) devolve a pessoa à tela de onde ela abriu: painel do setor, janela "Vendas de hoje" ou lista.
// Também: a janela "Vendas de hoje" mostra o nome do cliente e o valor dos cartões não quebra no meio. Só dados de exemplo.
// Uso: node scripts/construir.mjs && node scripts/testar-fechar-volta-v298.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(readFileSync(join(RAIZ, 'saida/claude.html'))); });
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(); let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
for (const [nome, width, height] of [['computador', 1366, 768], ['celular', 390, 844]]) {
  console.log('\n' + nome);
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage(); const erros = []; page.on('pageerror', (e) => erros.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.addInitScript(({ codigo }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: ['u_DONO'] }); srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true });
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (i) => Object.fromEntries(i.map((x) => [x, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso });
  await page.goto(`http://127.0.0.1:${http.address().port}/`);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const R = { criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, D = hoje();
    await gravar('produtos', { id: 'pT', nome: 'Tijolo Exemplo', setor: 'vendas', unidade: 'milheiro', situacao: 'Ativo', ...R }, null);
    await gravar('produtos', { id: 'pL', nome: 'Lenha', setor: 'lenha', unidade: 'm³', situacao: 'Ativo', ...R }, null);
    await gravar('fornecedores', { id: 'fo', nome: 'Fornecedor Exemplo', setor: 'lenha', situacao: 'Ativo', tipoPessoa: 'Física', ...R }, null);
    const b = { data: D, hora: '09:00', desconto: 0, frete: 0, outros: 0, status: 'Concluída', condicao: 'À vista', forma: 'PIX', vencimento: D, pagamentos: [], responsavel: 'u_DONO', obs: '', fiscal: { status: 'Pendente' }, ...R };
    const it = (id, n, v, u) => [{ produtoId: id, nome: n, tipo: 'produto', unidade: u, qtd: 1, preco: v, total: v, baixaEstoque: false }];
    await gravar('vendas', { ...b, id: 'v1', numero: 90, setor: 'vendas', cliente: { nome: 'Cliente Exemplo' }, vendedorNome: 'Vendedor', itens: it('pT', 'Tijolo Exemplo', 1573600, 'milheiro'), subtotal: 1573600, total: 1573600 }, null);
    await gravar('compras', { ...b, id: 'c1', numero: 12, tipoOp: 'compra', setor: 'lenha', fornecedorId: 'fo', fornecedor: { nome: 'Fornecedor Exemplo' }, itens: it('pL', 'Lenha', 900, 'm³'), subtotal: 900, total: 900 }, null);
  });
  await page.waitForTimeout(700);
  const ir = async (h) => { await page.evaluate((x) => JBNAV.ir(x), h); await page.waitForTimeout(900); };
  const hash = () => page.evaluate(() => location.hash);
  const abre = async (href) => { await page.locator(`#conteudo a[href="${href}"]`).locator('visible=true').first().click(); await page.waitForSelector('.cpv-veu', { timeout: 8000 }); await page.waitForTimeout(300); };
  for (const [setor, href, lista, linha] of [['#/setor-vendas', '#/venda/v1', '#/vendas', 'v1'], ['#/setor-lenha', '#/compra/c1', '#/compras', 'c1']]) {
    await ir(setor); await abre(href); await page.click('[data-cpv-x]'); await page.waitForTimeout(700); ok(await hash() === setor, `${setor}: o X volta para o painel (${await hash()})`);
    await abre(href); await page.keyboard.press('Escape'); await page.waitForTimeout(700); ok(await hash() === setor, `${setor}: Esc volta para o painel (${await hash()})`);
    await ir(lista); await page.locator(`#conteudo tr[data-id="${linha}"]`).first().click(); await page.waitForSelector('.cpv-veu', { timeout: 8000 }); await page.click('[data-cpv-x]'); await page.waitForTimeout(700); ok(await hash() === lista, `aberto pela lista, volta para a lista (${await hash()})`);
  }
  // V301: os tipos de lançamento de todos os setores, abertos a partir de um painel, voltam para ele
  const R = await page.evaluate(async () => {
    const esp = (ms) => new Promise((r) => setTimeout(r, ms)), de = '#/setor-lenha', ruim = []; let n = 0;
    for (const m of Object.keys(MODS)) {
      if (!Array.isArray(DATA[m])) continue; let id = (DATA[m][0] || {}).id;
      if (!id) { id = 'zz1'; let p = {}; try { p = MODS[m].padrao() || {}; } catch (e) { /* sem padrão */ } DATA[m].push({ ...p, id, data: hoje(), inicio: hoje(), fim: hoje(), criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }); }
      JBNAV.ir(de); await esp(250); JBNAV.ir('#/' + m + '/' + id); await esp(450);
      const c = document.querySelector('.cpv-veu'), g = document.querySelector('#camada .gaveta'); if (location.hash === de) continue;
      n++; if (!c && !g) JBNAV.voltar(); else if (c) document.querySelector('[data-cpv-x]').click(); else fecharRota(true); await esp(450);
      if (location.hash !== de) { ruim.push(m + ' -> ' + location.hash); JBNAV.ir('#/setores'); await esp(250); }
    }
    return { n, ruim };
  });
  ok(R.n > 60 && !R.ruim.length, `${R.n} tipos de lançamento voltam para o painel de origem ${R.ruim.join(', ')}`);
  await ir('#/setor-vendas'); const cab = await page.evaluate(() => [...document.querySelectorAll('#conteudo .hero .kpi .v')].filter((e) => e.offsetWidth).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return { t: e.textContent, n: new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size, fora: g.getBoundingClientRect().width > e.clientWidth + 1 }; }));
  ok(cab.length > 3 && cab.every((x) => x.n === 1 && !x.fora), 'valores dos cartões numa linha só, sem passar da borda');
  await page.evaluate(() => document.documentElement.classList.add('vis-vc')); await page.locator('#conteudo a[data-vk="dia"]').locator('visible=true').first().click(); await page.waitForSelector('.alh-modal'); const tx = await page.innerText('.alh-modal');
  ok(/Cliente Exemplo/.test(tx) && !/Consumidor final/.test(tx), 'a janela "Vendas de hoje" mostra o nome do cliente');
  await page.click('.alh-modal a[href="#/venda/v1"]'); await page.waitForSelector('.cpv-veu'); await page.waitForTimeout(400); await page.click('[data-cpv-x]'); await page.waitForTimeout(700); ok(await hash() === '#/setor-vendas', 'aberto pela janela "Vendas de hoje", o X volta para o painel');
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
}
await browser.close(); http.close(); console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
