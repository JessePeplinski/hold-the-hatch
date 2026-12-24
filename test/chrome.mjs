// Chrome for the browser checks. Pages start as somebody who has already had the overview and first steps, unless you ask for a newcomer.
import { chromium } from "playwright";
export async function launch({ newcomer, ...o } = {}) {
  const b = await chromium.launch({ channel: "chrome", ...o });
  if (newcomer) return b;
  const seen = (c) => c.addInitScript(() => { try { for (const k of ["hatch-toured", "hatch-stepped"]) localStorage.setItem(k, "1"); } catch {} });
  const context = b.newContext.bind(b); b.newContext = async (q) => { const c = await context(q); await seen(c); return c; };
  b.newPage = async (q) => { const c = await b.newContext(q), p = await c.newPage(); p.on("close", () => c.close().catch(() => {})); return p; };
  return b;
}
