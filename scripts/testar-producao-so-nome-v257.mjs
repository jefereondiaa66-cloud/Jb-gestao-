#!/usr/bin/env node
// Teste de ponta a ponta da V257 (produção do barro lançada SÓ PELO NOME), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado. Dados só de teste, em memória.
// Pedido do Jeferson (14/12/2026): "tirar esse negócio de caçamba; colocar só pelo nome; só vai aparecer a caçamba na hora
// do abastecimento; na hora de fazer o lançamento de produção vai ser só pelo nome".
//  · "Lançar carrada" (rápido) e "Extração do dia" (completo) não têm mais o campo de caçamba;
//  · o nome (motorista) basta: valor padrão e toneladas por carrada vêm da configuração (R$ 30 e 19 t), e o valor pode ser editado;
//  · os nomes novos (Jackson-Paraibano e Neguin) aparecem na lista do lançamento;
//  · a carrada gravada não leva caçamba; as carradas antigas (que já tinham caçamba) continuam como estavam;
//  · a caçamba continua aparecendo no abastecimento (combustível do barro).
// Uso: node scripts/construir.mjs && node scripts/testar-producao-so-nome-v257.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'empresa', { id: 'empresa', abasTopo: false }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  /* a caçamba continua cadastrada (e vira veículo do combustível): é ela que aparece no abastecimento */
  ['locais', 'cacford', { id: 'cacford', setor: 'combustivel', nome: 'Caçamba Ford Cargo – Cristiano', tipo: 'Caminhão', controleUso: 'Hodômetro (km)', setorTrabalho: 'Barro', situacao: 'Ativo', propriedade: 'De terceiro', responsavel: 'Cristiano', espelhoBarro: true }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 19, valorCarrada: 30, moModo: 'hora', moHora: 0, moDiaria: 0, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Barro fraco (porteira)', distanciaKm: 6, ativo: true, ...R },
    mcri: { id: 'mcri', jbt: 'motorista', data: '2026-01-02', nome: 'Cristiano', tipo: 'Terceirizado', formaPag: 'Por carrada', ativo: true, ...R },
    mjac: { id: 'mjac', jbt: 'motorista', data: '2026-01-02', nome: 'Jackson-Paraibano', tipo: 'Terceirizado', formaPag: 'Por carrada', ativo: true, ...R },
    mneg: { id: 'mneg', jbt: 'motorista', data: '2026-01-02', nome: 'Neguin', tipo: 'Terceirizado', formaPag: 'Por carrada', ativo: true, ...R },
    mjho: { id: 'mjho', jbt: 'motorista', data: '2026-01-02', nome: 'Jhonny', tipo: 'Próprio', formaPag: 'Salário fixo', ativo: true, ...R },
    ccford: { id: 'ccford', jbt: 'cacamba', data: '2026-01-02', placa: 'Ford Cargo', propriedade: 'De terceiro', proprietario: 'Cristiano', motoristaId: 'mcri', ativo: true, ...R } } }],
  /* uma carrada ANTIGA, lançada quando a caçamba ainda era escolhida: tem de continuar do jeito que estava */
  ['barro', hoje.slice(0, 7) + '-s0', { chave: hoje.slice(0, 7) + '-s0', items: {
    eold: { id: 'eold', jbt: 'ext', data: hoje, jazidaId: 'jz1', responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, maquinas: [], outros: [], ...R,
      carradas: [{ lid: 'lold', motoristaId: 'mcri', cacambaId: 'ccford', qtd: 4, valor: 30, ton: 19, motTipo: 'Terceirizado', forma: 'Por carrada' }], totCarradas: 4, totTon: 76, totFrete: 120 } } }],
];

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
const resultados = [];
let falhas = 0;
const ok = (c, m) => { resultados.push([c ? 'ok' : 'FALHOU', m]); console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const esp = (page, ms) => page.waitForTimeout(ms || 500);
const fechaComp = async (page) => { await page.evaluate(() => { const x = document.querySelector('.cpv-veu [data-cpv-x]'); if (x) x.click(); }); await page.waitForTimeout(500); };
const veu = (page) => page.evaluate(() => (document.querySelector('.cpv-veu') || { textContent: '' }).textContent.replace(/\s+/g, ' '));
const hash = (page) => page.evaluate(() => location.hash);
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
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });

  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      escolher: (k, v) => { const el = document.querySelector('#camada [data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); },
      abrirNovo: async (mod, setor, dados) => { SV = setor; PREFILL = { mod, dados }; location.hash = '#/' + mod + '/novo'; await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); },
    };
  });

  console.log('Produção lançada só pelo nome (V257)');
  const ext = () => page.evaluate(() => DATA.barroExt.map((e) => e.id));
  const nExt = async () => (await ext()).length;
  const ultima = () => page.evaluate((antes) => { const n = DATA.barroExt.filter((e) => !antes.includes(e.id)); return n.length ? n[n.length - 1] : null; }, []);

  /* 1. lançar carrada (rápido): só o nome */
  console.log('— Lançar carrada (rápido)');
  await page.evaluate(() => { SV = 'barro'; location.hash = '#/barroCarrada'; });
  await page.waitForSelector('#cbMot', { timeout: 10000 }); await esp(page);
  ok((await page.locator('#cbCac').count()) === 0, 'não existe mais o campo de caçamba');
  ok(/Nome \(motorista\)/.test(await page.locator('label[for="cbMot"]').textContent()), 'o campo se chama "Nome (motorista)"');
  const nomes = await page.evaluate(() => [...document.querySelectorAll('#cbMot option')].map((o) => o.textContent.trim()));
  ok(['Cristiano', 'Jackson-Paraibano', 'Neguin', 'Jhonny'].every((n) => nomes.some((t) => t.startsWith(n))), `os nomes de quem traz o barro aparecem na lista (${nomes.filter(Boolean).join(', ')})`);
  ok(!/Falta cadastro/.test(await page.evaluate(() => document.body.innerText)), 'com nomes cadastrados não mostra o aviso de falta de cadastro');
  await page.locator('#cbJaz').selectOption('jz1');
  await page.locator('#cbMot').selectOption('mjac'); await esp(page, 250);
  ok((await page.locator('#cbVal').inputValue()) === '30', 'escolher só o nome traz o valor padrão da carrada: R$ 30');
  ok(/19/.test(await page.locator('#cbResumo').textContent()), 'o resumo mostra as 19 toneladas por carrada');
  ok(!/Escolha a caçamba/i.test(await page.locator('#cbResumo').textContent()), 'o resumo não pede caçamba');
  const antes1 = await ext();
  await page.locator('#cbOk').click(); await esp(page, 1000);
  const r1 = await page.evaluate((antes) => { const e = DATA.barroExt.filter((x) => !antes.includes(x.id)); const x = e[0]; return { n: e.length, car: x && x.carradas, tot: x && x.totCarradas, ton: x && x.totTon, frete: x && x.totFrete }; }, antes1);
  ok(r1.n === 1 && r1.car.length === 1 && r1.car[0].motoristaId === 'mjac' && !r1.car[0].cacambaId, 'a carrada gravou só com o nome (Jackson-Paraibano), sem caçamba');
  ok(r1.car[0].valor === 30 && r1.car[0].ton === 19 && r1.tot === 1 && r1.ton === 19 && r1.frete === 30, 'R$ 30 e 19 t por carrada (1 carrada = 19 t = R$ 30)');
  ok(/Jackson-Paraibano/.test(await veu(page)), 'o ticket abre na hora, com o nome');
  await fechaComp(page);

  /* 2. o valor pode ser editado na hora */
  await page.evaluate(() => { SV = 'barro'; location.hash = '#/barroCarrada'; });
  await page.waitForSelector('#cbMot', { timeout: 10000 }); await esp(page);
  const antes2 = await ext();
  await page.locator('#cbJaz').selectOption('jz1');
  await page.locator('#cbMot').selectOption('mneg'); await esp(page, 250);
  await page.locator('#cbVal').fill('35'); await page.locator('#cbVal').dispatchEvent('input'); await esp(page, 250);
  await page.locator('#cbQtd').fill('2'); await page.locator('#cbQtd').dispatchEvent('input'); await esp(page, 250);
  await page.locator('#cbOk').click(); await page.waitForFunction(() => location.hash === '#/barroLanc', null, { timeout: 15000 }).catch(() => {}); await esp(page, 700);
  const r2 = await page.evaluate((antes) => DATA.barroExt.filter((x) => !antes.includes(x.id)).map((x) => ({ m: x.carradas[0].motoristaId, c: x.carradas[0].cacambaId || '', v: x.carradas[0].valor, t: x.carradas[0].ton })), antes2);
  ok(r2.length === 2 && r2.every((x) => x.m === 'mneg' && !x.c && x.v === 35 && x.t === 19), 'o valor editado (R$ 35) vale; 2 carradas do Neguin viram 2 lançamentos, sem caçamba');

  /* 3. motorista que tem caçamba cadastrada também lança só pelo nome (a caçamba dele não entra) */
  await page.evaluate(() => { SV = 'barro'; location.hash = '#/barroCarrada'; });
  await page.waitForSelector('#cbMot', { timeout: 10000 }); await esp(page);
  const antes3 = await ext();
  await page.locator('#cbJaz').selectOption('jz1');
  await page.locator('#cbMot').selectOption('mcri'); await esp(page, 250);
  await page.locator('#cbOk').click(); await esp(page, 700);
  /* já existe carrada do Cristiano hoje (a antiga): o aviso de repetição aparece, pelo nome */
  ok(/Cristiano/.test(await page.evaluate(() => (document.querySelector('.veu') || { textContent: '' }).textContent)) && /já tem 4 carrada/.test(await page.evaluate(() => (document.querySelector('.veu') || { textContent: '' }).textContent)), 'o aviso de carrada repetida continua pelo nome (Cristiano já tem 4 hoje)');
  await page.locator('.veu button[data-r="1"]').first().click(); await esp(page, 1000);
  const r3 = await page.evaluate((antes) => { const x = DATA.barroExt.find((e) => !antes.includes(e.id)); return x && x.carradas[0]; }, antes3);
  ok(r3 && r3.motoristaId === 'mcri' && !r3.cacambaId, 'Cristiano (que tem caçamba cadastrada) também lança só pelo nome: a caçamba não entra na carrada');
  await fechaComp(page);

  /* 4. Extração do dia (completo): sem coluna e sem campo de caçamba */
  console.log('— Extração do dia (completo)');
  await page.evaluate(() => { SV = 'barro'; location.hash = '#/barroExt/nova'; });
  await page.waitForSelector('#xCar', { timeout: 10000 }); await esp(page);
  const cab = await page.evaluate(() => [...document.querySelectorAll('#xCar')[0].closest('table').querySelectorAll('thead th')].map((t) => t.textContent.trim()));
  ok(cab[0] === 'Motorista' && !cab.some((t) => /Caçamba/i.test(t)), `a tabela de carradas começa pelo motorista e não tem coluna de caçamba (${cab.join(' | ')})`);
  ok((await page.locator('#xCar select[data-cc="cacambaId"]').count()) === 0, 'não existe campo de caçamba nas linhas');
  ok((await page.locator('a[data-cadb="barroCac"]').count()) === 0 && (await page.locator('a[data-cadb="barroMot"]').count()) === 1, 'o atalho "Cadastrar caçamba" saiu; o de "Cadastrar motorista" continua');
  await page.locator('#xJaz').selectOption('jz1');
  if (!(await page.locator('#xCar select[data-cc="motoristaId"]').count())) { await page.locator('#xAddC').click(); await esp(page, 300); }
  const sel = page.locator('#xCar select[data-cc="motoristaId"]').first();
  const opx = await sel.evaluate((s) => [...s.options].map((o) => o.textContent.trim()));
  ok(opx.some((t) => t.startsWith('Jackson-Paraibano')) && opx.some((t) => t.startsWith('Neguin')), 'os nomes novos também estão na lista da Extração do dia');
  await sel.selectOption('mjac'); await esp(page, 300);
  const linha = page.locator('#xCar tr').first();
  await linha.locator('input[data-cc="qtd"]').fill('3'); await linha.locator('input[data-cc="qtd"]').dispatchEvent('input'); await esp(page, 300);
  ok(/30/.test(await linha.locator('input[data-cc="valor"]').inputValue()) && /19/.test(await linha.locator('input[data-cc="ton"]').inputValue()), 'o nome traz R$ 30 e 19 t por carrada, e os campos continuam editáveis');
  /* o mesmo nome duas vezes: o aviso é pelo nome */
  await page.locator('#xAddC').click(); await esp(page, 300);
  await page.locator('#xCar select[data-cc="motoristaId"]').nth(1).selectOption('mjac'); await esp(page, 400);
  ok(/Jackson-Paraibano aparece duas vezes/.test(await page.evaluate(() => document.body.innerText)), 'o mesmo nome duas vezes na Extração do dia dá o aviso de repetição');
  /* tira a linha repetida (botão de remover da 2ª linha) e salva */
  const rem = page.locator('#xCar button[data-crm="1"]');
  ok((await rem.count()) === 1, 'dá para tirar a linha repetida');
  await rem.click(); await esp(page, 400);
  const antes4 = await ext();
  await page.locator('#xOk').click(); await esp(page, 700);
  /* a mesma pessoa já tem carrada hoje (lançada no rápido): o programa avisa e o dono confirma */
  const av = await page.evaluate(() => (document.querySelector('.veu') || { textContent: '' }).textContent.replace(/\s+/g, ' '));
  if (av) ok(/Jackson-Paraibano/.test(av), 'o aviso de repetição entre os lançamentos do dia também é pelo nome');
  for (let i = 0; i < 3 && (await page.locator('.veu button[data-r="1"]').count()); i++) { await page.locator('.veu button[data-r="1"]').first().click(); await esp(page, 600); }
  await page.waitForFunction(() => !document.querySelector('#xOk'), null, { timeout: 8000 }).catch(() => {}); await esp(page, 800);
  const r4 = await page.evaluate((antes) => { const x = DATA.barroExt.find((e) => !antes.includes(e.id)); return x && { car: x.carradas.map((l) => ({ m: l.motoristaId, c: l.cacambaId || '', q: l.qtd, v: l.valor, t: l.ton })), tot: x.totCarradas, ton: x.totTon }; }, antes4);
  ok(r4 && r4.car.length >= 1 && r4.car[0].m === 'mjac' && r4.car.every((l) => !l.c), 'a extração do dia gravou as linhas só com o nome, sem caçamba');
  ok(r4 && r4.car[0].q === 3 && r4.car[0].v === 30 && r4.car[0].t === 19, 'a primeira linha tem 3 carradas, R$ 30 e 19 t');

  /* 5. carrada antiga (já tinha caçamba) continua como estava */
  console.log('— Carradas antigas');
  const velho = await page.evaluate(() => { const e = DATA.barroExt.find((x) => x.id === 'eold'); return e && e.carradas[0]; });
  ok(velho && velho.cacambaId === 'ccford' && velho.qtd === 4, 'a carrada antiga continua com a caçamba que ela já tinha (nada foi apagado)');

  /* 6. a caçamba continua aparecendo no abastecimento */
  console.log('— Abastecimento (a caçamba só aparece aqui)');
  const ab = await page.evaluate(async () => {
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 100 });
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(300);
    const veic = [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value).filter(Boolean);
    return { veic };
  });
  ok(ab.veic.includes('cacford'), 'no abastecimento do barro a caçamba cadastrada continua na lista de veículos');

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nProdução lançada só pelo nome (V257): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
