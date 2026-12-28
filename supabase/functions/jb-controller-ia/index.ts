// =====================================================================
// JB ERP · Controller Virtual (chat da Controladoria, V347)
//
// Usada pela versão da nuvem (nuvem/jb-nuvem.js → controller.perguntar).
// Dentro do Claude o programa fala direto com o Claude da conta de quem usa.
// Recebe as regras, a conversa e a lista de consultas; devolve o texto da IA
// ou o PEDIDO de consulta. Quem roda a consulta é o programa, no aparelho da
// pessoa, com os dados que ela já pode ver: esta função NÃO lê nem grava dado
// nenhum do sistema e não guarda a conversa.
//
// · A chave da API fica no cofre de segredos das funções (ANTHROPIC_API_KEY),
//   a mesma da leitura por foto e dos contratos. Nunca vai para o navegador.
// · Só atende sessão válida do JB com permissão de ler a Controladoria (ou
//   administrador): a mesma regra que abre o setor.
//
// Corpo: {sistema, mensagens: [{role, content: string | blocos}], ferramentas: [{name, description, input_schema}],
//         encerrar?: true (última volta: responde sem pedir consulta), fluxo?: true}
// Resposta: {ok, texto, conteudo: blocos, parada, modelo, uso} ou {erro, mensagem}. Com "fluxo": linhas JSON {t:"inicio"|"texto"|"pulso"|"fim"|"erro"}.
// Opcionais: JB_CTL_MODELO (padrão claude-sonnet-5-6), JB_CTL_ESFORCO (low, medium ou high; padrão medium)
// =====================================================================
import Anthropic from "npm:@anthropic-ai/sdk";

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
/* todas as chaves do Claude guardadas nos segredos (a do nome certo primeiro); se uma for recusada, tenta a seguinte */
const limpaChave = (v: string) => (v || "").trim().replace(/^["'`]+|["'`]+$/g, "").replace(/\s+/g, "");
const CHAVES: string[] = (() => {
  const amb = Deno.env.toObject(), lista: string[] = [];
  const poe = (v: string) => { const c = limpaChave(v); if (/^sk-ant-\S+$/.test(c) && !lista.includes(c)) lista.push(c); };
  poe(Deno.env.get("ANTHROPIC_API_KEY") ?? "");
  for (const n of Object.keys(amb).sort()) poe(amb[n]);
  return lista;
})();
const MODELO = Deno.env.get("JB_CTL_MODELO") || "claude-sonnet-5-6";
const ESFORCO = ["low", "medium", "high"].includes(Deno.env.get("JB_CTL_ESFORCO") ?? "") ? Deno.env.get("JB_CTL_ESFORCO")! : "medium";
const MARCA = "Controller Virtual do JB ERP";   // o pedido precisa ser o do programa
const MAX_MENSAGENS = 60, MAX_LETRAS = 700_000, MAX_SISTEMA = 30_000;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};
const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "content-type": "application/json" } });
const falha = (status: number, erro: string, mensagem: string) => resp(status, { erro, mensagem });

/** confere a sessão do JB (mesma regra do resto do sistema) e a permissão de ler a Controladoria */
async function quem(auth: string) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/jb_eu`, {
    method: "POST", headers: { apikey: SB_ANON, authorization: auth, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return null;
  const eu = await r.json().catch(() => null);
  if (!eu || !eu.uid) return null;
  const p = eu.permissoes || {};
  return { uid: String(eu.uid), pode: !!eu.admin || !!(p.controladoria && p.controladoria.ler) };
}

const BLOCOS: Record<string, string[]> = { user: ["text", "tool_result"], assistant: ["text", "tool_use", "thinking", "redacted_thinking"] };
// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;
function lerPedido(c: Obj): { erro: string } | { sistema: string; mensagens: Obj[]; ferramentas: Obj[]; encerrar: boolean } {
  const sistema = typeof c.sistema === "string" ? c.sistema : "";
  if (!sistema.includes(MARCA) || sistema.length > MAX_SISTEMA) return { erro: "Pedido inválido." };
  const ms = Array.isArray(c.mensagens) ? c.mensagens : [];
  if (!ms.length || ms.length > MAX_MENSAGENS || ms.length % 2 === 0) return { erro: "Conversa inválida." };
  for (let i = 0; i < ms.length; i++) {
    const papel = i % 2 === 0 ? "user" : "assistant", m = ms[i];
    if (!m || m.role !== papel) return { erro: "Conversa fora de ordem." };
    if (typeof m.content === "string") { if (!m.content.trim()) return { erro: "Mensagem vazia." }; continue; }
    if (!Array.isArray(m.content) || !m.content.length || m.content.some((b: Obj) => !b || !BLOCOS[papel].includes(b.type))) return { erro: "Conteúdo inválido." };
  }
  if (JSON.stringify(ms).length > MAX_LETRAS) return { erro: "grande" };
  const fs = Array.isArray(c.ferramentas) ? c.ferramentas : [];
  if (!fs.length || fs.length > 16 || fs.some((f: Obj) => !f || !/^[a-z_]{3,40}$/.test(f.name) || typeof f.description !== "string" || f.description.length > 3000 || typeof f.input_schema !== "object")) return { erro: "Consultas inválidas." };
  return { sistema, mensagens: ms.map((m: Obj) => ({ role: m.role, content: m.content })), encerrar: c.encerrar === true,
    ferramentas: fs.map((f: Obj) => ({ name: f.name, description: f.description, input_schema: f.input_schema })) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") return resp(200, { ok: true, pronto: !!CHAVES.length });
  if (req.method !== "POST") return falha(405, "metodo", "Use POST.");
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/.test(auth)) return falha(401, "sessao", "Entre no sistema de novo.");
  let eu: { uid: string; pode: boolean } | null;
  try { eu = await quem(auth); } catch { return falha(503, "servidor", "O servidor não confirmou o seu acesso agora. Tente de novo."); }
  if (!eu) return falha(401, "sessao", "Sua sessão terminou. Entre de novo no sistema.");
  if (!eu.pode) return falha(403, "permissao", "Seu acesso não inclui a Controladoria.");
  if (!CHAVES.length) return falha(503, "sem_chave", "A IA ainda não foi ativada no servidor: falta guardar a chave da API do Claude (ANTHROPIC_API_KEY) nos segredos das funções do Supabase. Avise o administrador.");
  const corpo: Obj = await req.json().catch(() => ({}));
  const P = lerPedido(corpo && typeof corpo === "object" ? corpo : {});
  if ("erro" in P) return P.erro === "grande" ? falha(413, "grande", "A conversa ficou longa demais. Comece uma nova conversa.") : falha(400, "pedido", P.erro);

  /* cache do que se repete a cada volta (consultas, regras e o começo da conversa): mais rápido e mais barato */
  const cache = { cache_control: { type: "ephemeral" as const } };
  const ult = P.mensagens[P.mensagens.length - 1];
  const blocos: Obj[] = typeof ult.content === "string" ? [{ type: "text", text: ult.content }] : ult.content.map((b: Obj) => ({ ...b }));
  blocos[blocos.length - 1] = { ...blocos[blocos.length - 1], ...cache };
  const mensagens = [...P.mensagens.slice(0, -1), { role: "user", content: blocos }];

  const t0 = Date.now();
  let fluxoIA: { abort: () => void } | null = null;
  const responder = async (aoTexto?: (d: string) => void): Promise<[number, Obj]> => {
    const e2 = (status: number, erro: string, mensagem: string): [number, Obj] => [status, { erro, mensagem }];
    for (let k = 0; k < CHAVES.length; k++) {
      const cliente = new Anthropic({ apiKey: CHAVES[k], maxRetries: 2, timeout: 280_000 });
      try {
        // deno-lint-ignore no-explicit-any
        const pedido: any = { model: MODELO, max_tokens: 16000, system: [{ type: "text", text: P.sistema, ...cache }], tools: P.ferramentas, messages: mensagens, output_config: { effort: ESFORCO } };
        if (P.encerrar) pedido.tool_choice = { type: "none" };
        const fl = cliente.messages.stream(pedido);
        fluxoIA = fl;
        fl.on("text", (d: string) => { if (aoTexto && d) aoTexto(d); });
        const msg = await fl.finalMessage();
        const texto = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
        const uso = { entrada: msg.usage?.input_tokens ?? 0, saida: msg.usage?.output_tokens ?? 0, cache: msg.usage?.cache_read_input_tokens ?? 0, cache_novo: msg.usage?.cache_creation_input_tokens ?? 0 };
        console.log(JSON.stringify({ evento: "controller", uid: eu!.uid, modelo: msg.model, parada: msg.stop_reason, mensagens: mensagens.length, ...uso, ms: Date.now() - t0 }));
        if (msg.stop_reason === "refusal") return e2(422, "refused", "A IA não respondeu a essa pergunta. Tente perguntar de outro jeito.");
        if (msg.stop_reason !== "tool_use" && !texto.trim()) return e2(502, "empty_completion", "A IA não devolveu resposta. Tente de novo.");
        return [200, { ok: true, texto, conteudo: msg.content, parada: msg.stop_reason, modelo: msg.model, uso }];
      } catch (e) {
        if (e instanceof Anthropic.APIUserAbortError) return e2(499, "cancelado", "Pedido cancelado.");
        const ee = e as { status?: number; message?: string; error?: { error?: { type?: string; message?: string } } };
        const detalhe = String(ee?.error?.error?.message ?? ee?.message ?? "").replace(/sk-ant-\S+/g, "sk-ant-…").slice(0, 300);
        console.error(JSON.stringify({ evento: "ia_erro", funcao: "controller", uid: eu!.uid, status: ee?.status ?? null, tipo: ee?.error?.error?.type ?? null, detalhe, modelo: MODELO }));
        if (e instanceof Anthropic.AuthenticationError) { if (k < CHAVES.length - 1) continue; return e2(503, "sem_chave", "A chave da API do Claude guardada no servidor não foi aceita (inválida, apagada ou desativada). Avise o administrador."); }
        if (e instanceof Anthropic.RateLimitError) return e2(429, "rate_limited", "Muitas perguntas seguidas. Espere um minuto e tente de novo.");
        if (/credit balance|billing|spend limit|usage limit|purchase credits/i.test(detalhe)) return e2(503, "sem_saldo", "A conta da API do Claude está sem saldo ou bateu o limite de gasto. O administrador recarrega em Console do Claude, Billing.");
        if (e instanceof Anthropic.PermissionDeniedError) return e2(503, "sem_permissao_ia", "A conta da API do Claude não tem permissão para esta análise. Avise o administrador.");
        if (e instanceof Anthropic.NotFoundError) return e2(503, "modelo_ia", "O modelo de IA configurado não está liberado para a chave. Avise o administrador.");
        if (e instanceof Anthropic.BadRequestError) return e2(400, "pedido", "A IA recusou o pedido: " + detalhe.slice(0, 200));
        if (e instanceof Anthropic.APIConnectionError) return e2(503, "servidor", "O serviço de IA não respondeu. Tente de novo em instantes.");
        return e2(502, "servidor", "O serviço de IA respondeu com erro. Tente de novo em instantes.");
      }
    }
    return e2(503, "sem_chave", "A chave da API do Claude guardada no servidor não foi aceita. Avise o administrador.");
  };
  if (corpo.fluxo !== true) { const [st, r] = await responder(); return resp(st, r); }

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
        const [st, r] = await responder((d) => { junta += d; if (Date.now() - ultimo > 200) solta(); });
        solta();
        manda(st === 200 ? { t: "fim", ...r } : { t: "erro", status: st, ...r });
      } finally { clearInterval(pulso); aberto = false; try { ctl.close(); } catch { /* já fechado */ } }
    },
    cancel() { try { fluxoIA?.abort(); } catch { /* já terminou */ } },
  });
  return new Response(saida, { status: 200, headers: { ...CORS, "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
});
