#!/usr/bin/env node
// Teste de ponta a ponta da Área do funcionário no celular (V263, p. 264 do desenho Vidro claro). Dados FICTÍCIOS, só em memória:
// nada aqui fala com o banco real.
// Parte 1 (DP, programa REAL saida/claude.html com o banco central simulado scripts/lib/servidor-falso.mjs):
//   menu, busca e pendência dos pedidos; tela "Pedidos dos funcionários" (filtros, abrir pelo endereço, responder, recusar
//   exige motivo, aprovar o vale lança em Vales e adiantamentos uma vez só); tela "Área do funcionário" no Claude (só aviso)
//   e na nuvem (criar login, senha que vale direto, envio pelo WhatsApp, tirar e devolver o acesso sem apagar nada).
// Parte 2 (celular do funcionário, dist/funcionario.html com o servidor imitado): entrada, login que não é de funcionário,
//   passagem vinda da página principal, ponto do mês, troca de mês, dias do mês, holerites e PDF, férias e assinatura do
//   aviso, pedidos (vale sem duplicar mesmo com a conexão caindo, atestado com foto, correção de ponto), resposta do DP,
//   só funções jb_func_* chamadas e sair apaga a sessão.
//
// Uso: node scripts/construir.mjs && node scripts/testar-portal-funcionario.mjs
// FOTOS=<pasta> guarda capturas das telas.
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const exigir = createRequire(import.meta.url);
const { chromium } = exigir('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const mesAnt = (() => { const a = +mes.slice(0, 4), m = +mes.slice(5, 7) - 1; return m ? a + '-' + String(m).padStart(2, '0') : (a - 1) + '-12'; })();
const agora = new Date().toISOString();
const ped = (o) => ({ tipo: 'pedido', st: 'aberto', criadoEm: agora, criadoPor: 'u_func1', alteradoEm: agora, alteradoPor: 'u_func1', hist: [{ em: agora, por: 'u_func1', acao: 'pediu pelo celular' }], ...o });
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono Teste', papel: 'admin', ativo: true }],
  ['funcionarios', 'f_t1', { id: 'f_t1', nome: 'Funcionário Teste Um', matricula: '901', situacao: 'Ativo', cargo: 'Forneiro', setor: 'Produção', admissao: '2025-01-02' }],
  ['funcionarios', 'f_t2', { id: 'f_t2', nome: 'Funcionária Teste Dois', matricula: '902', situacao: 'Ativo', cargo: 'Ajudante', setor: 'Produção', admissao: '2025-03-04' }],
  ['funcionarios', 'f_t3', { id: 'f_t3', nome: 'Funcionário Teste Três', matricula: '903', situacao: 'Ativo', cargo: 'Prensa', setor: 'Produção', admissao: '2025-05-06' }],
  ['dpPortal', 'ac_f_t2', { id: 'ac_f_t2', tipo: 'acesso', funcionarioId: 'f_t2', userId: '00000000-0000-4000-8000-0000000000f2', usuario: 'teste.dois', situacao: 'Ativo', criadoEm: agora, criadoPor: 'u_DONO', alteradoEm: agora, alteradoPor: 'u_DONO' }],
  ['dpPortal', 'pd_testeVale00000001', ped({ id: 'pd_testeVale00000001', funcionarioId: 'f_t2', pedido: 'vale', valor: 150, motivo: 'Conta de luz' })],
  ['dpPortal', 'pd_testePonto0000001', ped({ id: 'pd_testePonto0000001', funcionarioId: 'f_t2', pedido: 'mensagem', assunto: 'Correção de ponto', texto: 'Dia 10/12 (quarta-feira): esqueci de marcar a saída, saí às 17:00' })],
  ['dpPortal', 'pd_testeAtest0000001', ped({ id: 'pd_testeAtest0000001', funcionarioId: 'f_t2', pedido: 'atestado', de: hoje, ate: hoje, foto: { id: '0123456789abcdef0123456789abcdef', nome: 'atestado.jpg', tipo: 'image/jpeg', tam: 1000 } })],
  ['dpPortal', 'pd_testeVelho0000001', ped({ id: 'pd_testeVelho0000001', funcionarioId: 'f_t2', pedido: 'mensagem', assunto: 'Documento', texto: 'Preciso de: Declaração de trabalho.', st: 'atendido', resposta: 'Pronta, pegue no escritório.', respondidoEm: agora, respondidoPor: 'u_DONO' })]];

const TIPOS_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TIPOS_MIME[(p.match(/\.[a-z]+$/) || [''])[0]] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const browser = await chromium.launch();
let falhas = 0, total = 0;
const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  /* ======================= Parte 1: DP ======================= */
  console.log('Área do funcionário · lado do DP (programa real, banco simulado)');
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ((document.querySelector('.veu .modal') || {}).textContent || '—').slice(0, 200)); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      janela: async () => { await T.esperar(() => document.querySelector('.veu .modal')); return document.querySelector('.veu .modal'); },
      ok: async () => { const b = document.querySelector('.veu .modal [data-ok]'); if (b._jbClique) await T.dorme(Math.max(0, 760 - (Date.now() - b._jbClique))); b.click(); await T.esperar(() => !b.isConnected || !document.querySelector('.veu .modal') || !document.querySelector('.veu .modal .fp-erro').hidden, 10000); await T.dorme(150); },
      erroJ: () => { const e = document.querySelector('.veu .modal .fp-erro'); return e && !e.hidden ? e.textContent : ''; },
      fechar: async () => { const b = document.querySelector('.veu .modal [data-r]'); if (b) b.click(); await T.dorme(150); },
      campo: (id, v) => { const el = document.querySelector('.veu .modal #' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(350); },
      ir: async (h, sel) => { JBNAV.ir(h); await T.esperar(() => location.hash === h.split('/').slice(0, 2).join('/') || location.hash === h); if (sel) await T.esperar(() => document.querySelector(sel)); await T.dorme(200); },
      P: (id) => T.banco('dpPortal').find((x) => x.id === id),
    };
  });
  const foto = async (nome) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, nome), fullPage: true }); };

  /* 1. o bloco carregou, a coleção nova chegou do banco e aparece no menu, na busca e nas pendências */
  const p1 = await page.evaluate(async () => {
    await T.esperar(() => window.DP_PORTAL_V263 && DP_PORTAL_V263.pedidos().length === 4);
    return { ped: DP_PORTAL_V263.pedidos().length, ac: DP_PORTAL_V263.acessos().length, ab: DP_PORTAL_V263.abertos(),
      menu: MITENS.filter((x) => x.m === 'funcArea' || x.m === 'funcPedidos').map((x) => x.g + ' › ' + x.l),
      busca: pqEntradas().filter((e) => /funcionário/i.test(e.t) && /^#\/func/.test(e.h || '')).map((e) => e.t),
      pend: (window.LEMBRETES_V61() || []).filter((x) => x.mod === 'funcPedidos').map((x) => x.titulo + ' · ' + x.det + ' · ' + x.prio).join(' | ') };
  });
  ok(p1.ped === 4 && p1.ac === 1 && p1.ab === 3, `a coleção dpPortal chega do banco: ${p1.ped} pedidos, ${p1.ac} acesso, ${p1.ab} esperando resposta`);
  ok(p1.menu.includes('Usuários e acessos › Área do funcionário (celular)') && p1.menu.includes('Início › Pedidos dos funcionários'), 'menu do Setor Pessoal: ' + p1.menu.join(' · '));
  ok(p1.busca.length === 2, 'a busca acha as duas telas novas: ' + p1.busca.join(' · '));
  ok(/3 pedidos de funcionários esperando resposta/.test(p1.pend) && /Funcionária Teste Dois: Vale de R\$\s150,00/.test(p1.pend) && /alta$/.test(p1.pend), 'botão PENDÊNCIAS: ' + p1.pend);

  /* 2. tela de pedidos: filtros e lista */
  const p2 = await page.evaluate(async () => {
    await T.ir('#/funcPedidos', 'tr[data-fpr]');
    const ab = document.querySelectorAll('tr[data-fpr]').length;
    document.querySelector('[data-fpp="todos"]').click(); await T.dorme(200);
    const todos = document.querySelectorAll('tr[data-fpr]').length;
    const sel = document.querySelector('#fpPT'); sel.value = 'Atestado'; sel.dispatchEvent(new Event('change')); await T.dorme(200);
    const at = document.querySelectorAll('tr[data-fpr]').length;
    const s2 = document.querySelector('#fpPT'); s2.value = ''; s2.dispatchEvent(new Event('change')); await T.dorme(150);
    document.querySelector('[data-fpp="aberto"]').click(); await T.dorme(150);
    return { ab, todos, at, txt: document.querySelector('#conteudo').innerText };
  });
  ok(p2.ab === 3 && p2.todos === 4 && p2.at === 1, `lista: ${p2.ab} esperando, ${p2.todos} no total, ${p2.at} atestado no filtro`);
  ok(/Funcionária Teste Dois/.test(p2.txt) && /Correção de ponto/.test(p2.txt), 'a lista mostra quem pediu e o quê');
  await foto('portal-01-pedidos.png');

  /* 3. abrir um pedido pelo endereço (#/funcPedidos/<id>): abre a janela e o endereço volta para a lista */
  const p3 = await page.evaluate(async () => {
    JBNAV.ir('#/funcPedidos/pd_testePonto0000001'); const m = await T.janela(); await T.dorme(300);
    const r = { h: location.hash, t: m.textContent };
    await T.fechar(); return r;
  });
  ok(p3.h === '#/funcPedidos' && /esqueci de marcar a saída/.test(p3.t), 'endereço de um pedido abre a janela de resposta e fica na lista');

  /* 4. recusar sem motivo: não deixa */
  const p4 = await page.evaluate(async () => {
    DP_PORTAL_V263.responder('pd_testePonto0000001'); await T.janela();
    T.campo('fpSt', 'recusado'); T.campo('fpR', ''); await T.ok();
    const e = T.erroJ(); await T.fechar(); return { e, st: T.P('pd_testePonto0000001').st };
  });
  ok(/escreva o motivo/i.test(p4.e) && p4.st === 'aberto', 'recusar sem escrever o motivo: a janela pede o motivo e nada é gravado');

  /* 5. responder a correção de ponto como atendida */
  const p5 = await page.evaluate(async () => {
    DP_PORTAL_V263.responder('pd_testePonto0000001'); await T.janela();
    T.campo('fpSt', 'atendido'); T.campo('fpR', 'Corrigido no ponto. Obrigado por avisar.'); await T.ok(); await T.sincronizado();
    const p = T.P('pd_testePonto0000001');
    return { st: p.st, r: p.resposta, por: p.respondidoPor, em: !!p.respondidoEm, hist: (p.hist || []).map((h) => h.acao).join(' > '), texto: p.texto, func: p.funcionarioId, log: T.banco('logs').length };
  });
  ok(p5.st === 'atendido' && p5.r === 'Corrigido no ponto. Obrigado por avisar.' && p5.por === 'u_DONO' && p5.em, 'resposta gravada: atendido, com o texto, quem e quando');
  ok(/pediu pelo celular > atendido: Corrigido/.test(p5.hist) && /esqueci de marcar/.test(p5.texto) && p5.func === 'f_t2', 'o histórico ganha a resposta e o pedido do funcionário fica como ele mandou');

  /* 6. aprovar o vale: lança UM vale em Vales e adiantamentos ligado ao pedido */
  const p6 = await page.evaluate(async () => {
    const antes = T.banco('vales').length;
    DP_PORTAL_V263.responder('pd_testeVale00000001'); const m = await T.janela();
    const temChk = !!m.querySelector('#fpV') && m.querySelector('#fpV').checked;
    T.campo('fpSt', 'aprovado'); T.campo('fpR', 'Aprovado. Sai na sexta.'); await T.ok(); await T.sincronizado();
    const p = T.P('pd_testeVale00000001'); const vs = T.banco('vales').filter((v) => v.pedidoPortalId === 'pd_testeVale00000001');
    /* abrir de novo e salvar de novo não lança outro */
    DP_PORTAL_V263.responder('pd_testeVale00000001'); const m2 = await T.janela(); const chk2 = !!m2.querySelector('#fpV');
    T.campo('fpR', 'Aprovado. Sai na sexta-feira.'); await T.ok(); await T.sincronizado();
    return { antes, temChk, chk2, st: p.st, valeId: p.valeId, n: vs.length, v: vs[0] && { f: vs[0].funcionarioId, valor: vs[0].valor, sit: vs[0].situacao, nat: vs[0].natureza, comp: vs[0].competenciaDesconto, id: vs[0].id },
      depois: T.banco('vales').filter((v) => v.pedidoPortalId === 'pd_testeVale00000001').length, r2: T.P('pd_testeVale00000001').resposta, ab: DP_PORTAL_V263.abertos() };
  });
  ok(p6.temChk && p6.st === 'aprovado' && p6.n === 1 && p6.v && p6.valeId === p6.v.id, `vale aprovado e lançado uma vez (${p6.n}) e ligado ao pedido`);
  ok(p6.v && p6.v.f === 'f_t2' && p6.v.valor === 150 && p6.v.sit === 'A descontar' && p6.v.nat === 'Desconta do pagamento' && p6.v.comp === new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 7), `o vale: ${p6.v && p6.v.valor} · ${p6.v && p6.v.sit} · ${p6.v && p6.v.nat} · desconta em ${p6.v && p6.v.comp}`);
  ok(!p6.chk2 && p6.depois === 1 && p6.r2 === 'Aprovado. Sai na sexta-feira.', 'responder de novo muda só a resposta: não aparece a opção de lançar e não duplica o vale');
  ok(p6.ab === 1, `sobra ${p6.ab} pedido esperando resposta`);
  await foto('portal-02-respondido.png');

  /* 7. Área do funcionário no Claude: mostra quem tem login, mas cria só na nuvem */
  const p7 = await page.evaluate(async () => {
    await T.ir('#/funcArea', '.fp-cards');
    const t = document.querySelector('#conteudo').innerText;
    return { aviso: /Logins são criados na nuvem/.test(t), cards: [...document.querySelectorAll('.fp-card b')].map((b) => b.textContent).join('/'), botoes: document.querySelectorAll('[data-fpa="criar"]').length,
      ligado: /teste\.dois/.test(t), passos: /Como ligar o login de um funcionário/.test(t), link: DP_PORTAL_V263.linkFunc() };
  });
  ok(p7.aviso && p7.botoes === 0, 'no Claude a tela avisa que o login é criado na nuvem e não mostra botões de criar');
  ok(p7.cards === '3/1/2' && p7.ligado, `cartões: ${p7.cards} (ativos/com login/sem login) e o login já ligado aparece`);
  ok(p7.passos && p7.link === 'https://jb-gestao-ceramica.netlify.app/funcionario.html', 'passo a passo na tela e o endereço do celular: ' + p7.link);

  /* 8. na nuvem (adaptador imitado): criar o login de um funcionário */
  const p8 = await page.evaluate(async () => {
    const C = window.__chamadas = [];
    window.JB_NUVEM_API = {
      rpc: async (fn, a) => { C.push(['rpc', fn, a]);
        if (fn === 'jb_func_logins') return T.banco('dpPortal').filter((d) => d.tipo === 'acesso' && d.userId).map((d) => ({ funcionarioId: d.funcionarioId, userId: d.userId, usuario: d.usuario, ativo: true, bloqueado: false, permissoes: 0, admin: false, situacao: d.situacao || 'Ativo', ultimoAcesso: new Date().toISOString() }));
        if (fn === 'jb_admin_usuarios') return [{ id: '00000000-0000-4000-8000-0000000000f2', usuario: 'teste.dois', nome: 'Funcionária Teste Dois', permissoes: {} }, { id: '00000000-0000-4000-8000-0000000000aa', usuario: 'teste.livre', nome: 'Login Livre Teste', permissoes: {} }];
        if (fn === 'jb_func_senha_definitiva') return { ok: true, usuario: 'x' };
        throw new Error('não previsto: ' + fn); },
      auth: async (acao, corpo) => { C.push(['auth', acao, corpo]);
        if (acao === 'criar-usuario') { if (corpo.usuario === 'teste.dois') throw new Error('Este usuário já existe.'); return { id: '00000000-0000-4000-8000-0000000000f1', usuario: corpo.usuario }; }
        if (acao === 'redefinir-senha') return { ok: true };
        throw new Error('não previsto: ' + acao); } };
    renderTela(); await T.esperar(() => document.querySelector('[data-fpa="criar"][data-id="f_t1"]'));
    await T.esperar(() => C.some((c) => c[1] === 'jb_func_logins'));
    document.querySelector('[data-fpa="criar"][data-id="f_t1"]').click(); const m = await T.janela();
    const sug = m.querySelector('#fpU').value, sen = m.querySelector('#fpS').value;
    T.campo('fpU', 'teste.dois'); await T.ok(); const eDup = T.erroJ();
    T.campo('fpU', 'teste.um'); T.campo('fpS', 'curta'); await T.ok(); const eCurta = T.erroJ();
    T.campo('fpS', 'SenhaTeste2026'); await T.ok(); await T.sincronizado();
    try { await T.esperar(() => /Pronto:/.test((document.querySelector('.veu .modal') || {}).textContent || '')); } catch (e) { throw new Error('não chegou ao "Pronto": ' + T.erroJ() + ' | chamadas ' + JSON.stringify(C.map((c) => c[1]))); }
    const pronto = document.querySelector('.veu .modal'); const wa = (pronto.querySelector('a[href^="https://wa.me/"]') || {}).href || '';
    const rt = pronto.textContent; await T.fechar();
    const ac = T.P('ac_f_t1');
    return { sug, sen: sen.length, eDup, eCurta, ac, wa: decodeURIComponent(wa), rt, criar: C.filter((c) => c[1] === 'criar-usuario').map((c) => c[2]), def: C.filter((c) => c[1] === 'jb_func_senha_definitiva').map((c) => c[2]) };
  });
  ok(p8.sug === 'funcionario.um' && p8.sen >= 8, `a janela já vem com usuário sugerido (${p8.sug}) e senha de ${p8.sen} caracteres`);
  ok(/Já existe alguém com o usuário "teste.dois"/.test(p8.eDup) && /pelo menos 8/.test(p8.eCurta), 'usuário repetido e senha curta: mensagens claras, nada é ligado');
  ok(p8.ac && p8.ac.tipo === 'acesso' && p8.ac.funcionarioId === 'f_t1' && p8.ac.userId === '00000000-0000-4000-8000-0000000000f1' && p8.ac.usuario === 'teste.um' && p8.ac.situacao === 'Ativo', 'login criado e ligado: dpPortal/ac_f_t1 com o login novo');
  ok(p8.criar.length === 2 && p8.criar[1].usuario === 'teste.um' && p8.criar[1].senhaInicial === 'SenhaTeste2026' && p8.criar[1].admin === false && p8.criar[1].nome === 'Funcionário Teste Um' && p8.def.length === 1 && p8.def[0].p_user === p8.ac.userId, 'login criado sem ser administrador e com a senha que vale direto (sem troca no primeiro acesso)');
  ok(/funcionario\.html/.test(p8.wa) && /Usuário: teste\.um/.test(p8.wa) && /Senha: SenhaTeste2026/.test(p8.wa) && /entra direto/.test(p8.rt), 'janela final: endereço, usuário e senha, com botão Enviar pelo WhatsApp');
  await foto('portal-03-area.png');

  /* 9. tirar o acesso (não apaga) e devolver */
  const p9 = await page.evaluate(async () => {
    await T.esperar(() => document.querySelector('[data-fpa="tirar"][data-id="f_t1"]'));
    document.querySelector('[data-fpa="tirar"][data-id="f_t1"]').click();
    await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]')); document.querySelector('.veu .modal [data-r="1"]').click(); await T.dorme(300); await T.sincronizado();
    const a1 = T.P('ac_f_t1');
    await T.esperar(() => document.querySelector('[data-fpa="religar"][data-id="f_t1"]'));
    document.querySelector('[data-fpa="religar"][data-id="f_t1"]').click(); await T.dorme(300); await T.sincronizado();
    const a2 = T.P('ac_f_t1');
    return { s1: a1 && a1.situacao, u1: a1 && a1.userId, s2: a2 && a2.situacao, n: T.banco('dpPortal').length, ped: T.banco('dpPortal').filter((d) => d.tipo === 'pedido').length };
  });
  ok(p9.s1 === 'Inativo' && p9.u1 && p9.s2 === 'Ativo' && p9.n === 6 && p9.ped === 4, `tirar o acesso marca Inativo sem apagar (${p9.n} documentos, ${p9.ped} pedidos guardados) e devolver religa`);

  /* 10. senha nova */
  const p10 = await page.evaluate(async () => {
    document.querySelector('[data-fpa="senha"][data-id="f_t2"]').click(); await T.janela();
    T.campo('fpN', 'OutraSenha2026'); await T.ok(); await T.dorme(300);
    const t = (document.querySelector('.veu .modal') || {}).textContent || ''; await T.fechar();
    return { c: window.__chamadas.filter((c) => c[1] === 'redefinir-senha').map((c) => c[2]), t };
  });
  ok(p10.c.length === 1 && p10.c[0].senhaNova === 'OutraSenha2026' && /teste\.dois/.test(JSON.stringify(p10.c[0]) + p10.t), 'Senha nova: troca a senha do login ligado');
  ok(erros.length === 0, 'DP sem erros de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
  await ctx.close();

  /* ======================= Parte 2: celular do funcionário ======================= */
  console.log('Área do funcionário · celular (nuvem/funcionario.html, servidor imitado)');
  const supa = exigir.resolve('@supabase/supabase-js/dist/umd/supabase.js');
  let jspdf = ''; try { jspdf = exigir.resolve('jspdf/dist/jspdf.umd.min.js'); } catch (e) {}
  const m = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
  const SB = 'https://kdsaslmlvjllgzbzsnxt.supabase.co';
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (sub) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, session_id: '00000000-0000-4000-8000-00000000b001' }) + '.assinatura';
  const U_FUNC = '00000000-0000-4000-8000-0000000000f2', U_OUTRO = '00000000-0000-4000-8000-0000000000cc';
  const S = { rpcs: [], rest: [], pedir: [], uploads: [], quedaPedir: 1, ponto: [], logout: 0,
    pedidos: [{ id: 'pd_celVelho000000001', pedido: 'mensagem', assunto: 'Documento', texto: 'Preciso de: Declaração de trabalho.', st: 'atendido', resposta: 'Pronta, pegue no escritório.', respondidoEm: agora, criadoEm: agora }],
    fer: { proximas: [{ id: 'fe_teste0001', inicio: hoje.slice(0, 8) + '28', fim: mes === '2026-12' ? '2027-01-26' : hoje, dias: 30, volta: '2027-01-27', pagarAte: hoje, avisoEm: hoje, situacao: 'Programada' }], anteriores: [{ id: 'fe_teste0000', inicio: '2025-12-01', fim: '2025-12-30', dias: 30 }] } };
  const tokenDe = (r) => { const a = (r.request().headers().authorization || '').split('.')[1]; try { return JSON.parse(Buffer.from(a, 'base64url').toString()).sub; } catch (e) { return ''; } };
  const ponto = (mm) => ({ mes: mm, hoje, agora: '10:00', jornada: { entrada: '07:00', saida: '17:00', intervalo: 60 },
    hojeDia: mm === mes ? { marcacoes: [{ data: hoje, hora: '07:02', k: 'entrada' }, { data: hoje, hora: '11:30', k: 'saidaIntervalo' }] } : {},
    marcacoes: mm === mes ? [{ data: hoje, hora: '07:02', k: 'entrada' }, { data: hoje, hora: '11:30', k: 'saidaIntervalo' }] : [],
    dias: mm === mes ? [{ data: mm + '-01', tipo: 'Presença normal', entrada: '07:00', saida: '17:00' }, { data: mm + '-02', tipo: 'Falta justificada' }] : [{ data: mm + '-03', tipo: 'Presença normal', entrada: '07:00', saida: '17:00' }],
    faltas: mm === mes ? { justificadas: 1, naoJustificadas: 0 } : {}, horasExtras: mm === mes ? { aprovadas: 2.5, pendentes: 1, lancamentos: 2 } : {}, producao: mm === mes ? [{ unidade: 'milheiros', quantidade: 12.5 }] : [] });
  const hol = [{ competencia: mes, situacao: 'Fechada', fechadoEm: hoje, matricula: '902', cargo: 'Ajudante', diasTrab: 22, faltas: 1, fixo: 2000, extras: 150, bruto: 2150, inss: 172, descVales: 150, descontos: 322, liquido: 1828, baseInss: 2150, fgts: 172 },
    { competencia: mesAnt, situacao: 'Paga', pagoEm: mesAnt + '-28', fixo: 2000, bruto: 2000, inss: 160, descontos: 160, liquido: 1840 }];
  await m.route('**/*', async (r) => {
    const u = r.request().url(), met = r.request().method();
    if (u.startsWith(base)) return r.continue();
    if (/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/.test(u)) return r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(supa, 'utf8') });
    if (/cdnjs\.cloudflare\.com\/ajax\/libs\/jspdf\//.test(u)) return jspdf ? r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(jspdf, 'utf8') }) : r.abort();
    if (!u.startsWith(SB)) return r.abort();
    let corpo = {}; try { corpo = JSON.parse(r.request().postData() || '{}'); } catch (e) { corpo = {}; }
    const json = (o, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
    const erroPg = (code, message) => json({ code, message, details: null, hint: null }, code === '42501' ? 403 : 400);
    if (u.endsWith('/functions/v1/jb-auth/login')) {
      if (corpo.usuario === 'teste.dois' && corpo.senha === 'SenhaTeste123') return json({ access_token: jwt(U_FUNC), refresh_token: 'rt-teste', expires_at: Math.floor(Date.now() / 1000) + 3600, usuario: 'teste.dois', nome: 'Funcionária Teste Dois', trocarSenha: false });
      if (corpo.usuario === 'teste.outro' && corpo.senha === 'SenhaTeste123') return json({ access_token: jwt(U_OUTRO), refresh_token: 'rt-teste', expires_at: Math.floor(Date.now() / 1000) + 3600, usuario: 'teste.outro', nome: 'Outro Teste', trocarSenha: false });
      return json({ erro: 'credenciais', mensagem: 'Usuário ou senha incorretos.' }, 401);
    }
    if (u.endsWith('/functions/v1/jb-auth/logout')) { S.logout++; return json({ ok: true }); }
    if (u.endsWith('/functions/v1/jb-auth/trocar-senha')) return corpo.senhaAtual === 'SenhaTeste123' ? json({ ok: true }) : json({ erro: 'senha', mensagem: 'A senha atual não confere.' }, 400);
    if (u.includes('/auth/v1/user')) { const sub = tokenDe(r); return json({ id: sub, aud: 'authenticated', role: 'authenticated', email: 'teste@jbgestao.invalid' }); }
    if (u.includes('/rest/v1/')) S.rest.push(u.split('/rest/v1/')[1].split('?')[0]);
    const fn = (u.match(/\/rest\/v1\/rpc\/([a-z_]+)/) || [])[1];
    if (fn) {
      S.rpcs.push(fn);
      if (tokenDe(r) === U_OUTRO) return erroPg('42501', 'Este login não está ligado a um funcionário.');
      if (fn === 'jb_func_eu') return json({ funcionario: { id: 'f_t2', nome: 'Funcionária Teste Dois', matricula: '902', cargo: 'Ajudante', setor: 'Produção', admissao: '2025-03-04', situacao: 'Ativo', entrada: '07:00', saida: '17:00', intervalo: 60 }, empresa: { nome: 'Cerâmica Teste', razao: 'Cerâmica Teste Ltda', cnpj: '00.000.000/0001-00' }, tema: { p: 'vermelho', m: 'claro' }, hoje, hora: '10:00' });
      if (fn === 'jb_func_ponto') { S.ponto.push(corpo.p && corpo.p.mes); return json(ponto((corpo.p && corpo.p.mes) || mes)); }
      if (fn === 'jb_func_holerites') return json({ holerites: hol });
      if (fn === 'jb_func_ferias') return json(S.fer);
      if (fn === 'jb_func_pedidos') return json({ pedidos: S.pedidos.slice().reverse() });
      if (fn === 'jb_func_pedir') {
        const p = corpo.p || {}; S.pedir.push(p);
        if (S.quedaPedir > 0 && p.pedido === 'vale') { S.quedaPedir--; return r.abort('internetdisconnected'); }
        if (!/^pd_[A-Za-z0-9]{10,40}$/.test(p.id || '')) return erroPg('22023', 'dados inválidos');
        const ja = S.pedidos.find((x) => x.id === p.id); if (ja) return json({ ...ja, repetido: true });
        if (p.pedido === 'vale' && p.valor > 5000) return erroPg('22023', 'Valor alto demais para um vale. Fale com o DP.');
        if (p.pedido === 'atestado' && !(p.foto && /^[0-9a-f]{32}$/.test(p.foto.id) && S.uploads.includes(p.foto.id))) return erroPg('22023', 'A foto do atestado não chegou ao servidor. Tente enviar de novo.');
        if (p.pedido === 'ciencia_ferias') { const f = S.fer.proximas.find((x) => x.id === p.feriasId); if (!f) return erroPg('22023', 'Férias não encontradas para você.'); f.ciencia = { em: new Date().toISOString() }; }
        const d = { ...p, st: p.pedido === 'ciencia_ferias' ? 'registrado' : 'aberto', criadoEm: new Date().toISOString() }; S.pedidos.push(d); return json({ ...d, repetido: false });
      }
      return erroPg('42501', 'não previsto no teste: ' + fn);
    }
    if (/\/storage\/v1\/object\/anexos\//.test(u) && met === 'POST') { S.uploads.push(u.split('/').pop()); return json({ Key: 'anexos/' + u.split('/').pop(), Id: 'x' }); }
    if (/\/storage\/v1\/object\/sign\/anexos\//.test(u)) return json({ signedURL: '/object/sign/anexos/' + u.split('/').pop() + '?token=t' });
    return json({ message: 'não previsto no teste: ' + u }, 404);
  });
  const c = await m.newPage(); const errC = [];
  c.on('pageerror', (e) => errC.push(String(e && e.message))); c.on('dialog', (d) => d.accept());
  const fotoC = async (nome) => { if (FOTOS) await c.screenshot({ path: join(FOTOS, nome), fullPage: false }); };
  const texto = () => c.textContent('#app');
  const espera = (f, arg) => c.waitForFunction(f, arg, { timeout: 8000 });
  await c.goto(base + '/dist/funcionario.html');
  await c.waitForSelector('#eU');
  ok(/Minha/.test(await texto()) && /Peça ao DP uma senha nova/.test(await texto()) && /Você vê só os seus dados/.test(await texto()), 'entrada: usuário e senha, esqueceu pede ao DP, "você vê só os seus dados"');
  await fotoC('func-01-entrada.png');
  /* senha errada */
  await c.fill('#eU', 'teste.dois'); await c.fill('#eS', 'errada'); await c.click('button[type=submit]'); await c.waitForSelector('.msg:not([hidden])');
  ok(/incorretos/.test(await c.textContent('.msg')), 'senha errada: mensagem clara');
  /* login que não é de funcionário */
  await c.fill('#eU', 'teste.outro'); await c.fill('#eS', 'SenhaTeste123'); await c.click('button[type=submit]');
  await espera(() => /não está ligado a um funcionário/.test((document.querySelector('.msg:not([hidden])') || {}).textContent || ''));
  ok(await c.locator('#eU').count() === 1 && S.logout >= 1 && await c.evaluate(() => !sessionStorage.getItem('jb_func_sessao')), 'login sem funcionário ligado: avisa para pedir ao DP, sai e não guarda a sessão');
  /* entrar */
  await c.fill('#eU', 'teste.dois'); await c.fill('#eS', 'SenhaTeste123'); await c.click('button[type=submit]');
  await c.waitForSelector('.heroi');
  const t1 = await texto();
  ok(/Olá, Funcionária/.test(t1) && /Meu ponto/.test(t1) && /11:30/.test(t1) && /próxima: volta do intervalo/.test(t1), 'Meu ponto: última marcação de hoje (11:30) e a próxima');
  ok(/1 justificada/.test(t1) && /2 h 30 min/.test(t1) && /\+ 1 h esperando aprovação/.test(t1) && /12,5 milheiros/.test(t1) && /07:00 às 17:00/.test(t1), 'faltas, horas extras aprovadas e pendentes, produção e jornada');
  ok(await c.locator('.nav [data-nav]').count() === 4 && await c.locator('.nav [data-nav="ponto"][aria-current="page"]').count() === 1, 'barra de baixo com 4 abas: Ponto, Holerites, Férias e Pedidos');
  await fotoC('func-02-ponto.png');
  /* trocar o mês e ver os dias */
  ok(await c.locator('[data-mes="1"]').isDisabled(), 'não deixa ir para um mês que ainda não chegou');
  await c.click('[data-mes="-1"]'); await espera((mm) => document.querySelector('.mes b') && /de \d{4}/.test(document.querySelector('.mes b').textContent) && window.__nada !== mm, mesAnt);
  await c.waitForTimeout(300);
  ok(S.ponto.includes(mesAnt) && /Nenhuma/.test(await texto()), 'mês anterior: busca o ponto daquele mês');
  await c.click('[data-mes="1"]'); await c.waitForTimeout(400);
  await c.click('[data-acao="mes"]'); await c.waitForSelector('.dias, .vazio');
  const t2 = await texto();
  ok(await c.locator('.dia').count() === 3 && /Falta justificada/.test(t2) && /07:02 entrada/.test(t2), `dias do mês: ${await c.locator('.dia').count()} dias, com as marcações e a falta`);
  await c.goBack(); await c.waitForSelector('.heroi');
  ok(/Meu ponto/.test(await texto()), 'o voltar do celular volta para o ponto');
  /* holerites */
  await c.click('.nav [data-nav="holerites"]'); await c.waitForSelector('.heroi');
  const t3 = await texto();
  ok(/Líquido a receber/.test(t3) && /R\$\s1\.828,00/.test(t3) && /salário \+ extras/.test(t3) && /R\$\s1\.840,00/.test(t3), 'Holerites: líquido do mês em destaque e o mês anterior na lista');
  await fotoC('func-03-holerites.png');
  await c.click('.btns [data-acao="holerite"]'); await c.waitForSelector('.hol');
  const t4 = await texto();
  ok(/Salário/.test(t4) && /R\$\s2\.000,00/.test(t4) && /Vales e adiantamentos/.test(t4) && /− R\$\s322,00/.test(t4) && /FGTS depositado/.test(t4) && /Cerâmica Teste Ltda/.test(t4), 'holerite completo: proventos, descontos, líquido, base do INSS e FGTS');
  await fotoC('func-04-holerite.png');
  if (jspdf) {
    const [dl] = await Promise.all([c.waitForEvent('download', { timeout: 10000 }), c.click('[data-acao="pdf"]')]);
    ok(new RegExp('^Holerite_' + mes + '\\.pdf$').test(dl.suggestedFilename()), 'Baixar PDF: gera ' + dl.suggestedFilename() + ' no próprio celular');
  } else ok(true, 'Baixar PDF: jspdf não instalado aqui, teste do arquivo pulado');
  await c.goBack(); await c.waitForSelector('.heroi');
  /* férias */
  await c.click('.nav [data-nav="ferias"]'); await c.waitForSelector('[data-acao="ciencia"]');
  const t5 = await texto();
  ok(/30 dias/.test(t5) && /Pagamento até/.test(t5) && /Férias que você já tirou/.test(t5), 'Férias: datas, dias, pagamento e as férias que já tirou');
  await fotoC('func-05-ferias.png');
  await c.click('[data-acao="ciencia"]'); await c.waitForSelector('.janela [data-ok]');
  ok(/Declaro que recebi o aviso/.test(await c.textContent('.janela')), 'assinar o aviso: mostra a declaração antes');
  await c.click('.janela [data-ok]'); await espera(() => !document.querySelector('.veu'));
  await c.waitForSelector('.aviso.ok');
  ok(S.pedir.some((p) => p.pedido === 'ciencia_ferias' && p.feriasId === 'fe_teste0001') && /Você assinou o aviso/.test(await texto()) && await c.locator('[data-acao="ciencia"]').count() === 0, 'aviso de férias assinado: vai ao DP e o botão some');
  /* pedidos: vale (a conexão cai no primeiro envio; o segundo usa o mesmo código e não duplica) */
  await c.click('.nav [data-nav="pedidos"]'); await c.waitForSelector('[data-tipo="vale"]');
  ok(await c.locator('.linhas [data-acao="pedir"]').count() === 6 && /Declaração de trabalho|Documento/.test(await texto()) && /Atendido/.test(await texto()), 'Pedidos: 6 tipos de pedido e a lista com o que já foi respondido');
  await fotoC('func-06-pedidos.png');
  await c.click('.lista [data-acao="ver-pedido"][data-id="pd_celVelho000000001"]'); await c.waitForSelector('.resp');
  ok(/Pronta, pegue no escritório/.test(await c.textContent('.resp')), 'abrir um pedido mostra a resposta do DP');
  await c.goBack(); await c.waitForSelector('[data-tipo="vale"]');
  await c.click('.linhas [data-tipo="vale"]'); await c.waitForSelector('#fValor');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('#fErro:not([hidden])');
  ok(/valor do vale/.test(await c.textContent('#fErro')) && S.pedir.filter((p) => p.pedido === 'vale').length === 0, 'vale sem valor: nem chega ao servidor');
  await c.fill('#fValor', ''); await c.type('#fValor', '15000');
  ok(await c.inputValue('#fValor') === '150,00', 'o valor é digitado em centavos: 15000 vira 150,00');
  await c.fill('#fMotivo', 'Conta de luz');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('#fErro:not([hidden])');
  ok(/Sem conexão/.test(await c.textContent('#fErro')) && /não vai duplicar/.test(await c.textContent('#fErro')), 'a conexão caiu: avisa que não foi e que tentar de novo não duplica');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.conf');
  const vales = S.pedir.filter((p) => p.pedido === 'vale');
  ok(vales.length === 2 && vales[0].id === vales[1].id && vales[1].valor === 150 && vales[1].motivo === 'Conta de luz' && S.pedidos.filter((p) => p.pedido === 'vale').length === 1, 'o segundo envio usa o mesmo código: um vale só, de R$ 150,00');
  ok(/Pedido enviado/.test(await texto()) && /Vale de R\$\s150,00/.test(await texto()), 'confirmação: pedido enviado');
  await fotoC('func-07-confirmacao.png');
  await c.click('.conf ~ .btns [data-nav="pedidos"], .btns [data-nav="pedidos"]'); await c.waitForSelector('.lista');
  ok(await c.locator('.nav [data-nav="pedidos"] .bol').textContent() === '1', 'a aba Pedidos mostra 1 pedido esperando o DP');
  /* atestado com foto */
  await c.click('.linhas [data-tipo="atestado"]'); await c.waitForSelector('[data-arquivo]');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('#fErro:not([hidden])');
  ok(/foto do atestado/i.test(await c.textContent('#fErro')), 'atestado sem foto: pede a foto');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await c.setInputFiles('[data-arquivo] >> nth=0', { name: 'atestado.png', mimeType: 'image/png', buffer: png });
  await espera(() => /Foto pronta/.test(document.body.textContent));
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.conf');
  const at = S.pedir.filter((p) => p.pedido === 'atestado').pop();
  ok(at && /^[0-9a-f]{32}$/.test(at.foto.id) && S.uploads.includes(at.foto.id) && at.de === hoje && at.ate === hoje, 'atestado: a foto sobe para os anexos e o pedido vai com ela e com o dia');
  /* correção de ponto (vai como mensagem com assunto) */
  await c.click('.btns [data-nav="pedidos"]'); await c.waitForSelector('.lista');
  await c.click('.linhas [data-tipo="ponto"]'); await c.waitForSelector('#fDia');
  await c.fill('#fTexto', 'Esqueci de marcar a saída, saí às 17:00');
  await c.click('[data-acao="enviar"]'); await c.waitForSelector('.conf');
  const pc = S.pedir.filter((p) => p.assunto === 'Correção de ponto').pop();
  ok(pc && pc.pedido === 'mensagem' && /^Dia \d{2}\/\d{2}\/\d{4} \(.+\): Esqueci de marcar/.test(pc.texto), 'correção do ponto: vai ao DP como mensagem com o assunto e o dia');
  /* meus dados e trocar a senha */
  await c.click('.btns [data-nav="ponto"]'); await c.waitForSelector('.heroi');
  await c.click('[data-acao="dados"]'); await c.waitForSelector('[data-acao="senha"]');
  const t6 = await texto();
  ok(/Matrícula/.test(t6) && /902/.test(t6) && /teste\.dois/.test(t6) && /Só você vê/.test(t6), 'Meus dados: só os dados dele');
  await c.click('[data-acao="senha"]'); await c.waitForSelector('.janela #sA');
  await c.fill('#sA', 'SenhaTeste123'); await c.fill('#sN', 'NovaSenha2026'); await c.fill('#sR', 'NovaSenha2026'); await c.click('.janela [data-ok]');
  await espera(() => !document.querySelector('.veu'));
  ok(/Senha trocada/.test(await c.textContent('#recado')), 'trocar a senha pelo celular');
  /* segurança: só funções jb_func_*, nada de ler a tabela do sistema */
  const outras = [...new Set(S.rest.filter((x) => !/^rpc\/jb_func_(eu|ponto|holerites|ferias|pedidos|pedir)$/.test(x)))];
  ok(outras.length === 0 && S.rpcs.length > 0, 'o celular só chama as funções do funcionário (jb_func_*)' + (outras.length ? ': também ' + outras.join(', ') : ''));
  const fonte = readFileSync(join(RAIZ, 'nuvem/funcionario.html'), 'utf8');
  ok(!/from\(['"]docs['"]\)|jb_gravar|jb_ler|service_role/.test(fonte), 'a página não tem acesso direto à tabela do sistema nem chave secreta');
  /* sair */
  await c.click('[data-acao="sair"]'); await c.waitForSelector('#eU');
  ok(await c.evaluate(() => !sessionStorage.getItem('jb_func_sessao')) && /Você saiu/.test(await texto()), 'sair: a sessão some deste celular');
  /* passagem: quem entrou pela página principal cai direto na área */
  await c.evaluate((t) => sessionStorage.setItem('jb_func_passagem', JSON.stringify({ access_token: t, refresh_token: 'rt-teste', usuario: 'teste.dois', nome: 'Funcionária Teste Dois' })), jwt(U_FUNC));
  await c.goto(base + '/dist/funcionario.html'); await c.waitForSelector('.heroi');
  ok(/Meu ponto/.test(await texto()) && await c.evaluate(() => !sessionStorage.getItem('jb_func_passagem')), 'vindo da página principal: entra direto e a passagem é apagada');
  /* sem barra de rolagem para o lado no celular */
  ok(await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'cabe na largura do celular (sem rolar para o lado)');
  ok(errC.length === 0, 'celular sem erros de JavaScript' + (errC.length ? ': ' + errC.slice(0, 3).join(' | ') : ''));
  await m.close();
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
finally { await browser.close(); http.close(); }
console.log(`\nÁrea do funcionário: ${Math.max(0, total - falhas)} de ${total} aprovados${falhas ? ', ' + falhas + ' falharam' : ''}.`);
process.exit(falhas ? 1 : 0);
