import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  COURSE_PROFILE_LIMITS,
  emptyCourseProfile,
  MAX_FILES_PER_COURSE,
  normalizeModules,
  normalizeOutcomes,
  type CourseModule,
  type CourseProfile,
  type CourseResource,
} from "@/lib/courseProfile";

const STORE_DIR = path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(STORE_DIR, "course-profiles.json");
export const COURSE_UPLOADS_DIR = path.resolve(process.cwd(), "uploads", "courses");

type ProfileStoreMap = Record<string, CourseProfile>;

let writeChain: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn, fn);
  writeChain = next.catch(() => {});
  return next;
}

function normalizeKey(course: string): string {
  return course.trim().toLowerCase();
}

function clampText(value: string | undefined, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

function emptyNullProtoMap(): ProfileStoreMap {
  return Object.create(null) as ProfileStoreMap;
}

async function readStore(strict: boolean): Promise<ProfileStoreMap> {
  if (!fs.existsSync(STORE_PATH)) {
    return emptyNullProtoMap();
  }
  try {
    const raw = await fsp.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      if (strict) throw new Error("Invalid course-profiles store format.");
      return emptyNullProtoMap();
    }
    const out = emptyNullProtoMap();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === "object") {
        out[k] = v as CourseProfile;
      }
    }
    return out;
  } catch (err) {
    if (strict) {
      throw new Error(
        `Failed to read course profiles store safely: ${err instanceof Error ? err.message : "unknown error"}`,
      );
    }
    return emptyNullProtoMap();
  }
}

async function writeStore(map: ProfileStoreMap): Promise<void> {
  await fsp.mkdir(STORE_DIR, { recursive: true });
  const tmp = `${STORE_PATH}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  const plain: Record<string, CourseProfile> = {};
  for (const key of Object.keys(map)) {
    if (Object.hasOwn(map, key)) {
      plain[key] = map[key];
    }
  }
  try {
    await fsp.writeFile(tmp, JSON.stringify(plain, null, 2), "utf8");
    await fsp.rename(tmp, STORE_PATH);
  } catch (err) {
    try {
      if (fs.existsSync(tmp)) await fsp.unlink(tmp);
    } catch {
      // Ignore temp cleanup failures
    }
    throw err;
  }
}

export async function getAllCourseProfiles(): Promise<CourseProfile[]> {
  const map = await readStore(false);
  return Object.keys(map).map((k) => map[k]);
}

export async function getCourseProfile(
  course: string,
  fallbackDisplayName?: string,
): Promise<CourseProfile> {
  const map = await readStore(false);
  const key = normalizeKey(course);
  if (key && Object.hasOwn(map, key)) {
    const existing = map[key];
    return {
      ...emptyCourseProfile(course, fallbackDisplayName),
      ...existing,
      outcomes: normalizeOutcomes(existing.outcomes),
      modules: normalizeModules(existing.modules),
      resources: Array.isArray(existing.resources) ? existing.resources : [],
    };
  }
  return emptyCourseProfile(course, fallbackDisplayName);
}

export async function findCourseOwningFileToken(token: string): Promise<CourseProfile | null> {
  const safeToken = path.basename(token);
  const map = await readStore(false);
  for (const key of Object.keys(map)) {
    const profile = map[key];
    if (
      Array.isArray(profile?.resources) &&
      profile.resources.some((r) => r.kind === "file" && r.token === safeToken)
    ) {
      return profile;
    }
  }
  return null;
}

export async function saveCourseProfile(input: {
  course: string;
  displayName?: string;
  category?: string;
  durationHours?: string;
  description?: string;
  syllabus?: string;
  notes?: string;
  outcomes?: string[];
  modules?: CourseModule[];
  updatedBy: string;
}): Promise<CourseProfile> {
  const course = clampText(input.course, COURSE_PROFILE_LIMITS.course);
  if (!course) {
    throw new Error("Course name is required.");
  }
  const key = normalizeKey(course);

  return withWriteLock(async () => {
    const map = await readStore(true);
    const prev = Object.hasOwn(map, key) ? map[key] : emptyCourseProfile(course);
    const next: CourseProfile = {
      ...prev,
      course,
      displayName:
        clampText(input.displayName ?? prev.displayName, COURSE_PROFILE_LIMITS.displayName) ||
        course,
      category: clampText(input.category ?? prev.category, COURSE_PROFILE_LIMITS.category),
      durationHours: clampText(
        input.durationHours ?? prev.durationHours,
        COURSE_PROFILE_LIMITS.durationHours,
      ),
      description: clampText(
        input.description ?? prev.description,
        COURSE_PROFILE_LIMITS.description,
      ),
      syllabus: clampText(input.syllabus ?? prev.syllabus, COURSE_PROFILE_LIMITS.syllabus),
      notes: clampText(input.notes ?? prev.notes, COURSE_PROFILE_LIMITS.notes),
      outcomes: input.outcomes !== undefined ? normalizeOutcomes(input.outcomes) : normalizeOutcomes(prev.outcomes),
      modules: input.modules !== undefined ? normalizeModules(input.modules) : normalizeModules(prev.modules),
      resources: Array.isArray(prev.resources) ? prev.resources : [],
      updatedAt: new Date().toISOString(),
      updatedBy: input.updatedBy,
    };
    map[key] = next;
    await writeStore(map);
    return next;
  });
}

export async function addCourseResource(
  course: string,
  resource: CourseResource,
  updatedBy: string,
): Promise<CourseProfile> {
  const cleanCourse = clampText(course, COURSE_PROFILE_LIMITS.course);
  if (!cleanCourse) {
    throw new Error("Course name is required.");
  }
  const key = normalizeKey(cleanCourse);

  return withWriteLock(async () => {
    const map = await readStore(true);
    const prev = Object.hasOwn(map, key) ? map[key] : emptyCourseProfile(cleanCourse);
    const prevResources = Array.isArray(prev.resources) ? prev.resources : [];
    if (prevResources.length >= MAX_FILES_PER_COURSE) {
      throw new Error(`Maximum of ${MAX_FILES_PER_COURSE} resources per course reached.`);
    }
    const next: CourseProfile = {
      ...prev,
      course: prev.course || cleanCourse,
      resources: [resource, ...prevResources],
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    map[key] = next;
    await writeStore(map);
    return next;
  });
}

export async function removeCourseResource(
  course: string,
  resourceId: string,
  updatedBy: string,
): Promise<{ profile: CourseProfile; removed?: CourseResource }> {
  const cleanCourse = clampText(course, COURSE_PROFILE_LIMITS.course);
  const key = normalizeKey(cleanCourse);

  return withWriteLock(async () => {
    const map = await readStore(true);
    if (!key || !Object.hasOwn(map, key)) {
      return { profile: emptyCourseProfile(cleanCourse) };
    }
    const prev = map[key];
    const list = Array.isArray(prev.resources) ? prev.resources : [];
    const removed = list.find((r) => r.id === resourceId);
    if (!removed) {
      return { profile: prev };
    }

    const next: CourseProfile = {
      ...prev,
      resources: list.filter((r) => r.id !== resourceId),
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    map[key] = next;
    await writeStore(map);

    if (removed.kind === "file" && removed.token) {
      const safeFile = path.join(COURSE_UPLOADS_DIR, path.basename(removed.token));
      try {
        if (fs.existsSync(safeFile)) await fsp.unlink(safeFile);
      } catch {
        // Ignore cleanup errors
      }
    }

    return { profile: next, removed };
  });
}
