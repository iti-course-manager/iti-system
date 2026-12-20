import {
  computeAttendanceTrend,
  computeGradeHistogram,
  computeRegistrationFunnel,
  computeRoundHealth,
  type AtRiskStudent,
  type AttendanceDayRate,
  type GradeHistogram,
  type RegistrationFunnel,
  type RoundAverages,
} from "@/lib/dashboardStats";
import {
  filterRoundTabs,
  getMainSheetTabs,
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getRoundSettings } from "@/lib/roundSettingsStore";
import { signStudentProfileToken } from "@/lib/studentProfileToken";
import { buildClassroomRoundData } from "@/lib/roundData";

// Server-only: reads Sheets via googleapis. Pages (never client components)
// import this loader and pass plain serializable results down.

export type OverviewRound = {
  name: string;
  course: string;
  total: number;
  pass: number;
  active: number;
  disqualified: number;
  finalized: boolean;
  finalizedBy: string;
  finalizedAt: string;
  /** Any attendance cell filled in yet. */
  hasAttendanceData: boolean;
  /** Any quiz/project grade entered yet. */
  hasGrades: boolean;
  atRisk: AtRiskStudent[];
  /** Component averages (never a pseudo-total). */
  averages: RoundAverages;
  /** Per-day present rates in day order (empty when no attendance yet). */
  attendanceTrend: AttendanceDayRate[];
  /**
   * Percent-of-max histogram for finalized rounds (stored weights only).
   * Null for active rounds and finalized rounds with unparseable weights.
   */
  gradeHistogram: GradeHistogram | null;
};

export type DashboardOverview = {
  funnel: RegistrationFunnel;
  rounds: OverviewRound[];
  activeRoundCount: number;
  finalizedRoundCount: number;
  /** Students across visible active rounds. */
  inClassrooms: number;
  /** True when Sheets reads failed and numbers are empty fallbacks. */
  loadError: boolean;
};

const emptyFunnel: RegistrationFunnel = {
  total: 0,
  interviewPass: 0,
  waitlist: 0,
  rejected: 0,
  pending: 0,
  allocated: 0,
  unallocatedPass: 0,
};

/**
 * Live dashboard snapshot. Pass `visibleRounds` (the user's assignedRounds)
 * to scope staff views; omit/null for the full admin picture. Reads fan out
 * in two parallel waves (master + metadata, then one round-data read per
 * visible round) so load time tracks the slowest tab, not the sum.
 */
export async function getDashboardOverview(
  visibleRounds?: string[] | null,
  opts?: { canViewContact?: boolean; viewerEmail?: string },
): Promise<DashboardOverview> {
  const canViewContact = opts?.canViewContact ?? true;
  const viewerEmail = opts?.viewerEmail;
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!sheetId) {
    return {
      funnel: emptyFunnel,
      rounds: [],
      activeRoundCount: 0,
      finalizedRoundCount: 0,
      inClassrooms: 0,
      loadError: true,
    };
  }

  let loadError = false;
  const safe = async <T,>(promise: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await promise;
    } catch (error) {
      console.error("Dashboard overview read failed:", error);
      loadError = true;
      return fallback;
    }
  };

  const [headers, regRows, allTabs, finalized] = await Promise.all([
    safe(readRegistrationHeaders(sheetId), [] as string[]),
    safe(readMainRegistrationSheet(sheetId), [] as string[][]),
    safe(getMainSheetTabs(), [] as string[]),
    safe(getFinalizedRounds(), [] as Awaited<ReturnType<typeof getFinalizedRounds>>),
  ]);

  const funnel = computeRegistrationFunnel(regRows, headers);
  const finalizedNames = new Set(finalized.map((r) => r.round));
  const finalizedByName = new Map(finalized.map((r) => [r.round, r]));

  let roundTabs = filterRoundTabs(allTabs);
  if (visibleRounds) {
    const allowed = new Set(visibleRounds);
    roundTabs = roundTabs.filter((t) => allowed.has(t));
  }

  const rounds = await Promise.all(
    roundTabs.map(async (round): Promise<OverviewRound> => {
      const [data, settings] = await Promise.all([
        safe(
          buildClassroomRoundData(sheetId, round),
          { students: [], course: "", attendanceDays: [], taskNames: [] } as unknown as Awaited<
            ReturnType<typeof buildClassroomRoundData>
          >,
        ),
        safe(getRoundSettings(round), null),
      ]);
      const students = data?.students ?? [];
      const attendanceDays = data?.attendanceDays ?? [];
      const taskNames = data?.taskNames ?? [];
      const health = settings
        ? computeRoundHealth(students, settings)
        : {
            total: students.length,
            pass: 0,
            active: students.length,
            disqualified: 0,
            atRisk: [],
            averages: {
              quizAvg: null,
              projectAvg: null,
              taskAvg: null,
              attendanceRate: null,
            },
          };
      const info = finalizedByName.get(round);
      const isFinalized = finalizedNames.has(round);
      const gradeHistogram =
        isFinalized && info?.weights && settings
          ? computeGradeHistogram(students, info.weights, {
              dayCount: attendanceDays.length,
              taskCount: taskNames.length,
              taskMax: settings.taskMax,
              projectMax: settings.projectMax,
              quizMax: settings.quizMax,
            })
          : null;
      return {
        name: round,
        course: data?.course ?? "",
        total: health.total,
        pass: health.pass,
        active: health.active,
        disqualified: health.disqualified,
        averages: health.averages,
        finalized: isFinalized,
        finalizedBy: canViewContact ? (info?.finalizedBy ?? "") : "",
        finalizedAt: info?.finalizedAt ?? "",
        attendanceTrend: computeAttendanceTrend(students, attendanceDays),
        gradeHistogram,
        hasAttendanceData: students.some((s) =>
          Object.values(s.attendance ?? {}).some((v) => String(v ?? "").trim() !== ""),
        ),
        hasGrades: students.some(
          (s) =>
            String(s.quizGrade ?? "").trim() !== "" ||
            String(s.projectGrade ?? "").trim() !== "",
        ),
        atRisk: canViewContact
          ? health.atRisk
          : health.atRisk.map((s) => ({
              ...s,
              profileToken:
                signStudentProfileToken({ phone: s.phone, viewerEmail }) || undefined,
              phone: "",
            })),
      };
    }),
  );

  // Active rounds first (largest first), finalized sink to the end.
  rounds.sort((a, b) => Number(a.finalized) - Number(b.finalized) || b.total - a.total);

  const active = rounds.filter((r) => !r.finalized);
  return {
    funnel,
    rounds,
    activeRoundCount: active.length,
    finalizedRoundCount: rounds.length - active.length,
    inClassrooms: active.reduce((sum, r) => sum + r.total, 0),
    loadError,
  };
}
