import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ArrowRightLeft,
  Barcode,
  Check,
  History,
  Loader2,
  Minus,
  MoreVertical,
  Plus,
  Search,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { formatBRL, formatQtd, parsePreco, precoParaTexto, subtotal } from "@/lib/compras";
import { ScannerCodigoBarras } from "@/components/ScannerCodigoBarras";
import { buscarProdutoPorCodigo } from "@/lib/produtos.functions";

type Lista = {
  id: string;
  nome: string;
  mercado: string | null;
  status: string;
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
  preco: number | null;
  itens: ItemCat | null;
};

type UltimaCompra = {
  item_id: string;
  preco: number | null;
  quantidade: number;
  mercado: string | null;
  comprado_em: string;
};

type ComprarSearch = { lista?: string };

export const Route = createFileRoute("/_authenticated/comprar")({
  validateSearch: (search: Record<string, unknown>): ComprarSearch => ({
    lista: typeof search.lista === "string" ? search.lista : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Comprar — Carrinho" },
      { name: "description", content: "Modo comprar: marque itens no mercado." },
    ],
  }),
  component: ComprarPage,
});

function ComprarPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { lista: listaSearch } = Route.useSearch();
  const [addingOpen, setAddingOpen] = useState(false);
  const [confirmFinalizar, setConfirmFinalizar] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [codigoNovo, setCodigoNovo] = useState<string | null>(null);
  const [destaque, setDestaque] = useState<string | null>(null);

  const { data: listas = [], isLoading: carregandoListas } = useQuery({
    queryKey: ["listas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("listas")
        .select("id, nome, mercado, status, dono, criado_em")
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return data as (Lista & { dono: string; criado_em: string })[];
    },
  });

  const abertas = useMemo(() => listas.filter((l) => l.status === "aberta"), [listas]);

  // Lista escolhida: a da URL (se ainda existir) ou a primeira aberta.
  const listaId =
    (listaSearch && listas.some((l) => l.id === listaSearch) ? listaSearch : null) ??
    abertas[0]?.id ??
    null;
  const lista = listas.find((l) => l.id === listaId) ?? null;

  function escolherLista(id: string) {
    navigate({ to: "/comprar", search: { lista: id } });
  }

  const { data: itensLista = [], isLoading: carregandoItens } = useQuery({
    queryKey: ["comprar-itens", listaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lista_itens")
        .select("id, item_id, quantidade, comprado, preco, itens(id, nome, marca)")
        .eq("lista_id", listaId!)
        .order("adicionado_em", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as ListaItem[];
    },
    enabled: !!listaId,
  });

  // Última compra de cada item, ignorando o que foi comprado nesta mesma lista
  // (senão a marcação de agora apareceria como "última compra").
  const { data: ultimas = new Map<string, UltimaCompra>() } = useQuery({
    queryKey: ["ultimas-compras", listaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("historico_compras")
        .select("item_id, preco, quantidade, mercado, comprado_em")
        .or(`lista_id.is.null,lista_id.neq.${listaId}`)
        .order("comprado_em", { ascending: false })
        .limit(1000);
      if (error) throw error;
      const mapa = new Map<string, UltimaCompra>();
      for (const reg of (data ?? []) as UltimaCompra[]) {
        // Já vem ordenado do mais recente para o mais antigo.
        if (!mapa.has(reg.item_id)) mapa.set(reg.item_id, reg);
      }
      return mapa;
    },
    enabled: !!listaId,
  });

  const mercadoMutation = useMutation({
    mutationFn: async (mercado: string | null) => {
      const { error } = await supabase.from("listas").update({ mercado }).eq("id", listaId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["listas"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const finalizarMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("listas")
        .update({ status: "finalizada" })
        .eq("id", listaId!);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["listas"] });
      toast.success("Compra finalizada");
      navigate({ to: "/historico" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Compra simultânea: o que a outra pessoa marcar na mesma lista chega aqui na hora.
  useEffect(() => {
    if (!listaId) return;
    const canal = supabase
      .channel(`lista-${listaId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "lista_itens",
          filter: `lista_id=eq.${listaId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
          qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "listas",
          filter: `id=eq.${listaId}`,
        },
        () => qc.invalidateQueries({ queryKey: ["listas"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [listaId, qc]);

  // Código de barras lido durante a compra.
  const codigoMutation = useMutation({
    mutationFn: async (codigo: string) => {
      const { data: achado, error } = await supabase
        .from("itens")
        .select("id, nome")
        .eq("codigo_barras", codigo)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!achado) return { tipo: "novo" as const, codigo };

      const jaNaLista = itensLista.find((i) => i.item_id === achado.id);
      if (jaNaLista) {
        return { tipo: "ja-na-lista" as const, nome: achado.nome, linhaId: jaNaLista.id };
      }

      const { error: insErr } = await supabase
        .from("lista_itens")
        .insert({ lista_id: listaId!, item_id: achado.id, quantidade: 1 });
      if (insErr) throw insErr;
      return { tipo: "adicionado" as const, nome: achado.nome };
    },
    onSuccess: (r) => {
      if (r.tipo === "novo") {
        setCodigoNovo(r.codigo);
        toast.info("Código não cadastrado. Dê um nome ao produto.");
        return;
      }
      if (r.tipo === "ja-na-lista") {
        setDestaque(r.linhaId);
        document
          .getElementById(`li-${r.linhaId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
        window.setTimeout(() => setDestaque(null), 2500);
        toast.info(`${r.nome} já está na lista`);
        return;
      }
      qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      toast.success(`${r.nome} adicionado`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const comprados = itensLista.filter((i) => i.comprado);
  const total = comprados.reduce((acc, i) => acc + (subtotal(i.preco, i.quantidade) ?? 0), 0);

  if (carregandoListas) {
    return (
      <>
        <PageHeader title="Comprar" subtitle="Modo mercado" />
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      </>
    );
  }

  if (!lista) {
    return (
      <>
        <PageHeader title="Comprar" subtitle="Modo mercado" />
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <ShoppingCart className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhuma lista aberta. Crie uma na aba Listas para começar a comprar.
          </p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Comprar"
        subtitle={lista.status === "finalizada" ? "Compra finalizada" : "Modo mercado"}
      />

      <div className="mb-4 space-y-3">
        <div className="space-y-2">
          <Label htmlFor="c-lista">Lista</Label>
          <Select value={lista.id} onValueChange={escolherLista}>
            <SelectTrigger id="c-lista" className="h-12">
              <SelectValue placeholder="Escolha a lista" />
            </SelectTrigger>
            <SelectContent>
              {(abertas.some((l) => l.id === lista.id) ? abertas : [lista, ...abertas]).map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.nome}
                  {l.status === "finalizada" ? " (finalizada)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <MercadoInput
          key={lista.id}
          valor={lista.mercado}
          onCommit={(v) => mercadoMutation.mutate(v)}
        />
      </div>

      {carregandoItens ? (
        <p className="text-center text-sm text-muted-foreground">Carregando…</p>
      ) : itensLista.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <ShoppingCart className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Lista vazia. Toque no + para adicionar itens na hora.
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {itensLista.map((li) => (
            <ItemCompraRow
              key={li.id}
              li={li}
              listaId={lista.id}
              mercado={lista.mercado}
              ultima={ultimas.get(li.item_id) ?? null}
              destacado={destaque === li.id}
            />
          ))}
        </ul>
      )}

      {/* Resumo + finalizar */}
      <div className="mt-4 rounded-xl border border-border bg-card p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-muted-foreground">
            {comprados.length} de {itensLista.length} {itensLista.length === 1 ? "item" : "itens"}
          </p>
          <p className="text-xl font-bold tabular-nums">{formatBRL(total)}</p>
        </div>
        <Button
          size="lg"
          className="mt-3 w-full"
          disabled={lista.status === "finalizada" || finalizarMutation.isPending}
          onClick={() => setConfirmFinalizar(true)}
        >
          <Check className="mr-2 h-4 w-4" />
          {lista.status === "finalizada" ? "Compra finalizada" : "Finalizar compra"}
        </Button>
      </div>

      <div className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-40 flex flex-col gap-3">
        <button
          type="button"
          aria-label="Ler código de barras"
          onClick={() => setScanOpen(true)}
          disabled={codigoMutation.isPending}
          className="grid h-14 w-14 place-items-center rounded-full border border-border bg-card text-foreground shadow-lg transition-transform active:scale-95 disabled:opacity-60"
        >
          <Barcode className="h-6 w-6" />
        </button>
        <button
          type="button"
          aria-label="Adicionar item"
          onClick={() => setAddingOpen(true)}
          className="grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
        >
          <Plus className="h-6 w-6" />
        </button>
      </div>

      <ScannerCodigoBarras
        open={scanOpen}
        onOpenChange={setScanOpen}
        titulo="Ler produto"
        descricao="O item entra na lista já com a última compra dele."
        onDetectado={(codigo) => codigoMutation.mutate(codigo)}
      />

      <NovoItemPeloCodigoDialog
        codigo={codigoNovo}
        onOpenChange={(o) => !o && setCodigoNovo(null)}
        listaId={lista.id}
        mercado={lista.mercado}
      />

      <AdicionarNaHoraDialog
        open={addingOpen}
        onOpenChange={setAddingOpen}
        listaId={lista.id}
        itensNaLista={itensLista.map((i) => i.item_id)}
        ultimas={ultimas}
      />

      <AlertDialog open={confirmFinalizar} onOpenChange={setConfirmFinalizar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finalizar esta compra?</AlertDialogTitle>
            <AlertDialogDescription>
              A lista será marcada como finalizada e sai do modo comprar. Os itens já marcados
              continuam no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmFinalizar(false);
                finalizarMutation.mutate();
              }}
            >
              Finalizar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function MercadoInput({
  valor,
  onCommit,
}: {
  valor: string | null;
  onCommit: (v: string | null) => void;
}) {
  const [texto, setTexto] = useState(valor ?? "");

  function commit() {
    const limpo = texto.trim();
    if ((valor ?? "") === limpo) return;
    onCommit(limpo || null);
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="c-mercado">Mercado</Label>
      <div className="relative">
        <Store className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="c-mercado"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          placeholder="Onde você está comprando"
          className="h-12 pl-9"
          maxLength={120}
        />
      </div>
    </div>
  );
}

function UltimaCompraAviso({ ultima }: { ultima: UltimaCompra | null }) {
  if (!ultima) return null;
  const data = new Date(ultima.comprado_em).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
      <History className="h-3 w-3 shrink-0" />
      <span className="truncate">
        Última: {data} • {formatQtd(ultima.quantidade)}x • {formatBRL(ultima.preco)} •{" "}
        {ultima.mercado || "sem mercado"}
      </span>
    </p>
  );
}

function ItemCompraRow({
  li,
  listaId,
  mercado,
  ultima,
  destacado,
}: {
  li: ListaItem;
  listaId: string;
  mercado: string | null;
  ultima: UltimaCompra | null;
  destacado?: boolean;
}) {
  const qc = useQueryClient();
  const [precoTexto, setPrecoTexto] = useState(precoParaTexto(li.preco));
  const [acoesOpen, setAcoesOpen] = useState(false);

  // Mantém o campo em sincronia quando o valor muda por fora (refetch).
  useEffect(() => {
    setPrecoTexto(precoParaTexto(li.preco));
  }, [li.preco]);

  function invalidar() {
    qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
    qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
  }

  /** Se o item já foi marcado, mantém o registro do histórico alinhado. */
  async function sincronizarHistorico(v: { quantidade: number; preco: number | null }) {
    const { data: reg, error } = await supabase
      .from("historico_compras")
      .select("id")
      .eq("lista_id", listaId)
      .eq("item_id", li.item_id)
      .order("comprado_em", { ascending: false })
      .limit(1);
    if (error) throw error;
    const alvo = reg?.[0];
    if (!alvo) return;
    const { error: upErr } = await supabase
      .from("historico_compras")
      .update({ quantidade: v.quantidade, preco: v.preco, mercado })
      .eq("id", alvo.id);
    if (upErr) throw upErr;
  }

  const salvarMutation = useMutation({
    mutationFn: async (v: { quantidade: number; preco: number | null }) => {
      const { error } = await supabase
        .from("lista_itens")
        .update({ quantidade: v.quantidade, preco: v.preco })
        .eq("id", li.id);
      if (error) throw error;
      if (li.comprado) await sincronizarHistorico(v);
    },
    onSuccess: invalidar,
    onError: (e: Error) => toast.error(e.message),
  });

  const marcarMutation = useMutation({
    mutationFn: async (comprado: boolean) => {
      const preco = parsePreco(precoTexto);
      if (comprado) {
        const { data: userData, error: uErr } = await supabase.auth.getUser();
        if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
        const { error } = await supabase
          .from("lista_itens")
          .update({ comprado: true, preco })
          .eq("id", li.id);
        if (error) throw error;
        const { error: histErr } = await supabase.from("historico_compras").insert({
          item_id: li.item_id,
          lista_id: listaId,
          mercado,
          preco,
          quantidade: li.quantidade,
          dono: userData.user.id,
        });
        if (histErr) throw histErr;
      } else {
        const { error } = await supabase
          .from("lista_itens")
          .update({ comprado: false })
          .eq("id", li.id);
        if (error) throw error;
        // Desmarcar desfaz o registro criado por esta compra.
        const { data: reg, error: selErr } = await supabase
          .from("historico_compras")
          .select("id")
          .eq("lista_id", listaId)
          .eq("item_id", li.item_id)
          .order("comprado_em", { ascending: false })
          .limit(1);
        if (selErr) throw selErr;
        if (reg?.[0]) {
          const { error: delErr } = await supabase
            .from("historico_compras")
            .delete()
            .eq("id", reg[0].id);
          if (delErr) throw delErr;
        }
      }
    },
    onSuccess: () => {
      invalidar();
      qc.invalidateQueries({ queryKey: ["historico"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const qtd = Number(li.quantidade);
  const linha = subtotal(parsePreco(precoTexto), qtd);

  function alterarQtd(delta: number) {
    const nova = Math.max(1, qtd + delta);
    if (nova === qtd) return;
    salvarMutation.mutate({ quantidade: nova, preco: parsePreco(precoTexto) });
  }

  function commitPreco() {
    const preco = parsePreco(precoTexto);
    if (preco === li.preco) return;
    salvarMutation.mutate({ quantidade: qtd, preco });
  }

  return (
    <li
      id={`li-${li.id}`}
      className={`rounded-xl border bg-card p-3 transition-colors ${
        destacado ? "border-primary ring-2 ring-primary" : "border-border"
      } ${li.comprado ? "opacity-60" : ""}`}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          checked={li.comprado}
          onCheckedChange={(v) => marcarMutation.mutate(v === true)}
          disabled={marcarMutation.isPending}
          aria-label={`Marcar ${li.itens?.nome ?? "item"} como comprado`}
          className="mt-1 h-6 w-6"
        />
        <div className="min-w-0 flex-1">
          <p className={`truncate font-medium ${li.comprado ? "line-through" : ""}`}>
            {li.itens?.nome ?? "—"}
          </p>
          <p className="truncate text-xs text-muted-foreground">{li.itens?.marca || "Sem marca"}</p>
          <UltimaCompraAviso ultima={ultima} />
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="-mr-1 h-9 w-9 shrink-0"
          aria-label={`Ações para ${li.itens?.nome ?? "item"}`}
          onClick={() => setAcoesOpen(true)}
        >
          <MoreVertical className="h-4 w-4" />
        </Button>
      </div>

      <AcoesItemDialog
        open={acoesOpen}
        onOpenChange={setAcoesOpen}
        li={li}
        listaAtualId={listaId}
      />

      <div className="mt-3 flex items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            className="h-9 w-9"
            aria-label="Diminuir"
            onClick={() => alterarQtd(-1)}
            disabled={salvarMutation.isPending}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <span className="w-8 text-center text-sm font-semibold tabular-nums">
            {formatQtd(qtd)}
          </span>
          <Button
            size="icon"
            variant="outline"
            className="h-9 w-9"
            aria-label="Aumentar"
            onClick={() => alterarQtd(1)}
            disabled={salvarMutation.isPending}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            R$
          </span>
          <Input
            value={precoTexto}
            onChange={(e) => setPrecoTexto(e.target.value)}
            onBlur={commitPreco}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            placeholder="Preço un."
            className="h-9 pl-9"
            inputMode="decimal"
            aria-label={`Preço de ${li.itens?.nome ?? "item"}`}
          />
        </div>

        <span className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums">
          {formatBRL(linha)}
        </span>
      </div>
    </li>
  );
}

function AdicionarNaHoraDialog({
  open,
  onOpenChange,
  listaId,
  itensNaLista,
  ultimas,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  listaId: string;
  itensNaLista: string[];
  ultimas: Map<string, UltimaCompra>;
}) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");

  const { data: catalogo = [] } = useQuery({
    queryKey: ["itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("itens")
        .select("id, nome, marca, codigo_barras, criado_em")
        .order("nome", { ascending: true });
      if (error) throw error;
      return data as (ItemCat & { codigo_barras: string | null })[];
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      toast.success("Item adicionado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cadastroRapidoMutation = useMutation({
    mutationFn: async (nome: string) => {
      const { data: userData, error: uErr } = await supabase.auth.getUser();
      if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
      const { data: novo, error } = await supabase
        .from("itens")
        .insert({ nome, dono: userData.user.id })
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
      qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      toast.success("Item cadastrado e adicionado");
      setBusca("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle>Adicionar na hora</DialogTitle>
          <DialogDescription>Busque no catálogo ou cadastre um item rápido.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar ou digitar um nome novo"
            className="h-11 pl-9"
          />
        </div>

        {busca.trim() && !nomeExiste && (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={cadastroRapidoMutation.isPending}
            onClick={() => cadastroRapidoMutation.mutate(busca.trim())}
          >
            <Plus className="mr-2 h-4 w-4" />
            Cadastrar “{busca.trim()}” e adicionar
          </Button>
        )}

        <div className="-mx-2 flex-1 overflow-y-auto px-2">
          {filtrados.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {busca.trim()
                ? "Nenhum item do catálogo com esse nome."
                : "Todos os itens do catálogo já estão na lista."}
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
                    <UltimaCompraAviso ultima={ultimas.get(i.id) ?? null} />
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

/**
 * Ações no corredor do mercado: tirar o item da lista atual ou mandar para
 * outra lista (inclusive uma criada na hora, para comprar em outro mercado).
 */
function AcoesItemDialog({
  open,
  onOpenChange,
  li,
  listaAtualId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  li: ListaItem;
  listaAtualId: string;
}) {
  const qc = useQueryClient();
  const [destino, setDestino] = useState("");
  const [novaLista, setNovaLista] = useState("");
  const [novoMercado, setNovoMercado] = useState("");

  const { data: minhasListas = [] } = useQuery({
    queryKey: ["listas-proprias"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return [];
      const { data, error } = await supabase
        .from("listas")
        .select("id, nome")
        .eq("dono", userData.user.id)
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return data as { id: string; nome: string }[];
    },
    enabled: open,
  });

  function invalidarTudo(outraListaId?: string) {
    qc.invalidateQueries({ queryKey: ["comprar-itens", listaAtualId] });
    qc.invalidateQueries({ queryKey: ["lista-itens", listaAtualId] });
    qc.invalidateQueries({ queryKey: ["listas"] });
    qc.invalidateQueries({ queryKey: ["listas-proprias"] });
    if (outraListaId) {
      qc.invalidateQueries({ queryKey: ["comprar-itens", outraListaId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", outraListaId] });
    }
  }

  async function moverPara(destinoId: string) {
    const { error: insErr } = await supabase.from("lista_itens").insert({
      lista_id: destinoId,
      item_id: li.item_id,
      quantidade: li.quantidade,
    });
    if (insErr) throw insErr;
    const { error: delErr } = await supabase.from("lista_itens").delete().eq("id", li.id);
    if (delErr) throw delErr;
  }

  const moverMutation = useMutation({
    mutationFn: async () => {
      if (!destino) throw new Error("Escolha uma lista");
      await moverPara(destino);
      return destino;
    },
    onSuccess: (destinoId) => {
      invalidarTudo(destinoId);
      toast.success("Item movido");
      onOpenChange(false);
      setDestino("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const criarEMoverMutation = useMutation({
    mutationFn: async () => {
      const nome = novaLista.trim();
      if (!nome) throw new Error("Dê um nome para a lista");
      const { data: userData, error: uErr } = await supabase.auth.getUser();
      if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
      const { data: criada, error } = await supabase
        .from("listas")
        .insert({
          nome,
          mercado: novoMercado.trim() || null,
          dono: userData.user.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      await moverPara(criada.id);
      return criada.id;
    },
    onSuccess: (novaId) => {
      invalidarTudo(novaId);
      toast.success("Lista criada e item movido");
      onOpenChange(false);
      setNovaLista("");
      setNovoMercado("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removerMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("lista_itens").delete().eq("id", li.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarTudo();
      toast.success("Item tirado da lista");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const opcoes = minhasListas.filter((l) => l.id !== listaAtualId);
  const ocupado =
    moverMutation.isPending || criarEMoverMutation.isPending || removerMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="truncate">{li.itens?.nome ?? "Item"}</DialogTitle>
          <DialogDescription>
            Tire da lista ou passe para outra compra, em outro mercado.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {opcoes.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="a-destino">Mover para uma lista existente</Label>
              <div className="flex gap-2">
                <Select value={destino} onValueChange={setDestino}>
                  <SelectTrigger id="a-destino" className="h-12 flex-1">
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
                <Button
                  size="lg"
                  onClick={() => moverMutation.mutate()}
                  disabled={!destino || ocupado}
                >
                  <ArrowRightLeft className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-border p-3">
            <Label htmlFor="a-nova">Ou criar outra lista com este item</Label>
            <Input
              id="a-nova"
              value={novaLista}
              onChange={(e) => setNovaLista(e.target.value)}
              placeholder="Nome da lista (ex.: Atacado)"
              className="h-12"
              maxLength={120}
            />
            <Input
              value={novoMercado}
              onChange={(e) => setNovoMercado(e.target.value)}
              placeholder="Mercado (opcional)"
              className="h-12"
              maxLength={120}
              aria-label="Mercado da nova lista"
            />
            <Button
              size="lg"
              variant="outline"
              className="w-full"
              onClick={() => criarEMoverMutation.mutate()}
              disabled={!novaLista.trim() || ocupado}
            >
              <Plus className="mr-2 h-4 w-4" />
              Criar lista e mover
            </Button>
          </div>

          <Button
            size="lg"
            variant="destructive"
            className="w-full"
            onClick={() => removerMutation.mutate()}
            disabled={ocupado}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Tirar da lista
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Código lido que ainda não existe no catálogo: cadastra e já joga na lista. */
function NovoItemPeloCodigoDialog({
  codigo,
  onOpenChange,
  listaId,
  mercado,
}: {
  codigo: string | null;
  onOpenChange: (o: boolean) => void;
  listaId: string;
  mercado: string | null;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [marca, setMarca] = useState("");
  const [precoTexto, setPrecoTexto] = useState("");
  const [jaComprei, setJaComprei] = useState(true);
  const open = codigo !== null;
  const buscarProduto = useServerFn(buscarProdutoPorCodigo);

  useEffect(() => {
    if (open) {
      setNome("");
      setMarca("");
      setPrecoTexto("");
      setJaComprei(true);
    }
  }, [open, codigo]);

  // Identifica o produto na base pública pelo código lido.
  const { data: achado, isFetching: identificando } = useQuery({
    queryKey: ["produto-codigo", codigo],
    queryFn: () => buscarProduto({ data: { codigo: codigo! } }),
    enabled: open && !!codigo,
    staleTime: 1000 * 60 * 60 * 24,
    retry: false,
  });

  useEffect(() => {
    if (!achado?.encontrado) return;
    setNome((n) => (n.trim() ? n : achado.nome));
    setMarca((m) => (m.trim() ? m : achado.marca));
  }, [achado]);

  const criarMutation = useMutation({
    mutationFn: async () => {
      const limpo = nome.trim();
      if (!limpo) throw new Error("Informe o nome do produto");
      const preco = parsePreco(precoTexto);
      const { data: userData, error: uErr } = await supabase.auth.getUser();
      if (uErr || !userData.user) throw uErr ?? new Error("Sem sessão");
      const { data: novo, error } = await supabase
        .from("itens")
        .insert({
          nome: limpo,
          marca: marca.trim() || null,
          codigo_barras: codigo,
          dono: userData.user.id,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: liErr } = await supabase.from("lista_itens").insert({
        lista_id: listaId,
        item_id: novo.id,
        quantidade: 1,
        preco,
        comprado: jaComprei,
      });
      if (liErr) throw liErr;
      if (jaComprei) {
        const { error: histErr } = await supabase.from("historico_compras").insert({
          item_id: novo.id,
          lista_id: listaId,
          mercado,
          preco,
          quantidade: 1,
          dono: userData.user.id,
        });
        if (histErr) throw histErr;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["itens"] });
      qc.invalidateQueries({ queryKey: ["comprar-itens", listaId] });
      qc.invalidateQueries({ queryKey: ["lista-itens", listaId] });
      qc.invalidateQueries({ queryKey: ["historico"] });
      toast.success(jaComprei ? "Produto no carrinho" : "Produto adicionado à lista");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{identificando ? "Identificando…" : "Produto novo"}</DialogTitle>
          <DialogDescription>
            {identificando
              ? "Procurando o produto pelo código."
              : achado?.encontrado
                ? "Confira o nome e informe o preço."
                : "Este código não está no seu catálogo nem na base pública."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            criarMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm">
            {identificando ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
            ) : (
              <Barcode className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate tabular-nums">{codigo}</span>
            {achado?.encontrado && (
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">{achado.fonte}</span>
            )}
          </div>

          {/* Preço primeiro: com o produto identificado, é só o que falta. */}
          <div className="space-y-2">
            <Label htmlFor="n-preco">Preço unitário</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                R$
              </span>
              <Input
                id="n-preco"
                value={precoTexto}
                onChange={(e) => setPrecoTexto(e.target.value)}
                placeholder="0,00"
                className="h-14 pl-10 text-lg"
                inputMode="decimal"
                autoFocus
              />
            </div>
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-border p-3">
            <Checkbox
              checked={jaComprei}
              onCheckedChange={(v) => setJaComprei(v === true)}
              className="h-6 w-6"
            />
            <span className="text-sm">Já coloquei no carrinho</span>
          </label>

          <div className="space-y-2">
            <Label htmlFor="n-nome">Nome *</Label>
            <Input
              id="n-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder={identificando ? "Buscando…" : "Ex.: Arroz integral"}
              className="h-12"
              required
              maxLength={120}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="n-marca">Marca</Label>
            <Input
              id="n-marca"
              value={marca}
              onChange={(e) => setMarca(e.target.value)}
              placeholder="Opcional"
              className="h-12"
              maxLength={80}
            />
          </div>
          <DialogFooter>
            {/* Nunca bloqueia por causa da consulta: no mercado, digitar o
                nome na mão tem que ser sempre possível. */}
            <Button type="submit" size="lg" disabled={criarMutation.isPending}>
              {criarMutation.isPending ? "Salvando…" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
