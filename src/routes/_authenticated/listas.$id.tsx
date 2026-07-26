import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ArrowLeft,
  Minus,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
  ArrowRightLeft,
  Package,
} from "lucide-react";
import {
  compartilharListaPorEmail,
  listarMembrosDaLista,
} from "@/lib/listas.functions";

type Lista = {
  id: string;
  nome: string;
  mercado: string | null;
  status: string;
  dono: string;
};

type ItemCat = {
  id: string;
  nome: string;
  marca: string | null;
};

type ListaItem = {
  id: string;
  item_id: string;
  quantidade: number;
  comprado: boolean;
  itens: ItemCat | null;
};

export const Route = createFileRoute("/_authenticated/listas/$id")({
  head: () => ({
    meta: [
      { title: "Lista — Carrinho" },
      { name: "description", content: "Detalhes da sua lista de compras." },
    ],
  }),
  component: ListaDetalhePage,
});

function ListaDetalhePage() {
  const { id: listaId } = Route.useParams();
  const qc = useQueryClient();
  const [addingOpen, setAddingOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moveItem, setMoveItem] = useState<ListaItem | null>(null);

  const { data: lista } = useQuery({
    queryKey: ["lista", listaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("listas")
        .select("id, nome, mercado, status, dono")
        .eq("id", listaId)
        .maybeSingle();
      if (error) throw error;
      return data as Lista | null;
    },
  });

  const { data: itensLista = [], isLoading } = useQuery({
    queryKey: ["lista-itens", listaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lista_itens")
        .select("id, item_id, quantidade, comprado, itens(id, nome, marca)")
        .eq("lista_id", listaId)
        .order("adicionado_em", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as ListaItem[];
    },
  });

  const setQtdMutation = useMutation({
    mutationFn: async (v: { id: string; quantidade: number }) => {
      if (v.quantidade <= 0) {
        const { error } = await supabase.from("lista_itens").delete().eq("id", v.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("lista_itens")
          .update({ quantidade: v.quantidade })
          .eq("id", v.id);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lista-itens", listaId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const removerMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("lista_itens").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      toast.success("Item removido");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="-ml-2 h-10 w-10"
          aria-label="Voltar"
        >
          <Link to="/listas">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <PageHeader
            title={lista?.nome ?? "Lista"}
            subtitle={lista?.mercado ?? "Sem mercado"}
          />
        </div>
      </div>

      <div className="mb-4 flex gap-2">
        <Button
          size="lg"
          variant="outline"
          className="flex-1"
          onClick={() => setShareOpen(true)}
        >
          <Share2 className="mr-2 h-4 w-4" /> Compartilhar
        </Button>
      </div>

      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      ) : itensLista.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <Package className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhum item na lista. Toque no + para adicionar do catálogo.
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {itensLista.map((li) => (
            <li
              key={li.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{li.itens?.nome ?? "—"}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {li.itens?.marca || "Sem marca"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="outline"
                  className="h-9 w-9"
                  aria-label="Diminuir"
                  onClick={() =>
                    setQtdMutation.mutate({
                      id: li.id,
                      quantidade: Number(li.quantidade) - 1,
                    })
                  }
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="w-8 text-center text-sm font-semibold tabular-nums">
                  {Number(li.quantidade)}
                </span>
                <Button
                  size="icon"
                  variant="outline"
                  className="h-9 w-9"
                  aria-label="Aumentar"
                  onClick={() =>
                    setQtdMutation.mutate({
                      id: li.id,
                      quantidade: Number(li.quantidade) + 1,
                    })
                  }
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="h-9 w-9"
                aria-label="Mover para outra lista"
                onClick={() => setMoveItem(li)}
              >
                <ArrowRightLeft className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-9 w-9 text-destructive"
                aria-label="Remover"
                onClick={() => removerMutation.mutate(li.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        aria-label="Adicionar item"
        onClick={() => setAddingOpen(true)}
        className="fixed bottom-24 right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
      >
        <Plus className="h-6 w-6" />
      </button>

      <AdicionarItensDialog
        open={addingOpen}
        onOpenChange={setAddingOpen}
        listaId={listaId}
        itensNaLista={itensLista.map((i) => i.item_id)}
      />

      <CompartilharDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        listaId={listaId}
      />

      <MoverItemDialog
        item={moveItem}
        onOpenChange={(o) => !o && setMoveItem(null)}
        listaAtualId={listaId}
      />
    </>
  );
}

function AdicionarItensDialog({
  open,
  onOpenChange,
  listaId,
  itensNaLista,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  listaId: string;
  itensNaLista: string[];
}) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");

  const { data: catalogo = [] } = useQuery({
    queryKey: ["itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("itens")
        .select("id, nome, marca")
        .order("nome", { ascending: true });
      if (error) throw error;
      return data as ItemCat[];
    },
    enabled: open,
  });

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const base = catalogo.filter((i) => !itensNaLista.includes(i.id));
    if (!q) return base;
    return base.filter(
      (i) =>
        i.nome.toLowerCase().includes(q) ||
        (i.marca ?? "").toLowerCase().includes(q),
    );
  }, [catalogo, busca, itensNaLista]);

  const addMutation = useMutation({
    mutationFn: async (item_id: string) => {
      const { error } = await supabase
        .from("lista_itens")
        .insert({ lista_id: listaId, item_id, quantidade: 1 });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lista-itens", listaId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle>Adicionar itens</DialogTitle>
          <DialogDescription>Escolha do seu catálogo.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar item"
            className="h-11 pl-9"
          />
        </div>
        <div className="-mx-2 flex-1 overflow-y-auto px-2">
          {filtrados.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nada por aqui. Cadastre novos itens na aba Itens.
            </p>
          ) : (
            <ul className="space-y-2 py-2">
              {filtrados.map((i) => (
                <li
                  key={i.id}
                  className="flex items-center gap-3 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{i.nome}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {i.marca || "Sem marca"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => addMutation.mutate(i.id)}
                    disabled={addMutation.isPending}
                  >
                    <Plus className="mr-1 h-4 w-4" /> Adicionar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompartilharDialog({
  open,
  onOpenChange,
  listaId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  listaId: string;
}) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const compartilhar = useServerFn(compartilharListaPorEmail);
  const listarMembros = useServerFn(listarMembrosDaLista);

  const { data: membros = [] } = useQuery({
    queryKey: ["membros", listaId],
    queryFn: () => listarMembros({ data: { listaId } }),
    enabled: open,
  });

  const shareMutation = useMutation({
    mutationFn: (email: string) => compartilhar({ data: { listaId, email } }),
    onSuccess: (res) => {
      toast.success(`Compartilhado com ${res.email}`);
      setEmail("");
      qc.invalidateQueries({ queryKey: ["membros", listaId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Compartilhar lista</DialogTitle>
          <DialogDescription>
            Digite o e-mail de outra pessoa cadastrada.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!email.trim()) return;
            shareMutation.mutate(email.trim());
          }}
          className="space-y-3"
        >
          <Label htmlFor="share-email">E-mail</Label>
          <div className="flex gap-2">
            <Input
              id="share-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pessoa@email.com"
              className="h-12"
              required
            />
            <Button type="submit" size="lg" disabled={shareMutation.isPending}>
              {shareMutation.isPending ? "…" : "Convidar"}
            </Button>
          </div>
        </form>
        <div className="mt-2">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <Users className="h-4 w-4" /> Quem tem acesso
          </p>
          {membros.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Só você por enquanto.
            </p>
          ) : (
            <ul className="space-y-1">
              {membros.map((m) => (
                <li
                  key={m.id}
                  className="rounded-md bg-secondary px-3 py-2 text-sm"
                >
                  {m.email || m.user_id}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MoverItemDialog({
  item,
  onOpenChange,
  listaAtualId,
}: {
  item: ListaItem | null;
  onOpenChange: (o: boolean) => void;
  listaAtualId: string;
}) {
  const qc = useQueryClient();
  const [destino, setDestino] = useState<string>("");
  const open = !!item;

  const { data: minhasListas = [] } = useQuery({
    queryKey: ["listas-proprias"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return [];
      const { data, error } = await supabase
        .from("listas")
        .select("id, nome")
        .eq("dono", userData.user.id);
      if (error) throw error;
      return data as { id: string; nome: string }[];
    },
    enabled: open,
  });

  const moverMutation = useMutation({
    mutationFn: async () => {
      if (!item || !destino) throw new Error("Escolha uma lista");
      const { error: insErr } = await supabase.from("lista_itens").insert({
        lista_id: destino,
        item_id: item.item_id,
        quantidade: item.quantidade,
      });
      if (insErr) throw insErr;
      const { error: delErr } = await supabase
        .from("lista_itens")
        .delete()
        .eq("id", item.id);
      if (delErr) throw delErr;
    },
    onSuccess: () => {
      toast.success("Item movido");
      qc.invalidateQueries({ queryKey: ["lista-itens", listaAtualId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", destino] });
      onOpenChange(false);
      setDestino("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const opcoes = minhasListas.filter((l) => l.id !== listaAtualId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mover para outra lista</DialogTitle>
          <DialogDescription>
            Escolha uma das suas listas para receber o item.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {opcoes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Você só tem essa lista. Crie outra na aba Listas.
            </p>
          ) : (
            <Select value={destino} onValueChange={setDestino}>
              <SelectTrigger className="h-12">
                <SelectValue placeholder="Selecione a lista" />
              </SelectTrigger>
              <SelectContent>
                {opcoes.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => moverMutation.mutate()}
            disabled={!destino || moverMutation.isPending}
          >
            <ArrowRightLeft className="mr-2 h-4 w-4" />
            Mover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
