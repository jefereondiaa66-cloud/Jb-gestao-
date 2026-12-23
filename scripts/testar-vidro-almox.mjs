#!/usr/bin/env node
// Teste da V303 (22/12/2026): "Vidro claro" no Setor do Almoxarifado, parte 1 (alicerce, início e produtos), no navegador,
// com o banco central simulado (scripts/lib/servidor-falso.mjs) e só dados inventados. Confere:
//   1. sem a chave Vidro claro nada muda: nenhuma peça nova e nenhuma classe nova nas telas do Almoxarifado;
//   2. com a chave: a faixa de telas aparece em todas as telas do setor, com as MESMAS abas do menu (mesma regra de quem vê),
//      cada aba leva à tela certa e o Voltar volta UMA posição; "Mais" mostra as outras telas;
//   3. Início: "Compras de hoje" e "Saídas de hoje" abrem as janelas de sempre; os três estoques mostram o mesmo valor do
//      indicador e abrem a tela certa; "Saídas da semana por setor" soma as requisições dos últimos 7 dias; "Para conferir
//      no estoque" continua com os mesmos números e cada um abre a lista; nenhum atalho ou indicador saiu da página;
//   4. Estoque / Produtos: os mesmos produtos e os mesmos botões de cada produto; Cartões e Lista; os grupos em botões mexem
//      no filtro de grupo da tela; a tabela "Valor por categoria" fecha com o valor do estoque e filtra ao toque;
//   5. Limpeza e Cozinha com cartões; Refeições e as telas de outros setores ficam sem o bloco;
//   6. 390 px (celular) e 1280 px (computador) sem nada estourando a tela; o título não fica por baixo dos botões no celular;
//   7. abrir e mexer nas peças novas não grava nada no banco; nenhum erro de JavaScript.
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-almox.mjs [pasta-das-capturas]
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
const TELAS = ['setor-almox', 'almProdutos', 'almLimpeza', 'almCozinha', 'almEstoque', 'almEntrada/nova', 'almSemCompra', 'almLancSaida', 'almEntradas', 'almReqSemana', 'almMov', 'almAjustes',
  'almInventarios', 'almEpis', 'almEmprestimos', 'almFuncionarios', 'almPagar', 'almItens', 'almGrupos', 'almFornecedores', 'almResp', 'almRel'];

async function abrir(largura, vidro) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(largura + ': ' + String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(largura + ': console: ' + m.text()); if (/V303 vidro almoxarifado/.test(m.text())) erros.push(largura + ': aviso do bloco: ' + m.text()); });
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
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `vidro-almox-${largura}-${n}.png`), fullPage: true }); };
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
const pecas = (page) => page.evaluate(() => ({ corpo: document.body.classList.contains('vc-alm'), novas: document.querySelectorAll('.val-faixa,.val-est,.val-sem,.val-grp,.val-ver,.val-gt,.val-trilha,.val-q,[data-val-hoje]').length, marcas: document.querySelectorAll('.val-ini,.val-cart,.val-noest,.val-dup,.val-so,[data-val-tom]').length }));

try {
  /* ---------- 1. sem a chave ---------- */
  titulo('=== sem a chave Vidro claro (1280 px) ===');
  { const P = await abrir(1280, false); const { page, ir } = P; await semear(page);
    for (const t of ['setor-almox', 'almProdutos', 'almCozinha', 'almEntradas']) { await ir('#/' + t, '#svCorpo'); const p = await pecas(page); ok(!p.corpo && p.novas === 0 && p.marcas === 0, `${t}: sem a chave não entra peça nem classe nova (${JSON.stringify(p)})`); }
    await P.ctx.close(); }

  for (const largura of [1280, 390]) {
    titulo(`=== com a chave Vidro claro · ${largura} px (${largura < 500 ? 'celular' : 'computador'}) ===`);
    const P = await abrir(largura, true); const { page, ir, voltar, hash, foto, estouro, banco } = P;
    await semear(page);
    const antes = await banco();

    /* ---------- 2. alicerce ---------- */
    titulo('Faixa de telas e cabeçalho');
    for (const t of TELAS) {
      await ir('#/' + t, '#svCorpo');
      const r = await page.evaluate(() => { const raiz = document.querySelector('#conteudo>.alm-ui'); const f = raiz && raiz.querySelector(':scope>.val-faixa'); const menu = raiz ? [...raiz.querySelectorAll(':scope>.sv-topo .sv-abas .dir-aba')] : [];
        const fa = f ? [...f.querySelectorAll('a')] : []; const on = menu.find((a) => a.classList.contains('on')); const fon = fa.find((a) => a.classList.contains('on'));
        const cab = document.querySelector('.sv-corpo .sec-cab'); let sobre = false;
        if (cab) { const h = cab.querySelector('h1'), ac = cab.querySelector('.acoes'); if (h && ac && ac.children.length && h.offsetParent && ac.offsetParent) { const a = h.getBoundingClientRect(), b = ac.getBoundingClientRect(); sobre = !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1); } }
        return { corpo: document.body.classList.contains('vc-alm'), tem: !!f, iguais: menu.length > 0 && menu.length === fa.length && menu.every((a, i) => a.getAttribute('href') === fa[i].getAttribute('href')), on: on ? on.getAttribute('href') : '', fon: fon ? fon.getAttribute('href') : '', vis: fon ? fon.getBoundingClientRect().width > 20 : false, tom: cab && cab.querySelector('.sec-ic') ? cab.querySelector('.sec-ic').dataset.valTom || '' : 'sem-cab', sobre }; });
      ok(r.corpo && r.tem && r.iguais, `${t}: faixa com as mesmas abas do menu`);
      ok(r.on === r.fon && r.vis, `${t}: a aba marcada na faixa é a do menu (${r.fon})`);
      ok(!r.sobre, `${t}: o título não fica por baixo dos botões`);
      const e = await estouro(); ok(!e.pagina && !e.fora.length, `${t}: nada estoura a tela${e.fora.length ? ' → ' + e.fora.join(', ') : ''}`);
    }
    await ir('#/setor-almox', '.val-faixa');
    { const n0 = await page.evaluate(() => { const f = document.querySelector('.val-faixa'); return { vis: [...f.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().width > 20).length, tot: f.querySelectorAll('a').length, mais: !!f.querySelector('[data-val-mais]') }; });
      ok(n0.mais && n0.vis < n0.tot, `"Mais" guarda as outras telas (${n0.vis} de ${n0.tot} à vista)`);
      await page.click('.val-faixa [data-val-mais]'); await page.waitForTimeout(200);
      const n1 = await page.evaluate(() => { const f = document.querySelector('.val-faixa'); return [...f.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().width > 20).length; });
      ok(n1 === n0.tot, `"Mais" mostra todas as ${n0.tot} telas do menu`);
      await page.evaluate(() => { const a = [...document.querySelectorAll('.val-faixa a')].find((x) => x.getAttribute('href') === '#/almItens'); a.click(); }); await page.waitForTimeout(500);
      ok(await hash() === '#/almItens', 'tela do "Mais" (Itens) abre pela faixa');
      await voltar(); ok(await hash() === '#/setor-almox', 'o Voltar volta UMA posição (Itens → Início)');
      await page.click('.val-faixa [data-val-mais]'); await page.waitForTimeout(200);
      await page.evaluate(() => { const a = [...document.querySelectorAll('.val-faixa a')].find((x) => x.getAttribute('href') === '#/almEpis'); a.click(); }); await page.waitForTimeout(500);
      ok(await hash() === '#/almEpis', 'aba da faixa (EPIs) abre a tela');
      const tr = await page.evaluate(() => { const t = document.querySelector('.val-trilha'); return t ? t.textContent.replace(/\s+/g, ' ').trim() : ''; });
      ok(/Setor do Almoxarifado/.test(tr) && /EPIs/.test(tr), `trilha no cabeçalho (${tr})`);
      await page.click('.val-trilha a'); await page.waitForTimeout(500); ok(await hash() === '#/setor-almox', 'a trilha volta ao Início do setor'); }

    /* ---------- 3. início ---------- */
    titulo('Início do setor');
    await ir('#/setor-almox', '.val-est');
    await foto('inicio');
    { const r = await page.evaluate(() => {
        const txt = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
        const hero = document.querySelector('.almp-hero'); const k = (h) => hero.querySelector(':scope>a.kpi[href="' + h + '"]');
        const est = [...document.querySelectorAll('.val-est .val-ec')].map((a) => ({ href: a.getAttribute('href'), v: txt(a.querySelector('.val-ec-v')), s: txt(a.querySelector('.val-ec-c small')), mini: [...a.querySelectorAll('.val-ec-m>span')].map((s) => txt(s.querySelector('small')) + '=' + txt(s.querySelector('b'))) }));
        const kp = ['#/almProdutos', '#/almCozinha', '#/almLimpeza'].map((h) => ({ href: h, v: txt(k(h).querySelector('.v')), s: txt(k(h).querySelector('.delta')), naPagina: !!k(h) }));
        const sem = [...document.querySelectorAll('.val-sem .val-sem-i')].map((a) => txt(a.querySelector('span')));
        const sit = [...document.querySelectorAll('.alm09-sit .alm-ui-clic')].map((c) => txt(c.querySelector('b')) + ' ' + txt(c.querySelector('span')));
        const ac = document.querySelector('.c2-home-set .acoes');
        return { est, kp, sem, sit, kpis: hero.querySelectorAll(':scope>a.kpi').length, portas: document.querySelectorAll('.alm-portas .als-op').length, atalhos: [...ac.querySelectorAll('a.btn')].map((a) => a.getAttribute('href')), hoje: [...ac.querySelectorAll('[data-val-hoje]')].map((b) => b.dataset.valHoje),
          tiles: document.querySelectorAll('.c2-acesso .c2-tile').length, lanc: !!document.querySelector('#svCorpo>.vc-lanc'), dados: window.JB_VIDRO_ALM.dadosInicio() }; });
      ok(r.est.length === 3 && r.est.every((c, i) => c.href === r.kp[i].href && c.v === r.kp[i].v && c.s === r.kp[i].s), `os três estoques mostram o valor e a contagem do próprio indicador (${r.est.map((c) => c.v).join(' · ')})`);
      ok(r.kp.every((x) => x.naPagina) && r.kpis >= 10, `nenhum indicador saiu da página (${r.kpis})`);
      ok(r.est[0].mini.includes('Saídas no mês=R$ 444,70') && r.est[1].mini.includes('Saídas no mês=R$ 22,68') && r.est[1].mini.includes('Compras no mês=R$ 120,00') && r.est[2].mini.includes('Saídas no mês=R$ 0,00'), `saídas do mês repartidas pelos três estoques (${r.est.map((c) => c.mini.join(', ')).join(' | ')})`);
      ok(r.est[0].mini.includes('Abaixo do mínimo=0') && r.est[2].mini.includes('Sem valor=1'), 'abaixo do mínimo e sem valor por estoque');
      ok(r.sem.length === 3 && /^Produção\s*R\$ 267,70$/.test(r.sem[0]) && /^Manutenção\s*R\$ 176,00$/.test(r.sem[1]) && /^Cozinha\s*R\$ 22,68$/.test(r.sem[2]), `saídas da semana por setor: só os últimos 7 dias, da maior para a menor (${r.sem.join(' | ')})`);
      ok(r.sit.length >= 4 && r.sit.some((x) => /Sem valor/.test(x)), `"Para conferir no estoque" continua com os números (${r.sit.length})`);
      ok(r.portas === 4, 'as quatro portas continuam');
      ok(['#/almProdutos', '#/almCozinha', '#/almLimpeza', '#/almLancSaida', '#/almEntrada/nova'].every((h) => r.atalhos.includes(h)), 'os atalhos de antes continuam na página');
      ok(r.hoje.includes('compras') && r.hoje.includes('saidas'), 'botões "Compras de hoje" e "Saídas de hoje" na saudação');
      ok(r.tiles >= 19 && r.lanc, `Módulos (${r.tiles}) e Lançamentos do setor continuam`);
      await page.click('[data-val-hoje="compras"]'); await page.waitForTimeout(500);
      const j1 = await page.evaluate(() => { const v = document.querySelector('.veu,.modal,#camada>*'); return v ? v.textContent.replace(/\s+/g, ' ').slice(0, 400) : ''; });
      ok(/Compras de hoje/i.test(j1) && /Fornecedor Exemplo/.test(j1), '"Compras de hoje" abre a janela de sempre, com a compra do dia');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); });
      await page.click('[data-val-hoje="saidas"]'); await page.waitForTimeout(500);
      const j2 = await page.evaluate(() => { const v = document.querySelector('.veu,.modal,#camada>*'); return v ? v.textContent.replace(/\s+/g, ' ').slice(0, 400) : ''; });
      ok(/Saídas de hoje/i.test(j2) && /Manutenção/.test(j2), '"Saídas de hoje" abre a janela de sempre, com a requisição do dia');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); });
      await page.click('.val-est .val-ec[href="#/almCozinha"]'); await page.waitForTimeout(500); ok(await hash() === '#/almCozinha', 'o cartão da Cozinha abre a Cozinha');
      await voltar(); ok(await hash() === '#/setor-almox', 'Voltar: Cozinha → Início');
      await page.waitForSelector('.val-sem .val-sem-i'); await page.click('.val-sem .val-sem-i'); await page.waitForTimeout(500); ok(await hash() === '#/almReqSemana', 'a barra da semana abre as Requisições da semana');
      await voltar();
      await page.waitForSelector('.alm09-sit [data-alm09="semvalor"]'); await page.click('.alm09-sit [data-alm09="semvalor"]'); await page.waitForTimeout(500); ok(await hash() === '#/almEstoque', '"Sem valor" abre o Saldo em tabela, como antes');
      await voltar(); }

    /* ---------- 4. produtos ---------- */
    titulo('Estoque / Produtos');
    await ir('#/almProdutos', '#prL .apr-card');
    await foto('produtos');
    { const r = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#prL>.apr-card')];
        return { n: cards.length, botoes: cards.map((c) => [...c.querySelectorAll('.apr-bt .btn')].map((b) => Object.keys(b.dataset).filter((k) => !/^val/.test(k)).join('+')).join(',')), vis: cards.every((c) => [...c.querySelectorAll('.apr-bt .btn')].every((b) => { const q = b.getBoundingClientRect(); return q.width >= 24 && q.height >= 24; })),
          cart: document.querySelector('#prL').classList.contains('val-cart'), cols: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size, chips: [...document.querySelectorAll('.val-grp button')].map((b) => b.textContent.trim()), ops: [...document.querySelector('#prG').options].map((o) => o.textContent.trim()),
          gt: [...document.querySelectorAll('.val-gt tbody tr')].map((t) => [...t.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')), total: document.querySelector('.val-gt tfoot') ? [...document.querySelector('.val-gt tfoot tr').cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ') : '',
          valor: ([...document.querySelectorAll('.apr-res>div')].map((d) => ({ l: d.querySelector('span').textContent, v: d.querySelector('b').textContent.replace(/\s+/g, ' ').trim() })).find((x) => /^Valor do estoque/.test(x.l)) || {}).v || '' }; });
      ok(r.n === 6, `os 6 produtos do almoxarifado (sem cozinha e limpeza): ${r.n}`);
      ok(r.botoes.every((b) => /sai/.test(b) && /ent/.test(b) && /edp/.test(b) && /exp/.test(b)) && r.botoes.filter((b) => /pv/.test(b)).length === 5 && r.vis, 'cada produto com os mesmos botões de antes (Pôr valor, Saída, Entrada, Editar, Excluir), todos à vista');
      ok(r.cart, 'os produtos abrem em cartões');
      ok(largura < 700 ? r.cols === 1 : r.cols >= 3, `${largura < 700 ? 'no celular, um embaixo do outro' : 'no computador, lado a lado'} (${r.cols} coluna(s))`);
      ok(r.chips.length === r.ops.length && r.chips.every((c, i) => c === r.ops[i]), `os grupos em botões são as opções do filtro de grupo (${r.chips.length})`);
      ok(r.gt.length === 3 && r.gt[0] === 'Peças e manutenção | 3 | 3 | 0 | 2 | ' + r.valor && r.total === 'Total | 6 | 6 | 0 | 5 | ' + r.valor && /^R\$ \d/.test(r.valor), `"Valor por categoria" fecha com o valor do estoque do resumo da tela (${r.total})`);
      /* grupo em botão */
      await page.evaluate(() => { [...document.querySelectorAll('.val-grp button')].find((b) => b.textContent.trim() === 'EPI').click(); }); await page.waitForTimeout(500);
      const g = await page.evaluate(() => ({ sel: document.querySelector('#prG').value, n: document.querySelectorAll('#prL>.apr-card').length, on: (document.querySelector('.val-grp button.on') || {}).textContent }));
      ok(g.sel === 'c:EPI' && g.n === 2 && g.on === 'EPI', `o botão EPI mexe no filtro de grupo da tela (${g.n} produtos)`);
      await page.evaluate(() => { document.querySelector('.val-grp button').click(); }); await page.waitForTimeout(500);
      ok(await page.evaluate(() => document.querySelectorAll('#prL>.apr-card').length) === 6, '"Todos os grupos" volta a mostrar tudo');
      await page.evaluate(() => { document.querySelector('.val-gt tr[data-val-cat="Ferramentas"]').click(); }); await page.waitForTimeout(600);
      const c = await page.evaluate(() => ({ sel: document.querySelector('#prG').value, n: document.querySelectorAll('#prL>.apr-card').length }));
      ok(c.sel === 'c:Ferramentas' && c.n === 1, 'tocar na categoria da tabela filtra a lista');
      await page.evaluate(() => { document.querySelector('.val-grp button').click(); }); await page.waitForTimeout(400);
      if (largura >= 700) {
        await page.click('.val-ver [data-val-ver="lista"]'); await page.waitForTimeout(300);
        ok(await page.evaluate(() => !document.querySelector('#prL').classList.contains('val-cart') && new Set([...document.querySelectorAll('#prL>.apr-card')].map((c) => Math.round(c.getBoundingClientRect().left))).size === 1), '"Lista" volta à lista de antes');
        await ir('#/almLimpeza', '#prL .apr-card'); ok(await page.evaluate(() => !document.querySelector('#prL').classList.contains('val-cart')), 'a escolha (Lista) vale nas outras telas de produto');
        await page.click('.val-ver [data-val-ver="cartoes"]'); await page.waitForTimeout(300); ok(await page.evaluate(() => document.querySelector('#prL').classList.contains('val-cart')), '"Cartões" volta aos cartões');
      }
      /* os botões do cartão são os de sempre */
      await ir('#/almProdutos', '#prL .apr-card');
      await page.evaluate(() => { document.querySelector('#prL .apr-card [data-ver]').click(); }); await page.waitForTimeout(600);
      const f = await page.evaluate(() => { const v = document.querySelector('.veu,.gaveta,#camada>*'); return v ? v.textContent.replace(/\s+/g, ' ').slice(0, 300) : ''; });
      ok(/Capacete Exemplo/.test(f), 'tocar no cartão abre a ficha do produto, como antes');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); });
      /* nos cartões, qualquer parte livre do cartão abre a ficha (não só o nome e a foto) */
      await page.evaluate(() => { document.querySelector('#prL .apr-card .apr-sd').click(); }); await page.waitForTimeout(600);
      const f2 = await page.evaluate(() => { const v = document.querySelector('.veu,.gaveta,#camada>*'); return v ? v.textContent.replace(/\s+/g, ' ').slice(0, 300) : ''; });
      ok(/Capacete Exemplo/.test(f2), 'tocar numa parte livre do cartão (o saldo) também abre a ficha');
      const n0 = await page.evaluate(() => document.querySelectorAll('body>.veu').length);
      await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); document.querySelector('#prL .apr-card .apr-bt').click(); }); await page.waitForTimeout(400);
      ok(n0 === 1 && await page.evaluate(() => document.querySelectorAll('body>.veu').length) === 1, 'e o espaço entre os botões do cartão também (um toque, uma janela)');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); }); }

    /* ---------- 5. limpeza, cozinha e fora do setor ---------- */
    titulo('Limpeza, Cozinha e telas de fora');
    for (const [t, n] of [['almLimpeza', 1], ['almCozinha', 1]]) { await ir('#/' + t, '#prL .apr-card');
      const r = await page.evaluate(() => ({ n: document.querySelectorAll('#prL>.apr-card').length, cart: document.querySelector('#prL').classList.contains('val-cart'), gt: !!document.querySelector('.val-gt') }));
      ok(r.n === n && r.cart && !r.gt, `${t}: produtos em cartões, sem a tabela do almoxarifado`); await foto(t); }
    for (const t of ['almoco', 'setores', 'painel']) { await ir('#/' + t); await page.waitForTimeout(300); const p = await pecas(page); ok(!p.corpo && p.novas === 0, `${t}: fora do Almoxarifado o bloco não entra`); }

    /* ---------- 7. nada gravado ---------- */
    const depois = await banco();
    ok(antes.n === depois.n && antes.docs === depois.docs, `abrir e mexer nas peças novas não gravou nada no banco (${antes.n} = ${depois.n})`);
    await P.ctx.close();
  }
  titulo('Erros de JavaScript');
  ok(erros.length === 0, erros.length ? erros.slice(0, 5).join('\n    ') : 'nenhum erro de JavaScript');
} finally { await browser.close(); http.close(); }
console.log(`\n${total - falhas}/${total} conferências passaram`);
process.exit(falhas ? 1 : 0);
