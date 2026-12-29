#!/usr/bin/env node
// Teste de "Abastecimentos por dia" (V365): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere o botão na linha de cima,
// os litros de cada dia (iguais aos do Relatório diário), a troca de dia, o dia sem nada, abrir um abastecimento e voltar, e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-abastecimentos-dia-v365.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const agora = new Date().toISOString();
const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const comp = (id, numero, data, prod, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'combustivel', numero, data, vencimento: data, status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome: 'Posto Exemplo' }, itens: [{ produtoId: prod, nome: prod, unidade: 'L', qtd, preco, total: qtd * preco, baixaEstoque: true }],
  subtotal: qtd * preco, total: qtd * preco, forma: 'PIX', condicao: 'A prazo', pagamentos: [], criadoEm: data + 'T12:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const ab = (id, data, hora, prod, quantidade, custoTotal, extra) => ['consumos', id, { id, setor: 'combustivel', produtoId: prod, data, hora, quantidade, unidade: 'L', custoTotal, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', criadoEm: data + 'T15:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const P = (id, nome, extra) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo', custoBuscar: 0.3, ...extra }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { dono: 'u_DONO', vidroTodos: true, tema: { m: 'claro', p: 'azulclaro', v: 'cc', em: '2026-11-09T12:00:00.000Z', por: 'u_DONO' }, versao: { menu: 'simples', modelo: 'm3' } }],
  P('s10', 'Diesel S10'), P('s500', 'Diesel S500', { bombaLeitura: 1000, bombaLeituraEm: '2020-01-01T00:00:00.000Z' }), P('arla', 'Arla de teste', { tipoItem: 'Aditivo', tipoComb: '' }),
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', situacao: 'Ativo' }],
  ['locais', 'm1', { id: 'm1', setor: 'combustivel', nome: 'Carregadeira Exemplo', situacao: 'Ativo', setorTrabalho: 'Produção' }],
  /* véspera: chegam 1.000 L de S10 e 500 de S500; saem 100 de S500 */
  comp('c1', 1, ontem, 's10', 1000, 7), comp('c2', 2, ontem, 's500', 500, 7), comp('c3', 3, ontem, 'arla', 50, 5), ab('a0', ontem, '09:00', 's500', 100, 730, { localId: 'm1' }),
  /* hoje: chegam 200 de S500; saem 150 de S10 (barro, avulso), 60 de S500 (máquina), 40 de S500 (fornecedor de lenha, a 7,90) e 20 de Arla */
  comp('c4', 4, hoje, 's500', 200, 7, { criadoEm: agora }), comp('c5', 5, hoje, 's10', 900, 7, { criadoEm: agora, status: 'Cancelada', cancelamento: { motivo: 'errado', em: agora, por: 'u_DONO' } }),
  ab('a1', hoje, '08:00', 's10', 150, 1095, { abastecidoEm: 'Veículo da extração do barro', avulsoBarro: true, criadoEm: agora }),
  ab('a2', hoje, '09:00', 's500', 60, 438, { localId: 'm1', operador: 'Operador Teste', totalizador: 1175, criadoEm: agora }),
  ab('a3', hoje, '10:00', 's500', 40, 316, { abastecidoEm: 'Fornecedor de lenha', combLenha: { fornecedorId: 'x', fornecedorNome: 'Lenheiro Teste', precoUnit: 7.9, valor: 316 }, criadoEm: agora }),
  ab('a4', hoje, '11:00', 'arla', 20, 100, { localId: 'm1', criadoEm: agora }),
  ab('a6', hoje, '12:00', 's10', 30, 240, { origem: 'Posto externo', localId: 'm1', criadoEm: agora }),
  /* digitado hoje com data de ontem */
  ab('a5', ontem, '16:00', 's10', 10, 73, { localId: 'm1', criadoEm: agora }),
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
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => !['compras', 'consumos'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras', 'consumos'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 5 && DATA.consumos.length === 7 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Abastecimentos por dia');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'produtos'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const inicio = async () => { await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/setor-combustivel'); }); await page.waitForSelector('.ad365-b', { timeout: 15000 }); await page.waitForTimeout(900); };
  const jan = () => page.evaluate(() => { const m = document.querySelector('.modal.ad365'); if (!m) return null; return { dia: m.querySelector('[data-ad-i]').value, sub: m.querySelector('.alh-cab>div span').textContent, tot: (m.querySelector('.alh-tot') || {}).textContent || '', n: m.querySelectorAll('.alh-ul li').length, txt: m.textContent, rel: (m.querySelector('.acoes a') || { getAttribute: () => '' }).getAttribute('href') }; });
  const soma = await page.evaluate((h) => { const V = COMB_DIARIO_V323, r = []; for (const m of [JB_MES.somar(h.slice(0, 7), -1), h.slice(0, 7)]) { const G = V.dias(m); for (let i = 1; i <= 31; i++) { const d = m + '-' + String(i).padStart(2, '0'), t = V.dados(d); r.push((G[d] ? G[d].q : 0) === t.t.q && (G[d] ? G[d].n : 0) === t.ab.length); } } return r.every(Boolean); }, hoje);
  ok(soma, 'litros e número de cada dia iguais aos do Relatório diário');
  await inicio();
  ok(await page.evaluate(() => { const b = document.querySelector('.ad365-b'), a = b.closest('.acoes'); return !!a && b.previousElementSibling.matches('.btn.pri') && b.offsetHeight >= 40 && document.querySelectorAll('.ad365-b').length === 1 && document.documentElement.scrollWidth <= innerWidth; }), 'botão na linha de cima, depois de Novo abastecimento');
  ok(await page.evaluate(() => document.documentElement.classList.contains('vis-vc') && [...document.querySelectorAll('.c2-acoes-dest .acoes>.btn')].filter((b) => b.offsetWidth).every((b) => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1)), 'no visual de hoje, nenhum botão do alto com texto cortado');
  await page.click('.ad365-b'); await page.waitForSelector('.modal.ad365 .alh-ul'); let J = await jan();
  ok(await page.evaluate(() => { const i = document.querySelector('[data-ad-i]'); return i.getBoundingClientRect().width >= 140 && i.scrollWidth <= i.clientWidth + 1; }), 'a data inteira aparece no celular');
  ok(J.dia === hoje && J.n === 4 && /280 L/.test(J.tot) && /4 abastecimentos/.test(J.tot) && /S10\s*180 L/.test(J.tot) && /S500\s*100 L/.test(J.tot), `abre em hoje: 4 abastecimentos, 280 L, S10 e S500 separados (${J.tot.trim()})`);
  ok(/1 uso de óleo, graxa ou Arla/.test(J.txt), 'o Arla fica fora da lista, com aviso');
  await page.click('[data-ad-n="-1"]'); J = await jan();
  ok(J.dia === ontem && J.n === 2 && /110 L/.test(J.tot) && J.rel === '#/combDiario/' + ontem, 'a seta mostra o dia anterior e o botão do relatório acompanha');
  ok(await page.evaluate(() => { const t = document.querySelector('.ad365-d'), s = t.querySelector('[aria-pressed=true]').getBoundingClientRect(), r = t.getBoundingClientRect(); return s.left >= r.left - 1 && s.right <= r.right + 1; }), 'no celular o dia escolhido fica à vista na faixa');
  await page.fill('[data-ad-i]', '2020-01-15'); J = await jan();
  ok(J.dia === '2020-01-15' && J.n === 0 && /Nenhum abastecimento neste dia/.test(J.txt) && !/Ver o último/.test(J.txt), 'calendário: dia sem nada, sem número inventado');
  await page.click('[data-ad-h]'); J = await jan(); ok(J.dia === hoje && await page.evaluate(() => document.querySelector('[data-ad-n="1"]').disabled), 'Hoje volta para hoje e não passa para amanhã');
  await page.click('[data-ad-n="-1"]'); await page.click('.modal.ad365 .alh-ul a'); await page.waitForFunction(() => /^#\/consumos\//.test(location.hash), null, { timeout: 8000 }); await page.waitForTimeout(700);
  ok(!(await jan()), 'tocar no abastecimento abre o lançamento');
  await page.goBack(); await page.waitForSelector('.modal.ad365', { timeout: 8000 }); J = await jan(); ok(J.dia === ontem, 'ao voltar, a janela reabre no mesmo dia');
  await page.click('.modal.ad365 .alh-x'); await page.waitForFunction(() => !document.querySelector('.modal.ad365'));
  await page.evaluate(() => JBNAV.ir('#/estoque')); await page.waitForTimeout(500); await inicio(); ok(!(await jan()), 'fechada, não abre sozinha depois');
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400); await page.click('.ad365-b'); await page.waitForSelector('.modal.ad365');
  ok(await page.evaluate(() => { const m = document.querySelector('.modal.ad365').getBoundingClientRect(); return m.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ad365-d button')].every((b) => b.scrollWidth <= b.clientWidth + 1); }), 'no computador a janela cabe na tela e nenhum dia sai cortado');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.modal.ad365')); ok(true, 'Esc fecha');
  ok(await page.evaluate(() => { const p0 = PERM.consumos; PERM.consumos = { v: [], e: [] }; try { return !pode('consumos') && JB_ABDIA365.abrir(hoje()) === null; } finally { PERM.consumos = p0; } }), 'sem acesso aos abastecimentos, não abre');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
