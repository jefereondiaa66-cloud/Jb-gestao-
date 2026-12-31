#!/usr/bin/env node
// Teste de ponta a ponta da V384 (30/12/2026, pedido do Jefferson) no navegador, com o banco central e a leitura simulados
// e só dados de exemplo. Compra por foto do que NÃO fica no estoque ("consumo direto"), com o acesso de almoxarifado:
//   1. V388 (31/12/2026): basta a notinha. A nota lida abre pronta para confirmar: nenhum pedido de foto, nenhuma pergunta, nada travando
//      (inclui a nota que travou o almoxarifado: quatro produtos, um deles óleo, sem número e com desconto)
//   2. marcado, não pede foto; pede o setor que vai usar (ou quem recebeu)
//   3. lança a compra, a conta a pagar e a saída para o setor; o saldo fica zero e o custo da saída é o da compra
//   4. os produtos criados assim não viram pendência de foto
//   5. nota misturada: o que fica no estoque segue pedindo foto e soma no saldo; o consumo direto não mexe no saldo que já havia
//   6. EPI com a pessoa do cadastro vai para a ficha dela; nome que serve a mais de uma pessoa não passa
//   7. produto do Combustível não tem a opção (o saldo é do outro setor)
//   8. a conta a pagar da compra por foto sai com o documento anexado também para quem não tem o Financeiro, e acompanha a compra corrigida
//      (parou na V355); o resto do Financeiro continua fechado
// Uso: node scripts/construir.mjs && node scripts/testar-almox-consumo-direto-v384.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await ctx.newPage();
const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
await page.addInitScript(({ codigo }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Almoxarife Exemplo', papel: 'admin', ativo: true }); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Almoxarife Exemplo', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.__n = 0;
  const assets = { upload: async (f) => { const id = 'b' + String(++window.__n).padStart(31, '0'); return { id, url: '/_blob/' + id, sizeBytes: f.size, contentType: f.type }; }, list: async () => ({ assets: [] }), delete: async () => {} };
  const leitor = { ler: async () => { await new Promise((r) => setTimeout(r, 60)); return { texto: JSON.stringify(window.__resposta || {}) }; } };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? assets : n === 'leitor' ? leitor : null) };
}, { codigo: servidorFalso });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });

const NOTA = (numero, itens, total) => ({ tipoDocumento: 'nota_fiscal', fornecedor: { nome: 'Material de Construção Exemplo Ltda', cnpjCpf: '11.222.333/0001-81' },
  documento: { numero, serie: '1', dataEmissao: '2026-10-05' }, itens, valores: { produtos: total, total }, vencimentos: [{ data: '2027-12-20', valor: total }], boleto: {},
  pagamento: { situacao: 'pendente', forma: 'Boleto', evidencia: 'Vencimento 20/12/2027' }, ilegiveis: [] });
const TELHA = { codigo: 'T1', descricao: 'TELHA BRASILIT ONDA ALTA', quantidade: 10, unidade: 'UN', valorUnitario: 60, valorTotal: 600, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' };
const CIMENTO = { codigo: 'C1', descricao: 'CIMENTO EXEMPLO CP II F-32 50KG', quantidade: 5, unidade: 'SC', valorUnitario: 40, valorTotal: 200, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'saco' };
const OCULOS = { codigo: 'O1', descricao: 'OCULOS DE PROTECAO TRANSP', quantidade: 2, unidade: 'UN', valorUnitario: 12.5, valorTotal: 25, confianca: 'alta', categoriaItem: 'EPI', unidadeSistema: 'unidade' };
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fase = (f, ms = 20000) => page.waitForFunction((f) => LANC_IA_V65.estado() && LANC_IA_V65.estado().fase === f, f, { timeout: ms });
const ler = async (nome, resposta) => {
  await page.evaluate((r) => { LANC_IA_V65.novo(); window.__resposta = r; JBNAV.ir('#/almIA'); }, resposta);
  await page.waitForSelector('#liaZona');
  await page.evaluate(async (nome) => { const cv = document.createElement('canvas'); cv.width = 600; cv.height = 800; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#000'; x.font = '24px sans-serif'; x.fillText(nome, 30, 50);
    LANC_IA_V65.adicionar([new File([await new Promise((r) => cv.toBlob(r, 'image/png'))], nome + '.png', { type: 'image/png' })]); }, nome);
  await fase('conferir'); await page.waitForSelector('#liaOk');
};
const errosTela = () => page.evaluate(() => LANC_IA_V65.alertas().erros);
const textoAlertas = () => page.innerText('#liaAlertas');
const cons = () => page.evaluate(() => LANC_IA_V65.estado().C.linhas.map((l) => !!l.consumo));
const conta = () => page.evaluate(() => ({ e: DATA.almEntradas.length, s: DATA.almSaidas.length, p: DATA.almEpis.length, t: DATA.fTitulos.length, i: DATA.almItens.length }));
const lancar = async () => { await page.waitForTimeout(750); await page.click('#liaOk'); await page.waitForSelector('.veu [data-r="1"]', { timeout: 6000 }); const t = await page.locator('.veu').last().innerText(); await page.click('.veu [data-r="1"]'); await fase('pronto'); await page.waitForTimeout(500); return t; };
const it = (rx) => page.evaluate((rx) => { const i = DATA.almItens.find((x) => new RegExp(rx, 'i').test(x.nome)); return i ? { id: i.id, nome: i.nome, foto: !!(i.foto && i.foto.id), saldo: ALMOX_V52.estI(i.id).saldo, cm: ALMOX_V52.estI(i.id).cm, origem: i.origemCad || '' } : null; }, rx);
const semRolagem = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const caixas = () => page.evaluate(() => [...document.querySelectorAll('[data-liacons]')].map((x) => { const r = x.getBoundingClientRect(), l = x.closest('label').getBoundingClientRect(); return { w: r.width, h: r.height, alvo: l.height, dentro: l.right <= innerWidth + 1 }; }));
try {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), ...o }, null, true);
    await mk({ id: 'itPar', nome: 'Parafuso sextavado 10mm', categoria: 'Peças e manutenção', unidade: 'unidade', foto: { id: 'bpar', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 } });
    await mk({ id: 'itAreia', nome: 'Areia lavada', categoria: 'Peças e manutenção', unidade: 'unidade' });
    const pes = (id, nome, setor) => gravarRegistro('almFuncionarios', { ...MODS.almFuncionarios.padrao(), id, nome, setor }, null, true);
    await pes('fn1', 'Carlos Exemplo Silva', 'Manutenção'); await pes('fn2', 'Marcos Exemplo Souza', 'Produção'); await pes('fn3', 'Marcos Exemplo Lima', 'Produção');
    await gravar('almEntradas', { id: 'e0', criadoEm: '2026-01-05T10:00:00.000Z', criadoPor: 'local', data: '2026-01-05', fornecedorId: '', nota: '', itens: [{ itemId: 'itAreia', qtd: 4, preco: 10 }], frete: 0, total: 40, forma: 'prazo', parcelas: [], finTitulos: [], alteradoEm: '2026-01-05T10:00:00.000Z' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 2 && DATA.almFuncionarios.length === 3 && DATA.almEntradas.length === 1);
  /* daqui em diante, o acesso de quem trabalha no almoxarifado (lança entrada e saída; não lança direto no Financeiro) */
  await page.evaluate(() => { APP.papel = 'estoquista'; });
  ok(await page.evaluate(() => pode('almEntrada', 'e') && pode('almSaida', 'e') && !pode('fTitulos', 'e')), 'acesso de almoxarifado: lança entrada e saída, não lança direto no Financeiro');

  /* ---------- 1. só chegou a nota ---------- */
  await ler('nota-obra', NOTA('700', [TELHA, CIMENTO, OCULOS], 825));
  const semFotoNaTela = async (oque) => { const v = await page.evaluate(() => document.querySelector('#svCorpo').innerText); ok(!/tire a foto|tirar foto do produto|foto do produto|sem foto|obrigatória/i.test(v) && await page.locator('[data-lial-foto], .lia-foto').count() === 0, oque); };
  await semFotoNaTela('a nota lida não pede foto de produto em lugar nenhum da tela');
  ok(!(await errosTela()).length, 'e abre pronta para confirmar: nenhuma pendência em vermelho' + ((await errosTela())[0] ? ': ' + (await errosTela())[0] : ''));
  ok(await page.evaluate(() => /^✓ Entrada no estoque/.test(document.querySelector('#liaOnde .btn.on').textContent.trim())) && await page.locator('[data-liacons]').count() === 0, 'já vem marcado “Entrada no estoque”; o consumo direto é só uma opção, sem caixinha nos produtos');
  await page.screenshot({ path: join(OUT, 'consumo-v388-0-aberta.png'), fullPage: true });
  await page.click('#liaOnde [data-liadest="consumo"]'); await page.waitForSelector('#liaCons'); await page.waitForTimeout(900);
  ok(await page.locator('[data-liacons]').count() === 3, 'escolheu “Já foi para o uso”: cada produto mostra a caixinha, para tirar um ou outro');
  const cx = await caixas(); ok(cx.length === 3 && cx.every((c) => c.w >= 18 && c.w <= 28 && c.alvo >= 40 && c.dentro), 'no celular a caixinha tem tamanho de caixinha e o toque é fácil (' + JSON.stringify(cx[0]) + ')');
  ok(await semRolagem(), 'no celular a tela não passa da largura');
  await page.screenshot({ path: join(OUT, 'consumo-v384-1-celular.png'), fullPage: true });

  /* ---------- 2. marca e diz quem vai usar ---------- */
  ok((await cons()).every(Boolean), 'um toque marca os três como consumo direto');
  ok(!(await errosTela()).some((e) => /foto/i.test(e)) && await page.locator('[data-lial-foto]').count() === 0, 'consumo direto não pede a foto do produto');
  ok((await errosTela()).some((e) => /setor que vai usar/i.test(e)), 'pede o setor que vai usar (ou quem recebeu)');
  { const n0 = await conta(); await page.waitForTimeout(750); await page.click('#liaOk'); await page.waitForTimeout(500); const n1 = await conta(); ok(JSON.stringify(n0) === JSON.stringify(n1) && await page.locator('.veu [data-r="1"]').count() === 0, 'sem o setor nada é gravado'); }
  await page.selectOption('#liaConsSetor', '__outro'); await page.waitForSelector('#liaConsOutro');
  await page.fill('#liaConsOutro', 'Obra do galpão'); ok(!(await errosTela()).length, 'aceita um setor escrito à mão');
  await page.selectOption('#liaConsSetor', 'Manutenção'); await page.fill('#liaConsFin', 'Reforma do galpão');
  ok(!(await errosTela()).length, 'com o setor, a conferência libera' + ((await errosTela())[0] ? ': ' + (await errosTela())[0] : ''));
  ok(/ficha do funcionário/i.test(await textoAlertas()), 'avisa que o EPI sem o nome da pessoa não vai para a ficha do funcionário');
  await page.locator('[data-liacons="0"]').click(); await page.waitForTimeout(150);
  ok(!(await errosTela()).length && JSON.stringify(await cons()) === '[false,true,true]', 'desmarcou um produto: ele fica no estoque, sem pedir foto');
  await page.locator('[data-liacons="0"]').click(); await page.waitForTimeout(150);
  ok(await semRolagem(), 'com o consumo direto marcado a tela segue na largura do celular');
  await page.screenshot({ path: join(OUT, 'consumo-v384-2-celular.png'), fullPage: true });
  await page.setViewportSize({ width: 1366, height: 900 }); await page.waitForTimeout(400);
  const cxd = await caixas(); ok(cxd.length === 3 && cxd.every((c) => c.w >= 16 && c.w <= 28 && c.dentro) && await semRolagem(), 'no computador também fica certo');
  await page.screenshot({ path: join(OUT, 'consumo-v384-3-computador.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);

  /* ---------- 3. lança ---------- */
  const n0 = await conta(); const perg = await lancar(); const n1 = await conta();
  ok(/3 em consumo direto/i.test(perg) && !/no estoque/i.test(perg), 'a pergunta diz que é consumo direto, e não estoque');
  ok(n1.e - n0.e === 1 && n1.s - n0.s === 1 && n1.t - n0.t === 1 && n1.i - n0.i === 3, 'gravou uma compra, uma saída, uma conta a pagar e os três cadastros');
  const r3 = await page.evaluate(() => { const e = DATA.almEntradas.find((x) => x.nota === '700'); const s = DATA.almSaidas.find((x) => x.consumoEntradaId === (e && e.id)); const t = DATA.fTitulos.find((x) => x.almEntradaId === (e && e.id));
    return { total: e && e.total, cons: e && e.consumoDireto, setor: s && s.setor, fin: s && s.finalidade, num: s && s.numero, nIt: s && s.itens.length, v: s && s.itens.reduce((a, l) => a + l.custoTotal, 0), obs: s && s.obs, tit: t && t.valor, venc: t && t.vencimento, anexo: !!(e && e.anexo && e.anexo.id) }; });
  ok(r3.total === 825 && r3.tit === 825 && r3.venc === '2027-12-20' && r3.anexo, 'a compra e a conta a pagar saem com o valor da nota (R$ 825,00), o vencimento e o documento');
  ok(r3.cons === true && r3.setor === 'Manutenção' && r3.fin === 'Reforma do galpão' && r3.nIt === 3 && r3.num > 0, 'a saída tem número, setor e finalidade, e fica ligada à compra');
  ok(Math.abs(r3.v - 825) < 0.01, 'o custo da saída é o valor da compra (R$ ' + r3.v + ')');
  const tres = [await it('^telha'), await it('^cimento'), await it('^oculos')];
  ok(tres.every((x) => x && x.saldo === 0), 'nenhum dos três ficou com saldo no estoque');
  ok(tres.every((x) => x && !x.foto && x.origem === 'consumo-direto'), 'os cadastros nasceram sem foto e marcados como consumo direto');
  ok(/Consumo direto/i.test(await page.innerText('#svCorpo')) && !/Pendências/.test(await page.innerText('.lia-sec')), 'o resumo final mostra a saída, sem pendência');
  await page.screenshot({ path: join(OUT, 'consumo-v384-4-pronto.png'), fullPage: true });

  /* ---------- 4. não vira cobrança de foto ---------- */
  const q4 = await page.evaluate(() => { const n = (rx) => DATA.almItens.filter((i) => rx.test(i.nome)).map((i) => ALM_V384.soConsumo(i)); return { cons: n(/^(telha|cimento|oculos)/i), areia: n(/^areia/i) }; });
  ok(q4.cons.length === 3 && q4.cons.every(Boolean) && q4.areia[0] === false, 'produto só de consumo direto não conta como “sem foto”; o do estoque sem foto continua contando');
  await page.evaluate(() => JBNAV.ir('#/almProdutos')); await page.waitForSelector('[data-a02c="semfoto"]', { timeout: 10000 }).catch(() => {});
  const semF = await page.evaluate(() => { const b = document.querySelector('[data-a02c="semfoto"]'); return b ? +((/\d+/.exec(b.textContent) || [])[0]) : -1; });
  ok(semF === 1, 'o contador “Sem foto” do estoque mostra só a areia (' + semF + ')');

  /* ---------- 5. nota misturada ---------- */
  await ler('nota-mista', NOTA('701', [{ codigo: 'P', descricao: 'PARAFUSO SEXTAVADO 10MM', quantidade: 100, unidade: 'UN', valorUnitario: 1, valorTotal: 100, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' },
    { codigo: 'A', descricao: 'AREIA LAVADA', quantidade: 6, unidade: 'UN', valorUnitario: 10, valorTotal: 60, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' }], 160));
  await page.click('#liaOnde [data-liadest="consumo"]'); await page.waitForSelector('#liaCons'); await page.locator('[data-liacons="0"]').click(); await page.selectOption('#liaConsSetor', 'Produção');
  ok(JSON.stringify(await cons()) === '[false,true]' && !(await errosTela()).length, 'nota misturada: a areia em consumo direto e o parafuso no estoque');
  const a0 = await it('^areia'); const perg5 = await lancar();
  ok(/1 item no estoque/.test(perg5) && /1 em consumo direto/.test(perg5), 'a pergunta separa o que fica no estoque e o que é consumo direto');
  const a1 = await it('^areia'), p1 = await it('^parafuso');
  ok(p1.saldo === 100 && a0.saldo === 4 && a1.saldo === 4 && a1.cm === 10, 'o parafuso somou 100; a areia que já estava no estoque continua com 4, no mesmo custo');

  /* ---------- 6. EPI com a pessoa ---------- */
  await ler('nota-epi', NOTA('702', [TELHA, OCULOS], 625));
  await page.click('#liaOnde [data-liadest="consumo"]'); await page.waitForSelector('#liaCons');
  ok((await cons()).every(Boolean), 'o botão marca a nota toda');
  await page.fill('#liaConsQuem', 'Marcos'); ok((await errosTela()).some((e) => /mais de uma pessoa/i.test(e)), 'nome que serve a mais de uma pessoa não passa');
  await page.fill('#liaConsQuem', 'Carlos Exemplo Silva'); ok(!(await errosTela()).length, 'só o nome da pessoa já basta (o setor vem do cadastro dela)');
  const m0 = await conta(); await lancar(); const m1 = await conta();
  const r6 = await page.evaluate(() => { const e = DATA.almEntradas.find((x) => x.nota === '702'); const s = DATA.almSaidas.find((x) => x.consumoEntradaId === e.id); const p = DATA.almEpis[DATA.almEpis.length - 1]; return { s: s && { f: s.funcId, n: s.solicitante, set: s.setor, i: s.itens.length }, p: p && { f: p.funcId, q: p.qtd } }; });
  ok(m1.s - m0.s === 1 && m1.p - m0.p === 1 && r6.s.f === 'fn1' && r6.s.set === 'Manutenção' && r6.s.i === 1 && r6.p.f === 'fn1' && r6.p.q === 2, 'a telha sai para o Carlos e o óculos entra na ficha de EPI dele');
  ok((await it('^telha')).saldo === 0 && (await it('^oculos')).saldo === 0, 'e o saldo dos dois continua zero');

  /* ---------- 7. voltar para o estoque e produto do Combustível ---------- */
  await ler('nota-oleo', NOTA('703', [TELHA, { codigo: 'G', descricao: 'GRAXA LUBRIFICANTE EXEMPLO', quantidade: 2, unidade: 'KG', valorUnitario: 30, valorTotal: 60, confianca: 'alta', categoriaItem: 'Combustíveis e lubrificantes', unidadeSistema: 'kg' }], 660));
  ok(!(await errosTela()).length, 'graxa e óleo também não travam mais a nota');
  await page.click('#liaOnde [data-liadest="consumo"]'); await page.waitForTimeout(200); ok(JSON.stringify(await cons()) === '[true,false]' && await page.locator('[data-liacons="1"]').count() === 0, 'produto do Combustível não entra no consumo direto: o saldo dele é do outro setor');
  await page.click('#liaOnde [data-liadest="almox"]'); await page.waitForTimeout(200); ok((await cons()).every((x) => !x) && await page.locator('#liaCons').count() === 0, '“Entrada no estoque” desfaz o consumo direto');

  /* ---------- 8. a conta a pagar acompanha a compra ---------- */
  const r8 = await page.evaluate(async () => { const e = DATA.almEntradas.find((x) => x.nota === '700'), t = DATA.fTitulos.find((x) => x.almEntradaId === e.id); const o = { anexo: !!(t.anexo && t.anexo.id), ia: !!t.ia, doc: t.docOrigemNum };
    const tenta = async (m) => { const a = DATA.fTitulos.find((x) => x.id === t.id); try { await gravarRegistro('fTitulos', { ...clone(a), ...m }, clone(a), false); return 'gravou'; } catch (x) { return 'recusou'; } };
    o.valor = await tenta({ valor: 830 }); o.solta = await tenta({ almEntradaId: '' }); o.troca = await tenta({ setorOrigem: 'Geral (Financeiro)' });
    const avulsa = { id: 'av1', numero: 99, data: '2026-01-01', descricao: 'Energia', categoria: 'Energia elétrica', setorOrigem: 'Geral (Financeiro)', valor: 10 }; try { await gravarRegistro('fTitulos', { ...avulsa, valor: 20 }, avulsa, false); o.avulsa = 'gravou'; } catch (x) { o.avulsa = 'recusou'; }
    return o; });
  ok(r8.anexo && r8.ia && r8.doc === '700', 'a conta a pagar guarda o documento da nota, mesmo para quem não tem o Financeiro');
  ok(r8.valor === 'gravou', 'corrigir a compra corrige a conta dela');
  ok(r8.solta === 'recusou' && r8.troca === 'recusou' && r8.avulsa === 'recusou', 'soltar a conta da compra, trocar o setor dela ou mexer em outra conta do Financeiro continua fechado');

  /* ---------- 9. a nota que travou em 31/12: basta a notinha ---------- */
  const N9 = NOTA('', [TELHA, { ...CIMENTO, descricao: 'FILTRO DE AR EXEMPLO', unidade: 'UN', unidadeSistema: 'unidade', quantidade: 1, valorUnitario: 80, valorTotal: 80 }, { codigo: 'OL', descricao: 'OLEO MT EXEMPLO 1L 5W30 SUV C/12', quantidade: 4, unidade: 'UN', valorUnitario: 45, valorTotal: 180, confianca: 'alta', categoriaItem: 'Combustíveis e lubrificantes', unidadeSistema: 'unidade' }, OCULOS], 635);
  N9.valores = { produtos: 885, desconto: 250, total: 635 }; N9.documento = { dataEmissao: '2026-10-05' }; N9.ilegiveis = ['documento.numero', 'documento.serie'];
  await ler('nota-oleo-sem-numero', N9);
  await semFotoNaTela('a nota com o óleo não pede foto'); ok(!(await errosTela()).length, 'e não tem nada travando' + ((await errosTela())[0] ? ': ' + (await errosTela())[0] : ''));
  const k0 = await conta(); await lancar(); const k1 = await conta();
  const r9 = await page.evaluate(() => { const e = DATA.almEntradas.slice().sort((a, b) => a.criadoEm < b.criadoEm ? 1 : -1)[0]; const t = DATA.fTitulos.find((x) => x.almEntradaId === e.id); return { n: e.itens.length, total: e.total, tit: t && t.valor, anexo: !!(e.anexo && e.anexo.id) && !!(t && t.anexo && t.anexo.id), sai: DATA.almSaidas.some((x) => x.consumoEntradaId === e.id), txt: document.querySelector('#svCorpo').innerText }; });
  ok(k1.e - k0.e === 1 && k1.t - k0.t === 1 && k1.s === k0.s && r9.n === 4 && r9.total === 635 && r9.tit === 635 && r9.anexo && !r9.sai && !/foto d[eo] produto/i.test(r9.txt), 'leu, confirmou, lançou: a compra, a conta de R$ 635,00 e a foto da notinha guardada, sem foto de produto');
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await page.screenshot({ path: join(OUT, 'consumo-v384-zz-erro.png'), fullPage: true }).catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nConsumo direto na compra por foto: tudo certo.'); process.exit(falhas ? 1 : 0);
