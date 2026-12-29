#!/usr/bin/env node
// V355 (29/12/2026): acesso total no Setor de Combustível para quem está com "Tudo" em Despesas de entrega › Configurações.
// Abre a página REAL da nuvem (dist/index.html) num Chromium, com servidor simulado, e confere no computador e no celular:
//   A. quem está com "Tudo" (gerente só do Combustível): corrige e cancela a despesa com combustível que mora no Financeiro,
//      lança combustível de terceiros, paga e cancela o abastecimento de lenha, muda regras e classificação; não muda quem
//      corrige, não cria login e não altera outra conta do Financeiro;
//   B. outro gerente do Combustível fora da lista: tudo como antes;
//   C. o administrador continua podendo tudo.
// Dados FICTÍCIOS. Uso: node scripts/construir.mjs && NODE_PATH=... node scripts/testar-combustivel-total-v355.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

const M = new Date().toISOString().slice(0, 7);
const balde = (itens) => ({ chave: M + '-s0', items: Object.fromEntries(itens.map((x) => [x.id, x])) });
/* banco fictício: o mesmo formato do banco central */
const BANCO = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', matricula: '001', situacao: 'Ativo', cargo: 'Forneiro', setor: 'Produção', departamento: 'Produção', admissao: '2025-01-02', formaRemuneracao: 'Diária', obs: 'observação do DP' }],
  ['funcionarios', 'f2', { id: 'f2', nome: 'Funcionário Exemplo 2', matricula: '002', situacao: 'Ativo', cargo: 'Ajudante', setor: 'Produção', departamento: 'Produção', admissao: '2025-03-04' }],
  ['sensivel', 'f1', { id: 'f1', cpf: '000.000.000-00', salario: 1 }],
  ['locais', 'l1', { id: 'l1', nome: 'Caminhão Exemplo', setor: 'combustivel', tipo: 'Caminhão', situacao: 'Ativo' }],
  ['produtos', 'p1', { id: 'p1', nome: 'Diesel Exemplo', setor: 'combustivel', unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', situacao: 'Ativo' }],
  ['fin', M + '-s0', balde([
    { id: 't1', tipo: 'terceiro', nome: 'Caçamba Exemplo', placa: 'AAA0A00', situacao: 'Ativo', data: M + '-02' },
    { id: 'r1', tipo: 'responsavel', aba: 'Óleo e combustível', nome: 'Responsável Combustível', situacao: 'Ativo', data: M + '-02' },
    { id: 'r2', tipo: 'responsavel', aba: 'Almoxarifado / Cozinha', nome: 'Responsável Almoxarifado', situacao: 'Ativo', data: M + '-02' },
    { id: 'c1', tipo: 'conta', nome: 'Caixa', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 1000, data: M + '-02' },
    { id: 'tt1', tipo: 'titulo', numero: 1, descricao: 'Pagamento de pessoal', categoria: 'Mão de obra da produção', setorOrigem: 'Geral (Financeiro)', valor: 10, vencimento: M + '-20', data: M + '-02' },
    { id: 'tt2', tipo: 'titulo', numero: 2, descricao: 'Combustível da entrega', categoria: 'Combustível para entrega', setorOrigem: 'Geral (Financeiro)', valor: 20, vencimento: M + '-20', data: M + '-02' },
    { id: 'm1', tipo: 'mei', nome: 'MEI Exemplo', cnpj: '00.000.000/0001-00', data: M + '-02' },
  ])],
  ['fin', M + '-s1', { chave: M + '-s1', items: {
    fcfg: { id: 'fcfg', tipo: 'config', data: M + '-01', categorias: ['Combustível para entrega', 'Combustível para terceiros', 'Energia elétrica', 'Fretes', 'Outras despesas', 'Alimentação', 'Manutenção'] },
    tg1: { id: 'tg1', tipo: 'titulo', numero: 11, data: M + '-02', competencia: M, descricao: 'Diesel da entrega, posto fora', categoria: 'Combustível para entrega', motorista: 'Motorista Exemplo', setorOrigem: 'Geral (Financeiro)', beneficiarioTipo: 'Outro', beneficiario: 'Posto Exemplo', beneficiarioNome: 'Posto Exemplo', valor: 300, vencimento: M + '-02', formaPrevista: 'Dinheiro', contaId: 'c1', criadoPor: 'u_DONO', criadoEm: M + '-02T10:00:00.000Z', pagamentos: [{ id: 'pg1', data: M + '-02', valor: 300, forma: 'Dinheiro', contaId: 'c1', quitacao: true }] },
    tg2: { id: 'tg2', tipo: 'titulo', numero: 12, data: M + '-02', competencia: M, descricao: 'Diesel para terceiro', categoria: 'Combustível para terceiros', setorOrigem: 'Geral (Financeiro)', beneficiarioTipo: 'Outro', beneficiario: 'Terceiro Exemplo', beneficiarioNome: 'Terceiro Exemplo', valor: 150, vencimento: M + '-02', formaPrevista: 'PIX', contaId: 'c1', criadoPor: 'u_DONO', criadoEm: M + '-02T10:00:00.000Z', pagamentos: [{ id: 'pg2', data: M + '-02', valor: 150, forma: 'PIX', contaId: 'c1', quitacao: true }] } } }],
  ['clCtrl', 'al1', { id: 'al1', tipo: 'abLenha', numero: 1, data: M + '-02', hora: '08:00', postoId: 'fo1', postoNome: 'Posto Exemplo', motoristaNome: 'Motorista da Lenha', produtoId: 'p1', combNome: 'Diesel Exemplo', quantidade: 100, valor: 690, ondeFoi: 'fora', pagamentos: [], criadoPor: 'u_DONO', criadoEm: M + '-02T10:00:00.000Z' }],
  ['fornecedores', 'fo1', { id: 'fo1', nome: 'Posto Exemplo', setor: 'combustivel', situacao: 'Ativo' }],
  ['despEntCad', 'cfg', { id: 'cfg', tipo: 'cfg', confere: { u_TOTAL: 'tudo' } }],
  ['despEntCad', 'mt_ex01', { id: 'mt_ex01', tipo: 'motorista', nome: 'Motorista Exemplo', situacao: 'Ativo', veiculos: ['l1'] }],
  ['despEnt', M + '-s0', { chave: M + '-s0', items: { de_exemplo1: { id: 'de_exemplo1', tipo: 'desp', numero: 1, tipoDesp: 'alimentacao', st: 'aprovado', valor: 40, data: M + '-02', hora: '12:00', motoristaId: 'mt_ex01', origemLanc: 'escritorio', origem: 'adiantamento', criadoPor: 'u_DONO', criadoEm: M + '-02T12:00:00.000Z' } } }],
  ['produtos', 'tj', { id: 'tj', nome: 'Tijolo Exemplo', setor: 'vendas', unidade: 'milheiro', situacao: 'Ativo', preco: 780 }],
  ['clientes', 'cl1', { id: 'cl1', codigo: 'C0001', razao: 'Cliente Exemplo', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ['vendas', M + '-s' + n, { chave: M + '-s' + n, items: n === 0 ? {
    vA: venda('vA', 3, 'u_VEND', 'Lennon'), vB: venda('vB', 8, 'vendedor-osvaldo', 'Osvaldo') } : { ['x' + n]: venda('x' + n, 20 + n, 'vendedor-osvaldo', 'Osvaldo') } }]),
];
function venda(id, numero, vendedor, vendedorNome) {
  return { id, numero, setor: 'vendas', data: M + '-05', hora: '08:00', clienteId: 'cl1', cliente: { nome: 'Cliente Exemplo' }, itens: [{ produtoId: 'tj', nome: 'Tijolo Exemplo', unidade: 'milheiro', qtd: 1, preco: 780, total: 780 }],
    subtotal: 780, desconto: 0, frete: 0, outros: 0, total: 780, forma: 'PIX', condicao: 'À vista', vencimento: M + '-05', pagamentos: [], status: 'Concluída', fiscal: { status: 'Pendente' }, vendedor, vendedorNome, criadoPor: vendedor, criadoEm: M + '-05T11:00:00.000Z' };
}
/* o que o servidor de verdade libera (supabase/migrations/*seg_compartilhar_setores.sql), resumido para o teste */
const MODULO = { funcionarios: 'dp', sensivel: 'dp_sensivel', locais: 'compras', produtos: 'compras', fin: 'financeiro', acesso: 'config', alm: 'almox', vendas: 'vendas', clientes: 'vendas', clCtrl: 'compras', fornecedores: 'compras', despEnt: 'compras', despEntCad: 'compras', log: 'auditoria' };
const EXTRA = { locais: ['producao', 'almox', 'barro'], produtos: ['vendas'] };
const LEIT_ITEM = (v) => v.tipo === 'terceiro' ? ['compras'] : v.tipo === 'responsavel' ? ({ 'Óleo e combustível': ['compras'], 'Almoxarifado / Cozinha': ['almox'] }[v.aba] || [])
  : v.tipo === 'conta' ? ['compras', 'vendas', 'almox', 'paletes', 'barro'] : v.tipo === 'config' || (v.tipo === 'titulo' && /combust/i.test(v.categoria || '')) ? ['compras'] : [];
const PESSOAS = {
  total: { uid: 'u_TOTAL', nome: 'Pessoa Total', admin: false, modulos: ['compras'], acesso: { papel: 'gerente', setoresVenda: ['combustivel'] } },
  comum: { uid: 'u_COMUM', nome: 'Pessoa Comum', admin: false, modulos: ['compras'], acesso: { papel: 'gerente', setoresVenda: ['combustivel'] } },
  dono: { uid: 'u_DONO', nome: 'Dono', admin: true, modulos: [], acesso: { papel: 'admin' } },
};

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : p.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
if (!existsSync(join(RAIZ, 'dist/index.html'))) { console.log('Rode antes: node scripts/construir.mjs'); process.exit(1); }
const browser = await chromium.launch();

async function entrarComo(quem, celular) {
  const P = PESSOAS[quem];
  const ctx = await browser.newContext({ viewport: celular ? { width: 390, height: 800 } : { width: 1280, height: 900 }, isMobile: !!celular, hasTouch: !!celular });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => {
    const url = r.request().url();
    if (/\/functions\/v1\/jb-auth\/login$/.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'sessao-' + quem, refresh_token: 'r', nome: quem }) });
    if (/\/functions\/v1\/jb-auth\//.test(url)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    return r.abort();
  });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ BANCO, P, MODULO, EXTRA, leitItem }) => {
    const LEIT_ITEM = (0, eval)('(' + leitItem + ')');
    const banco = new Map(BANCO.map(([c, i, d]) => [c + '/' + i, { colecao: c, id: i, dados: d }]));
    banco.set('acesso/' + P.uid, { colecao: 'acesso', id: P.uid, dados: Object.assign({ id: P.uid, nome: P.nome || 'Pessoa de teste', ativo: true }, P.acesso) });
    const raiz = (c) => c.split('/')[0];
    const le = (c) => !(P.restrito && raiz(c) === 'vendas') && (P.admin || P.modulos.includes(MODULO[raiz(c)]) || (EXTRA[raiz(c)] || []).some((m) => P.modulos.includes(m)) || (raiz(c) === 'acesso' && c === 'acesso'));
    const visiveis = () => [...banco.values()].filter((d) => le(d.colecao) && (raiz(d.colecao) !== 'acesso' || d.id === P.uid))
      .sort((a, b) => (a.colecao + '/' + a.id < b.colecao + '/' + b.id ? -1 : 1)).map((d) => JSON.parse(JSON.stringify(d)));
    const compartilhados = () => {
      if (P.admin) return { parciais: [], docs: [] };
      const parciais = [], docs = [];
      if (!le('fin')) { parciais.push('fin');
        banco.forEach((d) => { if (d.colecao !== 'fin') return; const it = {};
          Object.entries(d.dados.items || {}).forEach(([k, v]) => { if (v && LEIT_ITEM(v).some((m) => P.modulos.includes(m))) { const c = Object.assign({}, v); if (c.tipo === 'conta') { delete c.saldoInicial; } it[k] = c; } });
          if (Object.keys(it).length) docs.push({ colecao: d.colecao, id: d.id, dados: Object.assign({}, d.dados, { items: it }) }); }); }
      if (P.modulos.includes('almox') && !le('funcionarios')) { parciais.push('funcionarios');
        banco.forEach((d) => { if (d.colecao !== 'funcionarios') return; const x = d.dados;
          docs.push({ colecao: 'funcionarios', id: d.id, dados: { id: x.id, nome: x.nome, matricula: x.matricula, situacao: x.situacao, cargo: x.cargo, setor: x.setor, departamento: x.departamento, admissao: x.admissao } }); }); }
      if (P.restrito) { parciais.push('vendas');
        banco.forEach((d) => { if (d.colecao !== 'vendas') return; const it = Object.fromEntries(Object.entries(d.dados.items || {}).filter(([, v]) => v && v.vendedor === P.uid));
          if (Object.keys(it).length) docs.push({ colecao: 'vendas', id: d.id, dados: Object.assign({}, d.dados, { items: it }) }); }); }
      return { soMinhasVendas: !!P.restrito, parciais, docs: JSON.parse(JSON.stringify(docs)) };
    };
    const mesclar = (a, b) => { const o = Object.assign({}, a || {}); Object.keys(b || {}).forEach((k) => { const v = b[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o[k] = mesclar(o[k], v); else o[k] = v; }); return o; };
    window.__srv = { banco, chamadas: [], gravacoes: [] };
    const consulta = () => { const f = { eq: [] }; const q = {
      select() { return q; }, order() { return q; },
      eq(c, v) { f.eq.push([c, v]); return q; },
      range(a, b) { return Promise.resolve({ data: visiveis().slice(a, b + 1), error: null }); },
      maybeSingle() { const c = (f.eq.find((x) => x[0] === 'colecao') || [])[1], i = (f.eq.find((x) => x[0] === 'id') || [])[1];
        const d = le(c) ? banco.get(c + '/' + i) : null; return Promise.resolve({ data: d ? JSON.parse(JSON.stringify(d)) : null, error: null }); } }; return q; };
    const rpc = async (nome, a) => {
      window.__srv.chamadas.push(nome);
      if (nome === 'jb_eu') return { data: { uid: P.uid, nome: P.nome || 'Pessoa de teste', usuario: P.uid, admin: P.admin, permissoes: Object.fromEntries(P.modulos.map((m) => [m, { ler: true, criar: true, editar: true, excluir: false }])) }, error: null };
      if (nome === 'jb_compartilhados') return { data: compartilhados(), error: null };
      if (nome === 'jb_atualizar' || nome === 'jb_gravar') {
        const k = a.p_colecao + '/' + a.p_id, at = banco.get(k);
        const novo = nome === 'jb_gravar' ? a.p_dados : mesclar(at ? at.dados : null, a.p_campos);
        if (nome === 'jb_atualizar' && !at) return { data: null, error: { code: 'P0002', message: 'documento inexistente' } };
        window.__srv.gravacoes.push({ colecao: a.p_colecao, id: a.p_id, campos: a.p_campos || a.p_dados });
        banco.set(k, { colecao: a.p_colecao, id: a.p_id, dados: novo }); return { data: 1, error: null };
      }
      if (nome === 'jb_venda_numero') { let n = 0; if (a.p_tipo === 'vendas') banco.forEach((d) => { if (d.colecao === 'vendas') Object.values(d.dados.items || {}).forEach((v) => { if (v) n = Math.max(n, +v.numero || 0); }); }); return { data: n, error: null }; }
      if (nome === 'jb_inv') return { data: { acesso: false }, error: null };
      if (nome === 'jb_nomes') return { data: {}, error: null };
      if (nome === 'jb_sinal') return { data: { ok: true }, error: null };
      return { data: null, error: null };
    };
    const cliente = { auth: { setSession: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      from: () => consulta(), rpc,
      channel: () => { const c = { on() { return c; }, subscribe() { return c; } }; return c; },
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }), createSignedUrl: async () => ({ data: null }), upload: async () => ({ error: null }), remove: async () => ({}) }) } };
    Object.defineProperty(window, 'supabase', { configurable: true, get() { return { createClient: () => cliente }; }, set() {} });
  }, { BANCO, P, MODULO, EXTRA, leitItem: LEIT_ITEM.toString() });
  await page.goto(base + '/dist/index.html');
  await page.waitForSelector('#jblu', { timeout: 30000 });
  await page.fill('#jblu', quem); await page.fill('#jbls', 'senha-de-teste');
  await page.click('#jbl button[type=submit]');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const setores = async () => { await page.evaluate(() => JBNAV.subst('#/setores')); await page.waitForTimeout(400); return page.evaluate(() => [...document.querySelectorAll('[data-setor]')].map((b) => b.dataset.setor)); };
  return { page, ctx, erros, setores };
}


const FOTOS = process.env.FOTOS || '';
const foto = async (page, n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png') }); };
const ir = async (page, r, ms = 700) => { await page.evaluate((x) => JBNAV.ir(x), r); await page.waitForTimeout(ms); };
const item = (page, col, id) => page.evaluate(([c, i]) => { let r = null; window.__srv.banco.forEach((d) => { if (d.colecao !== c) return; if (d.id === i) r = d.dados; else if (d.dados.items && d.dados.items[i]) r = d.dados.items[i]; }); return r && JSON.parse(JSON.stringify(r)); }, [col, id]);
const botoes = (page) => page.evaluate(() => [...document.querySelectorAll('.cpv button')].map((b) => b.textContent.trim()).filter(Boolean));
const corta = (page, s) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1)).map((e) => e.textContent.trim().slice(0, 40)), s);

try {
  for (const cel of [false, true]) {
    console.log('A. Quem está com "Tudo" · ' + (cel ? 'celular' : 'computador'));
    const { page, ctx, erros, setores } = await entrarComo('total', cel);
    const s = await setores();
    ok(s.includes('combustivel') && !s.includes('financeiro') && !s.includes('lenha') && !s.includes('dp'), 'continua vendo só os setores dele: ' + JSON.stringify(s));
    await ir(page, '#/combEntrega'); await ir(page, '#/fTitulos/tg1');
    let b = await botoes(page); await foto(page, 'comprovante-' + (cel ? 'cel' : 'pc'));
    ok(b.includes('Editar') && b.includes('Cancelar lançamento'), 'a despesa com combustível do Financeiro abre com Editar e Cancelar: ' + JSON.stringify(b));
    ok((await corta(page, '.cpv button')).length === 0, 'nenhum botão do comprovante cortado');
    await page.click('.cpv [data-cpv-ed]'); await page.waitForTimeout(600);
    ok(await page.evaluate(() => !!document.querySelector('#camada [data-acao="salvar"]')), 'Editar abre o formulário com Salvar');
    await page.fill('#camada [data-k="valor"]', '320,00'); await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(1500);
    ok((await item(page, 'fin', 'tg1')).valor === 320, 'salvou o valor novo (320)');
    const fora = await page.evaluate(async () => { const t = DATA.fTitulos.find((x) => x.id === 'tg1'); try { await gravarRegistro('fTitulos', { ...clone(t), categoria: 'Energia elétrica' }, t, false); return 'gravou'; } catch (e) { return e.clMsg || String(e); } });
    ok(/é do Combustível/.test(fora), 'não deixa tirar a despesa do Combustível: ' + fora);
    // cancelar com motivo
    await page.evaluate(() => { try { fecharGaveta(); } catch (e) {} }); await ir(page, '#/combEntrega'); await ir(page, '#/fTitulos/tg2');
    await page.evaluate(() => [...document.querySelectorAll('.cpv button')].find((x) => x.textContent.trim() === 'Cancelar lançamento').click()); await page.waitForTimeout(400);
    await foto(page, 'cancelar-' + (cel ? 'cel' : 'pc'));
    const topo = await page.evaluate(() => { const i = document.querySelector('#ctM'); if (!i) return 'sem janela'; const r = i.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === i ? 'ok' : 'coberto por ' + (e && e.className); });
    ok(topo === 'ok', 'a pergunta do motivo fica por cima do comprovante: ' + topo);
    await page.fill('#ctM', 'lançado em dobro');
    await page.evaluate(() => { const v = document.querySelector('#ctM').closest('.veu'); [...v.querySelectorAll('button')].find((x) => /Cancelar lançamento/.test(x.textContent)).click(); }); await page.waitForTimeout(1200);
    const t2 = await item(page, 'fin', 'tg2');
    ok(t2.cancelado && t2.cancelado.motivo === 'lançado em dobro' && t2.pagamentos[0].estornado, 'cancelou com o motivo e estornou o pagamento, sem apagar');
    ok(await page.evaluate(() => !dcHrefV349 || !document.querySelector('.cpv-veu')), 'o comprovante fecha depois de cancelar');
    // outra conta do Financeiro
    ok(await page.evaluate(() => !combLibV355({ id: 'x', categoria: 'Energia elétrica', setorOrigem: 'Geral (Financeiro)' }) && !pode('fTitulos', 'e') && !pode('fpagar', 'e')), 'o resto do Financeiro continua fechado');
    // despesa de entrega lançada por outra pessoa
    await ir(page, '#/despEnt'); await ir(page, '#/deLanc/de_exemplo1');
    const tx = await page.evaluate(() => document.body.innerText);
    ok(/Corrigir/.test(tx) && /Cancelar/.test(tx), 'despesa de entrega lançada por outra pessoa: Corrigir e Cancelar aparecem');
    await page.evaluate(() => { document.querySelectorAll('.veu').forEach((v) => v.remove()); });
    // terceiros
    await ir(page, '#/combEntrega'); await page.evaluate(() => novoCombEntrega()); await page.waitForTimeout(700);
    ok(await page.evaluate(() => { const w = document.querySelector('#camada [data-campo="paraQuem"]'); return !!w && !w.hidden; }), 'Lançar despesa com combustível: aparece "Para quem foi?" (Entrega ou Terceiros)');
    await page.evaluate(() => { try { GAV.sujo = false; fecharGaveta(); } catch (e) {} });
    // abastecimento de lenha
    const pg = await page.evaluate(() => { const f = MODS.abLenha.fields.find((x) => x.k === 'pgto'); return f.sh({ ondeFoi: 'fora' }) || f.sh({ onde: 'fora' }) || AB_LENHA_V329 && combTotalV355(); });
    ok(pg, 'abastecimento de lenha: pode registrar pagamento e estornar');
    await page.evaluate(() => AB_LENHA_V329.pagar('al1')); await page.waitForTimeout(400);
    ok(await page.evaluate(() => !!document.querySelector('#alV')), 'abre "Registrar pagamento" do abastecimento de lenha');
    await page.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));
    // configurações
    await ir(page, '#/deCfg', 900); await page.evaluate(() => document.querySelectorAll('details[data-rec]').forEach((d) => { d.open = true; }));
    const cf = await page.evaluate(() => ({ regra: !document.querySelector('[data-rg="fotoObrigatoria"]').disabled, mapa: !document.querySelector('[data-mc="outros"]').disabled, bot: !!document.querySelector('.de-sregras') && !!document.querySelector('.de-smapa'),
      quem: [...document.querySelectorAll('[data-esc]')].every((x) => x.disabled) && !document.querySelector('.de-saprov'), login: !document.querySelector('[data-lgc],[data-lgr],[data-lgt]'), so: /Só o administrador muda/.test(document.querySelector('.sec-cab').textContent) }));
    await foto(page, 'config-' + (cel ? 'cel' : 'pc'));
    ok(cf.regra && cf.mapa && cf.bot && !cf.so, 'Configurações: muda regras e classificação ' + JSON.stringify(cf));
    ok(cf.quem && cf.login, 'Configurações: quem corrige e os logins continuam só com o administrador');
    await page.evaluate(() => { const i = document.querySelector('[data-rg="fotoObrigatoria"]'); i.checked = true; document.querySelector('.de-sregras').click(); }); await page.waitForTimeout(1200);
    const c2 = await item(page, 'despEntCad', 'cfg');
    ok(c2.regras && c2.regras.fotoObrigatoria === true && c2.confere.u_TOTAL === 'tudo', 'salvou a regra sem mexer em quem corrige');
    ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + [...new Set(erros)].slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }

  console.log('B. Outro gerente do Combustível, fora da lista: como antes');
  {
    const { page, ctx, erros } = await entrarComo('comum');
    await ir(page, '#/combEntrega'); await ir(page, '#/fTitulos/tg1');
    const b = await botoes(page);
    ok(!b.includes('Editar') && !b.includes('Cancelar lançamento') && b.includes('Ver lançamento'), 'só consulta a despesa do Financeiro: ' + JSON.stringify(b));
    await page.evaluate(() => { try { JB_COMP1.fechar(false); } catch (e) {} });
    await ir(page, '#/deCfg', 900);
    ok(await page.evaluate(() => document.querySelector('[data-rg="fotoObrigatoria"]').disabled && !document.querySelector('.de-sregras') && !document.querySelector('.de-smapa')), 'não muda as Configurações');
    ok(await page.evaluate(() => { const f = MODS.deDesp.fields.find((x) => x.k === 'paraQuem'); return !f.sh({ tipoDesp: 'combustivel' }) && !combTotalV355(); }), 'não lança terceiros nem paga abastecimento de lenha');
    ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + [...new Set(erros)].slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }

  console.log('C. Administrador: continua podendo tudo');
  {
    const { page, ctx, erros } = await entrarComo('dono');
    await ir(page, '#/combEntrega'); await ir(page, '#/fTitulos/tg1');
    const b = await botoes(page);
    ok(b.includes('Editar') && b.includes('Cancelar lançamento'), 'Editar e Cancelar na despesa com combustível: ' + JSON.stringify(b));
    await page.evaluate(() => { try { JB_COMP1.fechar(false); } catch (e) {} });
    await ir(page, '#/deCfg', 900);
    ok(await page.evaluate(() => !!document.querySelector('.de-sregras') && !!document.querySelector('.de-saprov')), 'Configurações completas, com quem corrige');
    ok(erros.length === 0, 'nenhum erro de JavaScript' + (erros.length ? ': ' + [...new Set(erros)].slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} conferência(s) falharam` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
