/**
 * Minimal i18n foundation (EN/AR) with cookie-based locale.
 * Import-clean.
 */

export type Locale = "en" | "ar";

export const LOCALE_COOKIE = "iti_locale";
export const DEFAULT_LOCALE: Locale = "en";

const MESSAGES = {
  en: {
    "app.name": "ITI Course Manager",
    "nav.dashboard": "Dashboard",
    "nav.systemUsers": "System Users",
    "nav.settings": "Settings",
    "nav.dbSync": "DB Sync",
    "nav.interviews": "Interviews",
    "nav.classrooms": "Classrooms",
    "nav.finalGrades": "Final Grades",
    "nav.questionBank": "Question Bank",
    "nav.dataManager": "Data Manager",
    "nav.guide": "System Guide",
    "nav.myProfile": "My Profile",
    "nav.myStudents": "My Students",
    "nav.coordinatorDashboard": "Coordinator Dashboard",
    "header.searchPlaceholder": "Search students, courses, groups...",
    "header.searchLabel": "Global search",
    "header.searching": "Searching...",
    "header.noResults": "No results found.",
    "header.profile": "Profile",
    "header.signOut": "Sign out",
    "header.language": "Language",
    "common.save": "Save",
    "common.cancel": "Cancel",
    "common.loading": "Loading...",
    "common.error": "Something went wrong",
    "common.confirm": "Confirm",
    "common.delete": "Delete",
    "common.edit": "Edit",
    "common.status": "Status",
    "common.actions": "Actions",
    "common.name": "Name",
    "common.email": "Email",
    "common.phone": "Phone",
    "common.nationalId": "National ID",
    "common.course": "Course",
    "common.round": "Round",
    "common.date": "Date",
    "interviews.noShow": "No-show",
    "interviews.retake": "Retake",
    "interviews.appeal": "Appeal",
    "interviews.eligible": "Eligible",
    "interviews.flagged": "Flagged",
    "interviews.rejected": "Rejected",
    "consent.label": "I agree to the use of my data for course registration and communication.",
    "consent.required": "Data usage consent is required.",
    "quiz.import": "Import questions",
    "quiz.importHint": "Upload an Excel file (.xlsx) with question rows.",
    "quiz.insufficientQuestions": "Insufficient questions in category",
  },
  ar: {
    "app.name": "نظام إدارة دورات ITI",
    "nav.dashboard": "لوحة التحكم",
    "nav.systemUsers": "مستخدمي النظام",
    "nav.settings": "الإعدادات",
    "nav.dbSync": "مزامنة قاعدة البيانات",
    "nav.interviews": "المقابلات",
    "nav.classrooms": "الفصول",
    "nav.finalGrades": "الدرجات النهائية",
    "nav.questionBank": "بنك الأسئلة",
    "nav.dataManager": "مدير البيانات",
    "nav.guide": "دليل النظام",
    "nav.myProfile": "ملفي الشخصي",
    "nav.myStudents": "طلابي",
    "nav.coordinatorDashboard": "لوحة المنسق",
    "header.searchPlaceholder": "ابحث عن الطلاب أو الدورات أو المجموعات...",
    "header.searchLabel": "بحث عام",
    "header.searching": "جاري البحث...",
    "header.noResults": "لا توجد نتائج.",
    "header.profile": "الملف الشخصي",
    "header.signOut": "تسجيل الخروج",
    "header.language": "اللغة",
    "common.save": "حفظ",
    "common.cancel": "إلغاء",
    "common.loading": "جاري التحميل...",
    "common.error": "حدث خطأ ما",
    "common.confirm": "تأكيد",
    "common.delete": "حذف",
    "common.edit": "تعديل",
    "common.status": "الحالة",
    "common.actions": "إجراءات",
    "common.name": "الاسم",
    "common.email": "البريد الإلكتروني",
    "common.phone": "رقم الهاتف",
    "common.nationalId": "الرقم القومي",
    "common.course": "الدورة",
    "common.round": "المجموعة",
    "common.date": "التاريخ",
    "interviews.noShow": "لم يحضر",
    "interviews.retake": "إعادة",
    "interviews.appeal": "تظلم",
    "interviews.eligible": "مستوفٍ",
    "interviews.flagged": "معلّم للمراجعة",
    "interviews.rejected": "مرفوض",
    "consent.label": "أوافق على استخدام بياناتي للتسجيل في الدورة والتواصل.",
    "consent.required": "مطلوب الموافقة على استخدام البيانات.",
    "quiz.import": "استيراد الأسئلة",
    "quiz.importHint": "ارفع ملف Excel (.xlsx) يحتوي على صفوف الأسئلة.",
    "quiz.insufficientQuestions": "عدد الأسئلة غير كافٍ في الفئة",
  },
} as const;

export type MessageKey = keyof typeof MESSAGES.en;

export function normalizeLocale(value: unknown): Locale {
  return value === "ar" ? "ar" : "en";
}

export function isRtlLocale(locale: Locale): boolean {
  return locale === "ar";
}

export function t(locale: Locale, key: string): string {
  const dict = MESSAGES[locale] as Record<string, string>;
  const en = MESSAGES.en as Record<string, string>;
  return dict[key] ?? en[key] ?? key;
}

export function getMessages(locale: Locale): Record<string, string> {
  return { ...(MESSAGES.en as Record<string, string>), ...(MESSAGES[locale] as Record<string, string>) };
}
