const mongoose = require('mongoose');
const { env, validateEnv } = require('./config/env');
const app = require('./app');

async function start() {
  validateEnv();
  await mongoose.connect(env.mongoUri);
  console.log('MongoDB connected');

  const server = app.listen(env.port, () => {
    console.log(`Server running on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('Shutting down gracefully...');
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Server startup failed:', err.message);
  process.exit(1);
});
