/**
 * Inline each page's own CSS (task 5109511e).
 *
 * Swaps the stylesheet <link> in a built page for a <style> holding only the
 * rules that page can use, so no request holds up the first paint and a
 * listing page stops carrying article and ad styles.
 *
 * A rule stays when every class in its selector is on the page or is named in
 * a script the page loads. Rules with no class (tags, :root, @font-face)
 * always stay. A script name that ends in "-" ("beat-" + beat) counts as a
 * prefix, so classes a script builds keep their styles.
 */

// Split minified CSS into top-level blocks: { prelude, body }.
function blocks(css) {
  const out = [];
  let depth = 0, start = 0, open = 0, quote = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "{") {
      if (depth++ === 0) open = i;
    } else if (c === "}") {
      if (--depth === 0) {
        out.push({ prelude: css.slice(start, open).trim(), body: css.slice(open + 1, i) });
        start = i + 1;
      }
    } else if (c === ";" && depth === 0) {
      throw new Error(`page-css: cannot place the at-rule "${css.slice(start, i + 1).trim()}"`);
    }
  }
  if (depth !== 0 || css.slice(start).trim()) throw new Error("page-css: unbalanced CSS");
  return out;
}

// Split a selector list on its top-level commas.
function selectors(prelude) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < prelude.length; i++) {
    const c = prelude[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) { out.push(prelude.slice(start, i)); start = i + 1; }
  }
  out.push(prelude.slice(start));
  return out;
}

function prune(css, has) {
  let out = "";
  for (const { prelude, body } of blocks(css)) {
    if (/^@(media|supports)/.test(prelude)) {
      const inner = prune(body, has);
      if (inner) out += `${prelude}{${inner}}`;
    } else if (prelude.startsWith("@")) {
      out += `${prelude}{${body}}`;
    } else {
      const kept = selectors(prelude).filter((sel) =>
        // :not(.x) matches a page without .x, and [attr] values are not classes.
        (sel.replace(/:not\([^)]*\)|\[[^\]]*\]/g, "").match(/\.[A-Za-z_][\w-]*/g) || []).every((c) => has(c.slice(1)))
      );
      if (kept.length) out += `${kept.join(",")}{${body}}`;
    }
  }
  return out;
}

function classTest(html, scripts) {
  const names = new Set();
  for (const m of html.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    for (const c of (m[1] || m[2] || "").split(/\s+/)) names.add(c);
  }
  const prefixes = [];
  for (const code of scripts) {
    for (const t of code.match(/[A-Za-z_][\w-]*/g) || []) {
      names.add(t);
      if (t.endsWith("-")) prefixes.push(t);
    }
  }
  return (c) => names.has(c) || prefixes.some((p) => c.startsWith(p));
}

/**
 * @param {() => {css: {url: string, code: string}, scripts: {url: string, code: string}[]}} getAssets
 */
module.exports = function (getAssets) {
  return function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    const { css, scripts } = getAssets();
    const link = `<link rel="stylesheet" href="${css.url}">`;
    if (!content.includes(link)) return content;
    const loaded = scripts.filter((s) => content.includes(`src="${s.url}"`)).map((s) => s.code);
    const pageCss = prune(css.code, classTest(content, loaded));
    return content.replace(link, () => `<style>${pageCss}</style>`);
  };
};
module.exports.prune = prune;
module.exports.classTest = classTest;
