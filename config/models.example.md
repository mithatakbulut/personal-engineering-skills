# PES model configuration (T3). This is an example, not active configuration.
# Copy it to ~/.config/pes/models.md, or let /pes-setup write that file.
# Replace every target below with a provider instance and model that your T3
# catalog exposes. These placeholders illustrate the format; configure the providers and models available to you.
# One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat's model (`delegate_task` omits `target`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: medium (high)
# Adaptive model routing is opt-in and off by default. It is separate from
# adaptive effort and from automatic model fallback. Uncomment both lines to
# authorize at most one escalation per task or PR to this exact target.
# adaptive routing: off
# escalation target: <providerInstanceId>/<modelId> <optionId>=<value>
feature, refactoring: <providerInstanceId>/<modelId> <optionId>=<value>
bug-fix: <providerInstanceId>/<modelId> <optionId>=<value>
perf-issue: <providerInstanceId>/<modelId> <optionId>=<value>
hillclimb: <providerInstanceId>/<modelId> <optionId>=<value>
judgment and prose: inherit-parent
arena runners: <target>, <target>, <target>
arena cross-judge pool: <target>, <target>
swarm workers: <providerInstanceId>/<modelId> <optionId>=<value>
interrogate reviewers: <target>, <target>, <target>
deliberate participants: <target>, <target>, <target>
deliberate moderator: <target>, <target>
session hook: on

