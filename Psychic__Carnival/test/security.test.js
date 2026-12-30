const test = require("node:test");
const assert = require("node:assert/strict");
const {
  matchesApiKey,
  validateApiKey,
  validateBindHost,
} = require("../src/security");

test("API key validation requires a non-placeholder secret with at least 32 bytes", () => {
  assert.throws(() => validateApiKey(undefined), /at least 32 characters/);
  assert.throws(() => validateApiKey("short"), /at least 32 characters/);
  assert.throws(
    () => validateApiKey("replace-with-a-long-random-secret-value"),
    /at least 32 characters/,
  );
  assert.equal(validateApiKey("a".repeat(32)), "a".repeat(32));
});

test("API key comparison only accepts an exact match", () => {
  assert.equal(matchesApiKey("a".repeat(32), "a".repeat(32)), true);
  assert.equal(matchesApiKey("b".repeat(32), "a".repeat(32)), false);
  assert.equal(matchesApiKey("short", "a".repeat(32)), false);
});

test("server binding stays on loopback unless remote access is explicitly enabled", () => {
  assert.equal(validateBindHost("127.0.0.1", false), "127.0.0.1");
  assert.equal(validateBindHost("localhost", false), "localhost");
  assert.throws(() => validateBindHost("0.0.0.0", false), /ALLOW_REMOTE_ACCESS=true/);
  assert.equal(validateBindHost("0.0.0.0", true), "0.0.0.0");
});
