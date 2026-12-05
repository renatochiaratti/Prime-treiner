"use client";

import { useState, type ReactNode } from "react";
import EvolucaoCorporal from "@/components/EvolucaoCorporal";
import GppTestes from "@/components/GppTestes";

function Bloco({
  titulo,
  subtitulo,
  cor,
  aberto,
  onToggle,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  cor: string;
  aberto: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl" style={{ background: "#18191c", border: `1.5px solid ${aberto ? cor : "rgba(255,255,255,0.09)"}` }}>
      <button onClick={onToggle} className="w-full flex items-center justify-between text-left px-4 py-3.5">
        <div style={{ minWidth: 0 }}>
          <div style={{ color: cor, fontWeight: 800, fontSize: 14 }}>{titulo}</div>
          {subtitulo && <div style={{ color: "#6c6c72", fontSize: 11, marginTop: 2 }}>{subtitulo}</div>}
        </div>
        <span style={{ color: "#9a9a9f", fontSize: 13 }}>{aberto ? "▴" : "▾"}</span>
      </button>
      {aberto && <div className="px-3 pb-4">{children}</div>}
    </div>
  );
}

export default function TestesTab({ athleteId, mode }: { athleteId: string; mode: "coach" | "athlete" }) {
  const [corpoAberto, setCorpoAberto] = useState(false);
  const [gppAberto, setGppAberto] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Bloco
        titulo="Avaliação corporal"
        subtitulo="Bioimpedância, medidas e fotos"
        cor="#38bdf8"
        aberto={corpoAberto}
        onToggle={() => setCorpoAberto((v) => !v)}
      >
        <EvolucaoCorporal athleteId={athleteId} mode={mode} />
      </Bloco>

      <Bloco
        titulo="GPP (General Physical Preparation)"
        subtitulo="5 km Run · Fran · Cindy · CrossFit Total · Grace · Annie"
        cor="#f97316"
        aberto={gppAberto}
        onToggle={() => setGppAberto((v) => !v)}
      >
        <GppTestes athleteId={athleteId} mode={mode} />
      </Bloco>
    </div>
  );
}
