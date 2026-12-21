import { CARD_RATIO } from "@/components/card/card-motion";

/**
 * Focus-stage geometry (Phase 8, Step 1). Pure so it can be unit-tested
 * without a DOM: given the viewport and the band between the header (turn
 * timer) and the hand section, where does the focused drawn card sit and how
 * large is it?
 */

/** The focused card wants ~60% of the viewport width… */
export const FOCUS_WIDTH_RATIO = 0.6;
/** …capped at 320 px on larger screens. */
export const FOCUS_MAX_WIDTH = 320;
/**
 * Vertical space reserved under the card for the name/points caption, the
 * desktop helper line and the Swap/Discard button row (48 px targets).
 */
export const FOCUS_CHROME_HEIGHT = 112;
/** Buttons/caption column is at least this wide when the card is clamped. */
const FOCUS_MIN_COLUMN_WIDTH = 240;
/** Keep the controls off the viewport edges on narrow phones. */
const VIEWPORT_GUTTER = 12;
/** The card never shrinks below this height, even in a tiny band. */
const MIN_CARD_HEIGHT = 120;

export interface FocusGeometryInput {
  viewportWidth: number;
  viewportHeight: number;
  /** Top of the free band (below the header/turn timer), px. */
  bandTop: number;
  /** Bottom of the free band (above the hand section), px. */
  bandBottom: number;
}

export interface FocusGeometry {
  /** Card width in px: ~60vw, capped at 320 and clamped by height. */
  width: number;
  height: number;
  /** Width of the caption + button column (centred on the viewport). */
  columnWidth: number;
  /** Column left edge, px. */
  left: number;
  /** Card top edge, px. */
  top: number;
  centerX: number;
  /** Card centre Y — the measurement point for the draw-pile flight. */
  cardCenterY: number;
}

export function focusGeometry({
  viewportWidth,
  viewportHeight,
  bandTop,
  bandBottom,
}: FocusGeometryInput): FocusGeometry {
  const vw = Math.max(1, viewportWidth);
  const vh = Math.max(1, viewportHeight);
  const top = Math.max(0, Math.min(bandTop, vh - MIN_CARD_HEIGHT));
  const bottom = Math.max(top + MIN_CARD_HEIGHT, Math.min(bandBottom, vh));
  const band = bottom - top;

  const idealWidth = Math.min(vw * FOCUS_WIDTH_RATIO, FOCUS_MAX_WIDTH);
  const maxHeight = Math.max(MIN_CARD_HEIGHT, band - FOCUS_CHROME_HEIGHT);
  let width = Math.round(idealWidth);
  if (width * CARD_RATIO > maxHeight) {
    // Floor so the rounded card height never exceeds the free band.
    width = Math.floor(maxHeight / CARD_RATIO);
  }
  width = Math.max(1, width);
  const height = Math.round(width * CARD_RATIO);

  const columnWidth = Math.min(
    vw - VIEWPORT_GUTTER * 2,
    Math.max(width, FOCUS_MIN_COLUMN_WIDTH),
  );
  const centerX = vw / 2;
  const left = Math.round(centerX - columnWidth / 2);
  const columnHeight = height + FOCUS_CHROME_HEIGHT;
  const cardTop = Math.round(top + Math.max(0, (band - columnHeight) / 2));

  return {
    width,
    height,
    columnWidth,
    left,
    top: cardTop,
    centerX,
    cardCenterY: cardTop + height / 2,
  };
}
