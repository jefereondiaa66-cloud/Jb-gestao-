#!/usr/bin/env node
// Teste de ponta a ponta da V237 (auditoria do Setor de Extração de Barro), no navegador, com o programa REAL (saida/claude.html)
// e o banco central simulado (scripts/lib/servidor-falso.mjs). Dados FICTÍCIOS, só em memória: nunca toca nos dados reais.
// Confere as correções da auditoria: diária uma por dia, preço do diesel do tanque, início do estoque, lançamento só de máquinas,
// avisos de repetição, nomes dos lançamentos, relatório "Lançamentos do setor", comprovante e voltar, chegada do diesel e celular.
// Uso: node scripts/construir.mjs && node scripts/testar-barro-v237.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const dia = (n) => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hoje = dia(0);
/* dois dias dentro do mês; no começo do mês os dois caem em hoje (o teste do início do estoque fica mais fraco, os outros não mudam) */
const [D1, D2] = +hoje.slice(8, 10) >= 3 ? [dia(-2), dia(-1)] : [hoje, hoje];
const R = (min) => ({ criadoEm: '2026-01-02T12:' + String(min).padStart(2, '0') + ':00.000Z', criadoPor: 'u_DONO' });
const MAQ = { localId: 'l_esc', operador: 'Operador Teste', horIni: 100, horFim: 106, horas: 6, litrosAuto: false, tanque: false, litros: 0, precoLitro: 0, propriedade: 'Própria', manutHora: 0, deprecHora: 0, aluguelHora: 0, valorHora: 0 };
const BASE = { responsavel: 'Teste', obs: '', mo: { modo: 'hora', hora: 0, diaria: 0 }, diarias: {}, outros: [], maquinas: [] };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['barro', hoje.slice(0, 7) + '-s0', { chave: hoje.slice(0, 7) + '-s0', items: {
    cfg: { id: 'cfg', jbt: 'config', data: D1, mostrarExtracao: true, tonCarrada: 19, valorCarrada: 150, moModo: 'hora', moHora: 0, moDiaria: 0, maquinas: {}, ...R(0) },
    jz1: { id: 'jz1', jbt: 'jazida', data: D1, nome: 'Jazida Um', ativo: true, ...R(0) },
    jz2: { id: 'jz2', jbt: 'jazida', data: D1, nome: 'Jazida Dois', ativo: true, ...R(0) },
    mt1: { id: 'mt1', jbt: 'motorista', data: D1, nome: 'Motorista Carrada', tipo: 'Terceirizado', formaPag: 'Por carrada', valorCarrada: 150, ativo: true, ...R(0) },
    mt2: { id: 'mt2', jbt: 'motorista', data: D1, nome: 'Motorista Diaria', tipo: 'Terceirizado', formaPag: 'Por diária', valorDiaria: 200, ativo: true, ...R(0) },
    /* despesa ANTES da 1ª extração: não pode adiantar o começo do estoque */
    x0: { id: 'x0', jbt: 'ext', data: D1, jazidaId: 'jz1', soDespesa: true, origem: 'despesa', ...BASE, carradas: [], outros: [{ tipo: 'Manutenção', valor: 80, descricao: 'Troca de filtro' }], ...R(1) },
    /* o motorista por diária em DOIS lançamentos no mesmo dia (manhã numa jazida, tarde na outra): uma diária só */
    e1: { id: 'e1', jbt: 'ext', data: D2, jazidaId: 'jz1', ...BASE, carradas: [{ lid: 'c11', motoristaId: 'mt2', qtd: 3, valor: 0, ton: 19, forma: 'Por diária' }, { lid: 'c12', motoristaId: 'mt1', qtd: 2, valor: 150, ton: 19 }], maquinas: [{ ...MAQ, mid: 'm1' }], ...R(2) },
    e2: { id: 'e2', jbt: 'ext', data: D2, jazidaId: 'jz2', ...BASE, carradas: [{ lid: 'c21', motoristaId: 'mt2', qtd: 2, valor: 0, ton: 19, forma: 'Por diária' }], ...R(3) },
    /* outro motorista por diária: a diária do lançamento MAIS NOVO já está num fechamento (feito antes da V237) */
    mt3: { id: 'mt3', jbt: 'motorista', data: D1, nome: 'Motorista Fechado', tipo: 'Terceirizado', formaPag: 'Por diária', valorDiaria: 200, ativo: true, ...R(0) },
    e3: { id: 'e3', jbt: 'ext', data: D2, jazidaId: 'jz1', ...BASE, carradas: [{ lid: 'c31', motoristaId: 'mt3', qtd: 1, valor: 0, ton: 19, forma: 'Por diária', motTipo: 'Terceirizado' }], ...R(7) },
    e4: { id: 'e4', jbt: 'ext', data: D2, jazidaId: 'jz2', ...BASE, carradas: [{ lid: 'c41', motoristaId: 'mt3', qtd: 1, valor: 0, ton: 19, forma: 'Por diária', motTipo: 'Terceirizado' }], ...R(8) },
    f1: { id: 'f1', jbt: 'fech', data: D2, motoristaId: 'mt3', itens: [{ k: 'd:e4:mt3', extId: 'e4', motoristaId: 'mt3', carradas: 1, ton: 19, valor: 200, diaria: true }], bruto: 200, descontos: 0, liquido: 200, ...R(9) },
    /* a mesma máquina à tarde, noutra jazida, depois do lançamento da manhã (e1: 100 a 106) */
    e5: { id: 'e5', jbt: 'ext', data: D2, jazidaId: 'jz2', ...BASE, carradas: [], maquinas: [{ ...MAQ, mid: 'm5', horIni: 106, horFim: 110, horas: 4 }], ...R(10) },
    /* diesel do tanque: saldo inicial SEM preço e depois uma compra a R$ 6,00 */
    d0: { id: 'd0', jbt: 'dsl', tipo: 'entrada', data: D1, hora: '07:00', litros: 1000, obs: 'Saldo inicial', ...R(4) },
    cp1: { id: 'cp1', jbt: 'dsl', tipo: 'compra', data: D1, litros: 1000, precoL: 6, total: 6000, ...R(5) },
    d1: { id: 'd1', jbt: 'dsl', tipo: 'entrada', data: D1, hora: '08:00', litros: 1000, compraId: 'cp1', ...R(6) },
  } }],
  ['locais', 'l_esc', { id: 'l_esc', setor: 'combustivel', nome: 'Escavadeira Teste', tipo: 'Escavadeira', setorTrabalho: 'Barro', controleUso: 'Horímetro (horas)', situacao: 'Ativo', propriedade: 'Própria' }],
];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const enderecoBase = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0, passou = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (c) passou++; else falhas++; };

async function abrir(largura) {
  const ctx = await browser.newContext({ viewport: { width: largura || 1280, height: 1600 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, dados }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    dados.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, dados: docs });
  await page.goto(enderecoBase + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      ir: async (h) => { JBNAV.ir(h); await new Promise((r) => setTimeout(r, 900)); },
      txt: () => (document.getElementById('svCorpo') || document.body).textContent.replace(/\s+/g, ' '),
      tudo: () => document.body.textContent.replace(/\s+/g, ' '),
      ext: (id) => DATA.barroExt.find((x) => x.id === id),
    };
  });
  return { ctx, page, erros };
}
const semErros = (erros) => { const rel = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e)); ok(rel.length === 0, rel.length ? 'erros de JavaScript: ' + rel.slice(0, 3).join(' | ') : 'sem erros de JavaScript'); };
const esp = (page, ms) => page.waitForTimeout(ms || 600);

try {
  const A = await abrir();
  const { page, erros } = A;

  console.log('1. Diária do motorista por diária: uma por dia');
  { const a = await page.evaluate(() => { const B = BARRO_V57; const e1 = T.ext('e1'), e2 = T.ext('e2');
      const it = B.itensPagar().filter((i) => i.motoristaId === 'mt2');
      return { f1: B.freteDe(e1), f2: B.freteDe(e2), n: it.length, v: it.reduce((s, i) => s + i.valor, 0), k: it.map((i) => i.extId), c: it.map((i) => i.carradas) }; });
    ok(a.f1 === 500, 'o primeiro lançamento leva a diária (R$ 200) + 2 carradas de R$ 150 = R$ 500 (' + a.f1 + ')');
    ok(a.f2 === 0, 'o segundo lançamento do mesmo dia não conta a diária de novo (' + a.f2 + ')');
    ok(a.n === 1 && a.v === 200 && a.k[0] === 'e1', 'em Motoristas a pagar aparece UMA diária de R$ 200, do primeiro lançamento (' + JSON.stringify(a) + ')');
    ok(a.c[0] === 5, 'o item da diária mostra as 5 carradas do dia (3 + 2, das duas jazidas) (' + a.c[0] + ')');
    const c = await page.evaluate(() => BARRO_V57.conferirX(BARRO_V57.rascunhoX(T.ext('e2'))).avisos.join(' | '));
    ok(/já está no lançamento da jazida Jazida Um/.test(c), 'ao conferir o segundo, avisa que a diária já está no outro lançamento'); }

  console.log('1b. Diária que já está num fechamento');
  { const a = await page.evaluate(() => { const B = BARRO_V57; const it = B.itensPagar().filter((i) => i.motoristaId === 'mt3');
      const c = B.conferirX(B.rascunhoX(T.ext('e4')));
      return { f3: B.freteDe(T.ext('e3')), f4: B.freteDe(T.ext('e4')), k: it.map((i) => i.k), err: c.erros.join(' | ') }; });
    ok(a.f4 === 200 && a.f3 === 0, 'a diária fica no lançamento que já foi para o fechamento, e o outro do mesmo dia não conta de novo (' + a.f3 + ' / ' + a.f4 + ')');
    ok(a.k.length === 1 && a.k[0] === 'd:e4:mt3', 'Motoristas a pagar continua com o item do fechamento (' + a.k.join(',') + ')');
    ok(!/não pode sair deste lançamento/.test(a.err), 'o lançamento com a diária fechada continua podendo ser editado (' + (a.err || 'sem erros') + ')'); }

  console.log('1c. Horímetro de dois lançamentos no mesmo dia');
  { const a = await page.evaluate(() => BARRO_V57.conferirX(BARRO_V57.rascunhoX(T.ext('e1'))).avisos.filter((x) => /horímetro inicial/.test(x)).join(' | '));
    ok(a === '', 'editar o lançamento da manhã não avisa do horímetro da tarde (' + (a || 'sem aviso') + ')'); }

  console.log('2. Preço do diesel do tanque');
  { const p = await page.evaluate(() => { const m = { localId: 'l_esc', tanque: true, litrosAuto: false, litros: 10 };
      return { linha: BARRO_V57.custoExt({ id: 'tmp', data: hoje(), jazidaId: 'jz1', carradas: [], maquinas: [m], outros: [] }, { rascunho: true }).comb }; });
    ok(p && p.linha === 60, 'o saldo inicial sem preço não puxa a média para baixo: 10 L do tanque custam R$ 60,00 (R$ 6,00/L) (' + JSON.stringify(p) + ')'); }

  console.log('3. Início do estoque ignora despesa');
  { const i = await page.evaluate(() => BARRO_V57.inicioEstoque());
    ok(i === D2, 'o estoque começa na 1ª extração com barro, não na despesa (' + i + ')'); }

  console.log('4. Lançamento só das máquinas do dia é aceito');
  { const r = await page.evaluate(() => { const d = BARRO_V57.rascunhoX(); d.data = DATA.barroExt.find((x) => x.id === 'e1').data; d.jazidaId = 'jz1'; d.carradas = [];
      d.maquinas = [{ localId: 'l_esc', operador: 'Operador Teste', horIni: 106, horFim: 110, litrosAuto: false, litros: 0, tanque: false }];
      const c = BARRO_V57.conferirX(d); return { e: c.erros, a: c.avisos }; });
    ok(!r.e.some((x) => /pelo menos uma linha de carradas/.test(x)), 'sem carradas, só com a máquina, não dá erro de "lance pelo menos uma carrada" (' + r.e.join(' | ') + ')'); }

  console.log('5. Horímetro: aviso quando o inicial é menor que o final anterior');
  { const r = await page.evaluate(() => { const d = BARRO_V57.rascunhoX(); d.data = hoje(); d.jazidaId = 'jz1';
      d.maquinas = [{ localId: 'l_esc', horIni: 50, horFim: 55, litrosAuto: false, litros: 0, tanque: false }];
      return BARRO_V57.conferirX(d).avisos.join(' | '); });
    ok(/horímetro inicial \(50(,0)?\) é menor que o final do lançamento/.test(r), 'avisa que o horímetro inicial (50) está abaixo do final anterior (106)'); }

  console.log('6. Carrada lançada uma a uma e repetida no lançamento do dia');
  { const r = await page.evaluate(() => { DATA.barroExt.push({ id: 'cx', jbt: 'ext', data: hoje(), jazidaId: 'jz1', origem: 'carrada', carradas: [{ lid: 'cx1', motoristaId: 'mt1', qtd: 1, valor: 150, ton: 19 }], maquinas: [], outros: [], diarias: {}, criadoEm: '2026-01-02T13:00:00.000Z' });
      const d = BARRO_V57.rascunhoX(); d.data = hoje(); d.jazidaId = 'jz2'; d.carradas = [{ lid: 'n1', motoristaId: 'mt1', qtd: 1, valor: 150, ton: 19 }];
      const a = BARRO_V57.conferirX(d).avisos.join(' | '); DATA.barroExt.pop(); return a; });
    ok(/lançadas uma a uma \(Lançar carrada\)/.test(r), 'avisa que o motorista já tem carradas lançadas uma a uma no dia'); }

  console.log('7. Nomes na lista e no comprovante');
  { await page.evaluate(() => T.ir('#/barroLanc')); await esp(page, 600);
    const t = await page.evaluate(() => T.txt());
    ok(/Outra despesa/.test(t), 'a despesa aparece como "Outra despesa" na lista de lançamentos');
    const linhas = await page.evaluate(() => JB_BARRO_V223.linhasLanc().map((r) => [r.tipo, r.desc, r.valor]));
    ok(linhas.length >= 3, 'o relatório "Lançamentos do setor" tem as linhas do barro (' + linhas.length + ')');
    ok(linhas.some((l) => l[2] === 80), 'a despesa entra com o valor R$ 80 no relatório');
    const cel = await page.evaluate(() => { const tr = [...document.querySelectorAll('#svCorpo tr.clic')].find((r) => /Outra despesa/.test(r.textContent)); return tr ? [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()) : []; });
    ok(cel[2] === '—' && cel[3] === '—', 'na lista, a despesa mostra "—" em Carradas e Toneladas (' + cel.slice(2, 4).join(' / ') + ')');
    await page.evaluate(() => T.ir('#/barroExt/x0')); await esp(page, 700);
    const c = await page.evaluate(() => T.tudo());
    ok(/Outra despesa do barro/.test(c), 'o comprovante da despesa se chama "Outra despesa do barro"'); }

  console.log('8. Voltar fecha o comprovante e volta para a lista');
  { await page.evaluate(() => T.ir('#/barroLanc')); await esp(page, 500);
    await page.evaluate(() => T.ir('#/barroExt/e1')); await esp(page, 700);
    await page.evaluate(() => JBNAV.voltar()); await esp(page, 800);
    const h = await page.evaluate(() => [location.hash, !!document.querySelector('.cpv-veu')]);
    ok(h[0] === '#/barroLanc' && !h[1], 'depois de Voltar, está na lista e o comprovante fechou (' + h.join(' ') + ')'); }

  console.log('9. Registrar a chegada do diesel fica no Barro');
  { const temRota = await page.evaluate(() => { try { return typeof pode === 'function' ? pode('barroReb') : true; } catch (e) { return true; } });
    await page.evaluate(() => T.ir('#/barroCompra')); await esp(page, 600);
    const t = await page.evaluate(() => T.txt());
    ok(!/Combustível › Chegada de diesel do barro/.test(t), 'a tela não manda mais para "Combustível › Chegada de diesel do barro"');
    ok(temRota !== false, 'o dono pode abrir Barro › Receber diesel'); }

  console.log('10. Cadastro rápido volta para o formulário');
  { await page.evaluate(async () => { BARRO_V57.setRX(null); await T.ir('#/barroLanc'); await T.ir('#/barroExt/nova'); }); await esp(page, 600);
    const lk = page.locator('[data-cadb]').first();
    if (await lk.count()) {
      await lk.click(); await esp(page, 900);
      const h1 = await page.evaluate(() => location.hash);
      ok(/novo/.test(h1), 'o link de cadastro abre o cadastro (' + h1 + ')');
      await page.keyboard.press('Escape'); await esp(page, 500);
      const desc = page.locator('.veu').getByRole('button', { name: /Descartar/ }).first(); if (await desc.count()) await desc.click();
      await esp(page, 900);
      const h2 = await page.evaluate(() => location.hash);
      ok(h2 === '#/barroExt/nova', 'ao fechar o cadastro, volta para o lançamento (' + h2 + ')');
      await page.locator('a[data-cadb="barroMot"]').first().click(); await esp(page, 900);
      await page.getByLabel(/^Nome/).first().fill('Motorista Rapido Teste');
      await page.getByRole('button', { name: /^Salvar/ }).first().click(); await esp(page, 1200);
      const h3 = await page.evaluate(() => [location.hash, DATA.barroMot.some((m) => m.nome === 'Motorista Rapido Teste')]);
      ok(h3[1] && h3[0] === '#/barroExt/nova', 'ao salvar o cadastro, o motorista fica gravado e a tela volta para o lançamento (' + h3.join(' ') + ')');
    } else ok(false, 'o formulário tem os links de cadastro rápido (data-cadb)'); }

  semErros(erros);

  console.log('11. Celular');
  { const B = await abrir(390);
    for (const r of ['#/barroLanc', '#/barroExtracao', '#/barroExt/nova', '#/barroPagar']) {
      const w = await B.page.evaluate(async (h) => { await T.ir(h); return [document.documentElement.scrollWidth, innerWidth]; }, r);
      ok(w[0] <= w[1] + 1, r + ' cabe na tela do celular, sem rolar para o lado (' + w.join('/') + ')');
    }
    semErros(B.erros); }
} catch (e) { console.log('  ✘ erro no teste: ' + (e && e.stack || e)); falhas++; }
await browser.close(); http.close();
console.log(`\nAuditoria do barro (V237): ${passou} verificação(ões) passaram, ${falhas} falharam.`);
process.exit(falhas ? 1 : 0);
