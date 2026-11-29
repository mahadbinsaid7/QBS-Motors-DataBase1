-- =============================================================================
-- LeadPilot AI — Phase 1 Production PostgreSQL & Supabase RLS Migration
-- Target: Supabase (PostgreSQL 15+, Supabase Auth)
-- Multi-Tenancy: Strict tenant_id isolation + Role-Based Access Control (RLS)
-- =============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. ENUMS & DOMAIN TYPES
-- -----------------------------------------------------------------------------
CREATE TYPE app_role AS ENUM ('owner', 'manager', 'sales_agent');
CREATE TYPE subscription_plan AS ENUM ('starter', 'professional', 'business');
CREATE TYPE subscription_status AS ENUM ('trialing', 'active', 'past_due', 'cancelled', 'suspended');
CREATE TYPE vehicle_status AS ENUM ('available', 'reserved', 'sold');
CREATE TYPE lead_source AS ENUM ('facebook_ad', 'instagram_ad', 'whatsapp', 'website_form', 'walk_in', 'referral', 'pakwheels', 'olx');
CREATE TYPE follow_up_status AS ENUM ('pending', 'completed', 'overdue', 'cancelled');
CREATE TYPE commission_type AS ENUM ('fixed_pkr', 'percent_profit');
CREATE TYPE commission_status AS ENUM ('pending', 'approved', 'paid');

-- -----------------------------------------------------------------------------
-- 2. UTILITY TRIGGER FOR updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 3. CORE TENANCY, BRANCHES, ROLES & PROFILES (PHASE 1)
-- -----------------------------------------------------------------------------
CREATE TABLE public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL DEFAULT 'Lahore',
  phone TEXT NOT NULL,
  default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'ur')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  city TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_branches_tenant_id ON public.branches(tenant_id);
CREATE TRIGGER trg_branches_updated_at
  BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.roles (
  code app_role PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL
);

INSERT INTO public.roles (code, label, description) VALUES
  ('owner', 'Owner / Admin', 'Full dealership access, billing, branches, team & audit logs'),
  ('manager', 'Manager', 'Team oversight, lead assignment, branches, commission approvals'),
  ('sales_agent', 'Sales Agent', 'Assigned leads, customer follow-ups, personal commissions');

-- Profiles link 1:1 with Supabase auth.users(id)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  role app_role NOT NULL DEFAULT 'sales_agent' REFERENCES public.roles(code),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, email)
);

CREATE INDEX idx_profiles_tenant_id ON public.profiles(tenant_id);
CREATE INDEX idx_profiles_tenant_role ON public.profiles(tenant_id, role);
CREATE INDEX idx_profiles_branch_id ON public.profiles(branch_id);
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. SUBSCRIPTIONS & PLAN LIMITS (PHASE 1 + PHASE 6)
-- -----------------------------------------------------------------------------
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan subscription_plan NOT NULL DEFAULT 'starter',
  status subscription_status NOT NULL DEFAULT 'trialing',
  price_pkr INTEGER NOT NULL DEFAULT 2999,
  max_agents INTEGER NOT NULL DEFAULT 2,
  max_branches INTEGER NOT NULL DEFAULT 1,
  ai_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_tenant_id ON public.subscriptions(tenant_id);
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. PIPELINE STAGES, CUSTOMERS, INVENTORY, LEADS (PHASE 2-3 FOUNDATION)
-- -----------------------------------------------------------------------------
CREATE TABLE public.pipeline_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  position INTEGER NOT NULL,
  is_won BOOLEAN NOT NULL DEFAULT FALSE,
  is_lost BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);

CREATE INDEX idx_pipeline_stages_tenant ON public.pipeline_stages(tenant_id, position);

CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  customer_type TEXT NOT NULL DEFAULT 'buyer' CHECK (customer_type IN ('buyer', 'seller', 'both')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customers_tenant_phone ON public.customers(tenant_id, phone);

CREATE TABLE public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year >= 1980 AND year <= 2030),
  mileage_km INTEGER NOT NULL DEFAULT 0 CHECK (mileage_km >= 0),
  color TEXT NOT NULL DEFAULT '',
  registration_city TEXT NOT NULL DEFAULT 'Lahore',
  asking_price_pkr BIGINT NOT NULL CHECK (asking_price_pkr >= 0),
  purchase_cost_pkr BIGINT NOT NULL DEFAULT 0 CHECK (purchase_cost_pkr >= 0),
  status vehicle_status NOT NULL DEFAULT 'available',
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vehicles_tenant_status ON public.vehicles(tenant_id, status);

CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  assigned_agent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  stage_id UUID NOT NULL REFERENCES public.pipeline_stages(id),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  source lead_source NOT NULL DEFAULT 'whatsapp',
  car_interest TEXT NOT NULL DEFAULT '',
  budget_pkr BIGINT,
  lost_reason TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leads_tenant_stage ON public.leads(tenant_id, stage_id);
CREATE INDEX idx_leads_tenant_agent ON public.leads(tenant_id, assigned_agent_id);

CREATE TABLE public.lead_vehicle_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lead_id, vehicle_id)
);

CREATE INDEX idx_lvi_tenant ON public.lead_vehicle_interests(tenant_id);

CREATE TABLE public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_activities_tenant_lead ON public.activities(tenant_id, lead_id);

CREATE TABLE public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  assigned_agent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  status follow_up_status NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_follow_ups_tenant_due ON public.follow_ups(tenant_id, assigned_agent_id, due_at);

-- -----------------------------------------------------------------------------
-- 6. DEALS, COMMISSIONS, AI LOGS & SECURITY AUDIT LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE public.deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  lead_id UUID NOT NULL REFERENCES public.leads(id),
  vehicle_id UUID REFERENCES public.vehicles(id),
  agent_id UUID NOT NULL REFERENCES public.profiles(id),
  sale_price_pkr BIGINT NOT NULL CHECK (sale_price_pkr >= 0),
  purchase_cost_pkr BIGINT NOT NULL DEFAULT 0 CHECK (purchase_cost_pkr >= 0),
  profit_pkr BIGINT GENERATED ALWAYS AS (sale_price_pkr - purchase_cost_pkr) STORED,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_deals_tenant_closed ON public.deals(tenant_id, closed_at);

CREATE TABLE public.commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  rule_type commission_type NOT NULL DEFAULT 'percent_profit',
  rate_value NUMERIC(10, 2) NOT NULL CHECK (rate_value >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_commission_rules_tenant ON public.commission_rules(tenant_id, agent_id);

CREATE TABLE public.commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL UNIQUE REFERENCES public.deals(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES public.profiles(id),
  amount_pkr BIGINT NOT NULL CHECK (amount_pkr >= 0),
  status commission_status NOT NULL DEFAULT 'pending',
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_commissions_tenant_agent ON public.commissions(tenant_id, agent_id);

CREATE TABLE public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  feature TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_usage_tenant ON public.ai_usage_logs(tenant_id, created_at);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_tenant_created ON public.audit_logs(tenant_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) HELPER FUNCTIONS
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

-- -----------------------------------------------------------------------------
-- 8. ENABLE RLS ON EVERY TENANT-OWNED TABLE
-- -----------------------------------------------------------------------------
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_vehicle_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 9. STRICT RLS POLICIES (TENANT ISOLATION + ROLE ACCESS)
-- -----------------------------------------------------------------------------

-- TENANTS: Users can only read their own tenant; only owners can update it.
CREATE POLICY tenants_select_own ON public.tenants
  FOR SELECT USING (id = public.current_tenant_id());

CREATE POLICY tenants_update_owner ON public.tenants
  FOR UPDATE USING (id = public.current_tenant_id() AND public.current_app_role() = 'owner')
  WITH CHECK (id = public.current_tenant_id() AND public.current_app_role() = 'owner');

-- BRANCHES: All tenant users can read branches; owners & managers can write.
CREATE POLICY branches_select_tenant ON public.branches
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY branches_insert_admin ON public.branches
  FOR INSERT WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  );

CREATE POLICY branches_update_admin ON public.branches
  FOR UPDATE USING (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  );

-- PROFILES: Owners & managers see all profiles in their tenant; sales agents see only themselves.
CREATE POLICY profiles_select_rbac ON public.profiles
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR id = auth.uid()
    )
  );

CREATE POLICY profiles_update_owner_or_self ON public.profiles
  FOR UPDATE USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() = 'owner'
      OR id = auth.uid()
    )
  )
  WITH CHECK (tenant_id = public.current_tenant_id());

-- SUBSCRIPTIONS: Tenant members can view plan status; only owners can update payment method.
CREATE POLICY subscriptions_select_tenant ON public.subscriptions
  FOR SELECT USING (tenant_id = public.current_tenant_id());

-- LEADS: Owners & managers see all tenant leads; sales agents see ONLY assigned leads.
CREATE POLICY leads_select_rbac ON public.leads
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR assigned_agent_id = auth.uid()
    )
  );

CREATE POLICY leads_insert_tenant ON public.leads
  FOR INSERT WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY leads_update_rbac ON public.leads
  FOR UPDATE USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR assigned_agent_id = auth.uid()
    )
  )
  WITH CHECK (tenant_id = public.current_tenant_id());

-- FOLLOW-UPS: Owners & managers see all; sales agents see only their assigned follow-ups.
CREATE POLICY follow_ups_select_rbac ON public.follow_ups
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR assigned_agent_id = auth.uid()
    )
  );

-- COMMISSIONS: Owners & managers see all & approve; sales agents see ONLY their own commissions.
CREATE POLICY commissions_select_rbac ON public.commissions
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR agent_id = auth.uid()
    )
  );

CREATE POLICY commissions_update_admin ON public.commissions
  FOR UPDATE USING (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  )
  WITH CHECK (tenant_id = public.current_tenant_id());

-- AUDIT LOGS: Owners & managers only; strictly tenant-scoped.
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  );

-- SHARED TENANT TABLES (pipeline_stages, customers, vehicles, activities, deals, commission_rules, ai_usage_logs)
CREATE POLICY stages_tenant_all ON public.pipeline_stages
  FOR ALL USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY customers_tenant_all ON public.customers
  FOR ALL USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY vehicles_tenant_all ON public.vehicles
  FOR ALL USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY lvi_tenant_all ON public.lead_vehicle_interests
  FOR ALL USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY activities_tenant_all ON public.activities
  FOR ALL USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY deals_tenant_rbac ON public.deals
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.current_app_role() IN ('owner', 'manager')
      OR agent_id = auth.uid()
    )
  );

CREATE POLICY commission_rules_admin ON public.commission_rules
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  )
  WITH CHECK (tenant_id = public.current_tenant_id());

CREATE POLICY ai_usage_tenant_select ON public.ai_usage_logs
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND public.current_app_role() IN ('owner', 'manager')
  );
