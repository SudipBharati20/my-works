# ChangeRadar — Chrome Web Store listing draft
Short description: Watch selected webpage text, compare changes, and get local notifications.
Category: Productivity (choose the current eligible category).
Single purpose: Monitor user-chosen webpage text for changes.

## Long description
Know what changed without comparing pages by hand. Pick a price, stock message, notice, or other text section and save a local baseline. Check the current tab manually or opt in to scheduled public HTML checks every 15 minutes while Chrome is running. Separate live and public HTML baselines prevent false reversals when switching between them. View highlighted removed and added text, see source-labelled local history, and receive a desktop notification when a monitored section changes.

No account or API key. Watch data stays in local extension storage. Only grant scheduled access for a public website you choose, and pause or remove a watch at any time.

## Disclosure and permission rationale
- activeTab and scripting: capture and manually check a user-selected section in the active page.
- storage: save local baselines, status, preferences, and change history.
- alarms: trigger opted-in public checks periodically.
- notifications: notify of changes, without displaying the monitored text.
- offscreen: parse static public HTML locally without executing its scripts.
- optional host access: retrieve an opted-in public URL without cookies.

This is a browser-running beta, not an always-online cloud monitor. Text only; dynamic sites, changed markup, browser sleep, redirects and network errors may prevent checks.

## Before submitting
- Check naming conflicts and ensure publisher owns the branding.
- Verify extension in Chrome on actual public test pages; test permission grant, deny, revoke, removal, timeout, changed selector, repeat notification behavior.
- Use Chrome Web Store developer dashboard with owner's approved account and 2-step verification.
- Confirm fee and agree to terms personally as account owner.
- Publish the reviewed privacy policy to an owner-approved public URL; complete dashboard data-use disclosures to match actual behavior.
- Capture genuine 1280×800 or 640×400 screenshots of installed extension and demo. No fake usage metrics or screenshots.
- Upload extension ZIP and assets, submit for review, verify live listing when approved.

Official instructions: https://developer.chrome.com/docs/webstore/register/ and https://developer.chrome.com/docs/webstore/publish/
