#!/usr/bin/env node
// Teste de ponta a ponta da V350 (perda de combustível num toque): botão discreto no início do Setor de Combustível, janela curta (combustível,
// quanto, como perdeu), baixa no estoque, valor perdido gravado, comprovante, relatório diário e Excluir. V351: na Controladoria é despesa do mês
// (Despesas administrativas › Perda de combustível), baixa o lucro, não mexe no custo do milheiro e aparece na tela Perdas.
// Programa REAL (saida/claude.html), banco simulado. Dados só de teste (fictícios), em memória. Pedido do Jefferson (28/12/2026). Computador (1300) e celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-perda-combustivel-v350.mjs [--fotos=pasta]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = (process.argv.find((a) => a.startsWith('--fotos=')) || '').slice(8); if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0');
const agora = new Date(), H = `${agora.getFullYear()}-${p2(agora.getMonth() + 1)}-${p2(agora.getDate())}`, M = H.slice(0, 7);
const ant = new Date(agora.getFullYear(), agora.getMonth(), 0), MA = `${ant.getFullYear()}-${p2(ant.getMonth() + 1)}`;

/* ---------- dados de teste (tudo inventado) ---------- */
const cons = {}, comp = {}, barro = {};
const EXT = 'Veículo da extração do barro';
const ab = (id, data, prod, q, unit, x = {}) => { cons[id] = { id, setor: 'combustivel', produtoId: prod, data, hora: '00:05', quantidade: q, unidade: 'L', custoTotal: +(q * unit).toFixed(2), custoUnit: unit, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', criadoEm: data + 'T03:05:00.000Z', criadoPor: 'u_DONO', ...x }; };
const cp = (id, n, data, prod, nome, qtd, preco) => { comp[id] = { id, tipoOp: 'compra', setor: 'combustivel', numero: n, data, vencimento: data, status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome: 'Posto Exemplo' }, itens: [{ produtoId: prod, nome, unidade: 'L', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'PIX', condicao: 'A prazo', criadoEm: data + 'T03:00:00.000Z', criadoPor: 'u_DONO' }; };
cp('c1', 1, MA + '-02', 's10', 'Diesel S10', 1000, 7); cp('c2', 2, MA + '-02', 's500', 'Diesel S500', 1000, 7);
ab('f1a', M + '-01', 's10', 100, 7.3, { localId: 'm1' });                                         // fábrica
ab('b1', M + '-01', 's10', 80, 7, { abastecidoEm: EXT, localId: 'cb1', operador: 'Condutor Um' });  // barro pelo botão vermelho (caçamba)
ab('b2', M + '-01', 's500', 30, 7.3, { abastecidoEm: EXT, avulsoBarro: true });                    // barro avulso, S500
const d = (id, x) => { barro[id] = { jbt: 'dsl', id, hora: '00:02', combustivel: 'Diesel S10', criadoEm: M + '-01T03:02:00.000Z', criadoPor: 'u_DONO', responsavel: 'Dono', data: M + '-01', ...x }; };
d('cpb1', { tipo: 'compra', numero: 1, fornecedorId: 'f1', fornecedor: 'Posto Exemplo', litros: 2000, precoL: 6, total: 12000, status: 'Comprado', vencimento: M + '-01', forma: 'PIX' });
d('en1', { tipo: 'entrada', litros: 1500, compraId: 'cpb1' });                                    // faltam 500 L da compra nº 1
d('sd1', { tipo: 'saida', origem: 'abastecimento', litros: 200, localId: 'cb1', operador: 'Condutor Um', precoL: 6.5, custo: 1300 });   // caminho antigo
d('sd2', { tipo: 'saida', origem: 'abastecimento', litros: 50, localId: 'rt1', precoL: 6.5, custo: 325, anulada: true, motivoAnulada: 'teste' });
const P = (id, nome) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }];
const L = (id, nome, tipo, st, x = {}) => ['locais', id, { id, setor: 'combustivel', nome, tipo, situacao: 'Ativo', setorTrabalho: st, ...x }];
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: { cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true } } }],
  P('s10', 'Diesel S10'), P('s500', 'Diesel S500'),
  ['produtos', 'ol1', { id: 'ol1', setor: 'combustivel', nome: 'Óleo Teste 68', unidade: 'L', tipoItem: 'Óleo lubrificante', controlaEstoque: 'Sim', situacao: 'Ativo', precoCompra: 20 }],
  ['estoqueMov', M + '-s0', { chave: M + '-s0', items: { eo: { id: 'eo', setor: 'combustivel', tipo: 'Entrada', produtoId: 'ol1', data: M + '-01', hora: '00:01', quantidade: 50, delta: 50, unidade: 'L', criadoEm: M + '-01T03:01:00.000Z', criadoPor: 'u_DONO' } } }],
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', cnpj: '11222333000181', situacao: 'Ativo' }],
  L('m1', 'Pá Carregadeira Teste', 'Pá carregadeira', 'Produção'), L('v1', 'Caminhão Teste', 'Caminhão', 'Entrega'), L('dn1', 'Carro do Dono', 'Carro', 'Administrativo', { veiculoDono: 'Sim' }),
  L('cb1', 'Caçamba Teste', 'Caminhão', 'Barro'), L('rt1', 'Retroescavadeira Teste', 'Retroescavadeira', 'Barro'),
  ['compras', MA + '-s0', { chave: MA + '-s0', items: comp }], ['consumos', M + '-s0', { chave: M + '-s0', items: cons }], ['barro', M + '-s0', { chave: M + '-s0', items: barro }],
];

const http = createServer((req, res) => {
  const p = join(RAIZ, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

async function abrir(cel) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.consumos.length > 2, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => marcarSetor('combustivel'));
  return page;
}


const antigos = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { const it = d.dados && d.dados.items; if (it && !k.startsWith('log/')) Object.entries(it).forEach(([i, r]) => { if (r && r.tipo !== 'Perda') o[k.split('/')[0] + '/' + i] = JSON.stringify(r); }); }); return JSON.stringify(o); });
try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms = 500) => page.waitForTimeout(ms);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(1100); };
    const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${nome}-${++nf}-${n}.png`) }); };
    const saldo = (id) => page.evaluate((id) => saldoP(id), id);
    const perdas = () => page.evaluate(() => JB_PERDA350.perdas());
    const janela = () => page.evaluate(() => !!document.querySelector('.pd350'));
    const lancar = async () => { await page.click('.vv-modal [data-ok]'); await esp(1100); };
    const dre = () => page.evaluate((m) => { const C = window.CONTROLADORIA.setoresMes(m); if (!C.det || !Object.keys(C.det).length) throw new Error('sem DRE'); const R = window.CONTROLADORIA.calcMes(m), PD = 'Perda de combustível'; const d = { ...C.det, adm: (C.det.adm || []).filter((x) => x.g !== PD) }; if (!d.adm.length) delete d.adm;
      return { resto: JSON.stringify(d), perda: (C.det.adm || []).filter((x) => x.g === PD), fora: JSON.stringify(C.fora || []), adm: +R.v.adm || 0, DF: R.DF, custoProd: R.custoProd, CV: R.CVprod }; }, M);
    const a0 = await antigos(page), d0 = await dre(), s0 = await saldo('s500'), s10 = await saldo('s10');

    await ir('setor-combustivel');
    const bt = await page.evaluate(() => { const b = document.querySelectorAll('.pd350-b'); const e = b[0]; if (!e) return null; const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { n: b.length, t: e.innerText.trim(), fundo: c.backgroundColor, h: r.height, dentro: r.left >= 0 && r.right <= innerWidth }; });
    ok(bt && bt.n === 1 && bt.t === 'Lançar perda' && bt.fundo === 'rgba(0, 0, 0, 0)' && bt.dentro, `um botão só, discreto (sem fundo): ${bt && bt.t}`);
    ok(bt.h >= (cel ? 44 : 32), `dá para tocar (${bt.h}px)`); await foto('inicio');
    await page.click('.pd350-b'); await esp();
    ok(await janela() && !(await page.evaluate(() => location.hash)).includes('estoqueMov'), 'abre a janela curta, sem sair da tela'); await foto('janela');
    await lancar(); ok(await janela() && (await perdas()).length === 0, 'sem preencher não grava');
    await page.click('[data-pdp="s500"]'); await page.fill('#pdQ', String(s0 + 1)); await page.click('[data-pdc="Vazou"]');
    ok(/só tem/.test(await page.innerText('#pdR')), 'avisa quando passa do que tem no estoque');
    await lancar(); ok(await janela() && (await perdas()).length === 0 && (await saldo('s500')) === s0, 'mais do que tem no estoque não grava');
    await page.fill('#pdQ', '40'); await page.click('[data-pdc="Outro"]'); await lancar();
    ok(await janela() && (await perdas()).length === 0, 'em "Outro" pede para contar como foi');
    await page.click('[data-pdc="Vazou"]'); await page.fill('#pdT', 'mangueira furou');
    ok(/40 L/.test(await page.innerText('#pdR')) && /R\$\s?292,00/.test(await page.innerText('#pdR')), 'mostra na hora quanto sai e o valor perdido'); await foto('preenchida');
    await page.evaluate(() => { const b = document.querySelector('.vv-modal [data-ok]'); b.click(); b.click(); }); await esp(1200);
    let P = await perdas();
    ok(P.length === 1 && P[0].tipo === 'Perda' && P[0].delta === -40 && P[0].setor === 'combustivel' && P[0].motivo === 'Vazou: mangueira furou', 'dois toques no botão gravam uma perda só');
    ok(P[0].custoUnit === 7.3 && P[0].custoTotal === 292 && P[0].anterior === s0 && P[0].atual === s0 - 40, 'valor perdido e saldo de antes e depois gravados');
    ok(!(await janela()) && (await saldo('s500')) === s0 - 40 && (await saldo('s10')) === s10, 'sai do estoque daquele combustível, e só dele');
    ok(/R\$\s?292,00 em/.test(await page.innerText('.pd350-b')), 'o botão mostra o total do mês'); await foto('depois');

    const d1 = await dre();
    const c2 = (x) => Math.round(x * 100) / 100;
    ok(d1.perda.length === 1 && d1.perda[0].v === 292 && c2(d1.adm - d0.adm) === 292 && c2(d1.DF - d0.DF) === 292, 'DRE: a perda entra uma vez, em Despesas administrativas');
    ok(d1.custoProd === d0.custoProd && d1.CV === d0.CV && d1.resto === d0.resto && d1.fora === d0.fora, 'o custo de produção (e o do milheiro) não muda, nem nenhuma outra conta');
    await ir('ctlPerdas');
    { const t = await page.innerText('#conteudo'); ok(/Perda de combustível em/i.test(t) && /mangueira furou/.test(t) && /292,00/.test(t) && /Entrou na DRE, em Despesas administrativas/.test(t), 'Controladoria › Perdas mostra o dia, o motivo, o valor e que entrou na DRE'); }
    ok(await page.evaluate(() => { const t = document.querySelector('.ctl-pdt'), w = t.closest('.ctl-tw'); return document.documentElement.scrollWidth <= innerWidth + 1 && w.scrollWidth <= w.clientWidth + 1 && [...t.querySelectorAll('td')].every((d) => d.getBoundingClientRect().right <= innerWidth); }), 'a tabela da perda aparece inteira, com o valor, sem rolar para o lado');
    await esp(6000); await page.evaluate(() => document.querySelector('#cgPdc').scrollIntoView({ block: 'center' })); await esp(300); await foto('controladoria-perdas');
    await ir('ctlDRE'); await page.evaluate(() => { const l = [...document.querySelectorAll('td')].find((x) => /Despesas administrativas/.test(x.innerText)); if (l) l.scrollIntoView({ block: 'center' }); }); await esp(300); await foto('dre');
    ok(await page.evaluate((m) => { const C = window.CONTROLADORIA, R = C.calcMes(m); const L = C.linhasDREDet(R, null)[0]; const a = L.find((x) => x[0] === 'Despesas administrativas'); return a && Math.abs(a[1]) >= 292; }, M), 'a DRE detalhada traz o valor');
    await ir('movCombustivel'); ok(/Perda/.test(await page.innerText('#conteudo')) && /R\$\s?292,00/.test(await page.innerText('#conteudo')), 'Movimentações mostra a perda com o valor'); await foto('movimentacoes');
    await ir('combDiario'); { const t = await page.innerText('#conteudo'); ok(/Perdeu/.test(t) && /mangueira furou/.test(t) && /Perdas no mês/.test(t), 'Relatório diário: "Perdeu", com o motivo, e o total do mês'); } await foto('diario');
    await ir('estoqueMov/' + P[0].id); { const t = await page.innerText('body'); ok(/Comprovante/i.test(t) && /VALOR PERDIDO/i.test(t) && /R\$\s?292,00/.test(t), 'tocar na perda abre o comprovante com o valor perdido'); } await foto('comprovante');

    /* os outros caminhos levam à mesma janela */
    await ir('setor-combustivel'); await page.evaluate(() => JB_PERDA350.verTodas()); await esp(1100);
    ok((await page.evaluate(() => location.hash)) === '#/estoque' && (await page.evaluate(() => document.querySelectorAll('.ce-mvw').length)) === 1, 'Ver todas mostra só as perdas');
    await page.click('#ceMais'); await esp(300); await page.evaluate(() => [...document.querySelectorAll('button,a,[role=menuitem]')].filter((e) => /^Perda/.test(e.innerText.trim()) && e.offsetParent && !e.closest('.ce-mvw')).pop().click()); await esp();
    ok(await janela(), 'Estoque › Mais lançamentos › Perda abre a janela curta');
    await page.click('[data-pdo]'); await page.selectOption('#pdOut', 'ol1'); await page.fill('#pdQ', '2'); await page.click('[data-pdc="Derramou"]'); await lancar();
    P = await perdas(); ok(P.length === 2 && P.some((x) => x.produtoId === 'ol1' && x.quantidade === 2 && x.motivo === 'Derramou' && x.custoTotal === 40) && (await saldo('ol1')) === 48, 'serve também para óleo, graxa e Arla');
    await ir('clLanc'); ok(/Perda de combustível/.test(await page.innerText('#conteudo')), 'está na Central de lançamentos');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'cabe na tela');

    /* lançou errado: excluir devolve ao estoque */
    await page.evaluate((id) => { JB_EXCLUIR_V200.excluir('estoqueMov', id); }, P.find((x) => x.produtoId === 's500').id); await esp();
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Sim, excluir/.test(b.innerText)).pop().click()); await esp(1200);
    ok((await saldo('s500')) === s0, 'Excluir devolve os litros ao estoque');
    { const d2 = await dre(); ok(d2.perda.length === 1 && d2.perda[0].v === 40, 'perda excluída sai também da DRE (fica só a do óleo)'); }

    /* quem só consulta não vê o botão */
    await page.evaluate(() => { window.__e = PERM.estoqueMov.e; PERM.estoqueMov.e = []; }); await ir('clConf'); await ir('setor-combustivel');
    ok(await page.evaluate(() => /Novo abastecimento/.test(document.querySelector('#conteudo').innerText) && !document.querySelector('.pd350-b')), 'sem permissão no estoque o botão não aparece');
    await page.evaluate(() => { PERM.estoqueMov.e = window.__e; });
    ok((await antigos(page)) === a0, 'nenhum lançamento que já existia foi alterado');
    ok(!page.erros.length, 'sem erro na tela (' + (page.erros.join(' | ') || 'nenhum') + ')');
    await page.context().close();
  }
} catch (e) { falhas++; console.error('✘ o teste parou:', e); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo: perda de combustível lançada num toque.');
process.exit(falhas ? 1 : 0);
