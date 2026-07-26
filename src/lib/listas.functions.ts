import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const compartilharSchema = z.object({
  listaId: z.string().uuid(),
  email: z.string().trim().email().max(255),
});

export const compartilharListaPorEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => compartilharSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Confirm caller owns the list (RLS also enforces this on insert).
    const { data: lista, error: listaErr } = await supabase
      .from("listas")
      .select("id, dono")
      .eq("id", data.listaId)
      .maybeSingle();
    if (listaErr) throw new Error(listaErr.message);
    if (!lista || lista.dono !== userId) {
      throw new Error("Só o dono da lista pode compartilhar.");
    }

    // Look up target user by email via admin client (server-only).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const emailLower = data.email.toLowerCase();
    // @ts-expect-error admin API accepts filter option
    const { data: usersData, error: usersErr } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (usersErr) throw new Error(usersErr.message);
    const alvo = usersData.users.find(
      (u) => (u.email ?? "").toLowerCase() === emailLower,
    );
    if (!alvo) throw new Error("Nenhum usuário cadastrado com esse e-mail.");
    if (alvo.id === userId) throw new Error("Você já é dono desta lista.");

    const { error: insErr } = await supabase
      .from("lista_membros")
      .insert({ lista_id: data.listaId, user_id: alvo.id });
    if (insErr) {
      if (insErr.code === "23505") {
        throw new Error("Essa pessoa já tem acesso à lista.");
      }
      throw new Error(insErr.message);
    }
    return { ok: true, email: alvo.email ?? emailLower };
  });

const listarMembrosSchema = z.object({ listaId: z.string().uuid() });

export const listarMembrosDaLista = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => listarMembrosSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: membros, error } = await supabase
      .from("lista_membros")
      .select("id, user_id, criado_em")
      .eq("lista_id", data.listaId);
    if (error) throw new Error(error.message);
    if (!membros || membros.length === 0) return [];

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const emails: Record<string, string> = {};
    await Promise.all(
      membros.map(async (m) => {
        const { data: u } = await supabaseAdmin.auth.admin.getUserById(m.user_id);
        emails[m.user_id] = u.user?.email ?? "";
      }),
    );
    return membros.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      email: emails[m.user_id] ?? "",
    }));
  });
