// A CommonJS module of the app's own, not a dependency.
const { posix } = require('node:path');

module.exports = { joined: posix.join('from', 'cjs') };
