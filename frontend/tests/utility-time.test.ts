import {describe,it,expect} from "vitest";
import {localDateTime,readingInstant,formatReading} from "../src/engineering/utilities";
describe("utility reading times and display",()=>{
  it("converts Maldives local input independently of the browser timezone",()=>{
    expect(readingInstant("2026-11-29T08:30","Indian/Maldives")).toBe("2026-11-29T03:30:00.000Z");
    expect(localDateTime("2026-11-29T03:30:00.000Z","Indian/Maldives")).toBe("2026-11-29T08:30");
  });
  it("converts local-day filter boundaries and fractional-hour offsets",()=>{
    expect(readingInstant("2026-11-30T00:00","Indian/Maldives")).toBe("2026-11-29T19:00:00.000Z");
    expect(readingInstant("2026-11-29T09:30","Asia/Kolkata")).toBe("2026-11-29T04:00:00.000Z");
  });
  it("rejects impossible dates and local times skipped by daylight saving",()=>{
    expect(()=>readingInstant("2026-02-30T08:30","Indian/Maldives")).toThrow();
    expect(()=>readingInstant("2026-03-08T02:30","America/New_York")).toThrow();
  });
  it("preserves zero and displays decimal readings without false totals",()=>{
    expect(formatReading("0")).toBe("0");expect(formatReading("1000.123")).toBe("1,000.123");expect(formatReading(null)).toBe("—");
  });
});
