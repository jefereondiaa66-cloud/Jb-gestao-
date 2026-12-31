#!/usr/bin/env node
// V389: controle particular dentro do Financeiro. Programa REAL (saida/claude.html) e banco central simulado; nomes e valores inventados.
// Confere: cartão no Financeiro só para o dono e para quem tem a permissão "particular"; lançar, editar e excluir (sem perder o registro);
// as mesmas regras do gatilho do banco (seg.particular_proteger); nada em DATA, no histórico geral, no Financeiro, na pesquisa nem na cópia em arquivo.
// Uso: node scripts/construir.mjs && node scripts/testar-particular-v389.mjs
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const cod = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const SEMENTE = process.env.SEMENTE ? JSON.parse(readFileSync(process.env.SEMENTE, 'utf8')) : null;
const http = createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(readFileSync(join(RAIZ, 'saida/claude.html'))); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${http.address().port}`;
const lib = (a) => [process.env.JB_LIBS, '/opt/npm-tools'].filter(Boolean).map((d) => join(d, 'node_modules', a)).find((f) => existsSync(f)); const LIB_PDF = lib('jspdf/dist/jspdf.umd.min.js'), LIB_TAB = lib('jspdf-autotable/dist/jspdf.plugin.autotable.min.js');
const DONO = /const DONOS=\['(u_\w+)'\]/.exec(readFileSync(join(RAIZ, 'app/jb-gestao.html'), 'utf8'))[1];
const HOJE = '2026-12-30T18:00:00Z';
const CFG = { id: 'cfg', rot: { titulo: 'Grupo exemplo', item: 'Parcela', quem: 'nome' }, pessoas: [{ id: 'p1', nome: 'Exemplo Um', dia: 8, valores: [{ desde: '2026-11', valor: 1000 }, { desde: '2027-01', valor: 1200 }], ate: '' }, { id: 'p2', nome: 'Exemplo Dois', dia: 31, valores: [{ desde: '2026-12', valor: 500 }], ate: '' }] };
const PAG = [{ id: 'x1', data: '2026-12-08', valor: 1000, mes: '2026-12', pessoa: 'p1', saiu: 'pessoal' }];
const reg = (x) => ({ id: x.id, data: x.data, valor: x.valor, forma: 'Pix', saiu: x.saiu, obs: '', descricao: x.descricao || 'Parcela', mensal: { pessoa: x.pessoa, nome: '', mes: x.mes, tipo: x.tipo || 'mensal', ...(x.outro ? { outro: x.outro } : {}) }, ...(x.anexo ? { anexo: x.anexo } : {}), historico: [{ acao: 'lançou', campos: [], nome: 'Pessoa', em: x.data + 'T15:00:00.000Z' }], criadoEm: x.data + 'T15:00:00.000Z' });
const ini = ({ codigo, uid, cfg, pag, tema, papel, perm }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: [uid] });
  srv.estado.gravarDireto('acesso', uid, { id: uid, nome: 'Pessoa de Teste', papel: papel || 'admin', ativo: true });
  if (perm) window.JB_MODULO_SRV = (m, op) => m !== 'particular' || perm.includes(op || 'ler');
  srv.estado.gravarDireto('config', 'aparencia', { id: 'aparencia', dono: 'u_X', vidroTodos: true, tema: { m: 'claro', p: 'azulclaro', v: 'cc', em: 'x', por: 'u_X' } });
  if (tema) srv.estado.gravarDireto('data/users/' + uid, 'prefs', { lidas: {}, tema: { ...tema, b: 'x' } });
  if (cfg) srv.estado.gravarDireto('part', 'cfg', cfg); pag.forEach((x) => srv.estado.gravarDireto('part', x.id, x)); window.__srv = srv; window.__sobe = [];
  srv.estado.gravarDireto('pagNome', 'avulso', { id: 'avulso', data: '2026-12-01', valor: 9999, descricao: 'De outra tela', categoria: 'Outro', forma: 'Pix', responsavelId: uid });
  const vz = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const us = { me: async () => ({ id: uid, name: 'Pessoa de Teste', avatarUrl: '', isOwner: !papel, canEdit: true }), id: async () => uid, isOwner: () => !papel, canEdit: () => true, profiles: async (i) => Object.fromEntries(i.map((x) => [x, { name: '' }])) };
  const as = { upload: async (f) => { window.__sobe.push(f.name); return { id: 'arq' + window.__sobe.length, contentType: f.type, sizeBytes: f.size }; } };
  window.claude = { use: async (n) => (n === 'db' ? vz : n === 'user' ? us : n === 'mcp' ? srv.mcp : n === 'assets' ? as : null) };
};
/* as mesmas exigências do gatilho seg.particular_proteger do banco */
function regraBanco(n, a) {
  const e = []; if (!/^\d{4}-\d{2}-\d{2}$/.test(n.data || '') || n.data > '2026-12-31') e.push('data'); if (typeof n.valor !== 'number' || n.valor <= 0) e.push('valor');
  if (!n.mensal || !n.mensal.pessoa || !/^\d{4}-\d{2}$/.test(n.mensal.mes || '') || !n.forma) e.push('campos');
  if (a) { const h0 = a.historico || [], h1 = n.historico || []; if (h1.length <= h0.length) e.push('sem histórico novo'); h0.forEach((x, i) => { if (JSON.stringify(x) !== JSON.stringify(h1[i])) e.push('histórico mudou'); }); }
  return e;
}
let falhas = 0, feitas = 0; const ok = (c, m, d) => { feitas++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      detalhe: ' + JSON.stringify(d).slice(0, 900)); } };
const nav = await chromium.launch(); const erros = [];
async function abrir(vp, o = {}) {
  const ctx = await nav.newContext({ ...vp, locale: 'pt-BR', timezoneId: 'America/Fortaleza', acceptDownloads: true }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { const u = r.request().url(), f = /autotable/.test(u) ? LIB_TAB : /jspdf/.test(u) ? LIB_PDF : ''; return f ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(f) }) : r.abort(); }); const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(String(e.stack || e).slice(0, 300)));
  await p.clock.install({ time: new Date(HOJE) }); await p.clock.resume(); await p.addInitScript(ini, { codigo: cod, uid: o.uid || DONO, cfg: 'cfg' in o ? o.cfg : CFG, pag: (o.pag || PAG).map(reg), tema: o.tema, papel: o.papel, perm: o.perm }); await p.goto(url);
  await p.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado, null, { timeout: 60000 }); await p.waitForTimeout(1500);
  const limpa = () => p.evaluate(() => { document.querySelectorAll('.veu,.dc-pop,.menu-pop').forEach((v) => v.remove()); document.body.click(); });
  const ir = async (r) => { await limpa(); await p.evaluate((x) => JBNAV.ir(x), r); await p.waitForTimeout(900); };
  const doc = (id) => p.evaluate((i) => { const d = [...window.__srv.estado.docs.values()].find((x) => x.colecao === 'part' && x.id === i); return d ? d.dados : null; }, id);
  const novos = () => p.evaluate(() => [...window.__srv.estado.docs.values()].filter((x) => x.colecao === 'part' && /^pm/.test(x.id)).map((x) => x.dados));
  const outras = () => p.evaluate(() => JSON.stringify([...window.__srv.estado.docs.values()].filter((d) => !/^(uso|diagnostico|part)$/.test(d.colecao)).map((d) => [d.colecao, d.id, d.versao])));
  return { ctx, p, ir, limpa, doc, novos, outras };
}
const T = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const txt = async (p, s) => T(await p.evaluate((x) => (document.querySelector(x) || { innerText: '' }).innerText, s));
const VPS = [['computador', { viewport: { width: 1360, height: 860 } }], ['celular', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['celular estreito', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }]];
if (SEMENTE) {   /* só para gerar imagens com dados escolhidos na hora */
  for (const [nome, vp, tema] of [[...VPS[0]], [...VPS[1]], ['celular-escuro', VPS[1][1], { m: 'escuro', p: 'azulclaro' }]]) { const { ctx, p, ir } = await abrir({ ...vp, deviceScaleFactor: nome === 'computador' ? 1 : 2 }, { cfg: SEMENTE.cfg, pag: SEMENTE.pag, tema });
    await p.evaluate(() => JBNAV.ir('#/setor-financeiro')); await p.waitForTimeout(1800); await p.screenshot({ path: join(FOTOS, nome + '-inicio.png'), fullPage: true }); await p.click('.fs-c > a[href="#/particular"]'); await p.waitForTimeout(1000); await p.screenshot({ path: join(FOTOS, nome + '-tela.png'), fullPage: true });
    await p.click('#ptNovo'); await p.waitForTimeout(500); await p.selectOption('#ptS', 'empresa'); await p.waitForTimeout(200); await p.screenshot({ path: join(FOTOS, nome + '-pagar.png') }); await p.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));
    await p.click('[data-pv]'); await p.waitForTimeout(400); await p.screenshot({ path: join(FOTOS, nome + '-ano.png') }); await p.evaluate(() => document.querySelectorAll('.veu').forEach((v) => v.remove()));
    if (nome === 'computador') { const b = await p.evaluate(async () => { JB_PT389.teste = true; await JB_PT389.relatorio(JB_PT389.U.m.slice(0, 4)); return window.__pt389 ? [...new Uint8Array(await window.__pt389.arrayBuffer())] : null; }); if (b) writeFileSync(join(FOTOS, 'relatorio.pdf'), Buffer.from(b)); }
    await ctx.close(); }
  await nav.close(); http.close(); console.log('imagens prontas', erros.slice(0, 3)); process.exit(0);
}
try {
  for (const [nome, vp] of VPS) {
    console.log('\n' + nome); const { ctx, p, ir, limpa, doc, novos, outras } = await abrir(vp); const v0 = await outras(), vaza = [];
    ok(!/Particular|Grupo exemplo/.test(await p.evaluate(() => document.querySelector('#conteudo').innerText)), 'não aparece na tela dos setores');
    await ir('#/setor-financeiro'); await p.waitForTimeout(700); const mi = await txt(p, '.fs-c:has(a[href="#/particular"])'); ok(/^Grupo exemplo Falta pagar em dezembro R\$ 500,00 Vence amanhã 1 atrasado: R\$ 1\.000,00 Abrir Pagar$/.test(mi), 'cartão no Financeiro com o que falta, o próximo e o atrasado', mi);
    ok(await p.evaluate(() => { const c = document.querySelector('.fs-c:has(a[href="#/particular"])'); return document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.fs-pl :is(b,small,.fs-n span)')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline') && !!c; }), 'os cartões cabem na tela, sem cortar');
    ok(!(await p.$('[data-pt389]')) && await p.evaluate(() => [...document.querySelectorAll('.sv-abas a[href="#/particular"]')].some((a) => a.textContent.trim() === 'Grupo exemplo')), 'está na lista de módulos do Financeiro');
    await p.click('.fs-c [data-fsn="pt"]'); await p.waitForTimeout(500); ok(await p.evaluate(() => /Novo pagamento/.test(document.querySelector('.veu').innerText) && document.querySelector('#ptV').value === '1.000,00' || document.querySelector('#ptV').value === '500,00'), 'Pagar direto do cartão'); await limpa();
    await p.click('.fs-c > a[href="#/particular"]'); await p.waitForTimeout(900); let t = await txt(p, '#conteudo');
    ok(/Grupo exemplo/.test(t) && /Falta pagar em dezembro R\$ 500,00/.test(t) && /Pago em dezembro R\$ 1\.000,00 1 pagamento/.test(t) && !/9\.999/.test(t), 'mostra o mês, o que falta e o que foi pago, sem misturar os outros registros do cofre', t.slice(0, 500));
    ok(/Ficou para trás: R\$ 1\.000,00\. Exemplo Um, novembro de 2026/.test(t), 'avisa mês anterior sem pagamento'); ok(/Vence amanhã/.test(t), 'dia 31: vencimento amanhã');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.pt389 :is(b,button,small,.pt-n,.pt-s)')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')), 'nada cortado nem para fora da tela');
    if (vp.isMobile) { await p.click('#c2mob [data-jbq]'); await p.waitForTimeout(500); const o = await p.evaluate(() => [...document.querySelectorAll('[data-jbqi]')].map((b) => b.innerText.trim())); ok(o.length === 2 && o[0] === 'Pagar · Grupo exemplo' && o[1] === 'Adicionar nome', 'o + da barra do celular lança aqui, não nas contas da empresa', o); await p.click('[data-jbqi="0"]'); await p.waitForTimeout(500); ok(!!(await p.$('.veu #ptV')), 'e abre o pagamento desta tela'); await limpa(); }
    await p.click('[data-pm="1"]'); await p.waitForTimeout(500); t = await txt(p, '#conteudo'); ok(/Falta pagar em janeiro R\$ 1\.700,00/.test(t), 'janeiro com o valor novo de um deles (1.200 + 500)', t.slice(0, 300)); await p.click('[data-pm="-1"]'); await p.waitForTimeout(400);

    await p.click('[data-pg="p2"]'); await p.waitForTimeout(500); ok((await p.inputValue('#ptV')) === '500,00' && await p.evaluate(() => document.querySelector('#ptN').hidden && document.querySelector('#ptDw').hidden), 'Pagar já vem com o nome e o que falta');
    await p.selectOption('#ptS', 'empresa'); ok(await p.evaluate(() => !document.querySelector('#ptN').hidden && /Retirada do sócio/.test(document.querySelector('#ptN').textContent)), 'dinheiro da empresa: lembra de lançar como Retirada do sócio');
    await p.setInputFiles('#ptA', { name: 'comprovante.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') }); await p.click('.veu [data-ok]'); await p.waitForTimeout(1300);
    let N = await novos(); ok(N.length === 1 && N[0].valor === 500 && N[0].anexo.nome === 'comprovante.jpg' && N[0].saiu === 'empresa' && !regraBanco(N[0]).length, 'pagamento salvo com comprovante e aceito pelas regras do banco', [N, N[0] && regraBanco(N[0])]);
    t = await txt(p, '#conteudo'); ok(/Falta pagar em dezembro R\$ 0,00 Tudo pago neste mês/.test(t) && /Saiu da conta da empresa em 2026: R\$ 500,00/.test(t), 'a tela atualiza na hora', t.slice(0, 700));
    const id = N[0].id; await p.click(`[data-px="${id}"]`); await p.waitForTimeout(400); await p.click('[data-pe]'); await p.waitForTimeout(500); await p.fill('#ptV', '450,00'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1200); const b1 = await doc(id);
    ok(b1.valor === 450 && b1.historico.length === 2 && !regraBanco(b1, N[0]).length && JSON.stringify(b1.historico[1].campos).includes('450,00'), 'editar guarda no histórico o antes e o depois', [b1, regraBanco(b1, N[0])]);
    await p.click(`[data-px="${id}"]`); await p.waitForTimeout(400); await p.click('[data-pc]'); await p.waitForTimeout(400); await p.click('.veu:last-of-type .btn.perigo'); await p.waitForTimeout(1300); const b2 = await doc(id);
    ok(b2.excluido && b2.valor === 450 && !regraBanco(b2, b1).length && !(await p.$('.veu')), 'excluir tira da lista e o banco guarda o registro', [b2 && b2.excluido, regraBanco(b2, b1)]); t = await txt(p, '#conteudo'); ok(/Falta pagar em dezembro R\$ 500,00/.test(t) && /1 pagamento excluído neste mês/.test(t), 'excluído deixa de contar; o dono ainda consegue ver');
    await p.click('.pt-fx summary'); await p.click(`[data-px="${id}"]`); await p.waitForTimeout(400); await p.click('[data-pr]'); await p.waitForTimeout(1300); const b3 = await doc(id); ok(!b3.excluido && b3.historico.length === 4 && /Falta pagar em dezembro R\$ 50,00/.test(await txt(p, '#conteudo')), 'o dono traz de volta', b3);
    await p.click(`[data-px="${id}"]`); await p.waitForTimeout(400); await p.click('[data-pc]'); await p.waitForTimeout(800); await p.click('.veu:last-of-type .btn.perigo'); await p.waitForTimeout(1300);

    await p.click('#ptNovo'); await p.waitForTimeout(400); await p.selectOption('#ptP', 'p1'); await p.selectOption('#ptT', 'outro'); await p.fill('#ptD', 'Gasto extra'); await p.fill('#ptV', '80,00'); await p.selectOption('#ptS', 'pessoal'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1200);
    N = (await novos()).filter((x) => x.mensal.tipo === 'outro'); t = await txt(p, '#conteudo'); ok(N.length === 1 && !regraBanco(N[0]).length && /Falta pagar em dezembro R\$ 500,00/.test(t) && /Gasto extra · Exemplo Um/.test(t), 'outro gasto entra no total e não abate a mensalidade', N);
    await p.click('#ptMais'); await p.waitForTimeout(400); await p.fill('#ppN', 'Exemplo Três'); await p.fill('#ppV', '300,00'); await p.fill('#ppD', '15'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1200); t = await txt(p, '#conteudo'); ok(/Exemplo Três/.test(t) && /Falta pagar em dezembro R\$ 800,00/.test(t), 'adicionar outro nome');
    await p.click('[data-pv="p1"]'); await p.waitForTimeout(400); await p.click('[data-ppx]'); await p.waitForTimeout(400); ok(/já tem 2 pagamentos/.test(await p.evaluate(() => document.body.innerText)), 'nome com pagamento não se exclui: ensina a encerrar'); await limpa();
    await p.click('[data-pv]:not([data-pv="p1"]):not([data-pv="p2"])'); await p.waitForTimeout(400); await p.click('[data-ppx]'); await p.waitForTimeout(400); await p.click('.veu:last-of-type .btn.perigo'); await p.waitForTimeout(1300); ok(!/Exemplo Três/.test(await txt(p, '#conteudo')), 'nome sem pagamento se exclui');
    await p.click('[data-pv="p1"]'); await p.waitForTimeout(400); await p.click('[data-pped]'); await p.waitForTimeout(400); await p.fill('#ppV', '1.100,00'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1200);
    ok(await p.evaluate(() => { const q = JB_PT389.S.cfg.pessoas[0]; return JB_PT389.conta(q, '2026-11').v === 1000 && JB_PT389.conta(q, '2026-12').v === 1100 && JB_PT389.conta(q, '2027-01').v === 1200; }), 'mudar o valor não mexe nos meses anteriores');

    if (LIB_PDF && LIB_TAB) { const tx = await p.evaluate(async () => { JB_PT389.teste = true; await JB_PT389.relatorio('2026'); const b = window.__pt389; return b ? { n: b.size, emp: /Concretiza|CNPJ/i.test(await b.text()) } : null; }); ok(tx && tx.n > 5000 && !tx.emp, 'relatório em PDF sem o nome da cerâmica', tx); }
    ok(await p.evaluate(() => !JSON.stringify(DATA).match(/Exemplo (Um|Dois|Três)|pagNome/)), 'nada foi parar nos dados do programa (nem na cópia em arquivo, relatórios ou IA)'); ok((await outras()) === v0, 'nenhuma outra coleção mudou: Financeiro, histórico geral e Fluxo de caixa iguais');
    ok(await p.evaluate(() => !Object.keys(PERM).includes('particular') && !JSON.stringify(USO).includes('particular')), 'não aparece na lista de permissões nem na contagem de telas');
    for (const r of ['#/fpagar', '#/fCtrlBol', '#/setor-control', '#/setores']) { await ir(r); await p.waitForTimeout(500); if (/Exemplo (Um|Dois|Três)|Grupo exemplo/.test(await p.evaluate(() => document.body.innerText))) vaza.push(r); }
    ok(!vaza.length, 'não aparece em Contas a pagar, no Controle de boletos, na Controladoria, nos setores nem nas abas do alto', vaza); await ir('#/particular'); await p.evaluate(() => JBNAV.voltar()); await p.waitForTimeout(700); ok(await p.evaluate(() => location.hash === '#/setores'), 'Voltar funciona'); await ir('#/setor-financeiro'); await ir('#/particular'); await p.evaluate(() => JBNAV.voltar()); await p.waitForTimeout(700); ok(await p.evaluate(() => location.hash === '#/setor-financeiro'), 'da tela, Voltar cai no Financeiro');
    await limpa(); await ctx.close();
  }
  console.log('\noutro administrador'); { const { ctx, p, ir } = await abrir(VPS[1][1], { uid: 'u_OUTRO' }); await ir('#/setor-financeiro'); await p.waitForTimeout(700); ok(await p.evaluate(() => document.querySelectorAll('.fs-c').length === 3 && !document.querySelector('[href="#/particular"]')), 'no Financeiro dele não há cartão nem item'); ok(await p.evaluate(() => typeof pqEntradas !== 'function' || !pqEntradas().some((e) => /particular/i.test((e.h || '') + (e.t || '')))), 'não aparece na pesquisa'); await ir('#/particular'); const a = (await txt(p, '#conteudo')).replace('particular', 'X'); await ir('#/naoexiste'); const b = (await txt(p, '#conteudo')).replace('naoexiste', 'X'); ok(a === b && /Tela não encontrada/.test(a), 'o endereço responde igual a um que não existe', [a, b]); ok(await p.evaluate(() => !JB_PT389.S.ligado), 'nada é lido do cofre'); await ctx.close(); }
  console.log('\nquem tem a permissão (não é administrador)');
  for (const vp of [VPS[0][1], VPS[1][1]]) { const { ctx, p, ir, novos, doc } = await abrir(vp, { uid: 'u_AUTORIZADO', papel: 'financeiro', perm: ['ler', 'criar', 'editar', 'excluir'] }); await ir('#/setor-financeiro'); await p.waitForTimeout(700); ok(!!(await p.$('.fs-c > a[href="#/particular"]')), 'vê o cartão no Financeiro'); await p.click('.fs-c > a[href="#/particular"]'); await p.waitForTimeout(900); await p.click('[data-pg="p2"]'); await p.waitForTimeout(500); await p.click('.veu [data-ok]'); await p.waitForTimeout(1300); const n = (await novos())[0]; ok(n && n.valor === 500 && !regraBanco(n).length, 'lança', n);
    await p.click(`[data-px="${n.id}"]`); await p.waitForTimeout(400); await p.click('[data-pe]'); await p.waitForTimeout(400); await p.fill('#ptV', '400,00'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1300); ok((await doc(n.id)).valor === 400, 'edita');
    await p.click(`[data-px="${n.id}"]`); await p.waitForTimeout(400); await p.click('[data-pc]'); await p.waitForTimeout(400); await p.click('.veu:last-of-type .btn.perigo'); await p.waitForTimeout(1300); ok((await doc(n.id)).excluido && !(await p.$('.pt-fx')) && !(await p.$(`[data-px="${n.id}"]`)), 'exclui e some da lista dele');
    await p.click('[data-pv="p1"]'); await p.waitForTimeout(400); await p.click('[data-pped]'); await p.waitForTimeout(400); await p.fill('#ppD', '10'); await p.click('.veu [data-ok]'); await p.waitForTimeout(1300); ok(/Todo dia 10/.test(await txt(p, '#conteudo')), 'muda o cadastro'); await ctx.close(); }
  { const { ctx, p, ir } = await abrir(VPS[1][1], { uid: 'u_SOLER', papel: 'financeiro', perm: ['ler'] }); await ir('#/particular'); ok(/Grupo exemplo/.test(await txt(p, '#conteudo')) && !(await p.$('#ptNovo,#ptMais,[data-pg]')), 'só consulta: vê, mas não lança'); await ctx.close(); }
  { const { ctx, p, ir } = await abrir(VPS[1][1], { uid: 'u_SEM', papel: 'financeiro', perm: [] }); await ir('#/setor-financeiro'); await p.waitForTimeout(700); const m = await p.$('[href="#/particular"]'); await ir('#/particular'); ok(!m && /Tela não encontrada/.test(await txt(p, '#conteudo')) && await p.evaluate(() => !JB_PT389.S.ligado), 'sem a permissão: nem o cartão, nem a tela, nem a leitura'); await ctx.close(); }
  console.log('\nprimeira vez'); { const { ctx, p, ir } = await abrir(VPS[1][1], { cfg: null, pag: [] }); await ir('#/particular'); const t = await txt(p, '#conteudo'); ok(/Nenhum pessoa|Nenhum/.test(t) && !!(await p.$('#ptPri')), 'tela vazia com o botão de adicionar', t.slice(0, 200)); await ctx.close(); }
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
ok(!erros.length, 'sem erro de página', erros.slice(0, 4));
await nav.close(); http.close(); console.log(falhas ? `\nParticular: ${falhas} falha(s) em ${feitas}.` : `\nParticular: tudo certo (${feitas}).`); process.exit(falhas ? 1 : 0);
