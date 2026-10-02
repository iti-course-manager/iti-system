// Curated canonical names + normalizers shared by analytics and the AI
// cleaner (as grounding anchors). Single source of truth — edit here and
// both consumers follow.

export const CANONICAL_UNIVERSITIES = [
  "East Port Said National University",
  "Port Said University",
  "Suez Canal University",
  "Sadat Academy",
  "Mansoura University",
  "Higher Institute of Engineering (Manzala)",
  "High School",
];

export const CANONICAL_FACULTIES = [
  "Computer and Informatics",
  "MTIS",
];

export function normalizeUniversity(name: string) {
  if (!name) return "Unknown";
  const lower = name.toLowerCase();
  // Catch East Port Said variants first
  if (lower.includes("east port") || lower.includes("epnu") || lower.includes("شرق بورسعيد")) return "East Port Said National University";
  // Catch all other Port Said variants
  if (lower.includes("port said") || lower.includes("portsaid") || lower.includes("psu") || lower.includes("بورسعيد")) return "Port Said University";
  // Catch Suez Canal variants
  if (lower.includes("suez") || lower.includes("قناه السويس") || lower.includes("قناة السويس")) return "Suez Canal University";
  // Catch Sadat Academy variants
  if (lower.includes("sadat") || lower.includes("السادات")) return "Sadat Academy";
  // Catch Mansoura variants
  if (lower.includes("mansoura") || lower.includes("المنصوره") || lower.includes("المنصورة")) return "Mansoura University";
  // Catch Manzala variants
  if (lower.includes("manzala") || lower.includes("منزلة") || lower.includes("منزله") || lower === "hie") return "Higher Institute of Engineering (Manzala)";
  // Catch High School variants
  if (lower.includes("high school") || lower.includes("school") || lower.includes("مدرسة") || lower.includes("مدرسه") || lower.includes("عمر بن الخطاب") || lower.includes("ثانوية") || lower.includes("ثانوي") || lower.includes("secondary")) return "High School";

  return name.trim();
}

export function normalizeFaculty(faculty: string): string {
  if (!faculty) return "Unknown";
  const cleaned = faculty.trim().toLowerCase();

  // Minor standardizations for common acronyms/abbreviations
  if (cleaned === "cs" || cleaned === "fci" || cleaned.includes("computer science") || cleaned.includes("computer and informatics") || cleaned.includes("حاسبات")) {
    return "Computer and Informatics";
  }
  if (cleaned === "mtis" || cleaned.includes("management technology and information")) {
    return "MTIS";
  }

  // Convert to clean Title Case
  return cleaned
    .split(" ")
    .filter(Boolean)
    .map(word => ["and", "of", "the", "in", "for"].includes(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
