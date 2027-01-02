"""DeskReset: non-recursive local file organization with a recoverable move journal."""
from __future__ import annotations
from dataclasses import dataclass
from pathlib import Path
import hashlib, json, os, stat, tempfile, time
from collections import defaultdict
from contextlib import contextmanager

OUT = "DeskReset Organized"
JOURNAL = ".deskreset-journal.json"
LOCK = ".deskreset.lock"
CATEGORIES = {
    "Documents": ".pdf .doc .docx .odt .txt .rtf .md .ppt .pptx .xls .xlsx .csv .ods .epub",
    "Images": ".png .jpg .jpeg .gif .webp .svg .bmp .tif .tiff .heic .avif",
    "Archives": ".zip .rar .7z .tar .gz .bz2 .xz",
    "Videos": ".mp4 .mov .mkv .avi .webm .wmv",
    "Audio": ".mp3 .wav .m4a .ogg .flac .aac",
    "Code": ".py .js .ts .html .css .json .java .cpp .c .sql .ipynb .xml",
    "Installers": ".exe .msi .dmg .deb .apk",
}
EXT = {ext: cat for cat, exts in CATEGORIES.items() for ext in exts.split()}
ALLOWED = set(CATEGORIES) | {"Other"}

@dataclass
class Entry:
    name: str
    category: str
    target: str
    size: int
    fingerprint: dict
    duplicate: str = ""

def is_reparse(st):
    return bool(getattr(st, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 1024))

def root_path(raw):
    p = Path(raw).expanduser()
    st = p.lstat()
    if not stat.S_ISDIR(st.st_mode) or is_reparse(st):
        raise ValueError("Choose a normal folder, not a shortcut, junction or symlink.")
    p = p.resolve(strict=True)
    if p == Path(p.anchor) or p == Path.home().resolve():
        raise ValueError("Choose a specific folder like Downloads, not a drive or home root.")
    if os.name == "nt":
        win = Path(os.environ.get("WINDIR", r"C:\Windows")).resolve()
        if p == win or win in p.parents:
            raise ValueError("Windows system folders are not supported.")
    return p

def regular(path):
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode) or is_reparse(st):
        raise ValueError("Not a normal local file")
    return st

def fp(st):
    return {"dev": st.st_dev, "ino": st.st_ino, "size": st.st_size, "mtime_ns": st.st_mtime_ns}

def present(path):
    return os.path.lexists(path)

def safe_dir(path, create=False):
    if not present(path):
        if not create:
            return False
        path.mkdir()
    st = path.lstat()
    if not stat.S_ISDIR(st.st_mode) or is_reparse(st):
        raise ValueError(f"Unsafe destination directory: {path.name}")
    return True

def skip(name):
    return name.startswith(".") or name.lower() in {"desktop.ini", "thumbs.db"} or name.lower().endswith((".part", ".crdownload", ".tmp"))

def category(name):
    return EXT.get(Path(name).suffix.lower(), "Other")

def hash_file(path, expected):
    if fp(regular(path)) != expected:
        raise ValueError("File changed during scan")
    h = hashlib.sha256()
    with path.open("rb") as f:
        if fp(os.fstat(f.fileno())) != expected:
            raise ValueError("File changed during open")
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
        if fp(os.fstat(f.fileno())) != expected:
            raise ValueError("File changed during read")
    return h.hexdigest()

def choose_target(root, name, cat, reserved):
    out = root / OUT
    has_out = safe_dir(out)
    if has_out:
        safe_dir(out / cat)
    p = Path(name)
    candidate = name
    n = 2
    while (cat, candidate.casefold()) in reserved or present(out / cat / candidate):
        candidate = f"{p.stem} ({n}){p.suffix}"
        n += 1
    reserved.add((cat, candidate.casefold()))
    return str(Path(OUT) / cat / candidate)

def scan(raw, duplicates=True, progress=lambda _: None):
    root = root_path(raw)
    entries, errors, reserved = [], [], set()
    for p in sorted(root.iterdir(), key=lambda x: x.name.casefold()):
        if skip(p.name):
            continue
        try:
            st = p.lstat()
            if not stat.S_ISREG(st.st_mode) or is_reparse(st):
                continue
            if os.name == "nt" and getattr(st, "st_file_attributes", 0) & (2 | 4):
                continue
            cat = category(p.name)
            entries.append(Entry(p.name, cat, choose_target(root, p.name, cat, reserved), st.st_size, fp(st)))
        except (OSError, ValueError) as exc:
            errors.append(f"{p.name}: {exc}")
    if duplicates:
        by_size = defaultdict(list)
        for e in entries:
            by_size[e.size].append(e)
        candidates = [e for group in by_size.values() if len(group) > 1 for e in group]
        by_hash = defaultdict(list)
        for i, e in enumerate(candidates, 1):
            progress(f"Checking identical-size files: {i}/{len(candidates)}")
            try:
                by_hash[(e.size, hash_file(root/e.name,e.fingerprint))].append(e)
            except (OSError, ValueError) as exc:
                errors.append(f"{e.name}: duplicate check skipped ({exc})")
        number = 0
        for group in by_hash.values():
            if len(group) > 1:
                number += 1
                for e in group:
                    e.duplicate = f"Group {number} ({len(group)} matches)"
    return root, entries, errors

def check_basename(name):
    if not isinstance(name, str) or not name or name in {".", ".."} or "/" in name or "\\" in name or ":" in name or Path(name).is_absolute():
        raise ValueError("Invalid journal path")
    return name

def paths(root, name, target):
    check_basename(name)
    if skip(name):
        raise ValueError("Reserved source path")
    parts = Path(target).parts
    if len(parts) != 3 or parts[0] != OUT or parts[1] not in ALLOWED:
        raise ValueError("Invalid journal target")
    check_basename(parts[2])
    return root / name, root / OUT / parts[1] / parts[2]

def load_journal(root):
    p = root / JOURNAL
    if not present(p):
        return {"version": 1, "root": str(root), "sessions": []}
    regular(p)
    if p.stat().st_size > 10_000_000:
        raise ValueError("Move journal too large; inspect it before continuing.")
    data = json.loads(p.read_text(encoding="utf-8"))
    if data.get("root") != str(root) or data.get("version") != 1 or not isinstance(data.get("sessions"),list):
        raise ValueError("Move journal does not match this folder")
    for batch in data["sessions"]:
        if not isinstance(batch.get("entries"),list):
            raise ValueError("Corrupt move journal")
        for row in batch["entries"]:
            paths(root, row["name"], row["target"])
            if row["state"] not in {"pending", "moved", "undone", "skipped", "undo_pending"}:
                raise ValueError("Invalid move state")
    return data

def save_journal(root, data):
    p = root / JOURNAL
    if present(p):
        regular(p)
    fd, temp = tempfile.mkstemp(prefix=".deskreset-", dir=root)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, p)
    finally:
        if present(temp):
            os.unlink(temp)

def move_exact(src, dst, expected):
    """Move within one filesystem, never overwrite. Hard-link first: data survives interruption."""
    if fp(regular(src)) != expected:
        raise ValueError("File changed since preview; rescan")
    if present(dst):
        raise FileExistsError("Destination exists; not overwritten")
    # On NTFS and other hard-link-capable filesystems this creates a new name atomically.
    # Unsupported filesystem or permission error: skip instead of copying/deleting.
    os.link(src, dst, follow_symlinks=False)
    try:
        if fp(regular(src)) != expected or fp(regular(dst)) != expected:
            raise ValueError("Source changed while moving; both names may remain")
        os.unlink(src)
    except BaseException:
        # Keep both names conservatively rather than guessing which is safe to remove.
        raise
    return fp(regular(dst))

def reconcile(root, data):
    """Classify interrupted move operations; never delete during recovery."""
    changed = False
    for batch in data["sessions"]:
        for row in batch["entries"]:
            state = row["state"]
            if state not in {"pending", "undo_pending"}:
                continue
            src, dst = paths(root,row["name"],row["target"])
            if present(dst.parent.parent):
                safe_dir(dst.parent.parent)
            if present(dst.parent):
                safe_dir(dst.parent)
            try:
                src_ok = present(src) and fp(regular(src)) == row["fingerprint"]
                dst_ok = present(dst) and fp(regular(dst)) == row["fingerprint"]
            except (OSError, ValueError):
                continue
            if dst_ok and not present(src):
                row["state"] = "moved"; changed = True
            elif src_ok and not present(dst):
                row["state"] = "undone" if state=="undo_pending" else "skipped"; changed = True
            # Both names (or neither): stop and tell user to inspect, not remove.
    if changed:
        save_journal(root,data)
    return data

def unresolved(data):
    return any(r["state"] in {"pending","undo_pending"} for s in data["sessions"] for r in s["entries"])

@contextmanager
def operation_lock(root):
    lock = root / LOCK
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        raise ValueError("Another operation or interrupted session is locked. Inspect the journal before removing the lock.")
    created = os.fstat(fd)
    try:
        os.write(fd, str(os.getpid()).encode())
        os.close(fd)
        fd = None
        yield
    finally:
        if fd is not None:
            os.close(fd)
        try:
            if os.path.samestat(created, lock.lstat()):
                lock.unlink()
        except FileNotFoundError:
            pass

def apply(raw, entries):
    root = root_path(raw)
    with operation_lock(root):
        return _apply(root, entries)

def _apply(root, entries):
    if not entries:
        return 0, []
    data = reconcile(root, load_journal(root))
    if unresolved(data):
        raise ValueError("An interrupted operation needs manual inspection. See the journal; no new files moved.")
    if len({e.name.casefold() for e in entries}) != len(entries):
        raise ValueError("Duplicate source names in selection")
    if len({e.target.casefold() for e in entries}) != len(entries):
        raise ValueError("Duplicate destinations in selection")
    # Validate all paths before any writes.
    for e in entries:
        paths(root, e.name,e.target)
    batch={"created":time.time(),"entries":[]}
    data["sessions"].append(batch)
    save_journal(root,data)
    count=0; errors=[]
    for e in entries:
        src,dst=paths(root,e.name,e.target)
        row={"name":e.name,"target":e.target,"fingerprint":e.fingerprint,"state":"pending"}
        try:
            safe_dir(root/OUT,True); safe_dir(dst.parent,True)
            if fp(regular(src))!=e.fingerprint or present(dst):
                raise ValueError("File or destination changed; rescan")
        except (OSError,ValueError) as exc:
            errors.append(f"{e.name}: {exc}"); continue
        batch["entries"].append(row)
        save_journal(root,data)  # persist intent before the move
        try:
            row["fingerprint"]=move_exact(src,dst,e.fingerprint)
            row["state"]="moved"; count+=1
        except (OSError,ValueError) as exc:
            if present(src) and not present(dst):
                row["state"]="skipped"
            errors.append(f"{e.name}: {exc}")
            if row["state"]=="pending":
                save_journal(root,data)
                errors.append("Interrupted operation: both paths may exist. Inspect before proceeding.")
                break
        save_journal(root,data)
    return count,errors

def undo(raw):
    root=root_path(raw)
    with operation_lock(root):
        return _undo(root)

def _undo(root):
    data=reconcile(root,load_journal(root))
    if unresolved(data):
        raise ValueError("Interrupted operation requires manual inspection; no files moved.")
    batch=next((s for s in reversed(data["sessions"]) if any(r["state"]=="moved" for r in s["entries"])),None)
    if batch is None:
        return 0,["No organization session to undo."]
    n=0; errors=[]
    for row in reversed(batch["entries"]):
        if row["state"]!="moved":
            continue
        src,dst=paths(root,row["name"],row["target"])
        try:
            safe_dir(root/OUT);safe_dir(dst.parent)
            if present(src):
                raise FileExistsError("Original name is occupied; not overwritten")
            if fp(regular(dst))!=row["fingerprint"]:
                raise ValueError("Organized file changed; left in place")
        except (OSError,ValueError) as exc:
            errors.append(f"{row['name']}: {exc}"); continue
        row["state"]="undo_pending";save_journal(root,data)
        try:
            move_exact(dst,src,row["fingerprint"])
            row["state"]="undone";n+=1
        except (OSError,ValueError) as exc:
            if present(dst) and not present(src): row["state"]="moved"
            errors.append(f"{row['name']}: {exc}")
            if row["state"]=="undo_pending":
                save_journal(root,data);break
        save_journal(root,data)
    return n,errors
