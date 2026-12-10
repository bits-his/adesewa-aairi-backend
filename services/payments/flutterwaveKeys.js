function firstPresent(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

function normalizeFlutterwaveSecret(raw) {
  return String(raw || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '')
    .trim();
}

function flutterwaveKeyKind(key) {
  if (!key) return 'missing';
  if (/^FLWPUBK(_TEST)?-/i.test(key)) return 'public';
  if (/^FLWSECK(_TEST)?-/i.test(key)) return 'secret';
  return 'unknown';
}

function resolveFlutterwaveSecret(envVars = process.env) {
  const key = normalizeFlutterwaveSecret(
    firstPresent(
      envVars.FLUTTERWAVE_SECRET_KEY,
      envVars.FLW_SECRET_KEY,
      envVars.FLUTTERWAVE_SECRET
    )
  );
  const kind = flutterwaveKeyKind(key);
  const usable = kind === 'secret' || (kind === 'unknown' && key.length >= 24);
  let message = '';
  if (kind === 'missing') {
    message = 'Flutterwave secret key is not configured. Set FLUTTERWAVE_SECRET_KEY to a FLWSECK key.';
  } else if (kind === 'public') {
    message =
      'Flutterwave public key cannot start checkout. Use the secret key that starts with FLWSECK or FLWSECK_TEST.';
  } else if (kind === 'unknown') {
    message = usable
      ? ''
      : 'Flutterwave API key format is not recognised. Use the secret key from Flutterwave Settings → API keys.';
  }
  return { key: usable ? key : '', kind, usable, message };
}

module.exports = {
  normalizeFlutterwaveSecret,
  flutterwaveKeyKind,
  resolveFlutterwaveSecret,
};
