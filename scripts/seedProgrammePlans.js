const { initDB, closeDB, execute, getPool } = require('../setup/db');
const repos = require('../repositories/paymentRepositories');
const { purge } = require('./purgeRetiredFeePlans');

const PLANS = [
  {
    slug: 'early-bird-fee',
    name: 'Early Bird Fee',
    description: 'Call for Applications window with the full Foundation Diagnostic benefits.',
    programmePhase: 'Phase 1',
    currency: 'USD',
    amount: 75,
    displayOrder: 1,
    isRecommended: true,
    startsOn: '2026-12-06',
    endsOn: '2026-12-27',
    features: [
      'Structured Phase 1 application review',
      'Baseline investment-readiness diagnostic',
      'Eligibility screening across value-chain criteria',
      'Written diagnostic summary for the founding team',
      'Online and in-person Call for Applications',
      'Official invoice for Flutterwave or bank transfer',
      'Early Bird window: 6 Dec 2026 to 27 Dec 2026',
    ],
  },
  {
    slug: 'minders-fee',
    name: 'Minders Fee',
    description: 'Call for Applications window after Early Bird closes.',
    programmePhase: 'Phase 1',
    currency: 'USD',
    amount: 100,
    displayOrder: 2,
    isRecommended: false,
    startsOn: '2026-12-27',
    endsOn: '2027-01-11',
    features: [
      'Structured Phase 1 application review',
      'Baseline investment-readiness diagnostic',
      'Eligibility screening across value-chain criteria',
      'Written diagnostic summary for the founding team',
      'Online and in-person Call for Applications',
      'Official invoice for Flutterwave or bank transfer',
      'Minders window: 27 Dec 2026 to 11 Jan 2027',
    ],
  },
  {
    slug: 'regular-fee',
    name: 'Regular Fee',
    description: 'Call for Applications window after Minders closes.',
    programmePhase: 'Phase 1',
    currency: 'USD',
    amount: 150,
    displayOrder: 3,
    isRecommended: false,
    startsOn: '2027-01-11',
    endsOn: '2027-01-25',
    features: [
      'Structured Phase 1 application review',
      'Baseline investment-readiness diagnostic',
      'Eligibility screening across value-chain criteria',
      'Written diagnostic summary for the founding team',
      'Online and in-person Call for Applications',
      'Official invoice for Flutterwave or bank transfer',
      'Regular window: 11 Jan 2027 to 25 Jan 2027',
    ],
  },
];

async function hideRetiredPlans() {
  const conn = await getPool().getConnection();
  try {
    const deleted = await purge(conn);
    if (deleted.length) {
      console.log('Deleted retired plans:', deleted.map((row) => row.slug).join(', '));
    }
  } finally {
    conn.release();
  }
}

async function upsertPlan(plan) {
  const existing = await repos.findFeeBySlug(plan.slug);
  const payload = {
    ...plan,
    isActive: true,
    flutterwaveEnabled: true,
    bankTransferEnabled: true,
  };
  if (existing) {
    await repos.updateFee(existing.id, payload);
    if (!existing.is_published) {
      await repos.publishFee(existing.id);
    }
    return repos.findFeeBySlug(plan.slug);
  }
  const created = await repos.createFee(payload);
  await repos.publishFee(created.id);
  return repos.findFeeById(created.id);
}

async function main() {
  await initDB();
  await hideRetiredPlans();
  const saved = [];
  for (const plan of PLANS) {
    saved.push(await upsertPlan(plan));
  }
  const current = repos.resolveCurrentPlan(saved);
  if (current) await repos.setRecommended(current.id);
  const published = await repos.listPublishedPlans();
  console.log(
    'Published Call for Applications windows:',
    published.map((row) => `${row.slug} ${row.currency} ${row.amount} ${row.starts_on}–${row.ends_on}`).join('; ')
  );
  console.log('Current window:', current ? `${current.slug} ${current.currency} ${current.amount}` : 'none');
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => closeDB());
