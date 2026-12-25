// Tests for lib/page-css.js. Run: node scripts/test-page-css.js
const assert = require("assert");
const pageCss = require("../lib/page-css");
const { prune, classTest } = pageCss;

const css = ':root{--a:1}a{color:red}.x{top:0}.y,.z:hover{left:0}.x .y{right:0}[type="a.b"]{margin:0}' +
  "@media (max-width:5.5px){.x{top:1px}.z{top:2px}}@media print{.z{top:3px}}" +
  '.x:after{content:"}{;"}#main:has(.q)>.x{gap:0}.x:not(.q){gap:1px}.beat-science{color:#00f}@font-face{src:url(/f)}';
const got = prune(css, classTest('<p class="x">', []));
assert.equal(got, ':root{--a:1}a{color:red}.x{top:0}[type="a.b"]{margin:0}@media (max-width:5.5px){.x{top:1px}}' +
  '.x:after{content:"}{;"}.x:not(.q){gap:1px}@font-face{src:url(/f)}');

// Classes a script adds stay, whole or by prefix.
const has = classTest("<p class='x'>", ['e.className="beat-label beat-"+b;m.classList.toggle("is-open")']);
assert.ok(has("x") && has("beat-label") && has("beat-science") && has("is-open") && !has("sources"));

// The transform swaps the link, reads only the scripts the page loads, and leaves other files alone.
const t = pageCss(() => ({
  css: { url: "/s.css", code: ".x{top:0}.on{top:1px}.off{top:2px}" },
  scripts: [{ url: "/a.js", code: '"on"' }, { url: "/b.js", code: '"off"' }],
}));
const page = '<link rel="stylesheet" href="/s.css"><p class="x"></p><script src="/a.js"></script>';
assert.equal(t.call({ page: { outputPath: "p.html" } }, page),
  '<style>.x{top:0}.on{top:1px}</style><p class="x"></p><script src="/a.js"></script>');
assert.equal(t.call({ page: { outputPath: "feed.xml" } }, page), page);
assert.throws(() => prune('@import "x";.x{top:0}', () => true));
assert.throws(() => prune(".x{top:0", () => true));
console.log("page-css: ok");
