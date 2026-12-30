"use server";

import { headers } from "next/headers";
import { findLiveSystemUserRow, getSystemUsers, upsertSystemUserInDb, invalidateUsersCache } from "@/lib/users";
import { getAuthClient, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { checkRateLimitAsync, effectiveIpLimit, ensureRateLimitLoaded, getClientIpFromHeaders } from "@/lib/rateLimit";
import { revalidateTag } from "next/cache";
import nodemailer from "nodemailer";
import crypto from "crypto";

export async function requestPasswordReset(email: string) {
  try {
    await ensureRateLimitLoaded();
    const normalizedEmail = String(email || "").toLowerCase().trim();
    const reqHeaders = await headers();
    const ip = getClientIpFromHeaders(reqHeaders);
    const ipLimit = await checkRateLimitAsync(`forgot-pw:ip:${ip}`, effectiveIpLimit(ip, 10), 15 * 60_000);
    if (!ipLimit.allowed) {
      return { success: false, error: "Too many reset requests. Please try again later." };
    }
    if (normalizedEmail) {
      const emailLimit = await checkRateLimitAsync(`forgot-pw:email:${normalizedEmail}`, 5, 15 * 60_000);
      if (!emailLimit.allowed) {
        return { success: false, error: "Too many reset requests. Please try again later." };
      }
    }

    const users = await getSystemUsers();
    const user = users.find((u) => u.email === normalizedEmail);

    if (!user) {
      // Return success anyway to prevent email enumeration
      return { success: true };
    }
    
    // Generate token and store only its SHA-256 hash (DB primary, Sheets backup).
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

    await upsertSystemUserInDb({ ...user, resetToken: tokenHash, tokenExpiry: expiry });
    invalidateUsersCache();
    revalidateTag("users", { expire: 0 });

    // Sheets backup, best-effort (resolve the live sheet row for targeting).
    try {
      const spreadsheetId = getSettingsSpreadsheetId();
      const sheets = await getAuthClient();
      const liveRow = await findLiveSystemUserRow(normalizedEmail).catch(() => null);
      const rowToUpdate = liveRow?.sheetRow ?? (user.rowIndex >= 1 ? user.rowIndex + 1 : -1);
      if (rowToUpdate >= 2) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'SystemUsers'!E${rowToUpdate}:F${rowToUpdate}`,
          valueInputOption: "RAW",
          requestBody: {
            values: [[tokenHash, expiry]]
          }
        });
      }
    } catch (error: unknown) {
      console.error("Failed to back up reset token to Sheets (saved in DB):", error);
    }
    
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
    
    try {
      await transporter.sendMail({
        from: `"ITI System" <${process.env.SMTP_EMAIL}>`,
        to: user.email,
        subject: "Password Reset Request",
        html: `
        <p>You requested a password reset for your ITI System account.</p>
        <p>Click the link below to reset your password:</p>
        <p><a href="${resetUrl}">${resetUrl}</a></p>
        <p>This link will expire in 1 hour.</p>
        <p>If you did not request this, please ignore this email.</p>
      `
      });
    } catch (mailErr: unknown) {
      console.error("Forgot password SMTP error:", mailErr);
    }

    return { success: true };
  } catch (error: unknown) {
    console.error("Forgot password error:", error);
    return { success: false, error: "Failed to process request." };
  }
}
