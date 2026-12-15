import {
  DEFAULT_SETTINGS,
  TERMINAL_STATUSES
} from "./constants.js";
import {
  addDays,
  compareDateValues,
  isDateInputValue,
  todayString
} from "./date.js";

export class ValidationError extends Error {
  constructor(errors) {
    super("Application validation failed");
    this.name = "ValidationError";
    this.errors = errors;
  }
}

export class DuplicateApplicationError extends Error {
  constructor(duplicate, reason) {
    super("Possible duplicate application");
    this.name = "DuplicateApplicationError";
    this.duplicate = duplicate;
    this.reason = reason;
  }
}

export function normalizeSettings(settings = {}) {
  const rawSettings = asRecord(settings);
  const rawStatuses = Array.isArray(rawSettings.statuses)
    ? rawSettings.statuses
    : DEFAULT_SETTINGS.statuses;
  const cleanedStatuses = uniqueStrings(rawStatuses);
  const statuses = cleanedStatuses.length
    ? cleanedStatuses
    : [...DEFAULT_SETTINGS.statuses];
  const defaultStatus = statuses.includes(rawSettings.defaultStatus)
    ? rawSettings.defaultStatus
    : statuses.includes(DEFAULT_SETTINGS.defaultStatus)
      ? DEFAULT_SETTINGS.defaultStatus
      : statuses[0];

  return {
    theme: ["system", "light", "dark"].includes(rawSettings.theme)
      ? rawSettings.theme
      : DEFAULT_SETTINGS.theme,
    statuses,
    defaultStatus,
    defaultReminderDays: clampInteger(rawSettings.defaultReminderDays, 0, 365, DEFAULT_SETTINGS.defaultReminderDays),
    notificationsEnabled: parseBoolean(rawSettings.notificationsEnabled, DEFAULT_SETTINGS.notificationsEnabled)
  };
}

export function createApplicationRecord(input = {}, settings = DEFAULT_SETTINGS, previous = null) {
  const recordInput = asRecord(input);
  const previousRecord = asRecord(previous);
  const hasPrevious = Boolean(previous && typeof previous === "object");
  const normalizedSettings = normalizeSettings(settings);
  const now = new Date().toISOString();
  const appliedDate = cleanText(recordInput.appliedDate) || (hasPrevious ? "" : todayString());
  const followUpDate = getApplicationFollowUpDate(recordInput, normalizedSettings, hasPrevious, appliedDate);

  return {
    id: previousRecord.id || recordInput.id || createId(),
    company: cleanText(recordInput.company),
    title: cleanText(recordInput.title),
    url: normalizeUrl(recordInput.url),
    location: cleanText(recordInput.location),
    status: normalizeStatus(recordInput.status, normalizedSettings),
    appliedDate,
    followUpDate,
    notes: cleanText(recordInput.notes, { multiline: true }),
    tags: parseTags(recordInput.tags),
    source: cleanText(recordInput.source),
    createdAt: previousRecord.createdAt || cleanText(recordInput.createdAt) || now,
    updatedAt: now
  };
}

export function importApplicationRecord(input = {}, settings = DEFAULT_SETTINGS) {
  const recordInput = asRecord(input);
  const now = new Date().toISOString();
  const normalizedSettings = normalizeSettings(settings);

  return {
    id: cleanText(recordInput.id) || createId(),
    company: cleanText(recordInput.company),
    title: cleanText(recordInput.title),
    url: normalizeUrl(recordInput.url),
    location: cleanText(recordInput.location),
    status: normalizeStatus(recordInput.status, normalizedSettings),
    appliedDate: cleanText(recordInput.appliedDate) || todayString(),
    followUpDate: cleanText(recordInput.followUpDate),
    notes: cleanText(recordInput.notes, { multiline: true }),
    tags: parseTags(recordInput.tags),
    source: cleanText(recordInput.source),
    createdAt: cleanText(recordInput.createdAt) || now,
    updatedAt: cleanText(recordInput.updatedAt) || now
  };
}

export function coerceStoredApplication(input = {}, settings = DEFAULT_SETTINGS) {
  const recordInput = asRecord(input);
  const now = new Date().toISOString();
  const normalizedSettings = normalizeSettings(settings);
  const appliedDate = normalizeDate(recordInput.appliedDate) || todayString();

  return {
    id: cleanText(recordInput.id) || createId(),
    company: cleanText(recordInput.company),
    title: cleanText(recordInput.title),
    url: normalizeUrl(recordInput.url),
    location: cleanText(recordInput.location),
    status: normalizeStatus(recordInput.status, normalizedSettings),
    appliedDate,
    followUpDate: normalizeDate(recordInput.followUpDate),
    notes: cleanText(recordInput.notes, { multiline: true }),
    tags: parseTags(recordInput.tags),
    source: cleanText(recordInput.source),
    createdAt: cleanText(recordInput.createdAt) || now,
    updatedAt: cleanText(recordInput.updatedAt) || now
  };
}

export function validateApplication(app) {
  const record = asRecord(app);
  const errors = {};
  if (!record.company) {
    errors.company = "Company is required.";
  }
  if (!record.title) {
    errors.title = "Job title is required.";
  }
  if (record.url && !isValidUrl(record.url)) {
    errors.url = "Enter a valid URL.";
  }
  if (!isDateInputValue(record.appliedDate)) {
    errors.appliedDate = "Applied date must be a valid date.";
  }
  if (record.followUpDate && !isDateInputValue(record.followUpDate)) {
    errors.followUpDate = "Follow-up date must be a valid date.";
  }
  if (
    isDateInputValue(record.appliedDate) &&
    isDateInputValue(record.followUpDate) &&
    record.followUpDate < record.appliedDate
  ) {
    errors.followUpDate = "Follow-up date cannot be before the applied date.";
  }
  return errors;
}

export function assertValidApplication(app) {
  const errors = validateApplication(app);
  if (Object.keys(errors).length) {
    throw new ValidationError(errors);
  }
}

export function findDuplicateApplication(candidate, applications, excludeId = null) {
  const candidateRecord = asRecord(candidate);
  const candidateUrl = canonicalUrl(candidateRecord.url);
  const candidateCompany = comparableText(candidateRecord.company);
  const candidateTitle = comparableText(candidateRecord.title);

  for (const rawApp of Array.isArray(applications) ? applications : []) {
    const app = asRecord(rawApp);
    if (excludeId && app.id === excludeId) {
      continue;
    }

    if (candidateUrl && canonicalUrl(app.url) === candidateUrl) {
      return { app, reason: "url" };
    }

    if (
      candidateCompany &&
      candidateTitle &&
      comparableText(app.company) === candidateCompany &&
      comparableText(app.title) === candidateTitle
    ) {
      return { app, reason: "company and title" };
    }
  }

  return null;
}

export function getDefaultFollowUpDate(settings, appliedDate = todayString()) {
  const normalized = normalizeSettings(settings);
  return addDays(appliedDate, normalized.defaultReminderDays);
}

export function buildApplicationFromTab(tab, settings = DEFAULT_SETTINGS) {
  const url = normalizeUrl(tab?.url || "");
  const source = getHostname(url);
  return createApplicationRecord(
    {
      company: inferCompanyFromUrl(url),
      title: cleanTabTitle(tab?.title || ""),
      url,
      status: normalizeSettings(settings).defaultStatus,
      source,
      appliedDate: todayString(),
      followUpDate: getDefaultFollowUpDate(settings, todayString()),
      tags: source ? [source] : []
    },
    settings
  );
}

export function filterAndSortApplications(applications, filters = {}) {
  const query = comparableText(filters.query || "");
  const status = filters.status || "all";
  const tag = filters.tag || "all";
  const dueOnly = Boolean(filters.dueOnly);
  const sortBy = filters.sortBy || "appliedDate";
  const sortDirection = filters.sortDirection === "asc" ? "asc" : "desc";

  const filtered = applications.filter((app) => {
    const matchesQuery = !query || [
      app.company,
      app.title,
      app.url,
      app.source,
      ...(app.tags || [])
    ].some((value) => comparableText(value).includes(query));
    const matchesStatus = status === "all" || app.status === status;
    const matchesTag = tag === "all" || (app.tags || []).includes(tag);
    const matchesDue = !dueOnly || isFollowUpDue(app);
    return matchesQuery && matchesStatus && matchesTag && matchesDue;
  });

  filtered.sort((a, b) => {
    let result = 0;
    if (sortBy === "company") {
      result = a.company.localeCompare(b.company, undefined, { sensitivity: "base" });
    } else if (sortBy === "followUpDate") {
      result = compareDateValues(a.followUpDate, b.followUpDate);
    } else {
      result = compareDateValues(a.appliedDate, b.appliedDate);
    }
    return sortDirection === "asc" ? result : -result;
  });

  return filtered;
}

export function getAllTags(applications) {
  return uniqueStrings(applications.flatMap((app) => app.tags || [])).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

export function getCounts(applications, settings = DEFAULT_SETTINGS) {
  const statuses = normalizeSettings(settings).statuses;
  const byStatus = Object.fromEntries(statuses.map((status) => [status, 0]));
  let due = 0;

  for (const app of applications) {
    byStatus[app.status] = (byStatus[app.status] || 0) + 1;
    if (isFollowUpDue(app)) {
      due += 1;
    }
  }

  return {
    total: applications.length,
    due,
    active: applications.filter((app) => !isTerminalStatus(app)).length,
    byStatus
  };
}

export function isFollowUpDue(app, dateValue = todayString()) {
  return Boolean(
    app.followUpDate &&
    app.followUpDate <= dateValue &&
    !isTerminalStatus(app)
  );
}

export function isTerminalStatus(app) {
  return TERMINAL_STATUSES.includes(app.status);
}

export function normalizeUrl(value) {
  const raw = cleanText(value);
  if (!raw) {
    return "";
  }

  const withProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(raw)
    ? raw
    : `https://${raw}`;

  try {
    const url = new URL(withProtocol);
    url.hash = "";
    return url.toString();
  } catch {
    return raw;
  }
}

export function canonicalUrl(value) {
  const normalized = normalizeUrl(value);
  if (!normalized || !isValidUrl(normalized)) {
    return comparableText(normalized).replace(/\/+$/, "");
  }

  const url = new URL(normalized);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || ["ref", "ref_src", "source"].includes(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }
  const search = new URLSearchParams([...url.searchParams.entries()].sort(([left], [right]) =>
    left.localeCompare(right)
  )).toString();
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}${search ? `?${search}` : ""}`.toLowerCase();
}

export function parseTags(value) {
  if (Array.isArray(value)) {
    return uniqueStrings(value.map((tag) => cleanText(tag)));
  }
  return uniqueStrings(
    String(value || "")
      .split(/[,;]+/)
      .map((tag) => cleanText(tag))
      .filter(Boolean)
  );
}

export function serializeTags(tags) {
  return parseTags(tags).join(", ");
}

export function getHostname(value) {
  try {
    return new URL(normalizeUrl(value)).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function inferCompanyFromUrl(value) {
  const host = getHostname(value);
  if (!host) {
    return "";
  }
  const atsCompany = inferKnownAtsCompany(value, host);
  if (atsCompany) {
    return titleCase(atsCompany);
  }
  const ignored = new Set(["jobs", "careers", "apply", "boards", "www"]);
  const parts = host.split(".").filter((part) => part && !ignored.has(part.toLowerCase()));
  return titleCase(parts[0] || host.split(".")[0] || "");
}

export function cleanTabTitle(value) {
  return cleanText(value).replace(/\s+[-|]\s+.*$/, "");
}

export function comparableText(value) {
  return cleanText(value).toLowerCase().replace(/\s+/g, " ");
}

export function cleanText(value, options = {}) {
  const text = String(value ?? "");
  const cleaned = options.multiline
    ? text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
    : text.replace(/\s+/g, " ");
  return cleaned.trim();
}

function normalizeDate(value) {
  const raw = cleanText(value);
  return isDateInputValue(raw) ? raw : "";
}

function asRecord(value) {
  return value && typeof value === "object" ? value : {};
}

function getApplicationFollowUpDate(input, settings, previous, appliedDate) {
  const rawFollowUpDate = cleanText(input.followUpDate);
  if (rawFollowUpDate) {
    return rawFollowUpDate;
  }

  if (previous) {
    return "";
  }

  const defaultBaseDate = isDateInputValue(appliedDate) ? appliedDate : todayString();
  return getDefaultFollowUpDate(settings, defaultBaseDate);
}

function normalizeStatus(status, settings) {
  const normalized = normalizeSettings(settings);
  const value = cleanText(status);
  return value || normalized.defaultStatus;
}

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function createId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `app-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const cleaned = cleanText(value);
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

function clampInteger(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

function parseBoolean(value, fallback) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) {
      return true;
    }
    if (["false", "0", "no", "off"].includes(normalized)) {
      return false;
    }
  }
  return fallback;
}

function titleCase(value) {
  return cleanText(value)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function inferKnownAtsCompany(value, host) {
  let url;
  try {
    url = new URL(normalizeUrl(value));
  } catch {
    return "";
  }

  const segments = url.pathname
    .split("/")
    .map((segment) => cleanText(safeDecode(segment)).replace(/[-_]+/g, " "))
    .filter(Boolean);
  const hostname = host.toLowerCase();

  if (
    hostname.endsWith("greenhouse.io") ||
    hostname === "jobs.lever.co" ||
    hostname === "jobs.ashbyhq.com" ||
    hostname === "apply.workable.com"
  ) {
    return segments[0] || "";
  }

  if (hostname === "www.smartrecruiters.com" || hostname === "smartrecruiters.com") {
    return segments[0] || "";
  }

  return "";
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
