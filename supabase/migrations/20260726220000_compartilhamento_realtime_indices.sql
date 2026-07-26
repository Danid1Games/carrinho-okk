-- Compra simultânea em lista compartilhada + índices de apoio.
--
-- Problema corrigido aqui: a policy "itens_owner_all" só permite ler public.itens
-- ao dono do item. Quem recebe uma lista compartilhada enxerga lista_itens mas
-- recebe NULL no join com itens, ou seja, vê a lista sem os nomes dos produtos.

-- Libera SELECT em um item quando ele aparece em alguma lista que o usuário
-- pode acessar. SECURITY DEFINER para não recorrer em RLS.
CREATE OR REPLACE FUNCTION public.pode_ver_item(_item_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lista_itens li
    JOIN public.listas l ON l.id = li.lista_id
    WHERE li.item_id = _item_id
      AND (
        l.dono = _user_id
        OR EXISTS (
          SELECT 1 FROM public.lista_membros m
          WHERE m.lista_id = l.id AND m.user_id = _user_id
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.pode_ver_item(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_item(UUID, UUID) TO authenticated, service_role;

-- Policy só de leitura: escrever/alterar/excluir item segue sendo só do dono,
-- pela policy "itens_owner_all" que já existe.
DROP POLICY IF EXISTS "itens_select_compartilhado" ON public.itens;
CREATE POLICY "itens_select_compartilhado" ON public.itens FOR SELECT TO authenticated
  USING (public.pode_ver_item(id, auth.uid()));

-- Realtime: as duas pessoas veem na hora o que a outra marcou/alterou.
ALTER TABLE public.lista_itens REPLICA IDENTITY FULL;
ALTER TABLE public.listas REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.lista_itens;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.listas;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- Índices: busca por código de barras, última compra do item e itens da lista.
CREATE INDEX IF NOT EXISTS idx_itens_dono_codigo
  ON public.itens (dono, codigo_barras)
  WHERE codigo_barras IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_historico_dono_item_data
  ON public.historico_compras (dono, item_id, comprado_em DESC);

CREATE INDEX IF NOT EXISTS idx_lista_itens_lista ON public.lista_itens (lista_id);
CREATE INDEX IF NOT EXISTS idx_lista_itens_item ON public.lista_itens (item_id);
CREATE INDEX IF NOT EXISTS idx_lista_membros_user ON public.lista_membros (user_id);
