-- 1. scan_history: async status + user feedback
ALTER TABLE public.scan_history
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'complete',
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS is_false_positive boolean,
  ADD COLUMN IF NOT EXISTS feedback_comments text,
  ADD COLUMN IF NOT EXISTS feedback_at timestamptz;

CREATE OR REPLACE FUNCTION public.validate_scan_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status NOT IN ('pending','complete','failed') THEN
    RAISE EXCEPTION 'invalid status: %', NEW.status;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.validate_scan_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS scan_history_validate_status ON public.scan_history;
CREATE TRIGGER scan_history_validate_status
  BEFORE INSERT OR UPDATE ON public.scan_history
  FOR EACH ROW EXECUTE FUNCTION public.validate_scan_status();

ALTER TABLE public.scan_history REPLICA IDENTITY FULL;
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scan_history;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END
$$;

-- 2. Sliding-window rate limiting
CREATE TABLE IF NOT EXISTS public.rate_limit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  bucket text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rate_limit_events_lookup
  ON public.rate_limit_events (user_id, bucket, created_at DESC);

GRANT ALL ON public.rate_limit_events TO service_role;
ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  _bucket text,
  _limit integer,
  _window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _count integer;
  _oldest timestamptz;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  DELETE FROM public.rate_limit_events
   WHERE created_at < now() - make_interval(secs => _window_seconds * 4)
     AND user_id = _uid;

  SELECT count(*), min(created_at) INTO _count, _oldest
    FROM public.rate_limit_events
   WHERE user_id = _uid
     AND bucket = _bucket
     AND created_at > now() - make_interval(secs => _window_seconds);

  IF _count >= _limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'limit', _limit,
      'retry_after_seconds',
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM (_oldest + make_interval(secs => _window_seconds)) - now()))::int)
    );
  END IF;

  INSERT INTO public.rate_limit_events (user_id, bucket) VALUES (_uid, _bucket);

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', _limit - _count - 1,
    'limit', _limit,
    'retry_after_seconds', 0
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO authenticated;