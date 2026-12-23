#!/usr/bin/env node
// Teste de ponta a ponta da lenha do forno contínuo (V224, pedido do Jeferson em 09/12/2026):
//   · forno contínuo baixa 0,65 m³ por milheiro enfornado; os fornos abóbada continuam com 1,03
//   · o número do contínuo é editável nas Configurações da Produção (campo novo), o da abóbada não muda
//   · queima lançada à mão no Setor da Lenha, sem os milheiros, estima os milheiros enfornados com o consumo do próprio forno
//   · as perdas do forno (relatório "Perda por forno") continuam calculadas sozinhas, também para o contínuo
// Roda o programa REAL (saida/claude.html) num Chromium com banco central simulado. Nada sai para a
// internet. Só dados fictícios (ZZ…).
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-continuo.mjs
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

const iniciar = ({ codigo }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true });
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: 'Dono' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const perto = (a, b) => Math.abs(a - b) < 1e-6;

try {
  for (const vp of [{ width: 1280, height: 860, nome: 'computador' }, { width: 390, height: 800, nome: 'celular' }]) {
    console.log(`\n${vp.nome} (${vp.width} px):`);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
    await page.addInitScript(iniciar, { codigo: servidorFalso });
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
    const ir = async (h, ms = 700) => { await page.evaluate((x) => JBNAV.ir(x), h); await page.waitForTimeout(ms); };

    /* ---------- dados fictícios: lenha, um forno abóbada e o forno contínuo ---------- */
    await page.evaluate(async () => {
      const agora = new Date().toISOString(); const c = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, alteradoPor: 'u_DONO' };
      await gravar('produtos', { id: 'zzlen', setor: 'lenha', nome: 'ZZ Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo', ...c }, null);
      await gravar('estoqueMov', { id: 'zzm1', setor: 'lenha', tipo: 'Entrada', produtoId: 'zzlen', quantidade: 900, delta: 900, anterior: 0, atual: 900, unidade: 'm³', data: '2026-10-01', hora: '08:00', motivo: 'ZZ estoque inicial', valorEntrada: 45000, ...c }, null);
      await gravar('locais', { id: 'zzf3', setor: 'lenha', nome: 'ZZ Forno 03', tipo: 'Forno', situacao: 'Ativo', capacidade: 65, ...c }, null);
      await gravar('locais', { id: 'zzcont', setor: 'lenha', nome: 'ZZ Forno Contínuo', tipo: 'Forno', continuo: true, situacao: 'Ativo', ...c }, null);
    });
    await page.waitForFunction(() => DATA.locais.some((l) => l.id === 'zzcont') && DATA.locais.some((l) => l.id === 'zzf3') && DATA.produtos.some((p) => p.id === 'zzlen'), null, { timeout: 10000 });

    /* ---------- a regra por forno ---------- */
    const regra = await page.evaluate(() => ({ cont: PRODUCAO_SETOR.LPM('zzcont'), aboboda: PRODUCAO_SETOR.LPM('zzf3'), semForno: PRODUCAO_SETOR.LPM(), cfgCont: PRODUCAO_SETOR.pc().lenhaPorMilheiroContinuo, cfgAb: PRODUCAO_SETOR.pc().lenhaPorMilheiro }));
    ok(perto(regra.cont, 0.65) && perto(regra.cfgCont, 0.65), 'forno contínuo: consumo padrão de 0,65 m³ por milheiro enfornado, mesmo sem nada gravado nas Configurações');
    ok(perto(regra.aboboda, 1.03) && perto(regra.semForno, 1.03) && perto(regra.cfgAb, 1.03), 'fornos abóbada (e lançamento sem forno): continuam com 1,03');

    /* ---------- a baixa automática pela tela de enforna ---------- */
    const lancarEnf = (forno, data, q) => page.evaluate(async ({ forno, data, q }) => {
      const M = MODS.pfornadas; const st = { ...M.padrao(), id: novoId(), fornoId: forno, data, hora: '08:00' };
      M.aoMudar(st, 'fornoId'); st.quantidade = q; st.situacao = 'Em queima';
      st.responsavel = 'Responsável Exemplo';   /* V265: a enforna nova exige o responsável; sem ele o lançamento não é gravado e não há baixa de lenha */
      const cf = conferirRegistro('pfornadas', st); if (Object.keys(cf.erros).length) return { erros: cf.erros };
      const rec = await gravarRegistro('pfornadas', st, null, true);
      return { id: rec.id };
    }, { forno, data, q });
    const baixa = (id) => page.evaluate((x) => { const c = DATA.consumos.find((k) => k.enfornaId === x); return c ? { q: c.quantidade, mil: c.milheiros, enf: c.milheirosEnfornados, obs: c.obs, local: c.localId } : null; }, id);

    const ec = await lancarEnf('zzcont', '2026-11-10', 20000);
    ok(!ec.erros && !!ec.id, 'a enforna de exemplo foi aceita pela tela' + (ec.erros ? ' (recusada: ' + JSON.stringify(ec.erros) + ')' : ''));
    await page.waitForFunction((id) => DATA.consumos.some((c) => c.enfornaId === id), ec.id, { timeout: 8000 }).catch(() => {});
    const bc = await baixa(ec.id);
    ok(bc && perto(bc.q, 13) && perto(bc.mil, 20) && perto(bc.enf, 20) && bc.local === 'zzcont', 'enforna de 20 mil no contínuo baixa 13 m³ (0,65 por milheiro), no próprio forno');
    ok(bc && /0,65/.test(bc.obs) && !/1,03/.test(bc.obs), 'a observação da baixa diz 0,65 por milheiro');
    const ea = await lancarEnf('zzf3', '2026-11-10', 20000);
    await page.waitForFunction((id) => DATA.consumos.some((c) => c.enfornaId === id), ea.id, { timeout: 8000 }).catch(() => {});
    const ba = await baixa(ea.id);
    ok(ba && perto(ba.q, 20.6) && /1,03/.test(ba.obs), 'enforna de 20 mil no forno abóbada continua baixando 20,6 m³ (1,03 por milheiro)');
    const ec2 = await lancarEnf('zzcont', '2026-11-11', 6500);
    await page.waitForFunction((id) => DATA.consumos.some((c) => c.enfornaId === id), ec2.id, { timeout: 8000 }).catch(() => {});
    const bc2 = await baixa(ec2.id);
    ok(bc2 && perto(bc2.q, 4.225), 'cada lançamento do contínuo baixa só a parte dele (6,5 mil → 4,225 m³)');

    /* ---------- Configurações da Produção ---------- */
    await ir('#/pcfg', 900);
    const cfgTela = await page.evaluate(() => { const a = document.querySelector('#cp_lpm'), b = document.querySelector('#cp_lpmc'); return { ab: a ? +String(a.value).replace(',', '.') : null, cont: b ? +String(b.value).replace(',', '.') : null }; });
    ok(cfgTela.ab === 1.03 && cfgTela.cont === 0.65, 'Configurações do setor: abóbada 1,03 e forno contínuo 0,65 (campo novo)');
    await page.evaluate(async () => { const n = { ...clone(PRODUCAO_SETOR.pc()), lenhaPorMilheiroContinuo: 0.7 }; await salvarCfg({ ...clone(CFG), producao: n }); });
    await page.waitForFunction(() => PRODUCAO_SETOR.pc().lenhaPorMilheiroContinuo === 0.7, null, { timeout: 8000 });
    const mudou = await page.evaluate(() => ({ cont: PRODUCAO_SETOR.LPM('zzcont'), ab: PRODUCAO_SETOR.LPM('zzf3') }));
    ok(perto(mudou.cont, 0.7) && perto(mudou.ab, 1.03), 'mudar o número do contínuo nas Configurações não altera o da abóbada');
    await page.evaluate(async () => { const n = { ...clone(PRODUCAO_SETOR.pc()), lenhaPorMilheiroContinuo: 0.65 }; await salvarCfg({ ...clone(CFG), producao: n }); });
    await page.waitForFunction(() => PRODUCAO_SETOR.pc().lenhaPorMilheiroContinuo === 0.65, null, { timeout: 8000 });

    /* ---------- lenha lançada à mão no Setor da Lenha, sem os milheiros ---------- */
    await page.evaluate(async () => {
      const agora = new Date().toISOString(); const c = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, alteradoPor: 'u_DONO' };
      await gravar('consumos', { id: 'zzmc', setor: 'lenha', produtoId: 'zzlen', localId: 'zzcont', quantidade: 13, unidade: 'm³', data: '2026-11-12', hora: '09:00', ...c }, null);
      await gravar('consumos', { id: 'zzma', setor: 'lenha', produtoId: 'zzlen', localId: 'zzf3', quantidade: 20.6, unidade: 'm³', data: '2026-11-12', hora: '09:30', ...c }, null);
    });
    await page.waitForFunction(() => DATA.consumos.some((c) => c.id === 'zzmc') && DATA.consumos.some((c) => c.id === 'zzma'), null, { timeout: 8000 });
    const est = await page.evaluate(() => { const Q = LENHA_V50.calcLenha().queimas; const f = (id) => { const x = Q.find((k) => k.c.id === id); return x ? { enf: x.enf, est: x.enfEst } : null; }; return { c: f('zzmc'), a: f('zzma') }; });
    ok(est.c && perto(est.c.enf, 20) && est.c.est, 'queima à mão no contínuo (13 m³, sem milheiros): estima 20 milheiros enfornados (13 ÷ 0,65)');
    ok(est.a && perto(est.a.enf, 20) && est.a.est, 'queima à mão no forno abóbada (20,6 m³): estima 20 milheiros (20,6 ÷ 1,03), como antes');

    /* ---------- o campo "milheiros enfornados" do lançamento calcula a lenha pelo forno ---------- */
    await ir('#/setor-lenha', 900);
    const aoMudar = await page.evaluate(() => { const M = MODS.consumos; const mk = (local) => { const st = { ...M.padrao(), setor: 'lenha', produtoId: 'zzlen', localId: local, milheirosEnfornados: 40, quantidade: '' }; M.aoMudar(st, 'milheirosEnfornados'); return st.quantidade; }; return { c: mk('zzcont'), a: mk('zzf3') }; });
    ok(perto(+aoMudar.c, 26) && perto(+aoMudar.a, 41.2), 'lançamento de lenha com 40 milheiros enfornados: 26 m³ no contínuo e 41,2 m³ na abóbada');

    /* ---------- perdas do forno: continuam automáticas, também para o contínuo ---------- */
    await page.evaluate(async () => {
      const agora = new Date().toISOString(); const c = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, alteradoPor: 'u_DONO' };
      await gravar('pdesenf', { id: 'zzdc1', fornoId: 'zzcont', fornadaId: '', data: '2026-11-13', hora: '08:00', total: 20000, primeira: 18000, segunda: 0, quebrados: 2000, trincados: 0, outras: 0, aprovado: 18000, perdas: 2000, situacao: 'Confirmado', ...c }, null);
    });
    await page.waitForFunction(() => DATA.pdesenf.some((d) => d.id === 'zzdc1'), null, { timeout: 8000 });
    const perdas = await page.evaluate(() => { const R = PRODUCAO_SETOR.RELS_P.find((r) => r.id === 'rp_perda_forno'); if (!R) return null; const o = R.b({ ini: '2026-11-01', fim: '2026-11-30' }); const txt = JSON.stringify(o); return { tem: !!o, temCont: /Contínuo/.test(txt), txt: txt.length }; });
    ok(perdas && perdas.tem && perdas.temCont, 'relatório "Perda por forno" continua calculando sozinho e lista o forno contínuo');
    const lbom = await page.evaluate(() => { const R = LENHA_V50.calcLenha().rows.find((r) => r.m === '2026-11'); return R ? { qq: R.qq, enf: R.enf, m3Enf: R.m3Enf } : null; });
    ok(lbom && lbom.m3Enf != null && lbom.m3Enf < 1.03 && lbom.m3Enf > 0.65 - 1e-9, 'lenha por milheiro enfornado do mês fica entre 0,65 (contínuo) e 1,03 (abóbada), misturando os dois fornos');

    /* ---------- telas ---------- */
    await ir('#/plenha', 900); await ir('#/lcusto', 900); await ir('#/prel', 900);
    ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
