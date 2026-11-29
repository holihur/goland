# Next Work

当前基线：单节点 Go API + React IDE + MongoDB，已具备 workspace Unix 隔离、可配置 cgroup 资源限制、可选网络 egress 隔离、插件 SHA-256/Ed25519 校验、插件 host 生命周期管理、运行时指标和完整 CI/E2E。

以下按优先级记录尚未完成、且不适合用一个提交“假装完成”的架构项。

## P0：真正的磁盘配额

### 目标

限制单个 workspace 的实际磁盘占用，包含终端、Git、插件、构建产物等所有写入路径，而不只是 Goland 文件 API。

### 可选实现

1. **ext4 / XFS project quota（推荐）**
   - 每个 workspace 分配 project ID。
   - 对 workspace 根目录设置 project quota。
   - 需要底层文件系统启用 quota，并在部署文档中说明挂载参数。
   - 适合现有 workspace root 模型，不改变文件路径。

2. **per-workspace 独立卷**
   - 每个 workspace 使用独立 loopback/ext4 镜像或云盘。
   - 可以按卷设置容量，但会显著改变备份、迁移和存储管理方式。

3. **软配额（仅作为过渡）**
   - API 写入前检查 `du` 缓存。
   - 不能阻止终端/插件直接写入，不能宣称为硬配额。

### 验收标准

- 终端执行大文件写入会收到 ENOSPC 或明确的配额错误。
- Go/npm 构建产物计入 workspace 配额。
- 删除 workspace 后 project quota / 卷正确回收。
- 健康检查和指标暴露 usage / limit / free。
- 文档说明 quota 文件系统前置条件和备份方式。

## P1：多节点 HA

### 目标

让两个以上 API 节点安全地运行同一套 Goland，而不是把单节点进程状态伪装成可扩展。

### 需要补齐

- 共享 workspace 存储（NFS/对象存储/分布式文件系统）。
- 节点注册与心跳（Mongo `nodes` 集合）。
- workspace 级 lease / owner 节点，防止两个节点同时启动同一个 workspace runtime。
- 请求路由：
  - HTTP 请求按 workspace lease 转发。
  - WebSocket 需要 sticky routing 或 session redirect。
- 进程状态外置：
  - 终端、LSP、DAP、Task、Plugin host 仍然节点本地，但 session 元数据需要可发现。
- 优雅 drain：
  - 节点下线前停止新请求，通知客户端重连。
- 共享加密 key、Mongo 连接和插件包存储。

### 验收标准

- 两个 API 实例同时运行，不会重复启动同一 workspace 的进程。
- 节点崩溃后 workspace 可以被其他节点接管。
- 客户端重连后能看到明确的 session 状态，而不是静默挂起。
- E2E 覆盖节点切换和 lease 过期。

### 明确不做

- 不把现有单节点 runtime 直接部署成多副本。
- 不依赖内存中的 host/session map 做跨节点协调。

## P2：API 契约代码生成

### 目标

消除 Go struct、`frontend/src/lib/types.ts`、`api.ts` 和插件 manifest 的手工漂移。

### 方案

- 以 OpenAPI/JSON Schema 作为单一来源。
- 生成 Go 请求/响应类型和 TypeScript 类型。
- 为插件 manifest 生成 JSON Schema，供安装校验、编辑器和 CI 使用。
- CI 增加契约检查：生成结果必须与提交内容一致。

### 验收标准

- 新增/修改 API 字段不需要手改两侧类型。
- 插件 manifest 的 Go/TS 定义来自同一 schema。
- 前后端 contract test 在 CI 中执行。

## P3：插件供应链继续加强

已完成：

- 包 SHA-256 完整性校验。
- 可选 Ed25519 `package.sig`。
- 安装失败回滚。
- 重装时停止旧 host 和旧 LSP/DAP worker。

待完成：

- 公钥轮换和 key ID。
- 插件版本锁定 / 回滚 UI。
- 发布者身份与审核状态。
- 禁用/卸载时的依赖和运行中策略更细化。
- 原生 Web Component 的信任提示与管理员确认流程。
- 如需支持半可信第三方插件，评估独立 origin 沙箱；Shadow DOM 不是安全边界。

## P4：网络策略增强

已完成：

- `GOLAND_WORKSPACE_NETWORK=isolated` 通过 iptables owner 规则阻断非 loopback egress。

待完成：

- 目标域名/CIDR allowlist。
- 代理模式（HTTP(S)_PROXY + 强制 egress proxy）。
- 插件级网络权限声明。
- 网络策略变更的审计和 UI 提示。

## P5：前端状态边界继续拆分

已完成：

- `useWorkspaceLSP`：LSP client 生命周期。
- `useFileSave`：保存、ETag 冲突、草稿清理。
- `IDE.tsx` 已从 800 行降到 696 行。

待完成：

- 将 tabs / restore / URL / drafts 抽成 workspace session store。
- 将命令注册、菜单和快捷键从 IDE 组件进一步解耦。
- 为插件贡献建立独立 host 边界，避免插件状态变化触发整个 IDE 重渲染。
- 增加大工作区、多 tab、多插件场景的 render/perf 测试。

## P6：运维与告警

已完成：

- `/api/health`：isolation、network、cgroup、plugin hosts、workspace processes、disk capacity。
- `/api/admin/metrics`：plugin hosts、workspace processes、terminals、LSP、tasks、debug/browser sessions、goroutines、disk。
- 空闲 plugin host 回收、进程回收、父进程死亡信号。

待完成：

- Prometheus 告警规则示例（磁盘、host 失败、进程数、session 泄漏）。
- 请求级 trace / OpenTelemetry。
- 审计 UI。
- 备份恢复演练脚本。
- 生产部署 checklist 自动化。

## 当前明确边界

- 控制面是单节点；没有 HA。
- 磁盘配额尚未实现硬限制。
- 网络隔离是可选 egress firewall，不是 syscall sandbox。
- 插件是管理员安装的可信代码；原生前端拥有页面权限。
- 浏览器 CDP、外部数据库插件在网络 isolated 模式下需要额外放行策略。
