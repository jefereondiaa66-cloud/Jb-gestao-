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
  const sem = (o, ign = []) => { const x = { ...o }; ['id', 'criadoEm', 'criadoPor', 'alteradoEm', 'alteradoPor', 'lancadoPor', ...ign].forEach((k) => delete x[k]); return JSON.stringify(Object.fromEntries(Object.entries(x).sort())); };
  const PEC3 = { desligamentos: '.vdp-l-desligamentos', admissoes: '.vdp-adm', exames: '.vdp-l-exames', alteracoes: '.vdp-l-alteracoes', dependentes: '.vdp-l-dependentes', documentos: '.vdp-u-docs', advertencias: '.vdp-l-advertencias',
    contratos: '.vdp-l-contratos', relatorios: '.vdp-rk', diagnostico: '.vdp-diag', instalar: '.vdp-inst', usuarios: '.vdp-usu' };

  console.log('\n1. chave desligada: telas de sempre, sem peça nova');
  for (const r of Object.keys(PEC3)) {
    await ir(r, 800);
    ok(await ev(() => !document.body.classList.contains('vc-dp') && !document.querySelector('[class*="vdp-"]')), `${r}: sem peça nova e sem a classe vc-dp`);
  }
  await ir('funcionarios', 700); await ev(() => { ui('funcionarios').f = { situacao: 'Desligado' }; renderTela(); }); await page.waitForTimeout(600);
  ok(await ev(() => !document.querySelector('[class*="vdp-"]')), 'funcionarios (Desligado): sem peça nova');
  await ev(() => { ui('funcionarios').f = {}; });
  const calcSim = (fid, tipo, aviso) => ev(([a, b, c]) => { const d = hoje(); const e = estimarRescisao({ funcionarioId: a, data: d, tipo: b, aviso: c }); return JSON.stringify(e); }, [fid, tipo, aviso]);
  const simOff = await calcSim('f01', 'Dispensa sem justa causa', 'Indenizado');
  const cfgOff = await ev(() => JSON.stringify(CFG));

  console.log('\n2. chave ligada');
  await ev(() => definirVidro(true)); await page.waitForTimeout(1500);
  ok((await calcSim('f01', 'Dispensa sem justa causa', 'Indenizado')) === simOff, 'a estimativa de rescisão dá o MESMO resultado com e sem a chave');
  for (const [r, sel] of Object.entries(PEC3)) {
    await ir(r, 1500);
    ok((await q(sel)) && (await q('#conteudo>.vdp-antigo, #conteudo>.vdp-topo, #conteudo .relgrid')), `${r}: peça do desenho (${sel}) e a tela de sempre`);
  }

  console.log('\n3. Rescisões em andamento e o checklist do desligamento');
  await ir('desligamentos', 1600);
  const D = await ev(() => { const a = DATA.desligamentos.filter((r) => r.situacao !== 'Concluído'); return { and: a.length, tot: DATA.desligamentos.length, conc: DATA.desligamentos.length - a.length, val: a.reduce((s, r) => s + (+r.valorPago || +r.valorEstimado || 0), 0), itens: CFG.checklistDesligamento.length }; });
  const kd = await kp('.vdp-l-desligamentos');
  ok(kd[0][1] === String(D.and), `indicador "Em andamento" = ${D.and}`);
  ok(nb(kd[2][1]) === nb(await moeda(D.val)), 'indicador "Valor" = soma do estimado das rescisões abertas');
  ok((await n('.vdp-l-desligamentos tbody tr:not(.vdp-tot)')) === D.and, 'a tabela começa em "Em andamento"');
  await clicar('.vdp-l-desligamentos [data-vdp-pill="desligamentos|todas"]', 700);
  ok((await n('.vdp-l-desligamentos tbody tr:not(.vdp-tot)')) === D.tot, 'aba "Todas" mostra todas as rescisões');
  await clicar('.vdp-l-desligamentos [data-vdp-pill="desligamentos|conc"]', 700);
  ok((await n('.vdp-l-desligamentos tbody tr:not(.vdp-tot)')) === D.conc, 'aba "Concluídas" reduz a lista de verdade');
  await clicar('.vdp-l-desligamentos [data-vdp-pill="desligamentos|"]', 700);
  await clicar('[data-vdp-ac="dsl-sel"]', 900);
  ok(await q('.vdp-dsl .vdp-ckcard') && (await n('.vdp-dsl .vdp-ck input')) === D.itens, 'clicar no checklist abre o painel com todos os itens do checklist de sempre');
  ok((await n('.vdp-dsl .vdp-lig')) === 4, 'ligações com Almoxarifado, Despesas, Controladoria e Ponto facial');
  const antes = await ev(() => JSON.stringify(DATA.desligamentos.find((r) => r.id === 'de1')));
  await page.click('.vdp-dsl .vdp-ck input >> nth=1'); await page.waitForTimeout(1200);
  const viaPeca = await ev(() => JSON.stringify(DATA.desligamentos.find((r) => r.id === 'de1')));
  const itemMarc = await ev(() => CFG.checklistDesligamento[1]);
  const esperado = JSON.stringify({ ...JSON.parse(antes), checklist: { ...(JSON.parse(antes).checklist || {}), [itemMarc]: true } });
  const cmpReg = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); ['alteradoEm', 'alteradoPor'].forEach((k) => { delete x[k]; delete y[k]; }); return JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort()); };
  ok(cmpReg(viaPeca, esperado), 'o item marcado grava o registro igual ao da tela antiga (só o checklist muda)');
  ok((await ev(() => document.querySelectorAll('.vdp-dsl .vdp-ck input:checked').length)) === 1, 'o painel mostra o item marcado');
  await page.click('.vdp-dsl .vdp-ck input >> nth=1'); await page.waitForTimeout(1000);
  ok(cmpReg(await ev(() => JSON.stringify(DATA.desligamentos.find((r) => r.id === 'de1'))), JSON.stringify({ ...JSON.parse(antes), checklist: { ...(JSON.parse(antes).checklist || {}), [itemMarc]: false } })), 'desmarcar grava o item como não marcado');
  await ev(() => { window.confirmar = async () => true; });
  await clicar('[data-vdp-ac="dsl-fim"]', 1400);
  ok((await ev(() => DATA.desligamentos.find((r) => r.id === 'de1').situacao)) === 'Concluído', '"Concluir desligamento" grava a situação Concluído (como o campo da tela antiga)');
  await ev(() => { const r = DATA.desligamentos.find((x) => x.id === 'de1'); return gravarRegistro('desligamentos', { ...r, situacao: 'Em andamento' }, clone(r), false); }); await page.waitForTimeout(800);
  await clicar('[data-vdp-ac="dsl-ver"][data-go="#/despesas"]', 900);
  ok((await ev(() => location.hash)) === '#/despesas', 'ligação "Despesas com pessoal" abre a tela de despesas (pelo JBNAV)');

  console.log('\n4. Funcionários desligados');
  await ev(() => { ui('funcionarios').f = { situacao: 'Desligado' }; ui('funcionarios').q = ''; }); await ir('funcionarios', 1600);
  const DS = await ev(() => { const d = DATA.funcionarios.filter((f) => f.situacao === 'Desligado'); const y = hoje().slice(0, 4); return { n: d.length, y: d.filter((f) => String(f.dataDesligamento).slice(0, 4) === y).length, pagar: DATA.desligamentos.filter((r) => r.situacao !== 'Concluído').length, ped: d.filter((f) => (DATA.desligamentos.find((r) => r.funcionarioId === f.id) || {}).tipo === 'Pedido de demissão').length }; });
  const kds = await kp('.vdp-desl');
  ok(kds[0][1] === String(DS.n) && kds[1][1] === String(DS.y) && kds[2][1] === String(DS.pagar), `desligados ${DS.n}, no ano ${DS.y}, a pagar ${DS.pagar}`);
  ok((await n('.vdp-desl tbody tr:not(.vdp-tot)')) === DS.n, 'a tabela lista todos os desligados');
  await clicar('.vdp-desl [data-vdp-pill="desl2|ped"]', 700);
  ok((await n('.vdp-desl tbody tr:not(.vdp-tot)')) === DS.ped, 'aba "Pedido" reduz a lista');
  await page.fill('.vdp-desl .vdp-bq', 'zzzz'); await page.waitForTimeout(800);
  ok((await n('.vdp-desl tbody tr:not(.vdp-tot)')) === 0, 'a busca sem resultado esvazia a lista');
  await ev(() => { ui('funcionarios').f = {}; });

  console.log('\n5. Simulação de rescisão');
  await ir('direitos', 900); await ev(() => { DIR.fid = 'f01'; DIR.aba = 'rescisao'; DIR.tipoResc = 'Dispensa sem justa causa'; DIR.avisoResc = 'Indenizado'; renderTela(); }); await page.waitForTimeout(1400);
  ok(await q('.vdp-sim .vdp-fks4'), 'simulação com indicadores e a tabela de verbas');
  const S1 = await ev(() => { const d = hoje(); const e = estimarRescisao({ funcionarioId: 'f01', data: d, tipo: 'Dispensa sem justa causa', aviso: 'Indenizado' }); return { total: e.total, n: e.itens.length, sal: salarioF('f01'), d }; });
  const kS = await kp('.vdp-sim');
  ok(nb(kS[0][1]) === nb(await moeda(S1.total)), 'total bruto = o total que a estimativa de sempre calcula');
  const linhasS = await ev(() => [...document.querySelectorAll('.vdp-sim tbody tr')].map((tr) => [...tr.children].map((td) => td.innerText.replace(/\s+/g, ' ').trim())));
  ok(linhasS.length === S1.n + 3, 'tabela: as verbas + (–) Vale + (–) INSS e IRRF + Líquido estimado');
  const saldoIndep = S1.sal / 30 * Math.min(30, +S1.d.slice(8, 10));
  ok(nb(linhasS[0][2]) === nb(await moeda(saldoIndep)), 'Saldo de salário = salário ÷ 30 × dias do mês (conta independente)');
  const liq = await ev((S) => { const e = estimarRescisao({ funcionarioId: 'f01', data: S.d, tipo: 'Dispensa sem justa causa', aviso: 'Indenizado' }); const saldo = e.itens.find((i) => /^Saldo/.test(i[0]))[1], dec = e.itens.find((i) => /^13/.test(i[0]))[1];
    const L = LG(); const fx = (L.inss || []).slice().sort((a, b) => a.ate - b.ate); const inss = (b) => { let ant = 0, t = 0; const bb = Math.min(b, fx[fx.length - 1].ate); fx.forEach((f) => { const lim = Math.min(f.ate, bb); if (lim > ant) t += (lim - ant) * f.aliq / 100; ant = Math.max(ant, f.ate); }); return Math.round(t * 100) / 100; };
    const vales = DATA.vales.filter((v) => v.funcionarioId === 'f01' && v.situacao === 'A descontar').reduce((s, v) => s + v.valor, 0);
    return { inss: inss(saldo) + inss(dec), vales, total: e.total }; }, S1);
  const dscCel = nb(linhasS[linhasS.length - 2][2]);
  const dscNum = +dscCel.replace(/[^\d,]/g, '').replace(',', '.');
  ok(dscNum >= liq.inss - 0.05, 'o desconto INSS e IRRF não é menor que o INSS progressivo calculado por fora (' + liq.inss.toFixed(2) + ')');
  const liqCel = +nb(linhasS[linhasS.length - 1][2]).replace(/[^\d,]/g, '').replace(',', '.');
  ok(Math.abs(liqCel - (liq.total - liq.vales - dscNum)) < 0.02, 'líquido estimado = total – vale – INSS e IRRF');
  await clicar('[data-vdp-ac="sim-tipo"][data-v="Pedido de demissão"]', 900);
  const S2 = await ev(() => estimarRescisao({ funcionarioId: 'f01', data: hoje(), tipo: 'Pedido de demissão', aviso: DIR.avisoResc }).total);
  ok(nb((await kp('.vdp-sim'))[0][1]) === nb(await moeda(S2)), 'aba "Pedido de demissão" recalcula o total (sem multa e sem aviso indenizado)');
  ok(S2 < S1.total, 'pedido de demissão custa menos que dispensa sem justa causa');
  await clicar('[data-vdp-ac="sim-aviso"][data-v="Trabalhado"]', 900);
  ok((await ev(() => DIR.avisoResc)) === 'Trabalhado' && (await ev(() => DIR.tipoResc)) === 'Pedido de demissão', 'as escolhas mudam o estado que a tela de sempre usa (tipo e aviso)');
  await clicar('[data-vdp-x=sim-virar]', 1300);
  ok((await ev(() => location.hash)) === '#/desligamentos/novo' && (await ev(() => document.querySelector('#camada [data-k="funcionarioId"]').value)) === 'f01', '"Virar rescisão" abre a janela de desligamento já com a pessoa');
  await ev(() => fecharRota()); await page.waitForTimeout(500);

  console.log('\n6. Processos de admissão');
  await ir('admissoes', 1500);
  const A = await ev(() => DATA.admissoes.map((a) => ({ id: a.id, s: a.situacao, falt: pendAdm(a).length })));
  const col = (g) => ev((x) => document.querySelectorAll(`.vdp-adm [data-g="${x}"] .vdp-kcard`).length, g);
  ok((await n('.vdp-adm .vdp-kcard')) === A.length, `uma carta por admissão (${A.length})`);
  ok((await col('conc')) === A.filter((a) => a.s === 'Concluída').length && (await col('doc')) === A.filter((a) => a.s !== 'Concluída' && a.falt > 0).length, 'concluídas e "Documentos" batem com a situação e o checklist de cada admissão');
  await clicar('.vdp-adm [data-g="doc"] .vdp-kcard', 1000);
  ok((await ev(() => location.hash)).startsWith('#/admissoes/') && (await ev(() => /Comprovante do lançamento|Admissão/i.test(document.body.innerText))), 'a carta abre a admissão (o comprovante e a janela de sempre)');
  await ev(() => { document.querySelectorAll('.veu:not(.jan)').forEach((v) => v.remove()); if (GAV) GAV.sujo = false; fecharRota(); }); await page.waitForTimeout(400);

  console.log('\n7. Exames, alterações salariais e dependentes');
  await ir('exames', 1500);
  const EX = await ev(() => { const k = (r) => { const s = sitExame(r).s; if (String(r.data) > hoje()) return 'ag'; if (s === 'Vencido') return 've'; if (/^Vence/.test(s)) return 'av'; if (s === 'Aguardando resultado') return 'ag'; return 'ok'; }; const c = { ve: 0, av: 0, ok: 0, ag: 0 }; DATA.exames.forEach((r) => c[k(r)]++); return c; });
  const kx = await kp('.vdp-l-exames');
  ok(kx[0][1] === String(EX.ve) && kx[1][1] === String(EX.av) && kx[2][1] === String(EX.ok) && kx[3][1] === String(EX.ag), `exames: vencidos ${EX.ve}, a vencer ${EX.av}, em dia ${EX.ok}, agendados ${EX.ag}`);
  await clicar('.vdp-l-exames [data-vdp-pill="exames|av"]', 700);
  ok((await n('.vdp-l-exames tbody tr:not(.vdp-tot)')) === EX.av, 'aba "A vencer" reduz a lista');
  await ir('alteracoes', 1500);
  const AL = await ev(() => ({ n: DATA.alteracoes.length, sal: DATA.alteracoes.filter((a) => /Aumento|Redu|Corre/.test(a.tipo)).length }));
  ok((await n('.vdp-l-alteracoes tbody tr:not(.vdp-tot)')) === AL.n, 'histórico lista todas as alterações');
  ok((await linhas('.vdp-l-alteracoes')).some((t) => /\+ R\$\s?200,00/.test(t)), 'a diferença do aumento (novo – anterior) = R$ 200,00');
  await clicar('.vdp-l-alteracoes [data-vdp-pill="alteracoes|sal"]', 700);
  ok((await n('.vdp-l-alteracoes tbody tr:not(.vdp-tot)')) === AL.sal, 'aba "Salário" reduz a lista');
  await ir('dependentes', 1500);
  const DP = await ev(() => ({ n: DATA.dependentes.length, sf: new Set(DATA.dependentes.filter((d) => d.salarioFamilia === true || (d.salarioFamilia && d.salarioFamilia.Sim)).map((d) => d.funcionarioId)).size, ir: DATA.dependentes.filter((d) => d.irrf === true || (d.irrf && d.irrf.Sim)).length }));
  const kdp = await kp('.vdp-l-dependentes');
  ok(kdp.length === 2 && kdp[0][1] === String(DP.n) && kdp[1][1] === String(DP.ir), `dependentes ${DP.n}, IRRF ${DP.ir}, sem o cartão de salário-família (V282)`);

  console.log('\n8. Cargos (dados novos e aditivos) e Importar planilha');
  await ev(() => JB_VIDRO_DP.abrirAba('Pessoas', 'config', 'Cargos')); await page.waitForTimeout(1600);
  ok(await q('.vdp-cargos'), 'tela Cargos com a tabela');
  const CG = await ev(() => { const fs = DATA.funcionarios.filter((f) => f.situacao !== 'Desligado'); return CFG.cargos.map((c) => [c, fs.filter((f) => f.cargo === c).length]); });
  const lc = await linhas('.vdp-cargos');
  ok(CG.every(([c, k]) => lc.some((t) => t.startsWith(c + ' ') && new RegExp('(^| )' + k + '( |$)').test(t.slice(c.length)))), 'a contagem de funcionários por cargo bate com o cadastro');
  await page.click('.vdp-cargos [data-vdp-ac="cargo-ed"] >> nth=0'); await page.waitForTimeout(500);
  await page.fill('.vdp-veu [data-f=cbo]', '8281-05'); await page.fill('.vdp-veu [data-f=epis]', 'luva, bota');
  await page.click('.vdp-veu [data-s]'); await page.waitForTimeout(1500);
  const cfgOn = await ev(() => CFG);
  ok(cfgOn.cargosInfo && Object.values(cfgOn.cargosInfo)[0].cbo === '8281-05', 'os dados do cargo foram gravados no campo novo cargosInfo');
  const cfgOff2 = JSON.parse(cfgOff); const cfgOn2 = JSON.parse(JSON.stringify(cfgOn)); delete cfgOn2.cargosInfo;
  ok(JSON.stringify(cfgOff2) === JSON.stringify(cfgOn2), 'nenhum campo antigo da configuração mudou');
  await ir('importar', 1300);
  ok(await q('[data-vdp-x=imp-modelo]'), 'Importar planilha: botão "Baixar modelo"');
  const dl = page.waitForEvent('download', { timeout: 5000 }).catch(() => null); await page.click('[data-vdp-x=imp-modelo]'); const d1 = await dl;
  ok(!!d1 && /modelo-funcionarios\.csv$/.test(d1.suggestedFilename()), '"Baixar modelo" baixa o arquivo modelo-funcionarios.csv');
  await ev(() => { IMP.nome = 'teste.csv'; IMP.aba = 'a'; IMP.abas = ['a']; IMP.grade = [['Nome', 'CPF', 'Cargo', 'Admissão'], ['Pessoa Um (fictício)', '00000000000', 'Auxiliar', '2026-12-01'], ['Pessoa Dois (fictício)', '111', 'Auxiliar', '2026-12-02']]; IMP.cab = 0; IMP.mapa = { nome: 0, cpf: 1, cargo: 2, admissao: 3 }; IMP.passo = 2; renderTela(); }); await page.waitForTimeout(1400);
  const linhasImp0 = await ev(() => linhasImp().length);
  ok((await n('.vdp-imp tbody tr:not(.vdp-tot)')) === linhasImp0 && linhasImp0 > 0, 'a conferência lista as mesmas linhas que o programa leu da planilha');
  ok(!(await ev(() => document.querySelector('.vdp-imp').innerText.includes('00000000000'))), 'o CPF aparece mascarado (sem o número inteiro)');
  await ev(() => { IMP.passo = 1; IMP.grade = []; });

  console.log('\n9. Documentos, advertências e contratos');
  await ir('documentos', 1500);
  const DC = await ev(() => { const adm = DATA.admissoes.filter((a) => a.situacao !== 'Concluída'); const pen = adm.reduce((s, a) => s + pendAdm(a).length, 0); return { pen, doc: DATA.documentos.length, con: DATA.contratos.length, adv: DATA.advertencias.length }; });
  const kc = await kp('.vdp-u-docs');
  ok(kc[1][1] === String(DC.pen), `indicador Pendentes = ${DC.pen} (itens do checklist de admissão sem marcar)`);
  ok(kc[0][1] === String(DC.doc + DC.con + DC.adv), 'documentos arquivados = documentos + contratos + advertências');
  await clicar('.vdp-u-docs [data-vdp-pill="docs|pen"]', 700);
  ok((await n('.vdp-u-docs tbody tr:not(.vdp-tot)')) === DC.pen, 'aba "Pendentes" reduz a lista');
  await clicar('.vdp-u-docs [data-vdp-pill="docs|con"]', 700);
  ok((await n('.vdp-u-docs tbody tr:not(.vdp-tot)')) === DC.con, 'aba "Contratos" reduz a lista');
  await ev(() => { ui('documentos').f = { categoria: 'Comprovantes de pagamento' }; renderTela(); }); await page.waitForTimeout(1500);
  const CP = await ev(() => { const m = hoje().slice(0, 7); const it = itensFolha(m, {}); return it.length + DATA.vales.filter((v) => v.data.slice(0, 7) === m).length + DATA.ferias.filter((v) => v.situacao !== 'Cancelada' && String(v.inicio).slice(0, 7) === m).length + DATA.desligamentos.filter((v) => String(v.data).slice(0, 7) === m).length; });
  ok((await kp('.vdp-comp'))[0][1] === String(CP), `comprovantes do mês = holerites/diaristas + vales + férias + rescisões (${CP})`);
  await ev(() => { ui('documentos').f = {}; });
  await ir('advertencias', 1400);
  ok((await n('.vdp-l-advertencias tbody tr:not(.vdp-tot)')) === (await ev(() => DATA.advertencias.length)), 'advertências: uma linha por medida');
  await ir('contratos', 1400);
  const CT = await ev(() => DATA.contratos.length);
  await clicar('.vdp-l-contratos [data-vdp-pill="contratos|todos"]', 700);
  ok((await n('.vdp-l-contratos tbody tr:not(.vdp-tot)')) === CT, 'contratos: aba "Todos" lista todos');
  await clicar('.vdp-l-contratos [data-vdp-pill="contratos|exp"]', 700);
  ok((await n('.vdp-l-contratos tbody tr:not(.vdp-tot)')) === (await ev(() => DATA.contratos.filter((c) => /experi/i.test(c.tipo)).length)), 'contratos: aba "Experiência" filtra pelo tipo');

  console.log('\n10. Relatórios do Setor');
  await ir('relatorios', 900); await ev(() => { UIR.id = 'r1'; renderTela(); }); await page.waitForTimeout(1500);
  ok((await q('.relgrid .vdp-ri')) && (await q('.vdp-rk .vdp-fks4')) && (await q('.relgrid [data-x=ver]')), 'lista com ícones, indicadores e os botões de sempre (Visualizar, PDF, Imprimir, Compartilhar, Excel, CSV)');
  const R1 = await ev(() => RELS.find((x) => x.id === 'r1').b().rows.length);
  ok((await n('.vdp-rtab tbody tr:not(.vdp-tot)')) === Math.min(30, R1), 'a tabela do desenho lê o mesmo resultado do relatório (' + R1 + ' linhas)');
  const at = await ev(() => DATA.funcionarios.filter((f) => f.situacao !== 'Desligado').length);
  ok((await kp('.vdp-rk'))[0][1] === String(at), 'indicador "Ativos" = funcionários não desligados');
  await page.fill('.vdp-rtab .vdp-bq', 'Aurora'); await page.waitForTimeout(900);
  ok((await n('.vdp-rtab tbody tr:not(.vdp-tot)')) === 1, 'a busca nos resultados reduz a tabela');
  await ev(() => { window.__x = null; window.exportar = function (...a) { window.__x = a; }; });
  await page.click('.relgrid [data-x=xlsx]'); await page.waitForTimeout(500);
  ok(await ev(() => !!window.__x && window.__x[0] === 'xlsx'), 'o botão Excel chama o exportador de sempre');
  await ev(() => { UIR.id = 'r4'; UIR.rapido = 'ano'; UIR.ini = hoje().slice(0, 4) + '-01-01'; UIR.fim = hoje(); renderTela(); }); await page.waitForTimeout(1500);
  const MV = await ev(() => { const Y = hoje().slice(0, 4); const fs = DATA.funcionarios; return { adm: fs.filter((f) => String(f.admissao || '').slice(0, 4) === Y).length, des: fs.filter((f) => String(f.dataDesligamento || '').slice(0, 4) === Y).length }; });
  const kmv = await kp('.vdp-mov');
  ok(kmv[0][1] === String(MV.adm) && kmv[1][1] === String(MV.des), `Admissões e desligamentos: ${MV.adm} admissões e ${MV.des} desligamentos no ano`);
  ok(await q('.vdp-mov .vdp-mvb'), '"Por que saíram" com as barras por motivo');
  await ev(() => { UIR.id = 'r25'; UIR.rapido = 'ano'; UIR.ini = hoje().slice(0, 4) + '-01-01'; UIR.fim = hoje(); renderTela(); }); await page.waitForTimeout(1500);
  ok((await n('.vdp-rc tbody tr:not(.vdp-tot)')) === (await ev(() => RELS.find((x) => x.id === 'r25').b().rows.length)), 'Rescisões no custo: uma linha por rescisão do relatório');

  console.log('\n11. Empresa e sistema');
  await ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Configurações')); await page.waitForTimeout(1600);
  ok((await q('.vdp-cfg .vdp-cfgc [data-c="ponto.tolMarcacao"]')) && (await q('.vdp-cfg [data-c="alertas.diasFerias"]')), 'Parâmetros: os campos de sempre estão nos cartões do desenho (os mesmos elementos)');
  ok((await n('#conteudo [data-c="ponto.tolMarcacao"]')) === 1, 'cada campo existe uma vez só (movido, não copiado)');
  const base0 = await ev(() => JSON.stringify(CFG));
  await page.fill('[data-c="ponto.tolMarcacao"]', '7'); await page.dispatchEvent('[data-c="ponto.tolMarcacao"]', 'change');
  await page.click('#cSalvar'); await page.waitForTimeout(1500);
  const cfg2 = await ev(() => CFG);
  ok(cfg2.ponto && +cfg2.ponto.tolMarcacao === 7, 'mudar o campo e Salvar configurações grava o valor');
  const b0 = JSON.parse(base0); b0.ponto = { ...b0.ponto, tolMarcacao: cfg2.ponto.tolMarcacao }; const c2 = JSON.parse(JSON.stringify(cfg2));
  ok(JSON.stringify(b0) === JSON.stringify(c2), 'só esse campo mudou na configuração');
  await ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Departamentos, setores e cargos')); await page.waitForTimeout(1600);
  const ST = await ev(() => { const fs = DATA.funcionarios.filter((f) => f.situacao !== 'Desligado'); return [...new Set([...CFG.setores, ...fs.map((f) => f.setor)].filter(Boolean))].map((s) => [s, fs.filter((f) => f.setor === s).length]); });
  const ls = await linhas('.vdp-setores');
  ok(ST.every(([s, k]) => ls.some((t) => t.startsWith(s + ' ') && new RegExp('(^| )' + k + '( |$)').test(t.slice(s.length)))), 'a tabela de setores tem a contagem de funcionários de cada setor');
  await ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Checklists')); await page.waitForTimeout(1500);
  ok((await n('.vdp-cfgchk .cfg-sec')) === 2, 'Checklists: duas listas, no cartão do desenho');
  await ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Backup e restauração')); await page.waitForTimeout(1500);
  ok((await q('.vdp-bkp .vdp-fks3')) && (await q('#bBackup')), 'Backup: indicadores e o botão de baixar de sempre');
  await ir('usuarios', 1500);
  ok((await q('.vdp-usu')), 'Quem usa: quadro de permissões');
  await ir('diagnostico', 1500);
  const DG = await ev(() => DIAG.res.total);
  ok((await kp('.vdp-diag'))[0][1] === String(DG), 'Autodiagnóstico: "Achados" = total do diagnóstico de sempre');
  await ir('instalar', 1200);
  ok((await n('.vdp-inst .vdp-pas li')) === 12, 'Instalar: três cartões com os passos');

  console.log('\n12. JB Inteligência: atalhos');
  await ir('ia', 1200);
  await ev(() => { UIIA.msgs = [{ r: 'u', txt: 'quem fez mais hora extra?' }, { r: 'a', txt: 'José fez 38 h de hora extra.' }]; JB_VIDRO_DP4.ia.fechar(); JB_VIDRO_DP4.ia.abrir(); }); await page.waitForTimeout(1000);   /* V245: com a chave a IA é um painel lateral por cima da tela */
  ok(await q('.vdp-iad'), 'a IA abre como painel lateral (por cima do Início) e não troca de tela');
  if (await q('.vdp-iad .vdp-iach .vdp-bt')) { await page.click('.vdp-iad .vdp-iach .vdp-bt'); await page.waitForTimeout(900); ok((await ev(() => location.hash)) === '#/horasExtras', 'o atalho "Ver horas extras" abre a tela de horas extras'); }
  else ok(false, 'IA: o atalho da resposta apareceu');

  console.log('\n13. Janelas de lançamento: o registro gravado é o mesmo com e sem a chave');
  const JAN = {
    afastamentos: { campos: { funcionarioId: 'f05', inicio: '2026-12-01', retornoPrevisto: '2026-12-31' }, escolhas: { tipo: 'Doença (atestado ou INSS)' }, col: 'afastamentos', rosa: ['30', '15 dias', '15 dias', 'obrigatório'] },
    exames: { campos: { funcionarioId: 'f05', data: '2026-12-02', clinica: 'Clínica Teste (fictício)' }, escolhas: { tipo: 'Periódico' }, col: 'exames' },
    dependentes: { campos: { funcionarioId: 'f05', nome: 'Dependente Teste (fictício)', nascimento: '2020-01-02' }, escolhas: { parentesco: 'Filho ou filha' }, col: 'dependentes', ignorar: ['nome'], sufixo: { nome: ' B' } },
    alteracoes: { campos: { funcionarioId: 'f05', vigencia: '2026-12-01', autorizadoPor: 'Dono Exemplo', salarioNovo: '2.500,00' }, escolhas: { tipo: 'Aumento salarial', motivo: 'Reajuste anual' }, col: 'alteracoes' }
  };
  const lancar = async (mod, J, ligada) => {
    await ev((v) => definirVidro(v), ligada); await page.waitForTimeout(1200);
    await ir(mod + '/novo', 1300);
    for (const [k, v] of Object.entries(J.escolhas)) {
      const viaSeg = ligada && await ev(([kk, vv]) => !!document.querySelector(`#camada [data-k="${kk}"] + .vdp-jseg button[data-v="${vv}"]`), [k, v]);
      if (viaSeg) { await page.click(`#camada [data-k="${k}"] + .vdp-jseg button[data-v="${v}"]`); await page.waitForTimeout(300); } else await page.selectOption(`#camada [data-k="${k}"]`, v);
    }
    for (const [k0, v0] of Object.entries(J.campos)) { const k = k0; const v = !ligada && J.sufixo && J.sufixo[k0] ? v0 + J.sufixo[k0] : v0; if (k === 'funcionarioId') await page.selectOption(`#camada [data-k="${k}"]`, v); else { await page.fill(`#camada [data-k="${k}"]`, v); await page.dispatchEvent(`#camada [data-k="${k}"]`, 'change'); } }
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
    ok(!!on.rec && !!off.rec && sem(JSON.parse(on.rec), J.ignorar || []) === sem(JSON.parse(off.rec), J.ignorar || []), `${mod}: salvar na janela nova grava o MESMO registro que a janela de sempre` + (on.rec && off.rec && sem(JSON.parse(on.rec), J.ignorar || []) !== sem(JSON.parse(off.rec), J.ignorar || []) ? ' [com: ' + sem(JSON.parse(on.rec), J.ignorar || []) + ' | sem: ' + sem(JSON.parse(off.rec), J.ignorar || []) + ']' : '') + (!on.rec || !off.rec ? ' [não salvou: ' + (on.erro || off.erro) + ']' : ''));
    if (J.rosa) ok(JSON.stringify(on.rosa) === JSON.stringify(J.rosa), `${mod}: a faixa rosada mostra ${J.rosa.join(' · ')} (dias entre as datas, 15 pela empresa e o resto pelo INSS)`);
  }
  await ev(() => definirVidro(true)); await page.waitForTimeout(1000);
  await ir('afastamentos/novo', 1300);
  ok((await q('#camada .gaveta[data-vdp="afastamentos"] .vdp-jseg')) && (await q('#camada .vdp-jrose')) && (await q('#camada .vdp-jdica')) && !(await q('#camada [data-vdp-pend]')), 'a janela tem seletor segmentado, faixa rosada e dica; sem "Salvar como pendente" (V246: em afastamento "Em andamento" é o afastamento em curso, não uma pendência)');
  ok(await ev(() => document.querySelector('#camada [data-k="tipo"]').classList.contains('vdp-selhid') && document.querySelectorAll('#camada [data-k="tipo"]').length === 1), 'o seletor de sempre continua no formulário (só escondido): o valor é o dele');
  await ev(() => fecharRota()); await page.waitForTimeout(400);
  await ir('desligamentos/novo', 1300);
  await page.selectOption('#camada [data-k="funcionarioId"]', 'f08'); await page.fill('#camada [data-k="data"]', '2026-12-04'); await page.dispatchEvent('#camada [data-k="data"]', 'change');
  await ev(() => { const dispara = (x) => { x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }; const t = document.querySelector('#camada [data-k="tipo"]'); t.value = [...t.options].find((o) => o.value).value; dispara(t); const sit = document.querySelector('#camada [data-k="situacao"]'); sit.value = 'Concluído'; dispara(sit); });
  ok(await q('#camada [data-vdp-pend]'), 'rescisão nova: oferece "Salvar como pendente" (Em andamento = ainda não concluída)');
  await page.click('#camada [data-vdp-pend]'); await page.waitForTimeout(1500);
  ok((await ev(() => (DATA.desligamentos.find((r) => r.funcionarioId === 'f08') || {}).situacao)) === 'Em andamento', '"Salvar como pendente" grava com a situação Em andamento');
  if (await q('#camada .gaveta')) await ev(() => fecharRota());

  /* faixas rosadas de férias e de rescisão: o que o formulário calcula, conferido por fora */
  await ir('ferias/novo', 1300);
  await page.selectOption('#camada [data-k="funcionarioId"]', 'f01'); await ev(() => { const e = document.querySelector('#camada [data-k="dias"]'); e.value = '30'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);   /* V245: os dias viram abas (30 / 20 + abono / 15 + 15); o campo de sempre continua lá, só escondido */
  const FER = await ev(() => { const sal = salarioF('f01'); const base = sal / 30 * 30, terco = base / 3, tot = base + terco; const inss = calcINSS(tot).valor; const ir = calcIRRF(tot, depsIRRF('f01'), inss).valor; return { base, terco, tot, liq: tot - inss - ir }; });
  const rosaF = await ev(() => [...document.querySelectorAll('#camada .vdp-jrose b')].map((b) => b.textContent));
  ok(nb(rosaF[0]) === nb(await moeda(FER.base)) && nb(rosaF[1]) === nb(await moeda(FER.terco)) && nb(rosaF[2]) === nb(await moeda(FER.tot)), 'férias: faixa rosada = salário ÷ 30 × dias, 1/3 constitucional e total bruto (conta por fora)');
  ok(nb(rosaF[3]) === nb(await moeda(FER.liq)), 'férias: líquido = total – INSS – IRRF pelas tabelas do programa');
  await ev(() => { if (GAV) GAV.sujo = false; fecharRota(); }); await page.waitForTimeout(400);
  await ir('desligamentos/novo', 1300);
  await page.selectOption('#camada [data-k="funcionarioId"]', 'f01'); await page.selectOption('#camada [data-k="tipo"]', 'Pedido de demissão'); await page.fill('#camada [data-k="data"]', '2026-12-20'); await page.dispatchEvent('#camada [data-k="data"]', 'change'); await page.waitForTimeout(500);
  const RES = await ev(() => estimarRescisao({ funcionarioId: 'f01', data: '2026-12-20', tipo: 'Pedido de demissão', aviso: document.querySelector('#camada [data-k="aviso"]').value }).total);
  const rosaR = await ev(() => [...document.querySelectorAll('#camada .vdp-jrose b')].map((b) => b.textContent));
  ok(nb(rosaR[0]) === nb(await moeda(RES)) && rosaR[1] === '30/12/2026', 'rescisão: faixa rosada = a estimativa de sempre e o prazo de 10 dias após o último dia');
  await ev(() => { if (GAV) GAV.sujo = false; fecharRota(); }); await page.waitForTimeout(400);

  console.log('\n14. navegação por dentro, desempenho, erros e celular');
  const NAV = await ev(() => { const o = []; AREAS_MS.forEach((a) => { msVis(a).forEach((x) => o.push([a.g, x.m, x.l])); }); return o; });
  const falhaNav = [];
  for (const [g, m, l] of NAV) {
    await ir('painel', 250);
    await ev(([g2, m2, l2]) => JB_VIDRO_DP.abrirAba(g2, m2, l2), [g, m, l]); await page.waitForTimeout(250);
    const h = await ev(() => ({ trilha: !!document.querySelector('#conteudo .vdp-trilha a[href="#/painel"]'), hash: location.hash, dp: JB_VIDRO_DP.rotas.includes(lerRota().mod) }));
    if (!h.trilha && h.dp && !/pontoFacial|painel/.test(h.hash)) falhaNav.push(g + '›' + l);
    if (await q('#camada .gaveta')) await ev(() => fecharRota());
  }
  ok(falhaNav.length === 0, `toda tela do setor (${NAV.length} funções do menu) tem a trilha clicável com "Setor Pessoal" (voltar ao início em 1 toque)` + (falhaNav.length ? ': ' + falhaNav.join(', ') : ''));
  await ir('desligamentos', 1500);
  const c0 = await ev(() => JB_VIDRO_DP.contagem()); await page.waitForTimeout(3000); const c1 = await ev(() => JB_VIDRO_DP.contagem());
  ok(c1.vestir === c0.vestir, `com a tela parada o observador não roda (${c0.vestir} → ${c1.vestir} execuções em 3 s)`);
  ok(c1.ms < 80, `cada vestir custa poucos milissegundos (último: ${c1.ms} ms)`);
  ok(erros.length === 0, 'nenhum erro de página' + (erros.length ? ': ' + erros[0] : ''));
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(500);
  const semLat = [];
  for (const r of ['desligamentos', 'admissoes', 'exames', 'alteracoes', 'dependentes', 'documentos', 'advertencias', 'contratos', 'relatorios', 'diagnostico', 'instalar', 'usuarios', 'central', 'importar', 'config', 'afastamentos/novo', 'exames/novo', 'desligamentos/novo']) {
    await ir(r, 1300);
    const w = await ev(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    if (w.sw > w.iw + 1) semLat.push(r + ' ' + w.sw);
    if (/\/novo/.test(r)) { await ev(() => fecharRota()); await page.waitForTimeout(300); }
  }
  ok(semLat.length === 0, 'no celular (390 px) nenhuma tela desta parte tem rolagem lateral' + (semLat.length ? ': ' + semLat.join(', ') : ''));
  await page.setViewportSize({ width: 1366, height: 900 });
  await ev(() => definirVidro(false)); await page.waitForTimeout(1500);
  await ir('desligamentos', 1200);
  ok(await ev(() => !document.body.classList.contains('vc-dp') && !document.querySelector('[class*="vdp-"]')), 'desligar a chave volta ao de sempre, sem peças novas');
  ok((await calcSim('f01', 'Dispensa sem justa causa', 'Indenizado')) === simOff, 'e a estimativa da rescisão continua igual');
  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
