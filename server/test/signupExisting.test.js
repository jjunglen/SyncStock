const test = require("node:test");
const assert = require("node:assert");
const bcrypt = require("bcryptjs");
const { Account } = require("../src/models/index.js");
const { signup } = require("../src/controllers/auth.controller.js");

const tryIt = async (t, account, password) => {
  t.mock.method(Account, "findOne", async () => account);
  const made = t.mock.method(Account, "create", async () => assert.fail("made a second account"));
  let status, body;
  const res = { status(s) { status = s; return this; }, json(b) { body = b; return this; } };
  await signup({ body: { email: "a@b.co", password }, store: { id: "s" }, headers: {} }, res);
  return { status, body, made: made.mock.callCount() };
};

test("signing up with an email that has an account says so, not \"Incorrect password\"", async (t) => {
  const { status, body, made } = await tryIt(t, { id: "1", email: "a@b.co", password: await bcrypt.hash("right-one-1", 4) }, "another-1");
  assert.equal(status, 401);
  assert.equal(body.code, "ACCOUNT_EXISTS");
  assert.match(body.message, /already have an account/);
  assert.equal(made, 0);
});

test("an account made with Google or Apple is sent to those buttons", async (t) => {
  const { body } = await tryIt(t, { id: "1", email: "a@b.co", password: null }, "another-1");
  assert.match(body.message, /already have an account.*Google or Apple/);
});
