-- A rental shop's own stock, photographed all the way round. Prices are whole amounts
-- in the shop's currency (setting shop_currency) and stay empty until the shop sets them.
CREATE TABLE items (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('wedding', 'engagement', 'henna', 'evening', 'suit', 'kids')),
  name          TEXT NOT NULL,
  about         TEXT,
  sizes         TEXT,
  rent          INTEGER CHECK (rent > 0),
  sale          INTEGER CHECK (sale > 0),
  deposit       INTEGER CHECK (deposit > 0),
  -- Pictures taken around the item, saved under media/<id>/<version>/.
  frames        INTEGER NOT NULL DEFAULT 0,
  version       INTEGER NOT NULL DEFAULT 0,
  visible       INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

-- What a customer asks for. A confirmed rental holds the item from pickup to return.
CREATE TABLE reservations (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('rent', 'buy', 'fitting')),
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  from_date  TEXT,
  to_date    TEXT,
  size       TEXT,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'confirmed', 'done', 'cancelled')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_reservations_time ON reservations (created_at DESC);
CREATE INDEX idx_reservations_item ON reservations (item_id, status);

INSERT OR IGNORE INTO currencies (code, decimals, usd_rate, symbol_ar, symbol_en, name_ar, name_en, updated_at)
VALUES ('ILS', 2, 0.27, '₪', '₪', 'شيكل', 'Shekel', '2026-12-16T00:00:00.000Z');
