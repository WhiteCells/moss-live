# MOSS Live 全双工语音对话

基于 **FastAPI + React + Astryx Design System** 重构的浏览器全双工语音对话应用。MOSS 回答时麦克风仍在采集，可以直接插话；界面提供实时字幕、对话记录导出、音色选择、静音、扬声器开关和浅色 / 深色外观。

- 后端：Python 3.12、FastAPI、uv、uvicorn、websockets
- 前端：React 19、TypeScript、Vite，以及 [Astryx](https://astryx.atmeta.com/docs/getting-started) 设计系统
- 部署：多阶段 Dockerfile + Docker Compose

## 功能

- 全双工实时语音：16 kHz PCM 上行、48 kHz PCM 下行，支持随时打断。
- 语音舞台：响应式声波可视化、实时状态、通话计时和麦克风 / 扬声器控制。
- 实时字幕：桌面端右侧常驻字幕栏，窄屏通过“对话记录”抽屉查看；支持导出 TXT。
- 自定义音色：自动合并内置音色与账号下的自定义 / 克隆音色，可在页面内上传参考音频克隆新音色并立即用于对话。
- 对话设置：回复语言、接话方式、自定义对话指令，下次对话生效。
- 外观：浅色 / 深色模式，跟随系统初始值并记住选择。
- 访问密钥：通过环境变量 `AUTH_KEY` 启用统一访问保护，进入页面前必须输入密钥；HTTP 接口校验 `X-Auth-Key`，WebSocket 握手校验 `auth_key`，并可随时在右上角锁定退出。
- 安全边界：`/ws` 校验同源 `Origin`；MOSS API Key 和访问密钥只保存在服务端环境变量中。

## 目录结构

```text
.
├── main.py                      # 启动入口：uv run main.py / uvicorn main:app
├── app/                         # 模块化 FastAPI 后端
│   ├── main.py                  # create_app 工厂与默认 ASGI 实例
│   ├── config.py                # 环境变量、路径、模型、音色和超时常量
│   ├── schemas.py               # Pydantic 模型（会话选项、健康检查响应）
│   ├── session.py               # 会话参数校验与 MOSS 会话配置构造
│   ├── errors.py                # CallError 与浏览器可读错误文案映射
│   ├── auth.py                  # AUTH_KEY 校验（常量时间比较）
│   ├── moss.py                  # MOSS 握手协议与连接重试
│   ├── bridge.py                # 上下行转发、中继与通话编排
│   ├── voices.py                # 音色列表聚合、参考音频校验与音色克隆
│   └── api/
│       ├── health.py            # GET /api/health
│       ├── auth.py              # POST /api/auth/verify 与接口鉴权依赖
│       ├── voices.py            # GET/POST /api/voices 音色列表与克隆
│       ├── websocket.py         # WS /ws 同源校验与错误下发
│       └── frontend.py          # 前端静态资源与 SPA 回退
├── pyproject.toml / uv.lock     # uv 管理的 Python 依赖
├── Dockerfile / compose.yaml    # 多阶段镜像与 Compose 部署
├── tests/                       # 按模块拆分的离线后端测试
└── frontend/
    ├── src/
    │   ├── App.tsx              # 页面骨架、主题和弹层状态
    │   ├── components/          # 语音舞台、字幕面板、设置弹窗等
    │   ├── hooks/useLiveCall.ts # 通话状态机、WebSocket 协议和音频控制
    │   ├── audio/               # PCM 采集 Worklet 与 Web Audio 播放队列
    │   ├── lib/                 # 协议类型、字幕归并、音色 API、设置选项
    │   ├── styles/app.css       # 基于 Astryx token 的页面样式
    │   └── themes/moss/         # 扩展 neutral 的 MOSS 主题及构建产物
    ├── astryx-themes.js         # Astryx CLI 生成的主题注册模块
    └── AGENTS.md                # Astryx 生成的项目约定
```

## 本地运行（uv）

前置条件：[uv](https://docs.astral.sh/uv/getting-started/installation/)、Node.js 22.13+ 和 npm。

```sh
uv sync --locked
```

如果还没有 `.env`，复制 `.env.example` 为 `.env`，填入 [MOSS API Key](https://platform.moss.cn/app/api-keys/)，并设置访问密钥 `AUTH_KEY`。建议使用随机长密钥：

```sh
python -c "import secrets; print(secrets.token_urlsafe(24))"
```

将输出写入 `.env` 的 `AUTH_KEY=...`。也可以直接设置环境变量 `MOSS_API_KEY`、`AUTH_KEY`（优先于 `.env`）。`AUTH_KEY` 未配置时，业务接口和语音通话会拒绝访问；修改密钥后重启服务，已有登录会话会自动失效。

### 生产构建后的本地运行

```sh
cd frontend
npm install
npm run build
cd ..
uv run main.py
```

打开 [http://127.0.0.1:8099](http://127.0.0.1:8099)。FastAPI 会直接托管 `frontend/dist` 中的构建产物，并提供 `/api/health` 与 `/ws`。

也可以使用 `uv run uvicorn main:app --host 127.0.0.1 --port 8099 --ws-max-size 65536`。

### 前端开发模式（热更新）

终端 1（后端）：

```sh
uv run uvicorn main:app --host 127.0.0.1 --port 8099 --reload
```

终端 2（前端）：

```sh
cd frontend
npm install
npm run dev
```

打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。Vite 已将 `/api` 与 `/ws` 代理到 `127.0.0.1:8099`，同源校验仍然生效。

## Docker Compose 部署

先在项目根目录准备 `.env`（或导出环境变量 `MOSS_API_KEY`）：

```sh
cp .env.example .env
# 编辑 .env，填入 MOSS_API_KEY=... 和 AUTH_KEY=...
docker compose up -d --build
```

打开 [http://127.0.0.1:8099](http://127.0.0.1:8099)，输入 `.env` 中配置的 `AUTH_KEY` 后进入应用。常用命令：

```sh
docker compose ps                 # 查看容器与健康状态
docker compose logs -f            # 跟踪日志
docker compose down               # 停止并移除容器
MOSS_LIVE_PORT=8080 docker compose up -d   # 更换宿主机端口
```

镜像构建分为两个阶段：`node:24-bookworm-slim` 中 `npm ci` 并构建前端，`ghcr.io/astral-sh/uv:python3.12-bookworm-slim` 中通过 `uv sync --frozen --no-dev` 安装运行时依赖，只复制构建后的 `frontend/dist` 与后端代码。容器内置 `/api/health` 健康检查，Compose 默认把宿主机 `8099` 映射到容器 `8099`。

## UI 与 Astryx 主题

界面按 [Astryx Getting Started](https://astryx.atmeta.com/docs/getting-started) 的约定构建：

- 入口加载 `@astryxdesign/core/reset.css` 与 `astryx.css`，根节点使用生成的 `astryx-themes.js` 中的 `moss` 主题。
- 页面排版使用 `AppShell`、`TopNav`、`Grid`、`Card`、`VStack`、`HStack`、`Dialog`、`Drawer`、`Selector`、`SegmentedControl`、`TextArea` 等 Astryx 组件，不自造原生布局 `div` / `span`，也不在业务代码中硬编码颜色或像素。
- 自定义主题位于 `frontend/src/themes/moss/mossTheme.ts`，通过 `defineTheme({extends: neutralTheme, ...})` 把强调色调整成 MOSS 蓝，并把按钮和卡片调整为胶囊 / 大圆角。构建产物 `moss.css`、`moss.js`、类型声明与 `.doc.mjs` 描述文件一并保留。
- 修改主题后重新构建并刷新主题模块：

```sh
cd frontend
npm run theme:build
npx astryx theme add moss
npm run build
```

外观模式（浅色 / 深色）由 `Theme` 的 `mode` 属性切换，首屏样式与 token 均来自 Astryx 主题。

## 实时语音链路

- `main.py` 与 `app/main.py`
  - 根目录 `main.py` 是兼容的启动入口（`uv run main.py` / `uvicorn main:app`），负责读取端口并启动 uvicorn。
  - `app/main.py` 提供 `create_app()` 工厂和默认 `app`，只负责装配路由与前端托管。
- `app/api/health.py`
  - `GET /api/health` 返回服务状态、模型名和是否已配置 Key。
- `app/api/auth.py` 与 `app/auth.py`
  - `POST /api/auth/verify` 校验前端提交的访问密钥；成功后密钥仅保存在当前标签页的 `sessionStorage`。
  - `GET/POST /api/voices` 等业务接口通过 `X-Auth-Key` 请求头鉴权；`WS /ws` 在首条配置消息中校验 `auth_key`，失败时返回 `auth_error` 并关闭连接。
  - 服务端使用环境变量 `AUTH_KEY` 并采用常量时间比较；未配置 `AUTH_KEY` 时所有受保护接口返回 503，不会放开访问。`/api/health` 保持公开供健康检查使用。
- `app/api/voices.py` 与 `app/voices.py`
  - `GET /api/voices` 合并返回内置音色与账号下的自定义音色（查询 MOSS `GET /v1/audio/voices`）。MOSS 按创建时间倒序返回，默认只拉取最新 150 个账号音色，避免超大音色库拖慢页面；前端音色下拉框支持按名称搜索。MOSS 暂不可用时仍返回内置音色并附带 `warning`。
  - `POST /api/voices` 接收 `multipart/form-data` 的 `audio_sample` 与可选 `name`，校验格式（wav / mp3 / m4a / flac）、大小（不超过 10 MB）和名称长度后代理到 MOSS `POST /v1/audio/voices`，返回新的 `voice_id`。
  - 参考：[MOSS 音色注册](https://platform.moss.cn/docs/scenarios/voice-clone)、[查询音色列表](https://platform.moss.cn/docs/reference/voices-list)。
- `app/api/websocket.py`
  - `WS /ws` 校验 `Origin` 与 `Host` 同源，接收浏览器设置，使用 `Authorization` 请求头连接 `wss://api.mosi.cn/v1/realtime?model=moss-live-1.1`，依次等待 `session_attached`、`voice_changed`、`session.updated` 后才通知浏览器 `ready`。
  - 通话异常通过 `app/errors.py` 转换成浏览器可读的错误消息并下发。
- `app/bridge.py` 与 `app/moss.py`
  - 二进制帧固定 640 字节（20 ms 单声道 16 kHz PCM S16LE）；只转发白名单内的浏览器控制指令。
  - 握手阶段遇到 429 最多按 `Retry-After` 重试两次，已建立的会话不会重放。
  - 上传、下载、中继与完整通话流程分别拆分为独立协程，便于单测与复用。
- `app/session.py` 与 `app/schemas.py`
  - 使用 Pydantic 严格校验浏览器传入的 `voice`、`language`、`preset` 和 `instructions`，再生成发送给 MOSS 的会话配置。
  - `voice` 支持内置别名（`nuannuan` / `mumu`）、内置音色 ID 或任意合法的自定义 `voice_id`，最终通过 `change_voice.voice_name` 传给 MOSS。
- `app/config.py`
  - 集中管理 `.env` 加载、路径、模型地址、音色映射、音频克隆限制、控制指令白名单、超时与重试参数；可用环境变量 `MOSS_API_BASE` 覆盖 MOSS REST API 基地址（默认 `https://api.mosi.cn/v1`）。
- `app/api/frontend.py`
  - 安全解析并托管 `frontend/dist` 中的资源，提供 SPA 回退；前端未构建时返回构建提示。
- `frontend/src/audio/microphone-processor.js`
  - AudioWorklet 将设备音频按整数时序积分重采样为 16 kHz、每帧 320 个采样点（640 字节），正常停顿期间仍发送静音帧。
- `frontend/src/audio/audio.ts`
  - `Playback` 将 `response.audio.context` 与随后的 48 kHz PCM 配对，按 Web Audio 时钟拼接播放，并上报片段与整轮播放回执；收到 `response.audio.stop` 时清理对应回复队列。
- `frontend/src/hooks/useLiveCall.ts`
  - 管理麦克风授权、连接、重试、字幕、计时、静音、扬声器与挂断流程。主动挂断后立即释放音频设备，后台最多等待 5 秒获取 `session.closed` 用量回执。
- `frontend/src/lib/transcript.ts`
  - 处理流式字幕快照、修订、被打断回复标记和 TXT 导出。

官方文档可查阅[实时音视频对话](https://platform.moss.cn/docs/scenarios/moss-live/)和[实时接口参考](https://platform.moss.cn/docs/reference/moss-live/)。

## 测试

后端离线测试按模块拆分在 `tests/` 下，使用模拟连接检查参数校验、握手顺序、音频转发、错误处理、重试、同源校验、健康检查和前端静态托管，无需密钥或麦克风：

```sh
uv run pytest -q
```

前端类型检查与生产构建：

```sh
cd frontend
npm run typecheck
npm run build
```

## 使用说明

1. 打开页面后输入服务端 `.env` 中配置的 `AUTH_KEY`，点击「进入」。同一标签页刷新会保持登录，新标签页或关闭标签页后需要重新输入；右上角锁形按钮可立即锁定退出。
2. 在语音舞台的「选择音色」下拉框中选择内置音色或已加载的自定义音色，下拉框支持按名称搜索。点击「克隆音色」可上传参考音频（wav / mp3 / m4a / flac，不超过 10 MB、时长不超过 30 秒）并命名，创建成功后会自动加入列表并选中。可在右上角「设置」调整回复语言、接话方式和对话指令；更改在下次对话生效。
3. 点击「开始对话」并允许麦克风，看到「我在听」后直接说话。例如先说“请介绍三个适合散步的地方”，在回答中途插话“只说第一个就好”。
4. 通话中可随时静音麦克风、关闭扬声器或点击「结束对话」。桌面端字幕常驻右侧，窄屏点击顶部「对话记录」查看，刷新页面后清空。
5. 页面不会在加载时申请麦克风。音频经本地 FastAPI 服务转发给 MOSS，示例不写入录音或对话日志，字幕只保存在当前页面内存中。

## 常见问题

- **麦克风不可用**：请检查站点权限和系统输入设备。从其他设备访问需要 HTTPS 和支持 WebSocket 的反向代理。
- **401 / 403**：确认服务端 `MOSS_API_KEY` 有效且有 MOSS-Live 权限；不要把密钥写入网页或提交到代码库。
- **429 / concurrency_limit_exceeded**：当前可用并发已满，结束不用的通话或稍后再试；握手阶段的 429 会自动重试两次，等待期间可取消。
- **连接中断**：检查网络是否支持 WSS。单次连接最长 60 分钟，重新开始会创建新会话。
- **访问密钥**：修改 `.env` 中的 `AUTH_KEY` 后重启服务（Docker Compose 使用 `docker compose up -d --force-recreate`）。如果页面提示未配置 `AUTH_KEY`，请确认环境变量已传入后端容器。请使用足够长的随机密钥并妥善保管。
- **公开部署**：`AUTH_KEY` 提供了共享访问保护，但没有按用户区分的账号或额度控制；公开部署时仍建议配合 HTTPS、反向代理限流和密钥轮换。
