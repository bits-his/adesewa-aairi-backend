-- Remove selectable 250/750/1850 plans. Call for Applications uses dated windows only.
UPDATE aairi_applications
SET selected_fee_id = NULL
WHERE selected_fee_id IN (
  SELECT id FROM (
    SELECT id FROM aairi_fee_configurations
    WHERE slug IN (
      'foundation-diagnostic',
      'eight-week-online-bootcamp',
      'investor-forum-pathway',
      'qa-checkout-test'
    )
  ) retired
);

DELETE FROM aairi_fee_versions
WHERE fee_id IN (
  SELECT id FROM (
    SELECT id FROM aairi_fee_configurations
    WHERE slug IN (
      'foundation-diagnostic',
      'eight-week-online-bootcamp',
      'investor-forum-pathway',
      'qa-checkout-test'
    )
  ) retired
);

DELETE FROM aairi_fee_configurations
WHERE slug IN (
  'foundation-diagnostic',
  'eight-week-online-bootcamp',
  'investor-forum-pathway',
  'qa-checkout-test'
);
