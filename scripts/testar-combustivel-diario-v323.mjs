#!/usr/bin/env node
// Teste do Relatório diário de combustível (V323): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere litros, custo,
// estoque (igual à tela Estoque), contador da bomba, destinos, posto de fora, cancelamento, troca de dia, e que nada é gravado. FOTOS=<pasta> guarda capturas.
// Uso: node scripts/construir.mjs && node scripts/testar-combustivel-diario-v323.mjs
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
  console.log('Relatório diário de combustível');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'produtos'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const R = await page.evaluate(([h, o]) => { const V = COMB_DIARIO_V323; return { D: V.dados(h), O: V.dados(o), s10: saldoP('s10'), s500: saldoP('s500'), bomba: BOMBA_V55.total(PROD('s500')).total, txt: V.texto(h) }; }, [hoje, ontem]);
  const { D, O } = R; const e = (X, n) => X.est.find((x) => x.id === n);
  ok(D.t.q === 280 && D.t.v === 2089 && D.ab.length === 4, `abastecido 280 L por 2.089,00, sem o Arla (${D.t.q}, ${D.t.v})`);
  ok(D.cheg.length === 1 && D.t.cq === 200, 'chegaram 200 L; a compra cancelada não conta');
  ok(e(D, 's10').fim === 840 && e(D, 's10').fim === R.s10 && e(D, 's500').fim === 500 && e(D, 's500').fim === R.s500, `estoque igual ao da tela Estoque; o posto de fora não sai dele (${R.s10}, ${R.s500})`);
  ok(e(D, 's500').ini === 400 && e(D, 's500').ent === 200 && e(D, 's500').sai === 100 && e(O, 's500').fim === 400 && e(O, 's10').fim === 990, 'começo, entrada, saída e o estoque de ontem');
  ok(e(D, 's500').bomba === R.bomba && e(D, 's500').sem === 15 && e(O, 's500').bomba === 1100, `contador da bomba e litros sem lançamento (${R.bomba}, ${e(D, 's500').sem})`);
  ok(['Extração do barro', 'Máquinas da fábrica', 'Fornecedores de lenha'].every((k) => D.dest.some((x) => x.k === k)) && D.dest.reduce((n, x) => n + x.q, 0) === D.t.q, 'para onde foi: a soma fecha com o abastecido');
  ok(D.ab.find((x) => x.dest === 'Fornecedores de lenha').v === 316 && D.usou.length === 1 && D.des.length === 1, 'fornecedor de lenha a 7,90, Arla à parte e compra cancelada');
  ok(D.out.length === 1 && O.ab.length === 2, 'o que foi digitado hoje com data de ontem sai à parte');
  ok(/Abastecido: \*280 L\*/.test(R.txt) && /Estoque S500: \*500 L\*/.test(R.txt), 'resumo para o WhatsApp');
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/setor-combustivel'); }); await page.waitForSelector('a.ld-ini[href="#/combDiario"]', { timeout: 15000 }); await page.waitForTimeout(900); await foto('comb-inicio');
  await page.click('a.ld-ini[href="#/combDiario"]'); await page.waitForSelector('.ld-g'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => /280 L/.test(document.querySelector('.ld-ks').textContent) && document.documentElement.scrollWidth <= innerWidth), 'o botão no início abre o relatório de hoje, sem rolagem lateral no celular'); await foto('comb-celular');
  await page.setViewportSize({ width: 1300, height: 900 }); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral no computador'); await foto('comb-computador');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-ld-n="-1"]'); await page.waitForFunction((o) => location.hash === '#/combDiario/' + o && /110 L/.test(document.querySelector('.ld-ks').textContent), ontem, { timeout: 8000 });
  ok(true, 'a seta mostra o dia anterior');
  ok(await page.evaluate(() => { const x = document.querySelector('.ld-g').parentElement.textContent; return /Estoque S10/.test(x) && /estoque anterior/.test(x) && !/fim do dia|começou com/i.test(x); }), 'V324: em dia passado o nome é Estoque, sem começo nem fim do dia');
  await page.evaluate(() => JBNAV.subst('#/combDiario/2020-01-15')); await page.waitForFunction(() => /não foi lançado: abastecimento nem chegada de combustível/.test((document.querySelector('.ld-vz') || {}).textContent || ''), null, { timeout: 8000 });
  ok(await page.evaluate(() => /Abastecido\s*0 L/.test(document.querySelector('.ld-ks').textContent)), 'dia sem nada: zeros e uma frase');
  await page.evaluate((h) => JBNAV.subst('#/combDiario/' + h), hoje); await page.waitForTimeout(400);
  const doc = await page.evaluate(async () => { const x = []; const e0 = exportar; exportar = function (...a) { const r = e0(a[0], a[1], a[2], a[3], a[4], { ...a[5], devolver: true }); x.push([a[4], r.paisagem, r.blocos.filter((b) => b.titulo).map((b) => b.titulo)]); return r; }; document.querySelector('[data-ld-env]').click(); await new Promise((r) => setTimeout(r, 200)); [...document.querySelectorAll('button')].find((b) => /Visualizar o relatório/.test(b.textContent)).click(); exportar = e0; return x; });
  ok(doc.length === 1 && /Relatório diário de combustível/.test(doc[0][0]) && !doc[0][1] && doc[0][2].length === 4, `documento em pé, com as partes (${doc[0][2].join(', ')})`);
  await page.evaluate(() => { UIRV.id = 'rc_comb_dia'; UIRV.setor = 'combustivel'; SV = 'combustivel'; JBNAV.ir('#/relvendas'); }); await page.waitForFunction(() => location.hash === '#/combDiario', null, { timeout: 8000 });
  ok(true, 'o nome na lista de relatórios abre a tela');
  await page.evaluate(() => { UIRV.id = ''; JBNAV.ir('#/relvendas'); }); await page.waitForTimeout(700);
  ok(await page.evaluate(() => location.hash === '#/relvendas' && UIRV.id === 'rc_consumo'), 'Relatórios continua abrindo a lista, sem pular para o diário');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
