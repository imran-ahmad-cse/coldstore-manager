const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { createApp } = require('../app');
const M = require('../models');

async function start() {
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); // replica set => real transactions are exercised
  await mongoose.connect(repl.getUri());
  await Promise.all(Object.values(M).map((m) => m.init()));
  return { app: createApp(), repl };
}
async function stop(ctx) { await mongoose.disconnect(); await ctx.repl.stop(); }
const tokenFrom = (html) => { const m = /name="_csrf" value="([a-f0-9]+)"/.exec(html); return m && m[1]; };
async function login(app, username, password) {
  const agent = request.agent(app);
  const page = await agent.get('/login'); const csrf = tokenFrom(page.text);
  const res = await agent.post('/login').type('form').send({ _csrf: csrf, username, password });
  return { agent, res };
}
// POST helper that fetches a fresh CSRF token from a page the user can open
async function post(agent, url, body, tokenPage = '/account/password') {
  const t = tokenFrom((await agent.get(tokenPage)).text);
  return agent.post(url).type('form').send({ _csrf: t, ...body });
}
async function makeUser(username, role, password = 'Passw0rd!') {
  return M.User.create({ name: username, username, role, passwordHash: await M.User.hash(password) });
}
module.exports = { start, stop, login, post, tokenFrom, makeUser };
