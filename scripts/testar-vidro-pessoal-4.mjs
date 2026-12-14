#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 4 (V244): os DOCUMENTOS para papel e PDF (páginas 297 a 306 do desenho).
// Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS (scripts/lib/semente-dp.mjs).
// Documento oficial: o que muda é só o visual. Por isso o teste confere, com a chave ligada e desligada:
//   1. dados fictícios (nenhum nome real) e chave desligada = documento e tela IDÊNTICOS aos de antes (HTML e estilos iguais aos de uma
//      cópia do programa sem o bloco novo)
//   2. com a chave: o HTML da folha é o mesmo, com só uma classe (vdp-papel na folha) e uns atributos a mais (V246: data-vdp-nq nas células curtas, para número e CPF não quebrarem no papel); o TEXTO COMPLETO, a ordem e os totais são iguais
//      aos da chave desligada, para cada documento do DP (holerite, recibo, comprovantes de lançamento, férias, advertência, rescisão,
//      contrato, relatórios de ponto/produção/vales); o objeto do documento (D) não muda
//   3. o papel (impressão pelo navegador, @media print): mesma folha A4, texto igual e nunca mais páginas que antes
//   4. documentos de Vendas, Lenha e Financeiro (e a folha de outro setor) ficam iguais com o bloco novo e sem ele
//   5. cada controle da barra do visualizador FAZ o que promete (trilha, abas, PDF, Word, Excel, CSV, cupom, painel "Como sai este
//      relatório", janela do comprovante de ponto) e não grava nada
//   6. celular (390 px) sem rolagem lateral, observador parado com a tela parada
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-4.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP, sementeDP3 } from './lib/semente-dp.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const programa = readFileSync(join(RAIZ, 'saida/claude.html'), 'utf8');
const semBloco = programa.replace(/<style id="vidro-dp-5">[\s\S]*?<\/style>\n<script id="vidro-dp-5">[\s\S]*?<\/script>\n/, '');
if (semBloco === programa) { console.error('bloco vidro-dp-5 não encontrado em saida/claude.html (rode node scripts/construir.mjs)'); process.exit(1); }
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  if (u === '/saida/sem5.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(semBloco); return; }
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

// docsEmitidos fictício (contrato de experiência da central), para a tela #/doc/ID
const docCentral = ['docsEmitidos', 'dm1', { id: 'dm1', numero: 'CT-0001', serie: 'CT', modelo: 'clt-experiencia', titulo: 'Contrato de experiência', nomeModelo: 'Contrato de experiência', grupo: 'Contratos de trabalho', tags: ['trabalho'], funcionarioId: 'f07', parte: 'Gabriela Simulada (fictício)', status: 'Rascunho', dataDoc: '2026-12-01', inicio: '2026-12-01', termino: '', campos: {}, clausulas: null, intro: null, historico: [{ s: 'Rascunho', em: '2026-12-01T10:00:00.000Z', por: 'u_DONO' }], criadoEm: '2026-12-01T10:00:00.000Z', criadoPor: 'u_DONO' }];

const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  window.__imprimiu = 0; window.print = () => { window.__imprimiu++; };
  window.__abriu = []; window.open = (u) => { window.__abriu.push(String(u)); return null; };
};
const escritas = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].map(([k, v]) => [k, JSON.stringify(v).length])));
const nb = (s) => String(s).replace(/\s+/g, ' ').trim();
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
/* a folha com a chave tem a classe vdp-papel e, nas células curtas da tabela, o atributo data-vdp-nq (só aparência: número, data e CPF não quebram no papel); fora isso o HTML é o mesmo */
const difere = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `difere em ${i}: «${a.slice(Math.max(0, i - 40), i + 60)}» x «${b.slice(Math.max(0, i - 40), i + 60)}»`; };
const semMarca = (h) => h.replace(' vdp-papel', '').replace(/ data-vdp-nqt="1"/g, '').replace(/ data-vdp-nq=""/g, '');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) + 'T15:30:05-03:00';   // hoje (fuso de Brasília) às 15:30: a semente é montada com datas relativas a hoje, então o relógio do teste acompanha

// ---- abridores dos documentos (os mesmos nas duas páginas) ----
const ABRIDORES = `window.__abrir = {
  holerite: () => { const D = docHolerite(holerite('f01', COMP.mes)); window.__D.holerite = D; verDoc(D, { formato: 'a4' }); },
  vale: () => { const D = JB_DOCL.docRegistro('vales', DATA.vales[0].id); window.__D.vale = D; verDoc(D, { formato: 'a4' }); },
  diaria: () => { const D = JB_DOCL.docRegistro('diarias', DATA.diarias[0].id); window.__D.diaria = D; verDoc(D, { formato: 'a4' }); },
  ferias: () => { const D = JB_DOCL.docRegistro('ferias', DATA.ferias[0].id); window.__D.ferias = D; verDoc(D, { formato: 'a4' }); },
  adv: () => { const D = montarDocAdv(DATA.advertencias[0]); window.__D.adv = D; verDoc(D); },
  rescisao: () => { const D = JB_DOCL.docRegistro('desligamentos', 'pg1'); window.__D.rescisao = D; verDoc(D, { formato: 'a4' }); },
  contrato: () => { const D = montarDoc(MODELO['clt-experiencia'], {}, {}); window.__D.contrato = D; verDoc(D); },
  quinzena: () => { const D = docFichaQz({ funcionarioId: 'f08', nome: 'Hugo Imaginário (fictício)', natureza: 'Pagamento por produção', unidade: 'milheiro', qtd: 2, valorUnidade: 100, variavel: 200, fixoPeriodo: 0, extras: 0, bruto: 200, descontos: 50, liquido: 150 }, COMP.mes, 1, null); window.__D.quinzena = D; verDoc(D); },
  relatorio: (id) => { UIR.id = id; UIR.extra = ''; JBNAV.ir('#/relatorios'); },
  longo: () => { const rows = Array.from({ length: 140 }, (_, i) => ({ a: 'Pessoa de teste número ' + (i + 1) + ' (fictício)', b: 100 + i, c: 'Setor ' + (i % 5), d: i })); UIR.id = 'r1'; exportar('ver', 'teste_longo', [{ k: 'a', l: 'Nome' }, { k: 'b', l: 'Valor', t: 'moeda' }, { k: 'c', l: 'Setor' }, { k: 'd', l: 'Quantidade', t: 'num' }], rows, 'Relatório de teste longo', {}); window.__D.longo = DOC_VER.D; },
  vendas: () => { const D = baseRel('RECIBO DE PAGAMENTO DE VENDA', 'Teste', [['Quantidade', '1']]); D.setor = nomeSetorDoc('vendas'); D.classe = 'comprovante'; D.numero = 'V-1'; D.blocos.push({ tipo: 'tabela', head: ['Item', 'Valor'], body: [['A', 'R$ 1,00']], foot: ['Total', 'R$ 1,00'], dir: [1] }); D.assinaturas = [{ nome: 'Teste', sub: 'Assinatura' }]; window.__D.vendas = D; verDoc(D, { formato: 'a4' }); },
  lenha: () => { const D = baseRel('COMPROVANTE DE ENTREGA DE LENHA', 'Teste', [['Quantidade', '1']]); D.setor = nomeSetorDoc('lenha'); D.classe = 'comprovante'; D.numero = 'L-1'; D.blocos.push({ tipo: 'indicadores', itens: [['Metros', '2'], ['Valor', 'R$ 10,00']] }); D.assinaturas = [{ nome: 'Teste', sub: 'Assinatura' }]; window.__D.lenha = D; verDoc(D, { formato: 'a4' }); },
  financeiro: () => { const D = baseRel('RELATÓRIO DE CONTAS A PAGAR', 'Teste', [['Quantidade', '1']]); D.setor = nomeSetorDoc('financeiro'); D.blocos.push({ tipo: 'tabela', head: ['Conta', 'Valor'], body: [['A', 'R$ 1,00']], foot: ['Total', 'R$ 1,00'], dir: [1] }); window.__D.financeiro = D; verDoc(D, { formato: 'a4' }); },
};
window.__D = {};
window.__assin = (sels) => sels.map((sel) => { const e = document.querySelector(sel); if (!e) return sel + ':-'; const cs = getComputedStyle(e); const ps = []; for (let i = 0; i < cs.length; i++) { const p = cs[i]; ps.push(p + ':' + cs.getPropertyValue(p)); } let s = ps.sort().join(';'); const b = getComputedStyle(e, '::before'); s += '|before:' + b.content + b.height + b.backgroundImage; return sel + ' ' + s; }).join('\\n');`;
const SELS = ['#fvdDoc', '#fvdDoc .fvd-band', '#fvdDoc .fvd-band-tit', '#fvdDoc .fvd-tit', '#fvdDoc .fvd-setor', '#fvdDoc .fvd-meta', '#fvdDoc .fvd-quadro', '#fvdDoc .fvd-rot', '#fvdDoc .fvd-tb th', '#fvdDoc .fvd-tb td', '#fvdDoc .fvd-ind > div', '#fvdDoc .fvd-ass', '#fvdDoc .fvd-rod', '.fv-topo', '.fv-topo .btn', '.fvd-fundo'];

const novaPagina = async (ctx, url, vidro) => {
  const page = await ctx.newPage();
  page.__erros = []; page.on('pageerror', (e) => page.__erros.push(String(e && e.message)));
  await page.clock.install({ time: new Date(T0) }); await page.clock.resume();   // o relógio anda (o programa ignora clique repetido em 0,7 s); as duas páginas são acertadas antes de cada comparação
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3(), docCentral] });
  await page.goto(base + url + '#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  await dormir(1200);
  await page.evaluate(ABRIDORES);
  await page.evaluate((v) => definirVidro(v), vidro); await dormir(900);
  return page;
};
// cada documento é aberto da tela de onde ele sai de verdade (a trilha do visualizador depende disso)
const ORIGEM = { holerite: '#/holerite', vale: '#/vales', diaria: '#/diarias', ferias: '#/feriasctrl', adv: '#/advertencias', rescisao: '#/desligamentos', contrato: '#/central', quinzena: '#/quinzena', longo: '#/relatorios', vendas: '#/painel', lenha: '#/painel', financeiro: '#/painel' };
const abrirDoc = async (page, caso, arg) => { await page.evaluate((h) => { if (location.hash !== h) JBNAV.ir(h); }, ORIGEM[caso] || '#/painel'); await dormir(900); await page.evaluate(([c, a]) => window.__abrir[c](a), [caso, arg]); await dormir(900); };
const abrirRel = async (page, id) => { await page.evaluate((i) => window.__abrir.relatorio(i), id); await dormir(1300); await page.evaluate(() => document.querySelector('[data-x="ver"]').click()); await dormir(1100); await page.evaluate(() => { window.__D['rel_' + UIR.id] = DOC_VER.D; }); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const A = await novaPagina(ctx, '/saida/claude.html', false);   // programa completo, chave desligada (depois ligada)
  const B = await novaPagina(ctx, '/saida/sem5.html', false);     // o mesmo programa SEM o bloco novo (como era antes)
  const ev = (page, f, a) => page.evaluate(f, a);
  const q = (page, s) => page.evaluate((x) => !!document.querySelector(x), s);
  const nomeCaso = { holerite: 'Holerite', vale: 'Comprovante de vale', diaria: 'Comprovante de diária', ferias: 'Comprovante de férias', adv: 'Advertência', rescisao: 'Comprovante de rescisão', contrato: 'Contrato de experiência', quinzena: 'Ficha da quinzena' };
  const CASOS = Object.keys(nomeCaso);

  console.log('\n1. dados fictícios');
  const nomes = await ev(A, () => DATA.funcionarios.map((f) => f.nome));
  ok(nomes.length >= 12 && nomes.every((n) => /\(fictício\)/.test(n)), `os ${nomes.length} funcionários de teste são todos fictícios (sufixo "(fictício)")`);

  console.log('\n2. chave desligada: documento e tela idênticos aos de uma cópia do programa sem o bloco novo');
  const sincronizar = () => Promise.all([A.clock.setSystemTime(new Date(T0)), B.clock.setSystemTime(new Date(T0))]);
  for (const c of CASOS) {
    await sincronizar(); await abrirDoc(A, c); await abrirDoc(B, c);
    const [a, b] = await Promise.all([ev(A, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s), cl: document.body.className }), SELS), ev(B, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s), cl: document.body.className }), SELS)]);
    ok(a.html === b.html && a.estilo === b.estilo && !/vc-dpdoc/.test(a.cl), `${nomeCaso[c]}: HTML e estilos iguais aos de antes`);
  }
  for (const r of ['r7', 'r18', 'r19']) {
    await sincronizar(); await abrirRel(A, r); await abrirRel(B, r);
    const [a, b] = await Promise.all([ev(A, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s), peca: !!document.querySelector('.vdp-lado,.vdp-pi,.vdp-abas') }), SELS), ev(B, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s) }), SELS)]);
    ok(a.html === b.html && a.estilo === b.estilo && !a.peca, `Relatório ${r}: igual ao de antes, sem painel nem abas novas`);
  }

  console.log('\n3. chave ligada: a folha é a mesma, só pintada de outro jeito');
  await ev(A, () => definirVidro(true)); await dormir(1500);
  await ev(B, () => definirVidro(true)); await dormir(1500);
  const guarda = {};
  for (const c of CASOS) {
    // o mesmo objeto D, mostrado com a chave desligada e depois ligada
    await abrirDoc(A, c);
    const off = await ev(A, (c0) => { const D = window.__D[c0]; const json = JSON.stringify(D); definirVidro(false); return new Promise((res) => setTimeout(() => { verDoc(D, c0 === 'adv' || c0 === 'contrato' || c0 === 'quinzena' ? {} : { formato: 'a4' }); setTimeout(() => { const el = document.getElementById('fvdDoc'); res({ html: el.outerHTML, texto: el.textContent.replace(/\s+/g, ' ').trim(), inner: el.innerText.replace(/\s+/g, ' ').trim().toLowerCase(), json }); }, 700); }, 600)); }, c);
    const on = await ev(A, (c0) => { const D = window.__D[c0]; definirVidro(true); return new Promise((res) => setTimeout(() => { verDoc(D, c0 === 'adv' || c0 === 'contrato' || c0 === 'quinzena' ? {} : { formato: 'a4' }); setTimeout(() => { const el = document.getElementById('fvdDoc'); const cl = el.cloneNode(true); cl.querySelectorAll('.vdp-dest,.vdp-dest-sit').forEach((x) => x.remove()); const ex = [...el.querySelectorAll('.vdp-dest,.vdp-dest-sit')]; ex.forEach((x) => { x.style.display = 'none'; }); const inner = el.innerText.replace(/\s+/g, ' ').trim().toLowerCase(); ex.forEach((x) => { x.style.display = ''; }); const o = { html: cl.outerHTML, texto: cl.textContent.replace(/\s+/g, ' ').trim(), inner, json: JSON.stringify(D), papel: el.classList.contains('vdp-papel'), destaque: ex.map((x) => x.innerText.replace(/\s+/g, ' ').trim()), corpo: document.body.classList.contains('vc-dpdoc'), barra: !!document.querySelector('.fv-topo .vdp-pi'), topo: getComputedStyle(el, '::before').content }; res(o); }, 900); }, 600)); }, c);
    guarda[c] = { off, on };
    ok(on.papel && on.corpo && on.barra, `${nomeCaso[c]}: folha pintada (vdp-papel), barra do visualizador e classe do corpo`);
    ok(semMarca(on.html) === off.html, `${nomeCaso[c]}: o HTML da folha é o mesmo (só a classe vdp-papel e os atributos data-vdp-nq a mais)` + (semMarca(on.html) === off.html ? '' : ' · ' + difere(semMarca(on.html), off.html)));
    ok(on.texto === off.texto && on.texto.length > 80, `${nomeCaso[c]}: TEXTO COMPLETO igual com e sem a chave (${on.texto.length} caracteres)`);
    ok(on.inner === off.inner, `${nomeCaso[c]}: o texto como aparece na tela é o mesmo (sem diferença de maiúsculas)`);
    ok(on.json === off.json, `${nomeCaso[c]}: o objeto do documento (D) não muda`);
  }
  // totais do holerite conferidos contra a conta do próprio programa (independente do desenho)
  const hol = await ev(A, () => { const H = holerite('f01', COMP.mes); const el = document.getElementById('fvdDoc'); return { liquido: H.liquido, bruto: H.bruto, desc: H.totalDescontos, texto: el ? el.textContent : '' }; });
  await abrirDoc(A, 'holerite');
  const holTxt = await ev(A, () => document.getElementById('fvdDoc').textContent.replace(/\s+/g, ' '));
  const moeda = async (v) => nb(await ev(A, (x) => fMoeda(x), v));
  ok(holTxt.includes(await moeda(hol.liquido)) && holTxt.includes(await moeda(hol.bruto)) && holTxt.includes(await moeda(hol.desc)), 'holerite: líquido, proventos e descontos da folha aparecem iguais aos da conta do programa');

  // destaque de números (V245): os quadros do desenho só repetem valores que JÁ estão na folha (conferidos contra a conta do programa); só na tela
  const dH = guarda.holerite.on.destaque.join(' | ');
  ok(dH.includes('Proventos ' + await moeda(hol.bruto)) && dH.includes('Descontos ' + await moeda(hol.desc)) && dH.includes('Líquido ' + await moeda(hol.liquido)), `holerite: os quadros Proventos / Descontos / Líquido mostram os números da conta do programa (${dH})`);
  const sitH = await ev(A, () => { const f = folhaDo(COMP.mes); return f ? f.situacao : 'Aberta'; });
  ok(guarda.holerite.on.destaque[0] === sitH, `holerite: o selo mostra a situação da folha do mês ("${sitH}")`);
  ok(CASOS.filter((c) => c !== 'holerite').every((c) => guarda[c].on.destaque.length === 0), 'os outros documentos (vale, diária, férias, advertência, rescisão, contrato, quinzena) não ganham quadro nenhum');
  const rec = await ev(A, () => { definirVidro(true); const todos = itensFolha(COMP.mes, {}); const i = todos.find((x) => x.diasTrab > 0) || todos[0]; verDoc(docRecibo(i, COMP.mes, null), { formato: 'a4' }); return { total: fMoeda(i.total), dias: i.diasTrab, diarias: fMoeda(i.diarias), temDiarias: !!i.diarias }; });
  await dormir(1500);
  const dR = await ev(A, () => [...document.querySelectorAll('#fvdDoc .vdp-dest')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()).join('|'));
  ok(dR.includes('A receber ' + nb(rec.total)) && (!rec.dias || !rec.temDiarias || (dR.includes('Dias ' + rec.dias) && dR.includes('Diárias ' + nb(rec.diarias)))), `recibo: quadros Dias / Diárias / A receber com os números do recibo (${dR})`);
  await A.emulateMedia({ media: 'print' });
  const dImp = await ev(A, () => { const f = document.getElementById('fvdDoc'); const c = f.cloneNode(true); c.removeAttribute('id'); const box = document.createElement('div'); box.id = 'printDoc'; box.style.display = 'block'; box.appendChild(c); document.body.appendChild(box); const r = [...box.querySelectorAll('.vdp-dest,.vdp-dest-sit')].map((x) => getComputedStyle(x).display); box.remove(); return r; });
  await A.emulateMedia({ media: null });
  ok(dImp.length >= 1 && dImp.every((d) => d === 'none'), 'na impressão os quadros de destaque somem (o papel é o documento de sempre)');

  console.log('\n4. relatórios: Ponto e horas extras, Produção por funcionário, Vales e adiantamentos');
  const REL = {};
  for (const id of ['r7', 'r18', 'r19']) {
    await ev(A, () => definirVidro(false)); await dormir(700);
    await abrirRel(A, id);
    const off = await ev(A, () => { const el = document.getElementById('fvdDoc'); return { html: el.outerHTML, texto: el.textContent.replace(/\s+/g, ' ').trim(), json: JSON.stringify(DOC_VER.D) }; });
    await ev(A, () => definirVidro(true)); await dormir(1500);
    const on = await ev(A, () => { const D = DOC_VER && DOC_VER.D; verDoc(D); return new Promise((res) => setTimeout(() => { const el = document.getElementById('fvdDoc'); res({ html: el.outerHTML, texto: el.textContent.replace(/\s+/g, ' ').trim(), json: JSON.stringify(D), papel: el.classList.contains('vdp-papel'), lado: !!document.querySelector('.vdp-lado') }); }, 900)); });
    REL[id] = { off, on };
    ok(on.papel && semMarca(on.html) === off.html && on.texto === off.texto && on.json === off.json, `${id}: mesma folha e mesmo texto (${on.texto.length} caracteres), só o desenho muda`);
  }

  console.log('\n5. o papel (impressão pelo navegador): mesma folha A4, mesmo texto, nunca mais páginas');
  const paginas = async (page, caso, modo) => {
    await ev(page, (m) => definirVidro(m), modo === 'on'); await dormir(1200);
    await ev(page, (c) => { const D = window.__D[c]; verDoc(D, { formato: 'a4' }); }, caso); await dormir(1000);
    await ev(page, () => { const src = document.getElementById('fvdDoc'); const box = document.createElement('div'); box.id = 'printDoc'; const cp = src.cloneNode(true); cp.removeAttribute('id'); box.appendChild(cp); box.classList.add('folha'); if (src.classList.contains('paisagem')) box.classList.add('paisagem'); document.body.appendChild(box); document.body.classList.add('imprime-doc'); });
    const dados = await ev(page, () => ({ texto: (() => { const c = document.querySelector('#printDoc .fvd').cloneNode(true); c.querySelectorAll('.vdp-dest,.vdp-dest-sit').forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); })(), larg: document.querySelector('#printDoc .fvd').getBoundingClientRect().width }));
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const n = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const mb = /\/MediaBox\s*\[\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\]/.exec(pdf.toString('latin1'));
    const a4 = !!mb && Math.abs(+mb[1] - 595) < 3 && Math.abs(+mb[2] - 842) < 3;
    await ev(page, () => { document.getElementById('printDoc').remove(); document.body.classList.remove('imprime-doc'); });
    return { n, texto: dados.texto, a4 };
  };
  await abrirDoc(A, 'longo');
  for (const c of ['holerite', 'vale', 'adv', 'rescisao', 'contrato', 'longo']) {
    if (c !== 'longo') await abrirDoc(A, c);
    const off = await paginas(A, c, 'off'), on = await paginas(A, c, 'on');
    ok(on.texto === off.texto, `${c}: o texto que vai para o papel é o mesmo`);
    ok(on.a4 && off.a4, `${c}: a folha continua A4`);
    ok(on.n <= off.n && on.n >= 1, `${c}: ${on.n} página(s) com a chave, ${off.n} sem (nunca mais páginas)`);
  }
  await ev(A, () => definirVidro(true)); await dormir(1200);

  console.log('\n6. documentos de outros setores: iguais com o bloco novo e sem ele');
  await ev(B, () => definirVidro(true)); await dormir(800);
  for (const c of ['vendas', 'lenha', 'financeiro']) {
    for (const modo of [true, false]) {
      await ev(A, (m) => definirVidro(m), modo); await ev(B, (m) => definirVidro(m), modo); await dormir(1100);
      await sincronizar(); await abrirDoc(A, c); await abrirDoc(B, c);
      const [a, b] = await Promise.all([ev(A, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s), cl: document.body.className }), SELS), ev(B, (s) => ({ html: document.getElementById('fvdDoc').outerHTML, estilo: window.__assin(s), cl: document.body.className }), SELS)]);
      ok(a.html === b.html && a.estilo === b.estilo && !/vc-dpdoc/.test(a.cl) && !a.html.includes('vdp-papel'), `${c} (${modo ? 'com' : 'sem'} a chave): HTML, estilos e tela iguais aos de uma cópia sem o bloco novo`);
    }
  }
  await ev(A, () => definirVidro(true)); await ev(B, () => definirVidro(true)); await dormir(1200);
  // o mesmo documento do DP com a chave ligada não é igual ao de antes (o desenho mudou): prova de que a comparação enxerga a mudança
  await sincronizar(); await abrirDoc(A, 'holerite'); await abrirDoc(B, 'holerite');
  const [ha, hb] = await Promise.all([ev(A, (s) => window.__assin(s), SELS), ev(B, (s) => window.__assin(s), SELS)]);
  ok(ha !== hb, 'controle: com a chave ligada o holerite do DP é diferente do de uma cópia sem o bloco (a comparação enxerga o desenho novo)');

  console.log('\n7. a barra do visualizador: cada controle faz o que promete');
  await abrirDoc(A, 'holerite');
  const barra = await ev(A, () => ({ icone: !!document.querySelector('.fv-topo .vdp-pi svg'), titulo: document.querySelector('.fv-topo .dc-tt b').textContent, migas: [...document.querySelectorAll('.vdp-mig a')].map((a) => a.textContent), abas: [...document.querySelectorAll('.vdp-abas button:not([data-vdp-ab="zap"])')].map((b) => b.textContent), zap: !!document.querySelector('.vdp-abas button[data-vdp-ab="zap"]'), passos: document.querySelectorAll('[data-passo]').length, fluxo: getComputedStyle(document.querySelector('.dc-fluxo')).display, ids: ['dxImp', 'dxPdf', 'dxWord', 'dxShare'].map((i) => !!document.getElementById(i)), pdf: document.getElementById('dxPdf').innerText.trim(), aria: document.getElementById('dxPdf').getAttribute('aria-label'), word: document.getElementById('dxWord').innerText.trim() }));
  ok(barra.icone && /Holerite|Recibo de pagamento/i.test(barra.titulo), `quadrado com ícone e título ("${barra.titulo}")`);
  ok(barra.migas[0] === 'Setor Pessoal' && barra.migas.length >= 2, `trilha: ${barra.migas.join(' › ')}`);
  /* V262 (p. 297) acrescentou no holerite a aba "Enviar a todos (N)" pelo WhatsApp; as três de sempre continuam (V264 ajustou este teste, que ficou para trás) */
  ok(barra.abas.join('|') === 'Folha A4|PDF|Word' && barra.zap, 'abas: Folha A4, PDF, Word (+ Enviar a todos, V262)');
  ok(barra.passos === 5 && barra.fluxo === 'none' && barra.ids.every(Boolean), 'o passo a passo de sempre continua no documento (5 passos, só escondido) e os 4 botões de sempre existem');
  ok(barra.pdf === 'PDF' && /Exportar PDF/.test(barra.aria) && barra.word === 'Word', 'botões com o nome curto do desenho; o nome de sempre fica no aria-label');
  // PDF e Word: as MESMAS funções dos botões de sempre
  await ev(A, () => { window.__ch = []; window.emitirPdfDoc = async (D) => { window.__ch.push(['pdf', D === DOC_VER.D]); return true; }; window.baixarWordDoc = async (D) => { window.__ch.push(['word', D === DOC_VER.D]); return true; }; });
  await A.click('.vdp-abas [data-vdp-ab="pdf"]'); await A.click('.vdp-abas [data-vdp-ab="word"]'); await dormir(900);
  await A.click('#dxPdf'); await dormir(300);
  ok(JSON.stringify(await ev(A, () => window.__ch)) === JSON.stringify([['pdf', true], ['word', true], ['pdf', true]]), 'as abas PDF e Word chamam a mesma geração do botão de sempre, com o mesmo documento');
  // trilha
  await A.click('.vdp-mig a[data-vdp-cr="ini"]'); await dormir(700);
  ok(await ev(A, () => location.hash === '#/painel'), 'trilha: "Setor Pessoal" volta ao início');
  await abrirDoc(A, 'holerite');
  const area = await ev(A, () => { const a = msAreaDe(DOC_VER.origem); return a ? { g: a.g, rota: '#/' + msVis(a)[0].m } : null; });
  if (area) { await A.click('.vdp-mig a[data-vdp-cr="area"]'); await dormir(900); ok(await ev(A, (r) => lerRota().mod === r.slice(2) || location.hash.startsWith(r), area.rota), `trilha: "${area.g}" abre a primeira tela da área (${area.rota})`); }
  else ok(true, 'trilha: documento aberto sem área (só "Setor Pessoal")');
  await abrirDoc(A, 'holerite');
  const voltar = await ev(A, () => DOC_VER.voltar);
  await A.click('.fv-topo > a.btn'); await dormir(700);
  ok(await ev(A, (v) => location.hash === v, voltar), `"Voltar" de sempre continua levando à tela de origem (${voltar})`);
  // cupom (documento de lançamento)
  await ev(A, () => { try { localStorage.removeItem('jb_fmt_doc_comprovante'); } catch (e) {} });
  await ev(A, () => { const D = JB_DOCL.docRegistro('vales', DATA.vales[0].id); window.__D.vale = D; verDoc(D); }); await dormir(1000);
  const cup = await ev(A, () => ({ abas: [...document.querySelectorAll('.fv-topo .dx-fmt button')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')), dentro: !!document.querySelector('.fv-topo .dx-fmt'), cupom: !!document.querySelector('.cupom'), papel: !!document.querySelector('#fvdDoc.vdp-papel') }));
  ok(cup.dentro && cup.cupom && cup.abas.join('|') === 'Cupom 80 mm*|Cupom 58 mm|Folha A4', `documento de lançamento: abas de formato de sempre dentro da barra (${cup.abas.join(' | ')})`);
  await A.click('.fv-topo .dx-fmt [data-fmt="c58"]'); await dormir(700);
  ok(await ev(A, () => !!document.querySelector('.cupom.w58') && !!document.querySelector('.fv-topo .dx-fmt')), 'Cupom 58 mm troca o cupom de verdade e a aba continua na barra');
  await A.click('.fv-topo .dx-fmt [data-fmt="a4"]'); await dormir(800);
  ok(await ev(A, () => !!document.querySelector('#fvdDoc.vdp-papel') && !document.querySelector('.cupom')), 'Folha A4 mostra a folha pintada');
  await ev(A, () => { try { localStorage.removeItem('jb_fmt_doc_comprovante'); } catch (e) {} });
  const cupomTxt = await ev(A, () => { const D = window.__D.vale; verDoc(D, { formato: 'c80' }); return new Promise((res) => setTimeout(() => res(document.querySelector('.cupom').textContent.replace(/\s+/g, ' ')), 800)); });
  await ev(A, () => definirVidro(false)); await dormir(900);
  const cupomOff = await ev(A, () => { const D = window.__D.vale; verDoc(D, { formato: 'c80' }); return new Promise((res) => setTimeout(() => res(document.querySelector('.cupom').textContent.replace(/\s+/g, ' ')), 800)); });
  ok(cupomTxt === cupomOff && cupomTxt.length > 60, 'cupom 80 mm: texto igual com e sem a chave');
  await ev(A, () => definirVidro(true)); await dormir(1000);

  console.log('\n8. relatório visto pelo Visualizar: painel "Como sai este relatório", Excel e CSV');
  await abrirRel(A, 'r7');
  const per = await ev(A, () => ({ ini: UIR.ini, fim: UIR.fim }));
  const dmy = (iso) => iso.split('-').reverse().join('/');
  const lado = await ev(A, () => ({ tit: (document.querySelector('.vdp-lado h3') || {}).textContent, per: (document.querySelector('.vdp-lado .vdp-lp b') || {}).textContent, chips: [...document.querySelectorAll('.vdp-lado .vdp-chips button')].map((b) => [b.textContent, b.classList.contains('on'), b.dataset.vdpRel]), abas: [...document.querySelectorAll('.vdp-abas button')].map((b) => b.textContent), grade: getComputedStyle(document.querySelector('.vdp-corpo')).display }));
  ok(lado.tit === 'Como sai este relatório' && lado.grade === 'grid', 'painel lateral ao lado da folha');
  ok(lado.per === dmy(per.ini) + ' a ' + dmy(per.fim), `período do painel = o período do filtro (${lado.per})`);
  ok(lado.chips[0][1] && lado.chips[0][2] === 'r7' && lado.chips.length >= 4 && new Set(lado.chips.map((c) => c[2])).size === lado.chips.length, `relatório de agora em destaque e ${lado.chips.length - 1} outros do setor, sem repetir`);
  ok(lado.abas.join('|') === 'Folha A4|PDF|Word|Excel|CSV', 'abas do relatório: Folha A4, PDF, Word, Excel, CSV');
  // Excel e CSV: o MESMO arquivo que o botão da tela de relatórios gera
  await ev(A, () => { window.__arq = []; window.salvarArquivo = async (nome, blob) => { window.__arq.push([nome, await blob.text()]); return true; }; });
  await A.click('.vdp-abas [data-vdp-ab="csv"]'); await dormir(600);
  const viaAba = await ev(A, () => window.__arq.slice());
  await ev(A, () => { window.__arq = []; });
  await ev(A, () => { UIR.id = 'r7'; JBNAV.ir('#/relatorios'); }); await dormir(1500);
  await ev(A, () => document.querySelector('[data-x="csv"]').click()); await dormir(700);
  const viaTela = await ev(A, () => window.__arq.slice());
  ok(viaAba.length === 1 && viaTela.length === 1 && viaAba[0][0] === viaTela[0][0] && viaAba[0][1] === viaTela[0][1] && viaAba[0][1].length > 60, `aba CSV gera o mesmo arquivo do botão CSV da tela (${viaAba[0] && viaAba[0][0]}, ${viaAba[0] && viaAba[0][1].length} caracteres)`);
  await abrirRel(A, 'r7');
  await ev(A, () => { window.__arq = []; });
  await A.click('.vdp-abas [data-vdp-ab="xlsx"]'); await dormir(700);
  ok((await ev(A, () => window.__arq.length)) === 1, 'aba Excel gera um arquivo (sem a biblioteca de Excel offline, sai em CSV, como o botão de sempre)');
  // outro relatório do painel abre o visualizador dele
  await A.click('.vdp-lado .vdp-chips button[data-vdp-rel="r1"]'); await dormir(2400);
  const r1 = await ev(A, () => ({ hash: location.hash, tit: (document.querySelector('#fvdDoc .fvd-tit') || {}).textContent, on: (document.querySelector('.vdp-lado .vdp-chips button.on') || {}).dataset && document.querySelector('.vdp-lado .vdp-chips button.on').dataset.vdpRel }));
  ok(r1.hash === '#/documento' && /RELAÇÃO COMPLETA DOS FUNCIONÁRIOS/i.test(r1.tit) && r1.on === 'r1', `o botão "Relação de funcionários" do painel abre aquele relatório no visualizador (${r1.tit})`);
  await abrirRel(A, 'r18');
  const chips18 = await ev(A, () => [...document.querySelectorAll('.vdp-lado .vdp-chips button')].map((b) => b.dataset.vdpRel));
  ok(chips18.includes('r7') && chips18.includes('r19') && /Produção/i.test(await ev(A, () => document.querySelector('#fvdDoc .fvd-tit').textContent)), 'Produção por funcionário: painel com os relatórios parentes (Ponto, Vales, Folha)');
  await A.click('.vdp-lado .vdp-chips button[data-vdp-rel="r19"]'); await dormir(2400);
  const r19 = await ev(A, () => ({ hash: location.hash, tit: (document.querySelector('#fvdDoc .fvd-tit') || {}).textContent }));
  ok(r19.hash === '#/documento' && /VALES E ADIANTAMENTOS/i.test(r19.tit), `o botão "Vales" do painel abre o relatório de vales no visualizador (${r19.tit})`);

  console.log('\n9. comprovante de marcação de ponto: a janela do ponto facial ganha o documento (cupom 80/58 e A4)');
  await ev(A, () => JBNAV.ir('#/pontoGestao/historico')); await dormir(1800);
  await ev(A, () => document.querySelector('[data-a="comprovante"]').click()); await dormir(900);
  const modal = await ev(A, () => ({ botoes: [...document.querySelectorAll('body>.veu .modal .acoes button')].map((b) => b.textContent.trim()), pares: [...document.querySelectorAll('body>.veu .modal dl.pg-comp>dt')].map((dt) => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]) }));
  ok(modal.botoes.includes('Cupom e folha A4') && modal.botoes.some((b) => /Imprimir/.test(b)) && modal.botoes.includes('Fechar'), `a janela de sempre (Imprimir, Fechar) ganha "Cupom e folha A4": ${modal.botoes.join(' | ')}`);
  await A.click('[data-vdp-doc]'); await dormir(1600);
  const dm = await ev(A, () => ({ hash: location.hash, cupom: !!document.querySelector('.cupom'), texto: (document.querySelector('.cupom') || document.getElementById('fvdDoc')).textContent.replace(/\s+/g, ' '), tit: document.querySelector('.fv-topo .dc-tt b').textContent }));
  ok(dm.hash === '#/documento' && dm.cupom && /Comprovante de marcação de ponto/i.test(dm.tit + ' ' + dm.texto), 'abre o visualizador, no cupom, com o título do comprovante');
  const semEmpresa = modal.pares.filter(([a, b]) => !/^(Empregador|Contratante)$/.test(a) && b !== '—'); // a empresa já está no alto do cupom e o cupom de sempre não imprime linha sem valor
  ok(semEmpresa.every(([a, b]) => dm.texto.includes(a) && dm.texto.includes(b)), `as ${semEmpresa.length} linhas da janela (rótulo e valor) estão no cupom`);
  await ev(A, () => { const D = DOC_VER.D; verDoc(D, { formato: 'a4' }); }); await dormir(900);
  const a4 = await ev(A, () => ({ txt: document.getElementById('fvdDoc').textContent.replace(/\s+/g, ' '), papel: document.getElementById('fvdDoc').classList.contains('vdp-papel') }));
  ok(a4.papel && modal.pares.every(([a, b]) => a4.txt.includes(a) && a4.txt.includes(b)), 'a folha A4 do comprovante tem as mesmas linhas e a pintura do desenho');
  // sem a chave nada disso aparece
  await ev(A, () => definirVidro(false)); await dormir(900);
  await ev(A, () => JBNAV.ir('#/pontoGestao/historico')); await dormir(1800);
  await ev(A, () => document.querySelector('[data-a="comprovante"]').click()); await dormir(800);
  ok(!(await q(A, '[data-vdp-doc]')) && (await q(A, 'body>.veu .modal')), 'sem a chave a janela é a de sempre (sem o botão novo)');
  await ev(A, () => document.querySelector('body>.veu').remove());
  await ev(A, () => definirVidro(true)); await dormir(1000);

  console.log('\n10. tela do contrato da central (#/doc/ID)');
  await ev(A, () => JBNAV.ir('#/doc/dm1')); await dormir(1800);
  const ct = await ev(A, () => ({ folha: !!document.querySelector('#fvdDoc.vdp-papel'), barra: !!document.querySelector('.fv-topo .vdp-pi'), abas: [...document.querySelectorAll('.vdp-abas button')].map((b) => b.textContent).join('|'), pdf: (document.getElementById('dvPdf') || {}).innerText, word: (document.getElementById('dvBaixar') || {}).innerText, mais: !!document.getElementById('dvMais'), hist: !!document.querySelector('.dc-hist') }));
  ok(ct.folha && ct.barra && ct.abas === 'Folha A4|PDF|Word', 'contrato da central: folha pintada, barra e abas');
  ok(/PDF/.test(ct.pdf) && ct.word === 'Word' && ct.mais && ct.hist, 'botões, menu "Mais" e histórico do documento continuam');
  await ev(A, () => { window.__ch = []; window.baixarWordDoc = async () => { window.__ch.push('word'); return true; }; window.baixarPdfDoc = async () => { window.__ch.push('pdf'); return true; }; });
  await A.click('.vdp-abas [data-vdp-ab="word"]'); await A.click('.vdp-abas [data-vdp-ab="pdf"]'); await dormir(300);
  ok(JSON.stringify(await ev(A, () => window.__ch)) === JSON.stringify(['word', 'pdf']), 'as abas Word e PDF chamam os botões de sempre do contrato');

  console.log('\n11. nada é gravado, celular e desempenho');
  const esc2 = await escritas(A);
  await abrirDoc(A, 'holerite'); await abrirDoc(A, 'adv'); await abrirRel(A, 'r19');
  ok((await escritas(A)) === esc2, 'abrir documentos e relatórios não grava nada no banco');
  await abrirDoc(A, 'holerite');
  const c0 = await ev(A, () => JB_VIDRO_DP5.contagem()); await dormir(3000); const c1 = await ev(A, () => JB_VIDRO_DP5.contagem());
  ok(c1.vestir === c0.vestir, `com a tela parada o observador não roda (${c0.vestir} → ${c1.vestir} execuções em 3 s)`);
  ok(c1.ms < 40, `cada vestir custa poucos milissegundos (último: ${c1.ms} ms)`);
  await A.setViewportSize({ width: 390, height: 800 }); await dormir(500);
  const semLat = [];
  for (const [c, arg] of [['holerite'], ['vale'], ['adv'], ['rescisao'], ['contrato'], ['longo']]) { await abrirDoc(A, c, arg); const w = await ev(A, () => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, doc: document.getElementById('fvdDoc').getBoundingClientRect().right })); if (w.sw > w.iw + 1 || w.doc > w.iw + 1) semLat.push(c + ' ' + w.sw + '/' + w.iw); }
  await abrirRel(A, 'r7'); { const w = await ev(A, () => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, lado: document.querySelector('.vdp-lado').getBoundingClientRect().right })); if (w.sw > w.iw + 1 || w.lado > w.iw + 1) semLat.push('r7 ' + w.sw + '/' + w.iw); }
  ok(semLat.length === 0, 'no celular (390 px) nenhum documento nem o painel do relatório tem rolagem lateral' + (semLat.length ? ': ' + semLat.join(', ') : ''));
  await A.setViewportSize({ width: 1280, height: 800 }); await dormir(400);

  console.log('\n12. chave desligada com o documento aberto');
  await abrirDoc(A, 'holerite');
  await ev(A, () => definirVidro(false)); await dormir(1500);
  ok(await ev(A, () => !document.body.classList.contains('vc-dpdoc') && !document.querySelector('.vdp-pi,.vdp-abas,.vdp-lado,.vdp-papel,.vdp-mig')), 'ao desligar a chave a tela volta ao de sempre, sem peça nova');
  ok(await ev(A, () => !!document.querySelector('.dc-fluxo') && getComputedStyle(document.querySelector('.dc-fluxo')).display !== 'none'), 'e o passo a passo de sempre volta a aparecer');
  ok(A.__erros.length === 0 && B.__erros.length === 0, 'nenhum erro de página' + (A.__erros[0] ? ': ' + A.__erros[0] : ''));
  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
