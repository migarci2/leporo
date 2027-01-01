"""Exercise the installed reader from a separate, data-only course checkout."""

from contextlib import closing
from http.client import HTTPConnection
import json
from pathlib import Path
import select
import signal
import subprocess
import tempfile
import unittest
from urllib.parse import urlsplit
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "leporo"
COURSE = "linear-regression"


class ReaderCLI(unittest.TestCase):
    def setUp(self):
        area = tempfile.TemporaryDirectory()
        self.addCleanup(area.cleanup)
        self.course = Path(area.name) / "course"
        self.output = Path(area.name) / "static site"
        subprocess.run([CLI, "course", "export", COURSE, self.course], cwd=ROOT,
                       check=True, stdout=subprocess.PIPE, timeout=10)
        # A checkout can contain both private files and its own copy of the app.
        for name in (".git/config", "notes.txt", "examples/other.json", "examples/check.py",
                     "app.html", "lesson.html", "web.html", "site/app.js", "site/library.js",
                     "site/leporo-chrome.zip", "site/extra.js"):
            path = self.course / name
            path.parent.mkdir(exist_ok=True)
            path.write_text("course-local file")

    def test_build_uses_installed_app_and_only_course_data(self):
        source = self.course / "examples/projection.json"
        edited = json.loads(source.read_text())
        edited["title"] = "Projection in my course"
        source.write_text(json.dumps(edited))
        subprocess.run([CLI, "build", self.output], cwd=self.course,
                       check=True, stdout=subprocess.PIPE, timeout=10)
        for name in ("app.html", "manifesto.html", "web.html", "site/app.js", "site/graph.css",
                     "site/web.css", "site/web.js", "site/leporo-chrome.zip",
                     "site/courses.js", "site/style.css", "site/app.css", "brand/tokens.css",
                     "brand/fonts/dm-sans.woff2", "brand/fonts/jersey-10.woff2", "brand/favicon.svg",
                     "brand/favicon-16.png", "brand/favicon-32.png", "brand/leporo.svg", "brand/wordmark.svg",
                     "brand/art/mathematics.svg", "brand/art/meadow.svg", "site/hare.js"):
            self.assertEqual((self.output / name).read_bytes(), (ROOT / name).read_bytes(), name)
        with ZipFile(self.output / "site/leporo-chrome.zip") as extension:
            self.assertIsNone(extension.testzip())
            manifest = json.loads(extension.read("manifest.json"))
            self.assertEqual(manifest["manifest_version"], 3)
            self.assertEqual(set(manifest["permissions"]), {"activeTab", "scripting", "sidePanel", "storage"})
            self.assertNotIn("host_permissions", manifest)
            self.assertNotIn("content_scripts", manifest)
            for path in (*manifest["icons"].values(), "brand/leporo.svg", "brand/hare.svg"):
                self.assertEqual(extension.read(path), (self.output / path).read_bytes(), path)
            for path in (manifest["side_panel"]["default_path"], manifest["background"]["service_worker"],
                         "panel.js", "panel.css", "LICENSE", "NOTICE.md",
                         "preact-LICENSE.txt", "brand/fonts/jersey-10-OFL.txt", "brand/fonts/dm-sans-OFL.txt"):
                self.assertIn(path, extension.namelist())
        self.assertIn('data-portable', (self.output / "community.html").read_text())
        self.assertNotIn('?lesson=projection', (self.output / "index.html").read_text())
        for name in (".git", "notes.txt", "examples/other.json", "examples/check.py", "site/extra.js"):
            self.assertFalse((self.output / name).exists(), name)

        script = (self.output / "site/library.js").read_text()
        library = json.loads(script.removeprefix("const LEPORO_LIBRARY = ").rstrip(";\n"))
        self.assertEqual(set(library["courses"]), {COURSE})
        self.assertEqual(set(library["lessons"]), {"projection", "least-squares", "explain-fit"})
        self.assertEqual(library["lessons"]["projection"]["title"], edited["title"])
        page = (self.output / "lesson.html").read_text()
        data = page.split('<script type="application/json" id="content">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(data), {
            key: json.loads((self.course / "examples" / f"{key}.json").read_text())
            for key in library["lessons"]
        })

    def test_build_preserves_existing_directory(self):
        self.output.mkdir()
        original = self.output / "app.html"
        original.write_text("keep this")
        result = subprocess.run([CLI, "build", self.output], cwd=self.course, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(list(self.output.iterdir()), [original])
        self.assertEqual(original.read_text(), "keep this")

    def test_serve_course_on_loopback(self):
        command = [CLI, "serve", "--port", "0", "--course", COURSE, "--json"]
        with subprocess.Popen(command, cwd=self.course, stdout=subprocess.PIPE, text=True) as server:
            try:
                self.assertTrue(select.select([server.stdout], [], [], 10)[0], "Reader did not start")
                url = urlsplit(json.loads(server.stdout.readline())["url"])
                self.assertEqual(url.hostname, "127.0.0.1")
                self.assertGreater(url.port, 0)

                def get(path, status, **headers):
                    with closing(HTTPConnection("127.0.0.1", url.port, timeout=3)) as client:
                        client.request("GET", path, headers=headers)
                        response = client.getresponse()
                        self.assertEqual(response.status, status, path)
                        return response.headers, response.read()

                headers, _ = get("/", 302)
                self.assertEqual(headers["Location"], "/app.html?course=" + COURSE)
                headers, page = get(headers["Location"], 200)
                self.assertEqual(headers["Cache-Control"], "no-store")
                self.assertEqual(page, (ROOT / "app.html").read_bytes())
                for path in ("/cli/server.py", "/examples/check.py", "/examples/catalog.json", "/.git/config",
                             "/notes.txt", "/site/extra.js", "/site/", "/examples/", "/brand/"):
                    get(path, 404)
                get("/app.html", 403, Host="other.invalid")
            finally:
                server.send_signal(signal.SIGINT)
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()
                    server.wait()
                    raise
        self.assertEqual(server.returncode, 0)
