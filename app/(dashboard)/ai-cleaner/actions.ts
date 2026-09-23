"use server";

import { getRequiredSession } from "@/lib/session";
import { getAuthClient } from "@/lib/googleSheets";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { revalidatePath } from "next/cache";

export async function getRawDataValues() {
  await getRequiredSession();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID is missing.");
  
  const sheets = await getAuthClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'Form_Responses_1'!A:Z`,
  });
  const rows = (response.data.values as string[][]) || [];
  
  if (rows.length < 2) return { universities: [], faculties: [] };

  const headers = rows[0].map(h => h.trim().toLowerCase());
  const uniIdx = headers.findIndex(h => h === "university" || h.includes("جامعة"));
  const facIdx = headers.findIndex(h => h === "faculty" || h.includes("كلية"));

  const universities = new Set<string>();
  const faculties = new Set<string>();

  rows.slice(1).forEach((row) => {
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

export async function cleanWithAI(rawStrings: string[]) {
  await getRequiredSession();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");
  
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ 
    model: "gemini-2.5-flash", 
    generationConfig: { responseMimeType: "application/json" } 
  });

  const prompt = `You are an expert data cleaner for Egyptian universities and faculties.
I will give you a list of raw messy strings.
Standardize them by:
1. Grouping duplicates and fixing typos.
2. Fixing capitalization (e.g., Title Case).
3. Translating Arabic to English (e.g., "اداب" -> "Arts", "حاسبات ومعلومات" -> "Computer Science", "جامعة القاهرة" -> "Cairo University").
4. Making it formal and uniform.

Return ONLY a raw, valid JSON object mapping the EXACT original string to the new standardized string. Do not include any markdown formatting, backticks, or explanatory text. Just the JSON.
Example: {"Computer science": "Computer Science", "اداب": "Arts"}

Input strings:
${JSON.stringify(rawStrings)}`;

  try {
    const result = await model.generateContent(prompt);
    let rawText = result.response.text();
    const cleanJsonText = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
    const parsedData = JSON.parse(cleanJsonText) as Record<string, string>;
    return { success: true, data: parsedData };
  } catch (error: unknown) {
    console.error("AI Cleaner Failed:", error);
    return { success: false, error: error instanceof Error ? error.message : "An unknown AI error occurred." };
  }
}

export async function applyCleanMappingAction(column: "University" | "Faculty", mapping: Record<string, string>) {
  await getRequiredSession();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID is missing.");

  const sheets = await getAuthClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'Form_Responses_1'!A:Z`,
  });
  const rows = (response.data.values as string[][]) || [];
  if (rows.length < 2) return { success: true, updatedCount: 0 };

  const headers = rows[0].map(h => h.trim().toLowerCase());
  const uniIdx = headers.findIndex(h => h === "university" || h.includes("جامعة"));
  const facIdx = headers.findIndex(h => h === "faculty" || h.includes("كلية"));
  
  const colIndex = column === "University" ? uniIdx : facIdx;
  if (colIndex === -1) return { success: false, error: "Column not found in headers" };
  
  const colLetter = String.fromCharCode(65 + colIndex); // Assumes index < 26
  const dataToUpdate: { range: string; values: string[][] }[] = [];

  rows.slice(1).forEach((row, idx) => {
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
      return { success: true, updatedCount: dataToUpdate.length };
    } catch (error: unknown) {
      console.error("Batch update error:", error);
      throw new Error("Failed to apply mapping to Google Sheets.");
    }
  }

  return { success: true, updatedCount: 0 };
}
