import { google, sheets_v4, Auth } from "googleapis";
import { unstable_cache } from "next/cache";
import { cache } from "react";

let cachedSheetsClient: sheets_v4.Sheets | null = null;
let cachedAuth: Auth.GoogleAuth | null = null;

/**
 * Authenticates and returns the Google Sheets API client.
 */
export async function getAuthClient() {
  if (cachedSheetsClient) return cachedSheetsClient;

  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
  // Handle newline characters in the private key from env variables
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    throw new Error("Missing Google credentials (GOOGLE_CLIENT_EMAIL or GOOGLE_PRIVATE_KEY) in environment variables.");
  }

  cachedAuth = new google.auth.GoogleAuth({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey,
    },
    // We request Drive scope as well to allow sharing the newly created spreadsheet
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive",
    ],
  });

  cachedSheetsClient = google.sheets({ version: "v4", auth: cachedAuth });
  return cachedSheetsClient;
}

/**
 * Reads data from the Main Registration Sheet.
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @returns 2D array of strings representing the rows
 */
export const readMainRegistrationSheet = unstable_cache(
  async (spreadsheetId: string): Promise<string[][]> => {
    try {
      const sheets = await getAuthClient();
      
      const tabTitle = 'Form_Responses_1'; // Hardcoded to avoid extra metadata API call
      
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${tabTitle}'!A2:ZZ`,
        valueRenderOption: "FORMATTED_VALUE"
      });
      const rows = (response.data.values as string[][]) || [];
      
      // Strip leading apostrophes
      return rows.map(row => 
        row.map(cell => {
          if (typeof cell === 'string' && cell.startsWith("'")) {
            return cell.substring(1);
          }
          return cell;
        })
      );
    } catch (error: unknown) {
      console.error("Sheets Fetch Error:", error);
      return [];
    }
  },
  ['main-registration-sheet'],
  { revalidate: 60 }
);

/**
 * Reads data from a specific Course Sheet (roster, attendance, grades).
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @param range The range to read (e.g., "Python Basics!A:Z")
 * @returns 2D array of strings representing the rows
 */
export async function readCourseSheet(spreadsheetId: string, range: string): Promise<string[][]> {
  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      valueRenderOption: "FORMATTED_VALUE", // To ensure strings stay as strings where possible
    });
    
    const rows = (response.data.values as string[][]) || [];
    
    // Strip leading apostrophes for Data Manager display
    return rows.map(row => 
      row.map(cell => {
        if (typeof cell === 'string' && cell.startsWith("'")) {
          return cell.substring(1);
        }
        return cell;
      })
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error reading from Course Sheet:", errorMessage);
    throw new Error("Failed to read Course Sheet. Check console for details.");
  }
}

/**
 * Reads data from the Project Grades Sheet.
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @param range The range to read (e.g., "ProjectGrades!A:C")
 * @returns 2D array of strings representing the rows
 */
export async function readProjectGradesSheet(spreadsheetId: string, range: string): Promise<string[][]> {
  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
    });
    return (response.data.values as string[][]) || [];
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error reading from Project Grades Sheet:", errorMessage);
    throw new Error("Failed to read Project Grades Sheet. Check console for details.");
  }
}

/**
 * Appends data to a specific Course Sheet (used for pushing new roster records).
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @param range The range to append (e.g., "Python Basics!A1:D1")
 * @param values 2D array of values to write
 */
export async function appendCourseSheet(spreadsheetId: string, range: string, values: (string | number | boolean)[][]) {
  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.append({
      spreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values },
    });
    return response.data;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error appending to Google Sheets:", errorMessage);
    throw new Error("Failed to append to Course Sheet. Check console for details.");
  }
}

/**
 * Updates an exact range in a Course Sheet (used for updating attendance or grades).
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @param range The exact range to update (e.g., "Python Basics!C2:C2")
 * @param values 2D array of values to write
 */
export async function writeToCourseSheet(spreadsheetId: string, range: string, values: (string | number | boolean)[][]) {
  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      requestBody: { values },
    });
    return response.data;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error writing/updating Google Sheets:", errorMessage);
    throw new Error("Failed to write to Course Sheet. Check console for details.");
  }
}

/**
 * Dynamically generates a new spreadsheet for a specific round and course,
 * and shares it with the Admin's primary email.
 * @param title The title of the new spreadsheet (e.g., "September - Python Basics")
 * @returns The ID of the newly created spreadsheet
 */
export async function createNewCourseSheet(title: string): Promise<string> {
  try {
    const sheets = await getAuthClient();
    
    // 1. Create the Spreadsheet
    const response = await sheets.spreadsheets.create({
      requestBody: {
        properties: {
          title,
        },
      },
    });

    const spreadsheetId = response.data.spreadsheetId;
    
    if (!spreadsheetId) {
      throw new Error("Spreadsheet ID was not returned by the API.");
    }

    // 2. Share the Spreadsheet with the Admin
    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail && cachedAuth) {
      const drive = google.drive({ version: "v3", auth: cachedAuth });
      await drive.permissions.create({
        fileId: spreadsheetId,
        requestBody: {
          type: "user",
          role: "writer", // Give admin edit access
          emailAddress: adminEmail,
        },
        // We do not need to send an email notification if we don't want to spam, but sending is fine
        sendNotificationEmail: false, 
      });
      console.log(`Successfully shared new sheet with ${adminEmail}`);
    } else {
      console.warn("ADMIN_EMAIL is not set in environment variables. The new sheet will not be shared and will only be accessible by the Service Account.");
    }

    return spreadsheetId;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error creating new Google Sheet:", errorMessage);
    throw new Error("Failed to create new Course Sheet. Check console for details.");
  }
}

/**
 * Allocates students to a specific round in the MAIN_SPREADSHEET_ID.
 */
export async function allocateToRound(roundName: string, studentData: (string | number | boolean)[][]) {
  try {
    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID is missing.");

    // Check if the tab exists
    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
    const tabs = spreadsheet.data.sheets || [];
    const tabExists = tabs.some(tab => tab.properties?.title === roundName);

    let isNewSheet = false;
    let newSheetId = 0;

    if (!tabExists) {
      isNewSheet = true;
      const response = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: roundName,
                  gridProperties: {
                    frozenRowCount: 1,
                  }
                },
              },
            },
          ],
        },
      });
      newSheetId = response.data.replies?.[0]?.addSheet?.properties?.sheetId || 0;
    }

    if (isNewSheet) {
      const mainTabTitle = tabs[0]?.properties?.title || 'Form_Responses_1';
      const headerRes = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${mainTabTitle}'!A1:ZZ1`
      });
      let baseHeaders = headerRes.data.values?.[0] || [];
      while (baseHeaders.length < 14) {
        baseHeaders.push("");
      }
      const finalHeaders = [
        ...baseHeaders.slice(0, 14),
        "Day 1", "Day 2", "Day 3", "Day 4", "Day 5",
        "Task 1", "Task 2", "Task 3",
        "Project Grade", "Quiz Grade", "Bonus Points"
      ];

      if (finalHeaders.length > 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'${roundName}'!A1`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [finalHeaders] }
        });

        if (newSheetId !== 0) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
              requests: [
                {
                  repeatCell: {
                    range: {
                      sheetId: newSheetId,
                      startRowIndex: 0,
                      endRowIndex: 1,
                    },
                    cell: {
                      userEnteredFormat: {
                        textFormat: { bold: true },
                        backgroundColor: { red: 0.9, green: 0.9, blue: 0.9 }
                      },
                    },
                    fields: "userEnteredFormat(textFormat,backgroundColor)",
                  },
                },
              ],
            },
          });
        }
      }
    }

    // Sanitize student data to prevent trailing columns (like Interview/Round) from bleeding into Day/Task cells
    const sanitizedStudentData = studentData.map(row => {
      const sanitizedRow = row.slice(0, 14);
      // Pad with empty strings if the original row was somehow shorter than 14 columns
      while (sanitizedRow.length < 14) {
        sanitizedRow.push("");
      }
      return sanitizedRow;
    });

    // Append the studentData to the specific round tab
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${roundName}'!A1`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: sanitizedStudentData },
    });

    return { success: true };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error allocating to round:", errorMessage);
    throw new Error("Failed to allocate to round. Check console for details.");
  }
}

/**
 * Gets all tab names from the Main Registration Sheet, excluding the main 'Form_Responses_1' tab.
 */
export const getMainSheetTabs = cache(async (): Promise<string[]> => {
  try {
    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) return [];

    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
    const tabs = spreadsheet.data.sheets || [];
    
    // We typically exclude the very first tab which is the Form Responses
    const firstTabTitle = tabs[0]?.properties?.title || "Form_Responses_1";
    
    return tabs
      .map(tab => tab.properties?.title || "")
      .filter(title => title && title !== firstTabTitle);
  } catch (error) {
    console.error("Error getting main sheet tabs:", error);
    return [];
  }
});

export async function getAllTabsWithIds(): Promise<{title: string, sheetId: number}[]> {
  try {
    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) return [];

    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
    const tabs = spreadsheet.data.sheets || [];
    
    return tabs.map(tab => ({
      title: tab.properties?.title || "",
      sheetId: tab.properties?.sheetId || 0
    })).filter(t => t.title);
  } catch (error) {
    console.error("Error getting all tabs with ids:", error);
    return [];
  }
}

export async function updateSheetRow(tabName: string, rowNumber: number, rowData: (string|number|boolean)[]) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");
  
  const processedRowData = rowData.map(val => {
    if (typeof val === 'string' && /^\d{10,}$/.test(val)) {
      return "'" + val;
    }
    return val;
  });

  const endCol = String.fromCharCode(65 + Math.max(0, processedRowData.length - 1));
  const range = `'${tabName}'!A${rowNumber}:${endCol}${rowNumber}`;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [processedRowData] },
  });
  return { success: true };
}

export async function deleteSheetRow(sheetId: number, startIndex: number) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "ROWS",
              startIndex: startIndex,
              endIndex: startIndex + 1,
            }
          }
        }
      ]
    }
  });
  return { success: true };
}

export async function addSheetRow(tabName: string, rowData: (string|number|boolean)[]) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  const processedRowData = rowData.map(val => {
    if (typeof val === 'string' && /^\d{10,}$/.test(val)) {
      return "'" + val;
    }
    return val;
  });

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${tabName}'!A1`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [processedRowData] },
  });
  return { success: true };
}
export async function updateInterviewStatuses(payload: { status: "Passed" | "Rejected", rowNumber: number }[]) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
  const tabTitle = spreadsheet.data.sheets?.[0]?.properties?.title || 'Form_Responses_1';

  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabTitle}'!A1:ZZ1`
  });
  const headers = headerRes.data.values?.[0] || [];
  let colIndex = headers.findIndex(h => String(h).toLowerCase().trim() === "interview");
  
  if (colIndex === -1) {
    colIndex = headers.length; 
    const colLetter = getColumnLetter(colIndex);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tabTitle}'!${colLetter}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Interview"]] }
    });
  }

  const colLetter = getColumnLetter(colIndex);

  const data = payload.map(p => ({
    range: `'${tabTitle}'!${colLetter}${p.rowNumber}`,
    values: [[p.status === "Passed" ? "Pass" : "Reject"]]
  }));

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data
    }
  });
}

export async function updateRoundStatuses(roundName: string, payload: { rowNumber: number }[]) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
  const tabTitle = spreadsheet.data.sheets?.[0]?.properties?.title || 'Form_Responses_1';

  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabTitle}'!A1:ZZ1`
  });
  const headers = headerRes.data.values?.[0] || [];
  let colIndex = headers.findIndex(h => String(h).toLowerCase().trim() === "round");
  
  if (colIndex === -1) {
    colIndex = headers.length; 
    const colLetter = getColumnLetter(colIndex);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tabTitle}'!${colLetter}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Round"]] }
    });
  }

  const colLetter = getColumnLetter(colIndex);

  const data = payload.map(p => ({
    range: `'${tabTitle}'!${colLetter}${p.rowNumber}`,
    values: [[roundName]]
  }));

  if (data.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "USER_ENTERED",
        data
      }
    });
  }
}

export function getColumnLetter(colIndex: number) {
  let temp, letter = '';
  while (colIndex >= 0) {
    temp = colIndex % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    colIndex = Math.floor(colIndex / 26) - 1;
  }
  return letter;
}

export async function insertRoundColumn(sheetId: number, tabName: string, insertIndex: number, newHeaderText: string) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  // Insert the column dimension
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId: sheetId,
              dimension: "COLUMNS",
              startIndex: insertIndex,
              endIndex: insertIndex + 1,
            },
            inheritFromBefore: true,
          }
        }
      ]
    }
  });

  // Update the header text for the newly inserted column
  const colLetter = getColumnLetter(insertIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${tabName}'!${colLetter}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[newHeaderText]] }
  });
  
  return { success: true };
}

export async function removeRoundColumn(sheetId: number, deleteIndex: number) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "COLUMNS",
              startIndex: deleteIndex,
              endIndex: deleteIndex + 1,
            }
          }
        }
      ]
    }
  });
  return { success: true };
}
