#!/usr/bin/env node
// V271: lenha em elaboração (carga no forno no fim do mês). Base copiada do teste V270.\n// Teste do layout do Setor de Controladoria e Análise (V178, com o desenho da V189), no programa REAL (saida/claude.html) num Chromium com
// o banco central simulado e dados FICTÍCIOS (três meses inventados). Nada sai para a internet. Confere:
//   1. painel no alto do setor, acima de "Atalhos favoritos" e "Módulos": os 6 números principais (V189) e, em
//      "Outros indicadores", os demais que já existiam,
//      cada um com o mesmo número que a Controladoria calcula (calcMes), "?" de ajuda, comparação com o mês anterior e
//      valor numa linha só; grade de 6 colunas no computador e 2 no celular
//   2. gráficos do painel com os números de calcMes: cascata da DRE, NCG × ciclo financeiro, composição de custos e despesas
//      e medidores da margem de segurança e do IMC
//   3. mês com dado faltando: "Pontos de atenção" com a mensagem de sempre e o botão que abre o lançamento no campo certo
//   4. DRE em tabela contínua (computador e celular): mesmas contas e valores de calcMes, redutoras recuadas e com o negativo entre parênteses (V189),
//      subtotais e lucro líquido em destaque, variação com ▲▼; no celular a 1ª coluna fica fixa e as outras rolam de lado
//   5. nenhuma tabela do setor vira cartões no celular; Capital de giro em tabela; nada fica escondido atrás do selo do
//      Netlify nem da barra de baixo; navegar não grava nada no banco; sem erro de página
// Uso: node scripts/construir.mjs && node scripts/testar-controladoria-layout.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

/* três meses FICTÍCIOS lançados à mão (setembro e outubro completos; novembro sem as perdas após o forno e sem o caixa) */
const m9 = { produzidos: 420, perdas: 18, vendidos: 395, receita: 228450.5, salPagar: 45000, devolucoes: 2400, estIni: 30, estIniValor: 9000, lenha: 52340.75, barro: 6200,
  energia: 14120.4, combustivel: 9810, insumos: 4320, comissoes: 3210, fretes: 7640.3, arrend: 8000, mod: 38250.9, manut: 5230, deprec: 3000, cifOutros: 2105, adm: 6400,
  folhaAdm: 9210, comerciais: 1500, deprecAdm: 600, financeiras: 1930, frotaDeprec: 2500, frotaPecas: 1830, frotaOutros: 4210, entregues: 300, kmFrota: 13100, estLenha: 48200,
  caixa: 35400, empCP: 20000, das: 9820.4, outrosTrib: 0, queimas: 8, funcProd: 42, retiradas: 6000, parcelas: 9500, investimentos: 0, receber: 60000, estoques: 70000,
  imob: 850000, fornecedores: 40000, obrig: 30000, empLP: 200000, pl: 725400 };
const m10 = { ...m9, produzidos: 455, perdas: 21, vendidos: 430, receita: 246249.17, devolucoes: 1800, lenha: 56110.2, energia: 15230.15, combustivel: 10420.6, mod: 39980.4,
  manut: 7310, comissoes: 3480, fretes: 8120.75, das: 10860.3, caixa: 28700, estLenha: 51200, financeiras: 2240.1 };
delete m10.estIni; delete m10.estIniValor;
const m11 = { ...m10, produzidos: 300, vendidos: 280, receita: 171980.4, das: 7120.2, lenha: 38020.9 };
delete m11.perdas; delete m11.caixa;
const mes = (m, v) => ['ctl', 'm' + m, { id: 'm' + m, tipo: 'mes', mes: m, v, obs: '', semSetores: true, fech: '', hist: [] }];
const DOCS = [mes('2026-09', m9), mes('2026-10', m10), mes('2026-11', m11), ['config', 'aparencia', { dono: 'u_DONO' }]];

const iniciar = ({ codigo, docs, selo }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  try { localStorage.setItem('jb_ctl_mes', '2026-10'); } catch (e) {}
  /* biblioteca de gráficos de mentira: guarda a configuração de cada gráfico (o teste confere os números que vão para ele) */
  const fundo = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = fundo())) });
  const porTela = new Map();
  function Chart(cv, cfg) { this.canvas = cv; this.config = cfg; this.data = cfg.data; porTela.set(cv, this); (window.__graf = window.__graf || []).push({ id: cv.id, cfg }); }
  Chart.prototype.destroy = function () { porTela.delete(this.canvas); }; Chart.prototype.update = function () {}; Chart.prototype.resize = function () {};
  Chart.register = () => {}; Chart.getChart = (cv) => porTela.get(cv) || null; Chart.defaults = fundo();
  window.Chart = Chart;
  /* selo "Powered by Netlify" simulado: na nuvem ele fica fixo embaixo (acima da barra do celular) */
  if (selo) addEventListener('DOMContentLoaded', () => { const f = document.createElement('div'); f.id = 'nl-badge-frame'; f.style.cssText = selo; document.body.appendChild(f); });
};
const ROTAS = ['setor-control', 'ctlLanc', 'ctlCustos', 'ctlPerdas', 'ctlPreco', 'ctlPE', 'ctlDRE', 'ctlInd', 'ctlGiro', 'ctlImob', 'ctlDesc', 'ctlPrem', 'ctlAcesso'];
/* o que está no banco (o autodiagnóstico diário do sistema, coleção diagnostico, grava sozinho e fica de fora da conta) */
const escritas = (page) => page.evaluate(() => [...window.__srv.estado.docs.entries()].filter(([k]) => !k.startsWith('diagnostico/')).map(([k, d]) => k + ':' + d.versao).sort().join('|'));

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir(vp, selo) {
  const ctx = await browser.newContext(vp.width < 700 ? { viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: vp });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, selo: selo || '' });
  await page.goto(base + '/saida/claude.html#/setor-control');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.CONTROLADORIA, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const ir = async (r) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(900); };
  const mesTela = async (m) => { await page.evaluate((x) => { const s = document.getElementById('ctlMes'); s.value = x; s.dispatchEvent(new Event('change')); }, m); await page.waitForTimeout(900); };
  return { ctx, page, erros, ir, mesTela };
}

try {
  const A = await abrir({ width: 1366, height: 900 });
  const r = await A.page.evaluate(() => {
    const C = window.CONTROLADORIA;
    (DATA.locais || (DATA.locais = [])).push({ id: 'fV271', nome: 'Forno teste', setor: 'lenha', tipo: 'Forno' });
    (DATA.produtos || (DATA.produtos = [])).push({ id: 'pV271', nome: 'Lenha teste', setor: 'lenha', unidade: 'm³' });
    const PF = { push: (...x) => DATA.prodFab.push(...x.map((r) => ({ tipo: 'fornada', situacao: 'Confirmado', confirmacao: 'Confirmada', ...r }))) }, PD = { push: (...x) => DATA.prodFab.push(...x.map((r) => ({ tipo: 'desenforna', ...r }))) };
    DATA.prodFab = (DATA.prodFab || []).slice();
    /* carga A: queimou e saiu em novembro; carga B: queimou em 30/11 e só saiu em 02/12 */
    PF.push({ id: 'eA', fornoId: 'fV271', data: '2026-11-10', quantidade: 58000, numero: 1 });
    DATA.consumos.push({ id: 'lA', setor: 'lenha', produtoId: 'pV271', localId: 'fV271', data: '2026-11-10', quantidade: 60, custoTotal: 4000, enfornaId: 'eA' });
    PD.push({ id: 'dA', fornadaId: 'eA', data: '2026-11-14', situacao: 'Confirmado', primeira: 50000, segunda: 5000 });
    PF.push({ id: 'eB', fornoId: 'fV271', data: '2026-11-30', quantidade: 58000, numero: 2 });
    DATA.consumos.push({ id: 'lB', setor: 'lenha', produtoId: 'pV271', localId: 'fV271', data: '2026-11-30', quantidade: 60, custoTotal: 4200, enfornaId: 'eB' });
    PD.push({ id: 'dB', fornadaId: 'eB', data: '2026-12-02', situacao: 'Confirmado', fimDes: 'sim', primeira: 52000, segunda: 3000 });
    DATA.prodFab.push(...[
      { id: 's1', mov: 'Entrada no secador', data: '2026-11-25', grades: 100, porGrade: 300 },
      { id: 's2', mov: 'Saída do secador', data: '2026-11-28', grades: 40, porGrade: 300 },
      { id: 's3', mov: 'Entrada no secador', data: '2026-12-03', grades: 10, porGrade: 300 }].map((r) => ({ tipo: 'secagem', ...r })));
    ['locais','produtos','prodFab','consumos'].forEach((k) => { DATA[k] = DATA[k].slice(); });
    C.limparMemo && C.limparMemo();
    const n = C.elabLenhaFim('2026-11'), d = C.elabLenhaFim('2026-12'), o = C.elabLenhaFim('2026-10');
    const R = C.calcMes('2026-10'); /* mês lançado à mão: não usa elaboração */
    const E = C.elabEtapas('2026-11'), E12 = C.elabEtapas('2026-12');
    return { E, E12, n, d, o, manual: R.elabFim, cpv: R.CPV, cpm: R.cpm, cp: R.custoProd, bons: R.bons };
  });
  console.log(JSON.stringify(r));
  ok(r.n === 4200, 'carga queimada em 30/11 e desenfornada em 02/12 fica em elaboração no fim de novembro (R$ 4.200)');
  ok(r.d === 0, 'no fim de dezembro a carga já saiu: nada em elaboração');
  ok(r.o === 0, 'outubro sem carga no forno');
  ok(r.manual === 0 && Math.abs(r.cpm - r.cp / r.bons) < 1e-6, 'mês com lenha lançada à mão não muda (custo por milheiro igual ao de antes)');
  ok(r.E.sec === 18000, 'em secagem no fim de novembro: 30.000 entraram − 12.000 saíram = 18.000');
  ok(r.E.forno === 58000 && r.E.cargas === 1, 'no forno no fim de novembro: a carga de 30/11 (58.000)');
  ok(r.E12.forno === 0 && r.E12.sec === 21000, 'em dezembro a carga saiu e o secador soma a entrada de 03/12');
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    await A.page.setViewportSize(vp);
    await A.ir('ctlCustos'); await A.mesTela('2026-11');
    const t = await A.page.evaluate(() => { const h = [...document.querySelectorAll('h3')].find((x) => /em elabora/.test(x.textContent)); return { tem: !!h, larg: document.documentElement.scrollWidth, vw: innerWidth }; });
    if (t.tem) await A.page.evaluate(() => [...document.querySelectorAll('h3')].find((x) => /em elabora/.test(x.textContent)).scrollIntoView());
    await A.page.screenshot({ path: '/tmp/elab-' + vp.width + '.png' });
    ok(t.tem && t.larg <= t.vw + 1, 'tela Custos (' + vp.width + ' px): seção "Tijolo em elaboração" aparece e não passa da largura');
  }
  ok(!A.erros.length, 'sem erro de página');
} finally { await browser.close(); http.close(); }
process.exit(falhas ? 1 : 0);
