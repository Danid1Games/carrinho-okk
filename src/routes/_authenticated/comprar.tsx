import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { ShoppingCart } from "lucide-react";

export const Route = createFileRoute("/_authenticated/comprar")({
  head: () => ({
    meta: [
      { title: "Comprar — Carrinho" },
      { name: "description", content: "Modo comprar: marque itens no mercado." },
    ],
  }),
  component: ComprarPage,
});

function ComprarPage() {
  return (
    <>
      <PageHeader title="Comprar" subtitle="Modo mercado" />
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <ShoppingCart className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Em breve: marque itens conforme coloca no carrinho, com preço e quantidade.
        </p>
      </Card>
    </>
  );
}
