import os
import tempfile
import unittest
from pathlib import Path
import core

class DeskResetTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
    def tearDown(self):
        self.tmp.cleanup()
    def add(self,name,data=b"test"):
        p=self.root/name
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_bytes(data)
        return p
    def entries(self):
        return core.scan(self.root)[1]
    def test_scan_preview_never_moves_files(self):
        self.add("a.pdf");self.add("photo.png");self.add("sub/nested.txt");self.add(".private");self.add("x.crdownload")
        _,entries,errors=core.scan(self.root)
        self.assertEqual({e.name for e in entries},{"a.pdf","photo.png"})
        self.assertEqual({e.category for e in entries},{"Documents","Images"})
        self.assertFalse((self.root/core.OUT).exists())
        self.assertFalse((self.root/core.JOURNAL).exists())
        self.assertFalse(errors)
    def test_duplicates_are_by_content_not_size(self):
        self.add("a.txt",b"abc");self.add("b.txt",b"abc");self.add("c.txt",b"xyz")
        entries=self.entries()
        self.assertEqual([e.name for e in entries if e.duplicate],["a.txt","b.txt"])
    def test_selected_move_undo_persists_all_bytes(self):
        a=self.add("a.txt",b"one");b=self.add("b.txt",b"one");self.add("c.zip",b"zip")
        chosen=[e for e in self.entries() if e.name!="c.zip"]
        count,errors=core.apply(self.root,chosen)
        self.assertEqual((count,errors),(2,[]))
        self.assertFalse(a.exists());self.assertFalse(b.exists());self.assertTrue((self.root/"c.zip").exists())
        self.assertEqual((self.root/chosen[0].target).read_bytes(),b"one")
        self.assertEqual((self.root/chosen[1].target).read_bytes(),b"one")
        n,errors=core.undo(self.root);self.assertEqual((n,errors),(2,[]))
        self.assertEqual(a.read_bytes(),b"one");self.assertEqual(b.read_bytes(),b"one")
    def test_dest_collision_unique_name_preserves_original(self):
        self.add("a.txt",b"new");old=self.add(core.OUT+"/Documents/a.txt",b"old")
        e=self.entries()[0];self.assertIn("(2)",e.target)
        self.assertEqual(core.apply(self.root,[e]),(1,[]))
        self.assertEqual(old.read_bytes(),b"old")
        self.assertEqual((self.root/e.target).read_bytes(),b"new")
    def test_new_collision_after_scan_is_skipped(self):
        a=self.add("a.txt",b"new");e=self.entries()[0]
        old=self.add(e.target,b"old")
        n,err=core.apply(self.root,[e]);self.assertEqual(n,0);self.assertTrue(err)
        self.assertEqual(a.read_bytes(),b"new");self.assertEqual(old.read_bytes(),b"old")
    def test_changed_source_is_skipped(self):
        a=self.add("a.txt",b"initial");e=self.entries()[0];a.write_bytes(b"changed length")
        n,err=core.apply(self.root,[e]);self.assertEqual(n,0);self.assertTrue(err);self.assertEqual(a.read_bytes(),b"changed length")
    def test_undo_respects_occupied_original(self):
        self.add("a.txt",b"initial");e=self.entries()[0];core.apply(self.root,[e])
        a=self.add("a.txt",b"new")
        n,err=core.undo(self.root);self.assertEqual(n,0);self.assertTrue(err)
        self.assertEqual(a.read_bytes(),b"new");self.assertEqual((self.root/e.target).read_bytes(),b"initial")
    def test_undo_respects_edited_destination(self):
        self.add("a.txt",b"initial");e=self.entries()[0];core.apply(self.root,[e]);p=self.root/e.target;p.write_bytes(b"edited")
        n,err=core.undo(self.root);self.assertEqual(n,0);self.assertTrue(err);self.assertEqual(p.read_bytes(),b"edited")
    def test_symlink_destination_refused(self):
        self.add("a.txt")
        with tempfile.TemporaryDirectory() as outside:
            try:(self.root/core.OUT).symlink_to(outside,target_is_directory=True)
            except (OSError, NotImplementedError):self.skipTest("symlink creation unavailable")
            _,entries,errors=core.scan(self.root);self.assertFalse(entries);self.assertTrue(errors)
            self.assertFalse(list(Path(outside).iterdir()))
    def test_symlink_file_ignored(self):
        p=self.add("actual.txt")
        try:(self.root/"shortcut.txt").symlink_to(p)
        except (OSError,NotImplementedError):self.skipTest("symlink creation unavailable")
        self.assertEqual([e.name for e in self.entries()],["actual.txt"])
    def test_multi_session_undo(self):
        self.add("one.txt",b"one");core.apply(self.root,self.entries())
        self.add("two.txt",b"two");core.apply(self.root,self.entries())
        self.assertEqual(core.undo(self.root)[0],1);self.assertTrue((self.root/"two.txt").exists());self.assertFalse((self.root/"one.txt").exists())
        self.assertEqual(core.undo(self.root)[0],1);self.assertTrue((self.root/"one.txt").exists())
    def test_interrupted_both_names_preserved(self):
        a=self.add("a.txt",b"content");e=self.entries()[0]
        dst=self.root/e.target;dst.parent.mkdir(parents=True);os.link(a,dst)
        data=core.load_journal(self.root)
        data["sessions"].append({"created":0,"entries":[{"name":e.name,"target":e.target,"fingerprint":e.fingerprint,"state":"pending"}]})
        core.save_journal(self.root,data)
        with self.assertRaises(ValueError):core.undo(self.root)
        self.assertTrue(a.exists() and dst.exists())
    def test_concurrent_operation_lock(self):
        self.add("one.txt")
        with core.operation_lock(self.root):
            with self.assertRaises(ValueError):core.apply(self.root,self.entries())
        self.assertFalse((self.root/core.LOCK).exists())
    def test_invalid_source_path_rejected(self):
        with self.assertRaises(ValueError):core.paths(self.root,"../other","DeskReset Organized/Documents/a.txt")

if __name__=="__main__":unittest.main()
