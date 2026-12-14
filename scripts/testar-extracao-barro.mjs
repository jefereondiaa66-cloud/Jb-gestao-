#!/usr/bin/env node
// Teste de ponta a ponta da V221, no navegador, com o programa REAL (saida/claude.html) e o banco central simulado
// (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca nos dados reais da Concretiza.
//  Extração do barro: controle por motorista (ficha com as carradas, toneladas, valor e situação do pagamento) e por máquina
//  (hora-máquina: horas, diesel, custo da hora e custo de cada hora, com aluguel por hora para a máquina arrendada).
//  Pedido do Jeferson (08/12/2026): "cada carrada que eles trouxerem fica no lançamento deles… quantos puxou, item a pagar,
//  custo do abastecimento, quanto custou a hora máquina".
// Uso: node scripts/construir.mjs && node scripts/testar-extracao-barro.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
const [D1, D2] = +hoje.slice(8, 10) >= 3 ? [dia(-2), dia(-1)] : [hoje, hoje];
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const carr = (lid, mot, cac, qtd, valor, forma, tipo) => ({ lid, motoristaId: mot, cacambaId: cac, qtd, valor, ton: 12, motTipo: tipo, forma });
const maq = (mid, loc, op, hi, hf, h, lt, prop, m, d, a) => ({ mid, localId: loc, operador: op, horIni: hi, horFim: hf, horas: h, litrosAuto: false, tanque: false, litros: lt, precoLitro: 6, propriedade: prop, manutHora: m, deprecHora: d, aluguelHora: a });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, moModo: 'hora', moHora: 0, moDiaria: 0,
      maquinas: { l_esc: { manutHora: 10, deprecHora: 5, aluguelHora: 0 }, l_arr: { manutHora: 0, deprecHora: 0, aluguelHora: 120 } }, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', distanciaKm: 6, ativo: true, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Terceiro Teste', tipo: 'Terceirizado', formaPag: 'Por carrada', valorCarrada: 150, pix: 'pix-teste', ativo: true, ...R },
    mt2: { id: 'mt2', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Proprio Teste', tipo: 'Próprio', formaPag: 'Salário fixo', ativo: true, ...R },
    mt3: { id: 'mt3', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Diaria Teste', tipo: 'Terceirizado', formaPag: 'Por diária', valorDiaria: 200, ativo: true, ...R },
    cc1: { id: 'cc1', jbt: 'cacamba', data: '2026-01-02', placa: 'TST1A23', propriedade: 'De terceiro', motoristaId: 'mt1', tonCarrada: 12, ativo: true, ...R } } }],
  ['barro', hoje.slice(0, 7) + '-s0', { chave: hoje.slice(0, 7) + '-s0', items: {
    e1: { id: 'e1', jbt: 'ext', data: D1, jazidaId: 'jz1', responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, outros: [], ...R,
      carradas: [carr('c1', 'mt1', 'cc1', 5, 150, 'Por carrada', 'Terceirizado'), carr('c2', 'mt2', '', 3, 0, 'Salário fixo', 'Próprio')],
      maquinas: [maq('m1', 'l_esc', 'Op Teste', 100, 106, 6, 60, 'Própria', 10, 5, 0)] },
    e2: { id: 'e2', jbt: 'ext', data: D2, jazidaId: 'jz1', responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: { mt3: 200 }, outros: [], ...R,
      carradas: [carr('c3', 'mt1', 'cc1', 4, 150, 'Por carrada', 'Terceirizado'), carr('c4', 'mt3', '', 2, 0, 'Por diária', 'Terceirizado')],
      maquinas: [maq('m2', 'l_arr', 'Op Arr', null, null, 4, 20, 'Arrendada', 0, 0, 120)] } } }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Máquina', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['locais', 'l_arr', { id: 'l_arr', setor: 'combustivel', nome: 'Pa Arrendada Teste', tipo: 'Máquina', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Arrendada' }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const enderecoBase = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0, passou = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (c) passou++; else falhas++; };

async function abrir(dados, largura) {
  const ctx = await browser.newContext({ viewport: { width: largura || 1280, height: 1500 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, dados }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    dados.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, dados });
  await page.goto(enderecoBase + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    const num = (s) => { const m = String(s || '').replace(/\./g, '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };
    window.T = {
      num,
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      ir: async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); },
      kpis: () => Object.fromEntries([...document.querySelectorAll('#svCorpo .hero .kpi')].map((k) => [((k.querySelector('.l') || {}).textContent || '').trim(), { v: ((k.querySelector('.v') || {}).textContent || '').trim(), s: ((k.querySelector('.delta') || {}).textContent || '').trim(), cls: k.className }])),
      kpi: (rot) => { const e = Object.entries(T.kpis()).find(([l]) => l.startsWith(rot)); return e ? e[1] : null; },
      abas: () => [...document.querySelectorAll('#conteudo .sv-abas a span')].map((s) => s.textContent.trim()),
      txt: () => (document.getElementById('svCorpo') || document.body).textContent.replace(/\s+/g, ' '),
      /* itens do histórico do diesel como estão GRAVADOS no banco simulado (não só na tela) */
      gravados: () => { const o = []; __srv.estado.docs.forEach((d) => { if (d.colecao === 'barro') Object.values((d.dados && d.dados.items) || {}).forEach((x) => { if (x && x.jbt === 'dsl') o.push(x); }); }); return o; },
      extGravadas: () => { const o = []; __srv.estado.docs.forEach((d) => { if (d.colecao === 'barro') Object.values((d.dados && d.dados.items) || {}).forEach((x) => { if (x && x.jbt === 'ext') o.push(x); }); }); return o; },
    };
  });
  return { ctx, page, erros };
}
const semErros = (erros) => { const rel = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e)); ok(rel.length === 0, rel.length ? 'erros de JavaScript: ' + rel.slice(0, 3).join(' | ') : 'sem erros de JavaScript'); };
const sim = async (page) => { const b = page.locator('.veu button[data-r="1"]'); let n = 0; while (await b.count() && n++ < 3) { await b.first().click(); await page.waitForTimeout(450); } };
const esp = (page, ms) => page.waitForTimeout(ms || 600);

const linhas = () => [...document.querySelectorAll('#svCorpo tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
const rodape = () => [...document.querySelectorAll('#svCorpo tfoot td')].map((td) => td.textContent.replace(/\s+/g, ' ').trim());
const resumo = () => [...document.querySelectorAll('#svCorpo .resumo > div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim());
const hash = () => location.hash;

try {
  console.log('1. Painel da Extração: atalhos para os controles e a hora-máquina');
  const A = await abrir(docs);
  { const { page, erros } = A;
    const a = await page.evaluate(async () => { await T.ir('#/barroExtracao'); return { k: T.kpis(), txt: T.txt(), abas: T.abas(), links: [...document.querySelectorAll('#svCorpo a')].map((x) => x.getAttribute('href')) }; });
    const hm = Object.entries(a.k).find(([l]) => l.startsWith('Hora-máquina'));
    ok(!!hm, 'cartão "Hora-máquina" no painel');
    ok(hm && /105,00\/h/.test(hm[1].v), `custo de cada hora no mês: diesel + custo da hora ÷ horas = R$ 105,00/h (${hm && hm[1].v})`);
    ok(hm && /10 h/.test(hm[1].s) && /480,00/.test(hm[1].s), `subtítulo com as horas e o diesel (${hm && hm[1].s})`);
    ok(a.links.includes('#/barroMotCtl') && a.links.includes('#/barroMaq'), 'em "Cadastros da extração": Controle dos motoristas e Máquinas e hora-máquina');
    ok(a.abas.includes('Controle dos motoristas') && a.abas.includes('Máquinas e hora-máquina'), `as duas telas também estão nas abas do setor (${a.abas.join(' · ')})`);
    ok(!/Falta cadastrar:[^.]*máquinas/.test(a.txt), 'com a escavadeira cadastrada, não pede máquinas nos primeiros passos');
    ok(a.links.some((h) => /^#\/barroMotCtl\/mt1$/.test(h)), '"A pagar por motorista" abre a ficha do motorista');
    semErros(erros); }

  console.log('2. Controle dos motoristas: quanto cada um puxou e o que falta pagar');
  { const { page, erros } = A;
    const a = await page.evaluate(async (fn) => { await T.ir('#/barroMotCtl'); const f = (0, eval)('(' + fn.l + ')'), r = (0, eval)('(' + fn.r + ')'), s = (0, eval)('(' + fn.s + ')'); return { rows: f(), foot: r(), res: s(), tit: (document.querySelector('#svCorpo h1') || {}).textContent }; }, { l: linhas.toString(), r: rodape.toString(), s: resumo.toString() });
    ok(a.tit === 'Controle dos motoristas', 'a tela abre com o nome certo');
    ok(a.rows.length === 3, `um cartão por motorista (${a.rows.length})`);
    const t1 = a.rows.find((r) => /Terceiro/.test(r[0])), t2 = a.rows.find((r) => /Proprio/.test(r[0])), t3 = a.rows.find((r) => /Diaria/.test(r[0]));
    ok(t1 && t1[2] === '9' && /108/.test(t1[3]) && /1\.350,00/.test(t1[4]) && /1\.350,00/.test(t1[5]) && /—|0,00/.test(t1[6]), `terceiro por carrada: 9 carradas, 108 t, R$ 1.350 no mês, falta pagar R$ 1.350, pago 0 (${t1 && t1.join(' | ')})`);
    ok(t2 && t2[2] === '3' && /pela folha/.test(t2[4]) && t2[5] === '—', `próprio com salário fixo: 3 carradas, pago pela folha, nada a pagar aqui (${t2 && t2.join(' | ')})`);
    ok(t3 && t3[2] === '2' && /200,00/.test(t3[4]) && /200,00/.test(t3[5]), `terceiro por diária: 2 carradas, uma diária de R$ 200 (${t3 && t3.join(' | ')})`);
    ok(/^14 /.test(a.foot[2] + ' ') || a.foot[2] === '14', `total de carradas do mês: 14 (${a.foot[2]})`);
    ok(/1\.550,00/.test(a.foot[4]) && /1\.550,00/.test(a.foot[5]), `valor e a pagar do mês somam só quem recebe por aqui: R$ 1.550 (${a.foot[4]} / ${a.foot[5]})`);
    ok(a.res.length === 5, 'resumo com cinco totais');
    semErros(erros); }

  console.log('3. Ficha do motorista: cada carrada, com a situação do pagamento');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/barroMotCtl'));
    await page.click('tr[data-go="#/barroMotCtl/mt1"] td:first-child'); await esp(page, 900);
    const a = await page.evaluate((fn) => { const f = (0, eval)('(' + fn + ')'); return { h: location.hash, k: T.kpis(), rows: f(), tit: (document.querySelector('#svCorpo h1') || {}).textContent, sub: (document.querySelector('#svCorpo .sec-id p') || {}).textContent }; }, linhas.toString());
    ok(a.h === '#/barroMotCtl/mt1', 'tocar no motorista abre a ficha dele');
    ok(a.tit === 'Motorista Terceiro Teste' && /150,00 por carrada/.test(a.sub) && /pix-teste/.test(a.sub), `cabeçalho com tipo, valor da carrada e PIX (${a.sub})`);
    const kc = Object.entries(a.k);
    ok(/^9/.test(kc.find(([l]) => l.startsWith('Carradas'))[1].v), 'cartão de carradas do mês: 9');
    ok(/1\.350,00/.test(kc.find(([l]) => l.startsWith('Falta pagar'))[1].v), 'cartão "Falta pagar": R$ 1.350,00');
    ok(a.rows.length === 2 && a.rows.every((r) => /Sem conta/.test(r[7])), 'duas linhas de carrada, ambas "Sem conta" (ainda não foi gerada a conta a pagar)');
    ok(a.rows[0][2] === 'TST1A23' && a.rows[0][3] === '5' && /150,00/.test(a.rows[0][4]) && /750,00/.test(a.rows[0][6]), `1ª linha: caçamba, 5 carradas, R$ 150 cada, R$ 750 (${a.rows[0].join(' | ')})`);
    await page.click('tbody tr.mc-lin:first-child'); await esp(page, 800);
    ok(/^#\/barroExt\/e[12]$/.test(await page.evaluate(hash)), 'tocar na carrada abre o lançamento do dia');
    await page.evaluate(() => JBNAV.voltar()); await esp(page, 700);
    ok(await page.evaluate(hash) === '#/barroMotCtl/mt1', 'Voltar do lançamento volta para a ficha');
    await page.evaluate(() => JBNAV.voltar()); await esp(page, 700);
    ok(await page.evaluate(hash) === '#/barroMotCtl', 'Voltar da ficha volta para o controle');
    /* os outros dois motoristas */
    await page.evaluate(() => T.ir('#/barroMotCtl/mt2'));
    const b = await page.evaluate((fn) => { const f = (0, eval)('(' + fn + ')'); return { k: T.kpis(), rows: f() }; }, linhas.toString());
    ok(b.rows.length === 1 && /Pela folha/.test(b.rows[0][7]), 'próprio: a carrada aparece como paga pela folha');
    ok(Object.entries(b.k).find(([l]) => l.startsWith('Falta pagar'))[1].v === '—', 'próprio: não mostra valor a pagar');
    await page.evaluate(() => T.ir('#/barroMotCtl/mt3'));
    const c = await page.evaluate((fn) => { const f = (0, eval)('(' + fn + ')'); return f(); }, linhas.toString());
    ok(c.length === 1 && /diária/.test(c[0][4]) && /200,00/.test(c[0][6]), `por diária: uma linha com a diária de R$ 200 (${c[0] && c[0].join(' | ')})`);
    await page.evaluate(() => T.ir('#/barroMotCtl/nao-existe'));
    ok(/não encontrado/i.test(await page.evaluate(() => T.txt())), 'motorista que não existe: aviso claro, sem erro');
    semErros(erros); }

  console.log('4. Lançar carradas direto da ficha');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/barroMotCtl/mt1'));
    await page.click('#mfLanc'); await esp(page, 900);
    ok(await page.evaluate(hash) === '#/barroExt/nova', 'o botão abre o lançamento do dia');
    ok(await page.inputValue('#xCar select[data-cc="motoristaId"]') === 'mt1', 'já vem com o motorista escolhido');
    ok((await page.locator('#xCar select[data-cc="cacambaId"]').count()) === 0, 'a produção é lançada só pelo nome: não tem campo de caçamba (V257)');
    ok(await page.inputValue('#xJaz') === 'jz1', 'com uma jazida só, já vem escolhida');
    ok(/150,00/.test(await page.inputValue('#xCar input[data-cc="valor"]')), 'e o valor da carrada do cadastro');
    await page.evaluate(() => BARRO_V57.setRX(null));
    semErros(erros); }

  console.log('5. Conta a pagar gerada: a ficha mostra a situação');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/barroPagar')); await esp(page, 500);
    const n = await page.locator('[data-pg]').count();
    ok(n >= 1, `Motoristas a pagar tem itens para gerar conta (${n})`);
    await page.locator('tr', { hasText: 'Terceiro Teste' }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible', { hasText: /^\s*Gerar conta a pagar\s*$/ }).first().click({ delay: 80 }); await esp(page, 700);
    const ok1 = page.locator('.veu button[data-ok]');
    if (await ok1.count()) { await ok1.first().click({ delay: 80 }); await esp(page, 1200); await sim(page); await esp(page, 600); }
    await page.evaluate(() => T.ir('#/barroMotCtl/mt1')); await esp(page, 600);
    const a = await page.evaluate((fn) => { const f = (0, eval)('(' + fn + ')'); return { rows: f(), k: T.kpis(), txt: T.txt() }; }, linhas.toString());
    ok(a.rows.every((r) => /Pendente/.test(r[7])), `depois de gerar a conta, as carradas passam para "Pendente" (${a.rows.map((r) => r[7]).join(' | ')})`);
    ok(/1\.350,00/.test(Object.entries(a.k).find(([l]) => l.startsWith('Falta pagar'))[1].v), 'o que falta pagar continua R$ 1.350 (agora em conta no Financeiro)');
    ok(/Fechamento de/.test(a.txt), 'a ficha lista o fechamento de pagamento');
    semErros(erros); }

  console.log('6. Máquinas e hora-máquina: horas, diesel e custo da hora');
  { const { page, erros } = A;
    const a = await page.evaluate(async (fn) => { await T.ir('#/barroMaq'); const f = (0, eval)('(' + fn.l + ')'), r = (0, eval)('(' + fn.r + ')'), s = (0, eval)('(' + fn.s + ')'); return { rows: f(), foot: r(), res: s(), tit: (document.querySelector('#svCorpo h1') || {}).textContent }; }, { l: linhas.toString(), r: rodape.toString(), s: resumo.toString() });
    ok(a.tit === 'Máquinas e hora-máquina' && a.rows.length === 2, `duas máquinas da extração (${a.rows.length})`);
    const e = a.rows.find((r) => /Escavadeira/.test(r[0])), p = a.rows.find((r) => /Arrendada Teste/.test(r[0]));
    ok(e && /manutenção R\$\s*10,00 \+ depreciação R\$\s*5,00 por hora/.test(e[1]), `própria: mostra manutenção + depreciação por hora (${e && e[1]})`);
    ok(e && e[2] === '6 h' && e[3] === '60' && /360,00/.test(e[4]) && /90,00/.test(e[5]) && /450,00/.test(e[6]) && /75,00/.test(e[7]), `escavadeira: 6 h, 60 L, diesel R$ 360, hora R$ 90, total R$ 450, R$ 75 por hora (${e && e.join(' | ')})`);
    ok(p && /aluguel R\$\s*120,00 por hora/.test(p[1]), `arrendada: mostra o aluguel por hora (${p && p[1]})`);
    ok(p && p[2] === '4 h' && p[3] === '20' && /120,00/.test(p[4]) && /480,00/.test(p[5]) && /600,00/.test(p[6]) && /150,00/.test(p[7]), `arrendada: 4 h, 20 L, diesel R$ 120, aluguel R$ 480, total R$ 600, R$ 150 por hora (${p && p.join(' | ')})`);
    ok(a.foot[2] === '10 h' && /1\.050,00/.test(a.foot[6]) && /105,00/.test(a.foot[7]), `total: 10 h, R$ 1.050, R$ 105 por hora (${a.foot.join(' | ')})`);
    /* a mesma conta do custo do barro (uma só): o custo do lançamento bate com o das telas */
    const custo = await page.evaluate(() => { const c1 = BARRO_V57.custoExt(DATA.barroExt.find((x) => x.id === 'e1')), c2 = BARRO_V57.custoExt(DATA.barroExt.find((x) => x.id === 'e2')); return { m1: c1.maq, m2: c2.maq, n1: c1.maqs.length, c1: c1.comb }; });
    ok(custo.m1 === 90 && custo.m2 === 480 && custo.n1 === 1 && custo.c1 === 360, `o custo da extração usa a mesma conta (hora própria ${custo.m1}, aluguel ${custo.m2})`);
    await page.click('tr[data-go="#/barroMaq/l_arr"] td:first-child'); await esp(page, 900);
    const f = await page.evaluate((fn) => { const g = (0, eval)('(' + fn + ')'); return { h: location.hash, k: T.kpis(), rows: g(), tit: (document.querySelector('#svCorpo h1') || {}).textContent }; }, linhas.toString());
    ok(f.h === '#/barroMaq/l_arr' && /Arrendada/.test(f.tit), 'tocar na máquina abre a ficha dela');
    ok(f.rows.length === 1 && f.rows[0][1] === 'Op Arr' && f.rows[0][4] === '4 h' && /480,00/.test(f.rows[0][7]) && /600,00/.test(f.rows[0][8]), `ficha: o dia, o operador, as horas e o custo (${f.rows[0] && f.rows[0].join(' | ')})`);
    ok(/150,00/.test(Object.entries(f.k).find(([l]) => l.startsWith('Custo de cada hora'))[1].v), 'cartão "Custo de cada hora": R$ 150,00');
    await page.evaluate(() => JBNAV.voltar()); await esp(page, 700);
    ok(await page.evaluate(hash) === '#/barroMaq', 'Voltar da ficha volta para as máquinas');
    semErros(erros); }

  console.log('7. Cadastro da máquina e valor da hora');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/barroMaq'));
    await page.click('#mqNova'); await esp(page, 1000);
    /* V231: o cadastro abre numa janela dentro da própria tela de máquinas (não troca de tela) */
    const v = await page.evaluate(() => ({ hash: location.hash, titulo: (document.querySelector('.veu .modal h3') || {}).textContent, setor: [...document.querySelectorAll('.veu .modal .cmp')].filter((x) => /^Setor/.test((x.querySelector('label') || {}).textContent || '')).map((x) => (x.querySelector('input') || {}).value)[0], nome: !!document.querySelector('.veu #cmNome') }));
    ok(v.hash === '#/barroMaq' && v.nome && /Nova máquina da extração/.test(v.titulo), `Nova máquina abre o cadastro numa janela, sem sair da tela de máquinas (${v.hash} · ${v.titulo})`);
    ok(/Barro/.test(v.setor || ''), `já vem com o setor Barro, fixo (${v.setor})`);
    await page.click('.veu [data-r="0"]'); await esp(page, 500);
    ok(await page.evaluate(() => !document.querySelector('.veu')), 'Voltar fecha a janela do cadastro');
    await page.evaluate(() => T.ir('#/barroCfg')); await esp(page, 500);
    const n = await page.evaluate(() => ({ aluguel: document.querySelectorAll('[data-ck="aluguelHora"]').length, manut: document.querySelectorAll('[data-ck="manutHora"]').length, depr: document.querySelectorAll('[data-ck="deprecHora"]').length }));
    ok(n.aluguel === 1 && n.manut === 2 && n.depr === 1, `Configurações: aluguel por hora só para a arrendada, depreciação só para a própria (${JSON.stringify(n)})`);
    await page.fill('[data-ck="aluguelHora"]', '150,00'); await page.dispatchEvent('[data-ck="aluguelHora"]', 'input');
    await page.click('#cfSalvar', { delay: 80 }); await esp(page, 1000); await sim(page); await esp(page, 600);
    const cfg = await page.evaluate(() => { let o = null; __srv.estado.docs.forEach((d) => { if (d.colecao === 'barro') Object.values((d.dados && d.dados.items) || {}).forEach((x) => { if (x && x.jbt === 'config') o = x; }); }); return o && o.maquinas; });
    ok(cfg && cfg.l_arr && cfg.l_arr.aluguelHora === 150 && cfg.l_esc.aluguelHora === 0 && cfg.l_esc.deprecHora === 5, `o novo aluguel por hora fica guardado (${JSON.stringify(cfg && cfg.l_arr)})`);
    const ant = await page.evaluate(() => BARRO_V57.custoExt(DATA.barroExt.find((x) => x.id === 'e2')).maq);
    ok(ant === 480, `lançamento antigo guarda o valor da hora de quando foi feito: continua R$ 480 (${ant})`);
    semErros(erros); }

  console.log('8. Celular e navegação');
  const B = await abrir(docs, 390);
  { const { page, erros } = B;
    for (const [rota, nome] of [['#/barroExtracao', 'painel'], ['#/barroMotCtl', 'motoristas'], ['#/barroMotCtl/mt1', 'ficha-motorista'], ['#/barroMaq', 'maquinas'], ['#/barroMaq/l_esc', 'ficha-maquina']]) {
      await page.evaluate((r) => T.ir(r), rota); await esp(page, 400);
      const o = await page.evaluate(() => ({ larg: document.documentElement.scrollWidth, tela: window.innerWidth }));
      ok(o.larg <= o.tela + 2, `${nome}: cabe na tela do celular, sem rolar para o lado (${o.larg}/${o.tela})`);
      await page.screenshot({ path: `/tmp/extracao-cel-${nome}.png`, fullPage: true });
    }
    semErros(erros); }
  { const { page } = A;
    for (const [rota, nome] of [['#/barroExtracao', 'painel'], ['#/barroMotCtl', 'motoristas'], ['#/barroMotCtl/mt1', 'ficha-motorista'], ['#/barroMaq', 'maquinas'], ['#/barroMaq/l_esc', 'ficha-maquina']]) {
      await page.evaluate((r) => T.ir(r), rota); await esp(page, 400);
      await page.screenshot({ path: `/tmp/extracao-pc-${nome}.png`, fullPage: true });
    } }
} catch (e) { console.error('ERRO no teste:', e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(`\nExtração do barro × motoristas × máquinas (V221): ${passou} verificação(ões) passaram, ${falhas} falharam.`);
process.exit(falhas ? 1 : 0);
