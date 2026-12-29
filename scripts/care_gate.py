#!/usr/bin/env python3
"""care_gate.py: which exact version of a site this is, and the digest of a care record (Bedrock update check, spec 3.2 and 3.4).

  care_gate.py source-id [<repo>] [--head | --ref <commit>]    the source id of the tracked files
  care_gate.py digest <record.json>                            the digest the record should carry; exit 1 when its own differs
  care_gate.py verify [--root <repo>] [--record <file>]        exit 0 only when the check passed for exactly these files
                                                               (the last commit); else exit 3 with why
  care_gate.py stamp [--root <repo>] --out <built folder>      write build.json, so anyone can read which version is live

One file, Python standard library only, so a site repo can carry a copy of it.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT_MD = re.compile(rb"^[^/]+\.md$")

# The needs a record may leave as they are (kinds.json may_keep and keep_as; a test holds the two together).
KEEPABLE = ("title", "description", "share-text", "share-image", "internal-link", "image-alt")
NOTHING_NEEDED = ("words_only", "no_page_changed", "no_change")

# Every check a passed record must name (task d4441ba0): a check that was skipped quietly must never read as a pass.
# A test holds these to what care.py records.
CHECKS = ("accessibility", "text-over-image", "image-fit", "lighthouse", "seo", "images", "promises", "headlines",
          "brand", "cached")
LAUNCH_CHECKS = ("image-fit", "lighthouse", "seo", "images")      # a launch has no live version to compare with


def checks_missing(record) -> list:
    """The required checks the record does not name."""
    launch = any(isinstance(k, dict) and k.get("kind") == "launch" for k in record.get("kinds") or [])
    ran = {c.get("name") for c in record.get("checks") or [] if isinstance(c, dict)}
    return [name for name in (LAUNCH_CHECKS if launch else CHECKS) if name not in ran]

# Private pages a site may leave out of its version, named in the care block as `leave_out` (spec 15). No other path is
# accepted, so the setting can never let a public page past the check.
MAY_LEAVE_OUT = ("reports/", ".report-registry.json")


class SettingRefused(ValueError):
    """The care block names something this check does not allow."""


def left_out(repo, ref=None) -> tuple:
    """What the care block of that same version (a commit, else the index) leaves out."""
    got = _git(repo, "show", "%s:./wright.config.json" % (ref or ""))
    if got.returncode:
        return ()
    try:
        care = json.loads(got.stdout).get("care")
        named = care.get("leave_out") if isinstance(care, dict) else None
    except (ValueError, AttributeError):
        return ()       # not readable: nothing is left out
    if named is None:
        return ()
    if not isinstance(named, list) or any(n not in MAY_LEAVE_OUT for n in named):
        raise SettingRefused("care.leave_out in wright.config.json may name only %s; it says %s" %
                             (" and ".join(MAY_LEAVE_OUT), json.dumps(named)))
    return tuple(named)


def is_left_out(path: str, names) -> bool:
    return any(path.startswith(n) if n.endswith("/") else path == n for n in names)


def source_id(repo, ref=None) -> str:
    """SHA-256 over the repo's files (the index, or a commit), leaving out .wright/, the root *.md files and left_out()."""
    private = left_out(repo, ref)
    args = ["ls-tree", "-r", "-z", ref] if ref else ["ls-files", "-s", "-z"]
    raw = subprocess.run(["git", "-C", str(repo)] + args, check=True, capture_output=True).stdout
    rows = []
    for row in raw.split(b"\0"):
        if not row:
            continue
        meta, path = row.split(b"\t", 1)
        cols = meta.split(b" ")
        rows.append((path, cols[0], cols[2] if ref else cols[1]))
    h = hashlib.sha256()
    for path, mode, sha in sorted(rows):
        if path.startswith(b".wright/") or ROOT_MD.match(path) or is_left_out(os.fsdecode(path), private):
            continue
        h.update(mode + b" " + sha + b" " + path + b"\n")
    return h.hexdigest()


def digest(record: dict) -> str:
    body = {k: v for k, v in record.items() if k != "digest"}
    text = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def _git(root, *args):
    return subprocess.run(["git", "-C", str(root)] + list(args), capture_output=True, text=True)


def state_file(root) -> Path:
    """Where care.py leaves the last failed check for this checkout."""
    name = Path(_git(root, "rev-parse", "--show-toplevel").stdout.strip()).name
    base = Path(os.environ.get("CARE_STATE_DIR") or Path.home() / ".local" / "state" / "wright" / "care")
    return base / name / "last.json"


def record_problem(record, source):
    """None when the record really says these files passed, else what is wrong with it (spec 3.4).
    The verdict is worked out again from the evidence; no verdict field is trusted on its own."""
    if not isinstance(record, dict) or record.get("digest") != digest(record):
        return "its digest does not match: it was typed or edited"
    if record.get("source") != source:
        return "it is for a different version of the files"
    outcome = record.get("outcome")
    if outcome == "rollback":       # written by go_live.py --rollback: a version that was live before
        return None
    if outcome not in ("passed", "no_change"):
        return "its outcome is not a pass"
    if record.get("added"):
        return "it lists failures the update added"
    if outcome == "passed" and not record.get("scores"):
        return "it has no scores"
    if outcome == "passed":
        absent = checks_missing(record)
        if absent:
            return "it does not show that these checks ran: %s" % ", ".join(absent)
        if not record.get("machine"):
            return "it does not say which machine ran the check"
    needs = record.get("needs") or []
    if not needs and record.get("nothing_needed") not in NOTHING_NEEDED:
        return "it lists no changes and no reason why none were needed"
    for need in needs:
        if need.get("answer") == "kept" and (need.get("need") not in KEEPABLE or not need.get("why")):
            return "%s was left as it was, which this check does not allow" % need.get("id")
    return None


def verify(root=".", record=None):
    """(None, message) when the check passed for the files of the last commit; else (code, message), where
    code is no_check, failed_check, old_check, bad_record or bad_setting."""
    try:
        source = source_id(root, "HEAD")
    except SettingRefused as e:
        return "bad_setting", "%s." % e
    run = "Run care.py check in the site's repo, then commit."
    try:
        failed = json.loads(state_file(root).read_text(encoding="utf-8")).get("source") == source
    except (OSError, ValueError, AttributeError):
        failed = False
    if failed:
        return "failed_check", "the last check of this version failed. Fix what it named and run care.py check again."
    name = ".wright/care/%s.json" % source[:16]
    if record:
        try:
            text = Path(record).read_text(encoding="utf-8")
        except OSError:
            return "no_check", "there is no record at %s. %s" % (record, run)
    else:       # the committed copy, so this machine and GitHub read the same thing
        got = _git(root, "show", "HEAD:./" + name)
        if got.returncode:
            held = _git(root, "ls-tree", "--name-only", "HEAD", "--", ".wright/care/").stdout.split()
            if any(f.endswith(".json") and not Path(f).name.startswith("plan-") for f in held):
                return "old_check", "the checks on record are for other versions of this site, none for these files. " + run
            return "no_check", "this version has no check. " + run
        text = got.stdout
    try:
        data = json.loads(text)
    except ValueError:
        return "bad_record", "%s is not readable. %s" % (name, run)
    if record and isinstance(data, dict) and data.get("source") != source:
        return "old_check", "that record is for another version of the files. " + run
    problem = record_problem(data, source)
    if problem:
        return "bad_record", "%s is refused: %s. %s" % (name, problem, run)
    return None, "check passed for this version (record %s)" % source[:16]


def stamp(root, out) -> Path:
    """Write <out>/build.json: which version this build is (spec 3.6)."""
    folder = Path(out) if Path(out).is_absolute() else Path(root) / out
    commit = _git(root, "rev-parse", "HEAD").stdout.strip()
    at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    path = folder / "build.json"
    path.write_text(json.dumps({"schema": 1, "tool": "wright-care", "source": source_id(root, "HEAD"),
                                "commit": commit, "at": at}, separators=(",", ":")) + "\n", encoding="utf-8")
    return path


def _option(args, name, default=None):
    if name in args:
        i = args.index(name)
        if i + 1 < len(args):
            return args[i + 1]
    return default


def main(argv) -> int:
    if argv and argv[0] == "source-id":
        rest = argv[1:]
        ref = None
        if "--ref" in rest:
            i = rest.index("--ref")
            ref, rest = rest[i + 1], rest[:i] + rest[i + 2:]
        if "--head" in rest:
            ref, rest = "HEAD", [a for a in rest if a != "--head"]
        print(source_id(rest[0] if rest else ".", ref))
        return 0
    if len(argv) == 2 and argv[0] == "digest":
        with open(argv[1], encoding="utf-8") as fh:
            record = json.load(fh)
        print(digest(record))
        return 0 if record.get("digest") == digest(record) else 1
    if argv and argv[0] == "verify":
        code, message = verify(_option(argv, "--root", "."), _option(argv, "--record"))
        if code:
            print("refused (%s): %s" % (code, message), file=sys.stderr)
            return 3
        print(message)
        return 0
    if argv and argv[0] == "stamp" and _option(argv, "--out"):
        print("stamped %s" % stamp(_option(argv, "--root", "."), _option(argv, "--out")))
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
