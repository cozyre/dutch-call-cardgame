import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Motion contract (AGENTS.md · UI/UX design system):
 * card choreography is Motion (`motion/react` — 3D flip, lift, focus flight,
 * layout slides) wrapped in `<MotionConfig reducedMotion="user">`; everything
 * else is Tailwind-authored — `--animate-*` tokens and their `@keyframes`
 * live inside the single `@theme` block of `globals.css` and are used through
 * `animate-*` / `transition-*` / `motion-reduce:` utilities. No raw
 * `animation:` / `transition:` CSS, no standalone `@keyframes`, no global
 * reduced-motion media query, no inline style animations.
 */

const SRC = fileURLToPath(new URL("..", import.meta.url));
const GLOBALS_CSS = join(SRC, "app", "globals.css");

function listFiles(dir: string, extension: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(extension))
    .map((path) => join(dir, path));
}

/** Content of `globals.css` with the `@theme { ... }` block removed. */
function outsideTheme(css: string): string {
  const start = css.indexOf("@theme");
  if (start === -1) return css;
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") depth -= 1;
    if (depth === 0) return css.slice(0, start) + css.slice(i + 1);
  }
  return css.slice(0, start);
}

describe("motion contract", () => {
  const cssFiles = listFiles(SRC, ".css");
  const tsxFiles = listFiles(SRC, ".tsx");

  it("only declares @keyframes inside the globals.css @theme block", () => {
    for (const file of cssFiles) {
      const css = readFileSync(file, "utf8");
      const rest = file === GLOBALS_CSS ? outsideTheme(css) : css;
      expect(rest, `${file} has @keyframes outside @theme`).not.toMatch(
        /@keyframes\b/,
      );
    }
  });

  it("never writes raw animation/transition declarations in CSS", () => {
    for (const file of cssFiles) {
      const css = readFileSync(file, "utf8");
      const rest = file === GLOBALS_CSS ? outsideTheme(css) : css;
      expect(rest, `${file} has a raw animation declaration`).not.toMatch(
        /(^|[;{}\s])(animation|transition)(-[a-z-]+)?\s*:/,
      );
    }
  });

  it("uses no global prefers-reduced-motion media query", () => {
    for (const file of cssFiles) {
      const css = readFileSync(file, "utf8");
      expect(css, `${file} has a global reduced-motion media query`).not.toMatch(
        /@media[^{]*prefers-reduced-motion/,
      );
    }
  });

  it("never animates or transitions from an inline style object", () => {
    // Motion components legitimately take a `transition` prop (a JS object);
    // only a `style={{ … }}` inline CSS object is forbidden from declaring
    // animation/transition properties. `animationDelay` is allowed for
    // CardFlightLayer's ghost-flight stagger.
    for (const file of tsxFiles) {
      const tsx = readFileSync(file, "utf8");
      for (const match of tsx.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
        expect(
          match[1],
          `${file} sets animation/transition inline`,
        ).not.toMatch(
          /\b(animation|transition)(Name|Duration|Property|TimingFunction)?\s*:/,
        );
      }
    }
  });

  it("pairs every animate-* utility with motion-reduce:animate-none", () => {
    for (const file of tsxFiles) {
      const tsx = readFileSync(file, "utf8");
      const withoutMotionReduce = tsx.replaceAll(
        "motion-reduce:animate-none",
        "",
      );
      if (/\banimate-[a-z]/.test(withoutMotionReduce)) {
        expect(tsx, `${file} animates without motion-reduce:animate-none`).toContain(
          "motion-reduce:animate-none",
        );
      }
    }
  });

  it("pairs every transition-* utility with motion-reduce:transition-none", () => {
    for (const file of tsxFiles) {
      const tsx = readFileSync(file, "utf8");
      const withoutMotionReduce = tsx.replaceAll(
        "motion-reduce:transition-none",
        "",
      );
      if (/\btransition-[a-z[]/.test(withoutMotionReduce)) {
        expect(
          tsx,
          `${file} transitions without motion-reduce:transition-none`,
        ).toContain("motion-reduce:transition-none");
      }
    }
  });
});
