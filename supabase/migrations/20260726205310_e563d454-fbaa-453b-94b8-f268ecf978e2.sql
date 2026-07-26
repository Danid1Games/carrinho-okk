REVOKE ALL ON FUNCTION public.pode_acessar_lista(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_acessar_lista(UUID, UUID) TO authenticated, service_role;