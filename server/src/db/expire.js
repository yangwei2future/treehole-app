const { Pool } = require('pg');
const { readConfig } = require('../config');
const { Repositories } = require('../repositories');
const { UnitOfWork } = require('./unitOfWork');
const { createServices } = require('../services');

async function run() {
  const config = readConfig(process.env);
  const pool = new Pool({ connectionString: config.databaseUrl });
  try {
    const services = createServices({ pool, config, repos: new Repositories(), unitOfWork: new UnitOfWork(pool) });
    let total = 0;
    while (true) {
      const { expired } = await services.expireDue(50);
      total += expired;
      if (expired < 50) break;
    }
    console.log(`Expired ${total} invitations`);
  } finally { await pool.end(); }
}
run().catch((error) => { console.error(error.message); process.exitCode = 1; });
