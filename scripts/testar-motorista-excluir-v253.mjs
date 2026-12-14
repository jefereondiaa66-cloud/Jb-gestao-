#!/usr/bin/env node
// Teste de ponta a ponta da V253 (editar e EXCLUIR motorista e caçamba do cadastro do barro), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado. Dados só de teste, em memória.
// Pedido do Jeferson (14/12/2026): poder alterar e excluir os motoristas (e caçambas) que já estão cadastrados.
//  · o cadastro existente abre para alterar e salva a mudança;
//  · aparece o botão Excluir; exclui quando nada depende do registro;
//  · motorista com carrada, ou que é o padrão de uma caçamba, NÃO é excluído (o aviso manda deixar Inativo);
//  · caçamba com carrada ou abastecimento NÃO é excluída; sem nada ligado, sai junto com o veículo que o sistema criou para ela.
// Uso: node scripts/construir.mjs && node scripts/testar-motorista-excluir-v253.mjs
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

  console.log('Editar e excluir motorista e caçamba do barro');
  /* cadastros de teste: M1 livre · M2 com carrada · M3 padrão da caçamba C2 · C1 livre · C2 com motorista M3 · C3 com abastecimento */
  const a = await page.evaluate(async () => {
    SV = 'barro';
    const mk = async (nome) => gravarRegistro('barroMot', { ...MODS.barroMot.padrao(), id: novoId(), nome, tipo: 'Terceirizado', formaPag: 'Por carrada' }, null, true);
    const m1 = await mk('Motorista Livre'), m2 = await mk('Motorista Com Carrada'), m3 = await mk('Motorista Padrao');
    const ck = async (placa, motoristaId) => gravarRegistro('barroCac', { ...MODS.barroCac.padrao(), id: novoId(), placa, marca: 'VW', modelo: '24.250', propriedade: 'De terceiro', proprietario: 'Dono', motoristaId: motoristaId || '' }, null, true);
    const c1 = await ck('LIV 0001'), c2 = await ck('PAD 0002', m3.id), c3 = await ck('ABA 0003');
    await T.esperar(() => [c1, c2, c3].every((c) => DATA.locais.some((l) => l.id === c.id)), 15000);
    /* uma carrada do M2 e um abastecimento ligado ao veículo da C3 */
    await gravar('barroExt', { id: 'ext_t1', data: '2026-12-10', criadoEm: new Date().toISOString(), carradas: [{ lid: 'l1', motoristaId: m2.id, cacambaId: c1.id, qtd: 3, valor: 10, ton: 12 }] }, null);
    await gravar('consumos', { id: 'cons_t1', setor: 'combustivel', abastecidoEm: window.VEIC_BARRO, localId: c3.id, produtoId: 'p_s500', quantidade: 10, data: '2026-12-10', hora: '08:00', criadoEm: new Date().toISOString() }, null);
    await T.dorme(400);
    return { m1: m1.id, m2: m2.id, m3: m3.id, c1: c1.id, c2: c2.id, c3: c3.id };
  });
  ok(Object.values(a).every(Boolean), 'cadastros de teste criados (3 motoristas e 3 caçambas, cada caçamba já virou veículo do combustível)');
  /* o C1 também tem carrada acima (do M2): para testar a exclusão livre, usa outra caçamba sem nada */
  const c4 = await page.evaluate(async () => { const c = await gravarRegistro('barroCac', { ...MODS.barroCac.padrao(), id: novoId(), placa: 'FRE 0004', propriedade: 'De terceiro', proprietario: 'Dono' }, null, true); await T.esperar(() => DATA.locais.some((l) => l.id === c.id), 15000); return c.id; });

  const abre = (mod, id) => page.evaluate(async ([mod, id]) => {
    if (GAV) { fecharGaveta(); await T.dorme(250); }
    SV = 'barro'; location.hash = '#/' + mod; await T.dorme(500);
    abrirRegistro(mod, id);
    await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]'), 8000); await T.dorme(250);
    const ex = document.querySelector('#camada [data-acao="excluir"]');
    return { excluir: !!ex, readonly: !!document.querySelector('#camada [data-k="nome"][readonly], #camada [data-k="placa"][readonly]') };
  }, [mod, id]);

  /* 1. editar o motorista que já existe */
  const b = await abre('barroMot', a.m1);
  ok(!b.readonly, 'o cadastro do motorista abre para alterar (campos liberados e botão Salvar)');
  const b2 = await page.evaluate(async (id) => {
    const set = (k, v) => { const el = document.querySelector('#camada [data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('nome', 'Motorista Livre Alterado'); set('tel', '(99) 98888-7777');
    await T.salvarGaveta(); await T.dorme(600);
    const r = DATA.barroMot.find((x) => x.id === id);
    return { nome: r && r.nome, tel: r && r.tel };
  }, a.m1);
  ok(b2.nome === 'Motorista Livre Alterado' && /98888/.test(b2.tel), `a alteração do motorista foi salva (${b2.nome} · ${b2.tel})`);
  const bancoM = await page.evaluate(async (id) => { await T.dorme(1500); return (T.banco('barro').find((x) => x.id === id) || {}).nome; }, a.m1);
  ok(bancoM === 'Motorista Livre Alterado', 'e chegou ao banco central');

  /* 2. editar a caçamba que já existe */
  const c = await abre('barroCac', a.c1);
  ok(!c.readonly, 'o cadastro da caçamba também abre para alterar');
  const c2 = await page.evaluate(async (id) => {
    const el = document.querySelector('#camada [data-k="ano"]'); el.value = '2019'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    await T.salvarGaveta(); await T.dorme(600);
    return (DATA.barroCac.find((x) => x.id === id) || {}).ano;
  }, a.c1);
  ok(+c2 === 2019, `a alteração da caçamba foi salva (ano ${c2})`);

  /* 3. o botão Excluir existe nos dois */
  const d1 = await abre('barroMot', a.m1), d2 = await abre('barroCac', c4);
  ok(d1.excluir && d2.excluir, 'o botão Excluir aparece no cadastro do motorista e no da caçamba');

  /* 4. excluir pelo botão, com a pergunta de confirmação */
  const exclui = (mod, id) => page.evaluate(async ([mod, id]) => {
    if (GAV) { fecharGaveta(); await T.dorme(250); }
    SV = 'barro'; location.hash = '#/' + mod; await T.dorme(500);
    abrirRegistro(mod, id);
    await T.esperar(() => document.querySelector('#camada [data-acao="excluir"]'), 8000); await T.dorme(200);
    document.querySelector('#camada [data-acao="excluir"]').click(); await T.dorme(500);
    const pergunta = (document.querySelector('.veu .modal') || {}).textContent || '';
    if (pergunta) { const b = document.querySelector('.veu .modal [data-ok]') || document.querySelector('.veu .modal [data-r="1"]'); if (b) b.click(); }
    await T.dorme(1200);
    const toasts = [...document.querySelectorAll('.toast, #toasts *, [role="status"], [role="alert"]')].map((x) => x.textContent).join(' | ');
    return { pergunta: pergunta.slice(0, 200), toasts: toasts.slice(0, 300), mot: DATA.barroMot.some((x) => x.id === id), cac: DATA.barroCac.some((x) => x.id === id), loc: DATA.locais.some((x) => x.id === id) };
  }, [mod, id]);

  const e1 = await exclui('barroMot', a.m1);
  ok(/será excluído do cadastro/.test(e1.pergunta) && !e1.mot, `motorista sem nada ligado: pergunta, confirma e é excluído (${e1.pergunta.slice(0, 50)}…)`);
  const e2 = await exclui('barroMot', a.m2);
  ok(e2.mot && /carrada/.test(e2.toasts + e2.pergunta), `motorista com carrada NÃO é excluído e o aviso fala da carrada (${(e2.toasts || e2.pergunta).slice(0, 70)})`);
  const e3 = await exclui('barroMot', a.m3);
  ok(e3.mot && /motorista padrão da caçamba PAD 0002/.test(e3.toasts + e3.pergunta), `motorista que é o padrão de uma caçamba NÃO é excluído (${(e3.toasts || e3.pergunta).slice(0, 70)})`);
  const e4 = await exclui('barroCac', c4);
  ok(/será excluída do cadastro/.test(e4.pergunta) && !e4.cac, 'caçamba sem nada ligado é excluída');
  ok(!e4.loc, 'o veículo que o sistema criou sozinho para ela também saiu do Combustível');
  const e5 = await exclui('barroCac', a.c1);
  ok(e5.cac && /carrada/.test(e5.toasts + e5.pergunta) && e5.loc, 'caçamba com carrada NÃO é excluída (e o veículo dela continua)');
  const e6 = await exclui('barroCac', a.c3);
  ok(e6.cac && /abastecimento/.test(e6.toasts + e6.pergunta) && e6.loc, 'caçamba com abastecimento NÃO é excluída (e o veículo dela continua)');

  /* 5. o que foi excluído sumiu também do banco central e do abastecimento */
  const f = await page.evaluate(async ([m1, c4]) => {
    await T.dorme(1800);
    const bm = T.banco('barro').some((x) => x.id === m1), bc = T.banco('barro').some((x) => x.id === c4), bl = T.banco('locais').some((x) => x.id === c4);
    if (GAV) { fecharGaveta(); await T.dorme(250); }
    SV = 'combustivel'; location.hash = '#/consumos'; await T.dorme(500);
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 5 });
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(300);
    const ops = [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value);
    return { bm, bc, bl, ops };
  }, [a.m1, c4]);
  ok(!f.bm && !f.bc && !f.bl, 'no banco central o motorista, a caçamba e o veículo excluídos não existem mais');
  ok(!f.ops.includes(c4) && f.ops.includes(a.c3), 'no abastecimento a caçamba excluída não aparece mais e as outras continuam');

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nEditar e excluir motorista e caçamba (V253): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
