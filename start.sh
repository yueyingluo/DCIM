#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
case "${1:-}" in
  "") ;;
  --glm) export DCIM_GLM_ENABLED=1 ;;
  *) echo "用法：bash start.sh [--glm]" >&2; exit 2 ;;
esac

# Keep the provider key out of dependency installation and the Vite build.
glm_key=${SILICONFLOW_API_KEY:-}
unset SILICONFLOW_API_KEY
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm ci --no-audit --no-fund && npm run build)
.venv/bin/python -m backend.store
if [[ "${DCIM_GLM_ENABLED:-}" == 1 ]]; then
  if [[ -z "$glm_key" && -t 0 ]]; then
    read -r -s -p "硅基流动 API Key（回车跳过） " glm_key || glm_key=""
    printf '\n'
  fi
  if [[ -n "$glm_key" ]]; then
    export SILICONFLOW_API_KEY="$glm_key"
  else
    echo "未配置密钥，继续使用本地识别。"
  fi
fi
unset glm_key
exec .venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
