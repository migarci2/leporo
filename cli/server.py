"""Render validated course data with the installed reader, never code from a course."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import tempfile
import webbrowser

from examples import check
from .repository import _call, github_repo

PAGES = ("index", "app", "lesson", "community", "identity", "manifesto", "web")
# Keep local study files, credentials, work in progress and the Git checkout out of the web root.
ASSETS = {
    "brand": ("tokens.css favicon.svg favicon-16.png favicon-32.png app-icon-192.png "
              "wordmark.svg leporo.svg hare.svg hare-16.svg share.png community.png"),
    "brand/fonts": "dm-sans.woff2 jersey-10.woff2 dm-sans-OFL.txt jersey-10-OFL.txt",
    "brand/art": "languages.svg mathematics.svg code.svg hares.svg meadow.svg",
    "site": ("style.css method.css community.css manifesto.css app.css setup.js hare.js burrow.js atlas.js "
             "method.js knowledge.js community.js manifesto.js web.js web.css graph.css "
             "mark-github.svg printer.svg "
             "octicons-LICENSE.txt preact-LICENSE.txt micropython-LICENSE.txt"),
    "site/agents": "antigravity.svg codex.svg cursor.svg opencode.svg NOTICE.md",
    ".": "NOTICE.md LICENSE",
    "examples": "LICENSE.md",
}


def add_parser(subparsers):
    build = subparsers.add_parser("build", help="build a static site in a new directory")
    build.add_argument("directory", type=Path)
    serve = subparsers.add_parser("serve", help="open a private reader on this computer")
    serve.add_argument("--course", metavar="ID", help="open the selected course first")
    serve.add_argument("--port", type=int, default=4317)
    serve.add_argument("--open", action="store_true", help="open in your browser")
    serve.add_argument("--gemini", action="store_true",
                       help="extract articles, check answers and use voice with GEMINI_API_KEY")
    serve.add_argument("--antigravity", action="store_true",
                       help="use the local agy command for articles and answers, keeping --gemini for voice")


def copy_assets(directory):
    for folder, files in ASSETS.items():
        dest = directory / folder
        dest.mkdir(exist_ok=True, parents=True)
        for file in files.split():
            src = check.ROOT / folder / file
            if src.resolve() != src or not src.is_file():
                raise ValueError(f"Missing application asset: {folder}/{file}")
            shutil.copyfile(src, dest / file)


def render(directory, library, root):
    copy_assets(directory)
    for name in [*(page + ".html" for page in PAGES), "site/app.js", "site/courses.js", "site/leporo-chrome.zip"]:
        src = check.ROOT / name
        if src.resolve() != src or not src.is_file():
            raise ValueError(f"Missing application page: {name}")
        shutil.copyfile(src, directory / name)
    # A standalone course must never direct its changes to Leporo's own GitHub repository.
    official = root == check.ROOT
    if not official and (root / ".git").exists() and shutil.which("git"):
        url = _call(root, "git", "config", "--local", "--get", "remote.origin.url", allow=(1, 128))
        official = github_repo(url) == "migarci2/leporo"
    if not official:
        page = directory / "community.html"
        html = page.read_text(encoding="utf-8").replace('<main class="community">', '<main class="community" data-portable>')
        check.replace(page, html)
        home = directory / "index.html"
        html = home.read_text(encoding="utf-8").replace("lesson.html?lesson=projection&amp;from=home", "lesson.html")
        check.replace(home, html)
        if "linear-regression" not in library["courses"] or "projection" not in library["lessons"]:
            article = directory / "web.html"
            example = "lesson.html?lesson=projection&amp;from=app/linear-regression"
            check.replace(article, article.read_text(encoding="utf-8").replace(
                example, "https://migarci2.github.io/leporo/lesson.html?lesson=projection"))
    check.sync(library, directory, write=True)


class Reader(SimpleHTTPRequestHandler):
    def __init__(self, *args, start, **kwargs):
        self.start = start
        super().__init__(*args, **kwargs)

    def setup(self):
        if getattr(self.server, "antigravity", False):
            self.timeout = 5
        super().setup()

    def local_host(self):
        port = self.server.server_port
        host = self.headers.get("Host")
        return host in {f"127.0.0.1:{port}", f"localhost:{port}"} and self.headers.get_all("Host") == [host]

    def send_head(self):
        if not self.local_host():
            self.send_error(403)
        elif self.path == "/api/tutor":
            from . import gemini
            gemini.reply(self, 200, gemini.tutor(self.server))
        elif self.path.split("?", 1)[0] == "/":
            self.send_response(302)
            self.send_header("Location", self.start)
            self.end_headers()
        else:
            return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def do_POST(self):
        from . import gemini
        gemini.handle_post(self)

    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, *_):
        pass


def run(args, root, library):
    if args.command == "build":
        dest = args.directory.absolute()
        if os.path.lexists(dest):
            raise ValueError("Choose a new directory for the static site.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
            site = Path(temp) / "site"
            render(site, library, root)
            if os.path.lexists(dest):
                raise ValueError("The output directory already exists.")
            site.rename(dest)
        return {"path": str(dest)} if args.json else f"Built {dest}"

    if not 0 <= args.port <= 65535:
        raise ValueError("Choose a port between 0 and 65535.")
    if args.antigravity and not shutil.which("agy"):
        raise ValueError("Install the Antigravity CLI (agy) or start the reader without --antigravity.")
    course = args.course
    if not course and (root / ".git").exists() and shutil.which("git"):
        course = _call(root, "git", "config", "--local", "--get", "leporo.course", allow=(1,))
    if course and course not in library["courses"]:
        raise ValueError("Choose an existing course with --course.")
    start = "/app.html" + ("?course=" + course if course else "")
    with tempfile.TemporaryDirectory(prefix="leporo-") as directory:
        render(Path(directory), library, root)
        handler = partial(Reader, directory=directory, start=start)
        with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
            server.gemini = args.gemini
            server.antigravity = args.antigravity
            # Let active requests reap agy and remove their workspaces on Ctrl+C.
            server.daemon_threads = not args.antigravity
            url = f"http://127.0.0.1:{server.server_port}/"
            print(json.dumps({"url": url}) if args.json else f"Open {url} · Ctrl+C to stop", flush=True)
            if args.open:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    # The framework build and the local CLI share one list of distributable files.
    copy_assets(check.ROOT / "dist")
