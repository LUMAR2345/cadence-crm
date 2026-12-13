import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseEmail, normalisePhone, normaliseName, nameKey, parseDate, parseAmount, parseConsent, looksLikePhone, isMobile } from "./normalise";

test("email: trims and lowercases", () => {
  assert.equal(normaliseEmail("  Maria.Lopez@EXAMPLE.com "), "maria.lopez@example.com");
});
test("email: keeps dots and +tags (we do not guess mailboxes)", () => {
  assert.equal(normaliseEmail("a.b+bikes@example.com"), "a.b+bikes@example.com");
});
test("email: ugly values return null", () => {
  for (const v of ["", "   ", "n/a", "no tiene", "-", "maria@", "javi.gomez@example", "a@@b.com", null, undefined]) {
    assert.equal(normaliseEmail(v as string), null, String(v));
  }
});

test("phone: all Spanish formats converge", () => {
  for (const v of ["612345678", "+34 612 345 678", "612 34 56 78", "0034612345678", "612-345-678", "(+34) 612345678", "+34612345678", "34612345678"]) {
    assert.equal(normalisePhone(v), "+34612345678", v);
  }
});
test("phone: landline accepted, but is not a mobile", () => {
  assert.equal(normalisePhone("91 234 5678"), "+34912345678");
  assert.equal(isMobile("+34912345678"), false);
  assert.equal(isMobile("+34612345678"), true);
});
test("phone: ugly values return null", () => {
  for (const v of ["", "12345", "+44 7700 900123", "612 345 67", "call me", "0000000000000"]) {
    assert.equal(normalisePhone(v), null, v);
  }
});

test("name: accents, case and spacing collapse for comparison", () => {
  assert.equal(normaliseName("  MARÍA  LÓPEZ García "), "maria lopez garcia");
  assert.equal(normaliseName("Maria Lopez Garcia"), "maria lopez garcia");
  assert.equal(nameKey("maria lopez garcia"), "maria lopez");
});
test("name: a phone typed into the name field is not a name", () => {
  assert.equal(looksLikePhone("+34 612 345 678"), true);
  assert.equal(normaliseName("612-345-678"), null);
  assert.equal(nameKey("maria"), null);
});

test("dates: both formats parse to the same day", () => {
  assert.equal(parseDate("2025-03-07")?.toISOString(), "2025-03-07T00:00:00.000Z");
  assert.equal(parseDate("07/03/2025")?.toISOString(), "2025-03-07T00:00:00.000Z");
  assert.equal(parseDate("2025-03-07 14:05")?.toISOString(), "2025-03-07T14:05:00.000Z");
  assert.equal(parseDate("2025-03-07T14:05:00Z")?.toISOString(), "2025-03-07T14:05:00.000Z");
});
test("dates: impossible or unknown formats return null", () => {
  for (const v of ["31/02/2025", "00/05/2024", "15/13/2025", "2025", "03-07-2025", "", "2025-02-30"]) {
    assert.equal(parseDate(v), null, v);
  }
});

test("amounts and consent", () => {
  assert.equal(parseAmount("45,90"), 45.9);
  assert.equal(parseAmount("1290.00"), 1290);
  assert.equal(parseAmount("1.290,00"), null);
  assert.equal(parseConsent("Y"), true);
  assert.equal(parseConsent("no"), false);
  assert.equal(parseConsent(""), null);
});
