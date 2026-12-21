// Is there really no connection? Browsers can say "offline" when they are not (a VPN, a virtual or
// changing network), and a sign-in that believed the flag refused a player whose connection worked.
// So "offline" is only a reason to ASK: one short request to our own server decides.
export const REACH_MS = 2500;

export const canReach = async (
  url: string | null,
  online: boolean = navigator.onLine,
  ask: typeof fetch = fetch,
  timeoutMs = REACH_MS,
): Promise<boolean> => {
  if (online) return true;
  if (!url) return false;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  // Any answer at all, even an error page, proves the connection.
  try { await ask(url, { method: 'GET', cache: 'no-store', signal: stop.signal }); return true; }
  catch { return false; }
  finally { clearTimeout(timer); }
};
