---
title: "Agent Runtime (4): Breaking Down the Walls — Agent-Native Serving and Millisecond High-Density Sandboxes"
date: 2026-12-28
updated: 2026-12-28
description: "Part 4 of the Agent Runtime Systems series: surveying 2026 advances that break down black-box boundaries between harnesses, serving engines, and sandboxes—covering ThunderAgent, HEAR, Ask the Tool, TripleKV, metastability protection, DeltaBox, Ambar, Tide, DSec, and Sandman."
tags:
  - Agent Runtime
  - LLM Serving
  - KV Cache
  - Sandboxes
  - Systems Architecture
  - Systems Survey
categories:
  - Agent Runtime
cover: ../../../assets/images/agent-runtime-cover.avif
draft: false
summary: "Moving from client-side workarounds to full-stack infrastructure co-design: program-aware serving, tool-progress streaming, SSD-to-DRAM tiered KV prefetching, atomic sub-millisecond CoW sandbox forking, and phase-aware memory tiering that raises host agent density by nearly 6x."
readingGuide:
  points:
    - "Conventional serving splits multi-turn agents into disconnected requests, leaving harnesses and engines flying blind; program_id, bidirectional HEAR protocols, and live tool-progress streams finally expose full agent lifecycles to schedulers."
    - "KV management has evolved from pinning caches inside expensive GPU HBM (Continuum) to prefetching from SSD into cheap host DRAM during tool waits (TripleKV) and defending shared cache pools against burst-induced metastability (RampMeter)."
    - "DeltaBox (ACM SIGOPS ATC 2026) couples OverlayFS metadata checkpoints with warm-template fork() into atomic transactions, achieving 0.07 ms snapshots and 1.86 ms process forks—cutting MCTS state overhead from ~45% down to 1%–2%."
    - "Breaking the sandbox density wall (90% idle CPU, 95% full RAM) leverages the 74%–91% LLM wait window via phase-aware memory tiering (Ambar, 5.9x density) or harness-guided dead-page reclamation (Tide)."
  terms:
    Agent-Native Serving: "Inference scheduling and memory management designed natively around multi-turn, branching, tool-blocking stateful agent programs rather than isolated stateless prompts."
    Tiered KV Prefetch (TripleKV): "Using multi-second tool waits to stage evicted KV caches from SSD into inexpensive host DRAM before pulling them onto GPU HBM right before the tool returns."
    Metastability: "A persistent cluster collapse where a brief traffic burst wipes out hot shared prefix caches, trapping the serving pool in full-prefill queueing congestion long after the burst ends."
    DeltaState: "DeltaBox's atomic state pair binding OverlayFS + reflink filesystem snapshots with warm-template fork() / lazy CRIU process memory into one rollbackable transaction."
  advice: "Follow the serving evolution in Section 1 from 'stateless request' to 'program identity, progress streams, and tiered prefetch', then pair Section 2 directly against the sandbox density numbers from Part 1 to see how OS-level mechanisms break the wall."
  checklist:
    - "Why can pinning KV caches inside GPU HBM across long tool calls backfire at high concurrency, and how does TripleKV resolve the trade-off?"
    - "What are the 'three layers of silence' identified by Ask the Tool, Don't Guess, and why is streaming real tool progress superior to guessing durations up front?"
    - "How does DeltaBox achieve 0.07 ms filesystem snapshots and 1.86 ms process forks while solving the classic issue of forking Python processes with live TCP sockets?"
    - "How do Ambar and Tide each exploit agent execution phases to reclaim memory from opposite sides of the virtualization boundary?"
similarPosts:
  - slug: en/agent-runtime/05-speculation-and-compilation
    title: "Agent Runtime (5): Skipping the Loop — Speculative Execution, Code Interfaces, and Compiling Away Loops"
    score: 0.9
  - slug: en/agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent Runtime (2): Context Has a Price — Prefix-Cache Economics, Hybrid Cliffs, and Four Design Schools"
    score: 0.84
  - slug: en/agent-runtime/01-from-tokens-to-makespan
    title: "Agent Runtime (1): Why Traditional LLM Acceleration Hits a Wall in the Agent Era"
    score: 0.82
---

Across Parts 1–3, we stayed inside client-side context management, prefix-cache math, and decode constraints—treating both the serving engine and execution sandbox below as opaque black boxes.

By the end of [Part 3](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/), one structural bottleneck stood out clearly: **harnesses, serving engines, and sandboxes are flying completely blind to one another.**

- The harness knows "this build will run for 15 seconds," "this branch is dead," or "this container won't touch CPU for the next 20 seconds," yet neither the GPU engine nor the host OS knows;
- The serving engine knows "HBM is nearly full" and "whose prefix cache is next in line for LRU eviction," yet the harness has no visibility.

The sharpest 2026 systems breakthroughs (across ICML, ACM SIGOPS ATC, and EuroSys) directly **tear down those two walls**: upgrading serving layers into **Agent-Native Serving**, and rebuilding execution sandboxes for **sub-millisecond forking and 6× host density**.

## 1. Tearing Down Wall #1: Agent-Native Serving Ends Blind Scheduling

Standard vLLM and SGLang schedule isolated, stateless requests. Under multi-turn agent workloads, the engine sees only disconnected fragments with no clue which requests belong to the same long-running task or which tool-blocked session is about to return.

Public 2026 serving systems rebuilt this layer across three clear steps.

### 1. Giving Fragmented Requests a "Program Identity"

**ThunderAgent** (ICML 2026 Spotlight, arXiv:2602.13692; integrated into NVIDIA Dynamo 2.0 and SkyRL) starts with a remarkably lightweight interface: developers add a single `program_id` field to OpenAI-compatible API calls (~2 lines of code). That promotes fragmented turns into a **stateful LLM program** tracking context length, execution phase (Reasoning vs. Acting), GPU placement, and sandbox handles.

With that one abstraction, the scheduler unlocks three immediate wins:

- **Minimum-recompute pausing**: when VRAM approaches thrashing, pause and evict the _shortest-context_ program first to minimize recompute loss;
- **Queue-guided container warmups**: pre-warm Docker sandboxes asynchronously while requests wait in the global queue;
- **Instant termination GC**: tear down sandboxes and ports the moment a program finishes.

Across coding and research workloads, ThunderAgent delivered **1.48–3.58×** serving throughput, **1.79–3.92×** RL rollout throughput, and up to **4.2×** disk savings.

Stepping further up the stack, **Pythia** (arXiv:2604.25899) injects workflow and agent IDs so the engine automatically synthesizes workflow topologies—enabling Belady-style oracle cache replacement, asynchronous downstream pre-prefill, and phase-aware autoscaling, cutting mean job completion time (JCT) by up to **2.9×**.

### 2. Bidirectional Protocols & Stopping the Guessing Game

Beyond a single ID, two 2026 works opened real-time bidirectional visibility:

- **HEAR Protocol** (arXiv:2610.06597): standardizes cross-layer signaling into four semantic categories—harnesses pass execution intent (roles, dependencies, lifetimes) and control requirements downstream, while engines report KV residency tiers and queue pressure upstream. Using role awareness to route different agent roles onto tailored backends (e.g., sparse attention for readers, specialized long-output backends for reasoners), HEAR compressed DeepResearchBench runtime from **5.93 hours to 2.42 hours (2.45× speedup)** with zero accuracy loss.
- **_Ask the Tool, Don't Guess_** (arXiv:2609.18849): observes that earlier schedulers tried to guess tool durations before launch, yet the tail is dominated by long builds, installs, and test suites that are nearly impossible to predict up front—**even though those tools emit live progress signals while running**, hidden only by "three layers of silence" (disabled progress-bar env vars, agent pipes like `| tail -5`, and quiet flags). Wrapping execution to extract progress streams (covering **59%–72%** of tool time) without altering agent-visible output—and guarding against dishonest tools via session credit budgets—cut post-tool P90 TTFT by **20.7%–20.8%** over LRU, approaching an oracle upper bound.

### 3. KV Governance Leap: From HBM Pinning to Tiered Prefetch & Metastability Defense

Once you know a tool will run for ~10 seconds, where should that session's KV cache live?

```text
Gen 1 (Continuum): Pin KV inside GPU HBM ──▶ Instant hit on return, but wastes scarce VRAM for 10s
Gen 2 (TripleKV) : Evict to SSD, prefetch SSD → cheap host DRAM 1–2.5s before return ──▶ Fast GPU reload!
```

- **Continuum** (UC Berkeley, arXiv:2511.02230): pioneered pinning tool-waiting KV caches inside GPU HBM for an estimated TTL, achieving strong gains on isolated SWE-agent setups; however, subsequent evaluations showed that holding scarce HBM across tens of seconds of tool execution starves concurrent capacity at scale.
- **TripleKV** (UIUC, arXiv:2611.25112): exploits a crisp memory-hierarchy asymmetry—median tool calls take **~10 seconds**, while reading 5 GiB of KV cache from SSD into **host DRAM** takes only **1–2.5 seconds**. By targeting abundant host DRAM instead of GPU HBM and staging transfers just ahead of tool completion, TripleKV cut P95 TTFT by up to **49%** over offload-enabled vLLM, landing within **5%** of a perfect oracle.
- **Event-Driven & Lease-Aware Scheduling**: **TokenCake** (EuroSys 2027, arXiv:2510.18586) drives critical-path memory reservation from function-call events (cutting high-load latency by up to **47.06%**), while **LADS** (arXiv:2611.00881) reorders tool-result delivery channels by KV lease urgency—prioritizing sessions whose KV is still resident and ready to release quota—slashing mean workflow latency by **42.4%–44.6%**.

:::warning title="Cluster-Scale Danger: Prefix-Cache Metastability"
**_Bursts That Outlast Themselves_** (arXiv:2611.13412) and **_RampMeter_** (arXiv:2612.38927) expose a nasty failure mode in prefix-cached agent clusters: **KV-capacity-driven metastability**.

When a brief traffic spike pushes shared hot prefixes out of GPU memory, incoming turns degrade from cheap incremental prefills into massive full-prefix recomputations. Compute saturates, queues grow, and caches turn even colder—**leaving the cluster stuck in a low-throughput degraded state long after the burst subsides**. Like highway ramp metering, admitting requests cautiously before cache occupancy crosses the tipping point prevents whole-pool collapse.
:::

## 2. Tearing Down Wall #2: Sub-Millisecond Forking & 6× Sandbox Density

Turning from GPUs to the execution substrate from [Part 1](/en/posts/agent-runtime/01-from-tokens-to-makespan/), test-time tree search (SWE-Search MCTS) and group-sampled RL rollouts (GRPO spawning 8–64 parallel branches from one repo) slam straight into container walls:

- Git worktrees / `copytree` ignore process memory and take `100 ms – 10 s`;
- Docker `commit + restart` takes `1 – 10 s`;
- Even lightweight Firecracker MicroVMs need `~125 ms` cold start and `120 – 2,000 ms` for full memory snapshot/restore;
- Meanwhile, 74%–91% idle wait time pins 93%–96% of host RAM while leaving >90% of CPU cores idle.

### 1. Sub-Millisecond Atomic Forking: DeltaBox (ACM SIGOPS ATC 2026)

**DeltaBox** (Shanghai Jiao Tong University & Huawei, arXiv:2605.22781) binds **filesystem state** and **process memory** into a single atomic transaction pair (`DeltaState`):

- **DeltaFS (Filesystem)**: extends Linux OverlayFS to freeze the writable upper layer and push a fresh layer on top—an $O(1)$ metadata-only checkpoint in **0.07 ms** and stack rollback in **0.19 ms**, paired with XFS `reflink` to confine write amplification to 4KB blocks instead of full-file copies.
- **DeltaCR (Process Memory)**: combines warm-template `fork()` (**1.86 ms**, copying page tables via copy-on-write) with asynchronous CRIU incremental dumps (falling back transparently to **9.29 ms** lazy page restore if a template is evicted).
- **Solving the Live-Socket Fork Trap**: real agent Python processes hold live TCP sockets to LLM APIs and external services, breaking naive `fork()`. DeltaBox offloads persistent network connections to an out-of-process proxy daemon so agent processes fork cleanly.

The payoff: in MCTS tree search, DeltaBox drove state checkpointing and rollback overhead down from **39%–51% to just 1%–2%**.

### 2. Five High-Density Sandbox Substrates Compared

| System                                 | Core Architectural Innovation                                                                                             | Measured Gains                                                                                      | Best Fit                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **Ambar** (arXiv:2611.35212)           | **Phase-aware tiered compression**: offload user waits to SSD, LLM waits to CXL/compressed DRAM; prefetch 4%–6% hot pages | **5.9×** agent density & **5.0×** CPU utilization with ≤ 6.3% P99 overhead (or -13%–26% with hints) | High-density cloud coding hosts    |
| **Tide** (arXiv:2609.40082)            | **In-VM dead-page hints**: harness signals dead pages from exited tools to host Hypervisor via `arena` API                | Cuts total MicroVM memory by **34.2%–45.3%** with only 1.1%–5.1% harness overhead                   | Strongly isolated MicroVM fleets   |
| **CUA-Sandbox** (arXiv:2609.32750)     | **Runtime-state separation**: share pre-warmed browser/GUI runtimes, isolate via lightweight state capsules               | **6.20×** rollout throughput, **9.2×** less RAM per env, **504×** less delta storage                | Browser & desktop GUI RL/eval      |
| **DSec** (DeepSeek, arXiv:2609.22978)  | Exploits **4.2%–13.3%** runtime image touch rate via on-demand lazy loading + SMT core isolation                          | **≥ 3,200 containers** or **800 MicroVMs** per node; **1.71×** burst lazy-load speedup              | Massive industrial multi-domain RL |
| **Sandman** (Amazon, arXiv:2610.39711) | Unprivileged `execd` daemon mounted into standard shared EKS Pods + optional warm pools                                   | **3.13M** SWE sandboxes in 2 weeks; **2.0 ms** no-op latency; **1.7%–3.5%** of B200 GPU bill        | Production SWE RL on standard K8s  |

Notice the common thread: every single system exploits the fact that agents spend **~90% of their time waiting on LLMs while touching only ~5% of memory and ~10% of image data per tool call**.

---

With context economics ([Part 2](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/)), tool governance ([Part 3](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/)), and millisecond serving/sandboxes (this post) in place, one ultimate ceiling remains: **even if every turn runs in milliseconds, executing 100 turns serially still takes 100 round trips.**

Can we borrow out-of-order speculation and JIT compilation from CPU architecture to **run tools ahead of the model—or compile repetitive agent loops away entirely**? That is our finale in **[Part 5](/en/posts/agent-runtime/05-speculation-and-compilation/)**.

> Series navigation: Previous [(3) Scaling to Hundreds of MCP Tools](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/) · Next [(5) Skipping the Loop](/en/posts/agent-runtime/05-speculation-and-compilation/)

## References

- **Agent-Native Serving, Protocols & Tool Progress**:
  - _ThunderAgent: A Simple, Fast and Program-Aware Agentic Inference System_, ICML 2026 Spotlight (arXiv:2602.13692).
  - _Pythia: Workflow-Aware Agentic LLM Serving_ (arXiv:2604.25899), 2026.
  - _HEAR: Bidirectional Harness–Engine Protocol for Agentic Inference_ (arXiv:2610.06597), 2026.
  - _Agent Tool Calls Hold Their Progress, and the Serving System Should Ask_ (arXiv:2609.18849), 2026.
- **Tiered KV Prefetch, Lease Scheduling & Metastability**:
  - _Continuum: Efficient and Robust Multi-Turn LLM Agent Scheduling_ (arXiv:2511.02230), 2025–2026.
  - _TripleKV: Predict, Prefetch, Protect — KV Cache Management for AI Agents_ (arXiv:2611.25112), 2026.
  - _TokenCake: Event-Driven Spatio-Temporal KV Scheduling_, EuroSys 2027 (arXiv:2510.18586).
  - _LADS: Lease-Aware Delivery Scheduling for Concurrent Web Agents_ (arXiv:2611.00881), 2026.
  - _Bursts That Outlast Themselves_ (arXiv:2611.13412); _RampMeter_ (arXiv:2612.38927), 2026.
- **Millisecond Forking & High-Density Sandboxes**:
  - _DeltaBox: Millisecond State Forking and Rollback for Stateful AI Agents_, ACM SIGOPS ATC 2026 (arXiv:2605.22781).
  - _Ambar_ (arXiv:2611.35212); _Tide_ (arXiv:2609.40082); _CUA-Sandbox_ (arXiv:2609.32750), 2026.
  - _DSec_ (DeepSeek, arXiv:2609.22978); _Sandman_ (Amazon, arXiv:2610.39711), 2026.
