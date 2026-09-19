"use server";

import { writeToCourseSheet } from "@/lib/googleSheets";

import type { StudentGrade } from "./grades-client";

export async function finalizeCourseSync(students: StudentGrade[]) {
  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  if (!rosterSheetId) {
    return { success: false, error: "COURSE_ROSTER_SHEET_ID missing" };
  }

  try {
    // In a production setup we might update a specific range for all these students
    // e.g., mapping exactly which column is Project Grade, Exam, Bonus, Total.
    // For this simulation we will invoke writeToCourseSheet iteratively for each student,
    // or ideally in batch. We'll use writeToCourseSheet for each as requested by architecture.
    
    for (const student of students) {
      // Fake column range mapping for the merged values
      const range = `Sheet1!G${student.rowNumber}:J${student.rowNumber}`;
      
      const values = [[
        student.projectGrade, 
        student.examGrade, 
        student.bonus, 
        student.totalScore
      ]];
      
      await writeToCourseSheet(rosterSheetId, range, values);
    }
    
    return { success: true };
  } catch (error) {
    console.error("Finalize Sync error:", error);
    return { success: false, error: "Failed to finalize sync" };
  }
}
