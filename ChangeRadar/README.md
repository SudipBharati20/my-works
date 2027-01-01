# ChangeRadar — browser extension beta

A local-first Chrome extension for monitoring a selected text section of a webpage. Built with Manifest V3, plain JavaScript and no third-party dependencies or API key.

## Install locally (free)
1. Extract `ChangeRadar-0.1.0-extension.zip` to its own folder. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** and choose **Load unpacked**. Select the extracted folder containing `manifest.json`.
3. Pin ChangeRadar using Chrome's extensions menu.
4. Visit a regular HTTP/HTTPS public webpage. Click ChangeRadar → **Select a page section**, then click the text to watch. Reopen the extension to see the baseline.

### Two check modes
- **Check current tab**: open the watched page and click this button to read the live DOM. Useful for JavaScript-rendered pages. Chrome grants temporary access to the active tab.
- **Enable 15m checks**: give permission for only the selected website. The extension fetches the exact saved public URL without cookies while Chrome runs, extracts the selected section from static HTML, and compares locally. Click **Check now** to validate the baseline. If public HTML differs from the captured live baseline, scheduled checks pause rather than misreport a change. Later text differences appear in local history, a badge and a desktop notification. Browser sleep, network failures, page redirects, changing markup and JavaScript-dependent content may delay or prevent checks.

The beta monitors text, not images or screenshot pixels; it is not a 24/7 cloud monitor. Do not select private data or enable automatic checks on URLs with private tokens. Page selectors can break when a layout changes; resave the watch instead. The public HTML parser is capped at 2 MB and captures at most 3,000 characters; up to 40 watches, 10 previous changes each. The user can pause or remove watches and revoke site permissions in the extension settings. No cookies, credentials, analytics, or cloud storage are needed.

## Test with a local demo
The source package includes `demo.html`. From the project folder, run `python -m http.server 8080`, then visit `http://localhost:8080/demo.html` with Chrome. Save the demo status, click **Simulate restock**, open ChangeRadar and use **Check current tab** to view the before/after diff. The demo is synthetic, not a real merchant or listing. To test scheduled checks, use a consenting public static test page with stable HTML and change the text in its source between checks.

## Development
`npm test` runs normalization, URL, diff, history and update tests. No npm install is required. The Chrome upload ZIP has the manifest at the root; the complete source package also contains tests, demo and launch materials. Actual full browser QA is required before store submission.

## Release status
0.1.0 beta, not publicly listed. Public Chrome Web Store release requires an owner developer account, the one-time registration fee if not already registered, verified account/2-step verification, a reviewed privacy policy, actual screenshots, final browser testing, and Google review. No approval/availability of the working name is implied.
