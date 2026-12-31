#!/usr/bin/env node
// Bateria de verificação do JB Gestão. Roda antes de toda publicação
// (Netlify e GitHub Actions): se qualquer item falhar, nada é publicado e
// a versão anterior continua no ar.
//
//   node scripts/verificar.mjs            tudo
//   node scripts/verificar.mjs ponte      só os testes da ponte do Claude
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { RAIZ, construir, montarNuvem, montarClaude, extrairDoClaude, metaSite, ENVELOPE_CLAUDE, FIM_CLAUDE, juntarScripts, sha256, montarPonto, comTipografia } from './construir.mjs';
import { ARQUIVOS as ARQUIVOS_GRADE, semGrade, rodar as rodarGrade, espaco, tamanho, RE_BLOCO as RE_GRADE, FORA_DA_GRADE } from './grade-8.mjs';
import { criarServidorFalso } from './lib/servidor-falso.mjs';

const filtro = process.argv[2] || '';
const testes = [];
const teste = (grupo, nome, fn) => testes.push({ grupo, nome, fn });
const lerCru = (p) => readFileSync(join(RAIZ, p), 'utf8');
/* V362: as conferências de cada módulo leem o programa com as medidas como foram escritas (sem as peças da grade de 8 pontos) */
const ler = (p) => (ARQUIVOS_GRADE.includes(p) ? semGrade(lerCru(p)) : lerCru(p));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, ms = 3000, passo = 10) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (await cond()) return true; await esperar(passo); }
  throw new Error('condição não atingida em ' + ms + ' ms');
}

/* ---------- utilidades de HTML ---------- */
function scriptsEmbutidos(html, nome) {
  const out = [], re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']?(application\/(ld\+)?json|text\/template)/i.test(attrs)) continue;
    out.push({ nome: `${nome} script #${n}${/id="([^"]+)"/.test(attrs) ? ' (' + /id="([^"]+)"/.exec(attrs)[1] + ')' : ''}`, codigo: m[2] });
  }
  return out;
}
function compilar(codigo, nome) {
  try { new vm.Script(codigo, { filename: nome }); }
  catch (e) { throw new Error(`${nome}: ${e.message}`); }
}
function blocoPonte(html) {
  const m = /<script id="jb-core-ponte">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('bloco jb-core-ponte não encontrado');
  return m[1];
}

/* =====================================================================
   1. O programa
   ===================================================================== */
teste('programa', 'estrutura básica intacta', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.startsWith('<!DOCTYPE html>\n<html lang="pt-BR">\n<head>\n'), 'início do documento mudou');
  assert.ok(app.endsWith('</html>\n'), 'fim do documento mudou');
  for (const [marca, n] of [['<script id="spot-guarda">', 1], ['<script id="jb-core-ponte">', 1], ['async function iniciar(){', 1],
    ['APP.pronto=true', 1], ['iniciar().catch(', 1], ['function bancoLocal(){', 1], ['function assinar(){', 1]]) {
    const c = app.split(marca).length - 1;
    assert.equal(c, n, `"${marca}" aparece ${c} vez(es), esperado ${n}`);
  }
});
teste('programa', 'navegação centralizada: só o JBNAV muda de tela', () => {
  // Toda troca de tela passa por JBNAV.ir / JBNAV.subst / JBNAV.voltar (um histórico só, linear).
  // Atribuir location.hash direto ou chamar history.back() em outro lugar recria o vai e volta entre telas.
  const app = ler('app/jb-gestao.html');
  const m = /<script id="jb-navegacao">([\s\S]*?)<\/script>/.exec(app);
  assert.ok(m, 'bloco jb-navegacao não encontrado');
  assert.ok(app.includes('JBNAV.ligar(()=>navegar());'), 'o roteador precisa ser ligado pelo JBNAV');
  const fora = app.replace(m[0], '');
  const diretos = (fora.match(/location\.hash\s*=(?!=)/g) || []).length;
  assert.equal(diretos, 0, `há ${diretos} atribuições diretas a location.hash fora do JBNAV. Use JBNAV.ir(...)`);
  assert.equal((fora.match(/location\.replace\(/g) || []).length, 0, 'use JBNAV.subst(...) no lugar de location.replace(...)');
  assert.equal((fora.match(/history\.back\(\)/g) || []).length, 1, 'history.back() só na gaveta do painel; nas telas use JBNAV.voltar()');
});
teste('programa', 'todo o JavaScript do programa compila', () => {
  const app = ler('app/jb-gestao.html');
  const ss = scriptsEmbutidos(app, 'app/jb-gestao.html');
  assert.ok(ss.length >= 4, 'scripts demais sumiram');
  ss.forEach((s) => compilar(s.codigo, s.nome));
});
teste('programa', 'arquivos da nuvem compilam', () => {
  compilar(ler('nuvem/jb-nuvem.js'), 'nuvem/jb-nuvem.js');
  scriptsEmbutidos(ler('nuvem/admin.html'), 'nuvem/admin.html').forEach((s) => compilar(s.codigo, s.nome));
  scriptsEmbutidos(ler('nuvem/motorista.html'), 'nuvem/motorista.html').forEach((s) => compilar(s.codigo, s.nome));
  scriptsEmbutidos(ler('nuvem/funcionario.html'), 'nuvem/funcionario.html').forEach((s) => compilar(s.codigo, s.nome));
  JSON.parse(ler('nuvem/manifest.webmanifest'));
  JSON.parse(ler('nuvem/motorista.webmanifest'));
  JSON.parse(ler('nuvem/funcionario.webmanifest'));
});
teste('programa', 'nenhum segredo no que é publicado', () => {
  const textos = { app: ler('app/jb-gestao.html'), cab: ler('nuvem/cabecalho.html'), adm: ler('nuvem/admin.html'), js: ler('nuvem/jb-nuvem.js'), mot: ler('nuvem/motorista.html'), func: ler('nuvem/funcionario.html') };
  for (const [n, t] of Object.entries(textos)) {
    assert.ok(!/service_role|sb_secret_[A-Za-z0-9]|BEGIN (RSA |EC )?PRIVATE KEY|SUPABASE_SERVICE/.test(t), `${n}: parece conter chave secreta`);
    for (const jwt of t.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || []) {
      const corpo = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
      assert.equal(corpo.role, 'anon', `${n}: chave com papel "${corpo.role}" (só a chave pública anon pode ir para o site)`);
    }
  }
});

/* =====================================================================
   2. Construção (os dois envelopes do mesmo programa)
   ===================================================================== */
teste('construcao', 'nuvem e Claude levam exatamente o mesmo programa', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'jb-'));
  try {
    const v = construir(tmp);
    const app = lerCru('app/jb-gestao.html'), cab = ler('nuvem/cabecalho.html');
    /* 20/11/2026: os blocos <script> grandes vão para dist/js/ (desempenho). Juntando de volta, a página
       precisa ser exatamente o programa + cabeçalho, como sempre foi. */
    const pagina = readFileSync(join(tmp, 'dist/index.html'), 'utf8');
    const usados = [...pagina.matchAll(/ src="(js\/[0-9a-f]{16}\.js)"/g)].map((m) => m[1]);
    const nojs = readdirSync(join(tmp, 'dist/js')).map((f) => 'js/' + f);
    assert.ok(usados.length > 50, 'os blocos do programa deveriam estar em dist/js (' + usados.length + ')');
    assert.deepEqual([...new Set(usados)].sort(), nojs.sort(), 'dist/js tem que ter exatamente os arquivos que a página usa');
    assert.equal(v.nuvem_arquivos, usados.length);
    assert.ok(![...pagina.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)].some((m) => !/\bsrc=/.test(m[1] || '') && m[2].length >= 2000), 'sobrou bloco grande dentro da página');
    for (const n of nojs) assert.equal(sha256(readFileSync(join(tmp, 'dist', n), 'utf8')).slice(0, 16), n.slice(3, 19), 'nome do arquivo não confere com o conteúdo: ' + n);
    assert.ok(pagina.indexOf('jb-nuvem.js') < pagina.indexOf('<script id="spot-guarda"'), 'o adaptador da nuvem precisa carregar antes do programa (página separada)');
    /* o vigia de arquivo faltando (nuvem/cabecalho.html) fica dentro da página e antes de todos os arquivos js/ */
    assert.ok(pagina.indexOf("K='jb_recarga_js'") > 0 && pagina.indexOf("K='jb_recarga_js'") < pagina.indexOf(' src="js/'), 'o vigia de arquivo faltando precisa estar na página, antes dos arquivos js/');
    const nuvem = juntarScripts(pagina, (n) => readFileSync(join(tmp, 'dist', n), 'utf8'));
    const claude = readFileSync(join(tmp, 'saida/claude.html'), 'utf8');
    assert.match(v.site, /^[0-9a-f]{12}$/);
    assert.equal(nuvem, montarNuvem(app, metaSite(v.site) + cab));
    assert.equal(nuvem.replace(metaSite(v.site) + cab, ''), app, 'a nuvem deve ser o programa + cabeçalho (com a versão do site), sem nenhuma outra diferença');
    assert.ok(nuvem.indexOf('name="jb-site"') < nuvem.indexOf('jb-nuvem.js'), 'a versão do site precisa vir antes do adaptador da nuvem');
    const adm = readFileSync(join(tmp, 'dist/admin.html'), 'utf8');
    assert.equal(adm.replace(metaSite(v.site), ''), comTipografia(app, lerCru('nuvem/admin.html'), 'admin.html'), 'o admin.html só ganha a versão do site, a letra e a régua do programa');
    const mot = readFileSync(join(tmp, 'dist/motorista.html'), 'utf8');
    assert.equal(mot.replace(metaSite(v.site), ''), comTipografia(app, lerCru('nuvem/motorista.html'), 'motorista.html'), 'a página do motorista (V177) só ganha a versão do site');
    const fun = readFileSync(join(tmp, 'dist/funcionario.html'), 'utf8');
    assert.equal(fun.replace(metaSite(v.site), ''), comTipografia(app, lerCru('nuvem/funcionario.html'), 'funcionario.html'), 'a página do funcionário (V263) só ganha a versão do site');
    assert.ok(claude.startsWith(ENVELOPE_CLAUDE) && claude.endsWith(FIM_CLAUDE));
    assert.equal(extrairDoClaude(claude), app, 'ida e volta Claude ⇄ repositório perde algo');
    assert.equal(montarClaude(extrairDoClaude(claude)), claude);
    for (const f of ['jb-nuvem.js', 'admin.html', 'motorista.html', 'motorista.webmanifest', 'funcionario.html', 'funcionario.webmanifest', 'manifest.webmanifest', 'icone.svg', 'icone-180.png', 'icone-192.png', 'icone-512.png', 'icone-maskable-512.png', 'entrada-celular.jpg', 'entrada-computador.jpg', '_headers', 'versao.json'])
      readFileSync(join(tmp, 'dist', f));
    const vj = JSON.parse(readFileSync(join(tmp, 'dist/versao.json'), 'utf8'));
    assert.equal(vj.versao, v.versao); assert.equal(vj.site, v.site); assert.match(vj.programa_sha256, /^[0-9a-f]{64}$/);
    assert.ok(nuvem.indexOf('jb-nuvem.js') < nuvem.indexOf('<script id="spot-guarda">'), 'o adaptador da nuvem precisa carregar antes do programa');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
teste('programa', 'Setor Fiscal: chamarF usa a função jb-fiscal (nuvem e ponte) e erro incerto nunca vira "nada enviado"', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('async function chamarF('), f = app.indexOf('async function statusServicoF(');
  assert.ok(i > 0 && f > i, 'chamarF não encontrado');
  assert.match(app.slice(i, f), /const via = transporteF\(\);/, 'chamarF precisa usar a ligação nova primeiro');
  assert.match(app.slice(i, f), /if \(TRANSMITE_F\.has\(tool\)\)[^\n]*throw e; \}\n  const m = await mcpF\(\);/, 'o conector antigo nunca pode transmitir (emitir, cancelar, inutilizar)');
  const e1 = app.indexOf('async function emitirTravadaF('), e2 = app.indexOf('async function consultarNotaF(');
  assert.ok(e1 > 0 && e2 > e1, 'emitirTravadaF não encontrado');
  const emitir = app.slice(e1, e2);
  assert.ok(!/mcpF|callTool|FISC\.mcp/.test(emitir), 'emitirTravadaF não pode usar o conector MCP antigo');
  assert.match(emitir, /const lg = ligacaoF\(\);\n  if \(!lg\.via \|\| lg\.motivo\) return \{ ok: false, parar: true/, 'emitirTravadaF para antes de numerar quando a ligação recusaria');
  assert.ok(emitir.indexOf('ligacaoF()') < emitir.indexOf('reservarNumeroF('), 'a ligação é conferida antes de reservar o número');
  const nada = /const NADA_ENVIADO = new Set\(\[([^\]]*)\]\)/.exec(app);
  assert.ok(nada, 'lista NADA_ENVIADO não encontrada');
  for (const c of ['sem_resposta', 'prazo_fiscal', 'rede', 'upstream_error', 'server_unavailable']) assert.ok(!nada[1].includes("'" + c + "'"), c + ' é incerto: não pode estar em NADA_ENVIADO');
  for (const c of ['desligado', 'recusado_banco']) assert.ok(nada[1].includes("'" + c + "'"), c + ' garante que nada foi enviado');
  assert.ok(!/Cloudflare|Nuvem Fiscal ou ACBr/.test(app), 'texto antigo do conector "JB Fiscal" da Cloudflare');
  const nv = ler('nuvem/jb-nuvem.js');
  assert.match(nv, /functions\/v1\/jb-fiscal/); assert.match(nv, /fiscal: fiscal,/);
});
teste('programa', 'leitura por foto aos poucos (V109): programa, adaptador da nuvem e função do servidor falam a mesma língua', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js');
  // o pacote que vai para o Netlify não leva a pasta supabase/: a função é conferida só no repositório
  if (existsSync(join(RAIZ, 'supabase/functions/jb-ler-documento/index.ts'))) {
    const fn = ler('supabase/functions/jb-ler-documento/index.ts');
    assert.match(fn, /corpo\.fluxo !== true/, 'a função só responde aos poucos quando pedido (programa antigo continua recebendo a resposta inteira)');
    assert.match(fn, /application\/x-ndjson/); assert.match(fn, /t: "fim"/); assert.match(fn, /t: "erro"/);
    assert.match(fn, /req\.method === "GET"/, 'a função precisa aceitar o GET que só a acorda');
    assert.match(fn, /cancel\(\) \{ parar\(\); \}/, 'cancelar na tela precisa interromper o pedido à IA');
  }
  assert.match(nv, /envio\.fluxo = true/); assert.match(nv, /ndjson/); assert.match(nv, /o\.t === 'fim' \|\| o\.t === 'erro'/);
  assert.match(nv, /A leitura foi interrompida antes de terminar/, 'resposta sem o fim não pode valer como leitura');
  assert.match(app, /lt\.ler\(\{prompt,paginas\},sinal,typeof aoAndar==='function'\?aoAndar:undefined\)/, 'o programa precisa pedir o andamento ao adaptador');
  assert.ok(!/de 20 segundos a alguns minutos/.test(app), 'texto antigo de espera da leitura');
  assert.equal(app.split('em UMA linha só').length - 1, 2, 'os dois pedidos de leitura (documentos e combustível) pedem a resposta enxuta');
});
teste('programa', 'ponto facial (V126): câmera liberada só para o próprio site, perfis do ponto no painel e um bloco só', () => {
  const h = ler('nuvem/_headers');
  assert.match(h, /Permissions-Policy:[^\n]*camera=\(self\)/, 'o ponto facial precisa da câmera: nuvem/_headers deve ter camera=(self)');
  assert.match(h, /Permissions-Policy:[^\n]*microphone=\(self\)/, 'ditado dos contratos (V125): microfone liberado só para o próprio site');
  const app = ler('app/jb-gestao.html');
  assert.equal(app.split('<script id="ponto-facial-v126">').length - 1, 1, 'bloco do ponto facial ausente ou repetido');
  for (const velho of ['ponto-foto-v78', 'ponto-facial-v100', 'relogio-ponto-v79']) assert.ok(!app.includes('id="' + velho + '"'), 'bloco antigo do ponto ainda presente: ' + velho);
  const adm = ler('nuvem/admin.html');
  assert.match(adm, /\['celularPonto', 'Celular do ponto/, 'o painel de usuários precisa oferecer o perfil "Celular do ponto"');
  assert.match(adm, /\['respPonto', 'Responsável pelo ponto/, 'o painel de usuários precisa oferecer o perfil "Responsável pelo ponto"');
  assert.match(ler('nuvem/jb-nuvem.js'), /JB_PONTO/, 'a nuvem não pode recarregar a página com a câmera do ponto aberta');
});
teste('programa', 'ponto facial (V126/V127): reconhecimento com versão fixa, cadastro sem foto, foto só da marcação confirmada e marcações que só entram', () => {
  const app = ler('app/jb-gestao.html');
  assert.match(app, /cdn\.jsdelivr\.net\/npm\/@vladmandic\/face-api@\d+\.\d+\.\d+\//, 'a biblioteca do reconhecimento precisa ter a versão fixa');
  const pz = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(!/toDataURL/.test(pz), 'o ponto facial não guarda imagem dentro do banco');
  assert.equal(pz.split('assets.upload(').length - 1, 1, 'a única foto enviada é a da marcação (guardarFoto); o cadastro facial continua sem foto');
  assert.match(pz, /try\{await gravar\(COL_M,m,null\)\}[\s\S]*tirarDaFila\(m\.id\);[\s\S]*if\(pf&&querFoto\(\)\)guardarFoto\(m,pf\)/, 'a foto só é guardada depois que a marcação foi gravada (a marcação nunca espera pela foto)');
  assert.match(pz, /\['pontos','Pontos do funcionário','pessoas'\]/, 'a gestão do ponto tem a aba "Pontos do funcionário"');
  assert.match(pz, /foto:true\}/, 'a foto da marcação vem ligada e pode ser desligada em Configurações');
  assert.match(pz, /CONFIRMAR MARCAÇÃO/, 'a marcação só é gravada com o toque em CONFIRMAR MARCAÇÃO');
  assert.match(pz, /CFG_PF=\{fase:'teste'/, 'o ponto facial começa na fase de testes');
  // V376 (pedido do dono, 30/12/2026): a tela do ponto trava sozinha e só sai com a senha
  assert.match(pz, /sempreTravada:true/, 'a trava automática da tela do ponto vem ligada');
  assert.match(pz, /function relogio\(\)\{[\s\S]{0,900}travarSozinha\(\);\n\}/, 'a tela do ponto trava sozinha quando a câmera abre');
  assert.match(pz, /addEventListener\('popstate',\(\)=>\{if\(!window\.JB_PONTO_APP\|\|!K\.vivo\|\|!K\.travada\)return;segurarVoltar\(\)/, 'no aplicativo, o Voltar do celular não tira da tela travada');
  assert.match(pz, /lado:'environment'/, 'a câmera traseira é o padrão');
  // o pacote que vai para o Netlify não leva a pasta supabase/: as migrações são conferidas só no repositório
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    assert.match(ler('supabase/migrations/20261112120000_seg_rostos.sql'), /values \('rostos', 'dp', false, 'dados', true\)/, 'a coleção "rostos" precisa estar em seg.colecoes, no módulo do DP');
    const m = ler('supabase/migrations/20261115200000_seg_ponto_marcacoes.sql');
    assert.match(m, /\('pontoMarcacoes', 'dp', true, 'dados', true\)/, 'a coleção "pontoMarcacoes" precisa estar em seg.colecoes');
    assert.match(m, /\('pontoEventos', 'dp', true, 'dados', true\)/, 'a coleção "pontoEventos" precisa estar em seg.colecoes');
    assert.match(m, /before insert or update on public\.docs[\s\S]*before delete on public\.docs/, 'as marcações precisam do gatilho que impede alterar e apagar');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261115200000_seg_ponto_marcacoes.down.sql')), 'a migração do ponto precisa do arquivo de reversão');
  }
});
teste('programa', 'JB Ponto (V290): o aplicativo só do ponto usa o mesmo bloco do programa e só fala com as funções jb_pt_*', () => {
  const pg = ler('nuvem/ponto.html'), app = ler('app/jb-gestao.html'), cheia = montarPonto(app, pg);
  scriptsEmbutidos(cheia, 'ponto.html montado').forEach((s) => compilar(s.codigo, s.nome)); JSON.parse(ler('nuvem/ponto.webmanifest'));
  assert.ok(cheia.includes(/<script id="ponto-facial-v126">[\s\S]*?<\/script>/.exec(app)[0]), 'o bloco do ponto é o do programa, sem cópia');
  assert.ok(!/\.from\('docs'\)|jb_gravar|jb_atualizar|jb_apagar|setItem\([^)]*(access_token|senha)/.test(pg), 'não lê nem grava direto no banco e não guarda sessão nem senha');
  assert.match(ler('nuvem/_headers'), /\/ponto\.html\n  Cache-Control: no-cache/);
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const sql = ler('supabase/migrations/20261222200000_ponto_app.sql');
    assert.ok(sql.includes('codigo_hash') && sql.includes('grant execute on function public.jb_srv_pt_foto(text) to service_role;') && !/'(salarios|sensivel)'/.test(sql), 'código do aparelho só como hash; nada de salário');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261222200000_ponto_app.down.sql')), 'migração com reversão');
  }
});
teste('programa', 'JB Ponto (V311): cadastro do rosto pelo aplicativo só para quem o administrador liberar, conferido no banco', () => {
  const pg = ler('nuvem/ponto.html'), app = ler('app/jb-gestao.html'), cheia = montarPonto(app, pg);
  const bloco = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(cheia.includes('<style id="cadastro-facial-v299-css">'), 'o aplicativo leva o estilo do cadastro guiado');
  /* o cadastro guiado usa do programa: toast, nomeF (aviso de rosto parecido), F, esc, novoId, ic. O aplicativo precisa ter todos */
  for (const n of ['toast', 'nomeF', 'F', 'esc', 'novoId', 'ic', 'limpa', 'clone']) assert.match(pg, new RegExp('\\bconst (?:[^;\\n]*,)?' + n + '='), 'o aplicativo define ' + n + ', que o cadastro guiado usa');
  /* no programa nada muda: quem gere continua gerindo; no aplicativo, só o cadastro (novo ou refeito) fica liberado */
  assert.ok(bloco.includes("const podeCadastrar=()=>podeGerir()||cadApp();") && bloco.includes("if(!f||!podeCadastrar()){toast(f?'Seu perfil não faz cadastro facial.'"), 'abrir o cadastro pede podeCadastrar()');
  assert.ok(bloco.includes("if(ant&&!rostoAtivo(ant)&&!podeGerir()){toast('O reconhecimento desta pessoa foi desativado no Setor Pessoal."), 'cadastro desativado no Setor Pessoal não é refeito pelo aplicativo');
  for (const [fn, cond] of [['mudarAtivo', 'if(!d||!podeGerir())return;'], ['apagarRosto', 'if(!d||!podeGerir())return;'], ['registrarTermo', 'if(!f||!d||!podeGerir())return;']]) {
    const i = bloco.indexOf('async function ' + fn + '('); assert.ok(i > 0 && bloco.slice(i, i + 220).includes(cond), fn + ' continua só com podeGerir()');
  }
  assert.ok((bloco.match(/podeCadastrar\(\)/g) || []).length === 2 && (bloco.match(/cadApp\(\)/g) || []).length === 5, 'a liberação do aplicativo só aparece onde foi pensada (abrir o cadastro, o Menu e as duas frases da câmera)');
  assert.ok(bloco.includes("${cadApp()?it('cadApp',ICO_ROSTO,'Cadastrar rosto'):''}") && bloco.includes("else if(a==='cadApp'){if(cadApp()&&await autorizar('Cadastrar rosto','A tela está travada. Digite a senha do ponto.')){fecharQuiosque();JB_PONTO_APP.cadastro()}}"), 'o Menu só mostra a opção no celular liberado e pede a senha com a tela travada');
  /* o aplicativo só grava cadastro pelo jb_pt_rosto, nunca a senha do ponto, e não manda o registro administrativo (é o banco que escreve) */
  assert.ok(pg.includes("const m=/^rostos\\/([^/_][^/]*)$/.exec(String(p||''));if(!m||!d||!Array.isArray(d.cods))throw erro('permission_denied');await gravarRosto(m[1],d)") && pg.includes("delete:async()=>{throw erro('permission_denied')}"), 'gravação de rosto só de uma pessoa, só pelo jb_pt_rosto');
  assert.ok(pg.includes("if(!cad.pode)throw erro('permission_denied'") && pg.includes("if(rec.tipo==='admin')return;") && (pg.match(/rpc\('jb_pt_rosto'/g) || []).length === 1 && (pg.match(/rpc\('jb_pt_cad'/g) || []).length === 1, 'sem a liberação o aplicativo nem chama o banco');
  assert.ok(pg.includes("${PT.cadastra()?`<button type=\"button\" class=\"bt sec\" id=\"cadastrar\">Cadastrar rosto</button>`:''}") && pg.includes("if(await JB_PONTO.senhaSeTravado('Cadastrar rosto'))cadastro()"), 'o botão da entrada só aparece para quem pode e respeita a tela travada');
  assert.ok(!/desativ|reativ|apagarRosto|jb_pt_cadastra|jb_pt_autorizar|jb_pt_desligar/.test(pg.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/Desativado no Setor Pessoal/g, '')), 'o aplicativo não desativa, não reativa, não apaga e não mexe em quem está liberado');
  /* a chave fica com o administrador, na Gestão do ponto */
  assert.ok(bloco.includes("/^app(Link|Desligar|Tirar|Por|CadSim|CadNao)$/") && bloco.includes("cadR?'jb_pt_cadastra':'jb_pt_autorizar'") && bloco.includes("'cadastra' in u?"), 'Gestão do ponto: chave "cadastro de rosto" por pessoa, sem quebrar com o banco antigo');
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const sql = ler('supabase/migrations/20261223170000_ponto_app_cadastro.sql'), desce = ler('supabase/migrations/20261223170000_ponto_app_cadastro.down.sql'), v290 = ler('supabase/migrations/20261222200000_ponto_app.sql');
    const fn = (s, n) => new RegExp('create or replace function public\\.' + n + '\\([^)]*\\)[\\s\\S]*?as \\$function\\$([\\s\\S]*?)\\$function\\$').exec(s)[1];
    assert.ok(sql.includes('add column if not exists cadastra_rosto boolean not null default false'), 'a liberação nasce desligada para todo mundo');
    const rosto = fn(sql, 'jb_pt_rosto'), i1 = rosto.indexOf('a := seg.pt_entrar(p_codigo);'), i2 = rosto.indexOf('if not seg.pt_cadastra(a.user_id) then'), i3 = rosto.indexOf('insert into public.docs');
    assert.ok(i1 > 0 && i2 > i1 && i3 > i2 && (rosto.match(/public\.docs \(colecao/g) || []).length === 1, 'jb_pt_rosto confere o celular e a liberação antes de gravar, e grava num lugar só');
    assert.ok(rosto.includes("'cadastradoPor', v_uid") && rosto.includes("raise exception 'O reconhecimento desta pessoa foi desativado no Setor Pessoal.") && rosto.includes('seg.pt_exige_termo()') && rosto.includes("seg.registrar_evento('ponto_rosto_cadastrado'") && !/delete from|'ativo', false/.test(rosto), 'quem cadastrou é escrito pelo banco; não reativa, não desativa, não apaga; termo e auditoria');
    assert.ok(fn(sql, 'jb_pt_cadastra').includes("if not seg.eh_admin() then raise exception 'Somente o administrador libera o cadastro de rosto.'"), 'só o administrador liga a chave');
    assert.ok(!/\bdrop\b|delete from|truncate/i.test(sql) && fn(desce, 'jb_pt_painel') === fn(v290, 'jb_pt_painel') && !/drop table|delete from public\.docs/i.test(desce), 'migração só de acréscimo; a reversão devolve o painel da V290 e não apaga cadastro');
    for (const n of ['jb_pt_dados', 'jb_pt_marcar', 'jb_pt_evento', 'jb_pt_senha', 'jb_pt_ligar', 'jb_pt_diario', 'jb_pt_sair', 'jb_pt_autorizar', 'jb_pt_desligar']) assert.ok(!new RegExp('function public\\.' + n + '\\(').test(sql), 'a V311 não troca ' + n);
  }
});
teste('programa', 'Controle de jornada (V280): 8h24 por dia, nada descontado sem aprovação e marcação original intocada', () => {
  const app = ler('app/jb-gestao.html');
  const j = /<script id="jornada-v280">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(j.includes('const DIA_MIN=504,SEM_MIN=2520;'), '504 minutos por dia e 2.520 por semana');
  assert.ok(j.includes("filter(i=>i.st==='Aprovado')") && app.includes('const DJ=descJornada(fid,mes);'), 'a folha só usa desconto aprovado');
  assert.ok(!/gravar\('ponto(Marcacoes|Eventos)'/.test(j) && !j.includes('apagar('), 'o módulo não grava nem apaga marcação');
  if (existsSync(join(RAIZ, 'supabase/migrations'))) assert.match(ler('supabase/migrations/20261222100000_seg_jornada.sql'), /\('jorDescontos', 'folha', true, 'dados', true\)/, 'as coleções da jornada precisam estar em seg.colecoes');
});
teste('programa', 'ponto e jornada (V320): o cartão sugere sem criar marcação, sem rosto vira pendência, o tipo é corrigido sem tocar na original e não há hora extra', () => {
  const app = ler('app/jb-gestao.html');
  const j = /<script id="jornada-v280">([\s\S]*?)<\/script>/.exec(app)[1], pz = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  // cartão das 4 batidas: a sugestão só lê; quem grava é o toque em CONFIRMAR MARCAÇÃO
  const op = pz.slice(pz.indexOf('function almocoPrevisto(fid,data){'), pz.indexOf('/* ---------- gravação ---------- */'));
  assert.ok(op.length > 1500 && !/gravar\(|registrarMarcacao\(|montarMarcacao\(|bucketPut\(|DATA\[COL_M\]\s*=[^=]/.test(op), 'a sugestão do tipo, a escolha da jornada e a conferência não gravam nem criam marcação');
  assert.ok(op.includes("if(!al)return['entrada'];"), 'sem marcação e sem horário de almoço conhecido, só a entrada (nada é inventado)');
  assert.ok(pz.includes('id="pzFalta"') && pz.includes("textoFalta(p.op[p.ki].falta)") && pz.includes('textoFalta(esc0.falta,true)'), 'o cartão e a confirmação avisam o que fica sem marcação');
  assert.ok(pz.includes("'Você já marcou '+NOME_K(k)+' às '+a.st[k]"), 'a recusa por repetição diz o que já está marcado');
  // quem não tem rosto: pendência, nunca falta automática
  const iSem = j.indexOf("if(semR){x.semRosto=true;x.sit='Sem cadastro facial: conferir';x.cor='at';pe('rosto',"), iFalta = j.indexOf('x.falta=x.desc===P.min');
  assert.ok(iSem > 0 && iFalta > iSem, 'dia sem marcação de quem não tinha rosto vira pendência antes de qualquer conta de falta ou desconto');
  assert.ok(!/\bcods\b|decodificar|comparar\(/.test(j), 'a jornada não lê os códigos do rosto (dado biométrico): usa só datas e atos registrados');
  // correção do tipo e ajustes: a marcação original nunca muda
  assert.ok(j.includes('const bruta={...m},ogBruta={...og};') && j.includes("tipo:'Correção do tipo da marcação'") && j.includes('async function corrigirTipo(fid,d,troca,motivo){'), 'a correção do tipo é um registro à parte, sobre a marcação original');
  assert.ok(!/gravar\('ponto(Marcacoes|Eventos)'|gravar\(COL_M|DATA\.pontoMarcacoes\s*=[^=]/.test(j) && !j.includes('apagar('), 'o Controle de jornada não grava, não altera e não apaga marcação');
  assert.ok(j.includes("if(!r.motivo||r.motivo.length<3)return'Escreva o motivo.';") && j.includes("canceladoPor:APP.uid||'local'"), 'todo ajuste exige motivo; cancelar guarda quem cancelou');
  // regras de negócio intocadas e sem hora extra
  assert.ok(!/horasExtras|bancoHoras|gravar\('horas/.test(j), 'o Controle de jornada não cria hora extra nem banco de horas');
  assert.ok(j.includes('const DIA_MIN=504,SEM_MIN=2520;') && j.includes("const divisor=iso=>iso>='2027-12-16'?200:iso>='2026-12-16'?210:220;") && j.includes('x.noLimite=x.bruto>0&&ds.every(v=>v<=5)&&sd<=10;') && j.includes('x.falt=x.vale?q:0;x.desc=x.noLimite?0:x.falt;'), 'jornada de 8h24 e divisor iguais; o limite da CLT (5 min por marcação, 10 no dia) só decide o desconto (V352)');
  assert.ok(j.includes("if(a==='fechar'){") && j.includes("await confirmar('Fechar a jornada de '+fMes(m)+'?'") && (j.match(/fecharMes\(m\)/g) || []).length === 2 && j.includes("await fazer(fecharMes(m),'Mês fechado.')"), 'o mês só fecha pelo botão do responsável, depois da confirmação (a função e uma única chamada)');
  assert.ok(j.includes("if(c.pend){const pd=pendenciasMes(m,c.fs),p0=pd[0];return'Ainda há '"), 'fechamento com pendência é recusado dizendo qual registro falta conferir');
  // aplicativo JB Ponto: mesma sugestão
  assert.ok(ler('nuvem/ponto.html').includes('return{e,s,i,min:s-e-i,ia,ib}'), 'o aplicativo JB Ponto conhece o horário do almoço para a mesma sugestão');
});
teste('programa', 'ponto e jornada (V326): Painel do dia, presença de quem está fora do controle, avisos do DP, espelho único e horário por grupo sem mudar regra de negócio', () => {
  const app = ler('app/jb-gestao.html');
  const j = /<script id="jornada-v280">([\s\S]*?)<\/script>/.exec(app)[1];
  // Painel: os sete números do dia e os filtros
  assert.ok(j.includes('<div class="jn-kpis jn-kp7">') && j.includes('<div class="jn-chips jn-mais"') && ['presentes', 'ausentes', 'atrasados', 'almoco', 'incompletos', 'semrosto', 'pendentes'].every((k) => j.includes("['" + k + "',")), 'o Painel tem os sete números do dia');
  assert.ok(j.includes("const doV=f=>(!U.vinc||grupoV(f)===U.vinc)&&(!U.setor||f.setor===U.setor)"), 'os números seguem os filtros de vínculo e de setor, como a lista');
  assert.ok(j.includes("nb(f.nome+' '+(f.matricula||'')+' '+(f.setor||'')).includes(q)"), 'a busca procura por nome, matrícula e setor');
  // quem está fora do controle: só presença, nunca jornada, falta ou desconto
  assert.ok(j.includes("function previsto(f,iso){\n if(!controla(f))return{motivo:'Fora do controle de jornada',fora:true};") && j.includes("function itensDesconto(f,mes){\n if(!controla(f))return[];"), 'prestador e outra escala não têm jornada prevista nem item de desconto');
  const pres = j.slice(j.indexOf('function presencaDia(f,iso){'), j.indexOf('function abaPainel(){'));
  assert.ok(pres.length > 800 && !/gravar\(|salvarAjuste\(|itensDesconto\(|\.falta\b|\.desc\b/.test(pres), 'a visão de presença só lê as marcações: não grava nada e não fala em falta nem desconto');
  assert.ok(pres.includes('if(ant!=null&&v<ant){base+=1440;v+=1440}') && pres.includes('if(y.aberto)return{...y,deOntem:true}'), 'turno que passa da meia-noite fica no dia em que começou');
  assert.ok(j.includes("const controla=f=>!!f&&!ehPrestador(f.tipoContratacao)&&!isento(f);"), 'quem entra no controle continua sendo decidido pelo vínculo e pela lista da administração');
  // avisos do DP: só para quem pode ver a jornada, com chave própria (não repete) e sem gravar nada
  const av = j.slice(j.indexOf('function alertasJornada(){'), j.indexOf('{const antGA=gerarAlertas;'));
  assert.ok(av.includes('if(!ativo()||!pode(ROTA))return[];') && av.includes('mod:ROTA') && !/gravar\(|salvarAjuste\(|decidir\(|fecharMes\(/.test(av), 'os avisos só aparecem para quem pode ver o Controle de jornada e não gravam nada');
  assert.ok(["'jor-aus-'+H", "'jor-atr-'+H", "'jor-inc-'+m+'-'+inc", "'jor-rosto-'+semR.length", "'jor-hor-'+semH.length"].every((k) => av.includes(k)), 'cada aviso tem chave própria: o do dia aparece uma vez por dia, os outros mudam só quando o número muda');
  assert.ok(j.includes("try{for(const a of alertasJornada())A.push(a)}catch(e){console.warn('jornada: avisos',e)}return A"), 'os avisos entram na lista de Alertas sem derrubar os outros se algo falhar');
  // um espelho só
  assert.ok(j.includes('function avisoEspelho(fid,mes){') && j.includes('é ele que vale para a folha') && j.includes("JBNAV.ir('#/'+ROTA+'/espelho')"), 'a tela antiga do espelho avisa e leva ao espelho que vale');
  assert.ok((app.match(/JB_JORNADA\.avisoEspelho\(/g) || []).length === 2, 'o aviso aparece nas duas versões da tela antiga do espelho');
  assert.ok(app.includes("if(k==='ponto'){const jn=seguro(()=>window.JB_JORNADA&&JB_JORNADA.ativo()&&v.find(y=>y.m==='jornada'),null);") && app.includes("const x=jn||v.find(y=>y.m==='ponto')||v.find(y=>!MODS_LANC.includes(y.m));"), 'no Setor Pessoal, "Ponto" abre o Controle de jornada quando ele está valendo (e a tela antiga quando não está)');
  assert.ok(app.includes("function itensJ(){") && app.includes("b.setAttribute('data-vdp-jtelas','')") && app.includes("seguro(()=>{MSIM.area=J.a.g;msAbrirAba(x)})"), 'o Controle de jornada tem o botão "Telas de Ponto" para as outras telas da área');
  assert.ok(j.includes("D.fecho='Conferi as marcações deste espelho de ponto.'") && j.includes("D.assinaturas=[{nome:f.nome,sub:'Funcionário'},{nome:'Departamento Pessoal'"), 'o espelho para assinar leva a declaração e as duas assinaturas');
  assert.ok(j.includes("D.paisagem=false;D.fecho=") && j.includes("{k:'dd',l:'Dia'},{k:'entrada',l:'Entrada'},{k:'saidaIntervalo',l:'Saída almoço'},{k:'retornoIntervalo',l:'Retorno'},{k:'saida',l:'Saída'},{k:'trab',l:'Trabalhado',t:'hm'},{k:'desc',l:'Descontável',t:'hm'},{k:'obs',l:'Situação'}") && j.includes("D.quadros[0]={rot:'FUNCIONÁRIO'"), 'o espelho para assinar é uma folha em pé, com o funcionário no alto e os horários, o trabalhado, o descontável e a situação');
  assert.ok(j.includes("const COL_ESP=[{k:'data',l:'Data',t:'data'},{k:'dia',l:'Dia'},{k:'prevH',l:'Horário previsto'},{k:'entrada',l:'Entrada'},{k:'saidaIntervalo',l:'Saída almoço'},{k:'retornoIntervalo',l:'Retorno'},{k:'saida',l:'Saída'},{k:'trab',l:'Trabalhado',t:'hm'},{k:'bruto',l:'Déficit bruto',t:'hm'},{k:'atr',l:'Atraso',t:'hm'},{k:'sai',l:'Saída antecip.',t:'hm'},{k:'desc',l:'Descontável',t:'hm'},{k:'sit',l:'Situação'},{k:'just',l:'Justificativa ou conferência'}];"), 'o documento completo do espelho continua com as mesmas colunas');
  assert.ok(app.includes("it(sh===0,'Horário de trabalho de quem está no Controle de jornada'") && app.includes('Quem está no Controle de jornada segue o horário cadastrado lá, na aba Horários') && j.includes('semHorario:()=>{const H=hoje();return pessoas().filter(f=>!horarioDe(f,H)).map(f=>f.id)}'), 'a Gestão do ponto diz que o horário vem do Controle de jornada quando ele está ligado');
  const jcss = /<style id="jornada-v280-css">([\s\S]*?)<\/style>/.exec(app)[1];
  assert.ok(app.includes("try{box.dataset.origem=(typeof DOC_VER!=='undefined'&&DOC_VER&&DOC_VER.origem)||''}catch(e){}") && jcss.includes('#printDoc.folha.paisagem[data-origem="jornada"]{page:jbpaisagem}') && jcss.includes('#printDoc.folha[data-origem="jornada"] .fvd-tb{width:100%;max-width:100%}') && !/#printDoc[^{]*\{[^}]*page:jbpaisagem/.test(jcss.replace('#printDoc.folha.paisagem[data-origem="jornada"]{page:jbpaisagem}', '')), 'na impressão, só a folha larga aberta pelo Controle de jornada passa a sair em paisagem, com a tabela inteira');
  // horários: só o administrador grava, sempre com confirmação, e nada é inventado
  const mg = j.slice(j.indexOf('function modalGrupo(h){'), j.indexOf('/* ---------- a tela ---------- */'));
  assert.ok(mg.includes('if(!edita())return;') && mg.includes("filter(f=>f.situacao!=='Desligado'&&controla(f))") && (mg.match(/salvarCfgJ\(/g) || []).length === 1 && mg.indexOf('salvarCfgJ(') > mg.indexOf("v.addEventListener('click'"), 'o horário de grupo só é gravado no toque em Salvar, por quem pode mudar as regras, e só para quem está no controle');
  assert.ok(j.includes("if(!await confirmar('Salvar este horário?'") && j.includes('Mudança de horário precisa da autorização da administração.'), 'salvar um horário pede a confirmação antes');
  assert.ok(j.includes("const h=horarioDe(f,iso);if(!h)return{motivo:'Sem horário cadastrado',fora:true};"), 'quem não tem horário cadastrado fica sem jornada calculada (nenhum horário é inventado)');
  // o que não mudou
  assert.ok(j.includes('const DIA_MIN=504,SEM_MIN=2520;') && j.includes("const divisor=iso=>iso>='2027-12-16'?200:iso>='2026-12-16'?210:220;") && !/horasExtras|bancoHoras|gravar\('horas/.test(j), 'jornada de 8h24, divisor e ausência de hora extra continuam como estavam');
  assert.ok(app.includes("if(!f||f.classList.contains('lc-f')||f.hasAttribute('data-sem-filtro')||!CEL.matches)return;") && j.includes('<div class="filtros" data-sem-filtro><b>Horário de trabalho</b></div>'), 'a barra de título da aba Horários não ganha botão "Filtros" sem função no celular');
});
teste('programa', 'ponto facial (V279): sem internet a marcação fica guardada no aparelho e só sai de lá quando o banco confirma', () => {
  const app = ler('app/jb-gestao.html');
  const pz = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(pz.indexOf('const it=porNaFila(m,pf)') > 0 && pz.indexOf('const it=porNaFila(m,pf)') < pz.indexOf('await comPrazo(enviarItem(it||'), 'guarda no aparelho antes de enviar');
  assert.ok(pz.includes('if(localStorage.getItem(ch)===t)return true'), 'só diz que guardou depois de conferir que guardou');
  assert.ok(pz.includes("titulo:'Ponto guardado. Falta enviar.'"), 'a tela não diz "registrado" sem o banco confirmar');
});
teste('programa', 'cadastro facial guiado (V299): acompanha o giro da cabeça, não grava cadastro incompleto, toda etapa tem prazo e a voz pode ser desligada', () => {
  const app = ler('app/jb-gestao.html');
  const pz = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(!pz.includes('const PASSOS=') && !pz.includes("'Salvar com '"), 'o roteiro antigo (pedia para virar o rosto sem acompanhar a cabeça e deixava salvar com 3 capturas) saiu');
  assert.ok(pz.includes("const ETAPAS=[['pos','Posição'],['olhar','Frente'],['centro','Centro'],['esq','Esquerda'],['dir','Direita'],['volta','Retorno'],['fim','Concluir']];"), 'as 7 etapas do roteiro');
  assert.ok(pz.includes('if(!extra&&!(ETAPAS.slice(0,-1).every(([k])=>c.ok[k])&&c.cods.length>=N_CAPTURAS))return;'), 'cadastro incompleto nunca é gravado');
  assert.ok(pz.includes('if(!f||!f.desc||f.nota<.6)') && pz.includes('dist(f.desc,c.cods[0])>MESMA') && pz.includes('r.d<PARECIDO') && pz.includes('if(!termo&&cfgP().exigirTermo)'),
    'as conferências de antes continuam: nota mínima da imagem, mesma pessoa em todas as capturas, rosto parecido com outro cadastro e termo de ciência');
  assert.ok(pz.includes('const giroReal=(d,enc)=>') && pz.includes('if(!giroReal(d,enc))return{ok:false') && pz.includes('&&giroReal(x,encolhe(c,q))'), 'fotografia girada diante da câmera não vale como movimento da cabeça, nem na olhada nem na imagem capturada');
  assert.ok(pz.includes('if(ag-c.desde>PRAZO[k]){falhaCad(') && pz.includes("evento('falha',{motivo:'cadastro'") && pz.includes("e.motivo!=='cadastro'&&e.ts>=d30"), 'toda etapa tem prazo; a falha aparece na tela, fica registrada e não entra na conta das falhas de identificação');
  assert.ok(pz.includes("const CH_VOZ='jb-cad-voz'") && pz.includes("u.lang='pt-BR'") && pz.includes('if(ocupado&&!forte)return false;') && pz.includes('if(ocupado){s.cancel();setTimeout(ir,90)}else ir();'),
    'voz em português do Brasil, que pode ser desligada, não fala por cima e interrompe a anterior na troca de etapa');
  assert.ok(pz.includes('const encolhe=(c,g)=>c.q0?Math.max(c.q0/g.alt,c.j0&&g.queixo?c.j0/g.queixo:0):1;') && pz.includes('const enc=encolhe(c,g);') && pz.includes('alt=(ay*ux-ax*uy)/d,qx=((pts[17]-my)*ux-(pts[16]-mx)*uy)/d'),
    'V300: a prova de movimento usa duas alturas do rosto (até o nariz/lábio e até o queixo) e vale a que mexeu menos, para não recusar quem vira a cabeça falando ou sorrindo');
  assert.ok(pz.includes("c.v.classList.contains('pz-frente')?'':'É a '+LADO_T[k]+' de quem está diante da câmera."), 'V300: com a câmera de trás, a tela explica de quem é a esquerda e a direita');
  assert.ok(pz.includes('fol=Math.min(2.2,Math.max(1,dt/350))') && pz.includes('<=GIRO_PARADO*fol'), 'V300: a folga do "fique parado" cresce com o intervalo entre as olhadas (aparelho lento não fica preso na posição central)');
  assert.ok(pz.includes('function firmarDica(c,txt,forte)') && pz.includes('ajuda=firmarDica(c,ajuda,forte);dicaCad(c,ajuda)'), 'V300: a orientação curta fica um instante na tela, sem piscar');
  assert.ok(app.includes('<style id="cadastro-facial-v299-css">') && !/[."' ]pc-(barra|etapas|seta|selo|falha)/.test(pz), 'estilo próprio do cadastro (nomes pzc-, sem colidir com os de outros setores)');
});
teste('programa', 'ponto facial (V163): os MEI (prestadores de serviços) também batem o ponto facial, sem jornada e fora do Diário do DP', () => {
  const app = ler('app/jb-gestao.html');
  const pz = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(pz.includes('const prest=f=>!!f&&ehPrestador(f.tipoContratacao);'), 'quem é prestador de serviços');
  assert.ok(pz.includes("const ativos=()=>DATA.funcionarios.filter(f=>f.situacao!=='Desligado');"), 'prestador ativo entra no reconhecimento, nas listas e no cadastro facial');
  assert.ok(!/ehPrestador\(f\.tipoContratacao\)\)(return\{ok:false|\{toast)/.test(pz) && !pz.includes("&&!ehPrestador(f.tipoContratacao)&&podeGerir()"), 'marcar, cadastrar o rosto e o atalho da ficha não recusam mais o prestador');
  assert.ok(pz.includes('if(prest(F(fid)))return false;') && pz.includes('if(lancaDiario()&&!prest(F(fid)))') && pz.includes('if(lancaDiario()&&!prest(F(m.funcionarioId))&&') && pz.includes('if(anulada(m)||prest(F(m.funcionarioId))||'),
    'a marcação do prestador nunca vai para o Diário do DP (espelho, horas extras e folha são dos empregados)');
  assert.ok(pz.includes('esp=p?null:esperadoDia(f,data)') && pz.includes('if(c&&p)c={...c,esperado:0,atraso:0,antecipada:0,extra:0,noturno:0};'), 'prestador sem jornada prevista, atraso, hora além da jornada nem ausência');
  assert.ok(pz.includes("Assinatura do(a) ${p?'prestador(a) de serviços':'trabalhador(a)'}: ") && pz.includes("[p?'Contratante':'Empregador',"), 'termo de ciência e comprovante com o texto do prestador');
});
teste('programa', 'Setor do Barro (V124): o valor do barro entra junto da tonelada, também com a parte de extração ligada', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  assert.match(app, /const PRECO_PAD=\[\{desde:'2026-11-01',valorT:6\.1663,origem:'Índices jan–set\/2026 – taxa fixa'\}\]/, 'valor de referência do barro: R$ 6,1663/t desde 01/11/2026');
  const cust = trecho('function custoCarB(k,de,ate){', '\n/* ritmo:');
  assert.ok(/if\(k\.carradas>0&&k\.total>0\)return\{real:true/.test(cust), 'com extração com custo, o custo por carrada vale o custo real');
  /* V233: na Extração não existe custo "de referência": sem lançamento com custo, "—" (o R$ 6,1663/t vale só no consumo e no estoque) */
  assert.ok(!app.includes('function custoTonB(') && cust.includes("txt:'—'"), 'V233: sem extração com custo, o custo por carrada é "—" e a Extração não tem custo por tonelada');
  assert.ok(app.includes("function custoTonRef(de,ate){return{txt:fRt(refPer(de,ate).v),sub:'valor de referência · custo da última extração'}}"), 'V233: o custo por tonelada do Setor do Barro continua o da última extração (referência)');
  assert.ok(app.includes("const valorEstB=ton=>r2((+ton||0)*(+precoEm(hoje()).valorT||0));"), 'V233: o valor do estoque de barro continua pelo R$/t de referência (dados do consumo intocados)');
  // V143: o valor do barro consumido fica no painel principal (consumo); os custos e o estoque, no painel da extração
  assert.ok(trecho('function inicioConsB(c){', '\n}\n').includes("'Valor do barro consumido · '"), 'painel do consumo sem o valor do barro consumido');
  const ini = trecho('function painelExtB(c){', '\n}\n');
  for (const p of ['custoCarB(km,', 'valorEstB(est.ton)']) assert.ok(ini.includes(p), 'painel da extração sem ' + p);
  assert.ok(!ini.includes('esc(fMoeda(km.porTon))'), 'o painel da extração não pode voltar a mostrar só o custo das extrações (R$ 0,00 sem extração)');
  assert.ok(trecho('function telaCusto(c){', '\n}\n').includes('custoTonRef(UC.de,UC.ate)'), 'Custo do barro: custo por tonelada = referência da última extração');
  /* V233: o custo por tonelada do mês só aparece no painel da Extração quando é real; o por carrada mostra "—" até haver lançamentos */
  assert.ok(!ini.includes("'Custo por tonelada · '+fMes(m)") && ini.includes("'Custo por carrada · '+fMes(m)"), 'V233: painel da Extração sem custo por tonelada (só o por carrada, calculado dos lançamentos)');
  assert.ok(trecho('function telaEstoque(c){\n const e=estoqueB()', '\n}\n').includes('valorEstB(e.ton)'), 'Estoque de barro com o valor');
  assert.ok(trecho('function resumoMes(mes){', '\n}\n').includes('r.consV='), 'resumo do mês com o valor do barro consumido');
  // V124 só mostra: nada é gravado pelas funções novas
  const novo = trecho('/* ---------- V124 (14/11/2026)', '\n/* ritmo:');
  for (const proibido of ['gravar(', 'apagar(', 'bucketPut(', 'registrarLog(']) assert.ok(!novo.includes(proibido), 'a V124 não grava nada: achou ' + proibido);
});
teste('programa', 'Setor do Barro (V143): painel principal só com o consumo (maromba) e a extração em painel próprio', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  assert.ok(app.includes('function inicioB(c){inicioConsB(c)}'), 'o Início do Setor do Barro é sempre o painel do consumo (não muda com a chave da extração)');
  const cons = trecho('function inicioConsB(c){', '\n}\n');
  for (const p of ['linhasCons()', 'consMes(m)', "'Consumo do mês · '", "'Hoje · '", "'Ontem · '", "'Custo do barro por tonelada'", "'Acumulado em '", 'href="#/barroExtracao"', 'Extração do barro']) assert.ok(cons.includes(p), 'painel do consumo sem ' + p);
  for (const p of ['Extraído hoje', 'Custo por carrada', 'Motoristas a pagar', 'estoqueB(', 'custoDe(', 'DATA.barroExt']) assert.ok(!cons.includes(p), 'o painel do consumo não pode mostrar a extração: achou ' + p);
  const ext = trecho('function painelExtB(c){', '\n}\n');
  for (const p of ["'Extraído hoje'", "'Motoristas a pagar'", "'Estoque de barro'", 'Lançar extração do dia', 'Cadastros da extração']) assert.ok(ext.includes(p), 'painel da extração sem ' + p);
  assert.ok(!ext.includes("'Valor do barro consumido · '") && !ext.includes("'Consumo do mês · '"), 'os cartões do consumo ficam só no painel principal');
  assert.ok(app.includes("barroExtracao:naB('barroExtracao',painelExtB)") && app.includes("barroExtracao:{v:BV,e:[]}"), 'rota e permissão do painel da extração');
  assert.ok(app.includes("const ROTAS_EXT=['barroExtracao',") && app.includes('&&(!a.dentro||emExt)'), 'fora da extração, as telas de dentro dela ficam fora das abas');
  for (const corpo of [cons, ext]) for (const proibido of ['gravar(', 'apagar(', 'bucketPut(', 'registrarLog(']) assert.ok(!corpo.includes(proibido), 'os painéis só mostram: achou ' + proibido);
});
teste('construcao', 'TESTE F: publicação com erro é barrada e a versão anterior continua válida', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'jb-f-'));
  try {
    for (const d of ['app', 'nuvem', 'scripts']) cpSync(join(RAIZ, d), join(tmp, d), { recursive: true });
    const bom = ler('app/jb-gestao.html');
    // versão "quebrada": um erro de digitação dentro da função de iniciar
    const ruim = bom.replace('async function iniciar(){', 'async function iniciar(){ let quebrado = ;');
    writeFileSync(join(tmp, 'app/jb-gestao.html'), ruim);
    assert.throws(() => scriptsEmbutidos(ruim, 'versão nova').forEach((s) => compilar(s.codigo, s.nome)), /SyntaxError|Unexpected/);
    // recuperação: voltar ao arquivo anterior (é o que "git revert" faz) devolve uma versão que passa
    writeFileSync(join(tmp, 'app/jb-gestao.html'), bom);
    scriptsEmbutidos(readFileSync(join(tmp, 'app/jb-gestao.html'), 'utf8'), 'versão restaurada').forEach((s) => compilar(s.codigo, s.nome));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

/* =====================================================================
   3. Ponte do Claude com o banco central (com servidor falso)
   ===================================================================== */
function ambiente() {
  const armazenado = new Map(), timers = new Set(), ouvintesDoc = [];
  let encerrado = false;   // depois do teste, nenhum relógio novo da ponte é aceito
  const elem = () => ({ style: {}, setAttribute() {}, addEventListener() {}, remove() {}, appendChild() {}, querySelector: () => elem(), textContent: '', innerHTML: '', href: '' });
  const toasts = [];
  const g = {
    console, JSON, Math, Date, Promise, Map, Set, Array, Object, String, Number, Error, RegExp, Uint8Array, TextEncoder, TextDecoder,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    crypto: globalThis.crypto,
    setTimeout: (f, ms) => { if (encerrado) return 0; const t = setTimeout(f, ms); timers.add(t); return t; },
    clearTimeout: (t) => clearTimeout(t),
    setInterval: (f, ms) => { if (encerrado) return 0; const t = setInterval(f, ms); timers.add(t); return t; },
    addEventListener: () => {},
    location: { reload() {} },
    localStorage: { getItem: (k) => (armazenado.has(k) ? armazenado.get(k) : null), setItem: (k, v) => armazenado.set(k, String(v)), removeItem: (k) => armazenado.delete(k) },
    document: { hidden: false, body: elem(), documentElement: elem(), addEventListener: (t, f) => ouvintesDoc.push([t, f]), getElementById: () => null, createElement: () => elem() },
    toast: (m, t) => toasts.push([t, m]),
  };
  g.window = g;
  return { g, armazenado, toasts, limpar: () => { encerrado = true; timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); } };
}
function carregarPonte(amb, ajustes) {
  vm.createContext(amb.g);
  vm.runInContext(blocoPonte(ler('app/jb-gestao.html')), amb.g, { filename: 'jb-core-ponte' });
  Object.assign(amb.g.JB_CORE_PONTE.CFG, { intervalo: 30, intervaloOculto: 30, esperaGravacao: 150, esperaSemCache: 400, prazoConexao: 1500, sinal: 0 }, ajustes || {});
  return amb.g.JB_CORE_PONTE;
}
function bancoReserva(inicial) {   // imita o banco do artifact (somente o necessário)
  const docs = new Map(Object.entries(inicial || {}));
  const snap = (p) => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => docs.get(p) });
  return {
    doc: (p) => ({ get: async () => snap(p), onSnapshot: (cb) => { setTimeout(() => cb(snap(p)), 0); return () => {}; } }),
    collection: (c) => { const q = { where: () => q, get: async () => ({ docs: [...docs.keys()].filter((k) => k.startsWith(c + '/')).map(snap) }), onSnapshot: (cb) => { q.get().then(cb); return () => {}; } }; return q; },
  };
}
async function cenario(fn, opcoes = {}) {
  const amb = opcoes.amb || ambiente();
  const srv = opcoes.srv || criarServidorFalso({ admins: ['u_ADMIN'] });
  try { return await fn({ amb, srv }); } finally { amb.limpar(); }
}
async function ligar(amb, srv, extra = {}) {
  const ponte = carregarPonte(amb, extra.cfg);
  const r = await ponte.conectar({ mcp: 'mcp' in extra ? extra.mcp : srv.mcp, uid: extra.uid || 'u_ADMIN', reserva: extra.reserva || bancoReserva() });
  return { ponte, db: r.db, api: r.api };
}

teste('ponte', 'abre o banco central e entrega os dados no formato do sistema', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('funcionarios', 'f1', { nome: 'Ana', setor: 'Produção' });
  srv.estado.gravarDireto('config', 'empresa', { empresa: { razao: 'Teste' } });
  const { db, api } = await ligar(amb, srv);
  assert.equal(api.estado().modo, 'central');
  const g = await db.doc('funcionarios/f1').get();
  assert.ok(g.exists); assert.equal(g.data().nome, 'Ana');
  const s = await db.collection('funcionarios').get();
  assert.equal(s.size, 1);
  let visto = null; db.doc('config/empresa').onSnapshot((x) => { visto = x; });
  await ate(() => visto && visto.exists);
}));
teste('ponte', 'lê o banco em várias páginas sem perder registros', () => cenario(async ({ amb, srv }) => {
  const grande = 'x'.repeat(4000);
  for (let i = 0; i < 60; i++) srv.estado.gravarDireto('compras', 'c' + String(i).padStart(3, '0'), { texto: grande, n: i });
  const { db } = await ligar(amb, srv, { cfg: { pagina: 20000 } });
  const s = await db.collection('compras').get();
  assert.equal(s.size, 60);
  assert.ok(srv.estado.chamadas.filter((c) => /instantaneo_pagina/.test(c.query)).length >= 10, 'deveria ter lido em várias páginas');
}));
teste('ponte', 'TESTE B: funcionário cadastrado no Claude é gravado no banco central', () => cenario(async ({ amb, srv }) => {
  const { db } = await ligar(amb, srv);
  await db.doc('funcionarios/novo1').set({ nome: 'Carlos', cargo: 'Forneiro', admissao: '2026-10-30' });
  await ate(() => srv.estado.docs.has('funcionarios/novo1'));
  assert.equal(srv.estado.docs.get('funcionarios/novo1').dados.nome, 'Carlos');
  assert.equal(srv.estado.contarAplicadas(), 1);
}));
teste('ponte', 'TESTE C: despesa lançada (documento agrupado) chega ao banco e aos relatórios', () => cenario(async ({ amb, srv }) => {
  const { db } = await ligar(amb, srv);
  let relatorio = [];
  db.collection('despesas').where('chave', '>=', '2026-09').onSnapshot((s) => {
    relatorio = []; s.docs.forEach((d) => Object.values(d.data().items || {}).forEach((x) => x && relatorio.push(x)));
  });
  // o mesmo caminho do sistema (bucketPut0): tenta atualizar; se o bloco não existe, cria
  async function lancar(chave, id, val) {
    const ref = db.doc('despesas/' + chave);
    try { await ref.update({ items: { [id]: val } }); }
    catch (e) {
      assert.equal(e.code, 'invalid_argument');
      const g = await ref.get();
      if (!g.exists) await ref.set({ chave, items: { [id]: val } }); else await ref.update({ items: { [id]: val } });
    }
  }
  await lancar('2026-10-s3', 'd1', { id: 'd1', competencia: '2026-10', valor: 150.5, descricao: 'Lenha' });
  await lancar('2026-10-s3', 'd2', { id: 'd2', competencia: '2026-10', valor: 80, descricao: 'Diesel' });
  await ate(() => relatorio.length === 2);
  await ate(() => srv.estado.docs.has('despesas/2026-10-s3') && Object.keys(srv.estado.docs.get('despesas/2026-10-s3').dados.items).length === 2);
  assert.equal(relatorio.reduce((s, x) => s + x.valor, 0), 230.5);
}));
teste('ponte', 'TESTE D: alteração feita na nuvem aparece no Claude, e a do Claude chega na nuvem', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('produtos', 'p1', { nome: 'Tijolo 8 furos', preco: 1.1 });
  const { db } = await ligar(amb, srv);
  let preco = null; db.doc('produtos/p1').onSnapshot((s) => { preco = s.exists ? s.data().preco : null; });
  await ate(() => preco === 1.1);
  srv.estado.gravarDireto('produtos', 'p1', { nome: 'Tijolo 8 furos', preco: 1.25 });     // alguém altera na nuvem
  await ate(() => preco === 1.25);
  await db.doc('produtos/p1').update({ preco: 1.3 });                                     // e o Claude altera de volta
  await ate(() => srv.estado.docs.get('produtos/p1').dados.preco === 1.3);
  assert.equal(srv.estado.docs.get('produtos/p1').dados.nome, 'Tijolo 8 furos', 'a mescla não pode apagar outros campos');
  srv.estado.apagarDireto('produtos', 'p1');                                                // exclusão na nuvem
  await ate(() => preco === null);
}));
teste('ponte', 'conferência completa só redesenha o que mudou e a página parada consulta menos', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('produtos', 'p1', { nome: 'Tijolo', preco: 1 });
  srv.estado.gravarDireto('clientes', 'c1', { nome: 'Construtora X' });
  const { db, api } = await ligar(amb, srv, { cfg: { intervalo: 100000 } });
  let nProd = 0, nCli = 0;
  db.collection('produtos').onSnapshot(() => { nProd++; });
  db.collection('clientes').onSnapshot(() => { nCli++; });
  await ate(() => nProd === 1 && nCli === 1);
  srv.estado.gravarDireto('produtos', 'p1', { nome: 'Tijolo', preco: 2 });
  await api.sincronizar();
  await ate(() => nProd === 2);
  await esperar(50);
  assert.equal(nCli, 1, 'clientes não mudou: não pode redesenhar');
  await api.sincronizar(); await esperar(50);
  assert.equal(nProd, 2, 'sem mudança nenhuma: não pode redesenhar');
  const ponte = amb.g.JB_CORE_PONTE.CFG;
  assert.ok(ponte.intervalo >= 1 && ponte.ocioso > 0, 'ritmo com regra de ociosidade');
  const original = ler('app/jb-gestao.html');
  const cfg = /intervalo: (\d+), intervaloOculto: ([^,]+), ocioso: ([^,]+), conferencia: ([^,]+),/.exec(original);
  assert.ok(cfg, 'ritmo da ponte não encontrado');
  assert.ok(+cfg[1] >= 30000, 'consulta de mudanças não pode ser mais rápida que 30 s');
  assert.ok(eval(cfg[2]) >= 5 * 60 * 1000 && eval(cfg[4]) >= 30 * 60 * 1000, 'aba escondida/parada e conferência precisam ser econômicas');
}));
teste('ponte', 'TESTE E: resposta perdida no meio da gravação não duplica o registro', () => cenario(async ({ amb, srv }) => {
  const { db, api } = await ligar(amb, srv);
  srv.estado.falhas.depois = 1;        // o banco grava, mas a resposta não chega
  const p = db.doc('vendas/v1').set({ cliente: 'Construtora X', total: 900 });
  await ate(() => api.estado().pendentes === 0, 8000);
  await p;
  assert.equal(srv.estado.docs.get('vendas/v1').versao, 1, 'o documento só pode ter sido gravado uma vez');
  assert.equal(srv.estado.contarAplicadas(), 1);
  const envios = srv.estado.chamadas.filter((c) => /jbcore\.aplicar/.test(c.query)).length;
  assert.ok(envios >= 2, 'deveria ter reenviado a mesma operação');
}));
teste('ponte', 'TESTE E: sem conexão, o lançamento fica guardado e sobe ao reabrir, uma vez só', async () => {
  const amb = ambiente(), srv = criarServidorFalso({ admins: ['u_ADMIN'] });
  try {
    const a = await ligar(amb, srv);
    srv.estado.falhas.permanente = 'server_unavailable';            // a internet cai
    await a.db.doc('fin/2026-10-s1').set({ chave: '2026-10-s1', items: { t1: { valor: 500 } } });   // a tela não trava
    assert.equal(a.api.estado().pendentes, 1);
    const guardado = JSON.parse(amb.armazenado.get('jbcore_fila_v1:u_ADMIN'));
    assert.equal(guardado.length, 1, 'a operação precisa estar guardada no navegador');
    amb.limpar();
    // página fechada e aberta de novo, já com internet
    srv.estado.falhas.permanente = null;
    const amb2 = ambiente(); for (const [k, v] of amb.armazenado) amb2.armazenado.set(k, v);
    try {
      const b = await ligar(amb2, srv);
      await ate(() => b.api.estado().pendentes === 0, 4000);
      assert.equal(srv.estado.docs.get('fin/2026-10-s1').dados.items.t1.valor, 500);
      assert.equal(srv.estado.contarAplicadas(), 1);
      assert.ok(!amb2.armazenado.has('jbcore_fila_v1:u_ADMIN'), 'a fila deve ser limpa depois de confirmada');
    } finally { amb2.limpar(); }
  } finally { amb.limpar(); }
});
teste('ponte', 'atualizar documento que não existe é recusado e não cria nada', () => cenario(async ({ amb, srv }) => {
  const { db } = await ligar(amb, srv);
  await assert.rejects(db.doc('horasExtras/2026-10-s1').update({ items: { h: 1 } }), (e) => e.code === 'invalid_argument');
  assert.ok(!srv.estado.docs.has('horasExtras/2026-10-s1'));
}));
teste('ponte', 'gravação recusada por falta de conexão sai da fila e não gera erro repetido depois', () => cenario(async ({ amb, srv }) => {
  const { db, api } = await ligar(amb, srv);
  srv.estado.falhas.permanente = 'server_unavailable';
  await assert.rejects(db.doc('vales/2026-11-s0').update({ items: { v1: { valor: 10 } } }), (e) => e.code === 'unavailable');
  assert.equal(api.estado().pendentes, 0, 'a operação já dada como não gravada não pode continuar na fila');
  srv.estado.falhas.permanente = null;
  await api.sincronizar();
  await esperar(50);
  assert.equal(amb.toasts.filter(([t]) => t === 'erro').length, 0, 'não pode aparecer um segundo aviso de erro');
  assert.ok(!srv.estado.docs.has('vales/2026-11-s0'));
}));
teste('ponte', 'exclusão chega ao banco e repetir a exclusão não dá erro', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('clientes', 'k1', { nome: 'Cliente' });
  const { db } = await ligar(amb, srv);
  await db.doc('clientes/k1').delete();
  await ate(() => !srv.estado.docs.has('clientes/k1'));
  await db.doc('clientes/k1').delete();
  assert.equal((await db.doc('clientes/k1').get()).exists, false);
}));
teste('ponte', 'conflito: gravação sobre versão que mudou fica marcada', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('locais', 'l1', { nome: 'Galpão' });
  const { db, api } = await ligar(amb, srv, { cfg: { intervalo: 100000 } });   // sem puxar mudanças no meio
  srv.estado.gravarDireto('locais', 'l1', { nome: 'Galpão 2' });                // a nuvem muda; o Claude ainda não viu
  await db.doc('locais/l1').set({ nome: 'Galpão A' });
  await ate(() => api.estado().pendentes === 0);
  assert.equal(api.estado().conflitos, 1);
  const op = [...srv.estado.operacoes.values()].pop();
  assert.equal(op.conflito, true);
}));
/* ---------- V308 (jbcore 10): dois aparelhos criando o mesmo bloco do mês ao mesmo tempo ---------- */
/* o mesmo caminho do sistema (bucketPut0): tenta atualizar; se o bloco não existe, cria. O "portão" segura os dois aparelhos
   depois que a atualização foi recusada (o bloco não existe), para os dois criarem no mesmo instante. */
async function doisCriamOBloco(srv, col = 'alm', chave = '2031-01-s2', campo = 'items') {
  const a1 = ambiente(), a2 = ambiente();
  try {
    const A = await ligar(a1, srv), B = await ligar(a2, srv);
    let abrir; const portao = new Promise((r) => { abrir = r; }); let recusadas = 0;
    const criar = async (db, id, val) => {
      const ref = db.doc(col + '/' + chave);
      try { await ref.update({ [campo]: { [id]: val } }); assert.fail('o bloco ainda não devia existir'); }
      catch (e) {
        assert.equal(e.code, 'invalid_argument'); recusadas++; await portao;
        const g = await ref.get();
        if (!g.exists) await ref.set({ chave, [campo]: { [id]: val } }); else await ref.update({ [campo]: { [id]: val } });
      }
    };
    const pa = criar(A.db, 'dA', { id: 'dA', jbt: 'fornecedor', nome: 'do aparelho A', valor: 10 });
    const pb = criar(B.db, 'dB', { id: 'dB', jbt: 'fornecedor', nome: 'do aparelho B', valor: 20 });
    await ate(() => recusadas === 2);
    abrir(); await Promise.all([pa, pb]);
    await ate(() => A.api.estado().pendentes === 0 && B.api.estado().pendentes === 0);
    const doc = srv.estado.docs.get(col + '/' + chave);
    const ver = async (X) => { const g = await X.db.doc(col + '/' + chave).get(); return g.exists ? Object.keys(g.data()[campo] || {}).sort().join() : ''; };
    return { doc, A, B, ver, ops: [...srv.estado.operacoes.values()].filter((o) => o.resultado === 'aplicada'), limpar: () => { a1.limpar(); a2.limpar(); } };
  } catch (e) { a1.limpar(); a2.limpar(); throw e; }
}
/* jbcore 12: onde cada coleção em blocos guarda o bloco (a trilha fica por usuário e por dia, no mapa "itens"; o diário, por dia) */
const blocoDe = (c) => (c === 'ccAuditoria' ? ['ccAuditoria/u_ADMIN/d', '2031-01-15', 'itens'] : c === 'diario' ? ['diario', '2031-01-15', 'items'] : [c, '2031-01-s1', 'items']);
const BLOCOS_DO_BANCO = ['adicionais', 'alimentacao', 'alm', 'almoco', 'barro', 'ccAuditoria', 'compras', 'consumos', 'despEnt', 'despesas', 'diarias', 'diario', 'estoqueMov', 'fin',
  'horasExtras', 'jorAjustes', 'jorDescontos', 'log', 'nfe', 'pal', 'pontoEventos', 'pontoMarcacoes', 'prodFab', 'prodGrade', 'producao', 'vales', 'vendas'];
teste('ponte', 'jbcore 12: dois aparelhos criam o mesmo bloco no mesmo instante em QUALQUER setor (as 27 coleções em blocos) e os DOIS lançamentos ficam', async () => {
  assert.deepEqual(criarServidorFalso({ admins: ['u_ADMIN'] }).estado.todosOsBlocos, BLOCOS_DO_BANCO, 'o banco simulado tem a regra nas mesmas 27 coleções do banco de verdade (as agrupadas de seg.colecoes, a trilha e as notas fiscais)');
  for (const c of BLOCOS_DO_BANCO) {
    const [col, chave, campo] = blocoDe(c);
    const r = await doisCriamOBloco(criarServidorFalso({ admins: ['u_ADMIN'] }), col, chave, campo);
    try {
      assert.deepEqual(Object.keys(r.doc.dados[campo]).sort(), ['dA', 'dB'], c + ': os dois lançamentos estão no banco');
      assert.equal(r.doc.dados[campo].dA.valor + r.doc.dados[campo].dB.valor, 30, c + ': cada lançamento como foi digitado');
      assert.equal(r.doc.versao, 2, c + ': um bloco só, com as duas gravações');
      assert.equal(r.ops.filter((o) => o.conflito).length, 1, c + ': a segunda criação fica marcada como conflito (o banco juntou)');
      assert.equal(r.A.api.estado().falhas.length + r.B.api.estado().falhas.length, 0, c + ': nenhum aparelho ficou com erro');
      /* quem criou por último relê o documento na hora; quem criou primeiro vê o do outro na puxada seguinte */
      await ate(async () => (await r.ver(r.A)) === 'dA,dB' && (await r.ver(r.B)) === 'dA,dB');
    } finally { r.limpar(); }
  }
});
teste('ponte', 'jbcore 12: com a regra só no Almoxarifado (banco da jbcore 11), fora do Almoxarifado a segunda criação trocava o bloco e um lançamento sumia: é o que o teste acima impede', async () => {
  for (const c of ['despesas', 'fin', 'vendas', 'diario', 'nfe', 'ccAuditoria']) {
    const [col, chave, campo] = blocoDe(c);
    const r = await doisCriamOBloco(criarServidorFalso({ admins: ['u_ADMIN'], emBlocos: ['alm'] }), col, chave, campo);
    try { assert.equal(Object.keys(r.doc.dados[campo]).length, 1, c + ': no banco da jbcore 11 sobrava só o lançamento de quem gravou por último'); } finally { r.limpar(); }
  }
  const r = await doisCriamOBloco(criarServidorFalso({ admins: ['u_ADMIN'], emBlocos: ['alm'] }));
  try { assert.equal(Object.keys(r.doc.dados.items).length, 2, 'no Almoxarifado a jbcore 11 já juntava'); } finally { r.limpar(); }
});
teste('ponte', 'V308: dois aparelhos criam o mesmo bloco do mês do Almoxarifado no mesmo instante e os DOIS lançamentos ficam; cada aparelho passa a ver o do outro', async () => {
  const srv = criarServidorFalso({ admins: ['u_ADMIN'] });
  const r = await doisCriamOBloco(srv);
  try {
    assert.deepEqual(Object.keys(r.doc.dados.items).sort(), ['dA', 'dB'], 'os dois lançamentos estão no banco');
    assert.equal(r.doc.dados.items.dA.valor + r.doc.dados.items.dB.valor, 30, 'cada lançamento como foi digitado');
    assert.equal(r.doc.versao, 2, 'duas gravações no mesmo documento');
    assert.equal(r.ops.filter((o) => o.conflito).length, 1, 'a segunda criação fica marcada como conflito (o banco juntou)');
    assert.equal(r.A.api.estado().conflitos + r.B.api.estado().conflitos, 1);
    /* quem criou por último relê o documento na hora (ponte 5); quem criou primeiro vê o do outro na puxada seguinte */
    await ate(async () => (await r.ver(r.A)) === 'dA,dB' && (await r.ver(r.B)) === 'dA,dB');
  } finally { r.limpar(); }
});
teste('ponte', 'V308: quem criou o bloco por último vê o lançamento do outro NA HORA (a ponte relê o documento; não espera a próxima puxada)', () => cenario(async ({ amb, srv }) => {
  const { db, api } = await ligar(amb, srv, { cfg: { intervalo: 100000, intervaloOculto: 100000 } });   // sem puxada automática durante o teste
  /* outro aparelho cria o bloco depois que este abriu: este não sabe que o bloco existe */
  srv.estado.gravarDireto('alm', '2031-03-s4', { chave: '2031-03-s4', items: { dA: { id: 'dA', valor: 10 } } });
  assert.equal((await db.doc('alm/2031-03-s4').get()).exists, false, 'este aparelho ainda não conhece o bloco');
  await db.doc('alm/2031-03-s4').set({ chave: '2031-03-s4', items: { dB: { id: 'dB', valor: 20 } } });
  await ate(() => api.estado().pendentes === 0);
  assert.deepEqual(Object.keys(srv.estado.docs.get('alm/2031-03-s4').dados.items).sort(), ['dA', 'dB'], 'o banco ficou com os dois');
  assert.equal(api.estado().conflitos, 1, 'a gravação ficou marcada como conflito');
  await ate(async () => { const g = await db.doc('alm/2031-03-s4').get(); return g.exists && Object.keys(g.data().items).sort().join() === 'dA,dB'; }, 1500);
}));
teste('almox-v312', 'V312: a ficha da entrada guarda a aba escolhida ao se redesenhar, e as listas do Almoxarifado no celular não têm mais a vírgula solta (só alm-ui, só na lista empilhada)', () => {
  const app = ler('app/jb-gestao.html');
  /* a aba da ficha: guardada por entrada, zerada ao sair da tela */
  assert.ok(app.includes("let EN_ABA={id:'',aba:'c'};") && app.includes("window.addEventListener('hashchange',()=>{EN_ABA={id:'',aba:'c'}});"), 'a aba escolhida fica guardada e é zerada ao trocar de tela');
  assert.ok(app.includes("$$('[data-enab]',c).forEach(b=>b.onclick=()=>{EN_ABA={id:e.id,aba:b.dataset.enab};abaEn(b.dataset.enab)});") && app.includes("if(EN_ABA.id===e.id&&EN_ABA.aba!=='c'&&$('[data-enab=\"'+EN_ABA.aba+'\"]',c))abaEn(EN_ABA.aba);"), 'a ficha da MESMA entrada volta na aba escolhida; outra entrada abre na Conferência');
  /* as listas: um bloco de estilo só, com regras só para as telas do Almoxarifado e só no primeiro detalhe da lista empilhada */
  const m = /<style id="alm-lista-celular-v312">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'bloco alm-lista-celular-v312');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const regras = css.split('\n').map((l) => l.trim()).filter((l) => l && l !== '}' && !l.startsWith('@media'));
  assert.equal(regras.length, 6, 'seis regras: três no celular e as mesmas três na lista estreita');
  for (const r of regras) assert.ok(/^html\.casca2 #conteudo \.alm-ui table\.lc(\.lc-estreito)?>tbody>tr>td\.lc-d(1>\.sub(::before)?|>\.alm05-pd)\{/.test(r), 'regra só do Almoxarifado e só do detalhe da linha: ' + r);
  assert.equal((css.match(/@media screen and \(max-width:900px\)\{/g) || []).length, 1, 'fora da lista estreita, as regras valem só até 900 px (lista empilhada)');
  assert.ok(regras.filter((r) => r.includes('.lc-estreito')).length === 3 && !/display:none|visibility|content:""/.test(css), 'nada é escondido: só o grupo vai para a mesma linha e o rótulo não quebra');
  if (existsSync(join(RAIZ, 'scripts/testar-almox-lista-celular-v312.mjs'))) assert.ok(ler('scripts/testar-almox-lista-celular-v312.mjs').includes('antes eram 3 ou mais'), 'teste no navegador da V312');
});

teste('ponte', 'V312: depois de criar às cegas, a tela só é redesenhada de novo quando o banco tem algo diferente do que este aparelho gravou', () => cenario(async ({ amb, srv }) => {
  const { db, api } = await ligar(amb, srv, { cfg: { intervalo: 100000, intervaloOculto: 100000 } });
  /* COLEÇÃO COMUM (fora dos blocos, sem a regra): o banco troca o documento pelo que veio. A tela já mostra isso: nenhum redesenho a mais. */
  srv.estado.gravarDireto('locais', 'l31', { nome: 'do outro aparelho', valor: 1 });   // outro aparelho criou; este não sabe
  let nLoc = 0; db.doc('locais/l31').onSnapshot(() => { nLoc++; });
  await esperar(40); const d0 = nLoc;
  await db.doc('locais/l31').set({ nome: 'deste aparelho', valor: 2 });
  await ate(() => api.estado().pendentes === 0); await esperar(120);
  assert.equal(api.estado().conflitos, 1, 'a criação caiu em cima de um documento que já existia');
  assert.deepEqual(srv.estado.docs.get('locais/l31').dados, { nome: 'deste aparelho', valor: 2 }, 'coleção comum: o banco troca, como sempre');
  assert.equal(nLoc - d0, 1, 'um redesenho só (o da própria gravação); a releitura achou o mesmo documento e ficou quieta');
  assert.equal((await db.doc('locais/l31').get()).data().valor, 2);
  /* OUTRO SETOR em blocos (despesas da folha), jbcore 12: o banco junta, como no Almoxarifado, e a tela é redesenhada */
  srv.estado.gravarDireto('despesas', '2031-05-s1', { chave: '2031-05-s1', items: { x1: { id: 'x1', valor: 1 } } });
  let nDesp = 0; db.doc('despesas/2031-05-s1').onSnapshot(() => { nDesp++; });
  await esperar(40); const e0 = nDesp;
  await db.doc('despesas/2031-05-s1').set({ chave: '2031-05-s1', items: { x2: { id: 'x2', valor: 2 } } });
  await ate(() => api.estado().pendentes === 0);
  await ate(async () => Object.keys((await db.doc('despesas/2031-05-s1').get()).data().items).sort().join() === 'x1,x2', 1500);
  await esperar(80);
  assert.equal(nDesp - e0, 2, 'despesas: dois redesenhos, o da própria gravação e o da releitura com o lançamento do outro aparelho');
  /* ALMOXARIFADO (regra ligada): o banco juntou; a tela é redesenhada com o lançamento do outro aparelho */
  srv.estado.gravarDireto('alm', '2031-05-s1', { chave: '2031-05-s1', items: { a1: { id: 'a1', jbt: 'fornecedor', nome: 'do outro aparelho' } } });
  let nAlm = 0; db.doc('alm/2031-05-s1').onSnapshot(() => { nAlm++; });
  await esperar(40); const a0 = nAlm;
  await db.doc('alm/2031-05-s1').set({ chave: '2031-05-s1', items: { a2: { id: 'a2', jbt: 'fornecedor', nome: 'deste aparelho' } } });
  await ate(() => api.estado().pendentes === 0);
  await ate(async () => Object.keys((await db.doc('alm/2031-05-s1').get()).data().items).sort().join() === 'a1,a2', 1500);
  await esperar(80);
  assert.equal(nAlm - a0, 2, 'dois redesenhos: o da própria gravação e o da releitura, que trouxe o lançamento do outro aparelho');
}));
teste('ponte', 'V308: sem a regra nova do banco (como era até a jbcore 9) a segunda criação trocava o documento e um lançamento sumia: é o que o teste acima impede', async () => {
  const srv = criarServidorFalso({ admins: ['u_ADMIN'], emBlocos: [] });   // nenhuma coleção tratada como bloco = banco de antes
  const r = await doisCriamOBloco(srv);
  try { assert.equal(Object.keys(r.doc.dados.items).length, 1, 'no banco de antes sobrava só o lançamento de quem gravou por último'); } finally { r.limpar(); }
});
teste('ponte', 'V308: a regra do banco simulado é a mesma do banco de verdade (seg.juntar_criacao), caso a caso', () => {
  const srv = criarServidorFalso({ admins: ['u_ADMIN'] }); const J = srv.estado.juntarCriacao;
  /* os mesmos 12 casos conferidos no banco de verdade em 23/12/2026 (ensaio desfeito no fim), com as mesmas respostas */
  const casos = [
    ['sem nada em comum: junta', { chave: 'k', items: { a: { v: 1 } } }, { chave: 'k', items: { b: { v: 2 } } }, false, { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }],
    ['conhecia o bloco: troca', { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }, { chave: 'k', items: { a: { v: 9 } } }, false, { chave: 'k', items: { a: { v: 9 } } }],
    ['às cegas: junta mesmo com item igual', { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }, { chave: 'k', items: { a: { v: 9 } } }, true, { chave: 'k', items: { a: { v: 9 }, b: { v: 2 } } }],
    ['antes só com apagados: nada a juntar', { chave: 'k', items: { a: null } }, { chave: 'k', items: { b: { v: 2 } } }, false, { chave: 'k', items: { b: { v: 2 } } }],
    ['o novo já tem tudo', { chave: 'k', items: { a: { v: 1 } } }, { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }, true, { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }],
    ['lista não é bloco', { itens: [{ p: 1 }], x: 1 }, { itens: [{ p: 2 }] }, true, { itens: [{ p: 2 }] }],
    ['mapa "itens" (trilha): junta', { chave: 'd', itens: { a: { v: 1 } } }, { chave: 'd', itens: { b: { v: 2 } } }, false, { chave: 'd', itens: { a: { v: 1 }, b: { v: 2 } } }],
    ['sem documento antes', null, { chave: 'k', items: { b: { v: 2 } } }, true, { chave: 'k', items: { b: { v: 2 } } }],
    ['campo de fora do bloco continua', { chave: 'k', extra: 1, items: { a: { v: 1 } } }, { chave: 'k', items: { b: { v: 2 } } }, false, { chave: 'k', extra: 1, items: { a: { v: 1 }, b: { v: 2 } } }],
    ['bloco novo vazio não apaga o que existe', { chave: 'k', items: { a: { v: 1 } } }, { chave: 'k', items: {} }, false, { chave: 'k', items: { a: { v: 1 } } }],
    ['apagar às cegas vale para o item pedido', { chave: 'k', items: { a: { v: 1 }, b: { v: 2 } } }, { chave: 'k', items: { a: null } }, true, { chave: 'k', items: { a: null, b: { v: 2 } } }],
    ['registro comum (sem mapa): troca', { nome: 'A', preco: 1 }, { nome: 'B' }, true, { nome: 'B' }],
  ];
  for (const [nome, antes, novo, cegas, esperado] of casos) assert.deepEqual(J(antes, novo, cegas), esperado, nome);
  /* jbcore 12: a regra vale em todas as coleções em blocos (as 27 do banco de verdade); coleção comum nunca tem a regra */
  for (const c of ['alm', 'fin', 'despesas', 'vendas', 'pontoMarcacoes', 'almoco', 'estoqueMov', 'log', 'diario', 'nfe', 'ccAuditoria/u1/d']) assert.equal(srv.estado.emBlocos(c), true, c + ': regra ligada');
  for (const c of ['locais', 'funcionarios', 'lenhaMov', 'folhas', 'nfeXml', 'nfePayload', 'data/users/x', 'nao-existe']) assert.equal(srv.estado.emBlocos(c), false, c + ': coleção comum, sem a regra');
  const so = criarServidorFalso({ admins: ['u_ADMIN'], emBlocos: ['alm'] });
  assert.ok(so.estado.emBlocos('alm') && !so.estado.emBlocos('fin') && !so.estado.emBlocos('ccAuditoria/u1/d'), 'dá para voltar ao banco da jbcore 11 (só o Almoxarifado) só no teste');
});
teste('ponte', 'V308 e jbcore 12: gravar com a versão que o aparelho conhecia continua trocando o documento, em qualquer setor; coleção comum nunca junta (nada mudou fora do caso novo)', () => cenario(async ({ amb, srv }) => {
  srv.estado.gravarDireto('alm', '2031-02-s1', { chave: '2031-02-s1', items: { d1: { id: 'd1', valor: 1 }, d2: { id: 'd2', valor: 2 } } });
  srv.estado.gravarDireto('locais', 'l1', { nome: 'Galpão', items: { a: 1 } });
  const { db, api } = await ligar(amb, srv, { cfg: { intervalo: 100000 } });
  /* o aparelho conhece o bloco (versão 1) e grava o documento inteiro sem o d2: é troca, como sempre foi */
  await db.doc('alm/2031-02-s1').set({ chave: '2031-02-s1', items: { d3: { id: 'd3', valor: 3 } } });
  await ate(() => api.estado().pendentes === 0);
  assert.deepEqual(Object.keys(srv.estado.docs.get('alm/2031-02-s1').dados.items), ['d3'], 'quem conhecia a versão troca o bloco');
  assert.equal(api.estado().conflitos, 0);
  /* conflito sobre versão conhecida (outro aparelho mexeu no meio): o banco troca pelo que veio e a ponte NÃO faz leitura a mais */
  srv.estado.gravarDireto('alm', '2031-02-s1', { chave: '2031-02-s1', items: { d3: { id: 'd3', valor: 3 }, d4: { id: 'd4', valor: 4 } } });   // o banco foi para a versão 3; este aparelho conhece a 2
  const lidas = () => srv.estado.chamadas.filter((c) => /from public\.docs d where d\.colecao = /.test(c.query || '')).length;
  const antesL = lidas();
  await db.doc('alm/2031-02-s1').set({ chave: '2031-02-s1', items: { d5: { id: 'd5', valor: 5 } } });
  await ate(() => api.estado().pendentes === 0);
  await esperar(60);
  assert.deepEqual(Object.keys(srv.estado.docs.get('alm/2031-02-s1').dados.items), ['d5'], 'conflito com versão conhecida: troca, como sempre');
  assert.equal(api.estado().conflitos, 1);
  assert.equal(lidas(), antesL, 'sem leitura a mais do documento (a cópia daqui já é igual à do banco)');
  /* OUTRO SETOR (despesas da folha), jbcore 12: a regra agora vale aqui também. Criar às cegas por cima de um bloco que já
     existe junta os lançamentos (até a jbcore 11 o documento era trocado e o lançamento do outro aparelho sumia) */
  srv.estado.gravarDireto('despesas', '2031-04-s1', { chave: '2031-04-s1', items: { x1: { id: 'x1', valor: 1 } } });   // criado por outro aparelho; este não sabe
  await db.doc('despesas/2031-04-s1').set({ chave: '2031-04-s1', items: { x2: { id: 'x2', valor: 2 } } });
  await ate(() => api.estado().pendentes === 0);
  assert.deepEqual(Object.keys(srv.estado.docs.get('despesas/2031-04-s1').dados.items).sort(), ['x1', 'x2'], 'jbcore 12: fora do Almoxarifado a criação às cegas também junta');
  /* e quem passou a conhecer o bloco (a ponte releu) continua trocando o documento, como sempre, em qualquer setor */
  await ate(async () => Object.keys((await db.doc('despesas/2031-04-s1').get()).data().items).sort().join() === 'x1,x2', 1500);
  await db.doc('despesas/2031-04-s1').set({ chave: '2031-04-s1', items: { x3: { id: 'x3', valor: 3 } } });
  await ate(() => api.estado().pendentes === 0);
  assert.deepEqual(Object.keys(srv.estado.docs.get('despesas/2031-04-s1').dados.items), ['x3'], 'quem conhecia a versão troca o bloco, também fora do Almoxarifado');
  /* com o banco da jbcore 11 (regra só no Almoxarifado) a mesma criação às cegas em despesas trocava o documento */
  const a11 = ambiente();
  try {
    const srv11 = criarServidorFalso({ admins: ['u_ADMIN'], emBlocos: ['alm'] });
    const C = await ligar(a11, srv11, { cfg: { intervalo: 100000 } });
    srv11.estado.gravarDireto('despesas', '2031-04-s1', { chave: '2031-04-s1', items: { x1: { id: 'x1', valor: 1 } } });
    await C.db.doc('despesas/2031-04-s1').set({ chave: '2031-04-s1', items: { x2: { id: 'x2', valor: 2 } } });
    await ate(() => C.api.estado().pendentes === 0);
    assert.deepEqual(Object.keys(srv11.estado.docs.get('despesas/2031-04-s1').dados.items), ['x2'], 'banco da jbcore 11: fora do Almoxarifado trocava (um lançamento sumia)');
  } finally { a11.limpar(); }
  /* coleção que não é em blocos: mesmo sem conhecer o documento, gravar troca */
  const outro = ambiente();
  try {
    const srv2 = criarServidorFalso({ admins: ['u_ADMIN'] });
    const B = await ligar(outro, srv2, { cfg: { intervalo: 100000 } });
    srv2.estado.gravarDireto('locais', 'l9', { nome: 'Antigo', items: { a: 1 } });   // criado "na nuvem" sem este aparelho saber
    await B.db.doc('locais/l9').set({ nome: 'Novo', items: { b: 2 } });
    await ate(() => B.api.estado().pendentes === 0);
    assert.deepEqual(srv2.estado.docs.get('locais/l9').dados, { nome: 'Novo', items: { b: 2 } }, 'coleção comum: troca');
    assert.equal(B.api.estado().conflitos, 1);
  } finally { outro.limpar(); }
}));
teste('ponte', 'V308 e passo 3: migrações jbcore 10, 11 e 12 no repositório, só com "create or replace"; as reversões devolvem as funções como estavam', () => {
  if (!existsSync(join(RAIZ, 'supabase/migrations'))) return;   // o pacote da nuvem não leva as migrações
  const m = ler('supabase/migrations/20261223150000_jbcore_10_criacao_ao_mesmo_tempo.sql'), d = ler('supabase/migrations/20261223150000_jbcore_10_criacao_ao_mesmo_tempo.down.sql');
  const fora = (t) => t.replace(/--[^\n]*/g, '').replace(/\$\$[\s\S]*?\$\$/g, '$$…$$').split('\n').map((l) => l.trim()).filter(Boolean);
  const m11 = ler('supabase/migrations/20261223164000_jbcore_11_juntar_so_almoxarifado.sql'), d11 = ler('supabase/migrations/20261223164000_jbcore_11_juntar_so_almoxarifado.down.sql');
  const m12 = ler('supabase/migrations/20261223200000_jbcore_12_juntar_em_todos_os_setores.sql'), d12 = ler('supabase/migrations/20261223200000_jbcore_12_juntar_em_todos_os_setores.down.sql');
  for (const [nome, t] of [['migração 10', m], ['reversão 10', d], ['migração 11', m11], ['reversão 11', d11], ['migração 12', m12], ['reversão 12', d12]]) for (const l of fora(t)) assert.ok(/^(create or replace function |returns |revoke all on function )/.test(l), nome + ': fora das funções só "create or replace" e "revoke": ' + l);
  /* jbcore 11 (pedido do dono em 23/12/2026): a regra fica ligada só no Almoxarifado; a reversão devolve a da jbcore 10 */
  assert.ok(m11.includes('create or replace function seg.em_blocos(p_colecao text)') && m11.includes("and c.agrupada and c.modulo = 'almox'"), 'jbcore 11: regra só no módulo do Almoxarifado');
  assert.ok(d11.includes("and (c.agrupada or c.raiz = 'ccAuditoria')") && !d11.replace(/--[^\n]*/g, '').includes("c.modulo"), 'reversão 11: volta a valer em todas as coleções em blocos');
  /* jbcore 12 (passo 3, autorizado pelo dono em 23/12/2026): a regra passa a valer em todas as coleções em blocos: as agrupadas,
     a trilha e as notas fiscais (nfe, que o programa guarda em blocos sem o cadastro do banco marcar como agrupada).
     A reversão da 12 devolve a função da 11 (só o Almoxarifado) */
  const corpo = (x) => /as \$\$([\s\S]*?)\$\$;/.exec(x)[1];
  assert.ok(m12.includes('create or replace function seg.em_blocos(p_colecao text)') && corpo(m12).includes("and (c.agrupada or c.raiz in ('ccAuditoria', 'nfe'))") && !corpo(m12).includes('c.modulo'), 'jbcore 12: regra em todas as coleções em blocos, na trilha e nas notas fiscais');
  assert.ok(corpo(d12) === corpo(m11), 'reversão 12: volta a valer só no Almoxarifado');
  assert.ok(ler('scripts/lib/servidor-falso.mjs').includes('var EM_BLOCOS = opcoes.emBlocos || TODOS_OS_BLOCOS;'), 'o banco simulado tem a regra em todas as coleções em blocos, como o de verdade');
  assert.ok(ler('docs/criacao-ao-mesmo-tempo-setores.md').includes('Como desfazer'), 'documento do passo 3');
  for (const f of ['seg.em_blocos(p_colecao text)', 'seg.juntar_criacao(p_antes jsonb, p_novo jsonb, p_as_cegas boolean)', 'jbcore.aplicar(p_lote jsonb)', 'public.jb_gravar(p_colecao text, p_id text, p_dados jsonb)']) assert.ok(m.includes('create or replace function ' + f), 'migração define ' + f);
  assert.ok(m.includes('if (v_base is null or v_base = 0) and seg.em_blocos(v_col) then') && m.includes('v_novo := seg.juntar_criacao(v_antes, v_novo, coalesce(v_base = 0, false));'), 'Claude: só a criação às cegas (ou sem versão) junta');
  assert.ok(m.includes('v_dados := seg.juntar_criacao(v_antes, p_dados, false);') && m.includes('perform seg.verificar_escrita(p_colecao, p_id, v_antes, v_dados);'), 'nuvem: junta e confere a permissão sobre o resultado');
  assert.ok(!/seg\.juntar_criacao|seg\.em_blocos\(/.test(d.replace(/--[^\n]*/g, '')) && d.includes('update public.docs set dados = p_dados, versao = versao + 1'), 'a reversão devolve as funções de antes, sem a regra');
  assert.ok(ler('docs/criacao-ao-mesmo-tempo-v308.md').includes('Como desfazer'), 'documento da V308');
});

teste('nuvem', 'V308: na nuvem, quem achava que estava criando o bloco e recebe do banco uma versão maior que 1 relê o documento (a tela mostra também o lançamento do outro aparelho)', async () => {
  const nv = ler('nuvem/jb-nuvem.js');
  /* a função de verdade do adaptador (refDoc), com o banco e o cache simulados */
  const ini = nv.indexOf('  function refDoc(caminho) {'), fim = nv.indexOf('\n  function consulta(colecao, filtros) {');
  assert.ok(ini > 0 && fim > ini, 'achou a função refDoc do adaptador');
  const montar = (servidor) => {
    const amb = { cache: new Map(), relidos: [], avisos: 0, servidor };
    const corpo = `
      var cache = amb.cache, ouvintes = new Set(), pronto = Promise.resolve();
      function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
      function separar(c) { var p = String(c).split('/'); return { colecao: p.slice(0, -1).join('/'), id: p[p.length - 1] }; }
      function atividade() {} function agendarCompartilhados() {} function traduzErro(e) { return new Error(e.message); }
      function avisar() { amb.avisos++; }
      function guardar(c, i, d) { if (d === null || d === undefined) cache.delete(c + '/' + i); else cache.set(c + '/' + i, { colecao: c, id: i, dados: d }); }
      function snapDoc(c, i) { var r = cache.get(c + '/' + i); return { id: i, exists: !!r, data: function () { return r ? clone(r.dados) : undefined; } }; }
      function mesclar(a, b) { return Object.assign({}, a, b); }
      async function rpcGravar(nome, args) { return amb.servidor(nome, args); }
      async function recarregarDoc(c, i) { amb.relidos.push(c + '/' + i); var d = amb.servidor('ler', { c: c, i: i }); guardar(c, i, d); }
      ${nv.slice(ini, fim)}
      return refDoc;`;
    amb.refDoc = new Function('amb', corpo)(amb);
    return amb;
  };
  /* 1. outro aparelho criou primeiro: o banco juntou e respondeu versão 2 */
  let banco = { chave: '2031-01-s1', items: { a: { id: 'a' } } };
  let amb = montar((nome, x) => { if (nome === 'ler') return JSON.parse(JSON.stringify(banco)); banco = { chave: x.p_dados.chave, items: Object.assign({}, banco.items, x.p_dados.items) }; return { data: 2, error: null }; });
  await amb.refDoc('alm/2031-01-s1').set({ chave: '2031-01-s1', items: { b: { id: 'b' } } });
  await esperar(5);
  assert.deepEqual(amb.relidos, ['alm/2031-01-s1'], 'releu o documento uma vez');
  assert.deepEqual(Object.keys(amb.cache.get('alm/2031-01-s1').dados.items).sort(), ['a', 'b'], 'a tela fica com os dois lançamentos');
  /* 2. criação de verdade (versão 1): não relê */
  amb = montar(() => ({ data: 1, error: null }));
  await amb.refDoc('alm/2031-02-s1').set({ chave: '2031-02-s1', items: { b: { id: 'b' } } });
  await esperar(5);
  assert.deepEqual(amb.relidos, [], 'criação comum não faz leitura a mais');
  assert.ok(amb.cache.has('alm/2031-02-s1'));
  /* 3. documento que este aparelho já conhecia (troca de sempre): não relê, qualquer que seja a versão */
  amb = montar(() => ({ data: 7, error: null }));
  amb.cache.set('config/empresa', { colecao: 'config', id: 'empresa', dados: { nome: 'A' } });
  await amb.refDoc('config/empresa').set({ nome: 'B' });
  await esperar(5);
  assert.deepEqual(amb.relidos, [], 'gravar por cima de documento conhecido continua igual');
  assert.deepEqual(amb.cache.get('config/empresa').dados, { nome: 'B' });
  /* 4. erro do banco: não guarda nem relê */
  amb = montar(() => ({ data: null, error: { message: 'sem permissão' } }));
  await assert.rejects(() => amb.refDoc('alm/2031-03-s1').set({ chave: 'x', items: {} }), /sem permissão/);
  assert.equal(amb.cache.size, 0); assert.deepEqual(amb.relidos, []);
});

teste('ponte', 'quem não é administrador fica só consultando (nunca grava numa cópia separada)', () => cenario(async ({ amb, srv }) => {
  const reserva = bancoReserva({ 'funcionarios/a': { nome: 'Antigo' } });
  const { db, api } = await ligar(amb, srv, { uid: 'u_OUTRO', reserva });
  assert.equal(api.estado().modo, 'reserva');
  assert.match(api.estado().motivo, /administradores/);
  assert.equal((await db.doc('funcionarios/a').get()).data().nome, 'Antigo');
  await assert.rejects(db.doc('funcionarios/b').set({ nome: 'X' }), (e) => e.code === 'permission_denied');
  assert.equal(srv.estado.contarAplicadas(), 0);
}));
teste('ponte', 'sem conector (ou conector negado) abre só para consulta com o motivo certo', () => cenario(async ({ amb, srv }) => {
  const r1 = await ligar(amb, srv, { mcp: null });
  assert.equal(r1.api.estado().modo, 'reserva');
  const amb2 = ambiente();
  try {
    const negado = { callTool: async () => { const e = new Error('x'); e.code = 'server_not_connected'; throw e; } };
    const r2 = await ligar(amb2, srv, { mcp: negado });
    assert.match(r2.api.estado().motivo, /conector Supabase não está ligado/);
  } finally { amb2.limpar(); }
}));
teste('ponte', 'banco que não responde a tempo não trava a abertura do sistema', () => cenario(async ({ amb, srv }) => {
  const lento = { callTool: () => new Promise(() => {}) };
  const t0 = Date.now();
  const { api } = await ligar(amb, srv, { mcp: lento, cfg: { prazoConexao: 300 } });
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(api.estado().modo, 'reserva');
}));
teste('ponte', 'envia sinal de vida ao banco para o painel', () => cenario(async ({ amb, srv }) => {
  await ligar(amb, srv);
  await ate(() => srv.estado.sinais.length > 0);
  assert.equal(srv.estado.sinais[0].origem, 'claude');
}));

/* ---------- serviço fiscal pela ponte (jbcore.fiscal + jbcore.resposta) ---------- */
const CFG_FISCAL = { cfg: { prazoFiscal: 1500, esperaFiscal: 10 } };
const SRV_FISCAL = () => criarServidorFalso({ admins: ['u_ADMIN'], fiscal: (acao, args) => acao === 'consultar_nfe'
  ? { status: 200, corpo: { encontrado: true, documento: { id: args.id, status: 'autorizado' } } }
  : { status: 503, corpo: { erro: { tipo: 'configuracao', mensagem: 'Produção bloqueada (simulado).' } } } });
teste('ponte', 'serviço fiscal: pede pelo banco, espera a resposta e devolve o mesmo formato da nuvem', () => cenario(async ({ amb, srv }) => {
  const { api } = await ligar(amb, srv, CFG_FISCAL);
  const r = await api.fiscal('consultar_nfe', { ambiente: 'homologacao', id: 'jb-n1-t1' });
  const simples = (v) => JSON.parse(JSON.stringify(v));   // objetos criados dentro do vm têm outro protótipo
  assert.deepEqual(simples(r), { encontrado: true, documento: { id: 'jb-n1-t1', status: 'autorizado' } });
  const p = srv.estado.fiscal.pedidos[0];
  assert.deepEqual([p.acao, p.args, p.uid], ['consultar_nfe', { ambiente: 'homologacao', id: 'jb-n1-t1' }, 'u_ADMIN']);
  assert.ok(srv.estado.chamadas.filter((c) => /jbcore\.resposta\(/.test(c.query)).length >= 2, 'pergunta pela resposta até ela chegar');
  const recusa = await api.fiscal('emitir_nfe', { ambiente: 'producao' });
  assert.deepEqual(simples(recusa), { erro: { tipo: 'configuracao', mensagem: 'Produção bloqueada (simulado).' } }, 'recusa do serviço volta como {erro}');
  assert.equal(api.estado().modo, 'central');
}, { srv: SRV_FISCAL() }));
teste('ponte', 'serviço fiscal: recusa do banco = nada enviado; sem resposta = incerto (nunca "nada enviado")', async () => {
  const admins = ['u_ADMIN'];
  await cenario(async ({ amb, srv }) => {
    const { api } = await ligar(amb, srv, CFG_FISCAL);
    admins.length = 0;                                                     // deixou de ser administrador
    await assert.rejects(api.fiscal('emitir_nfe', {}), (e) => e.code === 'recusado_banco' && /administradores/.test(e.message));
    assert.equal(srv.estado.fiscal.pedidos.length, 0);
    admins.push('u_ADMIN');
    await assert.rejects(api.fiscal('emitir_nfe', {}), (e) => e.code === 'sem_resposta');        // pg_net: tempo esgotado
    srv.estado.fiscal.esperas = 1e9;                                       // a resposta nunca chega
    await assert.rejects(api.fiscal('emitir_nfe', {}), (e) => e.code === 'prazo_fiscal');
    srv.estado.fiscal.esperas = 1;
    const p = api.fiscal('emitir_nfe', {});
    await ate(() => srv.estado.fiscal.pedidos.length === 3);
    srv.estado.falhas.permanente = 'server_not_connected';                 // o conector cai depois do pedido feito
    await assert.rejects(p, (e) => e.code === 'prazo_fiscal', 'depois do pedido registrado, nenhuma falha pode dizer que nada foi enviado');
  }, { srv: criarServidorFalso({ admins, fiscal: () => ({ erro: 'Timeout of 90000 ms reached' }) }) });
});
teste('ponte', 'serviço fiscal fora do modo central: recusa sem pedir nada ao banco', () => cenario(async ({ amb, srv }) => {
  const { api } = await ligar(amb, srv, { uid: 'u_OUTRO' });
  await assert.rejects(api.fiscal('status_servico', { ambiente: 'homologacao' }), (e) => e.code === 'desligado');
  assert.equal(srv.estado.fiscal.pedidos.length, 0);
}));

/* ---------- Setor Fiscal do programa: por onde cada pedido vai (chamarF de verdade, num contexto isolado) ---------- */
function ligacaoFiscal(janela) {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('const FISC = {'), f = app.indexOf('async function statusServicoF(');
  assert.ok(i > 0 && f > i, 'trecho da ligação fiscal não encontrado');
  const g = { window: janela, Error, Set, Object, String, Promise, JSON, Array };
  vm.createContext(g);
  vm.runInContext("const SERVIDOR_FISCAL = 'JB Fiscal';\n" + app.slice(i, f) + '\nglobalThis.__f = { chamarF, ligacaoF, NADA_ENVIADO };', g, { filename: 'ligacao-fiscal' });
  return g.__f;
}
function conectorAntigo() {   // o conector MCP "JB Fiscal": anota cada chamada
  const chamadas = [];
  return { chamadas, claude: { use: async (n) => (n === 'mcp' ? { callTool: async (...a) => { chamadas.push(a.slice(0, 2)); return { structuredContent: { ok: true } }; } } : null) } };
}
const TRANSMITEM = [['emitir_nfe', { ambiente: 'homologacao', referencia: 'jb-x-t1' }], ['cancelar_nfe', { ambiente: 'homologacao', id: 'jb-x-t1', justificativa: 'x'.repeat(20) }],
  ['inutilizar_numeracao', { ambiente: 'homologacao', serie: 1, numero_inicial: 5, numero_final: 5 }]];
teste('programa', 'Setor Fiscal no Claude: com a ponte, tudo vai por ela; o conector antigo nunca é usado', async () => {
  const antigo = conectorAntigo();
  const amb = ambiente();
  try {
    const ponte = carregarPonte(amb);                         // ainda não ligada ao banco central
    const F = ligacaoFiscal({ JB_CORE_PONTE: ponte, claude: antigo.claude });
    assert.match(F.ligacaoF().motivo, /banco central/, 'fora do modo central, a emissão para antes de numerar');
    for (const [acao, args] of [...TRANSMITEM, ['consultar_nfe', { ambiente: 'homologacao', id: 'jb-x-t1' }], ['status_servico', { ambiente: 'homologacao' }], ['consultar_cep', { cep: '65680000' }]]) {
      await assert.rejects(F.chamarF(acao, args), (e) => e.code === 'desligado' && F.NADA_ENVIADO.has(e.code), acao + ': a ponte recusa (nada enviado)');
    }
    const semFiscal = ligacaoFiscal({ JB_CORE_PONTE: { api: { estado: () => ({ modo: 'central' }) } }, claude: antigo.claude });
    await assert.rejects(semFiscal.chamarF('emitir_nfe', {}), (e) => e.code === 'desligado', 'ponte sem o serviço fiscal: recusa, sem conector');
    assert.ok(semFiscal.ligacaoF().motivo);
    assert.equal(antigo.chamadas.length, 0, 'o conector "JB Fiscal" não pode ser chamado quando a ponte existe');
  } finally { amb.limpar(); }
  await cenario(async ({ amb: a2, srv }) => {
    const { ponte } = await ligar(a2, srv, CFG_FISCAL);       // administrador, banco central ligado
    const F = ligacaoFiscal({ JB_CORE_PONTE: ponte, claude: antigo.claude });
    assert.equal(F.ligacaoF().motivo, '');
    const r = await F.chamarF('consultar_nfe', { ambiente: 'homologacao', id: 'jb-n1-t1' });
    assert.equal(r.documento.status, 'autorizado');
    await assert.rejects(F.chamarF('emitir_nfe', { ambiente: 'producao' }), (e) => e.code === 'tool_error' && e.erro.tipo === 'configuracao');
    assert.deepEqual(srv.estado.fiscal.pedidos.map((p) => p.acao), ['consultar_nfe', 'emitir_nfe']);
    assert.equal(antigo.chamadas.length, 0);
  }, { srv: SRV_FISCAL() });
});
teste('programa', 'Setor Fiscal na nuvem e sem ligação nenhuma: o conector antigo nunca transmite', async () => {
  const antigo = conectorAntigo();
  const pedidos = [];
  const nuvem = ligacaoFiscal({ JB_NUVEM_API: { fiscal: async (a) => { pedidos.push(a); return { ok: true }; } }, JB_CORE_PONTE: { api: { fiscal: async () => { throw new Error('não era para a ponte'); }, estado: () => ({ modo: 'central' }) } }, claude: antigo.claude });
  for (const [acao, args] of TRANSMITEM) assert.deepEqual({ ...(await nuvem.chamarF(acao, args)) }, { ok: true });
  assert.deepEqual(pedidos, ['emitir_nfe', 'cancelar_nfe', 'inutilizar_numeracao'], 'na nuvem vai pela função jb-fiscal');
  const velha = ligacaoFiscal({ JB_NUVEM_API: {}, claude: antigo.claude });   // adaptador da nuvem desatualizado
  await assert.rejects(velha.chamarF('emitir_nfe', {}), (e) => e.code === 'desligado' && /Atualize a página/.test(e.message));
  const nada = ligacaoFiscal({ claude: antigo.claude });                        // nem nuvem nem ponte
  for (const [acao, args] of TRANSMITEM) await assert.rejects(nada.chamarF(acao, args), (e) => e.code === 'sem_mcp' && nada.NADA_ENVIADO.has(e.code), acao);
  assert.equal(antigo.chamadas.length, 0, 'emitir, cancelar e inutilizar nunca passam pelo conector antigo');
  assert.ok(nada.ligacaoF().motivo, 'sem ligação, a emissão para antes de numerar');
  await nada.chamarF('consultar_cep', { cep: '65680000' });                     // só consulta, por compatibilidade
  assert.deepEqual(antigo.chamadas, [['JB Fiscal', 'consultar_cep']]);
});
teste('programa', 'Setor Fiscal: consulta nunca apaga o protocolo já gravado na nota', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('function mesclarSefazF('), f = app.indexOf('/** Aplica a resposta oficial do provedor/SEFAZ à nota.');
  assert.ok(i > 0 && f > i, 'mesclarSefazF não encontrado');
  const a1 = app.indexOf('async function aplicarDocumentoF('), a2 = app.indexOf('async function vincularVendaF(');
  const aplicar = app.slice(a1, a2);
  assert.match(aplicar, /const sefaz = mesclarSefazF\(n\.sefaz, novo\);/);
  assert.ok(!/\.\.\.\(n\.sefaz \|\| \{\}\), \.\.\.sefaz/.test(aplicar), 'a mescla antiga apagava o protocolo com null');
  const g = { Object };
  vm.createContext(g);
  vm.runInContext(app.slice(i, f) + '\nglobalThis.mesclar = mesclarSefazF;', g);
  const gravado = { provedorId: 'jb-n1-t1', chave: '2'.repeat(44), protocolo: '121260000012345', codigo: 100, motivo: 'Autorizado o uso da NF-e', mensagem: null, dataRecebimento: '2026-11-08T10:00:05-03:00', dataEmissao: '2026-11-08T10:00:00-03:00', valorTotal: 1400, statusProvedor: 'autorizado', digest: 'abc=', atualizadoEm: 'antes' };
  const vazio = { provedorId: 'jb-n1-t1', chave: null, protocolo: null, codigo: 135, motivo: null, mensagem: 'aviso novo', dataRecebimento: null, dataEmissao: null, valorTotal: null, statusProvedor: 'cancelado', digest: null, atualizadoEm: 'agora' };
  const m = JSON.parse(JSON.stringify(g.mesclar(gravado, vazio)));
  assert.deepEqual(m, { ...gravado, codigo: 135, mensagem: 'aviso novo', statusProvedor: 'cancelado', atualizadoEm: 'agora' });
  assert.equal(JSON.parse(JSON.stringify(g.mesclar(gravado, { ...vazio, mensagem: null }))).mensagem, null, 'o aviso é sempre o da resposta nova');
  const outra = { ...vazio, provedorId: 'jb-n1-t2' };
  assert.deepEqual(JSON.parse(JSON.stringify(g.mesclar(gravado, outra))), outra, 'outra referência é outro documento');
  assert.deepEqual(JSON.parse(JSON.stringify(g.mesclar(null, vazio))), vazio);
});

/* =====================================================================
   4. JB Fiscal (Focus NFe): tradução e idempotência, sem rede (scripts/testar-fiscal.mjs)
   O pacote que o publicador (jb-publicar) manda ao Netlify não leva supabase/: aí o grupo é pulado
   (o GitHub e o Netlify ligado ao repositório rodam tudo).
   ===================================================================== */
const temFiscal = existsSync(join(RAIZ, 'supabase/functions/jb-fiscal/nucleo.js'));
if (temFiscal) {
  const { TESTES } = await import('./testar-fiscal.mjs');
  TESTES.forEach((x) => teste('fiscal', x.nome, x.fn));
} else console.log('  – [fiscal] pulado: este pacote não tem supabase/functions/jb-fiscal');

/* Resumo diário no WhatsApp: contas, parâmetros do modelo e corpo do envio, sem rede (mesma regra do pacote sem supabase/) */
if (existsSync(join(RAIZ, 'supabase/functions/jb-whatsapp/nucleo.js'))) {
  const { TESTES: TW } = await import('./testar-whatsapp.mjs');
  TW.forEach((x) => teste('whatsapp', x.nome, x.fn));
} else console.log('  – [whatsapp] pulado: este pacote não tem supabase/functions/jb-whatsapp');

/* ---------- V129: padrão global de filtros e de lançamentos ---------- */
teste('lancamentos', 'V129: filtros e ações dos lançamentos num componente só, depois das listas em cartões, sem gravar nada', () => {
  const app = ler('app/jb-gestao.html');
  for (const id of ['<style id="lanc-filtros-v129-css">', '<script id="lanc-filtros-v129">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  assert.ok(app.indexOf('<script id="lanc-filtros-v129">') > app.indexOf('<script id="lista-cartoes-js">'), 'o bloco V129 vem depois das listas em cartões');
  const i = app.indexOf('<script id="lanc-filtros-v129">'); const bloco = app.slice(i, app.indexOf('</script>', i));
  for (const proibido of ['gravar(', 'apagar(', 'bucketPut(', 'registrarLog(', '.update(', 'salvarCfg(', 'location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'o bloco V129 não pode usar ' + proibido);
  assert.ok(bloco.includes("c.querySelector('.c2-home')"), 'o início dos setores fica de fora');
  assert.ok(bloco.includes('#camada [data-acao="excluir"]'), 'o Excluir do menu é o botão da janela do registro (mesma confirmação e regras)');
  const css = app.slice(app.indexOf('<style id="lanc-filtros-v129-css">'), app.indexOf('</style>', app.indexOf('<style id="lanc-filtros-v129-css">')));
  assert.ok(/@media print\{[^}]*\.jbl-m[^}]*display:none/.test(css), 'botões e menus do V129 não saem na impressão');
});

/* ---------- V151: Movimentações dos setores ---------- */
teste('movimentacoes', 'V151: Movimentações do Almoxarifado, da Lenha, do Combustível e da Produção, só leitura e com o comprovante padrão', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<script id="movimentacoes-v151">([\s\S]*?)<\/script>/.exec(app); assert.ok(m, 'bloco das movimentações');
  assert.ok(app.includes('<style id="movimentacoes-v151-css">'), 'aparência');
  const b = m[1];
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'localStorage']) assert.ok(!b.includes(proibido), 'o bloco é só leitura: não pode usar ' + proibido);
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  for (const r of ['TELAS_V.movCombustivel=', 'TELAS_V.movLenha=', 'TELAS_V.movProducao=', 'TELAS_V.almMov=function']) assert.ok(b.includes(r), 'rota ' + r);
  assert.ok(b.includes("baseRel('COMPROVANTE DE MOVIMENTAÇÃO'") && b.includes("kind:'movimentacao'") && b.includes('acaoDocumento('), 'comprovante no gerador de documentos do sistema, com visualizar, imprimir, PDF e compartilhar');
  assert.ok(app.includes("['#/movCombustivel','lupa','Movimentações',['movCombustivel'],'movCombustivel']") && app.includes("['#/movLenha','lupa','Movimentações',['movLenha'],'movLenha']"), 'Movimentações no menu da Lenha e do Combustível');
  assert.ok(app.includes("{r:'#/movProducao',m:'setor-producao',ic:'lupa',l:'Movimentações',at:['movProducao']}") && /window\.PRODUCAO_SETOR=\{[^}]*shellP\}/.test(app), 'aba Movimentações na Produção');
  assert.ok(app.indexOf('<script id="movimentacoes-v151">') > app.indexOf('<script id="lanc-filtros-v129">'), 'vem depois do padrão de lançamentos (V129)');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-movimentacoes.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V157: revisões e manutenção da frota (Setor de Combustível) ---------- */
teste('frota', 'V157: Revisões e manutenção da frota dentro do Combustível, sobre o cadastro de Veículos e máquinas, sem coleção nova e sem apagar', () => {
  const app = ler('app/jb-gestao.html');
  for (const id of ['<style id="frota-revisoes-v157-css">', '<script id="frota-revisoes-v157">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const b = /<script id="frota-revisoes-v157">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(b.includes("const COL='clCtrl';") && b.includes("const TIPO={frRev:'frRev',frPlano:'frPlano',frLeit:'frLeit'};"), 'grava na coleção clCtrl (já liberada para o setor), com o tipo no registro');
  assert.ok(!/DATA,\s*\{\s*\[?['"]?fr/.test(b) && !/Object\.assign\(DATA/.test(b), 'nenhuma coleção nova');
  assert.ok(/apagar=async function\(col,rec\)\{if\(TIPO\[col\]\)\{[^}]*throw e\}/.test(b), 'registros de revisão não são apagados');
  for (const m of ['frRev', 'frPlano', 'frLeit']) assert.ok(new RegExp('MODS\\.' + m + '=\\{[^]*?semExcluir:true').test(b), m + ' sem excluir');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)|localStorage/.test(b), 'navegação só pelo JBNAV e nada guardado no navegador');
  assert.ok(b.includes("const frota=()=>DATA.locais.filter(l=>l.setor==='combustivel'"), 'a frota é o cadastro de Veículos e máquinas do Combustível');
  assert.ok(b.includes("baseRel('RELATÓRIO DE REVISÕES E MANUTENÇÃO DA FROTA'") && b.includes("baseRel('FICHA DE MANUTENÇÃO DO VEÍCULO'") && b.includes('itensAcaoDoc('), 'relatórios no gerador de documentos (ver, imprimir, PDF, compartilhar)');
  assert.ok(app.includes("['#/frota','ferramenta','Revisões e manutenção',['frota','frRev','frPlano','frLeit'],'frota']"), 'no menu do Combustível');
  assert.ok(app.indexOf('<script id="frota-revisoes-v157">') > app.indexOf('<script id="pendencias-v81">'), 'vem depois das pendências (V81), onde ficam os avisos');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-frota.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V152: variação de vendas por vendedor ---------- */
teste('variacoes', 'V152: variação de vendas por vendedor na aba Variações de Vendas, só leitura e sem mexer nas variações (V73) nem no Setor de Vendas', () => {
  const app = ler('app/jb-gestao.html');
  for (const id of ['<style id="variacoes-vendedor-v152-css">', '<script id="variacoes-vendedor-v152">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const m = /<script id="variacoes-vendedor-v152">([\s\S]*?)<\/script>/.exec(app); const b = m[1];
  assert.ok(app.indexOf('<script id="variacoes-vendedor-v152">') > app.indexOf('<script id="variacoes-v73">'), 'vem depois das variações (V73), que ele completa');
  for (const proibido of ['gravar(', 'apagar(', 'atualizar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'salvarPrefs(', 'localStorage', 'APP.db', 'jbcore', 'execute_sql', 'fetch(']) assert.ok(!b.includes(proibido), 'a seção só lê: não pode usar ' + proibido);
  assert.ok(!/\bDATA\b/.test(b), 'a seção não mexe nos dados carregados (lê as vendas por vendasFatV)');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(b.includes("const ROTA='setor-variacoes',SETOR='vendas',TITULO='Variação de vendas por vendedor';") && b.includes('const t0=TELAS_V[ROTA];') && b.includes('vendasFatV({ini:P.A.ini,fim:P.A.fim})'), 'na aba Variações de Vendas, com as mesmas vendas faturadas do cartão Faturamento');
  // as variações (V73) continuam com a mesma rota, as mesmas peças e o mesmo acesso (V85), sem nada da seção nova
  const v73 = /<script id="variacoes-v73">([\s\S]*?)<\/script>/.exec(app); assert.ok(v73, 'bloco das variações (V73)');
  assert.ok(v73[1].includes("const ROTA='setor-variacoes',ROTA_DP='dpvariacoes';") && v73[1].includes('window.VARIACOES_V73={SETS,ORDEM,setorVisivel,setoresVisiveis,val,comparar,fmt,VR,veVariacoes};') && v73[1].includes("const SO_ESTES=['u_FZmOBZqQYLD0VE7xkGL8AA','u_IUQfnrH8QROQdTs42EhcUQ'];"), 'variações (V73/V85) com a mesma rota, as mesmas peças e o mesmo acesso');
  assert.ok(!v73[1].includes('vvd') && !v73[1].includes('V152'), 'o bloco das variações (V73) não foi mexido para a seção nova');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-variacoes-vendedor.mjs'), 'teste no navegador roda na conferência automática');
});

teste('lenha', 'V159: Contas a pagar da Lenha com um cartão por fornecedor (mesmos números, só leitura; Combustível e Vendas sem mudança)', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('const SEM_FORN_V='); const j = app.indexOf('/* ================= relatórios: a mesma tela de relatórios do sistema', i);
  assert.ok(i > 0 && j > i, 'trecho da V159 dentro dos setores operacionais');
  const b = app.slice(i, j);
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'localStorage', 'location.hash', 'location.replace(', 'history.back(']) assert.ok(!b.includes(proibido), 'a tela só lê e navega pelo JBNAV: não pode usar ' + proibido);
  assert.ok(b.includes("const porForn=!venda&&s==='lenha';"), 'só o Setor da Lenha junta por fornecedor');
  assert.ok(b.includes('const fin=base.map(v=>{const f=finVenda(v);') && b.includes('saldo:round2(soma(ok,x=>x.f.saldo))'), 'o total do fornecedor é a soma do finVenda das compras (o mesmo número de antes)');
  assert.ok(b.includes('window.CPL_LENHA.abrirPagar(fid)') && b.includes('window.CPL_LENHA.podePagar()'), 'Pagar do cartão = PAGAR / DAR BAIXA do Financeiro, só para quem registra lá');
  assert.ok(b.includes('modalPagamentoV(v)') && b.includes('totalPorParteRel(O,rows.map(x=>x.v))'), 'compras de um fornecedor (e Combustível/Vendas) continuam com o Pagar de cada compra e o total por fornecedor no Exportar');
  // agrupamento: função pura com dados de exemplo
  const r2 = (v) => Math.round((+v || 0) * 100) / 100;
  const g = new Function('FORN', 'nomeFornecedor', 'parteSnap', 'cancV', 'round2', 'soma', b.slice(0, b.indexOf('function telaFinV(')) + ';return gruposFornV;')(
    (id) => ({ f1: { nome: 'VASCO' }, f2: { nome: 'EDUARDO' } })[id], (f) => (f ? f.nome : ''), (v) => v.fornecedor || {}, (v) => v.status === 'Cancelada', r2, (xs, fn) => xs.reduce((a, x) => a + (+fn(x) || 0), 0));
  const x = (id, forn, venc, total, pago, st, extra) => ({ v: { id, fornecedorId: forn, vencimento: venc, ...(extra || {}) }, f: { total, pago, saldo: r2(total - pago), status: st }, atraso: st === 'Vencido' ? 3 : 0 });
  const G = g([x('a', 'f1', '2026-11-20', 1672.45, 0, 'Vencido'), x('b', 'f2', '2026-11-23', 2284.8, 0, 'Pendente'), x('c', 'f1', '2026-11-21', 1797.25, 0, 'Vencido'), x('d', 'f1', '2026-11-23', 1789.45, 0, 'Pendente'), x('e', 'f1', '2026-11-22', 500, 0, 'Cancelado', { status: 'Cancelada' }), x('h', '', '2026-11-25', 100, 40, 'Parcial', { fornecedor: { nome: 'Avulso' } })]);
  assert.equal(G.length, 3, 'um grupo por fornecedor (sem fornecedor fica num grupo só)');
  assert.deepEqual([G[0].nome, G[0].n, G[0].nAb, G[0].nCanc, G[0].saldo, G[0].vencido, G[0].venc, G[0].st], ['VASCO', 3, 3, 1, 5259.15, 3469.7, '2026-11-20', 'Vencido'], 'VASCO: 3 compras somadas, cancelada fora da conta, vencimento mais antigo');
  assert.deepEqual([G[1].nome, G[1].saldo, G[1].st], ['EDUARDO', 2284.8, 'Pendente']);
  assert.deepEqual([G[2].fid, G[2].nome, G[2].saldo, G[2].st], ['__sem', 'Avulso', 60, 'Parcial'], 'compra sem fornecedor: grupo próprio, pagamento parcial');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-pagar-lenha-fornecedor.mjs'), 'teste no navegador roda na conferência automática');
});
teste('lenha', 'V173: preço do combustível para o fornecedor de lenha vem do cadastro do combustível; sem ele, o custo por litro; o custo do estoque não muda', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('function precoFornLenhaV(pid)'); const j = app.indexOf('const valorEstoqueP=', i);
  assert.ok(i > 0 && j > i, 'funções da V173 junto do custo por litro');
  const b = app.slice(i, j);
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'location.hash', 'localStorage']) assert.ok(!b.includes(proibido), 'o cálculo só lê: não pode usar ' + proibido);
  // funções puras com dados de exemplo
  const prods = {
    s500: { id: 's500', setor: 'combustivel', tipoItem: 'Combustível', situacao: 'Ativo', precoFornLenha: 7.9 },
    s10: { id: 's10', setor: 'combustivel', tipoItem: 'Combustível', situacao: 'Ativo' },
    oleo: { id: 'oleo', setor: 'combustivel', tipoItem: 'Óleo lubrificante', situacao: 'Ativo', precoFornLenha: 30 },
    vazio: { id: 'vazio', setor: 'combustivel', tipoItem: 'Combustível', situacao: 'Ativo', precoFornLenha: '' },
  };
  const custos = { s500: 7.79, s10: 7.9251, oleo: 25 };
  const ehComb = (p) => !!p && p.setor === 'combustivel' && (!p.tipoItem || p.tipoItem === 'Combustível');
  const fz = (lista) => new Function('PROD', 'ehCombustivelV', 'custoMedio', 'DATA', b + ';return {precoFornLenhaV,precoSugeridoFornLenhaV,prodFornLenhaPadraoV};')(
    (id) => lista.find((p) => p.id === id), ehComb, (id) => custos[id] || 0, { produtos: lista });
  const f = fz(Object.values(prods));
  assert.equal(f.precoSugeridoFornLenhaV('s500'), 7.9, 'S500 com preço para fornecedor no cadastro: R$ 7,90 (não o custo de R$ 7,79)');
  assert.equal(f.precoSugeridoFornLenhaV('s10'), 7.93, 'sem preço no cadastro: o custo por litro, arredondado');
  assert.equal(f.precoFornLenhaV('oleo'), 0, 'só combustível tem preço para fornecedor');
  assert.equal(f.precoSugeridoFornLenhaV('vazio'), '', 'sem preço e sem compra: em branco');
  assert.equal(f.precoSugeridoFornLenhaV(''), '', 'sem combustível escolhido: em branco');
  assert.equal(f.prodFornLenhaPadraoV(), 's500', 'o único combustível com preço vem escolhido no abastecimento do fornecedor');
  assert.equal(fz([prods.s500, { ...prods.s10, precoFornLenha: 8.1 }]).prodFornLenhaPadraoV(), '', 'com dois combustíveis com preço, nenhum vem escolhido');
  assert.equal(fz([{ ...prods.s500, situacao: 'Inativo' }, prods.s10]).prodFornLenhaPadraoV(), '', 'combustível inativo não vem escolhido');
  // onde o preço é usado
  assert.ok(app.includes('const precoCB=pid=>precoSugeridoFornLenhaV(pid);'), 'abastecimento para fornecedor de lenha (Setor de Combustível e "Combustível que ele levou" da Lenha) usa o preço do cadastro');
  assert.ok(app.includes('const precoSugerido=pid=>precoSugeridoFornLenhaV(pid);'), 'pagamento de lenha com combustível (V62) também');
  assert.ok(app.includes("{k:'precoFornLenha',l:'Preço para fornecedor de lenha (R$ por litro)',t:'moeda',sh:r=>ehCombustivelV(r)"), 'campo no cadastro do combustível, só para combustível');
  assert.ok(app.includes("if(k==='produtoId'&&st.abastecidoEm===CBL&&!st.criadoEm&&veioSozinho())sugere()"), 'trocar o combustível troca só o preço que veio sozinho');
  // o custo por litro (estoque, produção, abastecimentos) não usa o preço do fornecedor
  const custo = app.slice(app.indexOf('function custoMedioNota(pid)'), app.indexOf('function custoMedio(pid)'));
  assert.ok(custo.length > 100 && !custo.includes('precoFornLenha') && !custo.includes('FornLenha'), 'o custo por litro não usa o preço para fornecedor');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-preco-fornecedor-lenha.mjs'), 'teste no navegador roda na conferência automática');
});
teste('lenha', 'V287: Lenha mais simples: só arruma o que aparece primeiro, não grava lançamento e volta à tela completa por uma chave', () => {
  const app = ler('app/jb-gestao.html'); const i = app.indexOf('<script id="v287-lenha-simples">'); assert.ok(i > 0, 'bloco'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(b.includes('CFG.lenhaCompleta===true') && b.includes('Voltar à tela completa da Lenha'), 'chave para voltar');
  assert.ok(!/gravar\(|apagar\(|\.delete\(|finVenda|custoMedio/.test(b), 'não grava lançamento nem recalcula');
  assert.ok(b.includes("const EM_ABERTO=['rc_pagar','rc_vencidas','rc_lenha_saldo'];"), 'contas em aberto sem corte de período');
});
teste('lenha', 'V175: início da Lenha mostra em “Contas a pagar” o total de cada fornecedor (um por linha, mesmos números do Ver contas, só leitura; Combustível sem mudança)', () => {
  const app = ler('app/jb-gestao.html');
  const a = app.indexOf('function inicioConsumoV(c,s){'); const ini = app.slice(a, app.indexOf('JB_MES.ligar(c,s);', a));
  assert.ok(a > 0 && ini.includes("${escContas?'':s==='lenha'?blocoPagarFornV(N):`<div class=\"bloco\"><h3>Contas a pagar"), 'só o início da Lenha troca o cartão');
  assert.ok(ini.includes("x.f.status==='Vencido'?'venceu em ':'vence em '"), 'o cartão de antes (uma linha por compra) continua para o Combustível com “Mostrar contas”');
  const i = app.indexOf('const MAX_FORN_INI_V='); const j = app.indexOf('function telaFinV(', i); const k = app.indexOf('const SEM_FORN_V=');
  assert.ok(k > 0 && i > app.indexOf('function gruposFornV(') && j > i, 'o cartão fica junto da V159 e usa o mesmo agrupamento por fornecedor');
  const b = app.slice(i, j);
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'localStorage', 'location.hash', 'location.replace(', 'history.back(']) assert.ok(!b.includes(proibido), 'o cartão só lê: não pode usar ' + proibido);
  assert.ok(b.includes('gruposFornV(N.aberto.map(x=>({v:x.v,f:x.f,atraso:atrasoFinV(x.v,x.f)})))'), 'os números são os da tela Contas a pagar (gruposFornV sobre o finVenda de cada compra em aberto)');
  // função pura com dados de exemplo
  const r2 = (v) => Math.round((+v || 0) * 100) / 100;
  const fMoeda = (v) => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fData = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const HOJE = '2026-11-25';
  const bloco = new Function('FORN', 'nomeFornecedor', 'parteSnap', 'cancV', 'round2', 'soma', 'atrasoFinV', 'fMoeda', 'fData', 'hoje', 'esc', 'lstV', app.slice(k, j) + ';return blocoPagarFornV;')(
    (id) => ({ f1: { nome: 'FORNECEDOR A' }, f2: { nome: 'FORNECEDOR B' }, f3: { nome: 'FORNECEDOR C' }, f4: { nome: 'FORNECEDOR D' } })[id], (f) => (f ? f.nome : ''), (v) => v.fornecedor || {}, (v) => v.status === 'Cancelada', r2,
    (xs, fn) => xs.reduce((s, x) => s + (+fn(x) || 0), 0), (v, f) => (f.status === 'Vencido' ? 3 : 0), fMoeda, fData, () => HOJE, esc, (itens, vazio) => '<LST>' + JSON.stringify({ itens, vazio }) + '</LST>');
  const lst = (html) => JSON.parse(/<LST>(.*)<\/LST>/.exec(html)[1]);
  const x = (id, forn, venc, total, pago, st) => ({ v: { id, fornecedorId: forn, vencimento: venc, data: '2026-11-14' }, f: { total, pago, saldo: r2(total - pago), status: st } });
  const h = bloco({ aberto: [x('a', 'f1', '2026-11-20', 1672.45, 0, 'Vencido'), x('b', 'f2', '2026-11-28', 2284.8, 0, 'Pendente'), x('c', 'f1', '2026-11-21', 1797.25, 0, 'Vencido'), x('d', 'f1', '2026-11-30', 1789.45, 0, 'Pendente'),
    x('e', 'f3', '', 17220.95, 0, 'Pendente'), x('f', 'f2', HOJE, 100, 0, 'Pendente'), x('g', 'f4', '2026-11-10', 700, 200, 'Vencido')] });
  const L = lst(h).itens;
  assert.deepEqual(L.map((y) => [y.href, y.t, y.s, y.v, y.cls]), [
    ['#/pagar/f4', 'FORNECEDOR D', '1 compra · tudo vencido', 'R$ 500,00', 'a-pe'],
    ['#/pagar/f3', 'FORNECEDOR C', '1 compra · sem vencimento', 'R$ 17.220,95', 'a-at'],
    ['#/pagar/f1', 'FORNECEDOR A', '3 compras · R$ 3.469,70 vencido', 'R$ 5.259,15', 'a-pe'],
    ['#/pagar/f2', 'FORNECEDOR B', '2 compras · vence hoje', 'R$ 2.384,80', 'a-at']], 'um fornecedor por linha, na ordem da tela Contas a pagar, com o total, o vencido e o próximo vencimento');
  assert.ok(h.includes('Falta pagar <b>R$ 25.364,90</b> a 4 fornecedores · <b style="color:var(--pe)">R$ 3.969,70 vencido</b>'), 'resumo: quanto falta pagar, a quantos fornecedores e quanto já venceu');
  assert.ok(h.includes('<span class="n" title="2 fornecedores com conta vencida">2</span>') && h.includes('<a href="#/pagar">Ver contas</a>') && h.includes('class="bloco cpf175"'), 'número vermelho = fornecedores com conta vencida; “Ver contas” continua');
  const muitos = lst(bloco({ aberto: Array.from({ length: 11 }, (_, n) => ({ v: { id: 'm' + n, fornecedorId: 'g' + n, fornecedor: { nome: 'F' + n }, vencimento: '2026-12-' + String(n + 1).padStart(2, '0'), data: HOJE }, f: { total: 10, pago: 0, saldo: 10, status: 'Pendente' } })) })).itens;
  assert.deepEqual([muitos.length, muitos[8].href, muitos[8].t, muitos[8].v], [9, '#/pagar', 'Mais 3 fornecedores', 'R$ 30,00'], 'mais de 8 fornecedores: os outros somam numa linha que leva ao Ver contas');
  const vazio = bloco({ aberto: [] });
  assert.ok(lst(vazio).itens.length === 0 && lst(vazio).vazio === 'Nenhuma conta em aberto.' && !vazio.includes('Falta pagar') && !vazio.includes('class="n"'), 'sem conta em aberto: “Nenhuma conta em aberto.”');
  assert.ok(app.includes('.bloco.cpf175 .lst b,.bloco.cpf175 .lst small{white-space:normal}'), 'no celular o nome e a linha de baixo quebram a linha em vez de cortar');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-inicio-lenha-contas.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- execução ---------- */
/* ---------- Centro de Inventário ---------- */
teste('inventario', 'programa: módulo presente e ligado à ponte do Claude pela função própria', () => {
  const app = ler('app/jb-gestao.html');
  for (const id of ['inv-estilos', 'inv-qr-gerador', 'inv-qr-leitor', 'inv-centro']) assert.ok(app.includes(`id="${id}"`), id);
  assert.ok(app.includes("inv.api_ponte("), 'a ponte chama inv.api_ponte');
  assert.ok(app.includes("JB_NUVEM_API.rpc('jb_inv'"), 'a nuvem chama jb_inv');
  assert.ok(!/localStorage\.setItem\([^)]*inv_(bens|dados)/.test(app), 'dados do inventário não ficam no navegador');
});
teste('inventario', 'setor da cerâmica (18/11/2026): sem cadastro nem escolha de empresa; a empresa única vem das Configurações', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="inv-centro">');
  assert.ok(i > 0, 'bloco do Centro de Inventário');
  const bloco = app.slice(i, app.indexOf('</script>', i));
  assert.ok(!bloco.includes("['empresas','Empresas'") && !bloco.includes('TELA.empresas'), 'sem a tela Empresas');
  assert.ok(!/Cadastrar empresa|Empresas cadastradas|Ver todas as empresas|Inventário individual por empresa|invEmpP|várias empresas/.test(bloco), 'nada de cadastro, contagem ou escolha de empresa');
  assert.ok(/function ctx\(\)\{return ''\}/.test(bloco), 'telas sem caixa de escolha de empresa');
  assert.ok(bloco.includes('function dadosCeramica(){') && bloco.includes('CFG.empresa'), 'a empresa única usa os dados das Configurações');
  assert.ok(bloco.includes("chamar('painel',{empresa_id:eid()})"), 'o painel é só o da cerâmica');
});
/* ---------- identidade documental (V111): um só lugar para logo, cabeçalho e rodapé de todos os documentos ---------- */
teste('documentos', 'identidade central: configuração única, logo sem imagem fixa nos geradores e padrão em todos os formatos', () => {
  const app = ler('app/jb-gestao.html');
  for (const f of ['function idDocs()', 'function carimboDoc(', 'function metaDoc(', 'function linhaInstDoc()', 'function rodInstDoc()', 'function htmlIdDocs(', 'function previaIdDocs(', 'function tituloFormalDoc(', 'function logoDocSrc()']) assert.ok(app.includes(f), 'falta ' + f);
  assert.ok(app.includes("sec('Identidade visual e documentos'"), 'seção nas Configurações');
  // a logo dos documentos vem só da configuração central (CFG.marcaImg) ou da logo oficial embutida; nenhum gerador traz imagem própria
  const fora = app.replace(/var LOGO_CC='data:image[^']+'/, '').split('\n').filter((l) => /addImage\(\s*'data:image|<img[^>]+class="fvd-logo"[^>]+src="data:image/.test(l));
  assert.equal(fora.length, 0, 'imagem fixa em gerador de documento');
  // tela, PDF e Word usam as mesmas peças centrais
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); return app.slice(i, app.indexOf(fim, i + ini.length)); };
  const html = trecho('function htmlDoc(D,opc){', '\n/* ---------- PDF, no mesmo desenho'), pdf = trecho('function pdfDoc(D){', '\nconst nomeArqDoc='), word = trecho('function wordDoc(D){', '\nasync function baixarWordDoc');
  for (const [n, t] of [['tela', html], ['PDF', pdf], ['Word', word]]) for (const peca of ['carimboDoc(D)', 'metaDoc(D)', 'sobreTituloDoc(D)', 'rodapeDoc(D)', 'linhaCabDoc(D)']) assert.ok(t.includes(peca), n + ' sem ' + peca);
  // documentos com desenho próprio também passam pelo cabeçalho e rodapé centrais
  assert.ok(/function faixaPdf\(p,e,tit,sub\)\{[^\n]*\n return cabPdfCC\(/.test(app), 'inventário usa o cabeçalho central');
  assert.ok(trecho('function fichaFeriasPDF(fid){', '\n}\n').includes('cabPdfCC(') && trecho('function fichaFeriasPDF(fid){', '\n}\n').includes('rodPdfCC('), 'ficha de férias usa as peças centrais');
  // impressão: página A4 numerada só para a folha de documento; ticket térmico e etiquetas continuam com a página própria
  assert.ok(app.includes('#printDoc.folha{page:jbdoc}') && !/#printDoc\{page:jbdoc\}/.test(app), 'página A4 só para a folha');
  assert.ok(app.includes('counter(page) " de " counter(pages)'), 'numeração de páginas na impressão');
});
teste('documentos', 'comprovante do lançamento (V120): em todos os setores, inclusive o Pessoal, só leitura', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="comprovante-lanc-v120">'), j = app.indexOf('</script>', i);
  assert.ok(i > 0 && j > i, 'bloco do comprovante do lançamento');
  const bloco = app.slice(i, j);
  // telas do menu do DP e telas dos outros setores
  assert.ok(bloco.includes('MENU.forEach') && bloco.includes('return DPS.has(mod)||') && bloco.includes('ROTAS_SETOR.includes(mod)'), 'regra de setor');
  // só leitura: o bloco não grava, não apaga e não registra nada
  assert.ok(!/\b(gravar|apagar|registrarLog|salvarRegistro)\(|APP\.db\b|\.set\(|\.delete\(/.test(bloco), 'o comprovante não pode gravar nada');
  // sai do que está gravado e usa o visualizador central de documentos
  assert.ok(bloco.includes('Salve as alterações antes') && bloco.includes('verDoc(D)') && bloco.includes("baseRel("), 'usa o registro gravado e o padrão dos documentos');
  assert.ok(app.includes("COMP_LANC.botao(mod,st)") && app.includes("if(a==='comprovante')") && app.includes('data-a="comprovante"'), 'botão no lançamento e no compromisso do Financeiro');
});
teste('documentos', 'nomenclatura: títulos formais sem mudar os dados', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('const TITULOS_FORMAIS=['), j = app.indexOf('const CAB_FORMAL=', i);
  assert.ok(i > 0 && j > i);
  const { tituloFormalDoc } = new Function(app.slice(i, j) + ';return {tituloFormalDoc};')();
  assert.equal(tituloFormalDoc('Contas a pagar'), 'Relatório de Contas a Pagar');
  assert.equal(tituloFormalDoc('Custo da lenha mês a mês'), 'Demonstrativo Mensal do Custo da Lenha');
  assert.equal(tituloFormalDoc('1. Vendas por período · 01/11/2026 a 30/11/2026'), 'Relatório de vendas por período · 01/11/2026 a 30/11/2026');
  assert.equal(tituloFormalDoc('Relatório de contratos'), 'Relatório de contratos', 'o que já é formal não muda');
  assert.equal(tituloFormalDoc('Espelho de ponto (gerencial) · Fulano · 11/2026'), 'Espelho de Ponto (gerencial) · Fulano · 11/2026');
});
/* ---------- V120: documento de cada lançamento, Lançamentos do setor e tela padrão de relatórios ---------- */
teste('documentos', 'V120: Lançamentos do setor e documentos nos relatórios de todos os setores, só leitura, sem botão repetido', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  assert.equal(app.split('<script id="v120-relatorios-documentos">').length - 1, 1, 'bloco V120 uma vez só');
  assert.ok(app.indexOf('<script id="v120-relatorios-documentos">') > app.indexOf('<script id="custo-buscar-v115">'), 'bloco V120 depois de todos os setores');
  const bloco = trecho('<script id="v120-relatorios-documentos">', '</script>');
  // só leitura: o bloco não grava, não apaga e não registra nada
  for (const proibido of ['gravar(', 'apagar(', 'bucketPut(', 'gravarRegistro(', 'registrarLog(', '.set(', '.update(', '.delete(', 'salvarCfg(']) assert.ok(!bloco.includes(proibido), 'o bloco V120 não pode chamar ' + proibido);
  for (const s of ['dp', 'producao', 'financeiro', 'vendas', 'lenha', 'combustivel', 'almox', 'paletes', 'barro', 'fiscal']) assert.ok(new RegExp('\\n ' + s + ':\\(\\)=>').test(trecho('const FONTES_LANC={', 'function lancamentosSetor(')), 'Lançamentos do setor sem o setor ' + s);
  // a janela continua com um botão só (o Comprovante); os relatórios usam o mesmo documento
  assert.ok(!/abrirRegistro\s*=|abrirObrig\s*=|telaFicha\s*=/.test(bloco), 'o bloco V120 não põe outro botão na janela');
  assert.ok(bloco.includes('C.doc(mod,r)') && bloco.includes('C.docObrig(') && bloco.includes('const temDoc=mod=>!!MODS[mod]'), 'relatórios com o documento do botão Comprovante, em todos os setores');
  assert.ok(bloco.includes('sensDe(mod,id)') && bloco.includes('veSensivel()'), 'documento respeita os campos sigilosos');
  // tela padrão de relatórios: pesquisa, filtros, imprimir, compartilhar e linhas que abrem o lançamento
  const rel = trecho('function telaRelatorios(el,cfg){', '\n/* ================= configurações');
  for (const p of ['filtrosExtraRel(R,res,U)', 'data-x="imprimir"', 'data-x="compartilhar"', 'acaoLinhaRel(tr,', 'ligarFiltrosExtraRel(el,U)', "data-sem-total"]) assert.ok(rel.includes(p), 'telaRelatorios sem ' + p);
  const exp = trecho('function exportar(formato,nome,cols,rows,titulo,opc){', '/* CSV para o Excel');
  assert.ok(exp.includes("formato==='imprimir'") && exp.includes("formato==='compartilhar'"), 'exportar com Imprimir e Compartilhar');
  // setores com tela própria de relatórios passam para a tela padrão, com os mesmos cálculos
  assert.ok(trecho('function telaRelAlm(c){', '\n}\n').includes('dadosRelAlm()') && trecho('function telaRelAlm(c){', '\n}\n').includes('telaRelatorios(c,'), 'almoxarifado na tela padrão');
  assert.ok(trecho('function telaRelPal(c){', '\n}\n').includes('dadosRelPal()') && app.includes('function dadosRelPal(){'), 'paletes na tela padrão');
  assert.ok(trecho("function telaRel(c){\n if(UR.id&&UR.id!==URB._sinc", '\n}\n').includes('dadosRel()'), 'barro na tela padrão');
  assert.ok(app.includes("{ r: '#/setor-fiscal/relatorios', k: 'relatorios'") && app.includes('relatorios: relatoriosFis'), 'Setor Fiscal com Relatórios');
  // pesquisa e filtros de situação e responsável: mesma conta da tela, sem mexer nas linhas originais
  const ajudas = trecho('const REL_COL_SIT=', '\nconst linhaAbreRel=');
  const f = new Function('esc', 'semAcento', 'fData', 'fMoeda', 'fNum', 'fHm', ajudas + ';return {filtrosExtraRel};')(
    (x) => String(x), (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), (x) => x, (x) => 'R$ ' + x, (x) => String(x), (x) => String(x)).filtrosExtraRel;
  const res = { cols: [{ k: 'tipo', l: 'Tipo' }, { k: 'sit', l: 'Situação' }, { k: 'resp', l: 'Responsável' }], rows: [{ tipo: 'Vale', sit: 'Pago', resp: 'Ana' }, { tipo: 'Hora extra', sit: 'Pendente', resp: 'João' }, { tipo: 'Vale', sit: 'Pendente', resp: 'João' }] };
  const R = { f: ['periodo'] };
  let x = f(R, res, {});
  assert.equal(x.rows.length, 3); assert.ok(!x.ativo && /data-r="_sit"/.test(x.html) && /data-r="_resp"/.test(x.html) && /data-rbusca/.test(x.html));
  x = f(R, res, { _sit: 'Pendente' }); assert.equal(x.rows.length, 2); assert.ok(x.ativo);
  x = f(R, res, { _sit: 'Pendente', _resp: 'Ana' }); assert.equal(x.rows.length, 0);
  x = f(R, res, { _q: 'hóra' }); assert.deepEqual(x.rows.map((r) => r.tipo), ['Hora extra'], 'pesquisa sem diferença de acento');
  x = f({ f: ['usuario', 'stvenda'] }, res, {}); assert.ok(!/data-r="_sit"/.test(x.html) && !/data-r="_resp"/.test(x.html), 'relatório que já filtra situação e usuário não ganha filtro repetido');
  assert.equal(res.rows.length, 3, 'as linhas do relatório não mudam');
});
/* ---------- comprovante de entrega de lenha: conta com o fornecedor (pedido do Jeferson, 18/11/2026) ---------- */
teste('documentos', 'comprovante de entrega de lenha: saldo anterior + esta entrega = total devido ao fornecedor, só leitura', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  const fn = trecho('function contaFornLenhaV(v){', '\nfunction docEntregaLenhaV(v){');
  for (const proibido of ['gravar(', 'apagar(', 'bucketPut(', 'registrarLog(', '.set(', '.update(', '.delete(']) assert.ok(!fn.includes(proibido), 'a conta do comprovante não pode gravar nada: ' + proibido);
  const doc = trecho('function docEntregaLenhaV(v){', '\nfunction docRelLenhaDonoV(v){');
  assert.ok(doc.includes("total:['TOTAL DEVIDO',fMoeda(cf.total)]") && doc.includes("foot:['Total devido ao fornecedor',fMoeda(cf.total)]"), 'cupom e folha A4 com o total devido ao fornecedor');
  // o cupom (tela e PDF) desenha o total do bloco no mesmo destaque do total do cupom
  assert.ok(app.includes('${b.total?`<div class="cp-sep d"></div><div class="cp-total">') && app.includes('if(b.total){sep(1);lr(b.total[0],b.total[1],{b:1,s:fs+2.4})'), 'total do bloco no cupom (tela e PDF)');
  const r2 = (v) => Math.round((+v || 0) * 100) / 100;
  const montar = (win, DATA, finVenda) => new Function('ehLenhaV', 'cancV', 'round2', 'window', 'DATA', 'finVenda', 'console', fn + ';return contaFornLenhaV;')(
    (v) => !!(v && v.setor === 'lenha' && v.tipoOp === 'compra'), (v) => !!v && v.status === 'Cancelada', r2, win, DATA, finVenda, { warn() {} });
  const v = { id: 'e3', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-11-12', numero: 6, total: 300 };
  // com o Financeiro: os saldos do CPL_LENHA; mesmo dia conta pelo número; compromisso da conta entra pela data
  const conta = { saldo: 2075, credito: 0, ents: [{ id: 'e1', data: '2026-11-10', numero: 2, saldo: 1000 }, { id: 'e2', data: '2026-11-12', numero: 5, saldo: 500 }, { id: 'e3', data: '2026-11-12', numero: 6, saldo: 300 }, { id: 'e4', data: '2026-11-13', numero: 7, saldo: 200 }],
    tits: [{ data: '2026-11-11', saldo: 50 }, { data: '2026-11-14', saldo: 25 }] };
  let pedido = null;
  let f = montar({ CPL_LENHA: { conta: (fid) => { pedido = fid; return conta; } } }, { compras: [] }, () => ({ saldo: 0 }));
  let x = f(v);
  assert.equal(pedido, 'f1');
  assert.deepEqual([x.antes, x.esta, x.depois, x.total, x.credito], [1550, 300, 225, 2075, 0], 'antes 1.000 + 500 + 50 · esta 300 · depois 200 + 25');
  assert.equal(r2(x.antes + x.esta + x.depois), x.total, 'a conta fecha');
  // cancelada, importada do controle antigo, sem fornecedor ou fora da lenha: sem conta
  for (const w of [{ ...v, status: 'Cancelada' }, { ...v, historico: true }, { ...v, fornecedorId: '' }, { ...v, setor: 'combustivel' }]) assert.equal(f(w), null);
  // entrega que o Financeiro não conhece ou falha na conta: sem o quadro (o comprovante sai igual)
  assert.equal(f({ ...v, id: 'outra' }), null);
  assert.equal(montar({ CPL_LENHA: { conta: () => { throw new Error('falha'); } } }, { compras: [] }, () => ({ saldo: 0 }))(v), null);
  // crédito da cerâmica (adiantamento ou combustível acima do devido)
  x = montar({ CPL_LENHA: { conta: () => ({ saldo: 0, credito: 250, ents: [{ id: 'e3', data: '2026-11-12', numero: 6, saldo: 0 }], tits: [] }) } }, { compras: [] }, () => ({ saldo: 0 }))(v);
  assert.deepEqual([x.antes, x.esta, x.total, x.credito], [0, 0, 0, 250]);
  // sem o módulo do Financeiro: soma dos saldos das entregas do mesmo fornecedor (outras ficam de fora)
  const compras = [{ ...v, s: 300 }, { id: 'e1', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-11-10', numero: 2, s: 1000.1 },
    { id: 'e4', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-11-13', numero: 7, s: 200.2 }, { id: 'x1', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f2', data: '2026-11-10', numero: 3, s: 999 },
    { id: 'x2', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-11-10', numero: 4, s: 999, status: 'Cancelada' }, { id: 'x3', setor: 'lenha', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-01-10', numero: 1, s: 999, historico: true },
    { id: 'x4', setor: 'combustivel', tipoOp: 'compra', fornecedorId: 'f1', data: '2026-11-10', numero: 8, s: 999 }];
  x = montar({}, { compras }, (c) => ({ saldo: c.s }))(v);
  assert.deepEqual([x.antes, x.esta, x.depois, x.total], [1000.1, 300, 200.2, 1500.3]);
});
/* =====================================================================
   Contratos com inteligência artificial (V125)
   ===================================================================== */
teste('contratos', 'aba Contratos: criação por pedido livre, biblioteca, base jurídica e documento assinado travado', () => {
  const app = ler('app/jb-gestao.html');
  assert.equal(app.split('function telaCentral(el){').length - 1, 1, 'uma só tela de Contratos no Setor Pessoal (a nova substitui a antiga)');
  for (const f of ['function telaCtIA(', 'function ctVerificar(', 'function ctRefs(', 'function ctAplicarOps(', 'async function ctRegistrarAssinatura(', 'function ctDerivar(', 'function ctDuplicar(', 'async function ctSalvarModelo(']) assert.ok(app.includes(f), f);
  assert.ok(app.includes('Criar contrato com inteligência artificial') && app.includes('Descreva o contrato ou documento que você precisa. Explique a finalidade, as condições, as obrigações e as informações que deseja incluir.'), 'campo de pedido livre com a orientação');
  assert.ok(app.includes("if(rec&&rec.modelo==='ia')return telaCtIA(el,rec);") && app.includes("if(r.id==='ia')return telaCtIA(el,null);"), 'o documento da IA abre pela mesma rota dos documentos');
  // regras que a IA recebe sempre
  const regras = app.slice(app.indexOf('function ctRegras(S){'), app.indexOf('function ctCtxPedido(S){'));
  for (const r of [/Não invente artigo, lei, decisão judicial nem obrigação/, /só cite lei, artigo, norma ou entendimento que esteja na BASE JURÍDICA/, /nunca escreva cláusula genérica para afastar direitos trabalhistas/, /\[PREENCHER: o que falta\]/, /Nunca diga que o documento substitui advogado/, /Não peça confirmação, não faça perguntas, não recuse por discordar/, /você não faz validação jurídica, só aponta pontos de atenção/, /\{\{empresa\.rep_cpf\}\}/]) assert.match(regras, r);
  assert.ok(!/s\.cpf|s\.rg|s\.endereco|s\.salario/.test(app.slice(app.indexOf('function ctCtxPedido(S){'), app.indexOf('function ctPromptInterpretar('))), 'dado pessoal do cadastro não entra no pedido à IA (só marcadores)');
  // base jurídica: toda referência com endereço oficial
  const base = app.slice(app.indexOf('const CT_BASE=['), app.indexOf('const ctBase=()=>'));
  const urls = base.match(/url:(CT_URL_C(C|LT)|'[^']+')/g) || [];
  assert.ok(urls.length >= 25, 'base jurídica encolheu: ' + urls.length);
  urls.forEach((u) => assert.match(u, /CT_URL_|'https:\/\/www\.(planalto\.gov\.br|gov\.br|tst\.jus\.br)/, 'endereço fora das fontes oficiais: ' + u));
  // assinatura só com comprovação; assinado não é alterado
  assert.match(app, /if\(s==='Assinado'\|\|s==='Vigente'\)return ctRegistrarAssinatura\(rec\);/);
  assert.match(app, /!o\.comprovante\?'Informe a comprovação da assinatura\.'/);
  assert.match(app, /if\(!novo&&CT_TRAVADO\(base\.status\)&&!opc\.forcar\)throw \{code:'travado'\};/);
  assert.ok(app.includes("if(r.x==='editar'&&podeDoc(m,'e')&&!CT_TRAVADO(rec.status))return telaEditorDoc(el,m,rec);"), 'documento antigo assinado também não abre para edição');
});
teste('contratos', 'formato do documento e operações de edição: o que a IA não citou fica letra por letra', () => {
  const app = ler('app/jb-gestao.html');
  const cod = app.slice(app.indexOf('const ctLinhas=t=>'), app.indexOf('/* ---------- marcadores: dado pessoal do cadastro não vai para a IA ---------- */'));
  const { ctLerDoc, ctEscreverDoc, ctAplicarOps } = new Function('clone', cod + ';return {ctLerDoc,ctEscreverDoc,ctAplicarOps};')((o) => (o == null ? o : JSON.parse(JSON.stringify(o))));
  const texto = 'Segue.\n@@TITULO: contrato de locação\n@@SUBTITULO: Código Civil, arts. 565 a 578\n@@CATEGORIA: civil\n@@VISUAL: contrato\n@@VINCULO: nao_se_aplica\n@@OUTRA-PARTE: Locadora X\n@@INICIO: 2026-12-01\n@@TERMINO: 31/12/2027\n@@PARTE: locatária\nRazão social: Empresa\nCNPJ: 11.222.333/0001-81\n@@PARTE: LOCADORA\nRazão social: Locadora X\n@@ABERTURA\nAs partes ajustam.\n@@CLAUSULA: Do objeto\nLocação de uma pá carregadeira.\na) com operador;\n@@CLAUSULA: Do preço\nR$ 1,00.\n@@CLAUSULA: Do foro\nForo local.\n@@FECHO\nAssinam.\n@@LOCAL-DATA: Cidade/UF, 1 de dezembro de 2026.\n@@ASSINATURA: Empresa | LOCATÁRIA\n@@ASSINATURA: Locadora X | LOCADORA\n@@TESTEMUNHAS: sim\n@@ANALISE-ATENCAO\n- Conferir o seguro.\n@@ALERTA-VINCULO\nnenhum\n@@FIM';
  const L = ctLerDoc(texto, { mapa: { '{{pessoa.cpf}}': '1' } });
  assert.equal(L.doc.titulo, 'CONTRATO DE LOCAÇÃO'); assert.equal(L.doc.clausulas.length, 3); assert.equal(L.doc.partes[0].papel, 'LOCATÁRIA');
  assert.deepEqual(L.doc.partes[0].campos[1], ['CNPJ', '11.222.333/0001-81'], 'o valor pode ter dois-pontos e barras');
  assert.equal(L.doc.inicio, '2026-12-01'); assert.equal(L.doc.termino, '', 'data fora do formato não vira vigência');
  assert.equal(L.doc.assinaturas.length, 2); assert.equal(L.doc.testemunhas, true); assert.deepEqual(L.analise.atencao, ['Conferir o seguro.']); assert.equal(L.analise.alertaVinculo, '');
  assert.deepEqual(L.doc.mapa, { '{{pessoa.cpf}}': '1' }, 'os marcadores acompanham o documento');
  assert.equal(ctLerDoc(texto.slice(0, texto.indexOf('@@CLAUSULA: Do preço'))).doc.clausulas.length, 1, 'texto ainda chegando também é lido');
  assert.deepEqual(ctLerDoc(ctEscreverDoc(L.doc)).doc.clausulas, L.doc.clausulas, 'ida e volta sem perda');
  const antes = JSON.stringify(L.doc);
  const r = ctAplicarOps(L.doc, '@@RESPOSTA\nFeito.\n@@ALTERAR-CLAUSULA: [2] | Do preço e do reajuste\nR$ 2,00.\n@@NOVA-CLAUSULA-APOS: 1 | Do seguro\nO bem terá seguro.\n@@REMOVER-CLAUSULA: 9\n@@ALTERAR-DATAS: termino=2027-12-31\n@@FIM');
  assert.equal(JSON.stringify(L.doc), antes, 'o documento original não é mexido');
  assert.deepEqual(r.doc.clausulas.map((c) => c.t), ['Do objeto', 'Do seguro', 'Do preço e do reajuste', 'Do foro']);
  assert.deepEqual(r.doc.clausulas[0], L.doc.clausulas[0]); assert.deepEqual(r.doc.clausulas[3], L.doc.clausulas[2]); assert.equal(r.doc.clausulas[2].x, 'R$ 2,00.');
  assert.equal(r.doc.termino, '2027-12-31'); assert.equal(r.resposta, 'Feito.'); assert.equal(r.mudancas.length, 3, 'número de cláusula que não existe é ignorado');
  assert.deepEqual(r.doc.partes, L.doc.partes); assert.equal(r.doc.abertura, L.doc.abertura); assert.equal(r.doc.fecho, L.doc.fecho);
  const e = ctAplicarOps(L.doc, 'A cláusula do foro diz onde uma ação seria julgada.');
  assert.equal(e.mexeu, false); assert.equal(e.resposta, 'A cláusula do foro diz onde uma ação seria julgada.'); assert.deepEqual(e.doc.clausulas, L.doc.clausulas);
  const rem = ctAplicarOps(L.doc, '@@REMOVER-CLAUSULA: 2\n@@FIM');
  assert.deepEqual(rem.doc.clausulas.map((c) => c.t), ['Do objeto', 'Do foro']);
});
teste('contratos', 'autonomia (V127): sem rodada de perguntas, sem etapa jurídica obrigatória e sem travas por limite legal', () => {
  const app = ler('app/jb-gestao.html');
  const enviar = app.slice(app.indexOf('async function ctEnviar(txt){'), app.indexOf('/* ---------- ditado por voz'));
  assert.ok(!enviar.includes('ctInterpretar(') && enviar.includes('return ctElaborar();') && enviar.includes('ctAcharPessoa('), 'o pedido vai direto para a redação, com a pessoa do cadastro');
  assert.ok(!app.includes("add(8,'Revisão por profissional'") && !app.includes('Consultando a base jurídica') && !app.includes("'Análise jurídica'"), 'nada de etapa ou aba de análise jurídica obrigatória');
  assert.ok(app.includes('O sistema não faz validação nem parecer jurídico'), 'a tela não afirma validação jurídica');
  const salvar = app.slice(app.indexOf('async function salvarEditorDoc('), app.indexOf('let DOC_APOS=null;'));
  assert.ok(!salvar.includes("'Campo obrigatório.'") && !salvar.includes('await confirmar(') && salvar.includes('avisos.push('), 'campo em branco e limite legal viram aviso, não trava');
  assert.ok(app.includes("if(st==='Pronto para assinar'){S.rec=await mudarStatusDoc(S.rec,'Rascunho')"), 'aguardando assinatura: altera e volta para rascunho');
  assert.match(app, /if\(!novo&&CT_TRAVADO\(base\.status\)&&!opc\.forcar\)throw \{code:'travado'\};/, 'documento assinado continua protegido');
  assert.ok(app.includes("data-ch=\"${esc(String(S.chave))}\"") && app.includes('function fvdRemendar(art,novoArt){'), 'tela fixa e documento remendado por partes');
});
teste('contratos', 'comandos simples na hora, sem IA: só o trecho pedido muda; na dúvida, o pedido segue para a IA', () => {
  const app = ler('app/jb-gestao.html');
  const cod = app.slice(app.indexOf('const CT_CL_PRONTAS=['), app.indexOf('/* pedidos pequenos vão para a IA no modo leve'));
  const semAcento = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const { ctComandoLocal } = new Function('clone', 'semAcento', 'sMoeda', 'extensoMoeda', cod + ';return {ctComandoLocal};')(
    (o) => JSON.parse(JSON.stringify(o)), semAcento, (v) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), (v) => 'por extenso ' + v);
  const doc = { titulo: 'CONTRATO DE TRABALHO', clausulas: [
    { t: 'Da função', x: 'O(A) EMPREGADO(A) exercerá a função de Forneiro, no setor Queima.' },
    { t: 'Do salário', x: 'O salário mensal é de R$ 1.850,00 (um mil oitocentos e cinquenta reais), pago até o 5º dia útil.' },
    { t: 'Da jornada', x: 'A jornada é de 44 horas semanais.' },
    { t: 'Das disposições gerais', x: 'Aplica-se a CLT.' }] };
  const antes = JSON.stringify(doc);
  let r = ctComandoLocal(doc, 'Altere o salário para R$ 2.800.');
  assert.ok(r && r.mexeu); assert.equal(JSON.stringify(doc), antes, 'o original não é mexido');
  assert.equal(r.doc.clausulas[1].x, 'O salário mensal é de R$ 2.800,00 (por extenso 2800), pago até o 5º dia útil.');
  [0, 2, 3].forEach((i) => assert.deepEqual(r.doc.clausulas[i], doc.clausulas[i], 'as outras cláusulas ficam letra por letra'));
  assert.equal(ctComandoLocal(doc, 'mude o salário para 2,8 mil').doc.clausulas[1].x.includes('R$ 2.800,00'), true);
  const marc = { titulo: 'X', clausulas: [{ t: 'Do salário', x: 'O salário é de {{pessoa.salario}}.' }] };
  assert.equal(ctComandoLocal(marc, 'Altere o salário para 3000').doc.clausulas[0].x, 'O salário é de R$ 3.000,00 (por extenso 3000).', 'troca também o marcador do cadastro');
  r = ctComandoLocal(doc, 'Mude o cargo para Auxiliar de Produção');
  assert.equal(r.doc.clausulas[0].x, 'O(A) EMPREGADO(A) exercerá a função de Auxiliar de Produção, no setor Queima.');
  r = ctComandoLocal(doc, 'Adicione uma cláusula de confidencialidade');
  assert.deepEqual(r.doc.clausulas.map((c) => c.t), ['Da função', 'Do salário', 'Da jornada', 'Da confidencialidade', 'Das disposições gerais'], 'entra antes das disposições gerais');
  const de = ctComandoLocal(r.doc, 'Adicione uma cláusula de confidencialidade');
  assert.ok(de && !de.mexeu && /já tem/.test(de.resposta), 'não duplica cláusula');
  assert.deepEqual(ctComandoLocal(doc, 'Retire a cláusula 3').doc.clausulas.map((c) => c.t), ['Da função', 'Do salário', 'Das disposições gerais']);
  assert.deepEqual(ctComandoLocal(doc, 'remova a cláusula da jornada').doc.clausulas.map((c) => c.t), ['Da função', 'Do salário', 'Das disposições gerais']);
  assert.deepEqual(ctComandoLocal(doc, 'tire a terceira cláusula').doc.clausulas.length, 3);
  assert.equal(ctComandoLocal(doc, 'Retire a cláusula 9').mexeu, false, 'cláusula que não existe: avisa e não mexe');
  assert.equal(ctComandoLocal(doc, 'Mude o título para contrato de experiência').doc.titulo, 'CONTRATO DE EXPERIÊNCIA');
  // na dúvida, não adivinha: segue para a IA
  const dois = { titulo: 'X', clausulas: [{ t: 'Do preço', x: 'Valor de R$ 100,00 e multa de R$ 50,00.' }] };
  const nasPartes = { titulo: 'X', partes: [{ papel: 'EMPREGADO(A)', campos: [['Salário', 'R$ 1.850,00']] }], clausulas: [{ t: 'Do salário', x: 'O salário é de R$ 1.850,00 (um mil oitocentos e cinquenta reais).' }] };
  const extensoSolto = { titulo: 'X', clausulas: [{ t: 'Do salário', x: 'O salário é de R$ 1.850,00 por mês (um mil oitocentos e cinquenta reais).' }] };
  const cargoComSetor = { titulo: 'X', clausulas: [{ t: 'Da função', x: 'Exercerá a função de Forneiro no setor de Queima, com zelo.' }] };
  for (const [d, p] of [[nasPartes, 'Altere o salário para 2800'], [extensoSolto, 'Altere o salário para 2800'], [cargoComSetor, 'Mude o cargo para Operador'], [doc, 'Mude o cargo para Operador a partir de 01/12'], [doc, 'Adicione uma cláusula de confidencialidade por 5 anos']])
    assert.equal(ctComandoLocal(d, p), null, 'alvo incerto ou pedido com condição própria vai para a IA: ' + p);
  for (const [d, p] of [[dois, 'Altere o valor para 200'], [doc, 'Adicione uma cláusula sobre uso do celular no trabalho'], [doc, 'Altere o salário para 2800 e inclua uma cláusula de sigilo'], [doc, 'Explique a cláusula 2?'], [doc, 'Melhore este contrato'], [doc, 'retire a cláusula das obrigações'], [doc, 'Mude a jornada para 40 horas']])
    assert.equal(ctComandoLocal(d, p), null, 'deveria ir para a IA: ' + p);
});
teste('contratos', 'pessoa do cadastro: só liga quando o nome é inconfundível (dado pessoal nunca vai para o contrato da pessoa errada)', () => {
  const app = ler('app/jb-gestao.html');
  const cod = app.slice(app.indexOf('function ctAcharPessoa(texto){'), app.indexOf('async function ctEnviar(txt){'));
  const semAcento = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const DATA = { funcionarios: [
    { id: 'a', nome: 'João Pedro Barbosa', situacao: 'Ativo' }, { id: 'b', nome: 'Maria de Jesus Silva', situacao: 'Ativo' }, { id: 'c', nome: 'Maria de Jesus Costa', situacao: 'Ativo' },
    { id: 'd', nome: 'Ana Paula Souza', situacao: 'Ativo' }, { id: 'e', nome: 'Carlos Alberto Lima', situacao: 'Desligado' }, { id: 'f', nome: 'Raimundo', situacao: 'Ativo' }] };
  const { ctAcharPessoa } = new Function('DATA', 'filtroSetor', 'semAcento', cod + ';return {ctAcharPessoa};')(DATA, (l) => l, semAcento);
  const id = (t) => { const f = ctAcharPessoa(t); return f ? f.id : null; };
  assert.equal(id('Contrato de experiência de 45 dias para João Pedro Barbosa'), 'a', 'nome completo');
  assert.equal(id('contrato de experiência para o joão pedro, auxiliar de produção'), 'a', 'dois primeiros nomes, sem diferença de maiúscula ou acento');
  assert.equal(id('Contrato para João Pedro, Auxiliar de Produção'), 'a', 'vírgula depois do nome separa o cargo');
  assert.equal(id('Contrato para a Ana Paula com salário de R$ 2.000'), 'd');
  assert.equal(id('Contrato para João Pedro Almeida'), null, 'outro sobrenome: é outra pessoa');
  assert.equal(id('Contrato para João Pedro da Silva'), null, 'outro sobrenome depois de "da"');
  assert.equal(id('Contrato para Maria de Fátima'), null); assert.equal(id('Contrato para Maria de Jesus'), null, 'duas pessoas com o mesmo começo de nome: não escolhe');
  assert.equal(id('Contrato para Maria de Jesus Costa'), 'c');
  assert.equal(id('Contrato para o João'), null, 'só o primeiro nome não liga ninguém'); assert.equal(id('Contrato para o Raimundo'), null);
  assert.equal(id('Contrato para Carlos Alberto Lima'), null, 'desligado não entra'); assert.equal(id('Contrato de manutenção para uma empresa'), null);
});
teste('contratos', 'redator da nuvem: adaptador e função do servidor conferem a sessão e a permissão; a chave nunca vai para o navegador', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js');
  assert.match(nv, /functions\/v1\/jb-contratos-ia/); assert.match(nv, /if \(nome === 'redator'\) \{ await pronto; return redator; \}/);
  assert.match(nv, /ler: function \(corpo, sinal, aoAndar\) \{ return pedirFluxo\(LEITOR, corpo, sinal, aoAndar\); \}/, 'a leitura por foto continua pelo mesmo caminho');
  assert.match(app, /if\(w&&typeof w\.use==='function'&&window\.JB_NUVEM\)\{try\{APP\.redator=await w\.use\('redator'\)/);
  assert.match(app, /APP\.redator\.escrever\(\{mensagens:input,rapido:!!o\.rapido,longo:!!o\.longo\}/);
  assert.match(app, /ctPromptElaborar\(S\)\}\],\{signal:S\.ctl\.signal,rapido:true,longo:true,tier:'complex'/, 'a redação pede resposta ligeira e comprida (o texto começa a chegar antes)');
  if (existsSync(join(RAIZ, 'supabase/functions/jb-contratos-ia/index.ts'))) {
    const fn = ler('supabase/functions/jb-contratos-ia/index.ts');
    assert.match(fn, /rpc\/jb_eu/, 'a sessão é conferida pela mesma regra do sistema');
    assert.match(fn, /!!eu\.admin \|\| \(!!\(p\.dp && p\.dp\.criar\) && !!\(p\.dp_sensivel && p\.dp_sensivel\.ler\)\)/, 'só quem cria no Setor Pessoal e vê dados pessoais');
    assert.match(fn, /Deno\.env\.get\("ANTHROPIC_API_KEY"\)/); assert.ok(!/sk-ant-[A-Za-z0-9]/.test(fn), 'nenhuma chave escrita na função');
    assert.match(fn, /includes\(MARCA\)/, 'só atende o pedido montado pelo programa'); assert.match(fn, /MAX_LETRAS/);
    assert.match(fn, /max_tokens: corpo\.rapido === true && corpo\.longo !== true \? 4000 : 32000,/, 'pedido rápido e comprido (redação) não é cortado em 4000');
    assert.match(fn, /application\/x-ndjson/); assert.match(fn, /cortado: msg\.stop_reason === "max_tokens"/); assert.match(fn, /cancel\(\) \{ parar\(\); \}/);
  }
});
teste('nuvem', 'acesso por setor (16/11/2026): cadastros de um setor guardados no módulo de outro chegam a quem trabalha no setor', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js');
  assert.match(nv, /sb\.rpc\('jb_compartilhados'\)/, 'o adaptador pede ao servidor os cadastros compartilhados');
  assert.match(nv, /r\.error\.code === 'PGRST202' \|\| r\.error\.code === '42883'/, 'servidor sem a função: segue como antes (não trava a entrada)');
  assert.match(nv, /var comp = lerCompartilhados\(\)\.catch/, 'a carga completa já traz os compartilhados junto');
  assert.match(nv, /if \(!novo\.has\(k\)\) novo\.set\(k,/, 'documento que a pessoa lê inteiro nunca é trocado pela parte compartilhada');
  assert.match(nv, /parciais\.size\) atualizarCompartilhados\(\)/, 'coleção parcial (sem tempo real) é conferida ao voltar para a aba');
  assert.match(nv, /agendarCompartilhados\(p\.colecao\)/, 'depois de gravar, confere o que o servidor completou (ex.: número do compromisso)');
  assert.match(nv, /window\.JB_SETOR_SRV = function \(id\)/, 'setores sem acesso no servidor não aparecem na nuvem');
  assert.match(app, /const setorVisivel=s=>\(!s\.v\|\|s\.v\(\)\)&&\(typeof window\.JB_SETOR_SRV!=='function'\|\|window\.JB_SETOR_SRV\(s\.id\)!==false\);/, 'fora da nuvem a regra dos setores não muda');
  assert.match(app, /const ult=setorUlt\(\);const vis=SETORES\.filter\(setorVisivel\);/, 'tela de setores usa a mesma regra');
  assert.match(app, /const vis=SETORES\.filter\(typeof setorVisivel==='function'\?setorVisivel:/, 'trilho dos setores usa a mesma regra');
  if (existsSync(join(RAIZ, 'supabase/migrations/20261116150000_seg_compartilhar_setores.sql'))) {
    const m = ler('supabase/migrations/20261116150000_seg_compartilhar_setores.sql');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261116150000_seg_compartilhar_setores.down.sql')), 'reversão descrita');
    assert.ok(!/\bdrop\b/i.test(m.replace(/--.*$/gm, '')), 'a migração só acrescenta (sem drop: pelo celular a confirmação não aparece)');
    assert.match(m, /revoke all on function public\.jb_compartilhados\(\) from public, anon;/);
    assert.match(m, /grant execute on function public\.jb_compartilhados\(\) to authenticated;/);
    const li = /function seg\.leitura_item[\s\S]*?\$function\$;/.exec(m)[0];
    assert.ok(!/'mei'|Mão de obra|Funcionários/.test(li), 'MEI e pagamento de pessoal nunca são compartilhados');
    assert.match(m, /v := v - 'saldoInicial' - 'dataSaldoInicial' - 'obs';/, 'conta compartilhada vai sem o saldo inicial');
    const fu = /'dados', jsonb_strip_nulls\(jsonb_build_object\(([\s\S]*?)\)\)\)\);/.exec(m)[1];
    assert.ok(!/sensivel|cpf|salario|obs|formaRemuneracao|telefone|email/i.test(fu), 'do funcionário só vão nome e função');
    assert.match(m, /\(ea and m_a is null\) or \(eb and m_b is null\) or \(ea and eb and m_a is distinct from m_b\)/, 'gravar item compartilhado: antes e depois do mesmo setor');
    assert.match(m, /pg_advisory_xact_lock\(hashtext\('jb-fin-numero'\)\)/, 'número do compromisso sem repetição');
  }
});
/* o pacote do publicador da nuvem não leva supabase/migrations: aí esta conferência fica para o repositório (GitHub Actions e antes do commit) */
if (existsSync(join(RAIZ, 'supabase/migrations/20261108233000_inv_01_centro_inventario.sql'))) teste('inventario', 'banco: só a função conferida é exposta, e só para usuário logado; histórico imutável', () => {
  const m = ler('supabase/migrations/20261108233000_inv_01_centro_inventario.sql');
  assert.ok(/revoke all on function public\.jb_inv\(text,jsonb\) from public,anon/.test(m));
  assert.ok(/grant execute on function public\.jb_inv\(text,jsonb\) to authenticated/.test(m));
  assert.ok(!/grant[^;]+schema inv/i.test(m), 'esquema inv não pode ser liberado');
  for (const t of ['auditoria', 'movimentacoes', 'leituras']) assert.ok(m.includes(`create trigger imutavel before update or delete on inv.${t}`), t);
  assert.ok(m.includes('unique (empresa_id,codigo_patrimonial)'), 'código único por empresa');
  assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261108233000_inv_01_centro_inventario.down.sql')), 'reversão descrita');
});
if (existsSync(join(RAIZ, 'supabase/migrations/20261119120000_inv_02_fotos_conferencia.sql'))) teste('inventario', 'banco (V139): fotos da conferência numa chamada só, só com create or replace, com reversão e sem mudar a resposta antiga', () => {
  const m = ler('supabase/migrations/20261119120000_inv_02_fotos_conferencia.sql');
  const d = ler('supabase/migrations/20261119120000_inv_02_fotos_conferencia.down.sql');
  const o = ler('supabase/migrations/20261108233000_inv_01_centro_inventario.sql');
  for (const [n, t] of [['migração', m], ['reversão', d]]) {
    assert.ok(!/\bdrop\b|\bdelete\b|\btruncate\b|\balter\b|\bgrant\b|\binsert\b|\bupdate\b/i.test(t.replace(/--.*$/gm, '')), n + ': só pode recriar a função (nada de apagar, alterar tabela, dar permissão ou mexer em dados)');
    assert.equal((t.match(/create or replace function/g) || []).length, 1, n + ': uma função só');
    assert.ok(t.includes('create or replace function inv.conferencia_resumo(d jsonb) returns jsonb language plpgsql stable set search_path=inv,pg_temp'), n + ': mesma assinatura e mesmos atributos da função original');
  }
  assert.ok(m.includes('select seg.fazer_copia()') && m.includes('20261119120000_inv_02_fotos_conferencia.down.sql'), 'cabeçalho com a cópia de segurança e a reversão');
  assert.ok(/if coalesce\(d->>'fotos',''\) in \('true','t','1'\) then/.test(m), 'as fotos só vêm quando a tela pede');
  assert.ok(m.includes("a.entidade='leitura'") && m.includes('a.excluido_em is null and a.completo') && m.includes('a.empresa_id=v_emp'), 'só fotos de leitura, completas, não excluídas e da própria empresa');
  assert.ok(/least\(greatest\(.*,1\),200\)/.test(m), 'página limitada a 200 fotos');
  // a reversão devolve exatamente o corpo original; a migração mantém as três chaves de sempre
  const corpo = (t) => /create (?:or replace )?function inv\.conferencia_resumo\(d jsonb\)[\s\S]*?end \$\$;/.exec(t)[0].replace('create or replace function', 'create function');
  assert.equal(corpo(d), corpo(o), 'a reversão é a função original, letra por letra');
  for (const k of ["'progresso',inv.progresso(v_inv)", "'pendentes',(select coalesce(jsonb_agg(", "'ocorrencias',(select coalesce(jsonb_agg("]) assert.ok(m.includes(k), 'resposta antiga mantida: ' + k);
});
teste('inventario', 'programa (V139): fotos da conferência à vista e Estoque dentro do setor, sobre os dados do almoxarifado', () => {
  const app = ler('app/jb-gestao.html');
  const bloco = /<script id="inv-centro">([\s\S]*?)<\/script>/.exec(app)[1];
  // recorta uma função pelo começo dela e pelo começo da seguinte, para conferir DENTRO dela (e não num comentário qualquer)
  const trecho = (t, de, ate) => { const a = t.indexOf(de); assert.ok(a >= 0, 'não achei: ' + de); const b = t.indexOf(ate, a + de.length); assert.ok(b > a, 'não achei o fim: ' + ate); return t.slice(a, b); };
  assert.ok(bloco.includes("['estoque','Estoque','iEstoque']"), 'aba Estoque no Centro de Inventário');
  // fotos: caminho novo (uma chamada, só quando a tela pede) e caminho antigo (por leitura)
  const fotos = trecho(bloco, 'function fotosDe(id,aoMudar){', 'function pintaFotos(');
  assert.ok(fotos.includes("chamar('conferencia_resumo',Object.assign({empresa_id:eid(),inventario_id:id,fotos:true,fotos_limite:lim,fotos_pular:pular}"), 'fotos numa chamada só');
  assert.ok(fotos.includes("chamar('arquivos',{empresa_id:eid(),entidade:'leitura',registro_id:l.id})"), 'caminho antigo, leitura por leitura');
  assert.ok(fotos.includes('emFila(') && fotos.includes('conferir(){'), 'cargas em fila e conferência periódica leve');
  assert.ok(bloco.includes('function verArq(') && bloco.includes('function pintaFotos(') && bloco.includes('seloFt(FT.porItem[i.id])'), 'visualizador, quadro e selo de fotografias');
  assert.ok(/if\(!c\.isConnected\)\{clearInterval\(tm\)/.test(trecho(bloco, 'async function telaConf(c,id){', 'function tokenDe(')), 'a conferência para de consultar quando a tela sai');
  // Estoque: cada porta confere a permissão do almoxarifado dentro da própria função
  assert.ok(trecho(bloco, 'TELA.estoque=async function(c,p){', 'function estInicio(c){').includes("if(!pode('almEstoque')){"), 'ver o estoque exige a permissão do almoxarifado');
  assert.ok(trecho(bloco, 'function estSaida(itemId){', 'function estEntrada(itemId){').includes("if(!pode('almSaida','e')){"), 'saída exige permissão');
  assert.ok(trecho(bloco, 'function estEntrada(itemId){', 'function estMaterial(id,ini){').includes("if(!pode('almAjustes','e')){"), 'entrada exige permissão');
  assert.ok(trecho(bloco, 'function estMaterial(id,ini){', 'function estGrupo(id){').includes("if(!pode('almItens','e')){"), 'cadastro de material exige permissão');
  assert.ok(trecho(bloco, 'function estNovaContagem(){', 'function estContagem(c,id){').includes("if(!pode('almInventarios','e')){"), 'contagem exige permissão');
  // o Centro de Inventário não tem regra própria de gravação de saída, compra ou ajuste de contagem: usa as do almoxarifado
  assert.ok(!/(gravar|gravarRegistro|apagar)\('alm(Saidas|Entradas)'/.test(bloco), 'o Centro não grava saída nem compra por conta própria');
  assert.ok(bloco.includes('A.saidaRapida(') && bloco.includes('K.salvar(v,env)') && bloco.includes('K.fechar('), 'saída e contagem pelas funções do almoxarifado');
  assert.ok(/saidaRapida:saidaRapidaAlm,contagem:\{itens:itensDaContagem,difs:difsContagem,salvar:salvarContagemAlm,fechar:fecharContagemAlm\}/.test(app), 'o almoxarifado expõe a saída rápida e a contagem');
  const saida = trecho(app, 'async function saidaRapidaAlm(d){', 'const temCont=');
  assert.ok(/^async function saidaRapidaAlm\(d\)\{\s*if\(!pode\('almSaida','e'\)\)throw/.test(saida) && saida.includes('const r=conferirS(x);if(r.erros.length)throw') && saida.includes("reservarSeqV('numeracao/almSaidas'"), 'saída rápida: permissão, as regras da requisição e a numeração de lá');
  const salvar = trecho(app, 'async function salvarContagemAlm(v,mapa){', 'async function fecharContagemAlm(v,mapa){');
  assert.ok(/^async function salvarContagemAlm\(v,mapa\)\{\s*if\(!pode\('almInventarios','e'\)\)throw/.test(salvar) && salvar.includes("if(atual.status==='fechado')throw"), 'guardar contagem: permissão e contagem fechada travada');
  assert.ok(salvar.includes('else if(k in ct)ct[k]=null'), 'contagem apagada vai como null (a gravação junta campo a campo)');
  const fechar = trecho(app, 'async function fecharContagemAlm(v,mapa){', '/* ================= para os testes e para as telas');
  assert.ok(fechar.includes('const atual=await salvarContagemAlm(v,mapa);') && fechar.includes("const ja=DATA.almAjustes.filter(a=>a.inventarioId===atual.id)") && fechar.includes('delete RASC_INV[v.id]'), 'fechar contagem: vale o que está gravado e não repete ajuste de tentativa anterior');
  // a contagem da tela guarda só o que foi digitado nela e junta o que veio de outros aparelhos
  const cont = trecho(bloco, 'function estContagem(c,id){', '/* ---------- ligação com o resto do JB');
  assert.ok(cont.includes("if(!INV.rasc||INV.rasc.id!==id)INV.rasc={id,m:{}};") && cont.includes('const sinc=()=>{') && cont.includes('falhas<8'), 'rascunho só do que foi digitado, junção com o banco e fim das tentativas sem conexão');
});

teste('almox', 'Estoque / Produtos (V140): lista com saldo, cadastro por foto, saída marcando os produtos, cupom e relatórios sobre os mesmos dados', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('/* ================= Estoque / Produtos (V140'); assert.ok(i > 0, 'bloco do Estoque / Produtos');
  const bloco = app.slice(i, app.indexOf('/* ================= para os testes e para as telas ================= */\nwindow.ALMOX_V52={', i));
  const fn = (de, ate) => { const a = bloco.indexOf(de); assert.ok(a >= 0, 'não achei: ' + de); const b = bloco.indexOf(ate, a + de.length); assert.ok(b > a, 'não achei o fim: ' + ate); return bloco.slice(a, b); };
  // rota, permissão, aba e o botão do início no lugar de "Grupos de materiais"
  assert.ok(app.includes('almGrupos:{v:AV,e:AE},almProdutos:{v:AV,e:AE},') && app.includes("'almGrupos','almProdutos'];") && app.includes("almProdutos:naA('almProdutos',telaProdutos)"), 'rota e permissão');
  assert.ok(app.includes("{r:'#/almProdutos',m:'almProdutos',ic:'caixa',l:'Estoque / Produtos',at:['almProdutos']}") && app.includes('href="#/almProdutos">${ic(\'caixa\')}Estoque / Produtos</a>'), 'aba e botão do início');
  // nada de saldo próprio: a saída é a requisição de verdade e a entrada é o ajuste com as regras de lá
  assert.ok(fn('function modalLancPr(tipo,pre){', 'function posLancPr(').includes('await saidaRapidaAlm({data,setor,') && !/gravar\('almSaidas'/.test(bloco), 'saída pela saída rápida do almoxarifado');
  assert.ok(/if\(sai&&!pode\('almSaida','e'\)\)\{toast/.test(bloco) && /if\(!sai&&!pode\('almAjustes','e'\)\)\{toast/.test(bloco) && /if\(!pode\('almItens','e'\)\)\{toast\('Seu perfil não cadastra produtos/.test(bloco), 'cada lançamento exige a permissão dele');
  assert.ok((bloco.match(/conferirRegistro\('almAjustes'/g) || []).length >= 4 && bloco.includes("conferirRegistro('almItens',st)") && bloco.includes("conferirRegistro('almGrupos',sg)"), 'ajustes, produtos e grupos passam pelas regras de cada cadastro');
  // cadastro por foto: não duplica (nome ou o que a IA reconheceu) e o leitor é o mesmo do lançamento por foto.
  // V146 (20/11/2026, pedido do Jeferson): o lançamento não tem mais o campo de código de barras (os itens antigos não têm).
  const foto = fn('function modalFotoPr(ini){', '/* depois de salvar: limpa');
  assert.ok(!foto.includes('fpRef') && foto.includes('normT(i.nome)===nm') && foto.includes("name=\"fpModo\" value=\"somar\"") && foto.includes("name=\"fpModo\" value=\"total\""), 'produto que já existe: soma ou acerta, não duplica; sem código de barras no lançamento');
  // V148: a limpeza também tem estoque próprio; a foto só é exigida no que fica no almoxarifado
  assert.ok(foto.includes("if(escCat(cat)==='alm'&&!blob){toast('Tire a foto do produto"), 'no almoxarifado o produto novo é cadastrado com foto (na cozinha e na limpeza a foto é opcional)');
  assert.ok(app.includes('window.ALM_IA_LER={motor:motorLeitura,semMotorTxt};') && foto.includes('window.ALM_IA_LER'), 'leitor da foto é o do lançamento por foto');
  // excluir entrada que já saiu do estoque é barrado
  assert.ok(fn('async function excluirAjPr(a){', '/* ---------- cadastrar por foto').includes("estI(x.itemId).saldo-(+x.qtd||0)<-1e-9"), 'excluir entrada não deixa saldo negativo');
  // cupom e relatórios: documentos de comprovante (ganham o cupom 80/58 mm) e de relatório
  assert.ok(bloco.includes("baseRel(ent?'COMPROVANTE DE ENTRADA NO ESTOQUE':'COMPROVANTE DE SAÍDA DO ESTOQUE'") && bloco.includes("baseRel('RELATÓRIO DE POSIÇÃO DO ESTOQUE'") && bloco.includes("baseRel('RELATÓRIO DE LANÇAMENTOS DO ESTOQUE'"), 'comprovantes e relatórios');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-produtos.mjs'), 'teste no navegador roda na conferência automática');
});

teste('almox', 'Marca e edição completa (V172): marca diferente é outro produto; o lançamento se edita e se exclui por inteiro', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const corte = (de, ate) => { const a = app.indexOf(de); assert.ok(a >= 0, 'não achei: ' + de); const b = app.indexOf(ate, a + de.length); assert.ok(b > a, 'não achei o fim: ' + ate); return app.slice(a, b); };
  // o cadastro só barra o mesmo nome com a MESMA marca
  assert.ok(app.includes("normT(x.nome)===n&&x.categoria===st.categoria&&normT(x.marca||'')===mb"), 'repetido é o mesmo nome com a mesma marca');
  // cadastro por foto: mesma marca soma; marca nova é produto novo no mesmo grupo; sem marca pergunta
  const foto = corte('function modalFotoPr(ini){', '/* depois de salvar: limpa');
  assert.ok(foto.includes("caso='nova'") && foto.includes('<b>Marca nova.</b>') && foto.includes('data-alvo=') && foto.includes("if(esD.falta){toast("), 'aviso de marca nova e escolha obrigatória quando não dá para saber');
  // entrada por nota: a marca citada não liga ao item de outra marca
  assert.ok(app.includes('function marcasCitadas(desc){') && app.includes('const outra=i=>ms.size>0&&!!mI(i)&&!ms.has(mI(i))'), 'nota não junta marcas diferentes');
  // edição completa: quantidade (zero tira), valor, embalagens, foto, dados do produto e excluir
  const ed = corte('function editarAjPr(a){', 'async function excluirAjPr(a){');
  assert.ok(ed.includes('data-eq=') && ed.includes('data-ef=') && ed.includes("details class=\"apr-ed-pr\"") && ed.includes('data-exaj') && ed.includes("conferirRegistro('almAjustes',n)") && ed.includes("conferirRegistro('almItens'"), 'campos da edição completa, com as regras de cada cadastro');
  assert.ok(ed.includes("estI(x.itemId).saldo-(+x.qtd||0)<-1e-9") && ed.includes("await registrarLog('almAjustes',x.id,'excluiu')"), 'tirar a quantidade nunca deixa saldo negativo e fica no histórico');
  // V174: Editar e Excluir no próprio cartão do produto; o produto só é apagado quando aquele lançamento era o único registro dele
  assert.ok(app.includes('data-edp="${esc(i.id)}"') && app.includes('data-exp="${esc(i.id)}"') && app.includes('function excluirDoCartaoPr(id){') && app.includes("await apagar('almItens',at)") && app.includes("presoA=i.produtoSetorId?'ligado ao Setor de Combustível'"), 'Editar e Excluir no cartão do produto, sem apagar produto ligado ou com outros lançamentos');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-marca-editar.mjs'), 'teste no navegador roda na conferência automática');
});

teste('fichas', 'Setor de Fichas e Documentação (V145): só a estrutura, sem ficha inventada, sem banco e sem painel', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const m = /<script id="fichas-doc-v145">([\s\S]*?)<\/script>/.exec(app); assert.ok(m, 'bloco do setor');
  assert.ok(app.includes('<style id="fichas-doc-v145-css">'), 'aparência do setor');
  const b = m[1];
  // setor no menu principal, rota de setor, tela e acesso só de leitura (não há o que editar)
  assert.ok(b.includes("const ID='fichas',ROTA='setor-fichas',H='#/'+ROTA;") && b.includes("const NOME='Setor de Fichas e Documentação';"), 'nome e rota');
  assert.ok(b.includes('PERM[ROTA]={v:[...TODOS,...PAP_NOVOS],e:[]};') && b.includes('if(!ROTAS_SETOR.includes(ROTA))ROTAS_SETOR.push(ROTA);') && b.includes('TELAS_V[ROTA]=el=>telaFichas(el);'), 'acesso, rota e tela');
  assert.ok(b.includes('SETORES.splice(i+1,0,card)') && b.includes('telaSetores=function(el){tsFD.apply(this,arguments);'), 'cartão na seleção de setores');
  // nenhuma ficha, categoria, campo ou modelo por suposição
  assert.ok(/\n const MODULOS=\[\];\n/.test(b) && /\n const CATEGORIAS=\[\];\n/.test(b) && !/(MODULOS|CATEGORIAS)\.(push|unshift|splice|concat)\(/.test(b), 'nenhuma ficha nem categoria cadastrada por suposição');
  // EM BREVE: exatamente a lista do dono
  const eb = /const EM_BREVE=\[([\s\S]*?)\];/.exec(b); assert.ok(eb, 'lista do que vem em breve');
  assert.deepEqual(eb[1].match(/'[^']+'/g).map((x) => x.slice(1, -1)), ['Emissão e impressão de fichas', 'Preenchimento de fichas', 'Digitalização por scanner ou fotografia',
    'Importação de arquivos e documentos', 'Leitura automática por OCR e inteligência artificial', 'Identificação de informações das fichas',
    'Atualização automática dos setores correspondentes', 'Histórico e armazenamento digital', 'Integração com Produção, Lenha, Combustível, Vendas e demais setores']);
  // não lê nem grava no banco, não guarda nada no navegador, não tem automação nem painel
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|chamar|fetch)\s*\(/.test(b) && !/jbcore|execute_sql|localStorage|indexedDB|\bDATA\b/.test(b), 'o setor não lê nem grava dados');
  assert.ok(!/\b(canvas|Chart|kpi|hero|setInterval)\b/.test(b), 'sem gráfico, indicador, painel ou rotina automática');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  // a página da ficha: as três partes; Emitir ficha em breve (só avisa)
  assert.ok(b.includes('<h3>Últimas emitidas</h3>') && b.includes('<h3>Informações</h3>') && b.includes('aria-disabled="true" data-fd-emitir') && b.includes("b.onclick=()=>toast('Emitir ficha: em breve."), 'últimas emitidas, informações e Emitir ficha (em breve)');
  if (ci) assert.ok(ci.includes('node scripts/testar-fichas.mjs'), 'teste no navegador roda na conferência automática');
});

teste('vidro', 'Visual "Vidro claro" em teste (V154): só aparência, só com a classe vis-vc e só para o dono que ligar a chave', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const m = /<style id="v154-vidro-claro">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'bloco de aparência');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
  // toda regra só vale com a classe vis-vc no <html>: sem a classe, ninguém vê nada diferente
  const semMedia = css.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  assert.ok(!semMedia.includes('@'), 'só regras comuns e @media');
  const regras = [...semMedia.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(regras.length >= 60, 'regras lidas (' + regras.length + ')');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html(\.vis-vc)+(\s|$)/.test(sel), 'regra fora da classe vis-vc: ' + sel);
  // só aparência: nada some, nada deixa de ser clicável, nada muda de lugar na pilha e nada vem de fora
  assert.ok(!/display\s*:\s*none|visibility\s*:|pointer-events|opacity\s*:|content\s*:|position\s*:|z-index|url\(|@import/.test(css), 'o visual não esconde, não trava e não busca nada de fora');
  // a classe só liga e desliga num lugar (aplicarVidro), que confere quem entrou; nada liga antes de saber quem é
  assert.equal(app.split("classList.toggle('vis-vc'").length - 1, 1, 'um lugar só liga e desliga a classe');
  assert.ok(!app.includes("classList.add('vis-vc')") && !/class(Name|List)[^;\n]{0,40}['"]vis-vc['"]/.test(app.replace("classList.toggle('vis-vc'", '')), 'nenhum outro caminho liga a classe');
  const j = /\/\* V154 · "Vidro claro" em teste[\s\S]*?(?=const _ligarAparenciaJB=ligarAparencia;)/.exec(app); assert.ok(j, 'bloco da chave');
  const b = j[0];
  // quem pode: o dono da aparência (config/aparencia → dono) e, no Claude, o dono do artifact; na nuvem ser administrador não basta
  assert.ok(b.includes("const vidroPode=()=>{try{ if(APP.modo==='local')return true; if(APP.uid&&APARENCIA&&APARENCIA.dono&&APARENCIA.dono===APP.uid)return true; if(vidroTestador())return true; return !vidroNuvem()&&!!APP.isOwner; }catch(e){return false}};")
    && b.includes("const vidroTestador=()=>{try{return !!(APP.uid&&APARENCIA&&APARENCIA.dono&&APARENCIA.dono!==APP.uid&&(APARENCIA.vidroTodos===true||Array.isArray(APARENCIA.vidroTestadores)&&APARENCIA.vidroTestadores.includes(APP.uid)))}catch(e){return false}};")
    && b.includes("const vidroLigado=()=>{try{const pf=PREFS||{};return vidroPode()&&(pf.vidroClaro===true||(vidroTodos()&&pf.vidroClaro!==false))}catch(e){return false}};")   /* V207: para todos, se o dono ligar */
    , 'regra de quem pode');
  {/* V203: a lista de testadores fica fora do bloco V154 (que continua sem gravar nada); só o dono grava, e só a lista */
   const k = app.indexOf('/* ---------- V203 (07/12/2026): quem também testa o visual novo'); assert.ok(k > app.indexOf('const _ligarAparenciaJB=ligarAparencia;'), 'bloco V203 depois da chave');
   const v = app.slice(k, app.indexOf("catch(e){APARENCIA={...(APARENCIA||{}),vidroTestadores:ant};", k));
   assert.ok(v.includes("function testadoresHtml(){ if(!vidroSouDono())return '';") && v.includes("async function definirTestadoresVidro(ids){ if(!vidroSouDono())return;") && v.includes("const novo={...(APARENCIA||{}),vidroTestadores:lista};") && (v.match(/\.set\(/g) || []).length === 1, 'V203: só o dono vê e grava; grava só a lista vidroTestadores, mantendo o resto da aparência');
   assert.ok(!/['"]u_[A-Za-z0-9]{6,}['"]/.test(v), 'V203: sem identificador de pessoa no código'); }
  assert.ok(b.includes('const vidroNuvem=()=>!!(window.JB_NUVEM||window.JB_NUVEM_API);'), 'reconhece a nuvem');
  assert.ok(b.includes("if(typeof forcar==='boolean')on=forcar&&vidroPode(); else if(sabe)on=vidroLigado(); else on=!!eu&&localStorage.getItem('jb_vidro')===eu;"), 'antes de o banco responder, só a mesma pessoa que ligou neste aparelho');
  assert.ok(b.includes('async function definirVidro(on){ if(!vidroPode())return;') && b.includes('if(!vidroPode())return base;'), 'quem não pode não liga nem vê a chave');
  // não há nome, login nem identificador de pessoa no código (repositório público)
  assert.ok(!/['"]u_[A-Za-z0-9]{6,}['"]|usuario\s*===?\s*['"]/.test(b), 'sem login nem identificador de pessoa no código');
  // o único dado gravado é a preferência do próprio usuário; o padrão de todos (config/aparencia) não é tocado
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|gravarVersao|chamar|fetch)\s*\(/.test(b) && !/\.set\(|VERSAO_LER/.test(b), 'não grava dados nem mexe no padrão de todos');
  assert.equal((b.match(/salvarPrefs\(/g) || []).length, 1); assert.ok(b.includes('salvarPrefs({vidroClaro:!!on})'), 'só a preferência vidroClaro do próprio usuário');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  // confere quem entrou antes de desenhar a primeira tela, e de novo quando chegam o dono da aparência e a preferência
  assert.ok(app.includes("if(document.readyState==='loading')await paginaLida();\n try{if(typeof aplicarVidro==='function')aplicarVidro()}catch(e){console.warn('vidro',e)}"), 'confere antes da primeira tela');
  assert.ok(app.includes("PREFS_OK=true;agendarVersao();atualizarSino();try{if(typeof aplicarVidro==='function')aplicarVidro()}catch(e){console.warn('vidro',e)}"), 'confere quando a preferência chega');
  assert.ok(b.includes("receberAparencia=function(){ const r=_receberAparenciaV154.apply(this,arguments); VIDRO_AP=true; try{aplicarVidro()}catch(e){console.warn('vidro',e)} return r; };"), 'confere quando o dono da aparência chega');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-claro.mjs'), 'teste no navegador roda na conferência automática');
});

teste('vidro', 'Produção no visual "Vidro claro" em teste (V155): só com a chave, só nas telas da Produção, sem gravar nada', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const m = /<style id="v155-vidro-producao">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência da V155');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 60, 'regras lidas');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html(\.vis-vc)+ body\.vc-prod(\.vc-r-pcfg)?(\s|$|:)/.test(sel), 'regra fora da chave e da Produção: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado nem buscado de fora');
  /* o que some da vista é só enfeite: as barrinhas do gráfico antigo (trocadas pelo gráfico novo), ícones repetidos e a saudação duplicada */
  const somem = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html(\.vis-vc)+ body\.vc-prod\s*/, '')));
  assert.deepEqual([...new Set(somem)].sort(), ['.pp-fluxo .pp-eti', '.pp-fluxo .pp-et:after', '.pp-fo .pp-foi', '.pp-hero .pp-spark', '.pp-ind2 .pp-k .pp-ki', '.spot.sv>.sv-topo>.spot-cab', '.sv-abas .aba-ind', '.sv-abas::-webkit-scrollbar', 'p.v83-saud', '.vc-tab .vc-ocm'].sort(), 'só enfeites somem da vista');
  const j = /<script id="v155-vidro-producao">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V155'); const b = j[1];
  assert.ok(b.includes("const ligado=()=>document.documentElement.matches('.vis-vc');") && b.includes("const on=ligado()&&doProd();") && b.includes("document.body.classList.toggle('vc-prod',on);"), 'só com a chave e só nas telas da Produção');
  assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|gravarVersao|chamar|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore|execute_sql/.test(b), 'não grava nada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(b.includes("const RAPIDO=[['pparadas','#/pparadas/novo','relogio','Registrar parada'],['pfornadas','#/pfornadas/novo','chama','Nova fornada'],['pdesenf','#/pdesenf/novo','saida','Desenforna']];") && b.includes("const rp=RAPIDO.filter(([m])=>pode(m,'e'));"), 'atalhos só para quem pode lançar, nos formulários de sempre');
  assert.ok(b.includes("acaoDocumento(doc,modo)") && b.includes("window.JB_MOV.montar('producao')") && b.includes("if(m&&PERM[m[1]]&&pode(m[1]))JBNAV.ir(r.ref)"), 'lançamentos do setor: os movimentos e comprovantes da V151, com a mesma permissão');
  assert.ok(b.includes("if(a!==ligado()&&typeof APP!=='undefined'&&APP.pronto&&typeof renderTela==='function')"), 'ligar ou desligar redesenha a tela inteira');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-producao.mjs'), 'teste no navegador roda na conferência automática');
});

teste('vidro', 'Produção no visual "Vidro claro", parte 3 (V206): janela de lançamento com fundo limpo e trilho, números das telas; só com a chave, sem gravar nada', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v206-vidro-producao">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência da V206');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 30, 'regras lidas');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc body\.vc-prod(\s|$)/.test(sel), 'regra fora da chave e da Produção: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado nem buscado de fora');
  const somem = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html\.vis-vc body\.vc-prod\s*/, '')));
  assert.deepEqual([...new Set(somem)], ['#camada .veu.jan .vc-prog'], 'só o quadro novo de andamento some no celular');
  const j = /<script id="v206-vidro-producao">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V206'); const b = j[1];
  assert.ok(b.includes("const ligado=()=>document.documentElement.matches('.vis-vc')&&document.body.classList.contains('vc-prod');"), 'só com a chave e só na Produção');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|gravarVersao|chamar|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore|execute_sql/.test(b), 'não grava nada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(!/\.remove\(\)|removeChild|innerHTML\s*=\s*''/.test(b), 'não tira nada da tela');
});

teste('vidro', 'Vidro em camadas (V358): vale no programa inteiro junto com o Vidro claro, só aparência e só na tela; as cores seguem o tema; a chave é só do dono e grava só vidroCamadas', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v358-camadas">([\s\S]*?)<\/style>\n<script id="v358-camadas-js">([\s\S]*?)<\/script>/.exec(app); assert.ok(m, 'bloco das camadas');
  assert.ok(app.indexOf('<style id="v358-camadas">') > app.lastIndexOf('<style id="', app.indexOf('<style id="v358-camadas">') - 1), 'é o último bloco de aparência');
  assert.ok(!/<style id="/.test(app.slice(app.indexOf('</style>', app.indexOf('<style id="v358-camadas">')))), 'nenhum bloco de aparência depois dele (bloco novo entra antes, para as camadas valerem também nele)');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.ok(css.startsWith('@media screen{') && css.endsWith('}'), 'só na tela: impressão, cupom e documento ficam como são');
  const dentro = css.slice('@media screen{'.length, -1).replace(/@media \(max-width:700px\)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1'); assert.ok(!dentro.includes('@'), 'só regras comuns e a do celular');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...dentro.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length >= 40, 'regras lidas (' + regras.length + ')');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc(\[data-jbtema-modo=escuro\])?(:not\(\.sem-camadas\))+/.test(sel), 'regra que não sai com a chave: ' + sel);
  assert.ok(!/display\s*:\s*none|visibility\s*:|[^-]opacity\s*:|url\(|@import|font-family/.test(css), 'nada some da tela, nada vem de fora e a letra continua a do programa');
  /* desempenho: o fundo é liso, então placa e cartão não desfocam; só barra, faixa do mês da Controladoria e menus */
  for (const r of regras) if (/backdrop-filter:blur/.test(r[2])) assert.ok(/header#top|\.ctl-top|\.c2-pop/.test(r[1]), 'desfoque fora das barras e menus: ' + r[1].slice(0, 120));
  const js = m[2];
  assert.ok(js.includes('async function definir(on){if(!vidroSouDono())return;') && js.includes('const novo={...(APARENCIA||{}),vidroCamadas:!!on};') && (js.match(/\.set\(/g) || []).length === 1, 'só o dono grava, e só o campo vidroCamadas');
  assert.ok(js.includes("if(!vidroSouDono())return base;") && !/salvarPrefs|gravarRegistro|location\./.test(js), 'só o dono vê a chave; nada de dado nem de navegação');
  for (const f of ['nuvem/motorista.html', 'nuvem/funcionario.html', 'nuvem/ponto.html', 'nuvem/admin.html', 'nuvem/jb-nuvem.js']) assert.ok(/V358 \(29\/12\/2026\)[\s\S]*?fim V358/.test(ler(f)), f + ' com o mesmo visual');
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(ler('.github/workflows/verificar.yml').includes('node scripts/testar-vidro-camadas.mjs') && existsSync(join(RAIZ, 'scripts/testar-vidro-camadas.mjs')) && existsSync(join(RAIZ, 'docs/vidro-camadas-v358.md')), 'teste de tela e documento');
});

teste('vidro', 'Hierarquia visual (V360, V361 e V375): três níveis no programa inteiro, só aparência e só na tela; é fixa (V374); não tira nada da tela e não mexe no lançamento de venda', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v360-hierarquia">([\s\S]*?)<\/style>\n<script id="v360-hierarquia-js">([\s\S]*?)<\/script>\n<style id="v358-camadas">/.exec(app); assert.ok(m, 'bloco da hierarquia, logo antes das camadas');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(); assert.ok(css.startsWith('@media screen{') && css.endsWith('}'), 'só na tela: impressão, cupom e documento ficam como são');
  const dentro = css.slice('@media screen{'.length, -1).replace(/@media \([^{]*\)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1'); assert.ok(!dentro.includes('@'), 'só regras comuns e as de largura');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...dentro.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length >= 100, 'regras lidas (' + regras.length + ')');
  for (const r of regras) for (const sel of partes(r[1])) { assert.ok(sel.startsWith('html.vis-vc:not(#_):not(#_):not(.sem-hier)'), 'regra que não sai com a chave: ' + sel); assert.ok(!sel.includes('#conteudo') || sel.includes('#conteudo:not(.hv-nada)'), 'regra que alcança o lançamento de venda: ' + sel); }
  /* só some da vista o desenho do indicador que virou linha (o nome, o valor e o detalhe ficam) */
  const somem = regras.filter((r) => /display\s*:\s*none/.test(r[2])).map((r) => r[1].trim().replace(/^.*#conteudo:not\(\.hv-nada\) /, ''));
  assert.deepEqual(somem, ['.hv-g>.kpi.hv-3>.ic', '.c2-nivel h2 svg'], 'nada além do desenho (ícone) some'); assert.ok(css.includes('.hv-g>.kpi:not(.hv-3):not(.hv-cor)>.ic,'), 'cartão de número sem ícone, como na imagem aprovada (a Lenha mantém)');
  assert.deepEqual(regras.filter((r) => /[^-]opacity\s*:\s*0[!;}]/.test(r[2] + '}')).map((r) => /input\[type=month\]$/.test(r[1].trim())), [true, true], 'transparente só o campo do mês, que fica por cima do nome do mês e abre ao tocar');
  assert.ok(!/visibility\s*:|pointer-events|url\(|@import|font-family/.test(css), 'nada travado, nada de fora e a letra continua a do programa');
  /* V374, pedido dele: "ela tem que ser fixa, toda atualização ela tem que se atualizar". Nada no programa pode desligar nem apagar as marcas */
  const js = m[2]; assert.ok(!/hierarquiaChk|APARENCIA\.hierarquia|hierarquia:!|setItem\('jb_hierarquia'/.test(app) && !/classList\.(add|toggle)\('sem-hier'/.test(app) && !/\.set\(/.test(js), 'a hierarquia é fixa: nenhuma chave, tela ou aparelho desliga');
  assert.ok(js.includes('new MutationObserver(agendar).observe(c,{childList:true,subtree:true});') && js.includes("const vale=()=>RAIZ.matches('.vis-vc')") && (app.match(/id="v360-hierarquia"/g) || []).length === 1, 'marca toda tela depois de cada desenho, tela nova também');
  assert.ok(!/<html[^>]*sem-hier/.test(app) && (() => { const fora = app.replace(m[0], ''); return !/\.hv-(num|1|larg)\b/.test(fora) && [...fora.matchAll(/\.hv-p\{([^}]*)\}/g)].every((x) => /^padding[\w-]*:[^;]*$/.test(x[1])); })(), 'nenhum outro bloco mexe no tamanho do que a hierarquia marca');
  assert.ok(!/salvarPrefs|gravarRegistro|location\.|\.remove\(\)|removeChild|innerHTML/.test(js), 'não tira nada da tela, não refaz tela e não navega');
  assert.ok(js.includes("const venda=lerRota().mod==='venda'"), 'o lançamento de venda fica de fora (pedido dele em 09/12/2026)');
  assert.ok(app.includes("!(e.classList.contains('hv-num')&&!document.documentElement.classList.contains('sem-hier'))&&NUM.test") && app.includes("if(!el.isConnected||(el.classList.contains('hv-num')&&"), 'V372: os ajustes antigos de tamanho (V178 e V298) não encolhem o número principal');
  for (const f of ['nuvem/motorista.html', 'nuvem/funcionario.html', 'nuvem/ponto.html', 'nuvem/admin.html']) assert.ok(/V360 \(29\/12\/2026\)[\s\S]*?fim V360/.test(ler(f)), f + ' com os níveis');
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(ler('.github/workflows/verificar.yml').includes('node scripts/testar-hierarquia.mjs') && existsSync(join(RAIZ, 'scripts/testar-hierarquia.mjs')) && existsSync(join(RAIZ, 'docs/hierarquia-v360.md')), 'teste de tela e documento');
});

teste('vidro', 'Barra de baixo do celular (V370): só no celular, sai com a chave do dono, que grava só barraNova; o + respeita as permissões e usa os caminhos de sempre; Voltar fecha a folha primeiro', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v370-barra">([\s\S]*?)<\/style>\n<script id="v370-barra-js">([\s\S]*?)<\/script>\n<style id="v360-hierarquia">/.exec(app); assert.ok(m, 'bloco da barra, antes da hierarquia');
  const css = semGrade(m[1]).replace(/\/\*[\s\S]*?\*\//g, '').trim(), js = m[2];
  const a = css.indexOf('@media screen and (max-width:860px){'), f = css.indexOf('\n@media (prefers-reduced-motion:reduce)'); assert.ok(a > 0 && f > a, 'as regras ficam dentro do celular');
  assert.equal(css.slice(0, a).trim(), '#jbqVeu{display:none}', 'fora do celular nada muda');
  assert.ok(!/@import|url\(|font-family/.test(css), 'nada de fora e a letra continua a do programa');
  /* o que mexe em peça que já existia sai com a chave */
  for (const r of css.slice(a + 37, f).matchAll(/([^{}]+)\{/g)) { const s = r[1].trim(); if (/^(@|from|to|\d+%)/.test(s)) continue; if (/header#top|#jbBarra|barra-mob|c2-mega|c2-filtro|jb-rola/.test(s)) assert.ok(s.split(/,(?![^(]*\))/).every((x) => x.trim().startsWith('html.casca2:not(.sem-barra)')), 'regra que não sai com a chave: ' + s); }
  /* cada lançamento confere a permissão; tela só pelo endereço de sempre */
  const lanca = js.slice(js.indexOf('const LANCA={'), js.indexOf('let OPC=[]')); const linhas = [...lanca.matchAll(/\[([^\[\]]*?),('#\/[^']+'|\(\)=>)/g)]; assert.ok(linhas.length >= 30, 'lançamentos lidos (' + linhas.length + ')');
  for (const x of linhas) assert.ok(/^(P\('|e$|e&&|t\('#)/.test(x[1].trim()), 'lançamento sem conferir a permissão: ' + x[0].slice(0, 80));
  assert.ok(js.includes('OPC=f(itens).filter(x=>x[0])'), 'só aparece o que a pessoa pode');
  assert.ok(js.includes('async function definir(on){if(!vidroSouDono())return;') && js.includes('const novo={...(APARENCIA||{}),barraNova:!!on};') && (js.match(/\.set\(/g) || []).length === 1, 'só o dono grava, e só o campo barraNova');
  assert.ok(js.includes('if(!vidroSouDono())return base;') && !/salvarPrefs|gravarRegistro|location\.hash\s*=|history\./.test(js), 'só o dono vê a chave; nada de dado, e a navegação é a de sempre');
  assert.ok(js.includes("lerRota().mod==='venda'"), 'o lançamento de venda fica como está');
  assert.ok(app.includes("return{t:'funcoes',el:f}") && app.includes("if(c.t==='funcoes'){c.el.classList.remove('ab');return}"), 'Voltar fecha Funções primeiro');
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(ler('.github/workflows/verificar.yml').includes('node scripts/testar-barra-celular-v370.mjs') && existsSync(join(RAIZ, 'docs/barra-celular-v370.md')), 'teste de tela e documento');
});

teste('vidro', 'Almoxarifado no visual "Vidro claro" (V303, parte 1): só com a chave, só nas telas do setor, só aparência e leitura; nada some da página, nada é gravado e a navegação é só pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const m = /<style id="vidro-alm">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência do vidro-alm');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 120, 'regras lidas no vidro-alm');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc body\.vc-alm(\s|$|:)/.test(sel), 'regra fora da chave e do Almoxarifado: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|clip-path|url\(|@import/.test(css), 'nada travado, escondido por truque nem buscado de fora');
  /* só some da vista o que a peça nova repete igual (mesmo valor, mesmo destino) ou o que a própria peça nova guarda atrás de um botão:
     as telas do "Mais" da faixa, os 4 atalhos que a faixa já mostra, os 3 indicadores de estoque (viram o cartão grande), o filtro de grupo
     no computador (viram os botões de grupo), o botão Cartões/Lista no celular (lá é sempre lista) e, na impressão, as peças novas */
  const somem = ['.val-faixa:not(.aberta) a.val-x', '.c2-home-set .c2-acoes-dest .acoes .val-dup', '#svCorpo.val-ini.val-tem-est>.almp-hero>.kpi.val-noest', '.apr-filtros.val-tem-grp #prG', '.val-ver', '.val-faixa', '.val-lin', '.val-gt', '.val-est', '.val-sem'];
  const lista = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html\.vis-vc body\.vc-alm\s*/, '')));
  assert.deepEqual([...new Set(lista)].sort(), somem.slice().sort(), 'só duplicata exata (ou peça nova) some da vista');
  const j = /<script id="vidro-alm">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco vidro-alm'); const b = j[1];
  assert.ok(app.indexOf('<script id="vidro-alm">') > app.indexOf('<script id="vidro-dp-8">'), 'o bloco roda depois dos outros');
  assert.ok(b.includes("const ligado=()=>document.documentElement.matches('.vis-vc')") && b.includes("const on=ligado()&&!!raiz&&ROTAS.includes(r.mod)") && b.includes("c.querySelector(':scope>.alm-ui')"), 'só com a chave e só na tela do Almoxarifado (classe alm-ui)');
  assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(!/gravar\w*\(|salvar\w*\(|apagar\w*\(|registrarLog\(|\bdelete\s|jbcore|\.central\b/.test(b.replace(/verGravar\(/g, '')), 'não grava nem apaga nada no banco');
  assert.ok(b.includes("const verGravar=v=>{try{localStorage.setItem(LS_VER,v)}catch(e){}}") && (b.match(/localStorage\./g) || []).length === 2, 'a única coisa guardada é a escolha Cartões/Lista, neste aparelho');
  const tira = [...b.matchAll(/(\w+)\.remove\(\)/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(tira)].sort(), ['est', 'f', 'g', 'gt', 'sem', 'velha'], 'só tira da tela as peças que ele mesmo pôs');
  assert.ok(!/innerHTML\s*=\s*''|removeChild|replaceWith|outerHTML\s*=/.test(b), 'não troca nem esvazia peça da tela de antes');
  assert.ok(b.includes("const a=abasDoMenu(raiz)[+t.dataset.valAba];if(a)a.click()"), 'a aba da faixa aciona a própria aba do menu (mesma regra de quem vê, mesmo destino)');
  assert.ok(b.includes("const k=raiz.querySelector('.almp-hero [data-almhoje=\"'+t.dataset.valHoje+'\"]');if(k)k.click()"), '"Compras de hoje" e "Saídas de hoje" acionam o indicador de sempre');
  assert.ok(b.includes("sel.value=o.value;sel.dispatchEvent(new Event('change',{bubbles:true}))"), 'os grupos em botões mexem no filtro de grupo da tela');
  /* (o pacote da nuvem não leva docs/ nem .github/: o documento e o teste de tela só se conferem quando é o repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(existsSync(join(RAIZ, 'scripts/testar-vidro-almox.mjs')) && existsSync(join(RAIZ, 'docs/vidro-almoxarifado.md')), 'teste de tela e documento da parte 1');
});

teste('vidro', 'Almoxarifado no visual "Vidro claro" (V305, parte 2, lançamentos): só com a chave, só no setor, só aparência; as janelas só mudam dentro do setor; nada é gravado; e o conserto do celular só arruma espaço', () => {
  const app = ler('app/jb-gestao.html');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const semMedia = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  /* aparência da parte 2 */
  const m = /<style id="vidro-alm-2">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência do vidro-alm-2');
  const regras = [...semMedia(m[1]).matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 90, 'regras lidas no vidro-alm-2');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc body\.vc-alm(\s|$|:)/.test(sel), 'regra fora da chave e do Almoxarifado: ' + sel);
  assert.ok(!/display\s*:\s*none|visibility\s*:|pointer-events|opacity\s*:|clip-path|url\(|@import/.test(m[1].replace(/\/\*[\s\S]*?\*\//g, '')), 'nada some da tela, nada travado nem buscado de fora');
  /* programa da parte 2 */
  const j = /<script id="vidro-alm-2">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco vidro-alm-2'); const b = j[1];
  assert.ok(app.indexOf('<script id="vidro-alm-2">') > app.indexOf('<script id="vidro-alm">'), 'roda depois da parte 1');
  assert.ok(b.includes("const A=window.JB_VIDRO_ALM;") && b.includes("A.reg((raiz,r)=>{vestirLinhas(raiz);if(r.mod==='almEntrada')vestirFichaEntrada(raiz)});"), 'entra pela passada da parte 1 (mesma chave, mesmas telas, mesmo observador)');
  assert.ok(b.includes("const noSetor=()=>ligado()&&document.body.classList.contains('vc-alm');") && b.includes("const on=noSetor()&&!m.classList.contains('alh-modal');"), 'as janelas só mudam com a chave e dentro do Almoxarifado');
  assert.ok(b.includes("if(!dentro){try{vestirJanela(v)}catch(e){}return}"), 'fora do setor, ou sem a chave, a janela volta a ser a de antes e não é vigiada');
  assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)|JBNAV\./.test(b), 'não navega por conta própria');
  assert.ok(!/gravar\w*\(|salvar\w*\(|apagar\w*\(|registrarLog\(|\bdelete\s|jbcore|\.central\b|localStorage|sessionStorage/.test(b.replace(/delete pk\.dataset\.valTom/g, '')), 'não grava nem apaga nada (nem no aparelho)');
  assert.deepEqual([...new Set([...b.matchAll(/(\w+)\.remove\(\)/g)].map((x) => x[1]))].sort(), ['q', 'x'], 'só tira da janela o quadrado e o botão de fechar que ele mesmo pôs');
  assert.ok([...b.matchAll(/classList\.remove\(([^)]*)\)/g)].every((x) => /^('val2-[a-z]+',?)+$/.test(x[1].replace(/\s/g, ''))), 'só tira classes dele mesmo');
  assert.ok(!/innerHTML\s*=\s*''|removeChild|replaceWith|outerHTML\s*=|\.value\s*=(?!=)/.test(b), 'não troca peça da tela de antes nem escreve em campo');
  assert.ok(b.includes("if(sair){e.preventDefault();e.stopPropagation();sair.click()}") && b.includes("const SAIR=/^(Voltar|Fechar|Cancelar|Agora não|Não)$/i;"), 'o botão de fechar só aciona o botão de sair da própria janela');
  /* a parte 1 abre a porta para as partes seguintes sem mudar a chave */
  const p1 = /<script id="vidro-alm">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(p1.includes("EXTRA.forEach(f=>{try{f(raiz,r)}catch(e){console.warn('V303 vidro almoxarifado',e)}});") && p1.indexOf('EXTRA.forEach') > p1.indexOf("if(!on||typeof APP==='undefined'||!APP.carregado||!APP.pronto)return;"), 'as partes seguintes só rodam depois da conferência da chave e da tela');
  /* conserto do celular: vale com ou sem a chave, só nas telas do Almoxarifado, só em tela estreita e só arrumação de espaço */
  const c = /<style id="alm-lanc-celular-v305">([\s\S]*?)<\/style>/.exec(app); assert.ok(c, 'conserto do celular');
  const cs = c[1].replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!cs.replace(/@media\s*\(max-width:\s*\d+px\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '').trim(), 'toda regra do conserto fica dentro de "tela de até N px"');
  const rc = [...semMedia(c[1]).matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(rc.length >= 4, 'regras lidas no conserto');
  for (const r of rc) {
    for (const sel of partes(r[1])) assert.ok(/^\.alm-ui\s/.test(sel), 'regra do conserto fora das telas do Almoxarifado: ' + sel);
    for (const d of r[2].split(';').map((x) => x.trim()).filter(Boolean)) assert.ok(/^(grid-template-columns|flex-wrap|flex|min-width|max-width|text-align)\s*:/.test(d), 'o conserto só arruma espaço: ' + d);
  }
  /* (o pacote da nuvem não leva docs/ nem .github/: o documento e o teste de tela só se conferem quando é o repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(existsSync(join(RAIZ, 'scripts/testar-vidro-almox-2.mjs')) && ler('docs/vidro-almoxarifado.md').includes('Parte 2'), 'teste de tela e documento da parte 2');
});

teste('vidro', 'Almoxarifado no visual "Vidro claro" (V306 e V307, parte 3, consultas e cadastros): só com a chave, só no setor, só aparência; as colunas e os indicadores de sempre ficam onde estão e não perdem largura; nada é gravado', () => {
  const app = ler('app/jb-gestao.html');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const m = /<style id="vidro-alm-3">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência do vidro-alm-3');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const regras = [...css.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1').matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 25, 'regras lidas no vidro-alm-3');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc body\.vc-alm(\s|$|:)/.test(sel), 'regra fora da chave e do Almoxarifado: ' + sel);
  assert.ok(!/display\s*:\s*none|visibility\s*:|pointer-events|opacity\s*:|clip-path|url\(|@import/.test(css), 'nada some da tela, nada travado nem buscado de fora');
  assert.ok(regras.filter((r) => /val3-kps/.test(r[1])).length > 15 && regras.filter((r) => /val3-kps|val3-ic/.test(r[1])).length === regras.length, 'toda regra depende da marca que o próprio bloco põe (val3-kps nos indicadores, val3-ic nas listas)');
  const j = /<script id="vidro-alm-3">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco vidro-alm-3'); const b = j[1];
  assert.ok(app.indexOf('<script id="vidro-alm-3">') > app.indexOf('<script id="vidro-alm-2">'), 'roda depois da parte 2');
  assert.ok(b.includes('const A=window.JB_VIDRO_ALM;') && b.includes('A.reg(vestirConsultas);') && !/MutationObserver|addEventListener|setInterval|setTimeout/.test(b), 'entra só pela passada da parte 1 (mesma chave, mesmas telas), sem observador nem escuta própria');
  assert.ok(b.includes("const on=TELAS.includes(r.mod);") && b.includes("if(sv.classList.contains('val3-kps')!==on)sv.classList.toggle('val3-kps',on);"), 'só nas telas de consulta e cadastro; fora delas tira a própria marca');
  assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)|JBNAV\./.test(b), 'não navega');
  assert.ok(!/gravar\w*\(|salvar\w*\(|apagar\w*\(|registrarLog\(|\bdelete\s|jbcore|\.central\b|localStorage|sessionStorage/.test(b), 'não grava nem apaga nada (nem no aparelho)');
  assert.ok(!/\.remove\(\)|removeChild|replaceWith|outerHTML\s*=|insertBefore|prepend\(|\.value\s*=(?!=)|textContent\s*=(?!=)/.test(b), 'não tira, não troca e não põe nada antes das colunas de sempre');
  assert.deepEqual([...b.matchAll(/(\w+)\.appendChild\((\w+)\)/g)].map((x) => x[1] + '<' + x[2]), ['tr<q'], 'a única peça nova é o quadrado, posto no fim da linha');
  assert.deepEqual([...b.matchAll(/(\w+)\.innerHTML\s*=/g)].map((x) => x[1]), ['q'], 'só escreve dentro do próprio quadrado');
  assert.ok([...b.matchAll(/classList\.toggle\(([^,)]*)/g)].every((x) => /^'val3-[a-z0-9]+'$/.test(x[1].trim())), 'só liga e desliga marcas dele mesmo');
  /* V307: o quadrado toma 48 px à esquerda da linha; nas listas em colunas o espaço ENTRE as colunas devolve esse tanto, para nenhuma
     coluna de sempre perder largura. A única coisa escrita no estilo de uma lista é a conta dessa folga. */
  assert.ok(b.includes("t.style.setProperty('--val3-menos',v)") && [...b.matchAll(/\.style\.(?:setProperty|removeProperty)\(\s*([^,)]+)/g)].every((x) => x[1].trim() === "'--val3-menos'") && !/\.style\.(?!getPropertyValue\(|setProperty\(|removeProperty\()|cssText|setAttribute\(\s*['\"]style/.test(b), 'no estilo das listas só escreve a própria folga (--val3-menos)');
  assert.ok(b.includes("Math.min(48/(n-1),10)") && b.includes("t.classList.contains('alm11-tab')"), 'a folga devolve os 48 px do quadrado, sem deixar menos de 8 px entre as colunas, e não mexe nas listas de uma coluna só');
  { const mm = /@media screen and \(min-width:901px\)\{([\s\S]*?)\n\}/.exec(m[1]); assert.ok(mm && /table\.tbl\.val3-ic\.val3-gp:not\(\.lc-estreito\):not\(\.alm11-tab\)>tbody>tr\[data-lc\]\{column-gap:calc\(18px - var\(--val3-menos,0px\)\)!important\}/.test(mm[1]) && css.split('column-gap').length === 2, 'a folga só vale na lista em colunas do computador (acima de 900 px, fora do desenho empilhado)'); }
  /* (o pacote da nuvem não leva docs/ nem .github/: o documento e o teste de tela só se conferem quando é o repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) assert.ok(existsSync(join(RAIZ, 'scripts/testar-vidro-almox-3.mjs')) && ler('docs/vidro-almoxarifado.md').includes('Parte 3'), 'teste de tela e documento da parte 3');
});

teste('vidro', 'Setor Pessoal no visual "Vidro claro" (V238): só com a chave, só nas telas do DP, só aparência e leitura; abrir uma tela não grava nada; as gravações são as de sempre (marcar alerta como lido, checklist do desligamento, dados do cargo e o salvar das janelas)', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const somem = { 'vidro-dp': ['.c2-home .c2-ola', '.vdp-faixa::-webkit-scrollbar'], 'vidro-dp-2': ['.fx-abas', '.vdp-tab:not(.vdp-semana) thead'], 'vidro-dp-3': ['.vdp-fsp'], 'vidro-dp-4': ['#camada .gaveta[data-vdp] #frm fieldset.sec.vc-aqui>legend::before', '#camada .gaveta[data-vdp] fieldset.sec>legend::after', '#camada .gaveta[data-vdp] fieldset.sec>legend::before', '.vdp-func-des>.vdp-card', '.vdp-iad-corpo>.cab>div:first-child', '#camada .gaveta[data-vdp][data-vdp-compact] nav.v82-secoes', '#camada .gaveta[data-vdp] .vdp-jmais>fieldset.sec[hidden]', '#camada .gaveta[data-vdp] .vdp-jmais>summary::-webkit-details-marker', '#camada .gaveta[data-vdp] .vdp-jpasso[hidden]', '#camada .gaveta[data-vdp] .vdp-jpasso>fieldset.sec[hidden]', '.ct-heroi .ct-heroi-t>div>p', '.ct-heroi .ct-heroi-ic', '.ct-heroi .ct-ex>span'], 'vidro-dp-6': ['#conteudo:has(>.vdp-ros .vdp-ros-g)>details.vdp-antigo', '.vdp-ros .vdp-tab tr.vdp-ros-sem td:nth-child(3)', '.vdp-ros .vdp-tab tr.vdp-ros-sem td:nth-child(4)', '.vdp-ros .vdp-tab tr.vdp-ros-sem td:nth-child(5)'], 'vidro-dp-8': [':not(.vdp-msab) #conteudo>nav.ms-area', '.sec-cab .acoes>.vdp-dobra', '.fx-topo .acoes>.vdp-dobra', '#conteudo>#resumoMod'] };
  /* V304 (pedido do dono: "tem 2 fichas de cadastro, deixa só uma"): em Cadastros faciais a tela de sempre (outra lista das mesmas pessoas e
     outros indicadores) deixa de aparecer enquanto a lista do desenho está na tela; a lista do desenho faz tudo o que a de sempre fazia,
     pelas mesmas funções (o teste testar-vidro-pessoal-2 confere uma lista só e cada ação). No celular, quem não tem cadastro não mostra as
     linhas que seriam só traços (capturas, termo e última marcação). */
  /* V264 (parte 11): o vidro-dp-8 recolhe as sub-abas (nav.ms-area) atrás do botão "Telas de …" da trilha e os botões extras do cabeçalho
     no menu "Mais" (cada item chama o clique do botão original); #resumoMod da lista de funcionários repete as contagens das pílulas.
     Nada fica fora de alcance: o teste de tela (testar-vidro-pessoal) confere que tudo continua a um toque. */
  for (const id of ['vidro-dp', 'vidro-dp-2', 'vidro-dp-3', 'vidro-dp-4', 'vidro-dp-6', 'vidro-dp-8']) {
    const m = new RegExp('<style id="' + id + '">([\\s\\S]*?)</style>').exec(app); assert.ok(m, 'aparência do ' + id);
    const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
    const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > (id === 'vidro-dp-8' ? 20 : 40), 'regras lidas em ' + id);
    for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc body\.vc-dp(\.vc-d-[\w-]+)?(\s|$|:)/.test(sel), 'regra fora da chave e do DP: ' + sel);
    assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado nem buscado de fora (' + id + ')');
    const lista = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html\.vis-vc body\.vc-dp(\.vc-d-[\w-]+)?\s*/, '')));
    assert.deepEqual([...new Set(lista)].sort(), somem[id].slice().sort(), 'só enfeite ou duplicata exata some da vista (' + id + ')');
    const j = new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(app); assert.ok(j, 'bloco ' + id); const b = j[1];
    assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
    assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
    /* única gravação nova (V240): a data em que um alerta foi resolvido, num campo NOVO e aditivo das preferências da própria pessoa ("resolvidas"); "lidas" não muda */
    /* única gravação nova da parte 3 (V243): o checklist e a conclusão do desligamento e os dados do cargo (cargosInfo), pelos gravadores da tela antiga, com a permissão de quem já lança ali */
    /* V247 (parte 7): a única gravação do vidro-dp-6 é gravarCfg(): campos NOVOS e ADITIVOS da configuração (checklistsExtra, categorias só acrescenta, categoriasInfo), pelo salvarCfg de sempre */
    if (id === 'vidro-dp-6') {
      assert.equal((b.match(/salvarCfg\(/g) || []).length, 1, 'salvarCfg só no gravarCfg');
      assert.ok(!/gravarRegistro\(|salvarPrefs\(|gravarVersao\(|apagar\(|delete\s/.test(b), 'sem outro gravador e sem apagar');
      assert.ok(b.includes("n.categorias=[...(n.categorias||[]),{n:n0,nat:") && b.includes('n.categoriasInfo={...(n.categoriasInfo||{}),[n0]:') && b.includes('n.checklistsExtra=l'), 'dados novos e aditivos: categoria só acrescentada, categoriasInfo, checklistsExtra');
      assert.ok(!/n\.(checklistAdmissao|checklistDesligamento|cargos|departamentos|setores|orcamento|empresa|ponto|quinzena|feriados|jornadas)\s*=/.test(b), 'não mexe nos campos de sempre da configuração');
      assert.ok(b.includes('if(seguro(()=>RASC_SUJO,false))return'), 'não grava por cima de alterações de configuração ainda não salvas');
      assert.ok(b.includes("(pd('config','e'))") || b.includes("!pd('config','e')"), 'só quem pode editar configurações');
    }
    const bl = id === 'vidro-dp-4' ? b.replace('await gravarRegistro(mod,rec,clonar(ant),false)', '').replace('await salvarCfg(n);', '') : id === 'vidro-dp-6' ? b.replace('await salvarCfg(n);', '') : b;
    if (id === 'vidro-dp-4') { assert.equal((b.match(/gravarRegistro\(/g) || []).length, 1, 'um só gravador de registro (regravar)'); assert.equal((b.match(/regravar\('/g) || []).length, 2, 'regravar só no checklist e na conclusão do desligamento'); assert.ok(/regravar\('desligamentos'/.test(b) && !/regravar\('(?!desligamentos)/.test(b), 'só o módulo desligamentos'); assert.equal((b.match(/salvarCfg\(/g) || []).length, 1, 'salvarCfg só para os dados do cargo'); assert.ok(b.includes('n.cargosInfo={...(n.cargosInfo||{})}'), 'dado novo e aditivo: cargosInfo'); }
    assert.ok(id !== 'vidro-dp-2' || (b.includes('PREFS={...PREFS,alertasVistos:atuais,resolvidas:res};') && !/function registrarResolvidas[\s\S]*?salvarPrefs\(/.test(b.slice(b.indexOf('function registrarResolvidas'), b.indexOf('const nResolvidas')))), 'a data de "resolvida" fica na memória (campos novos das preferências) e só vai para o banco junto com a próxima ação da pessoa: abrir a tela não grava');
    assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|gravarVersao|chamar|fetch)\s*\(/.test(bl) && !/\.set\(|localStorage|jbcore|execute_sql/.test(bl), 'só chama funções que leem (ou a gravação de sempre da tela antiga)');
  }
  { const b3 = /<script id="vidro-dp-3">([\s\S]*?)<\/script>/.exec(app)[1], pzV = /<script id="ponto-facial-v126">([\s\S]*?)<\/script>/.exec(app)[1];
    assert.ok(pzV.includes("acaoRosto:(a,id)=>['cadastrar','desativar','reativar','apagarRosto','termo'].includes(a)?acaoG(a,id):undefined,") && pzV.includes('rostosProntos:()=>!!R.pronto,gereRostos:()=>podeGerir(),'),
      'V304: a lista única chama as MESMAS ações do ponto (cada uma confere a permissão e pede a confirmação), só as 5 do cadastro facial');
    assert.ok(b3.includes("window.JB_PONTO.acaoRosto(a,id)") && b3.includes("window.JB_PONTO.acaoRosto('cadastrar',id)") && (b3.match(/acaoRosto\(/g) || []).length === 2 && b3.includes("if(!P||typeof P.acaoRosto!=='function')return;"),
      'V304: no bloco do Vidro, cadastro facial só pelas ações do ponto; sem elas, a peça não é montada e a tela de sempre aparece');
    assert.ok(b3.includes("const SELO={sem:['Sem cadastro','ambar'],com:['Cadastrado','verde'],des:['Desativado','cinza']}") && b3.includes("{k:'sem',l:'Sem cadastro',n:sem.length},{k:'com',l:'Cadastrados',n:com.length}") && b3.includes('const sem=todos.filter(o=>!o.x),com=todos.filter(o=>o.x&&o.x.ativo),des=todos.filter(o=>o.x&&!o.x.ativo)'),
      'V304: situação por extenso e contagem única (sem cadastro = sem registro nenhum; desativado conta à parte)');
    assert.ok(b3.includes("':card('Situação','',vazio('Carregando os cadastros…'") || b3.includes(":card('Situação','',vazio('Carregando os cadastros…'"), 'V304: enquanto os cadastros não chegam do banco, a lista não mostra ninguém como "sem cadastro"'); }
  { const b8 = /<script id="vidro-dp-8">([\s\S]*?)<\/script>/.exec(app)[1];
    assert.ok(b8.includes("classList.toggle('vdp-msab'") && b8.includes('data-vdp-telas'), 'V264: as sub-abas voltam com o botão "Telas" da trilha');
    assert.ok(b8.includes('x.click()') && b8.includes('vdp-dobra'), 'V264: cada item do "Mais" chama o botão original (mesma função, mesma permissão)'); }
  const b1 = /<script id="vidro-dp">([\s\S]*?)<\/script>/.exec(app)[1], b2 = /<script id="vidro-dp-2">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(b1.includes("const ligado=()=>document.documentElement.matches('.vis-vc');") && b1.includes("const on=ligado()&&ROTAS.includes(r.mod);") && b1.includes("b.classList.toggle('vc-dp',on);"), 'só com a chave e só nas telas do DP');
  assert.ok(b1.includes("const ABAS=[['inicio','Início','painel','Início'],['pessoas','Pessoas','pessoas','Pessoas'],['ponto','Ponto','relogio','Ponto e lançamentos'],['lanc','Lançamentos','mais','Ponto e lançamentos'],") && b1.includes("['rel','Relatórios','grafico','Relatórios']"), 'as 10 abas do desenho sobre as áreas do menu (AREAS_MS)');
  assert.ok(b1.includes('msAbrirAba(x)') && b1.includes('msIrArea(a.g)') && b1.includes("JBNAV.ir('#/pontoFacial')"), 'as abas e os módulos abrem as telas pelas funções de sempre');
  assert.ok(b1.includes('if(f.parentNode===c){if(ult&&ult.nextElementSibling!==f)ult.insertAdjacentElement') && b1.includes('queueMicrotask(vestir)') && b1.includes('if(obs)obs.disconnect();'), 'um observador só, agendado, desligado enquanto veste; a faixa não briga com a trilha de sempre');
  assert.ok(b1.includes("if(a!==ligado()&&!window.JB_VIDRO_PROD&&typeof APP!=='undefined'&&APP.pronto&&typeof renderTela==='function')"), 'ligar ou desligar redesenha a tela inteira');
  assert.ok(b1.includes('const pessoas=()=>seguro(()=>filtroSetor(DATA.funcionarios||[],f=>f.setor),[]);') && b1.includes("const sens=seguro(()=>veSensivel(),false);") && b1.includes("alertasVisiveis().filter(a=>!PREFS.lidas[a.key])"), 'números dos dados que já existem, com o escopo do perfil e o sigilo de sempre');
  assert.ok(b2.includes("seguro(()=>linhasFiltradas('funcionarios'),[])") && b2.includes("mostraSal=sens();") && b2.includes("marcarLidas([li.dataset.vdpLido],li.dataset.v==='1')"), 'a lista usa as mesmas linhas da lista de sempre, salário só com permissão e "lido" grava como a tela antiga');
  assert.ok((b2.match(/marcarLidas\(/g) || []).length === 1, 'a única função que grava é a marcarLidas, da tela antiga');
  assert.ok(b2.includes("det.className='vdp-antigo'") && b2.includes('det.appendChild(painel)'), 'a lista de sempre é movida (o mesmo elemento), não recriada');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-pessoal.mjs'), 'teste no navegador roda na conferência automática');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-pessoal-2.mjs'), 'teste da parte 2 (ponto, lançamentos, folha, férias e afastamentos) roda na conferência automática');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-pessoal-3.mjs'), 'teste da parte 3 (rescisões, pessoas, documentos, relatórios, empresa, janelas e celular) roda na conferência automática');
});

teste('vidro', 'Documentos do Setor Pessoal no Vidro claro (V244): só a pintura da folha e atalhos do visualizador; só com a chave, só nos documentos do DP; o texto e a ordem do documento não mudam; nada é gravado', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const m = /<style id="vidro-dp-5">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência do vidro-dp-5');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 120, 'regras lidas em vidro-dp-5');
  const PREFIXOS = [/^html\.vis-vc \.fvd\.vdp-papel(\.[\w-]+|:not\([^)]*\))*(\s|$|:|>)/, /^html\.vis-vc #printDoc \.fvd\.vdp-papel(\.[\w-]+)*(\s|$|:|>)/, /^html\.vis-vc body\.vc-dpdoc(\.imprime-doc)?(\s|$|:)/];
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(PREFIXOS.some((re) => re.test(sel)), 'regra fora da chave e dos documentos do DP: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado nem buscado de fora');
  const lista = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html\.vis-vc (body\.vc-dpdoc|\.fvd\.vdp-papel)\s*/, '')));
  assert.deepEqual([...new Set(lista)].sort(), ['.dc-fluxo', '.fvd-rod-l b:before', '.fvd-rot:before', '.vdp-so', 'html.vis-vc #printDoc .fvd.vdp-papel .vdp-dest', 'html.vis-vc #printDoc .fvd.vdp-papel .vdp-dest-sit'].sort(), 'só enfeite ou duplicata exata some (o passo a passo duplica os botões; o rótulo de sempre fica no aria-label; marcadores; o destaque de números só repete o que já está na folha e some na impressão)');
  assert.ok(/html\.vis-vc \.fvd\.vdp-papel::before\{content:""/.test(css) && /linear-gradient\(90deg,#ff333d/.test(css), 'faixa vermelha no topo da folha');
  assert.ok(/@media print\{[\s\S]*html\.vis-vc #printDoc \.fvd\.vdp-papel\{[^}]*font-size:9\.6pt/.test(m[1]), 'a impressão tem a regra própria (mesma folha A4)');
  const j = /<script id="vidro-dp-5">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco vidro-dp-5'); const b = j[1];
  assert.ok(b.includes("const ligado=()=>document.documentElement.matches('.vis-vc');"), 'só com a chave');
  assert.ok(!/classList\.(add|toggle|remove)\(\s*['"]vis-vc|className\s*\+?=[^;\n]*vis-vc/.test(b), 'não liga a chave por conta própria');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|gravarVersao|chamar|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore|execute_sql/.test(b), 'não grava nada: só lê o que o programa já tem');
  assert.ok(b.includes("a.classList.add('vdp-papel')") && b.includes("carimboDoc(D).setor===nomeSetorDoc('dp')"), 'a folha só recebe a classe, e só se o documento é do Setor Pessoal');
  assert.ok(!/#fvdDoc[^;\n]*(innerHTML|textContent\s*=|innerText|remove\()/.test(b) && !/a\.(innerHTML|textContent)\s*=/.test(b), 'o código não mexe no texto da folha');
  assert.ok(b.includes("quadro.className='fvd-ind vdp-dest'") && b.includes('txt.includes(String(v))') && b.includes("quadro.setAttribute('aria-hidden','true')") && /function destaque\(\)\{[\s\S]*?\n\}/.test(b) && !/function destaque\(\)\{[\s\S]*?(fMoeda|somar|reduce\()[\s\S]*?\n\}\n/.test(b), 'o destaque (Proventos/Descontos/Líquido, Dias/Diárias/A receber, situação) só repete valores que já estão no texto da folha, não faz conta nenhuma e some na impressão');
  assert.ok(b.includes('const exp0=exportar;') && b.includes('return r};') && b.includes('exp0(k,a.nome,a.cols,a.rows,a.titulo,a.opc)'), 'o embrulho do exportar devolve o mesmo resultado; Excel e CSV chamam a mesma função de sempre');
  assert.ok(b.includes("p.click()") && b.includes("'#dxPdf,#dvPdf'") && b.includes("'#dxWord,#dvBaixar'"), 'as abas PDF e Word apertam os botões de sempre');
  assert.ok(b.includes('obs.observe(document.body,{childList:true})') && b.includes('if(obs)obs.disconnect();') && b.includes('queueMicrotask(vestir)'), 'um observador só, agendado e desligado enquanto veste');
  assert.ok(/class="dc-fluxo|dc-fluxo/.test(css) && !b.includes('dc-fluxo'), 'o passo a passo de sempre não é removido: só escondido pela folha de estilo');
  if (ci) assert.ok(ci.includes('node scripts/testar-vidro-pessoal-4.mjs'), 'teste da parte 4 (documentos) roda na conferência automática');
});

teste('vidro', 'Setor Pessoal no Vidro claro, parte 6 (V246): impressão em A4 deitada sem cortar colunas, tabelas com "Mostrar mais" de verdade, pesquisa por qualquer coluna, janelas que cabem no celular e painel da inteligência que fecha', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const bloco = (id) => { const j = new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(app); assert.ok(j, 'bloco ' + id); return j[1]; };
  const est = (id) => { const j = new RegExp('<style id="' + id + '">([\\s\\S]*?)</style>').exec(app); assert.ok(j, 'aparência ' + id); return j[1]; };
  /* 1. impressão: documento largo sai deitado (a página nomeada vale mais que a regra de sempre), a tabela cabe na folha e nenhuma palavra é cortada no meio */
  const css5 = est('vidro-dp-5');
  assert.ok(/html\.vis-vc body\.vc-dpdoc\.imprime-doc #printDoc\.folha:has\(\.fvd\.vdp-papel\.paisagem\)\{page:jbpaisagem\}/.test(css5), 'documento do DP em paisagem imprime em A4 deitada (page:jbpaisagem)');
  assert.ok(/#printDoc \.fvd\.vdp-papel \.fvd-tw\{overflow:visible;max-width:100%\}/.test(css5) && /\.fvd-tb th,html\.vis-vc #printDoc \.fvd\.vdp-papel \.fvd-tb td\{overflow-wrap:break-word\}/.test(css5) && !/overflow-wrap:anywhere/.test(css5), 'a tabela impressa cabe na folha e só quebra palavra que não cabe sozinha');
  assert.ok(!/\.fvd-tw\{[^}]*overflow-x:auto/.test(css5.slice(css5.indexOf('@media print'))), 'na impressão a tabela não rola (não corta)');
  const b5 = bloco('vidro-dp-5');
  assert.ok(b5.includes("s.className='vdp-dest-sit';s.setAttribute('aria-hidden','true')") && /\.vdp-dest-sit\{display:none\}/.test(css5), 'o selo "Aberta/Fechada" é só visual: aria-hidden e some na impressão');
  assert.ok(b5.includes('function semQuebra(c)') && /\.fvd-tb \[data-vdp-nq\]\{white-space:nowrap\}/.test(css5), 'no papel, número, data, CPF, telefone e código (célula curta) não quebram no meio');
  assert.ok(!/#resumoMod\{[^}]*display\s*:\s*none/.test(est('vidro-dp-2')) && /\.vdp-fks2\{display:grid/.test(est('vidro-dp-3')), 'o resumo de sempre (custo pago, já pago, média...) não é escondido e os cartões de dois itens têm grade');
  /* 2. tabelas: quem monta as linhas passa TODAS e a tabela corta uma vez só pelo limite (não se corta antes) */
  const b3 = bloco('vidro-dp-3'), b4r = bloco('vidro-dp-4');
  assert.equal((b3.match(/\.slice\(0,\s*st\.lim\)/g) || []).length, 1, 'a tabela corta pelo limite uma única vez, dentro dela');
  assert.ok(!/\.slice\(0,\s*st\.lim/.test(b4r) && !/\.slice\(0,\s*\(?st\.lim/.test(bloco('vidro-dp-2')), 'ninguém corta as linhas antes de entregar à tabela (o "Mostrar mais" funciona)');
  assert.ok(b3.includes('const semResultado=') && b3.includes('data-vdp-limpar') && b3.includes('Limpar busca'), 'pesquisa sem resultado diz que nada bate e oferece "Limpar busca"');
  assert.ok(bloco('vidro-dp').includes('\\u00a0') && b5.includes('\\u00a0'), 'a pesquisa trata o espaço sem quebra dos valores em reais como espaço comum');
  /* 3. janelas: no celular a janela é a tela inteira (corpo rola, rodapé fixo) e no computador respeita a altura visível */
  const c4 = est('vidro-dp-4');
  assert.ok(/\[data-vdp-compact\][^{}]*\{[^{}]*width:100%!important;height:100%!important;max-height:100%!important/.test(c4), 'celular: janela compacta ocupa a tela, sem sobrar');
  assert.ok(/\.gav-pe\{padding:10px 16px calc\(12px \+ env\(safe-area-inset-bottom,0px\)\)!important\}/.test(c4), 'celular: o rodapé respeita a área segura');
  assert.ok(/max-height:calc\(100vh - var\(--abas-h,0px\) - 16px\)/.test(c4), 'computador: a janela nunca passa da altura visível');
  /* 4. painel da inteligência: camada do programa (o Voltar fecha antes de sair), Esc de qualquer lugar, fecha ao trocar de tela, botão do alto vira "Fechar" */
  const ia = bloco('vidro-dp-4');
  assert.ok(ia.includes("a.className='veu vdp-iad'") && ia.includes('data-vdp-iad-x data-r="0"'), 'o painel é uma camada do programa e o X fecha pelo caminho de sempre');
  assert.ok(ia.includes("window.addEventListener('hashchange',aoRota)") && ia.includes("document.addEventListener('keydown',aoEsc,true)") && ia.includes("'Fechar o painel da inteligência'"), 'fecha ao trocar de tela, com Esc de qualquer lugar, e o botão do alto vira "Fechar"');
  /* 5. janelas de registro já salvo, ficha, navegação */
  const j4 = bloco('vidro-dp-4');
  assert.ok(j4.includes("window.__vdpJanObs=true") && j4.includes('const PEND={desligamentos:1,admissoes:1};') && j4.includes("(novo||(salvo&&salvo.situacao==='Em andamento'))"), 'janela de registro salvo recebe o desenho; "Salvar como pendente" só onde Em andamento é pendência e nunca em registro encerrado');
  assert.ok(j4.includes('function extraFunc(g,form)') && j4.includes("k:'valeTransporte'"), 'funcionário já cadastrado mostra e grava o vale-transporte');
  const b2 = bloco('vidro-dp-2');
  assert.ok(b2.includes('function fpSecao(f,fx,k)') && b2.includes('vdp-pisca'), '"Contrato e salário" leva e rola até o contrato');
  const b1 = bloco('vidro-dp');
  assert.ok(b1.includes("'pontoFacial'") && b1.includes('const clicado=m=>') && b1.includes('MSIM.area=a.g'), 'Ponto facial com faixa e trilha; a tela de dois setores marca o setor de onde se veio');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b1 + b2 + b3 + b4r + b5), 'navegação só pelo JBNAV');
  const b212 = bloco('v212-lanc-geral');
  assert.ok(b212.includes("new DOMParser().parseFromString(String(h==null?'':h),'text/html').body.textContent.trim()") && !b212.includes("d.innerHTML=String(h==null"), 'o texto puro do quadro "Lançamentos do setor" lê num documento inerte (DOMParser), não num <div> solto');
  if (ci) { for (const n of ['5', '6']) assert.ok(ci.includes('node scripts/testar-vidro-pessoal-' + n + '.mjs'), 'teste da parte ' + n + ' roda na conferência automática'); }
});

teste('producao-mes', 'Maromba, Paradas e Desenforna abrem no mês atual e a média por hora usa só os dias com horário (V208); só o filtro inicial e o texto dos cartões mudam', () => {
  const app = ler('app/jb-gestao.html');
  const j = /<script id="prod-mes-v208">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V208'); const b = j[1];
  assert.ok(b.includes("const MES_PADRAO=['pmaromba','pparadas','pdesenf'];") && b.includes("if(fl&&!st.f[fl.k+'_de']&&!st.f[fl.k+'_ate'])st.f[fl.k+'_de']=mesAtual()+'-01';"), 'só essas três listas, só quando a pessoa ainda não escolheu período');
  assert.ok(b.includes('const ok=rows.filter(P.conf),cs=ok.map(P.calcMar),com=cs.filter(c=>c.efet>0);') && b.includes('liq/(ef/60)'), 'média por hora só com os lançamentos que têm horas');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|fetch)\s*\(/.test(b) && !/\.set\(|jbcore/.test(b), 'não grava nada');
});

teste('vidro', 'Janela de lançamento e listas de lançamentos no jeito novo em todos os setores (V209): só no visual novo, só aparência', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v209-lancamentos-todos">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência da V209');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 20, 'regras lidas');
  for (const r of regras) for (const sel of partes(r[1])) assert.ok(/^html\.vis-vc(\s|$)/.test(sel), 'regra fora do visual novo: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado nem buscado de fora');
  const somem = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]).map((x) => x.replace(/^html\.vis-vc\s*/, '')));
  assert.deepEqual([...new Set(somem)], ['#camada .veu.jan .vc-prog'], 'só o quadro de andamento some no celular');
  assert.ok(app.includes("const ligadoVidro=()=>document.documentElement.matches('.vis-vc');") && app.includes("if(!v||!ligadoVidro())return;") && app.includes(" if(ligadoVidro())vestirLinhas();"), 'o trilho da janela e o filete das linhas valem em todos os setores, só com o visual novo');
});

teste('vidro', '"Lançamentos do setor" na Lenha, no Combustível e no Almoxarifado (V211): só no visual novo, só leitura', () => {
  const app = ler('app/jb-gestao.html');
  const m = /<style id="v211-lanc-setores">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'aparência da V211');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1');
  const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length > 20, 'regras lidas');
  for (const r of regras) for (const sel of r[1].split(',').map((x) => x.trim()).filter(Boolean)) assert.ok(/^html\.vis-vc\s+\.vc-/.test(sel), 'regra fora do quadro novo: ' + sel);
  assert.ok(!/visibility\s*:|pointer-events|url\(|@import/.test(css), 'nada travado nem buscado de fora');
  const j = /<script id="v211-lanc-setores">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V211'); const b = j[1];
  assert.ok(b.includes("const SET=['lenha','combustivel','almox'];") && b.includes("if(!document.documentElement.matches('.vis-vc'))return;"), 'só esses setores, só no visual novo');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore/.test(b), 'não grava nada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
});

teste('vidro', '"Lançamentos do setor" no Setor Pessoal e em Vendas (V212): só no visual novo, só leitura, só o que a pessoa pode abrir', () => {
  const app = ler('app/jb-gestao.html');
  const j = /<script id="v212-lanc-geral">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V212'); const b = j[1];
  assert.ok(b.includes("if(!document.documentElement.matches('.vis-vc'))return;") && b.includes("if(!M||!Array.isArray(DATA[m])||!seguro(()=>pode(m),false))return;"), 'só no visual novo e só módulos que a pessoa pode abrir');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore/.test(b), 'não grava nada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
});

teste('vidro', 'Ver, imprimir, enviar e editar direto na linha das listas (V213): as mesmas ações do menu "⋯", só no visual novo', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes(" function menu(tr,bt){alternarMenu(bt,itensMenu(tr))}") && app.includes("rotuloMes,itensMenu});"), 'o menu "⋯" e os botões usam a mesma lista de ações');
  const j = /<script id="v213-acoes-linha">([\s\S]*?)<\/script>/.exec(app); assert.ok(j, 'bloco da V213'); const b = j[1];
  assert.ok(b.includes("const ligado=()=>document.documentElement.matches('.vis-vc');") && b.includes("J.itensMenu(tr)"), 'só no visual novo, com as ações do menu');
  assert.ok(!/\b(gravar|apagar|atualizar|gravarRegistro|salvarCfg|salvarPrefs|fetch)\s*\(/.test(b) && !/\.set\(|localStorage|jbcore/.test(b), 'não grava nada');
  assert.ok(!/\.remove\(\)|removeChild/.test(b), 'não tira nada da linha (o "⋯" continua)');
});

teste('grade', 'Controle de Produção por Grade (V156): coleções próprias, valor gravado em cada lançamento, nada apagado nem misturado', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.equal((app.match(/<script id="grade-v156">/g) || []).length, 1, 'um bloco só');
  assert.ok(app.includes('<style id="grade-v156-css">'), 'aparência do bloco');
  const b = /<script id="grade-v156">([\s\S]*?)<\/script>/.exec(app)[1];
  /* dados: só as duas coleções novas; lançamento e pagamento são tipos dentro de prodGrade */
  assert.ok(b.includes("const COL='prodGrade',COL_T='prodGradeTrab';") && b.includes("const TIPO={pgLanc:'lanc',pgPag:'pag'};"), 'coleções do controle');
  assert.ok(b.includes("if(TIPO[col])return g0(COL,{...rec,tipo:TIPO[col]},ant?{...ant,tipo:TIPO[col]}:ant);") && b.includes("if(col==='pgTrab')return g0(COL_T,rec,ant);") && b.includes('return g0.apply(this,arguments)};'), 'gravação desviada só para as coleções do controle; o resto do sistema grava como antes');
  /* não mistura com custos, despesas, contas a pagar, folha nem Controladoria */
  assert.ok(!/gravar(Registro)?\(\s*['"](fin|fTitulos|despesas|folhas|ctl|prodFab|producaoSetor|producao)['"]/.test(b) && !/sincronizarDespesa|despesa\s*:/.test(b), 'não grava em custo, despesa nem produção');
  /* cadastro sem valor por grade; o valor é digitado e guardado em cada lançamento */
  const trab = /MODS\.pgTrab=\{[\s\S]*?\nMODS\.pgLanc=/.exec(b); assert.ok(trab, 'cadastro do trabalhador');
  assert.ok(!/k:'(valor|valorGrade|preco)/.test(trab[0]), 'cadastro sem valor por grade');
  assert.ok(b.includes("const tot=l=>ehEmp(l)?r2(n0(l.valorEmp)):r2(n0(l.grades)*n0(l.valorGrade));"), 'total = grades × valor por grade do próprio lançamento (empreita do forno: a parte gravada nela)');
  /* nada é apagado: cancelamento e estorno com motivo; sem excluir nas listas */
  assert.equal((b.match(/semExcluir:true/g) || []).length, 3, 'trabalhadores, lançamentos e pagamentos sem excluir');
  assert.ok(b.includes('window.ACOES_FORM.pgCancelarLanc') && b.includes('window.ACOES_FORM.pgEstornarPag') && b.includes("cancelamento:{em:agora(),por:eu(),motivo:m}") && b.includes("estorno:{em:agora(),por:eu(),motivo:m}"), 'cancelar e estornar guardam quem, quando e o motivo');
  assert.ok(!/\bapagar\(\s*['"](pgLanc|pgPag|pgTrab)/.test(b), 'o controle não apaga registro');
  /* repetição e pagamento acima do saldo pedem confirmação */
  assert.ok(b.includes('já tem lançamento neste dia na') && b.includes('Este pagamento parece repetido') && b.includes("if(!$('#pgExcOk',v).checked)"), 'avisos de repetição e de pagamento acima do saldo');
  /* navegação só pelo JBNAV */
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  /* ligações com o resto do programa (só acrescentam) */
  /* V265 (15/12/2026): o dono mandou reorganizar as abas pelo fluxo da fábrica. Nenhuma tela some: todas as rotas antigas continuam nas abas
     (algumas como subtelas) e as abas de outras funções continuam entrando por PROD_ABAS_EXTRA. */
  {const ab = app.slice(app.indexOf('function abasP(){'), app.indexOf('function comExtrasP(L)'));
   for (const r of ['#/setor-producao', '#/plancar', '#/movProducao', '#/pmaromba', '#/pparadas', '#/psecagem', '#/psecmov', '#/pfornadas', '#/pdesenf', '#/plenha', '#/ppronto', '#/pprontomov', '#/prel', '#/pmes', '#/pcfg'])
    assert.ok(ab.includes("'" + r + "'"), 'aba ou subtela da Produção continua: ' + r);
   assert.ok(ab.includes('const L=comExtrasP([') && ab.includes('ORDEM_ABAS_P') && app.includes("function comExtrasP(L){(window.PROD_ABAS_EXTRA||[]).forEach(a=>{const i=a.antes?L.findIndex(x=>x.r===a.antes):-1;if(i>=0)L.splice(i,0,a);else L.push(a)});return L}"), 'abas de outras funções continuam entrando');}
  /* V156.1 ("não apareceu"): a barra de abas fica desligada nos setores; o controle aparece também no painel e no Lançar */
  assert.ok(b.includes("antes:'#/prel'") && b.includes("window.PROD_LANC_EXTRA.push({k:'pgDia',m:'pgDia'") && b.includes('window.PROD_MES_EXTRA.push(cartaoMesProd)'), 'controle à vista: módulo antes de Relatórios, Lançar e cartão no painel');
  assert.ok(app.includes("].concat(window.PROD_LANC_EXTRA||[]).filter(x=>pode(x.m,'e'));") && app.includes("<div class=\"pp-ind2${mesX?' pp-ind2-x':''}\"><h3 class=\"pp-sub\">No mês · ${esc(fMes(N.m))}</h3>${mes}${mesX}${perdas}</div>"), 'pontos de extensão da Produção (só acrescentam)');
  assert.ok(app.includes("'pgrade','pgDia','pgEmp','pgLanc','pgTrab','pgPag','pgExtrato','pgRel'];   /* V156: Controle por grade é da Produção (V158: pgEmp, empreita do forno) */") && app.includes("'fMeta','fGrade'];   /* V156: Pagamento por grade */"), 'painel do dono: concessão e suspensão da Produção e do Financeiro valem para as telas novas');
  assert.ok(b.includes("window.FIN_ABAS_EXTRA.push({depois:'fOutros',r:'#/fGrade'"), 'módulo no Setor Financeiro');
  /* banco: as duas coleções registradas, com reversão e sem apagar nada
     (o pacote que vai para o Netlify não leva a pasta supabase/: a migração é conferida só no repositório) */
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const mig = join(RAIZ, 'supabase/migrations/20261123003000_seg_controle_grade.sql');
    assert.ok(existsSync(mig) && existsSync(mig.replace('.sql', '.down.sql')), 'migração com reversão');
    const sql = ler('supabase/migrations/20261123003000_seg_controle_grade.sql');
    assert.ok(sql.includes("('prodGradeTrab', 'producao', false, 'dados', true)") && sql.includes("('prodGrade',     'producao', true,  'dados', true)") && sql.includes("when p_raiz = 'prodGrade' and p_item->>'tipo' = 'pag' then 'financeiro'"), 'coleções do módulo Produção; o Financeiro grava só pagamentos');
    assert.ok(!/\b(drop|delete|truncate)\b/i.test(sql.replace(/--.*$/gm, '')), 'a migração só acrescenta');
  }
  if (ci) assert.ok(ci.includes('node scripts/testar-controle-grade.mjs'), 'teste no navegador roda na conferência automática');
});

teste('grade', 'Empreita do forno (V158): valor digitado em cada empreita, divisão que fecha, as duas formas de pagar e a empreita inteira cancelada junto', () => {
  const app = ler('app/jb-gestao.html');
  const b = /<script id="grade-v156">([\s\S]*?)<\/script>/.exec(app)[1];
  /* cada parte é um lançamento comum do controle, na Desenforna, com o valor gravado nela */
  assert.ok(b.includes("const SETOR_EMP='Desenforna';") && b.includes("const ehEmp=l=>!!(l&&l.emp&&typeof l.emp==='object');"), 'empreita é da Desenforna e se reconhece pelo campo emp');
  assert.ok(b.includes("gravarRegistro('pgLanc',{id:x.id,data:Pl.data,trabId:x.trabId,setor:SETOR_EMP,grades:0,valorGrade:0,valorEmp:x.valor,lote:Pl.emp.id,obs:Pl.obs,emp:clone(Pl.emp)},null,true)"), 'grava só no controle, como lançamento do trabalhador');
  assert.ok(!/fornoValor|valorForno|valorPorForno/.test(b), 'sem valor guardado por forno: o valor é digitado em cada empreita');
  /* divisão: partes iguais em centavos (a soma fecha) ou a parte de cada um, que tem que dar o valor da empreita */
  assert.ok(b.includes('const ct=Math.round(total*100),b=Math.floor(ct/n);let r=ct-b*n;'), 'partes iguais em centavos');
  assert.ok(b.includes('if(Math.abs(Q.falta)>=0.005){toast(') && b.includes("const z=Q.ids.filter(id=>!(Q.partes[id]>0));"), 'parte digitada: maior que zero e a soma tem que fechar');
  /* pagamento: cada peão a sua parte, ou tudo para um responsável do grupo (um lançamento só) */
  assert.ok(b.includes("const partes=Q.modo==='resp'?[{id:novoId(),trabId:Q.resp,valor:Q.total}]:membros.map(m=>({id:novoId(),trabId:m.id,valor:m.parte}));"), 'as duas formas de pagar');
  assert.ok(b.includes("if(EMP.modo==='resp'&&Q.ids.length>1&&!Q.resp)"), 'responsável escolhido entre os peões do grupo');
  /* repetição: os mesmos códigos numa nova tentativa; empreita do mesmo forno em dias próximos pede confirmação */
  assert.ok(b.includes('EMP.plano={data:d,emp,obs,partes,feitos:[]};') && b.includes('const falta=Pl.partes.filter(x=>!Pl.feitos.includes(x.id));'), 'nova tentativa não duplica');
  assert.ok(b.includes("'Já existe empreita do '") && b.includes('Math.abs(diasEntre(g.data,d))<=3'), 'aviso de empreita repetida');
  /* nada é apagado: a empreita inteira é cancelada (e reativada) junto, com motivo; a parte não muda sozinha */
  assert.ok(b.includes('window.ACOES_FORM.pgCancelarEmp') && b.includes('window.ACOES_FORM.pgReativarEmp') && b.includes('cancelamento:{em:agora(),por:eu(),motivo:m,empreita:true}'), 'cancelar e reativar a empreita inteira, com motivo');
  assert.ok(b.includes('Este lançamento é parte de uma empreita do forno: para mudar o dia, a pessoa ou o valor, cancele a empreita e lance de novo.'), 'a parte não muda de dia, pessoa ou valor');
  /* à vista: sub-aba, tela Lançar, painel, busca, extrato, recibo, relatórios e comprovante */
  assert.ok(b.includes("pgEmp:{v:PE,e:PE}") && b.includes("const ROTAS=['pgrade','pgDia','pgEmp',") && b.includes("['#/pgEmp','pgEmp','Empreita do forno',['pgEmp']]") && b.includes(" pgEmp:el=>shellProd(el,'pgEmp',telaEmp),"), 'tela registrada com a permissão de quem lança');
  assert.ok(b.includes("window.PROD_LANC_EXTRA.push({k:'pgEmp',m:'pgEmp'") && b.includes("b('#pgEmpB',()=>JBNAV.ir('#/pgEmp'))"), 'no Lançar da Produção e no painel do controle');
  assert.ok(b.includes("['emp','Empreitas do forno']") && b.includes('function docEmp(id)') && b.includes("if(mod==='pgLanc'&&ant&&ehEmp(ant)){verDoc(docEmp(ant.emp.id));return}"), 'relatório e comprovante da empreita');
  assert.ok(b.includes('const jaNoDia=(tid,d,s)=>DATA.pgLanc.filter(l=>!l.cancelamento&&!ehEmp(l)&&'), 'a empreita não conta como grade repetida do dia');
});

teste('boletos', 'V166: Boletos e contas a pagar (linha digitável conferida, boleto repetido bloqueado, prioridades, fila de agendamento) sobre os compromissos do Financeiro, sem coleção nova e sem apagar', () => {
  const app = ler('app/jb-gestao.html');
  for (const id of ['<style id="boletos-v166-css">', '<script id="boletos-v166">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const b = /<script id="boletos-v166">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(app.indexOf('<script id="boletos-v166">') > app.indexOf('<script id="central-pagamentos">'), 'vem depois da Central de Pagamentos, que ele usa');
  /* nenhum cadastro novo: grava só no compromisso do Financeiro (fTitulos) ou no registro de apoio (fMeta) */
  assert.ok(!/Object\.assign\(DATA/.test(b) && !/BUCKET|PARTES/.test(b), 'nenhuma coleção nova');
  const gravacoes = [...b.matchAll(/\bgravar\(\s*'([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.ok(gravacoes.length && gravacoes.every((c) => c === 'fTitulos' || c === 'fMeta'), 'grava só no compromisso ou no registro de apoio: ' + gravacoes.join(','));
  assert.ok(!/\bapagar\(|gravarRegistro\(|bucketPut\(/.test(b), 'não apaga nem cria registros por outro caminho');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  /* leitura da linha digitável pelos dígitos verificadores (módulo 10, módulo 11 e a virada do fator em 22/02/2025) */
  assert.ok(b.includes("const d=11-(s%11);return d===0||d===10||d===11?1:d") && b.includes("return r<=1?0:11-r") && b.includes("somaDias('2025-02-22',f-1000)") && b.includes("somaDias('1997-10-07',f)"), 'dígitos verificadores e fator de vencimento');
  /* boleto repetido: os 44 números do código de barras, contra todos os compromissos não cancelados */
  assert.ok(b.includes('function boletoRepetido(barras,id){') && b.includes('O mesmo boleto não pode entrar duas vezes.'), 'o mesmo boleto não entra duas vezes');
  /* enviar para o agendamento nunca paga: a fila só marca a situação; agendar grava dia e marca da agenda */
  assert.ok(b.includes("fila:{st:'aguardando'") && b.includes("const mud={dataPrevista:d,naAgenda:true,fila:{...f0,st:'agendado'") && !/pagamentos\s*:/.test(b), 'fila e agenda sem pagamento');
  assert.ok(b.includes("'enviou para agendamento'") && b.includes("'agendou o pagamento'") && b.includes("'retirou do agendamento'") && b.includes("'definiu a prioridade'"), 'cada passo fica no histórico');
  /* ligações (só acrescentam): menu do Financeiro, favoritos, gaveta da conta, leitura por foto e painel do dono */
  assert.ok(b.includes("{depois:'fcentral',r:'#/fBoletos',m:'fBoletos'") && b.includes("window.C2_FAV_FIXOS=[...(window.C2_FAV_FIXOS||[]).filter(k=>k!=='#/fBoletos'),'#/fBoletos'];"), 'no menu e nos favoritos do Financeiro');
  assert.ok(app.includes("try{if(window.JB_BOLETO&&JB_BOLETO.completarConf)JB_BOLETO.completarConf(C,L)}catch(e){console.warn('boleto lido',e)}") && app.includes("JB_BOLETO.linhaValida(C.linhaDig)") && app.includes("['linhaDigitavel','codigoBarras'].forEach(k=>{if(ev[k])erros.push(ev[k])})"), 'a leitura por foto passa pela mesma conferência');
  assert.ok((/const ROTAS_FIN=\[([^\]]*)\]/.exec(app) || [, ''])[1].includes("'fBoletos'"), 'painel do dono: a tela nova vale na concessão e suspensão do Financeiro');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-boletos.mjs'), 'teste no navegador roda na conferência automática');
});

teste('caixa-dia', 'V167: Resumo financeiro do dia, fechamento, relatório ao proprietário e pagamentos avulsos: só o que foi pago ou recebido, transferência fora, Controle por grade no caixa sem repetir, nada apagado', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  for (const id of ['<style id="caixa-dia-v167-css">', '<script id="caixa-dia-v167">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const b = /<script id="caixa-dia-v167">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(app.indexOf('<script id="caixa-dia-v167">') > app.indexOf('<script id="boletos-v166">') && app.indexOf('<script id="caixa-dia-v167">') > app.indexOf('<script id="grade-v156">'), 'vem depois dos boletos e do Controle por grade, que ele usa');
  /* grava só o fechamento (coleção do Financeiro) e o avulso como compromisso já pago; nada apagado */
  const grav = [...b.matchAll(/\bgravar\(\s*'([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(grav, ['fin'], 'grava só o registro do fechamento: ' + grav.join(','));
  assert.equal((b.match(/gravarRegistro\(/g) || []).length, 1, 'um caminho só para o pagamento avulso');
  assert.ok(b.includes("gravarRegistro('fTitulos',st,null,true)"), 'o avulso é um compromisso do Financeiro (mesmo caminho do Novo pagamento)');
  assert.ok(!/\bapagar\(|bucketPut\(|Object\.assign\(DATA/.test(b), 'não apaga nem cria coleção');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  /* caixa: os outros módulos entram no movimento sem repetir a chave; o Controle por grade entra como saída realizada */
  assert.ok(app.includes("try{(window.MOV_EXTRA||[]).forEach(f=>{try{(f()||[]).forEach(x=>{if(x&&x.k&&x.data&&!L.some(y=>y.k===x.k))add(x)})}catch(e){console.warn('movimento de outro módulo',e)}})}catch(e){}"), 'ponto de extensão no movimento do caixa');
  assert.ok(b.includes("(DATA.pgPag||[]).filter(p=>p&&!p.estorno&&p.data&&r2(p.valor)>0).map(p=>({k:'pg:'+p.id,") && b.includes("tipo:'Saída'"), 'pagamento do Controle por grade (sem os estornados) é saída do caixa');
  /* números do dia: transferência entre contas próprias não é receita nem despesa */
  assert.ok(b.includes('const transf=doDia.filter(m=>m.transf),real=doDia.filter(m=>!m.transf);') && b.includes("const ent=real.filter(m=>m.tipo==='Entrada'),sai=real.filter(m=>m.tipo==='Saída');"), 'transferência fora das entradas e saídas');
  /* fechamento: um registro por dia, histórico guardado, auditoria */
  assert.ok(b.includes("const id='fech_'+d;") && b.includes("tipo:'fechamento'") && b.includes('versao:((ant&&ant.versao)||0)+1,hist,'), 'um fechamento por dia, com versão e histórico');
  assert.ok(b.includes("logV('fFechamento',id,ant?'refez o fechamento do dia':'fechou o dia'"), 'fechamento na auditoria');
  assert.ok(b.includes("if(!$('#fcE',v).checked||!$('#fcS',v).checked)"), 'conferir entradas e saídas é obrigatório');
  /* relatório ao proprietário: documento da empresa e resumo para o WhatsApp */
  assert.ok(b.includes("exportar(f,'Resumo_financeiro_'+d,R.cols,R.rows,R.titulo,{filtros:diaTxt(d),extras:R.extras,cores:1})") && b.includes("'https://wa.me/?text='+encodeURIComponent(textoRel(d))"), 'relatório no padrão da empresa e envio pelo WhatsApp');
  /* avulso: já pago, extra, quem autorizou; repetido pede confirmação (inclusive contra o Controle por grade) */
  assert.ok(b.includes('pagamentos:[p],enc:{setor,modo:') && b.includes('extra:true') && b.includes('autorizadoPor:au'), 'avulso já pago, com quem autorizou');
  assert.ok(b.includes("if(rep.length&&!q('avDupOk').checked)") && b.includes('O Controle por grade já tem um pagamento de '), 'repetido pede confirmação');
  /* ligações: menu, favoritos, rotas do Financeiro (painel do dono) */
  assert.ok(b.includes("{depois:'fOutros',r:'#/fPagAv',m:'fPagAv'") && b.includes("{depois:'fBoletos',r:'#/fResumo',m:'fResumo'") && b.includes("window.C2_FAV_FIXOS=[...(window.C2_FAV_FIXOS||[]).filter(x=>x!=='#/fResumo'),'#/fResumo'];"), 'no menu e nos favoritos do Financeiro');
  const rotasFin = (/const ROTAS_FIN=\[([^\]]*)\]/.exec(app) || [, ''])[1];
  assert.ok(rotasFin.includes("'fPagAv'") && rotasFin.includes("'fResumo'"), 'painel do dono: as telas novas valem na concessão e suspensão do Financeiro');
  if (ci) assert.ok(ci.includes('node scripts/testar-caixa-dia.mjs'), 'teste no navegador roda na conferência automática');
});

teste('pagamentos-producao', 'V169: Pagamentos da Produção (conferência na Produção, compromisso no Financeiro sem cópia, fila de quem paga, pagamento pelo Controle por grade, lançamento conferido travado, sem duplicar)', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  for (const id of ['<style id="pagamentos-producao-v169-css">', '<script id="pagamentos-producao-v169">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const b = /<script id="pagamentos-producao-v169">([\s\S]*?)<\/script>/.exec(app)[1];
  const pos = (id) => app.indexOf('<script id="' + id + '">');
  assert.ok(pos('pagamentos-producao-v169') > pos('grade-v156') && pos('pagamentos-producao-v169') > pos('boletos-v166') && pos('pagamentos-producao-v169') > pos('central-pagamentos'), 'vem depois do Controle por grade, dos boletos e da Central, que ele usa');
  /* a Produção grava só a conferência no próprio lançamento; o Financeiro não grava na Produção; nada apagado */
  const grav = [...b.matchAll(/\bgravar(?:Registro)?\(\s*'([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.ok(grav.length === 2 && grav.every((c) => c === 'pgLanc'), 'grava só a conferência nos lançamentos (conferir e desfazer): ' + grav.join(','));
  assert.ok(!/\bapagar\(|bucketPut\(|Object\.assign\(DATA/.test(b), 'não apaga nem cria coleção');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  /* sem duplicar: identificador fixo por trabalhador e envio; o que já está conferido não é tocado */
  assert.ok(b.includes("const refDe=(tid,env)=>'pp:'+tid+':'+env;") && b.includes('if(enviado(l)||l.cancelamento)continue;'), 'identificador fixo e conferência que não repete');
  assert.ok(b.includes("const conf={st:'enviado',envio,em,por,obs:opc.obs||'',pagarAte:opc.pagarAte||'',desfeitoEm:'',desfeitoPor:'',motivo:''"), 'quem conferiu, quando e a observação ficam no lançamento');
  /* a ordem do controle (os pagamentos quitam primeiro os mais antigos) */
  assert.ok(b.includes('if(on)doT.slice(0,i+1).forEach(p=>UIC.fora.delete(p.l.id));else doT.slice(i).forEach(p=>UIC.fora.add(p.l.id))'), 'não confere um lançamento deixando um mais antigo para trás');
  /* lançamento conferido travado; desfazer só sem pagamento e sem agendamento */
  assert.ok(b.includes('Este lançamento já foi conferido e enviado ao Financeiro em ') && b.includes("if(x.pagamentos.length){toast('Já há pagamento nesta conferência"), 'conferido não muda; desfazer só sem pagamento');
  /* Financeiro: origem de compromissos, fila aberta pela conferência, pagamento pelo controle */
  assert.ok(b.includes("window.FIN_ORIGENS.push({id:'producao',chave,listar(){") && b.includes("fonte:'producao'") && b.includes("categoria:CAT") && b.includes("const CAT='Pagamentos da Produção'"), 'compromissos de origem da Produção, categoria Pagamentos da Produção');
  assert.ok(b.includes("filaPadrao:{st:'aguardando'") && app.includes("return o.filaPadrao&&!(m.fila&&typeof m.fila==='object')?{...m,fila:o.filaPadrao}:m};"), 'a conferência já entra na fila de quem paga');
  assert.ok(app.includes("if(typeof o.pagarFn==='function')return o.pagarFn(o);") && b.includes('G.abrirPagamento(x.trabId,ORIG_FIN,{valor:'), 'pagar abre o pagamento do Controle por grade (o mesmo recibo e extrato)');
  assert.ok(app.includes("FIN_ORIGENS.forEach(o=>{try{k.push(typeof o.chave==='function'?o.chave():null)}catch(e){k.push(null)}});") && app.includes('if(MEMO_O.k&&MEMO_O.k.length===k.length&&MEMO_O.k.every((x,i)=>x===k[i])'), 'a lista de compromissos se refaz quando a Produção muda');
  assert.ok(app.includes("if(o.fonte==='producao'&&MOD('prod'))return 'prod';") && app.includes("const mods=MODULOS.filter(m=>typeof m.so!=='function'||m.so())"), 'módulo próprio em "A pagar por módulo" (só quando há conferência)');
  assert.ok(app.includes('function abrirPagamento(tid,origem,opc){opc=opc||{};') && app.includes("PC.antesDePagar(id,valor,origem)"), 'o pagamento por grade avisa a parte ainda não conferida');
  /* ligações (só acrescentam): menu e sub-aba, painel do dono */
  assert.ok(b.includes("['#/pgConf','pgConf','Conferir e enviar',['pgConf']]") && b.includes("{depois:'fGrade',r:'#/fProd',m:'fProd'"), 'na Produção e no Financeiro');
  assert.ok(app.includes("'prel','pcfg','pgConf',") && (/const ROTAS_FIN=\[([^\]]*)\]/.exec(app) || [, ''])[1].includes("'fProd'"), 'painel do dono: as telas novas valem na concessão e suspensão da Produção e do Financeiro');
  /* banco: só acrescenta leitura (a Produção vê a fila e a agenda dos pagamentos que conferiu) */
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const mig = join(RAIZ, 'supabase/migrations/20261125160000_seg_pagamentos_producao.sql');
    assert.ok(existsSync(mig) && existsSync(mig.replace('.sql', '.down.sql')), 'migração com reversão');
    const sql = ler('supabase/migrations/20261125160000_seg_pagamentos_producao.sql');
    assert.ok(sql.includes("when coalesce(p_item->>'ref', '') like 'pp:%' then array['producao']") && !/escrita_item/.test(sql.replace(/--.*$/gm, '')), 'só a leitura dos registros de apoio dos pagamentos da produção');
    assert.ok(!/\b(drop|delete|truncate)\b/i.test(sql.replace(/--.*$/gm, '')), 'a migração só acrescenta');
  }
  if (ci) assert.ok(ci.includes('node scripts/testar-pagamentos-producao.mjs'), 'teste no navegador roda na conferência automática');
});

teste('estoque', 'V176: busca do almoxarifado por palavras, valor por embalagem no Combustível e servidor liberando só o estoque integrado', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.ok(app.includes('const JB_BUSCA=(()=>{') && app.includes('window.JB_BUSCA=JB_BUSCA;'), 'busca por palavras compartilhada');
  assert.ok(app.includes('function txtValorProd(pid,curto)') && app.includes('function embPadrao(pid)') && app.includes('async function conferirValorE(pid,vu,un)'), 'valor por embalagem e aviso de valor fora do normal no Combustível');
  assert.ok(app.includes("campo('eiEV','Valor de cada uma (R$)'"), 'campo do valor de cada embalagem');
  assert.ok(/<th>Preço<\/th><th class="num">Valor total<\/th>/.test(app), 'Entradas de produtos com Preço e Valor total (o cartão do celular mostra o total)');
  assert.ok(/NAO_SOMA=[^\n]*por litro/.test(app), 'custo por litro não é somado no rodapé');
  assert.ok(app.includes("o[c.k]=c.xExp?c.xExp(r):c.v?txt(c.v(r)):r[c.k]"), 'exportação da lista sem a linha de embalagens');
  assert.ok(!/location\.hash\s*=(?!=)/.test(app.slice(app.indexOf('function escolherItemAlm('), app.indexOf('window.JB_ESCOLHER_ITEM'))), 'navegação pelo JBNAV');
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const mig = 'supabase/migrations/20261126000000_seg_estoque_integrado_setores.sql';
    assert.ok(existsSync(join(RAIZ, mig)) && existsSync(join(RAIZ, mig.replace('.sql', '.down.sql'))), 'migração com reversão');
    const sql = ler(mig).replace(/--.*$/gm, '');
    assert.ok(!/\b(drop|delete|truncate|insert|update|grant)\b/i.test(sql), 'a migração só recria funções');
    assert.ok(sql.includes("when p_raiz in ('estoqueMov', 'compras', 'consumos') then") && sql.includes("case when p_item->>'setor' = 'combustivel' then array['almox']"), 'o Almoxarifado lê só o que é do Combustível');
    assert.ok(sql.includes("p_item->>'integrado' = 'true' and p_item->>'setor' = 'combustivel'") && sql.includes("coalesce(p_item->>'almItemId', '') <> '' then 'almox'"), 'o Almoxarifado grava só a entrada integrada e o produto do item mestre');
    assert.ok(sql.includes("array['fin', 'barro', 'estoqueMov', 'compras', 'consumos']") && sql.includes("d.dados->>'setor' = 'combustivel'"), 'compartilhados: só os registros do Combustível');
  }
  if (ci) assert.ok(ci.includes('node scripts/testar-estoque-busca.mjs'), 'teste no navegador roda na conferência automática');
});

teste('almox-compra-entrada', 'V193: entrada de produtos que é compra (Estoque / Produtos, Cozinha e Limpeza) grava a mesma entrada da Nova entrada: "Compras de hoje", conta a pagar (boleto) e estoque, sem ajuste em dobro; saldo inicial e sobra continuam sem compra', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  const fn = app.slice(app.indexOf('async function lancarCompraPr('), app.indexOf('/* ajuste montado e gravado com as mesmas regras da tela de Ajustes */'));
  assert.ok(fn.length > 200, 'a função da compra existe');
  assert.ok(app.includes("const MOT_ENT=['Compra','Saldo inicial','Sobra encontrada'") && app.includes('const ehCompraPr=m=>/^\\s*compra/i.test('), 'a janela de entrada começa em Compra e as outras origens continuam');
  assert.ok(app.includes("if(ehCompraPr(mot)){const rc=await lancarCompraPr({v,ls,data,quemT,obs});if(rc===false)return false;"), 'a compra sai pelo caminho próprio e deixa a janela aberta se algo faltar');
  assert.ok(fn.includes('conferirE(d)') && fn.includes("await gravar('almEntradas',rec,null)") && fn.includes('await sincFinEntrada(rec,null,'), 'confere como a Nova entrada, grava a entrada e lança a conta a pagar');
  assert.ok(!fn.includes('novoAjPr(') && !fn.includes("gravar('almAjustes'"), 'a compra não cria ajuste de estoque (nada em dobro)');
  assert.ok(fn.includes('Informe o preço de') && fn.includes('Escolha o fornecedor da compra.'), 'compra sem fornecedor ou sem preço não grava');
  assert.ok(app.includes('id="lpCmp"') && app.includes('function modalNovoFornPr(') && app.includes('data-lpnf'), 'bloco da compra e cadastro rápido de fornecedor');
  assert.ok(app.includes("const comprasDia=d=>DATA.almEntradas.filter(e=>e.data===d&&!e.cancelado)"), '"Compras de hoje" continua lendo as entradas (a compra entra nele)');
  assert.ok(app.includes('const fotoCompraPr=()=>fotoE({anexo:ANX_CP})') && app.includes('id="lpFotoW"') && fn.includes('anexo:ANX_CP||null') && fn.includes('anexo:d.anexo||null') && fn.includes('ANX_CP=null;refrescaPr()'), 'V194: a compra pede a foto do cupom ou da nota (anexar ou tirar foto), como a Nova entrada, e grava na entrada');
  assert.ok(app.includes('data-lpnovo') && app.includes('const novoProd=v=>modalFotoPr({nome:q.trim(),sc,aoCadastrar:') && app.includes("if(b.hasAttribute('data-novo')){novoProd(v);return}"), 'V195: a janela de entrada tem "Cadastrar produto novo", que abre o cadastro por cima sem fechar a entrada');
  const cad = app.slice(app.indexOf('function modalFotoPr('), app.indexOf('function modalFotoPr(') + 30000);
  assert.ok(cad.includes("if(ini.aoCadastrar){U.ultLocal=g('fpLoc')") && cad.includes('ini.aoCadastrar(ITEM(rec.id)||rec,{qtd:qtd>0?qtd:') && cad.includes("if(ie&&ini.aoCadastrar){ini.aoCadastrar(ie,{});v.remove()"), 'V195: aberto de dentro da entrada, o cadastro só cria o produto (sem saldo inicial) e devolve a quantidade e o preço para a linha da entrada');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-compra-entrada.mjs'), 'teste no navegador roda na conferência automática');
});

teste('almox-portas', 'V213: Almoxarifado com duas portas de entrada (Entrada de compra e Entrada sem compra), uma de saída, Histórico numa barra só e aviso de contagem em dobro; telas de estoque, saldo, itens e grupos não mudam', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  const i = app.indexOf('const HIST_ALM=['), f = app.indexOf('window.ALMOX_V213=');
  assert.ok(i > 0 && f > i, 'o bloco V213 existe');
  const b = app.slice(i, f + 200);
  assert.ok(b.includes('function abasV213(') && b.includes('function barraHistAlm(') && b.includes('function dobroSem(') && b.includes('function dobroCompra(') && b.includes('function portasAlm(') && b.includes('function telaSemCompra('), 'funções do V213: abas, barra do Histórico, contagem em dobro, portas e tela sem compra');
  for (const r of ['almEntradas', 'almReqSemana', 'almMov', 'almAjustes']) assert.ok(b.includes(r), 'o Histórico reúne ' + r);
  assert.ok(app.includes('xo.semCompra') && app.includes("toast('Compra se lança na Entrada de compra"), 'a Entrada sem compra não aceita o motivo Compra (compra tem fornecedor e boleto)');
  assert.ok(app.includes("TELAS_V.almSemCompra=naA('almSemCompra',telaSemCompra)"), 'rota própria #/almSemCompra');
  assert.ok(app.includes('function modalLancPr(tipo,pre){') && app.includes("if(ehCompraPr(mot)){const rc=await lancarCompraPr({v,ls,data,quemT,obs});if(rc===false)return false;"), 'o caminho da compra continua como estava (V193)');
  assert.ok(app.includes('id="niM"') && app.includes('Já existe este produto sem marca') && app.includes('Já existe este produto com marca'), 'produto de outra marca vira produto novo e o sistema avisa quando o nome já existe');
  assert.ok(b.includes('Contagem em dobro?') || app.includes('Contagem em dobro?'), 'aviso de contagem em dobro');
  /* nada de mexer em Estoque / Produtos, Cozinha, Limpeza, Saldo em tabela, Itens e Grupos: o bloco só envolve abas e telas de histórico */
  assert.ok(b.includes("['almEntradas','almEntrada','almSaidas','almSaida','almReqSemana','almMov','almAjustes'].forEach(k=>{const t0=TELAS_V[k]"), 'a barra do Histórico envolve só as 7 telas de histórico');
  assert.ok(!/TELAS_V\.(estoque|estoqueCentral|almCozinha|inventario)\s*=/.test(b) && !/TELAS_V\[['"](estoque|almCozinha|almLimpeza|almSaldo|almItens|almGrupos)/.test(b), 'o bloco V213 não troca as telas de estoque, saldo, itens e grupos');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-portas.mjs'), 'teste no navegador roda na conferência automática');
});

teste('almox-foto-produto', 'V216: foto do produto no cadastro do item novo da Entrada de compra e na entrada pela foto da nota (obrigatória só no almoxarifado), e conferência dos indicadores no CI', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  assert.ok(app.includes('const modalNovoItemFoto=(n,f)=>modalNovoItem(n,f,{foto:true});') && app.includes('const comFoto=!!(opc&&opc.foto)'), 'o item novo da Entrada de compra abre com o campo de foto do produto');
  assert.ok(app.includes("if(comFoto&&escCat(st.categoria)==='alm'&&!blobN){toast('Tire a foto do produto"), 'no almoxarifado o item novo não grava sem a foto (Cozinha e Limpeza seguem opcionais)');
  /* V388 (pedido do dono): na compra pela foto da nota basta a notinha; a foto do produto não é pedida ali (ver o grupo consumo-direto) */
  assert.ok(app.includes('prepFoto:prepFotoPr'), 'o preparo da foto é reaproveitado (nada de segundo caminho de upload)');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-indicadores.mjs'), 'o teste dos indicadores roda na conferência automática');
});

teste('almox-foto-grupo', 'V226: todo lançamento do almoxarifado exige a foto do produto (a do cupom/nota segue opcional), a compra soma no estoque na hora, produto igual usa o cadastro que já existe e produto novo nasce dentro do grupo', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  /* a regra: só o almoxarifado exige; Cozinha e Limpeza seguem opcionais (V216) */
  /* V246: a regra continua só do almoxarifado e o cadastro que já tem foto vale; agora vale também a foto que o produto já tem no estoque do Combustível (teste 'almox-foto-ja-existe') */
  assert.ok(app.includes("const itemSemFoto=i=>!!i&&escCat(i.categoria)==='alm'&&!fotoJaExiste(i);") && app.includes('if(i.foto&&i.foto.id)return i.foto;'), 'a regra da foto vale só para o almoxarifado e o cadastro que já tem foto vale');
  /* Entrada de compra digitada: bloqueia sem foto, mostra o botão na linha e envia a foto antes de gravar qualquer registro */
  assert.ok(app.includes('tire a foto do produto. No almoxarifado o produto só entra no estoque com a foto.') && app.includes('data-eprodfoto'), 'a Entrada de compra não confirma sem a foto do produto e mostra o botão da câmera na linha');
  assert.ok(app.includes('Não foi possível guardar a foto do produto. Nada foi gravado. Tente de novo.'), 'se a foto falhar, nada fica lançado pela metade');
  /* Entrada de produtos já cadastrados (com e sem compra) e cadastro por foto */
  assert.ok(app.includes('data-pkfoto') && app.includes("toast('Tire a foto do produto: '+nomeItem(sf)+'."), 'a entrada de produtos já cadastrados pede a foto do produto');
  assert.ok(app.includes("if(itemSemFoto(ie)&&!blob){toast('Tire a foto do produto: no almoxarifado todo material entra no estoque com foto.','erro');return false}"), 'o cadastro por foto de produto que já existe sem foto também pede a foto');
  /* produto igual não duplica; produto novo vai para o grupo */
  assert.ok(app.includes('já estava cadastrado: a entrada usa o cadastro que já existe.'), 'produto igual (mesmo nome, categoria e marca) usa o cadastro que já existe');
  assert.ok(app.includes('function grupoSugerido(nome,cat)') && app.includes('async function grupoIdPara(nome,cat,local)') && app.includes('const gId=await grupoIdPara('), 'produto novo nasce dentro de um grupo (o que existe, ou um criado pelo nome)');
  assert.ok(app.includes('id="niG"') && app.includes('data-lial-k="grupoNovo"') && app.includes('B.grupoIdPara('), 'o grupo aparece no item novo da Entrada de compra e da nota por foto');
  /* o que já existia continua: a exigência da V216 e o formulário clássico de ajustes */
  assert.ok(app.includes("if(comFoto&&escCat(st.categoria)==='alm'&&!blobN){toast('Tire a foto do produto"), 'a regra da V216 do item novo foi mantida');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-foto-grupo-v226.mjs'), 'o teste da V226 roda na conferência automática');
});

teste('almox-foto-ja-existe', 'V246: a entrada do almoxarifado não pede de novo a foto que o produto já tem (no cadastro do item ou no estoque do Combustível); sem foto em lugar nenhum continua pedindo; só leitura, nada é gravado', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('function fotoJaExiste(i){'), f = app.indexOf('const itemSemFoto=', i);
  assert.ok(i > 0 && f > i, 'a função existe antes da regra');
  const trecho = app.slice(i, f);
  assert.ok(!/\bgravar|gravarRegistro|registrarLog|DATA\.[A-Za-z]+\s*=[^=]|\.push\(|\.splice\(/.test(trecho), 'a busca só lê: não grava, não muda nem acrescenta nada');
  const mk = (DATA) => new Function('DATA', trecho + ';return fotoJaExiste;')(DATA);
  const F = (id) => ({ id, nome: 'produto.jpg' });
  const item = { id: 'i1', nome: 'Desengripante', categoria: 'Combustíveis e lubrificantes', produtoSetorId: 'p1' };
  /* 1. foto do próprio cadastro: vale e tem preferência */
  assert.equal(mk({})({ ...item, foto: F('cad') }).id, 'cad');
  /* 2. sem foto no cadastro, mas a entrada do Combustível tem: usa a mais recente */
  const D = { produtos: [{ id: 'p1', almItemId: 'i1' }],
    estoqueMov: [ { tipo: 'Entrada', produtoId: 'p1', foto: F('velha'), data: '2026-11-25', hora: '08:00' },
                  { tipo: 'Entrada', produtoId: 'p1', foto: F('nova'), data: '2026-12-08', hora: '09:30' },
                  { tipo: 'Entrada', produtoId: 'p1', foto: null, data: '2026-12-09', hora: '10:00' },
                  { tipo: 'Saída', produtoId: 'p1', foto: F('saida'), data: '2026-12-09', hora: '11:00' },
                  { tipo: 'Entrada', produtoId: 'outro', foto: F('de-outro'), data: '2026-12-09', hora: '12:00' } ],
    alm: [] };
  assert.equal(mk(D)(item).id, 'nova', 'usa a foto mais recente da entrada do mesmo produto, ignora saída, entrada sem foto e produto de outro item');
  /* 3. ligação só pelo produto (item sem produtoSetorId, produto aponta para o item) */
  assert.equal(mk(D)({ id: 'i1', nome: 'Desengripante', categoria: 'Peças e manutenção' }).id, 'nova');
  /* 4. entrada do Combustível guardou o item de origem */
  assert.equal(mk({ estoqueMov: [{ tipo: 'Entrada', produtoId: 'x', origemAlmItem: 'i9', foto: F('origem'), data: '2026-12-01' }] })({ id: 'i9' }).id, 'origem');
  /* 5. ajuste feito pelo Almoxarifado para o Combustível */
  assert.equal(mk({ alm: [{ jbt: 'ajuste', itemId: 'i2', foto: F('aj'), data: '2026-12-02', hora: '07:00' }, { jbt: 'ajuste', itemId: 'i3', foto: F('outro-item') }] })({ id: 'i2' }).id, 'aj');
  /* 6. sem foto em lugar nenhum: continua sem (a entrada segue pedindo a foto) */
  assert.equal(mk({ produtos: [], estoqueMov: [{ tipo: 'Entrada', produtoId: 'p9', data: '2026-12-01' }], alm: [{ jbt: 'ajuste', itemId: 'i5' }] })({ id: 'i5', produtoSetorId: 'p9' }), null);
  assert.equal(mk({})(null), null);
  /* dados incompletos não derrubam a tela */
  assert.equal(mk({ estoqueMov: [null, {}, { tipo: 'Entrada' }], alm: [null, {}], produtos: [null] })({ id: 'i7' }), null);
  /* as telas usam a mesma busca: regra do almoxarifado, miniatura e a entrada pela foto da nota */
  assert.ok(app.includes("const fotoItemUrl=i=>{const fm=fotoJaExiste(i);"), 'a miniatura mostra a foto que existe');
  assert.ok(app.includes('window.ALMOX_V52={fotoJaExiste,'), 'as outras telas usam a mesma busca');
  /* Cozinha e Limpeza seguem opcionais e a mensagem de quem realmente não tem foto não mudou */
  assert.ok(app.includes("const itemSemFoto=i=>!!i&&escCat(i.categoria)==='alm'&&!fotoJaExiste(i);") && app.includes('tire a foto do produto. No almoxarifado o produto só entra no estoque com a foto.'), 'Cozinha e Limpeza opcionais; mensagem igual para quem não tem foto');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-foto-ja-existe-v246.mjs'), 'o teste no navegador da V246 roda na conferência automática');
});

teste('almox-fita-valor', 'V247: produto cujo valor é só o de referência (sem compra com preço) ganha "Corrigir valor" na ficha; a janela já traz o valor de hoje; o preço novo vale e a fonte antiga sai; sem valor e com compra seguem como antes', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('const valorSoRefI=i=>') && app.includes('return !(e.eqc>0)&&+e.ref>0'), 'a regra do valor só de referência existe (sem compra com preço)');
  assert.ok(app.includes("const semValorI=i=>{if(!i)return false;const xc=cmbInfo(i);if(xc&&xc.cm>0)return false;const e=estI(i.id);return !(e.eqc>0)&&!(+e.ref>0)};"), 'a regra de "sem valor" não mudou');
  assert.ok(app.includes('Corrigir valor</button>') && app.includes("(soRef?' (referência)':'')"), 'a ficha tem o botão e o aviso de referência');
  assert.ok(app.includes("it&&valorSoRefI(it)?+it.custoRef:''") && app.includes("'Corrigir o valor · '"), 'a janela do valor já vem com o valor de hoje');
  assert.ok(app.includes("if(i.custoRefFonte)st.custoRefFonte='Valor informado no estoque em '+fData(hoje());"), 'o preço novo troca a fonte antiga');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-fita-valor-v247.mjs'), 'o teste no navegador da V247 roda na conferência automática');
});

teste('almox-funcionarios', 'V229: cadastro próprio de Funcionários do almoxarifado (nada vem do Setor Pessoal); a saída de EPI digita o nome, o nome ou o sobrenome e vai direto para a ficha da pessoa; material comum pode ou não ter pessoa; entrega antiga com funcionário do Pessoal continua aparecendo', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : '';
  /* coleção própria do almoxarifado, sem migração: só o registro do tipo no front-end */
  assert.ok(app.includes("almFuncionarios:[CA,'func']") && app.includes('almFuncionarios:{v:AV,e:AE},almFicha:{v:AV,e:[]}') && app.includes("'almFuncionarios','almFicha','almGrupos','almProdutos'];"), 'coleção, permissão e rotas do cadastro de funcionários e da ficha');
  assert.ok(app.includes("{r:'#/almFuncionarios',m:'almFuncionarios',ic:'pessoas',l:'Funcionários',at:['almFuncionarios','almFicha']}") && app.includes('almFicha:telaFichaFunc'), 'aba Funcionários no menu do almoxarifado e a tela da ficha');
  /* nada puxado do Setor Pessoal: a lista de entrega e a busca por nome saem só do cadastro do almoxarifado */
  assert.ok(app.includes('const funcsPr=()=>pessoasAtivas().map(x=>String(x.nome).trim());') && app.includes("const funcPorNome=n=>{const r=resolverPessoa(n);return r.tipo==='achou'?r.p:null};"), 'o nome digitado na saída só procura no cadastro do almoxarifado');
  assert.ok(!/const optsFuncAlm=\(\)=>typeof optsAtivos/.test(app) && app.includes('const optsFuncAlm=incl=>{const o=pessoasAtivas()'), 'a lista de funcionário do EPI e do empréstimo não é mais a do Pessoal');
  /* entrega antiga com funcionário do Pessoal continua mostrando o nome */
  assert.ok(app.includes('const nomeF=id=>{const f=F(id)||pessoaAlmDe(id);return f?f.nome:(id?\'(removido)\':\'\')};') && app.includes("(do Pessoal)"), 'o nome de quem recebeu aparece pelo cadastro novo e pelo antigo');
  /* a busca: nome inteiro, parte do nome ou sobrenome; vários pedem escolha; nome completo novo vira cadastro só no EPI */
  assert.ok(app.includes('function resolverPessoa(txt){') && app.includes("if(cand.length>1)return{tipo:'varios',lista:cand};") && app.includes("if(ws.length>=2)return{tipo:'novo',nome:nomePessoaAlm(t)};"), 'busca por nome, parte do nome ou sobrenome; mais de uma pessoa pede escolha; nome completo novo');
  assert.ok(app.includes("if(epis.length&&!fp&&rp.tipo!=='novo'){toast('EPI vai para a ficha do funcionário: digite o nome ou o sobrenome") && app.includes('fp=await cadastrarPessoaAlm(rp.nome);pessoaNova=true;'), 'EPI sem pessoa não passa e o nome completo novo é cadastrado na hora');
  assert.ok(app.includes("funcId:String(d.funcId||'')") && app.includes('funcId:fp?fp.id:\'\''), 'a requisição de material guarda quem retirou quando a pessoa está no cadastro');
  /* a ficha e a Ficha de EPI para assinar */
  assert.ok(app.includes('function telaFichaFunc(el){') && app.includes('function eventosPessoa(x){') && app.includes('“Lançado por” é quem fez o lançamento no sistema.'), 'ficha do funcionário com EPIs, ferramentas e requisições; “lançado por” fica separado de quem recebeu');
  assert.ok(app.includes('function pessoaEpi(id){') && app.includes('window.ALM_FICHA_EPI={abrir:id=>'), 'a Ficha de EPI para assinar abre também para o cadastro do almoxarifado');
  assert.ok(app.includes("if(mod==='almFuncionarios'){const n=usosPessoa(rec.id);if(n)return{bloq:"), 'quem já tem lançamento não se exclui: fica Inativo');
  /* o que já existia continua: a entrega de EPI no formulário clássico e o empréstimo */
  assert.ok(app.includes("MODS.almEpis={") && app.includes("MODS.almEmprestimos={"), 'os formulários clássicos de EPI e de empréstimo seguem');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-funcionarios-v229.mjs'), 'o teste da V229 roda na conferência automática');
});

teste('acesso-teste-motorista', 'V191: link de teste do motorista: função própria (não toca o jb-auth), só conta de motorista, código só como hash, sem segredo no repositório', () => {
  const mot = ler('nuvem/motorista.html');
  assert.ok(mot.includes("'/functions/v1/jb-teste/'") && mot.includes('[#&]teste=') && mot.includes('id="faixa-teste"') && mot.includes("sessionStorage.setItem(K_TESTE, '1')"), 'a página lê o link, mostra a faixa MODO TESTE e guarda a marca só na aba');
  assert.ok(mot.includes("history.replaceState(null, '', location.pathname)") && mot.includes('sessionStorage.removeItem(K_TESTE)'), 'o código some do endereço e a marca some ao sair');
  /* o pacote que o Netlify recebe pode não trazer supabase/: a parte do servidor só é conferida quando os arquivos estão aqui */
  const fnA = 'supabase/functions/jb-teste/index.ts', migA = 'supabase/migrations/20261207180000_acesso_teste_motorista.sql', downA = 'supabase/migrations/20261207180000_acesso_teste_motorista.down.sql';
  if (!existsSync(join(RAIZ, fnA)) || !existsSync(join(RAIZ, migA)) || !existsSync(join(RAIZ, downA))) { console.log('  – [acesso-teste-motorista] servidor pulado: este pacote não tem supabase/'); return; }
  const fn = ler(fnA), mig = ler(migA), down = ler(downA);
  if (existsSync(join(RAIZ, 'supabase/functions/jb-auth/index.ts'))) assert.ok(!ler('supabase/functions/jb-auth/index.ts').includes('jb_srv_teste_'), 'o login de todo mundo (jb-auth) não foi tocado');
  assert.ok(fn.includes('jb_srv_teste_usar') && fn.includes('sha256Hex(codigo)') && fn.includes('CODIGO_RE.test(codigo)'), 'a função confere o código pelo hash, com formato fixo');
  assert.ok(!/eyJ[A-Za-z0-9_-]{20,}|service_role\s*[:=]\s*["'][^"']{20,}|sb_secret_/.test(fn + mig), 'nenhum segredo no repositório público');
  assert.ok(mig.includes('p.admin then raise exception') && mig.includes('p.admin or not p.ativo or p.bloqueado'), 'conta de administrador, inativa ou bloqueada nunca tem link de teste');
  assert.ok(mig.includes('revoke all on seg.acesso_teste') && mig.includes('enable row level security') && !/grant\s+execute[^;]*\bto\s+(anon|authenticated)/i.test(mig), 'tabela fechada e funções só para a chave de serviço');
  assert.ok(mig.includes("encode(extensions.digest(v_cod, 'sha256'), 'hex')"), 'no banco fica só o hash do código');
  assert.ok(down.includes('drop table if exists seg.acesso_teste'), 'reversão pronta');
});

teste('despesas-entrega', 'V177: Despesas de Entrega (Combustível): coleções próprias, motorista só pela página dele, classificação automática, um compromisso por lançamento, nada apagado', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js'), mot = ler('nuvem/motorista.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  for (const id of ['<style id="despesas-entrega-v177-css">', '<script id="despesas-entrega-v177">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const b = /<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(app.indexOf('<script id="despesas-entrega-v177">') > app.indexOf('<script id="pagamentos-producao-v169">'), 'vem depois do Financeiro e da Central, que ele usa');
  assert.ok(b.includes("const COL='despEnt',COLC='despEntCad';") && b.includes("Object.assign(BUCKET,{[COL]:'mes'});Object.assign(PARTES,{[COL]:8});"), 'coleções próprias, por mês, em 8 partes (igual ao banco)');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(b.includes("if(col===COL||col===COLC){const e=new Error('despesas de entrega')"), 'nada é apagado (cancelar ou inativar)');
  /* só grava nas próprias coleções e nos compromissos do Financeiro */
  const grav = [...new Set([...b.matchAll(/\bgravar(?:Registro)?\(\s*('?[A-Za-z]+'?)/g)].map((m) => m[1]))].sort().join(',');
  assert.equal(grav, "'fTitulos',COL,COLC", 'grava só em despEnt, despEntCad e nos compromissos do Financeiro: ' + grav);
  /* classificação automática e sem criar categoria */
  assert.ok(b.includes("combustivel:{destino:'entregas',categoria:'Combustível para entrega'},arla:{destino:'entregas',categoria:'Combustível para entrega'}") && b.includes("pedagio:{destino:'gerais',categoria:''},hospedagem:{destino:'gerais',categoria:''}"), 'combustível e Arla → Despesas com entregas; o que não tem categoria fica pendente');
  assert.ok(b.includes("const cat=catDe(d);if(!catExiste(cat))return{ok:false,motivo:'categoria',cat};") && !/categorias\.push|fCfg'/.test(b), 'categoria que não existe vira pendência: o módulo não cria categoria');
  /* um compromisso por lançamento, com código fixo */
  assert.ok(b.includes("const finIdDe=d=>(d.fin&&d.fin.id)||('ft_'+d.id);") && b.includes("const id=finIdDe(d),ja=titDe(id);") && b.includes('despEntId:d.id'), 'compromisso ft_<lançamento>: reenviar não duplica');
  assert.ok(b.includes("const vaiProFin=d=>d.st==='aprovado'&&d.origem!=='adiantamento';") && b.includes("pagamentos:[],condicaoT:'A prazo'"), 'só o que está valendo vai ao Financeiro; pago com adiantamento não vira outra conta');
  assert.ok(app.includes("&&!t.despEntId&&!t.despEntAdiant;") && app.includes("DE.controladoria(m,CAT_FIN)"), 'Controladoria conta a despesa uma vez só e o adiantamento não é despesa');
  assert.ok(app.includes("['#/despEnt','frota','Despesas de entrega',['despEnt','deLanc','deViag','deRel','deCfg'],'despEnt'"), 'no menu do Setor de Combustível');
  /* motorista: página própria, sessão só na aba, tudo pelas funções do servidor */
  assert.ok(nv.includes("sb.rpc('jb_mot_sou')") && nv.includes("sessionStorage.setItem('jb_mot_passagem'") && nv.includes("window.location.href = 'motorista.html'"), 'login de motorista vai direto para a página do motorista');
  for (const f of ['jb_mot_eu', 'jb_mot_lista', 'jb_mot_lancar', 'jb_mot_corrigir', 'jb_mot_pedir_correcao', 'jb_mot_viagem']) assert.ok(mot.includes("'" + f + "'"), 'a página do motorista usa ' + f);
  assert.ok(!/\.from\('docs'\)|jb_gravar|jb_atualizar|jb_apagar/.test(mot), 'a página do motorista não lê nem grava direto no banco');
  assert.ok(!/localStorage\.setItem\([^)]*(token|sess)/i.test(mot) && mot.includes("persistSession: false"), 'sessão do motorista só na aba');
  assert.ok(mot.includes("novoId('de_')") && mot.includes('capture="environment"') && mot.includes('comprimir(file, 1600, 0.82)'), 'código único do lançamento, câmera e foto reduzida');
  assert.match(ler('nuvem/_headers'), /\/motorista\.html\n  Cache-Control: no-cache/);
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const nomes = ['20261125230000_desp_entrega', '20261125233000_desp_entrega_politicas_rapidas', '20261125234000_desp_entrega_execucao', '20261125235000_desp_entrega_resumo', '20261126001000_desp_entrega_regras'];
    for (const n of nomes) assert.ok(existsSync(join(RAIZ, 'supabase/migrations/' + n + '.sql')) && existsSync(join(RAIZ, 'supabase/migrations/' + n + '.down.sql')), n + ': migração com reversão');
    const sql = ler('supabase/migrations/20261125230000_desp_entrega.sql'), limpo = sql.replace(/--.*$/gm, '');
    assert.ok(sql.includes("('despEnt', 'compras', true, 'dados', true)") && sql.includes('create policy docs_motorista_nao_le on public.docs as restrictive') && sql.includes('create trigger docs_aa_motorista_nao_grava')
      && sql.includes('create policy jb_anexos_motorista on storage.objects as restrictive') && sql.includes('docs_desp_proteger_iu'), 'coleções, motorista sem leitura nem gravação direta, fotos só as dele, proteção dos lançamentos');
    assert.ok(!/\b(drop|truncate|alter)\b|\bdelete\s+from\b/i.test(limpo), 'a migração principal só acrescenta');
    assert.ok(/h := h \* 31 \+ ascii\(substr\(p, i, 1\)\)/.test(sql) && sql.includes("(seg.desp_hash(p_id) % 8)"), 'mesma divisão por mês e parte do programa');
    assert.ok(existsSync(join(RAIZ, 'scripts/testar-desp-banco.sql')), 'teste das regras do banco');
  }
  if (ci) assert.ok(ci.includes('node scripts/testar-despesas-entrega.mjs'), 'teste no navegador roda na conferência automática');
});

teste('entrega-lancamento-v348', 'V348: Despesas de entrega com a cara do Combustível e o lançamento na janela do Novo abastecimento: motorista digitado com o nome no padrão, descarrego e diárias, janela que rola no celular', () => {
  const app = ler('app/jb-gestao.html'), mot = ler('nuvem/motorista.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const b = /<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1];
  /* a janela padrão do sistema, com o mesmo registro de despEnt */
  assert.ok(b.includes("MODS.deDesp={titulo:'Despesas de entrega',sing:'despesa de entrega'") && b.includes("JBNAV.ir('#/deDesp/novo')") && !b.includes("modalX('Lançar despesa de entrega"), 'o lançamento abre na janela do Novo abastecimento');
  assert.ok(b.includes("let n=await novoItem(rec,'lançou no escritório');") && b.includes("st:'aprovado',origemLanc:'escritorio'"), 'grava um registro só, que já entra valendo (V354)');
  /* motorista digitado, não lista; nome no padrão; nome novo entra no cadastro sem login */
  assert.ok(b.includes("{k:'motoristaNome',l:r=>terc(r)?'Quem recebeu o combustível':'Motorista',t:'txt',req:r=>!eComb(r)||terc(r)") && b.includes('async function garantirMot(nome,veiculoId)') && b.includes('const nomePadrao=n=>'), 'motorista digitado, com o nome no padrão');
  assert.ok(!/userId/.test(b.slice(b.indexOf('async function garantirMot('), b.indexOf('/* lista que aparece embaixo'))), 'motorista criado pelo lançamento não ganha acesso ao sistema');
  /* tipos novos: gasto da entrega, na linha dos fretes */
  assert.ok(b.includes("['descarrego','Descarrego','deDescarga'],['diaria','Diária do motorista','deDiaria']") && b.includes("descarrego:{destino:'gerais',categoria:'Fretes'},diaria:{destino:'gerais',categoria:'Fretes'}"), 'descarrego e diária do motorista');
  assert.ok(b.includes("const totL=st=>eDia(st)?") && b.includes("d.origem==='motorista'||d.tipoDesp==='diaria'?(m.nome||'Motorista')"), 'diária: quantidade x valor, a pagar ao motorista');
  assert.ok(mot.includes("{ k: 'diaria', l: 'Diária do motorista', escritorio: true }") && (mot.match(/!(t|x)\.escritorio/g) || []).length === 2, 'no celular o motorista vê os tipos novos, mas não escolhe');
  /* a janela pequena rola por dentro (o defeito da foto) e o campo de data do iPhone não passa da borda */
  assert.ok(/\.fi-modal\{max-height:calc\(100vh - 20px\);max-height:calc\(100dvh - 20px\);overflow-y:auto/.test(app) && app.includes('@supports (-webkit-touch-callout:none)'), 'janelas rolam no celular');
  assert.ok(app.includes("c.classList.add('de-tela');"), 'casca normal do Setor de Combustível');
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/entrega-lancamento-v348.md')), 'nota da versão');
  if (ci) assert.ok(ci.includes('node scripts/testar-entrega-lancamento-v348.mjs'), 'teste no navegador roda na conferência automática');
});

teste('combustivel-entrega-v349', 'V349: o combustível da entrega é um lançamento só, que aparece em Despesas de entrega e na Despesa com combustível; nada copiado, nada em dobro no Financeiro nem na Controladoria', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const b = /<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1];
  /* as linhas de fora só leem; a Controladoria, as viagens e a conferência não usam elas */
  const ext = b.slice(b.indexOf('function EXT(){'), b.indexOf('const ordD='));
  assert.ok(ext.length > 500 && !/gravar\w*\(|salvarItem\(|novoItem\(|apagar\(/.test(ext), 'as linhas do Financeiro e da bomba são só leitura');
  assert.ok(ext.includes('t.cancelado||t.despEntId||t.despEntAdiant||t.categoria!==CAT_ENT'), 'cancelado, o que nasceu aqui, adiantamento e terceiros não entram (nada aparece em dobro)');
  assert.ok(ext.includes('!titDe(finIdDe(d))'), 'na Despesa com combustível, o que tem compromisso aparece por ele; o que não tem, pelo lançamento');
  const ctl = b.slice(b.indexOf('function controladoria(m,CAT){'), b.indexOf('/* ---------- 17.'));
  assert.ok(ctl.includes('DATA.deLanc.filter(') && !/TUDO\(|EXT\(/.test(ctl), 'Controladoria só com os lançamentos daqui');
  assert.ok(!/TUDO\(|EXT\(/.test(b.slice(b.indexOf('function contasViagem(v){'), b.indexOf('/* ---------- 7b.'))), 'custo da viagem só com os lançamentos daqui');
  assert.ok(app.includes('...window.dcDespEntV349(),...(window.dcBombaV254?'), 'a Despesa com combustível lê as despesas de entrega');
  /* uma janela só; terceiros não viram despesa de entrega; pago na hora nasce pago */
  assert.ok(app.includes("D.lancarEscritorio({tipoDesp:'combustivel',_comb:1});return}"), 'o botão do Combustível abre a janela da entrega');
  assert.ok(b.includes('if(terc(st))return gravarTerc(st,g0);') && b.includes('categoria:CAT_TER'), 'terceiros ficam só no Financeiro');
  assert.ok(b.includes("pagoD(d)?{condicaoT:'À vista (já pago)',contaId:d.contaId||CX}:{condicaoT:'A prazo'}"), 'pago na hora nasce pago');
  assert.ok(b.includes('if(o&&o.pagamentos.length&&!pagAuto(t,o))') && b.includes('!(o&&o.s&&(o.s.banco||[]).length)'), 'pagamento conferido no banco continua travado');
  assert.ok(app.includes("if(rec.despEntId&&!rec.cancelado)return {bloq:"), 'o compromisso da despesa não é excluído sozinho');
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/combustivel-entrega-v349.md')), 'nota da versão');
  if (ci) assert.ok(ci.includes('node scripts/testar-combustivel-entrega-v349.mjs'), 'teste no navegador roda na conferência automática');
});

teste('entrega-sem-paletes-v353', 'V353: os paletes saem de Despesas de entrega (ficam só no Setor de Paletes) e, no celular, os filtros ficam recolhidos num botão', () => {
  const app = ler('app/jb-gestao.html'), mot = ler('nuvem/motorista.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const semNota = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
  const b = semNota(/<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1]);
  assert.ok(!/palete/i.test(b), 'nenhum campo, aviso, indicador ou relatório da entrega fala de paletes');
  assert.ok(!/palete/i.test(semNota(mot)), 'o aplicativo do motorista não pergunta de paletes');
  assert.ok(b.includes('carga={semCarga:false,tijolos:tij}') && mot.includes('p.carga = { semCarga: false, tijolos: tij };'), 'os tijolos continuam');
  assert.ok(/<script id="[^"]*">[\s\S]*Só com atraso/.test(app) && app.includes('Paletes com clientes'), 'o Setor de Paletes continua igual');
  /* banco: aceita o aplicativo antigo (ignora os paletes), só acrescenta e tem volta */
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {   // o pacote que vai para o Netlify não leva a pasta supabase/
  const up = ler('supabase/migrations/20261228190000_desp_entrega_sem_paletes.sql'), corpo = up.replace(/^\s*--.*$/gm, '').replace(/ -- .*$/gm, '');
  assert.ok(!/palete/i.test(corpo) && !/\b(drop|delete|truncate)\b/i.test(corpo) && /create or replace function seg\.desp_carga/.test(corpo) && /create or replace function public\.jb_mot_viagem/.test(corpo), 'a regra do banco não pede paletes e não apaga nada');
  assert.ok(/paletesVolta/.test(ler('supabase/migrations/20261228190000_desp_entrega_sem_paletes.down.sql')), 'a reversão devolve a regra anterior');
  }
  /* filtros recolhidos: só no celular, com contador, o que está ligado à vista e um toque para tirar */
  assert.ok(b.includes("ligarFiltros(c,re);ligarFab(c,re);") && (b.match(/class="de-q"/g) || []).length === 2 && b.includes('aria-expanded="${!!FAB[k]}"'), 'pesquisa e botão Filtros em Lançamentos, Relatórios e Viagens');
  const css = app.slice(app.indexOf('/* V353: filtros recolhidos no celular */'), app.indexOf('.de-tela .de-tot span,.de-tela .de-dados span,'));
  assert.ok(css.includes('.de-fbt{display:none}.de-ativos{display:none}\n@media screen and (max-width:900px){'), 'no computador a barra continua a mesma');
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/entrega-sem-paletes-v353.md')), 'nota da versão');
  if (ci) assert.ok(ci.includes('node scripts/testar-entrega-filtros-v353.mjs'), 'teste no navegador roda na conferência automática');
});

teste('sem-aprovacao-v354', 'V354: Despesas de entrega sem aprovação: lançou, está lançado; o motorista diz como foi pago; quem não tem o Financeiro grava o compromisso pelo banco; preço do litro no lugar do total é recusado', () => {
  const app = ler('app/jb-gestao.html'), mot = ler('nuvem/motorista.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const b = /<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1];
  /* nada de aprovar nem conferir, nas telas do escritório e no celular */
  assert.ok(!/data-ap=|'de-ap'|'Aprovar'|Aguardando conferência|Quem confere|Para conferir|k:'conferir'/.test(b), 'sem Aprovar, sem conferência, sem "Quem confere"');
  assert.ok(!/Aguardando conferência|O escritório vai conferir|Não sei|Aprovad/.test(mot), 'celular do motorista sem conferência e sem "Não sei"');
  assert.ok(mot.includes("['conta', 'Ficou na conta: a empresa paga depois']") && mot.includes("if (!quemPagou()) e.origem = 'Diga quem pagou.'"), 'o motorista diz como foi pago');
  /* escritório: já vem pago; cada um corrige e cancela o que lançou */
  assert.ok(b.includes("origem:'empresa',forma:'Dinheiro',pago:'sim',contaId:CX") && b.includes("if(ehAdmin()||ehDono(d))return true;"), 'já vem pago; quem lançou corrige e cancela o próprio');
  assert.ok(b.includes("rpc('jb_desp_ao_financeiro'") && b.includes(' if(semFin()){const r=await finBanco(d.id);'), 'sem o Financeiro, o compromisso é gravado pelo banco');
  /* preço do litro digitado no lugar do total */
  assert.ok((b.match(/msgLitro\(/g) || []).length >= 2 && mot.includes('é o preço do litro? Digite o total que foi pago.'), 'R$ 6,99 para 228,9 litros não passa');
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const sql = ler('supabase/migrations/20261229010000_desp_sem_aprovacao.sql'), limpo = sql.replace(/--.*$/gm, '');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261229010000_desp_sem_aprovacao.down.sql')), 'migração com reversão');
    assert.ok(!/\b(drop|truncate|alter)\b|\bdelete\s+from\b/i.test(limpo), 'a migração só acrescenta e substitui funções');
    assert.ok(sql.includes("'st', 'aprovado', 'origemLanc', 'motorista'") && sql.includes('revoke all on function public.jb_desp_ao_financeiro(jsonb) from public, anon;') && sql.includes("seg.pode('compras', 'criar')"), 'o celular já lança valendo; a função do escritório pede login e permissão');
  }
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/sem-aprovacao-v354.md')), 'nota da versão');
  if (ci) assert.ok(ci.includes('node scripts/testar-sem-aprovacao-v354.mjs'), 'teste no navegador roda na conferência automática');
});

teste('despesa-data-no-comeco-v359', 'V359: na janela da despesa de entrega a Data vem no começo, logo depois de "O que foi?"', () => {
  const app = ler('app/jb-gestao.html'), i = app.indexOf("MODS.deDesp={titulo:'Despesas de entrega'"), b = app.slice(i, app.indexOf(' cols:[', i));
  const ks = [...b.matchAll(/\n  \{k:'([A-Za-z_]+)'/g)].map((x) => x[1]);
  assert.equal(ks.slice(0, 2).join(' '), 'tipoDesp data', 'ordem dos campos: ' + ks.slice(0, 4).join(' '));
  assert.equal(ks.filter((k) => k === 'data').length, 1, 'um campo Data só');
});

teste('combustivel-total-v355', 'V355: acesso total no Combustível só para quem está com "Tudo": o resto do Financeiro, os logins e a lista de quem corrige seguem fechados', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const b = /<script id="despesas-entrega-v177">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(app.includes("const podeReg=(mod,r)=>pode(mod,'e')||(mod==='fTitulos'&&!!r&&!!window.combLibV355&&window.combLibV355(r));"), 'a permissão é por lançamento');
  assert.ok(app.includes("const roBase=!(novo?pode(mod,'e'):podeReg(mod,ant))") && app.includes(' return podeReg(mod,r)&&!vinc&&!M.imutavel'), 'formulário e comprovante usam a mesma regra');
  assert.ok(b.includes("const setorTotal=()=>!!APP.uid&&pode('deLanc','e')&&meuEsc()==='tudo';") && b.includes('window.combLibV355=t=>ehTitComb(t)&&!t.cancelado&&setorTotal();'), 'só quem está com Tudo');
  assert.ok(b.includes("const CFG_SETOR=['mapa','catAdiant','regras'];") && b.includes("if(!ehAdmin()){toast('Só o administrador cria o login do motorista.','erro');return}"), 'quem corrige e os logins são do administrador');
  assert.ok(b.includes("const semFin=()=>!!API()&&!pode('fTitulos','e');"), 'quem não tem o Financeiro continua gravando o compromisso pelo banco');
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const sql = ler('supabase/migrations/20261229120000_seg_combustivel_acesso_total.sql'), limpo = sql.replace(/--.*$/gm, '');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261229120000_seg_combustivel_acesso_total.down.sql')), 'migração com reversão');
    assert.ok(!/\b(drop|truncate|alter)\b|\bdelete\s+from\b/i.test(limpo), 'a migração só acrescenta e substitui funções');
    assert.ok(sql.includes('(not ea or seg.fin_comb(va)) and (not eb or seg.fin_comb(vb))') && sql.includes("seg.pode('compras', v_op) and seg.comb_total()"), 'antes e depois o lançamento é do Combustível');
  }
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/combustivel-acesso-total-v355.md')) && ci.includes('node scripts/testar-combustivel-total-v355.mjs'), 'nota da versão e teste na conferência automática');
});

teste('almoco', 'Controle de refeições da Cozinha (V160 almoço; V162 café, almoço e janta): telas só da Cozinha, desconto na folha do Pessoal, mês fechado travado, nada apagado', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js'), adm = ler('nuvem/admin.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.equal((app.match(/<script id="almoco-v160">/g) || []).length, 1, 'um bloco só');
  assert.ok(app.includes('<style id="almoco-v160-css">'), 'aparência do bloco');
  const b = /<script id="almoco-v160">([\s\S]*?)<\/script>/.exec(app)[1];
  /* coleções próprias, separadas do almoxarifado; lançamentos agrupados por mês */
  assert.ok(b.includes("const COL='almoco',COL_CFG='almocoCfg',COL_FL='almocoFolhas',DOC_V='valor',PAPEL='cozinha';")
    && b.includes("Object.assign(BUCKET,{[COL]:'mes'});Object.assign(PARTES,{[COL]:4});Object.assign(CAMPO_DATA,{[COL]:'data'});"), 'coleções do controle de almoço');
  assert.ok(!/gravar(Registro)?\(\s*['"](alm|almItens|almEntradas|almSaidas|almAjustes|fin|despesas|folhas|vales)['"]/.test(b), 'não grava no almoxarifado, no financeiro nem na folha');
  assert.ok((b.match(/gravarRegistro\(/g) || []).length === 1 && b.includes("gravarRegistro('funcionarios',st,null,true)") && b.includes("JB_NUVEM_API.rpc('jb_almoco_cadastrar'"), 'cadastro rápido só no cadastro do Setor Pessoal');
  assert.ok(!/\bapagar\(/.test(b), 'o controle não apaga nada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  /* perfis: a Cozinha lança e cadastra; só o Pessoal e o administrador mudam o valor */
  assert.ok(b.includes("const LANCA=['admin','rh','dp','gerente',PAPEL];") && b.includes("const CADASTRA=['admin','rh','dp',PAPEL];")
    && b.includes("const VALOR=['admin','rh','dp'];") && b.includes("almocoValor:{v:VER.slice(),e:VALOR.slice()}"), 'quem lança, quem cadastra e quem muda o valor');
  /* mês com a folha fechada: travado na tela (o banco também recusa) */
  assert.ok(b.includes("const travado=m=>{const f=folhaDoMes(m);return !!(f&&f.situacao&&f.situacao!=='Aberta')};"), 'folha fechada trava o mês');
  /* a parte do mês só é criada quando ainda não existe (erro de um lançamento volta para a tela) */
  assert.ok(b.includes("const g=await ref.get().catch(()=>null);if(g&&g.exists)throw e}"), 'cria a parte do mês só quando falta');
  /* Setor Pessoal: "Desconto refeição" na folha, no extrato, no recibo e no holerite (as telas sem almoço ficam iguais) */
  assert.ok(app.includes('function refeicaoMes(fid,mes){') && app.includes("linhas.push(['(–) Desconto refeição ('+txtRefeicoes(refeicao)+' na fábrica)',-refeicao.valor])")
    && app.includes("addD('530','Desconto refeição',txtRefeicoes(ex.refeicao,true),ex.refeicao.valor)") && app.includes('descRefeicao:dRefeicao')
    && app.includes('refeicao:round2(soma(it,x=>+x.descRefeicao||0))'), 'desconto refeição ligado à folha do Pessoal');
  /* nuvem: setor do almoxarifado também para quem só tem a Cozinha; perfil novo no painel */
  assert.ok(nv.includes("almox: ['almox', 'cozinha']") && nv.includes('atualizarCompartilhados: function () { return atualizarCompartilhados(); },'), 'nuvem: setor e dados compartilhados');
  assert.ok(adm.includes("['cozinha', 'Cozinha (controle de refeições: café, almoço e janta)']"), 'perfil Cozinha no painel de usuários');
  /* V162: café, almoço e janta; quem não foi marcado conta como NÃO; o almoço antigo (sem "ref") continua almoço */
  assert.ok(b.includes("{k:'cafe',l:'Café',") && b.includes("{k:'almoco',l:'Almoço',") && b.includes("{k:'janta',l:'Janta',")
    && b.includes("const refOk=k=>REF[k]?k:'almoco';") && b.includes("const ID=(d,fid,ref)=>REF[refOk(ref)].pre+'-'+d+'-'+fid;"), 'três refeições; sem "ref" é almoço');
  assert.ok(b.includes("const estado=r=>r&&r.sim===true?'sim':'nao';") && !/'falta'/.test(b), 'quem não foi marcado conta como NÃO (sem "sem marcação")');
  assert.ok(b.includes("function vigente(d,ref){const k=refOk(ref);") && b.includes('const temValor=ref=>'), 'um valor para cada refeição');
  assert.ok(app.includes('const txtRefeicoes=(x,curto)=>') && !app.includes('txtAlmocos'), 'folha com o texto das refeições (café, almoço e janta)');
  /* 25/11/2026: na nuvem, quem tem só a Cozinha no servidor (sem o Almoxarifado) usa só as telas das refeições */
  /* 25/11/2026: lançar por foto a lista da cozinha, com o mesmo leitor do Almoxarifado; a pessoa confere antes; só marca SIM */
  assert.ok(b.includes('function modalFoto(){') && b.includes('const L=window.ALM_IA_LER;const M=L&&L.motor?await L.motor():null;')
    && b.includes('const xs=k.xs.map(x=>itemNovo(x.fid,d,true,regDe(d,x.fid,x.ref),x.ref));') && !/itemNovo\([^)]*,false,/.test(b.slice(b.indexOf('function modalFoto(){'), b.indexOf('/* ---------- 11.'))), 'lançar por foto: lê, confere e só marca SIM');
  if (existsSync(join(RAIZ, 'supabase/functions/jb-ler-documento/index.ts'))) assert.ok(ler('supabase/functions/jb-ler-documento/index.ts').includes('|| !!(p.cozinha && p.cozinha.criar)'), 'a função de leitura atende a Cozinha');
  assert.ok((nv.includes('window.JB_MODULO_SRV = function (m) {') || nv.includes('window.JB_MODULO_SRV = function (m, op) {')) && b.includes("const soCozinha=()=>{try{return typeof window.JB_MODULO_SRV==='function'&&!window.JB_MODULO_SRV('almox')&&!!window.JB_MODULO_SRV('cozinha')}"), 'só a Cozinha: direto para as refeições');
  /* banco: coleções, regras e cadastro rápido, com reversão e sem apagar nada
     (o pacote que vai para o Netlify não leva a pasta supabase/: a migração é conferida só no repositório) */
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const nome = 'supabase/migrations/20261124130000_seg_almoco_cozinha.sql';
    assert.ok(existsSync(join(RAIZ, nome)) && existsSync(join(RAIZ, nome.replace('.sql', '.down.sql'))), 'migração com reversão');
    const sql = ler(nome), limpo = sql.replace(/--.*$/gm, '');
    assert.ok(sql.includes("('almoco',    'cozinha', true,  'dados', true)") && sql.includes("('almocoCfg', 'folha',   false, 'dados', true)")
      && sql.includes("when p_raiz = 'almoco' then 'folha'") && sql.includes('create or replace function public.jb_almoco_cadastrar(p jsonb)')
      && sql.includes('docs_almoco_proteger_iu') && sql.includes('docs_almoco_cfg_proteger_iu') && sql.includes("using errcode = 'JB423'"), 'coleções, gatilhos e cadastro rápido');
    assert.ok(!/\b(drop|truncate)\b|\bdelete\s+from\b/i.test(limpo), 'a migração só acrescenta (gatilho de exclusão é para recusar, não para apagar)');
    assert.ok(/revoke all on function public\.jb_almoco_cadastrar\(jsonb\) from public, anon;/.test(sql), 'cadastro rápido só para quem entrou');
  }
  if (existsSync(join(RAIZ, 'supabase/migrations'))) {
    const n2 = 'supabase/migrations/20261125120000_seg_refeicoes_cozinha.sql';
    assert.ok(existsSync(join(RAIZ, n2)) && existsSync(join(RAIZ, n2.replace('.sql', '.down.sql'))), 'V162: migração com reversão');
    const sql2 = ler(n2), limpo2 = sql2.replace(/--.*$/gm, '');
    assert.ok(sql2.includes('create or replace function seg.almoco_preco(p_dia date, p_ref text)') && sql2.includes("select seg.almoco_preco(p_dia, 'almoco')")
      && sql2.includes("v_pre := case v_ref when 'cafe' then 'cf' when 'janta' then 'jt' else 'al' end;") && sql2.includes("'ref', v_ref, 'sim', v_sim")
      && sql2.includes('seg.almoco_ref(x->>\'ref\') is not distinct from v_ref'), 'V162: valor e lançamento por refeição no banco');
    assert.ok(!/\b(drop|truncate)\b|\bdelete\s+from\b/i.test(limpo2), 'V162: a migração só acrescenta');
  }
  if (ci) assert.ok(ci.includes('node scripts/testar-almoco.mjs'), 'teste no navegador roda na conferência automática');
});

teste('controladoria', 'V178: layout novo da Controladoria (DRE em tabela contínua, painel no alto do setor, números numa linha só): só aparência, as contas não mudam', () => {
  const app = ler('app/jb-gestao.html');
  const ini = app.indexOf('/* ================= Setor de Controladoria e Análise (V54)'); const fim = app.indexOf('window.CONTROLADORIA=', ini);
  assert.ok(ini > 0 && fim > ini, 'bloco da Controladoria');
  const b = app.slice(ini, fim);
  /* as contas não mudaram: campos, números dos setores, calcMes, capital de giro, balanço, preço alvo, alertas e ajuda dos índices */
  const ci0 = b.indexOf('/* ================= campos do mês'), cf0 = b.indexOf('/* ================= permissões, rotas');
  assert.ok(ci0 > 0 && cf0 > ci0 && !/V178/.test(b.slice(ci0, cf0)), 'a parte de cálculo não foi tocada pela V178');
  for (const f of ['function calcMes(m){', 'function G(R,C){', 'function B(R){', 'function alvo3(m){', 'function alertasMes(m){', 'function resolver(m,prev){', 'function setoresMes(m){']) assert.ok(b.includes(f), 'cálculo presente: ' + f);
  /* tabelas contínuas: sem a classe que vira cartão no celular */
  assert.ok(b.includes('const tabC=(head,linhas,cls)=>`<div class="ctl-tx"><div class="painel tabwrap ctl-tw"><table class="tbl dir-tab ctl-tb ctl-t ') && !/class="tbl cartao/.test(b), 'tabelas contínuas (sem a classe cartao)');
  /* a DRE desenha as mesmas linhas de sempre (linhasDRE e linhasGer), e o relatório em PDF continua usando as mesmas */
  /* V179 (pedido do dono): a DRE por absorção abre em contas e subgrupos (linhasDREDet); a resumida continua sendo linhasDRE */
  assert.ok(b.includes('const tab=(fn,cls)=>tabDRE(fn(R),Q?fn(Q):null,R,m,cmp,cls);') && b.includes("if(!det)return tab(linhasDRE,'ctl-dre-abs');") && b.includes('function linhasDREDet(R,Q){') && b.includes("${tab(linhasGer,'ctl-dre-ger')}"), 'a DRE usa as mesmas linhas (resumida) ou a abertura delas (detalhada)');
  assert.ok(b.includes("S('DRE por absorção',tR(['Linha','Valor','% receita líq.'],(UC.dreRes===true?linhasDRE(R):linhasDREDet(R,null)[0]"), 'o PDF da DRE acompanha a tela');
  /* painel: com a classe hero (a casca o põe acima de "Atalhos favoritos" e "Módulos") e só lendo */
  const p = b.slice(b.indexOf('const DASH=['), b.indexOf('/* ================= gravação ================='));
  assert.ok(p.includes('<section class="hero ctl-dash"') && p.includes('painelD(R,al)+'), 'painel no alto do setor');
  for (const proibido of ['gravar(', 'apagar(', 'salvarMes(', 'salvarPrem(', 'registrarLog(', 'localStorage', 'location.hash', 'location.replace(', 'history.back(']) assert.ok(!p.includes(proibido), 'o painel só lê: não pode usar ' + proibido);
  /* estilos: tudo preso ao setor (.ctl ou .ctl-tx), sem buscar nada de fora */
  const css = /<style id="ctl-layout-v178-css">([\s\S]*?)<\/style>/.exec(app);
  assert.ok(css, 'estilo da V178');
  const corpo = css[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{/g, '');
  assert.ok(!/url\(|@import/.test(corpo), 'nada buscado de fora');
  const partes = (sel) => { const out = []; let d = 0, a = ''; for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const soltos = []; let n = 0;
  for (const m of corpo.matchAll(/([^{}]+)\{[^{}]*\}/g)) { const s = m[1].trim(); if (!s) continue; n++; partes(s).forEach((x) => { if (!/\.ctl(\b|-tx\b)/.test(x)) soltos.push(x); }); }
  assert.ok(n > 80 && !soltos.length, 'toda regra vale só para a Controladoria' + (soltos.length ? ': ' + soltos.slice(0, 3).join(' | ') : ''));
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-controladoria-layout.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V181: visual novo da tela Variações ---------- */
teste('variacoes', 'V181: visual novo da tela Variações (resumo, destaques, cartões com mini-gráfico, mês × mês anterior, tabela contínua): só aparência, as contas das variações não mudam', () => {
  const app = ler('app/jb-gestao.html');
  const v73 = /<script id="variacoes-v73">([\s\S]*?)<\/script>/.exec(app); assert.ok(v73, 'bloco das variações (V73)');
  const b = v73[1];
  /* as contas: de "const okM=" até o fim de comparar(), letra por letra as da V180 (impressão digital do trecho).
     V182 (28/11/2026): na Lenha, "Lenha por milheiro" virou "Custo da lenha por milheiro bom" (custo da lenha queimada ÷
     milheiros bons) e o custo médio passou a ser o móvel no fim do mês; por isso a impressão digital mudou. */
  const i = b.indexOf('const okM='), j = b.indexOf('function comparar(I,a,b){'), k = b.indexOf('\n}\n', j) + 3;
  assert.ok(i > 0 && j > i && k > j, 'trecho das contas das variações');
  assert.equal(sha256(b.slice(i, k)), '28025bcb39d7165a6241304e045cf8ebb030b8d311ee13fc753e97d4713e959f',
    'as contas das variações (SETS, val, media3, fmt, fmtDif, comparar) são as mesmas da V180; se uma versão futura mudar uma conta de propósito, atualize esta impressão digital');
  /* a tela só desenha o que essas funções devolvem */
  const d = b.slice(k).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(d.includes('const res=IS.map(I=>{const a=val(id,I,m),b=val(id,I,ant(m));return{I,a,b,c:comparar(I,a.v,b.v)}});') && d.includes('const md=media3(id,I,m);const c3=comparar(I,x.a.v,md);')
    && d.includes('const rs=IS.map(I=>{const a=val(id,I,m),b=val(id,I,ant(m));return{I,a,b,c:comparar(I,a.v,b.v)}});'), 'painel do setor e visão geral saem de val, comparar e media3');
  for (const proibido of ['gravar(', 'apagar(', 'atualizar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'salvarPrefs(', 'localStorage', 'APP.db', 'jbcore', 'execute_sql', 'fetch(']) assert.ok(!b.includes(proibido), 'a tela só lê: não pode usar ' + proibido);
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  assert.ok(!d.includes("'novo'") && !d.includes('antes era zero') && d.includes('sem dado no mês anterior'), '"novo" e "antes era zero" viraram "sem dado no mês anterior"');
  /* as peças que a seção por vendedor (V152) e os testes usam continuam no lugar */
  for (const peca of ['<div class="vr-mesbar"', 'data-vrnav="-1"', 'data-vrnav="1"', '<select data-vrin', 'class="vr-card st-', 'data-vrind="${esc(I.k)}"', '<h3>Mês a mês</h3>', 'data-vrmes="${esc(mm)}"', 'c.innerHTML=cab+barraMes(m)+aviso+hero+kpis+comp+graf+tab;']) assert.ok(d.includes(peca), 'peça da tela: ' + peca);
  const v152 = /<script id="variacoes-vendedor-v152">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(!v152.includes('▲ novo') && v152.includes('▲ sem venda no mês anterior'), 'por vendedor (V152): "novo" virou "sem venda no mês anterior"');
  /* estilos: toda regra presa à tela Variações (.vr-…), sem buscar nada de fora e sem esconder o selo do Netlify */
  const css = /<style id="variacoes-v73-css">([\s\S]*?)<\/style>/.exec(app); assert.ok(css, 'estilo das variações');
  const corpo = css[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(media|supports)[^{]+\{/g, '');
  assert.ok(!/url\(|@import/.test(corpo) && !corpo.includes('nl-badge'), 'nada buscado de fora e o selo do Netlify não é mexido');
  const partes = (sel) => { const out = []; let p = 0, a = ''; for (const ch of sel) { if (ch === '(') p++; if (ch === ')') p--; if (ch === ',' && !p) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const soltos = []; let n = 0;
  for (const m of corpo.matchAll(/([^{}]+)\{[^{}]*\}/g)) { const s = m[1].trim(); if (!s) continue; n++; partes(s).forEach((x) => { if (!/\.vr-/.test(x)) soltos.push(x); }); }
  assert.ok(n > 150 && !soltos.length, 'toda regra vale só para a tela Variações' + (soltos.length ? ': ' + soltos.slice(0, 3).join(' | ') : ''));
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-variacoes-visual.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V182: controle de lenha pelas regras do Jeferson (28/11/2026) ---------- */
teste('lenha', 'V182: compra com perda padrão (só a lenha boa entra em m³, o valor inteiro), custo médio móvel a cada entrada, queima pelo custo do momento, ajuste sem mudar a média, m³ e R$ fechando', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  const puro = trecho('function calcLenhaV182(E){', '/* fim do cálculo puro V182 */');
  for (const proibido of ['DATA', 'CFG', 'gravar', 'apagar', 'document', 'window', 'localStorage', 'fetch(']) assert.ok(!puro.includes(proibido), 'o cálculo puro não pode usar ' + proibido);
  const calc = new Function(puro + ';return calcLenhaV182;')();
  const prox = (m) => { let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } return y + '-' + String(mo).padStart(2, '0'); };
  const perto = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const compra = (data, q, v, pct = 6, hora = '') => { const perda = Math.round(q * pct / 100 * 1000) / 1000; return { data, hora, em: '', mes: data.slice(0, 7), q, perda, boa: Math.round((q - perda) * 1000) / 1000, v }; };
  const queima = (data, q, extra = {}) => ({ data, hora: '', em: '', mes: data.slice(0, 7), q, ...extra });
  // exemplo do Jeferson: 100 m³ por R$ 6.700,00 → entram 94 m³ por R$ 6.700,00 → R$ 71,28 por m³ de lenha boa
  let r = calc({ comps: [compra('2026-12-01', 100, 6700)], queimas: [], movs: [], inicio: '2026-12', fimM: '2026-12', proxMes: prox });
  let R = r.rows[0];
  assert.ok(perto(R.cq, 100) && perto(R.perdaM3, 6) && perto(R.boa, 94) && perto(R.cv, 6700) && perto(R.fim, 94) && perto(R.vf, 6700), 'perda de 6 m³, 94 m³ de lenha boa e o valor inteiro no estoque');
  assert.equal(Math.round(R.cm * 100) / 100, 71.28, 'custo de R$ 71,28 por m³ de lenha boa');
  // exemplo da queima: 58 milheiros enfornados × 1,03 = 59,74 m³ pelo custo do momento; 55 bons → 1,09 por milheiro bom
  r = calc({ comps: [compra('2026-12-01', 100, 6700)], queimas: [queima('2026-12-02', 58 * 1.03, { enf: 58, bons: 55 })], movs: [], inicio: '2026-12', fimM: '2026-12', proxMes: prox });
  R = r.rows[0];
  assert.ok(perto(R.qq, 59.74) && perto(R.custo, 59.74 * 6700 / 94) && perto(R.fim, 94 - 59.74) && perto(R.vf, 6700 - 59.74 * 6700 / 94), 'queima de 59,74 m³ pelo custo médio do momento');
  assert.equal(Math.round(R.qqB / R.bons * 100) / 100, 1.09, '59,74 ÷ 55 = 1,09 m³ por milheiro bom');
  assert.ok(perto(R.enf, 58) && perto(R.bons, 55), 'milheiros enfornados e bons somados no mês');
  // custo médio móvel: a segunda queima usa o custo depois da segunda compra (não a média do mês)
  r = calc({ comps: [compra('2026-12-01', 100, 6000), compra('2026-12-10', 100, 9400)], queimas: [queima('2026-12-05', 50), queima('2026-12-15', 50)], movs: [], inicio: '2026-12', fimM: '2026-12', proxMes: prox });
  const [q1, q2] = r.queimas;
  const cm1 = 6000 / 94, cm2 = (6000 - 50 * cm1 + 9400) / (94 - 50 + 94);
  assert.ok(perto(q1.cu, cm1) && perto(q2.cu, cm2), 'cada queima sai pelo custo médio do momento');
  R = r.rows[0];
  assert.ok(perto(R.custo, 50 * cm1 + 50 * cm2) && perto(R.difM3, 0) && perto(R.difRS, 0, 1e-6), 'm³ e R$ do mês fecham');
  // no mesmo dia, a entrada vem antes da queima
  r = calc({ comps: [compra('2026-12-01', 100, 6000), compra('2026-12-10', 100, 9400, 6, '17:00')], queimas: [queima('2026-12-10', 10, { hora: '08:00' })], movs: [], inicio: '2026-12', fimM: '2026-12', proxMes: prox });
  assert.ok(perto(r.queimas[0].cu, 15400 / 188), 'queima do dia de uma compra usa o custo com a compra do dia');
  // ajuste (contagem/medição) entra pelo custo médio e não muda a média; negativo = perda extra
  r = calc({ comps: [compra('2026-12-01', 100, 6700)], queimas: [queima('2026-12-20', 10)], movs: [{ data: '2026-12-15', hora: '', em: '', mes: '2026-12', d: -4, val: null }], inicio: '2026-12', fimM: '2026-12', proxMes: prox });
  R = r.rows[0];
  assert.ok(perto(r.queimas[0].cu, 6700 / 94) && perto(R.cm, 6700 / 94) && perto(R.perdaExtra, 4) && perto(R.perdaExtraV, 4 * 6700 / 94) && perto(R.fim, 80), 'ajuste de −4 m³: perda extra pelo custo médio, a média não muda');
  assert.ok(perto(R.difM3, 0) && perto(R.difRS, 0, 1e-6), 'com ajuste, m³ e R$ continuam fechando');
  // estoque negativo: avisa, não zera e a conta continua fechando nos meses seguintes
  r = calc({ comps: [compra('2026-11-01', 10, 700), compra('2026-12-05', 100, 6700)], queimas: [queima('2026-11-20', 20)], movs: [], inicio: '2026-11', fimM: '2026-12', proxMes: prox });
  assert.ok(r.rows[0].neg === '2026-11-20' && r.rows[0].alerta && r.rows[0].fim < 0, 'mês negativo marcado com a data');
  assert.ok(perto(r.rows[1].ini, r.rows[0].fim) && perto(r.rows[1].val, r.rows[0].vf) && r.rows.every((x) => perto(x.difM3, 0) && perto(x.difRS, 0, 1e-6)), 'o mês seguinte começa do saldo negativo (sem zerar) e tudo fecha');
  // estoque inicial: o que veio antes do mês inicial, com valor
  r = calc({ comps: [], queimas: [], movs: [{ data: '2025-12-31', hora: '', em: '', mes: '2025-12', d: 3272, val: 154602 }], inicio: '2026-01', fimM: '2026-01', proxMes: prox });
  assert.ok(perto(r.est0.q, 3272) && perto(r.est0.v, 154602) && perto(r.rows[0].cm, 47.25), 'estoque inicial com valor (R$ 47,25 por m³)');
  // perda padrão: só lenha em m³, só com a configuração, a partir do mês configurado
  const aj = trecho('const ehLenhaM3V=', '/* ---------- estoque: saldo');
  const mk = (cfg) => new Function('PROD', 'CFG', 'round3', aj + ';return {perdaCompraM3V,entraEstoqueV};')(
    (id) => ({ l: { setor: 'lenha', unidade: 'm³' }, st: { setor: 'lenha', unidade: 'st (estéreo)' }, d: { setor: 'combustivel', unidade: 'L' } })[id], { lenha: cfg }, (v) => Math.round(v * 1000) / 1000);
  let f = mk({ perdaNormal: 6 });
  assert.ok(f.perdaCompraM3V('l', 100, '2026-12-01') === 6 && f.entraEstoqueV('l', 100, '2026-12-01') === 94 && f.entraEstoqueV('st', 100, '2026-12-01') === 100 && f.entraEstoqueV('d', 100, '2026-12-01') === 100, '6% só na lenha em m³');
  f = mk({ perdaNormal: 6, perdaDesde: '2026-10' });
  assert.ok(f.entraEstoqueV('l', 100, '2026-09-30') === 100 && f.entraEstoqueV('l', 100, '2026-10-01') === 94, 'a perda vale a partir do mês configurado');
  f = mk({});
  assert.ok(f.entraEstoqueV('l', 100, '2026-12-01') === 100, 'sem configuração, nada muda');
  // o saldo do estoque, a compra, o cancelamento e o estoque por local usam a mesma conta; a Controladoria recebe m³ queimados e perdidos
  assert.ok(app.includes('add(i.produtoId,entraEstoqueV(i.produtoId,i.qtd,v.data))'), 'saldo do estoque: compra de lenha entra só a lenha boa');
  assert.ok(app.includes('const qE=venda?(+i.qtd||0):entraEstoqueV(i.produtoId,i.qtd,d.data);if(baixa)sd[i.produtoId]=round3(ant+O.sinal*qE);'), 'compra confirmada: antes/depois pela lenha boa');
  assert.ok(app.includes('const qE=venda?(+i.qtd||0):entraEstoqueV(i.produtoId,i.qtd,atual.data);sd[i.produtoId]=round3(ant-O.sinal*qE);'), 'compra cancelada: estorna a mesma quantidade');
  assert.ok(app.includes('add(c.lenhaLocal,c.lenhaClasse||i.lenhaClasse,entraEstoqueV(i.produtoId,i.qtd,c.data))'), 'estoque por local: lenha boa');
  assert.ok(app.includes("setQ('lenhaUsadaSt',") && app.includes("setQ('lenhaPerdaSt',") && app.includes("l:'Lenha queimada (m³)'") && app.includes("l:'Lenha perdida (m³)'"), 'Controladoria: lenha queimada e perdida (m³) vêm do Setor da Lenha');
  assert.ok(app.includes("{k:'milheirosEnfornados',l:'Milheiros enfornados',t:'num',sh:()=>ehL()") && app.includes('milheirosEnfornados:round3(n0(f.quantidade)/1000)'), 'queima com milheiros enfornados (manual e automática da enforna)');
  const med = trecho('function medirPatio(mes){', '\nfunction ajustarMedicao(id){');
  assert.ok(med.includes("gravarRegistro('estoqueMov',") && !/apagar\(|\.delete\(|location\.hash\s*=/.test(med), 'medição do pátio só acrescenta lançamentos de estoque');
  const pend = trecho('function lembretesLenhaV182(){', '\n/* ================= tela: Diagnóstico das compras');
  assert.ok(pend.includes("setor:'Lenha'") && pend.includes("mod:'lcusto'") && pend.includes('window.LEMBRETES_V61=f') && !/gravar|apagar\(|\.delete\(/.test(pend), 'avisos da lenha (medição, milheiro bom, estoque negativo, medir o pátio) vão para Pendências, só leitura');
  assert.ok(/const NUNCA=\/\\b\([^)]*\|sem-cartoes\)\\b\//.test(app) && app.includes('<table class="tbl cartao fi-tbl sem-cartoes lenha-an">') && app.includes('.resumo.lcu-res{display:grid}'), 'Custo da lenha: tabelas de análise continuam tabelas e os indicadores do topo aparecem no celular');
});

/* ---------- V183: relatórios com o total de cada mês, em todos os setores (02/12/2026) ---------- */
teste('relatorios-mensais', 'V183: relatório com o total de cada mês em todos os setores (Produção, Lenha, Combustível, Vendas, Almoxarifado, Paletes, Barro, Controle por grade e Refeições): só leitura, as contas dos relatórios de sempre', () => {
  const app = ler('app/jb-gestao.html');
  const trecho = (ini, fim) => { const i = app.indexOf(ini); assert.ok(i >= 0, ini); const j = app.indexOf(fim, i + ini.length); assert.ok(j > i, fim); return app.slice(i, j); };
  /* meses do período e nome do mês pego em parte: funções puras, testadas aqui mesmo */
  const ajuda = trecho('function mesesDoPeriodoV(U,datas){', '\nfunction rotMesV(m,U){') + trecho('function rotMesV(m,U){', "return mesLongo(m)+(p?' ('+p+')':'')}") + "return mesLongo(m)+(p?' ('+p+')':'')}";
  const pad = (n) => String(n).padStart(2, '0');
  const addMeses = (iso, n) => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n; const d = new Date(Date.UTC(y, m, 1)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + iso.slice(8, 10); };
  const addDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const mesesRange = (a, b) => { const r = []; let [y, m] = a.split('-').map(Number); const [fy, fm] = b.split('-').map(Number); while (y < fy || (y === fy && m <= fm)) { r.push(y + '-' + pad(m)); if (++m > 12) { m = 1; y++; } } return r; };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mesLongo = (m) => MESES[+m.slice(5, 7) - 1] + ' de ' + m.slice(0, 4);
  const noPeriodoV = (d, U) => (!U.ini || d >= U.ini) && (!U.fim || d <= U.fim);
  const f = new Function('mesesRange', 'addMeses', 'addDias', 'mesLongo', 'noPeriodoV', 'hoje', ajuda + ';return{mesesDoPeriodoV,rotMesV};')(mesesRange, addMeses, addDias, mesLongo, noPeriodoV, () => '2026-12-02');
  assert.deepEqual(f.mesesDoPeriodoV({ ini: '2026-01-01', fim: '2026-12-02' }, ['2026-03-10', '2026-05-02', '2025-12-31', 'x', '2026-03-01']), ['2026-03', '2026-04', '2026-05'], 'meses do 1º ao último lançamento do período (o do meio entra zerado)');
  assert.deepEqual(f.mesesDoPeriodoV({}, []), [], 'sem lançamento, sem meses');
  assert.equal(f.rotMesV('2026-10', { ini: '2026-10-15', fim: '2026-11-30' }), 'outubro de 2026 (a partir de 15/10)');
  assert.equal(f.rotMesV('2026-11', { ini: '2026-10-15', fim: '2026-11-10' }), 'novembro de 2026 (até 10/11)');
  assert.equal(f.rotMesV('2026-12', { ini: '2026-01-01', fim: '2026-12-02' }), 'dezembro de 2026 (até 02/12)');
  assert.equal(f.rotMesV('2026-09', { ini: '2026-01-01', fim: '2026-12-02' }), 'setembro de 2026');
  assert.equal(f.rotMesV('2026-02', { ini: '2026-02-03', fim: '2026-02-20' }), 'fevereiro de 2026 (03/02 a 20/02)');
  /* cada setor tem o relatório por mês na lista */
  for (const [peca, o] of [["{id:'rp_mar_mes',n:'Produção da maromba por mês',m:'prel',porMes:1,", 'Produção: maromba por mês'], ["{id:'rp_mes',n:'Resumo da produção por mês',m:'prel',porMes:1,", 'Produção: resumo por mês'],
    ["{id:'rc_mes_local',modo:'consumo',porMes:1,", 'Lenha e Combustível: consumo por mês e local'], ["{id:'rv_mes',n:'Vendas por mês (total de cada mês)',porMes:1,", 'Vendas por mês'],
    ["const REL_A=[['mes','Consumo e compras por mês'],", 'Almoxarifado: consumo e compras por mês'], ["const REL_P=[['mes','Movimentações por mês'],", 'Paletes: movimentações por mês'],
    ["['extmes','Extração por mês (total de cada mês, com os custos)']", 'Barro: extração por mês'], ["const RELS=[['trab','Por trabalhador'],['setor','Por setor'],['mes','Por mês'],", 'Controle por grade: por mês'],
    ["[['func','Por funcionário'],['dia','Por dia'],['mes','Por mês'],['lanc','Refeições lançadas']]", 'Refeições: por mês']]) assert.ok(app.includes(peca), o);
  /* as contas são as de sempre: a Produção usa indicMes (o mesmo do Comparativo; sem período, o mês inteiro como antes) e calcMar/conf do "por dia" */
  assert.ok(app.includes("function indicMes(m,U){") && app.includes("const em=U&&typeof U==='object'?d=>String(d||'').startsWith(m)&&noPer(d,U):d=>String(d||'').startsWith(m);"), 'indicMes sem período continua igual');
  const prod = trecho('/* ---------- V183 (02/12/2026, pedido do Jeferson): relatórios com o total de cada mês ----------', '/* ---------- Produção por mês (31/10/2026) ----------');
  assert.ok(prod.includes('const c=calcMar(r);') && prod.includes('if(!conf(r)){x.pend+=c.liquida;T.pend+=c.liquida;return}') && prod.includes('const X=indicMes(m,U);'), 'Produção por mês sai de calcMar, conf e indicMes');
  const alm = trecho("if(id==='mes'){const P={ini:URA.de,fim:URA.ate};", " if(id==='setor')return{cols:[{k:'rot',l:'Setor'}");
  assert.ok(alm.includes('consumo.filter(') && alm.includes('finDe'), 'Almoxarifado por mês sai do mesmo consumo (custo médio) e do mesmo financeiro das compras');
  const cons = trecho('function relConsumoMesLocalV(U){', '\nconst RELS_V=[');
  assert.ok(cons.includes('const cs=consumosRelV(U);'), 'Lenha e Combustível por mês saem dos mesmos lançamentos de "Abastecimentos" / "Consumo"');
  /* só leitura: nada grava, apaga ou navega fora do JBNAV nos trechos novos */
  const novos = [prod, alm, cons, trecho("if(URP.id==='mes'){const P={ini:URP.de,fim:URP.ate};", " if(URP.id==='mov')"), trecho("if(id==='extmes'){const cols=", " if(id==='jazida')"), trecho("if(k==='mes'){const P={ini:R.I.de,fim:R.I.ate};", " if(k==='lanc')return R.L.map(")];
  for (const t of novos) for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'localStorage', 'fetch(', 'location.hash']) assert.ok(!t.includes(proibido), 'relatório por mês não pode usar ' + proibido);
  /* "por mês" aberto com um mês ou menos (Hoje, Ontem, 7 dias, Este mês) mostra o ano; Mês anterior e Escolher o mês ficam */
  assert.ok(app.includes("if(nr&&nr.porMes&&['hoje','ontem','7d','mes'].includes(U.rapido)&&typeof periodoRapidoV==='function'){const pr=periodoRapidoV('ano');if(pr){U.rapido='ano';U.ini=pr[0];U.fim=pr[1]}}"), 'relatório por mês abre com o ano');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-relatorios-mensais.mjs'), 'teste no navegador roda na conferência automática');
});

teste('perda-forno', 'V184: relatório Perda por forno na Produção (balanço do mês da maromba ao forno, cada forno e cada carga) com o limite de perda nas Configurações do setor: só leitura, usa as cargas da tela Fornos', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ---------- V184 (06/12/2026, pedido do Jeferson): relatório "Perda por forno" ----------'); assert.ok(i >= 0, 'bloco V184');
  const fimB = "RELS_P.splice(i+1,0,rel);\n}"; const j = app.indexOf(fimB, i); assert.ok(j > i, 'fim do bloco V184');
  const bloco = app.slice(i, j + fimB.length);
  assert.ok(bloco.includes("id:'rp_perda_forno'") && bloco.includes("RELS_P.findIndex(r=>r.id==='rp_fornadas')"), 'entra na lista da Produção logo depois de Fornos e fornadas');
  assert.ok(bloco.includes('cargas().lista') && bloco.includes('indicMes(m,U)') && bloco.includes('ehContinuo('), 'usa as cargas da tela Fornos, as contas do mês da Produção e o forno contínuo');
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'localStorage', 'fetch(', 'location.hash', 'salvarCfg(']) assert.ok(!bloco.includes(proibido), 'o relatório só lê: não pode usar ' + proibido);
  assert.ok(bloco.includes("const v=+String(pc().perdaLimite).replace(',','.');return v>0&&v<100?v:5") , 'limite vem das Configurações do setor, 5% enquanto não definido');
  assert.ok(bloco.includes("soltT.nota='Como ler este relatório. '"), 'a explicação das colunas vai no último bloco, que sai também no PDF');
  assert.ok(app.includes("perdaLimite:5, /* V184") && app.includes("f('cp_pl','Perda normal por carga (%)'") && app.includes("perdaLimite:nr('cp_pl')") && app.includes("n.perdaLimite!==''&&!(n.perdaLimite>0&&n.perdaLimite<100)") && app.includes("perdaLimite:'Perda normal por carga (%)'"), 'Configurações do setor: campo, validação (entre 0 e 100) e rótulo do registro de alterações');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-perda-forno.mjs'), 'teste no navegador roda na conferência automática');
});

teste('producao-navegacao', 'V201: Produção com resumo do lançamento antes do formulário, caminho no alto, painel da carga do forno e Consultas (produção, fornos, etapas, pessoas, maromba): só navegação e leitura', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="prod-nav-v201">'); assert.ok(i >= 0, 'bloco V201');
  const j = app.indexOf('</script>', i); assert.ok(j > i, 'fim do bloco V201');
  const bloco = app.slice(i, j);
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarCfg(', 'localStorage', 'fetch(', 'location.hash=', 'location.hash =', 'location.replace(', 'history.back('])
    assert.ok(!bloco.includes(proibido), 'o bloco só navega e lê: não pode usar ' + proibido);
  assert.ok(bloco.includes("MOV().montar('producao')") && bloco.includes('CG().cargas()') && bloco.includes("P().indicMes('',{ini:a,fim:b})"), 'os números vêm das Movimentações, das cargas da tela Fornos e das contas do mês da Produção');
  assert.ok(bloco.includes("JBNAV.ir(r.ref||('#/'+r.mod+'/'+r.id))") && bloco.includes("document.querySelector('#camada [data-acao=\"excluir\"]')"), 'Editar abre o formulário de sempre e Excluir usa o botão do próprio formulário (mesma confirmação)');
  assert.ok(bloco.includes("const podeExcluir=mod=>{const M=MODS[mod];return !!M&&pode(mod,'e')&&!(M.semExcluir&&!M.excluirLanc)};"), 'Excluir segue a mesma regra do formulário');
  assert.ok(bloco.includes("const INTERATIVO='button,a,input,select,textarea,label,summary,.jbl-m,[data-mva]"), 'botões, campos e o menu de três pontos continuam como estão');
  assert.ok(app.includes("ROTAS_PROD.push('pcons','pmaq','pboq','pmanut');") && app.includes("'plenha','prel','pcfg','movProducao','pcons','pmaq','pboq','pmanut'];") && bloco.includes("pcons:{v:(PERM.prel&&PERM.prel.v)||[],e:[]}"), 'Consultas: permissão de quem vê os relatórios, concessão do setor e visual novo');
  assert.ok(app.includes('html body.pm-ctx #camada .veu{background:rgba(18,20,24,.52)!important;backdrop-filter:none!important'), 'fundo do formulário sem desfoque, só na Produção');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-producao-navegacao.mjs'), 'teste no navegador roda na conferência automática');
});
teste('producao-v265', 'V265: Produção pelo fluxo da fábrica (Queima, Secador e Maromba com painel; cancelar com motivo; responsável da lista; conferência entre etapas) só acrescentando', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="producao-v265">');
  assert.ok(i > 0, 'bloco V265 presente');
  const b = app.slice(i, app.indexOf('</script>', i));
  /* nada apagado: o cancelamento grava o mesmo registro com o motivo; nenhuma chamada de apagar */
  assert.ok(!/\bapagar\(/.test(b) && b.includes('cancelado:true,motivoCancelamento:') && b.includes('gravarRegistro(mod,novo,rec,false)'), 'cancelar grava o motivo, quem e quando, sem apagar');
  assert.ok(app.includes("const v=base.filter(r=>r.tipo===TIPO[m]&&r.cancelado!==true);"), 'cancelado sai das contas da Produção');
  assert.ok(app.includes("G.push(['can','Cancelados'])") && app.includes("const noGrupo=(r,g)=>!g?r.g!=='can':"), 'cancelados aparecem só no grupo Cancelados das Movimentações');
  /* regras protegidas: contagem inicial e enforna com desenforna ou com lenha lançada não se cancelam */
  assert.ok(b.includes("rec.mov==='Contagem inicial')return 'A contagem inicial não se cancela") && b.includes('Esta carga já tem desenforna lançada') && b.includes('x.enfornaId===rec.id'), 'cancelamentos que quebrariam saldos são recusados');
  /* validações só nos lançamentos novos; antigos continuam como estão */
  assert.ok(b.includes('const novoReg=(mod,st)=>!(DATA[mod]||[]).some(x=>x.id===st.id);') && (b.match(/if\(novo&&!String\(st\.responsavel/g) || []).length >= 2 && b.includes("if(novo&&['Entrada no secador','Saída do secador','Perda'].includes(st.mov)&&!String(st.responsavel"), 'responsável obrigatório só nos lançamentos novos');
  assert.ok(b.includes("e.mov='A produção da maromba deste dia já entrou no secador"), 'a mesma maromba não entra duas vezes no secador');
  /* nenhuma fórmula antiga trocada: as telas novas leem os cálculos de sempre */
  for (const f of ['P.cargas()', 'P.secagem()', 'P.calcMar(', 'P.pronto()']) assert.ok(b.includes(f), 'usa o cálculo de sempre: ' + f);
  /* telas e rotas */
  for (const r of ['pqueima', 'pqfichas', 'pqficha', 'psecpainel', 'pmarpainel']) assert.ok(b.includes(r + ':tela(') && app.includes("'" + r + "'"), 'tela ' + r);
  for (const id of ['rp_q_forno', 'rp_q_fichas', 'rp_q_comp', 'rp_sec_dia', 'rp_sec_perm', 'rp_fluxo', 'rp_resp']) assert.ok(b.includes("id:'" + id + "'"), 'relatório ' + id);
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-producao-v265.mjs'), 'teste no navegador roda na conferência automática');
});
teste('producao-v266', 'V266: cada operação da Produção com o seu ambiente (Enforna, Desenforna, Entrada e Saída do secador), produto, funcionários envolvidos, gráficos nos relatórios, só acrescentando', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="producao-v266">');
  assert.ok(i > 0, 'bloco V266 presente');
  const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(!/\bapagar\(|gravarRegistro\(/.test(b), 'o bloco não grava nem apaga nada sozinho (só os formulários de sempre gravam)');
  assert.ok(b.includes("embrulha('pfornadas',painelEnforna)") && b.includes("embrulha('pdesenf',painelDesenforna)") && b.includes('t0.apply(this,arguments)'), 'a lista de sempre continua, o painel entra em cima');
  assert.ok(b.includes("{k:'funcionarios',l:'Funcionários envolvidos'") && b.includes("const PRODUTO='Tijolo de 6 furos'"), 'funcionários envolvidos e produto');
  for (const r of ['psecent', 'psecsai']) assert.ok(b.includes(r + ':tela(') && app.includes("'#/" + r + "'"), 'tela ' + r);
  assert.ok(app.includes("['sen','Entrada no secador'],['ssa','Saída do secador']") && app.includes("&&(!U.fornada||r.fornada===U.fornada)"), 'Movimentações com entrada e saída do secador e filtro por fornada');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(b), 'navegação só pelo JBNAV');
});
teste('producao-v283', 'V283: Enforna, Desenforna, Embarcado e Relatório diário como módulos próprios; embarque é saída do tijolo pronto e a contagem de paletes não mexe em saldo', () => {
  const app = ler('app/jb-gestao.html');
  const bl = (id) => { const i = app.indexOf('<script id="' + id + '">'); assert.ok(i > 0, 'bloco ' + id); return app.slice(i, app.indexOf('</script>', i)); };
  const a = bl('producao-v283-base'), b = bl('producao-v283');
  for (const [r, l] of [['pdiario', 'Relatório diário'], ['pfornadas', 'Enforna'], ['pdesenf', 'Desenforna'], ['ppronto', 'Tijolos prontos'], ['pembarque', 'Embarcado']]) assert.ok(new RegExp("\\{r:'#/" + r + "',m:'" + r + "',ic:'[^']+',l:'" + l + "'").test(app), 'módulo ' + l);
  assert.ok(a.includes("rec.tipo='pronto';rec.mov='Saída';rec.embarque=true"), 'embarque baixa o pátio pela saída de sempre');
  assert.ok(a.includes("rec.tipo='patio'") && !/movs\.filter\([^)]*patio/.test(app), 'contagem de paletes não entra no saldo');
  assert.ok(!/\bapagar\(|gravarRegistro\(|\bgravar\(/.test(b), 'as telas novas não gravam nada sozinhas');
  assert.ok(!/location\.hash\s*=(?!=)|location\.replace\(|history\.back\(\)/.test(a + b), 'navegação só pelo JBNAV');
});
teste('producao-maquinas', 'V202: Produção com máquinas, boquilhas e manutenção da fábrica (dentro da coleção da Produção), máquina e boquilha opcionais na maromba e na parada, nomes do cadastro nos responsáveis, linha do tempo da carga e relatórios novos, sem mexer no que existia', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="prod-maq-v202">'); assert.ok(i >= 0, 'bloco V202');
  const j = app.indexOf('</script>', i); assert.ok(j > i, 'fim do bloco V202');
  const bloco = app.slice(i, j);
  assert.ok(bloco.includes("const COL='prodFab';") && bloco.includes("const TIPO={pmaq:'maquina',pboq:'boquilha',pmanut:'manutencao'};") && !/Object\.assign\(DATA,\{/.test(bloco), 'os registros novos moram na coleção da Produção (mesma permissão no banco), sem coleção nova');
  for (const proibido of ['localStorage', 'fetch(', 'location.hash=', 'location.hash =', 'history.back(', 'DATA.fin', "gravar('fin'", 'registrarLog(']) assert.ok(!bloco.includes(proibido), 'não pode usar ' + proibido);
  assert.ok(bloco.includes("Object.assign(PERM,{pmaq:{v:PV,e:PE},pboq:{v:PV,e:PE},pmanut:{v:PV,e:PE}});"), 'permissões iguais às da maromba');
  assert.ok(/MODS\.pmaq=\{[\s\S]*semExcluir:true\};/.test(bloco) && /MODS\.pboq=\{[\s\S]*semExcluir:true\};/.test(bloco), 'cadastro de máquina e boquilha não se apaga (Inativa / Fora de uso)');
  assert.ok(bloco.includes("inserirDepois(MODS.pmaromba,'operador',{k:'maquinaId'") && bloco.includes("inserirDepois(MODS.pparadas,'motivo',{k:'maquinaId'") && bloco.includes("function inserirDepois(M,k,campo){if(!M||M.fields.some(f=>f.k===campo.k))return;"), 'campos novos só acrescentados, opcionais');
  assert.ok(bloco.includes("if(f&&f.t==='txt'){f.t='lista';f.op=()=>nomesPessoas();"), 'operador e responsável continuam texto, com a lista de nomes');
  assert.ok(app.includes("const T=window.PROD_MAQ_V202?seguro(()=>PROD_MAQ_V202.linhaTempo(c),[]):[]") && app.includes("['maromba','Máquinas e paradas']"), 'linha do tempo da carga e Consultas por máquina');
  for (const id of ['rp_maq', 'rp_boq', 'rp_manut', 'rp_fornos_cmp', 'rp_resp']) assert.ok(bloco.includes("id:'" + id + "'"), 'relatório ' + id);
  assert.ok(app.includes("['per','Perdas'],['man','Manutenção']],   /* V204") && app.includes("if(podeV('pmanut'))(DATA.pmanut||[]).forEach(m=>{") && app.includes("const LISTAS=['pmaromba','pparadas','psecmov','pfornadas','pdesenf','pprontomov','pmanut','pembarque'];"), 'V204: manutenção nas Movimentações, com comprovante, e com o resumo antes do formulário');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-producao-navegacao.mjs'), 'teste no navegador roda na conferência automática');
});


teste('lenha', 'V186: Controle de pagamentos e formas de quitação da lenha: dinheiro separado de combustível, EPIs, botas e descontos; uma obrigação com várias modalidades; pendências e diferenças sinalizadas; só leitura', () => {
  const app = ler('app/jb-gestao.html');
  const ini = '/* V186 (04/12/2026, pedido do Jeferson): Controle de pagamentos e formas de quitação da lenha';
  const i = app.indexOf(ini); assert.ok(i >= 0, 'bloco V186');
  const fimM = 'window.LENHA_QUIT_V186={controle:controleQ,classeForma:classeFormaQ,classeProd:classeProdQ,ratear:ratearQ};}';
  const j = app.indexOf(fimM, i); assert.ok(j > i, 'fim do bloco V186');
  const bloco = app.slice(i, j + fimM.length);
  /* só leitura: nada grava, apaga, navega ou muda cálculo existente */
  for (const proibido of ['gravar(', 'apagar(', 'gravarRegistro(', 'bucketPut(', 'registrarLog(', 'salvarOpV(', 'localStorage', 'fetch(', 'location.hash', 'finVenda=', 'DATA.compras.push', '.pagamentos.push'])
    assert.ok(!bloco.includes(proibido), 'o relatório não pode usar ' + proibido);
  /* atalho no Setor da Lenha, com a mesma permissão dos relatórios */
  assert.ok(app.includes("['#/lenhaQuitacao','recibo','Controle de pagamentos e quitação',['lenhaQuitacao'],'relvendas']") && app.includes("['lenhaQuitacao','rc_lenha_quit','mes']") && app.includes('lenhaQuitacao:PERM.relvendas'), 'atalho no menu da Lenha');
  /* roda o relatório com dados de exemplo (os do pedido: R$ 5.000,00 quitados por várias modalidades) */
  const r2 = (v) => Math.round((+v || 0) * 100) / 100;
  const fData = (d) => (d ? String(d).split('-').reverse().join('/') : '');
  const fMoeda = (v) => 'R$ ' + r2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const creds = {
    'u:ab1': { id: 'u:ab1', man: false, data: '2026-11-05', qtd: 100, un: 'L', prod: 'Diesel S500', valor: 800, sobra: 0 },
    'p:bt1': { id: 'p:bt1', prodPag: true, data: '2026-11-06', qtd: 2, un: 'par', prod: 'Bota de segurança', valor: 200, rec: { itemId: 'i-bota' }, sobra: 0 },
    'a:s1': { id: 'a:s1', prodPag: true, almSaida: true, data: '2026-11-07', prod: 'itens', valor: 300, rec: { pagLenha: { itens: [{ itemId: 'i-luva', nome: 'Luva de raspa', qtd: 4, unidade: 'par', preco: 25 }, { itemId: 'i-cap', nome: 'Capacete', qtd: 2, unidade: 'un', preco: 100 }] } }, sobra: 0 },
    'u:ab9': { id: 'u:ab9', man: false, data: '2026-11-20', qtd: 20, un: 'L', prod: 'Diesel S500', valor: 150, sobra: 150 },
  };
  const c1 = { id: 'c1', numero: 12, data: '2026-11-03', total: 5000, pagamentos: [
    { id: 'p1', data: '2026-11-10', valor: 2000, forma: 'PIX', contaId: 'b1' }, { id: 'p2', data: '2026-11-10', valor: 1000, forma: 'Dinheiro', contaId: 'cx' },
    { id: 'p3', data: '2026-11-11', valor: 500, forma: 'Cheque', contaId: 'b1' }, { id: 'p4', data: '2026-11-11', valor: 999, forma: 'PIX', contaId: 'b1', estornado: { motivo: 'erro' } }],
    abatimentos: [{ srcId: 'cb:a:s1', valor: 300, acertoNumero: 3 }] };
  const c2 = { id: 'c2', numero: 13, data: '2026-11-15', total: 1000, pagamentos: [
    { id: 'p5', data: '2026-11-16', valor: 300, forma: 'Transferência bancária', contaId: 'b1' }, { id: 'p6', data: '2026-11-16', valor: 100, forma: 'BOTA', contaId: '' },
    { id: 'p7', data: '2026-11-17', valor: 50, forma: 'Baixa por ajuste de saldo', semDinheiro: true }, { id: 'p8', data: '2026-11-17', valor: 60, forma: 'Combustível da fábrica', semDinheiro: true, consumoId: 'x' }],
    abatimentos: [{ srcId: 'ac:1', valor: 40, acertoNumero: 4, origem: 'Lenha molhada' }] };
  const fin = { c1: { saldo: 200, combPartes: [{ id: 'u:ab1', valor: 800 }, { id: 'p:bt1', valor: 200 }] }, c2: { saldo: 250, adtPartes: [{ tituloId: 't-adt', valor: 200 }] } };
  const conta = { fid: 'f1', nome: 'Fornecedor Exemplo', credAdt: 70,
    ents: [{ tipo: 'entrega', c: c1, id: 'c1', numero: 12, data: c1.data, venc: '2026-12-20', bruto: 5000, saldo: 200, status: 'Parcial', qtdTxt: '50 m³' }, { tipo: 'entrega', c: c2, id: 'c2', numero: 13, data: c2.data, venc: '2026-11-20', bruto: 1000, saldo: 250, status: 'Vencido', qtdTxt: '10 m³' }],
    tits: [{ tipo: 'titulo', t: { id: 't1', pagamentos: [{ id: 'p9', data: '2026-11-21', valor: 380, forma: 'Dinheiro' }] }, id: 't1', numero: 7, data: '2026-11-18', venc: '2026-11-25', desc: 'Frete da lenha', bruto: 400, saldo: 0, vencido: false }] };
  const RELS_V = [];
  const window = { CPL_LENHA: { contas: () => [conta] }, CB_LENHA: { credPorId: (id) => creds[id] || null, aloc: () => ({ porForn: { f1: { creds: Object.values(creds) } } }) }, COMB_V62: 'Combustível da fábrica', PERMUTA_V48: 'Milheiros (tijolos)', formaSemDinheiroV62: (f) => f === 'Combustível da fábrica' };
  const DATA = { almItens: [{ id: 'i-bota', nome: 'Bota de segurança', categoria: 'EPI' }, { id: 'i-luva', nome: 'Luva de raspa', categoria: 'EPI' }, { id: 'i-cap', nome: 'Capacete', categoria: 'EPI' }],
    fTitulos: [{ id: 't-adt', pagamentos: [{ id: 'pa', data: '2026-11-01', valor: 270, forma: 'PIX' }] }] };
  new Function('RELS_V', 'window', 'DATA', 'FV', 'semAcento', 'soma', 'round2', 'fData', 'fMoeda', 'fQtd', 'fNumV', 'finVenda', 'noPeriodoV', 'periodoTxtV', 'hoje', 'pode', bloco)(
    RELS_V, window, DATA, ['rapido', 'periodo'], (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0), r2, fData, fMoeda, (v) => String(v), (n) => String(n),
    (c) => fin[c.id] || { saldo: 0 }, (d, U) => (!U.ini || d >= U.ini) && (!U.fim || d <= U.fim), () => 'novembro', () => '2026-12-04', () => true);
  assert.equal(RELS_V.length, 1); const R = RELS_V[0];
  assert.equal(R.id, 'rc_lenha_quit'); assert.ok(R.s({ setor: 'lenha' }) && !R.s({ setor: 'combustivel' }), 'só no Setor da Lenha');
  assert.deepEqual(R.f, ['rapido', 'periodo', 'fornecedor'], 'filtros de período e de favorecido');
  const res = R.b({ setor: 'lenha', ini: '2026-11-01', fim: '2026-11-30', fornecedor: '' });
  assert.deepEqual(res.cols.map((c) => c.l), ['Data', 'Favorecido', 'Obrigação', 'Valor bruto', 'Pix', 'Dinheiro', 'Cheque', 'Outras formas financeiras', 'Combustível', 'EPIs', 'Botas', 'Outros descontos', 'Total quitado', 'Líquido pago (dinheiro)', 'Saldo pendente', 'Situação', 'Avisos']);
  const [a, b, t] = res.rows; const pega = (r) => ['bruto', 'pix', 'din', 'chq', 'fin', 'comb', 'epi', 'bota', 'out', 'quit', 'liq', 'saldo', 'dif'].map((k) => r[k]);
  /* o exemplo do pedido: 5.000 = Pix 2.000 + dinheiro 1.000 + cheque 500 + combustível 800 + EPIs 300 + botas 200 + 200 a pagar; estornado fora */
  assert.deepEqual(pega(a), [5000, 2000, 1000, 500, 0, 800, 300, 200, 0, 4800, 3500, 200, 0]);
  assert.equal(a.sit, 'Pago em parte'); assert.ok(/falta pagar R\$ 200,00/.test(a.obs) && a._go === '#/compra/c1');
  /* formas escritas à mão ("BOTA"), ajuste sem dinheiro, combustível da fábrica, desconto do acerto e adiantamento em Pix */
  assert.deepEqual(pega(b), [1000, 200, 0, 0, 300, 60, 0, 100, 90, 750, 500, 250, 0]);
  assert.equal(b.sit, 'Vencido'); assert.ok(/VENCIDO desde 20\/11\/2026/.test(b.obs));
  /* compromisso quitado por valor menor: a diferença aparece, não some */
  assert.deepEqual(pega(t), [400, 0, 380, 0, 0, 0, 0, 0, 0, 380, 380, 0, 20]); assert.equal(t.sit, 'Quitado'); assert.ok(/DIFERENÇA: R\$ 20,00/.test(t.obs));
  for (const r of res.rows) assert.equal(r2(r.pix + r.din + r.chq + r.fin + r.comb + r.epi + r.bota + r.out), r.quit, 'as modalidades fecham com o total quitado');
  const [resumo, porForn, itens, pend, livres] = res.extras; const item = (l) => (resumo.itens.find((x) => x[0].startsWith(l)) || [])[1];
  assert.equal(item('Total geral das obrigações'), 'R$ 6.400,00'); assert.equal(item('Total pago via Pix'), 'R$ 2.200,00'); assert.equal(item('Total pago em dinheiro'), 'R$ 1.380,00');
  assert.equal(item('Total pago em cheque'), 'R$ 500,00'); assert.equal(item('Total em outras formas financeiras'), 'R$ 300,00'); assert.equal(item('Total efetivamente desembolsado'), 'R$ 4.380,00');
  assert.equal(item('Total descontado em combustível'), 'R$ 860,00'); assert.equal(item('Total referente a EPIs'), 'R$ 300,00'); assert.equal(item('Total referente a botas'), 'R$ 300,00');
  assert.equal(item('Total de outros descontos'), 'R$ 90,00'); assert.equal(item('Total quitado sem saída de dinheiro'), 'R$ 1.550,00'); assert.equal(item('Total quitado (dinheiro'), 'R$ 5.930,00');
  assert.equal(item('Saldo pendente'), 'R$ 450,00'); assert.equal(item('Diferença entre o valor bruto e o desembolsado'), 'R$ 2.020,00'); assert.equal(item('Diferenças a conferir'), 'R$ 20,00');
  assert.equal(porForn.rows.length, 1); assert.equal(porForn.rows[0].bruto, 6400); assert.equal(porForn.rows[0].liq, 4380); assert.equal(porForn.rows[0].n, 3);
  /* cada desconto, fornecimento ou outra forma com a sua descrição (materiais dos EPIs, litros do combustível); Pix, dinheiro e cheque não se repetem */
  const D = (mod) => itens.rows.filter((x) => x.mod === mod).map((x) => [x.desc, x.valor]);
  assert.deepEqual(D('EPIs'), [['4 par de Luva de raspa em 07/11/2026', 100], ['2 un de Capacete em 07/11/2026', 200]]);
  assert.deepEqual(D('Botas'), [['2 par de Bota de segurança em 06/11/2026', 200], ['BOTA em 16/11/2026', 100]]);
  assert.deepEqual(D('Combustível'), [['Combustível em 05/11/2026: bomba da fábrica, 100 L de Diesel S500', 800], ['Combustível da fábrica em 17/11/2026', 60]]);
  assert.deepEqual(D('Outras formas financeiras'), [['Transferência bancária em 16/11/2026', 300]]);
  assert.deepEqual(D('Outros descontos e compensações'), [['Baixa por ajuste de saldo em 17/11/2026', 50], ['Desconto do acerto nº 4 · Lenha molhada', 40]]);
  assert.deepEqual(D('Pix'), [['Adiantamento: PIX em 01/11/2026', 200]]); assert.equal(D('Dinheiro').length + D('Cheque').length, 0);
  assert.equal(pend.rows.length, 3);
  /* crédito sobrando (combustível a mais e adiantamento) fica à parte, sem entrar em nenhuma obrigação */
  assert.deepEqual(livres.rows.map((x) => [x.tipo, x.valor]), [['Adiantamento pago (dinheiro que já saiu)', 70], ['Combustível', 150]]);
  /* filtros: fora do período não entra; sem lançamento, nada é inventado */
  assert.equal(R.b({ setor: 'lenha', ini: '2026-12-01', fim: '2026-12-31', fornecedor: '' }).rows.length, 0);
  assert.equal(R.b({ setor: 'lenha', ini: '2026-11-01', fim: '2026-11-30', fornecedor: 'outro' }).rows.length, 0);
  const L = window.LENHA_QUIT_V186; assert.deepEqual(L.ratear(100, [1, 1, 1]), [33.33, 33.33, 33.34]);
  assert.equal(L.classeForma('Depósito bancário', false), 'fin'); assert.equal(L.classeForma('Milheiros (tijolos)', true), 'out'); assert.equal(L.classeProd('Enxada', ''), 'out'); assert.equal(L.classeProd('Botina nº 42', ''), 'bota');
});

/* ---------- V200: excluir o que foi lançado no Estoque do Combustível (07/12/2026) ---------- */
teste('excluir-combustivel', 'V200: Estoque do Combustível: cada entrada e movimentação mostra quando foi lançada e tem Excluir, com pergunta antes de apagar; usa a exclusão e as travas de sempre', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ================= V200 (07/12/2026, pedido do Jeferson): excluir com facilidade o que foi lançado no Combustível'); assert.ok(i >= 0, 'bloco V200');
  const j = app.indexOf('function telaEstoqueCmbV(c,s){', i); assert.ok(j > i, 'fim do bloco V200');
  const bloco = app.slice(i, j);
  /* pergunta antes de apagar, no padrão do sistema */
  assert.ok(bloco.includes("confirmar('Tem certeza que deseja excluir?'") && bloco.includes("ok:'Sim, excluir',perigo:true"), 'pergunta antes de apagar');
  assert.ok(bloco.indexOf('await confirmar(') < bloco.indexOf('await apagar('), 'a pergunta vem antes do apagar');
  /* mesmas travas e histórico da exclusão de sempre */
  for (const peca of ['preExcluirV51(mod,r)', 'pe.bloq', "pode(mod,'e')", "registrarLog(mod,r.id,'excluiu')", 'pe.depois']) assert.ok(bloco.includes(peca), 'usa ' + peca);
  /* não deixa o saldo ficar negativo ao apagar uma entrada que já foi usada */
  assert.ok(bloco.includes('x.d>0&&x.para<-1e-9') && bloco.includes('Não dá para excluir'), 'barra entrada já usada');
  /* sem navegação direta */
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V200 não pode usar ' + proibido);
  /* a tela: data e hora do lançamento e botão Excluir nas duas listas */
  const tela = app.slice(j, app.indexOf('function telaEstoqueV(el){', j)); assert.ok(tela.length > 1000, 'tela do estoque');
  assert.ok(tela.includes('Lançada em ${esc(quandoLancouV200(x))}') && tela.includes("Lançado em '+esc(quandoLancouV200({em:x.em}))"), 'mostra quando foi lançado nas duas listas');
  assert.ok(tela.includes('data-ceex="estoqueMov:${esc(x.id)}"') && tela.includes('data-ceex="${mx}:${esc(x.id)}"'), 'botão Excluir nas duas listas');
  assert.ok(tela.includes("!x.aj&&pode('estoqueMov','e')"), 'entrada que veio do Almoxarifado não é excluída por aqui');
  assert.ok(tela.includes('e.preventDefault();e.stopPropagation();'), 'Excluir dentro da linha não abre o lançamento');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-excluir-combustivel.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V210: Reabastecimento Barro × Extração do barro (08/12/2026) ---------- */
teste('diesel-barro', 'V210: Reabastecimento do diesel S10 do barro no Combustível e saldo único na Extração: estoque calculado do histórico, sem segundo lançamento, saída espelhada sem duplicar, regra do servidor só para esse item, com reversão', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ================= V210 · Reabastecimento Barro × Extração do barro'); assert.ok(i >= 0, 'bloco V210');
  const j = app.indexOf('/* ================= rotas =================', i); assert.ok(j > i, 'fim do bloco V210');
  const bloco = app.slice(i, j);
  /* histórico no mesmo cadastro do barro (sem tabela paralela) e saldo sempre calculado */
  assert.ok(app.includes("barroDsl:'dsl'"), 'tipo dsl na coleção do barro');
  for (const peca of ['function estoqueDsl(', 'function movsDsl(', 'function sincSaidaDsl(', 'function divergDsl(', 'function corrigirDsl(', 'function faltaDsl(']) assert.ok(bloco.includes(peca), 'tem ' + peca);
  assert.ok(!/saldoDsl\s*=|estoqueAtualDsl\s*=/.test(bloco), 'o saldo não é guardado, só calculado');
  /* saída da extração: id fixo (não duplica) e anulação em vez de apagar o histórico */
  assert.ok(bloco.includes("'sx-'+") || bloco.includes('"sx-"+') || bloco.includes('`sx-${'), 'saída espelhada com id fixo sx-<extração>');
  assert.ok(bloco.includes('anulada'), 'saída anulada, não apagada');
  /* sem saldo negativo sem autorização, e quem autoriza é só administração/gerência */
  assert.ok(bloco.includes('const autOk=') && bloco.includes('const podeAut=') && app.includes('!autOk(d)'), 'autorização para saldo negativo (só administração/gerência, com motivo)');
  /* tela, permissão e menu do Combustível */
  assert.ok(bloco.includes('TELAS_V.rebBarro') && bloco.includes("ROTAS_SETOR.push('rebBarro')") && bloco.includes('PERM.rebBarro'), 'tela, rota e permissão');
  assert.ok(app.includes("['#/rebBarro','bomba','Chegada de diesel do barro',['rebBarro'],'rebBarro']"), 'item no menu do Combustível');
  assert.ok(app.includes("'Compra de combustível do barro','Chegada de diesel do barro','Despesa com combustível','Despesas de entrega'"), 'opção no alto da barra do Combustível (V342: depois dos botões que valem para os dois setores)');
  /* seis indicadores do Reabastecimento e o indicador 2 da Extração */
  for (const nome of ['Estoque atual', 'Última quantidade recebida', 'Último recebimento', 'Total recebido', 'Consumo registrado', 'Saldo do mês']) assert.ok(bloco.includes(nome), 'indicador ' + nome);
  assert.ok(app.includes("DSL_CTX+' · tanque do barro'") && app.includes("'#/rebBarro':'javascript:void 0'"), 'cartão 2 da Extração ligado ao Reabastecimento (V245: rótulo pelo combustível em foco)');
  /* a extração lança e remove a saída junto com o próprio lançamento */
  const sx = app.indexOf('async function salvarX('); assert.ok(sx > 0, 'salvarX');
  assert.ok(app.slice(sx, sx + 9000).includes('sincSaidaDsl(rec)'), 'salvar a extração espelha a saída');
  const ex = app.indexOf('async function excluirX('); assert.ok(ex > 0, 'excluirX');
  assert.ok(app.slice(ex, ex + 3000).includes('sincSaidaDsl(null,e.id)'), 'excluir a extração anula a saída');
  /* sem navegação direta no bloco novo */
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V210 não pode usar ' + proibido);
  /* servidor: só o item dsl do barro abre para o módulo Combustível; reversão descrita e arquivada */
  /* (o pacote da nuvem não leva a pasta supabase/: aqui só confere quando ela existe, como as outras migrações) */
  if (existsSync(join(RAIZ, 'supabase/migrations/20261208120000_seg_diesel_barro.sql'))) {
    const mig = ler('supabase/migrations/20261208120000_seg_diesel_barro.sql');
    assert.ok(mig.includes("when 'dsl' then array['compras']") && mig.includes("p_item->>'jbt' = 'dsl'"), 'regra do servidor limitada ao item dsl');
    assert.ok(mig.includes('select seg.fazer_copia()') && mig.includes('20261208120000_seg_diesel_barro.down.sql'), 'cabeçalho com a cópia de segurança e a reversão');
    const down = ler('supabase/migrations/20261208120000_seg_diesel_barro.down.sql');
    const downSql = down.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    assert.ok(downSql.includes('seg.leitura_item') && downSql.includes('seg.escrita_item') && !downSql.includes("'dsl'"), 'reversão devolve as regras anteriores (sem o tipo dsl)');
  }
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-diesel-barro.mjs'), 'teste no navegador roda na conferência automática');
});

/* ---------- V214: comprovante primeiro, lançamento depois (08/12/2026) ---------- */
teste('comprovante-primeiro', 'V214: tocar num lançamento abre primeiro o comprovante (Ver lançamento / Editar embaixo), em todos os setores; só leitura; navegação só pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  assert.equal(app.split('<script id="comprovante-primeiro-v214">').length - 1, 1, 'bloco V214 uma vez só');
  assert.equal(app.split('<style id="comprovante-primeiro-v214-css">').length - 1, 1, 'estilo V214 uma vez só');
  const i = app.indexOf('<script id="comprovante-primeiro-v214">'); const j = app.indexOf('</script>', i); assert.ok(j > i, 'fim do bloco V214');
  const bloco = app.slice(i, j);
  /* o componente e o que ele oferece */
  assert.ok(bloco.includes('window.JB_COMP1=Object.freeze('), 'componente global congelado');
  for (const f of ['primeiro', 'primeiroOp', 'abrirMov', 'abrirObrigPrimeiro', 'abrir', 'fechar', 'rota', 'consumirVer']) assert.ok(new RegExp('\\b' + f + '\\b').test(bloco.slice(bloco.indexOf('window.JB_COMP1='))), 'JB_COMP1.' + f);
  for (const t of ['Ver lançamento', 'Editar', 'Imprimir', 'PDF', 'Compartilhar', 'Excluir']) assert.ok(bloco.includes(t), 'botão ' + t);
  /* só leitura: o bloco não grava nada por conta própria e usa o modelo de documento de sempre */
  assert.ok(bloco.includes('J.fazerDoc(mod,id)'), 'usa o modelo de documento do V120 (JB_DOCL.fazerDoc)');
  for (const gravar of ['upsert(', 'salvarRegistro(', 'DATA.' + 'push(']) assert.ok(!bloco.includes(gravar), 'o comprovante não grava: ' + gravar);
  /* navegação só pelo JBNAV: ler location.hash pode, atribuir não */
  assert.equal((bloco.match(/location\.hash\s*=(?!=)/g) || []).length, 0, 'bloco V214 não atribui location.hash (use JBNAV.ir)');
  for (const proibido of ['location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V214 não pode usar ' + proibido);
  /* ligações no programa: funil da rota, formulário só para ver, Movimentações, Produção, páginas de venda/compra e Financeiro */
  assert.ok(app.includes('JB_COMP1.primeiro(r.mod,r.id)') && app.includes('JB_COMP1.rota()'), 'funil em navegar()');
  assert.ok(app.includes('JB_COMP1.consumirVer(mod,id)') && app.includes('data-acao="editarV214"'), 'abrirRegistro: Ver lançamento só leitura + Editar');
  assert.ok(app.includes('JB_COMP1.primeiroOp(O,v)'), 'páginas de venda e compra');
  assert.ok(app.includes('JB_COMP1.abrirMov(r)'), 'Movimentações (V151)');
  assert.ok(app.includes('resumoNovo(r)') && app.includes('blocoCarga(c)'), 'Produção (V201) usa o comprovante');
  assert.ok(bloco.includes('abrirObrigPrimeiro'), 'compromissos do Financeiro');
  /* chave de desligar */
  assert.ok(bloco.includes('JB_SEM_COMP1') && bloco.includes('jb_sem_comp1'), 'chave de desligar');
  /* documentação e teste no navegador */
  /* (o pacote da nuvem não leva docs/, scripts/testar-* nem .github/: só se confere quando é o repositório completo) */
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) {
    assert.ok(existsSync(join(RAIZ, 'docs/comprovante-primeiro-v214.md')), 'documentação da V214');
    assert.ok(existsSync(join(RAIZ, 'scripts/testar-comprovante-primeiro.mjs')), 'teste no navegador da V214');
    assert.ok(ci.includes('node scripts/testar-comprovante-primeiro.mjs'), 'teste no navegador roda na conferência automática');
  }
});

/* ---------- V218: a janela do lançamento e o comprovante mais bonitos (08/12/2026) ---------- */
teste('vidro', 'V218: janela do lançamento mais bonita e profissional só no visual novo (Vidro claro), com tudo o que ela já tinha; comprovante um pouco mais bonito, mesmos textos e botões; aba Dados não apaga mais o formulário', () => {
  const app = ler('app/jb-gestao.html');
  assert.equal(app.split('<style id="v218-lancamento-janela">').length - 1, 1, 'estilo da janela V218 uma vez só');
  assert.equal(app.split('<style id="v218-comprovante-css">').length - 1, 1, 'estilo do comprovante V218 uma vez só');
  const bloco = (id) => { const i = app.indexOf('<style id="' + id + '">'); const j = app.indexOf('</style>', i); assert.ok(i >= 0 && j > i, 'bloco ' + id); return app.slice(app.indexOf('>', i) + 1, j); };
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regrasDe = (css) => { const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1'); return [...limpo.matchAll(/([^{}]+)\{([^{}]*)\}/g)]; };
  /* janela: tudo começa com html.vis-vc (o visual de sempre não muda); a única exceção é esconder o ícone novo fora do visual novo */
  const css = bloco('v218-lancamento-janela'); const regras = regrasDe(css); assert.ok(regras.length > 100, 'regras lidas: ' + regras.length);
  const fora = [];
  for (const r of regras) for (const sel of partes(r[1])) if (!/^html\.vis-vc(\s|$|\.)/.test(sel)) fora.push(sel);
  assert.deepEqual([...new Set(fora)], ['.v218-ic'], 'só o ícone novo tem regra fora do visual novo (para ficar escondido): ' + fora.join(' | '));
  assert.ok(regras.some((r) => partes(r[1]).includes('.v218-ic') && /^\s*display\s*:\s*none\s*$/.test(r[2])), 'o ícone novo começa escondido');
  /* nada some, nada fica sem clique, nada vem de fora */
  assert.ok(!/visibility\s*:|pointer-events|opacity\s*:|url\(|@import/.test(css), 'nada travado, invisível nem buscado de fora');
  const somem = regras.filter((r) => /display\s*:\s*none/.test(r[2])).flatMap((r) => partes(r[1]));
  assert.deepEqual([...new Set(somem)], ['.v218-ic'], 'nenhuma regra da V218 esconde controle: ' + somem.join(' | '));
  assert.ok(!/\[hidden\]/.test(css.replace(/\.cmp:not\(\[hidden\]\)/g, '').replace(/\.jan-sujo:not\(\[hidden\]\)/g, '')), 'a V218 não mexe no atributo hidden (só lê, em .cmp e .jan-sujo, para saber se o selo está aparecendo)');
  /* o programa: só o janLigar mudou (subtítulo em partes com o MESMO texto, modo, ícone) e a aba Dados */
  assert.ok(app.includes("v.setAttribute('data-jmodo',jm);") && app.includes('class="v218-ic" aria-hidden="true"'), 'janLigar: modo da janela e ícone decorativo');
  assert.ok(app.includes('<span class="jan-sub-m">${esc(M.titulo||\'\')}</span>') && app.includes("'novo lançamento':o.ro?'somente consulta':'editando registro'"), 'janLigar: o subtítulo diz o mesmo de sempre');
  assert.ok(app.includes("if(t.dataset.aba==='0')return;   /* V218:"), 'aba Dados só volta a mostrar o formulário');
  assert.ok(!/MutationObserver/.test(css) && !/<script id="v218/.test(app), 'sem observador novo: a V218 não tem script próprio');
  /* comprovante: só aparência (cores, bordas, espaços); nada escondido; sem vermelho fixo no foco */
  const ccss = bloco('v218-comprovante-css'); const cr = regrasDe(ccss); assert.ok(cr.length > 40, 'regras do comprovante: ' + cr.length);
  for (const r of cr) for (const sel of partes(r[1])) assert.ok(/^\.cpv-veu(\s|$|\.|:)/.test(sel), 'regra do comprovante fora do .cpv-veu: ' + sel);
  assert.ok(!/display\s*:\s*none|visibility\s*:|pointer-events|opacity\s*:|url\(|@import|content\s*:\s*"[^"]/.test(ccss.replace(/content:"";|content:counter\(cpvs\);/g, '')), 'o comprovante não esconde nada, não busca nada de fora e não troca texto');
  assert.ok(!/200\s*,\s*16\s*,\s*26/.test(ccss) && ccss.includes('--cpv-anel:var(--anel,'), 'o anel de foco do comprovante vem do tema, não de um vermelho fixo');
  assert.ok(ccss.includes('#183756') && ccss.includes('.cpv-veu .cpv-st{'), 'comprovante no padrão da Ficha (azul-marinho) e selo neutro no lugar do azul solto');
  assert.ok(!ccss.includes('text-transform'), 'o comprovante não muda caixa de texto (o texto copiado é o mesmo)');
  /* o comprovante da V214 segue como era: textos e botões */
  const v214 = app.slice(app.indexOf('<script id="comprovante-primeiro-v214">'), app.indexOf('</script>', app.indexOf('<script id="comprovante-primeiro-v214">')));
  for (const d of ['data-cpv-ver', 'data-cpv-ed', 'data-cpv-imp', 'data-cpv-pdf', 'data-cpv-share', 'data-cpv-doc', 'data-cpv-del']) assert.ok(v214.includes(d), 'comprovante: ' + d);
  /* (o pacote da nuvem não leva docs/, scripts/testar-* nem .github/: só se confere quando é o repositório completo) */
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) {
    assert.ok(existsSync(join(RAIZ, 'docs/lancamento-janela-v218.md')), 'documentação da V218');
    assert.ok(existsSync(join(RAIZ, 'scripts/testar-lancamento-janela-v218.mjs')), 'teste no navegador da V218');
    assert.ok(ci.includes('node scripts/testar-lancamento-janela-v218.mjs'), 'teste no navegador roda na conferência automática');
  }
});

teste('diesel-barro', 'V215: Compra de diesel do barro (orçamento → compra → chegada): módulo próprio e separado, botões iguais nos dois setores, compra só entra no estoque pela chegada, sem conta no Financeiro (V233)', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ---------- V215 · Compra de diesel do barro'); assert.ok(i >= 0, 'bloco V211');
  const j = app.indexOf('/* ================= rotas =================', i); assert.ok(j > i, 'fim do bloco V215');
  const bloco = app.slice(i, j);
  /* compra não mexe no estoque: fica fora de dsl() e o saldo continua só do histórico de movimentos */
  assert.ok(app.includes("const dsl=()=>dslTodos().filter(x=>x.tipo!=='compra'&&combDe(x)===DSL_CTX)"), 'a compra não entra na conta do estoque (V245: e só o combustível em foco)');
  assert.ok(app.includes("const comprasDsl=()=>dslTodos().filter(x=>x.tipo==='compra'&&combDe(x)===DSL_CTX)"), 'compras lidas do mesmo histórico do diesel do barro (sem tabela paralela; V245: por combustível)');
  /* situação derivada dos recebimentos: nunca gravada como Recebido/Parcial */
  assert.ok(bloco.includes('function statusCB(') && bloco.includes('const recebidoCB='), 'situação calculada pelos recebimentos ligados');
  assert.ok(!/status\s*:\s*'(Recebido|Parcial)'/.test(bloco), 'Recebido e Parcial nunca são gravados');
  /* V233: a compra fica só no Setor do Barro: não cria conta a pagar no Financeiro (e, por isso, não entra na DRE) */
  assert.ok(!bloco.includes('tituloCB') && !bloco.includes("gravarRegistro('fTitulos'") && !bloco.includes("gravar('fTitulos'") && !bloco.includes('compraBarroId:c.id'), 'V233: a compra do diesel do barro não cria conta no Financeiro');
  assert.ok(!bloco.includes("'conta','Ver conta a pagar'"), 'V233: sem botão Ver conta a pagar');
  assert.ok(bloco.includes("if(atual.status!=='Orçamento')return atual"), 'comprar duas vezes não cria outra conta');
  /* tela, rota, permissão (a mesma do Reabastecimento), menu e busca */
  assert.ok(bloco.includes('TELAS_V.compraBarro') && bloco.includes("ROTAS_SETOR.push('compraBarro')") && bloco.includes('PERM.compraBarro'), 'tela, rota e permissão da compra');
  assert.ok(app.includes("['#/compraBarro','carrinho','Compra de combustível do barro',['compraBarro'],'compraBarro']") && app.includes("'Consumo de combustível do barro','Compra de combustível do barro','Chegada de diesel do barro'"), 'opção Compra de combustível do barro junto das telas do barro');
  assert.ok(app.includes("'#/compraBarro','carrinho','Compra de combustível do barro'"), 'a busca encontra Compra de combustível do barro');
  /* os mesmos botões nos dois setores: Novo abastecimento de combustível do barro, Nova compra de combustível do barro e Lançar consumo */
  assert.ok(bloco.includes('function acoesDslBarro(') && bloco.includes('Receber diesel do barro') && bloco.includes('Nova compra de combustível do barro') && bloco.includes('Lançar consumo'), 'botões de quem não lança no Setor de Combustível (V342: os outros usam Novo abastecimento e Nova compra)');
  assert.ok(app.includes("acoesDslBarro('reb')") && app.includes("acoesDslBarro('ext')") && bloco.includes("acoesDslBarro('compra')"), 'botões nas três telas (Reabastecimento, Extração e Compra)');
  /* o estoque aparece zerado antes da primeira compra: sem traço, e a opção "do tanque do barro" sempre disponível */
  assert.ok(app.includes("'zerado · aguardando a compra do diesel'"), 'cartão da Extração mostra 0 L com explicação');
  /* tela inicial do Combustível: indicador do diesel do barro (0 L até a primeira chegada) e os botões, acrescentados sem mexer na tela de antes */
  assert.ok(bloco.includes('function inicioDslBarro(') && bloco.includes("if(s==='combustivel')inicioDslBarro(c)") && bloco.includes('const ini0=inicioConsumoV'), 'início do Combustível ganha o indicador e os botões do diesel do barro');
  assert.ok(bloco.includes("DSL_CTX+' · tanque do barro'") && bloco.includes("acoesDslBarro('ini')"), 'indicador e botões na tela inicial do Combustível (V245: rótulo pelo combustível em foco)');
  /* sem navegação direta no bloco novo */
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V215 não pode usar ' + proibido);
});

teste('diesel-barro', 'V219: Consumo do barro dentro do Combustível (máquina, litros e custo): uma saída do mesmo histórico do tanque, que a linha da máquina na Extração puxa sozinha; preço do litro pela média das compras; anular em vez de apagar', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ---------- V219 · Consumo do barro dentro do Setor de Combustível'); assert.ok(i >= 0, 'bloco V219');
  const j = app.indexOf('/* Tela inicial do Setor de Combustível (pedido do Jeferson, 08/12/2026)', i); assert.ok(j > i, 'fim do bloco V219');
  const bloco = app.slice(i, j);
  /* é uma saída do mesmo histórico do tanque (sem tabela paralela), com máquina, preço e custo gravados */
  for (const peca of ['function ehAbastDsl(', 'function abastTanqueDe(', 'function custoTanque(', 'function precoTanqueL(', 'function telaAbast(', 'function salvarAB(', 'function anularAB(', 'function blocoAbastExt(']) assert.ok(bloco.includes(peca), 'tem ' + peca);
  assert.ok(bloco.includes("tipo:'saida',origem:'abastecimento'") && bloco.includes('precoL:pl') && bloco.includes('custo:r2(lit*pl)') && bloco.includes('localId:AB.localId'), 'a saída do tanque guarda origem, máquina, preço do litro e custo');
  assert.ok(!/saldoDsl\s*=|estoqueAtualDsl\s*=/.test(bloco), 'o saldo continua só calculado do histórico');
  /* a Extração puxa litros e custo da data para a linha da máquina; o histórico e o Reabastecimento mostram o lançamento */
  assert.ok(app.includes('const tk=abastTanqueDe(localId,data);') && app.includes('xs:xs.concat(tk.xs)'), 'abastDe soma o diesel tirado do tanque do barro');
  assert.ok(app.includes("nome:'Abastecimento de máquina'") && app.includes('ehAbastDsl(x)?\'Abastecimento anulado\''), 'o histórico do tanque mostra o abastecimento e o anulado');
  assert.ok(app.includes('${blocoAbastExt()}'), 'a Extração mostra os últimos abastecimentos com o custo');
  /* preço do litro do tanque (média das compras) também vale para a linha digitada "do tanque do barro" */
  assert.ok(app.includes("if(m.tanque===true)return comComb(combLinha(m),()=>precoTanqueL(m.localId).preco);return m.precoLitro!=null&&!rasc?0:precoDiesel(m.localId)"), 'a linha do tanque usa o preço do tanque do combustível da linha (V237/V245)');
  /* nada se apaga: anular com motivo; saldo negativo só com autorização */
  assert.ok(bloco.includes('anulada:true,motivoAnulada:mot') && bloco.includes('podeAut()') && bloco.includes("pedirMotivoV('Saldo negativo'"), 'anula em vez de apagar e saldo negativo só com autorização e motivo');
  /* tela, rota, permissão, menu, central e botões nos três lugares */
  assert.ok(app.includes('TELAS_V.abastBarro=') && bloco.includes("ROTAS_SETOR.push('abastBarro')") && bloco.includes('PERM.abastBarro'), 'tela, rota e permissão');
  assert.ok(app.includes("['#/abastBarro','ferramenta','Consumo de combustível do barro',['abastBarro'],'abastBarro']") && app.includes("'Central de lançamentos','Consumo de combustível do barro','Compra de combustível do barro'"), 'opção Consumo de combustível do barro no menu e no alto do Combustível');
  assert.ok(app.includes("add(vel345&&pode('abastBarro','e'),'#/abastBarro'"), 'ação na Central de lançamentos, só para quem ainda usa a tela antiga (V345)');
  assert.ok(app.includes('href="#/abastBarro">${ic(\'mais\')}Lançar consumo de combustível do barro') && app.includes("'Consumo do barro · hoje'"), 'botão e indicador do consumo na tela inicial do Combustível');
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V219 não pode usar ' + proibido);
  /* o diesel do barro tem preço próprio: digitado em cada lançamento, sem cair no preço do diesel da fábrica */
  const pt = bloco.slice(bloco.indexOf('function precoTanqueL('), bloco.indexOf('function resumoAbast('));
  assert.ok(!pt.includes('precoDiesel('), 'precoTanqueL não pode usar o preço do diesel da fábrica');
  assert.ok(bloco.includes('const precoAB=()=>r4(n0(AB.precoL));'), 'o preço do lançamento do barro é o que foi digitado');
  assert.ok(bloco.includes('id="abUsar"'), 'botão para usar a média das compras do barro');
});


teste('extracao-barro', 'V221: Extração do barro com controle por motorista e por máquina (hora-máquina): telas só leem os lançamentos, aluguel por hora da arrendada, atalhos no painel, navegação pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ================= V221 · Extração do barro: controle por motorista e por máquina'); assert.ok(i >= 0, 'bloco V221');
  const j = app.indexOf('/* ================= rotas =================', i); assert.ok(j > i, 'fim do bloco V221');
  const bloco = app.slice(i, j);
  /* só leitura: as telas novas não gravam nada (a fonte é o lançamento diário que já existe) */
  assert.ok(!/\bgravar\(|\bapagar\(|registrarLog\(/.test(bloco), 'as telas novas só leem os lançamentos');
  /* a ficha do motorista vem das carradas e dos fechamentos que já existem (mesma conta de Motoristas a pagar) */
  for (const t of ['function linhasMotC', 'function totMotC', 'itensPagar()', 'chavesFechadas()', 'sitFech(', 'function lancarCarradasDe', 'JBNAV.ir(\'#/barroExt/nova\')']) assert.ok(bloco.includes(t), 'ficha do motorista: ' + t);
  /* máquinas: a conta é a do custo do barro (custoExt), uma só */
  for (const t of ['function maqPeriodoC', 'custoExt(e).maqs', 'function novaMaquinaBarro', 'function fichaMaqC', 'function kpiHoraMaqC']) assert.ok(bloco.includes(t), 'máquinas: ' + t);
  /* V231: cadastro simples da máquina (fora do bloco só de leitura), sempre com o setor Barro */
  const cm = app.slice(app.indexOf('function cadMaqBarro('), app.indexOf('function valorHoraMaq('));
  assert.ok(cm.includes("setorTrabalho:'Barro'") && cm.includes("material:'Barro'") && !cm.includes('combPadraoId'), 'cadastro simples: setor Barro, material Barro, sem combustível');
  /* aluguel por hora da máquina arrendada: no custo, no lançamento (snapshot), no relatório e nas configurações */
  assert.ok(app.includes("const chm=h*(cm.v>0?cm.v:cm.m+(cm.p==='Arrendada'?cm.a:cm.d));out.maq+=chm;"), 'custoExt: valor da hora informado (V231) ou arrendada = manutenção + aluguel; própria = manutenção + depreciação');
  assert.ok(app.includes('aluguelHora:+x.aluguelHora||0,valorHora:+x.valorHora||0}});'), 'o lançamento guarda o aluguel e o valor por hora do dia');
  assert.ok(app.includes("aluguelHora:ar?a:0}"), 'configurações: aluguel só para a arrendada');
  assert.ok(app.includes('data-ck="aluguelHora"'), 'configurações: campo do aluguel por hora');
  assert.ok(app.includes("maqs:[]};\n const ops=new Set();let semNome=0;"), 'custoExt devolve a lista por máquina');
  /* rotas, permissões, abas, painel */
  assert.ok(/barroMotCtl:\{v:BV,e:\[\]\},barroMaq:\{v:BV,e:\[\]\}/.test(app), 'permissões das duas telas');
  assert.ok(app.includes("'barroPagar','barroJaz','barroMot','barroCac','barroOp','barroMotCtl','barroMaq'];"), 'as duas telas ficam dentro da Extração');
  assert.ok(app.includes("barroMotCtl:el=>{const r=lerRota();shellB(el,'barroMotCtl'") && app.includes("barroMaq:el=>{const r=lerRota();shellB(el,'barroMaq'"), 'rotas com a ficha por id');
  assert.ok(app.includes("{r:'#/barroMotCtl',m:'barroMotCtl'") && app.includes("{r:'#/barroMaq',m:'barroMaq'"), 'abas do setor');
  assert.ok(app.includes('${kpiHoraMaqC(xm,m)}') && app.includes("href:'#/barroMotCtl',ic:'pessoas',t:'Controle dos motoristas'") && app.includes("href:'#/barroMaq',ic:'frota',t:'Máquinas e hora-máquina'"), 'painel da Extração: cartão da hora-máquina e atalhos');
  assert.ok(!/location\.hash\s*=|location\.replace\(|history\.back\(/.test(bloco), 'navegação só pelo JBNAV');
});

teste('extracao-barro', 'V221: listas do barro só com as máquinas cadastradas para o Barro, nomes "de combustível do barro" nos botões e telas, fornecedor da compra do cadastro do Combustível com cadastro na hora', () => {
  const app = ler('app/jb-gestao.html');
  /* só as máquinas cadastradas com "Setor onde trabalha: Barro" (sem adivinhar pelo nome) */
  assert.ok(app.includes("const ehMaqBarro=l=>!!l&&l.setorTrabalho==='Barro'&&l.espelhoBarro!==true;"), 'máquina do barro = setor onde trabalha Barro (V253: sem o veículo criado sozinho para a caçamba)');
  assert.ok(app.includes("const maqsBarro=m=>DATA.locais.filter(l=>l.setor==='combustivel'&&((ehMaqBarro(l)&&l.situacao!=='Inativo')||(m&&l.id===m)));"), 'lista do barro mantém só a que já estava escolhida num lançamento antigo');
  assert.ok(app.includes('const optsMaq=m=>maqsBarro(m)') && app.includes('const L=maqsBarro().filter(l=>!usadas.has(l.id));'), 'lançar extração e consumo usam a lista do barro');
  assert.ok(app.includes('const maqs=maqsBarro().slice().sort('), 'custo-hora nas configurações: só as do barro');
  assert.ok(app.includes('Nenhuma máquina cadastrada no Barro ainda.') && app.includes('${avisoSemMaq()}'), 'aviso com o caminho para cadastrar quando não há máquina do barro');
  /* nomes: "do barro" no fim, nunca "barro" colado na frente do nome */
  for (const n of ['Novo abastecimento de combustível do barro', 'Nova compra de combustível do barro', 'Lançar consumo de combustível do barro', 'Chegada de diesel do barro', "l:'Compra de combustível do barro'", "l:'Consumo de combustível do barro'"]) assert.ok(app.includes(n), 'nome: ' + n);
  for (const velho of ['Novo abastecimento barro', 'Nova compra barro', 'Lançar consumo do barro', 'Reabastecimento barro', "l:'Compra barro'", "l:'Consumo barro'"]) assert.ok(!app.includes(velho), 'nome antigo some: ' + velho);
  /* fornecedor da compra: do cadastro do Combustível; cadastro na hora; mesmo nome não duplica */
  for (const peca of ['const fornsListaCB=()=>', "setor:'combustivel',tipoPessoa:", 'async function garantirFornCB(', 'function novoFornCB(', 'id="cbNovoForn"', "if(t.id==='cbNovoForn'){novoFornCB();return}", 'normNomeCB(f.nome)===k']) assert.ok(app.includes(peca), 'fornecedor da compra: ' + peca);
  assert.ok(app.includes('const forns=fornsListaCB();') && !app.includes('<label for="cbFornN">Ou o nome do fornecedor</label>'), 'a compra escolhe no cadastro (sem nome solto)');
});


teste('extracao-barro', 'V232: a compra do diesel do tanque do barro não entra em "Despesa com combustível" do Combustível (fica só no Setor do Barro) e a Extração do barro mostra "Abastecido hoje"', () => {
  const app = ler('app/jb-gestao.html');
  /* o critério: conta a pagar da compra do diesel do barro (campo compraBarroId ou código tbc-<compra>) */
  const linha = app.split('\n').find((l) => l.startsWith('window.ehTitDslBarro='));
  assert.ok(linha, 'existe o critério ehTitDslBarro');
  const ehTitDslBarro = new Function('window', linha + '; return window.ehTitDslBarro;')({});
  assert.equal(ehTitDslBarro({ id: 'tbc-abc', categoria: 'Combustíveis', compraBarroId: 'abc' }), true, 'compra do diesel do barro');
  assert.equal(ehTitDslBarro({ id: 'tbc-xyz' }), true, 'código tbc-');
  assert.equal(ehTitDslBarro({ id: 't1', categoria: 'Combustível para entrega' }), false, 'despesa de entrega continua valendo');
  assert.equal(ehTitDslBarro({ id: 't2', categoria: 'Combustíveis' }), false, 'outra despesa de combustível continua valendo');
  assert.equal(ehTitDslBarro(null), false, 'sem registro');
  /* os quatro lugares do Combustível usam o critério */
  assert.ok(app.includes("const ent=cb?(DATA.fTitulos||[]).filter(t=>!t.cancelado&&!ehTitDslBarro(t)&&"), 'painel do Combustível');
  assert.ok(app.includes('const ehDespComb=t=>!!t&&!t.cancelado&&!ehTitDslBarro(t)&&'), 'tela Despesa com combustível');
  assert.ok(app.includes("const ent=L('fTitulos').filter(t=>!t.cancelado&&!ehTitDslBarro(t)&&"), 'resumo do dia');
  assert.ok(app.includes('(DATA.fTitulos||[]).forEach(t=>{if(!t||t.cancelado||ehTitDslBarro(t))return;'), 'movimentações do Combustível');
  /* V233: a compra nova não cria mais conta; o critério fica para a conta antiga (tbc-) que possa existir */
  assert.ok(!app.includes('compraBarroId:c.id,pagamentos:[]'), 'a compra nova não gera conta a pagar');
  /* Extração do barro: cartão "Abastecido hoje" ao lado do estoque do tanque */
  const painel = app.slice(app.indexOf('function painelExtB('), app.indexOf('function painelExtB(') + 9000);
  assert.ok(painel.includes("'Abastecido hoje',esc(fL(R.l))") && painel.includes('resumoAbast(m).dia') && painel.indexOf("'Diesel S10 · tanque do barro'") < painel.indexOf("'Abastecido hoje'") && painel.indexOf("'Abastecido hoje'") < painel.indexOf("'Extraído em '"), 'cartão Abastecido hoje logo depois do estoque do tanque');
});


teste('requisicao-combustivel', 'V217: requisição do Almoxarifado para o Combustível já é uso: sai direto do estoque do setor, um registro só (a requisição), sem consumo duplicado e sem nada parado no estoque do setor', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ---------------- 8b. V217'); assert.ok(i >= 0, 'bloco V217 na V165');
  const j = app.indexOf('/* ligar um item do almoxarifado (já existente)', i); assert.ok(j > i, 'fim do bloco V217');
  const bloco = app.slice(i, j);
  /* o almoxarifado só perde a parte que saiu dele; o setor perde a parte da requisição (calculada, sem contador) */
  assert.ok(app.includes('o.sq+=(+l.qtd||0)-(+l.qtdSetor||0)'), 'o saldo do Almoxarifado desconta só a parte do Almoxarifado');
  assert.ok(app.includes('JB_ESTOQUE.usosNoSetor().forEach(x=>add(x.produtoId,x.qtd))'), 'o saldo do Combustível desconta o uso por requisição');
  assert.ok(bloco.includes('function usosNoSetor(') && bloco.includes('qtdSetorUn') && bloco.includes('DATA.almSaidas'), 'o uso vem da própria requisição (registro único)');
  assert.ok(!/gravar\(\s*'(consumos|estoqueMov)'/.test(bloco), 'a requisição não grava consumo nem movimentação à parte');
  /* destino Combustível: pelo nome do setor ou pela máquina do setor; sem finalidade não passa */
  assert.ok(bloco.includes('function destinoCombustivel(') && bloco.includes("l.setor===SETOR"), 'destino reconhecido pelo setor ou pela máquina');
  assert.ok(app.includes('Informe a finalidade: o que sai do estoque do Combustível entra como uso do setor.'), 'finalidade obrigatória quando sai do estoque do setor');
  /* concorrência: usa a versão do produto e recusa se outra pessoa mexeu */
  assert.ok(bloco.includes('async function reservarProdutos(') && app.includes('JE.reservarProdutos(pidsS,d._vers)'), 'trava de concorrência na requisição');
  assert.ok(app.includes('Outra pessoa mexeu no estoque do Combustível agora mesmo'), 'aviso quando outra pessoa mexeu');
  /* sem navegação direta no bloco novo e a janela de Transferir avisa */
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V217 não pode usar ' + proibido);
  assert.ok(app.includes('faça uma requisição para o Combustível: ela vale como uso'), 'Transferir avisa que uso é requisição');
  /* teste no navegador existe e roda na conferência automática (só no repositório completo: o pacote da nuvem não leva .github nem scripts/testar-*) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) {
    const ci = ler('.github/workflows/verificar.yml');
    assert.ok(ler('scripts/testar-requisicao-combustivel.mjs').includes('V217'), 'teste no navegador da V217');
    assert.ok(ci.includes('node scripts/testar-requisicao-combustivel.mjs'), 'teste no navegador roda na conferência automática');
  }
});

/* ---------- V222: veículo do dono (SW4 e Hilux) com Trabalho ou Passeio no abastecimento (08/12/2026) ---------- */
teste('veiculo-dono', 'V222: SW4 e Hilux saem de Veículo de terceiro e viram cadastro Veículo do dono; no abastecimento marca-se Trabalho (entra no custo de produção) ou Passeio (fica fora da DRE), os dois saem da bomba; abastecimentos antigos não mudam', () => {
  const app = ler('app/jb-gestao.html');
  /* cadastro: campo no formulário de Veículos e máquinas, na lista e no filtro */
  assert.ok(app.includes("{k:'veiculoDono',l:'Veículo do dono',t:'sel',op:['Não','Sim']"), 'campo Veículo do dono no cadastro de Veículos e máquinas');
  assert.ok(app.includes("{k:'veiculoDono',l:'Veículo do dono',op:['Sim','Não'],fn:"), 'filtro Veículo do dono na lista de Veículos e máquinas');
  /* abastecimento: opção nova, mais Trabalho ou Passeio obrigatório */
  assert.ok(app.includes("const VEIC_DONO='Veículo do dono';") && app.includes("op:['Máquina da fábrica',VEIC_BARRO,VEIC_EMP,VEIC_DONO,'Veículo de terceiro','Fornecedor de lenha']"), 'opção Veículo do dono em Abastecido em');
  assert.ok(app.includes("{k:'usoDono',l:'Foi para quê?',t:'sel',req:1,op:['Trabalho','Passeio'],sh:ehAbDono"), 'Trabalho ou Passeio é obrigatório só para veículo do dono');
  assert.ok(app.includes("e.usoDono='Marque se foi para trabalho ou para passeio.'"), 'sem marcar Trabalho ou Passeio não salva');
  assert.ok(app.includes("if(st.abastecidoEm===VEIC_DONO)return o.filter(x=>donoV(idx(x))||idx(x)===atual);"), 'Veículo do dono lista só os veículos marcados');
  assert.ok(app.includes("(prodV(idx(x))&&!donoV(idx(x))&&!barroV(idx(x)))||idx(x)===atual") && app.includes("(!prodV(idx(x))&&!donoV(idx(x)))||idx(x)===atual"), 'Máquina da fábrica e Veículo da empresa não listam carro do dono (V244: nem as máquinas do Barro na primeira)');
  /* DRE: Trabalho entra em Combustível; Passeio e sem marcar ficam fora; óleo do trabalho vai para manutenção */
  assert.ok(app.includes("if(c.abastecidoEm==='Veículo do dono'){if(c.usoDono==='Trabalho')add(oleo?'manut':'combustivel',val,o,t+' · trabalho (veículo do dono)',gc);"), 'Trabalho entra no custo de produção da DRE');
  assert.ok(app.includes("porque:c.usoDono==='Passeio'?'passeio do dono (fora do custo)':'veículo do dono sem marcar trabalho ou passeio'"), 'Passeio fica fora da DRE, com o motivo');
  /* bomba: passa pelo mesmo totalizador de sempre (a regra não olha o tipo do abastecimento) */
  assert.ok(app.includes("const passaNaBomba=c=>!!c&&c.setor==='combustivel'&&c.origem!=='Posto externo';"), 'o abastecimento do dono continua contando no totalizador da bomba');
  /* lançar vários e lançamento por foto: a linha do veículo do dono também pede Trabalho ou Passeio */
  assert.ok(app.includes("st.abastecidoEm='Veículo do dono';st.usoDono=L.usoDono||''") && app.includes('<th>Trabalho ou passeio</th>'), 'Lançar vários pede Trabalho ou Passeio na linha do veículo do dono');
  /* o que já existia não muda: terceiro continua igual e o aviso de setor não cobra veículo do dono */
  assert.ok(app.includes("c.abastecidoEm!=='Veículo de terceiro'&&c.abastecidoEm!=='Veículo do dono'&&+c.custoTotal>0"), 'aviso de setor não cobra veículo do dono');
  assert.ok(app.includes("if(c.abastecidoEm==='Veículo de terceiro'){if(val)fora.push({o:'Setor de Combustível',t:nm+' em veículo de terceiro ('"), 'veículo de terceiro continua fora da produção, como antes');
  /* nada de navegação direta nem de apagar */
  const ini = app.indexOf('/* veículo do dono: tem que marcar Trabalho ou Passeio'), fim = app.indexOf("{const g0=Object.getOwnPropertyDescriptor(MC,'cols').get;", ini);
  assert.ok(ini > 0 && fim > ini, 'bloco da V222 encontrado');
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!app.slice(ini, fim).includes(proibido), 'bloco V222 não pode usar ' + proibido);
  /* teste no navegador existe e roda na conferência automática (só no repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) {
    const ci = ler('.github/workflows/verificar.yml');
    assert.ok(ler('scripts/testar-veiculo-dono.mjs').includes('V222'), 'teste no navegador da V222');
    assert.ok(ci.includes('node scripts/testar-veiculo-dono.mjs'), 'teste no navegador roda na conferência automática');
  }
});

teste('barro-visual', 'V223: Setor do Barro com o visual novo do dia: comprovante primeiro (extração, diesel, estoque, pagamento), botões Ver/Imprimir/Enviar/Editar na linha só onde há comprovante, quadro Lançamentos do setor no início, selo no lançamento; só leitura, navegação só pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ================= V223 (08/12/2026)'), j = app.indexOf('/* ================= rotas ================= */\nconst naB=', i);
  assert.ok(i > 0 && j > i, 'bloco V223 do Barro encontrado');
  const bloco = app.slice(i, j);
  /* documentos: um por tipo de lançamento do Barro, no mesmo modelo dos outros setores (A4 e cupom saem do mesmo desenho) */
  for (const f of ['function mkDocB(', 'function docExtB(', 'function docMovB(', 'function docDslB(', 'function docPagB(', 'function docMotB(', 'function abrirCompB(', 'function linhasSetorB(']) assert.ok(bloco.includes(f), 'falta ' + f);
  assert.ok(bloco.includes("D.classe='comprovante'") && bloco.includes('D.cupom={kind:\'comprovante\'') && bloco.includes("aviso:'Comprovante interno · não é documento fiscal'"), 'comprovante interno sem valor fiscal, com versão cupom');
  /* tocar abre o comprovante; Ver lançamento e Editar embaixo; a extração abre a página, que mostra o comprovante primeiro */
  assert.ok(app.includes('detalheX(c,e);compAoEntrarB(e)'), 'a página da extração abre o comprovante primeiro');
  assert.ok(app.includes('PULAR_COMP_B=rec.id;JBNAV.ir(\'#/barroExt/\'+rec.id)'), 'depois de salvar, a página da extração aparece sem comprovante por cima');
  assert.ok(bloco.includes("JBNAV.voltar();else JBNAV.fechar(opc.rota)") && bloco.includes("'#/barroLanc'"), 'fechar o comprovante volta para a lista pelo JBNAV');
  assert.ok(bloco.includes('window.JB_SEM_COMP1') && bloco.includes("localStorage.getItem('jb_sem_comp1')"), 'dá para desligar o comprovante (mesma chave da V214)');
  /* botões da linha: o menu ⋯ aceita o gancho do Barro; linhas sem comprovante não ganham os quatro botões */
  assert.ok(app.includes("window.JB_MENU_LINHA(tr,it)") && bloco.includes('window.JB_MENU_LINHA=function(tr,it)'), 'gancho do menu da linha');
  assert.ok(app.includes("window.JB_SEM_RAC(tr)") && bloco.includes('window.JB_SEM_RAC=function(tr)'), 'linha sem comprovante não ganha os quatro botões');
  assert.ok(bloco.includes('const edB=podeEditarB(ref);'), 'o menu da linha só troca o Editar de sempre quando o Barro tem um Editar próprio (compra de diesel mantém o seu)');
  assert.ok(app.includes('[data-bdoc]'), 'a lista em cartões reconhece a linha com comprovante do Barro');
  for (const t of ["data-bdoc=\"${r.tipo==='aberto'?'pag:a:'", 'data-bdoc="dsl:${esc(x.id)}"']) assert.ok(app.includes(t), 'linha com comprovante: ' + t);
  /* quadro Lançamentos do setor no início, só no visual novo */
  assert.ok(app.includes('<script id="v223-barro-visual">') && app.includes('<style id="v223-barro-visual-css">'), 'script e estilo da V223');
  assert.ok(app.includes("r.mod!=='setor-barro'||r.id||!window.JB_BARRO_V223") && app.includes("document.documentElement.matches('.vis-vc')"), 'quadro só no início do Barro e só no Vidro claro');
  assert.ok(app.includes('window.JB_BARRO_V223=Object.freeze({linhasSetor:linhasSetorB'), 'o bloco do Barro entrega os lançamentos ao quadro');
  /* só leitura e sem navegação direta */
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(', 'gravar(', 'apagar(', 'registrarLog(']) assert.ok(!bloco.includes(proibido), 'bloco V223 não pode usar ' + proibido);
  const g = app.slice(app.indexOf('<script id="v223-barro-visual">'), app.indexOf('<style id="v223-barro-visual-css">'));
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(', 'gravar(', 'apagar(']) assert.ok(!g.includes(proibido), 'script V223 não pode usar ' + proibido);
  /* selo do lançamento e documentação */
  assert.ok(app.includes('class="bx-selo" data-modo="${novo?\'novo\':\'editar\'}"'), 'selo Novo lançamento / Editando registro na extração');
  /* (o pacote da nuvem não leva docs/, scripts/testar-* nem .github/: só se confere quando é o repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) {
    const ci = ler('.github/workflows/verificar.yml');
    assert.ok(existsSync(join(RAIZ, 'docs/barro-visual-v223.md')) && ler('docs/barro-visual-v223.md').includes('JB_SEM_COMP1'), 'documento da V223 com o jeito de desligar');
    assert.ok(ler('scripts/testar-barro-visual-v223.mjs').includes('V223'), 'teste no navegador da V223');
    assert.ok(ci.includes('node scripts/testar-barro-visual-v223.mjs'), 'teste no navegador roda na conferência automática');
  }
});

teste('vendas-cliente-um-campo-v228', 'Nova venda e Orçamento: cliente num campo só (pesquisa, X para apagar e pesquisar de novo) e nome com iniciais maiúsculas só na tela', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes("clienteUmCampo(c,{busca:'vdBusca',sel:'vdCli'})") && app.includes("clienteUmCampo(c,{busca:'cmBusca',sel:'cmCli'})"), 'campo único na Nova venda e no Orçamento/Pedido');
  assert.ok(app.includes('aria-label="Apagar o cliente e pesquisar de novo"'), 'botão X para apagar');
  assert.ok(!/MODS\.clientes\.preparar/.test(app), 'o cadastro gravado não é reformatado');
  const i = app.indexOf('const MINUSC_NOME'), j = app.indexOf('window.nomeProprio=nomeProprio;');
  const { nomeProprio } = new vm.Script('(()=>{' + app.slice(i, j) + ';return{nomeProprio}})').runInThisContext()();
  assert.equal(nomeProprio('kalio pf'), 'Kalio PF');
  assert.equal(nomeProprio('PASSAGEM FRANCA'), 'Passagem Franca');
  assert.equal(nomeProprio('são joão dos patos'), 'São João dos Patos');
  assert.equal(nomeProprio('Profa. Zezé'), 'Profa. Zezé');
  assert.equal(nomeProprio('JB materiais ltda'), 'JB Materiais LTDA');
  assert.equal(nomeProprio(''), '');
});

teste('cliente-obrigatorios', 'Cliente (vendas): só o nome é obrigatório; CPF ou CNPJ, endereço e cidade são opcionais (cadastro completo e cadastro rápido); CPF ou CNPJ preenchido errado ou repetido continua sendo recusado', () => {
  const app = ler('app/jb-gestao.html');
  /* o que o programa diz e exige */
  assert.ok(app.includes("{k:'logradouro',l:'Rua, avenida ou estrada',t:'txt',s:'Endereço'}"), 'rua opcional no cadastro completo');
  assert.ok(app.includes("{k:'cidade',l:'Cidade',t:'txt',s:'Endereço'}"), 'cidade opcional no cadastro completo');
  assert.ok(app.includes("{k:'razao',l:r=>r.tipoPessoa==='Física'?'Nome completo':'Razão social',t:'txt',req:1,s:'Identificação'}"), 'nome continua obrigatório');
  assert.ok(app.includes("{k:'cpf',l:'CPF',t:'cpf',sh:r=>r.tipoPessoa==='Física',s:'Identificação'}") && app.includes("{k:'cnpj',l:'CNPJ',t:'cnpj',sh:r=>r.tipoPessoa!=='Física',s:'Identificação'}"), 'CPF e CNPJ do cliente continuam opcionais');
  assert.ok(app.includes('if(!st.razao){err.textContent=\'Escreva o nome do cliente.\''), 'cadastro rápido pede o nome');
  assert.ok(!app.includes("err.textContent='Escreva o endereço do cliente") && !app.includes("err.textContent='Escreva a cidade do cliente"), 'cadastro rápido não exige mais endereço nem cidade');
  assert.ok(app.includes('<label for="qcEnd">Endereço</label>') && app.includes('<label for="qcCid">Cidade</label>'), 'cadastro rápido sem asterisco em endereço e cidade');
  assert.ok(app.includes('Obrigatório só o nome. CPF ou CNPJ, endereço, cidade, telefone e o resto são opcionais'), 'cadastro rápido explica o que é obrigatório');
  assert.ok(!/exigeEndCliV|exigeCidCliV|cliAntesV/.test(app), 'sem restos da regra anterior (endereço e cidade obrigatórios)');
  /* o comportamento: a mesma função do programa que decide o que é obrigatório */
  const pega = (ini) => { const i = app.indexOf(ini); assert.ok(i >= 0, 'não achei: ' + ini); return app.slice(i, app.indexOf('\n', i)); };
  const { reqF } = new vm.Script('()=>{' + pega('const reqF=') + ';return{reqF}}').runInThisContext()();
  const campos = Object.fromEntries([...app.matchAll(/\{k:'(razao|logradouro|cidade|cpf|cnpj|telefone)',[^\n]*?s:'(?:Identificação|Endereço|Contato)'\}/g)].map((m) => [m[1], m[0]]));
  assert.equal(reqF({ req: 1 }, {}), true, 'req:1 continua valendo sempre');
  assert.equal(reqF({}, {}), false, 'sem req não é obrigatório');
  assert.equal(reqF({ req: (st) => !!st.x }, { x: 1 }), true, 'req como função: vale quando ela devolve verdadeiro');
  assert.equal(reqF({ req: (st) => !!st.x }, {}), false, 'req como função: não vale quando devolve falso');
  assert.ok(/req:1/.test(campos.razao || ''), 'razão (nome) tem req:1');
  for (const k of ['logradouro', 'cidade', 'cpf', 'cnpj', 'telefone']) assert.ok(campos[k] && !/req:/.test(campos[k]), k + ' sem req');
  /* os pontos que checam "obrigatório" usam a mesma função */
  assert.equal((app.match(/reqF\(f,st\)/g) || []).length, 6, 'os seis pontos genéricos usam reqF');
});

/* ---------- V224: lenha do forno contínuo a 0,65 m³ por milheiro enfornado (09/12/2026) ---------- */
teste('lenha-continuo', 'V224: forno contínuo baixa 0,65 m³ por milheiro enfornado (editável nas Configurações da Produção); fornos abóbada seguem em 1,03; queima à mão estima os milheiros pelo consumo do próprio forno', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('lenhaPorMilheiro:1.03,lenhaPorMilheiroContinuo:0.65,'), 'padrões: abóbada 1,03 e contínuo 0,65');
  assert.ok(app.includes("const LPM=fornoId=>{if(fornoId&&ehContinuo(fornoId))return LPM_CONT();"), 'a regra escolhe o consumo pelo forno');
  assert.ok(app.includes('const lenhaDaEnforna=f=>round3(n0(f.quantidade)/1000*LPM(f.fornoId));'), 'a baixa da enforna usa o consumo do forno do lançamento');
  assert.ok(app.includes("const LPM_L=localId=>") && app.includes('const lpm=LPM_L(c.localId);enf=lpm>0?q/lpm:0;enfEst=true') && app.includes('LPM_L(st.localId)'), 'Setor da Lenha: consumo padrão por forno');
  assert.ok(app.includes("f('cp_lpmc','Lenha por milheiro enfornado: forno contínuo (m³)'") && app.includes("lenhaPorMilheiroContinuo:nr('cp_lpmc')"), 'campo novo nas Configurações da Produção, gravado com os demais');
  assert.ok(app.includes('ehRefeicao,n0,LPM,LPM_CONT,shellP};'), 'a Lenha lê a regra pela Produção');
  /* (o pacote da nuvem não leva docs/, scripts/testar-* nem .github/: só se confere quando é o repositório completo) */
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) {
    const ci = ler('.github/workflows/verificar.yml');
    assert.ok(existsSync(join(RAIZ, 'docs/lenha-continuo-v224.md')) && ler('docs/lenha-continuo-v224.md').includes('0,65'), 'documento da V224');
    assert.ok(ler('scripts/testar-lenha-continuo.mjs').includes('V224'), 'teste no navegador da V224');
    assert.ok(ci.includes('node scripts/testar-lenha-continuo.mjs'), 'teste no navegador roda na conferência automática');
  }
});

teste('cozinha-foto-marcados', 'Cozinha › Lançar por foto: mensagem para a leitura (já escrita) e "só os nomes marcados" (nome sem marca não desconta)', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('const MSG_FOTO_PAD=') && app.includes('id="almFM"') && app.includes('id="almFSM"'), 'campo da mensagem e opção só os marcados');
  assert.ok(app.includes('promptFoto(d,P,S.ref,S.msg,S.soMarc)') && app.includes('Nome SEM marca não fez nenhuma refeição'), 'a mensagem e a regra vão para a IA');
  assert.ok(app.includes('const L2=S.soMarc?L1.filter(r=>r.cafe||r.almoco||r.janta):L1;'), 'nomes sem marca ficam fora da conferência');
  if (existsSync(join(RAIZ, 'scripts/testar-almoco.mjs'))) assert.ok(ler('scripts/testar-almoco.mjs').includes('só os marcados'), 'teste no navegador');
});

teste('cozinha-cadastro', 'Cozinha: o cadastro rápido de funcionário vale para quem tem no servidor a permissão de criar na Cozinha ou no Setor Pessoal (ex.: gerente), a mesma regra do jb_almoco_cadastrar', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes("const podeCadastrar=()=>podeLancar()&&(CADASTRA.includes(APP.papel)||criaNoSrv());"), 'cadastro rápido por perfil OU por permissão do servidor');
  assert.ok(app.includes("JB_MODULO_SRV('cozinha','criar')") && app.includes("JB_MODULO_SRV('dp','criar')"), 'confere criar na Cozinha ou no DP');
  if (existsSync(join(RAIZ, 'nuvem/jb-nuvem.js'))) assert.ok(ler('nuvem/jb-nuvem.js').includes("return !!(p && p[op || 'ler']);"), 'a nuvem responde pela permissão pedida (ler, criar…)');
});

teste('cozinha-nome', 'V356: o lápis ao lado do nome, nas Refeições do dia, edita o nome no cadastro do Setor Pessoal: só o nome vai para o banco, e só para quem edita a Cozinha ou o Setor Pessoal', () => {
  const app = ler('app/jb-gestao.html');
  const b = /<script id="almoco-v160">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(b.includes('data-alm-nome="${esc(f.id)}"') && b.includes('if(ds.almNome){modalNome(ds.almNome);return}') && b.includes("${ctx.nome&&!f._sem?"), 'lápis na linha, só para quem pode');
  assert.ok(b.includes("return !!window.JB_MODULO_SRV('cozinha','editar')||!!window.JB_MODULO_SRV('dp','editar')"), 'na nuvem, a mesma permissão que o banco confere');
  assert.ok(b.includes("JB_NUVEM_API.rpc('jb_almoco_renomear',{p:{id:f.id,nome}})"), 'V357: na nuvem, pela função que só troca o nome');
  if (existsSync(join(RAIZ, 'supabase'))) {
    const sql = ler('supabase/migrations/20261229130000_almoco_renomear.sql');
    assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261229130000_almoco_renomear.down.sql')) && existsSync(join(RAIZ, 'scripts/testar-almoco-renomear-banco.sql')), 'reversão e teste do banco');
    assert.ok(sql.includes("seg.pode('cozinha', 'editar') or seg.pode('dp', 'editar')") && sql.includes('if not seg.liberado() then') && /revoke all on function public\.jb_almoco_renomear\(jsonb\) from public, anon;/.test(sql), 'só quem entrou e pode editar');
    assert.ok(!/\b(drop|delete from|truncate|insert into)\b/i.test(sql.replace(/^\s*--.*$/gm, '')) && sql.includes("where colecao = 'funcionarios' and id = v_id"), 'só acrescenta a função; troca o nome de uma pessoa por vez');
  }
  assert.ok(b.includes("APP.db.doc('funcionarios/'+f.id).update({nome,alteradoEm:em,alteradoPor:eu()})"), 'grava só o nome (e quem alterou), nunca o cadastro inteiro');
  assert.ok(b.includes("P.map(f=>f.id+'~'+f.nome).join(',')"), 'a lista se refaz quando um nome muda em outro aparelho');
  if (existsSync(join(RAIZ, 'scripts/testar-almoco.mjs'))) assert.ok(ler('scripts/testar-almoco.mjs').includes('Editar o nome na lista (V356'), 'teste no navegador');
});

teste('diesel-central', 'V235: estoque central de diesel S10 (Barro e Fábrica): saldo do item soma o histórico do Barro, sem copiar lançamento; tela nos dois setores; aviso de entrada repetida; ponte relê o documento em conflito', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('JB_DIESEL.noEstoque()') && app.includes('MEMO_EST.b===DATA.barro'), 'saldos() soma o diesel do Barro no item Diesel S10');
  assert.ok(app.includes('JB_DIESEL.linhasParaFab()'), 'movimentações e relatórios do Combustível com as linhas do Barro');
  for (const p of ['function movsCentral(', 'function resumoDslC(', 'function origemDslC(', 'function telaDslC(', 'function conferirDslC(', 'function antesCompraDsl(']) assert.ok(app.includes(p), 'tem ' + p);
  assert.ok(!/litrosCentral\s*=|saldoCentral\s*=/.test(app), 'o saldo central não é gravado, só calculado');
  assert.ok(app.includes('faltaDsl(movsCentral(),AB.data)') && app.includes('faltaDsl(movsCentral(),desde)'), 'saldo negativo do Barro conferido no estoque central');
  assert.ok(app.includes('JB_DIESEL.antesCompra(d)') && app.includes("entradaParecidaD('fabrica',r.data,lit)") && app.includes('conferirEntradaReb(RB)'), 'entrada repetida entre os setores pergunta antes');
  assert.ok(app.includes('TELAS_V.dieselCentral=') && app.includes("TELAS_V.barroDiesel=") && app.includes("'Estoque central de diesel'"), 'tela nos dois setores');
  assert.ok(/var VERSAO = 'jbcore-ponte-[5-9]'/.test(app) && app.includes("if (op.tipo === 'atualizar') recarregarDoc(op.colecao, op.id);") && app.includes("else if (op.tipo === 'gravar' && op.versao_base === 0) recarregarDoc(op.colecao, op.id, true);"), 'ponte relê o documento depois de gravação em conflito (V235 para atualizar; V308 também para gravar)');
  const i = app.indexOf('function telaDslC('); const bloco = app.slice(i, i + 12000);
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'tela V235 não pode usar ' + proibido);
  if (existsSync(join(RAIZ, 'docs/diesel-central-v235.md'))) assert.ok(ler('docs/diesel-central-v235.md').includes('Como desfazer'), 'documento da V235');
  if (existsSync(join(RAIZ, 'scripts/testar-diesel-central.mjs'))) assert.ok(ler('scripts/testar-diesel-central.mjs').includes('TESTE 6'), 'teste no navegador com os 6 testes do pedido');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-diesel-central.mjs'), 'teste no navegador roda na conferência automática');
});

teste('barro-lancamento', 'V227: Setor do Barro: Central de lançamentos, carrada por carrada com ticket, outras despesas, abastecimento com ticket e telas do diesel DENTRO do setor; só caçambas do setor', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ================= V227 (09/12/2026)'), j = app.indexOf('Object.assign(TELAS_V,{\n barroCentral:naB(', i);
  assert.ok(i > 0 && j > i, 'bloco V227 do Barro encontrado');
  const bloco = app.slice(i, j);
  for (const r of ['barroCentral', 'barroCarrada', 'barroOutras', 'barroReb', 'barroCompra', 'barroAbast']) {
    assert.ok(app.includes("'" + r + "'"), 'rota ' + r + ' existe');
  }
  for (const par of ["barroCentral:naB('barroCentral',telaCentralB)", "barroCarrada:naB('barroCarrada',telaCarrada)", "barroOutras:naB('barroOutras',telaOutras)", "barroReb:naB('barroReb',telaReb)", "barroCompra:naB('barroCompra',telaCompraB)", "barroAbast:naB('barroAbast',telaAbast)"]) assert.ok(app.includes(par), 'a tela abre pelo quadro do Barro (naB): ' + par);
  assert.ok(app.includes("{r:'#/barroCentral',m:'barroCentral'") && app.includes("{r:'#/barroCarrada'") && app.includes("{r:'#/barroOutras'"), 'abas novas no setor');
  assert.ok(app.includes("'#/rebBarro'") && bloco.includes('MAPA_B227'), 'os atalhos do Combustível são trocados por telas do Barro');
  assert.ok(app.includes("return !x?'#/barroReb':x.tipo==='compra'?'#/barroCompra'"), 'o ticket e a lista do diesel voltam para o Barro, não para o Combustível');
  assert.ok(app.includes('function ticketAB(id)') && app.includes('ticketAB(novo.id)'), 'cada abastecimento abre o seu ticket');
  assert.ok(bloco.includes("origem:'carrada'") && bloco.includes('qtd:1') && bloco.includes('for(let i=0;i<k.q;i++)'), 'cada carrada vira um lançamento, com uma carrada só');
  assert.ok(bloco.includes("'Por diária'") || bloco.includes('diária'), 'motorista por diária não lança carrada solta');
  assert.ok(bloco.includes("origem:'despesa',soDespesa:true"), 'outras despesas viram lançamento próprio');
  assert.ok(app.includes("d.soDespesa&&(d.outros||[]).some(o=>o.tipo&&n0(o.valor)>0)"), 'a extração aceita lançamento só de despesa');
  assert.ok(app.includes("const rapidoB=x=>!!x&&(x.origem==='carrada'||x.origem==='despesa')"), 'aviso de duplicado não vale para carrada/despesa lançadas uma a uma');
  assert.ok(app.includes('if(r.__h!==h){r.innerHTML=h;r.__h=h}'), 'o resumo só é redesenhado quando muda (o toque em Lançar não se perde)');
  assert.ok(app.includes("optsCacB=m=>ord(DATA.barroCac.filter(k=>ativo(k)||k.id===m)"), 'a caçamba só lista as cadastradas no setor');
  for (const c of ['tipoVeiculo', 'marca', 'modelo', 'capacidadeM3', 'proprietario']) assert.ok(app.includes("k:'" + c + "'"), 'cadastro da caçamba tem ' + c);
  for (const proibido of ['location.hash', 'location.replace(', 'history.back(']) assert.ok(!bloco.includes(proibido), 'bloco V227 não pode usar ' + proibido);
  assert.ok(!/service_role|sb_secret|eyJhbGci/.test(bloco), 'sem chaves no bloco');
  if (existsSync(join(RAIZ, '.github/workflows/verificar.yml'))) {
    const ci = ler('.github/workflows/verificar.yml');
    assert.ok(existsSync(join(RAIZ, 'docs/barro-lancamento-v227.md')) && ler('docs/barro-lancamento-v227.md').includes('JB_SEM_COMP1'), 'documento da V227 com o jeito de desligar o ticket');
    assert.ok(ler('scripts/testar-barro-lancamento-v227.mjs').includes('V227'), 'teste no navegador da V227');
    assert.ok(ci.includes('node scripts/testar-barro-lancamento-v227.mjs'), 'teste no navegador roda na conferência automática');
  }
});

teste('barro-v237', 'V237: auditoria do Setor de Extração de Barro: diária uma por dia, preço do diesel do tanque, início do estoque, lançamento só de máquinas, avisos de repetição, nomes, relatório do setor e voltar', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('function diariasDia()') && app.includes('function diariaEmOutro(e,motId)'), 'a diária do motorista por diária conta uma vez por dia');
  assert.ok(app.includes("Object.keys(dia).forEach(m=>{if(diariaEmOutro(e,m))return;"), 'o frete não soma a diária duas vezes no mesmo dia');
  assert.ok(app.includes('if(o&&!fch.has(d.k)){junta.push(') && app.includes('i.carradas=r2(i.carradas+j.d.carradas)'), 'Motoristas a pagar: uma diária por dia (fechamento já feito continua)');
  assert.ok(app.includes('med=sb>0&&med>0?r4((sb*med+q*p)/(sb+q)):p;'), 'litros sem preço não puxam a média do diesel do tanque para baixo');
  assert.ok(app.includes("DATA.barroExt.filter(e=>!e.soDespesa&&(totTon(e)>0||totCarradas(e)>0))"), 'despesa não adianta o começo do estoque');
  assert.ok(app.includes('function ultHorFim(localId,data,excetoId)'), 'aviso do horímetro menor que o anterior');
  assert.ok(app.includes("if(e.id&&fk.has('d:'+e.id+':'+motId))return null;"), 'diária que já está num fechamento continua no seu lançamento (e ele continua editável)');
  assert.ok(app.includes('const A=faltaDsl(movsCentral(),desde);const Ln=movsCentral({semExt:e.id,'), '"Corrigir agora" compara com o estoque de agora');
  assert.ok(app.includes('lançadas uma a uma (Lançar carrada)'), 'aviso de carrada repetida no lançamento do dia');
  assert.ok(app.includes('function tipoLancX(e)') && app.includes("tit:'Outra despesa do barro'"), 'cada lançamento com o nome do que ele é');
  assert.ok(app.includes('linhasLanc:linhasLancB'), 'relatório Lançamentos do setor com as linhas do barro');
  assert.ok(app.includes("'.veu,.ms-veu,.cpv-veu:not([data-rota])'"), 'Voltar fecha o comprovante solto primeiro');
  assert.ok(app.includes('if(h===\'#/\'+v.mod)JBNAV.fechar(v.de)'), 'cadastro rápido volta para o formulário do lançamento');
  assert.ok(app.includes('Lance o recebimento em Barro › Receber diesel') && !/["'][^"'\n]*Combustível › Chegada de diesel do barro/.test(app), 'a chegada do diesel do barro é lançada dentro do Barro');
});
teste('operadores-barro', 'V234: cadastro de Operadores das máquinas da extração (a retro), igual ao de Motoristas: aba, painel, lançamento escolhe o operador cadastrado e guarda o id, sem mexer no custo', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes("barroOp:'operador'"), 'o operador é mais um tipo dentro da coleção barro (sem tabela nova)');
  assert.ok(app.includes('barroOp:{v:BV,e:BE}') && app.includes("'barroCac','barroOp','barroMov'"), 'permissão e rota do cadastro');
  assert.ok(app.includes("{r:'#/barroOp',m:'barroOp',ext:1,dentro:1,ic:'ferramenta',l:'Operadores',at:['barroOp']}"), 'aba Operadores dentro da Extração');
  assert.ok(app.includes("{href:'#/barroOp',ic:'ferramenta',t:'Operadores',s:nAt(DATA.barroOp)+' ativo(s)'}"), 'painel: Operadores em Cadastros da extração');
  assert.ok(app.includes("barroOp:naB('barroOp',c=>telaLista(c,'barroOp'))"), 'tela de lista do cadastro');
  assert.ok(app.includes("barroOp:'Ficha do operador de máquina'") && app.includes("'barroCac','barroOp','barroResp','formasPag'"), 'ficha e cadastros do setor');
  for (const c of ['nome', 'cpf', 'tel', 'pix', 'tipo', 'maquinaId', 'ativo']) assert.ok(app.includes("{k:'" + c + "',l:") , 'campo ' + c);
  assert.ok(app.includes("Já existe operador com este nome.") && app.includes("Já existe operador com este CPF: "), 'recusa operador repetido (nome e CPF)');
  assert.ok(app.includes('<select data-mo="operadorId"') && app.includes("t.dataset.mo==='operadorId'"), 'no lançamento o operador é escolhido entre os cadastrados');
  assert.ok(app.includes('operador:operNomeX(m),operadorId:operIdX(m)'), 'o lançamento guarda o nome (como sempre) e o id do operador');
  assert.ok(app.includes('value="__txt" selected'), 'nome digitado em lançamento antigo continua aparecendo');
  assert.ok(app.includes('function operPadrao(m)') && app.includes('operPadrao(m);renderTela()') && app.includes('operPadrao(m);d.maquinas.push(m)'), 'a máquina escolhida traz o operador dela');
  assert.ok(app.includes("operador:m.operador,operadorId:m.operadorId||''"), 'Repetir o último copia o id do operador');
  assert.ok(app.includes('const opsDaMaq=id=>'), 'lista de máquinas mostra o operador cadastrado');
  /* o cálculo do custo não muda: continua lendo o nome do operador da linha */
  assert.ok(app.includes("if(mo.modo==='diaria'){const n=normT(m.operador);"), 'custoExt segue contando operadores pelo nome da linha');
});

teste('almox', 'Valor da requisição de saída (V239): saída gravada sem valor (custo 0) vale pelo custo atual; o custo gravado não muda', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  // uma regra só para o custo de uma linha da requisição, usada por todas as telas e relatórios
  assert.ok(app.includes('function custoLinhaSaida(l){') && app.includes('window.JB_CUSTO_SAIDA=custoLinhaSaida;'), 'regra única do custo da linha da requisição');
  assert.ok(app.includes('const valorSaida=s=>r2(soma(s.itens||[],l=>custoLinhaSaida(l).t));'), 'valor da requisição soma pela regra única');
  // custo gravado manda; sem custo gravado, vale o custo médio/de referência de hoje (nunca na parte do estoque do Combustível)
  assert.ok(app.includes('if(ct>0)return{u:cu>0?cu:(q>0?ct/q:0),t:ct,auto:false};') && app.includes('if(cm>0&&!(+l.qtdSetor>0))return{u:cm,t:r2(q*cm),auto:true};'), 'gravado manda; sem gravado vale o custo atual');
  // nenhuma leitura volta a ler o custo zero gravado
  assert.ok(!app.includes("l.custoTotal!=null&&l.custoTotal!==''?+l.custoTotal:(+l.qtd||0)*estI(l.itemId).cm"), 'nenhuma tela lê direto o custo gravado da linha');
  assert.ok(app.includes('window.JB_CUSTO_SAIDA?window.JB_CUSTO_SAIDA(l).t:') && app.includes('window.JB_CUSTO_SAIDA?window.JB_CUSTO_SAIDA(l).u:'), 'Controladoria e peças da máquina usam a mesma regra');
  // editar e salvar não congela o custo zero de novo
  assert.ok(app.includes('const cu=velho&&+velho.custoUnit>0?+velho.custoUnit:Math.round(estI(l.itemId).cm*10000)/10000;'), 'editar a requisição grava o custo atual quando o gravado era zero');
  assert.ok(app.includes('pelo custo atual do produto'), 'a tela avisa quando o valor vem do custo atual');
  if (ci) assert.ok(ci.includes('node scripts/testar-almox-saida-valor.mjs'), 'teste no navegador roda na conferência automática');
});

teste('embalagem-vendas', 'V240: o custo de filme, fita PET e selos acontece na venda (milheiros vendidos × 2 paletes × valores por palete das Premissas → Insumos); requisições de embalagem no almoxarifado ficam fora da Controladoria', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('embFilmePal:3.95,embFitaPal:4.67,embSeloPal:0.56,'), 'padrões do Relatório de Papel Filme e Fita PET 2026: R$ 3,95 + R$ 4,67 + R$ 0,56 por palete');
  assert.ok(app.includes("add('insumos',r2(milv*2*v),o,"), 'o custo da embalagem entra em Insumos pelos milheiros vendidos × 2 paletes');
  assert.ok(app.includes("emb(CE.embFilmePal,'Papel filme');emb(CE.embFitaPal,'Fita PET');emb(CE.embSeloPal,'Selos')"), 'V241: uma linha separada por material na DRE detalhada, com texto curto');
  assert.ok(app.includes("const ehEmb=it=>/stretch|arquear|fita\\s*pet|selo\\s*pet/i.test(it.nome||'')&&(CAT_ALM[it.categoria]||'')==='insumos';"), 'a Controladoria reconhece os itens de embalagem do almoxarifado');
  assert.ok(app.includes('não pela requisição'), 'a requisição de embalagem vai para a lista "fora" com explicação');
  assert.ok(app.includes("if(ehEmb(it))return;") , 'devolução de embalagem também fica fora');
  assert.ok(app.includes("cmpN('pmEf','Papel filme por palete (R$)'") && app.includes("embFilmePal:g('pmEf'),embFitaPal:g('pmEt'),embSeloPal:g('pmEs')"), 'os três valores são editáveis e salvos nas Premissas');
  assert.ok(app.includes('Embalagem das vendas → Insumos'), 'a tabela "de onde vêm os números" explica a regra nova');
});

teste('abastecido-barro', 'V244: opção "Veículo da extração do barro" no Abastecido em do Setor de Combustível — lista só as máquinas com Setor onde trabalha: Barro, vale para os dois diesels (S500 e S10) e o custo da extração continua vindo dos abastecimentos por máquina e data', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes("const VEIC_BARRO='Veículo da extração do barro'"), 'constante da opção nova');
  assert.ok(app.includes("op:['Máquina da fábrica',VEIC_BARRO,VEIC_EMP,VEIC_DONO,'Veículo de terceiro','Fornecedor de lenha']"), 'filtro com todas as opções');
  assert.ok(app.includes("{k:'abastecidoEm',l:'Para onde foi?',t:'sel',req:1,w2:1,op:[VEIC_BARRO,'Máquina da fábrica',VEIC_EMP,VEIC_DONO,'Veículo de terceiro','Fornecedor de lenha']"), 'V342: a primeira pergunta do abastecimento, com as mesmas opções');
  assert.ok(app.includes("if(st.abastecidoEm===VEIC_BARRO)return o.filter(x=>barroV(idx(x))||idx(x)===atual)"), 'a opção lista só as máquinas do Barro');
  assert.ok(app.includes("&&!barroV(idx(x)))||idx(x)===atual") , 'Máquina da fábrica deixa de misturar as máquinas do Barro');
  assert.ok(app.includes("st.abastecidoEm===VEIC_BARRO?L.setorTrabalho!=='Barro'"), 'trocar o Abastecido em limpa máquina incompatível');
  assert.ok(app.includes("VEIC_BARRO,VEIC_EMP,VEIC_DONO,'Veículo de terceiro','Fornecedor de lenha'],fn:(r,v)=>"), 'filtro das listas ganhou a opção');
  assert.ok(app.includes('extração, S10 ou S500. O custo vai sozinho para a Extração do barro.'), 'ajuda explica os dois diesels e o custo da extração');
});

teste('caca-combustivel', 'V251: caçamba do Barro vira veículo do combustível sozinha (mesmo código, setor Barro, motorista como responsável), cadastro rápido grava motorista e caçamba de uma vez, opção "+ nova caçamba com motorista…" no abastecimento da extração do barro; nada que existia é trocado', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.ok(app.includes('async function reconciliarFrota(ignorarIdade)'), 'a conferência que cria o veículo da caçamba existe');
  assert.ok(app.includes("if(!ant){") && app.includes('await gravar(\'locais\',montaEsp(c,m),null);'), 'só cria o veículo quando não existe um com o mesmo código da caçamba');
  assert.ok(app.includes("if(!ant.setorTrabalho)d.setorTrabalho='Barro';"), 'veículo que já existe não tem o setor trocado à força');
  assert.ok(app.includes("M.aposGravar=function(rec,ant){if(a0)a0.call(this,rec,ant);setTimeout(()=>reconciliarFrota(true),2500)}"), 'salvar caçamba ou motorista dispara a conferência');
  assert.ok(app.includes('function cadastroRapidoCac(depois)') && app.includes("gravarRegistro('barroMot',stM,null,true)") && app.includes("gravarRegistro('barroCac',stC,null,true)"), 'o cadastro rápido grava motorista e caçamba');
  assert.ok(app.includes("normT(x.nome)===normT(nomeM)"), 'motorista com o mesmo nome é reaproveitado');
  assert.ok(app.includes("['__novoCac','+ nova caçamba com motorista…']"), 'o abastecimento da extração do barro oferece o cadastro rápido');
  assert.ok(app.includes("if(st.abastecidoEm===VEIC_BARRO)return o.filter(x=>barroV(idx(x))||idx(x)===atual)"), 'a lista do Barro continua filtrando pelo setor (V244 intacta)');
  assert.ok(ler('scripts/testar-caca-combustivel-v251.mjs').includes('V251'), 'teste no navegador da V251');
  if (ci) assert.ok(ci.includes('node scripts/testar-caca-combustivel-v251.mjs'), 'teste no navegador roda na conferência automática');
});

teste('avulso-barro', 'V252: abastecimento AVULSO do barro (sem caminhão) no lançamento de combustível, guardado sem veículo e com a marca avulsoBarro; quadro "Combustível do barro" na tela Extração do barro (só leitura); nada de dados mexido', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.ok(app.includes("r=[['__avulso','Avulso (sem caminhão)'],...r];"), 'a lista do "Veículo da extração do barro" oferece o Avulso em primeiro lugar');
  assert.ok(app.includes("if(k==='abastecidoEm'&&st.abastecidoEm!==VEIC_BARRO&&st.localId==='__avulso'){st.localId='';delete st.avulsoBarro}"), 'trocar o "Abastecido em" desmarca o avulso');
  assert.ok(app.includes("if(rec.localId==='__avulso'){delete rec.localId;if(rec.abastecidoEm===VEIC_BARRO)rec.avulsoBarro=true}else if('avulsoBarro' in rec)delete rec.avulsoBarro"), 'o avulso é guardado sem veículo e com a marca avulsoBarro (o código interno nunca vai para o banco)');
  assert.ok(app.includes("if(st.localId==='__avulso'&&st.abastecidoEm!==VEIC_BARRO)e.localId='Escolha o veículo ou a máquina.'"), 'avulso só vale em "Veículo da extração do barro"');
  assert.ok(app.includes("(r.avulsoBarro?'Avulso do barro':'—')") && app.includes("(x.avulsoBarro?'Avulso do barro':'')"), 'listas mostram "Avulso do barro" no lugar do traço');
  assert.ok(app.includes("(f.k==='localId'&&st.avulsoBarro?'Avulso (sem caminhão)':'')"), 'a ficha só de consulta mostra "Avulso (sem caminhão)"');
  /* quadro na Extração do barro: só leitura, lê os consumos do combustível do barro */
  assert.ok(app.includes('function blocoCombBarroExt()') && app.includes('${blocoCombBarroExt()}\n   ${blocoAbastExt()}'), 'o quadro "Combustível do barro" entra na tela Extração, acima dos abastecimentos do tanque');
  assert.ok(app.includes("c.setor==='combustivel'&&c.abastecidoEm===V&&!c.cancelado"), 'o quadro lê só abastecimentos "Veículo da extração do barro" não cancelados');
  assert.ok(app.includes("try{SV='combustivel';if(typeof marcarSetor==='function')marcarSetor('combustivel')}catch(err){}"), 'tocar num item do quadro abre o lançamento já no Setor de Combustível');
  const ini = app.indexOf('function blocoCombBarroExt()'), fim = app.indexOf('function ligarCombBarroExt', ini);
  const q = app.slice(ini, fim);
  assert.ok(!/gravar\(|aplicar\(|\.insert\(|DATA\.consumos\s*=/.test(q), 'o quadro só lê: não grava nada');
  assert.ok(ler('scripts/testar-avulso-barro-v252.mjs').includes('V252'), 'teste no navegador da V252');
  if (ci) assert.ok(ci.includes('node scripts/testar-avulso-barro-v252.mjs'), 'teste no navegador roda na conferência automática');
});

teste('motorista-excluir', 'V253: motorista e caçamba do cadastro do barro podem ser alterados e EXCLUÍDOS, mas só quando nada depende deles (carrada, fechamento, motorista padrão, abastecimento); a caçamba excluída leva junto o veículo que o sistema criou para ela', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const trecho = (de, ate) => { const i = app.indexOf(de), f = app.indexOf(ate, i); assert.ok(i > 0 && f > i, de + ' encontrado'); return app.slice(i, f); };
  assert.ok(!trecho('MODS.barroMot={', 'MODS.barroOp={').includes('semExcluir:true'), 'motorista do barro deixa de ser "sem excluir" (o botão Excluir aparece para quem pode editar)');
  assert.ok(!trecho('MODS.barroCac={', 'MODS.barroMov={').includes('semExcluir:true'), 'caçamba do barro deixa de ser "sem excluir"');
  assert.ok(app.includes("if(mod==='barroMot'&&rec){") && app.includes("if(mod==='barroCac'&&rec){"), 'a conferência antes de excluir cobre motorista e caçamba');
  assert.ok(app.includes("nl||nf)return{bloq:'Não dá para excluir: '") && app.includes("é o motorista padrão da caçamba "), 'motorista com carrada, fechamento ou caçamba ligada não é excluído');
  assert.ok(app.includes("if(nl||na)return{bloq:'Não dá para excluir: a caçamba '"), 'caçamba com carrada ou abastecimento não é excluída');
  assert.ok(app.includes("l.id===rec.id&&l.espelhoBarro===true") && app.includes("await apagar('locais',esp);await registrarLog('locais',esp.id,'excluiu')"), 'só o veículo criado sozinho (espelho) sai junto com a caçamba, e a exclusão fica no histórico');
  assert.ok(app.includes("const ehMaqBarro=l=>!!l&&l.setorTrabalho==='Barro'&&l.espelhoBarro!==true;"), 'o veículo criado sozinho para a caçamba não vira máquina de hora-máquina (a V251 não mexe nessas telas)');
  assert.ok(ler('scripts/testar-motorista-excluir-v253.mjs').includes('V253'), 'teste no navegador da V253');
  if (ci) assert.ok(ci.includes('node scripts/testar-motorista-excluir-v253.mjs'), 'teste no navegador roda na conferência automática');
});

teste('despesa-combustivel-v254', 'V254: "Despesa com combustível" mostra também, a partir de 01/12/2026, os abastecimentos da bomba para veículo de entrega, administrativo e do dono (só leitura, nada gravado nem duplicado; máquina da fábrica, diesel do barro e terceiros ficam de fora); pesquisa, filtros, últimos lançamentos e relatório; lançamento curto só nos novos', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  /* o critério da bomba, rodado de verdade */
  const ini = app.indexOf("const DC_BOMBA_DESDE='2026-12-01';"), fim = app.indexOf('window.dcBombaV254=', ini);
  assert.ok(ini > 0 && fim > ini, 'existe o critério da bomba');
  const L = { a: { id: 'a', nome: 'Caminhão', setorTrabalho: 'Entrega' }, b: { id: 'b', nome: 'Carro' }, c: { id: 'c', nome: 'Pá' }, d: { id: 'd', nome: 'Saveiro', setorTrabalho: 'Administrativo' } };
  const f = new Function('LOCAL', 'nomeLocal', 'PROD', 'nomeProduto', 'fQtd', app.slice(ini, fim) + '; return {ehAbastForaFabrica, linhaBombaDC};');
  const { ehAbastForaFabrica: eh, linhaBombaDC: linha } = f((id) => L[id], (l) => l.nome, () => ({ nome: 'Diesel S500' }), (p) => p.nome, (q) => String(q));
  const base = { setor: 'combustivel', data: '2026-12-08', custoTotal: 10, quantidade: 5, unidade: 'L' };
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo da empresa (entrega e administrativo)', localId: 'a' }), true, 'veículo da empresa');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo do dono', localId: 'b', usoDono: 'Trabalho' }), true, 'veículo do dono');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo do dono', localId: 'b', usoDono: 'Passeio' }), true, 'veículo do dono (passeio) também aparece, é despesa fora da fábrica');
  assert.equal(eh({ ...base, abastecidoEm: 'Máquina da fábrica', localId: 'a' }), true, 'caminhão de entrega lançado como máquina da fábrica');
  assert.equal(eh({ ...base, abastecidoEm: 'Máquina da fábrica', localId: 'd' }), true, 'carro administrativo');
  assert.equal(eh({ ...base, abastecidoEm: 'Máquina da fábrica', localId: 'c' }), false, 'pá carregadeira é da fábrica');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo da extração do barro', localId: 'a' }), false, 'diesel do barro fica no Setor do Barro');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo da empresa (entrega e administrativo)', avulsoBarro: true }), false, 'avulso do barro');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo de terceiro' }), false, 'terceiro tem painel próprio');
  assert.equal(eh({ ...base, abastecidoEm: 'Fornecedor de lenha', combLenha: { fornecedorNome: 'x' } }), false, 'fornecedor de lenha tem painel próprio');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo da empresa (entrega e administrativo)', localId: 'a', data: '2026-11-30' }), false, 'só de 01/12/2026 em diante');
  assert.equal(eh({ ...base, abastecidoEm: 'Veículo da empresa (entrega e administrativo)', localId: 'a', setor: 'lenha' }), false, 'só do Setor de Combustível');
  const r = linha({ ...base, id: 'x1', abastecidoEm: 'Veículo da empresa (entrega e administrativo)', localId: 'a', operador: 'Fulano', custoTotal: 779 });
  assert.equal(r.bomba, true); assert.equal(r.valor, 779); assert.equal(r.categoria, 'Bomba · entrega'); assert.equal(r.motorista, 'Fulano');
  /* só leitura: o trecho da bomba não grava nada e a tela abre o abastecimento de origem */
  const bloco = app.slice(ini, app.indexOf('function dcLinhas()', fim));
  assert.ok(!/gravar\(|aplicar\(|\.insert\(|DATA\.consumos\s*=|DATA\.fTitulos\s*=/.test(bloco), 'só lê: não grava nada');
  assert.ok(app.includes("t.bomba?'#/consumos/'+t.id:t.despEntId&&pode('deLanc')"), 'tocar na linha da bomba abre o abastecimento');
  /* o critério do diesel do barro, no painel, continua no lugar */
  assert.ok(app.includes("const ent=cb?(DATA.fTitulos||[]).filter(t=>!t.cancelado&&!ehTitDslBarro(t)&&"), 'painel: o diesel do barro continua de fora');
  assert.ok(app.includes('const entAll=[...ent,...(cb&&window.dcBombaV254?window.dcBombaV254():[])'), 'painel do Combustível soma a bomba');
  /* tela: pesquisa, períodos, origem, últimos lançamentos e relatório */
  for (const s of ['class="dc-busca"', "DC_PERS=[['tudo','Todo o período']", "['orig','Origem'", '<h3>Últimos lançamentos', 'function relDespComb(L,rot,filtros)', "baseRel('RELATÓRIO DE DESPESA COM COMBUSTÍVEL'"]) assert.ok(app.includes(s), 'tela: ' + s);
  /* lançamento curto: só para o novo aberto pela Despesa com combustível (marca rapidoComb), ficha completa em qualquer outro caso */
  assert.ok(app.includes("condicaoT:'À vista (já pago)',rapidoComb:true}};JBNAV.ir('#/fTitulos/novo')"), 'o lançamento curto continua para quem só tem o Financeiro (V349: os outros usam a janela das Despesas de entrega)');
  assert.ok(app.includes('f.sh=r=>(r.criadoEm||!r.rapidoComb||(k===\'contaId\'&&!r.contaId))&&(!s0||s0(r))'), 'campos técnicos só escondidos no lançamento novo; a conta aparece se não houver Caixa');
  assert.ok(app.includes("['cnpjCpf','prioridade'].forEach(k=>"), 'CNPJ e prioridade também ficam escondidos no lançamento curto');
  assert.ok(ler('scripts/testar-despesa-combustivel-v254.mjs').includes('V254'), 'teste no navegador da V254');
  if (ci) assert.ok(ci.includes('node scripts/testar-despesa-combustivel-v254.mjs'), 'teste no navegador roda na conferência automática');
});

teste('consulta-combustivel-v328', 'V328: na Despesa com combustível cada número abre a consulta com os lançamentos que o compõem (período sempre calculado pela data de hoje), com pesquisa, datas, filtros, ordem e relatório do que está filtrado; só leitura', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const ini = app.indexOf('const DC_PERS='), fim = app.indexOf('/* atributo dos links que levam à consulta', ini);
  assert.ok(ini > 0 && fim > ini, 'existe o cálculo dos períodos');
  const per = (h) => new Function('hoje', 'addDias', app.slice(ini, fim) + '; return dcPeriodo;')(() => h, (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); });
  assert.deepEqual(per('2026-12-24')('mes'), ['2026-12-01', '2026-12-31']); assert.deepEqual(per('2026-12-24')('ano'), ['2026-01-01', '2026-12-31']);
  assert.deepEqual(per('2027-01-05')('mesAnt'), ['2026-12-01', '2026-12-31']); assert.deepEqual(per('2028-02-10')('mes'), ['2028-02-01', '2028-02-29']);
  assert.deepEqual(per('2027-01-03')('7d'), ['2026-12-28', '2027-01-03']); assert.deepEqual(per('2027-01-03')('tudo'), ['', '']);
  for (const x of ["{per:'hoje'}", "{per:'mes'}", "{per:'ano'}"]) assert.ok(app.includes(`'#/combEntrega/lista`) && (app.includes(x + ')}') || app.includes(x + '),()=>dcJanHoje(')), 'cartão ' + x);
  const tela = app.slice(app.indexOf('function telaDespCombLista(c){'), app.indexOf('TELAS_V.combEntrega=el=>'));
  assert.ok(!/gravar\w*\(|aplicar\(|DATA\.\w+\s*=[^=]/.test(tela), 'a consulta não grava nada');
  if (ci) assert.ok(ci.includes('node scripts/testar-consulta-combustivel-v328.mjs'), 'teste no navegador roda na conferência automática');
});

teste('dois-botoes-v342', 'V342: Novo abastecimento e Nova compra valem para o Barro e a Fábrica; a soma do barro lê os dois históricos sem copiar nem alterar nada; a compra que ainda não chegou só mexe no estoque e no custo médio quando chega; o lançamento novo do barro fica no custo da extração', () => {
  const app = ler('app/jb-gestao.html');
  /* um valor só por trás dos botões: o select de sempre */
  assert.ok(app.includes('function chipsCampo(f,st)') && app.includes("sel.dispatchEvent(new Event('input',{bubbles:true}))"), 'os botões mudam o mesmo campo de antes');
  /* soma única, só leitura */
  const i = app.indexOf('/* ===== V342 (26/12/2026, pedido do Jefferson): o combustível do barro numa conta só'), j = app.indexOf('/* permissão, rota e menu: a tela é do Setor de Combustível, de quem lança abastecimento */', i); assert.ok(i > 0 && j > i, 'bloco da soma');
  const b = app.slice(i, j); assert.ok(!/gravar\(|gravarRegistro\(|apagar\(/.test(b) && b.includes('const abastTodos=()=>[...abastDsl(),...consDoBarro()]'), 'a soma do barro só lê os dois históricos');
  assert.ok(app.includes("if(consEhBarro(m.rec)){setor='barro';nome='Abastecimento do Barro'}"), 'estoque central: o abastecimento do barro conta no Barro');
  /* compra a chegar */
  assert.ok(app.includes('const baixa=controla(p)&&!aCheg;') && app.includes('...(aCheg?{aChegar:true}:{})'), 'a compra que não chegou não entra no estoque');
  assert.equal(app.split('if(cancV(v)||v.aChegar)return;').length - 1, 2, 'nem no custo médio (duas contas)');
  assert.ok(app.includes('if(v.setor!==s||cancV(v)||v.aChegar||!dentro(dE))return;') && app.includes('const dE=v.chegadaData||v.data;'), 'e nas movimentações conta na data da chegada');
  /* DRE: só o lançamento novo leva a marca */
  assert.ok(app.includes("if(novo){const p=PROD(rec.produtoId);if(rec.abastecidoEm===VEIC_BARRO&&p&&(!p.tipoItem||p.tipoItem==='Combustível'))rec.custoExtracao=true") && app.includes("if(c.custoExtracao){if(val)fora.push("), 'combustível do barro no custo da extração, fora da DRE; o antigo fica como foi gravado');
  /* quem não lança no Combustível não perde o formulário */
  assert.ok(app.includes("const unicoAb=()=>centralDsl()&&pode('consumos','e')") && app.includes('id="abForm"'), 'o formulário do Barro continua para quem precisa dele');
  assert.equal(app.split('<style id="v342-dois-botoes-css">').length - 1, 1, 'um bloco de aparência só');
});

teste('menu-combustivel-v345', 'V345: o menu do Combustível só tem o que se usa: Consumo, Compra e Chegada do barro saíram (continuam no Setor do Barro) e o que mostravam está em Abastecimentos, Compras e Estoque central, só leitura; Programações só aparece se houver alguma; quem não lança no Combustível continua com as telas antigas', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('/* ===== V345 (26/12/2026, pedido do Jefferson): menu do Combustível sem módulo sobrando'), j = app.indexOf("TELAS_V.abastBarro=telaBarroCb('abastBarro'", i); assert.ok(i > 0 && j > i, 'bloco da V345');
  const b = app.slice(i, j); assert.ok(!/gravar\(|gravarRegistro\(|apagar\(|registrarLog\(/.test(b), 'as listas novas só leem');
  assert.ok(b.includes('MODS.consumos.extra=abAntigos345;') && b.includes('abastAtivos()'), 'os lançamentos antigos do barro entram na lista de Abastecimentos, sem os anulados');
  assert.ok(app.includes("if(M.extra&&!st.f._semExtra)rows=[...rows,...M.extra()];") && app.includes('return M.extra?[...b,...M.extra()]:b'), 'a lista e a contagem usam as mesmas linhas');
  for (const r of ['rebBarro', 'compraBarro', 'abastBarro']) assert.ok(app.includes(`pode('${r}')&&!unicoAb())`), `${r} fora das abas de quem lança no Combustível`);
  assert.ok(app.includes("const FORA345=[...(so345?['#/abastBarro','#/compraBarro','#/rebBarro']:[]),...(temProg345(s)?[]:['#/clProg'])];") && app.split('!FORA345.includes(').length - 1 === 2, 'fora do menu fixo e de "Outras funções"');
  assert.ok(app.includes("const temProg345=s=>!ehCb(s)||(DATA.clProg||[]).some(p=>p.setor===s);"), 'Programações volta sozinha se houver alguma; a Lenha não muda');
  assert.ok(app.includes("JBNAV.subst(rota==='abastBarro'?'#/consumos':'#/compras')"), 'os endereços antigos levam ao lugar novo, sem prender o Voltar');
  assert.ok(app.includes("TELAS_V.barroReb") || app.includes('barroReb:'), 'no Setor do Barro as telas continuam');
  assert.equal(app.split('<style id="v345-menu-combustivel-css">').length - 1, 1, 'um bloco de aparência só');
  assert.ok(app.includes("const ABERTAS346=['rc_pagar','rc_pagar_forn','rc_vencidas'];") && app.includes('abertasCb346(UIRV,s);'), 'V346: contas em aberto do Combustível não escondem as de meses anteriores');
});

teste('sem-tolerancia-v352', 'V352: controle de jornada sem tolerância: o atraso aparece desde o primeiro minuto; o limite da CLT (art. 58, § 1º) só vale para o desconto no salário', () => {
  const app = ler('app/jb-gestao.html'), j = /<script id="jornada-v280">([\s\S]*?)<\/script>/.exec(app)[1];
  assert.ok(!/dev\.\w+>5/.test(j) && !j.includes('mais de 5 min') && !j.includes('dentro da tolerância') && !j.includes('P.e+5'), 'nenhuma tela, relatório ou aviso da jornada espera 5 minutos');
  assert.ok(j.includes('const motivosDia=x=>') && (j.match(/motivosDia\(x\)/g) || []).length === 2, 'painel e espelho dizem de onde vieram os minutos');
  assert.ok(j.includes('if(!x.desc||!x.vale)continue;') && j.includes('min:x.desc,atr:x.atr'), 'só o tempo descontável vira item de desconto');
  assert.ok(app.includes('JB_JORNADA.esperado(f,r.data)!==undefined?0:tm;') && app.includes('if(v>tm)atrasoLegal=v'), 'Gestão do ponto e Diário: atraso exato no horário novo; meses antigos ficam como estavam');
  assert.ok((app.match(/ex\.atrasoDesc\/60\*ex\.vh/g) || []).length === 2 && !/atrasoMin\/60\*/.test(app), 'folha e holerite descontam pelo limite da lei, nunca pelo atraso exato');
});
teste('perda-combustivel-v350', 'V350: perda de combustível num toque: botão discreto no início do Setor de Combustível e janela curta que grava o mesmo lançamento de estoque de sempre (tipo Perda), com o valor perdido; não entra no Financeiro; na Controladoria é despesa do mês (V351)', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const b = (/<script id="perda-comb-v350">([\s\S]*?)<\/script>/.exec(app) || [])[1]; assert.ok(b, 'bloco da V350');
  assert.ok(b.includes("await gravarRegistro('estoqueMov',st,null,true)") && b.includes("conferirRegistro('estoqueMov',st)"), 'grava pelo caminho de sempre, com as mesmas conferências');
  assert.equal(b.split('gravarRegistro(').length - 1, 1, 'um lançamento só por perda');
  assert.ok(!/apagar\(|gravar\(|fTitulos|consumos/.test(b.replace(/\/\*[\s\S]*?\*\//g, '')), 'não apaga nada nem mexe em abastecimento ou Financeiro');
  assert.ok(b.includes("const podeP=()=>pode('estoqueMov','e');") && b.includes("if(!podeP()){toast("), 'só para quem já movimenta o estoque');
  /* V351: na Controladoria é despesa do mês, com nome próprio, e aparece na tela Perdas */
  assert.ok(app.includes("perdasCombC(m).forEach(x=>add('adm',+x.custoTotal||0,'Setor de Combustível',") && !app.includes("porque:'perda de combustível'"), 'V351: entra uma vez só, em Despesas administrativas (não sobe o custo do milheiro)');
  assert.ok(app.includes('<h3 class="grupo-t">Perda de combustível em ${esc(fMes(m))}</h3>') && app.includes("S('Perda de combustível',{...tR("), 'V351: aparece na tela Perdas e no relatório dela');
  assert.ok(app.includes("if(tipo==='Perda'&&window.JB_PERDA350){JB_PERDA350.abrir(pid);return}"), 'Estoque › Mais lançamentos usa a mesma janela');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-perda-combustivel-v350.mjs')), 'teste no navegador');
  if (ci) assert.ok(ci.includes('node scripts/testar-perda-combustivel-v350.mjs'), 'teste no navegador roda na conferência automática');
});

teste('combustivel-modulo-v331', 'V331: todo o Setor de Combustível consulta do mesmo jeito: cada indicador abre a lista que o explica (mesmo total), com período, pesquisa, filtros e relatório do que está filtrado onde faltava; só leitura e só onde faltava', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  /* o mecanismo: o indicador leva o filtro para a tela e a navegação segue como sempre */
  const ini = app.indexOf('window.JB_IR={'), fim = app.indexOf("JB_IR.reg('lista'", ini);
  assert.ok(ini > 0 && fim > ini, 'existe o JB_IR');
  const nucleo = app.slice(ini, app.indexOf('function linhasFiltradas(mod){', fim));
  assert.ok(!/gravar\w*\(|aplicar\(|DATA\.\w+\s*=[^=]|location\.hash\s*=|history\.back/.test(nucleo), 'o JB_IR não grava dados nem troca de tela por fora do JBNAV');
  const mes = new Function('return (m)=>{const fimMes=' + /fimMes:(m=>[^\n]+?),\n/.exec(nucleo)[1] + ';return [m+"-01",fimMes(m)]}')();
  assert.deepEqual(mes('2026-12'), ['2026-12-01', '2026-12-31']); assert.deepEqual(mes('2028-02'), ['2028-02-01', '2028-02-29']); assert.deepEqual(mes('2027-04'), ['2027-04-01', '2027-04-30']);
  /* início do setor: só no Combustível (a Lenha, que usa a mesma função, fica como estava) */
  assert.ok(app.includes("const IR=cb&&window.JB_IR?window.JB_IR:null;"), 'os cartões do início só mudam no Combustível');
  assert.ok(app.includes("{mod:'compras',...perM,f:{status:'Concluída'}}"), 'compras do mês sem as canceladas, como o cartão');
  assert.ok(app.includes("{k:'_semVeic',l:'Sem veículo cadastrado',op:['Sim'],fn:r=>!r.localId&&!r.combLenha}"), 'filtro do grupo "Sem local"');
  /* telas que ganharam consulta */
  for (const [x, m] of [["JB_IR.reg('combLenha'", 'Combustível para lenha'], ["JB_IR.reg('dslc'", 'Estoque central de diesel'], ["JB_IR.reg('abLenha'", 'quadro do Abastecimento de lenha'], ['id="cblLista"', 'filtros do combustível para lenha'], ['id="dslHist"', 'histórico do estoque central'],
    ["consB:x=>x.setor==='barro'&&x.cls==='saida'", 'consumo do Barro'], ["consF:x=>x.setor==='fabrica'&&x.cls==='saida'", 'consumo da Fábrica'], ['data-cek="baixo"', 'estoque baixo'], ["const cartF=!venda&&s==='combustivel'", 'contas a pagar só no Combustível'],
    ['data-cbk="mes"', 'compras do barro no mês'], ['data-abmes="1"', 'consumo do barro no mês'], ["c.querySelectorAll('[data-dep]')", 'despesas de entrega do mês e por tipo'], ["fxComb?{filtros:JB_IR.filtrosTxt(mod)}", 'relatório com período e filtros']]) assert.ok(app.includes(x), m);
  /* segunda leva: as listas que só tinham botões ganharam pesquisa, período e total; Compra do barro, Viagens e Entradas ganharam relatório */
  for (const [x, m] of [["JB_IR.barra('rbh',RBH", 'Chegada de diesel do barro'], ["JB_IR.barra('cph',CPH", 'Compra do barro'], ["JB_IR.barra('abh',ABH", 'Consumo do barro'], ["JB_IR.barra('dsl',DCH", 'Estoque central'], ['id="cpExp"', 'relatório da Compra do barro'],
    ['id="meExpE"', 'relatório das Entradas de produtos'], ["BTN('de-vexp'", 'relatório das Viagens'], ['<div class="de-filtros fi-filtros${FAB.l?\' de-ab\':\'\'}" data-def>', 'Despesas de entrega no padrão de filtros'], ["JB_IR.reg('pneus'", 'cartões de Pneus'], ["k:'_grupo',l:'Grupo de custo'", 'serviços de pneu por grupo'], ['id="cbBus"', 'pesquisa nas bombas']]) assert.ok(app.includes(x), m);
  /* defeitos corrigidos: o relatório do Estoque respeita a pesquisa; saldo não se soma; a lista das Despesas de entrega é cartão no celular, sem tocar na Controladoria */
  assert.ok(app.includes('const rows=mvF().map(x=>{'), 'o Exportar das movimentações usa a lista filtrada, com a pesquisa');
  const ns = new RegExp(/const NAO_SOMA=\/(.+)\/i;/.exec(app)[1], 'i'); for (const c of ['Fim', 'Saldo central após', 'Saldo após', 'Início']) assert.ok(ns.test(c), c + ' não soma'); for (const c of ['Litros', 'Entradas', 'Barro', 'Fábrica', 'Total', 'Valor', 'Custo']) assert.ok(!ns.test(c), c + ' continua somando');
  /* V348: as Despesas de entrega saíram da casca da Controladoria (pedido do dono, 28/12/2026): ficam na casca do Setor de Combustível */
  assert.ok(!app.includes('ctl-lay de-lay') && (app.match(/#ctlLay \.tbl(?!:where)/g) || []).length === 1, 'as Despesas de entrega não usam a casca da Controladoria, e as tabelas dela continuam como estavam (a regra que sobra é a de impressão)');
  assert.ok(app.includes('#conteudo #dslTab table.lc>tbody>tr>td.lc-d[data-l="Litros"]{display:block!important'), 'no celular, o histórico do estoque central mostra os litros de cada movimentação');
  /* o que não podia mudar: a janela do dia no cartão Hoje e as regras de cálculo */
  assert.ok(app.includes("JB_HOJE.tile('clenha',kpiV('c1','bomba','Hoje'"), 'o cartão Hoje do combustível para lenha segue com a janela do dia');
  for (const [f, ate] of [['function telaCombLenha(c){', '\n}\n'], ['function kpisDslC(m,href,aqui){', '/* faixa curta do estoque central']]) { const i = app.indexOf(f); assert.ok(i > 0, f); const j = app.indexOf(ate, i); assert.ok(j > i, f + ' tem fim'); const corpo = app.slice(i, j); assert.ok(!/gravar\w*\(|aplicar\(|DATA\.\w+\s*=[^=]/.test(corpo), f + ' só consulta'); }
  if (ci) assert.ok(existsSync(join(RAIZ, 'docs/combustivel-modulo-v331.md')), 'nota da versão');   /* o pacote que vai para o Netlify não leva docs/ nem .github/ */
  assert.ok(ler('scripts/testar-combustivel-modulo-v331.mjs').includes('vidroTodos: true'), 'o teste roda no visual Vidro claro, o da produção');
  if (ci) assert.ok(ci.includes('node scripts/testar-combustivel-modulo-v331.mjs'), 'teste no navegador roda na conferência automática');
});

teste('relatorio-condutor', 'V255: relatório "Carradas por condutor" no Setor do Barro (planilha: dono da caçamba, condutor, veículo, descrição, carradas, óleo diesel e acumulados de carradas e de valor), só leitura, com filtro de condutor; o valor padrão da carrada e as 19 t por carrada vêm da configuração do barro', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  assert.ok(app.includes("['condutor','Carradas por condutor (planilha)']"), 'o relatório entra na lista dos relatórios do barro');
  assert.ok(app.includes("if(id==='condutor')return dadosCondutor(xs);") && app.includes('function dadosCondutor(xs){'), 'o relatório é calculado por dadosCondutor');
  assert.ok(app.includes("{k:'dono',l:'Dono da caçamba'},{k:'cond',l:'Condutor'},{k:'veic',l:'Veículo'},{k:'desc',l:'Descrição'},{k:'car',l:'Carradas',t:'num'},{k:'dsl',l:'Óleo diesel (L)',t:'num'},{k:'acar',l:'Total/carradas',t:'num'},{k:'aval',l:'Valor/carradas',t:'moeda'}"), 'as colunas são as da planilha dos condutores');
  assert.ok(app.includes("extra:ehCond(id)?{l:'Condutor',op:()=>optsCond().map(x=>x[1])}"), 'o filtro do relatório é o Condutor');
  assert.ok(app.includes("abastDe(l,data).litros") && app.includes("c.abastecidoEm===V&&!c.localId&&!c.cancelado&&c.data===data&&mesmoNomeC(c.operador,nomeMot(mot))"), 'o diesel é o do veículo do condutor mais o avulso do barro no nome dele (cancelado não entra)');
  assert.ok(!app.slice(app.indexOf('function dadosCondutor(xs){'), app.indexOf('function fmtR(c,v){')).match(/await |gravar\(|apagar\(/), 'o relatório só lê: não grava nem apaga nada');
  assert.ok(ler('scripts/testar-relatorio-condutor-v255.mjs').includes('V255'), 'teste no navegador da V255');
  if (ci) assert.ok(ci.includes('node scripts/testar-relatorio-condutor-v255.mjs'), 'teste no navegador roda na conferência automática');
});

teste('producao-so-nome', 'V257: a produção do barro (Lançar carrada e Extração do dia) é lançada só pelo nome do motorista, sem escolher caçamba; a caçamba só aparece no abastecimento; carradas antigas continuam com a caçamba que já tinham', () => {
  /* a pasta .github não vai para a publicação da nuvem: lá esta conferência do CI é pulada */
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const car = app.slice(app.indexOf('function errosCarrada(k){'), app.indexOf('/* ---------- Outras despesas da extração ---------- */'));
  assert.ok(car.includes('Nome (motorista)') && car.includes('Só pelo nome. A caçamba só aparece na hora do abastecimento.'), 'o lançamento rápido tem um só campo: Nome (motorista)');
  assert.ok(!car.includes('id="cbCac"') && !car.includes("data-cv=\"cacId\"") && !car.includes('Escolha a caçamba'), 'o lançamento rápido não tem campo nem exigência de caçamba');
  assert.ok(car.includes("carradas:[{lid:novoId(),motoristaId:CARR.motId,cacambaId:'',qtd:1,"), 'a carrada rápida é gravada sem caçamba');
  const lin = app.slice(app.indexOf('function linhasCar(d,trav){'), app.indexOf('/* V234: o operador da máquina é escolhido entre os cadastrados'));
  assert.ok(!lin.includes('data-cc="cacambaId"') && !lin.includes("td('Caçamba'"), 'a Extração do dia não tem campo de caçamba nas linhas');
  assert.ok(app.includes('<th>Motorista</th><th class="num">Carradas</th><th class="num">Valor da carrada</th>') && !app.includes('<th>Caçamba</th><th class="num">Carradas</th>'), 'a tabela de carradas não tem coluna de caçamba');
  assert.ok(!app.includes('data-cadb="barroCac">${ic(\'cacamba\')}Cadastrar caçamba'), 'a Extração do dia não oferece mais "Cadastrar caçamba"');
  assert.ok(app.includes("a.push('O motorista '+nomeMot(l.motoristaId)+' aparece duas vezes neste lançamento."), 'o aviso de linha repetida é pelo nome do motorista');
  assert.ok(app.includes("cacambaId:l.cacambaId||''"), 'o que já estava gravado com caçamba é mantido ao salvar de novo (nada é apagado)');
  assert.ok(ler('scripts/testar-producao-so-nome-v257.mjs').includes('V257'), 'teste no navegador da V257');
  if (ci) assert.ok(ci.includes('node scripts/testar-producao-so-nome-v257.mjs'), 'teste no navegador roda na conferência automática');
});

teste('guia-controller', 'V242: Guia do controller na Controladoria — manual vivo de interpretação (DRE linha a linha, indicadores, NCG, caixa, custos, diagnóstico, conversa, perguntas, comparativos, relatório gerencial, casos, referências), só leitura por cima de window.CONTROLADORIA', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes("'ctlGuia'") && app.includes("{r:'#/ctlGuia',m:'ctlGuia',ic:'livro',l:'Guia do controller'}"), 'rota e aba ctlGuia registradas no setor');
  assert.ok(app.includes("['Aprendizado',['ctlGuia']]"), 'grupo Aprendizado no menu');
  assert.ok(app.includes('<script id="guia-controladoria-v242">'), 'bloco aditivo do guia');
  assert.ok(app.includes('window.GUIA_CTL={tela:telaGuia,pdf:pdfGuia'), 'o guia expõe tela e PDF');
  assert.ok(app.includes('valInd,mesSel,fechado,') && app.includes('V242: o Guia do controller lê por aqui'), 'CONTROLADORIA exporta valInd/mesSel/fechado para o guia (só leitura)');
  assert.ok(app.includes("if(aba==='ctlGuia'&&window.GUIA_CTL)"), 'PDF da aba Guia = relatório gerencial');
  // conteúdo mínimo pedido no prompt do dono
  ['Guia do controller','DRE linha a linha','Necessidade de capital de giro','efeito tesoura','Liquidez corrente','Retorno sobre o patrimônio líquido','Ciclo financeiro','Margem de contribuição','Guia de conversa com o empresário','Roteiro de investigação','Resumo executivo','Casos práticos completos','Lei 6.404/1976','Fleuriet','Eliseu Martins','Assaf Neto'].forEach(t => assert.ok(app.includes(t), 'conteúdo: ' + t));
  assert.ok(app.includes('gc-tag fato') && app.includes('gc-tag hip'), 'fato × hipótese etiquetados');
  assert.ok(app.includes('O sistema ainda não calcula este indicador') || app.includes('O sistema ainda não tem este número'), 'o que falta aparece como falta, nunca inventado');
});

teste('balanco', 'V333: Balanço Patrimonial na Controladoria — bloco próprio, nasce vazio, não lê saldo de nenhum setor, grava só bpconta e bpsaldo na coleção ctl, não apaga nada, integração desligada', () => {
  const app = ler('app/jb-gestao.html');
  const b = app.slice(app.indexOf('<script id="balanco-v333">'), app.indexOf('</script>', app.indexOf('<script id="balanco-v333">')));
  assert.ok(b.length > 5000 && app.split('<script id="balanco-v333">').length === 2, 'bloco do balanço uma vez só');
  assert.ok(app.includes("{r:'#/ctlBal',m:'ctlBal'") && app.includes("['ctlDRE','ctlBal',"), 'rota, aba e item do menu');
  const cod = b.slice(b.indexOf('(()=>{'));
  assert.ok(!/calcMes|setoresMes|docMes|valorContabil|deprMes/.test(cod), 'não lê os números da Controladoria nem dos setores');
  assert.deepEqual([...new Set(cod.match(/DATA(\.\w+|\[[^\]]+\])/g))], ['DATA[COL]'], 'só lê a própria coleção');
  assert.ok([...cod.matchAll(/await gravar\((\w+)/g)].every((x) => x[1] === 'COL') && !/apagar\(/.test(cod), 'só grava na coleção ctl e nunca apaga');
  assert.deepEqual([...new Set([...cod.matchAll(/tipo:'(bp\w+)'/g)].map((x) => x[1]))].sort(), ['bpconta', 'bpsaldo'], 'só dois tipos de registro');
  assert.ok(cod.includes("INTEGRACAO=Object.freeze({ativa:false"), 'integração desligada');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-balanco-v333.mjs')), 'teste no navegador');
});

teste('contas-receber', 'V243: Contas a receber no Setor Financeiro — módulo à parte (títulos, recebimentos e cobranças em tipos próprios do Financeiro), entrada única no Caixa e bancos, Contas a pagar intacto', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  for (const id of ['<style id="contas-receber-v243-css">', '<script id="contas-receber-v243">']) assert.equal(app.split(id).length - 1, 1, id + ' uma vez só');
  const ini = app.indexOf('<script id="contas-receber-v243">'), fim = app.indexOf('</script>', ini);
  assert.ok(ini > 0 && fim > ini, 'bloco do módulo encontrado');
  const m = app.slice(ini, fim);
  /* dados: tipos próprios dentro do Financeiro, nada de coleção nova nem de migração */
  assert.ok(m.includes("const TIPOS_R={crTit:'crtit',crRec:'crrec',crCob:'crcob'};") && m.includes('Object.assign(TIPO,TIPOS_R);'), 'três tipos próprios (título, recebimento, cobrança)');
  assert.ok(m.includes("gravar('crTit'") && m.includes("gravar('crRec'") && m.includes("gravar('crCob'"), 'tudo grava pelo caminho normal do sistema (banco central, auditoria)');
  assert.ok(/reservarSeqV\('numeracao\/contasReceber'/.test(m), 'numeração CR-0001 reservada pelo mesmo mecanismo das vendas');
  /* regra absoluta do pedido: não mexe no Contas a pagar */
  for (const proibido of ["gravar('fTitulos'", "gravar('fPagamentos'", 'FINANCEIRO_SETOR.obrigacoes=', 'DATA.fTitulos.', "apagar('fTitulos'", "remover('fTitulos'"])
    assert.ok(!m.includes(proibido), 'o módulo não escreve no Contas a pagar: ' + proibido);
  /* Caixa e bancos e Fluxo: por ganchos de leitura, uma entrada por recebimento, sem duplicar */
  assert.ok(m.includes("window.MOV_EXTRA.push(movimentos)") && m.includes("k:'rc:'+r.id"), 'recebimentos entram no Caixa e bancos por MOV_EXTRA, com chave única rc:');
  assert.ok(m.includes('window.CR_PREVISTO=') && app.includes("typeof window.CR_PREVISTO==='function'?window.CR_PREVISTO():[]"), 'saldo em aberto entra no Fluxo de caixa › Previsto');
  /* permissões e rota */
  assert.ok(m.includes("const FV=['admin','financeiro','gerente'],FE=['admin','financeiro'];") && m.includes('Object.assign(PERM,{fReceber:{v:FV,e:FE}});'), 'quem vê (admin, financeiro, gerente) e quem lança (admin, financeiro)');
  assert.ok(m.includes('ROTAS_SETOR.push(ROTA)') && m.includes('Object.assign(TELAS_V,{fReceber:el=>shellF(el,') && m.includes("window.FIN_ABAS_EXTRA.push({depois:'fMeis'"), 'aba no Financeiro, rota do setor e tela registradas');
  /* nada de exemplo nem de faixa de prévia no programa real */
  for (const sobra of ['__CR_PREVIA', 'rc-prev', 'Roteiro de teste', 'bx1']) assert.ok(!m.includes(sobra), 'sem resto da prévia: ' + sobra);
  /* só a linha do Previsto mudou no código antigo */
  assert.ok(app.includes("function aReceber(){const ext=(()=>{try{return typeof window.CR_PREVISTO==='function'?window.CR_PREVISTO():[]}catch(e){return[]}})();if(!pode('receber'))return ext;const out=[...ext];"), 'única mudança no código antigo: o Previsto lê o gancho');
  if (ci) assert.ok(ci.includes('node scripts/testar-contas-receber.mjs'), 'teste no navegador roda na conferência automática');
});

teste('almox-custo-medio', 'V248: custo médio do almoxarifado é ponderado móvel — a cada compra com preço, (saldo × custo atual + compra) ÷ (saldo + comprado); o que já saiu não pesa; referência entra na média; só muda o cálculo', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('let MA={b:null,v:null};'), f = app.indexOf('const estI=id=>calcAlm()[id]||VZ;');
  assert.ok(i > 0 && f > i, 'bloco calcAlm encontrado');
  const mk = (DATA) => new Function('DATA', 'CA', 'window', 'soma', 'r2', 'r3', app.slice(i, f) + ';return calcAlm;')(DATA, 'almEntradas', {}, (a, fn) => a.reduce((t, x) => t + fn(x), 0), (x) => Math.round(x * 100) / 100, (x) => Math.round(x * 1000) / 1000);
  const base = () => ({ almEntradas: [], almSaidas: [], almDevolucoes: [], almAjustes: [], almEpis: [], almEmprestimos: [], almItens: [], clCtrl: null, estoqueMov: null });
  const ent = (id, data, itens, frete = 0) => ({ id, data, criadoEm: data + 'T10:00:00Z', itens, frete });
  const perto = (a, b, m) => assert.ok(Math.abs(a - b) < 0.005, `${m}: ${a} ≠ ${b}`);
  let D, r;
  /* estoque que veio da contagem (referência) entra na média com a primeira compra: (2×75 + 4×170) ÷ 6 */
  D = base(); D.almItens = [{ id: 'x', custoRef: 75 }];
  D.almAjustes = [{ itemId: 'x', tipo: 'entrada', qtd: 2, data: '2026-11-25', criadoEm: '2026-11-25T09:00:00Z' }];
  D.almEntradas = [ent('e1', '2026-12-11', [{ itemId: 'x', qtd: 4, preco: 170 }])];
  r = mk(D)().x; perto(r.cm, 138.3333, 'referência na média'); perto(r.valor, 830, 'valor'); assert.equal(r.saldo, 6); perto(r.cmAcum, 170, 'média antiga continua disponível'); assert.equal(r.eqc, 4);
  /* o que já saiu não pesa: 10 a 10, saem 10, entram 10 a 20 → 20 */
  D = base(); D.almEntradas = [ent('a', '2026-11-01', [{ itemId: 'x', qtd: 10, preco: 10 }]), ent('b', '2026-12-01', [{ itemId: 'x', qtd: 10, preco: 20 }])];
  D.almSaidas = [{ id: 's', data: '2026-11-20', criadoEm: '2026-11-20T10:00:00Z', itens: [{ itemId: 'x', qtd: 10 }] }];
  perto(mk(D)().x.cm, 20, 'o que saiu não pesa');
  /* saiu parte: 10 a 10, saem 4, entram 6 a 20 → (6×10 + 6×20) ÷ 12 = 15 */
  D = base(); D.almEntradas = [ent('a', '2026-11-01', [{ itemId: 'x', qtd: 10, preco: 10 }]), ent('b', '2026-12-01', [{ itemId: 'x', qtd: 6, preco: 20 }])];
  D.almSaidas = [{ id: 's', data: '2026-11-20', criadoEm: '2026-11-20T10:00:00Z', itens: [{ itemId: 'x', qtd: 4 }] }];
  r = mk(D)().x; perto(r.cm, 15, 'saiu parte'); assert.equal(r.saldo, 12);
  /* frete rateado entra no custo da compra */
  D = base(); D.almEntradas = [ent('a', '2026-11-01', [{ itemId: 'x', qtd: 10, preco: 10 }], 20)];
  perto(mk(D)().x.cm, 12, 'frete');
  /* estoque sem valor nenhum não dilui a compra */
  D = base(); D.almItens = [{ id: 'x' }]; D.almAjustes = [{ itemId: 'x', tipo: 'entrada', qtd: 8, data: '2026-11-01', criadoEm: '2026-11-01T09:00:00Z' }];
  D.almEntradas = [ent('a', '2026-12-01', [{ itemId: 'x', qtd: 4, preco: 10 }])];
  r = mk(D)().x; perto(r.cm, 10, 'sem valor não dilui'); assert.equal(r.saldo, 12);
  /* entrada sem preço, ajuste e EPI não mexem no custo */
  D = base(); D.almEntradas = [ent('a', '2026-11-01', [{ itemId: 'x', qtd: 10, preco: 10 }]), ent('b', '2026-11-05', [{ itemId: 'x', qtd: 5, preco: '' }])];
  D.almAjustes = [{ itemId: 'x', tipo: 'saida', qtd: 1, data: '2026-11-06', criadoEm: '2026-11-06T10:00:00Z' }];
  D.almEpis = [{ itemId: 'x', qtd: 2, data: '2026-11-07', criadoEm: '2026-11-07T10:00:00Z' }];
  r = mk(D)().x; perto(r.cm, 10, 'sem preço, ajuste e EPI'); assert.equal(r.saldo, 12);
  /* estoque zerado: a compra nova vale o preço novo, o custo antigo não volta */
  D = base(); D.almItens = [{ id: 'x', custoRef: 5 }];
  D.almEntradas = [ent('a', '2026-11-01', [{ itemId: 'x', qtd: 3, preco: 8 }]), ent('b', '2026-12-01', [{ itemId: 'x', qtd: 3, preco: 12 }])];
  D.almSaidas = [{ id: 's', data: '2026-11-20', criadoEm: '2026-11-20T10:00:00Z', itens: [{ itemId: 'x', qtd: 3 }] }];
  perto(mk(D)().x.cm, 12, 'estoque zerado');
  /* item só com referência segue valendo a referência; "sem compra com preço" não mudou */
  D = base(); D.almItens = [{ id: 'y', custoRef: 7 }]; D.almAjustes = [{ itemId: 'y', tipo: 'entrada', qtd: 5, data: '2026-11-01', criadoEm: '2026-11-01T09:00:00Z' }];
  r = mk(D)().y; perto(r.cm, 7, 'só referência'); perto(r.valor, 35, 'valor da referência'); assert.equal(r.eqc, 0);
  /* só o cálculo mudou: nada grava, as requisições já gravadas guardam o custo da hora, e as regras de "sem valor" seguem iguais */
  assert.ok(app.includes("const semValorI=i=>{if(!i)return false;const xc=cmbInfo(i);if(xc&&xc.cm>0)return false;const e=estI(i.id);return !(e.eqc>0)&&!(+e.ref>0)};"), 'regra de "sem valor" intacta');
  assert.ok(app.includes('const cu=velho&&+velho.custoUnit>0?+velho.custoUnit:Math.round(estI(l.itemId).cm*10000)/10000;return{itemId:l.itemId,qtd:q,custoUnit:cu,custoTotal:r2(q*cu)}'), 'requisição grava o custo médio do momento');
});

teste('almox-entradas-saidas', 'V250: relatório gerencial de entradas e saídas do almoxarifado (dia a dia) é só consulta — bloco próprio, não grava nem apaga nada, não muda de tela pelo hash, usa JBNAV, só acrescenta a rota, a aba e o atalho; transferência e acerto de contagem ficam de fora; unidade de medida nunca é somada com outra', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="alm-es-v250">'), f = app.indexOf('</script>', i);
  assert.ok(i > 0 && f > i, 'bloco alm-es-v250 encontrado');
  assert.equal(app.split('<script id="alm-es-v250">').length - 1, 1, 'o bloco existe uma vez só');
  const b = app.slice(i, f), semCom = b.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\b(gravar|salvar|salvarReg|apagar|excluir|remover|atualizarReg|criarReg)\w*\s*\(/.test(semCom), 'o relatório não chama nenhuma rotina que grava, apaga ou muda registro');
  assert.ok(!/DATA\.\w+\s*(=[^=]|\.push\(|\.splice\(|\.unshift\(|\.pop\(|\.shift\(|\.sort\()/.test(semCom.replace(/\(DATA\.\w+\|\|\[\]\)/g, '')), 'o relatório não altera nenhuma coleção do sistema');
  assert.ok(!/location\.(hash|replace|assign)\s*=|history\.(back|go|pushState|replaceState)\(/.test(semCom), 'a navegação passa só pelo JBNAV');
  assert.ok(semCom.includes("const ROTA='almRelES';") && semCom.includes('TELAS_V[ROTA]=') && semCom.includes('Object.assign(PERM,{[ROTA]:'), 'rota e permissão ligadas pelo bloco, sem mexer nas existentes');
  assert.ok(semCom.includes('S.almox.abas=function(){') && semCom.includes('TELAS_V.almRel=function(el){'), 'aba e atalho acrescentados por cima das telas existentes (nada reescrito)');
  assert.ok(/if\(a\.inventarioId\)\{falt\.acertos\.push/.test(semCom), 'acerto de contagem do inventário não é movimento');
  assert.ok(semCom.includes('movsAlmSaldo') && /falt\.transf\.push/.test(semCom) && !/lado:'(ent|sai)',sub:'transf/.test(semCom), 'transferência entre setores só é contada no aviso do rodapé, nunca vira entrada ou saída');
  assert.ok(semCom.includes('if(!e||e.cancelado)return;'), 'compra cancelada não aparece');
  assert.ok(semCom.includes("lado:'dev'") && !/lado:'sai',sub:'dev'/.test(semCom), 'devolução é um bloco à parte, não é descontada das saídas');
  assert.ok(semCom.includes("const m=new Map();L.forEach(x=>m.set(x.un||'—',(m.get(x.un||'—')||0)+x.qtd));"), 'quantidade é somada por unidade de medida');
  assert.ok(/vt:sp\?null:/.test(semCom) && /vu:c>0\?c:null/.test(semCom), 'sem preço fica "sem valor" (null), nunca zero inventado');
  assert.ok(/pode\(ROTA\)/.test(semCom), 'só abre para quem já vê o Relatórios do Almoxarifado');
});

teste('pneus', 'V256: módulo Pneus do Setor de Combustível — bloco próprio que só acrescenta; usa a coleção clCtrl que já existia (sem migração); nenhum pneu, nota ou lançamento é apagado; nota fiscal opcional (fica pendente); troca rápida (instalar / saída); instalação em Manutenção; valor de mercado à parte; serviço nunca muda o valor de compra; navegação só pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="pneus-v256">'), f = app.indexOf('</script>', i);
  assert.ok(i > 0 && f > i, 'bloco pneus-v256 encontrado');
  assert.equal(app.split('<script id="pneus-v256">').length - 1, 1, 'o bloco existe uma vez só');
  assert.equal(app.split('<style id="pneus-v256-css">').length - 1, 1, 'o estilo existe uma vez só');
  const b = app.slice(i, f), semCom = b.replace(/(^|[\s;{}])\/\*[\s\S]*?\*\//g, '$1'); /* só tira comentários de verdade: "image/*" dentro de texto não conta */
  assert.ok(!/<!--/.test(b) && !/<\/script/i.test(b), 'sem <!-- nem </script dentro do bloco');
  assert.ok(!/location\.(hash|replace|assign)\s*=|history\.(back|go|pushState|replaceState)\(/.test(semCom), 'a navegação passa só pelo JBNAV');
  assert.ok(semCom.includes("const COL='clCtrl';"), 'os registros ficam na coleção clCtrl que já existia (nenhuma coleção nova, nenhuma migração)');
  assert.ok(/apagar=async function\(col,rec\)\{if\(TIPO\[col\]\)/.test(semCom) || /registros de pneus não são apagados/.test(semCom), 'apagar registro de pneu é recusado');
  assert.ok(/semExcluir:true,imutavel:true/.test(semCom), 'movimentação de pneu é imutável e não tem excluir');
  assert.ok(/Só administrador ou gerente cancela lançamentos\./.test(semCom) && /Já cancelado\./.test(semCom), 'só administrador ou gerente cancela, e o lançamento continua no histórico');
  assert.ok(!/A nota fiscal anexada é obrigatória\./.test(semCom) && /a foto do pneu é obrigatória/.test(semCom), 'a nota fiscal não é mais obrigatória na entrada de pneu; a foto do pneu continua sendo');
  assert.ok(/const nfFalta=/.test(semCom) && /tipo:'NF pendente'/.test(semCom), 'o que falta na nota fiscal (número, fornecedor, arquivo) vira pendência e alerta');
  assert.ok(/MODS\.pnTroca=/.test(semCom) && /async function aplicarTroca\(/.test(semCom) && /pn-troca/.test(semCom) && /tipo:'Troca incompleta'/.test(semCom), 'troca rápida (instalar / saída) lança retirada, instalação e serviço, com botão no painel e alerta de troca incompleta');
  assert.ok(/'pnServ','ferramenta','Manutenção \/ Instalação'/.test(semCom) && /TIPOS_SERV=\['Instalação'/.test(semCom), 'a aba Manutenção virou Manutenção / Instalação e ganhou o tipo Instalação');
  assert.ok(/k:'valorMercado'/.test(semCom) && /valorMerc/.test(semCom), 'valor de mercado do pneu existe à parte do valor da nota fiscal');
  assert.ok(/novoLanc\('pnRef'/.test(semCom) && /#\/pnNota\/novo/.test(semCom) && /modalP\(/.test(semCom) && (semCom.match(/modalV\(/g) || []).length === 1, 'o lançamento da nota e o da referência de preço usam a janela padrão; as janelinhas do módulo passam todas por modalP, que rola por dentro');
  assert.ok(/saldo inicial/i.test(semCom), 'pneu que já existia entra como saldo inicial, sem nota retroativa');
  assert.ok(/'Pneus'\]/.test(app) && app.includes("['#/pneus','pneu','Pneus'"), 'item Pneus acrescentado ao menu do Controle e aos fixos do Combustível');
  assert.ok(!/DATA\.(locais|veiculos|frota)\s*(=[^=]|\.push\(|\.splice\()/.test(semCom), 'o cadastro de veículos é reaproveitado, nunca duplicado nem alterado');
});

teste('bomba-barro', 'V267: o totalizador da bomba de diesel conta também o abastecimento de máquina lançado no Setor do Barro (retroescavadeira) — só leitura: nada é copiado nem gravado, o estoque central não muda; saída anulada, extração, outro combustível e lançamento anterior à leitura de partida ficam de fora; a tela Conferência das bombas mostra a linha "Barro:"', () => {
  const app = ler('app/jb-gestao.html');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('function bombaBarro(p)'), f = app.indexOf('function bombaEventos', i);
  assert.ok(i > 0 && f > i, 'função bombaBarro encontrada antes de bombaEventos');
  const b = app.slice(i, f);
  assert.ok(/x\.tipo==='saida'&&x\.origem==='abastecimento'&&!x\.anulada/.test(b), 'só conta saída de abastecimento que não foi anulada (extração e entrada ficam de fora)');
  assert.ok(/combBarro55\(x\)===nm/.test(b) && /String\(x\.criadoEm\|\|''\)>em/.test(b), 'respeita o combustível (S10 x S500) e só conta depois da leitura de partida');
  assert.ok(!/gravar\(|aplicar\(|\.insert\(|\.push\(|DATA\.consumos\s*=|DATA\.barroDsl\s*=/.test(b), 'só lê: não grava nem copia nada');
  assert.ok(/bombaDepois\(p\)\.concat\(bombaBarro\(p\)/.test(app), 'bombaEventos soma os abastecimentos do Barro aos da fábrica');
  assert.ok(/litrosBarro/.test(app) && /nBarro/.test(app), 'o total informa quantos litros e abastecimentos vieram do Barro');
  assert.ok(app.includes("x.barro?'Barro: '"), 'a Conferência das bombas mostra a linha do Barro');
  assert.ok(ler('scripts/testar-bomba-barro-v267.mjs').includes('V267'), 'teste no navegador da V267');
  if (ci) assert.ok(ci.includes('node scripts/testar-bomba-barro-v267.mjs'), 'teste no navegador roda na conferência automática');
});

teste('combustivel-extracao', 'V269: o combustível do barro lançado no Setor de Combustível (ou no Abastecer máquina) entra sozinho no custo da extração, pela data, sem contar duas vezes com a máquina da Extração do dia e sem gravar nada', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('function combSolto(de,ate)'), f = app.indexOf('const extsPeriodo=', i);
  assert.ok(i > 0 && f > i, 'combSolto e custoPer existem');
  const b = app.slice(i, f);
  assert.ok(/puxa\.has\(k\)\)return/.test(b) && /dig\.has\(k\)/.test(b), 'máquina que já está na Extração da mesma data não conta de novo');
  assert.ok(/c\.cancelado/.test(b) && /Veículo de terceiro/.test(b) && /abastAtivos\(\)/.test(b), 'cancelado, anulado e terceiro ficam de fora');
  assert.ok(!/gravar\(|aplicar\(|DATA\.\w+\s*=[^=]/.test(b), 'só lê');
  assert.ok(app.includes("const km=custoPer(m+'-01',fimM(m))"), 'o painel da extração usa o custo do período');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  if (ci) assert.ok(ci.includes('node scripts/testar-combustivel-extracao-v269.mjs'), 'teste no navegador roda na conferência automática');
});

teste('vendas', 'V281: vendedor vê só as vendas dele (filtro no servidor), só lança no próprio nome e o número da venda não repete', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js');
  assert.ok(nv.includes('window.JB_SO_MINHAS_VENDAS = d.soMinhasVendas === true;'), 'a nuvem avisa o programa');
  assert.ok(app.includes("maxL=await ultimoNumSrvV(doc,maxL);") && app.includes("rpc('jb_venda_numero',{p_tipo:t})"), 'número pelo servidor');
  assert.ok(app.includes('if(soMinhasVendasV()&&APP.uid)'), 'lista de vendedores só com o próprio');
  if (!existsSync(join(RAIZ, 'supabase/migrations/20261222150000_seg_vendedor_so_as_dele.sql'))) return;   // o pacote da nuvem não leva as migrações
  const m = ler('supabase/migrations/20261222150000_seg_vendedor_so_as_dele.sql');
  assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261222150000_seg_vendedor_so_as_dele.down.sql')), 'reversão descrita');
  assert.ok(!/\bdrop\b/i.test(m.replace(/--.*$/gm, '')), 'a migração só acrescenta');
  assert.match(m, /not \(c\.raiz in \(''vendas'', ''orcamentos''\) and seg\.vendedor_restrito\(\)\)/, 'sem leitura direta');
  assert.match(m, /revoke all on function public\.jb_venda_numero\(text\) from public, anon;/);
});

teste('programa', 'V282: salário-família desabilitado no Setor Pessoal (some das telas e não entra no holerite nem na folha), sem apagar dados', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('const SAL_FAMILIA_ATIVO=false;'), 'chave desligada');
  assert.ok(/function salarioFamiliaDe\(fid,bruto,ref\)\{\s*if\(!SAL_FAMILIA_ATIVO\)return\{valor:0,cotas:0\}/.test(app), 'cálculo desligado');
  assert.ok(app.includes("...(SAL_FAMILIA_ATIVO?[{k:'salarioFamilia'"), 'campo escondido no cadastro do dependente');
});

teste('almoxarifado', 'V291: ficha da entrada no desenho do setor (cartões, itens primeiro, abas) com todos os botões de antes', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('function detalheE(c,e){'), f = app.indexOf('async function excluirE(e){', i); const b = app.slice(i, f);
  assert.ok(i > 0 && f > i && b.includes('en-ks') && b.indexOf('Itens recebidos</h3>') < b.indexOf('data-enpn="c"'), 'cartões no alto e itens antes da conferência');
  ['id="edDoc"', 'id="edExc"', 'id="edFin"', '/editar', 'data-tpg', 'data-tab', 'a03Galeria(cf.arq', 'historicoHtml('].forEach((x) => assert.ok(b.includes(x), 'mantém ' + x));
});

teste('programa', 'V297: ficha padrão (desenho da V291) na requisição, compra, venda, barro, orçamento e pedido; o montador roda depois de todos os blocos e só move o que já está na tela', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="v297-ficha-padrao-js">'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(i > 0 && i > app.lastIndexOf('{const d0=detalheOpV;detalheOpV=function(c,O,v){d0(c,O,v);'), 'o montador vem por último');
  ['detalheOpV', 'detalheOrcV', 'detalhePedidoV'].forEach((f) => assert.ok(b.includes(f + '=function'), f + ' usa o padrão'));
  assert.ok(app.includes("tira:'.resumo.alm04-res'") && app.includes("console.warn('V297 barro'"), 'requisição e barro usam o padrão');
  assert.ok(!/gravar\(|apagar\(|registrarLog\(|DATA\.\w+\s*=[^=]/.test(b), 'só aparência: não grava nem muda dado');
  assert.ok(b.includes('const resto=secs.filter(q=>!q.ok)'), 'quadro desconhecido continua na tela');
});

teste('navegacao', 'V298: fechar o comprovante ou o lançamento devolve à tela de onde ele foi aberto; janela Vendas de hoje com o nome do cliente', () => {
  const app = ler('app/jb-gestao.html');
  assert.ok(app.includes('fecharOrigem:function(h,reg)') && (app.match(/JBNAV\.fecharOrigem\(/g) || []).length >= 3, 'os três fechamentos usam a origem');
  assert.ok(app.includes('const linV=x=>linVd(x&&x.v?x.v:x);'), 'a janela lê a própria venda');
});

teste('vidro', 'V302: Setor Pessoal no celular com tudo o que tem no computador; só aparência e só no DP', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<style id="v302-dp-celular">'), f = app.indexOf('</style>', i); const css = app.slice(i, f);
  assert.ok(i > 0 && css.split('\n').filter((l) => l.startsWith('html')).every((l) => /^html\.vis-vc(\.casca2)? body(\.vc-dp|\.dp-cel|:is\(\.vc-dp,\.dp-cel\))/.test(l)), 'toda regra vale só no Setor Pessoal com o Vidro claro');
  const j = app.indexOf('<script id="v302-dp-celular-js">'); const b = app.slice(j, app.indexOf('</script>', j));
  assert.ok(j > 0 && !/gravar\(|apagar\(|registrarLog\(|DATA\.\w+\s*=[^=]/.test(b), 'não grava nem muda dado');
  assert.ok(app.includes("closest('header.top .c3-rot:not(.c3-novo)')"), 'o + Novo não abre os Módulos');
});

teste('vidro', 'V316: fora do componente das listas em cartão, nenhuma regra solta com os nomes dele (.lc-t, .lc-m, .lc-v)', () => {
  // Em 23/12/2026 a tela de créditos da Lenha (V310) trouxe ".lc-t b{font-size:28px}" solto e o nome de TODA lista do programa ficou gigante.
  const app = ler('app/jb-gestao.html'), soltos = [];
  for (const [, id, bruto] of app.matchAll(/<style id="([^"]+)">([\s\S]*?)<\/style>/g)) {
    const css = bruto.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const pedaco of css.split('}')) {
      const partes = pedaco.split('{'); if (partes.length < 2) continue;
      for (const sel of partes[partes.length - 2].split(',')) if (/^\.lc-(t|m|v)(?![\w-])/.test(sel.trim())) soltos.push(id + ': ' + sel.trim());
    }
  }
  assert.deepEqual(soltos, [], 'regra que começa por .lc-t, .lc-m ou .lc-v precisa estar presa a um quadro próprio (como .lc-p) ou à tabela das listas');
  const i = app.indexOf('<style id="v310-lenha-creditos-estilos">'), v310 = app.slice(i, app.indexOf('</style>', i));
  assert.ok(i > 0 && v310.includes('.lc-p .lc-t b{display:block;font-size:clamp(22px,6.4vw,28px)'), 'o total grande continua na tela de créditos da Lenha');
  assert.ok(app.includes('html.casca2 .tabwrap.lc-wrap:is(.v82-rola-dir,.v82-rola-esq){-webkit-mask-image:none!important;mask-image:none!important}'), 'lista em cartões sem o esmaecido de rolagem');
});

teste('tipografia', 'V322: uma letra só (Manrope) no programa inteiro, escolhida num lugar só; nenhum módulo escreve nome de letra', () => {
  const app = ler('app/jb-gestao.html');
  const bloco = (app.match(/<style id="jb-tipografia">[\s\S]*?<\/style>/g) || []);
  assert.equal(bloco.length, 1, 'o bloco jb-tipografia existe uma vez');
  assert.ok(/@font-face\{font-family:"Manrope";[^}]*src:url\(data:font\/woff2;base64,/.test(bloco[0]) && /--jb-fonte:"Manrope",system-ui,[^;]*sans-serif;/.test(bloco[0]), 'letra embutida e com alternativa de segurança');
  assert.ok(app.includes('var JB_FONTE=\'"Manrope",system-ui,') && app.includes('JB_TIPO.pdf();'), 'gráficos, imagens e PDF usam a mesma letra');
  const textos = { 'app/jb-gestao.html': app.replace(bloco[0], '').replace(/<script id="jb-tipografia-js">[\s\S]*?<\/script>/, '') };
  for (const f of ['admin.html', 'motorista.html', 'funcionario.html', 'ponto.html', 'jb-nuvem.js', 'cabecalho.html']) textos['nuvem/' + f] = ler('nuvem/' + f);
  /* exceções: cupom térmico (.cupom e .tk, letra de máquina) e Word (Calibri, letra que existe no computador de quem abre) */
  const EXC = [/^\.cupom\{/, /^\.tk\{/, /body\{font-family:Calibri,Arial,Helvetica,sans-serif;font-size:10\.5pt/, /:root\{color-scheme:light;box-sizing:border-box;padding-top:env\(safe-area-inset-top,0px\)/ /* moldura do Claude: tem de ficar igual; o programa põe a Manrope por cima */];
  for (const [nome, t] of Object.entries(textos)) t.split('\n').forEach((l, i) => {
    if (EXC.some((r) => r.test(l.trim()))) return;
    for (const m of l.matchAll(/font-family\s*:\s*([^;}"`]+)/g)) assert.ok(/^(var\(--|inherit)/.test(m[1].trim()), `${nome}:${i + 1}: letra escrita no módulo (${m[1].trim().slice(0, 40)}); use var(--jb-fonte)`);
    assert.ok(!/\bfont\s*:[^;}]*(Inter|Barlow|Lora|Sora|Georgia|Calibri|system-ui),/.test(l), `${nome}:${i + 1}: letra escrita no atalho font:; use var(--jb-fonte)`);
    for (const m of l.matchAll(/[;{"'\s]font\s*:\s*(?:(?:italic|normal|bold|\d{3})\s+)*[\d.]+(?:px|pt|em|rem)(?:\/[\d.]+(?:px)?)?\s+([^;}"`]+)/g)) assert.ok(/^(var\(--|inherit|'\s*\+)/.test(m[1].trim()), `${nome}:${i + 1}: letra escrita no atalho font: (${m[1].trim().slice(0, 40)}); use var(--jb-fonte)`);
    for (const m of l.matchAll(/\.font\s*=\s*(['"`])([^'"`]*)\1(?!\s*\+)/g)) assert.ok(!/px\s+\S/.test(m[2]), `${nome}:${i + 1}: letra escrita no canvas; use JB_FONTE`);
    assert.ok(!/font-weight\s*:\s*(?!400\b|500\b|600\b|700\b)\d+/.test(l), `${nome}:${i + 1}: peso fora de 400, 500, 600 e 700`);
  });
});

teste('abastecimento-lenha', 'V329: Abastecimento de lenha (combustível de posto dos motoristas que transportam lenha) — bloco próprio que só acrescenta; usa a coleção clCtrl que já existia (sem migração); um registro só por abastecimento, lido pelo Financeiro, Controladoria, Movimentações e Despesa com combustível (nada é copiado, então nada conta duas vezes); nada é apagado: cancelar guarda motivo e histórico; navegação só pelo JBNAV', () => {
  const app = ler('app/jb-gestao.html');
  const i = app.indexOf('<script id="v329-abastecimento-lenha">'); assert.ok(i > 0, 'bloco v329-abastecimento-lenha');
  const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(!/location\.hash\s*=|location\.replace\(|history\.back\(/.test(b), 'navegação só pelo JBNAV');
  assert.ok(!/DATA\.fTitulos\s*=|DATA\.fTitulos\.push|gravar\('fTitulos'|gravar\('fornecedores'[^)]*apagar|\.delete\(/.test(b), 'não copia para o Financeiro nem apaga');
  assert.ok(/apagar=async function\(col\)\{if\(TIPO\[col\]\)\{const e=new Error/.test(b), 'lançamento não é apagado, é cancelado');
  assert.equal(app.split('<script id="v329-abastecimento-lenha">').length - 1, 1, 'o bloco existe uma vez só');
  ["FIN_ORIGENS", "'al:'+", "MOV_EXTRA", "AB_LENHA_V329", "motivoEdicao", "historico", "numAL", "cnpjValido"].forEach((x) => assert.ok(b.includes(x), 'tem ' + x));
  assert.ok(app.includes("t.abLenha?'#/abLenha/'+t.id:"), 'a Despesa com combustível abre o abastecimento de lenha');
  assert.ok(app.includes("'Combustível da lenha (posto)'"), 'a Controladoria lê o abastecimento de lenha');
});

teste('lancamentos', 'V343: listas em cartões com as mesmas colunas em todas as linhas (valor, detalhes, situação e margem dos botões)', () => {
  const app = ler('app/jb-gestao.html'); const i = app.indexOf('<script id="lista-cartoes-js">'), js = app.slice(i, app.indexOf('</script>', i));
  assert.ok(js.includes('c+=`minmax(${lin.length?contaValor(M,lin):0}px,max-content) `') && !/c\+='max-content /.test(js), 'a coluna do valor não pode voltar a ter a largura de cada linha');
  assert.ok(js.includes('valorV343(t,') && js.includes('pesosV343(M,cols,lin)') && js.includes('roValV343.observe(td)'), 'o valor e os detalhes são medidos na lista inteira');
  const n = js.slice(js.indexOf('function nomesV343('), js.indexOf('function aplicar(t)')); assert.ok(n.includes('n.nodeValue=x') && !/DATA|gravar/.test(n), 'os nomes em maiúscula mudam só na tela');
  assert.ok(app.includes('table.lc:not(.lc-estreito):has(>tbody>tr.vc-tem-rac.jbl-ts)>tbody>tr:not(.lc-msg){padding-right:178px!important}'), 'linha sem botões guarda o mesmo espaço');
});

teste('documentos', 'V344: nomes digitados em maiúscula com a escrita normal na saída dos documentos, sem gravar e sem mexer em título, contrato e razão social', () => {
  const app = ler('app/jb-gestao.html'); const i = app.indexOf('<script id="v344-nomes-documentos">'); assert.ok(i > 0, 'bloco v344-nomes-documentos'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(!/gravar|apagar|DATA\[[^\]]+\]\s*=|DATA\.\w+\s*=|\.push\(/.test(b), 'só leitura');
  assert.ok(b.includes("c.classe==='formal'") && /raz\[aã\]o social/.test(b) && /observa/.test(b), 'contrato, razão social e observação ficam de fora');
  for (const f of ['function htmlDoc(D,opc){', 'function pdfDoc(D){', 'function wordDoc(D){']) assert.ok(app.includes(f + '\n D=window.JB_NOMES_DOC?JB_NOMES_DOC.doc(D):D;'), f + ' usa a cópia com os nomes');
  for (const f of ['function htmlCupom(C,w,opc){', 'function pdfCupom(C,w){']) assert.ok(app.includes(f + '\n C=window.JB_NOMES_DOC?JB_NOMES_DOC.cupom(C):C;'), f + ' usa a cópia com os nomes');
  assert.ok(app.includes("if(formato==='xlsx'&&window.JB_NOMES_DOC)"), 'Excel com os nomes; CSV como foi digitado');
});

teste('controller-ia', 'V347: Controller Virtual (chat da Controladoria) — bloco próprio que só consulta: não grava, não apaga, não muda cálculo nem permissão; histórico em esquema à parte; a chave da IA nunca vai para o navegador', () => {
  const app = ler('app/jb-gestao.html'), nv = ler('nuvem/jb-nuvem.js'); const i = app.indexOf('<script id="controller-ia-v347">'); assert.ok(i > 0, 'bloco controller-ia-v347'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(!/\b(gravar|apagar|salvarMes|gravarLote|excluirDoc|gravarMes)\(/.test(b) && !/\.(set|update|add|delete)\(\s*\{/.test(b) && !/jb_gravar|jb_apagar|jbcore\.aplicar|DATA\.\w+\s*=[^=]|DATA\[[^\]]+\]\s*=[^=]|DATA[.\w\[\]']*\.(push|splice)\(/.test(b), 'só leitura: nenhum comando que grave, altere ou apague registro');
  assert.ok(!/location\.hash\s*=|location\.replace|history\.back/.test(b), 'troca de tela só pelo JBNAV'); assert.ok(!/sk-ant-|api\.anthropic\.com|x-api-key/.test(b + nv), 'nenhuma chave nem chamada direta à IA no navegador');
  assert.ok(!/eval\(|new Function/.test(b), 'a calculadora não executa código'); assert.match(b, /window\.CONTROLLER_IA=Object\.freeze\(/);
  for (const f of ['resultado', 'comparar', 'indicadores', 'evolucao', 'composicao', 'posicao', 'fluxo_caixa', 'diagnostico', 'calcular']) assert.ok(b.includes(" ['" + f + "','"), 'consulta ' + f);
  for (const t of ['Analisar resultado financeiro', 'Analisar indicadores de liquidez', 'Avaliar endividamento', 'Calcular necessidade de capital de giro', 'Comparar resultados mensais', 'Identificar despesas que mais cresceram', 'Avaliar a rentabilidade da empresa', 'Fazer um diagnóstico financeiro geral']) assert.ok(b.includes(t), 'sugestão: ' + t);
  assert.match(nv, /functions\/v1\/jb-controller-ia/); assert.match(nv, /if \(nome === 'controller'\) \{ await pronto; return controller; \}/);
  /* o pacote que vai para o Netlify não leva a pasta supabase: lá só o programa é conferido */
  if (existsSync(join(RAIZ, 'supabase'))) {
  const fn = ler('supabase/functions/jb-controller-ia/index.ts');
  assert.match(fn, /rpc\/jb_eu/, 'a sessão é conferida pela mesma regra do sistema'); assert.match(fn, /!!eu\.admin \|\| !!\(p\.controladoria && p\.controladoria\.ler\)/, 'só quem já lê a Controladoria');
  assert.match(fn, /Deno\.env\.get\("ANTHROPIC_API_KEY"\)/); assert.ok(!/sk-ant-[A-Za-z0-9]/.test(fn), 'nenhuma chave escrita na função'); assert.match(fn, /includes\(MARCA\)/); assert.ok(!/SERVICE_ROLE|rest\/v1\/(?!rpc\/jb_eu)/.test(fn), 'a função da IA não lê nem grava dado do sistema');
  const m = ler('supabase/migrations/20261228140000_ctlia_01_historico.sql').replace(/^\s*--.*$/gm, '');
  assert.ok(existsSync(join(RAIZ, 'supabase/migrations/20261228140000_ctlia_01_historico.down.sql')), 'reversão descrita');
  assert.ok(!/\b(drop|truncate|alter table (?!ctlia\.))\b/i.test(m) && !/delete from/i.test(m) && !/(insert into|update|references)\s+(public|seg|jbcore|inv)\./i.test(m), 'só acrescenta: nada que já existia é alterado, apagado ou ligado');
  assert.match(m, /if not seg\.pode\('controladoria', 'ler'\) then raise exception/); assert.match(m, /c\.user_id <> p_user/, 'cada pessoa só abre as próprias conversas'); assert.match(m, /revoke all on ctlia\.conversas, ctlia\.mensagens from public, anon, authenticated/);
  }
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-controller-ia-v347.mjs')), 'teste no navegador');
  const ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : ''; if (ci) assert.ok(ci.includes('node scripts/testar-controller-ia-v347.mjs'), 'teste no navegador roda na conferência automática');
});

teste('lenha', 'V363: extrato Resumido do fornecedor é uma opção a mais: o Completo continua sendo o relatório de sempre, e o bloco só lê', () => {
  const app = ler('app/jb-gestao.html'); const i = app.indexOf('<script id="v363-lenha-resumido">'); assert.ok(i > 0, 'bloco v363-lenha-resumido'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(b.includes('R.b=U=>ligado(U)?rel(U):b0(U);') && b.includes("U.resumo==='1'"), 'sem escolher Resumido, vale o relatório de antes');
  assert.ok(!/\b(gravar|apagar|gravarLote|salvarCfg)\(|DATA\.\w+\s*=[^=]|\.push\(\{[^}]*criadoEm|location\.hash\s*=/.test(b), 'só leitura');
  assert.ok(b.includes('relSaldosLenhaV(') && b.includes('movsSaldoL('), 'usa a mesma conta do Completo');
});

teste('combustivel', 'V365: Abastecimentos por dia usa a conta do Relatório diário, só lê, respeita o acesso e abre pelo início do setor', () => {
  const app = ler('app/jb-gestao.html'); const i = app.indexOf('<script id="abast-dia-v365">'); assert.ok(i > 0, 'bloco abast-dia-v365'); const b = app.slice(i, app.indexOf('</script>', i));
  assert.ok(app.includes('window.COMB_DIARIO_V323=Object.freeze({dados,dias,texto,partes,folha});') && b.includes('CD().dados(d)') && b.includes('CD().dias('), 'mesma conta do Relatório diário');
  assert.ok(!/\b(gravar|apagar|gravarLote|salvarCfg)\(|DATA\.\w+\s*=[^=]|location\.hash\s*=[^=]/.test(b), 'só leitura');
  assert.ok(b.includes("if(!pode('consumos')||!CD())return null") && b.includes("if(s!==CB||!c||!pode('consumos')||!CD())return"), 'só para quem vê os abastecimentos');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-abastecimentos-dia-v365.mjs')), 'teste no navegador');
});

teste('janela-hoje-v367', 'V367: a janela do dia no visual novo, com as mesmas partes, em todos os setores menos o Setor Pessoal, só leitura', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('window.JB_HOJE=(()=>{'), b = app.slice(i, app.indexOf('\n})();', i)); assert.ok(i > 0 && b.includes('return{abrir,tile,marca,vc,ICO,linha,total,selo,semOper};'), 'componente único');
  assert.ok(!/\b(gravar|apagar|gravarLote|salvarCfg)\(|DATA\.\w+\s*=[^=]|location\.hash\s*=[^=]/.test(b), 'só leitura');
  for (const x of ["marca('penf'", "marca('pdes'", "marca('pemb'", "marca(ent?'psece':'psecs'", "marca('lst-'+st", "tile('pvdia'", "marca('dchoje'", 'JB_HOJE.total({v:L(D.t.q)']) assert.ok(app.includes(x), 'número de hoje sem a janela: ' + x);
  const c = app.slice(app.indexOf('<style id="alm-hoje-v236-css">'), app.indexOf('</style>', app.indexOf('<style id="alm-hoje-v236-css">'))); assert.ok(c.includes('var(--brasa') && c.includes('data-jbtema-modo=escuro') && !c.includes('#0e2745'), 'cores pelo tema, no claro e no escuro');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-janela-hoje-v367.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-janela-hoje-v367.mjs'), 'teste no navegador roda na conferência automática');
});

teste('cartoes-v368', 'V368: o lançamento padrão em cartões, em todos os setores menos o Pessoal: só aparência, com a chave do dono, sem tirar nenhuma célula da linha', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="v368-cartoes-js">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_LP=(()=>{'), 'componente único');
  const sem = b.replace(/async function definir[\s\S]*?\n(?=const testadores0)/, ''); assert.ok(sem.length < b.length && !/\b(gravar|apagar|gravarLote|salvarCfg|contarEscrita)\(|\.set\(clone|DATA\.\w+\s*=[^=]|location\.hash\s*=[^=]/.test(sem), 'fora da chave, nada é gravado');
  assert.ok(b.includes('async function definir(on){if(!vidroSouDono())return;') && b.includes("doc('config/aparencia')") && b.includes("RAIZ.classList.toggle('sem-jlp',!on)"), 'a chave é só do dono');
  assert.ok(!/\.cells\[[^\]]*\]\.remove|td\.remove\(|deleteCell|tr\.innerHTML\s*=/.test(b), 'nenhuma célula sai da linha');
  for (const x of ["{set:'producao',podeIr}", '{set:k,podeIr}', "{set:'vendas',podeIr:()=>true}", "{set:'barro',podeIr}"]) assert.ok(app.includes('JB_LP.quadro(vis,V,' + x), 'quadro do setor sem o cartão: ' + x);
  assert.ok(app.includes("const cart=k!=='painel'&&window.JB_LP&&JB_LP.ligada()"), 'o Setor Pessoal fica fora');
  const telas = b.slice(b.indexOf('const MOVS='), b.indexOf('const tela=m=>')); for (const x of ['funcionarios', 'jornada', 'folha', 'vales', 'clientes', 'produtos', 'almItens', 'faud']) assert.ok(!new RegExp('\\b' + x + ':').test(telas), 'cadastro, relatório e Pessoal não entram: ' + x);
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-lancamento-cartoes-v368.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-lancamento-cartoes-v368.mjs') && ler('docs/lancamento-cartoes-v368.md').includes('Onde vale'), 'teste na conferência automática e documento');
});

teste('registro-caixa', 'V377: Fluxo de caixa no modelo da planilha (entrada, saída, restante e banco, dia a dia), relatórios coloridos, sem criar conta nem despesa', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="registro-caixa-v377">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_REGCX=Object.freeze('), 'bloco registro-caixa-v377');
  assert.ok(!/\bapagar\(|gravar\('(?!fin')|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'só grava no próprio registro, nada é apagado de vez e a navegação é a do programa');
  assert.ok(b.includes("cancelado:{em:agora(),por:eu()") && b.includes("logV('fRegistroCaixa'"), 'excluir só marca, com quem e quando, e fica no histórico');
  assert.ok(b.includes("lerRota().id===PREV") && b.includes('t0.apply(this,arguments)'), 'a tela de antes (previsto e realizado) continua inteira');
  assert.ok(app.includes("const CORES_REL={ent:['2F5597','E6EDF8'],sai:['C8141F','FCEBEC'],res:['387640','E5F2E6']"), 'entrada azul, saída vermelha, restante verde');
  assert.ok(app.includes('.rcx-t tr.sai td{background:var(--rx-sf)}') && app.includes('if(C[lt])return{f:C[lt][1],l:C[lt][0],n:1}'), 'V379: linha de saída toda vermelha, como a de entrada é toda azul');
  assert.ok(b.includes('lançar aqui não cria conta a pagar nem despesa'), 'aviso na tela'); assert.ok(!/regcx/.test(app.slice(0, i).replace(/<style id="registro-caixa[\s\S]*?<\/style>/, '')), 'nenhum outro cálculo do programa usa o registro');
  assert.ok(b.includes('function lote(d0)') && b.includes('n.onclick=()=>lote(per?h:U.d)') && b.includes("addEventListener('paste'") && b.includes('Promise.allSettled(R.map(x=>gravar('), 'V380: Novo lançamento abre a folha de várias linhas, aceita colar da planilha e salva tudo de uma vez');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-caixa-linhas-v380.mjs')) && (!ci || ci.includes('node scripts/testar-caixa-linhas-v380.mjs')), 'V380: teste no navegador e na conferência automática');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-registro-caixa-v377.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-registro-caixa-v377.mjs') && ler('docs/registro-caixa-v377.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('foto-relatorio', 'V378: relatórios do Fluxo de caixa por foto no WhatsApp, com as cores do relatório, só leitura', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="foto-relatorio-v378">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_FOTO_REL=Object.freeze('), 'bloco foto-relatorio-v378');
  assert.ok(!/\b(gravar|apagar|gravarLote|salvarCfg)\(|DATA\.\w+\s*=[^=]|location\.hash\s*=[^=]/.test(b), 'só leitura'); assert.ok(b.includes('corRel(b,sec,ri,i)') && b.includes("+JB_FONTE"), 'as cores e a letra são as do programa');
  assert.ok(b.includes('navigator.share({files') && b.includes("new ClipboardItem({'image/png':b})") && b.includes('salvarArquivo('), 'celular compartilha, computador copia e, sem os dois, baixa');
  const r = app.slice(app.indexOf('<script id="registro-caixa-v377">')); assert.ok(r.includes('id="rxFoto"') && r.includes("sair('foto',doRel())"), 'botão à vista no Registro de caixa');
  assert.equal((app.match(/foto:1,nome:'Fluxo_de_caixa_/g) || []).length, 4, 'as quatro tabelas do Previsto e realizado'); assert.ok(app.includes("titulo:'Resumo financeiro do dia',sub:diaTxt(d)"), 'Resumo financeiro do dia');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-foto-relatorio-v378.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-foto-relatorio-v378.mjs') && ler('docs/foto-relatorio-v378.md').includes('Como usar em outro relatório'), 'teste na conferência automática e documento');
});

teste('notas-combustivel', 'V381: notas fiscais do Setor de Combustível em foto ou arquivo: bloco próprio que só acrescenta, na coleção clCtrl (sem migração), sem lançar conta, estoque nem DRE; nada é apagado', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="notas-comb-v381">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_NOTAS381=Object.freeze('), 'bloco notas-comb-v381');
  assert.ok(b.includes("const COL='clCtrl',RT='cbNota'") && (b.match(/\bgravar\(/g) || []).length === 1 && b.includes('gravar(COL,{...rec,tipo:RT}'), 'grava só o próprio registro, na coleção que o setor já tem');
  assert.ok(!/\bapagar\(|gravarRegistro\(|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'nada é apagado de vez e a navegação é a do programa');
  assert.ok(b.includes('cancelado:{em:ag(),por:eu()') && b.includes("logV(RT,id,'excluiu a nota fiscal'"), 'excluir só marca, com quem e quando, e fica no histórico');
  assert.ok(b.includes('capture="environment"') && b.includes('accept="application/pdf,image/*,.xml') && b.includes('APP.assets.upload('), 'foto pela câmera ou arquivo');
  assert.ok(app.includes("['#/cbNota','recibo','Notas fiscais',['cbNota'],'cbNota']") && app.includes("()=>JB_NOTAS381.nova(),'recibo','Guardar nota fiscal']") && app.includes("'javascript:window.JB_NOTAS381.nova()','recibo','Guardar nota fiscal','Foto ou arquivo"), 'no menu, no + do celular e na Central');
  assert.equal(app.split("'cbNota'").length - b.split("'cbNota'").length, 4, 'nenhuma outra conta do programa usa as notas (só menu, + e Central)');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-notas-combustivel-v381.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-notas-combustivel-v381.mjs') && ler('docs/notas-combustivel-v381.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('cheques', 'V382: Controle de cheques igual à planilha (alerta de vencimento e de 7 dias), sem criar conta nem saída, sem apagar nada', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="cheques-v382">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_CHEQUES=Object.freeze('), 'bloco cheques-v382');
  assert.ok(!/\bapagar\(|gravar\('(?!fin')|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'só grava no próprio controle, nada é apagado de vez e a navegação é a do programa');
  for (const t of ['INFORMAR DATA', 'ATRASADO', 'AMANHÃ - PREPARAR DESCONTO', 'DESCONTA HOJE', 'A SER DESCONTADO EM ATÉ 7 DIAS', 'AGENDADO']) assert.ok(b.includes("'" + t + "'"), 'alerta da planilha: ' + t);
  assert.ok(b.includes('window.LEMBRETES_V61=function') && b.includes("setor:'Financeiro'") && !b.includes('gerarAlertas='), 'o aviso entra nas pendências do Financeiro, não nas do Setor Pessoal');
  assert.ok(b.includes('lançar aqui não cria conta a pagar nem saída no Fluxo de caixa'), 'aviso na tela');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-cheques-v382.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-cheques-v382.mjs') && ler('docs/cheques-v382.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('ctrl-boletos', 'V383: Controle de boletos seguindo a planilha (status, agendamentos, mensais e aluguel com desconto), sem criar conta nem saída, sem apagar nada', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="ctrl-boletos-v383">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes('window.JB_CTRLBOL=Object.freeze('), 'bloco ctrl-boletos-v383');
  assert.ok(!/\bapagar\(|gravar\('(?!fin')|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'só grava no próprio controle, nada é apagado de vez e a navegação é a do programa');
  for (const t of ['NO PRAZO', 'VENCIDO HOJE', 'ATRASADO', 'PAGO']) assert.ok(b.includes("'" + t + "'"), 'status da planilha: ' + t);
  assert.ok(b.includes("const grupos=()=>ed()?Object.keys(G):['bol']"), 'agendamentos e contas mensais só para quem cuida do Financeiro');
  assert.ok(b.includes('window.LEMBRETES_V61=function') && !b.includes('gerarAlertas='), 'o aviso entra nas pendências do Financeiro, não nas do Setor Pessoal');
  assert.ok(b.includes('não cria conta a pagar nem saída no Fluxo de caixa'), 'aviso na tela'); assert.ok(app.includes('<script id="boletos-v166">') && app.includes("fBoletos:el=>shellF(el,'fBoletos',telaBoletos)"), 'a tela Boletos e contas a pagar (V166) continua');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-ctrl-boletos-v383.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-ctrl-boletos-v383.mjs') && ler('docs/ctrl-boletos-v383.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('consumo-direto', 'V384: compra por foto em consumo direto (opcional, sem saldo no estoque), V388: na compra por foto basta a notinha, sem foto de produto; a saída usa a requisição de sempre e a conta acompanha a compra', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const ia = app.slice(app.indexOf('function ondeH(C,almox,soCons){') - 9000, app.indexOf('function telaPronto()'));
  assert.ok(ia.length > 20000 && !/tire a foto do produto|Tirar foto do produto|data-lial-foto|sem foto: já foi/.test(ia), 'V388 (31/12/2026, o dono mandou tirar): a compra pela foto da nota não pede foto de produto, não pergunta e não trava por isso');
  assert.ok(app.includes("const podeConsumoL=l=>!!window.ALM_V384&&pode('almSaida','e')&&!linhaCmbL(l);") && app.includes('const ehConsumoL=l=>!!l.consumo&&podeConsumoL(l);'), 'só quem lança saída, e nunca para produto do Combustível');
  assert.ok(app.includes("erros.push('Consumo direto: informe o setor que vai usar (ou quem recebeu).')"), 'toda saída diz para onde foi');
  const i = app.indexOf('async function saidaConsumoAlm('), b = app.slice(i, app.indexOf('window.ALM_V384=', i));
  assert.ok(i > 0 && b.includes('await saidaRapidaAlm({') && b.includes("gravarRegistro('almEpis',st,null,true)") && !/gravar\('almSaidas'|apagar\(/.test(b), 'usa a requisição e a entrega de EPI de sempre, sem caminho paralelo');
  assert.ok(app.includes("${on('consumo',soCons)}") && app.includes('data-liacons='), 'o consumo direto continua como opção em Onde lançar');
  assert.ok(app.includes("const soConsumoI=i=>!!i&&i.origemCad==='consumo-direto'&&!temFotoI(i)&&!(estI(i.id).saldo>0);") && app.includes('ALM_V384.soConsumo(i)'), 'não vira cobrança de foto; entrou no estoque, volta à regra');
  assert.ok(app.includes("window.contaDoSetorV384=(st,ant)=>!!st&&!!ant&&['almEntradaId','paleteCompraId','barroFechId'].some(k=>!!ant[k]&&ant[k]===st[k])&&st.setorOrigem===ant.setorOrigem;") && app.includes('&&!(ehTitComb(st)&&ehTitComb(ant))&&!(window.contaDoSetorV384&&contaDoSetorV384(st,ant)))throw'), 'a conta da compra recebe o documento e acompanha a compra; o resto do Financeiro continua fechado');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-almox-consumo-direto-v384.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-almox-consumo-direto-v384.mjs') && ler('docs/almox-consumo-direto-v384.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('fin-simples', 'V386: Financeiro mais simples no início: só arruma o que aparece primeiro, não grava lançamento, todo módulo continua com caminho e volta à tela completa por uma chave', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="v386-fin-simples">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > app.indexOf('<script id="ctrl-boletos-v383">') && b.includes('window.FIN_SIMPLES_V386=Object.freeze('), 'bloco v386-fin-simples, depois das planilhas');
  assert.ok(!/\bgravar\(|\bapagar\(|gravarRegistro|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'não grava lançamento e a navegação é a do programa');
  assert.ok(b.includes('CFG.financeiroCompleto===true') && b.includes('Voltar à tela completa do Financeiro') && b.includes("if(APP.papel!=='admin')return;"), 'chave para voltar, só do administrador');
  assert.ok(b.includes("if(o.length)L.push(['Outros',o])") && b.includes('return t0') === false && b.includes('const r=t0.apply(this,arguments);'), 'módulo novo não some e o painel de antes continua inteiro');
  for (const r of ['#/ffluxo', '#/fCheques', '#/fCtrlBol', '#/fpagar', '#/fagenda']) assert.ok(b.includes("'" + r + "'"), 'na frente: ' + r);
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-fin-simples-v386.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-fin-simples-v386.mjs') && ler('docs/fin-simples-v386.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('particular', 'V389: controle particular dentro do Financeiro: só o dono e quem tem a permissão veem, nada entra em DATA nem no histórico geral, e o código não traz nome nem assunto (repositório público)', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="particular-v389">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > 0 && b.includes("JB_MODULO_SRV('particular',op)") && b.includes('!APP.isOwner&&'), 'permissão conferida no servidor; administrador só entra se for o dono');
  assert.ok(!/\bgravar\(|\bapagar\(|gravarRegistro|logV\(|registrarLog|DATA\.|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'grava só na coleção própria e a navegação é a do programa');
  assert.ok(b.includes('get(){return posso()?tela:undefined}') && b.includes('enumerable:false') && b.includes('if(k===ROTA)return;') && b.includes('ABAS.lista=ABAS.lista.filter(a=>a.k!==H)'), 'para os outros a tela não existe; não vira aba nem entra na contagem');
  /* a montagem da nuvem recebe só app/, nuvem/ e scripts/: documento e migração são conferidos quando existem */
  const DOC = 'docs/particular-v389.md', MIG = 'supabase/migrations/20261230230000_seg_particular.sql', se = (f) => (existsSync(join(RAIZ, f)) ? ler(f) : '');
  assert.ok(!/pens[ãa]o|pens[õo]es|filho/i.test(b + se(DOC) + ler('scripts/testar-particular-v389.mjs') + se(MIG)), 'nem nome nem assunto no repositório');
  const m = se(MIG); if (m) assert.ok(m.includes("('part', 'particular', false, 'dados', true)") && m.includes("if tg_op = 'DELETE' then raise exception") && existsSync(join(RAIZ, 'supabase/migrations/20261230230000_seg_particular.down.sql')), 'módulo próprio, nada se apaga de vez e reversão descrita');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-particular-v389.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-particular-v389.mjs') && se(DOC).includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('pagamentos', 'V390: pagamentos por área dentro do Financeiro: só acrescenta, nada dá baixa sozinho, sem exemplo inventado, salário só para quem já vê a folha e nenhum nome no código', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const i = app.indexOf('<script id="pagamentos-v390">'), b = app.slice(i, app.indexOf('</script>', i)); assert.ok(i > app.indexOf('<script id="particular-v389">') && i < app.indexOf('<style id="v360-hierarquia">') && b.includes('window.PG390='), 'bloco pagamentos-v390 depois das planilhas e antes dos blocos de visual');
  assert.equal((b.match(/\bgravar\(/g) || []).length, 1, 'só as decisões de A conferir'); assert.equal((b.match(/gravarRegistro\(/g) || []).length, 1, 'só o lançamento novo'); assert.ok(b.includes("gravar('fin',n,at)") && b.includes("gravarRegistro('fTitulos',st,null,true)"), 'grava numa conta comum e num registro próprio');
  assert.ok(!/\bapagar\(|DATA\.\w+\s*=[^=]|location\.(hash|replace)\s*[=(][^=]|history\.back/.test(b), 'não apaga, não troca dados e a navegação é a do programa');
  assert.ok(b.includes('PERM[ROTA]={v:PERM.fpagar.v,e:PERM.fpagar.e}') && b.includes("const veFolha=()=>pode('folha')&&veSensivel()&&") && b.includes("x[0]!=='mes'||veFolha()"), 'acesso igual ao de Contas a pagar; Folha do mês só para quem já vê os salários');
  assert.ok(!/demo|exemplo [AB]\b/i.test(b) && b.includes("x.tipo==='pgCfg'&&x.dono&&x.dono.nome"), 'sem exemplo inventado; o nome do dono da fábrica vem do banco');
  const v = app.slice(app.indexOf('<style id="v358-camadas">')); assert.equal(v.split('.pgt-k,.pgt-ar,').length - 1, 2, 'cartões nas listas do vidro em camadas');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-pagamentos-v390.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-pagamentos-v390.mjs') && ler('docs/pagamentos-v390.md').includes('Onde fica'), 'teste na conferência automática e documento');
});

teste('escuro', 'V385: no modo escuro a janela do lançamento e o comprovante usam as cores do tema (nada de quadro branco nem letra apagada); só cor, só na tela e só no escuro', () => {
  const app = ler('app/jb-gestao.html'), ci = existsSync(join(RAIZ, '.github/workflows/verificar.yml')) ? ler('.github/workflows/verificar.yml') : null;
  const m = /<style id="v385-escuro">([\s\S]*?)<\/style>/.exec(app); assert.ok(m, 'bloco v385-escuro');
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(); assert.ok(css.startsWith('@media screen{') && css.endsWith('}'), 'só na tela');
  const partes = (sel) => { const out = []; let n = 0, a = ''; for (const ch of sel) { if (ch === '(') n++; if (ch === ')') n--; if (ch === ',' && n === 0) { out.push(a); a = ''; } else a += ch; } out.push(a); return out.map((x) => x.trim()).filter(Boolean); };
  const regras = [...css.slice('@media screen{'.length, -1).replace(/@media \(min-width:1000px\)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, '$1').matchAll(/([^{}]+)\{([^{}]*)\}/g)]; assert.ok(regras.length >= 50, 'regras lidas (' + regras.length + ')');
  for (const r of regras) { for (const sel of partes(r[1])) assert.ok(/^html(\.vis-vc|\.casca2)?\[data-jbtema-modo=escuro\]/.test(sel), 'vale só no escuro: ' + sel);
    for (const d of r[2].split(';').filter(Boolean)) assert.ok(/^\s*(--[\w-]+|color|background(-color|-image)?|border-color|box-shadow|stroke|opacity)\s*:/.test(d), 'só cor: ' + d); }
  /* cor nova na janela ou no comprovante precisa do par escuro */
  for (const [id, pre] of [['v218-lancamento-janela', '--v18-'], ['v218-comprovante-css', '--cpv-']]) { const b = new RegExp('<style id="' + id + '">([\\s\\S]*?)</style>').exec(app)[1];
    for (const v of new Set([...b.matchAll(new RegExp('(' + pre + '[\\w-]+)\\s*:[^;}]*(?:#[0-9a-fA-F]{3,6}\\b|rgba?\\()', 'g'))].map((x) => x[1]))) if (v !== '--cpv-anel') assert.ok(m[1].includes(v + ':'), 'falta a versão escura de ' + v + ' no bloco v385-escuro'); }
  assert.ok(app.includes("if(prop==='stroke'&&L>.97)return null;"), 'ícone branco em botão colorido continua branco no escuro');
  assert.ok(existsSync(join(RAIZ, 'scripts/testar-escuro-v385.mjs')), 'teste no navegador'); if (ci) assert.ok(ci.includes('node scripts/testar-escuro-v385.mjs') && existsSync(join(RAIZ, 'docs/escuro-v385.md')), 'teste na conferência automática e documento');
});

const escolhidos = testes.filter((t) => !filtro || t.grupo === filtro);
let ok = 0, falhou = 0;
const inicio = Date.now();
for (const t of escolhidos) {
  try { await t.fn(); ok++; console.log(`  ✔ [${t.grupo}] ${t.nome}`); }
  catch (e) { falhou++; console.log(`  ✘ [${t.grupo}] ${t.nome}\n      ${String(e && (e.stack || e.message) || e).split('\n').slice(0, 4).join('\n      ')}`); }
}
console.log(`\n${ok} de ${escolhidos.length} verificações passaram (${((Date.now() - inicio) / 1000).toFixed(1)} s).`);
if (falhou) console.log('PUBLICAÇÃO BLOQUEADA: corrija os itens marcados com ✘.');
process.exit(falhou ? 1 : 0);
