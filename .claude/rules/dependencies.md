---
paths:
  - "**/package.json"
  - pnpm-workspace.yaml
---

# Dependencies

- `trustPolicyExclude` in `pnpm-workspace.yaml` holds the exact `@pierre/theme` version in use: its maintainers publish it by hand, without npm provenance, by choice ([pierre#1080](https://github.com/pierrecomputer/pierre/issues/1080)). Bump it only after checking on npm that one of the package's maintainers published the new version, and replace the entry with it.
