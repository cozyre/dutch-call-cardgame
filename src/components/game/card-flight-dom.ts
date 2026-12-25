import { CARD_SIZES } from "@/components/card/CardBack";
import type { FlightAnchor, FlightRect } from "./card-flight-specs";

/** How long a captured pre-action source stays usable by its event. */
export const FLIGHT_SOURCES_TTL_MS = 2_000;

export interface FlightSources {
  /** Final settled rect of the viewer's focused drawn card. */
  focus: FlightRect | null;
  /** Pre-click rect of the viewer's selected/clicked hand slot. */
  selectedSlot: FlightRect | null;
  selectedIndex: number | null;
  /** When the click-time sources above were captured. */
  at: number;
}

/** A stable mutable ref the board/lab writes and the flight layer reads. */
export interface FlightSourcesRef {
  current: FlightSources | null;
}

export function rectOfElement(element: Element | null): FlightRect | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  // Hidden / zero-area elements (e.g. mobile-hidden opponent fans) count as
  // absent so an anchor can fall back to its seat.
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

export function slotSelector(playerId: string, cardIndex: number): string {
  return `[data-card-player="${playerId}"][data-card-index="${cardIndex}"]`;
}

/** Pre-click snapshot of the viewer's focus card and chosen hand slot. */
export function captureFlightSources(
  youId: string,
  selectedIndex: number | null,
): FlightSources {
  if (typeof document === "undefined") {
    return { focus: null, selectedSlot: null, selectedIndex, at: 0 };
  }
  return {
    focus: rectOfElement(document.querySelector("[data-focus-card]")),
    selectedSlot:
      selectedIndex === null
        ? null
        : rectOfElement(document.querySelector(slotSelector(youId, selectedIndex))),
    selectedIndex,
    at: Date.now(),
  };
}

/**
 * Keeps the layout-measured focus rect while leaving any click-time slot
 * snapshot intact. DrawnCardFocus calls this whenever it (re)measures, so an
 * automatic timeout discard still has a source after the focus stage unmounts.
 */
export function withFocusRect(
  current: FlightSources | null,
  focus: FlightRect,
): FlightSources {
  return {
    focus,
    selectedSlot: current?.selectedSlot ?? null,
    selectedIndex: current?.selectedIndex ?? null,
    at: current?.at ?? 0,
  };
}

function centeredCardFromRect(
  left: number,
  top: number,
  width: number,
  height: number,
): FlightRect {
  const cardWidth = CARD_SIZES.M.width;
  const cardHeight = CARD_SIZES.M.height;
  return {
    x: left + width / 2 - cardWidth / 2,
    y: top + height / 2 - cardHeight / 2,
    width: cardWidth,
    height: cardHeight,
  };
}

/** Card-sized rect centred on an arbitrary element (seat panels, stacks). */
export function centeredCardRect(
  element: Element | null,
  size: { width: number; height: number } = CARD_SIZES.M,
): FlightRect | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: rect.left + rect.width / 2 - size.width / 2,
    y: rect.top + rect.height / 2 - size.height / 2,
    width: size.width,
    height: size.height,
  };
}

/**
 * The union of an opponent's visible card slots, centred on a card-sized
 * rect. The desktop seat panel is much wider than the card fan, so landing a
 * draw on the panel centre (or starting a discard from it) looked detached
 * from the opponent's cards. Returns null on mobile, where opponent cards
 * have no DOM slots outside the queen-swap picker.
 */
function opponentFanRect(playerId: string): FlightRect | null {
  if (typeof document === "undefined") return null;
  const slots = document.querySelectorAll(
    `[data-card-player="${playerId}"][data-card-index]`,
  );
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const slot of slots) {
    const rect = slot.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (!Number.isFinite(left) || right <= left || bottom <= top) return null;
  return centeredCardFromRect(left, top, right - left, bottom - top);
}

function ownHandRect(): FlightRect | null {
  if (typeof document === "undefined") return null;
  return centeredCardRect(
    document.querySelector("[data-own-hand]") ??
      document.querySelector("[data-own-hand-section]"),
  );
}

/**
 * The awaiting penalty destination rendered by the deferred-hand probe in
 * `PlayerGrid`. Probe slots are invisible layout mirrors: the lowest
 * `data-card-landing-index` belongs to the oldest still-flying penalty, so
 * queued penalties resolve to their own future slot in order.
 */
function landingProbeRect(playerId: string): FlightRect | null {
  if (typeof document === "undefined") return null;
  const probes = document.querySelectorAll(
    `[data-card-landing-player="${playerId}"][data-card-landing-index]`,
  );
  let best: { index: number; rect: FlightRect } | null = null;
  for (const probe of probes) {
    const index = Number(probe.getAttribute("data-card-landing-index"));
    if (!Number.isFinite(index)) continue;
    const rect = rectOfElement(probe);
    if (!rect) continue;
    if (!best || index < best.index) best = { index, rect };
  }
  return best?.rect ?? null;
}

/**
 * The newest (highest-index) rendered slot of a player's grid. A penalty
 * card is appended to the grid, so when the hand/fan defers the appended card
 * an invisible landing probe marks its future slot; otherwise this is the
 * newest rendered slot (opponent mobile fans have no slot DOM and fall back
 * to the seat/own-hand rect).
 */
function newestSlotRect(playerId: string, youId: string): FlightRect | null {
  if (typeof document === "undefined") return null;
  const probe = landingProbeRect(playerId);
  if (probe) return probe;
  const slots = document.querySelectorAll(
    `[data-card-player="${playerId}"][data-card-index]`,
  );
  let best: { index: number; rect: FlightRect } | null = null;
  for (const slot of slots) {
    const index = Number(slot.getAttribute("data-card-index"));
    if (!Number.isFinite(index)) continue;
    const rect = rectOfElement(slot);
    if (!rect) continue;
    if (!best || index >= best.index) best = { index, rect };
  }
  return best?.rect ?? seatRect(playerId, youId);
}

function seatRect(playerId: string, youId: string): FlightRect | null {
  if (playerId === youId) return ownHandRect();
  if (typeof document === "undefined") return null;
  return (
    opponentFanRect(playerId) ??
    centeredCardRect(
      document.querySelector(`[data-seat-player="${playerId}"]`),
    )
  );
}

function resolveLive(anchor: FlightAnchor, youId: string): FlightRect | null {
  switch (anchor.kind) {
    case "pile":
      return rectOfElement(
        typeof document === "undefined"
          ? null
          : document.querySelector(`[data-pile="${anchor.pile}"]`),
      );
    case "focus":
      return (
        rectOfElement(
          typeof document === "undefined"
            ? null
            : document.querySelector("[data-focus-card]"),
        ) ?? ownHandRect()
      );
    case "seat":
      return seatRect(anchor.playerId, youId);
    case "newSlot":
      return newestSlotRect(anchor.playerId, youId);
    case "slot":
      return (
        rectOfElement(
          typeof document === "undefined"
            ? null
            : document.querySelector(
                slotSelector(anchor.playerId, anchor.cardIndex),
              ),
        ) ?? seatRect(anchor.playerId, youId)
      );
  }
}

export type AnchorRole = "source" | "destination";

function selectedSlotIsFresh(sources: FlightSources | null): sources is FlightSources {
  return (
    sources !== null &&
    sources.selectedSlot !== null &&
    sources.at > 0 &&
    Date.now() - sources.at <= FLIGHT_SOURCES_TTL_MS
  );
}

/**
 * Resolve an anchor to a viewport rect. Click-time snapshots take priority
 * for the viewer's own focus / selected slot (the new view has already
 * removed or replaced them); everything else resolves against the live DOM
 * with the actor's seat / own hand as fallback. Missing pile anchors return
 * null and the flight is dropped.
 */
export function resolveAnchor(
  anchor: FlightAnchor,
  role: AnchorRole,
  youId: string,
  sources: FlightSources | null,
  allowSelectedSlot: boolean,
): FlightRect | null {
  if (anchor.kind === "focus" && anchor.playerId === youId) {
    const captured = sources?.focus ?? null;
    return captured ?? resolveLive(anchor, youId) ?? ownHandRect();
  }
  if (
    allowSelectedSlot &&
    anchor.kind === "slot" &&
    role === "source" &&
    anchor.playerId === youId &&
    selectedSlotIsFresh(sources) &&
    sources.selectedIndex === anchor.cardIndex
  ) {
    return sources.selectedSlot;
  }
  return resolveLive(anchor, youId);
}
