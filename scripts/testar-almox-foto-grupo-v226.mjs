#!/usr/bin/env node
// Teste de ponta a ponta da V226 (09/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   1. Entrada de compra digitada: produto do almoxarifado sem foto no cadastro só entra com a foto do produto (a do cupom/nota é opcional);
//      a foto tirada na entrada vira a foto do cadastro; produto que já tem foto, e Cozinha/Limpeza, entram sem pedir foto
//   2. a entrada soma no saldo do estoque na hora e o produto igual cai no cadastro que já existe (não duplica)
//   3. produto novo nasce já dentro de um grupo (grupo que existe, ou grupo novo criado pelo nome)
//   4. Entrada de produtos já cadastrados (sem compra): mesma regra da foto
// Uso: node scripts/construir.mjs && node scripts/testar-almox-foto-grupo-v226.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docs = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
  ['funcionarios', 'f2', { id: 'f2', nome: 'Cozinheira Exemplo', situacao: 'Ativo', departamento: 'Cozinha', setor: 'Cozinha' }],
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
  window.__pedidos = [];
  const leitor = { ler: async (o) => { window.__pedidos.push(o); await new Promise((r) => setTimeout(r, 120)); return { texto: JSON.stringify(window.__resposta || {}) }; } };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'leitor' ? leitor : null) };
}, { codigo: servidorFalso, docs });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(400); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
const foto = (n) => page.screenshot({ path: join(OUT, 'foto-grupo-v226-' + n + '.png'), fullPage: false });
const it = (nome) => page.evaluate((n) => { const i = DATA.almItens.find((x) => x.nome === n); return i ? { ...i, saldo: ALMOX_V52.estI(i.id).saldo, cm: ALMOX_V52.estI(i.id).cm, sv: ALM_V146.semValorI(i) } : null; }, nome);
/* o que foi gravado chega à tela um instante depois da gravação: espera o saldo aparecer */
const esperaSaldo = (nome, q) => page.waitForFunction(([n, q]) => { const i = DATA.almItens.find((x) => x.nome === n); return !!i && ALMOX_V52.estI(i.id).saldo === q; }, [nome, q], { timeout: 10000 }).catch(() => {});
const textoTela = () => page.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText);
/* o JB ignora um segundo clique no mesmo tipo de botão em menos de 0,7 s (proteção contra clique duplo) */
let ultOk = 0;
const okModal = async () => { const f = 800 - (Date.now() - ultOk); if (f > 0) await page.waitForTimeout(f); await page.locator('.veu [data-ok]').last().click(); ultOk = Date.now(); };
const fecharModal = async () => { const b = page.locator('.veu [data-r]'); if (await b.count()) await b.last().click(); await page.waitForTimeout(200); };
/* depois de lançar, o JB pergunta se quer imprimir o comprovante (abre logo depois de gravar) */
const fecharComprovante = async () => { await page.waitForSelector('.veu [data-fmt="c80"]', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); const b = page.locator('.veu [data-r]'); while (await b.count()) { await b.last().click(); await page.waitForTimeout(250); } };
const confirmarDlg = async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 5000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYGAAB/wH/1dEu9QAAAABJRU5ErkJggg==', 'base64');
const marcar = async (busca, qtd) => { await page.fill('#lpQ', busca); await page.waitForTimeout(150);
  const cb = page.locator('#lpL [data-pk]:not(:checked)').first(); const id = await cb.getAttribute('data-pk'); await cb.click();
  await page.waitForSelector(`[data-pq="${id}"]`); await page.fill(`[data-pq="${id}"]`, String(qtd)); return id; };
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const erroToast = () => page.evaluate(() => [...document.querySelectorAll('.toast, [role="alert"], .toasts *')].map((e) => e.textContent).join(' | '));
const idDe = (nome) => page.evaluate((n) => (DATA.almItens.find((x) => x.nome === n) || {}).id || '', nome);
try {
  // 0. dados de exemplo: dois produtos de almoxarifado (um sem foto, um com foto), um de cozinha sem foto, um grupo
  await page.evaluate(async () => {
    APP.assets = { upload: async (f) => ({ id: 'blob-prod-' + f.size, contentType: f.type, sizeBytes: f.size }) };
    const gr = await gravarRegistro('almGrupos', { ...MODS.almGrupos.padrao(), id: novoId(), nome: 'Rolamentos', categoria: 'Peças e manutenção' }, null, true);
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), ...o }, null, true);
    await mk({ nome: 'Rolamento 6205 2RS', categoria: 'Peças e manutenção', unidade: 'unidade', grupoId: gr.id });
    await mk({ nome: 'Correia A42', categoria: 'Peças e manutenção', unidade: 'unidade', foto: { id: 'blob-correia', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 } });
    await mk({ nome: 'Arroz tipo 1 5 kg', categoria: 'Cozinha', tipoCoz: 'Mercearia', unidade: 'pacote' });
    await mk({ nome: 'Mancal UCP 205', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fx1', nome: 'Casa de Peças Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 4 && DATA.almFornecedores.length === 1 && DATA.almGrupos.length === 1, null, { timeout: 10000 });
  const nEnt = () => page.evaluate(() => DATA.almEntradas.length);
  const escolher = async (k, nome) => { const id = await idDe(nome); await page.click(`[data-eesc="${k}"]`); await page.waitForSelector(`[data-esc-id="${id}"]`, { timeout: 8000 }); await page.click(`[data-esc-id="${id}"]`); await page.waitForTimeout(250); return id; };
  const preencher = async (k, qtd, preco) => { await page.fill(`[data-li="${k}"] [data-ei="qtd"]`, String(qtd)); await page.fill(`[data-li="${k}"] [data-ei="preco"]`, String(preco)); };

  // 1. Entrada de compra digitada: produto de almoxarifado SEM foto no cadastro
  await ir('#/almEntrada/nova', '#frmE');
  await page.selectOption('#eForn', 'fx1');
  const idRol = await escolher(0, 'Rolamento 6205 2RS');
  await preencher(0, 5, '10');
  ok(await page.locator('[data-eprodfoto="0"]').count() === 1 && /obrigatória/.test(await page.innerText('#eItens')), 'a linha do produto sem foto mostra “Tirar foto do produto” (obrigatória)');
  ok(await page.locator('#eFotoW').count() === 1 && /cupom ou da nota/.test(await page.innerText('#eFotoW')), 'a foto do cupom ou da nota continua no formulário (opcional)');
  await page.click('#eOk'); await page.waitForTimeout(500);
  ok(await nEnt() === 0 && /foto do produto/i.test(await page.innerText('#eResumo')), 'sem a foto do produto a entrada não é confirmada e nada é gravado');
  await page.waitForTimeout(700); await foto('01-sem-foto');
  await page.setInputFiles('[data-eprodfoto="0"]', { name: 'produto.png', mimeType: 'image/png', buffer: PNG1 });
  await page.waitForFunction(() => document.querySelector('#eItens .lia-foto img'), null, { timeout: 5000 });
  ok(!/obrigatória/.test(await page.innerText('#eItens')), 'com a foto tirada a linha deixa de pedir');
  await page.click('#eOk'); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 1, null, { timeout: 15000 });
  await esperaSaldo('Rolamento 6205 2RS', 5);
  const rol = await it('Rolamento 6205 2RS');
  ok(rol.saldo === 5 && !!(rol.foto && rol.foto.id), 'a compra entrou no estoque na hora (saldo 5) e a foto virou a foto do cadastro do produto');
  ok((await page.evaluate(() => DATA.almEntradas[0].itens.map((l) => l.itemId + ':' + l.qtd).join())) === idRol + ':5', 'a entrada guardou o produto certo (o mesmo cadastro) com a quantidade');
  await fecharComprovante().catch(() => {});

  // 2. produto que já tem foto no cadastro: entra sem pedir foto de novo
  await ir('#/almEntrada/nova', '#frmE');
  await page.selectOption('#eForn', 'fx1');
  await escolher(0, 'Correia A42'); await preencher(0, 2, '30');
  ok(await page.locator('[data-eprodfoto]').count() === 0, 'produto que já tem foto no cadastro não pede foto de novo');
  await page.click('#eOk'); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 2, null, { timeout: 15000 });
  await esperaSaldo('Correia A42', 2); ok((await it('Correia A42')).saldo === 2, 'a correia entrou no estoque (saldo 2) sem nova foto');
  await fecharComprovante().catch(() => {});

  // 3. cozinha: foto continua opcional
  await ir('#/almEntrada/nova', '#frmE');
  await page.selectOption('#eForn', 'fx1');
  await escolher(0, 'Arroz tipo 1 5 kg'); await preencher(0, 4, '30');
  ok(await page.locator('[data-eprodfoto]').count() === 0, 'produto da Cozinha não pede foto (opcional)');
  await page.click('#eOk'); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 3, null, { timeout: 15000 });
  await esperaSaldo('Arroz tipo 1 5 kg', 4); ok((await it('Arroz tipo 1 5 kg')).saldo === 4, 'o arroz entrou no estoque da cozinha sem foto');
  await fecharComprovante().catch(() => {});

  // 4. produto novo dentro da entrada: já nasce num grupo que existe (Rolamentos) e a mesma coisa de novo não duplica
  await ir('#/almEntrada/nova', '#frmE');
  await page.click('#eNovoI'); await page.waitForSelector('#niG', { state: 'attached' });
  await page.fill('#niN', 'Rolamento 6306 2RS'); await page.selectOption('#niC', 'Peças e manutenção'); await page.waitForTimeout(200);
  ok(await page.inputValue('#niG') === 'Rolamentos', 'o grupo já vem sugerido pelo nome: Rolamento → grupo Rolamentos que já existe');
  const nIt0 = await page.evaluate(() => DATA.almItens.length);
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almItens.length) === nIt0 && await page.locator('#niF').count() === 1, 'sem a foto o produto novo de almoxarifado não é cadastrado');
  await page.setInputFiles('#niF', { name: 'produto.png', mimeType: 'image/png', buffer: PNG1 });
  await page.waitForFunction(() => document.querySelector('#niP img'), null, { timeout: 5000 });
  await okModal(); await page.waitForFunction((n) => DATA.almItens.length === n + 1, nIt0, { timeout: 10000 });
  const r63 = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.nome === 'Rolamento 6306 2RS'); const g = DATA.almGrupos.find((x) => x.nome === 'Rolamentos'); return { ok: !!i, grupoOk: !!i && !!g && i.grupoId === g.id, foto: !!(i && i.foto && i.foto.id), ngrupos: DATA.almGrupos.length }; });
  ok(r63.ok && r63.grupoOk && r63.foto && r63.ngrupos === 1, 'o produto novo foi para o grupo Rolamentos (sem criar grupo repetido) e guardou a foto');
  await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });

  // 5. o mesmo produto de novo (mesmo nome, categoria e marca): usa o cadastro que já existe
  const nIt1 = await page.evaluate(() => DATA.almItens.length);
  await page.click('#eNovoI'); await page.waitForSelector('#niG', { state: 'attached' });
  await page.fill('#niN', 'Rolamento 6306 2RS'); await page.selectOption('#niC', 'Peças e manutenção');
  await okModal(); await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });
  ok(await page.evaluate(() => DATA.almItens.length) === nIt1, 'produto igual não vira cadastro novo: a entrada usa o que já existe');
  const idR63 = await idDe('Rolamento 6306 2RS');
  await page.waitForFunction((id) => [...document.querySelectorAll('#eItens [data-ei="itemId"]')].some((s) => s.value === id), idR63, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate((id) => [...document.querySelectorAll('#eItens [data-ei="itemId"]')].some((s) => s.value === id), idR63), 'a linha da entrada ficou com o produto que já existia');

  // 6. produto de uma família que ainda não tem grupo: o grupo é criado pelo nome
  await page.click('#eNovoI'); await page.waitForSelector('#niG', { state: 'attached' });
  await page.fill('#niN', 'Disjuntor bipolar 32 A'); await page.selectOption('#niC', 'Peças e manutenção'); await page.waitForTimeout(200);
  ok(await page.inputValue('#niG') === 'Disjuntores', 'sem grupo parecido, a sugestão é a primeira palavra no plural: Disjuntores');
  await page.setInputFiles('#niF', { name: 'produto.png', mimeType: 'image/png', buffer: PNG1 });
  await page.waitForFunction(() => document.querySelector('#niP img'), null, { timeout: 5000 });
  await okModal(); await page.waitForFunction(() => DATA.almItens.some((x) => x.nome === 'Disjuntor bipolar 32 A'), null, { timeout: 10000 });
  await page.waitForFunction(() => DATA.almGrupos.some((g) => g.nome === 'Disjuntores'), null, { timeout: 10000 });
  ok(await page.evaluate(() => { const i = DATA.almItens.find((x) => x.nome === 'Disjuntor bipolar 32 A'); const g = DATA.almGrupos.find((x) => x.nome === 'Disjuntores'); return !!i && !!g && i.grupoId === g.id && g.categoria === 'Peças e manutenção'; }), 'o grupo Disjuntores foi criado na categoria certa e o produto novo está dentro dele');
  await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });

  // 7. Entrada de produtos já cadastrados (sem compra): mesma regra da foto
  await ir('#/almSemCompra', '.als-ops'); await page.click('.als-ops [data-lanc]'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  await page.fill('#lpQ', 'mancal'); await page.waitForTimeout(150);
  const cb = page.locator('#lpL [data-pk]:not(:checked)').first(); const idMan = await cb.getAttribute('data-pk'); await cb.click();
  await page.waitForSelector(`[data-pq="${idMan}"]`); await page.fill(`[data-pq="${idMan}"]`, '3');
  ok(await page.locator(`[data-pkfoto="${idMan}"]`).count() === 1, 'na entrada de produtos já cadastrados, o produto sem foto mostra “Tirar foto do produto”');
  const nAj0 = await page.evaluate(() => DATA.almAjustes.length);
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almAjustes.length) === nAj0 && await page.locator('#lpQ').count() === 1, 'sem a foto a entrada não é lançada e a janela continua aberta');
  await page.setInputFiles(`[data-pkfoto="${idMan}"]`, { name: 'produto.png', mimeType: 'image/png', buffer: PNG1 });
  await page.waitForFunction((id) => document.querySelector(`[data-pkfoto="${id}"]`) && document.querySelector('#lpL .lia-foto img'), idMan, { timeout: 5000 });
  await okModal(); await page.waitForFunction((n) => DATA.almAjustes.length === n + 1, nAj0, { timeout: 10000 });
  await esperaSaldo('Mancal UCP 205', 3);
  const man = await it('Mancal UCP 205');
  ok(man.saldo === 3 && !!(man.foto && man.foto.id), 'com a foto a entrada soma no estoque (saldo 3) e a foto vai para o cadastro');
  await fecharComprovante().catch(() => {});

  // 8. a foto do cupom ou da nota segue opcional: as entradas acima foram gravadas sem ela
  ok(await page.evaluate(() => DATA.almEntradas.every((e) => !e.anexo)), 'nenhuma das compras precisou da foto do cupom ou da nota (opcional)');
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
