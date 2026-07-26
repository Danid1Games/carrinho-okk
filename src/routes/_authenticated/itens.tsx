import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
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
import { toast } from "sonner";
import { Plus, Search, Package, Trash2, Barcode, Loader2 } from "lucide-react";
import { ScannerCodigoBarras } from "@/components/ScannerCodigoBarras";
import { buscarProdutoPorCodigo } from "@/lib/produtos.functions";

type Item = {
  id: string;
  nome: string;
  marca: string | null;
  codigo_barras: string | null;
  criado_em: string;
};

const itemSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome").max(120, "Nome muito longo"),
  marca: z.string().trim().max(80, "Marca muito longa").optional().or(z.literal("")),
  codigo_barras: z.string().trim().max(64, "Código muito longo").optional().or(z.literal("")),
});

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
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const [scanBusca, setScanBusca] = useState(false);
  const [codigoNovo, setCodigoNovo] = useState("");

  const { data: itens = [], isLoading } = useQuery({
    queryKey: ["itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("itens")
        .select("id, nome, marca, codigo_barras, criado_em")
        .order("nome", { ascending: true });
      if (error) throw error;
      return data as Item[];
    },
  });

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return itens;
    return itens.filter(
      (i) =>
        i.nome.toLowerCase().includes(q) ||
        (i.marca ?? "").toLowerCase().includes(q) ||
        (i.codigo_barras ?? "").toLowerCase().includes(q),
    );
  }, [itens, busca]);

  const saveMutation = useMutation({
    mutationFn: async (input: {
      id?: string;
      nome: string;
      marca: string | null;
      codigo_barras: string | null;
    }) => {
      if (input.id) {
        const { error } = await supabase
          .from("itens")
          .update({
            nome: input.nome,
            marca: input.marca,
            codigo_barras: input.codigo_barras,
          })
          .eq("id", input.id);
        if (error) throw error;
      } else {
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) throw userErr ?? new Error("Sem sessão");
        const { error } = await supabase.from("itens").insert({
          nome: input.nome,
          marca: input.marca,
          codigo_barras: input.codigo_barras,
          dono: userData.user.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["itens"] });
      toast.success("Item salvo");
      setEditing(null);
      setCreating(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("itens").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["itens"] });
      toast.success("Item excluído");
      setEditing(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="Itens" subtitle="Seu catálogo de produtos" />

      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, marca ou código"
            className="h-12 pl-9"
            inputMode="search"
          />
        </div>
        <Button
          size="icon"
          variant="outline"
          className="h-12 w-12 shrink-0"
          aria-label="Ler código de barras"
          onClick={() => setScanBusca(true)}
        >
          <Barcode className="h-5 w-5" />
        </Button>
      </div>

      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      ) : filtrados.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <Package className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {itens.length === 0
              ? "Nenhum item cadastrado ainda. Toque no + para começar."
              : "Nenhum item encontrado para essa busca."}
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {filtrados.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setEditing(item)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors active:bg-accent"
              >
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                  <Package className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[item.marca, item.codigo_barras].filter(Boolean).join(" • ") || "Sem marca"}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Botão flutuante + */}
      <button
        type="button"
        aria-label="Adicionar item"
        onClick={() => {
          setCodigoNovo("");
          setCreating(true);
        }}
        className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
      >
        <Plus className="h-6 w-6" />
      </button>

      <ScannerCodigoBarras
        open={scanBusca}
        onOpenChange={setScanBusca}
        titulo="Buscar por código"
        descricao="Leia o código para achar ou cadastrar o produto."
        onDetectado={(codigo) => {
          const achado = itens.find((i) => i.codigo_barras === codigo);
          if (achado) {
            setBusca(codigo);
            setEditing(achado);
            toast.success(`Encontrado: ${achado.nome}`);
          } else {
            setCodigoNovo(codigo);
            setCreating(true);
            toast.info("Código novo. Complete o cadastro.");
          }
        }}
      />

      <ItemFormDialog
        open={creating}
        onOpenChange={setCreating}
        title="Novo item"
        initial={codigoNovo ? { codigo_barras: codigoNovo } : undefined}
        onSubmit={(v) =>
          saveMutation.mutate({
            nome: v.nome,
            marca: v.marca || null,
            codigo_barras: v.codigo_barras || null,
          })
        }
        saving={saveMutation.isPending}
      />

      <ItemFormDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar item"
        initial={editing ?? undefined}
        onSubmit={(v) =>
          saveMutation.mutate({
            id: editing!.id,
            nome: v.nome,
            marca: v.marca || null,
            codigo_barras: v.codigo_barras || null,
          })
        }
        onDelete={() => editing && deleteMutation.mutate(editing.id)}
        deleting={deleteMutation.isPending}
        saving={saveMutation.isPending}
      />
    </>
  );
}

function ItemFormDialog({
  open,
  onOpenChange,
  title,
  initial,
  onSubmit,
  onDelete,
  saving,
  deleting,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  initial?: Partial<Item>;
  onSubmit: (v: { nome: string; marca: string; codigo_barras: string }) => void;
  onDelete?: () => void;
  saving?: boolean;
  deleting?: boolean;
}) {
  const [nome, setNome] = useState(initial?.nome ?? "");
  const [marca, setMarca] = useState(initial?.marca ?? "");
  const [codigo, setCodigo] = useState(initial?.codigo_barras ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [scanCampo, setScanCampo] = useState(false);
  const [identificando, setIdentificando] = useState(false);
  const buscarProduto = useServerFn(buscarProdutoPorCodigo);

  /** Consulta a base pública e preenche o que ainda estiver em branco. */
  const identificar = useCallback(
    async (codigoLido: string) => {
      setIdentificando(true);
      try {
        const r = await buscarProduto({ data: { codigo: codigoLido } });
        if (r.encontrado) {
          setNome((n) => (n.trim() ? n : r.nome));
          setMarca((m) => (m.trim() ? m : r.marca));
          toast.success(`Identificado: ${r.nome}`);
        } else {
          toast.info("Código não encontrado na base pública. Digite o nome.");
        }
      } catch {
        toast.error("Não deu para consultar o código agora.");
      } finally {
        setIdentificando(false);
      }
    },
    [buscarProduto],
  );

  // Reset when opening
  const key = `${open}-${initial?.id ?? "new"}-${initial?.codigo_barras ?? ""}`;
  useMemoReset(key, () => {
    setNome(initial?.nome ?? "");
    setMarca(initial?.marca ?? "");
    setCodigo(initial?.codigo_barras ?? "");
    setErro(null);
    // Aberto por leitura de código, sem nome ainda: identifica sozinho.
    if (open && initial?.codigo_barras && !initial?.nome) {
      identificar(initial.codigo_barras);
    }
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = itemSchema.safeParse({
      nome,
      marca,
      codigo_barras: codigo,
    });
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? "Dados inválidos");
      return;
    }
    setErro(null);
    onSubmit({
      nome: parsed.data.nome,
      marca: parsed.data.marca ?? "",
      codigo_barras: parsed.data.codigo_barras ?? "",
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Preencha os dados do produto.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="f-nome" className="flex items-center gap-2">
                Nome *
                {identificando && (
                  <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    identificando pelo código…
                  </span>
                )}
              </Label>
              <Input
                id="f-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Arroz integral"
                className="h-12"
                autoFocus
                required
                maxLength={120}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="f-marca">Marca</Label>
              <Input
                id="f-marca"
                value={marca}
                onChange={(e) => setMarca(e.target.value)}
                placeholder="Ex.: Tio João"
                className="h-12"
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="f-cod">Código de barras</Label>
              <div className="flex gap-2">
                <Input
                  id="f-cod"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="Opcional"
                  className="h-12 flex-1"
                  inputMode="numeric"
                  maxLength={64}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-12 w-12 shrink-0"
                  aria-label="Ler código de barras"
                  onClick={() => setScanCampo(true)}
                >
                  <Barcode className="h-5 w-5" />
                </Button>
              </div>
            </div>
            {erro && <p className="text-sm text-destructive">{erro}</p>}
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              {onDelete ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  onClick={() => setConfirmDel(true)}
                  disabled={saving || deleting}
                  className="sm:mr-auto"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Excluir
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" size="lg" disabled={saving || deleting}>
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ScannerCodigoBarras
        open={scanCampo}
        onOpenChange={setScanCampo}
        onDetectado={(c) => {
          setCodigo(c);
          identificar(c);
        }}
      />

      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este item?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O item será removido do seu catálogo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDel(false);
                onDelete?.();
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

// Small helper: run a reset when a key changes (mimics `key` prop for hooks).
function useMemoReset(key: string, fn: () => void) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current !== key) {
      last.current = key;
      fn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
