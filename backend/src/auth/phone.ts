import { z } from "zod";
// Accept Maldives local mobile numbers or their explicit +960/960 form.
export const phoneNumber = z.string().trim().max(20).transform(value => {
  const compact = value.replace(/[\s-]/g, "");
  return /^[79]\d{6}$/.test(compact) ? "+960" + compact : compact.startsWith("960") ? "+" + compact : compact;
}).pipe(z.string().regex(/^\+960[79]\d{6}$/, "Enter a Maldives mobile number"));
