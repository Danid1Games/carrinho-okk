import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { History } from "lucide-react";

export const Route = createFileRoute("/_authenticated/historico")({
  head: () => ({
    meta: [
      { title: "Histórico — Carrinho" },
      { name: "description", content: "Histórico de compras no Carrinho." },
    ],
  }),
  component: HistoricoPage,
});

function HistoricoPage() {
  return (
    <>
      <PageHeader title="Histórico" subtitle="Suas compras anteriores" />
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <History className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Em breve: veja preços por mercado e o que você já comprou.
        </p>
      </Card>
    </>
  );
}
