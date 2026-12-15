ALTER TABLE aairi_fee_configurations
  ADD COLUMN starts_on DATE NULL AFTER display_order,
  ADD COLUMN ends_on DATE NULL AFTER starts_on;

UPDATE aairi_fee_configurations
SET is_active = 0, is_published = 0, is_recommended = 0
WHERE slug IN (
  'foundation-diagnostic',
  'eight-week-online-bootcamp',
  'investor-forum-pathway',
  'qa-checkout-test'
);

INSERT INTO aairi_fee_configurations (
  slug, name, description, features_json, programme_phase, currency, amount,
  is_active, is_published, is_recommended, display_order, starts_on, ends_on,
  flutterwave_enabled, bank_transfer_enabled, current_version
) VALUES
(
  'early-bird-fee',
  'Early Bird Fee',
  'Call for Applications window for online and in-person intake.',
  JSON_ARRAY(
    'Applies automatically from 6 Dec 2026 to 27 Dec 2026',
    'Online and in-person Call for Applications',
    'Phase 1 founder diagnostic and application review',
    'Official invoice for Flutterwave or bank transfer'
  ),
  'Phase 1', 'USD', 75.00, 1, 1, 1, 1, '2026-12-06', '2026-12-27', 1, 1, 1
),
(
  'minders-fee',
  'Minders Fee',
  'Call for Applications window for online and in-person intake.',
  JSON_ARRAY(
    'Applies automatically from 27 Dec 2026 to 11 Jan 2027',
    'Online and in-person Call for Applications',
    'Phase 1 founder diagnostic and application review',
    'Official invoice for Flutterwave or bank transfer'
  ),
  'Phase 1', 'USD', 100.00, 1, 1, 0, 2, '2026-12-27', '2027-01-11', 1, 1, 1
),
(
  'regular-fee',
  'Regular Fee',
  'Call for Applications window for online and in-person intake.',
  JSON_ARRAY(
    'Applies automatically from 11 Jan 2027 to 25 Jan 2027',
    'Online and in-person Call for Applications',
    'Phase 1 founder diagnostic and application review',
    'Official invoice for Flutterwave or bank transfer'
  ),
  'Phase 1', 'USD', 150.00, 1, 1, 0, 3, '2027-01-11', '2027-01-25', 1, 1, 1
)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  features_json = VALUES(features_json),
  programme_phase = VALUES(programme_phase),
  currency = VALUES(currency),
  amount = VALUES(amount),
  is_active = 1,
  is_published = 1,
  display_order = VALUES(display_order),
  starts_on = VALUES(starts_on),
  ends_on = VALUES(ends_on),
  flutterwave_enabled = 1,
  bank_transfer_enabled = 1;

INSERT INTO aairi_fee_versions (fee_id, version_no, name, amount, currency, snapshot)
SELECT f.id, 1, f.name, f.amount, f.currency,
       JSON_OBJECT('name', f.name, 'amount', f.amount, 'currency', f.currency, 'slug', f.slug, 'startsOn', f.starts_on, 'endsOn', f.ends_on)
FROM aairi_fee_configurations f
WHERE f.slug IN ('early-bird-fee', 'minders-fee', 'regular-fee')
  AND NOT EXISTS (
    SELECT 1 FROM aairi_fee_versions v WHERE v.fee_id = f.id AND v.version_no = 1
  );
