#!/usr/bin/env node
// Teste de ponta a ponta da V251 (caçamba e motorista do Barro aparecem sozinhos no combustível), no navegador, com o
// programa REAL (saida/claude.html) e o banco central simulado. Dados só de teste, em memória.
// Pedido do Jeferson (14/12/2026): um funcionário cadastrou uma caçamba no Barro e ela não aparecia no abastecimento (S500 e S10).
//  · toda caçamba cadastrada no Barro ganha sozinha o veículo no combustível, com o motorista como responsável;
//  · o veículo que já existia com o mesmo código (cadastrado à mão) não é trocado;
//  · o cadastro rápido grava motorista e caçamba de uma vez (e reaproveita motorista que já existe);
//  · dentro do abastecimento, "Veículo da extração do barro" tem "+ nova caçamba com motorista…";
//  · caçamba inativa sai da lista do abastecimento.
// Uso: node scripts/construir.mjs && node scripts/testar-caca-combustivel-v251.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const docs = [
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

  console.log('Caçamba e motorista do Barro no combustível');
  const ids = () => page.evaluate(() => [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value).filter(Boolean));

  /* 1. cadastro pelo formulário completo (pelas telas de Motoristas e Caçambas): motorista e depois caçamba */
  const a = await page.evaluate(async () => {
    SV = 'combustivel';
    const mot = await gravarRegistro('barroMot', { ...MODS.barroMot.padrao(), id: novoId(), nome: 'Motorista Teste', tipo: 'Próprio', formaPag: 'Salário fixo' }, null, true);
    const cac = await gravarRegistro('barroCac', { ...MODS.barroCac.padrao(), id: novoId(), placa: 'VW 24.260', marca: 'VW', modelo: '24.260', propriedade: 'Própria', motoristaId: mot.id, ano: 2022 }, null, true);
    await T.esperar(() => DATA.locais.some((l) => l.id === cac.id), 12000);
    const l = DATA.locais.find((x) => x.id === cac.id);
    return { id: cac.id, motId: mot.id, l };
  });
  ok(!!a.l && a.l.setor === 'combustivel' && a.l.setorTrabalho === 'Barro', 'a caçamba cadastrada no Barro virou sozinha um veículo do combustível (setor Barro)');
  ok(a.l && a.l.responsavel === 'Motorista Teste' && /VW 24\.260/.test(a.l.nome), `o motorista é o responsável do veículo (${a.l && a.l.nome})`);
  ok(a.l && a.l.propriedade === 'Própria' && a.l.situacao === 'Ativo' && a.l.espelhoBarro === true, 'situação ativa, propriedade acompanha e fica marcado como criado pelo cadastro do Barro');

  /* 2. aparece no abastecimento (S500 e S10) em "Veículo da extração do barro" e já preenche o operador */
  const b = await page.evaluate(async (cacId) => {
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 100 });
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(250);
    const barro = [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value).filter(Boolean);
    T.escolher('abastecidoEm', 'Veículo da empresa (entrega e administrativo)'); await T.dorme(250);
    const emp = [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value).filter(Boolean);
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(250);
    T.escolher('localId', cacId); await T.dorme(250);
    const op = document.querySelector('#camada [data-k="operador"]');
    return { barro, emp, operador: op ? op.value : null };
  }, a.id);
  ok(b.barro.includes(a.id) && b.barro.includes('l_pa') && !b.barro.includes('l_cam'), `a caçamba aparece em “Veículo da extração do barro” junto com a pá, sem o caminhão de entrega (${b.barro.length} opções)`);
  ok(b.barro.includes('__novoCac'), 'a lista do Barro tem a opção “+ nova caçamba com motorista…”');
  ok(!b.emp.includes(a.id) && !b.emp.includes('__novoCac') && b.emp.includes('l_cam'), 'a caçamba e a opção nova não vazam para “Veículo da empresa”');
  ok(b.operador === 'Motorista Teste', `escolhida a caçamba, o operador já vem preenchido com o motorista (${b.operador})`);

  /* 3. cadastro rápido DENTRO do abastecimento: motorista novo + caçamba de uma vez, e a caçamba já fica escolhida */
  const c = await page.evaluate(async () => {
    const nMot = DATA.barroMot.length, nCac = DATA.barroCac.length;
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(200);
    const op0 = document.querySelector('#camada [data-k="operador"]'); op0.value = ''; op0.dispatchEvent(new Event('input', { bubbles: true }));
    T.escolher('localId', '__novoCac');
    await T.esperar(() => document.querySelector('.veu .modal #crP'));
    const set = (id, v) => { const el = document.querySelector('.veu .modal #' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('crP', 'Volvo VM 270'); set('crMa', 'Volvo'); set('crMo', 'VM 270'); set('crD', 'De terceiro'); set('crM', 'Motorista Novo Teste');
    document.querySelector('.veu .modal [data-ok]').click();
    await T.esperar(() => DATA.barroCac.length === nCac + 1 && DATA.barroMot.length === nMot + 1, 12000);
    await T.esperar(() => DATA.locais.some((l) => /Volvo VM 270/.test(l.nome)), 12000);
    await T.dorme(400);
    const cac = DATA.barroCac.find((x) => x.placa === 'VOLVO VM 270');
    const mot = DATA.barroMot.find((x) => x.nome === 'Motorista Novo Teste');
    const loc = DATA.locais.find((l) => l.id === (cac && cac.id));
    const sel = document.querySelector('#camada [data-k="localId"]');
    const op = document.querySelector('#camada [data-k="operador"]');
    return { cac, mot, loc, escolhido: sel && sel.value, operador: op && op.value, modalAberto: !!document.querySelector('.veu .modal #crP') };
  });
  ok(c.cac && c.mot && c.cac.motoristaId === c.mot.id, 'o cadastro rápido gravou o motorista novo e a caçamba já ligada a ele');
  ok(c.mot && c.mot.tipo === 'Terceirizado' && c.mot.formaPag === 'Por carrada' && c.cac.propriedade === 'De terceiro' && c.cac.proprietario === 'Motorista Novo Teste', 'motorista de terceiro fica “Terceirizado, por carrada” e o dono da caçamba é ele');
  ok(c.loc && c.loc.setorTrabalho === 'Barro' && c.loc.responsavel === 'Motorista Novo Teste', 'a caçamba nova já é veículo do combustível, sem esperar nada');
  ok(c.escolhido === (c.cac && c.cac.id) && c.operador === 'Motorista Novo Teste' && !c.modalAberto, 'no abastecimento a caçamba nova já fica escolhida e o operador preenchido');

  /* 4. motorista que já existe é reaproveitado (não duplica) */
  const d = await page.evaluate(async () => {
    const nMot = DATA.barroMot.length, nCac = DATA.barroCac.length;
    cadastroRapidoCacV(() => {});
    await T.esperar(() => document.querySelector('.veu .modal #crP'));
    const set = (id, v) => { const el = document.querySelector('.veu .modal #' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('crP', 'Scania G 360'); set('crD', 'De terceiro'); set('crM', 'motorista teste');
    const aviso = document.querySelector('.veu .modal #crAv').textContent, travado = document.querySelector('.veu .modal #crT').disabled;
    document.querySelector('.veu .modal [data-ok]').click();
    await T.esperar(() => DATA.barroCac.length === nCac + 1, 12000); await T.dorme(500);
    const cac = DATA.barroCac.find((x) => /SCANIA G 360/.test(x.placa));
    return { mots: DATA.barroMot.length - nMot, aviso, travado, motId: cac && cac.motoristaId };
  });
  ok(d.mots === 0 && d.travado && /já cadastrado/.test(d.aviso), `motorista com o mesmo nome (mesmo sem maiúscula) é reaproveitado, não duplica (${d.aviso.slice(0, 60)})`);
  ok(d.motId === a.motId, 'a nova caçamba fica ligada ao motorista que já existia');

  /* 5. placa repetida continua barrada */
  const e = await page.evaluate(async () => {
    const nCac = DATA.barroCac.length;
    cadastroRapidoCacV(() => {});
    await T.esperar(() => document.querySelector('.veu .modal #crP'));
    const set = (id, v) => { const el = document.querySelector('.veu .modal #' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('crP', 'vw 24.260'); set('crM', 'Qualquer');
    document.querySelector('.veu .modal [data-ok]').click(); await T.dorme(600);
    const aberto = !!document.querySelector('.veu .modal #crP'); document.querySelector('.veu .modal [data-r="0"]').click();
    return { aberto, mesma: DATA.barroCac.length === nCac };
  });
  ok(e.aberto && e.mesma, 'placa que já existe não é cadastrada de novo (a janela fica aberta com o aviso)');

  /* 6. veículo cadastrado à mão com o mesmo código não é trocado; só acompanha situação e motorista */
  const f = await page.evaluate(async () => {
    await gravarRegistro('barroCac', { ...MODS.barroCac.padrao(), id: 'cac_manual', placa: 'FORD CARGO 2324', marca: 'Ford', modelo: 'Cargo 2324', propriedade: 'De terceiro', proprietario: 'Dono Teste' }, null, true);
    await T.dorme(4500); await reconciliarFrotaBarroV(true); await T.dorme(500);
    return DATA.locais.find((l) => l.id === 'cac_manual');
  });
  ok(f && f.nome === 'Caçamba Ford Cargo 2324 – Dono Teste' && f.espelhoBarro !== true && f.responsavel === 'Dono Teste', 'o veículo que já existia (cadastrado à mão) continua igual: nome e responsável não foram trocados');

  /* 7. caçamba inativada sai da lista do abastecimento */
  const g = await page.evaluate(async (cacId) => {
    const cac = DATA.barroCac.find((x) => x.id === cacId);
    await gravarRegistro('barroCac', { ...cac, ativo: false }, cac, false);
    await T.esperar(() => (DATA.locais.find((l) => l.id === cacId) || {}).situacao === 'Inativo', 12000);
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s500', quantidade: 50 });
    T.escolher('abastecidoEm', window.VEIC_BARRO); await T.dorme(250);
    return [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value);
  }, a.id);
  ok(!g.includes(a.id) && g.includes('l_pa'), 'caçamba inativa sai da lista do abastecimento e as outras continuam');

  /* 8. o botão Novo da lista de caçambas abre o cadastro rápido */
  const h = await page.evaluate(async () => {
    SV = 'barro'; location.hash = '#/barroCac'; await T.esperar(() => document.querySelector('#bNovo,#bFab'), 10000);
    (document.querySelector('#bNovo') || document.querySelector('#bFab')).click();
    await T.esperar(() => document.querySelector('.veu .modal #crP'), 5000);
    const r = { modal: true, hash: location.hash };
    document.querySelector('.veu .modal [data-r="0"]').click();
    return r;
  });
  ok(h.modal && /barroCac/.test(h.hash), 'na lista de caçambas, o botão Novo abre o cadastro rápido de caçamba com motorista');

  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nCaçamba no combustível (V251): ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
