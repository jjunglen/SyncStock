const { HOUR, localTime } = require("./notifyPace.js");

// How often one shopper can be texted, whatever number of stores they
// follow: one text an hour, 5 a day, and nothing from 9pm to 8am where
// they are. Only items they set an alert for are texted at all
// (services/textAlerts.service.js). What can't go yet waits, and goes out
// in one text when it can.
const TEXTS_PER_DAY = 5;
const QUIET_FROM = 21; // 9pm
const QUIET_TO = 8; // 8am
const WAIT_AT_MOST_MS = 24 * HOUR;

// sent: when they were last texted (dates or times, the last day or more)
const textsCanGo = (sent, now, zone) => {
  const { hour, day } = localTime(now, zone);
  if (hour >= QUIET_FROM || hour < QUIET_TO) return false;
  const times = sent.map((t) => new Date(t).getTime());
  if (times.some((t) => now - t < HOUR)) return false;
  return times.filter((t) => localTime(t, zone).day === day).length < TEXTS_PER_DAY;
};

// +1 is shared: these area codes are Canada and the Caribbean, which cost
// more to text and aren't allowed on our number
const NOT_US = new Set(
  ("204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 460 468 474 506 514 519 537 548 568 579 581 584 587 " +
    "600 604 613 622 633 639 644 647 655 672 677 683 688 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942 " +
    "242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 868 869 876").split(" "),
);
// Numbers that aren't anyone's mobile: toll-free and paid lines
const NOT_MOBILE = new Set("800 822 833 844 855 866 877 880 881 882 883 884 885 886 887 888 889 900".split(" "));

// "(972) 555-0123", "+1 972 555 0123" → "+19725550123". Null when it can't
// be a US mobile number.
const usMobile = (input) => {
  const raw = String(input || "").trim();
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : !raw.startsWith("+") && digits.length === 10 ? digits : null;
  if (!ten || !/^[2-9]\d{2}[2-9]\d{6}$/.test(ten)) return null;
  const area = ten.slice(0, 3);
  return NOT_US.has(area) || NOT_MOBILE.has(area) ? null : `+1${ten}`;
};

module.exports = { TEXTS_PER_DAY, WAIT_AT_MOST_MS, textsCanGo, usMobile };
