import "dotenv/config";
import express from "express";
import { google } from "googleapis";
import { marked } from "marked";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, collection, getDocs, doc, getDoc, setDoc } from "firebase/firestore";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { initializeApp as initAdminApp, cert } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import cron from "node-cron";
import nodemailer from "nodemailer";
import {
  AIReportDraft,
  ReportFontStyle,
  ReportPaperStyle,
  ReportTaskItem,
  ReportType,
  buildExecutiveReportHtml,
  buildExecutiveReportPlainText,
  buildImageEmailHtml,
  cleanReportText,
  dedupeExecutiveSection,
  enforceReportConciseStyle,
  ensureDetailHyphens,
  formatPureDateString,
  getTaskTypeLabel,
  getTeamNameById,
  normalizeSentenceDates,
  resolveTaskStatus,
} from "./src/lib/reportTemplate";
import { renderReportDraftToImageBuffer } from "./src/lib/serverReportImage";

const firebaseConfig = { 
  apiKey: "AIzaSyDw_WQxhF_07Hjhmgb_rfGuOqAE7lDvw00", 
  authDomain: "hd-workspace.firebaseapp.com", 
  projectId: "hd-workspace", 
  storageBucket: "hd-workspace.firebasestorage.app", 
  messagingSenderId: "105147883492", 
  appId: "1:105147883492:web:278e38487300447e4a31f1" 
};


try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    initAdminApp({
      credential: cert(serviceAccount)
    });
    console.log("Firebase Admin initialized");
  } else {
    console.warn("FIREBASE_SERVICE_ACCOUNT is not set. Admin SDK not initialized.");
  }
} catch (e) {
  console.error("Failed to initialize firebase-admin:", e);
}

const appFb = initializeApp(firebaseConfig);
const auth = getAuth(appFb);
const db = getFirestore(appFb);

const APP_ID = 'default-app-id';
const PRIMARY_EMAIL_WEBHOOK_URL =
  process.env.EMAIL_API_URL ||
  "https://script.google.com/macros/s/AKfycbxcZJZaLES5dcoMcWv3UcQdwlKFZZ6a4Yb9hbSwmr314-IEPEb1GTcadCKbCfSWSSzl/exec";
const BACKUP_EMAIL_WEBHOOK_URL =
  "https://script.google.com/macros/s/AKfycbxgO-GG7aUahtXZSa9YqKP9snlr2gMJW0yB9vBSgv6a-jbQ-VFHEK1F6UYZ83tuX1fT/exec";
const EMAIL_WEBHOOK_URLS = Array.from(
  new Set([PRIMARY_EMAIL_WEBHOOK_URL, BACKUP_EMAIL_WEBHOOK_URL].filter(Boolean))
);

const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
const forceVertexAi = process.env.GOOGLE_GENAI_USE_VERTEXAI === "true";

const ai = new GoogleGenAI({
  ...(forceVertexAi ? { vertexai: true } : {}),
  apiKey: geminiApiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

const vertexFallbackAi =
  !forceVertexAi && geminiApiKey.startsWith("AQ.")
    ? new GoogleGenAI({
        vertexai: true,
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      })
    : null;

async function generateContentWithRetry(
  params: { model: string; contents: string; config?: Record<string, any> },
  maxRetries = 3
) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY가 서버 환경변수에 설정되어 있지 않습니다. 환경변수를 확인해주세요.");
  }

  let lastError: any = null;
  const clientsToTry: Array<{ label: string; client: GoogleGenAI }> = [
    { label: forceVertexAi ? "vertex" : "gemini", client: ai },
    ...(vertexFallbackAi ? [{ label: "vertex-fallback", client: vertexFallbackAi }] : []),
  ];
  const modelsToTry = Array.from(new Set([params.model, "gemini-3.1-flash-lite"]));

  for (let cIdx = 0; cIdx < clientsToTry.length; cIdx++) {
    const { label, client } = clientsToTry[cIdx];
    let authRejectedOnClient = false;

    for (const model of modelsToTry) {
      let delay = 1000;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          console.log(`Calling Gemini API (${label}/${model}), attempt ${attempt}/${maxRetries}...`);
          const callConfig = { ...(params.config || {}) };
          if (model === "gemini-3.1-flash-lite" && callConfig.thinkingConfig) {
            delete callConfig.thinkingConfig;
          }
          const response = await client.models.generateContent({
            model,
            contents: params.contents,
            config: callConfig,
          });
          let text = "";
          try {
            text = response?.text || "";
          } catch (textErr) {
            console.warn(`Could not read response.text on ${model}:`, textErr);
          }
          if (text && text.trim()) {
            return { response, text };
          }
          throw new Error("Gemini API로부터 빈 응답을 수신했습니다.");
        } catch (err: any) {
          lastError = err;
          const status = err?.status || err?.code;
          const rawMsg = String(err?.message || err || "");
          console.error(`Gemini API call failed on ${label}/${model} (attempt ${attempt}/${maxRetries}):`, rawMsg);

          // Auth/invalid-key error: try next client (e.g. vertex-fallback for AQ. keys) if available
          if (
            status === 401 ||
            status === 403 ||
            rawMsg.includes("API_KEY_INVALID") ||
            rawMsg.includes("API key not valid")
          ) {
            authRejectedOnClient = true;
            if (cIdx < clientsToTry.length - 1) {
              console.warn(`Auth failed on ${label} endpoint; trying fallback endpoint...`);
              break;
            }
            throw new Error("Gemini API 키가 유효하지 않거나 권한이 없습니다. 서버 환경변수(GEMINI_API_KEY)를 확인해주세요.");
          }

          // For 400/404 model/schema errors, move to next fallback model without retrying same model
          if (status && status >= 400 && status < 500 && status !== 429) {
            console.warn(`Non-transient ${status} error on ${label}/${model}. Trying fallback model if available.`);
            break;
          }

          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, delay));
            delay *= 2;
          }
        }
      }
      if (authRejectedOnClient) {
        break;
      }
    }
  }

  const finalStatus = lastError?.status || lastError?.code;
  const finalMsg = String(lastError?.message || "");
  if (finalStatus === 429 || finalMsg.includes("RESOURCE_EXHAUSTED") || finalMsg.includes("quota")) {
    throw new Error("AI 요청 한도(Quota)를 일시적으로 초과했습니다. 잠시 후 다시 시도해주세요.");
  }
  if (finalStatus === 503 || finalMsg.includes("UNAVAILABLE") || finalMsg.includes("overloaded")) {
    throw new Error("AI 서버가 일시적으로 혼잡합니다. 잠시 후 다시 시도해주세요.");
  }
  throw new Error(
    finalMsg && finalMsg.length < 220
      ? finalMsg
      : "AI 보고서 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요."
  );
}

async function getFbAuth() {
  await signInWithEmailAndPassword(auth, "system_cron@hd.com", "cronPassword123!");
}

function decryptField(text: string): string {
  if (!text || !text.startsWith('ENC:')) return text;
  try {
    return decodeURIComponent(Buffer.from(text.slice(4), 'base64').toString('utf8'));
  } catch (e) {
    return text;
  }
}

async function getMembers() {
  const docRef = doc(db, 'artifacts', APP_ID, 'public', 'data', 'workspace_settings', 'members');
  const snap = await getDoc(docRef);
  if (snap.exists()) {
    return snap.data().list || [];
  }
  return [];
}

async function getTasks() {
  const snapshot = await getDocs(collection(db, 'artifacts', APP_ID, 'public', 'data', 'workspace_tasks'));
  const tasks: any[] = [];
  snapshot.forEach(d => {
    const data = d.data();
    if (data.title) data.title = decryptField(data.title);
    if (data.description) data.description = decryptField(data.description);
    tasks.push({ id: d.id, ...data });
  });
  return tasks;
}

function getKSTDate() {
  const d = new Date();
  const utc = d.getTime() + (d.getTimezoneOffset() * 60000);
  return new Date(utc + (3600000 * 9));
}

function formatDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatKSTTimeHHMM(date: Date) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatKSTDateTime(date: Date) {
  return `${formatDate(date)} ${formatKSTTimeHHMM(date)} KST`;
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const parts = String(dateStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const dt = getKSTDate();
    dt.setDate(dt.getDate() + days);
    return formatDate(dt);
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d + days);
  return formatDate(dt);
}

function truncateForAi(text: string | undefined | null, maxLen = 240): string {
  const clean = String(text || "").trim();
  if (!clean) return "-";
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}


let gmailApiBroken = false;

function htmlToPlainText(html: string): string {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

interface EmailInlineImagePayload {
  buffer: Buffer;
  base64: string;
  mimeType: string;
  filename: string;
  cid: string;
  imageHtmlWithCid: string;
  publicImageUrl?: string;
  imageHtmlWithUrl?: string;
}

const REPORT_IMAGE_CACHE = new Map<
  string,
  { buffer: Buffer; mimeType: string; createdAt: number }
>();
const REPORT_IMAGE_CACHE_MAX = 40;
const REPORT_IMAGE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days in memory

function pruneReportImageCache() {
  const now = Date.now();
  for (const [k, v] of REPORT_IMAGE_CACHE.entries()) {
    if (now - v.createdAt > REPORT_IMAGE_TTL_MS) {
      REPORT_IMAGE_CACHE.delete(k);
    }
  }
  while (REPORT_IMAGE_CACHE.size > REPORT_IMAGE_CACHE_MAX) {
    const oldestKey = REPORT_IMAGE_CACHE.keys().next().value;
    if (!oldestKey) break;
    REPORT_IMAGE_CACHE.delete(oldestKey);
  }
}

async function storeReportImage(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const token = crypto.randomBytes(16).toString("hex");
  pruneReportImageCache();
  REPORT_IMAGE_CACHE.set(token, { buffer, mimeType, createdAt: Date.now() });

  // Also persist compact images (< 720KB) to Firestore so public deployments survive restarts
  if (buffer.length <= 720 * 1024) {
    try {
      await getFbAuth();
      const ref = doc(db, "artifacts", APP_ID, "public", "data", "report_images", token);
      await setDoc(ref, {
        mimeType,
        base64: buffer.toString("base64"),
        createdAt: Date.now(),
      });
    } catch (err: any) {
      console.warn("Report image Firestore backup skipped:", err?.message || err);
    }
  }

  return token;
}

function resolvePublicImageOrigin(req?: express.Request): string | null {
  const candidates = [
    process.env.PUBLIC_APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.APP_URL,
    req
      ? `${(req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https"}://${req.get("host") || ""}`
      : "",
  ]
    .map((u) => String(u || "").trim().replace(/\/+$/, ""))
    .filter(Boolean);

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:") continue;
      const host = parsed.hostname.toLowerCase();
      // Exclude local hosts and auth-gated AI Studio dev preview URLs (302 -> Google Login)
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host.startsWith("ais-dev-")
      ) {
        continue;
      }
      return parsed.origin;
    } catch {
      continue;
    }
  }
  return null;
}

function wrapBase64Mime(b64: string): string {
  return b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

async function sendEmail(
  emailAddress: string,
  subject: string,
  htmlContent: string,
  plainTextContent?: string,
  inlineImage?: EmailInlineImagePayload
): Promise<{
  success: boolean;
  method?: string;
  deliveryMode?: "image_cid" | "image_url" | "html_fallback" | "html";
  error?: string;
}> {
  const cleanRecipient = String(emailAddress || "").trim();
  if (!isValidEmailAddress(cleanRecipient)) {
    return {
      success: false,
      error: `올바르지 않은 이메일 주소 형식입니다: ${cleanRecipient || "(빈 주소)"}`,
    };
  }

  const textBody = (plainTextContent && plainTextContent.trim()) || htmlToPlainText(htmlContent);

  console.log("=== SEND EMAIL ===");
  console.log("To:", cleanRecipient);
  console.log("Subject:", subject);

  // 1. Try Nodemailer if SMTP_USER and SMTP_PASS/PASSWORD are available
  const smtpUser = (process.env.SMTP_USER || "hshi.dongban1@gmail.com").trim();
  const rawSmtpPass =
    process.env.SMTP_PASS || process.env.SMTP_PASSWORD || process.env.GMAIL_APP_PASSWORD || "";
  const smtpPass = rawSmtpPass.replace(/\s+/g, "");

  if (smtpPass) {
    console.log(`Attempting to send via Nodemailer as ${smtpUser}...`);
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
      if (inlineImage) {
        await transporter.sendMail({
          from: `"HD현대삼호 동반성장부" <${smtpUser}>`,
          to: cleanRecipient,
          subject: subject,
          text: textBody,
          html: inlineImage.imageHtmlWithCid,
          attachments: [
            {
              filename: inlineImage.filename,
              content: inlineImage.buffer,
              contentType: inlineImage.mimeType,
              cid: inlineImage.cid,
              contentDisposition: "inline",
            },
          ],
        });
        console.log("Successfully sent inline-image HTML report via Nodemailer.");
        return { success: true, method: "nodemailer", deliveryMode: "image_cid" };
      }

      await transporter.sendMail({
        from: `"HD현대삼호 동반성장부" <${smtpUser}>`,
        to: cleanRecipient,
        subject: subject,
        text: textBody,
        html: htmlContent,
      });
      console.log("Successfully sent via Nodemailer.");
      return { success: true, method: "nodemailer", deliveryMode: "html" };
    } catch (err: any) {
      console.error("Nodemailer failed:", err?.message || err);
    }
  }

  let gmailError: any = null;

  if (
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    process.env.GMAIL_REFRESH_TOKEN &&
    !gmailApiBroken
  ) {
    try {
      console.log("Attempting to send via Gmail API...");
      const oAuth2Client = new google.auth.OAuth2(
        process.env.GMAIL_CLIENT_ID,
        process.env.GMAIL_CLIENT_SECRET
      );
      oAuth2Client.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });

      const gmail = google.gmail({ version: "v1", auth: oAuth2Client });

      let senderEmail = process.env.SMTP_USER || "hshi.dongban1@gmail.com";
      try {
        const profile = await gmail.users.getProfile({ userId: "me" });
        if (profile.data.emailAddress) {
          senderEmail = profile.data.emailAddress;
          console.log("Resolved authenticated sender email:", senderEmail);
        }
      } catch (profileErr: any) {
        console.warn("Failed to fetch Gmail profile. Using fallback SMTP_USER:", profileErr?.message || profileErr);
      }

      const utf8FromName = `=?utf-8?B?${Buffer.from("HD현대삼호 동반성장부").toString("base64")}?=`;
      const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString("base64")}?=`;

      let rawMime: string;
      if (inlineImage) {
        const relBoundary = `rel_${crypto.randomBytes(8).toString("hex")}`;
        const altBoundary = `alt_${crypto.randomBytes(8).toString("hex")}`;
        rawMime = [
          `From: ${utf8FromName} <${senderEmail}>`,
          `To: ${cleanRecipient}`,
          `Subject: ${utf8Subject}`,
          "MIME-Version: 1.0",
          `Content-Type: multipart/related; boundary="${relBoundary}"`,
          "",
          `--${relBoundary}`,
          `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
          "",
          `--${altBoundary}`,
          'Content-Type: text/plain; charset="utf-8"',
          "Content-Transfer-Encoding: base64",
          "",
          wrapBase64Mime(Buffer.from(textBody, "utf8").toString("base64")),
          "",
          `--${altBoundary}`,
          'Content-Type: text/html; charset="utf-8"',
          "Content-Transfer-Encoding: base64",
          "",
          wrapBase64Mime(Buffer.from(inlineImage.imageHtmlWithCid, "utf8").toString("base64")),
          "",
          `--${altBoundary}--`,
          "",
          `--${relBoundary}`,
          `Content-Type: ${inlineImage.mimeType}; name="${inlineImage.filename}"`,
          "Content-Transfer-Encoding: base64",
          `Content-ID: <${inlineImage.cid}>`,
          `Content-Disposition: inline; filename="${inlineImage.filename}"`,
          "",
          wrapBase64Mime(inlineImage.base64),
          "",
          `--${relBoundary}--`,
        ].join("\r\n");
      } else {
        rawMime = [
          `From: ${utf8FromName} <${senderEmail}>`,
          `To: ${cleanRecipient}`,
          `Subject: ${utf8Subject}`,
          'Content-Type: text/html; charset="utf-8"',
          "MIME-Version: 1.0",
          "",
          htmlContent,
        ].join("\r\n");
      }

      const encodedMessage = Buffer.from(rawMime)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw: encodedMessage },
      });
      console.log("Successfully sent via Gmail API.");
      return {
        success: true,
        method: "gmail_api",
        deliveryMode: inlineImage ? "image_cid" : "html",
      };
    } catch (error: any) {
      gmailError = error?.message || error;
      console.error("Gmail API attempt failed, will fall back to Webhook:", error);
      const errMsg = String(error);
      if (
        errMsg.includes("invalid_grant") ||
        errMsg.includes("invalid_client") ||
        errMsg.includes("expired") ||
        errMsg.includes("revoked")
      ) {
        console.warn("Gmail OAuth token is expired or revoked. Disabling primary Gmail API to prevent future timeouts.");
        gmailApiBroken = true;
      }
    }
  }

  // Fallback to Google Apps Script Webhook (verify actual JSON response body!)
  const webhookHtml =
    inlineImage?.imageHtmlWithUrl ? inlineImage.imageHtmlWithUrl : htmlContent;
  const webhookDeliveryMode: "image_url" | "html_fallback" | "html" =
    inlineImage?.imageHtmlWithUrl
      ? "image_url"
      : inlineImage
        ? "html_fallback"
        : "html";

  let lastWebhookError = "";
  for (let idx = 0; idx < EMAIL_WEBHOOK_URLS.length; idx++) {
    const webhookUrl = EMAIL_WEBHOOK_URLS[idx];
    try {
      console.log(`Sending email via Webhook fallback #${idx + 1} to ${cleanRecipient} (mode=${webhookDeliveryMode})...`);
      const data: Record<string, any> = {
        to: cleanRecipient,
        subject: subject,
        body: textBody,
        text: textBody,
        html: webhookHtml,
        htmlBody: webhookHtml,
        message: textBody,
        messageHtml: webhookHtml,
      };
      if (inlineImage?.publicImageUrl) {
        data.imageUrl = inlineImage.publicImageUrl;
      }
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "follow",
        body: JSON.stringify(data),
      });

      const responseText = await response.text().catch(() => "");
      console.log(`Webhook #${idx + 1} response (HTTP ${response.status}):`, responseText.slice(0, 300));

      if (!response.ok) {
        lastWebhookError = `웹훅 응답 오류 (HTTP ${response.status})`;
        continue;
      }

      const trimmed = responseText.trim();
      if (trimmed.startsWith("<!DOCTYPE") || trimmed.startsWith("<html") || trimmed.startsWith("<HTML")) {
        lastWebhookError = "메일 발송 웹훅이 인증 또는 스크립트 오류 페이지(HTML)를 반환했습니다.";
        continue;
      }

      let parsed: any = null;
      if (trimmed) {
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          // Plain text non-HTML response; check for obvious error keywords
          if (/error|exception|fail|quota|denied/i.test(trimmed)) {
            lastWebhookError = `메일 웹훅 오류: ${trimmed.slice(0, 160)}`;
            continue;
          }
        }
      }

      if (
        parsed &&
        (parsed.result === "error" ||
          parsed.status === "error" ||
          parsed.success === false ||
          Boolean(parsed.error))
      ) {
        const errDetail = String(parsed.message || parsed.error || "알 수 없는 웹훅 오류");
        console.error(`Webhook #${idx + 1} reported logical failure:`, errDetail);
        if (/too many times|quota|limit/i.test(errDetail)) {
          lastWebhookError = "일일 메일 발송 한도를 초과했습니다. 잠시 후 또는 SMTP 설정을 통해 발송해주세요.";
        } else {
          lastWebhookError = `메일 발송 오류: ${errDetail}`;
        }
        continue;
      }

      console.log(`Successfully sent via Webhook fallback #${idx + 1} to ${cleanRecipient}.`);
      return {
        success: true,
        method: `webhook_${idx + 1}`,
        deliveryMode: webhookDeliveryMode,
      };
    } catch (webhookError: any) {
      console.error(`Webhook #${idx + 1} request threw:`, webhookError);
      lastWebhookError = webhookError?.message || String(webhookError);
    }
  }

  return {
    success: false,
    error: lastWebhookError || (gmailError ? `Gmail 오류: ${gmailError}` : "이메일 발송에 실패했습니다."),
  };
}


async function buildServerInlineReportImage(
  draft: AIReportDraft,
  subject: string,
  req?: express.Request,
  options: {
    paperStyle?: ReportPaperStyle;
    fontStyle?: ReportFontStyle;
  } = {}
): Promise<EmailInlineImagePayload | undefined> {
  const paperStyle: ReportPaperStyle = options.paperStyle || "paper";
  const fontStyle: ReportFontStyle = options.fontStyle || "handwriting";
  try {
    const { buffer, mimeType } = await renderReportDraftToImageBuffer(draft, {
      paperStyle,
      fontStyle,
    });
    const base64 = buffer.toString("base64");
    const cid = "hd-report-image";
    const imageHtmlWithCid = buildImageEmailHtml({
      imageSrc: `cid:${cid}`,
      reportTitle: draft.reportTitle || subject,
      periodLabel: draft.periodLabel || "",
      includeCta: true,
      paperStyle,
    });

    const ext = mimeType === "image/png" ? "png" : "jpg";
    let publicImageUrl: string | undefined;
    let imageHtmlWithUrl: string | undefined;
    const publicOrigin = resolvePublicImageOrigin(req);
    if (publicOrigin) {
      const token = await storeReportImage(buffer, mimeType);
      publicImageUrl = `${publicOrigin}/api/reports/image/${token}.${ext}`;
      imageHtmlWithUrl = buildImageEmailHtml({
        imageSrc: publicImageUrl,
        reportTitle: draft.reportTitle || subject,
        periodLabel: draft.periodLabel || "",
        includeCta: true,
        paperStyle,
      });
    }

    console.log(
      `[AI Report Image] Rendered ${draft.reportType} report ${ext.toUpperCase()} (${Math.round(
        buffer.length / 1024
      )}KB, publicUrl=${Boolean(publicImageUrl)})`
    );

    return {
      buffer,
      base64,
      mimeType,
      filename: `HD현대삼호_${draft.reportType === "weekly" ? "주간" : "일일"}업무보고서.${ext}`,
      cid,
      imageHtmlWithCid,
      publicImageUrl,
      imageHtmlWithUrl,
    };
  } catch (err: any) {
    console.error(
      "[AI Report Image] Server-side report image rendering failed, falling back to styled HTML:",
      err?.message || err
    );
    return undefined;
  }
}

async function sendEmailToAll(
  subject: string,
  textBody: string,
  htmlBody: string,
  inlineImage?: EmailInlineImagePayload
) {
  const members = await getMembers();
  const emails: string[] = Array.from(
    new Set(
      members
        .map((m: any) => String(m?.email || "").trim())
        .filter((e: string) => isValidEmailAddress(e))
    )
  );

  // 등록된 부서원 메일이 없을 경우
  if (emails.length === 0) {
    console.warn("No member emails found to send report.");
    throw new Error("등록된 부서원 이메일이 없습니다.");
  }

  console.log("Sending email to:", emails);

  let successCount = 0;
  let failCount = 0;
  let lastError = "";
  const deliveryModes = new Set<string>();

  for (const email of emails) {
    const result = await sendEmail(email, subject, htmlBody, textBody, inlineImage);
    if (result.success) {
      console.log(`Successfully sent email to: ${email} (mode=${result.deliveryMode || "html"})`);
      successCount++;
      if (result.deliveryMode) deliveryModes.add(result.deliveryMode);
    } else {
      console.error("Failed to send email to: " + email, result.error);
      failCount++;
      lastError = result.error || lastError;
    }
  }

  if (failCount === 0) {
    console.log(`Finished sending emails. Sent: ${successCount}/${emails.length}`);
  } else {
    console.warn(`Finished sending emails. Sent: ${successCount}/${emails.length}, Undelivered: ${failCount}`);
  }
  if (successCount === 0) {
    throw new Error(lastError || "전체 부서원 이메일 발송에 실패했습니다.");
  }
  return { success: true, sentCount: successCount, failCount };
}

const REPORT_AI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reportTitle: {
      type: Type.STRING,
      description:
        "공식적이고 간결한 보고서 제목 (일일: 'HD현대삼호 동반성장부 일일 업무 보고', 주간: 'HD현대삼호 동반성장부 주간 업무 실적 및 차주 계획 보고')",
    },
    executiveSummary: {
      type: Type.STRING,
      description:
        "부서장/임원이 한눈에 전체 현황을 파악할 수 있는 단 1문장의 총평 (줄바꿈 및 '- ' 개조식 금지, 개별 장소 나열 금지, 가장 핵심적인 결론·중점 방향 구절 1곳만 **완전한 구절**로 강조, '습니다/입니다' 절대 금지)",
    },
    keyHighlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "주간 보고 시에만 핵심 주간 성과·방향 1~3개 작성 (각 항목에서 핵심 주제/성과 구절 1곳만 **완전한 구절**로 강조, 일일 보고 시 반드시 빈 배열 [] 반환, '습니다/입니다' 금지)",
    },
    completedOverview: {
      type: Type.STRING,
      description: "빈 문자열 \"\" 반환 (단일 통합 표 사용)",
    },
    inProgressOverview: {
      type: Type.STRING,
      description: "빈 문자열 \"\" 반환 (단일 통합 표 사용)",
    },
    taskSummaries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING, description: "입력된 task의 정확한 id" },
          summary: {
            type: Type.STRING,
            description:
              "보고서 표의 세부내용 칸에 들어갈 간결한 개조식/명사형·음슴체 업무 설명 (모든 항목·줄 앞에 반드시 '- ' 하이픈을 붙이고, 기존에 '- ' 하위로 '·', '※', '○', '1.' 등 하위 기호가 있는 세부 항목은 원래 기호 그대로 유지할 것. 핵심 안건·목적·필수 조치 등 의사결정자 관점의 진짜 핵심 구절 1곳만 **완전한 구절**로 강조하고 단어 반쪽 자르기 금지, 제목 단순 반복 금지, '습니다/입니다' 절대 금지)",
          },
        },
        required: ["id", "summary"],
      },
      description: "입력된 각 태스크의 세부 내용을 보고서 음슴체/개조식으로 다듬은 목록",
    },
    teamSummaries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          team: { type: Type.STRING, description: "파트명" },
          summary: { type: Type.STRING, description: "빈 문자열 가능" },
        },
        required: ["team", "summary"],
      },
      description: "빈 배열 [] 가능 (파트별 분포는 수치로 자동 표기됨)",
    },
    followUps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING, description: "실제 특이사항·지연 리스크·협조 요청 안건명 (명사형)" },
          owner: {
            type: Type.STRING,
            description: "담당 파트와 담당자를 '과명 이름 직급' 형식으로 기재",
          },
          action: {
            type: Type.STRING,
            description: "구체적 대응 방안 또는 타 부서 협조 요청 내용 (음/슴/함체, '습니다/입니다' 금지)",
          },
          priority: {
            type: Type.STRING,
            enum: ["높음", "보통", "참고"],
            description: "우선순위 (높음/보통/참고)",
          },
        },
        required: ["item", "owner", "action", "priority"],
      },
      description:
        "금일/금주 업무나 익일/차주 일정을 단순 복사하지 말 것! 오직 customContext에 명시되었거나 원문 메모에 명확한 리스크·지연·타 부서 협조 요청·결재 필요 사항이 있을 때만 최대 3건 작성. 해당 사항이 없으면 반드시 빈 배열 [] 반환.",
    },
    closingNote: {
      type: Type.STRING,
      description:
        "추가로 강조할 당부나 방향이 있을 때만 1줄 음/슴/함체 작성 (위 요약과 내용이 겹치거나 특별히 덧붙일 말이 없으면 빈 문자열 \"\" 반환)",
    },
  },
  required: [
    "reportTitle",
    "executiveSummary",
    "keyHighlights",
    "completedOverview",
    "inProgressOverview",
    "teamSummaries",
    "followUps",
    "closingNote",
  ],
};

async function generateStructuredReportDraft(options: {
  reportType: ReportType;
  referenceDate?: string;
  teamFilter?: string;
  authorName?: string;
  customContext?: string;
  tasksInput?: any[];
}): Promise<AIReportDraft> {
  const nowKST = getKSTDate();
  const todayStr = formatDate(nowKST);
  const currentHHMM = formatKSTTimeHHMM(nowKST);
  const reportType: ReportType = options.reportType === "weekly" ? "weekly" : "daily";
  const referenceDate = /^\d{4}-\d{2}-\d{2}$/.test(options.referenceDate || "")
    ? options.referenceDate!
    : todayStr;
  const teamFilter = options.teamFilter || "all";
  const authorName = (options.authorName || "").trim();
  const customContext = truncateForAi(options.customContext, 500);

  let rawTasks: any[] = [];
  if (Array.isArray(options.tasksInput)) {
    rawTasks = options.tasksInput;
  } else {
    await getFbAuth();
    rawTasks = await getTasks();
  }

  const validTasks = rawTasks.filter(
    (t) =>
      t &&
      typeof t === "object" &&
      typeof t.startDate === "string" &&
      t.startDate.length >= 10 &&
      typeof t.endDate === "string" &&
      t.endDate.length >= 10
  );

  // Filter by team scope if requested
  const teamScopedTasks =
    teamFilter === "all"
      ? validTasks
      : validTasks.filter((t) => t.teamId === teamFilter);

  const periodEndDate =
    reportType === "weekly" ? addDaysToDateStr(referenceDate, 6) : referenceDate;
  const upcomingStartDate = addDaysToDateStr(periodEndDate, 1);
  const upcomingEndDate = addDaysToDateStr(
    periodEndDate,
    reportType === "weekly" ? 7 : 3
  );

  // Determine target tasks for the report period
  const targetTasksRaw = teamScopedTasks.filter((t) => {
    if (reportType === "daily") {
      return t.startDate <= referenceDate && t.endDate >= referenceDate;
    }
    // Weekly: overlaps [referenceDate, periodEndDate]
    return t.startDate <= periodEndDate && t.endDate >= referenceDate;
  });

  // Determine upcoming tasks (next week for weekly report, next day~3 days for daily report)
  const targetIds = new Set(targetTasksRaw.map((t) => t.id));
  const upcomingTasksRaw = teamScopedTasks
    .filter(
      (t) =>
        !targetIds.has(t.id) &&
        t.startDate >= upcomingStartDate &&
        t.startDate <= upcomingEndDate
    )
    .sort((a, b) =>
      `${a.startDate} ${a.startTime || ""}`.localeCompare(
        `${b.startDate} ${b.startTime || ""}`
      )
    )
    .slice(0, reportType === "weekly" ? 12 : 8);

  const toReportItem = (t: any, forceTodo = false): ReportTaskItem => {
    const status = forceTodo
      ? "todo"
      : resolveTaskStatus(t, todayStr, currentHHMM);
    return {
      id: String(t.id || ""),
      teamId: String(t.teamId || ""),
      teamName: getTeamNameById(t.teamId),
      title: cleanReportText(t.title || "(제목 없음)") || "(제목 없음)",
      assignee: cleanReportText(t.assignee || "-") || "-",
      startDate: cleanReportText(t.startDate || ""),
      endDate: cleanReportText(t.endDate || ""),
      startTime: cleanReportText(t.startTime || ""),
      endTime: cleanReportText(t.endTime || ""),
      location: cleanReportText(t.location || ""),
      description: cleanReportText(t.description || ""),
      isFocus: Boolean(t.isFocus),
      status,
      typeLabel: getTaskTypeLabel(t.type),
    };
  };

  const targetItems = targetTasksRaw
    .map((t) => toReportItem(t))
    .sort((a, b) => {
      if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
      if (a.teamName !== b.teamName) return a.teamName.localeCompare(b.teamName, "ko");
      return `${a.startDate} ${a.startTime}`.localeCompare(`${b.startDate} ${b.startTime}`);
    });

  const completedTasks = targetItems.filter((t) => t.status === "completed");
  const inProgressTasks = targetItems.filter((t) => t.status === "todo");
  const upcomingTasks = upcomingTasksRaw.map((t) => toReportItem(t, true));

  const totalCount = targetItems.length;
  const completedCount = completedTasks.length;
  const inProgressCount = inProgressTasks.length;
  const todoCount = inProgressCount;
  const focusCount = targetItems.filter((t) => t.isFocus).length;
  const completionRate =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const scopeLabel =
    teamFilter === "all" ? "동반성장부 전체" : `동반성장부 ${getTeamNameById(teamFilter)}`;
  const slashRefDate = formatPureDateString(referenceDate);
  const slashPeriodEndDate = formatPureDateString(periodEndDate);
  const periodLabel =
    reportType === "weekly"
      ? `${slashRefDate} ~ ${slashPeriodEndDate}`
      : `${slashRefDate} (당일)`;
  const docPrefix = reportType === "weekly" ? "WR" : "DR";
  const docNumber = `HSHI-DB-${docPrefix}-${referenceDate.replace(/-/g, "")}`;

  // Group counts per team deterministically
  const teamCountMap = new Map<string, { completed: number; inProgress: number }>();
  for (const item of targetItems) {
    const entry = teamCountMap.get(item.teamName) || { completed: 0, inProgress: 0 };
    if (item.status === "completed") entry.completed += 1;
    else entry.inProgress += 1;
    teamCountMap.set(item.teamName, entry);
  }

  const MAX_AI_TASKS_PER_GROUP = 30;
  const formatTaskForAi = (t: ReportTaskItem) => ({
    id: t.id,
    team: t.teamName,
    assignee: t.assignee,
    title: truncateForAi(t.title, 120),
    schedule: `${t.startDate}~${t.endDate} ${t.startTime}~${t.endTime}`.trim(),
    location: truncateForAi(t.location, 60),
    isFocus: t.isFocus,
    description: truncateForAi(t.description, 220),
  });

  const slashUpcomingStart = formatPureDateString(upcomingStartDate);
  const slashUpcomingEnd = formatPureDateString(upcomingEndDate);
  const upcomingPeriodLabel =
    reportType === "weekly"
      ? `차주 (${slashUpcomingStart} ~ ${slashUpcomingEnd})`
      : `익일 (${slashUpcomingStart} ~ ${slashUpcomingEnd})`;

  const aiPayload = {
    reportType: reportType === "weekly" ? "주간 업무 보고서" : "일일 업무 보고서",
    referenceDate,
    periodLabel,
    upcomingPeriodLabel,
    scopeLabel,
    customContext: customContext === "-" ? "없음" : customContext,
    metrics: {
      total: totalCount,
      completed: completedCount,
      inProgress: inProgressCount,
      todoInPeriod: todoCount,
      focus: focusCount,
      completionRate: `${completionRate}%`,
    },
    completedTasks: completedTasks.slice(0, MAX_AI_TASKS_PER_GROUP).map(formatTaskForAi),
    inProgressTasks: inProgressTasks.slice(0, MAX_AI_TASKS_PER_GROUP).map(formatTaskForAi),
    upcomingTasks: upcomingTasks.slice(0, 12).map(formatTaskForAi),
  };

  console.log(
    `[AI Report] Generating ${reportType} report for ${referenceDate} (${scopeLabel}): input=${rawTasks.length}, completed=${completedCount}, inProgress=${inProgressCount}, upcoming=${upcomingTasks.length}`
  );

  const reportTypeRule =
    reportType === "weekly"
      ? `8. 주간 업무 보고서 전용 기준:
   - 시간 표현은 반드시 '금주' 및 '차주' 기준으로 작성하고, '익일' 또는 '내일' 표현은 절대 사용하지 말 것.
   - keyHighlights는 주간 핵심 성과·방향성 위주로 최대 2~3개만 간결히 작성하고, 개별 표 행을 그대로 복붙하지 말 것.`
      : `8. 일일 업무 보고서 전용 기준:
   - 시간 표현은 반드시 '금일' 및 '익일' 기준으로 간결하게 작성할 것.
   - 일일 보고는 초간결 1페이지 브리핑이므로 keyHighlights는 반드시 빈 배열([])로 두고, executiveSummary 1문장만으로 핵심 현황을 요약할 것.`;

  const systemInstruction = `당신은 HD현대삼호 동반성장부의 수석 기획·보고 담당 AI임.
실제 캘린더에 등록된 태스크 데이터(진행완료 업무, 진행예정 업무, 향후 일정)만을 근거로, 중복 없이 간결하고 가독성 높은 공식 업무 보고서 초안을 JSON으로 작성함.

작성 원칙:
1. 사실 기반 엄수: 입력 데이터에 없는 업무, 수치, 담당자를 절대 창작하거나 과장하지 말 것.
2. 상태 구분 엄수: 날짜가 지난 업무는 '진행완료', 날짜가 지나지 않은 업무는 '진행예정'으로만 구분해 서술하고 '진행중' 표현은 사용하지 말 것.
3. 문체 엄수 (음/슴/함체 필수): 모든 항목은 대기업 공식 보고서 문체인 음/슴/함체(~함, ~됨, ~임, ~있음, ~없음, ~예정임, ~완료함, ~추진함, ~요망, ~필요함) 또는 간결한 명사형(~완료, ~예정, ~추진)으로만 작성할 것. '~습니다', '~입니다', '~합니다', '~됩니다', '~하겠습니다', '~바랍니다' 등 합쇼체 종결어미를 절대 사용하지 말 것.
4. 섹션 간 중복 절대 금지 (가장 중요):
   - 보고서는 [1. 핵심 요약] → [2. 금일/금주 업무 현황 통합 표] → [3. 익일/차주 주요 일정 표] → [4. 특이사항 및 협조 요청(실제 이슈가 있을 때만)] 순서로 구성됨.
   - executiveSummary는 줄바꿈 없는 단 1문장의 전체 총평만 작성하고 개별 업무명을 나열하지 말 것.
   - followUps에는 2번·3번 표에 이미 적힌 일반 업무나 일정을 절대 재탕하지 말 것! customContext에 별도 기재된 강조사항이나, 메모(description)에 명확한 지연·리스크·타 부서 협조·임원 보고 필요 사항이 있을 때만 기재하고, 없으면 반드시 빈 배열([])로 반환할 것.
   - closingNote도 앞선 요약과 겹치지 않는 추가 당부가 있을 때만 1줄 작성하고, 없으면 빈 문자열("")로 반환할 것.
5. taskSummaries 작성: 입력된 각 태스크의 원문 메모(description)를 정돈한 간결한 개조식/음슴체 설명을 제공할 것. 한 줄이든 여러 줄이든 일반 문장 앞에는 반드시 '- ' 하이픈을 붙이고, 이미 하이픈('- ') 하위에 '·', '※', '○', '▷', '1.' 등 다른 하위 기호가 적혀 있는 경우에는 그 하위 기호를 그대로 유지할 것. 메모가 '-'이면 제목을 그대로 복붙하지 말고 일정·장소·성격을 반영해 '- '로 시작하는 1줄로 간결히 정리하되 없는 사실은 넣지 말 것.
6. 날짜 및 서식 표기: 문장 내에 연월일 또는 월일(기간 포함)이 들어갈 경우 슬래시(/)와 단일 괄호로 통일해 표기할 것(예: (11/19), (2026/11/19), (11/23~24)). 이미 괄호 안에 날짜가 있으면 중복 괄호를 쓰지 말 것. 모든 항목의 시작과 끝에 불필요한 줄바꿈(빈 줄)을 절대 넣지 말 것.
7. 핵심 포인트 굵게 강조(**완전한 핵심 구절** 엄선 원칙):
   - 부서장·임원이 보고서를 3초 만에 파악할 때 반드시 눈에 띄어야 할 실질적 핵심 포인트(핵심 결론, 핵심 안건·목적, 필수 조치사항, 주요 리스크·협조 요청)만 선별해 **...**로 감쌀 것.
   - 반드시 **완전한 의미 단위 구절**로 감싸고, 항목(줄)당 가장 중요한 1곳(executiveSummary만 최대 2곳)만 절제해 강조할 것. 특별히 강조할 포인트가 없는 단순 안내 줄은 강조 없이 평문으로 작성할 것.
   - [좋은 예] "금일 등록 업무 총 2건 중 **고용노동부 원/하청 격차완화 회의 및 불법파견 예방교육** 중점 추진 예정임." / "- **원/하청 임금격차 해소 방안 및 상생협력 대책** 협의" / "- **협력사 법적 리스크 예방 및 현장 준수사항** 집중 교육"
   - [절대 금지(나쁜 예)] 복합명사나 단어 일부만 어색하게 반쪽 자르기("불법파견 **예방교육**", "원/하청 **격차완화** 회의"), 이미 배지·날짜칸에 나오는 단순 상태어("**진행예정**", "**진행완료**")나 단순 날짜("**(12/10)**")만 떼어 강조하기, 문장 전체를 **로 감싸기.
${reportTypeRule}`;

  const userPrompt = `다음 HD현대삼호 동반성장부 업무 데이터를 바탕으로 공식 ${
    reportType === "weekly" ? "주간(금주 실적 · 차주 계획)" : "일일(금일 현황 · 익일 일정)"
  } 업무 보고서 초안을 음/슴/함체 및 개조식으로 작성할 것.\n\n[업무 데이터]\n${JSON.stringify(
    aiPayload
  )}`;

  const { text: aiResponseText } = await generateContentWithRetry({
    model: "gemini-4-hydrogen",
    contents: userPrompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: REPORT_AI_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const strippedText = (aiResponseText || "{}")
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const firstBrace = strippedText.indexOf("{");
  const lastBrace = strippedText.lastIndexOf("}");
  const rawJsonText =
    firstBrace !== -1 && lastBrace > firstBrace
      ? strippedText.slice(firstBrace, lastBrace + 1)
      : strippedText;

  let parsed: any;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch (parseErr) {
    console.error("Failed to parse Gemini JSON response:", rawJsonText.slice(0, 600));
    throw new Error("AI 보고서 응답 형식을 해석하는 중 오류가 발생했습니다. 다시 시도해주세요.");
  }

  const polishReportField = (raw: unknown): string => {
    if (typeof raw !== "string") return "";
    return enforceReportConciseStyle(normalizeSentenceDates(cleanReportText(raw)));
  };

  // Merge AI polished task summaries back into deterministic task arrays (guarantees 0 dropped tasks)
  const summaryMap = new Map<string, string>();
  if (Array.isArray(parsed.taskSummaries)) {
    for (const ts of parsed.taskSummaries) {
      if (ts?.id && typeof ts?.summary === "string") {
        const cleaned = polishReportField(ts.summary);
        if (cleaned) summaryMap.set(String(ts.id), cleaned);
      }
    }
  }

  const enrichTasks = (list: ReportTaskItem[]) =>
    list.map((t) => {
      const cleanedDesc = polishReportField(t.description);
      const rawSummary = summaryMap.get(t.id) || cleanedDesc || "-";
      return {
        ...t,
        title: normalizeSentenceDates(cleanReportText(t.title)),
        description: cleanedDesc,
        aiSummary: rawSummary === "-" ? "-" : ensureDetailHyphens(rawSummary),
      };
    });

  const aiTeamSummaryMap = new Map<string, string>();
  if (reportType === "weekly" && Array.isArray(parsed.teamSummaries)) {
    for (const ts of parsed.teamSummaries) {
      if (ts?.team && typeof ts?.summary === "string") {
        aiTeamSummaryMap.set(cleanReportText(ts.team), polishReportField(ts.summary));
      }
    }
  }

  // Team summary breakdown is exclusive to Weekly reports
  const teamSummaries =
    reportType === "weekly"
      ? Array.from(teamCountMap.entries()).map(([team, counts]) => ({
          team,
          completedCount: counts.completed,
          inProgressCount: counts.inProgress,
          summary:
            aiTeamSummaryMap.get(team) ||
            `진행완료 ${counts.completed}건, 진행예정 ${counts.inProgress}건`,
        }))
      : [];

  const hasCustomContext = customContext !== "-" && customContext.length > 0;
  const knownTaskTitleNorms = [...targetItems, ...upcomingTasks].map((t) =>
    cleanReportText(t.title).replace(/\s+/g, "").toLowerCase()
  );
  const issueKeywordRe = /(?:협조|지원\s*요청|지연|리스크|이슈|주의|결재|보고|검토\s*필요|긴급|미확정|변경|조율|특이)/;

  const followUps = Array.isArray(parsed.followUps)
    ? parsed.followUps
        .filter((f: any) => f && f.item && f.action)
        .map((f: any) => ({
          item: polishReportField(f.item),
          owner: cleanReportText(f.owner || "-") || "-",
          action: polishReportField(f.action),
          priority: (["높음", "보통", "참고"].includes(f.priority)
            ? f.priority
            : "보통") as "높음" | "보통" | "참고",
        }))
        .filter((f: any) => {
          // If no customContext was given, drop boilerplate follow-ups that merely echo a scheduled task title
          if (hasCustomContext) return true;
          const normItem = f.item.replace(/\s+/g, "").toLowerCase();
          const echoesExistingTask = knownTaskTitleNorms.some(
            (tn) => tn.length >= 4 && (normItem.includes(tn) || tn.includes(normItem))
          );
          if (!echoesExistingTask) return true;
          return issueKeywordRe.test(`${f.item} ${f.action}`);
        })
        .slice(0, 3)
    : [];

  const defaultTitle =
    reportType === "weekly"
      ? "HD현대삼호 동반성장부 주간 업무 실적 및 차주 계획 보고"
      : "HD현대삼호 동반성장부 일일 업무 보고";

  const fallbackSummary = `${
    reportType === "weekly"
      ? `금주(${slashRefDate}~${slashPeriodEndDate})`
      : `금일(${slashRefDate})`
  } 기준 **총 ${totalCount}건 중 진행완료 ${completedCount}건·진행예정 ${inProgressCount}건** 추진 현황임.`;

  const rawExecSummary =
    typeof parsed.executiveSummary === "string" && cleanReportText(parsed.executiveSummary)
      ? polishReportField(parsed.executiveSummary)
      : fallbackSummary;

  const rawKeyHighlights =
    reportType === "weekly" && Array.isArray(parsed.keyHighlights)
      ? parsed.keyHighlights
          .map((h: any) => polishReportField(h))
          .filter(Boolean)
          .slice(0, 3)
      : [];

  const dedupedSection1 = dedupeExecutiveSection(rawExecSummary, rawKeyHighlights);

  return {
    reportType,
    docNumber,
    reportTitle:
      typeof parsed.reportTitle === "string" && cleanReportText(parsed.reportTitle)
        ? polishReportField(parsed.reportTitle)
        : defaultTitle,
    periodLabel,
    referenceDate,
    departmentName: "동반성장부",
    authorName: cleanReportText(authorName),
    scopeLabel,
    generatedAt: formatPureDateString(formatKSTDateTime(nowKST)),
    metrics: {
      total: totalCount,
      completed: completedCount,
      inProgress: inProgressCount,
      todo: todoCount,
      focus: focusCount,
      completionRate,
    },
    executiveSummary: dedupedSection1.executiveSummary || fallbackSummary,
    keyHighlights: dedupedSection1.keyHighlights,
    completedOverview: "",
    inProgressOverview: "",
    completedTasks: enrichTasks(completedTasks),
    inProgressTasks: enrichTasks(inProgressTasks),
    upcomingTasks: enrichTasks(upcomingTasks),
    teamSummaries,
    followUps,
    closingNote:
      typeof parsed.closingNote === "string"
        ? polishReportField(parsed.closingNote)
        : "",
  };
}

async function generateWeeklyReport(req?: express.Request) {
  console.log("Generating Weekly Report...");
  try {
    const draft = await generateStructuredReportDraft({
      reportType: "weekly",
      authorName: "",
    });
    const htmlContent = buildExecutiveReportHtml(draft, {
      includeCta: true,
      forEmail: true,
      paperStyle: "paper",
      fontStyle: "handwriting",
    });
    const subjectPeriod = formatPureDateString(draft.periodLabel).replace(/\s*\(당일\)$/, "");
    const subject = `[동반성장부] 주간 업무 실적 및 차주 계획 보고 (${subjectPeriod})`;
    const inlineImage = await buildServerInlineReportImage(draft, subject, req, {
      paperStyle: "paper",
      fontStyle: "handwriting",
    });
    await sendEmailToAll(
      subject,
      buildExecutiveReportPlainText(draft),
      htmlContent,
      inlineImage
    );
    return { draft, html: htmlContent, hasReportImage: Boolean(inlineImage) };
  } catch (error) {
    console.error("Error in generateWeeklyReport:", error);
    throw error;
  }
}

async function generateDailyReport(req?: express.Request) {
  console.log("Generating Daily Report...");
  try {
    const draft = await generateStructuredReportDraft({
      reportType: "daily",
      authorName: "",
    });
    const htmlContent = buildExecutiveReportHtml(draft, {
      includeCta: true,
      forEmail: true,
      paperStyle: "paper",
      fontStyle: "handwriting",
    });
    const subject = `[동반성장부] 일일 업무 보고 (${formatPureDateString(draft.referenceDate)})`;
    const inlineImage = await buildServerInlineReportImage(draft, subject, req, {
      paperStyle: "paper",
      fontStyle: "handwriting",
    });
    await sendEmailToAll(
      subject,
      buildExecutiveReportPlainText(draft),
      htmlContent,
      inlineImage
    );
    return { draft, html: htmlContent, hasReportImage: Boolean(inlineImage) };
  } catch (error) {
    console.error("Error in generateDailyReport:", error);
    throw error;
  }
}


// Helper function to check if today is a public holiday (YYYY-MM-DD)
function isHoliday(date) {
  const dateString = formatDate(date);
  // 2026년 주요 공휴일 목록 (임시)
  const holidays2026 = [
    "2026-01-01", // 신정
    "2026-02-16", // 설날 연휴
    "2026-02-17", // 설날
    "2026-02-18", // 설날 연휴
    "2026-03-01", // 삼일절
    "2026-05-05", // 어린이날
    "2026-05-24", // 부처님오신날
    "2026-05-25", // 대체공휴일
    "2026-06-06", // 현충일
    "2026-08-15", // 광복절
    "2026-08-16", // 대체공휴일
    "2026-09-24", // 추석 연휴
    "2026-09-25", // 추석
    "2026-09-26", // 추석 연휴
    "2026-10-03", // 개천절
    "2026-10-09", // 한글날
    "2026-12-25"  // 기독탄신일(크리스마스)
  ];
  return holidays2026.includes(dateString);
}

// Cron setup
// Weekly: Monday 7:00 AM KST
cron.schedule('0 7 * * 1', () => {
  console.log("Cron: Triggering Weekly Report...");
  generateWeeklyReport().catch(err => console.error("Cron Weekly Report Error:", err));
}, { timezone: "Asia/Seoul" });

// Daily: 4:50 PM KST (평일 월~금)
cron.schedule('50 16 * * 1-5', () => {
  console.log("Cron: Triggering Daily Report...");
  const today = getKSTDate();
  if (isHoliday(today)) {
    console.log("Today is a holiday. Skipping daily report.");
    return;
  }
  generateDailyReport().catch(err => console.error("Cron Daily Report Error:", err));
}, { timezone: "Asia/Seoul" });

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  // Return structured JSON errors for body-parser failures (e.g. 413 Payload Too Large or malformed JSON)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === "entity.too.large" || err?.status === 413) {
      return res.status(413).json({
        error: "요청 데이터 용량이 너무 큽니다. 기간이나 대상 파트를 좁혀 다시 시도해주세요.",
      });
    }
    if (err instanceof SyntaxError && (err as any)?.status === 400 && "body" in err) {
      return res.status(400).json({
        error: "요청 본문 JSON 형식이 올바르지 않습니다.",
      });
    }
    return next(err);
  });

  const PORT = Number(process.env.PORT) || 3000;

  app.get("/api/memory-images", (req, res) => {
    try {
      
      
      
      let targetDir = path.join(process.cwd(), 'public');
      if (process.env.NODE_ENV === "production") {
        const distDir = path.join(process.cwd(), 'dist');
        if (fs.existsSync(distDir)) {
          targetDir = distDir;
        }
      }
      
      if (!fs.existsSync(targetDir)) {
        return res.json({ images: [] });
      }
      
      const files = fs.readdirSync(targetDir);
      const imageFiles = files.filter(f => 
        /^([1-9]|1[0-9])\.png$/.test(f)
      );
      
      res.json({ images: imageFiles.map(f => `/${f}`) });
    } catch(e) {
      console.error("Error reading memory images:", e);
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/reset-password", async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) {
        return res.status(400).json({ error: "Missing email" });
      }
      if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
        return res.status(500).json({ error: "서버에 Firebase 서비스 계정 키가 설정되지 않았습니다. (FIREBASE_SERVICE_ACCOUNT 필요)" });
      }
      const userRecord = await getAdminAuth().getUserByEmail(email);
      await getAdminAuth().updateUser(userRecord.uid, {
        password: "123456789"
      });
      
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post("/api/send-email", async (req, res) => {
    try {
      const { to, subject, html } = req.body;
      if (!to || !subject || !html) {
        return res.status(400).json({ error: "Missing required fields" });
      }
      const result = await sendEmail(to, subject, html);
      if (!result.success) {
        return res.status(500).json({ error: result.error });
      }
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });

  app.post("/api/reports/draft", async (req, res) => {
    try {
      const { reportType, referenceDate, teamFilter, authorName, customContext, tasks } = req.body || {};
      const draft = await generateStructuredReportDraft({
        reportType: reportType === "weekly" ? "weekly" : "daily",
        referenceDate,
        teamFilter,
        authorName,
        customContext,
        tasksInput: Array.isArray(tasks) ? tasks : undefined,
      });
      const html = buildExecutiveReportHtml(draft, { includeCta: false });
      const plainText = buildExecutiveReportPlainText(draft);
      res.json({ success: true, draft, html, plainText });
    } catch (e: any) {
      console.error("Error in /api/reports/draft:", e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });

  app.get("/api/reports/image/:token", async (req, res) => {
    try {
      const rawToken = String(req.params.token || "").replace(/\.(?:jpg|jpeg|png)$/i, "");
      if (!/^[a-f0-9]{32}$/.test(rawToken)) {
        return res.status(400).send("Invalid image token");
      }

      const cached = REPORT_IMAGE_CACHE.get(rawToken);
      if (cached) {
        res.setHeader("Content-Type", cached.mimeType);
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        return res.send(cached.buffer);
      }

      try {
        await getFbAuth();
        const ref = doc(db, "artifacts", APP_ID, "public", "data", "report_images", rawToken);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data?.base64 === "string" && data.base64) {
            const buf = Buffer.from(data.base64, "base64");
            const mime = typeof data.mimeType === "string" ? data.mimeType : "image/jpeg";
            pruneReportImageCache();
            REPORT_IMAGE_CACHE.set(rawToken, {
              buffer: buf,
              mimeType: mime,
              createdAt: Date.now(),
            });
            res.setHeader("Content-Type", mime);
            res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
            return res.send(buf);
          }
        }
      } catch (err: any) {
        console.warn("Report image Firestore lookup failed:", err?.message || err);
      }

      return res.status(404).send("Report image not found");
    } catch (err) {
      return res.status(500).send("Failed to load report image");
    }
  });

  app.post("/api/reports/send", async (req, res) => {
    try {
      const {
        recipients,
        subject,
        html,
        plainText,
        reportImageDataUrl,
        deliveryPreference,
        reportTitle,
        periodLabel,
        paperStyle,
      } = req.body || {};
      if (!subject || !html) {
        return res.status(400).json({ error: "제목과 보고서 내용이 필요합니다." });
      }

      let targetList: string[] = [];

      if (recipients === "all") {
        await getFbAuth();
        const members = await getMembers();
        targetList = Array.from(
          new Set(
            members
              .map((m: any) => String(m?.email || "").trim())
              .filter(Boolean)
          )
        );
        if (targetList.length === 0) {
          return res.status(400).json({ error: "등록된 부서원 이메일이 없습니다." });
        }
      } else if (Array.isArray(recipients)) {
        targetList = Array.from(
          new Set(
            recipients
              .flatMap((r: any) => String(r || "").split(/[,;\s]+/))
              .map((s: string) => s.trim())
              .filter(Boolean)
          )
        );
      } else if (typeof recipients === "string" && recipients.trim()) {
        targetList = Array.from(
          new Set(
            recipients
              .split(/[,;\s]+/)
              .map((s: string) => s.trim())
              .filter(Boolean)
          )
        );
      }

      if (targetList.length === 0) {
        return res.status(400).json({ error: "수신자 이메일을 선택하거나 입력해주세요." });
      }

      const invalidEmails = targetList.filter((e) => !isValidEmailAddress(e));
      if (invalidEmails.length > 0) {
        return res.status(400).json({
          error: `이메일 형식이 올바르지 않습니다: ${invalidEmails.join(", ")}`,
        });
      }

      // Prepare inline captured report image when requested
      let inlineImage: EmailInlineImagePayload | undefined;
      if (
        deliveryPreference !== "html" &&
        typeof reportImageDataUrl === "string" &&
        reportImageDataUrl.startsWith("data:image/")
      ) {
        const match = /^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/.exec(
          reportImageDataUrl.trim()
        );
        if (match) {
          const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
          const base64 = match[2];
          const buffer = Buffer.from(base64, "base64");
          if (buffer.length > 0 && buffer.length <= 6 * 1024 * 1024) {
            const ext = mimeType === "image/png" ? "png" : "jpg";
            const cid = "hd-report-image";
            const resolvedPaper: ReportPaperStyle =
              paperStyle === "lined" || paperStyle === "plain" ? paperStyle : "paper";
            const imageHtmlWithCid = buildImageEmailHtml({
              imageSrc: `cid:${cid}`,
              reportTitle: typeof reportTitle === "string" ? reportTitle : subject,
              periodLabel: typeof periodLabel === "string" ? periodLabel : "",
              includeCta: true,
              paperStyle: resolvedPaper,
            });

            let publicImageUrl: string | undefined;
            let imageHtmlWithUrl: string | undefined;
            const publicOrigin = resolvePublicImageOrigin(req);
            if (publicOrigin) {
              const token = await storeReportImage(buffer, mimeType);
              publicImageUrl = `${publicOrigin}/api/reports/image/${token}.${ext}`;
              imageHtmlWithUrl = buildImageEmailHtml({
                imageSrc: publicImageUrl,
                reportTitle: typeof reportTitle === "string" ? reportTitle : subject,
                periodLabel: typeof periodLabel === "string" ? periodLabel : "",
                includeCta: true,
                paperStyle: resolvedPaper,
              });
            }

            inlineImage = {
              buffer,
              base64,
              mimeType,
              filename: `HD현대삼호_업무보고서.${ext}`,
              cid,
              imageHtmlWithCid,
              publicImageUrl,
              imageHtmlWithUrl,
            };
          }
        }
      }

      const sentTo: string[] = [];
      const failedTo: { email: string; error: string }[] = [];
      const methods = new Set<string>();
      const deliveryModes = new Set<string>();

      for (const email of targetList) {
        const result = await sendEmail(email, subject, html, plainText, inlineImage);
        if (result.success) {
          sentTo.push(email);
          if (result.method) methods.add(result.method);
          if (result.deliveryMode) deliveryModes.add(result.deliveryMode);
        } else {
          failedTo.push({ email, error: result.error || "발송 실패" });
        }
      }

      if (sentTo.length === 0) {
        return res.status(500).json({
          success: false,
          sentCount: 0,
          failCount: failedTo.length,
          failedTo,
          error: failedTo[0]?.error || "이메일 발송에 실패했습니다.",
        });
      }

      res.json({
        success: true,
        sentCount: sentTo.length,
        failCount: failedTo.length,
        sentTo,
        failedTo,
        methods: Array.from(methods),
        deliveryModes: Array.from(deliveryModes),
      });
    } catch (e: any) {
      console.error("Error in /api/reports/send:", e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });

  app.post("/api/reports/weekly", async (req, res) => {
    try {
      const result = await generateWeeklyReport(req);
      res.json({
        message: "Weekly report generated.",
        draft: result.draft,
        hasReportImage: result.hasReportImage,
      });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });

  app.post("/api/reports/daily", async (req, res) => {
    try {
      const result = await generateDailyReport(req);
      res.json({
        message: "Daily report generated.",
        draft: result.draft,
        hasReportImage: result.hasReportImage,
      });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });


  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
