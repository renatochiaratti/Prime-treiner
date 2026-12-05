"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { supabase } from "@/lib/supabaseClient";

type TestKey = "run5k" | "fran" | "cindy" | "cf_total" | "grace" | "annie";
type Kind = "tempo" | "rounds" | "total";

const TESTS: { key: TestKey; nome: string; desc: string; kind: Kind }[] = [
  { key: "run5k", nome: "5 km Run", desc: "5 km no menor tempo possível", kind: "tempo" },
  { key: "fran", nome: "Fran", desc: "21-15-9 · Thruster + Pull-up (Rx 43/30 kg)", kind: "tempo" },
  { key: "cindy", nome: "Cindy", desc: "AMRAP 20 min · 5 Pull-ups, 10 Push-ups, 15 Air Squats", kind: "rounds" },
  { key: "cf_total", nome: "CrossFit Total", desc: "Soma do melhor Back Squat + Shoulder Press + Deadlift", kind: "total" },
  { key: "grace", nome: "Grace", desc: "30 Clean & Jerk for time (Rx 60/43 kg)", kind: "tempo" },
  { key: "annie", nome: "Annie", desc: "50-40-30-20-10 · Double Unders + Sit-ups", kind: "tempo" },
];

type Row = {
  id: string;
  teste: TestKey;
  data: string;
  tempo_seg: number | null;
  rounds: number | null;
  reps: number | null;
  bs_kg: number | null;
  sp_kg: number | null;
  dl_kg: number | null;
  rx: boolean;
  obs: string | null;
  created_at?: string;
};

const GOLD = "#d4af37";
const GREEN = "#22c55e";
const RED = "#ef4444";
const YELLOW = "#eab308";
const GRAY = "#9a9a9f";

const fieldStyle: CSSProperties = {
  background: "#17181b",
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: 8,
  color: "#f2f2f0",
  padding: "6px 8px",
  fontSize: 13.5,
  minWidth: 0,
  width: "100%",
};

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 10,
  textTransform: "uppercase",
  fontWeight: 800,
  color: "#6c6c72",
  marginBottom: 4,
};

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function fmtNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

function fmtData(d: string): string {
  const [y, m, dd] = d.split("-");
  return `${dd}/${m}/${y.slice(2)}`;
}

function fmtTempo(total: number): string {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// aceita "mm:ss" ou "h:mm:ss"
function parseTempo(t: string): number | null {
  const txt = t.trim();
  if (!txt) return null;
  const parts = txt.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((p) => /^\d+$/.test(p.trim()))) return null;
  const nums = parts.map((p) => Number(p.trim()));
  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

function toNum(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}

// Cindy: cada round completo = 5 + 10 + 15 = 30 repetições
function score(kind: Kind, r: Row): number | null {
  if (kind === "tempo") return r.tempo_seg;
  if (kind === "rounds") return r.rounds == null ? null : r.rounds * 30 + (r.reps ?? 0);
  if (r.bs_kg != null && r.sp_kg != null && r.dl_kg != null) return r.bs_kg + r.sp_kg + r.dl_kg;
  return null;
}

function fmtScore(kind: Kind, r: Row): string {
  const s = score(kind, r);
  if (s == null) return "—";
  if (kind === "tempo") return fmtTempo(s);
  if (kind === "rounds") return `${r.rounds}${r.reps ? ` + ${r.reps}` : ""} rounds`;
  return `${fmtNum(s)} kg`;
}

function deltaInfo(kind: Kind, diff: number): { text: string; color: string } {
  if (kind === "tempo") {
    if (diff === 0) return { text: "= igual", color: YELLOW };
    return diff < 0
      ? { text: `▼ −${fmtTempo(Math.abs(diff))}`, color: GREEN }
      : { text: `▲ +${fmtTempo(diff)}`, color: RED };
  }
  const unit = kind === "rounds" ? "reps" : "kg";
  if (Math.abs(diff) < 0.05) return { text: "= igual", color: YELLOW };
  return diff > 0
    ? { text: `▲ +${fmtNum(diff)} ${unit}`, color: GREEN }
    : { text: `▼ −${fmtNum(Math.abs(diff))} ${unit}`, color: RED };
}

function cmpRow(a: Row, b: Row): number {
  if (a.data === b.data) return (a.created_at || "").localeCompare(b.created_at || "");
  return a.data.localeCompare(b.data);
}

function mapRow(r: Record<string, unknown>): Row {
  return {
    id: String(r.id),
    teste: r.teste as TestKey,
    data: String(r.data),
    tempo_seg: toNum(r.tempo_seg),
    rounds: toNum(r.rounds),
    reps: toNum(r.reps),
    bs_kg: toNum(r.bs_kg),
    sp_kg: toNum(r.sp_kg),
    dl_kg: toNum(r.dl_kg),
    rx: r.rx === false ? false : true,
    obs: (r.obs as string | null) ?? null,
    created_at: r.created_at as string | undefined,
  };
}

function ResultForm({
  kind,
  onSave,
  onCancel,
}: {
  kind: Kind;
  onSave: (payload: Record<string, unknown>) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [data, setData] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [tempo, setTempo] = useState("");
  const [rounds, setRounds] = useState("");
  const [reps, setReps] = useState("");
  const [bs, setBs] = useState("");
  const [sp, setSp] = useState("");
  const [dl, setDl] = useState("");
  const [rx, setRx] = useState(true);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [saving, setSaving] = useState(false);

  const totalPreview = useMemo(() => {
    const a = Number(bs.replace(",", "."));
    const b = Number(sp.replace(",", "."));
    const c = Number(dl.replace(",", "."));
    if (!bs.trim() || !sp.trim() || !dl.trim() || isNaN(a) || isNaN(b) || isNaN(c)) return null;
    return a + b + c;
  }, [bs, sp, dl]);

  function numeroInvalido(txt: string, decimal: boolean): number | null {
    const t = txt.trim().replace(",", ".");
    if (!t) return null;
    const n = Number(t);
    if (isNaN(n) || n < 0) return NaN;
    if (!decimal && !Number.isInteger(n)) return NaN;
    return n;
  }

  async function salvar() {
    setErro("");
    if (!data) {
      setErro("Escolha a data");
      return;
    }
    const payload: Record<string, unknown> = { data, rx, obs: obs.trim() || null };

    if (kind === "tempo") {
      const seg = parseTempo(tempo);
      if (seg == null || seg <= 0) {
        setErro("Tempo inválido. Use o formato mm:ss (ex.: 4:35)");
        return;
      }
      payload.tempo_seg = seg;
    } else if (kind === "rounds") {
      const r = numeroInvalido(rounds, false);
      const p = numeroInvalido(reps, false);
      if (r === null || Number.isNaN(r) || Number.isNaN(p)) {
        setErro("Informe os rounds completos (número inteiro)");
        return;
      }
      payload.rounds = r;
      payload.reps = p ?? 0;
    } else {
      const a = numeroInvalido(bs, true);
      const b = numeroInvalido(sp, true);
      const c = numeroInvalido(dl, true);
      if (a === null || b === null || c === null || Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c)) {
        setErro("Preencha as três cargas (Back Squat, Shoulder Press e Deadlift)");
        return;
      }
      payload.bs_kg = a;
      payload.sp_kg = b;
      payload.dl_kg = c;
    }

    setSaving(true);
    const e = await onSave(payload);
    setSaving(false);
    if (e) setErro(e);
  }

  return (
    <div className="rounded-xl p-3 mt-2" style={{ background: "#1f2024", border: "1px solid rgba(255,255,255,0.09)" }}>
      <div className="mb-2.5">
        <label style={labelStyle}>Data</label>
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={fieldStyle} />
      </div>

      {kind === "tempo" && (
        <div>
          <label style={labelStyle}>Tempo (mm:ss)</label>
          <input inputMode="numeric" placeholder="ex.: 4:35" value={tempo} onChange={(e) => setTempo(e.target.value)} style={fieldStyle} />
        </div>
      )}

      {kind === "rounds" && (
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <div>
            <label style={labelStyle}>Rounds completos</label>
            <input inputMode="numeric" value={rounds} onChange={(e) => setRounds(e.target.value)} style={fieldStyle} />
          </div>
          <div>
            <label style={labelStyle}>Reps do round extra</label>
            <input inputMode="numeric" placeholder="0" value={reps} onChange={(e) => setReps(e.target.value)} style={fieldStyle} />
          </div>
        </div>
      )}

      {kind === "total" && (
        <div>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <div>
              <label style={labelStyle}>Back Squat (kg)</label>
              <input inputMode="decimal" value={bs} onChange={(e) => setBs(e.target.value)} style={fieldStyle} />
            </div>
            <div>
              <label style={labelStyle}>Shoulder Press (kg)</label>
              <input inputMode="decimal" value={sp} onChange={(e) => setSp(e.target.value)} style={fieldStyle} />
            </div>
            <div>
              <label style={labelStyle}>Deadlift (kg)</label>
              <input inputMode="decimal" value={dl} onChange={(e) => setDl(e.target.value)} style={fieldStyle} />
            </div>
          </div>
          <div className="text-[12px] mt-2" style={{ color: GRAY }}>
            Total: <b style={{ color: "#f2f2f0" }}>{totalPreview != null ? `${fmtNum(totalPreview)} kg` : "—"}</b>
          </div>
        </div>
      )}

      <div className="flex gap-1.5 mt-2.5">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            onClick={() => setRx(v)}
            className="rounded-lg text-xs font-bold px-3 py-1.5"
            style={{
              background: rx === v ? "#f2f2f0" : "transparent",
              color: rx === v ? "#17181b" : GRAY,
              border: "1px solid rgba(255,255,255,0.16)",
            }}
          >
            {v ? "Rx" : "Scaled"}
          </button>
        ))}
      </div>

      <div className="mt-2.5">
        <label style={labelStyle}>Observação</label>
        <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="ex.: carga reduzida, calor forte" style={fieldStyle} />
      </div>

      {erro && <div className="text-[12px] mt-2" style={{ color: RED }}>{erro}</div>}

      <div className="flex gap-2 mt-3">
        <button onClick={salvar} disabled={saving} className="rounded-lg text-xs font-bold px-4" style={{ background: GOLD, color: "#17181b", minHeight: 34 }}>
          {saving ? "Salvando..." : "Salvar resultado"}
        </button>
        <button onClick={onCancel} className="rounded-lg text-xs font-bold px-3" style={{ border: "1px solid rgba(255,255,255,0.16)", color: GRAY }}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

export default function GppTestes({ athleteId, mode }: { athleteId: string; mode: "coach" | "athlete" }) {
  const isCoach = mode === "coach";
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [aberto, setAberto] = useState<TestKey | null>(null);
  const [formKey, setFormKey] = useState<TestKey | null>(null);
  const [verTodos, setVerTodos] = useState<TestKey | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("gpp_tests").select("*").eq("athlete_id", athleteId);
      if (!alive) return;
      if (data) {
        const list = (data as unknown as Record<string, unknown>[]).map(mapRow).sort(cmpRow);
        setRows(list);
      }
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [athleteId]);

  async function salvar(teste: TestKey, payload: Record<string, unknown>): Promise<string | null> {
    const { data, error } = await supabase
      .from("gpp_tests")
      .insert({ athlete_id: athleteId, teste, ...payload })
      .select("*")
      .single();
    if (error || !data) return "Não consegui salvar. Tente de novo.";
    setRows((prev) => [...prev, mapRow(data as unknown as Record<string, unknown>)].sort(cmpRow));
    setFormKey(null);
    return null;
  }

  async function apagar(id: string) {
    if (!window.confirm("Apagar este resultado?")) return;
    await supabase.from("gpp_tests").delete().eq("id", id);
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <div>
      <div className="text-[12px] mb-3" style={{ color: GRAY }}>
        {loaded
          ? rows.length > 0
            ? `${rows.length} resultado${rows.length === 1 ? "" : "s"} registrado${rows.length === 1 ? "" : "s"}`
            : isCoach
            ? "Nenhum teste registrado ainda. Toque em um teste para começar."
            : "Seu treinador ainda não registrou nenhum teste."
          : "Carregando..."}
      </div>

      <div className="flex flex-col gap-2.5">
        {TESTS.map((t) => {
          const lista = rows.filter((r) => r.teste === t.key);
          const comNota = lista.filter((r) => score(t.kind, r) != null);
          const ultimo = comNota.length ? comNota[comNota.length - 1] : null;
          const anterior = comNota.length > 1 ? comNota[comNota.length - 2] : null;

          const rxList = comNota.filter((r) => r.rx);
          let melhor: Row | null = null;
          for (const r of rxList) {
            const s = score(t.kind, r) as number;
            if (melhor === null) {
              melhor = r;
              continue;
            }
            const m = score(t.kind, melhor) as number;
            if (t.kind === "tempo" ? s < m : s > m) melhor = r;
          }

          let delta: { text: string; color: string } | null = null;
          if (ultimo && anterior) {
            delta = deltaInfo(t.kind, (score(t.kind, ultimo) as number) - (score(t.kind, anterior) as number));
          }

          const isOpen = aberto === t.key;
          const hist = [...comNota].reverse();
          const histVisible = verTodos === t.key ? hist : hist.slice(0, 4);

          return (
            <div key={t.key} className="rounded-xl" style={{ background: "#17181b", border: `1px solid ${isOpen ? GOLD : "rgba(255,255,255,0.09)"}` }}>
              <button onClick={() => setAberto(isOpen ? null : t.key)} className="w-full text-left p-3" style={{ display: "block" }}>
                <div className="flex items-start justify-between gap-2">
                  <div style={{ minWidth: 0 }}>
                    <div className="font-extrabold text-[15px]" style={{ color: "#f2f2f0" }}>{t.nome}</div>
                    <div className="text-[11.5px] mt-0.5" style={{ color: "#6c6c72" }}>{t.desc}</div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div style={{ fontSize: 17, fontWeight: 700, color: ultimo ? "#f2f2f0" : "#6c6c72" }}>
                      {ultimo ? fmtScore(t.kind, ultimo) : "—"}
                    </div>
                    <div className="text-[11.5px]" style={{ color: delta ? delta.color : "#6c6c72" }}>
                      {delta ? delta.text : ultimo ? "1º teste" : "sem teste"}
                    </div>
                  </div>
                </div>
                {ultimo && (
                  <div className="text-[11px] mt-1.5" style={{ color: GRAY }}>
                    Último: {fmtData(ultimo.data)}{!ultimo.rx ? " · Scaled" : ""}
                    {melhor ? ` · Melhor Rx: ${fmtScore(t.kind, melhor)}` : ""}
                  </div>
                )}
              </button>

              {isOpen && (
                <div className="px-3 pb-3">
                  {isCoach && formKey !== t.key && (
                    <button
                      onClick={() => setFormKey(t.key)}
                      className="rounded-lg text-xs font-bold px-3 py-2"
                      style={{ background: GOLD, color: "#17181b" }}
                    >
                      + Registrar resultado
                    </button>
                  )}

                  {isCoach && formKey === t.key && (
                    <ResultForm kind={t.kind} onSave={(p) => salvar(t.key, p)} onCancel={() => setFormKey(null)} />
                  )}

                  {hist.length > 0 && (
                    <div className="mt-3">
                      <div style={labelStyle}>Histórico</div>
                      {histVisible.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between py-1.5 text-[13px]"
                          style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}
                          title={r.obs || undefined}
                        >
                          <span style={{ color: GRAY, width: 64 }}>{fmtData(r.data)}</span>
                          <span className="flex-1 text-right font-mono" style={{ color: "#f2f2f0" }}>
                            {fmtScore(t.kind, r)}
                            {t.kind === "total" && r.bs_kg != null && (
                              <span className="text-[11px]" style={{ color: "#6c6c72" }}>
                                {" "}({fmtNum(r.bs_kg)}/{fmtNum(r.sp_kg ?? 0)}/{fmtNum(r.dl_kg ?? 0)})
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-right" style={{ color: r.rx ? GREEN : YELLOW, width: 52 }}>
                            {r.rx ? "Rx" : "Scaled"}
                          </span>
                          {isCoach ? (
                            <button onClick={() => apagar(r.id)} title="Apagar resultado" style={{ color: "#6c6c72", fontSize: 14, width: 20 }}>
                              ✕
                            </button>
                          ) : (
                            <span style={{ width: 20 }} />
                          )}
                        </div>
                      ))}
                      {hist.length > 4 && (
                        <button
                          onClick={() => setVerTodos(verTodos === t.key ? null : t.key)}
                          className="w-full text-left py-1.5 text-[12px]"
                          style={{ color: GRAY, borderTop: "1px solid rgba(255,255,255,0.07)" }}
                        >
                          {verTodos === t.key ? "Mostrar menos ▴" : `Ver todos (${hist.length}) ▾`}
                        </button>
                      )}
                    </div>
                  )}

                  {hist.length === 0 && !isCoach && (
                    <div className="text-[12px] mt-1" style={{ color: "#6c6c72" }}>Ainda sem resultado neste teste.</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
