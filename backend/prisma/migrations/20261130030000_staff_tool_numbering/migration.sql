CREATE SEQUENCE "staff_number_seq";
SELECT setval('staff_number_seq', GREATEST(COALESCE((SELECT MAX(substring("staffNumber" FROM 5)::bigint) FROM "User" WHERE "staffNumber" ~ '^STF-[0-9]+$'), 0) + 1, 1), false);
CREATE FUNCTION next_staff_number() RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; candidate text;
BEGIN
  LOOP
    n := nextval('staff_number_seq');
    candidate := 'STF-' || lpad(n::text, GREATEST(3, length(n::text)), '0');
    IF NOT EXISTS (SELECT 1 FROM "User" WHERE "staffNumber" = candidate) THEN RETURN candidate; END IF;
  END LOOP;
END; $$;
UPDATE "User" SET "staffNumber" = next_staff_number() WHERE "staffNumber" IS NULL OR trim("staffNumber") = '';
ALTER TABLE "User" ALTER COLUMN "staffNumber" SET NOT NULL, ALTER COLUMN "staffNumber" SET DEFAULT next_staff_number();
CREATE TABLE "ToolCategory" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL, "code" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true, "lastNumber" INTEGER NOT NULL DEFAULT 0 CHECK ("lastNumber" >= 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ToolCategory_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9]{1,7}$'),
  CONSTRAINT "ToolCategory_name_nonempty" CHECK (trim("name") <> '')
);
CREATE UNIQUE INDEX "ToolCategory_name_key" ON "ToolCategory"("name");
CREATE UNIQUE INDEX "ToolCategory_name_case_key" ON "ToolCategory"(lower("name"));
CREATE UNIQUE INDEX "ToolCategory_code_key" ON "ToolCategory"("code");
INSERT INTO "ToolCategory" ("name", "code") VALUES
 ('Power tools', 'PWT'), ('Hand tools', 'HTL'), ('Measuring tools', 'MST'),
 ('Electrical tools', 'ELT'), ('Plumbing tools', 'PLT'), ('Safety equipment', 'SFT'), ('General tools', 'GEN');
INSERT INTO "ToolCategory" ("name", "code")
 SELECT name, 'LG' || lpad(row_number() OVER (ORDER BY name)::text, 4, '0')
 FROM (SELECT min(trim(t.category)) AS name FROM "Tool" t WHERE trim(t.category) <> ''
 AND NOT EXISTS (SELECT 1 FROM "ToolCategory" c WHERE lower(c.name) = lower(trim(t.category))) GROUP BY lower(trim(t.category))) legacy;
ALTER TABLE "Tool" ADD COLUMN "categoryId" UUID;
UPDATE "Tool" t SET "categoryId" = c.id, category = c.name FROM "ToolCategory" c
 WHERE lower(CASE WHEN trim(t.category) = '' THEN 'General tools' ELSE trim(t.category) END) = lower(c.name);
ALTER TABLE "Tool" ALTER COLUMN "categoryId" SET NOT NULL, ALTER COLUMN category DROP DEFAULT;
ALTER TABLE "Tool" ADD CONSTRAINT "Tool_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ToolCategory"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
UPDATE "ToolCategory" c SET "lastNumber" = COALESCE((SELECT max(substring(t."assetTag" FROM length(c.code)+2)::integer) FROM "Tool" t WHERE t."assetTag" ~ ('^' || c.code || '-[0-9]{1,9}$')),0);

CREATE INDEX "Tool_categoryId_idx" ON "Tool"("categoryId");
