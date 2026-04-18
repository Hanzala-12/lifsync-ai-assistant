const PAKISTAN_TIMEZONE = "Asia/Karachi";

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatDatePK(value: string | Date | null | undefined): string {
  if (!value) {
    return "N/A";
  }

  const date = toDate(value);
  if (Number.isNaN(date.getTime())) {
    return "N/A";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: PAKISTAN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatDateTimePK(value: string | Date | null | undefined): string {
  if (!value) {
    return "N/A";
  }

  const date = toDate(value);
  if (Number.isNaN(date.getTime())) {
    return "N/A";
  }

  const datePart = formatDatePK(date);
  const timePart = new Intl.DateTimeFormat("en-US", {
    timeZone: PAKISTAN_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return `${datePart} ${timePart} PKT`;
}

export function formatPKR(value: number | null | undefined): string {
  const normalized = Number(value || 0);
  if (!Number.isFinite(normalized)) {
    return "Rs 0";
  }

  return `Rs ${Math.round(normalized).toLocaleString("en-IN")}`;
}

export function formatPKRCompact(value: number | null | undefined): string {
  const normalized = Number(value || 0);
  if (!Number.isFinite(normalized)) {
    return "0";
  }
  
  if (Math.abs(normalized) >= 1_000_000_0) {
    return `${(normalized / 1_000_000_0).toLocaleString("en-IN", { maximumFractionDigits: 1 })}Cr`;
  }
  if (Math.abs(normalized) >= 1_00_000) {
    return `${(normalized / 1_00_000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}L`;
  }
  if (Math.abs(normalized) >= 1_000) {
    return `${(normalized / 1_000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}k`;
  }
  
  return normalized.toLocaleString("en-IN");
}

export function formatNumberPK(value: number | null | undefined): string {
  const normalized = Number(value || 0);
  if (!Number.isFinite(normalized)) {
    return "0";
  }
  return normalized.toLocaleString("en-IN");
}

export function formatMonthShortPK(value: string | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: PAKISTAN_TIMEZONE,
    month: "short",
  }).format(date);
}
