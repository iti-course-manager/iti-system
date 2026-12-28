/**
 * Branch site/business settings (pure/import-clean).
 * Singleton stored in DB `site_settings` + Sheets tab `SiteSettings`.
 * Business config only — secrets stay in env settings.
 */

export type SiteSettings = {
  branchNameEn: string;
  branchNameAr: string;
  contactEmail: string;
  announcementEn: string;
  announcementAr: string;
  /** Master intake flag (operational; does not block Google-Form ingestion). */
  admissionsOpen: boolean;
  defaultMinAge: number | null;
  defaultMaxAge: number | null;
  updatedAt: string;
  updatedBy: string;
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  branchNameEn: "ITI Port Said Branch",
  branchNameAr: "معهد تكنولوجيا المعلومات – فرع بورسعيد",
  contactEmail: "",
  announcementEn: "",
  announcementAr: "",
  admissionsOpen: true,
  defaultMinAge: null,
  defaultMaxAge: null,
  updatedAt: "",
  updatedBy: "",
};

function cleanAge(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(150, Math.max(0, Math.trunc(n)));
}

export function normalizeSiteSettings(input: unknown): SiteSettings {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ...DEFAULT_SITE_SETTINGS };
  }
  const raw = input as Record<string, unknown>;
  let minAge = cleanAge(raw.defaultMinAge);
  let maxAge = cleanAge(raw.defaultMaxAge);
  if (minAge !== null && maxAge !== null && minAge > maxAge) {
    const swap = minAge;
    minAge = maxAge;
    maxAge = swap;
  }
  const contactEmail = String(raw.contactEmail || "").trim().slice(0, 160);
  return {
    ...DEFAULT_SITE_SETTINGS,
    branchNameEn: String(raw.branchNameEn || "").trim().slice(0, 160) || DEFAULT_SITE_SETTINGS.branchNameEn,
    branchNameAr: String(raw.branchNameAr || "").trim().slice(0, 160) || DEFAULT_SITE_SETTINGS.branchNameAr,
    contactEmail: contactEmail.includes("@") ? contactEmail : "",
    announcementEn: String(raw.announcementEn || "").trim().slice(0, 500),
    announcementAr: String(raw.announcementAr || "").trim().slice(0, 500),
    admissionsOpen: raw.admissionsOpen !== false,
    defaultMinAge: minAge,
    defaultMaxAge: maxAge,
    updatedAt: String(raw.updatedAt || ""),
    updatedBy: String(raw.updatedBy || "").slice(0, 120),
  };
}

export const SITE_SETTINGS_TAB = "SiteSettings";
export const SITE_SETTINGS_HEADERS = [
  "Id", "BranchNameEn", "BranchNameAr", "ContactEmail", "AnnouncementEn",
  "AnnouncementAr", "AdmissionsOpen", "DefaultMinAge", "DefaultMaxAge", "UpdatedAt", "UpdatedBy",
] as const;

export function serializeSiteSettingsRow(s: SiteSettings): string[] {
  return [
    "singleton", s.branchNameEn, s.branchNameAr, s.contactEmail, s.announcementEn,
    s.announcementAr, String(s.admissionsOpen), s.defaultMinAge === null ? "" : String(s.defaultMinAge), s.defaultMaxAge === null ? "" : String(s.defaultMaxAge),
    s.updatedAt, s.updatedBy,
  ];
}

export function parseSiteSettingsRow(row: string[]): SiteSettings | null {
  if (!row || String(row[0] || "").trim() !== "singleton") return null;
  return normalizeSiteSettings({
    branchNameEn: row[1], branchNameAr: row[2], contactEmail: row[3],
    announcementEn: row[4], announcementAr: row[5],
    admissionsOpen: String(row[6] || "").trim().toLowerCase() !== "false",
    defaultMinAge: row[7] || null, defaultMaxAge: row[8] || null,
    updatedAt: row[9], updatedBy: row[10],
  });
}
