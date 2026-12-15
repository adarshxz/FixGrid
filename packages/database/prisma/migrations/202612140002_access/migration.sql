-- The application server connects as the owner of its own tables. Client
-- roles receive two narrow SELECT grants on Supabase, and never write grants.
BEGIN;
DO $policy$
DECLARE
  relation text;
  hosted boolean := to_regprocedure('auth.uid()') IS NOT NULL AND
    EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated');
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'users','profiles','repair_shops','shop_verifications','shop_members',
    'repair_categories','device_categories','device_models','devices',
    'repair_requests','repair_request_images','diagnoses','repair_quotes',
    'quote_line_items','repair_jobs','repair_status_history','inventory_parts',
    'part_compatibility','inventory_reservations','inventory_movements',
    'repair_parts_used','repair_recommendations','service_records','warranties',
    'notifications','reviews','disputes','audit_logs','_RepairCategoryToRepairShop'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',relation);
    IF hosted THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated',relation);
    END IF;
  END LOOP;

  IF hosted THEN
    CREATE SCHEMA IF NOT EXISTS fixgrid_private;
    REVOKE ALL ON SCHEMA fixgrid_private FROM PUBLIC, anon;
    GRANT USAGE ON SCHEMA fixgrid_private TO authenticated;

    -- Keep the actor bound to the verified JWT, including on long-lived connections.
    CREATE FUNCTION fixgrid_private.is_active()
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $active$
      SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.active)
    $active$;

    CREATE FUNCTION fixgrid_private.sees_request(target uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $participant$
      SELECT EXISTS (
        SELECT 1 FROM public.repair_requests r
        JOIN public.users u ON u.id=auth.uid() AND u.active
        WHERE r.id=target AND (
          u.role='ADMIN' OR (u.role='CUSTOMER' AND r."userId"=u.id)
          OR (u.role='TECHNICIAN' AND EXISTS (
            SELECT 1 FROM public.shop_members m
            WHERE m."shopId"=r."shopId" AND m."userId"=u.id
          ))
        )
      )
    $participant$;

    REVOKE ALL ON FUNCTION fixgrid_private.sees_request(uuid),fixgrid_private.is_active() FROM PUBLIC,anon;
    GRANT EXECUTE ON FUNCTION fixgrid_private.sees_request(uuid),fixgrid_private.is_active() TO authenticated;
    GRANT SELECT ON public.notifications,public.repair_status_history TO authenticated;

    CREATE POLICY own_notifications ON public.notifications FOR SELECT TO authenticated
      USING ("userId"=(SELECT auth.uid()) AND (SELECT fixgrid_private.is_active()));
    CREATE POLICY participant_history ON public.repair_status_history FOR SELECT TO authenticated
      USING (fixgrid_private.sees_request("requestId"));
  END IF;
END
$policy$;
COMMIT;
