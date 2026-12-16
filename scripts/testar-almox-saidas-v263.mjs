#!/usr/bin/env node
// Teste de ponta a ponta das melhorias de SAÍDAS E REQUISIÇÕES do almoxarifado (alm04) no navegador, com o banco central
// simulado (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo (nada de dado real, nenhum estoque verdadeiro movido):
//   A. Nova requisição para um funcionário CADASTRADO: a pessoa se acha digitando o nome (ou por um botão), o setor dela vem sozinho, "entregue por"
//      já vem com quem está logado, finalidade por botão, pedido × entregue ("Só tem 18" / "Entregar só 18"); grava funcId, qtdPedida e os
//      responsáveis; o SALDO baixa certo e o CUSTO MÉDIO continua o mesmo; a requisição entra na ficha do funcionário
//   B. Saída só para SETOR (sem pessoa), setor da lista e "Outro setor": nenhum campo novo é obrigatório e nada de novo é gravado sem ser pedido
//   C. Saldo insuficiente barrado na tela como sempre; sem destino barrado; nada é gravado quando barra
//   D. Devolução: limite por item, "Tudo", motivo por botão, quem devolveu (opcional); o SALDO sobe certo e o custo médio não muda; situação na ficha
//   E. Requisição ANTIGA (sem nenhum campo novo e com setor escrito à mão) abre, edita e salva sem ganhar campos nem perder o setor
//   F. Lista de Requisições: situação, contadores clicáveis (o que falta preencher), filtros, busca por item e por número
//   G. Documento para assinar: responsáveis no quadro do destino, pedido e devolvido, assinaturas na ordem
//   H. Repetir uma requisição, "parece repetida" e número repetido (aviso na ficha, na lista e no PENDÊNCIAS, sem mudar a numeração)
//   I. Janela rápida "Lançar saída": "entregue por" opcional (nome de quem está logado) e lista de setores sem os textos antigos
//   J. PENDÊNCIAS (só lembrete, baixa prioridade); nada é gravado só por abrir as telas; celular; sem erros de JavaScript
// Uso: node scripts/construir.mjs && node scripts/testar-almox-saidas-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const docsBase = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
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
    foto: (n) => page.screenshot({ path: join(OUT, 'saidas-' + n + '.png'), fullPage: false }),
    texto: (sel = 'body') => page.evaluate((s) => (document.querySelector(s) || document.body).innerText.replace(/\s+/g, ' '), sel),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
    /* tudo o que o banco central (simulado) guarda do almoxarifado e do Financeiro */
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|fin|fTitulos|titulos)/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
    fecharVeus: async () => { for (let n = 0; n < 6 && (await page.locator('.veu').count()); n++) { const b = page.locator('.veu [data-r]'); if (await b.count()) await b.last().click(); else await page.keyboard.press('Escape'); await page.waitForTimeout(250); } },
    confirmarDlg: async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 6000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); },
    cancelarDlg: async () => { await page.waitForSelector('.veu .modal [data-r="0"]', { timeout: 6000 }); await page.locator('.veu .modal [data-r="0"]').first().click(); await page.waitForTimeout(250); },
    espera: (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }),
    /* o campo de item é um select escondido atrás de uma busca: muda o valor e avisa a tela, como o controle faz */
    item: (k, id) => page.evaluate(({ k, id }) => { const s = document.querySelectorAll('select[data-si="itemId"]')[k]; s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); }, { k, id }),
    okModal: async () => { await page.locator('.veu [data-ok]').last().click(); await page.waitForTimeout(450); },
    toasts: () => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).join(' | ')),
  };
  return P;
}
const perto = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const est = (page, id) => page.evaluate((id) => { const e = ALMOX_V52.estI(id); return { saldo: e.saldo, cm: e.cm }; }, id);

/* dados de exemplo: dois produtos com saldo, dois funcionários do almoxarifado e UMA requisição ANTIGA (sem nenhum campo novo) */
async function semear(page) {
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: o.id, foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    await mk({ id: 'it1', nome: 'Parafuso Exemplo 10mm', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ id: 'it2', nome: 'Óleo Exemplo', categoria: 'Peças e manutenção', unidade: 'L' });
    await gravar('almFornecedores', { id: 'fA', nome: 'Fornecedor Exemplo A', ativo: true, criadoEm: new Date().toISOString() }, null);
    const d30 = addDias(hoje(), -30), d10 = addDias(hoje(), -10);
    await gravar('almEntradas', { id: 'eA', criadoEm: d30 + 'T10:00:00.000Z', criadoPor: 'u_DONO', data: d30, fornecedorId: 'fA', nota: 'N-1', itens: [{ itemId: 'it1', qtd: 20, preco: 4 }, { itemId: 'it2', qtd: 30, preco: 18.8 }], frete: 0, total: 644, forma: 'vista', pagoVia: 'PIX', parcelas: [], finTitulos: [] }, null);
    await gravarRegistro('almFuncionarios', { ...MODS.almFuncionarios.padrao(), id: 'fp1', nome: 'Maria da Silva Exemplo', funcao: 'Mecânica', setor: 'Manutenção' }, null, true);
    await gravarRegistro('almFuncionarios', { ...MODS.almFuncionarios.padrao(), id: 'fp2', nome: 'João Souza Exemplo', funcao: 'Forneiro', setor: 'Produção' }, null, true);
    /* requisição ANTIGA: sem funcId, sem finalidade, sem quem entregou e com o setor escrito à mão (que não está na lista padrão) */
    await gravar('almSaidas', { id: 'sOld', numero: 1, data: d10, setor: 'Marcenaria antiga', maquinaId: '', finalidade: '', solicitante: 'Fulano Exemplo', autorizado: '', entregador: '', obs: '',
      itens: [{ itemId: 'it1', qtd: 2, custoUnit: 4, custoTotal: 8 }], criadoEm: d10 + 'T09:00:00.000Z', criadoPor: 'u_DONO', alteradoEm: d10 + 'T09:00:00.000Z', alteradoPor: 'u_DONO' }, null);
  });
  await page.waitForFunction(() => DATA.almItens.length === 2 && DATA.almEntradas.length === 1 && DATA.almFuncionarios.length === 2 && DATA.almSaidas.length === 1, null, { timeout: 15000 });
}

/* ====================================================================================================================== */
titulo('A a E. Nova requisição, setor, saldo insuficiente, devolução e requisição antiga');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page);
    const nomeApp = await page.evaluate(() => APP.nome);
    const dia = await page.evaluate(() => hoje());
    const ant = { a: await est(page, 'it1'), b: await est(page, 'it2') };
    ok(ant.a.saldo === 18 && perto(ant.a.cm, 4) && ant.b.saldo === 30 && perto(ant.b.cm, 18.8), `ponto de partida: parafusos 20 − 2 (requisição antiga) = 18 a R$ 4,00; óleo 30 L a R$ 18,80 (${ant.a.saldo}/${ant.a.cm} e ${ant.b.saldo}/${ant.b.cm})`);
    const bd0 = await P.banco();

    /* ---------- A. funcionário cadastrado ---------- */
    await ir('#/almSaida/nova', '#sOk');
    ok(await page.inputValue('#sEnt') === nomeApp && nomeApp !== '', `"Entregue por" já vem com o nome de quem está logado (${nomeApp}) e pode ser trocado`);
    const opSetor = await page.$$eval('#sSetor option', (os) => os.map((o) => o.textContent));
    ok(['Cozinha', 'Manutenção', 'Produção', 'Administrativo', 'Combustível'].every((s) => opSetor.includes(s)) && opSetor.some((s) => /Outro setor/.test(s)), `o setor é uma lista padrão (${opSetor.length - 2} setores) com a opção "Outro setor"`);
    ok(!opSetor.some((s) => /Marcenaria antiga/.test(s)), 'o setor escrito à mão numa requisição antiga NÃO entra na lista oferecida para lançamentos novos');
    ok(await page.locator('#sSolChips button').count() === 2, 'os funcionários cadastrados aparecem como botões para tocar (2)');
    await page.fill('#sSol', 'maria'); await page.dispatchEvent('#sSol', 'change'); await page.waitForTimeout(250);
    ok(/Maria da Silva Exemplo/.test(await page.innerText('#sSolH')) && /ficha/.test(await page.innerText('#sSolH')), 'digitar só "maria" acha a pessoa e diz que a entrega vai para a ficha dela');
    ok(await page.inputValue('#sSetor') === 'Manutenção', 'o setor da pessoa (Manutenção) veio sozinho');
    await page.click('#sSolChips button:has-text("João Souza Exemplo")'); await page.waitForTimeout(250);
    ok(await page.inputValue('#sSol') === 'João Souza Exemplo' && await page.inputValue('#sSetor') === 'Produção', 'tocar no nome do João troca a pessoa e o setor (Produção), pois ninguém tinha escolhido o setor');
    ok(!(await page.locator('[data-a04novo]').count()), 'com a pessoa achada não aparece "Cadastrar funcionário novo"');
    await P.item(0, 'it1'); await page.waitForTimeout(200);
    await page.fill('[data-si="qtd"]', '25'); await page.waitForTimeout(250);
    ok(/Só tem 18/.test(await page.innerText('[data-a04falta="0"]')) && await page.locator('[data-a04so="0"]').count() === 1, 'pedir 25 de 18 avisa na própria linha: "Só tem 18" com o botão "Entregar só 18"');
    await P.foto('01-nova-requisicao');
    await page.click('[data-a04so="0"]'); await page.waitForTimeout(250);
    ok(await page.inputValue('[data-si="qtd"]') === '18' && await page.inputValue('[data-si="ped"]') === '25', 'o botão entrega os 18 e guarda os 25 como o que foi pedido');
    await page.fill('[data-si="qtd"]', '5'); await page.waitForTimeout(200);
    ok(/Entregue a menos que o pedido/.test(await page.innerText('#sResumo')), 'o resumo mostra "Entregue a menos que o pedido"');
    await page.click('#sFinChips button:has-text("Troca de peça")'); await page.waitForTimeout(150);
    ok(await page.inputValue('#sFin') === 'Troca de peça', 'a finalidade se escolhe por botão (e continua livre para escrever)');
    await page.fill('#sAut', 'Chefe Exemplo');
    ok(await page.locator('#sObs').count() === 1 && !(await page.locator('#sFin[required], #sEnt[required], #sAut[required], #sSol[required]').count()), 'pessoa, finalidade, entregue por e autorizado por não são obrigatórios na tela');
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera(() => DATA.almSaidas.length === 2, null, 15000);
    await page.waitForTimeout(500);
    const r2 = await page.evaluate(() => DATA.almSaidas.find((s) => +s.numero === 2));
    ok(r2 && r2.funcId === 'fp2' && r2.solicitante === 'João Souza Exemplo' && r2.setor === 'Produção' && r2.finalidade === 'Troca de peça' && r2.entregador === nomeApp && r2.autorizado === 'Chefe Exemplo',
      `a requisição 2 gravou o funcionário do cadastro (funcId), o nome completo, o setor, a finalidade, quem entregou (${r2 && r2.entregador}) e quem autorizou`);
    ok(r2 && r2.itens.length === 1 && r2.itens[0].qtd === 5 && r2.itens[0].qtdPedida === 25 && perto(r2.itens[0].custoUnit, 4, 1e-4) && perto(r2.itens[0].custoTotal, 20), 'o item gravou entregue 5, pedido 25, custo unitário R$ 4,00 e valor R$ 20,00');
    let s1 = await est(page, 'it1');
    ok(s1.saldo === 13 && perto(s1.cm, 4), `o SALDO baixou certo: 18 − 5 = 13, e o custo médio continua R$ 4,00 (${s1.saldo} / ${s1.cm})`);
    ok(await page.evaluate(() => location.hash) === '#/almSaida/' + r2.id, 'depois de salvar abre a ficha da requisição nova');
    let t = await P.texto();
    ok(/João Souza Exemplo/.test(t) && await page.locator(`a[href="#/almFicha/fp2"]`).count() === 1 && /abre a ficha do funcionário/.test(t), 'a ficha da requisição liga ao funcionário do cadastro');
    ok(/Entregue por \(quem separou e entregou\)\s*Dono/.test(t) && /Autorizado por\s*Chefe Exemplo/.test(t) && /Lançado no sistema por/.test(t), 'a ficha mostra os responsáveis: quem entregou, quem autorizou e quem lançou');
    ok(/pediu/i.test(t) && /faltou 20/.test(t) && /entregue/i.test(t), 'a ficha mostra pedido × entregue (faltou 20)');
    ok(await page.locator('.alm04-linha li').count() >= 1 && /Lançada e estoque baixado/.test(t), 'a ficha tem o "Andamento" da requisição');
    await P.foto('02-ficha-requisicao');
    await ir('#/almFicha/fp2');
    ok(/Req\. 0002/.test(await P.texto()), 'a requisição aparece na ficha do funcionário');
    /* editar a requisição 2 sem mudar nada: o pedido (25), a pessoa e o setor voltam preenchidos e continuam gravados */
    await ir('#/almSaida/' + r2.id + '/editar', '#sOk');
    ok(await page.inputValue('[data-si="ped"]') === '25' && await page.inputValue('#sSol') === 'João Souza Exemplo' && await page.inputValue('#sSetor') === 'Produção', 'ao editar a requisição 2, o pedido (25), a pessoa e o setor voltam preenchidos');
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera((a) => DATA.almSaidas.find((s) => s.id === a.id).alteradoEm !== a.em, { id: r2.id, em: r2.alteradoEm }, 15000); await page.waitForTimeout(400);
    const r2b = await page.evaluate((id) => DATA.almSaidas.find((s) => s.id === id), r2.id);
    ok(r2b.numero === 2 && r2b.funcId === 'fp2' && r2b.itens[0].qtdPedida === 25 && r2b.itens[0].qtd === 5 && perto(r2b.itens[0].custoTotal, 20) && (await est(page, 'it1')).saldo === 13, 'salvar a edição sem mudar nada mantém número, ligação com o cadastro, pedido e custo, e o saldo continua 13');

    /* ---------- B. só setor, setor da lista e "Outro setor" ---------- */
    await ir('#/almSaida/nova', '#sOk');
    await page.selectOption('#sSetor', 'Cozinha'); await P.item(0, 'it2'); await page.fill('[data-si="qtd"]', '3'); await page.waitForTimeout(200);
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera(() => DATA.almSaidas.length === 3, null, 15000); await page.waitForTimeout(400);
    const r3 = await page.evaluate(() => DATA.almSaidas.find((s) => +s.numero === 3));
    ok(r3 && r3.setor === 'Cozinha' && r3.solicitante === '' && r3.finalidade === '' && r3.autorizado === '' && !('funcId' in r3) && !('qtdPedida' in r3.itens[0]), 'saída só para o setor (Cozinha): sem pessoa, finalidade nem autorizado, e sem campos novos que ninguém pediu (sem funcId, sem qtdPedida)');
    ok(r3 && r3.entregador === nomeApp, '"entregue por" foi gravado com quem estava logado (padrão da tela)');
    let s2 = await est(page, 'it2');
    ok(s2.saldo === 27 && perto(s2.cm, 18.8), `saldo do óleo: 30 − 3 = 27, custo médio R$ 18,80 (${s2.saldo} / ${s2.cm})`);
    await ir('#/almSaida/nova', '#sOk');
    await page.selectOption('#sSetor', '__outro'); await page.waitForSelector('#sSetorOutro', { state: 'visible' });
    await page.fill('#sSetorOutro', 'Setor novo exemplo'); await P.item(0, 'it2'); await page.fill('[data-si="qtd"]', '1');
    await page.fill('#sEnt', ''); await page.waitForTimeout(150);
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera(() => DATA.almSaidas.length === 4, null, 15000); await page.waitForTimeout(400);
    const r4 = await page.evaluate(() => DATA.almSaidas.find((s) => +s.numero === 4));
    ok(r4 && r4.setor === 'Setor novo exemplo' && r4.entregador === '', '"Outro setor" aceita um setor escrito; "entregue por" pode ser apagado e fica em branco');

    /* ---------- C. barreiras como sempre ---------- */
    await ir('#/almSaida/nova', '#sOk');
    await P.item(0, 'it2'); await page.fill('[data-si="qtd"]', '1'); await page.click('#sOk'); await page.waitForTimeout(500);
    ok(/Informe para quem foi entregue/.test(await P.toasts()) && await page.locator('.veu').count() === 0 && await page.evaluate(() => DATA.almSaidas.length) === 4, 'sem pessoa nem setor não grava e diz o que falta');
    await page.selectOption('#sSetor', 'Cozinha'); await page.fill('[data-si="qtd"]', '999'); await page.waitForTimeout(300);
    ok(/Estoque insuficiente de Óleo Exemplo/.test(await page.innerText('#sResumo')), 'pedir mais do que tem mostra "Estoque insuficiente" no resumo (o saldo negativo continua barrado só na tela, como hoje)');
    await page.click('#sOk'); await page.waitForTimeout(500);
    ok(/Estoque insuficiente/.test(await P.toasts()) && await page.locator('.veu').count() === 0 && await page.evaluate(() => DATA.almSaidas.length) === 4, 'a requisição maior que o saldo não grava');
    const neg = await page.evaluate(async () => { try { await ALMOX_V52.saidaRapida({ setor: 'Oficina', itens: [{ itemId: 'it2', qtd: 9999 }] }); return 'passou'; } catch (e) { return e.message; } });
    ok(/insuficiente/i.test(neg) && (await est(page, 'it2')).saldo === 26, 'a saída rápida maior que o saldo também é recusada (saldo do óleo continua 26)');
    const av = await page.evaluate(() => { const d = { id: null, data: hoje(), setor: 'Cozinha', maquinaId: '', finalidade: '', solicitante: '', autorizado: '', entregador: '', obs: '', itens: [{ itemId: 'it1', qtd: 1 }, { itemId: 'it1', qtd: 2 }] }; return ALMOX_V52.conferirS(d).avisos; });
    ok(av.some((x) => /está em 2 linhas/.test(x)), 'o mesmo item em duas linhas gera um aviso (as quantidades são somadas)');
    await ir('#/almSaida/nova', '#sOk');

    /* ---------- D. devolução ---------- */
    await ir('#/almSaida/' + r2.id, '#sdDev');
    await page.click('#sdDev'); await page.waitForSelector('[data-dvq]');
    ok(/pode voltar/i.test(await page.innerText('.veu .modal')) && /5 un/.test(await page.innerText('.veu .modal')), 'a janela de devolução mostra quanto saiu e quanto pode voltar (5 un)');
    await page.fill('[data-dvq]', '9'); await P.okModal();
    ok(await page.evaluate(() => DATA.almDevolucoes.length) === 0 && await page.locator('[data-dvq]').count() === 1, 'devolver mais do que saiu (9 de 5) não é aceito e a janela continua aberta');
    await page.click('[data-dvt="0"]');
    ok(await page.inputValue('[data-dvq]') === '5' && /R\$\s*20,00/.test(await page.innerText('#dvTot')), 'o botão "Tudo" põe 5 e mostra quanto volta ao estoque (R$ 20,00 pelo custo da saída)');
    await page.fill('[data-dvq]', '2'); await page.dispatchEvent('[data-dvq]', 'input');
    ok(/R\$\s*8,00/.test(await page.innerText('#dvTot')), 'com 2 a conta mostra R$ 8,00');
    await page.click('#dvMot button:has-text("Sobrou")'); await page.click('[data-dvqc]');
    ok(await page.inputValue('#dvO') === 'Sobrou' && await page.inputValue('#dvQ') === 'João Souza Exemplo', 'motivo e "quem devolveu" se preenchem por botão');
    await P.foto('03-devolucao');
    await P.okModal(); await P.espera(() => DATA.almDevolucoes.length === 1);
    const d1 = await page.evaluate(() => DATA.almDevolucoes[0]);
    ok(d1.saidaId === r2.id && d1.itens.length === 1 && d1.itens[0].itemId === 'it1' && d1.itens[0].qtd === 2 && d1.obs === 'Sobrou' && d1.devolvidoPor === 'João Souza Exemplo', 'a devolução gravou 2 parafusos, o motivo e quem devolveu');
    s1 = await est(page, 'it1');
    ok(s1.saldo === 15 && perto(s1.cm, 4), `a devolução fez o SALDO subir certo: 13 + 2 = 15, e o custo médio não mudou (${s1.saldo} / ${s1.cm})`);
    await P.espera(() => /devolução parcial/i.test(document.body.innerText)).catch(() => {}); t = await P.texto();
    ok(/devolução parcial/i.test(t) && /ficou com o setor/i.test(t) && /quem devolveu/i.test(t) && /João Souza Exemplo/.test(t), 'a ficha passa a dizer "Devolução parcial", quanto ficou com o setor e quem devolveu');
    await page.click('#sdDev'); await page.waitForSelector('[data-dvq]');
    ok(/já voltou/i.test(await page.innerText('.veu .modal')) && /3 un/.test(await page.innerText('.veu .modal')), 'ao devolver de novo, a janela mostra o que já voltou (2) e o que ainda pode voltar (3 un)');
    await page.click('#dvTudo'); ok(await page.inputValue('[data-dvq]') === '3', '"Devolver tudo o que falta" põe 3');
    await P.okModal(); await P.espera(() => DATA.almDevolucoes.length === 2);
    const dvs = await page.evaluate(() => DATA.almDevolucoes.map((d) => ({ q: d.itens[0].qtd, tem: 'devolvidoPor' in d })));
    ok(dvs.some((d) => d.q === 3 && !d.tem), 'sem preencher "quem devolveu", o campo nem é gravado (é opcional)');
    s1 = await est(page, 'it1');
    ok(s1.saldo === 18 && perto(s1.cm, 4), `tudo devolvido: saldo 15 + 3 = 18 e custo médio R$ 4,00 (${s1.saldo} / ${s1.cm})`);
    await P.espera(() => /tudo devolvido/i.test(document.body.innerText)).catch(() => {}); t = await P.texto();
    ok(/tudo devolvido/i.test(t) && await page.locator('#sdDev').count() === 0, 'a ficha diz "Tudo devolvido" e o botão de devolver some');
    ok(await page.locator('#sdExc').count() === 1, 'excluir continua na ficha (barrado enquanto houver devolução, como antes)');
    await page.click('#sdExc'); await page.waitForTimeout(500);
    ok(await page.evaluate(() => DATA.almSaidas.length) === 4 && await page.locator('.veu .btn.perigo').count() === 0, 'a requisição com devolução continua sem poder ser excluída');

    /* ---------- E. requisição ANTIGA ---------- */
    await ir('#/almSaida/sOld');
    t = await P.texto();
    ok(/Fulano Exemplo/.test(t) && /só escrito, sem ficha no cadastro/.test(t) && /Marcenaria antiga/.test(t) && /não informado/.test(t), 'a requisição antiga abre como sempre: pessoa só escrita, setor antigo e o que falta aparece como "não informado"');
    ok(await page.locator('#sdDoc').count() === 1 && await page.locator('#sdDev').count() === 1 && !/pediu/i.test(t), 'tem o documento e a devolução, e não inventa coluna de pedido');
    const antes = await page.evaluate(() => JSON.parse(JSON.stringify(DATA.almSaidas.find((s) => s.id === 'sOld'))));
    await ir('#/almSaida/sOld/editar', '#sOk');
    ok(await page.inputValue('#sSetor') === 'Marcenaria antiga' && /texto antigo/.test(await page.$eval('#sSetor option:checked', (o) => o.textContent)), 'ao editar, o setor antigo continua selecionado (marcado como "texto antigo"), sem ser apagado');
    ok(await page.inputValue('#sEnt') === '', '"entregue por" de requisição antiga não ganha o usuário logado (o padrão é só para requisição nova)');
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera((a) => { const s = DATA.almSaidas.find((x) => x.id === 'sOld'); return s && s.alteradoEm !== a; }, antes.alteradoEm, 15000);
    await page.waitForTimeout(600);
    const depois = await page.evaluate(() => JSON.parse(JSON.stringify(DATA.almSaidas.find((s) => s.id === 'sOld'))));
    const novas = Object.keys(depois).filter((k) => !(k in antes));
    ok(novas.length === 0, `salvar a requisição antiga sem mudar nada não cria campo novo nela (campos novos: ${novas.join(', ') || 'nenhum'})`);
    ok(depois.setor === 'Marcenaria antiga' && depois.solicitante === 'Fulano Exemplo' && depois.numero === 1 && JSON.stringify(depois.itens) === JSON.stringify(antes.itens) && depois.entregador === '' && depois.finalidade === '', 'o setor escrito à mão, a pessoa, os itens (custo gravado) e o que estava em branco continuam iguais');
    s1 = await est(page, 'it1');
    ok(s1.saldo === 18 && perto(s1.cm, 4), 'editar a requisição antiga não mexeu no saldo nem no custo médio (18 / R$ 4,00)');
    /* trocar a pessoa da requisição antiga por uma do cadastro liga a ficha (e só aí o nome é completado); o setor escrito à mão fica */
    await ir('#/almSaida/sOld/editar', '#sOk');
    await page.fill('#sSol', 'maria'); await page.dispatchEvent('#sSol', 'change'); await page.waitForTimeout(250);
    ok(await page.inputValue('#sSetor') === 'Marcenaria antiga', 'trocar a pessoa não troca o setor que já estava escrito na requisição');
    await page.click('#sOk'); await P.confirmarDlg();
    await P.espera(() => DATA.almSaidas.find((s) => s.id === 'sOld').funcId === 'fp1', null, 15000); await page.waitForTimeout(400);
    const o2 = await page.evaluate(() => JSON.parse(JSON.stringify(DATA.almSaidas.find((s) => s.id === 'sOld'))));
    ok(o2.solicitante === 'Maria da Silva Exemplo' && o2.setor === 'Marcenaria antiga' && JSON.stringify(o2.itens) === JSON.stringify(antes.itens) && (await est(page, 'it1')).saldo === 18, 'a requisição antiga passou a ligar à Maria do cadastro (funcId e nome completo), manteve o setor antigo e os itens, e o saldo não mudou');

    /* nada foi gravado só por abrir telas (as requisições acima já foram lançadas de propósito; só vale daqui para a frente) */
    const bd1 = await P.banco();
    for (const h of ['#/almSaidas', '#/almLancSaida', '#/almSaida/nova', '#/almSaida/' + r3.id, '#/almSaida/sOld', '#/almFicha/fp2']) { await ir(h); await page.waitForTimeout(250); }
    await P.espera(() => true); await page.waitForTimeout(500);
    ok(bd1 === await P.banco() && bd0 !== bd1, 'nada foi gravado no banco só por abrir a lista, a tela Lançar saída, a Nova requisição e as fichas');
  } catch (e) { ok(false, 'erro no roteiro (A a E): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('F, G, H, I e J. Lista, documento, repetir, número repetido, janela rápida, PENDÊNCIAS e celular');
{
  const P = await abrir(); const { page, ir } = P;
  try {
    await semear(page); let t;
    const nomeApp = await page.evaluate(() => APP.nome);
    /* três requisições de exemplo feitas pela própria tela (para valer o que a tela grava), mais a antiga */
    const lanca = async (estado, n) => {
      await page.evaluate((e) => { ALMOX_V52.setRS(e); }, estado);
      await ir('#/almSaida/nova', '#sOk'); await page.click('#sOk'); await P.confirmarDlg();
      await P.espera((n) => DATA.almSaidas.length === n, n, 15000); await page.waitForTimeout(500);
    };
    const mod = (o) => ({ id: null, numero: null, data: null, setor: '', maquinaId: '', finalidade: '', solicitante: '', autorizado: '', entregador: '', obs: '', itens: [], ...o });
    const hojeIso = await page.evaluate(() => hoje());
    await lanca(mod({ data: hojeIso, setor: 'Produção', solicitante: 'João Souza Exemplo', finalidade: 'Troca de peça', autorizado: 'Chefe Exemplo', entregador: 'Paulo Exemplo', itens: [{ itemId: 'it1', qtd: 4 }, { itemId: 'it2', qtd: 2 }] }), 2);
    await lanca(mod({ data: hojeIso, setor: 'Cozinha', entregador: nomeApp, itens: [{ itemId: 'it2', qtd: 3 }] }), 3);
    await lanca(mod({ data: hojeIso, setor: 'Manutenção', solicitante: 'Maria da Silva Exemplo', finalidade: 'Manutenção', entregador: nomeApp, itens: [{ itemId: 'it1', qtd: 1 }] }), 4);
    const rs = await page.evaluate(() => DATA.almSaidas.map((s) => ({ n: s.numero, id: s.id, funcId: s.funcId || '' })).sort((a, b) => a.n - b.n));
    ok(rs.length === 4 && rs[1].funcId === 'fp2' && rs[3].funcId === 'fp1' && rs[2].funcId === '', 'a tela ligou o João (fp2) e a Maria (fp1) ao cadastro pelo nome completo; a da Cozinha ficou sem pessoa');
    const bd0 = await P.banco();

    /* ---------- F. lista ---------- */
    await ir('#/almSaidas', '#corpoLista tbody tr');
    const nLin = () => page.locator('#corpoLista tbody tr').count();
    ok(await nLin() === 4 && /Situação/.test(await page.innerText('#corpoLista thead')), 'a lista mostra as 4 requisições, com a coluna "Situação"');
    const cont = () => page.evaluate(() => [...document.querySelectorAll('.alm04-ind .alm04-clic')].map((e) => e.querySelector('b').textContent.trim() + ' ' + e.querySelector('span').textContent.trim()));
    const c0 = await cont();
    ok(c0.join('|') === '2 Sem funcionário do cadastro|0 Sem setor|2 Sem finalidade|1 Sem quem entregou|0 Com devolução', `contadores clicáveis do que falta preencher: ${c0.join(' | ')}`);
    await P.foto('04-lista');
    await page.locator('.alm04-clic', { hasText: 'Sem funcionário do cadastro' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 2 && await page.locator('.alm04-clic.on').count() === 1 && /Falta informar/.test(await page.innerText('#chipsLista')), 'tocar em "Sem funcionário do cadastro" filtra (2 requisições: a antiga e a da Cozinha) e mostra o filtro em cima');
    await page.locator('.alm04-clic', { hasText: 'Sem funcionário do cadastro' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 4, 'tocar de novo tira o filtro (voltam as 4)');
    const filtra = async (k, v) => { await page.evaluate(([k, v]) => { const s = document.querySelector(`select[data-f="${k}"]`); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); await page.waitForTimeout(400); return nLin(); };
    ok(await filtra('_falta', 'Quem entregou') === 1, 'filtro Falta informar › Quem entregou: 1 (a antiga)');
    ok(await filtra('_falta', 'Nada falta') === 1, 'filtro Falta informar › Nada falta: 1 (a do João, com tudo preenchido)');
    await filtra('_falta', '');
    ok(await filtra('entregador', 'Paulo Exemplo') === 1, 'filtro "Entregue por": Paulo Exemplo = 1');
    await filtra('entregador', '');
    await page.fill('#fq', 'óleo'); await page.waitForTimeout(500);
    ok(await nLin() === 2, 'a busca por "óleo" acha as requisições pelo nome do item (2)');
    await page.fill('#fq', '0003'); await page.waitForTimeout(500);
    ok(await nLin() === 1, 'a busca pelo número "0003" acha a requisição');
    await page.fill('#fq', 'paulo exemplo'); await page.waitForTimeout(500);
    ok(await nLin() === 1, 'a busca acha por quem entregou');
    await page.fill('#fq', ''); await page.waitForTimeout(400);
    ok(await nLin() === 4, 'busca limpa: voltam as 4');

    /* ---------- G. documento para assinar ---------- */
    const idDoc = rs[1].id;
    await page.evaluate(async (id) => { const s = DATA.almSaidas.find((x) => x.id === id); const n = JSON.parse(JSON.stringify(s)); n.itens[0].qtdPedida = 9; await gravar('almSaidas', n, s); }, idDoc);
    await page.waitForTimeout(500);
    const docN = await page.evaluate((id) => ALMOX_V52.docSaida(DATA.almSaidas.find((x) => x.id === id)), idDoc);
    const campos = Object.fromEntries(docN.quadros[0].campos.map((c) => [c[0], c[1]]));
    ok(docN.quadros[0].rot === 'DESTINO E RESPONSÁVEIS' && campos['Entregue por'] === 'Paulo Exemplo' && campos['Autorizado por'] === 'Chefe Exemplo' && campos['Entregue para'] === 'João Souza Exemplo', 'no documento, quem entregou e quem autorizou saem no quadro do destino');
    ok(docN.blocos[0].head.join('|') === 'Item|Pedido|Entregue|Unidade|Custo unitário|Valor' && docN.blocos[0].body[0][1] === 'pediu 9' && docN.blocos[0].body[1][1] === '' && docN.blocos[0].foot.length === docN.blocos[0].head.length, 'com pedido anotado, a tabela do documento ganha a coluna "Pedido" ("pediu 9" onde o pedido foi maior; em branco onde não mudou)');
    ok(docN.assinaturas.map((a) => a.sub).join('|') === 'Quem recebeu · recebi o material acima|Quem entregou (almoxarifado)|Quem autorizou (se houver)' && docN.assinaturas[1].nome === 'Paulo Exemplo', 'as três assinaturas saem na ordem: quem recebeu, quem entregou, quem autorizou');
    const docCoz = await page.evaluate((id) => ALMOX_V52.docSaida(DATA.almSaidas.find((x) => x.id === id)), rs[2].id);
    const cCoz = Object.fromEntries(docCoz.quadros[0].campos.map((c) => [c[0], c[1]]));
    ok(cCoz['Autorizado por'] === 'não informado' && docCoz.blocos[0].head.join('|') === 'Item|Quantidade|Unidade|Custo unitário|Valor', 'sem autorizado o documento diz "não informado"; sem pedido nem devolução a tabela é a de sempre');
    await ir('#/almSaida/' + idDoc, '#sdDoc'); await page.click('#sdDoc'); await page.waitForTimeout(700);
    ok(/REQUISIÇÃO DE MATERIAIS/i.test(await P.texto()) && /DESTINO E RESPONSÁVEIS/.test(await P.texto()), 'o documento para assinar abre na tela');
    await P.foto('05-documento'); await ir('#/almSaida/' + idDoc, '#sdDoc');
    /* devolução parcial entra no documento */
    await page.evaluate(async (id) => { await gravar('almDevolucoes', { id: 'dvx', saidaId: id, data: hoje(), itens: [{ itemId: 'it1', qtd: 1 }], obs: '', devolvidoPor: 'João Souza Exemplo', criadoEm: new Date().toISOString(), criadoPor: 'u_DONO' }, null); }, idDoc);
    await P.espera(() => DATA.almDevolucoes.length === 1);
    const docDv = await page.evaluate((id) => ALMOX_V52.docSaida(DATA.almSaidas.find((x) => x.id === id)), idDoc);
    ok(docDv.blocos[0].head.includes('Devolvido') && docDv.blocos[0].body[0][3] === '1' && docDv.blocos.some((b) => b.tipo === 'p' && /Devoluções registradas/.test(b.texto) && /devolvido por João Souza Exemplo/.test(b.texto)), 'com devolução, o documento mostra a coluna "Devolvido" e quem devolveu');
    await page.waitForTimeout(300);

    /* ---------- H. repetir, parece repetida, número repetido ---------- */
    await ir('#/almSaida/' + rs[1].id, '#sdRep');
    const sOld0 = await page.evaluate(() => DATA.almSaidas.length);
    await page.click('#sdRep'); await page.waitForSelector('#sOk'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => location.hash) === '#/almSaida/nova' && await page.inputValue('#sSol') === 'João Souza Exemplo' && await page.inputValue('#sSetor') === 'Produção' && await page.inputValue('#sFin') === 'Troca de peça', '"Repetir esta requisição" abre a nova já com a pessoa, o setor e a finalidade');
    ok(await page.locator('#sItens tr').count() === 2 && await page.inputValue('#sEnt') === nomeApp && await page.evaluate(() => DATA.almSaidas.length) === sOld0, 'os itens vêm copiados, "entregue por" é de quem está logado e nada foi gravado ainda');
    ok(/Parece repetida: a Req\. 0002/.test(await page.innerText('#sResumo')), 'o resumo avisa "Parece repetida: a Req. 0002" (mesmo destino, itens e data)');
    await page.click('#sOk'); await page.waitForSelector('.veu .modal p');
    ok(/parece repetir a Req\. 0002/.test(await page.innerText('.veu .modal p')), 'na confirmação também aparece o aviso de repetição');
    await P.cancelarDlg();
    ok(await page.evaluate(() => DATA.almSaidas.length) === sOld0, 'cancelar não grava nada');
    await ir('#/almLancSaida', '[data-a04rep]');
    ok(await page.locator('[data-a04rep]').count() === 4 && /Repetir uma requisição anterior/.test(await P.texto()), 'a tela Lançar saída oferece as últimas requisições para repetir (4)');
    await page.locator('[data-a04rep]').first().click(); await page.waitForSelector('#sOk');
    ok(await page.locator('#sItens tr').count() >= 1 && await page.evaluate(() => location.hash) === '#/almSaida/nova', 'tocar numa delas abre a Nova requisição já preenchida');
    /* número repetido: duas requisições com o mesmo número (como acontece se duas pessoas lançam ao mesmo tempo) */
    await page.evaluate(async () => {
      const mk = (id, data, setor) => ({ id, numero: 9, data, setor, maquinaId: '', finalidade: 'teste', solicitante: '', autorizado: '', entregador: 'X', obs: '', itens: [{ itemId: 'it1', qtd: 1, custoUnit: 4, custoTotal: 4 }], criadoEm: data + 'T12:00:00.000Z', criadoPor: 'u_DONO', alteradoEm: data + 'T12:00:00.000Z', alteradoPor: 'u_DONO' });
      await gravar('almSaidas', mk('dupA', addDias(hoje(), -3), 'Produção'), null); await gravar('almSaidas', mk('dupB', addDias(hoje(), -3), 'Cozinha'), null);
    });
    await P.espera(() => DATA.almSaidas.length === 6);
    const rep = await page.evaluate(() => ALM04_V263.repetidos().map(([n, l]) => [n, l.length]));
    ok(rep.length === 1 && rep[0][0] === 9 && rep[0][1] === 2, 'o programa acha o número repetido (Req. 0009 em 2 requisições)');
    await ir('#/almSaida/dupA'); await page.waitForTimeout(300); t = await P.texto();
    ok(/número repetido/i.test(t) && /aparece em mais de uma requisição/.test(t) && await page.locator('.alm04-aviso a').count() === 2, 'a ficha avisa que o número está repetido e leva às duas requisições');
    const msgNum = await page.evaluate(() => ALM04_V263.avisoNumero(DATA.almSaidas.find((s) => s.id === 'dupB')));
    ok(/Req\. 0009/.test(msgNum) && /duas pessoas lançaram ao mesmo tempo/.test(msgNum) && /estoque está certo/.test(msgNum), 'o aviso que aparece depois de lançar diz o que houve, que as duas valem e que o estoque está certo');
    ok(await page.evaluate(() => ALM04_V263.avisoNumero(DATA.almSaidas.find((s) => s.id === 'sOld'))) === '', 'requisição com número só dela não gera aviso');
    await ir('#/almSaidas', '#corpoLista tbody tr');
    await page.locator('.alm04-clic', { hasText: 'Números repetidos' }).click(); await page.waitForTimeout(400);
    ok(await nLin() === 2 && await page.locator('#corpoLista td .tag.pe', { hasText: 'número repetido' }).count() === 2 /* alm11: conta as linhas pela coluna "Situação" (o cartão novo repete a etiqueta à vista) */, 'na lista, "Números repetidos" mostra as duas com a marca "número repetido"');
    await page.locator('.alm04-clic', { hasText: 'Números repetidos' }).click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => { const n = DATA.almSaidas.map((s) => +s.numero); return Math.max(...n) === 9; }), 'a regra de numeração não foi mudada: só avisa (a próxima requisição seria a de maior número + 1)');

    /* ---------- J. PENDÊNCIAS ---------- */
    const pend = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-req-(falta|rep)-/.test(a.key)).map((a) => ({ k: a.key.split('-')[2], prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota, setor: a.setor })));
    const pk = Object.fromEntries(pend.map((x) => [x.k, x]));
    ok(pend.length === 2 && !!pk.falta && !!pk.rep && pend.every((x) => x.prio === 'baixa' && x.rota === '#/almSaidas' && x.setor === 'Almoxarifado'), 'PENDÊNCIAS ganha 2 lembretes de baixa prioridade das requisições (dados para completar e número repetido), que levam à lista');
    ok(pk.falta && /requisições do almoxarifado com dados para completar/.test(pk.falta.titulo) && /sem funcionário do cadastro/.test(pk.falta.det) && /Tudo isso é opcional/.test(pk.falta.det) && /o estoque não muda/.test(pk.falta.det), 'o lembrete diz que tudo é opcional e que completar não muda o estoque');
    ok(pk.rep && /1 número de requisição repetido/.test(pk.rep.titulo) && /As duas valem e o estoque está certo/.test(pk.rep.det), 'o lembrete de número repetido explica o que fazer');
    await page.evaluate(async () => { for (const id of ['dupA', 'dupB']) { const s = DATA.almSaidas.find((x) => x.id === id); await gravar('almSaidas', { ...JSON.parse(JSON.stringify(s)), numero: id === 'dupA' ? 10 : 11 }, s); } });
    await page.waitForTimeout(500);
    ok(await page.evaluate(() => ALM04_V263.repetidos().length) === 0, 'trocando o número de uma das duas, o aviso some');

    /* ---------- I. janela rápida "Lançar saída" ---------- */
    await ir('#/almProdutos', '#prSai'); await page.click('#prSai'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(300);
    ok(await page.inputValue('#lpEnt') === nomeApp, 'na janela rápida, "Entregue por" (opcional) já vem com quem está logado');
    const chipsSet = await page.$$eval('[data-chip="lpSet"]', (bs) => bs.map((b) => b.dataset.v));
    const dlSet = await page.$$eval('#lpSetL option', (os) => os.map((o) => o.value));
    ok(!chipsSet.includes('Marcenaria antiga') && !dlSet.includes('Marcenaria antiga') && dlSet.includes('Cozinha') && dlSet.includes('Manutenção'), 'os setores oferecidos na janela rápida são os da lista padrão (sem o texto antigo da requisição antiga)');
    await page.fill('#lpQ', 'parafuso'); await page.waitForTimeout(200);
    const cb = page.locator('#lpL [data-pk]:not(:checked)').first(); const idp = await cb.getAttribute('data-pk'); await cb.click();
    await page.waitForSelector(`[data-pq="${idp}"]`); await page.fill(`[data-pq="${idp}"]`, '1');
    await page.fill('#lpSet', 'Oficina'); await page.fill('#lpQuem', '');
    await P.okModal(); await P.espera(() => DATA.almSaidas.length === 7, null, 15000); await P.fecharVeus();
    const rq = await page.evaluate(() => DATA.almSaidas.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0)).find((s) => s.setor === 'Oficina'));
    ok(rq && rq.entregador === nomeApp && rq.setor === 'Oficina' && !rq.funcId, 'a saída rápida gravou "entregue por" com quem estava logado e aceitou o setor escrito livremente (Oficina)');
    await ir('#/almProdutos', '#prSai'); await page.click('#prSai'); await page.waitForSelector('#lpQ'); await page.waitForTimeout(250);
    await page.fill('#lpQ', 'parafuso'); await page.waitForTimeout(200);
    const cb2 = page.locator('#lpL [data-pk]:not(:checked)').first(); const idp2 = await cb2.getAttribute('data-pk'); await cb2.click();
    await page.waitForSelector(`[data-pq="${idp2}"]`); await page.fill(`[data-pq="${idp2}"]`, '1');
    await page.fill('#lpSet', 'Cozinha'); await page.fill('#lpEnt', ''); await P.okModal(); await P.espera(() => DATA.almSaidas.length === 8, null, 15000); await P.fecharVeus();
    const rq2 = await page.evaluate(() => DATA.almSaidas.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0]);
    ok(rq2 && rq2.entregador === '' && rq2.setor === 'Cozinha', 'apagando "Entregue por" na janela rápida, a requisição sai sem esse nome (é opcional)');
    const cmFim = await est(page, 'it1');
    ok(perto(cmFim.cm, 4), `depois de tudo isso o custo médio do parafuso continua R$ 4,00 (${cmFim.cm})`);

    /* ---------- nada gravado só por olhar ---------- */
    const bd1 = await P.banco();
    for (const h of ['#/almSaidas', '#/almLancSaida', '#/almSaida/nova', '#/almSaida/' + rs[1].id, '#/almSaida/sOld', '#/almFicha/fp2', '#/almSaida/' + rs[1].id + '/editar']) { await ir(h); await page.waitForTimeout(250); }
    await page.waitForTimeout(500);
    ok(bd1 === await P.banco(), 'nada foi gravado só por abrir a lista, as fichas, a edição e a Nova requisição');
    ok(bd0 !== bd1, 'a fotografia do banco muda quando se lança de verdade (o teste de olhar não é vazio)');
  } catch (e) { ok(false, 'erro no roteiro (F a J): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
titulo('Celular: Nova requisição e ficha sem rolagem para o lado');
{
  const P = await abrir(420); const { page, ir } = P;
  try {
    await semear(page);
    await ir('#/almSaida/nova', '#sOk'); await page.waitForTimeout(300);
    await P.foto('06-celular-nova');
    ok(await P.larg() <= 421, `a Nova requisição cabe na tela do celular (largura ${await P.larg()})`);
    await ir('#/almSaida/sOld'); await page.waitForTimeout(300);
    ok(await P.larg() <= 421, `a ficha da requisição cabe na tela do celular (largura ${await P.larg()})`);
    await page.click('#sdDev'); await page.waitForSelector('[data-dvq]'); await page.waitForTimeout(250); await P.foto('07-celular-devolucao');
    ok(await P.larg() <= 421, 'a janela de devolução cabe na tela do celular');
    await P.fecharVeus();
    await ir('#/almSaidas', '#corpoLista tbody tr'); ok(await P.larg() <= 421, 'a lista de requisições cabe na tela do celular');
  } catch (e) { ok(false, 'erro no roteiro (celular): ' + (e && e.stack || e.message)); }
  await P.ctx.close();
}

const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(`\n${total - falhas}/${total} conferências certas.`);
console.log(falhas ? `${falhas} falha(s).` : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
