-- App Store and Google Play purchases arrive through RevenueCat. They add a
-- refunded state, a sandbox flag and the store's own transaction id. SQLite
-- cannot change a CHECK constraint in place, so both tables are rebuilt.
CREATE TABLE payments_new (
  id              TEXT PRIMARY KEY,
  user_id         TEXT REFERENCES users (id) ON DELETE SET NULL,
  pack_id         TEXT NOT NULL REFERENCES credit_packs (id),
  credits         INTEGER NOT NULL,
  amount_minor    INTEGER NOT NULL,
  currency        TEXT NOT NULL,
  provider        TEXT NOT NULL,
  provider_ref    TEXT UNIQUE,
  provider_status TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'paid', 'failed', 'mismatch', 'refunded')),
  return_to       TEXT NOT NULL DEFAULT 'native' CHECK (return_to IN ('native', 'web')),
  created_at      TEXT NOT NULL,
  paid_at         TEXT,
  -- Test purchases by developers and store reviewers. Never counted as revenue.
  is_sandbox      INTEGER NOT NULL DEFAULT 0,
  store_ref       TEXT
);
INSERT INTO payments_new (id, user_id, pack_id, credits, amount_minor, currency, provider, provider_ref,
                          provider_status, status, return_to, created_at, paid_at)
  SELECT id, user_id, pack_id, credits, amount_minor, currency, provider, provider_ref,
         provider_status, status, return_to, created_at, paid_at
  FROM payments;
DROP TABLE payments;
ALTER TABLE payments_new RENAME TO payments;
CREATE INDEX idx_payments_user ON payments (user_id, created_at DESC);
CREATE INDEX idx_payments_store_ref ON payments (store_ref);

CREATE TABLE credit_ledger_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL CHECK (reason IN ('signup', 'purchase', 'look', 'admin', 'refund')),
  ref        TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (reason, ref)
);
INSERT INTO credit_ledger_new (id, user_id, delta, reason, ref, created_at)
  SELECT id, user_id, delta, reason, ref, created_at FROM credit_ledger;
DROP TABLE credit_ledger;
ALTER TABLE credit_ledger_new RENAME TO credit_ledger;
CREATE INDEX idx_ledger_user ON credit_ledger (user_id);
