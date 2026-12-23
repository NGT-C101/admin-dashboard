import { test } from "node:test";
import assert from "node:assert/strict";
import { currentOccasion } from "../../src/lib/occasion";

test("مناسبات المملكة حسب التاريخ", () => {
  assert.equal(currentOccasion(new Date("2026-09-23T09:00:00Z"))?.key, "national");
  assert.equal(currentOccasion(new Date("2026-09-23T09:00:00Z"))?.label, "اليوم الوطني السعودي 96");
  assert.equal(currentOccasion(new Date("2027-02-22T09:00:00Z"))?.key, "founding");
  assert.equal(currentOccasion(new Date("2027-02-15T09:00:00Z"))?.key, "ramadan"); // رمضان 1448
  assert.equal(currentOccasion(new Date("2027-03-10T09:00:00Z"))?.key, "eid-fitr");
  assert.equal(currentOccasion(new Date("2026-12-23T09:00:00Z")), null);
});
