---
title: "Agent Runtime (3): Scaling to Hundreds of MCP Tools — Disclosure, Constrained Decoding, and Behavioral Costs"
date: 2026-12-28
updated: 2026-12-28
description: "Part 3 of the Agent Runtime Systems series: tracing how large-scale MCP tool loading evolved from naive RAG retrieval to cache-aware disclosure, explaining how XGrammar-2 and TrieAutomata enforce dynamic tool masks with zero cache invalidation, and examining the hidden behavioral costs revealed by 2026 studies."
tags:
  - Agent Runtime
  - MCP
  - Tool Calling
  - Constrained Decoding
  - Prefix Caching
  - Systems Survey
categories:
  - Agent Runtime
cover: ../../../assets/images/agent-runtime-cover.avif
draft: false
summary: "When an agent connects to hundreds of evolving MCP tools, naive per-turn retrieval shatters prefix caches—yet keeping stable prompts with decode masks or gateways introduces hidden behavioral costs including abstention collapse, menu interference, and self-induced livelock."
readingGuide:
  points:
    - "Scaling MCP tools exposes a head-on clash between prompt bloat and prefix-cache stability, driving tool loading from naive RAG retrieval to cache-aware disclosure and routing isolation (Skill Blocks, CacheRouter, TRACE)."
    - "Constrained decoding engines (XGrammar → XGrammar-2 / TrieAutomata) mask logits during Decode without touching the input prompt, preserving 100% prefix-cache invariance."
    - "Physical zero-invalidation does not guarantee behavioral transparency: 2026 empirical studies document abstention collapse under hard masks (Repair, Not Improvement), menu and stale-history interference (ToolMenuBench, When History Lies), and self-induced livelocks."
    - "Dynamic tool governance balances three decoupled planes: what the model sees in context, what the decoder can emit, and what the gateway permits to execute."
  terms:
    MCP: "Model Context Protocol, a standardized interface decoupling agent clients from external tool servers that expose capabilities as JSON schemas."
    Constrained Decoding: "Masking invalid token logits to -∞ before sampling according to a compiled grammar automaton so outputs strictly follow tool schemas and allowed names."
    Prefix Invariance: "When prefix-cache keys depend strictly on input tokens, changing decode-time grammar masks triggers zero KV-cache invalidation."
    Abstention: "The model's ability to refrain from calling an incorrect tool and instead decline or ask for clarification when required capabilities are missing or disabled."
    Self-Induced Livelock: "A runaway failure loop where repeated rejections, stale observations, or unchanged menus trap an agent into retrying identical ineffective actions."
  advice: "Read Sections 1–2 to see why 'Mask, Don't Remove' became the industry baseline, then focus on the four behavioral failure modes in Section 3—they bridge physical serving speed and actual end-to-end task quality."
  checklist:
    - "Why can per-turn RAG retrieval of Top-K tools shrink prompt length yet end up slower and pricier under prefix caching?"
    - "How do constrained decoding engines like XGrammar-2 dynamically disable a tool without forcing any KV-cache re-prefill?"
    - "Why does Repair, Not Improvement argue that hard syntax constraints only repair surface errors rather than improving judgment?"
    - "What two extra costs appear when an API lacks dynamic decode masks and relies purely on an external gateway to block disabled tools?"
similarPosts:
  - slug: en/agent-runtime/02-cache-economics-and-hybrid-cliffs
    title: "Agent Runtime (2): Context Has a Price — Prefix-Cache Economics, Hybrid Cliffs, and Four Design Schools"
    score: 0.9
  - slug: en/agent-runtime/04-agent-native-serving-and-sandboxes
    title: "Agent Runtime (4): Breaking Down the Walls — Agent-Native Serving and Millisecond High-Density Sandboxes"
    score: 0.86
  - slug: en/agent-runtime/01-from-tokens-to-makespan
    title: "Agent Runtime (1): Why Traditional LLM Acceleration Hits a Wall in the Agent Era"
    score: 0.8
---

After working through prefix-cache deletion math and hybrid-model cliffs in [Part 2](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/), an urgent practical problem comes into focus.

Real-world coding and enterprise agents rarely operate with five static functions. As the **Model Context Protocol (MCP)** ecosystem matured, a single host routinely connects to dozens of servers exposing hundreds of tools—and the active catalog **evolves mid-session**: new tools are discovered on demand, while existing services suffer transient outages, rate limits, or permission revocations and later recover.

If tool schemas live at the top of the prompt:

- **Loading everything up front** bloats prompts by tens of thousands of tokens, inflating TTFT and distracting model attention;
- **Rewriting the catalog every turn** triggers the exact prefix-cache avalanche we quantified in Part 2.

Over the past two years, research and engineering moved through three clear stages: **from naive retrieval to cache-aware tool disclosure**, **to decode-time masking ("Mask, Don't Remove")**, and finally **to discovering the hidden behavioral costs lurking behind "cache-safe" interventions**.

## 1. The MCP Scaling Crisis: From Prompt Bloat to Cache-Aware Disclosure

Surveys such as _MCP Survey_ (ACM TOSEM 2025, arXiv:2503.23278) highlight how quickly tool schemas dominate context—recall from CAPC in Part 2 that 287 MCP tools alone consume **94K tokens** before a user even types a message. Public work on scaling tool access progressed through two generations:

### Generation 1: RAG-Style Retrieval (Smaller Prompts, Shattered Caches)

Early 2025 systems imported retrieval directly into tool selection:

- **RAG-MCP** (arXiv:2505.03275), **ScaleMCP** (arXiv:2505.06416), and **MCP-Zero** (arXiv:2506.01056) retrieve only Top-$K$ relevant tool schemas per query or expose a lightweight discovery call;
- **MCPGateway** (ACM SIGOPS ATC 2026, arXiv:2607.15593) addresses system-level routing and scaling across large MCP server fleets.

While effective on isolated single-turn calls, rewriting the leading Top-$K$ tool list on every turn of a multi-turn conversation invalidates the downstream conversation KV cache **every single turn** (matching CAPC's finding that query-aware pruning increased $\tau$-bench costs by `+40.1%`).

### Generation 2: Cache-Aware Disclosure, Routing Isolation & Bounded Pruning

By 2026, tool-loading designs explicitly put prefix-cache reuse on the same ledger:

| Public System                           | Core Idea                                                                                   | Key Strength & Boundary                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Skill Blocks** (arXiv:2608.14943)     | First caching-correct comparison of pre-load, on-demand, progressive disclosure, and hybrid | Shows token counts without cache accounting mislead; optimal policy depends on reuse  |
| **CacheRouter** (arXiv:2608.22708)      | **Dual-path isolation**: offloads long-tail discovery to a dedicated small router model     | Preserves **96.4%** main-model cache hit rate under gateway updates; adds router cost |
| **TRACE** (AAAI 2027, arXiv:2611.34954) | Prefill-stage tool-relevance eviction and schema pruning with **conformal risk guarantees** | Bounds probability of pruning a needed tool; focuses on prefill rather than decode    |
| **ToolAttention** (arXiv:2604.21816)    | Dynamic tool gating and lazy schema loading                                                 | Cuts irrelevant schema compute, though timing still hinges on gating accuracy         |

## 2. The Industry Baseline: "Mask, Don't Remove" & Constrained Decoding

Discovery handles tools **entering** the session. What about tools that temporarily fail or lose authorization and must be **blocked**?

Industry converged on a crisp engineering baseline popularized by **Manus** (_Context Engineering for AI Agents_, July 2025)—**"Mask, Don't Remove"**:

1. Keep existing tool definitions frozen near the front of the prompt so the prefix KV cache stays hot;
2. Append newly discovered tools toward the tail rather than rewriting the header;
3. Enforce transient revocations during **Decode** via state-machine logit masking (or, on hosted APIs without dynamic grammars, let the model decode freely and block unauthorized calls at the **MCP gateway**).

### 1. Why Constrained Decoding Preserves Prefix Caching

At every decode step, an LLM produces logits over its full vocabulary before sampling. **Constrained decoding** compiles the allowed JSON structure and active tool names into a finite-state or pushdown automaton; before sampling each token, it sets invalid token logits to $-\infty$ via a bitmask.

The decisive property is **Prefix Invariance**:

```text
Input Prompt (stale tool B text remains untouched)
  └─▶ Prefill: Prefix Cache Key depends only on input tokens ──▶ 100% KV Cache Hit!
        └─▶ Decode: Dynamic grammar mask sets tool B logits to -∞ ──▶ Model cannot emit B
```

As long as the serving engine excludes decode grammars from prefix-cache keys, the runtime can tighten or relax callable tool sets every turn with **zero cache invalidation**.

### 2. From Microsecond Static Grammars to Dynamic Agent Engines

Early constrained decoding suffered heavy CPU overhead scanning 150K-token vocabularies every step. Between 2023 and 2026, decoding engines cleared three major hurdles:

- **ToolDec** (arXiv:2310.07075): showed FSM-guided decoding eliminates syntax and hallucinated-name errors without finetuning;
- **XGrammar** (MLSys 2025): split vocabularies into context-independent tokens (precomputed offline) and context-dependent tokens (checked online), pushing per-step CPU mask overhead down to microseconds;
- **XGrammar-2** (ACM CAIS 2026, arXiv:2601.04426): built specifically for agentic workloads with **dynamically changing tool catalogs and mixed JSON/code outputs**, reusing grammar sub-structures without full recompilation;
- **TrieAutomata** (arXiv:2608.12574), **Decode-Time Grammars** (arXiv:2607.18357), and **GramDelta** (arXiv:2611.32807): accelerate huge finite tool-name sets via compact trie automata and incremental grammar composition (note that GramDelta explicitly supports monotonic additions only, not revocations).

## 3. The Flip Side: Preserving the Cache Can Quietly Break Model Behavior

On paper, "frozen prefix + microsecond XGrammar-2 masks (or gateway checks)" looks like an unbeatable win. Yet a wave of 2026 empirical studies revealed **four behavioral failure modes** proving that **physically cache-safe is far from behaviorally transparent**.

### 1. Hard Grammar Masks Can Collapse Abstention

The title of **_Repair, Not Improvement_** (arXiv:2608.13959) says it all: constrained decoding **repairs** surface validity, it does not **improve** underlying judgment.

Holding the prompt and length fixed while toggling tool-name enumeration constraints, the authors exposed a subtle trap: when a task genuinely calls for **abstention or clarification** because the needed capability is missing, clamping the missing tool's probability to zero forces probability mass to renormalize onto **other syntactically legal—but semantically wrong—tools**. In their experiments, hard enumeration constraints caused **tool-call abstention accuracy to plunge by up to `-29.5` percentage points**. Companion work in **_Constraint Tax_** (arXiv:2606.25605) similarly showed that output constraints distort the model's propensity to enter tool-calling branches at all.

### 2. Stale Menus and Misleading Histories Are Not Invisible

Even when a tool is masked or blocked, its definition and prior traces remain inside attention:

- **_ToolMenuBench_** (arXiv:2606.15508) and **_When Tools Get in the Way_** (arXiv:2609.14157) demonstrate that extra or unavailable tool descriptions continue competing for attention and shift choices among remaining legal tools (though _ToolMATH_ notes distractor effects are model- and task-dependent, not monotonically harmful);
- **_When History Lies_** (arXiv:2608.06057) shows that misleading multi-turn traces systematically bias downstream tool selection;
- **_Masking Stale Observations_** (EMNLP 2026, arXiv:2606.00408) maps out a regime boundary for search agents: masking old observations helps up to a point, beyond which severing reasoning continuity actively hurts performance.

### 3. Gateway-Only Blocking Pays in Extra Turns and Livelocks

When hosted APIs do not support per-turn grammar updates, clients fall back to keeping old definitions and rejecting calls at the gateway. That introduces two distinct runtime costs:

- **Extra Turns**: with the unavailable tool still advertised in the prompt and no prior notice, the model frequently proposes it anyway $\to$ gateway rejects it $\to$ the model spends an entire extra generation round recovering, easily erasing milliseconds saved on prefill.
- **Self-Induced Livelock**: **_Self-Induced Livelock in LLM Agent Harnesses_** (arXiv:2612.29384) and **_DeLoop_** (arXiv:2610.19376) document how repeated error receipts paired with an unchanged tool menu trap agents into retrying identical or near-identical failing calls—burning both wall time and token budgets.

### 4. Same Payload, Different Channel

Finally, appending newly discovered tool cards to the conversation tail preserves prefixes, yet **_Same Payload, Different Channel_** (arXiv:2606.00566) shows that placing identical text in a system message, tool response, or user message produces measurably different downstream actions. Physical token reuse is preserved, but the semantic layout seen by the model has changed.

## 4. Summary: Three Decoupled Control Planes

Pulling these empirical findings together, dynamic MCP tool governance is always balancing three interacting planes:

| Control Plane                         | Governs                              | Physical Cache Impact               | Hidden Behavioral Risk                                              |
| ------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------- |
| **Context Visibility** (Prompt Text)  | What tools the model _sees_          | Head edits shatter cache; tail safe | Stale definitions cause menu interference; position shifts behavior |
| **Decode Constraint** (Logit Mask)    | What tool names the model can _emit_ | **Zero invalidation** (invariant)   | Redistributes mass into wrong legal tools; hurts abstention         |
| **Gateway Authority** (Dispatch Gate) | What the runtime _executes_          | Zero invalidation (safety floor)    | Cannot prevent wasted proposals; induces extra turns & livelocks    |

That is why 2026 runtime evaluations increasingly insist on reporting **cache hit rate alongside task success, abstention accuracy, extra request count, and true end-to-end wall time**.

---

Across Parts 1–3, we stayed above the serving engine black box. Yet one root limitation kept resurfacing: **harnesses, serving engines, and sandboxes are flying blind to one another**. In **[Part 4](/en/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)**, we tear down those walls—exploring **Agent-Native Serving** and **millisecond, high-density sandboxes**.

> Series navigation: Previous [(2) Context Has a Price](/en/posts/agent-runtime/02-cache-economics-and-hybrid-cliffs/) · Next [(4) Breaking Down the Walls](/en/posts/agent-runtime/04-agent-native-serving-and-sandboxes/)

## References

- **MCP Ecosystem & Cache-Aware Tool Disclosure**:
  - Hou et al., _Model Context Protocol (MCP): Landscape, Security Threats, and Future Research Directions_, ACM TOSEM 2025 (arXiv:2503.23278).
  - Gan et al., _RAG-MCP_ (arXiv:2505.03275); Lumer et al., _ScaleMCP_ (arXiv:2505.06416); Fei et al., _MCP-Zero_ (arXiv:2506.01056), 2025.
  - Li et al., _Scaling LLM Agent Tool Access: The MCP Gateway_, ACM SIGOPS ATC 2026 (arXiv:2607.15593).
  - Nakasuji et al., _Skill Blocks: How Should an Agent Load Its Skill? A Caching-Correct Comparison_ (arXiv:2608.14943), 2026.
  - Zha et al., _CacheRouter: A Dual-Path Tool Routing Architecture with Cache-Preserving Main-Model Isolation_ (arXiv:2608.22708), 2026.
  - Luo et al., _TRACE: Tool-Relevance-Aware Cache Eviction with Conformal Guarantees for Agentic Inference_, AAAI 2027 (arXiv:2611.34954).
  - Sadani et al., _ToolAttention: Tool Attention Is All You Need_ (arXiv:2604.21816), 2026.
- **Industry Baseline & Constrained Decoding Engines**:
  - Manus AI, _Context Engineering for AI Agents: Lessons from Building Manus_, Technical Blog, Jul 2025.
  - _ToolDec: Don't Fine-Tune, Decode_ (arXiv:2310.07075); Dong et al., _XGrammar_, MLSys 2025.
  - _XGrammar-2: Dynamic and Efficient Structured Generation Engine for Agentic LLMs_, ACM CAIS 2026 (arXiv:2601.04426).
  - _Trie Automata for Constrained Decoding over Large Finite Sets_ (arXiv:2608.12574); _Decode-Time Grammars_ (arXiv:2607.18357); _GramDelta_ (arXiv:2611.32807), 2026.
- **Behavioral Side Effects of Constraints & Stale Context**:
  - _Repair, Not Improvement: Decomposing Constrained Decoding in Tool-Call Abstention_ (arXiv:2608.13959), 2026.
  - _Constraint Tax_ (arXiv:2606.25605); _Same Payload, Different Channel_ (arXiv:2606.00566), 2026.
  - _ToolMenuBench_ (arXiv:2606.15508); _When Tools Get in the Way_ (arXiv:2609.14157); _When History Lies_ (arXiv:2608.06057), 2026.
  - _Masking Stale Observations Helps Search Agents — Until It Doesn't_, EMNLP 2026 (arXiv:2606.00408).
  - _DeLoop: Repeated Actions as Self-Supervision for Long-Horizon Agents_ (arXiv:2610.19376); _Self-Induced Livelock in LLM Agent Harnesses_ (arXiv:2612.29384), 2026.
