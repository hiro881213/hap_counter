module.exports = {
  '/batch-api/**': {
    target: process.env.BATCH_API_TARGET || 'http://127.0.0.1:8090',
  },
  '/api/**': {
    target: process.env.API_TARGET || 'http://127.0.0.1:8080',
  },
};
