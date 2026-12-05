# Security Policy

## 边界

这个仓库只接收通用化的逆向方法、脚本和流程，不接收：

- 私有目标站点数据
- 账号、cookie、session、token、签名样本
- 具名站点的 live capture 原始结果
- 从具名目标恢复出的 app key、生产 signer secret、完整 live signed URL
- 明确面向未授权目标的利用性材料

## 漏洞与敏感信息

如果你发现仓库中仍包含敏感信息、凭据形态内容、测试语料泄露，优先不要公开提 issue。

建议私下联系仓库维护者，至少说明：

- 涉及的文件路径
- 敏感内容的大致类型
- 是否已经进入 git 历史

## 报告范围

更关心这几类问题：

- 公开导出链路未正确剔除私有材料
- 文档或脚本残留了站点化提示，导致泄露边界失效
- 导出脚本错误删除 `.git` 或破坏公开仓库状态

## 使用这个工具包时（v1.10.2 起写明）

上面几节说的是**什么可以进这个仓库**。这一节说的是：把工具指向一个样本时，工具会做什么。清单按脚本代码里的调用整理，每一项都对着代码核过；脚本改了而这里没跟上，算文档缺陷。

**有些脚本会执行你给它的代码。** Node 的 `vm` 模块不是安全边界（Node 自己的文档也这么说），`isolated-vm` 也只在它自己的范围内隔离。对不信任的样本，请在一个 disposable 的容器或虚拟机里跑：

- `decode_eval_wrapper.js`：壳不是经典 P.A.C.K.E.R 形态时，把文件其余部分的代码放进一个上下文跑一遍（eval 已被换掉），以拿到解出来的那一层——这是在执行样本代码。经典形态的壳走静态解包，不执行。
- `decode_string_array_runtime.js`：把样本自己的字符串表代码（文件开头那一段）放进一个带 stub 的上下文里跑，才能读出索引对应的值。
- `recover_string_table.js`：通过可选依赖 webcrack 还原，webcrack 在 `isolated-vm` 里求值。
- `fingerprint_env_gated_crypto.js`：`snippet` 与 `sandbox` 两种模式把给它的代码放进上下文跑。
- `validate_vm_bind_patch.js`、`validate_vm_trampoline_patch.js`：为校验补丁，把打过补丁的 dispatcher 放进上下文跑。
- `scaffold_wasm_verbatim.js`：用重建的 import stub 实例化 wasm 模块并调用其 init 导出——模块的代码会执行。
- `inspect_obfuscation_family.js`：为了读出经典 eval 壳的两个字符串字面量，把它们当表达式求值——只对那两个字面量，别的不执行。
- 各 `scaffold_*.js` / `generate_replay_delivery_client.js` / `replay_scaffold.py`：本身不执行样本，但它们**生成的** harness、prelude、replay 脚本在你运行时会执行目标代码（Node vm、jsdom，或经由页面）。
- `scaffold_signer_service.js`：生成一个签名服务，服务运行时在上下文里执行你放进去的签名代码。
- `gym_run.js`、`gym_generic_solver.js`：只跑这个仓库自己生成的练习题，不涉及你的样本。
- `unbundle.js`：只用 `vm.Script` 做语法检查，从不运行目标。

**`verify_execution_engine.py`（v1.11.0 起）会启动你自己安装的引擎，但不执行你的样本。** 给它引擎名 `pyv8c`、`iv8` 或 `ruyijs`（脚本只有一个位置参数），它交给该引擎的只有三样固定的东西：一张校准卡（本仓库的 `tests/helpers/engine-calibration-card.js`）、一句故意抛出的 `TypeError`、一段不返回的死循环——每样在各自的子进程里跑，卡死或崩溃只损失那一行。属性测试的开关 `SECOND_ENGINE_PYTHON` 同理，交出去的是随机生成的练习程序（在引擎自己的进程或页面里；一个不返回的程序会占住转接器，由调用方结束）。引擎本身是第三方二进制：校准卡里"外壳函数名、引擎内部名字"那几项是给环境补得像不像用的，不是隔离的证明，别拿它跑不信任的样本。这两个开关不开时，仓库里没有脚本 import 任何引擎。`ruyijs`（AGPL-3.0）与 `iv8`（非商业许可）的驱动后端不在公开包里，命令会以一行说明退出。

**有些脚本会联网。** 在能出网的机器上，它们会主动发起连接：

- 对目标站点：`cf_gate_triage.js`、`cf_clearance_harvest.py`、`cf_fetch_with_clearance.py`、`verify_cf_solve_capability.sh`（对演示站点）、`verify_recaptcha_capability.py`（对验证码厂商的公开演示页，需要本机有 Chrome）。
- 只连本机：`cdp_minibrowser.js`、`check_debug_browser.sh`、`check_local_js_reverse_mcp.py`、`sample_via_fetch_injection.js`（调试端口 / 本机 MCP；最后一个还会在页面里注入并执行一段采样脚本）；`start_debug_browser.sh` 会启动 Chrome，`start_local_js_reverse_mcp.sh` 会启动一个本机 MCP 服务，`serve_form_challenge_fixture.py` 起一个只监听本机的测试服务。
- 其余分析、拆包、清洗类脚本不联网。`make_release.sh`、`refresh_public_release.js` 是维护者发版用的，会跑 git / npm / gh，且只在私有工作区可用。

**安装时会跑一个第三方安装脚本。** `npm install` 默认会执行依赖里的 `preinstall` / `install` / `postinstall`。这棵依赖树里只有一个带安装脚本的包：`isolated-vm`（`webcrack` 的可选依赖；Node 22 / 24 上才会装上），它会下载或编译原生代码。若你用 `npm install --ignore-scripts`，其余功能不受影响；`recover_string_table.js` 会以退出码 1 并说明原因的方式失败（纯字符串 / base64 表可以改用不依赖它的 `decode_string_array_runtime.js`；rc4 表没有免依赖的路径）。没有遥测，脚本不会把样本或结果发往别处——除了你让它们联网的那些。
