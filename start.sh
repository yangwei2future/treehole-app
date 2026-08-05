#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"

PG_BIN="/opt/homebrew/opt/postgresql@16/bin"
DATABASE_NAME="treehole_demo"

if [[ ! -x "$PG_BIN/pg_isready" ]]; then
  echo "缺少 PostgreSQL 16。macOS 可运行: brew install postgresql@16"
  exit 1
fi

echo "=== 启动 PostgreSQL 16 ==="
brew services start postgresql@16 >/dev/null
"$PG_BIN/pg_isready"

if ! "$PG_BIN/psql" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$DATABASE_NAME'" | grep -q '^1$'; then
  "$PG_BIN/createdb" "$DATABASE_NAME"
fi

export DATABASE_URL="${DATABASE_URL:-postgres://localhost:5432/$DATABASE_NAME}"
export JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}"
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-http://127.0.0.1:3001,http://localhost:3001}"
export DEMO_MODE="${DEMO_MODE:-true}"
export DEMO_CODE="${DEMO_CODE:-246810}"
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://127.0.0.1:3001/api}"
export PORT="${PORT:-3001}"
export HOST="${HOST:-127.0.0.1}"

echo "=== 迁移并准备演示数据 ==="
npm run db:migrate
npm run db:seed

echo "=== 构建 Web 并启动 API ==="
npm run build:web

echo ""
echo "========================================="
echo "  Quiet Hollow 受控原型已启动"
echo "  浏览器: http://127.0.0.1:$PORT"
echo "  演示手机号: 任意 11 位号码"
echo "  演示验证码: $DEMO_CODE"
echo "========================================="
echo ""

exec node server/src/server.js
