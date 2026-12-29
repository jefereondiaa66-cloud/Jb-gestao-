#!/usr/bin/env node
// Teste de ponta a ponta da V348 (Despesas de entrega com a cara do Combustível e o lançamento na janela do Novo abastecimento):
// motorista digitado com o nome no padrão, descarrego, diárias, "Salvar e lançar outra", "Já conferi", avisos de repetido, volta para a
// tela de origem e janelas pequenas que rolam no celular. Programa REAL (saida/claude.html), visual "Vidro claro", banco simulado.
// Dados só de teste (fictícios), em memória. Pedido do Jefferson (28/12/2026). Celular (390) e computador (1300).
// Uso: node scripts/construir.mjs && node scripts/testar-entrega-lancamento-v348.mjs [--fotos=pasta]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = (process.argv.find((a) => a.startsWith('--fotos=')) || '').slice(8); if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0'), A = new Date(), H = `${A.getFullYear()}-${p2(A.getMonth() + 1)}-${p2(A.getDate())}`, M = H.slice(0, 7), agora = A.toISOString();
const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const L = (id, nome, tipo, st, x = {}) => ['locais', id, { id, setor: 'combustivel', nome, tipo, situacao: 'Ativo', setorTrabalho: st, ...x }];
const VG = { id: 'vg_testeViagem0001', tipo: 'viagem', numero: 1, data: H, hora: '06:10', st: 'andamento', motoristaId: 'mt_a', veiculoId: 'v1', destino: 'Cidade Um', criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, hist: [] };
const kv = M + '-s' + (hashTxt(VG.id) % 8);
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['produtos', 's10', { id: 's10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  L('v1', 'Caminhão Teste Um', 'Caminhão', 'Entrega', { identificacao: 'TST1A11' }), L('v2', 'Caminhão Teste Dois', 'Caminhão', 'Entrega', { identificacao: 'TST2B22', responsavel: 'CONDUTOR FULANO' }),
  L('m1', 'Pá Carregadeira Teste', 'Pá carregadeira', 'Produção', { responsavel: 'OPERADOR TESTE' }),
  ['despEntCad', 'mt_a', { id: 'mt_a', tipo: 'motorista', nome: 'Motorista Alfa', situacao: 'Ativo', veiculos: ['v1'] }],
  ['despEnt', kv, { chave: kv, items: { [VG.id]: VG } }],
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
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.deMot.length > 0, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => marcarSetor('combustivel'));
  return page;
}
try {
  for (const cel of [true, false]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms) => page.waitForTimeout(ms), K = (k) => page.locator(`#camada [data-k="${k}"]`);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(900); };
    const hash = () => page.evaluate(() => location.hash);
    const foto = async (n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, `${nome}-${++nf}-${n}.png`) }); };
    const chip = (c, v) => page.locator(`#camada [data-campo="${c}"] [data-escv="${v}"]`).click();
    const val = (k) => K(k).inputValue();
    const visiveis = () => page.evaluate(() => [...document.querySelectorAll('#camada [data-campo]')].filter((w) => !w.hidden && w.offsetParent).map((w) => w.dataset.campo));
    const chips = (c) => page.evaluate((c) => [...document.querySelectorAll(`#camada [data-campo="${c}"] [data-escv]`)].map((b) => b.textContent), c);
    const digita = async (t) => { await K('motoristaNome').fill(''); await K('motoristaNome').pressSequentially(t, { delay: 25 }); await esp(150); };
    const salvar = async () => { await esp(500); await page.locator('#camada [data-acao="salvar"]').click(); await esp(1500); };
    const banco = (col) => page.evaluate((col) => { const o = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados.items) Object.values(d.dados.items).forEach((v) => v && o.push(v)); else o.push(d.dados); }); return o; }, col);
    const desp = async (t) => (await banco('despEnt')).filter((x) => x.tipo === 'desp' && (!t || x.tipoDesp === t));
    const aviso = () => page.evaluate(() => (document.querySelector('.modal') || {}).innerText || '');

    /* 1. a tela: casca do Combustível, sem o menu da Controladoria, e nada passa da largura */
    await ir('despEnt');
    const t = await page.evaluate(() => ({ ctl: !!document.querySelector('#ctlLay'), abas: [...document.querySelectorAll('.de-abas a')].map((a) => a.textContent), hero: document.querySelectorAll('.de-hero .kpi').length, dia: !!document.querySelector('.dc-dia'), cabe: document.documentElement.scrollWidth <= innerWidth + 1 }));
    ok(!t.ctl && t.abas.join('|') === 'Painel|Lançamentos|Viagens|Relatórios|Configurações' && t.hero === 7 && t.dia && t.cabe, `painel na casca do Combustível: ${t.abas.join(', ')}; ${t.hero} indicadores e os lançamentos do dia`);
    await foto('painel');

    /* 2. descarrego, com o botão direto: motorista digitado, nome do veículo reconhecido, padronizado */
    await page.locator('[data-dir="descarrego"]').click(); await esp(900);
    ok((await hash()) === '#/deDesp/novo' && (await K('tipoDesp').inputValue()) === 'descarrego', '"Lançar direto › Descarrego" abre a janela com o tipo marcado');
    ok((await chips('tipoDesp')).join('|') === 'Combustível|Arla 32|Descarrego|Diária|Alimentação|Pedágio|Hospedagem|Manutenção|Troca de óleo|Outros', 'todos os tipos em botões, com Descarrego e Diária');
    ok((await K('motoristaNome').evaluate((e) => e.tagName)) === 'INPUT', 'motorista é campo de digitar, não lista');
    await digita('cond'); const sug = await page.evaluate(() => [...document.querySelectorAll('.de-sug-l:not([hidden]) b')].map((b) => b.textContent));
    ok(sug.join('|') === 'Condutor Fulano', `digitando "cond" aparece quem já existe, com o nome no padrão (${sug.join(', ')})`);
    const vis = await page.evaluate(() => { const l = document.querySelector('.de-sug-l:not([hidden]) button').getBoundingClientRect(), g = document.querySelector('#camada .gav-corpo').getBoundingClientRect(); return l.top >= g.top && l.bottom <= g.bottom; });
    ok(vis, 'a sugestão aparece inteira, sem ficar atrás dos botões do rodapé'); await foto('sugestao');
    await page.locator('.de-sug-l button').first().click(); await esp(400);
    ok((await val('motoristaNome')) === 'Condutor Fulano' && (await val('veiculoId')) === 'v2', 'tocar no nome preenche o campo e o caminhão dele');
    ok(!(await page.evaluate(() => [...document.querySelectorAll('#camada [data-k="veiculoId"] option')].map((o) => o.textContent).join())).includes('Carregadeira'), 'a pá carregadeira não aparece entre os caminhões');
    let v = await visiveis(); ok(v.includes('descarregou') && !v.includes('litros') && !v.includes('qtdDiarias'), 'descarrego pede quem descarregou, sem litros e sem diárias');
    await K('valor').fill('150,00'); await K('descarregou').fill('EQUIPE TESTE'); await salvar();
    let d = (await desp('descarrego'))[0]; const cad = await banco('despEntCad');
    ok(d && d.valor === 150 && d.st === 'aprovado' && d.pagoNaHora === true && d.categoria === 'Fretes' && d.descarregou === 'Equipe Teste' && d.veiculoId === 'v2' && d.origemLanc === 'escritorio', 'descarrego gravado: R$ 150, já valendo e pago (V354: sem aprovação), categoria Fretes');
    ok(cad.filter((x) => x.nome === 'Condutor Fulano' && !x.userId).length === 1, 'o motorista novo entrou no cadastro sozinho, sem acesso ao sistema');
    ok((await hash()) === '#/despEnt', `depois de salvar, volta para a tela de origem (${await hash()})`);

    /* 3. diária pela viagem: já vem com motorista, caminhão e viagem; quantidade x valor; "Pagar depois" vai ao Financeiro como conta a pagar */
    await ir('deViag/' + VG.id); await page.locator('.de-nlanc').click(); await esp(900);
    ok((await val('motoristaNome')) === 'Motorista Alfa' && (await val('veiculoId')) === 'v1' && (await val('viagemId')) === VG.id, 'aberto pela viagem: motorista, caminhão e viagem já preenchidos');
    await chip('tipoDesp', 'diaria'); await K('qtdDiarias').fill('1.5'); await K('valorDiaria').fill('60,00'); await esp(200);
    v = await visiveis(); ok(!v.includes('valor') && /1,5 diárias de R\$\s60,00 = R\$\s90,00/.test(await page.locator('#camada [data-campo="_conta"]').innerText()), 'diária: 1,5 × R$ 60,00 = R$ 90,00, calculado sozinho');
    ok((await chips('origem')).join('|') === 'Empresa|Adiantamento', 'diária não é reembolso: só Empresa ou Adiantamento');
    await chip('origem', 'empresa'); await chip('pago', 'nao'); await esp(200); ok((await val('venc')) === H, '"Pagar depois": pagar até vem com a data de hoje'); await foto('diaria');
    await page.locator('.de-outra').click(); await esp(3200);
    d = (await desp('diaria'))[0]; let f = (await banco('fin')).filter((x) => x.despEntId === (d || {}).id);
    ok(d && d.valor === 90 && d.qtdDiarias === 1.5 && d.valorDiaria === 60 && d.st === 'aprovado' && d.viagemId === VG.id, 'diária gravada, já valendo');
    ok(f.length === 1 && f[0].valor === 90 && f[0].categoria === 'Fretes' && /Motorista Alfa/.test(f[0].beneficiarioNome || f[0].beneficiario) && /1,5 diárias/.test(f[0].descricao), 'um compromisso no Financeiro, a pagar ao motorista');

    /* 4. "Salvar e lançar outra": abre de novo com o mesmo motorista; repetido avisa e não grava sem confirmar */
    ok((await hash()) === '#/deDesp/novo' && (await val('motoristaNome')) === 'Motorista Alfa' && (await val('tipoDesp')) === '' && (await val('viagemId')) === VG.id, '"Salvar e lançar outra" reabre com o mesmo motorista e a mesma viagem');
    await chip('tipoDesp', 'diaria'); await esp(200); ok((await val('valorDiaria')) === '60,00', 'o valor da última diária já vem preenchido');
    await K('qtdDiarias').fill('1.5'); await salvar(); ok(/Já existe diária do motorista de R\$\s90,00/.test(await aviso()), 'lançamento repetido avisa antes de gravar'); await foto('aviso');
    await page.locator('.modal button', { hasText: 'Cancelar' }).last().click(); await esp(300);
    ok((await desp('diaria')).length === 1, 'cancelando o aviso, nada é gravado');

    /* 5. combustível em posto: litros x preço; conta errada é recusada; nome novo em maiúscula sai no padrão; parecido avisa */
    await chip('tipoDesp', 'combustivel'); await K('litros').fill('50'); await K('precoLitro').fill('7,00'); await esp(200);
    ok((await val('valor')) === '350,00', 'combustível: 50 litros × R$ 7,00 = R$ 350,00');
    await K('valor').fill('300,00'); await salvar(); ok(/dá R\$\s350,00/.test(await page.locator('#camada [data-campo="valor"]').innerText()) && (await desp('combustivel')).length === 0, 'conta que não fecha é recusada, com o motivo no campo');
    await K('litros').fill('50.0'); await K('precoLitro').fill('7,00'); await K('viagemId').selectOption('');
    await digita('  CONDUTOR   DE SOUZA '); await K('motoristaNome').blur(); await esp(400); ok((await val('motoristaNome')) === 'Condutor de Souza', `nome novo fica no padrão (${await val('motoristaNome')})`);
    await salvar(); ok(/Já existe o motorista Condutor Fulano/.test(await aviso()), 'nome parecido com um que já existe: avisa antes de criar outro');
    await page.locator('.modal button', { hasText: 'Salvar assim mesmo' }).click(); await esp(1600);
    d = (await desp('combustivel'))[0]; ok(d && d.litros === 50 && d.valor === 350 && d.categoria === 'Combustível para entrega', 'combustível gravado como despesa de entrega');
    const nums = (await desp()).map((x) => x.numero); ok(new Set(nums).size === nums.length, `cada despesa com o seu número (${nums.sort().join(', ')})`);

    /* 6. correção do escritório: troca a quantidade e o Financeiro acompanha */
    d = (await desp('diaria'))[0]; await ir('deLanc/' + d.id); await page.locator('.de-cr').click(); await esp(500);
    await page.locator('#crQ').fill('2'); await esp(150); ok((await page.locator('#crV').inputValue()) === '120,00', 'corrigir: mudando para 2 diárias o valor vira R$ 120,00');
    await page.locator('#crM').fill('Foram duas'); await esp(400); await page.locator('.modal [data-ok]').click(); await esp(1500);
    d = (await desp('diaria'))[0]; f = (await banco('fin')).filter((x) => x.despEntId === d.id); ok(d.valor === 120 && d.qtdDiarias === 2 && f.length === 1 && f[0].valor === 120, 'correção gravada e compromisso do Financeiro atualizado, sem duplicar');
    const doc = await page.evaluate((id) => JSON.stringify(DESP_ENTREGA_V177.docLanc(id)), d.id); ok(/2 diárias de R\$\s60,00/.test(doc), 'o comprovante mostra as diárias');

    /* 7. janelas pequenas: rolam por dentro e o botão de salvar é alcançado */
    await ir('deViag'); await page.locator('.de-nviag').click(); await esp(500);
    const jm = await page.evaluate(() => { const m = document.querySelector('.veu .modal'), r = m.getBoundingClientRect(); m.scrollTop = 99999; const b = m.querySelector('[data-ok]').getBoundingClientRect(); return { cabe: r.top >= 0 && r.bottom <= innerHeight + 1, ok: b.bottom <= innerHeight && b.top >= 0, rola: m.scrollHeight > m.clientHeight ? m.scrollTop > 0 : true }; });
    ok(jm.cabe && jm.ok && jm.rola, 'Nova viagem: a janela cabe na tela, rola por dentro e o botão fica ao alcance'); await foto('janela');
    await page.evaluate(() => document.querySelector('.veu .modal [data-r]').click()); await esp(200);

    /* 8. painel atualizado e tela de lançamentos */
    await ir('despEnt'); const kp = await page.evaluate(() => [...document.querySelectorAll('.de-hero .kpi')].map((k) => k.innerText.replace(/\s+/g, ' ')));
    ok(/620,00/.test(kp[0]) && kp.some((x) => /Descarrego/.test(x) && /150,00/.test(x)) && kp.some((x) => /Diárias/.test(x) && /120,00/.test(x) && /2 diárias/.test(x)), `indicadores somam: ${kp[0]}`);
    await foto('painel-fim'); await ir('deLanc'); ok((await page.locator('#svCorpo tr[data-de]').count()) === 3 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Lançamentos lista as 3 despesas, sem passar da largura');
    await foto('lancamentos'); ok(page.erros.length === 0, 'sem erros de JavaScript' + (page.erros.length ? ': ' + page.erros.slice(0, 3).join(' | ') : ''));
    await page.context().close();
  }
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
