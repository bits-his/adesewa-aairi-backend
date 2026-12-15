const test = require('node:test');
const assert = require('node:assert/strict');
const env = require('../../setup/env');
const flutterwaveService = require('../../services/payments/flutterwaveService');
const {
  normalizeFlutterwaveSecret,
  flutterwaveKeyKind,
  resolveFlutterwaveSecret,
} = require('../../services/payments/flutterwaveKeys');
const { generateFinanceReference } = require('../../utils/codeGenerator');

test('Flutterwave public keys are rejected and secret keys are accepted', () => {
  assert.equal(flutterwaveKeyKind('FLWPUBK_TEST-abc'), 'public');
  assert.equal(flutterwaveKeyKind('FLWSECK_TEST-abc-X'), 'secret');
  assert.equal(normalizeFlutterwaveSecret('  Bearer FLWSECK_TEST-abc-X  '), 'FLWSECK_TEST-abc-X');
  const publicKey = resolveFlutterwaveSecret({ FLUTTERWAVE_SECRET_KEY: 'FLWPUBK-live-key' });
  assert.equal(publicKey.usable, false);
  assert.equal(publicKey.kind, 'public');
  const secret = resolveFlutterwaveSecret({
    FLW_SECRET_KEY: '"FLWSECK-abcdefghijklmnopqrstuvwxyz-X"',
  });
  assert.equal(secret.usable, true);
  assert.equal(secret.kind, 'secret');
});

test('Flutterwave v3 webhook hash is compared as the secret, not a computed HMAC', () => {
  const original = env.payments.flutterwaveWebhookSecret;
  env.payments.flutterwaveWebhookSecret = 'sandbox-hash';
  try {
    assert.equal(flutterwaveService.isValidV3Webhook('sandbox-hash'), true);
    assert.equal(flutterwaveService.isValidV3Webhook('wrong'), false);
  } finally {
    env.payments.flutterwaveWebhookSecret = original;
  }
});

test('finance references are prefix-year-hex and not sequential invoice numbers', () => {
  const value = generateFinanceReference('AAIRI-INV');
  assert.match(value, /^AAIRI-INV-\d{4}-[A-F0-9]{8}$/);
});
