# 见山部署指南

本方案适用于已运行 Caddy 和 MariaDB 的 Linux VPS。默认两者都直接运行在宿主机上，MariaDB 已监听 127.0.0.1:3306。只新建一个 Go API 容器和独立的业务库。使用 MariaDB 11.4 进行过测试。下文 VPS 命令按有管理权限的 root 用户编写。

| 用途 | 示例值 | 配置位置 |
| --- | --- | --- |
| 用户访问的站点 | `https://meet.example.com` | Cloudflare Pages 自定义域名、后端 `FRONTEND_ORIGIN` |
| API 源站 | `https://api.example.com` | Caddy 站点、Pages 的 `API_ORIGIN` |
| 本机 API | `127.0.0.1:18080` | Compose 和 Caddy |
| 数据库 | `127.0.0.1:3306/match_mates` | VPS 项目根目录的 `.env.production` |
| 持久文件 | `/opt/match-mates/data/uploads` | 容器内 `/data/uploads` |

正式站点 `https://ucas.findingai.top` 的浏览器直接请求 `https://match-mates-api.findingai.top/api/*`。后端 `FRONTEND_ORIGIN` 必须等于前端的 HTTPS 源。其他站点默认使用 Pages 同源转发。两种方式都由 Caddy 保留完整路径转给 Go。API 容器采用 [Docker 的 host 网络](https://docs.docker.com/engine/network/drivers/host/)，与宿主机共享网络，只监听回环地址，无需将 18080、3306 开放给公网。先确认 VPS 上没有其他服务占用 18080。

**数据范围**　本方案初始化新库，不会把本地 SQLite 的账号、订单、审核记录或文件复制到 VPS。已有正式数据时先备份并单独安排迁移，不能直接把 SQLite 的 SQL 导出导入 MariaDB。当前按一个 API 实例、单连接串行处理数据库事务设计。

## 1. 上传后端

将 `api.example.com` 的 DNS A 记录指向 VPS IPv4，使用可从公网访问的 80 和 443 端口。若有 AAAA 记录，确认对应 IPv6 也能到达 Caddy。首次配置可使用 DNS only。前端域名留给 Pages 绑定。

在 Windows 项目根目录执行。已有部署包时可跳过第一行，替换主机名。

```powershell
.\deploy\package.ps1
scp .\dist\match-mates-vps.tar.gz root@YOUR_VPS:/opt/
```

部署包只包含构建后端所需文件、Compose、配置模板与本指南。不要上传开发用的 `api/.env`、SQLite、上传目录或本地代理配置。在 VPS 上执行：

```bash
docker compose version
mariadb -e 'SELECT VERSION();'
install -d -m 750 /opt/match-mates
cd /opt/match-mates
tar -xzf /opt/match-mates-vps.tar.gz
install -d -m 700 -o 10001 -g 10001 data/uploads
test -f .env.production || install -m 600 deploy/production.env.example .env.production
```

容器内应用 UID 和 GID 都为 10001。若改用 Git 部署，请在同一路径检出完整项目，并按上面步骤初始化目录和配置。

## 2. 初始化 MariaDB

先用 `openssl rand -hex 24` 生成独立的数据库密码，妥善保存。运行 `mariadb` 登录已有实例，若使用密码认证可运行 `mariadb -u root -p`。仅首次创建时执行以下 SQL，替换密码。若名称已占用，先确认库的归属并改用空库和新账号。

```sql
CREATE DATABASE match_mates CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
CREATE USER 'match_mates'@'127.0.0.1' IDENTIFIED BY '替换为上面生成的密码';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE ON match_mates.* TO 'match_mates'@'127.0.0.1';
```

退出数据库后验证 TCP 连接，按提示输入新密码。

```bash
mariadb --protocol=TCP -h 127.0.0.1 -P 3306 -u match_mates -p match_mates -e 'SELECT DATABASE(), VERSION();'
```

Go 启动时执行内嵌的 `api/mariadb.sql`，自动创建缺少的表和初始网站信息，重复启动保留数据。支付表使用[生成列](https://mariadb.com/docs/server/reference/sql-statements/data-definition/create/generated-columns)和唯一索引约束进行中订单与已核款交易号。现有表不会被自动重建，后续版本涉及列变更时要按版本执行相应迁移。

## 3. 配置并启动后端

```bash
cd /opt/match-mates
openssl rand -hex 32
nano .env.production
```

- 将刚生成的 64 位十六进制值保存为 `PROMO_CODE_KEY`。仅首次生成，持续备份。密钥丢失会影响已生成代码的再次复制。
- 填写与上一步相同的 `DB_PASSWORD`，核对库名、用户和地址。含美元符号等字符的密码可用单引号包裹，避免 Compose 插值。
- `FRONTEND_ORIGIN` 使用浏览器最终访问的 HTTPS 地址，不带末尾斜线或路径。使用 Pages 默认域名时可填 `https://项目名.pages.dev`。切换自定义域名后同步更新此值。
- `ADMIN_EMAIL` 填写可接收验证码的真实 `@mails.ucas.ac.cn` 邮箱。该账号仍需在前端注册并验证邮箱。
- 按下方 [Resend 配置](#resend) 填写 `RESEND_API_KEY` 和 `RESEND_FROM`，用于注册验证、验证码重发和密码重置。
- 海报搜索可选填 `TMDB_READ_ACCESS_TOKEN` 或 `TMDB_API_KEY`。VPS 需能访问 TMDB 搜索与海报域名。不要照搬 Windows 的 `127.0.0.1:37780`。
- 生产模式、MariaDB 驱动、监听地址和上传目录由 `compose.yaml` 指定。更改端口时同时更新 Compose 健康检查和 Caddy。

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 api
curl -fsS http://127.0.0.1:18080/api/health
```

健康检查会连数据库，应返回 `{"ok":true}`。仅更新环境文件后运行 `docker compose up -d --force-recreate api` 使配置生效。

### Resend

1. 在 [Resend Domains](https://resend.com/domains) 中添加 `findingai.top`，按控制台给出的主机名和值添加 SPF、DKIM 等 DNS 记录，确认状态为 **Verified**。使用 Cloudflare DNS 时可参考[官方指南](https://resend.com/docs/guides/dns/cloudflare)。保留原有收信记录。如果验证的是子域名，发件地址也要使用该子域名。
2. 在 [API Keys](https://resend.com/api-keys) 新建仅有 Sending access 的密钥，建议限定为已验证的发件域名。VPS 需能通过 HTTPS 访问 `api.resend.com`。
3. 修改 `/opt/match-mates/.env.production`，将下面的占位值换为真实密钥。不要把密钥写入 Git、Cloudflare Pages、`VITE_*` 或打包文件。

```dotenv
RESEND_API_KEY=替换为实际密钥
RESEND_FROM=sender@findingai.top
```

首次部署使用上方启动命令。已有部署先解压新版后端包并在原有环境文件中补齐这两项，保留数据库和优惠码配置，然后执行

```bash
cd /opt/match-mates
chmod 600 .env.production
docker compose up -d --build --force-recreate api
docker compose logs --tail=50 api
```

看到 `mail provider: Resend` 表示后端已选择 Resend。健康检查只验证服务和数据库。用本人有权使用的校园邮箱注册，在 [Resend Emails](https://resend.com/emails) 查看投递状态。验证码有效期为 10 分钟，同一用途重发需等 60 秒。重发成功后请使用最新验证码。找回密码时，页面对已注册与未注册邮箱显示相同提示。

已有 SMTP 部署可以继续使用。仅当 Resend 两项都为空时后端才读取 SMTP 配置。Resend 只填一项会阻止启动，发信失败也不会自动切换到 SMTP 或在网页显示验证码。纯本地测试时可以在开发环境中将两项及 `SMTP_HOST` 同时留空。

## 4. 接入现有 Caddy

将 `deploy/Caddyfile.example` 的站点块追加到原配置，换成实际 API 域名。保留其他站点。如果该域名已存在，则把对应的 `handle /api/*` 合并到现有站点中。避免用会去掉 `/api` 前缀的 `handle_path`。参考 [Caddy 反向代理指南](https://caddyserver.com/docs/quick-starts/reverse-proxy)。

```bash
cp -p /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak.$(date +%Y%m%d%H%M%S)"
nano /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
curl -fsS https://api.example.com/api/health
```

以上假设 Caddy 由 systemd 管理。证书签发完成后再验证 HTTPS。不要把上传目录配置为 Caddy 静态文件目录。

## 5. 部署 Cloudflare Pages

将完整项目提交到连接 Pages 的 Git 仓库。匹配策略页构建时会读取 `../Algo.md`。Vite 会把 `web/public/_worker.js` 和 `web/public/_routes.json` 复制到 `web/dist` 根目录。Pages 通过[高级模式](https://developers.cloudflare.com/pages/functions/advanced-mode/)转发 `/api/*`，其他路径继续提供静态页面。无需单独发布 Worker。

| Pages 设置 | 值 |
| --- | --- |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| NODE_VERSION | `24` |
| Production 变量 API_ORIGIN | Pages 同源转发的目标，如 `https://api.example.com`，不带 `/api` |
| VITE_API_BASE_URL | 默认留空。如要指定浏览器直连的 API 地址，在 Production 构建环境设置同站点的 HTTPS 源，不含 `/api`。此变量优先于代码中的正式站点默认值 |

在 Pages 绑定前端域名，确保与后端的 `FRONTEND_ORIGIN` 完全一致。修改 Pages 变量后重新部署。预览环境不要指向正式用户库。数据库、Resend 或 SMTP、优惠代码密钥与 TMDB 凭证仅放在后端。

[Pages 构建设置](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Functions 路由](https://developers.cloudflare.com/pages/functions/routing/) · [环境变量](https://developers.cloudflare.com/pages/functions/bindings/)

## 6. 验收与维护

正式站点在浏览器网络面板确认 `/api/site`、`/api/me` 和注册请求的主机为 `match-mates-api.findingai.top`。未登录时 `/api/me` 返回 401 属正常现象。直连模式下用 API 域名检查前两项，同源转发模式使用前端域名。匹配策略页始终使用前端域名。

```bash
curl -fsS https://meet.example.com/api/health
curl -fsS https://meet.example.com/api/site
curl -fsSL https://meet.example.com/matching.html | grep '候选资格与评分'
```

再用前端实际注册管理员，验证邮箱、退出和重新登录。检查后台网站信息能保存。用授权测试账号检查头像上传、证件审核、兑换和匹配。静态收款码需要人工核实到账。开放注册前准备用户协议、隐私告知、投诉及退款流程、限流和备份。

| 现象 | 排查 |
| --- | --- |
| 容器重启或不健康 | 检查日志，确认 MariaDB TCP 登录、环境变量、上传目录属主和端口 |
| API 源站 502 | 先确认本机健康检查成功，再检查 Caddy 转发地址 |
| 前端域名的 `/api/health` 返回首页，注册返回 405 | 核对生产部署的 Git 提交、构建输出目录及其根目录下的 `_worker.js` 和 `_routes.json`。确认自定义域名绑定到该 Pages 项目 |
| Pages 返回 503 和 `API_ORIGIN 配置错误` | 在 Production 设置 API 源站的 HTTPS 地址，不能用前端域名，保存后重新部署 |
| 写操作报来源不允许 | 比较浏览器地址栏的源和 `FRONTEND_ORIGIN`，修改后重建容器 |
| 仅 TMDB 502 | 检查 VPS 网络和 TMDB 凭证，避免复用开发机代理 |

更新前暂停写入，备份数据库、上传目录及环境文件。以下命令假设当前用户有本机 MariaDB 备份权限，备份文件应另外保存在受控的异地位置。

```bash
cd /opt/match-mates
umask 077
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
mariadb-dump --single-transaction --quick match_mates > "backups/$stamp.sql" &&
tar -czf "backups/$stamp-files.tar.gz" .env.production data/uploads
```

确认备份成功后再更新代码。可通过 `docker image tag match-mates-api:local match-mates-api:previous` 保留上一版镜像。上传新包并解压后执行 `docker compose up -d --build` 和健康检查。包内不含生产配置或上传目录。若仅应用回退且数据库结构兼容，可将旧镜像重新标记为 `match-mates-api:local`，再运行 `docker compose up -d --no-build --force-recreate api`。

## 已有服务也在容器中时

若 MariaDB 已发布到宿主机的 `127.0.0.1:3306` 且 Caddy 使用 host 网络，仍可用默认方案，数据库账号的来源应与 MariaDB 实际看到的地址一致。若两者仅在现有 Docker 桥接网络内可达，删除 API 的 `network_mode: host`，将 API 加入相应的外部网络，改为 `BIND_HOST: 0.0.0.0`，无须发布 API 端口。将 `DB_HOST` 设为数据库容器的网络别名，Caddy 反代指向 API 的独立别名，例如 `match-mates-api:18080`。用现有数据库网络中允许的来源创建业务账号。以下是共用一个已有网络时需要合并进 Compose 的字段：

```yaml
services:
  api:
    environment:
      BIND_HOST: 0.0.0.0
    networks:
      existing:
        aliases: [match-mates-api]
networks:
  existing:
    external: true
    name: 替换为实际网络名
```
