#!/usr/bin/env node
// Teste das cores do Setor da Lenha (V335): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere a cor de cada tela, títulos do
// mesmo tamanho, contraste das letras, que nada passa da largura, que os outros setores não mudam e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-cores-v335.mjs     FOTOS=<pasta> guarda capturas.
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
  console.log('Cores do Setor da Lenha');
  const versao = () => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => ['compras', 'fin', 'fornecedores'].includes(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  const antes = await versao();
  const TELAS = { lenhaLancar: 'verde', compras: 'verde', lenhaMetragem: 'verde', consumos: 'laranja', abLenha: 'laranja', lenhaPagar: 'vermelho', pagar: 'vermelho', estoque: 'azul', lenhaLevar: 'azul', lenhaCreditos: 'roxo', lenhaPagForma: 'turquesa', lenhaDiario: 'marrom', relvendas: 'marrom' };
  for (const vidro of [false, true]) {
    await page.evaluate((v) => document.documentElement.classList.toggle('vis-vc', v), vidro);
    const ruins = [];
    for (const [r, t] of Object.entries(TELAS)) {
      await page.evaluate((x) => { SV = 'lenha'; JBNAV.ir('#/' + x); }, r); await page.waitForTimeout(700);
      const q = await page.evaluate(() => { const s = document.querySelector('.spot.sv'), h = [...document.querySelectorAll('#svCorpo h1')].find((x) => x.offsetHeight), c = h && getComputedStyle(h);
        return { tom: s && s.classList.contains('lv335') && s.dataset.tom, h: c && c.fontSize + c.fontWeight + c.color, larg: document.documentElement.scrollWidth <= innerWidth, caixa: h && /[A-ZÇÃÕ]{5}/.test(h.textContent) }; });
      if (q.tom !== t || q.h !== '22px700rgb(255, 255, 255)' || !q.larg || q.caixa) ruins.push(r + JSON.stringify(q));
      if (FOTOS && vidro) await page.screenshot({ path: join(FOTOS, 'cor-' + r + '.png') });
    }
    ok(!ruins.length, `${Object.keys(TELAS).length} telas${vidro ? ' no Vidro claro' : ''}: cor certa, título igual, sem passar da largura ${ruins.join(' | ')}`);
  }
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/setor-lenha'); }); await page.waitForSelector('.ls287-b .btn'); await page.waitForTimeout(900);
  const bt = await page.evaluate(() => { const L = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    return [...document.querySelectorAll('.ls287-b .btn')].map((b) => { const c = getComputedStyle(b); return { cor: c.backgroundColor, k: 1.05 / (L(c.backgroundColor) + 0.05), txt: c.color, ic: getComputedStyle(b.querySelector('svg')).stroke }; }); });
  /* V337: em cima, só Chegou lenha e Estoque atual coloridos; de Créditos para baixo continua colorido */
  ok(bt.length === 4 && bt[0].k >= 4.5 && bt[0].txt === 'rgb(255, 255, 255)' && bt.slice(1).every((x) => x.cor === 'rgb(255, 255, 255)' && x.txt !== 'rgb(255, 255, 255)' && x.ic !== 'rgb(255, 255, 255)'), `Chegou lenha verde e legível (${bt[0].k.toFixed(1)}), os outros três botões brancos`);
  const ini = await page.evaluate(() => { const g = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e) : {}; };
    return { casca: document.querySelector('.spot.sv').className, est: g('.kpi.c2-kdest').backgroundImage, faixa: g('.c2-home-set').backgroundImage, kpi: g('.hero .kpi.c4').borderLeftWidth, blocos: [...document.querySelectorAll('.ls287-topo>.bloco>h3')].map((x) => getComputedStyle(x).color) }; });
  ok(/lvini/.test(ini.casca) && !/lv335/.test(ini.casca) && /gradient/.test(ini.est) && !/138, 74, 28/.test(ini.faixa) && ini.kpi !== '5px', 'Estoque atual azul; faixa do nome e os outros números sem cor');
  ok(ini.blocos.length > 1 && ini.blocos.every((x) => x === 'rgb(255, 255, 255)'), `quadros de baixo continuam com a faixa colorida (${ini.blocos.length})`);
  /* V336: painel Funções numa cor só e letras iguais */
  const painel = () => page.evaluate(() => { const m = document.querySelector('.c2-mega'); m.parentElement.classList.add('aberto'); const v = [...m.querySelectorAll('.c2-mega-corpo .c2-op')]; const u = (k) => [...new Set(v.map((x) => getComputedStyle(x)[k]))];
    return { fundo: getComputedStyle(m).backgroundColor, n: v.length, itens: u('backgroundColor'), letra: [...new Set([...m.querySelectorAll('.c2-mega-corpo .c2-op span')].map((x) => { const c = getComputedStyle(x); return c.fontSize + c.fontWeight + c.color; }))], caixa: [...m.querySelectorAll('*')].filter((x) => getComputedStyle(x).textTransform === 'uppercase').length }; });
  const fn = await painel();
  ok(fn.n > 15 && fn.fundo === 'rgb(31, 51, 71)' && fn.itens.length === 1 && fn.letra.length === 1 && fn.caixa === 0, `painel Funções: uma cor só, letras iguais, sem maiúsculas (${fn.n} funções, ${fn.letra.join(' / ')})`);
  await page.evaluate(() => { SV = 'vendas'; JBNAV.ir('#/setor-vendas'); }); await page.waitForTimeout(900);
  ok(await page.evaluate(() => !document.querySelector('.lv335,.lvini')), 'os outros setores não mudam');
  ok((await painel()).fundo !== 'rgb(31, 51, 71)', 'o painel Funções dos outros setores não muda');
  ok(antes === await versao(), 'nada foi gravado'); ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
