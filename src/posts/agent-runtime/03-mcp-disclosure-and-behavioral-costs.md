---
title: "Agent 运行时（三）：当 Agent 挂上几百个工具——MCP 披露、受限解码与“保缓存”的行为代价"
date: 2026-12-28
updated: 2026-12-28
description: "「Agent 运行时」系列第三篇：梳理 MCP 规模化工具从检索裁剪到缓存感知披露的三代演进，拆解 XGrammar-2 与 TrieAutomata 等结构化受限解码如何在零缓存失效前提下约束动作，并结合 2026 年公开实证剖析“Mask, Don't Remove”与硬约束背后的隐性行为反噬。"
tags:
  - Agent 运行时
  - MCP
  - 工具调用
  - 受限解码
  - Prefix Caching
  - 系统调研
categories:
  - Agent 运行时
cover: ../../assets/images/agent-runtime-cover.avif
draft: false
summary: "当 Agent 面对数百个动态演化的 MCP 工具时，单纯按需检索会击穿前缀缓存，而工业界流行的“保前缀 + 掩码/网关拦截”虽省下了物理 Prefill，却暴露出拒答能力崩塌、菜单干扰与自发活锁等行为代价。"
readingGuide:
  points:
    - 大规模 MCP 工具接入触发了“Prompt 膨胀 vs 前缀缓存稳定性”的矛盾，推动工具加载从朴素 RAG 检索演进到缓存感知披露与路由隔离（Skill Blocks、CacheRouter、TRACE）。
    - 结构化受限解码（XGrammar → XGrammar-2 / TrieAutomata）在 Decode 阶段对 logits 做掩码过滤，不改动输入 Prompt，从而天然保持 Prefix Cache 不变性。
    - 物理无损绝不等于行为透明：公开实证揭示了硬语法约束引发的拒答崩溃（Repair, Not Improvement）、多余菜单与陈旧历史干扰（ToolMenuBench、When History Lies）以及长程自发活锁（Self-Induced Livelock）。
    - 面对动态工具，运行时本质上在同时权衡“上下文里看得到什么”、“解码器里说得出什么”与“网关里放不放行执行”三层代价。
  terms:
    MCP: Model Context Protocol，将 Agent 客户端与外部工具、数据源解耦的标准化协议，各 Server 以 JSON Schema 暴露工具定义。
    受限解码（Constrained Decoding）: 在模型逐 token 生成前，依据编译好的语法状态机屏蔽非法 token 的 logit，强制输出符合指定 Schema 与合法工具名。
    前缀不变性（Prefix Invariance）: 当推理引擎的前缀缓存键仅由输入 token 决定时，动态调整 Decode 阶段的语法掩码不会造成任何 KV Cache 失效。
    Abstention（拒答/弃权）: 当工具缺失、不可用或任务无法完成时，模型主动放弃错误调用并向用户说明或澄清的能力。
    自发活锁（Self-Induced Livelock）: Agent 在连续报错、网关拒绝或陈旧上下文诱导下陷入反复尝试相同无效动作的空转循环。
  advice: 建议先从第 1–2 节理清“为什么工业界倾向于留着旧工具定义、用受限解码拦住动作”，再重点精读第 3 节的四类行为副作用——这是把“单步物理加速”和“整题任务表现”真正打通的关键一环。
  checklist:
    - 为什么直接用 RAG 每轮检索 Top-K 工具拼进 Prompt 头部，虽然缩短了输入长度，却常常在 Prefix Caching 下更慢更贵？
    - 受限解码（如 XGrammar-2）是如何做到动态禁用某个工具，却不触发任何 KV Cache 重新 Prefill 的？
    - 为什么论文 Repair, Not Improvement 说硬语法约束只是“修补（Repair）”而不是“能力提升（Improvement）”？
    - 当端点不支持动态改解码掩码、只能靠外部网关拦截失效工具时，通常会付出哪两种额外代价？
similarPosts:
  - slug: agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent 运行时（二）：上下文是有价格的——Prefix Caching 的删除账、架构断崖与四条破局流派"
    score: 0.9
  - slug: agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent 运行时（四）：打破客户端与引擎的墙——Agent-Native Serving 与高密度毫秒级沙箱"
    score: 0.86
  - slug: agent-runtime/01-from-tokens-to-makespan
    title: "Agent 运行时（一）：为什么传统 LLM 加速在 Agent 时代撞墙了？"
    score: 0.8
---

在[第二篇](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)算完前缀缓存的删除账、又看过 PORTAL 和 MiniPIC 在混合架构上的局限后，一个很现实的工程问题摆在了面前：

真实生产里的 Coding 或企业 Agent，往往不是只挂着三五个固定函数。随着 **MCP（Model Context Protocol）** 生态普及，一个客户端动辄挂载几十个 Server、几百个工具——而且工具集合在会话中途还是**动态演化**的：中途可能按需检索发现新工具，也可能某个外部服务突然故障、限流或者权限被临时收回，过一会儿又恢复。

如果工具定义全摆在 Prompt 最开头：

- **全量塞进去**：几百个 JSON Schema 光定义就吃掉几万 token，既拖慢 TTFT、烧费用，又严重分散模型注意力；
- **每轮按需改写**：前面刚算过账，开头工具列表一动，后面几万 token 的对话历史 KV Cache 瞬间全废。

于是过去两年，学术界和工业界沿着一条非常清晰的路径演进：**先解决“几百个工具怎么在不碎缓存的前提下按需披露”，再引入“受限解码”在生成期拦住不可用工具，最后才猛然发现——物理上保住了缓存，模型行为上却冒出了一堆意想不到的副作用。**

这篇就把这条脉络完整拆开。

## 一、MCP 规模化危机：从朴素检索到缓存感知披露

先看一眼问题的规模。根据 _MCP Survey_（ACM TOSEM 2025, arXiv:2503.23278）等综述与基准统计，一旦 MCP Server 数量超过两位数，工具 Schema 膨胀（Prompt Bloat）会立刻成为系统的第一道墙（前面提到的 CAPC 论文里，287 个 MCP 工具的原始 Schema 就高达 **94K token**）。

围绕“怎么把这几百个工具喂给模型”，公开研究大致经历了两代演进：

### 第一代：RAG 思路——按需检索，但顺手把缓存砸碎了

2025 年最先涌现的一批工作把检索增强（RAG）直接搬到了工具选择上：

- **RAG-MCP**（arXiv:2505.03275）、**ScaleMCP**（arXiv:2505.06416）与 **MCP-Zero**（arXiv:2506.01056）：不再把所有工具塞进上下文，而是每轮根据当前查询做语义检索，或者让模型先调一个轻量发现接口，只拉回 Top-$K$ 相关工具的 Schema；
- **MCPGateway**（ACM SIGOPS ATC 2026, arXiv:2607.15593）：从系统网关层统一管理大规模 MCP 工具接入、路由与扩容。

这套方案在**单轮独立请求**下效果立竿见影，大幅压缩了 Prompt 长度。但一旦放到**多轮长会话 + Prefix Caching** 下，软肋马上暴露出来：如果每轮都根据新问题重新检索 Top-$K$ 工具并塞回 Prompt 前部，等于每一轮都在修改前缀，导致后续全部对话历史的 KV Cache **轮轮失效**（这也印证了第 2 篇提到的 CAPC 实测：Query-Aware 动态裁剪在 $\tau$-bench 上反而贵了 `+40.1%`）。

### 第二代：把“前缀缓存稳定性”写进工具加载设计

2026 年的公开论文开始把工具披露和 Prefix Caching 放在同一张账本里通盘考虑：

| 公开代表工作                            | 核心设计思路                                                                                    | 解决的痛点与边界                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Skill Blocks** (arXiv:2608.14943)     | 首次在“缓存计费正确”的口径下，系统对比预加载、按需加载、渐进披露与混合四种技能/工具加载策略     | 揭示脱离缓存命中的纯 token 缩减容易失真，需按复用频次权衡加载形态                     |
| **CacheRouter** (arXiv:2608.22708)      | **双路径隔离**：把长尾工具发现与路由交给独立小路由模型，主模型尽量保持稳定前缀，避免频繁改写    | v2 实测在动态 MCP 网关更新下维持高达 **96.4%** 缓存命中率；代价是引入额外路由模型开销 |
| **TRACE** (AAAI 2027, arXiv:2611.34954) | 面向 Prefill 阶段、带**共形风险保证（Conformal Guarantees）**的工具相关性缓存驱逐与 Schema 裁剪 | 在统计意义上控制“把有用工具误裁掉”的风险上界；聚焦 Prefill 裁剪，不管运行时解码撤回   |
| **ToolAttention** (arXiv:2604.21816)    | 探索动态工具门控与延迟 Schema 加载（Lazy Schema Loading）                                       | 降低无关 Schema 的计算 tax，但延迟加载的触发时机仍依赖前端预测准确性                  |

## 二、工业界基线：“Mask, Don't Remove” 与结构化受限解码

按需发现解决的是工具“**进来**”的问题；那工具临时故障、限流或者权限被临时收回，需要“**禁掉**”时怎么办？

工业界给出了一个非常简洁、流传极广的工程范式——以 **Manus** 在 2025 年 7 月公开的 _Context Engineering for AI Agents_ 为代表，核心就三个词：**Mask, Don't Remove（掩码，别删除）**：

1. 已经写进前部 Prompt 的工具定义尽量**不要删除或原地改动**，保住整条 Prefix KV Cache 不碎；
2. 遇到新发现的工具，尽量追加到上下文靠后位置，而不是重写开头；
3. 当某个工具在当前状态下不可用时，改在 **Decode（解码）阶段**用状态机掩码把该工具名屏蔽掉（如果用的是不支持动态语法掩码的商用 API，则退化为允许模型自由生成，但在 **MCP 网关派发前**拦截并返回拒绝报错）。

### 1. 受限解码是怎么做到“零缓存失效”的？

大模型本质上是在每一步 Decode 时，对着整个词表（比如 15 万个 token）输出一组原始打分（logits），再采样出下一个 token。

**受限解码（Constrained Decoding）** 的做法非常直观：把合法的 JSON 结构与当前允许的工具名列表编译成一个**有限状态机（FSM）或下推自动机（PDA）**。模型每准备吐 1 个 token 前，引擎查一下自动机当前状态有哪些合法后继 token，构造一张 `0/1` 位掩码（Bitmask），把所有非法 token 的 logit 强行设为 $-\infty$，这样模型**在数学上绝不可能吐出被禁用的工具名**。

最关键的系统性质叫**前缀不变性（Prefix Invariance）**：

```text
输入 Prompt (含旧工具 B 的定义，一字未改)
  └─▶ Prefill 阶段：Prefix Cache Key 只看输入 token ──▶ 100% 命中旧 KV Cache！
        └─▶ Decode 阶段：加载动态语法 Mask (把工具 B 的 logit 置为 -∞) ──▶ 模型吐不出 B
```

只要推理引擎的 Prefix Cache Key 不绑定解码语法，客户端每一轮都可以随意收紧或放开合法工具集合，**而前缀缓存的额外失效率为零**。

### 2. 从微秒级静态语法到 Agent 动态语法（XGrammar-2 与 TrieAutomata）

早期做受限解码有个老毛病：每生成 1 个 token 都要在 CPU 上遍历十几万词表算一遍合法掩码，拖慢 GPU 推理。2023–2026 年，解码引擎连续迈过了三道坎：

- **ToolDec**（arXiv:2310.07075）：较早把有限状态机引入工具调用，证明免微调即可消除工具名与参数语法错误；
- **XGrammar**（MLSys 2025）：核心突破是把词表拆成**上下文无关 token**（离线一次性预编译好掩码）和**上下文相关 token**（运行时只检查极少数候选），将单步 CPU 掩码开销压到微秒级，几乎不拖慢 GPU；
- **XGrammar-2**（ACM CAIS 2026, arXiv:2601.04426）：专门面向 Agentic LLM 中**工具集动态切换、JSON 与代码标签混排**的场景，通过动态语法结构复用避免了每次增删工具都从头编译整套语法；
- **TrieAutomata**（arXiv:2608.12574）与 **Decode-Time Grammars**（arXiv:2607.18357） / **GramDelta**（arXiv:2611.32807）：分别针对超大规模有限工具名集合（压缩成极速前缀树自动机）和解码期语法片段组合/增量更新做进一步加速（不过像 GramDelta 在原文中也明言目前仅支持单调追加，尚不支持动态撤回）。

## 三、硬币的另一面：保住了物理缓存，却悄悄改坏了模型行为

看到这里，你可能会觉得问题已经完美闭环了：**前缀不动保缓存 + XGrammar-2 微秒级动态掩码（或网关拦截）管安全**，岂不是物理和逻辑双赢？

我一开始也是这么想的——直到翻完 2026 年下半年一整批盯着**模型行为学**的公开实证论文，才发现这个看似无懈可击的架构背后，藏着四类极具杀伤力的**隐性行为代价**。

### 1. 硬语法约束会打崩“拒答/弃权”能力

**_Repair, Not Improvement_**（arXiv:2608.13959）的标题一针见血：**受限解码只是在做表面“修补（Repair）”，并没有让模型真正变聪明（Improvement）。**

论文固定了输入 Prompt 和长度，只比较“加与不加工具名枚举约束”的差异，发现了一个很危险的机制：当任务本该**拒答或向用户澄清**（比如真正需要的工具缺失或被禁用了），无约束模型有时会暴露出想调缺失工具的意图或选择直接放弃；而加上硬枚举约束后，解码器把缺失工具的概率生生掐成零，**原本流向该工具的概率质量被迫重新归一化，强行挤进其他“语法合法但语义完全不对”的工具分支里**，最终导致工具调用的**弃权/拒答准确率大幅崩塌（最高暴跌 `-29.5` 个百分点）**！

另一篇同期研究 **_Constraint Tax_**（arXiv:2606.25605）也从另一侧印证了这一点：输出格式约束本身就会隐性扭曲工具调用入口的触发概率。

### 2. 留着不删的旧菜单和陈旧历史，并不是“隐形的”

哪怕你用掩码或网关彻底封死了某个工具，只要它的定义和历史记录还躺在上下文里，模型的自注意力依然每一层都在读它：

- **_ToolMenuBench_**（arXiv:2606.15508）与 **_When Tools Get in the Way_**（arXiv:2609.14157）系统评测了菜单里无关或多余工具的干扰效应——多出来的工具描述会持续争夺注意力权重，改变模型在合法候选之间的选择分布（不过有意思的是，_ToolMATH_ 等研究也指出，在某些特定模型和任务上干扰项的影响方向并不总是一边倒的，不能简单预设它必然全有害或必然无害）；
- **_When History Lies_**（arXiv:2608.06057）指出，多轮交互中残留的错误示范或过时状态会显著污染后续工具决策；
- **_Masking Stale Observations_**（EMNLP 2026, arXiv:2606.00408）在搜索 Agent 上画出了更精细的“有效区间地图”：遮蔽陈旧观察起初确实能帮模型减少分心，但一旦越过临界阈值、把维持推理连贯性的上下文线索遮断，性能会立刻反噬。

### 3. 单靠外部网关拦截：省了 Prefill，却撞出了 Extra Turn 与自发活锁

在实际生产里，很多受管商用 API 并不开放每轮动态改解码掩码的接口，只能靠“留着旧定义 + 外部网关在执行前拦截”。这立刻暴露出两条截然不同的代价路径：

- **额外请求代价（Extra Turn）**：如果 Prompt 里旧工具的定义还在、模型也没收到任何前置状态信号，它首步极有可能照旧提议那个已下线的工具 $\to$ 网关拒绝并返回报错 $\to$ 模型被迫重来一轮完整生成。这一轮多出来的输出耗时 + 排队等待，很容易把前面 Prefix Cache 省下来的几百毫秒 Prefill 吃得一干二净。
- **自发活锁（Self-Induced Livelock）**：更糟的是，**_Self-Induced Livelock in LLM Agent Harnesses_**（arXiv:2612.29384）和 **_DeLoop_**（arXiv:2610.19376）记录了长程 Agent 里普遍存在的失控模式——当模型不断收到拒绝/失败回执、而上下文里的工具菜单和目标又纹丝不动时，小模型甚至部分大模型很容易陷入反复重试相同或近似无效调用的死循环，不仅拖垮端到端墙钟，还会白烧大量 token。

### 4. 同样的工具定义，换个通道或位置结果就不一样

还有一层经常被忽略的工程细节：为了保缓存，大家习惯把新发现的工具卡追加到对话尾部，而不是塞回开头的 System Prompt。但 **_Same Payload, Different Channel_**（arXiv:2606.00566）等研究表明，**哪怕工具定义的文本一字不差，放在系统角色、工具回执还是用户消息的不同位置，对模型下游调用行为的影响并不等价**——系统省下的只是物理计算，模型看到的却是一个截然不同的语义上下文布局。

## 四、小结：看清客户端工具治理的三层权衡

把这一篇的所有公开实证收拢到一起，你会发现客户端在面对动态 MCP 工具时，本质上是在同时协调三件互相拉扯的事：

| 控制层面                        | 决定什么                       | 对物理缓存的影响                         | 隐藏的行为风险                                                     |
| ------------------------------- | ------------------------------ | ---------------------------------------- | ------------------------------------------------------------------ |
| **上下文可见层**（Prompt 文本） | 模型在注意力里“看得到”哪些工具 | 改动前部会引爆后缀重算；尾部追加可保缓存 | 保留失效定义可能制造菜单干扰；位置/通道变化会偏移调用倾向          |
| **解码约束层**（Logit Mask）    | 模型在词表层“说得出”哪些工具名 | **零缓存失效**（满足前缀不变性）         | 可能扭曲概率分布、压垮本该拒答或澄清的分支（Repair ≠ Improvement） |
| **网关授权层**（执行前校验）    | 外部环境“放不放行”真实副作用   | 零缓存失效（最后的安全底线）             | 无法阻止模型先生成无效提议，易诱发 Extra Turn 与重试活锁           |

这也是为什么 2026 年的 Agent 运行时研究越来越强调：**不能只报缓存命中率（CHR）或单步 TTFT，必须把完整多轮会话里的正确率、拒答率、额外请求次数和真实端到端墙钟一起摊在桌面上对账。**

---

前三篇我们主要站在**客户端上下文、KV Cache 经济学和解码层**的视角，在尽量不碰底层基础设施的前提下见招拆招。但你肯定也注意到了一个反复冒头的根本瓶颈：**客户端（Harness）和推理引擎（Serving）、执行沙箱（Sandbox）之间隔着厚厚的黑盒墙，两边互相盲飞。**

如果干脆推倒这堵墙——让推理引擎原生认识整个 Agent 程序、提前按工具进度三级预取 KV Cache，同时把底层沙箱的密度和状态快照速度压到亚毫秒级，系统能释放出多大空间？这就是 **[第 4 篇](/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)** 要展开的两条硬核基础设施战线。

> 系列导航：上一篇 [（二）上下文是有价格的](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/) · 下一篇 [（四）打破客户端与引擎的墙](/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)

## 参考资料（公开文献索引）

- **MCP 生态与规模化工具披露**：
  - Hou et al., _Model Context Protocol (MCP): Landscape, Security Threats, and Future Research Directions_, ACM TOSEM 2025 (arXiv:2503.23278).
  - Gan et al., _RAG-MCP_ (arXiv:2505.03275), Lumer et al., _ScaleMCP_ (arXiv:2505.06416), Fei et al., _MCP-Zero_ (arXiv:2506.01056), 2025.
  - Li et al., _Scaling LLM Agent Tool Access: The MCP Gateway_, ACM SIGOPS ATC 2026 (arXiv:2607.15593).
  - Nakasuji et al., _Skill Blocks: How Should an Agent Load Its Skill? A Caching-Correct Comparison_ (arXiv:2608.14943), 2026.
  - Zha et al., _CacheRouter: A Dual-Path Tool Routing Architecture with Cache-Preserving Main-Model Isolation_ (arXiv:2608.22708), 2026.
  - Luo et al., _TRACE: Tool-Relevance-Aware Cache Eviction with Conformal Guarantees for Agentic Inference_, AAAI 2027 (arXiv:2611.34954).
  - Sadani et al., _ToolAttention: Tool Attention Is All You Need_ (arXiv:2604.21816), 2026.
- **工业界实践与结构化受限解码引擎**：
  - Manus AI, _Context Engineering for AI Agents: Lessons from Building Manus_, Technical Blog, Jul 2025.
  - _ToolDec: Don't Fine-Tune, Decode_ (arXiv:2310.07075); Dong et al., _XGrammar_, MLSys 2025.
  - _XGrammar-2: Dynamic and Efficient Structured Generation Engine for Agentic LLMs_, ACM CAIS 2026 (arXiv:2601.04426).
  - _Trie Automata for Constrained Decoding over Large Finite Sets_ (arXiv:2608.12574); _Decode-Time Grammars_ (arXiv:2607.18357); _GramDelta_ (arXiv:2611.32807), 2026.
- **约束解码与残留上下文的行为副作用**：
  - _Repair, Not Improvement: Decomposing Constrained Decoding in Tool-Call Abstention_ (arXiv:2608.13959), 2026.
  - _Constraint Tax_ (arXiv:2606.25605); _Same Payload, Different Channel_ (arXiv:2606.00566), 2026.
  - _ToolMenuBench_ (arXiv:2606.15508); _When Tools Get in the Way_ (arXiv:2609.14157); _When History Lies_ (arXiv:2608.06057), 2026.
  - _Masking Stale Observations Helps Search Agents — Until It Doesn't_, EMNLP 2026 (arXiv:2606.00408).
  - _DeLoop: Repeated Actions as Self-Supervision for Long-Horizon Agents_ (arXiv:2610.19376); _Self-Induced Livelock in LLM Agent Harnesses_ (arXiv:2612.29384), 2026.
