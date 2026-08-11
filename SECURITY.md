# Security Policy

## 报告漏洞

请通过 GitHub 仓库的 **Security → Report a vulnerability** 私下提交报告，不要创建公开 Issue。请提供影响版本、复现步骤、影响范围和可能的缓解方案。

## 密钥处理

- `.env.local` 以及所有 `.env.*` 文件（`.env.example` 除外）已被 Git 忽略。
- 只有 Supabase URL 和 anon key 可以放入 `VITE_*` 前端变量。
- service role key、R2 secret、支付私钥和 Provider 服务端密钥必须保存在 Supabase Edge Function Secrets 或等价的服务端密钥管理器中。
- 如果密钥被意外提交，请先立即撤销/轮换，再清理 Git 历史；仅删除最新提交中的文本并不安全。

## 部署要求

- 为所有包含用户数据的 Supabase 表启用 RLS，并测试跨用户访问。
- 在 Edge Function 和数据库 RPC 中校验 JWT 与角色；前端隐藏按钮不是授权措施。
- 为支付回调校验签名、金额、订单状态和重放。
- 限制 R2 签名 URL 的对象 key、MIME 类型、大小和有效期。
