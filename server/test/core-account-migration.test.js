const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { migrate } = require('../src/db/migrate');

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  test('core account migration requires TEST_DATABASE_URL', () => {
    assert.fail('TEST_DATABASE_URL is required; migration compatibility must not be skipped');
  });
} else {
  const pool = new Pool({ connectionString:databaseUrl });

  test.after(async () => pool.end());

  test('core account migrations are replay-safe and preserve legacy accounts without authenticating system principals', async () => {
    assert.equal(await migrate(pool), '022_conversation_member_deletion.sql');
    assert.equal(await migrate(pool), '022_conversation_member_deletion.sql');

    const result = await pool.query(`
      SELECT
        (SELECT count(*)::int
           FROM app_users
          WHERE phone_hash NOT LIKE 'system:%'
            AND created_at <= (SELECT applied_at FROM schema_migrations WHERE version='019_core_account_sessions.sql')
            AND status <> 'deleted') AS login_accounts,
        (SELECT count(*)::int
           FROM phone_credentials credential
          JOIN app_users account ON account.id=credential.account_id
          WHERE account.created_at <= (SELECT applied_at FROM schema_migrations WHERE version='019_core_account_sessions.sql')
            AND account.status <> 'deleted') AS credentials,
        (SELECT count(*)::int
           FROM phone_credentials credential
           JOIN app_users account ON account.id=credential.account_id
          WHERE account.phone_hash LIKE 'system:%') AS system_credentials
    `);

    assert.equal(result.rows[0].credentials, result.rows[0].login_accounts);
    assert.equal(result.rows[0].system_credentials, 0);
  });

  test('019 installs the account session constraints and database comments', async () => {
    const columns = await pool.query(`
      SELECT table_name, column_name
        FROM information_schema.columns
       WHERE table_schema='public'
         AND table_name=ANY($1)
    `, [[
      'phone_credentials',
      'registration_intents',
      'refresh_sessions',
      'consent_acceptances',
      'account_security_events',
    ]]);
    const names = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));

    for (const expected of [
      'phone_credentials.phone_hmac_key_version',
      'registration_intents.ticket_hash',
      'refresh_sessions.token_hash',
      'refresh_sessions.absolute_expires_at',
      'consent_acceptances.consent_type',
      'account_security_events.metadata',
    ]) {
      assert.equal(names.has(expected), true, `missing ${expected}`);
    }

    const undocumented = await pool.query(`
      SELECT table_name, column_name
        FROM information_schema.columns
       WHERE table_schema='public'
         AND table_name=ANY($1)
         AND col_description((quote_ident(table_schema)||'.'||quote_ident(table_name))::regclass::oid, ordinal_position) IS NULL
    `, [[
      'phone_credentials',
      'registration_intents',
      'refresh_sessions',
      'consent_acceptances',
      'account_security_events',
    ]]);
    assert.deepEqual(undocumented.rows, []);
  });

  test('021 documents every lifecycle table and column', async () => {
    const tables=['phone_change_intents','deletion_requests','phone_banlist','admin_deletion_audit','account_outbox_events'];
    const undocumentedTables=await pool.query(`
      SELECT c.relname table_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relname=ANY($1) AND obj_description(c.oid,'pg_class') IS NULL
       ORDER BY c.relname
    `,[tables]);
    const undocumentedColumns=await pool.query(`
      SELECT table_name,column_name
        FROM information_schema.columns
       WHERE table_schema='public' AND table_name=ANY($1)
         AND col_description((quote_ident(table_schema)||'.'||quote_ident(table_name))::regclass::oid,ordinal_position) IS NULL
       ORDER BY table_name,column_name
    `,[tables]);
    assert.deepEqual(undocumentedTables.rows,[]);
    assert.deepEqual(undocumentedColumns.rows,[]);
  });
}
