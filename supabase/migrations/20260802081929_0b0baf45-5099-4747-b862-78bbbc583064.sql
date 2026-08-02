
-- The threat graph already has a "signed in users can read" policy, so this
-- lookup does not need elevated privileges. Downgrade to SECURITY INVOKER.
CREATE OR REPLACE FUNCTION public.lookup_threat_hashes(_hashes text[])
RETURNS SETOF public.global_threat_graph
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT * FROM public.global_threat_graph
   WHERE pattern_hash = ANY(_hashes)
   ORDER BY threat_score DESC
   LIMIT 25;
$$;

REVOKE EXECUTE ON FUNCTION public.lookup_threat_hashes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_threat_hashes(text[]) TO authenticated, service_role;

-- Remaining SECURITY DEFINER routines write to tables that deliberately have no
-- INSERT/UPDATE policies, so they must stay DEFINER. Re-assert that anon can
-- never reach them and that each is callable only by signed-in users.
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.broadcast_threat(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.broadcast_threat(text, text, text, text, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.vote_threat(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_threat(text, text) TO authenticated, service_role;

-- Trigger-only functions must never be callable through the API.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.validate_scan_status() FROM PUBLIC, anon, authenticated;
