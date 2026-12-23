# Contributing

Contributions that make webhook development more reliable are welcome.

1. Fork and clone the repository after it is published.
2. Use Node.js 22 or later; run `npm ci` and `npm test`.
3. Create a focused branch for one bug fix or feature.
4. Add a synthetic fixture and tests for new webhook types or edge cases.
5. Run the automated suite and describe what changed, how to reproduce the issue and what was tested in your pull request.

Use standard Node.js APIs where practical. Keep unknown event fields forward-compatible; clearly distinguish errors from warnings. Keep the receiver's callback verification and authentication behavior intact.

Do not include customer data, access tokens, app secrets, employer-owned code or live endpoint credentials. Only contribute code you have permission to license under MIT. Document any external source or dependency you introduce.

Be respectful, constructive and welcoming. Report sensitive security concerns privately as described in SECURITY.md.
