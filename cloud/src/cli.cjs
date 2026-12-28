'use strict';
// Admin CLI (prototype). Real sign-up/login replaces this in a later step.
//   node src/cli.cjs create-user <email> [timeZone]
//   node src/cli.cjs issue-token <userId> <label> <sync|mcp|all>
//   node src/cli.cjs revoke-token <token>
const { openStore } = require('./store.cjs');
const store = openStore(process.env.SECOM_DB || 'secom-cloud.sqlite');
const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'create-user') console.log(JSON.stringify(store.createUser(args[0], args[1])));
else if (cmd === 'issue-token') console.log(store.issueToken(args[0], args[1], args[2] || 'all'));
else if (cmd === 'revoke-token') console.log(store.revokeToken(args[0]) ? 'revoked' : 'not found');
else { console.error('usage: create-user <email> [tz] | issue-token <userId> <label> <scope> | revoke-token <token>'); process.exit(1); }
