-- ============ Organizations ============
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organizations TO authenticated;
GRANT ALL ON public.organizations TO service_role;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

CREATE TYPE public.org_role AS ENUM ('admin', 'member');

CREATE TABLE public.org_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role public.org_role NOT NULL DEFAULT 'member',
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_memberships TO authenticated;
GRANT ALL ON public.org_memberships TO service_role;
ALTER TABLE public.org_memberships ENABLE ROW LEVEL SECURITY;

-- Security-definer membership helpers: bypass RLS so membership policies that
-- read org_memberships cannot recurse.
CREATE OR REPLACE FUNCTION public.is_org_member(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
     WHERE org_id = _org AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
     WHERE org_id = _org AND user_id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_org_member(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_org_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_org_admin(uuid) TO authenticated;

CREATE POLICY "Members read their organizations" ON public.organizations
  FOR SELECT TO authenticated USING (public.is_org_member(id));
CREATE POLICY "Admins update their organizations" ON public.organizations
  FOR UPDATE TO authenticated USING (public.is_org_admin(id)) WITH CHECK (public.is_org_admin(id));
CREATE POLICY "Owner deletes organization" ON public.organizations
  FOR DELETE TO authenticated USING (owner_id = auth.uid());

CREATE POLICY "Members read org memberships" ON public.org_memberships
  FOR SELECT TO authenticated USING (public.is_org_member(org_id));
CREATE POLICY "Admins add members" ON public.org_memberships
  FOR INSERT TO authenticated WITH CHECK (public.is_org_admin(org_id));
CREATE POLICY "Admins update members" ON public.org_memberships
  FOR UPDATE TO authenticated USING (public.is_org_admin(org_id)) WITH CHECK (public.is_org_admin(org_id));
CREATE POLICY "Admins remove members" ON public.org_memberships
  FOR DELETE TO authenticated USING (public.is_org_admin(org_id));

-- Bootstrap: creating a workspace also makes the creator its first admin.
CREATE OR REPLACE FUNCTION public.create_organization(_name text)
RETURNS public.organizations LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _org public.organizations;
  _slug text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _name IS NULL OR length(btrim(_name)) < 2 THEN RAISE EXCEPTION 'name too short'; END IF;

  _slug := regexp_replace(lower(btrim(_name)), '[^a-z0-9]+', '-', 'g');
  _slug := btrim(_slug, '-') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.organizations (name, slug, owner_id)
  VALUES (left(btrim(_name), 120), _slug, _uid)
  RETURNING * INTO _org;

  INSERT INTO public.org_memberships (org_id, user_id, role)
  VALUES (_org.id, _uid, 'admin');

  RETURN _org;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_organization(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization(text) TO authenticated;

-- ============ Simulations ============
CREATE TABLE public.simulations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  name text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  difficulty text NOT NULL DEFAULT 'medium',
  vector_category text NOT NULL DEFAULT 'Phishing',
  sender_label text NOT NULL DEFAULT 'IT Helpdesk',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  lure_label text NOT NULL DEFAULT 'Review now',
  red_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  micro_lesson jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.simulations TO authenticated;
GRANT ALL ON public.simulations TO service_role;
ALTER TABLE public.simulations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read org simulations" ON public.simulations
  FOR SELECT TO authenticated USING (public.is_org_member(org_id));
CREATE POLICY "Admins create simulations" ON public.simulations
  FOR INSERT TO authenticated WITH CHECK (public.is_org_admin(org_id) AND created_by = auth.uid());
CREATE POLICY "Admins update simulations" ON public.simulations
  FOR UPDATE TO authenticated USING (public.is_org_admin(org_id)) WITH CHECK (public.is_org_admin(org_id));
CREATE POLICY "Admins delete simulations" ON public.simulations
  FOR DELETE TO authenticated USING (public.is_org_admin(org_id));

CREATE TABLE public.simulation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  simulation_id uuid NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  event_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (simulation_id, user_id, event_type)
);
GRANT SELECT, INSERT ON public.simulation_events TO authenticated;
GRANT ALL ON public.simulation_events TO service_role;
ALTER TABLE public.simulation_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read all events, members read own" ON public.simulation_events
  FOR SELECT TO authenticated USING (public.is_org_admin(org_id) OR user_id = auth.uid());
CREATE POLICY "Members record own events" ON public.simulation_events
  FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id) AND user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.validate_simulation_event()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.event_type NOT IN ('delivered','opened','clicked','reported') THEN
    RAISE EXCEPTION 'invalid event_type: %', NEW.event_type;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_simulation_event_trg
  BEFORE INSERT OR UPDATE ON public.simulation_events
  FOR EACH ROW EXECUTE FUNCTION public.validate_simulation_event();

CREATE TRIGGER organizations_updated_at BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER simulations_updated_at BEFORE UPDATE ON public.simulations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_org_memberships_user ON public.org_memberships(user_id);
CREATE INDEX idx_simulations_org ON public.simulations(org_id, created_at DESC);
CREATE INDEX idx_simulation_events_sim ON public.simulation_events(simulation_id);