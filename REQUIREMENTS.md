# Frontend Requirements

## Runtime

- Use Node.js 24.x for local development, CI, and deployment. The repository's `.nvmrc` selects 24.
- `package.json` declares `engines.node` as `^22.12.0 || >=24.0.0`. The range deliberately excludes Node 23 (EOL; CVE-2025-23084), but CI and deployment images should still pin Node 24 explicitly.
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

The local Node 24 setup is defined, but Jenkins/Azure agents and deployment hosts must also be updated to Node 24 by the DevOps team. Verify `node --version`, `npm ci`, the production build, and server startup in each target environment.
