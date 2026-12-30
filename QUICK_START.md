# Quick Start Guide

## Prepare a development environment

Use Node.js 24.15+ to match BTClientDataAPI. Run the protected API on the
same loopback network with disposable SQLite fixtures. Use the
[deployment guide](docs/DEVELOPMENT.md#data-api-rollout) to configure the
certificate, developer credential and test write grants. No workbook mount
or shared drive is required.

```sh
npm ci
cp .env.example .env.local
```

Edit `.env.local` before starting CDMS.

- Set `CDMS_ORIGIN` to the exact browser origin, normally
  `http://localhost:6030` locally. Point Electron settings or
  `SERVER_HOST` at the deployed CDMS server, never the private API.
- Set `DATA_API_BASE_URL` to `https://127.0.0.1:7310` or the assigned local
  HTTPS port. Configure CA trust in the process environment before Node starts.
- Supply `DATA_API_TOKEN` only to the CDMS server. Use 64 lowercase hex
  characters from the API owner's dedicated development secret.
- Use the configured CDMS hostname for shared BTAuth sign-in. For a local
  test on localhost, configure a separate test fallback administrator
  and a unique `JWT_SECRET`. Production rejects `DISABLE_AUTH=true`.

```sh
npm run auth:init
npm run dev
```

Sign in at the configured origin and check `/api/health`. Select a client
and verify the dashboard and Phones modal. A missing phone import shows
N/A. To refresh it, follow the [phone import procedure](docs/DEVELOPMENT.md#phone-refresh).

## Troubleshooting

- If the private health endpoint responds but CDMS reports a failure,
  check API certificate trust and the CDMS token digest on the API.
- If reads succeed but writes fail, verify the browser origin and the
  approved method and table grants. Never send a token from a browser.
- If the auth database fails to open, verify `AUTH_DB_PATH`, local file
  permissions and that the SQLite native module matches the Node runtime.

## Test and deploy

Run `npm test`, `npm run lint` and `npm run build`. For source launches
with `start.bat` or `start.sh`, configure a protected root `.env`.
For distribution use the [packaging guide](docs/DEVELOPMENT.md#standalone-packaging).
Verify the protected API and CDMS together before switching production.
