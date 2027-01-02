# DeskReset · 0.1 beta

**A calmer Downloads folder, without losing control of your files.** A local desktop utility for Windows made with Python and Tkinter. No account, network, API key, or external packages.

## Try it safely
1. Download/extract the ZIP into a normal folder.
2. Install Python 3.10+ with Tkinter if needed (python.org Windows installer includes Tcl/Tk by default).
3. Double-click `run.bat` (or run `python app.py` in the project directory).
4. Click **Try sample folder**. DeskReset creates a temporary folder of synthetic text/CSV/HTML files; two have identical bytes. No existing personal files are used.
5. Review the preview. Click the **Move?** column to deselect a row, or use Select all/none.
6. Click **Organize selected**, verify the folder and confirmation, then inspect the result.
7. Click **Undo last session** and confirm to restore the original paths. Sample files remain in the demo folder; you can inspect or remove that folder yourself.

## What it does
- Scans only top-level regular files of the folder you choose. Skips subfolders, links/reparse points, hidden/system files on Windows, partial downloads and its own journal.
- Categorizes based on filename extension and shows proposed paths before moving.
- Detects identical-size files, then compares SHA-256 hashes. Duplicate matches are flagged, not deleted. Every selected duplicate is still retained separately.
- Moves selected files under `DeskReset Organized/<Category>/`; collision-safe names are planned, and existing destinations are never overwritten.
- Records each move in a private local journal before moving. Undo restores the latest session if the original path is still free and the organized file is unchanged.
- Shows counts, categories and total selected size. No scan of an entire drive, no automatic cleaning/deletion or system optimization claims.

## Important limits
Beta: start with the sample and a small backed-up test folder. Moves use a no-overwrite hard-link operation followed by removal of the old name (same filesystem only). NTFS and many local filesystems support this; unsupported filesystems, cloud placeholders, inaccessible/in-use files or changed paths are skipped or reported. No risky fallback copy/delete. The folder journal `.deskreset-journal.json` is needed for Undo. If an interrupted operation leaves `.deskreset.lock`, inspect the journal and both file paths before removing the stale lock; do not edit/delete it or the organized directory while using DeskReset. Interrupted operations may leave both names; the software stops on ambiguous recovery instead of removing either. Undo refuses changed files and occupied names. Empty folders created during organization may remain. Do not select system folders, code/project folders, sensitive or actively edited data; use backups. Duplicate checking can take time for large files. No Windows GUI/end-to-end claim until verified on a real Windows computer.

## Tests
```
python -m unittest discover -s tests -v
```
Tests use temporary synthetic folders, not personal files. Source code is AI-assisted and intended for learning and beta testing.
