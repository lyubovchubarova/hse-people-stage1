import importlib.util, json, pathlib, sqlite3, tempfile, unittest, zipfile

spec = importlib.util.spec_from_file_location(
    "backup", pathlib.Path(__file__).parents[1] / "scripts/backup.py"
)
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class BackupTests(unittest.TestCase):
    def test_backup_captures_wal_and_binary_and_restores_without_overwrite(self):
        with tempfile.TemporaryDirectory() as t:
            root = pathlib.Path(t)
            src = root / "source"
            src.mkdir()
            (src / "files").mkdir()
            (src / "files" / "one.bin").write_bytes(b"\x00\xffsample")
            db = sqlite3.connect(src / "people.sqlite")
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE state (value TEXT)")
            db.execute("INSERT INTO state VALUES ('committed-in-wal')")
            db.commit()
            archive = root / "backup.zip"
            backup.create(src, archive)
            backup.restore(archive, root / "restored")
            check = sqlite3.connect(root / "restored" / "people.sqlite")
            self.assertEqual(
                check.execute("SELECT value FROM state").fetchone()[0],
                "committed-in-wal",
            )
            check.close()
            self.assertEqual(
                (root / "restored" / "files" / "one.bin").read_bytes(),
                b"\x00\xffsample",
            )
            with self.assertRaises(ValueError):
                backup.restore(archive, root / "restored")
            self.assertEqual(
                db.execute("SELECT value FROM state").fetchone()[0], "committed-in-wal"
            )
            db.close()

    def test_backup_and_restored_data_remain_private_under_permissive_umask(self):
        import os, stat

        old = os.umask(0o022)
        try:
            with tempfile.TemporaryDirectory() as t:
                root = pathlib.Path(t)
                src = root / "source"
                src.mkdir()
                db = sqlite3.connect(src / "people.sqlite")
                db.execute("CREATE TABLE state (value TEXT)")
                db.commit()
                db.close()
                (src / "files").mkdir()
                (src / "files" / "private").write_bytes(b"synthetic")
                archive = root / "backup.zip"
                backup.create(src, archive)
                backup.restore(archive, root / "restored")
                self.assertEqual(stat.S_IMODE(archive.stat().st_mode), 0o600)
                for folder in [root / "restored", root / "restored" / "files"]:
                    self.assertEqual(stat.S_IMODE(folder.stat().st_mode), 0o700)
                for file in [
                    root / "restored" / "people.sqlite",
                    root / "restored" / "files" / "private",
                ]:
                    self.assertEqual(stat.S_IMODE(file.stat().st_mode), 0o600)
        finally:
            os.umask(old)

    def test_corruption_and_path_traversal_rejected_without_writing_destination(self):
        with tempfile.TemporaryDirectory() as t:
            root = pathlib.Path(t)
            src = root / "source"
            src.mkdir()
            db = sqlite3.connect(src / "people.sqlite")
            db.execute("CREATE TABLE state (value TEXT)")
            db.commit()
            db.close()
            (src / "files").mkdir()
            (src / "files" / "f").write_bytes(b"original")
            good = root / "good.zip"
            backup.create(src, good)
            bad = root / "bad.zip"
            with zipfile.ZipFile(good) as z, zipfile.ZipFile(bad, "w") as w:
                for name in z.namelist():
                    w.writestr(name, b"tampered" if name == "files/f" else z.read(name))
            with self.assertRaises(ValueError):
                backup.restore(bad, root / "badrestore")
            self.assertFalse((root / "badrestore").exists())
            with zipfile.ZipFile(root / "traversal.zip", "w") as w:
                w.writestr("../escape", b"bad")
                w.writestr("manifest.json", "{}")
            with self.assertRaises(ValueError):
                backup.restore(root / "traversal.zip", root / "escape")
