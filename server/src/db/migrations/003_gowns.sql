-- Gowns shown on the 3D website. The id matches a model in web/public/models,
-- so staff can price, hide and reorder gowns but not invent new ones here.
CREATE TABLE gowns (
  id          TEXT PRIMARY KEY,
  collection  TEXT NOT NULL CHECK (collection IN ('wedding', 'engagement', 'henna', 'evening')),
  name_ar     TEXT NOT NULL,
  name_en     TEXT NOT NULL,
  -- Empty until the shop sets one. The site then says the price is given at the fitting.
  price_minor INTEGER CHECK (price_minor > 0),
  currency    TEXT REFERENCES currencies (code),
  visible     INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE fitting_requests (
  id         TEXT PRIMARY KEY,
  gown_id    TEXT NOT NULL REFERENCES gowns (id),
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  event_date TEXT,
  color      TEXT,
  fabric     TEXT,
  veil       INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'done')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_fittings_time ON fitting_requests (created_at DESC);
