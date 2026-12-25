#!/usr/bin/env node
// Teste de Pagamentos por forma, separado por fornecedor (V334): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere os
// totais por fornecedor e por forma, os nomes simples, o cheque repartido em duas entregas, o período, o documento, e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-pagamentos-v334.mjs     FOTOS=<pasta> guarda capturas.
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
  /* A: um cheque de 5.000 no mesmo dia pagou duas entregas; 325 em tijolos. B: 300 em Pix e 700 estornados */
  compra('c_a', 1, 'f_a', 'Fornecedor Exemplo A', 100, 50, { pagamentos: [pg('p1', 2, 3000, 'Cheque'), { ...pg('p2', 2, 325, 'Milheiros (tijolos)'), semDinheiro: true }] }),
  compra('c_a2', 2, 'f_a', 'Fornecedor Exemplo A', 50, 50, { pagamentos: [pg('p3', 2, 2000, 'Cheque')] }),
  compra('c_b', 3, 'f_b', 'Fornecedor Exemplo B', 20, 50, { pagamentos: [pg('p4', 1, 300, 'PIX'), { ...pg('p5', 1, 700, 'PIX'), estornado: { motivo: 'errado', em: dia(1) + 'T10:00:00.000Z' } }] }),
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
    docs.filter((d) => !['compras'].includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => ['compras'].includes(d[0])));
  await page.waitForFunction(() => DATA.compras.length === 3 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Pagamentos por forma, separado por fornecedor');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'fin', 'fornecedores'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const r = await page.evaluate(() => { const D = LENHA_PAG_V334.dados(); const U = { setor: 'lenha', ini: hoje().slice(0, 8) + '01', fim: hoje(), fornecedor: '' }; return { D, velho: round2(soma(RELS_V.find((x) => x.id === 'rc_lenha_pag').b(U).rows, (x) => x.valor)), txt: LENHA_PAG_V334.texto() }; });
  const [A, B] = r.D.L;
  ok(r.D.L.length === 2 && A.tot === 5325 && B.tot === 300 && r.D.tot === 5625 && r.D.tot === r.velho, `um cartão por fornecedor, total igual ao do relatório de antes (${r.D.tot} e ${r.velho}); estornado fora`);
  ok(A.it.length === 2 && A.it.some((x) => x.forma === 'Cheque' && x.v === 5000) && A.formas.map((x) => x.forma).join() === 'Cheque,Tijolos', `cheque que pagou duas entregas aparece uma vez; nomes simples (${A.formas.map((x) => x.forma + ' ' + x.v).join(', ')})`);
  ok(r.D.fin === 5300 && r.D.merc === 325 && r.D.comb === 0 && r.D.aj === 0, 'dinheiro separado de mercadoria');
  const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: true }); };
  await page.evaluate(() => { SV = 'lenha'; UIRV.id = 'rc_lenha_pag'; UIRV.setor = 'lenha'; JBNAV.ir('#/relvendas'); }); await page.waitForSelector('.pf-c', { timeout: 15000 });
  ok(await page.evaluate(() => location.hash === '#/lenhaPagForma' && document.querySelectorAll('.pf-c').length === 2 && !/sem dinheiro/i.test(document.querySelector('.pf-g').textContent) && document.documentElement.scrollWidth <= innerWidth), 'a lista de relatórios abre a tela nova, sem rolagem lateral no celular'); await foto('pag-celular');
  await page.click('.pf-c summary'); ok(await page.evaluate(() => document.querySelectorAll('.pf-c')[0].querySelector('.pf-l').offsetHeight > 0), 'ao tocar, abre cada pagamento');
  await page.selectOption('[data-pf-f]', 'f_b'); ok(await page.evaluate(() => document.querySelectorAll('.pf-c').length === 1 && /300,00/.test(document.querySelector('.pf-c header').textContent)), 'filtro de fornecedor');
  await page.selectOption('[data-pf-f]', ''); await page.click('[data-pf-n="-1"]'); ok(await page.evaluate(() => /Nenhum pagamento/.test(document.querySelector('.sv-corpo').textContent)), 'mês anterior vazio'); await page.click('[data-pf-m="tudo"]'); ok(await page.evaluate(() => document.querySelectorAll('.pf-c').length === 2), 'Tudo mostra todos');
  const doc = await page.evaluate(() => { const D = LENHA_PAG_V334.folha({ blocos: [] }, LENHA_PAG_V334.dados()); return D.blocos.filter((b) => b.titulo).map((b) => b.titulo); });
  ok(doc.join() === 'Resumo por fornecedor,Fornecedor Exemplo A,Fornecedor Exemplo B', `documento separado por fornecedor (${doc.join(', ')})`);
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
