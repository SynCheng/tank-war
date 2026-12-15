# Tank War Linux 云服务器部署指南（杭州节点 / Node.js 单体架构）

本目录提供适用于阿里云杭州 ECS 等 Linux 服务器的标准化部署脚本与模板。服务端（Express + WebSocket）会自动托管 `client/dist` 前端静态资源，单进程即可提供完整游戏服务。

---

## 阶段一：ICP 备案完成前（直接通过 `IP:端口` 访问）

> **注意**：中国大陆节点（如杭州）在 **ICP 备案审核通过前**，不要将 `tankwar.bond` 绑定到该服务器的 80/443 端口（会被云厂商拦截）。过渡期建议先直接通过 `http://<服务器公网IP>:3001` 游玩。

### 1. 首次部署

登录杭州云服务器，确认已安装 `git` 和 `Node.js >= 20`（`node -v`），然后执行：

```bash
git clone https://github.com/SynCheng/tank-war.git /opt/tank-war
cd /opt/tank-war
chmod +x deploy/deploy.sh

# 如服务器访问官方 npm 较慢，可附加国内镜像环境变量：
NPM_REGISTRY=https://registry.npmmirror.com bash deploy/deploy.sh
```

脚本会自动完成：拉取 `main` 分支 → 安装依赖 → 构建 `shared` / `server` / `client` → 注册并启动 `tank-war.service`（开机自启 + 崩溃自动拉起）→ 校验 `http://127.0.0.1:3001/api/health`。

### 2. 放行端口

在阿里云控制台 **安全组** 中放行入方向 TCP 端口 `3001`（如自定义了 `PORT=xxxx` 则放行对应端口），之后即可直接访问：

- 游戏主页：`http://<杭州公网IP>:3001`
- 健康检查：`http://<杭州公网IP>:3001/api/health`

### 3. 日常一键更新

本地推送新代码到 GitHub 后，在杭州服务器上执行：

```bash
cd /opt/tank-war && NPM_REGISTRY=https://registry.npmmirror.com bash deploy/deploy.sh
```

---

## 阶段二：ICP 备案通过后（切换 `tankwar.bond` + 自动 HTTPS）

备案审核通过后，按以下顺序切换正式域名：

1. **停用旧节点**：让旧的马来西亚测试服务器（`47.250.40.218`）停止服务，或移除其对应解析。
2. **更新 DNS 解析**：将 `tankwar.bond` 与 `www.tankwar.bond` 的 `A` 记录指向杭州服务器公网 IP（若使用 Cloudflare DNS 请关闭橙云代理，使用仅 DNS 模式；或直接切回阿里云 DNS `dns25/dns26.hichina.com` 以获得更稳定的国内解析）。
3. **放行 80 / 443 并启用 Caddy**：
   - 在阿里云安全组放行 TCP `80` 和 `443`（之后可按需关闭外部对 `3001` 的直接访问，仅保留本机 `127.0.0.1:3001` 给 Caddy 反代）。
   - 安装 Caddy 后应用模板：
     ```bash
     sudo cp /opt/tank-war/deploy/Caddyfile /etc/caddy/Caddyfile
     sudo caddy validate --config /etc/caddy/Caddyfile
     sudo systemctl enable --now caddy
     sudo systemctl reload caddy
     ```
4. **验收**：
   - 访问 `https://tankwar.bond/api/health` 确认返回 `{"ok":true,"service":"tank-war-server","runtime":"node"}`。
   - 访问 `https://www.tankwar.bond` 确认自动 301 跳转至 `https://tankwar.bond`。

---

## 常用运维命令

```bash
# 查看服务运行状态
sudo systemctl status tank-war

# 查看实时日志
sudo journalctl -u tank-war -f

# 手动重启服务
sudo systemctl restart tank-war

# 本地健康检查
curl -s http://127.0.0.1:3001/api/health
```
