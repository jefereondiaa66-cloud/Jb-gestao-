#!/usr/bin/env node
// Teste de ponta a ponta do controle de lenha V182 (regras do Jeferson de 28/11/2026), no programa REAL
// (saida/claude.html) num Chromium com banco central simulado. Nada sai para a internet. Só dados fictícios (ZZ…).
//   · compra com perda padrão de 6%: só a lenha boa entra em m³, o valor pago entra inteiro
//   · custo médio ponderado móvel a cada entrada; queima pelo custo médio do momento
//   · indicadores (milheiros enfornados e bons, lenha por milheiro, dias de estoque) e conferência de m³ e R$
//   · medição do pátio: dentro da tolerância só registra; fora dela avisa e ajusta como perda extra, sem mudar a média
//   · Controladoria recebe a lenha queimada e a perdida (m³)
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-v182.mjs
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
const perto = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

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
    const estoura = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    const toasts = () => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent));

    /* ---------- dados fictícios: mês passado inteiro (estoque inicial, 2 compras, 2 queimas) ---------- */
    const M = await page.evaluate(async () => {
      const m = mesMenos(mesAtual(), 1); const d = (n) => m + '-' + String(n).padStart(2, '0');
      const agora = new Date().toISOString(); const c = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, alteradoPor: 'u_DONO' };
      await salvarCfg({ ...clone(CFG), lenha: { ...(CFG.lenha || {}), mesInicial: m, perdaNormal: 6, perdaDesde: '', tolMedicao: 5, alertaMilBom: 10 } });
      await gravar('produtos', { id: 'zzp1', setor: 'lenha', nome: 'ZZ Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo', ...c }, null);
      await gravar('fornecedores', { id: 'zzf1', setor: 'lenha', tipoPessoa: 'Física', nome: 'ZZ Fornecedor', situacao: 'Ativo', ...c }, null);
      await gravar('locais', { id: 'zzl1', setor: 'lenha', nome: 'ZZ Forno 1', tipo: 'Forno', situacao: 'Ativo', ...c }, null);
      /* estoque inicial: 100 m³ valendo R$ 6.000,00 (antes do mês inicial) */
      await gravar('estoqueMov', { id: 'zzm0', setor: 'lenha', tipo: 'Entrada', produtoId: 'zzp1', quantidade: 100, delta: 100, anterior: 0, atual: 100, unidade: 'm³', data: mesMenos(m, 1) + '-28', hora: '08:00', motivo: 'ZZ estoque inicial', valorEntrada: 6000, ...c }, null);
      const compra = (id, n, dia, q, total) => gravar('compras', { id, tipoOp: 'compra', numero: n, setor: 'lenha', data: d(dia), hora: '08:30', fornecedorId: 'zzf1', fornecedor: { nome: 'ZZ Fornecedor', doc: '' },
        itens: [{ produtoId: 'zzp1', nome: 'ZZ Lenha', unidade: 'm³', qtd: q, preco: total / q, total, baixaEstoque: true }], subtotal: total, desconto: 0, frete: 0, outros: 0, total,
        forma: 'Dinheiro', condicao: 'À vista', vencimento: d(dia), pagamentos: [], status: 'Concluída', fiscal: { status: 'Pendente' }, ...c }, null);
      await compra('zzc1', 1, 2, 100, 6700);   /* 100 m³ por R$ 6.700,00 → 94 m³ de lenha boa */
      await compra('zzc2', 2, 15, 50, 4000);   /* 50 m³ por R$ 4.000,00 → 47 m³ */
      const queima = (id, dia, enf, bons) => gravar('consumos', { id, setor: 'lenha', produtoId: 'zzp1', localId: 'zzl1', quantidade: Math.round(enf * 1.03 * 1000) / 1000, unidade: 'm³', data: d(dia), hora: '17:00', milheirosEnfornados: enf, milheiros: bons, fornada: 'ZZ fornada ' + id, ...c }, null);
      await queima('zzq1', 10, 58, 55);   /* 59,74 m³ */
      await queima('zzq2', 20, 50, 48);   /* 51,50 m³ */
      return m;
    });
    await page.waitForFunction(() => DATA.compras.filter((c) => c.id.startsWith('zzc')).length === 2 && DATA.consumos.filter((c) => c.id.startsWith('zzq')).length === 2 && DATA.estoqueMov.some((x) => x.id === 'zzm0') && CFG.lenha && +CFG.lenha.perdaNormal === 6, null, { timeout: 10000 });

    /* ---------- a conta (esperado calculado aqui, à mão) ---------- */
    const cm1 = (6000 + 6700) / (100 + 94);                       /* depois da 1ª compra */
    const q1 = 59.74, v1 = 6000 + 6700 - q1 * cm1;
    const cm2 = (v1 + 4000) / (100 + 94 - q1 + 47);                 /* depois da 2ª compra */
    const q2 = 51.5, fim = 100 + 94 + 47 - q1 - q2, vf = v1 + 4000 - q2 * cm2;
    const R = await page.evaluate((m) => { const L = LENHA_V50.calcLenha(); const r = L.rows.find((x) => x.m === m); return { r, qs: L.queimas.filter((x) => x.c.id.startsWith('zzq')).map((x) => ({ id: x.c.id, cu: x.cu, custo: x.custo })) }; }, M);
    ok(perto(R.r.cq, 150) && perto(R.r.perdaM3, 9) && perto(R.r.boa, 141) && perto(R.r.cv, 10700), 'mês: 150 m³ comprados, 9 m³ de perda (6%), 141 m³ de lenha boa, R$ 10.700,00 inteiros');
    ok(perto(R.qs.find((x) => x.id === 'zzq1').cu, cm1) && perto(R.qs.find((x) => x.id === 'zzq2').cu, cm2), 'cada queima saiu pelo custo médio do momento (móvel a cada compra)');
    ok(perto(R.r.qq, q1 + q2) && perto(R.r.custo, q1 * cm1 + q2 * cm2, 1e-6) && perto(R.r.fim, fim) && perto(R.r.vf, vf, 1e-6), 'queima, estoque final e valor final conferem com a conta à mão');
    ok(perto(R.r.difM3, 0) && perto(R.r.difRS, 0, 1e-6), 'm³ e R$ do mês fecham');
    ok(perto(R.r.enf, 108) && perto(R.r.m3Enf, 1.03) && perto(R.r.bons, 103) && perto(R.r.m3Bom, (q1 + q2) / 103) && perto(R.r.aMais, (q1 + q2) / 103 - 1.03), 'indicadores: 108 milheiros enfornados (1,03 m³ cada), 103 bons e a lenha a mais pelas perdas');
    ok(perto(await page.evaluate(() => saldoP('zzp1')), fim), 'saldo do estoque igual ao do controle de lenha (só a lenha boa entrou)');
    ok(perto(await page.evaluate(() => LENHA_V111.saldosLocais().total), fim), 'estoque por local: total igual');

    /* ---------- tela ---------- */
    await ir('#/setor-lenha'); await ir('#/lcusto', 900);
    const tela = await page.evaluate(() => ({ t: document.body.textContent, med: !!document.querySelector('#lcMed'), cfg: !!document.querySelector('#lcCfg') }));
    ok(/Lenha boa/.test(tela.t) && /Indicadores do mês/.test(tela.t) && /Custo do m³/.test(tela.t) && /no momento dela/.test(tela.t) && /m³ e R\$ fecham/.test(tela.t), 'Custo da lenha: estoque e custo mês a mês, indicadores e queimas com o custo do momento');
    ok(/perda padrão da compra 6/.test(tela.t) && /1,03 m³ por milheiro enfornado/.test(tela.t), 'configuração mostra a perda de 6% e o consumo padrão de 1,03');
    ok(tela.med && tela.cfg, 'botões Medição do pátio e Configuração');
    ok(!(await estoura()), 'a tela não estoura a largura');
    const rod = await page.evaluate(() => {
      const ts = [...document.querySelectorAll('#conteudo table.tbl')];
      const qs = ts.find((t) => /Fornada/.test(t.tHead ? t.tHead.textContent : '') && /Custo do m³/.test(t.tHead ? t.tHead.textContent : ''));
      const ind = ts.find((t) => /Lenha a mais pelas perdas/.test(t.tHead ? t.tHead.textContent : ''));
      const Q = LENHA_V50.calcLenha().queimas; const q = Q.reduce((a, x) => a + x.q, 0), cu = Q.reduce((a, x) => a + x.custo, 0);
      const f = qs && qs.tFoot ? [...qs.tFoot.rows[0].cells].map((c) => c.textContent.trim()) : [];
      const mes = ts.find((t) => /Lenha boa/.test(t.tHead ? t.tHead.textContent : ''));
      const res = document.querySelector('#conteudo .resumo.lcu-res');
      return { proprio: !!(qs && qs.tFoot && !qs.tFoot.classList.contains('tot51')), medio: f[5] === fMoeda(cu / q), custo: f[6] === fMoeda(cu), indSem: !!ind && !ind.tFoot,
        tabelas: !!mes && !!ind && !mes.classList.contains('lc') && !ind.classList.contains('lc'), resumo: !!res && getComputedStyle(res).display !== 'none' && res.getBoundingClientRect().height > 40 };
    });
    ok(rod.proprio && rod.medio && rod.custo, 'queimas: o total traz o custo do m³ pela média ponderada (custo ÷ m³), sem somar os custos de cada queima');
    ok(rod.indSem, 'indicadores do mês: sem linha de total (cada coluna é uma divisão do mês)');
    ok(rod.tabelas, 'estoque mês a mês e indicadores continuam tabelas (não viram cartões de lista)');
    ok(rod.resumo, 'os indicadores do topo aparecem (também no celular)');

    /* ---------- medição do pátio ---------- */
    const teo = await page.evaluate((m) => LENHA_V50.teorico(m + '-' + String(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()).padStart(2, '0')), M);
    ok(perto(teo, fim), 'estoque teórico no fim do mês = saldo calculado');
    const medir = async (q, botao) => {
      await page.evaluate((m) => LENHA_V50.medirPatio(m), M);
      await page.waitForSelector('body>.veu #mpQ');
      await page.fill('body>.veu #mpQ', String(q)); await page.waitForTimeout(150);
      const st = await page.evaluate(() => ({ aj: !document.querySelector('body>.veu [data-aj]').hidden, txt: document.querySelector('#mpRes').textContent }));
      await page.click(`body>.veu [${botao}]`); await page.waitForTimeout(900);
      return st;
    };
    let st = await medir(Math.round(fim * 1.02 * 100) / 100, 'data-so');   /* 2% a mais: dentro da tolerância */
    ok(!st.aj && /Dentro da tolerância/.test(st.txt), 'medição 2% acima: dentro da tolerância, sem oferecer ajuste');
    let meds = await page.evaluate(() => DATA.estoqueMov.filter((x) => x.tipo === 'Medição'));
    ok(meds.length === 1 && meds[0].delta === 0 && meds[0].medicao && perto(meds[0].medicao.teorico, Math.round(fim * 1000) / 1000, 0.001), 'medição registrada como lançamento de estoque sem mexer no saldo');
    ok(perto(await page.evaluate(() => saldoP('zzp1')), fim), 'saldo continua o teórico');
    const medido = Math.round(fim * 0.9 * 100) / 100;                 /* 10% a menos: passou da tolerância */
    const pendMed = () => page.evaluate(() => window.LEMBRETES_V61().filter((x) => x.setor === 'Lenha' && /Medição do pátio passou/.test(x.titulo)).length);
    if (vp.nome === 'computador') {                                   /* no computador: "Gravar e ajustar" direto na medição */
      st = await medir(medido, 'data-aj');
      ok(st.aj && /Passou da tolerância/.test(st.txt), 'medição 10% abaixo: avisa e oferece o ajuste');
    } else {                                                          /* no celular: só registra, vira pendência, e ajusta pelo botão da tabela */
      st = await medir(medido, 'data-so');
      ok(st.aj && /Passou da tolerância/.test(st.txt), 'medição 10% abaixo: avisa e oferece o ajuste');
      ok(await pendMed() === 1, 'pendências: a medição fora da tolerância aparece no botão Pendências (setor Lenha)');
      await ir('#/lcusto', 900);
      await page.click('#conteudo [data-ajmed]'); await page.waitForSelector('body>.veu [data-ok]');
      await page.click('body>.veu [data-ok]'); await page.waitForTimeout(900);
    }
    ok(await pendMed() === 0, 'depois do ajuste a pendência da medição some');
    const A = await page.evaluate((m) => { const aj = DATA.estoqueMov.filter((x) => x.tipo === 'Ajuste' && x.medicaoId); const L = LENHA_V50.calcLenha(); const r = L.rows.find((x) => x.m === m); return { aj, r, saldo: saldoP('zzp1') }; }, M);
    ok(A.aj.length === 1 && perto(A.aj[0].delta, Math.round((medido - fim) * 1000) / 1000, 0.002) && /perda extra/.test(A.aj[0].motivo), 'ajuste ligado à medição: perda extra da diferença');
    ok(perto(A.saldo, medido, 0.002) && perto(A.r.fim, medido, 0.002), 'saldo e estoque do mês = o medido');
    ok(perto(A.r.cm, cm2, 1e-9) && perto(A.r.perdaExtra, fim - medido, 0.002) && perto(A.r.difRS, 0, 1e-6), 'o ajuste não mudou o custo médio e o R$ continua fechando');
    await ir('#/lcusto', 900);
    ok(/perda extra de/.test(await page.evaluate(() => document.body.textContent)), 'indicadores mostram a perda extra da medição');
    await page.screenshot({ path: join(RAIZ, `saida/lenha-v182-${vp.nome}.png`), fullPage: true });

    /* ---------- Controladoria ---------- */
    const S = await page.evaluate((m) => window.CONTROLADORIA.setoresMes(m).v, M);
    ok(perto(S.lenha, Math.round((q1 * cm1 + q2 * cm2) * 100) / 100, 0.011) && perto(S.lenhaUsadaSt, Math.round((q1 + q2) * 1000) / 1000, 0.001), 'Controladoria: custo da lenha e lenha queimada (m³) do mês');
    ok(perto(S.lenhaPerdaSt, Math.round((9 + fim - medido) * 1000) / 1000, 0.003), 'Controladoria: lenha perdida = perda padrão + perda extra da medição (m³)');
    ok(S.estLenha > 0 && perto(S.estLenha, Math.round(A.r.vf * 100) / 100, 0.011), 'Controladoria: estoque de lenha no fim do mês');

    ok(!(await toasts()).some((t) => /erro|falhou|não foi possível/i.test(t)), 'nenhum aviso de erro na tela');
    ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
