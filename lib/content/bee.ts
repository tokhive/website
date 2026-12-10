// Copy for these lists lives in messages/*.json under Bee; the keys fix their order.

/** Feature rows, each beside a screenshot in public/bee/<image>-<locale>.webp. */
export const BEE_FEATURES = [
  { key: "accounts", image: "accounts" },
  { key: "signIn", image: "add" },
  { key: "background", image: "settings" },
] as const;
export const BEE_EXTRAS = ["tray", "notify", "updates", "review"] as const;
export const BEE_TRUST = ["same", "sealed", "signed"] as const;
export const BEE_STEPS = ["download", "link", "share"] as const;
export const BEE_CHOICE = ["app", "cli"] as const;
export const BEE_FAQ = ["close", "windows", "cli", "updates", "free"] as const;

/** Screenshot size in pixels; the window is 1100 × 720 at 1.5×. */
export const BEE_SHOT = { width: 1650, height: 1080 } as const;
