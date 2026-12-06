import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const DIA_KEYS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const TZ = "America/Sao_Paulo";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toInt(d: Date) {
  return Number(`${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`);
}

// Segunda-feira da semana alvo (no horário de Brasília).
// Sábado e domingo: pega a semana que começa na próxima segunda.
// De segunda a sexta: pega a semana atual.
function defaultMonday(): Date {
  const ymd = new Date().toLocaleDateString("en-CA", { timeZone: TZ }); // AAAA-MM-DD
  const [y, m, d] = ymd.split("-").map(Number);
  const today = new Date(Date.UTC(y, m - 1, d));
  const wd = today.getUTCDay(); // 0 = domingo, 6 = sábado
  const diff = wd === 0 ? 1 : wd === 6 ? 2 : 1 - wd;
  today.setUTCDate(today.getUTCDate() + diff);
  return today;
}

function parseStart(s: string | null): Date | null {
  if (!s || !/^\d{8}$/.test(s)) return null;
  return new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8))));
}

type Treino = { dateInt: number; title: string; description: string; publicado: boolean };

async function fetchWorkouts(
  apiKey: string,
  from: number,
  to: number,
  trackId: string | null,
  incluirRascunho: boolean
) {
  const out: Treino[] = [];
  let url: string | null =
    `https://api.sugarwod.com/v2/workouts?dates=${from}-${to}` +
    (trackId ? `&track_id=${encodeURIComponent(trackId)}` : "") +
    `&page[limit]=100`;
  let guard = 0;

  while (url && guard < 10) {
    guard++;
    const res: Response = await fetch(url, { headers: { Authorization: apiKey }, cache: "no-store" });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`SugarWOD respondeu ${res.status}: ${txt.slice(0, 300)}`);
    }
    const json: any = await res.json();
    const items: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
    if (items.length === 0) break;

    for (const it of items) {
      const a = it?.attributes ? it.attributes : it;
      const dateInt = Number(a?.scheduled_date_int);
      if (!dateInt) continue;
      const publicado = a?.is_published !== false;
      if (!publicado && !incluirRascunho) continue;
      out.push({
        dateInt,
        title: String(a?.title || "").trim(),
        description: String(a?.description || "").trim(),
        publicado,
      });
    }

    const next: string | null = json?.links?.next || json?.next || null;
    url = next && next !== url ? next : null;
  }
  return out;
}

export async function GET(req: Request) {
  const u = new URL(req.url);

  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const okCron = !!secret && auth === `Bearer ${secret}`;
  const okManual = !!secret && u.searchParams.get("key") === secret;
  if (!okCron && !okManual) {
    return NextResponse.json({ ok: false, erro: "Não autorizado." }, { status: 401 });
  }

  const apiKey = process.env.SUGARWOD_API_KEY;
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKey || !supaUrl || !serviceKey) {
    return NextResponse.json(
      { ok: false, erro: "Faltam variáveis: SUGARWOD_API_KEY, NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY." },
      { status: 500 }
    );
  }

  const dry = u.searchParams.get("dry") === "1";
  // Por padrão inclui rascunhos. Para pegar só os publicados: &rascunho=0
  const incluirRascunho = u.searchParams.get("rascunho") !== "0";
  const trackId = u.searchParams.get("track") || process.env.SUGARWOD_TRACK_ID || null;
  const monday = parseStart(u.searchParams.get("start")) || defaultMonday();

  const dias: { key: string; dateInt: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime());
    d.setUTCDate(d.getUTCDate() + i);
    dias.push({ key: DIA_KEYS[i], dateInt: toInt(d) });
  }

  try {
    const workouts = await fetchWorkouts(apiKey, dias[0].dateInt, dias[6].dateInt, trackId, incluirRascunho);

    const textoPorDia: Record<string, string> = {};
    for (const dia of dias) {
      const doDia = workouts.filter((w) => w.dateInt === dia.dateInt);
      textoPorDia[dia.key] = doDia
        .map((w) => [w.title, w.description].filter(Boolean).join("\n\n"))
        .filter(Boolean)
        .join("\n\n————————\n\n");
    }

    if (dry) {
      return NextResponse.json({
        ok: true,
        simulacao: true,
        semana: `${dias[0].dateInt} a ${dias[6].dateInt}`,
        incluiRascunho: incluirRascunho,
        treinosEncontrados: workouts.length,
        resumo: workouts.map((w) => ({ data: w.dateInt, titulo: w.title, publicado: w.publicado })),
        textoPorDia,
      });
    }

    if (workouts.length === 0) {
      return NextResponse.json({
        ok: true,
        aviso: "Nenhum treino encontrado na SugarWOD pra essa semana. Nada foi alterado.",
        semana: `${dias[0].dateInt} a ${dias[6].dateInt}`,
      });
    }

    const admin = createClient(supaUrl, serviceKey, { auth: { persistSession: false } });

    const { data: athletes, error: e1 } = await admin.from("athletes").select("id");
    if (e1) throw e1;
    const ids = (athletes || []).map((a: any) => a.id as string);

    const { data: existentes, error: e2 } = await admin
      .from("rcp_extras")
      .select("id, athlete_id, dia")
      .in("dia", DIA_KEYS);
    if (e2) throw e2;

    const jaTem = new Map<string, string>();
    (existentes || []).forEach((x: any) => jaTem.set(`${x.athlete_id}|${x.dia}`, x.id as string));

    const jobs: PromiseLike<any>[] = [];
    for (const athleteId of ids) {
      for (const dia of dias) {
        const texto = textoPorDia[dia.key];
        const rowId = jaTem.get(`${athleteId}|${dia.key}`);
        if (rowId) {
          jobs.push(admin.from("rcp_extras").update({ crossfit_texto: texto }).eq("id", rowId));
        } else if (texto) {
          jobs.push(admin.from("rcp_extras").insert({ athlete_id: athleteId, dia: dia.key, crossfit_texto: texto }));
        }
      }
    }
    const results = await Promise.all(jobs);
    const falhas = results.filter((r: any) => r && r.error).length;

    return NextResponse.json({
      ok: falhas === 0,
      semana: `${dias[0].dateInt} a ${dias[6].dateInt}`,
      treinosEncontrados: workouts.length,
      alunosAtualizados: ids.length,
      falhas,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || String(e) }, { status: 500 });
  }
}
