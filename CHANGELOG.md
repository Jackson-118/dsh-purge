# Changelog

## 1.0.3

- **不再闪屏**：原来一次删除会连开三个全屏遮罩（确认 → 进行中 → 结果），每次开关都会让屏幕「暗—亮」跳一下，删工作区还额外 `window.location.reload()` 整页刷新。现在全程只有一个遮罩、一个卡片，在同一张卡里就地切换「确认 → 进度 → 结果」，结束只关闭一次；`reload()` 已删除，侧栏由 `WorkspaceRegistry` 的内存状态即时更新。
- **UI 重做**：圆角卡片、状态图标、细进度条、`min-height` 防止文案变化时高度跳动、`prefers-reduced-motion` 与窄屏（≤520px，贴底弹层 + 42px 按钮）适配。手机 dsh-go 与桌面是同一份 `client.js`，两端一致。
- **菜单项保持原样**：仍是会话行「⋯」里的两条 slot 行（id `dsh-purge.delete-session` / `dsh-purge.delete-workspace`，order 500 / 510，首项带分隔线，文案不变），1.0.2 怎么显示，1.0.3 就怎么显示。
- **「未分组」不再报「删除失败」**：先用 DSH 自带的「删除工作区」把组删掉，会话会掉进「未分组」，此时再点「彻底删除所在工作区」原来会硬报错「这个会话没有归属的工作区」。「未分组」本来就不是工作区，所以现在改成先探测：仍在某个工作区里 → 正常删该工作区；已经掉进「未分组」→ 弹「清空『未分组』？」并告诉你有几个会话，确认后清空整个未分组；未分组里已经空了 → 只弹一条「这里已经没有会话了」，不给删除按钮。清空只动「不属于任何工作区」的会话，别的组一个都不碰。
- **图标对齐**：`! / ✓ / ×` 原来是字体字符，基线导致在圆里偏下偏左；改成内联 SVG 路径，几何居中，任何字号/主题下都不会歪。
- **状态转换动画**：确认 → 进度 → 结果不再是「瞬间换字」。图标换形时圆点缩放弹一下并向外扩一圈光晕；`✓ / ×` 用 SVG `pathLength` 描边一笔画出来；标题和正文交叉淡出淡入（110ms 出 / 200ms 进，新状态会取消旧过渡，不会被过期文案覆盖）。**卡片高度跟着正文行数平滑伸缩**：先把当前高度锁成 px，换文案后量出新高度再过渡 300ms，所以「文字从多变少、从少变多」是滑过去的，不是一下子缩一截。进度条从卡片中间挪到**顶沿的流光**（绝对定位，不占布局），切状态时正文不位移。进度态至少停留 420ms；文案更新另有 160ms 兜底定时器，窗口最小化或动画被节流时也不会卡在旧状态。
- **文字对齐**：正文左边缘和标题对齐（36px 缩进，窄屏 34px），图标圆与标题首行居中；三态共用同一套间距，切换时不出现元素位移。
- **删除链路换成 HTTP 桥**：宿主新增 `POST /dsh-purge/session`、`POST /dsh-purge/workspace`、`POST /dsh-purge/workspace-probe`、`POST /dsh-purge/ungrouped`（`{ id, by:'session' }` 可直接按会话找所属工作区），客户端按 `document.baseURI` 相对路径请求，桌面 `dsh-app://app/` 与手机带部署前缀的地址都能命中。
- **真删更彻底**：会话删除同时清掉 `storages/session_projcache/sessions/<id>.json` 投影缓存；运行中的会话先按普通归档尝试，被 `WorkspaceActiveSessionError` 拒绝时才带 `stopActivity` 重试（用户已确认删除，不再默默保留）。
- **错误信息可读**：桥接未就绪会明确提示「宿主桥接未就绪，请重启 DSH 后重试」，而不是静默无反应。
- **一次点掉，不用删两遍**：原来删工作区要点两次——第一次会话文件删了、注册记录也调了 `WorkspaceRegistry.delete()`，但侧栏那一行要等宿主推 `remove` 帧才消失，常常慢半拍甚至丢帧，用户看到的还是「组还在」。现在改成两拍：宿主先把文件清掉并把工作区 id 回给客户端，客户端紧接着用自己的 Workspace 服务删注册记录，侧栏在结果弹窗变形的同时就把行撤掉，一次确认就干净。同时补了兜底：`WorkspaceRegistry.delete()` 返回 `false`（内存实体缓存里没有这个 id）或直接抛错时，改用持久化文件把记录、排序、归档/置顶残留一起清掉，不再出现「报成功但其实没删」。用于标记该支路的 `filesOnly` 参数只在客户端拿得到 Workspace 服务时启用，拿不到就退回原来的一次性整删，行为不会更差。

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
