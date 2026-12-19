import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatCount,
  formatDay,
  formatMs,
  formatPercent,
  formatPp,
  formatRange,
  formatUsd,
} from "@/lib/format";

describe("format helpers", () => {
  it("shows a dash for missing values instead of 0 or NaN", () => {
    for (const fn of [formatCount, formatPercent, formatMs, formatUsd, formatChange, formatPp]) {
      expect(fn(null)).toBe("—");
      expect(fn(Number.NaN)).toBe("—");
    }
    expect(formatDay(null)).toBe("—");
  });

  it("compacts counts", () => {
    expect(formatCount(950)).toBe("950");
    expect(formatCount(9_999)).toBe("9,999");
    expect(formatCount(44_817_354)).toBe("44.8M");
    expect(formatCount(588_035)).toBe("588K");
    expect(formatCount(1_000_000)).toBe("1M");
  });

  it("scales percentage precision with magnitude", () => {
    expect(formatPercent(0.0037)).toBe("0.37%");
    expect(formatPercent(0.027)).toBe("2.7%");
    expect(formatPercent(0.25)).toBe("25%");
  });

  it("formats money, latency and signed changes", () => {
    expect(formatUsd(16860.28)).toBe("$16,860");
    expect(formatUsd(0.376)).toBe("$0.38");
    expect(formatMs(1101.6)).toBe("1,102 ms");
    expect(formatChange(3.17)).toBe("+317%");
    expect(formatChange(-0.03)).toBe("−3%");
    expect(formatChange(0)).toBe("±0%");
    expect(formatPp(0.264)).toBe("+0.26pp");
    expect(formatPp(-1.9)).toBe("−1.9pp");
    expect(formatPp(-0.001)).toBe("±0.00pp");
    expect(formatChange(-0.004)).toBe("±0%");
  });

  it("formats days and ranges", () => {
    expect(formatDay("2026-10-21")).toBe("Oct 21");
    expect(formatDay("2026-10-21", true)).toBe("Oct 21, 2026");
    expect(formatRange("2026-10-01", "2026-10-30")).toBe("Oct 1 – Oct 30, 2026");
    expect(formatRange("2025-12-30", "2026-01-02")).toBe("Dec 30, 2025 – Jan 2, 2026");
    expect(formatRange("2026-10-01", "2026-10-01")).toBe("Oct 1, 2026");
  });
});
