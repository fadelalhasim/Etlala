-- Each shop's own look: its color, the lettering of its name, a short line under it, and its logo.
ALTER TABLE shops ADD COLUMN color TEXT NOT NULL DEFAULT '#2a2320';
ALTER TABLE shops ADD COLUMN font TEXT NOT NULL DEFAULT 'ruqaa' CHECK (font IN ('ruqaa', 'naskh', 'kufi'));
ALTER TABLE shops ADD COLUMN tagline TEXT NOT NULL DEFAULT '';
-- The logo's file name under media/shop-<id>/, empty when the shop has none.
ALTER TABLE shops ADD COLUMN logo TEXT NOT NULL DEFAULT '';

-- What the shop sells and how. A dress rental shop rents, sells and books fittings;
-- a cosmetics shop only sells. The kind only picks the starting categories.
ALTER TABLE shops ADD COLUMN kind TEXT NOT NULL DEFAULT 'rental' CHECK (kind IN ('rental', 'clothing', 'kids', 'cosmetics', 'other'));
-- JSON list of the shop's category names, in order.
ALTER TABLE shops ADD COLUMN categories TEXT NOT NULL DEFAULT '[]';
ALTER TABLE shops ADD COLUMN can_rent INTEGER NOT NULL DEFAULT 1;
ALTER TABLE shops ADD COLUMN can_sell INTEGER NOT NULL DEFAULT 1;
ALTER TABLE shops ADD COLUMN can_fit INTEGER NOT NULL DEFAULT 1;
-- What the choices on a piece are called: sizes for clothes, shades for make-up.
ALTER TABLE shops ADD COLUMN options_label TEXT NOT NULL DEFAULT 'المقاسات';
