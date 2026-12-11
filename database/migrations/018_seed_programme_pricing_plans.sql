UPDATE aairi_fee_configurations
SET is_active = 0, is_published = 0, is_recommended = 0
WHERE slug = 'qa-checkout-test';

INSERT INTO aairi_fee_configurations (
  slug, name, description, features_json, programme_phase, currency, amount,
  is_active, is_published, is_recommended, display_order,
  flutterwave_enabled, bank_transfer_enabled, current_version
) VALUES
(
  'foundation-diagnostic',
  'Foundation Diagnostic',
  'Phase 1 intake: baseline investment-readiness diagnostic for African agribusiness SMEs.',
  JSON_ARRAY(
    'Structured Phase 1 application review',
    'Baseline investment-readiness diagnostic',
    'Eligibility screening across value-chain criteria',
    'Written diagnostic summary for the founding team'
  ),
  'Phase 1', 'USD', 250.00, 1, 1, 0, 1, 1, 1, 1
),
(
  'eight-week-online-bootcamp',
  'Eight-Week Online Bootcamp',
  'Phase 2 paid virtual bootcamp for the 400-SME cohort.',
  JSON_ARRAY(
    'Eight-week structured online curriculum',
    'Business model validation and value-chain optimisation',
    'Financial modelling and bankable business planning',
    'Investor pitch and due-diligence preparation',
    'Market access, AGOA, and regulatory modules',
    'End-of-bootcamp investment-readiness assessment'
  ),
  'Phase 2', 'USD', 750.00, 1, 1, 1, 2, 1, 1, 1
),
(
  'investor-forum-pathway',
  'Investor Forum Pathway',
  'Bootcamp plus shortlist pathway toward the Botswana Pre-Investors Forum.',
  JSON_ARRAY(
    'Includes the eight-week online bootcamp',
    'Priority consideration for Botswana forum shortlisting',
    'Pitch-clinic preparation for investor meetings',
    'Forum briefing pack (once dates are confirmed)',
    'Excludes travel, visas, and onsite accommodation'
  ),
  'Phase 3', 'USD', 1850.00, 1, 1, 0, 3, 1, 1, 1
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
  flutterwave_enabled = 1,
  bank_transfer_enabled = 1;

UPDATE aairi_fee_configurations SET is_recommended = 0 WHERE slug <> 'eight-week-online-bootcamp';
UPDATE aairi_fee_configurations SET is_recommended = 1 WHERE slug = 'eight-week-online-bootcamp';

INSERT INTO aairi_fee_versions (fee_id, version_no, name, amount, currency, snapshot)
SELECT f.id, 1, f.name, f.amount, f.currency,
       JSON_OBJECT('name', f.name, 'amount', f.amount, 'currency', f.currency, 'slug', f.slug)
FROM aairi_fee_configurations f
WHERE f.slug IN ('foundation-diagnostic', 'eight-week-online-bootcamp', 'investor-forum-pathway')
  AND NOT EXISTS (
    SELECT 1 FROM aairi_fee_versions v WHERE v.fee_id = f.id AND v.version_no = 1
  );
