export const STORAGE_KEYS = Object.freeze({
  APPLICATIONS: "jat.applications",
  SETTINGS: "jat.settings",
  REMINDER_LOG: "jat.reminderLog"
});

export const DEFAULT_STATUSES = Object.freeze([
  "Wishlist",
  "Applied",
  "Interviewing",
  "Offer",
  "Rejected",
  "Archived"
]);

export const DEFAULT_SETTINGS = Object.freeze({
  theme: "system",
  statuses: [...DEFAULT_STATUSES],
  defaultStatus: "Applied",
  defaultReminderDays: 7,
  notificationsEnabled: true
});

export const TERMINAL_STATUSES = Object.freeze(["Rejected", "Archived"]);

export const APP_FIELDS = Object.freeze([
  "id",
  "company",
  "title",
  "url",
  "location",
  "status",
  "appliedDate",
  "followUpDate",
  "notes",
  "tags",
  "source",
  "createdAt",
  "updatedAt"
]);

export const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const REMINDER_ALARM_NAME = "jat.followUpCheck";
export const REMINDER_CHECK_MINUTES = 60;
