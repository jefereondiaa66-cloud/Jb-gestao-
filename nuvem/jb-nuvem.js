/* =====================================================================
   JB Gestão · ponte com o servidor próprio (Supabase)
   Entrega ao sistema o mesmo "banco" que ele usava dentro do Claude
   (window.claude.use('db'), 'user'...), mas tudo passa pelo login do JB
   e pelas permissões conferidas no servidor. Telas, dados e cálculos do
   sistema não mudam. Nenhuma senha, chave secreta ou token fica gravado
   em localStorage: a sessão fica só na memória desta aba.
   ===================================================================== */
(function () {
  'use strict';
  var CFG = window.JB_NUVEM || {};
  var SB_URL = CFG.url, SB_CHAVE = CFG.chavePublica;
  var AUTH = SB_URL + '/functions/v1/jb-auth/';
  window.__SPOT_TESTE__ = true; // a guarda de versões do Claude não se aplica fora dele

  var sb = null, sessao = null, eu = null, prontoRes, pronto = new Promise(function (r) { prontoRes = r; });
  var cache = new Map();            // "colecao/id" -> {colecao, id, dados}
  var ouvintes = new Set();         // {tipo:'doc'|'col', colecao, id, filtros, cb, erro}
  var ultimaAtividade = Date.now();

  /* ---------------- utilidades ---------------- */
  function erro(code, message) { var e = new Error(message || code); e.code = code; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function separar(caminho) {
    var p = String(caminho || '').split('/').filter(Boolean);
    if (p.length < 2 || p.length % 2) throw erro('invalid_argument', 'caminho inválido: ' + caminho);
    return { colecao: p.slice(0, -1).join('/'), id: p[p.length - 1] };
  }
  /* igualdade de conteúdo sem depender da ordem das chaves (o banco devolve o jsonb em outra ordem) */
  function igual(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) { if (!Object.prototype.hasOwnProperty.call(b, ka[i]) || !igual(a[ka[i]], b[ka[i]])) return false; }
    return true;
  }
  function novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function mesclar(a, b) {
    var o = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (k) {
      var v = b[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o[k] = mesclar(o[k], v);
      else o[k] = v;
    });
    return o;
  }
  function traduzErro(e) {
    if (!e) return erro('unknown');
    var c = e.code || '', m = e.message || '';
    if (c === '42501') return erro('permission_denied', 'Seu acesso não permite esta operação.');
    if (c === '28000' || c === 'PGRST301' || /JWT/i.test(m)) { sessaoEncerrada(); return erro('revoked', 'Sua sessão foi encerrada.'); }
    if (c === 'P0002' || c === '22023') return erro('invalid_argument', m);
    if (c === '54000') return erro('invalid_argument', 'Documento grande demais.');
    if (/Failed to fetch|NetworkError|network/i.test(m)) return erro('unavailable', 'Sem conexão com o servidor.');
    return erro(c || 'unknown', m);
  }

  /* ---------------- cache e ouvintes ---------------- */
  function snapDoc(colecao, id) {
    var r = cache.get(colecao + '/' + id);
    return { id: id, exists: !!r, data: function () { return r ? clone(r.dados) : undefined; }, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function passa(dados, filtros) {
    return filtros.every(function (f) {
      var x = dados ? dados[f[0]] : undefined, op = f[1], v = f[2];
      return op === '>=' ? x >= v : op === '<' ? x < v : op === '<=' ? x <= v : op === '>' ? x > v : op === '!=' ? x !== v : x === v;
    });
  }
  function snapCol(colecao, filtros) {
    var ds = [];
    cache.forEach(function (r) { if (r.colecao === colecao && passa(r.dados, filtros)) ds.push(r); });
    ds.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    var docs = ds.map(function (r) { return snapDoc(r.colecao, r.id); });
    return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function avisar(colecao, id) {
    ouvintes.forEach(function (o) {
      if (o.colecao !== colecao) return;
      if (o.tipo === 'doc' && id !== undefined && o.id !== id) return;
      setTimeout(function () { try { o.cb(o.tipo === 'doc' ? snapDoc(o.colecao, o.id) : snapCol(o.colecao, o.filtros)); } catch (e) { console.warn(e); } }, 0);
    });
  }
  function avisarTodos() {
    var cols = new Set(); ouvintes.forEach(function (o) { cols.add(o.colecao); });
    cols.forEach(function (c) { avisar(c); });
  }
  function guardar(colecao, id, dados) {
    if (dados === null || dados === undefined) cache.delete(colecao + '/' + id);
    else cache.set(colecao + '/' + id, { colecao: colecao, id: id, dados: dados });
  }

  /* ---------------- cadastros de um setor guardados na coleção de outro módulo (16/11/2026) ----------------
     A leitura no servidor é por módulo, e alguns cadastros que um setor usa moram na coleção de outro
     módulo: terceiros que abastecem, responsáveis e contas ficam no Financeiro ("fin"), a configuração do
     barro no Barro, os nomes dos funcionários no DP. Quem não tinha o módulo dono via a lista vazia (ex.:
     veículos de terceiros no Combustível). O servidor (jb_compartilhados) entrega só os itens e campos que o
     setor da pessoa usa; aqui eles entram no mesmo "banco" do programa. "parciais" são as coleções que a
     pessoa só enxerga em parte: elas não chegam pelo tempo real, então são conferidas a cada minuto. */
  var parciais = new Set();
  var raizDe = function (colecao) { return String(colecao || '').split('/')[0]; };
  async function lerCompartilhados() {
    var r = await sb.rpc('jb_compartilhados');
    if (r.error) {
      if (r.error.code === 'PGRST202' || r.error.code === '42883') return null;   // servidor ainda sem a função: segue como antes
      throw traduzErro(r.error);
    }
    var d = r.data || {};
    window.JB_SO_MINHAS_VENDAS = d.soMinhasVendas === true;   // V281: vendedor que vê só as vendas dele
    return { parciais: Array.isArray(d.parciais) ? d.parciais : [], docs: Array.isArray(d.docs) ? d.docs : [] };
  }
  var conferindoComp = null, compAgendado = null;
  function atualizarCompartilhados() {
    if (!sb || !eu || eu.admin) return Promise.resolve();
    if (conferindoComp) return conferindoComp;
    conferindoComp = (async function () {
      var res; try { res = await lerCompartilhados(); } catch (e) { return; }
      if (!res) return;
      var np = new Set(res.parciais), vistos = new Set(), mud = new Set();
      res.docs.forEach(function (x) {
        if (!x || !x.colecao || !x.id || !np.has(raizDe(x.colecao))) return;
        var k = x.colecao + '/' + x.id, a = cache.get(k); vistos.add(k);
        if (!a || JSON.stringify(a.dados) !== JSON.stringify(x.dados)) { cache.set(k, { colecao: x.colecao, id: x.id, dados: x.dados }); mud.add(x.colecao); }
      });
      cache.forEach(function (r, k) { if (np.has(raizDe(r.colecao)) && !vistos.has(k)) { cache.delete(k); mud.add(r.colecao); } });
      parciais = np;
      mud.forEach(function (c) { avisar(c); });
    })().finally(function () { conferindoComp = null; });
    return conferindoComp;
  }
  /* depois de gravar numa coleção parcial, o servidor pode completar o registro (ex.: o número do
     compromisso): confere logo em seguida */
  function agendarCompartilhados(colecao) {
    if (!parciais.has(raizDe(colecao))) return;
    clearTimeout(compAgendado);
    compAgendado = setTimeout(function () { atualizarCompartilhados(); }, 1500);
  }

  async function carregarTudo() {
    var novo = new Map(), de = 0, passo = 1000;
    var comp = lerCompartilhados().catch(function () { return null; });
    for (;;) {
      var r = await sb.from('docs').select('colecao,id,dados').order('colecao').order('id').range(de, de + passo - 1);
      if (r.error) throw traduzErro(r.error);
      r.data.forEach(function (x) { novo.set(x.colecao + '/' + x.id, x); });
      if (r.data.length < passo) break;
      de += passo;
    }
    var res = await comp;
    if (res) {
      var np = new Set(res.parciais);
      res.docs.forEach(function (x) {
        if (!x || !x.colecao || !x.id || !np.has(raizDe(x.colecao))) return;
        var k = x.colecao + '/' + x.id;
        if (!novo.has(k)) novo.set(k, { colecao: x.colecao, id: x.id, dados: x.dados });
      });
      parciais = np;
    } else {
      // não deu para conferir agora: mantém o que já tinha dessas coleções até a próxima conferência
      cache.forEach(function (r, k) { if (parciais.has(raizDe(r.colecao)) && !novo.has(k)) novo.set(k, r); });
    }
    /* devolve as coleções que mudaram, para redesenhar só elas */
    var mudaram = new Set(), velho = cache;
    novo.forEach(function (r, k) { var a = velho.get(k); if (!a || JSON.stringify(a.dados) !== JSON.stringify(r.dados)) mudaram.add(r.colecao); });
    velho.forEach(function (r, k) { if (!novo.has(k)) mudaram.add(r.colecao); });
    cache = novo;
    return mudaram;
  }
  async function recarregarDoc(colecao, id) {
    var r = await sb.from('docs').select('colecao,id,dados').eq('colecao', colecao).eq('id', id).maybeSingle();
    if (r.error) throw traduzErro(r.error);
    /* 20/11/2026 (desempenho): o tempo real também avisa das gravações feitas por esta própria aba, que já
       estão no cache. Igual ao que já está aqui: não redesenha a tela de novo (antes cada salvar redesenhava duas vezes). */
    var novo = r.data ? r.data.dados : null, ant = cache.get(colecao + '/' + id);
    if (ant ? (novo !== null && igual(ant.dados, novo)) : novo === null) return;
    guardar(colecao, id, novo);
    avisar(colecao, id);
  }

  /* ---------------- banco no formato que o sistema já usa ---------------- */
  var gravando = 0;                 // gravações ainda sem resposta do servidor (o aviso de versão nova pergunta antes de recarregar)
  async function rpcGravar(nome, args) { gravando++; try { return await sb.rpc(nome, args); } finally { gravando--; } }
  function refDoc(caminho) {
    var p = separar(caminho);
    return {
      id: p.id, path: caminho,
      get: async function () { await pronto; return snapDoc(p.colecao, p.id); },
      set: async function (d) {
        await pronto; atividade();
        var tinha = cache.has(p.colecao + '/' + p.id);   // antes de gravar: este aparelho já conhecia o documento?
        var r = await rpcGravar('jb_gravar', { p_colecao: p.colecao, p_id: p.id, p_dados: clone(d) });
        if (r.error) throw traduzErro(r.error);
        guardar(p.colecao, p.id, clone(d)); avisar(p.colecao, p.id); agendarCompartilhados(p.colecao);
        /* V308 (23/12/2026): este aparelho achava que estava CRIANDO o documento, mas o banco respondeu com uma versão
           maior que 1: outro aparelho criou primeiro, no mesmo instante. No bloco do mês o banco junta os lançamentos
           dos dois (jbcore 10); relê o documento para a tela mostrar também o do outro, sem depender do aviso em tempo real. */
        if (!tinha && +r.data > 1) recarregarDoc(p.colecao, p.id).catch(function () {});
      },
      update: async function (d) {
        await pronto; atividade();
        var r = await rpcGravar('jb_atualizar', { p_colecao: p.colecao, p_id: p.id, p_campos: clone(d) });
        if (r.error) throw traduzErro(r.error);
        var ant = cache.get(p.colecao + '/' + p.id);
        guardar(p.colecao, p.id, mesclar(ant ? ant.dados : {}, clone(d))); avisar(p.colecao, p.id); agendarCompartilhados(p.colecao);
      },
      delete: async function () {
        await pronto; atividade();
        var r = await rpcGravar('jb_apagar', { p_colecao: p.colecao, p_id: p.id });
        if (r.error) throw traduzErro(r.error);
        guardar(p.colecao, p.id, null); avisar(p.colecao, p.id); agendarCompartilhados(p.colecao);
      },
      onSnapshot: function (cb, aoErro) {
        var o = { tipo: 'doc', colecao: p.colecao, id: p.id, filtros: [], cb: cb, erro: aoErro };
        ouvintes.add(o);
        pronto.then(function () { if (ouvintes.has(o)) cb(snapDoc(p.colecao, p.id)); });
        return function () { ouvintes.delete(o); };
      }
    };
  }
  function consulta(colecao, filtros) {
    return {
      path: colecao,
      where: function (f, op, v) { return consulta(colecao, filtros.concat([[f, op, v]])); },
      get: async function () { await pronto; return snapCol(colecao, filtros); },
      onSnapshot: function (cb, aoErro) {
        var o = { tipo: 'col', colecao: colecao, filtros: filtros, cb: cb, erro: aoErro };
        ouvintes.add(o);
        pronto.then(function () { if (ouvintes.has(o)) cb(snapCol(colecao, filtros)); });
        return function () { ouvintes.delete(o); };
      },
      doc: function (id) { return refDoc(colecao + '/' + (id || novoId())); }
    };
  }
  var db = Object.freeze({
    doc: refDoc,
    collection: function (c) { return consulta(String(c).replace(/^\/+|\/+$/g, ''), []); }
  });

  var nomes = {};
  var user = Object.freeze({
    me: async function () {
      await pronto;
      return { id: eu.uid, name: eu.nome, avatarUrl: '', isOwner: !!eu.admin,
        canEdit: !!eu.admin || !!(eu.permissoes.dp_sensivel && eu.permissoes.dp_sensivel.ler) };
    },
    id: async function () { await pronto; return eu.uid; },
    isOwner: function () { return !!(eu && eu.admin); },
    canEdit: function () { return !!(eu && eu.admin); },
    profiles: async function (ids) {
      await pronto;
      var falta = (ids || []).filter(function (i) { return !(i in nomes); });
      if (falta.length) {
        var r = await sb.rpc('jb_nomes', { p_uids: falta });
        if (!r.error && r.data) Object.keys(r.data).forEach(function (k) { nomes[k] = r.data[k]; });
        falta.forEach(function (i) { if (!(i in nomes)) nomes[i] = { name: '' }; });
      }
      var o = {}; (ids || []).forEach(function (i) { o[i] = nomes[i] || { name: '' }; }); return o;
    }
  });

  /* anexos: armazenamento privado; o sistema guarda só o código do arquivo */
  var assets = Object.freeze({
    upload: async function (arquivo) {
      await pronto; atividade();
      if (!arquivo || arquivo.size > 20 * 1024 * 1024) throw erro('too_large', 'Arquivo maior que 20 MB.');
      var b = new Uint8Array(16); crypto.getRandomValues(b);
      var id = Array.prototype.map.call(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      var r = await sb.storage.from('anexos').upload(id, arquivo, { contentType: arquivo.type || 'application/octet-stream', upsert: false });
      if (r.error) throw erro(/row-level|policy|403/i.test(r.error.message || '') ? 'permission_denied' : 'unavailable', r.error.message);
      return { id: id, url: '/_blob/' + id, sizeBytes: arquivo.size, contentType: arquivo.type || 'application/octet-stream' };
    },
    list: async function () { return { assets: [], usage: {} }; },
    delete: async function (id) { await pronto; var r = await sb.storage.from('anexos').remove([String(id)]); if (r.error) throw erro('permission_denied', r.error.message); }
  });

  /* leitura de documentos por IA (Lançamento Inteligente por Foto): a função do servidor confere a
     sessão e a permissão e chama a IA com a chave guardada no Supabase; o navegador nunca vê a chave */
  var LEITOR = SB_URL + '/functions/v1/jb-ler-documento';
  var aquecido = 0;
  /* pedido a uma função de IA do servidor, com a resposta chegando aos poucos (leitura de documentos e redator de contratos) */
  async function pedirFluxo(URL_IA, corpo, sinal, aoAndar) {
      await pronto; atividade();
      var aosPoucos = typeof aoAndar === 'function';
      var envio = Object.assign({}, corpo || {}); if (aosPoucos) envio.fluxo = true;
      var cancelou = function () { return !!(sinal && sinal.aborted); };
      var r;
      try {
        r = await fetch(URL_IA, { method: 'POST', signal: sinal,
          headers: { 'Content-Type': 'application/json', apikey: SB_CHAVE, Authorization: 'Bearer ' + sessao.access_token },
          body: JSON.stringify(envio) });
      } catch (e) {
        if (cancelou()) throw erro('cancelado', '');
        throw erro('rede', 'Sem conexão com o servidor de leitura. Verifique a internet e tente de novo.');
      }
      aquecido = Date.now();
      var tipo = r.headers.get('content-type') || '';
      if (r.ok && r.body && /ndjson/i.test(tipo)) {
        var leitorFluxo = r.body.getReader(), dec = new TextDecoder(), resto = '', texto = '', fim = null;
        var linha = function (l) {
          if (!l) return; var o; try { o = JSON.parse(l); } catch (e) { return; }
          if (o.t === 'texto' && typeof o.d === 'string') { texto += o.d; try { aoAndar({ texto: texto }); } catch (e) {} }
          else if (o.t === 'inicio') { try { aoAndar({ texto: '' }); } catch (e) {} }
          else if (o.t === 'fim' || o.t === 'erro') fim = o;
        };
        try {
          for (;;) {
            var p = await leitorFluxo.read(); if (p.done) break;
            resto += dec.decode(p.value, { stream: true });
            var q; while ((q = resto.indexOf('\n')) >= 0) { linha(resto.slice(0, q)); resto = resto.slice(q + 1); }
            atividade();
          }
          linha(resto);
        } catch (e) {
          if (cancelou()) throw erro('cancelado', '');
          throw erro('rede', 'A conexão caiu no meio da leitura. Verifique a internet e tente de novo.');
        }
        if (cancelou()) throw erro('cancelado', '');
        if (!fim) throw erro('rede', 'A leitura foi interrompida antes de terminar. Tente de novo.');
        if (fim.t === 'erro') throw erro(fim.erro || 'erro', fim.mensagem || 'A leitura não deu certo. Tente de novo.');
        var res = { ok: true, texto: fim.texto, modelo: fim.modelo, cortado: !!fim.cortado };
        if (Array.isArray(fim.conteudo)) { res.conteudo = fim.conteudo; res.parada = fim.parada; res.uso = fim.uso; }   // V347: Controller Virtual (pedido de consulta da IA)
        return res;
      }
      var j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok) throw erro(j.erro || 'erro', j.mensagem || ('O servidor de leitura respondeu com erro (' + r.status + ').'));
      return j;
    }

  var leitor = Object.freeze({
    /* V109: com aoAndar a leitura vem aos poucos (o programa mostra o andamento de verdade); sem ele, como antes */
    ler: function (corpo, sinal, aoAndar) { return pedirFluxo(LEITOR, corpo, sinal, aoAndar); },
    /* acorda a função do servidor quando a pessoa abre a tela da foto, para a leitura não esperar a partida */
    aquecer: function () {
      if (Date.now() - aquecido < 240000) return; aquecido = Date.now();
      pronto.then(function () {
        return fetch(LEITOR, { method: 'GET', headers: { apikey: SB_CHAVE, Authorization: 'Bearer ' + sessao.access_token } });
      }).catch(function () {});
    }
  });

  /* redator de contratos por IA (Setor Pessoal › Contratos, V125): a função jb-contratos-ia confere a sessão e a
     permissão e chama a IA com a chave guardada no Supabase; o navegador nunca vê a chave. Dados pessoais do
     cadastro não vão no pedido: o programa manda marcadores e troca pelo dado na tela. */
  var REDATOR = SB_URL + '/functions/v1/jb-contratos-ia';
  var redator = Object.freeze({
    escrever: function (corpo, sinal, aoAndar) { return pedirFluxo(REDATOR, corpo, sinal, aoAndar); }
  });

  /* Controller Virtual (chat da Controladoria, V347): a função jb-controller-ia confere a sessão e a permissão de ler a
     Controladoria e chama a IA com a chave guardada no Supabase. A IA pede consultas; quem consulta é o programa, aqui,
     com os dados que a pessoa já pode ver. */
  var CONTROLLER = SB_URL + '/functions/v1/jb-controller-ia';
  var controller = Object.freeze({
    perguntar: function (corpo, sinal, aoAndar) { return pedirFluxo(CONTROLLER, corpo, sinal, aoAndar); }
  });

  /* serviço fiscal (Setor Fiscal · NF-e pela Focus NFe): a função jb-fiscal do servidor confere a sessão e o
     perfil e fala com a Focus NFe com os tokens guardados no Supabase; o navegador nunca vê os tokens.
     Devolve a resposta do serviço (dados, ou {erro:{tipo, mensagem}}). Sem resposta reconhecível, o erro é
     "sem_resposta"/"rede": o pedido pode ter chegado, por isso o programa consulta antes de reenviar. */
  var FISCAL = SB_URL + '/functions/v1/jb-fiscal';
  async function fiscal(acao, args) {
    await pronto; atividade();
    var r;
    try {
      r = await fetch(FISCAL, { method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SB_CHAVE, Authorization: 'Bearer ' + sessao.access_token },
        body: JSON.stringify({ acao: String(acao || ''), args: args || {} }) });
    } catch (e) {
      throw erro('rede', 'Sem conexão com o servidor fiscal. Verifique a internet; se estava emitindo, consulte a nota antes de enviar de novo.');
    }
    var j = null; try { j = await r.json(); } catch (e) {}
    if (j && typeof j === 'object' && !Array.isArray(j)) {
      if (r.ok) return j;
      if (j.erro && typeof j.erro === 'object' && j.erro.tipo) return j;   // recusa do próprio serviço fiscal
    }
    throw erro('sem_resposta', 'O servidor fiscal não respondeu direito (código ' + r.status + '). Se estava emitindo, consulte a nota antes de enviar de novo.');
  }

  window.claude = Object.freeze({
    use: async function (nome) {
      if (nome === 'db') { await pronto; return db; }
      if (nome === 'user') { await pronto; return user; }
      if (nome === 'assets') { await pronto; return assets; }
      if (nome === 'leitor') { await pronto; return leitor; }
      if (nome === 'redator') { await pronto; return redator; }
      if (nome === 'controller') { await pronto; return controller; }
      return null; // assistente, editor por IA e versões do Claude não existem fora dele (o serviço fiscal vem por JB_NUVEM_API.fiscal)
    }
  });

  /* ---------------- atividade, tempo de sessão e tempo real ---------------- */
  function atividade() { ultimaAtividade = Date.now(); }
  ['click', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) { addEventListener(ev, atividade, { passive: true, capture: true }); });
  setInterval(async function () {
    if (!sb || !eu) return;
    if (Date.now() - ultimaAtividade > 5 * 60 * 1000) return;   // sem uso: deixa a sessão vencer no servidor
    var r = await sb.rpc('jb_sinal');
    if (!r.error && r.data && r.data.ok === false) sessaoEncerrada();
  }, 4 * 60 * 1000);
  setInterval(async function () {          // conferência completa periódica (cobre eventos perdidos)
    if (!sb || !eu || document.hidden) return;
    try { (await carregarTudo()).forEach(function (c) { avisar(c); }); } catch (e) { /* tratado em traduzErro */ }   // antes: a tela inteira era redesenhada mesmo sem mudança
  }, 10 * 60 * 1000);
  /* coleções que a pessoa só enxerga em parte (sem tempo real): conferidas a cada minuto com a tela em uso
     e na hora em que a pessoa volta para a aba */
  setInterval(function () {
    if (!sb || !eu || document.hidden || !parciais.size) return;
    if (Date.now() - ultimaAtividade > 5 * 60 * 1000) return;
    atualizarCompartilhados();
  }, 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && sb && eu && parciais.size) atualizarCompartilhados(); });

  /* setores que aparecem na tela de setores e no trilho: além das regras do perfil (no programa), só os que o
     servidor libera para a pessoa (antes aparecia o setor e as telas ficavam vazias). Administrador vê todos. */
  var MODULOS_DO_SETOR = { dp: ['dp', 'folha'], vendas: ['vendas'], lenha: ['compras'], combustivel: ['compras'], producao: ['producao'],
    financeiro: ['financeiro'], barro: ['barro'], almox: ['almox', 'cozinha'], paletes: ['paletes'], fiscal: ['fiscal'], control: ['controladoria'] };
  /* V160: o Setor do Almoxarifado / Cozinha aparece também para quem só tem a Cozinha (controle de almoço) */
  window.JB_SETOR_SRV = function (id) {
    if (!eu || eu.admin) return true;
    var ms = MODULOS_DO_SETOR[id];
    if (!ms) return true;   // setores sem módulo próprio (Controle Central, Inventário): valem as regras do programa
    return ms.some(function (m) { var p = eu.permissoes && eu.permissoes[m]; return !!(p && p.ler); });
  };
  /* 25/11/2026: o programa pergunta se a pessoa tem um módulo no servidor (quem tem só a Cozinha, sem o Almoxarifado,
     usa só as telas das refeições). Administrador tem todos. */
  /* 09/12/2026: com o segundo argumento ('criar', 'editar' ou 'excluir'), pergunta por essa permissão; sem ele, por 'ler' */
  window.JB_MODULO_SRV = function (m, op) {
    if (!eu || eu.admin) return true;
    var p = eu.permissoes && eu.permissoes[m]; return !!(p && p[op || 'ler']);
  };
  function ligarTempoReal() {
    sb.channel('jb-docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, function (p) {
      var r = p.new && p.new.colecao ? p.new : p.old;
      if (!r || !r.colecao) return;
      if (p.eventType === 'DELETE') { guardar(r.colecao, r.id, null); avisar(r.colecao, r.id); }
      else recarregarDoc(r.colecao, r.id).catch(function () {});
    }).subscribe();
  }

  var encerrando = false;
  function sessaoEncerrada() {
    if (encerrando) return; encerrando = true;
    eu = null;
    tela('Sua sessão foi encerrada. Entre novamente para continuar.', true);
  }
  async function sair() {
    try { await fetch(AUTH + 'logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessao.access_token }, body: '{}' }); } catch (e) {}
    location.reload();
  }
  window.JB_SAIR = sair;
  /* acesso para a página de administração (mesma sessão, mesmas regras do servidor) */
  window.JB_NUVEM_API = Object.freeze({
    pronto: pronto,
    eu: function () { return eu ? clone(eu) : null; },
    rpc: async function (fn, args) { await pronto; atividade(); var r = await sb.rpc(fn, args || {}); if (r.error) throw traduzErro(r.error); return r.data; },
    auth: async function (acao, corpo) { await pronto; atividade(); return post(acao, corpo, sessao.access_token); },
    /* e-mail de recuperação de senha dos motoristas (função jb-recuperar; só o administrador) */
    recuperar: async function (acao, corpo) { await pronto; atividade(); return post(acao, corpo, sessao.access_token, SB_URL + '/functions/v1/jb-recuperar/'); },
    fiscal: fiscal,
    /* V160: depois de um cadastro feito no servidor (cadastro rápido da Cozinha), traz os dados compartilhados na hora */
    atualizarCompartilhados: function () { return atualizarCompartilhados(); },
    db: db
  });

  /* ---------------- tela de entrada ---------------- */
  /* visual "céu aberto" (09/11/2026): a foto real da cerâmica. Celular e tablet: formulário em cima e a foto embaixo,
     com o céu sumindo no branco. Computador e tablet deitado: fundo creme, formulário à esquerda e a foto em tom de fim de tarde à direita.
     Os mesmos elementos de antes: logo e nome, usuário, senha, botão Entrar, aviso e rodapé. */
  var JBL_LARGA = '(min-width:1040px),(min-width:900px) and (orientation:landscape)';
  var CSS = '#jbl{position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#fff;' +
      'font:15px var(--jb-fonte);color:#121318}' +
    '#jbl .f{flex:0 0 auto;display:flex;justify-content:center;align-items:center;box-sizing:border-box;padding:calc(var(--jbg28,28px) + env(safe-area-inset-top,0px)) var(--jbg28,28px) 8px}' +
    '#jbl .c{width:100%;max-width:400px}' +
    '#jbl .m{display:flex;align-items:center;gap:var(--jbg12,12px);margin-bottom:var(--jbg36,36px)}' +
    '#jbl .lg{width:48px;height:48px;display:block;flex:none}' +
    '#jbl .mt b{display:block;font-family:var(--jb-fonte);font-size:26px;font-weight:700;line-height:1}#jbl .mt span{display:block;font-size:13px;line-height:1.3;color:#5B606B;margin-top:var(--jbg2,2px)}' +
    '#jbl h1{font-size:36px;line-height:1.08;font-weight:600;letter-spacing:-.005em;margin:0}#jbl h1 span{color:#D3121C}' +
    '#jbl small{display:block;color:#4E5260;font-size:16px;line-height:1.35;margin:8px 0 var(--jbg10,10px)}' +
    '#jbl label{display:block;font-size:13px;font-weight:600;color:#3A3E48;margin:var(--jbg14,14px) 0 var(--jbg6,6px)}' +
    '#jbl input{width:100%;box-sizing:border-box;height:54px;padding:0 var(--jbg14,14px);border:1px solid #CFD3DA;border-radius:10px;font:inherit;font-size:16px;color:#121318;background:#fff}' +
    '#jbl input[type=password],#jbl .cs input{padding-right:var(--jbg54,54px)}' +
    '#jbl input:focus{outline:none;border-color:#D3121C;box-shadow:0 0 0 3px rgba(211,18,28,.16)}' +
    '#jbl .cs{position:relative}' +
    '#jbl .olho{position:absolute;right:5px;top:50%;transform:translateY(-50%);width:44px;height:44px;border:0;border-radius:8px;background:transparent;color:#4E5260;display:grid;place-items:center;cursor:pointer;padding:0;margin:0}' +
    '#jbl .olho:hover,#jbl .olho[aria-pressed=true]{color:#D3121C}#jbl .olho:focus-visible{outline:3px solid #D3121C;outline-offset:1px}' +
    '#jbl button[type=submit]{width:100%;height:54px;margin-top:var(--jbg20,20px);border:0;border-radius:10px;background:#D3121C;color:#fff;font:inherit;font-size:17px;font-weight:700;cursor:pointer}' +
    '#jbl button[type=submit]:hover{background:#B90F18}#jbl button[type=submit]:focus-visible{outline:3px solid #121318;outline-offset:2px}' +
    '#jbl button[type=submit]:disabled{opacity:.75;cursor:wait}' +
    '#jbl .msg{font-size:14px;line-height:1.35;color:#8E1016}#jbl .msg:not(:empty){margin-top:var(--jbg12,12px);background:#FDECEE;border:1px solid #F6C7CB;border-radius:10px;padding:var(--jbg10,10px) var(--jbg12,12px)}' +
    '#jbl .ok{color:#16784A}#jbl .msg.ok:not(:empty){background:#E6F4EC;border-color:#BFE3CD}' +
    '#jbl .rod{display:flex;align-items:center;justify-content:center;gap:var(--jbg6,6px);margin-top:var(--jbg12,12px);font-size:13px;color:#5B606B;text-align:center}' +
    '#jbl .ft{position:relative;flex:1 0 292px;min-height:292px;overflow:hidden}' +
    '#jbl .ft img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;object-position:60% 100%;-webkit-mask-image:linear-gradient(to bottom,rgba(0,0,0,0) 0%,#000 30%);mask-image:linear-gradient(to bottom,rgba(0,0,0,0) 0%,#000 30%)}' +
    '#jbl .vu{display:none}' +
    '#jbl .sb{position:absolute;left:0;right:0;bottom:0;height:72px;background:linear-gradient(to bottom,rgba(18,12,8,0),rgba(18,12,8,.66))}' +
    '#jbl .cr{position:absolute;left:0;right:0;bottom:calc(14px + env(safe-area-inset-bottom,0px));text-align:center;font-size:13px;font-weight:500;color:#fff}' +
    '@media ' + JBL_LARGA + '{#jbl{background:#FBF5EC;flex-direction:row}' +
      '#jbl .f{position:relative;z-index:1;flex:0 0 560px;padding:48px 80px}' +
      '#jbl h1{font-size:52px;line-height:1.04}' +
      '#jbl .ft{position:fixed;top:0;left:380px;right:0;bottom:0;min-height:0}' +
      '#jbl .ft img{object-position:100% 100%;-webkit-mask-image:none;mask-image:none}' +
      '#jbl .vu{display:block;position:absolute;top:0;left:0;right:0;bottom:0;background:linear-gradient(90deg,#FBF5EC 0,#FBF5EC 130px,rgba(251,245,236,0) 340px)}' +
      '#jbl .sb{display:none}' +
      '#jbl .cr{position:fixed;left:80px;right:auto;bottom:12px;color:#5B606B}}' +
    /* V358 (29/12/2026) · vidro em camadas na entrada: o formulário vira uma placa de vidro na frente da foto */
    '#jbl{background:radial-gradient(80vw 40vh at 100% 0%,rgba(255,118,104,.20),transparent 70%),radial-gradient(80vw 46vh at 0% 40%,rgba(255,176,112,.26),transparent 70%),#fbf5f1}' +
    '#jbl .f{position:relative;z-index:1;padding:calc(var(--jbg18,18px) + env(safe-area-inset-top,0px)) var(--jbg14,14px) var(--jbg14,14px)}' +
    '#jbl .c{box-sizing:border-box;padding:var(--jbg22,22px) var(--jbg20,20px) var(--jbg18,18px);border:1px solid #fff;border-radius:26px;background:linear-gradient(165deg,rgba(255,255,255,.94),rgba(255,255,255,.80));box-shadow:inset 0 1px 0 #fff,0 11px 0 -5px rgba(255,255,255,.62),0 12px 0 -5px rgba(150,110,95,.16),0 22px 0 -11px rgba(255,255,255,.42),0 40px 60px -34px rgba(105,55,40,.6)}' +
    '#jbl .m{margin-bottom:var(--jbg26,26px)}' +
    '@media ' + JBL_LARGA + '{#jbl{background:#FBF5EC}#jbl .f{padding:var(--jbg36,36px) 56px;flex:0 0 580px}#jbl .c{max-width:468px;padding:var(--jbg34,34px) var(--jbg34,34px) var(--jbg26,26px)}#jbl h1{font-size:44px}#jbl .cr{left:56px}}' +
    /* fim V358 */
    '@media (prefers-reduced-motion:no-preference){#jbl .c{animation:jblEntra .25s ease-out}@keyframes jblEntra{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}' +
    '#jbsair{position:fixed;left:12px;bottom:12px;z-index:2147483000;border:1px solid #E8E1DA;background:#fff;color:#5C534C;border-radius:999px;padding:var(--jbg6,6px) var(--jbg12,12px);font:12.5px var(--jb-fonte);cursor:pointer;box-shadow:0 1px 3px rgba(38,28,20,.08)}' +
    '#jbsair:hover{color:#A3461F;border-color:#A3461F}@media(max-width:960px){#jbsair{bottom:auto;top:calc(8px + env(safe-area-inset-top,0px));left:auto;right:64px}}' +
    '#jbadm{position:fixed;left:130px;bottom:12px;z-index:2147483000;border:1px solid #E8E1DA;background:#fff;color:#5C534C;border-radius:999px;padding:var(--jbg6,6px) var(--jbg12,12px);font:12.5px var(--jb-fonte);text-decoration:none;box-shadow:0 1px 3px rgba(38,28,20,.08)}' +
    '#jbadm:hover{color:#A3461F;border-color:#A3461F}@media(max-width:960px){#jbadm{display:none}}' +
    /* aviso de versão nova: logo abaixo da barra do topo (z 20), acima da barra de baixo do celular (45) e
       abaixo das gavetas (50), das mensagens de salvo/erro (80), do "Sair" e da tela de entrada */
    '#jbversao{position:fixed;left:50%;top:calc(66px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:49;display:flex;align-items:center;gap:var(--jbg10,10px);flex-wrap:nowrap;width:max-content;max-width:min(780px,calc(100% - 24px));box-sizing:border-box;background:#A3461F;color:#fff;border-radius:12px;padding:8px var(--jbg10,10px) 8px 16px;font:13.5px var(--jb-fonte);box-shadow:0 10px 30px -8px rgba(38,28,20,.45)}' +
    '#jbversao>span{flex:1 1 auto;min-width:0}#jbversao b{font-weight:600}#jbversao small{display:block;opacity:.85;font-size:12px;margin-top:1px}' +
    '#jbversao button{flex:none;white-space:nowrap;border:0;border-radius:8px;padding:var(--jbg7,7px) var(--jbg12,12px);font:inherit;font-weight:600;cursor:pointer}' +
    '#jbversao .sim{background:#fff;color:#A3461F}#jbversao .nao{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6)}' +
    '@media(max-width:960px){#jbversao{left:10px;right:10px;transform:none;width:auto;max-width:none;top:calc(62px + env(safe-area-inset-top,0px));padding:var(--jbg6,6px) var(--jbg6,6px) var(--jbg6,6px) var(--jbg12,12px);gap:var(--jbg6,6px);font-size:13px}#jbversao small{display:none}#jbversao button{padding:var(--jbg6,6px) var(--jbg10,10px);font-size:12.5px}}' +
    '@media(max-width:380px){#jbversao b{font-size:12px}#jbversao button{padding:var(--jbg6,6px) 8px}}' +
    '@media print{#jbversao{display:none}}' +
    /* selo "Powered by Netlify": o Netlify o põe no canto de baixo à direita, em cima do botão Salvar das
       gavetas. No plano gratuito ele não pode ser escondido; aqui ele só muda de canto e continua visível:
       embaixo à esquerda, acima de "Sair" (computador) ou acima da barra de baixo (tablet em pé e celular) */
    '#nl-badge-frame{left:0!important;right:auto!important;bottom:36px!important}' +
    '@media(max-width:960px){#nl-badge-frame{bottom:calc(60px + env(safe-area-inset-bottom,0px))!important}}';
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function caixa(titulo, sub, campos, botao, rodape) {
    var v = document.getElementById('jbl'); if (v) v.remove();
    var cadeado = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
    var manchete = titulo === 'JB ERP' ? 'A gente cuida da gestão da sua <span>cerâmica.</span>' : esc(titulo);   // nas outras caixas fica o título delas
    v = el('<div id="jbl" role="dialog" aria-modal="true" aria-labelledby="jblt"><div class="f"><form class="c" novalidate><div class="m"><img class="lg" src="icone.svg" alt="" width="48" height="48"><div class="mt"><b>JB ERP</b><span>Cerâmica Concretiza</span></div></div><h1 id="jblt">' + manchete + '</h1><small>' + esc(sub) + '</small>' +
      campos + '<button type="submit">' + esc(botao) + '</button><div class="msg" role="status" aria-live="polite"></div><div class="rod">' + (rodape || cadeado + '<span>Acesso restrito a usuários autorizados</span>') + '</div></form></div>' +
      '<div class="ft" aria-hidden="true"><picture><source media="' + JBL_LARGA + '" srcset="entrada-computador.jpg"><img src="entrada-celular.jpg" alt=""></picture><div class="vu"></div><div class="sb"></div><div class="cr">Cerâmica Concretiza · JB ERP</div></div></div>');
    (document.body || document.documentElement).appendChild(v);
    /* olho: mostra e esconde a senha digitada */
    v.addEventListener('click', function (e) {
      var o = e.target.closest && e.target.closest('.olho'); if (!o) return;
      var i = o.parentNode.querySelector('input'); var mostra = i.type === 'password';
      i.type = mostra ? 'text' : 'password'; o.setAttribute('aria-pressed', mostra ? 'true' : 'false');
      o.setAttribute('aria-label', mostra ? 'Esconder a senha' : 'Mostrar a senha'); i.focus();
    });
    var f = v.querySelector('input'); if (f) setTimeout(function () { f.focus(); }, 30);
    return v;
  }
  var OLHO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  function campo(id, rot, tipo, auto) {
    var i = '<input id="' + id + '" type="' + tipo + '" autocomplete="' + auto + '" required' + (tipo === 'text' ? ' autocapitalize="none" spellcheck="false"' : '') + '>';
    if (tipo === 'password') i = '<div class="cs">' + i + '<button type="button" class="olho" aria-label="Mostrar a senha" aria-pressed="false" aria-controls="' + id + '">' + OLHO + '</button></div>';
    return '<label for="' + id + '">' + esc(rot) + '</label>' + i;
  }
  async function post(acao, corpo, token, base) {
    var h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
    var r; try { r = await fetch((base || AUTH) + acao, { method: 'POST', headers: h, body: JSON.stringify(corpo || {}) }); }
    catch (e) { throw erro('rede', 'Sem conexão com o servidor. Verifique a internet.'); }
    var j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw erro(j.erro || 'erro', j.mensagem || 'Não foi possível concluir.');
    return j;
  }
  /* o servidor de login desliga ~15 s depois de usado e religar custa ~1 s. Enquanto a tela de
     entrada está aberta, ele é "acordado" (no máximo a cada 10 s, só se a pessoa estiver mexendo),
     para já estar pronto quando ela apertar Entrar. O "ping" não envia nada da pessoa. */
  var ultimoAcordar = 0;
  function acordarLogin() {
    if (Date.now() - ultimoAcordar < 10000 || !document.getElementById('jbl')) return;
    ultimoAcordar = Date.now();
    fetch(AUTH + 'ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(function () {});
  }
  function etapa(v, texto) {
    var b = v.querySelector('button[type=submit]'); if (b) b.textContent = texto;
    var m = v.querySelector('.msg'); if (m) { m.className = 'msg ok'; m.textContent = ''; }
  }
  function tela(aviso, encerrada) {
    if (encerrada) { var s = document.getElementById('jbsair'); if (s) s.remove(); }
    var v = caixa('JB ERP', 'Entre com seu usuário e senha.', campo('jblu', 'Usuário', 'text', 'username') + campo('jbls', 'Senha', 'password', 'current-password'), 'Entrar');
    var msg = v.querySelector('.msg'); if (aviso) msg.textContent = aviso;
    acordarLogin();
    ['focusin', 'input'].forEach(function (ev) { v.addEventListener(ev, acordarLogin); });
    v.querySelector('form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var b = v.querySelector('button[type=submit]'), u = v.querySelector('#jblu').value.trim().toLowerCase(), s = v.querySelector('#jbls').value;
      if (!u || !s) { msg.textContent = 'Informe usuário e senha.'; return; }
      b.disabled = true; msg.textContent = ''; etapa(v, 'Conferindo a senha…');
      try {
        var r = await post('login', { usuario: u, senha: s });
        v.querySelector('#jbls').value = '';
        if (r.trocarSenha) { trocarSenha(r); return; }
        if (encerrada) { etapa(v, 'Abrindo…'); location.reload(); return; }
        await entrar(r, function (t) { etapa(v, t); });
      } catch (e) { msg.className = 'msg'; msg.textContent = e.message; b.disabled = false; b.textContent = 'Entrar'; }
    });
  }
  function trocarSenha(r) {
    var v = caixa('Crie sua senha', 'Primeiro acesso de ' + r.nome + ': troque a senha provisória',
      campo('jbla', 'Senha provisória', 'password', 'current-password') + campo('jbln', 'Nova senha (mínimo 8 caracteres)', 'password', 'new-password') + campo('jblr', 'Repita a nova senha', 'password', 'new-password'), 'Salvar nova senha');
    var msg = v.querySelector('.msg');
    v.querySelector('form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var a = v.querySelector('#jbla').value, n = v.querySelector('#jbln').value, rr = v.querySelector('#jblr').value, b = v.querySelector('button[type=submit]');
      if (n !== rr) { msg.textContent = 'As duas senhas novas não são iguais.'; return; }
      b.disabled = true; msg.textContent = '';
      try {
        await post('trocar-senha', { senhaAtual: a, senhaNova: n }, r.access_token);
        await post('logout', {}, r.access_token).catch(function () {});
        tela('Senha criada. Entre agora com a senha nova.');
        var m2 = document.querySelector('#jbl .msg'); if (m2) m2.className = 'msg ok';
      } catch (e) { msg.textContent = e.message; b.disabled = false; }
    });
  }
  function instalar() {
    var v = caixa('Instalação do JB ERP', 'Criar o primeiro administrador',
      campo('jbic', 'Código de instalação', 'text', 'one-time-code') + campo('jbiu', 'Usuário (ex.: jeferson)', 'text', 'username') +
      campo('jbin', 'Nome completo', 'text', 'name') + campo('jbis', 'Senha (mínimo 8 caracteres)', 'password', 'new-password') + campo('jbir', 'Repita a senha', 'password', 'new-password'), 'Criar administrador');
    var msg = v.querySelector('.msg');
    v.querySelector('form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var g = function (i) { return v.querySelector(i).value; }, b = v.querySelector('button[type=submit]');
      if (g('#jbis') !== g('#jbir')) { msg.textContent = 'As duas senhas não são iguais.'; return; }
      b.disabled = true; msg.textContent = '';
      try {
        await post('instalar', { codigo: g('#jbic').trim(), usuario: g('#jbiu').trim().toLowerCase(), nome: g('#jbin').trim(), senha: g('#jbis'), uidApp: CFG.uidAdministrador || null });
        history.replaceState(null, '', location.pathname);
        tela('Administrador criado. Entre com o usuário e a senha que você acabou de definir.');
        var m2 = document.querySelector('#jbl .msg'); if (m2) m2.className = 'msg ok';
      } catch (e) { msg.textContent = e.message; b.disabled = false; }
    });
  }

  async function entrar(r, avisarEtapa) {
    avisarEtapa = avisarEtapa || function () {};
    avisarEtapa('Abrindo a sessão…');
    sessao = r;
    sb = window.supabase.createClient(SB_URL, SB_CHAVE, { auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false } });
    var s = await sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
    if (s.error) throw erro('sessao', 'Não foi possível abrir a sessão. Entre de novo.');
    sb.auth.onAuthStateChange(function (ev, nova) {
      if (nova) sessao = Object.assign({}, sessao, { access_token: nova.access_token, refresh_token: nova.refresh_token });
      if (ev === 'SIGNED_OUT') sessaoEncerrada();
    });
    avisarEtapa('Carregando os dados…');
    // V177: login de motorista (Despesas de Entrega) abre só a página do motorista. A pergunta vai junto com as
    // outras (não atrasa a entrada de ninguém); para o motorista o servidor não entrega dado nenhum do sistema.
    var ehMotorista = sb.rpc('jb_mot_sou').then(function (x) { return !x.error && x.data === true; }, function () { return false; });
    // V263: login só da área do funcionário (ligado ao cadastro, sem permissão no sistema) abre só a página dele, do
    // mesmo jeito do motorista (pergunta junto com as outras). Login de escritório que também é funcionário segue normal.
    var ehFuncionario = sb.rpc('jb_func_sou').then(function (x) { return !x.error && x.data === true; }, function () { return false; });
    // acesso e dados ao mesmo tempo (antes era um depois do outro). Os dados só ficam
    // disponíveis ao sistema depois que o acesso é confirmado (prontoRes, abaixo).
    var dados = carregarTudo().then(function () { return null; }, function (e) { return e; });
    var q = await sb.rpc('jb_eu');
    if (q.error || !q.data) { cache = new Map(); throw erro('sessao', 'Não foi possível confirmar seu acesso.'); }
    if (await ehMotorista) { cache = new Map(); paraMotorista(); return; }
    if (await ehFuncionario) { cache = new Map(); paraFuncionario(); return; }
    eu = { uid: q.data.uid, nome: q.data.nome, usuario: q.data.usuario, admin: !!q.data.admin, permissoes: q.data.permissoes || {} };
    var falhaDados = await dados;
    if (falhaDados) throw falhaDados;
    ligarTempoReal();
    var v = document.getElementById('jbl'); if (v) v.remove();
    var bt = el('<button id="jbsair" type="button" title="Encerrar a sessão neste aparelho">' + esc(eu.usuario) + ' · Sair</button>');
    bt.addEventListener('click', sair); document.body.appendChild(bt);
    if (eu.admin && !CFG.paginaAdmin) {
      var ad = el('<a id="jbadm" href="admin.html" title="Usuários, senhas, permissões e histórico de segurança">Usuários e segurança</a>');
      document.body.appendChild(ad);
    }
    prontoRes();
  }

  /* V177: a sessão do motorista passa para a página dele só pelo armazenamento desta aba (sessionStorage), que a
     página do motorista lê e apaga na hora. Nada vai para o localStorage nem para o endereço da página. */
  function paraMotorista() {
    try {
      sessionStorage.setItem('jb_mot_passagem', JSON.stringify({ access_token: sessao.access_token, refresh_token: sessao.refresh_token, usuario: sessao.usuario || '', nome: sessao.nome || '' }));
    } catch (e) {}
    var v = document.getElementById('jbl'); if (v) etapa(v, 'Abrindo a página do motorista…');
    window.location.href = 'motorista.html';
  }
  /* V263: a sessão do funcionário passa para a página dele do mesmo jeito (só nesta aba, lida e apagada na hora) */
  function paraFuncionario() {
    try {
      sessionStorage.setItem('jb_func_passagem', JSON.stringify({ access_token: sessao.access_token, refresh_token: sessao.refresh_token, usuario: sessao.usuario || '', nome: sessao.nome || '' }));
    } catch (e) {}
    var v = document.getElementById('jbl'); if (v) etapa(v, 'Abrindo a sua página…');
    window.location.href = 'funcionario.html';
  }

  /* anexos: links "/_blob/<id>" abrem por um endereço temporário e privado */
  document.addEventListener('click', async function (ev) {
    var a = ev.target.closest && ev.target.closest('a[href^="/_blob/"]');
    if (!a || !sb) return;
    ev.preventDefault();
    var id = a.getAttribute('href').slice(7);
    var r = await sb.storage.from('anexos').createSignedUrl(id, 300);
    if (r.data && r.data.signedUrl) window.open(r.data.signedUrl, '_blank', 'noopener');
  }, true);

  /* imagens "/_blob/<id>" (foto da ficha, fotos do ponto): a página pede a imagem pelo código e aqui
     ela é trocada por um endereço temporário e privado do armazenamento (vale 1 hora). Os códigos
     que o armazenamento não reconhece ficam 5 minutos sem nova tentativa (sem repetir pedidos). */
  var blobUrls = {}, blobPedindo = {}, blobAgendado = false;
  /* a página pode montar a imagem já com o endereço guardado (sem pedir "/_blob/" de novo a cada redesenho) */
  window.JB_BLOB_URL = function (id) { var c = blobUrls[id]; return c && c.url && c.ate > Date.now() + 60000 ? c.url : ''; };
  function blobVarrer() {
    blobAgendado = false;
    if (!sb || !sessao) return;
    var agora = Date.now(), faltam = [];
    document.querySelectorAll('img[src^="/_blob/"]').forEach(function (img) {
      var id = img.getAttribute('src').slice(7), c = blobUrls[id];
      if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) return;
      if (c && c.ate > agora) {
        if (c.url) { img.setAttribute('data-blob', id); img.src = c.url; }
        else if (!img.hasAttribute('data-blob-falhou')) { img.setAttribute('data-blob-falhou', '1'); img.dispatchEvent(new Event('error')); }   // o armazenamento não tem essa foto
        return;
      }
      if (!blobPedindo[id] && faltam.indexOf(id) < 0) faltam.push(id);
    });
    if (!faltam.length) return;
    faltam.forEach(function (id) { blobPedindo[id] = true; });
    sb.storage.from('anexos').createSignedUrls(faltam, 3600).then(function (r) {
      var ok = {};
      (r && r.data || []).forEach(function (x) { if (x && x.path && x.signedUrl) { ok[x.path] = 1; blobUrls[x.path] = { url: x.signedUrl, ate: Date.now() + 3300000 }; } });
      faltam.forEach(function (id) { if (!ok[id]) blobUrls[id] = { url: '', ate: Date.now() + 300000 }; });
    }).catch(function () {
      faltam.forEach(function (id) { blobUrls[id] = { url: '', ate: Date.now() + 60000 }; });
    }).then(function () {
      faltam.forEach(function (id) { delete blobPedindo[id]; });
      blobAgendar();
    });
  }
  function blobAgendar() { if (!blobAgendado) { blobAgendado = true; setTimeout(blobVarrer, 30); } }
  new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.type === 'attributes' ? m.target.tagName === 'IMG' && (m.target.getAttribute('src') || '').indexOf('/_blob/') === 0 : m.addedNodes.length) { blobAgendar(); return; }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  /* ---------------- versão nova publicada ----------------
     Quem deixava o sistema aberto continuava na versão antiga até recarregar a página por conta
     própria (foi o que aconteceu em 05/11/2026). A página sabe a própria versão (<meta name="jb-site">,
     gravada na construção) e compara com o /versao.json de tempos em tempos e ao voltar para a aba.
     - Tela de entrada parada e vazia: recarrega sozinha (no máximo uma vez por versão a cada 10 min,
       para não entrar em laço se o servidor ainda entregar a página antiga).
     - Com alguém usando: avisa, com "Atualizar agora" e "Agora não" (30 min). Recarregar pede o login
       de novo (a sessão fica só na memória da aba), então o botão pergunta antes se há algo digitado
       e não salvo ou gravação em andamento.
     - 13/11/2026 (pedido do dono: "atualize tudo automaticamente"): com o aviso na tela, a página se
       atualiza sozinha assim que fica 2 minutos sem ninguém mexer, desde que não haja nada digitado sem
       salvar, nenhuma gravação em andamento e a tela não seja a do ponto (a tela travada do ponto facial
       não pode cair no login no meio do dia; ela pega a versão nova na próxima vez que for aberta).
     - Depois de entrar, a página registra no servidor a versão que está aberta (jb_versao_aberta), para
       dar para conferir quem já está na versão nova. Servidor sem a função: segue sem registrar. */
  var metaVersao = document.querySelector('meta[name="jb-site"]');
  var versaoAberta = metaVersao ? metaVersao.getAttribute('content') : null;
  var campoVersao = metaVersao ? 'site' : 'versao';   // sem a meta (página antiga): usa a primeira leitura
  var avisoVersao = null, adiarVersaoAte = 0;
  function lerVersao() {
    return fetch('versao.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && typeof j[campoVersao] === 'string' ? j[campoVersao] : null; }, function () { return null; });
  }
  function entradaParada() {
    var v = document.getElementById('jbl');
    if (!v || !v.querySelector('#jblu') || /[?&]instalar\b/.test(location.search)) return false;   // só a tela de entrada comum
    if ([].some.call(v.querySelectorAll('input'), function (i) { return i.value; })) return false;   // alguém digitando
    var b = v.querySelector('button[type=submit]'); if (b && b.disabled) return false;              // entrada em andamento
    var m = v.querySelector('.msg'); if (m && m.textContent.trim()) return false;                  // há um recado na tela
    return true;
  }
  function recarregarSozinho(nova) {
    try {
      var k = 'jb_recarga_versao', a = JSON.parse(sessionStorage.getItem(k) || 'null');   // só a versão, nada da pessoa
      if (a && a.para === nova && Date.now() - a.em < 10 * 60 * 1000) return;
      sessionStorage.setItem(k, JSON.stringify({ para: nova, em: Date.now() }));
    } catch (e) { return; }
    location.reload();
  }
  function conferirVersao() {
    if (document.hidden) return;
    lerVersao().then(function (v) {
      if (!v) return;
      if (!versaoAberta) { versaoAberta = v; return; }
      if (v === versaoAberta) return;
      if (!eu) { if (entradaParada()) recarregarSozinho(v); return; }
      versaoPublicada = v;
      if (Date.now() >= adiarVersaoAte) mostrarAvisoVersao();
    });
  }
  var versaoPublicada = null;
  function telaDoPonto() {
    try { if (window.JB_PONTO && window.JB_PONTO.aberto()) return true; } catch (e) {}
    return /^#\/ponto/i.test(location.hash) || !!document.querySelector('video');   // câmera aberta: ponto ou foto de lançamento
  }
  function atualizarSozinho() {
    if (!versaoPublicada || !eu || document.hidden) return;
    if (Date.now() < adiarVersaoAte) return;                          // a pessoa pediu "Agora não"
    if (Date.now() - ultimaAtividade < 2 * 60 * 1000) return;         // alguém mexendo
    if (gravando > 0 || telaDoPonto()) return;
    var ns = naoSalvo(); if (ns.nativo || ns.outro) return;
    recarregarSozinho(versaoPublicada);
  }
  setInterval(atualizarSozinho, 20 * 1000);
  var versaoRegistrada = false;
  function registrarVersao() {
    if (versaoRegistrada || !sb || !eu || !versaoAberta) return;
    versaoRegistrada = true;
    try { sb.rpc('jb_versao_aberta', { p_site: versaoAberta }).then(function () {}, function () {}); } catch (e) {}
  }
  pronto.then(registrarVersao, function () {});
  setInterval(registrarVersao, 30 * 1000);
  /* o programa informa o que ainda não foi salvo: nativo = já tem a pergunta do navegador ao sair
     (gaveta e Configurações); outro = algo digitado nesta tela que só existe na memória */
  function naoSalvo() {
    var r = null;
    try { if (typeof window.JB_NAO_SALVO === 'function') r = window.JB_NAO_SALVO(); } catch (e) {}
    if (!r) r = { nativo: false, outro: !!document.querySelector('.gaveta') };
    return r;
  }
  function mostrarAvisoVersao() {
    if (avisoVersao || !document.body) return;
    avisoVersao = el('<div id="jbversao" role="status" aria-live="polite"><span><b>Saiu uma versão nova do sistema.</b>' +
      '<small>Ela entra sozinha quando a tela ficar parada. Depois é só entrar de novo com seu usuário e senha.</small></span>' +
      '<button type="button" class="sim">Atualizar agora</button><button type="button" class="nao">Agora não</button></div>');
    avisoVersao.querySelector('.sim').addEventListener('click', function () {
      if (gravando > 0) { window.alert('Ainda estou gravando o que você salvou. Espere alguns segundos e toque em "Atualizar agora" de novo.'); return; }
      var ns = naoSalvo();
      if (ns.outro && !ns.nativo && !window.confirm('Você digitou algo nesta tela. Se ainda não salvou, isso se perde ao atualizar. Atualizar mesmo assim?')) return;
      location.reload();   // gaveta ou Configurações com alteração: o próprio navegador pergunta
    });
    avisoVersao.querySelector('.nao').addEventListener('click', function () {
      adiarVersaoAte = Date.now() + 30 * 60 * 1000;
      if (avisoVersao) { avisoVersao.remove(); avisoVersao = null; }
    });
    document.body.appendChild(avisoVersao);
  }
  conferirVersao();
  setInterval(conferirVersao, 3 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) conferirVersao(); });
  addEventListener('online', conferirVersao);

  function iniciarTela() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    if (/[?&]instalar\b/.test(location.search)) instalar(); else tela();
  }
  if (document.body) iniciarTela(); else document.addEventListener('DOMContentLoaded', iniciarTela);
})();
