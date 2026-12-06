"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import VideoModal from "@/components/VideoModal";

const EX_SLOTS = [1, 2, 3, 4, 5, 6];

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
};

function hojeLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}

export default function ProgramasPanel({ athleteId, editable }: { athleteId: string; editable: boolean }) {
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [meus, setMeus] = useState<ProgramaAluno[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [novoPrograma, setNovoPrograma] = useState("");
  const [novaSessao, setNovaSessao] = useState("");
  const [aviso, setAviso] = useState("");
  const [videoAberto, setVideoAberto] = useState<{ s: Sessao; n: number } | null>(null);

  useEffect(() => {
    (async () => {
      const [{ data: tpl }, { data: prog }] = await Promise.all([
        supabase.from("treinador_templates").select("*").eq("categoria", "programa"),
        supabase.from("athlete_programas").select("*").eq("athlete_id", athleteId).eq("ativo", true).order("created_at"),
      ]);
      setSessoes((tpl as Sessao[]) || []);
      setMeus((prog as ProgramaAluno[]) || []);
      setCarregado(true);
    })();
  }, [athleteId]);

  function sessoesDo(programa: string) {
    return sessoes
      .filter((s) => s.tipo === programa && s.nivel)
      .sort((a, b) => (a.nivel || 0) - (b.nivel || 0));
  }

  const nomesProgramas = Array.from(new Set(sessoes.map((s) => s.tipo).filter(Boolean) as string[])).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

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
    await supabase.from("programa_registros").insert({ athlete_id: athleteId, programa: p.programa, sessao: p.sessao_atual });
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
      .insert({ athlete_id: athleteId, programa: novoPrograma, sessao_atual: Number(novaSessao) })
      .select()
      .single();
    if (error || !data) {
      setAviso("Não consegui iniciar: " + (error?.message || "sem resposta"));
      return;
    }
    setMeus((prev) => [...prev, data as ProgramaAluno]);
    setNovoPrograma("");
    setNovaSessao("");
    setAviso("✓ Programa iniciado");
  }

  if (!carregado) return null;
  if (!editable && meus.length === 0) return null;

  const inputStyle = { background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" };
  const hoje = hojeLocal();

  return (
    <div className="mb-4">
      <div className="text-[12.5px] font-extrabold mb-2" style={{ color: "#a78bfa" }}>
        🏁 Programas
      </div>

      <div className="flex flex-col gap-3">
        {meus.map((p) => {
          const lista = sessoesDo(p.programa);
          const atual = lista.find((s) => s.nivel === p.sessao_atual);
          const posicao = lista.findIndex((s) => s.nivel === p.sessao_atual) + 1;
          const total = lista.length;
          const feitoHoje = p.ultima_feita_em === hoje;
          const pct = total > 0 ? Math.round(((p.concluido ? total : posicao - 1) / total) * 100) : 0;

          return (
            <div key={p.id} className="card p-4" style={{ border: "1px solid rgba(167,139,250,0.35)" }}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="font-extrabold text-[15px]" style={{ color: "#a78bfa" }}>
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
                  <div className="font-extrabold text-[13px] mb-1" style={{ color: "#f2f2f0" }}>{atual.titulo}</div>
                  {atual.descricao && (
                    <p className="text-xs mb-3" style={{ color: "#9a9a9f" }}>{atual.descricao}</p>
                  )}
                  <div className="flex flex-col gap-2 mb-3">
                    {EX_SLOTS.filter((n) => atual[`ex${n}_mov`]).map((n) => (
                      <div key={n} className="p-3 rounded-lg" style={{ background: "#101012", border: "1px solid rgba(255,255,255,0.08)" }}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[11px] font-extrabold" style={{ color: "#a78bfa" }}>{atual[`ex${n}_sr`]}</span>
                          <span className="text-sm font-semibold flex-1" style={{ color: "#f2f2f0" }}>{atual[`ex${n}_mov`]}</span>
                          <button
                            type="button"
                            onClick={() => setVideoAberto({ s: atual, n })}
                            title="Ver vídeo"
                            className="flex-shrink-0 flex items-center justify-center rounded-md"
                            style={{
                              width: 32,
                              height: 32,
                              fontSize: 15,
                              background: atual[`ex${n}_video`] ? "rgba(34,197,94,0.14)" : "#1f2024",
                              border: `1px solid ${atual[`ex${n}_video`] ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.16)"}`,
                            }}
                          >
                            🎥
                          </button>
                        </div>
                        {atual[`ex${n}_rest`] && (
                          <div className="text-[11px]" style={{ color: "#9a9a9f" }}>REST {atual[`ex${n}_rest`]}</div>
                        )}
                      </div>
                    ))}
                  </div>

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

      {editable && (
        <div className="card p-4 mt-3">
          <h3 className="font-extrabold text-[14px] mb-3" style={{ color: "#a78bfa" }}>+ Iniciar programa</h3>
          {nomesProgramas.length === 0 ? (
            <div className="text-[12px]" style={{ color: "#6c6c72" }}>
              Nenhum programa na biblioteca ainda. Crie na aba Programas da 🗂️ Biblioteca.
            </div>
          ) : (
            <>
              <div className="flex gap-2 mb-3">
                <select
                  value={novoPrograma}
                  onChange={(e) => { setNovoPrograma(e.target.value); setNovaSessao(""); }}
                  className="flex-1 px-2 py-2.5 rounded-lg text-sm font-bold"
                  style={inputStyle}
                >
                  <option value="">Programa…</option>
                  {nomesProgramas.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <select
                  value={novaSessao}
                  onChange={(e) => setNovaSessao(e.target.value)}
                  className="flex-1 px-2 py-2.5 rounded-lg text-sm font-bold"
                  style={inputStyle}
                >
                  <option value="">Começa em…</option>
                  {sessoesDo(novoPrograma).map((s) => (
                    <option key={s.id} value={String(s.nivel)}>Sessão {s.nivel}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={iniciar}
                className="w-full py-3 rounded-lg font-extrabold text-sm"
                style={{ background: "#a78bfa", color: "#1a1030", border: "none" }}
              >
                Iniciar programa
              </button>
            </>
          )}
          {aviso && (
            <div className="text-[11px] font-bold mt-2" style={{ color: aviso.startsWith("✓") ? "#22c55e" : "#ef4444" }}>
              {aviso}
            </div>
          )}
        </div>
      )}

      {videoAberto && (
        <VideoModal
          title={`${videoAberto.s.titulo} · Exercício ${videoAberto.n}`}
          initialUrl={videoAberto.s[`ex${videoAberto.n}_video`] || ""}
          editable={false}
          onClose={() => setVideoAberto(null)}
          onSave={() => {}}
        />
      )}
    </div>
  );
}
