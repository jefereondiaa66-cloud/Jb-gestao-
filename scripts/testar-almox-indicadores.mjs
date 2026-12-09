#!/usr/bin/env node
// Auditoria das ligações e dos indicadores do Almoxarifado (V216, 08/12/2026, pedido do Jeferson), no navegador,
// com o banco central simulado e só dados de exemplo. O teste faz as operações do dia a dia (compra com boleto no
// Estoque/Produtos e na Cozinha, entrada sem compra, saída, EPI) e depois CONFERE, com uma conta feita à parte no
// próprio teste (sem usar as funções do programa), se estes números batem com o que o programa mostra:
//   · saldo, custo médio e valor de cada item;  · cartões do Início (Compras de hoje, Saídas de hoje, Estoque do
//   almoxarifado/cozinha/limpeza, Entradas do mês, Contas a pagar, Abaixo do mínimo);  · ligação compra → conta a pagar
//   (parcelas somam o total da compra);  · entrada sem compra não vira compra nem boleto;  · produto sem preço fica "sem valor".
// Não muda nenhuma tela: só lê. Uso: node scripts/construir.mjs && node scripts/testar-almox-indicadores.mjs [pasta]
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


/* a conta feita à parte: lê só os registros (nada do cálculo do programa) */
const conta = () => page.evaluate(() => {
  const R = {}; const g = (id) => R[id] || (R[id] = { eq: 0, ev: 0, eqc: 0, s: 0, aj: 0, ep: 0 });
  for (const e of DATA.almEntradas) {
    const ls = (e.itens || []).filter((l) => l && l.itemId); const base = ls.reduce((a, l) => a + (+l.qtd || 0) * (+l.preco || 0), 0); const fr = +e.frete || 0; const qt = ls.reduce((a, l) => a + (+l.qtd || 0), 0);
    for (const l of ls) { const o = g(l.itemId), q = +l.qtd || 0, v = q * (+l.preco || 0); o.eq += q;
      if (l.preco === '' || l.preco == null) continue; o.eqc += q; o.ev += v + (fr ? (base > 0 ? fr * v / base : (qt > 0 ? fr * q / qt : 0)) : 0); }
  }
  for (const s of DATA.almSaidas) for (const l of (s.itens || [])) if (l && l.itemId) g(l.itemId).s += +l.qtd || 0;
  for (const a of DATA.almAjustes) if (a.itemId) g(a.itemId).aj += (a.tipo === 'saida' ? -1 : 1) * (+a.qtd || 0);
  for (const x of DATA.almEpis) if (x.itemId) g(x.itemId).ep += +x.qtd || 0;
  const out = {};
  for (const i of DATA.almItens) { const o = g(i.id); const saldo = Math.round((o.eq - o.s + o.aj - o.ep) * 1000) / 1000; const cm = o.eqc > 0 ? o.ev / o.eqc : (+i.custoRef || 0);
    out[i.id] = { nome: i.nome, cat: i.categoria, saldo, cm, valor: Math.round(Math.max(0, saldo) * cm * 100) / 100, minimo: i.minimo === '' || i.minimo == null ? null : +i.minimo }; }
  return out; });
const kpi = (rot) => page.evaluate((r) => { const k = [...document.querySelectorAll('.hero .kpi')].find((x) => (x.querySelector('.l') || {}).textContent && x.querySelector('.l').textContent.trim().startsWith(r)); return k ? { v: k.querySelector('.v').textContent.trim(), sub: ((k.querySelector('.delta') || {}).textContent || '').trim() } : null; }, rot);
const moeda = (n) => page.evaluate((n) => fMoeda(n), n);
const proxN = (a, b) => Math.abs(a - b) < 0.006;
try {
  // 0. dados de exemplo
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    await mk({ nome: 'Parafuso M8', categoria: 'Peças e manutenção', unidade: 'unidade', minimo: 90 });
    await mk({ nome: 'Arroz 5 kg', categoria: 'Cozinha', unidade: 'unidade', minimo: 4 });
    await mk({ nome: 'Detergente 500 ml', categoria: 'Limpeza', unidade: 'unidade', minimo: 20 });
    await mk({ nome: 'Luva de raspa', categoria: 'EPI', unidade: 'par' });
    await mk({ nome: 'Graxa para rolamento', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fx1', nome: 'Casa de Peças Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almFornecedores', { id: 'fx2', nome: 'Mercado Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 5 && DATA.almFornecedores.length === 2, null, { timeout: 10000 });
  const hojeIso = await page.evaluate(() => hoje());
  const idDe = (nome) => page.evaluate((n) => DATA.almItens.find((x) => x.nome === n).id, nome);
  const idParaf = await idDe('Parafuso M8'), idArroz = await idDe('Arroz 5 kg'), idDet = await idDe('Detergente 500 ml'), idLuva = await idDe('Luva de raspa'), idOleo = await idDe('Graxa para rolamento');
  const venc = await page.evaluate(() => addDias(hoje(), 30));

  // 1. compra com boleto pelo Estoque / Produtos: 100 parafusos a R$ 0,50, duas parcelas
  await ir('#/almProdutos', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  const mp = await marcar('parafuso', 100); await page.fill(`[data-pp="${mp}"]`, '0.5');
  await page.selectOption('#lpForn', 'fx1'); await page.fill('#lpNota', '1001'); await page.fill('#lpNP', '2'); await page.fill('#lpV1', venc); await page.fill('#lpQuem', 'Paulo');
  await okModal(); await confirmarDlg(); await page.waitForFunction(() => DATA.almEntradas.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  // 2. compra com boleto pela Cozinha: 10 pacotes de arroz a R$ 30, uma parcela
  await ir('#/almCozinha', '#prEnt'); await page.click('#prEnt'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  const ma = await marcar('arroz', 10); await page.fill(`[data-pp="${ma}"]`, '30');
  await page.selectOption('#lpForn', 'fx2'); await page.fill('#lpNota', '2002'); await page.fill('#lpV1', venc); await page.fill('#lpQuem', 'Paulo');
  await okModal(); await confirmarDlg(); await page.waitForFunction(() => DATA.almEntradas.length === 2, null, { timeout: 10000 }); await fecharComprovante();
  await page.waitForFunction(() => DATA.fTitulos.length >= 3, null, { timeout: 10000 }).catch(() => {});
  // 3. entrada sem compra: 20 unidades de graxa (saldo inicial, sem preço)
  await ir('#/almSemCompra', '.als-ops'); await page.click('.als-ops [data-lanc]'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
  await marcar('graxa', 20); await okModal(); await page.waitForFunction(() => DATA.almAjustes.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  // 4. o resto entra direto nos registros (o caminho de gravação é o mesmo): luvas e detergente comprados, uma saída de 30 parafusos e 2 pares de luva entregues
  await page.evaluate(async ([luva, det, paraf, hoje]) => {
    await gravar('almEntradas', { id: 'e_extra', data: hoje, fornecedorId: 'fx1', nota: '3003', itens: [{ itemId: luva, qtd: 6, preco: 20 }, { itemId: det, qtd: 12, preco: 2.5 }], frete: 15, total: 165, forma: 'vista', parcelas: [], finTitulos: [], criadoEm: new Date().toISOString() }, null);
    await gravar('almSaidas', { id: 's1', numero: 1, data: hoje, setor: 'Produção', solicitante: 'Funcionário Exemplo 1', finalidade: 'Manutenção', itens: [{ itemId: paraf, qtd: 30 }], criadoEm: new Date().toISOString() }, null);
    await gravar('almEpis', { id: 'ep1', data: hoje, itemId: luva, funcId: 'f1', qtd: 2, motivo: 'Troca', criadoEm: new Date().toISOString() }, null);
  }, [idLuva, idDet, idParaf, hojeIso]);
  await page.waitForFunction(() => DATA.almEntradas.length === 3 && DATA.almSaidas.length === 1 && DATA.almEpis.length === 1, null, { timeout: 10000 });
  await page.waitForTimeout(500);

  // A. saldo, custo médio e valor de cada item: o programa x a conta do teste
  const C = await conta();
  const P = await page.evaluate(() => Object.fromEntries(DATA.almItens.map((i) => { const e = ALMOX_V52.estI(i.id); return [i.id, { saldo: e.saldo, cm: e.cm, valor: e.valor }]; })));
  for (const [id, c] of Object.entries(C)) ok(proxN(P[id].saldo, c.saldo) && proxN(P[id].cm, c.cm) && proxN(P[id].valor, c.valor), `${c.nome}: saldo ${P[id].saldo} (conta ${c.saldo}), custo médio ${P[id].cm.toFixed(4)} (conta ${c.cm.toFixed(4)}), valor ${P[id].valor} (conta ${c.valor})`);
  ok(C[idParaf].saldo === 70 && C[idArroz].saldo === 10 && C[idDet].saldo === 12 && C[idLuva].saldo === 4 && C[idOleo].saldo === 20, 'saldos esperados: parafuso 70 (100 − 30), arroz 10, detergente 12, luva 4 (6 − 2), graxa 20');

  // B. cartões do Início x conta do teste
  await ir('#/setor-almox', '.hero .kpi');
  const somaCat = (f) => Object.values(C).filter(f).reduce((a, x) => a + x.valor, 0);
  const ent = await page.evaluate(() => DATA.almEntradas.map((e) => ({ total: +e.total, data: e.data, fin: e.finTitulos || [] })));
  const compH = ent.filter((e) => e.data === hojeIso).reduce((a, e) => a + e.total, 0);
  const mes = hojeIso.slice(0, 7); const compM = ent.filter((e) => String(e.data).startsWith(mes)).reduce((a, e) => a + e.total, 0);
  const abertos = await page.evaluate(() => { const ids = new Set(DATA.almEntradas.flatMap((e) => e.finTitulos || [])); return DATA.fTitulos.filter((t) => ids.has(t.id) && !t.cancelado).reduce((a, t) => a + Math.max(0, (+t.valor || 0) - (t.pagamentos || []).filter((p) => !p.estornado).reduce((b, p) => b + (+p.valor || 0), 0)), 0); });
  const cmM = (id) => C[id].cm; const saiH = 30 * cmM(idParaf) + 2 * cmM(idLuva);
  const aMin = Object.values(C).filter((c) => c.minimo != null && c.saldo < c.minimo).length;
  const k = { comp: await kpi('Compras de hoje'), sai: await kpi('Saídas de hoje'), alm: await kpi('Estoque do almoxarifado'), coz: await kpi('Estoque da cozinha'), lim: await kpi('Estoque da limpeza'), entM: await kpi('Entradas em'), cp: await kpi('Contas a pagar'), min: await kpi('Abaixo do mínimo') };
  ok(k.comp && k.comp.v === await moeda(compH) && /3 compras/.test(k.comp.sub), `Compras de hoje: ${k.comp && k.comp.v} (conta: ${await moeda(compH)}, 3 compras) — só compras; a entrada sem compra não entra`);
  ok(k.sai && k.sai.v === await moeda(saiH), `Saídas de hoje: ${k.sai && k.sai.v} (conta: ${await moeda(saiH)} = 30 parafusos + 2 luvas ao custo médio)`);
  ok(k.alm && k.alm.v === await moeda(somaCat((c) => c.cat !== 'Cozinha' && c.cat !== 'Limpeza')), `Estoque do almoxarifado: ${k.alm && k.alm.v} (conta: ${await moeda(somaCat((c) => c.cat !== 'Cozinha' && c.cat !== 'Limpeza'))})`);
  ok(k.coz && k.coz.v === await moeda(somaCat((c) => c.cat === 'Cozinha')), `Estoque da cozinha: ${k.coz && k.coz.v} (conta: ${await moeda(somaCat((c) => c.cat === 'Cozinha'))})`);
  ok(k.lim && k.lim.v === await moeda(somaCat((c) => c.cat === 'Limpeza')), `Estoque da limpeza: ${k.lim && k.lim.v} (conta: ${await moeda(somaCat((c) => c.cat === 'Limpeza'))})`);
  ok(k.entM && k.entM.v === await moeda(compM), `Entradas do mês: ${k.entM && k.entM.v} (conta: ${await moeda(compM)})`);
  ok(k.cp && k.cp.v === await moeda(abertos), `Contas a pagar: ${k.cp && k.cp.v} (conta: ${await moeda(abertos)} em aberto nos boletos ligados às compras)`);
  ok(k.min && +k.min.v === aMin, `Abaixo do mínimo: ${k.min && k.min.v} (conta: ${aMin}: parafuso 70 < 90, detergente 12 < 20)`);

  // C. ligação compra → conta a pagar
  const lig = await page.evaluate(() => DATA.almEntradas.filter((e) => e.id !== 'e_extra').map((e) => { const ts = (e.finTitulos || []).map((id) => DATA.fTitulos.find((t) => t.id === id)).filter(Boolean); return { nota: e.nota, total: +e.total, nT: ts.length, soma: Math.round(ts.reduce((a, t) => a + (+t.valor || 0), 0) * 100) / 100, st: ALMOX_V52.finDe(e).st }; }));
  ok(lig.length === 2 && lig.every((x) => x.nT >= 1 && proxN(x.soma, x.total)), 'cada compra feita pela janela tem boleto(s) e as parcelas somam o total da compra: ' + lig.map((x) => `nota ${x.nota}: ${x.nT} parcela(s), ${x.soma} de ${x.total}`).join(' · '));
  ok(lig.find((x) => x.nota === '1001').nT === 2 && lig.find((x) => x.nota === '2002').nT === 1, 'as duas parcelas do parafuso e a parcela única do arroz');
  ok(await page.evaluate(() => DATA.almAjustes.length === 1 && DATA.almEntradas.every((e) => e.nota !== undefined) && DATA.almEntradas.length === 3 && DATA.fTitulos.length === 3), 'a entrada sem compra virou só um ajuste: nenhuma compra a mais e nenhum boleto a mais');
  ok(await page.evaluate(([oleo]) => ALM_V146.semValorI(DATA.almItens.find((i) => i.id === oleo)) === true, [idOleo]), 'graxa que entrou sem preço fica “sem valor” (e o parafuso, que tem preço, não)');
  ok(await page.evaluate(([paraf]) => ALM_V146.semValorI(DATA.almItens.find((i) => i.id === paraf)) === false, [idParaf]), 'produto com preço não é “sem valor”');

  // D. as telas de ver o estoque mostram o mesmo saldo (só leitura)
  for (const [rota, nome, id] of [['#/almProdutos', 'Parafuso M8', idParaf], ['#/almCozinha', 'Arroz 5 kg', idArroz], ['#/almLimpeza', 'Detergente 500 ml', idDet]]) {
    await ir(rota, '#prEnt'); await page.waitForTimeout(300);
    const linha = await page.evaluate(([n]) => { const t = (document.querySelector('#svCorpo') || document.body).innerText; const i = t.indexOf(n); return i < 0 ? '' : t.slice(i, i + 160); }, [nome]);
    const q = await page.evaluate((s) => fQtd(s), C[id].saldo);
    ok(linha.includes(String(q)), `${rota}: a linha de ${nome} mostra o saldo ${q}`);
  }
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
