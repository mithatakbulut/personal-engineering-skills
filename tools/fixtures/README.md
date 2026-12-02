# Upstream fixtures

`t3-pstack.json` holds curated excerpts of the `t3-pstack` files the sync
transforms, keyed by path as it appears in that repository. The offline tests
write them into a temporary checkout and point a hand-written `.git/HEAD` at the
pinned commit so the sync's pin check passes.

That stub is a convenience, not proof: it says nothing about whether the
excerpts match the real commit. Two things depend on it.

- The excerpts must stay faithful to their source. When `upstream.lock.yaml`
  moves, refresh them from the new checkout.
- Provenance is established only by `tools/verify-upstream.mjs`, which fetches
  the pinned repositories, checks the commit objects out, and regenerates the
  distribution. It runs in CI, and it fails when the excerpts and the real
  upstream have drifted apart.
