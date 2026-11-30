# js-reverse-ops

`js-reverse-ops` 是一个面向 Codex 的高强度 JavaScript 逆向技能包，目标不是“读懂一点混淆代码”，而是把一个真实站点或前端目标，从页面探测、运行时取证、混淆剥离、签名恢复，一路推进到可复现的 Node / Python 回放交付。

> 面向真实浏览器目标的逆向工作流，强调运行时真相、证据落盘、可复跑交付。

## 安装
[5 分钟上手教程](TUTORIAL.md)——用健身房目标当安全教具，走完四阶段。



```bash
# Claude Code（plugin marketplace 方式）
/plugin marketplace add DQmyth/js-reverse-ops
/plugin install js-reverse-ops@js-reverse-ops

# 或通用 Agent Skills 方式（npx skills）
npx -y skills add DQmyth/js-reverse-ops

# 或直接 git clone（任何支持 SKILL.md 的 agent 均可）
git clone https://github.com/DQmyth/js-reverse-ops ~/.agents/skills/js-reverse-ops
```

依赖：Node.js >= 18、Python 3 + requests；调试 Chrome（CDP 9222）可选，仅运行时取证需要。

`scripts/` 下的每个脚本都支持 `--help`：用法打印到 stdout、退出码 0，且不执行任何其他动作（v1.9.10）——不确定参数时先问它，不要猜。

## 项目摘要

- 定位真实请求，而不是停留在静态猜测
- 优先恢复字段来源，而不是只抄最终参数
- 产出可复核 artifact，而不是一次性聊天结论
- 支持从页面分析一路落到 Node / Python replay

## 和普通逆向资料的区别

多数逆向资料停在"这段代码做了什么"或"这里能打出 sign"。js-reverse-ops 是一条工程化管线：

- **四阶段 + 硬门闩**：`Locate → Runtime → Recover → Replay`，每阶段有进入/退出的证据条件、时间盒和回退链——运行时真相未取齐就不进回放，卡关按序回退而不是硬磕
- **verbatim 执行哲学**：浏览器 JS 本地复现不手抄算法，让目标代码原样跑在精确 stub 的沙箱里，配进程内校准 oracle——组合式环境门控（IV 每词三值门控、每字符编码分支）靠手写移植永远会漏分支
- **误诊免疫体系**：16 条真实踩坑提炼的误诊模式（M1–M15 及两条变体；最早一批是时间派生串、200 假数据迷阵、定时器自检、宿主 eval 泄漏、类源码泄漏、随机 IV 判别、helper 陷阱、执行面指纹），每条附"表象 → 快速证伪 → 真因"，且配可执行判定工具
- **证据落盘**：每次 run 产出 evidence/claim-set/risk-summary/misdiagnosis-checklist/provenance/replay-status 全套 artifact，结论分级 verified/inferred/unknown
- **越用越强**：pattern 结果遥测回流排名权重；实战症状一键收割为审阅制回归用例草稿

## 独有能力（同类工具中目前未见的形态）

- **逆向健身房（capability gym）**：为每个误诊模式合成一个自包含挑战目标，用标准配方端到端求解并断言"错误路径必须按文档失败"——对**解题能力本身**做回归测试，而不是只测代码。11 个挑战一键跑（m1-m8 + fallback-data 门 + 行为遥测门 + 四合一复合）：
  ```bash
  node scripts/gym_generate_targets.js --out gym-targets && node scripts/gym_run.js
  ```
- **分歧自动判定器**：喂入多次运行捕获（时钟 + 密钥串），自动分类随机 IV / 时间派生 / 定时器自检 / 真环境门控；`--plan` 先给出有序对照实验计划再动手
- **JSVMP catch 钩子**：一条命令让字节码 VM 记录所有被吞异常，区分"异常"与"静默分支"
- **文件是什么，按结构判定；拆包不靠解析器**：`inspect_obfuscation_family.js` 按工具实际产出的结构判断——javascript-obfuscator 字符串表（布局与纯文本 / base64 / rc4）、控制流平坦化、经典 eval 打包壳、webpack 4/5 包与 chunk 文件、esbuild 式的模块包装（`wrapped-module-bundle`：esbuild 与 bun 都会写出 `__commonJS` / `__esm` 这套助手，家族按布局命名，谁打的只在看到该工具自己的标记时才说）、browserify 包、包在 webpack 包里的 esbuild 依赖——测试以 60 个文件核对它；`unbundle.js` 把模块都在一个文件里的包、或主包连同它加载的 chunk 文件（带 `runtimeChunk` 的连同 runtime 文件），拆成每模块一个文件、运行结果与输入一致的目录（webpack 4.47 / 5.113 的生产、开发、ES 模块、懒加载 chunk、共享 chunk、runtimeChunk 形态，browserify 17，esbuild 0.27 包着一个 webpack 包，以及一个不是本仓库构建的包——esprima 的发行文件，拆出的树解析出的 AST 与原包相同）
- **认得当前语法的清洗管线，回读不过就不落盘**：`run_ast_pipeline.js`（acorn + astring）在 `?.`、`??`、类字段、BigInt 上照样折叠、剪枝、拆序列、内联；十二个 pass 各有样本钉住；注释原样保留；印出的文件回读不回原树就拒绝写出、不落盘。已安装包里的 9 个真实包（含一个 3.2 MB 的 ES 模块）全部清洗通过，清洗前后探针结果一致；另有一条属性测试每次清洗 40 个随机程序、逐一比对输出与注释
- **三层测试 + 双评估**：unit/property/integration（node:test，不引入测试框架；被测工具依赖 acorn / astring / estraverse 三个各自零依赖的小包，`npm install` 即装，webcrack 为可选依赖），property 层用随机参数验证生成器铁律不变量；另有 50 项公开回归 benchmark 与 24 条触发评估——`make check` 一键全绿
- **发布安全门**：导出白名单 + 敏感词扫描（含端到端拦截测试：种入脏内容导出必须失败）+ 跨运行稳定 total 验收标准
- **零依赖执行面**：内置 CDP minibrowser（list/new/eval/capture）与 harness 脚手架生成器（vm/jsdom × call/handler/click），无任何 MCP 也能完成最小闭环；装了社区逆向 MCP 时自动形成"执行面 + 方法论"分工
- **反爬门分诊与求解路由（真站实测）**：`cf_gate_triage.js` 双维度分诊——CF 拦截档位（L0-L3b，判"能否取页"）+ 验证码组件家族（turnstile/recaptcha/hcaptcha/geetest/命名滑块，判"什么守提交"）；配套 L0-L3 求解阶梯（头集 → curl_cffi → cf_clearance 一次获取+纯 HTTP 复用 → 感知门外接 CV）
- **纯算交付原则**：默认零浏览器交付（Node verbatim / WASM verbatim / 纯 HTTP），浏览器只做采样与交叉验证；误诊模式库 M1–M15 及两条变体，含 hook 自污染、诱饵数据门、聚合口径失配、手敲转录输入毒化结论等实战新坑
- **WASM/混淆工具族**：字符串表恢复（引擎为 webcrack，可选依赖）与免依赖的运行时解码（纯字符串 / base64 表，含 webcrack 解不开的 2019 布局）、经典 eval 打包壳剥离、WASM 签名 harness 生成器（嵌入 VM 不逆、verbatim 直跑）、observer-free 目标内注入采样
- **reCAPTCHA 求解梯级（端到端实测）**：官方 demo 3/4、真实 2.5KB token、7-10s/轮，`verify_recaptcha_capability.py` 以页面真值口径复跑

## 使用场景

- 前端签名、动态 cookie、token、nonce、加密参数分析
- 依赖浏览器状态、首屏 bootstrap、事件链路的目标
- 压缩包、字符串表、VM 壳、模块图、wasm 混合体
- 需要把逆向结果整理成可维护工具链的团队场景

它适合这类任务：

- 接口 `sign`、`token`、`nonce`、加密参数、动态 cookie 无法直接静态看出来
- 页面依赖浏览器运行时、首屏 bootstrap、延迟加载、闭包状态、事件链路
- 代码是压缩包、VM 壳、字符串表、eval 包裹、模块图、wasm 混合体
- 你不只想“分析一下”，而是要拿到一套可验证、可复跑、可交付的结果

## 强项

- 运行时优先：先找真实请求、真实调用链、真实字段来源，而不是靠猜
- Hook 优先：优先用 hook、预注入、请求关联，少走低效断点翻帧
- 证据驱动：所有结论尽量落盘成 artifact，而不是停留在聊天结论
- 逆向全链路：覆盖 `Locate`、`Runtime`、`Recover`、`Replay` 四个阶段
- 交付导向：目标是产出可重放的脚本、证据包、风险摘要、回放脚手架
- 表现层还原：不只处理 transport 和 signer，也能处理响应进浏览器后的 DOM 筛选、样式干扰、可见层重排
- 动态字体解码：能处理 accepted 响应里临时下发的 `woff/ttf` 字体，把页面局部字形重新映射成数字或符号
- bootstrap token 链：不仅看最终 signer，也会还原首屏阶段性 digest、包装 cookie、最小 acceptance 合同和有效窗口
- 迭代脚本预热链：能识别“同一个接口先回脚本、执行后再回数据”的 live 演进，不会被过时的第二接口假设带偏
- server-time wasm signer：能处理“先拿服务端时间，再把 `page|t` 喂给 wasm 或模块 signer”的链路
- runtime digest patch：能识别函数名像标准 `SM3/MD5`、但浏览器实际跑的是改造版 digest 分支的目标，并把补丁收成最小本地 JS helper
- 运行时 bundle signer：能从大 bundle 里只抽最小 helper，本地重放自定义 `btoa`、`md5` 或桥接函数
- fresh-reload 阶梯挑战：能处理“首轮 signer 先验真，再把上一步结果当下一步 key” 的多阶段链路
- 同页多轮 signer：能处理“首轮可复现、后续轮次必须带着前轮状态回放” 的 stateful signer 链路
- H5 壳页 API 转向：能处理桌面页不稳、但移动端或 app 头能落到壳页，再从运行时路由和 request wrapper 反推出稳定 JSON API 的目标
- transport 分层：能区分是 signer 错，还是 HTTP/2 / 客户端画像这一层才是真正门槛
- verify/data 分流：能处理 verify 响应不可靠、但数据接口才是最终放行判据的 challenge 链
- 明面请求诱饵识别：能处理页面表面只有一个简单请求、但真实放行点在隐藏 token 合同里的目标
- 网格验证码匹配：能处理 `3x3` 一类小网格点击题，把 challenge 图拆成格子后做目标到格子的最小代价匹配

## 对标工具链

`js-reverse-ops` 不试图替代所有专用工具，而是把它们收进可验证的工作流里：

- 先找 source map、原始模块或真实运行时请求，避免把时间花在可绕过的混淆层
- 用 `scripts/recover_string_table.js` 处理 obfuscator.io 字符串表（引擎是 webcrack，本仓库的可选依赖，`npm install` 即装；需要 Node 22 或 24；退出码 1 表示表没解开且不留输出文件）；没有 webcrack、或表与程序分不开时，纯字符串 / base64 表用 `scripts/decode_string_array_runtime.js`
- 用 `scripts/decode_eval_wrapper.js` 剥离经典的 `eval(function(p,a,c,k,e,d){…})` 打包壳。webpack / browserify 产物用 `scripts/unbundle.js` 拆：主包在运行时加载 chunk 文件的，把它请求的 chunk 文件跟在主包后面一起传入，合成一棵树（webcrack 2.16 在 1.8.7 复查时拆开了 browserify 产物、对 webpack 5 产物没有返回模块，所以不用它）
- 用 `wakaru` 做现代压缩输出的可读化和语法归一
- 用 `ast-grep`、Babel、`recast` 做小范围、可审计 AST 改写
- 只有在脱敏后，才考虑用 `humanify` 或其他 LLM 工具恢复变量名

看到 bundler 产物时（用仓库自带的样例即可原样试一遍）：

```bash
# 这个文件是什么、下一步用哪个工具
node scripts/inspect_obfuscation_family.js tests/fixtures/static-toolchain/split-webpack-5/main.js

# 模块都在本文件里的包：直接拆
node scripts/unbundle.js tests/fixtures/static-toolchain/webpack-5.production.js --out /tmp/tree
node /tmp/tree/runtime.js          # 输出与 node tests/fixtures/static-toolchain/src/entry.js 相同

# 运行时加载 chunk 的包：主包在前、chunk 文件在后，合成一棵树
node scripts/unbundle.js tests/fixtures/static-toolchain/split-webpack-5/main.js \
  tests/fixtures/static-toolchain/split-webpack-5/lazy-a.js tests/fixtures/static-toolchain/split-webpack-5/lazy-b.js --out /tmp/tree-split
node /tmp/tree-split/runtime.js    # 输出与 node tests/fixtures/static-toolchain/srcsplit/entry.mjs 相同
```

这些工具只负责降低阅读成本。最终结论仍然要回到浏览器观测、字段来源、证据包和 replay 验证。

## 能做什么

- 定位真实业务请求、隐藏路由、签名字段、关键 cookie 来源
- 从浏览器运行时抓取请求参数、局部变量、调用栈、hook 证据
- 处理混淆包、字符串表、VM 调度器、模块加载链、wasm 邻接逻辑
- 生成 replay scaffold，把浏览器逻辑搬到 Node 或 Python
- 分诊 Cloudflare/人机验证门（档位 + 组件家族），按阶梯路由到纯算或外接求解
- 产出标准化证据目录，方便后续复核、交接和持续迭代

## 能力矩阵

| 方向 | 覆盖能力 |
| --- | --- |
| 请求恢复 | 接口定位、签名字段恢复、关键参数来源追踪 |
| 运行时取证 | hook 方案、预注入、调用栈、局部变量、请求关联 |
| 静态恢复 | 压缩包拆读、字符串表恢复、eval 剥离、VM 语义标注 |
| 混合目标 | 模块图、wasm 邻接逻辑、首屏 bootstrap、延迟加载 |
| 交付输出 | Node / Python 回放脚手架、证据目录、风险摘要、流程产物 |
| 反爬门 | CF 档位+验证码家族双维分诊、L0-L3 求解阶梯路由、clearance 生命周期纪律、reCAPTCHA 外接 CV 求解（实测） |

## 典型工作流

### 1. 先找真实请求

- 本地 JS：`triage_js.sh -> extract_iocs.js -> extract_request_contract.js`
- HTML 页面：`profile_page_family.js -> extract_page_contract.js`
- 浏览器目标：先确认浏览器与 MCP 桥接健康，再抓运行时证据

### 2. 再确认字段来源

- 先判断字段是在静态代码里可见，还是只能在运行时产生
- 优先使用 hook、预注入和请求相关调用链，而不是一上来断点硬翻
- 对关键字段保留可复核的 artifact，而不是只保留口头结论
- 如果响应已经 accepted 但页面显示仍然难以解释，继续追页面端的 post-response 渲染代码，确认是否存在隐藏 class、可见层筛选、重排后的 DOM 顺序
- 如果响应里已经带了动态字体或字形实体，不要先猜 transport，先把当前页唯一字形集合和页级映射收出来

### 3. 最后产出可交付结果

- 需要阅读性：走 `Recover`
- 需要浏览器真相：走 `Runtime`
- 需要离线重放：走 `Replay`
- 需要阶段衔接和标准化目录：走 bundle / report / scaffold 输出

## 常用脚本速查

| 目的 | 脚本 |
| --- | --- |
| JS 初步分诊 | `scripts/triage_js.sh` |
| IOC 提取 | `scripts/extract_iocs.js` |
| 请求契约提取 | `scripts/extract_request_contract.js` |
| 页面家族识别 | `scripts/profile_page_family.js` |
| 页面契约提取 | `scripts/extract_page_contract.js` |
| AST 清洗管线 | `scripts/run_ast_pipeline.js` |
| 静态真值门禁 | `scripts/assess_static_recovery_truth.js` |
| 文件是什么：javascript-obfuscator 字符串表 / webpack（4/5）或 browserify 包 / webpack chunk 文件 / eval 壳，按结构特征判定，并给出下一步工具；包在运行时还会加载其他 chunk 时会说明 | `scripts/inspect_obfuscation_family.js` |
| 拆包（webpack 4/5 与 browserify；运行时加载 chunk 的包把 chunk 文件一起传入，合成一棵树；带 `runtimeChunk` 的把 runtime 文件放第一个；ES 模块形态得到 `runtime.mjs`；单个 chunk 文件也能拆；esbuild 包着一个 webpack 包的也能拆）：每模块一个文件、原文不变，拆出的目录运行结果与输入文件一致。只给一个会加载 chunk 的主包、或一个文件里有多个包，都会被拒绝（退出 1，不写目录）；缺的 chunk 文件会点名 | `scripts/unbundle.js` |
| 字符串表恢复（webcrack 引擎，可选依赖） | `scripts/recover_string_table.js` |
| 字符串表运行时解码（纯字符串 / base64；rc4 与无法分离的表会拒绝） | `scripts/decode_string_array_runtime.js` |
| CF/验证码门分诊 | `scripts/cf_gate_triage.js` |
| 清障并取得可复放的 clearance | `scripts/cf_clearance_harvest.py` |
| 用 clearance 抓取同站其它 URL | `scripts/cf_fetch_with_clearance.py` |
| 零浏览器交付审计 | `scripts/audit_browser_free.py` |
| reCAPTCHA 能力实测 | `scripts/verify_recaptcha_capability.py` |
| WASM 签名 harness 生成 | `scripts/scaffold_wasm_verbatim.js` |
| 目标内注入采样（observer-free） | `scripts/sample_via_fetch_injection.js` |
| 模块图追踪 | `scripts/trace_module_graph.js` |
| Hook 方案脚手架 | `scripts/scaffold_hook_profile.js` |
| 反检测 profile 选择 | `scripts/select_anti_detection_profile.js` |
| Playbook 自动 runner | `scripts/run_playbook.js` |
| 交付产物校验 | `scripts/validate_delivery_artifacts.js` |
| 下一步动作推荐 | `scripts/recommend_next_action.js` |
| 能力评分报告 | `scripts/generate_capability_scorecard.js` |
| 市场差距评分 | `scripts/generate_market_gap_scorecard.js` |
| 外部矩阵对比 | `scripts/compare_external_skill_matrix.js` |
| Browser MCP 烟测计划 | `scripts/plan_browser_mcp_smoke.js` |
| Browser MCP 烟测记录校验 | `scripts/verify_browser_mcp_smoke_record.js` |
| Browser MCP 交付闭环 | `scripts/run_mcp_delivery_loop.js` |
| 跨域 handoff 校验 | `scripts/validate_domain_handoff_record.js` |
| Replay 失败诊断 | `scripts/diagnose_replay_failure.js` |
| Replay 客户端生成 | `scripts/generate_replay_delivery_client.js` |
| Replay 客户端校验 | `scripts/validate_replay_delivery_client.js` |
| 发布风险解释 | `scripts/explain_public_release_risk.js` |
| 单命令 CLI | `scripts/jsro.js` / `jsro` |
| 本地一键安装 | `scripts/install_local.sh` |
| 一键发布流程 | `scripts/publish_release.sh` |
| 公开版自检 | `scripts/check_public_release.sh` |

## 命令速查

```bash
# 本地 JS
node scripts/js_reverse_ops.js target.js
bash scripts/triage_js.sh target.js
node scripts/extract_iocs.js target.js
node scripts/extract_request_contract.js target.js

# HTML 页面
node scripts/js_reverse_ops.js page.html
node scripts/profile_page_family.js page.html
node scripts/extract_page_contract.js page.html

# 已有现象描述或失败日志
node scripts/map_case_to_pattern.js notes.md
node scripts/run_playbook.js target.js --notes notes.md --out runs/current
node scripts/validate_delivery_artifacts.js runs/current
node scripts/recommend_next_action.js runs/current

# 公开 benchmark
node scripts/run_public_benchmarks.js
node scripts/generate_capability_scorecard.js
node scripts/compare_external_skill_matrix.js --json
node scripts/select_anti_detection_profile.js --symptoms "navigator webdriver canvas webgl user-agent client hints differ" --json
node scripts/select_anti_detection_profile.js --symptoms "localStorage seed cookie write order bootstrap state" --json
node scripts/validate_domain_handoff_record.js --record examples/sample-domain-handoff-record.json --json --strict
node scripts/validate_domain_handoff_record.js --record examples/sample-packet-domain-handoff-record.json --json --strict
node scripts/validate_domain_handoff_record.js --record examples/sample-mobile-domain-handoff-record.json --json --strict
node scripts/validate_domain_handoff_record.js --record examples/sample-native-domain-handoff-record.json --json --strict
node scripts/validate_domain_handoff_record.js --record examples/sample-debugger-domain-handoff-record.json --json --strict
node scripts/validate_domain_handoff_record.js --record examples/sample-proxy-rpc-domain-handoff-record.json --json --strict
node scripts/plan_browser_mcp_smoke.js --server-family chrome_devtools_mcp --json
node scripts/verify_browser_mcp_smoke_record.js --record examples/sample-browser-mcp-execution-record.json --json
node scripts/verify_browser_mcp_smoke_record.js --record examples/sample-playwright-mcp-execution-record.json --server-family playwright_mcp --json
node scripts/verify_browser_mcp_smoke_record.js --record examples/sample-browser-tools-mcp-execution-record.json --server-family browser_tools_mcp --json
node scripts/run_mcp_delivery_loop.js examples/sample-target.js --notes "XMLHttpRequest.open rewrites URL global token missing" --out tmp/mcp-loop --record examples/sample-browser-mcp-execution-record.json --json
node scripts/recommend_next_action.js tmp/mcp-loop --json
node scripts/plan_static_toolchain.js examples/sample-sourcemap-bundle.js --json
node scripts/diagnose_replay_failure.js --replay-record examples/sample-replay-divergent-record.json --notes "accepted request but observed error shape" --json
node scripts/generate_replay_delivery_client.js --record examples/sample-replay-record.json --out tmp/replay-client --json
node scripts/validate_replay_delivery_client.js tmp/replay-client --json
node scripts/diagnose_replay_failure.js --replay-record examples/sample-replay-transport-403-record.json --notes "403 in script while browser succeeds; compare client profile" --json
node scripts/diagnose_replay_failure.js --replay-record examples/sample-replay-crypto-mismatch-record.json --notes "signature mismatch and token mismatch after request contract parity" --json
node scripts/diagnose_replay_failure.js --replay-record examples/sample-replay-ttl-expired-record.json --notes "ttl and timestamp expired; freeze server time before replay" --json
node scripts/assess_static_recovery_truth.js --original examples/sample-static-decoy.js --json
node scripts/assess_static_recovery_truth.js --original examples/sample-static-readable-wrong.js --runtime-evidence examples/sample-static-runtime-divergence.json --json
node scripts/explain_public_release_risk.js --json --strict
node scripts/jsro.js benchmark

# 本地安装
bash scripts/install_local.sh

# 发布检查 / 可选发布
bash scripts/publish_release.sh

# 公开仓库自检
bash scripts/check_public_release.sh
```

## 发布安全边界

公开仓库只应该包含通用脚本、脱敏样例、模板、playbook 和 reference。同步 GitHub 前必须确认：

- `tmp/`、`__pycache__/`、`.pyc`、本地 benchmark 输出没有被 git 跟踪
- 私有站点名、真实 cookie/token/session、客户路径、绝对用户目录没有进入公开内容
- LLM 重命名或云端工具处理过的代码已经脱敏，且只保留必要片段
- `node scripts/explain_public_release_risk.js --json --strict` 没有发现 tracked 高/中风险文件
- `bash scripts/check_public_release.sh` 已通过

## 快速上手

如果你的目标是一个本地 JS 文件：

```bash
node scripts/js_reverse_ops.js <target.js>
bash scripts/triage_js.sh <target.js>
node scripts/extract_iocs.js <target.js>
node scripts/extract_request_contract.js <target.js>
```

如果你已经有一段现象描述、hook 摘要或失败日志：

```bash
node scripts/map_case_to_pattern.js <notes.md>
node scripts/js_reverse_ops.js <target.js> --notes <notes.md>
node scripts/run_playbook.js <target.js> --notes <notes.md> --out runs/current
```

如果你的目标是一个下载下来的 HTML 页面：

```bash
node scripts/js_reverse_ops.js <page.html>
node scripts/profile_page_family.js <page.html>
node scripts/extract_page_contract.js <page.html>
```

如果你的目标依赖浏览器运行时：

```bash
python3 scripts/check_js_reverse_ops_deps.py
bash scripts/start_debug_browser.sh
bash scripts/check_debug_browser.sh
```

如果你想确认公开包的核心能力没有退化：

```bash
node scripts/run_public_benchmarks.js
node scripts/generate_capability_scorecard.js
node scripts/generate_market_gap_scorecard.js
bash scripts/check_public_release.sh
```

如果你想一键安装到 Codex skill 目录：

```bash
bash scripts/install_local.sh
```

如果你通过 npm 或本地 package bin 使用：

```bash
jsro route examples/sample-target.js
jsro run examples/sample-target.js --notes examples/sample-notes.md --out runs/current
jsro benchmark
```

如果你想走一键发布流程：

```bash
bash scripts/publish_release.sh
bash scripts/publish_release.sh --version 0.1.15 --message "Release v0.1.15" --tag --push
```

然后再根据 `SKILL.md` 和 `references/stages/` 里的分阶段路线，进入 `Locate`、`Runtime`、`Recover` 或 `Replay`。

## 推荐阅读顺序

如果你第一次接触这个仓库，建议按这个顺序看：

1. `README.md`
2. `SKILL.md`
3. `references/task-types.md`
4. `references/stages/locate.md`
5. `references/stages/runtime.md`
6. `references/stages/recover.md`
7. `references/stages/replay.md`
<!-- BEGIN PLAYBOOK_READ_ORDER -->
8. `playbooks/accepted-response-hidden-dom.md`（如果目标已经 accepted，但页面可见值仍然混乱）
9. `playbooks/embedded-runtime-font-mapping.md`（如果 accepted 响应通过字体字形来编码数字或符号）
10. `playbooks/bootstrap-digest-ladder.md`（如果目标依赖短生命周期 bootstrap token 链和包装 cookie）
11. `playbooks/iterative-script-warmup-same-endpoint.md`（如果同一接口先回脚本、执行后再回数据）
12. `playbooks/server-time-gated-wasm-signer.md`（如果 signer 依赖服务端时间和 wasm）
13. `playbooks/patched-runtime-digest-branch.md`（如果函数名看起来像标准哈希，但浏览器实际跑的是改造版 digest 分支）
14. `playbooks/runtime-bundle-signer-extraction.md`（如果只需要从大 bundle 里抽一个最小 runtime helper）
15. `playbooks/xhr-open-url-rewrite-runtime-replay.md`（如果最终签名不在全局变量里，而是在 XHR.open 阶段被注入 URL）
16. `playbooks/transport-profile-ladder.md`（如果同样的可见请求合同在不同客户端下命运不同）
17. `playbooks/lenient-verify-data-gate.md`（如果 verify 响应噪声很大，但数据接口才是真正放行口）
18. `playbooks/decoy-page-request-hidden-token-gate.md`（如果页面表面请求很简单，但真实放行还依赖一个隐藏 token 合同）
19. `playbooks/grid-challenge-template-matching.md`（如果 challenge 是固定小网格点击题）
20. `playbooks/fresh-reload-seeded-signer-step-key-ladder.md`（如果目标必须 fresh reload、首轮验真 signer、并把上一步结果当下一步 key）
21. `playbooks/same-page-prior-round-signer-replay.md`（如果首轮能过，但后续轮次必须按同页顺序回放前轮状态）
22. `playbooks/mobile-shell-api-pivot.md`（如果桌面页常触发校验，但移动端或 app 头能落到壳页并通过 JSON API 取数）
23. `playbooks/env-gated-crypto-differential.md`（如果沙箱算出的 token 与浏览器不一致、服务端只认浏览器结果）
24. `playbooks/browser-assisted-token-replay.md`（如果 token 每次都变但服务端接受复用，浏览器算 token、Python 管交付）
25. `playbooks/jsdom-native-vm-differential.md`（如果 signer 藏在自定义 VM 里且需要无浏览器的本地 oracle）
26. `playbooks/short-ttl-inline-proxy.md`（如果 token 几秒就过期，本地算完再发必然失败）
<!-- END PLAYBOOK_READ_ORDER -->

这样可以先建立总览，再进入阶段化执行细节。

## 新手路径

如果你是第一次真正用这套 skill 做任务，建议只走这一条最短路径：

1. 先拿一个本地 JS 或 HTML 目标做静态分诊
2. 跑 `extract_iocs.js`、`extract_request_contract.js` 或 `extract_page_contract.js`
3. 如果静态看不清，再进入浏览器运行时
4. 只在需要时再碰 AST 清洗、VM 语义恢复、回放脚手架

不要一开始就同时做 hook、断点、AST 清洗、环境补丁。先收紧目标，再升级工具。

## 仓库结构

- `SKILL.md`：技能入口、路由原则、执行规则
- `references/`：阶段文档、方法论、规则、策略说明
- `scripts/`：提取、归一化、取证、回放、报告生成脚本
- `assets/`：模板、预设、配置资产

## 公开质量门槛

公开包内置了 `assets/public-benchmark-cases.json` 和 `scripts/run_public_benchmarks.js`，用于验证：

- case pattern memory 能把通用现象映射到正确 playbook
- `js_reverse_ops.js --notes` 能按观察笔记改写路由
- `run_playbook.js` 能把 playbook 路由落成 run directory 和 hook scaffold
- `recommend_next_action.js` 能从 run directory 的 readiness、replay、risk 和 capture gap 中选出下一条最小命令
- `generate_replay_delivery_client.js` 能从 accepted replay record 生成脱敏 Node / Python replay 客户端模板
- `validate_replay_delivery_client.js` 能校验 replay client 的语法、manifest 安全边界和默认脱敏 base URL
- `explain_public_release_risk.js` 能解释 HAR/PCAP、token、绝对路径和生成目录等发布风险
- `compare_external_skill_matrix.js` 能把外部工具压力转成机器可读的能力矩阵和补强优先级
- `select_anti_detection_profile.js` 能把 navigator/TLS/client hint/storage/cookie 症状映射到最小 observation profile，且不把 profile 选择提升为 signer 或 replay 证明
- `plan_static_toolchain.js` 能优先识别 `sourceMappingURL`、inline source map、`sourceURL` 和 `X-SourceMap` 线索，先恢复原始源码再进入 AST 清洗
- `validate_domain_handoff_record.js` 能严格校验 WASM/packet/mobile/native/debugger handoff 是否保留了具体边界 artifact，且不会把跨域发现提升为 JS replay 证明
- `plan_browser_mcp_smoke.js` 和 `verify_browser_mcp_smoke_record.js` 能把 Chrome DevTools、Playwright、browser-tools 等不同 browser MCP server family 转成 planned/observed smoke checks，且不把未执行动作当作 observed evidence
- `assess_static_recovery_truth.js` 能防止可读静态恢复结果在没有 runtime/replay 证据时被提升为 verified behavior
- `diagnose_replay_failure.js` 能区分 accepted response-shape divergence、403 transport profile、crypto/token mismatch 和 TTL/time-window 过期
- 基础 HTML / JS 分诊路径仍然可用

`scripts/check_public_release.sh` 会自动执行这些 benchmark，并同时做敏感信息扫描和 release risk 审计。

## 自动 Runner

`scripts/run_playbook.js` 会把 router、pattern memory、playbook 和 hook presets 组合成一个可交接的运行目录：

- `playbook-run.json`：机器可读计划、命令、pattern 命中、执行结果
- `playbook-run.md`：人类可读 runbook
- `evidence.json`、`claim-set.json`、`risk-summary.json`：初始证据、声明强度和风险摘要
- `provenance-graph.json`、`provenance-summary.md`：字段和 cookie 来源的 bootstrap 图谱
- `operator-review.md`、`replay-status.json`：人工复核入口和 replay 状态
- `hook-profile.*`：如果命中 hook preset，会自动生成 hook 脚手架

默认是 dry-run，只写计划不执行目标脚本。需要执行本地静态脚本时显式加 `--execute`。

## 能力评分

`scripts/generate_capability_scorecard.js` 会从仓库证据和 benchmark 结果生成能力评分：

```bash
node scripts/generate_capability_scorecard.js --out tmp/scorecard.json --markdown tmp/scorecard.md
```

它不是替代真实逆向验证，而是给公开包一个稳定的自检视图：哪些能力有文件、脚本和 benchmark 支撑，哪些能力仍然只是弱项。

## 适合谁

- 想把前端逆向从“手工试错”升级成“流程化执行”的研究者
- 需要从浏览器行为里恢复请求构造逻辑的爬虫/自动化开发者
- 需要把一次逆向过程沉淀成可复核 artifact 的团队
- 需要把逆向结果交付成 Node / Python 回放能力的工程场景

## 公开版边界

这个公开仓库刻意去掉了以下内容：

- 私有测试样本和验证语料
- 具体站点 case 笔记和回放笔记
- 命名目标站点的 benchmark 素材
- 凭据形态示例、live capture 原始数据、敏感测试信息
- 从具名目标恢复出的 app key、生产 signer secret、完整 live signed URL

保留下来的是方法、流程、脚本和通用化能力，不是私有语料库。

## 维护者：从私有工作区重新导出

这一节写给维护者。下面两个脚本只在私有工作区里存在（导出器和导出清单不随公开包走），在这个仓库的克隆里照敲会报找不到模块——`scripts/make_release.sh` 和 `scripts/refresh_public_release.js` 会先说明这一点再退出。

如果你在私有工作区持续迭代，可以通过下面的命令重新生成一份公开导出版：

```bash
node skills/js-reverse-ops/scripts/refresh_public_release.js
node skills/js-reverse-ops/scripts/export_public_skill.js
```

输出目录：

```text
dist/public-skills/js-reverse-ops
```

## 发布

最短发布流程见 `PUBLISHING.md`。

## 相关文档

- `AGENTS.md`：给 AI / coding agent 的仓库级导航
- `AI_USAGE.md`：最短任务入口和使用约定
- `repo-map.json`：机器可读的仓库结构清单
- `references/scripts-catalog.md`：私有脚本目录索引与公开导出状态概览
<!-- BEGIN PLAYBOOK_RELATED_DOCS -->
- `playbooks/accepted-response-hidden-dom.md`：响应已 accepted 但页面仍有隐藏层、重排、表现层噪声时的专用手册
- `playbooks/embedded-runtime-font-mapping.md`：accepted 响应通过每页临时字体映射来隐藏数字或符号时的专用手册
- `playbooks/bootstrap-digest-ladder.md`：首屏阶段性 digest 链、包装 cookie、短 TTL acceptance 合同的专用手册
- `playbooks/iterative-script-warmup-same-endpoint.md`：同一个接口先返回脚本、再返回数据时的专用手册
- `playbooks/server-time-gated-wasm-signer.md`：signer 依赖服务端时间和 wasm/module helper 时的专用手册
- `playbooks/patched-runtime-digest-branch.md`：函数名像标准哈希、但浏览器实际跑的是改造版 digest 分支时的专用手册
- `playbooks/runtime-bundle-signer-extraction.md`：从大 bundle 里抽出最小 runtime signer helper 的专用手册
- `playbooks/xhr-open-url-rewrite-runtime-replay.md`：签名字段由运行时 transport hook 在 XMLHttpRequest.open 阶段注入 URL 时的专用手册
- `playbooks/transport-profile-ladder.md`：同样的可见合同在不同 HTTP 客户端下表现不同时的专用手册
- `playbooks/lenient-verify-data-gate.md`：challenge/verify/data 三段链里 verify 并非最终放行口时的专用手册
- `playbooks/decoy-page-request-hidden-token-gate.md`：页面表面请求是诱饵、真实放行在隐藏 token 合同时的专用手册
- `playbooks/grid-challenge-template-matching.md`：固定小网格点击题的自动化匹配与提交手册
- `playbooks/fresh-reload-seeded-signer-step-key-ladder.md`：fresh reload 首轮 signer 验真、URL|ts 一类 seed、以及逐步把上一阶段结果当 key 的专用手册
- `playbooks/same-page-prior-round-signer-replay.md`：首轮能过，但后续轮次必须按同页顺序回放前轮状态时的专用手册
- `playbooks/mobile-shell-api-pivot.md`：桌面页不稳、但 H5 / app 壳页能稳定落到 JSON API 时的专用手册
- `playbooks/env-gated-crypto-differential.md`：环境门控魔改加密（浏览器/沙箱分支不同）时的差分定位手册
- `playbooks/browser-assisted-token-replay.md`：有状态 VM 黑盒 + token 复用宽容时的浏览器辅助交付手册
- `playbooks/jsdom-native-vm-differential.md`：jsdom 原生跑整页 + 多级运行时差分定位 VM 环境门的手册
- `playbooks/short-ttl-inline-proxy.md`：超短 TTL token 的零损耗交付手册（拦截器内联代理）
<!-- END PLAYBOOK_RELATED_DOCS -->
- `examples/`：最小无敏感样例输入，包含通用 `requests` / Scrapy 交付模板
- `CONTRIBUTING.md`：贡献约定
- `SECURITY.md`：边界与安全说明
- `CHECKLIST.md`：发布前自检清单
- `CHANGELOG.md`：公开仓库迭代记录
- `RELEASE.md`：版本策略与 tag 流程
- `VERSION`：当前公开版版本号
- `LICENSE`：开源许可证
