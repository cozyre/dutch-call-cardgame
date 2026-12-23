"use client";

import { useState } from "react";

/**
 * Keeps the text sent to assistive technology stable across a language
 * switch. `identity` describes the semantic state (message key + raw values,
 * toast id, event id). Visible copy can retranslate freely; when identity is
 * unchanged, the live-region string keeps its already-announced wording.
 */
export function useLiveText(identity: string, text: string): string {
  const [entry, setEntry] = useState({ identity, text });
  if (entry.identity !== identity) {
    setEntry({ identity, text });
    return text;
  }
  return entry.text;
}
