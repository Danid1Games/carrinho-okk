import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { History, Store } from "lucide-react";
import { formatBRL, formatQtd, subtotal } from "@/lib/compras";

type RegistroHistorico = {
  id: string;
  item_id: string;
  lista_id: string | null;
  mercado: string | null;
  preco: number | null;
  quantidade: number;
  comprado_em: string;
  itens: { nome: string; marca: string | null } | null;
};

type Compra = {
  chave: string;
  mercado: string | null;
  quando: string;
  registros: RegistroHistorico[];
  total: number;
};

type Dia = {
  chave: string;
  rotulo: string;
  compras: Compra[];
};

export const Route = createFileRoute("/_authenticated/historico")({
  head: () => ({
    meta: [
      { title: "Histórico — Carrinho" },
      { name: "description", content: "Histórico de compras no Carrinho." },
    ],
  }),
  component: HistoricoPage,
});

function chaveDoDia(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function rotuloDoDia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date();
  ontem.setDate(hoje.getDate() - 1);
  if (chaveDoDia(iso) === chaveDoDia(hoje.toISOString())) return "Hoje";
  if (chaveDoDia(iso) === chaveDoDia(ontem.toISOString())) return "Ontem";
  const texto = d.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function HistoricoPage() {
  const { data: registros = [], isLoading } = useQuery({
    queryKey: ["historico"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("historico_compras")
        .select(
          "id, item_id, lista_id, mercado, preco, quantidade, comprado_em, itens(nome, marca)",
        )
        .order("comprado_em", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as RegistroHistorico[];
    },
  });

  // Agrupa por dia e, dentro do dia, por compra (mesma lista + mesmo mercado).
  const dias = useMemo<Dia[]>(() => {
    const porDia = new Map<string, Map<string, Compra>>();

    for (const reg of registros) {
      const dia = chaveDoDia(reg.comprado_em);
      if (!porDia.has(dia)) porDia.set(dia, new Map());
      const compras = porDia.get(dia)!;

      const chave = `${reg.lista_id ?? "avulso"}|${reg.mercado ?? ""}`;
      if (!compras.has(chave)) {
        compras.set(chave, {
          chave,
          mercado: reg.mercado,
          quando: reg.comprado_em,
          registros: [],
          total: 0,
        });
      }
      const compra = compras.get(chave)!;
      compra.registros.push(reg);
      compra.total += subtotal(reg.preco, reg.quantidade) ?? 0;
    }

    return [...porDia.entries()].map(([chave, compras]) => {
      const lista = [...compras.values()];
      return {
        chave,
        rotulo: rotuloDoDia(lista[0].registros[0].comprado_em),
        compras: lista,
      };
    });
  }, [registros]);

  return (
    <>
      <PageHeader title="Histórico" subtitle="Suas compras anteriores" />

      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      ) : dias.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <History className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nada por aqui ainda. Marque itens como comprados na aba Comprar.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {dias.map((dia) => (
            <section key={dia.chave}>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{dia.rotulo}</h2>
              <div className="space-y-3">
                {dia.compras.map((compra) => (
                  <div key={compra.chave} className="rounded-xl border border-border bg-card p-4">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                        <Store className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{compra.mercado || "Sem mercado"}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {new Date(compra.quando).toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          • {compra.registros.length}{" "}
                          {compra.registros.length === 1 ? "item" : "itens"}
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-1">
                      {compra.registros.map((reg) => (
                        <li
                          key={reg.id}
                          className="flex items-baseline justify-between gap-3 text-sm"
                        >
                          <span className="min-w-0 flex-1 truncate">
                            {reg.itens?.nome ?? "Item removido"}
                            {Number(reg.quantidade) !== 1 && (
                              <span className="text-muted-foreground">
                                {" "}
                                × {formatQtd(reg.quantidade)}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {formatBRL(subtotal(reg.preco, reg.quantidade))}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3">
                      <span className="text-sm font-medium">Total</span>
                      <span className="text-lg font-bold tabular-nums">
                        {formatBRL(compra.total)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
