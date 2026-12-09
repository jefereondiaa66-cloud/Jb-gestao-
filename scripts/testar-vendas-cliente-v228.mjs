#!/usr/bin/env node
// Teste da V228 (09/12/2026, pedido do Jeferson) no navegador, com o banco simulado e só dados de exemplo:
// na Nova venda e no Novo orçamento, o cliente fica num campo só: digita nome ou CPF, a lista filtra,
// toca para escolher, o X apaga e volta a pesquisar; nomes da lista com iniciais maiúsculas.
// Uso: node scripts/construir.mjs && node scripts/testar-vendas-cliente-v228.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['clientes', 'c1', { id: 'c1', codigo: 'C0001', tipoPessoa: 'Física', razao: 'carlos exemplo pf', cpf: '52998224725', cidade: 'PASSAGEM FRANCA', uf: 'MA', situacao: 'Ativo' }],
  ['clientes', 'c2', { id: 'c2', codigo: 'C0002', tipoPessoa: 'Física', razao: 'MARIA TESTE DA SILVA', situacao: 'Ativo' }],
  ['clientes', 'c3', { id: 'c3', codigo: 'C0003', tipoPessoa: 'Jurídica', razao: 'construtora exemplo ltda', cidade: 'são joão dos patos', situacao: 'Ativo' }],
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
try {
  for (const [rotulo, vp] of [['computador', { width: 1280, height: 900 }], ['celular', { width: 390, height: 800 }]]) {
    console.log('— ' + rotulo);
    const ctx = await browser.newContext({ viewport: vp });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
    await page.addInitScript(({ codigo, docs }) => {
      const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
      const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
      const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
      const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries((ids || []).map((i) => [i, { name: i }])) };
      window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
    }, { codigo: servidorFalso, docs });
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.clientes.length >= 3, null, { timeout: 30000 });
    for (const [tela, hash, sel] of [['Nova venda', '#/venda/nova', 'vdCli'], ['Novo orçamento', '#/orcamento/novo', 'cmCli']]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      const temTela = await page.waitForSelector('#' + sel + 'Q', { timeout: 15000 }).then(() => true).catch(() => false);
      if (!temTela) console.log('   tela:', await page.evaluate(() => location.hash + ' | ' + [...document.querySelectorAll('#conteudo [id]')].slice(0, 12).map((e) => e.id).join(',') + ' | ' + ((document.querySelector('#conteudo h1') || {}).textContent || '')));
      ok(temTela, tela + ': campo único de cliente aparece');
      if (!temTela) continue;
      const vis = await page.evaluate((s) => ({ busca: !!document.querySelector('#' + (s === 'vdCli' ? 'vdBusca' : 'cmBusca')).closest('.cmp').hidden, sel: !!document.querySelector('#' + s).closest('.cmp').hidden }), sel);
      ok(vis.busca && vis.sel, tela + ': os dois campos antigos ficam escondidos');
      const q = page.locator('#' + sel + 'Q');
      await q.click(); await q.fill('carl');
      await page.waitForTimeout(200);
      const lista = await page.locator('#' + sel + 'L li').allInnerTexts();
      ok(lista.length === 1 && /Carlos Exemplo PF/.test(lista[0]) && /Passagem Franca/.test(lista[0]), tela + `: "carl" acha só o Carlos, nome padronizado (${JSON.stringify(lista)})`);
      if (rotulo === 'computador' && sel === 'vdCli') await page.screenshot({ path: join(OUT, 'cliente-v228-lista.png') });
      await page.locator('#' + sel + 'L li').first().click();
      await page.waitForTimeout(300);
      const esc = await page.evaluate((s) => ({ v: document.querySelector('#' + s).value, q: document.querySelector('#' + s + 'Q').value, ro: document.querySelector('[data-ucw="' + s + '"]').classList.contains('uc-esc'), x: !document.querySelector('[data-ucw="' + s + '"] [data-ucx]').hidden && document.querySelector('[data-ucw="' + s + '"] [data-ucx]').getBoundingClientRect().width > 40, info: (document.querySelector(s === 'vdCli' ? '#vdCliInfo' : '#cmCliInfo') || {}).innerText || '' }), sel);
      ok(esc.v === 'c1' && esc.q === 'Carlos Exemplo PF' && esc.ro && esc.x, tela + `: escolheu o Carlos e mostra o X (${JSON.stringify(esc)})`);
      ok(/529\.982\.247-25/.test(esc.info), tela + ': dados do cliente aparecem embaixo');
      if (rotulo === 'computador' && sel === 'vdCli') await page.screenshot({ path: join(OUT, 'cliente-v228-escolhido.png') });
      await page.locator('[data-ucw="' + sel + '"] [data-ucx]').click();
      await page.waitForTimeout(300);
      const apag = await page.evaluate((s) => ({ v: document.querySelector('#' + s).value, q: document.querySelector('#' + s + 'Q').value, ro: document.querySelector('[data-ucw="' + s + '"]').classList.contains('uc-esc'), foco: document.activeElement && document.activeElement.id, aberta: !document.querySelector('#' + s + 'L').hidden, n: document.querySelectorAll('#' + s + 'L li').length }), sel);
      ok(apag.v === '' && apag.q === '' && !apag.ro && apag.foco === sel + 'Q' && apag.aberta && apag.n >= 3, tela + `: o X apaga e volta a pesquisar com a lista toda (${JSON.stringify(apag)})`);
      await q.fill('529.982');
      await page.waitForTimeout(200);
      const porCpf = await page.locator('#' + sel + 'L li').allInnerTexts();
      ok(porCpf.length === 1 && /Carlos/.test(porCpf[0]), tela + ': pesquisa pelo CPF com pontos acha o Carlos');
      await q.press('Enter'); await page.waitForTimeout(300);
      ok(await page.evaluate((s) => document.querySelector('#' + s).value === 'c1', sel), tela + ': Enter escolhe o primeiro da lista');
      /* apagar pelo teclado: Backspace com cliente escolhido limpa o nome e volta a pesquisar */
      await q.fill('carl'); await page.waitForTimeout(150); await q.press('Enter'); await page.waitForTimeout(250);
      await q.click(); await q.press('Backspace'); await page.waitForTimeout(250);
      const bs = await page.evaluate((s) => ({ v: document.querySelector('#' + s).value, q: document.querySelector('#' + s + 'Q').value, aberta: !document.querySelector('#' + s + 'L').hidden }), sel);
      ok(bs.v === '' && bs.q === '' && bs.aberta, tela + `: Backspace apaga o cliente escolhido (${JSON.stringify(bs)})`);
      /* digitar por cima do escolhido começa uma pesquisa nova */
      await q.fill('carl'); await page.waitForTimeout(150); await q.press('Enter'); await page.waitForTimeout(250);
      await q.click(); await q.press('m'); await page.waitForTimeout(250);
      const dg = await page.evaluate((s) => ({ v: document.querySelector('#' + s).value, q: document.querySelector('#' + s + 'Q').value, n: [...document.querySelectorAll('#' + s + 'L li')].map((l) => l.innerText.split('\n')[0]) }), sel);
      ok(dg.v === '' && dg.q === 'm' && dg.n.some((t) => /Maria/.test(t)), tela + `: digitar por cima começa pesquisa nova (${JSON.stringify(dg)})`);
      /* selecionar tudo e apagar (como na foto) */
      await q.fill('maria'); await page.waitForTimeout(150); await q.press('Enter'); await page.waitForTimeout(250);
      await q.click(); await q.press('Control+a'); await q.press('Delete'); await page.waitForTimeout(250);
      ok(await page.evaluate((s) => document.querySelector('#' + s).value === '' && document.querySelector('#' + s + 'Q').value === '', sel), tela + ': selecionar tudo e apagar limpa o cliente');
      await q.fill('');
      await q.fill('zzz'); await page.waitForTimeout(200);
      ok(/Nenhum cliente encontrado/.test(await page.locator('#' + sel + 'L').innerText()), tela + ': nada encontrado avisa e indica o cadastro rápido');
      await q.fill('maria'); await page.waitForTimeout(200);
      await page.locator('#' + sel + 'L li').first().click(); await page.waitForTimeout(300);
      ok(await page.evaluate((s) => document.querySelector('#' + s + 'Q').value === 'Maria Teste da Silva', sel), tela + ': MARIA TESTE DA SILVA aparece como Maria Teste da Silva');
      ok(await page.evaluate(() => DATA.clientes.find((c) => c.id === 'c2').razao === 'MARIA TESTE DA SILVA'), tela + ': o cadastro gravado não foi alterado');
    }
    ok(erros.length === 0, `sem erros de JavaScript (${erros.slice(0, 2).join(' | ') || 'nenhum'})`);
    await ctx.close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `${falhas} falha(s)` : 'tudo certo');
process.exit(falhas ? 1 : 0);
