"""Offline demo backup/restore. Stop the application first; restore into a NEW directory."""

import argparse, hashlib, json, pathlib, shutil, sqlite3, tempfile, zipfile, os

MAX_TOTAL = 1024 * 1024 * 1024


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def create(source, archive):
    source = pathlib.Path(source).resolve()
    archive = pathlib.Path(archive).resolve()
    if archive.exists():
        raise ValueError("Backup destination exists")
    if source == archive or source in archive.parents:
        raise ValueError("Backup must be outside data directory")
    if not (source / "people.sqlite").is_file():
        raise ValueError("people.sqlite not found")
    with tempfile.TemporaryDirectory(prefix="people-backup-") as tmp:
        stage = pathlib.Path(tmp)
        connection = sqlite3.connect(
            (source / "people.sqlite").as_uri() + "?mode=ro", uri=True
        )
        target = sqlite3.connect(stage / "people.sqlite")
        try:
            connection.backup(target)
            assert target.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        finally:
            target.close()
            connection.close()
        files = source / "files"
        if files.exists():
            for file in files.rglob("*"):
                if file.is_symlink():
                    raise ValueError("Symbolic links are not allowed in storage")
            shutil.copytree(files, stage / "files")
        else:
            (stage / "files").mkdir()
        entries = {
            p.relative_to(stage).as_posix(): {
                "size": p.stat().st_size,
                "sha256": digest(p),
            }
            for p in sorted(stage.rglob("*"))
            if p.is_file()
        }
        manifest = {"format": "people-offline-backup-1", "files": entries}
        if sum(v["size"] for v in entries.values()) > MAX_TOTAL:
            raise ValueError("Demo backup exceeds 1 GiB")
        (stage / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
        )
        archive.parent.mkdir(parents=True, exist_ok=True)
        temp = archive.with_name(archive.name + ".partial")
        try:
            fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as archive_file, zipfile.ZipFile(
                archive_file, "w", zipfile.ZIP_DEFLATED
            ) as z:
                for p in sorted(stage.rglob("*")):
                    if p.is_file():
                        z.write(p, p.relative_to(stage).as_posix())
            os.replace(temp, archive)
        finally:
            if temp.exists():
                temp.unlink()
    return {"files": len(entries), "bytes": archive.stat().st_size}


def restore(archive, destination):
    archive = pathlib.Path(archive)
    destination = pathlib.Path(destination).resolve()
    if destination.exists():
        raise ValueError("Restore destination must not exist")
    with zipfile.ZipFile(archive) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        if len(set(names)) != len(names) or sum(i.file_size for i in infos) > MAX_TOTAL:
            raise ValueError("Invalid or oversized archive")
        for name in names:
            p = pathlib.PurePosixPath(name)
            if (
                p.is_absolute()
                or ".." in p.parts
                or "\\" in name
                or name.endswith("/")
                or (
                    name not in {"manifest.json", "people.sqlite"}
                    and not name.startswith("files/")
                )
            ):
                raise ValueError("Unsafe archive entry")
        if "manifest.json" not in names or "people.sqlite" not in names:
            raise ValueError("Missing backup manifest/database")
        try:
            m = json.loads(z.read("manifest.json"))
        except (ValueError, KeyError):
            raise ValueError("Invalid manifest") from None
        entries = m.get("files", {})
        if m.get("format") != "people-offline-backup-1" or set(names) != (
            set(entries) | {"manifest.json"}
        ):
            raise ValueError("Archive differs from manifest")
        # Verify all bytes before creating the destination.
        for name, expected in entries.items():
            raw = z.read(name)
            if len(raw) != expected.get("size") or hashlib.sha256(
                raw
            ).hexdigest() != expected.get("sha256"):
                raise ValueError("Backup hash mismatch")
        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(
            prefix="people-restore-", dir=destination.parent
        ) as tmp:
            stage = pathlib.Path(tmp) / "data"
            stage.mkdir(mode=0o700)
            for name in entries:
                p = stage / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(z.read(name))
                p.chmod(0o600)
            (stage / "files").mkdir(exist_ok=True)
            db = sqlite3.connect(stage / "people.sqlite")
            try:
                if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise ValueError("Database integrity failed")
            finally:
                db.close()
            for folder in [stage, *[x for x in stage.rglob("*") if x.is_dir()]]:
                folder.chmod(0o700)
            stage.rename(destination)
    return {"files": len(entries)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="operation", required=True)
    c = sub.add_parser("create")
    c.add_argument("--data-dir", required=True)
    c.add_argument("--output", required=True)
    c.add_argument(
        "--offline",
        action="store_true",
        required=True,
        help="Acknowledge that the application is stopped",
    )
    r = sub.add_parser("restore")
    r.add_argument("--archive", required=True)
    r.add_argument("--destination", required=True)
    args = parser.parse_args()
    try:
        print(
            json.dumps(
                create(args.data_dir, args.output)
                if args.operation == "create"
                else restore(args.archive, args.destination)
            )
        )
    except (ValueError, OSError, sqlite3.Error, zipfile.BadZipFile) as e:
        parser.exit(1, str(e) + "\n")
