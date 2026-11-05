-- Reference data -----------------------------------------------------------
CREATE TABLE currencies (
  code       TEXT PRIMARY KEY,
  decimals   INTEGER NOT NULL,
  usd_rate   REAL    NOT NULL CHECK (usd_rate > 0),   -- USD value of one unit
  symbol_ar  TEXT    NOT NULL,
  symbol_en  TEXT    NOT NULL,
  name_ar    TEXT    NOT NULL,
  name_en    TEXT    NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT    NOT NULL
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE occasions (
  id      TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort    INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1
);

-- People -------------------------------------------------------------------
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name          TEXT,
  language      TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en')),
  currency      TEXT NOT NULL DEFAULT 'SAR' REFERENCES currencies (code),
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

-- Body measurements live apart from the account row so they are easy to audit
-- and are removed together with the user.
CREATE TABLE profiles (
  user_id    TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  section    TEXT    NOT NULL CHECK (section IN ('women', 'men')),
  skin_depth INTEGER NOT NULL CHECK (skin_depth BETWEEN 1 AND 6),
  undertone  TEXT    NOT NULL CHECK (undertone IN ('warm', 'cool', 'neutral')),
  body_shape TEXT    NOT NULL,
  height_cm  INTEGER NOT NULL CHECK (height_cm BETWEEN 120 AND 230),
  weight_kg  INTEGER NOT NULL CHECK (weight_kg BETWEEN 30 AND 250),
  modest     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT    NOT NULL
);

CREATE TABLE password_resets (
  user_id    TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE admins (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

-- Catalog ------------------------------------------------------------------
CREATE TABLE stores (
  id                 TEXT PRIMARY KEY,
  name_ar            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  website            TEXT,
  -- Optional. Use {url} or {encoded_url}; empty means links are used unchanged.
  affiliate_template TEXT,
  feed_url           TEXT,
  active             INTEGER NOT NULL DEFAULT 1,
  is_demo            INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL
);

CREATE TABLE products (
  id           TEXT PRIMARY KEY,
  store_id     TEXT NOT NULL REFERENCES stores (id),
  external_id  TEXT,
  section      TEXT NOT NULL CHECK (section IN ('women', 'men')),
  category     TEXT NOT NULL,
  name_ar      TEXT NOT NULL,
  name_en      TEXT NOT NULL,
  brand        TEXT,
  price_minor  INTEGER NOT NULL CHECK (price_minor >= 0),
  currency     TEXT NOT NULL REFERENCES currencies (code),
  color        TEXT NOT NULL,
  silhouette   TEXT,
  length       TEXT,
  formality    INTEGER NOT NULL DEFAULT 3 CHECK (formality BETWEEN 1 AND 5),
  occasions    TEXT NOT NULL DEFAULT '[]',
  modest       INTEGER NOT NULL DEFAULT 0,
  image_url    TEXT NOT NULL,
  buy_url      TEXT NOT NULL,
  -- review = imported but missing styling data, so it is never recommended.
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'review', 'hidden')),
  source       TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'feed', 'demo')),
  review_notes TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (store_id, external_id)
);
CREATE INDEX idx_products_lookup ON products (status, section, category);

CREATE TABLE import_runs (
  id         TEXT PRIMARY KEY,
  store_id   TEXT NOT NULL REFERENCES stores (id),
  source     TEXT NOT NULL,
  created    INTEGER NOT NULL DEFAULT 0,
  updated    INTEGER NOT NULL DEFAULT 0,
  in_review  INTEGER NOT NULL DEFAULT 0,
  hidden     INTEGER NOT NULL DEFAULT 0,
  errors     TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

-- Looks --------------------------------------------------------------------
CREATE TABLE looks (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  occasion     TEXT NOT NULL,
  budget_minor INTEGER NOT NULL,
  currency     TEXT NOT NULL,
  template     TEXT NOT NULL,
  total_minor  INTEGER NOT NULL,
  score        REAL NOT NULL,
  size_hint    TEXT,
  reasons      TEXT NOT NULL DEFAULT '[]',
  alternatives TEXT NOT NULL DEFAULT '{}',
  saved        INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_looks_user ON looks (user_id, created_at DESC);

CREATE TABLE look_items (
  look_id     TEXT NOT NULL REFERENCES looks (id) ON DELETE CASCADE,
  slot        TEXT NOT NULL,
  product_id  TEXT NOT NULL REFERENCES products (id),
  price_minor INTEGER NOT NULL,          -- in the look's currency, at creation time
  position    INTEGER NOT NULL,
  PRIMARY KEY (look_id, slot)
);

CREATE TABLE clicks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id TEXT NOT NULL REFERENCES products (id),
  store_id   TEXT NOT NULL REFERENCES stores (id),
  look_id    TEXT REFERENCES looks (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_clicks_time ON clicks (created_at);

-- Money --------------------------------------------------------------------
CREATE TABLE credit_packs (
  id               TEXT PRIMARY KEY,
  name_ar          TEXT NOT NULL,
  name_en          TEXT NOT NULL,
  credits          INTEGER NOT NULL CHECK (credits > 0),
  sort             INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1,
  -- Product id in App Store Connect / Google Play, for store billing.
  store_product_id TEXT
);

CREATE TABLE pack_prices (
  pack_id      TEXT NOT NULL REFERENCES credit_packs (id) ON DELETE CASCADE,
  currency     TEXT NOT NULL REFERENCES currencies (code),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  PRIMARY KEY (pack_id, currency)
);

-- Kept after account deletion (user_id becomes NULL) for accounting.
CREATE TABLE payments (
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
                  CHECK (status IN ('pending', 'paid', 'failed', 'mismatch')),
  return_to       TEXT NOT NULL DEFAULT 'native' CHECK (return_to IN ('native', 'web')),
  created_at      TEXT NOT NULL,
  paid_at         TEXT
);
CREATE INDEX idx_payments_user ON payments (user_id, created_at DESC);

-- Balance is SUM(delta). The unique key makes every grant and spend idempotent.
CREATE TABLE credit_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL CHECK (reason IN ('signup', 'purchase', 'look', 'admin')),
  ref        TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (reason, ref)
);
CREATE INDEX idx_ledger_user ON credit_ledger (user_id);
