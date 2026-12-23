#!/usr/bin/env node
// Teste de ponta a ponta dos RELATÓRIOS E INDICADORES do almoxarifado (alm08) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo inventados (nenhum dado real, nenhum estoque verdadeiro movido):
//   A. Antes × depois: os 13 relatórios de sempre, com os MESMOS dados de exemplo, dão as MESMAS linhas e os mesmos números na versão
//      anterior (commit c8f742f, montada aqui mesmo a partir do git, sem arquivo novo no repositório) e na de agora, em vários períodos
//   B. Cada relatório (os 13, os 6 novos, Lançamentos do setor, Resumo e Saldo de contas) abre com dados, sem erro, e a lista fica agrupada
//   C. Os novos batem com os de sempre: consumo por categoria/grupo e maiores consumos = Consumo por setor; valor por categoria = Posição do
//      estoque = soma de estI; comparativo = Compras por fornecedor e Consumo por setor de cada período; parados e ajustes conferidos à mão
//   D. Filtros de período, categoria, grupo e setor (pela tela), com o total refeito pelo que sobrou
//   E. Exportar: CSV, Excel, PDF, imprimir e visualizar levam as mesmas linhas e o MESMO total da tela, com os filtros escritos
//   F. Unidades diferentes nunca são somadas; "sem valor" à vista (tela e arquivo) e fora dos totais em R$
//   G. Relatório vazio (período sem nada e banco vazio) não quebra; abrir, filtrar e exportar não grava nada
//   H. Indicadores no alto da tela; celular sem rolagem para o lado; funções prontas para o painel (ALM08_V263); zero erros de JavaScript
// Uso: node scripts/construir.mjs && node scripts/testar-almox-relatorios-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { RAIZ, montarClaude } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
/* a versão de antes das melhorias de relatórios (a última entrega do Agente 07): montada na memória, só para comparar os números */
const COMMIT_ANTES = 'c8f742f';
const paginaAntes = montarClaude(execSync(`git -C "${RAIZ}" show ${COMMIT_ANTES}:app/jb-gestao.html`, { maxBuffer: 1 << 28 }).toString('utf8'));

const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Pessoal', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Operador Exemplo' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
];
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/antes/claude.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(paginaAntes); return; }
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0, total = 0; const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const titulo = (t) => console.log('\n' + t);
const erros = [];

async function abrir({ largura = 1280, pagina = '/saida/claude.html' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase });
  await page.goto(base + pagina);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  /* guarda a configuração que cada tela de relatórios recebe (como o teste dos relatórios mensais) */
  await page.evaluate(() => { const o = window.telaRelatorios; window.__rels = {}; window.telaRelatorios = function (el, cfg) { try { window.__rels[cfg.h1] = cfg; } catch (e) {} return o.apply(this, arguments); }; window.URAL = JB_RELS.almox.ui; });
  const P = {
    page, ctx,
    ir: async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 10000, state: 'attached' }); },
    foto: (n) => page.screenshot({ path: join(OUT, 'relatorios-' + n + '.png'), fullPage: false }),
    texto: (sel = 'body') => page.evaluate((s) => (document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' '), sel),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|fin|fTitulos|titulos)/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
  };
  return P;
}

/* dados de exemplo (ids fixos: os mesmos nas duas versões). Datas relativas a hoje: m0 = 1º dia deste mês, m1 = 1º dia do mês anterior,
   y1 = 1º dia deste mês no ano passado. Unidades diferentes de propósito (unidade, litro, kg, metro, par). Um item sem preço (i7). */
async function semear(page) {
  await page.evaluate(async () => {
    const d = (n) => addDias(hoje(), n); const m0 = hoje().slice(0, 8) + '01'; const m1 = mesMenos(m0.slice(0, 7), 1) + '-01'; const y1 = String(+m0.slice(0, 4) - 1) + m0.slice(4);
    window.__D = { m0, m1, y1 };
    const ts = (dt, h) => dt + 'T' + h + ':00.000Z';
    await gravar('almGrupos', { ...MODS.almGrupos.padrao(), id: 'gA', nome: 'Fixação Exemplo', categoria: 'Peças e manutenção', ativo: true }, null);
    await gravar('almGrupos', { ...MODS.almGrupos.padrao(), id: 'gB', nome: 'Lubrificantes Exemplo', categoria: 'Peças e manutenção', ativo: true }, null);
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, data: d(-300), ...o }, null, true);
    await mk({ id: 'i1', codigo: 'PEC-901', nome: 'Parafuso Exemplo', categoria: 'Peças e manutenção', grupoId: 'gA', unidade: 'unidade' });
    await mk({ id: 'i2', codigo: 'PEC-902', nome: 'Óleo Exemplo', categoria: 'Peças e manutenção', grupoId: 'gB', unidade: 'litro' });
    await mk({ id: 'i3', codigo: 'LIM-901', nome: 'Detergente Exemplo', categoria: 'Limpeza', unidade: 'unidade' });
    await mk({ id: 'i4', codigo: 'COZ-901', nome: 'Arroz Exemplo', categoria: 'Cozinha', tipoCoz: 'Mercearia', unidade: 'kg' });
    await mk({ id: 'i5', codigo: 'ELE-901', nome: 'Cabo Exemplo', categoria: 'Elétrico', unidade: 'metro', minimo: 50 });
    await mk({ id: 'i6', codigo: 'PEC-903', nome: 'Peça Parada Exemplo', categoria: 'Peças e manutenção', grupoId: 'gA', unidade: 'unidade' });
    await mk({ id: 'i7', codigo: 'ESC-901', nome: 'Item Sem Preço Exemplo', categoria: 'Escritório', unidade: 'unidade' });
    await mk({ id: 'e1', codigo: 'EPI-901', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par' });
    await mk({ id: 't1', codigo: 'FER-901', nome: 'Furadeira Exemplo', categoria: 'Ferramentas', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almFornecedores', { id: 'fB', nome: 'Fornecedor Exemplo B', ativo: true, criadoEm: new Date().toISOString() }, null);
    const ent = (id, data, forn, itens, frete, h) => gravar('almEntradas', { id, criadoEm: ts(data, h || '08:00'), criadoPor: 'u_DONO', data, fornecedorId: forn, nota: 'N-' + id, itens, frete: frete || 0, total: Math.round((itens.reduce((s, l) => s + l.qtd * l.preco, 0) + (frete || 0)) * 100) / 100, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
    await ent('eY', y1, 'fB', [{ itemId: 'i2', qtd: 5, preco: 25 }], 0, '07:00');
    await ent('eOld', d(-200), 'fB', [{ itemId: 'i6', qtd: 4, preco: 50 }]);
    await ent('eA', d(-75), 'fA', [{ itemId: 'i1', qtd: 100, preco: 0.5 }, { itemId: 'i2', qtd: 20, preco: 30 }, { itemId: 'i3', qtd: 10, preco: 8 }, { itemId: 'i4', qtd: 50, preco: 6 }, { itemId: 'i5', qtd: 30, preco: 4 }, { itemId: 'e1', qtd: 10, preco: 12 }, { itemId: 't1', qtd: 2, preco: 300 }], 10);
    await ent('eC', m1, 'fA', [{ itemId: 'i1', qtd: 40, preco: 0.5 }], 0, '07:00');
    await ent('eB', m0, 'fB', [{ itemId: 'i1', qtd: 50, preco: 0.6 }, { itemId: 'i2', qtd: 10, preco: 32 }], 0, '07:00');
    const aj = (id, data, o, h) => gravar('almAjustes', { ...MODS.almAjustes.padrao(), id, data, criadoEm: ts(data, h || '10:00'), criadoPor: 'u_DONO', origem: 'estoque-produtos', ...o }, null);
    await aj('aj1', d(-120), { itemId: 'i7', tipo: 'entrada', qtd: 5, motivo: 'Saldo inicial', precoUnit: '' });
    await aj('aj2', m0, { itemId: 'i3', tipo: 'saida', qtd: 1, motivo: 'Quebrou no uso' });
    await aj('aj3', m0, { itemId: 'i5', tipo: 'entrada', qtd: 2, motivo: 'Sobra de obra', precoUnit: 4 });
    await aj('aj4', m0, { itemId: 'i1', tipo: 'entrada', qtd: 3, motivo: 'Acerto do inventário', inventarioId: 'inv1' });
    await aj('aj5', m0, { itemId: 'i2', tipo: 'saida', qtd: 1, motivo: 'Acerto do inventário', inventarioId: 'inv1' });
    const sai = (id, numero, data, setor, itens, h) => gravar('almSaidas', { ...MODS.almSaidas.padrao(), id, numero, data, setor, solicitante: 'Pessoa Exemplo', criadoEm: ts(data, h || '12:00'), criadoPor: 'u_DONO', itens }, null);
    await sai('s4', 1, y1, 'Produção', [{ itemId: 'i2', qtd: 2 }]);
    await sai('s3', 2, m1, 'Manutenção', [{ itemId: 'i1', qtd: 20 }, { itemId: 'i2', qtd: 3 }]);
    await sai('s1', 3, m0, 'Manutenção', [{ itemId: 'i1', qtd: 30 }, { itemId: 'i2', qtd: 5 }, { itemId: 'i3', qtd: 2 }]);
    await sai('s2', 4, m0, 'Cozinha', [{ itemId: 'i4', qtd: 10 }]);
    await gravar('almDevolucoes', { ...(MODS.almDevolucoes && MODS.almDevolucoes.padrao ? MODS.almDevolucoes.padrao() : {}), id: 'dv1', data: m0, saidaId: 's1', itens: [{ itemId: 'i1', qtd: 5 }], obs: '', criadoEm: ts(m0, '15:00'), criadoPor: 'u_DONO' }, null);
    await gravar('almFuncionarios', { id: 'p1', jbt: 'func', nome: 'Pessoa Exemplo Um', funcao: 'Forneiro', setor: 'Produção', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almEpis', { id: 'ep1', jbt: 'epi', data: m0, funcId: 'p1', itemId: 'e1', qtd: 2, motivo: 'Entrega inicial', entregador: '', ca: '', criadoEm: ts(m0, '13:00'), criadoPor: 'u_DONO' }, null);
    await gravar('almEmprestimos', { id: 'em1', jbt: 'emprestimo', data: m1, previsao: '', itemId: 't1', qtd: 1, funcId: 'p1', setor: 'Produção', obs: '', devData: m0, devEstado: 'Perdida', devObs: 'Caiu no forno', criadoEm: ts(m1, '09:00'), criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 9 && DATA.almEntradas.length === 5 && DATA.almSaidas.length === 4 && DATA.almAjustes.length === 5 && DATA.almDevolucoes.length === 1 && DATA.almEpis.length === 1 && DATA.almEmprestimos.length === 1, null, { timeout: 20000 });
  await page.waitForTimeout(400);
}
/* os 13 relatórios de sempre, em vários períodos: linhas projetadas nas colunas que já existiam */
const IDS_ANTIGOS = ['mes', 'setor', 'maquina', 'item', 'forn', 'cat', 'cozinha', 'epi', 'minimo', 'repor', 'abc', 'grupo', 'saldo'];
async function numerosDosRelatorios(P) {
  await P.ir('#/almRel', '.relgrid');
  return P.page.evaluate((ids) => {
    const cfg = window.__rels['Relatórios do almoxarifado']; const D = window.__D; const h = hoje();
    const fimMes = (m) => addDias(addMeses(m + '-01', 1), -1);
    const Us = [['tudo', '', ''], ['este mês', D.m0, h], ['mês anterior', D.m1, fimMes(D.m1.slice(0, 7))], ['ano passado', D.y1, fimMes(D.y1.slice(0, 7))], ['2020', '2020-01-01', '2020-12-31']];
    const out = {};
    ids.forEach((id) => { const r = cfg.rels.find((x) => x.id === id); if (!r) { out[id] = null; return; }
      out[id] = Us.map(([nome, ini, fim]) => { const R = r.b({ id, rapido: ini ? 'pers' : 'tudo', ini, fim });
        const ks = R.cols.map((c) => c.k);
        return { nome, cols: ks, rows: R.rows.map((x) => ks.map((k) => x[k] == null ? null : x[k])), total: R.total === true ? true : (R.total || null), extras: (R.extras || []).filter((x) => x.rows).map((x) => x.rows.map((y) => x.cols.map((c) => y[c.k]))) }; }); });
    return out;
  }, IDS_ANTIGOS);
}
/* depois de abrir um relatório pela lista: o que a tela mostra */
const telaRel = (page) => page.evaluate(() => {
  const t = document.querySelector('.relgrid table.tbl'); const foot = t && t.tFoot ? [...t.tFoot.rows[0].cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()) : null;
  const ths = t ? [...t.tHead.rows[0].cells].map((c) => c.textContent.trim()) : [];
  return { linhas: t ? t.tBodies[0].rows.length : 0, foot, ths, vazio: !!document.querySelector('.relgrid .vazio'), aberto: (document.querySelector('.rel-trocar b') || {}).textContent || '',
    texto: (document.querySelector('.relgrid') || document.body).innerText.replace(/\s+/g, ' ') };
});
const abrirRel = async (page, id) => { await page.evaluate((id) => { const a = document.querySelector(`.rel-itens a[data-rel="${id}"]`); if (a) a.click(); else { URAL.id = id; renderTela(); } }, id); await page.waitForTimeout(500); };
/* intercepta os arquivos: o download (CSV/Excel), o PDF e a visualização/impressão (o documento montado) */
const prepararCaptura = (page) => page.evaluate(() => {
  window.__arq = []; APP.downloads = { save: async ({ filename, data }) => { const tx = data instanceof Blob ? await data.text() : String(data); window.__arq.push({ nome: filename, tx }); return true; } };
  window.__docs = []; const ePdf = window.emitirPdfDoc, vDoc = window.verDoc;
  window.emitirPdfDoc = async (D) => { window.__docs.push({ f: 'pdf', D }); return true; };
  window.verDoc = (D, o) => { window.__docs.push({ f: o && o.imprimir ? 'imprimir' : 'ver', D }); };
  window.__restaurar = () => { window.emitirPdfDoc = ePdf; window.verDoc = vDoc; };
});
const exportarPelaTela = async (page, x) => { const n0 = await page.evaluate(() => window.__arq.length + window.__docs.length); await page.click(`.relgrid [data-x="${x}"]`);
  await page.waitForFunction((n) => window.__arq.length + window.__docs.length > n, n0, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(200);
  return page.evaluate(() => ({ arq: window.__arq[window.__arq.length - 1] || null, doc: window.__docs.length ? (() => { const d = window.__docs[window.__docs.length - 1]; const tab = d.D.blocos.find((b) => b.tipo === 'tabela'); return { f: d.f, foot: tab && tab.foot, n: tab ? tab.body.length : 0, filtros: JSON.stringify(d.D.quadros || d.D.meta || ''), titulo: d.D.titulo || '' }; })() : null })); };
const ultimaLinhaCsv = (tx) => { const l = tx.replace(/^﻿/, '').trim().split(/\r?\n/); return l[l.length - 1].split(';'); };
const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
const num = (t) => +String(t).replace(/[^\d,-]/g, '').replace(',', '.');

/* ====================================================================================================================== */
titulo('A. Antes × depois: os 13 relatórios de sempre dão os mesmos números (versão ' + COMMIT_ANTES + ' × agora, mesmos dados de exemplo)');
let numerosAntes = null, numerosDepois = null;
{
  const A = await abrir({ pagina: '/antes/claude.html' });
  try { await semear(A.page); numerosAntes = await numerosDosRelatorios(A); } catch (e) { ok(false, 'erro ao montar a versão anterior: ' + (e && e.stack || e.message)); }
  await A.ctx.close();
  const B = await abrir();
  try { await semear(B.page); numerosDepois = await numerosDosRelatorios(B); } catch (e) { ok(false, 'erro ao montar a versão de agora: ' + (e && e.stack || e.message)); }
  await B.ctx.close();
  if (numerosAntes && numerosDepois) {
    let linhasConferidas = 0;
    for (const id of IDS_ANTIGOS) {
      const a = numerosAntes[id], b = numerosDepois[id]; const prob = [];
      if (!a || !b) { ok(false, `relatório ${id} não encontrado (${!a ? 'antes' : 'agora'})`); continue; }
      a.forEach((x, k) => { const y = b[k];
        const pos = x.cols.map((c) => y.cols.indexOf(c)); if (pos.some((p) => p < 0) || pos.some((p, j) => j && p < pos[j - 1])) prob.push(x.nome + ': colunas de antes sumiram ou mudaram de ordem');
        if (x.rows.length !== y.rows.length) prob.push(`${x.nome}: ${x.rows.length} linha(s) antes, ${y.rows.length} agora`);
        x.rows.forEach((r, i) => { const s = y.rows[i] ? pos.map((p) => y.rows[i][p]) : null; if (JSON.stringify(r) !== JSON.stringify(s)) prob.push(`${x.nome} linha ${i + 1}: ${JSON.stringify(r)} ≠ ${JSON.stringify(s)}`); });
        if (JSON.stringify(x.extras) !== JSON.stringify(y.extras.slice(0, x.extras.length))) prob.push(x.nome + ': quadro extra mudou');
        if (x.total && JSON.stringify(x.total) !== JSON.stringify(y.total)) prob.push(x.nome + ': total mudou');
        linhasConferidas += x.rows.length; });
      const nLinhas = a.reduce((s, x) => s + x.rows.length, 0);
      ok(!prob.length, `${id}: as mesmas linhas e os mesmos números em 5 períodos (${nLinhas} linha(s))${prob.length ? ' → ' + prob.slice(0, 3).join(' · ') : ''}`);
    }
    ok(linhasConferidas >= 60, `antes × depois conferiu ${linhasConferidas} linhas no total (dados de exemplo cobrem consumo, compras, EPI, estoque e curva ABC)`);
  }
}

/* ====================================================================================================================== */
titulo('B a H. Relatórios na tela de agora');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page);
    const bd0 = await P.banco();
    await prepararCaptura(page);
    await ir('#/almRel', '.relgrid');

    /* ---------- B. todos abrem, lista agrupada ---------- */
    titulo('B. Cada relatório abre com os dados de exemplo; a lista fica agrupada por assunto');
    const lista = await page.evaluate(() => ({ itens: [...document.querySelectorAll('.rel-itens a[data-rel]')].map((a) => [a.dataset.rel, a.textContent]), grupos: [...document.querySelectorAll('.rel-itens .rel-grupo')].map((g) => g.textContent) }));
    const ids = lista.itens.map((x) => x[0]);
    const NOVOS = ['a08_comp', 'a08_valor', 'a08_catgrp', 'a08_top', 'a08_parados', 'a08_ajper'];
    ok(IDS_ANTIGOS.every((i) => ids.includes(i)) && NOVOS.every((i) => ids.includes(i)) && ids.includes('lanc') && ids.includes('_resumo') && ids.includes('_saldoForn'), `a lista tem os 13 de sempre, os 6 novos, Lançamentos do setor, Resumo e Saldo de contas (${ids.length} relatórios)`);
    ok(['Visão geral', 'Consumo e saídas', 'Compras', 'Estoque e valor', 'EPIs', 'Ajustes e perdas', 'Lançamentos e contas'].every((g) => lista.grupos.map((x) => x.toLowerCase()).includes(g.toLowerCase())), `lista agrupada por assunto: ${lista.grupos.join(' · ')}`);
    const ordemArq = await page.evaluate(() => window.__rels['Relatórios do almoxarifado'].rels.map((r) => r.id));
    ok(ordemArq[0] === 'mes' && ordemArq.slice(0, 13).join() === IDS_ANTIGOS.join(), 'a ordem dos relatórios de sempre no programa não mudou (só a lista na tela é agrupada)');
    await page.evaluate(() => { URAL.rapido = 'tudo'; URAL.ini = ''; URAL.fim = ''; });
    const semDados = [];
    for (const id of ids) { await abrirRel(page, id); const t = await telaRel(page); if (!(t.linhas > 0) && !['maquina', '_saldoForn'].includes(id)) semDados.push(id); }
    ok(!semDados.length, `todos abrem com linhas (exceto Consumo por máquina e Saldo de contas a pagar: os exemplos não têm máquina nem conta em aberto)${semDados.length ? ' · sem linhas: ' + semDados.join(', ') : ''}`);
    await abrirRel(page, 'maquina'); let t = await telaRel(page);
    ok(t.vazio && /Sem dados para estes filtros/.test(t.texto), 'Consumo por máquina sem dados mostra "Sem dados para estes filtros" (não quebra)');

    /* ---------- C. os novos batem com os de sempre ---------- */
    titulo('C. Os relatórios novos saem das mesmas contas dos de sempre');
    const C = await page.evaluate(() => {
      const cfg = window.__rels['Relatórios do almoxarifado']; const r = (id) => cfg.rels.find((x) => x.id === id); const D = window.__D; const h = hoje();
      const s = (L, k) => Math.round(L.reduce((a, x) => a + (+x[k] || 0), 0) * 100) / 100;
      const U = (ini, fim, o) => ({ rapido: ini ? 'pers' : 'tudo', ini: ini || '', fim: fim || '', ...(o || {}) });
      const per = [['tudo', '', ''], ['este mês', D.m0, h], ['mês anterior', D.m1, addDias(addMeses(D.m1, 1), -1)]];
      const out = { cons: [], valor: {}, comp: {}, parados: {}, aj: {}, top: {} };
      per.forEach(([n, a, b]) => { const setor = s(r('setor').b(U(a, b)).rows, 'v'), cg = s(r('a08_catgrp').b(U(a, b)).rows, 'v'), tp = s(r('a08_top').b(U(a, b)).rows, 'v'), it = s(r('item').b(U(a, b)).rows, 'v');
        out.cons.push({ n, setor, cg, tp, it }); });
      const est = Math.round(DATA.almItens.filter((i) => i.ativo !== false).reduce((a, i) => a + ALMOX_V52.estI(i.id).valor, 0) * 100) / 100;
      out.valor = { a08: s(r('a08_valor').b(U()).rows, 'valor'), saldo: s(r('saldo').b(U()).rows, 'v'), grupo: s(r('grupo').b(U()).rows, 'v'), est, semValor: r('a08_valor').b(U()).rows.reduce((a, x) => a + x.semValor, 0) };
      const cp = r('a08_comp').b(U(D.m0, h)); const ant = ALM08_V263.periodoAnterior(D.m0, h); const ano = ALM08_V263.mesmoPeriodoAnoPassado(D.m0, h);
      const lin = (t) => cp.rows.find((x) => x.ind.startsWith(t));
      out.comp = { cols: cp.cols.map((c) => c.l), compras: [lin('Compras').a, lin('Compras').b, lin('Compras').c], consumo: [lin('Consumo').a, lin('Consumo').b, lin('Consumo').c],
        fornA: s(r('forn').b(U(D.m0, h)).rows, 'v'), fornB: s(r('forn').b(U(ant[0], ant[1])).rows, 'v'), fornC: s(r('forn').b(U(ano[0], ano[1])).rows, 'v'),
        setA: s(r('setor').b(U(D.m0, h)).rows, 'v'), setB: s(r('setor').b(U(ant[0], ant[1])).rows, 'v'), setC: s(r('setor').b(U(ano[0], ano[1])).rows, 'v'), ant, ano,
        epi: lin('EPIs').a, perdas: lin('Ferramentas').a, vb: lin('Compras').vb, cmE1: ALMOX_V52.estI('e1').cm, cmT1: ALMOX_V52.estI('t1').cm, semPer: r('a08_comp').b(U()).nota };
      const pr = r('a08_parados').b(U()); out.parados = { ids: pr.rows.map((x) => x.codigo), i7: pr.rows.find((x) => x.codigo === 'ESC-901'), i6: pr.rows.find((x) => x.codigo === 'PEC-903'), v6: ALMOX_V52.estI('i6').valor,
        total: s(pr.rows, 'v'), d365: r('a08_parados').b(U('', '', { a08dias: '365' })).rows.length, d30: r('a08_parados').b(U('', '', { a08dias: '30' })).rows.map((x) => x.codigo) };
      const aj = r('a08_ajper').b(U(D.m0, h)); out.aj = { rows: aj.rows.map((x) => [x.tipo, x.mot, x.n, x.ent, x.sai, x.sv]), cmI3: ALMOX_V52.estI('i3').cm, cmI1: ALMOX_V52.estI('i1').cm, cmI2: ALMOX_V52.estI('i2').cm, cmT1: ALMOX_V52.estI('t1').cm, /* 23/12/2026: a janela do passado é contada a partir de HOJE, como o saldo inicial de exemplo (hoje - 120 dias). Contada a partir do dia 1º do mês, o saldo inicial ficava de fora do dia 22 em diante e esta conferência falhava só no fim do mês. */ old: r('a08_ajper').b(U(addDias(h, -400), addDias(h, -100))).rows.map((x) => [x.tipo, x.mot, x.n, x.ent, x.sv]) };
      const tp = r('a08_top').b(U()); out.top = { nomes: tp.rows.map((x) => x.nome), pos: tp.rows.map((x) => x.pos), qTot: tp.cols.find((c) => c.k === 'q').semTotal, uni: (tp.extras || []).find((x) => x.titulo && /unidade/.test(x.titulo)) };
      return out;
    });
    ok(C.cons.every((x) => Math.abs(x.setor - x.cg) <= 0.02 && Math.abs(x.setor - x.tp) <= 0.02 && Math.abs(x.setor - x.it) <= 0.02), `consumo por categoria e grupo = produtos de maior consumo = Consumo por item = Consumo por setor (${C.cons.map((x) => x.n + ' ' + brl(x.setor)).join(' · ')})`);
    ok(C.valor.a08 === C.valor.saldo && C.valor.saldo === C.valor.est && Math.abs(C.valor.grupo - C.valor.est) <= 0.01, `valor do estoque por categoria = Posição do estoque = Estoque por grupo = soma de saldo × custo médio (${brl(C.valor.est)})`);
    ok(C.valor.semValor === 1, `"Com saldo e sem valor" conta o item sem preço (${C.valor.semValor})`);
    ok(C.comp.compras[0] === C.comp.fornA && C.comp.compras[1] === C.comp.fornB && C.comp.compras[2] === C.comp.fornC && C.comp.consumo[0] === C.comp.setA && C.comp.consumo[1] === C.comp.setB && C.comp.consumo[2] === C.comp.setC,
      `comparativo: compras e consumo de cada período = "Compras por fornecedor" e "Consumo por setor" daquele período (compras ${C.comp.compras.map(brl).join(' / ')}; consumo ${C.comp.consumo.map(brl).join(' / ')})`);
    const Dd = await page.evaluate(() => ({ ...window.__D, dia: hoje().slice(8, 10) }));
    ok(C.comp.ant[0] === Dd.m1 && (C.comp.ant[1].slice(8, 10) === Dd.dia || C.comp.ant[1] < Dd.m1.slice(0, 8) + Dd.dia) && C.comp.ano[0] === Dd.y1 && C.comp.ano[1].slice(5, 7) === Dd.m0.slice(5, 7),
      `período anterior = o mesmo pedaço do mês anterior (${C.comp.ant.join(' a ')}); ano passado = ${C.comp.ano.join(' a ')}`);
    ok(Math.abs(C.comp.epi - 2 * C.comp.cmE1) < 0.01 && Math.abs(C.comp.perdas - C.comp.cmT1) < 0.01 && /novo|▲|▼|igual|—/.test(C.comp.vb) && /Sem período escolhido/.test(C.comp.semPer), `comparativo: EPIs (${brl(C.comp.epi)}) e ferramenta perdida (${brl(C.comp.perdas)}) pelo custo médio; variação "${C.comp.vb}"; sem período compara este mês`);
    ok(C.parados.ids.includes('PEC-903') && C.parados.ids.includes('ESC-901') && !C.parados.ids.includes('PEC-901') && !C.parados.ids.includes('LIM-901') && C.parados.i6.v === C.parados.v6 && /nunca saiu/.test(C.parados.i6.ult) && C.parados.i6.dias >= 199 && C.parados.i6.dias <= 201,
      `parados (90 dias): a peça que nunca saiu desde a entrada há 200 dias (${C.parados.i6.dias} dias, ${brl(C.parados.i6.v)}) e o item sem preço; o que saiu este mês não`);
    ok(C.parados.i7 && C.parados.i7.obs === 'sem valor' && C.parados.i7.v === 0 && C.parados.total === C.parados.v6, `item sem preço parado aparece "sem valor" e fica fora do valor parado (total ${brl(C.parados.total)})`);
    ok(C.parados.d365 === 0 && C.parados.d30.includes('PEC-903') && C.parados.d30.includes('ESC-901'), `filtro de dias: 1 ano ou mais = nenhum; 30 dias ou mais = ${C.parados.d30.length} item(ns)`);
    const ajL = (tp) => C.aj.rows.find((x) => x[0] === tp);
    ok(ajL('Saída por ajuste') && Math.abs(ajL('Saída por ajuste')[4] - C.aj.cmI3) < 0.01 && ajL('Entrada sem compra') && ajL('Entrada sem compra')[3] === 8 && ajL('Acerto de contagem (sobrou)') && Math.abs(ajL('Acerto de contagem (sobrou)')[3] - 3 * C.aj.cmI1) < 0.01 && ajL('Acerto de contagem (faltou)') && Math.abs(ajL('Acerto de contagem (faltou)')[4] - C.aj.cmI2) < 0.01 && ajL('Ferramenta perdida') && ajL('Ferramenta perdida')[1] === 'Caiu no forno',
      `ajustes, acertos e perdas deste mês: ${C.aj.rows.map((x) => x[0] + ' ' + brl(x[3] || x[4])).join(' · ')}`);
    ok(C.aj.old.length === 1 && C.aj.old[0][0] === 'Entrada sem compra' && C.aj.old[0][4] === 1 && C.aj.old[0][3] === 0, 'saldo inicial sem preço: entra como "linha sem valor", com R$ 0 (nada inventado)');
    ok(C.top.nomes.length >= 4 && C.top.pos[0] === 1 && C.top.qTot === 1 && C.top.uni && C.top.uni.rows.length >= 3 && new Set(C.top.uni.rows.map((x) => x.u)).size >= 3, `maiores consumos: ranking com posição; quantidade fora do total; quadro "maior quantidade em cada unidade" separa ${new Set(C.top.uni.rows.map((x) => x.u)).size} unidades`);

    /* ---------- D. filtros pela tela ---------- */
    titulo('D. Filtros de período, categoria, grupo e setor (pela tela)');
    await page.evaluate(() => { URAL.rapido = 'tudo'; URAL.ini = ''; URAL.fim = ''; });
    await abrirRel(page, 'item'); t = await telaRel(page);
    const nItem = t.linhas;
    await page.selectOption('.alm08-filtros select[data-a08f="a08cat"]', 'Peças e manutenção'); await page.waitForTimeout(500);
    t = await telaRel(page);
    const itemCat = await page.evaluate(() => [...document.querySelectorAll('.relgrid tbody tr td[data-l="Categoria"]')].map((x) => x.textContent));
    ok(t.linhas >= 1 && t.linhas < nItem && itemCat.every((x) => x === 'Peças e manutenção'), `Consumo por item, categoria "Peças e manutenção": ${t.linhas} de ${nItem} linha(s), todas da categoria`);
    const somaVis = await page.evaluate(() => Math.round([...document.querySelectorAll('.relgrid tbody tr')].reduce((a, tr) => a + (+((tr.querySelector('td[data-l="Valor (custo médio)"]') || {}).textContent || '0').replace(/[^\d,-]/g, '').replace(',', '.')), 0) * 100) / 100);
    ok(t.foot && num(t.foot[t.ths.indexOf('Valor (custo médio)')]) === somaVis && t.foot[t.ths.indexOf('Quantidade')] === '', `o total refeito pelo que ficou (${brl(somaVis)}) e a quantidade sem total (unidades diferentes)`);
    await page.selectOption('.alm08-filtros select[data-a08f="a08grp"]', 'gB'); await page.waitForTimeout(500);
    t = await telaRel(page);
    ok(t.linhas === 1 && /Óleo Exemplo/.test(t.texto), 'grupo "Lubrificantes Exemplo": só o óleo');
    await page.click('.alm08-filtros [data-a08limpar]'); await page.waitForTimeout(500);
    t = await telaRel(page); ok(t.linhas === nItem, '"Limpar filtros" volta tudo');
    await abrirRel(page, 'a08_top');
    await page.selectOption('.alm08-filtros select[data-a08f="a08set"]', 'Cozinha'); await page.waitForTimeout(500);
    t = await telaRel(page);
    ok(t.linhas === 1 && /Arroz Exemplo/.test(t.texto), 'Produtos de maior consumo, setor "Cozinha": só o arroz');
    await page.evaluate(() => { URAL.a08set = ''; renderTela(); }); await page.waitForTimeout(400);
    /* período pelos seletores de sempre */
    await page.selectOption('.relgrid select[data-r="rapido"]', 'mesant'); await page.waitForTimeout(500);
    t = await telaRel(page); const totMesAnt = t.foot ? num(t.foot[t.ths.indexOf('Consumo (custo médio)')]) : null;
    const espMesAnt = await page.evaluate(() => { const r = window.__rels['Relatórios do almoxarifado'].rels.find((x) => x.id === 'setor'); const R = r.b({ ...URAL }); return Math.round(R.rows.reduce((a, x) => a + x.v, 0) * 100) / 100; });
    ok(t.linhas >= 1 && totMesAnt === espMesAnt && !/Arroz Exemplo/.test(t.texto), `"Mês anterior": ${t.linhas} produto(s), total ${brl(totMesAnt || 0)} = Consumo por setor do mês anterior`);
    await page.selectOption('.relgrid select[data-r="rapido"]', 'tudo'); await page.waitForTimeout(400);
    /* filtro na Posição do estoque e no Consumo por setor */
    await abrirRel(page, 'saldo'); await page.selectOption('.alm08-filtros select[data-a08f="a08cat"]', 'Escritório'); await page.waitForTimeout(500);
    t = await telaRel(page); ok(t.linhas === 1 && /Item Sem Preço Exemplo/.test(t.texto), 'Posição do estoque, categoria "Escritório": só o item dessa categoria');
    await page.click('.alm08-filtros [data-a08limpar]'); await page.waitForTimeout(400);
    await abrirRel(page, 'setor'); await page.selectOption('.alm08-filtros select[data-a08f="a08cat"]', 'Cozinha'); await page.waitForTimeout(500);
    t = await telaRel(page); ok(t.linhas === 1 && /Cozinha/.test(t.texto) && !/Manutenção/.test(t.texto.replace(/Peças e manutenção/g, '')), 'Consumo por setor, categoria "Cozinha": só o setor que levou produto da cozinha');
    await page.click('.alm08-filtros [data-a08limpar]'); await page.waitForTimeout(400);
    const semFiltroForn = await page.evaluate(() => { URAL.id = 'forn'; renderTela(); return !!document.querySelector('.alm08-filtros select'); });
    await page.waitForTimeout(300);
    ok(!semFiltroForn, 'Compras por fornecedor não ganha filtro de categoria (a compra é da nota inteira): sai como sempre');

    /* ---------- E. exportações com o mesmo total da tela ---------- */
    titulo('E. Exportar (CSV, Excel, PDF, imprimir, visualizar): as mesmas linhas e o mesmo total da tela');
    const exps = [];
    for (const [id, col, filtro] of [['saldo', 'Valor', null], ['a08_top', 'Consumo (custo médio)', ['a08cat', 'Peças e manutenção']], ['a08_valor', 'Valor em estoque', null], ['forn', 'Total comprado', null], ['a08_parados', 'Valor parado', null]]) {
      await abrirRel(page, id);
      if (filtro) { await page.selectOption(`.alm08-filtros select[data-a08f="${filtro[0]}"]`, filtro[1]); await page.waitForTimeout(500); }
      const tl = await telaRel(page); const ci = tl.ths.indexOf(col); const totTela = tl.foot ? tl.foot[ci] : null;
      const csv = await exportarPelaTela(page, 'csv'); const ult = csv.arq ? ultimaLinhaCsv(csv.arq.tx) : [];
      const xlsx = await exportarPelaTela(page, 'xlsx'); const ultX = xlsx.arq ? ultimaLinhaCsv(xlsx.arq.tx) : [];
      const pdf = await exportarPelaTela(page, 'pdf'); const ver = await exportarPelaTela(page, 'ver'); const imp = await exportarPelaTela(page, 'imprimir');
      const linhasCsv = csv.arq ? csv.arq.tx.replace(/^﻿/, '').trim().split(/\r?\n/).length - 2 : -1;
      const okCsv = ult[0] === 'Total' && Math.abs(+String(ult[ci]).replace(',', '.') - num(totTela)) < 0.005 && linhasCsv === tl.linhas;
      const okX = xlsx.arq ? (/\.xlsx$/.test(xlsx.arq.nome) || (ultX[0] === 'Total' && Math.abs(+String(ultX[ci]).replace(',', '.') - num(totTela)) < 0.005)) : false;
      const esp = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
      const okPdf = [pdf, ver].every((x) => x.doc && x.doc.foot && esp(x.doc.foot[ci]) === esp(totTela) && x.doc.n === tl.linhas)
        /* imprimir usa o exportador comum a todos os setores, que não foi mexido: o número pode sair sem formato (ex.: 1830.72), mas tem de ser o MESMO valor da tela */
        && imp.doc && imp.doc.foot && imp.doc.n === tl.linhas && Math.abs((/^-?\d+(\.\d+)?$/.test(String(imp.doc.foot[ci]).trim()) ? +imp.doc.foot[ci] : num(imp.doc.foot[ci])) - num(totTela)) < 0.005;
      const okFiltro = !filtro || [pdf].every((x) => /Categoria: Peças e manutenção/.test(x.doc.filtros));
      exps.push(`${id}: tela ${totTela}`);
      ok(okCsv && okX && okPdf && okFiltro, `${tl.aberto}: tela ${totTela} = CSV ${ult[ci] || '?'} = ${xlsx.arq && /\.xlsx$/.test(xlsx.arq.nome) ? 'Excel' : 'Excel (sem a biblioteca, saiu em CSV) ' + (ultX[ci] || '?')} = PDF/visualizar/imprimir ${pdf.doc && pdf.doc.foot ? pdf.doc.foot[ci] : '?'} · ${tl.linhas} linha(s)${filtro ? ' · filtro escrito no PDF' : ''}`);
      if (filtro) { await page.click('.alm08-filtros [data-a08limpar]'); await page.waitForTimeout(400); }
    }
    await abrirRel(page, 'saldo'); const csvSaldo = await exportarPelaTela(page, 'csv');
    ok(csvSaldo.arq && /Item Sem Preço Exemplo[^\n]*sem valor/.test(csvSaldo.arq.tx), 'o arquivo da Posição do estoque escreve "sem valor" na linha do item sem preço');

    /* ---------- F. unidades e "sem valor" ---------- */
    titulo('F. Unidades diferentes nunca se somam; "sem valor" à vista');
    const F = {};
    for (const [id, col] of [['item', 'Quantidade'], ['epi', 'Quantidade'], ['saldo', 'Saldo'], ['repor', 'Comprar'], ['abc', 'Consumo em 12 meses'], ['a08_top', 'Quantidade'], ['a08_parados', 'Saldo']]) {
      await abrirRel(page, id); const tl = await telaRel(page); F[id] = tl.foot ? tl.foot[tl.ths.indexOf(col)] : '(sem total)';
    }
    ok(Object.values(F).every((v) => v === '' || v === '(sem total)'), `nenhuma linha de Total soma quantidade de unidades diferentes (${Object.entries(F).map(([k, v]) => k + ': "' + v + '"').join(', ')})`);
    await abrirRel(page, 'saldo'); t = await telaRel(page);
    const svSaldo = await page.evaluate(() => { const tr = [...document.querySelectorAll('.relgrid tbody tr')].find((x) => /Item Sem Preço Exemplo/.test(x.textContent)); return tr ? { cm: tr.querySelector('td[data-l="Custo médio"]').textContent, obs: tr.querySelector('td[data-l="Observação"]').textContent, tag: !!tr.querySelector('td[data-l="Custo médio"] .tag') } : null; });
    ok(svSaldo && svSaldo.cm === 'sem valor' && svSaldo.tag && svSaldo.obs === 'sem valor' && /Com saldo e sem valor \(fora do total\)\s*1/.test(t.texto), 'Posição do estoque: o item sem preço mostra "sem valor" no custo médio e na observação, e o quadro conta 1 fora do total');
    const svVal = await page.evaluate(() => { const r = window.__rels['Relatórios do almoxarifado'].rels.find((x) => x.id === 'saldo').b({ ...URAL }); const x = r.rows.find((y) => y.codigo === 'ESC-901'); return { v: x.v, cm: x.cm }; });
    ok(svVal.v === 0 && svVal.cm === 0, 'o número por trás continua o de sempre (custo 0, valor 0): só a leitura mudou, o total não');

    /* ---------- G. vazio e nada gravado ---------- */
    titulo('G. Relatório vazio não quebra; nada é gravado');
    await page.evaluate(() => { URAL.rapido = 'pers'; URAL.ini = '2020-01-01'; URAL.fim = '2020-12-31'; renderTela(); }); await page.waitForTimeout(400);
    const vazios = [];
    for (const id of ['setor', 'item', 'forn', 'a08_comp', 'a08_catgrp', 'a08_top', 'a08_ajper', 'mes', 'lanc']) { await abrirRel(page, id); const tl = await telaRel(page); if (!(tl.vazio || tl.linhas >= 0)) vazios.push(id); if (id === 'a08_top') { const c = await exportarPelaTela(page, 'csv'); vazios.push(c.arq ? '' : 'sem csv no vazio'); } }
    ok(!vazios.filter(Boolean).length, 'período sem lançamentos (2020): todos abrem com "Sem dados" ou zerados, e exportar não quebra');
    await page.evaluate(() => { URAL.rapido = 'tudo'; URAL.ini = ''; URAL.fim = ''; renderTela(); }); await page.waitForTimeout(400);
    await page.evaluate(() => window.__restaurar());
    ok(bd0 === await P.banco(), 'abrir os relatórios, filtrar e exportar não gravou nada no banco');

    /* ---------- H. indicadores e funções ---------- */
    titulo('H. Indicadores no alto, funções para o painel');
    await ir('#/almRel', '.alm08-ind');
    const ind = await page.evaluate(() => ({ n: document.querySelectorAll('.alm08-ind .alm08-clic').length, tx: document.querySelector('.alm08-ind').innerText.replace(/\s+/g, ' '), I: ALM08_V263.indicadores() }));
    ok(ind.n === 6 && ind.tx.includes(brl(C.valor.est)) && /Com saldo e sem valor/i.test(ind.tx) && /Parados há 90 dias/i.test(ind.tx) && /Consumo deste mês/i.test(ind.tx) && ind.I.valor === C.valor.est && ind.I.semValor === 1 && ind.I.consumoMes === C.comp.setA && ind.I.comprasMes === C.comp.fornA,
      `6 indicadores no alto: valor ${brl(ind.I.valor)}, sem valor ${ind.I.semValor}, parados ${ind.I.parados.n}, consumo do mês ${brl(ind.I.consumoMes)} (${ind.I.variacao}), compras ${brl(ind.I.comprasMes)}, abaixo do mínimo ${ind.I.abaixoMin}`);
    await page.click('.alm08-ind [data-a08ir="a08_parados"]'); await page.waitForTimeout(600);
    t = await telaRel(page); ok(/Materiais parados/.test(t.aberto) && t.linhas === C.parados.ids.length, 'tocar no indicador "Parados" abre o relatório dos materiais parados');
    await page.click('.alm08-ind [data-a08ir="a08_comp"]'); await page.waitForTimeout(600);
    t = await telaRel(page); const perComp = await page.evaluate(() => URAL.rapido);
    ok(/Comparativo/.test(t.aberto) && perComp === 'mes' && t.linhas === 8, 'tocar em "Consumo deste mês" abre o comparativo já em "Este mês"');
    const api = await page.evaluate(() => { const A = window.ALM08_V263; return { fns: ['abrir', 'indicadores', 'valorEstoque', 'parados', 'maioresConsumos', 'consumoPorItem', 'ajustes', 'comparativo', 'periodoAnterior', 'mesmoPeriodoAnoPassado', 'relatorios'].every((k) => typeof A[k] === 'function'), rota: A.rota, n: A.relatorios().length, top: A.maioresConsumos('', '', 3).itens.map((x) => x.nome) }; });
    ok(api.fns && api.rota === '#/almRel' && api.n === 19 && api.top.length === 3, `ALM08_V263 entrega as funções e a lista dos 19 relatórios (maiores consumos: ${api.top.join(', ')})`);
    const nav = await page.evaluate(() => { const v = []; const o = JBNAV.ir; JBNAV.ir = (h) => { v.push(h); }; try { const tr = document.querySelector('.relgrid tr[data-ri]'); URAL.id = 'saldo'; renderTela(); const t2 = document.querySelector('.relgrid tr[data-ri]'); if (t2) t2.click(); } finally { JBNAV.ir = o; } return v; });
    ok(nav.length === 1 && /^#\/almItens\//.test(nav[0]), `na Posição do estoque, tocar na linha abre o produto pelo JBNAV (${nav[0] || 'nada'})`);
    await P.foto('01-computador');
  } catch (e) { ok(false, 'erro no roteiro (B a H): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('G2. Banco vazio: a tela e todos os relatórios abrem sem quebrar');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    const bd0 = await P.banco();
    await ir('#/almRel', '.relgrid');
    const ids = await page.evaluate(() => [...document.querySelectorAll('.rel-itens a[data-rel]')].map((a) => a.dataset.rel));
    const quebrou = [];
    for (const id of ids) { await abrirRel(page, id); const tl = await telaRel(page); if (!tl.aberto) quebrou.push(id); }
    const ind = await page.evaluate(() => document.querySelector('.alm08-ind') ? document.querySelector('.alm08-ind').innerText.replace(/\s+/g, ' ') : '');
    ok(!quebrou.length && ids.length >= 22 && /R\$\s*0,00/.test(ind), `sem nenhum lançamento: ${ids.length} relatórios abrem e os indicadores mostram zero${quebrou.length ? ' · quebrou: ' + quebrou.join(', ') : ''}`);
    ok(bd0 === await P.banco(), 'com o banco vazio, abrir os relatórios não gravou nada');
  } catch (e) { ok(false, 'erro no roteiro (G2): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('H2. Celular (390 px): sem rolagem para o lado');
{
  const P = await abrir({ largura: 390 }); const { page, ir } = P;
  try {
    await semear(page);
    const bd0 = await P.banco();
    await ir('#/almRel', '.relgrid'); await page.waitForTimeout(400);
    const larg = [];
    for (const id of ['a08_comp', 'a08_valor', 'a08_top', 'a08_parados', 'a08_ajper', 'a08_catgrp', 'saldo', 'item', 'mes']) {
      await page.evaluate((id) => { URAL.id = id; renderTela(); }, id); await page.waitForTimeout(450);
      larg.push([id, await P.larg()]);
    }
    await page.evaluate(() => { URAL.id = 'a08_top'; renderTela(); }); await page.waitForTimeout(400); await P.foto('02-celular');
    ok(larg.every(([, w]) => w <= 391), `todos cabem na largura do celular (${larg.map(([i, w]) => i + ' ' + w).join(', ')})`);
    const indCel = await page.evaluate(() => { const e = document.querySelector('.alm08-ind'); return e ? getComputedStyle(e).display : 'nenhum'; });
    ok(indCel === 'grid', 'os indicadores aparecem no celular (em grade de duas colunas)');
    ok(bd0 === await P.banco(), 'nada foi gravado no celular');
  } catch (e) { ok(false, 'erro no roteiro (H2): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
