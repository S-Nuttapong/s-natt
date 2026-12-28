"""Manual refresh of the public board. No private database or employer crawler."""
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlsplit
from tempfile import TemporaryDirectory
import json
import re
import sys


class Excerpts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lines = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "a", "iframe"):
            self.skip += 1
        if tag in ("li", "p", "br", "div", "h2", "h3"):
            self.lines.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "a", "iframe"):
            self.skip = max(0, self.skip - 1)
        if tag in ("li", "p", "div"):
            self.lines.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.lines.append(data)


unsafe = re.compile(
    r"@|https?:|www\.|[a-z0-9-]+\.(?:com|net|org|io|dev|edu|gov)\b|"
    r"\d(?:[\s().+-]*\d){6}|[<>{}\\\x00-\x1f\u202a-\u202e]|[$€£]|"
    r"contact|recruiter|reach out|e-?mail|phone|whatsapp|telegram|linkedin|referral|"
    r"token|password|send your|my name|privacy|apply (?:to|at|now)|salary|compensation|"
    r"[a-z0-9_]{32,}", re.I)
signal = re.compile(r"\b(experience|proficien\w*|years?|understanding|familiarity|ability|knowledge|skills?|expertise|degree|comfortable|background|fluent|strong|demonstrat\w*|hands-on|track record|must have|build|manage|lead|develop|design|maintain|collaborate|create|support)\b", re.I)


def requirements(raw):
    parser = Excerpts()
    parser.feed(raw)
    lines = []
    for part in re.split(r"[\n•]|(?<=[.!?;])\s+", "".join(parser.lines)):
        line = " ".join(part.strip(" *-#\t\r").split())
        if 18 <= len(line) <= 240 and not unsafe.search(line) and signal.search(line):
            if line not in lines:
                lines.append(line)
    return lines[:6]


def eligible(rows, now):
    skipped = Counter()
    jobs = []
    seen = set()
    for row in sorted(rows, key=lambda r: r["date"], reverse=True):
        posted = datetime.fromisoformat(row["date"]).astimezone(timezone.utc)
        url = urlsplit(row["url"])
        title, company, city = (str(row.get(key) or "").strip() for key in ("position","company","location"))
        if not 0 <= (now - posted).days < 14 or row.get("closed") or row.get("expired"):
            skipped["expired or out of date"] += 1
            continue
        if (url.scheme != "https" or url.netloc.lower() != "remoteok.com" or url.query or url.fragment
                or not re.fullmatch(r"/remote-jobs/[\w-]+-\d+", url.path, re.ASCII)):
            skipped["unknown URL"] += 1
            continue
        if not title or not company or any(unsafe.search(v) or len(v)>120 for v in (title,company,city)):
            skipped["unusable public fields"] += 1
            continue
        # Keep titles intact or omit the entire posting if it conflicts with the site's copy policy.
        if re.search(r"\b(senior|staff|lead|product|frontend|front-end|software) (software )?(engineer|developer)\b",title,re.I):
            skipped["portfolio copy policy"] += 1
            continue
        raw = row.get("description") or ""
        if re.search(r"applications (?:have )?closed|no longer accepting|position (?:is |has been )?filled|job has expired",raw,re.I):
            skipped["closed"] += 1
            continue
        lines = requirements(raw)
        if not lines:
            skipped["no suitable requirement excerpts"] += 1
            continue
        key = tuple(re.sub(r"\W+", "", field.casefold()) for field in (company,title,city))
        if key in seen or url.path in seen:
            skipped["duplicate"] += 1
            continue
        seen.update((key, url.path))
        jobs.append(dict(title=title, company=company, city=city, date=posted.date().isoformat(),
                         url="https://remoteok.com"+url.path, requirements=lines, source="Remote OK"))
    return jobs, skipped


def refresh():
    with urlopen(Request("https://remoteok.com/api", headers={"User-Agent":"Grindhouse job board (+https://grind-house-298.netlify.app/)"}), timeout=40) as response:
        feed = json.load(response)
    terms = feed.pop(0)["legal"]
    if terms != ('API Terms of Service: Please link back (with follow, and without nofollow!) to the URL on Remote OK and mention Remote OK as a source, so we get traffic back from your site. If you do not we\'ll have to suspend API access.\n\nPlease don\'t use the Remote OK logo without written permission as it\'s a registered trademark, please DO use our name Remote OK though.'):
        sys.exit("Terms changed; review before refreshing.")
    now = datetime.now(timezone.utc)
    jobs, skipped = eligible(feed, now)
    if not jobs:
        sys.exit("No eligible listings. Do not publish an empty or stale refresh.")
    parent = Path(__file__).resolve().parent / "public"
    with TemporaryDirectory(dir=parent.parent) as temp:
        stage = Path(temp) / "jobs"
        stage.mkdir()
        def save(name, obj):
            (stage / (name + ".json")).write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")
        size = 16
        for i in range(0,len(jobs),size):
            save(str(i // size), jobs[i:i+size])
        save("index", dict(total=len(jobs),pageSize=size,latest=jobs[0]["date"],refreshed=now.date().isoformat(),source="Remote OK"))
        old = parent / "jobs"
        if old.exists():
            if not all(re.fullmatch(r"(index|\d+)\.json", f.name) for f in old.iterdir()):
                sys.exit("Unexpected feed files. Review before replacing.")
            old.rename(Path(temp)/"previous")
        try:
            stage.rename(old)
        except Exception:
            if (Path(temp)/"previous").exists():
                (Path(temp)/"previous").rename(old)
            raise
    print(len(feed), "returned;", len(jobs), "eligible;", dict(skipped), "newest", jobs[0]["date"])


if __name__ == "__main__":
    refresh()
