#!/usr/bin/env bash
# The publishing half of daily-publish.sh: which stories go out, which are held back, and that nothing is pushed
# without a passed check. The update check is a stand-in here, the repos are throwaway and nothing leaves this machine.
#
#   Run:  bash scripts/test-publish-gate.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export NODE_PATH="$HERE/node_modules" CARE_STATE_DIR="$T/state" KNT_REPO_DIR="$T/repo" KNT_POSTS_DIR="$T/posts"
export CITADEL_BASE_URL="http://127.0.0.1:9" CONTENT_FEED_STATE="$T/feed" CONTENT_FEED_LOG="$T/feed/log"
PASS=0; FAIL=0
is() { if [ "$2" = "$3" ]; then echo "PASS: $1"; PASS=$((PASS+1)); else echo "FAIL: $1: expected [$3], got [$2]"; FAIL=$((FAIL+1)); fi; }

story() {   # story <slug> <compliance> <fact-citation> [related slug]
  mkdir -p "$T/posts/$1/review"
  {
    printf -- '---\ntitle: "Story %s"\nslug: "%s"\ndate: "2026-12-26"\nsummary: "S."\ntags:\n  - "regulation"\n' "$1" "$1"
    printf 'sources:\n  - title: "a"\n    url: "https://a.example"\n    publisher: "A"\nrelated_briefings:\n  - "old-one"\n'
    [ -n "${4:-}" ] && printf '  - "%s"\n' "$4"
    printf 'herald_version: "0.1.0"\n---\n\nBody with [an old link][old-one]%s.\n' "${4:+ and [a new link][$4]}"
  } > "$T/posts/$1/content.md"
  echo "{\"status\": \"$2\"}" > "$T/posts/$1/review/compliance.json"
  echo "{\"verdict\": \"$3\"}" > "$T/posts/$1/review/fact-citation.json"
}
fresh_repo() {
  rm -rf "$T/origin.git" "$T/repo" "$T/state"
  git init -q -b main "$T/repo"
  mkdir -p "$T/repo/content/briefings" "$T/repo/scripts"
  cp "$HERE/scripts/validate.js" "$HERE/scripts/settle-links.py" "$HERE/scripts/listing-pages.js" "$T/repo/scripts/"
  echo "# the gate file before" > "$T/repo/scripts/care_gate.py"
  [ -n "${LIST_SIZE:-}" ] && mkdir -p "$T/repo/src/regulation" &&
    printf -- '---\nlayout: layouts/beat.njk\npagination:\n  size: %s\n---\n' "$LIST_SIZE" > "$T/repo/src/regulation/index.njk"
  [ -n "${AD_AT:-}" ] && mkdir -p "$T/repo/_includes/layouts" &&
    sed "s/loop.index0 == [0-9]*/loop.index0 == $AD_AT/" "$HERE/_includes/layouts/beat.njk" > "$T/repo/_includes/layouts/beat.njk"
  printf -- '---\ntitle: "Old one"\nslug: "old-one"\ndate: "2026-12-01"\nsummary: "S."\ntags: ["regulation"]\nsources: []\nrelated_briefings: []\n---\n\nText.\n' > "$T/repo/content/briefings/2026-12-01-old-one.md"
  git -C "$T/repo" add -A
  git -C "$T/repo" -c user.name=t -c user.email=t@example.com commit -qm base
  git clone -q --bare "$T/repo" "$T/origin.git"
  git -C "$T/repo" remote add origin "$T/origin.git"
}
story one pass pass two
story two pass pass
story warned warn pass
story unread pass pass
echo "not json" > "$T/posts/unread/review/fact-citation.json"
fresh_repo

KNT_LIB_ONLY=1 source "$HERE/scripts/daily-publish.sh"
KNT_LIB_ONLY=1; set +e
LOG_FILE="$T/log"; log() { echo "$*" >> "$LOG_FILE"; }
WRIGHT="$T/wright"; mkdir -p "$WRIGHT/lib"; echo "" > "$WRIGHT/lib/headline_gate.py"
# The real care() first: plan and check run inside one turn of the machine's line for heavy steps; go_live does not.
mkdir -p "$WRIGHT/.venv/bin"; printf '#!/bin/sh\nexit 0\n' > "$WRIGHT/.venv/bin/python"; chmod +x "$WRIGHT/.venv/bin/python"
echo 'import sys; open(sys.argv[0] + ".calls", "a").write(sys.argv[-1] + "\n"); sys.exit(75)' > "$T/turns.py"
TURNS="$T/turns.py"
care care check; CHECK_RC=$?; care go_live push; LIVE_RC=$?
is "the check waits for a turn, and a turn that never came is not a pass" "$CHECK_RC|$LIVE_RC|$(cat "$T/turns.py.calls")" "75|0|check"
in_turn() { "$@"; }
npm() { :; }                      # no install and no build in these tests
ANSWERS="$T/answers"              # one line per check: its exit code, then the page it names
care() {
  local line; echo "$*" >> "$T/calls"
  case "$2" in
    plan) ls "$SITE_DIR/content/briefings" | grep -c 2026-12-26 >> "$T/in_site_at_plan"
      echo "# the gate file now" > "$SITE_DIR/scripts/care_gate.py";;   # as care.py plan does with an old copy
    keep) return 0;;
    check)
      line=$(head -1 "$ANSWERS"); sed -i 1d "$ANSWERS"
      mkdir -p "$T/state/$(basename "$SITE_DIR")"
      printf '{"failed": ["- %s  [title] too long"]}' "${line#* }" > "$T/state/$(basename "$SITE_DIR")/last.json"
      return "${line%% *}";;
    *)
      if [ -s "$T/race" ]; then rm -f "$T/race"; return 2; fi
      git -C "$SITE_DIR" push -q origin HEAD:main;;
  esac
}
run() {   # run <answers> <slugs...>; RESULT is "exit|slugs published|new briefings on main"
  fresh_repo; printf '%b\n' "$1" > "$ANSWERS"; shift; GOOD=("$@"); : > "$T/log"; : > "$T/calls"
  SITE_DIR=$(site_copy); publish_stories; local rc=$?
  RESULT="$rc|${GOOD[*]}|$(git -C "$T/origin.git" ls-tree --name-only main content/briefings/ | grep -c 2026-12-26)"
  LAST="$T/last"; rm -rf "$LAST"; cp -r "$SITE_DIR" "$LAST"; rm -rf "${SITE_DIR%/kratom-news-today}"
}

is "a reviewed story may go out" "$(story_problem one)" ""
is "a warning on compliance holds it" "$(story_problem warned)" "its compliance review is not a pass"
is "an unreadable review holds it" "$(story_problem unread)" "no readable fact-citation review"
is "a missing draft holds it" "$(story_problem nothing)" "no content.md in its post folder"

echo 'noise {"status":"success","slugs":["one","two"],"post_folders":["x"]}' > "$T/out"; touch -d '1 hour ago' "$T/then"
is "the agent's own list is used" "$(written_stories "$T/then" "$T/out" | xargs)" "one two"
echo 'cut off' > "$T/out"; rm "$T/posts/warned/review/fact-citation.json"
is "a cut-off run still finds its finished stories" "$(written_stories "$T/then" "$T/out" | xargs)" "one two unread"
touch -d '1 hour' "$T/later"
is "older stories are not picked up again" "$(written_stories "$T/later" "$T/out" | xargs)" ""
echo '{"status":"success","slugs":["../../etc"]}' > "$T/out"
is "a slug that is not a slug is ignored" "$(written_stories "$T/later" "$T/out" | xargs)" ""

run "0 -" one two
is "a passed check publishes both" "$RESULT" "0|one two|2"
is "links between the day's stories stay" "$(grep -c '\[a new link\]\[two\]' "$LAST/content/briefings/2026-12-26-one.md")" "1"
is "the gate file the plan brought is published with the stories" "$(git -C "$T/origin.git" show main:scripts/care_gate.py)" "# the gate file now"
is "the plan names each new page" "$(head -1 "$T/calls" | grep -o 'new-page /[a-z/]*' | xargs)" "new-page /briefings/one/ new-page /briefings/two/"

is "the ad photo is recorded as decorative on each story" "$(grep -c '^care keep .*image-alt:/briefings/' "$T/calls")" "2"
is "a day that adds no listing page names none" "$(grep -c '/page/' "$T/calls")" "0"
# A list of one story to a page: the two new stories each add a numbered page.
LIST_SIZE=1; run "0 -" one two; LIST_SIZE=""
is "the plan names each new listing page" "$(head -1 "$T/calls" | grep -o 'new-page /regulation/[a-z0-9/]*' | xargs)" "new-page /regulation/page/2/ new-page /regulation/page/3/"
is "the ad photo is recorded as decorative on each new listing page" "$(grep '^care keep' "$T/calls" | grep -o '/regulation/page/[0-9]/' | xargs)" "/regulation/page/2/ /regulation/page/3/"

# A page already on the site that gets the shop ad today (Dec 29 2026: page 42 of Regulation, nothing published).
LIST_SIZE=10; AD_AT=2; run "0 -" one two; AD_AT=1
is "the plan names the page that shows the shop ad for the first time" "$(head -1 "$T/calls" | grep -o -- '--pages /[a-z0-9/]*' | xargs)" "--pages /regulation/"
is "its ad photo and share image are answered" "$(grep '^care keep' "$T/calls" | grep -o '[a-z-]*:/regulation/' | xargs)" "image-alt:/regulation/ share-image:/regulation/"
run "0 -" one two; is "a story short of the ad names that page too" "$(head -1 "$T/calls" | grep -c -- '--pages')" "1"
AD_AT=0; run "0 -" one two; is "a page that had the ad already is not named" "$(head -1 "$T/calls" | grep -c -- '--pages')" "0"
AD_AT=3; run "0 -" one two; is "a page still too short for the ad is not named" "$(head -1 "$T/calls" | grep -c -- '--pages')" "0"
LIST_SIZE=""; AD_AT=""

cp "$T/posts/two/content.md" "$T/two.md"; echo '![](/assets/x.png)' >> "$T/posts/two/content.md"
run "0 -" one two
is "a story with an undescribed picture of its own gets no such pass" "$(grep '^care keep' "$T/calls" | grep -o '/briefings/[a-z]*/')" "/briefings/one/"
cp "$T/two.md" "$T/posts/two/content.md"

run "1 /briefings/two/\n0 -" one two
is "the story the check names is held back, the other goes out" "$RESULT" "0|one|1"
is "its link leaves the other story" "$(grep -c 'two' "$LAST/content/briefings/2026-12-26-one.md")" "0"
is "the old link stays" "$(grep -c '\[an old link\]\[old-one\]' "$LAST/content/briefings/2026-12-26-one.md")" "1"
is "it is kept in drafts/failed" "$(ls "$T/repo/drafts/failed" | sed 's/^[0-9-]*//')" "two.md"

run "1 /archive/" one two
is "a failure on no story of its own publishes nothing" "$RESULT" "1|one two|0"
run "1 /briefings/one/\n1 /briefings/two/" one two
is "every story failing publishes nothing" "$RESULT" "1||0"
run "2 -\n0 -" one
is "a check that could not run is run again" "$RESULT" "0|one|1"
run "2 -\n2 -\n2 -\n2 -\n0 -" one
is "it gives up after its rounds" "$RESULT" "1|one|0"
echo 1 > "$T/race"; run "0 -\n0 -" one
is "a push that lost a race takes a new round" "$RESULT" "0|one|1"

sed -i 's/^title: .*/title: "Story two has a title that goes on and on and on, far over the eighty characters allowed"/' "$T/posts/two/content.md"
run "0 -" one two
is "a story npm run validate refuses is held back" "$RESULT" "0|one|1"
# The held story would have started a listing page (page 3 of a list of one): the plan must not name it.
LIST_SIZE=1; : > "$T/in_site_at_plan"; run "0 -" one two; LIST_SIZE=""
is "the plan leaves out the held story's page and the listing page it would have started" \
  "$(grep '^care plan' "$T/calls" | grep -o -- '--new-page /[a-z0-9/]*' | awk '{print $2}' | xargs)" "/briefings/one/ /regulation/page/2/"
is "nothing is kept for the held story or its listing page" "$(grep '^care keep' "$T/calls" | grep -cE '/briefings/two/|/page/3/')" "0"
is "the plan is still made before the stories are in the site" "$(xargs < "$T/in_site_at_plan")" "0"
is "the gate file the plan brought still goes out" "$(git -C "$T/origin.git" show main:scripts/care_gate.py)" "# the gate file now"
cp "$T/two.md" "$T/posts/two/content.md"; sed -i 's/^tags:$/tags: [/' "$T/posts/two/content.md"
run "0 -" one two
is "a story whose frontmatter cannot be read does not stop the others" "$RESULT" "0|one|1"
cp "$T/two.md" "$T/posts/two/content.md"

# The pull that starts the run: a newer version of the script takes over, once.
script_on_main() {   # script_on_main <its one line>: put it on origin's main from another clone
  rm -rf "$T/other"; git clone -q "$T/origin.git" "$T/other"; mkdir -p "$T/other/scripts"
  echo "$1" > "$T/other/scripts/daily-publish.sh"; git -C "$T/other" add -A
  git -C "$T/other" -c user.name=t -c user.email=t@example.com commit -qm script; git -C "$T/other" push -q origin HEAD:main
}
pulled() { (pull_latest; echo "went on, exit $?"); }
unset KNT_RESTARTED
fresh_repo; script_on_main 'echo old'; git -C "$T/repo" pull -q --ff-only origin main
is "a pull with no newer script goes on" "$(pulled)" "went on, exit 0"
script_on_main 'echo "new version, restarted=$KNT_RESTARTED"'
is "a pull that brings a newer script starts it" "$(pulled)" "new version, restarted=1"
script_on_main 'echo "newer still"'
is "it starts again only once" "$(KNT_RESTARTED=1; pulled)" "went on, exit 0"
rm -rf "$T/origin.git"
is "a pull that fails is a failure" "$(pulled)" "went on, exit 1"

echo; echo "==== RESULT: $PASS passed, $FAIL failed ===="
[ "$FAIL" -eq 0 ]
