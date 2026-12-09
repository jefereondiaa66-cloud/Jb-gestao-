#!/usr/bin/env node
// Teste de ponta a ponta da V210, no navegador, com o programa REAL (saida/claude.html) e o banco central
// simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca no estoque real da Concretiza.
//  Reabastecimento do barro (Setor de Combustível) × Extração do barro (pedido do Jeferson em 08/12/2026):
//   · o recebimento do diesel S10 do tanque do barro é lançado em Combustível › Reabastecimento do barro;
//   · o consumo vem da Extração (linha de máquina "do tanque do barro"), sem digitar o estoque duas vezes;
//   · o saldo é um só (soma do histórico), igual nos dois setores; nada se apaga; saldo negativo só com autorização.
// Uso: node scripts/construir.mjs && node scripts/testar-diesel-barro.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
/* três dias seguidos dentro do mês; no começo do mês tudo cai em hoje (a conferência é por dia, então os totais não mudam) */
const [D1, D2, D3] = +hoje.slice(8, 10) >= 4 ? [dia(-3), dia(-2), dia(-1)] : [hoje, hoje, hoje];
const ANTES = +hoje.slice(8, 10) >= 5 ? dia(-4) : null;   /* um dia antes do início do controle */
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', distanciaKm: 6, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Teste', tipo: 'Próprio', forma: 'Por carrada', valorCarrada: 150, ...R } } }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Escavadeira', setorTrabalho: 'Barro', controleUso: 'Horímetro (h)', situacao: 'Ativo', propriedade: 'Própria' }],
  /* V221: veículo do Combustível que NÃO é do Barro (não pode aparecer nas listas do barro) e fornecedores de dois setores */
  ['locais', 'l_cam', { id: 'l_cam', setor: 'combustivel', nome: 'Caminhão Entrega Teste', tipo: 'Caminhão', setorTrabalho: 'Entrega', controleUso: 'Odômetro (km)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', tipoPessoa: 'Jurídica', nome: 'Posto Antigo Teste', situacao: 'Ativo' }],
  ['fornecedores', 'f_lenha', { id: 'f_lenha', setor: 'lenha', tipoPessoa: 'Jurídica', nome: 'Lenhador Teste', situacao: 'Ativo' }],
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
/* Compra de combustível do barro: cadastra o fornecedor na hora (janela) e já deixa escolhido */
const novoForn = async (page, nome) => { await page.click('#cbNovoForn'); await page.fill('#nfcN', nome); await page.click('.veu button[data-ok]', { delay: 80 }); await page.waitForTimeout(900); };

async function receber(page, { data, hora, litros, resp, obs }) {
  await page.evaluate(() => T.ir('#/rebBarro'));
  await page.fill('#rbData', data); await page.fill('#rbHora', hora); await page.fill('#rbLitros', String(litros));
  await page.fill('#rbResp', resp || 'Carlos Teste'); if (obs) await page.fill('#rbObs', obs);
  await page.click('#rbOk'); await esp(page, 700); await sim(page); await esp(page, 500);
}
/* lança (ou abre para editar) uma extração pela tela, com a máquina puxando o diesel do tanque do barro */
async function lancarExt(page, { id, data, litros, tanque = true, aut }) {
  await page.evaluate(async () => { BARRO_V57.setRX(null); await T.ir('#/barroLanc'); });   /* rascunho novo (o formulário guarda o último que ficou aberto) */
  await page.evaluate((i) => T.ir(i ? '#/barroExt/' + i + '/editar' : '#/barroExt/nova'), id || null);
  if (!id) {
    await page.fill('#xData', data);
    await page.selectOption('#xJaz', 'jz1');
    await page.selectOption('#xCar select[data-cc="motoristaId"]', 'mt1');
    await page.fill('#xCar input[data-cc="qtd"]', '10');
    await page.click('button[data-madd="l_esc"]'); await esp(page, 400);
    if (tanque) { await page.click('#xMaq a[data-mtanque="0"]'); await esp(page, 400); }
  }
  if (tanque) await page.fill('#xMaq input[data-mm="litros"]', String(litros));
  await esp(page, 300);
  if (aut) { await page.check('#xDslBox input[data-xaut="ok"]'); await page.fill('#xAutMot', aut); await esp(page, 300); }
  await page.click('#xOk'); await esp(page, 800); await sim(page); await esp(page, 700);
}
const L = (v) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} L`;

try {
  console.log('1. Setor de Combustível: a opção nova, no topo, e a tela sem lançamentos');
  const A = await abrir(docs);
  { const { page, erros } = A;
    const a = await page.evaluate(async () => { await T.ir('#/setor-combustivel'); const abas = T.abas(); await T.ir('#/rebBarro');
      return { abas, tit: (document.querySelector('#svCorpo h1') || {}).textContent, k: T.kpis(), form: !!document.querySelector('#rbForm'), ajuste: !!document.querySelector('#rbAj'), tab: document.querySelector('#svCorpo .tabwrap') ? 1 : 0 }; });
    ok(a.abas[0] === 'Início' && a.abas[1] === 'Reabastecimento do barro', `"Reabastecimento do barro" é a primeira opção depois do Início (${a.abas.slice(0, 4).join(' · ')})`);
    ok(a.tit === 'Reabastecimento do barro', 'a tela abre com o nome certo');
    const nomes = Object.keys(a.k);
    ok(nomes.length === 6 && ['Estoque atual', 'Última quantidade recebida', 'Último recebimento', 'Total recebido', 'Consumo registrado', 'Saldo do mês'].every((r, i) => nomes[i].startsWith(r)), `seis indicadores, na ordem pedida (${nomes.map((n) => n.split(' ·')[0]).join(' | ')})`);
    ok(a.form && a.ajuste, 'formulário de recebimento e botão de ajuste de estoque para o administrador');
    ok(/0 L/.test(a.k[nomes[0]].v), 'começa zerado: nada inventado');
    /* o mesmo estoque zerado aparece na Extração (cartão 2), antes de qualquer compra */
    await page.evaluate(() => T.ir('#/barroExtracao'));
    const k0 = await page.evaluate(() => T.kpi('Diesel S10'));
    ok(/^0 L$/.test(String(k0.v).trim()), `antes da compra, o cartão do diesel na Extração mostra 0 L, não um traço (${k0.v})`);
    await page.evaluate(() => T.ir('#/rebBarro'));
    const cp = await page.evaluate(() => ['rbData', 'rbHora', 'rbLitros', 'rbComb', 'rbResp', 'rbObs'].map((i) => !!document.getElementById(i)));
    ok(cp.every(Boolean), 'campos: data, horário, litros, combustível, responsável e observações');
    ok(await page.inputValue('#rbComb') === 'Diesel S10' && await page.getAttribute('#rbComb', 'readonly') !== null, 'tipo de combustível fixo em Diesel S10');
    ok(/Estoque anterior.*0 L.*Quantidade adicionada.*0 L.*Novo estoque disponível.*0 L/.test(await page.evaluate(() => T.txt())), 'mostra estoque anterior, quantidade adicionada e novo estoque');
    semErros(erros); }

  console.log('2. Recebimento: validações, estoque e histórico');
  { const { page, erros } = A;
    await page.fill('#rbLitros', ''); await page.click('#rbOk'); await esp(page, 400);
    ok(await page.evaluate(() => T.gravados().length) === 0, 'sem litros: não grava');
    await page.fill('#rbLitros', '100'); await page.fill('#rbData', dia(5)); await page.click('#rbOk'); await esp(page, 400);
    ok(await page.evaluate(() => T.gravados().length) === 0, 'data futura: não grava');
    await page.fill('#rbData', D1); await page.fill('#rbLitros', '5000'); await page.fill('#rbResp', '');
    await page.click('#rbOk'); await esp(page, 400);
    ok(await page.evaluate(() => T.gravados().length) === 0, 'sem responsável: não grava');
    await page.fill('#rbLitros', '1800'); await esp(page, 200);
    ok(/Novo estoque disponível\s*1\.800 L/.test(await page.evaluate(() => T.txt())), 'o novo estoque aparece antes de gravar (1.800 L)');
    await receber(page, { data: D1, hora: '08:00', litros: 5000, resp: 'Carlos Teste', obs: 'carrada do fornecedor, nota 123' });
    const g = await page.evaluate(() => T.gravados());
    ok(g.length === 1 && g[0].tipo === 'entrada' && g[0].litros === 5000 && g[0].hora === '08:00' && g[0].responsavel === 'Carlos Teste' && g[0].combustivel === 'Diesel S10', 'recebimento gravado no banco (5.000 L, 08:00, Carlos Teste, Diesel S10)');
    ok(g[0].estAnt === 0 && g[0].qtdAdd === 5000 && g[0].estNovo === 5000 && g[0].obs.includes('nota 123'), 'guarda estoque anterior, quantidade adicionada, novo estoque e observação');
    const k = await page.evaluate(() => T.kpis());
    const n = Object.keys(k);
    ok(/5\.000 L/.test(k[n[0]].v), `estoque atual 5.000 L (${k[n[0]].v})`);
    ok(/5\.000 L/.test(k[n[1]].v), 'última quantidade recebida 5.000 L');
    ok(k[n[2]].v.includes('08:00') && k[n[2]].v.includes(D1.slice(8, 10) + '/' + D1.slice(5, 7)), `data e horário do último recebimento (${k[n[2]].v})`);
    ok(/5\.000 L/.test(k[n[3]].v) && /0 L/.test(k[n[4]].v) && /5\.000 L/.test(k[n[5]].v), 'recebido no mês 5.000 L · consumo 0 · saldo do mês 5.000 L');
    /* dois toques no botão: um recebimento só */
    await page.fill('#rbData', D1); await page.fill('#rbHora', '08:30'); await page.fill('#rbLitros', '1234.5'); await page.fill('#rbResp', 'Carlos Teste');
    await page.dblclick('#rbOk'); await esp(page, 1200); await sim(page); await esp(page, 600);
    const g2 = await page.evaluate(() => T.gravados().filter((x) => x.tipo === 'entrada'));
    ok(g2.length === 2 && g2.filter((x) => x.litros === 1234.5).length === 1, 'dois toques seguidos no botão: um recebimento só, sem duplicar');
    /* o mesmo valor no mesmo dia pede confirmação (provável repetição) */
    await page.fill('#rbData', D1); await page.fill('#rbHora', '08:45'); await page.fill('#rbLitros', '1234.5'); await page.fill('#rbResp', 'Carlos Teste');
    await page.click('#rbOk'); await esp(page, 500);
    ok(await page.locator('.veu button[data-r="0"]').count() === 1, 'recebimento igual no mesmo dia: pergunta antes');
    await page.locator('.veu button[data-r="0"]').click(); await esp(page, 500);
    ok(await page.evaluate(() => T.gravados().filter((x) => x.tipo === 'entrada').length) === 2, 'respondendo Cancelar, nada é gravado');
    semErros(erros); }

  console.log('3. Estorno: o recebimento fica no histórico');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/rebBarro'));
    const bt = page.locator('button[data-rbest]'); ok(await bt.count() === 2, 'cada recebimento tem o botão Estornar');
    const idEst = await page.evaluate(() => T.gravados().find((x) => x.litros === 1234.5).id);
    /* o botão da linha fica no menu "⋯" (padrão do programa): abre o menu e escolhe Estornar */
    await page.locator('tr', { has: page.locator(`button[data-rbest="${idEst}"]`) }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: /^\s*Estornar\s*$/ }).first().click(); await esp(page, 500);
    await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill('lançado por engano');
    await page.locator('.veu button', { hasText: 'Estornar recebimento' }).click(); await esp(page, 900);
    const g = await page.evaluate(() => T.gravados());
    ok(g.length === 3 && g.some((x) => x.tipo === 'estorno' && x.refId === idEst && x.litros === 1234.5 && x.motivo === 'lançado por engano'), 'o estorno é um registro novo, com motivo; o recebimento original continua gravado');
    const t = await page.evaluate(() => T.txt());
    ok(/estornado/.test(t) && /Estorno de recebimento/.test(t), 'o histórico mostra o recebimento como estornado e o estorno');
    const k = await page.evaluate(() => T.kpi('Estoque atual'));
    ok(/5\.000 L/.test(k.v), `o estoque volta a 5.000 L (${k.v})`);
    ok((await page.evaluate(() => T.kpi('Total recebido'))).v.includes('5.000'), 'o total recebido no mês não conta o recebimento estornado');
    semErros(erros); }

  console.log('4. Extração: o consumo sai do tanque, sem digitar o estoque duas vezes');
  let e1;
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/barroExt/nova'));
    ok(await page.locator('#xDslSlot').count() === 1, 'o formulário da extração tem o espaço da autorização de saldo');
    await lancarExt(page, { data: D2, litros: 800 });
    const x = await page.evaluate(() => T.extGravadas());
    e1 = x[0];
    ok(x.length === 1 && x[0].maquinas[0].tanque === true && x[0].maquinas[0].litros === 800 && x[0].maquinas[0].litrosAuto === false, 'a extração grava a máquina marcada "do tanque do barro" com 800 L');
    const g = await page.evaluate(() => T.gravados().filter((y) => y.tipo === 'saida'));
    ok(g.length === 1 && g[0].id === 'sx-' + e1.id && g[0].litros === 800 && g[0].data === D2 && g[0].extId === e1.id && !g[0].anulada, 'nasce uma saída no histórico do diesel (sx-<extração>, 800 L, na data da extração)');
    await page.evaluate(() => T.ir('#/barroExtracao'));
    const kd = await page.evaluate(() => { const k = T.kpis(); return { rot: Object.keys(k), d: T.kpi('Diesel S10') }; });
    ok(kd.rot[1].startsWith('Diesel S10') && kd.rot[0].startsWith('Extraído hoje'), `o diesel do tanque é o 2º indicador da Extração (${kd.rot.slice(0, 3).map((r) => r.split(' ·')[0]).join(' | ')})`);
    ok(/4\.200 L/.test(kd.d.v), `indicador 2 da Extração: 4.200 L = 5.000 recebidos − 800 consumidos (${kd.d.v})`);
    await page.evaluate(() => T.ir('#/rebBarro'));
    const kc = await page.evaluate(() => ({ est: T.kpi('Estoque atual'), cons: T.kpi('Consumo registrado'), sal: T.kpi('Saldo do mês') }));
    ok(kc.est.v === kd.d.v, `o MESMO saldo nos dois setores (Combustível ${kc.est.v} = Extração ${kd.d.v})`);
    ok(/800 L/.test(kc.cons.v) && /4\.200 L/.test(kc.sal.v), 'consumo registrado 800 L e saldo do mês 4.200 L');
    const t = await page.evaluate(() => T.txt());
    ok(/Consumo na extração/.test(t) && /Escavadeira Teste 800 L/.test(t), 'o histórico mostra o consumo da extração, com a máquina');
    semErros(erros); }

  console.log('5. Alterar a extração atualiza a mesma saída (sem duplicar)');
  { const { page, erros } = A;
    await lancarExt(page, { id: e1.id, litros: 1000 });
    const g = await page.evaluate(() => T.gravados().filter((y) => y.tipo === 'saida'));
    ok(g.length === 1 && g[0].litros === 1000 && g[0].id === 'sx-' + e1.id, 'continua uma saída só, agora com 1.000 L');
    await page.evaluate(() => T.ir('#/rebBarro'));
    await esp(page, 900);
    ok(/4\.000 L/.test((await page.evaluate(() => T.kpi('Estoque atual'))).v), 'estoque 4.000 L');
    /* salvar de novo sem mexer em nada não cria outra saída */
    await lancarExt(page, { id: e1.id, litros: 1000 });
    ok((await page.evaluate(() => T.gravados().filter((y) => y.tipo === 'saida'))).length === 1, 'salvar de novo sem mudar nada: nenhuma saída nova');
    semErros(erros); }

  console.log('6. Mais um recebimento e a conferência do saldo');
  { const { page, erros } = A;
    await receber(page, { data: D3, hora: '09:30', litros: 3000, resp: 'Maria Teste' });
    const k = await page.evaluate(() => ({ est: T.kpi('Estoque atual'), ult: T.kpi('Última quantidade'), dt: T.kpi('Último recebimento') }));
    ok(/7\.000 L/.test(k.est.v), `estoque 7.000 L (${k.est.v})`);
    ok(/3\.000 L/.test(k.ult.v) && k.dt.v.includes('09:30'), 'última quantidade e último recebimento passam a ser o mais novo (3.000 L às 09:30)');
    semErros(erros); }

  console.log('7. Saldo negativo: bloqueado, e só administrador ou gerente autoriza');
  let e2;
  { const { page, erros } = A;
    /* 9.000 L com 7.000 no tanque: falta 2.000 */
    await page.evaluate(() => T.ir('#/barroExt/nova'));
    await page.fill('#xData', D3); await page.selectOption('#xJaz', 'jz1'); await page.selectOption('#xCar select[data-cc="motoristaId"]', 'mt1'); await page.fill('#xCar input[data-cc="qtd"]', '8');
    await page.click('button[data-madd="l_esc"]'); await esp(page, 400); await page.click('#xMaq a[data-mtanque="0"]'); await esp(page, 400);
    await page.fill('#xMaq input[data-mm="litros"]', '9000'); await esp(page, 400);
    const box = await page.evaluate(() => ({ tem: !!document.getElementById('xDslBox'), txt: (document.getElementById('xDslBox') || {}).textContent || '', chk: !!document.querySelector('#xDslBox input[data-xaut="ok"]') }));
    ok(box.tem && /Faltam 2\.000 L/.test(box.txt.replace(/\s+/g, ' ')) && box.chk, 'aviso na hora: faltam 2.000 L, com a opção de autorizar para o administrador');
    await page.click('#xOk'); await esp(page, 700); await sim(page); await esp(page, 500);
    ok((await page.evaluate(() => T.extGravadas())).length === 1, 'sem autorização, a extração NÃO é salva');
    await page.check('#xDslBox input[data-xaut="ok"]'); await page.click('#xOk'); await esp(page, 700); await sim(page); await esp(page, 500);
    ok((await page.evaluate(() => T.extGravadas())).length === 1, 'autorizar sem escrever o motivo também não salva');
    await page.fill('#xAutMot', 'a carrada de diesel chega amanhã'); await esp(page, 300);
    await page.click('#xOk'); await esp(page, 800); await sim(page); await esp(page, 700);
    const x = await page.evaluate(() => T.extGravadas()); e2 = x.find((y) => y.id !== e1.id);
    ok(x.length === 2 && e2 && e2.dslAut && e2.dslAut.ok === true && e2.dslAut.motivo === 'a carrada de diesel chega amanhã' && e2.dslAut.falta === 2000, 'com autorização e motivo, salva — e a autorização fica gravada na extração (falta 2.000 L)');
    await page.evaluate(() => T.ir('#/barroExtracao'));
    const d = await page.evaluate(() => T.kpi('Diesel S10'));
    ok(/-2\.000 L/.test(d.v) && /c6/.test(d.cls), `o indicador mostra −2.000 L em alerta (${d.v})`);
    await page.evaluate(() => T.ir('#/rebBarro'));
    ok(/saldo negativo autorizado/.test(await page.evaluate(() => T.txt())), 'o histórico marca o consumo com "saldo negativo autorizado"');
    /* quem não é administrador nem gerente não autoriza */
    await page.evaluate(() => { APP.papel = 'estoquista'; BARRO_V57.setRX(null); });
    await page.evaluate(async () => { await T.ir('#/barroLanc'); await T.ir('#/barroExt/nova'); });
    await page.fill('#xData', D3); await page.selectOption('#xJaz', 'jz1'); await page.selectOption('#xCar select[data-cc="motoristaId"]', 'mt1'); await page.fill('#xCar input[data-cc="qtd"]', '5');
    await page.click('button[data-madd="l_esc"]'); await esp(page, 400); await page.click('#xMaq a[data-mtanque="0"]'); await esp(page, 400);
    await page.fill('#xMaq input[data-mm="litros"]', '100'); await esp(page, 400);
    const b2 = await page.evaluate(() => ({ chk: !!document.querySelector('#xDslBox input[data-xaut]'), txt: (document.getElementById('xDslBox') || {}).textContent || '' }));
    ok(!b2.chk && /administrador ou gerente/.test(b2.txt), 'estoquista: vê o aviso, mas sem a caixa de autorizar');
    await page.click('#xOk'); await esp(page, 700); await sim(page);
    ok((await page.evaluate(() => T.extGravadas())).length === 2, 'estoquista não consegue salvar sem saldo');
    await page.evaluate(() => { APP.papel = 'admin'; });
    semErros(erros); }

  console.log('8. Recebimento cobre a falta; exclusão devolve o diesel e guarda o histórico');
  { const { page, erros } = A;
    await receber(page, { data: hoje, hora: '00:10', litros: 4000, resp: 'Maria Teste' });
    ok(/2\.000 L/.test((await page.evaluate(() => T.kpi('Estoque atual'))).v), 'estoque 2.000 L (−2.000 + 4.000)');
    /* V223: a extração agora abre o comprovante primeiro (por cima da página); aqui o assunto é a exclusão, então liga o jeito antigo (JB_SEM_COMP1) só neste passo */
    await page.evaluate((id) => { window.JB_SEM_COMP1 = true; return T.ir('#/barroExt/' + id); }, e2.id);
    await page.click('#xExc'); await page.evaluate(() => { window.JB_SEM_COMP1 = false; }); await esp(page, 500); await sim(page); await esp(page, 1000);
    const g = await page.evaluate(() => T.gravados());
    const s = g.find((y) => y.id === 'sx-' + e2.id);
    ok(!!s && s.anulada === true && s.litros === 9000 && /excluída/.test(s.motivoAnulada), 'a extração excluída anula a saída, que continua no histórico (9.000 L, anulada)');
    ok((await page.evaluate(() => T.extGravadas())).length === 1, 'a extração saiu (a exclusão já era assim)');
    await page.evaluate(() => T.ir('#/rebBarro'));
    ok(/11\.000 L/.test((await page.evaluate(() => T.kpi('Estoque atual'))).v), 'o diesel volta ao tanque: 5.000 − 1.000 + 3.000 + 4.000 = 11.000 L');
    ok(/Consumo anulado/.test(await page.evaluate(() => T.txt())), 'o histórico mostra "Consumo anulado"');
    semErros(erros); }

  console.log('9. Extração que não usa o tanque, e extração anterior ao controle');
  { const { page, erros } = A;
    const antes = await page.evaluate(() => T.gravados().length);
    /* máquina com o diesel dos abastecimentos (sem tanque): não mexe no estoque do tanque */
    await page.evaluate(async () => { BARRO_V57.setRX(null); await T.ir('#/barroLanc'); await T.ir('#/barroExt/nova'); });
    await page.fill('#xData', hoje); await page.selectOption('#xJaz', 'jz1'); await page.selectOption('#xCar select[data-cc="motoristaId"]', 'mt1'); await page.fill('#xCar input[data-cc="qtd"]', '6');
    await page.click('button[data-madd="l_esc"]'); await esp(page, 400);
    await page.click('#xOk'); await esp(page, 800); await sim(page); await esp(page, 700);
    ok((await page.evaluate(() => T.extGravadas())).length === 2 && await page.evaluate(() => T.gravados().length) === antes, 'extração com o diesel dos abastecimentos não cria nenhuma saída do tanque');
    if (ANTES) {
      await lancarExt(page, { data: ANTES, litros: 300 });
      const x = await page.evaluate((d) => T.extGravadas().find((y) => y.data === d), ANTES);
      ok(!!x && x.maquinas[0].tanque === true, 'extração de data anterior ao início do controle salva (com aviso)');
      ok(!(await page.evaluate((id) => T.gravados().some((y) => y.extId === id), x && x.id)), 'e NÃO baixa o tanque: o controle começa na data do primeiro recebimento');
    } else ok(true, '(início do mês: extração anterior ao controle não testada hoje)');
    semErros(erros); }

  console.log('10. Ajuste de estoque (só administrador ou gerente)');
  { const { page, erros } = A;
    await page.evaluate(() => T.ir('#/rebBarro'));
    await page.click('#rbAj'); await esp(page, 500);
    await page.selectOption('#ajS', '-'); await page.fill('#ajL', '200'); await page.fill('#ajM', 'medição na régua');
    await page.locator('.veu button.pri').last().click(); await esp(page, 800);
    const g = await page.evaluate(() => T.gravados().find((y) => y.tipo === 'ajuste'));
    ok(g && g.sinal === '-' && g.litros === 200 && g.motivo === 'medição na régua' && g.estAnt === 11000 && g.estNovo === 10800, 'ajuste para menos de 200 L, com motivo, fica no histórico (11.000 → 10.800)');
    ok(/10\.800 L/.test((await page.evaluate(() => T.kpi('Estoque atual'))).v), 'estoque 10.800 L');
    await page.evaluate(() => { APP.papel = 'estoquista'; renderTela(); }); await esp(page, 600);
    ok(await page.locator('#rbAj').count() === 0 && await page.locator('#rbForm').count() === 1, 'estoquista lança recebimento, mas não vê o ajuste de estoque');
    await page.evaluate(() => { APP.papel = 'financeiro'; renderTela(); }); await esp(page, 600);
    ok(await page.locator('#rbForm').count() === 0 && /só consulta/.test(await page.evaluate(() => T.txt())), 'perfil só de consulta (financeiro): vê o estoque e o histórico, sem formulário');
    await page.evaluate(() => { APP.papel = 'admin'; renderTela(); }); await esp(page, 500);
    semErros(erros); }

  console.log('11. Conferência: o que não bate é apontado e corrigido sem duplicar');
  { const { page, erros } = A;
    const antes = await page.evaluate(() => T.gravados().filter((y) => y.tipo === 'saida').length);
    /* adultera a saída da extração 1 (como se outra pessoa tivesse mexido) */
    await page.evaluate(async (id) => { const r = DATA.barroDsl.find((x) => x.id === 'sx-' + id); await gravar('barroDsl', { ...r, litros: 1 }, r); }, e1.id);
    await page.evaluate(() => T.ir('#/rebBarro'));
    ok(/Conferir o consumo/.test(await page.evaluate(() => T.txt())) && await page.locator('#rbCorr').count() === 1, 'aponta que um lançamento não bate com o estoque');
    await page.evaluate(() => T.ir('#/barroExtracao'));
    ok(await page.locator('#xDslCorr').count() === 1, 'o aviso também aparece no painel da Extração');
    await page.click('#xDslCorr'); await esp(page, 1200);
    const s = await page.evaluate(() => T.gravados().filter((y) => y.tipo === 'saida'));
    ok(s.length === antes && s.find((y) => y.extId === e1.id).litros === 1000, 'corrigir devolve 1.000 L na MESMA saída (sem criar outra)');
    await page.evaluate(() => T.ir('#/rebBarro'));
    ok(!/Conferir o consumo/.test(await page.evaluate(() => T.txt())), 'depois de corrigir, o aviso some');
    semErros(erros); }

  console.log('12. Nada se apaga e o saldo é só a soma do histórico');
  { const { page, erros } = A;
    const g = await page.evaluate(() => T.gravados());
    const tipos = g.reduce((o, x) => (o[x.tipo] = (o[x.tipo] || 0) + 1, o), {});
    ok(tipos.entrada === 4 && tipos.estorno === 1 && tipos.ajuste === 1 && tipos.saida >= 2, `histórico completo preservado (${JSON.stringify(tipos)})`);
    ok(new Set(g.map((x) => x.id)).size === g.length, 'nenhum código repetido no histórico');
    ok(g.every((x) => x.criadoEm && x.criadoPor), 'todo registro tem quem fez e quando');
    const soma = g.reduce((s, x) => s + (x.tipo === 'entrada' ? x.litros : x.tipo === 'estorno' ? -x.litros : x.tipo === 'ajuste' ? (x.sinal === '-' ? -x.litros : x.litros) : x.tipo === 'saida' && !x.anulada ? -x.litros : 0), 0);
    const k = await page.evaluate(() => { JBNAV.ir('#/rebBarro'); return null; }); await esp(page, 900);
    ok(Math.abs((await page.evaluate(() => T.num(T.kpi('Estoque atual').v))) - soma) < 0.001, `o estoque mostrado (${await page.evaluate(() => T.kpi('Estoque atual').v)}) é a soma do histórico (${L(soma)})`);
    const hist = await page.evaluate(() => [...document.querySelectorAll('#svCorpo table.rb-tbl tbody tr')].length);
    ok(hist >= 8, `o histórico lista todos os movimentos (${hist} linhas)`);
    semErros(erros); }

  console.log('13. Celular (390 px): as duas telas sem rolagem para o lado');
  { const M = await abrir(docs.concat([]), 390);
    const a = await M.page.evaluate(async () => { const larg = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      const cabe = () => [...document.querySelectorAll('#svCorpo .hero .kpi')].every((k) => { const v = k.querySelector('.v'); return !v || v.scrollWidth <= k.clientWidth; });
      await T.ir('#/rebBarro'); const r = { l1: larg(), c1: cabe(), n1: Object.keys(T.kpis()).length, form: !!document.querySelector('#rbForm') };
      await T.ir('#/barroExtracao'); Object.assign(r, { l2: larg(), c2: cabe(), n2: Object.keys(T.kpis()).length }); return r; });
    ok(a.form && a.n1 === 6 && a.n2 === 8, `no celular: ${a.n1} indicadores no Reabastecimento e ${a.n2} na Extração`);
    ok(a.l1 <= 392 && a.l2 <= 392, `sem rolagem lateral (Reabastecimento ${a.l1}px, Extração ${a.l2}px)`);
    ok(a.c1 && a.c2, 'os valores cabem dentro dos cartões');
    await M.page.evaluate(() => T.ir('#/rebBarro'));
    await M.page.screenshot({ path: '/tmp/diesel-celular-reabastecimento.png', fullPage: false });
    await M.ctx.close(); }

  console.log('14. Telas no computador (imagens para conferir o visual)');
  { const { page } = A;
    await page.evaluate(() => T.ir('#/rebBarro')); await page.screenshot({ path: '/tmp/diesel-pc-reabastecimento.png', fullPage: true });
    await page.evaluate(() => T.ir('#/barroExtracao')); await page.screenshot({ path: '/tmp/diesel-pc-extracao.png', fullPage: false });
    const larg = await page.evaluate(() => [...document.querySelectorAll('.hero.br-hero>.kpi')].map((k) => Math.round(k.getBoundingClientRect().width)));
    console.log('  (largura dos cartões da Extração no PC: ' + larg.join(', ') + ')');
    ok(larg.length === 8 && larg.slice(1).every((w) => Math.abs(w - larg[larg.length - 1]) <= 3), 'no PC o último cartão da Extração não estica (todos os cartões comuns têm a mesma largura)');
    await page.evaluate((id) => T.ir('#/barroExt/' + id + '/editar'), e1.id); await page.screenshot({ path: '/tmp/diesel-pc-formulario.png', fullPage: true });
    /* a linha do tanque não alarga a tabela de máquinas mais do que as outras origens do diesel */
    await page.evaluate((id) => T.ir('#/barroExt/' + id + '/editar'), e1.id);
    const sobra = () => page.evaluate(() => { const t = document.querySelector('#xMaq').closest('.tabwrap'); return t.scrollWidth - t.clientWidth; });
    const wTanque = await sobra();
    await page.click('#xMaq a[data-mauto="0"]'); await esp(page, 400); const wAuto = await sobra();
    await page.click('#xMaq a[data-mdig="0"]'); await esp(page, 400); const wDigit = await sobra();
    console.log(`  (estouro lateral da tabela de máquinas: tanque ${wTanque}px · abastecimentos ${wAuto}px · digitado ${wDigit}px)`);
    ok(wTanque <= Math.max(wAuto, wDigit) + 12, 'a linha "do tanque do barro" não alarga a tabela de máquinas além das outras origens');
    ok(true, 'imagens salvas em /tmp/diesel-*.png'); }

  console.log('15. Compra de diesel do barro (V215): orçamento → compra → chegada, em dois setores');
  { const C = await abrir(docs); const { page, erros } = C;
    const compras = () => page.evaluate(() => T.gravados().filter((x) => x.tipo === 'compra'));
    const movs = () => page.evaluate(() => T.gravados().filter((x) => x.tipo !== 'compra'));
    const titulos = () => page.evaluate(() => DATA.fTitulos.map((t) => ({ id: t.id, valor: t.valor, venc: t.vencimento, cond: t.condicaoT, forma: t.formaPrevista, cat: t.categoria, setor: t.setorOrigem, benef: t.beneficiarioNome || t.beneficiario || '' })));
    const estoque = () => page.evaluate(() => T.num(T.kpi('Estoque atual').v));
    /* a ação principal da linha fica à vista; as outras ficam no menu "⋯" (padrão das listas do programa) */
    const menuAcao = async (acao, idc, rotulo) => { await page.locator('tr', { has: page.locator(`button[data-cba="${acao}"]` + (idc ? `[data-id="${idc}"]` : '')) }).locator('button.jbl-m').click(); await esp(page, 400);
      await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: new RegExp('^\\s*' + rotulo + '\\s*$') }).first().click(); await esp(page, 500); };
    /* (os cliques de confirmação nas janelas usam delay: 80, como um dedo de verdade; um clique sintético de 1 ms logo depois de um aviso de erro pode se perder no Chromium) */
    /* a) as opções aparecem nos dois setores, mesmo antes de qualquer compra, com o estoque zerado */
    const a = await page.evaluate(async () => { await T.ir('#/setor-combustivel'); const abas = T.abas(); await T.ir('#/rebBarro'); const topo = (document.querySelector('#svCorpo .cab, #svCorpo header, #svCorpo h1') || {}).parentElement; 
      const b1 = [...document.querySelectorAll('#svCorpo a.btn, #svCorpo button.btn')].map((x) => x.textContent.trim()).slice(0, 8);
      await T.ir('#/barroExtracao'); const b2 = [...document.querySelectorAll('#svCorpo a.btn, #svCorpo button.btn')].map((x) => x.textContent.trim()).slice(0, 10);
      return { abas, b1, b2, kpi: T.kpi('Diesel S10') }; });
    ok(a.abas[1] === 'Reabastecimento do barro' && a.abas[2] === 'Compra de combustível do barro', `Combustível: "Compra de combustível do barro" vem logo depois de "Reabastecimento do barro" (${a.abas.slice(0, 4).join(' · ')})`);
    ok(['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro', 'Lançar consumo'].every((t) => a.b1.some((x) => x.includes(t))), `Reabastecimento do barro tem os botões Novo abastecimento, Nova compra e Lançar consumo (${a.b1.join(' | ')})`);
    ok(['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro'].every((t) => a.b2.some((x) => x.includes(t))), `Extração do barro tem os botões Novo abastecimento de combustível do barro e Nova compra de combustível do barro (${a.b2.join(' | ')})`);
    ok(/^0 L$/.test(String(a.kpi.v).trim()), 'o indicador de diesel na Extração aparece zerado (0 L) antes da compra');
    /* b) tela de compra, vazia */
    await page.evaluate(() => T.ir('#/compraBarro'));
    const b = await page.evaluate(() => ({ k: T.kpis(), tit: (document.querySelector('#svCorpo h1') || {}).textContent, ids: ['cbForn', 'cbNovoForn', 'cbLitros', 'cbPreco', 'cbVal', 'cbVenc', 'cbForma', 'cbObs', 'cbOrc', 'cbComprar'].map((i) => !!document.getElementById(i)) }));
    const kn = Object.keys(b.k);
    ok(b.ids.every(Boolean) && /Compra de diesel do barro/.test(b.tit), 'a tela de compra abre com fornecedor, quantidade, preço, validade, vencimento, forma, observações e os botões');
    ok(kn.length === 4 && /^Estoque atual/.test(kn[0]) && /0 L/.test(b.k[kn[0]].v), `4 indicadores; o estoque aparece zerado também aqui (${kn.join(' · ')})`);
    ok(/Nenhuma compra neste filtro/.test(await page.evaluate(() => T.txt())), 'lista vazia, sem nada inventado');
    /* c) validações: nada é gravado se faltar dado */
    await page.click('#cbOrc'); await esp(page, 400);
    ok((await compras()).length === 0, 'sem fornecedor, quantidade e preço o orçamento não é salvo');
    await novoForn(page, 'Posto Teste'); await page.fill('#cbLitros', '5000'); await page.fill('#cbPreco', '6.2'); await esp(page, 200);
    ok(/R\$\s*31\.000,00/.test(await page.textContent('#cbCalc')), 'o total da compra é calculado na hora (5.000 L × R$ 6,20 = R$ 31.000,00)');
    /* d) orçamento: não mexe no estoque nem no Financeiro */
    await page.click('#cbOrc'); await esp(page, 900); await sim(page); await esp(page, 500);
    let cs = await compras();
    ok(cs.length === 1 && cs[0].status === 'Orçamento' && cs[0].litros === 5000 && cs[0].total === 31000 && cs[0].numero === 1 && cs[0].fornecedor === 'Posto Teste', 'o orçamento fica gravado (nº 1, Posto Teste, 5.000 L, R$ 31.000,00)');
    ok((await titulos()).length === 0 && (await movs()).length === 0, 'orçamento não cria conta a pagar nem movimenta o diesel');
    let k = await page.evaluate(() => ({ e: T.kpi('Estoque atual').v, o: T.kpi('Orçamentos em aberto') }));
    ok(/0 L/.test(k.e) && k.o.v.trim() === '1', 'estoque continua zerado e há 1 orçamento em aberto');
    /* e) editar o orçamento (mesmo registro, sem duplicar) */
    await menuAcao('editar', null, 'Editar'); await esp(page, 200);
    ok(await page.inputValue('#cbLitros') === '5000' && (await page.locator('#cbForn option:checked').textContent()).trim() === 'Posto Teste', 'editar traz os dados de volta ao formulário (fornecedor do cadastro escolhido)');
    await page.fill('#cbLitros', '4000'); await page.click('#cbOrc'); await esp(page, 900); await sim(page); await esp(page, 500);
    cs = await compras();
    ok(cs.length === 1 && cs[0].litros === 4000 && cs[0].total === 24800 && cs[0].status === 'Orçamento', 'a edição altera o mesmo orçamento (4.000 L, R$ 24.800,00), sem criar outro');
    /* f) comprar: pede o vencimento, cria UMA conta a pagar, estoque segue zerado */
    await page.click('button[data-cba="comprar"]'); await esp(page, 500);
    await page.click('.veu [data-ok]'); await esp(page, 500);
    ok((await compras())[0].status === 'Orçamento' && (await titulos()).length === 0, 'comprar sem vencimento não faz nada');
    await page.fill('#cmV', dia(15)); await esp(page, 250); await page.click('.veu [data-ok]', { delay: 80 }); await esp(page, 1200); await sim(page); await esp(page, 600);
    cs = await compras(); const ts = await titulos();
    ok(cs[0].status === 'Comprado' && cs[0].tituloId === 'tbc-' + cs[0].id, 'a compra fica "Comprado" ligada à conta a pagar');
    ok(ts.length === 1 && ts[0].id === 'tbc-' + cs[0].id && ts[0].valor === 24800 && ts[0].venc === dia(15) && ts[0].cat === 'Combustíveis' && /Posto Teste/.test(ts[0].benef), 'uma única conta a pagar no Financeiro (R$ 24.800,00, com o vencimento escolhido, categoria Combustíveis, Posto Teste)');
    ok(/0 L/.test(await page.evaluate(() => T.kpi('Estoque atual').v)) && (await movs()).length === 0, 'comprar não mexe no estoque: só o recebimento mexe');
    k = await page.evaluate(() => ({ r: T.kpi('Comprado, a receber'), m: T.kpi('Comprado em') }));
    ok(/4\.000 L/.test(k.r.v) && /24\.800,00/.test(k.m.v), `"Comprado, a receber" mostra 4.000 L e o mês mostra R$ 24.800,00 (${k.r.v} · ${k.m.v})`);
    ok(await page.locator('button[data-cba="cancelar"]').count() === 1 && await page.locator('button[data-cba="chegada"]').count() === 1 && await page.locator('button[data-cba="conta"]').count() === 1, 'a compra feita oferece Registrar chegada, Cancelar e Ver conta a pagar');
    /* g) chegada: leva ao Reabastecimento já preenchido, e a compra passa a "Recebido" */
    await page.click('button[data-cba="chegada"]'); await esp(page, 1000);
    const g = await page.evaluate(() => ({ h: location.hash, lit: document.getElementById('rbLitros').value, sel: (document.getElementById('rbCompra') || {}).value, obs: document.getElementById('rbObs').value }));
    ok(/rebBarro/.test(g.h) && g.lit === '4000' && g.sel === cs[0].id && /Compra nº 1/.test(g.obs), 'Registrar chegada abre o Reabastecimento com a compra escolhida e a quantidade que falta (4.000 L)');
    await page.fill('#rbData', hoje); await page.fill('#rbHora', '08:30'); await page.fill('#rbResp', 'Carlos Teste');
    await page.click('#rbOk'); await esp(page, 900); await sim(page); await esp(page, 600);
    const mv = await movs();
    ok(mv.length === 1 && mv[0].tipo === 'entrada' && mv[0].litros === 4000 && mv[0].compraId === cs[0].id, 'o recebimento fica ligado à compra');
    ok((await estoque()) === 4000, 'o estoque passa a 4.000 L');
    await page.evaluate(() => T.ir('#/barroExtracao'));
    ok(/4\.000 L/.test(await page.evaluate(() => T.kpi('Diesel S10').v)), 'a Extração mostra os mesmos 4.000 L, sem digitar de novo');
    await page.evaluate(() => T.ir('#/compraBarro'));
    ok(/Recebido/.test(await page.evaluate(() => T.txt())) && (await page.evaluate(() => T.num(T.kpi('Comprado, a receber').v))) === 0, 'a compra aparece como Recebida e nada fica a receber');
    ok(await page.locator('button[data-cba="cancelar"]').count() === 0, 'compra já recebida não pode ser cancelada');
    /* h) estornar o recebimento reabre a compra (a situação é derivada, nunca gravada à parte) */
    await page.evaluate(() => T.ir('#/rebBarro'));
    const idE = mv[0].id;
    await page.locator('tr', { has: page.locator(`button[data-rbest="${idE}"]`) }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: /^\s*Estornar\s*$/ }).first().click(); await esp(page, 500);
    await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill('chegou errado');
    await page.locator('.veu button', { hasText: 'Estornar recebimento' }).click(); await esp(page, 900);
    ok((await estoque()) === 0, 'estornado o recebimento, o estoque volta a 0 L');
    await page.evaluate(() => T.ir('#/compraBarro'));
    ok(/4\.000 L/.test(await page.evaluate(() => T.kpi('Comprado, a receber').v)), 'e a compra volta a "a receber" (4.000 L)');
    /* i) recebimento parcial */
    await page.click('button[data-cba="chegada"]'); await esp(page, 900);
    await page.fill('#rbLitros', '1500'); await page.fill('#rbHora', '09:00'); await page.fill('#rbResp', 'Carlos Teste');
    await page.click('#rbOk'); await esp(page, 900); await sim(page); await esp(page, 600);
    ok((await estoque()) === 1500, 'chegada parcial de 1.500 L entra no estoque');
    await page.evaluate(() => T.ir('#/compraBarro'));
    const t2 = await page.evaluate(() => T.txt());
    ok(/Parcial/.test(t2) && /recebido 1\.500 L de 4\.000 L/.test(t2) && (await page.evaluate(() => T.num(T.kpi('Comprado, a receber').v))) === 2500, 'a compra aparece como Parcial: recebido 1.500 L de 4.000 L, faltam 2.500 L');
    ok(await page.locator('button[data-cba="cancelar"]').count() === 0, 'compra com recebimento não pode ser cancelada');
    /* j) segundo orçamento: salvar e comprar de uma vez, e cancelar outro com motivo */
    await novoForn(page, 'Distribuidora Teste'); await page.fill('#cbLitros', '1000'); await page.fill('#cbPreco', '6'); await page.click('#cbOrc'); await esp(page, 900); await sim(page); await esp(page, 500);
    cs = await compras(); const o2 = cs.find((x) => x.fornecedor === 'Distribuidora Teste');
    ok(cs.length === 2 && o2 && o2.numero === 2 && o2.status === 'Orçamento', 'o segundo orçamento recebe o nº 2');
    await menuAcao('cancelar', o2.id, 'Cancelar');
    await page.click('.veu [data-ok]'); await esp(page, 400);
    ok((await compras()).find((x) => x.id === o2.id).status === 'Orçamento', 'cancelar sem motivo não cancela');
    await page.fill('#mmMot', 'preço mudou'); await esp(page, 250); await page.click('.veu [data-ok]', { delay: 80 }); await esp(page, 900); await sim(page); await esp(page, 500);
    const o2c = (await compras()).find((x) => x.id === o2.id);
    ok(o2c.status === 'Cancelado' && o2c.motivoCancel === 'preço mudou' && (await compras()).length === 2, 'o orçamento cancelado continua gravado, com o motivo');
    ok((await titulos()).length === 1, 'cancelar orçamento não mexe no Financeiro');
    await page.click('button[data-cbf="canceladas"]'); await esp(page, 500);
    const listaTxt = await page.evaluate(() => [...document.querySelectorAll('#svCorpo table')].map((x) => x.textContent).join(' '));
    ok(/Distribuidora Teste/.test(listaTxt) && !/Posto Teste/.test(listaTxt), 'o filtro "Canceladas" mostra só o cancelado');
    await page.click('button[data-cbf="abertas"]'); await esp(page, 400);
    /* k) as compras não entram no histórico do estoque nem na conta do saldo */
    await page.evaluate(() => T.ir('#/rebBarro'));
    const lin = await page.evaluate(() => [...document.querySelectorAll('#svCorpo table.rb-tbl tbody tr')].length);
    ok(lin === 3 && (await estoque()) === 1500, `o histórico do estoque só tem movimentos de diesel (${lin} linhas: recebimento, estorno e novo recebimento) e o saldo segue 1.500 L`);
    ok(new Set((await page.evaluate(() => T.gravados().map((x) => x.id)))).size === (await page.evaluate(() => T.gravados().length)), 'nenhum código repetido');
    /* l) primeira saída sem estoque exige autorização (nada de saldo negativo escondido) */
    semErros(erros);
    /* m) PC e celular: imagens e sem rolagem lateral */
    await page.evaluate(() => T.ir('#/compraBarro')); await page.screenshot({ path: '/tmp/diesel-pc-compra.png', fullPage: true });
    await page.evaluate(() => T.ir('#/barroExtracao')); await page.screenshot({ path: '/tmp/diesel-pc-extracao-v211.png', fullPage: false });
    await C.ctx.close();
    const M = await abrir(docs, 390);
    const mm = await M.page.evaluate(async () => { const larg = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      await T.ir('#/compraBarro'); const r = { l1: larg(), n: Object.keys(T.kpis()).length, btn: [...document.querySelectorAll('#svCorpo a.btn, #svCorpo button.btn')].map((x) => x.textContent.trim()).join('|') };
      await T.ir('#/barroExtracao'); r.l2 = larg(); r.b2 = [...document.querySelectorAll('#svCorpo a.btn, #svCorpo button.btn')].map((x) => x.textContent.trim()).join('|'); return r; });
    ok(mm.l1 <= 392 && mm.l2 <= 392, `celular: sem rolagem lateral (Compra ${mm.l1}px, Extração ${mm.l2}px)`);
    ok(/Nova compra de combustível do barro/.test(mm.btn) && /Novo abastecimento de combustível do barro/.test(mm.b2) && /Nova compra de combustível do barro/.test(mm.b2), 'no celular os botões também aparecem nos dois setores');
    await M.page.evaluate(() => T.ir('#/compraBarro')); await M.page.screenshot({ path: '/tmp/diesel-celular-compra.png', fullPage: false });
    await M.page.evaluate(() => T.ir('#/barroExtracao')); await M.page.screenshot({ path: '/tmp/diesel-celular-extracao-v211.png', fullPage: false });
    await M.ctx.close(); }


  console.log('16. Tela inicial do Setor de Combustível (como está em produção: modelo 3, barra de telas desligada): indicador e botões do diesel do barro');
  { const cfgProd = [
      ['config', 'empresa', { id: 'empresa', abasTopo: false }],
      ['config', 'aparencia', { id: 'aparencia', tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
    ];
    const C = await abrir(docs.concat(cfgProd)); const { page, erros } = C;
    const ler = () => page.evaluate(() => ({
      barra: [...document.querySelectorAll('#conteudo .sv-abas')].every((n) => n.getBoundingClientRect().height === 0),
      botoes: [...document.querySelectorAll('#svCorpo .c2-acoes-dest a.btn, #svCorpo .c2-acoes-dest button.btn, #svCorpo .sec-cab .acoes a.btn, #svCorpo .sec-cab .acoes button.btn')].map((x) => x.textContent.trim()).filter(Boolean),
      kpi: T.kpi('Diesel S10'), kpis: Object.keys(T.kpis()),
      tiles: [...document.querySelectorAll('.c2-tile')].map((t) => t.textContent.trim().replace(/\s+/g, ' ')),
    }));
    await page.evaluate(() => T.ir('#/setor-combustivel')); await esp(page, 800);
    let r = await ler();
    ok(r.barra, 'a barra de telas do alto está desligada, como no sistema de verdade (o caminho é a tela inicial)');
    ok(['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro', 'Lançar consumo de combustível do barro'].every((t) => r.botoes.includes(t)), `a tela inicial do Combustível tem os botões Novo abastecimento de combustível do barro, Nova compra de combustível do barro e Lançar consumo de combustível do barro (${r.botoes.join(' | ')})`);
    ok(r.botoes.includes('Novo abastecimento') && r.botoes.includes('Nova compra'), 'os botões dos outros combustíveis continuam lá, sem mudar');
    ok(r.kpi && /^0 L$/.test(String(r.kpi.v).trim()) && /zerado/.test(r.kpi.s), `nos indicadores principais do Combustível o diesel do barro aparece zerado (${r.kpi && r.kpi.v} · ${r.kpi && r.kpi.s})`);
    ok(r.kpis.some((n) => /^Estoque atual/.test(n)) && r.kpis.some((n) => /^Abastecido hoje/.test(n)), 'os indicadores de antes continuam (Estoque atual, Abastecido hoje…)');
    ok(r.tiles.includes('Reabastecimento do barro') && r.tiles.includes('Compra de combustível do barro'), 'Reabastecimento do barro e Compra de combustível do barro estão nos módulos da tela inicial');
    await page.screenshot({ path: '/tmp/diesel-pc-combustivel-inicio.png', fullPage: false });
    /* os botões levam às telas certas */
    await page.locator('#svCorpo a.btn', { hasText: 'Nova compra de combustível do barro' }).first().click(); await esp(page, 900);
    ok(/compraBarro/.test(await page.evaluate(() => location.hash)) && await page.locator('#cbForm').count() === 1, 'Nova compra de combustível do barro abre a compra do barro');
    await page.evaluate(() => T.ir('#/setor-combustivel'));
    await page.locator('#svCorpo a.btn', { hasText: 'Novo abastecimento de combustível do barro' }).first().click(); await esp(page, 900);
    ok(/rebBarro/.test(await page.evaluate(() => location.hash)) && await page.locator('#rbForm').count() === 1, 'Novo abastecimento de combustível do barro abre o recebimento do diesel');
    await page.evaluate(() => T.ir('#/setor-combustivel'));
    await page.locator('#svCorpo a.btn', { hasText: 'Lançar consumo de combustível do barro' }).first().click(); await esp(page, 900);
    ok(/abastBarro/.test(await page.evaluate(() => location.hash)) && await page.locator('#abForm').count() === 1, 'Lançar consumo de combustível do barro abre o lançamento dentro do Setor de Combustível (V219)');
    /* o indicador acompanha o estoque (um saldo só) */
    await receber(page, { data: hoje, hora: '07:30', litros: 3000, resp: 'Carlos Teste' });
    await page.evaluate(() => T.ir('#/setor-combustivel')); await esp(page, 700);
    r = await ler();
    ok(/^3\.000 L$/.test(String(r.kpi.v).trim()) && /último recebimento/.test(r.kpi.s), `depois do recebimento o indicador do Combustível mostra 3.000 L (${r.kpi.v})`);
    await page.evaluate(() => T.ir('#/barroExtracao'));
    ok(/^3\.000 L$/.test(String(await page.evaluate(() => T.kpi('Diesel S10').v)).trim()), 'e a Extração mostra o mesmo saldo');
    await page.evaluate(() => T.ir('#/setor-combustivel')); await page.click('a.kpi[href="#/rebBarro"]'); await esp(page, 800);
    ok(/rebBarro/.test(await page.evaluate(() => location.hash)), 'clicar no indicador leva ao Reabastecimento do barro');
    semErros(erros);
    await C.ctx.close();
    const M = await abrir(docs.concat(cfgProd), 390);
    const mm = await M.page.evaluate(async () => { const larg = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      await T.ir('#/setor-combustivel'); await T.dorme(500);
      return { l: larg(), b: [...document.querySelectorAll('#svCorpo a.btn')].map((x) => x.textContent.trim()), k: (T.kpi('Diesel S10') || {}).v }; });
    ok(mm.l <= 392 && ['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro', 'Lançar consumo de combustível do barro'].every((t) => mm.b.includes(t)) && /^0 L$/.test(String(mm.k).trim()), `celular: os botões e o indicador aparecem, sem rolagem lateral (${mm.l}px)`);
    await M.page.screenshot({ path: '/tmp/diesel-celular-combustivel-inicio.png', fullPage: false });
    await M.ctx.close(); }


  console.log('17. Consumo do barro dentro do Combustível (V219): máquina, litros e custo, nos dois setores, sem lançar duas vezes');
  { const cfgProd = [
      ['config', 'empresa', { id: 'empresa', abasTopo: false }],
      ['config', 'aparencia', { id: 'aparencia', tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
    ];
    const C = await abrir(docs.concat(cfgProd)); const { page, erros } = C;
    const abast = () => page.evaluate(() => T.gravados().filter((x) => x.tipo === 'saida' && x.origem === 'abastecimento'));
    const saidasExt = () => page.evaluate(() => T.gravados().filter((x) => x.tipo === 'saida' && x.extId));
    const estoque = () => page.evaluate(() => T.num(T.kpi('Estoque atual').v));
    const motivo = async (txt, botao) => { await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill(txt); await page.locator('.veu button', { hasText: botao }).click({ delay: 80 }); await esp(page, 900); await sim(page); await esp(page, 500); };
    /* diesel comprado a R$ 6,20 e recebido (4.000 L): o preço do litro vem da compra */
    await page.evaluate(async ({ d }) => {
      const base = { combustivel: 'Diesel S10', criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
      await gravar('barroDsl', { id: 'cpT1', tipo: 'compra', data: d, numero: 1, fornecedor: 'Posto Teste', litros: 4000, precoL: 6.2, total: 24800, status: 'Comprado', ...base }, null);
      await gravar('barroDsl', { id: 'enT1', tipo: 'entrada', data: d, hora: '06:30', litros: 4000, responsavel: 'Carlos Teste', compraId: 'cpT1', estAnt: 0, qtdAdd: 4000, estNovo: 4000, ...base }, null);
    }, { d: D1 });
    await esp(page, 600);
    /* a) a opção nova no alto do Combustível, o botão e o indicador na tela inicial */
    const a = await page.evaluate(async () => { await T.ir('#/setor-combustivel'); return { abas: T.abas(), b: [...document.querySelectorAll('#svCorpo a.btn')].map((x) => x.textContent.trim()), k: T.kpi('Consumo do barro'), d: T.kpi('Diesel S10 · tanque') }; });
    ok(a.abas[1] === 'Reabastecimento do barro' && a.abas[2] === 'Compra de combustível do barro' && a.abas[3] === 'Consumo de combustível do barro', `"Consumo de combustível do barro" vem logo depois de "Compra de combustível do barro" (${a.abas.slice(0, 5).join(' · ')})`);
    ok(a.k && /^0 L$/.test(String(a.k.v).trim()) && /R\$\s*0,00/.test(a.k.s), `a tela inicial mostra "Consumo do barro · hoje" com litros e custo (${a.k && a.k.v} · ${a.k && a.k.s})`);
    ok(/^4\.000 L$/.test(String(a.d.v).trim()), 'o indicador do tanque mostra os 4.000 L recebidos');
    await page.locator('#svCorpo a.btn', { hasText: 'Lançar consumo de combustível do barro' }).first().click(); await esp(page, 900);
    ok(/abastBarro/.test(await page.evaluate(() => location.hash)) && await page.locator('#abForm').count() === 1, 'Lançar consumo de combustível do barro abre o lançamento aqui mesmo, no Combustível');
    const ids = await page.evaluate(() => ['abMaq', 'abData', 'abHora', 'abLitros', 'abPreco', 'abOper', 'abResp', 'abObs', 'abOk'].map((i) => !!document.getElementById(i)));
    ok(ids.every(Boolean), 'campos: máquina, data, horário, litros, preço por litro, operador, responsável e observações');
    const kn = await page.evaluate(() => Object.keys(T.kpis()));
    ok(kn.length === 4 && /^Estoque atual/.test(kn[0]) && /^Preço do litro/.test(kn[1]) && /^Consumo hoje/.test(kn[2]) && /^Consumo em/.test(kn[3]), `quatro indicadores: estoque, preço do litro, consumo hoje e no mês (${kn.join(' · ')})`);
    /* b) preço do litro e custo na hora */
    /* o diesel do barro tem preço próprio: o campo começa vazio e o preço é digitado em cada lançamento */
    ok(await page.inputValue('#abPreco') === '' && /6,2/.test(await page.getAttribute('#abPreco', 'placeholder')), `o preço do litro começa vazio (só sugere R$ 6,20 das compras do barro): "${await page.inputValue('#abPreco')}"`);
    ok(await page.locator('#abUsar').count() === 1, 'existe o botão "Usar" a média das compras do barro, se o dono quiser');
    await page.selectOption('#abMaq', 'l_esc'); await esp(page, 500);
    await page.fill('#abLitros', '100'); await esp(page, 250);
    await page.evaluate(() => { window.JB_SEM_COMP1 = true; }); /* V227: cada abastecimento agora abre o ticket; aqui o assunto é o diesel, então liga o jeito antigo */
    await page.click('#abOk'); await esp(page, 500); await sim(page);
    ok((await abast()).length === 0, 'sem digitar o preço do litro o abastecimento não é gravado (não usa o preço do diesel da fábrica)');
    await page.fill('#abPreco', '6.2'); await esp(page, 250);
    const calc = await page.textContent('#abCalc');
    ok(/R\$\s*620,00/.test(calc) && /3\.900 L/.test(calc), `mostra o custo (100 L × R$ 6,20 = R$ 620,00) e o estoque depois (3.900 L): ${calc.replace(/\s+/g, ' ').slice(0, 160)}`);
    /* c) validações: nada é gravado se faltar dado */
    await page.selectOption('#abMaq', ''); await esp(page, 400); await page.fill('#abLitros', '100'); await page.fill('#abPreco', '6.2');
    await page.evaluate(() => { window.JB_SEM_COMP1 = true; }); /* V227: cada abastecimento agora abre o ticket; aqui o assunto é o diesel, então liga o jeito antigo */
    await page.click('#abOk'); await esp(page, 500); await sim(page);
    ok((await abast()).length === 0, 'sem escolher a máquina o abastecimento não é gravado');
    /* d) lançar */
    await page.selectOption('#abMaq', 'l_esc'); await esp(page, 400); await page.fill('#abLitros', '100'); await page.fill('#abPreco', '6.2'); await page.fill('#abOper', 'André'); await esp(page, 200);
    await page.evaluate(() => { window.JB_SEM_COMP1 = true; }); /* V227: cada abastecimento agora abre o ticket; aqui o assunto é o diesel, então liga o jeito antigo */
    await page.click('#abOk'); await esp(page, 900); await sim(page); await esp(page, 700);
    let ab = await abast();
    ok(ab.length === 1 && ab[0].litros === 100 && ab[0].precoL === 6.2 && ab[0].custo === 620 && ab[0].localId === 'l_esc' && ab[0].operador === 'André' && ab[0].combustivel === 'Diesel S10', 'fica gravado um abastecimento: Escavadeira, 100 L, R$ 6,20 o litro, custo R$ 620,00, operador André');
    ok((await estoque()) === 3900, 'o estoque do tanque cai para 3.900 L');
    let tx = await page.evaluate(() => T.txt());
    ok(/Escavadeira Teste/.test(tx) && /620,00/.test(tx) && /Anular/.test(tx), 'a lista do mês mostra a máquina, o custo e o botão Anular');
    ok(/100 L/.test((await page.evaluate(() => T.kpi('Consumo hoje'))).v) && /620,00/.test((await page.evaluate(() => T.kpi('Consumo hoje'))).s), 'o indicador "Consumo hoje" mostra 100 L e R$ 620,00');
    /* e) o mesmo saldo e o mesmo lançamento aparecem no Reabastecimento do barro e na Extração */
    await page.evaluate(() => T.ir('#/rebBarro'));
    tx = await page.evaluate(() => T.txt());
    ok(/Abastecimento de máquina/.test(tx) && /620,00/.test(tx) && (await estoque()) === 3900, 'o Reabastecimento do barro mostra o abastecimento e o mesmo saldo (3.900 L)');
    await page.evaluate(() => T.ir('#/barroExtracao'));
    const ex1 = await page.evaluate(() => ({ k: T.kpi('Diesel S10').v, t: T.txt() }));
    ok(/3\.900 L/.test(ex1.k) && /Abastecimentos do tanque do barro/.test(ex1.t) && /Escavadeira Teste/.test(ex1.t) && /620,00/.test(ex1.t), 'a Extração mostra o mesmo saldo e o abastecimento com o custo, sem lançar de novo');
    /* f) a linha da máquina na Extração puxa os litros e o custo sozinha (sem segunda saída do tanque) */
    await page.evaluate(async () => { BARRO_V57.setRX(null); await T.ir('#/barroLanc'); });
    await page.evaluate(() => T.ir('#/barroExt/nova'));
    await page.fill('#xData', hoje); await page.selectOption('#xJaz', 'jz1');
    await page.selectOption('#xCar select[data-cc="motoristaId"]', 'mt1'); await page.fill('#xCar input[data-cc="qtd"]', '10');
    await page.click('button[data-madd="l_esc"]'); await esp(page, 600);
    const cel = await page.evaluate(() => (document.getElementById('xMaq') || {}).textContent.replace(/\s+/g, ' '));
    const lit = await page.evaluate(() => { const i = document.querySelector('#xMaq input[readonly]'); return i ? i.value : null; });
    ok(/1 abastecimento/.test(cel) && /620,00/.test(cel) && /100 L do tanque do barro/.test(cel) && lit === '100', `a linha da máquina puxa 100 L e R$ 620,00 dos abastecimentos do Combustível (${cel.slice(0, 200)})`);
    await page.click('#xOk'); await esp(page, 900); await sim(page); await esp(page, 700);
    ok((await page.evaluate(() => T.extGravadas().length)) === 1 && (await saidasExt()).length === 0, 'a extração é salva sem criar outra saída do tanque (o diesel não sai duas vezes)');
    await page.evaluate(() => T.ir('#/rebBarro'));
    ok((await estoque()) === 3900, 'depois de salvar a extração o estoque continua 3.900 L');
    await page.evaluate(() => T.ir('#/barroCusto'));
    ok(/620,00/.test(await page.evaluate(() => T.txt())), 'o custo do barro já inclui o diesel da máquina (R$ 620,00 de combustível)');
    /* g) preço médio ponderado: mais 2.000 L a R$ 7,00 */
    await page.evaluate(async ({ d }) => {
      const base = { combustivel: 'Diesel S10', criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
      await gravar('barroDsl', { id: 'cpT2', tipo: 'compra', data: d, numero: 2, fornecedor: 'Posto Teste', litros: 2000, precoL: 7, total: 14000, status: 'Comprado', ...base }, null);
      await gravar('barroDsl', { id: 'enT2', tipo: 'entrada', data: d, hora: '07:00', litros: 2000, responsavel: 'Carlos Teste', compraId: 'cpT2', estAnt: 3900, qtdAdd: 2000, estNovo: 5900, ...base }, null);
    }, { d: hoje });
    await esp(page, 500);
    await page.evaluate(() => T.ir('#/abastBarro'));
    /* no mesmo dia o recebimento vale antes do consumo (como no histórico): 4.000 L a R$ 6,20 + 2.000 L a R$ 7,00 → média = (4.000 × 6,20 + 2.000 × 7,00) ÷ 6.000 */
    const med = Math.round(((4000 * 6.2 + 2000 * 7) / 6000) * 10000) / 10000;
    await page.click('#abUsar'); await esp(page, 500);
    ok(Math.abs(+(await page.inputValue('#abPreco')) - med) < 0.00015, `"Usar" põe a média ponderada das compras do barro (R$ ${med.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}): ${await page.inputValue('#abPreco')}`);
    /* cada lançamento guarda o preço que foi digitado: um novo lançamento com outro preço não muda o primeiro */
    await page.selectOption('#abMaq', 'l_esc'); await esp(page, 400); await page.fill('#abPreco', '7.5'); await page.fill('#abLitros', '10'); await esp(page, 250);
    await page.evaluate(() => { window.JB_SEM_COMP1 = true; }); /* V227: cada abastecimento agora abre o ticket; aqui o assunto é o diesel, então liga o jeito antigo */
    await page.click('#abOk'); await esp(page, 900); await sim(page); await esp(page, 700);
    ab = await abast();
    const p1 = ab.find((x) => x.litros === 100), p2 = ab.find((x) => x.litros === 10);
    ok(p1 && p2 && p1.precoL === 6.2 && p1.custo === 620 && p2.precoL === 7.5 && p2.custo === 75, 'cada lançamento fica com o preço digitado nele (6,20 e 7,50): o primeiro não muda');
    ab = (await abast()).filter((x) => x.litros === 10); await page.evaluate(() => T.ir('#/abastBarro')); await esp(page, 400);
    await page.locator('tr', { has: page.locator(`button[data-abx="${ab[0].id}"]`) }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: /^\s*Anular\s*$/ }).first().click(); await esp(page, 500);
    await motivo('teste do preço', 'Anular abastecimento'); await esp(page, 600);
    ab = (await abast()).filter((x) => x.litros === 100);
    /* h) anular: o diesel volta ao tanque, o histórico fica e a Extração deixa de puxar */
    /* a ação principal da linha fica à vista; as outras ficam no menu "⋯" (padrão das listas do programa) */
    await page.locator('tr', { has: page.locator(`button[data-abx="${ab[0].id}"]`) }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: /^\s*Anular\s*$/ }).first().click(); await esp(page, 500);
    await motivo('lançado errado', 'Anular abastecimento');
    ab = await abast();
    const a100 = ab.find((x) => x.litros === 100);
    ok(ab.length === 2 && a100 && a100.anulada === true && a100.motivoAnulada === 'lançado errado' && ab.every((x) => x.anulada), 'anular marca o lançamento como anulado, com o motivo, e não apaga (os dois ficam no histórico)');
    ok((await estoque()) === 6000, 'o diesel volta ao tanque (6.000 L)');
    ok(/anulado/.test(await page.evaluate(() => T.txt())) && (await page.locator('button[data-abx]').count()) === 0, 'o anulado fica na lista, marcado, sem o botão Anular');
    ok(/0 L/.test((await page.evaluate(() => T.kpi('Consumo hoje'))).v), 'o consumo do dia volta a 0 L');
    /* i) saldo negativo: só com autorização e motivo */
    await page.selectOption('#abMaq', 'l_esc'); await esp(page, 400); await page.fill('#abLitros', '7000'); await page.fill('#abPreco', '6.2'); await esp(page, 200);
    await page.evaluate(() => { window.JB_SEM_COMP1 = true; }); /* V227: cada abastecimento agora abre o ticket; aqui o assunto é o diesel, então liga o jeito antigo */
    await page.click('#abOk'); await esp(page, 700); await page.evaluate(() => { window.JB_SEM_COMP1 = false; });
    /* 7.000 L é bem mais que um abastecimento comum: primeiro o aviso, depois a autorização do saldo negativo */
    await page.locator('.veu button', { hasText: /^\s*Lançar\s*$/ }).click({ delay: 80 }); await esp(page, 700);
    await page.locator('.veu button', { hasText: 'Autorizar e lançar' }).click({ delay: 80 }); await esp(page, 600);
    ok((await abast()).filter((x) => !x.anulada).length === 0, 'abastecimento maior que o saldo: sem motivo não é gravado');
    await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill('diesel chega amanhã');
    await page.locator('.veu button', { hasText: 'Autorizar e lançar' }).click({ delay: 80 }); await esp(page, 1000); await sim(page); await esp(page, 600);
    const neg = (await abast()).filter((x) => !x.anulada);
    ok(neg.length === 1 && neg[0].litros === 7000 && neg[0].aut && neg[0].aut.motivo === 'diesel chega amanhã', 'com a autorização e o motivo, o abastecimento é gravado e a autorização fica nele');
    ok((await estoque()) === -1000, 'o tanque fica em −1.000 L, à vista');
    semErros(erros);
    await C.ctx.close();
    /* j) celular */
    const M = await abrir(docs.concat(cfgProd), 390);
    const mm = await M.page.evaluate(async () => { const larg = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      await T.ir('#/abastBarro'); await T.dorme(500);
      return { l: larg(), f: !!document.getElementById('abForm'), tit: (document.querySelector('#svCorpo h1') || {}).textContent }; });
    ok(mm.l <= 392 && mm.f && mm.tit === 'Consumo de combustível do barro', `celular: a tela abre com o formulário, sem rolagem lateral (${mm.l}px)`);
    await M.page.screenshot({ path: '/tmp/diesel-celular-consumo-barro.png', fullPage: false });
    await M.ctx.close();
    const P = await abrir(docs.concat(cfgProd), 1280);
    await P.page.evaluate(async () => { await T.ir('#/abastBarro'); });
    await P.page.screenshot({ path: '/tmp/diesel-pc-consumo-barro.png', fullPage: false });
    await P.ctx.close(); }

  console.log('18. V221: só as máquinas do Barro nas listas; nomes dos botões; fornecedor da compra do cadastro, com cadastro na hora');
  { const M = await abrir(docs.concat([]), 1280); const { page } = M;
    await page.evaluate(() => T.ir('#/abastBarro')); await esp(page, 500);
    const ops = await page.$$eval('#abMaq option', (o) => o.map((x) => x.textContent.trim()).filter((x) => x && !/^—/.test(x)));
    ok(ops.length === 1 && /Escavadeira Teste/.test(ops[0]) && !ops.some((x) => /Caminhão/.test(x)), `Consumo de combustível do barro: a lista mostra só a máquina cadastrada no Barro (${ops.join(' | ')})`);
    const bt = await page.$$eval('#svCorpo .btn', (b) => b.map((x) => x.textContent.trim()));
    ok(['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro', 'Lançar consumo de combustível do barro'].every((n) => bt.some((x) => x.includes(n))), `botões com o nome certo (${bt.filter((x) => /barro/.test(x)).join(' | ')})`);
    const ab = await page.evaluate(() => T.abas().map((a) => (typeof a === 'string' ? a : a.l || a.nome || '')));
    ok(!ab.some((x) => /^(Compra|Consumo|Reabastecimento) barro$/.test(x)), 'nenhuma tela com "barro" colado na frente do nome');
    await page.evaluate(async () => { BARRO_V57.setRX(null); await T.ir('#/barroLanc'); await T.ir('#/barroExt/nova'); }); await esp(page, 500);
    const chips = await page.$$eval('button[data-madd]', (b) => b.map((x) => x.textContent.trim()));
    await page.click('#xAddM'); await esp(page, 300);
    const opx = await page.$$eval('select[data-mm="localId"] option', (o) => o.map((x) => x.textContent.trim()).filter((x) => x && !/^Selecione/.test(x)));
    ok(chips.length === 1 && /Escavadeira Teste/.test(chips[0]) && opx.length === 1 && /Escavadeira Teste/.test(opx[0]), `Lançar extração: atalhos e lista só com a máquina do Barro (${chips.join(' | ')} / ${opx.join(' | ')})`);
    /* compra: fornecedor do cadastro do Combustível */
    await page.evaluate(() => T.ir('#/compraBarro')); await esp(page, 500);
    const fo = await page.$$eval('#cbForn option', (o) => o.map((x) => x.textContent.trim()).filter((x) => x && !/^—/.test(x)));
    ok(fo.includes('Posto Antigo Teste') && !fo.includes('Lenhador Teste'), `fornecedor escolhido no cadastro do Combustível (${fo.join(' | ')})`);
    ok(await page.locator('#cbFornN').count() === 0, 'sem o campo solto de nome: o fornecedor sempre vem do cadastro');
    await novoForn(page, 'Posto Novo Auto');
    const f1 = await page.evaluate(() => DATA.fornecedores.filter((f) => f.nome === 'Posto Novo Auto'));
    const sel = await page.inputValue('#cbForn');
    ok(f1.length === 1 && f1[0].setor === 'combustivel' && f1[0].situacao === 'Ativo' && sel === f1[0].id, 'cadastrado na hora em Fornecedores do Combustível e já escolhido na compra');
    await page.fill('#cbLitros', '800'); await page.fill('#cbPreco', '6.5'); await page.click('#cbOrc'); await esp(page, 900); await sim(page); await esp(page, 600);
    const cs = await page.evaluate(() => T.gravados().filter((x) => x.tipo === 'compra'));
    ok(cs.length === 1 && cs[0].fornecedorId === f1[0].id && cs[0].fornecedor === 'Posto Novo Auto', 'o orçamento guarda o fornecedor do cadastro (id e nome)');
    /* mesmo nome de novo: usa o que existe, não duplica */
    await novoForn(page, 'posto novo auto');
    const f2 = await page.evaluate(() => DATA.fornecedores.filter((f) => /posto novo auto/i.test(f.nome)).length);
    ok(f2 === 1 && await page.inputValue('#cbForn') === f1[0].id, 'o mesmo nome não cria outro cadastro (usa o que já existe)');
    await page.screenshot({ path: '/tmp/diesel-pc-compra-fornecedor.png', fullPage: false });
    await M.ctx.close(); }
  { /* sem nenhuma máquina do Barro: aviso e caminho para cadastrar */
    const M = await abrir(docs.filter((d) => d[1] !== 'l_esc'), 1280); const { page } = M;
    await page.evaluate(() => T.ir('#/abastBarro')); await esp(page, 500);
    ok(/Nenhuma máquina cadastrada no Barro/.test(await page.textContent('#abBloco')) && await page.locator('#abBloco a[href="#/barroMaq"]').count() === 1, 'sem máquina do Barro: aviso com o caminho para cadastrar (Máquinas e hora-máquina)');
    await M.ctx.close(); }

  await A.ctx.close();
} catch (e) {
  console.log('  ✘ o teste parou: ' + (e && e.stack || e)); falhas++;
}
await browser.close(); http.close();
console.log(`\nReabastecimento do barro × Compra × Extração (V210/V215): ${passou} aprovados, ${falhas} falharam.`);
process.exit(falhas ? 1 : 0);
