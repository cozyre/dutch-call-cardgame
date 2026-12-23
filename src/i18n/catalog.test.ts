import { describe, expect, it } from "vitest";
import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import en from "../../messages/en.json";
import id from "../../messages/id.json";
import zh from "../../messages/zh.json";
import { LOCALES, htmlLang, localeCookie, type AppLocale } from "./config";

const CATALOGS: Record<AppLocale, unknown> = { en, id, zh };

function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (!value || typeof value !== "object") {
    throw new Error(`catalog value at ${prefix} is not a string/object`);
  }
  return Object.entries(value as Record<string, unknown>).reduce<
    Record<string, string>
  >((out, [key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return Object.assign(out, flatten(child, path));
  }, {});
}

const flat: Record<AppLocale, Record<string, string>> = {
  en: flatten(en),
  id: flatten(id),
  zh: flatten(zh),
};

interface IcuShape {
  args: Set<string>;
  tags: Set<string>;
}

function collect(node: unknown, shape: IcuShape): void {
  if (Array.isArray(node)) {
    for (const child of node) collect(child, shape);
    return;
  }
  if (!node || typeof node !== "object") return;
  const element = node as {
    type: number;
    value?: string;
    options?: Record<string, unknown>;
    children?: unknown;
  };
  if (element.type === TYPE.argument) {
    if (element.value) shape.args.add(element.value);
  } else if (element.type === TYPE.tag) {
    if (element.value) shape.tags.add(element.value);
    collect(element.children, shape);
  } else if (
    element.type === TYPE.plural ||
    element.type === TYPE.select
  ) {
    if (element.value) shape.args.add(element.value);
    for (const child of Object.values(element.options ?? {})) {
      collect(child, shape);
    }
  } else if (element.type === TYPE.number || element.type === TYPE.date || element.type === TYPE.time) {
    if (element.value) shape.args.add(element.value);
  }
}

function shapeOf(message: string, key: string, locale: AppLocale): IcuShape {
  let nodes: unknown;
  try {
    nodes = parse(message, {
      captureLocation: true,
      requiresOtherClause: true,
    });
  } catch (error) {
    throw new Error(`${locale}.${key} is not valid ICU: ${String(error)}`);
  }
  const shape: IcuShape = { args: new Set(), tags: new Set() };
  collect(nodes, shape);
  return shape;
}

describe("message catalogs", () => {
  it("supports the documented locales and maps zh to zh-Hans", () => {
    expect([...LOCALES]).toEqual(["en", "id", "zh"]);
    expect(htmlLang("en")).toBe("en");
    expect(htmlLang("id")).toBe("id");
    expect(htmlLang("zh")).toBe("zh-Hans");
  });

  it("has exactly the same keys in every locale", () => {
    const enKeys = Object.keys(flat.en).sort();
    for (const locale of LOCALES) {
      const keys = Object.keys(flat[locale]).sort();
      expect(keys, `${locale} key parity`).toEqual(enKeys);
    }
  });

  it("has no empty messages", () => {
    for (const locale of LOCALES) {
      for (const [key, message] of Object.entries(flat[locale])) {
        expect(message.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("uses typographic apostrophes so ICU never escapes placeholders or tags", () => {
    for (const locale of LOCALES) {
      for (const [key, message] of Object.entries(flat[locale])) {
        expect(message, `${locale}.${key}`).not.toContain("'");
      }
    }
  });

  it("parses every message as valid ICU (plurals need an other clause)", () => {
    for (const locale of LOCALES) {
      for (const [key, message] of Object.entries(flat[locale])) {
        expect(() => shapeOf(message, key, locale), `${locale}.${key}`).not.toThrow();
      }
    }
  });

  it("keeps the same ICU arguments and rich tags in every locale", () => {
    for (const [key, enMessage] of Object.entries(flat.en)) {
      const expected = shapeOf(enMessage, key, "en");
      for (const locale of ["id", "zh"] as const) {
        const actual = shapeOf(flat[locale][key]!, key, locale);
        expect([...actual.args].sort(), `${locale}.${key} arguments`).toEqual(
          [...expected.args].sort(),
        );
        expect([...actual.tags].sort(), `${locale}.${key} rich tags`).toEqual(
          [...expected.tags].sort(),
        );
      }
    }
  });

  it("writes the year-long Lax locale cookie and Secure on https", () => {
    expect(localeCookie("id")).toBe(
      "locale=id; Path=/; Max-Age=31536000; SameSite=Lax",
    );
    expect(localeCookie("zh", true)).toBe(
      "locale=zh; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
  });
});
