import { DATE_INPUT_PATTERN } from "./constants.js";

export function todayString() {
  return toDateInputValue(new Date());
}

export function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isDateInputValue(value) {
  if (!DATE_INPUT_PATTERN.test(String(value || ""))) {
    return false;
  }

  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function addDays(dateValue, days) {
  const base = isDateInputValue(dateValue) ? fromDateInputValue(dateValue) : new Date();
  base.setDate(base.getDate() + Number(days || 0));
  return toDateInputValue(base);
}

export function compareDateValues(a, b) {
  const left = isDateInputValue(a) ? a : "";
  const right = isDateInputValue(b) ? b : "";
  if (left === right) {
    return 0;
  }
  if (!left) {
    return 1;
  }
  if (!right) {
    return -1;
  }
  return left.localeCompare(right);
}

export function formatDateForDisplay(value) {
  if (!isDateInputValue(value)) {
    return "Not set";
  }
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(new Date(year, month - 1, day));
}

export function daysUntil(dateValue) {
  if (!isDateInputValue(dateValue)) {
    return null;
  }
  const today = fromDateInputValue(todayString()).getTime();
  const target = fromDateInputValue(dateValue).getTime();
  return Math.round((target - today) / 86400000);
}

function fromDateInputValue(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}
