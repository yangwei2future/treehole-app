const RETRYABLE_CODES = new Set(['40001', '40P01']);

class UnitOfWork {
  constructor(pool, joinedClient = null) {
    this.pool = pool;
    this.joinedClient = joinedClient;
  }

  async withTransaction(work) {
    if (this.joinedClient) return work(this.joinedClient);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        if (!RETRYABLE_CODES.has(error.code) || attempt === 2) throw error;
      } finally {
        client.release();
      }
    }
    return undefined;
  }
}

module.exports = { UnitOfWork };
