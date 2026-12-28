#!/usr/bin/env node
// Teste de ponta a ponta da V349 (combustível da entrega: um lançamento só, que aparece em Despesas de entrega e na Despesa com combustível):
// o lançado em uma aparece na outra, corrigir e cancelar valem para as duas, nada entra duas vezes no Financeiro, terceiros ficam só no
// Combustível, a bomba aparece só para consulta e a despesa paga na hora já nasce paga. Programa REAL (saida/claude.html), banco simulado,
// dados fictícios em memória. Pedido do Jefferson (28/12/2026). Celular (390) e computador (1300).
// Uso: node scripts/construir.mjs && node scripts/testar-combustivel-entrega-v349.mjs [--fotos=pasta]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = (process.argv.find((a) => a.startsWith('--fotos=')) || '').slice(8); if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0'), A = new Date(), H = `${A.getFullYear()}-${p2(A.getMonth() + 1)}-${p2(A.getDate())}`, M = H.slice(0, 7), agora = A.toISOString();
const ON = (() => { const d = new Date(A); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; })();
const NM = (d) => d.startsWith(M), cr = { criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora };
const L = (id, nome, tipo, st, x = {}) => ['locais', id, { id, setor: 'combustivel', nome, tipo, situacao: 'Ativo', setorTrabalho: st, ...x }];
const T = (id, numero, valor, categoria, x = {}) => ({ id, tipo: 'titulo', numero, data: H, vencimento: H, valor, categoria, descricao: 'ABASTECIMENTO', beneficiarioTipo: 'Outro', beneficiario: 'POSTO TESTE', beneficiarioNome: 'POSTO TESTE', formaPrevista: 'Dinheiro', contaId: '__caixa', condicao: 'À vista', setorOrigem: 'Geral (Financeiro)',
  pagamentos: [{ id: id + '-pg', data: H, valor, forma: 'Dinheiro', contaId: '__caixa', quitacao: true, obs: 'Pago à vista no lançamento', por: 'u_DONO', em: agora }], ...cr, ...x });
const fin = { __caixa: { id: '__caixa', nome: 'Caixa (dinheiro)', tipo: 'conta', tipoConta: 'Caixa', situacao: 'Ativa', saldoInicial: 0, dataSaldoInicial: M + '-01', data: M + '-01' },
  fcfg: { id: 'fcfg', tipo: 'config', data: '2026-01-01', categorias: ['Combustíveis', 'Combustível para entrega', 'Combustível para terceiros', 'Fretes', 'Manutenção', 'Alimentação', 'Outras despesas'] },
  a1: T('a1', 1, 500, 'Combustível para entrega', { motorista: 'MOTORISTA ALFA', beneficiario: 'MOTORISTA ALFA', beneficiarioNome: 'MOTORISTA ALFA' }), a2: T('a2', 2, 300, 'Combustível para entrega'),
  a3: T('a3', 3, 120, 'Combustível para terceiros', { beneficiario: 'CARRO DO DONO', beneficiarioNome: 'CARRO DO DONO' }), a4: T('a4', 4, 999, 'Combustível para entrega', { cancelado: { em: agora, por: 'u_DONO', motivo: 'teste' } }) };
const desp = { d1: { id: 'd1', tipo: 'desp', numero: 1, tipoDesp: 'descarrego', valor: 80, data: H, motoristaId: 'mt_a', veiculoId: 'v1', viagemId: '', origem: 'empresa', categoria: 'Fretes', destino: 'gerais', st: 'aguardando', origemLanc: 'escritorio', hist: [], ...cr },
  d2: { id: 'd2', tipo: 'desp', numero: 2, tipoDesp: 'combustivel', valor: 70, data: H, hora: '08:00', motoristaId: 'mt_a', veiculoId: 'v1', viagemId: '', categoria: 'Combustível para entrega', destino: 'entregas', st: 'aguardando', origemLanc: 'motorista', hist: [], ...cr } };
const cons = {}; const ab = (id, valor, x) => { cons[id] = { id, setor: 'combustivel', produtoId: 's10', data: H, hora: '09:00', quantidade: 20, unidade: 'L', custoTotal: valor, custoUnit: valor / 20, origem: 'Estoque da fábrica', ...cr, ...x }; };
ab('b1', 140, { localId: 'v1', abastecidoEm: 'Veículo da empresa (entrega e administrativo)', operador: 'MOTORISTA ALFA' }); ab('b2', 60, { localId: 'ad', abastecidoEm: 'Veículo da empresa (entrega e administrativo)' });
ab('b3', 55, { localId: 'dn', abastecidoEm: 'Veículo do dono' }); ab('b4', 200, { localId: 'm1', abastecidoEm: 'Máquina da fábrica' });
/* cada lançamento no pedaço do mês em que o programa guarda (senão a correção gravaria num pedaço e deixaria o antigo no outro) */
const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const partes = (col, itens) => { const o = {}; Object.values(itens).forEach((r) => { const k = `${r.data.slice(0, 7)}-s${hashTxt(r.id) % 8}`; (o[k] ||= {})[r.id] = r; }); return Object.entries(o).map(([k, items]) => [col, k, { chave: k, items }]); };
const DEZ = H >= '2026-12-01';   // a bomba entra nas duas telas a partir de 01/12/2026
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['produtos', 's10', { id: 's10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  L('v1', 'Caminhão Teste Um', 'Caminhão', 'Entrega', { identificacao: 'TST1A11' }), L('v2', 'Caminhão Teste Dois', 'Caminhão', 'Entrega', { identificacao: 'TST2B22' }),
  L('ad', 'Carro do Escritório', 'Carro', 'Administrativo'), L('dn', 'Carro do Dono', 'Carro', ''), L('m1', 'Pá Carregadeira Teste', 'Pá carregadeira', 'Produção'),
  ['despEntCad', 'mt_a', { id: 'mt_a', tipo: 'motorista', nome: 'Motorista Alfa', situacao: 'Ativo', veiculos: ['v1'] }],
  ...partes('fin', fin), ...partes('despEnt', desp), ...partes('consumos', cons),
];
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
async function abrir(cel) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(`http://127.0.0.1:${http.address().port}/saida/claude.html`);
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.deMot.length > 0 && (DATA.fTitulos || []).length > 3, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => marcarSetor('combustivel'));
  return page;
}
const rs = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
try {
  for (const cel of [true, false]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms) => page.waitForTimeout(ms), K = (k) => page.locator(`#camada [data-k="${k}"]`);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(900); };
    const hash = () => page.evaluate(() => location.hash);
    const foto = async (n, cheia) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${nome}-${p2(++nf)}-${n}.png`), fullPage: !!cheia }); };
    const chip = (c, v) => page.locator(`#camada [data-campo="${c}"] [data-escv="${v}"]`).click();
    const visiveis = () => page.evaluate(() => [...document.querySelectorAll('#camada [data-campo]')].filter((w) => !w.hidden && w.offsetParent).map((w) => w.dataset.campo));
    const salvar = async () => { await esp(500); await page.locator('#camada [data-acao="salvar"]').click(); await esp(2000); };
    const banco = (col) => page.evaluate((col) => { const o = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados.items) Object.values(d.dados.items).forEach((v) => v && o.push(v)); else o.push(d.dados); }); return o; }, col);
    const tits = async () => (await banco('fin')).filter((x) => x.tipo === 'titulo'), desps = async () => (await banco('despEnt')).filter((x) => x.tipo === 'desp');
    /* os dois totais do mês, lidos das telas: o combustível da entrega (com a bomba) e a Despesa com combustível, por tipo */
    const cabe = async (r) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${r}: cabe na largura`);
    const listaE = async () => { await page.evaluate(() => { Object.assign(DESP_ENTREGA_V177.UI, { _ini: 1, de: '', ate: '', mot: '', veic: '', viag: '', tipo: '', st: '', dest: '', q: '' }); }); await ir('deLanc'); return page.evaluate(() => [...document.querySelectorAll('#svCorpo tr[data-de]')].map((t) => t.dataset.de).sort()); };
    const listaC = async () => { await ir('combEntrega/lista'); await page.evaluate(() => { const b = document.querySelector('.dc-limpa'); if (b) b.click(); }); await esp(200); return page.evaluate(() => [...document.querySelectorAll('.dc-tab tr[data-id]')].map((t) => t.dataset.id).sort()); };
    const totE = () => page.evaluate((M) => DESP_ENTREGA_V177.TUDO().filter((d) => DESP_ENTREGA_V177.valeD(d) && d.data.startsWith(M) && ['combustivel', 'arla'].includes(d.tipoDesp)).reduce((a, d) => a + d.valor, 0), M);

    /* 1. o que já existe aparece nas duas telas, sem copiar nada */
    const t0 = (await tits()).length, d0 = (await desps()).length;
    let e = await listaE(), c = await listaC();
    ok(e.join() === ['a1', 'a2', ...(DEZ ? ['b1'] : []), 'd1', 'd2'].sort().join(), `Despesas de entrega: descarrego, combustível do Financeiro${DEZ ? ', bomba do caminhão' : ''} e o que aguarda conferência (${e.join(', ')})`);
    ok(!e.includes('a3') && !e.includes('a4') && !e.includes('b2') && !e.includes('b3') && !e.includes('b4'), 'terceiros, cancelado, escritório, dono e máquina da fábrica ficam de fora da entrega');
    ok(c.join() === ['a1', 'a2', 'a3', ...(DEZ ? ['b1', 'b2', 'b3'] : []), 'd2'].sort().join(), `Despesa com combustível: os mesmos da entrega, mais terceiros, escritório e dono (${c.join(', ')})`);
    ok((await tits()).length === t0 && (await desps()).length === d0, 'mostrar não grava nada');
    await cabe('consulta'); await ir('despEnt'); await cabe('painel da entrega'); await foto('painel', true);
    const kp = await page.evaluate(() => [...document.querySelectorAll('.de-hero .kpi')].map((k) => k.innerText.replace(/\s+/g, ' ')));
    ok(kp[1].includes(rs(80 + 70 + 500 + 300 + (DEZ ? 140 : 0))), `total do mês soma tudo uma vez: ${kp[1]}`);
    const bl = await page.evaluate(() => [...document.querySelectorAll('.bloco')].map((b) => b.innerText.replace(/\s+/g, ' ')).filter((x) => /^Por /.test(x)));
    ok(bl.some((x) => /^Por tipo/.test(x) && x.includes(rs(870 + (DEZ ? 140 : 0))) && (!DEZ || /140,00 da bomba/.test(x))), `por tipo mostra quanto é da bomba: ${bl[0]}`);
    ok(bl.some((x) => /^Por motorista/.test(x) && x.includes('Motorista Alfa') && x.includes('Posto Teste')), 'o combustível do Financeiro entra no motorista certo; sem motorista, em quem recebeu');

    /* 2. abrir a linha do Financeiro e a da bomba a partir da entrega; fechar volta para a entrega */
    await page.locator('.dc-dia .xl-l[data-id="a2"]').click(); await esp(1300);
    ok(/^#\/fTitulos\/a2/.test(await hash()) && await page.evaluate(() => SV === 'combustivel' && /Despesas de entrega/.test((document.querySelector('#conteudo h1') || {}).textContent || '')), 'a despesa do Financeiro abre com a tela da entrega atrás'); await foto('do-financeiro');
    await page.keyboard.press('Escape'); await esp(1300); ok((await hash()) === '#/despEnt', `fechar volta para a entrega (${await hash()})`);
    if (DEZ) { await page.locator('.dc-dia .xl-l[data-id="b1"]').click(); await esp(1300); ok(/^#\/consumos\/b1/.test(await hash()), 'a linha da bomba abre o abastecimento'); await page.keyboard.press('Escape'); await esp(1300); ok((await hash()) === '#/despEnt', 'e fechar volta para a entrega'); }

    /* 3. lançar pela Despesa com combustível: janela curta, já paga, aparece nas duas, uma vez no Financeiro */
    await ir('combEntrega'); await page.locator('.sec-cab .jb-ent-novo').click(); await esp(1000);
    ok((await hash()) === '#/deDesp/novo' && await page.evaluate(() => /Despesa com combustível/.test((document.querySelector('#conteudo h1') || {}).textContent || '')), 'abre a janela da despesa de entrega com a tela do Combustível atrás');
    let v = await visiveis(); ok(v.join() === 'paraQuem,motoristaNome,veiculoId,litros,valor,local,pago,anexo,data', `janela curta, 9 campos: ${v.join(', ')}`); await foto('janela-curta');
    await page.locator('.de-mais').click(); await esp(250); v = await visiveis(); ok(['tipoDesp', 'precoLitro', 'km', 'origem', 'forma', 'contaId', 'obs'].every((k) => v.includes(k)) && await page.locator('.de-mais').isHidden(), '"Mais detalhes" abre o resto'); await foto('janela-completa');
    await K('valor').fill('210,00'); await salvar(); ok(/Diga pelo menos o motorista, o caminhão ou o posto/.test(await page.locator('#camada [data-campo="motoristaNome"]').innerText()), 'sem motorista, caminhão nem posto, avisa');
    await K('veiculoId').selectOption('v2'); await salvar();
    let D = (await desps()).find((x) => x.valor === 210), F = (await tits()).filter((x) => D && x.despEntId === D.id);
    ok((await hash()) === '#/combEntrega', `salvou e voltou para a Despesa com combustível (${await hash()})`);
    ok(D && D.st === 'aprovado' && D.pagoNaHora === true && !D.motoristaId && D.veiculoId === 'v2', 'gravou uma despesa de entrega, só com o caminhão (sem inventar motorista)');
    ok(F.length === 1 && F[0].valor === 210 && F[0].categoria === 'Combustível para entrega' && F[0].pagamentos.length === 1 && F[0].contaId === '__caixa' && F[0].vencimento === H, 'e um compromisso só no Financeiro, já pago pelo Caixa');
    ok(await page.evaluate(() => /Caminhão Teste Dois/.test((document.querySelector('.dc-dia .xl-l.recente') || {}).textContent || '')), 'o lançamento novo aparece destacado no dia, com o nome do caminhão'); await foto('lancado', true);
    e = await listaE(); c = await listaC(); ok(e.filter((x) => x === D.id).length === 1 && c.filter((x) => x === F[0].id).length === 1 && !c.includes(D.id), 'aparece uma vez em cada tela');

    /* 4. corrigir pela Despesa com combustível muda nas duas e no pagamento */
    await page.locator(`.dc-tab tr[data-id="${F[0].id}"]`).click(); await esp(1200); ok((await hash()) === '#/deLanc/' + D.id && /Despesa com combustível/.test(await page.locator('#svCorpo a.btn.min').first().innerText()), 'tocar abre a própria despesa, com a volta para o Combustível'); await foto('ficha', true);
    await page.locator('.de-cr').click(); await esp(500); await page.locator('#crV').fill('230,00'); await page.locator('#crM').fill('Valor do cupom'); await esp(300); await page.locator('.modal [data-ok]').click(); await esp(1800);
    D = (await desps()).find((x) => x.id === D.id); F = (await tits()).filter((x) => x.despEntId === D.id);
    ok(D.valor === 230 && !D.motoristaId && F.length === 1 && F[0].valor === 230 && F[0].pagamentos.length === 1 && F[0].pagamentos[0].valor === 230, 'corrigir acerta a despesa, o compromisso e o pagamento');
    ok(await page.evaluate((id) => FINANCEIRO_SETOR.obrigacoes().find((o) => o.ref === 't:' + id).s.st, F[0].id) === 'Pago informado', 'e continua pago, sem divergência');
    await page.locator('#svCorpo a.btn.min').first().click(); await esp(1000); ok((await hash()) === '#/combEntrega/lista', `o botão volta para a consulta (${await hash()})`);

    /* 5. mudou o valor pelo Financeiro: a despesa acompanha */
    await page.evaluate(async (id) => { const t = DATA.fTitulos.find((x) => x.id === id); await gravarRegistro('fTitulos', { ...clone(t), valor: 240 }, t, false); }, F[0].id); await esp(900);
    D = (await desps()).find((x) => x.id === D.id); ok(D.valor === 240 && D.hist.some((h) => /Alterado pelo Financeiro/.test(h.motivo || '')), 'valor mudado no Financeiro muda na entrega, com o histórico');
    ok(await page.evaluate((id) => /cancele a despesa/.test((preExcluirV51('fTitulos', DATA.fTitulos.find((x) => x.id === id)) || {}).bloq || ''), F[0].id), 'o compromisso não é excluído sozinho no Financeiro');
    await page.evaluate(async (id) => { const t = DATA.fTitulos.find((x) => x.id === id); await gravarRegistro('fTitulos', { ...clone(t), valor: 230 }, t, false); }, F[0].id); await esp(900);

    /* 6. cancelar tira das duas telas e devolve o dinheiro ao Caixa */
    await ir('deLanc/' + D.id); await page.locator('.de-cc').click(); await esp(400); ok(/estornado/.test(await page.locator('.modal').last().innerText()), 'cancelar avisa que o pagamento volta para o Caixa');
    await page.locator('#ccM').fill('Lançado errado'); await esp(200); await page.locator('.modal [data-ok]').click(); await esp(1800);
    D = (await desps()).find((x) => x.id === D.id); F = (await tits()).filter((x) => x.despEntId === D.id); ok(D.st === 'cancelado' && F[0].cancelado && F[0].pagamentos[0].estornado, 'despesa cancelada, compromisso cancelado, pagamento estornado');
    c = await listaC(); ok(!c.includes(F[0].id) && !c.includes(D.id), 'saiu da Despesa com combustível'); const x = await page.evaluate((id) => { const T = DESP_ENTREGA_V177; return T.valeD(T.TUDO().find((d) => d.id === id)); }, D.id); ok(x === false, 'e dos totais da entrega');

    /* 7. lançar pela entrega: aparece no Combustível na hora, mesmo aguardando conferência; depois de aprovado, uma vez só */
    await ir('despEnt'); await page.locator('[data-dir="combustivel"]').click(); await esp(900); v = await visiveis(); ok(v.includes('tipoDesp') && v.includes('paraQuem') && v.length === 10, `na entrega é a mesma janela (com "O que foi?"): ${v.length} campos`);
    await K('motoristaNome').fill('Motorista Alfa'); await K('motoristaNome').blur(); await K('valor').fill('90,00'); await chip('pago', 'nao'); await esp(200); ok((await visiveis()).includes('venc'), '"Pagar depois" pede até quando');
    await salvar(); ok((await hash()) === '#/despEnt', 'volta para a entrega, de onde saiu');
    D = (await desps()).find((y) => y.valor === 90); F = (await tits()).filter((y) => y.despEntId === D.id); ok(D.motoristaId === 'mt_a' && !D.pagoNaHora && F.length === 1 && F[0].pagamentos.length === 0, 'pagar depois vira conta a pagar');
    c = await listaC(); ok(c.includes('d2') && c.includes(F[0].id), 'o que aguarda conferência e o novo aparecem na Despesa com combustível');
    ok(/Aguardando conferência/.test(await page.locator('.dc-tab tr[data-id="d2"]').innerText()), 'com a situação "Aguardando conferência"');
    await ir('deLanc/d2'); await page.locator('.de-ap').click(); await esp(400); await page.locator('#apO').selectOption('empresa'); ok(await page.locator('#apP').isVisible(), 'aprovar pergunta se já foi pago'); await page.locator('#apP').selectOption('sim'); await esp(150);
    ok(await page.locator('#apC').isVisible() && !(await page.locator('#apV').isVisible()), 'já pago: pede a conta, não o vencimento'); await foto('aprovar'); await page.locator('.modal [data-ok]').click(); await esp(2000);
    F = (await tits()).filter((y) => y.despEntId === 'd2'); ok(F.length === 1 && F[0].pagamentos.length === 1, 'aprovado e pago, um compromisso só'); c = await listaC(); ok(!c.includes('d2') && c.filter((y) => y === F[0].id).length === 1, 'na Despesa com combustível continua uma vez só');

    /* 8. terceiros: na mesma janela, só no Combustível */
    const nd = (await desps()).length, nm = (await banco('despEntCad')).length; await ir('combEntrega'); await page.locator('.sec-cab .jb-ent-novo').click(); await esp(900); await chip('paraQuem', 'terceiros'); await esp(250);
    ok(/Quem recebeu o combustível/.test(await page.locator('#camada [data-campo="motoristaNome"]').innerText()) && !(await visiveis()).includes('pago'), 'terceiros: pergunta quem recebeu'); await foto('terceiros');
    await K('motoristaNome').fill('CARRO DO DONO'); await K('motoristaNome').blur(); await K('valor').fill('135,00'); await salvar();
    F = (await tits()).filter((y) => y.valor === 135); ok(F.length === 1 && F[0].categoria === 'Combustível para terceiros' && F[0].beneficiarioNome === 'Carro do Dono' && F[0].pagamentos.length === 1 && !F[0].despEntId, 'gravado no Financeiro, já pago, na categoria de terceiros');
    ok((await desps()).length === nd && (await banco('despEntCad')).length === nm, 'não virou despesa de entrega nem cadastrou motorista');
    e = await listaE(); c = await listaC(); ok(!e.includes(F[0].id) && c.includes(F[0].id), 'aparece só na Despesa com combustível');

    /* 9. o total de combustível da entrega é o mesmo contado pelas duas telas; relatório e exportação incluem tudo */
    const tc = await page.evaluate((M) => { const D = DESP_ENTREGA_V177; const cats = ['Combustível para entrega']; const a = DATA.fTitulos.filter((t) => !t.cancelado && t.data.startsWith(M) && cats.includes(t.categoria)).reduce((s, t) => s + t.valor, 0); return a + dcDespEntV349().filter((t) => t.data.startsWith(M)).reduce((s, t) => s + t.valor, 0) + dcBombaV254().filter((t) => t.data.startsWith(M) && t.setorDC === 'Entrega').reduce((s, t) => s + t.valor, 0); }, M);
    const te = await totE(); ok(Math.abs(tc - te) < 0.005, `combustível da entrega igual nas duas contas: ${rs(tc)} e ${rs(te)}`);
    const rel = await page.evaluate(() => JSON.stringify(DESP_ENTREGA_V177.relPeriodo(DESP_ENTREGA_V177.TUDO()))); ok(rel.includes('Fin. 1') && (!DEZ || (rel.includes('Da bomba da fábrica') && rel.includes('"Bomba"'))) && rel.includes('Posto Teste'), 'o relatório do período traz as linhas do Financeiro e da bomba');
    await listaE(); const imp = await page.evaluate(() => ['d1', 'a1', ...(document.querySelector('tr[data-de="b1"]') ? ['b1'] : [])].map((id) => JB_LANC_FILTROS.itensMenu(document.querySelector(`tr[data-de="${id}"]`)).some((x) => x && x.l === 'Imprimir')));
    ok(imp.every(Boolean), 'imprimir e compartilhar funcionam na linha, também nas do Financeiro e da bomba');
    await ir('deRel'); await cabe('relatórios'); await ir('setor-combustivel'); await cabe('início do Combustível'); ok((await page.locator('.jb-ent-novo').count()) >= 1, 'o início do setor continua com o botão de lançar');
    ok(await page.evaluate(() => { const m = DATA.despEnt.filter((d) => d.tipo === 'desp' && d.st === 'aprovado').length; return DESP_ENTREGA_V177.controladoria(hoje().slice(0, 7), {}).length === m; }), 'na Controladoria só entram as despesas daqui: as linhas do Financeiro e da bomba não contam de novo');

    /* 10. quem não confere combustível: a mesma janela; fica aguardando, aparece nas duas telas e não vai sozinho ao Financeiro */
    await page.evaluate(() => { APP.isOwner = false; APP.uid = 'u_lanca'; APP.papel = 'gerente'; }); await ir('combEntrega'); await page.evaluate(() => novoCombEntrega()); await esp(900);
    await K('motoristaNome').fill('Motorista Alfa'); await K('motoristaNome').blur(); await K('valor').fill('66,00'); await salvar();
    D = (await desps()).find((y) => y.valor === 66); F = (await tits()).filter((y) => D && y.despEntId === D.id); c = await listaC();
    ok(D && D.st === 'aguardando' && D.pagoNaHora === true && D.contaId === '__caixa' && F.length === 0 && c.includes(D.id), 'quem não confere lança e fica aguardando, já dizendo que foi pago; aparece nas duas, sem ir ao Financeiro');
    await page.evaluate(() => { APP.isOwner = true; APP.uid = 'u_DONO'; APP.papel = 'admin'; }); await ir('deLanc/' + D.id); await page.locator('.de-ap').click(); await esp(400);
    ok((await page.locator('#apO').inputValue()) === 'empresa' && (await page.locator('#apP').inputValue()) === 'sim', 'quem aprova já encontra marcado que a empresa pagou na hora'); await page.locator('.modal [data-ok]').click(); await esp(1800);
    F = (await tits()).filter((y) => y.despEntId === D.id); ok(F.length === 1 && F[0].pagamentos.length === 1 && F[0].valor === 66, 'aprovado, entra no Financeiro já pago, uma vez');
    ok(page.erros.length === 0, 'sem erros de JavaScript' + (page.erros.length ? ': ' + page.erros.slice(0, 3).join(' | ') : ''));
    await page.context().close();
  }
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
