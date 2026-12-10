// JB Gestão · link de teste do app do motorista (entra sem digitar senha) — V191, 07/12/2026
// Função separada do jb-auth de propósito: se algo der errado aqui, o login de todo mundo continua igual.
// Publicar SEM conferência de token (verify_jwt = false): quem abre o link ainda não tem sessão.
// O que protege é o código secreto do link (64 letras/números, guardado só como hash), o prazo e a conta:
// o banco recusa conta de administrador, inativa ou bloqueada (ver supabase/migrations/20261207180000_*).
//
// Ações (POST /functions/v1/jb-teste/<ação>):
//   entrar   {codigo}   público: confere o link e abre a sessão do motorista, no mesmo formato do login normal
//   ping                acorda a função
//
// Quem cria e desliga os links é o administrador, direto no banco (jb_srv_teste_criar / jb_srv_teste_revogar).
// Nenhum segredo fica neste arquivo.
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CHAVE_PUBLICA = Deno.env.get("SUPABASE_ANON_KEY")!;
const ORIGENS = (Deno.env.get("JB_ORIGENS") || "*").split(",").map((s) => s.trim()).filter(Boolean);

const admin = createClient(SB_URL, CHAVE_SERVICO, { auth: { persistSession: false, autoRefreshToken: false } });
const publico = () => createClient(SB_URL, CHAVE_PUBLICA, { auth: { persistSession: false, autoRefreshToken: false } });

function cors(req: Request) {
  const origem = req.headers.get("origin") || "";
  const permitida = ORIGENS.includes("*") ? "*" : (ORIGENS.includes(origem) ? origem : ORIGENS[0] || "");
  return {
    "Access-Control-Allow-Origin": permitida,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "7200",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
}
const ip = (req: Request) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
const navegador = (req: Request) => (req.headers.get("user-agent") || "").slice(0, 300);
class Falha extends Error { constructor(public status: number, public codigo: string, msg: string) { super(msg); } }
const falha = (status: number, codigo: string, msg: string) => new Falha(status, codigo, msg);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v : "").slice(0, max);
const CODIGO_RE = /^[A-Za-z0-9_-]{20,100}$/;

async function sha256Hex(txt: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const MSG_LINK = "Este link de teste não vale mais. Entre com usuário e senha ou peça um link novo.";

// abre a sessão do motorista sem senha: gera o link interno de entrada (não manda e-mail nenhum) e troca na hora
async function abrirSessao(email: string) {
  let ultimo = "";
  for (const tipo of ["magiclink", "email"] as const) {
    const { data: g, error: e1 } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const th = g?.properties?.hashed_token;
    if (e1 || !th) { ultimo = e1?.message || "sem código"; continue; }
    const { data: s, error: e2 } = await publico().auth.verifyOtp({ type: tipo, token_hash: th });
    if (!e2 && s?.session) return s.session;
    ultimo = e2?.message || "sem sessão";
  }
  console.error("jb-teste: não abriu a sessão:", ultimo);
  throw falha(500, "servidor", "Não foi possível abrir o modo teste agora.");
}

async function entrar(req: Request, b: Record<string, unknown>) {
  const codigo = str(b.codigo, 100);
  if (!CODIGO_RE.test(codigo)) throw falha(403, "link", MSG_LINK);
  const { data: r, error } = await admin.rpc("jb_srv_teste_usar", { p_hash: await sha256Hex(codigo), p_ip: ip(req) });
  if (error) { console.error("jb-teste usar", error.message); throw falha(500, "servidor", "Não foi possível entrar agora."); }
  if (!r?.ok) throw falha(403, "link", MSG_LINK);   // a mesma resposta para qualquer motivo: o motivo fica só no registro
  const sess = await abrirSessao(String(r.email));
  const claims = JSON.parse(atob(sess.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  const { data: ok, error: e3 } = await admin.rpc("jb_srv_login_ok", {
    p_user: r.user_id, p_sessao: String(claims.session_id), p_ip: ip(req), p_navegador: navegador(req) });
  if (e3) { await admin.auth.admin.signOut(sess.access_token).catch(() => {}); throw falha(403, "indisponivel", "Conta indisponível."); }
  return {
    access_token: sess.access_token, refresh_token: sess.refresh_token, expires_at: sess.expires_at,
    usuario: ok.usuario, nome: ok.nome, trocarSenha: false, teste: true,
  };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ erro: "metodo" }), { status: 405, headers: h });
  try {
    const acao = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
    let corpo: Record<string, unknown> = {};
    try { corpo = await req.json(); } catch { corpo = {}; }
    const r = acao === "entrar" ? await entrar(req, corpo) : acao === "ping" ? { ok: true } : null;
    if (r === null) return new Response(JSON.stringify({ erro: "acao" }), { status: 404, headers: h });
    return new Response(JSON.stringify(r), { headers: h });
  } catch (e) {
    if (e instanceof Falha) return new Response(JSON.stringify({ erro: e.codigo, mensagem: e.message }), { status: e.status, headers: h });
    console.error("jb-teste", e);
    return new Response(JSON.stringify({ erro: "servidor", mensagem: "Falha inesperada no servidor." }), { status: 500, headers: h });
  }
});
