#!/usr/bin/env node
// Teste de ponta a ponta da V229 (09/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   1. cadastro próprio de Funcionários do almoxarifado (nada vem do Setor Pessoal; nome repetido não passa)
//   2. Saída de EPI: digita o nome completo, ou o nome, ou o sobrenome, e a entrega vai direto para a ficha da pessoa
//      (nome completo novo vira cadastro na hora; sobrenome que serve a mais de uma pessoa pede que se escolha; EPI sem pessoa não passa)
//   3. saída de material comum: a pessoa é opcional (liga ao cadastro quando acha; senão só escreve o nome)
//   4. a ficha mostra o que cada um recebeu (EPI, ferramenta, requisição) e o "lançado por" fica separado de quem recebeu
//   5. entrega antiga feita com funcionário do Pessoal continua mostrando o nome; a Ficha de EPI para assinar abre também para o cadastro novo
//   6. quem tem lançamento não se exclui (fica Inativo e sai da lista de entrega)
// Uso: node scripts/construir.mjs && node scripts/testar-almox-funcionarios-v229.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docs = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Antigo do Pessoal', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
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
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await ctx.newPage();
const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
await page.addInitScript(({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.__pedidos = [];
  const leitor = { ler: async (o) => { window.__pedidos.push(o); await new Promise((r) => setTimeout(r, 120)); return { texto: JSON.stringify(window.__resposta || {}) }; } };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'leitor' ? leitor : null) };
}, { codigo: servidorFalso, docs });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(400); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
const foto = (n) => page.screenshot({ path: join(OUT, 'func-v229-' + n + '.png'), fullPage: false });
const textoTela = () => page.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText);
let ultOk = 0;
const okModal = async () => { const f = 800 - (Date.now() - ultOk); if (f > 0) await page.waitForTimeout(f); await page.locator('.veu [data-ok]').last().click(); ultOk = Date.now(); };
const fecharComprovante = async () => { await page.waitForSelector('.veu [data-fmt="c80"]', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); const b = page.locator('.veu [data-r]'); while (await b.count()) { await b.last().click(); await page.waitForTimeout(250); } };
const marcar = async (busca, qtd) => { await page.fill('#lpQ', busca); await page.waitForTimeout(150);
  const cb = page.locator('#lpL [data-pk]:not(:checked)').first(); const id = await cb.getAttribute('data-pk'); await cb.click();
  await page.waitForSelector(`[data-pq="${id}"]`); await page.fill(`[data-pq="${id}"]`, String(qtd)); return id; };
const abrirSaida = async () => { await page.evaluate(() => ALMOX_V52.lancar('saida')); await page.waitForSelector('#lpQ', { timeout: 8000 }); await page.waitForTimeout(250); };
const esperaSaldo = (nome, q) => page.waitForFunction(([n, q]) => { const i = DATA.almItens.find((x) => x.nome === n); return !!i && ALMOX_V52.estI(i.id).saldo === q; }, [nome, q], { timeout: 10000 }).catch(() => {});
const saldo = (nome) => page.evaluate((n) => { const i = DATA.almItens.find((x) => x.nome === n); return i ? ALMOX_V52.estI(i.id).saldo : null; }, nome);
const pessoa = (nome) => page.evaluate((n) => (DATA.almFuncionarios || []).find((x) => x.nome === n) || null, nome);
const nPessoas = () => page.evaluate(() => DATA.almFuncionarios.length);
const dica = () => page.evaluate(() => (document.querySelector('#lpQuemH') || {}).innerText || '');
try {
  // 0. dados de exemplo: três EPIs/produtos com foto e saldo
  await page.evaluate(async () => {
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), foto: { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, ...o }, null, true);
    const luva = await mk({ nome: 'Luva de raspa cano longo', categoria: 'EPI', unidade: 'par', ca: '12345' });
    const bota = await mk({ nome: 'Bota de segurança', categoria: 'EPI', unidade: 'par', ca: '67890' });
    const cola = await mk({ nome: 'Cola instantânea 20 g', categoria: 'Produtos em geral', unidade: 'unidade' });
    const fer = await mk({ nome: 'Furadeira de impacto', categoria: 'Ferramentas', unidade: 'unidade' });
    for (const [i, q] of [[luva, 20], [bota, 10], [cola, 10], [fer, 2]]) await gravarRegistro('almAjustes', { ...MODS.almAjustes.padrao(), id: novoId(), data: hoje(), itemId: i.id, tipo: 'entrada', qtd: q, motivo: 'Saldo inicial' }, null, true);
  });
  await page.waitForFunction(() => DATA.almItens.length === 4 && DATA.almAjustes.length === 4, null, { timeout: 10000 });
  await esperaSaldo('Luva de raspa cano longo', 20);

  // 1. cadastro de Funcionários do almoxarifado (não vem do Setor Pessoal)
  ok(await nPessoas() === 0, 'o cadastro do almoxarifado começa vazio: nada é puxado do Setor Pessoal (que tem 1 funcionário)');
  await ir('#/almFuncionarios');
  ok(/Funcionários/.test(await page.innerText('.sv-abas')), 'o menu do Almoxarifado tem a aba Funcionários');
  ok(!/Funcionário Antigo do Pessoal/.test(await textoTela()), 'a lista do almoxarifado não mostra os funcionários do Setor Pessoal');
  await foto('01-lista-vazia');
  await page.evaluate(() => ALMOX_V52.novoFuncAlm());
  await page.waitForSelector('#nfpN', { timeout: 5000 });
  await page.fill('#nfpN', 'paulo henrique da silva'); await page.fill('#nfpF', 'Forneiro'); await page.fill('#nfpS', 'Queima');
  await okModal();
  await page.waitForFunction(() => DATA.almFuncionarios.length === 1, null, { timeout: 10000 });
  const ph = await pessoa('Paulo Henrique da Silva');
  ok(!!ph && ph.funcao === 'Forneiro' && ph.setor === 'Queima' && ph.ativo === true, 'cadastro rápido: o nome vem arrumado (Paulo Henrique da Silva), com função e setor');
  await page.evaluate(() => ALMOX_V52.novoFuncAlm());
  await page.waitForSelector('#nfpN'); await page.fill('#nfpN', 'PAULO HENRIQUE DA SILVA'); await okModal(); await page.waitForTimeout(600);
  ok(await nPessoas() === 1, 'o mesmo nome não cadastra duas vezes');
  await page.evaluate(() => { const b = document.querySelector('.veu [data-r]'); if (b) b.click(); });
  await page.waitForTimeout(300);

  // 2. Saída de EPI: o sobrenome acha a pessoa e a entrega vai direto para a ficha
  await abrirSaida();
  await marcar('luva', 2);
  ok(await page.locator('#lpEpi:not([hidden])').count() === 1 && await page.locator('#lpMotEW:not([hidden])').count() === 1, 'marcar um EPI mostra o aviso da ficha e o motivo da entrega');
  await page.fill('#lpQuem', ''); await page.fill('#lpSet', '');
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almEpis.length) === 0, 'EPI sem pessoa não é lançado');
  await page.fill('#lpQuem', 'henrique'); await page.dispatchEvent('#lpQuem', 'input'); await page.waitForTimeout(150);
  ok(/Paulo Henrique da Silva/.test(await dica()) && /ficha/.test(await dica()), 'digitar só o sobrenome “henrique” mostra quem é e que vai para a ficha dele');
  await foto('02-saida-epi-sobrenome');
  await okModal();
  await page.waitForFunction(() => DATA.almEpis.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  ok(await page.evaluate(() => { const e = DATA.almEpis[0]; const p = DATA.almFuncionarios[0]; return e.funcId === p.id && e.qtd === 2 && e.ca === '12345' && e.motivo === 'Entrega inicial'; }), 'a entrega foi para o cadastro do Paulo Henrique (com o CA e o motivo)');
  ok(await page.evaluate(() => DATA.almSaidas.length) === 0, 'EPI não gera requisição à parte: vai só para a ficha');
  await esperaSaldo('Luva de raspa cano longo', 18);
  ok(await saldo('Luva de raspa cano longo') === 18, 'o estoque da luva baixou na hora: 20 − 2 = 18');

  // 3. nome completo novo vira cadastro na hora
  await abrirSaida();
  await marcar('bota', 1);
  await page.fill('#lpQuem', 'Maria das Dores Souza'); await page.dispatchEvent('#lpQuem', 'input'); await page.waitForTimeout(150);
  ok(/Funcionário novo/.test(await dica()) && /Maria das Dores Souza/.test(await dica()), 'nome completo que não existe avisa que será cadastrado');
  await page.selectOption('#lpMotE', 'Troca por desgaste');
  await okModal();
  await page.waitForFunction(() => DATA.almEpis.length === 2 && DATA.almFuncionarios.length === 2, null, { timeout: 10000 }); await fecharComprovante();
  const md = await pessoa('Maria das Dores Souza');
  ok(!!md && await page.evaluate((id) => DATA.almEpis.some((e) => e.funcId === id && e.motivo === 'Troca por desgaste'), md && md.id), 'a pessoa nova foi cadastrada e a entrega já está na ficha dela (com o motivo escolhido)');
  await esperaSaldo('Bota de segurança', 9);

  // 4. só uma palavra que ninguém tem: EPI não passa; sobrenome que serve a duas pessoas pede escolha
  await page.evaluate(async () => { await gravarRegistro('almFuncionarios', { ...MODS.almFuncionarios.padrao(), id: 'pa3', nome: 'Carlos Henrique Lima', setor: 'Secagem' }, null, true); });
  await page.waitForFunction(() => DATA.almFuncionarios.length === 3, null, { timeout: 10000 });
  await abrirSaida();
  await marcar('luva', 1);
  await page.fill('#lpQuem', 'zezinho'); await page.dispatchEvent('#lpQuem', 'input'); await page.waitForTimeout(150);
  ok(/nome completo/.test(await dica()), 'uma palavra que ninguém tem avisa que, para pessoa nova, é preciso o nome completo');
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almEpis.length) === 2 && await nPessoas() === 3, 'EPI com uma palavra solta não é lançado e não cria cadastro');
  await page.fill('#lpQuem', 'henrique'); await page.dispatchEvent('#lpQuem', 'input'); await page.waitForTimeout(150);
  ok(await page.locator('#lpQuemH [data-pessoa]').count() === 2, '“henrique” serve ao Paulo e ao Carlos: aparecem os dois para escolher');
  await foto('03-duas-pessoas');
  await okModal(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => DATA.almEpis.length) === 2, 'sem escolher qual dos dois, a entrega não é lançada');
  await page.locator('#lpQuemH [data-pessoa]', { hasText: 'Carlos Henrique Lima' }).click(); await page.waitForTimeout(200);
  ok(await page.inputValue('#lpQuem') === 'Carlos Henrique Lima' && /ficha/.test(await dica()), 'tocar no nome certo preenche o campo e mostra que vai para a ficha dele');
  await okModal();
  await page.waitForFunction(() => DATA.almEpis.length === 3, null, { timeout: 10000 }); await fecharComprovante();
  ok(await page.evaluate(() => DATA.almEpis.some((e) => e.funcId === 'pa3')), 'a luva foi para a ficha do Carlos Henrique Lima');

  // 5. material comum: a pessoa é opcional
  await abrirSaida();
  await marcar('cola', 2); await page.fill('#lpSet', 'Manutenção'); await page.fill('#lpQuem', '');
  await okModal(); await page.waitForFunction(() => DATA.almSaidas.length === 1, null, { timeout: 10000 }); await fecharComprovante();
  ok(await page.evaluate(() => !DATA.almSaidas[0].funcId && DATA.almSaidas[0].setor === 'Manutenção'), 'saída de material só com o setor continua valendo (a pessoa é opcional)');
  await abrirSaida();
  await marcar('cola', 1); await page.fill('#lpQuem', 'Carlos Henrique Lima'); await page.dispatchEvent('#lpQuem', 'change');
  ok(await page.inputValue('#lpSet') === 'Secagem', 'pessoa achada traz o setor do cadastro dela');
  await okModal(); await page.waitForFunction(() => DATA.almSaidas.length === 2, null, { timeout: 10000 }); await fecharComprovante();
  ok(await page.evaluate(() => DATA.almSaidas.some((s) => s.funcId === 'pa3' && s.solicitante === 'Carlos Henrique Lima')), 'a requisição de material guarda quem retirou e liga ao cadastro');
  await abrirSaida();
  await marcar('cola', 1); await page.fill('#lpSet', 'Oficina'); await page.fill('#lpQuem', 'Zé Pequeno');
  await okModal(); await page.waitForFunction(() => DATA.almSaidas.length === 3, null, { timeout: 10000 }); await fecharComprovante();
  ok(await nPessoas() === 3 && await page.evaluate(() => DATA.almSaidas.some((s) => !s.funcId && s.solicitante === 'Zé Pequeno')), 'nome solto num material comum fica só escrito: não cria cadastro sem pedir');

  // 6. a ficha: o que ele recebeu, com “lançado por” separado
  await page.evaluate(async () => { await gravarRegistro('almEmprestimos', { ...MODS.almEmprestimos.padrao(), id: 'emp1', itemId: DATA.almItens.find((i) => i.nome === 'Furadeira de impacto').id, qtd: 1, funcId: 'pa3', setor: 'Secagem' }, null, true); });
  await page.waitForFunction(() => DATA.almEmprestimos.length === 1, null, { timeout: 10000 });
  await ir('#/almFuncionarios');
  const linhaC = page.locator('#svCorpo tr', { hasText: 'Carlos Henrique Lima' }).first();
  await linhaC.click(); await page.waitForTimeout(500);
  ok(/almFicha\/pa3/.test(await page.evaluate(() => location.hash)), 'tocar na pessoa abre a ficha dela');
  const ft = await textoTela();
  ok(/Carlos Henrique Lima/.test(ft) && /Luva de raspa/.test(ft) && /Furadeira/.test(ft) && /Cola instantânea/.test(ft), 'a ficha mostra o EPI, a ferramenta e o material que ele recebeu');
  ok(/Lançado por/.test(ft) && /quem fez o lançamento/.test(ft), 'a ficha deixa claro que “lançado por” é quem digitou, não quem recebeu');
  await foto('04-ficha');
  ok(!/Maria das Dores/.test(ft) && !/Paulo Henrique/.test(ft), 'a ficha do Carlos não mistura o que os outros receberam');
  await ir('#/almFicha/' + (await pessoa('Paulo Henrique da Silva')).id, '#fcEpi');
  ok(/Luva de raspa/.test(await textoTela()) && !/Bota/.test(await textoTela()), 'a ficha do Paulo mostra só a luva dele');
  await page.click('#fcEpi'); await page.waitForSelector('#lpQuem', { timeout: 5000 });
  ok(await page.inputValue('#lpQuem') === 'Paulo Henrique da Silva' && await page.locator('#lpL [data-pk]').count() === 2, 'Entregar EPI na ficha abre a saída já com o nome dele e só com os EPIs');
  await page.evaluate(() => { const b = document.querySelector('.veu [data-r]'); if (b) b.click(); }); await page.waitForTimeout(300);

  // 7. entrega antiga com funcionário do Pessoal continua aparecendo; Ficha de EPI abre para o cadastro novo
  await page.evaluate(async () => { await gravarRegistro('almEpis', { ...MODS.almEpis.padrao(), id: 'epiAntigo', data: hoje(), funcId: 'f1', itemId: DATA.almItens.find((i) => i.nome === 'Bota de segurança').id, qtd: 1, ca: '67890', motivo: 'Entrega inicial' }, null, true); });
  await page.waitForFunction(() => DATA.almEpis.length === 4, null, { timeout: 10000 });
  ok(await page.evaluate(() => nomeF('f1') === 'Funcionário Antigo do Pessoal' && nomeF('pa3') === 'Carlos Henrique Lima'), 'o nome de quem recebeu aparece tanto para o cadastro antigo do Pessoal quanto para o novo');
  await ir('#/almEpis', '#svCorpo');
  ok(/Funcionário Antigo do Pessoal/.test(await textoTela()) && /Carlos Henrique Lima/.test(await textoTela()), 'a lista de EPIs mostra a entrega antiga e as novas');
  const opcs = await page.evaluate(() => ALMOX_V52.pessoasAlm().map((p) => p.nome));
  ok(!opcs.includes('Funcionário Antigo do Pessoal') && opcs.length === 3, 'a lista para entregar só tem o cadastro do almoxarifado (3 pessoas), sem puxar do Pessoal');
  await page.evaluate(() => ALM_FICHA_EPI.abrir(DATA.almFuncionarios.find((p) => p.nome === 'Carlos Henrique Lima').id));
  await page.waitForFunction(() => location.hash === '#/documento' && /Ficha de EPI|EPI/i.test(document.body.innerText) && /Carlos Henrique Lima/.test(document.body.innerText), null, { timeout: 8000 });
  ok(/Luva de raspa/.test(await page.evaluate(() => document.body.innerText)), 'a Ficha de EPI para assinar abre com o nome da pessoa do cadastro do almoxarifado e a luva que ela recebeu');
  await foto('05-ficha-epi-doc');

  // 8. quem tem lançamento não se exclui; vira Inativo e sai da lista de entrega
  const conf = await page.evaluate(() => { const p = DATA.almFuncionarios.find((x) => x.nome === 'Maria das Dores Souza'); return window.preExcluirV51('almFuncionarios', p); });
  ok(!!conf && !!conf.bloq && /Inativo/.test(conf.bloq), 'o funcionário que já recebeu EPI não pode ser excluído (a regra manda deixar Inativo)');
  await page.evaluate(async () => { const p = DATA.almFuncionarios.find((x) => x.nome === 'Maria das Dores Souza'); await gravarRegistro('almFuncionarios', { ...p, ativo: false }, p, false); });
  await page.waitForFunction(() => ALMOX_V52.pessoasAlm().length === 2, null, { timeout: 10000 });
  ok(await page.evaluate(() => ALMOX_V52.pessoasAlm().every((p) => p.nome !== 'Maria das Dores Souza') && nomeF(DATA.almFuncionarios.find((p) => p.nome === 'Maria das Dores Souza').id) === 'Maria das Dores Souza'), 'Inativo some da lista de entrega, mas o nome continua nos lançamentos antigos');
  await ir('#/almFicha/' + (await pessoa('Maria das Dores Souza')).id);
  ok(/Bota de segurança/.test(await textoTela()) && /inativo/.test(await textoTela()), 'a ficha do funcionário inativo continua abrindo com o histórico');

  // 9. formulário clássico: novo funcionário, editar, e o formulário de EPI com a lista do almoxarifado
  await ir('#/almFuncionarios/novo', '#c_nome');
  await page.fill('#c_nome', 'ana beatriz costa'); await page.fill('#c_funcao', 'Operadora de maromba');
  await page.click('#camada [data-acao="salvar"]');
  await page.waitForFunction(() => DATA.almFuncionarios.length === 4, null, { timeout: 10000 });
  const ab = await pessoa('Ana Beatriz Costa');
  ok(!!ab && ab.funcao === 'Operadora de maromba' && ab.ativo === true, 'o formulário de Novo funcionário grava o cadastro (nome arrumado, ativo)');
  await ir('#/almFuncionarios/' + ab.id, '#c_funcao');
  await page.fill('#c_funcao', 'Operadora de secador'); await page.fill('#c_setor', 'Secagem');
  await page.click('#camada [data-acao="salvar"]');
  await page.waitForFunction((id) => { const x = DATA.almFuncionarios.find((p) => p.id === id); return x && x.funcao === 'Operadora de secador'; }, ab.id, { timeout: 10000 });
  ok((await pessoa('Ana Beatriz Costa')).setor === 'Secagem', 'o cadastro se edita e a ficha guarda a nova função e o setor');
  await ir('#/almEpis/novo', '#c_funcId');
  const opsEpi = await page.evaluate(() => [...document.querySelectorAll('#c_funcId option')].map((o) => o.textContent.trim()).filter(Boolean));
  ok(opsEpi.includes('Ana Beatriz Costa') && !opsEpi.includes('Maria das Dores Souza') && !opsEpi.some((n) => /Funcionário Antigo/.test(n)), 'o formulário clássico de EPI lista só os funcionários ativos do almoxarifado');
  ok(/Cadastrar funcionário novo/.test(await page.evaluate(() => (document.querySelector('#camada') || document.body).innerText)), 'o formulário clássico de EPI tem o atalho para cadastrar funcionário novo');
  await page.evaluate(() => ALMOX_V52.novoFuncNoForm()); await page.waitForSelector('#nfpN', { timeout: 5000 }); await page.fill('#nfpN', 'Rita de Cássia Moura'); await okModal();
  await page.waitForFunction(() => document.getElementById('c_funcId') && document.getElementById('c_funcId').selectedOptions[0] && /Rita de Cássia Moura/.test(document.getElementById('c_funcId').selectedOptions[0].textContent), null, { timeout: 8000 });
  ok(true, 'cadastrar funcionário novo de dentro do formulário de EPI já deixa a pessoa escolhida na lista');
  await foto('06-form-epi');
} catch (e) {
  console.log('  ✘ erro no roteiro: ' + (e && e.message || e)); falhas++;
  await foto('erro').catch(() => {});
}
ok(erros.length === 0, 'sem erros de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ').slice(0, 400) : ''));
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
