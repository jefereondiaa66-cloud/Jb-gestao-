#!/usr/bin/env node
// Teste de ponta a ponta da V252 (combustível do barro à vista na Extração do barro e abastecimento AVULSO), no navegador, com o
// programa REAL (saida/claude.html) e o banco central simulado. Dados só de teste, em memória.
// Pedido do Jeferson (14/12/2026): os abastecimentos do barro (com caçamba ou avulsos, sem caminhão de ninguém) têm que aparecer
// de forma simples na tela Extração do barro.
//  · em "Abastecido em: Veículo da extração do barro" existe a opção “Avulso (sem caminhão)”;
//  · o avulso é guardado SEM veículo (igual ao de terceiro) e com avulsoBarro; salvo, abre só para consulta mostrando “Avulso (sem caminhão)”;
//  · a tela Extração do barro tem o quadro “Combustível do barro” com os avulsos e os de caçamba, e o total do mês;
//  · abastecimento de outra máquina da fábrica não aparece nesse quadro;
//  · trocar “Abastecido em” desmarca o avulso (e passa a exigir o veículo).
// Uso: node scripts/construir.mjs && node scripts/testar-avulso-barro-v252.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const docs = [
  ['barro', '2026-01-s0', { chave: '2026-01-s0', items: { cfg: { id: 'cfg', jbt: 'config', data: '2026-01-01', mostrarExtracao: true } } }],
  ['locais', 'l_cacamba', { id: 'l_cacamba', setor: 'combustivel', nome: 'Caçamba Teste', tipo: 'Caminhão', controleUso: 'Hodômetro (km)', setorTrabalho: 'Barro', situacao: 'Ativo', responsavel: 'Motorista da Caçamba' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s500', { id: 'p_s500', setor: 'combustivel', nome: 'Diesel S500', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_pa', { id: 'l_pa', setor: 'combustivel', nome: 'Pá carregadeira', tipo: 'Pá carregadeira', controleUso: 'Horímetro (horas)', setorTrabalho: 'Barro', situacao: 'Ativo' }],
  ['locais', 'l_cam', { id: 'l_cam', setor: 'combustivel', nome: 'Caminhão de entrega', tipo: 'Caminhão', controleUso: 'Hodômetro (km)', setorTrabalho: 'Entrega', situacao: 'Ativo' }],
  /* veículo cadastrado à mão com o mesmo código de uma caçamba do Barro (como as caçambas de terceiros cadastradas à mão) */
  ['locais', 'cac_manual', { id: 'cac_manual', setor: 'combustivel', nome: 'Caçamba Ford Cargo 2324 – Dono Teste', tipo: 'Caminhão', setorTrabalho: 'Barro', propriedade: 'Arrendada', responsavel: 'Dono Teste', situacao: 'Ativo', criadoEm: '2026-12-09T14:57:00.000Z', alteradoEm: '2026-12-09T14:57:00.000Z' }],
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
try {
  const ctx = await browser.newContext();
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

  /* utilidades dentro da página */
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ((document.querySelector('.veu .modal') || {}).textContent || '—').slice(0, 160) + ' | gaveta: ' + (GAV ? GAV.mod + '/' + GAV.id + (GAV.sujo ? ' (alterada)' : '') : '—')); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      /* o que está no banco central (simulado), seja documento solto ou agrupado */
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      /* confirma a janela que estiver aberta (confirmar() ou modalV()) */
      confirmarJanela: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"], .veu .modal [data-ok]')); const b = document.querySelector('.veu .modal [data-r="1"]') || document.querySelector('.veu .modal [data-ok]'); b.click(); await T.dorme(150); },
      salvarGaveta: async () => { await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); document.querySelector('#camada [data-acao="salvar"]').click(); await T.dorme(250); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        const er = [...document.querySelectorAll('#camada .cmp.erro')].map((w) => (w.querySelector('.rot') || {}).textContent + ': ' + (w.querySelector('.msg') || {}).textContent); if (er.length) throw new Error('formulário não salvou: ' + er.join(' | ')); },
      escolher: (k, v) => { const el = document.querySelector('#camada [data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); },
      abrirNovo: async (mod, setor, dados) => { SV = setor; PREFILL = { mod, dados }; location.hash = '#/' + mod + '/novo'; await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(300); },
      comprar: async (setor, forn, prod, qtd, preco, extra) => {
        SV = setor; const R = novoRascunhoV(OP.compra, setor); Object.assign(R, { parteId: forn, itens: [{ produtoId: prod, qtd, preco }], condicao: 'A prazo', vencimento: hoje(), forma: 'Boleto' }, setor === 'lenha' ? { lenhaLocal: 'chao' } : {}, extra || {});
        RASC_V.compra = R; const antes = DATA.compras.length;
        /* a barra de abas às vezes volta para a aba anterior logo depois de trocar a rota: confere e tenta de novo */
        for (let k = 0; k < 4 && !(location.hash === '#/compra/nova' && document.querySelector('#vdOk')); k++) { location.hash = '#/compra/nova'; await T.dorme(900); }
        await T.esperar(() => document.querySelector('#vdOk')); document.querySelector('#vdOk').click();
        await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]') || DATA.compras.length > antes); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        await T.esperar(() => DATA.compras.length > antes); await T.dorme(300); if (DATA.compras.length !== antes + 1) throw new Error('compra gravada ' + (DATA.compras.length - antes) + ' vezes'); return DATA.compras.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0];
      },
    };
  });

  console.log('Abastecimento avulso do barro e quadro na Extração');
  const salvaNovo = (dados, depois) => page.evaluate(async ({ dados, depois }) => {
    if (GAV) { fecharGaveta(); await T.dorme(250); } SV = 'combustivel'; location.hash = '#/consumos'; await T.dorme(500);
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', ...dados.prefill });
    T.escolher('abastecidoEm', dados.abast); await T.dorme(250);
    if (dados.local) { T.escolher('localId', dados.local); await T.dorme(250); }
    /* o estoque de teste é zero: o formulário pede o motivo do saldo negativo (administrador autoriza) */
    const mn = document.querySelector('#camada [data-k="motivoNegativo"]');
    if (mn) { mn.value = 'Teste automático: saldo negativo autorizado'; mn.dispatchEvent(new Event('input', { bubbles: true })); mn.dispatchEvent(new Event('change', { bubbles: true })); await T.dorme(150); }
    const antes = DATA.consumos.length, ids = new Set(DATA.consumos.map((c) => c.id));
    await T.salvarGaveta();
    await T.esperar(() => DATA.consumos.length === antes + 1, 12000); await T.dorme(300);
    return DATA.consumos.find((c) => !ids.has(c.id));
  }, { dados, depois });

  /* 1. a opção existe só em “Veículo da extração do barro” */
  const a = await page.evaluate(async () => {
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 80 });
    const lista = () => [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => [o.value, o.textContent]).filter((x) => x[0]);
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(250); const barro = lista();
    T.escolher('abastecidoEm', 'Máquina da fábrica'); await T.dorme(250); const maq = lista();
    T.escolher('abastecidoEm', 'Veículo da empresa (entrega e administrativo)'); await T.dorme(250); const emp = lista();
    return { barro, maq: maq.map((x) => x[0]), emp: emp.map((x) => x[0]) };
  });
  ok(a.barro[0] && a.barro[0][0] === '__avulso' && /Avulso \(sem caminhão\)/.test(a.barro[0][1]), `“Avulso (sem caminhão)” é a primeira opção de “Veículo da extração do barro” (${a.barro[0] && a.barro[0][1]})`);
  ok(a.barro.some((x) => x[0] === 'l_cacamba') && a.barro.some((x) => x[0] === 'l_pa') && !a.barro.some((x) => x[0] === 'l_cam'), 'a caçamba e a pá do Barro continuam na lista, sem o caminhão de entrega');
  ok(!a.maq.includes('__avulso') && !a.emp.includes('__avulso'), 'a opção avulso não aparece em “Máquina da fábrica” nem em “Veículo da empresa”');

  /* 2. lançar como avulso: guardado sem veículo, com a marca e com o nome do motorista e a observação */
  const b = await salvaNovo({ abast: await page.evaluate(() => window.VEIC_BARRO), local: '__avulso', prefill: { quantidade: 80, operador: 'Cristiano', obs: 'Puxada de barro' } });
  ok(b.abastecidoEm === 'Veículo da extração do barro' && !b.localId && b.avulsoBarro === true, `o avulso fica guardado sem veículo e com a marca avulsoBarro (${JSON.stringify({ l: b.localId, av: b.avulsoBarro })})`);
  ok(b.operador === 'Cristiano' && b.obs === 'Puxada de barro' && +b.quantidade === 80, 'quem puxou, a observação e os litros ficam como foram digitados');
  const bancoB = await page.evaluate(async (id) => { await T.sincronizado(); return T.banco('consumos').find((x) => x.id === id); }, b.id);
  ok(bancoB && !bancoB.localId && bancoB.avulsoBarro === true && bancoB.localId !== '__avulso', 'no banco central também não sobra o código interno da opção');

  /* 3. o de caçamba e o de outra máquina da fábrica */
  const c = await salvaNovo({ abast: await page.evaluate(() => window.VEIC_BARRO), local: 'l_cacamba', prefill: { quantidade: 50, obs: 'Puxada de barro, caçamba' } });
  ok(c.localId === 'l_cacamba' && !c.avulsoBarro, 'o abastecimento com caçamba continua ligado à caçamba e sem a marca de avulso');
  const d = await salvaNovo({ abast: 'Veículo da empresa (entrega e administrativo)', local: 'l_cam', prefill: { quantidade: 30 } }).catch((e) => ({ erro: String(e && e.message) }));
  ok(d && !d.erro && !d.avulsoBarro && d.localId === 'l_cam', `abastecimento comum de veículo da empresa não ganha marca de avulso (${d && (d.erro || d.localId)})`);

  /* 4. o quadro na Extração do barro */
  const e = await page.evaluate(async () => {
    SV = 'barro'; location.hash = '#/barroExtracao';
    await T.esperar(() => document.querySelector('.cbv'), 12000);
    const q = document.querySelector('.cbv'); const itens = [...q.querySelectorAll('li')].map((li) => li.textContent);
    return { texto: q.textContent, itens, n: itens.length };
  });
  ok(/Combustível do barro/.test(e.texto) && e.n === 2, `o quadro “Combustível do barro” aparece na Extração com os 2 lançamentos do barro e sem o da pá (${e.n})`);
  ok(e.itens.some((t) => /Avulso \(sem caminhão\)/.test(t) && /Cristiano/.test(t) && /80/.test(t)), 'o avulso aparece como “Avulso (sem caminhão)” com quem puxou e os litros');
  ok(e.itens.some((t) => /Caçamba Teste/.test(t) && /50/.test(t)), 'o de caçamba aparece com o nome da caçamba');
  ok(/130/.test(e.texto) && /2 lançamento/.test(e.texto), 'o total do mês soma os dois (130 L, 2 lançamentos)');

  /* 5. o toque num item abre o lançamento já no Setor de Combustível */
  const f = await page.evaluate(async () => {
    const a1 = document.querySelector('.cbv li a'); const h = a1.getAttribute('href'); a1.click(); await T.dorme(700);
    return { h, sv: SV, hash: location.hash };
  });
  ok(/^#\/consumos\//.test(f.h) && f.sv === 'combustivel', `tocar num item do quadro marca o Setor de Combustível e abre o lançamento (${f.hash})`);

  /* 6. o abastecimento salvo abre só para consulta (regra do programa) e mostra "Avulso (sem caminhão)" no campo do veículo */
  const g = await page.evaluate(async (id) => {
    if (GAV) { fecharGaveta(); await T.dorme(300); }
    SV = 'combustivel'; location.hash = '#/consumos'; await T.dorme(500);
    abrirRegistro('consumos', id);
    await T.esperar(() => document.querySelector('#camada #c_localId'), 8000); await T.dorme(300);
    const campo = document.querySelector('#camada #c_localId');
    return { valor: campo.value, somenteConsulta: /somente consulta/i.test(document.querySelector('#camada').textContent), salvar: !!document.querySelector('#camada [data-acao="salvar"]'), r: DATA.consumos.find((x) => x.id === id) };
  }, b.id);
  ok(g.valor === 'Avulso (sem caminhão)' && g.somenteConsulta && !g.salvar, `ao abrir o avulso salvo, o campo do veículo mostra “${g.valor}” e a ficha é só de consulta`);
  ok(g.r && !g.r.localId && g.r.avulsoBarro === true && +g.r.quantidade === 80, 'abrir para ver não mudou o registro (continua sem veículo e avulso)');

  /* 7. no formulário novo, trocar “Abastecido em” desmarca o avulso e volta a exigir o veículo */
  const h2 = await page.evaluate(async () => {
    if (GAV) { fecharGaveta(); await T.dorme(300); }
    SV = 'combustivel'; location.hash = '#/consumos'; await T.dorme(500);
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 20 });
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(250);
    T.escolher('localId', '__avulso'); await T.dorme(250);
    const antes = document.querySelector('#camada [data-k="localId"]').value;
    T.escolher('abastecidoEm', 'Máquina da fábrica'); await T.dorme(300);
    const depois = document.querySelector('#camada [data-k="localId"]').value;
    const n0 = DATA.consumos.length; let erro = '';
    try { await T.salvarGaveta(); } catch (x) { erro = String(x && x.message); }
    return { antes, depois, erro, igual: DATA.consumos.length === n0 };
  });
  ok(h2.antes === '__avulso' && h2.depois === '' && /Veículo ou máquina/.test(h2.erro) && h2.igual, `trocar para “Máquina da fábrica” desmarca o avulso e exige escolher a máquina (${h2.erro.slice(0, 60)})`);

  const relevantes = erros.filter((e2) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e2));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nAvulso do barro (V252): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
