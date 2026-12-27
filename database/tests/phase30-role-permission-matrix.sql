-- Authenticated RLS role matrix using synthetic fixture users. Run only on the disposable test DB.
BEGIN;

-- Owner: expected visible emergency contacts = 1
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 1 THEN
    RAISE EXCEPTION 'FAIL: Owner emergency-contact visibility did not match expected count 1';
  END IF;
END $$;
RESET ROLE;

-- Admin: expected visible emergency contacts = 1
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 1 THEN
    RAISE EXCEPTION 'FAIL: Admin emergency-contact visibility did not match expected count 1';
  END IF;
END $$;
RESET ROLE;

-- Adult: expected visible emergency contacts = 1
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 1 THEN
    RAISE EXCEPTION 'FAIL: Adult emergency-contact visibility did not match expected count 1';
  END IF;
END $$;
RESET ROLE;

-- Member: expected visible emergency contacts = 0
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 0 THEN
    RAISE EXCEPTION 'FAIL: Member emergency-contact visibility did not match expected count 0';
  END IF;
END $$;
RESET ROLE;

-- Relative: expected visible emergency contacts = 0
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 0 THEN
    RAISE EXCEPTION 'FAIL: Relative emergency-contact visibility did not match expected count 0';
  END IF;
END $$;
RESET ROLE;

-- Collaborator (not a family role): expected visible emergency contacts = 0
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 0 THEN
    RAISE EXCEPTION 'FAIL: Collaborator (not a family role) emergency-contact visibility did not match expected count 0';
  END IF;
END $$;
RESET ROLE;

-- Public (not a family member): expected visible emergency contacts = 0
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.family_emergency_contacts) <> 0 THEN
    RAISE EXCEPTION 'FAIL: Public (not a family member) emergency-contact visibility did not match expected count 0';
  END IF;
END $$;
RESET ROLE;

ROLLBACK;
