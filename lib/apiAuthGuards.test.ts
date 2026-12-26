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

import { getServerSession } from 'next-auth';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { GET as queueSummaryGet } from '@/app/api/queue-summary/route';
import { GET as sheetsJobsGet } from '@/app/api/sheets-jobs/route';
import { GET as unreadCountsGet } from '@/app/api/unread-counts/route';
import { GET as searchGet } from '@/app/api/search/route';
import { GET as streamGet } from '@/app/api/stream/route';
import { GET as cronSyncGet } from '@/app/api/cron/sync/route';

describe('API auth guards', () => {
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
});
