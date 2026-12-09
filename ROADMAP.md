# Roadmap

What it would take to turn this concept into a product, in the order I'd build it.

## Next 2 weeks: from demo to pilot
1. **Real connectors.** OAuth for the Meta Marketing API, Google Ads API and TikTok Business API, with incremental daily pulls and attribution-window re-pulls. The normalizers already handle the re-pull dedupe case.
2. **Multi-tenant auth.** Agency → users → clients, with row-level scope. The SQL guard already enforces client scope by rewriting table references, so this is session plumbing, not a redesign.
3. **Scheduled weekly reports** sent by email or Slack, with the verification badge in the message.
4. **Alert routing.** Slack or email per client, with snooze and "this is expected" feedback that adds to the events calendar.

## Next quarter: from reporting to decisions
5. **Incrementality.** Geo-lift and holdout test design and readout. The advisor already tells users to test before large moves; this closes the loop.
6. **Lightweight MMM** (Bayesian, adstock + saturation) pooled across clients in the same vertical. It extends the partial-pooling idea already used in the advisor.
7. **Creative analytics.** Fatigue curves per creative (the CTR-decay detector is the first step), plus thumbnails from the platform APIs.
8. **Copilot memory per client**: goals, KPIs and known events. This avoids re-asking and improves defaults (e.g. "last week" means the client's reporting week).

## Trust and operations
9. **Eval gates in CI.** The anomaly and advisor regression tests already run in `pytest`; add the copilot golden set as a nightly job with a score threshold per prompt version.
10. **LLM-judge** (Haiku) for answer usefulness, alongside the deterministic correctness grading.
11. **Cost controls**: per-agency token budgets and caching of common questions (the telemetry is already collected).

## Business
- Pricing per client seat. The white-label portal is a reason for agencies to put it in front of their clients, which is distribution.
- First segment: 5–30 person performance agencies in India and the GCC that run D2C clients across the three platforms. That is where the INR/AED/USD multi-currency handling matters.
