// Helpers compartilhados pelas telas de Comprar e Histórico.

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return "—";
  return brl.format(valor);
}

/** Converte o texto digitado ("3,50" ou "3.50") em número. Vazio/inválido → null. */
export function parsePreco(texto: string): number | null {
  const limpo = texto
    .replace(/[^\d,.]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  if (!limpo) return null;
  const n = Number(limpo);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function precoParaTexto(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return "";
  return String(valor).replace(".", ",");
}

/** Quantidades são NUMERIC no banco: mostra 2 em vez de 2.0 e 1,5 em vez de 1.5. */
export function formatQtd(valor: number): string {
  return String(Number(valor)).replace(".", ",");
}

export function subtotal(preco: number | null, quantidade: number): number | null {
  if (preco == null) return null;
  return preco * Number(quantidade);
}
