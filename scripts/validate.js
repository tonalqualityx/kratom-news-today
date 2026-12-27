const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const BRIEFINGS_DIR = path.join(__dirname, '..', 'content', 'briefings');
const REQUIRED_FIELDS = ['title', 'slug', 'date', 'summary', 'tags', 'sources', 'related_briefings'];
const VALID_BEATS = ['regulation', 'business', 'science'];
const TITLE_FIRM_CAP = 70;
const TITLE_HARD_MAX = 80;
const TITLE_RULE_START = '2026-11-08';

let errors = [];
let fileCount = 0;

// Check if briefings directory exists
if (!fs.existsSync(BRIEFINGS_DIR)) {
  console.log('No briefings directory found. Skipping validation.');
  process.exit(0);
}

const files = fs.readdirSync(BRIEFINGS_DIR).filter(f => f.endsWith('.md'));

if (files.length === 0) {
  console.log('No briefing files found. Skipping validation.');
  process.exit(0);
}

// Collect all slugs for cross-reference checking
const allSlugs = new Set();
const fileDataMap = new Map();

files.forEach(file => {
  const filePath = path.join(BRIEFINGS_DIR, file);
  const raw = fs.readFileSync(filePath, 'utf8');

  let parsed;
  try {
    parsed = matter(raw);
  } catch (e) {
    errors.push(`${file}: Failed to parse YAML frontmatter: ${e.message}`);
    return;
  }

  fileDataMap.set(file, parsed.data);
  if (parsed.data.slug) {
    allSlugs.add(parsed.data.slug);
  }
});

// Validate each file
fileDataMap.forEach((data, file) => {
  fileCount++;

  // Title length (rules.md rule 6, Mike 2026-11-07): target 65, firm cap 70,
  // stretch to 80; over 80 fails. Briefings dated before 2026-11-08 predate the
  // rule and only warn, so the archive keeps building.
  if (typeof data.title === 'string') {
    const len = data.title.trim().length;
    const dated = String(file.match(/^(\d{4}-\d{2}-\d{2})-/)?.[1] || '');
    const grandfathered = dated && dated < TITLE_RULE_START;
    if (len > TITLE_HARD_MAX && !grandfathered) {
      errors.push(`${file}: Title is ${len} characters; the limit is ${TITLE_HARD_MAX} (target 65, firm cap 70). Keep the one most important fact; move the outlet, numbers, and conditions to the summary.`);
    } else if (len > TITLE_FIRM_CAP && !grandfathered) {
      console.warn(`${file}: Title is ${len} characters, over the firm cap of ${TITLE_FIRM_CAP} (allowed up to ${TITLE_HARD_MAX} only when the subject cannot be named shorter).`);
    }
  }

  // Check required fields
  REQUIRED_FIELDS.forEach(field => {
    if (data[field] === undefined || data[field] === null || data[field] === '') {
      errors.push(`${file}: Missing required field "${field}"`);
    }
  });

  // Check slug matches filename
  if (data.slug) {
    const expectedSlug = file.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '');
    if (data.slug !== expectedSlug) {
      errors.push(`${file}: Slug "${data.slug}" does not match filename (expected "${expectedSlug}")`);
    }
  }

  // Check tags include at least one beat
  if (data.tags && Array.isArray(data.tags)) {
    const hasBeat = data.tags.some(t => VALID_BEATS.includes(t));
    if (!hasBeat) {
      errors.push(`${file}: Tags must include at least one beat (${VALID_BEATS.join(', ')})`);
    }
  }

  // Check sources
  if (data.sources && Array.isArray(data.sources)) {
    data.sources.forEach((source, i) => {
      if (!source.title) errors.push(`${file}: Source ${i + 1} missing "title"`);
      // url_removed: the date a source's page was found gone with no copy to link to
      if (!source.url && !source.url_removed) errors.push(`${file}: Source ${i + 1} missing "url"`);
      if (!source.publisher) errors.push(`${file}: Source ${i + 1} missing "publisher"`);
    });
  }

  // Check related_briefings resolve
  if (data.related_briefings && Array.isArray(data.related_briefings)) {
    data.related_briefings.forEach(slug => {
      if (!allSlugs.has(slug)) {
        // Warn but don't fail — the related briefing might not exist yet
        console.warn(`${file}: Related briefing "${slug}" not found in current collection (may be published later)`);
      }
    });
  }

  // Check body is non-empty
  const parsed = matter(fs.readFileSync(path.join(BRIEFINGS_DIR, file), 'utf8'));
  if (!parsed.content || parsed.content.trim().length === 0) {
    errors.push(`${file}: Body content is empty`);
  }

  // The TL;DR is the `summary` frontmatter, rendered as a callout by tldr.njk.
  // It must NOT be repeated in the body or it renders twice on the page.
  if (parsed.content && /^\s*(#{1,6}\s*TL;?DR|\*\*TL;?DR)/im.test(parsed.content)) {
    errors.push(`${file}: Body contains a TL;DR section — remove it; the TL;DR lives in the "summary" frontmatter (rendered as a callout). Duplicate renders twice.`);
  }
});

// Industry Perspective guard: interviews and opinion must stay out of the news beats.
const IP_DIR = path.join(__dirname, '..', 'content', 'industry-perspective');
if (fs.existsSync(IP_DIR)) {
  fs.readdirSync(IP_DIR).filter(f => f.endsWith('.md')).forEach(file => {
    const { data } = matter(fs.readFileSync(path.join(IP_DIR, file), 'utf8'));
    if (data.draft === true || data.permalink === false) return;
    ['title', 'slug', 'date', 'summary'].forEach(field => {
      if (!data[field]) errors.push(`industry-perspective/${file}: Missing required field "${field}"`);
    });
    (data.tags || []).filter(t => VALID_BEATS.includes(t)).forEach(t => {
      errors.push(`industry-perspective/${file}: Must not carry news beat tag "${t}"`);
    });
  });
}

console.log(`Validated ${fileCount} briefing file(s).`);

if (errors.length > 0) {
  console.error('\nValidation errors:');
  errors.forEach(e => console.error(`  - ${e}`));
  process.exit(1);
} else {
  console.log('All validations passed.');
  process.exit(0);
}
