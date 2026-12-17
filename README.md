# MOSS Live 全双工语音对话

基于 **FastAPI + React + Astryx Design System** 重构的浏览器全双工语音对话应用。MOSS 回答时麦克风仍在采集，可以直接插话；界面提供实时字幕、对话记录导出、音色选择、静音、扬声器开关和浅色 / 深色外观。

- 后端：Python 3.12、FastAPI、uv、uvicorn、websockets
- 前端：React 19、TypeScript、Vite，以及 [Astryx](https://astryx.atmeta.com/docs/getting-started) 设计系统
- 部署：多阶段 Dockerfile + Docker Compose

## 功能

- 全双工实时语音：16 kHz PCM 上行、48 kHz PCM 下行，支持随时打断。
- 语音舞台：响应式声波可视化、实时状态、通话计时和麦克风 / 扬声器控制。
- 实时字幕：桌面端右侧常驻字幕栏，窄屏通过“对话记录”抽屉查看；支持导出 TXT。
- 对话设置：回复语言、接话方式、自定义对话指令，下次对话生效。
- 外观：浅色 / 深色模式，跟随系统初始值并记住选择。
- 安全边界：`/ws` 校验同源 `Origin`；API Key 只保存在服务端。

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
│   ├── moss.py                  # MOSS 握手协议与连接重试
│   ├── bridge.py                # 上下行转发、中继与通话编排
│   └── api/
│       ├── health.py            # GET /api/health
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
    │   ├── lib/                 # 协议类型、字幕归并、设置选项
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

如果还没有 `.env`，复制 `.env.example` 为 `.env`，填入 [MOSS API Key](https://platform.moss.cn/app/api-keys/)。也可以直接设置环境变量 `MOSS_API_KEY`（优先于 `.env`）。修改密钥后重启服务。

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
# 编辑 .env，填入 MOSS_API_KEY=...
docker compose up -d --build
```

打开 [http://127.0.0.1:8099](http://127.0.0.1:8099)。常用命令：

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
- `app/api/websocket.py`
  - `WS /ws` 校验 `Origin` 与 `Host` 同源，接收浏览器设置，使用 `Authorization` 请求头连接 `wss://api.mosi.cn/v1/realtime?model=moss-live-1.1`，依次等待 `session_attached`、`voice_changed`、`session.updated` 后才通知浏览器 `ready`。
  - 通话异常通过 `app/errors.py` 转换成浏览器可读的错误消息并下发。
- `app/bridge.py` 与 `app/moss.py`
  - 二进制帧固定 640 字节（20 ms 单声道 16 kHz PCM S16LE）；只转发白名单内的浏览器控制指令。
  - 握手阶段遇到 429 最多按 `Retry-After` 重试两次，已建立的会话不会重放。
  - 上传、下载、中继与完整通话流程分别拆分为独立协程，便于单测与复用。
- `app/session.py` 与 `app/schemas.py`
  - 使用 Pydantic 严格校验浏览器传入的 `voice`、`language`、`preset` 和 `instructions`，再生成发送给 MOSS 的会话配置。
- `app/config.py`
  - 集中管理 `.env` 加载、路径、模型地址、音色映射、控制指令白名单、超时与重试参数。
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

1. 打开页面后选择音色（暖暖 / 沐沐），可在右上角「设置」调整回复语言、接话方式和对话指令；更改在下次对话生效。
2. 点击「开始对话」并允许麦克风，看到「我在听」后直接说话。例如先说“请介绍三个适合散步的地方”，在回答中途插话“只说第一个就好”。
3. 通话中可随时静音麦克风、关闭扬声器或点击「结束对话」。桌面端字幕常驻右侧，窄屏点击顶部「对话记录」查看，刷新页面后清空。
4. 页面不会在加载时申请麦克风。音频经本地 FastAPI 服务转发给 MOSS，示例不写入录音或对话日志，字幕只保存在当前页面内存中。

## 常见问题

- **麦克风不可用**：请检查站点权限和系统输入设备。从其他设备访问需要 HTTPS 和支持 WebSocket 的反向代理。
- **401 / 403**：确认服务端 `MOSS_API_KEY` 有效且有 MOSS-Live 权限；不要把密钥写入网页或提交到代码库。
- **429 / concurrency_limit_exceeded**：当前可用并发已满，结束不用的通话或稍后再试；握手阶段的 429 会自动重试两次，等待期间可取消。
- **连接中断**：检查网络是否支持 WSS。单次连接最长 60 分钟，重新开始会创建新会话。
- **公开部署**：服务监听 `0.0.0.0:8099`，能访问该端口的人都可以使用服务端额度。示例未实现用户登录或额度控制，公开部署前请增加访问鉴权和限流。
