#!/usr/bin/env node
// Teste de ponta a ponta da V235 (estoque central de diesel), no navegador, com o programa REAL (saida/claude.html) e o banco
// central simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca no estoque real da Concretiza.
// Pedido do Jeferson (09/12/2026): o abastecimento do Barro e o da Fábrica (Setor de Combustível) passam a mexer num ÚNICO
// estoque de diesel S10. Os seis testes obrigatórios do pedido:
//   1. entrada de 5.000 L → os dois módulos mostram 5.000 L;
//   2. saída de 700 L no Barro → 4.300 L nos dois;
//   3. saída de 300 L na Fábrica → 4.000 L nos dois;
//   4. sair e entrar de novo (sessão nova lendo o mesmo banco) → continua 4.000 L;
//   5. lançamentos ao mesmo tempo nos dois módulos (e de outro aparelho) → nada se perde, saldo igual;
//   6. relatórios individuais e consolidados batem com o estoque central.
// E mais: entrada repetida entre os setores pede confirmação, saldo negativo só com autorização, estorno sem apagar,
// conferência física (ajuste com a medição), histórico de cada setor e a tela no celular.
// Uso: node scripts/construir.mjs && node scripts/testar-diesel-central.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
const ONTEM = +hoje.slice(8, 10) >= 2 ? dia(-1) : hoje;
const R = { criadoEm: '2026-01-02T12:00:00.000Z', criadoPor: 'u_DONO' };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true, tonCarrada: 12, valorCarrada: 150, ...R },
    jz1: { id: 'jz1', jbt: 'jazida', data: '2026-01-02', nome: 'Jazida Teste', distanciaKm: 6, ...R },
    mt1: { id: 'mt1', jbt: 'motorista', data: '2026-01-02', nome: 'Motorista Teste', tipo: 'Próprio', forma: 'Por carrada', valorCarrada: 150, ...R } } }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Escavadeira', setorTrabalho: 'Barro', controleUso: 'Horímetro (h)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['locais', 'l_pa', { id: 'l_pa', setor: 'combustivel', nome: 'Pá carregadeira da fábrica', tipo: 'Pá carregadeira', setorTrabalho: 'Carregamento', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', tipoPessoa: 'Jurídica', nome: 'Posto Teste', situacao: 'Ativo' }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const enderecoBase = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0, passou = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (c) passou++; else falhas++; };

async function abrir(dados, largura) {
  const ctx = await browser.newContext({ viewport: { width: largura || 1280, height: 1500 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, dados }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    dados.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, dados });
  await page.goto(enderecoBase + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    const num = (s) => { const m = String(s || '').replace(/\./g, '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };
    window.T = {
      num,
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash); },
      ir: async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); },
      kpis: () => Object.fromEntries([...document.querySelectorAll('#svCorpo .hero .kpi')].map((k) => [((k.querySelector('.l') || {}).textContent || '').trim(), { v: ((k.querySelector('.v') || {}).textContent || '').trim(), s: ((k.querySelector('.delta') || {}).textContent || '').trim(), cls: k.className, href: k.getAttribute('href') }])),
      kpi: (rot) => { const e = Object.entries(T.kpis()).find(([l]) => l.startsWith(rot)); return e ? e[1] : null; },
      abas: () => [...document.querySelectorAll('#conteudo .sv-abas a span')].map((s) => s.textContent.trim()),
      txt: () => (document.getElementById('svCorpo') || document.querySelector('#conteudo') || document.body).textContent.replace(/\s+/g, ' '),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      dsl: () => T.banco('barro').filter((x) => x.jbt === 'dsl'),
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(300); },
      confirmarJanela: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"], .veu .modal [data-ok]')); const b = document.querySelector('.veu .modal [data-r="1"]') || document.querySelector('.veu .modal [data-ok]'); b.click(); await T.dorme(200); },
      salvarGaveta: async () => { await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); document.querySelector('#camada [data-acao="salvar"]').click(); await T.dorme(300); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        const er = [...document.querySelectorAll('#camada .cmp.erro')].map((w) => (w.querySelector('.rot') || {}).textContent + ': ' + (w.querySelector('.msg') || {}).textContent); if (er.length) throw new Error('formulário não salvou: ' + er.join(' | ')); },
      abrirNovo: async (mod, setor, dados) => { SV = setor; PREFILL = { mod, dados }; JBNAV.ir('#/' + mod + '/novo'); await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); await T.dorme(250); },
      /* o saldo que cada módulo mostra (Barro: abastecer máquina e receber diesel; Fábrica: lista de abastecimentos, formulário e início do Combustível; tela central) */
      telas: async () => {
        const o = {};
        await T.ir('#/barroAbast'); o.barroAbast = T.num((T.kpi('Estoque atual') || {}).v);
        await T.ir('#/barroReb'); o.barroReb = T.num((T.kpi('Estoque atual compartilhado') || {}).v);
        await T.ir('#/barroExtracao'); o.barroExtracao = T.num((T.kpi('Diesel S10') || {}).v);
        SV = 'combustivel'; await T.ir('#/consumos'); const fx = document.querySelector('.dslc-faixa .resumo div b'); o.fabLista = fx ? T.num(fx.textContent) : NaN;
        await T.ir('#/setor-combustivel'); o.fabInicio = T.num((T.kpi('Diesel S10 · estoque central') || {}).v);
        const ea = (T.kpi('Estoque atual') || {}).v || ''; const m = /S10\s*(-?[\d.,]+)/.exec(ea); o.fabEstoque = m ? T.num(m[1]) : NaN;
        await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s10' }); const sd = (document.querySelector('#camada [data-campo="_saldo"]') || {}).textContent || ''; const ms = /Saldo atual:\s*(-?[\d.,]+)/.exec(sd); o.fabForm = ms ? T.num(ms[1]) : NaN; fecharGaveta(); await T.dorme(200);
        await T.ir('#/dieselCentral'); o.central = T.num((T.kpi('Estoque atual compartilhado') || {}).v);
        o.saldoP = saldoP('p_s10');
        return o;
      },
    };
  });
  return { ctx, page, erros };
}
const semErros = (erros) => { const rel = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e)); ok(rel.length === 0, rel.length ? 'erros de JavaScript: ' + rel.slice(0, 3).join(' | ') : 'sem erros de JavaScript'); };
const sim = async (page) => { const b = page.locator('.veu button[data-r="1"]'); let n = 0; while (await b.count() && n++ < 3) { await b.first().click(); await page.waitForTimeout(450); } };
const esp = (page, ms) => page.waitForTimeout(ms || 600);
const todosIguais = (o, v) => Object.entries(o).filter(([k]) => k !== 'saldoP').every(([, x]) => Math.abs(x - v) < 0.001) && Math.abs(o.saldoP - v) < 0.001;
const fmt = (o) => Object.entries(o).map(([k, v]) => k + '=' + v).join(' · ');

async function receber(page, { data, hora, litros, resp }) {
  await page.evaluate(() => T.ir('#/barroReb'));
  await page.fill('#rbData', data); await page.fill('#rbHora', hora); await page.fill('#rbLitros', String(litros));
  await page.fill('#rbResp', resp || 'Bayron Teste');
  await page.click('#rbOk'); await esp(page, 800); await sim(page); await esp(page, 500);
}
/* V342: o formulário do Barro ficou para quem não tem o Setor de Combustível liberado; aqui a pessoa do Barro é esse caso (o caminho novo,
   Novo abastecimento › Barro, é testado em testar-combustivel-dois-botoes-v342.mjs) */
const soBarro = (page, liga) => page.evaluate((liga) => { if (liga) { window.__sl = window.__sl || setoresLiberados; setoresLiberados = () => SETOR_IDS.filter((x) => x !== 'combustivel'); } else if (window.__sl) setoresLiberados = window.__sl; }, liga);
async function abastecerBarro(page, { data, hora, litros, preco, aut }) {
  await soBarro(page, true); await page.evaluate(() => T.ir('#/barroAbast'));
  await page.selectOption('#abMaq', 'l_esc'); await esp(page, 400);
  await page.fill('#abData', data); await page.fill('#abHora', hora); await page.fill('#abLitros', String(litros)); await page.fill('#abPreco', String(preco || 6.39));
  await page.fill('#abResp', 'Operador Teste'); await esp(page, 200);
  await page.click('#abOk'); await esp(page, 700);
  if (aut) { await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill(aut); await page.locator('.veu button', { hasText: 'Autorizar e lançar' }).click(); await esp(page, 900); }
  else await sim(page);
  await esp(page, 500);
  await page.evaluate(() => { try { if (window.JB_COMP1) JB_COMP1.fechar(false); } catch (e) {} });
  await soBarro(page, false);
}

try {
  console.log('0. As duas pontas: menu e tela do estoque central');
  const A = await abrir(docs);
  { const { page, erros } = A;
    const a = await page.evaluate(async () => { SV = 'combustivel'; await T.ir('#/setor-combustivel'); const abas = T.abas(); await T.ir('#/dieselCentral');
      return { abas, tit: (document.querySelector('#svCorpo h1') || {}).textContent, k: Object.keys(T.kpis()), v: (T.kpi('Estoque atual compartilhado') || {}).v }; });
    ok(a.abas.includes('Estoque central de diesel'), `Combustível: opção "Estoque central de diesel" no alto (${a.abas.join(' · ')})`);
    ok(/Estoque central · Diesel S10/.test(a.tit || ''), 'a tela abre com o nome certo (V245: título por combustível)');
    ok(['Estoque atual compartilhado', 'Última entrada de diesel', 'Total de entradas', 'Consumido pelo Barro', 'Consumido pela Fábrica', 'Saldo do mês'].every((r, i) => (a.k[i] || '').startsWith(r)), `indicadores pedidos: ${a.k.map((x) => x.split(' ·')[0]).join(' | ')}`);
    ok(/^0 L$/.test(a.v || ''), 'começa zerado (nada inventado)');
    const b = await page.evaluate(async () => { await T.ir('#/barroExtracao'); const abas = T.abas(); await T.ir('#/barroDiesel'); return { abas, tit: (document.querySelector('#svCorpo h1') || {}).textContent, sv: /Setor do Barro/.test((document.querySelector('.sv-topo') || {}).textContent || '') ? 'barro' : '?' }; });
    ok(b.abas.includes('Estoque central de diesel') && /Estoque central · Diesel S10/.test(b.tit || '') && b.sv === 'barro', `Barro: a mesma tela, aberta dentro do Setor do Barro (${b.abas.join(' · ')} | ${b.tit} | ${b.sv})`);
    semErros(erros); }

  console.log('1. TESTE 1: entrada de 5.000 L → os dois módulos mostram 5.000 L');
  { const { page, erros } = A;
    await receber(page, { data: ONTEM, hora: '08:00', litros: 5000 });
    const g = await page.evaluate(() => T.dsl());
    ok(g.length === 1 && g[0].tipo === 'entrada' && g[0].litros === 5000, 'a entrada é registrada UMA vez, no setor que recebeu (Barro)');
    ok(await page.evaluate(() => T.banco('compras').length + T.banco('estoqueMov').length) === 0, 'nenhuma cópia na Fábrica (sem compra nem entrada duplicada)');
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 5000), `5.000 L em todas as telas dos dois setores (${fmt(t)})`);
    semErros(erros); }

  console.log('2. TESTE 2: saída de 700 L no Barro → 4.300 L nos dois');
  { const { page, erros } = A;
    await abastecerBarro(page, { data: hoje, hora: '00:02', litros: 700 });
    const g = await page.evaluate(() => T.dsl().filter((x) => x.tipo === 'saida'));
    ok(g.length === 1 && g[0].litros === 700 && g[0].localId === 'l_esc' && g[0].origem === 'abastecimento', 'saída de 700 L gravada no Barro, com a máquina');
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 4300), `4.300 L em todas as telas (${fmt(t)})`);
    semErros(erros); }

  console.log('3. TESTE 3: saída de 300 L na Fábrica → 4.000 L nos dois');
  { const { page, erros } = A;
    const r = await page.evaluate(async () => { await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s10', localId: 'l_pa', quantidade: 300 }); await T.salvarGaveta(); await T.esperar(() => DATA.consumos.length === 1); await T.sincronizado();
      const c = T.banco('consumos'); return { n: c.length, q: c[0] && c[0].quantidade, ant: c[0] && c[0].anterior, atu: c[0] && c[0].atual, setor: c[0] && c[0].setor }; });
    ok(r.n === 1 && r.q === 300 && r.setor === 'combustivel', 'abastecimento de 300 L gravado na Fábrica (Setor de Combustível)');
    ok(r.ant === 4300 && r.atu === 4000, `o lançamento guarda o saldo central antes e depois (${r.ant} → ${r.atu})`);
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 4000), `4.000 L em todas as telas (${fmt(t)})`);
    const h = await page.evaluate(async () => { await T.ir('#/barroReb'); return T.txt(); });
    ok(/Histórico do diesel lançado pelo Barro/.test(h) && !/Pá carregadeira da fábrica/.test(h), 'o histórico do Barro mostra só os lançamentos do Barro');
    const hf = await page.evaluate(async () => { SV = 'combustivel'; await T.ir('#/consumos'); const b = document.querySelector('[data-ab345="Máquina da fábrica"]'); if (b) { b.click(); await new Promise((r) => setTimeout(r, 500)); } const l = document.querySelector('#corpoLista'); return (l ? l.textContent : T.txt()).replace(/\s+/g, ' '); });
    ok(/Pá carregadeira da fábrica/.test(hf) && !/Escavadeira Teste/.test(hf), 'a lista de Abastecimentos, em Fábrica, mostra só os da Fábrica (V345)');
    semErros(erros); }

  console.log('4. TESTE 4: sair e entrar de novo (sessão nova lendo o mesmo banco) → 4.000 L');
  const banco = await A.page.evaluate(() => [...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.dados]));
  await A.ctx.close();
  const B = await abrir(banco);
  { const { page, erros } = B;
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 4000), `depois de entrar de novo, continua 4.000 L em todas as telas (${fmt(t)})`);
    semErros(erros); }

  console.log('5. TESTE 5: lançamentos ao mesmo tempo nos dois módulos e de outro aparelho → nada se perde');
  { const { page, erros } = B;
    const r = await page.evaluate(async () => {
      const agora = new Date().toISOString(); const h = hoje();
      const b = (id, q) => ({ id, tipo: 'saida', origem: 'abastecimento', data: h, hora: '00:1' + id.slice(-1), combustivel: 'Diesel S10', litros: q, localId: 'l_esc', operador: 'Op', responsavel: 'Resp', precoL: 6.39, custo: Math.round(q * 639) / 100, criadoEm: agora, criadoPor: 'u_DONO' });
      const f = (id, q) => ({ id, setor: 'combustivel', produtoId: 'p_s10', quantidade: q, unidade: 'L', origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', localId: 'l_pa', data: h, hora: '00:2' + id.slice(-1), custoUnit: 0, custoTotal: 0, criadoEm: agora, criadoPor: 'u_DONO' });
      /* outro aparelho grava direto no banco, no MESMO documento do mês, enquanto esta tela grava (o banco junta item por item) */
      const outro = (col, rec) => { const k = chaveBucket(col, rec); const d = window.__srv.estado.docs.get(col + '/' + k); const items = { ...((d && d.dados.items) || {}) }; items[rec.id] = rec; window.__srv.estado.gravarDireto(col, k, { chave: k, items }); };
      const p = [gravar('barroDsl', b('cc_b1', 11), null), gravar('consumos', f('cc_f1', 13), null), gravar('barroDsl', b('cc_b2', 17), null), gravar('consumos', f('cc_f2', 19), null)];
      outro('barro', { ...b('cc_o1', 23), jbt: 'dsl' }); outro('consumos', f('cc_o2', 29));
      await Promise.all(p); await T.sincronizado(); await APP.central.sincronizar().catch(() => {}); await T.dorme(1500);
      const ids = ['cc_b1', 'cc_b2', 'cc_o1'];const idsF = ['cc_f1', 'cc_f2', 'cc_o2'];
      return { b: T.dsl().filter((x) => ids.includes(x.id)).length, f: T.banco('consumos').filter((x) => idsF.includes(x.id)).length,
        tela: DATA.barroDsl.filter((x) => ids.includes(x.id)).length + DATA.consumos.filter((x) => idsF.includes(x.id)).length };
    });
    ok(r.b === 3 && r.f === 3, `no banco: 3 saídas do Barro e 3 da Fábrica, nenhuma perdida (Barro ${r.b} · Fábrica ${r.f})`);
    ok(r.tela === 6, `a tela recebeu os 6 lançamentos, inclusive os do outro aparelho (${r.tela})`);
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 3888), `saldo igual em todas as telas: 4.000 − 112 = 3.888 L (${fmt(t)})`);
    /* dois toques seguidos no botão de abastecer: um lançamento só */
    const n0 = await page.evaluate(() => T.dsl().length);
    await soBarro(page, true); await page.evaluate(() => T.ir('#/barroAbast'));
    await page.selectOption('#abMaq', 'l_esc'); await esp(page, 400);
    await page.fill('#abLitros', '8'); await page.fill('#abPreco', '6.39'); await page.fill('#abResp', 'Operador Teste');
    await page.dblclick('#abOk'); await esp(page, 1200); await sim(page); await esp(page, 400);
    await page.evaluate(() => { try { if (window.JB_COMP1) JB_COMP1.fechar(false); } catch (e) {} });
    await soBarro(page, false);
    ok(await page.evaluate(() => T.dsl().length) === n0 + 1, 'dois toques seguidos no botão: um abastecimento só');
    ok(await page.evaluate(() => saldoP('p_s10')) === 3880, 'saldo 3.880 L');
    semErros(erros); }

  console.log('6. TESTE 6: relatórios individuais e consolidados batem com o estoque central');
  { const { page, erros } = B;
    const r = await page.evaluate(async () => {
      const s = saldoP('p_s10'); const J = window.JB_DIESEL; const L = J.movsCentral(); const O = J.origem(); const m = hoje().slice(0, 7);
      const Rm = J.resumo('2000-01-01', hoje());
      const consB = T.dsl().filter((x) => x.tipo === 'saida' && !x.anulada).reduce((a, x) => a + x.litros, 0);
      const consF = T.banco('consumos').filter((x) => x.produtoId === 'p_s10' && x.origem !== 'Posto externo').reduce((a, x) => a + x.quantidade, 0);
      const ent = T.dsl().filter((x) => x.tipo === 'entrada').reduce((a, x) => a + x.litros, 0);
      /* Combustível › Movimentações (V151) com o item Diesel S10: a soma das linhas que mexem no estoque */
      const mv = (window.CL_MOVS('combustivel') || []).filter((x) => x.produtoId === 'p_s10').reduce((a, x) => a + x.qtd, 0);
      SV = 'combustivel'; await T.ir('#/dieselCentral');
      const linhaMes = [...document.querySelectorAll('#svCorpo table tbody tr')].find((tr) => /Mês/.test((tr.querySelector('td') || {}).getAttribute ? tr.querySelector('td').getAttribute('data-l') : '') && tr.textContent.includes(fMes(m)));
      const fimMes = linhaMes ? T.num(linhaMes.querySelector('td[data-l="Fim"]').textContent) : NaN;
      const kB = T.num((T.kpi('Consumido pelo Barro') || {}).v), kF = T.num((T.kpi('Consumido pela Fábrica') || {}).v);
      const ult = L[L.length - 1].saldo;
      await T.ir('#/barroReb'); const sb = [...document.querySelectorAll('#svCorpo table tbody tr')][0]; const sbV = sb ? T.num(sb.querySelector('td[data-l="Saldo central após"]').textContent) : NaN;
      return { s, ult, fab: O.fab, barro: O.barro, tot: O.total, fim: Rm.fim, consB, consF, rB: Rm.consB, rF: Rm.consF, ent, rE: Rm.ent, mv, fimMes, kB, kF, sbV, mes: m };
    });
    ok(r.ult === r.s && r.tot === r.s && r.fim === r.s, `saldo do item = soma da linha do tempo = conciliação = resumo (${r.s} L)`);
    ok(Math.abs(r.fab + r.barro - r.s) < 0.001, `conciliação: Fábrica ${r.fab} + Barro ${r.barro} = ${r.s}`);
    ok(r.rB === r.consB && r.rF === r.consF && r.rE === r.ent, `consumo por setor igual ao banco (Barro ${r.rB} = ${r.consB} · Fábrica ${r.rF} = ${r.consF} · entradas ${r.rE})`);
    ok(r.mv === r.s, `Movimentações do Combustível (Diesel S10) somam o mesmo saldo (${r.mv})`);
    ok(r.fimMes === r.s, `tabela mês a mês: o fim de ${r.mes} é o saldo de hoje (${r.fimMes})`);
    ok(r.kB === r.consB && r.kF === r.consF, `indicadores do mês na tela central (Barro ${r.kB} · Fábrica ${r.kF})`);
    ok(r.sbV === r.s, `histórico do Barro: "Saldo central após" do último lançamento = ${r.sbV}`);
    const rel = await page.evaluate(async () => { SV = 'combustivel'; await T.ir('#/movCombustivel'); return T.txt(); });
    ok(/Barro/.test(rel) && /Abastecimento de máquina \(Barro\)|Recebimento de diesel \(Barro\)/.test(rel), 'as Movimentações do Combustível mostram também os lançamentos do Barro, com o setor');
    semErros(erros); }

  console.log('6b. S500 (V245): um único estoque central, separado do S10');
  { const { page, erros } = B;
    const s10 = await page.evaluate(() => saldoP('p_s10'));
    await page.evaluate(() => T.ir('#/barroReb'));
    await page.click('[data-dslcomb="Diesel S500"]'); await esp(page, 700);
    await receber(page, { data: ONTEM, hora: '09:00', litros: 2000 });
    const e5 = await page.evaluate(() => T.dsl().filter((x) => x.combustivel === 'Diesel S500'));
    ok(e5.length === 1 && e5[0].tipo === 'entrada' && e5[0].litros === 2000, 'recebimento de S500 gravado no Barro, com o combustível marcado');
    ok(await page.evaluate(() => saldoP('p_s500')) === 2000, 'o item Diesel S500 da Fábrica já mostra os 2.000 L recebidos no Barro');
    const rc = await page.evaluate(async () => { await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', localId: 'l_pa', quantidade: 500 }); await T.salvarGaveta(); await T.esperar(() => T.banco('consumos').some((x) => x.produtoId === 'p_s500')); await T.sincronizado(); const c = T.banco('consumos').filter((x) => x.produtoId === 'p_s500'); return { n: c.length, ant: c[0] && c[0].anterior, atu: c[0] && c[0].atual }; });
    ok(rc.n === 1 && rc.ant === 2000 && rc.atu === 1500, `abastecimento de S500 na Fábrica desconta do mesmo saldo (${rc.ant} → ${rc.atu})`);
    await abastecerBarro(page, { data: hoje, hora: '00:03', litros: 300 });
    const g5 = await page.evaluate(() => T.dsl().filter((x) => x.combustivel === 'Diesel S500' && x.tipo === 'saida'));
    ok(g5.length === 1 && g5[0].litros === 300 && g5[0].origem === 'abastecimento', 'abastecimento de máquina do Barro com S500, gravado com o combustível');
    ok(await page.evaluate(() => saldoP('p_s500')) === 1200, 'saldo único do S500: 2.000 − 500 − 300 = 1.200 L');
    const k = await page.evaluate(async () => { const o = {}; await T.ir('#/barroReb'); o.reb = T.num((T.kpi('Estoque atual compartilhado') || {}).v); SV = 'combustivel'; await T.ir('#/dieselCentral'); o.central = T.num((T.kpi('Estoque atual compartilhado') || {}).v); o.tit = (document.querySelector('#svCorpo h1') || {}).textContent; return o; });
    ok(k.reb === 1200 && k.central === 1200 && /Diesel S500/.test(k.tit || ''), `os dois setores mostram o MESMO saldo de S500 (Barro ${k.reb} · central ${k.central})`);
    await page.click('[data-dslcomb="Diesel S10"]'); await esp(page, 700);
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, s10), `o S10 não muda com os lançamentos de S500 (${fmt(t)})`);
    semErros(erros); }

  console.log('7. Entrada repetida entre os setores: pergunta antes, nada se duplica');
  { const { page, erros } = B;
    const c0 = await page.evaluate(() => T.banco('compras').length);
    const r = await page.evaluate(async () => {
      SV = 'combustivel'; const R = novoRascunhoV(OP.compra, 'combustivel'); const d0 = T.dsl().find((x) => x.tipo === 'entrada');
      Object.assign(R, { parteId: 'f_posto', data: d0.data, itens: [{ produtoId: 'p_s10', qtd: 5000, preco: 6.5 }], condicao: 'A prazo', vencimento: hoje(), forma: 'Boleto' });
      RASC_V.compra = R; JBNAV.ir('#/compra/nova'); await T.esperar(() => document.querySelector('#vdOk')); await T.dorme(300); document.querySelector('#vdOk').click();
      await T.esperar(() => document.querySelector('.veu .modal')); const t = document.querySelector('.veu .modal').textContent;
      document.querySelector('.veu .modal [data-r="0"]').click(); await T.dorme(500); return t; });
    ok(/já pode estar no estoque central/.test(r) && /5\.000 L/.test(r), 'compra igual a um recebimento do Barro: o sistema pergunta antes');
    ok(await page.evaluate(() => T.banco('compras').length) === c0, 'respondendo Cancelar, a compra não é gravada');
    semErros(erros); }

  console.log('8. Saldo negativo: só com autorização (administrador ou gerente)');
  { const { page, erros } = B;
    /* Fábrica: estoquista não passa do saldo central */
    const f = await page.evaluate(async () => { APP.papel = 'estoquista'; await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s10', localId: 'l_pa', quantidade: 99999 }); let msg = ''; try { await T.salvarGaveta(); } catch (e) { msg = String(e.message); } fecharGaveta(); APP.papel = 'admin'; await T.dorme(200); return { msg, n: T.banco('consumos').filter((x) => x.produtoId === 'p_s10').length }; });
    ok(/Estoque insuficiente/.test(f.msg) && f.n === 4, `Fábrica: estoquista não lança acima do saldo central (${f.msg.slice(0, 90)} · ${f.n})`);
    /* Barro: estoquista também não */
    await page.evaluate(() => { APP.papel = 'estoquista'; });
    const n0 = await page.evaluate(() => T.dsl().length);
    await abastecerBarro(page, { data: hoje, hora: '00:04', litros: 99999 });
    ok(await page.evaluate(() => T.dsl().length) === n0, 'Barro: estoquista não lança acima do saldo central');
    await page.evaluate(() => { APP.papel = 'admin'; });
    await abastecerBarro(page, { data: hoje, hora: '00:05', litros: 4000, aut: 'diesel chega amanhã' });
    const g = await page.evaluate(() => T.dsl().find((x) => x.litros === 4000 && x.tipo === 'saida'));
    ok(!!g && g.aut && g.aut.motivo === 'diesel chega amanhã' && g.aut.falta === 120, `administrador autoriza com motivo; a autorização fica gravada (falta ${g && g.aut && g.aut.falta} L)`);
    ok(await page.evaluate(() => saldoP('p_s10')) === -120, 'o saldo central fica −120 L, igual nos dois setores');
    semErros(erros); }

  console.log('9. Estorno e conferência física: nada se apaga');
  { const { page, erros } = B;
    /* anula o abastecimento autorizado: continua no histórico e o diesel volta ao estoque central */
    const id = await page.evaluate(() => T.dsl().find((x) => x.litros === 4000 && x.tipo === 'saida').id);
    await page.evaluate(() => T.ir('#/barroAbast'));
    await page.locator('tr', { has: page.locator(`button[data-abx="${id}"]`) }).locator('button.jbl-m').click(); await esp(page, 400);
    await page.locator('button:visible, [role="menuitem"]:visible, a:visible', { hasText: /^\s*Anular\s*$/ }).first().click(); await esp(page, 500);
    await page.locator('.veu textarea, .veu input[type="text"], .veu input:not([type])').first().fill('lançado a mais');
    await page.locator('.veu button', { hasText: 'Anular abastecimento' }).click(); await esp(page, 900);
    const a = await page.evaluate((i) => ({ x: T.dsl().find((y) => y.id === i), s: saldoP('p_s10') }), id);
    ok(a.x && a.x.anulada === true && a.x.motivoAnulada === 'lançado a mais' && a.s === 3880, `anulado com motivo, o registro continua; o saldo central volta a 3.880 L (${a.s})`);
    /* conferência física: medido 3.850 L → ajuste de −30 L no Combustível, com o antes e o depois */
    await page.evaluate(() => { SV = 'combustivel'; return T.ir('#/dieselCentral'); });
    await page.click('#dcConf'); await esp(page, 400);
    await page.fill('#dcL', '3850'); await page.fill('#dcO', 'régua nos dois tanques às 7h');
    await page.click('.veu button[data-ok]'); await esp(page, 600); await sim(page); await esp(page, 900);
    const c = await page.evaluate(() => ({ m: T.banco('estoqueMov').find((x) => x.conferenciaDsl), s: saldoP('p_s10'), t: T.telas }));
    ok(!!c.m && c.m.tipo === 'Ajuste' && c.m.delta === -30 && c.m.anterior === 3880 && c.m.atual === 3850 && /régua/.test(c.m.obs || ''), 'conferência física vira um ajuste de −30 L, com o antes, o depois e como foi medido');
    const t = await page.evaluate(() => T.telas());
    ok(todosIguais(t, 3850), `depois da conferência, 3.850 L em todas as telas (${fmt(t)})`);
    const tx = await page.evaluate(async () => { await T.ir('#/dieselCentral'); return T.txt(); });
    ok(/Conferência física ·/.test(tx) && /Como o saldo de hoje foi formado/.test(tx), 'a conciliação mostra a conferência física');
    semErros(erros); }

  console.log('10. Celular: a tela central cabe sem rolar para o lado');
  { const banco2 = await B.page.evaluate(() => [...window.__srv.estado.docs.values()].map((d) => [d.colecao, d.id, d.dados]));
    const C = await abrir(banco2, 390);
    const w = await C.page.evaluate(async () => { SV = 'combustivel'; await T.ir('#/dieselCentral'); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
    ok(w.sw <= w.cw + 2, `sem rolagem lateral no celular (${w.sw} ≤ ${w.cw})`);
    semErros(C.erros); await C.ctx.close(); }
  await B.ctx.close();
} catch (e) {
  console.error(e); falhas++;
} finally {
  await browser.close(); http.close();
}
console.log(`\nEstoque central de diesel (V235): ${passou} aprovados, ${falhas} falharam.`);
process.exit(falhas ? 1 : 0);
