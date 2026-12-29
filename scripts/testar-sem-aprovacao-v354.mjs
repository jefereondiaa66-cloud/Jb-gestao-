#!/usr/bin/env node
// Teste de ponta a ponta da V354 (Despesas de entrega sem aprovação): não há mais "Aprovar" nem "Conferência"; o que o escritório lança já entra
// valendo e pago; quem não tem o Financeiro (o responsável do combustível) lança, corrige e cancela o próprio, e o compromisso acompanha pelo banco;
// o preço do litro no lugar do total (R$ 6,99 para 228,9 litros) é recusado; mudar de pago para a pagar acerta o pagamento. Programa REAL (saida/claude.html), banco simulado,
// dados fictícios em memória. Pedido do Jefferson (28/12/2026). Celular (390) e computador (1300).
// Uso: node scripts/construir.mjs && node scripts/testar-sem-aprovacao-v354.mjs [--fotos=pasta]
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

    /* 1. nada de aprovar nas telas; o que uma versão antiga deixou aparece como "não foi ao Financeiro" */
    await ir('despEnt'); await cabe('painel');
    const txt = () => page.locator('#svCorpo').innerText();
    let x = await txt(); ok(!/aprovar|aguardando|para conferir/i.test(x) && (await page.locator('#svCorpo [data-ap], #svCorpo .de-ap, #svCorpo .de-conf').count()) === 0, 'painel sem Aprovar, sem "Aguardando conferência" e sem "Para conferir"');
    ok(/2 despesas não foram ao Financeiro/.test(x) && /Sem foto do comprovante/i.test(x), 'mostra o que não foi ao Financeiro e os que estão sem foto'); await foto('painel', true);
    await page.locator('[data-semfoto]').click(); await esp(900); ok((await hash()) === '#/deLanc' && (await page.locator('#svCorpo tr[data-de]').count()) === 2, 'tocar em "Sem foto" abre a lista só com eles');
    const sit = await page.evaluate(() => [...document.querySelectorAll('[data-def] [data-f="st"] option')].map((o) => o.textContent).join('|')); ok(!/Aprovad|confer|Rejeitad/i.test(sit) && /A pagar/.test(sit), `filtro de situação: ${sit}`);
    await page.evaluate(() => DESP_ENTREGA_V177.reenviar('d1')); await esp(1500); let F = (await tits()).filter((t) => t.despEntId === 'd1'); ok(F.length === 1 && (await desps()).find((d) => d.id === 'd1').st === 'aprovado', '"Enviar ao Financeiro" libera o que ficou parado');

    /* 2. como o responsável do combustível, sem o Financeiro: o banco cria o compromisso (aqui, imitado) */
    await page.evaluate(() => {
      const S = window.__srv.estado, itens = (col) => { const o = {}; S.docs.forEach((d) => { if (d.colecao === col && d.dados.items) Object.entries(d.dados.items).forEach(([k, v]) => { if (v) o[k] = { v, doc: d.id }; }); }); return o; };
      window.__rpc = [];
      window.JB_NUVEM_API = { eu: () => null, rpc: async (fn, a) => { window.__rpc.push([fn, a.p && a.p.id, !!(a.p && a.p.conferir)]); if (fn !== 'jb_desp_ao_financeiro') return null;
        const D = itens('despEnt')[a.p.id], id = 'ft_' + a.p.id, T0 = itens('fin')[id]; if (window.__trava) return { ok: false, motivo: 'pago' }; if (a.p.conferir) return { ok: true };
        const pg = D.v.pagoNaHora && D.v.origem === 'empresa', doc = T0 ? T0.doc : [...S.docs.values()].find((d) => d.colecao === 'fin').id, base = JSON.parse(JSON.stringify(S.docs.get('fin/' + doc).dados));
        base.items[id] = { id, tipo: 'titulo', numero: 90, data: D.v.data, valor: D.v.valor, categoria: D.v.categoria, despEntId: a.p.id, pagamentos: pg ? [{ id: 'p1', valor: D.v.valor }] : [], cancelado: D.v.st === 'cancelado' ? { motivo: 'x' } : null }; S.gravarDireto('fin', doc, base);
        const dd = JSON.parse(JSON.stringify(S.docs.get('despEnt/' + D.doc).dados)); dd.items[a.p.id].fin = { id, data: D.v.data }; S.gravarDireto('despEnt', D.doc, dd); return { ok: true, criou: !T0, pago: pg }; } };
      APP.isOwner = false; APP.modo = 'nuvem'; APP.uid = 'u_resp'; APP.papel = 'gerente'; window.__ft = DATA.fTitulos; Object.defineProperty(DATA, 'fTitulos', { configurable: true, get: () => [], set: () => {} });
    });
    ok(await page.evaluate(() => !pode('fTitulos', 'e') && pode('deDesp', 'e')), 'ele lança despesa de entrega, mas não grava no Financeiro');
    await ir('despEnt'); await page.locator('[data-dir="combustivel"]').click(); await esp(900);
    let v = await visiveis(); ok(!v.includes('conferir') && v.includes('precoLitro') && v.includes('_conta') && v.includes('pago'), `janela do combustível com o preço por litro à vista, sem conferência: ${v.join(', ')}`);
    ok(await page.locator('#camada [data-campo="pago"] [data-escv="sim"]').getAttribute('aria-pressed') === 'true', 'já vem como pago');
    await K('motoristaNome').fill('Motorista Alfa'); await K('motoristaNome').blur(); await K('litros').fill('228.9'); await K('valor').fill('6,99'); await esp(300);
    ok(/R\$\s0,03 por litro/.test(await page.locator('#camada [data-campo="_conta"]').innerText()), 'a janela mostra que daria R$ 0,03 por litro'); await foto('preco-do-litro');
    await salvar(); ok(/preço vai em Preço por litro/.test(await page.locator('#camada [data-campo="valor"]').innerText()) && !(await desps()).some((d) => d.valor === 6.99), 'R$ 6,99 para 228,9 litros não salva: explica o erro no campo'); await foto('recusa');
    await K('precoLitro').fill('6,99'); await esp(300); ok((await K('valor').inputValue()) === '1.600,01', `com o preço no lugar certo, o total sai sozinho: R$ ${await K('valor').inputValue()}`);
    await salvar(); let D = (await desps()).find((d) => d.valor === 1600.01); F = (await tits()).filter((t) => D && t.despEntId === D.id);
    ok(D && D.st === 'aprovado' && D.pagoNaHora === true && D.criadoPor === 'u_resp' && F.length === 1 && F[0].pagamentos.length === 1, 'lançou: já vale, já pago, e o compromisso nasceu pelo banco, um só');
    await esp(1500); x = await page.evaluate((id) => { const d = DESP_ENTREGA_V177.TUDO().find((z) => z.id === id); return DESP_ENTREGA_V177.situ(d).t; }, D.id); ok(x === 'Pago', `situação para ele: ${x}`);
    await ir('deLanc/' + D.id); ok((await page.locator('#svCorpo .de-cr').count()) === 1 && (await page.locator('#svCorpo .de-cc').count()) === 1 && !/Aprovad|conferê/i.test(await txt()), 'ficha dele: Corrigir e Cancelar, sem aprovação'); await foto('ficha', true); await cabe('ficha');
    await page.locator('.de-cr').click(); await esp(900); ok(/6,99 por litro/.test(await page.locator('#crLt').innerText()), 'corrigir mostra o preço do litro'); await page.locator('#crV').fill('6,99'); await page.locator('#crM').fill('teste do litro'); await esp(700); await page.locator('.modal [data-ok]').click(); await esp(500);
    ok(await page.locator('.modal').count() === 1 && (await desps()).find((d) => d.id === D.id).valor === 1600.01, 'corrigir também recusa o preço do litro no total');
    await page.locator('#crV').fill('1.500,00'); await esp(800); await foto('corrigir'); await page.locator('.modal [data-ok]').click(); await esp(1800);
    D = (await desps()).find((d) => d.id === D.id); F = (await tits()).filter((t) => t.despEntId === D.id); ok(D.valor === 1500 && F.length === 1 && F[0].valor === 1500, 'ele corrige o que lançou e o Financeiro acompanha');
    await page.evaluate(() => { window.__trava = true; }); await ir('deLanc/' + D.id); await page.locator('.de-cc').click(); await esp(600); ok((await page.locator('.modal').count()) === 0 && /Já há pagamento no Financeiro/.test(await page.evaluate(() => document.body.innerText)), 'pagamento travado pelo Financeiro: avisa antes e nada muda');
    await page.evaluate(() => { window.__trava = false; }); await page.locator('.de-cc').click(); await esp(900); await page.locator('#ccM').fill('Lançado errado'); await esp(200); await page.locator('.modal [data-ok]').click(); await esp(1800);
    D = (await desps()).find((d) => d.id === D.id); F = (await tits()).filter((t) => t.despEntId === D.id); ok(D.st === 'cancelado' && F.length === 1 && F[0].cancelado, 'ele cancela o que lançou e o compromisso é cancelado junto');
    await ir('deLanc/d1'); ok((await page.locator('#svCorpo .de-cr').count()) === 0 && (await page.locator('#svCorpo .de-cc').count()) === 0, 'o que outra pessoa lançou, ele só vê');
    await ir('despEnt'); await page.locator('[data-dir="descarrego"]').click(); await esp(900); await K('motoristaNome').fill('Motorista Alfa'); await K('motoristaNome').blur(); await K('valor').fill('140,00'); await esp(200); await foto('descarrego'); await salvar();
    D = (await desps()).find((d) => d.valor === 140); ok(D && D.st === 'aprovado' && D.pagoNaHora && D.origem === 'empresa' && D.forma === 'Dinheiro' && (await tits()).some((t) => t.despEntId === D.id), 'descarrego também entra direto e já pago');

    /* 3. administrador, com o Financeiro: mudar de pago para a pagar (e voltar) acerta o pagamento, sem duplicar */
    await page.evaluate(() => { delete window.JB_NUVEM_API; delete DATA.fTitulos; DATA.fTitulos = window.__ft; APP.isOwner = true; APP.modo = 'local'; APP.uid = 'u_DONO'; APP.papel = 'admin'; }); await page.waitForTimeout(300);
    await ir('despEnt'); await page.locator('[data-dir="alimentacao"]').click(); await esp(900); await K('motoristaNome').fill('Motorista Alfa'); await K('motoristaNome').blur(); await K('valor').fill('55,00'); await salvar();
    D = (await desps()).find((d) => d.valor === 55); F = (await tits()).filter((t) => t.despEntId === D.id); ok(F.length === 1 && F[0].pagamentos.length === 1 && F[0].contaId === '__caixa', 'administrador lança: um compromisso, já pago pelo Caixa');
    const corr = async (pg) => { await ir('deLanc/' + D.id); await page.locator('.de-cr').click(); await esp(900); await page.locator('#crPg').selectOption(pg); await page.locator('#crM').fill('acerto do pagamento'); await esp(300); await page.locator('.modal [data-ok]').click(); await esp(1800); D = (await desps()).find((d) => d.id === D.id); F = (await tits()).filter((t) => t.despEntId === D.id); };
    await corr('nao'); ok(!D.pagoNaHora && F.length === 1 && F[0].pagamentos.every((p) => p.estornado) && F[0].condicao === 'A prazo', '"ainda não foi pago": o pagamento é estornado e vira conta a pagar');
    await corr('sim'); ok(D.pagoNaHora === true && F.length === 1 && F[0].pagamentos.filter((p) => !p.estornado).length === 1 && F[0].condicao === 'À vista', '"já foi pago": volta a ficar pago, com um pagamento só');
    await ir('deCfg'); x = await txt(); ok(/Quem corrige e cancela/.test(x) && !/Quem confere/.test(x), 'Configurações: "Quem corrige e cancela" no lugar de "Quem confere"'); await cabe('configurações');
    ok(page.erros.length === 0, 'sem erros de JavaScript' + (page.erros.length ? ': ' + page.erros.slice(0, 3).join(' | ') : ''));
    await page.context().close();
  }
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
