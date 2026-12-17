#!/usr/bin/env bash
set -euo pipefail

# Tank War Linux 云服务器一键部署 / 更新脚本
# 适用场景：阿里云杭州 ECS（Node.js + systemd，支持后续配合 Caddy 绑定域名）
#
# 可通过环境变量自定义：
#   APP_DIR=/opt/tank-war
#   REPO_URL=https://github.com/SynCheng/tank-war.git
#   BRANCH=main
#   PORT=3001
#   SERVICE_NAME=tank-war
#   RUN_USER=root
#   NPM_REGISTRY=https://registry.npmmirror.com   # 可选：国内镜像加速 npm 安装
#   SKIP_SYSTEMD=0                                # 设为 1 仅拉取构建，不配置/重启 systemd

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_APP_DIR="/opt/tank-war"
if [[ -f "${SCRIPT_DIR}/../package.json" ]] && grep -q '"name": "tank-war"' "${SCRIPT_DIR}/../package.json"; then
  DEFAULT_APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
fi

APP_DIR="${APP_DIR:-$DEFAULT_APP_DIR}"
REPO_URL="${REPO_URL:-https://github.com/SynCheng/tank-war.git}"
BRANCH="${BRANCH:-main}"
PORT="${PORT:-3001}"
SERVICE_NAME="${SERVICE_NAME:-tank-war}"
RUN_USER="${RUN_USER:-$(id -un)}"
NPM_REGISTRY="${NPM_REGISTRY:-}"
SKIP_SYSTEMD="${SKIP_SYSTEMD:-0}"

SUDO=""
if [[ "$(id -u)" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "[ERROR] 非 root 用户且未安装 sudo，无法配置 systemd 服务（可设置 SKIP_SYSTEMD=1 仅构建）。" >&2
    exit 1
  fi
fi

echo "==> [1/5] 检查运行环境 (git / node >= 22 / npm)"
for cmd in git node npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[ERROR] 未找到命令: $cmd，请先安装。" >&2
    exit 1
  fi
done

NODE_BIN="$(command -v node)"
NODE_MAJOR="$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  echo "[ERROR] Node.js 版本过低（当前 $("$NODE_BIN" -v)），需要 Node.js >= 22（用于原生 node:sqlite）。" >&2
  exit 1
fi
echo "    Node: $("$NODE_BIN" -v) ($NODE_BIN)"
echo "    目录: $APP_DIR | 分支: $BRANCH | 端口: $PORT"

echo "==> [2/5] 拉取最新代码"
if [[ ! -d "${APP_DIR}/.git" ]]; then
  mkdir -p "$(dirname "$APP_DIR")"
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
else
  cd "$APP_DIR"
  git fetch origin "$BRANCH"
  git checkout "$BRANCH"
  git pull --ff-only origin "$BRANCH"
fi

cd "$APP_DIR"
GIT_SHA="$(git rev-parse --short HEAD)"
APP_VER="$("$NODE_BIN" -p "require('./package.json').version")"
echo "    当前版本: v${APP_VER} (${GIT_SHA})"

echo "==> [3/5] 安装依赖并构建 (shared / server / client)"
NPM_EXTRA_ARGS=()
if [[ -n "$NPM_REGISTRY" ]]; then
  echo "    使用 npm 镜像源: $NPM_REGISTRY"
  NPM_EXTRA_ARGS+=(--registry="$NPM_REGISTRY")
fi

if [[ -f "${APP_DIR}/package-lock.json" ]]; then
  npm ci "${NPM_EXTRA_ARGS[@]}"
else
  npm install "${NPM_EXTRA_ARGS[@]}"
fi

npm run build

if [[ "$SKIP_SYSTEMD" == "1" ]]; then
  echo "==> 已跳过 systemd 配置（SKIP_SYSTEMD=1）。可手动运行："
  echo "    PORT=${PORT} NODE_ENV=production ${NODE_BIN} ${APP_DIR}/server/dist/index.js"
  exit 0
fi

echo "==> [4/5] 写入并重启 systemd 服务 (${SERVICE_NAME}.service)"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
${SUDO} tee "$SERVICE_FILE" >/dev/null <<EOF
[Unit]
Description=Tank War Game Server (Node.js + Express + WebSocket)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=${PORT}
EnvironmentFile=-/etc/tank-war.env
ExecStart=${NODE_BIN} ${APP_DIR}/server/dist/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

${SUDO} systemctl daemon-reload
${SUDO} systemctl enable "${SERVICE_NAME}" >/dev/null
${SUDO} systemctl restart "${SERVICE_NAME}"

echo "==> [5/5] 健康检查"
HEALTH_URL="http://127.0.0.1:${PORT}/api/health"
HEALTH_OK=0
for _ in $(seq 1 15); do
  if command -v curl >/dev/null 2>&1; then
    if HEALTH_BODY="$(curl -fsS --max-time 2 "$HEALTH_URL" 2>/dev/null)"; then
      HEALTH_OK=1
      break
    fi
  else
    if HEALTH_BODY="$("$NODE_BIN" -e "fetch('${HEALTH_URL}').then(r=>r.ok?r.text():Promise.reject(r.status)).then(t=>console.log(t)).catch(()=>process.exit(1))" 2>/dev/null)"; then
      HEALTH_OK=1
      break
    fi
  fi
  sleep 1
done

if [[ "$HEALTH_OK" -ne 1 ]]; then
  echo "[ERROR] 服务启动后健康检查失败 (${HEALTH_URL})，最近日志如下：" >&2
  ${SUDO} journalctl -u "${SERVICE_NAME}" -n 30 --no-pager >&2 || true
  exit 1
fi

echo ""
echo "=========================================================="
echo "  Tank War 部署成功！v${APP_VER} (${GIT_SHA})"
echo "  健康检查: ${HEALTH_BODY}"
echo "  本地监听: http://127.0.0.1:${PORT}"
echo "  查看状态: sudo systemctl status ${SERVICE_NAME}"
echo "  实时日志: sudo journalctl -u ${SERVICE_NAME} -f"
echo "=========================================================="
