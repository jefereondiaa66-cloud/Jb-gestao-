#!/usr/bin/env node
// Teste de ponta a ponta das melhorias de EPIs e FERRAMENTAS EMPRESTADAS do almoxarifado (alm07) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo inventados (nenhum dado real, nenhum estoque verdadeiro movido):
//   A. Registros ANTIGOS (entrega de EPI sem validade, empréstimo com prazo, EPI sem CA) abrem como sempre; só abrir as telas não grava nada
//   B. Entrega de EPI pelo formulário: o saldo cai uma vez, o CA e a validade do cadastro vão para a entrega, EPI sem CA entrega sem CA (nada inventado),
//      trocar de EPI não deixa o CA do anterior, a ficha e o histórico atualizam; entrega antiga não é mexida
//   C. CA: EPI sem CA, CA vencido e CA perto de vencer (contadores, lista e PENDÊNCIAS de baixa prioridade); informar/corrigir/apagar o CA grava de verdade;
//      CA que não é número é recusado; entregas antigas continuam como estavam; as novas já saem com o CA
//   D. Quem recebeu: por EPI, por funcionário e por período; pessoa do cadastro do Pessoal tem ficha; exportação
//   E. Ferramentas: empréstimo (com e sem prazo) → quem está com cada uma → devolução; atraso só com prazo vencido; perdida e danificada baixam o saldo uma só vez
//   F. Nenhum campo novo obrigatório, registros antigos validam, saldo negativo só aparece (não é corrigido), nada gravado só por abrir as telas
//   G. Celular sem rolagem para o lado, funções prontas para o menu (ALM07_V263), zero erros de JavaScript
// Uso: node scripts/construir.mjs && node scripts/testar-almox-epi-ferramentas-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo Pessoal', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Operador Exemplo' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
];
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0, total = 0; const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const titulo = (t) => console.log('\n' + t);
const erros = [];

async function abrir(largura = 1280) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: docsBase });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  const P = {
    page, ctx,
    ir: async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 10000, state: 'attached' }); },
    foto: (n) => page.screenshot({ path: join(OUT, 'epi-ferramentas-' + n + '.png'), fullPage: false }),
    texto: (sel = 'body') => page.evaluate((s) => (document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' '), sel),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|fin|fTitulos|titulos)/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
    espera: (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }),
  };
  return P;
}
const est = (page, id) => page.evaluate((id) => { const e = ALMOX_V52.estI(id); return { saldo: e.saldo, disp: e.disp, emp: e.emp, perda: e.perda, epi: e.epi, cm: e.cm }; }, id);
const estTodos = (page) => page.evaluate(() => Object.fromEntries(DATA.almItens.map((i) => { const e = ALMOX_V52.estI(i.id); return [i.id, { saldo: e.saldo, cm: Math.round(e.cm * 1e6) / 1e6 }]; })));
const reg = (page, mod, id) => page.evaluate(({ mod, id }) => JSON.parse(JSON.stringify(DATA[mod].find((x) => x.id === id) || null)), { mod, id });
const lembretes = (page, prefixo) => page.evaluate((p) => LEMBRETES_V61().filter((a) => a.key.startsWith('v61-' + p)).map((a) => ({ prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota, setor: a.setor })), prefixo);

/* dados de exemplo: 5 EPIs (cada um com UMA compra de 10), 2 ferramentas (3 e 5), 2 funcionários do almoxarifado e 1 do cadastro do Pessoal (f1) */
async function semear(page) {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    const d = (n) => addDias(hoje(), n);
    await mk({ id: 'e1', nome: 'Luva Exemplo', categoria: 'EPI', unidade: 'par', ca: '11111', caValidade: d(200) });
    await mk({ id: 'e2', nome: 'Capacete Exemplo', categoria: 'EPI', unidade: 'unidade' });
    await mk({ id: 'e3', nome: 'Bota Exemplo', categoria: 'EPI', unidade: 'par', ca: '22222', caValidade: d(-10) });
    await mk({ id: 'e4', nome: 'Óculos Exemplo', categoria: 'EPI', unidade: 'unidade', ca: '33333', caValidade: d(15) });
    await mk({ id: 'e5', nome: 'Protetor Exemplo', categoria: 'EPI', unidade: 'unidade', ca: '44444' });
    await mk({ id: 't1', nome: 'Furadeira Exemplo', categoria: 'Ferramentas', unidade: 'unidade', local: 'Armário F', especificacao: '600 W' });
    await mk({ id: 't2', nome: 'Martelo Exemplo', categoria: 'Ferramentas', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
    const d30 = d(-30);
    await gravar('almEntradas', { id: 'eA', criadoEm: d30 + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: d30, fornecedorId: 'fA', nota: 'N-1', itens: [{ itemId: 'e1', qtd: 10, preco: 5 }, { itemId: 'e2', qtd: 10, preco: 20 }, { itemId: 'e3', qtd: 10, preco: 50 }, { itemId: 'e4', qtd: 10, preco: 8 }, { itemId: 'e5', qtd: 10, preco: 3 }, { itemId: 't1', qtd: 3, preco: 300 }, { itemId: 't2', qtd: 5, preco: 25 }], frete: 0, total: 0, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
    await gravar('almFuncionarios', { id: 'p1', jbt: 'func', nome: 'Pessoa Exemplo Um', funcao: 'Forneiro', setor: 'Produção', ativo: true, criadoEm: new Date().toISOString() }, null);
    await gravar('almFuncionarios', { id: 'p2', jbt: 'func', nome: 'Pessoa Exemplo Dois', funcao: 'Motorista', setor: 'Manutenção', ativo: true, criadoEm: new Date().toISOString() }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 7 && DATA.almEntradas.length === 1 && DATA.almFuncionarios.length === 2, null, { timeout: 15000 });
}
/* registros ANTIGOS: só os campos que sempre existiram (entrega de EPI sem validade e sem CA; empréstimo antigo com prazo já vencido) */
async function antigos(page) {
  await page.evaluate(async () => {
    const d = (n) => addDias(hoje(), n);
    await gravar('almEpis', { id: 'epiAnt1', jbt: 'epi', data: d(-20), funcId: 'p1', itemId: 'e2', qtd: 1, motivo: 'Entrega inicial', entregador: 'Fulano Exemplo', ca: '', criadoEm: d(-20) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    await gravar('almEpis', { id: 'epiAnt2', jbt: 'epi', data: d(-5), funcId: 'f1', itemId: 'e1', qtd: 2, motivo: 'Entrega inicial', entregador: '', ca: '', criadoEm: d(-5) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
    await gravar('almEmprestimos', { id: 'empAnt1', jbt: 'emprestimo', data: d(-12), previsao: d(-5), itemId: 't2', qtd: 1, funcId: 'p2', setor: 'Manutenção', obs: '', devData: '', devEstado: '', devObs: '', criadoEm: d(-12) + 'T09:00:00.000Z', criadoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almEpis.length === 2 && DATA.almEmprestimos.length === 1, null, { timeout: 15000 });
}
/* formulário de entrega de EPI pelo caminho que a pessoa usa */
async function entregarPeloFormulario(P, { func, item, qtd }) {
  const { page, ir } = P;
  await ir('#/almEpis/novo', '#c_funcId');
  await setSel(page, '#c_funcId', func); await setSel(page, '#c_itemId', item); await page.fill('#c_qtd', String(qtd));
  await page.waitForTimeout(300);
  const antes = await page.evaluate(() => DATA.almEpis.length);
  await page.click('[data-acao="salvar"]');
  const conf = page.locator('.veu .btn.pri[data-ok], .veu .btn.pri').last();
  await page.waitForTimeout(500);
  if (await page.locator('.vv-modal [data-ok], .veu .modal .btn.pri').count()) { await page.locator('.vv-modal [data-ok], .veu .modal .btn.pri').last().click(); }
  await page.waitForFunction((n) => DATA.almEpis.length === n + 1, antes, { timeout: 15000 });
  await page.waitForTimeout(400);
}
/* na tela de computador os filtros e as listas de escolha são trocados por seletores próprios: o teste muda o valor e avisa a tela como um clique faria */
const setSel = (page, seletor, valor) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [seletor, valor]);
/* espera a janela assentar (o campo de data acabou de perder o foco) antes de tocar no botão */
const okModal = async (page) => { await page.waitForTimeout(350); await page.click('.vv-modal [data-ok]'); };
const esperaTexto = (page, sel, re) => page.waitForFunction(([s, r]) => new RegExp(r, 'i').test((document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' ')), [sel, re.source], { timeout: 12000 });
const resumoTxt = (page) => page.evaluate(() => (document.querySelector('#resumoMod') || document.body).innerText.replace(/\s+/g, ' '));

/* ====================================================================================================================== */
titulo('A. Registros ANTIGOS abrem como sempre; só abrir as telas não grava nada');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    const bd0 = await P.banco(); const e0 = await estTodos(page);
    await ir('#/almEpis', '#resumoMod'); await page.waitForTimeout(500);
    let t = await P.texto('#conteudo');
    ok(/EPIs sem CA cadastrado/i.test(t) && /Entregas sem CA registrado/i.test(t) && /Funcionário Exemplo Pessoal/.test(t) && /Pessoa Exemplo Um/.test(t), 'a lista de EPIs abre com os atalhos e as duas entregas antigas (uma de pessoa do cadastro do Pessoal)');
    await ir('#/almEpis/epiAnt1'); await page.waitForTimeout(900);
    ok(!(await page.locator('.toast.erro, .toast.err').count()) && /Capacete Exemplo/.test(await P.texto()), 'a entrega antiga abre (comprovante), sem "registro não encontrado"');
    await page.evaluate(() => { try { JB_COMP1.fechar(false); } catch (e) {} }); await page.waitForTimeout(300);
    await ir('#/almEmprestimos', '#resumoMod'); await page.waitForTimeout(500);
    t = await P.texto('#conteudo');
    ok(/Devolução atrasada/i.test(t) && /Martelo Exemplo/.test(t) && /Atrasada/i.test(t), 'o empréstimo antigo, com prazo vencido, aparece como atrasado');
    await ir('#/almFuncionarios', '#resumoMod'); await page.waitForTimeout(400);
    t = await P.texto('#conteudo');
    ok(/Funcionário Exemplo Pessoal/.test(t) && /cadastro do Pessoal/.test(t), 'Funcionários avisa quem recebeu pelo cadastro do Pessoal e mostra o link da ficha');
    await ir('#/almFicha/f1', '#svCorpo'); await page.waitForTimeout(400);
    t = await P.texto('#svCorpo');
    ok(/Funcionário Exemplo Pessoal/.test(t) && /Luva Exemplo/.test(t) && !/Funcionário não encontrado/.test(t), 'a ficha de quem está só no cadastro do Pessoal abre e mostra a entrega dele (antes dava "não encontrado")');
    ok(!(await page.locator('#fcEpi').count()) && !(await page.locator('a[href^="#/almFuncionarios/f1"]').count()) && /Entregas sem CA registrado/i.test(t), 'essa ficha não oferece "Entregar EPI" nem "Editar cadastro" (não cria pessoa duplicada) e conta as entregas sem CA');
    await ir('#/almFicha/p1', '#svCorpo'); await page.waitForTimeout(400);
    ok(await page.locator('#fcEpi').count() === 1 && /Capacete Exemplo/.test(await P.texto('#svCorpo')), 'a ficha de quem é do cadastro do almoxarifado continua com "Entregar EPI"');
    await ir('#/almItens/e2', '[data-campo="ca"]'); await page.waitForTimeout(500);
    ok(/Ainda não foi entregue|Entregue 1 vez/.test(await P.texto()) && /Sem CA/.test(await P.texto()), 'o cadastro do EPI mostra a situação do CA e as entregas');
    await page.evaluate(() => { try { fecharRota(true); } catch (e) {} }); await page.waitForTimeout(300);
    ok(bd0 === await P.banco() && JSON.stringify(e0) === JSON.stringify(await estTodos(page)), 'nada foi gravado só por abrir as telas e nenhum saldo mudou');
    const antigoOk = await page.evaluate(() => { const a = DATA.almEpis.find((x) => x.id === 'epiAnt1'); const r = conferirRegistro('almEpis', { ...a }); const b = DATA.almEmprestimos.find((x) => x.id === 'empAnt1'); const r2 = conferirRegistro('almEmprestimos', { ...b }); return Object.keys(r.erros).length + Object.keys(r2.erros).length; });
    ok(antigoOk === 0, 'os registros antigos continuam passando na conferência (nenhum campo novo é obrigatório)');
  } catch (e) { ok(false, 'erro no roteiro (A): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('B. Entrega de EPI pelo formulário: saldo cai uma vez, CA e validade do cadastro vão para a entrega, ficha e histórico atualizam');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    const s0 = await est(page, 'e1'); const ant = await reg(page, 'almEpis', 'epiAnt2');
    await entregarPeloFormulario(P, { func: 'p1', item: 'e1', qtd: 3 });
    const s1 = await est(page, 'e1');
    ok(s0.saldo === 8 && s1.saldo === 5 && s1.epi === 5, `entregar 3 pares baixa o saldo uma vez: ${s0.saldo} → ${s1.saldo}`);
    const nova = await page.evaluate(() => DATA.almEpis.filter((x) => x.itemId === 'e1' && x.funcId === 'p1')[0]);
    ok(nova && nova.ca === '11111' && nova.caValidade === await page.evaluate(() => addDias(hoje(), 200)), `a entrega nova grava o CA (${nova && nova.ca}) e a validade do cadastro do EPI`);
    ok(JSON.stringify(await reg(page, 'almEpis', 'epiAnt2')) === JSON.stringify(ant), 'a entrega antiga (sem CA) continua exatamente como estava');
    /* EPI sem CA: a entrega fica sem CA, nada inventado */
    await entregarPeloFormulario(P, { func: 'p2', item: 'e2', qtd: 2 });
    const semCa = await page.evaluate(() => DATA.almEpis.filter((x) => x.itemId === 'e2' && x.funcId === 'p2')[0]);
    ok(semCa && !String(semCa.ca || '').trim() && !semCa.caValidade, 'EPI sem CA no cadastro entrega sem CA e sem validade (nada é inventado)');
    ok((await est(page, 'e2')).saldo === 7, 'o saldo do capacete: 10 − 1 (antiga) − 2 = 7');
    /* trocar de EPI no formulário não deixa o CA do anterior */
    await ir('#/almEpis/novo', '#c_itemId');
    await setSel(page, '#c_itemId', 'e1'); await page.waitForTimeout(250);
    const v1 = await page.inputValue('#c_ca');
    await setSel(page, '#c_itemId', 'e2'); await page.waitForTimeout(250);
    const v2 = await page.inputValue('#c_ca');
    ok(v1 === '11111' && v2 === '', 'ao trocar de EPI o campo do CA acompanha o cadastro do novo (11111 → vazio), nunca sobra o do anterior');
    ok(/não tem número de CA cadastrado/.test(await P.texto('#c_ca')+await page.evaluate(() => document.querySelector('[data-calc="_caSit"]').innerText)), 'o formulário avisa que o EPI está sem CA e que pode entregar assim mesmo');
    await page.evaluate(() => fecharRota(true)); await page.waitForTimeout(300);
    /* ficha e histórico */
    await ir('#/almFicha/p1', '#svCorpo'); await page.waitForTimeout(400);
    let t = await P.texto('#svCorpo');
    ok(/Luva Exemplo/.test(t) && /11111/.test(t) && /Capacete Exemplo/.test(t) && /2 Entregas de EPI/i.test(t), 'a ficha de Pessoa Exemplo Um mostra as 2 entregas, com o CA da nova e "sem CA" na antiga');
    const ths = await page.evaluate(() => [...document.querySelectorAll('#svCorpo th')].map((x) => x.textContent.trim()));
    ok(/sem CA/i.test(t) && ths.includes('Validade do CA') && /04\/07\/2027|\d\d\/\d\d\/\d{4}/.test(t), 'a ficha tem a coluna "Validade do CA" (com a validade da entrega nova) e marca a entrega sem CA');
    await ir('#/almEpis', '#resumoMod'); await page.waitForTimeout(400);
    t = await P.texto('#corpoLista');
    ok(/Luva Exemplo/.test(t) && /Capacete Exemplo/.test(t) && await page.locator('#corpoLista tbody tr').count() === 4, 'o histórico de entregas lista as 4 entregas (2 antigas e 2 novas)');
  } catch (e) { ok(false, 'erro no roteiro (B): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('C. CA: sem CA, vencido e perto de vencer (atalhos, lista, PENDÊNCIAS); informar, corrigir e apagar grava de verdade');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    const r = await page.evaluate(() => { const x = ALM07_V263.resumoCA(); return { sem: x.sem.map((i) => i.id), vencido: x.vencido.map((i) => i.id), vence: x.vence.map((i) => i.id), semval: x.semval.map((i) => i.id), ok: x.ok.map((i) => i.id), dias: x.diasAvisoCA, ent: x.entregas, entSem: x.entregasSemCA }; });
    ok(JSON.stringify(r.sem) === '["e2"]' && JSON.stringify(r.vencido) === '["e3"]' && JSON.stringify(r.vence) === '["e4"]' && JSON.stringify(r.semval) === '["e5"]' && JSON.stringify(r.ok) === '["e1"]', 'o resumo separa: sem CA (capacete), vencido (bota), vence em 15 dias (óculos), CA sem validade (protetor) e em dia (luva)');
    ok(r.dias === 30 && r.ent === 2 && r.entSem === 2, 'o prazo do lembrete é 30 dias e as 2 entregas antigas estão sem CA');
    const bd0 = await P.banco();
    await ir('#/almEpis', '#resumoMod'); await page.waitForTimeout(400);
    let t = await resumoTxt(page);
    ok(/1 EPIs sem CA cadastrado/i.test(t) && /1 CA vencido/i.test(t) && /1 CA perto de vencer/i.test(t) && /2 Entregas sem CA registrado/i.test(t), 'os atalhos mostram 1 sem CA, 1 vencido, 1 perto de vencer e 2 entregas sem CA');
    await page.click('[data-a07="ca|sem"]'); await page.waitForTimeout(400);
    t = await P.texto('.alm07-painel');
    ok(/Capacete Exemplo/.test(t) && !/Luva Exemplo/.test(t) && !/Bota Exemplo/.test(t) && /Sem CA/.test(t), 'tocar em "EPIs sem CA" lista só o capacete');
    ok(!/\b(11111|22222|33333|44444)\b/.test(t), 'a lista de EPIs sem CA não mostra nenhum número de CA (nada inventado)');
    await page.click('[data-a07="ca|"]'); await page.waitForTimeout(400);
    t = await P.texto('.alm07-painel');
    ok(/CA vencido há 10 dias/.test(t) && /CA vence em 15 dias/.test(t) && /CA sem validade/.test(t) && /CA em dia/.test(t), 'a lista completa diz a situação de cada CA (vencido há 10 dias, vence em 15 dias, sem validade, em dia)');
    ok(bd0 === await P.banco(), 'abrir os atalhos e a lista de CA não gravou nada');
    /* PENDÊNCIAS */
    const ps = await lembretes(page, 'epi-'); const pv = await lembretes(page, 'ca-');
    const pSem = ps.find((x) => /sem número de CA/.test(x.titulo)), pVence = ps.find((x) => /perto de vencer/.test(x.titulo));
    ok(pSem && pSem.prio === 'baixa' && pSem.rota === '#/almEpis' && pSem.setor === 'Almoxarifado' && /Capacete Exemplo/.test(pSem.det) && /Nada é preenchido sozinho/.test(pSem.det), 'PENDÊNCIAS: lembrete de BAIXA prioridade dos EPIs sem CA, que leva à tela de EPIs e diz que nada é preenchido sozinho');
    ok(pVence && pVence.prio === 'baixa' && /Óculos Exemplo/.test(pVence.det) && /até 30 dias/.test(pVence.titulo), 'PENDÊNCIAS: lembrete de baixa prioridade do CA perto de vencer (óculos), com o prazo de 30 dias');
    ok(pv.length === 1 && pv[0].prio === 'media' && /Bota Exemplo/.test(pv[0].det), 'o aviso de CA vencido que já existia continua (prioridade média)');
    /* informar o CA do capacete pela tela */
    await page.click('[data-a07="ca|sem"]'); await page.waitForTimeout(300);
    await page.click('[data-a07="informar|e2"]'); await page.waitForSelector('#a07ca'); 
    await page.fill('#a07ca', 'abc'); await okModal(page); await page.waitForTimeout(400);
    ok(await page.locator('#a07ca').count() === 1 && (await reg(page, 'almItens', 'e2')).ca === '', 'um CA que não é número é recusado e nada é gravado');
    await page.fill('#a07ca', 'CA 55.555'); await page.fill('#a07cv', await page.evaluate(() => addDias(hoje(), 365)));
    await okModal(page); await P.espera(() => DATA.almItens.find((i) => i.id === 'e2').ca === '55555');
    const e2 = await reg(page, 'almItens', 'e2');
    ok(e2.ca === '55555' && e2.caValidade === await page.evaluate(() => addDias(hoje(), 365)), 'informar o CA grava o número limpo (55555) e a validade no cadastro do EPI');
    await page.waitForTimeout(1500);
    const bancoCa = (await P.banco()).includes('\\"ca\\":\\"55555\\"');
    ok(bancoCa, 'o CA foi parar no banco (servidor simulado), não só na tela');
    await esperaTexto(page, '#resumoMod', /0 EPIs sem CA cadastrado/).catch(() => {});
    t = await resumoTxt(page);
    ok(/0 EPIs sem CA cadastrado/i.test(t), 'o atalho "sem CA" cai para 0 na hora');
    ok(!(await lembretes(page, 'epi-')).some((x) => /sem número de CA/.test(x.titulo)), 'e o lembrete de EPI sem CA some de PENDÊNCIAS');
    ok(JSON.stringify(await reg(page, 'almEpis', 'epiAnt1')).includes('"ca":""') && !(await reg(page, 'almEpis', 'epiAnt1')).caValidade, 'a entrega antiga do capacete continua sem CA (não foi mexida)');
    /* a próxima entrega já sai com o CA */
    await entregarPeloFormulario(P, { func: 'p2', item: 'e2', qtd: 1 });
    const nova = await page.evaluate(() => DATA.almEpis.filter((x) => x.itemId === 'e2' && x.funcId === 'p2').slice(-1)[0]);
    ok(nova.ca === '55555' && !!nova.caValidade, 'a entrega seguinte do capacete já grava o CA 55555 e a validade');
    /* corrigir a validade e apagar o CA */
    await ir('#/almEpis', '#resumoMod'); await page.click('[data-a07="ca|"]'); await page.waitForTimeout(300);
    await page.click('[data-a07="informar|e2"]'); await page.waitForSelector('#a07ca');
    ok(await page.inputValue('#a07ca') === '55555', 'o botão de corrigir já abre com o CA que está gravado');
    await page.fill('#a07ca', ''); await page.fill('#a07cv', ''); await okModal(page);
    await P.espera(() => DATA.almItens.find((i) => i.id === 'e2').ca === '');
    ok((await reg(page, 'almItens', 'e2')).caValidade === '', 'apagar o CA e a validade limpa os dois campos no cadastro');
    /* CA vencido ao informar pede confirmação */
    await page.click('[data-a07="informar|e2"]'); await page.waitForSelector('#a07ca');
    await page.fill('#a07ca', '66666'); await page.fill('#a07cv', await page.evaluate(() => addDias(hoje(), -3)));
    await okModal(page); await page.waitForTimeout(500);
    ok(/já passou|venceu|já venceu/i.test(await P.texto('.veu:last-of-type')) && (await reg(page, 'almItens', 'e2')).ca === '', 'validade que já passou pede confirmação antes de gravar');
    await page.locator('.veu .btn.pri:not([disabled])').last().click(); await P.espera(() => DATA.almItens.find((i) => i.id === 'e2').ca === '66666');
    ok(true, 'confirmando, o CA vencido é gravado');
    /* o filtro do cadastro dos produtos */
    await ir('#/almItens', '#resumoMod');
    await setSel(page, 'select[data-f="_ca"]', 'vencido'); await page.waitForTimeout(400);
    t = await P.texto('#corpoLista');
    ok(/Bota Exemplo/.test(t) && /Capacete Exemplo/.test(t) && !/Luva Exemplo/.test(t), 'no cadastro dos produtos o filtro "CA do EPI › CA vencido" lista a bota e o capacete');
  } catch (e) { ok(false, 'erro no roteiro (C): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('D. Quem recebeu: por EPI, por funcionário e por período');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    await page.evaluate(async () => {
      const mk = (id, data, funcId, itemId, qtd, ca) => gravar('almEpis', { id, jbt: 'epi', data, funcId, itemId, qtd, motivo: 'Entrega inicial', entregador: '', ca, criadoEm: data + 'T10:00:00.000Z', criadoPor: 'u_DONO' }, null);
      const d = (n) => addDias(hoje(), n);
      await mk('q1', d(-40), 'p1', 'e1', 2, '11111'); await mk('q2', d(-10), 'p2', 'e1', 1, '11111'); await mk('q3', d(-2), 'p1', 'e1', 1, '');
      await mk('q4', d(-1), 'p2', 'e4', 2, '33333');
    });
    await page.waitForFunction(() => DATA.almEpis.length === 6, null, { timeout: 10000 });
    const g = await page.evaluate(() => ALM07_V263.quemRecebeu('e1').map((x) => ({ n: x.nome, q: x.qtd, e: x.n, cas: x.cas, sem: x.sem })));
    const p1 = g.find((x) => x.n === 'Pessoa Exemplo Um'), p2 = g.find((x) => x.n === 'Pessoa Exemplo Dois'), pf = g.find((x) => x.n === 'Funcionário Exemplo Pessoal');
    ok(g.length === 3 && p1.q === 3 && p1.e === 2 && p1.sem === 1 && p2.q === 1 && pf.q === 2, 'quem recebeu a luva: Um 3 pares em 2 entregas (1 sem CA), Dois 1 par, e a pessoa do cadastro do Pessoal 2 pares');
    const per = await page.evaluate(() => ALM07_V263.quemRecebeu('e1', { de: addDias(hoje(), -15), ate: addDias(hoje(), 0) }).map((x) => x.nome + ':' + x.qtd).sort().join('|'));
    ok(per === 'Funcionário Exemplo Pessoal:2|Pessoa Exemplo Dois:1|Pessoa Exemplo Um:1', 'por período (últimos 15 dias) a entrega de 40 dias atrás sai da conta');
    const oq = await page.evaluate(() => ALM07_V263.oQueRecebeu('p1').map((x) => x.nome + ':' + x.qtd).sort().join('|'));
    ok(/Capacete Exemplo:1/.test(oq) && /Luva Exemplo:3/.test(oq), 'o que Pessoa Exemplo Um recebeu: luva 3 e capacete 1');
    /* pela tela: escolher o EPI */
    await ir('#/almEpis', '#resumoMod');
    await setSel(page, 'select[data-f="itemId"]', 'e1'); await page.waitForTimeout(500);
    let t = await P.texto('.alm07-painel');
    ok(/Quem recebeu Luva Exemplo/.test(t) && /Pessoa Exemplo Um/.test(t) && /Pessoa Exemplo Dois/.test(t) && /Funcionário Exemplo Pessoal/.test(t) && !/Óculos/.test(t), 'filtrando pelo EPI aparece "Quem recebeu Luva Exemplo" com as 3 pessoas');
    ok(await page.locator('.alm07-painel a[href="#/almFicha/f1"]').count() === 1 && await page.locator('.alm07-painel a[href="#/almFicha/p1"]').count() === 1, 'cada nome leva à ficha da pessoa (inclusive a do cadastro do Pessoal)');
    await setSel(page, 'input[data-f=\"data_de\"]', await page.evaluate(() => addDias(hoje(), -15))); await page.waitForTimeout(500);
    t = await P.texto('.alm07-painel');
    ok(/período: /.test(t) && /3 funcionários/.test(t) && await page.locator('#corpoLista tbody tr').count() === 3, 'com o período, a consulta e a lista mostram só as 3 entregas dos últimos 15 dias');
    await setSel(page, 'select[data-f="itemId"]', ''); await setSel(page, 'select[data-f="funcId"]', 'p1'); await page.waitForTimeout(500);
    t = await P.texto('.alm07-painel');
    ok(/O que Pessoa Exemplo Um recebeu/.test(t) && /Luva Exemplo/.test(t), 'filtrando pelo funcionário aparece o que ele recebeu');
    /* tocar em "Quem recebeu" na lista de CA e exportar */
    await setSel(page, 'select[data-f="funcId"]', ''); await setSel(page, 'input[data-f=\"data_de\"]', ''); await page.waitForTimeout(400);
    await page.click('[data-a07="ca|"]'); await page.waitForTimeout(300);
    await page.click('[data-a07="quem|e4"]'); await page.waitForTimeout(500);
    t = await P.texto('.alm07-painel');
    ok(/Quem recebeu Óculos Exemplo/.test(t) && /Pessoa Exemplo Dois/.test(t) && /33333/.test(t), 'o botão "Quem recebeu" da lista de CA leva direto à consulta do óculos, com o CA das entregas');
    await page.click('[data-a07^="exp|"]'); await page.waitForSelector('.menu-mais, [role=menu], .mm-item', { timeout: 4000 }).catch(() => {});
    ok(await page.locator('text=Exportar Excel').count() >= 1, 'a consulta tem o botão Exportar (visualizar, PDF, Excel)');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    /* consulta geral sem filtro */
    await page.evaluate(() => { const s = ui('almEpis'); s.f = {}; }); await page.click('[data-a07="ag|epi"]'); await page.waitForTimeout(400);
    t = await P.texto('.alm07-painel');
    ok(/Quem recebeu cada EPI/.test(t) && /Luva Exemplo/.test(t) && /Óculos Exemplo/.test(t) && /Pessoa Exemplo Um \(3\)/.test(t), 'sem filtro, "Quem recebeu cada EPI" resume todos os EPIs e quem recebeu cada um');
  } catch (e) { ok(false, 'erro no roteiro (D): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('E. Ferramentas: emprestar → quem está com cada uma → devolver; atraso; perdida e danificada baixam o saldo uma só vez');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    const d = (n) => page.evaluate((n) => addDias(hoje(), n), n);
    const t10 = await est(page, 't1');
    /* empréstimo pelo formulário, com o prazo que já vem (7 dias) */
    await ir('#/almEmprestimos/novo', '#c_itemId');
    ok(await page.inputValue('#c_previsao') === await d(7), 'o prazo já vem com 7 dias');
    await setSel(page, '#c_itemId', 't1'); await setSel(page, '#c_funcId', 'p1'); await page.fill('#c_qtd', '2'); await page.waitForTimeout(300);
    ok(/Ninguém está com ela agora/.test(await page.evaluate(() => document.querySelector('[data-calc="_quemTem"]').innerText)), 'ao escolher a ferramenta o formulário diz quem está com ela (ninguém)');
    await page.click('[data-acao="salvar"]'); await P.espera(() => DATA.almEmprestimos.length === 2); await page.waitForSelector('.veu', { state: 'detached', timeout: 8000 }); await page.waitForTimeout(500);
    const t11 = await est(page, 't1');
    ok(t10.saldo === 3 && t11.saldo === 3 && t11.emp === 2 && t11.disp === 1, `emprestar 2 não baixa o saldo (${t11.saldo}); só o disponível cai de ${t10.disp} para ${t11.disp}`);
    /* empréstimo SEM prazo (campo apagado): nunca atrasa */
    await ir('#/almEmprestimos/novo', '#c_itemId');
    await setSel(page, '#c_itemId', 't1'); await setSel(page, '#c_funcId', 'p2'); await page.fill('#c_qtd', '1'); await page.fill('#c_previsao', ''); await page.waitForTimeout(300);
    ok(/Pessoa Exemplo Um/.test(await page.evaluate(() => document.querySelector('[data-calc="_quemTem"]').innerText)), 'o formulário já mostra que Pessoa Exemplo Um está com 2 furadeiras');
    await page.click('[data-acao="salvar"]'); await P.espera(() => DATA.almEmprestimos.length === 3); await page.waitForSelector('.veu', { state: 'detached', timeout: 8000 }); await page.waitForTimeout(500);
    const semPrazo = await page.evaluate(() => DATA.almEmprestimos.find((x) => x.funcId === 'p2' && x.itemId === 't1'));
    ok(!semPrazo.previsao, 'o prazo é opcional: o empréstimo sem prazo foi gravado');
    /* quem está com cada ferramenta */
    await ir('#/almEmprestimos', '#resumoMod'); await page.waitForTimeout(500);
    let t = await P.texto('.alm07-painel');
    ok(/Furadeira Exemplo/.test(t) && /Pessoa Exemplo Um/.test(t) && /Pessoa Exemplo Dois/.test(t) && /sem prazo/.test(t) && /Martelo Exemplo/.test(t) && /atrasada há 5 dias/.test(t), 'o painel "Quem está com cada ferramenta agora" lista furadeira (2 pessoas, uma sem prazo) e o martelo atrasado há 5 dias');
    ok(!/atrasada há [0-9]+ dias?.*Furadeira|Furadeira.*atrasada/.test(t.replace(/Martelo.*$/, '')), 'a furadeira (dentro do prazo ou sem prazo) não aparece como atrasada');
    t = await resumoTxt(page);
    ok(/3 Com alguém agora/i.test(t) && /1 Devolução atrasada/i.test(t), 'os atalhos: 3 com alguém agora e 1 devolução atrasada (só o martelo)');
    await page.click('[data-a07e="ver|pes"]'); await page.waitForTimeout(400);
    t = await P.texto('.alm07-painel');
    ok(/Pessoa Exemplo Um/.test(t) && /Furadeira Exemplo/.test(t) && /Pessoa Exemplo Dois/.test(t), 'a visão "Por pessoa" mostra o que cada um está levando');
    await page.click('[data-a07e="ver|fer"]'); await page.waitForTimeout(300);
    /* PENDÊNCIAS: atraso só do martelo (aviso que já existia) */
    const pf = await lembretes(page, 'fer-');
    ok(pf.length === 1 && /1 ferramenta com devolução atrasada/.test(pf[0].titulo) && /Martelo Exemplo/.test(pf[0].det), 'PENDÊNCIAS lista só o martelo como atrasado (a furadeira sem prazo e a dentro do prazo não)');
    /* devolver o martelo atrasado em boa condição, pelo botão da tela */
    const m0 = await est(page, 't2');
    await page.click('[data-a07e="devolver|empAnt1"]'); await page.waitForSelector('#a07dd');
    await okModal(page); await P.espera(() => DATA.almEmprestimos.find((x) => x.id === 'empAnt1').devData);
    const m1 = await est(page, 't2');
    ok(m0.emp === 1 && m1.emp === 0 && m1.saldo === m0.saldo && m1.disp === m0.saldo, `devolver em boa condição: o martelo volta a ficar disponível (${m1.disp}) e o saldo não muda (${m1.saldo})`);
    ok((await lembretes(page, 'fer-')).length === 0, 'devolvido, o martelo some do aviso de atraso');
    /* devolver 1 furadeira PERDIDA: baixa o saldo uma só vez */
    const idP2 = semPrazo.id; const f0 = await est(page, 't1');
    await page.waitForTimeout(300);
    await page.click(`[data-a07e="devolver|${idP2}"]`); await page.waitForSelector('#a07dd');
    await setSel(page, '#a07de', 'Perdida'); await page.fill('#a07do', 'sumiu na obra');
    await okModal(page); await P.espera((id) => DATA.almEmprestimos.find((x) => x.id === id).devData, idP2);
    const f1 = await est(page, 't1');
    ok(f0.saldo === 3 && f1.saldo === 2 && f1.perda === 1 && f1.emp === 2, `furadeira perdida: o saldo cai uma vez (3 → ${f1.saldo}) e continuam 2 emprestadas a Pessoa Exemplo Um`);
    /* editar de novo o registro devolvido não baixa de novo */
    await page.evaluate(async (id) => { const x = JSON.parse(JSON.stringify(DATA.almEmprestimos.find((e) => e.id === id))); await gravarRegistro('almEmprestimos', { ...x, devObs: 'sumiu na obra (conferido)' }, x, false); }, idP2);
    await page.waitForTimeout(400);
    ok((await est(page, 't1')).saldo === 2, 'editar a observação do registro perdido não baixa o saldo outra vez (continua 2)');
    /* danificada: baixa uma vez e fica identificada */
    const idP1 = await page.evaluate(() => DATA.almEmprestimos.find((x) => x.funcId === 'p1' && x.itemId === 't1').id);
    await page.click(`[data-a07e="devolver|${idP1}"]`); await page.waitForSelector('#a07dd');
    await setSel(page, '#a07de', 'Danificada'); await page.fill('#a07do', 'cabo rompido');
    await okModal(page); await P.espera((id) => DATA.almEmprestimos.find((x) => x.id === id).devData, idP1);
    const f2 = await est(page, 't1');
    ok(f2.saldo === 0 && f2.perda === 3 && f2.emp === 0, `devolvida danificada (2 unidades): saldo ${f2.saldo}, baixas ${f2.perda}`);
    await esperaTexto(page, '#resumoMod', /1 Devolvidas danificadas/).catch(() => {});
    t = await resumoTxt(page);
    ok(/1 Devolvidas danificadas/i.test(t) && /1 Perdidas/i.test(t), 'os atalhos identificam 1 devolução danificada e 1 perdida');
    await page.click('[data-a07e="s|Perdida"]'); await page.waitForTimeout(400);
    t = await P.texto('#corpoLista');
    ok(await page.locator('#corpoLista tbody tr').count() === 1 && /perdida/i.test(t) && /sumiu na obra/.test(t), 'tocar em "Perdidas" lista só a perdida, com o que foi anotado');
    const kx = await page.evaluate(() => { const o = []; ALMOX_V52.kardexAlm().forEach((l) => l.forEach((m) => { if (/^Ferramenta/.test(m.tipo || '')) o.push(m.tipo + ':' + m.q); })); return o.sort(); });
    ok(JSON.stringify(kx) === '["Ferramenta danificada:-2","Ferramenta perdida:-1"]', `nas Movimentações a baixa aparece uma vez cada: ${kx.join(' | ')}`);
    /* histórico por ferramenta e por pessoa */
    await page.evaluate(() => ui('almEmprestimos').f = {}); await P.ir('#/almEmprestimos', '#resumoMod'); await setSel(page, 'select[data-f="itemId"]', 't1'); await page.waitForTimeout(500);
    t = await P.texto('#resumoMod');
    ok(/Histórico de Furadeira Exemplo/.test(t) && /2 empréstimos/.test(t) && /1 danificados/.test(t) && /1 perdidos/.test(t) && await page.locator('#corpoLista tbody tr').count() === 2, 'o histórico da furadeira: 2 empréstimos, 1 danificado, 1 perdido');
    await setSel(page, 'select[data-f="itemId"]', ''); await setSel(page, 'select[data-f="funcId"]', 'p2'); await page.waitForTimeout(500);
    ok(/Histórico de Pessoa Exemplo Dois/.test(await P.texto('#resumoMod')) && await page.locator('#corpoLista tbody tr').count() === 2, 'o histórico da pessoa: Pessoa Exemplo Dois tem 2 empréstimos (martelo e furadeira)');
    await ir('#/almFicha/p2', '#svCorpo'); await page.waitForTimeout(400);
    t = await P.texto('#svCorpo');
    const th2 = await page.evaluate(() => [...document.querySelectorAll('#svCorpo th')].map((x) => x.textContent.trim()));
    ok(/Martelo Exemplo/.test(t) && /Furadeira Exemplo/.test(t) && th2.includes('Devolver até') && th2.includes('Devolvida em'), 'a ficha da pessoa mostra as ferramentas, o prazo e a data da devolução');
    /* ferramenta com saldo e a identificação dela */
    await ir('#/almItens/t1', '[data-campo="obs"]'); await page.waitForTimeout(400);
    ok(/Nenhuma está emprestada agora/.test(await P.texto()) && /2 empréstimos/.test(await P.texto()) && /1 perdida/.test(await P.texto()), 'o cadastro da ferramenta mostra quem está com ela e o histórico de perdas');
    await page.evaluate(() => fecharRota(true));
  } catch (e) { ok(false, 'erro no roteiro (E): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('F. Saldo negativo só aparece; o cálculo do saldo não mudou');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page);
    await page.evaluate(async () => {
      await gravar('almAjustes', { id: 'neg1', itemId: 'e5', data: hoje(), tipo: 'saida', qtd: 11, motivo: 'Conferência de exemplo', criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null);
      await gravar('almEpis', { id: 'qn', jbt: 'epi', data: hoje(), funcId: 'p1', itemId: 'e5', qtd: 1, motivo: 'Entrega inicial', ca: '', criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null);
    });
    await page.waitForTimeout(400);
    const bd0 = await P.banco(); const s = await est(page, 'e5');
    ok(s.saldo === -2, `o protetor ficou com saldo ${s.saldo} (negativo de exemplo)`);
    await ir('#/almEpis', '#resumoMod'); await page.click('[data-a07="ca|"]'); await page.waitForTimeout(400);
    ok(/-2/.test(await P.texto('.alm07-painel')) && bd0 === await P.banco() && (await est(page, 'e5')).saldo === -2, 'a lista de CA mostra o saldo negativo sem corrigir nada e sem gravar');
    const todos = await estTodos(page);
    ok(todos.e1.saldo === 10 && todos.t1.saldo === 3 && todos.e5.saldo === -2, 'o cálculo do saldo continua o mesmo para os outros itens');
  } catch (e) { ok(false, 'erro no roteiro (F): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('G. Celular sem rolagem para o lado; funções prontas para o menu; sem erros de JavaScript');
{
  const P = await abrir(390); const { page, ir } = P;
  try {
    await semear(page); await antigos(page);
    const bd0 = await P.banco();
    await ir('#/almEpis', '#resumoMod'); await page.click('[data-a07="ca|"]'); await page.waitForTimeout(500); await P.foto('01-celular-epis');
    ok(await P.larg() <= 391, `EPIs com a lista de CA cabem no celular (largura ${await P.larg()})`);
    await page.click('[data-a07="ag|epi"]'); await page.waitForTimeout(400);
    ok(await P.larg() <= 391, `a consulta "quem recebeu" cabe no celular (largura ${await P.larg()})`);
    await ir('#/almEmprestimos', '#resumoMod'); await page.waitForTimeout(500); await P.foto('02-celular-ferramentas');
    ok(await P.larg() <= 391, `Ferramentas emprestadas cabem no celular (largura ${await P.larg()})`);
    await ir('#/almFicha/p1', '#svCorpo'); await page.waitForTimeout(400); await P.foto('03-celular-ficha');
    ok(await P.larg() <= 391, `a ficha do funcionário cabe no celular (largura ${await P.larg()})`);
    await ir('#/almFuncionarios', '#resumoMod'); await page.waitForTimeout(400);
    ok(await P.larg() <= 391, `Funcionários cabe no celular (largura ${await P.larg()})`);
    ok(bd0 === await P.banco(), 'nada foi gravado só por abrir as telas no celular');
    const api = await page.evaluate(() => { const A = window.ALM07_V263; return { fns: ['situacaoCA', 'resumoCA', 'resumoFerramentas', 'quemRecebeu', 'oQueRecebeu', 'historicoFerramenta', 'historicoFuncionario', 'informarCA', 'devolver', 'abrirQuemRecebeu', 'abrirEpisSemCA', 'abrirHistoricoFerramenta'].every((k) => typeof A[k] === 'function'), rotas: A.rotas, ficha: A.rotas.ficha('x'), f: A.resumoFerramentas() }; });
    ok(api.fns && api.rotas.epis === '#/almEpis' && api.rotas.emprestimos === '#/almEmprestimos' && api.ficha === '#/almFicha/x' && api.f.comAlguem.length === 1 && api.f.atrasadas.length === 1 && api.f.semPrazo.length === 0, 'ALM07_V263 entrega as funções e os endereços prontos para o menu');
    await page.evaluate(() => ALM07_V263.abrirEpisSemCA()); await page.waitForTimeout(500);
    ok(/Sem CA/.test(await P.texto('.alm07-painel')) && await page.evaluate(() => location.hash) === '#/almEpis', 'abrirEpisSemCA() leva à tela de EPIs já com a lista dos que estão sem CA (pelo JBNAV)');
  } catch (e) { ok(false, 'erro no roteiro (G): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
