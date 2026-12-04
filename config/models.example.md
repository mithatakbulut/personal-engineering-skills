# PES model configuration (T3). One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat's model (`delegate_task` omits `target`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: medium (high)
# Adaptive model routing is opt-in and off by default. It is separate from
# adaptive effort and from automatic model fallback. Uncomment both lines to
# authorize at most one escalation per task or PR to this exact target.
# adaptive routing: off
# escalation target: codex/gpt-6.2-sol reasoningEffort=high
feature, refactoring: codex/gpt-6.2-sol reasoningEffort=high
bug-fix: codex/gpt-6.2-sol reasoningEffort=high
perf-issue: codex/gpt-6.2-sol reasoningEffort=high
hillclimb: codex/gpt-6.2-sol reasoningEffort=high
judgment and prose: antigravity/gemini-4-hydrogen thought_level=medium
arena runners: codex/gpt-6.2-sol reasoningEffort=high, antigravity/gemini-4-neon thought_level=xhigh, opencode/opencode-go/deepseek-v4-pro variant=high
arena cross-judge pool: codex/gpt-6.2-sol reasoningEffort=high, antigravity/gemini-4-neon thought_level=xhigh
swarm workers: opencode/opencode-go/deepseek-v4.1-flash variant=high
interrogate reviewers: codex/gpt-6.2-sol reasoningEffort=high, antigravity/gemini-4-neon thought_level=xhigh, opencode/opencode-go/deepseek-v4-pro variant=high
session hook: on
