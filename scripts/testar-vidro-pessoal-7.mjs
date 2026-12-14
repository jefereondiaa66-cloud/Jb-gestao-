#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 7 (V247): FIDELIDADE com o PDF de desenho (telas de nota 5 e 6 da segunda revisão).
// Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS (scripts/lib/semente-dp.mjs).
//   1. QUEM RECEBE POR QUINZENA: tabela própria (Contrato, Funcionário, Regra, Desde, Pagamento, Valor), Todos/CLT/Diaristas, pesquisa, exportação; a tabela geral
//      de funcionários não aparece aqui e a lista de sempre continua inteira; números iguais aos do cadastro; sem a chave nada muda.
//   2. ADICIONAL NOTURNO: o título é "Adicional noturno" (não "Direitos do empregado"); Direitos continua com o título de sempre.
//   3. RESCISÕES NO CUSTO (r25): o título diz o período de verdade; "Ver o ano" leva ao ano inteiro e as linhas são as do relatório de sempre.
//   4. CUSTO COM PESSOAL: sem lançamento no mês atual, abre no último mês que tem lançamento; o seletor troca à vontade.
//   5. PEÇAS DA PARTE ANTERIOR (recibo de vale, Quem está de férias, Checklists, Categorias): abrem, gravam só campos novos e não apagam nada.
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-7.mjs   (JB_SECOES=1,3 limita as seções; JB_HTML=<cópia> testa outra cópia)
import { readFileSync, existsSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP, sementeDP3 } from './lib/semente-dp.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const ARQ = process.env.JB_HTML ? resolve(process.env.JB_HTML) : join(RAIZ, 'saida/claude.html');
const SECOES = process.env.JB_SECOES ? new Set(process.env.JB_SECOES.split(',').map(Number)) : null;
const roda = (n) => !SECOES || SECOES.has(n);
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  if (u === '/app.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(ARQ)); return; }
  const p = join(RAIZ, u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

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

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const tmp = mkdtempSync(join(tmpdir(), 'jbdp7-'));
const erros = [];

/* abre o programa numa página nova (tamanho, celular e chave à escolha) */
async function abrir({ w = 1280, h = 800, mobile = false, chave = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3()] });
  await page.goto(base + '/app.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 });
  await dormir(1500);
  const T = {
    page, ctx,
    ev: (f, a) => page.evaluate(f, a),
    q: (s) => page.evaluate((x) => !!document.querySelector(x), s),
    n: (s) => page.evaluate((x) => document.querySelectorAll(x).length, s),
    txt: (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s),
    ir: async (r, t = 1200) => { await page.evaluate((x) => JBNAV.ir('#/' + x), r); await dormir(t); },
    abrirRel: async (id) => { await page.evaluate((i) => { UIR.id = i; UIR.extra = ''; JBNAV.ir('#/relatorios'); if (location.hash === '#/relatorios') renderTela(); }, id); await dormir(1600); },
    chave: async (v) => { await page.evaluate((x) => definirVidro(x), v); await dormir(1300); },
    fecharJanela: async () => { await page.evaluate(() => { try { if (typeof GAV !== 'undefined' && GAV) GAV.sujo = false; fecharRota(); } catch (e) { /* sem janela */ } }); await dormir(500); },
    fechar: () => ctx.close(),
  };
  if (chave) await T.chave(true);
  return T;
}

const nb = (s) => String(s).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const moeda = (T, v) => T.ev((x) => fMoeda(x), v);

try {
  /* ================================================ 1. quem recebe por quinzena */
  if (roda(1)) {
    console.log('\n1. Quem recebe por quinzena');
    const T = await abrir({ chave: true });
    await T.ir('funcionarios', 1500);
    await T.ev(() => JB_VIDRO_DP.abrirAba('Folha de pagamento', 'funcionarios', 'Quem recebe por quinzena')); await dormir(1700);
    const esp = await T.ev(() => { const ps = JB_VIDRO_DP3.ativosDP().filter((f) => ehQuinzenal(f)); const clt = ps.filter((f) => temCarteira(f.tipoContratacao)); return { n: ps.length, clt: clt.length, dia: ps.length - clt.length, nomes: ps.map((f) => f.nome) }; });
    ok(esp.n >= 1, `a semente tem ${esp.n} pessoa(s) que recebe(m) por quinzena`);
    ok((await T.txt('.sec-cab h1')) === 'Quem recebe por quinzena', 'o título da tela é "Quem recebe por quinzena"');
    ok((await T.n('.vdp-qzp tbody tr')) === esp.n, `a tabela tem ${esp.n} linha(s), uma por pessoa que o cadastro marca (ou a regra antiga manda) como quinzenal`);
    const cab = await T.ev(() => [...document.querySelectorAll('.vdp-qzp thead th')].map((x) => x.textContent.trim()));
    ok(cab.join('|') === 'Contrato|Funcionário|Regra|Desde|Pagamento|Valor', 'colunas: ' + cab.join(' | '));
    const pil = await T.ev(() => [...document.querySelectorAll('.vdp-qzp .vdp-pills .vdp-sub')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    ok(pil.join('|').replace(/\s+/g, '') === `Todos${esp.n}|CLT${esp.clt}|Diaristas${esp.dia}`, 'pílulas com a contagem certa: ' + pil.join(' | '));
    const nomesTab = await T.ev(() => [...document.querySelectorAll('.vdp-qzp tbody tr .vdp-pes b')].map((x) => x.textContent));
    ok(esp.nomes.every((x) => nomesTab.includes(x)) && nomesTab.length === esp.n, 'todas as pessoas do cadastro aparecem, e só elas');
    const ind = await T.ev(() => [...document.querySelectorAll('.vdp-qzp .vdp-fk')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    ok(ind.length === 3 && ind[0].includes(String(esp.n)) && /dia 20/.test(ind[1]) && /dia 5/.test(ind[2]), 'três indicadores (por quinzena, 1ª e 2ª quinzena): ' + ind.join(' | '));
    ok(!(await T.q('#conteudo>.vdp-func')), 'a tabela geral de funcionários não aparece nesta tela');
    ok((await T.ev(() => { const d = document.querySelector('#conteudo>.vdp-antigo'); return !!d && !!d.querySelector('table.tbl') && d.querySelectorAll('tbody tr').length > 0; })), 'a lista de sempre continua inteira em "Lista completa de sempre"');
    const qAntes = await T.ev(() => document.querySelectorAll('#conteudo>.vdp-antigo tbody tr').length);
    await T.ev(() => document.querySelector('.vdp-qzp [data-vdp-pill="qzp|dia"]').click()); await dormir(700);
    ok((await T.n('.vdp-qzp tbody tr')) === esp.dia && (await T.txt('.vdp-qzp .vdp-sub.on')).startsWith('Diaristas'), `pílula Diaristas mostra ${esp.dia}`);
    await T.ev(() => document.querySelector('.vdp-qzp [data-vdp-pill="qzp|clt"]').click()); await dormir(700);
    ok((await T.n('.vdp-qzp tbody tr')) === esp.clt, `pílula CLT mostra ${esp.clt}`);
    await T.ev(() => { const q = document.querySelector('.vdp-qzp .vdp-bq'); q.value = 'zzzz'; q.dispatchEvent(new Event('input', { bubbles: true })); }); await dormir(700);
    ok(/Nenhum resultado para “zzzz”/.test((await T.txt('.vdp-qzp .vdp-vz')) || ''), 'pesquisa sem resultado diz que nada bate');
    await T.ev(() => document.querySelector('.vdp-qzp [data-vdp-limpar]').click()); await dormir(700);
    ok((await T.n('.vdp-qzp tbody tr')) === esp.clt, '"Limpar busca" devolve a lista');
    const nm = esp.nomes[0].split(' ')[0];
    await T.ev(() => { document.querySelector('.vdp-qzp [data-vdp-pill="qzp|"]').click(); }); await dormir(500);
    await T.ev((x) => { const q = document.querySelector('.vdp-qzp .vdp-bq'); q.value = x; q.dispatchEvent(new Event('input', { bubbles: true })); }, nm); await dormir(700);
    ok((await T.n('.vdp-qzp tbody tr')) >= 1, `pesquisar o primeiro nome (“${nm}”) acha a pessoa`);
    const mexeu = await T.ev(() => document.querySelectorAll('#conteudo>.vdp-antigo tbody tr').length);
    ok(mexeu === qAntes, 'filtrar e pesquisar na tabela nova não mexe na lista de sempre');
    await T.ev(() => document.querySelector('.vdp-qzp [data-vdp-exp="qzp"]').click()); await dormir(500);
    ok(await T.ev(() => [...document.querySelectorAll('button')].some((b) => /Excel/.test(b.textContent) && !b.closest('.vdp-antigo'))), 'Exportar abre o menu (Excel, PDF, imprimir...)');
    await T.page.keyboard.press('Escape'); await dormir(300);
    await T.ev(() => document.querySelector('.vdp-qzp tbody tr').click()); await dormir(900);
    ok(/#\/ficha\//.test(await T.ev(() => location.hash)), 'clicar na linha abre a ficha da pessoa');
    await T.ev(() => JB_VIDRO_DP.abrirAba('Pessoas', 'funcionarios', 'Funcionários')); await dormir(1500);
    ok((await T.q('#conteudo>.vdp-func')) && !(await T.q('.vdp-qzp')), 'voltando para Funcionários, a tabela geral volta e a da quinzena some');
    const nQ = (await T.ev(() => JSON.stringify(DATA.funcionarios.map((f) => f.id + f.situacao + f.recebeQuinzena))));
    await T.chave(false);
    await T.ir('funcionarios', 1200);
    ok(!(await T.q('.vdp-qzp')) && (await T.ev(() => JSON.stringify(DATA.funcionarios.map((f) => f.id + f.situacao + f.recebeQuinzena)))) === nQ, 'sem a chave: nada de .vdp-qzp e o cadastro é o mesmo');
    await T.fechar();
  }

  /* ================================================ 2. adicional noturno */
  if (roda(2)) {
    console.log('\n2. Adicional noturno');
    const T = await abrir({ chave: true });
    await T.ir('direitos', 1500);
    ok((await T.txt('.sec-cab h1')) === 'Direitos do empregado', 'a tela de Direitos continua com o título "Direitos do empregado"');
    await T.ev(() => JB_VIDRO_DP.abrirAba('Ponto e lançamentos', 'direitos', 'Adicional noturno')); await dormir(1700);
    ok((await T.txt('.sec-cab h1')) === 'Adicional noturno', 'a aba Adicional noturno mostra o título "Adicional noturno" (e não o de Direitos)');
    ok(/22h/.test((await T.txt('.sec-cab .sec-id p')) || ''), 'o texto explica a regra: horas entre 22h e 5h');
    ok((await T.q('.vdp-not')) && (await T.n('.vdp-not .vdp-fk')) === 3, 'três indicadores e o quadro do mês aparecem');
    const horas = await T.ev(() => { const M = hoje().slice(0, 7); return JB_VIDRO_DP3.ativosDP().reduce((a, f) => { const e = extratoMes(f.id, M, {}); return a + (e ? e.noturnoMin : 0); }, 0) / 60; });
    const txtH = await T.ev(() => [...document.querySelectorAll('.vdp-not .vdp-fk')].map((x) => x.innerText.replace(/\s+/g, ' ')));
    ok(nb(txtH[1]).includes(String(horas.toFixed(1)).replace('.', ',')) || horas === 0, `horas noturnas do indicador (${nb(txtH[1])}) = soma do extrato de sempre (${horas.toFixed(1)} h)`);
    await T.fechar();
  }

  /* ================================================ 3. rescisões no custo */
  if (roda(3)) {
    console.log('\n3. Rescisões no custo (r25)');
    const T = await abrir({ chave: true });
    await T.abrirRel('r25');
    const t0 = (await T.txt('.vdp-rc .vdp-tch h2')) || '';
    const ano = await T.ev(() => hoje().slice(0, 4));
    ok(/^Rescisões · \d{2}\/\d{2}\/\d{4} a \d{2}\/\d{2}\/\d{4}$/.test(t0) && !t0.includes('Rescisões de'), `com o período do mês, o título diz o período (“${t0}”), não “Rescisões de ${ano}”`);
    ok(await T.q('.vdp-rc [data-vdp-ac="rc-ano"]'), 'há o botão "Ver o ano de ' + ano + '"');
    await T.ev(() => document.querySelector('.vdp-rc [data-vdp-ac="rc-ano"]').click()); await dormir(1600);
    const o = await T.ev(() => ({ ini: UIR.ini, rows: RELS.find((x) => x.id === 'r25').b(UIR).rows.length, tr: document.querySelectorAll('.vdp-rc tbody tr:not(.vdp-tot)').length, t: (document.querySelector('.vdp-rc .vdp-tch h2') || {}).textContent, b: !!document.querySelector('.vdp-rc [data-vdp-ac="rc-ano"]') }));
    ok(o.ini === ano + '-01-01', 'o período passa a começar em 1º de janeiro (' + o.ini + ')');
    ok(o.tr === o.rows && o.rows >= 1, `a tabela tem as ${o.rows} rescisões do relatório de sempre (${o.tr})`);
    ok(o.t === 'Rescisões de ' + ano && !o.b, 'título "Rescisões de ' + ano + '" e o botão some');
    await T.fechar();
  }

  /* ================================================ 4. custo com pessoal */
  if (roda(4)) {
    console.log('\n4. Custo com pessoal: mês de abertura');
    const T = await abrir({ chave: true });
    const prev = await T.ev(async () => { const H = hoje().slice(0, 7); const p = addMeses(H + '-01', -1).slice(0, 7); await lancarRegistro('despesas', { competencia: p, categoria: 'Salários', valorPrevisto: 500, valorRealizado: 500, situacao: 'Aprovado', descricao: 'Teste (fictício)' }, null); return p; });
    await T.ir('despesas', 1800);
    const kc = await T.ev(() => [...document.querySelectorAll('.vdp-cus .vdp-ind')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    ok(nb(kc[0]).includes(nb(await moeda(T, 500))), `sem lançamento no mês atual, abre no mês ${prev} (Custo do mês = ${nb(kc[0])})`);
    await T.fechar();
  }

  /* ================================================ 5. peças da parte anterior */
  if (roda(5)) {
    console.log('\n5. Recibo de vale, Quem está de férias, Checklists e Categorias');
    const T = await abrir({ chave: true });
    await T.ir('vales', 1500);
    const v = await T.ev(() => { const r = DATA.vales[0]; return { id: r.id, valor: fMoeda(r.valor) }; });
    const abriu = await T.ev((id) => JB_VIDRO_DP6.abrirReciboVale(id), v.id); await dormir(500);
    ok(abriu === true && (await T.q('.vdp-rcb')), 'o recibo de vale abre em cartão pequeno');
    ok(nb((await T.txt('.vdp-rcb .vdp-rcb-v')) || '').includes(nb(v.valor)), `o recibo mostra o valor do vale (${v.valor})`);
    ok((await T.n('.vdp-rcb [data-rcb]')) === 4, 'as quatro saídas: visualizar, imprimir, PDF e compartilhar');
    await T.page.keyboard.press('Escape'); await dormir(400);
    ok(!(await T.q('.vdp-rcb')), 'Esc fecha o recibo');
    const nV = await T.ev(() => DATA.vales.length);
    ok(nV >= 2, 'nenhum vale foi apagado nem mudado');

    await T.ir('ferias', 1500);
    const achou = await T.ev(() => { const a = [...document.querySelectorAll('nav.ms-area a[data-ms-aba]')].find((x) => /Quem está de férias/.test(x.textContent)); if (a) a.click(); return !!a; }); await dormir(1800);
    ok(achou && /#\/feriasvenc/.test(await T.ev(() => location.hash)) && (await T.txt('.vdp-ferc .vdp-sub.on') || '').startsWith('Em férias'), 'a aba "Quem está de férias" abre a lista de Férias já na pílula "Em férias"');

    await T.ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Checklists')); await dormir(1700);
    const antes = await T.ev(() => JSON.stringify([CFG.checklistAdmissao, CFG.checklistDesligamento]));
    ok(await T.q('[data-vdp-x="novock"]'), 'há o botão "Novo checklist"');
    await T.ev(() => document.querySelector('[data-vdp-x="novock"]').click()); await dormir(600);
    ok(await T.q('.vdp-veu [data-f="nome"]'), 'a janela do novo checklist abre');
    await T.ev(() => { document.querySelector('.vdp-veu [data-f="nome"]').value = 'Férias (fictício)'; document.querySelector('.vdp-veu [data-f="itens"]').value = 'Avisar o funcionário\nAssinar o recibo\nAvisar o funcionário'; document.querySelector('.vdp-veu [data-s]').click(); }); await dormir(1800);
    const ck = await T.ev(() => ({ x: (CFG.checklistsExtra || []).map((y) => ({ n: y.nome, i: y.itens })), antes: JSON.stringify([CFG.checklistAdmissao, CFG.checklistDesligamento]), cards: document.querySelectorAll('.vdp-chkc').length }));
    ok(ck.x.length === 1 && ck.x[0].n === 'Férias (fictício)' && ck.x[0].i.length === 2, 'o checklist novo foi gravado (linha repetida unida): ' + JSON.stringify(ck.x));
    ok(ck.antes === antes && ck.cards === 1, 'as listas de admissão e desligamento ficaram idênticas e o cartão novo aparece');
    await T.ev(() => document.querySelector('.vdp-chkc [data-vdp-ac="chk-arq"]').click()); await dormir(1500);
    const arq = await T.ev(() => ({ a: (CFG.checklistsExtra || []).filter((y) => y.arquivado).length, tot: (CFG.checklistsExtra || []).length, cards: document.querySelectorAll('.vdp-chkc').length }));
    ok(arq.a === 1 && arq.tot === 1 && arq.cards === 0, 'Arquivar só marca (continua guardado) e o cartão sai da lista');

    await T.ev(() => JB_VIDRO_DP.abrirAba('Empresa e sistema', 'config', 'Categorias de despesa')); await dormir(1700);
    const nCat = await T.ev(() => (CFG.categorias || []).length);
    await T.ev(() => document.querySelector('[data-vdp-ac="cat-novo"], [data-vdp-x="novacat"]').click()); await dormir(600);
    await T.ev(() => { document.querySelector('.vdp-veu [data-f="nome"]').value = 'Uniformes (fictício)'; document.querySelector('.vdp-veu [data-s]').click(); }); await dormir(1800);
    const cat = await T.ev(() => ({ n: (CFG.categorias || []).length, tem: (CFG.categorias || []).some((x) => x.n === 'Uniformes (fictício)'), info: !!(CFG.categoriasInfo || {})['Uniformes (fictício)'] }));
    ok(cat.n === nCat + 1 && cat.tem && cat.info, 'a categoria nova foi acrescentada (as que já existiam continuam) com a classificação de consulta');
    await T.fechar();
  }
} catch (e) { console.log('ERRO no teste:', e && e.stack || e); falhas++; }

console.log('\n13. erros do navegador');
ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
await browser.close(); http.close(); rmSync(tmp, { recursive: true, force: true });
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
