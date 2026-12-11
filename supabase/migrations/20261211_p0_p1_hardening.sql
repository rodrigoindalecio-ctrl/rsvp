-- ==============================================================================
-- P0 & P1: BLINDAGEM ANTIFRAUDE, METADADOS E AUDITORIA DE TERMOS
-- Executar no Supabase SQL Editor
-- ==============================================================================

-- 1. Metadados antifraude e comprovantes da adquirente em gift_transactions
ALTER TABLE gift_transactions
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Garantir colunas de aceite de termos em admin_users
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS terms_version TEXT;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS privacy_accepted_at TIMESTAMPTZ;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS consent_ip TEXT;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS consent_user_agent TEXT;

-- 3. Tabela imutável de auditoria de aceites dos Termos de Uso
CREATE TABLE IF NOT EXISTS terms_acceptances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email TEXT NOT NULL,
    terms_version TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_terms_acceptances_email ON terms_acceptances(user_email);
CREATE INDEX IF NOT EXISTS idx_terms_acceptances_version ON terms_acceptances(terms_version);

ALTER TABLE terms_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access terms_acceptances" ON terms_acceptances;
CREATE POLICY "Service role full access terms_acceptances"
ON terms_acceptances
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
