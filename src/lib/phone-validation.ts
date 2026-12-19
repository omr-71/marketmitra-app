/**
 * Shared client + server validator for Indian mobile numbers.
 * Strictly blocks fake/dummy patterns while normalizing valid numbers to +91XXXXXXXXXX.
 */

export type PhoneValidationResult =
  | {
      valid: true;
      digits: string;
      normalized: string;
      formatted: string;
    }
  | {
      valid: false;
      error: string;
    };

const INVALID_FORMAT_MSG = "Please enter a valid 10-digit Indian mobile number.";
const FAKE_NUMBER_MSG =
  "This looks like a fake number. Please enter your real mobile number.";

/**
 * Strips spaces, dashes, leading zeros, and +91 / 91 prefixes to extract the core digits.
 */
export function extractIndianPhoneDigits(raw: string | null | undefined): string {
  if (!raw) return "";
  let digits = raw.replace(/\D/g, "");
  digits = digits.replace(/^0+/, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  return digits;
}

/**
 * Formats a stored phone string as `+91 XXXXX XXXXX` when it contains a 10-digit Indian mobile.
 */
export function formatIndianPhoneDisplay(raw: string | null | undefined): string {
  const digits = extractIndianPhoneDigits(raw);
  if (digits.length !== 10) return raw?.trim() || "";
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

function hasLongSequence(digits: string, minRun: number): boolean {
  let ascRun = 1;
  let descRun = 1;

  for (let i = 1; i < digits.length; i++) {
    const prev = digits.charCodeAt(i - 1) - 48;
    const curr = digits.charCodeAt(i) - 48;
    const diff = (curr - prev + 10) % 10;

    ascRun = diff === 1 ? ascRun + 1 : 1;
    descRun = diff === 9 ? descRun + 1 : 1;

    if (ascRun >= minRun || descRun >= minRun) {
      return true;
    }
  }

  return false;
}

function hasExcessiveDigitRepetition(digits: string, maxAllowed: number): boolean {
  const counts = new Array<number>(10).fill(0);
  for (let i = 0; i < digits.length; i++) {
    const idx = digits.charCodeAt(i) - 48;
    const next = (counts[idx] ?? 0) + 1;
    counts[idx] = next;
    if (next >= maxAllowed) return true;
  }
  return false;
}

function hasRepeatingCyclePattern(digits: string): boolean {
  // Full 2-digit cycle (e.g. 9898989898, 9090909090) or 4+ consecutive repeats of any 2-digit pair
  if (digits === digits.slice(0, 2).repeat(5) || /(..)\1{3,}/.test(digits)) {
    return true;
  }
  // Full 3-digit cycle (e.g. 9129129129) or 3+ consecutive repeats of any 3-digit group
  if (digits === digits.slice(0, 3).repeat(4).slice(0, 10) || /(...)\1{2,}/.test(digits)) {
    return true;
  }
  return false;
}

export function validateIndianMobileNumber(
  raw: string | null | undefined,
): PhoneValidationResult {
  const digits = extractIndianPhoneDigits(raw);

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return { valid: false, error: INVALID_FORMAT_MSG };
  }

  // Reject all-same digits or any single digit repeating 7+ times
  if (/^(\d)\1{9}$/.test(digits) || hasExcessiveDigitRepetition(digits, 7)) {
    return { valid: false, error: FAKE_NUMBER_MSG };
  }

  // Reject ascending/descending runs of 6+ digits (e.g. 9876543210, 6789012345)
  if (hasLongSequence(digits, 6)) {
    return { valid: false, error: FAKE_NUMBER_MSG };
  }

  // Reject repeating 2-digit or 3-digit patterns (e.g. 9898989898, 9090909090, 9129129129)
  if (hasRepeatingCyclePattern(digits)) {
    return { valid: false, error: FAKE_NUMBER_MSG };
  }

  return {
    valid: true,
    digits,
    normalized: `+91${digits}`,
    formatted: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
  };
}
