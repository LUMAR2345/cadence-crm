/**
 * Normalisation: turn raw values into comparable values.
 *
 * Rules (decided, not guessed):
 *  - Every function is pure and returns null when the input is unusable. Nothing is silently "fixed".
 *  - Raw values are never overwritten: the source tables keep exactly what arrived.
 *  - Email: trim + lowercase. We do NOT strip Gmail dots or +tags: that would be guessing that two
 *    addresses are the same mailbox, and a +tag can be deliberate.
 *  - Phone: Spanish numbers only (the shop is in Madrid). Output is E.164: +34XXXXXXXXX.
 *  - Name: for comparison only (lowercase, no accents, single spaces). Display uses the original.
 */

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

export function normaliseEmail(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim().toLowerCase();
  if (v === "") return null;
  return EMAIL_RE.test(v) ? v : null;
}

/** Spanish phone -> "+34" + 9 digits. Mobiles start 6/7, landlines 8/9. Anything else -> null. */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let v = raw.trim();
  if (v === "") return null;
  if (/[a-z]/i.test(v)) return null; // letters in a phone field: refuse
  v = v.replace(/[\s\-().]/g, "");
  if (v.startsWith("+34")) v = v.slice(3);
  else if (v.startsWith("0034")) v = v.slice(4);
  else if (v.startsWith("+")) return null; // foreign number: out of scope, do not guess
  else if (v.length === 11 && v.startsWith("34")) v = v.slice(2);
  if (!/^[6789]\d{8}$/.test(v)) return null;
  return `+34${v}`;
}

export function isMobile(phoneNorm: string | null): boolean {
  return !!phoneNorm && /^\+34[67]/.test(phoneNorm);
}

/** Looks like a phone number rather than a name (a known defect: phone typed into the name field). */
export function looksLikePhone(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 && digits.length / raw.replace(/\s/g, "").length > 0.7;
}

export function normaliseName(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  if (looksLikePhone(raw)) return null;
  const v = raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return v.length >= 2 ? v : null;
}

/** Key used by pass 4: first name + first surname (Spanish names carry two surnames, often only one is written). */
export function nameKey(nameNorm: string | null): string | null {
  if (!nameNorm) return null;
  const parts = nameNorm.split(" ");
  if (parts.length < 2) return null;
  return `${parts[0]} ${parts[1]}`;
}

/** Display name: trimmed, single spaces, as typed (keeps accents and case). Null if it is a phone. */
export function displayName(raw: string | null | undefined): string | null {
  if (raw == null || looksLikePhone(raw)) return null;
  const v = raw.replace(/\s+/g, " ").trim();
  return v === "" ? null : v;
}

function validYmd(y: number, m: number, d: number): Date | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null; // 31/02 -> null
  return dt;
}

/**
 * Accepts exactly the formats our sources use:
 *   yyyy-mm-dd, yyyy-mm-dd HH:MM, ISO timestamp (yyyy-mm-ddTHH:MM:SSZ), dd/mm/yyyy.
 * Anything else, or an impossible date, -> null.
 */
export function parseDate(raw: string | null | undefined): Date | null {
  if (raw == null) return null;
  const v = raw.trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?Z?)?$/);
  if (m) {
    const base = validYmd(+m[1], +m[2], +m[3]);
    if (!base) return null;
    if (m[4]) {
      const h = +m[4], mi = +m[5], s = m[6] ? +m[6] : 0;
      if (h > 23 || mi > 59 || s > 59) return null;
      base.setUTCHours(h, mi, s);
    }
    return base;
  }
  m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return validYmd(+m[3], +m[2], +m[1]);
  return null;
}

/** "45.90" or "45,90" -> 45.9. Thousands separators are not used by our sources; anything else -> null. */
export function parseAmount(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const v = raw.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(v)) return null;
  return Number(v.replace(",", "."));
}

/** Consent flags as they arrive in each source. Unknown/blank -> null (no statement, NOT a "no"). */
export function parseConsent(raw: string | null | undefined): boolean | null {
  if (raw == null) return null;
  const v = raw.trim().toLowerCase();
  if (["true", "yes", "y", "si", "sí", "1"].includes(v)) return true;
  if (["false", "no", "n", "0"].includes(v)) return false;
  return null;
}

export function normalisePostcode(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw.trim();
  return /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v) ? v : null;
}
