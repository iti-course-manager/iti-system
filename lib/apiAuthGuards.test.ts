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

import { getServerSession } from 'next-auth';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { GET as queueSummaryGet } from '@/app/api/queue-summary/route';
import { GET as sheetsJobsGet } from '@/app/api/sheets-jobs/route';
import { GET as unreadCountsGet } from '@/app/api/unread-counts/route';

describe('API auth guards', () => {
  beforeEach(() => {
    vi.mocked(getServerSession).mockReset();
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
});
