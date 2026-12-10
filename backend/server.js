'use strict';
const { start } = require('./src/server');

start().catch((e) => {
  console.error('[fatal]', e);
  process.exit(1);
});
