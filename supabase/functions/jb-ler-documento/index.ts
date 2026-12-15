// =====================================================================
// JB Gestão · leitura de documentos por IA (Lançamento Inteligente por Foto)
//
// Usada pela versão da nuvem (nuvem/jb-nuvem.js → leitor.ler). Recebe as
// páginas do documento (JPEG em base64, já preparadas no navegador) e o
// pedido de leitura montado pelo programa, confere a sessão e a permissão
// da pessoa e pede a leitura ao Claude. Devolve só o texto da resposta
// (o JSON lido); quem confere, liga aos cadastros e grava é o programa,
// depois que a pessoa confirma.
//
// · A chave da API fica no cofre de segredos das funções do Supabase
//   (ANTHROPIC_API_KEY). Ela nunca vai para o navegador nem para o repositório.
// · Só atende quem está com a sessão do JB válida e pode lançar no
//   almoxarifado, no financeiro ou nas compras e consumos (lenha e combustível;
//   V74: lançar abastecimentos por foto), ou na Cozinha (25/11/2026: a lista das refeições
//   por foto), ou é administrador.
// · Não lê nem grava dados do sistema. Não guarda as imagens.
//
// Corpo: {prompt: string, paginas: [{tipo: "image/jpeg"|"image/png", dados: base64}], fluxo?: true}
// Resposta: {ok: true, texto, modelo} ou {erro, mensagem}
// V109 (12/11/2026, leitura mais rápida e tela mais suave):
// · Com "fluxo": true a resposta vem aos poucos (uma linha JSON por vez): {t:"inicio"}, {t:"texto", d}
//   enquanto a IA escreve, {t:"pulso"} para a conexão não cair e, no fim, {t:"fim", ok, texto, modelo}
//   ou {t:"erro", erro, mensagem}. O programa usa isso para mostrar o andamento de verdade.
// · GET (com a sessão) só acorda a função: a tela chama ao abrir, para a primeira leitura não esperar a partida.
// · Na resposta aos poucos, se a pessoa cancela ou fecha a tela, o pedido à IA é interrompido (não gasta leitura à toa).
// Ativar: Supabase → Edge Functions → Secrets → ANTHROPIC_API_KEY (opcionais: JB_IA_MODELO, JB_IA_ESFORCO)
// =====================================================================
import Anthropic from "npm:@anthropic-ai/sdk";

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
// V104 (12/11/2026): a chave vale mesmo se foi guardada nos segredos com outro nome
// (aconteceu: salva como "Jb"). Primeiro o nome certo; se não houver, o segredo cujo valor é uma chave do Claude.
const CHAVE_IA = (() => {
  const direta = (Deno.env.get("ANTHROPIC_API_KEY") ?? "").trim();
  if (direta) return direta;
  for (const v of Object.values(Deno.env.toObject())) {
    const t = (v || "").trim();
    if (/^sk-ant-\S+$/.test(t)) return t;
  }
  return "";
})();
const MODELO = Deno.env.get("JB_IA_MODELO") || "claude-opus-5-5";
const ESFORCO = ["low", "medium", "high"].includes(Deno.env.get("JB_IA_ESFORCO") ?? "") ? Deno.env.get("JB_IA_ESFORCO")! : "medium";
const MAX_PAGINAS = 20;
const MAX_BYTES_PAGINA = 6 * 1024 * 1024;     // base64 de uma página
const MAX_BYTES_TOTAL = 24 * 1024 * 1024;
const MAX_PROMPT = 300_000;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const resp = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });
const falha = (status: number, erro: string, mensagem: string) => resp(status, { erro, mensagem });

/** confere a sessão do JB (mesma regra do resto do sistema) e a permissão de lançar */
async function quem(auth: string) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/jb_eu`, {
    method: "POST",
    headers: { apikey: SB_ANON, authorization: auth, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return null;
  const eu = await r.json().catch(() => null);
  if (!eu || !eu.uid) return null;
  const p = eu.permissoes || {};
  // 25/11/2026: a Cozinha também lê por foto (a lista de quem tomou café, almoçou e jantou)
  const pode = !!eu.admin || !!(p.almox && p.almox.criar) || !!(p.financeiro && p.financeiro.criar) || !!(p.compras && p.compras.criar)
    || !!(p.cozinha && p.cozinha.criar);
  return { uid: String(eu.uid), pode };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") return resp(200, { ok: true, pronto: !!CHAVE_IA });   // só acorda a função
  if (req.method !== "POST") return falha(405, "metodo", "Use POST.");
  const t0 = Date.now();
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/.test(auth)) return falha(401, "sessao", "Entre no sistema de novo.");
  // a conferência do acesso corre junto com a chegada das fotos (antes era uma depois da outra)
  const acesso = quem(auth).then((v) => ({ v }), () => ({ falhou: true as const }));
  const chegada = req.json().then((v) => ({ v }), () => ({ falhou: true as const }));
  const a = await acesso;
  if ("falhou" in a) return falha(503, "servidor", "O servidor não confirmou o seu acesso agora. Tente de novo.");
  const eu = a.v;
  if (!eu) return falha(401, "sessao", "Sua sessão terminou. Entre de novo no sistema.");
  if (!eu.pode) return falha(403, "permissao", "Seu acesso não permite lançar no Almoxarifado, na Cozinha, no Financeiro nem no Combustível.");
  if (!CHAVE_IA) {
    return falha(503, "sem_chave", "A leitura por IA ainda não foi ativada no servidor: falta guardar a chave da API do Claude (ANTHROPIC_API_KEY) nos segredos das funções do Supabase. Avise o administrador.");
  }

  const c = await chegada;
  if ("falhou" in c) return falha(400, "pedido", "Pedido inválido.");
  const corpo: { prompt?: unknown; paginas?: unknown; fluxo?: unknown } = c.v && typeof c.v === "object" ? c.v : {};
  const prompt = typeof corpo.prompt === "string" ? corpo.prompt : "";
  const paginas = Array.isArray(corpo.paginas) ? corpo.paginas : [];
  if (!prompt || prompt.length > MAX_PROMPT) return falha(400, "pedido", "Pedido de leitura inválido.");
  if (paginas.length > MAX_PAGINAS) return falha(413, "grande", `No máximo ${MAX_PAGINAS} imagens por leitura.`);
  let total = 0;
  const imagens: Anthropic.ImageBlockParam[] = [];
  for (const p of paginas) {
    const tipo = p && typeof p === "object" ? (p as { tipo?: unknown }).tipo : "";
    const dados = p && typeof p === "object" ? (p as { dados?: unknown }).dados : "";
    if ((tipo !== "image/jpeg" && tipo !== "image/png") || typeof dados !== "string" || !/^[A-Za-z0-9+/]+=*$/.test(dados)) {
      return falha(400, "pagina", "Uma das páginas não é JPG ou PNG válido.");
    }
    if (dados.length > MAX_BYTES_PAGINA) return falha(413, "grande", "Uma das páginas é grande demais.");
    total += dados.length;
    imagens.push({ type: "image", source: { type: "base64", media_type: tipo, data: dados } });
  }
  if (total > MAX_BYTES_TOTAL) return falha(413, "grande", "Documento grande demais para uma leitura. Envie menos páginas.");
  if (!imagens.length && !/TEXTO EXTRAÍDO DO PDF/.test(prompt)) return falha(400, "pedido", "Nenhuma página para ler.");

  const cliente = new Anthropic({ apiKey: CHAVE_IA, maxRetries: 2, timeout: 280_000 });
  const tChegou = Date.now();
  let fluxoIA: { abort: () => void } | null = null;

  /** pede a leitura; aoTexto recebe cada pedaço que a IA escreve. Devolve [status, corpo]. */
  const ler = async (aoTexto?: (d: string) => void): Promise<[number, Record<string, unknown>]> => {
    const e2 = (status: number, erro: string, mensagem: string): [number, Record<string, unknown>] => [status, { erro, mensagem }];
    try {
      // recusa de segurança: o próprio serviço tenta de novo com o modelo indicado (fallbacks "default")
      const fl = cliente.beta.messages.stream({
        model: MODELO,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        // deno-lint-ignore no-explicit-any
        ...({ fallbacks: "default" } as any),
        // deno-lint-ignore no-explicit-any
        output_config: { effort: ESFORCO as any },
        messages: [{ role: "user", content: [...imagens, { type: "text", text: prompt }] }],
      });
      fluxoIA = fl;
      let tPrimeiro = 0;
      fl.on("text", (d: string) => { if (!tPrimeiro) tPrimeiro = Date.now(); if (aoTexto && d) aoTexto(d); });
      const msg = await fl.finalMessage();
      if (msg.stop_reason === "refusal") return e2(422, "recusado", "A IA não leu esta imagem. Confira se é o documento ou a folha certa e tire a foto de novo.");
      const texto = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
      if (msg.stop_reason === "max_tokens") return e2(422, "cortado", "A leitura veio incompleta (documento grande demais de uma vez). Envie menos páginas.");
      if (!texto.trim()) return e2(502, "vazio", "A IA não devolveu a leitura. Tente de novo.");
      console.log(JSON.stringify({ evento: "leitura", uid: eu.uid, paginas: imagens.length, modelo: msg.model, esforco: ESFORCO, fluxo: !!aoTexto,
        entrada: msg.usage?.input_tokens, saida: msg.usage?.output_tokens, letras: texto.length,
        ms_chegada: tChegou - t0, ms_primeira_letra: tPrimeiro ? tPrimeiro - tChegou : null, ms_ia: Date.now() - tChegou }));
      return [200, { ok: true, texto, modelo: msg.model }];
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) return e2(499, "cancelado", "Leitura cancelada.");
      // V247 (15/12/2026): o que a Anthropic respondeu fica no log (status, tipo e texto do erro; nunca a chave),
      // para a causa de uma falha aparecer sem adivinhação. Antes, chave recusada e pedido recusado não deixavam rastro.
      const ee = e as { status?: number; message?: string; error?: { error?: { type?: string; message?: string } } };
      const detalhe = String(ee?.error?.error?.message ?? ee?.message ?? "").replace(/sk-ant-\S+/g, "sk-ant-…").slice(0, 300);
      console.error(JSON.stringify({ evento: "ia_erro", uid: eu.uid, status: ee?.status ?? null, tipo: ee?.error?.error?.type ?? null, detalhe, modelo: MODELO }));
      if (e instanceof Anthropic.RateLimitError) return e2(429, "rate_limited", "Muitas leituras seguidas. Espere um minuto e tente de novo.");
      if (e instanceof Anthropic.AuthenticationError) return e2(503, "sem_chave", "A chave da API do Claude guardada no servidor não foi aceita (chave inválida, apagada ou desativada). Avise o administrador.");
      if (e instanceof Anthropic.PermissionDeniedError) return e2(503, "sem_permissao_ia", "A conta da API do Claude não tem permissão para esta leitura (chave sem acesso ao modelo ou conta bloqueada). Avise o administrador.");
      if (e instanceof Anthropic.NotFoundError) return e2(503, "modelo_ia", "O modelo de IA configurado não foi encontrado ou não está liberado para a chave. Avise o administrador.");
      if (e instanceof Anthropic.BadRequestError) {
        if (/credit balance|billing|spend limit|usage limit|purchase credits/i.test(detalhe)) return e2(503, "sem_saldo", "A conta da API do Claude está sem saldo ou bateu o limite de gasto. Avise o administrador para recarregar em Console > Billing.");
        return e2(400, "pedido", "A IA recusou o pedido: " + detalhe.slice(0, 200));
      }
      if (e instanceof Anthropic.APIConnectionError) return e2(503, "servidor", "O serviço de IA não respondeu. Tente de novo em instantes.");
      console.error("leitura falhou", e);
      return e2(502, "servidor", "O serviço de IA respondeu com erro. Tente de novo em instantes.");
    }
  };
  const parar = () => { try { fluxoIA?.abort(); } catch { /* já terminou */ } };

  if (corpo.fluxo !== true) { const [st, r] = await ler(); return resp(st, r); }

  // resposta aos poucos: uma linha JSON por vez
  const cod = new TextEncoder();
  const saida = new ReadableStream<Uint8Array>({
    async start(ctl) {
      let aberto = true;
      const manda = (o: unknown) => { if (!aberto) return; try { ctl.enqueue(cod.encode(JSON.stringify(o) + "\n")); } catch { aberto = false; } };
      manda({ t: "inicio" });
      let junta = "", ultimo = 0;
      const solta = () => { if (junta) { manda({ t: "texto", d: junta }); junta = ""; ultimo = Date.now(); } };
      const pulso = setInterval(() => manda({ t: "pulso" }), 8000);
      try {
        const [st, r] = await ler((d) => { junta += d; if (Date.now() - ultimo > 250) solta(); });
        solta();
        manda(st === 200 ? { t: "fim", ...r } : { t: "erro", status: st, ...r });
      } finally { clearInterval(pulso); aberto = false; try { ctl.close(); } catch { /* já fechado */ } }
    },
    cancel() { parar(); },   // a pessoa cancelou ou fechou a tela: interrompe o pedido à IA
  });
  return new Response(saida, { status: 200, headers: { ...CORS, "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
});
