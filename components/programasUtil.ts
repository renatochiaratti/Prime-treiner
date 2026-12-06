// Funções e constantes de apoio dos programas

export const ESTACOES = [
  "skierg",
  "sled push",
  "sled pull",
  "burpee broad jump",
  "rowing",
  "farmers carry",
  "sandbag lunges",
  "wall balls",
];

export const DIAS_CURTOS = [
  { key: "seg", label: "Seg" },
  { key: "ter", label: "Ter" },
  { key: "qua", label: "Qua" },
  { key: "qui", label: "Qui" },
  { key: "sex", label: "Sex" },
  { key: "sab", label: "Sáb" },
  { key: "dom", label: "Dom" },
];

export type TipoLinha = "run" | "estacao" | "pausa" | "outro";

export const CORES: Record<TipoLinha, string> = {
  run: "#3b82f6",
  estacao: "#f97316",
  pausa: "#6c6c72",
  outro: "#a78bfa",
};

export function tipoLinha(mov: string): TipoLinha {
  const m = (mov || "").toLowerCase().trim();
  if (m.startsWith("aquec") || m.startsWith("desaquec")) return "pausa";
  if (m === "run" || m.startsWith("run ") || m.startsWith("corrida")) return "run";
  if (ESTACOES.some((e) => m.startsWith(e))) return "estacao";
  return "outro";
}

export function hojeLocal() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}

// "530" -> "5:30"
export function formatarTempo(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 5);
  if (d.length <= 2) return d;
  return `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
}

export function emSegundos(t: string) {
  if (!t) return 0;
  if (!t.includes(":")) return Number(t) || 0;
  const partes = t.split(":");
  const s = Number(partes.pop()) || 0;
  const m = Number(partes.pop()) || 0;
  const h = Number(partes.pop()) || 0;
  return h * 3600 + m * 60 + s;
}

export function formatarTotal(seg: number) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const dois = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${m}:${dois(s)}`;
}

export function dataCurta(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
}
