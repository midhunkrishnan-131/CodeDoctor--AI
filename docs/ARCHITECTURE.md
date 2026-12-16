# Architecture

CodeDoctor AI has two browser clients and two HTTP servers. They share one Python runner and one SQLite file. Diagnosis is implemented twice: once in Node for the Vite and Express servers, and once in Python for FastAPI.

Running code and asking for a diagnosis are separate requests. `POST /api/execute` does not call Groq or Gemini and does not write SQLite. `POST /api/diagnose` does not run the snippet again. The client sends the stdout, stderr, exit code, and timing from the execute response it already has.

Route shapes for the FastAPI process are listed in [API.md](API.md). This page describes how a request moves through the processes, and where the two servers differ.

## Browser clients

### React client

`src/main.tsx` mounts `src/App.tsx`. The editor is Monaco. The page calls same-origin paths only:

| Action | Request |
| --- | --- |
| Load the model catalog | `GET /api/models` |
| Load history | `GET /api/history` |
| Run | `POST /api/execute` with `source_code`, `timeout`, and `stdin_input` |
| Diagnose | `POST /api/diagnose` with the problem text, source, last stdout and stderr, mode, optional Groq key, model, exit code, and timing |
| Delete a history row | `DELETE /api/history/{id}` |

There is no `filename` or `files` field on the React execute body. The timeout comes from Settings. The slider in `src/components/SettingsModal.tsx` allows 2 to 15 seconds and starts at 5. The value is stored in `localStorage` under `codedoctor_timeout`. The selected model defaults to `llama-3.3-70b-versatile` (`codedoctor_model`). A Groq key typed into Settings is stored as `codedoctor_groq_api_key` and sent as `api_key`.

`GET /api/models` replaces the model list in the UI. It does not change the selected model. After a diagnosis, the React page parses `diagnosis` again with `parseAiDiagnosis` in `src/utils/markdownParser.ts`. It does not read `extractedCode` from the JSON body. History search in `src/components/HistoryModal.tsx` filters the rows already loaded in the browser, matching `problem_description`, `source_code`, and `ai_diagnosis`. The server has no search query parameter.

`npm run dev` serves this client from Vite on port 3000 (`package.json`: `vite --port=3000 --host=0.0.0.0`). `npm start` serves the built files from `dist/` through Express. `npm run preview` does not mount the API. The plugin below only implements Vite's `configureServer` hook.

### Static client

`html-css-js/` is a standalone HTML, CSS, and JavaScript page. Monaco is loaded from a CDN. `vanilla/` has the same `index.html`, `script.js`, and `style.css`; its README is different. FastAPI mounts `html-css-js/`, not `vanilla/`.

`html-css-js/script.js` picks an API base at load time:

- `localStorage.codedoctor_api_base` of `demo` or `offline` stays in the browser and does not call an API.
- A GitHub Pages host (`*.github.io`) or a `file:` URL does the same, unless that setting is a non-loopback URL, in which case the page uses that URL.
- An empty string in `codedoctor_api_base` means same-origin.
- Any other stored value is used as the base URL.
- With no override, ports `8000`, `3000`, and `5173` use same-origin.
- Other loopback pages call `http://localhost:8000`.
- Any other host stays in the offline demo.

In demo mode, Run uses a small in-page simulation (`simulatePythonExecution`). Diagnose returns a message that a backend is required. It does not call a model from the browser.

When a backend is configured, execute sends `source_code`, `filename` (the active script name), `files` (every buffer in the page), `timeout: 5.0`, and `stdin_input: ""`. Settings writes `codedoctor_timeout` to `localStorage`, and that value is not the timeout on this request. Diagnose sends the problem text, source, last stdout and stderr, `selected_ai_mode` (`complete_answer` or `logic_suggestion`), and `model`. It does not send `api_key`. The initial model id in this page is `openai/gpt-oss-120b`, replaced by the `default` field from `GET /api/models` when that call succeeds.

## Node API: Vite middleware and Express

Both Node entry points call the same functions in `src/server/apiServer.ts`.

`src/server/viteMiddleware.ts` exports `apiPlugin`. `vite.config.ts` registers it next to the React and Tailwind plugins. The plugin handles any URL that starts with `/api/` and returns JSON. An `/api/` path it does not recognize gets `404` and `{ "error": "API route not found" }`. A thrown error becomes `500` with `error` and `details` (the stack).

`server.ts` is the production process (`npm start` runs `tsx server.ts`). It loads the project-root `.env` through `dotenv/config`, listens on `Number(process.env.PORT) || 3000`, and binds `0.0.0.0`. JSON bodies are limited to `10mb`. The six routes in the table below are registered, then `dist/` is served as static files, and `GET *` returns `dist/index.html`. A `GET /api/...` path that is not one of the registered routes therefore falls through to that HTML file. Unknown `POST` paths are not covered by that handler.

The Node routes are:

| Method | Path | Handler |
| --- | --- | --- |
| `GET` | `/api/health` | Static JSON: `status` `"healthy"`, `service` `"CodeDoctor AI Engine"`, `execution_sandbox` `"Active (Python 3.10)"`, `database` `"SQLite (codedoctor.db)"`. The Python version string is fixed text. Nothing in this handler checks the interpreter. |
| `GET` | `/api/models` | Catalog below, `default` `"llama-3.3-70b-versatile"`, plus `has_groq_env` and `has_gemini_env` |
| `POST` | `/api/execute` | `runPythonCode(source_code, timeout, stdin_input)`. A missing, non-numeric, or zero timeout becomes `5.0` (`Number(timeout) || 5.0`). |
| `POST` | `/api/diagnose` | `runDiagnosis(...)`. Omitted mode becomes `complete_answer`. |
| `GET` | `/api/history` | `getDbHistory()` |
| `DELETE` | `/api/history/:id` | `deleteDbRecord(id)` |

There is no `GET /api/history/:id` on this server.

`runPythonCode` spawns `python3` with `backend/execution/runner.py`, working directory `process.cwd()`, and `PYTHONUNBUFFERED=1`. It writes one JSON object to the child's stdin and closes it:

```json
{ "code": "<source>", "timeout": 5.0, "stdin": "" }
```

The runner's stdout is parsed as JSON. `success` becomes `execution_status` `"success"`. `timed_out` becomes `"timeout"`. Anything else becomes `"error"`. If `python3` cannot be spawned, the function resolves (it does not throw) with `exit_code` `-1`, `error_type` `"RunnerError"`, and `syntax_valid` false. If stdout is not JSON, the response stdout is the raw buffer, stderr is the runner's stderr or the parse error when stderr is empty, `syntax_valid` is false, and `execution_status` is `"success"` only when the runner process exit code is 0. Those cases still produce HTTP 200 from Express and from the Vite plugin. HTTP 500 on execute only happens if `runPythonCode` throws, which the current function does not do.

`getDbHistory` and `deleteDbRecord` spawn `python3 backend/database/db.py` with arguments `list` or `delete <id>`. A `list` response that is not JSON becomes `[]`. Delete reads `{ "deleted": <boolean> }`. Express always answers delete with HTTP 200 and `{ "success", "id" }`, including when the row was not there.

The model catalog hardcoded in both `server.ts` and `viteMiddleware.ts` is:

| id | provider |
| --- | --- |
| `llama-3.3-70b-versatile` | Groq |
| `llama-3.1-8b-instant` | Groq |
| `mixtral-8x7b-32768` | Groq |
| `gemini-2.5-flash` | Gemini |

`gemini-2.5-flash` is only a catalog id. The Gemini HTTP call below uses a different model id.

## FastAPI app

`backend/main.py` builds a FastAPI app titled `"CodeDoctor AI Backend API"`, version `1.0.0`. On import it calls `init_db()`, adds CORS (`allow_origins=["*"]`, `allow_credentials=True`, all methods and headers), and includes `backend/routes/api.py` at prefix `/api`. If `html-css-js/` exists, it is mounted at `/vanilla` and `GET /` redirects to `/vanilla/index.html`. Responses under `/vanilla` get `Cache-Control: no-cache, no-store, must-revalidate`. If that directory is missing, `GET /` returns JSON pointing at `/docs` and `/api/health`.

`python3 -m uvicorn backend.main:app` is the command in the README. `run_app.bat` runs `python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload` and opens `http://localhost:8000`. The `if __name__ == "__main__"` block in `backend/main.py` uses the same host, port, and `reload=True`.

`backend/config.py` loads a `.env` file from the repository root when that file exists, then `load_dotenv()` otherwise. `Settings` reads `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`), `GEMINI_API_KEY`, `EXECUTION_TIMEOUT` (default `5.0`), `MAX_OUTPUT_CHARS` (default `50000`), and `DATABASE_PATH` (a path under `backend/database/`). The runner and `db.py` do not read `EXECUTION_TIMEOUT`, `MAX_OUTPUT_CHARS`, or `DATABASE_PATH`. They use their own constants and path, described below. `GROQ_API_KEY`, `GROQ_MODEL`, and `GEMINI_API_KEY` are read by `backend/ai/groq_client.py`.

`backend/routes/api.py` routes:

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/api/health` | `status` `"healthy"`, `service` `"CodeDoctor AI Backend"`, `engine` `"Python Subprocess Sandbox"`, `supported_languages` `["python"]`, `database` `"SQLite"` |
| `GET` | `/api/models` | `AVAILABLE_MODELS` from `groq_client.py`, `default` `"openai/gpt-oss-120b"` (this string is fixed in the route; it is not `Settings.GROQ_MODEL`) |
| `POST` | `/api/execute` | `execution_service.run_code`. `timeout` of `None` or `0` becomes `5.0`. `filename` defaults to `solution.py`. `files` defaults to `{}`. `programming_language` is on the schema and is not passed to the runner. |
| `POST` | `/api/diagnose` | `diagnosis_service.perform_diagnosis`. `GroqClientError` becomes that error's HTTP status and `{ "detail": "<message>" }`. Any other exception becomes `500` and `Diagnosis failed: ...`. |
| `GET` | `/api/history` | `get_all_records(limit=50)` |
| `GET` | `/api/history/{record_id}` | One row, or `404` `"Diagnosis record not found"` |
| `DELETE` | `/api/history/{record_id}` | `{ "success": true, "message": "Record deleted successfully" }`, or `404` if the id was not present |

Request and response fields are the Pydantic models in `backend/schemas/schemas.py`.

The FastAPI catalog in `backend/ai/groq_client.py` is:

| id | provider |
| --- | --- |
| `openai/gpt-oss-120b` | Groq |
| `openai/gpt-oss-20b` | Groq |
| `qwen/qwen3.8-27b` | Groq |
| `gemini-3.8-flash` | Gemini |

## Why two servers are in the tree

The initial commit `32a9c50` (2026-11-11, "Initial commit - CodeDoctor AI") already contains `server.ts`, `src/server/apiServer.ts`, `src/server/viteMiddleware.ts`, `backend/main.py`, the FastAPI routes and services, `html-css-js/`, `vanilla/`, and the React app. Later commits change execution and error handling. None of the commit messages in this history state a reason for having both servers.

What the current code and README do show:

- The React app talks to whatever origin serves it. During development that origin is the Vite plugin. After `npm run build` and `npm start`, it is Express, which also serves `dist/`. Both call `src/server/apiServer.ts`.
- The README calls the FastAPI app optional. It serves the static client from `html-css-js/` at `/vanilla` and exposes the same `/api` prefix from Python. `run_app.bat` starts that process on port 8000. The static page's default API host is that port.
- The shared programs are `backend/execution/runner.py` and `backend/database/db.py`. The Node API reaches them by spawning `python3`. FastAPI imports them. The prompt text and the Groq/Gemini HTTP calls are duplicated: `src/utils/promptBuilder.ts` with `fetch` in `apiServer.ts`, and `backend/ai/prompts.py` with `urllib` in `backend/ai/groq_client.py`.

That is the split the repository records. The history does not say that one server replaced the other.

## Code runner

`backend/execution/runner.py` is the process that runs user Python. FastAPI reaches it through `backend/services/execution_service.py`, which calls `execute_python_code` and maps the result:

- `success` true becomes `execution_status` `"success"`
- `timed_out` true becomes `"timeout"`
- otherwise `"error"`

The Node API does that mapping itself after parsing the runner's JSON. `execution_service.py` is not used on the Node path. The runner's command-line entry, which the Node path does use, reads only `code`, `timeout`, and `stdin` from stdin JSON. It does not pass `filename` or `files` through, so those FastAPI fields have no effect when Express or Vite spawned the runner. `--self-test` runs a short `print` snippet and prints JSON. With no stdin and a terminal attached, the same sample runs.

`execute_python_code` does the following:

1. `compile(code, "<script>", "exec")`. A `SyntaxError` is stored as `syntax_valid: false` and a `syntax_error` object (`type`, `message`, `line`, `offset`, `text`). The function still continues to step 2.
2. `tempfile.mkdtemp(prefix="codedoctor_exec_")`. The main file name is `os.path.basename(filename)` or `solution.py`. Each entry in `files` is written into that directory when its base name is non-empty and different from the main file. The main file is then written with the `code` argument.
3. A child process: `[sys.executable, "-u", script_path]`, cwd the temp directory, stdin/stdout/stderr pipes, text mode. On non-Windows (`os.name != "nt"`), `preexec_fn` sets resource limits. Any failure inside that function is ignored.
   - CPU: `RLIMIT_CPU` soft limit `int(timeout) + 2` seconds, hard limit one second higher. With the default timeout `5.0`, that is 7 and 8. The comment above the call says "8 seconds CPU limit", which matches this hard limit when `int(timeout)` is 5, not a fixed cap for every timeout.
   - Address space: `RLIMIT_AS` of `256 * 1024 * 1024` bytes (the comment calls this a 256MB limit), soft and hard the same.
4. `communicate(input=stdin_input, timeout=timeout)`. `DEFAULT_TIMEOUT_SEC` is `5.0`. On `subprocess.TimeoutExpired` the child is killed, pipes are drained, `timed_out` is set, `exit_code` is `-1`, and stderr gains a line beginning `[CodeDoctor AI]: Execution timed out after {timeout} seconds.`
5. Stdout and stderr longer than `MAX_OUTPUT_CHARS` (`50000`) are cut and a truncation line is appended.
6. `error_type` is set from the outcome: `TimeoutError` on timeout; otherwise, if the exit code is non-zero, the first matching name in stderr among `SyntaxError`/`IndentationError` (reported as `SyntaxError`), `ZeroDivisionError`, `IndexError`, `KeyError`, `RecursionError`, `NameError`, `TypeError`, `AttributeError`, `ValueError`; otherwise `RuntimeError`. A success leaves `error_type` null.
7. The temp directory is removed with `shutil.rmtree` in a `finally` block. An unexpected exception returns `error_type` `"EngineError"`, `exit_code` `-1`, and `success` false instead of raising.

`execution_time_ms` is `time.perf_counter()` elapsed time, multiplied by 1000 and rounded to 2 decimals. It includes the syntax check and process startup, not only the child's CPU time.

## Diagnosis

### Node path (`runDiagnosis`)

Used by Express and the Vite plugin.

1. System prompt from `getSystemPrompt` in `src/utils/promptBuilder.ts`. The mode `logic_suggestion` selects the logic prompt. Every other value, including the default `complete_answer`, selects the complete-answer prompt.
2. User prompt from `buildUserPrompt` in the same file: problem text, source inside a Python fence, exit code, execution time, then stdout and stderr or a "None" line when that stream is empty. `runDiagnosis` does not pass `errorType`, so the optional error-category line in `buildUserPrompt` is not added.
3. Groq key: the request's `api_key` if it is non-empty after trim, otherwise `GROQ_API_KEY`. Model: the request's `model`, otherwise `GROQ_MODEL`, otherwise `llama-3.3-70b-versatile`.
4. If a Groq key is present, `POST https://api.groq.com/openai/v1/chat/completions` with `Authorization: Bearer <key>`, `User-Agent: CodeDoctor-AI/1.0`, `temperature: 0.3`, and `max_tokens: 2500`. The `model` field is the selected id even when that id is `gemini-2.5-flash`. HTTP 401 and 429 throw named errors. Any other non-OK status throws `Groq API Error (<status>)`. There is no second attempt with another model. The `fetch` call in this file does not set a timeout.
5. If no Groq key is present, the code reads `GEMINI_API_KEY`. If that is also empty, it throws an error that tells the caller to set a Groq key. Otherwise it `POST`s to `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent` with the key in the query string, `temperature: 0.3`, and `maxOutputTokens: 2500`. The provider string stored for this branch is `"Gemini (AI Studio Built-in)"` and the model string is `"gemini-3.8-flash"`.
6. `parseAiDiagnosis` splits the reply on Markdown headings (`#` through `###`) outside code fences. Non-empty text before the first heading is titled `"Overview"`. If the reply yields no non-empty section, the list is one section titled `"Diagnosis"`. `extractedCode` is the longest fenced block tagged `python`, `python3`, or `py`. If none of those exist, the first generic fence that contains `def `, `import `, or `return ` is used. In `logic_suggestion` mode `extractedCode` is left unset.
7. The reply is saved by spawning `python3 -c` that imports `save_record` from `backend.database.db` and reads the record JSON from stdin. If that stdout is not a JSON object with an `id`, `historyId` is `""` and the HTTP response is still 200.

The JSON fields from this path are `diagnosis`, `mode`, `model`, `provider`, `extractedCode`, `historyId`, and `sections`.

### FastAPI path (`perform_diagnosis`)

`backend/services/diagnosis_service.py`:

1. If `"logic"` appears in `selected_ai_mode` lowercased, the system prompt is `LOGIC_SUGGESTION_SYSTEM_PROMPT` from `backend/ai/prompts.py`. Otherwise it is `COMPLETE_ANSWER_SYSTEM_PROMPT`. This is a substring test, not an exact match on `logic_suggestion`.
2. `build_user_prompt` in that module builds the same kind of user message (problem, source, exit code, timing, stdout, stderr). The service does not pass `error_type`, so the optional "Detected Error Category" line in that function is not added.
3. `call_groq_api` in `backend/ai/groq_client.py`. The key is the request `api_key`, then `Settings.GROQ_API_KEY`, then `GROQ_API_KEY` in the environment. The model argument defaults to `Settings.GROQ_MODEL` or, if that value is empty, `GROQ_MODEL` or `openai/gpt-oss-120b`. Temperature is `0.3`. `max_tokens` is `2500`.
4. With a Groq key, the client `POST`s the same Groq chat-completions URL using `urllib`, with a browser-like `User-Agent`, and `timeout=30` seconds on the socket. If Groq responds HTTP 404, or HTTP 429 whose message contains `OTPM`, and the model was not already `openai/gpt-oss-20b`, the function calls itself once with model `openai/gpt-oss-20b`. The root README describes that retry as `qwen/qwen3.8-27b`. That id is in `AVAILABLE_MODELS`. `call_groq_api` does not retry against it. [API.md](API.md) names `openai/gpt-oss-20b`, which matches this function. Other HTTP errors become `GroqClientError` with status 401, 429, 400, or the upstream status. A network failure is status 503. An empty `choices` array is status 502.
5. With no Groq key, Gemini is used when `GEMINI_API_KEY` is non-empty and is not the literal `MY_GEMINI_API_KEY`. The request goes to `models/gemini-3.8-flash:generateContent` (the `model` argument of `call_gemini_api` defaults to that id and the diagnosis service does not pass another one), `timeout=30`, `temperature` `0.3`, `maxOutputTokens` `2500`. The provider string is `"Gemini (Fallback)"`. The Node path does not treat `MY_GEMINI_API_KEY` as a placeholder.
6. `parse_diagnosis_response` in `backend/ai/response_handler.py` uses the same heading split and the same fence rules (longest `python` / `python3` / `py` block, otherwise the first generic fence containing `def `, `import `, or `return `). It does not add the Node parser's `"Diagnosis"` fallback section. In a mode whose name contains `"logic"`, `extracted_code` is forced to `None`.
7. `save_record` runs in-process. The returned `id` is `history_id`.

The JSON fields from this path are `diagnosis`, `mode`, `model`, `provider`, `extracted_code`, `history_id`, and `sections` (snake_case for the last two, unlike the Node response).

A Groq key wins over Gemini on both paths, including when the selected catalog entry is a Gemini id. That id is sent to Groq. Gemini runs only when no Groq key is available.

## SQLite history

`backend/database/db.py` stores one file, `codedoctor.db`, in the same directory as that module (`backend/database/codedoctor.db`). `sqlite3.Row` is the row factory. `init_db` runs `CREATE TABLE IF NOT EXISTS` and is called from FastAPI at import and again at the start of each function below.

Table `diagnosis_history`:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `TEXT` primary key | `uuid.uuid4()` string |
| `problem_description` | `TEXT NOT NULL` | |
| `source_code` | `TEXT NOT NULL` | |
| `diagnosis_mode` | `TEXT NOT NULL` | The mode string the client sent |
| `stdout` | `TEXT` default `''` | |
| `stderr` | `TEXT` default `''` | |
| `exit_code` | `INTEGER` default `0` | |
| `execution_time_ms` | `REAL` default `0.0` | |
| `ai_diagnosis` | `TEXT NOT NULL` | The model reply before parsing |
| `model_name` | `TEXT` default `''` | `save_record`'s own default argument is `llama-3.3-70b-versatile`; both diagnosis callers pass the model that answered |
| `provider` | `TEXT` default `'groq'` | Callers pass the provider string from the AI client |
| `created_at` | `TEXT NOT NULL` | `datetime.utcnow().isoformat() + "Z"` |

Index `idx_history_created_at` is on `created_at DESC`. `get_all_records` returns newest first. Its default limit is 50, and the FastAPI list route passes `limit=50`. The Node `list` command calls `get_all_records()` with that default, so both list endpoints return at most 50 rows. There is no offset argument on the HTTP routes.

`db.py` as a script accepts `list`, `delete <id>`, and `test`. The Node server uses the first two. `test` inserts a sample row. That command is not an HTTP route.

Execute results are not inserted. A row is written only after a diagnosis call has a model reply.

## Request flow

```mermaid
sequenceDiagram
    actor Browser
    participant API as Express, Vite, or FastAPI
    participant Runner as runner.py
    participant Child as Python child
    participant AI as Groq or Gemini
    participant DB as SQLite

    Browser->>API: POST /api/execute
    alt Vite middleware or Express
        API->>Runner: spawn python3 runner.py, JSON on stdin
    else FastAPI
        API->>Runner: execution_service.run_code()
    end
    Runner->>Runner: compile syntax check, write codedoctor_exec_* directory
    Runner->>Child: sys.executable -u script.py, resource limits when not Windows
    Child-->>Runner: stdout and stderr, or timeout
    Runner->>Runner: truncate at 50000 characters, delete the temp directory
    Runner-->>API: JSON result
    API-->>Browser: execution_status, stdout, stderr, exit_code, timing

    Browser->>API: POST /api/diagnose with the previous run's output
    alt Vite middleware or Express
        API->>API: promptBuilder.ts prompts
        alt request api_key or GROQ_API_KEY
            API->>AI: Groq chat completions
        else GEMINI_API_KEY
            API->>AI: Gemini generateContent, model gemini-3.8-flash
        end
        AI-->>API: reply text
        API->>DB: spawn python3, save_record()
    else FastAPI
        API->>API: diagnosis_service.perform_diagnosis
        alt request api_key or GROQ_API_KEY
            API->>AI: call_groq_api, one retry as openai/gpt-oss-20b on 404 or OTPM 429
        else GEMINI_API_KEY other than MY_GEMINI_API_KEY
            API->>AI: call_gemini_api, model gemini-3.8-flash
        end
        AI-->>API: reply text
        API->>DB: save_record() in process
    end
    DB-->>API: new UUID
    API-->>Browser: diagnosis, model, provider, history id
```

History list and delete stay on the API and SQLite. They do not call the runner or a model. The React and static pages issue those calls themselves (`GET /api/history`, `DELETE /api/history/{id}`). Only FastAPI also implements `GET /api/history/{id}`.
