import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, ListChecks, ChevronRight, Users } from "lucide-react";

type Lista = {
  id: string;
  nome: string;
  mercado: string | null;
  status: string;
  dono: string;
  criado_em: string;
};

const listaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome").max(120),
  mercado: z.string().trim().max(120).optional().or(z.literal("")),
});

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
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);

  const { data: listas = [], isLoading } = useQuery({
    queryKey: ["listas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("listas")
        .select("id, nome, mercado, status, dono, criado_em")
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return data as Lista[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (input: { nome: string; mercado: string | null }) => {
      const { data: userData, error: uErr } = await supabase.auth.getUser();
      if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
      const { error } = await supabase.from("listas").insert({
        nome: input.nome,
        mercado: input.mercado,
        dono: userData.user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["listas"] });
      toast.success("Lista criada");
      setCreating(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="Listas" subtitle="Suas listas de compras" />

      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      ) : listas.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <ListChecks className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhuma lista ainda. Toque no + para criar.
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {listas.map((l) => (
            <li key={l.id}>
              <Link
                to="/listas/$id"
                params={{ id: l.id }}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors active:bg-accent"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                  <ListChecks className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{l.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {l.mercado || "Sem mercado"} • {l.status}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        aria-label="Nova lista"
        onClick={() => setCreating(true)}
        className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
      >
        <Plus className="h-6 w-6" />
      </button>

      <NovaListaDialog
        open={creating}
        onOpenChange={setCreating}
        saving={createMutation.isPending}
        onSubmit={(v) =>
          createMutation.mutate({ nome: v.nome, mercado: v.mercado || null })
        }
      />
    </>
  );
}

function NovaListaDialog({
  open,
  onOpenChange,
  onSubmit,
  saving,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSubmit: (v: { nome: string; mercado: string }) => void;
  saving?: boolean;
}) {
  const [nome, setNome] = useState("");
  const [mercado, setMercado] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = listaSchema.safeParse({ nome, mercado });
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? "Dados inválidos");
      return;
    }
    setErro(null);
    onSubmit({ nome: parsed.data.nome, mercado: parsed.data.mercado ?? "" });
    setNome("");
    setMercado("");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nova lista</DialogTitle>
          <DialogDescription>Dê um nome e escolha o mercado (opcional).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="l-nome">Nome *</Label>
            <Input
              id="l-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Compras da semana"
              className="h-12"
              autoFocus
              required
              maxLength={120}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="l-mercado">Mercado</Label>
            <Input
              id="l-mercado"
              value={mercado}
              onChange={(e) => setMercado(e.target.value)}
              placeholder="Ex.: Extra"
              className="h-12"
              maxLength={120}
            />
          </div>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <Button type="submit" size="lg" disabled={saving}>
              <Users className="mr-2 h-4 w-4 opacity-0" />
              {saving ? "Salvando…" : "Criar lista"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
