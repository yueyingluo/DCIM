#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm ci --no-audit --no-fund && npm run build)
.venv/bin/python -m backend.store
exec .venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
