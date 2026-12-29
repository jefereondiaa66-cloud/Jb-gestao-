#!/usr/bin/env node
// Teste de ponta a ponta das Despesas de Entrega (V177, Setor de Combustível) no navegador, com o programa REAL
// (saida/claude.html) e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória.
// V354 (28/12/2026): sem aprovação. Os lançamentos "aguardando" daqui são os que uma versão antiga deixou: "Enviar ao Financeiro" libera.
// Parte 1 (escritório): painel, envio ao Financeiro, correção e cancelamento, classificação financeira automática,
// compromisso no Financeiro com código fixo (reenviar não duplica), categoria que falta vira pendência, correção com o
// antes e o depois, cancelamento, viagem com custo total (exemplo do projeto: 850 + 90 + 45 + 80 = 1.065), adiantamento
// e acerto, Controladoria sem contar duas vezes, relatórios, Configurações e nenhum erro de JavaScript.
// Parte 2 (celular do motorista): nuvem/motorista.html com o servidor imitado (login, início, lançamento em etapas,
// foto, envio sem duplicar mesmo com a conexão caindo, confirmação, histórico, correção e viagem), em tela de Android.
//
// Uso: node scripts/construir.mjs && node scripts/testar-despesas-entrega.mjs
// FOTOS=<pasta> guarda capturas das telas.
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const exigir = createRequire(import.meta.url);
const { chromium } = exigir('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const chave = (d, id) => d.slice(0, 7) + '-s' + (hashTxt(id) % 8);
const agora = new Date().toISOString();
const item = (o) => ({ criadoEm: agora, criadoPor: 'u_motA', alteradoEm: agora, alteradoPor: 'u_motA', hist: [{ em: agora, por: 'u_motA', acao: 'registrou pelo celular' }], ...o });
/* o que o banco grava quando o motorista lança pelo celular (seg.desp_validar + seg.desp_mapa) */
const viagem = item({ id: 'vg_testeViagem0001', tipo: 'viagem', numero: 1, data: hoje, hora: '06:10', st: 'andamento', motoristaId: 'mt_testeA', veiculoId: 'l_cam1', destino: 'Cidade Teste', cliente: 'Cliente Teste', kmIni: 1000, origemLanc: 'motorista', hist: [{ em: agora, por: 'u_motA', acao: 'iniciou pelo celular' }] });
const desp = [
  item({ id: 'de_testeDiesel00001', tipo: 'desp', numero: 1, tipoDesp: 'combustivel', valor: 850, data: hoje, hora: '07:00', motoristaId: 'mt_testeA', veiculoId: 'l_cam1', viagemId: viagem.id, avulsa: false, litros: 140.5, km: 1180, local: 'Posto Teste', forma: 'Dinheiro', origem: 'motorista', destino: 'entregas', categoria: 'Combustível para entrega', st: 'aguardando', origemLanc: 'motorista', foto: { id: '0123456789abcdef0123456789abcdef', nome: 'comprovante.jpg', tipo: 'image/jpeg', tam: 1000 } }),
  item({ id: 'de_testeAlimento001', tipo: 'desp', numero: 2, tipoDesp: 'alimentacao', valor: 90, data: hoje, hora: '12:10', motoristaId: 'mt_testeA', veiculoId: 'l_cam1', viagemId: viagem.id, avulsa: false, local: 'Restaurante Teste', forma: 'Dinheiro', origem: 'adiantamento', destino: 'gerais', categoria: 'Alimentação', st: 'aguardando', origemLanc: 'motorista' }),
  item({ id: 'de_testePedagio0001', tipo: 'desp', numero: 3, tipoDesp: 'pedagio', valor: 45, data: hoje, hora: '08:30', motoristaId: 'mt_testeA', veiculoId: 'l_cam1', viagemId: viagem.id, avulsa: false, forma: 'Cartão', origem: 'empresa', destino: 'gerais', categoria: '', st: 'aguardando', origemLanc: 'motorista' }),
  item({ id: 'de_testeBorracha001', tipo: 'desp', numero: 4, tipoDesp: 'manutencao', valor: 80, data: hoje, hora: '15:40', motoristaId: 'mt_testeA', veiculoId: 'l_cam1', viagemId: viagem.id, avulsa: false, local: 'Borracharia Teste', destino: 'gerais', categoria: 'Manutenção', st: 'aguardando', origemLanc: 'motorista' }),
  item({ id: 'de_testeOutroMot001', tipo: 'desp', numero: 5, tipoDesp: 'alimentacao', valor: 30, data: hoje, hora: '11:00', motoristaId: 'mt_testeB', veiculoId: 'l_cam2', viagemId: '', avulsa: true, justificativa: 'Almoço antes de sair', destino: 'gerais', categoria: 'Alimentação', st: 'aguardando', origemLanc: 'motorista', criadoPor: 'u_motB' })];
const grupos = {};
[viagem, ...desp].forEach((r) => { const k = chave(r.data, r.id); (grupos[k] = grupos[k] || { chave: k, items: {} }).items[r.id] = r; });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono Teste', papel: 'admin', ativo: true }],
  ['acesso', 'u_aprov', { id: 'u_aprov', nome: 'Aprovador Teste', papel: 'gerente', ativo: true }],
  ['locais', 'l_cam1', { id: 'l_cam1', setor: 'combustivel', nome: 'Caminhão Teste 01', tipo: 'Caminhão', identificacao: 'TST1A11', controleUso: 'Hodômetro (km)', situacao: 'Ativo', setorTrabalho: 'Entrega' }],
  ['locais', 'l_cam2', { id: 'l_cam2', setor: 'combustivel', nome: 'Caminhão Teste 02', tipo: 'Caminhão', identificacao: 'TST2B22', controleUso: 'Hodômetro (km)', situacao: 'Ativo', setorTrabalho: 'Entrega' }],
  ['despEntCad', 'cfg', { id: 'cfg', tipo: 'cfg', aprovadores: [], regras: { avulsaJustificativa: true } }],
  ['despEntCad', 'mt_testeA', { id: 'mt_testeA', tipo: 'motorista', nome: 'Motorista Teste A', situacao: 'Ativo', veiculos: ['l_cam1'] }],
  ['despEntCad', 'mt_testeB', { id: 'mt_testeB', tipo: 'motorista', nome: 'Motorista Teste B', situacao: 'Ativo', veiculos: ['l_cam2'] }],
  ...Object.values(grupos).map((g) => ['despEnt', g.chave, g])];

const TIPOS_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TIPOS_MIME[(p.match(/\.[a-z]+$/) || [''])[0]] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0, total = 0;
const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  /* ======================= Parte 1: escritório ======================= */
  console.log('Despesas de entrega · escritório (programa real, banco simulado)');
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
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
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ((document.querySelector('.veu .modal') || {}).textContent || '—').slice(0, 200)); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      janela: async () => { await T.esperar(() => document.querySelector('.veu .modal')); return document.querySelector('.veu .modal'); },
      ok: async () => { const b = document.querySelector('.veu .modal [data-ok]'); b.click(); await T.esperar(() => !document.querySelector('.veu .modal') || !b.isConnected, 10000); await T.dorme(150); },
      campo: (id, v) => { const el = document.querySelector('.veu .modal #' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(350); },
      ir: async (h, sel) => { location.hash = h; await T.esperar(() => document.querySelector(sel || '#svCorpo .de-sub')); await T.dorme(150); },
      D: (id) => T.banco('despEnt').find((x) => x.id === id),
      fin: () => T.banco('fin').filter((x) => x.tipo === 'titulo'),
      /* V348: lançamento do escritório pela janela padrão (#/deDesp/novo) */
      lancar: async (c) => { DESP_ENTREGA_V177.lancarEscritorio({}); await T.esperar(() => document.querySelector('#camada #frm [data-k="tipoDesp"]')); await T.dorme(150);
        Object.entries(c).forEach(([k, v]) => { const el = document.querySelector('#camada [data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
        await T.dorme(750); document.querySelector('#camada [data-acao="salvar"]').click(); await T.esperar(() => !document.querySelector('#camada #frm'), 10000); await T.dorme(500); await T.sincronizado(); },
    };
  });
  const foto = async (nome) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, nome), fullPage: true }); };

  /* 0. o módulo aparece à vista no início do Setor de Combustível (cartão em Módulos) e no menu Módulos */
  const p0 = await page.evaluate(async () => { location.hash = '#/setor-combustivel'; await T.dorme(1200);
    const vis = [...document.querySelectorAll('a[href="#/despEnt"]')].filter((a) => (a.offsetWidth || a.offsetHeight) && /Despesas de entrega/.test(a.textContent)).length;
    const b = [...document.querySelectorAll('button,a')].find((x) => /Módulos/.test(x.textContent) && x.offsetWidth); if (b) b.click(); await T.dorme(500);
    const mega = /Despesas de entrega/.test((document.querySelector('.c2-mega') || {}).innerText || ''); document.body.click(); await T.dorme(200); return { vis, mega }; });
  ok(p0.vis >= 1 && p0.mega, `início do Setor de Combustível mostra "Despesas de entrega" à vista (${p0.vis}) e no menu Módulos`);
  /* 1. painel */
  const p1 = await page.evaluate(async () => {
    await T.ir('#/despEnt', '.de-hero');
    const t = document.querySelector('#svCorpo').innerText;
    return { aguard: document.querySelectorAll('#svCorpo .de-conf, #svCorpo [data-ap], #svCorpo .de-ap').length, sem: /5 despesas não foram ao Financeiro/.test(t), aba: [...document.querySelectorAll('.sv-abas a')].some((a) => /Despesas de entrega/.test(a.textContent)),
      pend: window.LEMBRETES_V61().filter((x) => x.mod === 'despEnt').map((x) => x.titulo + ' ' + x.det).join(' | '), kpi: [...document.querySelectorAll('.de-hero .kpi .v')].map((x) => x.textContent), menu: [...document.querySelectorAll('a[href="#/despEnt"]')].some((a) => /Despesas de entrega/.test(a.textContent)) };
  });
  ok(p1.aguard === 0 && p1.sem, 'painel sem conferência e sem botão Aprovar; o que ficou da versão antiga aparece como "não foram ao Financeiro"');
  ok(p1.aba && p1.menu, 'Despesas de entrega na barra do Setor de Combustível e no menu do setor');
  ok(/2 tipos sem categoria no Financeiro/.test(p1.pend) && /Pedágio, Hospedagem/.test(p1.pend) && /5 despesas de entrega não foram ao Financeiro/.test(p1.pend) && !/confer/i.test(p1.pend), 'botão PENDÊNCIAS: 5 fora do Financeiro e pedágio e hospedagem sem categoria (para o administrador)');
  ok(/^R\$\s1\.095,00$/.test(p1.kpi[0]) && /^R\$\s850,00$/.test(p1.kpi[2]), `indicadores do dia: despesas ${p1.kpi[0]}, combustível ${p1.kpi[2]}`);
  await foto('desp-01-painel.png');

  /* 2. enviar o diesel (dinheiro do motorista): vira UM compromisso no Financeiro, categoria Combustível para entrega */
  const p2 = await page.evaluate(async () => {
    await DESP_ENTREGA_V177.reenviar('de_testeDiesel00001'); await T.sincronizado();
    const d = T.D('de_testeDiesel00001'); const t = T.fin().find((x) => x.id === 'ft_de_testeDiesel00001');
    return { st: d.st, fin: d.fin && d.fin.id, t: t && { cat: t.categoria, mod: t.moduloFin, set: t.setorOrigem, v: t.valor, desp: t.despEntId, benef: t.beneficiarioNome || t.beneficiario, mot: t.motorista, anexo: !!(t.anexo && t.anexo.id) },
      n: T.fin().length, sit: DESP_ENTREGA_V177.situ(DESP_ENTREGA_V177 && DATA.deLanc.find((x) => x.id === 'de_testeDiesel00001')).t, hist: (d.hist || []).map((h) => h.acao).join(' > '),
      central: window.CPG_FIN ? CPG_FIN.moduloDe(FINANCEIRO_SETOR.obrigacoes().find((o) => o.ref === 't:ft_de_testeDiesel00001')) : '' };
  });
  ok(p2.st === 'aprovado' && p2.fin === 'ft_de_testeDiesel00001', 'diesel enviado e ligado ao compromisso de código fixo ft_<lançamento>');
  ok(p2.t && p2.t.cat === 'Combustível para entrega' && p2.t.mod === 'comb' && p2.t.set === 'Setor de Combustível' && p2.t.v === 850 && p2.t.desp === 'de_testeDiesel00001', `classificação automática: ${p2.t && p2.t.cat} · módulo ${p2.t && p2.t.mod} · ${p2.t && p2.t.v}`);
  ok(p2.t && p2.t.benef === 'Motorista Teste A' && p2.t.mot === 'Motorista Teste A' && p2.t.anexo, 'reembolso ao motorista, com o nome dele e a foto do comprovante no compromisso');
  ok(p2.central === 'comb', `na Central de Pagamentos o abastecimento cai em Combustível (${p2.central})`);
  ok(/liberou o lançamento > enviou ao Financeiro/.test(p2.hist) && !/aprov/.test(p2.hist) && p2.sit === 'A pagar', `histórico sem aprovação e situação "${p2.sit}"`);

  /* 3. reenviar não duplica */
  const p3 = await page.evaluate(async () => { const n0 = T.fin().length; await DESP_ENTREGA_V177.reenviar('de_testeDiesel00001'); await DESP_ENTREGA_V177.enviarFin(DATA.deLanc.find((x) => x.id === 'de_testeDiesel00001')); await T.sincronizado(); return { n0, n1: T.fin().length }; });
  ok(p3.n1 === p3.n0, `reenviar ao Financeiro não duplica (${p3.n0} → ${p3.n1} compromisso)`);

  /* 4. alimentação paga com o adiantamento: sem conta a pagar nova */
  const p4 = await page.evaluate(async () => {
    const n0 = T.fin().length; await DESP_ENTREGA_V177.reenviar('de_testeAlimento001'); await T.sincronizado();
    const d = DATA.deLanc.find((x) => x.id === 'de_testeAlimento001'); return { st: d.st, sit: DESP_ENTREGA_V177.situ(d).t, n: T.fin().length - n0, cat: d.categoria };
  });
  ok(p4.st === 'aprovado' && p4.n === 0 && /adiantamento/.test(p4.sit), `alimentação paga com o adiantamento: "${p4.sit}", nenhum compromisso novo`);

  /* 5. pedágio sem categoria: vira pendência; o administrador configura; enviar cria o compromisso */
  const p5 = await page.evaluate(async () => {
    await DESP_ENTREGA_V177.reenviar('de_testePedagio0001'); await T.sincronizado();
    const aviso = /não foi ao Financeiro: a categoria/.test(document.body.innerText);
    const a = DESP_ENTREGA_V177.situ(DATA.deLanc.find((x) => x.id === 'de_testePedagio0001')).t; const n0 = T.fin().length;
    await T.ir('#/deCfg', '.de-mapa'); const pendCfg = /2 tipos sem categoria válida/i.test(document.querySelector('#svCorpo').innerText) && document.querySelectorAll('.de-mapa .tag.at').length === 2;
    const s = document.querySelector('[data-mc="pedagio"]'); s.value = 'Fretes'; document.querySelector('.de-smapa').click(); await T.sincronizado();
    const cfg = T.banco('despEntCad').find((x) => x.id === 'cfg');
    await DESP_ENTREGA_V177.reenviar('de_testePedagio0001'); await T.sincronizado();
    const t = T.fin().find((x) => x.id === 'ft_de_testePedagio0001');
    return { aviso, a, pendCfg, mapa: cfg.mapa && cfg.mapa.pedagio, t: t && { cat: t.categoria, mod: t.moduloFin, benef: t.beneficiarioNome || t.beneficiario }, n: T.fin().length - n0, itemCat: T.D('de_testePedagio0001').categoria };
  });
  ok(p5.aviso && /Falta a categoria/.test(p5.a), `pedágio sem categoria fica como pendência ("${p5.a}") e nada é criado no Financeiro`);
  ok(p5.pendCfg, 'Configurações mostra os 2 tipos pendentes (sempre à vista, com a marca "pendente")');
  ok(p5.mapa && p5.mapa.categoria === 'Fretes' && p5.mapa.destino === 'gerais', 'administrador configurou a categoria do pedágio (Configurações › Classificação financeira)');
  ok(p5.t && p5.t.cat === 'Fretes' && p5.t.mod === 'gerais' && p5.n === 1, `depois de configurar, "Enviar ao Financeiro" criou o compromisso em Despesas gerais (${p5.t && p5.t.cat})`);
  ok(p5.itemCat === '', 'o lançamento guarda a categoria que recebeu (vazia): o mapeamento novo não reescreve o histórico');

  /* 6. borracharia: não disseram como foi pago: "Enviar ao Financeiro" abre a correção; conta da empresa, a pagar depois */
  const p6 = await page.evaluate(async () => {
    DESP_ENTREGA_V177.reenviar('de_testeBorracha001'); await T.janela(); await T.dorme(750);
    document.querySelector('.veu .modal [data-ok]').click(); await T.dorme(300); T.campo('crM', 'Dizer como foi pago');
    document.querySelector('.veu .modal [data-ok]').click(); await T.dorme(300); const exige = !!document.querySelector('.veu .modal') && /de onde saiu o dinheiro/i.test(document.body.innerText); await T.dorme(700);
    T.campo('crOr', 'empresa'); T.campo('crFo', 'Faturado'); T.campo('crPg', 'nao'); const vis = !document.querySelector('#crVn').closest('.cmp').hidden; T.campo('crVn', '2099-12-31'); await T.ok(); await T.sincronizado();
    const t = T.fin().find((x) => x.id === 'ft_de_testeBorracha001');
    return { exige, vis, st2: T.D('de_testeBorracha001').st, t: t && { cat: t.categoria, venc: t.vencimento, benef: t.beneficiarioNome || t.beneficiario, mod: t.moduloFin, pg: t.pagamentos.length } };
  });
  ok(p6.exige && p6.vis, 'sem dizer de onde saiu o dinheiro não salva; "pagar depois" pede até quando');
  ok(p6.st2 === 'aprovado' && p6.t && p6.t.cat === 'Manutenção' && p6.t.venc === '2099-12-31' && p6.t.benef === 'Borracharia Teste' && p6.t.mod === 'gerais' && p6.t.pg === 0, `corrigido e enviado: conta da empresa para "${p6.t && p6.t.benef}", vence ${p6.t && p6.t.venc}`);

  /* 7. cancelar o do outro motorista (no lugar de rejeitar) */
  const p7 = await page.evaluate(async () => { DESP_ENTREGA_V177.cancelar('de_testeOutroMot001'); await T.janela(); await T.dorme(750); T.campo('ccM', 'Despesa não autorizada'); await T.ok(); await T.sincronizado();
    const d = T.D('de_testeOutroMot001'); return { st: d.st, motivo: d.cancel && d.cancel.motivo, fin: T.fin().some((x) => x.despEntId === 'de_testeOutroMot001') }; });
  ok(p7.st === 'cancelado' && p7.motivo === 'Despesa não autorizada' && !p7.fin, 'cancelar guarda o motivo e não vai ao Financeiro');

  /* 8. custo da viagem: exemplo do projeto 850 + 90 + 45 + 80 = 1.065, sem duplicar o que foi ao Financeiro */
  const p8 = await page.evaluate(async () => {
    const v = DATA.deViag.find((x) => x.id === 'vg_testeViagem0001'); const c = DESP_ENTREGA_V177.contasViagem(v);
    await T.ir('#/deViag/vg_testeViagem0001', '.de-tot'); const tela = document.querySelector('.de-tot').innerText;
    const D = DESP_ENTREGA_V177.relViagem('vg_testeViagem0001');
    return { total: c.total, comb: c.comb, outras: c.outras, porTipo: c.porTipo, tela, secoes: D.blocos.filter((b) => b.tipo === 'secao').map((b) => b.titulo), foot: (D.blocos.find((b) => b.titulo === 'Custo por categoria') || {}).tabela.foot };
  });
  ok(p8.total === 1065 && p8.comb === 850 && p8.outras === 215, `custo total gerencial da viagem R$ ${p8.total} (combustível ${p8.comb} + outras ${p8.outras})`);
  ok(p8.porTipo.alimentacao === 90 && p8.porTipo.pedagio === 45 && p8.porTipo.manutencao === 80, 'alimentação lançada em Despesas pagas gerais continua no custo da viagem');
  ok(/R\$\s1\.065,00/.test(p8.tela) && p8.foot && /^R\$\s1\.065,00$/.test(p8.foot[2]), 'tela e relatório da viagem mostram R$ 1.065,00 (Dados · Despesas · Custo por categoria)');
  await foto('desp-02-viagem.png');

  /* 9. Controladoria: conta cada despesa aprovada uma vez, pela data do gasto; o compromisso gerado não entra de novo */
  const p9 = await page.evaluate(() => {
    const R = CONTROLADORIA.setoresMes(hoje().slice(0, 7)); const det = (k) => (R.det[k] || []).filter((x) => /Despesas de entrega/.test(x.o)).map((x) => x.v);
    const fin = Object.values(R.det).flat().filter((x) => x.o === 'Setor Financeiro' && /Despesa de entrega/.test(x.t)).length;
    return { fretes: det('fretes'), cif: det('cifOutros'), frota: det('frotaPecas'), fin };
  });
  ok(p9.fretes.slice().sort((a, b) => a - b).join(',') === '45,850' && p9.cif.join(',') === '90' && p9.frota.join(',') === '80' && p9.fin === 0,
    `Controladoria: fretes ${p9.fretes.join('+')}, alimentação ${p9.cif.join('')}, peças da frota ${p9.frota.join('')}; compromissos do Financeiro não contados de novo (${p9.fin})`);

  /* 10. adiantamento (movimentação própria) e acerto: recebido 500, aceitas 90 (alimentação), devolver 410 */
  const p10 = await page.evaluate(async () => {
    await T.ir('#/deCfg', '.de-mapa'); document.querySelector('[data-mca]').value = 'Outras despesas'; document.querySelector('.de-smapa').click(); await T.sincronizado();
    DESP_ENTREGA_V177.registrarAdiant('vg_testeViagem0001'); await T.janela(); T.campo('adV', '500,00'); await T.ok(); await T.sincronizado();
    const t = T.fin().find((x) => x.id === 'fa_vg_testeViagem0001');
    const R = CONTROLADORIA.setoresMes(hoje().slice(0, 7)); const contou = Object.values(R.det).flat().some((x) => /Adiantamento de viagem/.test(x.t || ''));
    DESP_ENTREGA_V177.fazerAcerto('vg_testeViagem0001'); await T.janela(); const txt = document.querySelector('.veu .modal').innerText; await T.ok(); await T.sincronizado();
    const v = T.D('vg_testeViagem0001');
    return { t: t && { v: t.valor, mod: t.moduloFin, cat: t.categoria, adt: t.despEntAdiant }, contou, txt, ac: v.acerto, st: v.st };
  });
  ok(p10.t && p10.t.v === 500 && p10.t.mod === 'outros' && p10.t.adt === 'vg_testeViagem0001', 'adiantamento vira compromisso a pagar ao motorista (Outros pagamentos), não despesa');
  ok(!p10.contou, 'o adiantamento não entra como despesa na Controladoria');
  ok(/500,00/.test(p10.txt) && /90,00/.test(p10.txt) && /Saldo a devolver/i.test(p10.txt) && /410,00/.test(p10.txt), 'acerto mostra recebido R$ 500, aceitas R$ 90 e saldo a devolver R$ 410');
  ok(p10.ac && p10.ac.recebido === 500 && p10.ac.aceitas === 90 && p10.ac.saldo === 410 && p10.ac.devolucao && p10.ac.devolucao.valor === 410 && p10.st === 'concluida', 'acerto gravado na viagem (devolução de R$ 410) e a viagem fica concluída');

  /* 11. correção por quem aprova: antes e depois no histórico; o compromisso acompanha */
  const p11 = await page.evaluate(async () => {
    DESP_ENTREGA_V177.corrigir('de_testeDiesel00001'); await T.janela(); T.campo('crV', '800,00'); T.campo('crM', 'Valor certo do cupom'); await T.ok(); await T.sincronizado();
    const d = T.D('de_testeDiesel00001'); const h = d.hist.find((x) => x.acao === 'corrigiu'); const t = T.fin().find((x) => x.id === 'ft_de_testeDiesel00001');
    return { v: d.valor, antes: h && h.antes && h.antes.valor, motivo: h && h.motivo, tv: t && t.valor };
  });
  ok(p11.v === 800 && p11.antes === 850 && p11.motivo === 'Valor certo do cupom' && p11.tv === 800, 'correção do aprovado: R$ 850 → R$ 800, o antes fica no histórico e o Financeiro acompanha');

  /* 12. cancelar: o lançamento fica, o compromisso do Financeiro é cancelado (sem pagamento) */
  const p12 = await page.evaluate(async () => {
    DESP_ENTREGA_V177.cancelar('de_testePedagio0001'); await T.janela(); T.campo('ccM', 'Lançado em dobro'); await T.ok(); await T.sincronizado();
    const d = T.D('de_testePedagio0001'); const t = T.fin().find((x) => x.id === 'ft_de_testePedagio0001'); return { st: d && d.st, existe: !!d, canc: !!(t && t.cancelado) };
  });
  ok(p12.existe && p12.st === 'cancelado' && p12.canc, 'cancelar não apaga: lançamento cancelado e compromisso do Financeiro cancelado junto');

  /* 13. lançamento pelo escritório, com número e situação */
  const p13 = await page.evaluate(async () => {
    await T.lancar({ tipoDesp: 'hospedagem', motoristaNome: 'motorista teste b', valor: '120,00', obs: 'Pernoite na estrada' });
    const d = T.banco('despEnt').find((x) => x.tipo === 'desp' && x.origemLanc === 'escritorio'); return d && { st: d.st, pg: d.pagoNaHora, n: d.numero, cat: d.categoria, dest: d.destino, v: d.valor };
  });
  ok(p13 && p13.st === 'aprovado' && p13.pg === true && p13.n === 6 && p13.dest === 'gerais' && p13.v === 120, `lançamento do escritório nº ${p13 && p13.n}: já entra valendo e já pago`);

  /* 14. apagar é recusado no programa (o banco também recusa) */
  const p14 = await page.evaluate(async () => { try { await apagar('despEnt', DATA.deLanc[0]); return 'apagou'; } catch (e) { return e.clMsg || e.message; } });
  ok(/não são apagados/.test(p14), 'apagar lançamento é recusado (use Cancelar)');

  /* 15. relatório do período e lista */
  const p15 = await page.evaluate(async () => {
    DESP_ENTREGA_V177.UI.de = ''; DESP_ENTREGA_V177.UI.ate = '';
    const D = DESP_ENTREGA_V177.relPeriodo(); await T.ir('#/deLanc', '.de-tot'); const linhas = document.querySelectorAll('#svCorpo tr[data-de]').length;
    return { secoes: D.blocos.filter((b) => b.tipo === 'secao').map((b) => b.titulo), linhas, ind: (D.blocos.find((b) => b.tipo === 'indicadores') || {}).itens };
  });
  ok(p15.secoes.length === 6 && /combustível separado/.test(p15.secoes[0]) && p15.linhas === 6, `relatório do período: ${p15.secoes.join(' · ')}`);
  await foto('desp-03-lancamentos.png');

  /* 16. detalhe, configurações e celular (tela estreita) sem erro */
  const p16 = await page.evaluate(async () => {
    await T.ir('#/deLanc/de_testeDiesel00001', '.de-hist'); const det = document.querySelector('#svCorpo').innerText;
    await T.ir('#/deCfg', '.de-mapa'); const cfg = document.querySelector('#svCorpo').innerText;
    return { det: /Despesa nº 1/.test(det) && /Corrigiu/.test(det) && /Antes: Valor R\$\s850,00/.test(det), cfg: /Motoristas/.test(cfg) && /Endereço do aplicativo do motorista/.test(cfg) && /motorista\.html/.test(document.querySelector('#svCorpo').textContent) && /Quem corrige e cancela/.test(cfg) && !/Quem confere/.test(cfg) && /Regras do lançamento/.test(cfg) && /Classificação financeira/.test(cfg) };
  });
  ok(p16.det, 'detalhe do lançamento com o histórico e o valor de antes');
  ok(p16.cfg, 'Configurações: motoristas, acesso pelo celular, caminhões, classificação, regras e quem corrige');
  await foto('desp-04-config.png');

  /* 17. quem corrige e cancela: cada pessoa mexe no que ela lançou; o resto, só quem a configuração escolhe; todos veem tudo */
  const p17 = await page.evaluate(async () => {
    const r = {}; const eu0 = { i: APP.isOwner, u: APP.uid, p: APP.papel };
    const como = (uid) => { APP.isOwner = !uid; APP.uid = uid || eu0.u; APP.papel = uid ? 'gerente' : eu0.p; };
    const lancar = async (tipo, valor, extra) => { await T.lancar({ tipoDesp: tipo, motoristaNome: 'MOTORISTA TESTE B', ...(extra || {}), valor }); };
    await lancar('combustivel', '33,00', { litros: '5' }); como('u_aprov'); await lancar('alimentacao', '22,00'); como(null);
    const id = (tipo, v) => (T.banco('despEnt').find((x) => x.tipo === 'desp' && x.tipoDesp === tipo && x.valor === v && x.origemLanc === 'escritorio') || {}).id;
    const IDC = id('combustivel', 33), IDA = id('alimentacao', 22), IDH = id('hospedagem', 120);
    r.ids = !!(IDC && IDA && IDH);
    const botoes = async () => { const out = []; for (const x of [IDC, IDA, IDH]) { await T.ir('#/deLanc/' + x, '.de-hist'); if (document.querySelector('.de-cr') && document.querySelector('.de-cc')) out.push(x); } return out; };
    const regra = async (valor) => { await T.ir('#/deCfg', '.de-mapa'); const s = document.querySelector('[data-esc="u_aprov"]'); r.opcoes = s ? [...s.options].map((o) => o.value).join('|') : ''; s.value = valor; document.querySelector('.de-saprov').click(); await T.sincronizado(); return (T.banco('despEntCad').find((x) => x.id === 'cfg').confere || {}).u_aprov || ''; };
    r.admin = await botoes(); como('u_aprov'); r.nada = await botoes();
    DESP_ENTREGA_V177.corrigir(IDH); await T.dorme(300); r.nega = /foi lançada por outra pessoa/.test(document.body.innerText) && !document.querySelector('.veu .modal');
    como(null); r.salvou = await regra('comb'); como('u_aprov'); r.comb = await botoes();
    como(null); r.salvou2 = await regra('geral'); como('u_aprov'); r.geral = await botoes();
    r.veTudo = await (async () => { await T.ir('#/deLanc', '.de-tot'); return document.querySelectorAll('#svCorpo tr[data-de]').length; })();
    como(null); r.salvou3 = await regra('tudo'); como('u_aprov'); r.tudo = await botoes();
    como(null); await regra(''); r.limpo = !(T.banco('despEntCad').find((x) => x.id === 'cfg').confere || {}).u_aprov;
    await T.ir('#/deCfg', '.de-mapa'); document.querySelector('.de-ssug').click(); await T.dorme(300); r.sug = /Não achei o Arthur nem o Gustavo/.test(document.body.innerText);
    Object.assign(r, { IDC, IDA, IDH }); APP.isOwner = eu0.i; APP.uid = eu0.u; APP.papel = eu0.p; return r;
  });
  ok(p17.ids && p17.admin.length === 3, 'administrador corrige e cancela tudo');
  ok(p17.nada.join() === p17.IDA && p17.nega, 'quem não está na configuração mexe só no que lançou; o de outra pessoa é recusado com mensagem clara');
  ok(p17.opcoes === '|comb|geral|tudo' && p17.salvou === 'comb', `Configurações › Quem corrige e cancela: opções (${p17.opcoes}) e a escolha fica guardada ("${p17.salvou}")`);
  ok(p17.comb.length === 2 && p17.comb.includes(p17.IDC) && p17.comb.includes(p17.IDA), 'responsável do combustível: o combustível de todos e o que ele lançou');
  ok(p17.salvou2 === 'geral' && p17.geral.length === 2 && !p17.geral.includes(p17.IDC), 'financeiro: tudo o que não é combustível');
  ok(p17.veTudo >= 8, `quem só mexe em uma parte continua vendo todas as despesas (${p17.veTudo} linhas)`);
  ok(p17.salvou3 === 'tudo' && p17.tudo.length === 3, 'quem está em "tudo" mexe no combustível e no resto');
  ok(p17.limpo, 'voltar a "Só o que ela mesma lançou" tira a pessoa da lista');
  ok(p17.sug, 'sugestão (Arthur e Gustavo): sem eles na lista de usuários, avisa em vez de inventar');

  /* 18. carga pelo escritório: só os tijolos. V353: os paletes saíram da entrega (ficam no Setor de Paletes) */
  const p18 = await page.evaluate(async () => {
    const r = {}; const modal = () => document.querySelector('.veu .modal');
    const TL = [], t0 = window.toast; window.toast = function (m) { TL.push(String(m)); return t0.apply(this, arguments); };
    /* o programa ignora um segundo clique no mesmo botão em menos de 0,7 s (proteção contra gravar duas vezes) */
    const tentar = async () => { await T.dorme(750); const n = TL.length; modal().querySelector('[data-ok]').click(); await T.dorme(400); return modal() ? TL.slice(n).join(' | ') : null; };
    const confirmar = async () => { await T.dorme(750); await T.ok(); await T.sincronizado(); };
    const VG = (dest) => T.banco('despEnt').find((x) => x.tipo === 'viagem' && x.destino === dest);
    try {
      DESP_ENTREGA_V177.editarViagem(null); await T.janela();
      r.semCampo = !modal().querySelector('#vgPa,#vgPv') && !/palete/i.test(modal().innerText);
      T.campo('vgM', 'mt_testeB'); T.campo('vgDe', 'Cliente Tijolos'); T.campo('vgUn', 'mil'); T.campo('vgQ', '0');
      r.recusaTij = /Confira a quantidade de tijolos/.test(await tentar() || '');
      T.campo('vgQ', '8,5'); await confirmar();
      const v = VG('Cliente Tijolos'); r.criou = !!v && v.st === 'planejada' && JSON.stringify(v.carga) === JSON.stringify({ semCarga: false, tijolos: 8500 });
      DESP_ENTREGA_V177.editarViagem(v.id); await T.janela(); r.volta = modal().querySelector('#vgQ').value === '8,5' && !/palete/i.test(modal().innerText); await confirmar();
      DESP_ENTREGA_V177.mudarViagem(v.id, 'concluir'); await T.janela(); r.pede = !!modal().querySelector('#cvK') && !/palete/i.test(modal().innerText); await confirmar();
      const v2 = VG('Cliente Tijolos'); r.concluiu = v2.st === 'concluida' && v2.carga.tijolos === 8500;
      await T.ir('#/deViag/' + v.id, '.de-tot'); r.tela = document.querySelector('#svCorpo').innerText;
      await T.ir('#/deViag', '.de-tot'); r.lista = document.querySelector('#svCorpo').innerText;
      await T.ir('#/despEnt', '.de-hero'); r.kpis = document.querySelectorAll('.de-hero .kpi').length; r.painel = document.querySelector('#svCorpo').innerText;
      r.pend = window.LEMBRETES_V61().filter((x) => x.mod === 'despEnt').map((x) => x.titulo).join(' | ');
      /* viagem sem carga */
      DESP_ENTREGA_V177.editarViagem(null); await T.janela(); T.campo('vgM', 'mt_testeB'); T.campo('vgDe', 'Buscar peça');
      const ck = modal().querySelector('#vgSem'); ck.checked = true; ck.dispatchEvent(new Event('change', { bubbles: true })); await confirmar();
      const s = VG('Buscar peça'); r.sem = !!s && !!s.carga && s.carga.semCarga === true && s.carga.tijolos === 0 && !('paletes' in s.carga);
      DESP_ENTREGA_V177.mudarViagem(s.id, 'concluir'); await T.janela(); await confirmar();
      r.semFim = VG('Buscar peça').st === 'concluida';
    } finally { window.toast = t0; }
    return r;
  });
  ok(p18.semCampo && p18.recusaTij, 'viagem pelo escritório: não tem campo de paletes, e tijolos zerados são recusados');
  ok(p18.criou && p18.volta, 'viagem nova: 8,5 milheiros viram 8.500 tijolos, só com os tijolos guardados; ao editar, o número volta certo');
  ok(p18.pede && p18.concluiu, 'concluir a viagem pede só o km e guarda a carga de saída');
  ok(/8\.500 tijolos/.test(p18.tela) && /8\.500 tijolos/.test(p18.lista) && p18.kpis === 7, 'a viagem e a lista mostram os tijolos levados; painel com 7 indicadores');
  ok(![p18.tela, p18.lista, p18.painel, p18.pend].some((x) => /palete/i.test(x)), 'nenhuma tela, indicador ou pendência da entrega fala de paletes');
  ok(p18.sem && p18.semFim, 'viagem sem carga: guarda zero tijolos e conclui normalmente');

  /* 19. motorista novo numa tela só: nome, caminhão, usuário e senha, e pronto */
  const p19 = await page.evaluate(async () => {
    const r = {}; const modal = () => document.querySelector('.veu .modal');
    const TL = [], t0 = window.toast; window.toast = function (m) { TL.push(String(m)); return t0.apply(this, arguments); };
    const tentar = async () => { await T.dorme(750); const n = TL.length; modal().querySelector('[data-ok]').click(); await T.dorme(500); return modal() && !/Pronto:/.test(modal().innerText) ? TL.slice(n).join(' | ') || 'aberta' : null; };
    const fechar = () => { document.querySelectorAll('.veu').forEach((v) => v.remove()); };
    const api0 = window.JB_NUVEM_API; const pedidos = [];
    try {
      /* no Claude (sem o servidor de login): só nome e caminhão */
      DESP_ENTREGA_V177.editarMotorista(null); await T.janela();
      r.claudeSimples = !!modal().querySelector('#nmN') && !!modal().querySelector('#nmV') && !modal().querySelector('#nmS') && !modal().querySelector('[type=email]');
      T.campo('nmN', 'Motorista Teste C'); T.campo('nmV', modal().querySelector('#nmV').options[1].value);
      r.claudeSalvou = (await tentar()) === null; await T.sincronizado();
      const c = T.banco('despEntCad').find((x) => x.nome === 'Motorista Teste C'); r.claudeVeic = !!c && c.veiculos.length === 1 && !c.userId;
      /* no site, como administrador: o acesso nasce junto */
      window.JB_NUVEM_API = { auth: async (acao, b) => { pedidos.push({ acao, ...b }); if (b.usuario === 'ja.existe') { const e = new Error('Já existe um usuário com esse nome.'); e.code = 'usuario_existe'; throw e; } return { id: '00000000-0000-4000-8000-00000000d0' + String(pedidos.length).padStart(2, '0'), usuario: b.usuario, trocarSenha: true }; }, rpc: async (fn, args) => { if (fn === 'jb_desp_senha_definitiva') pedidos.push({ acao: fn, ...args }); return fn === 'jb_desp_senha_definitiva' ? { ok: true } : []; }, recuperar: async () => ({}) };
      DESP_ENTREGA_V177.editarMotorista(null); await T.janela();
      const nn = modal().querySelector('#nmN'); nn.value = 'José da Silva Neto'; nn.dispatchEvent(new Event('input', { bubbles: true }));
      r.sug = modal().querySelector('#nmU').value;
      T.campo('nmS', 'curta'); r.curta = /pelo menos 8/.test(await tentar() || '') && pedidos.length === 0;
      T.campo('nmU', 'ja.existe'); T.campo('nmS', 'caminhao2026');
      r.repetido = /Troque o usuário/.test(await tentar() || '') && !T.banco('despEntCad').some((x) => x.nome === 'José da Silva Neto');
      T.campo('nmU', 'jose.neto'); T.campo('nmV', modal().querySelector('#nmV').options[1].value);
      await tentar(); await T.sincronizado(); await T.dorme(300);
      const m = T.banco('despEntCad').find((x) => x.nome === 'José da Silva Neto');
      r.criou = !!m && !!m.userId && m.acesso && m.acesso.usuario === 'jose.neto' && m.veiculos.length === 1 && pedidos.some((x) => x.usuario === 'jose.neto' && x.senhaInicial === 'caminhao2026' && x.admin === false);
      const pr = modal(); r.pronto = !!pr && /Pronto: José da Silva Neto/.test(pr.innerText) && /jose\.neto/.test(pr.innerText) && /caminhao2026/.test(pr.innerText) && !!pr.querySelector('a[href^="https://wa.me/"]');
      r.definitiva = pedidos.some((x) => x.acao === 'jb_desp_senha_definitiva' && x.p_user === m.userId) && /entrar com este usuário e esta senha/.test(pr ? pr.innerText : '');
      fechar();
      await T.ir('#/deCfg', '.de-mapa'); r.semEmail = !/e-mail/i.test(document.querySelector('#svCorpo .bloco').innerText);
    } finally { window.toast = t0; window.JB_NUVEM_API = api0; fechar(); }
    return r;
  });
  ok(p19.claudeSimples && p19.claudeSalvou && p19.claudeVeic, 'no Claude: motorista novo só com nome e caminhão, sem e-mail');
  ok(p19.sug === 'jose.neto', `usuário preenchido sozinho pelo nome (${p19.sug})`);
  ok(p19.curta, 'senha curta é recusada antes de ir ao servidor');
  ok(p19.repetido, 'usuário que já existe: mensagem clara e nada fica salvo pela metade');
  ok(p19.criou, 'no site: nome, caminhão, usuário e senha criam o motorista e o acesso de uma vez');
  ok(p19.pronto, 'tela "Pronto" com endereço, usuário, senha e botão do WhatsApp');
  ok(p19.definitiva, 'a senha criada no escritório já vale: o motorista entra direto, sem senha provisória');
  ok(p19.semEmail, 'lista de motoristas sem nada de e-mail');
  await page.setViewportSize({ width: 390, height: 860 }); await page.evaluate(async () => { await T.ir('#/despEnt', '.de-hero'); }); await foto('desp-05-painel-celular.png');
  ok(erros.length === 0, 'sem erros de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
  await ctx.close();

  /* ======================= Parte 2: celular do motorista ======================= */
  console.log('Despesas de entrega · celular do motorista (nuvem/motorista.html, servidor imitado)');
  const supa = exigir.resolve('@supabase/supabase-js/dist/umd/supabase.js');
  const m = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
  const SB = 'https://kdsaslmlvjllgzbzsnxt.supabase.co';
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: '00000000-0000-4000-8000-00000000a001', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, session_id: '00000000-0000-4000-8000-00000000b001' }) + '.assinatura';
  const S = { pedir: [], redef: [], senha: 'SenhaTeste123', lancar: [], viagem: [], corrigir: [], uploads: [], quedaLancar: 1, desp: [], numero: 6, viagens: [{ id: 'vg_celViagem00000001', numero: 7, data: hoje, hora: '06:00', st: 'andamento', destino: 'Cidade Teste', veiculoId: 'l_cam1', kmIni: 1000, carga: { semCarga: false, tijolos: 8500, paletes: 20 } }] };   // paletes: viagem aberta antes da V353, tem de encerrar sem pedir nada
  const eu = () => ({ motorista: { id: 'mt_testeA', nome: 'Motorista Teste A' }, veiculos: [{ id: 'l_cam1', nome: 'Caminhão Teste 01', placa: 'TST1A11', modelo: 'Modelo Teste', tipo: 'Caminhão' }], viagens: S.viagens.filter((v) => ['planejada', 'andamento'].includes(v.st)),
    tema: { p: 'azulclaro', m: 'claro' }, regras: { exigirViagem: false, avulsaJustificativa: true, motoristaAbreViagem: true, ajustarData: true, fotoObrigatoria: false, pedirKm: true, exigirCarga: true, diasAtras: 7 }, hoje, hora: '10:00' });
  const resumo = (d) => ({ ...d, viagemNumero: d.viagemId ? 7 : undefined, viagemDestino: d.viagemId ? 'Cidade Teste' : undefined, veiculoNome: 'Caminhão Teste 01', veiculoPlaca: 'TST1A11', destino: ['combustivel', 'arla'].includes(d.tipoDesp) ? 'entregas' : 'gerais', categoria: ['combustivel', 'arla'].includes(d.tipoDesp) ? 'Combustível para entrega' : 'Alimentação' });
  await m.route('**/*', async (r) => {
    const u = r.request().url(), met = r.request().method();
    if (u.startsWith(base)) return r.continue();
    if (/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/.test(u)) return r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(supa, 'utf8') });
    if (!u.startsWith(SB)) return r.abort();
    let corpo = {}; try { corpo = JSON.parse(r.request().postData() || '{}'); } catch (e) { corpo = {}; }   /* o envio da foto não é JSON */
    const json = (o, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/functions/v1/jb-auth/login')) return corpo.usuario === 'teste.mota' && corpo.senha === S.senha ? json({ access_token: jwt, refresh_token: 'rt-teste', expires_at: Math.floor(Date.now() / 1000) + 3600, usuario: 'teste.mota', nome: 'Motorista Teste A', trocarSenha: false }) : json({ erro: 'credenciais', mensagem: 'Usuário ou senha incorretos.' }, 401);
    if (u.endsWith('/functions/v1/jb-recuperar/pedir')) { S.pedir.push(corpo); return json({ ok: true }); }
    if (u.endsWith('/functions/v1/jb-recuperar/redefinir')) {
      S.redef.push(corpo);
      if (corpo.codigo === 'B'.repeat(43)) return json({ erro: 'link_expirado', mensagem: 'Este link venceu. Peça um novo em “Esqueci minha senha”.' }, 400);
      if (corpo.codigo !== 'A'.repeat(43)) return json({ erro: 'link_invalido', mensagem: 'Este link não é válido.' }, 400);
      if (String(corpo.senhaNova).length < 8) return json({ erro: 'senha_curta', mensagem: 'A senha precisa ter pelo menos 8 caracteres.' }, 400);
      S.senha = corpo.senhaNova; return json({ ok: true, usuario: 'teste.mota' });
    }
    if (u.endsWith('/functions/v1/jb-teste/entrar')) {   /* link de teste: só o código combinado abre */
      (S.teste = S.teste || []).push(corpo);
      return corpo.codigo === 'C'.repeat(40) ? json({ access_token: jwt, refresh_token: 'rt-teste', expires_at: Math.floor(Date.now() / 1000) + 3600, usuario: 'teste.mota', nome: 'Motorista Teste A', trocarSenha: false, teste: true })
        : json({ erro: 'link', mensagem: 'Este link de teste não vale mais. Entre com usuário e senha ou peça um link novo.' }, 403);
    }
    if (u.endsWith('/functions/v1/jb-auth/logout')) return json({ ok: true });
    if (u.includes('/auth/v1/user')) return json({ id: '00000000-0000-4000-8000-00000000a001', aud: 'authenticated', role: 'authenticated', email: 'teste.mota@jbgestao.invalid' });
    if (u.includes('/rest/v1/rpc/jb_mot_eu')) return json(eu());
    if (u.includes('/rest/v1/rpc/jb_mot_lista')) return json({ despesas: S.desp.map(resumo).slice().reverse(), viagens: S.viagens, desde: hoje });
    if (u.includes('/rest/v1/rpc/jb_mot_lancar')) {
      const p = corpo.p; S.lancar.push(p.id);
      if (S.quedaLancar > 0) { S.quedaLancar--; return r.abort('internetdisconnected'); }   /* a conexão cai no primeiro envio */
      const ja = S.desp.find((d) => d.id === p.id); if (ja) return json({ ...resumo(ja), repetida: true });
      if (!(p.valor > 0)) return json({ code: '22023', message: 'Informe o valor da despesa (maior que zero).' }, 400);
      const d = { ...p, numero: ++S.numero, st: 'aprovado', pago: p.origem === 'adiantamento' ? 'adiantamento' : 'pago', podeCorrigir: true, criadoEm: new Date().toISOString() }; S.desp.push(d); return json({ ...resumo(d), repetida: false });
    }
    if (u.includes('/rest/v1/rpc/jb_mot_corrigir')) { const p = corpo.p; S.corrigir.push(p); const d = S.desp.find((x) => x.id === p.id); Object.assign(d, p.campos); return json(resumo(d)); }
    if (u.includes('/rest/v1/rpc/jb_mot_pedir_correcao')) { const d = S.desp.find((x) => x.id === corpo.p.id); d.pedidoCorrecao = { texto: corpo.p.texto, st: 'aberto' }; return json(resumo(d)); }
    if (u.includes('/rest/v1/rpc/jb_mot_viagem')) { const p = corpo.p; S.viagem.push(p); const v = S.viagens.find((x) => x.id === p.id); if (p.acao === 'encerrar' && v) { v.st = 'concluida'; v.kmFim = p.km; } else if (p.acao === 'iniciar' && !v) S.viagens.push({ id: p.id, numero: 8, data: hoje, st: 'andamento', destino: p.destino, veiculoId: 'l_cam1', kmIni: p.km, carga: p.carga }); return json(v || S.viagens[S.viagens.length - 1]); }
    if (/\/storage\/v1\/object\/anexos\//.test(u) && met === 'POST') { S.uploads.push(u.split('/').pop()); return json({ Key: 'anexos/' + u.split('/').pop(), Id: 'x' }); }
    if (/\/storage\/v1\/object\/sign\/anexos\//.test(u)) return json({ signedURL: '/object/sign/anexos/' + u.split('/').pop() + '?token=t' });
    if (/\/storage\/v1\/object\/sign\//.test(u) && met === 'GET') return r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    return json({ message: 'não previsto no teste: ' + u }, 404);
  });
  const c = await m.newPage(); const errC = [];
  c.on('pageerror', (e) => errC.push(String(e && e.message))); c.on('dialog', (d) => d.accept());
  const fotoC = async (nome) => { if (FOTOS) await c.screenshot({ path: join(FOTOS, nome), fullPage: false }); };
  await c.goto(base + '/dist/motorista.html');
  await c.waitForSelector('#eU');
  await fotoC('mot-01-entrada.png');
  /* esqueceu a senha: o escritório cria uma nova */
  ok(/Peça ao escritório uma senha nova/.test(await c.textContent('body')) && await c.locator('.esq').count() === 0, 'entrada: esqueceu a senha, pede ao escritório (sem e-mail)');
  /* link do e-mail: senha nova e já entra */
  await c.goto(base + '/dist/motorista.html#nova-senha=' + 'B'.repeat(43)); await c.waitForSelector('#nN');
  await c.fill('#nN', 'NovaSenha2026'); await c.fill('#nR', 'NovaSenha2026'); await c.click('button[type=submit]'); await c.waitForSelector('.msg:not([hidden])');
  ok(/venceu/.test(await c.textContent('.msg')) && await c.locator('.esq').count() === 1, 'link vencido: mensagem clara e botão para pedir outro');
  await c.goto(base + '/dist/motorista.html#nova-senha=' + 'A'.repeat(43)); await c.waitForSelector('#nN');
  await c.fill('#nN', 'NovaSenha2026'); await c.fill('#nR', 'outraCoisa123'); await c.click('button[type=submit]'); await c.waitForSelector('.msg:not([hidden])');
  ok(/não são iguais/.test(await c.textContent('.msg')) && S.redef.length === 1, 'senha nova diferente da repetição: nem chega ao servidor');
  await fotoC('mot-01c-nova-senha.png');
  await c.fill('#nR', 'NovaSenha2026'); await c.click('button[type=submit]'); await c.waitForSelector('.atalhos');
  ok(S.redef.length === 2 && S.redef[1].codigo === 'A'.repeat(43) && S.redef[1].senhaNova === 'NovaSenha2026' && S.senha === 'NovaSenha2026', 'link bom: troca a senha e entra direto no aplicativo');
  ok(await c.evaluate(() => !location.hash), 'o código do link some do endereço da página');
  await c.click('[data-acao="sair"]'); await c.waitForSelector('#eU'); S.senha = 'SenhaTeste123';
  /* link de teste: entra sem digitar senha, com a faixa MODO TESTE; link ruim volta para a entrada; sair apaga a marca */
  S.teste = [];
  await c.goto(base + '/dist/motorista.html#teste=' + 'D'.repeat(40)); await c.waitForSelector('.msg:not([hidden])');
  ok(/não vale mais/.test(await c.textContent('.msg')) && await c.locator('#eU').count() === 1 && await c.locator('#faixa-teste:not([hidden])').count() === 0 && await c.evaluate(() => !location.hash), 'link de teste inválido: volta para a entrada com mensagem clara, sem faixa e sem o código no endereço');
  await c.goto(base + '/dist/motorista.html#teste=' + 'C'.repeat(40)); await c.waitForSelector('.atalhos');
  ok(S.teste.length === 2 && S.teste[1].codigo === 'C'.repeat(40) && await c.locator('#faixa-teste:not([hidden])').count() === 1 && /MODO TESTE/.test(await c.textContent('#faixa-teste')), 'link de teste bom: entra direto, sem senha, e mostra a faixa MODO TESTE');
  ok(await c.evaluate(() => !location.hash && Object.keys(localStorage).filter((k) => /token|sess|teste/i.test(k)).length === 0), 'o código do link some do endereço e nada de teste vai para o localStorage');
  await fotoC('mot-01d-modo-teste.png');
  await c.click('[data-acao="sair"]'); await c.waitForSelector('#eU');
  ok(await c.locator('#faixa-teste:not([hidden])').count() === 0 && await c.evaluate(() => !sessionStorage.getItem('jb_mot_teste')), 'sair apaga a marca e a faixa de teste');
  await c.fill('#eU', 'teste.mota'); await c.fill('#eS', 'errada'); await c.click('button[type=submit]');
  await c.waitForSelector('.msg:not([hidden])'); const msgErro = await c.textContent('.msg');
  ok(/incorretos/.test(msgErro), 'senha errada: mensagem clara e continua na entrada' + (/incorretos/.test(msgErro) ? '' : ' (recebeu: "' + msgErro + '")'));
  await c.fill('#eS', 'SenhaTeste123'); await c.click('button[type=submit]');
  await c.waitForSelector('.atalhos');
  const ini = await c.evaluate(() => ({ t: document.body.innerText, nav: getComputedStyle(document.querySelector('.nav')).display, brasa: getComputedStyle(document.documentElement).getPropertyValue('--brasa').trim(), sess: !!sessionStorage.getItem('jb_mot_sessao'), local: Object.keys(localStorage).filter((k) => /token|sessao|senha/i.test(k)) }));
  ok(/Olá, Motorista/.test(ini.t) && /TST1A11/.test(ini.t) && /Viagem em andamento/i.test(ini.t) && /Viagem nº 7/.test(ini.t), 'início: nome, caminhão (placa) e viagem ativa');
  ok(/Abastecimento/.test(ini.t) && /Arla 32/.test(ini.t) && /Pedágio/.test(ini.t) && /Hospedagem/.test(ini.t) && /Troca de óleo/.test(ini.t), 'atalhos grandes para cada tipo de despesa');
  ok(ini.nav !== 'none' && /^#0[0-9A-F]{5}$/i.test(ini.brasa), `barra de baixo e cores do tema do sistema (destaque ${ini.brasa})`);
  ok(ini.sess && ini.local.length === 0, 'sessão só nesta aba (nada de senha ou token no localStorage)');
  await fotoC('mot-02-inicio.png');
  /* novo abastecimento: valor, litros e km → onde → pagamento → foto → conferir → enviar */
  await c.click('[data-acao="nova"][data-tipo="combustivel"]'); await c.waitForSelector('#fValor');
  await c.click('[data-acao="seguir"]'); await c.waitForSelector('.cmp.erro');
  ok(/Informe o valor/.test(await c.textContent('.cmp.erro .msg')), 'valor em branco: aviso junto ao campo');
  await c.click('#fValor'); await c.keyboard.type('45678'); const vtxt = await c.inputValue('#fValor');
  ok(vtxt === '456,78', `valor digitado só com números vira ${vtxt}`);
  await c.fill('#fValor', ''); await c.click('#fValor'); await c.keyboard.type('699'); await c.fill('#fLitros', '228,9'); await c.dispatchEvent('#fLitros', 'input'); await c.click('[data-acao="seguir"]'); await c.waitForSelector('.cmp.erro');
  ok(/é o preço do litro/.test(await c.textContent('.cmp.erro .msg')), 'R$ 6,99 para 228,9 litros: avisa que é o preço do litro');
  await c.fill('#fValor', ''); await c.click('#fValor'); await c.keyboard.type('45678');
  await c.fill('#fLitros', '76,5'); await c.fill('#fKm', '1250'); await c.dispatchEvent('#fLitros', 'input'); await c.dispatchEvent('#fKm', 'input');
  await fotoC('mot-03-valor.png');
  await c.click('[data-acao="seguir"]'); await c.waitForSelector('#fLocal');
  const viaSel = await c.getAttribute('[data-viagem-op="vg_celViagem00000001"]', 'aria-pressed');
  ok(viaSel === 'true', 'a viagem ativa já vem escolhida');
  await c.fill('#fLocal', 'Posto Teste'); await c.dispatchEvent('#fLocal', 'input');
  await c.click('[data-acao="seguir"]'); await c.waitForSelector('[data-origem]');
  ok(!/Não sei/.test(await c.textContent('main')) && await c.locator('[data-forma]').count() === 0, 'como foi pago: quatro respostas, sem "Não sei"');
  await c.click('[data-acao="seguir"]'); await c.waitForSelector('.cmp.erro'); ok(/Diga quem pagou/.test(await c.textContent('.cmp.erro .msg')), 'sem dizer quem pagou não segue');
  await c.click('[data-origem="conta"]'); ok(await c.locator('[data-forma]').count() === 0, '"Ficou na conta" não pergunta com o que pagou');
  await c.click('[data-origem="adiantamento"]'); await c.click('[data-acao="seguir"]'); await c.waitForSelector('.cmp.erro'); ok(/com o que foi pago/.test(await c.textContent('.cmp.erro .msg')), 'pago na hora: precisa dizer com o quê');
  await c.click('[data-forma="Dinheiro"]');
  await fotoC('mot-04-pagamento.png');
  await c.click('[data-acao="seguir"]'); await c.waitForSelector('[data-arquivo]', { state: 'attached' });
  /* foto do cupom pela galeria (arquivo de imagem): diminui e envia na hora */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await c.setInputFiles('input[data-arquivo]:not([capture])', { name: 'cupom.png', mimeType: 'image/png', buffer: png });
  await c.waitForFunction(() => /Foto pronta/.test(document.body.innerText), null, { timeout: 8000 });
  ok(S.uploads.length === 1 && /^[0-9a-f]{32}$/.test(S.uploads[0]), 'foto do comprovante enviada (código de 32 caracteres) com prévia');
  await fotoC('mot-05-conferir.png');
  /* envio: a conexão cai no primeiro; os dados ficam; o segundo vai com o MESMO código (não duplica) */
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.aviso.pe');
  const avisoRede = await c.textContent('.aviso.pe'); const rasc = await c.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('jb_mot_rascunho:')).length);
  ok(/Sem conexão/.test(avisoRede) && rasc === 1, 'sem conexão: avisa e o lançamento fica guardado neste celular');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.conf');
  const conf = await c.evaluate(() => document.body.innerText);
  ok(S.lancar.length === 2 && S.lancar[0] === S.lancar[1] && S.desp.length === 1, `reenviado com o mesmo código (${S.lancar.length} envios, ${S.desp.length} lançamento)`);
  ok(/Despesa registrada/.test(conf) && /nº 7/.test(conf) && /456,78/.test(conf) && /Combustível · Despesas com entregas/.test(conf) && /No adiantamento/.test(conf) && !/confer/i.test(conf) && /Viagem/.test(conf), 'confirmação: número, valor, categoria, viagem e situação');
  ok(S.desp[0].litros === 76.5 && S.desp[0].km === 1250 && S.desp[0].foto && S.desp[0].origem === 'adiantamento' && S.desp[0].viagemId === 'vg_celViagem00000001', 'enviado com litros, km, foto, de onde saiu o dinheiro e a viagem');
  const rasc2 = await c.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('jb_mot_rascunho:')).length);
  ok(rasc2 === 0, 'depois de enviar, o rascunho some do celular');
  await fotoC('mot-06-confirmacao.png');
  /* despesa sem viagem precisa de motivo */
  await c.click('[data-acao="nova"]'); await c.waitForSelector('[data-acao="tipo"]'); await c.click('[data-acao="tipo"][data-tipo="alimentacao"]');
  await c.click('#fValor'); await c.keyboard.type('2500'); await c.click('[data-acao="seguir"]'); await c.waitForSelector('#fLocal');
  await c.click('[data-viagem-op=""]'); await c.waitForSelector('#fJust'); await c.click('[data-acao="seguir"]'); await c.waitForSelector('.cmp.erro');
  ok(/motivo/.test(await c.textContent('.cmp.erro .msg')), 'sem viagem: pede o motivo antes de seguir');
  /* o "voltar" do celular volta uma etapa, e o que foi digitado continua */
  await c.goBack(); await c.waitForSelector('#fValor'); const vb = await c.inputValue('#fValor');
  ok(vb === '25,00', `voltar do Android volta uma etapa com o valor preenchido (${vb})`);
  await c.goBack(); await c.waitForSelector('[data-acao="tipo"]');
  ok(true, 'voltar de novo: tela de escolher o tipo (o lançamento é um passo só do histórico)');
  await c.goBack(); await c.waitForSelector('.topo [data-acao="sair"]');
  ok(/Lançamento não enviado/i.test(await c.textContent('main')) && /Alimentação/.test(await c.textContent('main')), 'saindo do lançamento, o que foi preenchido fica guardado e aparece no início (Continuar ou Descartar)');
  /* histórico e correção */
  await c.click('.nav [data-nav="historico"]'); await c.waitForSelector('.item');
  await c.click('.item'); await c.waitForSelector('[data-acao="corrigir"]');
  await fotoC('mot-07-detalhe.png');
  await c.click('[data-acao="corrigir"]'); await c.waitForSelector('#fValor');
  await c.fill('#fValor', ''); await c.click('#fValor'); await c.keyboard.type('44000');
  for (let i = 0; i < 3; i++) { await c.click('[data-acao="seguir"]'); await c.waitForTimeout(150); }
  await c.waitForSelector('#fMotivo'); await c.fill('#fMotivo', 'Valor do cupom'); await c.dispatchEvent('#fMotivo', 'input');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.conf');
  ok(S.corrigir.length === 1 && S.corrigir[0].id === S.desp[0].id && S.corrigir[0].campos.valor === 440 && S.corrigir[0].motivo === 'Valor do cupom', 'corrigir o próprio lançamento: valor novo e o motivo');
  /* viagem: encerrar com km */
  await c.click('main [data-nav="inicio"]'); await c.waitForSelector('[data-acao="encerrar"]'); await c.click('[data-acao="encerrar"]');
  await c.waitForSelector('.janela #jKm'); await c.fill('.janela #jKm', '900'); await c.click('.janela [data-ok]'); await c.waitForSelector('.janela .msg-j:not([hidden])');
  ok(/menor que o da saída/.test(await c.textContent('.janela .msg-j')), 'km da chegada menor que o da saída: recusa com mensagem clara');
  ok(/8\.500 tijolos \(8,5 milheiros\)/.test(await c.textContent('.janela')) && !/palete/i.test(await c.textContent('.janela')), 'encerrar: mostra os tijolos que levou e não pergunta de paletes');
  await fotoC('mot-08-encerrar.png');
  await c.fill('.janela #jKm', '1420');
  await c.click('.janela [data-ok]'); await c.waitForFunction(() => !document.querySelector('.veu'));
  ok(S.viagem.some((p) => p.acao === 'encerrar' && p.km === 1420 && !('paletesVolta' in p)), 'viagem encerrada com o km do painel, sem paletes');
  /* começar viagem nova: destino e tijolos são obrigatórios */
  await c.click('[data-acao="iniciar"]'); await c.waitForSelector('.janela #jDest');
  await c.fill('.janela #jDest', 'Cliente Teste'); await c.click('.janela [data-ok]'); await c.waitForSelector('.janela .msg-j:not([hidden])');
  ok(/quantos tijolos/.test(await c.textContent('.janela .msg-j')), 'sair sem dizer quantos tijolos leva: recusa com mensagem clara');
  await c.selectOption('.janela #jUn', 'un'); await c.fill('.janela #jQtd', '8'); await c.dispatchEvent('.janela #jQtd', 'input');
  ok(/Confira/.test(await c.textContent('#jQtdAj')), 'poucos tijolos em "tijolos": avisa para conferir se eram milheiros');
  await c.selectOption('.janela #jUn', 'mil'); await c.fill('.janela #jQtd', '8,5'); await c.dispatchEvent('.janela #jQtd', 'input');
  ok(/8\.500 tijolos \(8,5 milheiros\)/.test(await c.textContent('#jQtdAj')), 'conta na hora: 8,5 milheiros = 8.500 tijolos');
  ok(!/palete/i.test(await c.textContent('.janela')), 'começar viagem: não pergunta de paletes');
  await fotoC('mot-09-comecar-viagem.png');
  await c.click('.janela [data-ok]'); await c.waitForFunction(() => !document.querySelector('.veu'));
  ok(S.viagem.some((p) => p.acao === 'iniciar' && p.destino === 'Cliente Teste' && p.carga && p.carga.tijolos === 8500 && !('paletes' in p.carga) && p.carga.semCarga === false), 'viagem começada com destino e 8.500 tijolos');
  ok(/Levando 8\.500 tijolos/.test(await c.textContent('main')) && !/palete/i.test(await c.textContent('main')), 'o início mostra o que está sendo levado');
  await c.click('[data-acao="encerrar"]'); await c.waitForSelector('.janela'); await c.fill('.janela #jKm', ''); await c.click('.janela [data-fechar]');
  /* sair: a sessão some da aba */
  await c.click('[data-acao="sair"]'); await c.waitForSelector('#eU');
  ok(await c.evaluate(() => !sessionStorage.getItem('jb_mot_sessao')), 'sair: a sessão some deste celular');
  ok(errC.length === 0, 'celular sem erros de JavaScript' + (errC.length ? ': ' + errC.slice(0, 3).join(' | ') : ''));
  await m.close();
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
finally { await browser.close(); http.close(); }
console.log(`\nDespesas de entrega: ${Math.max(0, total - falhas)} de ${total} aprovados${falhas ? ', ' + falhas + ' falharam' : ''}.`);
process.exit(falhas ? 1 : 0);
