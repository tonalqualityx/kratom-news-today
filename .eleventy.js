const pluginRss = require("@11ty/eleventy-plugin-rss");
const markdownIt = require("markdown-it");
const markdownItAttrs = require("markdown-it-attrs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const esbuild = require("esbuild");
const Image = require("@11ty/eleventy-img");

// Preview build (scripts/build-preview.sh): KNT_PREVIEW=1 renders unpublished
// industry-perspective drafts, strips tracking, and marks every page noindex.
// KNT_OUT overrides the output dir. Neither is set in the normal build.
const PREVIEW = process.env.KNT_PREVIEW === "1";
const OUT = process.env.KNT_OUT || "_site";

module.exports = function (eleventyConfig) {
  // ---------------------------------------------------------------------------
  // Plugins
  // ---------------------------------------------------------------------------
  eleventyConfig.addPlugin(pluginRss);

  // ---------------------------------------------------------------------------
  // Markdown library
  // ---------------------------------------------------------------------------
  const mdOptions = {
    html: true,
    breaks: false,
    linkify: true,
  };

  const mdLib = markdownIt(mdOptions).use(markdownItAttrs);
  eleventyConfig.setLibrary("md", mdLib);

  // ---------------------------------------------------------------------------
  // Preprocessor — internal link resolution
  // ---------------------------------------------------------------------------
  // Appends reference-style link definitions for every slug listed in
  // `related_briefings` frontmatter so authors can write [text][slug].
  try {
    eleventyConfig.addPreprocessor("internalLinks", "md", (data, content) => {
      if (data.related_briefings && Array.isArray(data.related_briefings)) {
        const linkDefs = data.related_briefings
          .map((slug) => `[${slug}]: /briefings/${slug}/`)
          .join("\n");
        return content + "\n\n" + linkDefs;
      }
      return content;
    });
  } catch {
    // Fallback for Eleventy versions that lack addPreprocessor —
    // use a transform on the rendered HTML to warn at build time.
    console.log(
      "[eleventy] addPreprocessor not available — internal link resolution disabled. Upgrade to Eleventy 3.x for full support."
    );
  }

  // ---------------------------------------------------------------------------
  // Collections
  // ---------------------------------------------------------------------------
  eleventyConfig.addCollection("briefings", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/briefings/*.md")
      .sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("regulation", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/briefings/*.md")
      .filter(
        (item) => item.data.tags && item.data.tags.includes("regulation")
      )
      .sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("business", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/briefings/*.md")
      .filter((item) => item.data.tags && item.data.tags.includes("business"))
      .sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("science", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/briefings/*.md")
      .filter((item) => item.data.tags && item.data.tags.includes("science"))
      .sort((a, b) => b.date - a.date);
  });

  // Interviews and opinion. Kept out of every news collection on purpose.
  eleventyConfig.addCollection("industryPerspective", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/industry-perspective/*.md")
      .sort((a, b) => b.date - a.date);
  });

  eleventyConfig.addCollection("reports", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("./content/reports/*.md")
      .sort((a, b) => b.date - a.date);
  });

  // ---------------------------------------------------------------------------
  // Shortcodes
  // ---------------------------------------------------------------------------
  eleventyConfig.addPairedShortcode("pullquote", (content, attribution) => {
    return `<aside class="pullquote"><blockquote>${content.trim()}</blockquote>${
      attribution ? `<cite>${attribution}</cite>` : ""
    }</aside>`;
  });

  eleventyConfig.addPairedShortcode("update", (content, date) => {
    return `<aside class="update-note"><strong>Updated ${date}:</strong> ${content.trim()}</aside>`;
  });

  // ---------------------------------------------------------------------------
  // Filters
  // ---------------------------------------------------------------------------

  // "May 19, 2026"
  eleventyConfig.addFilter("dateFormat", (dateObj) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
  });

  // ISO 8601
  eleventyConfig.addFilter("dateISO", (dateObj) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return d.toISOString();
  });

  // Browser tab title, 80 characters at most (lib/page-title.js)
  eleventyConfig.addFilter("pageTitle", require("./lib/page-title"));

  // A value as JSON, safe inside a <script>: search data must hold the real characters, not HTML entities
  eleventyConfig.addFilter("json", (value) => JSON.stringify(value ?? "").replace(/</g, "\\u003c"));

  // Truncate to N characters with ellipsis
  eleventyConfig.addFilter("truncate", (str, len) => {
    if (!str) return "";
    if (str.length <= len) return str;
    return str.slice(0, len).trimEnd() + "\u2026";
  });

  // First 200 chars of content, HTML stripped
  eleventyConfig.addFilter("excerpt", (content) => {
    if (!content) return "";
    const stripped = content.replace(/<[^>]+>/g, "").trim();
    if (stripped.length <= 200) return stripped;
    return stripped.slice(0, 200).trimEnd() + "\u2026";
  });

  // Kebab-case slugify
  eleventyConfig.addFilter("slugify", (str) => {
    if (!str) return "";
    return str
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/[^\w-]+/g, "")
      .replace(/--+/g, "-")
      .replace(/^-+|-+$/g, "");
  });

  // Reading time — words / 230, rounded up, minimum 1 min
  eleventyConfig.addFilter("readingTime", (content) => {
    if (!content) return "1 min read";
    const stripped = content.replace(/<[^>]+>/g, "");
    const words = stripped.split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.ceil(words / 230));
    return `${minutes} min read`;
  });

  // Extract first beat tag from a tags array
  eleventyConfig.addFilter("getBeat", (tags) => {
    if (!tags || !Array.isArray(tags)) return null;
    const beats = ["regulation", "business", "science"];
    return tags.find((t) => beats.includes(t)) || null;
  });

  // RFC 822 date format (for RSS feeds)
  eleventyConfig.addFilter("dateRfc822", (dateObj) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return d.toUTCString();
  });

  // Check if a date is within N days of now (for news sitemap)
  eleventyConfig.addFilter("isRecentDays", (dateObj, days) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const cutoff = Date.now() - (days * 24 * 60 * 60 * 1000);
    return d.getTime() >= cutoff;
  });

  // Nunjucks `head` filter — return first N items from array
  eleventyConfig.addFilter("head", (array, n) => {
    if (!array || !Array.isArray(array)) return [];
    return array.slice(0, n);
  });

  // Nunjucks `slice` filter (offset, count) — for skipping items
  eleventyConfig.addFilter("slice", (array, start, count) => {
    if (!array || !Array.isArray(array)) return [];
    return array.slice(start, count ? start + count : undefined);
  });

  // Find a briefing by its slug inside collections.briefings
  eleventyConfig.addFilter("findBySlug", (collection, slug) => {
    if (!collection || !slug) return null;
    return collection.find((item) => item.data.slug === slug) || null;
  });

  // Prepend site URL to a relative path (for RSS)
  eleventyConfig.addFilter("absoluteUrl", (url, base) => {
    if (!url) return url;
    // If a base is provided use it; otherwise fall back to site metadata
    // The RSS plugin also provides this, but having our own is useful.
    try {
      return new URL(url, base).href;
    } catch {
      return (base || "") + url;
    }
  });

  // ---------------------------------------------------------------------------
  // Layout aliases — so frontmatter can use short names
  // ---------------------------------------------------------------------------
  eleventyConfig.addLayoutAlias("briefing", "layouts/briefing.njk");
  eleventyConfig.addLayoutAlias("report", "layouts/report.njk");
  eleventyConfig.addLayoutAlias("opinion", "layouts/opinion.njk");
  eleventyConfig.addLayoutAlias("page", "layouts/page.njk");
  eleventyConfig.addLayoutAlias("home", "layouts/home.njk");
  eleventyConfig.addLayoutAlias("beat", "layouts/beat.njk");
  eleventyConfig.addLayoutAlias("archive", "layouts/archive.njk");
  eleventyConfig.addLayoutAlias("search", "layouts/search.njk");

  // ---------------------------------------------------------------------------
  // Asset pipeline: minify + content-hash CSS/JS, exposed via `asset.*`.
  // Hashed filenames let static assets be cached far-future-immutable while a
  // content change produces a new URL, busting the cache automatically.
  // ---------------------------------------------------------------------------
  const ASSET_ENTRIES = {
    styles: "src/assets/styles.css",
    nav: "src/assets/js/nav.js",
    newsletter: "src/assets/js/newsletter.js",
    share: "src/assets/js/share.js",
    search: "src/assets/js/search.js",
  };
  const assetManifest = {};
  const assetCode = {};
  eleventyConfig.addGlobalData("asset", () => assetManifest);
  eleventyConfig.addGlobalData("preview", PREVIEW);

  eleventyConfig.on("eleventy.before", async () => {
    for (const k of Object.keys(assetManifest)) delete assetManifest[k];
    for (const [key, src] of Object.entries(ASSET_ENTRIES)) {
      const out = await esbuild.build({
        entryPoints: [src], minify: true, bundle: false, write: false,
        loader: { ".css": "css", ".js": "js" },
      });
      const code = out.outputFiles[0].text;
      const hash = crypto.createHash("sha256").update(code).digest("hex").slice(0, 10);
      const ext = path.extname(src);
      const rel = (ext === ".js" ? "js/" : "") + path.basename(src, ext) + "." + hash + ext;
      const dest = path.join(OUT, "assets", rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, code);
      assetManifest[key] = "/assets/" + rel;
      assetCode[key] = code;
    }
  });

  // Drop the raw, unminified copies that passthrough emits; keep only hashed.
  // Also emit an .htaccess cache policy: hashed CSS/JS are immutable-forever,
  // images/fonts get a month, HTML always revalidates.
  eleventyConfig.on("eleventy.after", async () => {
    for (const src of Object.values(ASSET_ENTRIES)) {
      const raw = path.join(OUT, "assets", src.replace(/^src\/assets\//, ""));
      if (fs.existsSync(raw)) fs.unlinkSync(raw);
    }
    // Ship only the responsive variants; drop the full-size ad sources that
    // passthrough copied into the output.
    const adsDir = path.join(OUT, "assets/ads");
    if (fs.existsSync(adsDir)) {
      for (const f of fs.readdirSync(adsDir)) {
        if (/^herba-[a-z-]+\.webp$/.test(f)) fs.unlinkSync(path.join(adsDir, f));
      }
    }
    fs.writeFileSync(path.join(OUT, ".htaccess"), [
      "<IfModule mod_headers.c>",
      "  # Content-hashed CSS/JS: safe to cache forever (a change yields a new filename)",
      '  <FilesMatch "\\.[0-9a-f]{10}\\.(css|js)$">',
      '    Header set Cache-Control "public, max-age=31536000, immutable"',
      "  </FilesMatch>",
      "  # Images & fonts (stable names): cache a month",
      '  <FilesMatch "\\.(webp|jpe?g|png|gif|svg|ico|woff2?)$">',
      '    Header set Cache-Control "public, max-age=2592000"',
      "  </FilesMatch>",
      "  # HTML: always revalidate so new deploys appear immediately",
      '  <FilesMatch "\\.html$">',
      '    Header set Cache-Control "public, max-age=0, must-revalidate"',
      "  </FilesMatch>",
      "</IfModule>",
      "",
    ].join("\n"));
  });

  // ---------------------------------------------------------------------------
  // Responsive ad images: generate width variants + srcset at build time so a
  // phone pulls a ~200px image instead of the full-size one. Source lives in
  // src/assets/ads/<file>; variants are written hashed into _site/assets/ads/.
  //
  // Synchronous on purpose: Nunjucks does not keep output order for an async
  // shortcode inside a for loop or an include, so an async adImg pushed the
  // in-feed ad out of the briefing list. The markup comes from statsSync; the
  // files are written by the async Image() call, awaited in eleventy.after.
  // ---------------------------------------------------------------------------
  const pendingAdImages = [];
  eleventyConfig.addShortcode("adImg", function (file, alt, opts) {
    opts = opts || {};
    const src = path.join("src/assets/ads", file);
    const imgOptions = {
      widths: opts.widths || [200, 400, 600, 900],
      formats: ["webp"],
      outputDir: OUT + "/assets/ads/",
      urlPath: "/assets/ads/",
    };
    pendingAdImages.push(Image(src, imgOptions));
    const metadata = Image.statsSync(src, imgOptions);
    const attrs = { alt: alt || "", sizes: opts.sizes || "100vw", loading: opts.loading || "lazy", decoding: "async" };
    if (opts.class) attrs.class = opts.class;
    if (opts.fetchpriority) attrs.fetchpriority = opts.fetchpriority;
    return Image.generateHTML(metadata, attrs);
  });
  eleventyConfig.on("eleventy.after", async () => {
    await Promise.all(pendingAdImages.splice(0));
  });

  // ---------------------------------------------------------------------------
  // Passthrough copies
  // ---------------------------------------------------------------------------
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });

  // ---------------------------------------------------------------------------
  // Watch targets
  // ---------------------------------------------------------------------------
  eleventyConfig.addWatchTarget("./content/");

  // ---------------------------------------------------------------------------
  // Ignores
  // ---------------------------------------------------------------------------
  eleventyConfig.ignores.add("node_modules/**");
  eleventyConfig.ignores.add("scripts/**");
  eleventyConfig.ignores.add("drafts/**");
  eleventyConfig.ignores.add("agent-docs/**");
  eleventyConfig.ignores.add("knt-herald/**");
  eleventyConfig.ignores.add("lurker/**");
  eleventyConfig.ignores.add("README.md");
  eleventyConfig.ignores.add("AGENTS.md");
  eleventyConfig.ignores.add("CLAUDE.md");
  eleventyConfig.ignores.add("content/AGENTS.md");
  eleventyConfig.ignores.add("research.md");
  eleventyConfig.ignores.add("voice.md");
  eleventyConfig.ignores.add("rules.md");
  eleventyConfig.ignores.add("options.md");
  eleventyConfig.ignores.add("research.md.bak");

  // ---------------------------------------------------------------------------
  // Outbound store links: stamp utm_* on every herbapumps.com anchor at build
  // time (lib/utm-links.js). Hand-written utm params are replaced; placement
  // comes from data-utm-content on the <a>, campaign from the page URL.
  // ---------------------------------------------------------------------------
  eleventyConfig.addTransform("utmLinks", require("./lib/utm-links")({ source: "kratomnewstoday" }));

  // Links to a PDF open in a new tab and say so (lib/pdf-links.js).
  eleventyConfig.addTransform("pdfLinks", require("./lib/pdf-links")());

  // Each page carries its own CSS inline (lib/page-css.js), so no stylesheet
  // request blocks the first paint.
  eleventyConfig.addTransform("pageCss", require("./lib/page-css")(() => {
    const asset = (key) => ({ url: assetManifest[key], code: assetCode[key] });
    return {
      css: asset("styles"),
      scripts: Object.keys(ASSET_ENTRIES).filter((k) => ASSET_ENTRIES[k].endsWith(".js")).map(asset),
    };
  }));

  // Preview only: noindex on every page, newsletter form disabled, small banner.
  if (PREVIEW) {
    eleventyConfig.addTransform("previewMarkup", function (content) {
      if (!(this.page.outputPath || "").endsWith(".html")) return content;
      return content
        .replace("<head>", '<head>\n  <meta name="robots" content="noindex, nofollow">')
        .replace(/action="https:\/\/a\.klaviyo\.com\/client\/subscriptions\/"/g, 'action="#"')
        .replace(/<body([^>]*)>/, '<body$1>\n  <div style="background:#fff3cd;color:#664d03;font:14px/1.4 sans-serif;padding:6px 12px;text-align:center">Preview: not published</div>');
    });
  }

  // ---------------------------------------------------------------------------
  // Directory config
  // ---------------------------------------------------------------------------
  return {
    dir: {
      input: ".",
      includes: "_includes",
      data: "_data",
      output: OUT,
    },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
};
