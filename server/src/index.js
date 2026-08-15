const { startServer } = require('./server');

if (require.main === module) {
  startServer().catch((error) => {
    console.error(JSON.stringify({ code: 'STARTUP_FAILED', message: error.message }));
    process.exitCode = 1;
  });
}

module.exports = require('./app');
