// Caps the UI alone enforces (the backend never sees these values).

/** The largest line number a deep link may name; a larger `ccLine` is ignored and a larger `ccEndLine` is clamped to it. */
export const MAX_LINK_LINE = 10_000_000;
/** Selected text past this many characters is cut at a line boundary in a chip, with a marker naming the lines kept. */
export const MAX_CHIP_SELECTION_CHARS = 20_000;
/** How long a `ccBridge.setChip` may take before the page reports that cc did not answer. Longer than cc's own chip request bound (cc's `docs/plugins/runtime.md` → Child API), so cc's reply normally arrives first. */
export const SET_CHIP_TIMEOUT_MS = 15_000;
/** The longest chip title cc accepts: cc's `CHIP_TITLE_MAX` in `src/contextChip.ts` owns it (the cc-gated test pins the two equal). */
export const CC_CHIP_TITLE_MAX = 200;
