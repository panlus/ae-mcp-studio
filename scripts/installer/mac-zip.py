"""Produce a Finder-compatible archive on Windows with Unix executable bits."""
import plistlib
from pathlib import Path
import stat
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

source, target = map(Path, sys.argv[1:])
app = "AE MCP Studio.app/Contents/"
launch = app + "MacOS/studio"
node = app + "Resources/studio/runtime/node"
with ZipFile(target, "x") as archive:
    for file in sorted(source.rglob("*")):
        name = file.relative_to(source).as_posix()
        if file.is_symlink():
            raise ValueError(name)
        directory = file.is_dir()
        info = ZipInfo(name + ("/" if directory else ""), (2026, 1, 1, 0, 0, 0))
        info.create_system = 3
        mode = 0o755 if directory or name in (launch, node) else 0o644
        info.external_attr = ((stat.S_IFDIR if directory else stat.S_IFREG) | mode) << 16
        if directory:
            info.external_attr |= 0x10
        archive.writestr(info, b"" if directory else file.read_bytes(), compress_type=ZIP_DEFLATED)
with ZipFile(target) as archive:
    assert archive.testzip() is None
    for name in (launch, node):
        assert (archive.getinfo(name).external_attr >> 16) == 0o100755
    assert plistlib.loads(archive.read(app + "Info.plist"))["CFBundleExecutable"] == "studio"
    assert archive.read(launch).startswith(b"#!/bin/sh\n")
