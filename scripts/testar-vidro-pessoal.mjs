#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro" (V238, parte 1), no programa REAL (saida/claude.html) num Chromium com o
// banco central simulado e dados FICTÍCIOS do DP (scripts/lib/semente-dp.mjs). Nada sai para a internet. Confere:
//   1. chave desligada: nenhuma peça nova e a classe vc-dp não existe (as telas do DP são as de sempre)
//   2. chave ligada, em todas as telas do DP: nenhum título, botão, aba, coluna ou campo de antes some (o que fica dentro de
//      "Lista completa de sempre" conta: continua na mesma tela); faixa de módulos e cabeçalho com trilha em toda tela
//   3. faixa: cada uma das 10 abas abre a tela certa e a aba da tela atual fica marcada
//   4. Início: atalhos, indicadores, alertas, módulos 4×4, custo por mês e funcionários por setor, com os NÚMEROS REAIS dos dados
//      (conferidos contra um cálculo independente) e cada peça abrindo a tela de verdade
//   5. Funcionários: subabas com contador (filtram de verdade), tabela com avatar, selo e ponto de hoje, linha abre a ficha,
//      pesquisa e ordem; salário só para quem pode ver
//   6. Ficha: subabas do desenho (cada uma abre a aba ou a tela), cinco indicadores, ponto da semana e linha do tempo
//   7. Alertas: números, filtro por área, abrir e marcar como lido (a mesma gravação de sempre)
//   8. janela Módulos: abre pelo botão, busca, abre a função, fecha; o menu completo de sempre continua
//   9. peças que só mostram não gravam nada; nenhum erro de página; desligar volta ao de sempre; 390 px sem rolagem lateral
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP } from './lib/semente-dp.mjs';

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
};
const ROTAS = ['painel', 'alertas', 'ia', 'lancar', 'funcionarios', 'ficha/f01', 'dependentes', 'documentos', 'contratos', 'importar', 'alteracoes', 'termos', 'disciplinar', 'relatdocs', 'advertencias', 'direitos',
  'ponto', 'diario', 'horasExtras', 'folha', 'holerite', 'quinzena', 'extrato', 'vales', 'producao', 'adicionais', 'despesas', 'relatorios', 'conferencia', 'feriasctrl', 'feriasvenc', 'ferias',
  'afastamentos', 'desligamentos', 'admissoes', 'exames', 'alimentacao', 'diarias', 'config', 'usuarios', 'instalar', 'diagnostico'];
/* o que a pessoa vê na tela; o que está na "Lista completa de sempre" (mesma tela, um toque) conta como alcançável */
const ver = () => {
  const c = document.getElementById('conteudo'), raizes = [c, ...document.querySelectorAll('.vdp-iad')];   /* o JB Inteligência, com a chave ligada, é o painel lateral por cima do Início (V245) */
  /* V264: as sub-abas (nav.ms-area) ficam atrás do botão "Telas de …" da trilha e os botões extras do cabeçalho (.vdp-dobra) no menu "Mais": um toque, contam como alcançáveis */
  const vis = (e) => (e.offsetParent !== null || !!e.closest('details.vdp-antigo') || !!e.closest('#conteudo>nav.ms-area') || !!e.closest('.vdp-dobra')) && !e.closest('.abas-trab');
  const tx = (e) => { const d = e.closest('details.vdp-antigo'); return d && !d.open ? e.textContent : e.innerText; };   /* a tela de sempre fica aberta: o texto sai como na tela; fechada, só pelo textContent */
  /* o contador no fim do rótulo ("Ativos 9") não conta: muda com os dados e com o jeito de quebrar a linha */
  const t = (s) => [...new Set(raizes.flatMap((r0) => [...r0.querySelectorAll(s)]).filter(vis).map((e) => tx(e).replace(/\s+/g, ' ').trim().toLowerCase().replace(/[\s\d]+$/, '')).filter((x) => x && x.length < 70))];
  return { h: t('h1,h2,h3'), b: t('button,a.btn,.btn'), a: t('[role=tab],.pm-sub a,.dir-aba,.sv-abas a,.ms-area a'), th: t('th'), l: t('label') };
};
/* peças que a tela nova troca de nome ou de lugar de propósito (o desenho pede): a função continua, conferida abaixo */
const TROCADAS = new Set([/* V264: o título "Alertas" passa a "Alertas e pendências", como no desenho (p. 229) */ 'alertas', 'cadastro', 'resumo', 'lançamentos', 'direitos', 'documentos', 'histórico disciplinar', 'histórico',
  /* parte 2 (V240): títulos e rótulos de botão que o desenho troca; o botão é o mesmo elemento, com a mesma ação (conferido em testar-vidro-pessoal-2.mjs) */
  'lançamentos do funcionário', 'ponto e jornada', 'diário do departamento pessoal', 'novo registro do diário', 'horas extras', 'nova hora extra', 'fechamento da folha', 'fechar folha de dezembro de', 'folha quinzenal',
  'controle do funcionário', 'novo vale', 'produção e pagamento por produção', 'novo lançamento de produção', 'despesas com pessoal', 'conferência da folha', 'férias e períodos aquisitivos', 'férias vencidas e a vencer',
  'nova férias', 'novo lançamento de alimentação', 'nova diária', 'gestão do ponto', 'abrir o ponto facial',
  /* parte 3 (V243): títulos e rótulos de botão que o desenho troca (o botão é o mesmo elemento e faz o mesmo; conferido em testar-vidro-pessoal-3.mjs) */
  'contratos', 'alterações salariais e contratuais', 'nova alteração', 'advertências', 'relatórios gerenciais', 'exportar pdf', 'exportar excel', 'desligamentos', 'novo desligamento', 'admissões', 'exames ocupacionais e aso', 'novo exame',
  'controle de usuários', 'autodiagnóstico do sistema', 'verificar agora',
  /* parte 5 (V245): o título do JB Inteligência vira o cabeçalho do painel lateral ("JB Inteligência · DP") */
  'jb inteligência']);
const escritas = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].map(([k, v]) => [k, JSON.stringify(v).length])));

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: sementeDP() });
  await page.goto(base + '/saida/claude.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const ir = async (r, t = 1100) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await page.waitForTimeout(t); };
  const q = (s) => page.evaluate((x) => !!document.querySelector(x), s);
  const n = (s) => page.evaluate((x) => document.querySelectorAll(x).length, s);
  const txt = (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
const nb = (s) => String(s).replace(/\s+/g, ' ');

  console.log('\n1. chave desligada: o de sempre');
  const antes = {};
  for (const r of ROTAS) {
    await ir(r, 800); const s1 = await page.evaluate(ver); await page.waitForTimeout(900); const s2 = await page.evaluate(ver);
    antes[r] = Object.fromEntries(Object.keys(s1).map((k) => [k, s1[k].filter((x) => s2[k].includes(x))]));   /* só o que ficou na tela depois que a lista terminou de se arrumar */
  }
  await ir('painel');
  ok(await page.evaluate(() => !document.body.classList.contains('vc-dp') && !document.querySelector('[class*="vdp-"]')), 'nenhuma peça nova e sem a classe vc-dp');
  const banco0 = await escritas(page);

  console.log('\n2. chave ligada: nada some; faixa e cabeçalho em todas as telas');
  await page.evaluate(() => definirVidro(true)); await page.waitForTimeout(1500);
  const banco1 = await escritas(page);
  const falta = [], semFaixa = [], semTrilha = [];
  for (const r of ROTAS) {
    await ir(r, 1000);
    const faltou = (d) => Object.keys(antes[r]).flatMap((k) => antes[r][k].filter((x) => !d[k].includes(x) && !TROCADAS.has(x) && !x.startsWith('olá,')));
    let perdido = faltou(await page.evaluate(ver));
    if (perdido.length) { await page.waitForTimeout(1800); perdido = faltou(await page.evaluate(ver)); }   /* tela que ainda estava carregando */
    perdido.forEach((x) => falta.push(r + ' › ' + x));
    if (!(await page.evaluate(() => document.body.classList.contains('vc-dp') && !!document.querySelector('#conteudo>.vdp-faixa a.on, #conteudo>.vdp-faixa a')))) semFaixa.push(r);
    if (await q('#conteudo>.sec-cab') && !(await q('#conteudo>.sec-cab .vdp-trilha')) && r !== 'ficha/f01') semTrilha.push(r);
  }
  ok(falta.length === 0, 'nas ' + ROTAS.length + ' telas do DP, todos os títulos, botões, abas, colunas e campos de antes continuam' + (falta.length ? ' (faltou: ' + falta.slice(0, 60).join('; ') + ')' : ''));
  ok(semFaixa.length === 0, 'faixa de módulos em todas as telas' + (semFaixa.length ? ' (faltou em: ' + semFaixa.join(', ') + ')' : ''));
  ok(semTrilha.length === 0, 'cabeçalho com trilha em toda tela que tem cabeçalho' + (semTrilha.length ? ' (faltou em: ' + semTrilha.join(', ') + ')' : ''));

  console.log('\n3. faixa de módulos');
  const abas = await (async () => { await ir('painel'); return page.evaluate(() => [...document.querySelectorAll('#conteudo>.vdp-faixa a')].map((a) => a.innerText.trim())); })();
  ok(abas.join('|') === 'Início|Pessoas|Ponto|Lançamentos|Folha|Férias|Afastamentos|Rescisões|Documentos|Relatórios', 'as 10 abas do desenho, na ordem: ' + abas.join(' | '));
  const destinos = [['Pessoas', /#\/funcionarios/], ['Ponto', /#\/ponto/], ['Lançamentos', /#\/lancar/], ['Folha', /#\/folha/], ['Férias', /#\/(ferias|feriasctrl)/], ['Afastamentos', /#\/afastamentos/], ['Rescisões', /#\/desligamentos/], ['Documentos', /#\/(documentos|termos|doc)/], ['Relatórios', /#\/relatorios/], ['Início', /#\/painel/]];
  for (const [nome, re] of destinos) {
    await page.evaluate((x) => [...document.querySelectorAll('#conteudo>.vdp-faixa a')].find((a) => a.innerText.trim() === x).click(), nome); await page.waitForTimeout(1100);
    const h = await page.evaluate(() => location.hash);
    const on = await txt('#conteudo>.vdp-faixa a.on');
    ok(re.test(h) && on === nome, `aba ${nome}: abre ${h} e fica marcada (${on})`);
  }
  await ir('config');
  ok((await txt('#conteudo>.vdp-faixa a.on')) === 'Empresa e sistema', 'em Configurações a aba "Empresa e sistema" aparece marcada (fora das 10, só quando a tela é dela)');
  await ir('ficha/f01');
  ok((await txt('#conteudo>.vdp-faixa a.on')) === 'Pessoas', 'a ficha fica em Pessoas');

  console.log('\n4. Início com os números reais');
  await ir('painel', 2200);
  const E = await page.evaluate(() => {
    const H = hoje(), M = H.slice(0, 7), P = DATA.funcionarios; const mesPas = mesMenos(M, 1);
    const ativos = P.filter((f) => f.situacao === 'Ativo');
    const dia = new Date(H + 'T12:00:00').getDay();
    const naoPrest = (f) => !/\bPJ\b|aut[oô]nomo \(pessoa|Prestador/i.test(f.tipoContratacao || '');
    const esp = dia === 0 || dia === 6 ? 0 : ativos.filter(naoPrest).length;
    const regs = DATA.diario.filter((x) => x.data === H && !/^falta/i.test(x.tipo || '') && x.entrada && ativos.some((f) => f.id === x.funcionarioId));
    const pres = new Set(regs.map((x) => x.funcionarioId)).size;
    const he = DATA.horasExtras.filter((x) => x.situacao !== 'Rejeitado');
    const hM = he.filter((x) => String(x.data).slice(0, 7) === M).reduce((a, x) => a + (+x.horas || 0), 0);
    const porSetor = {}; ativos.forEach((f) => { porSetor[f.setor] = (porSetor[f.setor] || 0) + 1; });
    const fol = DATA.folhas.find((x) => x.id === mesPas);
    const k = 1.29; const CLT = (t) => !/sem carteira|diarista|informal|PJ|aut[oô]nomo/i.test(t || '');
    const custoItens = fol ? Math.round(fol.itens.reduce((a, i) => a + (CLT(i.contratacao) ? (+i.fixo || 0) * k : (+i.fixo || 0)), 0) * 100) / 100 : 0;
    const resc = DATA.desligamentos.filter((r) => String(r.data).slice(0, 7) === mesPas).map(classificarRescisao).reduce((a, c) => a + c.custo, 0);
    let folha = 0; P.filter((f) => (f.situacao !== 'Desligado' || String(f.dataDesligamento || '').startsWith(M)) && f.admissao && f.admissao <= M + '-31' && (!f.dataDesligamento || f.dataDesligamento > M + '-31')).forEach((f) => { folha += extratoMes(f.id, M, {}).total || 0; });
    return { ativos: ativos.length, esp, pres, hM, porSetor, mesPas, custo: Math.round((custoItens + resc) * 100) / 100, folha: Math.round(folha * 100) / 100, nome: 'x' };
  });
  ok(await q('#conteudo>.vdp-home .vdp-cab h1') && /^(Bom dia|Boa tarde|Boa noite), /.test(await txt('#conteudo>.vdp-home h1')), 'cabeçalho do início com saudação e data: ' + await txt('#conteudo>.vdp-home h1'));
  const acoes = await page.evaluate(() => [...document.querySelectorAll('.vdp-home .vdp-cab .acoes .btn')].map((b) => b.innerText.trim()));
  ok(acoes.join('|') === 'Ponto facial|Lançar para funcionário|Nova admissão', 'botões do cabeçalho: ' + acoes.join(' | '));
  const ats = await page.evaluate(() => [...document.querySelectorAll('.vdp-ats .vdp-at b')].map((b) => b.innerText.trim()));
  ok(ats.join('|') === 'Ponto facial|Funcionários|Lançar|Folha do mês', 'quatro atalhos grandes: ' + ats.join(' | '));
  const num = (k) => txt(`.vdp-ind[data-vdp-ind="${k}"] .vdp-iv`);
  ok(String(E.ativos) === await num('ativos'), `Funcionários ativos = ${E.ativos} (conferido nos dados)`);
  ok((E.esp ? `${E.pres} de ${E.esp}` : '—') === await num('presentes'), `Presentes hoje = ${E.esp ? E.pres + ' de ' + E.esp : '—'} (conferido nos dados do ponto)`);
  const horasTxt = await num('horas');
  ok(nb(horasTxt) === nb(await page.evaluate((v) => fNum(v, 1) + ' h', E.hM)), `Horas extras no mês = ${horasTxt} (soma dos lançamentos não rejeitados do mês)`);
  const fv = await num('folha');
  ok(nb(fv) === nb(await page.evaluate((v) => fMoeda(v), E.folha)), `Folha estimada do mês = ${fv} (soma do extrato de cada pessoa)`);
  const setores = await page.evaluate(() => [...document.querySelectorAll('.vdp-st')].map((b) => [b.dataset.vdpSetor, +b.querySelector('em').textContent]));
  ok(setores.length === Object.keys(E.porSetor).length && setores.every(([s, k]) => E.porSetor[s] === k), 'Funcionários por setor: ' + setores.map((x) => x.join(' ')).join(', '));
  ok(await page.evaluate((v) => document.querySelector('.vdp-setores .vdp-n').textContent === String(v), E.ativos), 'total de "Funcionários por setor" = ativos');
  const nota = await txt('.vdp-custo .vdp-nota');
  ok(!!nota && nb(nota).includes(nb(await page.evaluate((v) => fMoeda(v), E.custo))), 'Custo com pessoal por mês: último mês fechado ' + (nota || '').slice(-40) + ' (folha × 1,29 + rescisões, calculado nos dados)');
  const al = await page.evaluate(() => ({ lin: document.querySelectorAll('.vdp-alertas .vdp-al').length, total: alertasVisiveis().filter((a) => !PREFS.lidas[a.key]).length, n: document.querySelector('.vdp-alertas .vdp-n').textContent }));
  ok(al.lin > 0 && al.lin <= 5 && al.n.startsWith(String(al.total)), `Alertas e pendências: ${al.lin} grupos, ${al.total} pendências no total`);
  ok((await n('.vdp-mod')) === 16, 'Módulos: 16 atalhos 4×4');
  ok(await page.evaluate(() => !!document.querySelector('#conteudo>.vdp-home ~ .c2-home, #conteudo>.c2-home, #conteudo .vc-lanc')), 'o que o início já tinha continua depois das peças novas (busca, lançamentos do setor)');

  console.log('\n   cada peça do início abre a tela de verdade');
  const clique = async (sel, re, desc, volta = true) => {
    await ir('painel', 900);
    await page.evaluate((s) => document.querySelector(s).click(), sel); await page.waitForTimeout(1100);
    const h = await page.evaluate(() => location.hash); ok(re.test(h), `${desc}: ${h}`);
  };
  await clique('.vdp-ats .vdp-at:nth-child(1)', /#\/pontoFacial/, 'atalho Ponto facial');
  await clique('.vdp-ats .vdp-at:nth-child(2)', /#\/funcionarios/, 'atalho Funcionários');
  await clique('.vdp-ats .vdp-at:nth-child(3)', /#\/lancar/, 'atalho Lançar');
  await clique('.vdp-ats .vdp-at:nth-child(4)', /#\/folha/, 'atalho Folha do mês');
  await clique('.vdp-ind[data-vdp-ind="presentes"]', /#\/ponto/, 'indicador Presentes hoje');
  await clique('.vdp-ind[data-vdp-ind="folha"]', /#\/folha/, 'indicador Folha estimada');
  await clique('.vdp-ind[data-vdp-ind="horas"]', /#\/horasExtras/, 'indicador Horas extras');
  await clique('.vdp-cab .acoes .btn:nth-child(2)', /#\/lancar/, 'botão Lançar para funcionário');
  const mods = [['Funcionários', /#\/funcionarios/], ['Ponto facial', /#\/pontoFacial/], ['Espelho de ponto', /#\/ponto/], ['Lançamentos', /#\/lancar/], ['Folha mensal', /#\/folha/], ['Folha quinzenal', /#\/quinzena/], ['Holerites', /#\/holerite/], ['Férias', /#\/ferias/],
    ['Afastamentos', /#\/afastamentos/], ['Rescisões', /#\/desligamentos/], ['Documentos', /#\/documentos/], ['Custo com pessoal', /#\/despesas/], ['Relatórios', /#\/relatorios/], ['Empresa e sistema', /#\/config/]];
  for (const [nome, re] of mods) {
    await ir('painel', 700);
    await page.evaluate((x) => [...document.querySelectorAll('.vdp-mod')].find((b) => b.dataset.vdpMod === x).click(), nome); await page.waitForTimeout(900);
    const h = await page.evaluate(() => location.hash); ok(re.test(h), `módulo ${nome}: ${h}`);
  }
  await ir('painel', 700); await page.click('.vdp-mod[data-vdp-mod="Admissão"]'); await page.waitForTimeout(1200);
  ok(await page.evaluate(() => /#\/funcionarios\/novo/.test(location.hash) && !!document.querySelector('.gaveta')), 'módulo Admissão e botão Nova admissão abrem o formulário de sempre');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  if (await q('#camada .veu')) { await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Descartar/.test(x.textContent)); if (b) b.click(); }); await page.waitForTimeout(500); }
  await ir('painel', 900);
  await page.evaluate(() => document.querySelector('.vdp-alertas .vdp-al .vdp-bt').click()); await page.waitForTimeout(1000);
  ok(await page.evaluate(() => /^#\/[a-zA-Z]+/.test(location.hash) && location.hash !== '#/painel'), 'botão do alerta leva ao lugar certo: ' + await page.evaluate(() => location.hash));
  await ir('painel', 900); const setorEsc = setores[0];
  await page.evaluate((s) => document.querySelector('.vdp-st[data-vdp-setor="' + s + '"]').click(), setorEsc[0]); await page.waitForTimeout(1300);
  const filt = await page.evaluate(() => ({ h: location.hash, linhas: document.querySelectorAll('.vdp-func .vdp-tab tbody tr').length, rod: document.querySelector('.vdp-func .vdp-trod span').textContent }));
  ok(filt.h === '#/funcionarios' && filt.linhas === setorEsc[1], `clicar no setor "${setorEsc[0]}" abre a lista já filtrada (${filt.linhas} de ${setorEsc[1]} linhas)`);

  console.log('\n5. Funcionários');
  const C = await page.evaluate(() => {
    const P = filtroSetor(DATA.funcionarios, (f) => f.setor); const at = P.filter((f) => f.situacao === 'Ativo');
    const cart = (f) => !/sem carteira|diarista|informal|PJ|aut[oô]nomo/i.test(f.tipoContratacao || '');
    return { todos: P.filter((f) => f.situacao !== 'Desligado').length, ativos: at.length, cc: at.filter(cart).length, sc: at.filter((f) => !cart(f)).length, exp: at.filter((f) => /experi/i.test(f.tipoContratacao || '')).length,
      fer: P.filter((f) => f.situacao === 'Em férias').length, afa: P.filter((f) => f.situacao === 'Afastado').length, des: P.filter((f) => f.situacao === 'Desligado').length };
  });
  await ir('funcionarios', 1300);
  const subs = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.vdp-func .vdp-sub')].map((b) => [b.dataset.vdpSub, +b.querySelector('em').textContent])));
  ok(['todos', 'ativos', 'cc', 'sc', 'exp', 'fer', 'afa', 'des'].every((k) => subs[k] === C[k]), 'contadores das subabas conferidos nos dados: ' + JSON.stringify(subs));
  for (const k of ['ativos', 'cc', 'sc', 'exp', 'fer', 'afa', 'des', 'todos']) {
    await page.evaluate((x) => document.querySelector('.vdp-func .vdp-sub[data-vdp-sub="' + x + '"]').click(), k); await page.waitForTimeout(1000);
    const r = await page.evaluate(() => ({ on: document.querySelector('.vdp-func .vdp-sub.on') && document.querySelector('.vdp-func .vdp-sub.on').dataset.vdpSub, rod: (document.querySelector('.vdp-func .vdp-trod span') || {}).textContent || '', vz: !!document.querySelector('.vdp-func .vdp-vz') }));
    const m = /de (\d+)/.exec(r.rod); const linhas = r.vz ? 0 : +m[1];
    ok(r.on === k && linhas === C[k], `subaba ${k}: filtra de verdade (${linhas} de ${C[k]}) e fica marcada`);
  }
  await page.evaluate(() => document.querySelector('.vdp-func .vdp-sub[data-vdp-sub="ativos"]').click()); await page.waitForTimeout(1000);
  const lin = await page.evaluate(() => { const tr = document.querySelector('.vdp-func .vdp-tab tbody tr'); const t = tr.innerText.replace(/\s+/g, ' ');
    return { t, av: !!tr.querySelector('.vdp-av'), selo: !!tr.querySelector('.vdp-selo'), th: [...document.querySelectorAll('.vdp-func .vdp-tab thead th')].map((x) => x.innerText.trim()) }; });
  ok(lin.av && lin.selo && lin.th.join('|') === 'Funcionário|Cargo|Setor|Contrato|Jornada|Ponto hoje|Salário|Situação', 'tabela do desenho: ' + lin.th.join(' | '));
  const sal = await page.evaluate(() => { const f = DATA.funcionarios.find((x) => x.situacao === 'Ativo'); return { nome: f.nome, v: fMoeda(S(f.id).salario) }; });
  ok(await page.evaluate((s) => [...document.querySelectorAll('.vdp-func .vdp-tab tbody tr')].some((tr) => tr.innerText.includes(s.nome) && tr.innerText.replace(/\s+/g, ' ').includes(s.v.replace(/\s+/g, ' '))), sal), 'salário da pessoa na linha: ' + sal.v);
  const ph = await page.evaluate(() => { const H = hoje(); const x = DATA.diario.find((r) => r.data === H && r.entrada && !r.saida && DATA.funcionarios.find((f) => f.id === r.funcionarioId && f.situacao === 'Ativo')); if (!x) return null;
    const nome = nomeF(x.funcionarioId); const tr = [...document.querySelectorAll('.vdp-func .vdp-tab tbody tr')].find((t) => t.innerText.includes(nome)); return { esperado: 'entrou ' + x.entrada, linha: tr ? tr.innerText.replace(/\s+/g, ' ') : '' }; });
  ok(!ph || ph.linha.includes(ph.esperado), 'ponto de hoje vem do diário' + (ph ? ': ' + ph.esperado : ' (hoje sem registros: fim de semana)'));
  /* linha abre a ficha; pesquisa; ordem */
  const prim = await page.evaluate(() => document.querySelector('.vdp-func .vdp-tab tbody tr').dataset.vdpF);
  await page.click('.vdp-func .vdp-tab tbody tr'); await page.waitForTimeout(1000);
  ok(await page.evaluate((id) => location.hash === '#/ficha/' + id, prim), 'tocar numa linha abre a ficha da pessoa');
  await ir('funcionarios', 1100);
  await page.fill('.vdp-func .vdp-bq', 'Cecília'); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => { const l = [...document.querySelectorAll('.vdp-func .vdp-tab tbody tr')]; return l.length >= 1 && l.every((t) => /Cecília/.test(t.innerText)) && /Cecília/.test(document.querySelector('.vdp-func .vdp-bq').value); }), 'pesquisa filtra a lista de verdade e a lista de sempre usa o mesmo filtro');
  await page.fill('.vdp-func .vdp-bq', ''); await page.waitForTimeout(1500);
  await page.click('.vdp-func [data-vdp-ord="nome"]'); await page.waitForTimeout(900);
  const nomes = await page.evaluate(() => [...document.querySelectorAll('.vdp-func .vdp-tab tbody tr td:first-child b')].map((b) => b.textContent));
  ok(nomes.length > 1 && nomes.join('|') === [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join('|'), 'ordenar pelo cabeçalho "Funcionário" ordena de verdade');
  ok(await page.evaluate(() => { const d = document.querySelector('details.vdp-antigo'); return !!d && !!d.querySelector('table.tbl') && !!d.querySelector('#fq') && d.querySelector('table.tbl tbody').rows.length > 0; }), '"Lista completa de sempre" continua na tela, com filtros, colunas e ações');
  const cab = await page.evaluate(() => [...document.querySelectorAll('#conteudo>.sec-cab .acoes .btn')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
  ok(['Importar planilha', 'Exportar ▾', 'Lançar falta', 'Lançar vale', 'Novo funcionário', 'Nova admissão'].every((x) => cab.includes(x)), 'botões do cabeçalho: ' + cab.join(' | '));
  await page.click('#conteudo>.sec-cab .acoes [data-vdp-adm]'); await page.waitForTimeout(1100);
  ok(await page.evaluate(() => /#\/funcionarios\/novo/.test(location.hash) && !!document.querySelector('.gaveta')), '"Nova admissão" abre o formulário de cadastro de sempre');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  if (await q('#camada .veu')) { await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Descartar/.test(x.textContent)); if (b) b.click(); }); await page.waitForTimeout(500); }
  /* sem permissão de salário: a tabela nova não mostra salário (a antiga também não mostra) */
  await ir('funcionarios', 1000);
  await page.evaluate(() => { window.__canEdit = APP.canEdit; APP.canEdit = false; renderTela(); }); await page.waitForTimeout(1400);
  ok(await page.evaluate(() => !document.querySelector('.vdp-func .vdp-tab') || ![...document.querySelectorAll('.vdp-func .vdp-tab thead th')].some((th) => /Salário/.test(th.innerText)) && !/R\$/.test(document.querySelector('.vdp-func .vdp-tab').innerText)), 'perfil sem permissão de salário: a lista não mostra salário');
  await ir('painel', 1800);
  ok(await page.evaluate(() => { const i = document.querySelector('.vdp-ind[data-vdp-ind="folha"]'); return !i || !/R\$ ?\d/.test(i.innerText); }), 'perfil sem permissão de salário: o início não mostra a folha em reais');
  await page.evaluate(() => { APP.canEdit = window.__canEdit; renderTela(); }); await page.waitForTimeout(900);

  console.log('\n6. Ficha');
  await ir('ficha/f01', 1500);
  const F = await page.evaluate(() => {
    const f = DATA.funcionarios.find((x) => x.id === 'f01'); const H = hoje(); const ano = H.slice(0, 4);
    const faltas = DATA.diario.filter((x) => x.funcionarioId === 'f01' && String(x.data).slice(0, 4) === ano && /^falta/i.test(x.tipo || '')).length;
    const dias = DATA.diario.filter((x) => x.funcionarioId === 'f01').map((x) => x.data).sort().slice(-5);
    return { sal: fMoeda(S('f01').salario), faltas, nome: f.nome, ult5: dias.length };
  });
  ok(await page.evaluate(() => /^Setor Pessoal › Funcionários › matrícula /.test(document.querySelector('.fx-topo .vdp-trilha').innerText.replace(/\s+/g, ' '))), 'trilha da ficha: Setor Pessoal › Funcionários › matrícula');
  const ks = await page.evaluate(() => [...document.querySelectorAll('.vdp-fres .vdp-fk')].map((k) => [k.querySelector('.vdp-fkr').innerText.trim(), k.querySelector('.vdp-fkv').innerText.trim()]));
  ok(ks.length === 5 && ks.map((k) => k[0]).join('|') === 'Salário|Férias|Banco de horas|Faltas no ano|Produção no mês', 'cinco indicadores do desenho: ' + ks.map((k) => k.join(' ')).join(' · '));
  ok(nb(ks[0][1]) === nb(F.sal), 'Salário = ' + F.sal + ' (do cadastro)');
  ok(ks[3][1] === String(F.faltas), 'Faltas no ano = ' + F.faltas + ' (contadas no diário)');
  ok(await n('.vdp-semana tbody tr') === Math.min(5, F.ult5) || (await n('.vdp-semana tbody tr')) >= 1, 'ponto da semana: ' + await n('.vdp-semana tbody tr') + ' dias do diário');
  ok(await page.evaluate(() => [...document.querySelectorAll('.vdp-tl li b')].some((b) => /Admissão/.test(b.textContent))), 'linha do tempo com a admissão e os fatos da pessoa');
  const pills = await page.evaluate(() => [...document.querySelectorAll('.vdp-fsub [data-vdp-fp]')].map((b) => b.dataset.vdpFp));
  ok(['resumo', 'cad', 'ctr', 'ponto', 'lanc', 'hol', 'fer', 'afa', 'doc', 'his'].every((k) => pills.includes(k)), 'subabas do desenho: ' + pills.join(', '));
  const abaDe = { cad: 'cadastro', lanc: 'lancamentos', doc: 'documentos', his: 'historico', dir: 'direitos', dis: 'disciplinar', resumo: 'resumo' };
  for (const [p, a] of Object.entries(abaDe)) {
    await ir('ficha/f01', 900);
    if (!(await q(`.vdp-fsub [data-vdp-fp="${p}"]`))) { ok(false, 'subaba ' + p + ' ausente'); continue; }
    await page.click(`.vdp-fsub [data-vdp-fp="${p}"]`); await page.waitForTimeout(1000);
    ok(await page.evaluate((x) => location.hash.startsWith('#/ficha/f01') && (x === 'resumo' || location.hash.endsWith('/' + x)), a), `subaba ${p} abre a aba "${a}" da ficha de sempre`);
  }
  const alvo = { ponto: /#\/ponto/, hol: /#\/holerite/, fer: /#\/feriasvenc\/f01/, afa: /#\/afastamentos/ };
  for (const [p, re] of Object.entries(alvo)) {
    await ir('ficha/f01', 900); await page.click(`.vdp-fsub [data-vdp-fp="${p}"]`); await page.waitForTimeout(1000);
    ok(re.test(await page.evaluate(() => location.hash)), `subaba ${p} abre a tela de verdade: ${await page.evaluate(() => location.hash)}`);
  }
  await ir('ficha/f01', 900); await page.click(`.vdp-fsub [data-vdp-fp="ponto"]`); await page.waitForTimeout(1100);
  ok(await page.evaluate(() => UIP.func === 'f01' || /Aurora/.test((document.querySelector('#pnF option:checked') || {}).textContent || '')), 'a subaba Ponto já abre o espelho da própria pessoa');
  await ir('ficha/f01', 900); await page.click('.fx-topo [data-vdp-imp]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__imprimiu === 1), '"Imprimir ficha" imprime a ficha');
  ok(await page.evaluate(() => { const a = document.querySelector('.fx-topo [data-vdp-wa]'); return !a || /^https:\/\/wa\.me\/55\d{10,11}$/.test(a.href); }), '"WhatsApp" abre o telefone da ficha');
  ok(await page.evaluate(() => ['Editar cadastro', 'Direitos', 'Extrato do mês', 'Holerite', 'Lançar'].every((t) => [...document.querySelectorAll('.fx-topo .acoes .btn')].some((b) => b.innerText.trim() === t))), 'botões de sempre da ficha continuam');

  console.log('\n7. Alertas');
  await ir('alertas', 1500);
  const A = await page.evaluate(() => { const t = alertasVisiveis(); const nao = t.filter((a) => !PREFS.lidas[a.key]); return { alta: nao.filter((a) => a.prio === 'alta').length, media: nao.filter((a) => a.prio === 'media').length, total: nao.length }; });
  const kA = await page.evaluate(() => [...document.querySelectorAll('.vdp-alt2 .vdp-fks3 .vdp-fkv')].map((e) => +e.textContent));
  ok(kA[0] === A.alta && kA[1] === A.media, `números: urgentes ${kA[0]} = ${A.alta}, atenção ${kA[1]} = ${A.media} (conferidos no motor de alertas)`);
  const areas = await page.evaluate(() => [...document.querySelectorAll('.vdp-alt2 [data-vdp-area]')].map((b) => [b.dataset.vdpArea, +b.querySelector('em').textContent]));
  ok(areas[0][1] === A.total && areas.slice(1).reduce((a, x) => a + x[1], 0) === A.total, 'filtros por área somam o total (' + areas.map((x) => x.join(' ')).join(', ') + ')');
  const ar = areas.find((x) => x[0] === 'Exames') || areas[1];
  await page.click(`.vdp-alt2 [data-vdp-area="${ar[0]}"]`); await page.waitForTimeout(700);
  ok(await n('.vdp-alt2 tbody tr') === ar[1], `filtro "${ar[0]}" mostra só as ${ar[1]} dessa área`);
  await page.click('.vdp-alt2 [data-vdp-area=""]'); await page.waitForTimeout(500);
  const key = await page.evaluate(() => document.querySelector('.vdp-alt2 tbody tr').dataset.vdpAl);
  await page.click(`.vdp-alt2 [data-vdp-lido="${key.replace(/"/g, '\\"')}"]`); await page.waitForTimeout(1200);
  ok(await page.evaluate((k) => PREFS.lidas && PREFS.lidas[k] === true, key), 'marcar como lido grava a mesma preferência da tela antiga (PREFS.lidas)');
  ok((await n('.vdp-alt2 tbody tr')) === A.total - 1, 'a pendência lida sai da lista (como na tela antiga)');
  await page.check('.vdp-alt2 [data-vdp-lidas]'); await page.waitForTimeout(600);
  await page.click(`.vdp-alt2 [data-vdp-lido="${key.replace(/"/g, '\\"')}"]`); await page.waitForTimeout(1200);
  ok(await page.evaluate((k) => !(PREFS.lidas && PREFS.lidas[k]), key), 'marcar como não lido desfaz');
  await ir('alertas', 1200);
  const rota = await page.evaluate(() => { const a = alertasVisiveis().filter((x) => !PREFS.lidas[x.key]).sort((x, y) => ({ alta: 0, media: 1, baixa: 2 }[x.prio] - { alta: 0, media: 1, baixa: 2 }[y.prio]))[0]; return a.rota; });
  await page.click('.vdp-alt2 tbody tr .vdp-ib[data-vdp-abrir]'); await page.waitForTimeout(1000);
  ok(await page.evaluate((r) => location.hash === r, rota), 'abrir leva ao lugar certo: ' + rota);
  await ir('alertas', 1200);
  ok(await page.evaluate(() => { const d = document.querySelector('details.vdp-antigo'); return !!d && !!d.querySelector('#fPrio') && !!d.querySelector('.alerta-it'); }), 'lista de sempre (prioridade, lidas, marcar como lido) continua na tela');

  console.log('\n7b. Variações mês a mês (a tela só abre para quem o programa libera; aqui no modo local)');
  await page.evaluate(() => { window.__modo = APP.modo; APP.modo = 'local'; });
  await ir('dpvariacoes', 1800);
  const V = await page.evaluate(() => {
    const H = hoje(), M = H.slice(0, 7), Mp = mesMenos(M, 1); const P = filtroSetor(DATA.funcionarios, (f) => f.setor);
    const tot = (m) => { let s = 0; P.filter((f) => (f.situacao !== 'Desligado' || String(f.dataDesligamento || '').startsWith(m)) && f.admissao && f.admissao <= m + '-31' && (!f.dataDesligamento || f.dataDesligamento > m + '-31')).forEach((f) => { s += extratoMes(f.id, m, {}).total || 0; }); return Math.round(s * 100) / 100; };
    return { a: tot(Mp), b: tot(M) };
  });
  const linhasV = await page.evaluate(() => [...document.querySelectorAll('.vdp-var tbody tr')].map((tr) => [...tr.cells].map((c) => c.innerText.replace(/\s+/g, ' ').trim())));
  ok(linhasV.length === 6 && linhasV.map((l) => l[0]).join('|') === 'Salários|Horas extras|Faltas descontadas|Produção (por grade)|Diaristas|Total', 'tabela "mês × mês anterior" com as linhas do desenho: ' + linhasV.map((l) => l[0]).join(', '));
  const totV = linhasV[5];
  ok(nb(totV[1]) === nb(await page.evaluate((v) => fMoeda(v), V.a)) && nb(totV[2]) === nb(await page.evaluate((v) => fMoeda(v), V.b)), `Total: ${totV[1]} → ${totV[2]} (conferido pela soma do extrato de cada pessoa)`);
  ok(await page.evaluate(() => !!document.querySelector('.vr-dp') && document.querySelectorAll('.vdp-var').length === 1), 'a tela de variações de sempre continua depois da tabela nova');
  await page.evaluate(() => { APP.modo = window.__modo; });
  await ir('painel', 800);

  console.log('\n8. janela Módulos');
  await ir('painel', 1000);
  await page.click('header.top .c3-rot'); await page.waitForTimeout(500);
  ok(await q('.vdp-veu .vdp-mg'), 'o botão Módulos do alto abre a janela nova');
  const nTodos = await n('.vdp-mc li');
  await page.fill('.vdp-mq', 'holerite'); await page.waitForTimeout(400);
  const vis = await page.evaluate(() => [...document.querySelectorAll('.vdp-mc li:not([hidden])')].map((l) => l.textContent.trim()));
  ok(vis.length >= 1 && vis.length < nTodos && vis.every((x) => /holerite/i.test(x)), 'a busca reduz a lista: ' + vis.join(', '));
  await page.click('.vdp-mc li:not([hidden]) button'); await page.waitForTimeout(1100);
  ok(await page.evaluate(() => !document.querySelector('.vdp-veu') && /#\/holerite/.test(location.hash)), 'tocar numa função abre a tela e fecha a janela');
  await ir('painel', 900); await page.click('.vdp-home [data-vdp-todas]'); await page.waitForTimeout(400); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await q('.vdp-veu')), '"Todas as funções" abre a janela e Esc fecha');
  await page.click('header.top .c3-rot'); await page.waitForTimeout(400); await page.click('.vdp-veu [data-vdp-menu]'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => !document.querySelector('.vdp-veu') && [...document.querySelectorAll('header.top .c2-op')].some((o) => o.offsetParent !== null)), 'o menu completo de sempre continua pelo botão "Ver o menu completo"');
  await page.keyboard.press('Escape'); await page.mouse.click(600, 600); await page.waitForTimeout(300);

  console.log('\n9. leitura, erros e desligar');
  const banco2 = await escritas(page);
  const novos = JSON.parse(banco2).map((x) => x[0]).filter((k) => !JSON.parse(banco0).some((y) => y[0] === k) && !/^pontoEventos\//.test(k));   /* abrir a tela Ponto facial já registrava a abertura (comportamento de antes) */
  ok(novos.every((k) => k === 'data/users/u_DONO/prefs'), 'navegar, filtrar, pesquisar e abrir não gravou nada novo (só a preferência da chave e o "lido" que o próprio teste marcou)' + (novos.length ? ' [' + novos.join(', ') + ']' : ''));
  /* o observador não roda com a tela parada */
  await ir('painel', 2500);
  const mut = await page.evaluate(() => new Promise((res) => { let k = 0; const o = new MutationObserver((l) => { k += l.length; }); o.observe(document.getElementById('conteudo'), { childList: true, subtree: true }); setTimeout(() => { o.disconnect(); res(k); }, 1500); }));
  ok(mut === 0, 'com a tela parada nada é redesenhado (' + mut + ' mudanças em 1,5 s)');
  ok(erros.length === 0, 'nenhum erro de página' + (erros.length ? ': ' + erros[0] : ''));
  await page.evaluate(() => definirVidro(false)); await page.waitForTimeout(1500);
  await ir('painel', 1200);
  const resto = await page.evaluate(() => [...document.querySelectorAll('[class*="vdp-"]')].slice(0, 4).map((e) => e.tagName + '.' + e.className).join(', ') + (document.body.classList.contains('vc-dp') ? ' [vc-dp]' : ''));
  ok(resto === '', 'desligar a chave volta ao de sempre, sem peças novas' + (resto ? ' (sobrou: ' + resto + ')' : ''));
  await ir('funcionarios', 1000);
  const resto2 = await page.evaluate(() => [...document.querySelectorAll('[class*="vdp-"]')].slice(0, 4).map((e) => e.tagName + '.' + e.className).join(', '));
  ok(resto2 === '' && (await page.evaluate(() => !!document.querySelector('table.tbl'))), 'a lista de funcionários volta a ser a de sempre' + (resto2 ? ' (sobrou: ' + resto2 + ')' : ''));

  console.log('\n10. celular (390 px)');
  await page.evaluate(() => definirVidro(true)); await page.waitForTimeout(1200);
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(500);
  for (const r of ['painel', 'funcionarios', 'ficha/f01', 'alertas', 'folha']) {
    await ir(r, 1500);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, fx: !!document.querySelector('.vdp-faixa') }));
    ok(w.sw <= w.iw + 1 && w.fx, `${r}: sem rolagem lateral (${w.sw} ≤ ${w.iw}) e com a faixa`);
  }
  await ir('painel', 1200);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.vdp-inds')).gridTemplateColumns.split(' ').length === 2), 'indicadores em duas colunas no celular (V302)');
  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
