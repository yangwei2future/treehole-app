const http = require('http');
const { Pool } = require('pg');
const { createClient } = require('redis');
const { readConfig } = require('./config');
const { createApp } = require('./app');
const { attachRealtime } = require('./realtime');

async function startServer(env = process.env) {
  const config = readConfig(env);
  const pool = new Pool({ connectionString: config.databaseUrl });
  await pool.query('SELECT 1');
  const redisClient=createClient({url:config.redisUrl});
  redisClient.on('error',(error)=>console.error(JSON.stringify({code:'REDIS_ERROR',message:error.message})));
  await redisClient.connect();
  await redisClient.ping();
  const app = createApp({ pool, config, redisClient });
  const server = http.createServer(app);
  const io = attachRealtime({ server, pool, config:{...config,tokenService:app.locals.tokenService}, services: app.locals.services, pushNotifications:app.locals.pushNotifications });
  app.locals.io = io;
  const deletionTimer=setInterval(()=>app.locals.deletionWorker.runOnce().catch((error)=>console.error(JSON.stringify({code:'DELETION_WORKER_FAILED',message:error.message}))),30_000);
  deletionTimer.unref();
  await new Promise((resolve) => server.listen(config.port, config.host, resolve));
  console.log(JSON.stringify({ code: 'SERVER_STARTED', host: config.host, port: config.port }));
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    clearInterval(deletionTimer);
    await new Promise((resolve) => io.close(resolve));
    await redisClient.quit();
    await pool.end();
  };
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
  return { app, server, io, pool, redisClient, close };
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(JSON.stringify({ code:'STARTUP_FAILED', message:error.message }));
    process.exitCode = 1;
  });
}

module.exports = { startServer };
