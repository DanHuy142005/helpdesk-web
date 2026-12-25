// The help desk works on Vietnamese calendar days, whatever time zone the server runs in.
export const APP_TIME_ZONE = "Asia/Ho_Chi_Minh";
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** Calendar day in Vietnam as YYYY-MM-DD. */
export const vnDate = (value = new Date()) => dateFormat.format(new Date(value));
