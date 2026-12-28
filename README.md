<p align="center">
  <img src="docs/assets/codedoctor-banner.svg" width="920" alt="CodeDoctor AI — run Python, understand errors, fix with AI or learn with hints" />
</p>

<p align="center">
  <a href="https://midhunkrishnan-131.github.io/CodeDoctor--AI/"><img alt="Project website" src="https://img.shields.io/badge/Project%20Website-171d20?style=for-the-badge&logo=github&logoColor=d6f25a" /></a>
  <a href="https://midhunkrishnan-131.github.io/CodeDoctor--AI/app/"><img alt="Try demo workspace" src="https://img.shields.io/badge/Try%20Demo-d6f25a?style=for-the-badge&logo=googlechrome&logoColor=17201a" /></a>
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-18232d?logo=react&logoColor=61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-18232d?logo=typescript&logoColor=3178c6" />
  <img alt="Python" src="https://img.shields.io/badge/Python-18232d?logo=python&logoColor=ffdc52" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-18232d?logo=fastapi&logoColor=00c7b7" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-18232d?logo=sqlite&logoColor=74b9ff" />
  <img alt="Groq and Gemini" src="https://img.shields.io/badge/AI-Groq%20%2B%20Gemini-171d20" />
</p>

# CodeDoctor AI

**Run Python. Understand the bug. Learn how to fix it.**

CodeDoctor AI is a Python coding and debugging workspace that combines a Monaco editor, real execution output, and AI-assisted diagnosis. Instead of only asking a model to guess what went wrong, run your code first and pass the actual output and traceback into the diagnosis.

Choose a complete corrected program when you need a fix, or ask for logic hints when you want to solve the problem yourself.

[Demo workspace](https://midhunkrishnan-131.github.io/CodeDoctor--AI/app/) · [Installation](#installation) · [Architecture](#architecture) · [API reference](docs/API.md)

> [!NOTE]
> The GitHub Pages workspace is a static demo. Its default execution is a browser simulation, not a real Python interpreter. Run a local backend for actual Python execution, AI diagnosis, and persistent history.

## What you can do

| Feature | What it does |
| :--- | :--- |
| **Python workspace** | Monaco editor, syntax highlighting, folding, copy/download, reset and debug helpers. |
| **Real execution** | Run a snippet in a local Python subprocess and capture stdout, stderr, exit status, execution time and syntax errors. |
| **Complete Answer** | Ask the AI for the root cause, corrected Python code, an explanation and suggested test cases. Apply the extracted code in the editor. |
| **Logic Suggestion** | Request hints and guiding questions, rather than a full solution. |
| **Code health** | See passing, syntax error, runtime error or timeout states and basic code warnings. |
| **Practice challenges** | Five deliberately buggy Python exercises spanning boundary errors, recursion, indentation and logic. |
| **Diagnosis history** | Save and restore previous diagnoses, search loaded history or remove records. |
| **AI providers** | Groq chat completions, with a Gemini fallback when no Groq key is configured. |

## How it works

```mermaid
flowchart LR
    A["Monaco editor"] --> B["Execute Python"]
    B --> C["stdout / stderr<br/>exit code / timing"]
    C --> D["Diagnosis request"]
    A --> D
    D --> E{"Choose mode"}
    E --> F["Complete answer<br/>corrected code"]
    E --> G["Logic suggestion<br/>guided hints"]
    F --> H["Review and rerun"]
    G --> H
    D --> I["SQLite history"]
    H --> A
```

Running Python does not call an AI provider. Diagnosis uses the code, problem description and last execution result already captured by the workspace. The AI output is advisory: review any correction and rerun it against your tests.

### Try a real example

Load the division-by-zero challenge, or paste this into the editor:

```python
def average(scores):
    return sum(scores) / len(scores)

print(average([]))
```

Run it to observe `ZeroDivisionError`. Switch to **Logic Suggestion** to investigate the empty-list edge case yourself, or choose **Complete Answer** to request a corrected program with test cases.

## Architecture

```mermaid
flowchart TD
    UI["React + TypeScript / Monaco"] --> N["Vite dev API or Express production"]
    Static["Static HTML / CSS / JS client"] --> P["Optional FastAPI backend"]
    N --> R["Python subprocess runner"]
    P --> R
    N --> AI["Groq / Gemini"]
    P --> AI
    N --> DB[("SQLite")]
    P --> DB
```

| Layer | Technology |
| :--- | :--- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Monaco Editor |
| Node API | Vite middleware and Express |
| Optional Python API | FastAPI and Uvicorn |
| Execution | Python 3 subprocess, temporary workspace, timeout and output capture |
| AI | Groq, Gemini |
| Persistence | SQLite |

See [architecture documentation](docs/ARCHITECTURE.md) for the two client/server implementations and their differences.

## Installation

### Prerequisites

- Node.js 20.19+ or 22.12+ and npm (Node 22 was used in the previous project setup).
- Python 3 available as `python3` for the Node API. On Windows, the FastAPI launcher uses `python`.
- A Groq or Gemini API key is optional for executing code but required for AI diagnosis.

```bash
git clone https://github.com/midhunkrishnan-131/CodeDoctor--AI.git
cd CodeDoctor--AI
npm install
cp .env.example .env
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

### Configure AI

Copy the example environment file and fill in your own values; never commit API keys.

```dotenv
GROQ_API_KEY=
GROQ_MODEL=
GEMINI_API_KEY=
PORT=
DISABLE_HMR=
```

The Groq key provided in the React client's Settings takes priority over the server's `GROQ_API_KEY`. If no Groq key is available, the backend can use `GEMINI_API_KEY`. Model catalogs differ between the Node and Python APIs; inspect `GET /api/models` for the server you are running. The React client stores its selected model, timeout and any entered key in browser local storage.

### Production build

```bash
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000), or the configured `PORT`. For a static Vite build preview use `npm run preview`; it does not include the API.

### Optional FastAPI backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

On Windows activate with `.venv\Scripts\activate`; `run_app.bat` is the included launcher.

- Workspace: [http://localhost:8000](http://localhost:8000) (redirects to `/vanilla/index.html`)
- Interactive API docs: [http://localhost:8000/docs](http://localhost:8000/docs)

## Usage

1. Enter a problem description or load one of the five built-in challenges.
2. Write or edit Python; supply input in the React terminal's stdin field if needed.
3. Run your code with **Ctrl+Enter** / **Cmd+Enter**.
4. Look at the output, choose one of the diagnosis modes, and request a diagnosis.
5. Review the suggestion or apply the generated correction in Complete Answer mode.
6. Rerun and test the program. Use History to revisit previous diagnoses.

## API documentation

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| GET | `/api/health` | Service status |
| GET | `/api/models` | Available AI models |
| POST | `/api/execute` | Execute code |
| POST | `/api/diagnose` | Request a diagnosis |
| GET | `/api/history` | List saved diagnoses |
| DELETE | `/api/history/{id}` | Delete diagnosis |
| GET | `/api/history/{id}` | Fetch one diagnosis (FastAPI only) |

```bash
curl -s -X POST http://localhost:3000/api/execute \
  -H 'Content-Type: application/json' \
  -d '{"source_code":"print(2 + 2)\n","timeout":5,"stdin_input":""}'
```

Full request schemas, response fields and examples: [API reference](docs/API.md).

## Project structure

```text
CodeDoctor--AI/
├── src/                   # React frontend and Node API
│   ├── components/        # Editor, terminal, panels and modals
│   ├── data/              # Built-in Python challenges
│   ├── server/            # Vite middleware, execution and diagnosis
│   └── utils/             # Prompts, parsers, health checks and tests
├── backend/               # Optional FastAPI backend
│   ├── ai/                # AI provider clients and diagnosis prompts
│   ├── execution/         # Python subprocess runner
│   ├── database/          # SQLite history
│   ├── routes/            # REST endpoints
│   └── requirements.txt
├── docs/                  # API, architecture and GitHub Pages demo
├── html-css-js/           # Static frontend for FastAPI
├── vanilla/               # Static client variant
├── server.ts              # Express production entry point
├── .env.example
└── run_app.bat
```

## Testing

```bash
npm run lint
npx tsx --test src/utils/logic.test.ts
python3 backend/execution/runner.py --self-test
```

The Node tests cover diagnosis prompts, prompt assembly, code-health classification and markdown extraction. The Python self-test executes a small snippet and reports JSON.

## Important limitations

- Python is the supported execution language.
- The runner uses a temporary working directory, execution timeout, and CPU/address-space limits on supported Unix-like systems. It is **not a secure sandbox for untrusted code**. Run trusted snippets locally; do not expose the executor publicly without additional isolation and access controls.
- The demo's browser simulation is not a substitute for real Python.
- AI providers receive the source and execution context during diagnosis. Avoid including secrets or sensitive data. Saved diagnoses are kept locally in SQLite, and provider API keys entered into Settings are kept in the browser.
- AI suggestions may be wrong. Verify the output with your own tests.

## Contributing

Issues and pull requests are welcome. Fork the repository, create a branch and run the checks above before opening a PR. Keep API keys, local databases and generated build artifacts out of commits.

## License

No license file is included in this repository. All rights remain with the copyright holder until a license is added.

<p align="center">Built by <a href="https://github.com/midhunkrishnan-131">Midhun Krishnan</a></p>
