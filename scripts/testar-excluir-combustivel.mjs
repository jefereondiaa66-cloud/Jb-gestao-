#!/usr/bin/env node
// Teste de ponta a ponta da V200 (excluir o que foi lançado no Estoque do Combustível, com data e hora do lançamento
// e pergunta antes de apagar), no navegador, com o programa REAL (saida/claude.html) e o banco central SIMULADO.
// Só dados fictícios, em memória: nada vai para o banco real da Cerâmica Concretiza.
// Uso: node scripts/construir.mjs && node scripts/testar-excluir-combustivel.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10 Teste', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_carreg', { id: 'l_carreg', setor: 'combustivel', nome: 'Carregadeira Teste', tipo: 'Máquina', situacao: 'Ativo' }],
];
/* os lançamentos ficam nos mesmos grupos mensais que o programa usa (mesmo cálculo), para a exclusão achar o registro */
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const agrupar = (col, partes, regs) => { const g = {}; regs.forEach((r) => { const k = r.data.slice(0, 7) + '-s' + (hashTxt(r.id) % partes); (g[k] = g[k] || { chave: k, items: {} }).items[r.id] = r; }); Object.entries(g).forEach(([k, d]) => docs.push([col, k, d])); };
// estoque inicial 500 L + uma entrada de teste de 300 L (sem foto e sem valor: fica pendente), lançada às 15:02 (horário de Fortaleza)
agrupar('estoqueMov', 4, [
  { id: 'm1', setor: 'combustivel', tipo: 'Entrada', data: hoje, hora: '05:00', produtoId: 'p_s10', quantidade: 500, delta: 500, anterior: 0, atual: 500, unidade: 'L', integrado: true, motivo: 'Estoque inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z', criadoPor: 'u_DONO' },
  { id: 'm_teste', setor: 'combustivel', tipo: 'Entrada', data: hoje, hora: '15:02', produtoId: 'p_s10', quantidade: 300, delta: 300, anterior: 500, atual: 800, unidade: 'L', integrado: true, motivo: 'Compra sem nota (estoque integrado)', criadoEm: hoje + 'T18:02:17.199Z', criadoPor: 'u_DONO' }]);
// um abastecimento de 80 L
agrupar('consumos', 8, [
  { id: 'c1', setor: 'combustivel', data: hoje, hora: '16:10', produtoId: 'p_s10', localId: 'l_carreg', quantidade: 80, unidade: 'L', anterior: 800, atual: 720, origem: 'Estoque da fábrica', custoUnit: 6, custoTotal: 480, criadoEm: hoje + 'T19:10:00.000Z', criadoPor: 'u_DONO' }]);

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
  const ctx = await browser.newContext({ timezoneId: 'America/Fortaleza' });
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
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.JB_EXCLUIR_V200, null, { timeout: 30000 });

  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      sinc: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(350); },
      abrir: async (aba) => { SV = 'combustivel'; JBNAV.ir('#/estoque'); await T.esperar(() => document.querySelector('.ce-barra')); UIEV.aba = aba; renderTela(); await T.esperar(() => document.querySelector('.ce-aba.on[data-ceaba="' + aba + '"]')); await T.dorme(200); },
      pergunta: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]')); const m = [...document.querySelectorAll('.veu .modal')].pop(); return { titulo: m.querySelector('h3').textContent, texto: m.querySelector('p').textContent, ok: m.querySelector('[data-r="1"]').textContent }; },
      responde: async (sim) => { const m = [...document.querySelectorAll('.veu .modal')].pop(); m.querySelector(sim ? '[data-r="1"]' : '[data-r="0"]').click(); await T.dorme(500); },
    };
  });

  console.log('1. Entradas de produtos: aparece quando foi lançada e o botão Excluir');
  const c1 = await page.evaluate(async () => { await T.abrir('ent');
    const lin = document.querySelector('.ce-ent:has([data-ceex="estoqueMov:m_teste"])');
    return { tem: !!lin, texto: lin ? lin.textContent : '', esperado: JB_EXCLUIR_V200.quando({ criadoEm: DATA.estoqueMov.find((m) => m.id === 'm_teste').criadoEm }), nBotoes: document.querySelectorAll('[data-ceex^="estoqueMov:"]').length }; });
  ok(c1.tem, 'a entrada de teste tem o botão Excluir');
  ok(/às \d{2}:\d{2}/.test(c1.esperado) && c1.texto.includes('Lançada em ' + c1.esperado), 'mostra "Lançada em ' + c1.esperado + '" (data e hora do lançamento)');
  ok(/15:02/.test(c1.esperado), 'a hora mostrada é a local (15:02 em Fortaleza para 18:02 UTC)');
  ok(c1.nBotoes === 2, 'as duas entradas do estoque têm o botão (' + c1.nBotoes + ')');

  console.log('2. Pergunta antes de apagar: cancelar não apaga nada');
  const c2 = await page.evaluate(async () => { document.querySelector('[data-ceex="estoqueMov:m_teste"]').click();
    const q = await T.pergunta(); const saldo0 = saldoP('p_s10'); await T.responde(false);
    return { q, saldo0, aindaTem: DATA.estoqueMov.some((m) => m.id === 'm_teste'), noBanco: T.banco('estoqueMov').some((m) => m.id === 'm_teste'), saldo: saldoP('p_s10') }; });
  ok(c2.q.titulo === 'Tem certeza que deseja excluir?' && c2.q.ok === 'Sim, excluir', 'pergunta "' + c2.q.titulo + '" com o botão "' + c2.q.ok + '"');
  ok(/Lançado em .* às 15:02 por /.test(c2.q.texto), 'a pergunta repete quando e por quem foi lançado');
  ok(/passa de 720 para 420 L/.test(c2.q.texto), 'a pergunta diz o que muda no saldo (720 → 420 L)');
  ok(c2.aindaTem && c2.noBanco && c2.saldo === 720, 'cancelar: o lançamento continua no sistema e no banco, saldo 720');

  console.log('3. Confirmando: a entrada é apagada, o saldo acompanha e a exclusão fica no histórico');
  const c3 = await page.evaluate(async () => { document.querySelector('[data-ceex="estoqueMov:m_teste"]').click(); await T.pergunta(); await T.responde(true); await T.sinc();
    await T.esperar(() => !document.querySelector('[data-ceex="estoqueMov:m_teste"]'), 5000).catch(() => {});
    return { aindaTem: DATA.estoqueMov.some((m) => m.id === 'm_teste'), noBanco: T.banco('estoqueMov').some((m) => m.id === 'm_teste'), saldo: saldoP('p_s10'), sumiuDaTela: !document.querySelector('[data-ceex="estoqueMov:m_teste"]'),
      outras: DATA.estoqueMov.map((m) => m.id).join(), log: JSON.stringify(DATA.log || []).includes('m_teste') && JSON.stringify(DATA.log || []).includes('exclu') }; });
  ok(!c3.aindaTem && !c3.noBanco, 'a entrada de teste saiu do sistema e do banco');
  ok(c3.saldo === 420 && c3.outras === 'm1', 'saldo 420 L; a outra entrada (m1) ficou intacta');
  ok(c3.sumiuDaTela, 'a lista se atualiza sozinha');
  ok(c3.log, 'a exclusão ficou anotada no histórico de alterações');

  console.log('4. Entrada que já foi usada não pode ser apagada (o saldo ficaria negativo)');
  const c4 = await page.evaluate(async () => { await JB_EXCLUIR_V200.excluir('estoqueMov', 'm1'); await T.dorme(300);
    return { aindaTem: DATA.estoqueMov.some((m) => m.id === 'm1'), pergunta: !!document.querySelector('.veu .modal [data-r="1"]'), toast: (document.querySelector('.toast, #toasts, .toasts') || {}).textContent || '' }; });
  ok(c4.aindaTem && !c4.pergunta, 'a entrada de 500 L não é apagada e nem chega a perguntar');
  ok(/Não dá para excluir/.test(c4.toast) && /ficaria em -80/.test(c4.toast.replace('−', '-')), 'avisa o motivo: ' + c4.toast.slice(0, 150));

  console.log('5. Movimentações: abastecimento também tem Excluir, com data e hora do lançamento');
  const c5 = await page.evaluate(async () => { await T.abrir('mov');
    const lin = document.querySelector('.ce-mvw:has([data-ceex="consumos:c1"])');
    const t = lin ? lin.textContent : '';
    const bm1 = !!document.querySelector('[data-ceex="estoqueMov:m1"]');
    const hash0 = location.hash;
    document.querySelector('[data-ceex="consumos:c1"]').click();
    const q = await T.pergunta(); const hash1 = location.hash; await T.responde(true); await T.sinc();
    return { tem: !!lin, t, bm1, q, mesmaTela: hash0 === hash1, aindaTem: DATA.consumos.some((c) => c.id === 'c1'), noBanco: T.banco('consumos').some((c) => c.id === 'c1'), saldo: saldoP('p_s10') }; });
  ok(c5.tem && /Lançado em .* às 16:10/.test(c5.t), 'a linha do abastecimento mostra "Lançado em … às 16:10"');
  ok(c5.bm1, 'as linhas de entrada do estoque também têm o botão');
  ok(c5.mesmaTela, 'clicar em Excluir não abre o lançamento (continua na lista)');
  ok(/Abastecimento de 80 L/.test(c5.q.texto) && /passa de 420 para 500 L/.test(c5.q.texto), 'a pergunta diz que os 80 L voltam para o estoque (420 → 500 L)');
  ok(!c5.aindaTem && !c5.noBanco && c5.saldo === 500, 'abastecimento excluído: saldo volta para 500 L');

  ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { console.error(e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
