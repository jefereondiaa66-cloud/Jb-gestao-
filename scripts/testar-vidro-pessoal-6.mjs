#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 6 (V246): a CORREÇÃO depois da SEGUNDA revisão independente.
// Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS (scripts/lib/semente-dp.mjs).
// Confere, com a chave ligada e desligada:
//   1. IMPRESSÃO/PDF dos relatórios largos (r1, r7, r20, r26, r18, r19, r23 e "Lançamentos do setor"): gera o PDF DE VERDADE (page.pdf com o tamanho de página
//      do próprio CSS), extrai o texto (pdftotext) e confere que TODO valor e TODA palavra das colunas que a tela de sempre imprime saem no PDF novo, que nada
//      passa da borda da folha (scrollWidth <= clientWidth na página A4 emulada) e que a letra impressa é de pelo menos 7,5 pt. Registra o número de páginas
//      de cada documento com e sem a chave.
//   2. RELATÓRIOS: a tabela nova mostra 30 linhas e o "Mostrar mais" leva a 60 e ao total; Exportar leva TODAS as linhas; busca sem resultado diz que
//      nada bate com a pesquisa e oferece "Limpar busca".
//   3. FOLHA QUINZENAL: o período completo (01/12/2026 a 15/12/2026) e "pagamento previsto em ..." continuam na tela nova; nenhuma data vira "01/12 a 15/12/12".
//   4. TODAS as telas do setor: datas, períodos e valores em reais que a tela de sempre mostra também aparecem na tela nova.
//   5. JANELAS DE LANÇAMENTO em 390x844, 360x640 e 1280x800: a janela cabe na tela, o rodapé fica fixo com todos os botões à mão, o corpo rola.
//   6. PESQUISA: acha valor em reais escrito com espaço normal, "10 dias", "Urgente", "Em férias", "Intervalo", "Milheiro"; sem resultado: mensagem certa e "Limpar busca".
//   7. JB INTELIGÊNCIA: fecha ao trocar de tela, com Esc de qualquer lugar e com o Voltar; o botão do alto vira "Fechar"; título da aba; texto do campo no celular.
//   8. FICHA: "Contrato e salário" leva (e rola) até o contrato; "Dados pessoais" até a identificação.
//   9. JANELA DE REGISTRO JÁ SALVO (comprovante > Editar): mostra e grava os campos novos (CID, benefício INSS, comunicado em, adiantar 13º, aviso em,
//      vale-transporte); "Salvar como pendente" só onde "Em andamento" é pendência e nunca muda a situação de registro encerrado.
//  10. NAVEGAÇÃO: Ponto facial com trilha e faixa; Exames aberto por Afastamentos e Desligados aberto por Rescisões marcam o módulo de origem; trilha com 32 px no celular.
//  11. ADMISSÃO, passo 3: começa por Jornada e pagamento, com o foco no primeiro campo do passo.
//  12. SEGURANÇA: texto digitado com HTML num cadastro não executa nada no quadro "Lançamentos do setor".
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-6.mjs
//   JB_SECOES=1,3 limita as seções; JB_HTML=/caminho/arquivo.html testa outra cópia do programa (usado para provar que o teste pega o defeito).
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

/* pessoas fictícias a mais, para tabelas com mais de 30 linhas */
const maisPessoas = (n) => Array.from({ length: n }, (_, i) => { const id = 'fx' + i; return [['funcionarios', id, { id, nome: 'Extra ' + i + ' (fictício)', matricula: 'X' + i, situacao: 'Ativo', departamento: 'Produção', setor: 'Produção', cargo: 'Auxiliar de produção', tipoContratacao: 'Empregado CLT', formaRemuneracao: 'Mensal fixo', admissao: '2025-01-10', entrada: '07:00', saida: '17:00', intervalo: 60, cargaSemanal: 44, periodicidade: 'Mensal', jornadaId: 'j1' }], ['sensivel', id, { id, salario: 1600 }]]; }).flat();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const tmp = mkdtempSync(join(tmpdir(), 'jbdp6-'));
const erros = [];

/* abre o programa numa página nova (tamanho, celular e chave à escolha) */
async function abrir({ w = 1280, h = 800, mobile = false, chave = false, extras = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3(), ...maisPessoas(extras)] });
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
const letras = (t) => { const m = new Map(); for (const c of String(t).toLowerCase()) if (/[\p{L}\p{N}]/u.test(c)) m.set(c, (m.get(c) || 0) + 1); return m; };
const faltam = (a, b) => { let f = 0; const lista = []; for (const [c, k] of a) { const d = k - (b.get(c) || 0); if (d > 0) { f += d; lista.push(c + '×' + d); } } return { f, lista }; };
let temPoppler = true;
try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch (e) { if (e.code === 'ENOENT') temPoppler = false; }
const textoPdf = (arq) => execFileSync('pdftotext', ['-q', arq, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString().replace(/ /g, ' ')
  .replace(/P[áa]gina\s+\d+\s+de\s+\d+/gi, ' ').replace(/\d{2}\/\d{2}\/\d{4}\s+às\s+\d{2}:\d{2}/g, ' ');
const infoPdf = (arq) => { const t = execFileSync('pdfinfo', [arq]).toString(); const [w, h] = ((t.match(/Page size:\s+([\d.]+) x ([\d.]+)/) || []).slice(1)).map(Number); return { paginas: +(t.match(/Pages:\s+(\d+)/) || [])[1], paisagem: w > h }; };
const cpfValido = (b9) => { const d = b9.split('').map(Number); const dv = (a) => { const s = a.reduce((t, x, i) => t + x * (a.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; }; const a = dv(d), b = dv([...d, a]); return b9.replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3') + '-' + a + b; };

try {
  console.log('\n0. dados fictícios');
  {
    const T = await abrir();
    const nomes = await T.ev(() => DATA.funcionarios.map((f) => f.nome));
    ok(nomes.length >= 12 && nomes.every((x) => /\(fictício\)/.test(x)), `os ${nomes.length} funcionários de teste são todos fictícios (sufixo "(fictício)")`);
    await T.fechar();
  }

  /* ============================================================================================================ 1. PDF */
  if (roda(1)) {
    console.log('\n1. impressão e PDF de verdade dos relatórios largos (A4, todas as colunas, letra legível)');
    const CASOS = ['r1', 'r7', 'r20', 'r26', 'r18', 'r19', 'r23', 'lanc'];
    const guarda = {};
    for (const chave of [false, true]) {
      const T = await abrir({ chave }); const { page } = T; const k = chave ? 'on' : 'off';
      for (const c of CASOS) {
        await T.abrirRel(c);
        await T.ev(() => { const b = document.querySelector('#conteudo [data-x="ver"]'); if (b) b.click(); }); await dormir(1500);
        const cels = await T.ev(() => [...document.querySelectorAll('#fvdDoc table.fvd-tb th, #fvdDoc table.fvd-tb td')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean));
        const pais = await T.ev(() => { const f = document.getElementById('fvdDoc'); return !!f && f.classList.contains('paisagem'); });
        if (!cels.length) { ok(false, `${c} (${k}): o documento abriu com a tabela`); continue; }
        /* o mesmo caminho do botão Imprimir, sem abrir a janela de impressão: monta a cópia em #printDoc */
        await T.ev(() => { const o = window.setTimeout; window.setTimeout = (f, t, ...a) => (t === 900 ? 0 : o(f, t, ...a)); window.print = () => {}; imprimirDoc(); window.setTimeout = o; });
        await dormir(300);
        const arq = join(tmp, `${k}-${c}.pdf`);
        writeFileSync(arq, await page.pdf({ preferCSSPageSize: true, printBackground: true }));
        const info = infoPdf(arq);
        guarda[k + c] = { ...info, cels, pais, arq };
        if (chave) {
          const paisagem = info.paisagem;
          await page.emulateMedia({ media: 'print' }); await page.setViewportSize({ width: paisagem ? 1032 : 695, height: 900 }); await dormir(300);
          const m = await T.ev(() => { const bx = document.getElementById('printDoc'); if (!bx) return null; const tw = [...bx.querySelectorAll('.fvd-tw')], tb = [...bx.querySelectorAll('table')];
            const alvo = [...bx.querySelectorAll('th,td')].map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((x) => x > 0);
            return { passa: tw.filter((t) => t.scrollWidth > t.clientWidth + 1).length + tb.filter((t) => t.scrollWidth > (t.parentElement ? t.parentElement.clientWidth : 1e9) + 1).length + (bx.scrollWidth > bx.clientWidth + 1 ? 1 : 0), fonte: alvo.length ? Math.min(...alvo) : 0, destaque: [...bx.querySelectorAll('.vdp-dest, .vdp-dest-sit')].filter((e) => getComputedStyle(e).display !== 'none').length }; });
          await page.emulateMedia({ media: null }); await page.setViewportSize({ width: 1280, height: 800 });
          guarda[k + c].medida = m;
        }
        await T.ev(() => { const bx = document.getElementById('printDoc'); if (bx) bx.remove(); document.body.classList.remove('imprime-doc'); });
        await T.ev(() => { const v = document.querySelector('.fvd-fechar, [data-fvd-fechar]'); if (v) v.click(); });
      }
      await T.fechar();
    }
    for (const c of CASOS) {
      const o = guarda['off' + c], n = guarda['on' + c];
      if (!o || !n) { ok(false, `${c}: documento gerado com e sem a chave`); continue; }
      ok(n.pais === n.paisagem, `${c}: o papel sai na orientação do documento (${n.pais ? 'paisagem' : 'retrato'}) com a chave ligada`);
      ok(n.medida && n.medida.passa === 0, `${c}: nada passa da borda da folha ${n.paisagem ? 'A4 deitada' : 'A4 em pé'} (rolagem horizontal das tabelas = 0)` + (n.medida ? ` [${n.medida.passa}]` : ''));
      ok(n.medida && n.medida.fonte >= 10 - 0.05, `${c}: letra impressa das tabelas >= 7,5 pt (menor: ${n.medida ? (n.medida.fonte * 0.75).toFixed(1) : '?'} pt)`);
      ok(n.medida && n.medida.destaque === 0, `${c}: o quadro de destaque e o selo "Aberta/Fechada" (só visuais) não aparecem no papel`);
      if (temPoppler) {
        const pdfOn = textoPdf(n.arq); const planoOn = pdfOn.toLowerCase().replace(/\s+/g, '');
        const { f, lista } = faltam(letras(o.cels.join(' ')), letras(pdfOn));
        ok(f === 0, `${c}: todos os caracteres das colunas que a tela de sempre imprime saem no PDF novo` + (f ? ` (faltam ${f}: ${lista.slice(0, 8).join(' ')})` : ` (${o.cels.length} células)`));
        /* célula curta (número, data, CPF, telefone, código, uma palavra) tem de sair INTEIRA numa linha só; texto longo pode quebrar em várias linhas, então cada pedaço dele tem de estar no PDF */
        const rigida = (x) => x.length <= 22 && (/\d/.test(x) || !/\s/.test(x));
        const nel = (x) => x.toLowerCase().replace(/\s+/g, '');
        const semAchar = o.cels.filter((x) => x.length >= 4).filter((x) => !(planoOn.includes(nel(x)) || (!rigida(x) && x.split(/[\s\-–→]+/).filter((p) => p.length >= 3).every((p) => planoOn.includes(nel(p)))))).slice(0, 4);
        ok(semAchar.length === 0, `${c}: cada célula da tela de sempre aparece inteira no PDF novo` + (semAchar.length ? ` (não achei: ${semAchar.join(' | ')})` : ''));
        const cn = n.cels; const faltaCel = o.cels.filter((x) => !cn.includes(x)).slice(0, 3);
        ok(faltaCel.length === 0, `${c}: as células do documento são as mesmas com e sem a chave (texto, ordem e totais)` + (faltaCel.length ? ` (só no antigo: ${faltaCel.join(' | ')})` : ''));
      }
      console.log(`     páginas ${c}: sem a chave ${o.paginas}${o.paisagem ? ' (deitada)' : ' (em pé, cortada)'} · com a chave ${n.paginas}${n.paisagem ? ' (deitada)' : ' (em pé)'}`);
      ok(n.paginas <= o.paginas + 1, `${c}: com a chave sai no máximo 1 página a mais do que sem (${o.paginas} → ${n.paginas})`);
    }
    if (!temPoppler) ok(true, 'pdftotext não está instalado neste computador: a conferência do texto do PDF foi pulada (a das bordas e da letra rodou)');
  }

  /* ============================================================================================ 2. relatórios: Mostrar mais */
  if (roda(2)) {
    console.log('\n2. relatórios: "Mostrar mais" e Exportar levam todas as linhas');
    const T = await abrir({ chave: true }); const { page } = T;
    await T.abrirRel('lanc');
    const info = () => T.ev(() => { const c = [...document.querySelectorAll('.vdp-tabcard')].pop(); return c ? { lin: c.querySelectorAll('tbody tr').length, rod: (c.querySelector('.vdp-trod') || {}).innerText, mais: [...c.querySelectorAll('[data-vdp-mais]')].map((x) => x.innerText.trim()) } : null; });
    const i0 = await info();
    const total = +((/de (\d+)/.exec(i0 && i0.rod) || [])[1] || 0);
    ok(i0 && i0.lin === 30 && total > 60 && i0.mais.length === 1, `a tabela começa com 30 linhas de ${total} e oferece "Mostrar mais"`);
    await page.click('[data-vdp-mais]'); await dormir(700);
    const i1 = await info(); ok(i1 && i1.lin === 60 && /Mostrando 60 de/.test(i1.rod), `"Mostrar mais" leva a 60 linhas (${i1 && i1.lin})`);
    await page.click('[data-vdp-mais]'); await dormir(700);
    const i2 = await info(); ok(i2 && i2.lin === total && !i2.mais.length, `o segundo "Mostrar mais" leva ao total (${i2 && i2.lin} de ${total}) e o botão some`);
    const nExp = await T.ev(() => { try { return JB_VIDRO_DP3.EXP.relt().rows.length; } catch (e) { return -1; } });
    ok(nExp === total, `a exportação da tabela nova leva todas as linhas (${nExp} de ${total}), não só as mostradas`);
    await T.ev(() => { const b = document.querySelector('#conteudo [data-x="ver"]'); if (b) b.click(); }); await dormir(1500);
    const linhasDoc = await T.n('#fvdDoc table.fvd-tb tbody tr');
    ok(linhasDoc >= total, `"Visualizar" abre o documento com todas as linhas (${linhasDoc} >= ${total})`);
    /* r21 (Provisão de férias e 13º) com mais de 30 pessoas: o "Mostrar mais" amplia a tabela */
    { const T2 = await abrir({ chave: true, extras: 45 }); await T2.abrirRel('r21');
      const inf = () => T2.ev(() => { const c = [...document.querySelectorAll('.vdp-tabcard')].pop(); return c ? { rod: (c.querySelector('.vdp-trod') || {}).innerText || '', mais: c.querySelectorAll('[data-vdp-mais]').length } : null; });
      const a0 = await inf(); const tot = +((/de (\d+)/.exec(a0 && a0.rod) || [])[1] || 0);
      ok(a0 && /Mostrando 30 de/.test(a0.rod) && tot > 30 && a0.mais === 1, `r21 começa com 30 de ${tot} e oferece "Mostrar mais"`);
      await T2.page.click('.vdp-tabcard:last-of-type [data-vdp-mais], [data-vdp-mais]'); await dormir(700);
      const a1 = await inf(); ok(a1 && new RegExp('Mostrando ' + Math.min(60, tot) + ' de').test(a1.rod), `r21: "Mostrar mais" amplia a tabela (${a1 && a1.rod})`);
      await T2.ctx.close(); }
    /* busca sem resultado */
    await T.abrirRel('lanc');
    await page.fill('#conteudo .vdp-tabcard .vdp-bq', 'zzzzzz'); await dormir(700);
    const vz = await T.txt('.vdp-tabcard .vdp-vz');
    ok(/Nenhum resultado/.test(vz || '') && /Limpar busca/.test(vz || '') && !/Mude o m[eê]s/.test(vz || ''), `busca sem resultado: diz que nada bate com a pesquisa e oferece "Limpar busca" (${nb(vz).slice(0, 70)})`);
    await page.click('[data-vdp-limpar]'); await dormir(600);
    const i3 = await info(); ok(i3 && i3.lin === 30, '"Limpar busca" volta à tabela inteira (30 de ' + total + ')');
    await T.fechar();
  }

  /* ================================================================================================= 3. folha quinzenal */
  if (roda(3)) {
    console.log('\n3. folha quinzenal: período completo e data do pagamento');
    for (const chave of [false, true]) {
      const T = await abrir({ chave }); await T.ir('quinzena', 1800);
      const r = await T.ev(() => { const dm = (s) => s.split('-').reverse().join('/'); const j = janelaQz(UIQ.mes, UIQ.q); const pg = pagamentoQz(UIQ.mes, UIQ.q); return { periodo: dm(j.ini) + ' a ' + dm(j.fim), pag: dm(pg), txt: document.body.innerText.replace(/\s+/g, ' ') }; });
      ok(r.txt.includes(r.periodo), `${chave ? 'com' : 'sem'} a chave: mostra o período completo "${r.periodo}"`);
      ok(r.txt.includes('pagamento previsto em ' + r.pag), `${chave ? 'com' : 'sem'} a chave: mostra "pagamento previsto em ${r.pag}"`);
      ok(!/\b\d{2}\/\d{2} a \d{2}\/\d{2}\/\d{2}\b(?!\d)/.test(r.txt), `${chave ? 'com' : 'sem'} a chave: nenhuma data como "01/12 a 15/12/12" (mês no lugar do ano)`);
      await T.fechar();
    }
  }

  /* ============================================================================ 4. todas as telas: datas, períodos e valores */
  if (roda(4)) {
    console.log('\n4. todas as telas do setor: datas, períodos e valores da tela de sempre também estão na tela nova');
    const T = await abrir();
    const rotas = await T.ev(() => { const r = new Set(['painel', 'funcionarios', 'ficha/f01', 'ficha/f01/cadastro', 'ficha/f01/lancamentos', 'ficha/f01/historico']); AREAS_MS.forEach((a) => a.A.forEach((x) => { if (MODS[x.m] || (typeof TELAS_V !== 'undefined' && TELAS_V[x.m]) || ['alertas', 'ponto', 'folha', 'quinzena', 'holerite', 'extrato', 'feriasctrl', 'feriasvenc', 'conferencia', 'relatorios', 'central', 'direitos', 'lancar'].includes(x.m)) r.add(x.m); })); return [...r].filter((x) => !/^(config|usuarios|instalar|diagnostico|ia|jbc|pontoFacial)$/.test(x)); });
    /* a tela de sempre e a nova são lidas em DUAS aberturas do programa, na mesma ordem de telas: os filtros e o mês que cada tela guarda
       na memória ficam iguais nas duas leituras (na mesma abertura, as telas visitadas antes mudavam o mês da ficha e davam falso alerta) */
    const lerTela = async (U, r) => { await U.ir(r, 700); return U.ev(() => { const c = document.getElementById('conteudo'); return c ? c.innerText.replace(/\s+/g, ' ') : ''; }); };
    const fichaTok = (t) => ({ datas: new Set(t.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || []), periodos: new Set(t.match(/\b\d{2}\/\d{2}(?:\/\d{4})? a \d{2}\/\d{2}\/\d{4}\b/g) || []), reais: new Set((t.match(/R\$\s?-?\d[\d.]*,\d{2}/g) || []).map((x) => x.replace(/R\$\s?/, 'R$ '))), horas: new Set((t.match(/(?<![\d:])\d+,\d h\b/g) || [])) });
    const rot = { datas: 'data', periodos: 'período', reais: 'valor em R$', horas: 'horas' };
    const off = {};
    for (const r of rotas) off[r] = fichaTok(await lerTela(T, r));
    await T.fechar();
    const T2 = await abrir({ chave: true });
    let tot = 0, ruins = [];
    for (const r of rotas) {
      const on = fichaTok(await lerTela(T2, r));
      for (const k of ['datas', 'periodos', 'reais', 'horas']) for (const v of off[r][k]) { tot++; if (!on[k].has(v)) ruins.push(`${r}: ${rot[k]} ${v}`); }
    }
    ok(ruins.length === 0, `${rotas.length} telas conferidas, ${tot} datas, períodos, valores em R$ e horas da tela de sempre: nenhum some na tela nova` + (ruins.length ? ' · faltam: ' + ruins.slice(0, 6).join(' | ') : ''));
    await T2.fechar();
  }

  /* ============================================================================================================ 5. janelas */
  if (roda(5)) {
    console.log('\n5. janelas de lançamento: cabem na tela do celular e do computador');
    const ROTAS = ['ferias/novo', 'funcionarios/novo', 'alteracoes/novo', 'afastamentos/novo', 'exames/novo', 'desligamentos/novo'];
    for (const [w, h] of [[390, 844], [360, 640], [1280, 800]]) {
      const T = await abrir({ w, h, mobile: w < 700, chave: true });
      for (const r of ROTAS) {
        await T.ir(r, 1500);
        const m = await T.ev(() => {
          const vh = innerHeight, vw = innerWidth; const g = document.querySelector('#camada .veu.jan .gaveta'); if (!g) return { erro: true };
          const R = (e) => { const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.right), Math.round(x.bottom)]; };
          const corpo = g.querySelector('.gav-corpo'), pe = g.querySelector('.gav-pe');
          const btns = [...pe.querySelectorAll('button,a.btn')].filter((x) => x.offsetParent).map((x) => ({ t: x.innerText.trim().slice(0, 22), r: R(x) }));
          const fora = btns.filter((x) => x.r[3] > vh + 0.5 || x.r[1] < 0 || x.r[2] > vw + 0.5 || x.r[0] < -0.5);
          const gr = R(g);
          return { gr, vh, vw, fora: fora.map((x) => x.t), n: btns.length, corpoAlt: corpo.clientHeight, corpoRola: corpo.scrollHeight > corpo.clientHeight + 1, peFixo: pe.getBoundingClientRect().bottom <= vh + 0.5, doc: document.documentElement.scrollWidth <= vw };
        });
        const nome = r.split('/')[0];
        ok(!m.erro && m.gr[3] <= m.vh + 0.5 && m.gr[0] >= -0.5 && m.gr[2] <= m.vw + 0.5, `${w}x${h} ${nome}: a janela cabe na tela (fundo ${m.gr && m.gr[3]} de ${m.vh} px, direita ${m.gr && m.gr[2]} de ${m.vw})`);
        ok(!m.erro && m.fora.length === 0 && m.n >= 2 && m.peFixo, `${w}x${h} ${nome}: o rodapé com os ${m.n} botões fica à mão, inteiro na tela` + (m.fora.length ? ' (fora: ' + m.fora.join(', ') + ')' : ''));
        ok(!m.erro && m.doc, `${w}x${h} ${nome}: sem rolagem lateral na página`);
        if (w >= 1000 && nome === 'funcionarios') ok(m.corpoAlt >= 440, `${w}x${h} admissão: a área dos campos mostra ${m.corpoAlt} px de altura (antes rolava ~330 px a mais)`);
        await T.fecharJanela();
      }
      if (w < 700) {   /* admissão: no último passo o Salvar também está inteiro na tela */
        await T.ir('funcionarios/novo', 1500);
        for (let i = 0; i < 3; i++) { await T.ev(() => { const b = document.querySelector('[data-vdp-prox]'); if (b) b.click(); }); await dormir(400); }
        const m = await T.ev(() => { const pe = document.querySelector('#camada .gav-pe'); const btns = [...pe.querySelectorAll('button')].filter((x) => x.offsetParent).map((x) => ({ t: x.innerText.trim(), b: x.getBoundingClientRect().bottom, r: x.getBoundingClientRect().right, l: x.getBoundingClientRect().left })); return { btns, vh: innerHeight, vw: innerWidth }; });
        ok(m.btns.some((x) => /Salvar/.test(x.t)) && m.btns.every((x) => x.b <= m.vh + 0.5 && x.r <= m.vw + 0.5 && x.l >= -0.5), `${w}x${h} admissão, último passo: todos os botões (${m.btns.map((x) => x.t).join(', ')}) inteiros na tela`);
        await T.fecharJanela();
      }
      await T.fechar();
    }
  }

  /* =========================================================================================================== 6. pesquisa */
  if (roda(6)) {
    console.log('\n6. pesquisa das tabelas novas: valores, textos de coluna e mensagem sem resultado');
    for (const chave of [true]) {
      const T = await abrir({ chave }); const { page } = T;
      const pesq = async (termo, sel = '#conteudo .vdp-tabcard .vdp-bq, #conteudo .vdp-filtros .vdp-bq') => { await page.fill(sel, termo); await dormir(800); return T.ev((x) => { const i = document.querySelector(x); const raiz = (i && i.closest('.vdp-tabcard')) || document.querySelector('#conteudo'); return [...raiz.querySelectorAll('.vdp-tab tbody tr, .vdp-al')].filter((t) => !t.querySelector('td[colspan]') && !t.classList.contains('vdp-tot')).map((t) => t.innerText.replace(/\s+/g, ' ').trim()); }, sel); };
      const vazia = () => T.txt('.vdp-vz');
      /* relatório r26: valor em reais digitado com espaço normal e texto de coluna que não é a primeira */
      await T.abrirRel('r26');
      const todas = await pesq('');
      const valor = (todas.map((t) => (/R\$[\s ]?([1-9][\d.]*,\d{2})/.exec(t) || [])[1]).find(Boolean)) || '18.800,00';
      const v1 = await pesq('R$ ' + valor);
      const dentro = todas.filter((t) => t.replace(/ /g, ' ').includes(valor)).length;
      ok(v1.length >= 1 && v1.length === dentro, `r26: "R$ ${valor}" (com espaço normal) acha as ${dentro} linhas que têm esse valor (achou ${v1.length})`);
      const colunas = await T.ev(() => [...document.querySelectorAll('#conteudo .vdp-tab thead th')].map((t) => t.innerText.trim()));
      const sit = (todas.find((t) => /fechada/i.test(t)) ? 'Fechada' : 'Aberta');
      const nSit = todas.filter((t) => new RegExp(sit, 'i').test(t)).length;
      const s1 = await pesq(sit);
      ok(s1.length === nSit && nSit >= 1 && nSit < todas.length + 1, `r26: "${sit}" (coluna que não é a primeira) acha as ${nSit} linhas (achou ${s1.length}; colunas: ${colunas.join(' · ')})`);
      const nada = await pesq('zzzzzz');
      ok(nada.length === 0 && /Nenhum resultado/.test(await vazia()) && /Limpar busca/.test(await vazia()), 'r26: sem resultado diz que nada bate com a pesquisa e oferece "Limpar busca"');
      await page.click('[data-vdp-limpar]'); await dormir(600);
      ok((await pesq('')).length === todas.length, 'r26: "Limpar busca" traz as linhas de volta');
      /* r23: "10 dias" contra "dia(s)" */
      await T.abrirRel('r23');
      const t23 = await pesq('');
      const comDias = t23.map((t) => (/(\d+) dia/.exec(t) || [])[1]).find(Boolean);
      if (comDias) { const d1 = await pesq(comDias + ' dias'); ok(d1.length >= 1, `r23: "${comDias} dias" acha a linha que mostra "${comDias} dia(s)" (${d1.length})`); }
      else ok(true, 'r23: sem linha com dias na semente (conferência pulada)');
      /* telas: Urgente, Em férias, Intervalo, Milheiro */
      await T.ir('alertas', 1500);
      const a0 = await pesq(''); const a1 = await pesq('Urgente');
      ok(a0.length >= 1 && a1.length >= 1 && a1.length <= a0.length, `Alertas: "Urgente" (prazo) acha ${a1.length} de ${a0.length}`);
      await T.ir('feriasctrl', 1500);
      const f1 = await pesq('Em férias'); ok(f1.length >= 1 && f1.every((t) => /Em férias/i.test(t)), `Férias: "Em férias" (situação) acha ${f1.length}`);
      await T.ir('pontoGestao', 1500);
      const p1 = await pesq('Intervalo'); ok(p1.length >= 1 && p1.every((t) => /Intervalo/i.test(t)), `Gestão do ponto: "Intervalo" (tipo da marcação) acha ${p1.length}`);
      await T.ir('producao', 1500);
      const m1 = await pesq('Milheiro'); ok(m1.length >= 1 && m1.every((t) => /Milheiro/i.test(t)), `Produção: "Milheiro" (unidade) acha ${m1.length}`);
      await T.ir('funcionarios', 1500);
      const u1 = await pesq('zzzzzz'); ok(u1.length === 0 && /Nenhum resultado/.test(await vazia()), 'Funcionários: sem resultado diz que nada bate com a pesquisa');
      await page.click('[data-vdp-limpar-f]'); await dormir(600);
      ok((await pesq('')).length >= 9, 'Funcionários: "Limpar busca" traz a lista de volta');
      /* propriedade geral: TODA célula visível das primeiras linhas de cada tabela nova é achada pela pesquisa (coluna que não é a primeira, valor em reais, texto de situação, prazo...) */
      const norm = (x) => String(x).toLowerCase().replace(/[\s ]+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const SEL = '#conteudo .vdp-tabcard .vdp-bq, #conteudo .vdp-filtros .vdp-bq';
      const TELAS = [['rel', 'r26'], ['rel', 'r20'], ['rel', 'r23'], ['rota', 'dependentes'], ['rota', 'contratos'], ['rota', 'feriasctrl'], ['rota', 'pontoGestao'], ['rota', 'producao'], ['rota', 'diario'], ['rota', 'documentos'], ['rota', 'horasExtras'], ['rota', 'folha'], ['rota', 'ferias'], ['rel', 'r21'], ['rota', 'lancar'], ['rota', 'quinzena'], ['rota', 'vales'], ['rota', 'afastamentos'], ['rota', 'desligamentos'], ['rota', 'exames'], ['rota', 'alteracoes'], ['rota', 'advertencias'], ['rota', 'despesas'], ['rota', 'adicionais'], ['rota', 'feriasvenc']];
      const naoAchou = []; let conferidas = 0, telasOk = 0;
      for (const [tipo, id] of TELAS) {
        if (tipo === 'rel') await T.abrirRel(id); else await T.ir(id, 1300);
        if (!(await T.q(SEL))) continue;
        const cels = await T.ev((x) => { const i = document.querySelector(x); const raiz = (i && i.closest('.vdp-tabcard')) || document.querySelector('#conteudo'); const out = new Set(); raiz.querySelectorAll('.vdp-tab tbody tr:not(.vdp-tot)').forEach((tr, ri) => { if (ri >= 2 || tr.querySelector('td[colspan]')) return; tr.querySelectorAll('td').forEach((td) => { const c = td.cloneNode(true); c.querySelectorAll('[aria-hidden="true"],button,svg,i').forEach((e) => e.remove()); const t = c.textContent.replace(/[\s ]+/g, ' ').trim(); if (t.length >= 2 && t.length <= 60 && !/^[—-]+$/.test(t) && !/…/.test(t)) out.add(t); }); }); return [...out]; }, SEL);
        if (!cels.length) continue;
        telasOk++;
        for (const c of cels.slice(0, 12)) {
          conferidas++;
          await page.fill(SEL, c); await dormir(450);
          const linhas = await T.ev((x) => { const i = document.querySelector(x); const raiz = (i && i.closest('.vdp-tabcard')) || document.querySelector('#conteudo'); return [...raiz.querySelectorAll('.vdp-tab tbody tr, .vdp-al')].filter((t) => !t.querySelector('td[colspan]')).map((t) => t.innerText); }, SEL);
          if (!linhas.some((l) => norm(l).includes(norm(c)))) naoAchou.push(`${id}: "${c}"`);
        }
      }
      ok(telasOk >= 12 && naoAchou.length === 0, `todo texto e valor visível das primeiras linhas de ${telasOk} tabelas é achado pela pesquisa (${conferidas} conferidos)` + (naoAchou.length ? ' · não achou: ' + naoAchou.slice(0, 6).join(' | ') : ''));
      await T.fechar();
    }
  }

  /* ===================================================================================================== 7. JB Inteligência */
  if (roda(7)) {
    console.log('\n7. JB Inteligência: fecha ao sair, com Esc, com Voltar; o botão do alto vira "Fechar"');
    const T = await abrir({ chave: true }); const { page } = T;
    const est = () => T.ev(() => { const a = document.querySelector('.vdp-iad'); const r = a && a.getBoundingClientRect(); const h = document.querySelector('header.top'); return { aberto: !!a, titulo: document.title, hash: location.hash, top: r && Math.round(r.top), hb: h && Math.round(h.getBoundingClientRect().bottom) }; });
    const botaoIA = async () => { await page.click('.c2-w [data-tip2^="JB Intelig"], .c2-w [data-tip2^="Fechar a JB"]'); await dormir(400); };
    const abrirIA = async () => { await botaoIA(); await page.click('.c2-w.ab a[href="#/ia"]'); await dormir(900); };
    await T.ir('alertas', 1200);
    await abrirIA(); let e = await est();
    ok(e.aberto && e.hash === '#/alertas' && /JB Inteligência/.test(e.titulo), `abre por cima da tela em que a pessoa está e o título da aba diz "${e.titulo}"`);
    ok(e.top === e.hb, `o painel começa abaixo do cabeçalho do programa (topo ${e.top} px = base do cabeçalho ${e.hb} px): não cobre o botão que o abriu`);
    ok((await T.ev(() => document.querySelector('.c2-w [aria-pressed="true"]') && document.querySelector('.c2-w [aria-pressed="true"]').getAttribute('aria-label'))) === 'Fechar o painel da inteligência', 'o botão do alto vira "Fechar o painel da inteligência" enquanto o painel está aberto');
    await page.click('.c2-w [aria-pressed="true"]'); await dormir(600); e = await est();
    ok(!e.aberto && e.titulo === 'JB ERP' && e.hash === '#/alertas', 'o mesmo botão fecha o painel e devolve o título da aba');
    await abrirIA(); await T.ev(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    await page.keyboard.press('Escape'); await dormir(500);
    ok(!(await est()).aberto, 'Esc com o foco FORA do painel também fecha');
    await abrirIA(); await T.ir('ferias', 1200);
    ok(!(await est()).aberto, 'trocar de tela dentro do setor fecha o painel');
    await T.ir('alertas', 1200); await abrirIA();
    await T.ev(() => JBNAV.voltar()); await dormir(800); e = await est();
    ok(!e.aberto && e.hash === '#/alertas', 'o Voltar fecha o painel ANTES de sair da tela (continua em #/alertas)');
    await T.ev(() => JBNAV.voltar()); await dormir(800);
    ok((await est()).hash !== '#/alertas', 'o Voltar seguinte sai da tela');
    await T.fechar();
    const M = await abrir({ w: 390, h: 844, mobile: true, chave: true });
    await M.ir('alertas', 1200);
    await M.ev(() => { const l = [...document.querySelectorAll('a[href="#/ia"]')].find((x) => x.getBoundingClientRect().width > 0); l.click(); }); await dormir(900);
    const cp = await M.ev(() => { const a = document.querySelector('.vdp-iad'); const c = a && a.querySelector('#iaTxt'); if (!c) return null; const s = getComputedStyle(c); const cv = document.createElement('canvas').getContext('2d'); cv.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; const lar = c.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); const barra = document.querySelector('.barra-mob'); const br = barra && barra.getBoundingClientRect(); const ar = a.getBoundingClientRect(); return { ph: c.placeholder, texto: cv.measureText(c.placeholder).width, lar, cobreBarra: !!br && br.width > 0 && ar.bottom > br.top + 1 }; });
    ok(cp && cp.texto <= cp.lar, `celular: o texto de apoio do campo cabe sem cortar ("${cp && cp.ph}": ${cp && Math.round(cp.texto)} de ${cp && Math.round(cp.lar)} px)`);
    ok(cp && !cp.cobreBarra, 'celular: o painel não cobre a barra de baixo (o botão da inteligência continua à mão)');
    await M.fechar();
  }

  /* ===================================================================================================== 8. ficha: contrato */
  if (roda(8)) {
    console.log('\n8. ficha: "Contrato e salário" e "Dados pessoais" levam a lugares diferentes');
    const T = await abrir({ chave: true }); const { page } = T;
    await T.ir('ficha/f01', 1500);
    await page.click('[data-vdp-fp="ctr"]'); await dormir(1500);
    const c = await T.ev(() => { const x = document.querySelector('#fxCorpo .vdp-fctr'); const r = x && x.getBoundingClientRect(); return { hash: location.hash, top: r && Math.round(r.top), vh: innerHeight, on: [...document.querySelectorAll('[data-vdp-fp].on')].map((b) => b.dataset.vdpFp), pisca: !!(x && x.classList.contains('vdp-pisca')) || null }; });
    ok(c.hash === '#/ficha/f01/cadastro' && c.top != null && c.top >= -2 && c.top < c.vh * 0.5 && c.on.join() === 'ctr', `"Contrato e salário" abre o cadastro, rola até o quadro do contrato (topo ${c.top} px) e fica marcado (${c.on.join()})`);
    await page.click('[data-vdp-fp="cad"]'); await dormir(1200);
    const d = await T.ev(() => { const p = [...document.querySelectorAll('#fxCorpo .painel')].find((x) => /identifica/i.test(x.textContent.slice(0, 40))); const r = p && p.getBoundingClientRect(); return { top: r && Math.round(r.top), on: [...document.querySelectorAll('[data-vdp-fp].on')].map((b) => b.dataset.vdpFp) }; });
    ok(d.top != null && d.top >= -2 && d.top < 300 && d.on.join() === 'cad', `"Dados pessoais" rola até a Identificação (topo ${d.top} px) e fica marcado (${d.on.join()})`);
    await T.fechar();
  }

  /* ===================================================================================== 9. janela de registro já salvo */
  if (roda(9)) {
    console.log('\n9. janela de registro JÁ SALVO: campos novos e "Salvar como pendente"');
    const T = await abrir({ chave: true }); const { page } = T;
    const abrirReg = async (mod, id) => { await T.ir(mod, 800); await T.ev(([m, i]) => JBNAV.ir('#/' + m + '/' + i), [mod, id]); await dormir(1800); const ed = await page.$('.cpv-veu button:has-text("Editar")'); if (ed) { await ed.click(); await dormir(1500); } };
    const gav = () => T.ev(() => { const g = document.querySelector('#camada .veu.jan .gaveta'); return g && { vdp: g.dataset.vdp, novos: [...g.querySelectorAll('[data-vdp-novo] [data-k]')].map((i) => i.dataset.k), pend: !!g.querySelector('[data-vdp-pend]'), btns: [...g.querySelectorAll('.gav-pe button')].map((x) => x.innerText.trim()).filter(Boolean), sit: (g.querySelector('[data-k=situacao]') || {}).value }; });
    await abrirReg('afastamentos', 'af1'); let g = await gav();
    ok(g && g.vdp === 'afastamentos' && g.novos.includes('cid') && g.novos.includes('beneficioInss'), `afastamento salvo: a janela mostra CID e benefício do INSS (${g && g.novos.join(', ')})`);
    ok(g && !g.pend, 'afastamento: não oferece "Salvar como pendente" ("Em andamento" aqui é o afastamento em curso)');
    await page.fill('#camada [data-k="cid"]', 'M54.5'); await page.fill('#camada [data-k="beneficioInss"]', '12345 (fictício)');
    await page.click('#camada [data-acao="salvar"]'); await dormir(1500);
    const s1 = await T.ev(() => { const r = DATA.afastamentos.find((x) => x.id === 'af1'); return { cid: r.cid, b: r.beneficioInss, sit: r.situacao }; });
    ok(s1.cid === 'M54.5' && s1.b === '12345 (fictício)' && s1.sit === 'Em andamento', 'afastamento: CID e benefício gravados junto, situação intacta');
    await abrirReg('afastamentos', 'af1');
    ok((await T.ev(() => document.querySelector('#camada [data-k="cid"]').value)) === 'M54.5', 'afastamento: ao reabrir, o CID gravado aparece de volta');
    await T.fecharJanela();
    await abrirReg('ferias', 'fe1'); g = await gav();
    ok(g && g.novos.includes('adiantar13') && g.novos.includes('avisoEm'), `férias salvas: a janela mostra "Adiantar 1ª parcela do 13º" e "Aviso entregue em" (${g && g.novos.join(', ')})`);
    ok(g && !g.btns.some((x) => /Confirmar férias/.test(x)), 'férias salvas: o botão é "Salvar" (o nome "Confirmar férias" é só da janela nova)');
    await T.fecharJanela();
    await abrirReg('desligamentos', 'de1'); g = await gav();
    ok(g && g.novos.includes('comunicadoEm') && g.pend && g.sit === 'Em andamento', 'rescisão em andamento: mostra "Comunicado em" e oferece "Salvar como pendente" (a situação já é Em andamento)');
    await T.fecharJanela();
    await T.ev(() => { DATA.desligamentos.find((x) => x.id === 'de1').situacao = 'Concluído'; });
    await abrirReg('desligamentos', 'de1'); g = await gav();
    ok(g && !g.pend && g.sit === 'Concluído', 'rescisão concluída: NÃO oferece "Salvar como pendente"');
    await page.fill('#camada [data-k="comunicadoEm"]', '2026-11-18'); await page.click('#camada [data-acao="salvar"]'); await dormir(1500);
    const s2 = await T.ev(() => { const r = DATA.desligamentos.find((x) => x.id === 'de1'); return { c: r.comunicadoEm, sit: r.situacao }; });
    ok(s2.c === '2026-11-18' && s2.sit === 'Concluído', 'rescisão concluída: editar o comunicado grava e MANTÉM a situação Concluído');
    await T.fecharJanela();
    await T.ir('funcionarios/novo', 1500);
    ok((await gav()) && !(await gav()).pend, 'admissão nova: não oferece "Salvar como pendente" (a situação do funcionário não tem "Em andamento": Salvar já grava o cadastro)');
    await T.fecharJanela();
    await T.ir('afastamentos/novo', 1500);
    ok((await gav()) && !(await gav()).pend, 'afastamento novo: também não oferece "Salvar como pendente"');
    await T.fecharJanela();
    /* funcionário já cadastrado: vale-transporte */
    await T.ir('funcionarios', 800); await T.ev(() => JBNAV.ir('#/funcionarios/f01')); await dormir(2000);
    ok(await T.q('#camada [data-campo="valeTransporte"]'), 'funcionário salvo: a janela mostra o campo "Vale-transporte"');
    await page.click('#camada [data-campo="valeTransporte"] button[data-v="sim"]');
    await page.fill('#camada [data-k="cpf"]', cpfValido('123456780')); await dormir(300);
    await page.click('#camada [data-acao="salvar"]'); await dormir(1800);
    ok((await T.ev(() => DATA.funcionarios.find((x) => x.id === 'f01').valeTransporte)) === 'sim', 'funcionário salvo: o vale-transporte é gravado junto do cadastro');
    await T.fechar();
    /* sem a chave: a janela de sempre, sem campos novos */
    const S = await abrir({ chave: false });
    await abrirRegSemChave(S);
    async function abrirRegSemChave(X) {
      await X.ir('afastamentos', 800); await X.ev(() => JBNAV.ir('#/afastamentos/af1')); await dormir(1800);
      const ed = await X.page.$('.cpv-veu button:has-text("Editar")'); if (ed) { await ed.click(); await dormir(1500); }
      const r = await X.ev(() => { const g = document.querySelector('#camada .veu.jan .gaveta'); return g && { vdp: g.dataset.vdp || null, novos: g.querySelectorAll('[data-vdp-novo]').length }; });
      ok(r && !r.vdp && r.novos === 0, 'sem a chave: a janela de sempre, sem campos novos nem desenho novo');
    }
    await S.fechar();
  }

  /* ============================================================================================================ 10. navegação */
  if (roda(10)) {
    console.log('\n10. navegação: Ponto facial, módulo de origem e trilha no celular');
    const T = await abrir({ chave: true });
    const ler = () => T.ev(() => ({ hash: location.hash, ativa: [...document.querySelectorAll('.vdp-faixa .on')].map((x) => x.innerText.trim()), trilha: ((document.querySelector('.vdp-trilha') || {}).innerText || '').replace(/\s+/g, ' ') }));
    await T.ir('pontoFacial', 1500); let r = await ler();
    ok(r.ativa.join() === 'Ponto' && /Ponto facial/.test(r.trilha) && /Setor Pessoal/.test(r.trilha), `Ponto facial tem a faixa de módulos (ativa: ${r.ativa.join()}) e a trilha "${r.trilha}"`);
    ok(await T.q('.pz-entrada') && /Abrir a câmera/.test(await T.txt('.pz-entrada')), 'Ponto facial continua com o botão "Abrir a câmera"');
    const aba = async (g, m, l) => { await T.ir('painel', 800); await T.ev(([g, m, l]) => { const a = AREAS_MS.find((x) => x.g === g); msAbrirAba(a.A.find((y) => y.m === m && y.it.l === l)); }, [g, m, l]); await dormir(1400); return ler(); };
    r = await aba('Afastamentos', 'exames', 'Exames e ASO');
    ok(r.hash === '#/exames' && r.ativa.join() === 'Afastamentos', `Exames aberto por Afastamentos marca "Afastamentos" (${r.ativa.join()}) · ${r.trilha}`);
    r = await aba('Pessoas', 'exames', 'Exame admissional (ASO)');
    ok(r.hash === '#/exames' && r.ativa.join() === 'Pessoas', `Exame admissional aberto por Pessoas marca "Pessoas" (${r.ativa.join()})`);
    r = await aba('Rescisões', 'funcionarios', 'Funcionários desligados');
    ok(r.hash === '#/funcionarios' && r.ativa.join() === 'Rescisões', `Desligados aberto por Rescisões marca "Rescisões" (${r.ativa.join()}) · ${r.trilha}`);
    r = await aba('Pessoas', 'funcionarios', 'Funcionários desligados');
    ok(r.hash === '#/funcionarios' && r.ativa.join() === 'Pessoas', `Desligados aberto por Pessoas marca "Pessoas" (${r.ativa.join()})`);
    await T.fechar();
    const M = await abrir({ w: 390, h: 844, mobile: true, chave: true });
    await M.ir('funcionarios', 1500);
    const alt = await M.ev(() => [...document.querySelectorAll('.vdp-trilha a')].map((a) => Math.round(a.getBoundingClientRect().height)));
    ok(alt.length >= 2 && alt.every((x) => x >= 32), `celular: os links da trilha têm pelo menos 32 px de altura clicável (${alt.join(', ')} px)`);
    await M.ir('ficha/f01', 1500);
    const alt2 = await M.ev(() => [...document.querySelectorAll('.vdp-trilha a')].map((a) => Math.round(a.getBoundingClientRect().height)));
    ok(alt2.length >= 2 && alt2.every((x) => x >= 32), `celular: o mesmo na ficha (${alt2.join(', ')} px)`);
    await M.fechar();
  }

  /* ============================================================================================ 11. admissão, passo 3 */
  if (roda(11)) {
    console.log('\n11. admissão, passo 3: Jornada e pagamento começa pela jornada');
    const T = await abrir({ chave: true });
    await T.ir('funcionarios/novo', 1500);
    await T.ev(() => document.querySelector('[data-vdp-passo="2"]').click()); await dormir(700);
    const r = await T.ev(() => { const p = document.querySelector('.vdp-jpasso:not([hidden])'); const leg = [...p.querySelectorAll('fieldset.sec:not([hidden]) > legend')].map((l) => l.textContent.trim()); const a = document.activeElement; const fs = a && a.closest('fieldset.sec'); return { leg, foco: fs && fs.querySelector('legend').textContent.trim(), campo: a && a.dataset && a.dataset.k }; });
    ok(r.leg[0] === 'Jornada de trabalho' && r.leg[1] === 'Remuneração e pagamento' && r.leg[2] === 'Férias', `o passo 3 mostra os blocos na ordem Jornada, Remuneração e Férias (${r.leg.join(' › ')})`);
    ok(r.foco === 'Jornada de trabalho', `o foco automático cai no primeiro campo do passo (${r.campo} em "${r.foco}")`);
    await T.fechar();
  }

  /* =============================================================================================================== 12. XSS */
  if (roda(12)) {
    console.log('\n12. segurança: HTML digitado num cadastro não executa nada nos quadros do setor');
    const T = await abrir({ chave: true });
    const carga = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
    await T.ev((c) => { window.__xss = 0; ['diario', 'horasExtras', 'vales', 'diarias', 'alimentacao', 'adicionais', 'producao', 'advertencias', 'exames', 'ferias', 'afastamentos', 'admissoes', 'desligamentos'].forEach((m) => { const r = (DATA[m] || [])[0]; if (!r) return; Object.keys(r).forEach((k) => { if (typeof r[k] === 'string' && !/(^id$|Id$|situacao)/.test(k)) r[k] = c; }); }); }, carga);   /* inclusive os campos de data (o caso real: diarias.dataSaida), só o id e a situação ficam */
    await T.ir('painel', 2000); await T.abrirRel('lanc'); await dormir(1000); await T.ir('ia', 1500); await T.ir('painel', 1000);
    ok((await T.ev(() => window.__xss)) === 0, 'o texto com <img onerror> digitado nos lançamentos aparece como texto e NÃO executa nada (Início e relatório "Lançamentos do setor")');
    await T.fechar();
  }

  console.log('\n13. erros');
  const reais = erros.filter((e) => !/Failed to fetch|net::|NetworkError|ERR_/.test(e));
  ok(reais.length === 0, 'nenhum erro de script durante o teste' + (reais.length ? ': ' + reais.slice(0, 3).join(' | ') : ''));
} finally {
  await browser.close(); http.close();
  try { rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* tudo bem */ }
}
console.log(falhas ? `\n✘ ${falhas} falha(s)` : '\n✔ tudo certo');
process.exit(falhas ? 1 : 0);
