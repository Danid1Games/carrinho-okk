
-- ITENS (catálogo pessoal do usuário)
CREATE TABLE public.itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dono UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  marca TEXT,
  codigo_barras TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens TO authenticated;
GRANT ALL ON public.itens TO service_role;
ALTER TABLE public.itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "itens_owner_all" ON public.itens FOR ALL TO authenticated
  USING (auth.uid() = dono) WITH CHECK (auth.uid() = dono);

-- LISTAS
CREATE TABLE public.listas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  mercado TEXT,
  dono UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','finalizada')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listas TO authenticated;
GRANT ALL ON public.listas TO service_role;
ALTER TABLE public.listas ENABLE ROW LEVEL SECURITY;

-- LISTA_MEMBROS
CREATE TABLE public.lista_membros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lista_id UUID NOT NULL REFERENCES public.listas(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(lista_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lista_membros TO authenticated;
GRANT ALL ON public.lista_membros TO service_role;
ALTER TABLE public.lista_membros ENABLE ROW LEVEL SECURITY;

-- Security definer para checar acesso a uma lista (evita recursão em RLS)
CREATE OR REPLACE FUNCTION public.pode_acessar_lista(_lista_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.listas l
    WHERE l.id = _lista_id AND l.dono = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.lista_membros m
    WHERE m.lista_id = _lista_id AND m.user_id = _user_id
  );
$$;

-- Policies listas
CREATE POLICY "listas_select" ON public.listas FOR SELECT TO authenticated
  USING (dono = auth.uid() OR public.pode_acessar_lista(id, auth.uid()));
CREATE POLICY "listas_insert" ON public.listas FOR INSERT TO authenticated
  WITH CHECK (dono = auth.uid());
CREATE POLICY "listas_update" ON public.listas FOR UPDATE TO authenticated
  USING (dono = auth.uid()) WITH CHECK (dono = auth.uid());
CREATE POLICY "listas_delete" ON public.listas FOR DELETE TO authenticated
  USING (dono = auth.uid());

-- Policies lista_membros
CREATE POLICY "membros_select" ON public.lista_membros FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.listas l WHERE l.id = lista_id AND l.dono = auth.uid()
  ));
CREATE POLICY "membros_insert" ON public.lista_membros FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.listas l WHERE l.id = lista_id AND l.dono = auth.uid()
  ));
CREATE POLICY "membros_delete" ON public.lista_membros FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.listas l WHERE l.id = lista_id AND l.dono = auth.uid()
  ) OR user_id = auth.uid());

-- LISTA_ITENS
CREATE TABLE public.lista_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lista_id UUID NOT NULL REFERENCES public.listas(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.itens(id) ON DELETE CASCADE,
  quantidade NUMERIC NOT NULL DEFAULT 1,
  comprado BOOLEAN NOT NULL DEFAULT false,
  preco NUMERIC,
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lista_itens TO authenticated;
GRANT ALL ON public.lista_itens TO service_role;
ALTER TABLE public.lista_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lista_itens_all" ON public.lista_itens FOR ALL TO authenticated
  USING (public.pode_acessar_lista(lista_id, auth.uid()))
  WITH CHECK (public.pode_acessar_lista(lista_id, auth.uid()));

-- HISTORICO_COMPRAS
CREATE TABLE public.historico_compras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.itens(id) ON DELETE CASCADE,
  lista_id UUID REFERENCES public.listas(id) ON DELETE SET NULL,
  mercado TEXT,
  preco NUMERIC,
  quantidade NUMERIC NOT NULL DEFAULT 1,
  comprado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  dono UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.historico_compras TO authenticated;
GRANT ALL ON public.historico_compras TO service_role;
ALTER TABLE public.historico_compras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "historico_owner_all" ON public.historico_compras FOR ALL TO authenticated
  USING (dono = auth.uid()) WITH CHECK (dono = auth.uid());
