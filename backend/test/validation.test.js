import test from "node:test";
import assert from "node:assert/strict";
import { isValidUsername, isValidMoney, isValidQuantity, isValidDate, isValidUuid } from "../src/validation.js";

test("username validation accepts safe 3-40 character usernames", () => {
  assert.equal(isValidUsername("sales.user_01"), true);
  assert.equal(isValidUsername("ab"), false);
  assert.equal(isValidUsername("bad username"), false);
  assert.equal(isValidUsername("a".repeat(41)), false);
});
test("money validation rejects negative, NaN and infinity", () => {
  assert.equal(isValidMoney("0.00"), true);
  assert.equal(isValidMoney("1250.50"), true);
  assert.equal(isValidMoney("-1"), false);
  assert.equal(isValidMoney("NaN"), false);
  assert.equal(isValidMoney("Infinity"), false);
  assert.equal(isValidMoney("0", {allowZero:false}), false);
});
test("quantity validation accepts only bounded positive integers", () => {
  assert.equal(isValidQuantity("1"), true);
  assert.equal(isValidQuantity("1000000"), true);
  assert.equal(isValidQuantity("0"), false);
  assert.equal(isValidQuantity("-1"), false);
  assert.equal(isValidQuantity("1.5"), false);
  assert.equal(isValidQuantity("1000001"), false);
});
test("date validation rejects impossible calendar dates", () => {
  assert.equal(isValidDate("2026-12-08"), true);
  assert.equal(isValidDate("2026-02-29"), false);
  assert.equal(isValidDate("2024-02-29"), true);
  assert.equal(isValidDate("2026-13-01"), false);
});

test("checkout request keys must be valid UUIDs", () => {
  assert.equal(isValidUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);
  assert.equal(isValidUuid(""), false);
});
