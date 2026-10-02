"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient, readRegistrationHeaders, readMainRegistrationSheet, getColumnLetter, invalidateTabCache } from "@/lib/googleSheets";
import { CANONICAL_FACULTIES, CANONICAL_UNIVERSITIES } from "@/lib/canonicalNames";
import Groq from "groq-sdk";
import { revalidatePath } from "next/cache";

// Groq's recommended production replacements for the retired Llama 3 line
// (llama3-70b-8192, llama-3.3-70b-versatile were shut down Aug 2026).
const CLEAN_MODEL_IDS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] as const;
type CleanModel = (typeof CLEAN_MODEL_IDS)[number];

// Free-tier pacing: small batches, sequential, with breathing room between calls.
const CLEAN_CHUNK_SIZE = 20;
const CHUNK_DELAY_MS = 10_000;
const RETRY_WAIT_MS = 25_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ChunkModel = {
  cleanChunk(inputJson: string): Promise<string>;
};

function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: unknown })?.status;
  return (
    status === 429 ||
    /429|too many requests|quota|resource.?exhausted|rate.?limit/i.test(message)
  );
}

/** Google usually embeds its requested wait (e.g. retryDelay "25s"); else 25s. */
function retryDelayMs(error: unknown): number {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/retry\s*(?:delay\s*)?(?:in\s*)?["']?(\d+(?:\.\d+)?)\s*s/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0 && secs <= 300) return Math.ceil(secs * 1000);
  }
  return RETRY_WAIT_MS;
}

async function generateChunkText(model: ChunkModel, inputJson: string): Promise<string> {
  return model.cleanChunk(inputJson);
}

export type CleanOptions = {
  model: string;
  temperature: number;
  strict: boolean;
  extraInstructions: string;
  column: "University" | "Faculty";
};

export async function getRawDataValues() {
  await getRequiredSession();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID is missing.");

  const rows = await readMainRegistrationSheet(spreadsheetId);
  if (rows.length < 2) return { universities: [], faculties: [] };

  const headers = (await readRegistrationHeaders(spreadsheetId)).map(h => String(h).trim().toLowerCase());
  const uniIdx = headers.findIndex(h => h === "university" || h.includes("جامعة"));
  const facIdx = headers.findIndex(h => h === "faculty" || h.includes("كلية"));

  const universities = new Set<string>();
  const faculties = new Set<string>();

  // readMainRegistrationSheet excludes the header row; row j maps to sheet row j+2
  rows.forEach((row) => {
    if (uniIdx !== -1) {
      const uni = (row[uniIdx] || "").trim();
      if (uni) universities.add(uni);
    }
    if (facIdx !== -1) {
      const fac = (row[facIdx] || "").trim();
      if (fac) faculties.add(fac);
    }
  });

  return {
    universities: Array.from(universities),
    faculties: Array.from(faculties),
  };
}

export async function cleanWithAI(rawStrings: string[], opts: CleanOptions) {
  await getRequiredSession();
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set.");

  const modelId: CleanModel = (CLEAN_MODEL_IDS as readonly string[]).includes(opts.model)
    ? (opts.model as CleanModel)
    : "openai/gpt-oss-120b";
  const temperature = Math.min(1, Math.max(0, Number(opts.temperature) || 0));
  const extra = opts.extraInstructions.trim().slice(0, 2000);
  const anchors = opts.column === "University" ? CANONICAL_UNIVERSITIES : CANONICAL_FACULTIES;

  const groq = new Groq({ apiKey });

  const systemPrompt = `You are a precise data cleaner for Egyptian ${opts.column === "University" ? "universities" : "faculties"} collected from applicant forms.
I will give you a list of raw messy strings. Standardize them by:
1. Fixing typos and grouping obvious duplicates.
2. Title Case, formal and uniform.
3. Translating Arabic to English (e.g., "اداب" -> "Arts", "حاسبات ومعلومات" -> "Computer and Informatics", "جامعة القاهرة" -> "Cairo University").
4. CRITICAL: never merge distinct institutions. "Cairo University" and "Cairo Higher Institute" stay separate. Acronyms like "MTIS" stay as-is. When in doubt, return the input UNCHANGED.
5. ${opts.strict
    ? "Map ONLY to the canonical list below when the input clearly refers to one of them; otherwise return the input UNCHANGED. Do not invent new canonical names."
    : "Prefer the canonical list below; only propose a new canonical name when nothing on the list fits."}

CANONICAL NAMES:
${anchors.map((a) => `- ${a}`).join("\n")}
${extra ? `\nADDITIONAL OPERATOR RULES (take precedence over the above):\n${extra}\n` : ""}
Return ONLY a raw, valid JSON object mapping the EXACT original string to the standardized string. Every key must be one of the input strings, word for word. Do not include markdown formatting, backticks, or explanatory text. Just the JSON.
Example: {"Computer science": "Computer Science", "اداب": "Arts"}`;

  const model: ChunkModel = {
    cleanChunk: async (inputJson: string) => {
      const completion = await groq.chat.completions.create({
        model: modelId,
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Input strings:\n${inputJson}` },
        ],
      });
      return completion.choices[0]?.message?.content ?? "";
    },
  };

  // Sanity filter: keep only entries keyed by an exact input string with a
  // non-empty string value. Anything else is model drift — drop it.
  const inputSet = new Set(rawStrings);
  const merged: Record<string, string> = {};
  const chunks: string[][] = [];
  for (let i = 0; i < rawStrings.length; i += CLEAN_CHUNK_SIZE) {
    chunks.push(rawStrings.slice(i, i + CLEAN_CHUNK_SIZE));
  }

  try {
    for (let c = 0; c < chunks.length; c++) {
      const inputJson = JSON.stringify(chunks[c]);
      let rawText: string;
      try {
        rawText = await generateChunkText(model, inputJson);
      } catch (error: unknown) {
        if (!isRateLimitError(error)) throw error;
        // One retry after the API's requested wait (default 25s).
        console.warn(
          `AI Cleaner rate-limited on chunk ${c + 1}/${chunks.length}; retrying after backoff.`,
        );
        await sleep(retryDelayMs(error));
        rawText = await generateChunkText(model, inputJson);
      }

      const cleanJsonText = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleanJsonText) as Record<string, unknown>;
      for (const [key, value] of Object.entries(parsed)) {
        if (inputSet.has(key) && typeof value === "string" && value.trim() !== "") {
          merged[key] = value;
        }
      }

      // Pace chunks for the free-tier RPM limit (no wait after the last one).
      if (c < chunks.length - 1) {
        await sleep(CHUNK_DELAY_MS);
      }
    }
    return { success: true, data: merged };
  } catch (error: unknown) {
    console.error("AI Cleaner Failed:", error);
    return { success: false, error: error instanceof Error ? error.message : "An unknown AI error occurred." };
  }
}

export async function applyCleanMappingAction(column: "University" | "Faculty", mapping: Record<string, string>) {
  await getRequiredSession();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) return { success: false, error: "MAIN_SPREADSHEET_ID is missing." };

  const sheets = await getAuthClient();
  const headers = (await readRegistrationHeaders(spreadsheetId)).map(h => String(h).trim().toLowerCase());
  const uniIdx = headers.findIndex(h => h === "university" || h.includes("جامعة"));
  const facIdx = headers.findIndex(h => h === "faculty" || h.includes("كلية"));

  const colIndex = column === "University" ? uniIdx : facIdx;
  if (colIndex === -1) return { success: false, error: "Column not found in headers" };

  const colLetter = getColumnLetter(colIndex);
  const rows = await readMainRegistrationSheet(spreadsheetId);
  const dataToUpdate: { range: string; values: string[][] }[] = [];

  // readMainRegistrationSheet excludes the header row; row j maps to sheet row j+2
  rows.forEach((row, idx) => {
    const val = (row[colIndex] || "").trim();
    if (val && mapping[val] && mapping[val] !== val) {
      dataToUpdate.push({
        range: `'Form_Responses_1'!${colLetter}${idx + 2}`,
        values: [[mapping[val]]],
      });
    }
  });

  if (dataToUpdate.length > 0) {
    try {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: "USER_ENTERED",
          data: dataToUpdate,
        },
      });
      revalidatePath("/(dashboard)/ai-cleaner");
      revalidatePath("/(dashboard)/data-manager");
      invalidateTabCache("Form_Responses_1");
      return { success: true, updatedCount: dataToUpdate.length };
    } catch (error: unknown) {
      console.error("Batch update error:", error);
      return { success: false, error: "Failed to apply mapping to Google Sheets." };
    }
  }

  return { success: true, updatedCount: 0 };
}
