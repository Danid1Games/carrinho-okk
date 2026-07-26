import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { ListChecks } from "lucide-react";

export const Route = createFileRoute("/_authenticated/listas")({
  head: () => ({
    meta: [
      { title: "Listas — Carrinho" },
      { name: "description", content: "Suas listas de compras no Carrinho." },
    ],
  }),
  component: ListasPage,
});

function ListasPage() {
  return (
    <>
      <PageHeader title="Listas" subtitle="Suas listas de compras" />
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <ListChecks className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Em breve: crie listas, escolha o mercado e convide pessoas.
        </p>
      </Card>
    </>
  );
}
