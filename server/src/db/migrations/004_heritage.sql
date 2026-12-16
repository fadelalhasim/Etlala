-- Adds the traditional city dresses as a collection. SQLite cannot change a CHECK
-- in place, so the table is rebuilt. Requests point at it, so they step aside first.
CREATE TEMP TABLE fittings_kept AS SELECT * FROM fitting_requests;
DELETE FROM fitting_requests;

CREATE TABLE gowns_new (
  id          TEXT PRIMARY KEY,
  collection  TEXT NOT NULL CHECK (collection IN ('wedding', 'engagement', 'henna', 'evening', 'heritage')),
  name_ar     TEXT NOT NULL,
  name_en     TEXT NOT NULL,
  price_minor INTEGER CHECK (price_minor > 0),
  currency    TEXT REFERENCES currencies (code),
  visible     INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0
);
INSERT INTO gowns_new SELECT * FROM gowns;
DROP TABLE gowns;
ALTER TABLE gowns_new RENAME TO gowns;

INSERT INTO fitting_requests SELECT * FROM fittings_kept;
DROP TABLE fittings_kept;
