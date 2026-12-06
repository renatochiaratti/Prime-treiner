"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import VideoModal from "@/components/VideoModal";

const EX_MAX = 16;
const SLOTS = Array.from({ length: EX_MAX }, (_, i) => i + 1);

// Programas em que o aluno anota o tempo de cada linha
const PROGRAMAS_COM_TEMPO = ["Hyrox", "Corrida"];

const ESTACOES = [
  "skierg",
  "sled push",
  "sled pull",
  "burpee broad jump",
  "rowing",
  "farmers carry",
  "sandbag lunges",
  "wall balls",
];

const DIAS_CURTOS = [
  { key: "seg", label: "Seg" },
  { key: "ter", label: "Ter" },
  { key: "qua", label: "Qua" },
  { key: "qui", label: "Qui" },
  { key: "sex", label: "Sex" },
  { key: "sab", label: "Sáb" },
  { key: "dom", label: "Dom" },
];

type TipoLinha = "run" | "estacao" | "pausa" | "outro";

const CORES: Record<TipoLinha, string> = {
  run: "#3b82f6",
  estacao: "#f97316",
  pausa: "#6c6c72",
  outro: "#a78bfa",
};

function tipoLinha(mov: string): TipoLinha {
  const m = (mov || "").toLowerCase().trim();
  if (m.startsWith("aquec") || m.startsWith("desaquec")) return "pausa";
  if (m === "run" || m.startsWith("run ") || m.startsWith("corrida")) return "run";
  if (ESTACOES.some((e) => m.startsWith(e))) return "estacao";
  return "outro";
}

type Sessao = {
  id: string;
  titulo: string;
  descricao: string | null;
  tipo: string | null;
  nivel: number | null;
  [key: string]: any;
};

type ProgramaAluno = {
  id: string;
  athlete_id: string;
  programa: string;
  sessao_atual: number;
  ativo: boolean;
  concluido: boolean;
  ultima_feita_em: string | null;
  dias: string | null;
};

type Registro = {
  programa: string;
  sessao: number;
  tempo_total: string | null;
  feito_em: string | null;
};

type Ficha = {
  objetivo: string;
  dias_semana: string;
  corrida: string;
  dor: string;
  obs: string;
};

const FICHA_VAZIA: Ficha = { objetivo: "", dias_semana: "", corrida: "", dor: "", obs: "" };

const OBJETIVOS = [
  "Emagrecer",
  "Ganhar condicionamento",
  "Começar a correr",
  "Correr 5 km",
  "Correr 10 km",
  "Hyrox",
  "Fortalecer abdômen e core",
  "Saúde geral",
];

const NIVEIS_CORRIDA = ["Nunca corri", "Corro até 3 km", "Corro até 5 km", "Corro 10 km ou mais"];

function hojeLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}

// "530" -> "5:30"
function formatarTempo(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 5);
  if (d.length <= 2) return d;
  return `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
}

function emSegundos(t: string) {
  if (!t) return 0;
  if (!t.includes(":")) return Number(t) || 0;
  const partes = t.split(":");
  const s = Number(partes.pop()) || 0;
  const m = Number(partes.pop()) || 0;
  const h = Number(partes.pop()) || 0;
  return h * 3600 + m * 60 + s;
}

function formatarTotal(seg: number) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const dois = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${m}:${dois(s)}`;
}

function dataCurta(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
}

export default function ProgramasPanel({ athleteId, editable, dia }: { athleteId: string; editable: boolean; dia?: string | null }) {
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [meus, setMeus] = useState<ProgramaAluno[]>([]);
  const [registros, setRegistros] = useState<Registro[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [novoPrograma, setNovoPrograma] = useState("");
  const [novaSessao, setNovaSessao] = useState("");
  const [aviso, setAviso] = useState("");
  const [mostrarFicha, setMostrarFicha] = useState(false);
  const [mostrarAdd, setMostrarAdd] = useState(false);
  const [diasNovo, setDiasNovo] = useState<string[]>([]);
  const [ficha, setFicha] = useState<Ficha>(FICHA_VAZIA);
  const [fichaMsg, setFichaMsg] = useState("");
  const [videoAberto, setVideoAberto] = useState<{ s: Sessao; n: number } | null>(null);
  // tempos digitados: { "<idDoPrograma>:<sessao>": { 0: total manual, 1: linha 1, 2: linha 2... } }
  const [tempos, setTempos] = useState<Record<string, Record<number, string>>>({});

  useEffect(() => {
    (async () => {
      const [{ data: tpl }, { data: prog }, { data: regs }, { data: fic }] = await Promise.all([
        supabase.from("treinador_templates").select("*").eq("categoria", "programa"),
        supabase.from("athlete_programas").select("*").eq("athlete_id", athleteId).eq("ativo", true).order("created_at"),
        supabase
          .from("programa_registros")
          .select("programa, sessao, tempo_total, feito_em")
          .eq("athlete_id", athleteId)
          .order("feito_em", { ascending: false })
          .limit(200),
        supabase.from("athlete_fichas").select("*").eq("athlete_id", athleteId).maybeSingle(),
      ]);
      if (fic) {
        setFicha({
          objetivo: (fic as any).objetivo || "",
          dias_semana: (fic as any).dias_semana ? String((fic as any).dias_semana) : "",
          corrida: (fic as any).corrida || "",
          dor: (fic as any).dor || "",
          obs: (fic as any).obs || "",
        });
      }
      setSessoes((tpl as Sessao[]) || []);
      setMeus((prog as ProgramaAluno[]) || []);
      setRegistros((regs as Registro[]) || []);
      setCarregado(true);
    })();
  }, [athleteId]);

  // Recupera os tempos que o aluno já tinha digitado (caso feche o app no meio do treino)
  useEffect(() => {
    if (!carregado) return;
    const lidos: Record<string, Record<number, string>> = {};
    meus.forEach((p) => {
      const k = chave(p);
      try {
        const raw = window.localStorage.getItem(`prog-tempos-${k}`);
        if (raw) lidos[k] = JSON.parse(raw);
      } catch {
        // sem problema
      }
    });
    setTempos((prev) => ({ ...lidos, ...prev }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregado, meus.length]);

  function diasDe(p: ProgramaAluno) {
    return (p.dias || "").split(",").map((x) => x.trim()).filter(Boolean);
  }

  // Programa sem dia escolhido aparece em todos os dias; com dia escolhido, só nele
  function noDia(p: ProgramaAluno) {
    const d = diasDe(p);
    if (d.length === 0) return true;
    return !!dia && d.includes(dia);
  }

  async function alternarDia(p: ProgramaAluno, d: string) {
    const atuais = diasDe(p);
    const novos = atuais.includes(d) ? atuais.filter((x) => x !== d) : [...atuais, d];
    const ordenados = DIAS_CURTOS.map((x) => x.key).filter((k) => novos.includes(k));
    await salvar(p, { dias: ordenados.join(",") || null });
  }

  function alternarDiaNovo(d: string) {
    setDiasNovo((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  function chave(p: ProgramaAluno) {
    return `${p.id}:${p.sessao_atual}`;
  }

  function sessoesDo(programa: string) {
    return sessoes
      .filter((s) => s.tipo === programa && s.nivel)
      .sort((a, b) => (a.nivel || 0) - (b.nivel || 0));
  }

  const nomesProgramas = Array.from(new Set(sessoes.map((s) => s.tipo).filter(Boolean) as string[])).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

  function setTempo(p: ProgramaAluno, linha: number, valor: string) {
    const k = chave(p);
    const novo = { ...(tempos[k] || {}), [linha]: formatarTempo(valor) };
    setTempos((prev) => ({ ...prev, [k]: novo }));
    try {
      window.localStorage.setItem(`prog-tempos-${k}`, JSON.stringify(novo));
    } catch {
      // sem problema
    }
  }

  function somaLinhas(p: ProgramaAluno) {
    const t = tempos[chave(p)] || {};
    return Object.entries(t)
      .filter(([n]) => Number(n) >= 1)
      .reduce((acc, [, v]) => acc + emSegundos(v), 0);
  }

  async function salvarFicha(campo: keyof Ficha, valor: string) {
    const nova = { ...ficha, [campo]: valor };
    setFicha(nova);
    setFichaMsg("");
    const { error } = await supabase.from("athlete_fichas").upsert(
      {
        athlete_id: athleteId,
        objetivo: nova.objetivo || null,
        dias_semana: nova.dias_semana ? Number(nova.dias_semana) : null,
        corrida: nova.corrida || null,
        dor: nova.dor || null,
        obs: nova.obs || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "athlete_id" }
    );
    setFichaMsg(error ? "Erro ao salvar: " + error.message : "✓ Salvo");
  }

  async function salvar(p: ProgramaAluno, campos: Partial<ProgramaAluno>) {
    setMeus((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...campos } : x)));
    await supabase
      .from("athlete_programas")
      .update({ ...campos, updated_at: new Date().toISOString() })
      .eq("id", p.id);
  }

  async function marcarFeito(p: ProgramaAluno) {
    const lista = sessoesDo(p.programa);
    const proxima = lista.find((s) => (s.nivel || 0) > p.sessao_atual);

    const k = chave(p);
    const digitados = tempos[k] || {};
    const linhas: Record<string, string> = {};
    Object.entries(digitados).forEach(([n, v]) => {
      if (Number(n) >= 1 && v) linhas[n] = v;
    });
    const soma = somaLinhas(p);
    const total = soma > 0 ? formatarTotal(soma) : digitados[0] || "";

    const completo = await supabase.from("programa_registros").insert({
      athlete_id: athleteId,
      programa: p.programa,
      sessao: p.sessao_atual,
      tempos: Object.keys(linhas).length > 0 ? linhas : null,
      tempo_total: total || null,
    });
    if (completo.error) {
      await supabase.from("programa_registros").insert({ athlete_id: athleteId, programa: p.programa, sessao: p.sessao_atual });
    }
    setRegistros((prev) => [
      { programa: p.programa, sessao: p.sessao_atual, tempo_total: total || null, feito_em: new Date().toISOString() },
      ...prev,
    ]);

    try {
      window.localStorage.removeItem(`prog-tempos-${k}`);
    } catch {
      // sem problema
    }

    if (proxima) {
      await salvar(p, { sessao_atual: proxima.nivel as number, ultima_feita_em: hojeLocal() });
    } else {
      await salvar(p, { concluido: true, ultima_feita_em: hojeLocal() });
    }
  }

  async function mover(p: ProgramaAluno, direcao: 1 | -1) {
    const lista = sessoesDo(p.programa);
    const alvo =
      direcao === 1
        ? lista.find((s) => (s.nivel || 0) > p.sessao_atual)
        : [...lista].reverse().find((s) => (s.nivel || 0) < p.sessao_atual);
    if (!alvo) return;
    await salvar(p, { sessao_atual: alvo.nivel as number, concluido: false, ultima_feita_em: null });
  }

  async function encerrar(p: ProgramaAluno) {
    const ok = window.confirm(`Encerrar o programa ${p.programa} para esse aluno?`);
    if (!ok) return;
    await supabase.from("athlete_programas").update({ ativo: false }).eq("id", p.id);
    setMeus((prev) => prev.filter((x) => x.id !== p.id));
  }

  async function iniciar() {
    setAviso("");
    if (!novoPrograma || !novaSessao) {
      setAviso("Escolha o programa e a sessão de início.");
      return;
    }
    if (meus.some((m) => m.programa === novoPrograma)) {
      setAviso("Esse aluno já está nesse programa.");
      return;
    }
    const { data, error } = await supabase
      .from("athlete_programas")
      .insert({
        athlete_id: athleteId,
        programa: novoPrograma,
        sessao_atual: Number(novaSessao),
        dias: DIAS_CURTOS.map((x) => x.key).filter((k) => diasNovo.includes(k)).join(",") || null,
      })
      .select()
      .single();
    if (error || !data) {
      setAviso("Não consegui iniciar: " + (error?.message || "sem resposta"));
      return;
    }
    setMeus((prev) => [...prev, data as ProgramaAluno]);
    setNovoPrograma("");
    setNovaSessao("");
    setDiasNovo([]);
    setAviso("✓ Programa iniciado");
    setMostrarAdd(false);
  }

  if (!carregado) return null;
  const visiveis = meus.filter(noDia);
  if (!editable && visiveis.length === 0) return null;

  const inputStyle = { background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" };
  const hoje = hojeLocal();

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-[12.5px] font-extrabold" style={{ color: "#a78bfa" }}>
          🏁 Programas
        </div>
        {editable && (
          <div className="flex gap-2">
            <button
              onClick={() => setMostrarFicha((v) => !v)}
              className="px-3 py-1.5 rounded-full text-[12px] font-extrabold"
              style={{
                background: mostrarFicha ? "rgba(204,255,0,0.14)" : "#18191c",
                color: "#ccff00",
                border: "1px solid rgba(204,255,0,0.3)",
              }}
            >
              📋 Ficha{ficha.objetivo ? ` · ${ficha.objetivo}` : ""}
            </button>
            <button
              onClick={() => {
                setMostrarAdd((v) => !v);
                if (!mostrarAdd && dia) setDiasNovo([dia]);
              }}
              title="Iniciar programa"
              className="flex items-center justify-center rounded-full font-extrabold"
              style={{
                width: 32,
                height: 32,
                fontSize: 18,
                background: mostrarAdd ? "#a78bfa" : "#18191c",
                color: mostrarAdd ? "#1a1030" : "#a78bfa",
                border: "1px solid rgba(167,139,250,0.45)",
              }}
            >
              {mostrarAdd ? "×" : "+"}
            </button>
          </div>
        )}
      </div>

      {editable && mostrarFicha && (
        <div className="card p-4 mb-3" style={{ border: "1px solid rgba(204,255,0,0.25)" }}>
          <div className="flex flex-col gap-3 mt-3">
            <div>
              <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Objetivo principal</label>
              <select
                value={ficha.objetivo}
                onChange={(e) => salvarFicha("objetivo", e.target.value)}
                className="w-full px-2 py-2.5 rounded-lg text-sm font-bold"
                style={inputStyle}
              >
                <option value="">Escolha…</option>
                {OBJETIVOS.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Dias de treino por semana</label>
                <select
                  value={ficha.dias_semana}
                  onChange={(e) => salvarFicha("dias_semana", e.target.value)}
                  className="w-full px-2 py-2.5 rounded-lg text-sm font-bold"
                  style={inputStyle}
                >
                  <option value="">Escolha…</option>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={String(n)}>{n} {n === 1 ? "dia" : "dias"}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Nível de corrida</label>
                <select
                  value={ficha.corrida}
                  onChange={(e) => salvarFicha("corrida", e.target.value)}
                  className="w-full px-2 py-2.5 rounded-lg text-sm font-bold"
                  style={inputStyle}
                >
                  <option value="">Escolha…</option>
                  {NIVEIS_CORRIDA.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1" style={{ color: "#ef4444" }}>Dor ou lesão (onde?)</label>
              <input
                key={`dor-${ficha.dor}`}
                defaultValue={ficha.dor}
                onBlur={(e) => { if (e.target.value !== ficha.dor) salvarFicha("dor", e.target.value); }}
                placeholder="Ex: joelho direito, lombar. Deixe vazio se não tem"
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={inputStyle}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Observações</label>
              <textarea
                key={`obs-${ficha.obs}`}
                defaultValue={ficha.obs}
                onBlur={(e) => { if (e.target.value !== ficha.obs) salvarFicha("obs", e.target.value); }}
                rows={3}
                placeholder="Rotina, restrições, o que o aluno pediu..."
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={inputStyle}
              />
            </div>
            {fichaMsg && (
              <div className="text-[11px] font-bold" style={{ color: fichaMsg.startsWith("✓") ? "#22c55e" : "#ef4444" }}>
                {fichaMsg}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {visiveis.map((p) => {
          const lista = sessoesDo(p.programa);
          const atual = lista.find((s) => s.nivel === p.sessao_atual);
          const posicao = lista.findIndex((s) => s.nivel === p.sessao_atual) + 1;
          const total = lista.length;
          const feitoHoje = p.ultima_feita_em === hoje;
          const pct = total > 0 ? Math.round(((p.concluido ? total : posicao - 1) / total) * 100) : 0;
          const comTempo = PROGRAMAS_COM_TEMPO.includes(p.programa);
          const digitados = tempos[chave(p)] || {};
          const soma = somaLinhas(p);
          const historico = registros.filter((r) => r.programa === p.programa);
          const linhasVisiveis = atual
            ? SLOTS.filter((n) => atual[`ex${n}_mov`] || atual[`ex${n}_sr`])
            : [];

          return (
            <div key={p.id} className="card p-4" style={{ border: "1px solid rgba(167,139,250,0.35)" }}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="font-extrabold text-[16px]" style={{ color: "#a78bfa" }}>
                  {p.programa}
                </h3>
                <span className="text-[11px] font-extrabold" style={{ color: "#9a9a9f" }}>
                  {p.concluido ? "Concluído" : `Sessão ${posicao > 0 ? posicao : "?"} de ${total}`}
                </span>
              </div>

              <div className="rounded-full mb-3" style={{ height: 6, background: "#1f2024" }}>
                <div className="rounded-full" style={{ height: 6, width: `${pct}%`, background: "#a78bfa" }} />
              </div>

              {p.concluido ? (
                <div className="text-sm font-bold text-center py-4" style={{ color: "#22c55e" }}>
                  🏆 Programa concluído! Parabéns.
                </div>
              ) : !atual ? (
                <div className="text-sm text-center py-4" style={{ color: "#6c6c72" }}>
                  Essa sessão ainda não foi montada na biblioteca.
                </div>
              ) : (
                <>
                  <div className="font-extrabold text-[14px] mb-1" style={{ color: "#f2f2f0" }}>{atual.titulo}</div>
                  {atual.descricao && (
                    <p className="text-xs mb-3" style={{ color: "#9a9a9f", lineHeight: 1.5 }}>{atual.descricao}</p>
                  )}

                  {comTempo && (
                    <div className="flex gap-3 mb-2 text-[10.5px] font-extrabold">
                      <span style={{ color: CORES.run }}>■ Run</span>
                      <span style={{ color: CORES.estacao }}>■ Estação</span>
                      <span style={{ color: "#9a9a9f" }}>⏱ Anote o tempo de cada linha</span>
                    </div>
                  )}

                  <div className="flex flex-col gap-2 mb-3">
                    {linhasVisiveis.map((n, i) => {
                      const mov = atual[`ex${n}_mov`] || "";
                      const sr = atual[`ex${n}_sr`] || "";
                      const rest = atual[`ex${n}_rest`] || "";
                      const tipoL = tipoLinha(mov);
                      const cor = CORES[tipoL];
                      const rastreia = comTempo && tipoL !== "pausa";
                      return (
                        <div
                          key={n}
                          className="flex items-center gap-3 rounded-lg p-3"
                          style={{
                            background: "#101012",
                            border: `1px solid ${cor}33`,
                            borderLeft: `4px solid ${cor}`,
                          }}
                        >
                          <div
                            className="flex-shrink-0 flex items-center justify-center"
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 13,
                              background: `${cor}22`,
                              color: cor,
                              fontSize: 12,
                              fontWeight: 800,
                            }}
                          >
                            {i + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-extrabold leading-tight" style={{ color: "#f2f2f0", fontSize: 18 }}>
                              {sr}
                            </div>
                            <div className="text-[12.5px] font-bold" style={{ color: cor }}>
                              {mov}
                            </div>
                            {rest && (
                              <div className="text-[11px]" style={{ color: "#9a9a9f" }}>
                                Descanso {rest}
                              </div>
                            )}
                          </div>
                          {rastreia && (
                            <input
                              inputMode="numeric"
                              placeholder="0:00"
                              value={digitados[n] || ""}
                              onChange={(e) => setTempo(p, n, e.target.value)}
                              title="Seu tempo (minutos:segundos)"
                              className="flex-shrink-0 rounded-md text-center font-extrabold"
                              style={{ ...inputStyle, width: 70, height: 36, fontSize: 14, color: "#ccff00" }}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setVideoAberto({ s: atual, n })}
                            title="Ver vídeo"
                            className="flex-shrink-0 flex items-center justify-center rounded-md"
                            style={{
                              width: 34,
                              height: 34,
                              fontSize: 15,
                              background: atual[`ex${n}_video`] ? "rgba(34,197,94,0.14)" : "#1f2024",
                              border: `1px solid ${atual[`ex${n}_video`] ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.16)"}`,
                            }}
                          >
                            🎥
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {comTempo && (
                    <div
                      className="flex items-center justify-between rounded-lg p-3 mb-3"
                      style={{ background: "rgba(204,255,0,0.06)", border: "1px solid rgba(204,255,0,0.25)" }}
                    >
                      <span className="text-[12.5px] font-extrabold" style={{ color: "#ccff00" }}>
                        ⏱ Tempo total
                      </span>
                      {soma > 0 ? (
                        <span className="font-extrabold" style={{ color: "#ccff00", fontSize: 20 }}>
                          {formatarTotal(soma)}
                        </span>
                      ) : (
                        <input
                          inputMode="numeric"
                          placeholder="0:00"
                          value={digitados[0] || ""}
                          onChange={(e) => setTempo(p, 0, e.target.value)}
                          title="Se preferir, digite só o tempo total"
                          className="rounded-md text-center font-extrabold"
                          style={{ ...inputStyle, width: 90, height: 36, fontSize: 14, color: "#ccff00" }}
                        />
                      )}
                    </div>
                  )}

                  {feitoHoje ? (
                    <div className="text-[12px] font-bold text-center py-2" style={{ color: "#22c55e" }}>
                      ✓ Sessão de hoje feita. A próxima já está liberada pra amanhã.
                    </div>
                  ) : (
                    <button
                      onClick={() => marcarFeito(p)}
                      className="w-full py-3 rounded-lg font-extrabold text-sm"
                      style={{ background: "#22c55e", color: "#052e12", border: "none" }}
                    >
                      ✓ Fiz essa sessão
                    </button>
                  )}
                </>
              )}

              {historico.length > 0 && (
                <details className="mt-3">
                  <summary className="text-[12px] font-extrabold cursor-pointer" style={{ color: "#9a9a9f" }}>
                    📈 Histórico ({historico.length})
                  </summary>
                  <div className="flex flex-col gap-1 mt-2">
                    {historico.slice(0, 12).map((r, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-[12px] px-3 py-2 rounded-md"
                        style={{ background: "#101012", color: "#f2f2f0" }}
                      >
                        <span>
                          Sessão {r.sessao} <span style={{ color: "#6c6c72" }}>· {dataCurta(r.feito_em)}</span>
                        </span>
                        <span className="font-extrabold" style={{ color: r.tempo_total ? "#ccff00" : "#6c6c72" }}>
                          {r.tempo_total ? `⏱ ${r.tempo_total}` : "✓"}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {editable && (
                <div className="mt-3">
                  <div className="text-[11px] font-bold mb-1" style={{ color: "#9a9a9f" }}>
                    Dias que o aluno faz {p.programa} {diasDe(p).length === 0 ? "(nenhum escolhido: aparece em todos)" : ""}
                  </div>
                  <div className="flex gap-1">
                    {DIAS_CURTOS.map((d) => {
                      const on = diasDe(p).includes(d.key);
                      return (
                        <button
                          key={d.key}
                          onClick={() => alternarDia(p, d.key)}
                          className="flex-1 py-1.5 rounded-md text-[11px] font-extrabold"
                          style={{
                            background: on ? "rgba(167,139,250,0.2)" : "#18191c",
                            color: on ? "#a78bfa" : "#6c6c72",
                            border: `1px solid ${on ? "rgba(167,139,250,0.5)" : "rgba(255,255,255,0.09)"}`,
                          }}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {editable && (
                <div className="flex gap-2 mt-3">
                  <button onClick={() => mover(p, -1)} className="flex-1 py-2 rounded-lg text-[12px] font-bold" style={{ background: "#18191c", color: "#9a9a9f", border: "1px solid rgba(255,255,255,0.09)" }}>
                    ‹ Voltar sessão
                  </button>
                  <button onClick={() => mover(p, 1)} className="flex-1 py-2 rounded-lg text-[12px] font-bold" style={{ background: "#18191c", color: "#9a9a9f", border: "1px solid rgba(255,255,255,0.09)" }}>
                    Avançar ›
                  </button>
                  <button onClick={() => encerrar(p)} className="py-2 px-3 rounded-lg text-[12px] font-bold" style={{ background: "#18191c", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)" }}>
                    Encerrar
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {editable && mostrarAdd && (
        <div className="card p-4 mt-3">
