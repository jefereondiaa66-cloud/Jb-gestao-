#!/usr/bin/env node
// Teste da V312 (23/12/2026): listas do Almoxarifado no celular, no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados inventados.
// O defeito: na lista empilhada (celular), a primeira linha de detalhe junta a categoria com o resumo da linha
// (", Saldo 7 kg, Mínimo 15"). Quando a categoria tinha o grupo embaixo, o resumo caía em outra linha e começava
// com uma vírgula solta. E o "sem histórico suficiente" do consumo quebrava em duas linhas ao lado do rótulo.
// Confere, com a chave Vidro claro desligada e ligada:
//   1. celular (390 px): o grupo fica na mesma linha da categoria, separado por " · ", e o resumo vem em seguida;
//      a célula tem a altura de uma ou duas linhas de texto (antes eram três ou mais); o texto das linhas é o mesmo;
//      "sem histórico suficiente" numa linha só;
//   2. computador (1280 px, lista em colunas): nada muda, o grupo continua embaixo da categoria;
//   3. nenhum erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-lista-celular-v312.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docsBase = (vidro) => [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { dono: 'u_DONO' }],
  ['data/users/u_DONO', 'prefs', { lidas: {}, vidroClaro: vidro }],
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
let falhas = 0, total = 0; const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const erros = [];

async function abrir(largura, vidro) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(largura + ': ' + String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(largura + ': console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase(vidro) });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  /* dois produtos: um com grupo (é o que tinha a vírgula solta) e um sem */
  await page.evaluate(async () => {
    const agora = new Date().toISOString();
    await gravarRegistro('almGrupos', { ...MODS.almGrupos.padrao(), id: 'g1', nome: 'Mantimentos', categoria: 'Cozinha', local: 'Despensa' }, null, true);
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), ...o }, null, true);
    await mk({ id: 'c1', nome: 'Feijão Exemplo', categoria: 'Cozinha', unidade: 'kg', minimo: 15, grupoId: 'g1' });
    await mk({ id: 'c2', nome: 'Arroz Exemplo', categoria: 'Cozinha', unidade: 'kg' });
    const aj = (id, itemId, qtd, preco) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id, itemId, data: addDias(hoje(), -90), tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: preco, criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await aj('a1', 'c1', 7, 7.5); await aj('a2', 'c2', 20, 6);
    /* uma retirada só: o consumo por mês ainda não dá para calcular e a lista mostra "sem histórico suficiente" */
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's1', numero: 1, data: hoje(), setor: 'Cozinha', solicitante: '', itens: [{ itemId: 'c2', qtd: 2, custoUnit: 6, custoTotal: 12 }] }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 2 && DATA.almAjustes.length === 2 && DATA.almGrupos.length === 1 && DATA.almSaidas.length === 1, null, { timeout: 15000 });
  return { ctx, page };
}

/* o que a primeira linha de detalhe de cada produto mostra */
const medir = (page) => page.evaluate(() => {
  const linha = (nome) => { const tr = [...document.querySelectorAll('#svCorpo tr[data-lc]')].find((t) => t.textContent.includes(nome)); if (!tr) return null;
    const c = tr.querySelector('td.lc-d1') || [...tr.querySelectorAll('td')].find((td) => td.getAttribute('data-l') === 'Categoria'); if (!c) return null;
    const sub = c.querySelector('.sub'); const cs = getComputedStyle(c); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
    const pd = tr.querySelector('.alm05-pd'); const pcs = pd ? getComputedStyle(pd) : null;
    return { empilhada: getComputedStyle(tr).display === 'flex', texto: c.textContent.replace(/\s+/g, ' ').trim(), mais: c.dataset.lcMais || '', depois: getComputedStyle(c, '::after').content,
      sub: sub ? { display: getComputedStyle(sub).display, antes: getComputedStyle(sub, '::before').content } : null, linhas: Math.round(c.getBoundingClientRect().height / lh * 10) / 10,
      pd: pd ? Math.round(pd.getBoundingClientRect().height / (parseFloat(pcs.lineHeight) || parseFloat(pcs.fontSize) * 1.3) * 10) / 10 : null }; };
  return { feijao: linha('Feijão Exemplo'), arroz: linha('Arroz Exemplo') };
});

try {
  const texto = {};
  for (const vidro of [false, true]) {
    const nome = vidro ? 'com a chave Vidro claro' : 'sem a chave';
    console.log('\nCelular (390 px), ' + nome);
    const C = await abrir(390, vidro);
    for (const rota of ['almEstoque', 'almItens']) {
      await C.page.evaluate((r) => JBNAV.ir('#/' + r), rota); await C.page.waitForFunction(() => document.querySelectorAll('#svCorpo tr[data-lc]').length >= 2, null, { timeout: 10000 }); await C.page.waitForTimeout(700);
      const m = await medir(C.page); const f = m.feijao, a = m.arroz;
      ok(!!f && !!a && f.empilhada && a.empilhada, `${rota}: a lista está empilhada no celular`);
      ok(!!f && !!f.sub && f.sub.display === 'inline' && /·/.test(f.sub.antes), `${rota}: o grupo fica na mesma linha da categoria, separado por " · " (display ${f && f.sub && f.sub.display}; antes do grupo: ${f && f.sub && f.sub.antes})`);
      ok(!!f && /^Cozinha ?Mantimentos$/.test(f.texto) && /^, /.test(f.mais) && f.depois.includes(f.mais.slice(0, 8)), `${rota}: categoria, grupo e o resumo da linha em seguida ("${f && f.texto}" + "${f && f.mais}")`);
      ok(!!f && f.linhas <= 2.3, `${rota}: a linha do produto com grupo ocupa ${f && f.linhas} linha(s) de texto (antes eram 3 ou mais, com a vírgula solta no começo da última)`);
      ok(!!a && !a.sub && a.linhas <= 2.3, `${rota}: o produto sem grupo continua igual (${a && a.linhas} linha(s))`);
      if (rota === 'almEstoque') { const pd = [f.pd, a.pd].find((x) => x != null); ok(pd != null && pd <= 1.2, `${rota}: "sem histórico suficiente" numa linha só (${pd} linha)`); }
      texto[rota] = texto[rota] || []; texto[rota].push(JSON.stringify([f.texto, f.mais, a.texto, a.mais]));
    }
    await C.ctx.close();
    console.log('\nComputador (1280 px), ' + nome);
    const D = await abrir(1280, vidro);
    await D.page.evaluate(() => JBNAV.ir('#/almItens')); await D.page.waitForFunction(() => document.querySelectorAll('#svCorpo tr[data-lc]').length >= 2, null, { timeout: 10000 }); await D.page.waitForTimeout(700);
    const d = await medir(D.page);
    ok(!!d.feijao && !d.feijao.empilhada && !!d.feijao.sub && d.feijao.sub.display === 'block' && !/·/.test(d.feijao.sub.antes), `na lista em colunas nada muda: o grupo continua embaixo da categoria (display ${d.feijao && d.feijao.sub && d.feijao.sub.display})`);
    await D.ctx.close();
  }
  for (const rota of Object.keys(texto)) ok(texto[rota][0] === texto[rota][1], `${rota}: o texto da linha é o mesmo com a chave e sem a chave`);
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.stack || e.message)); }
ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
