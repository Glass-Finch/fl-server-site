-- Add registrar column if it doesn't exist (fixes Issue #205)
-- This column was added in schema.sql but never migrated to production

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'domains' AND column_name = 'registrar'
    ) THEN
        ALTER TABLE domains ADD COLUMN registrar TEXT CHECK (registrar IN ('namesilo', 'namecheap')) DEFAULT 'namesilo';
        CREATE INDEX IF NOT EXISTS idx_domains_registrar ON domains(registrar);
    END IF;
END $$;
