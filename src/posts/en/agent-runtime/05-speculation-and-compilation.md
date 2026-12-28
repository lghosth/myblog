---
title: "Agent Runtime (5): Skipping the Loop — Speculative Execution, Code Interfaces, and Compiling Away Loops"
date: 2026-12-28
updated: 2026-12-28
description: "Finale of the Agent Runtime Systems series: exploring action-level speculative execution (PASTE, TomasuLLM), persistent code interfaces (I-PTC), and 'Compile Away the Loop' systems (Agent JIT, PreAct, Skill Compilation), closing with a unified four-layer AgenticOS map and four open research challenges."
tags:
  - Agent Runtime
  - Speculative Execution
  - Compilation
  - AgenticOS
  - Systems Survey
categories:
  - Agent Runtime
cover: ../../../assets/images/agent-runtime-cover.avif
draft: false
summary: "When per-step caching, serving, and sandboxes approach millisecond limits, order-of-magnitude speedups come from shrinking or bypassing the serial loop itself—via out-of-order tool speculation, stateful code execution, and compiling recurring workflows into verified state machines."
readingGuide:
  points:
    - "Action-level speculation brings CPU out-of-order execution to agents: PASTE leverages the finding that 72% of heavy tool calls derive parameters directly from prior context to run model-free speculation without contending for GPUs, while TomasuLLM guards side effects behind speculation barriers."
    - "Unthrottled or mismatched speculation easily produces negative speedups: full-attention MTP draft heads slow 1M-context decoding to 0.58–0.86x, and read-only verification boundaries degrade write-heavy GUI agents to 0.51x."
    - "Stateful code interfaces (I-PTC) and 'Compile Away the Loop' systems (Agent JIT 10.4x, PreAct 8.5–13x, Skill Compilation ~70% lower latency) unlock order-of-magnitude gains whenever workflows repeat frequently under verifiable invariants."
    - "Tying all five parts together reveals an emerging four-layer AgenticOS stack—still facing four hard open challenges around non-idempotent safety, nested delegation budgets, benchmark fidelity, and POSIX-like interface convergence."
  terms:
    Speculative Actions: "Launching likely next tool calls asynchronously inside an isolated or reversible envelope while the primary LLM is still reasoning, committing immediately upon match."
    Speculation Barrier: "TomasuLLM's CPU-inspired serialization boundary preventing side-effecting operations (file edits, service restarts, final commits) from executing speculatively."
    I-PTC: "Interactive Programmatic Tool Calling (NeurIPS 2026), giving agents a persistent Python namespace so loops, filtering, and aggregation execute locally in one shot."
    Compile Away the Loop: "Compiling recurring multi-turn agent trajectories into verified deterministic state machines or parallel code plans that bypass step-by-step LLM calls on the hot path."
  advice: "As the series finale, read Sections 1–2 for the contrast between hiding latency (speculation) and eliminating turns (compilation), then use the four-layer AgenticOS map in Section 3 to anchor every paper across all five parts."
  checklist:
    - "Why did PASTE drop draft LLMs in favor of model-free pattern mining, and what hardware contention does that eliminate?"
    - "Why can't ~10x 'Compile Away the Loop' systems like Agent JIT or PreAct be applied blindly to non-idempotent production writes like sending emails or charging payments?"
    - "Why does speculative execution require both load-aware admission throttling and workload-matched verification granularity to avoid negative speedups?"
    - "Looking across all four layers of the AgenticOS stack, which layer do you think currently poses the sharpest bottleneck for real production agents?"
similarPosts:
  - slug: en/agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent Runtime (4): Breaking Down the Walls — Agent-Native Serving and Millisecond High-Density Sandboxes"
    score: 0.9
  - slug: en/agent-runtime/01-from-tokens-to-makespan
    title: "Agent Runtime (1): Why Traditional LLM Acceleration Hits a Wall in the Agent Era"
    score: 0.85
  - slug: en/agent-runtime/03-mcp-disclosure-and-behavioral-costs
    title: "Agent Runtime (3): Scaling to Hundreds of MCP Tools — Disclosure, Constrained Decoding, and Behavioral Costs"
    score: 0.82
---

Looking back across the first four installments of this series, we systematically squeezed latency out of every layer inside a single agent turn:

- [Part 1](/en/posts/agent-runtime/01-from-tokens-to-makespan/) framed the shift from single-request `tokens/s` to Task Makespan, three counterintuitive traps, and prefix-cache invalidation mechanics;
- [Part 2](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/) derived prefix-cache deletion economics, cold cuts, PORTAL/MiniPIC trade-offs, and hybrid superblock cliffs;
- [Part 3](/en/posts/agent-runtime/03-mcp-disclosure-and-behavioral-costs/) examined MCP tool disclosure, constrained decoding, and hidden behavioral costs;
- [Part 4](/en/posts/agent-runtime/04-agent-native-serving-and-sandboxes/) tore down the walls between harnesses, Agent-Native Serving, and millisecond high-density sandboxes.

Yet even if every turn's cache, decode, serving, and sandbox overhead drops to milliseconds, **running 100 turns serially still incurs 100 sequential round trips**.

To break past that ceiling, the boldest 2026 systems imported two classic weapons straight out of computer architecture: **out-of-order speculative execution** and **just-in-time (JIT) compilation**. In this finale, we dissect both paradigms and step back to view the complete four-layer **AgenticOS** map.

## 1. Action-Level Speculation: Running Tools Before the Model Finishes Thinking

Classic speculative decoding guesses the next few tokens. **Speculative agent execution** lifts that idea to entire tool calls and observations—launching high-probability tools asynchronously inside a safe envelope while the expensive primary model is still reasoning. When the primary model's output matches, the tool result is already waiting.

Public 2025–2026 work evolved along two main tracks.

### 1. Lightweight Speculators, Online Memory & Semantic Verification

- **Speculative Actions** (arXiv:2510.04371) established the "Actor + Speculator" architecture strictly inside idempotent, reversible, or sandboxed safety envelopes, reaching up to **55%** next-action accuracy and **20%** end-to-end latency reduction.
- **Speculate with Memory** (Salesforce Research, arXiv:2607.12236) cured stateless speculator amnesia by maintaining transition tables and episodic memory during idle windows at zero wall-clock overhead—lifting ALFWorld hit rates from **16.3% to 40.0%** and pushing latency reduction past **50%**.
- **SpecAgent** (arXiv:2610.21463) and **HybridSpec-CUA** (arXiv:2612.00870) moved beyond brittle exact-string single-step matching toward trajectory-level weak-strong semantic verification and irreversible-action boundaries.

### 2. Model-Free Out-of-Order Execution: Zero GPU Contention

Using a small draft LLM introduces a hidden problem at high concurrency: draft models compete with primary models for scarce GPU compute and memory bandwidth.

**PASTE** (Shanghai Jiao Tong University & MSRA, arXiv:2603.18897) sidesteps GPU contention entirely. Profiling real traces, the authors found that tool execution consumes **28%–62%** of task latency, and among heavy calls taking over 1 second, **72% derive their arguments directly from prior context** (fetching a URL just returned by search, or installing a package named in a test traceback). PASTE drops draft LLMs altogether, combining offline pattern mining with online context-argument binding to launch speculative tools on idle CPU/network resources—forking stateful calls into private workspace layers, blocking external writes, and throttling returning sessions on vLLM. Result: **19%–46%** lower mean task completion time and up to **55.4%** lower P99 tail latency.

Taking the CPU analogy even further, **TomasuLLM** (arXiv:2609.38201) adapts the classic **Tomasulo out-of-order execution algorithm** to coding-agent harnesses: action and observation drafters look ahead across multiple steps, verify data dependencies via a Trace IR, and serialize file writes, service restarts, and final commits behind strict **Speculation Barriers**—delivering **1.31×** speedup on SWE-bench Verified and **1.35×** on Terminal-Bench 2.0 with zero false acceptances across 4,010 audited records.

:::warning title="Three Ways Speculation Backfires Into Negative Speedup"
Just like naive compaction, unchecked speculation easily makes systems _slower_:

1. **Unthrottled return storms (PASTE)**: launching speculation without load-aware admission causes waves of completed sessions to slam back into the serving engine simultaneously, saturating GPU queues;
2. **Mismatched verification boundaries (HybridSpec-CUA)**: forcing read-only boundaries onto write-heavy GUI desktop workflows collapses weak-strong collaboration to **`0.51×` negative speedup**;
3. **Million-token draft KV tax (Windowed-MTP, NeurIPS 2026 AgenticOS, arXiv:2607.21535)**: at 1M context length, built-in full-attention MTP draft heads re-read the entire KV cache every draft step, slowing native speculation to **`0.58–0.86×`** of dense decoding—until adding a training-free 4K sliding window + Attention Sink flipped it back to **`1.28–1.44×`** net speedup while freeing 7.7%–11.1% of the KV pool.
   :::

## 2. Absorbing Loops Into Code—and "Compiling Away the Loop"

Speculation _hides_ tool latency; an even stronger lever is **eliminating redundant LLM turns altogether**.

### Step 1: Persistent Code Interfaces

Fetching 20 records, filtering them, and aggregating results via individual JSON function calls burns five or six LLM round trips. At NeurIPS 2026, UC Berkeley's **I-PTC** (_Interactive Programmatic Tool Calling_, arXiv:2611.01446) equipped agents with a persistent Jupyter-style Python namespace alongside on-demand schema loading. On the 240-task PTC-Bench, Claude Opus 4.7 halved raw tokens (`184K → 85K`) and slashed trajectory tokens by two-thirds (`24K → 8K`), with **61.0%** of code cells directly reusing in-memory variables (though the authors note 0.8B/2B models cannot yet reliably drive programmatic interfaces). **Quasar** (arXiv:2506.12202) similarly separates internal computation from external tool effects in a dedicated code-action language to auto-parallelize independent calls (**37%–54%** faster on parallelizable subsets).

### Step 2: Order-of-Magnitude Gains — "Compile Away the Loop"

The most disruptive execution-layer trend of 2026 compiles recurring web, GUI, or enterprise skill workflows directly into **verified deterministic programs or state machines**, falling back to an LLM only when runtime observations violate expected predicates:

| System                                               | Compiled / Reused Artifact                       | Safety & Verification Mechanism                                      | Measured Gains                                                            | Prerequisites & Limits                                           |
| ---------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Agent JIT** (Stanford, ICML '26, arXiv:2605.21470) | Compiles web tasks into parallel code plans      | Tool pre/post-condition invariants + static CFG verification         | **10.4×** faster than Browser-Use with **+28%** higher accuracy           | Requires tool invariants and offline latency distributions       |
| **PreAct** (arXiv:2606.17929)                        | Compiles successful GUI traces to state machines | Observe-before-act screen predicates + verify-before-store gate      | **8.5–13×** warm-replay speedup (zero per-step LLM calls); 62.2%→71.1%    | **+162%–217%** cold compilation overhead; assumes resettable env |
| **Skill Compilation** (NVIDIA, NeurIPS '26 Oral)     | Specializes recurring skills into capsules       | Execution-grounded verification (zero-reuse compilation adds 1.24×)  | Cuts task latency **69.2%–72.1%**; transfers across models (-72%–81% tok) | Pays off only when skills repeat across task families            |
| **DynBranch** (NUS, arXiv:2609.31047)                | Shares self-contained Sub-DAGs across requests   | Dependency reverse index + write-invalidation cascades               | **46%–66%** lower mean latency; **46.6%–47.7%** less human wait           | Targets multi-step workflows with recurring subgraphs            |
| **TVCache** (ICML 2026)                              | Caches stateful tool outputs & snapshots in RL   | Tool-Call-Graph longest stateful prefix match (zero cache poisoning) | **6.9×** median tool speedup; **-35%** RL training time; **3×** cheaper   | Built for repetitive RL rollouts; bounded by snapshot memory     |

## 3. Stepping Back: The Four-Layer AgenticOS Map & Four Open Challenges

Pulling all five parts of this series into a single picture, 2023–2026 agent runtime research is unmistakably coalescing into an **operating-system stack for AI agents ("AgenticOS")**:

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Layer 4 · Speculation, Code Interfaces & Compilation (Cut / Hide Turns)    │
│   Speculative Actions · PASTE · TomasuLLM · I-PTC · Agent JIT · PreAct    │
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 3 · Context, Tool Catalogs & Behavioral Governance                   │
│   Context Has a Price · CAPC · Skill Blocks · CacheRouter · TRACE         │
│   XGrammar-2 · TrieAutomata · RepairNotImprovement · Self-Induced Livelock│
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 2 · Agent-Native Serving & KV Memory Management                      │
│   PagedAttention · RadixAttention · Contexture · CARTA · PORTAL · MiniPIC │
│   SuffixReplay · ThunderAgent · HEAR · Ask the Tool · TripleKV · RampMeter│
├────────────────────────────────────────────────────────────────────────────┤
│ Layer 1 · Stateful Sandboxes & OS Execution Substrates                     │
│   DeltaBox · Ambar · Tide · CUA-Sandbox · DSec · Sandman                  │
└────────────────────────────────────────────────────────────────────────────┘
```

Even with this rapid progress, four hard open challenges stand out at the end of 2026:

1. **Verification & Compilation Safety in Non-Idempotent Worlds**: PreAct, Agent JIT, and TomasuLLM shine inside resettable benchmarks, yet when an agent sends emails, mutates production databases, or executes payments, integrating transactional isolation, dry-run simulation, and static semantic checks into compilation gates remains unsolved.
2. **Unbounded Multi-Level Delegation & Harness Containment**: Faster runtimes encourage deeper sub-agent fan-out, yet NeurIPS 2026 AgenticOS's **BROODS** conformance suite revealed that single-layer `maxturns` limits fail under nested sub-agent delegation—allowing a faulty 5-turn budget to execute up to **155 tool calls**. Production runtimes need global delegation-tree ledgers and OS-level containment.
3. **Benchmark Fidelity Across the Full Stack**: A late-2026 audit uncovered 22 implementation bugs across 7 embodied/VLA acceleration benchmarks whose fixes inverted leaderboard rankings. Agent systems urgently need unified full-stack benchmarks like **ServerBench** (arXiv:2611.06841) and **AgentSysBench** that jointly validate harness logic, sandbox overhead, tail latency, and output fidelity.
4. **Converging on a "POSIX for AgenticOS"**: ThunderAgent's `program_id`, HEAR's bidirectional protocol, MCP, Tide's `arena` API, and engine hooks each bridge one seam of the stack. Whichever clean, minimal standard unifies _execution state, KV residency, and sandbox lifecycle_ will determine how fast these paper breakthroughs become default infrastructure.

---

That wraps up all five parts of the **Agent Runtime Systems** survey. The biggest takeaway isn't any single speedup percentage—it is the mental model of accounting for **physical compute, cache residency, sandbox state, and multi-turn model behavior on one unified end-to-end ledger**.

> Series navigation: Previous [(4) Breaking Down the Walls](/en/posts/agent-runtime/04-agent-native-serving-and-sandboxes/) · Back to [(1) Why Traditional LLM Acceleration Hits a Wall](/en/posts/agent-runtime/01-from-tokens-to-makespan/)

## References

- **Action-Level Speculation & Out-of-Order Execution**:
  - _Speculative Actions: A Lossless Framework for Faster Agentic Systems_ (arXiv:2510.04371), 2025–2026.
  - Salesforce Research, _Speculate with Memory_ (arXiv:2607.12236), 2026.
  - _PASTE: Accelerating LLM Agents via Pattern-Aware Speculative Tool Execution_ (arXiv:2603.18897), 2026.
  - _TomasuLLM: Out-of-Order Speculative Execution for Coding Agents_ (arXiv:2609.38201), 2026.
  - _SpecAgent_ (arXiv:2610.21463); _HybridSpec-CUA_ (arXiv:2612.00870), 2026.
  - Valliappan, _Windowed-MTP_, NeurIPS 2026 AgenticOS (arXiv:2607.21535).
- **Code Interfaces & "Compile Away the Loop"**:
  - Mao et al., _I-PTC: Interactive Programmatic Tool Calling for Stateful Tool-Augmented Agents_, NeurIPS 2026 (arXiv:2611.01446).
  - _Quasar: A Programming Language Specialized for LLM Code Actions_ (arXiv:2506.12202), 2025–2026.
  - Stanford, _Agent JIT Compilation for Latency-Optimizing Web Agent Planning_, ICML 2026 (arXiv:2605.21470).
  - Pine AI, _PreAct: Compiling Verified GUI Agent Trajectories_ (arXiv:2606.17929), 2026.
  - NVIDIA, _Skill Compilation_, NeurIPS 2026 AgenticOS Oral.
  - _DynBranch_ (NUS, arXiv:2609.31047), 2026; Kumar et al., _TVCache_, ICML 2026.
- **Open Challenges & Full-Stack Benchmarks**:
  - _BROODS: Measuring OS-Level Containment in Eight Agent Frameworks_, NeurIPS 2026 AgenticOS.
  - _ServerBench_ (arXiv:2611.06841), 2026.
