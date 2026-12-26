// server.ts
import "dotenv/config";
import express from "express";
import fs2 from "fs";
import path2 from "path";
import crypto7 from "node:crypto";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

// serverUtils.ts
var CAIRO_TIMEZONE = "Africa/Cairo";
var CANONICAL_GRADES = [
  { code: "P1", stage: "primary", labelEn: "Primary 1", labelAr: "\u0627\u0644\u0623\u0648\u0644 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "P2", stage: "primary", labelEn: "Primary 2", labelAr: "\u0627\u0644\u062B\u0627\u0646\u064A \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "P3", stage: "primary", labelEn: "Primary 3", labelAr: "\u0627\u0644\u062B\u0627\u0644\u062B \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "P4", stage: "primary", labelEn: "Primary 4", labelAr: "\u0627\u0644\u0631\u0627\u0628\u0639 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "P5", stage: "primary", labelEn: "Primary 5", labelAr: "\u0627\u0644\u062E\u0627\u0645\u0633 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "P6", stage: "primary", labelEn: "Primary 6", labelAr: "\u0627\u0644\u0633\u0627\u062F\u0633 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A" },
  { code: "M1", stage: "preparatory", labelEn: "Preparatory 1", labelAr: "\u0627\u0644\u0623\u0648\u0644 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u064A" },
  { code: "M2", stage: "preparatory", labelEn: "Preparatory 2", labelAr: "\u0627\u0644\u062B\u0627\u0646\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u064A" },
  { code: "M3", stage: "preparatory", labelEn: "Preparatory 3", labelAr: "\u0627\u0644\u062B\u0627\u0644\u062B \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u064A" },
  { code: "S1", stage: "secondary", labelEn: "Secondary 1", labelAr: "\u0627\u0644\u0623\u0648\u0644 \u0627\u0644\u062B\u0627\u0646\u0648\u064A" },
  { code: "S2", stage: "secondary", labelEn: "Secondary 2", labelAr: "\u0627\u0644\u062B\u0627\u0646\u064A \u0627\u0644\u062B\u0627\u0646\u0648\u064A" },
  { code: "S3", stage: "secondary", labelEn: "Secondary 3", labelAr: "\u0627\u0644\u062B\u0627\u0644\u062B \u0627\u0644\u062B\u0627\u0646\u0648\u064A" }
];
var VALID_GRADE_CODES = new Set(CANONICAL_GRADES.map((g) => g.code));
function getStageForGrade(gradeCode) {
  const found = CANONICAL_GRADES.find((g) => g.code === String(gradeCode || "").trim().toUpperCase());
  return found ? found.stage : null;
}
function zonedDateTimeToUtcMs(dateStr, timeHHMM = "00:00", timeZone = CAIRO_TIMEZONE) {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || "").trim());
  const tMatch = /^(\d{1,2}):(\d{2})$/.exec((timeHHMM || "").trim());
  const now = /* @__PURE__ */ new Date();
  const year = dMatch ? Number(dMatch[1]) : now.getUTCFullYear();
  const month = dMatch ? Number(dMatch[2]) : now.getUTCMonth() + 1;
  const day = dMatch ? Number(dMatch[3]) : now.getUTCDate();
  const hour = tMatch ? Math.min(23, Math.max(0, Number(tMatch[1]))) : 0;
  const minute = tMatch ? Math.min(59, Math.max(0, Number(tMatch[2]))) : 0;
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = targetAsUtc - 2 * 60 * 60 * 1e3;
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  for (let i = 0; i < 3; i++) {
    const parts = dtf.formatToParts(new Date(guess));
    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = Number(p.value);
    }
    const h = map.hour === 24 ? 0 : map.hour;
    const shownUtc = Date.UTC(map.year, (map.month || 1) - 1, map.day || 1, h || 0, map.minute || 0, 0, 0);
    const diff = targetAsUtc - shownUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}
function parseCairoScheduleDateTime(raw, endOfDayIfDateOnly = false) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
  }
  const dtMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})(?::\d{2})?$/.exec(s);
  if (dtMatch) {
    return zonedDateTimeToUtcMs(dtMatch[1], dtMatch[2], CAIRO_TIMEZONE);
  }
  const dMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(s);
  if (dMatch) {
    return zonedDateTimeToUtcMs(dMatch[1], endOfDayIfDateOnly ? "23:59" : "00:00", CAIRO_TIMEZONE);
  }
  const fallback = Date.parse(s);
  return Number.isFinite(fallback) ? fallback : null;
}
function isWindowOpenCairo(enabled, openAt, closeAt, nowMs = Date.now()) {
  if (!enabled) return false;
  const openMs = parseCairoScheduleDateTime(openAt, false);
  const closeMs = parseCairoScheduleDateTime(closeAt, true);
  if (openMs !== null && nowMs < openMs) return false;
  if (closeMs !== null && nowMs > closeMs) return false;
  return true;
}
function sanitizeHttpUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}
var DEFAULT_EVALUATION_QUESTIONS = [
  {
    id: "clarity",
    coreKey: "clarity",
    labelAr: "\u0648\u0636\u0648\u062D \u0627\u0644\u0634\u0631\u062D",
    labelEn: "Clarity of Explanation",
    required: true,
    enabled: true,
    order: 1
  },
  {
    id: "subjectKnowledge",
    coreKey: "subjectKnowledge",
    labelAr: "\u0625\u0644\u0645\u0627\u0645 \u0627\u0644\u0645\u062F\u0631\u0628 \u0628\u0627\u0644\u0645\u0648\u0636\u0648\u0639",
    labelEn: "Subject Knowledge",
    required: true,
    enabled: true,
    order: 2
  },
  {
    id: "communication",
    coreKey: "communication",
    labelAr: "\u0627\u0644\u062A\u0641\u0627\u0639\u0644 \u0648\u0623\u0633\u0644\u0648\u0628 \u0627\u0644\u062A\u0648\u0627\u0635\u0644",
    labelEn: "Communication & Engagement",
    required: true,
    enabled: true,
    order: 3
  },
  {
    id: "organization",
    coreKey: "organization",
    labelAr: "\u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0648\u0631\u0634\u0629 \u0648\u0627\u0644\u0648\u0642\u062A",
    labelEn: "Workshop Organization",
    required: true,
    enabled: true,
    order: 4
  },
  {
    id: "questionHandling",
    coreKey: "questionHandling",
    labelAr: "\u0627\u0644\u0625\u062C\u0627\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u0623\u0633\u0626\u0644\u0629",
    labelEn: "Handling Questions",
    required: true,
    enabled: true,
    order: 5
  },
  {
    id: "overallExperience",
    coreKey: "overallExperience",
    labelAr: "\u0627\u0644\u062A\u062C\u0631\u0628\u0629 \u0627\u0644\u0639\u0627\u0645\u0629",
    labelEn: "Overall Experience",
    required: true,
    enabled: true,
    order: 6
  }
];
function sanitizeEvaluationQuestions(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_EVALUATION_QUESTIONS;
  }
  const seen = /* @__PURE__ */ new Set();
  const cleaned = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const rec = item;
    const id = String(rec.id || `q_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
    if (!id || seen.has(id)) return;
    seen.add(id);
    const labelAr = String(rec.labelAr || rec.labelEn || "").trim().slice(0, 180);
    const labelEn = String(rec.labelEn || rec.labelAr || "").trim().slice(0, 180);
    if (!labelAr && !labelEn) return;
    cleaned.push({
      id,
      coreKey: typeof rec.coreKey === "string" && rec.coreKey ? rec.coreKey : id,
      labelAr: labelAr || labelEn,
      labelEn: labelEn || labelAr,
      required: typeof rec.required === "boolean" ? rec.required : true,
      enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
      order: Number.isFinite(Number(rec.order)) ? Number(rec.order) : idx + 1
    });
  });
  if (cleaned.length === 0) return DEFAULT_EVALUATION_QUESTIONS;
  return cleaned.sort((a, b) => a.order - b.order);
}

// serverPlatformRoutes.ts
import crypto from "node:crypto";
var DEFAULT_PLATFORM_CONFIG = {
  groupInviteLink: "",
  groupInviteEnabled: false,
  membershipOpen: false,
  membershipOpenAt: null,
  membershipCloseAt: null,
  membershipTitleAr: "\u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 Hacktivators",
  membershipTitleEn: "Join Hacktivators",
  membershipDescAr: "\u0642\u062F\u0651\u0645 \u0644\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 \u0627\u0644\u062A\u0646\u0638\u064A\u0645 \u0648\u0627\u0644\u062A\u062F\u0631\u064A\u0628 \u0648\u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0641\u064A Hacktivators.",
  membershipDescEn: "Apply to join the Hacktivators organizing, mentoring, and technical team.",
  competitionEnabled: false,
  competitionNameAr: "",
  competitionNameEn: "",
  competitionUrl: "",
  competitionStartAt: null,
  competitionEndAt: null,
  academyEnabled: false,
  academyOpenAt: null,
  academyCloseAt: null,
  academyNameAr: "TEKVORY",
  academyNameEn: "TEKVORY",
  academyLogoUrl: null,
  academyLogoPath: null,
  updatedAt: ""
};
function normalizeTekvoryName(val) {
  const s = String(val || "TEKVORY").replace(/TEKVORY\s+Academy/gi, "TEKVORY").trim();
  return s || "TEKVORY";
}
function cleanDoc(doc) {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}
function sanitizeMediaOrHttpUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (/^\/api\/media\/photo\/[a-zA-Z0-9_-]{3,80}$/.test(s)) {
    return s;
  }
  return sanitizeHttpUrl(s);
}
function isGoogleDriveHost(hostname) {
  const h = hostname.toLowerCase();
  return h === "drive.google.com" || h === "docs.google.com";
}
function extractGoogleDriveFileIdServer(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (!isGoogleDriveHost(u.hostname)) return { isDrive: false, fileId: null };
    if (u.pathname.includes("/folders/")) return { isDrive: true, fileId: null, isFolder: true };
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
    if (m && m[1]) return { isDrive: true, fileId: m[1] };
    const qId = u.searchParams.get("id");
    if (qId && /^[a-zA-Z0-9_-]{10,120}$/.test(qId)) return { isDrive: true, fileId: qId };
    return { isDrive: true, fileId: null };
  } catch {
    return { isDrive: false, fileId: null };
  }
}
async function probeGoogleDriveAccess(fileId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; HacktivatorsMediaCheck/1.0)"
      }
    });
    if (res.status === 404) return "not_found";
    if (res.status === 401 || res.status === 403) return "permission_required";
    const location = res.headers.get("location") || "";
    if (res.status >= 300 && res.status < 400 && location.includes("accounts.google.com")) {
      return "permission_required";
    }
    if (res.status === 200) {
      const html = (await res.text()).slice(0, 6e3);
      if (html.includes("accounts.google.com/ServiceLogin") || html.includes("You need access") || html.includes("Request access")) {
        return "permission_required";
      }
      return "accessible";
    }
    return "unknown";
  } catch {
    return "unknown";
  } finally {
    clearTimeout(timer);
  }
}
function evaluateEventStatus(evt, nowMs = Date.now()) {
  const manualStatus = String(evt.status || "draft");
  const startMs = parseCairoScheduleDateTime(evt.startDate, false);
  const endMs = parseCairoScheduleDateTime(evt.endDate, true);
  let effectiveStatus = manualStatus;
  if (manualStatus === "archived" || manualStatus === "inactive" || manualStatus === "draft") {
    effectiveStatus = manualStatus;
  } else if (manualStatus === "active") {
    if (endMs !== null && nowMs > endMs) {
      effectiveStatus = "inactive";
    } else if (startMs !== null && nowMs < startMs) {
      effectiveStatus = "upcoming";
    } else {
      effectiveStatus = "active";
    }
  }
  const canAcceptByStatus = manualStatus === "active" && (endMs === null || nowMs <= endMs);
  const effectiveApplicationsOpen = canAcceptByStatus && isWindowOpenCairo(Boolean(evt.applicationsEnabled), evt.appOpenDate, evt.appCloseDate, nowMs);
  return {
    effectiveStatus,
    effectiveApplicationsOpen
  };
}
function resolveDynamicIdentity(params) {
  const nowMs = params.nowMs ?? Date.now();
  const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...params.platformCfg };
  const competitionActive = Boolean(cfg.competitionEnabled) && Boolean(sanitizeHttpUrl(cfg.competitionUrl)) && isWindowOpenCairo(true, cfg.competitionStartAt, cfg.competitionEndAt, nowMs);
  const activePhysicalEvent = params.events.find((e) => {
    if (e.status !== "active") return false;
    const startMs = parseCairoScheduleDateTime(e.startDate, false);
    const endMs = parseCairoScheduleDateTime(e.endDate, true);
    if (startMs !== null && nowMs < startMs) return false;
    if (endMs !== null && nowMs > endMs) return false;
    return true;
  }) || null;
  const membershipOpenNow = isWindowOpenCairo(
    Boolean(cfg.membershipOpen),
    cfg.membershipOpenAt,
    cfg.membershipCloseAt,
    nowMs
  );
  const academyActiveNow = isWindowOpenCairo(
    Boolean(cfg.academyEnabled),
    cfg.academyOpenAt,
    cfg.academyCloseAt,
    nowMs
  );
  if (competitionActive && (cfg.competitionNameEn || cfg.competitionNameAr)) {
    return {
      mode: "competition",
      nameEn: String(cfg.competitionNameEn || cfg.competitionNameAr).trim() || "Hacktivators",
      nameAr: String(cfg.competitionNameAr || cfg.competitionNameEn).trim() || "Hacktivators",
      competitionActive: true,
      membershipOpenNow,
      academyActiveNow,
      activeEventId: activePhysicalEvent ? String(activePhysicalEvent.id) : null
    };
  }
  if (activePhysicalEvent) {
    return {
      mode: "event",
      nameEn: String(activePhysicalEvent.nameEn || activePhysicalEvent.nameAr || "Hacktivators").trim(),
      nameAr: String(activePhysicalEvent.nameAr || activePhysicalEvent.nameEn || "Hacktivators").trim(),
      competitionActive: false,
      membershipOpenNow,
      academyActiveNow,
      activeEventId: String(activePhysicalEvent.id)
    };
  }
  if (membershipOpenNow) {
    return {
      mode: "membership",
      nameEn: "Join Hacktivators",
      nameAr: "\u0627\u0646\u0636\u0645 \u0625\u0644\u0649 Hacktivators",
      competitionActive: false,
      membershipOpenNow: true,
      academyActiveNow,
      activeEventId: null
    };
  }
  if (academyActiveNow) {
    return {
      mode: "academy",
      nameEn: normalizeTekvoryName(cfg.academyNameEn),
      nameAr: normalizeTekvoryName(cfg.academyNameAr),
      competitionActive: false,
      membershipOpenNow: false,
      academyActiveNow: true,
      activeEventId: null
    };
  }
  return {
    mode: "normal",
    nameEn: "Hacktivators",
    nameAr: "\u0647\u0627\u0643\u062A\u064A\u0641\u064A\u062A\u0648\u0631\u0632",
    competitionActive: false,
    membershipOpenNow: false,
    academyActiveNow: false,
    activeEventId: null
  };
}
function registerPlatformRoutes(app, deps) {
  const {
    verifyAdminRequest: verifyAdminRequest2,
    getServerAdminProofHash: getServerAdminProofHash2,
    getFirestoreBase: getFirestoreBase2,
    fetchFsDoc: fetchFsDoc2,
    listFsCollection: listFsCollection2,
    commitWithAdminReceipt: commitWithAdminReceipt2,
    toFsFields: toFsFields2,
    normalizeE164Phone: normalizeE164Phone2,
    isValidE164Phone: isValidE164Phone2,
    phonesMatch: phonesMatch2
  } = deps;
  async function requireAdminProof(req, res) {
    const authCheck = await verifyAdminRequest2(req);
    if (!authCheck.authorized || !authCheck.proofHash) {
      res.status(401).json({ error: "Unauthorized administrator request." });
      return null;
    }
    return authCheck;
  }
  app.get("/api/platform/state", async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const [platformDoc, events, courses] = await Promise.all([
        fetchFsDoc2("adminSettings/platformConfig"),
        listFsCollection2("events"),
        listFsCollection2("academyCourses")
      ]);
      const nowMs = Date.now();
      const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...platformDoc || {} };
      const cleanedEvents = events.map(cleanDoc).map((e) => ({
        ...e,
        ...evaluateEventStatus(e, nowMs)
      }));
      const activeIdentity = resolveDynamicIdentity({
        platformCfg: cfg,
        events: cleanedEvents,
        nowMs
      });
      const competitionUrl = sanitizeHttpUrl(cfg.competitionUrl);
      const competitionActive = Boolean(cfg.competitionEnabled) && Boolean(competitionUrl) && isWindowOpenCairo(true, cfg.competitionStartAt, cfg.competitionEndAt, nowMs);
      const openMembership = isWindowOpenCairo(
        Boolean(cfg.membershipOpen),
        cfg.membershipOpenAt,
        cfg.membershipCloseAt,
        nowMs
      );
      const academyActive = isWindowOpenCairo(
        Boolean(cfg.academyEnabled),
        cfg.academyOpenAt,
        cfg.academyCloseAt,
        nowMs
      );
      const openEvents = cleanedEvents.filter((e) => e.effectiveApplicationsOpen);
      const openEventsCount = openEvents.length;
      const openEventId = activeIdentity.activeEventId && openEvents.some((e) => String(e.id) === activeIdentity.activeEventId) ? activeIdentity.activeEventId : openEvents[0] ? String(openEvents[0].id) : null;
      const runningPhysicalEvent = cleanedEvents.find((e) => {
        if (e.status !== "active") return false;
        const startMs = parseCairoScheduleDateTime(e.startDate, false);
        const endMs = parseCairoScheduleDateTime(e.endDate, true);
        if (startMs !== null && nowMs < startMs) return false;
        if (endMs !== null && nowMs > endMs) return false;
        return true;
      }) || null;
      const activeUpcomingEvent = runningPhysicalEvent || cleanedEvents.find((e) => {
        if (e.status !== "active") return false;
        const endMs = parseCairoScheduleDateTime(e.endDate, true);
        if (endMs !== null && nowMs > endMs) return false;
        return Boolean(e.effectiveApplicationsOpen || e.startDate || e.endDate);
      }) || null;
      const publishedCoursesCount = courses.filter((c) => c.published && c.active).length;
      return res.json({
        timezone: CAIRO_TIMEZONE,
        serverTime: nowMs,
        activeIdentity,
        hasRunningEvent: Boolean(runningPhysicalEvent),
        runningEvent: runningPhysicalEvent ? {
          id: String(runningPhysicalEvent.id),
          nameAr: String(runningPhysicalEvent.nameAr || runningPhysicalEvent.nameEn || ""),
          nameEn: String(runningPhysicalEvent.nameEn || runningPhysicalEvent.nameAr || "")
        } : null,
        activeEvent: activeUpcomingEvent ? {
          id: String(activeUpcomingEvent.id),
          nameAr: String(activeUpcomingEvent.nameAr || activeUpcomingEvent.nameEn || ""),
          nameEn: String(activeUpcomingEvent.nameEn || activeUpcomingEvent.nameAr || ""),
          descriptionAr: String(activeUpcomingEvent.descriptionAr || ""),
          descriptionEn: String(activeUpcomingEvent.descriptionEn || ""),
          locationAr: String(activeUpcomingEvent.locationAr || ""),
          locationEn: String(activeUpcomingEvent.locationEn || ""),
          startDate: activeUpcomingEvent.startDate || null,
          endDate: activeUpcomingEvent.endDate || null,
          appOpenDate: activeUpcomingEvent.appOpenDate || null,
          appCloseDate: activeUpcomingEvent.appCloseDate || null,
          effectiveStatus: String(activeUpcomingEvent.effectiveStatus || activeUpcomingEvent.status || "active"),
          effectiveApplicationsOpen: Boolean(activeUpcomingEvent.effectiveApplicationsOpen)
        } : null,
        openEventId,
        membership: {
          open: openMembership,
          manualOpen: Boolean(cfg.membershipOpen),
          openAt: cfg.membershipOpenAt || null,
          closeAt: cfg.membershipCloseAt || null,
          titleAr: cfg.membershipTitleAr,
          titleEn: cfg.membershipTitleEn,
          descAr: cfg.membershipDescAr,
          descEn: cfg.membershipDescEn
        },
        competition: {
          active: competitionActive,
          enabled: Boolean(cfg.competitionEnabled),
          nameAr: cfg.competitionNameAr || "",
          nameEn: cfg.competitionNameEn || "",
          url: competitionActive ? competitionUrl : "",
          startAt: cfg.competitionStartAt || null,
          endAt: cfg.competitionEndAt || null
        },
        academy: {
          active: academyActive,
          enabled: Boolean(cfg.academyEnabled),
          openAt: cfg.academyOpenAt || null,
          closeAt: cfg.academyCloseAt || null,
          nameAr: normalizeTekvoryName(cfg.academyNameAr),
          nameEn: normalizeTekvoryName(cfg.academyNameEn),
          logoUrl: cfg.academyLogoUrl || null,
          publishedCoursesCount
        },
        groupInvite: {
          enabled: Boolean(cfg.groupInviteEnabled && sanitizeHttpUrl(cfg.groupInviteLink)),
          link: cfg.groupInviteEnabled && sanitizeHttpUrl(cfg.groupInviteLink) ? sanitizeHttpUrl(cfg.groupInviteLink) : ""
        },
        openEventsCount
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to resolve platform state." });
    }
  });
  app.get("/api/admin/platform/settings", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const doc = await fetchFsDoc2("adminSettings/platformConfig");
      return res.json({
        config: { ...DEFAULT_PLATFORM_CONFIG, ...doc ? cleanDoc(doc) : {} },
        timezone: CAIRO_TIMEZONE
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load platform settings." });
    }
  });
  app.put("/api/admin/platform/settings", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const existing = await fetchFsDoc2("adminSettings/platformConfig") || {};
      const body = req.body || {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let nextInviteLink = body.groupInviteLink !== void 0 ? String(body.groupInviteLink || "").trim() : String(existing.groupInviteLink || "");
      if (nextInviteLink && !sanitizeHttpUrl(nextInviteLink)) {
        return res.status(400).json({ error: "INVALID_INVITE_URL" });
      }
      nextInviteLink = nextInviteLink ? sanitizeHttpUrl(nextInviteLink) : "";
      let nextCompetitionUrl = body.competitionUrl !== void 0 ? String(body.competitionUrl || "").trim() : String(existing.competitionUrl || "");
      if (nextCompetitionUrl && !sanitizeHttpUrl(nextCompetitionUrl)) {
        return res.status(400).json({ error: "INVALID_COMPETITION_URL" });
      }
      nextCompetitionUrl = nextCompetitionUrl ? sanitizeHttpUrl(nextCompetitionUrl) : "";
      const nextCfg = {
        ...DEFAULT_PLATFORM_CONFIG,
        ...cleanDoc(existing),
        groupInviteLink: nextInviteLink,
        groupInviteEnabled: typeof body.groupInviteEnabled === "boolean" ? body.groupInviteEnabled : Boolean(existing.groupInviteEnabled),
        membershipOpen: typeof body.membershipOpen === "boolean" ? body.membershipOpen : Boolean(existing.membershipOpen),
        membershipOpenAt: body.membershipOpenAt !== void 0 ? body.membershipOpenAt ? String(body.membershipOpenAt).trim() : null : existing.membershipOpenAt ?? null,
        membershipCloseAt: body.membershipCloseAt !== void 0 ? body.membershipCloseAt ? String(body.membershipCloseAt).trim() : null : existing.membershipCloseAt ?? null,
        membershipTitleAr: body.membershipTitleAr !== void 0 ? String(body.membershipTitleAr).trim().slice(0, 160) || DEFAULT_PLATFORM_CONFIG.membershipTitleAr : existing.membershipTitleAr || DEFAULT_PLATFORM_CONFIG.membershipTitleAr,
        membershipTitleEn: body.membershipTitleEn !== void 0 ? String(body.membershipTitleEn).trim().slice(0, 160) || DEFAULT_PLATFORM_CONFIG.membershipTitleEn : existing.membershipTitleEn || DEFAULT_PLATFORM_CONFIG.membershipTitleEn,
        membershipDescAr: body.membershipDescAr !== void 0 ? String(body.membershipDescAr).trim().slice(0, 1e3) || DEFAULT_PLATFORM_CONFIG.membershipDescAr : existing.membershipDescAr || DEFAULT_PLATFORM_CONFIG.membershipDescAr,
        membershipDescEn: body.membershipDescEn !== void 0 ? String(body.membershipDescEn).trim().slice(0, 1e3) || DEFAULT_PLATFORM_CONFIG.membershipDescEn : existing.membershipDescEn || DEFAULT_PLATFORM_CONFIG.membershipDescEn,
        competitionEnabled: typeof body.competitionEnabled === "boolean" ? body.competitionEnabled : Boolean(existing.competitionEnabled),
        competitionNameAr: body.competitionNameAr !== void 0 ? String(body.competitionNameAr).trim().slice(0, 160) : existing.competitionNameAr || "",
        competitionNameEn: body.competitionNameEn !== void 0 ? String(body.competitionNameEn).trim().slice(0, 160) : existing.competitionNameEn || "",
        competitionUrl: nextCompetitionUrl,
        competitionStartAt: body.competitionStartAt !== void 0 ? body.competitionStartAt ? String(body.competitionStartAt).trim() : null : existing.competitionStartAt ?? null,
        competitionEndAt: body.competitionEndAt !== void 0 ? body.competitionEndAt ? String(body.competitionEndAt).trim() : null : existing.competitionEndAt ?? null,
        academyEnabled: typeof body.academyEnabled === "boolean" ? body.academyEnabled : Boolean(existing.academyEnabled),
        academyOpenAt: body.academyOpenAt !== void 0 ? body.academyOpenAt ? String(body.academyOpenAt).trim() : null : existing.academyOpenAt ?? null,
        academyCloseAt: body.academyCloseAt !== void 0 ? body.academyCloseAt ? String(body.academyCloseAt).trim() : null : existing.academyCloseAt ?? null,
        academyNameAr: body.academyNameAr !== void 0 ? normalizeTekvoryName(body.academyNameAr).slice(0, 160) : normalizeTekvoryName(existing.academyNameAr),
        academyNameEn: body.academyNameEn !== void 0 ? normalizeTekvoryName(body.academyNameEn).slice(0, 160) : normalizeTekvoryName(existing.academyNameEn),
        academyLogoUrl: body.academyLogoUrl !== void 0 ? body.academyLogoUrl ? sanitizeHttpUrl(body.academyLogoUrl) || (String(body.academyLogoUrl).startsWith("data:image/") ? String(body.academyLogoUrl).slice(0, 9e5) : null) : null : existing.academyLogoUrl ?? null,
        academyLogoPath: body.academyLogoPath !== void 0 ? body.academyLogoPath ? String(body.academyLogoPath).trim().slice(0, 300) : null : existing.academyLogoPath ?? null,
        updatedAt: nowIso
      };
      if (nextCfg.competitionEnabled && !nextCfg.competitionUrl) {
        return res.status(400).json({ error: "Competition URL is required when competition mode is enabled." });
      }
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [
          {
            update: {
              name: `${basePath}/adminSettings/platformConfig`,
              fields: toFsFields2(nextCfg)
            }
          }
        ],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to save platform settings." });
      return res.json({ success: true, config: nextCfg });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save platform settings." });
    }
  });
  app.post("/api/membership/apply", async (req, res) => {
    try {
      const [platformDoc, existingApps, proofHash] = await Promise.all([
        fetchFsDoc2("adminSettings/platformConfig"),
        listFsCollection2("teamApplications"),
        getServerAdminProofHash2()
      ]);
      if (!proofHash) return res.status(503).json({ error: "SECURITY_UNAVAILABLE" });
      const cfg = { ...DEFAULT_PLATFORM_CONFIG, ...platformDoc || {} };
      if (!isWindowOpenCairo(Boolean(cfg.membershipOpen), cfg.membershipOpenAt, cfg.membershipCloseAt)) {
        return res.status(403).json({ error: "MEMBERSHIP_CLOSED" });
      }
      const body = req.body || {};
      const fullName = String(body.fullName || "").trim().slice(0, 120);
      const phone = normalizeE164Phone2(String(body.phone || ""));
      const email = String(body.email || "").trim().slice(0, 160);
      const stage = String(body.stage || "").trim().slice(0, 40);
      const grade = String(body.grade || "").trim().slice(0, 40);
      const age = Number(body.age);
      const roleInterest = String(body.roleInterest || "").trim().slice(0, 160);
      const skills = String(body.skills || "").trim().slice(0, 1e3);
      const motivation = String(body.motivation || "").trim().slice(0, 1500);
      if (fullName.length < 2) return res.status(400).json({ error: "INVALID_NAME" });
      if (!isValidE164Phone2(phone)) return res.status(400).json({ error: "INVALID_PHONE" });
      if (!Number.isInteger(age) || age < 8 || age > 60) return res.status(400).json({ error: "INVALID_AGE" });
      if (!roleInterest) return res.status(400).json({ error: "ROLE_INTEREST_REQUIRED" });
      const dup = existingApps.find((a) => phonesMatch2(a.phone, phone));
      if (dup) return res.status(409).json({ error: "DUPLICATE_MEMBERSHIP_APPLICATION" });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const id = `tapp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
      const payload = {
        id,
        fullName,
        phone,
        email,
        stage,
        grade,
        age,
        roleInterest,
        skills,
        motivation,
        status: "pending",
        interviewed: false,
        interviewedAt: null,
        interviewedBy: null,
        acceptedMemberId: null,
        acceptedAt: null,
        interviewSchedule: null,
        adminNotes: "",
        submittedAt: nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to submit membership application." });
      return res.status(201).json({ success: true, application: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to submit membership application." });
    }
  });
  function mapRoleInterestToTeamRole(roleInterest) {
    const clean = String(roleInterest || "").trim().slice(0, 160);
    const map = {
      "Technical / Programming": { roleAr: "\u0627\u0644\u062A\u0642\u0646\u064A \u0648\u0627\u0644\u0628\u0631\u0645\u062C\u0629", roleEn: "Technical / Programming" },
      "Media & Design": { roleAr: "\u0627\u0644\u0645\u064A\u062F\u064A\u0627 \u0648\u0627\u0644\u062A\u0635\u0645\u064A\u0645", roleEn: "Media & Design" },
      "Organization & Operations": { roleAr: "\u0627\u0644\u062A\u0646\u0638\u064A\u0645 \u0648\u0627\u0644\u0625\u062F\u0627\u0631\u0629", roleEn: "Organization & Operations" },
      "PR & Marketing": { roleAr: "\u0627\u0644\u0639\u0644\u0627\u0642\u0627\u062A \u0627\u0644\u0639\u0627\u0645\u0629 \u0648\u0627\u0644\u062A\u0633\u0648\u064A\u0642", roleEn: "PR & Marketing" },
      "Instructor / Mentor": { roleAr: "\u0645\u062F\u0631\u0628 / \u0645\u0631\u0634\u062F \u0637\u0644\u0627\u0628\u064A", roleEn: "Instructor / Mentor" }
    };
    return map[clean] || { roleAr: clean || "\u0639\u0636\u0648 \u0641\u0631\u064A\u0642", roleEn: clean || "Team Member" };
  }
  async function executeAcceptApplication(appId, proofHash, authHeader) {
    const existing = await fetchFsDoc2(`teamApplications/${encodeURIComponent(appId)}`);
    if (!existing) return { ok: false, statusCode: 404, error: "Application not found." };
    const cleanedApp = cleanDoc(existing);
    const members = (await listFsCollection2("teamMembers")).map(cleanDoc);
    const safeSuffix = appId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 56);
    const deterministicMemberId = `tm_app_${safeSuffix}`;
    const existingMember = members.find(
      (m) => cleanedApp.acceptedMemberId && m.id === cleanedApp.acceptedMemberId || String(m.sourceApplicationId || "") === appId || m.id === deterministicMemberId
    ) || null;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const maxOrder = members.reduce((max, m) => Math.max(max, Number(m.order || 0)), 0);
    const mappedRole = mapRoleInterestToTeamRole(String(cleanedApp.roleInterest || ""));
    const memberId = existingMember?.id || deterministicMemberId;
    const memberPayload = {
      id: memberId,
      nameAr: String(existingMember?.nameAr || cleanedApp.fullName || "").trim().slice(0, 120),
      nameEn: String(existingMember?.nameEn || cleanedApp.fullName || "").trim().slice(0, 120),
      roleAr: String(existingMember?.roleAr || mappedRole.roleAr).trim().slice(0, 160),
      roleEn: String(existingMember?.roleEn || mappedRole.roleEn).trim().slice(0, 160),
      isLeader: typeof existingMember?.isLeader === "boolean" ? existingMember.isLeader : false,
      isDepartmentHead: typeof existingMember?.isDepartmentHead === "boolean" ? existingMember.isDepartmentHead : false,
      departmentAr: existingMember?.departmentAr ? String(existingMember.departmentAr).slice(0, 120) : "",
      departmentEn: existingMember?.departmentEn ? String(existingMember.departmentEn).slice(0, 120) : "",
      sourceApplicationId: appId,
      order: existingMember && Number.isFinite(Number(existingMember.order)) ? Number(existingMember.order) : maxOrder + 1,
      createdAt: existingMember?.createdAt || nowIso,
      updatedAt: nowIso
    };
    const updatedApp = {
      ...cleanedApp,
      status: cleanedApp.status === "second_stage_interview" ? "second_stage_interview" : "accepted",
      acceptedMemberId: memberId,
      acceptedAt: cleanedApp.acceptedAt || nowIso,
      updatedAt: nowIso
    };
    const { basePath } = getFirestoreBase2();
    const result = await commitWithAdminReceipt2(
      [
        { update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(updatedApp) } },
        { update: { name: `${basePath}/teamMembers/${encodeURIComponent(memberId)}`, fields: toFsFields2(memberPayload) } }
      ],
      proofHash,
      authHeader
    );
    if (!result.ok) return { ok: false, statusCode: 502, error: result.error || "Failed to accept application." };
    return { ok: true, application: updatedApp, member: memberPayload };
  }
  async function executeRejectAndDeleteApplication(appId, proofHash, authHeader) {
    const [existing, rawMembers] = await Promise.all([
      fetchFsDoc2(`teamApplications/${encodeURIComponent(appId)}`),
      listFsCollection2("teamMembers")
    ]);
    const { basePath } = getFirestoreBase2();
    const writes = [
      { delete: `${basePath}/teamApplications/${encodeURIComponent(appId)}` }
    ];
    const safeSuffix = appId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 56);
    const deterministicMemberId = `tm_app_${safeSuffix}`;
    const acceptedMemberId = existing?.acceptedMemberId ? String(existing.acceptedMemberId) : "";
    const removedMemberIds = [];
    for (const m of rawMembers.map(cleanDoc)) {
      if (acceptedMemberId && m.id === acceptedMemberId || String(m.sourceApplicationId || "") === appId || m.id === deterministicMemberId) {
        removedMemberIds.push(String(m.id));
        writes.push({ delete: `${basePath}/teamMembers/${encodeURIComponent(String(m.id))}` });
      }
    }
    const result = await commitWithAdminReceipt2(writes, proofHash, authHeader);
    if (!result.ok) {
      return { ok: false, statusCode: 502, error: result.error || "Failed to reject application.", removedMemberIds: [] };
    }
    return { ok: true, removedMemberIds };
  }
  app.get("/api/admin/membership/applications", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection2("teamApplications");
      const cleaned = docs.map(cleanDoc).sort((a, b) => Date.parse(String(b.submittedAt || "0")) - Date.parse(String(a.submittedAt || "0")));
      return res.json({ applications: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load membership applications." });
    }
  });
  app.post("/api/admin/membership/applications/:id/accept", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const outcome = await executeAcceptApplication(appId, auth.proofHash, req.header("authorization"));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, application: outcome.application, member: outcome.member });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to accept application." });
    }
  });
  app.post("/api/admin/membership/applications/:id/reject", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash, req.header("authorization"));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to reject application." });
    }
  });
  app.patch("/api/admin/membership/applications/:id/interview", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: "Application not found." });
      const body = req.body || {};
      const interviewed = typeof body.interviewed === "boolean" ? body.interviewed : true;
      const interviewerName = String(body.interviewerName || "").trim().slice(0, 120);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updated = {
        ...cleanDoc(existing),
        interviewed,
        interviewedAt: interviewed ? nowIso : null,
        interviewedBy: interviewed ? interviewerName || "Authorized Interviewer" : null,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(updated) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update interview status." });
    }
  });
  app.put("/api/admin/membership/applications/:id/schedule-interview", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: "Application not found." });
      const cleanedApp = cleanDoc(existing);
      if (cleanedApp.status === "rejected") {
        return res.status(400).json({
          error: "APPLICANT_REJECTED",
          message: "Rejected applications cannot be scheduled for an interview."
        });
      }
      const body = req.body || {};
      const day = Number(body.day);
      const month = Number(body.month);
      const year = Number(body.year);
      const rawTime = String(body.time || "").trim();
      const meetingUrl = sanitizeHttpUrl(body.meetingUrl);
      const interviewerNameRaw = body.interviewerName !== void 0 ? String(body.interviewerName || "").trim().slice(0, 120) : "";
      const interviewerName = interviewerNameRaw || null;
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return res.status(400).json({ error: "Invalid interview day (1-31)." });
      }
      if (!Number.isInteger(month) || month < 1 || month > 12) {
        return res.status(400).json({ error: "Invalid interview month (1-12)." });
      }
      if (!Number.isInteger(year) || year < 2024 || year > 2050) {
        return res.status(400).json({ error: "Invalid interview year (2024-2050)." });
      }
      const checkDate = new Date(Date.UTC(year, month - 1, day));
      if (checkDate.getUTCFullYear() !== year || checkDate.getUTCMonth() !== month - 1 || checkDate.getUTCDate() !== day) {
        return res.status(400).json({ error: "Invalid calendar date for the selected month/year." });
      }
      if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(rawTime)) {
        return res.status(400).json({ error: "Invalid interview time format (expected HH:MM)." });
      }
      let validHost = false;
      try {
        if (meetingUrl) {
          const parsedUrl = new URL(meetingUrl);
          validHost = Boolean(parsedUrl.hostname && parsedUrl.hostname.includes("."));
        }
      } catch {
        validHost = false;
      }
      if (!meetingUrl || !validHost || meetingUrl.length > 600) {
        return res.status(400).json({ error: "Please provide a valid http(s) meeting URL (Google Meet, Zoom, etc.)." });
      }
      const rawCountryCode = String(body.whatsappCountryCode || "").trim();
      const whatsappCountryCode = rawCountryCode && /^\+\d{1,4}$/.test(rawCountryCode) ? rawCountryCode : null;
      const rawWaPhone = String(body.whatsappPhone || "").trim();
      let whatsappPhone = null;
      if (rawWaPhone) {
        const normalizedWa = rawWaPhone.startsWith("+") ? rawWaPhone.replace(/[^\d+]/g, "") : normalizeE164Phone2(rawWaPhone);
        if (!/^\+[1-9]\d{6,14}$/.test(normalizedWa)) {
          return res.status(400).json({ error: "Invalid international WhatsApp phone number." });
        }
        whatsappPhone = normalizedWa;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const time = rawTime.length === 4 ? `0${rawTime}` : rawTime;
      const updated = {
        ...cleanedApp,
        status: "second_stage_interview",
        interviewSchedule: {
          day,
          month,
          year,
          time,
          meetingUrl,
          interviewerName,
          whatsappCountryCode,
          whatsappPhone,
          scheduledAt: cleanedApp.interviewSchedule?.scheduledAt || nowIso,
          updatedAt: nowIso
        },
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(updated) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to schedule interview." });
      return res.json({ success: true, application: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to schedule interview." });
    }
  });
  app.patch("/api/admin/membership/applications/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const body = req.body || {};
      if (body.status === "accepted") {
        const outcome = await executeAcceptApplication(appId, auth.proofHash, req.header("authorization"));
        if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
        return res.json({ success: true, application: outcome.application, member: outcome.member });
      }
      if (body.status === "rejected") {
        const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash, req.header("authorization"));
        if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
        return res.json({ success: true, deleted: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
      }
      const existing = await fetchFsDoc2(`teamApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: "Application not found." });
      const status = body.status === "pending" ? "pending" : existing.status;
      const adminNotes = body.adminNotes !== void 0 ? String(body.adminNotes || "").trim().slice(0, 500) : existing.adminNotes || "";
      const updated = { ...cleanDoc(existing), status, adminNotes, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(updated) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update application." });
    }
  });
  app.delete("/api/admin/membership/applications/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const outcome = await executeRejectAndDeleteApplication(appId, auth.proofHash, req.header("authorization"));
      if (!outcome.ok) return res.status(outcome.statusCode || 500).json({ error: outcome.error });
      return res.json({ success: true, deletedId: appId, removedMemberIds: outcome.removedMemberIds });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete application." });
    }
  });
  app.get("/api/events", async (_req, res) => {
    try {
      const docs = await listFsCollection2("events");
      const nowMs = Date.now();
      const publicEvents = docs.map(cleanDoc).filter((e) => e.status === "active").map((e) => ({ ...e, ...evaluateEventStatus(e, nowMs) })).sort((a, b) => Date.parse(String(b.createdAt || "0")) - Date.parse(String(a.createdAt || "0")));
      return res.json({ events: publicEvents, grades: CANONICAL_GRADES, serverTime: nowMs });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load events." });
    }
  });
  app.post("/api/events/:id/apply", async (req, res) => {
    try {
      const eventId = String(req.params.id || "").trim();
      const [eventDoc, allApps, proofHash] = await Promise.all([
        fetchFsDoc2(`events/${encodeURIComponent(eventId)}`),
        listFsCollection2("eventApplications"),
        getServerAdminProofHash2()
      ]);
      if (!proofHash) return res.status(503).json({ error: "SECURITY_UNAVAILABLE" });
      if (!eventDoc) return res.status(404).json({ error: "EVENT_NOT_FOUND" });
      const evalState = evaluateEventStatus(eventDoc, Date.now());
      if (!evalState.effectiveApplicationsOpen) {
        return res.status(403).json({ error: "EVENT_APPLICATIONS_CLOSED" });
      }
      const body = req.body || {};
      const fullName = String(body.fullName || "").trim().slice(0, 120);
      const rawStudentPhone = String(body.studentPhone || "").trim();
      const studentPhone = rawStudentPhone ? normalizeE164Phone2(rawStudentPhone) : "";
      const parentPhone = normalizeE164Phone2(String(body.parentPhone || ""));
      const age = Number(body.age);
      const grade = String(body.grade || "").trim().toUpperCase();
      const classroom = String(body.classroom || "").trim().slice(0, 40);
      const notes = String(body.notes || "").trim().slice(0, 500);
      if (fullName.length < 2) return res.status(400).json({ error: "INVALID_NAME" });
      if (rawStudentPhone && !isValidE164Phone2(studentPhone)) return res.status(400).json({ error: "INVALID_STUDENT_PHONE" });
      if (!isValidE164Phone2(parentPhone)) return res.status(400).json({ error: "INVALID_PARENT_PHONE" });
      if (!Number.isInteger(age) || age < 4 || age > 30) return res.status(400).json({ error: "INVALID_AGE" });
      if (!VALID_GRADE_CODES.has(grade)) return res.status(400).json({ error: "INVALID_GRADE" });
      const eligible = Array.isArray(eventDoc.eligibleGrades) ? eventDoc.eligibleGrades.map((g) => String(g).toUpperCase()) : [];
      if (!eligible.includes(grade)) {
        return res.status(403).json({ error: "GRADE_NOT_ELIGIBLE", eligibleGrades: eligible });
      }
      const stage = getStageForGrade(grade);
      const dup = allApps.find(
        (a) => String(a.eventId) === eventId && (studentPhone && a.studentPhone && phonesMatch2(a.studentPhone, studentPhone) || phonesMatch2(a.parentPhone, parentPhone) && String(a.fullName || "").trim().toLowerCase() === fullName.toLowerCase())
      );
      if (dup) return res.status(409).json({ error: "DUPLICATE_EVENT_APPLICATION" });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const appId = `eapp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
      const payload = {
        id: appId,
        eventId,
        eventNameAr: String(eventDoc.nameAr || ""),
        eventNameEn: String(eventDoc.nameEn || ""),
        fullName,
        studentPhone,
        parentPhone,
        age,
        stage,
        grade,
        classroom,
        notes,
        status: "pending",
        submittedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/eventApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to submit event application." });
      return res.status(201).json({ success: true, application: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to submit event application." });
    }
  });
  app.get("/api/admin/events", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const [docs, apps] = await Promise.all([listFsCollection2("events"), listFsCollection2("eventApplications")]);
      const nowMs = Date.now();
      const counts = /* @__PURE__ */ new Map();
      for (const a of apps) {
        const eid = String(a.eventId || "");
        counts.set(eid, (counts.get(eid) || 0) + 1);
      }
      const cleaned = docs.map(cleanDoc).map((e) => ({
        ...e,
        ...evaluateEventStatus(e, nowMs),
        applicationsCount: counts.get(String(e.id || "")) || 0
      })).sort((a, b) => Date.parse(String(b.updatedAt || "0")) - Date.parse(String(a.updatedAt || "0")));
      return res.json({ events: cleaned, grades: CANONICAL_GRADES });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load admin events." });
    }
  });
  app.post("/api/admin/events", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `evt_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`events/${encodeURIComponent(id)}`);
      const nameAr = String(body.nameAr || body.nameEn || "").trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || "").trim().slice(0, 160);
      if (!nameAr || !nameEn) return res.status(400).json({ error: "Event name (AR/EN) is required." });
      const eligibleGrades = Array.isArray(body.eligibleGrades) ? Array.from(new Set(body.eligibleGrades.map((g) => String(g).trim().toUpperCase()).filter((g) => VALID_GRADE_CODES.has(g)))) : [];
      if (eligibleGrades.length === 0) {
        return res.status(400).json({ error: "Select at least one eligible grade." });
      }
      const validStatuses = /* @__PURE__ */ new Set(["draft", "active", "inactive", "archived"]);
      const status = validStatuses.has(String(body.status)) ? String(body.status) : existing?.status || "draft";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr || "").trim().slice(0, 2e3),
        descriptionEn: String(body.descriptionEn || "").trim().slice(0, 2e3),
        locationAr: String(body.locationAr || "").trim().slice(0, 200),
        locationEn: String(body.locationEn || "").trim().slice(0, 200),
        startDate: body.startDate ? String(body.startDate).trim() : null,
        endDate: body.endDate ? String(body.endDate).trim() : null,
        appOpenDate: body.appOpenDate ? String(body.appOpenDate).trim() : null,
        appCloseDate: body.appCloseDate ? String(body.appCloseDate).trim() : null,
        applicationsEnabled: typeof body.applicationsEnabled === "boolean" ? body.applicationsEnabled : true,
        eligibleGrades,
        status,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/events/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...payload, ...evaluateEventStatus(payload) } });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save event." });
    }
  });
  async function buildNoActiveEventsCleanupWrites(excludeEventId, nowMs, nowIso) {
    const [allEvents, countdownDoc, eventConfigDoc, announcements] = await Promise.all([
      listFsCollection2("events"),
      fetchFsDoc2("adminSettings/countdownConfig"),
      fetchFsDoc2("adminSettings/eventConfig"),
      listFsCollection2("announcements")
    ]);
    const { basePath } = getFirestoreBase2();
    const extraWrites = [];
    for (const ann of announcements.map(cleanDoc)) {
      if (ann.id && String(ann.eventId || "") === excludeEventId) {
        extraWrites.push({ delete: `${basePath}/announcements/${encodeURIComponent(String(ann.id))}` });
      }
    }
    const remainingActive = allEvents.map(cleanDoc).filter((e) => {
      if (String(e.id) === excludeEventId) return false;
      if (e.status !== "active") return false;
      const endMs = parseCairoScheduleDateTime(e.endDate, true);
      if (endMs !== null && nowMs > endMs) return false;
      return true;
    });
    if (remainingActive.length === 0) {
      if (countdownDoc && countdownDoc.enabled) {
        const cleanCd = cleanDoc(countdownDoc);
        const cdPayload = {
          enabled: false,
          year: Number(cleanCd.year || 2026),
          month: Number(cleanCd.month || 12),
          day: Number(cleanCd.day || 31),
          hour: Number(cleanCd.hour || 0),
          minute: Number(cleanCd.minute || 0),
          targetTimestamp: Number(cleanCd.targetTimestamp || 0),
          updatedAt: nowIso
        };
        if (typeof cleanCd.timezoneOffsetMinutes === "number" && Number.isFinite(cleanCd.timezoneOffsetMinutes)) {
          cdPayload.timezoneOffsetMinutes = cleanCd.timezoneOffsetMinutes;
        }
        extraWrites.push({
          update: {
            name: `${basePath}/adminSettings/countdownConfig`,
            fields: toFsFields2(cdPayload)
          }
        });
      }
      if (eventConfigDoc && (eventConfigDoc.eventName !== "Hacktivators" || eventConfigDoc.eventNameAr !== "\u0647\u0627\u0643\u062A\u064A\u0641\u064A\u062A\u0648\u0631\u0632")) {
        const cleanEc = cleanDoc(eventConfigDoc);
        delete cleanEc.id;
        extraWrites.push({
          update: {
            name: `${basePath}/adminSettings/eventConfig`,
            fields: toFsFields2({
              ...cleanEc,
              eventName: "Hacktivators",
              eventNameAr: "\u0647\u0627\u0643\u062A\u064A\u0641\u064A\u062A\u0648\u0631\u0632",
              updatedAt: nowIso
            })
          }
        });
      }
    }
    return extraWrites;
  }
  app.patch("/api/admin/events/:id/status", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`events/${encodeURIComponent(eventId)}`);
      if (!existing) return res.status(404).json({ error: "Event not found." });
      const body = req.body || {};
      const validStatuses = /* @__PURE__ */ new Set(["draft", "active", "inactive", "archived"]);
      const status = validStatuses.has(String(body.status)) ? String(body.status) : existing.status;
      const applicationsEnabled = typeof body.applicationsEnabled === "boolean" ? body.applicationsEnabled : Boolean(existing.applicationsEnabled);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nowMs = Date.now();
      const updated = { ...cleanDoc(existing), status, applicationsEnabled, updatedAt: nowIso };
      const { basePath } = getFirestoreBase2();
      const writes = [
        { update: { name: `${basePath}/events/${encodeURIComponent(eventId)}`, fields: toFsFields2(updated) } }
      ];
      if (status !== "active") {
        const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
        writes.push(...cleanupWrites);
      }
      const result = await commitWithAdminReceipt2(writes, auth.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...updated, ...evaluateEventStatus(updated, nowMs) } });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update event status." });
    }
  });
  app.post("/api/admin/events/:id/clear-schedule", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`events/${encodeURIComponent(eventId)}`);
      if (!existing) return res.status(404).json({ error: "Event not found." });
      const nowMs = Date.now();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updated = {
        ...cleanDoc(existing),
        startDate: null,
        endDate: null,
        appOpenDate: null,
        appCloseDate: null,
        applicationsEnabled: false,
        status: "inactive",
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
      const result = await commitWithAdminReceipt2(
        [
          { update: { name: `${basePath}/events/${encodeURIComponent(eventId)}`, fields: toFsFields2(updated) } },
          ...cleanupWrites
        ],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, event: { ...updated, ...evaluateEventStatus(updated, nowMs) } });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to clear event schedule." });
    }
  });
  app.delete("/api/admin/events/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const nowMs = Date.now();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const cleanupWrites = await buildNoActiveEventsCleanupWrites(eventId, nowMs, nowIso);
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/events/${encodeURIComponent(eventId)}` }, ...cleanupWrites],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete event." });
    }
  });
  app.get("/api/admin/events/:id/applications", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const eventId = String(req.params.id || "").trim();
      const docs = await listFsCollection2("eventApplications");
      const cleaned = docs.map(cleanDoc).filter((a) => eventId === "ALL" || String(a.eventId) === eventId).sort((a, b) => Date.parse(String(b.submittedAt || "0")) - Date.parse(String(a.submittedAt || "0")));
      return res.json({ applications: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load event applications." });
    }
  });
  app.patch("/api/admin/event-applications/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`eventApplications/${encodeURIComponent(appId)}`);
      if (!existing) return res.status(404).json({ error: "Application not found." });
      const status = ["pending", "accepted", "rejected"].includes(String(req.body?.status)) ? String(req.body.status) : existing.status;
      const updated = { ...cleanDoc(existing), status };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/eventApplications/${encodeURIComponent(appId)}`, fields: toFsFields2(updated) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, application: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update event application." });
    }
  });
  app.delete("/api/admin/event-applications/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const appId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/eventApplications/${encodeURIComponent(appId)}` }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete event application." });
    }
  });
  app.get("/api/team-members", async (_req, res) => {
    try {
      const docs = await listFsCollection2("teamMembers");
      const cleaned = docs.map(cleanDoc).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ members: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load team members." });
    }
  });
  app.post("/api/admin/team-members", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `tm_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`teamMembers/${encodeURIComponent(id)}`);
      const nameAr = String(body.nameAr || body.nameEn || "").trim().slice(0, 120);
      const nameEn = String(body.nameEn || body.nameAr || "").trim().slice(0, 120);
      const roleAr = String(body.roleAr || body.roleEn || "").trim().slice(0, 160);
      const roleEn = String(body.roleEn || body.roleAr || "").trim().slice(0, 160);
      const isLeader = Boolean(body.isLeader);
      const isDepartmentHead = Boolean(body.isDepartmentHead);
      const departmentAr = isDepartmentHead ? String(body.departmentAr || body.departmentEn || "").trim().slice(0, 120) : "";
      const departmentEn = isDepartmentHead ? String(body.departmentEn || body.departmentAr || "").trim().slice(0, 120) : "";
      if (!nameAr || !roleAr) return res.status(400).json({ error: "Member name and role are required." });
      if (isDepartmentHead && !departmentAr) {
        return res.status(400).json({ error: "Department name is required for department heads." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        roleAr,
        roleEn,
        isLeader,
        isDepartmentHead,
        departmentAr,
        departmentEn,
        ...existing?.sourceApplicationId ? { sourceApplicationId: existing.sourceApplicationId } : {},
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : 1,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamMembers/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, member: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save team member." });
    }
  });
  app.delete("/api/admin/team-members/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const memberId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/teamMembers/${encodeURIComponent(memberId)}` }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete team member." });
    }
  });
  app.get("/api/videos", async (_req, res) => {
    try {
      const docs = await listFsCollection2("educationalVideos");
      const cleaned = docs.map(cleanDoc).filter((v) => Boolean(v.published)).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ videos: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load videos." });
    }
  });
  app.get("/api/admin/videos", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection2("educationalVideos");
      return res.json({
        videos: docs.map(cleanDoc).sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load admin videos." });
    }
  });
  app.get("/api/videos/check-drive", async (req, res) => {
    try {
      const rawUrl = sanitizeHttpUrl(Array.isArray(req.query.url) ? String(req.query.url[0] || "") : String(req.query.url || ""));
      if (!rawUrl) {
        return res.status(400).json({ error: "INVALID_URL", driveAccessStatus: "unknown" });
      }
      const parsed = extractGoogleDriveFileIdServer(rawUrl);
      if (!parsed.isDrive) {
        return res.json({ isDrive: false, valid: true, driveAccessStatus: "accessible" });
      }
      if (parsed.isFolder || !parsed.fileId) {
        return res.status(400).json({
          isDrive: true,
          valid: false,
          error: parsed.isFolder ? "DRIVE_FOLDER_NOT_SUPPORTED" : "INVALID_DRIVE_FILE_URL",
          driveAccessStatus: "not_found"
        });
      }
      const driveAccessStatus = await probeGoogleDriveAccess(parsed.fileId);
      return res.json({
        isDrive: true,
        valid: true,
        fileId: parsed.fileId,
        embedUrl: `https://drive.google.com/file/d/${parsed.fileId}/preview`,
        driveAccessStatus
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to check Drive access." });
    }
  });
  app.post("/api/admin/videos", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `vid_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`educationalVideos/${encodeURIComponent(id)}`);
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 160);
      const videoUrl = sanitizeMediaOrHttpUrl(body.videoUrl);
      const thumbnailUrl = body.thumbnailUrl ? sanitizeMediaOrHttpUrl(body.thumbnailUrl) : "";
      if (!titleAr || !videoUrl) {
        return res.status(400).json({ error: "Video title and a valid HTTP/HTTPS URL are required." });
      }
      let driveAccessStatus = "accessible";
      const driveParsed = extractGoogleDriveFileIdServer(videoUrl);
      if (driveParsed.isDrive) {
        if (driveParsed.isFolder) {
          return res.status(400).json({
            error: "DRIVE_FOLDER_NOT_SUPPORTED",
            message: "Please provide a direct Google Drive video file link rather than a folder link."
          });
        }
        if (!driveParsed.fileId) {
          return res.status(400).json({
            error: "INVALID_DRIVE_FILE_URL",
            message: "Invalid Google Drive file URL. Copy the file share link (e.g. https://drive.google.com/file/d/.../view)."
          });
        }
        driveAccessStatus = await probeGoogleDriveAccess(driveParsed.fileId);
        if (driveAccessStatus === "not_found") {
          return res.status(400).json({
            error: "DRIVE_FILE_NOT_FOUND",
            message: "The Google Drive video file could not be found. Check the link and try again."
          });
        }
        if (driveAccessStatus === "permission_required" && body.allowRestrictedDrive !== true) {
          return res.status(403).json({
            error: "DRIVE_PERMISSION_REQUIRED",
            driveAccessStatus,
            message: 'This Google Drive video is restricted. Update sharing to "Anyone with the link" so students can watch it.'
          });
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payload = {
        id,
        titleAr,
        titleEn,
        descriptionAr: String(body.descriptionAr || "").trim().slice(0, 1e3),
        descriptionEn: String(body.descriptionEn || "").trim().slice(0, 1e3),
        category: String(body.category || "General").trim().slice(0, 80),
        videoUrl,
        thumbnailUrl,
        driveAccessStatus,
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : 1,
        published: typeof body.published === "boolean" ? body.published : true,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/educationalVideos/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, video: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save educational video." });
    }
  });
  app.delete("/api/admin/videos/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const vidId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/educationalVideos/${encodeURIComponent(vidId)}` }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete video." });
    }
  });
  app.get("/api/gallery", async (_req, res) => {
    try {
      const docs = await listFsCollection2("galleryEvents");
      const cleaned = docs.map(cleanDoc).filter((g) => Boolean(g.published)).sort((a, b) => String(b.eventDate || b.createdAt || "").localeCompare(String(a.eventDate || a.createdAt || "")));
      return res.json({ albums: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load gallery." });
    }
  });
  app.get("/api/admin/gallery", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const docs = await listFsCollection2("galleryEvents");
      const cleaned = docs.map(cleanDoc).sort((a, b) => String(b.eventDate || b.createdAt || "").localeCompare(String(a.eventDate || a.createdAt || "")));
      return res.json({ albums: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load admin gallery." });
    }
  });
  app.post("/api/admin/gallery", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `gal_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`galleryEvents/${encodeURIComponent(id)}`);
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 160);
      if (!titleAr) return res.status(400).json({ error: "Album title is required." });
      const rawPhotos = Array.isArray(body.photos) ? body.photos : [];
      const photos = rawPhotos.slice(0, 50).map((p, idx) => {
        const url = sanitizeMediaOrHttpUrl(p?.url) || (typeof p?.url === "string" && p.url.startsWith("data:image/") ? p.url.slice(0, 4e5) : "");
        if (!url) return null;
        return {
          id: String(p?.id || `ph_${idx + 1}`).slice(0, 60),
          url,
          storagePath: String(p?.storagePath || "").slice(0, 300),
          captionAr: String(p?.captionAr || "").trim().slice(0, 200),
          captionEn: String(p?.captionEn || "").trim().slice(0, 200),
          fileName: p?.fileName ? String(p.fileName).trim().slice(0, 160) : void 0,
          mimeType: p?.mimeType ? String(p.mimeType).trim().slice(0, 40) : void 0,
          sizeBytes: Number.isFinite(Number(p?.sizeBytes)) ? Number(p.sizeBytes) : void 0,
          uploadedAt: p?.uploadedAt ? String(p.uploadedAt).slice(0, 64) : void 0,
          sourceFingerprint: p?.sourceFingerprint ? String(p.sourceFingerprint).slice(0, 200) : void 0,
          order: Number.isFinite(Number(p?.order)) ? Number(p.order) : idx + 1
        };
      }).filter(Boolean).sort((a, b) => a.order - b.order);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payload = {
        id,
        titleAr,
        titleEn,
        descriptionAr: String(body.descriptionAr || "").trim().slice(0, 1500),
        descriptionEn: String(body.descriptionEn || "").trim().slice(0, 1500),
        eventDate: String(body.eventDate || nowIso.slice(0, 10)).trim().slice(0, 40),
        published: typeof body.published === "boolean" ? body.published : true,
        photos,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/galleryEvents/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, album: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save gallery album." });
    }
  });
  app.post("/api/admin/gallery/upload-photo", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const body = req.body || {};
      const dataUrl = String(body.dataUrl || "").trim();
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: "Invalid image payload. Expected PNG, JPEG, or WebP." });
      }
      const mimeType = match[1].toLowerCase();
      const dataBase64 = match[2];
      if (dataBase64.length > 85e4) {
        return res.status(400).json({ error: "Image exceeds maximum size limit (~620 KB after compression)." });
      }
      const sizeBytes = Buffer.byteLength(dataBase64, "base64");
      const mediaId = `gm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
      const folder = String(body.folder || "gallery").trim().slice(0, 40);
      const fileName = String(body.fileName || `${mediaId}.webp`).trim().slice(0, 160);
      const uploadedAt = (/* @__PURE__ */ new Date()).toISOString();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [
          {
            update: {
              name: `${basePath}/galleryMedia/${encodeURIComponent(mediaId)}`,
              fields: toFsFields2({
                id: mediaId,
                folder,
                fileName,
                mimeType,
                sizeBytes,
                dataBase64,
                uploadedAt
              })
            }
          }
        ],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to store photo in Firestore." });
      return res.json({
        success: true,
        id: mediaId,
        url: `/api/media/photo/${mediaId}`,
        storagePath: `firestore_media/${mediaId}`,
        mimeType,
        sizeBytes,
        uploadedAt
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to upload gallery photo." });
    }
  });
  app.get("/api/media/photo/:id", async (req, res) => {
    try {
      const mediaId = String(req.params.id || "").trim();
      if (!/^[a-zA-Z0-9_-]{3,80}$/.test(mediaId)) {
        return res.status(400).send("Invalid media ID");
      }
      const doc = await fetchFsDoc2(`galleryMedia/${encodeURIComponent(mediaId)}`);
      if (!doc || !doc.dataBase64) {
        return res.status(404).send("Photo not found");
      }
      const buf = Buffer.from(String(doc.dataBase64), "base64");
      res.setHeader("Content-Type", String(doc.mimeType || "image/webp"));
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.send(buf);
    } catch {
      return res.status(500).send("Failed to load photo");
    }
  });
  app.delete("/api/admin/gallery/photo/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const mediaId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/galleryMedia/${encodeURIComponent(mediaId)}` }],
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete gallery photo." });
    }
  });
  app.delete("/api/admin/gallery/:id", async (req, res) => {
    try {
      const auth = await requireAdminProof(req, res);
      if (!auth) return;
      const galId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`galleryEvents/${encodeURIComponent(galId)}`);
      const { basePath } = getFirestoreBase2();
      const writes = [{ delete: `${basePath}/galleryEvents/${encodeURIComponent(galId)}` }];
      if (existing && Array.isArray(existing.photos)) {
        for (const ph of existing.photos) {
          const sp = String(ph?.storagePath || "");
          if (sp.startsWith("firestore_media/")) {
            const mid = sp.slice("firestore_media/".length).trim();
            if (mid) {
              writes.push({ delete: `${basePath}/galleryMedia/${encodeURIComponent(mid)}` });
            }
          }
        }
      }
      const result = await commitWithAdminReceipt2(
        writes,
        auth.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete gallery album." });
    }
  });
}

// serverSecurity.ts
import crypto2 from "node:crypto";
var TRUSTED_DEVICE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1e3;
var STANDARD_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1e3;
var ALPHANUMERIC_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function generateTempPassword8() {
  const bytes = [];
  for (let i = 0; i < 8; i++) {
    const idx = crypto2.randomInt(0, ALPHANUMERIC_CHARS.length);
    bytes.push(ALPHANUMERIC_CHARS[idx]);
  }
  return bytes.join("");
}
function hashPasswordScrypt(password, existingSalt) {
  const rawSalt = existingSalt ? existingSalt.startsWith("scrypt:") ? existingSalt.slice(7) : existingSalt : crypto2.randomBytes(16).toString("hex");
  const hash = crypto2.scryptSync(password, rawSalt, 32).toString("hex");
  return { hash, salt: `scrypt:${rawSalt}` };
}
function verifyScryptPassword(password, storedHash, storedSalt) {
  if (!password || !storedHash || !storedSalt) return false;
  const rawSalt = storedSalt.startsWith("scrypt:") ? storedSalt.slice(7) : storedSalt;
  const computed = crypto2.scryptSync(password, rawSalt, 32).toString("hex");
  const d1 = crypto2.createHash("sha256").update(computed, "utf8").digest();
  const d2 = crypto2.createHash("sha256").update(storedHash, "utf8").digest();
  return crypto2.timingSafeEqual(d1, d2);
}
function sha256Hex(value) {
  return crypto2.createHash("sha256").update(String(value), "utf8").digest("hex");
}
function deriveAesKey(seedSecret) {
  return crypto2.createHash("sha256").update(`hv-aes-v1:${seedSecret}`, "utf8").digest();
}
function encryptSecret(plaintext, seedSecret) {
  const key = deriveAesKey(seedSecret);
  const iv = crypto2.randomBytes(12);
  const cipher = crypto2.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}
function decryptSecret(ciphertext, seedSecret) {
  if (!ciphertext || !ciphertext.startsWith("v1.")) return null;
  const parts = ciphertext.split(".");
  if (parts.length !== 4) return null;
  try {
    const key = deriveAesKey(seedSecret);
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const data = Buffer.from(parts[3], "base64url");
    const decipher = crypto2.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
function normalizeBaseUsername(fullNameEn, fallbackPrefix = "member") {
  const ascii = String(fullNameEn || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s._-]+/g, " ").trim();
  const words = ascii.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0].replace(/[^a-z0-9]/g, "");
    const last = words[words.length - 1].replace(/[^a-z0-9]/g, "");
    if (first && last) return `${first}.${last}`.slice(0, 42);
  }
  if (words.length === 1) {
    const single = words[0].replace(/[^a-z0-9._-]/g, "");
    if (single.length >= 3) return single.slice(0, 42);
  }
  return `${fallbackPrefix}.${crypto2.randomInt(1e3, 9999)}`;
}
function sanitizeCustomUsername(raw) {
  return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").replace(/\.{2,}/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 48);
}
function resolveUniqueUsername(base, existingUsernames) {
  const cleanBase = sanitizeCustomUsername(base) || `member.${crypto2.randomInt(1e3, 9999)}`;
  if (!existingUsernames.has(cleanBase)) return cleanBase;
  for (let i = 2; i < 1e3; i++) {
    const candidate = `${cleanBase.slice(0, 40)}${i}`;
    if (!existingUsernames.has(candidate)) return candidate;
  }
  return `${cleanBase.slice(0, 34)}.${crypto2.randomInt(1e3, 9999)}`;
}
var loginBuckets = /* @__PURE__ */ new Map();
var mutationBuckets = /* @__PURE__ */ new Map();
function getClientIp(req) {
  const forwarded = req.header("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}
function checkLoginRateLimit(key, maxAttempts = 8, windowMs = 15 * 60 * 1e3) {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (bucket) {
    if (bucket.lockedUntil && bucket.lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1e3) };
    }
    if (bucket.resetAt <= now) {
      loginBuckets.delete(key);
    } else if (bucket.count >= maxAttempts) {
      bucket.lockedUntil = now + windowMs;
      return { allowed: false, retryAfterSec: Math.ceil(windowMs / 1e3) };
    }
  }
  return { allowed: true };
}
function recordFailedLoginAttempt(key, windowMs = 15 * 60 * 1e3, lockThreshold = 8) {
  const now = Date.now();
  const prev = loginBuckets.get(key);
  if (!prev || prev.resetAt <= now) {
    loginBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  prev.count += 1;
  if (prev.count >= lockThreshold) {
    prev.lockedUntil = now + windowMs;
  }
}
function clearLoginAttempts(key) {
  loginBuckets.delete(key);
}
function createRateLimitMiddleware(maxRequests, windowMs) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${req.path}:${getClientIp(req)}`;
    const prev = mutationBuckets.get(key);
    if (!prev || prev.resetAt <= now) {
      mutationBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (prev.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((prev.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        success: false,
        error: "RATE_LIMITED",
        retryAfterSec: retryAfter
      });
    }
    prev.count += 1;
    return next();
  };
}
function buildAuditLogDoc(input) {
  const id = `audit_${Date.now()}_${crypto2.randomBytes(4).toString("hex")}`;
  return {
    id,
    doc: {
      id,
      actorId: String(input.actorId || "system").slice(0, 80),
      actorName: String(input.actorName || "System").slice(0, 120),
      actorRole: String(input.actorRole || "admin").slice(0, 40),
      action: String(input.action || "unknown").slice(0, 100),
      targetType: String(input.targetType || "system").slice(0, 60),
      targetId: String(input.targetId || "").slice(0, 100),
      summary: String(input.summary || "").slice(0, 400),
      beforeJson: input.before ? JSON.stringify(input.before).slice(0, 1500) : null,
      afterJson: input.after ? JSON.stringify(input.after).slice(0, 1500) : null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
}

// serverAuthRoutes.ts
import crypto3 from "node:crypto";
var SESSION_COOKIE_NAME = "hv_trusted_session";
var VALID_ROLES = /* @__PURE__ */ new Set([
  "super_admin",
  "admin",
  "department_head",
  "team_member",
  "tekvory_supervisor",
  "teacher",
  "student"
]);
function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}
function isHttpsRequest(req) {
  const xfProto = String(req.header("x-forwarded-proto") || "").toLowerCase();
  return req.secure || xfProto.includes("https");
}
function setSessionCookie(res, req, token, maxAgeMs) {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1e3));
  const encoded = encodeURIComponent(token);
  if (isHttpsRequest(req)) {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=None; Secure; Partitioned`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`
    );
  }
}
function clearSessionCookie(res, req) {
  if (isHttpsRequest(req)) {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=None; Secure; Partitioned`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`
    );
  }
}
function sanitizeUserDoc(doc) {
  return {
    id: String(doc.id || ""),
    username: String(doc.username || ""),
    displayNameAr: String(doc.displayNameAr || doc.displayNameEn || doc.username || ""),
    displayNameEn: String(doc.displayNameEn || doc.displayNameAr || doc.username || ""),
    email: doc.email ? String(doc.email) : "",
    phone: doc.phone ? String(doc.phone) : "",
    role: VALID_ROLES.has(doc.role) ? doc.role : "team_member",
    status: doc.status === "disabled" ? "disabled" : "active",
    departmentIds: Array.isArray(doc.departmentIds) ? doc.departmentIds.map(String) : [],
    tekvoryGroupIds: Array.isArray(doc.tekvoryGroupIds) ? doc.tekvoryGroupIds.map(String) : [],
    teamMemberId: doc.teamMemberId ? String(doc.teamMemberId) : null,
    forcePasswordChange: Boolean(doc.forcePasswordChange),
    lastLoginAt: doc.lastLoginAt || null,
    createdAt: doc.createdAt || "",
    updatedAt: doc.updatedAt || ""
  };
}
function summarizeUserAgent(ua) {
  const s = String(ua || "").trim();
  if (!s) return "Unknown Browser";
  const os = s.includes("Android") ? "Android" : s.includes("iPhone") || s.includes("iPad") ? "iOS" : s.includes("Windows") ? "Windows" : s.includes("Mac OS") ? "macOS" : s.includes("Linux") ? "Linux" : "Device";
  const browser = s.includes("Edg/") ? "Edge" : s.includes("Chrome/") ? "Chrome" : s.includes("Firefox/") ? "Firefox" : s.includes("Safari/") ? "Safari" : "Web Client";
  return `${browser} \xB7 ${os}`;
}
function maskIp(ip) {
  const clean = String(ip || "").trim();
  if (!clean || clean === "unknown") return "hidden";
  if (clean.includes(".")) {
    const parts = clean.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  return clean.slice(0, 10) + "***";
}
function passesCookieCsrfCheck(req) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return true;
  }
  if (req.header("x-hv-client") === "1" || req.header("x-requested-with")) {
    return true;
  }
  const origin = req.header("origin");
  const host = req.header("x-forwarded-host") || req.header("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}
function createUserSessionResolver(deps) {
  return async function resolveUserSession(req) {
    let rawToken = String(req.header("x-user-token") || "").trim();
    let viaCookieOnly = false;
    if (!rawToken) {
      const authHeader = String(req.header("authorization") || "").trim();
      if (authHeader.startsWith("Bearer hv_u_")) {
        rawToken = authHeader.slice(7).trim();
      }
    }
    if (!rawToken) {
      const cookies = parseCookies(req.header("cookie"));
      if (cookies[SESSION_COOKIE_NAME]) {
        rawToken = cookies[SESSION_COOKIE_NAME];
        viaCookieOnly = true;
      }
    }
    if (!rawToken || !rawToken.startsWith("hv_u_")) {
      return { authorized: false };
    }
    if (viaCookieOnly && !passesCookieCsrfCheck(req)) {
      return { authorized: false };
    }
    const tokenHash = sha256Hex(rawToken);
    const sessions = await deps.listFsCollection("userSessions").catch(() => []);
    const matched = sessions.find(
      (s) => s.tokenHash === tokenHash && s.revoked !== true
    );
    if (!matched) {
      return { authorized: false };
    }
    const expMs = Number(matched.expiresAtMs || 0);
    if (!expMs || Date.now() > expMs) {
      return { authorized: false };
    }
    const user = await deps.fetchFsDoc(`users/${encodeURIComponent(String(matched.userId))}`);
    if (!user || user.status !== "active") {
      return { authorized: false };
    }
    const sanitized = sanitizeUserDoc(user);
    return {
      authorized: true,
      viaCookieOnly,
      session: matched,
      actor: {
        kind: "user",
        userId: sanitized.id,
        username: sanitized.username,
        displayName: sanitized.displayNameAr || sanitized.displayNameEn || sanitized.username,
        role: sanitized.role,
        departmentIds: sanitized.departmentIds,
        tekvoryGroupIds: sanitized.tekvoryGroupIds,
        teamMemberId: sanitized.teamMemberId,
        sessionId: String(matched.id),
        isTrustedDevice: Boolean(matched.isTrustedDevice),
        userDoc: sanitized
      }
    };
  };
}
function registerAuthRoutes(app, deps) {
  const {
    verifyAdminRequest: verifyAdminRequest2,
    getServerAdminProofHash: getServerAdminProofHash2,
    getFirestoreBase: getFirestoreBase2,
    fetchFsDoc: fetchFsDoc2,
    listFsCollection: listFsCollection2,
    commitWithAdminReceipt: commitWithAdminReceipt2,
    toFsFields: toFsFields2,
    writeAuditEntry,
    resolveActor: resolveActor2,
    issueAdminBridgeToken
  } = deps;
  const loginRateLimit = createRateLimitMiddleware(30, 60 * 1e3);
  const resolveUserSession = createUserSessionResolver({ fetchFsDoc: fetchFsDoc2, listFsCollection: listFsCollection2 });
  app.post("/api/auth/login", loginRateLimit, async (req, res) => {
    try {
      const body = req.body || {};
      const rawIdentifier = String(body.username || "").trim().toLowerCase();
      const rawPassword = String(body.password || "");
      const rememberDevice = Boolean(body.rememberDevice);
      if (!rawIdentifier || !rawPassword) {
        return res.status(400).json({
          success: false,
          error: "MISSING_CREDENTIALS"
        });
      }
      const ip = getClientIp(req);
      const rateKey = `user_login:${ip}:${rawIdentifier.slice(0, 48)}`;
      const limit = checkLoginRateLimit(rateKey, 8, 15 * 60 * 1e3);
      if (!limit.allowed) {
        return res.status(429).json({
          success: false,
          error: "TOO_MANY_ATTEMPTS",
          retryAfterSec: limit.retryAfterSec
        });
      }
      const users = await listFsCollection2("users").catch(() => []);
      const user = users.find(
        (u) => String(u.username || "").trim().toLowerCase() === rawIdentifier || u.email && String(u.email).trim().toLowerCase() === rawIdentifier
      );
      if (!user || user.status !== "active" || !user.passwordHash || !user.passwordSalt || !verifyScryptPassword(rawPassword, String(user.passwordHash), String(user.passwordSalt))) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1e3, 8);
        return res.status(401).json({
          success: false,
          error: user?.status === "disabled" ? "ACCOUNT_DISABLED" : "INVALID_CREDENTIALS"
        });
      }
      clearLoginAttempts(rateKey);
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) {
        return res.status(503).json({ success: false, error: "SECURITY_NOT_READY" });
      }
      const rawToken = `hv_u_${crypto3.randomBytes(32).toString("base64url")}`;
      const tokenHash = sha256Hex(rawToken);
      const ttlMs = rememberDevice ? TRUSTED_DEVICE_MAX_AGE_MS : STANDARD_SESSION_MAX_AGE_MS;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtMs = nowMs + ttlMs;
      const expiresAtIso = new Date(expiresAtMs).toISOString();
      const sessionId = `sess_${nowMs}_${crypto3.randomBytes(5).toString("hex")}`;
      const uaSummary = summarizeUserAgent(String(req.header("user-agent") || ""));
      const cleanLabel = String(body.deviceLabel || "").trim().slice(0, 80) || uaSummary;
      const sessionDoc = {
        id: sessionId,
        userId: String(user.id),
        tokenHash,
        deviceLabel: cleanLabel,
        userAgentSummary: uaSummary,
        ipMasked: maskIp(ip),
        isTrustedDevice: rememberDevice,
        revoked: false,
        createdAt: nowIso,
        lastSeenAt: nowIso,
        expiresAt: expiresAtIso,
        expiresAtMs
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/userSessions/${encodeURIComponent(sessionId)}`,
            fields: toFsFields2(sessionDoc)
          }
        },
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(String(user.id))}`,
            fields: toFsFields2({
              ...user,
              _docName: void 0,
              lastLoginAt: nowIso,
              updatedAt: nowIso
            })
          }
        }
      ];
      if (rememberDevice) {
        const deviceId = `td_${nowMs}_${crypto3.randomBytes(5).toString("hex")}`;
        writes.push({
          update: {
            name: `${basePath}/trustedDevices/${encodeURIComponent(deviceId)}`,
            fields: toFsFields2({
              id: deviceId,
              userId: String(user.id),
              sessionId,
              tokenHash,
              deviceLabel: cleanLabel,
              userAgentSummary: uaSummary,
              revoked: false,
              createdAt: nowIso,
              expiresAt: expiresAtIso,
              expiresAtMs
            })
          }
        });
      }
      const cleanUserCopy = { ...user, lastLoginAt: nowIso, updatedAt: nowIso };
      delete cleanUserCopy._docName;
      writes[1].update.fields = toFsFields2(cleanUserCopy);
      const saved = await commitWithAdminReceipt2(writes, proofHash);
      if (!saved.ok) {
        return res.status(502).json({ success: false, error: saved.error || "SESSION_SAVE_FAILED" });
      }
      setSessionCookie(res, req, rawToken, ttlMs);
      const sanitized = sanitizeUserDoc(cleanUserCopy);
      void writeAuditEntry(proofHash, {
        actorId: sanitized.id,
        actorName: sanitized.displayNameEn || sanitized.username,
        actorRole: sanitized.role,
        action: "user_login",
        targetType: "session",
        targetId: sessionId,
        summary: `User ${sanitized.username} logged in (${rememberDevice ? "trusted 90d" : "standard 12h"})`
      });
      const bridge = issueAdminBridgeToken && (sanitized.role === "super_admin" || sanitized.role === "admin") ? await issueAdminBridgeToken(sanitized.role) : null;
      return res.json({
        success: true,
        user: sanitized,
        accessToken: rawToken,
        sessionId,
        expiresAt: expiresAtMs,
        isTrustedDevice: rememberDevice,
        adminToken: bridge?.adminToken || null,
        adminExpiresAt: bridge?.expiresAt || null
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "LOGIN_FAILED" });
    }
  });
  app.get("/api/auth/me", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (resolved.authorized && resolved.actor?.userDoc) {
        const uRole = resolved.actor.userDoc.role;
        const bridge = issueAdminBridgeToken && (uRole === "super_admin" || uRole === "admin") ? await issueAdminBridgeToken(uRole) : null;
        return res.json({
          authenticated: true,
          user: resolved.actor.userDoc,
          sessionId: resolved.actor.sessionId,
          isTrustedDevice: Boolean(resolved.actor.isTrustedDevice),
          expiresAt: Number(resolved.session?.expiresAtMs || 0),
          adminToken: bridge?.adminToken || null,
          adminExpiresAt: bridge?.expiresAt || null
        });
      }
      const adminCheck = await verifyAdminRequest2(req);
      if (adminCheck.authorized) {
        return res.json({
          authenticated: true,
          legacyAdmin: true,
          user: {
            id: "admin",
            username: "admin",
            displayNameAr: "\u0627\u0644\u0645\u0633\u0624\u0648\u0644 \u0627\u0644\u0639\u0627\u0645",
            displayNameEn: "Administrator",
            role: "super_admin",
            status: "active",
            departmentIds: [],
            tekvoryGroupIds: [],
            forcePasswordChange: false,
            createdAt: "",
            updatedAt: ""
          }
        });
      }
      return res.status(401).json({ authenticated: false });
    } catch (err) {
      return res.status(500).json({ authenticated: false, error: err?.message || "AUTH_CHECK_FAILED" });
    }
  });
  app.post("/api/auth/change-password", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ success: false, error: "UNAUTHORIZED" });
      }
      const { currentPassword, newPassword } = req.body || {};
      if (!currentPassword || !newPassword || String(newPassword).length < 6 || String(newPassword).length > 100) {
        return res.status(400).json({
          success: false,
          error: "INVALID_PASSWORD_LENGTH"
        });
      }
      const user = await fetchFsDoc2(`users/${encodeURIComponent(resolved.actor.userId)}`);
      if (!user || !user.passwordHash || !user.passwordSalt || !verifyScryptPassword(String(currentPassword), String(user.passwordHash), String(user.passwordSalt))) {
        return res.status(401).json({ success: false, error: "WRONG_CURRENT_PASSWORD" });
      }
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) {
        return res.status(503).json({ success: false, error: "SECURITY_NOT_READY" });
      }
      const { hash, salt } = hashPasswordScrypt(String(newPassword));
      const cleanUser = {
        ...user,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      delete cleanUser._docName;
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/users/${encodeURIComponent(resolved.actor.userId)}`, fields: toFsFields2(cleanUser) } }],
        proofHash
      );
      if (!saved.ok) {
        return res.status(502).json({ success: false, error: saved.error || "PASSWORD_UPDATE_FAILED" });
      }
      void writeAuditEntry(proofHash, {
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role,
        action: "user_self_password_change",
        targetType: "user",
        targetId: resolved.actor.userId,
        summary: `User ${resolved.actor.username} updated their own password voluntarily`
      });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "PASSWORD_CHANGE_FAILED" });
    }
  });
  app.get("/api/auth/sessions", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "UNAUTHORIZED" });
      }
      const allSessions = await listFsCollection2("userSessions").catch(() => []);
      const now = Date.now();
      const mine = allSessions.filter(
        (s) => s.userId === resolved.actor.userId && s.revoked !== true && Number(s.expiresAtMs || 0) > now
      ).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).map((s) => ({
        id: String(s.id),
        deviceLabel: String(s.deviceLabel || s.userAgentSummary || "Web Device"),
        userAgentSummary: String(s.userAgentSummary || ""),
        ipMasked: String(s.ipMasked || "hidden"),
        isTrustedDevice: Boolean(s.isTrustedDevice),
        createdAt: String(s.createdAt || ""),
        lastSeenAt: String(s.lastSeenAt || s.createdAt || ""),
        expiresAt: String(s.expiresAt || ""),
        isCurrent: s.id === resolved.actor?.sessionId
      }));
      return res.json({ sessions: mine });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "FAILED_LIST_SESSIONS" });
    }
  });
  app.post("/api/auth/logout", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      clearSessionCookie(res, req);
      if (resolved.authorized && resolved.session && resolved.actor) {
        const proofHash = await getServerAdminProofHash2();
        if (proofHash) {
          const { basePath } = getFirestoreBase2();
          const cleanSess = {
            ...resolved.session,
            revoked: true,
            revokedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          delete cleanSess._docName;
          const writes = [
            {
              update: {
                name: `${basePath}/userSessions/${encodeURIComponent(String(resolved.session.id))}`,
                fields: toFsFields2(cleanSess)
              }
            }
          ];
          const trusted = await listFsCollection2("trustedDevices").catch(() => []);
          for (const td of trusted) {
            if (td.sessionId === resolved.session.id && td.revoked !== true) {
              const cleanTd = { ...td, revoked: true };
              delete cleanTd._docName;
              writes.push({
                update: {
                  name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`,
                  fields: toFsFields2(cleanTd)
                }
              });
            }
          }
          await commitWithAdminReceipt2(writes, proofHash).catch(() => null);
        }
      }
      return res.json({ success: true });
    } catch (err) {
      clearSessionCookie(res, req);
      return res.status(500).json({ success: false, error: err?.message || "LOGOUT_FAILED" });
    }
  });
  app.post("/api/auth/logout-all", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        clearSessionCookie(res, req);
        return res.status(401).json({ success: false, error: "UNAUTHORIZED" });
      }
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ success: false, error: "SECURITY_NOT_READY" });
      const { basePath } = getFirestoreBase2();
      const [sessions, trusted] = await Promise.all([
        listFsCollection2("userSessions").catch(() => []),
        listFsCollection2("trustedDevices").catch(() => [])
      ]);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const writes = [];
      for (const s of sessions) {
        if (s.userId === resolved.actor.userId && s.revoked !== true) {
          const clean = { ...s, revoked: true, revokedAt: nowIso };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`, fields: toFsFields2(clean) }
          });
        }
      }
      for (const td of trusted) {
        if (td.userId === resolved.actor.userId && td.revoked !== true) {
          const clean = { ...td, revoked: true };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`, fields: toFsFields2(clean) }
          });
        }
      }
      if (writes.length > 0) {
        await commitWithAdminReceipt2(writes, proofHash);
      }
      clearSessionCookie(res, req);
      void writeAuditEntry(proofHash, {
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role,
        action: "user_logout_all_devices",
        targetType: "user",
        targetId: resolved.actor.userId,
        summary: `Revoked all active & trusted devices (${writes.length} records)`
      });
      return res.json({ success: true, revokedCount: writes.length });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "LOGOUT_ALL_FAILED" });
    }
  });
  app.delete("/api/auth/sessions/:sessionId", async (req, res) => {
    try {
      const resolved = await resolveUserSession(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ success: false, error: "UNAUTHORIZED" });
      }
      const targetId = String(req.params.sessionId || "").trim();
      const targetSess = await fetchFsDoc2(`userSessions/${encodeURIComponent(targetId)}`);
      if (!targetSess || targetSess.userId !== resolved.actor.userId) {
        return res.status(404).json({ success: false, error: "SESSION_NOT_FOUND" });
      }
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ success: false, error: "SECURITY_NOT_READY" });
      const cleanSess = {
        ...targetSess,
        revoked: true,
        revokedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      delete cleanSess._docName;
      const { basePath } = getFirestoreBase2();
      await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/userSessions/${encodeURIComponent(targetId)}`, fields: toFsFields2(cleanSess) } }],
        proofHash
      );
      if (targetId === resolved.actor.sessionId) {
        clearSessionCookie(res, req);
      }
      return res.json({ success: true, revokedSessionId: targetId });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "REVOKE_FAILED" });
    }
  });
  app.get("/api/admin/users", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const adminOk = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin");
      if (!adminOk) {
        const legacy = await verifyAdminRequest2(req);
        if (!legacy.authorized) {
          return res.status(401).json({ error: "Unauthorized administrator request." });
        }
      }
      const rawUsers = await listFsCollection2("users").catch(() => []);
      const users = rawUsers.map(sanitizeUserDoc).sort((a, b) => a.displayNameEn.localeCompare(b.displayNameEn));
      return res.json({ users });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch users." });
    }
  });
  app.post("/api/admin/users", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest2(req);
      const proofHash = auth.proofHash || legacy?.proofHash || await getServerAdminProofHash2();
      const isAllowed = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin") || Boolean(legacy?.authorized);
      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const displayNameEn = String(body.displayNameEn || "").trim().slice(0, 120);
      const displayNameAr = String(body.displayNameAr || displayNameEn || "").trim().slice(0, 120);
      if (!displayNameEn && !displayNameAr) {
        return res.status(400).json({ error: "Display name is required." });
      }
      const role = VALID_ROLES.has(body.role) ? body.role : "team_member";
      const existingUsers = await listFsCollection2("users").catch(() => []);
      const takenUsernames = new Set(
        existingUsers.map((u) => String(u.username || "").trim().toLowerCase()).filter(Boolean)
      );
      let username = "";
      if (body.username && String(body.username).trim()) {
        const cleaned = sanitizeCustomUsername(String(body.username));
        if (cleaned.length < 3) {
          return res.status(400).json({ error: "Custom username must be at least 3 valid characters." });
        }
        if (takenUsernames.has(cleaned)) {
          return res.status(409).json({ error: "USERNAME_TAKEN" });
        }
        username = cleaned;
      } else {
        const base = normalizeBaseUsername(displayNameEn || displayNameAr || "member");
        username = resolveUniqueUsername(base, takenUsernames);
      }
      const temporaryPassword = generateTempPassword8();
      const { hash, salt } = hashPasswordScrypt(temporaryPassword);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const userId = `usr_${Date.now()}_${crypto3.randomBytes(4).toString("hex")}`;
      const newUserDoc = {
        id: userId,
        username,
        displayNameAr: displayNameAr || displayNameEn,
        displayNameEn: displayNameEn || displayNameAr,
        email: String(body.email || "").trim().slice(0, 140),
        phone: String(body.phone || "").trim().slice(0, 40),
        role,
        status: body.status === "disabled" ? "disabled" : "active",
        departmentIds: Array.isArray(body.departmentIds) ? body.departmentIds.map(String) : [],
        tekvoryGroupIds: Array.isArray(body.tekvoryGroupIds) ? body.tekvoryGroupIds.map(String) : [],
        teamMemberId: body.teamMemberId ? String(body.teamMemberId).trim() : null,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        lastLoginAt: null,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(userId)}`,
            fields: toFsFields2(newUserDoc)
          }
        }
      ];
      if (newUserDoc.teamMemberId) {
        const existingMember = await fetchFsDoc2(`teamMembers/${encodeURIComponent(newUserDoc.teamMemberId)}`);
        if (existingMember) {
          const cleanMember = {
            ...existingMember,
            userId,
            username,
            updatedAt: nowIso
          };
          delete cleanMember._docName;
          writes.push({
            update: {
              name: `${basePath}/teamMembers/${encodeURIComponent(newUserDoc.teamMemberId)}`,
              fields: toFsFields2(cleanMember)
            }
          });
        }
      }
      const saved = await commitWithAdminReceipt2(writes, proofHash, req.header("authorization"));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to create user account." });
      }
      const sanitized = sanitizeUserDoc(newUserDoc);
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || "admin",
          actorName: auth.actor?.displayName || "Administrator",
          actorRole: auth.actor?.role || "admin",
          action: "admin_create_user",
          targetType: "user",
          targetId: userId,
          summary: `Created account @${username} (${role})`,
          after: { id: userId, username, role, departmentIds: sanitized.departmentIds }
        },
        req.header("authorization")
      );
      return res.json({
        success: true,
        user: sanitized,
        temporaryPassword
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to create user account." });
    }
  });
  app.patch("/api/admin/users/:id", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest2(req);
      const proofHash = auth.proofHash || legacy?.proofHash || await getServerAdminProofHash2();
      const isAllowed = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin") || Boolean(legacy?.authorized);
      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const targetId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`users/${encodeURIComponent(targetId)}`);
      if (!existing) {
        return res.status(404).json({ error: "User not found." });
      }
      const body = req.body || {};
      let nextUsername = String(existing.username || "");
      if (body.username !== void 0) {
        const cleaned = sanitizeCustomUsername(String(body.username));
        if (cleaned.length < 3) {
          return res.status(400).json({ error: "Username must be at least 3 valid characters." });
        }
        if (cleaned !== nextUsername) {
          const allUsers = await listFsCollection2("users").catch(() => []);
          const duplicate = allUsers.some(
            (u) => u.id !== targetId && String(u.username || "").toLowerCase() === cleaned
          );
          if (duplicate) {
            return res.status(409).json({ error: "USERNAME_TAKEN" });
          }
          nextUsername = cleaned;
        }
      }
      const nextStatus = body.status === "disabled" ? "disabled" : body.status === "active" ? "active" : existing.status;
      const nextRole = body.role && VALID_ROLES.has(body.role) ? body.role : existing.role;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedDoc = {
        ...existing,
        username: nextUsername,
        displayNameAr: body.displayNameAr !== void 0 ? String(body.displayNameAr).trim().slice(0, 120) : existing.displayNameAr,
        displayNameEn: body.displayNameEn !== void 0 ? String(body.displayNameEn).trim().slice(0, 120) : existing.displayNameEn,
        email: body.email !== void 0 ? String(body.email).trim().slice(0, 140) : existing.email,
        phone: body.phone !== void 0 ? String(body.phone).trim().slice(0, 40) : existing.phone,
        role: nextRole,
        status: nextStatus,
        departmentIds: body.departmentIds !== void 0 ? Array.isArray(body.departmentIds) ? body.departmentIds.map(String) : [] : existing.departmentIds || [],
        tekvoryGroupIds: body.tekvoryGroupIds !== void 0 ? Array.isArray(body.tekvoryGroupIds) ? body.tekvoryGroupIds.map(String) : [] : existing.tekvoryGroupIds || [],
        teamMemberId: body.teamMemberId !== void 0 ? body.teamMemberId ? String(body.teamMemberId) : null : existing.teamMemberId ?? null,
        updatedAt: nowIso
      };
      delete updatedDoc._docName;
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(targetId)}`,
            fields: toFsFields2(updatedDoc)
          }
        }
      ];
      if (nextStatus === "disabled" && existing.status !== "disabled") {
        const sessions = await listFsCollection2("userSessions").catch(() => []);
        for (const s of sessions) {
          if (s.userId === targetId && s.revoked !== true) {
            const cleanS = { ...s, revoked: true, revokedAt: nowIso };
            delete cleanS._docName;
            writes.push({
              update: {
                name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`,
                fields: toFsFields2(cleanS)
              }
            });
          }
        }
      }
      const saved = await commitWithAdminReceipt2(writes, proofHash, req.header("authorization"));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to update user." });
      }
      const sanitized = sanitizeUserDoc(updatedDoc);
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || "admin",
          actorName: auth.actor?.displayName || "Administrator",
          actorRole: auth.actor?.role || "admin",
          action: "admin_update_user",
          targetType: "user",
          targetId,
          summary: `Updated account @${sanitized.username} (${sanitized.role}, ${sanitized.status})`,
          after: { role: sanitized.role, status: sanitized.status, departmentIds: sanitized.departmentIds }
        },
        req.header("authorization")
      );
      return res.json({ success: true, user: sanitized });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update user." });
    }
  });
  app.post("/api/admin/users/:id/reset-password", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest2(req);
      const proofHash = auth.proofHash || legacy?.proofHash || await getServerAdminProofHash2();
      const isAllowed = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin") || Boolean(legacy?.authorized);
      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const targetId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`users/${encodeURIComponent(targetId)}`);
      if (!existing) {
        return res.status(404).json({ error: "User not found." });
      }
      const temporaryPassword = generateTempPassword8();
      const { hash, salt } = hashPasswordScrypt(temporaryPassword);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedDoc = {
        ...existing,
        passwordHash: hash,
        passwordSalt: salt,
        forcePasswordChange: false,
        updatedAt: nowIso
      };
      delete updatedDoc._docName;
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/users/${encodeURIComponent(targetId)}`,
            fields: toFsFields2(updatedDoc)
          }
        }
      ];
      const sessions = await listFsCollection2("userSessions").catch(() => []);
      for (const s of sessions) {
        if (s.userId === targetId && s.revoked !== true) {
          const cleanS = { ...s, revoked: true, revokedAt: nowIso };
          delete cleanS._docName;
          writes.push({
            update: {
              name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`,
              fields: toFsFields2(cleanS)
            }
          });
        }
      }
      const saved = await commitWithAdminReceipt2(writes, proofHash, req.header("authorization"));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to reset password." });
      }
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || "admin",
          actorName: auth.actor?.displayName || "Administrator",
          actorRole: auth.actor?.role || "admin",
          action: "admin_reset_user_password",
          targetType: "user",
          targetId,
          summary: `Issued new 8-char password for @${existing.username} and revoked old sessions`
        },
        req.header("authorization")
      );
      return res.json({
        success: true,
        temporaryPassword,
        user: sanitizeUserDoc(updatedDoc)
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to reset password." });
    }
  });
  app.get("/api/admin/users/:id/sessions", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest2(req);
      const isAllowed = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin") || Boolean(legacy?.authorized);
      if (!isAllowed) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const targetId = String(req.params.id || "").trim();
      const sessions = await listFsCollection2("userSessions").catch(() => []);
      const now = Date.now();
      const active = sessions.filter((s) => s.userId === targetId && s.revoked !== true && Number(s.expiresAtMs || 0) > now).map((s) => ({
        id: String(s.id),
        deviceLabel: String(s.deviceLabel || s.userAgentSummary || "Device"),
        userAgentSummary: String(s.userAgentSummary || ""),
        ipMasked: String(s.ipMasked || "hidden"),
        isTrustedDevice: Boolean(s.isTrustedDevice),
        createdAt: String(s.createdAt || ""),
        lastSeenAt: String(s.lastSeenAt || ""),
        expiresAt: String(s.expiresAt || "")
      }));
      return res.json({ sessions: active });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch sessions." });
    }
  });
  app.delete("/api/admin/users/:id/sessions", async (req, res) => {
    try {
      const auth = await resolveActor2(req);
      const legacy = auth.authorized ? null : await verifyAdminRequest2(req);
      const proofHash = auth.proofHash || legacy?.proofHash || await getServerAdminProofHash2();
      const isAllowed = auth.authorized && (auth.actor?.role === "super_admin" || auth.actor?.role === "admin") || Boolean(legacy?.authorized);
      if (!isAllowed || !proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const targetId = String(req.params.id || "").trim();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { basePath } = getFirestoreBase2();
      const [sessions, trusted] = await Promise.all([
        listFsCollection2("userSessions").catch(() => []),
        listFsCollection2("trustedDevices").catch(() => [])
      ]);
      const writes = [];
      for (const s of sessions) {
        if (s.userId === targetId && s.revoked !== true) {
          const clean = { ...s, revoked: true, revokedAt: nowIso };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/userSessions/${encodeURIComponent(String(s.id))}`, fields: toFsFields2(clean) }
          });
        }
      }
      for (const td of trusted) {
        if (td.userId === targetId && td.revoked !== true) {
          const clean = { ...td, revoked: true };
          delete clean._docName;
          writes.push({
            update: { name: `${basePath}/trustedDevices/${encodeURIComponent(String(td.id))}`, fields: toFsFields2(clean) }
          });
        }
      }
      if (writes.length > 0) {
        await commitWithAdminReceipt2(writes, proofHash, req.header("authorization"));
      }
      void writeAuditEntry(
        proofHash,
        {
          actorId: auth.actor?.userId || "admin",
          actorName: auth.actor?.displayName || "Administrator",
          actorRole: auth.actor?.role || "admin",
          action: "admin_revoke_user_sessions",
          targetType: "user",
          targetId,
          summary: `Force-revoked all sessions for user ${targetId} (${writes.length} records)`
        },
        req.header("authorization")
      );
      return res.json({ success: true, revokedCount: writes.length });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to revoke sessions." });
    }
  });
}

// serverTeamRoutes.ts
import crypto4 from "node:crypto";
function cleanDoc2(doc) {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}
function sanitizeAvatarUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 75e4) {
    return s;
  }
  if (/^\/api\/media\/photo\/[a-zA-Z0-9_-]{3,80}$/.test(s)) {
    return s;
  }
  const http = sanitizeHttpUrl(s);
  return http || null;
}
function isAdminRole(role) {
  return role === "super_admin" || role === "admin";
}
function registerTeamRoutes(app, deps) {
  const {
    resolveActor: resolveActor2,
    verifyAdminRequest: verifyAdminRequest2,
    getServerAdminProofHash: getServerAdminProofHash2,
    getFirestoreBase: getFirestoreBase2,
    fetchFsDoc: fetchFsDoc2,
    listFsCollection: listFsCollection2,
    commitWithAdminReceipt: commitWithAdminReceipt2,
    toFsFields: toFsFields2,
    writeAuditEntry
  } = deps;
  async function requireAdminActor(req) {
    const resolved = await resolveActor2(req);
    if (resolved.authorized && resolved.actor && isAdminRole(resolved.actor.role)) {
      const proofHash = resolved.proofHash || await getServerAdminProofHash2() || void 0;
      return {
        ok: Boolean(proofHash),
        proofHash,
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role
      };
    }
    const legacy = await verifyAdminRequest2(req);
    if (legacy.authorized && legacy.proofHash) {
      return {
        ok: true,
        proofHash: legacy.proofHash,
        actorId: "admin",
        actorName: "Administrator",
        actorRole: "admin"
      };
    }
    return { ok: false, actorId: "", actorName: "", actorRole: "" };
  }
  app.get("/api/team/directory", async (_req, res) => {
    try {
      const [members, departments] = await Promise.all([
        listFsCollection2("teamMembers").catch(() => []),
        listFsCollection2("departments").catch(() => [])
      ]);
      const deptMap = new Map(departments.map((d) => [String(d.id), cleanDoc2(d)]));
      const safeMembers = members.filter((m) => m.status !== "inactive").map((raw) => {
        const m = cleanDoc2(raw);
        const assignments = Array.isArray(m.assignments) ? m.assignments.map((a) => {
          const dept = deptMap.get(String(a?.departmentId || ""));
          return {
            id: String(a?.id || ""),
            departmentId: String(a?.departmentId || ""),
            departmentNameAr: String(a?.departmentNameAr || dept?.nameAr || ""),
            departmentNameEn: String(a?.departmentNameEn || dept?.nameEn || ""),
            positionId: String(a?.positionId || ""),
            positionTitleAr: String(a?.positionTitleAr || ""),
            positionTitleEn: String(a?.positionTitleEn || ""),
            project: a?.project ? String(a.project) : "",
            isPrimary: Boolean(a?.isPrimary),
            assignedAt: String(a?.assignedAt || "")
          };
        }) : [];
        return {
          id: String(m.id),
          nameAr: String(m.nameAr || ""),
          nameEn: String(m.nameEn || ""),
          roleAr: String(m.roleAr || ""),
          roleEn: String(m.roleEn || ""),
          isLeader: Boolean(m.isLeader),
          isDepartmentHead: Boolean(m.isDepartmentHead),
          departmentAr: m.departmentAr ? String(m.departmentAr) : void 0,
          departmentEn: m.departmentEn ? String(m.departmentEn) : void 0,
          avatarUrl: m.avatarUrl ? String(m.avatarUrl) : null,
          bioAr: m.bioAr ? String(m.bioAr) : "",
          bioEn: m.bioEn ? String(m.bioEn) : "",
          skills: Array.isArray(m.skills) ? m.skills.map(String) : [],
          achievements: Array.isArray(m.achievements) ? m.achievements.map(String) : [],
          status: m.status || "active",
          assignments,
          order: Number(m.order || 1)
        };
      }).sort((a, b) => a.order - b.order);
      return res.json({
        members: safeMembers,
        departments: departments.filter((d) => d.active !== false).map(cleanDoc2).sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load team directory." });
    }
  });
  app.get("/api/team/workspace-roster", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const users = (await listFsCollection2("users").catch(() => [])).map(cleanDoc2);
      const visible = users.filter((u) => u.status !== "disabled").filter((u) => {
        if (adminOk) return true;
        const depts = Array.isArray(u.departmentIds) ? u.departmentIds.map(String) : [];
        if (actor.role === "department_head") {
          return u.id === actor.userId || depts.some((d) => actor.departmentIds.includes(d));
        }
        return u.id === actor.userId;
      }).map((u) => ({
        userId: String(u.id),
        teamMemberId: u.teamMemberId ? String(u.teamMemberId) : null,
        displayNameAr: String(u.displayNameAr || u.username || ""),
        displayNameEn: String(u.displayNameEn || u.username || ""),
        role: String(u.role || "team_member"),
        departmentIds: Array.isArray(u.departmentIds) ? u.departmentIds.map(String) : []
      }));
      return res.json({ roster: visible });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load roster." });
    }
  });
  app.get("/api/team/departments", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const list = (await listFsCollection2("departments").catch(() => [])).map(cleanDoc2).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      return res.json({ departments: list });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch departments." });
    }
  });
  app.post("/api/admin/departments", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const nameAr = String(body.nameAr || body.nameEn || "").trim().slice(0, 120);
      const nameEn = String(body.nameEn || body.nameAr || "").trim().slice(0, 120);
      if (!nameAr && !nameEn) {
        return res.status(400).json({ error: "Department name is required." });
      }
      const existing = body.id ? await fetchFsDoc2(`departments/${encodeURIComponent(String(body.id))}`) : null;
      const id = existing ? String(existing.id) : `dept_${Date.now()}_${crypto4.randomBytes(3).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const doc = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr ?? existing?.descriptionAr ?? "").trim().slice(0, 400),
        descriptionEn: String(body.descriptionEn ?? existing?.descriptionEn ?? "").trim().slice(0, 400),
        headUserIds: Array.isArray(body.headUserIds) ? body.headUserIds.map(String) : Array.isArray(existing?.headUserIds) ? existing.headUserIds.map(String) : [],
        color: String(body.color ?? existing?.color ?? "cyan").slice(0, 24),
        order: Number.isFinite(Number(body.order)) ? Number(body.order) : Number(existing?.order || 1),
        active: typeof body.active === "boolean" ? body.active : existing?.active ?? true,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/departments/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to save department." });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: existing ? "update_department" : "create_department",
          targetType: "department",
          targetId: id,
          summary: `${existing ? "Updated" : "Created"} department "${nameEn}"`
        },
        req.header("authorization")
      );
      return res.json({ success: true, department: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save department." });
    }
  });
  app.delete("/api/admin/departments/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const id = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/departments/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to delete department." });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: "delete_department",
          targetType: "department",
          targetId: id,
          summary: `Deleted department ${id}`
        },
        req.header("authorization")
      );
      return res.json({ success: true, deletedId: id });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete department." });
    }
  });
  app.get("/api/team/positions", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const list = (await listFsCollection2("positions").catch(() => [])).map(cleanDoc2).sort((a, b) => Number(a.levelOrder || 0) - Number(b.levelOrder || 0));
      return res.json({ positions: list });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch positions." });
    }
  });
  app.post("/api/admin/positions", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 120);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 120);
      if (!titleAr && !titleEn) {
        return res.status(400).json({ error: "Position title is required." });
      }
      const existing = body.id ? await fetchFsDoc2(`positions/${encodeURIComponent(String(body.id))}`) : null;
      const id = existing ? String(existing.id) : `pos_${Date.now()}_${crypto4.randomBytes(3).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const doc = {
        id,
        titleAr,
        titleEn,
        departmentId: body.departmentId !== void 0 ? body.departmentId ? String(body.departmentId) : null : existing?.departmentId ?? null,
        levelOrder: Number.isFinite(Number(body.levelOrder)) ? Number(body.levelOrder) : Number(existing?.levelOrder || 1),
        isLeadership: typeof body.isLeadership === "boolean" ? body.isLeadership : Boolean(existing?.isLeadership),
        description: String(body.description ?? existing?.description ?? "").trim().slice(0, 400),
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/positions/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to save position." });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: existing ? "update_position" : "create_position",
          targetType: "position",
          targetId: id,
          summary: `${existing ? "Updated" : "Created"} position "${titleEn}"`
        },
        req.header("authorization")
      );
      return res.json({ success: true, position: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save position." });
    }
  });
  app.delete("/api/admin/positions/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const id = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/positions/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to delete position." });
      }
      return res.json({ success: true, deletedId: id });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete position." });
    }
  });
  app.put("/api/admin/team/members/:id/profile", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const memberId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`teamMembers/${encodeURIComponent(memberId)}`);
      if (!existing) {
        return res.status(404).json({ error: "Team member not found." });
      }
      const body = req.body || {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextStatus = body.status === "inactive" || body.status === "alumni" ? body.status : "active";
      const cleanAssignments = Array.isArray(body.assignments) ? body.assignments.slice(0, 12).map((a, idx) => ({
        id: String(a?.id || `asgn_${Date.now()}_${idx}`),
        departmentId: String(a?.departmentId || ""),
        departmentNameAr: String(a?.departmentNameAr || ""),
        departmentNameEn: String(a?.departmentNameEn || ""),
        positionId: String(a?.positionId || ""),
        positionTitleAr: String(a?.positionTitleAr || ""),
        positionTitleEn: String(a?.positionTitleEn || ""),
        project: String(a?.project || "").slice(0, 120),
        isPrimary: Boolean(a?.isPrimary),
        assignedAt: String(a?.assignedAt || nowIso)
      })) : Array.isArray(existing.assignments) ? existing.assignments : [];
      const updated = {
        ...cleanDoc2(existing),
        avatarUrl: body.avatarUrl !== void 0 ? sanitizeAvatarUrl(body.avatarUrl) : existing.avatarUrl ?? null,
        bioAr: body.bioAr !== void 0 ? String(body.bioAr).trim().slice(0, 500) : existing.bioAr || "",
        bioEn: body.bioEn !== void 0 ? String(body.bioEn).trim().slice(0, 500) : existing.bioEn || "",
        responsibilities: body.responsibilities !== void 0 ? String(body.responsibilities).trim().slice(0, 500) : existing.responsibilities || "",
        skills: Array.isArray(body.skills) ? body.skills.map((s) => String(s).trim().slice(0, 50)).filter(Boolean).slice(0, 20) : Array.isArray(existing.skills) ? existing.skills : [],
        achievements: Array.isArray(body.achievements) ? body.achievements.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 20) : Array.isArray(existing.achievements) ? existing.achievements : [],
        joinDate: body.joinDate !== void 0 ? String(body.joinDate || "").trim().slice(0, 32) : existing.joinDate || String(existing.createdAt || nowIso).slice(0, 10),
        status: nextStatus,
        assignments: cleanAssignments,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/teamMembers/${encodeURIComponent(memberId)}`,
            fields: toFsFields2(updated)
          }
        }
      ];
      if (body.status && body.status !== (existing.status || "active")) {
        const ceId = `ce_${Date.now()}_${crypto4.randomBytes(3).toString("hex")}`;
        writes.push({
          update: {
            name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
            fields: toFsFields2({
              id: ceId,
              memberId,
              userId: updated.userId || null,
              eventType: "status_changed",
              titleAr: `\u062A\u063A\u064A\u064A\u0631 \u062D\u0627\u0644\u0629 \u0627\u0644\u0639\u0636\u0648 \u0625\u0644\u0649 ${nextStatus}`,
              titleEn: `Member status changed to ${nextStatus}`,
              effectiveDate: nowIso.slice(0, 10),
              recordedBy: admin.actorName,
              createdAt: nowIso
            })
          }
        });
      }
      if (Array.isArray(body.assignments)) {
        const primary = cleanAssignments.find((a) => a.isPrimary) || cleanAssignments[0];
        if (primary) {
          const ceId = `ce_${Date.now() + 1}_${crypto4.randomBytes(3).toString("hex")}`;
          writes.push({
            update: {
              name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
              fields: toFsFields2({
                id: ceId,
                memberId,
                userId: updated.userId || null,
                eventType: "assigned",
                titleAr: `\u062A\u0639\u064A\u064A\u0646 \u0641\u064A ${primary.departmentNameAr || primary.departmentNameEn} (${primary.positionTitleAr || primary.positionTitleEn})`,
                titleEn: `Assigned to ${primary.departmentNameEn || primary.departmentNameAr} (${primary.positionTitleEn || primary.positionTitleAr})`,
                departmentName: primary.departmentNameEn || primary.departmentNameAr,
                positionTitle: primary.positionTitleEn || primary.positionTitleAr,
                effectiveDate: nowIso.slice(0, 10),
                recordedBy: admin.actorName,
                createdAt: nowIso
              })
            }
          });
        }
      }
      const saved = await commitWithAdminReceipt2(writes, admin.proofHash, req.header("authorization"));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to update member profile." });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: "update_member_profile",
          targetType: "teamMember",
          targetId: memberId,
          summary: `Updated extended profile & assignments for ${updated.nameEn || updated.nameAr}`
        },
        req.header("authorization")
      );
      return res.json({ success: true, member: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update member profile." });
    }
  });
  app.get("/api/team/career/:memberId", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const memberId = String(req.params.memberId || "").trim();
      const events = (await listFsCollection2("careerEvents").catch(() => [])).filter((e) => e.memberId === memberId || e.userId === memberId).map(cleanDoc2).sort((a, b) => String(b.effectiveDate || b.createdAt).localeCompare(String(a.effectiveDate || a.createdAt)));
      return res.json({ events });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load career timeline." });
    }
  });
  app.post("/api/admin/career", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const memberId = String(body.memberId || "").trim();
      if (!memberId) {
        return res.status(400).json({ error: "memberId is required." });
      }
      const id = `ce_${Date.now()}_${crypto4.randomBytes(4).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const doc = {
        id,
        memberId,
        userId: body.userId ? String(body.userId) : null,
        eventType: String(body.eventType || "achievement"),
        titleAr: String(body.titleAr || body.titleEn || "").trim().slice(0, 160),
        titleEn: String(body.titleEn || body.titleAr || "").trim().slice(0, 160),
        detailsAr: String(body.detailsAr || "").trim().slice(0, 400),
        detailsEn: String(body.detailsEn || "").trim().slice(0, 400),
        departmentName: String(body.departmentName || "").trim().slice(0, 100),
        positionTitle: String(body.positionTitle || "").trim().slice(0, 100),
        effectiveDate: String(body.effectiveDate || nowIso.slice(0, 10)).slice(0, 32),
        recordedBy: admin.actorName,
        createdAt: nowIso
      };
      if (!doc.titleAr && !doc.titleEn) {
        return res.status(400).json({ error: "Event title is required." });
      }
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/careerEvents/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to record career milestone." });
      }
      return res.json({ success: true, event: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to record career milestone." });
    }
  });
  app.get("/api/team/tasks", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection2("teamTasks").catch(() => [])).map(cleanDoc2);
      const visible = all.filter((task) => {
        if (isAdminRole(actor.role)) return true;
        if (actor.role === "department_head") {
          return actor.departmentIds.includes(String(task.departmentId)) || task.assigneeUserId === actor.userId;
        }
        return task.assigneeUserId === actor.userId;
      }).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
      return res.json({ tasks: visible });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load tasks." });
    }
  });
  app.post("/api/team/tasks", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === "department_head";
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: "FORBIDDEN_TASK_CREATE" });
      }
      const body = req.body || {};
      const departmentId = String(body.departmentId || "").trim();
      const title = String(body.title || "").trim().slice(0, 160);
      const assigneeUserId = String(body.assigneeUserId || "").trim();
      if (!departmentId || !title || !assigneeUserId) {
        return res.status(400).json({ error: "title, departmentId, and assigneeUserId are required." });
      }
      if (!adminOk && !actor.departmentIds.includes(departmentId)) {
        return res.status(403).json({ error: "FORBIDDEN_CROSS_DEPARTMENT_TASK" });
      }
      const assigneeDoc = await fetchFsDoc2(`users/${encodeURIComponent(assigneeUserId)}`);
      if (!assigneeDoc) {
        return res.status(404).json({ error: "Assignee user not found." });
      }
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const id = `tsk_${Date.now()}_${crypto4.randomBytes(4).toString("hex")}`;
      const priority = body.priority === "low" || body.priority === "high" || body.priority === "urgent" ? body.priority : "medium";
      const doc = {
        id,
        title,
        description: String(body.description || "").trim().slice(0, 800),
        departmentId,
        assigneeUserId,
        assigneeName: String(assigneeDoc.displayNameAr || assigneeDoc.displayNameEn || assigneeDoc.username),
        createdByUserId: actor.userId,
        createdByName: actor.displayName,
        priority,
        status: "todo",
        dueDate: body.dueDate ? String(body.dueDate).slice(0, 32) : null,
        deliverableUrl: "",
        deliverableNote: "",
        createdAt: nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamTasks/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to create task." });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: "create_team_task",
        targetType: "teamTask",
        targetId: id,
        summary: `Assigned task "${title}" to ${doc.assigneeName}`
      });
      return res.json({ success: true, task: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to create task." });
    }
  });
  app.patch("/api/team/tasks/:id", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const taskId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`teamTasks/${encodeURIComponent(taskId)}`);
      if (!existing) {
        return res.status(404).json({ error: "Task not found." });
      }
      const adminOk = isAdminRole(actor.role);
      const deptHeadOk = actor.role === "department_head" && actor.departmentIds.includes(String(existing.departmentId));
      const isAssignee = existing.assigneeUserId === actor.userId;
      if (!adminOk && !deptHeadOk && !isAssignee) {
        return res.status(403).json({ error: "FORBIDDEN_TASK_UPDATE" });
      }
      const body = req.body || {};
      const validStatuses = /* @__PURE__ */ new Set(["todo", "in_progress", "submitted", "completed"]);
      const requestedStatus = validStatuses.has(body.status) ? body.status : existing.status;
      const nextStatus = requestedStatus === "completed" && !adminOk && !deptHeadOk ? "submitted" : requestedStatus;
      const updated = {
        ...cleanDoc2(existing),
        status: nextStatus,
        deliverableUrl: body.deliverableUrl !== void 0 ? sanitizeHttpUrl(String(body.deliverableUrl || "")) : existing.deliverableUrl || "",
        deliverableNote: body.deliverableNote !== void 0 ? String(body.deliverableNote || "").trim().slice(0, 600) : existing.deliverableNote || "",
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (adminOk || deptHeadOk) {
        if (body.title !== void 0) updated.title = String(body.title).trim().slice(0, 160) || existing.title;
        if (body.description !== void 0) updated.description = String(body.description).trim().slice(0, 800);
        if (body.priority === "low" || body.priority === "medium" || body.priority === "high" || body.priority === "urgent") {
          updated.priority = body.priority;
        }
        if (body.dueDate !== void 0) updated.dueDate = body.dueDate ? String(body.dueDate).slice(0, 32) : null;
      }
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/teamTasks/${encodeURIComponent(taskId)}`, fields: toFsFields2(updated) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to update task." });
      }
      return res.json({ success: true, task: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update task." });
    }
  });
  app.delete("/api/team/tasks/:id", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const taskId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`teamTasks/${encodeURIComponent(taskId)}`);
      if (!existing) return res.status(404).json({ error: "Task not found." });
      const adminOk = isAdminRole(actor.role);
      const deptHeadOk = actor.role === "department_head" && actor.departmentIds.includes(String(existing.departmentId));
      if (!adminOk && !deptHeadOk) {
        return res.status(403).json({ error: "FORBIDDEN_TASK_DELETE" });
      }
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const { basePath } = getFirestoreBase2();
      await commitWithAdminReceipt2(
        [{ delete: `${basePath}/teamTasks/${encodeURIComponent(taskId)}` }],
        proofHash,
        req.header("authorization")
      );
      return res.json({ success: true, deletedId: taskId });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete task." });
    }
  });
  app.get("/api/team/points", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection2("pointsLedger").catch(() => [])).map(cleanDoc2);
      const totalsByMember = {};
      for (const entry of all) {
        if (entry.status === "approved") {
          const k = String(entry.memberId || entry.userId || "");
          if (k) totalsByMember[k] = (totalsByMember[k] || 0) + Number(entry.delta || 0);
        }
      }
      const visible = all.filter((e) => {
        if (isAdminRole(actor.role)) return true;
        if (actor.role === "department_head") {
          return e.status === "approved" || actor.departmentIds.includes(String(e.departmentId || "")) || e.userId === actor.userId;
        }
        return e.status === "approved" || e.userId === actor.userId;
      }).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return res.json({ entries: visible, totalsByMember });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load points ledger." });
    }
  });
  app.post("/api/team/points", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === "department_head";
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: "FORBIDDEN_POINTS_ISSUE" });
      }
      const body = req.body || {};
      const memberId = String(body.memberId || "").trim();
      const delta = Number(body.delta);
      const reason = String(body.reason || "").trim().slice(0, 300);
      const departmentId = body.departmentId ? String(body.departmentId).trim() : null;
      if (!memberId || !Number.isFinite(delta) || delta === 0 || delta < -500 || delta > 500 || !reason) {
        return res.status(400).json({ error: "Valid memberId, non-zero delta (-500..500), and reason are required." });
      }
      if (!adminOk && (!departmentId || !actor.departmentIds.includes(departmentId))) {
        return res.status(403).json({ error: "FORBIDDEN_DEPARTMENT_SCOPE" });
      }
      const memberDoc = await fetchFsDoc2(`teamMembers/${encodeURIComponent(memberId)}`);
      const userDoc = !memberDoc ? await fetchFsDoc2(`users/${encodeURIComponent(memberId)}`) : null;
      const resolvedMemberName = String(
        body.memberName || memberDoc?.nameAr || memberDoc?.nameEn || userDoc?.displayNameAr || userDoc?.displayNameEn || memberId
      );
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const id = `pts_${Date.now()}_${crypto4.randomBytes(4).toString("hex")}`;
      const status = adminOk ? "approved" : "pending_admin";
      const validCats = /* @__PURE__ */ new Set(["contribution", "task", "initiative", "mentorship", "adjustment"]);
      const doc = {
        id,
        memberId,
        userId: memberDoc?.userId || (userDoc ? userDoc.id : body.userId || null),
        memberName: resolvedMemberName,
        departmentId,
        delta: Math.round(delta),
        category: validCats.has(body.category) ? body.category : "contribution",
        reason,
        status,
        issuedById: actor.userId,
        issuedByName: actor.displayName,
        approvedById: adminOk ? actor.userId : null,
        approvedAt: adminOk ? nowIso : null,
        createdAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/pointsLedger/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to record points." });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: adminOk ? "issue_points_approved" : "nominate_points_pending",
        targetType: "pointsLedger",
        targetId: id,
        summary: `${delta > 0 ? "+" : ""}${delta} pts for ${resolvedMemberName} (${status}): ${reason}`
      });
      return res.json({ success: true, entry: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to record points." });
    }
  });
  app.patch("/api/admin/points/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const entryId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`pointsLedger/${encodeURIComponent(entryId)}`);
      if (!existing) return res.status(404).json({ error: "Points entry not found." });
      const decision = req.body?.decision === "reject" ? "rejected" : "approved";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updated = {
        ...cleanDoc2(existing),
        status: decision,
        approvedById: admin.actorId,
        approvedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/pointsLedger/${encodeURIComponent(entryId)}`, fields: toFsFields2(updated) } }],
        admin.proofHash,
        req.header("authorization")
      );
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: `points_${decision}`,
          targetType: "pointsLedger",
          targetId: entryId,
          summary: `Admin ${decision} points entry (${existing.delta} pts for ${existing.memberName})`
        },
        req.header("authorization")
      );
      return res.json({ success: true, entry: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to review points." });
    }
  });
  app.get("/api/team/promotions", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const all = (await listFsCollection2("promotionRequests").catch(() => [])).map(cleanDoc2);
      const visible = all.filter((p) => {
        if (isAdminRole(actor.role)) return true;
        if (actor.role === "department_head") {
          return p.requestedById === actor.userId || actor.departmentIds.includes(String(p.targetDepartmentId || ""));
        }
        return p.userId === actor.userId || p.memberId === actor.teamMemberId;
      }).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return res.json({ requests: visible });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load promotion requests." });
    }
  });
  app.post("/api/team/promotions", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const adminOk = isAdminRole(actor.role);
      const isDeptHead = actor.role === "department_head";
      if (!adminOk && !isDeptHead) {
        return res.status(403).json({ error: "FORBIDDEN_PROMOTION_REQUEST" });
      }
      const body = req.body || {};
      const memberId = String(body.memberId || "").trim();
      const targetPositionId = String(body.targetPositionId || "").trim();
      const targetDepartmentId = body.targetDepartmentId ? String(body.targetDepartmentId).trim() : null;
      const justification = String(body.justification || "").trim().slice(0, 600);
      if (!memberId || !targetPositionId || !justification) {
        return res.status(400).json({ error: "memberId, targetPositionId, and justification are required." });
      }
      if (!adminOk && (!targetDepartmentId || !actor.departmentIds.includes(targetDepartmentId))) {
        return res.status(403).json({ error: "FORBIDDEN_CROSS_DEPARTMENT_PROMOTION" });
      }
      const [memberDoc, posDoc, points] = await Promise.all([
        fetchFsDoc2(`teamMembers/${encodeURIComponent(memberId)}`),
        fetchFsDoc2(`positions/${encodeURIComponent(targetPositionId)}`),
        listFsCollection2("pointsLedger").catch(() => [])
      ]);
      if (!memberDoc) return res.status(404).json({ error: "Team member not found." });
      if (!posDoc) return res.status(404).json({ error: "Target position not found." });
      const advisoryPointsAtRequest = points.filter((p) => p.status === "approved" && (p.memberId === memberId || p.userId === memberDoc.userId)).reduce((acc, p) => acc + Number(p.delta || 0), 0);
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const id = `promo_${Date.now()}_${crypto4.randomBytes(4).toString("hex")}`;
      const doc = {
        id,
        memberId,
        userId: memberDoc.userId || null,
        memberName: String(memberDoc.nameAr || memberDoc.nameEn || memberId),
        currentRoleLabel: String(memberDoc.roleAr || memberDoc.roleEn || ""),
        targetDepartmentId,
        targetPositionId,
        targetPositionTitleAr: String(posDoc.titleAr || posDoc.titleEn),
        targetPositionTitleEn: String(posDoc.titleEn || posDoc.titleAr),
        justification,
        advisoryPointsAtRequest,
        requestedById: actor.userId,
        requestedByName: actor.displayName,
        status: "pending",
        reviewedById: null,
        reviewedByName: null,
        reviewNote: null,
        reviewedAt: null,
        createdAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/promotionRequests/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to create promotion request." });
      }
      void writeAuditEntry(proofHash, {
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: "create_promotion_request",
        targetType: "promotionRequest",
        targetId: id,
        summary: `Submitted promotion request for ${doc.memberName} -> ${doc.targetPositionTitleEn} (requires admin approval)`
      });
      return res.json({ success: true, request: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to submit promotion request." });
    }
  });
  app.patch("/api/admin/promotions/:id/review", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Only Administrators can approve or reject promotions." });
      }
      const reqId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`promotionRequests/${encodeURIComponent(reqId)}`);
      if (!existing) return res.status(404).json({ error: "Promotion request not found." });
      if (existing.status !== "pending") {
        return res.status(409).json({ error: "Promotion request already reviewed." });
      }
      const decision = req.body?.decision === "approve" ? "approved" : "rejected";
      const reviewNote = String(req.body?.reviewNote || "").trim().slice(0, 400);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updatedReq = {
        ...cleanDoc2(existing),
        status: decision,
        reviewedById: admin.actorId,
        reviewedByName: admin.actorName,
        reviewNote,
        reviewedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        {
          update: {
            name: `${basePath}/promotionRequests/${encodeURIComponent(reqId)}`,
            fields: toFsFields2(updatedReq)
          }
        }
      ];
      if (decision === "approved") {
        const [memberDoc, deptDoc] = await Promise.all([
          fetchFsDoc2(`teamMembers/${encodeURIComponent(String(existing.memberId))}`),
          existing.targetDepartmentId ? fetchFsDoc2(`departments/${encodeURIComponent(String(existing.targetDepartmentId))}`) : Promise.resolve(null)
        ]);
        if (memberDoc) {
          const prevAssignments = Array.isArray(memberDoc.assignments) ? memberDoc.assignments : [];
          const nextAssignment = {
            id: `asgn_${Date.now()}`,
            departmentId: String(existing.targetDepartmentId || ""),
            departmentNameAr: String(deptDoc?.nameAr || ""),
            departmentNameEn: String(deptDoc?.nameEn || ""),
            positionId: String(existing.targetPositionId),
            positionTitleAr: String(existing.targetPositionTitleAr),
            positionTitleEn: String(existing.targetPositionTitleEn),
            isPrimary: true,
            assignedAt: nowIso
          };
          const updatedMember = {
            ...cleanDoc2(memberDoc),
            roleAr: String(existing.targetPositionTitleAr),
            roleEn: String(existing.targetPositionTitleEn),
            departmentAr: deptDoc?.nameAr || memberDoc.departmentAr || "",
            departmentEn: deptDoc?.nameEn || memberDoc.departmentEn || "",
            assignments: [
              ...prevAssignments.map((a) => ({ ...a, isPrimary: false })),
              nextAssignment
            ],
            updatedAt: nowIso
          };
          writes.push({
            update: {
              name: `${basePath}/teamMembers/${encodeURIComponent(String(existing.memberId))}`,
              fields: toFsFields2(updatedMember)
            }
          });
        }
        const ceId = `ce_${Date.now()}_${crypto4.randomBytes(3).toString("hex")}`;
        writes.push({
          update: {
            name: `${basePath}/careerEvents/${encodeURIComponent(ceId)}`,
            fields: toFsFields2({
              id: ceId,
              memberId: String(existing.memberId),
              userId: existing.userId || null,
              eventType: "promoted",
              titleAr: `\u062A\u0631\u0642\u064A\u0629 \u0645\u0639\u062A\u0645\u062F\u0629 \u0625\u0644\u0649 ${existing.targetPositionTitleAr}`,
              titleEn: `Promoted to ${existing.targetPositionTitleEn}`,
              detailsAr: reviewNote || existing.justification,
              detailsEn: reviewNote || existing.justification,
              positionTitle: String(existing.targetPositionTitleEn),
              effectiveDate: nowIso.slice(0, 10),
              recordedBy: admin.actorName,
              createdAt: nowIso
            })
          }
        });
      }
      const saved = await commitWithAdminReceipt2(writes, admin.proofHash, req.header("authorization"));
      if (!saved.ok) {
        return res.status(502).json({ error: saved.error || "Failed to save promotion review." });
      }
      void writeAuditEntry(
        admin.proofHash,
        {
          actorId: admin.actorId,
          actorName: admin.actorName,
          actorRole: admin.actorRole,
          action: `promotion_${decision}`,
          targetType: "promotionRequest",
          targetId: reqId,
          summary: `Admin ${decision} promotion for ${existing.memberName} -> ${existing.targetPositionTitleEn}`
        },
        req.header("authorization")
      );
      return res.json({ success: true, request: updatedReq });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to review promotion request." });
    }
  });
}

// serverTekvoryRoutes.ts
import crypto5 from "node:crypto";
function cleanDoc3(doc) {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}
function normalizeTekvoryBrand(val) {
  const s = String(val || "TEKVORY").replace(/TEKVORY\s+Academy/gi, "TEKVORY").trim();
  return s || "TEKVORY";
}
function isAdminRole2(role) {
  return role === "super_admin" || role === "admin";
}
function isValidReceiptDataUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 28e5) {
    return s;
  }
  return null;
}
function isEnrollmentConfirmedActive(enrollment) {
  if (enrollment.status !== "active") return false;
  const ps = enrollment.paymentStatus;
  if (!ps || ps === "confirmed" || ps === "not_required") return true;
  return false;
}
function registerTekvoryRoutes(app, deps) {
  const {
    resolveActor: resolveActor2,
    verifyAdminRequest: verifyAdminRequest2,
    getServerAdminProofHash: getServerAdminProofHash2,
    getFirestoreBase: getFirestoreBase2,
    fetchFsDoc: fetchFsDoc2,
    listFsCollection: listFsCollection2,
    commitWithAdminReceipt: commitWithAdminReceipt2,
    toFsFields: toFsFields2,
    writeAuditEntry,
    normalizeE164Phone: normalizeE164Phone2,
    isValidE164Phone: isValidE164Phone2,
    phonesMatch: phonesMatch2
  } = deps;
  async function requireAdminActor(req) {
    const resolved = await resolveActor2(req);
    if (resolved.authorized && resolved.actor && isAdminRole2(resolved.actor.role)) {
      const proofHash = resolved.proofHash || await getServerAdminProofHash2() || void 0;
      return {
        ok: Boolean(proofHash),
        proofHash,
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role
      };
    }
    const legacy = await verifyAdminRequest2(req);
    if (legacy.authorized && legacy.proofHash) {
      return {
        ok: true,
        proofHash: legacy.proofHash,
        actorId: "admin",
        actorName: "Administrator",
        actorRole: "admin"
      };
    }
    return { ok: false, actorId: "", actorName: "", actorRole: "" };
  }
  function computeGroupStats(groups, enrollments) {
    const counts = /* @__PURE__ */ new Map();
    for (const enr of enrollments) {
      if (!enr.groupId) continue;
      if (enr.status === "active" || enr.status === "pending_verification" || enr.status === "pending") {
        const k = String(enr.groupId);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    for (const g of groups) {
      if (!counts.has(String(g.id))) counts.set(String(g.id), 0);
    }
    return counts;
  }
  async function handlePublicOverview(_req, res) {
    try {
      const [platformDoc, courses, groups, enrollments] = await Promise.all([
        fetchFsDoc2("adminSettings/platformConfig"),
        listFsCollection2("academyCourses").catch(() => []),
        listFsCollection2("academyGroups").catch(() => []),
        listFsCollection2("academyEnrollments").catch(() => [])
      ]);
      const nowMs = Date.now();
      const cfg = platformDoc ? cleanDoc3(platformDoc) : {};
      const counts = computeGroupStats(groups, enrollments);
      const publishedCourses = courses.map(cleanDoc3).filter((c) => Boolean(c.published)).map((c) => ({
        ...c,
        effectiveRegistrationOpen: Boolean(c.active) && isWindowOpenCairo(Boolean(c.registrationOpen), c.regOpenDate, c.regCloseDate, nowMs)
      })).sort((a, b) => Date.parse(String(b.createdAt || "0")) - Date.parse(String(a.createdAt || "0")));
      const publishedCourseIds = new Set(publishedCourses.map((c) => String(c.id)));
      const publicGroups = groups.map(cleanDoc3).filter((g) => g.active !== false && publishedCourseIds.has(String(g.courseId))).map((g) => {
        const enrolledCount = counts.get(String(g.id)) || 0;
        const cap = typeof g.capacity === "number" && g.capacity > 0 ? g.capacity : null;
        const isFull = cap !== null && enrolledCount >= cap;
        return {
          id: String(g.id),
          courseId: String(g.courseId),
          nameAr: String(g.nameAr || ""),
          nameEn: String(g.nameEn || ""),
          scheduleSummary: String(g.scheduleSummary || ""),
          capacity: cap,
          enrolledCount,
          enrollmentStatus: isFull ? "full" : g.enrollmentStatus || "open",
          supervisorNames: Array.isArray(g.supervisorNames) ? g.supervisorNames : [],
          // CRITICAL: whatsappLink is NEVER exposed publicly
          instapayInfo: g.instapayInfo || {
            isFree: true,
            handleOrPhone: "",
            recipientName: "",
            amountEgp: 0,
            instructionsAr: "",
            instructionsEn: ""
          },
          active: g.active !== false,
          createdAt: String(g.createdAt || ""),
          updatedAt: String(g.updatedAt || "")
        };
      });
      return res.json({
        academy: {
          active: isWindowOpenCairo(Boolean(cfg.academyEnabled), cfg.academyOpenAt, cfg.academyCloseAt, nowMs),
          nameAr: normalizeTekvoryBrand(cfg.academyNameAr),
          nameEn: normalizeTekvoryBrand(cfg.academyNameEn),
          logoUrl: cfg.academyLogoUrl || null
        },
        courses: publishedCourses,
        groups: publicGroups
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load TEKVORY courses." });
    }
  }
  app.get("/api/academy/courses", handlePublicOverview);
  app.get("/api/tekvory/overview", handlePublicOverview);
  async function handleEnroll(req, res) {
    try {
      const body = req.body || {};
      const courseId = String(body.courseId || "").trim();
      const groupId = body.groupId ? String(body.groupId).trim() : "";
      const fullName = String(body.fullName || "").trim().slice(0, 120);
      const phone = normalizeE164Phone2(String(body.phone || ""));
      const parentPhone = body.parentPhone ? normalizeE164Phone2(String(body.parentPhone)) : "";
      const stage = String(body.stage || "").trim().slice(0, 40);
      const grade = String(body.grade || "").trim().toUpperCase().slice(0, 20);
      const age = Number(body.age);
      if (!courseId || fullName.length < 2) return res.status(400).json({ error: "INVALID_FIELDS" });
      if (!isValidE164Phone2(phone)) return res.status(400).json({ error: "INVALID_PHONE" });
      if (!Number.isInteger(age) || age < 4 || age > 60) return res.status(400).json({ error: "INVALID_AGE" });
      const [courseDoc, allGroups, allEnrollments, proofHash] = await Promise.all([
        fetchFsDoc2(`academyCourses/${encodeURIComponent(courseId)}`),
        listFsCollection2("academyGroups").catch(() => []),
        listFsCollection2("academyEnrollments").catch(() => []),
        getServerAdminProofHash2()
      ]);
      if (!proofHash) return res.status(503).json({ error: "SECURITY_UNAVAILABLE" });
      if (!courseDoc || !courseDoc.published || !courseDoc.active) {
        return res.status(404).json({ error: "COURSE_UNAVAILABLE" });
      }
      if (!isWindowOpenCairo(Boolean(courseDoc.registrationOpen), courseDoc.regOpenDate, courseDoc.regCloseDate)) {
        return res.status(403).json({ error: "COURSE_REGISTRATION_CLOSED" });
      }
      const courseGroups = allGroups.map(cleanDoc3).filter((g) => String(g.courseId) === courseId && g.active !== false);
      let selectedGroup = null;
      if (groupId) {
        selectedGroup = courseGroups.find((g) => String(g.id) === groupId) || null;
        if (!selectedGroup) {
          return res.status(404).json({ error: "GROUP_NOT_FOUND" });
        }
      } else if (courseGroups.length > 0) {
        return res.status(400).json({ error: "GROUP_SELECTION_REQUIRED" });
      }
      if (selectedGroup) {
        if (selectedGroup.enrollmentStatus !== "open") {
          return res.status(403).json({ error: "GROUP_ENROLLMENT_CLOSED" });
        }
        const counts = computeGroupStats([selectedGroup], allEnrollments);
        const cap = typeof selectedGroup.capacity === "number" && selectedGroup.capacity > 0 ? selectedGroup.capacity : null;
        const currentCount = counts.get(String(selectedGroup.id)) || 0;
        if (cap !== null && currentCount >= cap) {
          return res.status(409).json({ error: "GROUP_FULL" });
        }
      }
      const existingSame = allEnrollments.find(
        (e) => String(e.courseId) === courseId && (!groupId || String(e.groupId || "") === groupId) && e.status !== "removed" && e.status !== "rejected" && phonesMatch2(e.phone, phone)
      );
      if (existingSame) {
        const cleanExisting = cleanDoc3(existingSame);
        return res.status(409).json({
          error: "ALREADY_ENROLLED_IN_COURSE",
          enrollment: cleanExisting
        });
      }
      const instapay = selectedGroup?.instapayInfo || { isFree: true, amountEgp: 0 };
      const isPaidGroup = Boolean(selectedGroup && !instapay.isFree && Number(instapay.amountEgp || 0) > 0);
      const paymentReference = String(body.paymentReference || "").trim().slice(0, 120);
      const paymentReceiptDataUrl = body.paymentReceiptDataUrl ? isValidReceiptDataUrl(body.paymentReceiptDataUrl) : null;
      if (body.paymentReceiptDataUrl && !paymentReceiptDataUrl) {
        return res.status(400).json({ error: "INVALID_RECEIPT_IMAGE" });
      }
      if (isPaidGroup && (!paymentReceiptDataUrl || paymentReference.length < 3)) {
        return res.status(400).json({ error: "RECEIPT_AND_REFERENCE_REQUIRED" });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const enrollId = `enr_${Date.now().toString(36)}_${crypto5.randomBytes(3).toString("hex")}`;
      const enrollmentCode = `TKV-${crypto5.randomInt(1e5, 999999)}`;
      const accessToken = `TKV-${crypto5.randomBytes(4).toString("hex").toUpperCase()}`;
      const status = isPaidGroup ? "pending_verification" : "active";
      const paymentStatus = isPaidGroup ? "submitted" : "not_required";
      const payload = {
        id: enrollId,
        courseId,
        groupId: selectedGroup ? String(selectedGroup.id) : "",
        groupNameAr: selectedGroup ? String(selectedGroup.nameAr || "") : "",
        groupNameEn: selectedGroup ? String(selectedGroup.nameEn || "") : "",
        enrollmentCode,
        accessToken,
        fullName,
        phone,
        parentPhone,
        stage,
        grade,
        age,
        status,
        paymentStatus,
        paymentReference: paymentReference || "",
        paymentReceiptDataUrl: paymentReceiptDataUrl || null,
        paymentSubmittedAt: isPaidGroup ? nowIso : null,
        confirmedBy: null,
        confirmedAt: null,
        rejectionReason: null,
        enrolledAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields2(payload) } }],
        proofHash
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.status(201).json({
        success: true,
        enrollment: { ...payload, paymentReceiptDataUrl: payload.paymentReceiptDataUrl ? "[uploaded]" : null }
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "TEKVORY enrollment failed." });
    }
  }
  app.post("/api/academy/enroll", handleEnroll);
  app.post("/api/tekvory/enroll", handleEnroll);
  app.post("/api/academy/my-portal", async (req, res) => {
    try {
      const body = req.body || {};
      const enrollmentCode = String(body.enrollmentCode || "").trim().toUpperCase();
      const accessToken = String(body.accessToken || "").trim().toUpperCase();
      const phoneInput = String(body.phone || "").trim();
      const phone = phoneInput ? normalizeE164Phone2(phoneInput) : "";
      if (!accessToken) {
        return res.status(400).json({ error: "ACCESS_TOKEN_REQUIRED" });
      }
      const [enrollments, courses, groups, sessions, notifications, progressDocs] = await Promise.all([
        listFsCollection2("academyEnrollments").catch(() => []),
        listFsCollection2("academyCourses").catch(() => []),
        listFsCollection2("academyGroups").catch(() => []),
        listFsCollection2("academySessions").catch(() => []),
        listFsCollection2("academyNotifications").catch(() => []),
        listFsCollection2("academyGroupProgress").catch(() => [])
      ]);
      const matchingEnrollments = enrollments.map(cleanDoc3).filter((e) => {
        if (e.status === "removed") return false;
        if (String(e.accessToken || "").toUpperCase() !== accessToken) return false;
        if (enrollmentCode && String(e.enrollmentCode || "").toUpperCase() === enrollmentCode) return true;
        if (phone && phonesMatch2(e.phone, phone)) return true;
        return false;
      });
      if (matchingEnrollments.length === 0) {
        return res.status(403).json({ error: "INVALID_ACADEMY_CREDENTIALS" });
      }
      const studentPhone = matchingEnrollments[0].phone;
      const allStudentEnrollments = enrollments.map(cleanDoc3).filter(
        (e) => e.status !== "removed" && (e.id === matchingEnrollments[0].id || studentPhone && phonesMatch2(e.phone, studentPhone))
      );
      const confirmedEnrollments = allStudentEnrollments.filter(isEnrollmentConfirmedActive);
      const allEnrolledCourseIds = new Set(allStudentEnrollments.map((e) => String(e.courseId)));
      const confirmedCourseIds = new Set(confirmedEnrollments.map((e) => String(e.courseId)));
      const confirmedGroupIds = new Set(
        confirmedEnrollments.filter((e) => Boolean(e.groupId)).map((e) => String(e.groupId))
      );
      const enrolledCourses = courses.map(cleanDoc3).filter((c) => allEnrolledCourseIds.has(String(c.id)));
      const groupMap = new Map(groups.map((g) => [String(g.id), cleanDoc3(g)]));
      const unlockedGroups = confirmedEnrollments.filter((e) => Boolean(e.groupId) && groupMap.has(String(e.groupId))).map((e) => {
        const g = groupMap.get(String(e.groupId));
        return {
          id: String(g.id),
          courseId: String(g.courseId),
          nameAr: String(g.nameAr || ""),
          nameEn: String(g.nameEn || ""),
          scheduleSummary: String(g.scheduleSummary || ""),
          whatsappLink: sanitizeHttpUrl(g.whatsappLink) || ""
        };
      });
      const courseSessions = sessions.map(cleanDoc3).filter((s) => {
        if (!confirmedCourseIds.has(String(s.courseId))) return false;
        if (s.groupId) return confirmedGroupIds.has(String(s.groupId));
        return true;
      }).sort(
        (a, b) => `${a.sessionDate || ""} ${a.startTime || ""}`.localeCompare(`${b.sessionDate || ""} ${b.startTime || ""}`)
      );
      const courseNotifications = notifications.map(cleanDoc3).filter((n) => {
        if (!confirmedCourseIds.has(String(n.courseId))) return false;
        if (n.groupId) return confirmedGroupIds.has(String(n.groupId));
        return true;
      }).sort((a, b) => Date.parse(String(b.createdAt || "0")) - Date.parse(String(a.createdAt || "0")));
      const enrollmentIds = new Set(confirmedEnrollments.map((e) => String(e.id)));
      const myProgress = progressDocs.map(cleanDoc3).filter((p) => enrollmentIds.has(String(p.enrollmentId)));
      const sanitizedEnrollments = allStudentEnrollments.map((e) => ({
        ...e,
        paymentReceiptDataUrl: e.paymentReceiptDataUrl ? "[uploaded]" : null
      }));
      return res.json({
        enrollments: sanitizedEnrollments,
        courses: enrolledCourses,
        unlockedGroups,
        sessions: courseSessions,
        notifications: courseNotifications,
        progress: myProgress
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load TEKVORY student portal." });
    }
  });
  app.get("/api/admin/academy/overview", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const [platformDoc, courses, groups, enrollments, sessions, notifications, users] = await Promise.all([
        fetchFsDoc2("adminSettings/platformConfig"),
        listFsCollection2("academyCourses").catch(() => []),
        listFsCollection2("academyGroups").catch(() => []),
        listFsCollection2("academyEnrollments").catch(() => []),
        listFsCollection2("academySessions").catch(() => []),
        listFsCollection2("academyNotifications").catch(() => []),
        listFsCollection2("users").catch(() => [])
      ]);
      const cfg = platformDoc ? cleanDoc3(platformDoc) : {};
      const counts = computeGroupStats(groups, enrollments);
      const userMap = new Map(users.map((u) => [String(u.id), cleanDoc3(u)]));
      const enrichedGroups = groups.map(cleanDoc3).map((g) => {
        const enrolledCount = counts.get(String(g.id)) || 0;
        const supIds = Array.isArray(g.supervisorUserIds) ? g.supervisorUserIds.map(String) : [];
        return {
          ...g,
          enrolledCount,
          supervisorUserIds: supIds,
          supervisorNames: supIds.map((id) => {
            const u = userMap.get(id);
            return u ? String(u.displayNameAr || u.displayNameEn || u.username) : id;
          })
        };
      });
      const supervisors = users.map(cleanDoc3).filter((u) => u.status !== "disabled" && u.role === "tekvory_supervisor").map((u) => ({
        id: String(u.id),
        username: String(u.username),
        displayNameAr: String(u.displayNameAr || u.username),
        displayNameEn: String(u.displayNameEn || u.username)
      }));
      return res.json({
        settings: {
          academyEnabled: Boolean(cfg.academyEnabled),
          academyOpenAt: cfg.academyOpenAt || null,
          academyCloseAt: cfg.academyCloseAt || null,
          academyNameAr: normalizeTekvoryBrand(cfg.academyNameAr),
          academyNameEn: normalizeTekvoryBrand(cfg.academyNameEn),
          academyLogoUrl: cfg.academyLogoUrl || null,
          academyLogoPath: cfg.academyLogoPath || null
        },
        courses: courses.map(cleanDoc3).sort((a, b) => Date.parse(String(b.createdAt || "0")) - Date.parse(String(a.createdAt || "0"))),
        groups: enrichedGroups,
        supervisors,
        enrollments: enrollments.map(cleanDoc3).sort((a, b) => Date.parse(String(b.enrolledAt || "0")) - Date.parse(String(a.enrolledAt || "0"))),
        sessions: sessions.map(cleanDoc3).sort((a, b) => `${b.sessionDate || ""} ${b.startTime || ""}`.localeCompare(`${a.sessionDate || ""} ${a.startTime || ""}`)),
        notifications: notifications.map(cleanDoc3)
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load TEKVORY overview." });
    }
  });
  app.post("/api/admin/tekvory/groups", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const courseId = String(body.courseId || "").trim();
      const nameAr = String(body.nameAr || body.nameEn || "").trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || "").trim().slice(0, 160);
      if (!courseId || !nameAr) {
        return res.status(400).json({ error: "courseId and group name are required." });
      }
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `grp_${Date.now().toString(36)}_${crypto5.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`academyGroups/${encodeURIComponent(id)}`);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const rawCap = body.capacity !== void 0 ? Number(body.capacity) : existing?.capacity;
      const capacity = Number.isFinite(rawCap) && Number(rawCap) > 0 ? Math.round(Number(rawCap)) : null;
      const enrollmentStatus = body.enrollmentStatus === "closed" || body.enrollmentStatus === "full" ? body.enrollmentStatus : "open";
      const whatsappLink = body.whatsappLink ? sanitizeHttpUrl(String(body.whatsappLink)) : existing?.whatsappLink ? sanitizeHttpUrl(String(existing.whatsappLink)) : "";
      const rawIp = body.instapayInfo || {};
      const isFree = typeof rawIp.isFree === "boolean" ? rawIp.isFree : Boolean(existing?.instapayInfo?.isFree ?? true);
      const instapayInfo = {
        isFree,
        handleOrPhone: String(rawIp.handleOrPhone ?? existing?.instapayInfo?.handleOrPhone ?? "").trim().slice(0, 120),
        recipientName: String(rawIp.recipientName ?? existing?.instapayInfo?.recipientName ?? "").trim().slice(0, 120),
        amountEgp: isFree ? 0 : Math.max(0, Number(rawIp.amountEgp ?? existing?.instapayInfo?.amountEgp ?? 0)),
        instructionsAr: String(rawIp.instructionsAr ?? existing?.instapayInfo?.instructionsAr ?? "").trim().slice(0, 500),
        instructionsEn: String(rawIp.instructionsEn ?? existing?.instapayInfo?.instructionsEn ?? "").trim().slice(0, 500)
      };
      const supervisorUserIds = Array.isArray(body.supervisorUserIds) ? body.supervisorUserIds.map(String).filter(Boolean) : Array.isArray(existing?.supervisorUserIds) ? existing.supervisorUserIds.map(String) : [];
      const doc = {
        id,
        courseId,
        nameAr,
        nameEn,
        scheduleSummary: String(body.scheduleSummary ?? existing?.scheduleSummary ?? "").trim().slice(0, 240),
        capacity,
        enrollmentStatus,
        supervisorUserIds,
        whatsappLink,
        instapayInfo,
        active: typeof body.active === "boolean" ? body.active : existing?.active ?? true,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        { update: { name: `${basePath}/academyGroups/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }
      ];
      const allUsers = await listFsCollection2("users").catch(() => []);
      for (const u of allUsers) {
        if (u.role !== "tekvory_supervisor") continue;
        const currentIds = Array.isArray(u.tekvoryGroupIds) ? u.tekvoryGroupIds.map(String) : [];
        const shouldHave = supervisorUserIds.includes(String(u.id));
        const hasNow = currentIds.includes(id);
        if (shouldHave && !hasNow) {
          writes.push({
            update: {
              name: `${basePath}/users/${encodeURIComponent(String(u.id))}`,
              fields: toFsFields2({ ...cleanDoc3(u), tekvoryGroupIds: [...currentIds, id], updatedAt: nowIso })
            }
          });
        } else if (!shouldHave && hasNow) {
          writes.push({
            update: {
              name: `${basePath}/users/${encodeURIComponent(String(u.id))}`,
              fields: toFsFields2({
                ...cleanDoc3(u),
                tekvoryGroupIds: currentIds.filter((gid) => gid !== id),
                updatedAt: nowIso
              })
            }
          });
        }
      }
      const saved = await commitWithAdminReceipt2(writes, admin.proofHash, req.header("authorization"));
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to save TEKVORY group." });
      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: existing ? "update_tekvory_group" : "create_tekvory_group",
        targetType: "academyGroup",
        targetId: id,
        summary: `${existing ? "Updated" : "Created"} TEKVORY group "${nameEn}"`
      });
      return res.json({ success: true, group: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save TEKVORY group." });
    }
  });
  app.delete("/api/admin/tekvory/groups/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const id = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/academyGroups/${encodeURIComponent(id)}` }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to delete group." });
      return res.json({ success: true, deletedId: id });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete group." });
    }
  });
  app.patch("/api/admin/tekvory/enrollments/:id/verify", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(403).json({ error: "FORBIDDEN_ADMIN_ONLY_PAYMENT_CONFIRMATION" });
      }
      const enrollId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`academyEnrollments/${encodeURIComponent(enrollId)}`);
      if (!existing) return res.status(404).json({ error: "Enrollment not found." });
      const decision = req.body?.decision === "reject" ? "reject" : "approve";
      const rejectionReason = String(req.body?.rejectionReason || "").trim().slice(0, 300);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const updated = decision === "approve" ? {
        ...cleanDoc3(existing),
        status: "active",
        paymentStatus: "confirmed",
        confirmedBy: admin.actorName,
        confirmedAt: nowIso,
        rejectionReason: null
      } : {
        ...cleanDoc3(existing),
        status: "rejected",
        paymentStatus: "rejected",
        confirmedBy: admin.actorName,
        confirmedAt: nowIso,
        rejectionReason: rejectionReason || "Payment receipt could not be verified."
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields2(updated) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to update payment status." });
      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: `tekvory_payment_${decision}`,
        targetType: "academyEnrollment",
        targetId: enrollId,
        summary: `Admin ${decision}ed TEKVORY payment for ${existing.fullName} (${existing.enrollmentCode})`
      });
      return res.json({ success: true, enrollment: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Payment verification failed." });
    }
  });
  app.post("/api/admin/academy/courses", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `crs_${Date.now().toString(36)}_${crypto5.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`academyCourses/${encodeURIComponent(id)}`);
      const nameAr = String(body.nameAr || body.nameEn || "").trim().slice(0, 160);
      const nameEn = String(body.nameEn || body.nameAr || "").trim().slice(0, 160);
      if (!nameAr) return res.status(400).json({ error: "Course name is required." });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const payload = {
        id,
        nameAr,
        nameEn,
        descriptionAr: String(body.descriptionAr || "").trim().slice(0, 2e3),
        descriptionEn: String(body.descriptionEn || "").trim().slice(0, 2e3),
        instructor: String(body.instructor || "").trim().slice(0, 120),
        published: typeof body.published === "boolean" ? body.published : true,
        active: typeof body.active === "boolean" ? body.active : true,
        registrationOpen: typeof body.registrationOpen === "boolean" ? body.registrationOpen : true,
        regOpenDate: body.regOpenDate ? String(body.regOpenDate).trim() : null,
        regCloseDate: body.regCloseDate ? String(body.regCloseDate).trim() : null,
        startDate: body.startDate ? String(body.startDate).trim() : null,
        endDate: body.endDate ? String(body.endDate).trim() : null,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyCourses/${encodeURIComponent(id)}`, fields: toFsFields2(payload) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, course: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save course." });
    }
  });
  app.delete("/api/admin/academy/courses/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const courseId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/academyCourses/${encodeURIComponent(courseId)}` }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete course." });
    }
  });
  app.patch("/api/admin/academy/enrollments/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const enrollId = String(req.params.id || "").trim();
      const existing = await fetchFsDoc2(`academyEnrollments/${encodeURIComponent(enrollId)}`);
      if (!existing) return res.status(404).json({ error: "Enrollment not found." });
      const validStatuses = ["active", "pending", "pending_verification", "rejected", "removed"];
      const status = validStatuses.includes(String(req.body?.status)) ? String(req.body.status) : existing.status;
      const updated = {
        ...cleanDoc3(existing),
        status,
        paymentStatus: status === "active" ? "confirmed" : status === "rejected" ? "rejected" : existing.paymentStatus
      };
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}`, fields: toFsFields2(updated) } }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, enrollment: updated });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update enrollment." });
    }
  });
  app.delete("/api/admin/academy/enrollments/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const enrollId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [{ delete: `${basePath}/academyEnrollments/${encodeURIComponent(enrollId)}` }],
        admin.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to remove enrollment." });
    }
  });
  app.post("/api/admin/academy/sessions", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `acs_${Date.now().toString(36)}_${crypto5.randomBytes(2).toString("hex")}`;
      const existing = await fetchFsDoc2(`academySessions/${encodeURIComponent(id)}`);
      const courseId = String(body.courseId || "").trim();
      const groupId = body.groupId ? String(body.groupId).trim() : "";
      const courseDoc = courseId ? await fetchFsDoc2(`academyCourses/${encodeURIComponent(courseId)}`) : null;
      if (!courseDoc) return res.status(404).json({ error: "Target TEKVORY course not found." });
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 160);
      const sessionDate = String(body.sessionDate || "").trim().slice(0, 20);
      const startTime = String(body.startTime || "").trim().slice(0, 20);
      const endTime = String(body.endTime || "").trim().slice(0, 20);
      const meetingLink = sanitizeHttpUrl(body.meetingLink);
      const instructions = String(body.instructions || "").trim().slice(0, 1e3);
      const sendNotification2 = body.sendNotification !== false;
      if (!titleAr || !sessionDate || !startTime || !endTime || !meetingLink) {
        return res.status(400).json({ error: "Title, date, start/end times, and a valid meeting URL are required." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const sessionPayload = {
        id,
        courseId,
        groupId: groupId || null,
        titleAr,
        titleEn,
        sessionDate,
        startTime,
        endTime,
        meetingLink,
        instructions,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const writes = [
        { update: { name: `${basePath}/academySessions/${encodeURIComponent(id)}`, fields: toFsFields2(sessionPayload) } }
      ];
      let createdNotification = null;
      if (sendNotification2) {
        const notifId = `acn_${id}`.slice(0, 75);
        createdNotification = {
          id: notifId,
          courseId,
          groupId: groupId || null,
          sessionId: id,
          titleAr: `\u062C\u0644\u0633\u0629 \u0623\u0648\u0646\u0644\u0627\u064A\u0646: ${titleAr} (${courseDoc.nameAr})`,
          titleEn: `Online Session: ${titleEn} (${courseDoc.nameEn})`,
          messageAr: `\u0627\u0644\u0645\u0648\u0639\u062F: ${sessionDate} (${startTime} - ${endTime})${instructions ? ` \xB7 ${instructions}` : ""}`,
          messageEn: `Schedule: ${sessionDate} (${startTime} - ${endTime})${instructions ? ` \xB7 ${instructions}` : ""}`,
          meetingLink,
          sessionDate,
          startTime,
          endTime,
          createdAt: nowIso
        };
        writes.push({
          update: { name: `${basePath}/academyNotifications/${encodeURIComponent(notifId)}`, fields: toFsFields2(createdNotification) }
        });
      }
      const result = await commitWithAdminReceipt2(writes, admin.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, session: sessionPayload, notification: createdNotification });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save TEKVORY session." });
    }
  });
  app.delete("/api/admin/academy/sessions/:id", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const sessId = String(req.params.id || "").trim();
      const { basePath } = getFirestoreBase2();
      const result = await commitWithAdminReceipt2(
        [
          { delete: `${basePath}/academySessions/${encodeURIComponent(sessId)}` },
          { delete: `${basePath}/academyNotifications/${encodeURIComponent(`acn_${sessId}`)}` }
        ],
        admin.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete session." });
    }
  });
  function isSupervisorAuthorizedForGroup(actor, group) {
    if (isAdminRole2(actor.role)) return true;
    if (actor.role !== "tekvory_supervisor") return false;
    const gSups = Array.isArray(group.supervisorUserIds) ? group.supervisorUserIds.map(String) : [];
    return gSups.includes(actor.userId) || actor.tekvoryGroupIds.includes(String(group.id));
  }
  app.get("/api/tekvory/supervisor/groups", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      if (!isAdminRole2(actor.role) && actor.role !== "tekvory_supervisor") {
        return res.status(403).json({ error: "FORBIDDEN_SUPERVISOR_PORTAL" });
      }
      const [groups, courses, enrollments, sessions, progressDocs, notifications] = await Promise.all([
        listFsCollection2("academyGroups").catch(() => []),
        listFsCollection2("academyCourses").catch(() => []),
        listFsCollection2("academyEnrollments").catch(() => []),
        listFsCollection2("academySessions").catch(() => []),
        listFsCollection2("academyGroupProgress").catch(() => []),
        listFsCollection2("academyNotifications").catch(() => [])
      ]);
      const courseMap = new Map(courses.map((c) => [String(c.id), cleanDoc3(c)]));
      const assignedGroups = groups.map(cleanDoc3).filter((g) => isSupervisorAuthorizedForGroup(actor, g));
      const assignedGroupIds = new Set(assignedGroups.map((g) => String(g.id)));
      const assignedCourseIds = new Set(assignedGroups.map((g) => String(g.courseId)));
      const students = enrollments.map(cleanDoc3).filter((e) => e.groupId && assignedGroupIds.has(String(e.groupId)) && isEnrollmentConfirmedActive(e)).map((e) => ({
        id: String(e.id),
        courseId: String(e.courseId),
        groupId: String(e.groupId),
        enrollmentCode: String(e.enrollmentCode || ""),
        fullName: String(e.fullName || ""),
        phone: String(e.phone || ""),
        stage: e.stage || "",
        grade: e.grade || "",
        enrolledAt: e.enrolledAt || ""
      }));
      const groupSessions = sessions.map(cleanDoc3).filter((s) => s.groupId ? assignedGroupIds.has(String(s.groupId)) : assignedCourseIds.has(String(s.courseId)));
      const progress = progressDocs.map(cleanDoc3).filter((p) => assignedGroupIds.has(String(p.groupId)));
      const groupNotices = notifications.map(cleanDoc3).filter((n) => n.groupId && assignedGroupIds.has(String(n.groupId)));
      return res.json({
        groups: assignedGroups.map((g) => ({
          id: g.id,
          courseId: g.courseId,
          courseNameAr: courseMap.get(String(g.courseId))?.nameAr || g.courseId,
          courseNameEn: courseMap.get(String(g.courseId))?.nameEn || g.courseId,
          nameAr: g.nameAr,
          nameEn: g.nameEn,
          scheduleSummary: g.scheduleSummary || "",
          capacity: g.capacity ?? null,
          enrollmentStatus: g.enrollmentStatus || "open",
          activeCount: students.filter((s) => s.groupId === g.id).length
        })),
        students,
        sessions: groupSessions,
        progress,
        announcements: groupNotices
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load supervisor groups." });
    }
  });
  app.post("/api/tekvory/supervisor/progress", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const body = req.body || {};
      const groupId = String(body.groupId || "").trim();
      const enrollmentId = String(body.enrollmentId || "").trim();
      if (!groupId || !enrollmentId) {
        return res.status(400).json({ error: "groupId and enrollmentId are required." });
      }
      const [groupDoc, enrollDoc] = await Promise.all([
        fetchFsDoc2(`academyGroups/${encodeURIComponent(groupId)}`),
        fetchFsDoc2(`academyEnrollments/${encodeURIComponent(enrollmentId)}`)
      ]);
      if (!groupDoc || !isSupervisorAuthorizedForGroup(actor, cleanDoc3(groupDoc))) {
        return res.status(403).json({ error: "FORBIDDEN_OUTSIDE_SUPERVISOR_GROUP" });
      }
      if (!enrollDoc || String(enrollDoc.groupId) !== groupId || !isEnrollmentConfirmedActive(enrollDoc)) {
        return res.status(404).json({ error: "Confirmed student not found in this group." });
      }
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const attendancePercent = Math.min(100, Math.max(0, Math.round(Number(body.attendancePercent ?? 100))));
      const completedSessions = Math.max(0, Math.round(Number(body.completedSessions ?? 0)));
      const notes = String(body.notes || "").trim().slice(0, 600);
      const id = `prog_${enrollmentId}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const doc = {
        id,
        groupId,
        enrollmentId,
        studentName: String(enrollDoc.fullName || ""),
        attendancePercent,
        completedSessions,
        notes,
        updatedBy: actor.displayName,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyGroupProgress/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to save progress." });
      return res.json({ success: true, progress: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save student progress." });
    }
  });
  app.post("/api/tekvory/supervisor/announcements", async (req, res) => {
    try {
      const resolved = await resolveActor2(req);
      if (!resolved.authorized || !resolved.actor) {
        return res.status(401).json({ error: "Unauthorized request." });
      }
      const actor = resolved.actor;
      const body = req.body || {};
      const groupId = String(body.groupId || "").trim();
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 160);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 160);
      const messageAr = String(body.messageAr || body.messageEn || "").trim().slice(0, 800);
      const messageEn = String(body.messageEn || body.messageAr || "").trim().slice(0, 800);
      if (!groupId || !titleAr || !messageAr) {
        return res.status(400).json({ error: "groupId, title, and message are required." });
      }
      const groupDoc = await fetchFsDoc2(`academyGroups/${encodeURIComponent(groupId)}`);
      if (!groupDoc || !isSupervisorAuthorizedForGroup(actor, cleanDoc3(groupDoc))) {
        return res.status(403).json({ error: "FORBIDDEN_OUTSIDE_SUPERVISOR_GROUP" });
      }
      const proofHash = resolved.proofHash || await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const id = `acn_sup_${Date.now().toString(36)}_${crypto5.randomBytes(2).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const doc = {
        id,
        courseId: String(groupDoc.courseId),
        groupId,
        titleAr,
        titleEn,
        messageAr,
        messageEn,
        createdBy: actor.displayName,
        createdAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/academyNotifications/${encodeURIComponent(id)}`, fields: toFsFields2(doc) } }],
        proofHash,
        req.header("authorization")
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to publish group announcement." });
      return res.json({ success: true, announcement: doc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to publish group announcement." });
    }
  });
}

// serverPushRoutes.ts
import crypto6 from "node:crypto";
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
function cleanDoc4(doc) {
  const copy = { ...doc };
  delete copy._docName;
  return copy;
}
function isAdminRole3(role) {
  return role === "super_admin" || role === "admin";
}
function registerPushRoutes(app, deps) {
  const {
    resolveActor: resolveActor2,
    verifyAdminRequest: verifyAdminRequest2,
    getServerAdminProofHash: getServerAdminProofHash2,
    getFirestoreBase: getFirestoreBase2,
    fetchFsDoc: fetchFsDoc2,
    listFsCollection: listFsCollection2,
    commitWithAdminReceipt: commitWithAdminReceipt2,
    toFsFields: toFsFields2,
    writeAuditEntry,
    cryptoSeedSecret
  } = deps;
  let cachedVapid = null;
  async function ensureVapidKeys() {
    const envPub = String(process.env.VAPID_PUBLIC_KEY || "").trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || "").trim();
    const subject = String(process.env.VAPID_SUBJECT || "mailto:notifications@hacktivators.org").trim();
    if (envPub && envPriv) {
      cachedVapid = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapid;
    }
    if (cachedVapid) return cachedVapid;
    const existing = await fetchFsDoc2("adminSettings/pushConfig").catch(() => null);
    if (existing?.publicKey && existing?.privateKeyEncrypted) {
      const decrypted = decryptSecret(String(existing.privateKeyEncrypted), cryptoSeedSecret);
      if (decrypted) {
        cachedVapid = {
          publicKey: String(existing.publicKey),
          privateKey: decrypted,
          subject: String(existing.subject || subject)
        };
        return cachedVapid;
      }
    }
    const proofHash = await getServerAdminProofHash2();
    if (!proofHash) return null;
    const generated = generateVAPIDKeys();
    const encryptedPriv = encryptSecret(generated.privateKey, cryptoSeedSecret);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const { basePath } = getFirestoreBase2();
    const saved = await commitWithAdminReceipt2(
      [
        {
          update: {
            name: `${basePath}/adminSettings/pushConfig`,
            fields: toFsFields2({
              id: "pushConfig",
              publicKey: generated.publicKey,
              privateKeyEncrypted: encryptedPriv,
              subject,
              createdAt: String(existing?.createdAt || nowIso),
              updatedAt: nowIso
            })
          }
        }
      ],
      proofHash
    );
    if (!saved.ok) return null;
    cachedVapid = { publicKey: generated.publicKey, privateKey: generated.privateKey, subject };
    return cachedVapid;
  }
  async function requireAdminActor(req) {
    const resolved = await resolveActor2(req);
    if (resolved.authorized && resolved.actor && isAdminRole3(resolved.actor.role)) {
      const proofHash = resolved.proofHash || await getServerAdminProofHash2() || void 0;
      return {
        ok: Boolean(proofHash),
        proofHash,
        actorId: resolved.actor.userId,
        actorName: resolved.actor.displayName,
        actorRole: resolved.actor.role
      };
    }
    const legacy = await verifyAdminRequest2(req);
    if (legacy.authorized && legacy.proofHash) {
      return {
        ok: true,
        proofHash: legacy.proofHash,
        actorId: "admin",
        actorName: "Administrator",
        actorRole: "admin"
      };
    }
    return { ok: false, actorId: "", actorName: "", actorRole: "" };
  }
  app.get("/api/push/vapid-public-key", async (_req, res) => {
    try {
      const keys = await ensureVapidKeys();
      if (!keys) {
        return res.status(503).json({ supported: false, error: "Push VAPID configuration not ready." });
      }
      return res.json({ supported: true, publicKey: keys.publicKey });
    } catch (err) {
      return res.status(500).json({ supported: false, error: err?.message || "Failed to read VAPID key." });
    }
  });
  app.post("/api/push/subscribe", async (req, res) => {
    try {
      const body = req.body || {};
      const sub = body.subscription || body;
      const endpoint = sanitizeHttpUrl(sub?.endpoint);
      const p256dh = String(sub?.keys?.p256dh || "").trim();
      const auth = String(sub?.keys?.auth || "").trim();
      if (!endpoint || !p256dh || !auth) {
        return res.status(400).json({ error: "Valid PushSubscription (endpoint + keys) is required." });
      }
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const resolved = await resolveActor2(req).catch(() => ({ authorized: false, actor: void 0 }));
      const actor = resolved.authorized ? resolved.actor : void 0;
      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc2(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const prefs = body.preferences || existing?.preferences || {};
      const normalizedPrefs = {
        announcements: prefs.announcements !== false,
        teamTasks: prefs.teamTasks !== false,
        tekvoryUpdates: prefs.tekvoryUpdates !== false,
        eventAlerts: prefs.eventAlerts !== false
      };
      const platformHint = ["ios", "android", "desktop"].includes(String(body.platformHint)) ? String(body.platformHint) : String(existing?.platformHint || "desktop");
      const doc = {
        id: subId,
        endpoint,
        keys: { p256dh, auth },
        userId: actor?.userId || (body.userId ? String(body.userId).slice(0, 80) : existing?.userId ?? null),
        role: actor?.role || (body.role ? String(body.role).slice(0, 40) : existing?.role ?? "guest"),
        departmentIds: actor?.departmentIds || (Array.isArray(existing?.departmentIds) ? existing.departmentIds : []),
        tekvoryGroupIds: actor?.tekvoryGroupIds || (Array.isArray(body.tekvoryGroupIds) ? body.tekvoryGroupIds.map(String) : Array.isArray(existing?.tekvoryGroupIds) ? existing.tekvoryGroupIds : []),
        studentId: body.studentId ? String(body.studentId).slice(0, 80) : existing?.studentId ?? null,
        academyCode: body.academyCode ? String(body.academyCode).slice(0, 40) : existing?.academyCode ?? null,
        platformHint,
        preferences: normalizedPrefs,
        active: true,
        lastError: null,
        createdAt: String(existing?.createdAt || nowIso),
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase2();
      const saved = await commitWithAdminReceipt2(
        [{ update: { name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`, fields: toFsFields2(doc) } }],
        proofHash
      );
      if (!saved.ok) return res.status(502).json({ error: saved.error || "Failed to save subscription." });
      return res.json({ success: true, subscriptionId: subId, preferences: normalizedPrefs });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Push subscription failed." });
    }
  });
  app.post("/api/push/unsubscribe", async (req, res) => {
    try {
      const endpoint = sanitizeHttpUrl(req.body?.endpoint);
      if (!endpoint) return res.status(400).json({ error: "Valid endpoint is required." });
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc2(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      if (!existing) return res.json({ success: true });
      const { basePath } = getFirestoreBase2();
      await commitWithAdminReceipt2(
        [
          {
            update: {
              name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`,
              fields: toFsFields2({ ...cleanDoc4(existing), active: false, updatedAt: (/* @__PURE__ */ new Date()).toISOString() })
            }
          }
        ],
        proofHash
      );
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Unsubscribe failed." });
    }
  });
  app.patch("/api/push/preferences", async (req, res) => {
    try {
      const endpoint = sanitizeHttpUrl(req.body?.endpoint);
      if (!endpoint) return res.status(400).json({ error: "Valid endpoint is required." });
      const proofHash = await getServerAdminProofHash2();
      if (!proofHash) return res.status(503).json({ error: "SECURITY_NOT_READY" });
      const subId = `sub_${sha256Hex(endpoint).slice(0, 32)}`;
      const existing = await fetchFsDoc2(`pushSubscriptions/${encodeURIComponent(subId)}`).catch(() => null);
      if (!existing) return res.status(404).json({ error: "Subscription not registered." });
      const prefs = req.body?.preferences || {};
      const normalizedPrefs = {
        announcements: prefs.announcements !== false,
        teamTasks: prefs.teamTasks !== false,
        tekvoryUpdates: prefs.tekvoryUpdates !== false,
        eventAlerts: prefs.eventAlerts !== false
      };
      const { basePath } = getFirestoreBase2();
      await commitWithAdminReceipt2(
        [
          {
            update: {
              name: `${basePath}/pushSubscriptions/${encodeURIComponent(subId)}`,
              fields: toFsFields2({
                ...cleanDoc4(existing),
                preferences: normalizedPrefs,
                updatedAt: (/* @__PURE__ */ new Date()).toISOString()
              })
            }
          }
        ],
        proofHash
      );
      return res.json({ success: true, preferences: normalizedPrefs });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update preferences." });
    }
  });
  app.get("/api/admin/push/campaigns", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok) return res.status(401).json({ error: "Unauthorized administrator request." });
      const [campaigns, subscriptions] = await Promise.all([
        listFsCollection2("pushNotifications").catch(() => []),
        listFsCollection2("pushSubscriptions").catch(() => [])
      ]);
      const activeSubs = subscriptions.filter((s) => s.active !== false);
      const byPlatform = { ios: 0, android: 0, desktop: 0 };
      for (const s of activeSubs) {
        const p = s.platformHint;
        if (p === "ios") byPlatform.ios++;
        else if (p === "android") byPlatform.android++;
        else byPlatform.desktop++;
      }
      return res.json({
        campaigns: campaigns.map(cleanDoc4).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
        activeSubscribersCount: activeSubs.length,
        byPlatform
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load push campaigns." });
    }
  });
  app.post("/api/admin/push/send", async (req, res) => {
    try {
      const admin = await requireAdminActor(req);
      if (!admin.ok || !admin.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const vapid = await ensureVapidKeys();
      if (!vapid) {
        return res.status(503).json({ error: "VAPID keys could not be initialized." });
      }
      setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
      const body = req.body || {};
      const titleAr = String(body.titleAr || body.titleEn || "").trim().slice(0, 120);
      const titleEn = String(body.titleEn || body.titleAr || "").trim().slice(0, 120);
      const bodyAr = String(body.bodyAr || body.bodyEn || "").trim().slice(0, 320);
      const bodyEn = String(body.bodyEn || body.bodyAr || "").trim().slice(0, 320);
      const audienceType = String(body.audienceType || "all");
      const audienceTargetId = body.audienceTargetId ? String(body.audienceTargetId).trim() : null;
      const targetView = String(body.targetView || "welcome").slice(0, 40);
      if (!titleAr || !bodyAr) {
        return res.status(400).json({ error: "Notification title and message body are required." });
      }
      const [subscriptions, academyEnrollments] = await Promise.all([
        listFsCollection2("pushSubscriptions").catch(() => []),
        audienceType === "tekvory_group" && audienceTargetId ? listFsCollection2("academyEnrollments").catch(() => []) : Promise.resolve([])
      ]);
      const groupEnrollCodes = new Set(
        academyEnrollments.filter((e) => String(e.groupId) === audienceTargetId && e.status === "active").map((e) => String(e.enrollmentCode || ""))
      );
      const targets = subscriptions.map(cleanDoc4).filter((sub) => sub.active !== false && sub.endpoint && sub.keys?.p256dh && sub.keys?.auth).filter((sub) => {
        const role = String(sub.role || "guest");
        const depts = Array.isArray(sub.departmentIds) ? sub.departmentIds.map(String) : [];
        const grpIds = Array.isArray(sub.tekvoryGroupIds) ? sub.tekvoryGroupIds.map(String) : [];
        switch (audienceType) {
          case "team_members":
            return ["super_admin", "admin", "department_head", "team_member"].includes(role);
          case "department":
            return Boolean(audienceTargetId && depts.includes(audienceTargetId));
          case "individual_member":
            return Boolean(audienceTargetId && sub.userId === audienceTargetId);
          case "students":
            return Boolean(sub.studentId || role === "student");
          case "tekvory_group":
            return Boolean(
              audienceTargetId && (grpIds.includes(audienceTargetId) || sub.academyCode && groupEnrollCodes.has(String(sub.academyCode)))
            );
          case "event_applicants":
            return sub.preferences?.eventAlerts !== false;
          case "role":
            return Boolean(audienceTargetId && role === audienceTargetId);
          case "all":
          default:
            return sub.preferences?.announcements !== false;
        }
      });
      const campaignId = `push_${Date.now().toString(36)}_${crypto6.randomBytes(3).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let sentCount = 0;
      let failedCount = 0;
      let prunedCount = 0;
      const { basePath } = getFirestoreBase2();
      const writes = [];
      const payloadString = JSON.stringify({
        title: titleAr,
        titleEn,
        body: bodyAr,
        bodyEn,
        icon: "/pwa-192x192.png",
        badge: "/pwa-192x192.png",
        tag: campaignId,
        targetView,
        url: "/w",
        dir: "rtl",
        campaignId
      });
      await Promise.all(
        targets.map(async (sub) => {
          try {
            await sendNotification(
              {
                endpoint: String(sub.endpoint),
                keys: {
                  p256dh: String(sub.keys.p256dh),
                  auth: String(sub.keys.auth)
                }
              },
              payloadString
            );
            sentCount++;
          } catch (err) {
            const statusCode = Number(err?.statusCode || 0);
            if (statusCode === 404 || statusCode === 410) {
              prunedCount++;
              writes.push({
                update: {
                  name: `${basePath}/pushSubscriptions/${encodeURIComponent(String(sub.id))}`,
                  fields: toFsFields2({
                    ...sub,
                    active: false,
                    lastError: `HTTP ${statusCode} Gone`,
                    updatedAt: nowIso
                  })
                }
              });
            } else {
              failedCount++;
            }
          }
        })
      );
      const campaignDoc = {
        id: campaignId,
        titleAr,
        titleEn,
        bodyAr,
        bodyEn,
        audienceType,
        audienceTargetId,
        targetView,
        sentCount,
        failedCount,
        prunedCount,
        matchedCount: targets.length,
        createdByName: admin.actorName,
        createdAt: nowIso
      };
      const logId = `plog_${campaignId}`;
      const logDoc = {
        id: logId,
        campaignId,
        audienceType,
        audienceTargetId,
        matchedCount: targets.length,
        sentCount,
        failedCount,
        prunedCount,
        createdAt: nowIso
      };
      writes.push(
        { update: { name: `${basePath}/pushNotifications/${encodeURIComponent(campaignId)}`, fields: toFsFields2(campaignDoc) } },
        { update: { name: `${basePath}/pushDeliveryLogs/${encodeURIComponent(logId)}`, fields: toFsFields2(logDoc) } }
      );
      await commitWithAdminReceipt2(writes, admin.proofHash, req.header("authorization"));
      void writeAuditEntry(admin.proofHash, {
        actorId: admin.actorId,
        actorName: admin.actorName,
        actorRole: admin.actorRole,
        action: "send_push_campaign",
        targetType: "pushNotifications",
        targetId: campaignId,
        summary: `Broadcast push "${titleEn}" (${audienceType}): sent=${sentCount}, pruned=${prunedCount}, failed=${failedCount}`
      });
      return res.json({ success: true, campaign: campaignDoc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Push campaign dispatch failed." });
    }
  });
}

// serverSeoRoutes.ts
import fs from "node:fs";
import path from "node:path";

// src/config/seo.ts
var SEO_BRAND_NAME = "Hacktivators";
var SEO_DEFAULT_OG_IMAGE = "/pwa-512x512.png";
var SEO_LOGO_IMAGE = "/assets/aistudio/IMG_20261119_203315_a15e08fd.jpg";
var SEO_VERIFICATION_FILE = "/google0d8fae46069f8f86.html";
var SEO_FAQS = [
  {
    question: {
      ar: "\u0645\u0627 \u0647\u064A \u0645\u0646\u0635\u0629 Hacktivators\u061F",
      en: "What is Hacktivators?"
    },
    answer: {
      ar: "Hacktivators \u0647\u064A \u0645\u0646\u0635\u0629 \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0645\u0628\u0627\u062F\u0631\u0629 \u0637\u0644\u0627\u0628\u064A\u0629 \u0645\u062E\u0635\u0635\u0629 \u0644\u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629\u060C \u0648\u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A\u0629 \u0641\u064A \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A\u060C \u0648\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062C\u062F\u0627\u0648\u0644 \u0648\u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A \u0648\u0627\u0644\u0634\u0647\u0627\u062F\u0627\u062A.",
      en: "Hacktivators is an educational technology platform and student technology initiative dedicated to organizing technical events, hands-on programming and ICT workshops, dynamic scheduling, attendance tracking, evaluations, and certificates."
    }
  },
  {
    question: {
      ar: "\u0645\u0627 \u0647\u0648 \u0646\u0638\u0627\u0645 TEKVORY \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u061F",
      en: "What is TEKVORY?"
    },
    answer: {
      ar: "TEKVORY \u0647\u0648 \u0627\u0644\u0642\u0633\u0645 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A \u062F\u0627\u062E\u0644 \u0645\u0646\u0635\u0629 Hacktivators\u060C \u0648\u064A\u0636\u0645 \u0627\u0644\u0645\u0633\u0627\u0631\u0627\u062A \u0648\u0627\u0644\u062F\u0648\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629\u060C \u0648\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u0645\u062A\u0627\u062D\u0629\u060C \u0648\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062C\u0644\u0633\u0627\u062A\u060C \u0648\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u062E\u0635\u0635\u0629 \u0644\u0644\u0637\u0644\u0627\u0628 \u0627\u0644\u0645\u0633\u062C\u0644\u064A\u0646.",
      en: "TEKVORY is the educational system inside the Hacktivators platform, hosting structured technical courses, active enrollment details, session schedules, and targeted notifications for enrolled students."
    }
  },
  {
    question: {
      ar: "\u0643\u064A\u0641 \u064A\u0645\u0643\u0646\u0646\u064A \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0644\u0641\u0639\u0627\u0644\u064A\u0629 \u0623\u0648 \u0648\u0631\u0634\u0629 \u0641\u064A Hacktivators\u061F",
      en: "How can I apply for a Hacktivators event or workshop?"
    },
    answer: {
      ar: "\u064A\u0645\u0643\u0646\u0643 \u0632\u064A\u0627\u0631\u0629 \u0635\u0641\u062D\u0629 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0644\u0644\u0627\u0637\u0644\u0627\u0639 \u0639\u0644\u0649 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u0645\u0641\u062A\u0648\u062D\u0629 \u062D\u0627\u0644\u064A\u0627\u064B\u060C \u0648\u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0642\u0648\u0627\u0639\u062F \u0627\u0644\u0623\u0647\u0644\u064A\u0629 \u0648\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0641\u0639\u0627\u0644\u064A\u0629\u060C \u062B\u0645 \u062A\u0639\u0628\u0626\u0629 \u0646\u0645\u0648\u0630\u062C \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0645\u0628\u0627\u0634\u0631\u0629.",
      en: "Visit the Events page to view currently open events, review eligibility rules and application deadlines for each event, and submit the online application form directly."
    }
  },
  {
    question: {
      ar: "\u0643\u064A\u0641 \u0623\u0646\u0636\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 Hacktivators\u061F",
      en: "How do I join the Hacktivators team?"
    },
    answer: {
      ar: "\u0639\u0646\u062F \u0641\u062A\u062D \u0628\u0627\u0628 \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645\u060C \u064A\u0645\u0643\u0646\u0643 \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0639\u0628\u0631 \u0635\u0641\u062D\u0629 \u0627\u0644\u0639\u0636\u0648\u064A\u0629 \u0648\u062A\u062D\u062F\u064A\u062F \u0627\u0647\u062A\u0645\u0627\u0645\u0627\u062A\u0643 \u0648\u0645\u0647\u0627\u0631\u0627\u062A\u0643 \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0623\u0648 \u0627\u0644\u062A\u0646\u0638\u064A\u0645\u064A\u0629\u060C \u0648\u062A\u062A\u0645 \u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0648\u062C\u062F\u0648\u0644\u0629 \u0627\u0644\u0645\u0642\u0627\u0628\u0644\u0627\u062A \u0627\u0644\u0641\u0631\u062F\u064A\u0629 \u0645\u0646 \u062E\u0644\u0627\u0644 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0645\u0646\u0635\u0629.",
      en: "When recruitment is open, submit your application on the Membership page with your technical or organizational interests and skills. Applications are reviewed and individual interviews are scheduled by platform administrators."
    }
  },
  {
    question: {
      ar: "\u0623\u064A\u0646 \u0623\u062C\u062F \u062C\u062F\u0648\u0644 \u0627\u0644\u0648\u0631\u0634 \u0648\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062C\u0644\u0633\u0627\u062A\u061F",
      en: "Where can I find the workshop schedule and session times?"
    },
    answer: {
      ar: "\u062A\u0639\u0631\u0636 \u0635\u0641\u062D\u0629 \u0627\u0644\u062C\u062F\u0648\u0644 \u0627\u0644\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u0645\u0628\u0627\u0634\u0631\u0629 \u0644\u0644\u0648\u0631\u0634 \u0648\u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0648\u0627\u0644\u0645\u062F\u0631\u0628\u064A\u0646\u060C \u0643\u0645\u0627 \u064A\u0645\u0643\u0646 \u0644\u0644\u0637\u0644\u0627\u0628 \u0627\u0644\u0645\u0633\u062C\u0644\u064A\u0646 \u0645\u062A\u0627\u0628\u0639\u0629 \u0645\u062C\u0645\u0648\u0639\u0627\u062A\u0647\u0645 \u0648\u0628\u0637\u0627\u0642\u0627\u062A \u0627\u0644\u062D\u0636\u0648\u0631 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0647\u0645 \u0639\u0628\u0631 \u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0637\u0627\u0644\u0628.",
      en: "The Schedule page displays live workshop times, groups, and instructors. Registered students can also view their assigned group and pass inside the Student Dashboard."
    }
  },
  {
    question: {
      ar: "\u0643\u064A\u0641 \u0623\u062D\u0635\u0644 \u0639\u0644\u0649 \u0634\u0647\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u0623\u0648 \u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A\u061F",
      en: "How do evaluations and certificates work?"
    },
    answer: {
      ar: "\u0628\u0639\u062F \u062D\u0636\u0648\u0631 \u0627\u0644\u0648\u0631\u0634 \u0648\u0625\u0643\u0645\u0627\u0644 \u062A\u0642\u064A\u064A\u0645\u0627\u062A \u0627\u0644\u062C\u0644\u0633\u0627\u062A \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0641\u064A \u0645\u0648\u0639\u062F\u0647\u0627 \u0639\u0628\u0631 \u0635\u0641\u062D\u0629 \u0627\u0644\u0634\u0647\u0627\u062F\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A\u060C \u062A\u0635\u0628\u062D \u0634\u0647\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u0627\u0644\u0631\u0642\u0645\u064A\u0629 \u062C\u0627\u0647\u0632\u0629 \u0644\u0644\u0639\u0631\u0636 \u0644\u0644\u0637\u0644\u0627\u0628 \u0627\u0644\u0645\u0624\u0647\u0644\u064A\u0646.",
      en: "After attending workshops and completing the scheduled session evaluations through the Certificates page, eligible students can access their digital certificates of appreciation."
    }
  },
  {
    question: {
      ar: "\u0647\u0644 \u0627\u0644\u0645\u0646\u0635\u0629 \u0645\u062A\u0627\u062D\u0629 \u0628\u0627\u0644\u0644\u063A\u062A\u064A\u0646 \u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u0648\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629\u061F",
      en: "Is the platform available in both Arabic and English?"
    },
    answer: {
      ar: "\u0646\u0639\u0645\u060C \u062A\u062F\u0639\u0645 \u0645\u0646\u0635\u0629 Hacktivators \u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u0628\u0627\u0644\u0644\u063A\u062A\u064A\u0646 \u0627\u0644\u0639\u0631\u0628\u064A\u0629 (RTL) \u0648\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629 (LTR)\u060C \u0648\u064A\u0645\u0643\u0646 \u0627\u0644\u062A\u0628\u062F\u064A\u0644 \u0628\u064A\u0646\u0647\u0645\u0627 \u0641\u064A \u0623\u064A \u0648\u0642\u062A \u0645\u0646 \u0634\u0631\u064A\u0637 \u0627\u0644\u062A\u0646\u0642\u0644 \u0627\u0644\u0639\u0644\u0648\u064A.",
      en: "Yes, Hacktivators supports both Arabic (RTL) and English (LTR) interfaces, and visitors can switch languages anytime from the top navigation bar."
    }
  }
];
var SEO_ROUTES = [
  {
    view: "welcome",
    path: "/",
    aliases: ["/w", "/home"],
    indexable: true,
    sitemapPriority: "1.0",
    changefreq: "daily",
    title: {
      ar: "Hacktivators \u2014 \u0645\u0646\u0635\u0629 \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629",
      en: "Hacktivators \u2014 Educational Technology & Events Platform"
    },
    description: {
      ar: "\u0645\u0646\u0635\u0629 Hacktivators \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0644\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629\u060C \u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A\u060C \u0627\u0644\u062C\u062F\u0627\u0648\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631\u0629\u060C \u0648\u0646\u0638\u0627\u0645 TEKVORY \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A.",
      en: "Hacktivators is an educational technology platform for technical events, programming and ICT workshops, live schedules, and TEKVORY."
    },
    h1: {
      ar: "Hacktivators \u2014 \u0645\u0646\u0635\u0629 \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u0627\u0628\u062A\u0643\u0627\u0631",
      en: "Hacktivators \u2014 Educational Technology & Innovation"
    },
    ogType: "website",
    schemaTypes: ["Organization", "WebSite", "WebPage"],
    keywords: [
      { ar: "\u0645\u0646\u0635\u0629 \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u062A\u0639\u0644\u064A\u0645\u064A\u0629", en: "Educational Technology Platform" },
      { ar: "\u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0627\u0644\u062A\u0642\u0646\u064A\u0629", en: "Educational Events Management" },
      { ar: "\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0629 \u0637\u0644\u0627\u0628\u064A\u0629", en: "Student Technology Activities" },
      { ar: "\u0645\u062C\u062A\u0645\u0639 \u062A\u0642\u0646\u064A", en: "Technology Community" }
    ],
    summaryBullets: [
      { ar: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0648\u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0641\u0627\u0639\u0644\u064A\u0629 \u0644\u0644\u0637\u0644\u0627\u0628", en: "Technical event and interactive workshop management" },
      { ar: "\u062C\u062F\u0627\u0648\u0644 \u0645\u0628\u0627\u0634\u0631\u0629 \u0648\u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0648\u0627\u0644\u062D\u0636\u0648\u0631", en: "Live session schedules, groups, and attendance tracking" },
      { ar: "\u0646\u0638\u0627\u0645 TEKVORY \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A \u0644\u0644\u0645\u0633\u0627\u0631\u0627\u062A \u0648\u0627\u0644\u062F\u0648\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629", en: "TEKVORY educational system for structured tech courses" }
    ]
  },
  {
    view: "about",
    path: "/about",
    aliases: ["/mission"],
    indexable: true,
    sitemapPriority: "0.9",
    changefreq: "monthly",
    title: {
      ar: "\u0639\u0646 Hacktivators \u0648\u0631\u0633\u0627\u0644\u062A\u0646\u0627 | \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0648\u0627\u0644\u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A",
      en: "About Hacktivators & Our Mission | EdTech Community"
    },
    description: {
      ar: "\u062A\u0639\u0631\u0641 \u0639\u0644\u0649 \u0631\u0633\u0627\u0644\u0629 Hacktivators \u0648\u062F\u0648\u0631\u0647\u0627 \u0643\u0645\u0628\u0627\u062F\u0631\u0629 \u0648\u0645\u062C\u062A\u0645\u0639 \u062A\u0642\u0646\u064A \u062A\u0639\u0644\u064A\u0645\u064A \u0641\u064A \u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0648\u062F\u0639\u0645 \u0645\u0647\u0627\u0631\u0627\u062A \u0627\u0644\u0637\u0644\u0627\u0628.",
      en: "Learn about Hacktivators, our mission, and how our student technology initiative organizes workshops, technical events, and learning programs."
    },
    h1: {
      ar: "\u0639\u0646 Hacktivators \u0648\u0631\u0633\u0627\u0644\u062A\u0646\u0627",
      en: "About Hacktivators & Our Mission"
    },
    ogType: "article",
    schemaTypes: ["Organization", "WebPage", "Article", "BreadcrumbList"],
    keywords: [
      { ar: "\u0639\u0646 Hacktivators", en: "About Hacktivators" },
      { ar: "\u0645\u062C\u062A\u0645\u0639 \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627", en: "Technology Community" },
      { ar: "\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u062C\u0627\u0645\u0639\u064A\u0629 \u0648\u0637\u0644\u0627\u0628\u064A\u0629", en: "University Technology Initiatives" },
      { ar: "\u0627\u0644\u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A \u0648\u0627\u0644\u062A\u0642\u0646\u064A", en: "Applied Technology Education" }
    ],
    summaryBullets: [
      { ar: "\u062A\u0645\u0643\u064A\u0646 \u0627\u0644\u0637\u0644\u0627\u0628 \u0645\u0646 \u0627\u0644\u062A\u0639\u0644\u0645 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A \u0641\u064A \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0648\u0627\u0644\u0628\u0631\u0645\u062C\u0629", en: "Empowering students through hands-on technology learning" },
      { ar: "\u062A\u0646\u0638\u064A\u0645 \u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0648\u0648\u0631\u0634 \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0628\u0623\u0633\u0644\u0648\u0628 \u0627\u062D\u062A\u0631\u0627\u0641\u064A \u0648\u0645\u0646\u0638\u0645", en: "Delivering well-organized educational events and workshops" },
      { ar: "\u062A\u0648\u0641\u064A\u0631 \u0628\u064A\u0626\u0629 \u062A\u0641\u0627\u0639\u0644\u064A\u0629 \u0644\u0644\u0639\u0645\u0644 \u0627\u0644\u062C\u0645\u0627\u0639\u064A \u0648\u0627\u0644\u062A\u0637\u0648\u0631 \u0627\u0644\u062A\u0642\u0646\u064A", en: "Building a collaborative environment for technical growth" }
    ]
  },
  {
    view: "programs",
    path: "/programs",
    aliases: ["/initiatives"],
    indexable: true,
    sitemapPriority: "0.9",
    changefreq: "weekly",
    title: {
      ar: "\u0627\u0644\u0628\u0631\u0627\u0645\u062C \u0648\u0627\u0644\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 | \u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A",
      en: "Programs & Initiatives | Programming & ICT Education"
    },
    description: {
      ar: "\u0627\u0633\u062A\u0643\u0634\u0641 \u0628\u0631\u0627\u0645\u062C \u0648\u0645\u0628\u0627\u062F\u0631\u0627\u062A Hacktivators \u0641\u064A \u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0628\u0631\u0645\u062C\u0629\u060C \u0627\u0644\u0648\u0639\u064A \u0627\u0644\u0631\u0642\u0645\u064A\u060C \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A\u060C \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629\u060C \u0648\u0646\u0638\u0627\u0645 TEKVORY.",
      en: "Explore Hacktivators programs and initiatives in programming education, digital safety, ICT education, educational events, and TEKVORY."
    },
    h1: {
      ar: "\u0627\u0644\u0628\u0631\u0627\u0645\u062C \u0648\u0627\u0644\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0641\u064A Hacktivators",
      en: "Hacktivators Programs & Initiatives"
    },
    ogType: "article",
    schemaTypes: ["WebPage", "Article", "BreadcrumbList"],
    keywords: [
      { ar: "\u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0628\u0631\u0645\u062C\u0629", en: "Programming Education" },
      { ar: "\u062A\u0639\u0644\u064A\u0645 \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0648\u0627\u0644\u0627\u062A\u0635\u0627\u0644\u0627\u062A", en: "ICT Education" },
      { ar: "\u0628\u0631\u0627\u0645\u062C \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u062A\u0642\u0646\u064A\u0629", en: "Educational Technology Programs" },
      { ar: "\u0623\u0646\u0634\u0637\u0629 \u062A\u0642\u0646\u064A\u0629 \u0644\u0644\u0637\u0644\u0627\u0628", en: "Student Technology Activities" }
    ],
    summaryBullets: [
      { ar: "\u0648\u0631\u0634 \u062A\u0641\u0627\u0639\u0644\u064A\u0629 \u0641\u064A \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u0645\u0643\u0648\u0646\u0627\u062A \u0627\u0644\u062D\u0627\u0633\u0628 \u0648\u0627\u0644\u0623\u0645\u0627\u0646 \u0627\u0644\u0631\u0642\u0645\u064A", en: "Interactive workshops in programming, hardware, and digital safety" },
      { ar: "\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0645\u0646\u0638\u0645\u0629 \u0645\u0639 \u062A\u0633\u062C\u064A\u0644 \u0648\u0625\u062F\u0627\u0631\u0629 \u062D\u0636\u0648\u0631 \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A\u0629", en: "Structured educational events with online registration and attendance" },
      { ar: "\u0645\u0643\u062A\u0628\u0629 \u0641\u064A\u062F\u064A\u0648\u0647\u0627\u062A \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0645\u0633\u0627\u0631\u0627\u062A \u062A\u062F\u0631\u064A\u0628\u064A\u0629 \u0639\u0628\u0631 TEKVORY", en: "Educational video library and structured courses via TEKVORY" }
    ]
  },
  {
    view: "events",
    path: "/events",
    indexable: true,
    sitemapPriority: "0.9",
    changefreq: "daily",
    title: {
      ar: "\u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u0642\u0646\u064A\u0629 | Hacktivators",
      en: "Educational & Technical Events | Hacktivators"
    },
    description: {
      ar: "\u062A\u0627\u0628\u0639 \u0623\u062D\u062F\u062B \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0627\u0644\u062A\u064A \u062A\u0646\u0638\u0645\u0647\u0627 Hacktivators\u060C \u0648\u0627\u0637\u0644\u0639 \u0639\u0644\u0649 \u0634\u0631\u0648\u0637 \u0627\u0644\u0623\u0647\u0644\u064A\u0629 \u0648\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0645\u0628\u0627\u0634\u0631\u0629.",
      en: "Browse upcoming and active educational technology events organized by Hacktivators, check eligibility rules, and apply directly online."
    },
    h1: {
      ar: "\u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0627\u0644\u062A\u0642\u0646\u064A\u0629",
      en: "Educational & Technical Events"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "Event", "BreadcrumbList"],
    keywords: [
      { ar: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629", en: "Educational Events Management" },
      { ar: "\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u062A\u0642\u0646\u064A\u0629 \u0644\u0644\u0637\u0644\u0627\u0628", en: "Student Tech Events" },
      { ar: "\u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0644\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629", en: "Technical Event Registration" }
    ]
  },
  {
    view: "workshops",
    path: "/workshops",
    indexable: true,
    sitemapPriority: "0.9",
    changefreq: "weekly",
    title: {
      ar: "\u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 | Hacktivators",
      en: "Programming & Technology Workshops | Hacktivators"
    },
    description: {
      ar: "\u062A\u0639\u0631\u0641 \u0639\u0644\u0649 \u0648\u0631\u0634 \u0627\u0644\u0639\u0645\u0644 \u0627\u0644\u0639\u0645\u0644\u064A\u0629 \u0641\u064A \u0627\u0644\u0628\u0631\u0645\u062C\u0629\u060C \u0627\u0644\u0623\u0645\u0627\u0646 \u0627\u0644\u0631\u0642\u0645\u064A\u060C \u0645\u0643\u0648\u0646\u0627\u062A \u0627\u0644\u062D\u0627\u0633\u0628\u060C \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A\u060C \u0648\u0645\u0647\u0627\u0631\u0627\u062A \u0627\u0644\u0639\u0631\u0636 \u0636\u0645\u0646 \u0645\u0646\u0635\u0629 Hacktivators.",
      en: "Discover hands-on Hacktivators workshops covering programming, digital safety, computer hardware, AI awareness, and presentation skills."
    },
    h1: {
      ar: "\u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u062A\u0641\u0627\u0639\u0644\u064A\u0629",
      en: "Programming & Technology Workshops"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "Course", "BreadcrumbList"],
    keywords: [
      { ar: "\u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629", en: "Programming Workshops" },
      { ar: "\u0648\u0631\u0634 \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A", en: "ICT Workshops" },
      { ar: "\u0627\u0644\u062A\u062F\u0631\u064A\u0628 \u0627\u0644\u062A\u0642\u0646\u064A \u0627\u0644\u0639\u0645\u0644\u064A", en: "Hands-on Technical Training" }
    ]
  },
  {
    view: "schedule",
    path: "/schedule",
    indexable: true,
    sitemapPriority: "0.8",
    changefreq: "daily",
    title: {
      ar: "\u0627\u0644\u062C\u062F\u0648\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0644\u0644\u0648\u0631\u0634 \u0648\u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A | Hacktivators",
      en: "Live Workshop & Event Schedule | Hacktivators"
    },
    description: {
      ar: "\u0627\u0637\u0644\u0639 \u0639\u0644\u0649 \u0627\u0644\u062C\u062F\u0648\u0644 \u0627\u0644\u0632\u0645\u0646\u064A \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0644\u0648\u0631\u0634 Hacktivators \u0648\u062A\u0648\u0632\u064A\u0639 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0648\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062C\u0644\u0633\u0627\u062A \u0648\u0623\u0633\u0645\u0627\u0621 \u0627\u0644\u0645\u062F\u0631\u0628\u064A\u0646 \u0628\u062A\u062D\u062F\u064A\u062B \u0641\u0648\u0631\u064A.",
      en: "View the live Hacktivators timetable with session times, assigned groups, breaks, and instructor details updated in real time."
    },
    h1: {
      ar: "\u0627\u0644\u062C\u062F\u0648\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0644\u0644\u0648\u0631\u0634 \u0648\u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A",
      en: "Live Workshop & Event Schedule"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u062C\u062F\u0648\u0644 \u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629", en: "Workshop Schedule" },
      { ar: "\u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629", en: "Educational Event Timetable" }
    ]
  },
  {
    view: "academy",
    path: "/tekvory",
    aliases: ["/academy"],
    indexable: true,
    sitemapPriority: "0.9",
    changefreq: "weekly",
    title: {
      ar: "TEKVORY \u2014 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A \u0648\u0627\u0644\u062F\u0648\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629 | Hacktivators",
      en: "TEKVORY \u2014 Educational System & Tech Courses | Hacktivators"
    },
    description: {
      ar: "\u062A\u0639\u0631\u0641 \u0639\u0644\u0649 TEKVORY \u062F\u0627\u062E\u0644 \u0645\u0646\u0635\u0629 Hacktivators\u060C \u0648\u0627\u0633\u062A\u0643\u0634\u0641 \u0627\u0644\u062F\u0648\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0627\u0644\u0645\u062A\u0627\u062D\u0629\u060C \u0645\u0648\u0627\u0639\u064A\u062F \u0627\u0644\u062A\u062F\u0631\u064A\u0628\u060C \u0648\u0645\u0633\u0627\u0631\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u0645 \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A \u0644\u0644\u0637\u0644\u0627\u0628.",
      en: "Discover TEKVORY inside Hacktivators to explore available technical courses, schedules, and structured learning tracks for students."
    },
    h1: {
      ar: "TEKVORY \u2014 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A \u0627\u0644\u062A\u0637\u0628\u064A\u0642\u064A",
      en: "TEKVORY \u2014 Applied Educational System"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "Course", "BreadcrumbList"],
    keywords: [
      { ar: "TEKVORY", en: "TEKVORY" },
      { ar: "\u062F\u0648\u0631\u0627\u062A \u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627", en: "Programming & Technology Courses" },
      { ar: "\u0627\u0644\u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u062A\u0642\u0646\u064A \u0644\u0644\u0637\u0644\u0627\u0628", en: "Student Technical Education" }
    ]
  },
  {
    view: "team",
    path: "/team",
    indexable: true,
    sitemapPriority: "0.7",
    changefreq: "monthly",
    title: {
      ar: "\u0641\u0631\u064A\u0642 Hacktivators | \u0627\u0644\u0623\u0639\u0636\u0627\u0621 \u0648\u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0637\u0644\u0627\u0628\u064A\u0629",
      en: "Hacktivators Team | Members & Leadership"
    },
    description: {
      ar: "\u062A\u0639\u0631\u0641 \u0639\u0644\u0649 \u0623\u0639\u0636\u0627\u0621 \u0641\u0631\u064A\u0642 Hacktivators \u0648\u0623\u062F\u0648\u0627\u0631\u0647\u0645 \u0641\u064A \u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0648\u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u0627\u0644\u0637\u0644\u0627\u0628\u064A\u0629.",
      en: "Meet the Hacktivators team members and learn about their roles in organizing technical events, workshops, and student initiatives."
    },
    h1: {
      ar: "\u0641\u0631\u064A\u0642 Hacktivators",
      en: "Hacktivators Team"
    },
    ogType: "website",
    schemaTypes: ["Organization", "WebPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u0641\u0631\u064A\u0642 Hacktivators", en: "Hacktivators Team" },
      { ar: "\u0645\u062C\u062A\u0645\u0639 \u0637\u0644\u0627\u0628\u064A \u062A\u0642\u0646\u064A", en: "Student Technology Community" }
    ]
  },
  {
    view: "videos",
    path: "/videos",
    indexable: true,
    sitemapPriority: "0.8",
    changefreq: "weekly",
    title: {
      ar: "\u0627\u0644\u0641\u064A\u062F\u064A\u0648\u0647\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0627\u0644\u062A\u0642\u0646\u064A\u0629 | Hacktivators",
      en: "Educational Technology Videos | Hacktivators"
    },
    description: {
      ar: "\u0634\u0627\u0647\u062F \u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u0641\u064A\u062F\u064A\u0648\u0647\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0645\u0646 Hacktivators \u0644\u0634\u0631\u062D \u0645\u0641\u0627\u0647\u064A\u0645 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0648\u0627\u0644\u0645\u0647\u0627\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0627\u0644\u0623\u0633\u0627\u0633\u064A\u0629.",
      en: "Watch the Hacktivators educational video library covering programming concepts, ICT fundamentals, and practical tech skills."
    },
    h1: {
      ar: "\u0627\u0644\u0641\u064A\u062F\u064A\u0648\u0647\u0627\u062A \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A\u0629",
      en: "Educational Videos"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u0641\u064A\u062F\u064A\u0648\u0647\u0627\u062A \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u062A\u0642\u0646\u064A\u0629", en: "Educational Technology Videos" },
      { ar: "\u062A\u0639\u0644\u0645 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0628\u0627\u0644\u0641\u064A\u062F\u064A\u0648", en: "Programming Video Lessons" }
    ]
  },
  {
    view: "gallery",
    path: "/gallery",
    indexable: true,
    sitemapPriority: "0.7",
    changefreq: "monthly",
    title: {
      ar: "\u0645\u0639\u0631\u0636 \u0635\u0648\u0631 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u0634 | Hacktivators",
      en: "Events & Workshops Photo Gallery | Hacktivators"
    },
    description: {
      ar: "\u062A\u0635\u0641\u062D \u0623\u0644\u0628\u0648\u0645\u0627\u062A \u0635\u0648\u0631 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u0634 \u0627\u0644\u062A\u0642\u0646\u064A\u0629 \u0648\u0627\u0644\u0623\u0646\u0634\u0637\u0629 \u0627\u0644\u0637\u0644\u0627\u0628\u064A\u0629 \u0627\u0644\u062A\u064A \u0646\u0638\u0645\u062A\u0647\u0627 \u0645\u0646\u0635\u0629 Hacktivators.",
      en: "Browse photo albums from technical events, workshops, and student technology activities organized by Hacktivators."
    },
    h1: {
      ar: "\u0645\u0639\u0631\u0636 \u0635\u0648\u0631 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A",
      en: "Events Photo Gallery"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u0645\u0639\u0631\u0636 \u0641\u0639\u0627\u0644\u064A\u0627\u062A Hacktivators", en: "Hacktivators Events Gallery" },
      { ar: "\u0623\u0646\u0634\u0637\u0629 \u062A\u0642\u0646\u064A\u0629 \u0637\u0644\u0627\u0628\u064A\u0629", en: "Student Technology Activities" }
    ]
  },
  {
    view: "membership",
    path: "/membership",
    indexable: true,
    sitemapPriority: "0.8",
    changefreq: "weekly",
    title: {
      ar: "\u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 Hacktivators | \u0637\u0644\u0628\u0627\u062A \u0627\u0644\u0639\u0636\u0648\u064A\u0629",
      en: "Join Hacktivators Team | Membership Applications"
    },
    description: {
      ar: "\u062A\u0639\u0631\u0641 \u0639\u0644\u0649 \u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0644\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 Hacktivators \u0648\u0634\u0631\u0648\u0637 \u0627\u0644\u0639\u0636\u0648\u064A\u0629 \u0648\u0643\u064A\u0641\u064A\u0629 \u0625\u0631\u0633\u0627\u0644 \u0637\u0644\u0628\u0643 \u0644\u0644\u0645\u0633\u0627\u0647\u0645\u0629 \u0641\u064A \u0627\u0644\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629.",
      en: "Check current team recruitment status and apply to join Hacktivators to contribute to educational technology events and workshops."
    },
    h1: {
      ar: "\u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0641\u0631\u064A\u0642 Hacktivators",
      en: "Join the Hacktivators Team"
    },
    ogType: "website",
    schemaTypes: ["WebPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0644\u0641\u0631\u064A\u0642 Hacktivators", en: "Join Hacktivators" },
      { ar: "\u0645\u0628\u0627\u062F\u0631\u0627\u062A \u0637\u0644\u0627\u0628\u064A\u0629 \u062A\u0642\u0646\u064A\u0629", en: "Student Tech Initiatives" }
    ]
  },
  {
    view: "faq",
    path: "/faq",
    indexable: true,
    sitemapPriority: "0.8",
    changefreq: "monthly",
    title: {
      ar: "\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0634\u0627\u0626\u0639\u0629 | \u0645\u0646\u0635\u0629 Hacktivators \u0648 TEKVORY",
      en: "FAQ | Hacktivators Platform & TEKVORY"
    },
    description: {
      ar: "\u0625\u062C\u0627\u0628\u0627\u062A \u0648\u0627\u0636\u062D\u0629 \u0648\u0645\u0628\u0627\u0634\u0631\u0629 \u0639\u0646 \u0645\u0646\u0635\u0629 Hacktivators\u060C \u0646\u0638\u0627\u0645 TEKVORY\u060C \u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0644\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0648\u0627\u0644\u0648\u0631\u0634\u060C \u0627\u0644\u062C\u062F\u0627\u0648\u0644\u060C \u0627\u0644\u0634\u0647\u0627\u062F\u0627\u062A\u060C \u0648\u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0644\u0644\u0641\u0631\u064A\u0642.",
      en: "Clear answers to common questions about Hacktivators, TEKVORY, event applications, workshops, live schedules, certificates, and membership."
    },
    h1: {
      ar: "\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0634\u0627\u0626\u0639\u0629 \u062D\u0648\u0644 Hacktivators",
      en: "Frequently Asked Questions"
    },
    ogType: "article",
    schemaTypes: ["WebPage", "FAQPage", "BreadcrumbList"],
    keywords: [
      { ar: "\u0623\u0633\u0626\u0644\u0629 \u0634\u0627\u0626\u0639\u0629 Hacktivators", en: "Hacktivators FAQ" },
      { ar: "\u0645\u0639\u0644\u0648\u0645\u0627\u062A TEKVORY", en: "TEKVORY Information" },
      { ar: "\u0627\u0644\u062A\u0642\u062F\u064A\u0645 \u0644\u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629", en: "Programming Workshops FAQ" }
    ]
  },
  // Private / non-indexable routes
  {
    view: "register",
    path: "/register",
    indexable: false,
    title: {
      ar: "\u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0641\u064A \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0629 | Hacktivators",
      en: "Event Registration | Hacktivators"
    },
    description: {
      ar: "\u0635\u0641\u062D\u0629 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u0637\u0644\u0627\u0628 \u0641\u064A \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u0645\u0641\u062A\u0648\u062D\u0629 \u062F\u0627\u062E\u0644 \u0645\u0646\u0635\u0629 Hacktivators.",
      en: "Student registration portal for open events on Hacktivators."
    },
    h1: {
      ar: "\u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0641\u064A \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0629",
      en: "Event Registration"
    },
    ogType: "website",
    schemaTypes: ["WebPage"],
    keywords: []
  },
  {
    view: "dashboard",
    path: "/dashboard",
    indexable: false,
    title: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0637\u0627\u0644\u0628 | Hacktivators",
      en: "Student Dashboard | Hacktivators"
    },
    description: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u062E\u0627\u0635\u0629 \u0628\u0627\u0644\u0637\u0627\u0644\u0628 \u0644\u0639\u0631\u0636 \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u062D\u0636\u0648\u0631 \u0648\u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0648\u0627\u0644\u062C\u062F\u0648\u0644.",
      en: "Private student dashboard for pass details, assigned group, and schedule."
    },
    h1: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0637\u0627\u0644\u0628",
      en: "Student Dashboard"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  },
  {
    view: "certificates",
    path: "/certificates",
    indexable: false,
    title: {
      ar: "\u0627\u0644\u0634\u0647\u0627\u062F\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A | Hacktivators",
      en: "Certificates & Evaluations | Hacktivators"
    },
    description: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u062E\u0627\u0635\u0629 \u0644\u0639\u0631\u0636 \u062A\u0642\u064A\u064A\u0645\u0627\u062A \u0627\u0644\u0648\u0631\u0634 \u0648\u0634\u0647\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u0644\u0644\u0637\u0644\u0627\u0628.",
      en: "Private student portal for workshop evaluations and digital certificates."
    },
    h1: {
      ar: "\u0627\u0644\u0634\u0647\u0627\u062F\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A",
      en: "Certificates & Evaluations"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  },
  {
    view: "admin_login",
    path: "/admin-login",
    indexable: false,
    title: {
      ar: "\u062A\u0633\u062C\u064A\u0644 \u062F\u062E\u0648\u0644 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 | Hacktivators",
      en: "Portal Sign In | Hacktivators"
    },
    description: {
      ar: "\u0635\u0641\u062D\u0629 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0623\u0639\u0636\u0627\u0621 \u0627\u0644\u0625\u062F\u0627\u0631\u0629 \u0648\u0627\u0644\u0645\u062F\u0631\u0628\u064A\u0646.",
      en: "Authorized sign-in page for administrators, team staff, and instructors."
    },
    h1: {
      ar: "\u062A\u0633\u062C\u064A\u0644 \u062F\u062E\u0648\u0644 \u0627\u0644\u0628\u0648\u0627\u0628\u0629",
      en: "Portal Sign In"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  },
  {
    view: "account_portal",
    path: "/account",
    indexable: false,
    title: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062D\u0633\u0627\u0628 | Hacktivators",
      en: "Account Portal | Hacktivators"
    },
    description: {
      ar: "\u0645\u0633\u0627\u062D\u0629 \u0627\u0644\u0639\u0645\u0644 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0623\u0639\u0636\u0627\u0621 \u0641\u0631\u064A\u0642 \u0648\u0645\u0634\u0631\u0641\u064A Hacktivators.",
      en: "Private workspace for Hacktivators team members and supervisors."
    },
    h1: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062D\u0633\u0627\u0628",
      en: "Account Portal"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  },
  {
    view: "teacher_portal",
    path: "/teacher",
    indexable: false,
    title: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0645\u062F\u0631\u0628 | Hacktivators",
      en: "Instructor Portal | Hacktivators"
    },
    description: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u062E\u0627\u0635\u0629 \u0628\u0627\u0644\u0645\u062F\u0631\u0628\u064A\u0646 \u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0627\u0644\u062C\u0644\u0633\u0627\u062A \u0648\u0627\u0644\u062A\u0642\u064A\u064A\u0645\u0627\u062A.",
      en: "Private portal for instructors to review sessions and feedback."
    },
    h1: {
      ar: "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0645\u062F\u0631\u0628",
      en: "Instructor Portal"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  },
  {
    view: "admin_dashboard",
    path: "/admin",
    indexable: false,
    title: {
      ar: "\u0644\u0648\u062D\u0629 \u062A\u062D\u0643\u0645 \u0627\u0644\u0645\u0633\u0624\u0648\u0644 | Hacktivators",
      en: "Admin Dashboard | Hacktivators"
    },
    description: {
      ar: "\u0644\u0648\u062D\u0629 \u0627\u0644\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062F\u0627\u062E\u0644\u064A\u0629 \u0644\u0645\u0646\u0635\u0629 Hacktivators.",
      en: "Internal administration dashboard for Hacktivators."
    },
    h1: {
      ar: "\u0644\u0648\u062D\u0629 \u062A\u062D\u0643\u0645 \u0627\u0644\u0645\u0633\u0624\u0648\u0644",
      en: "Admin Dashboard"
    },
    ogType: "website",
    schemaTypes: [],
    keywords: []
  }
];
var NOT_FOUND_SEO = {
  view: "not_found",
  path: "/404",
  indexable: false,
  title: {
    ar: "\u0627\u0644\u0635\u0641\u062D\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 (404) | Hacktivators",
    en: "Page Not Found (404) | Hacktivators"
  },
  description: {
    ar: "\u0639\u0630\u0631\u0627\u064B\u060C \u0627\u0644\u0635\u0641\u062D\u0629 \u0627\u0644\u062A\u064A \u062A\u0628\u062D\u062B \u0639\u0646\u0647\u0627 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u0623\u0648 \u062A\u0645 \u0646\u0642\u0644\u0647\u0627 \u062F\u0627\u062E\u0644 \u0645\u0646\u0635\u0629 Hacktivators.",
    en: "Sorry, the page you are looking for could not be found on Hacktivators."
  },
  h1: {
    ar: "\u0627\u0644\u0635\u0641\u062D\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 (404)",
    en: "Page Not Found (404)"
  },
  ogType: "website",
  schemaTypes: [],
  keywords: []
};
var PUBLIC_INDEXABLE_ROUTES = SEO_ROUTES.filter((r) => r.indexable);
var PRIVATE_DISALLOWED_PATHS = SEO_ROUTES.filter((r) => !r.indexable).map((r) => r.path);
function normalizePathname(rawPathname) {
  const clean = (rawPathname || "/").split("?")[0].split("#")[0].trim();
  if (!clean || clean === "/") return "/";
  const withLead = clean.startsWith("/") ? clean : `/${clean}`;
  return withLead.length > 1 ? withLead.replace(/\/+$/, "") : "/";
}
function resolveRouteFromPathname(rawPathname) {
  const normalized = normalizePathname(rawPathname).toLowerCase();
  const matched = SEO_ROUTES.find(
    (r) => r.path.toLowerCase() === normalized || (r.aliases || []).some((alias) => alias.toLowerCase() === normalized)
  );
  return matched || NOT_FOUND_SEO;
}
function buildStructuredDataGraph(options) {
  const { origin, route, lang, activeEvents = [], activeCourses = [] } = options;
  if (!route.indexable || route.schemaTypes.length === 0) {
    return null;
  }
  const safeOrigin = origin.replace(/\/+$/, "");
  const canonicalUrl = `${safeOrigin}${route.path}`;
  const graph = [];
  if (route.schemaTypes.includes("Organization")) {
    graph.push({
      "@type": "EducationalOrganization",
      "@id": `${safeOrigin}/#organization`,
      name: SEO_BRAND_NAME,
      alternateName: "\u0647\u0627\u0643\u062A\u064A\u0641\u064A\u062A\u0648\u0631\u0632",
      url: `${safeOrigin}/`,
      logo: `${safeOrigin}${SEO_LOGO_IMAGE}`,
      description: lang === "ar" ? "\u0645\u0646\u0635\u0629 \u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u062A\u0639\u0644\u064A\u0645\u064A\u0629 \u0648\u0645\u0628\u0627\u062F\u0631\u0629 \u0637\u0644\u0627\u0628\u064A\u0629 \u0644\u062A\u0646\u0638\u064A\u0645 \u0627\u0644\u0641\u0639\u0627\u0644\u064A\u0627\u062A \u0627\u0644\u062A\u0642\u0646\u064A\u0629\u060C \u0648\u0631\u0634 \u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0648\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A\u060C \u0648\u0646\u0638\u0627\u0645 TEKVORY \u0627\u0644\u062A\u0639\u0644\u064A\u0645\u064A." : "Educational technology platform and student technology initiative organizing technical events, programming and ICT workshops, and TEKVORY."
    });
  }
  if (route.schemaTypes.includes("WebSite")) {
    graph.push({
      "@type": "WebSite",
      "@id": `${safeOrigin}/#website`,
      name: SEO_BRAND_NAME,
      url: `${safeOrigin}/`,
      inLanguage: ["ar", "en"],
      publisher: { "@id": `${safeOrigin}/#organization` }
    });
  }
  if (route.schemaTypes.includes("WebPage")) {
    graph.push({
      "@type": "WebPage",
      "@id": `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: route.title[lang],
      description: route.description[lang],
      inLanguage: lang,
      isPartOf: { "@id": `${safeOrigin}/#website` },
      about: { "@id": `${safeOrigin}/#organization` }
    });
  }
  if (route.schemaTypes.includes("Article")) {
    graph.push({
      "@type": "Article",
      "@id": `${canonicalUrl}#article`,
      headline: route.h1[lang],
      description: route.description[lang],
      inLanguage: lang,
      mainEntityOfPage: canonicalUrl,
      author: {
        "@type": "Organization",
        name: SEO_BRAND_NAME
      },
      publisher: {
        "@type": "Organization",
        name: SEO_BRAND_NAME,
        logo: {
          "@type": "ImageObject",
          url: `${safeOrigin}${SEO_LOGO_IMAGE}`
        }
      }
    });
  }
  if (route.schemaTypes.includes("BreadcrumbList") && route.path !== "/") {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: lang === "ar" ? "\u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629" : "Home",
          item: `${safeOrigin}/`
        },
        {
          "@type": "ListItem",
          position: 2,
          name: route.h1[lang],
          item: canonicalUrl
        }
      ]
    });
  }
  if (route.schemaTypes.includes("FAQPage")) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${canonicalUrl}#faq`,
      mainEntity: SEO_FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question[lang],
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer[lang]
        }
      }))
    });
  }
  if (route.schemaTypes.includes("Event")) {
    for (const ev of activeEvents.slice(0, 6)) {
      if (!ev.name || !ev.startDate) continue;
      graph.push({
        "@type": "Event",
        name: ev.name,
        description: ev.description || route.description[lang],
        startDate: ev.startDate,
        ...ev.endDate ? { endDate: ev.endDate } : {},
        ...ev.location ? {
          location: {
            "@type": "Place",
            name: ev.location
          }
        } : {},
        organizer: {
          "@type": "Organization",
          name: SEO_BRAND_NAME,
          url: `${safeOrigin}/`
        }
      });
    }
  }
  if (route.schemaTypes.includes("Course")) {
    for (const course of activeCourses.slice(0, 8)) {
      if (!course.name) continue;
      graph.push({
        "@type": "Course",
        name: course.name,
        description: course.description || route.description[lang],
        provider: {
          "@type": "Organization",
          name: SEO_BRAND_NAME,
          url: `${safeOrigin}/`
        }
      });
    }
  }
  if (graph.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@graph": graph
  };
}

// serverSeoRoutes.ts
var ENTITY_CACHE_TTL_MS = 6e4;
var KEYWORDS_FILE_REL = path.join("data", "seo-keywords.json");
function escapeHtml(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeXml(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function resolveOrigin(req) {
  const configured = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = String(req.header("x-forwarded-proto") || "").split(",")[0].trim();
  const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : req.protocol || "https";
  const host = String(req.header("x-forwarded-host") || req.header("host") || "localhost:3000").split(",")[0].trim();
  return `${proto}://${host}`.replace(/\/+$/, "");
}
function buildSemanticFallbackHtml(route) {
  const navLinks = PUBLIC_INDEXABLE_ROUTES.map(
    (r) => `<a href="${escapeHtml(r.path)}">${escapeHtml(r.h1.en)}</a>`
  ).join(" | ");
  if (!route.indexable) {
    return `<main style="font-family:system-ui,sans-serif;max-width:720px;margin:0 auto;padding:32px 16px;"><h1>${escapeHtml(
      route.h1.ar
    )}</h1><p>${escapeHtml(route.description.ar)}</p><nav aria-label="Primary">${navLinks}</nav></main>`;
  }
  const bulletsHtml = route.summaryBullets && route.summaryBullets.length > 0 ? `<ul>${route.summaryBullets.map((b) => `<li>${escapeHtml(b.ar)} \u2014 ${escapeHtml(b.en)}</li>`).join("")}</ul>` : "";
  const faqHtml = route.view === "faq" ? `<section><h2>${escapeHtml("\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0634\u0627\u0626\u0639\u0629 / Frequently Asked Questions")}</h2>${SEO_FAQS.map(
    (faq) => `<article><h3>${escapeHtml(faq.question.ar)} / ${escapeHtml(
      faq.question.en
    )}</h3><p>${escapeHtml(faq.answer.ar)}</p><p>${escapeHtml(
      faq.answer.en
    )}</p></article>`
  ).join("")}</section>` : "";
  return [
    '<main style="font-family:system-ui,sans-serif;max-width:960px;margin:0 auto;padding:32px 16px;">',
    `<header><h1>${escapeHtml(route.h1.ar)}</h1><p>${escapeHtml(route.description.ar)}</p><p lang="en" dir="ltr">${escapeHtml(route.description.en)}</p></header>`,
    bulletsHtml,
    faqHtml,
    `<nav aria-label="Hacktivators public pages">${navLinks}</nav>`,
    "</main>"
  ].join("");
}
function injectRouteSeoIntoHtml(params) {
  const { templateHtml, origin, route, publicEntities } = params;
  const canonicalUrl = `${origin}${route.path}`;
  const ogImage = `${origin}${SEO_DEFAULT_OG_IMAGE}`;
  const title = route.title.ar;
  const description = route.description.ar;
  const robots = route.indexable ? "index, follow" : "noindex, nofollow";
  const keywords = route.keywords.map((k) => `${k.ar}, ${k.en}`).join(", ");
  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  html = html.replace(/<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>\s*/gi, "");
  html = html.replace(/<meta\s+name="twitter:[^"]*"\s+content="[^"]*"\s*\/?>\s*/gi, "");
  html = html.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>\s*/gi, "");
  html = html.replace(/<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>\s*/gi, "");
  html = html.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "");
  html = html.replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>\s*/gi, "");
  html = html.replace(/<script\s+id="hv-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, "");
  const headAdditions = [
    `<meta name="robots" content="${robots}" />`,
    ...route.indexable && keywords ? [`<meta name="keywords" content="${escapeHtml(keywords)}" />`] : [],
    ...route.indexable ? [
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
      `<link rel="alternate" hreflang="ar" href="${escapeHtml(canonicalUrl)}" />`,
      `<link rel="alternate" hreflang="en" href="${escapeHtml(canonicalUrl)}" />`,
      `<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />`
    ] : [],
    `<meta property="og:type" content="${route.ogType}" />`,
    `<meta property="og:site_name" content="${escapeHtml(SEO_BRAND_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:locale" content="ar_EG" />`,
    `<meta property="og:locale:alternate" content="en_US" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
  ];
  const jsonLd = buildStructuredDataGraph({
    origin,
    route,
    lang: "ar",
    activeEvents: route.view === "events" ? publicEntities?.events : void 0,
    activeCourses: route.view === "academy" ? publicEntities?.courses : void 0
  });
  if (jsonLd) {
    const safeJson = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
    headAdditions.push(`<script id="hv-jsonld" type="application/ld+json">${safeJson}</script>`);
  }
  html = html.replace("</head>", `    ${headAdditions.join("\n    ")}
  </head>`);
  const semanticBody = buildSemanticFallbackHtml(route);
  html = html.replace(/<div\s+id="root"\s*><\/div>/i, `<div id="root">${semanticBody}</div>`);
  return html;
}
function getBundleMetrics(distDir) {
  const assetsDir = path.join(distDir, "assets");
  let totalJsBytes = 0;
  let totalCssBytes = 0;
  let jsChunkCount = 0;
  let largestJsBytes = 0;
  let largestJsChunkName = null;
  try {
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir);
      for (const file of files) {
        const full = path.join(assetsDir, file);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        if (file.endsWith(".js")) {
          totalJsBytes += stat.size;
          jsChunkCount += 1;
          if (stat.size > largestJsBytes) {
            largestJsBytes = stat.size;
            largestJsChunkName = file;
          }
        } else if (file.endsWith(".css")) {
          totalCssBytes += stat.size;
        }
      }
    }
  } catch {
  }
  return {
    totalJsKb: Math.round(totalJsBytes / 1024 * 10) / 10,
    totalCssKb: Math.round(totalCssBytes / 1024 * 10) / 10,
    jsChunkCount,
    largestJsChunkKb: Math.round(largestJsBytes / 1024 * 10) / 10,
    largestJsChunkName
  };
}
function registerSeoRoutes(app, deps) {
  const { rootDir, verifyAdminRequest: verifyAdminRequest2, listFsCollection: listFsCollection2 } = deps;
  const distDir = path.join(rootDir, "dist");
  const keywordsFilePath = path.join(rootDir, KEYWORDS_FILE_REL);
  let templateCache = null;
  let publicEntityCache = null;
  let keywordOverridesMemory = {};
  try {
    if (fs.existsSync(keywordsFilePath)) {
      const raw = JSON.parse(fs.readFileSync(keywordsFilePath, "utf-8"));
      if (raw && typeof raw === "object") {
        keywordOverridesMemory = raw;
      }
    }
  } catch {
    keywordOverridesMemory = {};
  }
  async function getPublicEntities() {
    if (publicEntityCache && Date.now() - publicEntityCache.fetchedAt < ENTITY_CACHE_TTL_MS) {
      return publicEntityCache;
    }
    const fallback = {
      fetchedAt: Date.now(),
      events: [],
      courses: []
    };
    try {
      const [eventsRaw, coursesRaw] = await Promise.all([
        listFsCollection2("platformEvents").catch(() => []),
        listFsCollection2("academyCourses").catch(() => [])
      ]);
      fallback.events = eventsRaw.filter((ev) => ev && (ev.status === "published" || ev.status === "open" || ev.status === "active")).slice(0, 8).map((ev) => ({
        name: String(ev.titleEn || ev.titleAr || ev.name || "").trim(),
        description: String(ev.descriptionEn || ev.descriptionAr || "").trim() || void 0,
        startDate: ev.startDate ? String(ev.startDate).trim() : void 0,
        endDate: ev.endDate ? String(ev.endDate).trim() : void 0,
        location: String(ev.locationEn || ev.locationAr || "").trim() || void 0
      })).filter((ev) => ev.name && ev.startDate);
      fallback.courses = coursesRaw.filter((c) => c && c.active !== false && c.published !== false).slice(0, 10).map((c) => ({
        name: String(c.nameEn || c.nameAr || c.title || "").trim(),
        description: String(c.descriptionEn || c.descriptionAr || "").trim() || void 0
      })).filter((c) => c.name);
    } catch {
    }
    publicEntityCache = fallback;
    return fallback;
  }
  function loadDistTemplate() {
    const indexPath = path.join(distDir, "index.html");
    try {
      if (!fs.existsSync(indexPath)) return null;
      const stat = fs.statSync(indexPath);
      if (!templateCache || templateCache.mtimeMs !== stat.mtimeMs) {
        templateCache = {
          html: fs.readFileSync(indexPath, "utf-8"),
          mtimeMs: stat.mtimeMs
        };
      }
      return templateCache.html;
    } catch {
      return null;
    }
  }
  app.get("/robots.txt", (req, res) => {
    const origin = resolveOrigin(req);
    const lines = [
      "User-agent: *",
      "Allow: /",
      ...PRIVATE_DISALLOWED_PATHS.map((p) => `Disallow: ${p}`),
      "Disallow: /api/",
      "",
      `Sitemap: ${origin}/sitemap.xml`,
      `# AI Summary: ${origin}/llms.txt`,
      ""
    ];
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(lines.join("\n"));
  });
  app.get("/sitemap.xml", (req, res) => {
    const origin = resolveOrigin(req);
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const urlsXml = PUBLIC_INDEXABLE_ROUTES.map((route) => {
      const loc = `${origin}${route.path}`;
      return [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        `    <changefreq>${route.changefreq || "weekly"}</changefreq>`,
        `    <priority>${route.sitemapPriority || "0.7"}</priority>`,
        `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(loc)}" />`,
        "  </url>"
      ].join("\n");
    }).join("\n");
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      urlsXml,
      "</urlset>",
      ""
    ].join("\n");
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(xml);
  });
  app.get("/llms.txt", (req, res) => {
    const origin = resolveOrigin(req);
    const lines = [
      "# Hacktivators",
      "",
      "> Hacktivators is an educational technology platform and student technology initiative supporting technical events, programming and ICT workshops, live scheduling, attendance, evaluations, certificates, and the TEKVORY educational system.",
      "",
      "## Key Public Pages",
      ...PUBLIC_INDEXABLE_ROUTES.map(
        (r) => `- [${r.h1.en}](${origin}${r.path}): ${r.description.en}`
      ),
      "",
      "## Frequently Asked Questions",
      ...SEO_FAQS.map((f) => `- **${f.question.en}** ${f.answer.en}`),
      "",
      "## Notes",
      "- Interface languages: Arabic (RTL) and English (LTR).",
      "- Private portals (student dashboards, certificates, instructor portals, and admin dashboards) are disallowed from crawling.",
      ""
    ];
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(lines.join("\n"));
  });
  app.get("/api/admin/seo/audit", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest2(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ success: false, error: "Unauthorized administrator request." });
      }
      const origin = resolveOrigin(req);
      const verificationPathPublic = path.join(rootDir, "public", SEO_VERIFICATION_FILE.replace(/^\//, ""));
      const verificationPathDist = path.join(distDir, SEO_VERIFICATION_FILE.replace(/^\//, ""));
      const verificationPresent = fs.existsSync(verificationPathPublic) || fs.existsSync(verificationPathDist);
      const routeAudits = SEO_ROUTES.map((route) => {
        const titleLenAr = route.title.ar.length;
        const titleLenEn = route.title.en.length;
        const descLenAr = route.description.ar.length;
        const descLenEn = route.description.en.length;
        const hasH1 = Boolean(route.h1.ar.trim() && route.h1.en.trim());
        const issues = [];
        if (route.indexable) {
          if (titleLenEn < 25 || titleLenEn > 70) issues.push(`EN title length ${titleLenEn} (target 30\u201365)`);
          if (descLenEn < 90 || descLenEn > 175) issues.push(`EN description length ${descLenEn} (target 120\u2013160)`);
          if (!hasH1) issues.push("Missing H1 definition");
          if (route.schemaTypes.length === 0) issues.push("No Schema.org types mapped");
        }
        const customKeywords = keywordOverridesMemory[route.path];
        const defaultKeywords = route.keywords.map((k) => `${k.en}`);
        return {
          view: route.view,
          path: route.path,
          url: `${origin}${route.path}`,
          indexable: route.indexable,
          robots: route.indexable ? "index, follow" : "noindex, nofollow",
          titleAr: route.title.ar,
          titleEn: route.title.en,
          titleLengthEn: titleLenEn,
          titleLengthAr: titleLenAr,
          descriptionLengthEn: descLenEn,
          descriptionLengthAr: descLenAr,
          hasH1,
          h1En: route.h1.en,
          h1Ar: route.h1.ar,
          canonicalConfigured: route.indexable,
          schemaTypes: route.schemaTypes,
          keywords: Array.isArray(customKeywords) ? customKeywords : defaultKeywords,
          issues,
          status: issues.length === 0 ? "ok" : "warning"
        };
      });
      const bundleMetrics = getBundleMetrics(distDir);
      const issuesList = [];
      for (const r of routeAudits) {
        for (const iss of r.issues) {
          issuesList.push({ severity: "warning", scope: r.path, message: iss });
        }
      }
      if (!verificationPresent) {
        issuesList.push({
          severity: "warning",
          scope: SEO_VERIFICATION_FILE,
          message: "Google Search Console verification file not found in public/ or dist/."
        });
      }
      if (bundleMetrics.largestJsChunkKb > 500) {
        issuesList.push({
          severity: "info",
          scope: "performance",
          message: `Largest JS chunk (${bundleMetrics.largestJsChunkName || "bundle"}) is ${bundleMetrics.largestJsChunkKb} KB.`
        });
      }
      const publicCount = routeAudits.filter((r) => r.indexable).length;
      const missingMetaCount = routeAudits.filter(
        (r) => r.indexable && (r.titleLengthEn === 0 || r.descriptionLengthEn === 0)
      ).length;
      const missingH1Count = routeAudits.filter((r) => r.indexable && !r.hasH1).length;
      const healthyPublicCount = routeAudits.filter((r) => r.indexable && r.issues.length === 0).length;
      const techChecks = [
        { key: "sitemap", path: "/sitemap.xml", ok: true, label: "Dynamic XML Sitemap" },
        { key: "robots", path: "/robots.txt", ok: true, label: "Dynamic robots.txt" },
        { key: "llms", path: "/llms.txt", ok: true, label: "AI Summary (llms.txt)" },
        { key: "gsc", path: SEO_VERIFICATION_FILE, ok: verificationPresent, label: "Google Verification File" },
        { key: "ssr_meta", path: "/", ok: fs.existsSync(path.join(distDir, "index.html")), label: "Server Metadata & HTML Fallback" }
      ];
      const passedChecks = techChecks.filter((c) => c.ok).length + healthyPublicCount;
      const totalChecks = techChecks.length + publicCount;
      const healthScore = totalChecks > 0 ? Math.round(passedChecks / totalChecks * 100) : 0;
      return res.json({
        success: true,
        generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        origin,
        healthScore,
        summary: {
          publicRoutesCount: publicCount,
          privateNoindexCount: routeAudits.filter((r) => !r.indexable).length,
          missingMetaCount,
          missingH1Count,
          warningCount: issuesList.filter((i) => i.severity === "warning").length,
          googleIndexingNote: "External Google indexing & traffic metrics require Google Search Console verification and are not fabricated here."
        },
        technicalChecks: techChecks,
        bundleMetrics,
        routes: routeAudits,
        issues: issuesList
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "SEO audit failed." });
    }
  });
  app.put("/api/admin/seo/keywords", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest2(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ success: false, error: "Unauthorized administrator request." });
      }
      const { path: routePath, keywords } = req.body || {};
      if (!routePath || typeof routePath !== "string" || !PUBLIC_INDEXABLE_ROUTES.some((r) => r.path === routePath)) {
        return res.status(400).json({ success: false, error: "Invalid public route path." });
      }
      if (!Array.isArray(keywords)) {
        return res.status(400).json({ success: false, error: "Keywords must be an array of strings." });
      }
      const cleaned = Array.from(
        new Set(
          keywords.map((k) => String(k || "").trim().slice(0, 80)).filter(Boolean)
        )
      ).slice(0, 15);
      keywordOverridesMemory[routePath] = cleaned;
      try {
        const dir = path.dirname(keywordsFilePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(keywordsFilePath, JSON.stringify(keywordOverridesMemory, null, 2), "utf-8");
      } catch {
      }
      return res.json({ success: true, path: routePath, keywords: cleaned });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Failed to save keywords." });
    }
  });
  app.use((req, res, next) => {
    if (process.env.NODE_ENV !== "production") return next();
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const reqPath = req.path || "/";
    if (reqPath.startsWith("/api/")) return next();
    if (path.extname(reqPath)) return next();
    const template = loadDistTemplate();
    if (!template) return next();
    const origin = resolveOrigin(req);
    const matched = resolveRouteFromPathname(reqPath);
    const isNotFound = matched.view === "not_found";
    const statusCode = isNotFound ? 404 : 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Robots-Tag", matched.indexable ? "index, follow" : "noindex, nofollow");
    void (async () => {
      const publicEntities = matched.view === "events" || matched.view === "academy" ? await getPublicEntities() : void 0;
      const html = injectRouteSeoIntoHtml({
        templateHtml: template,
        origin,
        route: isNotFound ? NOT_FOUND_SEO : matched,
        publicEntities
      });
      res.status(statusCode).send(html);
    })().catch(() => {
      res.status(statusCode).send(
        injectRouteSeoIntoHtml({
          templateHtml: template,
          origin,
          route: isNotFound ? NOT_FOUND_SEO : matched
        })
      );
    });
  });
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var ROOT_DIR = fs2.existsSync(path2.join(__dirname, "firebase-applet-config.json")) ? __dirname : path2.resolve(__dirname, "..");
var firebaseConfigPath = path2.join(ROOT_DIR, "firebase-applet-config.json");
var firebaseConfig = JSON.parse(fs2.readFileSync(firebaseConfigPath, "utf-8"));
var PORT = Number(process.env.PORT) || 3e3;
var ALLOWED_MIME_TYPES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
var BOOTSTRAP_SALT = "hv_sec_9a7b2c5d";
var TOKEN_TTL_MS = 12 * 60 * 60 * 1e3;
var studentUpdateBus = new EventEmitter();
studentUpdateBus.setMaxListeners(1e3);
var ARABIC_INDIC_DIGITS = {
  "\u0660": "0",
  "\u0661": "1",
  "\u0662": "2",
  "\u0663": "3",
  "\u0664": "4",
  "\u0665": "5",
  "\u0666": "6",
  "\u0667": "7",
  "\u0668": "8",
  "\u0669": "9",
  "\u06F0": "0",
  "\u06F1": "1",
  "\u06F2": "2",
  "\u06F3": "3",
  "\u06F4": "4",
  "\u06F5": "5",
  "\u06F6": "6",
  "\u06F7": "7",
  "\u06F8": "8",
  "\u06F9": "9"
};
function toAsciiDigits(input) {
  return String(input || "").replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGITS[ch] ?? ch);
}
function normalizeE164Phone(rawInput) {
  let cleaned = toAsciiDigits(rawInput || "").trim();
  if (!cleaned) return "";
  cleaned = cleaned.replace(/[\s\-().\u200E\u200F\u202A-\u202E]/g, "");
  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  }
  if (cleaned.startsWith("+")) {
    const digits2 = cleaned.slice(1).replace(/\D/g, "");
    if (!digits2) return "";
    if (digits2.startsWith("200") && digits2.length === 13 && digits2[3] === "1") {
      return "+20" + digits2.slice(3);
    }
    return "+" + digits2;
  }
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return "";
  if (/^01[0125]\d{8}$/.test(digits)) return "+2" + digits;
  if (/^1[0125]\d{8}$/.test(digits)) return "+20" + digits;
  if (/^201[0125]\d{8}$/.test(digits)) return "+" + digits;
  if (/^2001[0125]\d{8}$/.test(digits)) return "+20" + digits.slice(3);
  if (/^05\d{8}$/.test(digits)) return "+966" + digits.slice(1);
  if (digits.length >= 7 && digits.length <= 15 && !digits.startsWith("0")) {
    return "+" + digits;
  }
  return digits;
}
function isValidE164Phone(normalized) {
  return /^\+[1-9]\d{6,14}$/.test((normalized || "").trim());
}
function getPhoneLookupVariants(input) {
  const ascii = toAsciiDigits(input || "").trim();
  const normalized = normalizeE164Phone(ascii);
  const variants = /* @__PURE__ */ new Set();
  if (ascii) variants.add(ascii);
  if (normalized) variants.add(normalized);
  if (normalized.startsWith("+201") && normalized.length === 13) {
    variants.add("0" + normalized.slice(3));
    variants.add(normalized.slice(1));
  } else if (normalized.startsWith("+")) {
    variants.add(normalized.slice(1));
  }
  return Array.from(variants).filter(Boolean);
}
function phonesMatch(storedPhone, queryPhone) {
  const a = (storedPhone || "").trim();
  const b = (queryPhone || "").trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const normA = normalizeE164Phone(a);
  const normB = normalizeE164Phone(b);
  if (normA && normB && normA === normB) return true;
  const digitsA = toAsciiDigits(a).replace(/\D/g, "");
  const digitsB = toAsciiDigits(b).replace(/\D/g, "");
  return Boolean(digitsA && digitsB && digitsA === digitsB);
}
function getFirestoreBase() {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  const apiKey = firebaseConfig.apiKey;
  const basePath = `projects/${projectId}/databases/${databaseId}/documents`;
  return { projectId, databaseId, apiKey, basePath };
}
function toFsValue(val) {
  if (val === null || val === void 0) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFsValue(item)) } };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== void 0) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}
function toFsFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== void 0) fields[k] = toFsValue(v);
  }
  return fields;
}
function fromFsValue(v) {
  if (!v || typeof v !== "object") return void 0;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return String(v.stringValue);
  if ("timestampValue" in v) return String(v.timestampValue);
  if ("arrayValue" in v) {
    return Array.isArray(v.arrayValue?.values) ? v.arrayValue.values.map(fromFsValue) : [];
  }
  if ("mapValue" in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFsValue(fv);
    }
    return out;
  }
  return void 0;
}
function fromFsDoc(docJson) {
  if (!docJson || !docJson.fields) return null;
  const out = {};
  for (const [k, fv] of Object.entries(docJson.fields)) {
    out[k] = fromFsValue(fv);
  }
  if (docJson.name && !out.id) {
    out.id = String(docJson.name).split("/").pop();
  }
  return out;
}
async function fetchFsDoc(docRelPath) {
  const { apiKey, basePath } = getFirestoreBase();
  const url = `https://firestore.googleapis.com/v1/${basePath}/${docRelPath}?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = await res.json();
  return fromFsDoc(json);
}
async function listFsCollection(collectionId) {
  const { apiKey, basePath } = getFirestoreBase();
  const url = `https://firestore.googleapis.com/v1/${basePath}:runQuery?key=${encodeURIComponent(apiKey)}`;
  const results = [];
  const pageSize = 300;
  let offset = 0;
  while (true) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: pageSize,
          offset
        }
      })
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Firestore runQuery failed for ${collectionId} (${res.status}): ${errBody}`);
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    let docsInBatch = 0;
    for (const row of rows) {
      if (row && row.document) {
        docsInBatch++;
        const parsed = fromFsDoc(row.document);
        if (parsed) {
          parsed._docName = row.document.name;
          results.push(parsed);
        }
      }
    }
    if (docsInBatch < pageSize) break;
    offset += pageSize;
  }
  return results;
}
async function commitWithAdminReceipt(writes, proofHash, authHeader) {
  const { apiKey, basePath } = getFirestoreBase();
  const commitUrl = `https://firestore.googleapis.com/v1/${basePath}:commit?key=${encodeURIComponent(apiKey)}`;
  const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const headers = { "Content-Type": "application/json" };
  if (authHeader && authHeader.startsWith("Bearer ")) {
    headers["Authorization"] = authHeader;
  }
  for (let i = 0; i < writes.length; i += 350) {
    const chunk = writes.slice(i, i + 350);
    const body = {
      writes: [
        ...chunk,
        {
          update: {
            name: `${basePath}/adminSettings/adminWriteReceipt`,
            fields: {
              proofHash: { stringValue: proofHash },
              updatedAt: { stringValue: updatedAt }
            }
          },
          updateTransforms: [
            {
              fieldPath: "writeTime",
              setToServerValue: "REQUEST_TIME"
            }
          ]
        }
      ]
    };
    const res = await fetch(commitUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, error: errText || `Firestore commit failed (${res.status})` };
    }
  }
  return { ok: true };
}
function sha256WithSalt(text, salt) {
  return crypto7.createHash("sha256").update(`${salt}:${text}:${salt}`).digest("hex");
}
function hashPasswordScrypt2(password, rawSalt) {
  return crypto7.scryptSync(password, rawSalt, 32).toString("hex");
}
function constantTimeEqualStrings(a, b) {
  const digestA = crypto7.createHash("sha256").update(String(a), "utf8").digest();
  const digestB = crypto7.createHash("sha256").update(String(b), "utf8").digest();
  return crypto7.timingSafeEqual(digestA, digestB);
}
function generateSalt() {
  return crypto7.randomBytes(16).toString("hex");
}
async function ensureAdminSecurityConfig(allowCreateIfMissing = true) {
  const existing = await fetchFsDoc("adminSettings/security");
  if (existing?.passwordHash && existing?.salt) {
    return { passwordHash: String(existing.passwordHash), salt: String(existing.salt) };
  }
  if (!allowCreateIfMissing) {
    return null;
  }
  const envAdminPass = process.env.ADMIN_PASSWORD;
  if (!envAdminPass) {
    return null;
  }
  const rawSalt = generateSalt();
  const initialSalt = `scrypt:${rawSalt}`;
  const initialHash = hashPasswordScrypt2(envAdminPass, rawSalt);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const { apiKey, basePath } = getFirestoreBase();
  const createUrl = `https://firestore.googleapis.com/v1/${basePath}/adminSettings/security?key=${encodeURIComponent(apiKey)}`;
  await fetch(createUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: toFsFields({
        passwordHash: initialHash,
        salt: initialSalt,
        updatedAt: nowIso
      })
    })
  }).catch(() => null);
  return { passwordHash: initialHash, salt: initialSalt };
}
async function getServerAdminProofHash() {
  const sec = await ensureAdminSecurityConfig();
  return sec?.passwordHash || null;
}
async function verifyAdminPasswordRaw(enteredPassword) {
  if (!enteredPassword || typeof enteredPassword !== "string") {
    return { valid: false };
  }
  const sec = await ensureAdminSecurityConfig();
  const envAdminPass = process.env.ADMIN_PASSWORD;
  if (envAdminPass && constantTimeEqualStrings(enteredPassword, envAdminPass)) {
    return {
      valid: true,
      proofHash: sec?.passwordHash || sha256WithSalt(envAdminPass, BOOTSTRAP_SALT)
    };
  }
  if (!sec?.passwordHash || !sec?.salt) return { valid: false };
  const computed = sec.salt.startsWith("scrypt:") ? hashPasswordScrypt2(enteredPassword, sec.salt.slice(7)) : sha256WithSalt(enteredPassword, sec.salt);
  if (constantTimeEqualStrings(computed, sec.passwordHash)) {
    return { valid: true, proofHash: sec.passwordHash };
  }
  return { valid: false };
}
function createSignedToken(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto7.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySignedToken(token, secret) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto7.createHmac("sha256", secret).update(encoded).digest("base64url");
  const bufProvided = Buffer.from(providedSig, "utf8");
  const bufExpected = Buffer.from(expectedSig, "utf8");
  if (bufProvided.length !== bufExpected.length) return null;
  if (!crypto7.timingSafeEqual(bufProvided, bufExpected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
async function verifyFirebaseAdminIdToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;
  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) return false;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );
    if (!res.ok) return false;
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) return false;
    if (user.emailVerified && user.email === "youssefelkawaga9@gmail.com") {
      return true;
    }
    const adminDoc = await fetchFsDoc(`admins/${encodeURIComponent(user.localId)}`);
    return Boolean(adminDoc && adminDoc.role === "admin" && adminDoc.active !== false);
  } catch {
    return false;
  }
}
var resolveUserSessionToken = createUserSessionResolver({
  fetchFsDoc,
  listFsCollection
});
async function resolveActor(req) {
  const proofHash = await getServerAdminProofHash();
  const adminToken = req.header("x-admin-token");
  if (adminToken && proofHash) {
    const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
    const payload = verifySignedToken(adminToken, secret);
    if (payload && payload.role === "admin") {
      return {
        authorized: true,
        proofHash,
        actor: {
          kind: "legacy_admin",
          userId: "admin",
          username: "admin",
          displayName: "Administrator",
          role: "super_admin",
          departmentIds: [],
          tekvoryGroupIds: []
        }
      };
    }
  }
  const authHeader = req.header("authorization");
  if (authHeader && !authHeader.startsWith("Bearer hv_u_") && await verifyFirebaseAdminIdToken(authHeader)) {
    return {
      authorized: true,
      proofHash: proofHash || void 0,
      actor: {
        kind: "legacy_admin",
        userId: "owner_google",
        username: "owner",
        displayName: "Owner Administrator",
        role: "super_admin",
        departmentIds: [],
        tekvoryGroupIds: []
      }
    };
  }
  const userRes = await resolveUserSessionToken(req);
  if (userRes.authorized && userRes.actor) {
    return {
      authorized: true,
      proofHash: proofHash || void 0,
      actor: userRes.actor
    };
  }
  return { authorized: false };
}
async function verifyAdminRequest(req) {
  const proofHash = await getServerAdminProofHash();
  if (!proofHash) return { authorized: false };
  const adminToken = req.header("x-admin-token");
  if (adminToken) {
    const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
    const payload = verifySignedToken(adminToken, secret);
    if (payload && payload.role === "admin") {
      return { authorized: true, proofHash };
    }
  }
  const authHeader = req.header("authorization");
  if (authHeader && !authHeader.startsWith("Bearer hv_u_") && await verifyFirebaseAdminIdToken(authHeader)) {
    return { authorized: true, proofHash };
  }
  const userRes = await resolveUserSessionToken(req);
  if (userRes.authorized && userRes.actor && (userRes.actor.role === "super_admin" || userRes.actor.role === "admin")) {
    return { authorized: true, proofHash };
  }
  return { authorized: false };
}
async function verifyTeacherRequest(req) {
  const teacherToken = req.header("x-teacher-token");
  if (!teacherToken) return { authorized: false };
  const proofHash = await getServerAdminProofHash();
  if (!proofHash) return { authorized: false };
  const secret = `${firebaseConfig.apiKey}:teacher:${proofHash}`;
  const payload = verifySignedToken(teacherToken, secret);
  if (!payload || payload.role !== "teacher_portal" || !payload.instructorId) {
    return { authorized: false };
  }
  const inst = await fetchFsDoc(`instructors/${encodeURIComponent(String(payload.instructorId))}`);
  if (!inst || inst.active === false || inst.portalEnabled === false) {
    return { authorized: false };
  }
  const cleanInst = { ...inst };
  delete cleanInst._docName;
  return { authorized: true, instructor: cleanInst };
}
async function commitAdminSetting(docId, fields, proofHash, updatedAt, authHeader) {
  const { basePath } = getFirestoreBase();
  return commitWithAdminReceipt(
    [
      {
        update: {
          name: `${basePath}/adminSettings/${docId}`,
          fields
        }
      }
    ],
    proofHash,
    authHeader
  );
}
var CERTIFICATE_SIGNATORIES = [
  { name: "Salma Emad", role: "GENERAL SECRETARY", position: "left" },
  { name: "Celia Ahmed", role: "LEADER", position: "center" },
  { name: "Omar Mohamed", role: "CO-LEADER", position: "right" }
];
var DEFAULT_CERTIFICATE_TEMPLATE = {
  title: "CERTIFICATE OF APPRECIATION",
  subtitle: "THIS CERTIFICATE IS PROUDLY PRESENTED TO",
  appreciationMessage: "Presented in recognition of your participation, dedication, and enthusiasm throughout our event. Thank you for being part of this journey. We appreciate your effort and wish you continued success in your future learning experiences.",
  teamName: "techvibe",
  logoMode: "official",
  customLogoDataUrl: null,
  customLogoMime: null,
  showLogo: true,
  logoSize: 80,
  backgroundPreset: "royal-navy",
  bgColorStart: "#070b1e",
  bgColorEnd: "#0b1230",
  borderStyle: "double-gold",
  primaryAccentColor: "#fbbf24",
  secondaryAccentColor: "#38bdf8",
  titleColor: "#fde68a",
  studentNameColor: "#ffffff",
  bodyTextColor: "#e2e8f0",
  fontStyle: "outfit",
  titleSize: 100,
  studentNameSize: 100,
  messageSize: 100,
  signatureSize: 100,
  paddingScale: 100,
  elementSpacing: 100,
  textAlign: "center",
  showEventBox: true,
  signatories: CERTIFICATE_SIGNATORIES,
  version: 1
};
function sanitizeCertificateSignatories(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return CERTIFICATE_SIGNATORIES.map((s) => ({ ...s, position: s.position }));
  }
  const positions = ["left", "center", "right"];
  return positions.map((pos, idx) => {
    const byPos = raw.find((item) => item?.position === pos) || raw[idx] || CERTIFICATE_SIGNATORIES[idx];
    const cleanName = String(byPos?.name || CERTIFICATE_SIGNATORIES[idx].name).trim().slice(0, 80);
    const cleanRole = String(byPos?.role || CERTIFICATE_SIGNATORIES[idx].role).trim().slice(0, 80);
    return {
      name: cleanName || CERTIFICATE_SIGNATORIES[idx].name,
      role: cleanRole || CERTIFICATE_SIGNATORIES[idx].role,
      position: pos
    };
  });
}
function sanitizeCertificateTemplate(raw, base) {
  const src = raw && typeof raw === "object" ? raw : {};
  const fallback = base && typeof base === "object" ? base : DEFAULT_CERTIFICATE_TEMPLATE;
  const validLogoModes = /* @__PURE__ */ new Set(["official", "emblem", "custom"]);
  const validBgPresets = /* @__PURE__ */ new Set(["royal-navy", "midnight-emerald", "obsidian-gold", "classic-ivory"]);
  const validBorders = /* @__PURE__ */ new Set(["double-gold", "architectural-corners", "minimal-frame", "ornate-cyan-gold"]);
  const validFonts = /* @__PURE__ */ new Set(["outfit", "playfair", "georgia", "manrope"]);
  const validAligns = /* @__PURE__ */ new Set(["center", "left", "right"]);
  const clampNum = (v, min, max, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };
  const cleanHex = (v, def) => typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : def;
  let customLogoDataUrl = src.customLogoDataUrl !== void 0 ? src.customLogoDataUrl : fallback.customLogoDataUrl ?? null;
  let customLogoMime = src.customLogoMime !== void 0 ? src.customLogoMime : fallback.customLogoMime ?? null;
  if (customLogoDataUrl !== null) {
    if (typeof customLogoDataUrl !== "string" || !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(customLogoDataUrl) || customLogoDataUrl.length > 6e5) {
      customLogoDataUrl = null;
      customLogoMime = null;
    }
  }
  return {
    title: String(src.title ?? fallback.title).trim().slice(0, 120) || DEFAULT_CERTIFICATE_TEMPLATE.title,
    subtitle: String(src.subtitle ?? fallback.subtitle).trim().slice(0, 140) || DEFAULT_CERTIFICATE_TEMPLATE.subtitle,
    appreciationMessage: String(src.appreciationMessage ?? fallback.appreciationMessage).trim().slice(0, 800) || DEFAULT_CERTIFICATE_TEMPLATE.appreciationMessage,
    teamName: (() => {
      const rawTeam = String(src.teamName ?? fallback.teamName).trim().slice(0, 80);
      if (!rawTeam || /^hacktivators$/i.test(rawTeam) || rawTeam === "\u0647\u0627\u0643\u062A\u064A\u0641\u064A\u062A\u0648\u0631\u0632") {
        return DEFAULT_CERTIFICATE_TEMPLATE.teamName;
      }
      return rawTeam;
    })(),
    logoMode: validLogoModes.has(src.logoMode) ? src.logoMode : fallback.logoMode || "official",
    customLogoDataUrl,
    customLogoMime,
    showLogo: typeof src.showLogo === "boolean" ? src.showLogo : fallback.showLogo ?? true,
    logoSize: clampNum(src.logoSize, 48, 128, fallback.logoSize ?? 80),
    backgroundPreset: validBgPresets.has(src.backgroundPreset) ? src.backgroundPreset : fallback.backgroundPreset || "royal-navy",
    bgColorStart: cleanHex(src.bgColorStart, fallback.bgColorStart || "#070b1e"),
    bgColorEnd: cleanHex(src.bgColorEnd, fallback.bgColorEnd || "#0b1230"),
    borderStyle: validBorders.has(src.borderStyle) ? src.borderStyle : fallback.borderStyle || "double-gold",
    primaryAccentColor: cleanHex(src.primaryAccentColor, fallback.primaryAccentColor || "#fbbf24"),
    secondaryAccentColor: cleanHex(src.secondaryAccentColor, fallback.secondaryAccentColor || "#38bdf8"),
    titleColor: cleanHex(src.titleColor, fallback.titleColor || "#fde68a"),
    studentNameColor: cleanHex(src.studentNameColor, fallback.studentNameColor || "#ffffff"),
    bodyTextColor: cleanHex(src.bodyTextColor, fallback.bodyTextColor || "#e2e8f0"),
    fontStyle: validFonts.has(src.fontStyle) ? src.fontStyle : fallback.fontStyle || "outfit",
    titleSize: clampNum(src.titleSize, 70, 140, fallback.titleSize ?? 100),
    studentNameSize: clampNum(src.studentNameSize, 70, 140, fallback.studentNameSize ?? 100),
    messageSize: clampNum(src.messageSize, 75, 135, fallback.messageSize ?? 100),
    signatureSize: clampNum(src.signatureSize, 75, 130, fallback.signatureSize ?? 100),
    paddingScale: clampNum(src.paddingScale, 75, 130, fallback.paddingScale ?? 100),
    elementSpacing: clampNum(src.elementSpacing, 75, 135, fallback.elementSpacing ?? 100),
    textAlign: validAligns.has(src.textAlign) ? src.textAlign : fallback.textAlign || "center",
    showEventBox: typeof src.showEventBox === "boolean" ? src.showEventBox : fallback.showEventBox ?? true,
    signatories: sanitizeCertificateSignatories(src.signatories ?? fallback.signatories)
  };
}
var KNOWN_WORKSHOP_EN_MAP = {
  "\u0627\u0644\u062A\u0648\u0639\u064A\u0629 \u0628\u0627\u0644\u0623\u0645\u0627\u0646 \u0627\u0644\u0631\u0642\u0645\u064A": "Digital Safety Awareness",
  "\u062E\u0637\u0631 \u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0648\u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A": "Technology & Artificial Intelligence Risks",
  "\u0645\u0647\u0627\u0631\u0627\u062A \u0627\u0644\u0639\u0631\u0648\u0636 \u0627\u0644\u062A\u0642\u062F\u064A\u0645\u064A\u0629": "Presentation Skills",
  "\u0645\u0643\u0648\u0646\u0627\u062A \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631 (\u062F\u0627\u062E\u0644 \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631)": "Computer Hardware (Inside the PC)",
  "\u0645\u0643\u0648\u0646\u0627\u062A \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631": "Computer Hardware Components",
  "\u0627\u0644\u0628\u0631\u0645\u062C\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0628\u0644\u0648\u0643\u0627\u062A": "Block-Based Programming",
  "\u0645\u0648\u0646\u062A\u0627\u062C \u0627\u0644\u0641\u064A\u062F\u064A\u0648": "Video Editing",
  "\u062A\u0637\u0648\u064A\u0631 \u0627\u0644\u0623\u0644\u0639\u0627\u0628": "Game Development"
};
function resolveEnglishWorkshopName(workshopName, workshopNameEn) {
  const explicit = (workshopNameEn || "").trim();
  if (explicit && !/[\u0600-\u06FF]/.test(explicit)) return explicit;
  const trimmed = (workshopName || "").trim();
  if (KNOWN_WORKSHOP_EN_MAP[trimmed]) return KNOWN_WORKSHOP_EN_MAP[trimmed];
  if (trimmed && !/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  return "Technical Workshop";
}
function normalizeEventTitle(raw) {
  const clean = String(raw || "").trim();
  if (!clean || clean === "Technical Explanation Day" || clean === "Hacktivators \u2014 Technical Explanation Day" || clean === "\u064A\u0648\u0645 \u0627\u0644\u0634\u0631\u062D \u0627\u0644\u062A\u0642\u0646\u064A") {
    return "techvibe";
  }
  return clean;
}
function normalizeGroupAlias(val) {
  return String(val || "").trim().toLowerCase().replace(/^(group|grp|مجموعة|المجموعة)\s*[:\-]?\s*/i, "").trim();
}
function buildStudentGroupKeys(studentGroup, groups) {
  const keys = /* @__PURE__ */ new Set();
  const raw = String(studentGroup || "").trim();
  if (!raw) return keys;
  const rawLower = raw.toLowerCase();
  const rawAlias = normalizeGroupAlias(raw);
  keys.add(rawLower);
  if (rawAlias) keys.add(rawAlias);
  for (const g of groups) {
    const gId = String(g.id || "").trim();
    const gName = String(g.name || "").trim();
    const candidates = [gId.toLowerCase(), gName.toLowerCase(), normalizeGroupAlias(gId), normalizeGroupAlias(gName)].filter(Boolean);
    if (candidates.includes(rawLower) || rawAlias && candidates.includes(rawAlias)) {
      for (const c of candidates) keys.add(c);
    }
  }
  return keys;
}
function parseEventDateAndTimeToUtcMs(eventDateStr, timeHHMM, _tzOffsetMinutes = 120) {
  return zonedDateTimeToUtcMs(eventDateStr, timeHHMM, "Africa/Cairo");
}
function resolveInstructorRoleAndMatch(instructorName, instructorId, explicitRole, instructors) {
  const cleanId = String(instructorId || "").trim();
  const cleanName = String(instructorName || "").trim();
  const byId = cleanId ? instructors.find((i) => String(i.id) === cleanId) : void 0;
  const normName = cleanName.toLowerCase();
  const byName = !byId && normName ? instructors.find(
    (i) => String(i.name || "").trim().toLowerCase() === normName || String(i.nameEn || "").trim().toLowerCase() === normName
  ) : void 0;
  const matched = byId || byName;
  const resolvedRole = matched?.role === "young_instructor" || explicitRole === "young_instructor" ? "young_instructor" : "teacher";
  return {
    instructorId: matched ? String(matched.id) : cleanId || void 0,
    instructorRole: resolvedRole,
    instructorName: cleanName || String(matched?.name || "")
  };
}
function resolveLiveWorkshopConfig(cfg, sessions, instructors, feedbackControl, countdownDoc) {
  const cleanCfg = { ...cfg };
  delete cleanCfg._docName;
  const matchedSession = (cleanCfg.sessionId ? sessions.find((s) => String(s.id) === String(cleanCfg.sessionId)) : void 0) || sessions.find(
    (s) => !s.isBreak && normalizeGroupAlias(String(s.groupId || "")) === normalizeGroupAlias(String(cleanCfg.groupId || "")) && String(s.subject || "").trim().toLowerCase() === String(cleanCfg.workshopName || "").trim().toLowerCase()
  );
  const liveStartTime = String(matchedSession?.startTime || cleanCfg.startTime || "08:00").trim();
  const liveEndTime = String(matchedSession?.endTime || cleanCfg.endTime || "09:00").trim();
  const liveDay = String(matchedSession?.day || cleanCfg.day || "techvibe").trim();
  const liveSessionDate = String(matchedSession?.sessionDate || cleanCfg.sessionDate || "").trim();
  const liveWorkshopName = String(matchedSession?.subject || cleanCfg.workshopName || "").trim();
  let defaultDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  if (countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
    defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, "0")}-${String(countdownDoc.day).padStart(2, "0")}`;
  }
  const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(liveSessionDate) ? liveSessionDate : String(feedbackControl?.eventDate || defaultDate).trim();
  const tzOffset = typeof feedbackControl?.timezoneOffsetMinutes === "number" ? feedbackControl.timezoneOffsetMinutes : typeof countdownDoc?.timezoneOffsetMinutes === "number" ? countdownDoc.timezoneOffsetMinutes : 120;
  const dynamicUnlockTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveStartTime, tzOffset);
  const liveCloseTime = String(matchedSession?.closeTime || cleanCfg.closeTime || "").trim();
  let dynamicCloseTimestamp = typeof cleanCfg.closeTimestamp === "number" && Number.isFinite(cleanCfg.closeTimestamp) ? cleanCfg.closeTimestamp : null;
  if (liveCloseTime && /^\d{1,2}:\d{2}$/.test(liveCloseTime)) {
    dynamicCloseTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveCloseTime, tzOffset);
    if (dynamicCloseTimestamp <= dynamicUnlockTimestamp) {
      dynamicCloseTimestamp += 24 * 60 * 60 * 1e3;
    }
  } else if (feedbackControl?.requireClosingDeadline && liveEndTime && /^\d{1,2}:\d{2}$/.test(liveEndTime)) {
    dynamicCloseTimestamp = parseEventDateAndTimeToUtcMs(effectiveDate, liveEndTime, tzOffset);
    if (dynamicCloseTimestamp <= dynamicUnlockTimestamp) {
      dynamicCloseTimestamp += 24 * 60 * 60 * 1e3;
    }
  }
  const instInfo = resolveInstructorRoleAndMatch(
    String(matchedSession?.instructor || cleanCfg.instructor || ""),
    String(matchedSession?.instructorId || cleanCfg.instructorId || ""),
    String(matchedSession?.instructorRole || cleanCfg.instructorRole || ""),
    instructors
  );
  const out = {
    ...cleanCfg,
    workshopName: liveWorkshopName,
    day: liveDay,
    sessionDate: liveSessionDate || void 0,
    startTime: liveStartTime,
    endTime: liveEndTime,
    closeTime: liveCloseTime || void 0,
    closeTimestamp: dynamicCloseTimestamp,
    instructor: instInfo.instructorName,
    instructorId: instInfo.instructorId,
    instructorRole: instInfo.instructorRole,
    unlockTimestamp: dynamicUnlockTimestamp
  };
  if (!out.closeTime) delete out.closeTime;
  return out;
}
function resolveRequiredConfigsForStudent(allConfigs, groups, studentGroup, eventCycleId) {
  const groupKeys = buildStudentGroupKeys(studentGroup, groups);
  if (groupKeys.size === 0) return [];
  const matched = allConfigs.filter((cfg) => {
    if (cfg.enabled === false) return false;
    const cfgCycle = String(cfg.eventCycleId || "").trim();
    if (eventCycleId && cfgCycle && cfgCycle !== eventCycleId) return false;
    const cfgGroupRaw = String(cfg.groupId || "").trim().toLowerCase();
    const cfgGroupAlias = normalizeGroupAlias(cfgGroupRaw);
    return groupKeys.has(cfgGroupRaw) || cfgGroupAlias && groupKeys.has(cfgGroupAlias);
  }).sort(
    (a, b) => Number(a.periodOrder || 1) - Number(b.periodOrder || 1) || String(a.startTime || "").localeCompare(String(b.startTime || "")) || String(a.id || "").localeCompare(String(b.id || ""))
  );
  const deduped = [];
  const seenKeys = /* @__PURE__ */ new Set();
  for (const cfg of matched) {
    const sessionKey = String(cfg.sessionId || "").trim();
    const semanticKey = sessionKey ? `sess:${sessionKey}` : `ws:${String(cfg.workshopName || "").trim().toLowerCase()}|${String(cfg.day || "").trim().toLowerCase()}|${String(cfg.startTime || "").trim()}`;
    if (seenKeys.has(semanticKey)) continue;
    seenKeys.add(semanticKey);
    deduped.push(cfg);
  }
  return deduped;
}
function normalizeRatings6(rawRatings) {
  const r = rawRatings && typeof rawRatings === "object" ? rawRatings : {};
  const clamp = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : fb;
  };
  const overall = clamp(r.overallExperience, 0);
  const clarity = clamp(r.clarity, overall || 0);
  const knowledge = clamp(r.subjectKnowledge ?? r.instructorQuality, clarity || overall || 0);
  const comm = clamp(r.communication ?? r.instructorQuality, knowledge || overall || 0);
  const org = clamp(r.organization ?? r.practicalValue, clarity || overall || 0);
  const questions = clamp(r.questionHandling ?? r.practicalValue, comm || overall || 0);
  return {
    clarity,
    subjectKnowledge: knowledge,
    communication: comm,
    organization: org,
    questionHandling: questions,
    overallExperience: overall || clarity || 0
  };
}
function computeAverageRatingFrom6(r) {
  const vals = [r.clarity, r.subjectKnowledge, r.communication, r.organization, r.questionHandling, r.overallExperience].filter(
    (v) => v >= 1 && v <= 5
  );
  if (vals.length === 0) return 0;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 100) / 100;
}
async function createServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  registerPlatformRoutes(app, {
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    normalizeE164Phone,
    isValidE164Phone,
    phonesMatch
  });
  const authMutationRateLimit = createRateLimitMiddleware(30, 60 * 1e3);
  async function writeAuditEntry(proofHash, input, authHeader) {
    try {
      const { id, doc } = buildAuditLogDoc(input);
      const { basePath } = getFirestoreBase();
      await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/auditLogs/${id}`, fields: toFsFields(doc) } }],
        proofHash,
        authHeader
      );
    } catch {
    }
  }
  registerAuthRoutes(app, {
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    resolveActor,
    issueAdminBridgeToken: async (role) => {
      if (role !== "super_admin" && role !== "admin") return null;
      const proofHash = await getServerAdminProofHash();
      if (!proofHash) return null;
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
      const adminToken = createSignedToken({ role: "admin", exp: expiresAt }, secret);
      return { adminToken, expiresAt };
    }
  });
  registerTeamRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry
  });
  registerTekvoryRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    normalizeE164Phone,
    isValidE164Phone,
    phonesMatch
  });
  registerPushRoutes(app, {
    resolveActor,
    verifyAdminRequest,
    getServerAdminProofHash,
    getFirestoreBase,
    fetchFsDoc,
    listFsCollection,
    commitWithAdminReceipt,
    toFsFields,
    writeAuditEntry,
    cryptoSeedSecret: process.env.APP_CRYPTO_SECRET || firebaseConfig.apiKey
  });
  registerSeoRoutes(app, {
    rootDir: ROOT_DIR,
    verifyAdminRequest,
    listFsCollection
  });
  app.post("/api/auth/admin/login", authMutationRateLimit, async (req, res) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `admin_login:${ip}`;
      const limitCheck = checkLoginRateLimit(rateKey, 8, 15 * 60 * 1e3);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: "TOO_MANY_ATTEMPTS",
          retryAfterSec: limitCheck.retryAfterSec
        });
      }
      const { password } = req.body || {};
      const check = await verifyAdminPasswordRaw(String(password || ""));
      if (!check.valid || !check.proofHash) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1e3, 8);
        return res.status(401).json({ success: false, error: "INVALID_PASSWORD" });
      }
      clearLoginAttempts(rateKey);
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${check.proofHash}`;
      const adminToken = createSignedToken({ role: "admin", exp: expiresAt }, secret);
      void writeAuditEntry(check.proofHash, {
        actorId: "admin",
        actorName: "Administrator",
        actorRole: "admin",
        action: "admin_login",
        targetType: "session",
        targetId: ip,
        summary: "Administrator logged in via password"
      });
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Admin login failed." });
    }
  });
  app.post("/api/auth/admin/google-login", async (req, res) => {
    try {
      const authHeader = req.header("authorization");
      const isFirebaseAdmin = await verifyFirebaseAdminIdToken(authHeader);
      if (!isFirebaseAdmin) {
        return res.status(401).json({ success: false, error: "UNAUTHORIZED_GOOGLE_ACCOUNT" });
      }
      let proofHash = await getServerAdminProofHash();
      if (!proofHash) {
        const rawSalt = generateSalt();
        const salt = `scrypt:${rawSalt}`;
        const initialHash = hashPasswordScrypt2(crypto7.randomBytes(24).toString("hex"), rawSalt);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const { apiKey, basePath } = getFirestoreBase();
        const createUrl = `https://firestore.googleapis.com/v1/${basePath}/adminSettings/security?key=${encodeURIComponent(apiKey)}`;
        const headers = { "Content-Type": "application/json" };
        if (authHeader) headers["Authorization"] = authHeader;
        await fetch(createUrl, {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            fields: toFsFields({
              passwordHash: initialHash,
              salt,
              updatedAt: nowIso
            })
          })
        }).catch(() => null);
        proofHash = initialHash;
      }
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:admin:${proofHash}`;
      const adminToken = createSignedToken({ role: "admin", exp: expiresAt }, secret);
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Google admin login failed." });
    }
  });
  app.post("/api/admin/change-password", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ success: false, error: "Unauthorized administrator request." });
      }
      const { currentPassword, newPassword } = req.body || {};
      const isFirebaseAdmin = await verifyFirebaseAdminIdToken(req.header("authorization"));
      const hasCurrentPassword = typeof currentPassword === "string" && currentPassword.length > 0;
      if (!isFirebaseAdmin || hasCurrentPassword) {
        const passCheck = await verifyAdminPasswordRaw(String(currentPassword || ""));
        if (!passCheck.valid) {
          return res.status(400).json({ success: false, error: "INCORRECT_CURRENT_PASSWORD" });
        }
      }
      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ success: false, error: "PASSWORD_TOO_SHORT" });
      }
      if (hasCurrentPassword && currentPassword === newPassword) {
        return res.status(400).json({ success: false, error: "SAME_AS_CURRENT" });
      }
      const rawSalt = generateSalt();
      const newSalt = `scrypt:${rawSalt}`;
      const newHash = hashPasswordScrypt2(newPassword, rawSalt);
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const { basePath } = getFirestoreBase();
      const commitRes = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/adminSettings/security`,
              fields: toFsFields({
                passwordHash: newHash,
                salt: newSalt,
                updatedAt
              })
            }
          }
        ],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!commitRes.ok) {
        return res.status(502).json({ success: false, error: commitRes.error || "Failed to update password." });
      }
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const newSecret = `${firebaseConfig.apiKey}:admin:${newHash}`;
      const adminToken = createSignedToken({ role: "admin", exp: expiresAt }, newSecret);
      return res.json({ success: true, adminToken, expiresAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Failed to change password." });
    }
  });
  app.post("/api/auth/teacher/login", authMutationRateLimit, async (req, res) => {
    try {
      const ip = getClientIp(req);
      const { identifier, passcode } = req.body || {};
      const cleanIdent = String(identifier || "").trim().toLowerCase();
      const rateKey = `teacher_login:${ip}:${cleanIdent || "anon"}`;
      const limitCheck = checkLoginRateLimit(rateKey, 10, 15 * 60 * 1e3);
      if (!limitCheck.allowed) {
        return res.status(429).json({
          success: false,
          error: "TOO_MANY_ATTEMPTS",
          retryAfterSec: limitCheck.retryAfterSec
        });
      }
      const cleanPass = String(passcode || "");
      if (!cleanIdent || !cleanPass) {
        return res.status(400).json({ success: false, error: "MISSING_CREDENTIALS" });
      }
      const [instructors, accessDoc, proofHash] = await Promise.all([
        listFsCollection("instructors"),
        fetchFsDoc("adminSettings/teacherAccess"),
        getServerAdminProofHash()
      ]);
      if (!proofHash) {
        return res.status(503).json({ success: false, error: "SECURITY_UNAVAILABLE" });
      }
      const credentialsMap = accessDoc?.credentials || {};
      let matchedInst = null;
      for (const inst of instructors) {
        if (inst.active === false || inst.portalEnabled === false) continue;
        const instId = String(inst.id || "");
        const cred = credentialsMap[instId];
        if (!cred || !cred.passcodeHash || !cred.salt) continue;
        const identMatches = String(cred.identifierLower || "").toLowerCase() === cleanIdent || String(inst.portalIdentifier || "").trim().toLowerCase() === cleanIdent;
        if (!identMatches) continue;
        const computed = sha256WithSalt(cleanPass, String(cred.salt));
        if (computed === String(cred.passcodeHash)) {
          matchedInst = { ...inst };
          delete matchedInst._docName;
          break;
        }
      }
      if (!matchedInst) {
        recordFailedLoginAttempt(rateKey, 15 * 60 * 1e3, 10);
        return res.status(401).json({ success: false, error: "INVALID_TEACHER_CREDENTIALS" });
      }
      clearLoginAttempts(rateKey);
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      const secret = `${firebaseConfig.apiKey}:teacher:${proofHash}`;
      const teacherToken = createSignedToken(
        {
          role: "teacher_portal",
          instructorId: matchedInst.id,
          instructorRole: matchedInst.role || "teacher",
          exp: expiresAt
        },
        secret
      );
      return res.json({
        success: true,
        teacherToken,
        instructor: matchedInst,
        expiresAt
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Teacher login failed." });
    }
  });
  app.get("/api/auth/session", async (req, res) => {
    const [adminCheck, teacherCheck] = await Promise.all([
      verifyAdminRequest(req),
      verifyTeacherRequest(req)
    ]);
    return res.json({
      isAdmin: adminCheck.authorized,
      isTeacher: teacherCheck.authorized,
      instructor: teacherCheck.instructor || null
    });
  });
  app.post("/api/students/lookup", async (req, res) => {
    try {
      const { query: rawQuery } = req.body || {};
      const clean = toAsciiDigits(String(rawQuery || "")).trim();
      if (!clean) {
        return res.status(400).json({ found: false, error: "EMPTY_QUERY" });
      }
      const students = await listFsCollection("students");
      const cleanLower = clean.toLowerCase();
      const matched = students.find((s) => {
        const sid = String(s.id || "").trim();
        const stoken = String(s.token || "").trim();
        if (sid.toLowerCase() === cleanLower) return true;
        if (stoken && (stoken.toLowerCase() === cleanLower || clean.includes(stoken))) return true;
        if (sid && clean.includes(sid)) return true;
        if (s.studentPhone && phonesMatch(String(s.studentPhone), clean)) return true;
        return false;
      });
      if (!matched) {
        return res.status(404).json({ found: false });
      }
      const cleanStudent = { ...matched };
      delete cleanStudent._docName;
      return res.json({ found: true, student: cleanStudent });
    } catch (err) {
      return res.status(500).json({ found: false, error: err?.message || "Lookup failed." });
    }
  });
  app.get("/api/student/profile", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      const studentId = String(req.query.id || "").trim();
      const studentToken = String(req.query.token || "").trim();
      if (!studentId || !studentToken) {
        return res.status(400).json({ error: "MISSING_FIELDS" });
      }
      const studentDoc = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
      if (!studentDoc || studentDoc.token !== studentToken) {
        return res.status(403).json({ error: "INVALID_STUDENT_CREDENTIALS" });
      }
      const cleanStudent = { ...studentDoc };
      delete cleanStudent._docName;
      return res.json({ student: cleanStudent, serverTime: Date.now() });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch profile." });
    }
  });
  app.get("/api/student/stream", async (req, res) => {
    const studentId = String(req.query.id || "").trim();
    const studentToken = String(req.query.token || "").trim();
    if (!studentId || !studentToken) {
      return res.status(400).json({ error: "MISSING_FIELDS" });
    }
    const initialDoc = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
    if (!initialDoc || initialDoc.token !== studentToken) {
      return res.status(403).json({ error: "INVALID_STUDENT_CREDENTIALS" });
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    const cleanInitial = { ...initialDoc };
    delete cleanInitial._docName;
    let lastSnapshotJson = JSON.stringify(cleanInitial);
    const sendEvent = (eventName, data) => {
      try {
        res.write(`event: ${eventName}
data: ${JSON.stringify(data)}

`);
      } catch {
      }
    };
    sendEvent("connected", { student: cleanInitial, serverTime: Date.now() });
    const onBusUpdate = (updatedStudent) => {
      if (!updatedStudent || updatedStudent.id !== studentId) return;
      const copy = { ...updatedStudent };
      delete copy._docName;
      const serialized = JSON.stringify(copy);
      if (serialized !== lastSnapshotJson) {
        lastSnapshotJson = serialized;
        sendEvent("student_updated", { student: copy, serverTime: Date.now() });
      }
    };
    studentUpdateBus.on(`student:${studentId}`, onBusUpdate);
    const pollTimer = setInterval(async () => {
      try {
        const fresh = await fetchFsDoc(`students/${encodeURIComponent(studentId)}`);
        if (!fresh) return;
        const copy = { ...fresh };
        delete copy._docName;
        const serialized = JSON.stringify(copy);
        if (serialized !== lastSnapshotJson) {
          lastSnapshotJson = serialized;
          sendEvent("student_updated", { student: copy, serverTime: Date.now() });
        }
      } catch {
      }
    }, 4e3);
    const keepAliveTimer = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}

`);
      } catch {
      }
    }, 2e4);
    req.on("close", () => {
      clearInterval(pollTimer);
      clearInterval(keepAliveTimer);
      studentUpdateBus.off(`student:${studentId}`, onBusUpdate);
    });
  });
  async function handleStudentRegistration(req, res, requireAdmin) {
    try {
      const adminCheck = await verifyAdminRequest(req);
      if (requireAdmin && !adminCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const proofHash = adminCheck.proofHash || await getServerAdminProofHash();
      if (!proofHash) {
        return res.status(503).json({ error: "SECURITY_UNAVAILABLE" });
      }
      if (!adminCheck.authorized) {
        const eventCfg = await fetchFsDoc("adminSettings/eventConfig");
        if (eventCfg) {
          if (eventCfg.registrationOpen === false) {
            return res.status(403).json({ error: "REGISTRATION_CLOSED" });
          }
          if (eventCfg.registrationDeadlineMs && Date.now() > Number(eventCfg.registrationDeadlineMs)) {
            return res.status(403).json({ error: "REGISTRATION_CLOSED" });
          }
          if (eventCfg.registrationDeadline) {
            const dMs = Date.parse(String(eventCfg.registrationDeadline));
            if (Number.isFinite(dMs) && Date.now() > dMs) {
              return res.status(403).json({ error: "REGISTRATION_CLOSED" });
            }
          }
        }
      }
      const body = req.body || {};
      const fullName = String(body.fullName || "").trim();
      const rawStudentPhone = String(body.studentPhone || "").trim();
      const rawParentPhone = String(body.parentPhone || "").trim();
      const classroom = String(body.classroom || "").trim();
      const stage = body.stage;
      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: "INVALID_NAME" });
      }
      const studentPhone = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : "";
      if (rawStudentPhone && !isValidE164Phone(studentPhone)) {
        return res.status(400).json({ error: "INVALID_STUDENT_PHONE" });
      }
      const parentPhone = normalizeE164Phone(rawParentPhone);
      if (!rawParentPhone || !isValidE164Phone(parentPhone)) {
        return res.status(400).json({ error: "INVALID_PARENT_PHONE" });
      }
      if (studentPhone && studentPhone === parentPhone) {
        return res.status(400).json({ error: "SAME_PHONE" });
      }
      if (!stage || !["primary", "preparatory", "secondary"].includes(stage)) {
        return res.status(400).json({ error: "INVALID_STAGE" });
      }
      if (!classroom) {
        return res.status(400).json({ error: "INVALID_CLASSROOM" });
      }
      const [existingStudents, activeGroups, statsDoc] = await Promise.all([
        listFsCollection("students"),
        listFsCollection("scheduleGroups"),
        fetchFsDoc("adminSettings/groupStats")
      ]);
      if (studentPhone) {
        const variants = new Set(getPhoneLookupVariants(studentPhone));
        const dup = existingStudents.find(
          (s) => s.studentPhone && (variants.has(String(s.studentPhone).trim()) || phonesMatch(String(s.studentPhone), studentPhone))
        );
        if (dup) {
          const cleanDup = { ...dup };
          delete cleanDup._docName;
          return res.status(409).json({ error: "DUPLICATE_PHONE", student: cleanDup });
        }
      } else {
        const normName = toAsciiDigits(fullName).replace(/\s+/g, " ").toLowerCase();
        const dup = existingStudents.find(
          (s) => s.parentPhone && phonesMatch(String(s.parentPhone), parentPhone) && toAsciiDigits(String(s.fullName || "")).trim().replace(/\s+/g, " ").toLowerCase() === normName
        );
        if (dup) {
          const cleanDup = { ...dup };
          delete cleanDup._docName;
          return res.status(409).json({ error: "DUPLICATE_STUDENT", student: cleanDup });
        }
      }
      const existingIds = new Set(existingStudents.map((s) => String(s.id || "")));
      let studentId = "";
      for (let i = 0; i < 20; i++) {
        const cand = `HV-2026-${crypto7.randomInt(1e5, 999999)}`;
        if (!existingIds.has(cand)) {
          studentId = cand;
          break;
        }
      }
      if (!studentId) {
        return res.status(503).json({ error: "Unable to allocate unique student ID." });
      }
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let token = "HV-";
      for (let i = 0; i < 8; i++) {
        token += chars.charAt(crypto7.randomInt(0, chars.length));
      }
      const groupIds = activeGroups.length > 0 ? activeGroups.sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).map((g) => String(g.id)) : ["A", "B", "C"];
      const groupCounts = { ...statsDoc?.groupCounts || {} };
      for (const gid of groupIds) {
        if (typeof groupCounts[gid] !== "number") {
          groupCounts[gid] = existingStudents.filter((s) => s.group === gid).length;
        }
      }
      let allocated = groupIds[0] || "A";
      let minCount = groupCounts[allocated] ?? 0;
      for (const gid of groupIds) {
        if ((groupCounts[gid] ?? 0) < minCount) {
          minCount = groupCounts[gid] ?? 0;
          allocated = gid;
        }
      }
      groupCounts[allocated] = (groupCounts[allocated] ?? 0) + 1;
      const total = typeof statsDoc?.totalRegistered === "number" ? statsDoc.totalRegistered : existingStudents.length;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const newStudent = {
        id: studentId,
        uid: adminCheck.authorized ? "admin_registered" : "public_registered",
        token,
        fullName,
        studentPhone,
        parentPhone,
        stage,
        classroom,
        group: allocated,
        registeredAt: nowIso,
        attendanceStatus: "not_checked"
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/students/${encodeURIComponent(studentId)}`,
              fields: toFsFields(newStudent)
            }
          },
          {
            update: {
              name: `${basePath}/adminSettings/groupStats`,
              fields: toFsFields({
                groupA: groupCounts["A"] ?? statsDoc?.groupA ?? 0,
                groupB: groupCounts["B"] ?? statsDoc?.groupB ?? 0,
                groupC: groupCounts["C"] ?? statsDoc?.groupC ?? 0,
                groupCounts,
                totalRegistered: total + 1,
                updatedAt: nowIso
              })
            }
          }
        ],
        proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to persist student record." });
      }
      studentUpdateBus.emit(`student:${studentId}`, newStudent);
      const platformDoc = await fetchFsDoc("adminSettings/platformConfig");
      const validInvite = platformDoc?.groupInviteEnabled && sanitizeHttpUrl(platformDoc?.groupInviteLink) ? sanitizeHttpUrl(platformDoc.groupInviteLink) : "";
      return res.json({
        success: true,
        student: newStudent,
        groupInviteLink: validInvite || void 0
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Registration failed." });
    }
  }
  app.post("/api/students/register", async (req, res) => {
    return handleStudentRegistration(req, res, false);
  });
  app.post("/api/admin/students/register", async (req, res) => {
    return handleStudentRegistration(req, res, true);
  });
  app.post("/api/admin/students/bulk-import", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const rawRows = Array.isArray(body.students) ? body.students : [];
      if (rawRows.length === 0) {
        return res.status(400).json({ error: "No student rows provided for import." });
      }
      if (rawRows.length > 1500) {
        return res.status(400).json({ error: "Maximum 1500 rows per import batch." });
      }
      const [existingStudents, activeGroups, statsDoc] = await Promise.all([
        listFsCollection("students"),
        listFsCollection("scheduleGroups"),
        fetchFsDoc("adminSettings/groupStats")
      ]);
      const groupIds = activeGroups.length > 0 ? [...activeGroups].sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).map((g) => String(g.id)) : ["A", "B", "C"];
      const groupAliasLookup = /* @__PURE__ */ new Map();
      for (const g of activeGroups) {
        const gid = String(g.id || "").trim();
        const gname = String(g.name || gid).trim();
        if (!gid) continue;
        groupAliasLookup.set(gid.toLowerCase(), gid);
        groupAliasLookup.set(normalizeGroupAlias(gid), gid);
        if (gname) {
          groupAliasLookup.set(gname.toLowerCase(), gid);
          groupAliasLookup.set(normalizeGroupAlias(gname), gid);
        }
      }
      for (const gid of groupIds) {
        groupAliasLookup.set(gid.toLowerCase(), gid);
        groupAliasLookup.set(normalizeGroupAlias(gid), gid);
      }
      const groupCounts = { ...statsDoc?.groupCounts || {} };
      for (const gid of groupIds) {
        if (typeof groupCounts[gid] !== "number") {
          groupCounts[gid] = existingStudents.filter((s) => s.group === gid).length;
        }
      }
      const existingIds = new Set(existingStudents.map((s) => String(s.id || "")));
      const seenStudentPhones = /* @__PURE__ */ new Set();
      const seenNameParentKeys = /* @__PURE__ */ new Set();
      for (const s of existingStudents) {
        if (s.studentPhone) {
          for (const v of getPhoneLookupVariants(String(s.studentPhone))) {
            seenStudentPhones.add(v);
          }
        }
        if (s.fullName && s.parentPhone) {
          const nName = toAsciiDigits(String(s.fullName)).trim().replace(/\s+/g, " ").toLowerCase();
          const nParent = normalizeE164Phone(String(s.parentPhone));
          if (nName && nParent) {
            seenNameParentKeys.add(`${nName}|${nParent}`);
          }
        }
      }
      const skippedDuplicates = [];
      const invalidRows = [];
      const newStudentsToCreate = [];
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const normalizeStageValue = (val) => {
        const s = String(val || "").trim().toLowerCase();
        if (!s) return "";
        if (["primary", "\u0627\u0628\u062A\u062F\u0627\u0626\u064A", "\u0627\u0628\u062A\u062F\u0627\u0626\u0649", "\u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A\u0629", "\u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A\u0629", "prim"].includes(s)) return "primary";
        if (["preparatory", "prep", "\u0627\u0639\u062F\u0627\u062F\u064A", "\u0625\u0639\u062F\u0627\u062F\u064A", "\u0627\u0639\u062F\u0627\u062F\u0649", "\u0627\u0644\u0625\u0639\u062F\u0627\u062F\u064A\u0629", "\u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u064A\u0629"].includes(s)) return "preparatory";
        if (["secondary", "sec", "high", "\u062B\u0627\u0646\u0648\u064A", "\u062B\u0627\u0646\u0648\u0649", "\u0627\u0644\u062B\u0627\u0646\u0648\u064A\u0629", "\u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u062B\u0627\u0646\u0648\u064A\u0629"].includes(s)) return "secondary";
        if (s.includes("\u0627\u0628\u062A\u062F\u0627") || s.includes("prim")) return "primary";
        if (s.includes("\u0627\u0639\u062F\u0627") || s.includes("\u0625\u0639\u062F\u0627") || s.includes("prep")) return "preparatory";
        if (s.includes("\u062B\u0627\u0646\u0648") || s.includes("sec")) return "secondary";
        return "";
      };
      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i] || {};
        const rowNumber = typeof row.rowNumber === "number" ? row.rowNumber : i + 2;
        const fullName = String(row.fullName || "").trim();
        const rawStudentPhone = String(row.studentPhone || "").trim();
        const rawParentPhone = String(row.parentPhone || "").trim();
        const stage = normalizeStageValue(row.stage);
        const classroom = String(row.classroom || "").trim();
        const rawGroup = String(row.group || "").trim();
        if (!fullName || fullName.length < 2) {
          invalidRows.push({ rowNumber, fullName, reason: "Invalid or missing full name" });
          continue;
        }
        const studentPhone = rawStudentPhone ? normalizeE164Phone(rawStudentPhone) : "";
        if (rawStudentPhone && !isValidE164Phone(studentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: "Invalid student phone format" });
          continue;
        }
        const parentPhone = normalizeE164Phone(rawParentPhone);
        if (!rawParentPhone || !isValidE164Phone(parentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: "Invalid or missing parent/guardian phone" });
          continue;
        }
        if (studentPhone && phonesMatch(studentPhone, parentPhone)) {
          invalidRows.push({ rowNumber, fullName, reason: "Student and parent phone cannot be identical" });
          continue;
        }
        if (!stage) {
          invalidRows.push({ rowNumber, fullName, reason: "Invalid educational stage (must be Primary, Preparatory, or Secondary)" });
          continue;
        }
        if (!classroom) {
          invalidRows.push({ rowNumber, fullName, reason: "Missing classroom designation" });
          continue;
        }
        let isDup = false;
        if (studentPhone) {
          const variants = getPhoneLookupVariants(studentPhone);
          if (variants.some((v) => seenStudentPhones.has(v))) {
            isDup = true;
          }
        }
        const normName = toAsciiDigits(fullName).trim().replace(/\s+/g, " ").toLowerCase();
        const nameParentKey = `${normName}|${parentPhone}`;
        if (!isDup && seenNameParentKeys.has(nameParentKey)) {
          isDup = true;
        }
        if (isDup) {
          skippedDuplicates.push({
            rowNumber,
            fullName,
            reason: studentPhone ? "Student phone or student identity already exists" : "Same name and parent phone already exists"
          });
          continue;
        }
        let studentId = "";
        for (let attempt = 0; attempt < 25; attempt++) {
          const cand = `HV-2026-${crypto7.randomInt(1e5, 999999)}`;
          if (!existingIds.has(cand)) {
            studentId = cand;
            existingIds.add(cand);
            break;
          }
        }
        if (!studentId) {
          invalidRows.push({ rowNumber, fullName, reason: "Unable to allocate unique student ID" });
          continue;
        }
        let token = "HV-";
        for (let c = 0; c < 8; c++) {
          token += chars.charAt(crypto7.randomInt(0, chars.length));
        }
        let assignedGroup = "";
        if (rawGroup) {
          assignedGroup = groupAliasLookup.get(rawGroup.toLowerCase()) || groupAliasLookup.get(normalizeGroupAlias(rawGroup)) || rawGroup;
        } else {
          assignedGroup = groupIds[0] || "A";
          let minCount = groupCounts[assignedGroup] ?? 0;
          for (const gid of groupIds) {
            if ((groupCounts[gid] ?? 0) < minCount) {
              minCount = groupCounts[gid] ?? 0;
              assignedGroup = gid;
            }
          }
        }
        groupCounts[assignedGroup] = (groupCounts[assignedGroup] ?? 0) + 1;
        if (studentPhone) {
          for (const v of getPhoneLookupVariants(studentPhone)) {
            seenStudentPhones.add(v);
          }
        }
        seenNameParentKeys.add(nameParentKey);
        newStudentsToCreate.push({
          id: studentId,
          uid: "excel_imported",
          token,
          fullName,
          studentPhone,
          parentPhone,
          stage,
          classroom,
          group: assignedGroup,
          registeredAt: nowIso,
          attendanceStatus: "not_checked"
        });
      }
      if (newStudentsToCreate.length > 0) {
        const { basePath } = getFirestoreBase();
        const totalBase = typeof statsDoc?.totalRegistered === "number" ? statsDoc.totalRegistered : existingStudents.length;
        const CHUNK_SIZE = 350;
        for (let offset = 0; offset < newStudentsToCreate.length; offset += CHUNK_SIZE) {
          const chunk = newStudentsToCreate.slice(offset, offset + CHUNK_SIZE);
          const writes = chunk.map((st) => ({
            update: {
              name: `${basePath}/students/${encodeURIComponent(st.id)}`,
              fields: toFsFields(st)
            }
          }));
          const isLastChunk = offset + CHUNK_SIZE >= newStudentsToCreate.length;
          if (isLastChunk) {
            writes.push({
              update: {
                name: `${basePath}/adminSettings/groupStats`,
                fields: toFsFields({
                  groupA: groupCounts["A"] ?? statsDoc?.groupA ?? 0,
                  groupB: groupCounts["B"] ?? statsDoc?.groupB ?? 0,
                  groupC: groupCounts["C"] ?? statsDoc?.groupC ?? 0,
                  groupCounts,
                  totalRegistered: totalBase + newStudentsToCreate.length,
                  updatedAt: nowIso
                })
              }
            });
          }
          const result = await commitWithAdminReceipt(
            writes,
            authCheck.proofHash,
            req.header("authorization")
          );
          if (!result.ok) {
            return res.status(502).json({ error: result.error || "Failed to commit Excel import batch." });
          }
        }
        for (const st of newStudentsToCreate) {
          studentUpdateBus.emit(`student:${st.id}`, st);
        }
      }
      return res.json({
        success: true,
        importedCount: newStudentsToCreate.length,
        skippedDuplicates,
        invalidRows,
        importedStudents: newStudentsToCreate
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Excel bulk import failed." });
    }
  });
  app.get("/api/admin/students", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const docs = await listFsCollection("students");
      const cleaned = docs.map((d) => {
        const c = { ...d };
        delete c._docName;
        return c;
      }).sort((a, b) => Date.parse(String(b.registeredAt || "0")) - Date.parse(String(a.registeredAt || "0")));
      return res.json({ students: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to list students." });
    }
  });
  app.put("/api/admin/students/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const cleanId = String(req.params.id || "").trim();
      if (!cleanId || /[/\\]/.test(cleanId)) {
        return res.status(400).json({ error: "Student ID is required." });
      }
      const existing = await fetchFsDoc(`students/${encodeURIComponent(cleanId)}`);
      if (!existing) {
        return res.status(404).json({ error: "Student record was not found in Firestore." });
      }
      const updates = req.body || {};
      const nextStudent = {
        id: cleanId,
        uid: existing.uid || "student",
        token: existing.token,
        fullName: existing.fullName,
        studentPhone: typeof existing.studentPhone === "string" ? existing.studentPhone : "",
        parentPhone: String(existing.parentPhone || ""),
        stage: existing.stage,
        classroom: existing.classroom,
        group: existing.group,
        registeredAt: existing.registeredAt,
        attendanceStatus: existing.attendanceStatus || "not_checked"
      };
      if (existing.attendanceTimestamp) nextStudent.attendanceTimestamp = existing.attendanceTimestamp;
      if (existing.attendanceRecordedBy) nextStudent.attendanceRecordedBy = existing.attendanceRecordedBy;
      if (updates.fullName !== void 0) {
        const trimmedName = String(updates.fullName).trim();
        if (!trimmedName || trimmedName.length < 2) {
          return res.status(400).json({ error: "INVALID_NAME" });
        }
        nextStudent.fullName = trimmedName;
      }
      if (updates.studentPhone !== void 0) {
        const rawStudent = String(updates.studentPhone).trim();
        if (rawStudent === "") {
          nextStudent.studentPhone = "";
        } else {
          const normalized = normalizeE164Phone(rawStudent);
          if (!isValidE164Phone(normalized)) {
            return res.status(400).json({ error: "INVALID_STUDENT_PHONE" });
          }
          const allStudents = await listFsCollection("students");
          const conflict = allStudents.find(
            (s) => String(s.id) !== cleanId && s.studentPhone && phonesMatch(String(s.studentPhone), normalized)
          );
          if (conflict) {
            return res.status(409).json({ error: "DUPLICATE_PHONE" });
          }
          nextStudent.studentPhone = normalized;
        }
      }
      if (updates.parentPhone !== void 0) {
        const rawParent = String(updates.parentPhone).trim();
        const normalized = normalizeE164Phone(rawParent);
        if (!rawParent || !isValidE164Phone(normalized)) {
          return res.status(400).json({ error: "INVALID_PARENT_PHONE" });
        }
        nextStudent.parentPhone = normalized;
      }
      if (nextStudent.studentPhone && nextStudent.parentPhone && phonesMatch(nextStudent.studentPhone, nextStudent.parentPhone)) {
        return res.status(400).json({ error: "SAME_PHONE" });
      }
      if (updates.stage !== void 0) {
        if (!["primary", "preparatory", "secondary"].includes(updates.stage)) {
          return res.status(400).json({ error: "INVALID_STAGE" });
        }
        nextStudent.stage = updates.stage;
      }
      if (updates.classroom !== void 0) {
        const trimmedClass = String(updates.classroom).trim();
        if (!trimmedClass) {
          return res.status(400).json({ error: "INVALID_CLASSROOM" });
        }
        nextStudent.classroom = trimmedClass;
      }
      const oldGroup = String(existing.group || "");
      let nextGroup = oldGroup;
      if (updates.group !== void 0) {
        const trimmedGroup = String(updates.group).trim();
        if (!trimmedGroup) {
          return res.status(400).json({ error: "Invalid group assignment" });
        }
        nextStudent.group = trimmedGroup;
        nextGroup = trimmedGroup;
      }
      if (updates.attendanceStatus !== void 0) {
        nextStudent.attendanceStatus = updates.attendanceStatus;
        if (updates.attendanceStatus !== "not_checked") {
          nextStudent.attendanceTimestamp = (/* @__PURE__ */ new Date()).toISOString();
          nextStudent.attendanceRecordedBy = "Admin Edit";
        } else {
          delete nextStudent.attendanceTimestamp;
          delete nextStudent.attendanceRecordedBy;
        }
      }
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/students/${encodeURIComponent(cleanId)}`,
            fields: toFsFields(nextStudent)
          }
        }
      ];
      if (oldGroup && nextGroup && oldGroup !== nextGroup) {
        const statsDoc = await fetchFsDoc("adminSettings/groupStats");
        if (statsDoc) {
          const groupCounts = { ...statsDoc.groupCounts || {} };
          groupCounts[oldGroup] = Math.max(0, (groupCounts[oldGroup] ?? 1) - 1);
          groupCounts[nextGroup] = (groupCounts[nextGroup] ?? 0) + 1;
          writes.push({
            update: {
              name: `${basePath}/adminSettings/groupStats`,
              fields: toFsFields({
                ...statsDoc,
                groupA: groupCounts["A"] ?? statsDoc.groupA ?? 0,
                groupB: groupCounts["B"] ?? statsDoc.groupB ?? 0,
                groupC: groupCounts["C"] ?? statsDoc.groupC ?? 0,
                groupCounts,
                updatedAt: (/* @__PURE__ */ new Date()).toISOString()
              })
            }
          });
        }
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to update student." });
      }
      studentUpdateBus.emit(`student:${cleanId}`, nextStudent);
      return res.json({ success: true, student: nextStudent });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update student." });
    }
  });
  app.post("/api/admin/students/:id/attendance", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const cleanId = String(req.params.id || "").trim();
      const { status, recordedBy = "Admin" } = req.body || {};
      if (!cleanId || !status || !["present", "absent", "not_checked"].includes(status)) {
        return res.status(400).json({ error: "Invalid attendance payload." });
      }
      const existing = await fetchFsDoc(`students/${encodeURIComponent(cleanId)}`);
      if (!existing) {
        return res.status(404).json({ error: "Student not found." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextStudent = { ...existing };
      delete nextStudent._docName;
      nextStudent.attendanceStatus = status;
      if (status !== "not_checked") {
        nextStudent.attendanceTimestamp = nowIso;
        nextStudent.attendanceRecordedBy = String(recordedBy).slice(0, 80);
      } else {
        delete nextStudent.attendanceTimestamp;
        delete nextStudent.attendanceRecordedBy;
      }
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/students/${encodeURIComponent(cleanId)}`,
            fields: toFsFields(nextStudent)
          }
        }
      ];
      if (status !== "not_checked") {
        const recordId = `${cleanId}_${Date.now()}`;
        writes.push({
          update: {
            name: `${basePath}/attendance/${encodeURIComponent(recordId)}`,
            fields: toFsFields({
              studentId: cleanId,
              status,
              timestamp: nowIso,
              recordedBy: String(recordedBy).slice(0, 80)
            })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to update attendance." });
      }
      studentUpdateBus.emit(`student:${cleanId}`, nextStudent);
      return res.json({ success: true, student: nextStudent });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update attendance." });
    }
  });
  app.delete("/api/admin/students/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const cleanId = String(req.params.id || "").trim();
      if (!cleanId || /[/\\]/.test(cleanId)) {
        return res.status(400).json({ error: "Student ID is required." });
      }
      const [existing, attendanceDocs, statsDoc] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanId)}`),
        listFsCollection("attendance"),
        fetchFsDoc("adminSettings/groupStats")
      ]);
      const { basePath } = getFirestoreBase();
      const writes = [{ delete: `${basePath}/students/${encodeURIComponent(cleanId)}` }];
      for (const att of attendanceDocs) {
        if (String(att.studentId || "") === cleanId && att._docName) {
          writes.push({ delete: att._docName });
        }
      }
      if (existing?.group && statsDoc) {
        const grp = String(existing.group);
        const groupCounts = { ...statsDoc.groupCounts || {} };
        if (typeof groupCounts[grp] === "number") {
          groupCounts[grp] = Math.max(0, groupCounts[grp] - 1);
        }
        writes.push({
          update: {
            name: `${basePath}/adminSettings/groupStats`,
            fields: toFsFields({
              ...statsDoc,
              groupA: groupCounts["A"] ?? statsDoc.groupA ?? 0,
              groupB: groupCounts["B"] ?? statsDoc.groupB ?? 0,
              groupC: groupCounts["C"] ?? statsDoc.groupC ?? 0,
              groupCounts,
              totalRegistered: Math.max(0, Number(statsDoc.totalRegistered || 1) - 1),
              updatedAt: (/* @__PURE__ */ new Date()).toISOString()
            })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to delete student." });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete student." });
    }
  });
  app.delete("/api/admin/data/reset", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { password, confirmationPhrase } = req.body || {};
      const cleanPhrase = String(confirmationPhrase || "").trim();
      if (cleanPhrase !== "DELETE ALL DATA" && cleanPhrase !== "\u062D\u0630\u0641 \u062C\u0645\u064A\u0639 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A") {
        return res.status(400).json({ error: "INVALID_CONFIRMATION_PHRASE", deletedCount: 0 });
      }
      const passCheck = await verifyAdminPasswordRaw(String(password || ""));
      if (!passCheck.valid) {
        return res.status(403).json({ error: "INVALID_PASSWORD", deletedCount: 0 });
      }
      const [students, attendance] = await Promise.all([
        listFsCollection("students"),
        listFsCollection("attendance")
      ]);
      const { basePath } = getFirestoreBase();
      const writes = [];
      let deletedCount = 0;
      for (const s of students) {
        if (s._docName) {
          writes.push({ delete: s._docName });
          deletedCount++;
        } else if (s.id) {
          writes.push({ delete: `${basePath}/students/${encodeURIComponent(String(s.id))}` });
          deletedCount++;
        }
      }
      for (const a of attendance) {
        if (a._docName) {
          writes.push({ delete: a._docName });
        }
      }
      writes.push({
        update: {
          name: `${basePath}/adminSettings/groupStats`,
          fields: toFsFields({
            groupA: 0,
            groupB: 0,
            groupC: 0,
            groupCounts: {},
            totalRegistered: 0,
            totalPresent: 0,
            totalAbsent: 0,
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          })
        }
      });
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "DELETION_FAILED", deletedCount: 0 });
      }
      return res.json({ success: true, deletedCount });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "DELETION_FAILED", deletedCount: 0 });
    }
  });
  app.get("/api/instructors", async (_req, res) => {
    try {
      const docs = await listFsCollection("instructors");
      const cleaned = docs.map((d) => {
        const c = { ...d };
        delete c._docName;
        return c;
      }).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      return res.json({ instructors: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load instructors." });
    }
  });
  app.post("/api/admin/instructors", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const name = String(body.name || "").trim().slice(0, 120);
      if (!name) {
        return res.status(400).json({ error: "Instructor name is required." });
      }
      const role = body.role === "young_instructor" ? "young_instructor" : "teacher";
      const id = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 70) || `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const existing = await fetchFsDoc(`instructors/${encodeURIComponent(id)}`);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const portalIdentifier = String(
        body.portalIdentifier !== void 0 ? body.portalIdentifier : existing?.portalIdentifier || ""
      ).trim().slice(0, 80);
      const portalEnabled = typeof body.portalEnabled === "boolean" ? body.portalEnabled : Boolean(existing?.portalEnabled);
      const profile = {
        id,
        name,
        nameEn: String(body.nameEn !== void 0 ? body.nameEn : existing?.nameEn || "").trim().slice(0, 120),
        role,
        specialty: String(body.specialty !== void 0 ? body.specialty : existing?.specialty || "").trim().slice(0, 160),
        portalIdentifier,
        portalEnabled,
        active: typeof body.active === "boolean" ? body.active : existing?.active !== false,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/instructors/${encodeURIComponent(id)}`,
            fields: toFsFields(profile)
          }
        }
      ];
      if (body.portalPasscode && String(body.portalPasscode).trim().length >= 4) {
        const accessDoc = await fetchFsDoc("adminSettings/teacherAccess") || {};
        const credentials = { ...accessDoc.credentials || {} };
        const salt = generateSalt();
        const passcodeHash = sha256WithSalt(String(body.portalPasscode).trim(), salt);
        credentials[id] = {
          instructorId: id,
          identifierLower: (portalIdentifier || id).toLowerCase(),
          salt,
          passcodeHash,
          updatedAt: nowIso
        };
        writes.push({
          update: {
            name: `${basePath}/adminSettings/teacherAccess`,
            fields: toFsFields({ credentials, updatedAt: nowIso })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to save instructor." });
      }
      return res.json({ success: true, instructor: profile });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save instructor." });
    }
  });
  app.delete("/api/admin/instructors/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const instId = String(req.params.id || "").trim();
      if (!instId || /[/\\]/.test(instId)) {
        return res.status(400).json({ error: "Invalid instructor ID." });
      }
      const { basePath } = getFirestoreBase();
      const writes = [{ delete: `${basePath}/instructors/${encodeURIComponent(instId)}` }];
      const accessDoc = await fetchFsDoc("adminSettings/teacherAccess");
      if (accessDoc?.credentials && accessDoc.credentials[instId]) {
        const credentials = { ...accessDoc.credentials };
        delete credentials[instId];
        writes.push({
          update: {
            name: `${basePath}/adminSettings/teacherAccess`,
            fields: toFsFields({ credentials, updatedAt: (/* @__PURE__ */ new Date()).toISOString() })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to delete instructor." });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete instructor." });
    }
  });
  app.post("/api/admin/schedule/groups", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const g = req.body || {};
      const id = String(g.id || "").trim();
      const name = String(g.name || "").trim();
      if (!id || !name) return res.status(400).json({ error: "Group id and name are required." });
      const payload = {
        id,
        name,
        color: g.color || "cyan",
        order: Number.isFinite(Number(g.order)) ? Number(g.order) : 1,
        description: String(g.description || "").trim().slice(0, 200),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/scheduleGroups/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, group: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save schedule group." });
    }
  });
  app.put("/api/admin/schedule/groups/count", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const count = Math.min(12, Math.max(1, Math.floor(Number((req.body || {}).count) || 1)));
      const current = (await listFsCollection("scheduleGroups")).sort(
        (a, b) => Number(a.order || 0) - Number(b.order || 0)
      );
      const colors = ["amber", "purple", "emerald", "cyan", "rose", "blue", "indigo", "teal"];
      const letters = "ABCDEFGHIJKL";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { basePath } = getFirestoreBase();
      const writes = [];
      if (count > current.length) {
        const usedIds = new Set(current.map((g) => String(g.id)));
        for (let i = current.length; i < count; i++) {
          let newId = letters[i] || `G${i + 1}`;
          if (usedIds.has(newId)) newId = `G${Date.now().toString(36).slice(-3)}_${i + 1}`;
          usedIds.add(newId);
          writes.push({
            update: {
              name: `${basePath}/scheduleGroups/${encodeURIComponent(newId)}`,
              fields: toFsFields({
                id: newId,
                name: newId,
                color: colors[i % colors.length],
                order: i + 1,
                description: `Group ${newId}`,
                updatedAt: nowIso
              })
            }
          });
        }
      } else if (count < current.length) {
        const removed = current.slice(count);
        for (const r of removed) {
          writes.push({ delete: `${basePath}/scheduleGroups/${encodeURIComponent(String(r.id))}` });
        }
      }
      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update group count." });
    }
  });
  app.delete("/api/admin/schedule/groups/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const groupId = String(req.params.id || "").trim();
      if (!groupId || /[/\\]/.test(groupId)) return res.status(400).json({ error: "Invalid group ID." });
      const sessions = await listFsCollection("scheduleSessions");
      const { basePath } = getFirestoreBase();
      const writes = [{ delete: `${basePath}/scheduleGroups/${encodeURIComponent(groupId)}` }];
      for (const s of sessions) {
        if (String(s.groupId) === groupId && s._docName) {
          writes.push({ delete: s._docName });
        }
      }
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete schedule group." });
    }
  });
  app.post("/api/admin/schedule/sessions", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const s = req.body || {};
      const id = String(s.id || "").trim() || `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const cleanSession = {
        id,
        groupId: String(s.groupId || "").trim(),
        subject: String(s.subject || "").trim(),
        instructor: String(s.instructor || "").trim(),
        day: String(s.day || "techvibe").trim(),
        startTime: String(s.startTime || "08:00").trim(),
        endTime: String(s.endTime || "09:00").trim(),
        notes: String(s.notes || "").trim(),
        isBreak: Boolean(s.isBreak),
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : 0,
        createdAt: s.createdAt || nowIso,
        updatedAt: nowIso
      };
      if (s.instructorId) cleanSession.instructorId = String(s.instructorId).trim();
      if (s.instructorRole === "teacher" || s.instructorRole === "young_instructor") {
        cleanSession.instructorRole = s.instructorRole;
      }
      if (s.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(s.sessionDate).trim())) {
        cleanSession.sessionDate = String(s.sessionDate).trim();
      }
      if (s.closeTime && /^\d{1,2}:\d{2}$/.test(String(s.closeTime).trim())) {
        cleanSession.closeTime = String(s.closeTime).trim();
      }
      if (!cleanSession.groupId || !cleanSession.subject) {
        return res.status(400).json({ error: "Group and subject are required." });
      }
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(id)}`,
            fields: toFsFields(cleanSession)
          }
        }
      ];
      const [allConfigs, controlDoc, countdownDoc, instructors] = await Promise.all([
        listFsCollection("feedbackConfigs"),
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("instructors")
      ]);
      const linked = allConfigs.find((c) => String(c.sessionId || "") === id);
      if (!cleanSession.isBreak && s.syncFeedback !== false) {
        const eventCycleId = String(linked?.eventCycleId || controlDoc?.eventCycleId || "cycle_2026_1");
        const configId = linked?.id ? String(linked.id) : `ws_${eventCycleId}_${id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60)}`.slice(0, 95);
        const resolved = resolveLiveWorkshopConfig(
          {
            ...linked || {},
            id: configId,
            eventCycleId,
            sessionId: id,
            groupId: cleanSession.groupId,
            workshopName: cleanSession.subject,
            workshopNameEn: linked?.workshopNameEn || resolveEnglishWorkshopName(cleanSession.subject, s.subjectEn),
            instructor: cleanSession.instructor,
            instructorId: cleanSession.instructorId,
            instructorRole: cleanSession.instructorRole,
            day: cleanSession.day,
            sessionDate: cleanSession.sessionDate,
            startTime: cleanSession.startTime,
            endTime: cleanSession.endTime,
            closeTime: cleanSession.closeTime,
            periodOrder: Number.isInteger(Number(linked?.periodOrder)) ? Number(linked?.periodOrder) : Math.max(1, Number(cleanSession.order || 1)),
            maxScore: typeof linked?.maxScore === "number" && linked.maxScore > 0 ? linked.maxScore : 10,
            enabled: typeof linked?.enabled === "boolean" ? linked.enabled : true,
            createdAt: linked?.createdAt || nowIso,
            updatedAt: nowIso
          },
          [cleanSession],
          instructors,
          controlDoc,
          countdownDoc
        );
        writes.push({
          update: {
            name: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}`,
            fields: toFsFields(resolved)
          }
        });
      }
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, session: cleanSession });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save schedule session." });
    }
  });
  app.delete("/api/admin/schedule/sessions/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const sessId = String(req.params.id || "").trim();
      if (!sessId || /[/\\]/.test(sessId)) return res.status(400).json({ error: "Invalid session ID." });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/scheduleSessions/${encodeURIComponent(sessId)}` }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete session." });
    }
  });
  app.post("/api/admin/schedule/import", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { entries, mode } = req.body || {};
      if (!Array.isArray(entries)) return res.status(400).json({ error: "Entries array is required." });
      const [existingGroups, existingSessions] = await Promise.all([
        listFsCollection("scheduleGroups"),
        listFsCollection("scheduleSessions")
      ]);
      const { basePath } = getFirestoreBase();
      const writes = [];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const colors = ["amber", "purple", "emerald", "cyan", "rose", "blue", "indigo", "teal"];
      if (mode === "replace") {
        for (const s of existingSessions) {
          if (s._docName) writes.push({ delete: s._docName });
        }
      }
      const groupMap = /* @__PURE__ */ new Map();
      existingGroups.forEach((g) => {
        groupMap.set(String(g.id).trim().toLowerCase(), String(g.id));
        groupMap.set(String(g.name).trim().toLowerCase(), String(g.id));
      });
      let nextOrder = existingGroups.length + 1;
      for (const entry of entries) {
        const rawGrp = String(entry.groupName || "").trim() || "A";
        const key = rawGrp.toLowerCase();
        let targetGroupId = groupMap.get(key);
        if (!targetGroupId) {
          targetGroupId = rawGrp.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24) || `G${nextOrder}`;
          if (groupMap.has(targetGroupId.toLowerCase())) {
            targetGroupId = `G${Date.now().toString(36).slice(-4)}_${nextOrder}`;
          }
          groupMap.set(key, targetGroupId);
          groupMap.set(targetGroupId.toLowerCase(), targetGroupId);
          writes.push({
            update: {
              name: `${basePath}/scheduleGroups/${encodeURIComponent(targetGroupId)}`,
              fields: toFsFields({
                id: targetGroupId,
                name: rawGrp,
                color: colors[(nextOrder - 1) % colors.length],
                order: nextOrder++,
                updatedAt: nowIso
              })
            }
          });
        }
        const sessId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        writes.push({
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(sessId)}`,
            fields: toFsFields({
              id: sessId,
              groupId: targetGroupId,
              subject: String(entry.subject || "").trim() || "Session",
              instructor: String(entry.instructor || "").trim(),
              day: String(entry.day || "techvibe").trim(),
              startTime: String(entry.startTime || "09:00").trim(),
              endTime: String(entry.endTime || "10:00").trim(),
              notes: String(entry.notes || "").trim(),
              isBreak: Boolean(entry.isBreak),
              order: 100,
              createdAt: nowIso,
              updatedAt: nowIso
            })
          }
        });
      }
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to apply imported schedule." });
    }
  });
  app.post("/api/admin/subjects", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const subj = req.body || {};
      const id = String(subj.id || "").trim() || `subj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const cleanSubj = {
        id,
        name: String(subj.name || "").trim(),
        nameEn: String(subj.nameEn || "").trim(),
        description: String(subj.description || "").trim(),
        descriptionEn: String(subj.descriptionEn || "").trim(),
        instructor: String(subj.instructor || "").trim(),
        lab: String(subj.lab || "").trim(),
        skills: Array.isArray(subj.skills) ? subj.skills.filter(Boolean).slice(0, 20) : [],
        tools: Array.isArray(subj.tools) ? subj.tools.filter(Boolean).slice(0, 20) : [],
        color: subj.color || "cyan",
        icon: subj.icon || "code",
        order: Number.isFinite(Number(subj.order)) ? Number(subj.order) : 1,
        createdAt: subj.createdAt || nowIso,
        updatedAt: nowIso
      };
      if (!cleanSubj.name) return res.status(400).json({ error: "Subject name is required." });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/subjects/${encodeURIComponent(id)}`, fields: toFsFields(cleanSubj) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true, subject: cleanSubj });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save subject." });
    }
  });
  app.delete("/api/admin/subjects/all", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const existing = await listFsCollection("subjects");
      const writes = existing.filter((d) => d._docName).map((d) => ({ delete: d._docName }));
      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to remove all subjects." });
    }
  });
  app.post("/api/admin/subjects/replace", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const items = Array.isArray((req.body || {}).subjects) ? (req.body || {}).subjects : [];
      const existing = await listFsCollection("subjects");
      const { basePath } = getFirestoreBase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const writes = existing.filter((d) => d._docName).map((d) => ({ delete: d._docName }));
      items.forEach((item, idx) => {
        const sid = String(item.id || `subj_${Date.now().toString(36)}_${idx}`);
        writes.push({
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(sid)}`,
            fields: toFsFields({ ...item, id: sid, order: idx + 1, createdAt: item.createdAt || nowIso, updatedAt: nowIso })
          }
        });
      });
      const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to replace subjects." });
    }
  });
  app.post("/api/admin/subjects/reorder", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const items = Array.isArray((req.body || {}).subjects) ? (req.body || {}).subjects : [];
      const { basePath } = getFirestoreBase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const writes = items.map((s, idx) => {
        const copy = { ...s, order: idx + 1, updatedAt: nowIso };
        delete copy._docName;
        return {
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(String(s.id))}`,
            fields: toFsFields(copy)
          }
        };
      });
      if (writes.length > 0) {
        const result = await commitWithAdminReceipt(writes, authCheck.proofHash, req.header("authorization"));
        if (!result.ok) return res.status(502).json({ error: result.error });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to reorder subjects." });
    }
  });
  app.delete("/api/admin/subjects/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const subjId = String(req.params.id || "").trim();
      if (!subjId || /[/\\]/.test(subjId)) return res.status(400).json({ error: "Invalid subject ID." });
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/subjects/${encodeURIComponent(subjId)}` }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error });
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete subject." });
    }
  });
  app.put("/api/admin/registration-config", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body;
      const existing = await fetchFsDoc("adminSettings/eventConfig") || {};
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      let deadlineStr = body.registrationDeadline === void 0 ? existing.registrationDeadline ?? null : body.registrationDeadline;
      let deadlineMs = typeof existing.registrationDeadlineMs === "number" ? existing.registrationDeadlineMs : null;
      if (body.registrationDeadline !== void 0) {
        if (body.registrationDeadline === null || body.registrationDeadline === "") {
          deadlineStr = null;
          deadlineMs = null;
        } else {
          const parsedMs = Date.parse(String(body.registrationDeadline));
          if (!Number.isFinite(parsedMs)) {
            return res.status(400).json({ error: "Invalid registration deadline date/time." });
          }
          deadlineStr = new Date(parsedMs).toISOString();
          deadlineMs = parsedMs;
        }
      }
      const nextConfig = {
        registrationOpen: typeof body.registrationOpen === "boolean" ? body.registrationOpen : typeof existing.registrationOpen === "boolean" ? existing.registrationOpen : true,
        registrationDeadline: deadlineStr,
        registrationDeadlineMs: deadlineMs,
        activeCycleId: (body.activeCycleId || "").trim() || existing.activeCycleId || "cycle_2026_1",
        eventName: normalizeEventTitle(
          (body.eventName || "").trim() || existing.eventName || "techvibe"
        ),
        eventNameAr: normalizeEventTitle(
          (body.eventNameAr || "").trim() || existing.eventNameAr || "techvibe"
        ),
        updatedAt
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/eventConfig`, fields: toFsFields(nextConfig) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to update event config." });
      }
      return res.json({ success: true, config: nextConfig });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update event config." });
    }
  });
  app.put("/api/admin/feedback/control", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body;
      const existing = await fetchFsDoc("adminSettings/feedbackControl") || {};
      const eventCfg = await fetchFsDoc("adminSettings/eventConfig") || {};
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const status = body.status === "enabled" || body.status === "disabled" || body.status === "closed" ? body.status : existing.status || "enabled";
      const eventDate = (body.eventDate || "").trim() || existing.eventDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const tzOffset = typeof body.timezoneOffsetMinutes === "number" && Number.isFinite(body.timezoneOffsetMinutes) ? Math.trunc(body.timezoneOffsetMinutes) : typeof existing.timezoneOffsetMinutes === "number" ? existing.timezoneOffsetMinutes : 120;
      const nextControl = {
        status,
        eventCycleId: (body.eventCycleId || "").trim() || existing.eventCycleId || eventCfg.activeCycleId || "cycle_2026_1",
        eventName: normalizeEventTitle(
          (body.eventName || "").trim() || existing.eventName || eventCfg.eventName || "techvibe"
        ),
        eventNameAr: normalizeEventTitle(
          (body.eventNameAr || "").trim() || existing.eventNameAr || eventCfg.eventNameAr || "techvibe"
        ),
        eventDate,
        timezoneOffsetMinutes: tzOffset,
        requireAttendancePresent: typeof body.requireAttendancePresent === "boolean" ? body.requireAttendancePresent : Boolean(existing.requireAttendancePresent),
        requireClosingDeadline: typeof body.requireClosingDeadline === "boolean" ? body.requireClosingDeadline : Boolean(existing.requireClosingDeadline),
        evaluationQuestions: body.evaluationQuestions !== void 0 ? sanitizeEvaluationQuestions(body.evaluationQuestions) : sanitizeEvaluationQuestions(existing.evaluationQuestions),
        updatedAt
      };
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields(nextControl)
          }
        }
      ];
      if (body.eventDate || body.timezoneOffsetMinutes !== void 0 || body.requireClosingDeadline !== void 0) {
        const [configs, sessions, instructors] = await Promise.all([
          listFsCollection("feedbackConfigs"),
          listFsCollection("scheduleSessions"),
          listFsCollection("instructors")
        ]);
        for (const cfg of configs) {
          const resolved = resolveLiveWorkshopConfig(cfg, sessions, instructors, nextControl, null);
          resolved.updatedAt = updatedAt;
          writes.push({
            update: {
              name: `${basePath}/feedbackConfigs/${encodeURIComponent(String(cfg.id))}`,
              fields: toFsFields(resolved)
            }
          });
        }
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to update feedback controls." });
      }
      return res.json({ success: true, control: nextControl });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update feedback control." });
    }
  });
  app.get("/api/admin/feedback/questions", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const existing = await fetchFsDoc("adminSettings/feedbackControl") || {};
      return res.json({
        questions: sanitizeEvaluationQuestions(existing.evaluationQuestions),
        requireClosingDeadline: Boolean(existing.requireClosingDeadline)
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load evaluation questions." });
    }
  });
  app.put("/api/admin/feedback/questions", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const existing = await fetchFsDoc("adminSettings/feedbackControl") || {};
      const cleaned = { ...existing };
      delete cleaned._docName;
      const questions = sanitizeEvaluationQuestions(req.body?.questions);
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const nextControl = {
        status: cleaned.status || "enabled",
        eventCycleId: cleaned.eventCycleId || "cycle_2026_1",
        eventName: cleaned.eventName || "techvibe",
        eventNameAr: cleaned.eventNameAr || "techvibe",
        eventDate: cleaned.eventDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        timezoneOffsetMinutes: typeof cleaned.timezoneOffsetMinutes === "number" ? cleaned.timezoneOffsetMinutes : 120,
        requireAttendancePresent: Boolean(cleaned.requireAttendancePresent),
        requireClosingDeadline: typeof req.body?.requireClosingDeadline === "boolean" ? req.body.requireClosingDeadline : Boolean(cleaned.requireClosingDeadline),
        evaluationQuestions: questions,
        updatedAt
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/feedbackControl`, fields: toFsFields(nextControl) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) return res.status(502).json({ error: result.error || "Failed to save questions." });
      return res.json({ success: true, questions, control: nextControl });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save evaluation questions." });
    }
  });
  app.post("/api/admin/feedback/sync-schedule", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { eventDate: bodyDate, timezoneOffsetMinutes: bodyTz } = req.body || {};
      const [controlDoc, countdownDoc, sessions, groups, subjects, instructors, existingConfigs, existingSubmissions] = await Promise.all([
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("scheduleSessions"),
        listFsCollection("scheduleGroups"),
        listFsCollection("subjects"),
        listFsCollection("instructors"),
        listFsCollection("feedbackConfigs"),
        listFsCollection("feedbackSubmissions")
      ]);
      const eventCycleId = controlDoc?.eventCycleId || "cycle_2026_1";
      let defaultDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      if (countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, "0")}-${String(countdownDoc.day).padStart(2, "0")}`;
      }
      const eventDate = (bodyDate || "").trim() || controlDoc?.eventDate || defaultDate;
      const tzOffset = typeof bodyTz === "number" && Number.isFinite(bodyTz) ? Math.trunc(bodyTz) : typeof controlDoc?.timezoneOffsetMinutes === "number" ? controlDoc.timezoneOffsetMinutes : typeof countdownDoc?.timezoneOffsetMinutes === "number" ? countdownDoc.timezoneOffsetMinutes : 120;
      const groupLookup = /* @__PURE__ */ new Map();
      const groupDisplayLookup = /* @__PURE__ */ new Map();
      for (const g of groups) {
        const gId = String(g.id || "").trim();
        const gName = String(g.name || gId).trim();
        if (!gId) continue;
        groupDisplayLookup.set(gId, gName || gId);
        groupLookup.set(gId.toLowerCase(), gId);
        if (gName) {
          groupLookup.set(gName.toLowerCase(), gId);
          groupLookup.set(normalizeGroupAlias(gName), gId);
        }
        groupLookup.set(normalizeGroupAlias(gId), gId);
      }
      const subjectLookup = /* @__PURE__ */ new Map();
      for (const subj of subjects) {
        const sName = String(subj.name || "").trim().toLowerCase();
        const sNameEn = String(subj.nameEn || "").trim();
        const sInstr = String(subj.instructor || "").trim();
        if (sName) subjectLookup.set(sName, { nameEn: sNameEn, instructor: sInstr });
        if (sNameEn) subjectLookup.set(sNameEn.toLowerCase(), { nameEn: sNameEn, instructor: sInstr });
      }
      const nonBreakSessions = sessions.filter((s) => !s.isBreak && String(s.subject || "").trim());
      if (nonBreakSessions.length === 0) {
        return res.status(404).json({
          error: "NO_SESSIONS_FOUND",
          message: "No non-break workshop sessions were found in the active schedule.",
          stats: {
            uniqueWorkshopsDetected: 0,
            sessionsDetected: 0,
            syncedCount: 0,
            createdCount: 0,
            updatedCount: 0,
            groupsDetected: groups.length,
            detectedGroupNames: groups.map((g) => String(g.name || g.id)),
            failedCount: 0,
            failedRecords: [],
            syncedAt: (/* @__PURE__ */ new Date()).toISOString()
          }
        });
      }
      const slotsByDay = /* @__PURE__ */ new Map();
      for (const s of nonBreakSessions) {
        const dayKey = String(s.day || "techvibe").trim();
        const timeSlot = `${String(s.startTime || "08:00").trim()}|${String(s.endTime || "09:00").trim()}`;
        if (!slotsByDay.has(dayKey)) slotsByDay.set(dayKey, []);
        const list = slotsByDay.get(dayKey);
        if (!list.includes(timeSlot)) list.push(timeSlot);
      }
      for (const [, list] of slotsByDay) {
        list.sort((a, b) => a.localeCompare(b));
      }
      const existingById = /* @__PURE__ */ new Map();
      const existingBySemantic = /* @__PURE__ */ new Map();
      for (const cfg of existingConfigs) {
        if (cfg.id) existingById.set(String(cfg.id), cfg);
        const cfgGroupCanon = groupLookup.get(String(cfg.groupId || "").trim().toLowerCase()) || groupLookup.get(normalizeGroupAlias(String(cfg.groupId || ""))) || String(cfg.groupId || "").trim().toLowerCase();
        const semKeyWithDay = `${cfg.eventCycleId || eventCycleId}|${cfgGroupCanon.toLowerCase()}|${String(cfg.day || "").trim().toLowerCase()}|${String(cfg.startTime || "")}|${String(cfg.workshopName || "").trim().toLowerCase()}`;
        if (!existingBySemantic.has(semKeyWithDay)) existingBySemantic.set(semKeyWithDay, cfg);
        const semKeyNoDay = `${cfg.eventCycleId || eventCycleId}|${cfgGroupCanon.toLowerCase()}|${String(cfg.startTime || "")}|${String(cfg.workshopName || "").trim().toLowerCase()}`;
        if (!existingBySemantic.has(semKeyNoDay)) existingBySemantic.set(semKeyNoDay, cfg);
      }
      const { basePath } = getFirestoreBase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const writes = [];
      const syncedConfigs = [];
      const uniqueWorkshopNames = /* @__PURE__ */ new Set();
      const detectedGroupKeys = /* @__PURE__ */ new Set();
      const failedRecords = [];
      let createdCount = 0;
      let updatedCount = 0;
      if (!controlDoc) {
        writes.push({
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields({
              status: "enabled",
              eventCycleId,
              eventName: "techvibe",
              eventNameAr: "techvibe",
              eventDate,
              timezoneOffsetMinutes: tzOffset,
              requireAttendancePresent: false,
              updatedAt: nowIso
            })
          }
        });
      }
      const seenConfigIds = /* @__PURE__ */ new Set();
      const seenSemanticSessions = /* @__PURE__ */ new Set();
      for (const s of nonBreakSessions) {
        try {
          const workshopName = String(s.subject || "").trim();
          const dayStr = String(s.day || "techvibe").trim();
          const startTime = String(s.startTime || "08:00").trim();
          const endTime = String(s.endTime || "09:00").trim();
          const sessionDate = s.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(s.sessionDate).trim()) ? String(s.sessionDate).trim() : "";
          const rawGroup = String(s.groupId || "").trim();
          if (!rawGroup || !workshopName) {
            failedRecords.push({
              id: String(s.id || "unknown"),
              reason: !rawGroup ? "Missing group identifier" : "Missing workshop name"
            });
            continue;
          }
          const canonicalGroupId = groupLookup.get(rawGroup.toLowerCase()) || groupLookup.get(normalizeGroupAlias(rawGroup)) || rawGroup;
          const dedupSessionKey = `${canonicalGroupId.toLowerCase()}|${dayStr.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;
          if (seenSemanticSessions.has(dedupSessionKey)) continue;
          seenSemanticSessions.add(dedupSessionKey);
          detectedGroupKeys.add(groupDisplayLookup.get(canonicalGroupId) || canonicalGroupId);
          uniqueWorkshopNames.add(workshopName.toLowerCase());
          const daySlots = slotsByDay.get(dayStr) || [];
          const timeSlot = `${startTime}|${endTime}`;
          const periodOrder = Math.max(1, daySlots.indexOf(timeSlot) + 1);
          const cleanSessionId = String(s.id || `${canonicalGroupId}_${periodOrder}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
          const deterministicId = `ws_${eventCycleId}_${cleanSessionId}`.slice(0, 95);
          const semKeyWithDay = `${eventCycleId}|${canonicalGroupId.toLowerCase()}|${dayStr.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;
          const semKeyNoDay = `${eventCycleId}|${canonicalGroupId.toLowerCase()}|${startTime}|${workshopName.toLowerCase()}`;
          const prev = existingById.get(deterministicId) || existingBySemantic.get(semKeyWithDay) || (s.id ? existingById.get(`ws_${eventCycleId}_${s.id}`) : void 0) || existingBySemantic.get(semKeyNoDay);
          const finalId = prev?.id ? String(prev.id) : deterministicId;
          if (seenConfigIds.has(finalId)) continue;
          seenConfigIds.add(finalId);
          if (prev) updatedCount++;
          else createdCount++;
          const matchedSubj = subjectLookup.get(workshopName.toLowerCase());
          const resolvedEn = prev?.workshopNameEn || matchedSubj?.nameEn || resolveEnglishWorkshopName(workshopName, s.subjectEn);
          const rawInstructor = s.instructor || prev?.instructor || matchedSubj?.instructor || "";
          const instInfo = resolveInstructorRoleAndMatch(
            String(rawInstructor),
            s.instructorId || prev?.instructorId,
            s.instructorRole || prev?.instructorRole,
            instructors
          );
          const effectiveAnchorDate = sessionDate || eventDate;
          const unlockTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, startTime, tzOffset);
          const closeTime = s.closeTime && /^\d{1,2}:\d{2}$/.test(String(s.closeTime).trim()) ? String(s.closeTime).trim() : prev?.closeTime || "";
          let closeTimestamp = null;
          if (closeTime) {
            closeTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, closeTime, tzOffset);
            if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1e3;
          } else if (controlDoc?.requireClosingDeadline && endTime) {
            closeTimestamp = parseEventDateAndTimeToUtcMs(effectiveAnchorDate, endTime, tzOffset);
            if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1e3;
          }
          const payload = {
            id: finalId,
            eventCycleId,
            sessionId: String(s.id || ""),
            groupId: canonicalGroupId,
            workshopName,
            workshopNameEn: resolvedEn,
            instructor: instInfo.instructorName,
            instructorRole: instInfo.instructorRole,
            day: dayStr,
            startTime,
            endTime,
            periodOrder,
            maxScore: typeof prev?.maxScore === "number" && prev.maxScore > 0 ? prev.maxScore : 10,
            unlockTimestamp,
            closeTimestamp,
            enabled: typeof prev?.enabled === "boolean" ? prev.enabled : true,
            createdAt: prev?.createdAt || nowIso,
            updatedAt: nowIso
          };
          if (closeTime) payload.closeTime = closeTime;
          if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
          if (sessionDate) payload.sessionDate = sessionDate;
          writes.push({
            update: {
              name: `${basePath}/feedbackConfigs/${encodeURIComponent(finalId)}`,
              fields: toFsFields(payload)
            }
          });
          syncedConfigs.push(payload);
        } catch (recErr) {
          failedRecords.push({
            id: String(s.id || "unknown"),
            reason: recErr?.message || "Unexpected record processing error"
          });
        }
      }
      const submittedConfigIds = new Set(existingSubmissions.map((sub) => String(sub.workshopConfigId || "")));
      for (const oldCfg of existingConfigs) {
        const oldId = String(oldCfg.id || "");
        if (!oldId || seenConfigIds.has(oldId)) continue;
        const oldCycle = String(oldCfg.eventCycleId || eventCycleId);
        if (oldCycle !== eventCycleId) continue;
        const isScheduleSynced = Boolean(String(oldCfg.sessionId || "").trim()) || oldId.startsWith(`ws_${eventCycleId}_seed_`);
        if (isScheduleSynced && !submittedConfigIds.has(oldId)) {
          writes.push({ delete: `${basePath}/feedbackConfigs/${encodeURIComponent(oldId)}` });
        }
      }
      if (syncedConfigs.length === 0) {
        return res.status(422).json({
          error: "SYNC_PRODUCED_ZERO_RECORDS",
          message: "Schedule sessions were found but none could be validated for synchronization.",
          stats: {
            uniqueWorkshopsDetected: uniqueWorkshopNames.size,
            sessionsDetected: nonBreakSessions.length,
            syncedCount: 0,
            createdCount: 0,
            updatedCount: 0,
            groupsDetected: detectedGroupKeys.size,
            detectedGroupNames: Array.from(detectedGroupKeys).sort(),
            failedCount: failedRecords.length,
            failedRecords,
            syncedAt: nowIso
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to sync feedback configs." });
      }
      return res.json({
        success: true,
        count: syncedConfigs.length,
        stats: {
          uniqueWorkshopsDetected: uniqueWorkshopNames.size,
          sessionsDetected: syncedConfigs.length,
          syncedCount: syncedConfigs.length,
          createdCount,
          updatedCount,
          groupsDetected: detectedGroupKeys.size,
          detectedGroupNames: Array.from(detectedGroupKeys).sort(),
          failedCount: failedRecords.length,
          failedRecords,
          syncedAt: nowIso
        },
        configs: syncedConfigs
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to sync schedule workshops." });
    }
  });
  app.put("/api/admin/feedback/config", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body;
      const workshopName = String(body.workshopName || "").trim();
      const groupId = String(body.groupId || "").trim();
      const maxScore = Number(body.maxScore);
      const periodOrder = Number(body.periodOrder ?? 1);
      const startTime = String(body.startTime || "08:00").trim();
      const endTime = String(body.endTime || "09:00").trim();
      if (!workshopName || !groupId) {
        return res.status(400).json({ error: "Workshop name and group ID are required." });
      }
      if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1e3) {
        return res.status(400).json({ error: "Maximum score must be greater than 0 and <= 1000." });
      }
      const [controlDoc, countdownDoc, instructors] = await Promise.all([
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("instructors")
      ]);
      const eventCycleId = String(body.eventCycleId || "").trim() || controlDoc?.eventCycleId || "cycle_2026_1";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const configId = String(body.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 95) || `ws_${eventCycleId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const existing = await fetchFsDoc(`feedbackConfigs/${encodeURIComponent(configId)}`);
      const instInfo = resolveInstructorRoleAndMatch(
        String(body.instructor ?? existing?.instructor ?? ""),
        String(body.instructorId ?? existing?.instructorId ?? ""),
        String(body.instructorRole ?? existing?.instructorRole ?? ""),
        instructors
      );
      let defaultDate = controlDoc?.eventDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      if (!controlDoc?.eventDate && countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, "0")}-${String(countdownDoc.day).padStart(2, "0")}`;
      }
      const sessionDate = body.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.sessionDate).trim()) ? String(body.sessionDate).trim() : existing?.sessionDate || "";
      const tzOffset = typeof controlDoc?.timezoneOffsetMinutes === "number" ? controlDoc.timezoneOffsetMinutes : 120;
      const computedUnlock = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, startTime, tzOffset);
      const unlockTimestamp = typeof body.unlockTimestamp === "number" && Number.isFinite(body.unlockTimestamp) && body.unlockTimestamp >= 0 ? body.unlockTimestamp : computedUnlock;
      const closeTime = body.closeTime !== void 0 ? String(body.closeTime || "").trim() : String(existing?.closeTime || "").trim();
      let closeTimestamp = typeof body.closeTimestamp === "number" && Number.isFinite(body.closeTimestamp) ? body.closeTimestamp : null;
      if (closeTimestamp === null && closeTime && /^\d{1,2}:\d{2}$/.test(closeTime)) {
        closeTimestamp = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, closeTime, tzOffset);
        if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1e3;
      } else if (closeTimestamp === null && controlDoc?.requireClosingDeadline && endTime) {
        closeTimestamp = parseEventDateAndTimeToUtcMs(sessionDate || defaultDate, endTime, tzOffset);
        if (closeTimestamp <= unlockTimestamp) closeTimestamp += 24 * 60 * 60 * 1e3;
      }
      const payload = {
        id: configId,
        eventCycleId,
        sessionId: String(body.sessionId || existing?.sessionId || "").trim(),
        groupId,
        workshopName,
        workshopNameEn: String(body.workshopNameEn ?? existing?.workshopNameEn ?? "").trim(),
        instructor: instInfo.instructorName,
        instructorRole: instInfo.instructorRole,
        day: String(body.day || existing?.day || "Day 1").trim(),
        startTime,
        endTime,
        periodOrder: Number.isInteger(periodOrder) && periodOrder >= 0 ? periodOrder : 1,
        maxScore: Math.round(maxScore * 100) / 100,
        unlockTimestamp,
        closeTimestamp,
        enabled: typeof body.enabled === "boolean" ? body.enabled : true,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso
      };
      if (closeTime) payload.closeTime = closeTime;
      if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
      if (sessionDate) payload.sessionDate = sessionDate;
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to save workshop feedback configuration." });
      }
      return res.json({ success: true, config: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save feedback config." });
    }
  });
  app.delete("/api/admin/feedback/config/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const configId = (req.params.id || "").trim();
      if (!configId || /[/\\]/.test(configId)) {
        return res.status(400).json({ error: "Invalid config ID." });
      }
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/feedbackConfigs/${encodeURIComponent(configId)}` }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to delete feedback config." });
      }
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete feedback config." });
    }
  });
  app.post("/api/admin/feedback/workshop-engineer", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body || {};
      const targetName = String(body.workshopName || "").trim();
      const targetNameEn = String(body.workshopNameEn || "").trim();
      const engineerNameInput = String(body.engineerName || "").trim();
      if (!targetName) {
        return res.status(400).json({ error: "Workshop name is required." });
      }
      if (!engineerNameInput) {
        return res.status(400).json({ error: "Engineer/instructor name is required." });
      }
      const [controlDoc, countdownDoc, subjects, sessions, configs, instructors] = await Promise.all([
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("subjects"),
        listFsCollection("scheduleSessions"),
        listFsCollection("feedbackConfigs"),
        listFsCollection("instructors")
      ]);
      const instInfo = resolveInstructorRoleAndMatch(
        engineerNameInput,
        body.engineerId,
        body.engineerRole,
        instructors
      );
      let defaultDate = controlDoc?.eventDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      if (!controlDoc?.eventDate && countdownDoc?.year && countdownDoc?.month && countdownDoc?.day) {
        defaultDate = `${countdownDoc.year}-${String(countdownDoc.month).padStart(2, "0")}-${String(countdownDoc.day).padStart(2, "0")}`;
      }
      const tzOffset = typeof controlDoc?.timezoneOffsetMinutes === "number" ? controlDoc.timezoneOffsetMinutes : 120;
      const normTarget = targetName.toLowerCase();
      const normTargetEn = targetNameEn.toLowerCase();
      const matchesWorkshop = (nameVal, nameEnVal) => {
        const a = String(nameVal || "").trim().toLowerCase();
        const b = String(nameEnVal || "").trim().toLowerCase();
        return a && (a === normTarget || normTargetEn && a === normTargetEn) || b && (b === normTarget || normTargetEn && b === normTargetEn);
      };
      const assignmentByConfigId = /* @__PURE__ */ new Map();
      const assignmentBySessionId = /* @__PURE__ */ new Map();
      if (Array.isArray(body.groupAssignments)) {
        for (const ga of body.groupAssignments) {
          if (ga.configId) assignmentByConfigId.set(String(ga.configId), ga);
          if (ga.sessionId) assignmentBySessionId.set(String(ga.sessionId), ga);
        }
      }
      const { basePath } = getFirestoreBase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const writes = [];
      let updatedSubjects = 0;
      let updatedSessions = 0;
      let updatedConfigs = 0;
      for (const subj of subjects) {
        if (!matchesWorkshop(subj.name, subj.nameEn)) continue;
        const cleanSubj = { ...subj };
        delete cleanSubj._docName;
        const payload = {
          ...cleanSubj,
          instructor: instInfo.instructorName,
          updatedAt: nowIso
        };
        writes.push({
          update: {
            name: `${basePath}/subjects/${encodeURIComponent(String(subj.id))}`,
            fields: toFsFields(payload)
          }
        });
        updatedSubjects++;
      }
      for (const sess of sessions) {
        if (sess.isBreak) continue;
        const sid = String(sess.id || "");
        const override = assignmentBySessionId.get(sid);
        if (!override && !matchesWorkshop(sess.subject, sess.subjectEn)) continue;
        const cleanSess = { ...sess };
        delete cleanSess._docName;
        const nextGroup = override?.groupId ? String(override.groupId).trim() : String(cleanSess.groupId || "");
        const nextStart = override?.startTime ? String(override.startTime).trim() : String(cleanSess.startTime || "08:00");
        const nextEnd = override?.endTime ? String(override.endTime).trim() : String(cleanSess.endTime || "09:00");
        const payload = {
          ...cleanSess,
          groupId: nextGroup,
          startTime: nextStart,
          endTime: nextEnd,
          instructor: instInfo.instructorName,
          instructorRole: instInfo.instructorRole,
          updatedAt: nowIso
        };
        if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
        writes.push({
          update: {
            name: `${basePath}/scheduleSessions/${encodeURIComponent(sid)}`,
            fields: toFsFields(payload)
          }
        });
        updatedSessions++;
      }
      for (const cfg of configs) {
        const cid = String(cfg.id || "");
        const override = assignmentByConfigId.get(cid) || (cfg.sessionId ? assignmentBySessionId.get(String(cfg.sessionId)) : void 0);
        if (!override && !matchesWorkshop(cfg.workshopName, cfg.workshopNameEn)) continue;
        const cleanCfg = { ...cfg };
        delete cleanCfg._docName;
        const nextGroup = override?.groupId ? String(override.groupId).trim() : String(cleanCfg.groupId || "");
        const nextStart = override?.startTime ? String(override.startTime).trim() : String(cleanCfg.startTime || "08:00");
        const nextEnd = override?.endTime ? String(override.endTime).trim() : String(cleanCfg.endTime || "09:00");
        const nextPeriod = typeof override?.periodOrder === "number" && Number.isInteger(override.periodOrder) ? override.periodOrder : cleanCfg.periodOrder;
        const nextEnabled = typeof override?.enabled === "boolean" ? override.enabled : cleanCfg.enabled;
        const dateAnchor = cleanCfg.sessionDate || defaultDate;
        const unlockTimestamp = parseEventDateAndTimeToUtcMs(dateAnchor, nextStart, tzOffset);
        const payload = {
          ...cleanCfg,
          groupId: nextGroup,
          startTime: nextStart,
          endTime: nextEnd,
          periodOrder: nextPeriod,
          enabled: nextEnabled,
          unlockTimestamp,
          instructor: instInfo.instructorName,
          instructorRole: instInfo.instructorRole,
          updatedAt: nowIso
        };
        if (instInfo.instructorId) payload.instructorId = instInfo.instructorId;
        writes.push({
          update: {
            name: `${basePath}/feedbackConfigs/${encodeURIComponent(cid)}`,
            fields: toFsFields(payload)
          }
        });
        updatedConfigs++;
      }
      if (writes.length === 0) {
        return res.status(404).json({ error: "No matching workshop records found to update." });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to propagate workshop engineer assignment." });
      }
      return res.json({
        success: true,
        engineerName: instInfo.instructorName,
        engineerRole: instInfo.instructorRole,
        updatedSubjects,
        updatedSessions,
        updatedConfigs
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update workshop engineer." });
    }
  });
  app.get("/api/admin/feedback/submissions", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const docs = await listFsCollection("feedbackSubmissions");
      const cleaned = docs.map((d) => {
        const c = { ...d };
        delete c._docName;
        return c;
      }).sort((a, b) => Date.parse(String(b.submittedAt || "0")) - Date.parse(String(a.submittedAt || "0")));
      return res.json({ submissions: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load submissions." });
    }
  });
  app.get("/api/admin/certificates", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const docs = await listFsCollection("certificates");
      const cleaned = docs.map((d) => {
        const c = { ...d };
        delete c._docName;
        return c;
      }).sort((a, b) => Date.parse(String(b.issuedAt || "0")) - Date.parse(String(a.issuedAt || "0")));
      return res.json({ certificates: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load certificates." });
    }
  });
  app.get("/api/admin/event-cycles", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const docs = await listFsCollection("eventCycles");
      const cleaned = docs.map((d) => {
        const c = { ...d };
        delete c._docName;
        return c;
      }).sort((a, b) => Date.parse(String(b.archivedAt || "0")) - Date.parse(String(a.archivedAt || "0")));
      return res.json({ cycles: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load event cycles." });
    }
  });
  app.post("/api/admin/event-cycle/archive", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { nextCycleName, nextEventName, nextEventNameAr, nextEventDate } = req.body;
      const [students, attendance, feedbackSubs, certificates, eventCfg, feedbackCtrl] = await Promise.all([
        listFsCollection("students"),
        listFsCollection("attendance"),
        listFsCollection("feedbackSubmissions"),
        listFsCollection("certificates"),
        fetchFsDoc("adminSettings/eventConfig"),
        fetchFsDoc("adminSettings/feedbackControl")
      ]);
      const currentCycleId = eventCfg?.activeCycleId || feedbackCtrl?.eventCycleId || "cycle_2026_1";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const archiveId = `${currentCycleId}_${Date.now().toString(36)}`;
      const groupBreakdown = {};
      let present = 0;
      let absent = 0;
      for (const st of students) {
        const g = String(st.group || "A");
        groupBreakdown[g] = (groupBreakdown[g] || 0) + 1;
        if (st.attendanceStatus === "present") present++;
        if (st.attendanceStatus === "absent") absent++;
      }
      const archiveSnapshot = {
        id: archiveId,
        cycleName: (nextCycleName || currentCycleId).trim(),
        eventName: normalizeEventTitle(eventCfg?.eventName || feedbackCtrl?.eventName || "techvibe"),
        archivedAt: nowIso,
        totalRegistered: students.length,
        totalPresent: present,
        totalAbsent: absent,
        totalFeedbackSubmissions: feedbackSubs.filter(
          (f) => !f.eventCycleId || f.eventCycleId === currentCycleId
        ).length,
        totalCertificatesIssued: certificates.filter(
          (c) => !c.eventCycleId || c.eventCycleId === currentCycleId
        ).length,
        groupBreakdown
      };
      const nextCycleId = `cycle_${Date.now().toString(36)}`;
      const { basePath } = getFirestoreBase();
      const writes = [
        {
          update: {
            name: `${basePath}/eventCycles/${encodeURIComponent(archiveId)}`,
            fields: toFsFields(archiveSnapshot)
          }
        },
        {
          update: {
            name: `${basePath}/adminSettings/eventConfig`,
            fields: toFsFields({
              registrationOpen: true,
              registrationDeadline: null,
              registrationDeadlineMs: null,
              activeCycleId: nextCycleId,
              eventName: normalizeEventTitle((nextEventName || "").trim() || eventCfg?.eventName || "techvibe"),
              eventNameAr: normalizeEventTitle((nextEventNameAr || "").trim() || eventCfg?.eventNameAr || "techvibe"),
              updatedAt: nowIso
            })
          }
        },
        {
          update: {
            name: `${basePath}/adminSettings/feedbackControl`,
            fields: toFsFields({
              status: "enabled",
              eventCycleId: nextCycleId,
              eventName: normalizeEventTitle((nextEventName || "").trim() || feedbackCtrl?.eventName || "techvibe"),
              eventNameAr: normalizeEventTitle((nextEventNameAr || "").trim() || feedbackCtrl?.eventNameAr || "techvibe"),
              eventDate: (nextEventDate || "").trim() || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
              timezoneOffsetMinutes: feedbackCtrl?.timezoneOffsetMinutes ?? 120,
              requireAttendancePresent: Boolean(feedbackCtrl?.requireAttendancePresent),
              updatedAt: nowIso
            })
          }
        },
        {
          update: {
            name: `${basePath}/adminSettings/groupStats`,
            fields: toFsFields({
              groupA: 0,
              groupB: 0,
              groupC: 0,
              groupCounts: {},
              totalRegistered: 0,
              totalPresent: 0,
              totalAbsent: 0,
              updatedAt: nowIso
            })
          }
        }
      ];
      for (const st of students) {
        if (st.id) writes.push({ delete: `${basePath}/students/${encodeURIComponent(String(st.id))}` });
      }
      for (const att of attendance) {
        if (att._docName) writes.push({ delete: att._docName });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to archive event cycle." });
      }
      return res.json({
        success: true,
        archive: archiveSnapshot,
        nextCycleId,
        preservedCertificates: certificates.length,
        preservedFeedbackSubmissions: feedbackSubs.length
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Event cycle archive failed." });
    }
  });
  app.get("/api/student/evaluations", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const cleanStudentId = String(req.query.studentId || "").trim();
      const cleanToken = String(req.query.token || "").trim();
      if (!cleanStudentId || !cleanToken) {
        return res.status(400).json({ error: "MISSING_FIELDS" });
      }
      const [
        studentDoc,
        feedbackControl,
        eventConfigDoc,
        countdownDoc,
        allConfigs,
        allGroups,
        allSessions,
        allInstructors,
        allSubmissions,
        allCertificates
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/eventConfig"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("feedbackConfigs"),
        listFsCollection("scheduleGroups"),
        listFsCollection("scheduleSessions"),
        listFsCollection("instructors"),
        listFsCollection("feedbackSubmissions"),
        listFsCollection("certificates")
      ]);
      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: "INVALID_STUDENT_CREDENTIALS" });
      }
      const eventCycleId = String(
        feedbackControl?.eventCycleId || eventConfigDoc?.activeCycleId || "cycle_2026_1"
      );
      const rawRequiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ""),
        eventCycleId
      );
      const requiredConfigs = rawRequiredConfigs.map(
        (cfg) => resolveLiveWorkshopConfig(cfg, allSessions, allInstructors, feedbackControl, countdownDoc)
      );
      const studentSubs = allSubmissions.filter(
        (sub) => String(sub.studentId || "").trim() === cleanStudentId && sub.status === "submitted" && (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)
      ).map((sub) => {
        const c = { ...sub };
        delete c._docName;
        return c;
      });
      const subIds = new Set(studentSubs.map((s) => String(s.workshopConfigId || "")));
      const completedCount = requiredConfigs.filter((c) => subIds.has(String(c.id || ""))).length;
      const requiredCount = requiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;
      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === "present";
      const studentCerts = allCertificates.filter(
        (cert) => String(cert.studentId || "").trim() === cleanStudentId && (!cert.eventCycleId || String(cert.eventCycleId) === eventCycleId)
      ).map((cert) => {
        const c = { ...cert };
        delete c._docName;
        return c;
      });
      const cleanStudent = { ...studentDoc };
      delete cleanStudent._docName;
      const evaluationQuestions = sanitizeEvaluationQuestions(feedbackControl?.evaluationQuestions);
      return res.json({
        student: cleanStudent,
        feedbackControl: feedbackControl || null,
        evaluationQuestions,
        requiredConfigs,
        submissions: studentSubs,
        certificates: studentCerts,
        progress: {
          completedCount,
          requiredCount,
          allCompleted,
          attendanceEligible,
          certificateUnlocked: studentCerts.length > 0,
          certificate: studentCerts[0] || null
        },
        timezone: "Africa/Cairo",
        serverTime: Date.now()
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load student evaluations." });
    }
  });
  app.post("/api/student/feedback/submit", async (req, res) => {
    try {
      const { studentId, studentToken, workshopConfigId, ratings, customRatings, comment } = req.body;
      const cleanStudentId = (studentId || "").trim();
      const cleanToken = (studentToken || "").trim();
      const cleanConfigId = (workshopConfigId || "").trim();
      if (!cleanStudentId || !cleanToken || !cleanConfigId) {
        return res.status(400).json({ error: "MISSING_FIELDS" });
      }
      const [
        studentDoc,
        configDoc,
        feedbackControl,
        eventConfigDoc,
        countdownDoc,
        publishedTemplateDoc,
        proofHash,
        allConfigs,
        allGroups,
        allSessions,
        allInstructors,
        allSubmissions,
        allCertificates
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc(`feedbackConfigs/${encodeURIComponent(cleanConfigId)}`),
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/eventConfig"),
        fetchFsDoc("adminSettings/countdownConfig"),
        fetchFsDoc("adminSettings/certificatePublished"),
        getServerAdminProofHash(),
        listFsCollection("feedbackConfigs"),
        listFsCollection("scheduleGroups"),
        listFsCollection("scheduleSessions"),
        listFsCollection("instructors"),
        listFsCollection("feedbackSubmissions"),
        listFsCollection("certificates")
      ]);
      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: "INVALID_STUDENT_CREDENTIALS" });
      }
      if (!proofHash) {
        return res.status(503).json({ error: "SECURITY_UNAVAILABLE" });
      }
      if (feedbackControl && feedbackControl.status !== "enabled") {
        return res.status(403).json({ error: "FEEDBACK_CLOSED" });
      }
      if (!configDoc || configDoc.enabled === false) {
        return res.status(404).json({ error: "WORKSHOP_FEEDBACK_UNAVAILABLE" });
      }
      const resolvedConfig = resolveLiveWorkshopConfig(
        configDoc,
        allSessions,
        allInstructors,
        feedbackControl,
        countdownDoc
      );
      const studentGroupKeys = buildStudentGroupKeys(String(studentDoc.group || ""), allGroups);
      const cfgGroupRaw = String(resolvedConfig.groupId || "").trim().toLowerCase();
      const cfgGroupAlias = normalizeGroupAlias(cfgGroupRaw);
      if (!studentGroupKeys.has(cfgGroupRaw) && !(cfgGroupAlias && studentGroupKeys.has(cfgGroupAlias))) {
        return res.status(403).json({ error: "GROUP_MISMATCH" });
      }
      const nowMs = Date.now();
      const unlockTs = Number(resolvedConfig.unlockTimestamp || 0);
      if (nowMs < unlockTs) {
        return res.status(403).json({
          error: "WORKSHOP_NOT_UNLOCKED_YET",
          unlockTimestamp: unlockTs,
          serverTime: nowMs
        });
      }
      const closeTs = typeof resolvedConfig.closeTimestamp === "number" && Number.isFinite(resolvedConfig.closeTimestamp) ? resolvedConfig.closeTimestamp : null;
      if (closeTs !== null && (resolvedConfig.closeTime || feedbackControl?.requireClosingDeadline) && nowMs > closeTs) {
        return res.status(403).json({
          error: "WORKSHOP_EVALUATION_CLOSED",
          closeTimestamp: closeTs,
          serverTime: nowMs
        });
      }
      const submissionId = `fb_${cleanStudentId}_${cleanConfigId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 95);
      const existingSub = await fetchFsDoc(`feedbackSubmissions/${encodeURIComponent(submissionId)}`);
      if (existingSub) {
        return res.status(409).json({ error: "ALREADY_SUBMITTED", submission: existingSub });
      }
      const configuredQuestions = sanitizeEvaluationQuestions(feedbackControl?.evaluationQuestions);
      const enabledQuestions = configuredQuestions.filter((q) => q.enabled !== false);
      const mergedInput = {};
      if (ratings && typeof ratings === "object") {
        for (const [k, v] of Object.entries(ratings)) {
          if (Number.isInteger(Number(v))) mergedInput[k] = Number(v);
        }
      }
      if (customRatings && typeof customRatings === "object") {
        for (const [k, v] of Object.entries(customRatings)) {
          if (Number.isInteger(Number(v))) mergedInput[k] = Number(v);
        }
      }
      const answeredValues = [];
      const questionAnswers = [];
      const sanitizedCustomRatings = {};
      for (const q of enabledQuestions) {
        const val = Number(mergedInput[q.id] ?? (q.coreKey ? mergedInput[q.coreKey] : void 0));
        if (q.required && (!Number.isInteger(val) || val < 1 || val > 5)) {
          return res.status(400).json({ error: "INVALID_RATINGS", questionId: q.id });
        }
        if (Number.isInteger(val) && val >= 1 && val <= 5) {
          answeredValues.push(val);
          sanitizedCustomRatings[q.id] = val;
          questionAnswers.push({
            id: q.id,
            labelAr: q.labelAr,
            labelEn: q.labelEn,
            rating: val
          });
        }
      }
      if (answeredValues.length === 0) {
        return res.status(400).json({ error: "INVALID_RATINGS" });
      }
      const fallbackAvg = Math.round(answeredValues.reduce((a, b) => a + b, 0) / answeredValues.length * 100) / 100;
      const roundedFallback = Math.min(5, Math.max(1, Math.round(fallbackAvg)));
      const pickCore = (key) => {
        const v = Number(mergedInput[key]);
        return Number.isInteger(v) && v >= 1 && v <= 5 ? v : roundedFallback;
      };
      const rClarity = pickCore("clarity");
      const rKnowledge = pickCore("subjectKnowledge");
      const rComm = pickCore("communication");
      const rOrg = pickCore("organization");
      const rQuestions = pickCore("questionHandling");
      const rOverall = pickCore("overallExperience");
      const averageRating = fallbackAvg;
      const configuredMaxScore = Number(resolvedConfig.maxScore || 10);
      const cleanComment = (comment || "").trim().slice(0, 500);
      const computedScore = configuredMaxScore;
      const submittedAt = (/* @__PURE__ */ new Date()).toISOString();
      const eventCycleId = String(
        resolvedConfig.eventCycleId || feedbackControl?.eventCycleId || eventConfigDoc?.activeCycleId || "cycle_2026_1"
      );
      const eventName = normalizeEventTitle(
        feedbackControl?.eventName || eventConfigDoc?.eventName || "techvibe"
      );
      const submissionPayload = {
        id: submissionId,
        eventCycleId,
        workshopConfigId: cleanConfigId,
        sessionId: String(resolvedConfig.sessionId || ""),
        workshopName: String(resolvedConfig.workshopName || ""),
        workshopNameEn: String(resolvedConfig.workshopNameEn || ""),
        instructor: String(resolvedConfig.instructor || ""),
        instructorRole: resolvedConfig.instructorRole || "teacher",
        groupId: String(studentDoc.group),
        studentId: cleanStudentId,
        studentName: String(studentDoc.fullName),
        achievedScore: computedScore,
        maxScore: configuredMaxScore,
        averageRating,
        ratings: {
          clarity: rClarity,
          subjectKnowledge: rKnowledge,
          communication: rComm,
          organization: rOrg,
          questionHandling: rQuestions,
          overallExperience: rOverall
        },
        customRatings: sanitizedCustomRatings,
        questionAnswers,
        comment: cleanComment,
        attendanceStatusAtSubmit: studentDoc.attendanceStatus || "not_checked",
        status: "submitted",
        submittedAt,
        certificateId: ""
      };
      if (resolvedConfig.instructorId) submissionPayload.instructorId = resolvedConfig.instructorId;
      if (resolvedConfig.sessionDate) submissionPayload.sessionDate = resolvedConfig.sessionDate;
      const requiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ""),
        eventCycleId
      );
      if (!requiredConfigs.some((c) => String(c.id) === cleanConfigId)) {
        requiredConfigs.push(resolvedConfig);
      }
      const studentCycleSubs = /* @__PURE__ */ new Map();
      for (const sub of allSubmissions) {
        if (String(sub.studentId || "").trim() === cleanStudentId && sub.status === "submitted" && (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)) {
          studentCycleSubs.set(String(sub.workshopConfigId || ""), sub);
        }
      }
      studentCycleSubs.set(cleanConfigId, submissionPayload);
      const completedRequiredConfigs = requiredConfigs.filter(
        (c) => studentCycleSubs.has(String(c.id || ""))
      );
      const requiredCount = requiredConfigs.length;
      const completedCount = completedRequiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;
      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === "present";
      const deterministicEventCertId = `cert_${eventCycleId}_${cleanStudentId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 95);
      const existingEventCert = allCertificates.find(
        (c) => String(c.studentId || "").trim() === cleanStudentId && (!c.eventCycleId || String(c.eventCycleId) === eventCycleId)
      ) || await fetchFsDoc(`certificates/${encodeURIComponent(deterministicEventCertId)}`);
      let generatedCertificate = existingEventCert || null;
      const { basePath } = getFirestoreBase();
      const writes = [];
      if (allCompleted && attendanceEligible) {
        const finalCertId = String(existingEventCert?.id || deterministicEventCertId);
        submissionPayload.certificateId = finalCertId;
        if (!existingEventCert) {
          const totalAchieved = completedRequiredConfigs.reduce((acc, cfg) => {
            const sub = studentCycleSubs.get(String(cfg.id || ""));
            return acc + Number(sub?.achievedScore || 0);
          }, 0);
          const totalMax = requiredConfigs.reduce((acc, cfg) => acc + Number(cfg.maxScore || 10), 0);
          const certCodeSuffix = cleanStudentId.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase().padStart(4, "0");
          const cycleSuffix = eventCycleId.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase().padStart(4, "0");
          const activeTemplate = sanitizeCertificateTemplate(
            publishedTemplateDoc,
            DEFAULT_CERTIFICATE_TEMPLATE
          );
          const certPayload = {
            id: finalCertId,
            certificateCode: `HV-CERT-${(/* @__PURE__ */ new Date()).getFullYear()}-${certCodeSuffix}-${cycleSuffix}`,
            eventCycleId,
            workshopConfigId: "ALL_WORKSHOPS",
            sourceSubmissionId: submissionId,
            studentId: cleanStudentId,
            studentName: String(studentDoc.fullName),
            groupId: String(studentDoc.group),
            eventName,
            workshopName: `All ${requiredCount} Required Workshops Completed`,
            instructor: "Event Team",
            achievedScore: Math.round(totalAchieved * 100) / 100,
            maxScore: Math.round(totalMax * 100) / 100,
            issuedAt: submittedAt,
            signatories: activeTemplate.signatories,
            designSnapshot: activeTemplate
          };
          generatedCertificate = certPayload;
          writes.push({
            update: {
              name: `${basePath}/certificates/${encodeURIComponent(finalCertId)}`,
              fields: toFsFields(certPayload)
            }
          });
        }
      }
      writes.unshift({
        update: {
          name: `${basePath}/feedbackSubmissions/${encodeURIComponent(submissionId)}`,
          fields: toFsFields(submissionPayload)
        }
      });
      const result = await commitWithAdminReceipt(writes, proofHash);
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "SUBMISSION_SAVE_FAILED" });
      }
      return res.json({
        success: true,
        submission: submissionPayload,
        progress: {
          completedCount,
          requiredCount,
          allCompleted,
          attendanceEligible,
          certificateUnlocked: Boolean(generatedCertificate)
        },
        certificate: generatedCertificate
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Feedback submission failed." });
    }
  });
  app.post("/api/student/certificate/sync-eligibility", async (req, res) => {
    try {
      const { studentId, studentToken } = req.body || {};
      const cleanStudentId = (studentId || "").trim();
      const cleanToken = (studentToken || "").trim();
      if (!cleanStudentId || !cleanToken) {
        return res.status(400).json({ error: "MISSING_FIELDS" });
      }
      const [
        studentDoc,
        feedbackControl,
        eventConfigDoc,
        publishedTemplateDoc,
        proofHash,
        allConfigs,
        allGroups,
        allSubmissions,
        allCertificates
      ] = await Promise.all([
        fetchFsDoc(`students/${encodeURIComponent(cleanStudentId)}`),
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/eventConfig"),
        fetchFsDoc("adminSettings/certificatePublished"),
        getServerAdminProofHash(),
        listFsCollection("feedbackConfigs"),
        listFsCollection("scheduleGroups"),
        listFsCollection("feedbackSubmissions"),
        listFsCollection("certificates")
      ]);
      if (!studentDoc || studentDoc.token !== cleanToken) {
        return res.status(403).json({ error: "INVALID_STUDENT_CREDENTIALS" });
      }
      const eventCycleId = String(
        feedbackControl?.eventCycleId || eventConfigDoc?.activeCycleId || "cycle_2026_1"
      );
      const eventName = normalizeEventTitle(
        feedbackControl?.eventName || eventConfigDoc?.eventName || "techvibe"
      );
      const requiredConfigs = resolveRequiredConfigsForStudent(
        allConfigs,
        allGroups,
        String(studentDoc.group || ""),
        eventCycleId
      );
      const studentCycleSubs = /* @__PURE__ */ new Map();
      for (const sub of allSubmissions) {
        if (String(sub.studentId || "").trim() === cleanStudentId && sub.status === "submitted" && (!sub.eventCycleId || String(sub.eventCycleId) === eventCycleId)) {
          studentCycleSubs.set(String(sub.workshopConfigId || ""), sub);
        }
      }
      const completedRequiredConfigs = requiredConfigs.filter(
        (c) => studentCycleSubs.has(String(c.id || ""))
      );
      const requiredCount = requiredConfigs.length;
      const completedCount = completedRequiredConfigs.length;
      const allCompleted = requiredCount > 0 && completedCount === requiredCount;
      const requirePresent = Boolean(feedbackControl?.requireAttendancePresent);
      const attendanceEligible = !requirePresent || studentDoc.attendanceStatus === "present";
      const deterministicEventCertId = `cert_${eventCycleId}_${cleanStudentId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 95);
      const existingEventCert = allCertificates.find(
        (c) => String(c.studentId || "").trim() === cleanStudentId && (!c.eventCycleId || String(c.eventCycleId) === eventCycleId)
      ) || await fetchFsDoc(`certificates/${encodeURIComponent(deterministicEventCertId)}`);
      if (existingEventCert) {
        const cleanCert = { ...existingEventCert };
        delete cleanCert._docName;
        return res.json({
          success: true,
          progress: {
            completedCount,
            requiredCount,
            allCompleted,
            attendanceEligible,
            certificateUnlocked: true
          },
          certificate: cleanCert
        });
      }
      if (!allCompleted || !attendanceEligible || !proofHash) {
        return res.json({
          success: true,
          progress: {
            completedCount,
            requiredCount,
            allCompleted,
            attendanceEligible,
            certificateUnlocked: false
          },
          certificate: null
        });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const totalAchieved = completedRequiredConfigs.reduce((acc, cfg) => {
        const sub = studentCycleSubs.get(String(cfg.id || ""));
        return acc + Number(sub?.achievedScore || 0);
      }, 0);
      const totalMax = requiredConfigs.reduce((acc, cfg) => acc + Number(cfg.maxScore || 10), 0);
      const latestSub = Array.from(studentCycleSubs.values()).sort(
        (a, b) => Date.parse(String(b.submittedAt || "0")) - Date.parse(String(a.submittedAt || "0"))
      )[0];
      const certCodeSuffix = cleanStudentId.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase().padStart(4, "0");
      const cycleSuffix = eventCycleId.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase().padStart(4, "0");
      const activeTemplate = sanitizeCertificateTemplate(
        publishedTemplateDoc,
        DEFAULT_CERTIFICATE_TEMPLATE
      );
      const certPayload = {
        id: deterministicEventCertId,
        certificateCode: `HV-CERT-${(/* @__PURE__ */ new Date()).getFullYear()}-${certCodeSuffix}-${cycleSuffix}`,
        eventCycleId,
        workshopConfigId: "ALL_WORKSHOPS",
        sourceSubmissionId: String(latestSub?.id || "EVENT_COMPLETE"),
        studentId: cleanStudentId,
        studentName: String(studentDoc.fullName),
        groupId: String(studentDoc.group),
        eventName,
        workshopName: `All ${requiredCount} Required Workshops Completed`,
        instructor: "Event Team",
        achievedScore: Math.round(totalAchieved * 100) / 100,
        maxScore: Math.round(totalMax * 100) / 100,
        issuedAt: nowIso,
        signatories: activeTemplate.signatories,
        designSnapshot: activeTemplate
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          {
            update: {
              name: `${basePath}/certificates/${encodeURIComponent(deterministicEventCertId)}`,
              fields: toFsFields(certPayload)
            }
          }
        ],
        proofHash
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "CERTIFICATE_ISSUE_FAILED" });
      }
      return res.json({
        success: true,
        progress: {
          completedCount,
          requiredCount,
          allCompleted: true,
          attendanceEligible: true,
          certificateUnlocked: true
        },
        certificate: certPayload
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Certificate verification failed." });
    }
  });
  app.get("/api/evaluations/analytics", async (req, res) => {
    try {
      const [adminCheck, teacherCheck] = await Promise.all([
        verifyAdminRequest(req),
        verifyTeacherRequest(req)
      ]);
      const requestedScope = String(req.query.scope || "").trim();
      let scope = null;
      if (requestedScope === "teacher" && teacherCheck.authorized) {
        scope = "teacher";
      } else if (adminCheck.authorized) {
        scope = "admin";
      } else if (teacherCheck.authorized) {
        scope = "teacher";
      }
      if (!scope) {
        return res.status(401).json({ error: "Unauthorized analytics request." });
      }
      const [
        feedbackControl,
        countdownDoc,
        allConfigs,
        allSessions,
        allInstructors,
        allStudents,
        allGroups,
        allSubmissions
      ] = await Promise.all([
        fetchFsDoc("adminSettings/feedbackControl"),
        fetchFsDoc("adminSettings/countdownConfig"),
        listFsCollection("feedbackConfigs"),
        listFsCollection("scheduleSessions"),
        listFsCollection("instructors"),
        listFsCollection("students"),
        listFsCollection("scheduleGroups"),
        listFsCollection("feedbackSubmissions")
      ]);
      const cycleFilter = String(req.query.cycleId || "").trim();
      const groupFilter = String(req.query.groupId || "ALL").trim();
      const roleFilter = String(req.query.role || "ALL").trim();
      const instructorFilter = String(req.query.instructorId || "ALL").trim();
      const activeCycleId = String(feedbackControl?.eventCycleId || "cycle_2026_1");
      const targetCycle = cycleFilter === "ALL" ? null : cycleFilter || activeCycleId;
      const resolvedConfigs = allConfigs.filter((c) => !targetCycle || !c.eventCycleId || String(c.eventCycleId) === targetCycle).map((c) => resolveLiveWorkshopConfig(c, allSessions, allInstructors, feedbackControl, countdownDoc));
      const teacherProfile = scope === "teacher" ? teacherCheck.instructor || null : null;
      const teacherNames = teacherProfile ? new Set(
        [teacherProfile.name, teacherProfile.nameEn].filter(Boolean).map((s) => String(s).trim().toLowerCase())
      ) : /* @__PURE__ */ new Set();
      const matchesTeacherScope = (item) => {
        if (scope !== "teacher" || !teacherProfile) return true;
        if (item.instructorId && String(item.instructorId) === String(teacherProfile.id)) return true;
        const nameLower = String(item.instructor || "").trim().toLowerCase();
        return Boolean(nameLower && teacherNames.has(nameLower));
      };
      const filteredConfigs = resolvedConfigs.filter((cfg) => {
        if (!matchesTeacherScope(cfg)) return false;
        if (groupFilter !== "ALL" && normalizeGroupAlias(String(cfg.groupId)) !== normalizeGroupAlias(groupFilter)) {
          return false;
        }
        if (roleFilter !== "ALL" && cfg.instructorRole !== roleFilter) return false;
        if (instructorFilter !== "ALL") {
          const instKey = String(cfg.instructorId || cfg.instructor || "").trim().toLowerCase();
          if (instKey !== instructorFilter.toLowerCase()) return false;
        }
        return true;
      });
      const studentById = /* @__PURE__ */ new Map();
      for (const st of allStudents) {
        studentById.set(String(st.id), st);
      }
      const configById = /* @__PURE__ */ new Map();
      for (const c of resolvedConfigs) {
        configById.set(String(c.id), c);
      }
      const cleanedSubmissions = allSubmissions.filter((sub) => !targetCycle || !sub.eventCycleId || String(sub.eventCycleId) === targetCycle).map((sub) => {
        const copy = { ...sub };
        delete copy._docName;
        const cfg = configById.get(String(copy.workshopConfigId || ""));
        const instInfo = resolveInstructorRoleAndMatch(
          String(copy.instructor || cfg?.instructor || ""),
          String(copy.instructorId || cfg?.instructorId || ""),
          String(copy.instructorRole || cfg?.instructorRole || ""),
          allInstructors
        );
        const ratings6 = normalizeRatings6(copy.ratings);
        const avg = typeof copy.averageRating === "number" && copy.averageRating > 0 ? copy.averageRating : computeAverageRatingFrom6(ratings6);
        const st = studentById.get(String(copy.studentId || ""));
        return {
          ...copy,
          instructor: instInfo.instructorName,
          instructorId: instInfo.instructorId,
          instructorRole: instInfo.instructorRole,
          ratings: ratings6,
          averageRating: avg,
          attendanceStatusAtSubmit: copy.attendanceStatusAtSubmit || st?.attendanceStatus || "not_checked"
        };
      }).filter((sub) => {
        if (!matchesTeacherScope(sub)) return false;
        if (groupFilter !== "ALL" && normalizeGroupAlias(String(sub.groupId)) !== normalizeGroupAlias(groupFilter)) {
          return false;
        }
        if (roleFilter !== "ALL" && sub.instructorRole !== roleFilter) return false;
        if (instructorFilter !== "ALL") {
          const instKey = String(sub.instructorId || sub.instructor || "").trim().toLowerCase();
          if (instKey !== instructorFilter.toLowerCase()) return false;
        }
        return true;
      }).sort((a, b) => Date.parse(String(b.submittedAt || "0")) - Date.parse(String(a.submittedAt || "0")));
      const emptyCriteria = () => ({
        clarity: 0,
        subjectKnowledge: 0,
        communication: 0,
        organization: 0,
        questionHandling: 0,
        overallExperience: 0
      });
      const aggregateCriteria = (subs) => {
        if (subs.length === 0) return emptyCriteria();
        const sums = emptyCriteria();
        for (const s of subs) {
          sums.clarity += s.ratings.clarity;
          sums.subjectKnowledge += s.ratings.subjectKnowledge;
          sums.communication += s.ratings.communication;
          sums.organization += s.ratings.organization;
          sums.questionHandling += s.ratings.questionHandling;
          sums.overallExperience += s.ratings.overallExperience;
        }
        const n = subs.length;
        return {
          clarity: Math.round(sums.clarity / n * 100) / 100,
          subjectKnowledge: Math.round(sums.subjectKnowledge / n * 100) / 100,
          communication: Math.round(sums.communication / n * 100) / 100,
          organization: Math.round(sums.organization / n * 100) / 100,
          questionHandling: Math.round(sums.questionHandling / n * 100) / 100,
          overallExperience: Math.round(sums.overallExperience / n * 100) / 100
        };
      };
      const computeDist = (subs) => {
        const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        for (const s of subs) {
          const star = Math.min(5, Math.max(1, Math.round(Number(s.averageRating || 0))));
          if (star >= 1 && star <= 5) dist[star]++;
        }
        return dist;
      };
      const nowMs = Date.now();
      const byWorkshop = filteredConfigs.map((cfg) => {
        const cfgGroupKeys = buildStudentGroupKeys(String(cfg.groupId || ""), allGroups);
        const studentsInGroup = allStudents.filter((st) => {
          const g = String(st.group || "").trim().toLowerCase();
          return cfgGroupKeys.has(g) || cfgGroupKeys.has(normalizeGroupAlias(g));
        });
        const wsSubs = cleanedSubmissions.filter((s) => String(s.workshopConfigId) === String(cfg.id));
        const attendedSubmittedCount = wsSubs.filter(
          (s) => s.attendanceStatusAtSubmit === "present"
        ).length;
        const avg = wsSubs.length > 0 ? Math.round(wsSubs.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / wsSubs.length * 100) / 100 : 0;
        return {
          configId: String(cfg.id),
          workshopName: String(cfg.workshopName || ""),
          workshopNameEn: String(cfg.workshopNameEn || ""),
          groupId: String(cfg.groupId || ""),
          instructor: String(cfg.instructor || ""),
          instructorRole: cfg.instructorRole || "teacher",
          day: String(cfg.day || ""),
          startTime: String(cfg.startTime || ""),
          endTime: String(cfg.endTime || ""),
          unlockTimestamp: Number(cfg.unlockTimestamp || 0),
          isUnlocked: nowMs >= Number(cfg.unlockTimestamp || 0),
          totalStudentsInGroup: studentsInGroup.length,
          submittedCount: wsSubs.length,
          pendingCount: Math.max(0, studentsInGroup.length - wsSubs.length),
          attendedSubmittedCount,
          unattendedSubmittedCount: Math.max(0, wsSubs.length - attendedSubmittedCount),
          averageRating: avg,
          criteriaAverages: aggregateCriteria(wsSubs)
        };
      });
      const instructorBuckets = /* @__PURE__ */ new Map();
      const upsertBucket = (name, instructorId, role, workshopName) => {
        const cleanName = String(name || "Unassigned").trim() || "Unassigned";
        const key = (instructorId || cleanName).toLowerCase();
        if (!instructorBuckets.has(key)) {
          const matchedInst = allInstructors.find(
            (i) => String(i.id) === instructorId || String(i.name || "").trim().toLowerCase() === cleanName.toLowerCase()
          );
          instructorBuckets.set(key, {
            instructorKey: key,
            instructorId: instructorId || matchedInst?.id,
            name: matchedInst?.name || cleanName,
            nameEn: matchedInst?.nameEn || "",
            role: matchedInst?.role || role || "teacher",
            workshops: /* @__PURE__ */ new Set(),
            subs: []
          });
        }
        const bucket = instructorBuckets.get(key);
        if (workshopName) bucket.workshops.add(workshopName);
        return bucket;
      };
      for (const cfg of filteredConfigs) {
        upsertBucket(cfg.instructor, cfg.instructorId, cfg.instructorRole, cfg.workshopName);
      }
      for (const sub of cleanedSubmissions) {
        const b = upsertBucket(sub.instructor, sub.instructorId, sub.instructorRole, sub.workshopName);
        b.subs.push(sub);
      }
      const byInstructor = Array.from(instructorBuckets.values()).map((b) => {
        const avg = b.subs.length > 0 ? Math.round(b.subs.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / b.subs.length * 100) / 100 : 0;
        return {
          instructorKey: b.instructorKey,
          instructorId: b.instructorId,
          name: b.name,
          nameEn: b.nameEn,
          role: b.role,
          totalReviews: b.subs.length,
          averageRating: avg,
          criteriaAverages: aggregateCriteria(b.subs),
          workshopsCount: b.workshops.size,
          workshops: Array.from(b.workshops),
          ratingDistribution: computeDist(b.subs)
        };
      }).sort((a, b) => b.totalReviews - a.totalReviews || b.averageRating - a.averageRating);
      const teacherSubs = cleanedSubmissions.filter((s) => s.instructorRole !== "young_instructor");
      const youngSubs = cleanedSubmissions.filter((s) => s.instructorRole === "young_instructor");
      const teachersAvg = teacherSubs.length > 0 ? Math.round(teacherSubs.reduce((a, s) => a + Number(s.averageRating || 0), 0) / teacherSubs.length * 100) / 100 : 0;
      const youngAvg = youngSubs.length > 0 ? Math.round(youngSubs.reduce((a, s) => a + Number(s.averageRating || 0), 0) / youngSubs.length * 100) / 100 : 0;
      const totalAssignedStudents = byWorkshop.reduce((acc, w) => acc + w.totalStudentsInGroup, 0);
      const totalSubmissions = cleanedSubmissions.length;
      const overallAverageRating = totalSubmissions > 0 ? Math.round(
        cleanedSubmissions.reduce((acc, s) => acc + Number(s.averageRating || 0), 0) / totalSubmissions * 100
      ) / 100 : 0;
      const attendedSubmissions = cleanedSubmissions.filter(
        (s) => s.attendanceStatusAtSubmit === "present"
      ).length;
      return res.json({
        scope,
        teacherProfile,
        summary: {
          totalSubmissions,
          overallAverageRating,
          totalAssignedStudents,
          completionRatePercent: totalAssignedStudents > 0 ? Math.min(100, Math.round(totalSubmissions / totalAssignedStudents * 100)) : 0,
          attendedSubmissions,
          unattendedSubmissions: Math.max(0, totalSubmissions - attendedSubmissions),
          teachersAvgRating: teachersAvg,
          teachersReviewsCount: teacherSubs.length,
          teachersCount: byInstructor.filter((i) => i.role === "teacher").length,
          youngInstructorsAvgRating: youngAvg,
          youngInstructorsReviewsCount: youngSubs.length,
          youngInstructorsCount: byInstructor.filter((i) => i.role === "young_instructor").length
        },
        criteriaAverages: aggregateCriteria(cleanedSubmissions),
        ratingDistribution: computeDist(cleanedSubmissions),
        byInstructor,
        byWorkshop,
        submissions: cleanedSubmissions.slice(0, 200),
        generatedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to compute analytics." });
    }
  });
  const BACKUP_COLLECTIONS = [
    "students",
    "attendance",
    "scheduleGroups",
    "scheduleSessions",
    "subjects",
    "instructors",
    "feedbackConfigs",
    "feedbackSubmissions",
    "certificates",
    "announcements",
    "eventCycles",
    "events",
    "eventApplications",
    "teamApplications",
    "teamMembers",
    "educationalVideos",
    "galleryEvents",
    "academyCourses",
    "academyGroups",
    "academyEnrollments",
    "academySessions",
    "academyNotifications",
    "academyGroupProgress",
    "departments",
    "positions",
    "careerEvents",
    "teamTasks",
    "pointsLedger",
    "promotionRequests",
    "users",
    "auditLogs",
    "pushNotifications"
  ];
  const BACKUP_SETTING_KEYS = [
    "eventConfig",
    "feedbackControl",
    "groupStats",
    "siteBranding",
    "countdownConfig",
    "certificateDraft",
    "certificatePublished",
    "platformConfig"
  ];
  function sanitizeBackupUserRecord(doc) {
    const copy = { ...doc };
    delete copy._docName;
    delete copy.passwordHash;
    delete copy.passwordSalt;
    return copy;
  }
  app.get("/api/admin/backup/export", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const colResults = await Promise.all(
        BACKUP_COLLECTIONS.map((c) => listFsCollection(c).catch(() => []))
      );
      const settingResults = await Promise.all(
        BACKUP_SETTING_KEYS.map((k) => fetchFsDoc(`adminSettings/${k}`).catch(() => null))
      );
      const data = {};
      BACKUP_COLLECTIONS.forEach((name, idx) => {
        data[name] = colResults[idx].map((d) => {
          if (name === "users") return sanitizeBackupUserRecord(d);
          const copy = { ...d };
          delete copy._docName;
          return copy;
        });
      });
      const adminSettings = {};
      BACKUP_SETTING_KEYS.forEach((k, idx) => {
        if (settingResults[idx]) {
          const copy = { ...settingResults[idx] };
          delete copy._docName;
          adminSettings[k] = copy;
        }
      });
      if (authCheck.proofHash) {
        void writeAuditEntry(
          authCheck.proofHash,
          {
            actorId: "admin",
            actorName: "Administrator",
            actorRole: "admin",
            action: "backup_export",
            targetType: "backup",
            targetId: "full_export",
            summary: `Exported full backup across ${BACKUP_COLLECTIONS.length} collections`
          },
          req.header("authorization")
        );
      }
      return res.json({
        backupVersion: 2,
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        projectId: firebaseConfig.projectId,
        collections: data,
        adminSettings
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Backup export failed." });
    }
  });
  app.get("/api/admin/backup/snapshots", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const docs = await listFsCollection("backupSnapshots").catch(() => []);
      const snapshots = docs.map((d) => ({
        id: String(d.id || ""),
        label: String(d.label || "Snapshot"),
        createdAt: String(d.createdAt || ""),
        totalRecords: Number(d.totalRecords || 0),
        collectionsSummary: d.collectionsSummary || {}
      })).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return res.json({ snapshots });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to fetch snapshots." });
    }
  });
  app.post("/api/admin/backup/snapshot", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const label = String((req.body || {}).label || "Manual Safety Snapshot").trim().slice(0, 100);
      const colResults = await Promise.all(
        BACKUP_COLLECTIONS.map((c) => listFsCollection(c).catch(() => []))
      );
      const summary = {};
      let totalRecords = 0;
      BACKUP_COLLECTIONS.forEach((name, idx) => {
        summary[name] = colResults[idx].length;
        totalRecords += colResults[idx].length;
      });
      const snapId = `snap_${Date.now()}`;
      const snapshotDoc = {
        id: snapId,
        label,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        totalRecords,
        collectionsSummary: summary
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/backupSnapshots/${snapId}`, fields: toFsFields(snapshotDoc) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to save safety snapshot." });
      }
      void writeAuditEntry(
        authCheck.proofHash,
        {
          actorId: "admin",
          actorName: "Administrator",
          actorRole: "admin",
          action: "backup_snapshot_create",
          targetType: "backupSnapshots",
          targetId: snapId,
          summary: `Created safety snapshot "${label}" (${totalRecords} records)`
        },
        req.header("authorization")
      );
      return res.json({ success: true, snapshot: snapshotDoc });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to create snapshot." });
    }
  });
  app.get("/api/admin/audit-logs", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const rawLogs = await listFsCollection("auditLogs").catch(() => []);
      const logs = rawLogs.map((d) => {
        const copy = { ...d };
        delete copy._docName;
        return copy;
      }).sort((a, b) => Date.parse(String(b.createdAt || "0")) - Date.parse(String(a.createdAt || "0"))).slice(0, 300);
      return res.json({ logs });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load audit logs." });
    }
  });
  app.post("/api/admin/backup/restore", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { backup, mode = "merge", password, confirmationPhrase } = req.body || {};
      if (!backup || typeof backup !== "object" || !backup.collections || typeof backup.collections !== "object") {
        return res.status(400).json({ error: "Invalid backup payload structure." });
      }
      if (mode === "replace") {
        if (String(confirmationPhrase || "").trim() !== "RESTORE REPLACE ALL") {
          return res.status(400).json({ error: "INVALID_CONFIRMATION_PHRASE" });
        }
        const passCheck = await verifyAdminPasswordRaw(String(password || ""));
        if (!passCheck.valid) {
          return res.status(403).json({ error: "INVALID_PASSWORD" });
        }
      }
      const allowedCollections = new Set(BACKUP_COLLECTIONS.filter((c) => c !== "users" && c !== "auditLogs"));
      const allowedSettings = new Set(BACKUP_SETTING_KEYS);
      const { basePath } = getFirestoreBase();
      const writes = [];
      let restoredDocs = 0;
      if (mode === "replace") {
        for (const colName of allowedCollections) {
          if (!Array.isArray(backup.collections[colName])) continue;
          const current = await listFsCollection(colName);
          for (const d of current) {
            if (d._docName) writes.push({ delete: d._docName });
          }
        }
      }
      for (const [colName, docs] of Object.entries(backup.collections)) {
        if (!allowedCollections.has(colName) || !Array.isArray(docs)) continue;
        for (const item of docs) {
          if (!item || typeof item !== "object" || !item.id) continue;
          const cleanItem = { ...item };
          delete cleanItem._docName;
          writes.push({
            update: {
              name: `${basePath}/${colName}/${encodeURIComponent(String(cleanItem.id))}`,
              fields: toFsFields(cleanItem)
            }
          });
          restoredDocs++;
        }
      }
      if (backup.adminSettings && typeof backup.adminSettings === "object") {
        for (const [k, docVal] of Object.entries(backup.adminSettings)) {
          if (!allowedSettings.has(k) || !docVal || typeof docVal !== "object") continue;
          const cleanVal = { ...docVal };
          delete cleanVal._docName;
          delete cleanVal.id;
          writes.push({
            update: {
              name: `${basePath}/adminSettings/${k}`,
              fields: toFsFields(cleanVal)
            }
          });
          restoredDocs++;
        }
      }
      if (writes.length === 0) {
        return res.status(400).json({ error: "Backup contained zero restorable records." });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Backup restore failed." });
      }
      return res.json({ success: true, mode, restoredDocs });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Backup restore failed." });
    }
  });
  app.put("/api/admin/certificate-template/draft", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const existing = await fetchFsDoc("adminSettings/certificateDraft");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const sanitized = {
        ...sanitizeCertificateTemplate(req.body, existing || DEFAULT_CERTIFICATE_TEMPLATE),
        id: "draft",
        version: typeof existing?.version === "number" ? existing.version : 1,
        updatedAt: nowIso
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(sanitized) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to save certificate draft." });
      }
      return res.json({ success: true, template: sanitized });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save certificate draft." });
    }
  });
  app.post("/api/admin/certificate-template/publish", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const [existingPub, existingDraft] = await Promise.all([
        fetchFsDoc("adminSettings/certificatePublished"),
        fetchFsDoc("adminSettings/certificateDraft")
      ]);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const nextVersion = (typeof existingPub?.version === "number" ? existingPub.version : 0) + 1;
      const baseFields = sanitizeCertificateTemplate(
        req.body && Object.keys(req.body).length > 0 ? req.body : existingDraft,
        existingPub || DEFAULT_CERTIFICATE_TEMPLATE
      );
      const publishedPayload = {
        ...baseFields,
        id: "published",
        version: nextVersion,
        updatedAt: nowIso,
        publishedAt: nowIso
      };
      const draftPayload = {
        ...baseFields,
        id: "draft",
        version: nextVersion,
        updatedAt: nowIso,
        publishedAt: nowIso
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [
          { update: { name: `${basePath}/adminSettings/certificatePublished`, fields: toFsFields(publishedPayload) } },
          { update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(draftPayload) } }
        ],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to publish certificate design." });
      }
      return res.json({ success: true, template: publishedPayload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to publish certificate design." });
    }
  });
  app.post("/api/admin/certificate-template/reset", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { target = "both" } = req.body || {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { basePath } = getFirestoreBase();
      const draftPayload = {
        ...DEFAULT_CERTIFICATE_TEMPLATE,
        id: "draft",
        version: 1,
        updatedAt: nowIso
      };
      const writes = [
        { update: { name: `${basePath}/adminSettings/certificateDraft`, fields: toFsFields(draftPayload) } }
      ];
      if (target !== "draft") {
        writes.push({
          update: {
            name: `${basePath}/adminSettings/certificatePublished`,
            fields: toFsFields({
              ...DEFAULT_CERTIFICATE_TEMPLATE,
              id: "published",
              version: 1,
              updatedAt: nowIso,
              publishedAt: nowIso
            })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to restore default design." });
      }
      return res.json({ success: true, template: draftPayload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to restore default design." });
    }
  });
  app.post("/api/admin/certificates/regenerate", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { confirmRegenerate } = req.body || {};
      if (confirmRegenerate !== true) {
        return res.status(400).json({ error: "Explicit administrator confirmation is required." });
      }
      const [publishedDoc, certs] = await Promise.all([
        fetchFsDoc("adminSettings/certificatePublished"),
        listFsCollection("certificates")
      ]);
      const activeTemplate = sanitizeCertificateTemplate(publishedDoc, DEFAULT_CERTIFICATE_TEMPLATE);
      if (certs.length === 0) {
        return res.json({ success: true, regeneratedCount: 0 });
      }
      const { basePath } = getFirestoreBase();
      const writes = [];
      for (const cert of certs) {
        const cleanCert = { ...cert };
        delete cleanCert._docName;
        writes.push({
          update: {
            name: `${basePath}/certificates/${encodeURIComponent(String(cert.id))}`,
            fields: toFsFields({
              ...cleanCert,
              signatories: activeTemplate.signatories,
              designSnapshot: activeTemplate
            })
          }
        });
      }
      const result = await commitWithAdminReceipt(
        writes,
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to regenerate certificates." });
      }
      return res.json({ success: true, regeneratedCount: writes.length });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to regenerate certificates." });
    }
  });
  app.post("/api/admin/homepage-image", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { homepageImageDataUrl, homepageImageMime } = req.body;
      if (!homepageImageDataUrl || typeof homepageImageDataUrl !== "string" || !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(homepageImageDataUrl)) {
        return res.status(400).json({ error: "Invalid image payload." });
      }
      if (homepageImageDataUrl.length > 9e5) {
        return res.status(400).json({ error: "Compressed image exceeds maximum allowed size." });
      }
      const cleanMime = (homepageImageMime || "image/webp").toLowerCase().trim();
      if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: "Unsupported image MIME type." });
      }
      const existingBranding = await fetchFsDoc("adminSettings/siteBranding");
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const nextFields = {
        homepageImageDataUrl,
        homepageImageMime: cleanMime,
        updatedAt
      };
      if (typeof existingBranding?.subtitleEn === "string") {
        nextFields.subtitleEn = existingBranding.subtitleEn;
      }
      if (typeof existingBranding?.subtitleAr === "string") {
        nextFields.subtitleAr = existingBranding.subtitleAr;
      }
      if (typeof existingBranding?.subtitleEnabled === "boolean") {
        nextFields.subtitleEnabled = existingBranding.subtitleEnabled;
      }
      const result = await commitAdminSetting(
        "siteBranding",
        toFsFields(nextFields),
        authCheck.proofHash,
        updatedAt,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to persist homepage image." });
      }
      return res.json({
        success: true,
        config: nextFields
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update homepage image." });
    }
  });
  app.delete("/api/admin/homepage-image", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const existingBranding = await fetchFsDoc("adminSettings/siteBranding");
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const nextFields = {
        homepageImageDataUrl: null,
        homepageImageMime: null,
        updatedAt
      };
      if (typeof existingBranding?.subtitleEn === "string") {
        nextFields.subtitleEn = existingBranding.subtitleEn;
      }
      if (typeof existingBranding?.subtitleAr === "string") {
        nextFields.subtitleAr = existingBranding.subtitleAr;
      }
      if (typeof existingBranding?.subtitleEnabled === "boolean") {
        nextFields.subtitleEnabled = existingBranding.subtitleEnabled;
      }
      const result = await commitAdminSetting(
        "siteBranding",
        toFsFields(nextFields),
        authCheck.proofHash,
        updatedAt,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to remove homepage image." });
      }
      return res.json({ success: true, config: nextFields });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to remove homepage image." });
    }
  });
  app.put("/api/admin/countdown", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const { enabled, year, month, day, hour, minute, targetTimestamp, timezoneOffsetMinutes } = req.body;
      if (typeof enabled !== "boolean") {
        return res.status(400).json({ error: "Invalid countdown enabled flag." });
      }
      const numYear = Number(year);
      const numMonth = Number(month);
      const numDay = Number(day);
      const numHour = Number(hour);
      const numMinute = Number(minute);
      const numTarget = Number(targetTimestamp);
      const numTzOffset = Number.isFinite(Number(timezoneOffsetMinutes)) ? Math.trunc(Number(timezoneOffsetMinutes)) : 0;
      if (!Number.isInteger(numYear) || numYear < 2024 || numYear > 2100 || !Number.isInteger(numMonth) || numMonth < 1 || numMonth > 12 || !Number.isInteger(numDay) || numDay < 1 || numDay > 31 || !Number.isInteger(numHour) || numHour < 0 || numHour > 23 || !Number.isInteger(numMinute) || numMinute < 0 || numMinute > 59 || !Number.isFinite(numTarget) || numTarget < 0) {
        return res.status(400).json({ error: "Invalid countdown date or time values." });
      }
      const checkDate = new Date(Date.UTC(numYear, numMonth - 1, numDay));
      if (checkDate.getUTCFullYear() !== numYear || checkDate.getUTCMonth() !== numMonth - 1 || checkDate.getUTCDate() !== numDay) {
        return res.status(400).json({ error: "Invalid calendar day for the selected month/year." });
      }
      const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      const result = await commitAdminSetting(
        "countdownConfig",
        {
          enabled: { booleanValue: enabled },
          year: { integerValue: String(numYear) },
          month: { integerValue: String(numMonth) },
          day: { integerValue: String(numDay) },
          hour: { integerValue: String(numHour) },
          minute: { integerValue: String(numMinute) },
          targetTimestamp: { doubleValue: numTarget },
          timezoneOffsetMinutes: { integerValue: String(numTzOffset) },
          updatedAt: { stringValue: updatedAt }
        },
        authCheck.proofHash,
        updatedAt,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to save countdown configuration." });
      }
      return res.json({
        success: true,
        config: {
          enabled,
          year: numYear,
          month: numMonth,
          day: numDay,
          hour: numHour,
          minute: numMinute,
          targetTimestamp: numTarget,
          timezoneOffsetMinutes: numTzOffset,
          updatedAt
        }
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to save countdown configuration." });
    }
  });
  app.get("/api/announcements", async (_req, res) => {
    try {
      const docs = await listFsCollection("announcements");
      const nowMs = Date.now();
      const cleaned = docs.map((d) => {
        const copy = { ...d };
        delete copy._docName;
        return copy;
      }).filter((d) => {
        if (d.enabled === false) return false;
        if (d.expiresAt) {
          const expMs = Date.parse(String(d.expiresAt));
          if (Number.isFinite(expMs) && expMs <= nowMs) return false;
        }
        return true;
      }).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return res.json({ announcements: cleaned });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load announcements." });
    }
  });
  app.post("/api/admin/announcements", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const body = req.body;
      const rawTitleAr = String(body.titleAr || "").trim();
      const rawTitleEn = String(body.titleEn || "").trim();
      const rawMsgAr = String(body.messageAr || "").trim();
      const rawMsgEn = String(body.messageEn || "").trim();
      const titleAr = (rawTitleAr || rawTitleEn).slice(0, 140);
      const titleEn = (rawTitleEn || rawTitleAr).slice(0, 140);
      const messageAr = (rawMsgAr || rawMsgEn).slice(0, 500);
      const messageEn = (rawMsgEn || rawMsgAr).slice(0, 500);
      if (!titleAr || !messageAr) {
        return res.status(400).json({ error: "Announcement title and message are required." });
      }
      const priority = body.priority === "urgent" || body.priority === "important" || body.priority === "normal" ? body.priority : "normal";
      const targetGroup = String(body.targetGroup || "ALL").trim().slice(0, 40) || "ALL";
      const enabled = typeof body.enabled === "boolean" ? body.enabled : true;
      let expiresAt = null;
      if (body.expiresAt !== void 0 && body.expiresAt !== null && String(body.expiresAt).trim() !== "") {
        const expMs = Date.parse(String(body.expiresAt));
        if (!Number.isFinite(expMs)) {
          return res.status(400).json({ error: "Invalid expiration date/time." });
        }
        expiresAt = new Date(expMs).toISOString();
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const id = `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 70);
      const payload = {
        id,
        titleAr,
        titleEn,
        messageAr,
        messageEn,
        priority,
        targetGroup,
        enabled,
        createdAt: nowIso,
        expiresAt,
        createdBy: "Admin"
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/announcements/${encodeURIComponent(id)}`, fields: toFsFields(payload) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to publish announcement." });
      }
      return res.status(201).json({ success: true, announcement: payload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to publish announcement." });
    }
  });
  app.patch("/api/admin/announcements/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const annId = String(req.params.id || "").trim();
      if (!annId || annId.length > 80 || /[/\\]/.test(annId)) {
        return res.status(400).json({ error: "Invalid announcement ID." });
      }
      const existing = await fetchFsDoc(`announcements/${encodeURIComponent(annId)}`);
      if (!existing) {
        return res.status(404).json({ error: "Announcement not found." });
      }
      const body = req.body;
      const nextTitleAr = body.titleAr !== void 0 ? String(body.titleAr).trim().slice(0, 140) || String(existing.titleAr) : String(existing.titleAr || "");
      const nextTitleEn = body.titleEn !== void 0 ? String(body.titleEn).trim().slice(0, 140) || String(existing.titleEn) : String(existing.titleEn || "");
      const nextMsgAr = body.messageAr !== void 0 ? String(body.messageAr).trim().slice(0, 500) || String(existing.messageAr) : String(existing.messageAr || "");
      const nextMsgEn = body.messageEn !== void 0 ? String(body.messageEn).trim().slice(0, 500) || String(existing.messageEn) : String(existing.messageEn || "");
      const priority = body.priority === "urgent" || body.priority === "important" || body.priority === "normal" ? body.priority : existing.priority === "urgent" || existing.priority === "important" ? existing.priority : "normal";
      const targetGroup = body.targetGroup !== void 0 ? String(body.targetGroup).trim().slice(0, 40) || "ALL" : String(existing.targetGroup || "ALL");
      const enabled = typeof body.enabled === "boolean" ? body.enabled : Boolean(existing.enabled);
      let expiresAt = existing.expiresAt ?? null;
      if (body.expiresAt !== void 0) {
        if (body.expiresAt === null || String(body.expiresAt).trim() === "") {
          expiresAt = null;
        } else {
          const expMs = Date.parse(String(body.expiresAt));
          if (!Number.isFinite(expMs)) {
            return res.status(400).json({ error: "Invalid expiration date/time." });
          }
          expiresAt = new Date(expMs).toISOString();
        }
      }
      const updatedPayload = {
        id: annId,
        titleAr: nextTitleAr,
        titleEn: nextTitleEn,
        messageAr: nextMsgAr,
        messageEn: nextMsgEn,
        priority,
        targetGroup,
        enabled,
        createdAt: String(existing.createdAt || (/* @__PURE__ */ new Date()).toISOString()),
        expiresAt,
        createdBy: String(existing.createdBy || "Admin").slice(0, 80)
      };
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ update: { name: `${basePath}/announcements/${encodeURIComponent(annId)}`, fields: toFsFields(updatedPayload) } }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to update announcement." });
      }
      return res.json({ success: true, announcement: updatedPayload });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to update announcement." });
    }
  });
  app.delete("/api/admin/announcements/:id", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized || !authCheck.proofHash) {
        return res.status(401).json({ error: "Unauthorized administrator request." });
      }
      const annId = String(req.params.id || "").trim();
      if (!annId || annId.length > 80 || /[/\\]/.test(annId)) {
        return res.status(400).json({ error: "Invalid announcement ID." });
      }
      const { basePath } = getFirestoreBase();
      const result = await commitWithAdminReceipt(
        [{ delete: `${basePath}/announcements/${encodeURIComponent(annId)}` }],
        authCheck.proofHash,
        req.header("authorization")
      );
      if (!result.ok) {
        return res.status(502).json({ error: result.error || "Failed to delete announcement." });
      }
      return res.json({ success: true, deletedId: annId });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete announcement." });
    }
  });
  app.post("/api/schedule/extract", async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({
          error: "Unauthorized administrator request. Please log in to the Admin Dashboard again."
        });
      }
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "AI extraction service is not configured (missing GEMINI_API_KEY)."
        });
      }
      const { imageBase64, mimeType, existingGroupNames } = req.body;
      if (!imageBase64 || typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "Missing image data." });
      }
      const cleanMime = (mimeType || "").toLowerCase().trim();
      if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: "Unsupported image format. Please upload PNG, JPG, or WebP." });
      }
      const pureBase64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
      if (!pureBase64 || pureBase64.length > 14e6) {
        return res.status(400).json({ error: "Image size exceeds the allowed limit (max ~10MB)." });
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" }
        }
      });
      const knownGroupsHint = Array.isArray(existingGroupNames) && existingGroupNames.length > 0 ? `Existing configured group names: ${existingGroupNames.join(", ")}. Match these names when the image refers to them (e.g. "Group A" -> "A" if "A" is configured), or create new clear group names (like D, E, or section name) if additional groups appear.` : "Identify each distinct group/track/section name cleanly (e.g. A, B, C, D).";
      const prompt = `You are a timetable extraction engine. Carefully inspect this uploaded schedule/timetable image (which may contain Arabic, English, or bilingual text, tables, rows, or columns).
Extract every single class/workshop/session entry into structured JSON.
Rules:
1. ${knownGroupsHint}
2. If a session applies to all groups or multiple groups in the image, output an entry for each group it applies to. If no explicit group column exists, assign it to "${existingGroupNames?.[0] || "A"}".
3. Normalize startTime and endTime to 24-hour HH:MM format when possible (e.g. "09:00", "14:30"), or preserve clear time strings if ambiguous.
4. Preserve Arabic or English text accurately for subject, instructor, day, and notes. If instructor or notes are not shown, return an empty string "".
5. Mark isBreak = true only for breaks/lunch/rest periods.
6. Add any helpful short warnings if parts of the image were blurry or uncertain.`;
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: cleanMime === "image/jpg" ? "image/jpeg" : cleanMime,
                  data: pureBase64
                }
              }
            ]
          }
        ],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedGroups: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              entries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    groupName: { type: Type.STRING },
                    subject: { type: Type.STRING },
                    instructor: { type: Type.STRING },
                    day: { type: Type.STRING },
                    startTime: { type: Type.STRING },
                    endTime: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    isBreak: { type: Type.BOOLEAN }
                  },
                  required: ["groupName", "subject", "day", "startTime", "endTime"]
                }
              },
              warnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              }
            },
            required: ["detectedGroups", "entries"]
          }
        }
      });
      const rawText = response.text;
      if (!rawText) {
        return res.status(502).json({ error: "AI service returned an empty extraction response." });
      }
      const parsed = JSON.parse(rawText);
      return res.json({
        detectedGroups: Array.isArray(parsed.detectedGroups) ? parsed.detectedGroups : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : []
      });
    } catch (err) {
      const status = err?.status || 500;
      const msg = err?.message || "Failed to analyze timetable image.";
      console.error("Schedule extraction error:", msg);
      if (status === 429) {
        return res.status(429).json({ error: "AI service is temporarily busy. Please try again in a moment." });
      }
      return res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.join(ROOT_DIR, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      if (path2.extname(req.path || "")) {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        return res.status(404).type("text/plain").send("Not Found");
      }
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Event server running on http://0.0.0.0:${PORT}`);
  });
}
createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
