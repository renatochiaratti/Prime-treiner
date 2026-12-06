"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import type { RcpExtra, RcpCheck, AthleteFortalecimento } from "@/lib/types";
import VideoModal from "@/components/VideoModal";
import ProgramasPanel from "@/components/ProgramasPanel";

const DIAS = [
  { key: "seg", label: "Segunda" },
  { key: "ter", label: "Terça" },
  { key: "qua", label: "Quarta" },
  { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" },
  { key: "sab", label: "Sábado" },
  { key: "dom", label: "Domingo" },
];

const EX_SLOTS = [1, 2, 3, 4, 5, 6];

type Status = "amarelo" | "verde" | "vermelho";

const NEXT: Record<Status, Status> = {
  amarelo: "verde",
  verde: "vermelho",
  vermelho: "amarelo",
};

const STATUS_COLOR: Record<Status, string> = {
  amarelo: "#eab308",
  verde: "#22c55e",
  vermelho: "#ef4444",
};

export default function RcpExtrasPanel({
  athleteId,
  initialExtras,
  initialChecks,
  editable,
  onCrossfitSaved,
}: {
  athleteId: string;
  initialExtras: RcpExtra[];
  initialChecks: RcpCheck[];
  editable: boolean;
  onCrossfitSaved?: (dia: string, texto: string) => void;
}) {
  const [extras, setExtras] = useState<RcpExtra[]>(initialExtras);
  const [checks, setChecks] = useState<RcpCheck[]>(initialChecks);
  const [selectedDia, setSelectedDia] = useState<string | null>(null);
  const [extrasAberto, setExtrasAberto] = useState(false);
  const [fortalecimentos, setFortalecimentos] = useState<AthleteFortalecimento[]>([]);
  const [videoAberto, setVideoAberto] = useState<{ f: AthleteFortalecimento; n: number } | null>(null);

  // Treinos de fortalecimento / mobilidade colocados em cada dia
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("athlete_fortalecimentos")
        .select("*")
        .eq("athlete_id", athleteId)
        .order("position");
      setFortalecimentos((data as AthleteFortalecimento[]) || []);
    })();
  }, [athleteId]);

  function doDia(dia: string) {
    return fortalecimentos.filter((f) => (f as any).dia === dia);
  }

  async function salvarVideo(f: AthleteFortalecimento, n: number, url: string) {
    const campo = `ex${n}_video`;
    setFortalecimentos((prev) => prev.map((x) => (x.id === f.id ? ({ ...x, [campo]: url } as AthleteFortalecimento) : x)));
    await supabase.from("athlete_fortalecimentos").update({ [campo]: url }).eq("id", f.id);
  }

  function getExtra(dia: string) {
    return extras.find((e) => e.dia === dia);
  }

  async function saveField(dia: string, field: "texto" | "crossfit_texto", value: string) {
    const existing = getExtra(dia);
    if (existing) {
      setExtras((prev) => prev.map((e) => (e.id === existing.id ? { ...e, [field]: value } : e)));
      await supabase.from("rcp_extras").update({ [field]: value }).eq("id", existing.id);
    } else {
      const { data } = await supabase
        .from("rcp_extras")
        .insert({ athlete_id: athleteId, dia, [field]: value })
        .select()
        .single();
      if (data) setExtras((prev) => [...prev, data as RcpExtra]);
    }
    if (field === "crossfit_texto" && onCrossfitSaved) {
      onCrossfitSaved(dia, value);
    }
  }

  function getStatus(dia: string): Status {
    return (checks.find((c) => c.dia === dia)?.status as Status) || "amarelo";
  }

  async function toggleStatus(dia: string, e: React.MouseEvent) {
    e.stopPropagation();
    const existing = checks.find((c) => c.dia === dia);
    const novo = NEXT[getStatus(dia)];
    if (existing) {
      setChecks((prev) => prev.map((c) => (c.id === existing.id ? { ...c, status: novo } : c)));
      await supabase.from("rcp_checks").update({ status: novo }).eq("id", existing.id);
    } else {
      const { data } = await supabase
        .from("rcp_checks")
        .insert({ athlete_id: athleteId, dia, status: novo })
        .select()
        .single();
      if (data) setChecks((prev) => [...prev, data as RcpCheck]);
    }
  }

  const diaLabel = DIAS.find((d) => d.key === selectedDia)?.label;
  const extraSelecionado = selectedDia ? getExtra(selectedDia) : undefined;
  const fortDoDiaSelecionado = selectedDia ? doDia(selectedDia) : [];

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {DIAS.map((d) => {
          const hasText = !!getExtra(d.key)?.texto || !!getExtra(d.key)?.crossfit_texto || doDia(d.key).length > 0;
          const status = getStatus(d.key);
          const isSelected = selectedDia === d.key;
          return (
            <button
              key={d.key}
              onClick={() => { setSelectedDia(d.key); setExtrasAberto(false); }}
              className="relative rounded-xl overflow-hidden flex items-stretch"
              style={{
                height: 52,
                background: isSelected ? "rgba(34,197,94,0.14)" : "#18191c",
                border: `1.5px solid ${isSelected ? "rgba(34,197,94,0.4)" : hasText ? "rgba(34,197,94,0.35)" : "rgba(255,255,255,0.09)"}`,
              }}
            >
              <span
                className="flex-1 flex items-center px-3 text-[13px] font-extrabold text-left"
                style={{ color: isSelected ? "#22c55e" : hasText ? "#22c55e" : "#9a9a9f" }}
              >
                {d.label}
              </span>
              <span
                onClick={(e) => toggleStatus(d.key, e)}
                style={{
                  width: 18,
                  flexShrink: 0,
                  background: STATUS_COLOR[status],
                  cursor: "pointer",
                }}
              />
            </button>
          );
        })}
      </div>

      {selectedDia ? (
        <div className="flex flex-col gap-3">
          <div className="card p-4">
            <h3 className="font-extrabold text-[14px] mb-3" style={{ color: "#ccff00" }}>
              {diaLabel} · Treino de CrossFit da semana
            </h3>
            {editable ? (
              <textarea
                key={`cf-${selectedDia}`}
                defaultValue={extraSelecionado?.crossfit_texto || ""}
                onBlur={(e) => saveField(selectedDia, "crossfit_texto", e.target.value)}
                rows={10}
                placeholder="Escreva aqui o treino de CrossFit do dia..."
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={{ background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" }}
              />
            ) : extraSelecionado?.crossfit_texto ? (
              <div className="text-sm whitespace-pre-wrap" style={{ color: "#f2f2f0" }}>
                {extraSelecionado.crossfit_texto}
              </div>
            ) : (
              <div className="text-sm" style={{ color: "#6c6c72" }}>
                Nenhum treino de CrossFit registrado para este dia.
              </div>
            )}
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between gap-2" style={{ marginBottom: extrasAberto ? 12 : 0 }}>
              <h3 className="font-extrabold text-[14px]" style={{ color: "#22c55e" }}>
                {diaLabel} · Atividades extras
                {!extrasAberto && (!!extraSelecionado?.texto || fortDoDiaSelecionado.length > 0) && (
                  <span style={{ color: "#6c6c72", fontWeight: 700, fontSize: 11 }}> · tem conteúdo</span>
                )}
              </h3>
              <button
                onClick={() => setExtrasAberto((v) => !v)}
                title={extrasAberto ? "Fechar" : "Abrir atividades extras"}
                className="flex-shrink-0 flex items-center justify-center rounded-full font-extrabold"
                style={{
                  width: 32,
                  height: 32,
                  fontSize: 18,
                  background: extrasAberto ? "#22c55e" : "#18191c",
                  color: extrasAberto ? "#052e12" : "#22c55e",
                  border: "1px solid rgba(34,197,94,0.45)",
                }}
              >
                {extrasAberto ? "×" : "+"}
              </button>
            </div>
            {extrasAberto && (
            <>
            {fortDoDiaSelecionado.map((f) => (
              <div key={f.id} className="mb-4 p-3 rounded-lg" style={{ background: "#101012", border: "1px solid rgba(249,115,22,0.35)" }}>
                <h4 className="font-extrabold text-[13px] mb-1" style={{ color: "#f97316" }}>
                  {f.titulo}
                </h4>
                {f.descricao && (
                  <p className="text-xs mb-3" style={{ color: "#9a9a9f" }}>{f.descricao}</p>
                )}
                <div className="flex flex-col gap-2">
                  {EX_SLOTS.filter((n) => (f as any)[`ex${n}_mov`]).map((n) => (
                    <div key={n} className="p-3 rounded-lg" style={{ background: "#18191c", border: "1px solid rgba(255,255,255,0.08)" }}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[11px] font-extrabold" style={{ color: "#f97316" }}>{(f as any)[`ex${n}_sr`]}</span>
                        <span className="text-sm font-semibold flex-1" style={{ color: "#f2f2f0" }}>{(f as any)[`ex${n}_mov`]}</span>
                        <button
                          type="button"
                          onClick={() => setVideoAberto({ f, n })}
                          title="Ver vídeo"
                          className="flex-shrink-0 flex items-center justify-center rounded-md"
                          style={{
                            width: 32,
                            height: 32,
                            fontSize: 15,
                            background: (f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.14)" : "#1f2024",
                            border: `1px solid ${(f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.16)"}`,
                          }}
                        >
                          🎥
                        </button>
                      </div>
                      {(f as any)[`ex${n}_rest`] && (
                        <div className="text-[11px]" style={{ color: "#9a9a9f" }}>REST {(f as any)[`ex${n}_rest`]}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {editable ? (
              <textarea
                key={`ex-${selectedDia}`}
                defaultValue={extraSelecionado?.texto || ""}
                onBlur={(e) => saveField(selectedDia, "texto", e.target.value)}
                rows={10}
                placeholder="Escreva aqui as atividades extras deste dia..."
                className="w-full px-3 py-2.5 rounded-lg text-sm"
                style={{ background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" }}
              />
            ) : extraSelecionado?.texto ? (
              <div className="text-sm whitespace-pre-wrap" style={{ color: "#f2f2f0" }}>
                {extraSelecionado.texto}
              </div>
            ) : fortDoDiaSelecionado.length === 0 ? (
              <div className="text-sm" style={{ color: "#6c6c72" }}>
                Nenhuma atividade extra registrada para este dia.
              </div>
            ) : null}
            </>
            )}
            <div className="flex gap-4 justify-center text-[11px] font-bold mt-3">
              <span style={{ color: "#22c55e" }}>■ Feito</span>
              <span style={{ color: "#eab308" }}>■ Em espera</span>
              <span style={{ color: "#ef4444" }}>■ Não feito</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center text-sm py-8" style={{ color: "#6c6c72" }}>
          {editable ? "Clica em um dia da semana pra escrever." : "Toque em um dia da semana pra ver."}
        </div>
      )}

      <div className="mt-5">
        <ProgramasPanel athleteId={athleteId} editable={editable} dia={selectedDia} />
      </div>

      {videoAberto && (
        <VideoModal
          title={`${videoAberto.f.titulo} · Exercício ${videoAberto.n}`}
          initialUrl={(videoAberto.f as any)[`ex${videoAberto.n}_video`] || ""}
          editable={editable}
          onClose={() => setVideoAberto(null)}
          onSave={(url) => salvarVideo(videoAberto.f, videoAberto.n, url)}
        />
      )}
    </div>
  );
}
