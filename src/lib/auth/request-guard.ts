/** Checks that protect a signed-in session and the server's own configuration. */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * True for reads, and for writes sent by this app's own pages. Browsers set
 * Sec-Fetch-Site on trustworthy origins and Origin on every write; page scripts
 * on another site can forge neither.
 */
export function isTrustedRequest(method: string, headers: Headers): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";

  const origin = headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const originHost = new URL(origin).host;
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0].trim();
  return originHost !== "" && (originHost === headers.get("host") || originHost === forwardedHost);
}

/** Login may be turned off for local development only. */
export function assertAuthEnabledInProduction(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === "production" && env.DISABLE_AUTH === "true") {
    throw new Error("DISABLE_AUTH=true is not allowed in production. Set DISABLE_AUTH=false in .env and restart.");
  }
}

/** Run at startup; stops the server when the configuration is unsafe. */
export function enforceStartupSafety(): void {
  try {
    assertAuthEnabledInProduction();
  } catch (error) {
    console.error(`Refusing to start: ${(error as Error).message}`);
    process.exit(1);
  }
}
