// The help desk works on Vietnamese calendar days, whatever the browser's or server's time zone.
export const APP_TIME_ZONE = "Asia/Ho_Chi_Minh";
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const hourFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

/** Calendar day in Vietnam as YYYY-MM-DD. */
export const vnDate = (value: string | number | Date) => dateFormat.format(new Date(value));
/** Month in Vietnam as YYYY-MM. */
export const vnMonth = (value: string | number | Date) => vnDate(value).slice(0, 7);
/** Hour of the day in Vietnam, 0 to 23. */
export const vnHour = (value: string | number | Date) => Number(hourFormat.format(new Date(value)));
/** The YYYY-MM-DD day that lies `days` calendar days after `day`. */
export const addDays = (day: string, days: number) => {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
/** The YYYY-MM month that lies `months` months after `month`. */
export const addMonths = (month: string, months: number) => {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year!, index! - 1 + months, 1));
  return date.toISOString().slice(0, 7);
};
