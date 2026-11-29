import assert from "node:assert/strict";
import { test } from "node:test";
import { requestErrorMessage } from "../src/services/requestError.ts";

test("server and audit failures give service recovery guidance without exposing internals", () => {
  for (const [status, code] of [[503, "audit_unavailable"], [500, "request_failed"], [502, undefined]] as const) {
    assert.match(requestErrorMessage(status, code, {}), /administrator.*server and database/);
  }
});
test("known failures retain their specific guidance", () => {
  assert.equal(requestErrorMessage(401, "authentication_failed", { authentication_failed: "Check your card." }), "Check your card.");
  assert.match(requestErrorMessage(429, undefined, {}), /wait a minute/);
  assert.match(requestErrorMessage(400, "invalid_request", {}), /entered details/);
});
test("untrusted and malformed server codes are never displayed", () => {
  for (const code of ["secret database detail", "constructor", "__proto__", null, {}]) {
    assert.equal(requestErrorMessage(403, code, {}), "The request could not be completed. Please try again.");
  }
});
