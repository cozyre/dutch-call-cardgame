// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { GridLandingProbe } from "./PlayerGrid";
import { resolveAnchor } from "./card-flight-dom";
import type { FlightRect } from "./card-flight-specs";

function mockRect(element: Element, rect: FlightRect): void {
  element.getBoundingClientRect = () =>
    ({
      left: rect.x,
      top: rect.y,
      right: rect.x + rect.width,
      bottom: rect.y + rect.height,
      width: rect.width,
      height: rect.height,
      x: rect.x,
      y: rect.y,
      toJSON: () => rect,
    }) as DOMRect;
}

const probeRect: FlightRect = {
  x: 120,
  y: 340,
  width: 44,
  height: 62,
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("card-flight-dom landing probes", () => {
  it("resolves a penalty newSlot to the oldest probe's future slot", () => {
    document.body.innerHTML = [
      renderToStaticMarkup(
        <GridLandingProbe
          playerId="maya"
          count={8}
          targetCell={7}
          landingIndex={7}
          size="S"
          columns={7}
          gap={6}
        />,
      ),
      renderToStaticMarkup(
        <GridLandingProbe
          playerId="maya"
          count={7}
          targetCell={6}
          landingIndex={6}
          size="S"
          columns={7}
          gap={6}
        />,
      ),
    ].join("");

    const older = document.querySelector(
      '[data-card-landing-player="maya"][data-card-landing-index="6"]',
    );
    const newer = document.querySelector(
      '[data-card-landing-player="maya"][data-card-landing-index="7"]',
    );
    expect(older).not.toBeNull();
    expect(newer).not.toBeNull();
    // The newer probe sits earlier in the DOM and at a different position;
    // the lowest landing index (oldest queued flight) must still win.
    mockRect(newer as Element, { ...probeRect, x: 20 });
    mockRect(older as Element, probeRect);

    // An existing rendered slot must not override the future-slot probe.
    const rendered = document.createElement("div");
    rendered.setAttribute("data-card-player", "maya");
    rendered.setAttribute("data-card-index", "5");
    document.body.appendChild(rendered);
    mockRect(rendered, { ...probeRect, x: 0 });

    expect(
      resolveAnchor(
        { kind: "newSlot", playerId: "maya" },
        "destination",
        "you",
        null,
        false,
      ),
    ).toEqual(probeRect);
  });

  it("marks only the target cell with landing attributes", () => {
    document.body.innerHTML = renderToStaticMarkup(
      <GridLandingProbe
        playerId="you"
        count={3}
        targetCell={2}
        landingIndex={2}
        size="L"
        columns={3}
        gap={12}
      />,
    );
    const targets = document.querySelectorAll("[data-card-landing-player]");
    expect(targets).toHaveLength(1);
    expect(targets[0]?.getAttribute("data-card-landing-player")).toBe("you");
    expect(targets[0]?.getAttribute("data-card-landing-index")).toBe("2");
  });

  it("falls back to the highest rendered slot when no probe exists", () => {
    document.body.innerHTML = "";
    for (const index of [1, 5, 3]) {
      const slot = document.createElement("div");
      slot.setAttribute("data-card-player", "jo");
      slot.setAttribute("data-card-index", String(index));
      document.body.appendChild(slot);
      mockRect(slot, { x: index * 10, y: 0, width: 44, height: 62 });
    }
    expect(
      resolveAnchor(
        { kind: "newSlot", playerId: "jo" },
        "destination",
        "you",
        null,
        false,
      ),
    ).toEqual({ x: 50, y: 0, width: 44, height: 62 });
  });
});
