"use server";

import { getSystemUsers, invalidateUsersCache } from "@/lib/users";
import { getAuthClient } from "@/lib/googleSheets";
import { revalidateTag } from "next/cache";
import nodemailer from "nodemailer";
import crypto from "crypto";

export async function requestPasswordReset(email: string) {
  try {
    const users = await getSystemUsers();
    const user = users.find(u => u.email === email.toLowerCase().trim());
    
    if (!user) {
      // Return success anyway to prevent email enumeration
      return { success: true };
    }
    
    // Generate token and expiry
    const token = crypto.randomUUID();
    const expiry = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour
    
    // Write token and expiry to Google Sheets
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("Missing spreadsheet ID");
    
    const sheets = await getAuthClient();
    const rowToUpdate = user.rowIndex + 1;
    
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'SystemUsers'!E${rowToUpdate}:F${rowToUpdate}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[token, expiry]]
      }
    });
    
    // Send email
    const transporter = nodemailer.createTransport({
      service: 'gmail', // Assuming gmail, can be configured via env if needed
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT) || 587,
      auth: {
        user: process.env.SMTP_EMAIL,
        pass: process.env.SMTP_PASSWORD,
      }
    });
    
    const resetUrl = `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'}/reset-password?token=${token}`;
    
    await transporter.sendMail({
      from: `"ITI System" <${process.env.SMTP_EMAIL}>`,
      to: email,
      subject: "Password Reset Request",
      html: `
        <p>You requested a password reset for your ITI System account.</p>
        <p>Click the link below to reset your password:</p>
        <p><a href="${resetUrl}">${resetUrl}</a></p>
        <p>This link will expire in 1 hour.</p>
        <p>If you did not request this, please ignore this email.</p>
      `
    });
    
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });

    return { success: true };
  } catch (error: unknown) {
    console.error("Forgot password error:", error);
    return { success: false, error: "Failed to process request." };
  }
}
