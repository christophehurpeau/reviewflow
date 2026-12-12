---
paths:
  - pnpm-workspace.yaml
---

# pnpm-workspace.yaml

- `trustPolicyExclude` holds the exact `@pierre/theme` version in use: its maintainers publish it by hand, without npm provenance, by choice ([pierre#1080](https://github.com/pierrecomputer/pierre/issues/1080)). Replace the entry with a new version only after checking on npm that one of the package's maintainers published it.
