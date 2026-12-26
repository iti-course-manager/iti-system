import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/notificationFeedStore', () => ({
  listNotificationsForUser: vi.fn(async () => [{ id: 'n1' }]),
  getUnreadNotificationCount: vi.fn(async () => 1),
}));
vi.mock('@/lib/sheetsWriteQueue', () => ({
  summarizeJobs: vi.fn(() => ({ total: 0, failed: 0 })),
  getJob: vi.fn(() => null),
  getQueueSummary: vi.fn(() => ({ total: 0, failed: 0 })),
}));
vi.mock('@/lib/announcementStore', () => ({ getUnreadAnnouncementCount: vi.fn(async () => 0) }));
vi.mock('@/lib/chatStore', () => ({ getUnreadChatCount: vi.fn(async () => 0) }));
vi.mock('@/lib/googleSheets', () => ({
  getMainSheetTabs: vi.fn(async () => []),
  readMainRegistrationSheet: vi.fn(async () => []),
  readRegistrationHeaders: vi.fn(async () => []),
  filterRoundTabs: vi.fn(() => []),
}));
vi.mock('@/lib/finalizedRounds', () => ({ getFinalizedRounds: vi.fn(async () => []) }));
vi.mock('@/lib/emitter', () => ({ emitter: { subscribe: vi.fn(() => () => {}) } }));
vi.mock('@/lib/db/migrate', () => ({ syncAllFromDbToSheets: vi.fn(async () => ({})) }));
vi.mock('@/lib/db', () => ({ getCollection: vi.fn(async () => ({ find: () => [] })) }));
vi.mock('@/lib/users', () => ({ getSystemUsers: vi.fn(async () => []) }));
vi.mock('@/lib/avatars', () => ({
  AVATAR_MAX_BYTES: 2 * 1024 * 1024,
  removeAvatar: vi.fn(async () => ({ success: true })),
  saveAvatarUpload: vi.fn(async () => ({ success: true, token: 't' })),
  contentTypeForToken: vi.fn(() => 'image/jpeg'),
  isAvatarToken: vi.fn(() => true),
  readAvatarFile: vi.fn(async () => null),
}));
vi.mock('@/lib/activityLogStore', () => ({ logActivity: vi.fn(async () => {}) }));
vi.mock('@/lib/courseProfile', () => ({
  ALLOWED_COURSE_FILE_EXT_SET: new Set(['.pdf']),
  COURSE_PROFILE_LIMITS: { course: 200 },
  matchesMagicBytes: vi.fn(() => true),
  MAX_COURSE_FILE_BYTES: 15 * 1024 * 1024,
  sanitizeUploadDisplayName: vi.fn((s: string) => s),
  instructorCanAccessCourse: vi.fn(() => false),
}));
vi.mock('@/lib/courseProfileStore', () => ({
  addCourseResource: vi.fn(async () => ({})),
  removeCourseResource: vi.fn(async () => ({ profile: {} })),
  COURSE_UPLOADS_DIR: '/tmp/uploads',
  findCourseOwningFileToken: vi.fn(async () => null),
}));
vi.mock('@/lib/interviewAssignments', () => ({
  getAssignmentsForInstructor: vi.fn(() => []),
  getInterviewAssignments: vi.fn(async () => []),
}));
vi.mock('@/lib/normalizeCourse', () => ({ normalizeCourseName: vi.fn((s: string) => s) }));

import { getServerSession } from 'next-auth';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { GET as queueSummaryGet } from '@/app/api/queue-summary/route';
import { GET as sheetsJobsGet } from '@/app/api/sheets-jobs/route';
import { GET as unreadCountsGet } from '@/app/api/unread-counts/route';
import { GET as searchGet } from '@/app/api/search/route';
import { GET as streamGet } from '@/app/api/stream/route';
import { GET as cronSyncGet } from '@/app/api/cron/sync/route';
import { POST as avatarPost } from '@/app/api/avatar/route';
import { GET as avatarTokenGet } from '@/app/api/avatar/[token]/route';
import { POST as courseFilesPost, DELETE as courseFilesDelete } from '@/app/api/course-files/route';
import { GET as courseFileTokenGet } from '@/app/api/course-files/[token]/route';

describe('API auth/role guards', () => {
  beforeEach(() => {
    vi.mocked(getServerSession).mockReset();
    delete process.env.CRON_SECRET;
  });

  it('GET /api/notifications returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const res = await notificationsGet();
    expect(res.status).toBe(401);
  });

  it('GET /api/notifications returns data when authenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'a@b.com' } } as never);
    const res = await notificationsGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.unread).toBe(1);
  });

  it('GET /api/queue-summary returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/queue-summary');
    const res = await queueSummaryGet(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/sheets-jobs returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/sheets-jobs?jobId=1');
    const res = await sheetsJobsGet(req as never);
    expect(res.status).toBe(401);
  });

  it('GET /api/unread-counts returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/unread-counts', { headers: { accept: 'application/json' } });
    const res = await unreadCountsGet(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/search returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/search?q=test');
    const res = await searchGet(req as never);
    expect(res.status).toBe(401);
  });

  it('GET /api/stream returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/stream');
    const res = await streamGet(req as never);
    expect(res.status).toBe(401);
  });

  it('GET /api/cron/sync returns 401 without secret', async () => {
    process.env.CRON_SECRET = 'expected';
    const req = new Request('http://localhost/api/cron/sync');
    const res = await cronSyncGet(req);
    expect(res.status).toBe(401);
  });

  it('POST /api/avatar returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/avatar', { method: 'POST' });
    const res = await avatarPost(req);
    expect(res.status).toBe(401);
  });

  it('POST /api/avatar returns 403 when non-system_admin edits another user', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'me@x.com', role: 'admin' } } as never);
    const form = new FormData();
    form.set('email', 'other@x.com');
    const req = new Request('http://localhost/api/avatar', { method: 'POST', body: form });
    const res = await avatarPost(req);
    expect(res.status).toBe(403);
  });

  it('GET /api/avatar/[token] returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/avatar/abc.jpg');
    const res = await avatarTokenGet(req, { params: Promise.resolve({ token: 'abc.jpg' }) });
    expect(res.status).toBe(401);
  });

  it('POST /api/course-files returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/course-files', { method: 'POST' });
    const res = await courseFilesPost(req);
    expect(res.status).toBe(401);
  });

  it('POST /api/course-files returns 403 for non-admin roles', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'i@x.com', role: 'instructor' } } as never);
    const req = new Request('http://localhost/api/course-files', { method: 'POST' });
    const res = await courseFilesPost(req);
    expect(res.status).toBe(403);
  });

  it('DELETE /api/course-files returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/course-files', { method: 'DELETE' });
    const res = await courseFilesDelete(req);
    expect(res.status).toBe(401);
  });

  it('DELETE /api/course-files returns 403 for non-admin roles', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'c@x.com', role: 'coordinator' } } as never);
    const req = new Request('http://localhost/api/course-files', { method: 'DELETE' });
    const res = await courseFilesDelete(req);
    expect(res.status).toBe(403);
  });

  it('GET /api/course-files/[token] returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null as never);
    const req = new Request('http://localhost/api/course-files/tok.pdf');
    const res = await courseFileTokenGet(req, { params: Promise.resolve({ token: 'a'.repeat(32) + '.pdf' }) });
    expect(res.status).toBe(401);
  });

  it('GET /api/course-files/[token] returns 403 for disallowed role', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: 'c@x.com', role: 'coordinator' } } as never);
    const req = new Request('http://localhost/api/course-files/tok.pdf');
    const res = await courseFileTokenGet(req, { params: Promise.resolve({ token: 'a'.repeat(32) + '.pdf' }) });
    expect(res.status).toBe(403);
  });
});
