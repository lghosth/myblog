---
title: "Agent 运行时（一）：为什么传统 LLM 加速在 Agent 时代撞墙了？"
date: 2026-12-28
updated: 2026-12-28
description: "开启「Agent 运行时系统加速」调研系列的第一篇：从日常跑长程 Coding Agent 的痛点出发，梳理 2023–2026 年公开论文揭示的四大系统瓶颈、三大反直觉性能陷阱，并彻底拆解 PagedAttention 与 RadixAttention 下“改 1 个 token 为何引爆整条前缀缓存”的底层因果机制。"
tags:
  - Agent 运行时
  - LLM Serving
  - KV Cache
  - Prefix Caching
  - 系统调研
categories:
  - Agent 运行时
cover: ../../assets/images/agent-runtime-cover.avif
draft: false
summary: "从单次推理吞吐（tokens/s）转向任务级端到端墙钟（Task Makespan）的范式转移：拆解 Agent 串行环路中的瓶颈漂移、沙箱密度墙、上下文膨胀税与三大反直觉陷阱，并从因果注意力与链式前缀哈希解释 Prefix Cache 雪崩的数学根源。"
readingGuide:
  points:
    - Agent 是“推理—工具执行—观察回填”的强有状态串行环路，单纯压榨单步 tokens/s 已触及阿姆达尔定律天花板。
    - 生产级测量暴露了三大反直觉陷阱：盲目摘要压缩击穿缓存（压缩–缓存悖论）、强行少思考反而拉长总步数、抓屏 I/O 太快反诱发额外等待。
    - Prefix Cache 改前部 1 个 token 就导致后面整条链失效，不是树结构偷懒，而是因果注意力多层数值污染与位置偏移的必然结果。
    - 沙箱密度瓶颈的本质是“74%–91% 的时间在等 LLM，CPU 空转 90% 以上，内存却因保留状态被占满”。
  terms:
    Task Makespan: 任务端到端总墙钟时间，涵盖多轮 LLM 推理、工具/沙箱等待与失败重试，而非单次请求的生成速度。
    TTFT: Time To First Token，首字延迟，主要由输入 Prompt 的 Prefill 计算耗时决定。
    PagedAttention: vLLM 提出的分页 KV Cache 管理机制，将连续显存切为固定大小 Block，消除碎片并支持跨请求共享。
    RadixAttention: SGLang 提出的前缀树（Radix Tree）缓存复用机制，按完整 token 前缀链式匹配可复用的 KV Block。
    Compaction–Cache Paradox: 压缩–缓存悖论，即做历史摘要虽缩短了文本，却破坏了 Prefix Cache 并可能诱发模型重调工具，导致总耗时不降反升。
  advice: 如果你刚接触 LLM 推理系统，建议先通读第 2 节的四个瓶颈直觉，再重点精读第 4 节关于“改 1 个 token 为何全链失效”的因果拆解；这会直接决定你能不能看懂本系列第 2 篇的缓存经济学。
  checklist:
    - 为什么在 30 轮工具调用里，删掉第 2 轮一个过时的 5000-token 网页输出，总耗时反而可能变慢？
    - 为什么说“沙箱密度瓶颈”不是因为工具算力太重，而是因为“等 LLM 的时间太长”？
    - KV Cache 已经按 Block 分块了，为什么修改第 1 个块里的 1 个 token，不能只重算第 1 块而继续复用后面的块？
    - 为什么有些在单步指标上看起来“更省”的优化（少思考、快截屏），在整题墙钟上反而变慢？
similarPosts:
  - slug: agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent 运行时（二）：上下文是有价格的——Prefix Caching 的删除账、架构断崖与四条破局流派"
    score: 0.92
  - slug: agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent 运行时（四）：打破客户端与引擎的墙——Agent-Native Serving 与高密度毫秒级沙箱"
    score: 0.84
  - slug: ai-coding-workflow-long-horizon-acp
    title: "长程 Agent 任务演进：从文档接力、Codex goal 循环到 ACP 与 Kettu 协作平台"
    score: 0.68
---

前段时间写[长程 Agent 任务演进](/posts/ai-coding-workflow-long-horizon-acp/)时，我翻过一批自己跑了四五个小时的编码会话日志：上下文不知不觉滚到七十多万 token，一撞上限就触发被动摘要压缩，压缩完接着跑，不仅前面踩出来的微妙边界条件容易被抹平，整场会话累计扫过的 token 还动辄上亿。

用得越重，心里冒出来的系统问题就越多：

- 同样是等一个任务跑完，有时候慢在模型生成，有时候慢在本地测试和环境等待，优化的抓手到底在哪一层？
- 推理引擎明明已经做了 KV Cache 分块和前缀缓存，为什么只要前面上下文一动，后面一大截好像就全白算了？
- 学术界和工业界过去两年到底在探索哪些解法？为什么很多直觉上“肯定能加速”的办法（比如压缩历史、减少思考、加快 I/O），放到真实 Agent 里反而越优化越慢？

带着这些问题，我最近系统翻了一轮 2023 到 2026 年的公开顶会论文与工程资料，决定把这份学习与调研过程整理成一个新的 **「Agent 运行时」** 系列笔记。系列一共规划 5 篇，从底层直觉一路推演到最新的系统前沿，这篇作为第一篇，先把**问题地图**和**最底层的两个认知地基**立起来。

## 一、范式转移：从单步 `tokens/s` 到任务总墙钟

过去聊 LLM 加速，大家默认盯的是单次无状态请求的吞吐量（`tokens/s`）——做量化、算子融合、连续批处理（Continuous Batching）、常规投机解码。这套方法对单轮问答非常有效，但放到编程、深度研究、桌面操作（Computer-Use）这类长程 Agent 身上，很快就撞上了**阿姆达尔定律（Amdahl's Law）**的天花板。

原因很朴素：真实 Agent 运行时（Harness）驱动的不是一次性文本补全，而是一个**强有状态的串行循环**：

1. **Harness（客户端编排层）**：把系统提示词、工具目录（Schemas）、历史对话与工具返回观察（Observation）拼成新一轮 Prompt，发给模型；
2. **LLM Serving 引擎（vLLM / SGLang 等）**：做分词、匹配历史 Prefix KV Cache、计算未命中部分的 Prefill（决定首字延迟 TTFT），再逐 token Decode 生成结构化工具调用；
3. **工具与沙箱环境（MCP Server / 容器 / 桌面）**：执行代码、检索网页、查数据库或操作 GUI，把冗长的原始输出塞回上下文，开启下一轮循环。

如果第 $i$ 轮模型发出了一批可并行的动作 $B_i$，整个任务的端到端墙钟时间（Task Makespan）可以近似写成：

$$T_{\text{loop}} = \sum_{i} \left( T_{\text{llm}}(i) + \max_{a \in B_i} T_{\text{tool}}(a) \right)$$

每一轮的工具观察都是下一轮推理的前置条件，传统的批内并行跨不过轮次边界。到了 2026 年，像 OSWorld 2.0 这样的桌面工作流评测，单个任务甚至需要连续执行超过 250 步操作——这时候，决定体验和费用的不再是单次吐字有多快，而是**整个软件栈（Harness × 推理引擎 × 沙箱 × 模型行为）的联合效率**。

## 二、真实轨迹里的四个系统瓶颈

2026 年陆续出现了一批大规模生产轨迹与全栈基准测量研究，把“Agent 到底慢在哪、贵在哪”第一次用硬数据摊开了。我读下来印象最深的是下面四个结构性瓶颈。

### 1. 瓶颈会随任务剧烈漂移，静态调优直接失效

**AgentSysBench**（arXiv:2608.15127）解剖了 10 类主流 Agent 应用（包括 RAG、DeepResearch、Mini-SWE、Codex、WebAgent、GUIAgent、Claude Code、Pi-AutoR 等），发现在其中 **5 类**应用里，非 LLM 组件主导或共同主导了端到端时延：

- 在桌面操作（GUIAgent）与科学实验（Pi-AutoR）任务中，非 LLM 工具与环境耗时占比高达 **70%–90%**；
- 但在开启显式思维链（Thinking Mode）的客服推理任务（如 $\tau^2$-Bench）中，工具执行只占墙钟时间的 **4.1%**，大头反而是冗长的思考解码；
- 同一个组件在不同任务上的耗时差异可以拉大到 **32 倍**。

另一项研究 CPU 竞争与 LLM 延迟耦合的工作（arXiv:2609.19947）给出了一个很扎心的反例：对 CPU 竞争激烈的本地检索问答（HotpotQA），限制并发工具准入能让平均延迟下降 **3.23×**；但把完全相同的限流策略套到代码修复（SWE-bench）上，平均延迟反而**恶化了 2.76×**。

### 2. 沙箱密度瓶颈：CPU 闲了九成，内存却爆了

刚开始读沙箱论文时，我有一个困惑：**既然编程和桌面 Agent 跑工具挺耗时的，为什么大家总提“沙箱密度瓶颈”？干脆用完就销毁容器不行吗？**

顺着论文往下看才反应过来，Agent 离不开沙箱有两个刚性原因：一是**安全隔离**（防模型删库或跑坏宿主机），二是**状态必须跨轮留存**——修一个 Bug 往往要跑几十轮，第 1 轮 `git clone` 装依赖，第 5 轮改源码，第 6 轮跑测试，第 10 轮可能还挂着后台数据库进程。如果每轮都冷启动重建容器，光恢复环境和进程状态就能把整题拖垮。

但长期保活立刻制造了极端的资源错配：一轮循环里，沙箱跑工具可能只用 **0.5 秒 CPU**，接下来 **10–30 秒**都在发呆等大模型思考和吐字。几家工业界公开的生产测量数字惊人一致：

| 公开来源                              | 观测对象                      | 沙箱闲置与资源利用率实测                                                                    |
| ------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------- |
| **Amazon Sandman** (arXiv:2610.39711) | 生产级 SWE-bench RL 轨迹      | **74%–91%** 生命周期在等待 LLM；抽样 Pod 实际仅用申请 CPU 的 **10.5%**、内存的 **1.9%**     |
| **DeepSeek DSec** (arXiv:2609.22978)  | 大规模容器与 MicroVM 集群     | 约 **90%** 沙箱平均 CPU 利用率 **≤ 5%**，但中位存活长达 **15.5–17.4 分钟**（P99 超 3 小时） |
| **Ambar** (arXiv:2611.35212)          | 高密度交互式代码 Agent 宿主机 | 宿主机内存预留高达 **93%–96%** 时，实际 CPU 使用率只有 **5.6%–9.1%**                        |

这就是所谓的**沙箱密度瓶颈**：你想在一台机器上塞下更多并发 Agent 或大规模 RL Rollout，结果 **90% 以上的 CPU 核心在空转，内存却早就被“发呆的有状态容器”占满了**。Daytona 团队（arXiv:2607.01415）把不同沙箱基底的开销外推到 100 万条 150 步编码轨迹后发现，仅基底选型差异就会在总工作时上拉出 **1.8×** 的差距（6,495 vs 11,811 worker-hours）。

### 3. 上下文膨胀税：单轮只加 1K，背后拖着 40K

在标准 ReAct 工具循环里，工具定义（Schema）加上冗长的网页、终端日志和 SQL 输出，膨胀速度快得离谱：实测仅到**第 4 步时，工具返回观察就已占据总上下文的 96.7%**。在具身多轮推理任务（arXiv:2611.01404）里，完整提示词长度与单轮新增输入的中位比值达到 **25.5×**；在公开 SWE-bench 编程轨迹中，单轮新增输入往往只有千级 token，但背后拖着 **10K–40K** 的完整历史前缀。

这意味着：只要前缀缓存能稳稳命中，每轮只需要增量算这 1K token；一旦缓存失效或被驱逐，立刻就要重算前面几万 token，延迟和费用瞬间指数级放大。

### 4. 系统优化与模型行为的强耦合

传统数据库或网络优化，只要接口返回值等价，快就是绝对的好。但在 Agent 里，**任何改动上下文、缩短思考、调整工具返回时机的系统手段，都可能悄悄改变大模型下一步的决策分布**——哪怕单步省下了几百毫秒，只要诱发模型多走了一轮错误重试（Extra Turn），整题耗时就会不降反升。

## 三、2026 年公开实证揭穿的三大“反直觉陷阱”

上面第 4 点听起来有点抽象，但 2026 年的几篇实证论文直接给出了非常硬核的反例，专门打脸各种“拍脑袋优化”：

:::warning title="陷阱 1：压缩–缓存悖论（Compaction–Cache Paradox）"
既然第 4 步工具输出就占了 96.7% 上下文，定期把历史总结压缩一下不就好了？

微软研究院 2026 年发布的 **CompactionBench** 证实，常规对话摘要压缩会带来显著的前台延迟，并大幅削弱前缀缓存复用（第三方架构解读引述其生产追踪数据：中位单次压缩虽然删掉了 **72.9%** 的提示词 token，但因为改写了历史前缀，中位前缀缓存命中率从 **99% 暴跌至 27%**，且摘要生成本身占了受影响轮次约 **22%** 的前台执行时间）。

与此同时，_Don't Break the Cache_（arXiv:2601.06007）在主流商用 API 上做对照实验发现，盲目开启“全量上下文缓存”会因高频写入动态工具结果引入额外写缓存税，反而使 GPT-4o 的 TTFT **恶化 8.8%**。而 **TRACER**（arXiv:2608.29363）进一步指出第二重坑——**压缩–后果鸿沟**：一旦把关键表结构或早期文件片段压没了，模型后续被迫重新调工具再查一遍，单次补救就把省下的 token 和时间全吐回去了。
:::

:::warning title="陷阱 2：思考力度与总耗时的倒挂（Reasoning Effort Paradox）"
直觉上觉得“让模型少想一点，生成 token 少了，肯定更快”。

但 **CUA-Speedrun**（arXiv:2609.40284）实测发现，把 Gemini 3 Flash Preview 调到低思考力度后，单步输出确实少了（1,598 vs 4,125 token），却因为决策变拙劣触发了大量失败重试（平均步数从 **32.5 步飙到 56.0 步**），最终平均总耗时高达 **492 秒**（得分 33.6%）；反而把思考力度提到中等后，总耗时近乎腰斩到 **268 秒**，得分还跃升至 **57.6%**。
:::

:::warning title="陷阱 3：快 I/O 竞态减速（Fast I/O Slowdown）"
同样来自 **CUA-Speedrun**：把桌面操作 Agent 的截屏 I/O 加速之后，GPT-6 Astra 的平均任务耗时不但没快，反而从 **89.5 秒恶化到 99.0 秒（变慢 11%）**。原因让人哭笑不得——抓屏太快了，对话框和页面 UI 根本还没渲染完就返回了旧画面，逼得 Agent 额外插入长达数秒的等待和二次截屏轮次。
:::

这三条陷阱串在一起，指向了 Agent 运行时研究最核心的一条铁律：**永远不能孤立地看单步吞吐或单步省下的 token，必须把“缓存物理代价”和“多轮行为后果”放进同一个端到端总账里核算。**

## 四、补齐第一块底层地基：为什么改 1 个 token，后面整条 KV Cache 全失效？

在理解后面所有缓存调度与上下文管理论文之前，有一个底层问题必须先彻底想透。

现代推理引擎（vLLM、SGLang）已经做了两层经典的 KV Cache 工程优化：

1. **Prefill 与 Decode 分离**：收到输入 Prompt 后，引擎先一次性并行算出所有输入 token 在每一层的 Key/Value 矩阵并存进显存（这一步叫 **Prefill**，耗时就是首字延迟 **TTFT**）；之后逐个生成新 token 时，直接复用已算好的 KV Cache（这一步叫 **Decode**）。
2. **PagedAttention（SOSP'23）与 RadixAttention（NeurIPS'24）**：像操作系统虚拟内存分页一样，引擎把连续 KV Cache 切成固定大小的 **Block**（如每 16 个 token 一块），并用前缀树（Radix Tree）组织所有请求的 token 序列。只要新请求的开头和历史请求逐 token 一致，就能直接命中旧 Block，跳过这部分 Prefill，只算分叉点之后的新增 token。

读到这里，我当时立刻冒出了一个非常自然的疑问：

> **既然 KV Cache 已经按 Block 分块了，如果我只改了第 1 个 Block 里的 1 个 token，难道不是只坏掉第 1 块吗？为什么大家都说只要前面改了 1 个 token，后面哪怕几万个没动过的 token、几十个 Block 全都作废、必须全部重算？**

把 Transformer 的计算图顺一遍，答案其实非常干脆——**不是前缀树偷懒，而是数学上后面的旧 KV 已经全算错了**。

### 1. 因果注意力的多层数值污染（哪怕是等长替换）

KV Cache 里存的不是原始文字，而是经过每一层 Transformer 计算出来的**上下文相关向量**。在自回归（Causal）注意力机制里，第 $j$ 个位置的词在第 $1$ 层做 Self-Attention 时，必须回头看前面所有位置 $1, 2, \dots, j$ 的 Key 和 Value 并加权求和。

假设第 1 个 Block 里的第 2 个 token $x_2$ 被修改了（哪怕只是把 `cat` 等长换成 `dog`）：

- **修改点之前（$x_1$）**：因果掩码决定了它看不到 $x_2$，所以它在所有层的 $(K, V)$ 纹丝不动 $\implies$ **修改点之前的 Block 100% 安全可复用**。
- **修改点之后（比如远在第 10 个 Block 里的 $x_{160}$，原文一个字都没改）**：
  - 在**第 1 层**，$x_{160}$ 算注意力时，Query $Q_{160}^{(1)}$ 必须去点积已经变了的 $K_2^{(1)}$、并对变了的 $V_2^{(1)}$ 加权 $\implies$ 第 1 层输出的隐状态 $h_{160}^{(1)}$ **变了**；
  - 进入**第 2 层**，第 2 层的 $K_{160}^{(2)}, V_{160}^{(2)}$ 是由 $h_{160}^{(1)}$ 线性投影算出来的 $\implies$ 它们也跟着**全变了**；
  - 逐层放大到第 32 层、第 80 层——**从修改点往后的每一个 token、每一层缓存的旧 KV 值，在数学上都已经不再等于正确答案了**。

### 2. 插入或删除带来的位置编码错位

如果你不只是等长替换，而是**删除或插入**了几个 token（比如删掉工具目录里一个旧工具、或者删掉第 2 轮的网页观察），后果更直接：后面所有 token 的绝对位置编号 $m$ 全都发生了平移（$m \to m \pm \Delta$）。主流模型普遍使用的 **RoPE（旋转位置编码）** 会把位置编号直接烘焙进存入缓存的 Key 向量里，位置一错位，连第 1 层的 Key 都瞬间作废。

### 3. 引擎的必然选择：链式前缀哈希

正因为后面的每个 Block 在数学上都强依赖于前面全部历史，vLLM APC 和 SGLang RadixAttention 给每个 Block 生成缓存 Key 时，**不会只对本块内的 16 个 token 做哈希，而是把上一块的哈希一起揉进来做链式哈希**：

$$\text{Key}(\text{Block}_k) = \text{Hash}\Big(\text{Key}(\text{Block}_{k-1}),\ \text{Tokens}(\text{Block}_k)\Big)$$

于是：

```text
Block 1 (改了 1 个 token) ─▶ Key 改变 ─▶ 前缀树在这里分叉失配
  └─▶ Block 2 (原文未改) ─▶ 链式 Key 改变 ─▶ 缓存失效，必须重算
        └─▶ Block 3..N (几万 token 历史) ─▶ 全部失效，触发全量重 Prefill
```

这也解释了一个非常现实的系统痛点：**工具目录和系统状态偏偏常年排在 Prompt 最开头**。只要你在前面动态增删改哪怕一点内容，后面几万 token 的热缓存就会瞬间雪崩。

:::info title="留一个给第 2 篇的伏笔"
顺着这个疑问再往前想一步：**那学术界有没有尝试“打破严格数学等价”，强行把后面没改过的 Block 拼起来复用？**

有！而且这直接引出了 2026 年最热闹的两条路线——**逻辑视图掩码（如 PORTAL）**和**位置无关缓存（如 MiniPIC / ContextPilot）**。但它们一撞上 2026 年流行的**混合架构大模型（Attention + Mamba/GDN）**，又露出了极其有意思的架构级短板。这些我们留到[第 2 篇](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)一起手算拆透。
:::

## 五、本系列后续路线图

这篇先把“为什么传统 LLM 加速在 Agent 时代失灵”和“Prefix Cache 为何如此脆弱”两块地基铺平了。接下来四篇会沿着 Agent 运行时的四层架构逐层展开：

| 篇目                                                                        | 主题                    | 核心探索问题                                                                                                                      |
| --------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **第 1 篇（本篇）**                                                         | 总论与地基              | 从 `tokens/s` 到任务总墙钟；三大反直觉陷阱；Prefix Cache 链式失效根源                                                             |
| **[第 2 篇](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)**   | 缓存经济学与架构断崖    | 手算前缀缓存下的删除盈亏公式；对比四条上下文/KV 破局流派；拆解 RoPE 与混合架构（Mamba/GDN）超大块断崖                             |
| **[第 3 篇](/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)** | 工具生态与行为代价      | MCP 大规模工具动态披露；受限解码（XGrammar-2 / TrieAutomata）如何做到改动作不毁缓存；硬约束与残留菜单引发的“行为反噬”             |
| **[第 4 篇](/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)**  | 跨层 Serving 与沙箱底座 | 打破客户端与引擎的“互相盲飞”（Continuum / ThunderAgent / HEAR / TripleKV）；破解沙箱密度墙与毫秒级快照（DeltaBox / Ambar / Tide） |
| **[第 5 篇](/posts/agent-runtime/05-speculation-and-compilation/)**         | 投机执行与编译消循环    | 动作级投机与乱序执行（PASTE / TomasuLLM）；从代码化接口（I-PTC）到“编译消除循环”（Agent JIT / PreAct）；走向 AgenticOS 的开放难题 |

下一篇继续阅读：[Agent 运行时（二）：上下文是有价格的——Prefix Caching 的删除账、架构断崖与四条破局流派](/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)。

## 参考资料（公开文献索引）

- **KV Cache 与前缀复用基础**：
  - Kwon et al., _Efficient Memory Management for Large Language Model Serving with PagedAttention_ (vLLM), SOSP 2023.
  - Zheng et al., _SGLang: Efficient Execution of Structured Language Model Programs_ (RadixAttention), NeurIPS 2024.
- **Agent 全栈瓶颈与基础设施税测量**：
  - _AgentSysBench_ (arXiv:2608.15127), 2026.
  - _CPU Allocation and LLM Serving Latency Contention_ (arXiv:2609.19947), 2026.
  - _Sandman_ (Amazon, arXiv:2610.39711), _DSec_ (DeepSeek, arXiv:2609.22978), _Ambar_ (UT Austin & Meta, arXiv:2611.35212), _Rollout Infrastructure Tax_ (Daytona, arXiv:2607.01415), 2026.
  - _Embodied Multi-Turn Reasoning Context Tax_ (arXiv:2611.01404), 2026.
- **压缩–缓存悖论与反直觉性能陷阱**：
  - Microsoft Research, _Benchmarking Long-Horizon Agent Context Compaction with CompactionBench_, 2026.
  - Lumer et al., _Don't Break the Cache: An Evaluation of Prompt Caching for Long-Horizon Agentic Tasks_ (arXiv:2601.06007), 2026.
  - _TRACER: Per-Tool Context Retention for LLM Agents_ (arXiv:2608.29363), 2026.
  - _CUA-Speedrun_ (arXiv:2609.40284), 2026.
