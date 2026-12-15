CREATE TABLE "private_photos" (
  "key" TEXT PRIMARY KEY,
  "payload" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "private_photos" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "private_photos" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON "private_photos" FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON "private_photos" FROM authenticated;
  END IF;
END $$;
