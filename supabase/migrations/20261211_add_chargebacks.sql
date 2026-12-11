-- ==============================================================================
-- GESTÃO DE CONTESTAÇÕES (CHARGEBACK) E COMPENSAÇÃO DE SALDO
-- Executar no Supabase SQL Editor
-- ==============================================================================

-- 1. Criar tabela chargebacks vinculada a events e gift_transactions
CREATE TABLE IF NOT EXISTS chargebacks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    transaction_id UUID NOT NULL REFERENCES gift_transactions(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DISPUTING', 'RECOVERED', 'DEDUCTED')),
    amount_gross NUMERIC NOT NULL DEFAULT 0,
    amount_net_retained NUMERIC NOT NULL DEFAULT 0,
    evidence_urls TEXT[] NOT NULL DEFAULT '{}',
    notes TEXT,
    couple_reply TEXT,
    couple_reply_at TIMESTAMPTZ,
    notified_couple_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Garantir colunas caso a tabela já tenha sido criada anteriormente
ALTER TABLE chargebacks ADD COLUMN IF NOT EXISTS couple_reply TEXT;
ALTER TABLE chargebacks ADD COLUMN IF NOT EXISTS couple_reply_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_chargebacks_event_id ON chargebacks(event_id);
CREATE INDEX IF NOT EXISTS idx_chargebacks_transaction_id ON chargebacks(transaction_id);
CREATE INDEX IF NOT EXISTS idx_chargebacks_status ON chargebacks(status);

-- 2. Garantir que gift_transactions.status aceite 'CHARGEBACK' caso haja constraint
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT con.conname INTO constraint_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'gift_transactions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE gift_transactions DROP CONSTRAINT %I', constraint_name);
        ALTER TABLE gift_transactions
            ADD CONSTRAINT gift_transactions_status_check
            CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'REFUNDED', 'CHARGEBACK'));
    END IF;
END $$;

-- 3. Habilitar RLS na tabela chargebacks (mesmo padrão de withdrawals e gift_transactions)
ALTER TABLE chargebacks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access chargebacks" ON chargebacks;
CREATE POLICY "Service role full access chargebacks"
ON chargebacks
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow select on chargebacks" ON chargebacks;
CREATE POLICY "Allow select on chargebacks"
ON chargebacks
FOR SELECT
TO anon, authenticated
USING (true);

-- 4. Habilitar Realtime para a tabela chargebacks (notificação in-app instantânea)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'chargebacks'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE chargebacks;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- 5. Criar bucket privado no Supabase Storage para prints de contestação
INSERT INTO storage.buckets (id, name, public)
VALUES ('chargebacks', 'chargebacks', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Service role full access chargebacks storage" ON storage.objects;
CREATE POLICY "Service role full access chargebacks storage"
ON storage.objects
FOR ALL
TO service_role
USING (bucket_id = 'chargebacks')
WITH CHECK (bucket_id = 'chargebacks');
