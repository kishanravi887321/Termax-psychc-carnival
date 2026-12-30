const crypto = require("node:crypto");

function validateApiKey(value) {
  if (
    typeof value !== "string" ||
    Buffer.byteLength(value, "utf8") < 32 ||
    /^(replace|change|your|example|secret)/i.test(value)
  ) {
    throw new Error("API_KEY must be a generated secret with at least 32 characters.");
  }
  return value;
}

function validateBindHost(host, allowRemoteAccess) {
  const normalizedHost = host.trim().toLowerCase();
  const loopbackHosts = new Set(["127.0.0.1", "::1", "[::1]", "localhost", "localhost.","0.0.0.0"]);
  if (!loopbackHosts.has(normalizedHost) && !allowRemoteAccess) {
    throw new Error("Non-loopback HOST requires ALLOW_REMOTE_ACCESS=true.");
  }
  return host;
}

function matchesApiKey(candidate, expected) {
  if (typeof candidate !== "string") return false;
  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  return (
    candidateBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(candidateBuffer, expectedBuffer)
  );
}

module.exports = { matchesApiKey, validateApiKey, validateBindHost };
