# DAST Scope: Backend APIs, Workers and Components

**In scope:** Dashboard, Profiles, Pipelines, Jobs, Chat with CK, Users, Search.
**Out of scope:** Entity Extraction, Classification, Guardrails, Costing (Token Usage), Health Check, RTG, legacy connectors.

This file lists what the IP Safe (ContextCraft) frontend needs from the backend for those modules, taken from the frontend code on this branch. It covers backend V2 only: the frontend calls backend paths with no version prefix (`/profiles/list`, not `/v1/profiles/list`), so the V2 FastAPI must serve them at the root of `EXTERNAL_API_BASE_URL`. The only `/api/v1/...` strings in the code are sample URLs inside `workflow-designer/sampleFlows.ts`. They are not real calls.

The full route list is in **`DAST_API_Inventory.csv`** (311 rows). Filter on the first column, `DAST Scope`:

| DAST Scope | Rows | Meaning |
|---|---|---|
| `Yes` | 240 | In-scope module routes: scan these |
| `Dependency` | 13 | Connections APIs. Not a module in scope, but the Profiles forms (embedding providers, LLM models) and Chat need them running |
| `No` | 58 | Out-of-scope modules: add to the scanner's exclusion list (§6) |

The second column, `Scope Module`, gives the in-scope module of each row.

> Sources: `server/routes.ts`, `server/chatRoutes.ts`, `server/chat/kbClient.ts`, `server/index.ts`, `server/security.ts`, `server/config.ts`, `client/src/services/*`, and the in-scope pages under `client/src/pages`. Worker names come from what the frontend reads (`queue_name`, `listcapability`, `/system/health/workers/detailed`). The V2 backend team must confirm the real deployment names.

---

## 1. How traffic flows (what DAST should target)

```
Browser ──► Express BFF (Node, port 5000/6001)  ──►  FastAPI V2 backend (:8000)  ──►  Celery workers / Airflow / DBs / LLM
            │  /api/*  /evaluation/*  /test-files/*  /profiles/*  /rbac/authorize/*   (BFF handlers, call backend server-side)
            │  /backend/*  → same-origin reverse proxy, prefix stripped, body streamed unchanged
            └  /*        → React SPA (static)
```

* **Point the DAST scanner at the BFF URL only.** Every backend call goes through it. The scanner never needs the backend `:8000` address. To scan the backend directly, scan it as a separate target.
* **Authentication:** `POST /backend/rbac/login` (form-encoded `username`, `password`) sets an HttpOnly session cookie. Every guarded route checks that cookie with backend `GET /rbac/me`, cached for 30 s (`server/security.ts`).
* **CSRF:** state-changing requests need a same-origin `Origin`/`Referer` header plus the header `X-Requested-With: XMLHttpRequest` (`server/csrf.ts`, `shared/csrf.ts`). Add that header to every scanner request, or set `CSRF_HEADER_CHECK=report` in the DAST environment only.
* **Consent gate:** after first login the backend returns `403 {"detail":"consent_required"}` until `POST /backend/rbac/me/consent` is accepted. Accept consent once for each scan user before you record the session.
* **Rate limits:** `/backend/rbac/login` and `/backend/rbac/reset-password` allow 50 requests per 15 min, `/api/chat-with-ck` allows 60 per min, and `/api/*` allows 1000 per min. Whitelist the scanner IP or raise the limits in the DAST environment, otherwise the scan fills up with 429 responses.
* **Public (unauthenticated) routes:** the BFF lets only `GET /api/version` and `GET /api/rbac/consent-notice` through without a session. The BFF does not session-check `/backend/*`: the FastAPI V2 backend enforces auth there, so the login, reset-password and security-question endpoints are public by backend design. Test them as unauthenticated targets.

---

## 2. Backend (FastAPI V2) APIs by in-scope module

`{x}` is a path or query parameter. All paths are relative to `EXTERNAL_API_BASE_URL` unless another base is named. `TEMPLATE_API_BASE_URL` and `EVALUATION_API_BASE_URL` default to the main backend, so a single V2 FastAPI can serve everything below.

### Login / session (prerequisite for every module)

Browser to `/backend/*`, proxied unchanged.

| Method | Backend path | Purpose |
|---|---|---|
| POST | `/rbac/login` | Sign in (form-encoded) and set the session cookie |
| POST | `/rbac/logout` | Sign out |
| GET | `/rbac/me` | Identity; also the BFF session check for every guarded route |
| GET / POST | `/rbac/me/consent` | Read or record consent |
| GET | `/rbac/consent/notice` | Consent text (public, via `/api/rbac/consent-notice`) |
| POST | `/rbac/me/password` | Change own password |
| PUT | `/rbac/me/security-questions` | Save security answers |
| GET | `/rbac/security-questions` | Question list |
| POST | `/rbac/reset-password/question`, `/rbac/reset-password` | Forgot-password flow |

### Dashboard

| BFF route | Backend path |
|---|---|
| `/api/dashboard/metrics/logs/count` | `GET /metrics/logs/count` |
| `/api/dashboard/metrics/vectorize-documents/count` | `GET /metrics/vectorized-documents/count` |
| `/api/dashboard/search-apis/status`, `/search-apis/data` | `GET /search-api/status` |
| `/api/dashboard/metrics/api-bi` | `GET /metrics/api/bi` |
| `/api/dashboard/metrics/documentvectorized` | `GET /metrics/documentvectorized` |
| `/api/search-api/delete/{name}` (delete button on the dashboard) | `DELETE /search-api/delete/{name}` |

The counts are only meaningful when a pipeline has run and a search API exists.

### Profiles

Profiles in scope: Datasets, Import, Parsers, Text Processing, Chunking, Embedding, Export, Profile Evaluation. Entity Extraction and Classification are excluded.

| Area | Backend paths |
|---|---|
| Capabilities (they build every profile form) | `GET /profiles/listcapability?capability_type=Ingest\|Parser\|Textprocessing\|Chunking\|Embedding\|Export`, `GET /profiles/form-schema`, `GET /profiles/create-options`, `GET /profiles/listprovideroptions`, `POST /profiles/validate` |
| Profile CRUD (types `Import`, `Parser`, `Textprocessing`, `Chunking`, `Embedding`, `Export`) | `GET /profiles/list?type=`, `/profiles/exists`, `/profiles/getconfig`, `POST /profiles/add`, `PUT /profiles/update`, `DELETE /profiles/delete?name=&type=` |
| Export options | `GET /export/kinds`, `/export/qdrant/get-collections`, `/kg-export/strategy-catalog` |
| Profile test runs (async, polled) | `POST /parser/runtime-parse` → `GET /parser/runtime_status/{task}`; `POST /textprocessing/runtime-textprocess` → `GET /textprocessing/runtime_status/{task}`; `POST /chunking/runtime-chunk`, `/chunking/runtime-chunk-json` → `GET /chunking/runtime_status/{task}` |
| Datasets | `GET /test-files/listfiles`, `/test-files/listdatasets`, `/test-files/profile/files`, `POST /test-files/upload`, `GET /test-files/{id}/thumbnail`, `/test-files/{id}/content`, `/test-files/view/{id}`, `DELETE /test-files/{id}`, `GET /profiles/loadsamplefile` |
| Profile Evaluation | `/evaluation/datasets/list`, `/evaluation/dataset/create`, `/evaluation/dataset/delete/{id}`, `/evaluation/dataset/files/list`, `/evaluation/dataset/file/upload`, `/evaluation/dataset/file/read/{id}`, `/evaluation/dataset/file/delete/{id}`, `/evaluation/profile/files/list`, `/evaluation/profile/file/data/{id}`, `/evaluation/profile/{parser\|textprocessing\|chunking}/file/output/save` |
| Dependency: Connections | `GET /rbac/embedding/providers`, `/rbac/embedding/providers/{p}/models`, `/rbac/listConnectionProfiles`, `/rbac/connection-profiles/{name}/models`, `/rbac/connectionTypes`, `/rbac/connectionCapabilities` (+ create/update/delete), `POST /rbac/authorize/path` |

### Pipelines (Studio)

| Area | Backend paths |
|---|---|
| Studio (workflow designer) | `/template/node-types`, `/template/sample-flows`, `/template/sample-flow/{n}`, `/template/designs`, `/template/design/{n}` (GET/DELETE), `/template/save-design`, `/template/update-design`, `/template/check-design`, `/template/design-versions`, `/template/validate-graph`, `/template/validate-expressions`, `/template/connection-profiles`, `/profiles/list` (via `TEMPLATE_API_BASE_URL`), `/contracts`, `/contracts/{key}` |
| Templates (legacy designer) | `/template/list`, `/template/save-template`, `/template/check-template`, `/template/update-template`, `/template/delete-template/{n}`, `/template/getconfig`, `/template/versions`, `/template/fetch-name`, `/template/build-pipeline`, `/pipeline/check-name` |
| Build, deploy and run (Airflow DAGs) | `/pipeline/build-pipeline`, `/pipeline/{active\|inactive\|archived}-list`, `/pipeline/deploy-pipeline`, `/pipeline/manual-run-pipeline`, `PATCH /pipeline/pause-pipeline`, `/pipeline/remove-pipeline`, `/process/remove-process`, `/pipeline/{dag}/stages`, `/pipeline/trigger-grants` (+ `/eligible`, `/{user}`), `/ingest/files`, `/ingest/status/{task}` |
| Quick run and step control | `/pipeline/quick-run` (+ `/upload`, `/{id}`, `/refresh`, `/retry`, `/approve`, `/pin`), `/pipeline/quick-runs`, `/pipeline/approve-step`, `/pipeline/execute-step`, `/pipeline/step-status`, `/pipeline/retrigger-step`, `/pipeline/deletejob`, `/pipeline/clearjob` |

When the DAST seed data is built, the pipeline graph should use only Ingest → Parser → Text processing → Chunking → Embedding → Export nodes. Node types come from the backend (`/template/node-types`). If the V2 backend still offers entity-extraction or classification nodes, leave them out of the seed pipeline.

### Jobs (Monitor)

`/jobs/getjobs`, `/jobs/get-archived-jobs`, `/jobs/deletejob`, `/jobs/resume-package`, `/jobs/retrigger-step`, `/jobs/package-events/{dag}/{run}/{pkg}`, `/jobs/document-trace/{dag}/{run}/{folder}`, `/jobs/{job}/package/{pkg}/step/{step}/artifacts`, `.../artifact`, `/jobs/pipeline-runs/{dag}`, `/jobs/pipeline-run-detail/{dag}/{run}`, `/jobs/document-details`, `/jobs/task-details`, `/pipeline/document-details`.

`/jobs/retrigger-entity-step` is on the Monitor page but only acts on an entity-extraction step, so it is marked out of scope.

### Search

Search menu: Administration, Logs, Evaluation.

| Area | Backend paths |
|---|---|
| Administration | `/search-api/list`, `/search-api/status`, `/search-api/exported-pipelines`, `/search-api/form-schema`, `/search-api/pipeline-scope-fields`, `/search-api/validate`, `/search-api/generate`, `/search-api/create`, `/search-api/{name}`, `/search-api/update/{name}`, `/search-api/delete/{name}`, `/search-api/{name}/export`, `/search-api/{name}/document-security`, `/search-api/pipeline-document-security`, `/search-api/consumer-grants` (+ `/eligible`, `/{user}`), `/search-api/retrievefile` |
| Test and run a search | **Runtime endpoint** `POST /api/{search_api_name}/search` (via BFF `/api/test-api/call`) |
| Logs | `/search-api/logs`, `/search-api/evaluationmetrics`, `/search-api/evaluationmetrics-new` |
| Evaluation (`EVALUATION_API_BASE_URL`) | `/search-api/evaluation/runs`, `/run/{id}` (+ `/summary`, `/queries`, `/resume`), `/run/upload`, `/compare` |

Search module notes (checked page by page): Administration (`/api/manage-new`, `/api/manage-new/create`), Logs (`/api-logs`), Evaluation (`/evaluation-metrics-new`), and the hidden or unlinked pages `/api`, `/redesign-api`, `/create-api`, `/test-api` and `/evaluation-metrics`, plus `components/search-form` and `services/searchApiService.ts`:

1. **The runtime search endpoints are generated per search API.** They are not fixed routes. When a search API is created (`/search-api/create`), the backend publishes it, and `GET /search-api/status` returns its `endpoints[]` list. The UI picks the endpoint ending in `/search`, falling back to `/api/{search_api_name}/search`. The backend V2 must serve these endpoints, so **DAST can only test search after at least one search API has been created and is active.**
   * From the UI (the Test API panel), the browser sends `POST /api/test-api/call {endpoint, payload}`. The server sends `POST {EXTERNAL_API_BASE_URL}{endpoint}` with the session cookie, and refuses any `endpoint` that is not a path on the backend host (SSRF guard). DAST should fuzz `endpoint` here.
   * From Chat with CK, the server calls `POST /rbac/token` (role username and password) and then `POST /api/{search_api_name}/search` with `Authorization: Bearer`.
   * `/search-api/status` also returns `/docs`, `/openapi.json` and `/redoc` entries for each generated API (the UI filters them out). The server does not expose them, but they are reachable on the backend host. Include them if the backend is scanned directly.
2. **`/create-api` (old page, not in the side menu) calls `POST /backend/search-api/generate` directly** through the `/backend` proxy, bypassing the server route `/api/search-api/generate`. It reaches the same backend endpoint, but the server's checks on that route are skipped. Test both paths.
3. The main authorization targets are search API config, editing, export, document security and consumer grants: test whether a non-admin user can read or edit another user's search API (IDOR).
4. **Search depends on:** a pipeline that was deployed and run, with an Export step to Qdrant (`/search-api/exported-pipelines` lists only those), the embedding worker and model (the query is embedded at search time), and Qdrant.
5. The `/api/financial/search`, `/api/documents/search` and `/api/legal/search` paths in `TestApiPage.tsx` are hardcoded samples on an unlinked page. They are not real APIs.

### Chat with CK

The Chat with CK page (`/chat-with-ck`, menu name "Knowledge Assistant") and Chat Admin (`/chat-with-ck/admin`) use three API families:

| BFF routes | What it calls | Needs |
|---|---|---|
| `/api/chat/mode`, `/me`, `/login`, `/logout`, `/users`, `/search-apis`, `/search`, `/retrievefile`, `/sessions` (+ `/{id}`), `/settings` | Backend `/rbac/me`, `/rbac/users`, `/rbac/token`, `/search-api/status`, `/search-api/{name}`, `/search-api/consumer-grants/eligible`, `/search-api/retrievefile`, runtime `/api/{search_api_name}/search` | **Chat PostgreSQL** (`CHAT_DATABASE_URL`) for sessions and settings, `CHAT_SECRET_KEY` |
| `/api/chat-with-ck/models`, `/ollama`, `/ollama/stream`, `/bedrock`, `/bedrock/stream` | **Ollama** `/api/tags`, `/api/generate`, or **AWS Bedrock** InvokeModel / InvokeModelWithResponseStream | At least one LLM: `OLLAMA_URL` or `BEDROCK_AWS_REGION` / `_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY` |
| `/api/chat-admin/*` (users, roles, security-groups, consumer-accounts; admin role only) | Backend `/rbac/me`, `/rbac/users`, `/rbac/token`, `/search-api/status` | Chat PostgreSQL; only shown when `CHAT_ACCESS_MODE=secured` |

Chat answers come from search APIs, so Chat with CK needs the Search module working first. Run the chat DB setup (`scripts/chat-db-setup.mjs`, migrations in `migrations/chat/`) before the scan. Decide whether to scan in `basic` mode (default; Chat Admin is hidden) or `secured` mode (Chat Admin, roles and security groups are active). **`secured` gives more attack surface and is recommended for DAST.** Set `CHAT_PROMPT_ECHO=false` so the built prompt is not echoed back.

### Users (admin)

`GET /rbac/users`, `POST /rbac/users`, `PUT /rbac/users/{id}`, `POST /rbac/users/{id}/reset-password`. The browser calls these directly through `/backend/*`. Test them with the non-admin user as well (they should return 403).

---

## 3. Workers required for the in-scope modules

The frontend never talks to workers directly. It sees them through `listcapability` (one capability per worker queue, keyed by `queue_name`), `/system/health/workers/detailed`, and the async `task_id` / `runtime_status` pattern (Celery). Pipelines run as **Airflow DAGs** (`dag_id`, `run_id`, Airflow metadata delete in `remove-pipeline`).

| # | Worker / service | Needed by | Notes from the frontend code |
|---|---|---|---|
| 1 | **Ingestion** worker (`Ingest`, e.g. `ingestion_worker`) | Import profiles, pipelines (`/ingest/files`) | UI connector types: S3, GCS, Azure Blob, File share, Google Drive, File upload. One working source is enough (file upload or file share). |
| 2 | **Parser** worker (`Parser`) | Parser profiles + test parse, pipelines | Backend currently serves **tesseract, docling, awstextract** (`capabilityMapper.ts`, 2026-10-08). Minimum: **tesseract** (local, free). |
| 3 | **Text processing** worker (`Textprocessing`) | Text-processing profiles + test run, pipelines | |
| 4 | **Chunking** worker (`Chunking`, e.g. `semantic_chunking`) | Chunking profiles + test run, pipelines | |
| 5 | **Embedding** worker (`Embedding`, e.g. `nomic_embed_text_worker`) | Embedding profiles, pipelines, **search queries** | Needs one embedding provider/model reachable through `/rbac/embedding/providers`. |
| 6 | **Export** worker (`Export`) | Export profiles, pipelines (write to Qdrant) | Neo4j / KG export not needed. |
| 7 | **Search runtime** (generated search APIs) | Search, Chat with CK, Dashboard counts | May run inside FastAPI; confirm with the V2 backend team. |
| 8 | **Search evaluation** runner | Search → Evaluation (`run/upload`, `resume`) | Async; confirm with the V2 backend team where it runs. |
| 9 | **Airflow** (scheduler + DAG processor + executor) | Pipelines, Jobs | Without Airflow, all of Pipelines and Jobs fail. |
| 10 | **Celery broker + result backend** | Every `task_id` / `runtime_status` call | Not visible from the frontend (usually Redis or RabbitMQ). Take it from the V2 backend config. |

**Not needed:** the Entity Extraction and Classification workers, the Guardrails service, the RTG service and the costing pipeline.

---

## 4. Backend components checklist

| Component | Required | Config (BFF `.env`) | Used by |
|---|---|---|---|
| Express BFF (this repo), Node 26 LTS | **Yes** | `PORT`, `APP_ENV`, `TRUST_PROXY`, `COOKIE_SECURE=true`, `TLS_CERT_PATH`/`TLS_KEY_PATH` (or TLS at ingress), `CSRF_HEADER_CHECK`, `CORS_ORIGINS` | Everything |
| **FastAPI V2 backend** | **Yes** | `EXTERNAL_API_BASE_URL`, `BACKEND_URL` (empty = same), `TEMPLATE_API_BASE_URL`, `EVALUATION_API_BASE_URL` | All modules |
| Backend PostgreSQL (RBAC, profiles, templates, jobs) | **Yes** | Backend-side | All modules |
| Airflow | **Yes** | Backend-side | Pipelines, Jobs |
| Celery broker + workers 1–6 (§3) | **Yes** | Backend-side | Profiles, Pipelines, Jobs |
| Vector DB: **Qdrant** | **Yes** | Backend-side | Export, Search, Chat, Dashboard |
| Embedding model / provider | **Yes** | Connection profile in the backend | Embedding, Search, Chat |
| **Chat PostgreSQL** | **Yes** (Chat with CK) | `CHAT_DATABASE_URL`, `CHAT_SECRET_KEY` (32-byte base64), `CHAT_ACCESS_MODE` | Chat with CK |
| **LLM: Ollama or AWS Bedrock** | **Yes** (Chat with CK) | `OLLAMA_URL` or `BEDROCK_AWS_REGION` / `_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY`, `CHAT_PROMPT_ECHO=false` | Chat with CK |
| File share (SMB) | Only if file-share import or "retrieve file" is tested | `FILE_SHARE_PATH`, `DATABACKBONE_SHARE_PATH` | Import (file share), `/search-api/retrievefile`, chat source documents |
| BFF app PostgreSQL | No (legacy connectors only) | `DATABASE_URL`; the server starts without it | Out of scope |
| Guardrails, RTG, Neo4j | No | Leave `GUARDRAIL_API_BASE_URL` / `RTG_API_BASE_URL` unset | Out of scope |

---

## 5. Seed data, in dependency order

The modules depend on each other, so create the seed data in this order:

1. Two backend users: **admin** and **non-admin** (Users). Accept consent for both.
2. One dataset file (Profiles → Datasets).
3. One profile each of Import, Parser, Text processing, Chunking, Embedding and Export (Profiles).
4. One pipeline using those profiles, then deploy and run it to completion (Pipelines, Jobs).
5. One search API on that exported pipeline, active (Search), plus one evaluation run (Search → Evaluation).
6. Chat with CK: a chat session against that search API. In `secured` mode, also one role and one security group.

With this data in place, parameterized routes (`{name}`, `{dag_id}`, `{run_id}`, `{task_id}`, `{search_api_name}`) have real IDs for the crawler.

---

## 6. Before you start the DAST run

1. **Base URLs:** set `EXTERNAL_API_BASE_URL`, `TEMPLATE_API_BASE_URL` and `EVALUATION_API_BASE_URL` to the V2 backend. `server/config.ts` falls back to the hardcoded host `http://10.73.88.101:8000` when these are unset, so set all of them explicitly so the scan does not reach that host.
2. Set `ALLOW_UNSUPPORTED_NODE` empty, `AUTH_TRACE=false`, `CHAT_PROMPT_ECHO=false` and `COOKIE_SECURE=true`. Leave `CSRF_HEADER_CHECK=enforce` on (it is one of the controls being tested).
3. **Exclude the out-of-scope routes** (CSV rows with `DAST Scope = No`):
   * `/api/entity-extraction*`, `/api/entity-extraction-profiles/*`, `/api/jobs/external/retrigger-entity-step`
   * `/api/classification*`, `/api/classification-profiles/*`
   * `/api/guardrails/*`, `/api/config/observability`
   * `/api/cost/*`
   * `/api/rtg/*`
   * `/api/system/health*`
   * `/api/connectors*`, `/api/parser-profiles/{id}`, `/api/parser-profiles/clear-all`, `/api/parser-profiles/test`, `POST /api/parser-profiles` (BFF-local legacy)
   * SPA pages `/entity-extraction`, `/classification`, `/guardrails*`, `/costing`, `/rtg`, `/system-settings/health-report`
4. Exclude or sandbox destructive routes if the environment is shared: `DELETE /api/*`, `/api/pipeline/external/remove-pipeline`, `/api/jobs/external/deletejob`, `/api/pipeline/clearjob`, `/api/pipeline/deletejob`.
5. Watch these SSRF-sensitive inputs during the scan: `POST /api/test-api/call` (the `endpoint` field is joined to the backend base URL), `GET /profiles/loadsamplefile` and `/api/search-api/retrievefile` (file-share paths), and the URLs inside connection profiles.
6. LLM cost: the `/api/chat-with-ck/*` routes call Ollama or Bedrock on every request. With Bedrock, set a budget or use Ollama for the scan.
