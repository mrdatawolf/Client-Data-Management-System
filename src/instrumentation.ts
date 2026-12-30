/**
 * Next.js startup hook: runs the data-source precheck before the first
 * request is served. The same manifest is available from GET /api/health.
 *
 * Keep Node-only work inside the nodejs guard.
 */

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { validateDataApiConfig } = await import("@/lib/data/api-client");
  try {
    validateDataApiConfig();
  } catch (error) {
    if (process.env.NODE_ENV !== "production") throw error;
    // Next can keep the standalone listener alive after a rejected registration hook.
    console.error("Invalid CDMS service configuration. Check the origin, API URL, credential and authentication settings.");
    process.exit(1);
  }

  const { logAuthConfiguration } = await import("@/lib/auth/orchestrator");
  logAuthConfiguration();

  const { logDataSourceReport } = await import("@/lib/data/startup-report");
  await logDataSourceReport();
}
