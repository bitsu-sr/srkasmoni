-- Optional bank logos for Settings > Banks.
-- Run this in the Supabase SQL Editor.
-- Logos are stored in the public bank-logos bucket. The banks.logo_url column is optional.

ALTER TABLE banks
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bank-logos',
  'bank-logos',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Admins can read bank logo files" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload bank logos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update bank logos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete bank logos" ON storage.objects;

-- SELECT is required to replace or delete files. Downloads from a public bucket do not need this policy.
CREATE POLICY "Admins can read bank logo files"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'bank-logos' AND public.is_admin());

CREATE POLICY "Admins can upload bank logos"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'bank-logos' AND public.is_admin());

CREATE POLICY "Admins can update bank logos"
ON storage.objects
FOR UPDATE
TO authenticated
USING (bucket_id = 'bank-logos' AND public.is_admin())
WITH CHECK (bucket_id = 'bank-logos' AND public.is_admin());

CREATE POLICY "Admins can delete bank logos"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'bank-logos' AND public.is_admin());
