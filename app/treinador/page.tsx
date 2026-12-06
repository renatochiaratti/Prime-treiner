"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import type { TreinadorTemplate, TreinadorRcpBloco } from "@/lib/types";
import VideoModal from "@/components/VideoModal";

const SEMANAS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const EX_SLOTS = [1, 2, 3, 4, 5, 6];
const TIPOS = ["Mobilidade", "Fortalecimento"] as const;
const NIVEIS = [1, 2, 3, 4, 5];
const ORDEM_REGIOES = [
  "Ombro",
  "Coluna torácica",
  "Cotovelo (epicondilite)",
  "Punho e antebraço",
  "Quadril",
  "Glúteo",
  "Posterior e glúteo",
  "Posterior de coxa",
  "Joelho",
  "Tornozelo",
  "Core e lombar",
  "Puxada (pull-up)",
];

type Secao = "rcp" | "Mobilidade" | "Fortalecimento" | "Programas";
const ORDEM_PROGRAMAS = ["Hyrox", "Abdômen", "Core completo", "Emagrecimento", "Corrida"];
type Tpl = TreinadorTemplate & { tipo?: string | null; regiao?: string | null; nivel?: number | null };

function normalizar(texto: string) {
  return (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function posicaoRegiao(nome: string) {
  const i = ORDEM_REGIOES.indexOf(nome);
  return i === -1 ? 999 : i;
}

export default function TreinadorPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<TreinadorTemplate[]>([]);
  const [rcpBlocos, setRcpBlocos] = useState<TreinadorRcpBloco[]>([]);
  const [secao, setSecao] = useState<Secao>("rcp");
  const [grupo, setGrupo] = useState<"Superior" | "Inferior">("Superior");
  const [semana, setSemana] = useState(1);
  const [regiao, setRegiao] = useState<string | null>(null);
  const [novaRegiao, setNovaRegiao] = useState("");
  const [videoAberto, setVideoAberto] = useState<{ f: TreinadorTemplate; n: number } | null>(null);
  const [avisos, setAvisos] = useState<Record<string, { ok: boolean; texto: string }>>({});
  const [programaSel, setProgramaSel] = useState<string | null>(null);
  const [novoPrograma, setNovoPrograma] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace("/coach/login"); return; }

      const [{ data: tpl }, { data: rcp }] = await Promise.all([
        supabase.from("treinador_templates").select("*").order("position", { ascending: true }),
        supabase.from("treinador_rcp_blocos").select("*"),
      ]);
      setTemplates((tpl as TreinadorTemplate[]) || []);
      setRcpBlocos((rcp as TreinadorRcpBloco[]) || []);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tipo atual (Mobilidade ou Fortalecimento) vem da aba escolhida lá em cima
  const tipo: string = secao === "rcp" || secao === "Programas" ? "Mobilidade" : secao;

  function setAviso(id: string, ok: boolean, texto: string) {
    setAvisos((prev) => ({ ...prev, [id]: { ok, texto } }));
  }

  async function criarTemplate(t: string, r: string, n: number) {
    const regiaoTxt = r.trim();
    if (!regiaoTxt) return;
    const titulo = `${t} de ${regiaoTxt.charAt(0).toLowerCase() + regiaoTxt.slice(1)} · Nível ${n}`;
    const total = templates.filter((x) => x.categoria === "fortalecimento").length;
    const { data, error } = await supabase
      .from("treinador_templates")
      .insert({ categoria: "fortalecimento", titulo, conteudo: "", position: total, tipo: t, regiao: regiaoTxt, nivel: n })
      .select()
      .single();
    if (error) {
      window.alert("Não consegui criar: " + error.message);
      return;
    }
    if (data) setTemplates((prev) => [...prev, data as TreinadorTemplate]);
  }

  async function addNivel() {
    if (!regiaoSel) return;
    const doGrupo = fortalecimentos.filter((t) => t.tipo === tipo && t.regiao === regiaoSel);
    const proximo = Math.max(0, ...doGrupo.map((t) => t.nivel || 0)) + 1;
    await criarTemplate(tipo, regiaoSel, proximo);
  }

  async function addRegiao() {
    const nome = novaRegiao.trim();
    if (!nome) return;
    await criarTemplate(tipo, nome, 1);
    setRegiao(nome);
    setNovaRegiao("");
  }

  async function criarSessao(programa: string, n: number) {
    const nome = programa.trim();
    if (!nome) return;
    const { data, error } = await supabase
      .from("treinador_templates")
      .insert({ categoria: "programa", titulo: `${nome} · Sessão ${n}`, conteudo: "", position: n, tipo: nome, nivel: n })
      .select()
      .single();
    if (error) {
      window.alert("Não consegui criar: " + error.message);
      return;
    }
    if (data) setTemplates((prev) => [...prev, data as TreinadorTemplate]);
  }

  async function addSessao() {
    if (!programaAtual) return;
    const proxima = Math.max(0, ...sessoesDoPrograma.map((t) => t.nivel || 0)) + 1;
    await criarSessao(programaAtual, proxima);
  }

  async function addPrograma() {
    const nome = novoPrograma.trim();
    if (!nome) return;
    if (nomesProgramas.includes(nome)) {
      setProgramaSel(nome);
      setNovoPrograma("");
      return;
    }
    await criarSessao(nome, 1);
    setProgramaSel(nome);
    setNovoPrograma("");
  }

  async function updateSessaoNumero(f: Tpl, valor: string) {
    const n = Number(valor);
    if (!n || n < 1 || n === f.nivel) return;
    if (sessoesDoPrograma.some((t) => t.id !== f.id && t.nivel === n)) {
      setAviso(f.id, false, `Já existe a Sessão ${n} nesse programa.`);
      return;
    }
    setTemplates((prev) => prev.map((t) => (t.id === f.id ? ({ ...t, nivel: n } as any) : t)));
    const { error } = await supabase.from("treinador_templates").update({ nivel: n }).eq("id", f.id);
    if (error) setAviso(f.id, false, "Erro ao salvar: " + error.message);
  }

  async function removeFortalecimento(id: string) {
    const confirmado = window.confirm("Remover esse nível da biblioteca? Ele também some do plano dos alunos.");
    if (!confirmado) return;
    await supabase.from("athlete_fortalecimentos").delete().eq("template_id", id);
    await supabase.from("treinador_templates").delete().eq("id", id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }

  async function updateClassificacao(f: Tpl, campo: "tipo" | "regiao" | "nivel", valor: string) {
    const v: string | number = campo === "nivel" ? Number(valor) : valor.trim();
    if (campo === "regiao" && !v) return;
    setTemplates((prev) => prev.map((t) => (t.id === f.id ? ({ ...t, [campo]: v } as any) : t)));
    const { error } = await supabase.from("treinador_templates").update({ [campo]: v }).eq("id", f.id);
    if (error) {
      setAviso(f.id, false, "Erro ao salvar: " + error.message);
      return;
    }
    if (campo === "tipo") setSecao(String(v) as Secao);
    if (campo === "regiao") setRegiao(String(v));
  }

  async function removerDosQueSairam(template: TreinadorTemplate, idsManter: string[]) {
    let consulta = supabase.from("athlete_fortalecimentos").delete().eq("template_id", template.id);
    if (idsManter.length > 0) {
      consulta = consulta.not("athlete_id", "in", `(${idsManter.join(",")})`);
    }
    const { error } = await consulta;
    return error ? error.message : null;
  }

  async function broadcastFortalecimento(template: TreinadorTemplate) {
    const digitados = (template.alunos_alvo || "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    if (digitados.length === 0) {
      const erroRemocao = await removerDosQueSairam(template, []);
      setAviso(template.id, !erroRemocao, erroRemocao ? "Erro ao remover do aluno: " + erroRemocao : "");
      return;
    }

    const { data: allAthletes, error: erroAlunos } = await supabase.from("athletes").select("id, name");
    if (erroAlunos || !allAthletes) {
      setAviso(template.id, false, "Não consegui ler a lista de alunos: " + (erroAlunos?.message || "sem resposta"));
      return;
    }
    const lista = allAthletes as { id: string; name: string }[];

    const alvosMap = new Map<string, { id: string; name: string }>();
    const naoAchados: string[] = [];
    for (const digitado of digitados) {
      const d = normalizar(digitado);
      let achados = lista.filter((a) => normalizar(a.name) === d);
      if (achados.length === 0) {
        achados = lista.filter((a) => normalizar(a.name).startsWith(d + " "));
      }
      if (achados.length === 0) naoAchados.push(digitado);
      achados.forEach((a) => alvosMap.set(a.id, a));
    }
    const alvos = Array.from(alvosMap.values());

    const erroRemocao = await removerDosQueSairam(template, alvos.map((a) => a.id));

    if (alvos.length === 0) {
      setAviso(template.id, false, "Nenhum aluno encontrado com: " + naoAchados.join(", "));
      return;
    }

    const campos: Record<string, string> = {
      titulo: template.titulo,
      descricao: template.descricao || "",
    };
    for (const n of EX_SLOTS) {
      campos[`ex${n}_sr`] = (template as any)[`ex${n}_sr`] || "";
      campos[`ex${n}_mov`] = (template as any)[`ex${n}_mov`] || "";
      campos[`ex${n}_rest`] = (template as any)[`ex${n}_rest`] || "";
      campos[`ex${n}_video`] = (template as any)[`ex${n}_video`] || "";
    }

    const erros: string[] = [];
    if (erroRemocao) erros.push(erroRemocao);
    await Promise.all(
      alvos.map(async (a) => {
        const { data: existing, error: erroBusca } = await supabase
          .from("athlete_fortalecimentos")
          .select("id")
          .eq("athlete_id", a.id)
          .eq("template_id", template.id)
          .maybeSingle();
        if (erroBusca) { erros.push(erroBusca.message); return; }
        const resultado = existing
          ? await supabase.from("athlete_fortalecimentos").update(campos).eq("id", existing.id)
          : await supabase.from("athlete_fortalecimentos").insert({ athlete_id: a.id, template_id: template.id, ...campos });
        if (resultado.error) erros.push(resultado.error.message);
      })
    );

    if (erros.length > 0) {
      setAviso(template.id, false, "Erro ao enviar pro aluno: " + erros[0]);
      return;
    }
    const enviados = alvos.map((a) => a.name).join(", ");
    const extra = naoAchados.length > 0 ? " · Não achei: " + naoAchados.join(", ") : "";
    setAviso(template.id, naoAchados.length === 0, "✓ Enviado para: " + enviados + extra);
  }

  async function updateFortalecimentoField(f: TreinadorTemplate, campo: string, valor: string) {
    const atualizado = { ...f, [campo]: valor } as TreinadorTemplate;
    setTemplates((prev) => prev.map((t) => (t.id === f.id ? atualizado : t)));
    const { error } = await supabase.from("treinador_templates").update({ [campo]: valor }).eq("id", f.id);
    if (error) {
      setAviso(f.id, false, "Erro ao salvar: " + error.message);
      return;
    }
    if (f.categoria === "programa") return;
    await broadcastFortalecimento(atualizado);
  }

  function getRcpBloco(g: string, s: number) {
    return rcpBlocos.find((r) => r.grupo === g && r.semana === s);
  }

  async function saveRcpCampo(g: string, s: number, campo: string, valor: string) {
    const existing = getRcpBloco(g, s);
    if (existing) {
      setRcpBlocos((prev) => prev.map((r) => (r.id === existing.id ? { ...r, [campo]: valor } : r)));
      await supabase.from("treinador_rcp_blocos").update({ [campo]: valor }).eq("id", existing.id);
    } else {
      const { data } = await supabase
        .from("treinador_rcp_blocos")
        .insert({ grupo: g, semana: s, [campo]: valor })
        .select()
        .single();
      if (data) setRcpBlocos((prev) => [...prev, data as TreinadorRcpBloco]);
    }
  }

  const inputStyle = { background: "#0d0d0d", border: "1.5px solid rgba(255,255,255,0.16)", color: "#f2f2f0" };
  const smallInputStyle = { ...inputStyle, width: 90 };
  const bloco = getRcpBloco(grupo, semana);

  // ---- Biblioteca (uma aba para Mobilidade e outra para Fortalecimento; dentro, região e nível)
  const fortalecimentos = templates.filter((t) => t.categoria === "fortalecimento") as Tpl[];
  const doTipo = fortalecimentos.filter((t) => t.tipo === tipo);
  const regioes = Array.from(new Set(doTipo.map((t) => t.regiao as string).filter(Boolean))).sort(
    (a, b) => posicaoRegiao(a) - posicaoRegiao(b) || a.localeCompare(b, "pt-BR")
  );
  const todasRegioes = Array.from(new Set(fortalecimentos.map((t) => t.regiao).filter(Boolean) as string[])).sort(
    (a, b) => posicaoRegiao(a) - posicaoRegiao(b) || a.localeCompare(b, "pt-BR")
  );
  const regiaoSel = regiao && regioes.includes(regiao) ? regiao : regioes[0] || null;
  // ---- Programas (sessões em sequência)
  const sessoesProgramas = templates.filter((t) => t.categoria === "programa") as Tpl[];
  const nomesProgramas = Array.from(new Set(sessoesProgramas.map((t) => t.tipo).filter(Boolean) as string[])).sort((a, b) => {
    const ia = ORDEM_PROGRAMAS.indexOf(a);
    const ib = ORDEM_PROGRAMAS.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.localeCompare(b, "pt-BR");
  });
  const programaAtual = programaSel && nomesProgramas.includes(programaSel) ? programaSel : nomesProgramas[0] || null;
  const sessoesDoPrograma = sessoesProgramas
    .filter((t) => t.tipo === programaAtual)
    .sort((a, b) => (a.nivel || 0) - (b.nivel || 0));

  const niveisDaRegiao = doTipo
    .filter((t) => t.regiao === regiaoSel)
    .sort((a, b) => (a.nivel || 0) - (b.nivel || 0) || (a.position || 0) - (b.position || 0));

  if (loading) {
    return <div className="app-shell flex items-center justify-center" style={{ minHeight: "100vh", color: "#9a9a9f" }}>Carregando...</div>;
  }

  function formatRestTime(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, digits.length - 2)}:${digits.slice(-2)}`;
  }

  function chipStyle(ativo: boolean, cor: "gold" | "blue") {
    const base = cor === "gold" ? "212,175,55" : "59,130,246";
    const texto = cor === "gold" ? "#d4af37" : "#3b82f6";
    return {
      background: ativo ? `rgba(${base},0.14)` : "#18191c",
      color: ativo ? texto : "#9a9a9f",
      border: `1px solid ${ativo ? `rgba(${base},0.35)` : "rgba(255,255,255,0.09)"}`,
    };
  }

  function renderBlocoForca() {
    return (
      <div className="card p-4 mb-3">
        <h3 className="font-extrabold text-[14px] mb-3" style={{ color: "#ccff00" }}>Bloco de Força</h3>
        <div className="flex gap-2">
          <input
            placeholder="Movimento"
            defaultValue={(bloco as any)?.bf_movimento || ""}
            onBlur={(e) => saveRcpCampo(grupo, semana, "bf_movimento", e.target.value)}
            className="flex-1 px-3 py-2.5 rounded-lg text-sm"
            style={inputStyle}
          />
          <input
            placeholder="Peso"
            defaultValue={(bloco as any)?.bf_peso || ""}
            onBlur={(e) => saveRcpCampo(grupo, semana, "bf_peso", e.target.value)}
            className="px-3 py-2.5 rounded-lg text-sm text-center"
            style={{ ...inputStyle, width: 90 }}
          />
        </div>
      </div>
    );
  }

  function renderBlocoRcp(numero: 1 | 2) {
    const prefixo = `b${numero}`;
    return (
      <div className="card p-4 mb-3">
        <h3 className="font-extrabold text-[14px] mb-3" style={{ color: "#ccff00" }}>Bloco {numero}</h3>
        <div className="flex flex-col gap-2 mb-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex gap-2">
              <input
                placeholder={`Movimento ${i}`}
                defaultValue={(bloco as any)?.[`${prefixo}_mov${i}`] || ""}
                onBlur={(e) => saveRcpCampo(grupo, semana, `${prefixo}_mov${i}`, e.target.value)}
                className="flex-1 px-3 py-2.5 rounded-lg text-sm"
                style={inputStyle}
              />
              <input
                placeholder="Peso"
                defaultValue={(bloco as any)?.[`${prefixo}_peso${i}`] || ""}
                onBlur={(e) => saveRcpCampo(grupo, semana, `${prefixo}_peso${i}`, e.target.value)}
                className="px-3 py-2.5 rounded-lg text-sm text-center"
                style={{ ...inputStyle, width: 90 }}
              />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-center gap-2">
          <span className="text-[11px] font-extrabold" style={{ color: "#ef4444" }}>Rest</span>
          <input
            placeholder="0:00"
            defaultValue={(bloco as any)?.[`${prefixo}_rest`] || ""}
            onChange={(e) => { e.target.value = formatRestTime(e.target.value); }}
            onBlur={(e) => saveRcpCampo(grupo, semana, `${prefixo}_rest`, e.target.value)}
            className="px-3 py-2 rounded-lg text-sm font-bold text-center"
            style={{ ...inputStyle, width: 90, color: "#ef4444" }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell px-5 py-5" style={{ paddingBottom: 60 }}>
      <button onClick={() => router.push("/coach/dashboard")} className="text-xs font-bold mb-3" style={{ color: "#6c6c72" }}>
        ‹ Voltar
      </button>

      <div className="flex items-center gap-2 mb-6">
        <span style={{ fontSize: 28 }}>🗂️</span>
        <h1 className="text-white font-extrabold text-xl">Treinador · Biblioteca de treinos</h1>
      </div>

      <div className="flex gap-1.5 mb-5 overflow-x-auto pb-0.5" style={{ borderBottom: "2px solid rgba(255,255,255,0.09)" }}>
        {[
          { key: "rcp", label: "Protocolo RCP" },
          { key: "Mobilidade", label: "Mobilidade" },
          { key: "Fortalecimento", label: "Fortalecimento" },
          { key: "Programas", label: "Programas" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => { setSecao(t.key as Secao); setRegiao(null); }}
            className="flex-shrink-0 px-4 py-2.5 text-[13px] font-extrabold rounded-full"
            style={chipStyle(secao === t.key, "gold")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {secao === "rcp" && (
        <div>
          <div className="flex gap-2 mb-3">
            {(["Superior", "Inferior"] as const).map((g) => (
              <button
                key={g}
                onClick={() => setGrupo(g)}
                className="flex-1 py-2.5 rounded-lg text-[13px] font-extrabold"
                style={chipStyle(grupo === g, "blue")}
              >
                {g}
              </button>
            ))}
          </div>

          <div className="flex gap-2 mb-4 overflow-x-auto pb-0.5">
            {SEMANAS.map((s) => (
              <button
                key={s}
                onClick={() => setSemana(s)}
                className="flex-shrink-0 px-4 py-2.5 rounded-lg text-[13px] font-extrabold"
                style={chipStyle(semana === s, "gold")}
              >
                Mês {s}
              </button>
            ))}
          </div>

          <div className="mb-2 text-[12.5px] font-extrabold" style={{ color: "#9a9a9f" }}>
            {grupo} · Mês {semana}
          </div>
          <div key={`${grupo}-${semana}`}>
            {renderBlocoForca()}
            {renderBlocoRcp(1)}
            {renderBlocoRcp(2)}
          </div>
        </div>
      )}

      {(secao === "Mobilidade" || secao === "Fortalecimento") && (
        <div>
          <div className="flex gap-2 mb-3 overflow-x-auto pb-0.5">
            {regioes.map((r) => (
              <button
                key={r}
                onClick={() => setRegiao(r)}
                className="flex-shrink-0 px-4 py-2.5 rounded-full text-[13px] font-extrabold"
                style={chipStyle(regiaoSel === r, "blue")}
              >
                {r}
              </button>
            ))}
            {regioes.length === 0 && (
              <div className="text-[12px] py-2" style={{ color: "#6c6c72" }}>
                Nenhuma região em {tipo} ainda. Crie a primeira logo abaixo.
              </div>
            )}
          </div>

          <div className="flex gap-2 mb-4">
            <input
              value={novaRegiao}
              onChange={(e) => setNovaRegiao(e.target.value)}
              placeholder={`Nova região de ${tipo.toLowerCase()} (ex: Lombar, Cervical)`}
              className="flex-1 px-3 py-2.5 rounded-lg text-sm"
              style={inputStyle}
            />
            <button
              onClick={addRegiao}
              className="px-4 rounded-lg font-extrabold text-sm"
              style={{ background: "#d4af37", color: "#1a1400", border: "none" }}
            >
              + Região
            </button>
          </div>

          <div className="text-[11px] mb-4" style={{ color: "#6c6c72" }}>
            Cada região tem os níveis em sequência. Escreva o nome do(s) aluno(s) no nível dele (separados por vírgula) — só eles recebem essa cópia no plano deles.
          </div>

          {niveisDaRegiao.length === 0 && (
            <div className="text-center text-sm py-8" style={{ color: "#6c6c72" }}>
              Nada por aqui ainda.
            </div>
          )}

          <datalist id="lista-regioes">
            {todasRegioes.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>

          <div className="flex flex-col gap-3">
            {niveisDaRegiao.map((f) => (
              <div key={f.id} className="card p-4">
                <div className="flex items-center justify-between mb-3 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="flex-shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold"
                      style={{ background: "rgba(212,175,55,0.14)", color: "#d4af37", border: "1px solid rgba(212,175,55,0.35)" }}
                    >
                      {f.nivel ? `Nível ${f.nivel}` : "Sem nível"}
                    </span>
                    <h3 className="font-extrabold text-[15px] truncate" style={{ color: "#d4af37" }}>{f.titulo}</h3>
                  </div>
                  <button
                    onClick={() => removeFortalecimento(f.id)}
                    className="flex-shrink-0 text-[11px] font-bold"
                    style={{ color: "#ef4444" }}
                  >
                    🗑 Remover
                  </button>
                </div>

                <div className="flex gap-2 mb-3">
                  <select
                    value={f.tipo || ""}
                    onChange={(e) => updateClassificacao(f, "tipo", e.target.value)}
                    className="px-2 py-2 rounded-md text-xs font-bold"
                    style={{ ...inputStyle, width: 120 }}
                  >
                    {!f.tipo && <option value="">Tipo…</option>}
                    {TIPOS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    list="lista-regioes"
                    key={`${f.id}-${f.regiao || ""}`}
                    defaultValue={f.regiao || ""}
                    placeholder="Região"
                    onBlur={(e) => { if (e.target.value.trim() !== (f.regiao || "")) updateClassificacao(f, "regiao", e.target.value); }}
                    className="flex-1 min-w-0 px-3 py-2 rounded-md text-xs font-bold"
                    style={inputStyle}
                  />
                  <select
                    value={f.nivel || ""}
                    onChange={(e) => updateClassificacao(f, "nivel", e.target.value)}
                    className="px-2 py-2 rounded-md text-xs font-bold"
                    style={{ ...inputStyle, width: 92 }}
                  >
                    {!f.nivel && <option value="">Nível…</option>}
                    {NIVEIS.map((n) => (
                      <option key={n} value={n}>Nível {n}</option>
                    ))}
                  </select>
                </div>

                <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Nome (o aluno vê)</label>
                <input
                  defaultValue={f.titulo || ""}
                  onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== f.titulo) updateFortalecimentoField(f, "titulo", e.target.value.trim()); }}
                  className="w-full px-3 py-2.5 rounded-lg text-sm mb-3"
                  style={inputStyle}
                />

                <label className="text-[11px] font-bold block mb-1" style={{ color: "#f97316" }}>Alunos (nomes separados por vírgula)</label>
                <input
                  defaultValue={f.alunos_alvo || ""}
                  onBlur={(e) => updateFortalecimentoField(f, "alunos_alvo", e.target.value)}
                  placeholder="Ex: Thalia, Renato"
                  className="w-full px-3 py-2.5 rounded-lg text-sm mb-3"
                  style={{ ...inputStyle, border: "1.5px solid rgba(249,115,22,0.4)" }}
                />
                {avisos[f.id]?.texto && (
                  <div className="text-[11px] font-bold mb-3" style={{ color: avisos[f.id].ok ? "#22c55e" : "#ef4444" }}>
                    {avisos[f.id].texto}
                  </div>
                )}

                <input
                  defaultValue={f.descricao || ""}
                  onBlur={(e) => updateFortalecimentoField(f, "descricao", e.target.value)}
                  placeholder="Sobre o que é esse nível..."
                  className="w-full px-3 py-2.5 rounded-lg text-sm mb-3"
                  style={inputStyle}
                />

                <div className="flex flex-col gap-2">
                  {EX_SLOTS.map((n) => {
                    return (
                      <div key={n} className="p-3 rounded-lg" style={{ background: "#101012", border: "1px solid rgba(255,255,255,0.08)" }}>
                        <div className="flex gap-2 mb-2">
                          <input
                            placeholder="Séries x Reps"
                            defaultValue={(f as any)[`ex${n}_sr`] || ""}
                            onBlur={(e) => updateFortalecimentoField(f, `ex${n}_sr`, e.target.value)}
                            className="px-2 py-2 rounded-md text-xs text-center flex-shrink-0"
                            style={{ ...smallInputStyle, width: 90 }}
                          />
                          <input
                            placeholder={`Movimento ${n}`}
                            defaultValue={(f as any)[`ex${n}_mov`] || ""}
                            onBlur={(e) => updateFortalecimentoField(f, `ex${n}_mov`, e.target.value)}
                            className="flex-1 px-3 py-2 rounded-md text-sm"
                            style={inputStyle}
                          />
                          <button
                            type="button"
                            onClick={() => setVideoAberto({ f, n })}
                            title="Vídeo do movimento"
                            className="flex-shrink-0 flex items-center justify-center rounded-md"
                            style={{
                              width: 36,
                              height: 36,
                              fontSize: 16,
                              background: (f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.14)" : "#1f2024",
                              border: `1px solid ${(f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.16)"}`,
                            }}
                          >
                            🎥
                          </button>
                        </div>
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-[11px] font-extrabold" style={{ color: "#9a9a9f" }}>REST</span>
                          <input
                            placeholder="0:00"
                            defaultValue={(f as any)[`ex${n}_rest`] || ""}
                            onBlur={(e) => updateFortalecimentoField(f, `ex${n}_rest`, e.target.value)}
                            className="px-2 py-2 rounded-md text-xs text-center"
                            style={{ ...smallInputStyle, width: 80 }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {regiaoSel && (
            <button
              onClick={addNivel}
              className="w-full mt-4 py-3 rounded-lg font-extrabold text-sm"
              style={{ background: "rgba(212,175,55,0.14)", color: "#d4af37", border: "1px dashed rgba(212,175,55,0.45)" }}
            >
              + Adicionar nível em {regiaoSel}
            </button>
          )}
        </div>
      )}

      {secao === "Programas" && (
        <div>
          <div className="flex gap-2 mb-3 overflow-x-auto pb-0.5">
            {nomesProgramas.map((p) => (
              <button
                key={p}
                onClick={() => setProgramaSel(p)}
                className="flex-shrink-0 px-4 py-2.5 rounded-full text-[13px] font-extrabold"
                style={chipStyle(programaAtual === p, "blue")}
              >
                {p}
              </button>
            ))}
            {nomesProgramas.length === 0 && (
              <div className="text-[12px] py-2" style={{ color: "#6c6c72" }}>
                Nenhum programa ainda. Crie o primeiro logo abaixo.
              </div>
            )}
          </div>

          <div className="flex gap-2 mb-4">
            <input
              value={novoPrograma}
              onChange={(e) => setNovoPrograma(e.target.value)}
              placeholder="Novo programa (ex: Hyrox, Corrida)"
              className="flex-1 px-3 py-2.5 rounded-lg text-sm"
              style={inputStyle}
            />
            <button
              onClick={addPrograma}
              className="px-4 rounded-lg font-extrabold text-sm"
              style={{ background: "#d4af37", color: "#1a1400", border: "none" }}
            >
              + Programa
            </button>
          </div>

          <div className="text-[11px] mb-4" style={{ color: "#6c6c72" }}>
            Cada programa é uma sequência de sessões. O aluno vê uma sessão por vez em &quot;Treinos&quot; e só passa pra próxima quando marca &quot;Fiz&quot;. Você inicia o programa no perfil do aluno, em Treinos.
          </div>

          <div className="flex flex-col gap-3">
            {sessoesDoPrograma.map((f) => (
              <div key={f.id} className="card p-4">
                <div className="flex items-center justify-between mb-3 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="flex-shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold"
                      style={{ background: "rgba(167,139,250,0.14)", color: "#a78bfa", border: "1px solid rgba(167,139,250,0.35)" }}
                    >
                      Sessão {f.nivel || "?"}
                    </span>
                    <h3 className="font-extrabold text-[15px] truncate" style={{ color: "#d4af37" }}>{f.titulo}</h3>
                  </div>
                  <button
                    onClick={() => removeFortalecimento(f.id)}
                    className="flex-shrink-0 text-[11px] font-bold"
                    style={{ color: "#ef4444" }}
                  >
                    🗑 Remover
                  </button>
                </div>

                <div className="flex gap-2 mb-3">
                  <div className="flex-shrink-0" style={{ width: 92 }}>
                    <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Sessão nº</label>
                    <input
                      type="number"
                      min={1}
                      key={`${f.id}-${f.nivel}`}
                      defaultValue={f.nivel || ""}
                      onBlur={(e) => updateSessaoNumero(f, e.target.value)}
                      className="w-full px-2 py-2.5 rounded-lg text-sm text-center font-bold"
                      style={inputStyle}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="text-[11px] font-bold block mb-1" style={{ color: "#9a9a9f" }}>Nome (o aluno vê)</label>
                    <input
                      defaultValue={f.titulo || ""}
                      onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== f.titulo) updateFortalecimentoField(f, "titulo", e.target.value.trim()); }}
                      className="w-full px-3 py-2.5 rounded-lg text-sm"
                      style={inputStyle}
                    />
                  </div>
                </div>
                {avisos[f.id]?.texto && (
                  <div className="text-[11px] font-bold mb-3" style={{ color: avisos[f.id].ok ? "#22c55e" : "#ef4444" }}>
                    {avisos[f.id].texto}
                  </div>
                )}

                <input
                  defaultValue={f.descricao || ""}
                  onBlur={(e) => updateFortalecimentoField(f, "descricao", e.target.value)}
                  placeholder="Objetivo da sessão, aquecimento, observações..."
                  className="w-full px-3 py-2.5 rounded-lg text-sm mb-3"
                  style={inputStyle}
                />

                <div className="flex flex-col gap-2">
                  {EX_SLOTS.map((n) => (
                    <div key={n} className="p-3 rounded-lg" style={{ background: "#101012", border: "1px solid rgba(255,255,255,0.08)" }}>
                      <div className="flex gap-2 mb-2">
                        <input
                          placeholder="Séries x Reps"
                          defaultValue={(f as any)[`ex${n}_sr`] || ""}
                          onBlur={(e) => updateFortalecimentoField(f, `ex${n}_sr`, e.target.value)}
                          className="px-2 py-2 rounded-md text-xs text-center flex-shrink-0"
                          style={{ ...smallInputStyle, width: 90 }}
                        />
                        <input
                          placeholder={`Movimento ${n}`}
                          defaultValue={(f as any)[`ex${n}_mov`] || ""}
                          onBlur={(e) => updateFortalecimentoField(f, `ex${n}_mov`, e.target.value)}
                          className="flex-1 px-3 py-2 rounded-md text-sm"
                          style={inputStyle}
                        />
                        <button
                          type="button"
                          onClick={() => setVideoAberto({ f, n })}
                          title="Vídeo do movimento"
                          className="flex-shrink-0 flex items-center justify-center rounded-md"
                          style={{
                            width: 36,
                            height: 36,
                            fontSize: 16,
                            background: (f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.14)" : "#1f2024",
                            border: `1px solid ${(f as any)[`ex${n}_video`] ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.16)"}`,
                          }}
                        >
                          🎥
                        </button>
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <span className="text-[11px] font-extrabold" style={{ color: "#9a9a9f" }}>REST</span>
                        <input
                          placeholder="0:00"
                          defaultValue={(f as any)[`ex${n}_rest`] || ""}
                          onBlur={(e) => updateFortalecimentoField(f, `ex${n}_rest`, e.target.value)}
                          className="px-2 py-2 rounded-md text-xs text-center"
                          style={{ ...smallInputStyle, width: 80 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {programaAtual && (
            <button
              onClick={addSessao}
              className="w-full mt-4 py-3 rounded-lg font-extrabold text-sm"
              style={{ background: "rgba(167,139,250,0.14)", color: "#a78bfa", border: "1px dashed rgba(167,139,250,0.45)" }}
            >
              + Adicionar sessão em {programaAtual}
            </button>
          )}
        </div>
      )}

      {videoAberto && (
        <VideoModal
          title={`${videoAberto.f.titulo} · Exercício ${videoAberto.n}`}
          initialUrl={(videoAberto.f as any)[`ex${videoAberto.n}_video`] || ""}
          editable
          onClose={() => setVideoAberto(null)}
          onSave={(url) => updateFortalecimentoField(videoAberto.f, `ex${videoAberto.n}_video`, url)}
        />
      )}
    </div>
  );
}
