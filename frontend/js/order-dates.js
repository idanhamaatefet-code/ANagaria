// Order dates for the kanban board, in the carpenter's local calendar.

/** The server sends UTC, and SQLite drops the offset, so a date without one is read as UTC and not as local time. */
export const orderDate = (iso) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);

const localDay = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

/** from / to: "YYYY-MM-DD" as a date input gives them, both inclusive; empty means open. */
export function inRange(iso, from, to) {
  const day = localDay(orderDate(iso));
  return (!from || day >= from) && (!to || day <= to);
}
