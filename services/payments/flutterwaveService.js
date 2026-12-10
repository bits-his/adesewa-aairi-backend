const env = require('../../setup/env');

function assertConfigured() {
  if (env.payments.flutterwaveKeyKind === 'public') {
    const err = new Error(env.payments.flutterwaveConfigMessage);
    err.statusCode = 503;
    err.code = 'FLUTTERWAVE_PUBLIC_KEY';
    throw err;
  }
  if (!env.payments.flutterwaveSecretKey) {
    const err = new Error(
      env.payments.flutterwaveConfigMessage || 'Flutterwave secret key is not configured.'
    );
    err.statusCode = 503;
    err.code = 'FLUTTERWAVE_NOT_CONFIGURED';
    throw err;
  }
  if (!env.payments.flutterwaveEnabled) {
    const err = new Error('Flutterwave collection is not enabled.');
    err.statusCode = 503;
    err.code = 'FLUTTERWAVE_DISABLED';
    throw err;
  }
}

async function createHostedCheckout({ txRef, amount, currency, customer, redirectUrl, meta }) {
  assertConfigured();
  const response = await fetch(`${env.payments.flutterwaveBaseUrl}/v3/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.payments.flutterwaveSecretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tx_ref: txRef,
      amount,
      currency,
      redirect_url: redirectUrl,
      customer,
      meta,
      customizations: {
        title: 'AAIRI Programme Payment',
        description: 'Adesewa Concept Ltd — African Agribusiness Investment-Readiness Initiative',
      },
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.status !== 'success' || !payload.data?.link) {
    const err = new Error(payload?.message || 'Unable to initialise Flutterwave checkout.');
    err.statusCode = 502;
    err.code = 'FLUTTERWAVE_INIT_FAILED';
    throw err;
  }
  return payload.data;
}

async function verifyTransaction(transactionId) {
  assertConfigured();
  const response = await fetch(
    `${env.payments.flutterwaveBaseUrl}/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
    {
      headers: { Authorization: `Bearer ${env.payments.flutterwaveSecretKey}` },
    }
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.status !== 'success' || !payload.data) {
    const err = new Error(payload?.message || 'Unable to verify Flutterwave transaction.');
    err.statusCode = 502;
    err.code = 'FLUTTERWAVE_VERIFY_FAILED';
    throw err;
  }
  return payload.data;
}

function isValidV3Webhook(headerHash) {
  const secret = env.payments.flutterwaveWebhookSecret;
  if (!secret || !headerHash) return false;
  return headerHash === secret;
}

module.exports = {
  createHostedCheckout,
  verifyTransaction,
  isValidV3Webhook,
};
