// Dependency-free validators shared by server actions and client forms.
// Egyptian national ID rules encode the publicly documented structure
// (14 digits, century, birthdate, governorate). The 14th check digit is
// DELIBERATELY not enforced: no reliably sourced public formula exists
// (competing Luhn vs Modulo-11 claims), so enforcing one could reject
// legitimate IDs.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

const GOVERNORATES: Record<string, string> = {
  "01": "Cairo",
  "02": "Alexandria",
  "03": "Port Said",
  "04": "Suez",
  "11": "Damietta",
  "12": "Dakahlia",
  "13": "Sharqia",
  "14": "Qalyubia",
  "15": "Kafr El Sheikh",
  "16": "Gharbia",
  "17": "Monufia",
  "18": "Beheira",
  "19": "Ismailia",
  "21": "Giza",
  "22": "Beni Suef",
  "23": "Fayoum",
  "24": "Minya",
  "25": "Asyut",
  "26": "Sohag",
  "27": "Qena",
  "28": "Aswan",
  "29": "Luxor",
  "31": "Red Sea",
  "32": "New Valley",
  "33": "Matruh",
  "34": "North Sinai",
  "35": "South Sinai",
  "88": "Outside Egypt",
};

export type NationalIdInfo = {
  birthdate: Date;
  gender: "Male" | "Female";
  governorate: string;
  governorateCode: string;
};

export function validateEgyptianNationalId(raw: string): {
  valid: boolean;
  error?: string;
  info?: NationalIdInfo;
} {
  const id = raw.replace(/[\s-]/g, "");

  if (!/^\d{14}$/.test(id)) {
    return { valid: false, error: "National ID must be exactly 14 digits" };
  }

  const centuryDigit = id[0];
  if (centuryDigit !== "2" && centuryDigit !== "3") {
    return { valid: false, error: "Century digit must be 2 (1900s) or 3 (2000s)" };
  }

  const year = (centuryDigit === "2" ? 1900 : 2000) + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5));
  const day = Number(id.slice(5, 7));

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: "Invalid birth date in National ID" };
  }
  const birthdate = new Date(year, month - 1, day);
  // Leap-aware existence check (rejects e.g. 30 Feb, and overflow rollover).
  if (
    birthdate.getFullYear() !== year ||
    birthdate.getMonth() !== month - 1 ||
    birthdate.getDate() !== day
  ) {
    return { valid: false, error: "Invalid birth date in National ID" };
  }
  if (birthdate.getTime() > Date.now()) {
    return { valid: false, error: "Birth date cannot be in the future" };
  }

  const govCode = id.slice(7, 9);
  const governorate = GOVERNORATES[govCode];
  if (!governorate) {
    return { valid: false, error: "Unknown governorate code in National ID" };
  }

  const gender: "Male" | "Female" = Number(id[12]) % 2 === 1 ? "Male" : "Female";

  return { valid: true, info: { birthdate, gender, governorate, governorateCode: govCode } };
}

export function formatBirthdate(d: Date): string {
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Normalizes Egyptian phone input: strips separators, converts +20/0020/20
 * prefixes to a leading 0. Returns digits only.
 */
export function normalizeEgyptianPhone(raw: string): string {
  let d = raw.replace(/[^\d]/g, "");
  // Strip a leading "+"-country artifact that survived as digits ("+20..." -> "20...").
  if (d.startsWith("0020")) d = "0" + d.slice(4);
  else if (d.startsWith("20") && d.length === 12) d = "0" + d.slice(2);
  return d;
}

export function validateEgyptianMobile(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const normalized = normalizeEgyptianPhone(raw);
  if (!/^01[0125]\d{8}$/.test(normalized)) {
    return {
      valid: false,
      error: "Phone must be a valid Egyptian mobile (010/011/012/015 + 8 digits)",
    };
  }
  return { valid: true, normalized };
}

/**
 * Sheets coerces long digit strings to numbers and evaluates cells starting
 * with `=`, `+`, `-` (non-numeric), `@`, `\t`, `\r`, `\n` (even after leading
 * whitespace/control chars) as formulas; prefixing `'` keeps them safely
 * stored as plain text. Leading `'` is also escaped so USER_ENTERED writes
 * preserve literal apostrophes.
 */
export function asSheetText(value: string): string {
  const stripped = value.replace(/^[\s\u0000-\u001F\uFEFF\u200B]+/, "");
  if (value.startsWith("'")) return "'" + value;
  if (/^\d{10,}$/.test(value)) return "'" + value;
  if (/^[=+@\t\r\n]/.test(value) || /^[=+@]/.test(stripped)) return "'" + value;
  if (stripped.startsWith("-") && !/^-\d+(\.\d+)?$/.test(stripped)) return "'" + value;
  return value;
}
