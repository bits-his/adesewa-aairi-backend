const { initDB, closeDB, execute } = require('../setup/db');
const repos = require('../repositories/paymentRepositories');

/**
 * Three public programme fees aligned to AAIRI phases (USD, pan-African).
 * Travel, visas, and onsite accommodation for Botswana/Canada remain excluded.
 */
const PLANS = [
  {
    slug: 'foundation-diagnostic',
    name: 'Foundation Diagnostic',
    description: 'Phase 1 intake: baseline investment-readiness diagnostic for African agribusiness SMEs.',
    programmePhase: 'Phase 1',
    currency: 'USD',
    amount: 250,
    displayOrder: 1,
    isRecommended: false,
    features: [
      'Structured Phase 1 application review',
      'Baseline investment-readiness diagnostic',
      'Eligibility screening across value-chain criteria',
      'Written diagnostic summary for the founding team',
    ],
  },
  {
    slug: 'eight-week-online-bootcamp',
    name: 'Eight-Week Online Bootcamp',
    description: 'Phase 2 paid virtual bootcamp for the 400-SME cohort.',
    programmePhase: 'Phase 2',
    currency: 'USD',
    amount: 750,
    displayOrder: 2,
    isRecommended: true,
    features: [
      'Eight-week structured online curriculum',
      'Business model validation and value-chain optimisation',
      'Financial modelling and bankable business planning',
      'Investor pitch and due-diligence preparation',
      'Market access, AGOA, and regulatory modules',
      'End-of-bootcamp investment-readiness assessment',
    ],
  },
  {
    slug: 'investor-forum-pathway',
    name: 'Investor Forum Pathway',
    description: 'Bootcamp plus shortlist pathway toward the Botswana Pre-Investors Forum.',
    programmePhase: 'Phase 3',
    currency: 'USD',
    amount: 1850,
    displayOrder: 3,
    isRecommended: false,
    features: [
      'Includes the eight-week online bootcamp',
      'Priority consideration for Botswana forum shortlisting',
      'Pitch-clinic preparation for investor meetings',
      'Forum briefing pack (once dates are confirmed)',
      'Excludes travel, visas, and onsite accommodation',
    ],
  },
];

async function hideQaCheckoutPlan() {
  await execute(
    `UPDATE aairi_fee_configurations
     SET is_active = 0, is_published = 0, is_recommended = 0
     WHERE slug = 'qa-checkout-test'`
  );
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
  await hideQaCheckoutPlan();
  const saved = [];
  for (const plan of PLANS) {
    saved.push(await upsertPlan(plan));
  }
  const recommended = saved.find((row) => row.slug === 'eight-week-online-bootcamp');
  if (recommended) await repos.setRecommended(recommended.id);
  const published = await repos.listPublishedPlans();
  console.log(
    'Published plans:',
    published.map((row) => `${row.slug} ${row.currency} ${row.amount}`).join('; ')
  );
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => closeDB());
