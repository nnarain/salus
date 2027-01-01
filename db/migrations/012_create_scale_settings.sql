CREATE TABLE scale_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
  scale_min DECIMAL(10, 2),
  scale_max DECIMAL(10, 2),
  CHECK (
    (scale_min IS NULL AND scale_max IS NULL)
    OR (scale_min IS NOT NULL AND scale_max IS NOT NULL
        AND scale_min >= 0 AND scale_min < scale_max)
  )
);

COMMENT ON TABLE scale_settings IS 'Current visceral fat device range; historical readings retain their own bounds';
