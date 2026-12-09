#!/usr/bin/env node
// Teste de ponta a ponta da V213 (08/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   menos portas no Almoxarifado: "Entrada de compra", "Entrada sem compra" e "Lançar saída" no menu; Entradas,
//   Requisições, Movimentações e Ajustes juntos no Histórico; as três portas no Início; aviso de contagem em dobro;
//   aviso de compra sem conta a pagar; marca na janelinha de produto novo. As telas de ver o estoque não mudam.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-portas.mjs [pasta-das-capturas]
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
const foto = (n) => page.screenshot({ path: join(OUT, 'portas-' + n + '.png'), fullPage: false });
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

const abas = () => page.evaluate(() => [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => a.textContent.trim()));
const abaOn = () => page.evaluate(() => { const a = document.querySelector('.sv-abas .dir-aba.on'); return a ? a.textContent.trim() : ''; });
const barra = () => page.evaluate(() => [...document.querySelectorAll('.alm-hist-nav a')].map((a) => a.textContent.trim() + (a.classList.contains('on') ? '*' : '')));
try {
  // 0. dados de exemplo
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    await mk({ nome: 'Rolamento 6205 2RS', categoria: 'Peças e manutenção', unidade: 'unidade', marca: 'SKF' });
    await mk({ nome: 'Disjuntor bipolar 32 A', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ nome: 'Graxa para rolamento', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fx1', nome: 'Casa de Peças Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 3 && DATA.almFornecedores.length === 1, null, { timeout: 10000 });
  const hojeIso = await page.evaluate(() => hoje());
  const idDe = (nome) => page.evaluate((n) => DATA.almItens.find((x) => x.nome === n).id, nome);

  // 1. o menu: duas portas de entrada, uma de saída, o Histórico; as telas de ver o estoque continuam
  await ir('#/setor-almox', '.alm-portas');
  const t = await abas();
  ok(['Entrada de compra', 'Entrada sem compra', 'Lançar saída', 'Histórico'].every((x) => t.includes(x)), 'o menu tem Entrada de compra, Entrada sem compra, Lançar saída e Histórico: ' + t.join(' · '));
  ok(!['Nova entrada', 'Lançamento Inteligente por Foto', 'Entradas', 'Requisições', 'Movimentações', 'Ajustes'].some((x) => t.includes(x)), 'as abas antigas de entrar, foto da nota e histórico saíram do menu (viraram botão e barra)');
  ok(['Estoque / Produtos', 'Cozinha', 'Limpeza', 'Saldo em tabela', 'Itens', 'Grupos de materiais', 'Contas a pagar', 'EPIs', 'Fornecedores', 'Relatórios'].every((x) => t.includes(x)), 'as telas de ver o estoque e os cadastros continuam no menu, como eram');
  ok(await page.evaluate(() => [...document.querySelectorAll('.alm-portas a')].map((a) => a.getAttribute('href')).join(',')) === '#/almEntrada/nova,#/almSemCompra,#/almLancSaida,#/almIA', 'o Início tem as quatro portas: compra, produto sem compra, saída e Lançar por foto');
  ok(await page.evaluate(() => (document.querySelector('.alm-portas a[href="#/almIA"] b') || {}).textContent) === 'Lançar por foto', 'a quarta porta se chama Lançar por foto e abre a leitura da nota');
  await foto('01-inicio');

  // 2. o Histórico: uma aba, uma barra com as quatro telas de antes
  await ir('#/almEntradas', '.alm-hist-nav');
  ok((await barra()).join(',') === 'Entradas*,Requisições,Movimentações,Ajustes' && await abaOn() === 'Histórico', 'Entradas: barra do Histórico com as quatro telas, Entradas marcada, aba Histórico marcada');
  for (const [rota, esperado] of [['#/almReqSemana', 'Requisições'], ['#/almMov', 'Movimentações'], ['#/almAjustes', 'Ajustes']]) {
    await ir(rota, '.alm-hist-nav');
    ok((await barra()).includes(esperado + '*') && await abaOn() === 'Histórico', `${esperado}: a barra marca a tela certa e o menu continua em Histórico`);
  }
  await page.click('.alm-hist-nav a[href="#/almEntradas"]'); await page.waitForTimeout(500);
  ok((await page.evaluate(() => location.hash)) === '#/almEntradas', 'tocar em Entradas na barra abre a lista de entradas');
  await foto('02-historico');

  // 3. a Entrada de compra: foto da nota e "Não é compra?" dentro dela; sem barra de histórico
  await ir('#/almEntrada/nova', '#frmE');
  ok(await abaOn() === 'Entrada de compra' && await page.locator('.alm-hist-nav').count() === 0, 'a compra marca a aba Entrada de compra e não mostra a barra do Histórico');
  ok(await page.locator('.sec-cab a[href="#/almIA"]').count() === 1 && /Tirar foto da nota/.test(await page.textContent('.sec-cab')) && await page.locator('.sec-cab a[href="#/almSemCompra"]').count() === 1, 'a compra tem "Tirar foto da nota" e "Não é compra?"');
  await page.evaluate(() => { location.hash = '#/almIA'; }); await page.waitForSelector('#liaZona', { timeout: 8000 });
  ok(await abaOn() === 'Entrada de compra', 'a tela da foto da nota fica dentro da aba Entrada de compra');

  // 4. a Entrada sem compra
  await ir('#/almSemCompra', '.als-ops');
  ok(await abaOn() === 'Entrada sem compra' && await page.locator('.als-ops [data-foto]').count() === 1 && await page.locator('.als-ops [data-lanc]').count() === 1, 'a tela tem Cadastrar por foto e Entrada de produtos já cadastrados');
  await foto('03-sem-compra');
  await page.click('.als-ops [data-lanc]'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  ok(/Entrada sem compra/.test(await page.innerText('.veu .modal h3, .veu .modal')) && await page.inputValue('#lpMot') === 'Saldo inicial' && await page.locator('#lpCmp').count() === 0, 'a janela é a da entrada sem compra: começa em Saldo inicial e não tem fornecedor nem pagamento');
  ok(await page.evaluate(() => ![...document.querySelectorAll('#lpMotL option')].some((o) => /^compra/i.test(o.value)) && ![...document.querySelectorAll('[data-chip="lpMot"]')].some((b) => /^compra/i.test(b.dataset.v))), '“Compra” não é opção de origem nesta porta');
  const idSob = await marcar('graxa', 3);
  await page.fill('#lpMot', 'Compra'); await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almAjustes.length === 0 && DATA.almEntradas.length === 0) && await page.locator('#lpQ').count() === 1, 'escrever “Compra” aqui não grava nada: compra se lança na Entrada de compra');
  await page.fill('#lpMot', 'Sobra encontrada'); await okModal();
  await page.waitForFunction(() => DATA.almAjustes.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  const aj1 = await page.evaluate(() => DATA.almAjustes[0]);
  ok(aj1.tipo === 'entrada' && aj1.qtd === 3 && aj1.motivo === 'Sobra encontrada' && await page.evaluate(() => DATA.almEntradas.length === 0 && DATA.fTitulos.length === 0), 'sobra encontrada vira ajuste de entrada: sem fornecedor e sem boleto');
  await page.waitForFunction(() => /Sobra encontrada/.test(document.querySelector('#svCorpo').innerText), null, { timeout: 8000 }).catch(() => {});
  ok(/Sobra encontrada/.test(await textoTela()), 'a entrada aparece em "Últimas entradas sem compra"');

  // 5. contagem em dobro: o produto entrou por nota há pouco e agora vem como saldo inicial
  const idDisj = await idDe('Disjuntor bipolar 32 A');
  await page.evaluate(async ([id, hoje]) => { await gravar('almEntradas', { id: 'ent_d1', data: hoje, fornecedorId: 'fx1', nota: '777', itens: [{ itemId: id, qtd: 5, preco: 10 }], frete: 0, total: 50, forma: 'prazo', parcelas: [], finTitulos: ['t_x'], criadoEm: new Date().toISOString() }, null); }, [idDisj, hojeIso]);
  await page.waitForFunction(() => DATA.almEntradas.length === 1, null, { timeout: 10000 });
  ok(/entrou por compra/.test(await page.evaluate((id) => ALMOX_V213.dobroSem([id]), idDisj)) && (await page.evaluate((id) => ALMOX_V213.dobroSem([id]), idDisj)).includes('nota 777'), 'o aviso conhece a compra recente do produto (nota 777)');
  await ir('#/almSemCompra', '.als-ops'); await page.click('.als-ops [data-lanc]'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  await marcar('disjuntor', 5); await okModal();
  await page.waitForSelector('.veu h3:has-text("Contagem em dobro?")', { timeout: 5000 });
  ok(/entrou por compra em/.test(await page.innerText('.veu:last-of-type .modal p')) && await page.evaluate(() => DATA.almAjustes.length === 1), 'saldo inicial de produto que entrou por nota avisa “Contagem em dobro?” e ainda não grava');
  await foto('04-dobro');
  await page.locator('.veu [data-r="0"]').last().click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => DATA.almAjustes.length === 1) && await page.locator('#lpQ').count() === 1, 'cancelar o aviso não grava e a janela continua aberta');
  await okModal(); await page.waitForSelector('.veu h3:has-text("Contagem em dobro?")', { timeout: 5000 }); await page.locator('.veu [data-r="1"]').last().click();
  await page.waitForFunction(() => DATA.almAjustes.length === 2, null, { timeout: 10000 }); await fecharComprovante();
  ok(await page.evaluate(() => DATA.almAjustes.some((a) => a.motivo === 'Saldo inicial' && a.qtd === 5)), '“Somar mesmo assim” grava o saldo inicial');
  // o contrário: a nota traz produto que já tem saldo inicial recente
  const rolId = await idDe('Rolamento 6205 2RS');
  await page.evaluate(async ([id, hoje]) => { await gravarRegistro('almAjustes', { ...MODS.almAjustes.padrao(), id: novoId(), itemId: id, data: hoje, tipo: 'entrada', qtd: 4, motivo: 'Saldo inicial (cadastro por foto)' }, null, true); }, [rolId, hojeIso]);
  await page.waitForFunction(() => DATA.almAjustes.length === 3, null, { timeout: 10000 });
  const av = await page.evaluate(([id, hoje]) => ALMOX_V52.conferirE({ id: null, data: hoje, fornecedorId: 'fx1', nota: '', itens: [{ itemId: id, qtd: 2, preco: 30 }], frete: '', forma: 'prazo', nParc: 1, venc1: addDias(hoje, 10) }).avisos, [rolId, hojeIso]);
  ok(av.some((m) => /Possível contagem em dobro/.test(m) && /Rolamento 6205 2RS/.test(m)), 'a compra de produto com saldo inicial recente avisa “Possível contagem em dobro”');
  const av2 = await page.evaluate(([id, hoje]) => ALMOX_V52.conferirE({ id: 'x', data: hoje, fornecedorId: 'fx1', nota: '', itens: [{ itemId: id, qtd: 2, preco: 30 }], frete: '', forma: 'prazo', nParc: 1, venc1: addDias(hoje, 10) }).avisos, [await idDe('Graxa para rolamento'), hojeIso]);
  ok(!av2.some((m) => /contagem em dobro/i.test(m)), 'produto sem saldo inicial recente não gera aviso');

  // 6. compra sem conta a pagar: aviso no Início, com o caminho para lançar a conta
  await page.evaluate(async ([id, hoje]) => { await gravar('almEntradas', { id: 'ent_sem', data: hoje, fornecedorId: 'fx1', nota: '220844', itens: [{ itemId: id, qtd: 1, preco: 2347.2 }], frete: 0, total: 2347.2, forma: 'prazo', parcelas: [], finTitulos: [], criadoEm: new Date().toISOString() }, null); }, [await idDe('Graxa para rolamento'), hojeIso]);
  await page.waitForFunction(() => DATA.almEntradas.length === 2, null, { timeout: 10000 });
  await ir('#/setor-almox', '.alm-portas');
  const txtIni = await textoTela();
  ok(/1 compra sem conta a pagar/.test(txtIni) && /nota 220844/.test(txtIni) && await page.locator('a[href="#/almEntrada/ent_sem"]').count() >= 1, 'o Início avisa a compra sem conta a pagar (nota 220844) e leva até ela');
  await ir('#/almEntrada/ent_sem', '#svCorpo'); await page.waitForTimeout(400);
  ok(/Sem conta a pagar/.test(await textoTela()) && await page.locator('#edFin').count() === 1, 'a entrada mostra “Sem conta a pagar” e tem o botão de lançar a conta');
  await foto('05-sem-conta');

  // 7. janelinha de produto novo da compra: marca
  await ir('#/almEntrada/nova', '#frmE');
  await page.evaluate(() => ALM_V56.modalNovoItem('', () => {})); await page.waitForSelector('#niM');
  ok(await page.locator('#niM').count() === 1, 'a janelinha de produto novo tem o campo Marca');
  await page.fill('#niN', 'Disjuntor bipolar 32 A'); await page.selectOption('#niC', 'Peças e manutenção'); await page.fill('#niM', 'Steck');
  const nIt0 = await page.evaluate(() => DATA.almItens.length);
  await okModal(); await page.waitForSelector('.veu h3:has-text("Já existe este produto sem marca")', { timeout: 5000 });
  await page.locator('.veu [data-r="1"]').last().click();
  await page.waitForFunction((n) => DATA.almItens.length === n + 1, nIt0, { timeout: 10000 });
  ok(await page.evaluate(() => DATA.almItens.filter((i) => i.nome === 'Disjuntor bipolar 32 A').map((i) => i.marca || '-').sort().join(',')) === '-,Steck', 'mesma descrição com marca diferente vira produto novo, com o saldo separado');
  await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });
  await page.evaluate(() => ALM_V56.modalNovoItem('', () => {})); await page.waitForSelector('#niM');
  await page.fill('#niN', 'Rolamento 6205 2RS'); await page.selectOption('#niC', 'Peças e manutenção');
  await okModal(); await page.waitForSelector('.veu h3:has-text("Já existe este produto com marca")', { timeout: 5000 });
  await page.locator('.veu [data-r="0"]').last().click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => DATA.almItens.filter((i) => i.nome === 'Rolamento 6205 2RS').length) === 1, 'item sem marca com nome igual ao de um item com marca pergunta antes e, cancelado, não grava');
  await fecharModal(); await fecharModal();

  // 7b. V216: "Cadastrar item novo" da Entrada de compra pede a foto do produto (obrigatória no almoxarifado; Cozinha e Limpeza, opcional)
  const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await ir('#/almEntrada/nova', '#frmE');
  await page.evaluate(() => { APP.assets = { upload: async (f) => ({ id: 'blob-prod-' + f.size, contentType: f.type, sizeBytes: f.size }) }; });
  await page.click('#eNovoI'); await page.waitForSelector('#niF', { state: 'attached' });
  ok(await page.locator('#niF').count() === 1 && /Tirar foto do produto/.test(await page.locator('#niP').textContent()) && await page.locator('.veu').count() === 1 && /almoxarifado\/?#?\/?almEntrada|almEntrada/.test(await page.evaluate(() => location.hash)), 'o Cadastrar item novo da Entrada de compra abre aqui mesmo, com o botão Tirar foto do produto');
  await page.fill('#niN', 'Fita isolante 20 m'); await page.selectOption('#niC', 'Peças e manutenção');
  const nIt1 = await page.evaluate(() => DATA.almItens.length);
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almItens.length) === nIt1 && await page.locator('#niF').count() === 1, 'sem a foto, o item de almoxarifado não é cadastrado e a janela continua aberta');
  await page.setInputFiles('#niF', { name: 'produto.png', mimeType: 'image/png', buffer: PNG1 });
  await page.waitForFunction(() => document.querySelector('#niP img'), null, { timeout: 5000 });
  await okModal(); await page.waitForFunction((n) => DATA.almItens.length === n + 1, nIt1, { timeout: 10000 });
  const fi = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.nome === 'Fita isolante 20 m'); return { foto: !!(i && i.foto && i.foto.id), id: i && i.id }; });
  ok(fi.foto, 'com a foto, o item é cadastrado e a foto fica guardada no item');
  await page.waitForFunction((id) => [...document.querySelectorAll('#eItens [data-ei="itemId"]')].some((s) => s.value === id), fi.id, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate((id) => [...document.querySelectorAll('#eItens [data-ei="itemId"]')].some((s) => s.value === id), fi.id), 'o item novo já aparece marcado na linha da entrada');
  await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });
  await page.click('#eNovoI'); await page.waitForSelector('#niF', { state: 'attached' });
  await page.fill('#niN', 'Pano de prato 40 cm'); await page.selectOption('#niC', 'Cozinha');
  await okModal(); await page.waitForFunction((n) => DATA.almItens.length === n + 2, nIt1, { timeout: 10000 });
  ok(true, 'item de Cozinha sem foto é cadastrado (foto opcional na Cozinha e na Limpeza)');
  await page.waitForFunction(() => !document.querySelector('.veu'), null, { timeout: 8000 });

  // 8. o que não mudou: as telas de ver o estoque abrem e têm os mesmos botões
  for (const [rota, sel] of [['#/almProdutos', '#prEnt'], ['#/almCozinha', '#prEnt'], ['#/almLimpeza', '#prEnt'], ['#/almEstoque', '#svCorpo'], ['#/almItens', '#svCorpo'], ['#/almGrupos', '#svCorpo']]) {
    await ir(rota, sel); ok(await page.locator('.alm-hist-nav').count() === 0 && (await textoTela()).length > 40, `${rota} abre como sempre, sem a barra do Histórico`);
  }
  await ir('#/almProdutos', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  ok(await page.inputValue('#lpMot') === 'Compra' && await page.locator('#lpCmp').isVisible(), 'o Lançar entrada do Estoque / Produtos continua como era (começa em Compra, com fornecedor e pagamento)');
  await fecharModal();
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
