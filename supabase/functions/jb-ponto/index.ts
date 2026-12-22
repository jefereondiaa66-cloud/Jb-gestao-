// JB Ponto · guarda a foto da marcação (V290, 22/12/2026)
// Publicar SEM conferência de token (verify_jwt = false): o celular do ponto não tem sessão. O que protege é o código
// secreto do aparelho (64 letras/números), conferido no banco por jb_srv_pt_foto. Só recebe JPEG pequeno e só guarda:
// não lê, não lista e não apaga nada. Nenhum segredo fica neste arquivo.
//   POST /functions/v1/jb-ponto/foto   corpo: a imagem; cabeçalho x-jb-aparelho: código do aparelho
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const H = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-jb-aparelho, apikey, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "7200",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: H });
const MAX = 200 * 1024;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST" || !new URL(req.url).pathname.endsWith("/foto")) return resp(404, { erro: "acao" });
  const codigo = req.headers.get("x-jb-aparelho") || "";
  if (!/^[0-9a-f]{64}$/.test(codigo)) return resp(401, { erro: "aparelho" });
  if (Number(req.headers.get("content-length") || 0) > MAX) return resp(413, { erro: "tamanho" });
  const { data: dono, error } = await admin.rpc("jb_srv_pt_foto", { p_codigo: codigo });
  if (error || !dono) return resp(401, { erro: "aparelho" });
  const b = new Uint8Array(await req.arrayBuffer());
  if (b.length < 200 || b.length > MAX || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return resp(400, { erro: "imagem" });
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((x) => x.toString(16).padStart(2, "0")).join("");
  const r = await admin.storage.from("anexos").upload(id, b, { contentType: "image/jpeg", upsert: false });
  if (r.error) { console.error("jb-ponto", r.error.message); return resp(500, { erro: "servidor" }); }
  return resp(200, { id, sizeBytes: b.length, contentType: "image/jpeg" });
});
