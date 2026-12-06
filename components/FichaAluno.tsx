"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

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

export default function FichaAluno({ athleteId }: { athleteId: string }) {
  const [ficha, setFicha] = useState<Ficha>(FICHA_VAZIA);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("athlete_fichas").select("*").eq("athlete_id", athleteId).maybeSingle();
      if (data) {
        setFicha({
          objetivo: (data as any).objetivo || "",
          dias_semana: (data as any).dias_semana ? String((data as any).dias_semana) : "",
          corrida: (data as any).corrida || "",
          dor: (data as any).dor || "",
          obs: (data as any).obs || "",
        });
      }
    })();
  }, [athleteId]);

  async function salvar(campo: keyof Ficha, valor: string) {
    const nova = { ...ficha, [campo]: valor };
    setFicha(nova);
    setMsg("");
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
    setMsg(error ? "Erro ao salvar: " + error.message : "✓ Salvo");
  }

  const inputStyle = { background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" };

  return (
    <div className="card p-4 mb-3" style={{ border: "1px solid rgba(204,255,0,0.25)" }}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Objetivo principal</label>
          <select
            value={ficha.objetivo}
            onChange={(e) => salvar("objetivo", e.target.value)}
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
              onChange={(e) => salvar("dias_semana", e.target.value)}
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
              onChange={(e) => salvar("corrida", e.target.value)}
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
            onBlur={(e) => { if (e.target.value !== ficha.dor) salvar("dor", e.target.value); }}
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
            onBlur={(e) => { if (e.target.value !== ficha.obs) salvar("obs", e.target.value); }}
            rows={3}
            placeholder="Rotina, restrições, o que o aluno pediu..."
            className="w-full px-3 py-2.5 rounded-lg text-sm"
            style={inputStyle}
          />
        </div>
        {msg && (
          <div className="text-[11px] font-bold" style={{ color: msg.startsWith("✓") ? "#22c55e" : "#ef4444" }}>
            {msg}
          </div>
        )}
      </div>
    </div>
  );
}
