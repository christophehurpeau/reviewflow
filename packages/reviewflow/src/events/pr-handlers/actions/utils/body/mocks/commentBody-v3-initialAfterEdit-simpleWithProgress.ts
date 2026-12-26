import simpleWithoutProgress from "./commentBody-v3-initialAfterEdit-simple.ts";

export default `
<!-- reviewflow-progress -->
<picture>
<source media="(prefers-color-scheme: dark)" srcset="/pr-comment/waiting-review-dark.svg">
<img src="/pr-comment/waiting-review-light.svg" width="560" alt="">
</picture>

### Waiting for a review

Nobody is requested to review this PR yet.

✅ Code · ✅ Checks · ⬜ Review · ⬜ Merge

${simpleWithoutProgress}
`.trim();
