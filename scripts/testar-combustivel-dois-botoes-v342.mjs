#!/usr/bin/env node
// Teste de ponta a ponta da V342 (Combustível: dois botões para o Barro e a Fábrica): "Nova compra" e "Novo abastecimento" valem para os
// dois setores; a tela pergunta para onde foi (abastecimento), para quem é e se o diesel já chegou (compra); a soma do Barro junta os dois
// caminhos (o antigo e o novo) e nenhum lançamento antigo muda. Programa REAL (saida/claude.html), visual "Vidro claro", banco simulado.
// Dados só de teste (fictícios), em memória. Pedido do Jefferson (26/12/2026). Computador (1300) e celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-combustivel-dois-botoes-v342.mjs [--fotos=pasta]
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
const rs = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms = 700) => page.waitForTimeout(ms);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(1000); };
    const hash = () => page.evaluate(() => location.hash);
    const txt = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
    const kpi = (r) => page.evaluate((r) => { const k = [...document.querySelectorAll('#svCorpo .kpi')].find((x) => x.querySelector('.l') && x.querySelector('.l').textContent.includes(r)); return k ? k.innerText.replace(/\s+/g, ' ') : ''; }, r);
    const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${nome}-${++nf}-${n}.png`) }); };
    const cabe = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const botoes = () => page.evaluate(() => [...document.querySelectorAll('#svCorpo .acoes .btn')].filter((b) => b.offsetParent && !b.closest('.bloco')).map((b) => b.textContent.trim()));
    const sim = async () => { const b = page.locator('.veu .modal button', { hasText: /^(Comprar|Confirmar compra|Registrar|Salvar assim mesmo|Confirmar)$/ }).last(); if (await b.count()) { await b.click(); await esp(1100); } };
    const semComp = () => page.evaluate(() => { try { if (window.JB_COMP1) JB_COMP1.fechar(false); } catch (e) { /* sem comprovante aberto */ } });
    const saldo = (p) => page.evaluate((p) => saldoP(p), p);
    const antes = await retratoAntigos(page);

    /* 1. início do setor: só dois botões, e a soma do barro junta os dois caminhos */
    await ir('setor-combustivel'); let b = await botoes();
    ok(b.filter((x) => x === 'Nova compra').length === 1 && b.filter((x) => x === 'Novo abastecimento').length === 1, `início › um "Nova compra" e um "Novo abastecimento" (${b.join(' | ')})`);
    ok(!b.some((x) => /do barro/.test(x)), 'início › os três botões do barro saíram');
    ok(b.some((x) => /Despesa com combustível/.test(x)) && b.some((x) => /abastecimento de lenha/.test(x)), 'início › despesa com combustível e abastecimento de lenha continuam');
    let k = await kpi('Consumo do barro'); ok(k.includes('no mês 310 L') && k.includes(rs(2079)), `início › consumo do barro soma os dois caminhos, sem o anulado: 200 + 80 + 30 = 310 L (${k})`);
    k = await kpi('estoque central'); ok(k.includes('Barro 280 L') && k.includes('Fábrica 100 L') && k.includes('2.120 L'), `início › S10: Barro 280 L e Fábrica 100 L, saldo igual ao de antes (${k})`);
    k = await kpi('Abastecido em'); ok(k.includes('210 L') && k.includes('mais 200 L'), `início › "Abastecido no mês" diz o que foi lançado pelo botão antigo (${k})`);
    let q = await txt('.ch342'); ok(/A chegar/.test(q) && q.includes('500 L de Diesel S10') && q.includes('Barro · compra nº 1'), `início › "A chegar" mostra o que falta da compra do barro (${q})`);
    ok(await cabe(), 'início › nada passa da largura da tela'); await foto('inicio');

    /* 2. novo abastecimento para o Barro */
    await page.locator('#svCorpo a.btn', { hasText: 'Novo abastecimento' }).first().click(); await esp(1000);
    const ch = await page.evaluate(() => [...document.querySelectorAll('#camada [data-escv]')].map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : '')));
    ok(ch.join('|') === 'Barro|Fábrica*|Entrega e empresa|Dono|Terceiro|Fornecedor de lenha', `abastecimento › "Para onde foi?" com todas as opções (${ch.join(' | ')})`);
    const maq = () => page.evaluate(() => [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.textContent).join('|'));
    ok(/Pá Carregadeira/.test(await maq()) && !/Caçamba/.test(await maq()), 'abastecimento › Fábrica: só as máquinas da fábrica');
    await page.locator('#camada [data-escv]', { hasText: 'Barro' }).click(); await esp(350);
    ok(/Caçamba Teste/.test(await maq()) && /Retroescavadeira/.test(await maq()) && /Avulso/.test(await maq()) && !/Pá Carregadeira/.test(await maq()), 'abastecimento › Barro: caçambas, retroescavadeira e avulso');
    ok(/Extração do barro/.test(await txt('#camada [data-esc342aj]')) && await page.locator('#camada [data-escv][aria-pressed=true]').count() === 1, 'abastecimento › o botão fica marcado e a ajuda acompanha'); await foto('para-onde-foi');
    await page.selectOption('#camada [data-k="produtoId"]', 's10'); await page.selectOption('#camada [data-k="localId"]', 'rt1'); await page.fill('#camada [data-k="quantidade"]', '100'); await esp(300);
    const custo = await page.evaluate(() => custoPartes('s10').custo), previa = await txt('#camada [data-campo="_custoAb"]');
    ok(previa.includes(rs(Math.round(custo * 10000) / 100)), `abastecimento › custo sozinho pelo custo médio do estoque central (${previa})`);
    ok(await cabe(), 'abastecimento › cabe na tela'); await foto('barro-preenchido');
    await page.locator('#camada [data-acao="salvar"]').click(); await esp(1500); await semComp(); await esp(400);
    const novo = await page.evaluate(() => DATA.consumos.find((c) => c.localId === 'rt1'));
    ok(novo && novo.quantidade === 100 && novo.abastecidoEm === 'Veículo da extração do barro' && novo.custoExtracao === true && novo.custoTotal === Math.round(custo * 10000) / 100, 'abastecimento › gravado uma vez, como barro, com o custo médio');
    ok(await saldo('s10') === 2020, `abastecimento › baixa do estoque central (${await saldo('s10')} L)`);
    ok(await page.evaluate((M) => { const S = CONTROLADORIA.setoresMes(M); const n = (S.fora || []).filter((x) => /extração do barro/.test(x.porque)); const d = ((S.det || {}).combustivel || []).filter((x) => /Retroescavadeira/.test(x.t)); return n.length === 1 && n[0].v > 0 && d.length === 0; }, M), 'DRE › o lançamento novo do barro fica no custo da extração, fora da DRE');
    ok(await page.evaluate((M) => ((CONTROLADORIA.setoresMes(M).det || {}).combustivel || []).some((x) => /Caçamba Teste/.test(x.t) && x.v === 560), M), 'DRE › o lançamento antigo da caçamba continua onde estava');
    await ir('setor-combustivel'); k = await kpi('Consumo do barro'); ok(k.includes('100 L') && k.includes('no mês 410 L'), `início › o consumo do barro já soma o novo (${k})`);

    await page.locator('#svCorpo .kpi', { hasText: 'Consumo do barro' }).first().click(); await esp(600); await page.locator('button[data-bt="a"]').click(); await esp(1100);
    ok(await page.evaluate(() => { const s = document.querySelector('#camada [data-k="abastecidoEm"]'); return !!s && s.value === window.VEIC_BARRO; }), 'início › a janela "Consumo do barro" abre o abastecimento já em Barro');
    await page.evaluate(() => { GAV.sujo = false; fecharRota(true); }); await esp(700);

    /* 3. o mesmo lançamento aberto pelo Setor do Barro */
    await page.evaluate(() => { marcarSetor('barro'); JBNAV.ir('#/barroExtracao'); }); await esp(1300); b = await botoes();
    ok(b.includes('Novo abastecimento') && b.includes('Nova compra') && !b.some((x) => /combustível do barro|Receber diesel/.test(x)), `Extração do barro › os mesmos dois botões (${b.join(' | ')})`);
    q = await txt('.cbv'); ok(q.includes('410 L') && /Retroescavadeira Teste/.test(q) && /Caçamba Teste/.test(q) && await page.locator('.cbv').count() === 1 && !/Abastecimentos do tanque do barro/.test(await txt('#svCorpo')), `Extração do barro › um quadro só, com os dois caminhos (${q.slice(0, 120)})`);
    ok(await cabe(), 'Extração do barro › cabe na tela'); await foto('extracao');
    await page.locator('#svCorpo .sec-cab a.btn', { hasText: 'Novo abastecimento' }).click(); await esp(1200);
    ok(await page.evaluate(() => { const s = document.querySelector('#camada [data-k="abastecidoEm"]'); return !!s && s.value === window.VEIC_BARRO; }), 'Setor do Barro › abre a mesma tela, já marcada em Barro');
    await page.locator('#camada .x[data-fechar]').first().click(); await esp(900); { const n = page.locator('.veu .modal button', { hasText: /sem salvar|Descartar/i }); if (await n.count()) { await n.first().click(); await esp(700); } }
    ok(/barroExtracao/.test(await hash()), `Setor do Barro › fechar volta para o Barro (${await hash()})`);

    /* 4. consumo do barro: lista única (V345: a tela fica no Setor do Barro; o endereço antigo do Combustível leva a Abastecimentos) */
    await ir('barroAbast');
    ok(await page.locator('#abForm').count() === 0 && (await botoes())[0] === 'Novo abastecimento', 'Consumo do barro › sem formulário repetido, com o botão Novo abastecimento');
    q = await txt('#abTot'); ok(q.includes('4 abastecimentos') && q.includes('410 L') && q.includes('1 anulado'), `Consumo do barro › total dos dois caminhos (${q})`);
    ok(await page.locator('#abTab [data-abx]').count() === 1 && await page.locator('#abTab [data-abg^="#/consumos/"]').count() === 3, 'Consumo do barro › os antigos continuam com Anular e os novos com Abrir'); ok(await cabe(), 'Consumo do barro › cabe na tela'); await foto('consumo'); await page.evaluate(() => marcarSetor('combustivel'));
    await ir('dieselCentral'); q = await txt('#dslTab'); ok(/Abastecimento do Barro/.test(q) && /Abastecimento da Fábrica/.test(q), 'Estoque central › cada abastecimento diz para onde foi');
    ok(await page.evaluate(() => { const o = JB_DIESEL.origem(); return Math.abs(o.fab + o.barro - o.total) < 0.001 && o.total === saldoP('s10'); }), 'Estoque central › a conciliação fecha com o saldo');

    /* 5. chegada em partes da compra do barro */
    await ir('setor-combustivel'); await page.locator('.ch342 [data-k="barro"]').click(); await esp(500);
    ok(await page.inputValue('#ccL') === '500', 'chegada › vem com o que falta chegar'); await page.fill('#ccL', '200'); await foto('chegada-barro'); await page.locator('.veu [data-ok]').click(); await esp(1200); await sim();
    ok(await saldo('s10') === 2220 && /300 L de Diesel S10/.test(await txt('.ch342')), `chegada › entrou só o que veio; o resto continua a chegar (${await txt('.ch342')})`);

    /* 6. nova compra: Fábrica que ainda não chegou */
    await page.locator('#svCorpo a.btn', { hasText: 'Nova compra' }).first().click(); await esp(1000);
    ok(await page.evaluate(() => [...document.querySelectorAll('#vd342 [aria-pressed=true]')].map((x) => x.textContent).join('|')) === 'Fábrica|Já chegou', 'compra › começa em Fábrica e Já chegou, como sempre foi'); await foto('compra');
    await page.selectOption('#vdCli', 'f1'); await page.selectOption('[data-vi="produtoId"]', 's500'); await esp(300); await page.fill('[data-vi="qtd"]', '400'); await page.fill('[data-vi="preco"]', '8,00'); await page.fill('#vdVenc', H);
    await page.locator('#vd342 button', { hasText: 'Ainda não' }).click(); await esp(300);
    ok(/A chegar/.test(await txt('.vd-passos')) && !/Dá entrada/.test(await txt('.vd-passos')), 'compra › o resumo diz que o estoque só sobe na chegada');
    const med0 = await page.evaluate(() => custoMedioNota('s500')), s5 = await saldo('s500');
    await page.locator('#vdOk').click(); await esp(600); await sim(); await esp(900); await semComp(); await esp(400);
    let c = await page.evaluate(() => DATA.compras.find((x) => x.aChegar));
    ok(c && c.total === 3200 && c.itens[0].baixaEstoque === false && await saldo('s500') === s5 && await page.evaluate(() => custoMedioNota('s500')) === med0, 'compra › registrada sem mexer no estoque nem no custo médio');
    ok(await page.evaluate((id) => finVenda(DATA.compras.find((x) => x.id === id)).saldo === 3200, c.id), 'compra › a conta a pagar já existe');
    ok(!(await page.evaluate((id) => CL_MOVS('combustivel').some((m) => String(m.uid).startsWith('c:' + id)), c.id)), 'compra › não aparece como entrada nas movimentações');
    ok(await page.locator('[data-cb342="chegou"]').count() >= 1 && /A chegar/.test(await txt('#svCorpo .sec-cab')), 'compra › a tela da compra tem "Registrar chegada"'); await foto('compra-a-chegar');
    await ir('setor-combustivel'); ok(/400 L de Diesel S500/.test(await txt('.ch342')), 'início › a compra da Fábrica também entra em "A chegar"'); await foto('a-chegar');
    await page.locator('.ch342 [data-k="fab"]').click(); await esp(500); await page.locator('.veu [data-ok]').click(); await esp(1300); await sim();
    c = await page.evaluate((id) => DATA.compras.find((x) => x.id === id), c.id);
    ok(!c.aChegar && c.chegadaData === H && c.itens[0].baixaEstoque === true && c.itens[0].anterior === s5 && c.itens[0].atual === s5 + 400 && await saldo('s500') === s5 + 400, `chegada › agora sim entra no estoque (${await saldo('s500')} L)`);
    ok(await page.evaluate(() => custoMedioNota('s500')) > med0 && !/Diesel S500/.test(await txt('.ch342')), 'chegada › o custo médio é refeito e a compra sai de "A chegar"');

    /* 7. nova compra: troca para o Barro sem perder o que foi digitado, e já chegou */
    await ir('compra/nova'); await page.selectOption('#vdCli', 'f1'); await page.selectOption('[data-vi="produtoId"]', 's10'); await esp(300); await page.fill('[data-vi="qtd"]', '700'); await page.fill('[data-vi="preco"]', '6,50'); await page.fill('#vdVenc', H);
    await page.locator('#vd342 button', { hasText: 'Barro' }).click(); await esp(1200);
    ok(/compraBarro/.test(await hash()) && await page.inputValue('#cbLitros') === '700' && await page.inputValue('#cbPreco') === '6.5' && await page.inputValue('#cbForn') === 'f1' && await page.inputValue('#cbVenc') === H, 'compra › "Barro" leva fornecedor, litros, preço e vencimento'); await foto('compra-barro');
    const nC = await page.evaluate(() => DATA.barroDsl.length);
    await page.locator('#cbComprar').click(); await esp(500); ok(await page.evaluate(() => DATA.barroDsl.length) === nC, 'compra do barro › sem dizer se chegou, não compra');
    await page.locator('#cbForm [data-evv="sim"]').click(); await esp(200); ok(await page.locator('#cbChD').isVisible(), 'compra do barro › já chegou pede data e horário'); ok(await cabe(), 'compra do barro › cabe na tela');
    const nT = await page.evaluate(() => DATA.fTitulos.length), s10 = await saldo('s10');
    await page.locator('#cbComprar').click(); await esp(600); await sim(); await esp(1300);
    ok(await page.evaluate(() => { const c = DATA.barroDsl.find((x) => x.tipo === 'compra' && x.litros === 700); const e = c && DATA.barroDsl.filter((x) => x.tipo === 'entrada' && x.compraId === c.id); return !!c && c.status === 'Comprado' && e.length === 1 && e[0].litros === 700; }), 'compra do barro › a compra e a chegada são gravadas juntas');
    ok(await saldo('s10') === s10 + 700, `compra do barro › entra no estoque central (${await saldo('s10')} L)`);
    ok(await page.evaluate(() => DATA.fTitulos.length) === nT && !(await page.evaluate(() => DATA.compras.some((x) => (x.itens || []).some((i) => i.qtd === 700)))), 'compra do barro › continua fora do Financeiro');
    ok(await page.evaluate(() => RASC_V.compra === null), 'compra do barro › o rascunho da Nova compra não sobra');
    ok(/compras/.test(await hash()) && /4\.550,00/.test(await txt('#cp345Tab')), 'compra do barro › depois de comprar, cai em Compras › Barro (V345)');
    await page.locator('[data-cb345="nova"]').click(); await esp(1100); await page.locator('#cbForm [data-evv="fabrica"]').click(); await esp(1000); ok(/compra\/nova/.test(await hash()), 'compra do barro › "Fábrica" volta para a compra normal');

    /* 8. nada antigo mudou */
    const depois = await retratoAntigos(page); const mudou = Object.keys(antes).filter((x) => antes[x] !== depois[x]);
    ok(mudou.length === 0, `nenhum lançamento que já existia foi alterado (${mudou.join(', ') || 'nenhum'})`);

    /* 9. quem não lança no Setor de Combustível continua com o formulário do Barro */
    await page.evaluate(() => { window.__p = PERM.consumos.e; PERM.consumos.e = []; Object.defineProperty(PERM.rebBarro, 'e', { configurable: true, get: () => ['admin'] }); }); await ir('abastBarro');
    ok(await page.locator('#abForm').count() === 1, 'sem acesso ao lançamento do Combustível › o formulário antigo do Barro continua');
    ok(page.erros.length === 0, `sem erro na tela (${page.erros.join(' | ') || 'nenhum'})`);
    await page.context().close();
  }
} catch (e) { falhas++; console.log('  ✘ parou: ' + (e && e.stack)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo: dois botões para o Barro e a Fábrica, a soma junta os dois caminhos e nada antigo mudou.');
process.exit(falhas ? 1 : 0);
