---
title: "Agent Runtime (1): Why Traditional LLM Acceleration Hits a Wall in the Agent Era"
date: 2026-12-28
updated: 2026-12-28
description: "Part 1 of the Agent Runtime Systems survey series: starting from real pain points running long-horizon coding agents, examining four structural bottlenecks and three counterintuitive performance traps from 2023–2026 research, and unpacking why changing a single leading token invalidates the entire prefix KV cache."
tags:
  - Agent Runtime
  - LLM Serving
  - KV Cache
  - Prefix Caching
  - Systems Survey
categories:
  - Agent Runtime
cover: ../../../assets/images/agent-runtime-cover.avif
draft: false
summary: "Why optimizing single-request tokens/s hits Amdahl's Law in multi-turn agent loops: dissecting shifting bottlenecks, the sandbox density wall, context bloat tax, three counterintuitive performance traps, and the causal-attention math behind prefix-cache invalidation cascades."
readingGuide:
  points:
    - 'Agents execute stateful, serial "reason → tool call → observation" loops, where optimizing single-step tokens/s quickly hits Amdahl''s Law.'
    - "Production studies reveal three counterintuitive traps: naive compaction breaks prefix caching (the Compaction–Cache Paradox), lowering reasoning effort inflates total step count, and faster screenshot I/O triggers extra UI-wait turns."
    - "Modifying one early token invalidates all downstream KV blocks not because prefix trees are lazy, but because multi-layer causal attention and positional shifts mathematically invalidate every subsequent KV entry."
    - "The sandbox density wall stems from containers spending 74%–91% of their lifetime waiting on the LLM—leaving over 90% of CPU cores idle while pinning host RAM to preserve state."
  terms:
    Task Makespan: End-to-end wall-clock time to complete an entire multi-turn agent task, including LLM inference, tool/sandbox waits, and retries.
    TTFT: Time To First Token, dominated by prefill compute over uncached input prompt tokens.
    PagedAttention: vLLM's virtual-memory-style paged KV cache manager that slices KV memory into fixed-size blocks to eliminate fragmentation and enable sharing.
    RadixAttention: SGLang's prefix-tree KV cache architecture that matches and reuses cached KV blocks across requests sharing identical token prefixes.
    Compaction–Cache Paradox: Summarizing old history shrinks prompt tokens on paper, but rewrites the prefix, destroys prefix-cache hit rates, and can provoke costly tool re-invocations.
  advice: If you are new to LLM serving systems, skim Section 2 to build intuition for the four bottlenecks, then read Section 4 carefully—the causal-attention invalidation chain is the foundation for the cache economics in Part 2.
  checklist:
    - In a 30-turn tool loop, why can deleting a stale 5,000-token webpage from turn 2 actually make the overall task slower?
    - Why is the "sandbox density bottleneck" caused by waiting on the LLM rather than heavy tool compute?
    - If KV caches are already split into blocks, why can't the engine recompute only the first modified block and keep reusing the rest?
    - Why do local single-step wins (less thinking, faster screen capture) sometimes increase end-to-end task latency?
similarPosts:
  - slug: en/agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent Runtime (2): Context Has a Price — Prefix-Cache Economics, Hybrid Cliffs, and Four Design Schools"
    score: 0.92
  - slug: en/agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent Runtime (4): Breaking Down the Walls — Agent-Native Serving and Millisecond High-Density Sandboxes"
    score: 0.84
  - slug: en/agent-runtime/03-mcp-disclosure-and-behavioral-costs
    title: "Agent Runtime (3): Scaling to Hundreds of MCP Tools — Disclosure, Constrained Decoding, and Behavioral Costs"
    score: 0.8
---

While writing up my notes on [evolving long-horizon coding agent workflows](/posts/ai-coding-workflow-long-horizon-acp/) (Chinese edition), I dug through several four- to five-hour coding session logs. Context windows quietly snowballed past 700,000 tokens before slamming into passive compaction; once compacted, subtle edge cases discovered earlier got flattened out, and cumulative scanned tokens across a single session easily crossed hundreds of millions.

The heavier I used autonomous agents, the more low-level systems questions piled up:

- When waiting for a task to finish, sometimes the bottleneck is model decoding and sometimes it is local test execution or environment waits—where does the real leverage live?
- Modern inference engines already partition KV caches into blocks and support prefix caching. Why does touching a single early section of the prompt seem to wipe out caching for everything after it?
- What has the systems research community actually built over the past two years, and why do seemingly obvious optimizations—summarizing history, thinking less, speeding up I/O—often make real agents _slower_?

To answer those questions systematically, I surveyed published papers and engineering reports from 2023 through 2026 and organized the journey into this five-part **Agent Runtime Systems** series. In this first installment, we map out the problem space and lay down two foundational mental models.

## 1. Paradigm Shift: From `tokens/s` to End-to-End Task Makespan

Traditional LLM serving optimization centers on single-request, stateless throughput (`tokens/s`)—quantization, fused kernels, continuous batching, and standard speculative decoding. Those techniques work wonders for one-shot chat, yet on multi-turn coding, deep research, and computer-use agents they rapidly collide with **Amdahl's Law**.

The reason is structural. A real agent runtime (harness) drives a **stateful, serial feedback loop**:

1. **Harness (Client Orchestration)**: assembles system instructions, tool schemas, conversation history, and raw tool observations into the next prompt.
2. **LLM Serving Engine (vLLM / SGLang)**: tokenizes the input, matches reusable prefix KV cache blocks, runs prefill over uncached tokens (governing TTFT), and decodes a structured tool call token by token.
3. **Tools & Sandbox (MCP Server / Container / Desktop)**: executes shell commands, queries, or UI actions and feeds bulky raw outputs back into context for the next turn.

Given a batch of concurrent actions $B_i$ emitted on turn $i$, end-to-end task wall-clock time (Task Makespan) can be approximated as:

$$T_{\text{loop}} = \sum_{i} \left( T_{\text{llm}}(i) + \max_{a \in B_i} T_{\text{tool}}(a) \right)$$

Every turn's observation is a hard serial dependency for the next turn's inference; conventional intra-batch parallelism cannot cross turn boundaries. By 2026, long-horizon desktop benchmarks such as OSWorld 2.0 routinely require over 250 consecutive steps per task. At that scale, user experience and compute cost are governed by the **joint efficiency of the entire stack (Harness × Serving Engine × Sandbox × Model Behavior)**.

## 2. Four Structural Bottlenecks Observed in Real Traces

Large-scale production traces and full-stack benchmarks published in 2026 put hard numbers behind where agent time and money actually go. Four bottlenecks stand out.

### 1. Shifting Bottlenecks Break Static Tuning

**AgentSysBench** (arXiv:2608.15127) profiled 10 mainstream agent categories (including RAG, DeepResearch, Mini-SWE, Codex, WebAgent, GUIAgent, Claude Code, and Pi-AutoR) and found that non-LLM components dominate or co-dominate end-to-end latency in **5 of the 10**:

- In desktop (GUIAgent) and scientific automation (Pi-AutoR) workloads, non-LLM tools and environments account for **70%–90%** of wall time;
- Conversely, in explicit thinking-mode customer-service benchmarks ($\tau^2$-Bench), tool execution takes only **4.1%** of wall time while redundant reasoning decoding dominates;
- Latency for the exact same component can vary by **32×** across workloads.

Another study on CPU contention versus LLM serving latency (arXiv:2609.19947) delivered a striking warning: throttling concurrent local tool execution cut average latency by **3.23×** on CPU-bound retrieval QA (HotpotQA), yet applying the exact same throttling policy to code repair (SWE-bench) made average latency **2.76× worse**.

### 2. The Sandbox Density Wall: 90% Idle CPU, 95% Full RAM

Early on, I wondered: _if sandboxes are so expensive to keep around, why not spin up a fresh container per tool call and tear it down right away?_

Two hard requirements forbid that. First, **isolation**: autonomous models can run destructive commands and cannot execute directly on a host. Second, **cross-turn statefulness**: fixing a single bug takes dozens of turns—cloning a repo and installing dependencies on turn 1, editing files on turn 5, running `pytest` on turn 6, keeping a local database alive on turn 10. Cold-starting and reconstructing that state every turn would destroy end-to-end latency.

Keeping sandboxes alive, however, creates an extreme resource mismatch. A container may burn **0.5 seconds** of CPU running a command, then sit completely idle for **10–30 seconds** waiting for the LLM to think and decode. Industry measurements converge on the same picture:

| Public Source                         | Workload                            | Measured Sandbox Utilization                                                                         |
| ------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Amazon Sandman** (arXiv:2610.39711) | Production SWE-bench RL rollouts    | **74%–91%** of lifetime spent waiting on LLM; sampled Pods used **10.5%** of CPU and **1.9%** of RAM |
| **DeepSeek DSec** (arXiv:2609.22978)  | Large-scale container/MicroVM fleet | ~**90%** of sandboxes average **≤ 5%** CPU, yet stay alive **15.5–17.4 min** median (P99 > 3 h)      |
| **Ambar** (arXiv:2611.35212)          | High-density coding-agent hosts     | Host RAM reservation hits **93%–96%** while actual CPU utilization sits at just **5.6%–9.1%**        |

That is the **sandbox density wall**: when trying to pack more concurrent agents or RL rollouts onto a host, **RAM fills up with idle stateful containers while over 90% of CPU cores sit empty**. Extrapolating to 1 million 150-step coding trajectories, Daytona (arXiv:2607.01415) showed that sandbox substrate choice alone introduces a **1.8×** gap in total worker-hours (6,495 vs. 11,811).

### 3. Context Bloat Tax: 1K New Tokens Dragging a 40K Prefix

In standard ReAct loops, tool schemas plus raw webpage dumps, terminal logs, and SQL outputs balloon immediately: by **step 4, tool observations already make up 96.7%** of total context. In multi-turn embodied reasoning (arXiv:2611.01404), the median ratio of full prompt length to per-turn incremental tokens reaches **25.5×**; in SWE-bench coding traces, each new turn appends roughly ~1K tokens on top of a **10K–40K** historical prefix.

As long as prefix caching hits, each turn pays only for the 1K increment. The moment that prefix cache misses or gets evicted, the engine must recompute tens of thousands of tokens from scratch.

### 4. Tight Coupling Between System Tweaks and Model Behavior

In traditional databases or networking, any semantically equivalent optimization that runs faster is strictly better. In agents, **almost every system intervention—trimming context, dialing down thinking, changing tool return timing—can shift the model's next-action distribution**. Saving 200 ms on a single step is a net loss if it provokes even one extra retry turn.

## 3. Three Counterintuitive Performance Traps Exposed in 2026

Three empirical studies from 2026 illustrate just how easily intuition backfires in agent runtimes:

:::warning title="Trap 1: The Compaction–Cache Paradox"
If tool outputs occupy 96.7% of context by step 4, shouldn't periodic summarization make everything faster?

Microsoft Research's **CompactionBench** (2026) confirmed that conventional conversation summarization adds substantial foreground latency while severely degrading prefix-cache reuse (third-party architecture analyses citing its production traces report that median compaction trims **72.9%** of prompt tokens yet crashes prefix-cache hit rates from **99% down to 27%**, while summarization itself consumes **~22%** of foreground turn time).

Meanwhile, _Don't Break the Cache_ (arXiv:2601.06007) tested prompt-caching boundary policies across commercial APIs and found that blindly enabling full-context caching incurs write-cache overhead on dynamic tool outputs—degrading GPT-4o TTFT by **8.8%**. **TRACER** (arXiv:2608.29363) exposed a second layer—the **Compression–Consequence Gap**: pruning an essential schema or earlier file snippet forces the agent to re-run expensive SQL or file-read tools later, wiping out every token saved.
:::

:::warning title="Trap 2: The Reasoning Effort Paradox"
Intuition says "fewer thinking tokens per step means faster completion."

**CUA-Speedrun** (arXiv:2609.40284) measured the opposite: setting Gemini 3 Flash Preview to low reasoning effort cut per-step output (1,598 vs. 4,125 tokens) but degraded decision quality so severely that step count jumped from **32.5 to 56.0**, inflating average total latency to **492 seconds** (score 33.6%). Raising effort to medium nearly **halved total wall time to 268 seconds** while boosting accuracy to **57.6%**.
:::

:::warning title="Trap 3: Fast I/O Slowdown"
Also from **CUA-Speedrun**: accelerating desktop screenshot capture actually **slowed GPT-6 Astra down by 11%** (average task time rose from **89.5 s to 99.0 s**). Capturing the screen too quickly returned stale frames before UI dialogs finished rendering, forcing the agent to insert multi-second waits and extra capture turns.
:::

All three traps point to one golden rule of agent runtime engineering: **never evaluate single-step speed or token reduction in isolation; always account for physical cache cost and multi-turn behavioral consequences on the same end-to-end ledger.**

## 4. Laying the First Foundation: Why Changing 1 Token Invalidates the Entire KV Cache

Before diving into cache economics in Part 2, there is one low-level mechanism worth nailing down completely.

Modern serving engines (vLLM, SGLang) rely on two foundational KV-cache optimizations:

1. **Prefill vs. Decode**: On receiving a prompt, the engine computes Key/Value matrices for all input tokens across all layers in parallel (**Prefill**, determining **TTFT**), then generates output tokens one by one while reusing those cached KVs (**Decode**).
2. **PagedAttention (SOSP '23) & RadixAttention (NeurIPS '24)**: Borrowing from OS virtual memory, KV caches are sliced into fixed-size **Blocks** (e.g., 16 tokens each) and indexed in a prefix tree (**Radix Tree**). Whenever a new request shares an exact token prefix with an earlier request, the engine reuses the cached blocks and prefills only the suffix after the divergence point.

This immediately raises a natural question:

> **If the KV cache is already split into blocks, and I edit just 1 token inside Block 1, shouldn't only Block 1 go stale? Why does everyone say modifying one early token forces full recomputation of tens of thousands of untouched tokens downstream?**

Tracing the Transformer computation graph makes the answer unmistakable: **the prefix tree isn't being lazy—every downstream cached KV vector becomes mathematically wrong.**

### 1. Multi-Layer Causal Attention Contamination (Even for Same-Length Edits)

KV blocks do not store raw text; they store **context-dependent hidden projections** produced across every Transformer layer. Under causal self-attention, position $j$ in Layer 1 attends over all prior positions $1, 2, \dots, j$.

Suppose token $x_2$ inside Block 1 changes (even an equal-length swap from `cat` to `dog`):

- **Before the edit ($x_1$)**: causal masking prevents $x_1$ from seeing $x_2$, so its KVs across all layers remain untouched $\implies$ **all blocks strictly before the edit remain 100% reusable**.
- **After the edit (e.g., $x_{160}$ sitting untouched in Block 10)**:
  - In **Layer 1**, $x_{160}$ computes attention using $Q_{160}^{(1)}$ against the modified $K_2^{(1)}$ and weights the modified $V_2^{(1)}$ $\implies$ its Layer-1 hidden state $h_{160}^{(1)}$ **changes**;
  - In **Layer 2**, $K_{160}^{(2)}$ and $V_{160}^{(2)}$ are projected from $h_{160}^{(1)}$ $\implies$ both **change**;
  - Propagating through Layer 32 or Layer 80, **every token and every layer after the edit point diverges mathematically from the cached values**.

### 2. Positional Shift Under Insertions and Deletions

If the edit inserts or removes tokens rather than swapping equal lengths (for instance, deleting an old webpage or removing a tool definition), every subsequent token's absolute position index $m$ shifts ($m \to m \pm \Delta$). Because mainstream models bake **RoPE (Rotary Position Embedding)** directly into cached Key vectors, positional shifts invalidate even Layer-1 Keys immediately.

### 3. The Engine's Necessary Design: Chained Prefix Hashing

Because every downstream block depends mathematically on the full prefix before it, vLLM APC and SGLang RadixAttention compute each block's cache key as a **chained prefix hash**:

$$\text{Key}(\text{Block}_k) = \text{Hash}\Big(\text{Key}(\text{Block}_{k-1}),\ \text{Tokens}(\text{Block}_k)\Big)$$

```text
Block 1 (1 token edited) ─▶ Key changes ─▶ Radix Tree diverges here
  └─▶ Block 2 (text untouched) ─▶ Chained key changes ─▶ Cache miss, recompute
        └─▶ Block 3..N (tens of thousands of tokens) ─▶ Full suffix invalidated
```

This explains a painful reality in agent systems: **tool catalogs and system instructions almost always sit at the very front of the prompt**. Any dynamic edit up front triggers a full-prefix avalanche across the entire conversation history.

:::info title="Foreshadowing Part 2"
Taking that question one step further: **has the research community tried breaking exact mathematical equivalence to splice untouched downstream blocks anyway?**

Yes—giving rise to two bold 2026 directions: **logical view masking (PORTAL)** and **position-independent caching (MiniPIC / ContextPilot)**. Yet the moment they meet modern **hybrid architectures (Attention + Mamba/GDN)**, fascinating architectural cliffs appear. We will work through the math by hand in [Part 2](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/).
:::

## 5. Series Roadmap

- **Part 1 (this post)**: Paradigm shift to Task Makespan, four bottlenecks, three counterintuitive traps, and prefix-cache invalidation mechanics.
- **[Part 2](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)**: Prefix-cache economics ($RcB > (1-c)S$), cold compaction vs. suffix dominance, PORTAL/MiniPIC trade-offs, and hybrid-architecture superblock cliffs.
- **[Part 3](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)**: Large-scale MCP tool disclosure, constrained decoding (XGrammar-2 / TrieAutomata), and hidden behavioral costs (_Repair, Not Improvement_, _Self-Induced Livelock_).
- **[Part 4](/en/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)**: Agent-Native Serving (ThunderAgent, HEAR, TripleKV, RampMeter) and millisecond-forking, high-density sandboxes (DeltaBox, Ambar, Tide).
- **[Part 5](/en/posts/agent-runtime/05-speculation-and-compilation/)**: Action-level speculative execution (PASTE, TomasuLLM), stateful code interfaces (I-PTC), "Compile Away the Loop" (Agent JIT, PreAct), and open challenges toward AgenticOS.

Continue to [Part 2: Context Has a Price — Prefix-Cache Economics, Hybrid Cliffs, and Four Design Schools](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/).

## References

- **KV Cache & Prefix Reuse Foundations**:
  - Kwon et al., _Efficient Memory Management for Large Language Model Serving with PagedAttention_ (vLLM), SOSP 2023.
  - Zheng et al., _SGLang: Efficient Execution of Structured Language Model Programs_ (RadixAttention), NeurIPS 2024.
- **Full-Stack Agent Bottlenecks & Infrastructure Tax**:
  - _AgentSysBench_ (arXiv:2608.15127), 2026.
  - _CPU Allocation and LLM Serving Latency Contention_ (arXiv:2609.19947), 2026.
  - _Sandman_ (Amazon, arXiv:2610.39711), _DSec_ (DeepSeek, arXiv:2609.22978), _Ambar_ (UT Austin & Meta, arXiv:2611.35212), _Rollout Infrastructure Tax_ (Daytona, arXiv:2607.01415), 2026.
  - _Embodied Multi-Turn Reasoning Context Tax_ (arXiv:2611.01404), 2026.
- **Compaction–Cache Paradox & Empirical Traps**:
  - Microsoft Research, _Benchmarking Long-Horizon Agent Context Compaction with CompactionBench_, 2026.
  - Lumer et al., _Don't Break the Cache: An Evaluation of Prompt Caching for Long-Horizon Agentic Tasks_ (arXiv:2601.06007), 2026.
  - _TRACER: Per-Tool Context Retention for LLM Agents_ (arXiv:2608.29363), 2026.
  - _CUA-Speedrun_ (arXiv:2609.40284), 2026.
