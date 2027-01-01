# LabShot

**Turn your real screenshots into a clean, numbered appendix.** A small, local-first student productivity project with a clean, light interface and a single accent color.

## Use
1. Download or clone the project. Open `index.html` in a modern Chrome, Edge or Firefox browser. No server, account or install is necessary.
2. Drag/drop PNG, JPG or WebP screenshots, edit captions and use the arrow buttons to reorder.
3. Set a report title and starting figure number.
4. Export an editable Word **.docx** or select **Print / Save PDF** and choose Save as PDF in the browser.

Demo files are clearly marked illustrations, **not experimental or lab evidence**. Use your actual screenshots and inspect all exported material before submitting or sharing.

## Privacy and limits
- No backend, tracking, external fonts or network calls. Images are processed in memory; refresh clears the workspace. Do not include sensitive material in exported files.
- Up to 30 images, 15 MB per image. Images are converted to PNG and reduced to 2400 px on the longest edge (small images are not upscaled). Exported documents may be large.
- DOCX export includes a numbered caption and one figure per page; PDF layout uses browser printing. This is an appendix organizer, not a lab report generator.

## Development
Native HTML, CSS and JavaScript. `core.js` implements the minimal ZIP/OpenXML document generator. `app.js` handles UI and local images.

Run the dependency-free core tests using Node.js:
```
node --test test/core.test.js
```

## Next steps
Test it with a classmate using demo images; ask whether it actually saves time compared with Word. Optional future improvements: project save/restore and multiple figures per page.
