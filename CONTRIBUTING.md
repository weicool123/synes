# Contributing to Synes AutoDrama

感谢你愿意改进 Synes AutoDrama。

## 开发流程

1. Fork 仓库并从默认分支创建功能分支。
2. 使用 Node.js 20+ 运行 `npm install`。
3. 复制 `.env.example` 为 `.env.local`，只使用你自己的开发凭据。
4. 保持改动聚焦，为行为变更提供可复现的验证步骤。
5. 提交前运行 `npm run check`。

## Pull Request

PR 说明应包含：问题背景、改动内容、用户影响、验证结果。如果改动 UI，请附截图或录屏。

## 安全与隐私

- 不得提交真实密钥、个人邮箱、支付配置、生产 URL 或用户素材。
- 不要在 Issue 中公开未修复的漏洞；请按 `SECURITY.md` 私下报告。
- 新增 Supabase 表、RPC 或 Edge Function 时，必须同时说明身份验证和 RLS 边界。

## 代码风格

延续现有 TypeScript/React 风格，优先使用小型、单职责组件和明确类型。避免在界面组件中引入服务端密钥或绕过统一 service 层。
