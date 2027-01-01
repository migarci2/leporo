"""Assemble the unpacked extension and a reproducible ZIP with the manifest at its root."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo

output = Path("dist/chrome")
for folder, names in [
    ("extension", "manifest.json worker.js panel.html panel.css"),
    ("brand", "tokens.css leporo.svg hare.svg favicon-16.png favicon-32.png app-icon-192.png"),
    ("brand/fonts", "dm-sans.woff2 dm-sans-OFL.txt jersey-10.woff2 jersey-10-OFL.txt"),
    ("site", "preact-LICENSE.txt"),
    (".", "LICENSE NOTICE.md"),
]:
    dest = output / (folder if folder.startswith("brand") else "")
    dest.mkdir(exist_ok=True, parents=True)
    for name in names.split():
        (dest / name).write_bytes((Path(folder) / name).read_bytes())

with ZipFile("dist/site/leporo-chrome.zip", "w") as archive:
    for path in sorted(output.rglob("*")):
        if path.is_file():
            entry = ZipInfo(path.relative_to(output).as_posix())
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes())
