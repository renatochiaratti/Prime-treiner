"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { buildSeedMovementRows } from "@/lib/movementLibrary";
import type { Athlete } from "@/lib/types";

type AthleteG = Athlete & { grupo_trio?: string | null };
type Group = { key: string; members: AthleteG[] };
type Payload = { kind: "a"; id: string } | { kind: "g"; key: string };

const MAX_GRUPO = 3;

function newGroupKey() {
  return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export default function CoachDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [athletes, setAthletes] = useState<AthleteG[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  const [drag, setDrag] = useState<{ p: Payload; name: string; x: number; y: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const athletesRef = useRef<AthleteG[]>([]);
  athletesRef.current = athletes;

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.replace("/coach/login");
        return;
      }
      await loadAthletes();
    } catch (e: any) {
      setError(e?.message || "Erro desconhecido ao carregar.");
    } finally {
      setLoading(false);
    }
  }

  async function loadAthletes() {
    const { data, error } = await supabase
      .from("athletes")
      .select("*")
      .order("position", { ascending: true });
    if (error) throw error;
    setAthletes((data as AthleteG[]) || []);
  }

  async function handleCreateAthlete() {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;

    const maxPos = athletes.length > 0 ? Math.max(...athletes.map((x) => x.position || 0)) : 0;

    const { data: athlete, error } = await supabase
      .from("athletes")
      .insert({ coach_id: session.user.id, name, position: maxPos + 1 })
      .select()
      .single();

    if (error || !athlete) {
      alert("Não deu pra criar o aluno.\n\nErro: " + (error?.message || "desconhecido"));
      setCreating(false);
      return;
    }

    const seedRows = buildSeedMovementRows().map((r) => ({
      athlete_id: athlete.id,
      categoria: r.categoria,
      grupo: r.grupo,
      movimento: r.movimento,
      position: r.position,
    }));
    await supabase.from("movement_rows").insert(seedRows);

    await supabase.from("objetivos").insert({ athlete_id: athlete.id, text: "Melhorar o condicionamento geral", position: 0 });
    const meses = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
    await supabase.from("pagamentos").insert(
      meses.map((mes, position) => ({ athlete_id: athlete.id, mes, valor: 550, status: "pendente", position }))
    );

    setCreating(false);
    setShowNew(false);
    setNewName("");
    router.push(`/coach/${athlete.id}`);
  }

  async function toggleCrossfit(a: AthleteG, e: React.MouseEvent) {
    e.stopPropagation();
    const novo = !a.crossfit_ativo;
    setAthletes((prev) => prev.map((x) => (x.id === a.id ? { ...x, crossfit_ativo: novo } : x)));
    await supabase.from("athletes").update({ crossfit_ativo: novo }).eq("id", a.id);
  }

  async function toggleRcpAtivo(a: AthleteG, e: React.MouseEvent) {
    e.stopPropagation();
    const novo = !a.rcp_ativo;
    setAthletes((prev) => prev.map((x) => (x.id === a.id ? { ...x, rcp_ativo: novo } : x)));
    await supabase.from("athletes").update({ rcp_ativo: novo }).eq("id", a.id);
  }

  async function handleDeleteAthlete(a: AthleteG, e: React.MouseEvent) {
    e.stopPropagation();
    const confirmado = window.confirm(
      `Tem certeza que quer apagar o perfil de "${a.name}"?\n\nIsso remove TODOS os dados dele (treinos, pagamentos, mensagens, RCP, etc.) e não pode ser desfeito.`
    );
    if (!confirmado) return;

    await Promise.all([
      supabase.from("movement_rows").delete().eq("athlete_id", a.id),
      supabase.from("objetivos").delete().eq("athlete_id", a.id),
      supabase.from("aulas").delete().eq("athlete_id", a.id),
      supabase.from("mensagens").delete().eq("athlete_id", a.id),
      supabase.from("pagamentos").delete().eq("athlete_id", a.id),
      supabase.from("rcp_load_tracking").delete().eq("athlete_id", a.id),
      supabase.from("rcp_assessments").delete().eq("athlete_id", a.id),
      supabase.from("rcp_extras").delete().eq("athlete_id", a.id),
      supabase.from("rcp_checks").delete().eq("athlete_id", a.id),
      supabase.from("rcp_treino_blocos").delete().eq("athlete_id", a.id),
      supabase.from("rcp_exercicios").delete().eq("athlete_id", a.id),
    ]);

    await supabase.from("athletes").delete().eq("id", a.id);
    setAthletes((prev) => prev.filter((x) => x.id !== a.id));
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  // ---------- Arrastar e soltar ----------

  function resolveTarget(raw: string | null, p: Payload): string | null {
    if (!raw) return null;
    const list = athletesRef.current;

    if (p.kind === "g") {
      if (!raw.startsWith("gplace:")) return null;
      const key = raw.split(":")[2];
      return key === p.key ? null : raw;
    }

    const id = p.id;
    const me = list.find((x) => x.id === id);
    if (!me) return null;

    if (raw.startsWith("place:")) {
      const parts = raw.split(":");
      const t = list.find((x) => x.id === parts[2]);
      if (!t || t.id === id) return null;
      if (parts[3] === "1" && t.grupo_trio && me.grupo_trio !== t.grupo_trio) {
        const count = list.filter((x) => x.grupo_trio === t.grupo_trio && x.id !== id).length;
        if (count >= MAX_GRUPO) return null;
      }
      return raw;
    }

    if (raw === "solo") return me.grupo_trio ? "solo" : null;

    let groupKey: string | null = null;
    if (raw.startsWith("group:")) {
      groupKey = raw.slice(6);
    } else if (raw.startsWith("with:")) {
      const other = list.find((x) => x.id === raw.slice(5));
      if (!other || other.id === id) return null;
      if (!other.grupo_trio) return raw;
      groupKey = other.grupo_trio;
    } else {
      return null;
    }

    if (me.grupo_trio === groupKey) return null;
    const count = list.filter((x) => x.grupo_trio === groupKey && x.id !== id).length;
    if (count >= MAX_GRUPO) return null;
    return "group:" + groupKey;
  }

  function findTarget(x: number, y: number, p: Payload): string | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!el) return null;

    if (p.kind === "g") {
      const card = el.closest("[data-gcard]") as HTMLElement | null;
      if (!card) return null;
      const r = card.getBoundingClientRect();
      const side = y < r.top + r.height / 2 ? "before" : "after";
      return resolveTarget("gplace:" + side + ":" + card.getAttribute("data-gcard"), p);
    }

    const tile = el.closest("[data-tile]") as HTMLElement | null;
    if (tile) {
      const tid = tile.getAttribute("data-tile") || "";
      const t = athletesRef.current.find((a) => a.id === tid);
      if (t) {
        const r = tile.getBoundingClientRect();
        const f = (x - r.left) / r.width;
        const grpSize = t.grupo_trio ? athletesRef.current.filter((a) => a.grupo_trio === t.grupo_trio).length : 0;
        let raw: string;
        if (grpSize >= 2) {
          raw = (f < 0.5 ? "place:before:" : "place:after:") + tid + ":1";
        } else if (f < 0.28) {
          raw = "place:before:" + tid + ":0";
        } else if (f > 0.72) {
          raw = "place:after:" + tid + ":0";
        } else {
          raw = "with:" + tid;
        }
        return resolveTarget(raw, p);
      }
    }

    const zone = el.closest("[data-drop]") as HTMLElement | null;
    return resolveTarget(zone ? zone.getAttribute("data-drop") : null, p);
  }

  async function moveTo(p: Payload, target: string) {
    const list = [...athletesRef.current].sort((a, b) => (a.position || 0) - (b.position || 0));
    let order = list.map((x) => x.id);
    const keyChanges = new Map<string, string | null>();

    if (p.kind === "g") {
      const tkey = target.split(":")[2];
      const side = target.split(":")[1];
      const mine = list.filter((x) => x.grupo_trio === p.key).map((x) => x.id);
      order = order.filter((i) => mine.indexOf(i) === -1);
      const tm = order.filter((i) => {
        const a = list.find((x) => x.id === i);
        return !!a && a.grupo_trio === tkey;
      });
      if (tm.length === 0) return;
      const at = side === "before" ? order.indexOf(tm[0]) : order.indexOf(tm[tm.length - 1]) + 1;
      order.splice(at, 0, ...mine);
    } else {
      const id = p.id;
      if (target === "solo") {
        keyChanges.set(id, null);
      } else if (target.startsWith("group:")) {
        keyChanges.set(id, target.slice(6));
      } else if (target.startsWith("with:")) {
        const k = newGroupKey();
        keyChanges.set(id, k);
        keyChanges.set(target.slice(5), k);
      } else if (target.startsWith("place:")) {
        const parts = target.split(":");
        const side = parts[1];
        const tid = parts[2];
        const t = list.find((x) => x.id === tid);
        if (!t) return;
        keyChanges.set(id, parts[3] === "1" ? t.grupo_trio || null : null);
        order = order.filter((i) => i !== id);
        const at = order.indexOf(tid) + (side === "after" ? 1 : 0);
        order.splice(at, 0, id);
      }
    }

    const posById = new Map<string, number>();
    order.forEach((id, i) => posById.set(id, i + 1));
    const posChanged: { id: string; position: number }[] = [];
    list.forEach((a) => {
      const np = posById.get(a.id);
      if (np !== undefined && (a.position || 0) !== np) posChanged.push({ id: a.id, position: np });
    });

    setAthletes((prev) =>
      prev.map((x) => {
        const np = posById.get(x.id);
        const next: AthleteG = { ...x, position: np !== undefined ? np : x.position };
        if (keyChanges.has(x.id)) next.grupo_trio = keyChanges.get(x.id) as string | null;
        return next;
      })
    );

    const byVal = new Map<string | null, string[]>();
    keyChanges.forEach((val, id) => {
      const l = byVal.get(val) || [];
      l.push(id);
      byVal.set(val, l);
    });

    const jobs: PromiseLike<any>[] = [];
    byVal.forEach((ids, val) => {
      jobs.push(supabase.from("athletes").update({ grupo_trio: val }).in("id", ids));
    });
    posChanged.forEach((c) => {
      jobs.push(supabase.from("athletes").update({ position: c.position }).eq("id", c.id));
    });
    const results = await Promise.all(jobs);
    const err = results.find((r: any) => r && r.error);
    if (err && err.error) {
      alert("Não deu pra mover.\n\nErro: " + err.error.message);
      await loadAthletes();
    }
  }

  function startDrag(e: React.PointerEvent, name: string, p: Payload) {
    e.preventDefault();
    e.stopPropagation();
    setDrag({ p, name, x: e.clientX, y: e.clientY });
    setHover(null);
    document.body.style.userSelect = "none";

    const move = (ev: PointerEvent) => {
      setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY } : d));
      setHover(findTarget(ev.clientX, ev.clientY, p));
      if (ev.clientY < 90) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.style.userSelect = "";
      const t = findTarget(ev.clientX, ev.clientY, p);
      setDrag(null);
      setHover(null);
      if (t) moveTo(p, t);
    };
    const cancel = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.style.userSelect = "";
      setDrag(null);
      setHover(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  // ---------- Agrupamento ----------

  const sorted = [...athletes].sort((a, b) => (a.position || 0) - (b.position || 0));
  const byKey = new Map<string, AthleteG[]>();
  sorted.forEach((a) => {
    if (a.grupo_trio) {
      const l = byKey.get(a.grupo_trio) || [];
      l.push(a);
      byKey.set(a.grupo_trio, l);
    }
  });
  const trios: Group[] = [];
  const duplas: Group[] = [];
  byKey.forEach((members, key) => {
    if (members.length >= 3) trios.push({ key, members });
    else if (members.length === 2) duplas.push({ key, members });
  });
  const solos = sorted.filter((a) => !a.grupo_trio || (byKey.get(a.grupo_trio) || []).length < 2);

  if (loading) {
    return (
      <div className="app-shell flex items-center justify-center" style={{ minHeight: "100vh", color: "#9a9a9f" }}>
        Carregando...
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-shell flex items-center justify-center px-5" style={{ minHeight: "100vh" }}>
        <div className="card p-6 max-w-sm text-center">
          <p className="text-sm mb-4" style={{ color: "#ef4444" }}>{error}</p>
          <button onClick={load} className="btn btn-gold">Tentar de novo</button>
        </div>
      </div>
    );
  }

  function renderTile(a: AthleteG) {
    const isDragging = !!drag && drag.p.kind === "a" && drag.p.id === a.id;
    const hp = (hover || "").split(":");
    const ind = hp[0] === "place" && hp[2] === a.id ? hp[1] : null;
    return (
      <div
        key={a.id}
        data-tile={a.id}
        className="flex-1 min-w-0 rounded-xl px-1.5 py-2 text-center"
        style={{
          border: "1px solid rgba(255,255,255,0.09)",
          background: "rgba(255,255,255,0.02)",
          opacity: isDragging ? 0.35 : 1,
          boxShadow: ind === "before" ? "-4px 0 0 #a3e635" : ind === "after" ? "4px 0 0 #a3e635" : "none",
        }}
      >
        <div className="flex items-center justify-between px-1 mb-1">
          <button
            onPointerDown={(e) => startDrag(e, a.name, { kind: "a", id: a.id })}
            title="Segure e arraste"
            aria-label={`Arrastar ${a.name}`}
            className="leading-none px-1.5 py-1 rounded-md"
            style={{ fontSize: 16, color: "#9a9a9f", cursor: "grab", touchAction: "none", background: "rgba(255,255,255,0.06)" }}
          >
            ⠿
          </button>
          <button
            onClick={(e) => handleDeleteAthlete(a, e)}
            title="Remover aluno"
            className="leading-none px-1 py-1"
            style={{ fontSize: 13, color: "#ef4444" }}
          >
            🗑
          </button>
        </div>

        <div onClick={() => router.push(`/coach/${a.id}`)} className="cursor-pointer">
          <div
            className="rounded-full flex items-center justify-center font-extrabold mx-auto mb-1"
            style={{ width: 36, height: 36, fontSize: 13, background: "linear-gradient(135deg,#d4af37,#22c55e)", color: "#0d0d0d" }}
          >
            {initials(a.name)}
          </div>
          <div className="font-bold text-[13.5px] text-white truncate px-1">{a.name}</div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
          <button
            onClick={(e) => toggleCrossfit(a, e)}
            className="px-1.5 py-1 rounded-md text-[10px] font-extrabold"
            style={{
              background: a.crossfit_ativo ? "rgba(59,130,246,0.18)" : "transparent",
              color: a.crossfit_ativo ? "#3b82f6" : "#6c6c72",
              border: `1.5px solid ${a.crossfit_ativo ? "rgba(59,130,246,0.5)" : "rgba(255,255,255,0.16)"}`,
            }}
          >
            CrossFit
          </button>
          <button
            onClick={(e) => toggleRcpAtivo(a, e)}
            className="px-1.5 py-1 rounded-md text-[10px] font-extrabold"
            style={{
              background: a.rcp_ativo ? "rgba(34,197,94,0.18)" : "transparent",
              color: a.rcp_ativo ? "#22c55e" : "#6c6c72",
              border: `1.5px solid ${a.rcp_ativo ? "rgba(34,197,94,0.5)" : "rgba(255,255,255,0.16)"}`,
            }}
          >
            RCP
          </button>
        </div>
      </div>
    );
  }

  function renderGroup(g: Group, slots: number) {
    const dropKey = "group:" + g.key;
    const active = hover === dropKey;
    const vagas = Math.max(0, slots - g.members.length);
    const label = g.members.length >= 3 ? "Trio" : "Dupla";
    const gp = (hover || "").split(":");
    const gind = gp[0] === "gplace" && gp[2] === g.key ? gp[1] : null;
    return (
      <div
        key={g.key}
        data-drop={dropKey}
        data-gcard={g.key}
        className="rounded-2xl p-2 mb-4"
        style={{
          background: "#17171a",
          border: active ? "2px solid #a3e635" : "1px solid rgba(255,255,255,0.12)",
          transition: "border-color .12s",
          boxShadow: gind === "before" ? "0 -5px 0 #a3e635" : gind === "after" ? "0 5px 0 #a3e635" : "none",
          opacity: drag && drag.p.kind === "g" && drag.p.key === g.key ? 0.35 : 1,
        }}
      >
        <div className="flex items-center mb-1.5 px-0.5">
          <button
            onPointerDown={(e) => startDrag(e, label, { kind: "g", key: g.key })}
            title="Segure e arraste o grupo todo"
            aria-label={`Arrastar ${label}`}
            className="leading-none px-2 py-1 rounded-md flex items-center gap-1.5"
            style={{ fontSize: 12, color: "#9a9a9f", cursor: "grab", touchAction: "none", background: "rgba(255,255,255,0.06)" }}
          >
            <span style={{ fontSize: 16 }}>⠿</span>
            <span className="font-extrabold">{label}</span>
          </button>
        </div>
        <div className="flex gap-1.5">
          {g.members.map((m) => renderTile(m))}
          {Array.from({ length: vagas }).map((_, i) => (
            <div
              key={"vaga" + i}
              className="flex-1 min-w-0 rounded-xl flex flex-col items-center justify-center"
              style={{
                border: `1.5px dashed ${active ? "#a3e635" : "rgba(255,255,255,0.18)"}`,
                color: active ? "#a3e635" : "#6c6c72",
                minHeight: 120,
              }}
            >
              <div style={{ fontSize: 22, lineHeight: 1 }}>+</div>
              <div className="text-[11px] font-bold">vaga</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function sectionTitle(icon: string, text: string, count: number, hint?: string) {
    return (
      <div className="flex items-center gap-2 mb-2 mt-5">
        <span style={{ fontSize: 15 }}>{icon}</span>
        <span className="text-[13px] font-extrabold" style={{ color: "#c9c9cd" }}>{text}</span>
        <span
          className="text-[11px] font-bold px-2 py-0.5 rounded-full"
          style={{ background: "rgba(255,255,255,0.08)", color: "#9a9a9f" }}
        >
          {count}
        </span>
        {hint && <span className="text-[11px]" style={{ color: "#6c6c72" }}>{hint}</span>}
      </div>
    );
  }

  const soloActive = hover === "solo";

  return (
    <div className="app-shell px-5 py-6">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-white font-extrabold text-xl">Seus Alunos</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => router.push("/treinador")}
            title="Treinador"
            className="rounded-full flex items-center justify-center flex-shrink-0"
            style={{
              width: 38,
              height: 38,
              background: "rgba(167,139,250,0.15)",
              color: "#a78bfa",
              fontSize: 17,
              border: "1.5px solid rgba(167,139,250,0.4)",
            }}
          >
            🗂️
          </button>
          <button
            onClick={() => router.push("/coach/rcp")}
            title="Método RCP"
            className="rounded-full flex items-center justify-center flex-shrink-0"
            style={{
              width: 38,
              height: 38,
              background: "#a3e635",
              color: "#1a2e05",
              fontSize: 18,
              boxShadow: "0 0 0 4px rgba(163,230,53,0.18)",
              border: "none",
            }}
          >
            👑
          </button>
          <button onClick={handleLogout} className="btn" style={{ padding: "6px 12px", fontSize: 12.5 }}>
            Sair
          </button>
        </div>
      </div>

      <div className="text-[11.5px] mb-1" style={{ color: "#6c6c72" }}>
        Segure o ⠿ do aluno e arraste. Solte no meio de outro aluno pra juntar, ou na beirada (linha verde) pra só mudar de lugar. Segure o ⠿ Trio/Dupla pra levar o grupo todo.
      </div>

      {athletes.length === 0 && (
        <div className="card p-5 text-sm mt-4" style={{ color: "#6c6c72" }}>
          Nenhum aluno cadastrado ainda.
        </div>
      )}

      {trios.length > 0 && (
        <>
          {sectionTitle("👥", "Trios", trios.length)}
          {trios.map((g) => renderGroup(g, MAX_GRUPO))}
        </>
      )}

      {duplas.length > 0 && (
        <>
          {sectionTitle("🤝", "Duplas", duplas.length, "falta 1 pra fechar trio")}
          {duplas.map((g) => renderGroup(g, MAX_GRUPO))}
        </>
      )}

      {(solos.length > 0 || drag) && (
        <>
          {sectionTitle("👤", "Sozinhos", solos.length)}
          <div
            data-drop="solo"
            className="rounded-2xl p-2 mb-4"
            style={{
              border: soloActive ? "2px dashed #a3e635" : drag ? "2px dashed rgba(255,255,255,0.18)" : "2px dashed transparent",
              minHeight: 60,
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              {solos.map((a) => {
                const dropKey = "with:" + a.id;
                const active = hover === "group:" + (a.grupo_trio || "") && !!a.grupo_trio ? true : hover === dropKey;
                return (
                  <div
                    key={a.id}
                    data-drop={dropKey}
                    className="rounded-2xl p-1.5 flex"
                    style={{
                      background: "#17171a",
                      border: active ? "2px solid #a3e635" : "1px dashed rgba(255,255,255,0.22)",
                    }}
                  >
                    {renderTile(a)}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {showNew ? (
        <div className="card p-4">
          <input
            autoFocus
            placeholder="Nome do aluno"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-sm font-semibold mb-3"
            style={{ background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" }}
          />
          <div className="flex gap-2">
            <button onClick={() => setShowNew(false)} className="btn flex-1" style={{ background: "transparent" }}>
              Cancelar
            </button>
            <button onClick={handleCreateAthlete} disabled={creating} className="btn btn-gold flex-1">
              {creating ? "Criando..." : "Criar perfil"}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowNew(true)}
          className="w-full py-3 rounded-xl text-sm font-bold"
          style={{ border: "1.5px dashed rgba(255,255,255,0.16)", color: "#9a9a9f" }}
        >
          + Novo aluno
        </button>
      )}

      {drag && (
        <div
          style={{
            position: "fixed",
            left: drag.x,
            top: drag.y,
            transform: "translate(-50%, -120%)",
            pointerEvents: "none",
            zIndex: 1000,
            background: "#a3e635",
            color: "#1a2e05",
            fontWeight: 800,
            fontSize: 13,
            padding: "8px 14px",
            borderRadius: 999,
            boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
          }}
        >
          {drag.name}
        </div>
      )}
    </div>
  );
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}
