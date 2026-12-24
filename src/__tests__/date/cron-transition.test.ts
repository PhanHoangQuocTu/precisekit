import { nextCronOccurrences, parseCron } from "../../index";

const transitions = {
  UTC: "2026-02-01T00:00Z",
  "America/New_York": "2026-11-01T06:00Z",
  "America/Los_Angeles": "2026-03-08T10:00Z",
  "Europe/London": "2026-10-25T01:00Z",
  "Europe/Berlin": "2026-03-29T01:00Z",
  "Australia/Sydney": "2026-04-04T16:00Z",
  "Australia/Lord_Howe": "2026-04-04T15:00Z",
  "Asia/Ho_Chi_Minh": "2026-10-22T05:10Z",
  "Asia/Kathmandu": "2026-10-22T05:10Z",
  "Pacific/Apia": "2011-12-30T10:00Z",
  "+05:45": "2026-10-22T05:10Z",
};

test.each(Object.entries(transitions))("ordered UTC minute oracle around %s", (timeZone, iso) => {
  const center = Date.parse(iso);
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timeZone === "+05:45" ? "UTC" : timeZone, dateStyle: "short", timeStyle: "short",
  });
  const slots = new Map<string, number[]>();
  const minutes = [];
  for (let i = -300; i <= 300; i++) {
    const time = center + i * 60000;
    const key = format.format(time + (timeZone === "+05:45" ? 345 * 60000 : 0));
    const times = slots.get(key) ?? [];
    times.push(time);
    slots.set(key, times);
    minutes.push({ time, times, minute: Number(key.slice(-2)) });
  }
  for (const step of [1, 2, 5, 15]) {
    const cron = parseCron((step === 1 ? "*" : "*/" + step) + " * * * *");
    for (const fold of ["both", "earlier", "later"] as const) {
      const valid = minutes.filter(({ time, times, minute }) => minute % step === 0 &&
        (fold === "both" || time === times[fold === "earlier" ? 0 : times.length - 1]));
      for (let i = -20; i < 20; i++) {
        const from = center + Math.floor((i + 1) / 3) * 11 * 60000 + (i + 22) % 3 - 1;
        const expected = valid.filter(slot => slot.time > from).slice(0, 4).map(slot => slot.time);
        expect(nextCronOccurrences(cron, 4, { timeZone, from, fold }).map(Number)).toEqual(expected);
      }
    }
  }
}, 30000);
