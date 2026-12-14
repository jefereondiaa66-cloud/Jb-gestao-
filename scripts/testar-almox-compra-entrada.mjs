#!/usr/bin/env node
// Teste de ponta a ponta da V193 (07/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   a entrada de produtos do Estoque / Produtos, da Cozinha e da Limpeza, quando é COMPRA, grava a mesma entrada da
//   "Nova entrada": itens no estoque, "Compras de hoje" e conta a pagar (boleto) no Financeiro.
//   Saldo inicial, sobra e devolução continuam como ajuste sem compra (sem fornecedor e sem boleto).
// Uso: node scripts/construir.mjs && node scripts/testar-almox-compra-entrada.mjs [pasta-das-capturas]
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
const foto = (n) => page.screenshot({ path: join(OUT, 'compra-entrada-' + n + '.png'), fullPage: false });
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
try {
  // 0. dados de exemplo
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    await mk({ nome: 'Rolamento 6205 2RS', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ nome: 'Arroz tipo 1 5 kg', categoria: 'Cozinha', tipoCoz: 'Mercearia', unidade: 'pacote' });
    await mk({ nome: 'Detergente neutro 500 ml', categoria: 'Limpeza', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fx1', nome: 'Casa de Peças Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almFornecedores', { id: 'fx2', nome: 'Mercadinho Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 3 && DATA.almFornecedores.length === 2, null, { timeout: 10000 });
  const hojeIso = await page.evaluate(() => hoje());
  const venc = await page.evaluate(() => addDias(hoje(), 15));
  const tit = () => page.evaluate(() => DATA.fTitulos.map((t) => ({ valor: t.valor, venc: t.vencimento, ent: t.almEntradaId || '', cond: t.condicaoT, pag: (t.pagamentos || []).length, parcela: t.parcela || 1, parcelas: t.parcelas || 1, orig: t.setorOrigem, benef: t.beneficiarioNome })));
  const toastErro = () => page.evaluate(() => { const t = [...document.querySelectorAll('.toast, [role="alert"], .toasts *')].map((e) => e.textContent).join(' | '); return t; });

  // 1. Estoque / Produtos: a janela de entrada já começa em "Compra" e mostra fornecedor e pagamento
  await page.evaluate(() => { APP.assets = { upload: async (f) => ({ id: 'blob-nota-1', contentType: f.type, sizeBytes: f.size }) }; });
  await ir('#/almProdutos', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  ok(await page.inputValue('#lpMot') === 'Compra' && await page.locator('#lpCmp').isVisible(), 'a entrada começa em "Compra" e mostra o bloco do fornecedor e do pagamento');
  ok(/Sem o preço\?/.test(await page.innerText('.veu')) && await page.locator('#lpForn').count() === 1 && await page.locator('#lpForma').count() === 1, 'a janela explica o preço em branco e tem fornecedor e pagamento');
  ok(await page.locator('[data-lpvis="prazo"]').isVisible() && !(await page.locator('[data-lpvis="vista"]').isVisible()), 'a prazo mostra parcelas e vencimento; o pagamento à vista fica escondido');
  ok(await page.locator('#lpFotoW').count() === 1 && /foto do cupom ou da nota/i.test(await page.textContent('#lpFotoW')) && await page.locator('#lpFotoW input[data-lpfoto]').count() === 2 && /tirar foto/i.test(await page.textContent('#lpFotoW')), 'a compra pede a foto do cupom ou da nota, com "Anexar foto/PDF" e "Tirar foto" como na Nova entrada');
  const idRol = await marcar('rolamento', 10); await page.fill(`[data-pp="${idRol}"]`, '25');
  await page.evaluate(() => { const m = document.querySelector('.veu .modal'); const b = m && m.querySelector('#lpCmp'); if (b) b.scrollIntoView({ block: 'end' }); }); await page.waitForTimeout(150); await foto('01-janela-compra');

  // 2. compra sem fornecedor, ou sem preço, não grava nada
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almEntradas.length === 0 && DATA.almAjustes.length === 0) && await page.locator('#lpCmp').count() === 1, 'sem fornecedor não grava e a janela continua aberta');
  await page.selectOption('#lpForn', 'fx1'); await page.fill(`[data-pp="${idRol}"]`, '');
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almEntradas.length === 0 && DATA.almAjustes.length === 0) && await page.locator('#lpCmp').count() === 1, 'sem preço a compra não grava (o preço forma o boleto)');

  // 3. compra a prazo em 2 parcelas: entrada, estoque, conta a pagar
  await page.fill(`[data-pp="${idRol}"]`, '25'); await page.fill('#lpNota', '1234'); await page.fill('#lpNP', '2'); await page.fill('#lpV1', venc);
  await page.fill('#lpQuem', 'Paulo');
  await page.setInputFiles('#lpFotoW input[data-lpfoto] >> nth=0', { name: 'nota-1234.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') });
  await page.waitForFunction(() => /nota-1234\.png/.test((document.querySelector('#lpFotoW') || {}).innerText || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/nota-1234\.png/.test(await page.innerText('#lpFotoW')) && (await page.locator('#lpFotoRm').count()) === 1, 'a foto anexada aparece com o nome do arquivo e o botão Remover');
  await okModal(); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 1 && DATA.fTitulos.length === 2, null, { timeout: 15000 }); await fecharComprovante();
  const e1 = await page.evaluate(() => DATA.almEntradas[0]);
  ok(!!e1.anexo && e1.anexo.id === 'blob-nota-1' && e1.anexo.nome === 'nota-1234.png', 'a foto do cupom ou da nota ficou gravada na compra');
  ok(e1.fornecedorId === 'fx1' && e1.nota === '1234' && e1.total === 250 && e1.forma === 'prazo' && e1.parcelas.length === 2 && e1.data === hojeIso && e1.recebedor === 'Paulo', 'a compra gravou fornecedor, nota, total R$ 250, 2 parcelas e quem trouxe');
  ok((await page.evaluate(() => DATA.almAjustes.length)) === 0, 'a compra não criou ajuste de estoque (nada em dobro)');
  await esperaSaldo('Rolamento 6205 2RS', 10);
  ok((await it('Rolamento 6205 2RS')).saldo === 10 && Math.abs((await it('Rolamento 6205 2RS')).cm - 25) < 1e-9, 'o rolamento entrou no estoque: 10 a R$ 25,00 de custo médio');
  const t1 = await tit(); 
  ok(t1.length === 2 && t1.every((t) => t.valor === 125 && t.ent === e1.id && t.pag === 0 && t.orig === 'Almoxarifado / Cozinha' && t.benef === 'Casa de Peças Exemplo') && t1.map((t) => t.parcela).sort().join() === '1,2' && t1.some((t) => t.venc === venc), 'o boleto virou 2 contas a pagar de R$ 125,00 no Financeiro, em aberto, no setor Almoxarifado / Cozinha');

  // 4. "Compras de hoje" no início do almoxarifado e na lista de entradas
  await ir('#/setor-almox', '.almp-hero'); let tx = await textoTela();
  ok(/Compras de hoje[\s\S]{0,40}R\$\s*250,00[\s\S]{0,60}1 compra/.test(tx), '"Compras de hoje" mostra R$ 250,00 e 1 compra');
  await page.click('[data-almhoje="compras"]'); await page.waitForTimeout(300);
  ok(/Casa de Peças Exemplo/.test(await page.innerText('.alh-modal')) && /nota 1234/.test(await page.innerText('.alh-modal')), 'tocar no card lista a compra com o fornecedor e a nota');
  await page.click('.alh-x'); await page.waitForTimeout(200);
  await ir('#/almEntradas', '#svCorpo'); ok(/Casa de Peças Exemplo/.test(await textoTela()), 'a compra está na lista de Entradas');
  await ir('#/almProdutos', '#prL'); await page.click('#prL .apr-card >> nth=0'); await page.waitForTimeout(300);
  ok(/Entrada \(compra\)|Compra|Entrada/.test(await page.innerText('.veu')), 'o último lançamento do produto mostra a entrada');
  await fecharModal();

  // 5. Cozinha, à vista: já nasce paga
  await ir('#/almCozinha', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  const idArroz = await marcar('arroz', 4); await page.fill(`[data-pp="${idArroz}"]`, '30');
  await page.selectOption('#lpForn', 'fx2'); await page.selectOption('#lpForma', 'vista');
  ok(await page.locator('[data-lpvis="vista"]').isVisible() && !(await page.locator('[data-lpvis="prazo"]').isVisible()), 'à vista mostra "pago via" e a conta; esconde parcelas');
  await okModal(); await page.waitForTimeout(500);
  ok((await page.evaluate(() => DATA.almEntradas.length)) === 1, 'à vista sem a conta de onde saiu o dinheiro não grava');
  await page.selectOption('#lpConta', { index: 1 });
  await okModal(); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 2, null, { timeout: 15000 }); await fecharComprovante();
  await page.waitForFunction(() => DATA.fTitulos.length === 3, null, { timeout: 10000 });
  const t2 = (await tit()).filter((t) => t.benef === 'Mercadinho Exemplo');
  ok(t2.length === 1 && t2[0].valor === 120 && t2[0].pag === 1 && t2[0].venc === hojeIso, 'a compra da cozinha à vista (4 × R$ 30,00) gerou uma conta de R$ 120,00 já paga');
  await esperaSaldo('Arroz tipo 1 5 kg', 4); ok((await it('Arroz tipo 1 5 kg')).saldo === 4, 'o arroz entrou no estoque da cozinha');
  ok(await page.evaluate(() => { const e = DATA.almEntradas.find((x) => x.fornecedorId === 'fx2'); return !!e && !e.anexo; }), 'a compra seguinte não herda a foto da anterior');

  // 6. Limpeza com fornecedor cadastrado na hora
  await ir('#/almLimpeza', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  const idDet = await marcar('detergente', 12); await page.fill(`[data-pp="${idDet}"]`, '2.5');
  await page.click('[data-lpnf]'); await page.waitForSelector('#nfN'); await page.fill('#nfN', 'Distribuidora Limpa Tudo'); await okModal();
  await page.waitForFunction(() => DATA.almFornecedores.length === 3, null, { timeout: 10000 });
  await page.waitForFunction(() => { const s = document.querySelector('#lpForn'); return !!s && /Limpa Tudo/.test(s.selectedOptions[0] ? s.selectedOptions[0].textContent : ''); }, null, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate(() => { const s = document.querySelector('#lpForn'); return !!s && /Limpa Tudo/.test(s.selectedOptions[0] ? s.selectedOptions[0].textContent : ''); }), 'o fornecedor novo é cadastrado e já fica escolhido na compra');
  await okModal(); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 3, null, { timeout: 15000 }); await fecharComprovante();
  await page.waitForFunction(() => DATA.fTitulos.length === 4, null, { timeout: 10000 });
  const t3 = (await tit()).filter((t) => t.benef === 'Distribuidora Limpa Tudo');
  ok(t3.length === 1 && t3[0].valor === 30 && t3[0].pag === 0 && t3[0].parcelas === 1, 'a compra da limpeza (12 × R$ 2,50) gerou 1 boleto de R$ 30,00 em aberto');

  // 7. o que não é compra continua sem fornecedor e sem boleto
  await ir('#/almProdutos', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  await marcar('rolamento', 3); await page.locator('[data-chip="lpMot"]', { hasText: 'Sobra encontrada' }).click(); await page.waitForTimeout(150);
  ok(!(await page.locator('#lpCmp').isVisible()), 'ao trocar para "Sobra encontrada" o bloco da compra some');
  await okModal(); await page.waitForFunction(() => DATA.almAjustes.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  const resto = await page.evaluate(() => ({ ent: DATA.almEntradas.length, tit: DATA.fTitulos.length, aj: DATA.almAjustes[0] }));
  ok(resto.ent === 3 && resto.tit === 4 && resto.aj.motivo === 'Sobra encontrada' && resto.aj.tipo === 'entrada', 'sobra encontrada virou ajuste de entrada: sem compra e sem conta a pagar');
  await esperaSaldo('Rolamento 6205 2RS', 13); ok((await it('Rolamento 6205 2RS')).saldo === 13, 'o saldo do rolamento soma a compra (10) e a sobra (3)');

  // 8. "Compras de hoje" soma as três compras
  await ir('#/setor-almox', '.almp-hero'); tx = await textoTela();
  ok(/Compras de hoje[\s\S]{0,40}R\$\s*400,00[\s\S]{0,60}3 compras/.test(tx), '"Compras de hoje" soma as 3 compras (R$ 250 + R$ 120 + R$ 30 = R$ 400,00)');

  // 9. a janela cabe na tela do celular
  await page.setViewportSize({ width: 390, height: 780 });
  await ir('#/almProdutos', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpCmp'); await page.waitForTimeout(300);
  const larg = await page.evaluate(() => { const m = document.querySelector('.veu .modal'); return m ? [m.scrollWidth, m.clientWidth, document.documentElement.scrollWidth] : null; });
  ok(!!larg && larg[0] <= larg[1] + 1 && larg[2] <= 391, 'a janela da compra cabe na largura do celular (390)');
  await page.evaluate(() => { const b = document.querySelector('#lpCmp'); if (b) b.scrollIntoView({ block: 'end' }); }); await page.waitForTimeout(150); await foto('02-celular'); await fecharModal();
  await page.setViewportSize({ width: 1280, height: 900 });

  // 10. banco central
  const banco = await page.evaluate(() => { const t = {}; window.__srv.estado.docs.forEach((d, k) => { if (k.startsWith('alm/')) { const s = JSON.stringify(d.dados); for (const j of ['entrada', 'ajuste', 'fornecedor']) t[j] = (t[j] || 0) + (s.split('"jbt":"' + j + '"').length - 1); } }); return t; });
  ok(banco.entrada === 3 && banco.ajuste === 1 && banco.fornecedor === 3, 'banco central recebeu 3 entradas, 1 ajuste e 3 fornecedores: ' + JSON.stringify(banco));

  // 11. V195: produto novo cadastrado de dentro da entrada, sem fechá-la, e já marcado nela
  await ir('#/almCozinha', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  ok(await page.locator('[data-lpnovo]').count() === 1, 'a janela de entrada tem o botão "Cadastrar produto novo"');
  const idArroz2 = await marcar('arroz', 2); await page.fill(`[data-pp="${idArroz2}"]`, '30');
  await page.evaluate(() => { const m = document.querySelector('.veu .modal'); if (m) m.scrollTop = 0; }); await page.waitForTimeout(150); await foto('04-entrada-com-botao-novo-produto');
  const nAj0 = await page.evaluate(() => DATA.almAjustes.length), nIt0 = await page.evaluate(() => DATA.almItens.length);
  await page.click('[data-lpnovo]'); await page.waitForSelector('#fpNome');
  ok(await page.locator('.veu').count() === 2 && await page.inputValue('#fpNome') === 'arroz', 'o cadastro abre por cima da entrada, já com o que foi digitado na busca');
  await page.fill('#fpNome', 'Feijão carioca 1 kg'); await page.selectOption('#fpTipo', { index: 1 }); await page.fill('#fpQtd', '6'); await page.fill('#fpPreco', '8');
  await foto('03-cadastro-na-entrada');
  await okModal();
  await page.waitForFunction((n) => DATA.almItens.length === n + 1, nIt0, { timeout: 12000 });
  await page.waitForFunction(() => document.querySelectorAll('.veu').length === 1 && !document.querySelector('#fpNome'), null, { timeout: 8000 }).catch(() => {});
  const idFeijao = await page.evaluate(() => (DATA.almItens.find((x) => x.nome === 'Feijão carioca 1 kg') || {}).id || '');
  ok(!!idFeijao && await page.locator('#fpNome').count() === 0 && await page.locator('#lpQ').count() === 1, 'depois de salvar o produto, o cadastro fecha e a entrada continua aberta');
  await page.waitForFunction((id) => { const q = document.querySelector(`[data-pq="${id}"]`), p = document.querySelector(`[data-pp="${id}"]`); return !!q && !!p && q.value === '6' && p.value === '8'; }, idFeijao, { timeout: 8000 }).catch(() => {});
  ok(await page.inputValue(`[data-pq="${idArroz2}"]`) === '2' && await page.inputValue(`[data-pp="${idArroz2}"]`) === '30', 'o que já estava marcado na entrada (arroz, 2 × R$ 30) continua lá');
  ok(await page.inputValue(`[data-pq="${idFeijao}"]`) === '6' && await page.inputValue(`[data-pp="${idFeijao}"]`) === '8', 'o produto novo já vem marcado, com a quantidade (6) e o preço (R$ 8) informados no cadastro');
  ok((await page.evaluate(() => DATA.almAjustes.length)) === nAj0, 'o cadastro de dentro da entrada não cria saldo inicial (nada em dobro)');
  await page.selectOption('#lpForn', 'fx2');
  await okModal(); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 4 && DATA.fTitulos.length === 5, null, { timeout: 15000 }); await fecharComprovante();
  const e4 = await page.evaluate(() => DATA.almEntradas.find((x) => x.itens.length === 2 && x.fornecedorId === 'fx2'));
  ok(!!e4 && e4.total === 108 && e4.itens.some((l) => l.itemId === idFeijao && l.qtd === 6 && l.preco === 8), 'a compra grava os dois produtos: 2 × R$ 30 + 6 × R$ 8 = R$ 108,00');
  await esperaSaldo('Feijão carioca 1 kg', 6); ok((await it('Feijão carioca 1 kg')).saldo === 6 && (await it('Feijão carioca 1 kg')).categoria === 'Cozinha', 'o feijão novo entrou no estoque da cozinha com 6');
  ok((await tit()).some((t) => t.valor === 108 && t.benef === 'Mercadinho Exemplo'), 'o boleto da compra com o produto novo (R$ 108,00) foi para o Financeiro');
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
