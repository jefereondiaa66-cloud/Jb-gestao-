#!/usr/bin/env node
// Teste do Relatório diário de lenha (V314): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere chegada, queima,
// pagamentos, mercadoria, estorno, estoque, saldo por fornecedor, troca de dia, e que nada é gravado. FOTOS=<pasta> guarda capturas.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-diario-v314.mjs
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
const mes = hoje.slice(0, 8);
const dia = (n) => mes + String(Math.min(n, +hoje.slice(8, 10))).padStart(2, '0');
const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const compra = (id, numero, forn, nome, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: dia(1), vencimento: hoje, status: 'Concluída', fornecedorId: forn, fornecedor: { nome },
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha de eucalipto', unidade: 'm³', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: dia(1) + 'T08:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const F = (id, n) => ['fornecedores', id, { id, setor: 'lenha', nome: n, tipoPessoa: 'Física', situacao: 'Ativo' }];
const pg = (id, d, valor, forma) => ({ id, data: dia(d), valor, forma, contaId: 'cx', por: 'u_DONO' });
/* pagamento acima do saldo: o que passa vira adiantamento (crédito) no Financeiro, com a mesma baixa */
const adt = (id, forn, nome, d, valor, forma, baixaId) => ['fin', id, { id, tipo: 'titulo', numero: 900, data: dia(d), criadoEm: dia(d) + 'T10:00:00.000Z', criadoPor: 'u_DONO', descricao: 'Adiantamento', beneficiarioNome: nome, valor, fornecedorId: forn, categoria: 'Lenha', setorOrigem: 'Setor da Lenha',
  adiantamentoLenha: { fornecedorId: forn, baixaId }, pagamentos: [{ ...pg(id + 'p', d, valor, forma), baixaLenhaId: baixaId }] }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha de eucalipto', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  F('f_a', 'Fornecedor Exemplo A'), F('f_b', 'Fornecedor Exemplo B'),
  ['locais', 'fo1', { id: 'fo1', setor: 'lenha', nome: 'Forno Exemplo', situacao: 'Ativo' }],
  /* véspera: A entrega 100 m³ (8.000). No dia: B entrega 20 m³ (1.000); A recebe 3.000 em Pix e 165 em cimento; um dinheiro de 700 foi estornado no dia */
  compra('c_a', 1, 'f_a', 'Fornecedor Exemplo A', 100, 80, { data: ontem, criadoEm: ontem + 'T12:00:00.000Z', pagamentos: [{ ...pg('p1', 0, 3000, 'PIX'), data: hoje }, { ...pg('p2', 0, 165, 'Cimento'), data: hoje, semDinheiro: true }, { ...pg('p3', 0, 700, 'Dinheiro'), data: ontem, estornado: { motivo: 'lançado errado', em: new Date().toISOString() } }] }),
  compra('c_b', 2, 'f_b', 'Fornecedor Exemplo B', 20, 50, { data: hoje, criadoEm: new Date().toISOString() }),
  compra('c_x', 3, 'f_b', 'Fornecedor Exemplo B', 5, 50, { data: ontem, criadoEm: new Date().toISOString() }),
  ['consumos', 'q1', { id: 'q1', setor: 'lenha', produtoId: 'p_lenha', data: hoje, hora: '10:00', quantidade: 51.5, unidade: 'm³', localId: 'fo1', milheiros: 50, milheirosEnfornados: 50, criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }],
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
  await page.waitForFunction(() => DATA.compras.length === 3 && DATA.consumos.length === 1 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Relatório diário de lenha');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'consumos', 'fin', 'fornecedores'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const D = await page.evaluate((h) => { const D = LENHA_DIARIO_V314.dados(h); return { D, saldo: saldoP('p_lenha'), fin: CPL_LENHA.contas().reduce((n, x) => n + x.saldo, 0), txt: LENHA_DIARIO_V314.texto(h) }; }, hoje); const { t, est, sal, des, out } = D.D;
  ok(D.D.cheg.length === 1 && t.cq === 20 && t.cv === 1000, `chegou: 20 m³, R$ 1.000 (${t.cq}, ${t.cv})`);
  ok(D.D.que.length === 1 && t.qq === 51.5 && t.qm === 50 && D.D.que[0].pm === 1.03 && D.D.que[0].forno === 'Forno Exemplo' && t.qc > 0, `queimou: 51,5 m³, 50 milheiros, 1,03 por milheiro (custo ${t.qc})`);
  ok(D.D.pag.length === 1 && t.pg === 3000 && D.D.merc.length === 1 && t.mc === 165, `pago 3.000 em Pix; cimento de 165 fica em mercadorias (${t.pg}, ${t.mc})`);
  ok(des.length === 1 && des[0].v === 700 && out.length === 1 && /nº 3/.test(out[0].oq), 'estorno do dia e o que foi digitado hoje com data de ontem');
  ok(Math.abs(est.ini + est.ent - est.sai + est.aj - est.fim) < 0.002 && Math.abs(est.fim - D.saldo) < 0.002 && est.aj === 0, `estoque fecha e é igual ao da tela Estoque (${est.ini} + ${est.ent} - ${est.sai} = ${est.fim})`);
  ok(t.dev0 === 8250 && t.dev === 6085 && Math.abs(t.dev - D.fin) < 0.01 && sal.find((x) => /A$/.test(x.forn)).fim === 4835, `falta pagar: antes 8.250, agora 6.085, igual ao Financeiro (${t.dev0}, ${t.dev}, ${D.fin})`);
  ok(/Relatório diário de lenha/.test(D.txt) && /Chegou: \*20,00 m³\*/.test(D.txt) && /Pagou: Fornecedor Exemplo A · R\$\s3\.000,00 \(PIX\)/.test(D.txt), 'resumo para o WhatsApp');
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/setor-lenha'); }); await page.waitForSelector('.ld-ini', { timeout: 15000 }); await foto('diario-inicio');
  await page.click('.ld-ini'); await page.waitForSelector('.ld-g'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => /20,00 m³/.test(document.querySelector('.ld-ks').textContent) && document.documentElement.scrollWidth <= innerWidth), 'o botão no início abre o relatório de hoje, sem rolagem lateral no celular'); await foto('diario-celular');
  ok(await page.evaluate(() => { const t = document.querySelector('.ld-b').textContent; return !/carga nº|por m³|custo/.test(t) && /Fornecedor Exemplo B/.test(t); }), 'V318: itens do dia resumidos, sem nº da carga, preço nem custo');
  await page.click('[data-ld-n="-1"]'); await page.waitForFunction((o) => location.hash === '#/lenhaDiario/' + o && /105,00 m³/.test(document.querySelector('.ld-ks').textContent) && !document.querySelector('.ld-t.t-queimou') && /Queimou\s*0 m³/.test(document.querySelector('.ld-ks').textContent) && /não foi lançado: queima/.test(document.querySelector('.ld-vz').textContent), ontem, { timeout: 8000 });
  ok(true, 'a seta mostra o dia anterior (100 + 5 m³); o que não houve vira uma frase');
  const doc = await page.evaluate(async () => { const x = []; const e0 = exportar; exportar = function (...a) { const r = e0(a[0], a[1], a[2], a[3], a[4], { ...a[5], devolver: true }); x.push([a[4], r.paisagem, r.blocos.filter((b) => b.titulo).map((b) => b.titulo)]); return r; }; document.querySelector('[data-ld-env]').click(); await new Promise((r) => setTimeout(r, 200)); [...document.querySelectorAll('button')].find((b) => /Visualizar o relatório/.test(b.textContent)).click(); exportar = e0; return x; });
  ok(doc.length === 1 && /Relatório diário de lenha/.test(doc[0][0]) && !doc[0][1] && doc[0][2].length === 3, `documento em pé, com as partes (${doc[0][2].join(', ')})`);
  await page.evaluate(() => { UIRV.id = 'rc_lenha_dia'; UIRV.setor = 'lenha'; JBNAV.ir('#/relvendas'); }); await page.waitForFunction(() => location.hash === '#/lenhaDiario', null, { timeout: 8000 });
  ok(true, 'o nome na lista de relatórios abre a tela');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
