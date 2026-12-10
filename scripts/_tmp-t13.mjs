#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 3 (V243): rescisões, pessoas, documentos, relatórios, empresa e sistema, janelas de
// lançamento, celular e navegação por dentro. Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS
// (scripts/lib/semente-dp.mjs: sementeDP + sementeDP3). Confere, com a chave ligada e desligada:
//   1. chave desligada: nenhuma peça nova nas telas desta parte
//   2. cada tela tem as peças do desenho com os NÚMEROS REAIS (conferidos contra o dado cru ou contra uma conta independente)
//   3. cada controle FAZ o que promete: aba/filtro que reduz a lista, busca, botão que abre a tela certa, checklist que grava como a tela antiga,
//      simulação cujo total bate com a conta das verbas, dados do cargo gravados num campo novo, atalhos da IA, tela de relatório com os mesmos botões
//   4. as janelas de lançamento (afastamento, exame, alteração salarial, dependente, desligamento): preencher e salvar grava o MESMO registro com e sem a chave
//   5. celular (390 px) sem rolagem lateral, navegação por dentro (qualquer tela a no máximo 2 toques do início) e desempenho (zero execuções com a tela parada)
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-3.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP, sementeDP3 } from './lib/semente-dp.mjs';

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

const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  window.__imprimiu = 0; window.print = () => { window.__imprimiu++; };
  window.__abriu = []; window.open = (u) => { window.__abriu.push(String(u)); return null; };
};
const escritas = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].map(([k, v]) => [k, JSON.stringify(v).length])));
const nb = (s) => String(s).replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3()] });
  await page.goto(base + '/saida/claude.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const ir = async (r, t = 1300) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(t); };
  const q = (s) => page.evaluate((x) => !!document.querySelector(x), s);
  const n = (s) => page.evaluate((x) => document.querySelectorAll(x).length, s);
  const txt = (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
  /* os cartões de indicador de uma peça: [rótulo, valor, subtexto] */
  const kp = (sec) => page.evaluate((s) => [...document.querySelectorAll(s + ' .vdp-fk, ' + s + ' .vdp-ind')].map((e) => [(e.querySelector('.vdp-fkr,.vdp-ir') || {}).innerText, (e.querySelector('.vdp-fkv,.vdp-iv') || {}).innerText, (e.querySelector('.vdp-fks,.vdp-id') || {}).innerText].map((x) => String(x || '').replace(/\s+/g, ' ').trim())), sec);
  const linhas = (sec) => page.evaluate((s) => [...document.querySelectorAll(s + ' .vdp-tabcard tbody tr:not(.vdp-tot)')].map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()), sec);
  const clicar = async (s, t = 900) => { await page.click(s); await page.waitForTimeout(t); };
  const moeda = (v) => page.evaluate((x) => fMoeda(x), v);
  const ev = (f, a) => page.evaluate(f, a);
  const sem = (o) => { const x = { ...o }; ['id', 'criadoEm', 'criadoPor', 'alteradoEm', 'alteradoPor', 'lancadoPor'].forEach((k) => delete x[k]); return JSON.stringify(Object.fromEntries(Object.entries(x).sort())); };
  const PEC3 = { desligamentos: '.vdp-l-desligamentos', admissoes: '.vdp-adm', exames: '.vdp-l-exames', alteracoes: '.vdp-l-alteracoes', dependentes: '.vdp-l-dependentes', documentos: '.vdp-u-docs', advertencias: '.vdp-l-advertencias',
    contratos: '.vdp-l-contratos', relatorios: '.vdp-rk', diagnostico: '.vdp-diag', instalar: '.vdp-inst', usuarios: '.vdp-usu' };

  await ev(() => definirVidro(true)); await page.waitForTimeout(1200);
  console.log('\n13. Janelas de lançamento: o registro gravado é o mesmo com e sem a chave');
  const JAN = {
    afastamentos: { campos: { funcionarioId: 'f05', inicio: '2026-12-01', retornoPrevisto: '2026-12-31' }, escolhas: { tipo: 'Doença (atestado ou INSS)' }, col: 'afastamentos', rosa: ['30', '15 dias', '15 dias', 'obrigatório'] },
    exames: { campos: { funcionarioId: 'f05', data: '2026-12-02', clinica: 'Clínica Teste (fictício)' }, escolhas: { tipo: 'Admissional' }, col: 'exames' },
    dependentes: { campos: { funcionarioId: 'f05', nome: 'Dependente Teste (fictício)', nascimento: '2020-01-02' }, escolhas: { parentesco: 'Filho ou filha' }, col: 'dependentes' },
    alteracoes: { campos: { funcionarioId: 'f05', vigencia: '2026-12-01', autorizadoPor: 'Dono Exemplo', salarioNovo: '2.500,00' }, escolhas: { tipo: 'Aumento salarial', motivo: 'Reajuste anual' }, col: 'alteracoes' }
  };
  const lancar = async (mod, J, ligada) => {
    await ev((v) => definirVidro(v), ligada); await page.waitForTimeout(1200);
    await ir(mod + '/novo', 1300);
    for (const [k, v] of Object.entries(J.escolhas)) {
      const viaSeg = ligada && await ev(([kk, vv]) => !!document.querySelector(`#camada [data-k="${kk}"] + .vdp-jseg button[data-v="${vv}"]`), [k, v]);
      if (viaSeg) { await page.click(`#camada [data-k="${k}"] + .vdp-jseg button[data-v="${v}"]`); await page.waitForTimeout(300); } else await page.selectOption(`#camada [data-k="${k}"]`, v);
    }
    for (const [k, v] of Object.entries(J.campos)) { if (k === 'funcionarioId') await page.selectOption(`#camada [data-k="${k}"]`, v); else { await page.fill(`#camada [data-k="${k}"]`, v); await page.dispatchEvent(`#camada [data-k="${k}"]`, 'change'); } }
    await page.waitForTimeout(400);
    const rosa = ligada && J.rosa ? await ev(() => [...document.querySelectorAll('#camada .vdp-jrose b')].map((b) => b.textContent)) : null;
    const antes = await ev((c) => DATA[c].map((r) => r.id), J.col);
    await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(1600);
    const rec = await ev(([c, a]) => { const r = DATA[c].find((x) => !a.includes(x.id)); return r ? JSON.stringify(r) : null; }, [J.col, antes]);
    const erro = rec ? '' : await ev(() => [...document.querySelectorAll('#camada .cmp.erro .msg, .veu:not(.jan)')].map((m) => m.innerText.slice(0, 80)).join(' | '));
    if (await q('#camada .gaveta')) { await ev(() => { if (GAV) GAV.sujo = false; fecharRota(); }); await page.waitForTimeout(400); }
    await ev(() => { document.querySelectorAll('.veu:not(.jan)').forEach((v) => v.remove()); });
    return { rec, rosa, erro };
  };
  for (const [mod, J] of Object.entries(JAN)) {
    const on = await lancar(mod, J, true);
    const off = await lancar(mod, J, false);
    ok(!!on.rec && !!off.rec && sem(JSON.parse(on.rec)) === sem(JSON.parse(off.rec)), `${mod}: salvar na janela nova grava o MESMO registro que a janela de sempre` + (on.rec && off.rec && sem(JSON.parse(on.rec)) !== sem(JSON.parse(off.rec)) ? ' [com: ' + sem(JSON.parse(on.rec)) + ' | sem: ' + sem(JSON.parse(off.rec)) + ']' : '') + (!on.rec || !off.rec ? ' [não salvou: ' + (on.erro || off.erro) + ']' : ''));
    if (J.rosa) ok(JSON.stringify(on.rosa) === JSON.stringify(J.rosa), `${mod}: a faixa rosada mostra ${J.rosa.join(' · ')} (dias entre as datas, 15 pela empresa e o resto pelo INSS)`);
  }
  await ev(() => definirVidro(true)); await page.waitForTimeout(1000);
  await ir('afastamentos/novo', 1300);
  ok((await q('#camada .gaveta[data-vdp="afastamentos"] .vdp-jseg')) && (await q('#camada .vdp-jrose')) && (await q('#camada .vdp-jdica')) && (await q('#camada [data-vdp-pend]')), 'a janela tem seletor segmentado, faixa rosada, dica e "Salvar como pendente"');
  ok(await ev(() => document.querySelector('#camada [data-k="tipo"]').classList.contains('vdp-selhid') && document.querySelectorAll('#camada [data-k="tipo"]').length === 1), 'o seletor de sempre continua no formulário (só escondido): o valor é o dele');
  await ev(() => fecharRota()); await page.waitForTimeout(400);
  await ir('afastamentos/novo', 1300);
  await page.selectOption('#camada [data-k="funcionarioId"]', 'f06'); await page.selectOption('#camada [data-k="tipo"]', 'Doença (atestado ou INSS)'); await page.fill('#camada [data-k="inicio"]', '2026-12-03'); await page.dispatchEvent('#camada [data-k="inicio"]', 'change');
  await page.selectOption('#camada [data-k="situacao"]', 'Encerrado');
  await page.click('#camada [data-vdp-pend]'); await page.waitForTimeout(1500);
  ok((await ev(() => (DATA.afastamentos.find((r) => r.funcionarioId === 'f06' && r.inicio === '2026-12-03') || {}).situacao)) === 'Em andamento', '"Salvar como pendente" grava com a situação Em andamento');
  if (await q('#camada .gaveta')) await ev(() => fecharRota());

  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
