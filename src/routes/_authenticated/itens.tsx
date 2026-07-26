import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Package } from "lucide-react";

export const Route = createFileRoute("/_authenticated/itens")({
  head: () => ({
    meta: [
      { title: "Itens — Carrinho" },
      { name: "description", content: "Seu catálogo de produtos no Carrinho." },
    ],
  }),
  component: ItensPage,
});

function ItensPage() {
  return (
    <>
      <PageHeader title="Itens" subtitle="Seu catálogo de produtos" />
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <Package className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Em breve: cadastre produtos com nome, marca e código de barras.
        </p>
      </Card>
    </>
  );
}
