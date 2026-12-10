
BEGIN;

-- =========================================================
-- UMUHUZA: SEPARATE MEMBERSHIP FOUNDATION
-- Initial enforcement state: DISABLED
-- Existing Premium and payment_requests remain untouched.
-- =========================================================

-- 1. Membership plans
CREATE TABLE IF NOT EXISTS public.membership_plans (
    plan_id text PRIMARY KEY,
    plan_name text NOT NULL,
    price_rwf integer NOT NULL CHECK (price_rwf > 0),
    duration_days integer NOT NULL DEFAULT 30
        CHECK (duration_days = 30),
    features jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.membership_plans
    (plan_id, plan_name, price_rwf, duration_days, features)
VALUES
(
    'standard',
    'Standard',
    300,
    30,
    '["Send messages", "Send interests", "Send likes"]'::jsonb
),
(
    'vip',
    'VIP',
    500,
    30,
    '["Send messages", "Send interests", "Send likes", "VIP status", "Verified badge"]'::jsonb
),
(
    'best_suite',
    'Best Suite',
    1000,
    30,
    '["Send messages", "Send interests", "Send likes", "VIP status", "Verified badge", "Request another member''s WhatsApp number with their consent"]'::jsonb
)
ON CONFLICT (plan_id) DO NOTHING;


-- 2. Launch configuration
-- Activation will be implemented separately.
-- No restrictions during development and testing.
CREATE TABLE IF NOT EXISTS public.membership_config (
    id integer PRIMARY KEY CHECK (id = 1),
    enabled boolean NOT NULL DEFAULT false,
    launch_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT membership_launch_state_check
        CHECK (enabled = false OR launch_at IS NOT NULL)
);

INSERT INTO public.membership_config (id, enabled, launch_at)
VALUES (1, false, NULL)
ON CONFLICT (id) DO NOTHING;


-- 3. Public payment instructions
CREATE TABLE IF NOT EXISTS public.membership_payment_instructions (
    instruction_id text PRIMARY KEY,
    payment_method text NOT NULL,
    display_name text NOT NULL,
    destination text NOT NULL,
    account_name text,
    network text,
    currency text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    display_order integer NOT NULL DEFAULT 0
);

INSERT INTO public.membership_payment_instructions
    (
        instruction_id,
        payment_method,
        display_name,
        destination,
        account_name,
        network,
        currency,
        display_order
    )
VALUES
(
    'mtn_code',
    'mtn_mobile_money',
    'MTN Mobile Money payment code',
    '594213',
    'NTAWURUHUNGA Vincent',
    NULL,
    'RWF',
    1
),
(
    'mtn_phone',
    'mtn_mobile_money',
    'MTN Mobile Money phone number',
    '0787448122',
    'NTAWURUHUNGA Vincent',
    NULL,
    'RWF',
    2
),
(
    'airtel_phone',
    'airtel_money',
    'Airtel Money',
    '0733777743',
    'NTAWURUHUNGA Vincent',
    NULL,
    'RWF',
    3
),
(
    'usdt_bep20',
    'usdt_bep20',
    'USDT deposit address',
    '0xb3309271ffae7b95d55719a9b9f50ac1f0d4ffb5',
    NULL,
    'BEP20',
    'USDT',
    4
),
(
    'usdt_trc20',
    'usdt_trc20',
    'USDT deposit address',
    'TBEEXzG6QCmbXtGgT6BCaU2dK5tQq1J26d',
    NULL,
    'TRC20',
    'USDT',
    5
)
ON CONFLICT (instruction_id) DO NOTHING;


-- 4. Membership payment requests
CREATE TABLE IF NOT EXISTS public.membership_payment_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL REFERENCES public.membership_plans(plan_id),
    amount_due_rwf integer NOT NULL,
    amount_paid numeric(12,2) NOT NULL CHECK (amount_paid > 0),
    payment_currency text NOT NULL
        CHECK (payment_currency IN ('RWF', 'USDT')),
    payment_method text NOT NULL
        CHECK (
            payment_method IN (
                'mtn_mobile_money',
                'airtel_money',
                'usdt_bep20',
                'usdt_trc20'
            )
        ),
    transaction_reference text,
    proof_path text,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note text,
    reviewed_by uuid REFERENCES auth.users(id),
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT membership_payment_review_consistency
        CHECK (
            (
                status = 'pending'
                AND reviewed_at IS NULL
                AND reviewed_by IS NULL
            )
            OR
            (
                status IN ('approved', 'rejected')
                AND reviewed_at IS NOT NULL
                AND reviewed_by IS NOT NULL
            )
        ),

    CONSTRAINT membership_payment_proof_check
        CHECK (
            NULLIF(trim(transaction_reference), '') IS NOT NULL
            OR NULLIF(trim(proof_path), '') IS NOT NULL
        )
);


-- Existing installations may already have this table with proof_url.
-- Preserve that legacy column and add the private R2 object path.
ALTER TABLE public.membership_payment_requests
    ADD COLUMN IF NOT EXISTS proof_path text;

-- Replace the legacy proof constraint with the private-path version.
ALTER TABLE public.membership_payment_requests
    DROP CONSTRAINT IF EXISTS membership_payment_proof_check;

ALTER TABLE public.membership_payment_requests
    ADD CONSTRAINT membership_payment_proof_check
    CHECK (
        NULLIF(trim(transaction_reference), '') IS NOT NULL
        OR NULLIF(trim(proof_path), '') IS NOT NULL
    );

-- Only one pending payment request per user at a time.
CREATE UNIQUE INDEX IF NOT EXISTS
    membership_one_pending_request_per_user_idx
ON public.membership_payment_requests (user_id)
WHERE status = 'pending';


CREATE INDEX IF NOT EXISTS
    membership_payment_user_history_idx
ON public.membership_payment_requests (user_id, created_at DESC);


-- 5. Validate new payment requests.
CREATE OR REPLACE FUNCTION public.prepare_membership_payment_request()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_price integer;
BEGIN
    IF auth.uid() IS NULL OR NEW.user_id <> auth.uid() THEN
        RAISE EXCEPTION
            'You can only submit your own membership payment';
    END IF;

    SELECT price_rwf
    INTO v_price
    FROM public.membership_plans
    WHERE plan_id = NEW.plan_id
      AND is_active = true;

    IF v_price IS NULL THEN
        RAISE EXCEPTION 'This membership plan is unavailable';
    END IF;

    IF (
        NEW.payment_method IN ('mtn_mobile_money', 'airtel_money')
        AND NEW.payment_currency <> 'RWF'
    ) OR (
        NEW.payment_method IN ('usdt_bep20', 'usdt_trc20')
        AND NEW.payment_currency <> 'USDT'
    ) THEN
        RAISE EXCEPTION
            'Payment currency does not match payment method';
    END IF;

    IF NEW.proof_path IS NOT NULL AND
       NEW.proof_path !~ (
           '^membership-proofs/' || NEW.user_id::text ||
           '/[A-Za-z0-9-]+\.(jpg|jpeg|png|pdf)$'
       ) THEN
        RAISE EXCEPTION
            'Invalid private membership proof path';
    END IF;

    NEW.amount_due_rwf := v_price;
    NEW.status := 'pending';
    NEW.admin_note := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.created_at := now();

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS
    prepare_membership_payment_request_trigger
ON public.membership_payment_requests;

CREATE TRIGGER prepare_membership_payment_request_trigger
BEFORE INSERT ON public.membership_payment_requests
FOR EACH ROW
EXECUTE FUNCTION public.prepare_membership_payment_request();


-- 6. Membership history.
-- Scheduled memberships represent approved renewals that have
-- not reached their start date yet.
CREATE TABLE IF NOT EXISTS public.memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    plan_id text NOT NULL REFERENCES public.membership_plans(plan_id),
    payment_request_id uuid NOT NULL UNIQUE
        REFERENCES public.membership_payment_requests(id),
    starts_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'active'
        CHECK (
            status IN ('scheduled', 'active', 'expired', 'revoked')
        ),
    approved_by uuid NOT NULL REFERENCES auth.users(id),
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT membership_expiry_check
        CHECK (expires_at > starts_at)
);

CREATE INDEX IF NOT EXISTS memberships_user_history_idx
ON public.memberships (user_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS memberships_user_validity_idx
ON public.memberships (user_id, expires_at DESC)
WHERE status IN ('active', 'scheduled');


-- 7. Administrator identity check.
-- Verify both the authenticated identity and confirmed Auth email.
CREATE OR REPLACE FUNCTION public.is_membership_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM auth.users AS u
        WHERE u.id = auth.uid()
          AND lower(u.email) = 'evijecarif57@gmail.com'
          AND u.email_confirmed_at IS NOT NULL
          AND lower(coalesce(auth.jwt() ->> 'email', ''))
              = 'evijecarif57@gmail.com'
    );
$function$;


-- 8. Secure manual payment review.
-- Renewal policy:
-- Start the new 30-day plan after the latest unexpired
-- active/scheduled membership, preserving remaining days.
--
-- Locking the user's Auth row serializes approvals for that
-- user, even when separate payment requests are reviewed
-- concurrently.
CREATE OR REPLACE FUNCTION public.review_membership_payment(
    p_request_id uuid,
    p_decision text,
    p_admin_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_request public.membership_payment_requests%ROWTYPE;
    v_duration integer;
    v_now timestamptz;
    v_latest_expiry timestamptz;
    v_starts_at timestamptz;
    v_expires_at timestamptz;
    v_membership_status text;
BEGIN
    IF auth.uid() IS NULL
       OR NOT public.is_membership_admin() THEN
        RAISE EXCEPTION 'Administrator access required';
    END IF;

    IF p_decision IS NULL
       OR p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION
            'Decision must be approved or rejected';
    END IF;

    SELECT *
    INTO v_request
    FROM public.membership_payment_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment request not found';
    END IF;

    IF v_request.status <> 'pending' THEN
        RAISE EXCEPTION
            'This payment request has already been reviewed';
    END IF;

    -- Serialize membership approvals for this user.
    PERFORM 1
    FROM auth.users
    WHERE id = v_request.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Membership account not found';
    END IF;

    v_now := clock_timestamp();

    UPDATE public.membership_payment_requests
    SET
        status = p_decision,
        admin_note = p_admin_note,
        reviewed_by = auth.uid(),
        reviewed_at = v_now
    WHERE id = p_request_id;

    IF p_decision = 'approved' THEN

        SELECT duration_days
        INTO v_duration
        FROM public.membership_plans
        WHERE plan_id = v_request.plan_id;

        IF v_duration IS NULL THEN
            RAISE EXCEPTION 'Membership plan not found';
        END IF;

        -- Find the latest unexpired membership period.
        SELECT max(expires_at)
        INTO v_latest_expiry
        FROM public.memberships
        WHERE user_id = v_request.user_id
          AND status IN ('active', 'scheduled')
          AND expires_at > v_now;

        -- Start now if there is no valid membership.
        -- Otherwise, queue this renewal after the latest expiry.
        v_starts_at := greatest(
            v_now,
            coalesce(v_latest_expiry, v_now)
        );

        v_expires_at :=
            v_starts_at + make_interval(days => v_duration);

        v_membership_status :=
            CASE
                WHEN v_starts_at <= v_now THEN 'active'
                ELSE 'scheduled'
            END;

        INSERT INTO public.memberships (
            user_id,
            plan_id,
            payment_request_id,
            starts_at,
            expires_at,
            status,
            approved_by
        )
        VALUES (
            v_request.user_id,
            v_request.plan_id,
            v_request.id,
            v_starts_at,
            v_expires_at,
            v_membership_status,
            auth.uid()
        );
    END IF;
END;
$function$;


-- 8A. Central membership eligibility check.
-- Enforcement remains inactive until membership_config is enabled
-- and its official launch_at timestamp is set.
CREATE OR REPLACE FUNCTION public.membership_user_can_interact(
    p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_enabled boolean;
    v_launch_at timestamptz;
    v_created_at timestamptz;
    v_gender text;
    v_now timestamptz;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT enabled, launch_at
    INTO v_enabled, v_launch_at
    FROM public.membership_config
    WHERE id = 1;

    -- No enforcement during development or before activation.
    IF NOT FOUND
       OR v_enabled IS DISTINCT FROM true
       OR v_launch_at IS NULL THEN
        RETURN true;
    END IF;

    SELECT created_at
    INTO v_created_at
    FROM auth.users
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Accounts registered before launch remain unrestricted.
    IF v_created_at < v_launch_at THEN
        RETURN true;
    END IF;

    SELECT lower(trim(gender))
    INTO v_gender
    FROM public.profiles
    WHERE id = p_user_id;

    -- A missing profile must not be treated as a verified male account.
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Only explicitly identified female accounts are unrestricted.
    -- Missing or unrecognized gender values fail closed.
    IF v_gender = 'female' THEN
        RETURN true;
    END IF;

    IF v_gender IS DISTINCT FROM 'male' THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    -- A scheduled membership cannot unlock access before starts_at.
    RETURN EXISTS (
        SELECT 1
        FROM public.memberships AS m
        WHERE m.user_id = p_user_id
          AND m.status IN ('active', 'scheduled')
          AND m.starts_at <= v_now
          AND m.expires_at > v_now
    );
END;
$function$;


-- 8B. Shared BEFORE INSERT trigger for restricted interactions.
CREATE OR REPLACE FUNCTION public.enforce_membership_interaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_sender_text text;
    v_sender_id uuid;
    v_auth_uid uuid;
BEGIN
    v_sender_text := to_jsonb(NEW) ->> TG_ARGV[0];

    IF v_sender_text IS NULL OR trim(v_sender_text) = '' THEN
        RAISE EXCEPTION 'Interaction sender is missing';
    END IF;

    v_sender_id := v_sender_text::uuid;
    v_auth_uid := auth.uid();

    -- Do not allow an authenticated user to submit for another account.
    IF v_auth_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    IF v_auth_uid <> v_sender_id THEN
        RAISE EXCEPTION 'You cannot send interactions for another account'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.membership_user_can_interact(v_sender_id) THEN
        RAISE EXCEPTION
            'An active UMUHUZA membership is required to perform this action'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$function$;


-- 8C. Protect outgoing messages.
CREATE TRIGGER membership_guard_messages_insert
BEFORE INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.enforce_membership_interaction('sender_id');


-- 8D. Protect outgoing likes.
CREATE TRIGGER membership_guard_likes_insert
BEFORE INSERT ON public.likes
FOR EACH ROW
EXECUTE FUNCTION public.enforce_membership_interaction('likerId');


-- 8E. Protect outgoing interests.
CREATE TRIGGER membership_guard_interests_insert
BEFORE INSERT ON public.interests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_membership_interaction('senderId');


-- 8F. These functions are for internal trigger execution only.
REVOKE ALL ON FUNCTION public.membership_user_can_interact(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.enforce_membership_interaction()
FROM PUBLIC, anon, authenticated;

-- 9. Enable row-level security on all new tables.
ALTER TABLE public.membership_plans
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.membership_config
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.membership_payment_instructions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.membership_payment_requests
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.memberships
    ENABLE ROW LEVEL SECURITY;


-- 10. Remove any existing policies on these new tables.
DROP POLICY IF EXISTS membership_plans_read
ON public.membership_plans;

DROP POLICY IF EXISTS membership_config_read
ON public.membership_config;

DROP POLICY IF EXISTS membership_instructions_read
ON public.membership_payment_instructions;

DROP POLICY IF EXISTS membership_requests_read_own
ON public.membership_payment_requests;

DROP POLICY IF EXISTS membership_requests_insert_own
ON public.membership_payment_requests;

DROP POLICY IF EXISTS memberships_read_own
ON public.memberships;


-- 11. Plans: publicly readable, not client-editable.
CREATE POLICY membership_plans_read
ON public.membership_plans
FOR SELECT
TO anon, authenticated
USING (is_active = true);


-- 12. Launch configuration: authenticated read-only.
CREATE POLICY membership_config_read
ON public.membership_config
FOR SELECT
TO authenticated
USING (true);


-- 13. Payment instructions: publicly readable.
CREATE POLICY membership_instructions_read
ON public.membership_payment_instructions
FOR SELECT
TO anon, authenticated
USING (is_active = true);


-- 14. Payment requests: users see their own requests.
-- The administrator can see all requests.
CREATE POLICY membership_requests_read_own
ON public.membership_payment_requests
FOR SELECT
TO authenticated
USING (
    user_id = auth.uid()
    OR public.is_membership_admin()
);


-- Users can submit their own pending payment requests.
CREATE POLICY membership_requests_insert_own
ON public.membership_payment_requests
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND status = 'pending'
);


-- 15. Membership history: users see their own records.
-- The administrator can see all membership records.
CREATE POLICY memberships_read_own
ON public.memberships
FOR SELECT
TO authenticated
USING (
    user_id = auth.uid()
    OR public.is_membership_admin()
);


-- 16. Explicit privileges on the new tables.
REVOKE ALL ON TABLE public.membership_plans
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.membership_config
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.membership_payment_instructions
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.membership_payment_requests
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.memberships
FROM PUBLIC, anon, authenticated;


GRANT SELECT ON public.membership_plans
TO anon, authenticated;

GRANT SELECT ON public.membership_config
TO authenticated;

GRANT SELECT ON public.membership_payment_instructions
TO anon, authenticated;

GRANT SELECT, INSERT ON public.membership_payment_requests
TO authenticated;

GRANT SELECT ON public.memberships
TO authenticated;


-- 17. Restrict execution of privileged functions.
REVOKE ALL ON FUNCTION public.is_membership_admin()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.review_membership_payment(uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_membership_admin()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.review_membership_payment(uuid, text, text)
TO authenticated;


-- Trigger function is not intended for direct client execution.
REVOKE ALL ON FUNCTION public.prepare_membership_payment_request()
FROM PUBLIC, anon, authenticated;


COMMIT;



