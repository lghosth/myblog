---
title: "Agent 运行时（五）：跳过循环——动作投机、代码化接口与“编译消除循环”"
date: 2026-12-28
updated: 2026-12-28
description: "「Agent 运行时」系列收官篇：梳理如何将 CPU 乱序投机与 JIT 编译引入 Agent 执行层（PASTE、TomasuLLM、I-PTC、Agent JIT、PreAct、Skill Compilation），并收束全系列四层全栈地图，盘点走向 AgenticOS 之前尚未攻克的四大开放难题。"
tags:
  - Agent 运行时
  - 投机执行
  - 编译优化
  - AgenticOS
  - 系统调研
categories:
  - Agent 运行时
cover: ../../assets/images/agent-runtime-cover.avif
draft: false
summary: "当单步缓存、Serving 与沙箱都逼近毫秒级极限，数量级加速的最后抓手在于减少甚至跳过串行循环本身：通过动作级乱序投机掩盖工具等待、用持久化代码空间合并多轮调用、把高频轨迹编译为可验证状态机，并在全篇末尾收束走向 AgenticOS 的四层地图与四大未解难题。"
readingGuide:
  points:
    - 动作级投机把 CPU 乱序执行搬进 Agent：PASTE 利用“72% 重型调用参数直接来自上下文”的特征实现无模型偷跑，TomasuLLM 用投机屏障守住代码编辑副作用边界。
    - 盲目投机极易负加速：百万上下文下原生全注意力 MTP 投机可跌至 0.58–0.86×，GUI 高频写场景硬套只读边界也会反慢至 0.51×，必须配负载准入与场景匹配的校验粒度。
    - 持久化代码化接口（I-PTC）与“编译消除循环”（Agent JIT 10.4×、PreAct 8.5–13×、Skill Compilation 降延迟 ~70%）带来了数量级端到端提速，但都强依赖任务重复频次与可安全验证的前后置边界。
    - 串起前五篇的完整视野，Agent 加速正在向统一接口的“AgenticOS”收敛，但非幂等写安全、多级委托失控、全栈基准失真与标准协议碎片化仍是尚未攻克的深水区。
  terms:
    动作投机执行（Speculative Actions）: 在主模型完成推理前，借助轻量草稿器或上下文模式匹配提前在安全隔离包络内异步跑工具，命中即直接交卷。
    投机屏障（Speculation Barrier）: TomasuLLM 借鉴 CPU 体系结构引入的串行化检查点，文件写、服务重启与最终提交等有副作用操作不得越过屏障抢跑。
    I-PTC: Interactive Programmatic Tool Calling（NeurIPS 2026），为 Agent 提供持久化 Python 命名空间，让循环、过滤与聚合在本地代码单元内一次完成。
    Compile Away the Loop: “编译消除循环”，将高频重复的多轮 Agent 轨迹编译为带状态谓词检查的确定性状态机或并行代码计划，热路径上直接跳过逐步 LLM 调用。
  advice: 作为系列收官篇，建议先看第 1–2 节理解“掩盖等待（投机）”与“消灭循环（编译）”两条路线各自的收益与负加速雷区，最后借第 3 节的四层全栈地图把五篇内容串成完整知识框架。
  checklist:
    - 为什么 PASTE 放弃用小模型做草稿器，而改用无模型模式挖掘来提前偷跑工具？它规避了什么系统争抢？
    - “编译消除循环”（如 Agent JIT、PreAct）虽然能实现 ~10× 热路径提速，但为什么不能无脑套在发邮件、改生产库等任务上？
    - 为什么说投机机制如果不配“负载准入开关”和“场景校验粒度”，在高并发或百万上下文下反而会跑出负加速？
    - 回顾本系列全部五篇，你认为当前制约“AgenticOS”真正落地的最大短板卡在哪一层？
similarPosts:
  - slug: agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent 运行时（四）：打破客户端与引擎的墙——Agent-Native Serving 与高密度毫秒级沙箱"
    score: 0.9
  - slug: agent-runtime/01-from-tokens-to-makespan
    title: "Agent 运行时（一）：为什么传统 LLM 加速在 Agent 时代撞墙了？"
    score: 0.85
  - slug: agent-runtime/03-mcp-disclosure-and-behavioral-costs
    title: "Agent 运行时（三）：当 Agent 挂上几百个工具——MCP 披露、受限解码与“保缓存”的行为代价"
    score: 0.82
---

一路写到系列最后一篇，回顾前四篇走过的路径，其实刚好对应着把一轮 Agent 循环里的各个组件逐个榨干的过程：

- [第一篇](/posts/agent-runtime/01-from-tokens-to-makespan/)确立了从单步 `tokens/s` 到任务总墙钟（Task Makespan）的视角，拆解了三大反直觉陷阱与 Prefix Cache 链式失效；
- [第二篇](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)算清了前缀缓存删除账，看懂了冷切、视图解耦、位置无关缓存与混合架构超大块断崖；
- [第三篇](/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)深入 MCP 大规模工具披露与受限解码，揭示了“保住物理缓存却改坏模型行为”的另一面；
- [第四篇](/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)推倒客户端与底层基础设施的黑盒墙，把 Serving 预取和沙箱分叉压到了毫秒级。

但就算每一轮的缓存、解码、Serving 和沙箱都打磨到极致，只要一个复杂任务还是老老实实串行跑 100 步，**循环步数本身依然是一道硬天花板**。

于是 2026 年最激进的一批工作，直接把计算机体系结构里最经典的两套招数——**CPU 乱序投机执行**和**即时编译（JIT Compilation）**——搬进了 Agent 执行层。这篇就来拆解这两条试图“跳过循环”的前沿路线，并给整个系列画一张完整的全栈地图。

## 一、动作级投机执行：趁主模型思考时，先把工具偷跑起来

过去大家熟悉的投机解码（Speculative Decoding）是在 token 级别猜下一个词；Agent 时代的**动作级投机（Speculative Agent Execution）**则把粒度抬升到了“整次工具调用与环境观察”——趁昂贵的主模型还在慢慢思考，先在安全隔离的环境里把下一步大概率要调的工具提前异步跑起来，如果主模型真吐出了这个动作，结果直接就绪，整段工具等待凭空消失。

2025–2026 年，这一方向分化出了三条代表脉络：

### 1. 轻量投机者 + 在线记忆与语义协同

- **Speculative Actions**（arXiv:2510.04371）系统确立了“权威执行者（Actor）+ 轻量投机者（Speculator）”双角色范式，严格限定只在幂等、可逆或隔离沙箱的安全包络内抢跑，在博弈、电商与网页检索中拿到最高 **55%** 的下一步命中率与最高 **20%** 的端到端降延迟。
- **Speculate with Memory**（arXiv:2607.12236）解决了早期投机者“跨任务失忆”的问题：利用等待窗口维护对比转移表与情景记忆，零额外墙钟开销下将 ALFWorld 命中率从 **16.3%** 推升至 **40.0%**，端到端延迟缩减率突破 **50%**。
- **SpecAgent**（arXiv:2610.21463）与 **HybridSpec-CUA**（arXiv:2612.00870）则进一步从单步精确字符串匹配，迈向轨迹级的强弱模型语义协同与不可逆操作边界划分。

### 2. 无模型乱序执行：不和主模型抢 GPU！

用小模型当草稿器有个很现实的隐患：高并发集群里，草稿 LLM 自己也在跟主模型抢稀缺的 GPU 算力与显存带宽。

上海交通大学与微软亚洲研究院等提出的 **PASTE**（arXiv:2603.18897）给出了一个极其聪明的替代方案。他们分析真实轨迹后发现：工具执行占单任务总延迟的 **28%–62%**，而耗时超过 1 秒的重型工具调用中，高达 **72%** 属于**上下文派生参数调用**（比如刚搜完网页就去抓取结果里的 URL，或者单测报错缺包就去安装报错里点名的依赖）。

PASTE 干脆**彻底放弃草稿 LLM**，改用离线挖掘的模式分析器 + 实时上下文参数绑定，零额外 GPU 争抢地利用空闲 CPU/网络资源提前偷跑工具；遇到有状态调用时分叉到私有工作区并拦截外部写，同时在 vLLM 上协同节流返回会话防止 GPU 过载。最终平均任务完成时间下降 **19%–46%**，P99 尾延迟最高降 **55.4%**。

另一项颇具体系结构美感的工作是 **TomasuLLM**（arXiv:2609.38201）：它把经典的 CPU **Tomasulo 乱序执行算法**搬进了编程 Agent Harness，让动作/观察草稿器连续前瞻多步，借助 Trace IR 在依赖与副作用边界做精确校验与选择性重跑，并将文件编辑、服务重启与最终提交设为严格串行的**“投机屏障（Speculation Barriers）”**——在 SWE-bench Verified 上提速 **1.31×**、Terminal-Bench 2.0 提速 **1.35×**，审计记录保持零误接受。

:::warning title="投机不是免费的午餐：2026 年曝光的三处负加速雷区"
跟第 1 篇的三大陷阱一样，盲目上投机非常容易跑出**负加速**：

1. **无节流投机引爆排队过载（PASTE）**：如果不控并发，大量提前跑完的工具会话同时撞回推理引擎，瞬间把 GPU 队列打爆；
2. **校验边界与场景错配（HybridSpec-CUA）**：在高频改写状态的 GUI 桌面操作里，硬套“只读边界”校验会让强弱协同退化到 **`0.51×` 负加速**；
3. **百万上下文里的草稿 KV 税（Windowed-MTP, NeurIPS 2026 AgenticOS, arXiv:2607.21535）**：在 1M 上下文里，模型内置的全注意力 MTP 草稿头每步要重复扫描全量 KV，反而让原生投机比稠密解码慢至 **`0.58–0.86×`**——直到论文免训练给草稿头加上 4K 滑动窗口 + Attention Sink 后，才把单步解码翻正回 **`1.28–1.44×`** 并释放 7.7%–11.1% 显存。
   :::

## 二、把循环吞进代码，甚至直接“编译消除循环”

投机执行是在**掩盖**工具等待；更彻底的做法是**直接消灭多余的 LLM 交互轮次**。2026 年这方面走出了两级台阶：

### 第一级台阶：持久化代码化接口（把循环交给本地 Python 跑）

传统工具调用里，查 20 条记录、过滤、再聚合，往往要来回跟大模型聊五六轮，每轮都在传几十 KB 原始 JSON。

UC Berkeley 在 NeurIPS 2026 主会提出的 **I-PTC**（Interactive Programmatic Tool Calling, arXiv:2611.01446）直击一次性代码调用反复丢弃中间变量的痛点：它为 Agent 挂上一个持久化的 Jupyter 风格 Python 命名空间，配合按需拉取工具 Schema 与错误反馈自演化文档，让循环、过滤与数据聚合在本地代码单元内一次跑完。

在 240 题的 PTC-Bench 上，I-PTC 把 Claude Opus 4.7 的原始 Token 消耗直接腰斩（`184K → 85K`），轨迹 Token 锐减三分之二（`24K → 8K`），高达 **61.0%** 的代码单元直接复用了前置内存状态（论文也客观标注了能力边界：0.8B/2B 极小模型目前还驾驭不了代码化接口）。另一项工作 **Quasar**（arXiv:2506.12202）则在代码动作语言里显式区分“内部计算”与“外部工具效应”，自动并行化无依赖调用，在可并行任务子集上提速 **37%–54%**。

### 第二级台阶：数量级提速——“编译消除循环（Compile Away the Loop）”

2026 年最具颠覆性的执行层趋势，是把高频重复的网页、桌面或企业技能工作流，从“每步问一次大模型”直接**编译成可验证的确定性程序或状态机**，只在运行期状态偏离预期时才回退大模型兜底：

| 公开标杆系统                                          | 编译 / 复用对象                                      | 安全校验机制                                                    | 实测收益                                                                   | 适用前提与代价                                                  |
| ----------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Agent JIT** (Stanford, ICML 2026, arXiv:2605.21470) | 将自然语言网页任务即时编译为并行可执行代码计划       | 附带前置/后置状态不变量的工具协议 + 编译期 CFG 静态校验         | 5 类网页应用平均比 Browser-Use 提速 **10.4×** 且准确率 **+28%**            | 需预先定义工具状态不变量并积累离线延迟分布                      |
| **PreAct** (arXiv:2606.17929)                         | 将已跑通的 GUI 轨迹编译为确定性状态机                | “先观察后行动”屏幕谓词检查（不符即回退）+ 入库前重跑验证门      | 热重放提速 **8.5–13×**（零逐步 LLM 调用），AndroidWorld 成功率 62.2%→71.1% | 首次编译与验证的冷开销高达原任务的 **+162%–217%**，需环境可重置 |
| **Skill Compilation** (NVIDIA, NeurIPS 2026 Oral)     | 将高频重复技能编排特化编译为可跨模型迁移的胶囊       | 基于执行的接地验证（实测一次性编译不复用反增 1.24× Token）      | 单任务延迟缩减 **69.2%–72.1%**；跨模型迁移省 **72%–81%** Token             | 高度依赖技能在同一任务族内的重复调用频次来摊销编译成本          |
| **DynBranch** (NUS, arXiv:2609.31047)                 | 动态分支工作流中跨请求共享的自包含子图（Sub-DAG）    | 依赖版本反向索引与**写失效级联**（零不安全拼接）+ 负载定价准入  | 均值延迟降 **46%–66%**，人机交互等待降 **46.6%–47.7%**                     | 适用于含重复子图的多步分支工作流                                |
| **TVCache** (ICML 2026)                               | Agentic RL 后训练中跨 Rollout 的有状态工具结果与快照 | 基于工具调用图（TCG）的有状态最长前缀匹配，杜绝无状态错命中毒化 | 中位单次工具提速 **6.9×**，端到端 RL 训练降 **35%**，API 费降 **3×**       | 面向高重复度 RL 后训练采样，需控缓存沙箱内存上限                |

## 三、全系列收束：走向 AgenticOS 的全栈地图与四大开放难题

把这五篇调研的所有公开工作拼回一张全景图，其实 2023–2026 年整个 AI Agent 运行时加速领域的演进脉络已经非常清楚——它正在一层层长成一套面向智能体的**“操作系统栈（AgenticOS）”**：

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ 层 4 · 投机、代码化与编译层（减少循环次数 / 掩盖工具等待）                 │
│   Speculative Actions · PASTE · TomasuLLM · I-PTC · Agent JIT · PreAct    │
├────────────────────────────────────────────────────────────────────────────┤
│ 层 3 · 上下文、工具目录与行为治理层（平衡缓存账、工具披露与模型行为）      │
│   Context Has a Price · CAPC · Skill Blocks · CacheRouter · TRACE         │
│   XGrammar-2 · TrieAutomata · RepairNotImprovement · Self-Induced Livelock│
├────────────────────────────────────────────────────────────────────────────┤
│ 层 2 · Agent-Native Serving 与 KV 治理层（打破客户端与引擎黑盒墙）         │
│   PagedAttention · RadixAttention · Contexture · CARTA · PORTAL · MiniPIC │
│   SuffixReplay · ThunderAgent · HEAR · Ask the Tool · TripleKV · RampMeter│
├────────────────────────────────────────────────────────────────────────────┤
│ 层 1 · 有状态执行沙箱与操作系统底座（亚毫秒分叉 / 打破高内存低 CPU 墙）    │
│   DeltaBox · Ambar · Tide · CUA-Sandbox · DSec · Sandman                  │
└────────────────────────────────────────────────────────────────────────────┘
```

作为这轮调研的收尾，我也把 2026 年底依然悬而未决的**四道开放硬骨头**记在这里，既算是给自己的下一步留锚点，也方便未来回头对照验证：

1. **真实非幂等世界的验证与编译安全**：PreAct、Agent JIT 和 TomasuLLM 在可脚本重置的沙箱基准里动辄给出几倍到十几倍提速，但真到了发邮件、改生产数据库、金融转账这类**不可逆外部写操作**时，怎么把事务隔离、干跑仿真（Dry-Run）与低成本静态语义校验缝进编译门，目前还远没有成熟标准。
2. **多级委托与 Harness 治理失控**：系统加速往往伴随着更深的子智能体拆分，但 NeurIPS 2026 AgenticOS 的 **BROODS** 实测暴露了一个令人警醒的漏洞——当前主流框架的 `maxturns` 通常只卡住单层循环，却管不住子智能体嵌套委托（实测 5 步限额在故障代理下最坏放行了 **155 次**调用）。生产级运行时必须建立全局委托树预算账本与 OS 级隔离。
3. **全栈评测基准本身的真实性**：2026 年 9 月已有针对具身/VLA 加速基准的审计在 7 大公开基准里揪出 22 个实现 Bug，修完后部分近似加速方法的“反超基线”现象直接反转。Agent 领域同样亟需像 **ServerBench**（arXiv:2611.06841）和 **AgentSysBench** 那样同时覆盖“Harness + 沙箱 + 推理引擎”、强校验真实尾延迟与生成保真度的统一端到端基准。
4. **从零散技巧走向统一 “AgenticOS” 标准接口**：ThunderAgent 的 `program_id`、HEAR 双向协议、MCP 协议、Tide 的 `arena` 内存声明和各种引擎 Hook，现在都在各自切面打通软件栈壁垒。未来谁能把“执行状态—缓存驻留—沙箱生命周期”沉淀成类似 POSIX 之于传统操作系统的统一抽象标准，或许才是决定 Agent 运行时从论文技巧走向基础设施红利的终局分水岭。

---

五篇「Agent 运行时」调研笔记到这里就全部收尾了。回头看，最大的收获其实不是记住哪几篇论文刷高了多少百分比，而是把心里那套**从单步 `tokens/s` 到端到端全栈总账**的直觉彻底立住了——以后不管是挑开源框架、调商用 API 缓存边界，还是自己折腾 Agent Harness，至少知道先去哪一层量瓶颈，也知道避开哪些看着很美、一跑就亏的反直觉深坑。

> 系列导航：上一篇 [（四）打破客户端与引擎的墙](/posts/agent-runtime/04-agent-native-serving-and-sandboxes/) · 回到开篇 [（一）为什么传统 LLM 加速在 Agent 时代撞墙了？](/posts/agent-runtime/01-from-tokens-to-makespan/)

## 参考资料（公开文献索引）

- **动作级投机执行与乱序并行**：
  - _Speculative Actions: A Lossless Framework for Faster Agentic Systems_ (arXiv:2510.04371), 2025–2026.
  - Salesforce Research, _Speculate with Memory_ (arXiv:2607.12236), 2026.
  - _PASTE: Accelerating LLM Agents via Pattern-Aware Speculative Tool Execution_ (arXiv:2603.18897), 2026.
  - _TomasuLLM: Out-of-Order Speculative Execution for Coding Agents_ (arXiv:2609.38201), 2026.
  - _SpecAgent_ (arXiv:2610.21463); _HybridSpec-CUA: Accelerating Long-Horizon Computer-Use Agents_ (arXiv:2612.00870), 2026.
  - Valliappan, _Windowed-MTP: Removing the Full-Context Draft-KV Tax at Million-Token Contexts_, NeurIPS 2026 AgenticOS (arXiv:2607.21535).
- **代码化接口与“编译消除循环”**：
  - Mao et al., _I-PTC: Interactive Programmatic Tool Calling for Stateful Tool-Augmented Agents_, NeurIPS 2026 (arXiv:2611.01446).
  - _Quasar: A Programming Language Specialized for LLM Code Actions_ (arXiv:2506.12202), 2025–2026.
  - Stanford, _Agent JIT Compilation for Latency-Optimizing Web Agent Planning_, ICML 2026 (arXiv:2605.21470).
  - Pine AI, _PreAct: Compiling Verified GUI Agent Trajectories_ (arXiv:2606.17929), 2026.
  - NVIDIA, _Skill Compilation: Execution-Grounded Capsules for Agentic Workflows_, NeurIPS 2026 AgenticOS Oral.
  - _DynBranch_ (NUS, arXiv:2609.31047), 2026; Kumar et al., _TVCache_, ICML 2026.
- **开放挑战与全栈治理基准**：
  - _BROODS: Measuring OS-Level Containment in Eight Agent Frameworks_, NeurIPS 2026 AgenticOS.
  - _ServerBench: Evaluating Specialized LLM Serving Systems_ (arXiv:2611.06841), 2026.
