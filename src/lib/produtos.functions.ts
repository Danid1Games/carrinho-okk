import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const buscaSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(6, "Código curto demais")
    .max(64)
    .regex(/^[0-9A-Za-z._-]+$/, "Código inválido"),
});

// As bases do projeto Open Food Facts são abertas e não pedem chave.
// A ordem cobre o que costuma entrar num carrinho de supermercado.
const CAMPOS = "product_name,product_name_pt,generic_name,generic_name_pt,brands,quantity";

const FONTES = [
  { nome: "Open Food Facts", host: "world.openfoodfacts.org" },
  { nome: "Open Beauty Facts", host: "world.openbeautyfacts.org" },
  { nome: "Open Products Facts", host: "world.openproductsfacts.org" },
];

const USER_AGENT = "Carrinho/1.0 (app de lista de compras)";

type ProdutoOFF = {
  product_name?: string;
  product_name_pt?: string;
  generic_name?: string;
  generic_name_pt?: string;
  brands?: string;
  quantity?: string;
};

type RespostaOFF = { status?: number; product?: ProdutoOFF };

/** Descarta nomes que não descrevem nada: vazios, "2.0", uma letra solta. */
function nomeUtilizavel(texto?: string): string {
  const s = (texto ?? "").trim();
  if (s.length < 3) return "";
  if (/^[\d.,\s-]+$/.test(s)) return "";
  return s;
}

function sinalDeTimeout(ms: number): AbortSignal | undefined {
  try {
    return AbortSignal.timeout?.(ms);
  } catch {
    return undefined;
  }
}

/**
 * Descobre nome e marca de um produto pelo código de barras, consultando as
 * bases públicas do Open Food Facts. Retorna { encontrado: false } em silêncio
 * quando o código não está catalogado — quem chamou pede o nome ao usuário.
 */
export const buscarProdutoPorCodigo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => buscaSchema.parse(data))
  .handler(async ({ data }) => {
    for (const fonte of FONTES) {
      try {
        const url = `https://${fonte.host}/api/v2/product/${encodeURIComponent(
          data.codigo,
        )}.json?fields=${CAMPOS}`;
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          signal: sinalDeTimeout(4000),
        });
        if (!res.ok) continue;

        const json = (await res.json()) as RespostaOFF;
        if (json.status !== 1 || !json.product) continue;

        const p = json.product;
        const marcas = (p.brands ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        // A base é colaborativa e traz sujeira: nomes vazios, só a versão do
        // produto ("2.0"), uma letra solta. Nesses casos a marca descreve
        // melhor o que está na prateleira do que o campo de nome.
        const base =
          [p.product_name_pt, p.product_name, p.generic_name_pt, p.generic_name]
            .map(nomeUtilizavel)
            .find(Boolean) || marcas.join(" ");
        if (!base) continue;

        // "Leite Integral" + "1 L" vira "Leite Integral 1 L", que é o que
        // ajuda na gôndola. Se o nome já traz o volume, não repete.
        const volume = (p.quantity ?? "").trim();
        const nome =
          volume && !base.toLowerCase().includes(volume.toLowerCase()) ? `${base} ${volume}` : base;

        const marca = marcas[0] ?? "";

        return {
          encontrado: true as const,
          nome: nome.slice(0, 120),
          marca: marca.slice(0, 80),
          fonte: fonte.nome,
        };
      } catch {
        // Fonte fora do ar ou lenta: tenta a próxima.
      }
    }
    return { encontrado: false as const };
  });
