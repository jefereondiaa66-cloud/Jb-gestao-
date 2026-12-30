#!/usr/bin/env node
// V377 (30/12/2026): Fluxo de caixa no modelo da planilha do dono — Registro de caixa por dia (descrição, entrada, saída, banco; total de
// entrada, total de saída e restante) e relatórios coloridos. Programa REAL (saida/claude.html) e banco central simulado: nomes e valores
// inventados, só na memória do teste. Uso: node scripts/construir.mjs && node scripts/testar-registro-caixa-v377.mjs   (FOTOS=<pasta>)
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const cod = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const http = createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(readFileSync(join(RAIZ, 'saida/claude.html'))); });
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${http.address().port}`;

const h = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
const FIN = {};
const por = (r) => { const k = r.data.slice(0, 7) + '-s' + (h(r.id) % 8); (FIN[k] = FIN[k] || { chave: k, items: {} }).items[r.id] = { tipo: 'regcx', mov: 'S', saldo: false, obs: '', criadoEm: '2026-12-10T12:00:00.000Z', criadoPor: 'u_D', alteradoEm: '2026-12-10T12:00:00.000Z', alteradoPor: 'u_D', ...r }; };
/* dia 08: abre com 1.000 (Cora 700 + PicPay 300), entra 500, saem 250; dia 09: herda 1.250, sai 100; dia 10: abertura informada; dia 11: linha sem banco */
[['a1', '08', 1, 'E', 700, 'SALDO DE ABERTURA CORA', 'CORA', { saldo: true, soEstes: true }], ['a2', '08', 2, 'E', 300, 'SALDO DE ABERTURA PICPAY', 'PICPAY', { saldo: true, soEstes: true }],
  ['a3', '08', 3, 'E', 500, 'CLIENTE EXEMPLO A', 'CORA'], ['a4', '08', 4, 'S', 200, 'COMBUSTÍVEL EXEMPLO', 'CORA'], ['a5', '08', 5, 'S', 50, 'DIÁRIA EXEMPLO', 'PICPAY'],
  ['b1', '09', 1, 'S', 100, 'BOLETO EXEMPLO', 'CORA'],
  ['c1', '10', 1, 'E', 900, 'SALDO INFORMADO', 'CORA', { saldo: true, soEstes: true }], ['c2', '10', 2, 'S', 400, 'PEÇA EXEMPLO', 'CORA'],
  ['d1', '11', 1, 'E', 80, 'CLIENTE EXEMPLO B', ''], ['d2', '11', 2, 'S', 30, 'LANCHE EXEMPLO', 'CORA'], ['zz', '11', 3, 'S', 999, 'LINHA EXCLUÍDA', 'CORA', { cancelado: { em: 'x', por: 'u_D' } }]]
  .forEach(([id, d, ordem, mov, valor, descricao, banco, x]) => por({ id, data: '2026-12-' + d, ordem, mov, valor, descricao, banco, ...(x || {}) }));

const ini = ({ codigo, FIN, papel }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: papel ? [] : ['u_D'] });
  srv.estado.gravarDireto('acesso', 'u_D', { id: 'u_D', nome: 'Pessoa de Teste', papel: papel || 'admin', ativo: true });
  srv.estado.gravarDireto('config', 'aparencia', { id: 'aparencia', vidroTodos: true });
  Object.entries(FIN).forEach(([k, d]) => srv.estado.gravarDireto('fin', k, d)); window.__srv = srv;
  const vz = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const us = { me: async () => ({ id: 'u_D', name: 'Pessoa de Teste', avatarUrl: '', isOwner: !papel, canEdit: true }), id: async () => 'u_D', isOwner: () => !papel, canEdit: () => true, profiles: async (i) => Object.fromEntries(i.map((x) => [x, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vz : n === 'user' ? us : n === 'mcp' ? srv.mcp : null) };
};
let falhas = 0, feitas = 0; const ok = (c, m, d) => { feitas++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      detalhe: ' + JSON.stringify(d).slice(0, 900)); } };
const navegador = await chromium.launch(); const erros = [];
async function abrir(vp, extra) {
  const ctx = await navegador.newContext({ ...vp, timezoneId: 'America/Fortaleza', acceptDownloads: true }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(String(e && e.message)));
  await p.clock.install({ time: new Date('2026-12-14T13:00:00Z') }); await p.clock.resume();
  await p.addInitScript(ini, { codigo: cod, FIN, ...(extra || {}) }); await p.goto(url);
  await p.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado, null, { timeout: 60000 }); await p.waitForTimeout(700);
  const ir = async (r) => { await p.evaluate((x) => { document.querySelectorAll('.veu').forEach((v) => v.remove()); JBNAV.ir(x); }, r); await p.waitForTimeout(900); };
  const txt = () => p.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText.replace(/\u00a0/g, ' '));
  const cartoes = () => p.evaluate(() => [...document.querySelectorAll('.rcx-k b')].map((b) => b.textContent.replace(/\u00a0/g, ' ')));
  const lancar = async (tipo, desc, valor, banco) => {
    await p.click('#rxNovo'); await p.waitForSelector('#rxDs'); await p.click(`[data-rt="${tipo}"]`); await p.fill('#rxDs', desc);
    await p.evaluate((v) => { const e = document.querySelector('#rxV'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, valor); await p.selectOption('#rxB', banco);
    await p.waitForTimeout(750); await p.evaluate(() => document.querySelector('.veu .modal [data-ok]').click()); await p.waitForFunction(() => !document.querySelector('.veu .modal'), null, { timeout: 12000 }); await p.waitForTimeout(1300);
  };
  return { ctx, p, ir, txt, cartoes, lancar };
}
try {
  for (const [nome, vp] of [['computador', { viewport: { width: 1360, height: 900 } }], ['celular', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    console.log(nome); const { ctx, p, ir, txt, cartoes, lancar } = await abrir(vp);
    await ir('#/ffluxo/2026-12-08');
    ok(JSON.stringify(await cartoes()) === JSON.stringify(['R$ 1.500,00', 'R$ 250,00', 'R$ 1.250,00']), 'dia 08: total de entrada (com o que já havia), total de saída e restante', await cartoes());
    const cores = await p.evaluate(() => { const f = (s) => getComputedStyle(document.querySelector(s)).backgroundColor; return [f('.rcx-k.ent span'), f('.rcx-k.sai span'), f('.rcx-k.res span')]; });
    ok(cores.join() === 'rgb(47, 85, 151),rgb(200, 20, 31),rgb(56, 118, 64)', 'entrada azul, saída vermelha e restante verde', cores);
    const pos = await p.evaluate(() => { const t = document.querySelector('.rcx-t'), r = t.getBoundingClientRect(), c = document.querySelector('.rcx-tot').getBoundingClientRect(); return { pos: getComputedStyle(t).position, abaixo: r.top >= c.bottom, larg: document.documentElement.scrollWidth <= innerWidth + 1, n: t.querySelectorAll('tbody tr').length, cor: getComputedStyle(t.querySelector('tbody tr.sai td')).color }; });
    ok(pos.pos === 'static' && pos.abaixo && pos.larg && pos.n === 5, 'a tabela fica abaixo dos totais, sem sair da tela', pos);
    const lin = await p.evaluate(() => { const c = (t) => { const r = document.querySelector('.rcx-t tbody tr.' + t), d = r.querySelector('td.d'); const f = (e) => getComputedStyle(e).backgroundColor; return [f(d) === 'rgba(0, 0, 0, 0)' ? f(r) : f(d), getComputedStyle(d).color]; }; return { e: c('ent'), s: c('sai') }; });
    ok(lin.e.join() === 'rgb(230, 237, 248),rgb(47, 85, 151)' && lin.s.join() === 'rgb(252, 235, 236),rgb(200, 20, 31)', 'linha de entrada toda azul e linha de saída toda vermelha (nome e fundo)', lin);
    if (FOTOS) await p.screenshot({ path: join(FOTOS, nome + '-dia.png') });
    await ir('#/ffluxo/2026-12-09'); ok((await txt()).includes('Restante do Dia 08/12') || (await txt()).includes('Restante do dia 08/12'), 'dia 09 abre sozinho com o restante do dia 08', (await txt()).slice(0, 600));
    ok((await cartoes()).join() === 'R$ 1.250,00,R$ 100,00,R$ 1.150,00', 'dia 09: contas certas', await cartoes());
    await ir('#/ffluxo/2026-12-10'); ok((await cartoes()).join() === 'R$ 900,00,R$ 400,00,R$ 500,00', 'saldo informado no dia vale no lugar do restante de antes', await cartoes());
    await ir('#/ffluxo/2026-12-11'); { const t = await txt(); ok(t.includes('sem banco ou com o banco trocado') && !t.includes('Linha Excluída') && (await cartoes()).join() === 'R$ 580,00,R$ 30,00,R$ 550,00', 'linha sem banco: avisa e soma no total; a excluída não conta', [t.slice(0, 500), await cartoes()]); }

    await ir('#/ffluxo'); ok((await cartoes())[2] === 'R$ 550,00', 'hoje, sem lançamento, já mostra o restante do último dia', await cartoes());
    await lancar('E', 'VENDA EXEMPLO', '1.000,00', 'PICPAY'); await lancar('S', 'DESPESA EXEMPLO', '150,50', 'CORA');
    ok((await cartoes()).join() === 'R$ 1.550,00,R$ 150,50,R$ 1.399,50', 'lança entrada e saída e o restante se refaz', await cartoes());
    const g = await p.evaluate(() => DATA.fin.filter((x) => x.tipo === 'regcx' && x.data === '2026-12-14').map((x) => [x.mov, x.valor, x.banco, x.criadoPor, !!x.criadoEm]));
    ok(g.length === 2 && g.every((x) => x[3] === 'u_D' && x[4]), 'fica guardado quem lançou e quando', g);
    ok(await p.evaluate(() => !(DATA.fTitulos || []).length && !(DATA.fin || []).some((x) => /pag|receb|titulo/.test(x.tipo))), 'lançar aqui não cria conta a pagar, conta a receber nem despesa');
    await p.click('[data-rx]:has-text("Despesa Exemplo")'); await p.waitForTimeout(700); const cp = await p.evaluate(() => (document.querySelector('.cpv-papel') || {}).innerText || '');
    ok(/150,50/.test(cp) && /Despesa Exemplo/.test(cp) && /Pessoa de Teste/.test(cp), 'tocar no lançamento abre o comprovante com valor, descrição e quem lançou', cp);
    await p.evaluate(() => JB_COMP1.fechar(false));
    await p.evaluate(() => { const x = DATA.fin.find((y) => y.descricao === 'DESPESA EXEMPLO'); JB_REGCX.janela(x); }); await p.waitForSelector('#rxV');
    await p.evaluate(() => { const e = document.querySelector('#rxV'); e.value = '200,00'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(750); await p.evaluate(() => document.querySelector('.veu .modal [data-ok]').click()); await p.waitForTimeout(1200);
    ok((await cartoes())[2] === 'R$ 1.350,00', 'editar muda o restante', await cartoes());
    await p.click('[data-rx]:has-text("Despesa Exemplo")'); await p.waitForTimeout(700); await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Excluir' && b.offsetParent).pop().click()); await p.waitForTimeout(700);
    await p.evaluate(() => [...document.querySelectorAll('.veu button')].filter((b) => b.textContent.trim() === 'Excluir' && b.offsetParent).pop().click()); await p.waitForTimeout(1300);
    ok((await cartoes())[2] === 'R$ 1.550,00' && await p.evaluate(() => { const x = DATA.fin.find((y) => y.descricao === 'DESPESA EXEMPLO'); return !!(x && x.cancelado && x.cancelado.por === 'u_D'); }), 'excluir tira da conta, mas o registro continua guardado', await cartoes());

    await p.click('[data-rxm=per]'); await p.waitForTimeout(600); ok((await cartoes()).join() === 'R$ 1.580,00,R$ 780,00,R$ 1.550,00', 'por período: entradas, saídas e restante', await cartoes());
    ok((await p.evaluate(() => document.querySelectorAll('.rcx-p tbody tr').length)) === 5 && (await txt()).includes('não é igual ao restante do dia anterior'), 'uma linha por dia e aviso quando a abertura não bate');
    await p.fill('#rxQ', 'combustivel'); await p.waitForTimeout(900); ok((await cartoes())[1] === 'R$ 200,00' && (await txt()).includes('Combustível Exemplo'), 'pesquisa sem acento', await cartoes());
    await ir('#/ffluxo/previsto'); const pv = await txt(); ok(/Previsto/i.test(pv) && /Realizado/i.test(pv) && /A receber/i.test(pv) && !/TOTAL ENTRADA/.test(pv), 'a tela de antes (previsto e realizado) continua inteira na outra aba', pv.slice(0, 300));

    const R = await p.evaluate(async () => {
      const P = { ...JB_REGCX.periodo('2026-12-08', '2026-12-10'), de: '2026-12-08', ate: '2026-12-10' }; const D = JB_REGCX.docCaixa(P); const ht = htmlDoc(D); const wd = typeof wordDoc === 'function' ? await (async () => { try { const w = await wordDoc(JB_REGCX.docCaixa(P)); return typeof w === 'string' ? w : w && w.text ? await w.text() : ''; } catch (e) { return ''; } })() : '';
      const F = JB_REGCX.livroX(P); const z = new Uint8Array(await JB_REGCX.zip(F).arrayBuffer()); const xm = Object.keys(F).every((k) => !new DOMParser().parseFromString(F[k], 'application/xml').querySelector('parsererror'));
      return { ht, wd, z: [z[0], z[1], z.length > 2000], xm, folhas: (F['xl/workbook.xml'].match(/<sheet /g) || []).length, est: F['xl/styles.xml'], so: JB_REGCX.docCaixa(P, true).blocos.length, tudo: JB_REGCX.docCaixa(P).blocos.length, form: F['xl/worksheets/sheet2.xml'] };
    });
    for (const [c, m] of [['2F5597', 'entrada azul'], ['C8141F', 'saída vermelha'], ['387640', 'restante verde']]) { ok(R.ht.toUpperCase().includes('#' + c), 'relatório com ' + m); ok(R.est.includes(c), 'Excel com ' + m); }
    ok(R.z[0] === 0x50 && R.z[1] === 0x4B && R.z[2] && R.xm && R.folhas === 4 && /<f>SUM\(/.test(R.form), 'Excel válido: resumo, uma aba por dia e fórmulas', [R.z, R.xm, R.folhas]);
    ok(await p.evaluate(() => { const b = JB_REGCX.docCaixa({ ...JB_REGCX.periodo('2026-12-08', '2026-12-08'), de: '2026-12-08', ate: '2026-12-08' }).blocos.find((x) => x.cores && x.cores.lin); const i = b.cores.lin.indexOf('sai'); return [0, 1, 2, 3].every((c) => { const k = corRel(b, 'body', i, c); return k.f === 'FCEBEC' && k.l === 'C8141F'; }); }), 'no relatório, na foto e no Word a linha de saída também é toda vermelha');
    ok(/<c r="A10" s="11"/.test(R.form) && R.est.split('<cellXfs')[1].split('<xf ')[12].includes('fillId'), 'no Excel, a linha de saída no estilo vermelho');
    ok(R.so < R.tudo, 'dá para tirar só o resumo dos dias');
    ok(await p.evaluate(() => { const c = coresDeCab(['Mês', 'Entradas', 'Saídas', 'Resultado'], [['x', '1', '2', '3']]); return c && c.col[1] === 'ent' && c.col[2] === 'sai' && c.col[3] === 'res'; }), 'os outros relatórios do Fluxo de caixa saem coloridos pelo título da coluna');
    ok(erros.length === 0, 'sem erro no programa', erros); await ctx.close();
  }
  console.log('perfil só de leitura'); { const { ctx, p, ir, cartoes } = await abrir({ viewport: { width: 1280, height: 860 } }, { papel: 'consulta' }); await ir('#/ffluxo/2026-12-08');
    const r = await p.evaluate(() => ({ novo: !!document.querySelector('#rxNovo'), pode: pode('ffluxo') })); ok(!r.novo, 'quem não lança no Financeiro não vê o botão Novo lançamento', r);
    if (r.pode) ok((await cartoes()).length === 3, 'mas vê os totais'); await ctx.close(); }
} catch (e) { falhas++; console.error('  ✘ ' + (e && e.stack || e)); } finally { await navegador.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s) em ${feitas}.` : `\nTudo certo: ${feitas} conferências.`); process.exit(falhas ? 1 : 0);
