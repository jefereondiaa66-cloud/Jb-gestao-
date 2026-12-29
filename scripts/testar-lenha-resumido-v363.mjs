#!/usr/bin/env node
// Teste do extrato Resumido do fornecedor de lenha (V363): programa REAL (saida/claude.html) e banco simulado, com dados fictícios. Confere que o
// Completo não muda, o recorte (da última vez que zerou; conta comprida com o saldo anterior em cima), o cheque repartido somado, o saldo igual ao do
// Completo, a imagem (copiar no computador, compartilhar no celular), o documento, a largura no celular e que nada é gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-resumido-v363.mjs     FOTOS=<pasta> guarda capturas.
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const D = (n) => '2026-10-' + String(n).padStart(2, '0');
const compra = (id, numero, forn, nome, dia, qtd, preco, extra) => ['compras', id, { id, tipoOp: 'compra', setor: 'lenha', numero, data: D(dia), vencimento: D(dia), status: 'Concluída', fornecedorId: forn, fornecedor: { nome },
  itens: [{ produtoId: 'p_lenha', nome: 'Lenha', unidade: 'm³', qtd, preco, total: qtd * preco, baixaEstoque: true }], subtotal: qtd * preco, total: qtd * preco, forma: 'Outra', condicao: 'A prazo', pagamentos: [], criadoEm: D(dia) + 'T08:00:00.000Z', criadoPor: 'u_DONO', ...extra }];
const F = (id, n) => ['fornecedores', id, { id, setor: 'lenha', nome: n, tipoPessoa: 'Física', situacao: 'Ativo' }];
const pg = (id, d, valor, forma) => ({ id, data: D(d), valor, forma, contaId: 'cx', por: 'u_DONO' });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  F('f_a', 'FORNECEDOR CURTO'), F('f_b', 'FORNECEDOR COMPRIDO'), F('f_c', 'FORNECEDOR QUITADO'),
  /* curto: um cheque de 1.500 quitou duas entregas no dia 5 (zerou); depois uma entrega, tijolos e outra entrega */
  compra('a1', 1, 'f_a', 'FORNECEDOR CURTO', 2, 10, 100, { pagamentos: [pg('pa1', 5, 1000, 'Cheque')] }),
  compra('a2', 2, 'f_a', 'FORNECEDOR CURTO', 3, 5, 100, { pagamentos: [pg('pa2', 5, 500, 'Cheque')] }),
  compra('a3', 3, 'f_a', 'FORNECEDOR CURTO', 9, 60.37, 90, { pagamentos: [{ ...pg('pa3', 9, 4020, 'Milheiros (tijolos)'), semDinheiro: true }] }),
  compra('a4', 4, 'f_a', 'FORNECEDOR CURTO', 14, 61.61, 80),
  /* comprido: 14 entregas de 1.000 sem zerar; as duas do dia 5 não podem ser separadas pelo recorte */
  ...Array.from({ length: 14 }, (_, i) => compra('b' + i, 10 + i, 'f_b', 'FORNECEDOR COMPRIDO', i < 4 ? i + 1 : i === 4 ? 4 : i, 10, 100)),
  compra('c1', 40, 'f_c', 'FORNECEDOR QUITADO', 6, 20, 50, { pagamentos: [pg('pc1', 7, 1000, 'PIX')] }),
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
const erros = [];
async function abrir(op) {
  const ctx = await browser.newContext(op);
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  if (!op.isMobile) await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => d[0] !== 'compras').forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => d[0] === 'compras'));
  await page.waitForFunction((n) => DATA.compras.length === n && (!APP.central || APP.central.estado().pendentes === 0), docs.filter((d) => d[0] === 'compras').length, { timeout: 15000 });
  return { ctx, page };
}
const versoes = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => !/^(uso|log|config|data)/.test(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
const irTela = async (page) => { await page.evaluate(() => { location.hash = '#/lenhaSaldoForn'; }); await page.waitForFunction(() => /#\/relvendas/.test(location.hash) && document.querySelector('.lr3-m'), null, { timeout: 15000 }); await page.waitForTimeout(500); };
const resumido = async (page) => { await page.click('.lr3-m [data-lr="1"]'); await page.waitForSelector('.lr3 .lr3-c', { timeout: 8000 }); await page.waitForTimeout(500); };

try {
  console.log('Lenha: extrato resumido do fornecedor (V363)');
  { /* ---------- computador ---------- */
    const { ctx, page } = await abrir({ viewport: { width: 1366, height: 768 } });
    const antes = await versoes(page);
    const r = await page.evaluate(() => {
      const R = RELS_V.find((x) => x.id === 'rc_lenha_saldo'), U = (f, m) => ({ setor: 'lenha', fornecedor: f, resumo: m });
      const L = LENHA_RESUMO_V363.lista(U('', '')), de = (n) => { const x = L.find((y) => y.fid === n); return { saldo: x.saldo, rows: x.rows.map((l) => [l.data, l.m3, l.ent, l.desc, l.pago, l.saldo]) }; };
      const comp = R.b(U('', ''));
      return { a: de('f_a'), b: de('f_b'), c: de('f_c'), semModo: JSON.stringify(R.b({ setor: 'lenha', fornecedor: 'f_a' })) === JSON.stringify(R.b(U('f_a', ''))), compCols: comp.cols.map((c) => c.l).join('|'), compPartes: R.b(U('f_a', '')).extras.length,
        fecha: comp.rows.every((x) => Math.abs(x.saldo - x.cred - L.find((y) => y.fid === x._fid).saldo) < 0.005 && Math.abs(L.find((y) => y.fid === x._fid).rows.slice(-1)[0].saldo - (x.saldo - x.cred)) < 0.005) };
    });
    ok(r.semModo && r.compCols === 'Fornecedor|Total pago|Falta pagar' && r.compPartes === 3, 'o Completo é o relatório de sempre, com as três partes');
    ok(JSON.stringify(r.a.rows) === JSON.stringify([['05/10/2026', '', '', 'Cheque', 1500, 0], ['09/10/2026', 60.37, 5433.3, 'Lenha', '', 5433.3], ['09/10/2026', '', '', 'Tijolos', 4020, 1413.3], ['14/10/2026', 61.61, 4928.8, 'Lenha', '', 6342.1]]),
      `começa da última vez que zerou, com o cheque repartido somado (${JSON.stringify(r.a.rows)})`);
    ok(r.b.rows[0][3] === 'Saldo anterior' && r.b.rows[0][5] === 3000 && r.b.rows[1][0] === '04/10/2026' && r.b.rows[2][0] === '04/10/2026' && r.b.rows.length === 12 && r.b.saldo === 14000, `conta comprida: saldo anterior em cima e o dia inteiro (${r.b.rows.length} linhas, saldo anterior ${r.b.rows[0][5]})`);
    ok(r.c.saldo === 0 && r.c.rows.length === 2 && r.c.rows[1][3] === 'Pix', 'quem está quitado mostra a última conta');
    ok(r.fecha, 'o saldo de cada fornecedor é igual ao do Completo');

    await irTela(page);
    const t0 = await page.evaluate(() => ({ on: document.querySelector('.lr3-m [aria-pressed="true"]').textContent, tab: !!document.querySelector('.relgrid table.tbl'), res: !!document.querySelector('.lr3') }));
    ok(t0.on === 'Completo' && t0.tab && !t0.res, 'a tela abre no Completo');
    await resumido(page);
    const t1 = await page.evaluate(() => ({ on: document.querySelector('.lr3-m [aria-pressed="true"]').textContent, nomes: [...document.querySelectorAll('.lr3-c h3')].map((x) => x.textContent), val: [...document.querySelectorAll('.lr3-c header b')].map((x) => x.textContent.replace(/\s/g, ' ')), ths: [...document.querySelectorAll('.lr3-c')][0].querySelectorAll('th').length, nota: document.querySelector('.lr3>.ajuda').textContent, velho: !!document.querySelector('.relgrid table.tbl') }));
    ok(t1.on === 'Resumido' && t1.nomes.length === 2 && /Comprido/.test(t1.nomes[0]) && t1.val.join('|') === 'R$ 14.000,00|R$ 6.342,10' && t1.ths === 6 && !t1.velho, `Resumido: só quem tem saldo, com nome e valor em cima (${t1.nomes.join(', ')}: ${t1.val.join(', ')})`);
    ok(/Nada a pagar hoje: .*Quitado/.test(t1.nota), 'os quitados são citados embaixo');
    if (FOTOS) await page.screenshot({ path: join(FOTOS, 'resumido-computador.png'), fullPage: true });
    /* um fornecedor no filtro, e a imagem copiada */
    await page.evaluate(() => { const s = document.querySelector('[data-r=fornecedor]'); s.value = 'f_a'; s.onchange(); });
    await page.waitForFunction(() => document.querySelectorAll('.lr3-c').length === 1, null, { timeout: 8000 }); await page.waitForTimeout(400);
    ok(await page.evaluate(() => /Copiar imagem/.test(document.querySelector('[data-lr-img]').textContent) && document.querySelectorAll('.lr3-c tbody tr').length === 4), 'com um fornecedor, só a tabela dele');
    await page.bringToFront(); await page.click('[data-lr-img]'); await page.waitForFunction(() => /Imagem (copiada|baixada)/.test([...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' ')), null, { timeout: 8000 });
    const cl = await page.evaluate(async () => { try { const it = await navigator.clipboard.read(); const b = await it[0].getType('image/png'); const im = await createImageBitmap(b); return { w: im.width, h: im.height, aviso: [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' ') }; } catch (e) { return { e: String(e) }; } });
    ok(cl.w === 1760 && cl.h > 500 && /Imagem copiada/.test(cl.aviso), `a imagem vai para a área de transferência (${JSON.stringify(cl)})`);
    /* documento dos botões do alto e volta ao Completo */
    const doc = await page.evaluate(() => { const x = RELS_V.find((r) => r.id === 'rc_lenha_saldo').b({ ...UIRV }); const d = exportar('ver', x.doc.arq, x.cols, [...x.rows, { ...Object.fromEntries(x.cols.map((c) => [c.k, ''])), ...x.total }], x.doc.titulo, { filtros: x.doc.filtros, extras: x.extras, devolver: true }); const t = d.blocos.find((b) => b.tipo === 'tabela'); return { tipo: d.tipo, foot: t.foot, n: t.body.length }; });
    ok(/^EXTRATO RESUMIDO/.test(doc.tipo) && doc.foot[0] === 'Total a pagar' && /6\.342,10/.test(doc.foot[5]) && doc.n === 4, `PDF do mesmo jeito, com o total a pagar (${doc.tipo})`);
    await page.click('.lr3-m [data-lr=""]'); await page.waitForFunction(() => !document.querySelector('.lr3') && document.querySelector('.relgrid .ext-ctl'), null, { timeout: 8000 });
    ok(await page.evaluate(() => document.querySelectorAll('.relgrid .rel-extra').length === 3), 'voltar para o Completo mostra tudo de novo');
    ok(await versoes(page) === antes, 'nada foi gravado');
    await ctx.close();
  }
  { /* ---------- celular ---------- */
    const { ctx, page } = await abrir({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    await page.evaluate(() => { window.__env = []; navigator.canShare = () => true; navigator.share = async (o) => { window.__env.push({ text: o.text, nome: o.files[0].name, tipo: o.files[0].type, tam: o.files[0].size }); }; });
    await irTela(page); await resumido(page);
    const m = await page.evaluate(() => ({ pag: document.documentElement.scrollWidth <= innerWidth + 1, tab: [...document.querySelectorAll('.lr3-t')].every((t) => t.scrollWidth <= t.clientWidth + 1), bt: document.querySelector('[data-lr-img]').textContent, alt: Math.round(document.querySelector('.lr3-m .btn').getBoundingClientRect().height) }));
    ok(m.pag && m.tab && /Enviar imagem/.test(m.bt) && m.alt >= 44, `no celular de 360 px a tabela cabe inteira (${JSON.stringify(m)})`);
    await page.evaluate(() => { document.querySelector('[data-lr-img="f_a"]').click(); }); await page.waitForFunction(() => window.__env.length === 1, null, { timeout: 8000 });
    const e = await page.evaluate(() => window.__env[0]);
    ok(/Curto: falta pagar R\$\s6\.342,10/.test(e.text) && e.tipo === 'image/png' && e.tam > 5000, `compartilha a imagem com o nome e o valor (${e.text})`);
    if (FOTOS) await page.screenshot({ path: join(FOTOS, 'resumido-celular.png'), fullPage: true });
    await ctx.close();
  }
  ok(!erros.length, 'sem erro na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { ok(false, 'teste interrompido: ' + String(e && e.stack || e).split('\n').slice(0, 4).join(' ')); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
