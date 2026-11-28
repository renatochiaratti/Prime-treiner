"use client";

import { useEffect, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import { supabase } from "@/lib/supabaseClient";
import { progressPct } from "@/lib/movementLibrary";
import type { MovementRow } from "@/lib/types";
import VideoModal from "./VideoModal";

type Unidade = "lb" | "kg" | "tempo" | "reps";
type Familia = "peso" | "tempo" | "reps";
type Status = "base" | "up" | "eq" | "down";

type HistoryEntry = {
  id: string;
  row_id: string;
  athlete_id: string;
  data: string;
  valor: number;
  unidade: Unidade;
  created_at?: string;
};

const LB_PER_KG = 2.20462;

const COLORS: Record<Status, string> = {
  up: "#22c55e",
  eq: "#eab308",
  down: "#ef4444",
  base: "#9a9a9f",
};

const DEFAULT_UNIT: Record<MovementRow["categoria"], Unidade> = {
  levantamentos: "lb",
  ginasticas: "reps",
  ciclicos: "tempo",
  benchmarks: "tempo",
};

const fieldStyle: CSSProperties = {
  background: "#1f2024",
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: 8,
  color: "#f2f2f0",
  padding: "6px 8px",
  fontSize: 13.5,
  minWidth: 0,
};

function familiaDe(u: Unidade): Familia {
  return u === "lb" || u === "kg" ? "peso" : u;
}

function baseValue(e: HistoryEntry): number {
  return e.unidade === "kg" ? e.valor * LB_PER_KG : e.valor;
}

function fmtNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

function fmtTempo(sec: number): string {
  const s = Math.round(Math.abs(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function fmtData(d: string): string {
  const [y, m, dd] = d.split("-");
  return `${dd}/${m}/${y.slice(2)}`;
}

function fmtDataCurta(d: string): string {
  const [, m, dd] = d.split("-");
  return `${dd}/${m}`;
}

function cmpEntry(a: HistoryEntry, b: HistoryEntry): number {
  if (a.data === b.data) return (a.created_at || "").localeCompare(b.created_at || "");
  return a.data.localeCompare(b.data);
}

function display(e: HistoryEntry): { main: string; sub: string | null } {
  if (e.unidade === "lb") return { main: `${fmtNum(e.valor)} lb`, sub: `${fmtNum(e.valor / LB_PER_KG)} kg` };
  if (e.unidade === "kg") return { main: `${fmtNum(e.valor * LB_PER_KG)} lb`, sub: `${fmtNum(e.valor)} kg` };
  if (e.unidade === "tempo") return { main: fmtTempo(e.valor), sub: null };
  return { main: `${fmtNum(e.valor)} reps`, sub: null };
}

function statusOf(list: HistoryEntry[], i: number): { status: Status; delta: string } {
  if (i === 0) return { status: "base", delta: "" };
  const fam = familiaDe(list[i].unidade);
  const diff = baseValue(list[i]) - baseValue(list[i - 1]);
  if (Math.abs(diff) < 0.05) return { status: "eq", delta: "" };
  const lowerBetter = fam === "tempo";
  const better = lowerBetter ? diff < 0 : diff > 0;
  const abs = Math.abs(diff);
  const mag = fam === "tempo" ? fmtTempo(abs) : fam === "peso" ? `${fmtNum(abs)} lb` : fmtNum(abs);
  return { status: better ? "up" : "down", delta: `${diff > 0 ? "+" : "−"}${mag}` };
}

function parseMeta(s: string, fam: Familia): number | null {
  const t = s.trim();
  if (fam === "tempo") {
    const m = t.match(/^(\d+):([0-5]?\d)$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  const m = t.replace(",", ".").match(/\d+(\.\d+)?/);
  if (!m) return null;
  const v = Number(m[0]);
  return fam === "peso" && /kg/i.test(t) ? v * LB_PER_KG : v;
}

function Badge({ status, delta }: { status: Status; delta: string }) {
  const c = COLORS[status];
  const text = status === "base" ? "1º teste" : status === "eq" ? "= igual" : `${status === "up" ? "▲" : "▼"} ${delta}`;
  return (
    <span
      style={{
        display: "inline-block",
        fontSize: 10.5,
        fontWeight: 800,
        padding: "2px 7px",
        borderRadius: 8,
        color: c,
        background: `${c}24`,
        border: `1px solid ${c}55`,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </span>
  );
}

function Delta({ status, delta }: { status: Status; delta: string }) {
  const text = status === "base" ? "1º teste" : status === "eq" ? "= igual" : `${status === "up" ? "▲" : "▼"} ${delta}`;
  return <span style={{ color: COLORS[status], fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap" }}>{text}</span>;
}

function HistoryChart({ list }: { list: HistoryEntry[] }) {
  const n = list.length;
  if (n < 2) return null;
  const fam = familiaDe(list[0].unidade);
  const vals = list.map(baseValue);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const W = 320, H = 110, L = 22, R = 22, T = 24, B = 84;
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (B - T);
  const fmtV = (v: number) => (fam === "tempo" ? fmtTempo(v) : fmtNum(v));
  const step = Math.ceil(n / 6);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", marginTop: 12 }} role="img" aria-label="Gráfico de linhas da evolução dos testes">
      {list.map((e, i) =>
        i === 0 ? null : (
          <line
            key={`l${e.id}`}
            x1={x(i - 1)}
            y1={y(vals[i - 1])}
            x2={x(i)}
            y2={y(vals[i])}
            stroke={COLORS[statusOf(list, i).status]}
            strokeWidth={3}
            strokeLinecap="round"
          />
        )
      )}
      {list.map((e, i) => (
        <g key={`p${e.id}`}>
          <circle cx={x(i)} cy={y(vals[i])} r={5} fill={COLORS[statusOf(list, i).status]} stroke="#17181b" strokeWidth={2}>
            <title>{`${fmtData(e.data)} — ${display(e).main}`}</title>
          </circle>
          {(n <= 8 || i === 0 || i === n - 1) && (
            <text x={x(i)} y={y(vals[i]) - 10} textAnchor="middle" fontSize={10} fill="#9a9a9f">{fmtV(vals[i])}</text>
          )}
          {(i === n - 1 || (i % step === 0 && n - 1 - i >= Math.ceil(step / 2))) && (
            <text x={x(i)} y={H - 6} textAnchor="middle" fontSize={10} fill="#6c6c72">{fmtDataCurta(e.data)}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

function AddForm({
  defaultUnit,
  onAdd,
  onDone,
}: {
  defaultUnit: Unidade;
  onAdd: (data: string, valor: number, unidade: Unidade) => Promise<string | null>;
  onDone: () => void;
}) {
  const [data, setData] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [texto, setTexto] = useState("");
  const [unidade, setUnidade] = useState<Unidade>(defaultUnit);
  const [erro, setErro] = useState("");
  const [saving, setSaving] = useState(false);

  async function salvar() {
    setErro("");
    if (!data) {
      setErro("Escolha a data");
      return;
    }
    let valor: number;
    if (unidade === "tempo") {
      const m = texto.trim().match(/^(\d+):([0-5]?\d)$/);
      if (!m) {
        setErro("Use o formato min:seg, ex: 3:45");
        return;
      }
      valor = Number(m[1]) * 60 + Number(m[2]);
    } else {
      const t = texto.trim().replace(",", ".");
      valor = Number(t);
      if (!t || isNaN(valor) || valor <= 0) {
        setErro("Digite um número válido");
        return;
      }
    }
    setSaving(true);
    const e = await onAdd(data, valor, unidade);
    setSaving(false);
    if (e) {
      setErro(e);
    } else {
      setTexto("");
      onDone();
    }
  }

  return (
    <div className="mt-2">
      <div className="flex gap-1.5 flex-wrap">
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ ...fieldStyle, flex: "1 1 120px" }} />
        <input
          value={texto}
          inputMode={unidade === "tempo" ? "text" : "decimal"}
          placeholder={unidade === "tempo" ? "3:45" : unidade === "reps" ? "30" : "225"}
          onChange={(e) => setTexto(e.target.value)}
          style={{ ...fieldStyle, flex: "1 1 70px" }}
        />
        <select value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)} style={{ ...fieldStyle, flex: "0 0 auto" }}>
          <option value="lb">lb</option>
          <option value="kg">kg</option>
          <option value="tempo">min:seg</option>
          <option value="reps">reps</option>
        </select>
        <button
          onClick={salvar}
          disabled={saving}
          className="rounded-lg text-xs font-bold px-3"
          style={{ background: "#d4af37", color: "#17181b", minHeight: 34 }}
        >
          {saving ? "Salvando..." : "Salvar"}
        </button>
      </div>
      {erro && <div className="text-[12px] mt-1.5" style={{ color: "#ef4444" }}>{erro}</div>}
    </div>
  );
}

export default function MovementTable({
  athleteId,
  categoria,
  initialRows,
  editable,
}: {
  athleteId: string;
  categoria: MovementRow["categoria"];
  initialRows: MovementRow[];
  editable: boolean;
}) {
  const [rows, setRows] = useState<MovementRow[]>(initialRows);
  const [videoRow, setVideoRow] = useState<MovementRow | null>(null);
  const [history, setHistory] = useState<Record<string, HistoryEntry[]>>({});
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("movement_history").select("*").eq("athlete_id", athleteId);
      if (!alive || !data) return;
      const map: Record<string, HistoryEntry[]> = {};
      for (const h of data as HistoryEntry[]) {
        if (!map[h.row_id]) map[h.row_id] = [];
        map[h.row_id].push({ ...h, valor: Number(h.valor) });
      }
      for (const k of Object.keys(map)) map[k].sort(cmpEntry);
      setHistory(map);
    })();
    return () => {
      alive = false;
    };
  }, [athleteId]);

  async function updateField(row: MovementRow, field: "movimento" | "start_val" | "atual" | "meta", value: string) {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, [field]: value } : r)));
    await supabase.from("movement_rows").update({ [field]: value }).eq("id", row.id);
  }

  async function saveVideo(row: MovementRow, url: string) {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, video_url: url } : r)));
    await supabase.from("movement_rows").update({ video_url: url }).eq("id", row.id);
  }

  async function addRow(grupo: "girls" | "heroes" | null = null) {
    const position = rows.length;
    const { data } = await supabase
      .from("movement_rows")
      .insert({ athlete_id: athleteId, categoria, grupo, movimento: "Novo movimento", position })
      .select()
      .single();
    if (data) setRows((prev) => [...prev, data as MovementRow]);
  }

  async function syncFields(row: MovementRow, all: HistoryEntry[]) {
    if (!all.length) return;
    const fam = familiaDe(all[all.length - 1].unidade);
    const l = all.filter((e) => familiaDe(e.unidade) === fam);
    const fmt = (e: HistoryEntry) =>
      fam === "peso" ? String(Math.round(baseValue(e) * 10) / 10) : fam === "tempo" ? fmtTempo(e.valor) : String(e.valor);
    const start_val = fmt(l[0]);
    const atual = fmt(l[l.length - 1]);
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, start_val, atual } : r)));
    await supabase.from("movement_rows").update({ start_val, atual }).eq("id", row.id);
  }

  async function addEntry(row: MovementRow, data: string, valor: number, unidade: Unidade): Promise<string | null> {
    const { data: novo, error } = await supabase
      .from("movement_history")
      .insert({ row_id: row.id, athlete_id: athleteId, data, valor, unidade })
      .select()
      .single();
    if (error || !novo) return "Não consegui salvar. Tente de novo.";
    const entry = { ...(novo as HistoryEntry), valor: Number((novo as HistoryEntry).valor) };
    const next = [...(history[row.id] || []), entry].sort(cmpEntry);
    setHistory((prev) => ({ ...prev, [row.id]: next }));
    await syncFields(row, next);
    return null;
  }

  async function removeEntry(row: MovementRow, id: string) {
    if (!window.confirm("Apagar este teste?")) return;
    await supabase.from("movement_history").delete().eq("id", id);
    const next = (history[row.id] || []).filter((e) => e.id !== id);
    setHistory((prev) => ({ ...prev, [row.id]: next }));
    await syncFields(row, next);
  }

  const HeaderRow = ({ label }: { label: string }) => (
    <div
      className="grid items-center gap-2 px-3 pt-3 pb-1.5 text-[10px] uppercase font-extrabold"
      style={{ gridTemplateColumns: "minmax(80px,1fr) 28px auto 16px", color: "#6c6c72", background: "#1f2024", borderBottom: "1px solid rgba(255,255,255,0.09)" }}
    >
      <span>{label}</span><span /><span className="text-right">Último</span><span />
    </div>
  );

  const renderRow = (r: MovementRow) => (
    <Row
      key={r.id}
      row={r}
      categoria={categoria}
      editable={editable}
      history={history[r.id] || []}
      open={openId === r.id}
      onToggle={() => setOpenId((prev) => (prev === r.id ? null : r.id))}
      onAdd={(data, valor, unidade) => addEntry(r, data, valor, unidade)}
      onDelete={(id) => removeEntry(r, id)}
      setRows={setRows}
      updateField={updateField}
      setVideoRow={setVideoRow}
    />
  );

  if (categoria === "benchmarks") {
    const girls = rows.filter((r) => r.grupo !== "heroes");
    const heroes = rows.filter((r) => r.grupo === "heroes");
    return (
      <div>
        <p className="text-[13px] mb-3" style={{ color: "#9a9a9f" }}>
          As 27 Girls oficiais e os Heróis mais tradicionais do CrossFit — toque no benchmark para ver o histórico e registrar um reteste.
        </p>
        <div className="card overflow-hidden mb-3">
          <HeaderRow label="🏅 As Girls" />
          {girls.map(renderRow)}
          {editable && (
            <button onClick={() => addRow("girls")} className="m-3 px-3 py-1.5 rounded-lg text-xs font-bold" style={{ border: "1.5px dashed rgba(255,255,255,0.16)", color: "#9a9a9f" }}>
              + Adicionar Girl
            </button>
          )}
        </div>
        <div className="card overflow-hidden">
          <HeaderRow label="🎖️ Os Heróis" />
          {heroes.map(renderRow)}
          {editable && (
            <button onClick={() => addRow("heroes")} className="m-3 px-3 py-1.5 rounded-lg text-xs font-bold" style={{ border: "1.5px dashed rgba(255,255,255,0.16)", color: "#9a9a9f" }}>
              + Adicionar Herói
            </button>
          )}
        </div>
        {videoRow && (
          <VideoModal title={videoRow.movimento} initialUrl={videoRow.video_url} editable={editable} onClose={() => setVideoRow(null)} onSave={(url) => saveVideo(videoRow, url)} />
        )}
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <HeaderRow label="Movimento" />
      {rows.map(renderRow)}
      {editable && (
        <button onClick={() => addRow(null)} className="m-3 px-3 py-1.5 rounded-lg text-xs font-bold" style={{ border: "1.5px dashed rgba(255,255,255,0.16)", color: "#9a9a9f" }}>
          + Adicionar movimento
        </button>
      )}
      {videoRow && (
        <VideoModal title={videoRow.movimento} initialUrl={videoRow.video_url} editable={editable} onClose={() => setVideoRow(null)} onSave={(url) => saveVideo(videoRow, url)} />
      )}
    </div>
  );
}

function Row({
  row,
  categoria,
  editable,
  history,
  open,
  onToggle,
  onAdd,
  onDelete,
  setRows,
  updateField,
  setVideoRow,
}: {
  row: MovementRow;
  categoria: MovementRow["categoria"];
  editable: boolean;
  history: HistoryEntry[];
  open: boolean;
  onToggle: () => void;
  onAdd: (data: string, valor: number, unidade: Unidade) => Promise<string | null>;
  onDelete: (id: string) => void;
  setRows: Dispatch<SetStateAction<MovementRow[]>>;
  updateField: (row: MovementRow, field: "movimento" | "start_val" | "atual" | "meta", value: string) => void;
  setVideoRow: (row: MovementRow) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editName, setEditName] = useState(false);
  const [editMeta, setEditMeta] = useState(false);

  const fam = history.length ? familiaDe(history[history.length - 1].unidade) : null;
  const list = fam ? history.filter((e) => familiaDe(e.unidade) === fam) : [];
  const last = list.length ? list[list.length - 1] : null;
  const lastInfo = last ? statusOf(list, list.length - 1) : null;
  const shown = last ? display(last) : null;
  const defaultUnit: Unidade = last ? last.unidade : DEFAULT_UNIT[categoria];

  const metaVal = fam && row.meta ? parseMeta(row.meta, fam) : null;
  let barPct: number | null = null;
  let faltaTxt = "";
  if (fam && last && metaVal && metaVal > 0) {
    const cur = baseValue(last);
    barPct = fam === "tempo" ? Math.min(100, (metaVal / cur) * 100) : Math.min(100, (cur / metaVal) * 100);
    const falta = fam === "tempo" ? cur - metaVal : metaVal - cur;
    if (falta <= 0) faltaTxt = "meta batida ✔";
    else faltaTxt = fam === "tempo" ? `faltam ${fmtTempo(falta)}` : fam === "peso" ? `falta ${fmtNum(falta)} lb` : `faltam ${fmtNum(falta)}`;
  } else if (!last) {
    barPct = progressPct(row.start_val, row.atual, row.meta);
  }
  const done = barPct !== null && barPct >= 100;
  const metaLabel = row.meta ? (fam === "peso" && /^\d+([.,]\d+)?$/.test(row.meta.trim()) ? `${row.meta} lb` : row.meta) : "";

  const items = list.map((e, i) => ({ e, i })).reverse();
  const visible = showAll ? items : items.slice(0, 3);
  const bigParts = shown ? shown.main.split(" ") : [];
  const bigNum = bigParts[0] || "";
  const bigUnit = bigParts.slice(1).join(" ");

  return (
    <div style={{ borderTop: "1px solid rgba(255,255,255,0.09)" }}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="grid items-center gap-2 px-3 py-2.5"
        style={{ gridTemplateColumns: "minmax(80px,1fr) 28px auto 16px", cursor: "pointer" }}
      >
        <span className="font-bold text-[13.5px]" style={{ color: "#f2f2f0" }}>{row.movimento}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setVideoRow(row);
          }}
          title="Vídeo do movimento"
          className="rounded-lg flex items-center justify-center text-[11px]"
          style={{
            width: 26, height: 26,
            border: `1px solid ${row.video_url ? "rgba(212,175,55,0.35)" : "rgba(255,255,255,0.16)"}`,
            background: row.video_url ? "rgba(212,175,55,0.14)" : "#1f2024",
            color: row.video_url ? "#d4af37" : "#6c6c72",
          }}
        >
          ▶
        </button>
        <div className="text-right" style={{ minWidth: 70 }}>
          {shown && lastInfo ? (
            <>
              <div className="font-mono font-bold text-[13.5px]" style={{ color: "#f2f2f0" }}>{shown.main}</div>
              {shown.sub && <div style={{ fontSize: 10.5, color: "#6c6c72" }}>{shown.sub}</div>}
              <div className="mt-0.5"><Badge status={lastInfo.status} delta={lastInfo.delta} /></div>
            </>
          ) : (
            <div className="font-mono font-bold text-[13.5px]" style={{ color: "#6c6c72" }}>{row.atual || "—"}</div>
          )}
        </div>
        <span style={{ color: "#6c6c72", fontSize: 16, transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>›</span>
      </div>

      {open && (
        <div className="px-3 pb-3.5 pt-1.5" style={{ background: "#17181b" }}>
          <div className="flex items-end justify-between gap-3">
            <div>
              {shown ? (
                <>
                  <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1, color: "#f2f2f0" }}>
                    {bigNum}
                    {bigUnit && <span style={{ fontSize: 15, fontWeight: 500, color: "#9a9a9f" }}> {bigUnit}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "#6c6c72" }}>{shown.sub ? `${shown.sub} · ` : ""}último teste</div>
                </>
              ) : (
                <div style={{ fontSize: 13, color: "#6c6c72" }}>Nenhum teste registrado ainda</div>
              )}
            </div>
            <div className="text-right">
              {editMeta && editable ? (
                <input
                  autoFocus
                  defaultValue={row.meta || ""}
                  placeholder={fam === "tempo" ? "3:45" : "415"}
                  onBlur={(e) => {
                    updateField(row, "meta", e.target.value);
                    setEditMeta(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  style={{ ...fieldStyle, width: 90, textAlign: "center" }}
                />
              ) : row.meta ? (
                <button onClick={() => editable && setEditMeta(true)} style={{ fontSize: 12, color: "#9a9a9f" }}>
                  Meta {metaLabel}{editable ? " ✎" : ""}
                </button>
              ) : editable ? (
                <button onClick={() => setEditMeta(true)} style={{ fontSize: 12, color: "#9a9a9f" }}>+ Definir meta</button>
              ) : null}
              {faltaTxt && !editMeta && <div style={{ fontSize: 11, color: "#6c6c72" }}>{faltaTxt}</div>}
            </div>
          </div>

          {barPct !== null && (
            <div className="flex items-center gap-2 mt-2">
              <div style={{ flex: 1, height: 6, background: "#2a2b30", borderRadius: 4, overflow: "hidden" }}>
                <div style={{ width: `${Math.max(barPct, 2)}%`, height: "100%", background: done ? "#22c55e" : "#d4af37" }} />
              </div>
              <span style={{ color: "#6c6c72", fontSize: 10.5, minWidth: 28, textAlign: "right" }}>{Math.round(barPct)}%</span>
            </div>
          )}

          <HistoryChart list={list} />
          {list.length === 1 && (
            <div className="text-[12px] mt-2" style={{ color: "#6c6c72" }}>Registre mais um teste para ver o gráfico.</div>
          )}

          {visible.length > 0 && (
            <div className="mt-2">
              {visible.map(({ e, i }) => {
                const info = statusOf(list, i);
                const d = display(e);
                return (
                  <div
                    key={e.id}
                    className="grid items-center gap-2 py-1.5 text-[13px]"
                    style={{ gridTemplateColumns: "52px minmax(0,1fr) auto 20px", borderTop: "1px solid rgba(255,255,255,0.07)" }}
                  >
                    <span style={{ color: "#9a9a9f" }}>{fmtDataCurta(e.data)}</span>
                    <span className="font-mono font-bold" style={{ color: "#f2f2f0" }}>
                      {d.main}
                      {d.sub && <span style={{ color: "#6c6c72", fontSize: 11, fontWeight: 400 }}> ({d.sub})</span>}
                    </span>
                    <Delta status={info.status} delta={info.delta} />
                    {editable ? (
                      <button onClick={() => onDelete(e.id)} title="Apagar teste" style={{ color: "#6c6c72", fontSize: 14 }}>✕</button>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
              {items.length > 3 && (
                <button
                  onClick={() => setShowAll((v) => !v)}
                  className="w-full text-left py-1.5 text-[12px]"
                  style={{ color: "#9a9a9f", borderTop: "1px solid rgba(255,255,255,0.07)" }}
                >
                  {showAll ? "Mostrar menos ▴" : `Ver todos (${items.length}) ▾`}
                </button>
              )}
            </div>
          )}

          {editable && (
            <>
              <button
                onClick={() => setShowForm((v) => !v)}
                className="w-full mt-2 py-2 rounded-lg text-xs font-bold"
                style={{ border: "1.5px dashed rgba(255,255,255,0.16)", color: "#9a9a9f" }}
              >
                {showForm ? "Cancelar" : "+ Novo reteste"}
              </button>
              {showForm && <AddForm key={defaultUnit} defaultUnit={defaultUnit} onAdd={onAdd} onDone={() => setShowForm(false)} />}

              {editName ? (
                <input
                  autoFocus
                  defaultValue={row.movimento}
                  onBlur={(e) => {
                    updateField(row, "movimento", e.target.value);
                    setEditName(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  className="w-full mt-3 font-bold"
                  style={{ ...fieldStyle, width: "100%" }}
                />
              ) : (
                <button onClick={() => setEditName(true)} className="mt-3 text-[11px]" style={{ color: "#6c6c72" }}>
                  ✎ Editar nome do movimento
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
