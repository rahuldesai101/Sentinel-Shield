
-- ============ scan_history additions ============
ALTER TABLE public.scan_history
  ADD COLUMN IF NOT EXISTS threat_hash text,
  ADD COLUMN IF NOT EXISTS blocked_by_graph boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS defense_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS defense_strategy text,
  ADD COLUMN IF NOT EXISTS defense_log jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS scan_history_threat_hash_idx ON public.scan_history (threat_hash);

-- ============ global_threat_graph ============
CREATE TABLE IF NOT EXISTS public.global_threat_graph (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_hash text NOT NULL UNIQUE,
  signature_type text NOT NULL DEFAULT 'content',
  signature_preview text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Other Spam',
  risk_level text NOT NULL DEFAULT 'high',
  threat_score numeric NOT NULL DEFAULT 50,
  sightings integer NOT NULL DEFAULT 1,
  confirmations integer NOT NULL DEFAULT 0,
  disputes integer NOT NULL DEFAULT 0,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS global_threat_graph_score_idx ON public.global_threat_graph (threat_score DESC);

GRANT SELECT ON public.global_threat_graph TO authenticated;
GRANT ALL ON public.global_threat_graph TO service_role;
ALTER TABLE public.global_threat_graph ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone signed in can read the threat graph"
  ON public.global_threat_graph FOR SELECT TO authenticated USING (true);

-- ============ threat_graph_votes ============
CREATE TABLE IF NOT EXISTS public.threat_graph_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  threat_id uuid NOT NULL REFERENCES public.global_threat_graph(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  vote text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (threat_id, user_id)
);

GRANT SELECT ON public.threat_graph_votes TO authenticated;
GRANT ALL ON public.threat_graph_votes TO service_role;
ALTER TABLE public.threat_graph_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own votes"
  ON public.threat_graph_votes FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- ============ honeypot_payloads ============
CREATE TABLE IF NOT EXISTS public.honeypot_payloads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id uuid NOT NULL REFERENCES public.scan_history(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  strategy text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  canary_token text,
  status text NOT NULL DEFAULT 'staged',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS honeypot_payloads_scan_idx ON public.honeypot_payloads (scan_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.honeypot_payloads TO authenticated;
GRANT ALL ON public.honeypot_payloads TO service_role;
ALTER TABLE public.honeypot_payloads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own honeypot payloads"
  ON public.honeypot_payloads FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============ updated_at triggers ============
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS update_global_threat_graph_updated_at ON public.global_threat_graph;
CREATE TRIGGER update_global_threat_graph_updated_at
  BEFORE UPDATE ON public.global_threat_graph
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_threat_graph_votes_updated_at ON public.threat_graph_votes;
CREATE TRIGGER update_threat_graph_votes_updated_at
  BEFORE UPDATE ON public.threat_graph_votes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_honeypot_payloads_updated_at ON public.honeypot_payloads;
CREATE TRIGGER update_honeypot_payloads_updated_at
  BEFORE UPDATE ON public.honeypot_payloads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ lookup: fast hash interception ============
CREATE OR REPLACE FUNCTION public.lookup_threat_hashes(_hashes text[])
RETURNS SETOF public.global_threat_graph
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.global_threat_graph
   WHERE pattern_hash = ANY(_hashes)
   ORDER BY threat_score DESC
   LIMIT 25;
$$;

REVOKE EXECUTE ON FUNCTION public.lookup_threat_hashes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_threat_hashes(text[]) TO authenticated, service_role;

-- ============ broadcast: propagate a critical verdict ============
CREATE OR REPLACE FUNCTION public.broadcast_threat(
  _hash text, _signature_type text, _preview text, _category text, _risk_level text
) RETURNS public.global_threat_graph
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.global_threat_graph;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  INSERT INTO public.global_threat_graph AS g
    (pattern_hash, signature_type, signature_preview, category, risk_level, threat_score)
  VALUES (_hash, _signature_type, left(coalesce(_preview,''), 120), _category, _risk_level, 60)
  ON CONFLICT (pattern_hash) DO UPDATE
    SET sightings = g.sightings + 1,
        last_seen = now(),
        threat_score = LEAST(100, g.threat_score + 3),
        category = EXCLUDED.category,
        risk_level = EXCLUDED.risk_level
  RETURNING * INTO _row;

  RETURN _row;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.broadcast_threat(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.broadcast_threat(text, text, text, text, text) TO authenticated, service_role;

-- ============ vote: proof-of-stake consensus ============
CREATE OR REPLACE FUNCTION public.vote_threat(_hash text, _vote text)
RETURNS public.global_threat_graph
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _threat public.global_threat_graph;
  _prev text;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF _vote NOT IN ('confirm', 'false_positive') THEN
    RAISE EXCEPTION 'invalid vote';
  END IF;

  SELECT * INTO _threat FROM public.global_threat_graph WHERE pattern_hash = _hash;
  IF _threat.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT vote INTO _prev FROM public.threat_graph_votes
   WHERE threat_id = _threat.id AND user_id = _uid;

  IF _prev = _vote THEN
    RETURN _threat;
  END IF;

  INSERT INTO public.threat_graph_votes (threat_id, user_id, vote)
  VALUES (_threat.id, _uid, _vote)
  ON CONFLICT (threat_id, user_id) DO UPDATE SET vote = EXCLUDED.vote, updated_at = now();

  UPDATE public.global_threat_graph SET
    confirmations = GREATEST(0, confirmations
      + CASE WHEN _vote = 'confirm' THEN 1 ELSE 0 END
      - CASE WHEN _prev = 'confirm' THEN 1 ELSE 0 END),
    disputes = GREATEST(0, disputes
      + CASE WHEN _vote = 'false_positive' THEN 1 ELSE 0 END
      - CASE WHEN _prev = 'false_positive' THEN 1 ELSE 0 END),
    threat_score = LEAST(100, GREATEST(0, threat_score
      + CASE WHEN _vote = 'confirm' THEN 8 ELSE -12 END
      + CASE WHEN _prev = 'confirm' THEN -8 WHEN _prev = 'false_positive' THEN 12 ELSE 0 END)),
    last_seen = now()
  WHERE id = _threat.id
  RETURNING * INTO _threat;

  RETURN _threat;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.vote_threat(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_threat(text, text) TO authenticated, service_role;
