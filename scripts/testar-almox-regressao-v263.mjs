#!/usr/bin/env node
// REDE DE PROTEÇÃO do Almoxarifado (Agente 10, melhorias de dezembro/2026, versão de partida V263).
// Objetivo: dizer, com números, se uma mudança no Almoxarifado quebrou o que já funcionava. Ele NÃO testa melhorias novas:
// "fotografa" o comportamento de hoje nos 18 fluxos combinados com o dono, no navegador, com o programa REAL
// (saida/claude.html) e o banco central SIMULADO (scripts/lib/servidor-falso.mjs). Só dados de exemplo, em memória:
// nunca lê nem grava o banco de verdade e nunca usa o estoque real.
//
//   1  cadastro e edição de produto            10  saldo (todas as parcelas)
//   2  pesquisa e duplicados                   11  extrato (movimentações)
//   3  entrada de compra                       12  inventário e divergências
//   4  entrada com anexo                       13  entrega de EPI
//   5  entrada ligada ao Financeiro            14  consulta de CA
//   6  saída por requisição                    15  empréstimo e devolução de ferramenta
//   7  devolução                               16  relatórios e exportações
//   8  ajuste de entrada e de saída            17  operações simultâneas (dois aparelhos)
//   9  custo médio                             18  permissões (ler, criar, editar, excluir)
//
// Pontos que HOJE são falhas conhecidas (veja o relatório do Agente 10) aparecem como "(conhecido)": o teste confere que
// continuam assim e, se alguém corrigir, avisa "MUDOU" (sem reprovar). Reprovação (✘) só quando algo que funcionava quebrou.
//
// Uso (um teste por vez; a máquina é pequena):
//   node scripts/construir.mjs && node scripts/testar-almox-regressao-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { criarServidorFalso } from './lib/servidor-falso.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
try { mkdirSync(OUT, { recursive: true }); } catch (e) { /* já existe */ }
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

let falhas = 0, avisos = 0, total = 0;
const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
/* falha conhecida: "ainda" = o que acontece hoje. Se mudar, só avisa (pode ser uma correção de propósito). */
const conhecido = (ainda, m) => { total++; if (ainda) console.log(`  • (conhecido) ${m}`); else { avisos++; console.log(`  ! MUDOU (conferir se foi de propósito): ${m}`); } };
const nota = (m) => console.log(`  • (nota) ${m}`);
const perto = (a, b, t = 0.0051) => typeof a === 'number' && Math.abs(a - b) <= t;
const titulo = (t) => console.log('\n' + t);

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
const FOTO = { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 };
const erros = [];

/* ---------- abre uma página já com o banco simulado; "docs" entram antes do programa ligar ---------- */
async function abrir(ctx, { uid = 'u_DONO', admins = ['u_DONO'], docs = [], via = null }) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs, uid, admins, via }) => {
    let mcp;
    if (via) {   /* banco compartilhado, fora da página (dois aparelhos): a chamada passa por uma ponte do Node */
      mcp = { callTool: async (s, f, e) => { const x = await window.__srvCall(s, f, e); if (x && x.err) { const er = new Error(x.err.message); er.code = x.err.code; er.retryable = x.err.retryable; throw er; } return x.r; } };
    }
    else {
      const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
      const srv = criar({ admins }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv; mcp = srv.mcp;
    }
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: uid, name: 'Usuário ' + uid, avatarUrl: '', isOwner: true, canEdit: true }), id: async () => uid, isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.__pedidos = [];
    const leitor = { ler: async (o) => { window.__pedidos.push(o); return { texto: '{}' }; } };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? mcp : n === 'leitor' ? leitor : null) };
  }, { codigo: servidorFalso, docs, uid, admins, via });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => { APP.assets = { upload: async (f) => ({ id: 'blob-' + f.size, contentType: f.type, sizeBytes: f.size }) }; });
  return page;
}
const docsBase = (uids) => uids.map((u) => ['acesso', u, { id: u, nome: 'Usuário ' + u, papel: 'admin', ativo: true }]);

try {
  /* ====================================================================================================
     PARTE A: um aparelho só (tudo em memória)
     ==================================================================================================== */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await abrir(ctx, { docs: docsBase(['u_DONO']) });
  const E = (fn, arg) => page.evaluate(fn, arg);
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(350); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
  const foto = (n) => page.screenshot({ path: join(OUT, 'regressao-' + n + '.png') }).catch(() => {});
  const dia = (n) => E((n) => addDias(hoje(), n), n);
  let ultOk = 0;
  const confirmarDlg = async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 5000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); };
  /* o programa ignora um 2º clique no mesmo tipo de botão em menos de 0,7 s (proteção contra clique duplo) */
  const okModal = async () => { const f = 800 - (Date.now() - ultOk); if (f > 0) await page.waitForTimeout(f); await page.locator('.veu [data-ok]').last().click(); ultOk = Date.now(); };
  const fecharVeus = async () => { for (let k = 0; k < 8; k++) { const n = await page.evaluate(() => { const b = [...document.querySelectorAll('.veu [data-r]')]; if (!b.length) return 0; b[b.length - 1].click(); return b.length; }); if (!n) break; await page.waitForTimeout(250); } };
  const espera = (fn, arg, t = 10000) => page.waitForFunction(fn, arg, { timeout: t });
  const saldoDe = (id) => E((id) => { const e = ALMOX_V52.estI(id); return { saldo: e.saldo, cm: e.cm, valor: e.valor, emp: e.emp, disp: e.disp, sv: e.sv, eq: e.eq, sq: e.sq, dq: e.dq, aq: e.aq, epi: e.epi, perda: e.perda }; }, id);

  /* ---------- 0. massa de exemplo (tudo fictício) ---------- */
  const D = {};   // datas e ids
  D.d11 = await dia(-11); D.d10 = await dia(-10); D.d9 = await dia(-9); D.d8 = await dia(-8); D.d7 = await dia(-7); D.d6 = await dia(-6); D.d5 = await dia(-5); D.d4 = await dia(-4); D.d3 = await dia(-3); D.d2 = await dia(-2); D.d1 = await dia(-1);
  D.hoje = await dia(0); D.fut = await dia(400); D.passado = await dia(-400);
  /* cada item: criado pelo caminho oficial (conferirRegistro + gravarRegistro), como a tela faz */
  const criarItem = (o) => E(async ({ o, foto }) => {
    const st = { ...MODS.almItens.padrao(), foto, ...o };
    const r = conferirRegistro('almItens', st);
    if (Object.keys(r.erros).length) return { erros: r.erros };
    const rec = await gravarRegistro('almItens', { ...st, id: novoId() }, null, true);
    const it = DATA.almItens.find((x) => x.nome === st.nome && (x.marca || '') === (st.marca || ''));
    return { id: it && it.id, codigo: it && it.codigo };
  }, { o, foto: FOTO });
  titulo('1. Cadastro e edição de produto');
  const rOleo = await criarItem({ nome: 'Óleo teste', categoria: 'Peças e manutenção', unidade: 'litro', minimo: 10 });
  const rPar = await criarItem({ nome: 'Parafuso teste', categoria: 'Peças e manutenção', unidade: 'unidade', custoRef: 2, marca: 'Marca X' });
  const rLuva = await criarItem({ nome: 'Luva teste', categoria: 'EPI', unidade: 'par', ca: '12345', caValidade: D.fut });
  const rFur = await criarItem({ nome: 'Furadeira teste', categoria: 'Ferramentas', unidade: 'unidade' });
  const rArroz = await criarItem({ nome: 'Arroz teste', categoria: 'Cozinha', tipoCoz: 'Mercearia', unidade: 'kg' });
  const rDet = await criarItem({ nome: 'Detergente teste', categoria: 'Limpeza', unidade: 'unidade' });
  const rSemPreco = await criarItem({ nome: 'Cola teste', categoria: 'Produtos em geral', unidade: 'unidade' });
  D.oleo = rOleo.id; D.par = rPar.id; D.luva = rLuva.id; D.fur = rFur.id; D.arroz = rArroz.id; D.det = rDet.id; D.cola = rSemPreco.id;
  ok(!!D.oleo && !!D.par && !!D.luva && !!D.fur && !!D.arroz && !!D.det && !!D.cola, 'sete produtos de exemplo cadastrados pelo caminho oficial (conferir + gravar)');
  ok(rOleo.codigo === 'PEC-001' && rPar.codigo === 'PEC-002' && rLuva.codigo === 'EPI-001' && rFur.codigo === 'FER-001' && rArroz.codigo === 'COZ-001' && rDet.codigo === 'LIM-001',
    `o código sai sozinho pela categoria e continua a sequência: ${[rOleo, rPar, rLuva, rFur, rArroz, rDet].map((r) => r.codigo).join(', ')}`);
  const itOleo = await E((id) => { const i = DATA.almItens.find((x) => x.id === id); return { ativo: i.ativo, minimo: i.minimo, criadoPor: i.criadoPor, criadoEm: !!i.criadoEm, alteradoEm: !!i.alteradoEm, jbt: i.jbt }; }, D.oleo);
  ok(itOleo.ativo === true && itOleo.minimo === 10 && itOleo.criadoPor === 'u_DONO' && itOleo.criadoEm && itOleo.alteradoEm, 'o cadastro grava quem criou e quando, ativo e mínimo');
  const semNome = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: '', categoria: 'EPI' }).erros);
  ok(!!semNome.nome, 'sem nome o cadastro não passa (Campo obrigatório)');
  const minNeg = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'X teste', categoria: 'Outros', minimo: -1 }).erros);
  ok(!!minNeg.minimo, 'mínimo negativo não passa');
  const maxMenor = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'Y teste', categoria: 'Outros', minimo: 10, maximo: 5 }).erros);
  ok(!!maxMenor.maximo, 'máximo menor que o mínimo não passa');
  /* editar: renomeia, muda o mínimo, grava de novo; o código não muda */
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); const n = { ...i, nome: 'Óleo teste 20 L', minimo: 5 }; const r = conferirRegistro('almItens', n); if (Object.keys(r.erros).length) throw new Error(JSON.stringify(r.erros)); await gravarRegistro('almItens', n, i, false); }, D.oleo);
  const ed = await E((id) => { const i = DATA.almItens.find((x) => x.id === id); return { nome: i.nome, minimo: i.minimo, codigo: i.codigo, alteradoPor: i.alteradoPor }; }, D.oleo);
  ok(ed.nome === 'Óleo teste 20 L' && ed.minimo === 5 && ed.codigo === 'PEC-001' && ed.alteradoPor === 'u_DONO', 'editar muda o nome e o mínimo, mantém o código e anota quem alterou');
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, nome: 'Óleo teste' }, i, false); }, D.oleo);
  /* inativar */
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, ativo: false }, i, false); }, D.cola);
  ok(await E((id) => ALMOX_V52.sitItem(DATA.almItens.find((x) => x.id === id)), D.cola) === 'Inativo', 'produto inativado aparece como Inativo');
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, ativo: true }, i, false); }, D.cola);

  titulo('2. Pesquisa e duplicados');
  const dup1 = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'oleo TESTE', categoria: 'Peças e manutenção', marca: '' }).erros);
  ok(!!dup1.nome && /Já existe/.test(dup1.nome), 'o mesmo nome (sem acento e em outra caixa) na mesma categoria é barrado como duplicado');
  const dup2 = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'Óleo teste', categoria: 'Peças e manutenção', marca: 'Outra marca' }).erros);
  ok(!dup2.nome, 'o mesmo nome com OUTRA marca é outro produto (passa)');
  const dup3 = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'Óleo teste', categoria: 'Ferramentas', marca: '' }).erros);
  ok(!dup3.nome, 'o mesmo nome em OUTRA categoria passa');
  const dup4 = await E(() => { const n = { ...MODS.almItens.padrao(), nome: 'Parafuso teste', categoria: 'Peças e manutenção', marca: 'Marca X' }; return conferirRegistro('almItens', n).erros; });
  ok(!!dup4.nome, 'nome + marca iguais barram');
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, refFab: 'REF-123' }, i, false); }, D.par);
  const dupRef = await E(() => conferirRegistro('almItens', { ...MODS.almItens.padrao(), nome: 'Outro nome teste', categoria: 'Outros', refFab: 'ref-123' }).erros);
  ok(!!dupRef.refFab, 'o mesmo código do fabricante em outro produto é barrado');
  const dupSelf = await E((id) => conferirRegistro('almItens', clone(DATA.almItens.find((x) => x.id === id))).erros, D.par);
  ok(!dupSelf.nome && !dupSelf.refFab, 'o produto não conflita com ele mesmo ao editar');
  const gp = await E(() => { const g = ALMOX_V52.ITEM; return typeof g === 'function'; });
  ok(gp, 'ALMOX_V52.ITEM (achar produto pelo id) continua disponível');
  await ir('#/almProdutos', '#prQ');
  await page.fill('#prQ', 'oleo'); await page.waitForTimeout(250);
  ok(/Óleo teste/.test(await page.innerText('#prL')) && !/Parafuso/.test(await page.innerText('#prL')), 'a busca da tela de Estoque acha "Óleo" digitando "oleo" (sem acento) e esconde os outros');
  await page.fill('#prQ', 'pec-002'); await page.waitForTimeout(250);
  ok(/Parafuso teste/.test(await page.innerText('#prL')) && !/Óleo/.test(await page.innerText('#prL')), 'a busca acha pelo código (PEC-002)');
  await page.fill('#prQ', 'marca x'); await page.waitForTimeout(250);
  ok(/Parafuso teste/.test(await page.innerText('#prL')), 'a busca acha pela marca');
  await page.fill('#prQ', 'zzzz nada'); await page.waitForTimeout(250);
  ok(await page.locator('#prL .apr-card').count() === 0, 'busca sem resultado deixa a lista vazia');
  await page.fill('#prQ', ''); await page.waitForTimeout(200);

  /* ---------- fornecedores ---------- */
  await E(async () => {
    await gravar('almFornecedores', { id: 'fA', jbt: 'fornecedor', nome: 'Fornecedor A teste', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almFornecedores', { id: 'fB', jbt: 'fornecedor', nome: 'Fornecedor B teste', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await espera(() => DATA.almFornecedores.length === 2);

  titulo('9. Custo médio (ponderado móvel, na ordem das datas) e 10. Saldo');
  /* Óleo: 10 L a R$ 10 (d-10); 10 L a R$ 20 + frete R$ 20 (d-9); saída 5; 5 L SEM preço; 5 L a R$ 30; ajuste saída 3; ajuste entrada 1 */
  const ent = (o) => E(async (o) => { const l = o.itens; const sub = l.reduce((a, x) => a + x.qtd * (+x.preco || 0), 0); const total = Math.round((sub + (o.frete || 0)) * 100) / 100;
    await gravar('almEntradas', { id: o.id, jbt: 'entrada', data: o.data, fornecedorId: o.forn || 'fA', nota: o.nota || '', itens: l, frete: o.frete || 0, total, forma: 'prazo', parcelas: [], finTitulos: [], criadoEm: o.data + 'T' + (o.hora || '10:00:00.000Z'), criadoPor: 'u_DONO' }, null); }, o);
  await ent({ id: 'e1', data: D.d10, itens: [{ itemId: D.oleo, qtd: 10, preco: 10 }, { itemId: D.par, qtd: 100, preco: 4 }] });
  await ent({ id: 'e2', data: D.d9, frete: 20, itens: [{ itemId: D.oleo, qtd: 10, preco: 20 }] });
  await ent({ id: 'e3', data: D.d7, itens: [{ itemId: D.oleo, qtd: 5, preco: null }] });
  await ent({ id: 'e4', data: D.d6, itens: [{ itemId: D.oleo, qtd: 5, preco: 30 }] });
  await espera(() => DATA.almEntradas.length === 4);
  /* saldo inicial do parafuso (custo de referência R$ 2): ajuste de entrada ANTES da compra */
  const aj = (o) => E(async (o) => { const st = { ...MODS.almAjustes.padrao(), ...o, id: novoId() }; const r = conferirRegistro('almAjustes', st); if (Object.keys(r.erros).length) return { erros: r.erros }; await gravarRegistro('almAjustes', st, null, true); return { ok: true }; }, o);
  const rAj0 = await aj({ itemId: D.par, tipo: 'entrada', qtd: 100, data: D.d11, motivo: 'Saldo inicial da contagem' });
  ok(rAj0.ok, 'ajuste de entrada (saldo inicial) passa pela conferência e grava');
  await espera(() => DATA.almAjustes.length === 1);
  /* o ajuste foi gravado agora (criadoEm de hoje) mas a data é d-10; a compra do parafuso é de d-10 também: ordem pelo horário de lançamento */
  let p = await saldoDe(D.par);
  ok(p.saldo === 200 && perto(p.cm, 3, 0.0001), `parafuso: saldo inicial de 100 (sem preço, vale o custo de referência R$ 2) + compra de 100 a R$ 4 = 200 a custo médio R$ 3,00 (veio ${p.saldo} a ${p.cm})`);
  /* saída do óleo (requisição real pelo caminho oficial) em d-8: a data da requisição é escolhida; criada agora */
  const rq1 = await E(async ({ d, id }) => { const r = await ALMOX_V52.saidaRapida({ data: d, setor: 'Manutenção', solicitante: 'Pessoa Teste', itens: [{ itemId: id, qtd: 5 }], finalidade: 'teste' }); return { numero: r.numero, id: r.id, cu: r.itens[0].custoUnit, ct: r.itens[0].custoTotal }; }, { d: D.d8, id: D.oleo });
  ok(rq1.numero === 1, 'primeira requisição recebe o número 1');
  /* a requisição grava o custo médio de AGORA (de quando foi lançada), não o da data dela:
     compras na ordem das datas: 10 a R$ 10; 10 a R$ 22 (20 + frete 20 rateado) => R$ 16; 5 sem preço (não mexe); 5 a R$ 30 => (25 × 16 + 5 × 30) ÷ 30 = R$ 18,3333 */
  ok(perto(rq1.cu, 550 / 30, 0.0001) && perto(rq1.ct, 5 * 550 / 30), `a requisição grava o custo médio do momento do lançamento: R$ ${rq1.cu} por litro (esperado 18,3333) e total R$ ${rq1.ct}`);
  /* ajustes do óleo */
  const rAj1 = await aj({ itemId: D.oleo, tipo: 'saida', qtd: 3, data: D.d5, motivo: 'Vazou' });
  const rAj2 = await aj({ itemId: D.oleo, tipo: 'entrada', qtd: 1, data: D.d3, motivo: 'Sobra encontrada', precoUnit: 40 });
  ok(rAj1.ok && rAj2.ok, 'ajustes do óleo (saída de 3 e entrada de 1 com preço informado) gravam');
  await espera(() => DATA.almAjustes.length === 3 && DATA.almSaidas.length === 1);
  let o = await saldoDe(D.oleo);
  ok(o.saldo === 23, `saldo do óleo = entradas 30 − saída 5 − ajuste 3 + ajuste 1 = 23 (veio ${o.saldo})`);
  ok(perto(o.cm, 18.8, 0.0001), `custo médio do óleo (na ordem das datas, a saída de 5 já tinha baixado o saldo) = 18,80: (20 × 16 + 5 × 30) ÷ 25, depois da compra sem preço (que não mexe no custo) (veio ${o.cm})`);
  ok(perto(o.valor, 23 * 18.8), `valor do estoque do óleo = saldo × custo médio = ${23 * 18.8} (veio ${o.valor})`);
  ok(o.sv === 5, 'a compra sem preço fica marcada: 5 litros "sem valor" (sv) e continuam no saldo');
  ok(!(await E((id) => ALM_V146.semValorI(DATA.almItens.find((x) => x.id === id)), D.oleo)), 'o óleo NÃO é "sem valor" (tem outras compras com preço)');
  ok(o.eq === 30 && o.sq === 5 && o.aq === -2 && o.dq === 0, `parcelas do saldo: entradas ${o.eq}, saídas ${o.sq}, ajustes ${o.aq}, devoluções ${o.dq}`);
  const entrSemPreco = await E(() => ALMOX_V52.conferirE({ id: null, data: hoje(), fornecedorId: 'fA', nota: '', itens: [{ itemId: DATA.almItens[0].id, qtd: 1, preco: '' }], frete: '', forma: 'prazo', pagoVia: 'PIX', contaId: '', nParc: 1, venc1: addDias(hoje(), 30), recebedor: '', obs: '', totalNota: '', anexo: null, fotos: {} }).avisos.join(' | '));
  ok(/sem valor/.test(entrSemPreco), 'conferir a entrada sem preço avisa "sem valor" (e deixa seguir)');

  titulo('7. Devolução');
  const dv = await E(async ({ sid, id, d }) => { const rec = { id: novoId(), saidaId: sid, data: d, itens: [{ itemId: id, qtd: 2 }], obs: 'sobrou', criadoEm: new Date().toISOString(), criadoPor: APP.uid }; await gravar('almDevolucoes', rec, null); return rec.id; }, { sid: rq1.id, id: D.oleo, d: D.d4 });
  await espera(() => DATA.almDevolucoes.length === 1);
  o = await saldoDe(D.oleo);
  ok(o.saldo === 25 && o.dq === 2, `a devolução de 2 litros volta ao saldo: 23 + 2 = 25 (veio ${o.saldo})`);
  ok(perto(o.cm, 18.8, 0.0001), 'a devolução não muda o custo médio');
  /* devolução pela tela (botão da requisição) */
  await ir('#/almSaida/' + rq1.id, '#sdDev');
  await page.click('#sdDev'); await page.waitForSelector('[data-dvq]');
  await page.fill('[data-dvq]', '10'); await okModal(); await page.waitForTimeout(500);
  ok(await E(() => DATA.almDevolucoes.length) === 1, 'devolver mais do que saiu (10 de 5, já voltaram 2) não é aceito pela tela');
  await page.fill('[data-dvq]', '1'); await okModal();
  await espera(() => DATA.almDevolucoes.length === 2);
  o = await saldoDe(D.oleo);
  ok(o.saldo === 26 && o.dq === 3, `devolução pela tela: mais 1 litro, saldo 26 (veio ${o.saldo})`);
  await fecharVeus();
  /* excluir a devolução (botão da ficha da requisição) */
  await ir('#/almSaida/' + rq1.id, '#sdExc');
  /* os botões das tabelas ficam recolhidos num menu "⋯"; o clique pelo programa faz o mesmo que o menu faz */
  await E(() => { const b = [...document.querySelectorAll('[data-devx]')]; b[0].click(); });
  await page.waitForTimeout(150); await confirmarDlg();
  await espera(() => DATA.almDevolucoes.length === 1);
  ok((await saldoDe(D.oleo)).saldo === 25, 'excluir a devolução tira o litro de volta: 25');
  /* excluir a requisição com devolução é barrado */
  await page.click('#sdExc'); await page.waitForTimeout(500);
  ok(await E(() => DATA.almSaidas.length) === 1 && await page.locator('.veu .btn.perigo').count() === 0, 'a requisição com devolução registrada não pode ser excluída (exclua a devolução antes)');

  titulo('6. Saída por requisição');
  const semSaldo = await E(async (id) => { try { await ALMOX_V52.saidaRapida({ setor: 'Oficina', itens: [{ itemId: id, qtd: 9999 }] }); return 'passou'; } catch (e) { return e.message; } }, D.oleo);
  ok(/insuficiente/i.test(semSaldo), `saída maior que o saldo não é aceita: "${semSaldo.slice(0, 70)}"`);
  const semDest = await E(async (id) => { try { await ALMOX_V52.saidaRapida({ itens: [{ itemId: id, qtd: 1 }] }); return 'passou'; } catch (e) { return e.message; } }, D.oleo);
  ok(/para quem|setor/i.test(semDest), 'saída sem pessoa nem setor não é aceita');
  const futura = await E(async ({ id, f }) => { try { await ALMOX_V52.saidaRapida({ data: f, setor: 'Oficina', itens: [{ itemId: id, qtd: 1 }] }); return 'passou'; } catch (e) { return e.message; } }, { id: D.oleo, f: D.fut });
  ok(/futura/i.test(futura), 'saída com data futura não é aceita');
  const zero = await E(async (id) => { try { await ALMOX_V52.saidaRapida({ setor: 'Oficina', itens: [{ itemId: id, qtd: 0 }] }); return 'passou'; } catch (e) { return e.message; } }, D.oleo);
  ok(zero !== 'passou', 'saída com quantidade zero não é aceita');
  /* pela tela: Nova requisição */
  await E(({ id }) => { ALMOX_V52.setRS({ id: null, numero: null, data: hoje(), setor: 'Cozinha', maquinaId: '', finalidade: 'refeição', solicitante: 'Pessoa Teste', autorizado: 'Chefe Teste', entregador: 'Paulo', obs: '', itens: [{ itemId: id, qtd: 4 }] }); }, { id: D.oleo });
  await ir('#/almSaida/nova', '#sOk');
  ok(/Resumo da requisição/.test(await page.innerText('#sResumo')) && /R\$\s*75,20/.test(await page.innerText('#sResumo')), 'a tela Nova requisição mostra o valor pelo custo médio: 4 L × R$ 18,80 = R$ 75,20');
  await page.click('#sOk'); await confirmarDlg();
  await espera(() => DATA.almSaidas.length === 2, null, 15000);
  const rq2 = await E(() => { const s = DATA.almSaidas.find((x) => x.numero === 2); return s ? { id: s.id, numero: s.numero, it: s.itens, setor: s.setor, aut: s.autorizado, ent: s.entregador, por: s.criadoPor } : null; });
  ok(rq2 && rq2.numero === 2 && rq2.it[0].qtd === 4 && perto(rq2.it[0].custoUnit, 18.8, 0.0001) && perto(rq2.it[0].custoTotal, 75.2) && rq2.setor === 'Cozinha' && rq2.aut === 'Chefe Teste' && rq2.por === 'u_DONO',
    'requisição pela tela: número 2, 4 L, custo médio gravado (R$ 18,80 e R$ 75,20), setor, autorizado e quem lançou');
  ok((await saldoDe(D.oleo)).saldo === 21, 'a requisição baixou o saldo: 25 − 4 = 21');
  await page.waitForTimeout(300); await fecharVeus();
  /* excluir a requisição 2 */
  await ir('#/almSaida/' + rq2.id, '#sdExc'); await page.click('#sdExc'); await confirmarDlg();
  await espera(() => DATA.almSaidas.length === 1);
  ok((await saldoDe(D.oleo)).saldo === 25, 'excluir a requisição devolve os itens ao saldo: 25');
  const nulos = await E(() => { let n = 0; window.__srv.estado.docs.forEach((d, k) => { if (k.startsWith('alm/')) Object.values(d.dados.items || {}).forEach((v) => { if (v === null) n++; }); }); return n; });
  ok(nulos >= 1, `no banco, excluir marca o registro como nulo dentro do bloco do mês (${nulos} marca(s))`);
  /* numeração: a requisição seguinte NÃO reaproveita o 2 por causa do maior número existente */
  const rq3 = await E(async (id) => { const r = await ALMOX_V52.saidaRapida({ setor: 'Oficina', solicitante: 'Pessoa Teste', itens: [{ itemId: id, qtd: 1 }] }); return r.numero; }, D.par);
  conhecido(rq3 === 2, `depois de excluir a última requisição, o número dela é reaproveitado (a próxima veio ${rq3}; o número é o maior existente + 1)`);

  titulo('8. Ajustes de entrada e de saída (validações)');
  const aj1 = await aj({ itemId: D.oleo, tipo: 'saida', qtd: 9999, data: D.hoje, motivo: 'Teste' });
  ok(aj1.erros && /saldo/i.test(aj1.erros.qtd || ''), 'ajuste de saída maior que o saldo não passa');
  const aj2 = await aj({ itemId: D.oleo, tipo: 'saida', qtd: 1, data: D.hoje, motivo: '' });
  ok(aj2.erros && !!aj2.erros.motivo, 'ajuste sem motivo não passa');
  const aj3 = await aj({ itemId: D.oleo, tipo: 'entrada', qtd: 1, data: D.fut, motivo: 'Teste' });
  ok(aj3.erros && !!aj3.erros.data, 'ajuste com data futura não passa');
  const aj4 = await aj({ itemId: D.oleo, tipo: 'entrada', qtd: 0, data: D.hoje, motivo: 'Teste' });
  ok(aj4.erros && !!aj4.erros.qtd, 'ajuste com quantidade zero não passa');
  const aj5 = await aj({ itemId: D.oleo, tipo: 'saida', qtd: 2.5, data: D.hoje, motivo: 'Derramou' });
  ok(aj5.ok, 'ajuste de saída de 2,5 litros (fração) passa');
  await espera(() => DATA.almAjustes.length === 4);
  ok((await saldoDe(D.oleo)).saldo === 22.5, 'saldo aceita fração: 25 − 2,5 = 22,5');
  /* apagar o ajuste de saída (registro da tela) */
  await E(async () => { const a = DATA.almAjustes.find((x) => x.motivo === 'Derramou'); await apagar('almAjustes', a); });
  await espera(() => DATA.almAjustes.length === 3);
  ok((await saldoDe(D.oleo)).saldo === 25, 'apagar o ajuste devolve o saldo: 25');
  /* ajuste de entrada que deixaria o estoque negativo ao editar/excluir é barrado pela conferência de edição */
  const ajNeg = await E(() => { const a = DATA.almAjustes.find((x) => x.motivo === 'Sobra encontrada'); const c = { ...clone(a), qtd: 0.5 }; return conferirRegistro('almAjustes', c).erros; });
  ok(!ajNeg.qtd, 'reduzir uma entrada por ajuste sem deixar o saldo negativo passa');

  titulo('3, 4 e 5. Entrada de compra: tela, anexo e conta a pagar no Financeiro');
  await E(({ oleo }) => { ALMOX_V52.setRE({ id: null, data: hoje(), fornecedorId: 'fB', nota: 'NF-1000', itens: [{ itemId: oleo, qtd: 10, preco: 20 }], frete: 10, forma: 'prazo', pagoVia: 'PIX', contaId: '', nParc: 2, venc1: addDias(hoje(), 15), recebedor: 'Paulo', obs: 'teste', totalNota: 210, anexo: { id: 'blob-nota-9', nome: 'nota-1000.pdf', tipo: 'application/pdf', tam: 9 }, fotos: {} }); }, { oleo: D.oleo });
  await ir('#/almEntrada/nova', '#eOk');
  await page.click('#eOk'); await confirmarDlg();
  await espera(() => DATA.almEntradas.length === 5 && DATA.fTitulos.length === 2, null, 15000);
  await espera(() => { const e = DATA.almEntradas.find((x) => x.nota === 'NF-1000'); return e && (e.finTitulos || []).length === 2; }, null, 15000).catch(() => {});
  const e5 = await E(() => DATA.almEntradas.find((x) => x.nota === 'NF-1000'));
  ok(e5 && e5.total === 210 && e5.itens.length === 1 && e5.itens[0].qtd === 10 && e5.itens[0].preco === 20 && e5.frete === 10 && e5.parcelas.length === 2 && e5.fornecedorId === 'fB' && e5.recebedor === 'Paulo' && e5.criadoPor === 'u_DONO',
    'entrada pela tela: total R$ 210 (10 × 20 + frete 10), 2 parcelas, fornecedor, recebedor e quem lançou');
  ok(!!e5.anexo && e5.anexo.id === 'blob-nota-9' && e5.anexo.nome === 'nota-1000.pdf' && e5.totalNota === 210, 'o anexo (foto/PDF da nota) e o total da nota ficam gravados na entrada');
  ok(Array.isArray(e5.finTitulos) && e5.finTitulos.length === 2, 'a entrada guarda a lista dos 2 títulos do Financeiro (finTitulos)');
  const ts = await E(() => DATA.fTitulos.map((t) => ({ id: t.id, v: t.valor, ent: t.almEntradaId, org: t.setorOrigem, ben: t.beneficiarioNome, parc: t.parcela, np: t.parcelas, venc: t.vencimento, pag: (t.pagamentos || []).length })).sort((a, b) => a.parc - b.parc));
  ok(ts.length === 2 && ts[0].v + ts[1].v === 210 && ts.every((t) => t.ent === e5.id && t.org === 'Almoxarifado / Cozinha' && t.ben === 'Fornecedor B teste' && t.pag === 0), `o Financeiro recebeu 2 contas a pagar que somam R$ 210 (${ts.map((t) => t.v).join(' + ')}), ligadas à entrada, em aberto, no setor "Almoxarifado / Cozinha"`);
  ok(ts[0].venc === await dia(15) && ts[1].venc > ts[0].venc, 'o 1º vencimento é o informado e o 2º vem depois');
  ok(e5.finTitulos.every((id) => ts.some((t) => t.id === id)), 'os ids guardados na entrada são os mesmos dos títulos');
  o = await saldoDe(D.oleo);
  ok(o.saldo === 35, `a compra de 10 L entrou no saldo: 25 + 10 = 35 (veio ${o.saldo})`);
  /* R$ 21 por litro (20 + frete 10 ÷ 10 L); custo médio ponderado: (25 × 18,80 + 10 × 21) ÷ 35 */
  ok(perto(o.cm, (25 * 18.8 + 10 * 21) / 35, 0.0001), `o frete entra no custo: custo médio novo ${o.cm.toFixed(4)} = (25 × 18,80 + 10 × 21,00) ÷ 35`);
  await page.waitForTimeout(300); await fecharVeus();
  const f1 = await E((id) => { const f = ALMOX_V52.finDe(DATA.almEntradas.find((x) => x.id === id)); return { st: f.st, saldo: f.saldo, pago: f.pago, n: f.ids.length }; }, e5.id);
  ok(f1.n === 2 && f1.saldo === 210 && f1.pago === 0, `finDe da entrada: ${f1.n} títulos, saldo R$ ${f1.saldo}, pago R$ ${f1.pago} (${f1.st})`);
  /* a tela de entradas mostra a entrada com o total e o Financeiro */
  await ir('#/almEntradas', '#svCorpo');
  ok(/Fornecedor B teste/.test(await page.innerText('#svCorpo')) && /210,00/.test(await page.innerText('#svCorpo')), 'a lista de Entradas mostra o fornecedor e o total');
  await ir('#/almEntrada/' + e5.id, '#edDoc');
  ok(/nota-1000\.pdf/.test(await page.innerText('#svCorpo')) && /Conta a pagar no Financeiro/.test(await page.innerText('#svCorpo')), 'a ficha da entrada mostra o anexo e a conta a pagar');
  /* entrada barrada: sem fornecedor, sem item, data futura, preço inválido */
  const rb = await E((oleo) => { const b = { id: null, data: hoje(), fornecedorId: '', nota: '', itens: [{ itemId: oleo, qtd: 1, preco: 5 }], frete: '', forma: 'prazo', pagoVia: 'PIX', contaId: '', nParc: 1, venc1: addDias(hoje(), 10), recebedor: '', obs: '', totalNota: '', anexo: null, fotos: {} };
    const c = (o) => ALMOX_V52.conferirE({ ...b, ...o }).erros.join(' | ');
    return { semForn: c({}), semItem: c({ fornecedorId: 'fA', itens: [{ itemId: '', qtd: '', preco: '' }] }), fut: c({ fornecedorId: 'fA', data: addDias(hoje(), 3) }), preco: c({ fornecedorId: 'fA', itens: [{ itemId: oleo, qtd: 1, preco: -5 }] }), vista: c({ fornecedorId: 'fA', forma: 'vista', pagoVia: '' }), parc: c({ fornecedorId: 'fA', nParc: 40 }) }; }, D.oleo);
  ok(/fornecedor/i.test(rb.semForn) && /pelo menos um item/i.test(rb.semItem) && /futura/i.test(rb.fut) && /pre[cç]o/i.test(rb.preco) && /como foi pago/i.test(rb.vista) && /Parcelas/i.test(rb.parc), 'a conferência barra: sem fornecedor, sem item, data futura, preço negativo, à vista sem forma de pagamento e mais de 12 parcelas');
  /* editar a entrada: muda a quantidade → o título do Financeiro acompanha */
  await E(({ id }) => { const e = DATA.almEntradas.find((x) => x.id === id); ALMOX_V52.setRE(ALMOX_V52.rascunhoE(e)); const r = ALMOX_V52.rascunho().RE; r.itens[0].qtd = 8; r.nParc = 1; }, { id: e5.id });
  await ir('#/almEntrada/' + e5.id + '/editar', '#eOk').catch(() => {});
  const noEditar = await E(() => { const r = ALMOX_V52.rascunho().RE; return r && r.id; });
  if (noEditar === e5.id) {
    await page.click('#eOk'); await confirmarDlg();
    await espera((id) => { const e = DATA.almEntradas.find((x) => x.id === id); return e && e.total === 170; }, e5.id, 15000);
    await espera(() => DATA.fTitulos.reduce((a, t) => a + t.valor, 0) === 170, null, 8000).catch(() => {});
    const t2 = await E(() => DATA.fTitulos.map((t) => t.valor).sort());
    ok(t2.reduce((a, b) => a + b, 0) === 170, `editar a entrada (8 L) refaz o total (R$ 170) e a conta a pagar acompanha: ${t2.join(' + ')}`);
    ok((await saldoDe(D.oleo)).saldo === 33, 'o saldo acompanha a edição: 25 + 8 = 33');
  } else ok(false, 'não foi possível abrir a edição da entrada (rota #/almEntrada/<id>/editar)');
  await fecharVeus();
  /* excluir a entrada: tira os litros e apaga a conta a pagar */
  await ir('#/almEntrada/' + e5.id, '#edExc'); await page.click('#edExc'); await confirmarDlg();
  await espera(() => DATA.almEntradas.length === 4 && DATA.fTitulos.length === 0, null, 15000);
  ok((await saldoDe(D.oleo)).saldo === 25, 'excluir a entrada volta o saldo a 25 e some com a conta a pagar do Financeiro');

  titulo('13. Entrega de EPI e 14. Consulta de CA');
  await E(async (id) => { await gravar('almFuncionarios', { id: 'func1', jbt: 'func', nome: 'Funcionário Teste', ativo: true, setor: 'Produção', criadoEm: new Date().toISOString() }, null); }, 0);
  await ent({ id: 'e6', data: D.d5, itens: [{ itemId: D.luva, qtd: 20, preco: 5 }, { itemId: D.fur, qtd: 2, preco: 300 }, { itemId: D.arroz, qtd: 10, preco: 6 }, { itemId: D.det, qtd: 6, preco: 3 }] });
  await espera(() => DATA.almEntradas.length === 5 && DATA.almFuncionarios.length === 1);
  const epi = (o) => E(async (o) => { const st = { ...MODS.almEpis.padrao(), funcId: 'func1', itemId: o.itemId, qtd: o.qtd, data: o.data || hoje(), motivo: 'Entrega inicial' }; const r = conferirRegistro('almEpis', st); if (Object.keys(r.erros).length) return { erros: r.erros, aviso: r.aviso }; if (o.soConferir) return { ok: true, aviso: r.aviso }; await gravarRegistro('almEpis', { ...st, id: novoId() }, null, true); return { ok: true, aviso: r.aviso }; }, o);
  const epiOk = await epi({ itemId: D.luva, qtd: 3 });
  await espera(() => DATA.almEpis.length === 1);
  ok(epiOk.ok && (await saldoDe(D.luva)).saldo === 17 && (await saldoDe(D.luva)).epi === 3, 'entrega de 3 pares de luva baixa o saldo: 20 − 3 = 17');
  const epiMais = await epi({ itemId: D.luva, qtd: 99 });
  ok(epiMais.erros && /disponível/i.test(epiMais.erros.qtd || ''), 'entregar mais do que o disponível não passa');
  const epiZ = await epi({ itemId: D.luva, qtd: 0 });
  ok(epiZ.erros && !!epiZ.erros.qtd, 'entregar quantidade zero não passa');
  const epiFut = await epi({ itemId: D.luva, qtd: 1, data: D.fut });
  ok(epiFut.erros && !!epiFut.erros.data, 'entrega com data futura não passa');
  const cl = await E(() => { const st = { ...MODS.almEpis.padrao(), itemId: DATA.almItens.find((x) => x.nome === 'Luva teste').id }; MODS.almEpis.aoMudar(st, 'itemId'); return st.ca; });
  ok(cl === '12345', 'ao escolher o EPI, o número do CA vem do cadastro dele (12345)');
  /* CA vencido: aviso */
  await E(async (id) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, caValidade: '2020-01-01' }, i, false); }, D.luva);
  const epiVenc = await epi({ itemId: D.luva, qtd: 1, soConferir: true });
  ok(epiVenc.erros === undefined && /CA deste EPI venceu/.test(epiVenc.aviso || ''), 'EPI com CA vencido pede confirmação (aviso "O CA deste EPI venceu...")');
  await E(async ({ id, v }) => { const i = clone(DATA.almItens.find((x) => x.id === id)); await gravarRegistro('almItens', { ...i, caValidade: v }, i, false); }, { id: D.luva, v: D.fut });
  const cadEpi = await E((id) => { const i = DATA.almItens.find((x) => x.id === id); return { ca: i.ca, val: i.caValidade }; }, D.luva);
  ok(cadEpi.ca === '12345' && cadEpi.val === D.fut, 'o cadastro guarda o CA e a validade (consulta de CA)');
  const caOutra = await E(async (id) => { const st = { ...MODS.almItens.padrao(), nome: 'Peça sem CA teste', categoria: 'Outros', unidade: 'unidade', ca: '999', caValidade: '2030-01-01' }; const rec = clone(st); MODS.almItens.preparar(rec, true); return { ca: rec.ca, val: rec.caValidade }; }, 0);
  ok(caOutra.ca === '' && caOutra.val === '', 'só EPI guarda CA: em outra categoria o CA é apagado ao salvar');
  /* relatório/ficha do funcionário */
  await ir('#/almFicha/func1', '#svCorpo');
  ok(/Funcionário Teste/.test(await page.innerText('#svCorpo')) && /Luva teste/.test(await page.innerText('#svCorpo')), 'a ficha do funcionário lista a luva entregue');
  /* excluir entrega (excluirLanc) devolve o saldo */
  await E(async () => { const x = DATA.almEpis[0]; await apagar('almEpis', x); });
  await espera(() => DATA.almEpis.length === 0);
  ok((await saldoDe(D.luva)).saldo === 20, 'apagar a entrega de EPI devolve o saldo: 20');
  await epi({ itemId: D.luva, qtd: 3 }); await espera(() => DATA.almEpis.length === 1);

  titulo('15. Empréstimo e devolução de ferramenta');
  const emp = (o) => E(async (o) => { const st = { ...MODS.almEmprestimos.padrao(), funcId: 'func1', itemId: o.itemId, qtd: o.qtd, data: o.data || hoje(), previsao: o.previsao || addDias(hoje(), 7), ...(o.dev || {}) }; const r = conferirRegistro('almEmprestimos', st); if (Object.keys(r.erros).length) return { erros: r.erros }; await gravarRegistro('almEmprestimos', { ...st, id: o.id || novoId() }, o.ant || null, !o.ant); return { ok: true }; }, o);
  const e1r = await emp({ itemId: D.fur, qtd: 1, id: 'emp1' });
  await espera(() => DATA.almEmprestimos.length === 1);
  let f = await saldoDe(D.fur);
  ok(e1r.ok && f.saldo === 2 && f.emp === 1 && f.disp === 1, `emprestar 1 furadeira não baixa o saldo (${f.saldo}), mas ela fica "emprestada" (${f.emp}) e o disponível cai para ${f.disp}`);
  const e2r = await emp({ itemId: D.fur, qtd: 2 });
  ok(e2r.erros && /disponível/i.test(e2r.erros.qtd || ''), 'emprestar mais do que o disponível não passa');
  /* devolver "Boa" */
  await E(async () => { const x = clone(DATA.almEmprestimos[0]); const n = { ...x, devData: hoje(), devEstado: 'Boa', devObs: '' }; const r = conferirRegistro('almEmprestimos', n); if (Object.keys(r.erros).length) throw new Error(JSON.stringify(r.erros)); await gravarRegistro('almEmprestimos', n, x, false); });
  await espera(() => DATA.almEmprestimos[0].devData);
  f = await saldoDe(D.fur);
  ok(f.saldo === 2 && f.emp === 0 && f.disp === 2, 'devolvida em boa condição: volta a ficar disponível (saldo 2, emprestadas 0)');
  /* emprestar e devolver PERDIDA: baixa o estoque */
  await emp({ itemId: D.fur, qtd: 1, id: 'emp2' }); await espera(() => DATA.almEmprestimos.length === 2);
  await E(async () => { const x = clone(DATA.almEmprestimos.find((e) => e.id === 'emp2')); const n = { ...x, devData: hoje(), devEstado: 'Perdida', devObs: 'extraviou' }; await gravarRegistro('almEmprestimos', n, x, false); });
  await espera(() => DATA.almEmprestimos.find((e) => e.id === 'emp2').devData);
  f = await saldoDe(D.fur);
  ok(f.saldo === 1 && f.perda === 1 && f.emp === 0, `devolução "Perdida" baixa o estoque: saldo ${f.saldo}, perdas ${f.perda}`);
  const sit = await E(() => DATA.almEmprestimos.map((x) => x.id + ':' + (x.devData ? 'dev' : 'aberto')).sort().join(','));
  ok(sit === 'emp1:dev,emp2:dev', 'os dois empréstimos ficam devolvidos');
  /* previsão antes da data não passa */
  const empPrev = await emp({ itemId: D.fur, qtd: 1, previsao: D.d5 });
  ok(empPrev.erros && !!empPrev.erros.previsao, 'a previsão de devolução não pode ser antes do empréstimo');
  await emp({ itemId: D.fur, qtd: 1, id: 'emp3', previsao: D.d1, data: D.d3 }); await espera(() => DATA.almEmprestimos.length === 3);
  await ir('#/almEmprestimos', '#svCorpo');
  const tags = await E(() => [...document.querySelectorAll('#svCorpo .tag')].map((t) => t.innerText.trim()));
  ok(tags.some((t) => /^Atrasada/.test(t)) && tags.filter((t) => /^Devolvida/.test(t)).length >= 1, `a lista de empréstimos mostra "Atrasada" para o que passou da previsão e "Devolvida" para os devolvidos (${[...new Set(tags)].join(', ')})`);

  titulo('10. Saldo: todas as parcelas somadas (cozinha e limpeza são o mesmo estoque)');
  /* o parafuso: aj entrada 100 (saldo inicial), entrada 100@4, saída 1 requisição */
  p = await saldoDe(D.par);
  ok(p.saldo === 199, `parafuso: 100 (saldo inicial) + 100 (compra) − 1 (requisição) = 199 (veio ${p.saldo})`);
  const a = await saldoDe(D.arroz), dt = await saldoDe(D.det);
  ok(a.saldo === 10 && perto(a.cm, 6) && dt.saldo === 6, 'cozinha (arroz 10 a R$ 6) e limpeza (detergente 6) entram no mesmo cálculo de saldo');
  await ir('#/almCozinha', '#svCorpo'); const tc = await page.innerText('#svCorpo');
  ok(/Arroz teste/.test(tc) && !/Parafuso teste/.test(tc) && !/Detergente teste/.test(tc), 'a tela Cozinha mostra só os produtos da cozinha');
  await ir('#/almLimpeza', '#svCorpo'); const tl = await page.innerText('#svCorpo');
  ok(/Detergente teste/.test(tl) && !/Arroz teste/.test(tl), 'a tela Limpeza mostra só os produtos de limpeza');
  await ir('#/almProdutos', '#prL'); const tp = await page.innerText('#prL');
  ok(/Parafuso teste/.test(tp) && !/Arroz teste/.test(tp), 'a tela Estoque / Produtos mostra o almoxarifado (sem cozinha e limpeza)');
  const vals = await E(() => { const v = {}; DATA.almItens.forEach((i) => { const c = i.categoria === 'Cozinha' ? 'coz' : i.categoria === 'Limpeza' ? 'lim' : 'alm'; v[c] = (v[c] || 0) + ALMOX_V52.estI(i.id).valor; }); return v; });
  ok(perto(vals.coz, 60) && perto(vals.lim, 18), `valor por escopo: cozinha R$ ${vals.coz} (10 × 6), limpeza R$ ${vals.lim} (6 × 3)`);

  titulo('11. Extrato (movimentações) do produto');
  const extr = await E((id) => { const L = ALMOX_V52.movsAlm().filter((m) => m.itemId === id); let s = 0; const lin = L.map((m) => { s = Math.round((s + m.q) * 1000) / 1000; return { rot: m.rot, q: m.q, saldo: s, data: m.data }; }); return { n: L.length, fim: s, rots: [...new Set(L.map((x) => x.rot))].sort(), ordem: L.every((x, k) => k === 0 || L[k - 1].data <= x.data) }; }, D.oleo);
  ok(extr.fim === 25 && extr.ordem, `o extrato do óleo soma exatamente o saldo (25) e vem em ordem de data (${extr.n} linhas)`);
  ok(['Devolução', 'Entrada (compra)', 'Entrada sem compra', 'Saída (requisição)', 'Saída por ajuste'].every((r) => extr.rots.includes(r)), 'o extrato nomeia cada tipo de movimento: ' + extr.rots.join(', '));
  const sumTodos = await E(() => { const L = ALMOX_V52.movsAlm(); const por = {}; L.forEach((m) => { por[m.itemId] = (por[m.itemId] || 0) + m.q; }); return DATA.almItens.every((i) => Math.abs((por[i.id] || 0) - ALMOX_V52.estI(i.id).saldo) < 1e-6); });
  ok(sumTodos, 'para TODOS os produtos, a soma do extrato é igual ao saldo');
  await E((id) => ALMOX_V52.verMov(id), D.oleo); await page.waitForSelector('[data-mvexp]', { state: 'attached', timeout: 8000 }); await page.waitForTimeout(300);
  ok(/Óleo teste/.test(await page.innerText('#svCorpo')), 'a tela Movimentações abre filtrada no produto escolhido');

  titulo('12. Inventário e divergências');
  await E(async ({ d }) => { await gravar('almInventarios', { id: 'inv1', jbt: 'inventario', data: d, responsavel: 'Pessoa Teste', categoria: '', status: 'aberto', contagens: {}, criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null); }, { d: D.hoje });
  await espera(() => DATA.almInventarios.length === 1);
  const sOleo = (await saldoDe(D.oleo)).saldo, sPar = (await saldoDe(D.par)).saldo;
  await E(async ({ oleo, par, luva }) => { await ALMOX_V52.contagem.salvar(DATA.almInventarios[0], { [oleo]: 24, [par]: 199, [luva]: 17 }); }, { oleo: D.oleo, par: D.par, luva: D.luva });
  const dif = await E(() => { const v = DATA.almInventarios[0]; const r = ALMOX_V52.contagem.difs(v, v.contagens); return { n: r.difs.map((x) => ({ nome: x.i.nome, d: x.d })), contados: r.contados, valor: r.valor }; });
  ok(dif.contados === 3 && dif.n.length === 1 && dif.n[0].nome === 'Óleo teste' && dif.n[0].d === -1, `a contagem mostra a divergência: contou 24 e o sistema tem ${sOleo}: diferença −1 (só o óleo diverge)`);
  ok(perto(dif.valor, -1 * (await saldoDe(D.oleo)).cm), 'o valor da divergência = diferença × custo médio');
  ok((await E(() => DATA.almAjustes.filter((x) => x.inventarioId).length)) === 0, 'salvar a contagem NÃO lança ajuste (só o fechamento lança)');
  await E(async () => { await ALMOX_V52.contagem.fechar(DATA.almInventarios[0], {}); });
  await espera(() => DATA.almInventarios[0].status === 'fechado');
  const fx = await E(() => ({ aj: DATA.almAjustes.filter((x) => x.inventarioId === 'inv1').map((x) => ({ tipo: x.tipo, qtd: x.qtd, motivo: x.motivo })), res: DATA.almInventarios[0].resultado }));
  ok(fx.aj.length === 1 && fx.aj[0].tipo === 'saida' && fx.aj[0].qtd === 1 && /^Inventário de /.test(fx.aj[0].motivo) && fx.res.ajustes === 1, 'fechar a contagem lança 1 ajuste de saída de 1 litro com o motivo "Inventário de <data>"');
  ok((await saldoDe(D.oleo)).saldo === 24, 'depois de fechar, o saldo do óleo é o contado: 24');
  await E(async () => { await ALMOX_V52.contagem.fechar(DATA.almInventarios[0], {}).catch((e) => { window.__errFech = e.message; }); });
  ok(await E(() => DATA.almAjustes.filter((x) => x.inventarioId === 'inv1').length) === 1 || /fechada/.test(await E(() => window.__errFech || '')), 'fechar de novo não repete o ajuste (nada em dobro)');
  const abre = await E(async () => { try { await ALMOX_V52.contagem.salvar(DATA.almInventarios[0], { x: 1 }); return 'salvou'; } catch (e) { return e.message; } });
  ok(/já foi fechada/.test(abre), 'não dá para mexer numa contagem já fechada');
  const neg = await E(async () => { await gravar('almInventarios', { id: 'inv2', jbt: 'inventario', data: hoje(), responsavel: 'P', categoria: '', status: 'aberto', contagens: {}, criadoEm: new Date().toISOString() }, null); try { await ALMOX_V52.contagem.fechar(DATA.almInventarios.find((x) => x.id === 'inv2'), { [DATA.almItens[0].id]: -3 }); return 'fechou'; } catch (e) { return e.message; } });
  ok(/negativa/i.test(neg), 'contagem negativa não vale');
  conhecido(await E(() => { const a = DATA.almAjustes.find((x) => x.inventarioId === 'inv1'); return a.data === DATA.almInventarios[0].data; }), 'o ajuste do inventário leva a DATA DO INVENTÁRIO (não a do dia em que foi fechado): sabido, pode distorcer o custo médio de datas passadas');

  titulo('16. Relatórios, telas e exportações');
  const rotas = ['#/setor-almox', '#/almProdutos', '#/almCozinha', '#/almLimpeza', '#/almEntradas', '#/almSaidas', '#/almReqSemana', '#/almEstoque', '#/almMov', '#/almRel', '#/almRelES', '#/almEpis', '#/almEmprestimos', '#/almInventarios', '#/almFuncionarios', '#/almGrupos', '#/almFornecedores', '#/almItens', '#/almAjustes', '#/almPagar'];
  const erros0 = erros.length;
  const vazias = [];
  for (const r of rotas) { await ir(r); await page.waitForTimeout(250); const t = await page.evaluate(() => (document.querySelector('#svCorpo') || document.querySelector('main') || document.body).innerText.length); if (t < 20) vazias.push(r); }
  ok(vazias.length === 0, `as ${rotas.length} telas do Almoxarifado abrem com conteúdo${vazias.length ? ' (vazias: ' + vazias.join(', ') + ')' : ''}`);
  ok(erros.length === erros0, 'abrir as telas não gera erro de JavaScript');
  await ir('#/almMov'); await page.waitForSelector('[data-mvexp]', { state: 'attached', timeout: 8000 }); await E(() => document.querySelector('[data-mvexp]').click()); await page.waitForTimeout(300);
  const menu = await page.evaluate(() => document.body.innerText);
  ok(/Visualizar/.test(menu) && /Exportar PDF/.test(menu) && /Exportar Excel/.test(menu), 'Movimentações oferece Visualizar, Exportar PDF e Exportar Excel');
  await page.keyboard.press('Escape'); await fecharVeus();
  await ir('#/almEstoque', '#svCorpo');
  const est = await page.innerText('#svCorpo');
  ok(/Óleo teste/.test(est) && /Parafuso teste/.test(est), 'Saldo em tabela lista os produtos com o saldo');
  /* relatório do estoque a imprimir (Estoque / Produtos) */
  await ir('#/almProdutos', '#prImp'); await page.click('#prImp'); await page.waitForTimeout(400);
  const gerar = page.locator('.veu button', { hasText: 'Gerar relatório' }); if (await gerar.count()) await gerar.last().click(); await page.waitForTimeout(700);
  ok(/POSIÇÃO DO ESTOQUE|LANÇAMENTOS DO ESTOQUE/i.test(await page.evaluate(() => document.body.innerText)), 'o relatório do estoque para imprimir abre');
  await ir('#/almRelES', '#svCorpo');
  await foto('16-relatorio');

  titulo('18. Permissões (o que cada perfil vê e faz na tela)');
  const perm = await E(() => {
    const rotas = ['almItens', 'almEntrada', 'almEntradas', 'almSaida', 'almSaidas', 'almAjustes', 'almEpis', 'almEmprestimos', 'almInventarios', 'almFornecedores', 'almProdutos', 'almCozinha', 'almLimpeza', 'almDevolucoes', 'almGrupos', 'almFuncionarios', 'almRel', 'almMov', 'almEstoque'];
    const papeis = ['admin', 'gerente', 'estoquista', 'financeiro', 'vendedor', 'consulta', 'rh'];
    const salvo = APP.papel; const r = {};
    papeis.forEach((p) => { APP.papel = p; r[p] = rotas.map((m) => (pode(m, 'v') ? 'v' : '-') + (pode(m, 'e') ? 'e' : '-')); });
    APP.papel = salvo; return { rotas, r };
  });
  const lin = (p) => perm.r[p].join(' ');
  const soLeitura = (m) => /^(almRel|almMov|almEstoque)$/.test(m);
  ok(['admin', 'gerente', 'estoquista'].every((p) => perm.r[p].every((x, k) => x[0] === 'v' && (soLeitura(perm.rotas[k]) ? x[1] === '-' : x[1] === 'e'))), 'administrador, gerente e estoquista veem tudo e editam tudo, menos as telas só de consulta (relatórios, movimentações, saldo em tabela)');
  ok(perm.r.financeiro.every((x) => x[0] === 'v' && x[1] === '-'), 'financeiro só vê (não edita nada do almoxarifado)');
  ok(['vendedor', 'consulta', 'rh'].every((p) => perm.r[p].every((x) => x === '--')), 'vendedor, consulta e RH não veem nada do almoxarifado');
  /* a tela de verdade: perfil que só vê não tem botões de lançar */
  await E(() => { APP.papel = 'financeiro'; });
  await ir('#/almProdutos', '#prL');
  const btnFin = await page.evaluate(() => ({ ent: !!document.querySelector('#prEnt'), sai: !!document.querySelector('#prSai'), foto: !!document.querySelector('#prFoto') }));
  ok(!btnFin.ent && !btnFin.sai && !btnFin.foto, `perfil só de leitura (financeiro) não vê os botões de entrada, saída e cadastro por foto (${JSON.stringify(btnFin)})`);
  await ir('#/almSaida/nova');
  ok(/não lança requisições|Seu perfil/i.test(await page.innerText('#svCorpo')) || (await page.locator('#sOk').count()) === 0 || await page.locator('#sOk').isDisabled(), 'perfil de leitura não consegue confirmar uma requisição');
  const barrado = await E(async (id) => { try { await ALMOX_V52.saidaRapida({ setor: 'Teste', itens: [{ itemId: id, qtd: 1 }] }); return 'passou'; } catch (e) { return e.message; } }, D.par);
  ok(/perfil não lança/i.test(barrado), 'a saída rápida também é barrada para quem só lê');
  const barrado2 = await E(async () => { try { await ALMOX_V52.contagem.salvar({ id: 'x', status: 'aberto' }, { a: 1 }); return 'passou'; } catch (e) { return e.message; } });
  ok(/perfil não faz contagem/i.test(barrado2), 'a contagem do estoque é barrada para quem só lê');
  await E(() => { APP.papel = 'estoquista'; });
  await ir('#/almProdutos', '#prL');
  ok(await page.locator('#prEnt').count() === 1 && await page.locator('#prSai').count() === 1, 'estoquista vê os botões de entrada e saída');
  await E(() => { APP.papel = 'admin'; });
  nota('na tela, "editar" e "excluir" são a mesma permissão (e): o banco separa criar, editar e excluir por usuário. Quem pode editar vê o botão Excluir mesmo sem poder excluir no banco');

  /* tudo gravado chegou ao banco simulado */
  await page.waitForFunction(() => APP.central.estado().pendentes === 0, null, { timeout: 15000 }).catch(() => {});
  const bd = await E(() => { const t = {}; window.__srv.estado.docs.forEach((d, k) => { if (k.startsWith('alm/')) { const s = JSON.stringify(d.dados); for (const j of ['item', 'entrada', 'saida', 'ajuste', 'devolucao', 'epi', 'emprestimo', 'inventario', 'fornecedor', 'func']) t[j] = (t[j] || 0) + (s.split('"jbt":"' + j + '"').length - 1); } }); return t; });
  ok(bd.item >= 7 && bd.entrada >= 5 && bd.saida >= 2 && bd.epi === 1 && bd.emprestimo === 3 && bd.inventario === 2 && bd.fornecedor === 2, 'o banco central recebeu os registros: ' + JSON.stringify(bd));
  await ctx.close();
} catch (e) { ok(false, 'erro no roteiro (parte A): ' + (e && e.stack || e.message)); }

/* ====================================================================================================
   PARTE B: dois aparelhos ao mesmo tempo, no MESMO banco simulado (o banco fica aqui no Node; cada página fala com ele
   por uma ponte). Mostra o que o banco faz hoje quando duas pessoas mexem juntas. O banco de verdade tem a mesma regra:
   cada gravação trava o bloco do mês, junta registro por registro e quem grava por último vale (ver relatório do Agente 10).
   ==================================================================================================== */
try {
  titulo('17. Operações simultâneas (dois aparelhos, mesmo banco)');
  const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  const isoLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const hojeN = isoLocal(new Date());
  const chaveDe = (data, id) => data.slice(0, 7) + '-s' + (hashTxt(id) % 6);
  /* JB_BANCO_DE_ANTES=1: o banco simulado volta à regra de antes da jbcore 10 (só para provar que o roteiro pega o defeito) */
  const srv = criarServidorFalso(Object.assign({ admins: ['u_A', 'u_B'] }, process.env.JB_BANCO_DE_ANTES === '1' ? { emBlocos: [] } : {}));
  const semear = (regs) => { const g = {}; regs.forEach((r) => { const k = chaveDe(r.data, r.id); (g[k] = g[k] || { chave: k, items: {} }).items[r.id] = r; }); Object.entries(g).forEach(([k, d]) => srv.estado.gravarDireto('alm', k, d)); };
  ['u_A', 'u_B'].forEach((u) => srv.estado.gravarDireto('acesso', u, { id: u, nome: 'Usuário ' + u, papel: 'admin', ativo: true }));
  const T0 = '2026-11-01T09:00:00.000Z';
  semear([
    { id: 'sim_item', jbt: 'item', codigo: 'PEC-901', nome: 'Peça simultânea teste', categoria: 'Peças e manutenção', unidade: 'unidade', ativo: true, foto: FOTO, data: hojeN, criadoEm: T0, criadoPor: 'u_A' },
    { id: 'sim_forn', jbt: 'fornecedor', nome: 'Fornecedor simultâneo', ativo: true, tel: '111', cidade: '', data: hojeN, criadoEm: T0, criadoPor: 'u_A' },
    { id: 'sim_ent', jbt: 'entrada', data: hojeN, fornecedorId: 'sim_forn', nota: 'S1', itens: [{ itemId: 'sim_item', qtd: 10, preco: 5 }], frete: 0, total: 50, forma: 'prazo', parcelas: [], finTitulos: [], criadoEm: T0, criadoPor: 'u_A' },
  ]);
  /* a ponte: todas as chamadas dos dois aparelhos passam por aqui; "barreira" segura a leitura de um bloco até os dois chegarem */
  const decodificar = (q) => [...String(q || '').matchAll(/convert_from\(decode\('([A-Za-z0-9+/=]*)','base64'\),'UTF8'\)/g)].map((m) => Buffer.from(m[1], 'base64').toString('utf8'));
  const barreira = { chave: null, n: 0, soltar: null, espera: null };
  const armar = (chave) => { barreira.chave = chave; barreira.n = 0; barreira.porTempo = false; barreira.espera = new Promise((r) => { barreira.soltar = r; setTimeout(() => { if (barreira.n < 2) barreira.porTempo = true; r(); }, 5000); }); };
  const ponte = async (c) => c.exposeBinding('__srvCall', async (_src, s, f, e) => {
    const q = (e && e.query) || '';
    if (barreira.chave && /from public\.docs d where d\.colecao = /.test(q)) { const [col, id] = decodificar(q); if (col === 'alm' && id === barreira.chave) { barreira.n++; if (barreira.n >= 2) barreira.soltar(); await barreira.espera; } }
    try { return { r: await srv.mcp.callTool(s, f, e) }; } catch (err) { return { err: { message: err.message, code: err.code, retryable: err.retryable } }; }
  });
  const ctxA = await browser.newContext({ viewport: { width: 1100, height: 800 } }), ctxB = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  for (const c of [ctxA, ctxB]) { await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); await ponte(c); }
  const A = await abrir(ctxA, { uid: 'u_A', admins: ['u_A', 'u_B'], via: true });
  const B = await abrir(ctxB, { uid: 'u_B', admins: ['u_A', 'u_B'], via: true });
  const pronto = (pg) => pg.waitForFunction(() => DATA.almItens.length === 1 && DATA.almEntradas.length === 1 && DATA.almFornecedores.length === 1, null, { timeout: 15000 });
  await pronto(A); await pronto(B);
  ok(await A.evaluate(() => ALMOX_V52.estI('sim_item').saldo) === 10 && await B.evaluate(() => ALMOX_V52.estI('sim_item').saldo) === 10, 'os dois aparelhos abriram e leram o mesmo estoque do banco: 10 unidades');
  const itensDo = (chave) => { const d = srv.estado.docs.get('alm/' + chave); return d ? d.dados.items : {}; };
  const esperarServidor = async (fn, t = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < t) { if (fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

  /* (a) duas pessoas gravam registros DIFERENTES do mesmo bloco do mês: os dois ficam */
  const novoNoBloco = (chave, pref) => { for (let k = 1; k < 500; k++) { const id = pref + k; if (chaveDe(hojeN, id) === chave) return id; } return null; };
  const chaveF = chaveDe(hojeN, 'sim_forn');
  const idA = novoNoBloco(chaveF, 'fa'), idB = novoNoBloco(chaveF, 'fb');
  const grvForn = (pg, id, nome) => pg.evaluate(async ({ id, nome }) => { await gravar('almFornecedores', { id, jbt: 'fornecedor', nome, ativo: true, criadoEm: new Date().toISOString(), criadoPor: APP.uid }, null); return true; }, { id, nome });
  await Promise.all([grvForn(A, idA, 'Fornecedor da pessoa A'), grvForn(B, idB, 'Fornecedor da pessoa B')]);
  await esperarServidor(() => itensDo(chaveF)[idA] && itensDo(chaveF)[idB]);
  ok(!!itensDo(chaveF)[idA] && !!itensDo(chaveF)[idB], 'duas pessoas gravando ao mesmo tempo registros DIFERENTES do mesmo bloco do mês: os dois ficam no banco (o banco junta registro por registro)');

  /* (b) e (c) duas saídas do MESMO produto ao mesmo tempo: cada aparelho vê 10 e tira 7 */
  const saida = (pg, nome) => pg.evaluate(async (nome) => { try { const r = await ALMOX_V52.saidaRapida({ setor: 'Oficina', solicitante: nome, itens: [{ itemId: 'sim_item', qtd: 7 }] }); return { numero: r.numero, id: r.id }; } catch (e) { return { erro: e.message }; } }, nome);
  const [sa, sb] = await Promise.all([saida(A, 'Pessoa A'), saida(B, 'Pessoa B')]);
  ok(!sa.erro && !sb.erro, `as duas saídas de 7 unidades (com 10 no estoque) foram aceitas, cada aparelho conferiu só o que ele via (${JSON.stringify([sa.erro, sb.erro])})`);
  await A.reload(); await A.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.almSaidas.length === 2, null, { timeout: 20000 });
  const fim = await A.evaluate(() => ({ saldo: ALMOX_V52.estI('sim_item').saldo, nums: DATA.almSaidas.map((s) => s.numero).sort() }));
  conhecido(fim.saldo === -4, `o estoque ficou NEGATIVO (${fim.saldo}): a conferência de saldo é só na tela e o banco não recusa (o banco tem um controle de versão por produto, mas a saída do almoxarifado não o usa)`);
  conhecido(fim.nums[0] === fim.nums[1], `as duas requisições saíram com o MESMO número (${fim.nums.join(' e ')}): a reserva de número não existe neste ambiente e cai no "maior número + 1"`);

  /* (d) edição antiga: a pessoa B abriu o fornecedor antes, a pessoa A salvou o telefone, e B salva a cidade com a cópia antiga */
  const velho = await B.evaluate(() => JSON.parse(JSON.stringify(DATA.almFornecedores.find((x) => x.id === 'sim_forn'))));
  await A.evaluate(async () => { const f = JSON.parse(JSON.stringify(DATA.almFornecedores.find((x) => x.id === 'sim_forn'))); await gravar('almFornecedores', { ...f, tel: '222' }, f); });
  await esperarServidor(() => itensDo(chaveF)['sim_forn'] && itensDo(chaveF)['sim_forn'].tel === '222');
  await B.evaluate(async (velho) => { await gravar('almFornecedores', { ...velho, cidade: 'Teresina' }, velho); }, velho);
  await esperarServidor(() => itensDo(chaveF)['sim_forn'] && itensDo(chaveF)['sim_forn'].cidade === 'Teresina');
  const f2 = itensDo(chaveF)['sim_forn'];
  ok(f2.cidade === 'Teresina', 'a alteração da pessoa B (cidade) entrou');
  conhecido(f2.tel === '111', `a alteração da pessoa A (telefone 222) foi DESFEITA sem aviso: a tela grava o registro inteiro com a cópia antiga (telefone voltou a ${f2.tel})`);

  /* (e) primeira gravação de um mês novo: os dois tentam criar o bloco ao mesmo tempo */
  const mesNovo = '2026-03-10';
  const chaveN = chaveDe(mesNovo, 'zz1');
  const idN1 = novoNoBloco2(chaveN, 'ma'), idN2 = novoNoBloco2(chaveN, 'mb');
  function novoNoBloco2(chave, pref) { for (let k = 1; k < 800; k++) { const id = pref + k; if (chaveDe(mesNovo, id) === chave) return id; } return null; }
  armar(chaveN);
  const grvMes = (pg, id, nome) => pg.evaluate(async ({ id, nome, d }) => { try { await gravar('almFornecedores', { id, jbt: 'fornecedor', nome, ativo: true, data: d, criadoEm: new Date().toISOString(), criadoPor: APP.uid }, null); return 'ok'; } catch (e) { return 'erro: ' + e.message; } }, { id, nome, d: mesNovo });
  const [ra, rb] = await Promise.all([grvMes(A, idN1, 'Mês novo A'), grvMes(B, idN2, 'Mês novo B')]);
  await esperarServidor(() => [idN1, idN2].every((i) => itensDo(chaveN)[i]), 3000);
  await new Promise((r) => setTimeout(r, 600));
  const novos = itensDo(chaveN);
  const quantos = [idN1, idN2].filter((i) => novos[i]).length;
  ok(barreira.n >= 2 && !barreira.porTempo, `os dois aparelhos chegaram JUNTOS à criação do bloco: cada um leu o banco, viu que o bloco não existia e só então os dois criaram (leituras do bloco: ${barreira.n}; liberado por tempo: ${barreira.porTempo ? 'sim' : 'não'})`);
  /* V308 (jbcore 10): até 22/12/2026 só um dos dois registros sobrevivia (quem gravava depois reescrevia o bloco inteiro).
     Agora o banco junta os dois quando quem grava não conhecia o bloco. Com o banco de antes esta conferência falha
     (JB_BANCO_DE_ANTES=1 roda este roteiro com a regra antiga, para provar que ele enxerga o defeito). */
  ok(quantos === 2 && ra === 'ok' && rb === 'ok', `V308: no PRIMEIRO registro de um mês novo, com os dois aparelhos criando o bloco juntos, os DOIS registros ficam no banco (ficaram ${quantos} de 2; respostas: ${ra}, ${rb})`);
  ok(quantos >= 1, 'pelo menos um dos dois registros do mês novo ficou gravado (nunca o bloco vazio)');
  ok(novos[idN1] && novos[idN1].nome === 'Mês novo A' && novos[idN2] && novos[idN2].nome === 'Mês novo B', 'cada registro ficou como foi digitado, sem misturar um com o outro');
  const docN = srv.estado.docs.get('alm/' + chaveN);
  ok(!!docN && docN.versao === 2 && docN.dados.chave === chaveN, `o bloco ficou um só, com as duas gravações (versão ${docN && docN.versao})`);
  /* cada aparelho passa a enxergar o registro do outro sem precisar fechar e abrir o sistema */
  const veDois = (pg) => pg.evaluate(async ({ ids }) => {
    try { JB_CORE_PONTE.api.sincronizar(); } catch (e) {}
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) { const l = (DATA.almFornecedores || []).map((x) => x.id); if (ids.every((i) => l.includes(i))) return true; await new Promise((r) => setTimeout(r, 150)); }
    return (DATA.almFornecedores || []).map((x) => x.id).filter((i) => ids.includes(i)).join(',') || 'nenhum';
  }, { ids: [idN1, idN2] });
  const [va, vb] = [await veDois(A), await veDois(B)];
  ok(va === true && vb === true, `os dois aparelhos mostram os dois registros do mês novo sem recarregar a página (A: ${va}; B: ${vb})`);
  const estA = await A.evaluate(() => APP.central.estado()), estB = await B.evaluate(() => APP.central.estado());
  ok(estA.pendentes === 0 && estB.pendentes === 0 && estA.falhas.length === 0 && estB.falhas.length === 0, `nenhuma gravação ficou presa nem deu erro nos aparelhos (pendentes ${estA.pendentes}/${estB.pendentes}; falhas ${estA.falhas.length}/${estB.falhas.length})`);
  await ctxA.close(); await ctxB.close();
} catch (e) { ok(false, 'erro no roteiro (parte B): ' + (e && e.stack || e.message)); }


const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas${avisos ? `, ${avisos} aviso(s) de comportamento que mudou` : ''}.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
