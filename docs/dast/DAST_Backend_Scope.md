# DAST Scope: Backend APIs, Workers and Components

This file lists what the IP Safe (ContextCraft) frontend needs from the backend, taken from the frontend code on this branch. It covers backend V2 only: the frontend calls backend paths with no version prefix (`/profiles/list`, not `/v1/profiles/list`), so the V2 FastAPI must serve them at the root of `EXTERNAL_API_BASE_URL`. The only `/api/v1/...` strings in the code are sample URLs inside `workflow-designer/sampleFlows.ts`. They are not real calls.

The full route list is in **`DAST_API_Inventory.csv`**: 311 rows, one per BFF route and backend call, each with a tier. Open it in Excel and filter by `Tier` to get a DAST scope.

> Sources: `server/routes.ts`, `server/chatRoutes.ts`, `server/chat/kbClient.ts`, `server/index.ts`, `server/security.ts`, `server/config.ts`, `client/src/services/*`. Worker names come from what the frontend reads (`queue_name`, `listcapability`, `/system/health/workers/detailed`). The V2 backend team must confirm the real deployment names.

---

## 1. How traffic flows (what DAST should target)

```
Browser ──► Express BFF (Node, port 5000/6001)  ──►  FastAPI V2 backend (:8000)  ──►  Celery workers / Airflow / DBs
            │  /api/*  /evaluation/*  /test-files/*  /profiles/*  /rbac/authorize/*   (BFF handlers, call backend server-side)
            │  /backend/*  → same-origin reverse proxy, prefix stripped, body streamed unchanged
            └  /*        → React SPA (static)
```

* **Point the DAST scanner at the BFF URL only.** Every backend call goes through it. The scanner never needs the backend `:8000` address. To scan the backend directly, scan it as a separate target.
* **Authentication:** `POST /backend/rbac/login` (form-encoded `username`, `password`) sets an HttpOnly session cookie. Every guarded route checks that cookie with backend `GET /rbac/me`, cached for 30 s (`server/security.ts`).
* **CSRF:** state-changing requests need a same-origin `Origin`/`Referer` header plus the header `X-Requested-With: XMLHttpRequest` (`server/csrf.ts`, `shared/csrf.ts`). Add that header to every scanner request, or set `CSRF_HEADER_CHECK=report` in the DAST environment only.
* **Consent gate:** after first login the backend returns `403 {"detail":"consent_required"}` until `POST /backend/rbac/me/consent` is accepted. Accept consent once for the scan user before you record the session.
* **Rate limits:** `/backend/rbac/login` and `/backend/rbac/reset-password` allow 50 requests per 15 min, `/api/chat-with-ck` allows 60 per min, and `/api/*` allows 1000 per min. Whitelist the scanner IP or raise the limits in the DAST environment, otherwise the scan fills up with 429 responses.
* **Public (unauthenticated) routes:** the BFF lets only `GET /api/version` and `GET /api/rbac/consent-notice` through without a session. The BFF does not session-check `/backend/*`: the FastAPI V2 backend enforces auth there, so the login, reset-password and security-question endpoints are public by backend design. Test them as unauthenticated targets.

---

## 2. Minimal-run tiers

| Tier | What works | Backend needed | CSV rows |
|---|---|---|---|
| **T0 Boot + Login** | Server starts, login, logout, consent, change password, forgot password | FastAPI `/rbac/*` + backend PostgreSQL | 12 |
| **T1 Core pages** | Dashboard, Health Check, Datasets, Import / Parser / Text Processing / Chunking / Embedding / Entity Extraction / Classification / Export profile CRUD, Connections, Users | T0 + profile, capability, test-file, metrics and health endpoints + workers **registered** (`listcapability` is built from them) | 106 |
| **T2 Core flow** | Profile test runs, Profile Evaluation, Studio (workflow designer), Monitor (jobs), Pipelines deploy/run, Search API create/test/logs | T1 + Airflow + **running** Celery workers + vector DB | 123 |
| **T3 Optional modules** | Knowledge Assistant chat, Chat with CK (Ollama/Bedrock), Guardrails, Costing, Search API Evaluation, RTG, BFF-local connectors | Each needs its own service (see §4) | 66 |

**Minimum for a useful DAST run: T0 + T1 + T2.** That covers every menu item in the **Profiles**, **Pipelines** and **Search** groups. Add T3 modules only for the modules in DAST scope. A T3 module whose backend is missing returns 503/502 rather than crashing, but the scanner will report those responses as errors.

---

## 3. Backend (FastAPI V2) API list by tier

`{x}` is a path or query parameter. All paths are relative to `EXTERNAL_API_BASE_URL` unless another base is named. `TEMPLATE_API_BASE_URL`, `EVALUATION_API_BASE_URL`, `GUARDRAIL_API_BASE_URL` and `RTG_API_BASE_URL` all default to the main backend, so a single V2 FastAPI can serve everything.

### T0: Boot and login (browser to `/backend/*`, proxied unchanged)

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

### T1: Core pages

| Area | Backend paths |
|---|---|
| Users (admin) | `GET/POST /rbac/users`, `PUT /rbac/users/{id}`, `POST /rbac/users/{id}/reset-password` |
| Health Check | `GET /system/health`, `GET /system/health/workers/detailed` |
| Dashboard | `GET /metrics/logs/count`, `/metrics/vectorized-documents/count`, `/metrics/api/bi`, `/metrics/documentvectorized`, `/search-api/status` |
| Capabilities (they drive every profile form) | `GET /profiles/listcapability?capability_type=Ingest\|Parser\|Textprocessing\|Chunking\|Embedding\|Export\|entity_extraction`, `GET /profiles/form-schema`, `GET /profiles/create-options`, `GET /profiles/listprovideroptions`, `POST /profiles/validate` |
| Profile CRUD (all 8 types) | `GET /profiles/list?type=`, `/profiles/exists`, `/profiles/getconfig`, `POST /profiles/add`, `PUT /profiles/update`, `DELETE /profiles/delete?name=&type=` |
| Strategy catalogs | `GET /entity-extraction/strategy-catalog`, `/classification/strategy-catalog`, `/kg-export/strategy-catalog`, `/export/kinds`, `/export/qdrant/get-collections` |
| Connections / providers | `GET /rbac/listConnectionProfiles`, `POST /rbac/createConnectionProfile`, `PUT /rbac/updateConnectionProfile`, `DELETE /rbac/deleteConnectionProfile`, `GET /rbac/connectionTypes`, `/rbac/connectionCapabilities`, `/rbac/connection-profiles/{name}/models`, `/rbac/embedding/providers`, `/rbac/embedding/providers/{p}/models`, `POST /rbac/authorize/path` |
| Datasets | `GET /test-files/listfiles`, `/test-files/listdatasets`, `/test-files/profile/files`, `POST /test-files/upload`, `GET /test-files/{id}/thumbnail`, `/test-files/{id}/content`, `/test-files/view/{id}`, `DELETE /test-files/{id}`, `GET /profiles/loadsamplefile` |

### T2: Core flow (needs running workers and Airflow)

| Area | Backend paths |
|---|---|
| Profile test runs (async, polled) | `POST /parser/runtime-parse` → `GET /parser/runtime_status/{task}`; `POST /textprocessing/runtime-textprocess` → `GET /textprocessing/runtime_status/{task}`; `POST /chunking/runtime-chunk`, `/chunking/runtime-chunk-json` → `GET /chunking/runtime_status/{task}`; `POST /entity-extraction/runtime-extract` → `GET /entity-extraction/runtime_status/{task}`; `POST /classification/runtime-classify` → `GET /classification/runtime_status/{task}` |
| Profile Evaluation | `/evaluation/datasets/list`, `/evaluation/dataset/create`, `/evaluation/dataset/delete/{id}`, `/evaluation/dataset/files/list`, `/evaluation/dataset/file/upload`, `/evaluation/dataset/file/read/{id}`, `/evaluation/dataset/file/delete/{id}`, `/evaluation/profile/files/list`, `/evaluation/profile/file/data/{id}`, `/evaluation/profile/{parser\|textprocessing\|chunking}/file/output/save` |
| Studio (workflow designer) | `/template/node-types`, `/template/sample-flows`, `/template/sample-flow/{n}`, `/template/designs`, `/template/design/{n}` (GET/DELETE), `/template/save-design`, `/template/update-design`, `/template/check-design`, `/template/design-versions`, `/template/validate-graph`, `/template/validate-expressions`, `/template/connection-profiles`, `/contracts`, `/contracts/{key}` |
| Templates (legacy designer) | `/template/list`, `/template/save-template`, `/template/check-template`, `/template/update-template`, `/template/delete-template/{n}`, `/template/getconfig`, `/template/versions`, `/template/fetch-name`, `/template/build-pipeline`, `/pipeline/check-name` |
| Pipelines (Airflow DAGs) | `/pipeline/build-pipeline`, `/pipeline/{active\|inactive\|archived}-list`, `/pipeline/deploy-pipeline`, `/pipeline/manual-run-pipeline`, `PATCH /pipeline/pause-pipeline`, `/pipeline/remove-pipeline`, `/process/remove-process`, `/pipeline/{dag}/stages`, `/pipeline/trigger-grants` (+ `/eligible`, `/{user}`), `/pipeline/quick-run` (+ `/upload`, `/{id}`, `/refresh`, `/retry`, `/approve`, `/pin`), `/pipeline/quick-runs`, `/pipeline/approve-step`, `/pipeline/execute-step`, `/pipeline/step-status`, `/pipeline/retrigger-step`, `/pipeline/deletejob`, `/pipeline/clearjob`, `/pipeline/document-details`, `/ingest/files`, `/ingest/status/{task}` |
| Monitor (jobs) | `/jobs/getjobs`, `/jobs/get-archived-jobs`, `/jobs/deletejob`, `/jobs/resume-package`, `/jobs/retrigger-step`, `/jobs/retrigger-entity-step`, `/jobs/package-events/{dag}/{run}/{pkg}`, `/jobs/document-trace/{dag}/{run}/{folder}`, `/jobs/{job}/package/{pkg}/step/{step}/artifacts`, `.../artifact`, `/jobs/pipeline-runs/{dag}`, `/jobs/pipeline-run-detail/{dag}/{run}`, `/jobs/document-details`, `/jobs/task-details` |
| Search APIs | `/search-api/list`, `/search-api/status`, `/search-api/exported-pipelines`, `/search-api/form-schema`, `/search-api/pipeline-scope-fields`, `/search-api/validate`, `/search-api/generate`, `/search-api/create`, `/search-api/{name}`, `/search-api/update/{name}`, `/search-api/delete/{name}`, `/search-api/{name}/export`, `/search-api/{name}/document-security`, `/search-api/pipeline-document-security`, `/search-api/retrievefile`, `/search-api/logs`, `/search-api/evaluationmetrics`, `/search-api/evaluationmetrics-new`, `/search-api/consumer-grants` (+ `/eligible`, `/{user}`), **runtime search endpoints** `/api/{search_api_name}/search` (via `/api/test-api/call`) |

### Search module in detail (checked page by page)

Pages checked: Search API Administration (`/api/manage-new`, `/api/manage-new/create`), Logs (`/api-logs`), Evaluation (`/evaluation-metrics-new`), and the hidden or unlinked pages `/api`, `/redesign-api`, `/create-api`, `/test-api` and `/evaluation-metrics`, plus `components/search-form` and `services/searchApiService.ts`. Every browser call goes through a server route listed in the CSV, with these points to note:

1. **The runtime search endpoints are generated per search API.** They are not fixed routes. When a search API is created (`/search-api/create`), the backend publishes it, and `GET /search-api/status` returns its `endpoints[]` list. The UI picks the endpoint ending in `/search`, falling back to `/api/{search_api_name}/search`. The backend V2 must serve these endpoints, so **DAST can only test search after at least one search API has been created and is active.**
   * From the UI (the Test API panel), the browser sends `POST /api/test-api/call {endpoint, payload}`. The server sends `POST {EXTERNAL_API_BASE_URL}{endpoint}` with the session cookie, and refuses any `endpoint` that is not a path on the backend host (SSRF guard). DAST should fuzz `endpoint` here.
   * From the Knowledge Assistant, the server calls `POST /rbac/token` (role username and password) and then `POST /api/{search_api_name}/search` with `Authorization: Bearer`.
   * `/search-api/status` also returns `/docs`, `/openapi.json` and `/redoc` entries for each generated API (the UI filters them out). The server does not expose them, but they are reachable on the backend host. Include them if the backend is scanned directly.
2. **`/create-api` (old page, not in the side menu) calls `POST /backend/search-api/generate` directly** through the `/backend` proxy, bypassing the server route `/api/search-api/generate`. It reaches the same backend endpoint, but the server's checks on that route are skipped. Test both paths.
3. Search API config and editing: `GET /search-api/{name}` (view or edit), `POST/PUT /search-api/update/{name}`, `GET /search-api/{name}/export` (download), `GET /search-api/{name}/document-security` and `/search-api/pipeline-document-security` (document-level security), `/search-api/consumer-grants*` (who may call which API). These are the main targets for authorization testing: a non-admin user reading or editing another user's search API (IDOR).
4. **Search depends on:** a pipeline that was deployed and run, with an Export step to Qdrant (`/search-api/exported-pipelines` lists only those), the embedding worker and model (the query is embedded at search time), and Qdrant. If any of these is missing, the create form is empty and search calls fail.
5. The `/api/financial/search`, `/api/documents/search` and `/api/legal/search` paths in `TestApiPage.tsx` are hardcoded samples on an unlinked page. They are not real APIs.

### T3: Optional modules

| Module | Backend / service | Paths |
|---|---|---|
| Knowledge Assistant (`/api/chat/*`, `/api/chat-admin/*`) | FastAPI + **Chat PostgreSQL** (`CHAT_DATABASE_URL`, `CHAT_SECRET_KEY`) | `/rbac/me`, `/rbac/users`, `/rbac/token`, `/search-api/status`, `/search-api/{name}`, `/search-api/consumer-grants/eligible`, `/api/{name}/search` |
| Chat with CK | **Ollama** (`OLLAMA_URL`) and/or **AWS Bedrock** (`BEDROCK_AWS_*`) | Ollama `/api/tags`, `/api/generate`; Bedrock InvokeModel |
| Guardrails | `GUARDRAIL_API_BASE_URL` | `/guardrails/{health,checks,list,getconfig,add,update,delete,test,events,events/facets,checks/registry,checks/sync}`, `/config/observability` |
| Costing (Token Usage) | FastAPI | `/cost/{summary,unit-economics,grouped,breakdown}` |
| Search API Evaluation | `EVALUATION_API_BASE_URL` | `/search-api/evaluation/runs`, `/run/{id}` (+ `/summary`, `/queries`, `/resume`), `/run/upload`, `/compare` |
| RTG (grounding) | `RTG_API_BASE_URL` | `/admin/apps`, `/admin/apps/{id}`, `/admin/traces`, `/admin/session/{app}/chunks`, `/grounding/session/create`, `/grounding/session/{id}/qa` |
| Legacy connectors / local parser profiles | **BFF PostgreSQL only** (`DATABASE_URL`), no backend | `/api/connectors*`, `/api/parser-profiles/{id\|clear-all\|test}` |

---

## 4. Workers required

The frontend never talks to workers directly. It sees them through `listcapability` (one capability per worker queue, keyed by `queue_name`), `/system/health/workers/detailed` (category, worker name, machine, status, tasks waiting), and the async `task_id` / `runtime_status` pattern (Celery). Pipelines run as **Airflow DAGs** (`dag_id`, `run_id`, Airflow metadata delete in `remove-pipeline`).

| # | Worker (capability_type / queue) | Needed for | Minimum for DAST | Notes from the frontend code |
|---|---|---|---|---|
| 1 | **Ingestion** (`Ingest`, e.g. `ingestion_worker`) | Import profiles, `/ingest/files`, pipeline step 1 | **Yes (T1/T2)** | Connector types in the UI: S3, GCS, Azure Blob, File share, Google Drive, File upload. One working source is enough (file upload or file share). |
| 2 | **Parser** (`Parser`) | Parser profiles, `runtime-parse`, pipelines | **Yes** | Backend currently serves **tesseract, docling, awstextract** (`capabilityMapper.ts`, 2026-10-08). `layout_detect`, `table_specialist` and `formula_specialist` are switched off. Minimum: **tesseract** (local, free). |
| 3 | **Text processing** (`Textprocessing`) | Text-processing profiles, `runtime-textprocess` | **Yes** | |
| 4 | **Chunking** (`Chunking`, e.g. `semantic_chunking`) | Chunking profiles, `runtime-chunk` | **Yes** | |
| 5 | **Embedding** (`Embedding`, e.g. `nomic_embed_text_worker`) | Embedding profiles, vectorization | **Yes** | Needs one embedding provider/model reachable through `/rbac/embedding/providers`. |
| 6 | **Export** (`Export`) | Export profiles, writing to the vector store | **Yes** | Qdrant (`/export/qdrant/get-collections`). KG export (Neo4j) is optional. |
| 7 | **Entity extraction** (`entity_extraction`) | Entity-extraction profiles, `runtime-extract`, `retrigger-entity-step` | Yes, if the module is in scope | |
| 8 | **Classification** | Classification profiles, `runtime-classify` | Yes, if the module is in scope | Frontend V1 offers only `metadata_rules`, `keyword_rules` and `zero_shot_llm`. `zero_shot_llm` needs an LLM connection profile. |
| 9 | **Search / evaluation worker** | Search API runtime, evaluation runs (`resume`, async) | T2 (search) / T3 (evaluation) | Search runtime may run inside FastAPI; confirm with the V2 backend team. |
| 10 | **Airflow** scheduler + DAG processor + executor | Deploy, run, pause and remove pipelines; Studio builds; Monitor | **Yes (T2)** | Without Airflow, all of Pipelines and Monitor fail. |
| 11 | **Celery broker + result backend** | Every `task_id` / `runtime_status` call | **Yes (T2)** | Not visible from the frontend (usually Redis or RabbitMQ). Take it from the V2 backend config. |

**Smallest worker set that exercises every T0–T2 page:** Ingestion, Parser (tesseract), Text processing, Chunking, Embedding, Export (Qdrant), plus Airflow and the Celery broker. Add Entity extraction and Classification if those two menus are in DAST scope (they are visible in the Profiles menu, so including them is recommended).

---

## 5. Backend components checklist

| Component | Required | Config (BFF `.env`) | Used by |
|---|---|---|---|
| Express BFF (this repo), Node 26 LTS | **Yes** | `PORT`, `APP_ENV`, `TRUST_PROXY`, `COOKIE_SECURE=true`, `TLS_CERT_PATH`/`TLS_KEY_PATH` (or TLS at ingress), `CSRF_HEADER_CHECK`, `CORS_ORIGINS` | Everything |
| **FastAPI V2 backend** | **Yes** | `EXTERNAL_API_BASE_URL` (+ `BACKEND_URL` for the `/backend` proxy; empty = same) | All tiers |
| Backend PostgreSQL (RBAC, profiles, templates, jobs) | **Yes** | Backend-side config | `/system/health` reports the PostgreSQL check |
| BFF app PostgreSQL | Only for legacy `/api/connectors` and local parser profiles | `DATABASE_URL` (loaded lazily; the server starts without it) | T3 |
| Airflow | **Yes for T2** | Backend-side | Pipelines, Studio, Monitor |
| Celery broker + workers (§4) | **Yes for T1 (registered) / T2 (running)** | Backend-side | Capabilities, test runs, pipelines |
| Vector DB: **Qdrant** | **Yes for T2** | Backend-side | Export, search APIs, dashboard vectorized counts |
| File share (SMB) | If file-share import or "retrieve file" is tested | `FILE_SHARE_PATH`, `DATABACKBONE_SHARE_PATH` | `/search-api/retrievefile`, file-share connector |
| Embedding model / provider | **Yes for T2** | Connection profile in the backend | Embedding worker |
| LLM (for `zero_shot_llm`, Chat with CK) | Optional | `OLLAMA_URL` or `BEDROCK_AWS_REGION`/`_ACCESS_KEY_ID`/`_SECRET_ACCESS_KEY`, `CHAT_PROMPT_ECHO=false` | T3 |
| Chat PostgreSQL | Optional (Knowledge Assistant) | `CHAT_DATABASE_URL`, `CHAT_SECRET_KEY`, `CHAT_ACCESS_MODE` | T3 |
| Guardrails service | Optional | `GUARDRAIL_API_BASE_URL` | T3 |
| RTG service | Optional (not in the side menu) | `RTG_API_BASE_URL` | T3 |
| Neo4j | Optional | Backend-side | KG export |

---

## 6. Before you start the DAST run

1. **Base URLs:** set `EXTERNAL_API_BASE_URL` (and `TEMPLATE_` / `RTG_` base URLs if they differ) to the V2 backend. `server/config.ts` falls back to the hardcoded host `http://10.73.88.101:8000` when these are unset, so set all of them explicitly so the scan does not reach that host.
2. Set `ALLOW_UNSUPPORTED_NODE` empty, `AUTH_TRACE=false`, `CHAT_PROMPT_ECHO=false` and `COOKIE_SECURE=true`. Leave `CSRF_HEADER_CHECK=enforce` on (it is one of the controls being tested).
3. Create two scan users in the backend, **admin** and **non-admin**, and accept consent for both. With two users the scanner can test authorization (IDOR, role bypass); `/rbac/users`, `/api/chat-admin/*` and destructive pipeline routes are admin-only.
4. Seed at least one dataset file, one profile of each type, one deployed pipeline and one search API, so that parameterized routes (`{name}`, `{dag_id}`, `{task_id}`) have real IDs for the crawler.
5. Exclude or sandbox destructive routes if the environment is shared: `DELETE /api/*`, `/api/parser-profiles/clear-all`, `/api/pipeline/external/remove-pipeline`, `/api/jobs/external/deletejob`, `/api/pipeline/clearjob`.
6. Watch these SSRF-sensitive inputs during the scan: `POST /api/test-api/call` (the `endpoint` field is joined to the backend base URL), `GET /profiles/loadsamplefile` and `/api/search-api/retrievefile` (file-share paths), and `/api/rbac/connection-profiles/*` (URLs in connection profiles).
