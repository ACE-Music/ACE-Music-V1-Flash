// How the page writes times and sizes.
import {language} from "/i18n.js";

const two = (value) => String(value).padStart(2, "0");

/** The whole seconds that have passed, as the player shows them: "01:05". */
export const clock = (seconds) => { const whole = Math.max(0, Math.floor(seconds || 0)); return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`; };

/** A length or a place, to the nearest second or digit after it: "1:05", "1:05.2". */
export const minutes = (seconds, digits = 0) => {
  const near = Number(Math.max(0, seconds).toFixed(digits));
  return `${Math.floor(near / 60)}:${(near % 60).toFixed(digits).padStart(digits ? digits + 3 : 2, "0")}`;
};

/** A size: gigabytes from one up, below it megabytes, whole ones unless `digits` are wanted. */
export function size(bytes, digits = 0) {
  const text = (value, places) => new Intl.NumberFormat(language, {minimumFractionDigits: places, maximumFractionDigits: places}).format(value);
  const amount = bytes >= 1e9 ? `${text(bytes / 1e9, 1)} GB` : `${text(bytes / 1e6, digits)} MB`;
  // Kept in one piece, the number first, within right-to-left text.
  return language === "ar" ? `\u2066${amount}\u2069` : amount;
}
