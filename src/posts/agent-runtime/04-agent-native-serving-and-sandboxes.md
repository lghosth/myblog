---
title: "Agent 运行时（四）：打破客户端与引擎的墙——Agent-Native Serving 与高密度毫秒级沙箱"
date: 2026-12-28
updated: 2026-12-28
description: "「Agent 运行时」系列第四篇：梳理 2026 年打破 Harness 与推理引擎黑盒墙的 Agent-Native Serving 演进（ThunderAgent、HEAR、Ask the Tool、TripleKV 与突发亚稳态防护），以及攻克沙箱密度瓶颈与毫秒级状态分叉的系统底座（DeltaBox、Ambar、Tide、DSec、Sandman）。"
tags:
  - Agent 运行时
  - LLM Serving
  - KV Cache
  - 沙箱
  - 系统架构
  - 系统调研
categories:
  - Agent 运行时
cover: ../../assets/images/agent-runtime-cover.avif
draft: false
summary: "从客户端单打独斗走向全栈基础设施协同：一方面通过程序级抽象、工具进度流感知与三级存储预取重构 Agent-Native Serving，另一方面借助写时复制原子快照与阶段感知内存分级，将沙箱回滚压到亚毫秒级并将单机并发密度提升近 6 倍。"
readingGuide:
  points:
    - 传统 Serving 把多轮 Agent 拆成互不相干的离散请求，导致客户端与引擎互相“盲飞”；通过 program_id、双向协议 HEAR 与真实工具进度流，调度器第一次看清了整个 Agent 程序的生命周期。
    - KV 治理已从单纯占住昂贵 GPU 显存（Continuum 钉扎），演进为利用工具等待窗口做 SSD→DRAM 三级预取（TripleKV）和防止突发流量击穿缓存陷入亚稳态（RampMeter）。
    - DeltaBox（ATC 2026）将 OverlayFS 元数据快照与热模板 fork 捆绑为原子事务，实现 0.07 ms 检查点与 1.86 ms 进程分叉，将树搜索状态管理开销从 ~45% 压至 1%–2%。
    - 破解“CPU 闲九成、内存占满”的沙箱密度墙，核心在于利用 74%–91% 的等待空窗做阶段感知内存分级压缩（Ambar，密度涨 5.9×）或由内部 Harness 主动声明死页回收（Tide）。
  terms:
    Agent-Native Serving: 面向多轮、多分支、带工具阻塞的有状态 Agent 程序原生设计的推理服务与调度层，而非面向单次无状态文本生成。
    三级预取（TripleKV）: 趁工具执行数秒的空窗，先把换出的 KV Cache 从 SSD 预取到廉价的主机 DRAM，待工具临近完成再拉回 GPU HBM，避免长期霸占显存。
    亚稳态退化（Metastability）: 一次短时流量突发将共享前缀缓存打穿后，引发大规模重 Prefill 排队拥塞，导致系统在突发结束后很长时间内依然卡死在低吞吐退化态。
    DeltaState: DeltaBox 提出的原子状态对，把文件系统层栈快照（OverlayFS + reflink）与进程内存页表派生（热模板 fork / 懒页 CRIU）统一为单一事务单元。
  advice: 前半篇建议顺着“单请求黑盒 → 程序级抽象 → 工具进度感知 → 三级预取与防雪崩”的顺序看清 Serving 演进逻辑；后半篇可以直接对照第 1 篇的“沙箱密度瓶颈”数字，看 DeltaBox、Ambar 和 Tide 是如何从操作系统内核层逐一破墙的。
  checklist:
    - 为什么说在长工具调用期间，把 KV Cache 一直钉死（Pinning）在 GPU HBM 里反而会拖垮高并发集群吞吐？TripleKV 是怎么化解这个矛盾的？
    - Ask the Tool, Don't Guess 指出的“三层沉默”是什么？为什么直接抓工具真实进度比提前预测耗时稳健得多？
    - DeltaBox 如何做到 0.07 ms 文件系统快照和 1.86 ms 进程分叉，又怎么解决 Python 进程带活跃网络 Socket 不能直接 fork 的难题？
    - Ambar 和 Tide 分别从宿主机侧与 MicroVM 内部侧，利用了 Agent 生命周期里的什么规律来释放内存？
similarPosts:
  - slug: agent-runtime/05-speculation-and-compilation
    title: "Agent 运行时（五）：跳过循环——动作投机、代码化接口与“编译消除循环”"
    score: 0.9
  - slug: agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent 运行时（二）：上下文是有价格的——Prefix Caching 的删除账、架构断崖与四条破局流派"
    score: 0.84
  - slug: agent-runtime/01-from-tokens-to-makespan
    title: "Agent 运行时（一）：为什么传统 LLM 加速在 Agent 时代撞墙了？"
    score: 0.82
---

前三篇里，我们一直在**客户端上下文、Prefix Cache 经济学和解码约束层**做文章——前提是把下面的推理引擎和执行环境当作不可修改的黑盒。

但拆解到第三篇结尾，一个绕不开的底层墙已经浮出水面：**客户端（Harness）、推理引擎（Serving）和执行沙箱（Sandbox）之间隔着厚厚的接口黑盒，彼此完全“陌生人”。**

- Harness 清楚地知道“这个工具还要跑 15 秒”“这个分支已经废了”“这台沙箱接下来 20 秒都不会碰 CPU”，但引擎和宿主机不知道；
- 推理引擎清楚地知道“HBM 显存快见底了”“谁的前缀缓存马上要被 LRU 踢掉”，但 Harness 不知道。

2026 年系统顶会（ICML、SIGOPS ATC、EuroSys 等）最硬核的一波突破，正是直接动手**推倒这两堵墙**：一面把推理引擎升级为原生懂程序的 **Agent-Native Serving**，另一面把执行沙箱重构成**亚毫秒级分叉 + 超高密度底座**。这篇就把这两条基础设施战线一次串清。

## 一、推倒第一堵墙：Agent-Native Serving 如何结束“互相盲飞”？

传统 vLLM、SGLang 的默认调度单位是单条无状态请求。放到多轮 Agent 负载下，引擎看到的只是一堆毫无关联的碎片请求，根本不知道哪几条属于同一个长任务、谁刚去调了重型工具马上要回来。

2026 年的公开系统研究，沿着**“程序标识 → 双向协议与进度流 → 分层预取与防雪崩”**三个步骤把 Serving 层重做了一遍。

### 1. 给离散请求补上“程序级身份”

**ThunderAgent**（ICML 2026 Spotlight, arXiv:2602.13692，已合入 NVIDIA Dynamo 2.0 与 SkyRL）切入得非常克制漂亮：开发者只需要在 OpenAI 兼容 API 里多传一个 `program_id`（大约改 2 行代码），引擎就能把多轮离散请求拼回一个**有状态 LLM 程序**——包含它的上下文长度、当前阶段（Reasoning 还是 Acting）、所在 GPU 节点以及关联的沙箱句柄。

仅仅拿到这一层抽象，调度器立刻就能干三件以前干不了的事：

- **显存快颠簸时精准止损**：不再随机乱踢，而是优先暂停并驱逐**上下文最短**的程序，把重算损失压到最低；
- **排队间隙预热工具环境**：看到全局等待队列，提前异步拉起 Docker 沙箱；
- **程序终止秒级回收**：任务一结束，顺手触发沙箱和端口垃圾回收。

实测在编码与科研 Agent 负载上，ThunderAgent 带来了 **1.48–3.58×** 的服务吞吐提升、**1.79–3.92×** 的 RL Rollout 吞吐提升，以及最高 **4.2×** 的磁盘空间节省。

再往前走一步是 **Pythia**（arXiv:2604.25899）：通过请求头注入 `workflow_type_id` / `agent_id`，系统自动合成多智能体工作流结构，进而实现类 Belady 预言式缓存替换、提前给下游 Agent 做异步预填充（Pre-prefill）以及按阶段扇出弹性扩缩容，相比基线将平均作业完成时间（JCT）最高压低 **2.9×**。

### 2. 双向通信协议 & 别再“盲猜”工具跑多久

光有一个 ID 还不够细。2026 年下半年出现了两项极具启发性的跨层接口设计：

- **HEAR 协议**（arXiv:2610.06597）：试图把 Harness 与引擎的跨层对话标准化成双向通道——客户端向下传递“执行意图（角色、依赖、上下文生命周期）”和“控制需求（优先级、等待上限）”，引擎向上反馈“KV 驻留层级与队列压力”。有了这套双向可见性，系统甚至可以按 Agent 角色动态分配不同推理后端（例如给只读检索角色开稀疏缓存、给主推理长输出角色切专用后端），在 DeepResearchBench 上将总耗时从 **5.93 小时压至 2.42 小时（2.45× 提速）**且质量零损。
- **_Ask the Tool, Don't Guess_**（arXiv:2609.18849）：一针见血地指出，早期的 Agent 调度器都在工具启动前“盲猜”耗时，但真正拖慢系统的偏偏是少数超长调用（编译、装依赖、跑全套单测），事前根本猜不准——**其实这些工具跑起来之后自己本来就握着实时进度，只是被“三层沉默”人为屏蔽掉了**（脚手架禁用进度条环境变量、Agent 自己拼了 `| tail -5` 截断输出、或传了 `-q` 静默参数）。该工作在不改动 Agent 可见输出的前提下，用轻量封装抽取出强/弱进度事件流（覆盖 **59%–72%** 的工具耗时），并设计“会话信用额度”防恶意工具谎报进度霸占显存，最终把工具返回后的 P90 TTFT 相对 LRU 降低 **20.7%–20.8%**，逼近理论预言机。

### 3. KV 治理跃迁：从 HBM 钉扎到“三级预取”与“防突发雪崩”

拿到工具等待时间和进度之后，最核心的问题是：**工具在外面跑这 10 秒钟里，这个会话的 KV Cache 到底该放哪？**

```text
第一代（Continuum）：死钉在 GPU HBM 里 ──▶ 回来秒命中，但 10 秒空窗白占昂贵显存，拖垮高并发
第二代（TripleKV） ：先换出到 SSD，趁工具快跑完前 1–2.5 秒提前拉进廉价 DRAM ──▶ 回来瞬间上 GPU！
```

- **Continuum**（UC Berkeley, arXiv:2511.02230）：早期代表，按预期工具耗时在 GPU HBM 里给 KV Cache 钉扎（Pinning）一段 TTL，在受控 SWE-agent 场景下提速明显；但后续多项评测指出，一旦面对长达数十秒的工具调用，强占稀缺 HBM 会严重挤压整个集群的并发容量。
- **TripleKV**（UIUC, arXiv:2611.25112）：算了一笔极其漂亮的存储层次账——中位工具调用耗时可达 **~10 秒**，而从 SSD 把 5 GiB KV Cache 读进**主机内存 DRAM** 只需要 **1–2.5 秒**！于是 TripleKV 干脆不霸占 GPU 显存，而是把预取目标定在容量大得多的主机 DRAM，在工具临近结束前完成 SSD → DRAM 预搬运，等结果一回来立刻高速回载 GPU，相比带卸载的 vLLM 将 P95 TTFT 压低最高 **49%**，延迟逼近完美预言机的 **5%** 以内。
- **时空协同与回传通道调度**：北大 **TokenCake**（EuroSys 2027, arXiv:2510.18586）以函数调用事件驱动关键路径显存预留，高负载下端到端延迟最高降 **47.06%**；南方科技大学的 **LADS**（arXiv:2611.00881）则另辟蹊径，在并发 Web Agent 共享的“工具结果回传通道”上按 KV 租约排序——优先把结果喂给 KV 还没被踢、且跑完能立刻释放保护配额的会话，仅靠回传排序就把完整工作流平均延迟削减了 **42.4%–44.6%**。

:::warning title="隐藏的集群灾难：前缀缓存下的“突发亚稳态”"
高并发 Agent Serving 还有一个传统系统很少见过的雪崩现象——**_Bursts That Outlast Themselves_**（arXiv:2611.13412）与 **_RampMeter_**（arXiv:2612.38927）揭示了 **KV 容量驱动的亚稳态（Metastability）**：

如果一阵短暂的流量突发把共享前缀缓存水位彻底打穿，原本只算增量的请求全部被迫退化成全量重 Prefill，GPU 算力瞬间被重算占满，请求越积越久、缓存越积越冷——**哪怕外部突发流量早就结束了，整个集群依然会长时间卡死在低吞吐、高延迟的退化态里爬不出来**。解决办法类似高速公路匝道红绿灯（Ramp Metering）：在缓存水位逼近失稳拐点前主动节流准入，宁可让新请求在门外多等几百毫秒，也绝不放它进来打穿整池热缓存。
:::

## 二、推倒第二堵墙：把沙箱做到“亚毫秒级分叉”与“6 倍密度”

聊完 GPU 侧的 Serving，再回到[第一篇](/posts/agent-runtime/01-from-tokens-to-makespan/)挖出的另一道巨墙——**有状态执行沙箱**。

在测试时树搜索（如 SWE-Search MCTS 的高频回溯）和大规模 RL 组采样（GRPO 一次从同一个代码仓库分叉出 8–64 条并行轨迹）下，传统虚拟化底座全面吃紧：

- Git worktree / `copytree` 只管文件不管进程内存，耗时 `100 ms – 10 s`；
- Docker `commit + restart` 动辄 `1 – 10 s`；
- 哪怕轻量著称的 Firecracker MicroVM，冷启动约 `125 ms`，完整内存快照与恢复仍需 `120 – 2,000 ms`；
- 更致命的是第 1 篇看过的**密度墙**：宿主机 93%–96% 内存被“发呆等 LLM 的容器”占满，90% 以上 CPU 却在空转。

2026 年的操作系统与系统顶会，从**“极速状态分叉”**和**“高密度内存回收”**两个方向把这堵墙凿穿了。

### 1. 亚毫秒级分叉标杆：DeltaBox（ACM SIGOPS ATC 2026）

上海交通大学与华为团队提出的 **DeltaBox**（arXiv:2605.22781）是 2026 年最具代表性的 Agent 专用沙箱基底。它的核心设计是把**文件系统状态**和**进程内存状态**捆绑成一个原子事务对（`DeltaState`）：

- **DeltaFS（文件系统层）**：扩展 Linux OverlayFS，拍检查点时不拷贝任何文件数据，而是直接冻结当前可写上层、再叠一层新上层——纯元数据操作耗时仅 **0.07 ms**，层栈切换回滚仅 **0.19 ms**；配合 XFS `reflink`，把文件修改时的写放大压到了 4KB 块级而非整文件拷贝。
- **DeltaCR（进程内存层）**：把热模板 `fork()` 的极致速度（**1.86 ms**，只复制页表、共享物理内存写时复制）与异步 CRIU 增量转储结合——模板在内存里时走 1.86 ms 极速派生，被驱逐到盘上时透明回落到 **9.29 ms** 的懒页恢复。
- **化解一个经典工程死结**：真实 Agent 沙箱里跑着的 Python 进程常常握着到模型 API 或外部服务的活跃 TCP Socket，直接 `fork()` 会炸。DeltaBox 把这些外部长连接剥离到了进程外的网络代理守护进程里，彻底让带网络连接的 Agent 进程安全可 Fork。

结果非常惊人：在 MCTS 树搜索评测里，DeltaBox 把状态检查点与回滚的开销占比，从基线的 **39%–51% 一举压低到了 1%–2%**。

### 2. 攻克“CPU 闲九成、内存爆了”的五套高密度方案

面向大规模线上托管与 RL 训练工厂，2026 年还涌现了五套各攻一面的高密度沙箱基础设施：

| 系统名称                               | 核心架构思路                                                                                                                  | 公开实测收益                                                                                         | 最适合的场景                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **Ambar** (arXiv:2611.35212)           | **阶段感知内存分级压缩**：等用户时直卸 SSD，等 LLM 时分级卸至 CXL / 压缩 DRAM；利用“单次工具仅碰 4%–6% 内存且 90% 复热”做预取 | 单机并发 Agent 密度涨 **5.9×**、CPU 利用率涨 **5.0×**，P99 延迟增幅 ≤ 6.3%（配合预恢复反降 13%–26%） | 云端高密度代码与数据分析 Agent 托管  |
| **Tide** (arXiv:2609.40082)            | **内部主动告知死页**：MicroVM 内 Harness 经 `arena` API 向宿主机声明哪些页属于已退出工具的死页，按大页对齐直接回收            | Terminal-Bench 总支撑内存减少 **34.2%–45.3%**，Harness 耗时增幅仅 1.1%–5.1%                          | 强隔离 MicroVM 托管的终端编程 Agent  |
| **CUA-Sandbox** (arXiv:2609.32750)     | **运行时与状态分离**：共享预初始化浏览器/桌面应用运行时，仅用轻量“状态胶囊”隔离并事务重置分支                                 | WebArena / OSWorld Rollout 吞吐涨 **6.20×**，单环境内存降 **9.2×**，增量存储降 **504×**              | 浏览器与桌面 GUI Agent 并发评测/训练 |
| **DSec** (DeepSeek, arXiv:2609.22978)  | 观测到运行时仅访问 **4.2%–13.3%** 镜像数据，做按需懒加载 + SMT 核调度隔离                                                     | 单节点稳跑至少 **3,200 容器**或 **800 MicroVM**，突发懒加载提速 **1.71×**                            | 超大规模工业级多形态 Agent RL 工厂   |
| **Sandman** (Amazon, arXiv:2610.39711) | 共享 EKS 集群普通 Pod 挂载零特权轻量守护 `execd` + 预热池，免重型定制节点守护                                                 | 两周创建 **313 万** SWE 沙箱，空操作延迟仅 **2.0 ms**，总成本仅占 B200 GPU 账单 **1.7%–3.5%**        | 依托现有 K8s 集群快速落地 SWE RL     |

把这五张牌摆在一起看，底层规律其实高度一致：**都在精准榨干 Agent “90% 时间在等 LLM、单次工具只摸 5% 内存和 10% 镜像”的稀疏活跃特征**——以前我们把沙箱当成一直满载跑服务的传统容器来供养，现在终于开始按 Agent 的真实呼吸节律来调度它了。

---

走到这里，Agent 运行时的四层地基已经立起了三层半：

- **上下文与缓存经济学**（[第 2 篇](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)）管住了“改前部不轻易交 9 倍违约金”；
- **工具披露与行为治理**（[第 3 篇](/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)）看清了“物理省 Prefill 与行为 Extra Turn 的拉扯”；
- **Agent-Native Serving 与高密度毫秒沙箱**（本篇）打通了“引擎调度、三级预取与亚毫秒状态分叉”。

但最后一个终极问题还在等着我们：**就算每一轮推理、缓存和沙箱都优化到了毫秒级，只要任务还是老老实实一轮接一轮串行跑 100 步，总墙钟时间依然有个硬下限。**

有没有办法像现代 CPU 一样——**趁主模型还在思考时“乱序投机”提前偷跑工具，甚至直接把高频重复的 Agent 循环“编译”成确定性程序彻底跳过大模型？**

下一篇，也就是本系列的收官篇（**[第 5 篇](/posts/agent-runtime/05-speculation-and-compilation/)**），我们就来看 2026 年最激进的执行层范式：**动作级投机执行、代码化接口与“编译消除循环”**，并一起盘点走向统一 **AgenticOS** 之前尚未攻克的几道硬难题。

> 系列导航：上一篇 [（三）当 Agent 挂上几百个工具](/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/) · 下一篇 [（五）跳过循环](/posts/agent-runtime/05-speculation-and-compilation/)

## 参考资料（公开文献索引）

- **Agent-Native Serving、双向协议与工具进度感知**：
  - _ThunderAgent: A Simple, Fast and Program-Aware Agentic Inference System_, ICML 2026 Spotlight (arXiv:2602.13692).
  - _Pythia: Workflow-Aware Agentic LLM Serving_ (arXiv:2604.25899), 2026.
  - _HEAR: Bidirectional Harness–Engine Protocol for Agentic Inference_ (arXiv:2610.06597), 2026.
  - _Agent Tool Calls Hold Their Progress, and the Serving System Should Ask (Ask the Tool, Don't Guess)_ (arXiv:2609.18849), 2026.
- **分层 KV 预取、租约调度与突发亚稳态**：
  - _Continuum: Efficient and Robust Multi-Turn LLM Agent Scheduling_ (arXiv:2511.02230), 2025–2026.
  - _TripleKV: Predict, Prefetch, Protect — KV Cache Management for AI Agents_ (arXiv:2611.25112), 2026.
  - _TokenCake: Event-Driven Spatio-Temporal KV Scheduling_, EuroSys 2027 (arXiv:2510.18586).
  - _LADS: Lease-Aware Delivery Scheduling for Concurrent Web Agents_ (arXiv:2611.00881), 2026.
  - _Bursts That Outlast Themselves: Persistent Degradation in Prefix-Cached Agent Serving_ (arXiv:2611.13412), 2026.
  - _RampMeter: Understanding and Preventing KV Capacity Driven Metastability in Agentic LLM Serving_ (arXiv:2612.38927), 2026.
- **毫秒级状态分叉与高密度沙箱底座**：
  - _DeltaBox: Millisecond State Forking and Rollback for Stateful AI Agents_, ACM SIGOPS ATC 2026 (arXiv:2605.22781).
  - _Ambar: Phase-Aware Tiered Memory Compression for High-Density Agent Hosting_ (arXiv:2611.35212), 2026.
  - _Tide: Harness-Guided MicroVM Memory Reclamation_ (arXiv:2609.40082), 2026.
  - _CUA-Sandbox: Decoupling Runtime and State for Computer-Use Agents_ (arXiv:2609.32750), 2026.
  - _DSec (DeepSeek Elastic Compute)_ (arXiv:2609.22978); _Sandman_ (Amazon, arXiv:2610.39711), 2026.
