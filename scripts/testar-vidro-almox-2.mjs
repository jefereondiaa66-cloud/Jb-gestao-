#!/usr/bin/env node
// Teste da V305 (23/12/2026): "Vidro claro" no Setor do Almoxarifado, parte 2 (lançamentos), no navegador, com o banco central
// simulado (scripts/lib/servidor-falso.mjs) e só dados inventados. Confere:
//   1. sem a chave Vidro claro nada da parte 2 entra (nem nas janelas); e o conserto do celular vale também sem a chave:
//      a Entrada de compra e a Nova requisição, com produto escolhido, cabem na tela de 390 px;
//   2. com a chave, na Entrada de compra e na Nova requisição: os mesmos campos e botões de sempre; três colunas no computador;
//      o produto da linha com a cor da categoria; o destino da linha em etiqueta, que muda de cor quando o destino muda;
//      o total em faixa; nada estoura a tela;
//   3. Lançar saída, Entrada sem compra e Lançar por foto: os cartões e botões de sempre, com as cores do desenho;
//   4. ficha da entrada: total em vermelho, produtos com a cor da categoria, trilha, os botões e as abas de sempre;
//   5. janelas do setor (Saída de EPI, Saída sem cadastro, ficha do produto, confirmação): quadrado colorido, botão de fechar
//      que aciona o "Voltar" da própria janela, rodapé sempre à vista, os campos de sempre; fora do setor a janela não muda;
//   6. abrir e mexer nas peças novas não grava nada; e o lançamento de verdade continua funcionando (uma requisição confirmada);
//   7. 390 px (celular) e 1280 px (computador); nenhum erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-almox-2.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const FOTOS = process.argv[2] || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docsBase = (vidro) => [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Um', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Operador Exemplo' }],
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
const titulo = (t) => console.log('\n' + t);
const erros = [];

async function abrir(largura, vidro) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(largura + ': ' + String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(largura + ': console: ' + m.text()); if (/V30[35] vidro almoxarifado/.test(m.text())) erros.push(largura + ': aviso do bloco: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase(vidro) });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
  const voltar = async () => { await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(450); };
  const hash = () => page.evaluate(() => location.hash);
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `vidro-almox2-${largura}-${n}.png`), fullPage: true }); };
  const estouro = () => page.evaluate(() => {
    const W = document.documentElement.clientWidth; const corpo = document.querySelector('#conteudo') || document.body;
    const rola = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
    const fora = [...corpo.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 1 && b.height > 1 && b.right > W + 1 && s.position !== 'fixed' && s.position !== 'absolute' && !rola(e); })
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className || '').split(' ')[0] + ' (até ' + Math.round(e.getBoundingClientRect().right) + ' px)');
    return { pagina: document.documentElement.scrollWidth > W + 1, fora };
  });
  const banco = () => page.evaluate(async () => {
    await new Promise((r) => { const t0 = Date.now(); const f = () => { try { if (APP.central.estado().pendentes === 0 || Date.now() - t0 > 8000) return r(); } catch (e) { return r(); } setTimeout(f, 100); }; f(); });
    const o = []; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\//.test(k)) o.push(k + '=' + JSON.stringify(d.dados)); }); o.sort();
    return { n: o.length, docs: o.join('\n') };
  });
  return { ctx, page, ir, voltar, hash, foto, estouro, banco };
}

/* dados inventados: 8 produtos nos três estoques, saldo inicial, uma compra de hoje, três requisições na semana, uma ferramenta emprestada */
async function semear(page) {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), ...o }, null, true);
    const d = (n) => addDias(hoje(), n); const hj = hoje(); const agora = new Date().toISOString();
    await mk({ id: 'p1', nome: 'Rolamento Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade', minimo: 10 });
    await mk({ id: 'p2', nome: 'Parafuso Exemplo', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ id: 'p3', nome: 'Óleo Exemplo 68', categoria: 'Peças e manutenção', unidade: 'litro', minimo: 5 });
    await mk({ id: 'e1', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par' });
    await mk({ id: 'e2', nome: 'Capacete Exemplo', categoria: 'EPI', unidade: 'unidade', ca: '12345', caValidade: d(-10) });
    await mk({ id: 't1', nome: 'Martelo Exemplo', categoria: 'Ferramentas', unidade: 'unidade' });
    await mk({ id: 'c1', nome: 'Arroz Exemplo', categoria: 'Cozinha', unidade: 'kg' });
    await mk({ id: 'l1', nome: 'Detergente Exemplo', categoria: 'Limpeza', unidade: 'unidade' });
    const aj = (id, itemId, qtd) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id, itemId, data: d(-120), tipo: 'entrada', qtd, motivo: 'Saldo inicial', origem: 'estoque-produtos', precoUnit: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
    await aj('a1', 'p1', 3); await aj('a2', 'p2', 50); await aj('a3', 'e1', 4); await aj('a4', 'e2', 2); await aj('a5', 't1', 2); await aj('a6', 'c1', 10); await aj('a7', 'l1', 6); await aj('a8', 'p3', 40);
    await gravar('almFornecedores', { id: 'fx1', nome: 'Fornecedor Exemplo', ativo: true, criadoEm: agora }, null);
    await gravar('almEntradas', { id: 'en1', criadoEm: agora, criadoPor: 'u_DONO', data: hj, fornecedorId: 'fx1', nota: 'N-1', itens: [{ itemId: 'p1', qtd: 10, preco: 25 }, { itemId: 'c1', qtd: 20, preco: 6 }], frete: 0, total: 370, totalNota: 370, forma: 'prazo', pagoVia: '', parcelas: [{ n: 1, venc: d(10), valor: 370 }], recebedor: '', obs: '', finTitulos: [] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's1', numero: 1, data: hj, setor: 'Manutenção', solicitante: 'Funcionário Exemplo Um', itens: [{ itemId: 'p3', qtd: 8, custoUnit: 22, custoTotal: 176 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's2', numero: 2, data: d(-2), setor: 'Produção', solicitante: '', itens: [{ itemId: 'p1', qtd: 2, custoUnit: 23.85, custoTotal: 47.7 }, { itemId: 'p3', qtd: 10, custoUnit: 22, custoTotal: 220 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's3', numero: 3, data: d(-3), setor: 'Cozinha', solicitante: '', itens: [{ itemId: 'c1', qtd: 4, custoUnit: 5.67, custoTotal: 22.68 }] }, null);
    await gravar('almSaidas', { ...MODS.almSaidas.padrao(), id: 's4', numero: 4, data: d(-20), setor: 'Pátio', solicitante: '', itens: [{ itemId: 'p2', qtd: 1, custoUnit: 1, custoTotal: 1 }] }, null);
    await gravar('almEmprestimos', { id: 'emp1', jbt: 'emprestimo', data: d(-10), previsao: d(-3), itemId: 't1', qtd: 1, funcId: 'f1', setor: 'Produção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: agora, criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 8 && DATA.almSaidas.length === 4 && DATA.almEntradas.length === 1 && DATA.almAjustes.length === 8, null, { timeout: 15000 });
}

const RE = () => ALMOX_V52.setRE({ id: null, data: hoje(), fornecedorId: 'fx1', nota: 'N-2', itens: [{ itemId: 'p1', qtd: 10, preco: 5 }, { itemId: 'c1', qtd: 4, preco: 12.5 }, { itemId: 'l1', qtd: 2, preco: '' }], frete: 10, forma: 'prazo', pagoVia: 'PIX', contaId: '', nParc: 2, venc1: addDias(hoje(), 30), recebedor: '', obs: '', totalNota: 110, anexo: null, fotos: {} });
const RS = () => ALMOX_V52.setRS({ id: null, numero: null, data: hoje(), setor: 'Manutenção', maquinaId: '', finalidade: 'troca de óleo', solicitante: 'Funcionário Exemplo Um', autorizado: '', entregador: 'Dono', obs: '', itens: [{ itemId: 'p3', qtd: 4 }, { itemId: 'p1', qtd: 1 }] });
const pecas2 = (page) => page.evaluate(() => ({ novas: document.querySelectorAll('.val2-jq,.val2-x').length, marcas: document.querySelectorAll('.val2-jan,.val2-cab,.val2-sub,.val2-larga,.val2-ficha,.val2-pe,[data-val-dest],[data-val-rota],.ei-pick[data-val-tom],.en-p>em[data-val-tom]').length }));
const cabe = (page) => page.evaluate(() => { const g = document.querySelector('.vd-grade'), f = document.querySelector('.vd-form'); const W = document.documentElement.clientWidth; const a = g.getBoundingClientRect(), b = f.getBoundingClientRect();
  const lim = b.right; const fora = [...f.querySelectorAll('*')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 1 && q.height > 1 && q.right > lim + 1 && getComputedStyle(e).position !== 'absolute'; }).length;
  return { ok: b.width <= a.width + 1 && b.right <= W + 1 && fora === 0, txt: `formulário ${Math.round(b.width)} px em ${Math.round(a.width)} px, tela ${W} px, ${fora} peça(s) para fora` }; });
const fundo = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).backgroundImage : ''; }, sel);
const colunas = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).gridTemplateColumns.split(' ').filter(Boolean).length : 0; }, sel);
const fecharTudo = async (page) => { await page.evaluate(() => { document.querySelectorAll('body>.veu').forEach((v) => { const b = [...v.querySelectorAll('.acoes button')].find((x) => /^(Voltar|Fechar|Cancelar)$/.test(x.textContent.trim())); if (b) b.click(); else v.remove(); }); }); await page.waitForTimeout(500); await page.evaluate(() => document.querySelectorAll('body>.veu').forEach((v) => v.remove())); };
const semJanela = (page) => page.waitForFunction(() => !document.querySelector('body>.veu'), null, { timeout: 4000 }).then(() => true, () => false);
const janela = (page) => page.evaluate(() => { const m = document.querySelector('body>.veu>.modal'); if (!m) return null; const q = m.querySelector(':scope>.val2-jq'), x = m.querySelector(':scope>.val2-x'), pe = m.querySelector(':scope>.acoes.val2-pe'); const b = m.getBoundingClientRect();
  return { classes: [...m.classList].filter((c) => /^val2-/.test(c)).sort().join(' '), tom: q ? q.dataset.valTom : '', desenho: !!(q && q.querySelector('svg')), x: !!x, pe: pe ? getComputedStyle(pe).position : '', titulo: (m.querySelector(':scope>h3') || {}).textContent || '', largura: Math.round(b.width), cabe: b.left >= -1 && b.right <= document.documentElement.clientWidth + 1,
    botoes: [...m.querySelectorAll(':scope>.acoes button')].map((z) => z.textContent.trim()), vigias: window.JB_VIDRO_ALM2 ? JB_VIDRO_ALM2.janelas() : -1 }; });

try {
  /* ---------- 1. sem a chave ---------- */
  titulo('=== sem a chave Vidro claro ===');
  { const P = await abrir(390, false); const { page, ir } = P; await semear(page);
    await page.evaluate(RE); await ir('#/almEntrada/nova', '#eOk'); await page.waitForTimeout(400);
    let c = await cabe(page); ok(c.ok, `celular, sem a chave: a Entrada de compra com produtos escolhidos cabe na tela (${c.txt})`);
    let p = await pecas2(page); ok(p.novas === 0 && p.marcas === 0, `sem a chave nada da parte 2 entra na Entrada de compra (${JSON.stringify(p)})`);
    await page.evaluate(RS); await ir('#/almSaida/nova', '#sOk'); await page.waitForTimeout(400);
    c = await cabe(page); ok(c.ok, `celular, sem a chave: a Nova requisição com produtos escolhidos cabe na tela (${c.txt})`);
    await ir('#/almLancSaida', '.als-ops'); await page.click('.als-ops .als-epi'); await page.waitForSelector('body>.veu>.modal');
    p = await pecas2(page); ok(p.novas === 0 && p.marcas === 0, `sem a chave a janela "Saída de EPI" é a de antes (${JSON.stringify(p)})`);
    await fecharTudo(page); await P.ctx.close(); }
  { const P = await abrir(1280, false); const { page, ir } = P; await semear(page);
    await page.evaluate(RE); await ir('#/almEntrada/nova', '#eOk');
    ok(await colunas(page, '.vd-form .campos') === 2, 'computador, sem a chave: os campos continuam em duas colunas');
    await P.ctx.close(); }

  for (const largura of [1280, 390]) {
    const cel = largura < 700;
    titulo(`=== com a chave Vidro claro · ${largura} px (${cel ? 'celular' : 'computador'}) ===`);
    const P = await abrir(largura, true); const { page, ir, voltar, hash, foto, estouro, banco } = P;
    await semear(page);
    const antes = await banco();

    /* ---------- 2. Entrada de compra ---------- */
    titulo('Entrada de compra');
    await page.evaluate(RE); await ir('#/almEntrada/nova', '#eOk'); await page.waitForTimeout(500);
    await foto('entrada');
    { const r = await page.evaluate(() => { const tem = (s) => !!document.querySelector(s);
        return { campos: ['#eForn', '#eNota', '#eData', '#eRec', '#eTotN', '#eFotoW', '#eFrete', '#eForma', '#ePv', '#eConta', '#eN', '#eV1', '#eObs'].filter((s) => !tem(s)), botoes: ['#eLimpar', '#eNovoF', '#eAdd', '#a03CkTodos', '#eNovoI', '#eOk'].filter((s) => !tem(s)),
          secoes: [...document.querySelectorAll('.vd-form>fieldset.sec>legend')].map((l) => l.textContent.trim()), linhas: document.querySelectorAll('#eItens tr').length,
          tons: [...document.querySelectorAll('#eItens .ei-pick')].map((b) => b.dataset.valTom || ''), dest: [...document.querySelectorAll('#eItens .ei-dest')].map((d) => d.dataset.valDest || ''),
          total: (document.querySelector('#eResumo .vd-grande b') || {}).textContent.replace(/\s+/g, ' ').trim(), resumo: document.querySelectorAll('#eResumo .vd-tot>div').length, rota: (document.querySelector('#conteudo>.alm-ui') || {}).dataset.valRota,
          cabTom: (document.querySelector('.sv-corpo .sec-cab .sec-ic') || {}).dataset.valTom, trilha: (document.querySelector('.val-trilha') || {}).textContent }; });
      ok(r.campos.length === 0 && r.botoes.length === 0, `os campos e os botões de sempre continuam${r.campos.length || r.botoes.length ? ' → faltam ' + r.campos.concat(r.botoes).join(', ') : ' (13 campos, 6 botões)'}`);
      ok(r.secoes.join(' | ') === 'Fornecedor e nota | Itens recebidos | Frete e pagamento' && r.linhas === 3, `as três seções e as 3 linhas de item (${r.secoes.join(' | ')})`);
      ok(await colunas(page, '.vd-form .campos') === (cel ? 1 : 3), cel ? 'no celular, um campo embaixo do outro' : 'no computador, os campos em três colunas');
      ok(r.tons.join(',') === 'slate,orange,teal', `o produto da linha com a cor da categoria (${r.tons.join(', ')})`);
      ok(r.dest.length >= 1 && r.dest.every((d) => d === 'auto'), `o destino da linha em etiqueta (${r.dest.join(', ')})`);
      ok(r.total === 'R$ 110,00' && r.resumo >= 9 && /linear-gradient/.test(await fundo(page, '#eResumo .vd-grande')), `o resumo de sempre, com o total em faixa (${r.total}, ${r.resumo} linhas)`);
      ok(r.rota === 'almEntrada' && r.cabTom === 'red' && /Entrada de compra/.test(r.trilha || ''), 'cabeçalho com o quadrado vermelho e a trilha');
      const c = await cabe(page); ok(c.ok, `o formulário cabe na tela (${c.txt})`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`);
      /* trocar o destino de uma linha: o campo é o de sempre; a etiqueta acompanha */
      const d = await page.evaluate(async () => { const s = document.querySelector('#eItens .ei-dest select'); if (!s || ![...s.options].some((o) => o.value === 'combustivel')) return null; s.value = 'combustivel'; s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 500));
        const s2 = document.querySelector('#eItens .ei-dest select'); const dd = s2.closest('.ei-dest'); const a = { valor: s2.value, marca: dd.dataset.valDest, rascunho: (ALMOX_V52.rascunho().RE.itens[0] || {}).destino || '' };
        s2.value = ''; s2.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 500)); const s3 = document.querySelector('#eItens .ei-dest select'); a.volta = s3.closest('.ei-dest').dataset.valDest; return a; });
      ok(d && d.marca === (d.valor || 'auto') && d.volta === 'auto', `trocar o destino muda a cor da etiqueta e voltar desfaz (${JSON.stringify(d)})`); }

    /* ---------- 2b. Nova requisição ---------- */
    titulo('Nova requisição');
    await page.evaluate(RS); await ir('#/almSaida/nova', '#sOk'); await page.waitForTimeout(500);
    await foto('requisicao');
    { const r = await page.evaluate(() => { const tem = (s) => !!document.querySelector(s);
        return { campos: ['#sSol', '#sData', '#sSetor', '#sMaq', '#sFin', '#sEnt', '#sAut', '#sObs', '#sOk'].filter((s) => !tem(s)), secoes: [...document.querySelectorAll('.vd-form>fieldset.sec>legend')].map((l) => l.textContent.trim()), linhas: document.querySelectorAll('#sItens tr').length,
          total: (document.querySelector('#sResumo .vd-grande b') || {}).textContent.replace(/\s+/g, ' ').trim(), botoes: [...document.querySelectorAll('.vd-form button')].map((b) => b.textContent.trim()).filter((t) => /Adicionar item|Anotar o que foi pedido/.test(t)).length }; });
      ok(r.campos.length === 0 && r.botoes === 2, `os campos e os botões de sempre continuam${r.campos.length ? ' → faltam ' + r.campos.join(', ') : ''}`);
      ok(r.secoes.join(' | ') === 'Para quem vai o material | Itens | Quem entrega e quem autoriza' && r.linhas === 2, `as três seções e as 2 linhas (${r.secoes.join(' | ')})`);
      ok(await colunas(page, '.vd-form .campos') === (cel ? 1 : 3), cel ? 'no celular, um campo embaixo do outro' : 'no computador, os campos em três colunas');
      ok(r.total === 'R$ 25,00' && /linear-gradient/.test(await fundo(page, '#sResumo .vd-grande')), `o resumo de sempre, com o valor em faixa (${r.total})`);
      const c = await cabe(page); ok(c.ok, `o formulário cabe na tela (${c.txt})`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`); }

    /* ---------- 3. Lançar saída, Entrada sem compra, Lançar por foto ---------- */
    titulo('Lançar saída, Entrada sem compra e Lançar por foto');
    await ir('#/almLancSaida', '.als-ops .als-op'); await foto('lancar-saida');
    { const r = await page.evaluate(() => ({ n: document.querySelectorAll('.als-ops .als-op').length, f: [...document.querySelectorAll('.als-ops .als-op .als-ic')].map((e) => getComputedStyle(e).backgroundImage), rep: document.querySelectorAll('.alm04-replist .btn').length, hoje: !!document.querySelector('.als-hoje') }));
      ok(r.n === 3 && r.f.every((x) => /linear-gradient/.test(x)) && new Set(r.f).size === 3, 'os três tipos de saída, cada um com a sua cor');
      ok(r.rep >= 3 && r.hoje, `"Repetir uma requisição anterior" (${r.rep}) e "Saídas de hoje" continuam`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`);
      await page.click('.als-ops a.als-op'); await page.waitForTimeout(500); ok(await hash() === '#/almSaida/nova', '"Saída para um setor" abre a Nova requisição');
      await voltar(); ok(await hash() === '#/almLancSaida', 'o Voltar volta UMA posição'); }
    await ir('#/almSemCompra', '.als-ops .als-op'); await foto('sem-compra');
    { const r = await page.evaluate(() => ({ n: document.querySelectorAll('.als-ops .als-op').length, f: [...document.querySelectorAll('.als-ops .als-op .als-ic')].map((e) => getComputedStyle(e).backgroundImage), lista: document.querySelectorAll('#svCorpo>.bloco .lst li').length }));
      ok(r.n === 2 && r.f.every((x) => /linear-gradient/.test(x)) && new Set(r.f).size === 2 && r.lista === 8, `Entrada sem compra: os dois caminhos com a cor do desenho e a lista das últimas (${r.lista})`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`); }
    await ir('#/almIA', '#liaZona'); await foto('por-foto');
    { const r = await page.evaluate(() => ({ bt: document.querySelectorAll('#liaZona .lia-bts .lia-bt').length, f: getComputedStyle(document.querySelector('#liaZona .lia-zona-ic')).backgroundImage }));
      ok(r.bt === 3 && /linear-gradient/.test(r.f), 'Lançar por foto: os três botões de sempre e o quadrado azul');
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`); }

    /* ---------- 4. ficha da entrada ---------- */
    titulo('Ficha da entrada');
    await ir('#/almEntrada/en1', '.en .en-ks'); await page.waitForTimeout(400); await foto('ficha-entrada');
    { const r = await page.evaluate(() => ({ total: getComputedStyle(document.querySelector('.en-ks .en-k.k-g')).backgroundImage, ks: document.querySelectorAll('.en-ks .en-k').length, tons: [...document.querySelectorAll('.en .en-l .en-p>em')].map((e) => e.dataset.valTom || ''),
        bot: [...document.querySelectorAll('.en .sec-cab .acoes>*')].map((b) => b.textContent.trim()), trilha: (document.querySelector('.en .val-trilha') || {}).textContent || '', tom: (document.querySelector('.en .sec-cab .sec-ic') || {}).dataset.valTom, abas: document.querySelectorAll('.en-abas [role=tab]').length }));
      ok(/linear-gradient/.test(r.total) && r.ks === 5, 'os cinco indicadores, com o total em vermelho');
      ok(r.tons.join(',') === 'slate,orange', `os produtos com a cor da categoria (${r.tons.join(', ')})`);
      ok(r.bot.join(' | ') === 'Entradas | Registro da entrada | Editar | Excluir', `os botões de sempre (${r.bot.join(' | ')})`);
      ok(/Setor do Almoxarifado/.test(r.trilha) && /Histórico/.test(r.trilha) && r.tom === 'red', `trilha e quadrado no cabeçalho (${r.trilha.replace(/\s+/g, ' ').trim()})`);
      await page.click('.en-abas [data-enab="h"]'); await page.waitForTimeout(250);
      ok(r.abas === 2 && await page.evaluate(() => !document.querySelector('[data-enpn="h"]').hidden && document.querySelector('[data-enpn="c"]').hidden), 'as abas Conferência e Histórico continuam trocando');
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`); }

    /* ---------- 5. janelas ---------- */
    titulo('Janelas do setor');
    await ir('#/almLancSaida', '.als-ops .als-epi'); await page.click('.als-ops .als-epi'); await page.waitForSelector('body>.veu>.modal.val2-jan'); await page.waitForTimeout(300); await foto('janela-epi');
    { const j = await janela(page);
      ok(j.classes === 'val2-cab val2-jan val2-sub' && j.tom === 'green' && j.desenho && j.x, `"Saída de EPI": quadrado verde, título e botão de fechar (${j.classes})`);
      ok(j.pe === 'sticky' && j.botoes.join('/') === 'Voltar/Confirmar saída', 'rodapé sempre à vista, com os botões de sempre');
      ok(await page.evaluate(() => ['#lpQ', '#lpL', '#lpS', '#lpQuem', '#lpSet', '#lpEnt', '#lpData', '#lpObs'].every((s) => document.querySelector('.veu ' + s))), 'os campos de sempre da janela');
      ok(j.cabe && j.vigias === 1, `a janela cabe na tela (${j.largura} px) e tem um vigia só`);
      await page.fill('#lpQ', 'capa'); await page.waitForTimeout(350);
      const j2 = await janela(page); ok(j2.x && j2.desenho && await page.evaluate(() => document.querySelectorAll('#lpL .apr-pki').length) === 1, 'pesquisar dentro da janela continua filtrando, e o cabeçalho novo continua lá');
      await page.click('.veu .val2-x'); ok(await semJanela(page), 'o botão de fechar fecha a janela (aciona o "Voltar")');
      ok(await page.evaluate(() => JB_VIDRO_ALM2.janelas()) === 0, 'fechou a janela, o vigia sai junto'); }
    await page.click('.als-ops .als-semcad'); await page.waitForSelector('body>.veu>.modal.val2-jan'); await page.waitForTimeout(300); await foto('janela-sem-cadastro');
    { const j = await janela(page);
      ok(/val2-larga/.test(j.classes) && j.tom === 'blue' && j.x && j.botoes.join('/') === 'Voltar/Cadastrar e dar saída', `"Saída sem cadastro": quadrado azul e os botões de sempre (${j.classes})`);
      const col = await page.evaluate(() => getComputedStyle(document.querySelector('.veu fieldset.sec>.campos')).gridTemplateColumns.split(' ').filter(Boolean).length);
      ok(cel ? col === 1 : (col === 3 && j.largura > 700), cel ? 'no celular, um campo embaixo do outro' : `no computador, janela larga com os campos em três colunas (${j.largura} px)`);
      ok(j.cabe, 'a janela cabe na tela');
      await page.click('.veu .val2-x'); ok(await semJanela(page), 'o botão de fechar fecha a janela'); }
    await ir('#/almProdutos', '#prL .apr-card'); await page.evaluate(() => document.querySelector('#prL .apr-card [data-ver]').click()); await page.waitForSelector('body>.veu>.modal.val2-jan'); await page.waitForTimeout(300); await foto('ficha-produto');
    { const j = await janela(page);
      const f = await page.evaluate(() => { const m = document.querySelector('.veu>.modal'); const a = m.querySelector('.apr-fi').getBoundingClientRect(), k = m.querySelector('.apr-kv').getBoundingClientRect();
        return { lado: a.right <= k.left + 1, emcima: a.bottom <= k.top + 1, acoes: [...m.querySelectorAll('.apr-fi-ac .btn')].filter((b) => { const q = b.getBoundingClientRect(); return q.width > 20 && q.height > 20; }).length, dados: m.querySelectorAll('.apr-kv>div').length, saldo: getComputedStyle(m.querySelector('.apr-fi-sd')).backgroundImage, nome: m.querySelector('h3').textContent }; });
      ok(/val2-ficha/.test(j.classes) && j.tom === 'purple' && j.x, `ficha do produto (${f.nome}): quadrado com a cor da categoria (${j.tom})`);
      ok(cel ? f.emcima : f.lado, cel ? 'no celular, o saldo em cima e os dados embaixo' : 'no computador, o saldo de um lado e os dados do outro');
      ok(f.acoes >= 5 && f.dados >= 6 && /linear-gradient/.test(f.saldo), `os botões (${f.acoes}) e os dados (${f.dados}) de sempre, com o saldo em vermelho`);
      ok(j.cabe && j.botoes.join('/') === 'Voltar', 'a janela cabe na tela');
      await page.click('.veu .val2-x'); ok(await semJanela(page), 'o botão de fechar fecha a ficha'); }
    { const n0 = await page.evaluate(() => DATA.almItens.length);
      await page.evaluate(() => document.querySelector('#prL .apr-card [data-exp]').click()); await page.waitForSelector('body>.veu>.modal.val2-jan'); await page.waitForTimeout(250);
      const j = await janela(page); ok(j.tom === 'red' && j.x && j.botoes[0] === 'Cancelar', `janela de confirmação: quadrado vermelho de aviso (${j.titulo})`);
      await page.click('.veu .val2-x'); ok(await semJanela(page) && await page.evaluate(() => DATA.almItens.length) === n0, 'fechar pela janela é o mesmo que "Cancelar": nada é excluído'); }
    await ir('#/almoco'); await page.waitForTimeout(400);
    { await page.evaluate(() => { confirmar('Janela de fora', 'Teste fora do Almoxarifado'); }); await page.waitForSelector('body>.veu>.modal'); await page.waitForTimeout(300);
      const p = await pecas2(page); ok(p.novas === 0 && p.marcas === 0 && await page.evaluate(() => JB_VIDRO_ALM2.janelas()) === 0, 'fora do Almoxarifado a janela não muda e não é vigiada');
      await fecharTudo(page); }

    /* ---------- 6. nada gravado; e o lançamento de verdade continua funcionando ---------- */
    const depois = await banco();
    ok(antes.n === depois.n && antes.docs === depois.docs, `abrir e mexer nas peças novas não gravou nada no banco (${antes.n} = ${depois.n})`);
    titulo('Lançamento de verdade');
    { const n0 = await page.evaluate(() => DATA.almSaidas.length);
      await page.evaluate(() => ALMOX_V52.setRS({ id: null, numero: null, data: hoje(), setor: 'Manutenção', maquinaId: '', finalidade: 'teste', solicitante: '', autorizado: '', entregador: 'Dono', obs: '', itens: [{ itemId: 'p2', qtd: 1 }] }));
      await ir('#/almSaida/nova', '#sOk'); await page.click('#sOk');
      await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 6000 });
      const j = await janela(page); ok(j && /val2-jan/.test(j.classes) && j.x, `a confirmação da requisição abre com o cabeçalho novo (${j ? j.titulo : ''})`);
      await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click();
      const gravou = await page.waitForFunction((n) => DATA.almSaidas.length === n + 1, n0, { timeout: 15000 }).then(() => true, () => false);
      ok(gravou, 'confirmar a requisição grava a saída, como sempre');
      await page.waitForTimeout(600); await fecharTudo(page); }
    await P.ctx.close();
  }
  titulo('Erros de JavaScript');
  ok(erros.length === 0, erros.length ? erros.slice(0, 5).join('\n    ') : 'nenhum erro de JavaScript');
} finally { await browser.close(); http.close(); }
console.log(`\n${total - falhas}/${total} conferências passaram`);
process.exit(falhas ? 1 : 0);
