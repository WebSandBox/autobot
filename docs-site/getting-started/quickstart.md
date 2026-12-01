# Quickstart

## Requirements

- Node.js 20 or newer for the current API.
- Python 3.10+ for MkDocs.
- Docker only when enabling the isolated command runner.

## Start the API

Create a strong random API token in your hosting environment. Do not commit it.

~~~sh
AGENT_API_TOKEN='use-a-long-random-secret' \
AGENT_ALLOWED_ORIGIN='http://localhost:8080' \
npm start
~~~

Health check:

~~~sh
curl http://localhost:8787/api/health
~~~

All task endpoints require a Bearer token.

## Build documentation

~~~sh
python -m pip install -r requirements-docs.txt
mkdocs serve
~~~

For a strict production artifact build:

~~~sh
mkdocs build --strict
~~~

## Create a task

Send a Markdown document to POST /api/tasks with JSON field markdown. The current preview accepts restricted frontmatter and stores tasks in memory. It does not persist across restarts or invoke an LLM yet.
