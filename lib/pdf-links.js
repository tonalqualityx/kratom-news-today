"use strict";
// Every link to a PDF opens in a new tab and says so to screen readers. Registered as an Eleventy
// transform before lib/page-css.js, which keeps only the styles whose classes are on the page.

const NOTE = '<span class="sr-only"> (opens in a new tab)</span>';

function isPdf(href) {
  return /\.pdf$/i.test(href.replace(/&amp;/g, "&").split(/[?#]/)[0].trim());
}

function set(tag, name, value) {
  const have = new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`, "i");
  return have.test(tag) ? tag.replace(have, ` ${name}="${value}"`) : tag.replace(/>$/, ` ${name}="${value}">`);
}

function fixPdfLinks(html) {
  return html.replace(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi, (all, open, inner) => {
    const href = open.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!href || !isPdf(href[1] ?? href[2])) return all;
    const rel = (open.match(/\srel\s*=\s*["']([^"']*)/i) || [])[1] || "";
    const words = new Set([...rel.split(/\s+/).filter(Boolean), "noopener"]);
    const tag = set(set(open, "target", "_blank"), "rel", [...words].join(" "));
    return tag + inner + (/new (tab|window)/i.test(inner) ? "" : NOTE) + "</a>";
  });
}

module.exports = () =>
  function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return fixPdfLinks(content);
  };
module.exports.fixPdfLinks = fixPdfLinks;
