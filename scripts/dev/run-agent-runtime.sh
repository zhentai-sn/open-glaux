#!/usr/bin/env bash
# agent-runtime + SDD 02 分割门控（不设这两个变量,segment_region 不会注册）
set -euo pipefail
cd "$(dirname "$0")/../.."
eval "$(grep -m1 '^[[:space:]]*export[[:space:]]\+GITEE_AI_TOKEN=' ~/.bashrc || true)"
export GLAUX_SEG_API_TOKEN="${GITEE_AI_TOKEN:-}"
export GLAUX_ANNOT_ALLOW_EGRESS=1
echo "segment_region 门控: token 长度 ${#GLAUX_SEG_API_TOKEN}, 外发=1"
exec pnpm --filter @glaux/agent-runtime dev
