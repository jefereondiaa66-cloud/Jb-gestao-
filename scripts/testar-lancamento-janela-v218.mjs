#!/usr/bin/env node
// Teste da V218 (a janela do lançamento mais bonita, só no visual novo "Vidro claro") e do comprovante um pouco mais bonito,
// no programa REAL (saida/claude.html) e com o banco central simulado (scripts/lib/servidor-falso.mjs). Dados fictícios.
//  (a) visual de sempre (sem a classe vis-vc): a janela é a mesma de antes: o CSS da V218 não muda NENHUM estilo calculado
//      (compara os estilos com o bloco ligado e desligado) e o ícone novo fica escondido
//  (b) visual novo (vis-vc): todo controle que a janela tinha no visual de sempre continua lá, aparecendo e clicável
//      (nada some, nada fica coberto): consumos (ver), Financeiro, Setor Pessoal, funcionários (as ações da ficha), Almoxarifado,
//      clientes, produtos, maromba, fornadas; em novo, editar e somente ver
//  (c) celular (390x800 e 360x740): a janela não rola para o lado
//  (d) Salvar e Excluir pedem o mesmo de antes (nada é gravado: o formulário vazio é recusado; o Excluir só é perguntado e cancelado)
//  (e) "Dados" não apaga mais o formulário (correção separada, V218): Dados → Histórico → Dados volta com todos os campos e valores
//  (f) comprovante (V214): mesmos textos e mesmos botões com o estilo novo da V218; o anel de foco não é mais um vermelho fixo;
//      sem rolagem para o lado no celular
// Uso: node scripts/construir.mjs && node scripts/testar-lancamento-janela-v218.mjs   (JB_FOTOS=/pasta guarda algumas telas em PNG)
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const req = createRequire(import.meta.url);
const { chromium } = req('playwright');
const acharLib = (nome) => { for (const base of [RAIZ, process.cwd(), process.env.JB_LIBS || '']) { if (!base) continue; const p = join(base, 'node_modules', nome); if (existsSync(p)) return p; } return null; };
const LIB_PDF = acharLib('jspdf/dist/jspdf.umd.min.js'), LIB_TAB = acharLib('jspdf-autotable/dist/jspdf.plugin.autotable.min.js');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.JB_FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const DOCS = gerarDadosSinteticos(1, 7);
DOCS.push(['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', fantasia: 'Empresa Exemplo', cnpj: '11.222.333/0001-81', endereco: 'Rodovia Exemplo, km 1', cidade: 'Cidade Exemplo/MA', telefone: '(99) 99999-0000', responsavel: 'Responsável Exemplo' } }]);

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/* um navegador com o programa aberto, banco simulado e dados fictícios (computador ou celular) */
async function abrirPrograma({ celular = false, largura = 1280, altura = 900 } = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', locale: 'pt-BR', timezoneId: 'America/Fortaleza', ...(celular ? { viewport: { width: largura, height: altura }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: largura, height: altura } }) });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => {
    const u = r.request().url();
    if (/jspdf(\.umd)?(\.min)?\.js/.test(u) && !/autotable/.test(u)) return LIB_PDF ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(LIB_PDF) }) : r.abort();
    if (/autotable/.test(u)) return LIB_TAB ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(LIB_TAB) }) : r.abort();
    return r.abort();
  });
  const page = await ctx.newPage();
  page.erros = [];
  page.on('pageerror', (e) => { const m = String(e && e.message); if (!/jspdf|autotable|Chart|XLSX|net::|Failed to fetch/i.test(m)) page.erros.push(m.slice(0, 300)); });
  await page.addInitScript(({ codigo, docs }) => {
    // eslint-disable-next-line no-eval
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/#/setores');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true, null, { timeout: 60000 });
  await espera(1000);
  return { page, ctx };
}
const vidro = async (page, ligado) => {
  await page.evaluate((v) => { try { definirVidro(v); } catch (e) {} }, ligado);
  await page.waitForFunction((v) => document.documentElement.classList.contains('vis-vc') === v, ligado, { timeout: 8000 });
  await espera(350);
};

/* registro de exemplo só na memória (para módulos que ainda não têm nenhum) */
const sintetizar = (page, mod) => page.evaluate((mod) => {
  const M = MODS[mod]; if (!M || typeof M.padrao !== 'function') return null;
  const id = 'ex_' + mod; const ja = (DATA[mod] || []).find((x) => x.id === id); if (ja) return id;
  const st = { ...M.padrao(), id }; const dia = hoje();
  (M.fields || []).forEach((f) => {
    if (f.sh) { try { if (!f.sh(st)) return; } catch (e) {} }
    if (st[f.k] !== undefined && st[f.k] !== '' && st[f.k] !== null && !['sel', 'lista'].includes(f.t)) return;
    const v0 = st[f.k];
    switch (f.t) {
      case 'sel': case 'lista': { let ops = []; try { ops = opcoesCampo(f, st); } catch (e) {} if (v0 && ops.some((o) => o[0] === v0)) break; const o = ops.find((x) => x[0] !== '' && x[0] != null); if (o) st[f.k] = o[0]; break; }
      case 'chk': { let ops = []; try { ops = opcoesCampo(f, st); } catch (e) {} if (ops[0]) st[f.k] = { [ops[0][0]]: true }; break; }
      case 'data': st[f.k] = dia; break; case 'mes': st[f.k] = dia.slice(0, 7); break; case 'hora': st[f.k] = '08:30'; break;
      case 'num': st[f.k] = 5; break; case 'moeda': st[f.k] = 123.45; break; case 'cpf': st[f.k] = '52998224725'; break; case 'cnpj': st[f.k] = '11222333000181'; break;
      case 'tel': st[f.k] = '99999990000'; break; case 'email': st[f.k] = 'exemplo@exemplo.com'; break; case 'area': st[f.k] = 'Observação de exemplo.'; break; case 'txt': st[f.k] = 'Exemplo'; break; default: break;
    }
    if (M.aoMudar) { try { M.aoMudar(st, f.k); } catch (e) {} }
  });
  st.criadoEm = new Date().toISOString(); st.criadoPor = 'u_DONO'; st.alteradoEm = st.criadoEm; st.alteradoPor = 'u_DONO';
  (DATA[mod] = DATA[mod] || []).push(st); return id;
}, mod);

const limpar = (page) => page.evaluate(() => {
  try {
    const g = typeof GAV !== 'undefined' && GAV; if (g) { g.sujo = false; fecharGaveta(); }
    const c = document.getElementById('camada'); if (c) c.innerHTML = '';
    if (window.JB_COMP1 && JB_COMP1.aberto()) JB_COMP1.fechar(false);
    document.querySelectorAll('.cpv-veu,.modal,.toast').forEach((m) => m.remove());
    JAN.min = []; renderBarraTrab();
    if (location.hash !== '#/setores') JBNAV.ir('#/setores');   /* sair da rota: abrir o mesmo lançamento de novo precisa de uma navegação de verdade */
  } catch (e) {}
}).then(() => espera(200));

/* abre a janela do lançamento; devolve o modo que realmente abriu: novo, editar ou ver (cadastros abrem direto, sem comprovante) */
async function abrir(page, mod, modo) {
  await limpar(page);
  if (modo === 'novo') await page.evaluate((m) => JBNAV.ir('#/' + m + '/novo'), mod);
  else {
    let id = await page.evaluate((m) => { const r = (DATA[m] || []).find((x) => x.id && !String(x.id).startsWith('ex_')); return r ? r.id : ''; }, mod);
    if (!id) id = await sintetizar(page, mod);
    await page.evaluate((a) => JBNAV.ir('#/' + a[0] + '/' + a[1]), [mod, id]);
    const que = await page.waitForFunction(() => document.querySelector('.cpv-veu .cpv-papel') ? 'c' : (document.querySelector('#camada .veu .gaveta') ? 'j' : false), null, { timeout: 6000, polling: 40 }).then((h) => h.jsonValue()).catch(() => '');
    if (que === 'c') {
      const quer = modo === 'ver' ? '[data-cpv-ver]' : '[data-cpv-ed]';
      const alvo = (await page.$('.cpv-veu ' + quer)) ? quer : '[data-cpv-ver]';
      await page.click('.cpv-veu ' + alvo);
    }
  }
  await page.waitForSelector('#camada .veu.jan .gaveta', { timeout: 8000 }).catch(async (e) => { throw new Error('a janela de ' + mod + ' (' + modo + ') não abriu: ' + JSON.stringify(await page.evaluate(() => ({ hash: location.hash, camada: (document.getElementById('camada') || {}).innerHTML.length, cpv: !!document.querySelector('.cpv-veu'), veu: (document.querySelector('#camada .veu') || {}).className }))) + ' ' + String(e.message).split('\n')[0]); });
  await espera(450);
  return page.evaluate(() => (document.querySelector('#camada .veu.jan') || { dataset: {} }).dataset.jmodo || '');
}

/* inventário dos controles da janela: o que existe, se aparece (tem caixa e não está invisível) e, se pedido, se dá para clicar */
const inventario = (page, clique) => page.evaluate((clique) => {
  const raiz = document.querySelector('#camada .veu.jan'); if (!raiz) return null;
  const sel = 'button,a[href],input,select,textarea,[data-acao],[data-fechar],[data-jan],[data-aba],[data-jbh]';
  const lista = [];
  raiz.querySelectorAll(sel).forEach((e) => {
    if (e.closest('[hidden]')) return;
    const cs = getComputedStyle(e);
    const aparece = e.getClientRects().length > 0 && cs.visibility !== 'hidden';
    const chave = [e.tagName, e.type || '', e.dataset.k || '', e.dataset.acao || '', e.hasAttribute('data-fechar') ? 'F' : '', e.dataset.aba || '', e.dataset.jan || '', e.dataset.jbh || '', e.id || '', (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), e.getAttribute('aria-label') || ''].join('|');
    let cl = 'nao-pedido';
    if (clique && aparece && cs.pointerEvents !== 'none' && e.type !== 'file' && e.type !== 'hidden') {
      e.scrollIntoView({ block: 'center', inline: 'center' });
      const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) cl = 'fora-da-tela';
      else {
        const h = document.elementFromPoint(x, y); const lb = e.closest('label');
        cl = h && (h === e || e.contains(h) || (lb && lb.contains(h))) ? 'ok' : 'coberto por ' + (h ? h.tagName.toLowerCase() + '.' + String(h.className).slice(0, 30) : 'nada');
      }
      /* V245 (janelas compactas do Setor Pessoal, só no visual novo): uma escolha curta vira uma fileira de botões; o <select> de sempre
         continua no formulário, escondido atrás dela, e é ele que guarda o valor. Vale como "dá para clicar" quando existe um botão
         para CADA opção do select e os botões recebem o clique. */
      if (cl !== 'ok' && e.tagName === 'SELECT' && e.classList.contains('vdp-selhid')) {
        const box = e.nextElementSibling; const ops = [...e.options].filter((o) => o.value !== '').map((o) => o.value);
        const bts = box && box.classList.contains('vdp-jseg') ? [...box.querySelectorAll('button[data-v]')] : [];
        const cobre = ops.length > 0 && ops.every((v) => bts.some((b) => b.dataset.v === v));
        const b0 = bts[0]; let toca = false;
        if (cobre && b0) { b0.scrollIntoView({ block: 'center', inline: 'center' }); const rb = b0.getBoundingClientRect(); const hb = document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2); toca = !!hb && (hb === b0 || b0.contains(hb)); }
        if (cobre && toca) cl = 'ok';
      }
    }
    lista.push({ chave, aparece, opaco: Number(cs.opacity) > 0.05, clicavel: cs.pointerEvents !== 'none', cl });
  });
  return lista;
}, clique);

/* V245 (23/12/2026 nesta conferência): as janelas compactas do Setor Pessoal guardam parte dos campos em "Mais campos" (um <details>, os
   MESMOS campos, movidos) e a Nova admissão mostra os campos em 4 passos. Antes de conferir, abre o "Mais campos" e diz quantos passos há
   e quais seções (legendas) o formulário tem. */
const v245Abrir = (page) => page.evaluate(() => { const v = document.querySelector('#camada .veu.jan'); if (!v) return { passos: 0, secoes: [] };
  v.querySelectorAll('details.vdp-jmais').forEach((d) => { d.open = true; });
  return { passos: v.querySelectorAll('button[data-vdp-passo]').length, secoes: [...v.querySelectorAll('fieldset.sec > legend')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()) }; });
const v245Passo = (page, i) => page.evaluate((i) => { const b = document.querySelector('#camada .veu.jan button[data-vdp-passo="' + i + '"]'); if (b) b.click(); }, i);
/* botão de ação (data-acao): o desenho pode trocar o texto ("Salvar" vira "Confirmar férias"); o botão é o mesmo, então o texto sai da comparação */
const semTextoDaAcao = (chave) => { const p = chave.split('|'); if (p[3]) p[9] = ''; return p.join('|'); };

/* o cabeçalho da janela: ícone, modo e subtítulo */
const cabecalho = (page) => page.evaluate(() => {
  const v = document.querySelector('#camada .veu.jan'); if (!v) return null;
  const ic = v.querySelector('.v218-ic'), sub = v.querySelector('.jan-sub');
  return { modo: v.dataset.jmodo, icones: v.querySelectorAll('.v218-ic').length, icAparece: !!ic && getComputedStyle(ic).display !== 'none' && ic.getClientRects().length > 0, sub: sub ? sub.textContent.replace(/\s+/g, ' ').trim() : '', partes: sub ? sub.querySelectorAll('.jan-sub-m,.jan-sub-s,.jan-sub-k').length : 0, chip: sub && sub.querySelector('.jan-sub-k') ? sub.querySelector('.jan-sub-k').textContent.trim() : '' };
});

const JANELAS = [
  ['consumos', ['ver']],
  ['fTitulos', ['novo', 'editar', 'ver']],
  ['horasExtras', ['novo', 'editar', 'ver']],
  ['ferias', ['novo', 'editar', 'ver']],
  ['funcionarios', ['novo', 'editar', 'ver']],
  ['almItens', ['novo', 'editar', 'ver']],
  ['clientes', ['novo', 'editar', 'ver']],
  ['produtos', ['novo', 'editar', 'ver']],
  ['pmaromba', ['novo', 'editar', 'ver']],
  ['pfornadas', ['novo', 'editar', 'ver']],
];
const CHIP = { novo: 'novo lançamento', editar: 'editando registro', ver: 'somente consulta' };

try {
  /* ============ blocos no programa ============ */
  const fonte = readFileSync(join(RAIZ, 'saida/claude.html'), 'utf8');
  ok(fonte.split('<style id="v218-lancamento-janela">').length === 2, 'o estilo da janela (V218) está no programa, uma vez só');
  ok(fonte.split('<style id="v218-comprovante-css">').length === 2, 'o estilo do comprovante (V218) está no programa, uma vez só');

  /* ============ (a) computador, visual de sempre ============ */
  console.log('\n(a) visual de sempre: a janela é a mesma');
  const D = await abrirPrograma();
  const pg = D.page;
  await vidro(pg, false);
  const sem = {}; // visual de sempre: "módulo|modo que abriu" -> controles e cabeçalho
  const comparacao = [];
  for (const [mod, modos] of JANELAS) {
    for (const m of modos) {
      const real = await abrir(pg, mod, m);
      const k = mod + '|' + real; if (sem[k]) continue;
      sem[k] = { inv: await inventario(pg, false), cab: await cabecalho(pg) };
      /* o CSS da V218 desligado e ligado: nenhum estilo calculado muda sem o visual novo */
      const dif = await pg.evaluate(() => {
        const alvos = ['#camada .veu.jan', '.gaveta', '.gav-cab', '.gav-cab h2', '.jan-sub', '.jan-sub-m', '.jan-sub-k', '.jan-bt', '.gav-cab .x', '.abas', '.abas button', '.gav-corpo', 'fieldset.sec', 'fieldset.sec>legend', '.campos', '.cmp', '.cmp label', '.cmp input', '.cmp select', '.cmp textarea', 'nav.v82-secoes', 'nav.v82-secoes button', '.gav-pe', '.gav-pe .btn', '.gav-pe .btn.pri', '.gav-pe .esq .btn'];
        const alvo = (s) => (s.startsWith('#camada') ? document.querySelector(s) : document.querySelector('#camada .veu.jan ' + s));
        const foto = () => alvos.map((s) => { const e = alvo(s); if (!e) return s + ': (nada)'; const cs = getComputedStyle(e); const o = []; for (const p of cs) o.push(p + '=' + cs.getPropertyValue(p)); return s + ': ' + o.join(';'); });
        const st = document.getElementById('v218-lancamento-janela');
        /* o ícone novo só aparece no visual novo; sem o bloco ele ficaria solto e empurraria o título: o teste o mantém escondido nas duas fotos */
        const ic = document.querySelector('#camada .veu.jan .v218-ic'); const d0 = ic ? ic.style.display : ''; if (ic) ic.style.display = 'none';
        const a = foto(); st.disabled = true; const b = foto(); st.disabled = false; if (ic) ic.style.display = d0;
        return a.map((x, i) => (x === b[i] ? null : alvos[i])).filter(Boolean);
      });
      comparacao.push([k, dif]);
    }
  }
  const dif = comparacao.filter(([, d]) => d.length);
  ok(comparacao.length >= 20 && !dif.length, 'o CSS da V218 não muda nenhum estilo da janela sem o visual novo (' + comparacao.length + ' janelas)' + (dif.length ? ' — mudou em: ' + dif.map(([k, d]) => k + ' ' + d.join(',')).join(' · ') : ''));
  const escondido = await pg.evaluate(() => { const i = document.querySelector('#camada .veu.jan .v218-ic'); return !!i && getComputedStyle(i).display === 'none'; });
  ok(escondido, 'o ícone novo do cabeçalho só aparece no visual novo');
  const subs = Object.entries(sem).map(([k, v]) => [k, v.cab]);
  ok(subs.every(([k, c]) => c && c.sub.endsWith(CHIP[c.modo]) && c.partes >= 2 && c.icones === 1), 'o subtítulo da janela diz o mesmo de sempre (módulo · modo) e o ícone é um só');
  ok(subs.every(([k, c]) => k.endsWith('|' + c.modo)), 'cada janela marca o seu modo (novo, editar, ver)');

  /* ============ (b) computador, visual novo ============ */
  console.log('\n(b) visual novo: todos os controles continuam aparecendo e clicáveis');
  await vidro(pg, true);
  let total = 0; const perdas = []; const cobertos = []; const vistos = new Set();
  for (const [mod, modos] of JANELAS) {
    for (const m of modos) {
      const real = await abrir(pg, mod, m);
      const k = mod + '|' + real; if (!sem[k] || vistos.has(k)) continue; vistos.add(k);
      const v245 = await v245Abrir(pg); await espera(200);
      /* janela em passos (Nova admissão): confere passo a passo e junta; o que aparece em todos os passos (cabeçalho, rodapé) conta uma vez */
      const invs = [];
      if (v245.passos) { for (let i = 0; i < v245.passos; i++) { await v245Passo(pg, i); await espera(250); invs.push(await inventario(pg, true)); } await v245Passo(pg, 0); await espera(150); }
      else invs.push(await inventario(pg, true));
      const cab = await cabecalho(pg);
      const antes = new Map(); sem[k].inv.filter((c) => c.aparece && c.opaco && c.clicavel).forEach((c) => { const q = semTextoDaAcao(c.chave); antes.set(q, (antes.get(q) || 0) + 1); });
      const depois = new Map();
      invs.forEach((lista) => { const m1 = new Map(); lista.filter((c) => c.aparece && c.opaco && c.clicavel).forEach((c) => { const q = semTextoDaAcao(c.chave); m1.set(q, (m1.get(q) || 0) + 1); }); m1.forEach((n, q) => depois.set(q, Math.max(depois.get(q) || 0, n))); });
      for (const [c, n] of antes) { total++; if ((depois.get(c) || 0) >= n) continue;
        /* o trilho das seções ("1 · Identificação") some na janela em passos: vale se a seção continua no formulário, com o mesmo nome */
        const secao = v245.passos ? /^BUTTON\|button\|\|\|\|\|\|\|\|\d+ · (.+)\|$/.exec(c) : null;
        if (secao && v245.secoes.includes(secao[1])) continue;
        perdas.push(k + ' › ' + c); }
      invs.forEach((lista) => lista.filter((c) => c.aparece && c.cl !== 'ok' && c.cl !== 'nao-pedido').forEach((c) => cobertos.push(k + ' › ' + c.chave + ' (' + c.cl + ')')));
      if (!(cab && cab.icAparece && cab.icones === 1 && cab.modo === real && cab.chip === CHIP[real] && cab.sub === sem[k].cab.sub)) perdas.push(k + ' › cabeçalho novo (' + JSON.stringify(cab) + ')');
      if (FOTOS && ['consumos|ver', 'fTitulos|editar', 'funcionarios|editar', 'clientes|novo'].includes(k)) await pg.screenshot({ path: join(FOTOS, 'v218-' + k.replace('|', '-') + '.png') });
    }
  }
  ok(vistos.size >= 20, 'janelas conferidas no visual novo: ' + vistos.size);
  ok(!perdas.length, 'nenhum controle do visual de sempre sumiu, ficou invisível ou sem clique no visual novo (' + total + ' controles)' + (perdas.length ? ' — faltou: ' + perdas.slice(0, 8).join(' · ') : ''));
  ok(!cobertos.length, 'todo controle da janela recebe o clique (nada fica coberto pelo cabeçalho, pelo trilho ou pelo rodapé)' + (cobertos.length ? ' — coberto: ' + cobertos.slice(0, 8).join(' · ') : ''));
  /* V245: o botão da fileira muda mesmo o <select> de sempre (é ele que o Salvar lê) */
  await abrir(pg, 'horasExtras', 'novo');
  const seg = await pg.evaluate(() => { const sel = document.querySelector('#camada .veu.jan select[data-k="tipoDia"]'); const box = sel && sel.nextElementSibling; if (!sel || !box || !box.classList.contains('vdp-jseg')) return null;
    const b = [...box.querySelectorAll('button[data-v]')].find((x) => x.dataset.v === 'Domingo'); if (!b) return null; const antes = sel.value; b.click(); return { antes, depois: sel.value, marcado: b.getAttribute('aria-pressed') }; });
  ok(!!seg && seg.depois === 'Domingo' && seg.marcado === 'true', 'V245: tocar em "Domingo" na fileira de botões grava "Domingo" no campo Tipo de dia de sempre (' + JSON.stringify(seg) + ')');
  /* ações da ficha do funcionário */
  await abrir(pg, 'funcionarios', 'editar');
  const atalhos = await pg.evaluate(() => [...document.querySelectorAll('#camada .gav-pe .esq [data-acao="atalho"]')].map((b) => b.textContent.trim()));
  ok(atalhos.length >= 8, 'ficha do funcionário: as ações de atalho continuam todas lá (' + atalhos.length + ': ' + atalhos.join(', ') + ')');
  /* o trilho das partes e o quadro de andamento (V206) */
  const trilho = await pg.evaluate(() => { const n = document.querySelector('#camada .veu.jan nav.v82-secoes'); return n ? { botoes: n.querySelectorAll('button').length, prog: !!n.querySelector('.vc-prog'), selos: n.querySelectorAll('button[data-vcst]').length } : null; });
  ok(trilho && trilho.botoes >= 4 && trilho.prog && trilho.selos >= 4, 'trilho das partes com o quadro de andamento (V206) continua na ficha do funcionário');
  /* abrir a mesma janela de novo não duplica nada */
  await abrir(pg, 'funcionarios', 'editar');
  const cab2 = await cabecalho(pg);
  ok(cab2 && cab2.icones === 1 && cab2.partes === 3, 'abrir de novo não duplica o ícone nem as partes do subtítulo');

  /* ============ (d) Salvar e Excluir ============ */
  console.log('\n(d) Salvar e Excluir pedem o mesmo de antes');
  const rodarSalvar = async () => {
    const out = {};
    for (const mod of ['fTitulos', 'funcionarios', 'clientes', 'produtos', 'almItens', 'horasExtras']) {
      await abrir(pg, mod, 'novo');
      const n0 = await pg.evaluate((m) => (DATA[m] || []).length, mod);
      await pg.click('#camada [data-acao="salvar"]'); await espera(450);
      out[mod] = await pg.evaluate((a) => ({ antes: a[1], depois: (DATA[a[0]] || []).length, erros: document.querySelectorAll('#camada .cmp.erro').length, aberta: !!document.querySelector('#camada .veu.jan .gaveta'), aviso: [...document.querySelectorAll('.toast')].map((t) => t.innerText.replace(/\s+/g, ' ')).join('|') }), [mod, n0]);
    }
    for (const mod of ['fTitulos', 'horasExtras', 'ferias', 'pmaromba']) {
      await abrir(pg, mod, 'editar');
      const n0 = await pg.evaluate((m) => (DATA[m] || []).length, mod);
      const tem = !!(await pg.$('#camada .gav-pe [data-acao="excluir"]'));
      let pergunta = '', depoisCancel = null;
      if (tem) {
        await pg.click('#camada .gav-pe [data-acao="excluir"]'); await espera(300);
        pergunta = await pg.evaluate(() => { const m = document.querySelector('.modal'); return m ? m.innerText.replace(/\s+/g, ' ') : ''; });
        if (await pg.$('.modal [data-r="0"]')) await pg.click('.modal [data-r="0"]');
        await espera(300);
        depoisCancel = await pg.evaluate((a) => ({ n: (DATA[a] || []).length, aberta: !!document.querySelector('#camada .veu.jan .gaveta') }), mod);
      }
      out[mod + ' excluir'] = { tem, n0, pergunta, depoisCancel };
    }
    return out;
  };
  const comVc = await rodarSalvar();
  await vidro(pg, false);
  const semVc = await rodarSalvar();
  const mesmo = JSON.stringify(comVc) === JSON.stringify(semVc);
  ok(mesmo, 'Salvar (formulário vazio) e Excluir respondem igual com o visual novo e com o de sempre' + (mesmo ? '' : ' — ' + JSON.stringify(comVc).slice(0, 300)));
  ok(Object.entries(comVc).filter(([k]) => !k.includes('excluir')).every(([, v]) => v.erros > 0 && v.depois === v.antes && v.aberta && /Não foi salvo/.test(v.aviso)), 'formulário vazio é recusado como antes: avisa o que falta, não grava, a janela continua aberta');
  ok(Object.entries(comVc).filter(([k]) => k.includes('excluir')).every(([, v]) => v.tem && /Tem certeza/.test(v.pergunta) && v.depoisCancel && v.depoisCancel.n === v.n0 && v.depoisCancel.aberta), 'Excluir pergunta antes; ao cancelar nada é apagado');
  await vidro(pg, true);

  /* ============ (e) o defeito de "Dados" ============ */
  console.log('\n(e) aba "Dados" não apaga mais o formulário (correção separada)');
  for (const mod of ['horasExtras', 'funcionarios', 'clientes']) {
    const real = await abrir(pg, mod, 'editar');
    const e = () => pg.evaluate(() => ({ campos: document.querySelectorAll('#camada [data-k]').length, frm: !!document.querySelector('#camada #frm'), dados: !document.querySelector('#camada [data-painel="0"]').hidden, hist: !document.querySelector('#camada [data-painel="1"]').hidden }));
    const a = await e();
    const alvo = await pg.evaluate(() => { const c = [...document.querySelectorAll('#camada #frm input[data-k]')].find((x) => !x.disabled && !x.readOnly && ['text', 'number', ''].includes(x.type)); if (!c) return null; c.value = c.type === 'number' ? '7' : 'Valor de teste'; c.dispatchEvent(new Event('input', { bubbles: true })); return c.dataset.k + '=' + c.value; });
    await pg.click('#camada .abas button[data-aba="1"]'); await espera(200);
    const h = await e();
    await pg.click('#camada .abas button[data-aba="0"]'); await espera(200);
    const d = await e();
    const guardou = alvo ? await pg.evaluate((x) => { const i = x.indexOf('='); const c = document.querySelector('#camada #frm [data-k="' + x.slice(0, i) + '"]'); return !!c && c.value === x.slice(i + 1); }, alvo) : true;
    ok(real === 'editar' && a.campos > 0 && h.hist && !h.dados && d.campos === a.campos && d.frm && d.dados && !d.hist && guardou, mod + ': Dados → Histórico → Dados volta com os ' + a.campos + ' campos' + (alvo ? ' e o valor digitado' : '') + ' (agora: ' + d.campos + ')');
    await pg.click('#camada .abas button[data-aba="0"]'); await espera(150);
    const d2 = await e();
    ok(d2.campos === a.campos && d2.frm, mod + ': clicar em Dados estando em Dados também não apaga nada');
  }
  ok(!pg.erros.length, 'nenhum erro de programa no computador' + (pg.erros.length ? ': ' + pg.erros.slice(0, 3).join(' | ') : ''));

  /* ============ (f) comprovante ============ */
  console.log('\n(f) comprovante um pouco mais bonito, com os mesmos textos e botões');
  const pegarCpv = () => pg.evaluate(() => { const v = document.querySelector('.cpv-veu'); return v ? { texto: v.innerText.replace(/\s+/g, ' ').trim(), botoes: [...v.querySelectorAll('button')].map((b) => b.textContent.trim() + '|' + [...b.attributes].map((x) => x.name).filter((n) => n.startsWith('data-cpv')).join(',')) } : null; });
  for (const mod of ['fTitulos', 'consumos']) {
    await limpar(pg);
    const rid = await pg.evaluate((m) => { const r = (DATA[m] || []).find((x) => x.id); return r ? r.id : ''; }, mod);
    await pg.evaluate((a) => JBNAV.ir('#/' + a[0] + '/' + a[1]), [mod, rid]);
    await pg.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 }); await espera(350);
    const cA = await pegarCpv();
    await pg.keyboard.press('Tab'); await espera(120);   /* foco pelo teclado: é quando o anel aparece */
    const est = await pg.evaluate(() => {
      const q = (s) => document.querySelector('.cpv-veu ' + s); const out = {};
      /* selo da situação sem tom (o "azul solto" de antes): um selo de prova, tirado logo depois */
      const sonda = document.createElement('span'); sonda.className = 'cpv-st'; q('.cpv-tit').appendChild(sonda); out.selo = getComputedStyle(sonda).backgroundColor; sonda.remove();
      const foco = document.querySelector('.cpv-veu :focus-visible'); out.anel = foco ? getComputedStyle(foco).boxShadow : '';
      out.titulo = getComputedStyle(q('.cpv-tit h2')).color;
      out.faixa = getComputedStyle(q('.cpv-papel'), '::before').backgroundImage;
      return out;
    });
    await pg.evaluate(() => { document.getElementById('v218-comprovante-css').disabled = true; }); await espera(120);
    const cB = await pegarCpv();
    await pg.evaluate(() => { document.getElementById('v218-comprovante-css').disabled = false; });
    ok(cA && cB && cA.texto === cB.texto && JSON.stringify(cA.botoes) === JSON.stringify(cB.botoes) && cA.botoes.length >= 5, mod + ': o comprovante diz e oferece o mesmo com e sem o estilo novo (' + (cA ? cA.botoes.length : 0) + ' botões)');
    ok(est.anel && !/200,\s*16,\s*26/.test(est.anel) && est.selo !== 'rgb(234, 240, 246)' && /gradient/.test(est.faixa) && est.titulo === 'rgb(24, 55, 86)', mod + ': anel de foco sem o vermelho fixo, selo neutro no lugar do azul solto, título e faixa no padrão da Ficha');
  }
  await limpar(pg);
  await D.ctx.close();

  /* ============ (c) celular ============ */
  console.log('\n(c) celular: sem rolagem para o lado');
  for (const [w, h] of [[390, 800], [360, 740]]) {
    const C = await abrirPrograma({ celular: true, largura: w, altura: h });
    await vidro(C.page, true);
    const largos = []; let n = 0; const feitos = new Set();
    for (const [mod, modos] of JANELAS) {
      for (const m of modos) {
        const real = await abrir(C.page, mod, m);
        const k = mod + '|' + real; if (feitos.has(k)) continue; feitos.add(k); n++;
        const r = await C.page.evaluate(() => {
          const g = document.querySelector('#camada .veu.jan .gaveta'); const f = (e) => !!e && e.scrollWidth > e.clientWidth + 1;
          const x = document.querySelector('#camada .veu.jan .gav-cab .x'); const rx = x ? x.getBoundingClientRect() : null;
          const s = document.querySelector('#camada .veu.jan [data-acao="salvar"]');
          return { pagina: document.documentElement.scrollWidth > innerWidth + 1, gaveta: f(g), cab: f(g && g.querySelector('.gav-cab')), corpo: f(g && g.querySelector('.gav-corpo')), pe: f(g && g.querySelector('.gav-pe')), xDentro: !!rx && rx.right <= innerWidth + 0.5 && rx.left >= 0, salvarDentro: s ? (() => { const b = s.getBoundingClientRect(); return b.left >= -0.5 && b.right <= innerWidth + 0.5; })() : true };
        });
        if (r.pagina || r.gaveta || r.cab || r.corpo || r.pe || !r.xDentro || !r.salvarDentro) largos.push(k + ' ' + JSON.stringify(r));
        if (FOTOS && ['fTitulos|editar', 'funcionarios|editar'].includes(k)) await C.page.screenshot({ path: join(FOTOS, 'v218-cel' + w + '-' + k.replace('|', '-') + '.png') });
      }
    }
    ok(n >= 20 && !largos.length, w + 'x' + h + ': ' + n + ' janelas sem rolar para o lado, com o X e o Salvar dentro da tela' + (largos.length ? ' — ' + largos.slice(0, 4).join(' · ') : ''));
    /* comprovante no celular */
    await limpar(C.page);
    const rid = await C.page.evaluate(() => { const r = (DATA.fTitulos || []).find((x) => x.id); return r ? r.id : ''; });
    await C.page.evaluate((i) => JBNAV.ir('#/fTitulos/' + i), rid);
    await C.page.waitForSelector('.cpv-veu .cpv-papel', { timeout: 8000 }); await espera(350);
    const cp = await C.page.evaluate(() => { const f = (e) => !!e && e.scrollWidth > e.clientWidth + 1; return { pagina: document.documentElement.scrollWidth > innerWidth + 1, cpv: f(document.querySelector('.cpv')), bandeja: f(document.querySelector('.cpv-bandeja')), pe: f(document.querySelector('.cpv-pe')) }; });
    ok(!cp.pagina && !cp.cpv && !cp.bandeja && !cp.pe, w + 'x' + h + ': o comprovante não rola para o lado');
    if (FOTOS) await C.page.screenshot({ path: join(FOTOS, 'v218-cel' + w + '-comprovante.png') });
    ok(!C.page.erros.length, w + 'x' + h + ': nenhum erro de programa' + (C.page.erros.length ? ': ' + C.page.erros.slice(0, 3).join(' | ') : ''));
    await C.ctx.close();
  }
} catch (e) {
  console.error(e); falhas++;
} finally {
  await browser.close(); http.close();
}
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
