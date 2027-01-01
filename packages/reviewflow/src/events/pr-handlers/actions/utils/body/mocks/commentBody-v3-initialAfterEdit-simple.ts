export default `
<!-- reviewflow-options -->
- [ ] <!-- reviewflow-autoMerge -->[:vertical_traffic_light: automerge](https://github.com/christophehurpeau/reviewflow/labels/%3Avertical_traffic_light%3A%20automerge): Merge this PR automatically once its checks and reviews have passed. A branch that has to be up to date is not updated automatically.
- [ ] <!-- reviewflow-autoMergeWithSkipCi -->[:vertical_traffic_light: skip-ci](https://github.com/christophehurpeau/reviewflow/labels/%3Avertical_traffic_light%3A%20skip-ci): Add \`[skip ci]\` to the commit when this PR is merged by automerge.

**Actions**

- [ ] <!-- reviewflow-updateChecks -->:bug: Refresh the reviewflow checks of this PR, when they are missing or stuck.
- [ ] <!-- reviewflow-updateBranch -->[:arrows_counterclockwise: update branch](https://github.com/christophehurpeau/reviewflow/labels/%3Aarrows_counterclockwise%3A%20update%20branch): Merge the base branch into this PR's branch. Only works without conflicts.
`.trim();
