/**
 * Cryptographically-strong random password generator.
 *
 * Uses the platform Web Crypto API (`crypto.getRandomValues`, a CSPRNG) — no
 * third-party dependency, so there is zero license or supply-chain concern.
 * `Math.random()` is deliberately NOT used (it is not cryptographically secure).
 *
 * The result satisfies the v1 policy (>= 12 chars) and includes at least one
 * lowercase, uppercase, digit, and symbol. Ambiguous characters (O/0, l/1, I)
 * are excluded so generated passwords are safe to read aloud / transcribe.
 */

const LOWER = "abcdefghijkmnpqrstuvwxyz"; // no l
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I, O
const DIGITS = "23456789"; // no 0, 1
const SYMBOLS = "!@#$%^&*-_=+?";
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

export const GENERATED_PASSWORD_LENGTH = 16;

/** Uniformly pick one character from `set` using rejection sampling (no modulo bias). */
function pick(set: string): string {
  const max = Math.floor(256 / set.length) * set.length;
  const buf = new Uint8Array(1);
  let byte: number;
  do {
    crypto.getRandomValues(buf);
    byte = buf[0];
  } while (byte >= max);
  return set[byte % set.length];
}

/** Fisher–Yates shuffle driven by the CSPRNG. */
function shuffle(chars: string[]): string[] {
  for (let i = chars.length - 1; i > 0; i--) {
    const max = Math.floor(256 / (i + 1)) * (i + 1);
    const buf = new Uint8Array(1);
    let byte: number;
    do {
      crypto.getRandomValues(buf);
      byte = buf[0];
    } while (byte >= max);
    const j = byte % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars;
}

export function generatePassword(
  length: number = GENERATED_PASSWORD_LENGTH,
): string {
  const len = Math.max(12, length);
  // Guarantee one of each class, then fill the remainder from the full set.
  const required = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  const rest: string[] = [];
  for (let i = required.length; i < len; i++) rest.push(pick(ALL));
  return shuffle([...required, ...rest]).join("");
}
