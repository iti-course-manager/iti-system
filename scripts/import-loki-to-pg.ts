import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnv(path.join(process.cwd(), '.env.local'));
loadEnv(path.join(process.cwd(), '.env'));

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL missing');
const sql = postgres(url, { max: 5, idle_timeout: 10, connect_timeout: 10 });

function keyFor(collection: string, doc: Record<string, unknown>): string {
  const s = (v: unknown) => String(v ?? '').trim();
  const lower = (v: unknown) => s(v).toLowerCase();
  switch (collection) {
    case 'users': return lower(doc.email);
    case 'interview_assignments': return s(doc.id);
    case 'round_settings': return s(doc.round);
    case 'finalized_rounds': return s(doc.round);
    case 'activity_log': return s(doc.id) || [doc.at, doc.actor, doc.action, doc.round, doc.detail].map(s).join('|');
    case 'course_configs': return s(doc.course);
    case 'announcements': return s(doc.id);
    case 'announcement_reads': return s(doc.id) || `${lower(doc.announcementId)}:${lower(doc.email)}`;
    case 'chat_channels': return s(doc.id);
    case 'chat_messages': return s(doc.id);
    case 'chat_reads': return s(doc.id) || `${s(doc.channelId)}:${lower(doc.email)}`;
    case 'chat_channel_members': return s(doc.id) || `${s(doc.channelId)}:${lower(doc.email)}`;
    case 'chat_reactions': return s(doc.id);
    case 'notifications':
    case 'notification_feed': return s(doc.id);
    case 'notification_prefs': return lower(doc.userEmail);
    case 'notification_logs': return s(doc.id) || s(doc.dedupeKey);
    case 'certificates': return s(doc.certificateId) || s(doc.id);
    case 'exam_attempts': return s(doc.attemptId) || s(doc.id);
    case 'exam_runtimes': return s(doc.attemptId) || s(doc.id);
    case 'course_quizzes': return s(doc.course);
    case 'quiz_definitions': return s(doc.quizId) || s(doc.id);
    case 'quiz_sections': return s(doc.sectionId) || s(doc.id);
    case 'quiz_questions': return s(doc.questionId) || s(doc.id);
    case 'quiz_variants': return s(doc.variantId) || s(doc.id);
    case 'exam_appeals': return s(doc.id);
    case 'manual_tasks': return s(doc.id);
    case 'sync_tab_state': return s(doc.tabName) || s(doc.id);
    case 'sync_metadata': return s(doc.key) || s(doc.id);
    case 'role_definitions': return lower(doc.code) || s(doc.id);
    case 'mobile_tokens': return s(doc.id);
    case 'sheet_cache': return s(doc.tabName) || s(doc.id);
    case 'rate_limits': return s(doc.key) || s(doc.id);
    case 'site_settings': return s(doc.key) || s(doc.id) || 'site';
    case 'applicants': return s(doc.rowNumber) || s(doc.id) || s(doc.email) || [doc.email, doc.round, doc.course].map(lower).join('|');
    case 'enrollments': return s(doc.id) || [doc.email, doc.round].map(lower).join('|');
    default: return s(doc.id) || s(doc.key) || s(doc.email) || s(doc._id) || '';
  }
}

function sanitizeKey(raw: string): string {
  if (!raw.includes('\x00')) return raw;
  const idx = raw.indexOf('\x00');
  return `${encodeURIComponent(raw.slice(0, idx))}::${raw.slice(idx + 1).replace(/\x00/g, '_')}`;
}

function cleanDoc(doc: Record<string, unknown>) {
  const out = { ...doc };
  delete out.$loki;
  delete out.meta;
  if (typeof out.id === 'string' && out.id.includes('\x00')) {
    out.id = sanitizeKey(out.id);
  }
  return out;
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/iti.db.json'), 'utf8')) as {
    collections?: Array<{ name?: string; data?: Record<string, unknown>[] }>;
  };
  const collections = raw.collections || [];
  let total = 0;
  for (const col of collections) {
    const name = String(col.name || '');
    const rows = Array.isArray(col.data) ? col.data : [];
    let n = 0;
    for (const row of rows) {
      if (name === 'mobile_tokens') {
        const id = String(row.id || '').trim();
        const email = String(row.email || '').trim().toLowerCase();
        const tokenHash = String(row.tokenHash || '').trim();
        if (!id || !email || !tokenHash) continue;
        await sql`INSERT INTO mobile_tokens (id, email, role, token_hash, label, created_at, expires_at, revoked_at, last_used_at)
          VALUES (
            ${id},
            ${email},
            ${String(row.role || '')},
            ${tokenHash},
            ${String(row.label || 'mobile')},
            ${row.createdAt ? new Date(String(row.createdAt)) : new Date()},
            ${row.expiresAt ? new Date(String(row.expiresAt)) : new Date()},
            ${row.revokedAt ? new Date(String(row.revokedAt)) : null},
            ${row.lastUsedAt ? new Date(String(row.lastUsedAt)) : null}
          )
          ON CONFLICT (id) DO UPDATE SET
            revoked_at = EXCLUDED.revoked_at,
            last_used_at = EXCLUDED.last_used_at`;
        n++;
        total++;
        continue;
      }
      const key = sanitizeKey(keyFor(name, row));
      if (!key) continue;
      const doc = cleanDoc(row);
      await sql`INSERT INTO collection_documents (collection, key, data, updated_at)
        VALUES (${name}, ${key}, ${sql.json(doc as never)}::jsonb, now())
        ON CONFLICT (collection, key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
      n++;
      total++;
    }
    console.log(`${name}: ${n}/${rows.length}`);
  }
  const profilesPath = path.join(process.cwd(), 'data/course-profiles.json');
  if (fs.existsSync(profilesPath)) {
    const rawProfiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8')) as Record<string, Record<string, unknown>>;
    let pCount = 0;
    for (const [k, p] of Object.entries(rawProfiles)) {
      const course = String(p?.course || k).trim();
      if (!course) continue;
      await sql`INSERT INTO course_profiles (course, display_name, category, duration_hours, description, syllabus, notes, outcomes, modules, resources, updated_at, updated_by)
        VALUES (
          ${course.toLowerCase()},
          ${String(p.displayName || course)},
          ${String(p.category || '')},
          ${String(p.durationHours || '')},
          ${String(p.description || '')},
          ${String(p.syllabus || '')},
          ${String(p.notes || '')},
          ${sql.json((Array.isArray(p.outcomes) ? p.outcomes : []) as never)}::jsonb,
          ${sql.json((Array.isArray(p.modules) ? p.modules : []) as never)}::jsonb,
          ${sql.json((Array.isArray(p.resources) ? p.resources : []) as never)}::jsonb,
          ${p.updatedAt ? new Date(String(p.updatedAt)) : new Date()},
          ${String(p.updatedBy || '')}
        )
        ON CONFLICT (course) DO UPDATE SET
          display_name = EXCLUDED.display_name,
          category = EXCLUDED.category,
          duration_hours = EXCLUDED.duration_hours,
          description = EXCLUDED.description,
          syllabus = EXCLUDED.syllabus,
          notes = EXCLUDED.notes,
          outcomes = EXCLUDED.outcomes,
          modules = EXCLUDED.modules,
          resources = EXCLUDED.resources,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by`;
      pCount++;
      total++;
    }
    console.log(`course_profiles: ${pCount}`);
  }
  console.log(`TOTAL=${total}`);
  await sql.end({ timeout: 5 });
}

main().catch(async (e) => {
  console.error(e);
  try { await sql.end({ timeout: 1 }); } catch {}
  process.exit(1);
});
