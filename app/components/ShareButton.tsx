"use client";

import { useEffect, useRef, useState } from "react";
import { shareUrl } from "../lib/share";

/**
 * Copies a link to the current chart view. If the clipboard is unavailable (insecure
 * context, permission denied), shows the link in a field the user can copy from.
 */
export default function ShareButton({ query }: { query: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const [url, setUrl] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status !== "copied") return;
    const t = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    if (status === "manual") inputRef.current?.select();
  }, [status]);

  // A view change makes a shown link stale.
  useEffect(() => setStatus((s) => (s === "manual" ? "idle" : s)), [query]);

  async function share() {
    const link = shareUrl(query);
    setUrl(link);
    try {
      await navigator.clipboard.writeText(link);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }

  return (
    <span className="share">
      <button className="chip share-button" onClick={share}
        title="Copy a link that opens this exact chart view">
        {status === "copied" ? "Link copied ✓" : "Share this view"}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {status === "copied" ? "Link copied to clipboard" : ""}
      </span>
      {status === "manual" && (
        <span className="share-popover">
          <label>
            <span className="muted">Copy this link</span>
            <input ref={inputRef} readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <button className="chip" onClick={() => setStatus("idle")} aria-label="Close">×</button>
        </span>
      )}
    </span>
  );
}
