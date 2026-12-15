# Upstream attribution and integration notes

- Project: [Job Application Tracker](https://github.com/shivam2931120/Job-Application-Tracker)
- Upstream commit: `6bdd249b81677d29cc7915f5bd83eb389058fc13`
- License: MIT; see `LICENSE`.
- Source copied without modifications: `src/shared/constants.js`, `src/shared/date.js`, and `src/shared/app-utils.js`.
- Secom uses the upstream canonical URL duplicate detector and due-follow-up filtering logic through `renderer/live-feature-bundle.js`. The extension UI/background permissions are not included.
- Upstream tests run on Node 24.19.0: 12 passed. The upstream `npm run check` currently fails on Windows because its file-listing validator invokes `find` with incompatible syntax; no upstream test failure was observed.
