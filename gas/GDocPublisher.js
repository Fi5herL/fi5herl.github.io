/**
 * Fi5her Blog — Google Docs → GitHub Publisher (v2)
 * ==================================================
 * Deploy this script as a Google Apps Script project.
 *
 * Setup:
 *  1. Open script.google.com → your publisher project → replace the code with this file
 *  2. Script Properties: GITHUB_TOKEN, BLOG_FOLDER_ID, (optional) LOG_SHEET_ID
 *  3. Run setupTrigger() once to (re)create the hourly trigger
 *  4. Optionally deploy as Web App for a manual-trigger button
 *
 * Flow:
 *  Google Docs (in Drive folder)
 *    → skip every Doc that has not changed since its last publish
 *    → convert changed Docs → Markdown + frontmatter (+ images)
 *    → compare with what is already in the repo (git blob SHA)
 *    → push ONLY the files that really changed, all in ONE commit
 *    → GitHub Actions builds Astro site once → GitHub Pages serves static HTML
 *
 * Why v2:
 *  v1 committed every Doc and every image one by one on every run, even when
 *  nothing changed. That made ~7 empty commits per run, each starting a Pages
 *  deploy that cancelled the previous one (and sometimes failed at the deploy
 *  step). v2 makes zero commits when nothing changed, and one commit otherwise.
 */

// ─── Configuration ────────────────────────────────────────────────────────────

const PROPS = PropertiesService.getScriptProperties();

const CONFIG = {
  // GitHub fine-grained token (Contents: Read and write on this repo only)
  GITHUB_TOKEN: PROPS.getProperty('GITHUB_TOKEN') || '',

  // Target GitHub repository  (owner/repo)
  REPO: 'Fi5herL/fi5herl.github.io',

  // Branch to commit to
  BRANCH: 'main',

  // Path in repo where blog posts are stored
  BLOG_PATH: 'src/data/blog',

  // Path in repo where blog images are stored (served as static assets)
  IMAGE_PATH: 'public/blog/images',

  // Google Drive folder ID that contains the Google Docs to publish
  FOLDER_ID: PROPS.getProperty('BLOG_FOLDER_ID') || '',

  // Default author name for frontmatter
  DEFAULT_AUTHOR: 'Fi5herL',

  // Default tags if none found in Doc
  DEFAULT_TAGS: ['general'],

  // Google Sheets ID for publish log (optional)
  LOG_SHEET_ID: PROPS.getProperty('LOG_SHEET_ID') || '',

  // User-Agent header for GitHub API requests
  USER_AGENT: 'Fi5herBlog-GAS-Publisher/2.0',

  // Script Property prefix that remembers each Doc's last published edit time
  STAMP_PREFIX: 'published:',

  // GAS stops a run after 6 minutes. Stop converting Docs after this long and
  // push what is ready, leaving the rest for the next run (leaves ~2 min to commit).
  BATCH_BUDGET_MS: 4 * 60 * 1000,
};

// Files produced while converting one Doc: [{ path, bytes }]
let PENDING_FILES = [];

// ─── Entry Points ─────────────────────────────────────────────────────────────

/**
 * Publish every Doc in the folder that changed since its last publish.
 * Safe to run as often as you like: no change → no commit → no deploy.
 */
function publishAll() {
  return publishDocs_(null, false);
}

/**
 * Re-check every Doc even if its edit time did not move (e.g. after you
 * changed this script's Markdown conversion). Still only commits real diffs.
 */
function publishAllForce() {
  return publishDocs_(null, true);
}

/**
 * Publish a single Doc by its Drive file ID (always re-checks it).
 */
function publishOne(fileId) {
  return publishDocs_([fileId], true);
}

/**
 * Core: collect changed Docs → one commit.
 * @param {string[]|null} onlyIds  - restrict to these file IDs (null = whole folder)
 * @param {boolean} force          - ignore the stored edit time
 */
function publishDocs_(onlyIds, force) {
  const startedAt = Date.now();
  if (!CONFIG.FOLDER_ID && !onlyIds) throw new Error('BLOG_FOLDER_ID not set in Script Properties.');

  // Never let two runs (trigger + web app) push at the same time
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    Logger.log('Another publish is running, skipping this one.');
    return { ok: true, skipped: 'locked' };
  }

  try {
    const files = onlyIds
      ? onlyIds.map(id => DriveApp.getFileById(id))
      : listFolderDocs_();

    const toCheck = files.filter(f => {
      if (f.getName().startsWith('_')) return false; // drafts
      if (force) return true;
      const stamp = Number(PROPS.getProperty(CONFIG.STAMP_PREFIX + f.getId()) || 0);
      return f.getLastUpdated().getTime() > stamp;
    });

    // Oldest edits first, so a Doc that missed the last batch goes first next time
    toCheck.sort((a, b) => a.getLastUpdated().getTime() - b.getLastUpdated().getTime());

    if (toCheck.length === 0) {
      Logger.log('No Doc changed since last publish. Nothing to do.');
      return { ok: true, changed: 0 };
    }

    // Convert each changed Doc
    const outFiles = [];   // [{ path, bytes }]
    const published = [];  // [{ file, docName, filename }]
    let leftover = 0;
    for (let i = 0; i < toCheck.length; i++) {
      // Out of time: push this batch now, the rest waits for the next run.
      // Always convert at least one Doc so a run never ends with no progress.
      if (i > 0 && Date.now() - startedAt > CONFIG.BATCH_BUDGET_MS) {
        leftover = toCheck.length - i;
        Logger.log(`Time budget reached, ${leftover} Doc(s) left for the next run.`);
        break;
      }
      const file = toCheck[i];
      try {
        const r = buildDoc_(file);
        r.files.forEach(x => outFiles.push(x));
        published.push({ file, docName: r.docName, filename: r.filename });
      } catch (e) {
        Logger.log(`ERROR converting ${file.getName()}: ${e.message}`);
      }
    }

    // Push only what really differs from the repo, in one commit
    const names = published.map(p => p.docName);
    const message = names.length === 1
      ? `publish: ${names[0]}`
      : `publish: ${names.length} articles\n\n- ${names.join('\n- ')}`;
    const result = commitFilesOnce_(outFiles, message);

    // Remember edit times only after GitHub accepted the commit (or nothing differed)
    published.forEach(p => {
      PROPS.setProperty(CONFIG.STAMP_PREFIX + p.file.getId(), String(p.file.getLastUpdated().getTime()));
      if (result.changedPaths.length) logPublish(p.docName, p.filename, p.file.getLastUpdated());
    });

    Logger.log(result.commit
      ? `✓ Committed ${result.changedPaths.length} file(s) in ${result.commit.slice(0, 7)}: ${result.changedPaths.join(', ')}`
      : `Checked ${published.length} Doc(s), repo already up to date. No commit.`);

    if (leftover) Logger.log(`${leftover} Doc(s) will be published by the next run.`);

    return { ok: true, checked: published.length, changed: result.changedPaths.length, commit: result.commit, leftover };
  } finally {
    lock.releaseLock();
  }
}

function listFolderDocs_() {
  const it = DriveApp.getFolderById(CONFIG.FOLDER_ID).getFilesByType(MimeType.GOOGLE_DOCS);
  const out = [];
  while (it.hasNext()) out.push(it.next());
  return out;
}

/**
 * Convert one Doc into its Markdown file plus image files (nothing is pushed here).
 */
function buildDoc_(file) {
  const doc = DocumentApp.openById(file.getId());
  PENDING_FILES = [];

  const { frontmatter, body } = convertDocToMarkdown(doc, file);
  const slug = generateSlug(doc.getName(), file.getDateCreated());
  const filename = `${slug}.md`;
  const content = `${frontmatter}\n\n${body}\n`;

  const files = PENDING_FILES.slice();
  files.push({
    path: `${CONFIG.BLOG_PATH}/${filename}`,
    bytes: Utilities.newBlob(content).getBytes(),
  });
  PENDING_FILES = [];

  return { docName: doc.getName(), filename, files };
}

// ─── Google Doc → Markdown Conversion ────────────────────────────────────────

/**
 * Convert a Google Doc to Markdown + frontmatter.
 */
function convertDocToMarkdown(doc, file) {
  const body = doc.getBody();
  const paragraphs = body.getParagraphs();
  const slug = generateSlug(doc.getName(), file.getDateCreated());

  let title = doc.getName().replace(/^\d{4}-\d{2}-\d{2}[_-]?/, '').trim();
  let description = '';
  let tags = [...CONFIG.DEFAULT_TAGS];
  let featured = false;
  let draft = false;
  let sortOrder = null;
  const lines = [];
  const imgCounter = { n: 0 };  // mutable counter passed into paragraph converter

  paragraphs.forEach((para, idx) => {
    const text = para.getText().trim();
    const heading = para.getHeading();

    // Paragraph is empty text but may still contain an inline image — handle below
    if (!text) {
      const imgMd = convertParagraphToMarkdown(para, slug, imgCounter);
      if (imgMd) {
        lines.push(imgMd);
      } else {
        lines.push('');
      }
      return;
    }

    // Detect special frontmatter directives in the first 5 paragraphs
    if (idx < 5) {
      if (text.startsWith('description:')) {
        description = text.replace('description:', '').trim();
        return;
      }
      if (text.startsWith('tags:')) {
        tags = text.replace('tags:', '').split(',').map(t => t.trim()).filter(Boolean);
        return;
      }
      if (text.toLowerCase() === 'featured: true') { featured = true; return; }
      if (text.toLowerCase() === 'draft: true')    { draft = true; return; }
      if (text.startsWith('sortOrder:')) {
        const n = parseInt(text.replace('sortOrder:', '').trim(), 10);
        if (!isNaN(n) && n >= 0) sortOrder = n;
        return;
      }
    }

    // Map headings
    if (heading === DocumentApp.ParagraphHeading.TITLE) {
      title = text;
      return;
    }
    if (heading === DocumentApp.ParagraphHeading.HEADING1) {
      lines.push(`# ${text}`);
      return;
    }
    if (heading === DocumentApp.ParagraphHeading.HEADING2) {
      if (!description) description = text;
      lines.push(`## ${text}`);
      return;
    }
    if (heading === DocumentApp.ParagraphHeading.HEADING3) {
      lines.push(`### ${text}`);
      return;
    }
    if (heading === DocumentApp.ParagraphHeading.HEADING4) {
      lines.push(`#### ${text}`);
      return;
    }

    // Convert inline styles (may also include inline images)
    lines.push(convertParagraphToMarkdown(para, slug, imgCounter));
  });

  // Extract description from first content line if not set
  if (!description) {
    for (const line of lines) {
      const clean = line.replace(/^#+\s*/, '').trim();
      if (clean.length > 10 && !clean.startsWith('![')) {
        description = clean.slice(0, 120) + (clean.length > 120 ? '...' : '');
        break;
      }
    }
  }
  if (!description) description = title;

  const pubDatetime = new Date(file.getDateCreated()).toISOString();
  const tagYaml = tags.map(t => `  - ${t}`).join('\n');

  const sortOrderLine = sortOrder !== null ? `\nsortOrder: ${sortOrder}` : '';

  // Escape backslashes first, then double-quotes, to produce valid YAML double-quoted strings
  const escapeYaml = s => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  const frontmatter = `---
author: ${CONFIG.DEFAULT_AUTHOR}
pubDatetime: ${pubDatetime}
title: "${escapeYaml(title)}"
featured: ${featured}
draft: ${draft}
tags:
${tagYaml}
description: "${escapeYaml(description)}"${sortOrderLine}
---`;

  return { frontmatter, body: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

/**
 * Convert a single paragraph's inline styles to Markdown.
 * Handles TEXT runs with bold/italic/code/link formatting and INLINE_IMAGE elements.
 * Images are uploaded to GitHub and referenced as Markdown image tags.
 *
 * @param {GoogleAppsScript.Document.Paragraph} para
 * @param {string} slug  - article slug, used to build unique image filenames
 * @param {{n: number}}  imgCounter - mutable counter object shared across all paragraphs
 */
function convertParagraphToMarkdown(para, slug, imgCounter) {
  let md = '';
  const numChildren = para.getNumChildren();

  for (let i = 0; i < numChildren; i++) {
    const child = para.getChild(i);

    if (child.getType() === DocumentApp.ElementType.INLINE_IMAGE) {
      // Upload image and emit Markdown image reference
      const imgMd = uploadInlineImage(child.asInlineImage(), slug, imgCounter);
      md += imgMd;

    } else if (child.getType() === DocumentApp.ElementType.TEXT) {
      const textEl = child.asText();
      const text = textEl.getText();

      let j = 0;
      while (j < text.length) {
        const isBold   = textEl.isBold(j);
        const isItalic = textEl.isItalic(j);
        const isCode   = textEl.getFontFamily(j) === 'Courier New';
        const link     = textEl.getLinkUrl(j);

        // Find run end
        let k = j + 1;
        while (k < text.length &&
               textEl.isBold(k) === isBold &&
               textEl.isItalic(k) === isItalic &&
               (textEl.getFontFamily(k) === 'Courier New') === isCode &&
               textEl.getLinkUrl(k) === link) {
          k++;
        }

        let chunk = text.slice(j, k);
        if (isCode)   chunk = '`' + chunk + '`';
        if (isBold)   chunk = '**' + chunk + '**';
        if (isItalic) chunk = '_' + chunk + '_';
        if (link)     chunk = `[${chunk}](${link})`;

        md += chunk;
        j = k;
      }
    }
  }

  return md;
}


/**
 * Collect an InlineImage from a Google Doc (pushed later with the article)
 * and return the Markdown image tag (on its own line).
 *
 * @param {GoogleAppsScript.Document.InlineImage} inlineImage
 * @param {string} slug     - article slug for filename prefix
 * @param {{n: number}} counter - shared mutable counter
 */
function uploadInlineImage(inlineImage, slug, counter) {
  try {
    counter.n += 1;
    const blob = inlineImage.getBlob();
    const mimeType = blob.getContentType() || 'image/png';
    const extMap = {
      'image/png':  'png',
      'image/jpeg': 'jpg',
      'image/gif':  'gif',
      'image/webp': 'webp',
      'image/svg+xml': 'svg',
    };
    const ext = extMap[mimeType] || 'png';
    const imageFilename = `${slug}-${counter.n}.${ext}`;

    PENDING_FILES.push({ path: `${CONFIG.IMAGE_PATH}/${imageFilename}`, bytes: blob.getBytes() });

    return `\n![image](/blog/images/${imageFilename})\n`;
  } catch (e) {
    Logger.log(`Warning: Could not read image in "${slug}": ${e.message}`);
    return '';
  }
}

// ─── GitHub API (Git Data: one commit for many files) ────────────────────────

function gh_(method, path, body) {
  const token = CONFIG.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN not set in Script Properties.');
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': CONFIG.USER_AGENT,
    },
    contentType: 'application/json',
    muteHttpExceptions: true,
  };
  if (body) opts.payload = JSON.stringify(body);
  const resp = UrlFetchApp.fetch(`https://api.github.com/repos/${CONFIG.REPO}${path}`, opts);
  const code = resp.getResponseCode();
  const text = resp.getContentText();
  if (code < 200 || code >= 300) {
    const err = new Error(`GitHub ${method} ${path} → ${code}: ${text.slice(0, 300)}`);
    err.code = code;
    throw err;
  }
  return text ? JSON.parse(text) : {};
}

/**
 * Git's own blob id: sha1("blob <size>\0" + bytes). If it equals the id in the
 * repo's tree, the file is byte-for-byte identical and is left out of the commit.
 */
function gitBlobSha_(bytes) {
  const header = ('blob ' + bytes.length).split('').map(c => c.charCodeAt(0));
  header.push(0);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, header.concat(bytes));
  return digest.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

/**
 * Push the files that differ from the branch head as ONE commit.
 * @returns {{commit: string|null, changedPaths: string[]}}
 */
function commitFilesOnce_(files, message, attempt) {
  attempt = attempt || 1;
  const branch = encodeURIComponent(CONFIG.BRANCH);

  const ref = gh_('get', `/git/ref/heads/${branch}`);
  const headSha = ref.object.sha;
  const headCommit = gh_('get', `/git/commits/${headSha}`);
  const baseTree = headCommit.tree.sha;

  // Map of path → blob sha currently in the repo
  const tree = gh_('get', `/git/trees/${baseTree}?recursive=1`);
  const existing = {};
  (tree.tree || []).forEach(e => { if (e.type === 'blob') existing[e.path] = e.sha; });
  const treeComplete = !tree.truncated;

  // Last write wins if two Docs produce the same path
  const byPath = {};
  files.forEach(f => { byPath[f.path] = f.bytes; });

  const changed = Object.keys(byPath).filter(p =>
    !treeComplete || existing[p] !== gitBlobSha_(byPath[p]));

  if (changed.length === 0) return { commit: null, changedPaths: [] };

  const entries = changed.map(p => {
    const blob = gh_('post', '/git/blobs', {
      content: Utilities.base64Encode(byPath[p]),
      encoding: 'base64',
    });
    return { path: p, mode: '100644', type: 'blob', sha: blob.sha };
  });

  const newTree = gh_('post', '/git/trees', { base_tree: baseTree, tree: entries });
  if (newTree.sha === baseTree) return { commit: null, changedPaths: [] };

  const commit = gh_('post', '/git/commits', { message, tree: newTree.sha, parents: [headSha] });

  try {
    gh_('patch', `/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
  } catch (e) {
    // Someone pushed to main meanwhile (not a fast-forward): rebuild on the new head once
    if (e.code === 422 && attempt < 3) {
      Utilities.sleep(2000);
      return commitFilesOnce_(files, message, attempt + 1);
    }
    throw e;
  }

  return { commit: commit.sha, changedPaths: changed };
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Generate a URL-safe slug from a document name + date.
 */
function generateSlug(docName, date) {
  const d = new Date(date);
  const datePrefix = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  // Remove date prefix if already in the name
  let name = docName.replace(/^\d{4}-\d{2}-\d{2}[_-]?/, '').trim();

  // Convert to URL-safe slug
  const slug = name
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '-')   // spaces → dash
    .replace(/[^\w\u4e00-\u9fa5-]/g, '') // keep alphanumeric, CJK, dash
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  return `${datePrefix}-${slug || 'post'}`;
}

/**
 * Log a publish action to a Google Sheet (if configured).
 */
function logPublish(docName, filename, updatedAt) {
  if (!CONFIG.LOG_SHEET_ID) return;
  try {
    const ss = SpreadsheetApp.openById(CONFIG.LOG_SHEET_ID);
    const sheet = ss.getSheetByName('publish_log') || ss.insertSheet('publish_log');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Timestamp', 'Doc Name', 'Filename', 'Last Updated']);
    }
    sheet.appendRow([new Date(), docName, filename, updatedAt]);
  } catch (e) {
    Logger.log(`Warning: Could not write to log sheet: ${e.message}`);
  }
}


// ─── Trigger Setup ────────────────────────────────────────────────────────────

/**
 * Set up a time-driven trigger to auto-publish every hour.
 * Cheap now: unchanged Docs are skipped by edit time and never reach GitHub.
 * Run this function once from the Apps Script editor.
 */
function setupTrigger() {
  // Remove every existing publishAll trigger first (old daily or hourly ones)
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'publishAll') ScriptApp.deleteTrigger(t);
  });

  ScriptApp.newTrigger('publishAll')
    .timeBased()
    .everyHours(1)
    .create();

  Logger.log('✓ Hourly trigger set up for publishAll().');
}

/**
 * Remove all triggers (for cleanup).
 */
function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  Logger.log('All triggers removed.');
}

/**
 * Forget every stored edit time (next publishAll re-checks all Docs once).
 */
function resetPublishStamps() {
  Object.keys(PROPS.getProperties())
    .filter(k => k.indexOf(CONFIG.STAMP_PREFIX) === 0)
    .forEach(k => PROPS.deleteProperty(k));
  Logger.log('Publish stamps cleared.');
}

// ─── Web App Entry Point (optional manual trigger button) ─────────────────────

/**
 * Deploy as Web App to get a URL you can call to trigger publish.
 * If Script Property WEBAPP_KEY is set, calls must add &key=<WEBAPP_KEY>.
 *
 *   ?action=publishAll
 *   ?action=publishOne&fileId=<DOC_ID>
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const json = obj => ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);

  const key = PROPS.getProperty('WEBAPP_KEY');
  if (key && p.key !== key) return json({ ok: false, error: 'bad key' });

  try {
    if (p.action === 'publishAll') return json(publishAll());
    if (p.action === 'publishOne' && p.fileId) return json(publishOne(p.fileId));
  } catch (err) {
    return json({ ok: false, error: err.message });
  }

  return json({
    ok: true,
    message: 'Fi5her Blog Publisher v2. Use ?action=publishAll or ?action=publishOne&fileId=xxx',
  });
}
