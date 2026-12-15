-- Run as project owner in the Supabase SQL editor after Prisma migrations.
-- The bucket must be private. The API alone can upload or sign objects.
BEGIN;
DO $$
DECLARE relation text;
BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND
    policyname IN ('own_notifications','participant_history')) <> 2 THEN
    RAISE EXCEPTION 'Missing FixoWise RLS policies. Check migration environment.';
  END IF;
  FOREACH relation IN ARRAY ARRAY['notifications','repair_status_history'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
       AND schemaname='public' AND tablename=relation) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',relation);
    END IF;
  END LOOP;
END $$;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('repair-images','repair-images',false,5242880,ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=5242880,allowed_mime_types=ARRAY['image/jpeg'];
COMMIT;
