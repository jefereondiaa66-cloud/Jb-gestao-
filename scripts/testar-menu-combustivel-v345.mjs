#!/usr/bin/env node
// Teste de ponta a ponta da V345 (menu do Setor de Combustível sem módulo sobrando): Consumo, Compra e Chegada do barro saem do menu e o que
// elas mostravam aparece em Abastecimentos (botões "Para onde foi"), Compras (Fábrica ou Barro) e Estoque central; Programações só aparece se
// houver alguma; cada módulo que ficou abre, pesquisa e mostra o comprovante. Programa REAL (saida/claude.html), banco simulado.
// Dados só de teste (fictícios), em memória. Pedido do Jefferson (26/12/2026). Computador (1300) e celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-menu-combustivel-v345.mjs [--fotos=pasta]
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

const retratoAntigos = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { const it = d.dados && d.dados.items; if (it) Object.entries(it).forEach(([i, r]) => { o[k.split('/')[0] + '/' + i] = JSON.stringify(r); }); }); return o; });

const FORA = ['Consumo de combustível do barro', 'Compra de combustível do barro', 'Chegada de diesel do barro', 'Programações'];
const FICAM = ['Início', 'Novo abastecimento', 'Central de lançamentos', 'Despesa com combustível', 'Despesas de entrega', 'Abastecimento de lenha', 'Combustível para lenha', 'Movimentações', 'Abastecimentos', 'Compras', 'Notas fiscais', 'Estoque', 'Estoque central de diesel', 'Revisões e manutenção', 'Pneus'];

try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms = 700) => page.waitForTimeout(ms);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(1000); };
    const hash = () => page.evaluate(() => location.hash);
    const txt = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
    const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${nome}-${++nf}-${n}.png`) }); };
    const cabe = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const linhas = () => page.evaluate(() => [...document.querySelectorAll('#corpoLista tbody tr')].map((t) => t.dataset.bdoc || t.dataset.id));
    const comp = () => page.evaluate(() => { const c = document.querySelector('.cpv'); return c ? c.innerText.replace(/\s+/g, ' ') : ''; });
    const fecharComp = async () => { await page.evaluate(() => { try { if (window.JB_COMP1) JB_COMP1.fechar(); } catch (e) { /* nada aberto */ } }); await esp(700); };
    const menu = () => page.evaluate(() => [...document.querySelectorAll('.sv-abas a.dir-aba')].map((a) => a.textContent.trim()));
    const tudo = () => page.evaluate(() => [...document.querySelectorAll('.cl-menu .cl-grupo a')].map((a) => a.textContent.trim()));
    const antes = await retratoAntigos(page);

    /* 1. o menu */
    await ir('setor-combustivel'); let m = await menu(), t = await tudo();
    ok(!m.some((x) => FORA.includes(x)) && !t.some((x) => FORA.includes(x)), `menu › saíram: ${FORA.join(', ')}`);
    ok(FICAM.every((x) => m.includes(x)) && m.length === FICAM.length, `menu › ficaram ${m.length}: ${m.join(', ')}`);
    ok(!/programaç/i.test(await txt('#svCorpo')), 'início › sem o quadro de programações vazio');
    const mega = await page.evaluate(() => [...document.querySelectorAll('#c2mega .c2-op')].map((a) => a.textContent.trim()));
    ok(mega.length > 14 && !mega.some((x) => FORA.includes(x)), 'janela Módulos/Funções › a mesma lista');

    /* 2. cada módulo que ficou abre com conteúdo, sem erro e sem passar da tela */
    const hs = await page.evaluate(() => [...document.querySelectorAll('.sv-abas a.dir-aba')].map((a) => [a.textContent.trim(), a.getAttribute('href').slice(2)]));
    for (const [n, r] of hs) {
      const e0 = page.erros.length; await ir(r); const tam = await page.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText.length);
      ok(tam > 80 && page.erros.length === e0 && await cabe(), `abre › ${n}`);
      if (r === 'consumos/novo') { await page.evaluate(() => { if (typeof GAV !== 'undefined' && GAV) GAV.sujo = false; fecharRota(true); }); await esp(500); }
    }

    /* 3. Abastecimentos: os dois caminhos do barro na mesma lista, com os botões à vista */
    await ir('consumos'); let L = await linhas();
    ok(L.length === 4 && L.includes('dsl:sd1') && !L.includes('dsl:sd2'), `Abastecimentos › 3 novos + 1 do botão antigo; o anulado fica fora (${L.join(', ')})`);
    const bt = await page.evaluate(() => [...document.querySelectorAll('[data-ab345]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|'));
    ok(bt === 'Tudo*|Barro|Fábrica|Entrega|Dono|Terceiros|Fornecedor de lenha', `Abastecimentos › botões "Para onde foi" (${bt})`);
    ok(await page.evaluate(() => document.querySelector('.ch345').getBoundingClientRect().top < document.querySelector('.dslc-faixa').getBoundingClientRect().top), 'Abastecimentos › os botões vêm antes do estoque');
    ok(/2\.120 L/.test(await txt('.dslc-faixa')) && await page.evaluate(() => [...document.querySelectorAll('.dslc-faixa .resumo b')].filter((b) => b.offsetParent).length) >= 2, 'Abastecimentos › o saldo dos dois tanques aparece também no celular');
    await page.locator('[data-ab345]', { hasText: 'Barro' }).click(); await esp(700); L = await linhas();
    ok(L.sort().join() === ['b1', 'b2', 'dsl:sd1'].join(), `Abastecimentos › Barro: os dois caminhos (${L.join(', ')})`);
    ok(await page.evaluate(() => { const r = linhasFiltradas('consumos'); return r.reduce((a, x) => a + x.quantidade, 0) === JB_COMB342.resumo(hoje().slice(0, 7)).mes.l; }), 'Abastecimentos › a soma do Barro é a mesma do Setor do Barro (310 L)');
    ok(await cabe(), 'Abastecimentos › cabe na tela'); await foto('abastecimentos-barro');
    await page.evaluate(() => document.querySelector('#corpoLista tr[data-bdoc="dsl:sd1"] td').click()); await esp(1000);
    ok(/Caçamba Teste/.test(await comp()) && /1\.300,00/.test(await comp()), 'Abastecimentos › tocar no antigo abre o comprovante dele'); await foto('comprovante-antigo'); await fecharComp();
    ok((await hash()) === '#/consumos', `Abastecimentos › fechar o comprovante fica na lista (${await hash()})`);
    await page.evaluate(() => document.querySelector('#corpoLista tr[data-id="b1"] td').click()); await esp(1200); ok(/560,00/.test(await comp()), 'Abastecimentos › o novo também'); await fecharComp();
    if (await page.evaluate(() => matchMedia('(max-width:900px)').matches)) { await page.locator('#corpoLista tr[data-bdoc] .jlp-ri').first().click(); await esp(250); }   /* V368: no celular o “Mais” fica na ficha do cartão */
    const mn = await page.evaluate(async () => { document.querySelector('#corpoLista tr[data-bdoc] .jbl-m').click(); await new Promise((r) => setTimeout(r, 350)); const x = [...document.querySelectorAll('[role=menu]')].pop(); return x ? x.innerText.replace(/\s+/g, ' ') : ''; });
    ok(/Visualizar/.test(mn) && /Imprimir/.test(mn) && /Compartilhar/.test(mn) && /Anular/.test(mn), 'Abastecimentos › menu do antigo: visualizar, imprimir, compartilhar e anular'); await page.keyboard.press('Escape'); await esp(300);
    await page.fill('#fq', 'cacamba'); await esp(500); ok((await linhas()).length === 2, 'Abastecimentos › a pesquisa acha os dois caminhos'); await page.fill('#fq', 'zzqq'); await esp(500); ok((await linhas()).length === 0, 'Abastecimentos › pesquisa sem resultado fica vazia'); await page.fill('#fq', ''); await esp(400);
    await page.locator('[data-ab345]', { hasText: 'Fábrica' }).click(); await esp(600); ok((await linhas()).join() === 'f1a', 'Abastecimentos › Fábrica: só o da fábrica');
    await page.locator('[data-ab345]', { hasText: 'Tudo' }).click(); await esp(600); ok((await linhas()).length === 4, 'Abastecimentos › Tudo volta a mostrar todos');

    await page.evaluate(() => { JB_IR._.lista({ mod: 'consumos', ...JB_IR.mes(hoje().slice(0, 7)) }); renderTela(); }); await esp(600);
    ok((await linhas()).length === 3 && /botão antigo do barro/.test(await txt('#chipsLista')), 'Abastecimentos › aberta por um indicador, traz só o que ele somou e avisa'); await page.locator('[data-fx="_semExtra"]').click(); await esp(600); ok((await linhas()).length === 4, 'Abastecimentos › tirar o aviso mostra todos do mês');
    await page.evaluate(() => { const st = ui('consumos'); st.f = {}; });

    /* 4. Compras: Fábrica ou Barro, com as chegadas */
    await ir('compras'); ok((await linhas()).length === 2 && await page.locator('[data-cp345="fabrica"][aria-pressed=true]').count() === 1, 'Compras › começa na Fábrica, com a lista de sempre');
    await page.locator('[data-cp345="barro"]').click(); await esp(900);
    ok(/Posto Exemplo/.test(await txt('#cp345Tab')) && /12\.000,00/.test(await txt('#cp345Tot')) && await page.locator('#cp345Ch tbody tr').count() === 1, `Compras › Barro: a compra e a chegada (${await txt('#cp345Tot')})`);
    ok(await cabe(), 'Compras › Barro cabe na tela'); await foto('compras-barro');
    await page.evaluate(() => document.querySelector('#cp345Tab tbody td').click()); await esp(1000); ok(/12\.000,00/.test(await comp()), 'Compras › tocar abre o comprovante da compra'); await fecharComp();
    await page.evaluate(() => document.querySelector('#cp345Ch tbody td').click()); await esp(1000); ok(/1\.500 L/.test(await comp()), 'Compras › tocar abre o comprovante da chegada'); await fecharComp();
    await page.fill('#cp3Q', 'zzqq'); await esp(500); ok(/Nada encontrado/.test(await txt('#cp345Tab')), 'Compras › a pesquisa funciona'); await page.fill('#cp3Q', ''); await esp(500);
    ok(await page.evaluate(() => [...document.querySelectorAll('[data-cc345]')].map((b) => b.dataset.cc345).join()) === 'chegada' && await page.evaluate(() => document.querySelectorAll('[data-ce345]').length) === 1, 'Compras › falta chegar: Registrar chegada; a que chegou: Estornar');
    await page.evaluate(() => document.querySelector('[data-cc345="chegada"]').click()); await esp(600); ok(await page.inputValue('#ccL') === '500', 'Compras › Registrar chegada já vem com o que falta'); await page.locator('.veu [data-ok]').click(); await esp(1300);
    ok(await page.evaluate(() => saldoP('s10')) === 2620 && await page.locator('#cp345Ch tbody tr').count() === 2 && await page.locator('[data-cc345="chegada"]').count() === 0, 'Compras › a chegada entra no estoque e na lista');
    await page.locator('[data-cb345="nova"]').click(); await esp(1100); ok(/compraBarro/.test(await hash()) && await page.locator('#cbLista').count() === 0 && await page.locator('#cbForm').count() === 1 && (await txt('#svCorpo h1')) === 'Nova compra', 'Nova compra › Barro: só o formulário, sem a lista repetida'); await foto('nova-compra-barro');
    await page.evaluate(() => JBNAV.voltar()); await esp(900); ok((await hash()) === '#/compras', 'Nova compra › Voltar cai em Compras');

    /* 4b. relatórios de contas em aberto: a conta vencida do mês passado aparece ao abrir pelo menu (V346) */
    const rel = async (id) => { await page.evaluate((id) => JB_REL_ABRIR('combustivel', id), id); await esp(900); return page.evaluate(() => ({ n: document.querySelectorAll('#svCorpo tbody tr').length, t: document.querySelector('#svCorpo').innerText.replace(/\s+/g, ' '), r: UIRV.rapido })); };
    let rr = await rel('rc_vencidas'); ok(rr.r === 'tudo' && rr.n >= 2 && /Posto Exemplo/i.test(rr.t), `Relatório › Contas a pagar vencidas traz as de meses anteriores (${rr.n} linhas)`);
    rr = await rel('rc_pagar'); ok(rr.r === 'tudo' && rr.n >= 2, 'Relatório › Contas a pagar abre em todo o período');
    rr = await rel('rc_consumo'); ok(rr.r === 'mes', 'Relatório › Abastecimentos continua abrindo no mês');

    /* 5. endereços antigos e Setor do Barro */
    await ir('setor-combustivel'); await ir('abastBarro'); await esp(400); ok((await hash()) === '#/consumos' && (await linhas()).length === 3, `endereço antigo do consumo › Abastecimentos já em Barro (${await hash()})`);
    await page.evaluate(() => JBNAV.voltar()); await esp(900); ok((await hash()) === '#/setor-combustivel', 'Voltar não fica preso no endereço antigo');
    await ir('rebBarro'); await esp(400); ok((await hash()) === '#/compras' && /Chegadas/.test(await txt('#svCorpo')), 'endereço antigo da chegada › Compras › Barro');
    await page.evaluate(() => marcarSetor('barro')); for (const [r, h] of [['barroAbast', 'Consumo de combustível do barro'], ['barroCompra', 'Compra de diesel do barro'], ['barroReb', 'Chegada de diesel do barro']]) { await ir(r); ok((await txt('#svCorpo h1')) === h, `Setor do Barro › ${h} continua inteira lá`); }

    /* 6. Programações volta sozinha se houver alguma */
    await page.evaluate(() => { marcarSetor('combustivel'); Object.defineProperty(DATA, 'clProg', { configurable: true, value: [{ id: 'pg1', tipo: 'prog', setor: 'combustivel', descricao: 'Teste', data: hoje(), quantidade: 10, situacao: 'Programado' }] }); }); await ir('setor-combustivel'); await page.evaluate(() => renderTela()); await esp(900);
    ok((await menu()).includes('Programações'), 'Programações › com uma programada, o módulo reaparece');

    /* 7. quem não lança no Combustível continua com as telas antigas */
    await page.evaluate(() => { PERM.consumos.e = []; Object.defineProperty(PERM.rebBarro, 'e', { configurable: true, get: () => ['admin'] }); renderTela(); }); await esp(900); m = await menu();
    ok(FORA.slice(0, 3).every((x) => m.includes(x)), 'sem acesso ao lançamento do Combustível › as três telas do barro continuam no menu'); await ir('abastBarro'); ok(await page.locator('#abForm').count() === 1, 'sem acesso ao lançamento do Combustível › o formulário antigo continua');

    /* 8. nada antigo mudou */
    const depois = await retratoAntigos(page); const mudou = Object.keys(antes).filter((x) => antes[x] !== depois[x]);
    ok(mudou.length === 0, `nenhum lançamento que já existia foi alterado (${mudou.join(', ') || 'nenhum'})`);
    ok(page.erros.length === 0, `sem erro na tela (${page.erros.join(' | ') || 'nenhum'})`);
    await page.context().close();
  }
} catch (e) { falhas++; console.log('  ✘ parou: ' + (e && e.stack)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo: menu do Combustível só com o que se usa, nada perdido.');
process.exit(falhas ? 1 : 0);
