#!/usr/bin/env node
// Teste de ponta a ponta da V222 (veículo do dono: SW4 e Hilux), no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados só de teste, em memória.
// Pedido do Jeferson (08/12/2026): SW4 e Hilux saem de "Veículo de terceiro" e viram cadastro "Veículo do dono";
// ao abastecer, marcar se foi TRABALHO (entra no custo de produção, ex.: buscar produtos fora) ou PASSEIO (fica fora).
//  · cadastro: campo "Veículo do dono" em Veículos e máquinas;
//  · abastecimento: opção "Veículo do dono" só lista os veículos do dono; Trabalho ou Passeio obrigatório;
//  · DRE: Trabalho entra em Combustível (custo de produção); Passeio fica fora da DRE; os dois saem da bomba;
//  · lançar vários: a linha de veículo do dono também pede Trabalho ou Passeio;
//  · os outros tipos de abastecimento não mudam (máquina da fábrica não lista carro do dono).
// Uso: node scripts/construir.mjs && node scripts/testar-veiculo-dono.mjs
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
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_hilux', { id: 'l_hilux', setor: 'combustivel', nome: 'Toyota Hilux – Abner', tipo: 'Caminhonete', controleUso: 'Hodômetro (km)', responsavel: 'Abner', veiculoDono: 'Sim', situacao: 'Ativo' }],
  ['locais', 'l_sw4', { id: 'l_sw4', setor: 'combustivel', nome: 'Toyota SW4 – Abner', tipo: 'Carro', controleUso: 'Hodômetro (km)', responsavel: 'Abner', veiculoDono: 'Sim', situacao: 'Ativo' }],
  ['locais', 'l_cam', { id: 'l_cam', setor: 'combustivel', nome: 'Caminhão Teste', tipo: 'Caminhão', controleUso: 'Hodômetro (km)', setorTrabalho: 'Entrega', veiculoDono: 'Não', situacao: 'Ativo' }],
  ['locais', 'l_pa', { id: 'l_pa', setor: 'combustivel', nome: 'Pá carregadeira', tipo: 'Pá carregadeira', controleUso: 'Horímetro (horas)', setorTrabalho: 'Barro', situacao: 'Ativo' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', cnpj: '11222333000181', situacao: 'Ativo' }],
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

  const ob = async (id) => page.evaluate((i) => { const o = window.FINANCEIRO_SETOR.obrigacoes().find((x) => x.ref === 'c:' + i); return o ? { valor: o.valor, saldo: o.s.saldo } : null; }, id);

  console.log('Veículo do dono (SW4 e Hilux)');
  /* 1. diesel na bomba: 1.000 L a R$ 5,50 (custo por litro = média 5,50 + custo de buscar 0,30 = 5,80) */
  await page.evaluate(async () => { await T.comprar('combustivel', 'f_posto', 'p_s10', 1000, 5.5); await T.sincronizado(); });

  /* 2. cadastro: campo "Veículo do dono" no formulário de Veículos e máquinas */
  const cad = await page.evaluate(async () => {
    await T.abrirNovo('locais', 'combustivel', {});
    const el = document.querySelector('#camada [data-k="veiculoDono"]');
    const ops = el ? [...el.options].map((o) => o.value).filter(Boolean) : [];
    fecharGaveta(); await T.esperar(() => !document.querySelector('#camada [data-acao="salvar"]')); await T.dorme(300);
    return { tem: !!el, ops };
  });
  ok(cad.tem && cad.ops.includes('Sim') && cad.ops.includes('Não'), `o cadastro de Veículos e máquinas tem o campo “Veículo do dono” (${cad.ops.join(' / ')})`);

  /* 3. abastecimento: a opção "Veículo do dono" só lista os veículos marcados */
  const lista = await page.evaluate(async () => {
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s10', quantidade: 40 });
    const ids = () => [...document.querySelectorAll('#camada [data-k="localId"] option')].map((o) => o.value).filter(Boolean).sort();
    const opsAb = [...document.querySelectorAll('#camada [data-k="abastecidoEm"] option')].map((o) => o.value);
    const vis = (k) => { const w = document.querySelector('#camada [data-campo="' + k + '"]'); return !!w && !w.hidden; };
    const antes = vis('usoDono');
    T.escolher('abastecidoEm', 'Máquina da fábrica'); await T.dorme(250); const fab = ids();
    T.escolher('abastecidoEm', 'Veículo da empresa (entrega e administrativo)'); await T.dorme(250); const emp = ids();
    T.escolher('abastecidoEm', 'Veículo do dono'); await T.dorme(250); const dono = ids(); const depois = vis('usoDono');
    return { opsAb, antes, fab, emp, dono, depois };
  });
  ok(lista.opsAb.includes('Veículo do dono') && lista.opsAb.includes('Veículo de terceiro'), 'em “Abastecido em” existe “Veículo do dono” e continua “Veículo de terceiro”');
  ok(lista.dono.join() === 'l_hilux,l_sw4', `“Veículo do dono” lista só a Hilux e a SW4 (${lista.dono.join(', ')})`);
  ok(!lista.fab.includes('l_hilux') && !lista.fab.includes('l_sw4') && lista.fab.includes('l_pa'), `“Máquina da fábrica” não lista carro do dono e mantém a pá (${lista.fab.join(', ')})`);
  ok(!lista.emp.includes('l_hilux') && !lista.emp.includes('l_sw4') && lista.emp.includes('l_cam'), `“Veículo da empresa” não lista carro do dono e mantém o caminhão (${lista.emp.join(', ')})`);
  ok(!lista.antes && lista.depois, 'a pergunta “Foi para quê?” (Trabalho ou Passeio) só aparece em “Veículo do dono”');

  /* 4. sem marcar Trabalho ou Passeio não salva */
  const semUso = await page.evaluate(async () => {
    T.escolher('localId', 'l_hilux'); await T.dorme(150);
    let msg = ''; try { await T.salvarGaveta(); } catch (e) { msg = String(e.message || e); }
    return { msg, gravou: DATA.consumos.some((c) => c.abastecidoEm === 'Veículo do dono') };
  });
  ok(/Foi para quê/.test(semUso.msg) && !semUso.gravou, `sem marcar Trabalho ou Passeio o abastecimento não salva (${semUso.msg.slice(0, 120)})`);

  /* 5. Hilux no trabalho: entra no custo de produção (o programa ignora clique duplo em menos de 0,7 s: espera antes de salvar de novo) */
  const trab = await page.evaluate(async () => {
    T.escolher('usoDono', 'Trabalho'); T.escolher('usoDonoObs', 'Buscar produtos fora'); await T.dorme(900);
    await T.salvarGaveta(); await T.esperar(() => DATA.consumos.some((c) => c.abastecidoEm === 'Veículo do dono'), 9000); await T.sincronizado();
    const c = DATA.consumos.find((x) => x.abastecidoEm === 'Veículo do dono');
    return { c: { ...c }, diesel: saldoP('p_s10'), banco: T.banco('consumos').some((x) => x.id === c.id && x.usoDono === 'Trabalho') };
  });
  ok(trab.c.localId === 'l_hilux' && trab.c.usoDono === 'Trabalho' && trab.c.usoDonoObs === 'Buscar produtos fora', 'Hilux lançada como Trabalho, com o que foi fazer');
  ok(!trab.c.foraDaProducao && !trab.c.terceiroNome && !trab.c.terceiroId, 'lançamento de trabalho não fica marcado como fora da produção nem como terceiro');
  ok(Math.abs((+trab.c.custoTotal || 0) - 232) < 0.011, `custo do abastecimento: 40 L × R$ 5,80 (média 5,50 + buscar 0,30) = R$ ${trab.c.custoTotal}`);
  ok(trab.diesel === 960, `o diesel saiu da bomba da fábrica (saldo ${trab.diesel} L)`);
  ok(trab.banco, 'o abastecimento chegou ao banco central');

  /* 6. SW4 no passeio: fica fora do custo, mas sai da bomba */
  const pas = await page.evaluate(async () => {
    await T.abrirNovo('consumos', 'combustivel', { produtoId: 'p_s10', quantidade: 20 });
    T.escolher('abastecidoEm', 'Veículo do dono'); await T.dorme(250);
    T.escolher('localId', 'l_sw4'); T.escolher('usoDono', 'Passeio'); await T.dorme(150);
    await T.salvarGaveta(); await T.esperar(() => DATA.consumos.filter((c) => c.abastecidoEm === 'Veículo do dono').length === 2); await T.sincronizado();
    const c = DATA.consumos.find((x) => x.abastecidoEm === 'Veículo do dono' && x.localId === 'l_sw4');
    return { c: { ...c }, diesel: saldoP('p_s10'), passa: BOMBA_V55.passaNaBomba(c) };
  });
  ok(pas.c.usoDono === 'Passeio' && pas.c.foraDaProducao === true, 'SW4 lançada como Passeio e marcada como fora da produção');
  ok(pas.diesel === 940 && pas.passa, `o passeio também sai da bomba e conta no totalizador (saldo ${pas.diesel} L)`);

  /* 7. DRE: Trabalho em Combustível (custo de produção); Passeio fora da DRE */
  const dre = await page.evaluate(() => {
    const m = hoje().slice(0, 7); const S = CONTROLADORIA.setoresMes(m);
    const dentro = ((S.det || {}).combustivel || []).filter((x) => /veículo do dono/.test(x.t || ''));
    const fora = (S.fora || []).filter((x) => /veículo do dono/.test(x.t || ''));
    return { dentro: dentro.map((x) => ({ v: x.v, t: x.t })), fora: fora.map((x) => ({ v: x.v, porque: x.porque })) };
  });
  ok(dre.dentro.length === 1 && Math.abs(dre.dentro[0].v - 232) < 0.011, `na DRE, o trabalho da Hilux (R$ 232,00) entra em Combustível: ${JSON.stringify(dre.dentro)}`);
  ok(dre.fora.length === 1 && Math.abs(dre.fora[0].v - 116) < 0.011 && /passeio/.test(dre.fora[0].porque), `na DRE, o passeio da SW4 (R$ 116,00) fica fora do custo: ${JSON.stringify(dre.fora)}`);

  /* 8. lista de abastecimentos mostra Trabalho e Passeio; filtro novo */
  const lis = await page.evaluate(async () => {
    SV = 'combustivel'; location.hash = '#/consumos'; await T.esperar(() => /Hilux/.test(document.querySelector('#svCorpo, main').textContent), 8000);
    const txt = document.querySelector('#svCorpo, main').textContent;
    return { trab: /dono · trabalho/.test(txt), pas: /dono · passeio/.test(txt), filtro: [...document.querySelectorAll('select')].some((s) => [...s.options].some((o) => o.value === 'Passeio')) };
  });
  ok(lis.trab && lis.pas, 'a lista de abastecimentos mostra “dono · trabalho” e “dono · passeio”');
  ok(lis.filtro, 'a lista tem o filtro Trabalho ou passeio');

  /* 9. lançar vários: a linha da Hilux também pede Trabalho ou Passeio */
  const lote = await page.evaluate(async () => {
    LOTE_COMB_V56.preencher([{ alvo: 'm:l_hilux', produtoId: 'p_s10', quantidade: 10, operador: 'Abner' }, { alvo: 'm:l_cam', produtoId: 'p_s10', quantidade: 5, operador: 'Motorista' }]);
    SV = 'combustivel'; location.hash = '#/consLote'; await T.esperar(() => document.querySelector('#loSalvar'));
    const selUso = document.querySelectorAll('[data-lk="usoDono"]').length;
    const antes = DATA.consumos.length;
    document.querySelector('#loSalvar').click(); await T.dorme(500);
    if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
    const erro = (document.querySelector('[data-ll="0"] .er') || {}).textContent || '';
    const gravouSem = DATA.consumos.length - antes;
    const s = document.querySelector('[data-ll="0"] [data-lk="usoDono"]'); s.value = 'Passeio'; s.dispatchEvent(new Event('change', { bubbles: true })); await T.dorme(250);
    document.querySelector('#loSalvar').click(); await T.dorme(500);
    if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
    await T.esperar(() => DATA.consumos.length >= antes + 2, 8000); await T.sincronizado();
    const h = DATA.consumos.filter((c) => c.localId === 'l_hilux').sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')))[0];
    const cam = DATA.consumos.find((c) => c.localId === 'l_cam');
    return { selUso, erro, gravouSem, h: { ab: h.abastecidoEm, uso: h.usoDono }, cam: cam && cam.abastecidoEm };
  });
  ok(lote.selUso === 1, 'em “Lançar vários” só a linha do veículo do dono tem a escolha Trabalho ou Passeio');
  ok(/Foi para quê/.test(lote.erro) && lote.gravouSem === 0, `sem marcar, a linha da Hilux dá erro e nada é gravado (${lote.erro.slice(0, 90)})`);
  ok(lote.h.ab === 'Veículo do dono' && lote.h.uso === 'Passeio' && lote.cam === 'Máquina da fábrica', 'marcando Passeio grava a Hilux como veículo do dono; o caminhão segue como máquina da fábrica');

  /* 10. telas sem erro (computador e celular) */
  for (const [larg, alt] of [[1280, 900], [390, 844]]) {
    await page.setViewportSize({ width: larg, height: alt });
    await page.evaluate(async () => { for (const [r, s] of [['#/consumos', 'combustivel'], ['#/consLote', 'combustivel'], ['#/locais', 'combustivel'], ['#/clRel/porVeiculo', 'combustivel']]) { SV = s; location.hash = r; await T.dorme(500); } });
  }
  const pag = await page.evaluate(() => document.querySelector('#svCorpo') ? 1 : 0);
  ok(pag === 1, 'as telas de abastecimento, lançar vários, veículos e relatório por veículo abriram (computador e celular)');
  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nVeículo do dono: ${n('ok')} aprovados, ${n('FALHOU')} falharam.`);
process.exit(falhas ? 1 : 0);
