#!/usr/bin/env node
// V250 (14/12/2026, pedido do Jeferson): Relatório gerencial de entradas e saídas do Almoxarifado, dia a dia (só consulta).
// No navegador, com o programa REAL (saida/claude.html) e o banco central SIMULADO. Só dados fictícios, em memória.
// Confere: o que entra e o que sai, soma por unidade de medida (nunca misturada), compra cancelada fora, acerto de contagem fora,
// devolução à parte, valor "sem valor"/estimado, filtros, ordem dos dias, expandir e recolher, PDF e Excel com os filtros,
// celular sem rolagem lateral, e que NENHUM registro do Almoxarifado muda.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-entradas-saidas.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hoje = iso(new Date());
const ontem = iso(new Date(Date.now() - 864e5));
const mes = hoje.slice(0, 7);
const foto = { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 };
const base0 = { jbt: 'item', foto, ativo: true, data: ontem, criadoEm: '2026-11-01T09:00:00.000Z' };
const T = (h, m = 0) => `${ontem}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`;
const T2 = (h, m = 0) => `${hoje}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`;
const reg = {
  i_cim: { ...base0, id: 'i_cim', codigo: 'MAT-701', nome: 'Cimento teste', categoria: 'Peças e manutenção', unidade: 'unidade' },
  i_oleo: { ...base0, id: 'i_oleo', codigo: 'LUB-702', nome: 'Óleo lubrificante teste', categoria: 'Peças e manutenção', unidade: 'litro' },
  i_arroz: { ...base0, id: 'i_arroz', codigo: 'COZ-703', nome: 'Arroz teste', categoria: 'Cozinha', unidade: 'kg' },
  f_a: { id: 'f_a', jbt: 'fornecedor', nome: 'Empresa A Teste', ativo: true, criadoEm: '2026-11-01T09:00:00.000Z' },
  f_b: { id: 'f_b', jbt: 'fornecedor', nome: 'Empresa B Teste', ativo: true, criadoEm: '2026-11-01T09:00:00.000Z' },
  /* ontem: compra de 50 cimentos a R$ 30 (nota 123) */
  e1: { id: 'e1', jbt: 'entrada', data: ontem, fornecedorId: 'f_a', nota: '123', frete: 0, total: 1500, recebedor: 'Pessoa Fictícia', obs: 'entrega da manhã', criadoEm: T(8), criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_cim', qtd: 50, preco: 30 }] },
  /* ontem: óleo (R$ 10 × 20 = 200 + frete 20) e arroz SEM preço */
  e2: { id: 'e2', jbt: 'entrada', data: ontem, fornecedorId: 'f_b', nota: '456', frete: 20, total: 220, criadoEm: T(9), criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_oleo', qtd: 20, preco: 10 }, { itemId: 'i_arroz', qtd: 10, preco: '' }] },
  /* hoje: compra CANCELADA — não pode aparecer */
  e3: { id: 'e3', jbt: 'entrada', data: hoje, fornecedorId: 'f_a', nota: '999', frete: 0, total: 999, cancelado: true, criadoEm: T2(7), criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_cim', qtd: 999, preco: 1 }] },
  /* hoje: entrada sem compra com preço e outra sem preço */
  a1: { id: 'a1', jbt: 'ajuste', itemId: 'i_cim', tipo: 'entrada', qtd: 10, precoUnit: 5, data: hoje, motivo: 'Sobra de obra teste', responsavel: 'Pessoa Fictícia', criadoEm: T2(8), criadoPor: 'u_DONO' },
  a2: { id: 'a2', jbt: 'ajuste', itemId: 'i_oleo', tipo: 'entrada', qtd: 3, data: hoje, motivo: 'Doação teste', criadoEm: T2(8, 5), criadoPor: 'u_DONO' },
  /* hoje: acerto de contagem do inventário — NÃO é movimento (fica de fora e é avisado) */
  a3: { id: 'a3', jbt: 'ajuste', itemId: 'i_cim', tipo: 'saida', qtd: 2, inventarioId: 'inv1', data: hoje, motivo: 'Acerto de contagem', criadoEm: T2(8, 10), criadoPor: 'u_DONO' },
  /* hoje: saída por ajuste do arroz (sem custo conhecido) */
  a4: { id: 'a4', jbt: 'ajuste', itemId: 'i_arroz', tipo: 'saida', qtd: 1, data: hoje, motivo: 'Estragou', responsavel: 'Pessoa Fictícia', criadoEm: T2(8, 15), criadoPor: 'u_DONO' },
  /* requisições */
  r1: { id: 'r1', jbt: 'saida', numero: 1, data: ontem, setor: 'Cozinha', solicitante: 'Pessoa Fictícia', autorizado: 'Chefe Fictício', entregador: 'Paulo', finalidade: 'obra da cozinha', criadoEm: T(10), criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_cim', qtd: 5, custoUnit: 30, custoTotal: 150 }] },
  r2: { id: 'r2', jbt: 'saida', numero: 2, data: hoje, setor: 'Administrativo', solicitante: 'Outra Pessoa', finalidade: 'manutenção', criadoEm: T2(10), criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_oleo', qtd: 4, custoUnit: 10, custoTotal: 40 }, { itemId: 'i_arroz', qtd: 2, custoUnit: 0, custoTotal: 0 }] },
  /* devolução de 1 cimento da requisição 1 */
  d1: { id: 'd1', jbt: 'devolucao', saidaId: 'r1', data: hoje, obs: 'sobrou', criadoEm: T2(11), criadoPor: 'u_DONO', itens: [{ itemId: 'i_cim', qtd: 1 }] },
  /* EPI entregue (valor = custo médio atual: marcado como estimado) */
  p1: { id: 'p1', jbt: 'epi', funcId: 'func_x', itemId: 'i_cim', qtd: 1, motivo: 'Troca', data: hoje, criadoEm: T2(12), criadoPor: 'u_DONO' },
};
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const grupos = {};
Object.values(reg).forEach((r) => { const k = mes + '-s' + (hashTxt(r.id) % 6); (grupos[k] = grupos[k] || { chave: k, items: {} }).items[r.id] = r; });
const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }]];
Object.entries(grupos).forEach(([k, d]) => docs.push(['alm', k, d]));

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.almSaidas.length === 2 && DATA.almEntradas.length === 3, null, { timeout: 30000 });
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); await page.waitForTimeout(350); };
  const snap = () => page.evaluate(() => JSON.stringify(['almItens', 'almFornecedores', 'almEntradas', 'almSaidas', 'almDevolucoes', 'almAjustes', 'almEpis', 'almEmprestimos', 'almInventarios'].map((k) => DATA[k])));
  const antes = await snap();
  const fixar = (o) => page.evaluate((o) => { const U = ALM_ES_V250.UE; Object.assign(U, { ini: true, de: '', ate: '', tipo: '', grupo: '', prod: '', cod: '', forn: '', dest: '', resp: '', modo: 'qtd', n: 31, todos: null }, o); U.abertos.clear(); U.fechados.clear(); }, o);

  console.log('1. O relatório existe, abre dentro de Relatórios e só lê');
  await fixar({ de: ontem, ate: hoje });
  await ir('#/almRel', '#svCorpo');
  const card = await page.evaluate(() => { const a = document.querySelector('[data-es-card] a'); return a ? a.getAttribute('href') : ''; });
  ok(card === '#/almRelES', 'a tela Relatórios do Almoxarifado tem o atalho "Entradas e saídas por dia"');
  const aba = await page.evaluate(() => { const on = document.querySelector('.dir-aba.on'); return on ? on.textContent.trim() : ''; });
  ok(/Relat/.test(aba), 'a aba Relatórios fica marcada na tela Relatórios');
  await ir('#/almRelES', '.es-dia');
  const aba2 = await page.evaluate(() => { const on = document.querySelector('.dir-aba.on'); return on ? on.textContent.trim() : ''; });
  ok(/Relat/.test(aba2), 'com o relatório aberto, a aba Relatórios continua marcada');

  console.log('2. O que entra e o que sai (dados reais, sem inventar)');
  const M = await page.evaluate(() => { const M = ALM_ES_V250.montar(); return { ent: M.ent.map((x) => ({ id: x.id, nome: x.nome, qtd: x.qtd, un: x.un, vt: x.vt, vu: x.vu, forn: x.forn, doc: x.doc, sub: x.sub, auto: x.auto, dia: x.dia })), sai: M.sai.map((x) => ({ id: x.id, nome: x.nome, qtd: x.qtd, un: x.un, vt: x.vt, auto: x.auto, dest: x.destino, sub: x.sub, dia: x.dia })), dev: M.dev.map((x) => ({ qtd: x.qtd, vt: x.vt, dia: x.dia })), rE: M.rEnt, rS: M.rSai, rD: M.rDev, fora: M.fora, n: M.L.length, ids: M.L.map((x) => x.id), dias: M.dias.map((g) => g.dia), todos: M.tudo.length }; });
  ok(M.ent.length === 5, `5 linhas de entrada: 3 compras + 2 entradas sem compra (deu ${M.ent.length})`);
  ok(!M.ent.some((x) => x.qtd === 999), 'a compra CANCELADA não aparece');
  ok(M.sai.length === 5, `5 linhas de saída: 1 + 2 requisições, 1 saída por ajuste e 1 EPI (deu ${M.sai.length})`);
  ok(M.dev.length === 1, 'a devolução aparece à parte');
  ok(!M.ids.some((i) => /a3/.test(i)), 'o acerto de contagem do inventário não entra como movimento');
  ok(M.fora.acertos === 1, 'o rodapé avisa 1 acerto de contagem que ficou de fora');
  ok(new Set(M.ids).size === M.ids.length, 'nenhuma linha aparece duas vezes');
  const e1 = M.ent.find((x) => x.id.startsWith('ee1'));
  ok(e1 && e1.qtd === 50 && e1.vt === 1500 && e1.forn === 'Empresa A Teste' && e1.doc === 'NF 123' && e1.un === 'un', 'compra 1: 50 un, R$ 1.500, fornecedor e nota certos');
  const eo = M.ent.find((x) => x.id.startsWith('ee2.0'));
  ok(eo && eo.vt === 220 && eo.vu === 10, 'compra 2 (óleo): R$ 200 + frete R$ 20 = R$ 220; o valor unitário é o preço do lançamento (R$ 10)');
  const ea = M.ent.find((x) => x.id.startsWith('ee2.1'));
  ok(ea && ea.vt === null && ea.vu === null, 'arroz sem preço fica "sem valor" (nada é preenchido)');
  ok(M.rE.valor === 1770 && M.rE.semValor === 2, `valor das entradas = R$ 1.500 + 220 + 50 = R$ 1.770, com 2 sem valor (deu ${M.rE.valor} / ${M.rE.semValor})`);
  ok(/60 un/.test(M.rE.un) && /23 litro/.test(M.rE.un) && /10 kg/.test(M.rE.un) && !/93/.test(M.rE.un), `unidades separadas: ${M.rE.un}`);
  const epi = M.sai.find((x) => x.sub === 'epi');
  ok(epi && epi.auto === true && epi.vt > 0, 'EPI entregue vale o custo médio atual e vem marcado como estimado (~)');
  ok(M.rS.valor === 190 + epi.vt && M.rS.semValor === 2, `valor das saídas = R$ 150 + 40 + EPI ${epi && epi.vt} (deu ${M.rS.valor}; sem valor: ${M.rS.semValor})`);
  ok(M.rD.n === 1 && M.rS.n === 5, 'devolução não é descontada das saídas (continuam 5)');
  ok(M.rS.estim === 1, 'só o EPI é estimado nas saídas');
  ok(M.dias.length === 2 && M.dias[0] === ontem && M.dias[1] === hoje, 'dois dias com movimento, em ordem de data');
  const dest = M.sai.find((x) => x.id.startsWith('sr1'));
  ok(dest && dest.dest === 'Cozinha' && dest.qtd === 5 && dest.vt === 150, 'requisição 1: 5 un para a Cozinha, R$ 150');
  ok(M.todos >= M.n, 'o relatório mostra no máximo o que existe');

  console.log('3. Filtros');
  const cont = (o) => page.evaluate((o) => { const U = ALM_ES_V250.UE; Object.assign(U, { de: '', ate: '', tipo: '', grupo: '', prod: '', cod: '', forn: '', dest: '', resp: '' }, o); const M = ALM_ES_V250.montar(); return { n: M.L.length, ids: M.L.map((x) => x.id), dias: M.dias.length }; }, o);
  const f1 = await cont({ de: ontem, ate: ontem });
  ok(f1.dias === 1 && f1.n === 4 && f1.ids.every((i) => /^(ee1|ee2|sr1)/.test(i)), 'um dia só (data específica): as 2 compras e a requisição do dia anterior (4 linhas)');
  const f2 = await cont({ de: ontem, ate: hoje, tipo: 'ent' });
  ok(f2.n === 5 && f2.ids.every((i) => /^(ee|aa)/.test(i)), 'só entradas');
  const f3 = await cont({ de: ontem, ate: hoje, tipo: 'sai' });
  ok(f3.n === 6, `só saídas: 5 saídas + 1 devolução (que é do lado das saídas) (deu ${f3.n})`);
  const f4 = await cont({ de: ontem, ate: hoje, forn: 'Empresa A Teste' });
  ok(f4.n === 1, 'fornecedor: só a compra da Empresa A');
  const f5 = await cont({ de: ontem, ate: hoje, prod: 'oleo' });
  ok(f5.n >= 3 && f5.ids.length === f5.n, 'produto "oleo" acha "Óleo lubrificante" (sem diferenciar acento)');
  const f6 = await cont({ de: ontem, ate: hoje, cod: 'COZ-703' });
  ok(f6.n >= 3, 'código do produto');
  const f7 = await cont({ de: ontem, ate: hoje, dest: 'Cozinha' });
  ok(f7.n === 1, 'destino: só a requisição para a Cozinha');
  const f8 = await cont({ de: ontem, ate: hoje, grupo: 'Cozinha' });
  ok(f8.n > 0 && f8.n < M.n, 'grupo Cozinha separa o que é da cozinha');
  const f9 = await cont({ de: '2000-01-01', ate: '2000-01-31' });
  ok(f9.n === 0, 'período sem movimento fica vazio');

  console.log('4. A tela: dias em ordem, entradas e saídas separadas, expandir e recolher');
  await fixar({ de: ontem, ate: hoje });
  await ir('#/almRelES', '.es-dia');
  const d = await page.evaluate(() => ({ dias: [...document.querySelectorAll('.es-dia')].map((e) => e.dataset.dia), abertos: [...document.querySelectorAll('.es-dia.aberto')].length, txt: document.querySelector('#svCorpo').innerText, resumo: [...document.querySelectorAll('.resumo > div')].map((x) => x.innerText.replace(/\n/g, ' ')) }));
  ok(d.dias.length === 2 && d.dias[0] < d.dias[1], 'os dias aparecem do mais antigo para o mais novo');
  ok(d.abertos === 2, 'com poucos dias, todos já abrem');
  const fmt = (s) => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
  ok(d.txt.includes('DIA ' + fmt(ontem) + ' – ENTRADAS') && d.txt.includes('DIA ' + fmt(ontem) + ' – SAÍDAS'), 'o dia anterior tem os blocos ENTRADAS e SAÍDAS');
  ok(d.txt.includes('DIA ' + fmt(hoje) + ' – DEVOLUÇÕES'), 'a devolução fica num bloco próprio');
  ok(await page.evaluate(() => !!document.querySelector('.es-bloco.ent') && !!document.querySelector('.es-bloco.sai') && !!document.querySelector('.es-bloco.dev')), 'blocos com cores diferentes (entrada, saída, devolução)');
  ok(/R\$\s*1\.770,00/.test(d.txt) && /Empresa A Teste/.test(d.txt) && /NF 123/.test(d.txt) && /Cozinha/.test(d.txt), 'valores, fornecedor, nota e destino aparecem');
  ok(/sem valor/.test(d.txt), 'lançamento sem valor aparece como "sem valor"');
  ok(/Fora deste relatório/.test(d.txt) && /1 acerto de contagem/.test(d.txt), 'rodapé avisa o que ficou de fora');
  ok(/Devoluções ao estoque no período/.test(d.txt), 'resumo do período mostra as devoluções à parte');
  await page.evaluate(() => document.querySelector('[data-es-todos="fechar"]').click());
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => [...document.querySelectorAll('.es-dia-c')].every((c) => c.hidden)), '"Recolher todos" fecha os dias');
  await page.evaluate(() => document.querySelector('[data-es-todos="abrir"]').click());
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => [...document.querySelectorAll('.es-dia-c')].every((c) => !c.hidden && c.querySelector('table'))), '"Expandir todos" abre os dias com as tabelas');
  await page.evaluate(() => document.querySelector('.es-dia-h').click());
  ok(await page.evaluate(() => document.querySelector('.es-dia-c').hidden === true && document.querySelector('.es-dia-h').getAttribute('aria-expanded') === 'false'), 'tocar no dia fecha só aquele dia');

  console.log('5. Filtro pela tela (barra de filtros) e resumo de maior volume');
  await fixar({ de: ontem, ate: hoje });
  await ir('#/almRelES', '.es-dia');
  await page.selectOption('#esTipo', 'ent');
  await page.waitForTimeout(500);
  const t5 = await page.evaluate(() => document.querySelector('#svCorpo').innerText);
  ok(!/– SAÍDAS/.test(t5) && /– ENTRADAS/.test(t5), 'escolher "Só entradas" tira os blocos de saída');
  ok(await page.evaluate(() => ALM_ES_V250.UE.tipo === 'ent'), 'o filtro fica guardado');
  await page.selectOption('#esTipo', '');
  await page.waitForTimeout(500);
  const rk = await page.evaluate(() => [...document.querySelectorAll('.es-rank li')].map((x) => x.innerText.replace(/\n/g, ' ')));
  ok(rk.length >= 4, 'aparecem os produtos de maior volume (entrada e saída)');
  ok(rk.some((x) => /Cimento/.test(x) && /50 un|60 un/.test(x)), 'cimento lidera as entradas por quantidade');
  await page.evaluate(() => document.querySelector('[data-es-modo="valor"]').click());
  await page.waitForTimeout(400);
  const rk2 = await page.evaluate(() => [...document.querySelectorAll('.es-rank li')].map((x) => x.innerText.replace(/\n/g, ' ')));
  ok(rk2.some((x) => /R\$/.test(x)), 'dá para ver o maior volume por valor (R$)');

  console.log('6. PDF, impressão e Excel levam os filtros e a mesma organização');
  await fixar({ de: ontem, ate: hoje, tipo: '', forn: '' });
  await ir('#/almRelES', '.es-dia');
  const ex = await page.evaluate(async () => {
    const cap = { x: null, d: null };
    const o = { exportar: window.exportar, verDoc: window.verDoc, emitirPdfDoc: window.emitirPdfDoc };
    window.exportar = (...a) => { cap.x = a; };
    window.verDoc = (D, op) => { cap.d = { D, op }; };
    window.emitirPdfDoc = (D) => { cap.d = { D, pdf: true }; };
    ALM_ES_V250.UE.forn = 'Empresa A Teste';
    ALM_ES_V250.exportarRel('xlsx');
    const x = cap.x;
    ALM_ES_V250.exportarRel('ver'); const ver = cap.d;
    ALM_ES_V250.exportarRel('imprimir'); const imp = cap.d;
    ALM_ES_V250.exportarRel('pdf'); const pdf = cap.d;
    window.exportar = o.exportar; window.verDoc = o.verDoc; window.emitirPdfDoc = o.emitirPdfDoc;
    const D = ver && ver.D;
    return { formato: x && x[0], nome: x && x[1], cols: x && x[2].map((c) => c.l), linhas: x && x[3].length, mov: x && x[3].map((r) => r.mov), filtros: x && x[5] && x[5].filtros, extras: x && x[5] && x[5].extras.map((e) => e.titulo), ver: !!ver, imp: imp && imp.op && imp.op.imprimir, pdf: !!(pdf && pdf.pdf),
      campos: D && D.quadros[0].campos.map((c) => c.join(': ')), paisagem: D && D.paisagem, titulos: D && D.blocos.filter((b) => b.titulo).map((b) => b.titulo), tipo: D && D.tipo };
  });
  ok(ex.formato === 'xlsx' && ex.linhas === 1 && ex.mov[0] === 'Entrada', 'Excel: só a linha que o filtro mostra (fornecedor Empresa A)');
  ok(/Fornecedor: Empresa A Teste/.test(ex.filtros) && /Período/.test(ex.filtros), 'Excel: os filtros escolhidos vão no topo da planilha');
  ok(['Data', 'Movimento', 'Código', 'Produto', 'Quantidade', 'Unidade', 'Valor unitário', 'Valor total', 'Fornecedor', 'Destino', 'Retirado por', 'Lançado por'].every((c) => ex.cols.includes(c)), 'Excel: colunas pedidas (data, produto, código, quantidade, unidade, valores, fornecedor, destino, quem retirou e lançou)');
  ok(ex.extras.includes('Resumo do período') && ex.extras.includes('Resumo diário') && ex.extras.some((t) => /Maior volume/.test(t)), 'Excel: abas de resumo do período, resumo diário e maior volume');
  ok(ex.ver && ex.imp === true && ex.pdf, 'Visualizar, Imprimir e PDF usam o mesmo documento');
  ok(ex.paisagem === true && /ENTRADAS E SAÍDAS/i.test(ex.tipo), 'o PDF é em paisagem, com o título do relatório');
  ok(ex.campos.some((c) => /Filtros: .*Fornecedor: Empresa A Teste/.test(c)), 'PDF: os filtros aparecem nos parâmetros');
  ok(ex.titulos.some((t) => /– ENTRADAS/.test(t)) && ex.titulos.some((t) => /Resumo geral/.test(t)), 'PDF: dias com ENTRADAS e resumo geral');
  const completo = await page.evaluate(() => { ALM_ES_V250.UE.forn = ''; ALM_ES_V250.UE.tipo = ''; const D = ALM_ES_V250.docRel(ALM_ES_V250.montar()); return D.blocos.filter((b) => b.titulo).map((b) => b.titulo); });
  ok(completo.some((t) => /– SAÍDAS/.test(t)) && completo.some((t) => /– DEVOLUÇÕES/.test(t)), 'PDF completo: saídas e devoluções em blocos separados por dia');
  const idxO = completo.findIndex((t) => t.includes(fmt(ontem))), idxH = completo.findIndex((t) => t.includes(fmt(hoje)));
  ok(idxO >= 0 && idxH > idxO, 'PDF: ordem de data (dia anterior antes de hoje)');

  console.log('7. Celular: sem rolagem para o lado');
  await page.setViewportSize({ width: 390, height: 800 });
  await fixar({ de: ontem, ate: hoje });
  await ir('#/almRelES', '.es-dia');
  const larg = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, w: window.innerWidth }));
  ok(larg.s <= larg.w + 2, `a página cabe na tela do celular (${larg.s} de ${larg.w})`);
  const cartao = await page.evaluate(() => { const t = document.querySelector('.es-dia-c table'); return t ? getComputedStyle(t.querySelector('tbody td')).display : ''; });
  ok(cartao !== '' && cartao !== 'table-cell', `tabela vira cartões no celular (display: ${cartao})`);
  mkdirSync(join(RAIZ, 'tmp-relatorio'), { recursive: true });
  await page.screenshot({ path: join(RAIZ, 'tmp-relatorio/celular.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => ALM_ES_V250.exportarRel('ver'));
  await page.waitForTimeout(900);
  const gerar = page.getByRole('button', { name: 'Gerar relatório' });
  if (await gerar.count()) { await gerar.first().click(); await page.waitForTimeout(1500); }
  await page.waitForSelector('#fvdDoc', { timeout: 8000 });
  const prev = await page.evaluate(() => document.querySelector('#fvdDoc').innerText);
  ok(/ENTRADAS E SA[ÍI]DAS/i.test(prev) && /DIA \d{2}\/\d{2}\/\d{4} – ENTRADAS/.test(prev) && /Resumo geral do período/.test(prev), 'a visualização do documento mostra título, resumo geral e os dias com ENTRADAS');
  ok(/Per[ií]odo/.test(prev) && /Cimento teste/.test(prev) && /sem valor/.test(prev), 'a visualização mostra o período, os produtos e "sem valor"');
  await page.screenshot({ path: join(RAIZ, 'tmp-relatorio/pdf.png'), fullPage: false });
  await page.evaluate(() => { const b = document.querySelector('#fvdDoc'); b && b.scrollIntoView(); });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await ir('#/almRelES', '.es-dia');
  await page.screenshot({ path: join(RAIZ, 'tmp-relatorio/desktop.png'), fullPage: true });

  console.log('8. Nada do que já existe mudou');
  const depois = await snap();
  ok(antes === depois, 'nenhum registro do Almoxarifado foi alterado por abrir, filtrar e exportar o relatório');
  await ir('#/almEstoque', '#svCorpo');
  await ir('#/almMov', '#svCorpo');
  await ir('#/almEntradas', '#svCorpo');
  const depois2 = await snap();
  ok(antes === depois2, 'as telas que já existiam continuam abrindo e nada mudou');
  ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { console.error(e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
