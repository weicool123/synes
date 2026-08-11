# Synes（通感）

> Make thoughts visible.

Synes 是一个面向 AI 短剧和视频创作的浏览器工作台。它把剧本分析、角色与场景设定、分镜、视频、配音、音频后期和时间线剪辑放在同一个界面中。

This repository contains the React frontend and Supabase Edge Functions. It is suitable for local development and self-hosting; production deployment requires your own Supabase schema, Row Level Security policies, storage and provider credentials.

## 功能

- 用 AI 拆分剧本、提取角色和地点，生成分镜素材
- 支持 Google Gemini / Veo、OpenAI 兼容网关和本地 ComfyUI
- 角色与场景参考图、素材库、时间线与批量导出
- 字幕提取、声音克隆、逐句配音和 ffmpeg.wasm 混音
- IndexedDB 本地数据，可选 Supabase 同步与 Cloudflare R2 对象存储
- 中英文界面、明暗主题和可配置的 AI Provider

## 技术栈

React 19、TypeScript、Vite、Supabase、Cloudflare R2、ffmpeg.wasm、ComfyUI。

## 快速开始

前置条件：Node.js 20+ 和 npm。

```bash
git clone https://github.com/weicool123/synes.git
cd synes
npm install
cp .env.example .env.local
```

在 `.env.local` 中填入你自己的 Supabase 项目信息：

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

然后启动开发服务器：

```bash
npm run dev
```

打开终端输出的本地地址。首次使用时，在界面的「设置」中选择 AI Provider，配置自己的 API Key 或 ComfyUI 地址。前端设置保存在浏览器本地；不要在共享设备上保存敏感密钥。

## 基本使用流程

1. 注册或登录，在首页创建项目。
2. 粘贴剧本，选择文本、图像和视频 Provider。
3. 执行剧本分析，检查生成的角色、场景和镜头。
4. 生成或导入角色/地点参考图，再生成分镜和视频。
5. 在音频工作台制作配音，最后在剪辑器中排布并导出。

AI 任务会产生第三方费用。批量生成前请先用单个镜头验证 Provider、模型和计费设置。

## 配置 Supabase

`.env.example` 只包含可以公开到前端的 Supabase URL 和 anon key 占位符。所有服务端密钥必须在 Supabase Dashboard 或 CLI 中设置，不得放入 `VITE_*` 变量。

主要 Edge Function 密钥：

| 变量 | 用途 |
| --- | --- |
| `GOOGLE_API_KEY` | Gemini / Veo |
| `ZHENZHEN_API_KEY`, `ZHENZHEN_BASE_URL` | 自定义 AI 网关 |
| `CLOUDFLARE_R2_*` | R2 公开素材桶 |
| `R2_*` | R2 私有用户素材桶 |
| `REPLICATE_API_TOKEN` | 可选音频处理 |
| `ALIPAY_*`, `XUNHU_*` | 可选支付功能 |
| `SERVICE_ROLE_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | 仅 Edge Functions 使用的服务端权限 |

代码引用了 `profiles`、`projects`、`assets`、`transactions`、`recharge_requests`、`async_tasks`、`captcha_codes`、`app_banners` 和 `app_config` 等表。当前仓库尚未提供可复现的数据库 migration 基线，因此完整云端能力不是一键部署。自建时请根据调用建表，并为每张用户表启用 RLS。欢迎贡献一套经过审计的 migration。

管理员界面仅在 Supabase JWT 的 `app_metadata.role` 为 `admin` 时显示。这只是 UI 便利功能；真正的权限必须由 RLS、数据库函数或 Edge Function 在服务端校验。

## 开发与验证

```bash
npm run typecheck
npm run build
# 或一次执行
npm run check
```

产物输出到 `dist/`，可使用 `npm run preview` 本地预览。

## 项目结构

```text
components/          React 界面和编辑器组件
hooks/               认证、项目、场景与 AI 任务状态
services/            Supabase、存储、AI、音频和 ffmpeg 适配层
supabase/functions/  Supabase Edge Functions
utils/               凭据选择与中英文翻译
```

## 安全

请勿提交 `.env.local`、API Key、service role key、支付私钥或 R2 secret。Supabase anon key 本身是前端公开凭据，但它必须与严格的 RLS 配合。漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 贡献

欢迎 Issue 和 Pull Request。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并执行 `npm run check`。

## 许可证

[MIT](LICENSE) © Synes contributors
