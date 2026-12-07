# Changelog

## 1.0.2

修复客户端半边完全不加载的问题（1.0.0 起一直存在）：

- `client.js` 的 `__ModuleLoader__.load` 注册 id 由 `dsh-purge` 改为完整包名 `@manbaout-08/dsh-purge`。宿主 loader 按 manifest 包名作为模块 id，短名查不到 factory，`apply()` 从不执行——桌面端表现为「⋯」菜单里没有「彻底删除」两项，手机端 dsh-go 表现为整页停在启动页并报 `Failed to load plugins`。感谢 @Range12138-L（#1）与 @lzw2025cn 的复现与定位。
- 新增 `scripts/verify-bundle.mjs`，在 `prepublishOnly` 中校验 bundle id 与 `package.json` 的 name 一致，防止再犯。
- `repository` / `homepage` / `bugs` 指向真实仓库 `Jackson-118/dsh-purge`（原为不存在的 `Manbaout-08/dsh-purge`）。
- README 安装路径改为带 scope 的 `node_modules/@manbaout-08/dsh-purge`，并补上 patch 行必须使用完整包名的说明与排错一节。
- `dsh.client` 补 `immediately: true`，与随包宿主行同步加载。

## 1.0.1

- 移除 README 中指向不存在截图的占位图片（npm 页面不再显示破图）
- 不再打包 docs/ 下的内部说明文件

## 1.0.0

首个公开版本。

- 会话行「⋯」菜单新增「彻底删除会话」「彻底删除所在工作区」
- 新增 `/purge` 命令：`session` / `workspace` / `workspace-of` / `here`
- 工作区删除走宿主 `WorkspaceRegistry.delete()`，侧栏即时更新
- 会话删除：删日志目录 + `detachSession` + `archiveSession` 隐藏（核心无删除会话 API）
- 删除前检查活动工作，有任务在跑时拒绝执行、不删任何文件
- 自绘对话框：显示目标名称、Esc 关闭、进度与失败原因可见
- 删除会话不再刷新页面；仅删除工作区时刷新一次以清理陈旧选中状态
