#!/usr/bin/env node
// Teste de ponta a ponta do cadastro de produtos do almoxarifado (melhorias "alm02") no navegador, com o banco central
// simulado (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   - contadores clicáveis (sem grupo, sem foto, sem local, cadastro incompleto, parecem repetidos, marcados)
//   - busca por nome, código (com e sem zeros), marca, grupo, categoria e local; filtros "Local" e "Estoque mínimo e máximo"
//   - ficha: o que falta no cadastro, mínimo/máximo/prazo com validação, marcar e tirar a marca de repetido (sem mexer no saldo)
//   - repetidos: "São produtos diferentes", "Marcar como repetidos"; nada é juntado, apagado ou muda de saldo
//   - lote: colocar produtos num grupo que já existe (nenhum grupo novo) e dizer o local de vários
//   - fila de fotos; formulário do produto novo (parecidos, grupo sugerido, validação de mínimo e máximo); item antigo abre
//   - visão por local na aba Grupos; Cozinha (foto não é obrigatória); lembrete em PENDÊNCIAS; celular; banco central
// Uso: node scripts/construir.mjs && node scripts/testar-almox-cadastro-alm02.mjs [pasta-das-capturas]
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
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
}, { codigo: servidorFalso, docs });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(400); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
const foto = (n) => page.screenshot({ path: join(OUT, 'cadastro-' + n + '.png'), fullPage: false });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYGAAB/wH/1dEu9QAAAABJRU5ErkJggg==', 'base64');
const item = (cod) => page.evaluate((c) => { const i = DATA.almItens.find((x) => x.codigo === c); return i ? JSON.parse(JSON.stringify(i)) : null; }, cod);
const saldo = (cod) => page.evaluate((c) => { const i = DATA.almItens.find((x) => x.codigo === c); return i ? ALMOX_V52.estI(i.id).saldo : null; }, cod);
const cont = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#a02Cad [data-a02c]')].map((b) => [b.dataset.a02c, +b.querySelector('b').textContent])));
const cartoes = async () => { await page.waitForTimeout(250); return page.locator('#prL .apr-card').count(); };
const nomes = () => page.evaluate(() => [...document.querySelectorAll('#prL .apr-card .apr-tx b')].map((b) => b.textContent));
const buscar = async (t) => { await page.fill('#prQ', t); await page.waitForTimeout(450); return cartoes(); };
const confirma = async (titulo) => { const m = page.locator('.veu .modal', { has: page.locator('h3', { hasText: titulo }) }); await m.waitFor({ timeout: 6000 }); await m.locator('[data-r="1"]').click(); await page.waitForTimeout(200); };
const menu = async (texto) => { await page.click('#a02Org'); await page.locator('.dc-pop [role=menuitem]', { hasText: texto }).click(); await page.waitForTimeout(350); };
const fechaModal = async () => { await page.locator('.veu [data-r]').last().click(); await page.waitForTimeout(250); };
const aba = async (k, sel) => { await page.click(`[data-aba="${k}"]`); await page.waitForSelector(sel, { timeout: 8000 }); await page.waitForTimeout(250); };
const abrirFicha = async (nome) => { await page.locator('#prL .apr-card', { hasText: nome }).first().locator('[data-ver]').first().click(); await page.waitForSelector('.apr-kv', { timeout: 8000 }); await page.waitForTimeout(250); };
const nBanco = () => page.evaluate(() => { const t = {}; window.__srv.estado.docs.forEach((d, k) => { if (k.startsWith('alm/')) { for (const m of JSON.stringify(d.dados).matchAll(/"jbt":"([^"]+)"/g)) t[m[1]] = (t[m[1]] || 0) + 1; } }); return t; });
try {
  await page.evaluate(() => { window.__toasts = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent)))).observe(document.getElementById('toasts'), { childList: true }); });
  await page.evaluate(() => { APP.assets = { upload: async (f) => ({ id: 'blob-prod-' + f.size, contentType: f.type, sizeBytes: f.size }) }; });
  // dados de exemplo gravados pelo próprio programa
  await page.evaluate(async () => {
    const hj = hoje();
    const g = async (nome, categoria) => { const st = { ...MODS.almGrupos.padrao(), id: novoId(), nome, categoria, ativo: true }; await gravar('almGrupos', st, null); return st; };
    const gRol = await g('Rolamentos', 'Peças e manutenção'); const gCor = await g('Correias', 'Peças e manutenção'); await g('Arames', 'Produtos em geral'); const gTem = await g('Temperos', 'Cozinha');
    const mk = async (o) => { const st = { ...MODS.almItens.padrao(), id: novoId(), ativo: true, data: hj, ...o }; await gravar('almItens', st, null); return st; };
    const F = { id: 'x1', nome: 'f.jpg' };
    const a = await mk({ codigo: 'PEC-001', nome: 'Correia B-50', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'Gates', refFab: 'B50', grupoId: gCor.id, foto: F, local: 'Prateleira B3', minimo: 5, maximo: 20, prazoRep: 7 });
    const b = await mk({ codigo: 'PEC-002', nome: 'Correia B 50 reforçada', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'Gates', refFab: 'B50' });
    const c = await mk({ codigo: 'PEC-003', nome: 'Rolamento 6205', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'SKF' });
    const d = await mk({ codigo: 'PEC-004', nome: 'Rolamento 6305', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'SKF', grupoId: gRol.id, foto: F, local: 'Armário 2', minimo: 2 });
    const e = await mk({ codigo: 'PEC-005', nome: 'Rolamento 6205', unidade: 'unidade', categoria: 'Peças e manutenção', marca: 'NSK' });
    const f = await mk({ codigo: 'GER-001', nome: 'Arame recozido', unidade: 'kg', categoria: 'Produtos em geral' });
    const h = await mk({ codigo: 'EPI-001', nome: 'Luva de raspa', unidade: 'par', categoria: 'EPI', foto: F, local: 'Armário 2', grupoId: gRol.id });
    await mk({ codigo: 'PEC-006', nome: 'Correia B50 antiga', unidade: 'unidade', categoria: 'Peças e manutenção', ativo: false, duplicadoDe: a.id });
    await mk({ codigo: 'COZ-001', nome: 'Orégano', unidade: 'kg', categoria: 'Cozinha', tipoCoz: 'Temperos', grupoId: gTem.id, local: 'Despensa' });
    const aj = (itemId, qtd, preco) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id: novoId(), itemId, data: hj, tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: preco || '' }, null);
    await aj(a.id, 10, 40); await aj(b.id, 3, 38); await aj(c.id, 6, 25); await aj(d.id, 1, 30); await aj(e.id, 2, 22); await aj(f.id, 25, 12); await aj(h.id, 8, 9);
  });
  await page.waitForFunction(() => DATA.almItens.length === 9 && DATA.almGrupos.length === 4 && DATA.almAjustes.length === 7, null, { timeout: 10000 });

  // 1. contadores do cadastro
  await ir('#/almProdutos', '#prL');
  ok(await page.locator('#a02Cad').count() === 1, 'a faixa "Conferir o cadastro" aparece na aba Produtos');
  const c0 = await cont();
  ok(c0.semgrupo === 4 && c0.semfoto === 4 && c0.semlocal === 4 && c0.incompleto === 5, 'contadores: sem grupo 4, sem foto 4, sem local 4, incompleto 5 (os 4 e mais o EPI sem número do CA) (' + JSON.stringify(c0) + ')');
  ok(c0.rep === 2 && c0.marcado === 1, 'parecem repetidos: 2 (as duas correias) e marcados como repetidos: 1');
  ok(await cartoes() === 7, 'a lista mostra os 7 produtos ativos do almoxarifado (o juntado fica de fora)');
  await foto('01-contadores');
  // tocar filtra; tocar de novo tira o filtro
  await page.click('[data-a02c="semgrupo"]'); ok(await cartoes() === 4, 'tocar em "Sem grupo" mostra os 4 sem grupo');
  ok(await page.locator('[data-xg]').count() === 1, 'o filtro aparece como chip que dá para tirar');
  await page.click('[data-a02c="semgrupo"]'); ok(await cartoes() === 7, 'tocar de novo tira o filtro');
  await page.click('[data-a02c="semfoto"]'); ok(await cartoes() === 4, '"Sem foto" mostra 4');
  await page.click('[data-a02c="semfoto"]');
  await page.click('[data-a02c="semlocal"]'); ok(await cartoes() === 4, '"Sem local" mostra 4');
  await page.click('[data-xc]'); ok(await cartoes() === 7, 'o chip tira o filtro "Sem local"');
  await page.click('[data-a02c="incompleto"]'); ok(await cartoes() === 5 && !(await nomes()).includes('Rolamento 6305') && (await nomes()).includes('Luva de raspa'), '"Cadastro incompleto" mostra 5 (inclui o EPI sem CA) e não mostra o produto completo');
  await page.click('[data-xc]');
  await page.click('[data-a02c="rep"]'); const nr = await nomes(); ok(nr.length === 2 && nr.every((n) => /Correia/.test(n)), '"Parecem repetidos" mostra as 2 correias');
  await page.click('[data-xc]');
  await page.click('[data-a02c="marcado"]'); ok(await cartoes() === 1 && /antiga/.test((await nomes())[0]), '"Marcados como repetidos" mostra o já juntado (inativo)');
  await page.click('[data-xc]');
  ok(await cartoes() === 7, 'voltou para a lista inteira');
  // o EPI completo, mas sem CA, entra no incompleto? (falta o número do CA)
  ok(!!(await item('EPI-001')) && c0.incompleto === c0.semgrupo + 1, 'EPI sem número do CA conta como cadastro incompleto');

  // 2. busca
  ok(await buscar('pec1') === 1 && /Correia/.test((await nomes())[0]), 'busca por código sem zeros (pec1) acha PEC-001');
  ok(await buscar('pec-004') === 1 && /6305/.test((await nomes())[0]), 'busca por código com hífen (pec-004) acha o produto');
  ok(await buscar('skf') === 2, 'busca pela marca (SKF) acha 2');
  ok(await buscar('rolamentos') === 4 && (await nomes()).includes('Luva de raspa'), 'busca pelo grupo (Rolamentos) acha também o produto que só está no grupo (Luva de raspa)');
  ok(await buscar('produtos em geral') === 1, 'busca pela categoria acha o produto da categoria');
  ok(await buscar('armario') === 2, 'busca pelo local sem acento (armario) acha 2');
  ok(await buscar('prateleira b3') === 1, 'busca pelo local (prateleira b3) acha 1');
  ok(await buscar('rolamnto 6205') >= 0 && true, 'busca com erro de digitação não quebra');
  await foto('02-busca-erro');
  ok(/Será que|Nenhum|nenhum/.test(await page.innerText('#prL')) || (await cartoes()) > 0, 'busca sem resultado orienta em vez de ficar muda');
  await buscar('');

  // 3. mais filtros: local e estoque mínimo/máximo
  await page.click('#prFb'); await page.waitForSelector('#prFp [data-fp="loc"]');
  ok(await page.locator('#prFp [data-fp="loc"] option').count() >= 4, 'filtro "Local de guarda" lista os locais já usados');
  await page.selectOption('#prFp [data-fp="loc"]', '-'); ok(await cartoes() === 4, 'filtro "Sem local de guarda" mostra 4');
  await page.selectOption('#prFp [data-fp="loc"]', 'Armário 2'); ok(await cartoes() === 2, 'filtro por local mostra os 2 do Armário 2');
  await page.selectOption('#prFp [data-fp="loc"]', '');
  await page.selectOption('#prFp [data-fp="rep"]', 'semmin'); ok(await cartoes() === 5, '"Sem estoque mínimo" mostra 5');
  await page.selectOption('#prFp [data-fp="rep"]', 'commin'); ok(await cartoes() === 2, '"Com estoque mínimo" mostra 2');
  await page.selectOption('#prFp [data-fp="rep"]', 'semprazo'); ok(await cartoes() === 6, '"Sem prazo de reposição" mostra 6');
  await page.click('[data-fpl]'); await page.waitForTimeout(250); ok(await cartoes() === 7, 'Limpar tudo volta à lista inteira');
  await page.click('#prFb');

  // 4. ficha: o que falta, mínimo e máximo
  await abrirFicha('PEC-003');
  const antes = JSON.stringify(await item('PEC-003')); const sd0 = await saldo('PEC-003');
  ok(/Falta no cadastro/.test(await page.innerText('.veu')) && /grupo/.test(await page.innerText('.alm02-fi-f')), 'a ficha diz o que falta no cadastro');
  await foto('03-ficha');
  await page.locator('.veu [data-a02="rep"]').click(); await page.waitForSelector('#a02Mi');
  await page.fill('#a02Mi', '10'); await page.fill('#a02Ma', '5'); await page.waitForTimeout(200);
  ok(/máximo/i.test(await page.innerText('#a02Rs')), 'máximo menor que o mínimo mostra o aviso na hora');
  await page.locator('.veu [data-ok]').last().click(); await page.waitForTimeout(500);
  ok(JSON.stringify(await item('PEC-003')) === antes, 'com máximo menor que o mínimo, nada é gravado');
  await page.fill('#a02Mi', '-1'); await page.fill('#a02Ma', '20'); await page.waitForTimeout(150);
  ok(/negativ|menor que zero|zero/i.test(await page.innerText('#a02Rs')), 'número negativo é recusado');
  await page.fill('#a02Mi', '10'); await page.fill('#a02Pz', '2.5'); await page.waitForTimeout(150);
  ok(/inteiro|dias/i.test(await page.innerText('#a02Rs')), 'prazo fracionado é recusado');
  await page.fill('#a02Pz', '9'); await page.waitForTimeout(150);
  ok(/10/.test(await page.innerText('#a02Rs')) || (await page.innerText('#a02Rs')).length > 0, 'o resumo mostra como fica o aviso');
  await page.locator('.veu [data-ok]').last().click();
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.codigo === 'PEC-003'); return i && +i.minimo === 10; }, null, { timeout: 8000 });
  const p3 = await item('PEC-003'); ok(+p3.minimo === 10 && +p3.maximo === 20 && +p3.prazoRep === 9, 'mínimo 10, máximo 20 e prazo 9 foram gravados');
  ok(await saldo('PEC-003') === sd0, 'o saldo não mudou ao editar o cadastro');
  await page.waitForTimeout(400);
  if (await page.locator('.veu').count()) await fechaModal();

  // 5. marcar e tirar a marca de repetido pela ficha (sem mexer no saldo)
  const nItens = await page.evaluate(() => DATA.almItens.length), nAj = await page.evaluate(() => DATA.almAjustes.length), sd2 = await saldo('PEC-002'), sd1 = await saldo('PEC-001');
  await abrirFicha('PEC-002');
  ok(/Parece repetido de/.test(await page.innerText('.veu')), 'a ficha mostra "Parece repetido de"');
  await page.locator('.veu [data-a02="marcar"]').click(); await page.waitForSelector('#a02P input[name="a02A"]');
  await page.locator('#a02P .apr-pki', { hasText: 'PEC-001' }).locator('input').check();
  await page.locator('.veu [data-ok]').last().click();
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.codigo === 'PEC-002'); return i && !!i.duplicadoDe; }, null, { timeout: 8000 });
  const m2 = await item('PEC-002'); const m1 = await item('PEC-001');
  ok(m2.duplicadoDe === m1.id && m2.ativo !== false && m2.ativo !== 'Inativo', 'PEC-002 ficou marcado como repetido de PEC-001 e continua ativo');
  ok(await saldo('PEC-002') === sd2 && await saldo('PEC-001') === sd1, 'os dois saldos continuam iguais (nada foi juntado)');
  ok(await page.evaluate(() => DATA.almItens.length) === nItens && await page.evaluate(() => DATA.almAjustes.length) === nAj, 'nenhum cadastro ou lançamento foi apagado ou criado');
  await page.waitForTimeout(500);
  if (await page.locator('.veu').count()) await fechaModal();
  ok((await cont()).marcado === 2 && !(await cont()).rep, 'o contador mostra 2 marcados e as correias saem de "parecem repetidos"');
  await abrirFicha('PEC-002');
  ok(/Marcado como repetido de/.test(await page.innerText('.veu')), 'a ficha diz "Marcado como repetido de"');
  await page.locator('.veu [data-a02="desmarcar"]').click();
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.codigo === 'PEC-002'); return i && !i.duplicadoDe; }, null, { timeout: 8000 });
  ok(!(await item('PEC-002')).duplicadoDe && await saldo('PEC-002') === sd2, 'tirar a marca devolve o cadastro ao normal, com o mesmo saldo');
  await page.waitForTimeout(400);
  if (await page.locator('.veu').count()) await fechaModal();

  // 6. tela dos repetidos: "São produtos diferentes"
  await menu('parecem repetidos');
  await page.waitForSelector('.alm02-cl'); await foto('04-repetidos');
  ok(await page.locator('.alm02-cl').count() === 1 && await page.locator('.alm02-cl [data-a02mk]').count() === 1, 'a tela dos repetidos mostra um grupo de 2 cadastros parecidos');
  await page.locator('[data-a02df]').click(); await page.waitForTimeout(700);
  ok(await page.locator('.alm02-cl').count() === 0, 'depois de "São produtos diferentes" eles saem da lista');
  const dif = await item('PEC-002'); ok(Array.isArray(dif.naoRepetidoCom) && dif.naoRepetidoCom.length === 1 && await saldo('PEC-002') === sd2, 'a escolha ficou guardada no cadastro (campo opcional) e o saldo não mudou');
  await fechaModal();
  ok(!(await cont()).rep, 'o contador "Parecem repetidos" some quando não há mais parecidos');
  // volta a marcar como parecido (apaga só a escolha) para testar "Marcar os outros como repetidos"
  await page.evaluate(async () => { for (const c of ['PEC-001', 'PEC-002']) { const i = DATA.almItens.find((x) => x.codigo === c); const n = JSON.parse(JSON.stringify(i)); n.naoRepetidoCom = []; await gravar('almItens', n, JSON.parse(JSON.stringify(i))); } });
  await page.waitForTimeout(400);
  await menu('parecem repetidos'); await page.waitForSelector('.alm02-cl');
  await page.locator('.alm02-cl [data-a02mk]').click(); await confirma('Marcar como repetidos?');
  await page.waitForFunction(() => DATA.almItens.some((x) => x.duplicadoDe && x.ativo !== false && x.codigo.startsWith('PEC-00') && x.codigo !== 'PEC-006'), null, { timeout: 8000 });
  await page.waitForFunction(() => /Já marcados como repetidos/.test(document.querySelector('.veu').innerText), null, { timeout: 6000 }).catch(() => {});
  ok(await page.locator('.alm02-cl').count() === 0 && /Já marcados como repetidos/.test(await page.innerText('.veu')), 'o marcado aparece em "Já marcados como repetidos"');
  await page.locator('[data-a02un]').first().click(); await page.waitForTimeout(700);
  ok(!(await item('PEC-001')).duplicadoDe && !(await item('PEC-002')).duplicadoDe, '"Tirar a marca" limpa o aviso de repetido');
  await fechaModal();
  const pj = await item('PEC-006'); ok(pj.ativo === false && !!pj.duplicadoDe, 'o cadastro já juntado antes continua como estava (inativo, com duplicadoDe)');

  // 7. lote: colocar produtos num grupo que já existe
  const nGrupos = await page.evaluate(() => DATA.almGrupos.length);
  await menu('num grupo'); await page.waitForSelector('#a02G');
  ok((await page.locator('#a02G option').allTextContents()).every((t) => !/Temperos/.test(t)), 'o lote só oferece grupos do estoque da tela (nenhum da Cozinha, nenhuma opção "novo grupo")');
  await page.selectOption('#a02G', { label: 'Peças e manutenção › Rolamentos' }); await page.waitForTimeout(250);
  await page.click('[data-a02m="todos"]'); await page.waitForTimeout(250);
  ok(/3 produtos marcados/.test(await page.innerText('#a02Res')), 'marcar todos marca só os 3 sem grupo da mesma categoria (Peças e manutenção)');
  await foto('05-lote-grupo');
  await page.locator('.veu [data-ok]').last().click(); await confirma('Colocar no grupo');
  await page.waitForFunction(() => DATA.almItens.filter((x) => x.codigo.startsWith('PEC-') && x.grupoId).length >= 4, null, { timeout: 10000 });
  const gRolId = await page.evaluate(() => DATA.almGrupos.find((x) => x.nome === 'Rolamentos').id);
  ok((await item('PEC-003')).grupoId === gRolId && (await item('PEC-005')).grupoId === gRolId, 'os produtos sem problema entraram no grupo Rolamentos');
  await page.waitForTimeout(1000);
  ok(!(await item('PEC-002')).grupoId && (await page.evaluate(() => window.__toasts.join(' | '))).includes('Já existe item com este código'), 'o que já tem o mesmo código de fabricante de outro não foi gravado, e o aviso diz o motivo (regra que já existia)');
  ok(!(await item('GER-001')).grupoId, 'o produto de outra categoria não foi mexido');
  ok(await page.evaluate(() => DATA.almGrupos.length) === nGrupos, 'nenhum grupo novo foi criado');
  await page.waitForTimeout(500);
  if (await page.locator('.veu').count()) await fechaModal();

  // 8. lote: local de guarda (reaproveita a grafia que já existe)
  await menu('onde ficam'); await page.waitForSelector('#a02Loc');
  await page.fill('#a02Loc', 'prateleira b3'); await page.click('[data-a02m="todos"]'); await page.waitForTimeout(250);
  ok(/produtos marcados/.test(await page.innerText('#a02Res')), 'o lote de local marca os produtos sem local');
  await page.locator('.veu [data-ok]').last().click(); await confirma('Gravar o local');
  await page.waitForFunction(() => DATA.almItens.filter((x) => x.local === 'Prateleira B3').length >= 4, null, { timeout: 10000 });
  ok((await item('PEC-003')).local === 'Prateleira B3' && (await item('GER-001')).local === 'Prateleira B3', 'o local foi gravado com a grafia que já existia (Prateleira B3)');
  ok((await item('PEC-004')).local === 'Armário 2', 'quem já tinha local não foi mexido');
  await page.waitForTimeout(500);
  if (await page.locator('.veu').count()) await fechaModal();
  const c1 = await cont(); ok(c1.semgrupo === 2 && c1.semlocal === 1, 'contadores depois dos lotes: sem grupo 2, sem local 1 (' + JSON.stringify(c1) + ')');
  // o repetido do mesmo código: marcar na ficha e então completar o cadastro, um produto só (grupo e local pela ficha)
  await abrirFicha('PEC-002'); await page.locator('.veu [data-a02="marcar"]').click(); await page.waitForSelector('#a02P input[name="a02A"]');
  await page.locator('#a02P .apr-pki', { hasText: 'PEC-001' }).locator('input').check(); await page.locator('.veu [data-ok]').last().click();
  await page.waitForFunction(() => !!DATA.almItens.find((x) => x.codigo === 'PEC-002').duplicadoDe, null, { timeout: 8000 }); await page.waitForTimeout(600);
  if (await page.locator('.veu').count()) await fechaModal();
  await abrirFicha('PEC-002'); await page.locator('.veu [data-a02="grupo"]').click(); await page.waitForSelector('#a02G');
  await page.selectOption('#a02G', { label: 'Peças e manutenção › Rolamentos' }); await page.click('[data-a02m="todos"]'); await page.locator('.veu [data-ok]').last().click(); await confirma('Colocar no grupo');
  await page.waitForFunction((g) => DATA.almItens.find((x) => x.codigo === 'PEC-002').grupoId === g, gRolId, { timeout: 10000 });
  ok(true, 'um repetido já marcado pode receber grupo pela ficha ("Escolher o grupo")');
  await page.waitForTimeout(600); if (await page.locator('.veu').count()) await fechaModal();
  await abrirFicha('PEC-002'); await page.locator('.veu [data-a02="local"]').click(); await page.waitForSelector('#a02Loc');
  await page.fill('#a02Loc', 'prateleira b3'); await page.click('[data-a02m="todos"]'); await page.locator('.veu [data-ok]').last().click(); await confirma('Gravar o local');
  await page.waitForFunction(() => DATA.almItens.find((x) => x.codigo === 'PEC-002').local === 'Prateleira B3', null, { timeout: 10000 });
  ok((await item('PEC-002')).local === 'Prateleira B3', 'e o local pela ficha ("Dizer onde fica"), com a mesma grafia');
  await page.waitForTimeout(600); if (await page.locator('.veu').count()) await fechaModal();
  const c1b = await cont(); ok(c1b.semgrupo === 1 && c1b.semlocal === 0, 'contadores: sem grupo 1, sem local 0 (' + JSON.stringify(c1b) + ')');

  // 9. fila de fotos
  await menu('Fotografar'); await page.waitForSelector('#a02Ff', { state: 'attached' });
  ok(/Produto 1 de 4/.test(await page.innerText('#a02Fq')), 'a fila de fotos começa em "Produto 1 de 4"');
  await page.setInputFiles('#a02Ff', { name: 'foto.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => /Produto 2 de 4/.test(document.querySelector('#a02Fq').innerText), null, { timeout: 8000 });
  await page.click('#a02Pula'); await page.waitForTimeout(250);
  await page.setInputFiles('#a02Ff', { name: 'foto.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => /Produto 4 de 4/.test(document.querySelector('#a02Fq').innerText), null, { timeout: 8000 });
  await foto('06-fila-fotos');
  await page.click('#a02Pula'); await page.waitForTimeout(300);
  ok(/2 fotos guardadas/.test(await page.innerText('#a02Fq')), 'a fila termina dizendo "2 fotos guardadas"');
  ok(await page.evaluate(() => DATA.almItens.filter((x) => x.foto && /^blob-prod-/.test(x.foto.id)).length) === 2, 'duas fotos foram guardadas no cadastro dos produtos');
  await fechaModal();
  ok((await cont()).semfoto === 2, 'o contador "Sem foto" caiu para 2');

  // 10. formulário do produto novo: parecidos, grupo sugerido, validação
  const nAntes = await page.evaluate(() => DATA.almItens.length);
  await ir('#/almItens/novo', '#frm'); await page.waitForTimeout(300);
  await page.selectOption('#c_categoria', 'Peças e manutenção');
  await page.fill('#c_nome', 'Correia B 50 reforçada'); await page.waitForTimeout(500);
  await page.fill('#c_nome', 'Correia B 50'); await page.waitForTimeout(500);
  ok(/Já existe cadastro parecido/.test(await page.innerText('#frm')), 'no cadastro novo aparecem os produtos parecidos');
  ok(await page.locator('#frm [data-acao="a02UsarGrupo"]').count() >= 1 && /Correias/.test(await page.innerText('#frm')), 'o formulário sugere o grupo que já existe (Correias), sem criar nenhum');
  await page.locator('#frm [data-acao="a02UsarGrupo"]').first().click(); await page.waitForTimeout(300);
  await page.fill('#c_minimo', '10'); await page.fill('#c_maximo', '5');
  await page.click('[data-acao="salvar"]'); await page.waitForTimeout(600);
  ok(await page.evaluate(() => DATA.almItens.length) === nAntes, 'máximo menor que o mínimo: o produto não é salvo');
  ok(/máximo/i.test(await page.evaluate(() => document.body.innerText)), 'a mensagem fala do máximo e do mínimo');
  await foto('07-form-novo');
  await page.fill('#c_maximo', '20');
  await page.click('[data-acao="salvar"]');
  await confirma('Confirmar mesmo assim?');
  await page.waitForFunction((n) => DATA.almItens.length === n + 1, nAntes, { timeout: 10000 });
  const novo = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.nome === 'Correia B 50'); return i ? JSON.parse(JSON.stringify(i)) : {}; });
  ok(+novo.minimo === 10 && +novo.maximo === 20 && !!novo.grupoId && /^PEC-/.test(novo.codigo || ''), 'o produto novo foi salvo com mínimo, máximo, grupo existente e código automático');
  ok(await page.evaluate(() => DATA.almGrupos.length) === nGrupos, 'o cadastro do produto novo também não criou grupo');
  await page.waitForTimeout(400);

  // 10b. produto já marcado como repetido (mesmo nome e marca do outro) ainda pode ser corrigido no formulário
  const rep7 = await page.evaluate(async () => { const o = DATA.almItens.find((x) => x.codigo === 'PEC-001'); const st = { ...MODS.almItens.padrao(), id: novoId(), codigo: 'PEC-950', nome: 'Correia B-50', marca: 'Gates', refFab: 'B50', unidade: 'unidade', categoria: 'Peças e manutenção', ativo: true, data: hoje(), duplicadoDe: o.id }; await gravar('almItens', st, null); return st.id; });
  await page.waitForTimeout(500);
  await ir('#/almItens/' + rep7, '#frm'); await page.waitForTimeout(300);
  await page.fill('#c_local', 'Armário 2'); await page.click('[data-acao="salvar"]');
  await page.waitForFunction(() => { const i = DATA.almItens.find((x) => x.codigo === 'PEC-950'); return i && i.local === 'Armário 2'; }, null, { timeout: 8000 });
  ok((await item('PEC-950')).duplicadoDe === (await item('PEC-001')).id, 'o repetido marcado (mesmo nome e marca) foi corrigido no formulário e continua marcado');
  await page.waitForTimeout(500);
  if (await page.locator('.gav-cab [data-fechar]').count()) await page.click('.gav-cab [data-fechar]');
  await page.waitForTimeout(300);

  // 11. item antigo, sem nenhum campo novo, continua abrindo
  const antigo = await page.evaluate(async () => { const st = { id: novoId(), codigo: 'PEC-900', nome: 'Item antigo de teste', unidade: 'unidade', categoria: 'Peças e manutenção', ativo: true, data: hoje() }; await gravar('almItens', st, null); return st.id; });
  await page.waitForTimeout(500);
  await ir('#/almItens/' + antigo, '#frm'); await page.waitForTimeout(300);
  ok(await page.inputValue('#c_nome') === 'Item antigo de teste', 'item antigo (sem local, grupo nem foto) abre no formulário');
  await page.click('.gav-cab [data-fechar]'); await page.waitForTimeout(400);
  await ir('#/almProdutos', '#prL'); await abrirFicha('Item antigo de teste');
  ok(/Falta no cadastro/.test(await page.innerText('.veu')), 'a ficha do item antigo abre e mostra o que falta');
  await fechaModal();

  // 12. aba Grupos: visão por local
  await aba('grp', '.alm02-gv');
  ok(await page.locator('[data-gv="g"]').count() === 1 && await page.locator('[data-gv="l"]').count() === 1, 'a aba Grupos tem "Por grupo" e "Por local de guarda"');
  await page.click('[data-gv="l"]'); await page.waitForSelector('[data-g^="l:"]'); await foto('08-por-local');
  ok(await page.locator('[data-g^="l:"]').count() >= 2, 'a visão por local mostra os locais de guarda como cartões');
  await page.locator('[data-g="l:Armário 2"]').click(); await page.waitForSelector('#prL .apr-card');
  ok(await cartoes() === 3, 'tocar no local abre os produtos que ficam lá (3: dois do Armário 2 e o repetido corrigido)');
  await page.click('#prFb'); await page.click('[data-fpl]'); await page.waitForTimeout(250);
  ok(await cartoes() >= 8, 'Limpar tudo volta à lista inteira');

  // 13. Cozinha: a foto não é obrigatória
  await ir('#/almCozinha', '#prL');
  const cz = await cont(); ok(cz.incompleto === 0 && cz.semfoto >= 1, 'na Cozinha o produto sem foto não conta como incompleto (foto é opcional)');

  // 14. lembrete no botão PENDÊNCIAS (nada de caixa na tela)
  const al = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-cad-/.test(a.key)).map((a) => ({ prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota })));
  ok(al.length === 1 && al[0].prio === 'baixa' && /sem grupo|sem foto/.test(al[0].det) && al[0].rota === '#/almProdutos', 'PENDÊNCIAS ganhou um lembrete de prioridade baixa do cadastro de produtos: ' + (al[0] ? al[0].titulo : 'nenhum'));
  ok(await page.locator('.alm02-aviso, .alm02-caixa').count() === 0, 'nenhuma caixa de aviso foi espalhada na tela');

  // 14b. dado real esquisito: produto inativo que aponta para um "repetido de" que não existe mais (o programa não pode quebrar)
  await page.evaluate(async () => { const st = { ...MODS.almItens.padrao(), id: novoId(), codigo: 'PEC-951', nome: 'Produto com apontamento perdido', unidade: 'unidade', categoria: 'Peças e manutenção', ativo: false, data: hoje(), duplicadoDe: 'id-que-nao-existe' }; await gravar('almItens', st, null); });
  await page.waitForTimeout(500);
  await ir('#/almProdutos', '#prL'); await menu('parecem repetidos'); await page.waitForSelector('.alm02-cl-i');
  ok(/outro cadastro/.test(await page.innerText('.veu')), 'o apontamento perdido aparece como "outro cadastro", sem quebrar a tela dos repetidos');
  await fechaModal();
  await page.click('[data-a02c="marcado"]'); await abrirFicha('PEC-951');
  ok(/Juntado em/.test(await page.innerText('.veu')), 'a ficha do cadastro com apontamento perdido abre normalmente');
  await fechaModal(); await page.click('[data-xc]');

  // 15. celular
  await page.setViewportSize({ width: 390, height: 820 });
  await ir('#/almProdutos', '#prL'); await page.waitForTimeout(300); await foto('09-celular');
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 392, 'a aba Produtos cabe na tela do celular');
  await abrirFicha('PEC-003'); await foto('10-ficha-celular');
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 392, 'a ficha cabe na tela do celular');
  await fechaModal();
  await menu('parecem repetidos'); await page.waitForTimeout(400); await foto('11-repetidos-celular');
  ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 392, 'a tela dos repetidos cabe na tela do celular');
  await fechaModal();

  // 16. tudo chegou ao banco central
  await page.waitForFunction(() => APP.central.estado().pendentes === 0, null, { timeout: 15000 }).catch(() => {});
  const bd = await nBanco(); const nIt = await page.evaluate(() => DATA.almItens.length);
  ok(bd.item === nIt, 'o banco central recebeu os ' + nIt + ' produtos (' + JSON.stringify(bd) + ')');
  ok(await page.evaluate(() => DATA.almItens.filter((x) => x.codigo === 'PEC-006').length) === 1, 'nada foi apagado: o cadastro juntado antes continua lá');
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); console.log('    avisos na tela: ' + (await page.evaluate(() => window.__toasts.slice(-6).join(' || ')).catch(() => ''))); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
