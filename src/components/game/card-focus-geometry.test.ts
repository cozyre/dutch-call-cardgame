import { describe, expect, it } from "vitest";
import {
  FOCUS_CHROME_HEIGHT,
  FOCUS_MAX_WIDTH,
  FOCUS_WIDTH_RATIO,
  focusGeometry,
} from "./card-focus-geometry";

describe("focus geometry (Phase 8)", () => {
  it("uses ~60vw capped at 320 px on a desktop viewport", () => {
    const geo = focusGeometry({
      viewportWidth: 1440,
      viewportHeight: 900,
      bandTop: 64,
      bandBottom: 700,
    });
    expect(geo.width).toBe(FOCUS_MAX_WIDTH);
    expect(geo.height).toBe(Math.round(FOCUS_MAX_WIDTH * (130 / 92)));
    expect(geo.centerX).toBe(720);
    expect(geo.columnWidth).toBe(FOCUS_MAX_WIDTH);
    expect(geo.left).toBe(720 - FOCUS_MAX_WIDTH / 2);
    // Card + chrome centred inside the free band.
    const band = 700 - 64;
    const column = geo.height + FOCUS_CHROME_HEIGHT;
    expect(geo.top).toBe(Math.round(64 + (band - column) / 2));
    expect(geo.cardCenterY).toBe(geo.top + geo.height / 2);
  });

  it("takes 60% of the width on a phone and widens the column for the buttons", () => {
    const geo = focusGeometry({
      viewportWidth: 390,
      viewportHeight: 844,
      bandTop: 64,
      bandBottom: 720,
    });
    expect(geo.width).toBe(Math.round(390 * FOCUS_WIDTH_RATIO));
    expect(geo.height).toBe(Math.round(geo.width * (130 / 92)));
    expect(geo.columnWidth).toBeGreaterThanOrEqual(geo.width);
    expect(geo.left).toBeGreaterThanOrEqual(12);
    expect(geo.left + geo.columnWidth).toBeLessThanOrEqual(390 - 12);
  });

  it("clamps the card height on a short phone so caption, buttons and hand fit", () => {
    const bandTop = 56;
    const bandBottom = 460;
    const geo = focusGeometry({
      viewportWidth: 390,
      viewportHeight: 600,
      bandTop,
      bandBottom,
    });
    expect(geo.height).toBeLessThanOrEqual(bandBottom - bandTop - FOCUS_CHROME_HEIGHT);
    expect(geo.width).toBeLessThan(Math.round(390 * FOCUS_WIDTH_RATIO));
    expect(geo.top).toBeGreaterThanOrEqual(bandTop);
    expect(geo.top + geo.height + FOCUS_CHROME_HEIGHT).toBeLessThanOrEqual(bandBottom);
  });

  it("never positions the card above the band or outside the viewport", () => {
    const geo = focusGeometry({
      viewportWidth: 320,
      viewportHeight: 480,
      bandTop: 500,
      bandBottom: 300,
    });
    expect(geo.width).toBeGreaterThan(0);
    expect(geo.height).toBeGreaterThan(0);
    expect(geo.top).toBeGreaterThanOrEqual(0);
    expect(geo.left).toBeGreaterThanOrEqual(12);
  });
});
