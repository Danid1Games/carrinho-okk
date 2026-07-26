import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft,
  Barcode,
  Check,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Users,
  ArrowRightLeft,
  Package,
} from "lucide-react";
import { compartilharListaPorEmail, listarMembrosDaLista } from "@/lib/listas.functions";
import { buscarProdutoPorCodigo } from "@/lib/produtos.functions";
import { ScannerCodigoBarras } from "@/components/ScannerCodigoBarras";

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
  codigo_barras: string | null;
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
  const [editOpen, setEditOpen] = useState(false);
  const [moveItem, setMoveItem] = useState<ListaItem | null>(null);

  const { data: meuId } = useQuery({
    queryKey: ["meu-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
    staleTime: Infinity,
  });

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
        <Button asChild variant="ghost" size="icon" className="-ml-2 h-10 w-10" aria-label="Voltar">
          <Link to="/listas">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <PageHeader title={lista?.nome ?? "Lista"} subtitle={lista?.mercado ?? "Sem mercado"} />
        </div>
      </div>

      <div className="mb-4 flex gap-2">
        {lista?.dono === meuId && (
          <Button size="lg" variant="outline" className="flex-1" onClick={() => setEditOpen(true)}>
            <Pencil className="mr-2 h-4 w-4" /> Editar
          </Button>
        )}
        <Button size="lg" variant="outline" className="flex-1" onClick={() => setShareOpen(true)}>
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
        className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
      >
        <Plus className="h-6 w-6" />
      </button>

      <AdicionarItensDialog
        open={addingOpen}
        onOpenChange={setAddingOpen}
        listaId={listaId}
        itensNaLista={itensLista.map((i) => i.item_id)}
      />

      <EditarListaDialog open={editOpen} onOpenChange={setEditOpen} lista={lista ?? null} />

      <CompartilharDialog open={shareOpen} onOpenChange={setShareOpen} listaId={listaId} />

      <MoverItemDialog
        item={moveItem}
        onOpenChange={(o) => !o && setMoveItem(null)}
        listaAtualId={listaId}
      />
    </>
  );
}

/** Renomear, trocar o mercado, reabrir/finalizar ou excluir a lista. */
function EditarListaDialog({
  open,
  onOpenChange,
  lista,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  lista: Lista | null;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [nome, setNome] = useState("");
  const [mercado, setMercado] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (open && lista) {
      setNome(lista.nome);
      setMercado(lista.mercado ?? "");
    }
  }, [open, lista]);

  function invalidar() {
    qc.invalidateQueries({ queryKey: ["lista", lista?.id] });
    qc.invalidateQueries({ queryKey: ["listas"] });
    qc.invalidateQueries({ queryKey: ["listas-proprias"] });
  }

  const salvarMutation = useMutation({
    mutationFn: async () => {
      const limpo = nome.trim();
      if (!limpo) throw new Error("Informe o nome da lista");
      const { error } = await supabase
        .from("listas")
        .update({ nome: limpo, mercado: mercado.trim() || null })
        .eq("id", lista!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar();
      toast.success("Lista atualizada");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMutation = useMutation({
    mutationFn: async (novo: string) => {
      const { error } = await supabase.from("listas").update({ status: novo }).eq("id", lista!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar();
      toast.success("Situação da lista alterada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const excluirMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("listas").delete().eq("id", lista!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar();
      toast.success("Lista excluída");
      onOpenChange(false);
      navigate({ to: "/listas" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const finalizada = lista?.status === "finalizada";
  const ocupado = salvarMutation.isPending || statusMutation.isPending || excluirMutation.isPending;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar lista</DialogTitle>
            <DialogDescription>Mude o nome, o mercado ou a situação.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              salvarMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="e-nome">Nome *</Label>
              <Input
                id="e-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Compras da semana"
                className="h-12"
                required
                maxLength={120}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="e-mercado">Mercado</Label>
              <Input
                id="e-mercado"
                value={mercado}
                onChange={(e) => setMercado(e.target.value)}
                placeholder="Opcional"
                className="h-12"
                maxLength={120}
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={ocupado}>
              {salvarMutation.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </form>

          <div className="space-y-2 border-t border-border pt-4">
            <Button
              size="lg"
              variant="outline"
              className="w-full"
              disabled={ocupado}
              onClick={() => statusMutation.mutate(finalizada ? "aberta" : "finalizada")}
            >
              {finalizada ? (
                <>
                  <RotateCcw className="mr-2 h-4 w-4" /> Reabrir lista
                </>
              ) : (
                <>
                  <Check className="mr-2 h-4 w-4" /> Marcar como finalizada
                </>
              )}
            </Button>
            <Button
              size="lg"
              variant="destructive"
              className="w-full"
              disabled={ocupado}
              onClick={() => setConfirmDel(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" /> Excluir lista
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta lista?</AlertDialogTitle>
            <AlertDialogDescription>
              Os itens desta lista serão removidos junto. Seu catálogo e o histórico de compras não
              são afetados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDel(false);
                excluirMutation.mutate();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
  const [scanOpen, setScanOpen] = useState(false);
  const [identificando, setIdentificando] = useState(false);
  // Código lido que ainda não existe: fica pendente até o cadastro rápido.
  const [pendente, setPendente] = useState<{ codigo: string; marca: string } | null>(null);
  const buscarProduto = useServerFn(buscarProdutoPorCodigo);

  const { data: catalogo = [] } = useQuery({
    queryKey: ["itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("itens")
        .select("id, nome, marca, codigo_barras, criado_em")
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
      (i) => i.nome.toLowerCase().includes(q) || (i.marca ?? "").toLowerCase().includes(q),
    );
  }, [catalogo, busca, itensNaLista]);

  const nomeExiste = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return catalogo.some((i) => i.nome.trim().toLowerCase() === q);
  }, [catalogo, busca]);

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

  const criarMutation = useMutation({
    mutationFn: async (nome: string) => {
      const { data: userData, error: uErr } = await supabase.auth.getUser();
      if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
      const { data: novo, error } = await supabase
        .from("itens")
        .insert({
          nome,
          marca: pendente?.marca || null,
          codigo_barras: pendente?.codigo ?? null,
          dono: userData.user.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: liErr } = await supabase
        .from("lista_itens")
        .insert({ lista_id: listaId, item_id: novo.id, quantidade: 1 });
      if (liErr) throw liErr;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["itens"] });
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      toast.success("Item cadastrado e adicionado");
      setBusca("");
      setPendente(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function aoLerCodigo(codigo: string) {
    const doCatalogo = catalogo.find((i) => i.codigo_barras === codigo);
    if (doCatalogo) {
      if (itensNaLista.includes(doCatalogo.id)) {
        toast.info(`${doCatalogo.nome} já está na lista`);
      } else {
        addMutation.mutate(doCatalogo.id);
        toast.success(`${doCatalogo.nome} adicionado`);
      }
      return;
    }
    // Fora do catálogo: tenta identificar na base pública.
    setIdentificando(true);
    try {
      const r = await buscarProduto({ data: { codigo } });
      if (r.encontrado) {
        setBusca(r.nome);
        setPendente({ codigo, marca: r.marca });
        toast.success(`Identificado: ${r.nome}`);
      } else {
        setBusca("");
        setPendente({ codigo, marca: "" });
        toast.info("Código novo. Digite o nome do produto.");
      }
    } catch {
      setPendente({ codigo, marca: "" });
      toast.error("Não deu para consultar o código agora.");
    } finally {
      setIdentificando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle>Adicionar itens</DialogTitle>
          <DialogDescription>
            Escolha do catálogo, leia o código ou cadastre na hora.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar ou digitar um nome novo"
              className="h-11 pl-9"
            />
          </div>
          <Button
            size="icon"
            variant="outline"
            className="h-11 w-11 shrink-0"
            aria-label="Ler código de barras"
            onClick={() => setScanOpen(true)}
            disabled={identificando}
          >
            {identificando ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Barcode className="h-5 w-5" />
            )}
          </Button>
        </div>

        {pendente && (
          <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-xs">
            <Barcode className="h-3 w-3 shrink-0" />
            <span className="truncate tabular-nums">
              Código {pendente.codigo} será salvo no item novo
            </span>
          </p>
        )}

        {busca.trim() && !nomeExiste && (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={criarMutation.isPending}
            onClick={() => criarMutation.mutate(busca.trim())}
          >
            <Plus className="mr-2 h-4 w-4" />
            Cadastrar “{busca.trim()}” e adicionar
          </Button>
        )}

        <ScannerCodigoBarras
          open={scanOpen}
          onOpenChange={setScanOpen}
          titulo="Ler produto"
          descricao="O item entra na lista pelo código de barras."
          onDetectado={aoLerCodigo}
        />

        <div className="-mx-2 flex-1 overflow-y-auto px-2">
          {filtrados.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {busca.trim()
                ? "Nenhum item do catálogo com esse nome."
                : "Catálogo vazio. Digite um nome acima para cadastrar."}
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
          <DialogDescription>Digite o e-mail de outra pessoa cadastrada.</DialogDescription>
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
            <p className="text-sm text-muted-foreground">Só você por enquanto.</p>
          ) : (
            <ul className="space-y-1">
              {membros.map((m) => (
                <li key={m.id} className="rounded-md bg-secondary px-3 py-2 text-sm">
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
      const { error: delErr } = await supabase.from("lista_itens").delete().eq("id", item.id);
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
          <DialogDescription>Escolha uma das suas listas para receber o item.</DialogDescription>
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
