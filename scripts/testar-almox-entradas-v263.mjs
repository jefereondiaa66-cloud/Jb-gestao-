#!/usr/bin/env node
// Teste de ponta a ponta das melhorias de ENTRADAS E RECEBIMENTOS do almoxarifado (alm03) no navegador, com o banco central
// simulado (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo (nada de dado real, nenhum estoque verdadeiro movido):
//   A. "Nova entrada": resumo com fornecedor, data, nota e pagamento; "Conferência da nota" (número, arquivo, total da nota × soma,
//      itens conferidos); mais de uma foto/PDF da nota com miniatura e visualização ampliada; "conferi" por linha e "marcar todos";
//      a entrada grava anexo (o 1º arquivo, como sempre), anexos e conferencia, gera o boleto no Financeiro, entra em "Compras de hoje"
//      e o CUSTO MÉDIO continua sendo o ponderado de sempre (frete rateado); salvar de novo sem mudar nada não grava nada novo;
//      entrada ANTIGA (só com o campo anexo) abre, edita e salva sem ganhar campos novos
//   B. Lista de Entradas: coluna e filtros de conferência e de documentos, contadores clicáveis, busca por "sem nota"
//   C. Ficha da entrada: cada achado aparece explicado (sem conta a pagar, conta sumida, valor diferente, parcelas antigas,
//      vínculo, total da nota, soma dos itens, sem nota, sem foto); entrada em ordem diz "Tudo confere"; leitura por IA
//   D. Contas a pagar: bloco "Compras para conferir com o Financeiro" só MOSTRA (nada é criado, mudado ou apagado)
//   E. PENDÊNCIAS: três grupos de aviso (Financeiro, valores, documentos); entrada antiga não vira pendência de documento
//   F. Leitura por foto (IA): foto ampliada ao tocar e aviso quando o número da nota não foi lido
//   G. nada é gravado só por abrir as telas; celular; sem erros de JavaScript
// Uso: node scripts/construir.mjs && node scripts/testar-almox-entradas-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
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
const titulo = (t) => console.log('\n' + t);
const erros = [];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYGAAB/wH/1dEu9QAAAABJRU5ErkJggg==', 'base64');
const PNG_URL = 'data:image/png;base64,' + PNG.toString('base64');

/* abre o programa com o banco simulado; "preparo" roda na página antes de tudo (stubs de arquivo e de leitura por IA) */
async function abrir(largura = 1280) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs, png }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    /* arquivos: cada envio ganha um número; o endereço da foto é uma imagem pequena embutida (sem rede) */
    window.__envios = []; window.JB_BLOB_URL = () => png;
    const assets = { upload: async (f) => { const id = 'blob-a03-' + (window.__envios.length + 1); window.__envios.push({ id, nome: f.name, tam: f.size }); return { id, url: png, sizeBytes: f.size, contentType: f.type }; }, list: async () => ({ assets: [] }), delete: async () => {} };
    /* leitura por IA simulada: devolve o JSON que o teste põe em window.__resposta */
    const sample = async (input, o) => { await new Promise((r) => setTimeout(r, 50)); return { text: '```json\n' + JSON.stringify(window.__resposta || {}) + '\n```', truncated: false }; };
    sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 20, mediaTypes: ['image/jpeg', 'image/png'] }, tools: {} });
    sample.json = async () => ({});
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? assets : n === 'sample' ? sample : null) };
  }, { codigo: servidorFalso, docs: docsBase, png: PNG_URL });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  const P = {
    page, ctx,
    ir: async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 10000, state: 'attached' }); },
    foto: (n) => page.screenshot({ path: join(OUT, 'entradas-' + n + '.png'), fullPage: false }),
    texto: (sel = '#svCorpo') => page.evaluate((s) => (document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' '), sel),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
    /* tudo o que o banco central (simulado) guarda do almoxarifado e do Financeiro */
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|fin|fTitulos|titulos)/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
    fecharVeus: async () => { for (let n = 0; n < 6 && (await page.locator('.veu').count()); n++) { const b = page.locator('.veu [data-r]'); if (await b.count()) await b.last().click(); else await page.keyboard.press('Escape'); await page.waitForTimeout(250); } },
    confirmarDlg: async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 6000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); },
    espera: (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }),
  };
  return P;
}
/* V291: conferência, leitura por IA e histórico ficam em abas; mostra todas para o teste ler o texto */
const abas = (page) => page.evaluate(() => document.querySelectorAll('[data-enpn]').forEach((x) => { x.hidden = false; }));
const perto = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

/* ====================================================================================================================== */
titulo('A. Nova entrada: conferência da nota, várias fotos, "conferi" por linha, boleto e custo médio');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    const hojeIso = await page.evaluate(() => hoje());
    const antes = await page.evaluate(() => addDias(hoje(), -20));
    const venc = await page.evaluate(() => addDias(hoje(), 15));
    await page.evaluate(async ({ antes }) => {
      const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
      await mk({ id: 'it1', nome: 'Parafuso Exemplo 10mm', categoria: 'Peças e manutenção', unidade: 'unidade' });
      await mk({ id: 'it2', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par' });
      await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
      /* uma entrada ANTIGA (só com o campo "anexo", sem anexos nem conferencia), com o título do Financeiro já ligado */
      await gravar('almEntradas', { id: 'eOld', criadoEm: antes + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: antes, fornecedorId: 'fA', nota: 'N-OLD', itens: [{ itemId: 'it1', qtd: 20, preco: 4 }], frete: 0, total: 80, totalNota: 80,
        anexo: { id: 'blob-old', nome: 'nota-antiga.png', tipo: 'image/png', tam: 5 }, forma: 'prazo', pagoVia: '', parcelas: [{ n: 1, venc: antes, valor: 80 }], recebedor: '', obs: '', finTitulos: ['tOld'] }, null);
      await gravar('fTitulos', { id: 'tOld', numero: 1, data: antes, descricao: 'Compra do almoxarifado · nota N-OLD', categoria: 'Fornecedores', setorOrigem: 'Almoxarifado / Cozinha', beneficiarioTipo: 'Outro', beneficiario: 'Fornecedor Exemplo A', beneficiarioNome: 'Fornecedor Exemplo A',
        valor: 80, vencimento: antes, dataPrevista: '', formaPrevista: 'PIX', condicaoT: 'A prazo', repetir: 'Não repete', pagamentos: [], almEntradaId: 'eOld', criadoEm: antes + 'T10:00:00.000Z', criadoPor: 'u_DONO' }, null);
    }, { antes });
    await page.waitForFunction(() => DATA.almItens.length === 2 && DATA.almEntradas.length === 1 && DATA.fTitulos.length === 1, null, { timeout: 15000 });
    const ant = await page.evaluate(() => ({ s1: ALMOX_V52.estI('it1').saldo, cm1: ALMOX_V52.estI('it1').cm }));
    ok(ant.s1 === 20 && perto(ant.cm1, 4), `ponto de partida: 20 parafusos a R$ 4,00 de custo médio (${ant.s1} / ${ant.cm1})`);

    /* o rascunho nasce como nos testes antigos: SEM anexos e SEM marca de conferido (compatível com o que já existia) */
    await page.evaluate(({ venc }) => { ALMOX_V52.setRE({ id: null, data: hoje(), fornecedorId: 'fA', nota: '', itens: [{ itemId: 'it1', qtd: 10, preco: 5 }, { itemId: 'it2', qtd: 4, preco: 12.5 }], frete: 10, forma: 'prazo', pagoVia: 'PIX', contaId: '', nParc: 2, venc1: venc, recebedor: '', obs: '', totalNota: '', anexo: null, fotos: {} }); }, { venc });
    await ir('#/almEntrada/nova', '#eOk');
    let rs = await P.texto('#eResumo');
    ok(/Fornecedor Fornecedor Exemplo A/.test(rs) && /Data e nota/.test(rs) && /Pagamento A prazo em 2x/.test(rs), 'o resumo mostra fornecedor, data e nota e a forma de pagamento (a prazo em 2x)');
    ok(/Total R\$\s*110,00/.test(rs) && /Itens \(2\)\s*R\$\s*100,00/.test(rs) && /Frete\s*\+ R\$\s*10,00/.test(rs), 'itens R$ 100,00 + frete R$ 10,00 = total R$ 110,00');
    ok(/Conferência da nota/.test(rs) && /Número da nota\s*não informado/.test(rs) && /Foto ou PDF da nota\s*sem arquivo/.test(rs) && /Total da nota\s*não informado/.test(rs) && /Itens conferidos\s*nenhum marcado/.test(rs), 'a "Conferência da nota" avisa: sem número, sem arquivo, total da nota não informado, nenhum item conferido');
    ok(/última compra R\$\s*4,00 em/.test(await P.texto('#eItens')), 'a linha do parafuso lembra a última compra (R$ 4,00) para comparar com a nota');
    /* total da nota: diferença e depois confere */
    await page.fill('#eTotN', '105,00'); await page.waitForTimeout(250);
    rs = await P.texto('#eResumo');
    ok(/Total da nota\s*diferença de R\$\s*5,00/.test(rs) && /Diferença\s*(faltam|sobram) R\$\s*5,00/.test(rs), 'total da nota R$ 105,00 contra R$ 110,00 lançados: mostra a diferença de R$ 5,00');
    await page.fill('#eTotN', '110,00'); await page.waitForTimeout(250);
    rs = await P.texto('#eResumo');
    ok(/Total da nota\s*confere/.test(rs), 'total da nota R$ 110,00: "confere"');

    /* várias fotos da mesma nota */
    { const tf = await page.textContent('#eFotoW'); ok(await page.locator('#eFotoW input[data-efoto]').count() === 2 && /Anexar foto\/PDF/.test(tf) && /Tirar foto/.test(tf), 'tem "Anexar foto/PDF" e "Tirar foto" como antes (o "Tirar foto" só aparece em tela de toque, como sempre)'); }
    ok(await page.locator('#eFotoW input[data-efoto][multiple]').count() === 1, 'o botão de anexar aceita escolher vários arquivos de uma vez');
    await page.setInputFiles('#eFotoW input[data-efoto] >> nth=0', [{ name: 'nota-frente.png', mimeType: 'image/png', buffer: PNG }, { name: 'nota-verso.png', mimeType: 'image/png', buffer: PNG }]);
    await page.waitForFunction(() => document.querySelectorAll('#eFotoW .alm03-arq').length === 2, null, { timeout: 8000 });
    let rd = await page.evaluate(() => { const r = ALMOX_V52.rascunho().RE; return { a: r.anexo && r.anexo.id, an: (r.anexos || []).map((x) => x.nome), env: window.__envios.length }; });
    ok(rd.a === 'blob-a03-1' && rd.an.join() === 'nota-frente.png,nota-verso.png' && rd.env === 2, 'dois arquivos enviados: o campo antigo "anexo" fica com o primeiro e a lista "anexos" com os dois');
    ok(await page.locator('#eFotoW .alm03-th img').count() === 2 && /Anexar mais/.test(await P.texto('#eFotoW')) && /2 arquivos/.test(await P.texto('#eResumo')), 'as duas fotos aparecem em miniatura, o botão vira "Anexar mais" e a conferência diz "2 arquivos"');
    await P.foto('01-nova-entrada');
    /* foto ampliada */
    await page.locator('#eFotoW .alm03-th').first().click(); await page.waitForSelector('.alm03-veu .alm03-lb', { timeout: 4000 });
    ok(/nota-frente\.png/.test(await P.texto('.alm03-lb')) && /1 de 2/.test(await P.texto('.alm03-lb')), 'tocar na miniatura abre a foto ampliada (1 de 2)');
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
    ok(/nota-verso\.png/.test(await P.texto('.alm03-lb')) && /2 de 2/.test(await P.texto('.alm03-lb')), 'seta para a direita mostra a próxima foto (2 de 2)');
    await page.locator('.alm03-lb-img img').click(); await page.waitForTimeout(100);
    ok(await page.locator('.alm03-lb-img.zoom').count() === 1, 'tocar na foto amplia; tocar de novo volta ao tamanho da tela');
    await page.locator('.alm03-lb-img img').click(); await page.waitForTimeout(100);
    ok(await page.locator('.alm03-lb-img.zoom').count() === 0, 'a foto volta ao tamanho da tela');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(await page.locator('.alm03-veu').count() === 0, 'Esc fecha a foto ampliada');
    await page.locator('#eFotoW .alm03-th').first().click(); await page.waitForSelector('.alm03-veu .alm03-lb'); await page.locator('.alm03-lb [data-a03="x"]').click(); await page.waitForTimeout(150);
    ok(await page.locator('.alm03-veu').count() === 0, 'o botão Fechar também fecha');
    /* tirar um arquivo, anexar outro */
    await page.locator('#eFotoW [data-a03rm="1"]').click(); await page.waitForTimeout(150);
    rd = await page.evaluate(() => { const r = ALMOX_V52.rascunho().RE; return { a: r.anexo && r.anexo.id, n: (r.anexos || []).length }; });
    ok(rd.a === 'blob-a03-1' && rd.n === 1 && await page.locator('#eFotoW .alm03-arq').count() === 1, 'o × tira só o arquivo escolhido; o outro continua');
    await page.setInputFiles('#eFotoW input[data-efoto] >> nth=0', [{ name: 'nota-verso-2.png', mimeType: 'image/png', buffer: PNG }]);
    await page.waitForFunction(() => document.querySelectorAll('#eFotoW .alm03-arq').length === 2, null, { timeout: 8000 });
    rd = await page.evaluate(() => (ALMOX_V52.rascunho().RE.anexos || []).map((x) => x.nome).join());
    ok(rd === 'nota-frente.png,nota-verso-2.png', 'anexar mais acrescenta ao que já estava');

    /* conferi por linha */
    await page.fill('#eNota', 'NF-A1'); await page.waitForTimeout(150);
    ok(/nota NF-A1/.test(await P.texto('#eResumo')) && /Número da nota\s*informado/.test(await P.texto('#eResumo')), 'o número da nota aparece no resumo');
    ok(await page.locator('#eItens [data-a03ck]').count() === 2, 'cada linha tem a caixa "conferi"');
    await page.locator('#eItens [data-a03ck="0"]').check(); await page.waitForTimeout(150);
    ok(/Itens conferidos\s*1 de 2/.test(await P.texto('#eResumo')), 'marcar uma linha: "1 de 2" conferidos');
    await page.click('#eOk');
    await page.waitForSelector('.veu .modal p', { timeout: 5000 });
    ok(/Conferência: 1 de 2 linhas marcadas como conferidas\./.test(await P.texto('.veu .modal')), 'ao confirmar com só uma linha conferida, o aviso lembra quantas faltam (não bloqueia)');
    await page.locator('.veu [data-r="0"]').click(); await page.waitForTimeout(250);
    ok(await page.evaluate(() => DATA.almEntradas.length === 1), 'cancelar o aviso não grava nada');
    await page.click('#a03CkTodos'); await page.waitForTimeout(150);
    ok(/Itens conferidos\s*2 de 2/.test(await P.texto('#eResumo')), '"Marcar todos como conferidos": 2 de 2');
    const tit0 = await page.evaluate(() => DATA.fTitulos.length);
    await page.click('#eOk'); await P.confirmarDlg();
    await P.espera(() => DATA.almEntradas.length === 2 && DATA.fTitulos.length === 3);
    await page.waitForTimeout(800);
    const eA = await page.evaluate(() => DATA.almEntradas.find((x) => x.nota === 'NF-A1'));
    ok(!!eA && eA.total === 110 && eA.totalNota === 110 && eA.frete === 10 && eA.itens.length === 2, 'a entrada gravou total R$ 110,00, total da nota e frete');
    ok(eA.anexo.id === 'blob-a03-1' && eA.anexos.length === 2 && eA.anexos[1].id === 'blob-a03-3', 'gravou o anexo (1º arquivo, como sempre) e a lista com os dois arquivos');
    ok(eA.conferencia && eA.conferencia.itens.length === 2 && eA.conferencia.total === 2 && eA.conferencia.por === 'u_DONO' && !!eA.conferencia.em, 'gravou quais itens foram conferidos, quem conferiu e quando');
    ok(tit0 === 1 && (eA.finTitulos || []).length === 2, 'o boleto continua gerando as 2 parcelas no Financeiro');
    const ts = await page.evaluate((id) => DATA.fTitulos.filter((t) => t.almEntradaId === id).map((t) => ({ v: t.valor, o: t.setorOrigem, p: (t.pagamentos || []).length })), eA.id);
    ok(ts.length === 2 && perto(ts[0].v + ts[1].v, 110) && ts.every((t) => t.o === 'Almoxarifado / Cozinha' && t.p === 0), 'as duas contas a pagar somam R$ 110,00, em aberto, no setor Almoxarifado / Cozinha');
    /* custo médio: a regra de sempre (frete rateado pelo valor de cada linha) */
    const cm = await page.evaluate(() => ({ s1: ALMOX_V52.estI('it1').saldo, c1: ALMOX_V52.estI('it1').cm, s2: ALMOX_V52.estI('it2').saldo, c2: ALMOX_V52.estI('it2').cm }));
    const cm1 = (20 * 4 + 10 * 5 + 10 * 50 / 100) / 30, cm2 = (4 * 12.5 + 10 * 50 / 100) / 4;
    ok(cm.s1 === 30 && perto(cm.c1, cm1, 1e-4), `custo médio do parafuso é o ponderado de sempre: (20 × 4,00 + 10 × 5,00 + frete 5,00) ÷ 30 = ${cm1.toFixed(4)} (veio ${cm.c1.toFixed(4)})`);
    ok(cm.s2 === 4 && perto(cm.c2, cm2, 1e-4), `custo médio da luva: (4 × 12,50 + frete 5,00) ÷ 4 = ${cm2.toFixed(4)} (veio ${cm.c2.toFixed(4)})`);
    /* Compras de hoje */
    await ir('#/setor-almox', '.almp-hero');
    ok(/Compras de hoje[\s\S]{0,40}R\$\s*110,00[\s\S]{0,60}1 compra/.test(await P.texto('body')), '"Compras de hoje" mostra a compra de R$ 110,00');
    /* ficha da entrada */
    await ir('#/almEntrada/' + eA.id, '#edDoc');
    await abas(page); const ficha = await P.texto('#svCorpo');
    ok(await page.locator('.alm03-gal .alm03-arq').count() === 2, 'a ficha mostra as duas fotos da nota em miniatura');
    ok(/Conferência da entrada/.test(ficha) && /Tudo confere/.test(ficha) && /Itens conferidos na entrada\s*2 de 2/.test(ficha), 'a ficha tem "Conferência da entrada": tudo confere e 2 de 2 itens conferidos');
    ok(/Total impresso na nota\s*R\$\s*110,00\s*confere/.test(ficha) && /Parcelas gravadas na entrada\s*R\$\s*110,00 em 2 parcelas\s*confere/.test(ficha) && /Contas a pagar no Financeiro\s*R\$\s*110,00 em 2 compromissos\s*confere/.test(ficha), 'a conferência põe lado a lado: total da nota, parcelas e contas a pagar, tudo igual a R$ 110,00');
    await page.locator('.alm03-gal .alm03-th').first().click(); await page.waitForSelector('.alm03-veu .alm03-lb'); ok(/1 de 2/.test(await P.texto('.alm03-lb')), 'na ficha, tocar na miniatura abre a foto ampliada');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await P.foto('02-ficha');
    /* o registro impresso também leva a conferência */
    const doc = await page.evaluate((id) => { const d = ALMOX_V52.docEntrada ? ALMOX_V52.docEntrada(DATA.almEntradas.find((x) => x.id === id)) : null; return d ? JSON.stringify(d.blocos) : ''; }, eA.id);
    if (doc) ok(/Conferência/.test(doc) && /Itens conferidos/.test(doc) && /nota-frente|2 arquivos guardados/.test(doc), 'o registro da entrada (PDF) traz a conferência com a nota');
    else { await page.click('#edDoc'); await page.waitForTimeout(800); ok(/Conferência/.test(await P.texto('body')) && /Itens conferidos/.test(await P.texto('body')), 'o registro da entrada (PDF) traz a conferência com a nota'); await P.fecharVeus(); }

    /* salvar de novo sem mudar nada: nada de campo novo, nada no histórico */
    await page.evaluate((id) => { ALMOX_V52.setRE(ALMOX_V52.rascunhoE(DATA.almEntradas.find((x) => x.id === id))); }, eA.id);
    await ir('#/almEntrada/' + eA.id + '/editar', '#eOk');
    ok(await page.locator('#eFotoW .alm03-arq').count() === 2 && await page.locator('#eItens [data-a03ck]:checked').count() === 2, 'ao editar, as duas fotos e os "conferi" já vêm marcados');
    const antes1 = await page.evaluate((id) => JSON.stringify(DATA.almEntradas.find((x) => x.id === id)), eA.id);
    await page.click('#eOk'); await P.confirmarDlg(); await page.waitForTimeout(1200);
    const dep1 = await page.evaluate((id) => DATA.almEntradas.find((x) => x.id === id), eA.id);
    const ant1 = JSON.parse(antes1);
    ok(JSON.stringify(dep1.anexos) === JSON.stringify(ant1.anexos) && JSON.stringify(dep1.conferencia) === JSON.stringify(ant1.conferencia) && dep1.anexo.id === ant1.anexo.id, 'salvar sem mudar nada mantém os arquivos e a conferência exatamente como estavam (quem e quando não mudam)');
    ok(await page.evaluate(() => DATA.fTitulos.length) === 3, 'e não cria conta a pagar nova');
    await ir('#/almEntrada/' + eA.id, '#edDoc');
    ok(!/Fotos e arquivos da nota|Itens conferidos com a nota/.test((await abas(page), await P.texto('.vv-hist'))), 'o histórico de alterações não ganha linha à toa');
    /* desmarcar tudo tira a conferência */
    await page.evaluate((id) => { ALMOX_V52.setRE(ALMOX_V52.rascunhoE(DATA.almEntradas.find((x) => x.id === id))); }, eA.id);
    await ir('#/almEntrada/' + eA.id + '/editar', '#eOk');
    await page.click('#a03CkTodos'); await page.waitForTimeout(150);
    ok(await page.locator('#eItens [data-a03ck]:checked').count() === 0, '"Marcar todos" de novo desmarca tudo');
    await page.click('#eOk'); await P.confirmarDlg(); await page.waitForTimeout(1200);
    const dep2 = await page.evaluate((id) => DATA.almEntradas.find((x) => x.id === id), eA.id);
    ok(!dep2.conferencia && dep2.anexos.length === 2, 'sem nenhuma linha marcada, a marca de conferência sai do registro (fica vazia); as fotos ficam');
    await ir('#/almEntrada/' + eA.id, '#edDoc');
    ok(/Itens conferidos com a nota/.test((await abas(page), await P.texto('.vv-hist'))), 'e o histórico anota isso com palavras claras ("Itens conferidos com a nota")');

    /* entrada ANTIGA (só o campo anexo): abre, mostra e edita sem ganhar campos novos */
    await ir('#/almEntrada/eOld', '#edDoc');
    const fo = await P.texto('#svCorpo');
    ok(await page.locator('.alm03-gal .alm03-arq').count() === 1 && /Tudo confere/.test(fo) && !/Itens conferidos na entrada/.test(fo), 'a entrada antiga mostra a foto que já tinha e "Tudo confere", sem inventar conferência');
    await page.evaluate(() => { ALMOX_V52.setRE(ALMOX_V52.rascunhoE(DATA.almEntradas.find((x) => x.id === 'eOld'))); });
    await ir('#/almEntrada/eOld/editar', '#eOk');
    ok(await page.locator('#eFotoW .alm03-arq').count() === 1 && await page.locator('#eItens [data-a03ck]:checked').count() === 0, 'ao editar a antiga: 1 foto e nenhuma linha marcada');
    await page.fill('#eObs', 'Observação de exemplo'); await page.click('#eOk'); await P.confirmarDlg();
    await P.espera(() => (DATA.almEntradas.find((x) => x.id === 'eOld') || {}).obs === 'Observação de exemplo'); await page.waitForTimeout(800);
    const old = await page.evaluate(() => DATA.almEntradas.find((x) => x.id === 'eOld'));
    ok(old.anexo.id === 'blob-old' && old.anexos === undefined && old.conferencia === undefined && old.total === 80, 'salvar a entrada antiga não cria os campos novos (anexos e conferencia) e não muda o total');
    ok((await page.evaluate(() => DATA.fTitulos.filter((t) => t.almEntradaId === 'eOld').map((t) => t.valor))).join() === '80', 'a conta a pagar da entrada antiga continua uma só, de R$ 80,00');
  } catch (e) { ok(false, 'erro no roteiro A: ' + (e && e.stack || e)); await P.foto('zz-erro-a').catch(() => {}); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
/* dados de exemplo para as telas de conferência: uma entrada de cada tipo de achado */
const seedLista = async () => {
  const dia = (n) => addDias(hoje(), -n);
  const ARQ = { id: 'blob-x', nome: 'nota.png', tipo: 'image/png', tam: 5 };
  const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
  await mk({ id: 'it1', nome: 'Parafuso Exemplo 10mm', categoria: 'Peças e manutenção', unidade: 'unidade' });
  await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
  const ent = (id, n, o = {}) => gravar('almEntradas', { id, criadoEm: dia(n) + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: dia(n), fornecedorId: 'fA', nota: 'N-' + id.slice(1), itens: [{ itemId: 'it1', qtd: 10, preco: 5 }], frete: 0, total: 50, totalNota: null,
    anexo: ARQ, forma: 'prazo', pagoVia: '', parcelas: [{ n: 1, venc: dia(n - 30), valor: o.total != null ? o.total : 50 }], recebedor: '', obs: '', finTitulos: ['t' + id.slice(1)], ...o }, null);
  let num = 0;
  const tit = (id, entradaId, valor, o) => gravar('fTitulos', { id, numero: ++num, data: dia(5), descricao: 'Compra do almoxarifado', categoria: 'Fornecedores', setorOrigem: 'Almoxarifado / Cozinha', beneficiarioTipo: 'Outro', beneficiario: 'Fornecedor Exemplo A', beneficiarioNome: 'Fornecedor Exemplo A',
    valor, vencimento: dia(-20), dataPrevista: '', formaPrevista: 'PIX', condicaoT: 'A prazo', repetir: 'Não repete', pagamentos: [], ...(entradaId ? { almEntradaId: entradaId } : {}), criadoEm: dia(5) + 'T10:00:00.000Z', criadoPor: 'u_DONO', ...o }, null);
  /* em ordem: itens 10 × 5 + frete 10 = 60, total da nota 60, conta a pagar de 60 */
  await ent('eOk', 2, { nota: 'N-100', frete: 10, total: 60, totalNota: 60, anexos: [ARQ] }); await tit('tOk', 'eOk', 60);
  await ent('eSemNota', 3, { nota: '' }); await tit('tSemNota', 'eSemNota', 50);
  await ent('eSemArq', 4, { anexo: null }); await tit('tSemArq', 'eSemArq', 50);
  /* o caso real do dono (valor de exemplo): compra sem nenhuma conta a pagar */
  await ent('eSemConta', 5, { itens: [{ itemId: 'it1', qtd: 1, preco: 2347.2 }], total: 2347.2, totalNota: 2347.2, finTitulos: [] });
  await ent('eSumiu', 6, { finTitulos: ['tNaoExiste'] });
  await ent('eValorFin', 7, { itens: [{ itemId: 'it1', qtd: 20, preco: 5 }], total: 100 }); await tit('tValorFin', 'eValorFin', 90);
  await ent('eParc', 8, { parcelas: [{ n: 1, venc: dia(-22), valor: 30 }, { n: 2, venc: dia(-52), valor: 30 }] }); await tit('tParc', 'eParc', 50);
  await ent('eSemVinc', 9); await tit('tSemVinc', null, 50);
  await ent('eTotNota', 10, { totalNota: 55.9 }); await tit('tTotNota', 'eTotNota', 50);
  await ent('eSoma', 11, { total: 80, parcelas: [{ n: 1, venc: dia(-19), valor: 80 }] }); await tit('tSoma', 'eSoma', 80);
  /* veio da leitura por foto: o registro guarda só os ids dos arquivos (ia.arquivos), sem os campos anexo e anexos */
  await ent('eIA', 12, { nota: '123', anexo: null, frete: 10, total: 60, ia: { tipo: 'nota_fiscal', numero: '123', emissao: dia(12), total: 60, arquivos: ['blob-ia-1'], itensLidos: [{ descricao: 'PARAFUSO', conf: 'baixa' }, { descricao: 'FRETE', conf: 'alta' }], pendencias: ['fornecedor'] } }); await tit('tIA', 'eIA', 60);
  /* antiga, sem nota e sem arquivo */
  await ent('eVelha', 200, { nota: '', anexo: null }); await tit('tVelha', 'eVelha', 50);
  /* o compromisso diz que veio de OUTRA entrada (eOk) */
  await ent('eOutra', 13); await tit('tOutra', 'eOk', 50);
  /* compromisso que aponta para uma entrada que não existe mais */
  await tit('tOrf', 'eApagada', 70);
};

titulo('B a E e G. Lista de Entradas, ficha, Contas a pagar e PENDÊNCIAS (uma entrada de cada tipo de achado)');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await page.evaluate(seedLista);
    await P.espera(() => DATA.almEntradas.length === 13 && DATA.fTitulos.length === 12 && DATA.almItens.length === 1);
    await page.waitForTimeout(800);
    const bd0 = await P.banco();
    ok(bd0.includes('eSemConta') && bd0.includes('tOk') && bd0.includes('tOrf'), 'a fotografia do banco (antes de olhar as telas) inclui as entradas e os compromissos de exemplo');

    /* ---- B. lista ---- */
    await ir('#/almEntradas', '#corpoLista tbody tr');
    /* alm11 (16/12/2026): o cartão novo mostra no máximo 2 etiquetas (a conta a pagar e o achado mais importante; "+N" avisa que há mais) e a
       coluna "Conferência" completa continua na linha, escondida por baixo do cartão, e na ficha. Por isso aqui se lê o texto da linha toda
       (textContent) e não só o que está à vista (innerText). O que a linha diz é o mesmo de antes. */
    const lin = (id) => page.evaluate((id) => { const tr = document.querySelector(`#corpoLista tr[data-id="${id}"]`); return tr ? tr.textContent.replace(/\s+/g, ' ') : ''; }, id);
    const nLin = () => page.locator('#corpoLista tbody tr').count();
    ok(await nLin() === 13 && /Conferência/.test(await page.innerText('#corpoLista thead')), 'a lista mostra as 13 entradas, com a coluna nova "Conferência"');
    ok(/em ordem/.test(await lin('eOk')) && /sem conta a pagar/.test(await lin('eSemConta')) && /conta não encontrada/.test(await lin('eSumiu')) && /valor no Financeiro/.test(await lin('eValorFin')) && /parcelas antigas/.test(await lin('eParc')) && /sem vínculo no Financeiro/.test(await lin('eSemVinc'))
      && /total da nota/.test(await lin('eTotNota')) && /soma não fecha/.test(await lin('eSoma')) && /ligada a outra entrada/.test(await lin('eOutra')) && /sem nota/.test(await lin('eSemNota')) && /sem foto/.test(await lin('eSemArq')) && /sem nota/.test(await lin('eVelha')) && /sem foto/.test(await lin('eVelha')),
      'cada linha diz com poucas palavras o que pede conferência (ou "em ordem")');
    ok(/em ordem/.test(await lin('eIA')), 'a entrada que veio da leitura por foto (só ia.arquivos) conta como tendo arquivo: está em ordem');
    const cont = () => page.evaluate(() => [...document.querySelectorAll('.alm03-ind .alm03-clic')].map((e) => e.querySelector('b').textContent.trim() + ' ' + e.querySelector('span').textContent.trim()));
    const c0 = await cont();
    ok(c0.join('|') === '2 Sem número da nota|2 Sem foto ou arquivo|8 Pedem conferência|1 Sem conta a pagar', `contadores clicáveis: ${c0.join(' | ')}`);
    await P.foto('03-lista');
    await page.locator('.alm03-clic', { hasText: 'Sem número da nota' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 2 && /Sem número da nota/.test(await page.innerText('#chipsLista')) && await page.locator('.alm03-clic.on').count() === 1, 'tocar em "Sem número da nota" filtra (2 entradas), mostra o filtro em cima e marca o contador');
    ok((await lin('eSemNota')) !== '' && (await lin('eVelha')) !== '', 'são a sem nota recente e a antiga');
    await page.locator('.alm03-clic', { hasText: 'Sem número da nota' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 13, 'tocar de novo tira o filtro (volta às 13)');
    await page.locator('.alm03-clic', { hasText: 'Pedem conferência' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 8, '"Pedem conferência": 8 entradas');
    await page.locator('.alm03-clic', { hasText: 'Pedem conferência' }).click(); await page.waitForTimeout(300);
    await page.locator('.alm03-clic', { hasText: 'Sem conta a pagar' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 1 && (await lin('eSemConta')) !== '' && /2\.347,20/.test(await lin('eSemConta')), '"Sem conta a pagar": a compra de R$ 2.347,20 (só mostra, nada é criado)');
    await page.locator('[data-flimpa]').click().catch(() => {}); await page.waitForTimeout(400);
    /* filtros */
    /* o seletor do programa fica escondido atrás de um controle bonito: muda o valor e avisa a tela, como o controle faz */
    const filtra = async (k, v) => { await page.evaluate(([k, v]) => { const s = document.querySelector(`select[data-f="${k}"]`); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); await page.waitForTimeout(400); return nLin(); };
    ok(await filtra('_doc', 'Sem foto ou arquivo da nota') === 2, 'filtro Documentos: sem foto ou arquivo = 2 (a da leitura por foto não entra)');
    ok(await filtra('_doc', 'Sem nota e sem arquivo') === 1, 'filtro Documentos: sem nota e sem arquivo = 1');
    ok(await filtra('_doc', 'Com nota e com arquivo') === 10, 'filtro Documentos: com nota e com arquivo = 10');
    await filtra('_doc', '');
    ok(await filtra('_cf', 'Ligação com o Financeiro') === 6, 'filtro Conferência: ligação com o Financeiro = 6');
    ok(await filtra('_cf', 'Valores que não fecham') === 2, 'filtro Conferência: valores que não fecham = 2 (total da nota e soma dos itens)');
    ok(await filtra('_cf', 'Nada a conferir') === 5, 'filtro Conferência: nada a conferir = 5');
    await filtra('_cf', '');
    ok(await nLin() === 13, 'sem filtro, voltam as 13');
    /* a busca acha as palavras da conferência */
    await page.fill('#fq', 'valor antigo'); await page.waitForTimeout(500);
    ok(await nLin() === 1 && (await lin('eParc')) !== '', 'a busca "valor antigo" acha a compra com parcelas antigas');
    await page.fill('#fq', ''); await page.waitForTimeout(400);
    ok(await nLin() === 13, 'a busca limpa volta às 13');

    /* ---- C. ficha de cada entrada ---- */
    const ficha = async (id) => { await ir('#/almEntrada/' + id, '#edDoc'); await abas(page); return P.texto('#svCorpo'); };
    let f = await ficha('eOk');
    ok(/Tudo confere/.test(f) && /Itens \+ frete\s*R\$\s*60,00\s*confere/.test(f) && /Contas a pagar no Financeiro\s*R\$\s*60,00 em 1 compromisso\s*confere/.test(f), 'em ordem: "Tudo confere" (itens + frete = total = nota = conta a pagar)');
    f = await ficha('eSemNota'); ok(/sem número da nota/.test(f) && /O número da nota ou do cupom não foi informado/.test(f), 'sem nota: avisa na ficha e explica');
    f = await ficha('eSemArq'); ok(/sem foto ou arquivo/.test(f) && /Nenhuma foto ou PDF da nota foi anexado/.test(f), 'sem arquivo: avisa na ficha e explica');
    const nTit0 = await page.evaluate(() => DATA.fTitulos.length);
    f = await ficha('eSemConta'); ok(/Sem conta a pagar/.test(f) && /Esta compra de R\$\s*2\.347,20 não tem conta a pagar no Financeiro/.test(f) && await page.locator('#edFin').count() >= 1, 'sem conta a pagar (R$ 2.347,20): explica e mantém o botão manual "Lançar a conta a pagar" que já existia');
    ok(await page.evaluate(() => DATA.fTitulos.length) === nTit0, 'abrir a ficha NÃO cria a conta a pagar (só o dono cria, pelo botão)');
    f = await ficha('eSumiu'); ok(/Conta a pagar não encontrada/.test(f) && /1 compromisso que esta entrada guardou não existe mais no Financeiro/.test(f), 'conta sumida: explica');
    f = await ficha('eValorFin'); ok(/Valor no Financeiro diferente/.test(f) && /compromissos no Financeiro somam R\$\s*90,00 \(diferença de R\$\s*10,00\)/.test(f), 'valor diferente no Financeiro: R$ 100,00 contra R$ 90,00');
    f = await ficha('eParc'); ok(/Parcelas gravadas com valor antigo/.test(f) && /somam R\$\s*60,00, mas o total é R\$\s*50,00/.test(f) && /O Financeiro já está com o valor certo/.test(f), 'parcelas antigas: explica que o Financeiro já está certo');
    f = await ficha('eSemVinc'); ok(/Compromisso sem o vínculo de volta/.test(f) && /decisão do dono: nada é mudado sozinho/.test(f), 'sem vínculo de volta: explica e diz que é decisão do dono');
    f = await ficha('eTotNota'); ok(/Total da nota diferente do lançado/.test(f) && /A nota diz R\$\s*55,90 e a entrada foi lançada com R\$\s*50,00 \(diferença de R\$\s*5,90\)/.test(f), 'total da nota diferente: R$ 55,90 contra R$ 50,00');
    f = await ficha('eSoma'); ok(/Itens \+ frete diferente do total/.test(f) && /Os itens somam R\$\s*50,00 e o frete R\$\s*0,00/.test(f) && /total lançado é R\$\s*80,00/.test(f), 'soma que não fecha: itens R$ 50,00 contra total R$ 80,00');
    f = await ficha('eOutra'); ok(/Compromisso ligado a outra entrada/.test(f), 'compromisso ligado a outra entrada: avisa');
    f = await ficha('eVelha'); ok(/sem número da nota/.test(f) && /sem foto ou arquivo/.test(f), 'antiga sem nota e sem arquivo: os dois avisos');
    f = await ficha('eIA');
    ok(/Leitura da nota por IA/.test(f) && /Nota fiscal nº 123/.test(f) && /Total lido da nota\s*R\$\s*60,00\s*igual ao lançado/.test(f) && /2 lidos pela IA · 1 lançados/.test(f) && /1 item com baixa confiança/.test(f) && /Ficou para completar\s*fornecedor/.test(f), 'leitura por foto: documento, total lido, itens lidos × lançados, leitura duvidosa e o que ficou para completar');
    ok(await page.locator('.alm03-gal .alm03-arq').count() === 1 && !/sem foto ou arquivo/.test(f), 'a ficha da leitura por foto mostra o arquivo guardado (não diz "sem foto")');
    /* V291: as abas trocam o painel, e os itens aparecem antes da conferência */
    await ir('#/almEntrada/eOk', '#edDoc'); await ir('#/almEntrada/eIA', '#edDoc');
    const vis = () => page.evaluate(() => [...document.querySelectorAll('[data-enpn]')].filter((x) => !x.hidden).map((x) => x.dataset.enpn).join());
    const v0 = await vis(); await page.click('[data-enab="i"]'); const v1 = await vis(); await page.click('[data-enab="h"]'); const v2 = await vis();
    ok(v0 === 'c' && v1 === 'i' && v2 === 'h', `V291: a ficha abre na Conferência e as abas trocam o painel (${v0} → ${v1} → ${v2})`);
    /* V312: a tela se redesenha sozinha (chegou dado de outro aparelho) e a aba escolhida continua; sair e voltar abre na Conferência */
    await page.evaluate(() => renderTela()); await page.waitForTimeout(300); const v3 = await vis();
    await page.evaluate(() => renderTela()); await page.waitForTimeout(200); const v4 = await vis();
    ok(v3 === 'h' && v4 === 'h' && await page.evaluate(() => document.querySelector('[data-enab="h"]').getAttribute('aria-selected') === 'true' && document.querySelector('[data-enab="c"]').getAttribute('aria-selected') === 'false'), `V312: a ficha se redesenha sozinha e continua na aba escolhida (${v3}, ${v4}); antes voltava para a Conferência`);
    await ir('#/almEntrada/eOk', '#edDoc'); const v5 = await vis(); await ir('#/almEntrada/eIA', '#edDoc'); const v6 = await vis();
    ok(v5 === 'c' && v6 === 'c', `V312: abrir outra entrada, ou voltar a esta depois de sair, começa na Conferência (${v5}, ${v6})`);
    ok(await page.evaluate(() => { const a = document.querySelector('.en-it'), b = document.querySelector('.en-ab'); return !!(a.compareDocumentPosition(b) & 4) && document.querySelectorAll('.en-k').length === 5 && document.querySelectorAll('a.en-l[href^="#/almItens/"]').length === 1; }), 'V291: cinco cartões no alto, itens recebidos primeiro e cada item abre o cadastro dele');
    await P.foto('04-ficha-problema');

    /* ---- D. Contas a pagar ---- */
    await ir('#/almPagar', '.alm03-fin');
    const fin = await P.texto('.alm03-fin');
    ok(/Compras para conferir com o Financeiro · 7/.test(fin), 'Contas a pagar: "Compras para conferir com o Financeiro · 7" (6 compras + 1 compromisso solto)');
    const hrefs = await page.evaluate(() => [...document.querySelectorAll('.alm03-fin a[href^="#/almEntrada/"]')].map((a) => a.getAttribute('href').replace('#/almEntrada/', '')).sort());
    ok(hrefs.join() === ['eOutra', 'eParc', 'eSemConta', 'eSemVinc', 'eSumiu', 'eValorFin'].sort().join(), `a lista tem as 6 compras com problema de Financeiro (${hrefs.join(', ')})`);
    ok(/1 compromisso do Financeiro aponta para uma entrada que não existe mais: nº \d+ \(R\$\s*70,00\)/.test(fin), 'e o compromisso que aponta para entrada apagada');
    ok(/nada é criado, mudado ou apagado sozinho/.test(fin), 'o bloco diz que só mostra');
    await P.foto('05-contas-a-pagar');
    const pv = await page.evaluate(() => { const a = document.querySelector('.alm03-fin a[href="#/almEntrada/eSemConta"]'); return !!a; });
    await page.locator('.alm03-fin a[href="#/almEntrada/eSemConta"]').click(); await page.waitForTimeout(600);
    ok(pv && (await page.evaluate(() => location.hash)) === '#/almEntrada/eSemConta', 'tocar na compra abre a ficha dela');

    /* ---- E. PENDÊNCIAS ---- */
    const pend = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-ent-(fin|val|doc)-/.test(a.key)).map((a) => ({ k: a.key.split('-')[2], prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota, setor: a.setor })));
    const pk = Object.fromEntries(pend.map((x) => [x.k, x]));
    ok(pend.length === 3 && !!pk.fin && !!pk.val && !!pk.doc, 'PENDÊNCIAS ganha 3 avisos de entradas: Financeiro, valores e documentos');
    ok(pk.fin && /^5 compras do almoxarifado com a conta a pagar para conferir/.test(pk.fin.titulo) && pk.fin.rota === '#/almEntradas' && pk.fin.setor === 'Almoxarifado', 'Financeiro: 5 compras (a que só não guarda o vínculo de volta fica de fora)');
    ok(pk.val && /^2 compras do almoxarifado com valores que não fecham/.test(pk.val.titulo) && pk.doc && /^2 compras recentes sem número da nota ou sem foto/.test(pk.doc.titulo), 'valores: 2 compras; documentos: 2 compras recentes (a de 200 dias atrás não vira pendência)');
    ok(pend.every((x) => /Nada é mudado sozinho|Abra a compra|complete quando tiver a nota|O total da nota/.test(x.det)) && !pk.doc.det.includes('Req.'), 'os avisos dizem o que fazer, em português simples');
    /* ---- G. nada foi gravado só por olhar ---- */
    await P.espera(() => true); await page.waitForTimeout(500);
    const bd1 = await P.banco();
    ok(bd0 === bd1, 'nada foi gravado no banco só por abrir a lista, as fichas, as Contas a pagar, os filtros e as pendências');
    /* celular */
    await page.setViewportSize({ width: 390, height: 820 });
    await ir('#/almEntradas', '.alm03-ind'); await page.waitForTimeout(300); await P.foto('06-celular-lista');
    ok(await P.larg() <= 392, 'a lista de Entradas cabe na tela do celular');
    await ir('#/almEntrada/eIA', '#edDoc'); await page.waitForTimeout(300); await P.foto('07-celular-ficha');
    ok(await P.larg() <= 392, 'a ficha da entrada cabe na tela do celular');
    await ir('#/almEntrada/eValorFin', '#edDoc'); ok(await P.larg() <= 392, 'a ficha com avisos cabe na tela do celular');
    await ir('#/almPagar', '.alm03-fin'); ok(await P.larg() <= 392, 'Contas a pagar cabe na tela do celular');
    await page.evaluate(() => { ALMOX_V52.setRE({ id: null, data: hoje(), fornecedorId: 'fA', nota: '', itens: [{ itemId: 'it1', qtd: 2, preco: 5 }], frete: '', forma: 'vista', pagoVia: 'PIX', contaId: '', nParc: 1, venc1: hoje(), recebedor: '', obs: '', totalNota: 12, anexo: null, fotos: {} }); });
    await ir('#/almEntrada/nova', '#eOk'); await page.waitForTimeout(300); await P.foto('08-celular-nova');
    ok(await P.larg() <= 392 && await page.locator('#eItens [data-a03ck]').count() === 1, 'a Nova entrada (com a caixa "conferi") cabe na tela do celular');
    ok(/Pagamento À vista \(PIX\)/.test(await P.texto('#eResumo')) && /Total da nota\s*diferença de R\$\s*2,00/.test(await P.texto('#eResumo')), 'à vista aparece como "À vista (PIX)" e a diferença com a nota (12 contra 10) é mostrada');
  } catch (e) { ok(false, 'erro no roteiro B a E: ' + (e && e.stack || e)); await P.foto('zz-erro-b').catch(() => {}); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('D (tudo ligado), E (só documentos) e F. Contas a pagar limpas, PENDÊNCIAS só de documentos e leitura por foto (IA)');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await page.evaluate(async () => {
      const dia = (n) => addDias(hoje(), -n); const ARQ = { id: 'blob-x', nome: 'nota.png', tipo: 'image/png', tam: 5 };
      await gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: 'it1', nome: 'Parafuso Exemplo 10mm', categoria: 'Peças e manutenção', unidade: 'unidade', foto: { id: 'blob-fx', nome: 'p.jpg', tipo: 'image/jpeg', tam: 1 } }, null, true);
      await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
      const ent = (id, n, o) => gravar('almEntradas', { id, criadoEm: dia(n) + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: dia(n), fornecedorId: 'fA', nota: 'N-' + id, itens: [{ itemId: 'it1', qtd: 10, preco: 5 }], frete: 0, total: 50, totalNota: null, anexo: ARQ, forma: 'prazo', pagoVia: '', parcelas: [{ n: 1, venc: dia(-20), valor: 50 }], recebedor: '', obs: '', finTitulos: ['t-' + id], ...o }, null);
      const tit = (id, e, n) => gravar('fTitulos', { id, numero: n, data: dia(3), descricao: 'Compra do almoxarifado', categoria: 'Fornecedores', setorOrigem: 'Almoxarifado / Cozinha', beneficiarioTipo: 'Outro', beneficiario: 'Fornecedor Exemplo A', beneficiarioNome: 'Fornecedor Exemplo A', valor: 50, vencimento: dia(-20), dataPrevista: '', formaPrevista: 'PIX', condicaoT: 'A prazo', repetir: 'Não repete', pagamentos: [], almEntradaId: e, criadoEm: dia(3) + 'T10:00:00.000Z', criadoPor: 'u_DONO' }, null);
      await ent('eA', 2); await tit('t-eA', 'eA', 1);
      await ent('eB', 3, { anexo: null, nota: '' }); await tit('t-eB', 'eB', 2);
    });
    await P.espera(() => DATA.almEntradas.length === 2 && DATA.fTitulos.length === 2);
    await page.waitForTimeout(600);
    await ir('#/almPagar', '.alm03-fin');
    ok(/Compras para conferir com o Financeiro/.test(await P.texto('.alm03-fin')) && !/Compras para conferir com o Financeiro ·/.test(await P.texto('.alm03-fin')) && /Tudo ligado/.test(await P.texto('.alm03-fin')), 'com tudo ligado ao Financeiro, o bloco diz "Tudo ligado" (sem número)');
    const pend = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-ent-(fin|val|doc)-/.test(a.key)).map((a) => ({ k: a.key.split('-')[2], titulo: a.titulo })));
    ok(pend.length === 1 && pend[0].k === 'doc' && /^1 compra recente sem número da nota ou sem foto/.test(pend[0].titulo), 'sem problema de Financeiro nem de valor: só o aviso de documentos (1 compra recente), no singular');

    /* F. leitura por foto: foto ampliada e aviso quando o número da nota não foi lido */
    const NOTA = { tipoDocumento: 'nota_fiscal', fornecedor: { nome: 'Ferragens Boa Vista Ltda', cnpjCpf: '11.222.333/0001-81' }, documento: { numero: null, dataEmissao: await page.evaluate(() => addDias(hoje(), -1)) },
      itens: [{ codigo: 'P10', descricao: 'PARAFUSO SEXTAVADO 10MM', quantidade: 100, unidade: 'UN', valorUnitario: 0.5, valorTotal: 50, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' }],
      valores: { produtos: 50, total: 50 }, vencimentos: [], boleto: {}, pagamento: { situacao: 'desconhecido' }, categoriaFinanceira: null, ilegiveis: [], observacoes: null };
    await page.evaluate((r) => { window.__resposta = r; }, NOTA);
    await ir('#/almIA', '#liaZona');
    await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 900; cv.height = 500; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 500); x.fillStyle = '#000'; x.font = '28px sans-serif'; x.fillText('NOTA FISCAL EXEMPLO', 40, 60);
      const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
      LANC_IA_V65.adicionar([new File([b], 'nota-exemplo.png', { type: 'image/png' })]);
    });
    await P.espera(() => LANC_IA_V65.estado() && LANC_IA_V65.estado().fase === 'conferir', null, 25000);
    const al = await page.evaluate(() => LANC_IA_V65.alertas());
    ok(al.info.some((x) => /número da nota ou do cupom não foi lido/.test(x)), 'IA: quando o número da nota não foi lido, avisa que a entrada fica sem número e que dá para completar depois');
    ok(/número da nota ou do cupom não foi lido/.test(await P.texto('body')), 'e o aviso aparece na tela de conferência');
    const mini = page.locator('.lia-mini img[data-a03z]');
    ok(await mini.count() >= 1, 'a foto lida aparece em miniatura e é clicável (cursor de lupa)');
    await mini.first().click(); await page.waitForSelector('.alm03-veu .alm03-lb', { timeout: 4000 });
    ok(/nota-exemplo\.png/.test(await P.texto('.alm03-lb')), 'tocar na miniatura da leitura por foto abre a foto ampliada');
    await P.foto('09-ia-foto-ampliada');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(await page.locator('.alm03-veu').count() === 0, 'Esc fecha');
  } catch (e) { ok(false, 'erro no roteiro D, E e F: ' + (e && e.stack || e)); await P.foto('zz-erro-f').catch(() => {}); }
  await P.ctx.close();
}
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
