"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { supabase } from "@/lib/supabaseClient";

const BUCKET = "evolucao-fotos";

type Dir = "down" | "up" | "neutral";
type MetricKey =
  | "peso" | "pgc" | "mme" | "massa_gordura" | "agua" | "gordura_visceral"
  | "tmb" | "score" | "cintura" | "quadril" | "braco" | "coxa";
type Tipo = "frente" | "lado" | "costas";

const METRICS: { key: MetricKey; label: string; unit: string; dir: Dir }[] = [
  { key: "peso", label: "Peso", unit: "kg", dir: "neutral" },
  { key: "pgc", label: "% gordura", unit: "%", dir: "down" },
  { key: "mme", label: "Massa muscular", unit: "kg", dir: "up" },
  { key: "massa_gordura", label: "Massa de gordura", unit: "kg", dir: "down" },
  { key: "agua", label: "Água corporal", unit: "L", dir: "neutral" },
  { key: "gordura_visceral", label: "Gordura visceral", unit: "", dir: "down" },
  { key: "tmb", label: "Metabolismo basal", unit: "kcal", dir: "up" },
  { key: "score", label: "Pontuação InBody", unit: "", dir: "up" },
  { key: "cintura", label: "Cintura", unit: "cm", dir: "down" },
  { key: "quadril", label: "Quadril", unit: "cm", dir: "neutral" },
  { key: "braco", label: "Braço", unit: "cm", dir: "neutral" },
  { key: "coxa", label: "Coxa", unit: "cm", dir: "neutral" },
];

const CARD_PRIORITY: MetricKey[] = ["pgc", "peso", "mme", "cintura", "massa_gordura", "gordura_visceral"];

const TIPOS: { key: Tipo; label: string; col: "foto_frente" | "foto_lado" | "foto_costas" }[] = [
  { key: "frente", label: "Frente", col: "foto_frente" },
  { key: "lado", label: "Lado", col: "foto_lado" },
  { key: "costas", label: "Costas", col: "foto_costas" },
];

type Assessment = { id: string; data: string; obs: string | null; created_at?: string } & Record<MetricKey, number | null>;
type PhotoItem = { rowId: string; data: string; tipo: Tipo; path: string; url: string | null };

const GOLD = "#d4af37";
const GREEN = "#22c55e";
const RED = "#ef4444";
const YELLOW = "#eab308";
const GRAY = "#9a9a9f";

const fieldStyle: CSSProperties = {
  background: "#1f2024",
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

function fmtNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

function fmtData(d: string): string {
  const [y, m, dd] = d.split("-");
  return `${dd}/${m}/${y.slice(2)}`;
}

function fmtDataCurta(d: string): string {
  const [, m, dd] = d.split("-");
  return `${dd}/${m}`;
}

function tone(dir: Dir, diff: number): string {
  if (Math.abs(diff) < 0.05) return YELLOW;
  if (dir === "neutral") return GRAY;
  const good = dir === "down" ? diff < 0 : diff > 0;
  return good ? GREEN : RED;
}

function deltaText(diff: number, unit: string): string {
  if (Math.abs(diff) < 0.05) return "= igual";
  return `${diff > 0 ? "▲ +" : "▼ −"}${fmtNum(Math.abs(diff))}${unit ? " " + unit : ""}`;
}

function cmpAssess(a: Assessment, b: Assessment): number {
  if (a.data === b.data) return (a.created_at || "").localeCompare(b.created_at || "");
  return a.data.localeCompare(b.data);
}

function hasMetrics(a: Assessment): boolean {
  return METRICS.some((m) => a[m.key] != null);
}

function compressImage(file: File, maxSide = 1280, quality = 0.8): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("canvas"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("blob"))), "image/jpeg", quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("img"));
    };
    img.src = url;
  });
}

function MetricChart({ pts, dir }: { pts: { data: string; v: number }[]; dir: Dir }) {
  const n = pts.length;
  if (n < 2) {
    return (
      <div className="text-[12px] py-4 text-center" style={{ color: "#6c6c72" }}>
        Precisa de pelo menos 2 avaliações para mostrar o gráfico.
      </div>
    );
  }
  const vals = pts.map((p) => p.v);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const W = 320, H = 120, L = 22, R = 22, T = 24, B = 92;
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (B - T);
  const step = Math.ceil(n / 6);
  const segColor = (i: number) => (dir === "neutral" ? GOLD : tone(dir, pts[i].v - pts[i - 1].v));
  const dotColor = (i: number) => (i === 0 ? (dir === "neutral" ? GOLD : GRAY) : segColor(i));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Gráfico de linhas da evolução">
      {pts.map((p, i) =>
        i === 0 ? null : (
          <line key={`l${i}`} x1={x(i - 1)} y1={y(pts[i - 1].v)} x2={x(i)} y2={y(p.v)} stroke={segColor(i)} strokeWidth={3} strokeLinecap="round" />
        )
      )}
      {pts.map((p, i) => (
        <g key={`p${i}`}>
          <circle cx={x(i)} cy={y(p.v)} r={5} fill={dotColor(i)} stroke="#17181b" strokeWidth={2}>
            <title>{`${fmtData(p.data)} — ${fmtNum(p.v)}`}</title>
          </circle>
          {(n <= 8 || i === 0 || i === n - 1) && (
            <text x={x(i)} y={y(p.v) - 10} textAnchor="middle" fontSize={10} fill={GRAY}>{fmtNum(p.v)}</text>
          )}
          {(i === n - 1 || (i % step === 0 && n - 1 - i >= Math.ceil(step / 2))) && (
            <text x={x(i)} y={H - 6} textAnchor="middle" fontSize={10} fill="#6c6c72">{fmtDataCurta(p.data)}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

function AssessmentForm({
  onSave,
  onCancel,
}: {
  onSave: (data: string, vals: Partial<Record<MetricKey, number>>, obs: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [data, setData] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [saving, setSaving] = useState(false);

  async function salvar() {
    setErro("");
    if (!data) {
      setErro("Escolha a data");
      return;
    }
    const out: Partial<Record<MetricKey, number>> = {};
    for (const m of METRICS) {
      const t = (vals[m.key] || "").trim().replace(",", ".");
      if (!t) continue;
      const num = Number(t);
      if (isNaN(num) || num < 0) {
        setErro(`Valor inválido em ${m.label}`);
        return;
      }
      out[m.key] = num;
    }
    if (Object.keys(out).length === 0) {
      setErro("Preencha pelo menos um campo");
      return;
    }
    setSaving(true);
    const e = await onSave(data, out, obs.trim());
    setSaving(false);
    if (e) setErro(e);
  }

  return (
    <div className="rounded-xl p-3 mt-2" style={{ background: "#1f2024", border: "1px solid rgba(255,255,255,0.09)" }}>
      <div className="mb-2.5">
        <label style={labelStyle}>Data</label>
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={fieldStyle} />
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        {METRICS.map((m) => (
          <div key={m.key}>
            <label style={labelStyle}>{m.label}{m.unit ? ` (${m.unit})` : ""}</label>
            <input
              inputMode="decimal"
              value={vals[m.key] || ""}
              onChange={(e) => setVals((prev) => ({ ...prev, [m.key]: e.target.value }))}
              style={{ ...fieldStyle, background: "#17181b" }}
            />
          </div>
        ))}
      </div>
      <div className="text-[11px] mt-1.5" style={{ color: "#6c6c72" }}>
        Se deixar a massa de gordura vazia, ela é calculada pelo peso e pelo % de gordura.
      </div>
      <div className="mt-2.5">
        <label style={labelStyle}>Observação</label>
        <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="ex: em jejum, sem treino antes" style={{ ...fieldStyle, background: "#17181b" }} />
      </div>
      {erro && <div className="text-[12px] mt-2" style={{ color: RED }}>{erro}</div>}
      <div className="flex gap-2 mt-3">
        <button onClick={salvar} disabled={saving} className="rounded-lg text-xs font-bold px-4" style={{ background: GOLD, color: "#17181b", minHeight: 34 }}>
          {saving ? "Salvando..." : "Salvar avaliação"}
        </button>
        <button onClick={onCancel} className="rounded-lg text-xs font-bold px-3" style={{ border: "1px solid rgba(255,255,255,0.16)", color: GRAY }}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function PhotosSection({
  athleteId,
  photos,
  setPhotos,
}: {
  athleteId: string;
  photos: PhotoItem[];
  setPhotos: React.Dispatch<React.SetStateAction<PhotoItem[]>>;
}) {
  const [tipoVer, setTipoVer] = useState<Tipo>("frente");
  const [tipoAdd, setTipoAdd] = useState<Tipo>("frente");
  const [dataAdd, setDataAdd] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");

  const sorted = [...photos].sort((a, b) => a.data.localeCompare(b.data));
  const doTipo = sorted.filter((p) => p.tipo === tipoVer);
  const antes = doTipo.length ? doTipo[0] : null;
  const depois = doTipo.length > 1 ? doTipo[doTipo.length - 1] : null;

  async function onFile(file: File | null) {
    if (!file) return;
    setErro("");
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const path = `${athleteId}/${crypto.randomUUID()}-${tipoAdd}.jpg`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw new Error("upload");
      const col = TIPOS.find((t) => t.key === tipoAdd)!.col;
      const ins = await supabase
        .from("body_assessments")
        .insert({ athlete_id: athleteId, data: dataAdd, [col]: path })
        .select("id")
        .single();
      if (ins.error || !ins.data) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw new Error("insert");
      }
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      const item: PhotoItem = {
        rowId: (ins.data as { id: string }).id,
        data: dataAdd,
        tipo: tipoAdd,
        path,
        url: signed.data?.signedUrl || null,
      };
      setPhotos((prev) => [...prev, item]);
    } catch {
      setErro("Não consegui enviar a foto. Tente de novo.");
    }
    setBusy(false);
  }

  async function remover(p: PhotoItem) {
    if (!window.confirm("Apagar esta foto?")) return;
    await supabase.storage.from(BUCKET).remove([p.path]);
    await supabase.from("body_assessments").delete().eq("id", p.rowId);
    setPhotos((prev) => prev.filter((x) => x.rowId !== p.rowId));
  }

  const tile = (p: PhotoItem | null, legenda: string) => (
    <div>
      <div
        style={{
          aspectRatio: "3 / 4",
          background: "#1f2024",
          borderRadius: 10,
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#6c6c72",
          fontSize: 26,
        }}
      >
        {p && p.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.url} alt={legenda} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          "📷"
        )}
      </div>
      <div className="text-[12px] text-center mt-1" style={{ color: GRAY }}>{p ? `${legenda} · ${fmtDataCurta(p.data)}` : legenda}</div>
    </div>
  );

  return (
    <div className="rounded-xl p-3 mt-3" style={{ background: "#17181b", border: "1px solid rgba(255,255,255,0.09)" }}>
      <div className="text-[10px] uppercase font-extrabold mb-2" style={{ color: "#6c6c72" }}>Minhas fotos · antes e depois</div>

      <div className="rounded-lg p-2.5 mb-3 text-[12px]" style={{ background: "rgba(212,175,55,0.10)", border: "1px solid rgba(212,175,55,0.35)", color: "#e8d28a" }}>
        🔒 Suas fotos são privadas. Só você adiciona e vê aqui: elas não aparecem no painel do treinador. Não compartilhe o seu link de acesso com ninguém.
      </div>

      <div className="flex gap-1.5 mb-2.5">
        {TIPOS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTipoVer(t.key)}
            className="rounded-lg text-xs font-bold px-3 py-1.5"
            style={{
              background: tipoVer === t.key ? "#f2f2f0" : "transparent",
              color: tipoVer === t.key ? "#17181b" : GRAY,
              border: "1px solid rgba(255,255,255,0.16)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        {tile(antes, "Antes")}
        {tile(depois, "Depois")}
      </div>
      {doTipo.length === 1 && (
        <div className="text-[12px] mt-2" style={{ color: "#6c6c72" }}>Adicione outra foto depois para comparar.</div>
      )}

      <div className="mt-3.5">
        <div style={labelStyle}>Adicionar foto</div>
        <div className="flex gap-1.5 flex-wrap items-center">
          <input type="date" value={dataAdd} onChange={(e) => setDataAdd(e.target.value)} style={{ ...fieldStyle, flex: "1 1 120px", width: "auto" }} />
          <select value={tipoAdd} onChange={(e) => setTipoAdd(e.target.value as Tipo)} style={{ ...fieldStyle, flex: "0 0 auto", width: "auto" }}>
            {TIPOS.map((t) => (
              <option key={t.key} value={t.key}>{t.label}</option>
            ))}
          </select>
          <label
            className="rounded-lg text-xs font-bold px-3 flex items-center"
            style={{ background: GOLD, color: "#17181b", minHeight: 34, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }}
          >
            {busy ? "Enviando..." : "📷 Escolher foto"}
            <input
              type="file"
              accept="image/*"
              disabled={busy}
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                e.target.value = "";
                onFile(f);
              }}
            />
          </label>
        </div>
        {erro && <div className="text-[12px] mt-1.5" style={{ color: RED }}>{erro}</div>}
      </div>

      {sorted.length > 0 && (
        <div className="mt-3.5">
          <div style={labelStyle}>Todas as fotos</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {[...sorted].reverse().map((p) => (
              <div key={p.rowId} style={{ position: "relative" }}>
                <div
                  onClick={() => p.url && window.open(p.url, "_blank")}
                  style={{ aspectRatio: "3 / 4", background: "#1f2024", borderRadius: 8, overflow: "hidden", cursor: "pointer" }}
                >
                  {p.url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.url} alt={`${p.tipo} ${p.data}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  )}
                </div>
                <button
                  onClick={() => remover(p)}
                  title="Apagar foto"
                  style={{ position: "absolute", top: 3, right: 3, background: "rgba(0,0,0,0.6)", color: "#f2f2f0", borderRadius: 6, width: 20, height: 20, fontSize: 11 }}
                >
                  ✕
                </button>
                <div className="text-[10.5px] text-center mt-0.5" style={{ color: "#6c6c72" }}>
                  {fmtDataCurta(p.data)} · {p.tipo}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EvolucaoCorporal({ athleteId, mode }: { athleteId: string; mode: "coach" | "athlete" }) {
  const isCoach = mode === "coach";
  const [assess, setAssess] = useState<Assessment[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [metric, setMetric] = useState<MetricKey | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cols = "id,data,obs,created_at," + METRICS.map((m) => m.key).join(",");
      const { data } = await supabase.from("body_assessments").select(cols).eq("athlete_id", athleteId);
      if (alive && data) {
        const list: Assessment[] = [];
        for (const r of data as unknown as Record<string, unknown>[]) {
          const a = { id: String(r.id), data: String(r.data), obs: (r.obs as string | null) ?? null, created_at: r.created_at as string | undefined } as Assessment;
          for (const m of METRICS) {
            const v = r[m.key];
            a[m.key] = v === null || v === undefined ? null : Number(v);
          }
          if (hasMetrics(a)) list.push(a);
        }
        list.sort(cmpAssess);
        setAssess(list);
      }
      if (alive) setLoaded(true);

      if (!isCoach) {
        const res = await supabase
          .from("body_assessments")
          .select("id,data,foto_frente,foto_lado,foto_costas,created_at")
          .eq("athlete_id", athleteId)
          .or("foto_frente.not.is.null,foto_lado.not.is.null,foto_costas.not.is.null");
        if (!alive || !res.data) return;
        const items: PhotoItem[] = [];
        for (const r of res.data as unknown as Record<string, unknown>[]) {
          for (const t of TIPOS) {
            const p = r[t.col];
            if (typeof p === "string" && p) items.push({ rowId: String(r.id), data: String(r.data), tipo: t.key, path: p, url: null });
          }
        }
        if (items.length) {
          const signed = await supabase.storage.from(BUCKET).createSignedUrls(items.map((i) => i.path), 3600);
          const map: Record<string, string> = {};
          for (const s of (signed.data || []) as { path: string | null; signedUrl: string }[]) {
            if (s.path) map[s.path] = s.signedUrl;
          }
          for (const it of items) it.url = map[it.path] || null;
        }
        if (alive) setPhotos(items);
      }
    })();
    return () => {
      alive = false;
    };
  }, [athleteId, isCoach]);

  const available = useMemo(() => METRICS.filter((m) => assess.some((a) => a[m.key] != null)), [assess]);
  const cards = useMemo(
    () => CARD_PRIORITY.map((k) => available.find((m) => m.key === k)).filter((m): m is (typeof METRICS)[number] => !!m).slice(0, 4),
    [available]
  );
  const activeKey: MetricKey | null = metric && available.some((m) => m.key === metric) ? metric : cards.length ? cards[0].key : available.length ? available[0].key : null;
  const activeMetric = activeKey ? METRICS.find((m) => m.key === activeKey)! : null;

  const series = (key: MetricKey) =>
    assess.filter((a) => a[key] != null).map((a) => ({ data: a.data, v: a[key] as number }));

  async function saveAssessment(data: string, vals: Partial<Record<MetricKey, number>>, obs: string): Promise<string | null> {
    const row: Record<string, unknown> = { athlete_id: athleteId, data, obs: obs || null, ...vals };
    if (vals.massa_gordura === undefined && vals.peso !== undefined && vals.pgc !== undefined) {
      row.massa_gordura = Math.round(((vals.peso * vals.pgc) / 100) * 10) / 10;
    }
    const cols = "id,data,obs,created_at," + METRICS.map((m) => m.key).join(",");
    const { data: novo, error } = await supabase.from("body_assessments").insert(row).select(cols).single();
    if (error || !novo) return "Não consegui salvar. Tente de novo.";
    const r = novo as unknown as Record<string, unknown>;
    const a = { id: String(r.id), data: String(r.data), obs: (r.obs as string | null) ?? null, created_at: r.created_at as string | undefined } as Assessment;
    for (const m of METRICS) {
      const v = r[m.key];
      a[m.key] = v === null || v === undefined ? null : Number(v);
    }
    setAssess((prev) => [...prev, a].sort(cmpAssess));
    setShowForm(false);
    return null;
  }

  async function removeAssessment(id: string) {
    if (!window.confirm("Apagar esta avaliação?")) return;
    await supabase.from("body_assessments").delete().eq("id", id);
    setAssess((prev) => prev.filter((a) => a.id !== id));
  }

  const histItems = [...assess].reverse();
  const histVisible = showAll ? histItems : histItems.slice(0, 3);
  const compare = available.filter((m) => series(m.key).length >= 2);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="font-bold text-[16px]" style={{ color: "#f2f2f0" }}>Avaliação corporal</div>
          <div className="text-[12px]" style={{ color: GRAY }}>
            {assess.length > 0 ? `${assess.length} avaliaç${assess.length === 1 ? "ão" : "ões"} · desde ${fmtData(assess[0].data)}` : "Nenhuma avaliação ainda"}
          </div>
        </div>
        {isCoach && (
          <button
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg text-xs font-bold px-3 py-2"
            style={{ background: showForm ? "transparent" : GOLD, color: showForm ? GRAY : "#17181b", border: showForm ? "1px solid rgba(255,255,255,0.16)" : "none" }}
          >
            {showForm ? "Fechar" : "+ Nova avaliação"}
          </button>
        )}
      </div>

      {isCoach && showForm && <AssessmentForm onSave={saveAssessment} onCancel={() => setShowForm(false)} />}

      {loaded && assess.length === 0 && (
        <div className="card p-4 text-[13px] text-center" style={{ color: GRAY }}>
          {isCoach ? "Toque em “+ Nova avaliação” para registrar os dados do InBody." : "Seu treinador ainda não registrou nenhuma avaliação."}
        </div>
      )}

      {cards.length > 0 && (
        <div className="grid gap-2 mb-3" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          {cards.map((m) => {
            const s = series(m.key);
            const last = s[s.length - 1];
            const diff = s.length > 1 ? last.v - s[0].v : 0;
            const selected = m.key === activeKey;
            return (
              <button
                key={m.key}
                onClick={() => setMetric(m.key)}
                className="text-left rounded-xl p-3"
                style={{ background: "#1f2024", border: `1px solid ${selected ? GOLD : "rgba(255,255,255,0.09)"}` }}
              >
                <div className="text-[12px]" style={{ color: GRAY }}>{m.label}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#f2f2f0" }}>
                  {fmtNum(last.v)}
                  {m.unit && <span style={{ fontSize: 12, fontWeight: 500, color: GRAY }}> {m.unit}</span>}
                </div>
                <div className="text-[12px]" style={{ color: s.length > 1 ? tone(m.dir, diff) : "#6c6c72" }}>
                  {s.length > 1 ? deltaText(diff, m.unit) : "1ª avaliação"}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activeMetric && (
        <div className="rounded-xl p-3 mb-3" style={{ background: "#17181b", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="flex gap-1.5 mb-2" style={{ overflowX: "auto" }}>
            {available.map((m) => (
              <button
                key={m.key}
                onClick={() => setMetric(m.key)}
                className="rounded-lg text-[11.5px] font-bold px-2.5 py-1.5"
                style={{
                  whiteSpace: "nowrap",
                  background: m.key === activeKey ? "#f2f2f0" : "transparent",
                  color: m.key === activeKey ? "#17181b" : GRAY,
                  border: "1px solid rgba(255,255,255,0.16)",
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
          <MetricChart pts={series(activeMetric.key)} dir={activeMetric.dir} />
          {activeMetric.dir === "neutral" && (
            <div className="text-[11px] mt-1" style={{ color: "#6c6c72" }}>
              Essa medida não é boa nem ruim por si só: depende do objetivo.
            </div>
          )}
        </div>
      )}

      {compare.length > 0 && (
        <div className="rounded-xl p-3 mb-3" style={{ background: "#17181b", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[10px] uppercase font-extrabold mb-1.5" style={{ color: "#6c6c72" }}>Primeira x última avaliação</div>
          <div className="grid text-[10.5px] pb-1" style={{ gridTemplateColumns: "minmax(0,1.4fr) 1fr 1fr 1.2fr", color: "#6c6c72" }}>
            <span />
            <span className="text-right">{fmtDataCurta(assess[0].data)}</span>
            <span className="text-right">{fmtDataCurta(assess[assess.length - 1].data)}</span>
            <span className="text-right">Variação</span>
          </div>
          {compare.map((m) => {
            const s = series(m.key);
            const first = s[0].v;
            const last = s[s.length - 1].v;
            const diff = last - first;
            return (
              <div
                key={m.key}
                className="grid items-center py-1.5 text-[13px]"
                style={{ gridTemplateColumns: "minmax(0,1.4fr) 1fr 1fr 1.2fr", borderTop: "1px solid rgba(255,255,255,0.07)" }}
              >
                <span style={{ color: "#f2f2f0" }}>{m.label}</span>
                <span className="text-right font-mono" style={{ color: GRAY }}>{fmtNum(first)}</span>
                <span className="text-right font-mono font-bold" style={{ color: "#f2f2f0" }}>{fmtNum(last)}</span>
                <span className="text-right font-bold text-[12px]" style={{ color: tone(m.dir, diff) }}>{deltaText(diff, "")}</span>
              </div>
            );
          })}
        </div>
      )}

      {assess.length > 0 && (
        <div className="rounded-xl p-3" style={{ background: "#17181b", border: "1px solid rgba(255,255,255,0.09)" }}>
          <div className="text-[10px] uppercase font-extrabold mb-1" style={{ color: "#6c6c72" }}>Avaliações</div>
          <div className="grid text-[10.5px] pb-1" style={{ gridTemplateColumns: "52px 1fr 1fr 1fr 20px", color: "#6c6c72" }}>
            <span>Data</span><span className="text-right">Peso</span><span className="text-right">% gord.</span><span className="text-right">Músculo</span><span />
          </div>
          {histVisible.map((a) => (
            <div
              key={a.id}
              className="grid items-center py-1.5 text-[13px]"
              style={{ gridTemplateColumns: "52px 1fr 1fr 1fr 20px", borderTop: "1px solid rgba(255,255,255,0.07)" }}
              title={a.obs || undefined}
            >
              <span style={{ color: GRAY }}>{fmtDataCurta(a.data)}</span>
              <span className="text-right font-mono" style={{ color: "#f2f2f0" }}>{a.peso != null ? fmtNum(a.peso) : "—"}</span>
              <span className="text-right font-mono" style={{ color: "#f2f2f0" }}>{a.pgc != null ? fmtNum(a.pgc) : "—"}</span>
              <span className="text-right font-mono" style={{ color: "#f2f2f0" }}>{a.mme != null ? fmtNum(a.mme) : "—"}</span>
              {isCoach ? (
                <button onClick={() => removeAssessment(a.id)} title="Apagar avaliação" style={{ color: "#6c6c72", fontSize: 14 }}>✕</button>
              ) : (
                <span />
              )}
            </div>
          ))}
          {histItems.length > 3 && (
            <button
              onClick={() => setShowAll((v) => !v)}
              className="w-full text-left py-1.5 text-[12px]"
              style={{ color: GRAY, borderTop: "1px solid rgba(255,255,255,0.07)" }}
            >
              {showAll ? "Mostrar menos ▴" : `Ver todas (${histItems.length}) ▾`}
            </button>
          )}
        </div>
      )}

      {isCoach ? (
        <div className="text-[12px] mt-3" style={{ color: "#6c6c72" }}>
          🔒 As fotos de antes e depois são particulares do aluno e não aparecem aqui.
        </div>
      ) : (
        <PhotosSection athleteId={athleteId} photos={photos} setPhotos={setPhotos} />
      )}
    </div>
  );
}
