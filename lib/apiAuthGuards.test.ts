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

import { getServerSession } from 'next-auth';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { GET as queueSummaryGet } from '@/app/api/queue-summary/route';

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
});
