-- Shops on one platform. Each shop has its own page at /<slug>, its own
-- staff, stock and requests. The platform owner is an admin with no shop.
CREATE TABLE shops (
  id         TEXT PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  whatsapp   TEXT NOT NULL DEFAULT '',
  address    TEXT NOT NULL DEFAULT '',
  -- Where new requests are emailed. Empty means only the admin panel shows them.
  email      TEXT NOT NULL DEFAULT '',
  currency   TEXT NOT NULL DEFAULT 'ILS' REFERENCES currencies (code),
  rent_days  INTEGER NOT NULL DEFAULT 3,
  -- Switched off by the owner, or past its paid date, the shop's page stops taking requests.
  active     INTEGER NOT NULL DEFAULT 1,
  paid_until TEXT,
  created_at TEXT NOT NULL
);

ALTER TABLE admins ADD COLUMN shop_id TEXT REFERENCES shops (id) ON DELETE CASCADE;

-- A shop's own stock, photographed all the way round. Prices are whole amounts
-- in the shop's currency and stay empty until the shop sets them.
CREATE TABLE items (
  id         TEXT PRIMARY KEY,
  shop_id    TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
  -- One of the shop's own categories (shops.categories).
  category   TEXT NOT NULL,
  name       TEXT NOT NULL,
  about      TEXT,
  sizes      TEXT,
  rent       INTEGER CHECK (rent > 0),
  sale       INTEGER CHECK (sale > 0),
  deposit    INTEGER CHECK (deposit > 0),
  -- Pictures taken around the item, saved under media/<id>/<version>/.
  frames     INTEGER NOT NULL DEFAULT 0,
  version    INTEGER NOT NULL DEFAULT 0,
  visible    INTEGER NOT NULL DEFAULT 1,
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_items_shop ON items (shop_id, visible);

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
  quantity   INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 20),
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'confirmed', 'done', 'cancelled')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_reservations_time ON reservations (created_at DESC);
CREATE INDEX idx_reservations_item ON reservations (item_id, status);

INSERT OR IGNORE INTO currencies (code, decimals, usd_rate, symbol_ar, symbol_en, name_ar, name_en, updated_at)
VALUES ('ILS', 2, 0.27, '₪', '₪', 'شيكل', 'Shekel', '2026-12-16T00:00:00.000Z');
