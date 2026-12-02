require('dotenv').config();

const app = require('./app');
const { connectDatabase } = require('./config/database');

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDatabase();
  const server = app.listen(port, () => {
    process.stdout.write('InterviewVerse API listening on port ' + port + '\n');
  });

  const shutdown = async () => {
    server.close(async () => {
      await require('mongoose').disconnect();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return server;
}

if (require.main === module) {
  startServer().catch((error) => {
    process.stderr.write('Failed to start InterviewVerse API: ' + error.message + '\n');
    process.exitCode = 1;
  });
}

module.exports = { startServer };
