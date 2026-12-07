/**
 * Student portal i18n — English + Arabic (RTL). Pure.
 */

export type PortalLocale = "en" | "ar";

export function dirForLocale(locale: PortalLocale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function detectLocale(raw: string | undefined | null): PortalLocale {
  const v = String(raw ?? "").toLowerCase().trim();
  if (v === "ar" || v.startsWith("ar-")) return "ar";
  return "en";
}

const EN = {
  login: "Login",
  logout: "Logout",
  nationalId: "National ID",
  phone: "Phone number",
  status: "Status",
  results: "Results",
  grades: "Grades",
  appointmentDates: "Appointment dates",
  applications: "Applications",
  enrollments: "Enrollments",
  course: "Course",
  university: "University",
  college: "College",
  faculty: "Faculty",
  name: "Name",
  interviewStatus: "Interview status",
  finalStatus: "Final status",
  round: "Round",
  notRecorded: "Not recorded",
  pass: "Pass",
  fail: "Fail",
  disqualified: "Disqualified",
  active: "Active",
  excused: "Excused",
  notPresent: "Not Present",
  present: "Present",
  noData: "No data",
  portalTitle: "Student Portal",
  verifyPrompt: "Enter your National ID and phone to view your own status, results, appointment dates, and grades.",
  chooseLanguage: "Language",
  arabic: "العربية",
  english: "English",
  loginFailed: "We couldn't verify your identity. Check your details.",
  total: "Total",
  project: "Project",
  quiz: "Quiz",
  bonus: "Bonus",
  attendance: "Attendance",
  tasks: "Tasks",
};

const AR: Record<keyof typeof EN, string> = {
  login: "تسجيل الدخول",
  logout: "تسجيل الخروج",
  nationalId: "الرقم القومي",
  phone: "رقم الهاتف",
  status: "الحالة",
  results: "النتائج",
  grades: "الدرجات",
  appointmentDates: "مواعيد المقابلات",
  applications: "الطلبات",
  enrollments: "الالتحاق",
  course: "المسار",
  university: "الجامعة",
  college: "الكلية",
  faculty: "الكلية",
  name: "الاسم",
  interviewStatus: "حالة المقابلة",
  finalStatus: "الحالة النهائية",
  round: "الفصل",
  notRecorded: "غير مسجّل",
  pass: "ناجح",
  fail: "راسب",
  disqualified: "مستبعد",
  active: "نشط",
  excused: "معذور",
  notPresent: "غير حاضر",
  present: "حاضر",
  noData: "لا توجد بيانات",
  portalTitle: "بوابة الطالب",
  verifyPrompt: "أدخل رقمك القومي ورقم هاتفك لعرض حالتك ونتائجك ومواعيد المقابلات ودرجاتك.",
  chooseLanguage: "اللغة",
  arabic: "العربية",
  english: "English",
  loginFailed: "تعذر التحقق من هويتك. تحقق من البيانات.",
  total: "المجموع",
  project: "المشروع",
  quiz: "الاختبار",
  bonus: "الدرجات الإضافية",
  attendance: "الحضور",
  tasks: "المهام",
};

export type PortalKey = keyof typeof EN;

export function t(locale: PortalLocale, key: PortalKey | string): string {
  if (locale === "ar") return (AR as Record<string, string>)[key] ?? (EN as Record<string, string>)[key] ?? key;
  return (EN as Record<string, string>)[key] ?? key;
}
