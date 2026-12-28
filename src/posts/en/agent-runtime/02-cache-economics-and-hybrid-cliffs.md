---
title: "Agent Runtime (2): Context Has a Price — Prefix-Cache Economics, Hybrid Cliffs, and Four Design Schools"
date: 2026-12-28
updated: 2026-12-28
description: "Part 2 of the Agent Runtime Systems series: working through the break-even equation for deleting context under prefix caching, dissecting cold compaction and suffix dominance, comparing Context Has a Price, CARTA, PORTAL, and MiniPIC, and explaining RoPE and hybrid-architecture (Attention + Mamba/GDN) superblock cliffs."
tags:
  - Agent Runtime
  - KV Cache
  - Prefix Caching
  - Hybrid Architectures
  - RoPE
  - Systems Survey
categories:
  - Agent Runtime
cover: ../../../assets/images/agent-runtime-cover.avif
draft: false
summary: "Turning prefix-cache invalidation into concrete math: deriving RcB > (1-c)S by hand, comparing cold compaction, logical view masking, and position-independent caching, and unpacking why RoPE and Mamba/GDN hybrid models create massive block cliffs and break approximate reuse."
readingGuide:
  points:
    - "At a 90% cached-read discount (c = 0.1), deleting mid-history context forces the entire invalidated suffix from 0.1x back to 1.0x prefill—a 9x penalty multiplier that makes pruning early large chunks almost always lose money."
    - "Two practical ways to avoid that penalty are zero-invalidation cold compaction (compressing only when blocks are already evicted) and suffix dominance (piggybacking all downstream cleanups whenever an earlier edit already triggers recomputation)."
    - "PORTAL (logical view masking) and MiniPIC (pre-RoPE keys with dynamic Triton rotation) try to escape strict prefix matching, but both require engine modifications and sacrifice exact attention."
    - "Hybrid LLMs (such as Qwen3.5, mixing ~75% linear/GDN layers with ~25% full attention) require periodic recurrent-state checkpoints, creating B=528/784 superblock cliffs while breaking view masking and dynamic RoPE."
  terms:
    Three-Stream Cost Model: "Billing or compute accounting split into uncached input U (price 1), cached-hit input C (discount c), and output O (price p): Cost = U + cC + pO."
    Cold Compaction: "Leaving hot prefixes untouched and compressing obsolete observations only when cache eviction or an upstream change already forces recomputation."
    RoPE: "Rotary Position Embedding; standard engines bake absolute positional rotations into stored Key vectors, so deleting earlier tokens misaligns all downstream relative distances."
    PIC: "Position-Independent Caching; caching independent text chunks so they can be spliced in arbitrary orders without requiring exact prefix equality."
    Hybrid LLM: "An architecture combining roughly 75% recurrent/linear layers (Mamba/GDN) with 25% full attention for constant-memory long context at the cost of coarse state-checkpoint granularity."
  advice: "Work through the three hand-calculated examples in Section 1 first to build intuition for the 9x penalty multiplier, then focus on the 'ledger notebook vs. simmering soup' analogy in Section 4 to see why pure-Transformer tricks break on modern hybrid models."
  checklist:
    - "With cached-read discount c = 0.1, how many remaining turns are needed to break even after deleting a 5,000-token chunk sitting ahead of 20,000 cached suffix tokens?"
    - "Why does piggybacking all downstream obsolete observations onto an already-required upstream edit incur zero marginal cache-invalidation cost?"
    - "If RoPE was designed to encode relative distances, why does it still block naive KV block splicing?"
    - "Why do PORTAL's attention masks leak and MiniPIC's dynamic RoPE fail on Mamba/GDN linear layers?"
similarPosts:
  - slug: en/agent-runtime/01-from-tokens-to-makespan
    title: "Agent Runtime (1): Why Traditional LLM Acceleration Hits a Wall in the Agent Era"
    score: 0.92
  - slug: en/agent-runtime/03-mcp-disclosure-and-behavioral-costs
    title: "Agent Runtime (3): Scaling to Hundreds of MCP Tools — Disclosure, Constrained Decoding, and Behavioral Costs"
    score: 0.9
  - slug: en/agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent Runtime (4): Breaking Down the Walls — Agent-Native Serving and Millisecond High-Density Sandboxes"
    score: 0.82
---

In [Part 1](/en/posts/agent-runtime/01-from-tokens-to-makespan/), we traced a counterintuitive reality down to the computation graph: even though vLLM and SGLang slice KV caches into fixed-size blocks, multi-layer causal attention and positional shifts force engines to use chained prefix hashing—**editing a single early token triggers a full invalidation cascade across tens of thousands of downstream tokens**.

That immediately raised two practical questions:

1. If pruning earlier history incurs a recomputation penalty, how does the math actually pencil out? **When does deleting context save money or time, and when does it strictly lose?**
2. Because exact prefix matching is so fragile, can we **break out of prefix binding altogether**—either by "pretending" a chunk was deleted without touching physical storage, or by caching chunks independently and splicing them at runtime? What do those approaches cost?

Surveying the 2026 literature on **Prefix Caching × Context Management** reveals **four distinct design schools**—plus a dramatic architectural twist introduced by modern **hybrid LLMs (Attention + Mamba/GDN)**. Let's work through both the economics and the architecture.

## 1. Doing the Math by Hand: Why Deleting History Usually Loses Under 10% Cache Pricing

Before prefix caching, prompt optimization had trivial arithmetic: **sending 5,000 fewer tokens meant saving 5,000 tokens of cost and compute**.

Under modern commercial APIs and prefix-cached serving engines, that intuition fails. In **_Context Has a Price_** (Yang et al., arXiv:2611.22238—spanning 23,000+ SWE-bench and Loc-Bench runs across 7 open models), the authors capture the true trade-off with a crisp three-stream cost model.

### 1. Deriving the Break-Even Equation in Five Steps

Split every request into three priced token streams (normalizing uncached input to unit price $1$):

$$\text{Cost} = U + c \cdot C + p \cdot O$$

- **$U$ (uncached input)**: full price $1$ (requires full prefill);
- **$C$ (cache-hit input)**: discounted price $c \in (0, 1)$ (commercial APIs commonly charge **10%, i.e., $c = 0.1$**; self-hosted GPUs enjoy a comparable compute discount by skipping prefill);
- **$O$ (output)**: price $p$, typically several times higher than input.

Now suppose the current prompt sits hot in cache and partitions into three segments:

$$\underbrace{P}_{\text{before edit (untouched)}} \quad + \quad \underbrace{B}_{\text{stale chunk to delete}} \quad + \quad \underbrace{S}_{\text{cached suffix after edit}}$$

Assume **$R$ turns remain** in the session (making the optimistic assumption that deleting $B$ leaves model behavior and outputs $O$ unchanged). Comparing total cost on $(B, S)$ over the next $R$ turns:

- **Plan A (Keep $B$)**: both $B$ and $S$ hit cache on every remaining turn at discounted rate $c$:
  $$\text{Cost}_{\text{keep}} = R c B + R c S$$
- **Plan B (Delete $B$ now)**:
  - **Next turn**: $B$ costs $0$, but $S$ misses cache due to the upstream edit and must be recomputed at **full price $1$**, costing $1 \cdot S$;
  - **Remaining $(R - 1)$ turns**: $S$ is re-cached and returns to discounted reads $cS$:
    $$\text{Cost}_{\text{delete}} = 1 \cdot S + (R - 1) c S = (1 - c)S + R c S$$

For deletion to pay off ($\text{Cost}_{\text{delete}} < \text{Cost}_{\text{keep}}$), cancel $R c S$ from both sides to obtain the core break-even condition:

$$R \cdot c \cdot B > (1 - c) \cdot S \quad \Longleftrightarrow \quad R > \frac{1 - c}{c} \cdot \frac{S}{B}$$

Notice the crucial factor **$c$ on the left**: because $B$ was already hitting cache, deleting it only saves the **discounted read price $cB$** per future turn—not the full price $B$. Yet right now, you pay an immediate **invalidation penalty $(1-c)S$** to promote the entire suffix $S$ from discounted reads back to full-price prefill.

### 2. Plugging In Three Realistic Scenarios

Take the standard 90% cache discount **$c = 0.1$**, where the penalty ratio is $\frac{1-c}{c} = \frac{0.9}{0.1} = \mathbf{9}$:

| Scenario                                                  | Deleted $B$ | Suffix $S$ | Turns to Break Even $R > 9(S/B)$ | Verdict                                                          |
| --------------------------------------------------------- | ----------: | ---------: | -------------------------------: | ---------------------------------------------------------------- |
| **1. Delete an early webpage** (turn 2, 15 turns behind)  |       5,000 |     20,000 |               **$R > 36$ turns** | **Almost guaranteed loss** if only 15–20 turns remain            |
| **2. Delete garbage from the very last turn** (near tail) |       5,000 |        500 |         **$R > 0.9 \to 1$ turn** | **Instant payback**—why the paper's `KFET-1` folds only the tail |
| **3. Cache is already cold** (evicted from GPU memory)    |       5,000 |          0 |          **$R > 0$ (immediate)** | **Zero penalty**—always profitable to clean up on a cold miss    |

:::warning title="Reality Adds Two More Hidden Costs"

1. **API Minimum Cache Cliffs (CAPC, arXiv:2607.15516)**: Yan Song's experiments on Claude Sonnet 4.6 API exposed a sharp two-tier cliff around `T ≈ 3,500` tokens. Compressing a prefix past that minimum threshold forfeits caching altogether, causing cost to rebound by **`+77%`** when stepping compression ratio from `r=3` to `r=4`; meanwhile, query-aware dynamic tool pruning broke cross-turn prefix reuse and ended up **`+40.1%` more expensive** on $\tau$-bench.
2. **Behavioral Residual**: The inequality above still assumes deleting $B$ adds zero extra turns. Separating fixed-action savings from behavioral residuals, _Context Has a Price_ showed that even near-zero-invalidation edits like tail folding (`KFET-1`) can strip subtle clues and drive SWE-agent step counts up from **`89.7` to `121.9`**—easily wiping out any input savings with extra expensive outputs $pO$ and tool waits.
   :::

## 2. The Principled Path: Zero-Penalty Cold Compaction & Suffix Dominance

Once that ledger is clear, a natural engineering strategy emerges: **leave hot prefixes alone, and compact only when recomputation is already unavoidable.** Two 2026 systems formalize this neatly:

### 1. Contexture (arXiv:2611.26980): Decoupling Eligibility from Execution + Suffix Dominance

**Contexture** cleanly separates **"identifying superseded observations"** from **"deciding when to evict them"**:

- **Eligibility**: tracks overwrite relationships between tool calls (e.g., a file rewritten or a record re-queried) and marks stale observations after a grace window without immediately touching the prompt;
- **Execution timing**: commits removals only when no reusable cached suffix exists downstream, or when shared KV pool pressure justifies recomputation;
- **Suffix dominance (piggybacking)**: once the earliest edit already dictates the suffix recomputation cost, **every later eligible observation can be swept away in the same pass for zero marginal cache penalty**—increasing future savings without adding any immediate recompute cost.

On H100/H200 clusters, Contexture improved SLO throughput by **20%–73%** and cut P90 slowdown by **30%–78%** relative to standard compaction and Continuum, while average live task accuracy actually rose by 1.4 percentage points.

### 2. CARTA (arXiv:2612.14381): Moving Cold Compaction Inside vLLM with Re-fetch Pricing

Clients guessing whether their prefix is still hot on the server are frequently wrong—**CARTA** measured **12%–37%** state mismatch between client pre-checks and actual GPU queue execution.

CARTA therefore modifies vLLM (~2,240 LOC) to unify **session admission, context compaction, and cache eviction** inside the engine:

- **Zero-invalidation cold cuts**: via server-side prefix lookup, whenever a long tool output is already cold/evicted, CARTA swaps it seamlessly with a 12-token placeholder at zero cache penalty;
- **Re-fetch probability pricing**: a logistic regression model estimates the probability $p$ that the agent will need to re-invoke a tool to retrieve compacted content, allowing compaction only when expected memory/compute savings beat expected re-fetch cost.

CARTA also highlights clear limits: modifying thousands of engine lines rules out hosted APIs; compaction is disabled whenever multiple sessions share a cached prefix; and aggressive pruning of $\ge 1\text{K}$-token outputs caused held-out task resolution rate to drop by **`-4.3` percentage points** (`68.6%` vs. `72.9%`) with more duplicate tool calls.

## 3. The Radical Path: Breaking Free from Prefix Binding Altogether?

Both _Context Has a Price_ and _CARTA / Contexture_ stay inside **exact prefix caching**. Two bolder 2026 lines of work modify inference engines and GPU kernels to escape strict prefix equality entirely.

### School A: Logical View Decoupling — PORTAL (arXiv:2612.19499)

**PORTAL** (_Just Redefine the Portal_) borrows the idea of a database `VIEW`:

- Rather than physically deleting stale tokens (which destroys the suffix cache), **physical history $H_t$ is strictly append-only**, keeping Radix Tree hit rates near **~98%**;
- A heavily modified SGLang engine (`UnifiedRadixCache` + HiCache L2 DRAM pool + custom Triton kernels) maintains a separate **logical view $V_t$** specifying which chunks are currently visible;
- During attention, custom masks force new tokens to skip "logically deleted" chunks—cutting uncached prefill by **63.3%–86.0%** and speeding up execution by **`1.60×–2.45×`**.

**The catch: two-hop residual leakage.** Even if you mask out turn 2 from new tokens, turn 3's cached KV vectors were **originally computed while attending to turn 2**. Reusing turn 3's KV lets information from turn 2 bleed back into downstream reasoning. In deletion benchmarks, `Delete-PORTAL` lost an average of **`-5.10` percentage points** across four models—and plummeted **`-11.20` pp** on Qwen3.8-27B (`71.60 → 60.40`). Furthermore, append-only physical history still eventually hits `max_model_len`.

### School B: Position-Independent Caching (PIC) — MiniPIC (arXiv:2606.13126) & ContextPilot (MLSys '26)

Understanding **MiniPIC** starts with **RoPE (Rotary Position Embedding)**. Because self-attention is permutation-invariant, modern LLMs rotate paired dimensions of each Query $q$ and Key $k$ by an angle proportional to absolute position $m$:

$$q_m^{\text{rot}} = R(m) q, \qquad k_n^{\text{rot}} = R(n) k$$

In the dot product, $(R(m)q)^\top (R(n)k) = q^\top R(n-m) k$—absolute indices cancel out, leaving pure relative distance $(n-m)$. **The catch is that standard engines store already-rotated Keys $R(n)k$ inside KV cache.** Deleting 10 earlier tokens shifts every downstream index and scrambles all relative distances.

**MiniPIC** modifies vLLM in 344 LOC (including a 251-line custom Triton kernel) with a clean twist:

- Independent chunks are prefilled and cached **before applying RoPE** (storing raw, unrotated Keys);
- When chunks are spliced into a new prompt order, the Triton kernel applies dynamic RoPE rotations on the fly for the new positions—delivering **+49%** prefill throughput on 2WikiMultihopQA. Similarly, **ContextPilot** (MLSys 2026) accelerates long-context inference through block-level context reuse.

**The catch:** independent chunk prefill drops **cross-chunk attention** (Chunk B never attended to Chunk A when computing its KVs), so un-finetuned models suffer accuracy degradation (MiniPIC reports throughput on a block-attention-finetuned model without standard task accuracy). Switching to the custom Triton backend also incurs a **5.7%** baseline slowdown even with PIC turned off, and misaligned manual block padding risks silent erroneous cache hits.

## 4. The 2026 Twist: Hybrid Architectures (Attention + Mamba/GDN) and Superblock Cliffs

If LLMs had remained pure Transformers, PORTAL and MiniPIC might simply look like accuracy-vs-throughput trade-offs. In 2026, however, mainstream open models (Qwen3.5, MiniMax, Jamba, Kimi-Linear, Granite-4.0-H) increasingly adopt **Hybrid Architectures**—typically replacing **~75% of layers with linear attention / state-space layers (Mamba or Gated DeltaNet, GDN)** while keeping **~25% full attention layers**.

This shift creates two striking cache phenomena that are easy to understand through one contrast:

```text
[Full Attention Layers (~25%)]: A Ledger Notebook
  Token 1..16 (Block 1) ── Token 17..32 (Block 2) ── Token 33..48 (Block 3)
  Stores explicit per-token KVs; memory grows linearly, but any 16-token page can be masked or rolled back.

[Linear / Recurrent Layers — Mamba / GDN (~75%)]: A Simmering Pot of Soup
  Tokens 1..528 are continuously folded into one fixed-size matrix: S_t = α_t · S_{t-1} + β_t · (k_t v_t^T)
  ──▶ Snapshot checkpoint saved every 528 tokens ──▶ Continue folding tokens 529..1056
  Constant memory regardless of length, but past tokens are irreversibly blended into S_t.
```

### 1. Why Hybrid Cache Blocks Balloon to `B = 528` or `784`

Mamba/GDN layers keep only the latest recurrent state matrix $S_t$, not one copy per token (storing multi-megabyte matrices every 16 tokens would explode VRAM). Yet to support prefix caching when a new request branches mid-prompt, the engine must be able to **rewind $S_t$ to the branch point** via periodic **State Checkpoints**.

In vLLM's unified paged memory pool, aligning Attention pages to the byte size of one linear-state checkpoint yields a logical block granularity of **`B = 528` tokens on Qwen3.5-9B** and **`B = 784` tokens on Qwen3.5-27B**. The result is a steep **superblock cliff**: prefix caching only hits at multiples of 528 (`528, 1056, 1584...`). If your shared tool prefix is `1,055` tokens—just 1 token shy of `1,056`—no second checkpoint is saved and effective cache reuse drops off a cliff back to `528`.

### 2. Why PORTAL and MiniPIC Break on Hybrid Models

- **PORTAL leaks across 75% of model depth**: you can cover page 2 of a ledger notebook with an attention mask, but once turn 2 has been stirred into the simmering soup of a GDN/Mamba state matrix $S_t$, **no attention mask can scoop that salt back out**. PORTAL's authors explicitly note that linear/Mamba components cannot skip masked interior tokens.
- **MiniPIC cannot support hybrid layers at all**: Mamba/GDN has neither per-token Keys nor external RoPE rotations—positional memory emerges from step-by-step exponential decay $\alpha_t$ inside $S_t$. Two independently cooked pots of soup cannot be rotated and spliced together.

Specialized hybrid prefix-caching systems are emerging: **SuffixReplay** (arXiv:2609.33477) stores sparse state anchors and replays short suffixes to shrink hybrid reuse down to 64-token pages, though lossy approximation caused system-prompt forgetting on strongly linear models like Granite-4.0-H-Tiny and Kimi-Linear-48B; **HiState** (arXiv:2610.41508) explores hierarchical hybrid prefix management. Exact, fine-grained caching for hybrid models remains an open frontier.

## 5. Comparing the Four Design Schools

| Dimension                       | Context Has a Price                     | CARTA / Contexture                                | PORTAL                                   | MiniPIC                                  |
| ------------------------------- | --------------------------------------- | ------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| **Core Mechanism**              | Client cost math + tail folding         | Zero-penalty cold cuts + suffix dominance         | Append-only physical prefix + view masks | Pre-RoPE Keys + dynamic Triton rotation  |
| **Engine Modification**         | **None** (works on hosted APIs)         | Lightweight (Contexture) / ~2.2K LOC vLLM (CARTA) | **Heavy** (SGLang + L2 pool + Triton)    | **Yes** (344 LOC vLLM + Triton backend)  |
| **Mathematical Exactness**      | 100% exact                              | 100% exact                                        | **Approximate** (2-hop residual leakage) | **Approximate** (drops cross-chunk attn) |
| **Hybrid LLMs (Mamba/GDN)**     | Supported (respects superblock cliffs)  | Supported (CARTA tested on Qwen3.5)               | **Leaks across 75% linear layers**       | **Fundamentally unsupported**            |
| **Decides What/When to Prune?** | Yes (break-even + tail policy)          | Yes (overwrite tracking / re-fetch pricing)       | **No** (mechanism only)                  | **No** (mechanism only)                  |
| **Primary Trade-off**           | Ignores shared eviction; step inflation | Shared-prefix limits; CARTA accuracy drop         | Deletion accuracy drop (`-5.1 pp` mean)  | Needs finetuned models; `5.7%` base tax  |

---

This sets up the central pivot of the series: because editing early prompt prefixes is so expensive—and engine hacks carry leakage or hybrid-model limits—production agents with **hundreds of dynamic MCP tools** gravitated toward a pragmatic rule: **keep definitions frozen in the prompt, append new tools at the tail, and block unavailable tools via constrained decoding or gateways.**

Does preserving the prefix while masking actions really come for free? That is what we unpack in **[Part 3](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)**.

> Series navigation: Previous [(1) Why Traditional LLM Acceleration Hits a Wall](/en/posts/agent-runtime/01-from-tokens-to-makespan/) · Next [(3) Scaling to Hundreds of MCP Tools](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)

## References

- **Prefix-Cache Economics & Cost Modeling**:
  - Yang et al., _Context Has a Price: Adding and Removing Context for LLM Coding Agents under Prefix Caching_ (arXiv:2611.22238), 2026.
  - Song, _Cache-Aware Prompt Compression: A Two-Tier Cost Model for LLM API Caching_ (CAPC, arXiv:2607.15516), 2026.
- **Cold Compaction, Suffix Dominance & In-Engine Scheduling**:
  - Hong et al., _Contexture: Runtime Context Eviction for High-Throughput Agent Serving_ (arXiv:2611.26980), 2026.
  - _CARTA: Coordinating Session Admission, Context Compaction, and Cache Eviction for Memory-Constrained LLM Agent Serving_ (arXiv:2612.14381), 2026.
- **Logical View Decoupling & Position-Independent Caching**:
  - _Just Redefine the Portal: Freeing Agent Context Management from Prefix-Cache Awareness_ (PORTAL, arXiv:2612.19499), 2026.
  - Ordonez & Parnell, _MiniPIC: Flexible Position-Independent Caching in <100LOC_ (arXiv:2606.13126), 2026.
  - _ContextPilot: Fast Long-Context Inference via Context Reuse_, MLSys 2026 (arXiv:2511.03475).
- **Hybrid-Architecture Prefix Caching**:
  - _Just Let Linear States Forget the Distant Past: Prefix Caching via Suffix Replay for Hybrid LLMs_ (SuffixReplay, arXiv:2609.33477), 2026.
  - _HiState: Hierarchical Prefix Cache Management for Hybrid LLM Serving in Agentic Workloads_ (arXiv:2610.41508), 2026.
