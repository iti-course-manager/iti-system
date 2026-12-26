import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock('@/lib/db/migrate', () => ({
  syncAllFromDbToSheets: vi.fn(async () => ({ users: { migrated: 0 } })),
  migrateAllFromSheetsToDb: vi.fn(async () => ({ users: { migrated: 0 } })),
}));
vi.mock('@/lib/db', () => ({ getCollection: vi.fn(async () => ({ find: () => [] })) }));
vi.mock('@/lib/activityLogStore', () => ({ logActivity: vi.fn(async () => {}) }));
vi.mock('@/lib/envSettings', () => ({ readEnvSettings: vi.fn(() => ({})), writeEnvSettings: vi.fn(async () => ({ updated: [] })) }));
vi.mock('@/lib/session', () => ({ getRequiredSession: vi.fn() }));
vi.mock('@/lib/courseConfigStore', () => ({ getCourseConfig: vi.fn(async () => ({ displayName: '', interviewRequired: true, assessmentMode: 'manual_grading', active: true })), upsertCourseConfig: vi.fn(async () => ({})) }));
vi.mock('@/lib/courseProfileStore', () => ({ addCourseResource: vi.fn(async () => ({})), removeCourseResource: vi.fn(async () => ({ profile: {} })) }));
vi.mock('@/lib/courseProfile', () => ({ COURSE_PROFILE_LIMITS: { course: 200 } }));

import { getServerSession } from 'next-auth';
import { getRequiredSession } from '@/lib/session';
import { pushToSheetsAction, pullFromSheetsAction, runSyncJobAction, migrateFromSheetsAction, exportDbBackupAction } from '@/app/(dashboard)/db-sync/actions';
import { getEnvSettingsAction, saveEnvSettingsAction } from '@/app/(dashboard)/admin/settings/actions';
import { setCourseAssessmentModeAction, setCourseInterviewRequiredAction } from '@/app/(dashboard)/courses/actions';

describe('server action role guards', () => {
  beforeEach(() => {
    vi.mocked(getServerSession).mockReset();
    vi.mocked(getRequiredSession).mockReset();
  });

  it('db-sync actions reject unauthenticated/unauthorized users', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    await expect(pushToSheetsAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
    await expect(pullFromSheetsAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
    await expect(runSyncJobAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
    await expect(migrateFromSheetsAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
    await expect(exportDbBackupAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
  });

  it('db-sync actions reject non-admin roles', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'i@x.com', role: 'instructor' } } as never);
    await expect(pushToSheetsAction()).resolves.toMatchObject({ success: false, error: 'Unauthorized' });
  });

  it('settings actions reject missing session/unauthorized role', async () => {
    vi.mocked(getRequiredSession).mockRejectedValue(new Error('Unauthorized'));
    await expect(getEnvSettingsAction()).resolves.toMatchObject({ success: false });
    await expect(saveEnvSettingsAction({})).resolves.toMatchObject({ success: false });
  });

  it('course assessment/interview requirement actions reject non-admin role', async () => {
    vi.mocked(getRequiredSession).mockResolvedValue({ user: { email: 'i@x.com', role: 'instructor' } } as never);
    await expect(setCourseAssessmentModeAction({ course: 'C', assessmentMode: 'exam' })).resolves.toMatchObject({ success: false });
    await expect(setCourseInterviewRequiredAction({ course: 'C', interviewRequired: true })).resolves.toMatchObject({ success: false });
  });
});
