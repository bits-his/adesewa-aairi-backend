const fs = require('fs');
const path = require('path');
const { execute } = require('../setup/db');
const { buildDemoCollections } = require('./demoCollectionsBuilder');
const { buildBootcampApplicationRows } = require('./bootcampApplicationsSeed');
const lmsApplicationsRepository = require('../repositories/lmsApplicationsRepository');

function loadCollectionsForSeed() {
  const materialized = path.join(__dirname, 'demoCollectionsData.js');
  if (fs.existsSync(materialized)) {
    // eslint-disable-next-line import/no-dynamic-require, global-require
    return require('./demoCollectionsData');
  }
  return buildDemoCollections();
}

async function upsertCollection(key, payload) {
  await execute(
    `INSERT INTO lms_demo_collections (collection_key, payload)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE payload = VALUES(payload)`,
    [key, JSON.stringify(payload)]
  );
}

async function seedDemoCollections() {
  const collections = loadCollectionsForSeed();
  const keys = Object.keys(collections);
  for (const key of keys) {
    await upsertCollection(key, collections[key]);
  }

  const apps = buildBootcampApplicationRows();
  for (const row of apps) {
    await lmsApplicationsRepository.upsertSeedRow(row);
  }

  console.log(
    `LMS demo collections seeded (${keys.length} keys, ${apps.length} bootcamp applications).`
  );
  return { collectionKeys: keys, applicationCount: apps.length };
}

module.exports = { seedDemoCollections };

if (require.main === module) {
  seedDemoCollections()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}