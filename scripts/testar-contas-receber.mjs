#!/usr/bin/env node
// Teste de ponta a ponta do Contas a receber (V243, 10/12/2026): cadastro (único e parcelado), validações, recebimento
// parcial e total (juros e multa à parte), estorno que não apaga, cobrança, renegociação, cancelamento, Caixa e bancos
// (uma entrada por recebimento), Fluxo de caixa, totais batendo com os 10 relatórios, Contas a pagar intacto e dados
// que sobrevivem a atualizar a página. Programa REAL (saida/claude.html) e banco central simulado: dados fictícios.
// Uso: node scripts/construir.mjs && node scripts/testar-contas-receber.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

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
const ok = (c, m, det) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (det !== undefined) console.log('      detalhe: ' + JSON.stringify(det).slice(0, 1500)); } };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('popup', (p) => p.close().catch(() => {}));
  await page.addInitScript(({ codigo }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    let salvo = null; try { salvo = JSON.parse(sessionStorage.getItem('__srv_cx') || 'null'); } catch (e) {}
    (salvo || [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }]]).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv; window.__abertos = [];
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
    const wo = window.open; window.open = (u, ...a) => { window.__abertos.push(String(u)); return null; };
  }, { codigo: servidorFalso });

  const utilidades = () => page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 9000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ((document.querySelector('.veu .modal') || {}).textContent || '—').slice(0, 200) + ' | aviso: ' + T.ultimoToast()); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 12000); await T.dorme(300); },
      limpar: () => { document.querySelectorAll('.veu,.dc-pop').forEach((x) => x.remove()); if (GAV) { try { fecharGaveta(true); } catch (e) {} } },
      ir: async (rota, re) => { marcarSetor('financeiro'); T.limpar(); if (location.hash === rota) renderTela(); else location.hash = rota; await T.esperar(() => (re || /./).test((document.querySelector('#svCorpo') || {}).textContent || '')); await T.dorme(350); },
      ultimoToast: () => { const t = [...document.querySelectorAll('#toasts .toast')]; return t.length ? t[t.length - 1].textContent : ''; },
      val: (sel, v) => { const el = document.querySelector('.veu .modal ' + sel); if (!el) throw new Error('sem campo ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
      confirmar: async () => { await T.dorme(750); const m = document.querySelector('.veu .modal'); m.querySelector('[data-ok]').click(); await T.esperar(() => !document.body.contains(m) || m.querySelector('[data-ok]:not([disabled])'), 15000); await T.dorme(450); return !document.body.contains(m); },
      tx: (x) => (x ? x.textContent : '').replace(/\s+/g, ' ').trim(),
      kpis: (raiz) => Object.fromEntries([...(raiz || document).querySelectorAll('.rf-kpis .rf-k')].map((k) => [k.querySelector('span').textContent.trim(), k.querySelector('b').textContent.replace(/\s+/g, ' ').trim()])),
      avulso: async (d) => { T.limpar(); window.CAIXA_DIA_V167.novoAvulso({}); await T.esperar(() => document.querySelector('.veu .modal #avDs')); await T.dorme(150);
        if (d.tipo) { document.querySelector('.veu .modal [data-avt="' + d.tipo + '"]').click(); await T.dorme(120); }
        T.val('#avDs', d.desc); T.val('#avB', d.benef); if (d.at) T.val('#avAt', d.at); if (d.au) T.val(d.tipo === 'Diária' || d.tipo === 'Pagamento de produção' || !d.tipo ? '#avAu' : '#avAuO', d.au);
        if (d.q) { T.val('#avQ', String(d.q)); T.val('#avVu', d.vu); } if (d.valor) T.val('#avV', d.valor); if (d.data) T.val('#avD', d.data); if (d.conta) T.val('#avCt', d.conta); if (d.forma) T.val('#avF', d.forma); if (d.doc) T.val('#avDoc', d.doc); await T.dorme(150); },
    };
  });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await utilidades();
  const foto = async (nome) => { if (FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: join(FOTOS, nome + '.png'), fullPage: true }); } };
  console.log('Contas a receber (V243)');
  /* contas: Caixa e Banco, com saldo inicial 30 dias atrás */
  const h = await page.evaluate(async () => {
    const h = hoje(), ag = new Date().toISOString(), d0 = addDias(h, -30);
    await gravar('fContas', { id: '__caixa', data: d0, nome: 'Caixa (dinheiro)', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 1000, dataSaldoInicial: d0, criadoEm: ag, criadoPor: 'u_DONO' }, null);
    await gravar('fContas', { id: 'bb', data: d0, nome: 'Banco Teste', tipoConta: 'Conta corrente', banco: 'Banco Teste', situacao: 'Ativa', saldoInicial: 5000, dataSaldoInicial: d0, criadoEm: ag, criadoPor: 'u_DONO' }, null);
    /* uma conta a pagar qualquer: o Contas a pagar tem de ficar exatamente como está */
    await gravar('fTitulos', { id: 'tp1', numero: 1, data: h, descricao: 'Internet', categoria: 'Telefone/internet', setorOrigem: 'Geral (Financeiro)', beneficiarioTipo: 'Outro', beneficiario: 'Provedor Net', beneficiarioNome: 'Provedor Net', valor: 200, vencimento: addDias(h, 5), pagamentos: [], criadoEm: ag, criadoPor: 'u_DONO' }, null);
    await T.sincronizado(); return h;
  });
  const abreModal = (js) => page.evaluate(js);
  /* utilidades deste teste */
  await page.evaluate(() => {
    T.novaConta = async (d) => { document.querySelector('[data-rc-a="novo"]').click(); await T.esperar(() => document.querySelector('.veu .modal #rtC')); await T.dorme(150);
      T.val('#rtC', d.cli); T.val('#rtDs', d.desc); if (d.cd) T.val('#rtCd', d.cd); T.val('#rtDoc', d.doc || ''); T.val('#rtEm', d.em); T.val('#rtVc', d.vc); T.val('#rtV', d.v);
      if (d.n) T.val('#rtN', String(d.n)); if (d.de) T.val('#rtDe', d.de); };
    T.fecharTudo = () => { document.querySelectorAll('.veu').forEach((x) => x.remove()); };
    T.tCli = (c) => DATA.crTit.filter((t) => t.cliente === c);
  });

  /* 1. tela vazia: nada de exemplo, nada de faixa de prévia; aba no Financeiro; permissões */
  const a1 = await page.evaluate(async () => {
    const r = {}; await T.ir('#/fReceber', /Contas a receber/); const tx = T.tx(document.querySelector('#svCorpo'));
    r.vazio = DATA.crTit.length === 0 && DATA.crRec.length === 0 && DATA.crCob.length === 0;
    r.semExemplo = !/Exemplo|fictíci|PRÉVIA|Roteiro de teste/i.test(tx);
    r.abas = [...document.querySelectorAll('.rc-abas .dir-aba')].map((b) => T.tx(b).replace(/\d+$/, '').trim());
    r.aba = [...document.querySelectorAll('#svCorpo a, #svCorpo button, .sv-abas a, nav a')].some((x) => /Contas a receber/.test(x.textContent));
    r.perm = { v: PERM.fReceber.v.join(), e: PERM.fReceber.e.join() };
    r.pode = pode('fReceber') && pode('fReceber', 'e');
    r.k = [...document.querySelectorAll('.resumo > div')].slice(0, 7).map((d) => T.tx(d.querySelector('b')));
    return r;
  });
  ok(a1.vazio && a1.semExemplo, 'tela nova abre vazia: sem dados de exemplo, sem faixa de prévia', a1);
  ok(a1.abas.join('|') === 'Painel|Contas|Recebimentos|Inadimplência|Relatórios', 'cinco telas internas: ' + a1.abas.join(', '), a1.abas);
  ok(a1.perm.v === 'admin,financeiro,gerente' && a1.perm.e === 'admin,financeiro' && a1.pode, 'quem vê (admin, financeiro, gerente) e quem lança (admin, financeiro)', a1.perm);
  ok(a1.k.every((v) => /^R\$ 0,00$|^0(,00)?%$/.test(v)), 'painel com tudo zerado enquanto não há conta (dados reais, nada inventado)', a1.k);
  await foto('cr-01-vazio');

  /* 2. cadastro único: gravado UMA vez (clique triplo), número CR-0001, no banco central */
  const a2 = await page.evaluate(async (h) => {
    const r = {}; await T.novaConta({ cli: 'Construtora Alfa Ltda', desc: 'Venda de tijolos 6 furos · 10 milheiros', doc: 'NF 100', em: addDias(h, -5), vc: addDias(h, 10), v: '4.800,00' });
    await T.dorme(750); const b = document.querySelector('.veu .modal [data-ok]'); b.click(); b.click(); b.click(); await T.esperar(() => !document.querySelector('.veu .modal #rtC'), 15000); await T.sincronizado();
    r.n = DATA.crTit.length; const t = DATA.crTit[0] || {};
    r.t = { num: t.num, tipo: t.tipo, original: t.original, venc: t.venc === addDias(h, 10), origem: t.origem, hist: (t.hist || []).length, por: (t.hist || [])[0] && t.hist[0].por, cria: t.criadoPor };
    r.noBanco = JSON.stringify([...window.__srv.estado.docs.values()].map((d) => d.dados)).includes('"tipo":"crtit"');
    r.sit = window.CR_V243.sit(t); r.saldo = window.CR_V243.saldo(t);
    return r;
  }, h);
  ok(a2.n === 1 && a2.t.num === 'CR-0001' && a2.t.tipo === 'crtit' && a2.t.original === 4800 && a2.t.venc && a2.t.hist === 1 && a2.t.por === 'u_DONO' && a2.noBanco, 'conta cadastrada uma vez só (clique triplo), CR-0001, histórico e autor, gravada no banco central', a2);
  ok(a2.sit === 'A vencer' && a2.saldo === 4800, 'situação A vencer e saldo igual ao valor', a2);

  /* 3. validações: nada é gravado */
  const a3 = await page.evaluate(async (h) => {
    const r = {}; const n0 = DATA.crTit.length; const tenta = async (d, esp) => { T.fecharTudo(); await T.novaConta({ cli: 'Cliente V', desc: 'Teste', doc: 'NF 1', em: addDias(h, -5), vc: addDias(h, 10), v: '100,00', ...d }); const ok1 = await T.confirmar(); const msg = T.ultimoToast(); T.fecharTudo(); return { fechou: ok1, msg, esp: esp.test(msg) }; };
    r.valor0 = await tenta({ v: '0,00' }, /valor original/i);
    r.venc = await tenta({ vc: addDias(h, -9) }, /anterior à emissão/i);
    r.cpf = await tenta({ cd: '111.111.111-11' }, /CPF ou CNPJ inválido/i);
    r.dup = await tenta({ cli: 'Construtora Alfa Ltda', doc: 'NF 100', v: '4.800,00', vc: addDias(h, 10) }, /Já existe uma conta igual/i);
    r.nada = DATA.crTit.length === n0; return r;
  }, h);
  ok(a3.valor0.esp && a3.venc.esp && a3.cpf.esp && a3.dup.esp && a3.nada && !a3.valor0.fechou, 'recusa valor zero, vencimento antes da emissão, CPF inválido e conta duplicada, sem gravar nada', a3);

  /* 4. parcelamento 3x de R$ 3.000,01: soma exata, números seguidos, mesmo grupo, intervalo de 30 dias */
  const a4 = await page.evaluate(async (h) => {
    const r = {}; await T.novaConta({ cli: 'Prefeitura de Teste', desc: 'Fornecimento · contrato', doc: 'Contrato 1', em: addDias(h, -2), vc: addDias(h, 5), v: '3.000,01', n: 3 });
    await T.confirmar(); await T.sincronizado(); const L = T.tCli('Prefeitura de Teste').sort((a, b) => a.venc.localeCompare(b.venc));
    r.n = L.length; r.soma = Math.round(L.reduce((s, t) => s + t.original, 0) * 100) / 100; r.nums = L.map((t) => t.num).join(','); r.grupo = new Set(L.map((t) => t.grupo)).size === 1 && !!L[0].grupo; r.par = L.map((t) => t.parcela).join(',');
    r.dias = L.length === 3 && (new Date(L[1].venc) - new Date(L[0].venc)) / 864e5 === 30 && (new Date(L[2].venc) - new Date(L[1].venc)) / 864e5 === 30; return r;
  }, h);
  ok(a4.n === 3 && a4.soma === 3000.01 && a4.nums === 'CR-0002,CR-0003,CR-0004' && a4.grupo && a4.par === '1/3,2/3,3/3' && a4.dias, 'parcelada em 3x: soma exata R$ 3.000,01, CR-0002 a CR-0004, mesmo grupo, 30 dias entre parcelas', a4);

  /* 5. recebimento parcial: conta fica "Recebida parcialmente"; UMA entrada no Caixa e bancos; saldo do banco sobe */
  const a5 = await page.evaluate(async (h) => {
    const r = {}; const t = T.tCli('Construtora Alfa Ltda')[0]; const C = window.CR_V243; const sb0 = saldoMovV48('bb', h);
    T.fecharTudo(); C.modalReceber(t); await T.esperar(() => document.querySelector('.veu .modal #rrV')); await T.dorme(150);
    T.val('#rrV', '1.800,00'); T.val('#rrFo', 'PIX'); T.val('#rrCo', 'bb'); T.val('#rrOb', 'PIX conferido');
    await T.dorme(750); const b = document.querySelector('.veu .modal [data-ok]'); b.click(); b.click(); await T.esperar(() => !document.querySelector('.veu .modal #rrV'), 15000); await T.sincronizado();
    const t2 = DATA.crTit.find((x) => x.id === t.id); r.rec = DATA.crRec.filter((x) => x.tid === t.id).length; r.sit = C.sit(t2); r.saldo = C.saldo(t2);
    const mv = movimentosV48().filter((m) => m.k.startsWith('rc:')); r.mv = mv.length; r.mv0 = mv[0] && { valor: mv[0].valor, conta: mv[0].conta, tipo: mv[0].tipo, origem: mv[0].origem };
    r.saldoBanco = Math.round((saldoMovV48('bb', h) - sb0) * 100) / 100; r.hist = t2.hist.some((x) => x.acao === 'recebimento'); return r;
  }, h);
  ok(a5.rec === 1 && a5.sit === 'Parcial' && a5.saldo === 3000, 'recebimento parcial (clique duplo gravou uma vez): Recebida parcialmente, saldo R$ 3.000,00', a5);
  ok(a5.mv === 1 && a5.mv0.valor === 1800 && a5.mv0.conta === 'bb' && a5.mv0.tipo === 'Entrada' && a5.saldoBanco === 1800 && a5.hist, 'Caixa e bancos: uma entrada de R$ 1.800,00 no banco, saldo do banco +1.800,00, histórico da conta', a5);

  /* 6. receber a mais que o saldo é recusado; juros e multa entram à parte; quita a conta; entrada = valor + multa + juros */
  const a6 = await page.evaluate(async (h) => {
    const r = {}; const t = T.tCli('Construtora Alfa Ltda')[0]; const C = window.CR_V243;
    T.fecharTudo(); C.modalReceber(DATA.crTit.find((x) => x.id === t.id)); await T.esperar(() => document.querySelector('.veu .modal #rrV')); await T.dorme(150);
    T.val('#rrV', '3.500,00'); T.val('#rrCo', 'bb'); r.passa = !(await T.confirmar()) ? false : true; r.msgPassa = /acima do saldo/i.test(T.ultimoToast()); T.fecharTudo();
    C.modalReceber(DATA.crTit.find((x) => x.id === t.id)); await T.esperar(() => document.querySelector('.veu .modal #rrV')); await T.dorme(150);
    T.val('#rrV', '3.000,00'); T.val('#rrMu', '50,00'); T.val('#rrJu', '20,00'); T.val('#rrCo', '__caixa'); T.val('#rrFo', 'Dinheiro'); await T.confirmar(); await T.sincronizado();
    const t2 = DATA.crTit.find((x) => x.id === t.id); r.sit = C.sit(t2); r.saldo = C.saldo(t2); r.rec = DATA.crRec.filter((x) => x.tid === t.id && !x.estornado).length;
    const mv = movimentosV48().filter((m) => m.k.startsWith('rc:')); r.mv = mv.map((m) => m.valor).sort((a, b) => a - b).join(',');
    r.extras = C.metr().extras; return r;
  }, h);
  ok(a6.passa === false && a6.msgPassa, 'recebimento acima do saldo é recusado, sem gravar', a6);
  ok(a6.sit === 'Recebida' && a6.saldo === 0 && a6.rec === 2 && a6.mv === '1800,3070' && a6.extras === 70, 'conta quitada: abate R$ 3.000,00; no caixa entram R$ 3.070,00 (valor + multa R$ 50 + juros R$ 20), multa e juros à parte', a6);

  /* 7. estorno não apaga: fica marcado, saldo volta, a entrada some do Caixa; exige motivo */
  const a7 = await page.evaluate(async (h) => {
    const r = {}; const C = window.CR_V243; const t = T.tCli('Construtora Alfa Ltda')[0]; const rc = DATA.crRec.filter((x) => x.tid === t.id).sort((a, b) => a.em.localeCompare(b.em))[1];
    T.fecharTudo(); C.modalEstornar(t, rc); await T.esperar(() => document.querySelector('.veu .modal #reM')); await T.dorme(150);
    r.semMotivo = !(await T.confirmar()) ? false : true; r.msg = /motivo/i.test(T.ultimoToast()); T.fecharTudo();
    C.modalEstornar(DATA.crTit.find((x) => x.id === t.id), DATA.crRec.find((x) => x.id === rc.id)); await T.esperar(() => document.querySelector('.veu .modal #reM')); await T.dorme(150);
    T.val('#reM', 'PIX lançado no título errado'); await T.confirmar(); await T.sincronizado();
    const t2 = DATA.crTit.find((x) => x.id === t.id); const r2 = DATA.crRec.find((x) => x.id === rc.id);
    r.existe = !!r2 && !!r2.estornado && /errado/.test(r2.estornado.motivo); r.total = DATA.crRec.filter((x) => x.tid === t.id).length; r.sit = C.sit(t2); r.saldo = C.saldo(t2);
    r.mv = movimentosV48().filter((m) => m.k.startsWith('rc:')).map((m) => m.valor).join(','); r.hist = t2.hist.some((x) => x.acao === 'estorno'); return r;
  }, h);
  ok(a7.semMotivo === false && a7.msg, 'estorno sem motivo é recusado', a7);
  ok(a7.existe && a7.total === 2 && a7.sit === 'Parcial' && a7.saldo === 3000 && a7.mv === '1800' && a7.hist, 'estorno marca o recebimento (não apaga), saldo volta a R$ 3.000,00, entrada some do Caixa, fica no histórico', a7);

  /* 8. conta vencida: cobrança com promessa; renegociação em 2 vezes; conta antiga sai do saldo, sem contar duas vezes */
  const a8 = await page.evaluate(async (h) => {
    const r = {}; const C = window.CR_V243;
    T.fecharTudo(); await T.novaConta({ cli: 'Depósito Beta ME', desc: 'Venda · 5 milheiros', doc: 'NF 55', em: addDias(h, -40), vc: addDias(h, -20), v: '2.000,00' }); await T.confirmar(); await T.sincronizado();
    let t = T.tCli('Depósito Beta ME')[0]; r.sit0 = C.sit(t); r.atraso = C.atraso(t);
    const pend0 = C.metr().pend;
    C.modalCobranca(t); await T.esperar(() => document.querySelector('.veu .modal #rcT')); await T.dorme(150); T.val('#rcR', 'Prometeu pagar'); T.val('#rcP', addDias(h, 3)); T.val('#rcC', 'Financeiro do cliente'); await T.confirmar(); await T.sincronizado();
    r.cob = DATA.crCob.filter((c) => c.tid === t.id).length; t = DATA.crTit.find((x) => x.id === t.id); r.histCob = t.hist.some((x) => x.acao === 'cobrança');
    T.fecharTudo(); C.modalRenegociar(t); await T.esperar(() => document.querySelector('.veu .modal #rnV')); await T.dorme(150); T.val('#rnN', '2'); T.val('#rnVc', addDias(h, 7)); T.val('#rnM', 'Cliente pediu para dividir em 2 vezes'); await T.confirmar(); await T.sincronizado();
    const ant = DATA.crTit.find((x) => x.id === t.id); const novos = DATA.crTit.filter((x) => x.origemReneg === t.id);
    r.reneg = !!ant.reneg && C.sit(ant) === 'Renegociada' && C.saldo(ant) === 0 && ant.reneg.paraIds.length === 2; r.novos = novos.length; r.somaNovos = Math.round(novos.reduce((s, x) => s + x.original, 0) * 100) / 100;
    r.pendDepois = C.metr().pend; r.pend0 = pend0; r.nums = novos.map((x) => x.num).sort().join(',');
    return r;
  }, h);
  ok(a8.sit0 === 'Vencida' && a8.atraso === 20 && a8.cob === 1 && a8.histCob, 'conta vencida há 20 dias: cobrança com promessa gravada e no histórico', a8);
  ok(a8.reneg && a8.novos === 2 && a8.somaNovos === 2000 && a8.pendDepois === a8.pend0 && /CR-0006/.test(a8.nums), 'renegociação em 2x: conta antiga vira Renegociada (saldo 0) e as novas somam R$ 2.000,00, sem contar duas vezes', a8);

  /* 9. cancelar: com recebimento ativo é recusado; sem recebimento marca (não apaga) e sai do saldo */
  const a9 = await page.evaluate(async (h) => {
    const r = {}; const C = window.CR_V243; const comRec = T.tCli('Construtora Alfa Ltda')[0]; const pend0 = C.metr().pend;
    T.fecharTudo(); C.modalCancelar(comRec); r.recusa = /Estorne-os antes/i.test(T.ultimoToast()) && !document.querySelector('.veu .modal');
    const p = T.tCli('Prefeitura de Teste').sort((a, b) => a.venc.localeCompare(b.venc))[2]; T.fecharTudo(); C.modalCancelar(p); await T.esperar(() => document.querySelector('.veu .modal #cnM')); await T.dorme(150); T.val('#cnM', 'Contrato revisto'); await T.confirmar(); await T.sincronizado();
    const p2 = DATA.crTit.find((x) => x.id === p.id); r.cancelada = !!p2 && C.sit(p2) === 'Cancelada' && p2.cancelado.motivo === 'Contrato revisto' && C.saldo(p2) === 0;
    r.pend = Math.round((pend0 - C.metr().pend) * 100) / 100; r.valorP = p.original; return r;
  }, h);
  ok(a9.recusa && a9.cancelada && a9.pend === a9.valorP, 'cancelar: recusado com recebimento ativo; sem recebimento a conta fica marcada Cancelada (não some) e sai do saldo', a9);

  /* 10. totais: pendente = vencido + a vencer; os 10 relatórios conferem com os lançamentos; Excel/PDF/ver montam */
  const a10 = await page.evaluate(async () => {
    const r = {}; const C = window.CR_V243; const m = C.metr(); r.m = { pend: m.pend, venc: m.venc, avenc: m.avenc, soma: Math.round((m.venc + m.avenc) * 100) / 100, reg: m.registrada, rec: m.recebidoPrinc, inad: m.inad };
    r.reg = Math.round((m.registrada - m.recebidoPrinc - m.descontos - m.pend) * 100) / 100;
    r.rels = C.REL.map((x) => { const g = x.gera({ de: '', ate: '', cli: '', sit: '', cat: '', forma: '' }); return { id: x.id, n: g.rows.length, ok: !g.chk || Math.abs((g.chk[1] || 0) - (g.chk[2] || 0)) < 0.005 }; });
    UI = window.CR_V243.UI; r.exp = []; for (const aba of ['titulos', 'recebimentos', 'inad', 'relatorios']) { UI.aba = aba; const D = C.dadosExport(); r.exp.push(D.cols.length > 3 && Array.isArray(D.rows)); }
    return r;
  });
  ok(a10.m.pend === a10.m.soma && a10.reg === 0, `painel coerente: pendente ${a10.m.pend} = vencido ${a10.m.venc} + a vencer ${a10.m.avenc}; registrada − recebido − descontos = pendente`, a10);
  ok(a10.rels.length === 10 && a10.rels.every((x) => x.ok), '10 relatórios, todos com a conferência batendo com os lançamentos', a10.rels.filter((x) => !x.ok));
  ok(a10.exp.every(Boolean), 'exportação (Excel, PDF e visualizar) monta colunas e linhas em todas as telas', a10.exp);

  /* 11. Fluxo de caixa › Previsto lê o saldo em aberto; Caixa e bancos sem duplicar; Contas a pagar intacto */
  const a11 = await page.evaluate(async () => {
    const r = {}; const C = window.CR_V243; const ar = aReceberV48().filter((x) => x.origem === 'Contas a receber');
    r.prev = Math.round(ar.reduce((s, x) => s + x.valor, 0) * 100) / 100; r.pend = C.metr().pend; r.nPrev = ar.length;
    const ks = movimentosV48().filter((m) => m.k.startsWith('rc:')).map((m) => m.k); r.mvUnico = ks.length === new Set(ks).size; r.mv = ks.length;
    r.pagar = DATA.fTitulos.length === 1 && DATA.fTitulos[0].id === 'tp1' && (DATA.fTitulos[0].pagamentos || []).length === 0 && DATA.fTitulos[0].valor === 200;
    r.obr = FINANCEIRO_SETOR.obrigacoes().filter((o) => o.fonte === 'titulo').length;
    await T.ir('#/ffluxo/previsto', /Fluxo de caixa/); r.fluxo = /Contas a receber|A receber/.test(T.tx(document.querySelector('#svCorpo')));
    await T.ir('#/fcaixa', /Caixa e bancos/); r.caixa = /Construtora Alfa/.test(T.tx(document.querySelector('#svCorpo')));
    await T.ir('#/fBoletos', /Boletos e contas a pagar/); r.telaPagar = /Boletos e contas a pagar/.test(T.tx(document.querySelector('#svCorpo')));
    return r;
  });
  ok(a11.prev === a11.pend && a11.nPrev > 0, `Fluxo de caixa › Previsto soma o saldo em aberto (${a11.prev}) igual ao pendente do módulo`, a11);
  ok(a11.mvUnico && a11.mv === 1 && a11.fluxo && a11.caixa, 'Caixa e bancos e Fluxo mostram o recebimento uma única vez (chave rc:)', a11);
  ok(a11.pagar && a11.obr === 1 && a11.telaPagar, 'Contas a pagar intacto: continua só com a conta de R$ 200,00, sem pagamento, e a tela abre normalmente', a11);

  /* 12. aparece na pesquisa do sistema */
  const a12 = await page.evaluate(() => { try { return pqEntradas().some((e) => e.t === 'Contas a receber'); } catch (e) { return String(e); } });
  ok(a12 === true, 'a tela aparece na pesquisa do sistema', a12);

  /* 13. atualizar a página: nada se perde (vem do banco central) */
  await page.evaluate(async () => { await T.sincronizado(); const dump = []; window.__srv.estado.docs.forEach((d) => dump.push([d.colecao, d.id, d.dados])); sessionStorage.setItem('__srv_cx', JSON.stringify(dump)); });
  const antes = await page.evaluate(() => { const m = window.CR_V243.metr(); return JSON.stringify([DATA.crTit.length, DATA.crRec.length, DATA.crCob.length, m.pend, m.venc, m.recMes, window.CR_V243.CR.titulos.map((t) => t.num).sort().join()]); });
  await page.reload(); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 }); await utilidades();
  const depois = await page.evaluate(async () => { await T.dorme(900); const m = window.CR_V243.metr(); return JSON.stringify([DATA.crTit.length, DATA.crRec.length, DATA.crCob.length, m.pend, m.venc, m.recMes, window.CR_V243.CR.titulos.map((t) => t.num).sort().join()]); });
  ok(antes === depois, 'depois de atualizar a página: mesmas contas, recebimentos, cobranças e totais (' + depois + ')');
  await foto('cr-99-final');
  ok(!erros.length, 'nenhum erro de JavaScript durante o teste' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) {
  console.log('  ✘ o teste parou: ' + (e && e.message ? e.message.slice(0, 900) : e)); falhas++;
} finally {
  await browser.close(); http.close();
}
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
