-- Name of a drawn icon in the renderer's icon set.
ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT 'tag';
-- Emoji shown until a manager adds a photo.
ALTER TABLE products ADD COLUMN icon TEXT NOT NULL DEFAULT '🛒';

-- Kept out of products so catalogue queries never read image pages.
CREATE TABLE product_photos (
  product_id INTEGER PRIMARY KEY REFERENCES products (id),
  jpeg       BLOB    NOT NULL,
  updated_at TEXT    NOT NULL
) STRICT;
