#!/bin/bash
cd "$(dirname "$0")"

echo "=== 启动 PostgreSQL ==="
brew services start postgresql@16 2>/dev/null
sleep 1
pg_isready || { echo "PostgreSQL 启动失败"; exit 1; }
echo "PostgreSQL OK"

echo "=== 启动后端 (API + 前端) ==="
cd server
PORT=3001 JWT_SECRET=dev-secret node src/index.js &
SERVER_PID=$!
sleep 2

echo ""
echo "========================================="
echo "  树洞 App 已启动!"
echo "  浏览器打开: http://127.0.0.1:3001"
echo "  手机号 + 验证码 0000 登录"
echo "  关闭终端即停止服务"
echo "========================================="
echo ""

wait $SERVER_PID
