#!/usr/bin/env node
// Teste de ponta a ponta da V217 (requisição do Almoxarifado para o Combustível = uso direto), no navegador, com o programa
// REAL (saida/claude.html) e o banco central SIMULADO (scripts/lib/servidor-falso.mjs).
// Só dados fictícios, em memória: nada vai para o banco real da Cerâmica Concretiza.
// Uso: node scripts/construir.mjs && node scripts/testar-requisicao-combustivel.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const CNPJ = '11222333000181';
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10 Teste', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['produtos', 'p_oleo', { id: 'p_oleo', setor: 'combustivel', nome: 'Óleo 10W40 Teste', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Óleo lubrificante', precoCompra: 20 }],
  ['produtos', 'p_graxa', { id: 'p_graxa', setor: 'combustivel', nome: 'Graxa Teste', unidade: 'kg', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Graxa' }],
  ['locais', 'l_carreg', { id: 'l_carreg', setor: 'combustivel', nome: 'Carregadeira Teste', tipo: 'Máquina', situacao: 'Ativo' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', nome: 'Distribuidora Fictícia', tipoPessoa: 'Jurídica', cnpj: CNPJ, doc: CNPJ, situacao: 'Ativo' }],
  ['estoqueMov', mes + '-s0', { chave: mes + '-s0', items: {
    m1: { id: 'm1', setor: 'combustivel', tipo: 'Entrada', data: hoje, hora: '05:00', produtoId: 'p_s10', quantidade: 500, delta: 500, motivo: 'Estoque inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z', criadoPor: 'u_DONO' },
    m2: { id: 'm2', setor: 'combustivel', tipo: 'Entrada', data: hoje, hora: '05:01', produtoId: 'p_graxa', quantidade: 10, delta: 10, motivo: 'Estoque inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z', criadoPor: 'u_DONO' },
    m3: { id: 'm3', setor: 'combustivel', tipo: 'Entrada', data: hoje, hora: '05:02', produtoId: 'p_oleo', quantidade: 40, delta: 40, motivo: 'Estoque inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z', criadoPor: 'u_DONO' } } }],
];
/* os documentos do almoxarifado ficam no grupo certo (o mesmo cálculo do programa), para uma edição não criar cópia */
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const almItens = {
    fa1: { id: 'fa1', jbt: 'fornecedor', nome: 'Distribuidora Fictícia', doc: CNPJ, ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' },
    i_balde: { id: 'i_balde', jbt: 'item', foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, codigo: 'PEC-901', nome: 'BALDE OLEO 10W40 TESTE', categoria: 'Peças e manutenção', unidade: 'unidade', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' },
    i_filtro: { id: 'i_filtro', jbt: 'item', foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, codigo: 'PEC-902', nome: 'FILTRO LUBRIFICANTE TESTE', categoria: 'Peças e manutenção', unidade: 'unidade', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' },
    i_luva: { id: 'i_luva', jbt: 'item', foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, codigo: 'EPI-901', nome: 'Luva de raspa teste', categoria: 'EPI', unidade: 'par', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' },
    i_soja: { id: 'i_soja', jbt: 'item', foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, codigo: 'COZ-901', nome: 'Óleo de soja teste', categoria: 'Cozinha', unidade: 'unidade', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' } };
const grupos = {};
Object.values(almItens).forEach((r) => { const k = mes + '-s' + (hashTxt(r.id) % 6); (grupos[k] = grupos[k] || { chave: k, items: {} }).items[r.id] = r; });
Object.entries(grupos).forEach(([k, d]) => docs.push(['alm', k, d]));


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
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.JB_ESTOQUE, null, { timeout: 30000 });

  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ([...document.querySelectorAll('.veu .modal')].map((m) => m.textContent).join(' || ') || '—').slice(0, 300)); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      sinc: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(350); },
      ultimoOk: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]')); const bs = [...document.querySelectorAll('.veu .modal [data-r="1"]')]; bs[bs.length - 1].click(); await T.dorme(200); },
      /* janela do estoque integrado: preenche e confirma; depois confirma a pergunta final, se houver */
      janela: async (campos, extra) => { await T.esperar(() => document.querySelector('.ei-modal')); const m = document.querySelector('.ei-modal');
        Object.entries(campos).forEach(([k, v]) => { const el = m.querySelector(k); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
        if (extra) await extra(); m.querySelector('[data-r="1"]').click(); await T.dorme(300);
        const conf = [...document.querySelectorAll('.veu .modal:not(.ei-modal) [data-r="1"]')]; if (conf.length) { conf[conf.length - 1].click(); await T.dorme(300); }
        await T.esperar(() => !document.querySelector('.ei-modal') || (document.querySelector('[data-eierro]') || {}).textContent, 6000); return (document.querySelector('[data-eierro]') || {}).textContent || ''; },
      fecharJanelas: () => document.querySelectorAll('.veu').forEach((v) => v.remove()),
      escolha: async (k) => { await T.esperar(() => document.querySelector('.ei-modal .ei-ops')); const t = document.querySelector('.ei-modal h3').textContent; document.querySelector('.ei-modal .ei-ops [data-k="' + k + '"]').click(); await T.dorme(250); return t; },
      total: (pid, iid) => { const i = window.ALMOX_V52.ITEM(iid); const f = +(i && i.fatorSetor) || 1; return Math.round((ALMOX_V52.estI(iid).saldo * f + saldoP(pid)) * 1000) / 1000; },
      mestre: (pid) => DATA.almItens.find((i) => i.produtoSetorId === pid),
      entradaAlm: async (draft) => { const d = { ...ALMOX_V52.rascunhoE(null), fornecedorId: 'fa1', forma: 'prazo', nParc: 1, ...draft }; ALMOX_V52.setRE(d); const antes = DATA.almEntradas.length;
        /* V226: produto do almoxarifado só entra com foto no cadastro; aqui o cadastro de exemplo já tem a foto */
        for (const l of (draft.itens || [])) { const it = ALMOX_V52.ITEM(l.itemId); if (it && !(it.foto && it.foto.id)) { const ant = JSON.parse(JSON.stringify(it)); await gravarRegistro('almItens', { ...ant, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 } }, ant, false); } }
        JBNAV.ir('#/almEntrada/nova'); await T.esperar(() => document.querySelector('#eOk')); await T.dorme(200); document.querySelector('#eOk').click();
        await T.dorme(300); if (DATA.almEntradas.length === antes && document.querySelector('.veu .modal [data-r="1"]')) await T.ultimoOk();
        await T.esperar(() => DATA.almEntradas.length > antes, 8000); await T.sinc(); return DATA.almEntradas.find((e) => !window.__vistas || !window.__vistas.has(e.id)); },
      compra: async (prod, qtd, nf) => { SV = 'combustivel'; const R = novoRascunhoV(OP.compra, 'combustivel'); Object.assign(R, { parteId: 'f_posto', itens: [{ produtoId: prod, qtd, preco: 6 }], condicao: 'A prazo', vencimento: hoje(), forma: 'Boleto', nf: nf || '' });
        RASC_V.compra = R; for (let k = 0; k < 4 && !(location.hash === '#/compra/nova' && document.querySelector('#vdOk')); k++) { location.hash = '#/compra/nova'; await T.dorme(900); }
        await T.esperar(() => document.querySelector('#vdOk')); await T.dorme(1200); document.querySelector('#vdOk').click(); await T.esperar(() => document.querySelector('.veu .modal'), 4000).catch(() => {}); await T.dorme(200); },
    };
  });


  /* rascunho de requisição, preenchido como a pessoa preencheria; devolve o que o programa gravou */
  await page.evaluate(() => {
    T.rascunho = (extra) => ({ id: null, numero: null, data: hoje(), setor: 'Combustível', maquinaId: '', finalidade: '', solicitante: 'Pessoa Fictícia', autorizado: '', entregador: 'Paulo', obs: '', itens: [], ...extra });
    T.requisitar = async (d) => { const n0 = DATA.almSaidas.length; ALMOX_V52.setRS(d); JBNAV.ir('#/almSaida/nova'); await T.esperar(() => document.querySelector('#sOk')); await T.dorme(150);
      document.querySelector('#sOk').click(); await T.dorme(250); await T.ultimoOk(); await T.esperar(() => DATA.almSaidas.length > n0, 8000); await T.sinc();
      return DATA.almSaidas.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0]; };
  });

  console.log('1. Antes: o óleo está no estoque do Combustível, não no Almoxarifado');
  const c1 = await page.evaluate(async () => { await JB_ESTOQUE.criarMestres(); await T.esperar(() => T.mestre('p_oleo')); await T.sinc(); const m = T.mestre('p_oleo');
    return { id: m.id, alm: ALMOX_V52.estI(m.id).saldo, set: saldoP('p_oleo'), disp: JB_ESTOQUE.saldoSetorItem(m.id), cm: JB_ESTOQUE.custoSetorItem(m.id) }; });
  ok(c1.alm === 0 && c1.set === 40 && c1.disp === 40, `óleo: 0 no Almoxarifado e ${c1.set} L no Combustível`);
  ok(c1.cm === 20, 'o custo do setor vem do cadastro do produto (R$ 20,00 o litro)');

  console.log('2. Conferência: as regras da requisição para o Combustível');
  const c2 = await page.evaluate(async () => { const id = T.mestre('p_oleo').id; const it = (q) => [{ itemId: id, qtd: q }];
    const semFin = ALMOX_V52.conferirS(T.rascunho({ itens: it(10) })).erros;
    const outro = ALMOX_V52.conferirS(T.rascunho({ setor: 'Manutenção', finalidade: 'teste', itens: it(10) })).erros;
    const demais = ALMOX_V52.conferirS(T.rascunho({ finalidade: 'teste', itens: it(50) })).erros;
    const pelaMaquina = ALMOX_V52.conferirS(T.rascunho({ setor: '', maquinaId: 'l_carreg', finalidade: 'teste', itens: it(10) })).erros;
    const ok10 = ALMOX_V52.conferirS(T.rascunho({ finalidade: 'troca de óleo', itens: it(10) }));
    return { semFin, outro, demais, pelaMaquina, ok10: ok10.erros, aviso: ok10.avisos }; });
  ok(c2.semFin.some((x) => /finalidade/.test(x)), 'sem finalidade não passa: ' + c2.semFin.join(' | '));
  ok(c2.outro.some((x) => /insuficiente/.test(x)), 'para outro setor o estoque do Combustível não vale (só o do Almoxarifado)');
  ok(c2.demais.some((x) => /40/.test(x) && /Combustível/.test(x)), 'mais que o saldo do Combustível é recusado: ' + (c2.demais[0] || ''));
  ok(c2.pelaMaquina.length === 0, 'máquina do Combustível (sem digitar o setor) também é destino Combustível');
  ok(c2.ok10.length === 0 && c2.aviso.some((x) => /uso/.test(x)), 'com finalidade passa, com o aviso de que é uso');

  console.log('3. Requisição de 10 L para o Combustível: baixa direto do estoque do setor, como uso');
  const c3 = await page.evaluate(async () => { const id = T.mestre('p_oleo').id; const o0 = saldoP('p_oleo'); const cons0 = DATA.consumos.length; const mov0 = DATA.estoqueMov.length;
    const rq = await T.requisitar(T.rascunho({ maquinaId: 'l_carreg', finalidade: 'troca de óleo', itens: [{ itemId: id, qtd: 10 }] }));
    const l = rq.itens[0]; const movs = JB_MOV.montar('combustivel').filter((r) => /Uso por requisição/.test(r.tipo));
    const cl = window.CL_MOVS('combustivel').filter((m) => /^q:/.test(m.uid));
    return { l, o0, o1: saldoP('p_oleo'), alm: ALMOX_V52.estI(id).saldo, cons: DATA.consumos.length - cons0, mov: DATA.estoqueMov.length - mov0, movs: movs.map((r) => [r.qtd, r.item, r.parte]), cl: cl.map((m) => m.qtd),
      valor: ALMOX_V52.valorSaida(rq), nome: rq.maquinaId, almMov: ALMOX_V52.movsAlm().filter((m) => m.itemId === id && m.tipo === 'Saída').map((m) => m.q) }; });
  ok(c3.l.qtd === 10 && c3.l.qtdSetor === 10 && c3.l.qtdSetorUn === 10 && c3.l.produtoSetorId === 'p_oleo', 'a linha guarda quanto saiu do estoque do Combustível (10 L)');
  ok(c3.o1 === c3.o0 - 10, `o estoque do Combustível baixou: ${c3.o0} → ${c3.o1}`);
  ok(c3.alm === 0, 'o Almoxarifado não ficou negativo (' + c3.alm + ')');
  ok(c3.l.custoTotal === 200 && c3.l.custoSetor === 200 && c3.valor === 200, 'valor da requisição: R$ 200,00 (10 L × R$ 20,00), sem contar em dobro');
  ok(c3.cons === 0 && c3.mov === 0, 'um registro só: nenhum consumo nem movimentação nova foi gravado no Combustível');
  ok(c3.movs.length === 1 && c3.movs[0][0] === -10 && c3.cl.join() === '-10', 'aparece nas Movimentações do Combustível como saída de 10 L');
  ok(c3.almMov.length === 1 && c3.almMov[0] === 0, 'nas Movimentações do Almoxarifado a requisição não tira nada do Almoxarifado (0)');

  console.log('4. Parte do Almoxarifado, parte do estoque do Combustível (o Almoxarifado vem primeiro)');
  const c4 = await page.evaluate(async () => { const id = T.mestre('p_oleo').id; window.__vistas = new Set(DATA.almEntradas.map((e) => e.id));
    await T.entradaAlm({ nota: '7701', itens: [{ itemId: id, qtd: 5, preco: 30, destino: 'almox' }], venc1: hoje() });
    const a0 = ALMOX_V52.estI(id).saldo, s0 = saldoP('p_oleo'); const rq = await T.requisitar(T.rascunho({ setor: '', maquinaId: 'l_carreg', finalidade: 'lubrificação', itens: [{ itemId: id, qtd: 12 }] }));
    const l = rq.itens[0];
    return { a0, s0, l, a1: ALMOX_V52.estI(id).saldo, s1: saldoP('p_oleo'), id: rq.id, tot0: a0 + s0, tot1: ALMOX_V52.estI(id).saldo + saldoP('p_oleo') }; });
  ok(c4.a0 === 5 && c4.s0 === 30, `antes: 5 no Almoxarifado e ${c4.s0} L no Combustível`);
  ok(c4.l.qtd === 12 && c4.l.qtdSetor === 7, '12 L pedidos: 5 saem do Almoxarifado e 7 do estoque do Combustível');
  ok(c4.a1 === 0 && c4.s1 === 23, `depois: Almoxarifado ${c4.a1} e Combustível ${c4.s1}`);
  ok(c4.tot0 - c4.tot1 === 12, 'o estoque total baixou 12 L uma vez só');

  console.log('5. Corrigir e excluir a requisição: o saldo do Combustível acompanha sozinho');
  const c5 = await page.evaluate(async () => { const id = T.mestre('p_oleo').id; const rq = DATA.almSaidas.find((s) => s.itens[0].qtd === 12);
    /* edita de 12 para 8 L: 5 do Almoxarifado e 3 do Combustível */
    ALMOX_V52.setRS({ id: rq.id, numero: rq.numero, data: rq.data, setor: rq.setor, maquinaId: rq.maquinaId, finalidade: rq.finalidade, solicitante: rq.solicitante, autorizado: '', entregador: 'Paulo', obs: '', itens: [{ itemId: id, qtd: 8 }] });
    JBNAV.ir('#/almSaida/' + rq.id + '/editar'); await T.esperar(() => document.querySelector('#sOk')); await T.dorme(150); document.querySelector('#sOk').click(); await T.dorme(250); await T.ultimoOk();
    await T.esperar(() => (DATA.almSaidas.find((s) => s.id === rq.id) || { itens: [{}] }).itens[0].qtd === 8, 8000); await T.sinc();
    const e = DATA.almSaidas.find((s) => s.id === rq.id).itens[0]; const aposEdicao = { l: [e.qtd, e.qtdSetor], s: saldoP('p_oleo'), a: ALMOX_V52.estI(id).saldo };
    await apagar('almSaidas', DATA.almSaidas.find((s) => s.id === rq.id)); await T.esperar(() => !DATA.almSaidas.some((s) => s.id === rq.id), 8000); await T.sinc();
    return { aposEdicao, s: saldoP('p_oleo'), a: ALMOX_V52.estI(id).saldo, movs: JB_MOV.montar('combustivel').filter((r) => /Uso por requisição/.test(r.tipo)).length }; });
  ok(c5.aposEdicao.l.join() === '8,3' && c5.aposEdicao.s === 27 && c5.aposEdicao.a === 0, `editar para 8 L: 3 do Combustível (saldo ${c5.aposEdicao.s}), Almoxarifado ${c5.aposEdicao.a}`);
  ok(c5.s === 30 && c5.movs === 1, `excluir devolve ao estoque do Combustível (saldo ${c5.s}) e some das movimentações`);
  ok(c5.a === 5, 'e os 5 que saíram do Almoxarifado voltam para ele (' + c5.a + ')');

  console.log('6. Item que não é do Combustível segue como sempre (baixa só o Almoxarifado)');
  const c6 = await page.evaluate(async () => { window.__vistas = new Set(DATA.almEntradas.map((e) => e.id));
    await T.entradaAlm({ nota: '7702', itens: [{ itemId: 'i_filtro', qtd: 3, preco: 50 }], venc1: hoje() });
    const f0 = ALMOX_V52.estI('i_filtro').saldo, s0 = saldoP('p_oleo');
    const rq = await T.requisitar(T.rascunho({ maquinaId: 'l_carreg', finalidade: 'troca do filtro', itens: [{ itemId: 'i_filtro', qtd: 1 }] }));
    const l = rq.itens[0]; const erro = ALMOX_V52.conferirS(T.rascunho({ itens: [{ itemId: 'i_filtro', qtd: 9 }], finalidade: 'x' })).erros;
    return { f0, f1: ALMOX_V52.estI('i_filtro').saldo, s0, s1: saldoP('p_oleo'), l, erro }; });
  ok(c6.f1 === c6.f0 - 1 && c6.s1 === c6.s0, 'o filtro baixou do Almoxarifado e o estoque do Combustível não mexeu');
  ok(!('qtdSetor' in c6.l) && c6.l.custoTotal === 50, 'a linha do filtro fica como sempre foi (sem campos novos), R$ 50,00');
  ok(c6.erro.some((x) => /insuficiente/.test(x) && !/estoque do Combustível/.test(x)), 'filtro acima do saldo continua recusado');

  console.log('7. Transferir continua existindo, agora com o aviso de que uso é requisição');
  const c7 = await page.evaluate(async () => { const id = T.mestre('p_oleo').id; JB_ESTOQUE.abrirTransferir(id); await T.esperar(() => document.querySelector('.ei-modal')); const t = document.querySelector('.ei-modal').textContent; T.fecharJanelas(); return t; });
  ok(/requisição para o Combustível/.test(c7), 'a janela de Transferir avisa: para usar agora, faça uma requisição');

  ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { console.error(e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
