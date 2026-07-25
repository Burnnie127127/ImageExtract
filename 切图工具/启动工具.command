#!/bin/bash

# 获取脚本所在目录并进入该目录
cd "$(dirname "$0")"

echo "========================================="
echo "       🚀 启动 UI Icon 智能切图工具"
echo "=========================================  "
echo ""

# ─────────────────────────────────────
# 🔑 在这里配置你的 remove.bg API Key
# 前往 https://www.remove.bg/dashboard#api-key 获取
# 把下面引号内替换为你的真实 Key
REMOVE_BG_API_KEY="17J8XsGbV23rGU8uBUf2gSQ5"
# ─────────────────────────────────────

if [ -z "$REMOVE_BG_API_KEY" ]; then
    echo "⚠️  警告：REMOVE_BG_API_KEY 未配置！"
    echo "   AI 智能抠图功能将不可用。"
    echo "   请用文本编辑器打开 '启动工具.command'，"
    echo "   在 REMOVE_BG_API_KEY=\"\" 引号内填入你的 remove.bg API Key。"
    echo "   获取地址: https://www.remove.bg/dashboard#api-key"
    echo ""
else
    echo "🔑 remove.bg API Key 已配置 (${REMOVE_BG_API_KEY:0:6}...)"
fi

export REMOVE_BG_API_KEY

# 检查 Node.js
if ! command -v node &>/dev/null; then
    echo "❌ 未找到 Node.js！请先安装: https://nodejs.org"
    read -p "按 Enter 退出..." _
    exit 1
fi

echo "✅ Node.js $(node -v) 已就绪"

# 检查端口 8099
if lsof -Pi :8099 -sTCP:LISTEN -t >/dev/null ; then
    echo "正在清理旧进程..."
    lsof -ti:8099 | xargs kill -9 2>/dev/null
    sleep 0.5
fi

echo "✅ 正在启动本地服务器 (端口: 8099)..."
node server.js &
SERVER_PID=$!

sleep 1.5

echo "✅ 正在浏览器中打开工具..."
open "http://localhost:8099"

echo ""
echo "-----------------------------------------"
echo "运行状态: 🟢 运行中"
echo "访问地址: http://localhost:8099"
echo "-----------------------------------------"
echo "⚠️  重要提示："
echo "保持此终端窗口开启，工具才能正常使用。"
echo "使用完毕后，按 [ Ctrl + C ] 退出。"
echo "-----------------------------------------"

wait $SERVER_PID
