# Frontend Requirements

## Runtime

- Use Node.js 26 LTS ("Lithium", latest patch; 26.13.1 on 2026-11-17) for local development, CI, and deployment. The repository's `.nvmrc` selects 26. Node 26 is the Active LTS line and is supported until April 2029.
- The supported range is enforced, not just declared, because npm does not enforce a project's own `engines` field, even with `engine-strict`:
  - `npm ci` / `npm install` fail on an unsupported Node through the `preinstall` hook (`scripts/check-node-version.mjs`).
  - The server refuses to start on one (`server/nodeRuntime.ts`, called first in `server/index.ts`).
  - `ALLOW_UNSUPPORTED_NODE=true` is an emergency override only; it logs a warning and must stay unset.
  - `server/nodeRuntime.test.ts` (part of `npm run test:security`) keeps both checks in line with `engines` and `.nvmrc`.
- `package.json` declares `engines.node` as `^22.12.0 || ^24.0.0 || >=26.0.0`. Node 22 (maintenance, EOL April 2027) and Node 24 (maintenance, EOL April 2028) are still accepted for transition. The range deliberately rejects the end-of-life odd releases Node 23 (CVE-2025-23084) and Node 25.
- Verified 2026-11-17 on Node 26.13.1, 24.22.3 and 22.16.0 with the same `node_modules`: `npm run check` 0 errors, `npm run build` 0 warnings, unit 329/329, chat 45/45, security 22/22, `npm audit` 0, production server smoke test passes. No deprecation warnings. The only native add-ons (`@rollup/*`, `@napi-rs/canvas`) use N-API and do not depend on the Node version. After switching Node, run `npm ci` once.
- `requirements.txt` is the reviewable dependency inventory (every direct package with its resolved version and purpose) for the audit. Regenerate it whenever `package-lock.json` changes.
- `.env.example` lists every server-side environment variable with placeholders only. Secrets come from the environment or the secret store; the code has no hardcoded fallbacks.
- Use npm with the checked-in `package-lock.json`. `package.json` and the lockfile are the authoritative dependency manifests; do not install dependencies with `--force` or `--legacy-peer-deps`.

## Reproducible Setup

From `frontend/`:

```powershell
node --version
npm ci
```

`npm ci` installs the exact dependency tree from `package-lock.json` and fails if the lockfile does not match `package.json`.

## Verification

Run before merging dependency or runtime changes:

```powershell
npm run check
npm run build
npm run test:unit
npm run test:chat
npm audit
```

`npm run check` must finish with 0 errors, and `npm run build` with no warnings. The last 7 baseline errors were cleared on 2026-11-16, so any new error is a regression.

## Database Safety

`drizzle.config.ts` requires `DATABASE_URL`. The migration journal/snapshot has not yet been confirmed against the live database schema (FE-08). Do not run `npm run db:push` or `npm run db:migrate` against a shared database until the database owner confirms the live schema and the migration baseline is reconciled. Use a scratch migrations directory when validating `drizzle-kit generate`.

## Runtime Rollout

The local Node 26 setup is defined, but Jenkins/Azure agents and deployment hosts must also be updated to Node 26 LTS by the DevOps team. Agents still on Node 23 or 25 must be upgraded, because both are end-of-life and rejected by `engines`. Verify `node --version`, `npm ci`, the production build, and server startup in each target environment.
