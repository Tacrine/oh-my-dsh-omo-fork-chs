/**
 * The structural and license self-check for this package.
 *
 * Why this tool exists:
 *
 * The published package is assembled from four sources that can drift apart
 * independently: the generated patch, the manifest, the vendored persona files
 * and the three license documents. Each of the other tools in `tools/` checks one
 * edge of that graph (the port rules, the baseline round trip). This one checks
 * the whole thing at once, from the outside, using only what is actually on disk
 * and what git actually tracks — so it catches the failures none of the narrower
 * tools can see: a manifest that stopped exporting `"./package.json"`, a persona
 * anchor pointing at a file that is not there, a license file that went missing,
 * a machine path that leaked into a committed file, a scope mapping that no longer
 * covers every tracked path.
 *
 * Why it reads `git ls-files` instead of walking the directory tree:
 *
 * Three of the assertions are defined over the *tracked* set. The license scope
 * mapping must cover every tracked path and nothing else; the machine-path ban
 * applies to what will actually be published; the `@local/` classes partition the
 * tracked set. Walking the tree would pull in scratch directories and build
 * output, and would silently change meaning as those appear and disappear. When
 * git cannot answer, the tool says so and fails: a skipped mapping check is worse
 * than no check, because it reports success for work it never did.
 *
 * Why the `@local/` assertion is not "the whole tree must be zero":
 *
 * The pre-port package name is legitimately present in three different roles.
 * Shipped content must not carry it at all, because the published package must not
 * name a package that exists in one machine's profile. The committed baseline
 * carries it exactly 11 times, because the baseline *is* the pre-port text — that
 * is the whole point of it. And `NOTICE.md` carries it exactly once, because the
 * SUL requires a prominent notice that the software was modified, and that notice
 * names the pre-port scope it was re-anchored from. A flat "zero everywhere" rule
 * would be permanently red and would therefore be ignored, which is worse than no
 * rule. The five classes below partition the tracked set so that each role is
 * asserted for what it actually is.
 *
 * Corrupted or unreadable input is never reported as a pass. Every assertion names
 * the exact path it examined, and every failure names the path and, where it has
 * one, the line.
 *
 * One assertion needs a documented exception, and it is the machine-path scan
 * (A14). Ten lines of vendored persona prose name absolute paths from the machine
 * the localization work was done on. They are tolerated at exactly those ten
 * enumerated positions and nowhere else, because the personas must stay
 * byte-identical to the source bundle and sanitizing them is therefore not
 * available; byte identity is the harder constraint. The scan still covers every
 * tracked file including this one, still fails on any new occurrence anywhere, and
 * fails if an allowlisted position stops matching, so the exception cannot rot into
 * a blanket exemption. See `MACHINE_PATH_ALLOWLIST` for the list and the reasons.
 *
 * No absolute path appears in this file: the upstream license fingerprint can only
 * arrive through `--upstream-license`, `$OMO_UPSTREAM_LICENSE` or
 * `$OMO_UPSTREAM_LICENSE_SHA256`, and when none is present the check reports
 * `licenseHash: "skipped"` rather than guessing at a location.
 *
 * Usage:
 *   node tools/check-package.mjs [--patch <file>] [--manifest <file>]
 *     [--notice <file>] [--upstream-license <file>] [--quiet]
 */

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** The package identity this repository is expected to publish under. */
const EXPECTED = {
  name: '@tacrine_f/oh-my-dsh-omo-fork-chs',
  version: '0.5.0',
  license: 'SEE LICENSE IN NOTICE.md',
}

/** The persona file names, in the order the frozen byte table lists them. */
const PERSONA_TABLE = [
  ['atlas.md', 41640],
  ['explore.md', 4722],
  ['hephaestus.md', 23411],
  ['librarian.md', 11515],
  ['metis.md', 10419],
  ['momus.md', 8451],
  ['multimodal-looker.md', 3593],
  ['oracle.md', 7700],
  ['prometheus.md', 50028],
  ['sisyphus-junior.md', 4018],
  ['sisyphus.md', 30423],
]

/** Every entry `files[]` must cover, and the bare name it must never contain. */
const REQUIRED_FILES = [
  'plan-aware-persona.mjs',
  'index.js',
  'caveman-autoload.mjs',
  'personas/',
  'skills/',
  'cordis.patch.yml',
  'baseline/',
  'test/',
  'tools/',
  'README.md',
  'CHANGELOG.md',
  'LICENSE-MIT.md',
  'LICENSE-SUL-1.0.md',
  'NOTICE.md',
]

/** The three license documents, and the bare name that must never exist beside them. */
const LICENSE_DOCUMENTS = ['LICENSE-MIT.md', 'LICENSE-SUL-1.0.md', 'NOTICE.md']

/**
 * The documents whose internal `](#…)` anchors A18 resolves, and the reason each is
 * in the list.
 *
 * `CHANGELOG.md` and `NOTICE.md` are scanned although they carry no internal link
 * today. They are named here so that the check *reports* that fact rather than
 * assuming it: if a later edit adds a link to either, A18 resolves it instead of
 * silently ignoring a document nobody thought to include. A document named in a
 * report cannot be quietly skipped.
 */
const ANCHOR_DOCUMENTS = ['README.md', 'CHANGELOG.md', 'NOTICE.md']

/**
 * The `files[]` entries A19 treats as directories, spelled the way `REQUIRED_FILES`
 * spells them — with a trailing slash.
 *
 * A19 needs to know which entries name a directory, and **the classification must not
 * consult the tracked tree**. A rule that classifies by "does any tracked path begin
 * with `${entry}/`" is simultaneously the classification test and the existence test,
 * so in exactly the state this assertion exists to catch the entry is classified as a
 * file, skipped, and the gate stays green. `isDirectory` alone is not enough either:
 * it is `statSync(path).isDirectory()`, which returns **false once the directory has
 * been deleted**. This list is therefore the classification floor, and it is frozen
 * beside the other tables so that adding a directory to `files[]` forces a deliberate
 * decision here rather than silently widening the set A19 covers.
 */
const DIRECTORY_ENTRIES = ['personas/', 'skills/', 'baseline/', 'test/', 'tools/']

/**
 * Paths that must never reach the tarball, checked against the filesystem rather
 * than against `git ls-files`, because `npm pack` ships the contents of a listed
 * directory and does not consult the index or `.gitignore`.
 *
 * `test/.probe-machine-path.txt` is the QA fixture the machine-path scan is
 * exercised with. It is deliberately kept out of `.gitignore` so that a leftover
 * copy is visible, which is exactly why it needs this assertion instead.
 */
const FORBIDDEN_SHIPPED_PATHS = ['test/.probe-machine-path.txt']

/**
 * The root-level names `npm pack` includes whatever `files[]` says. npm states the
 * rule as an inverted pattern list in `npm-packlist/lib/index.js`, in the `strict`
 * array inside `processPackage()`:
 *
 *   '!/package.json', '!/readme{,.*[^~$]}', '!/copying{,.*[^~$]}',
 *   '!/license{,.*[^~$]}', '!/licence{,.*[^~$]}'
 *
 * Four families, and this list carries all four. Each entry here is a case-
 * insensitive prefix match, which is deliberately **broader** than npm's form: the
 * `{,.*[^~$]}` tail excludes names ending in `~` or `$`, and a prefix match would
 * still flag those. That breadth is safe rather than accidental, because this check
 * only ever sees **untracked** paths, so it can only ever refuse to ship a file the
 * repository does not track. Fail-closed is the right direction for a guard whose
 * failure mode is an immutable tarball.
 *
 * The copying family was measured, not inferred: planted `COPYING`, `COPYING.md`,
 * `COPYING.old.md` and `copying.txt` all shipped, while `COPYING.md~` did **not**,
 * which confirms npm's `[^~$]` tail is live rather than dead text. `CHANGELOG*` is
 * deliberately absent because npm does not auto-include it: a planted
 * `CHANGELOG.old.md` did not ship.
 *
 * Only the root is covered here. The auto-include is not root-only, but a nested
 * occurrence is already caught by A8c, whose `git ls-files --others` is
 * name-independent.
 */
const NPM_AUTO_INCLUDED_ROOT = [/^README/i, /^LICEN[CS]E/i, /^COPYING/i, /^package\.json$/i]

/** Strings `NOTICE.md` must carry; each one is a claim the license relies on. */
const NOTICE_STRINGS = [
  '## Modifications',
  'modified',
  'oh-my-openagent',
  'code-yeongyu',
  '3c711483856207ef530c09d062fa9077c225debb',
  'SUL-1.0',
  'LICENSE-SUL-1.0.md',
  'free of charge',
  'non-commercial',
  'not affiliated',
  '<!-- mit-scope -->',
  '<!-- sul-scope -->',
  'quoted fragments',
  'case-sensitive',
]

/** The scope blocks' markers, in the order they are declared. */
const SCOPE_MARKERS = [
  ['sul', '<!-- sul-scope -->'],
  ['mit', '<!-- mit-scope -->'],
]

/**
 * The second machine-path marker: the harness home directory name this repository
 * must never mention. Built from parts on purpose, so that this file does not
 * itself contain the literal it forbids — the scan below covers every tracked
 * file, including this one, so a literal here would make the tool fail on itself
 * the moment it is committed.
 */
const HARNESS_HOME_MARKER = '/' + 'DSH' + '-X/'

/**
 * The machine-path pattern: a drive letter, a colon and a separator, with a
 * lookbehind that rejects a preceding word character or the punctuation that
 * appears inside URLs. The lookbehind is load-bearing rather than stylistic: the
 * naive form without it reports the scheme separator of every `https://` URL as a
 * drive letter, and this repository's committed files contain several URLs. It is
 * kept as a regex literal rather than a string so that the file does not carry a
 * quoted example of the shape it forbids.
 */
const MACHINE_PATH = /(?<![A-Za-z0-9+.\-])[A-Za-z]:[\\/]/

/**
 * The second family of machine-local markers: a POSIX home directory and the
 * Windows environment-variable shorthand for one. The drive-letter pattern cannot
 * see either, so without these the scan would be narrower than the claim it
 * supports. A bare tilde is deliberately not a marker, because it occurs in
 * ordinary version ranges such as `~1.0.5`; only the tilde-immediately-followed-
 * by-a-separator form counts, which is why the marker is written as a regex
 * rather than as a quoted example. The Windows marker is assembled from parts for
 * the same reason the harness-home marker is: this file is covered by its own
 * scan.
 */
const POSIX_HOME_PATH = /(?:^|[^A-Za-z0-9._-])(?:\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/|~\/)/
const WINDOWS_HOME_MARKER = '%' + 'USERPROFILE' + '%'

/**
 * The only tracked positions where a machine path is tolerated, one entry per
 * known line, and the reason it is there.
 *
 * These are ten lines of vendored persona prose that name absolute paths from the
 * machine the localization work was done on. They are tolerated for one reason:
 * the personas must stay byte-identical to the source bundle, and Todo 5, the
 * content-fidelity check and the final bundle audit all re-assert that identity,
 * so sanitizing the prose is not available. Byte identity is the harder
 * constraint, so the paths stay and the scan learns about them by name.
 *
 * The list is deliberately enumerated rather than a directory exemption. A blanket
 * exemption over `personas/` would drop this assertion's protection across the
 * largest vendored surface, so a persona could later acquire a new machine path
 * unnoticed. With the list, a new occurrence anywhere still fails, and a stale
 * entry fails too, which is what forces this list to be revisited if the vendored
 * content ever changes.
 *
 * The reasons describe the shape and never reproduce a path, because this file is
 * itself covered by the scan below.
 */
const MACHINE_PATH_ALLOWLIST = [
  { path: 'personas/librarian.md', line: 252, reason: 'illustrative Windows temporary-directory example in a fenced block' },
  { path: 'personas/prometheus.md', line: 361, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 371, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 382, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 398, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 414, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 425, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 441, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/prometheus.md', line: 453, reason: 'the source deployment recovery helper, quoted in an invocation template' },
  { path: 'personas/sisyphus.md', line: 54, reason: 'the source deployment recovery helper, named in the assistant-recovery instruction' },
]

/** The number of tolerated positions; asserted so the list cannot grow silently. */
const MACHINE_PATH_ALLOWLIST_SIZE = 10

/** Does this line carry a machine path, by any of the markers? */
const lineHasMachinePath = (line) =>
  MACHINE_PATH.test(line) || line.includes(HARNESS_HOME_MARKER) || POSIX_HOME_PATH.test(line) || line.includes(WINDOWS_HOME_MARKER)

/**
 * The `@local/` classes, in priority order. A tracked path is assigned to the
 * first class whose `matches` accepts it, so the classes partition the tracked set
 * by construction: every path lands in exactly one, and no path can land in two.
 *
 * `expect` is the required count, or `null` for "report the count, assert nothing".
 */
const LOCAL_CLASSES = [
  {
    id: 'shipped-content',
    description: 'published content that must never name the pre-port package',
    expect: 0,
    matches: (path) =>
      path === 'cordis.patch.yml' ||
      path === 'package.json' ||
      path === 'plan-aware-persona.mjs' ||
      path === 'index.js' ||
      path.startsWith('personas/') ||
      path === 'README.md' ||
      path === 'CHANGELOG.md' ||
      path === 'LICENSE-MIT.md' ||
      path === 'LICENSE-SUL-1.0.md',
  },
  {
    id: 'baseline',
    description: 'the frozen pre-port baseline, which is the pre-port text and therefore carries every occurrence',
    expect: 16,
    matches: (path) => path === 'baseline/cordis.patch.yml',
  },
  {
    id: 'notice',
    description: 'the modification notice, which names the pre-port scope it was re-anchored from',
    expect: 1,
    matches: (path) => path === 'NOTICE.md',
  },
  {
    id: 'tests',
    description: 'test sources, exempt from a count assertion because they exercise the pre-port name deliberately',
    expect: null,
    matches: (path) => path.startsWith('test/') && path.endsWith('.test.mjs'),
  },
  {
    id: 'baseline-readme',
    description: "the baseline sidecar README, which is this repository's own text and ships in the tarball",
    expect: 0,
    matches: (path) => path === 'baseline/README.md',
  },
  {
    id: 'catch-all',
    description: 'every remaining tracked file: reported, not asserted',
    expect: null,
    matches: () => true,
  },
]

/** The class ids, in order; asserted so the list cannot be reordered or extended silently. */
const LOCAL_CLASS_IDS = ['shipped-content', 'baseline', 'notice', 'tests', 'baseline-readme', 'catch-all']

/** The id of the last class, which must be the catch-all. */
const LOCAL_CLASS_CATCH_ALL_ID = 'catch-all'

/** Parse `--flag value` pairs plus the bare `--quiet`; unknown input is a hard error. */
export const parseArgs = (argv) => {
  const flags = {}
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) throw new Error(`unexpected argument: ${token}`)
    const name = token.slice(2)
    if (name === 'quiet') {
      flags.quiet = true
      continue
    }
    if (!['patch', 'manifest', 'notice', 'upstream-license'].includes(name)) {
      throw new Error(`unknown flag: ${token}`)
    }
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`${token} needs a value`)
    flags[name] = value
    index += 1
  }
  return flags
}

/** Read a file as UTF-8, failing with the path in the message. */
const readText = (path) => {
  try {
    return readFileSync(path, 'utf8')
  } catch (cause) {
    throw new Error(`cannot read ${path}: ${cause.message}`)
  }
}

/**
 * Parse the manifest, failing with the path and the flag in the message. A raw
 * parser error names neither the file nor the option that selects it, and the
 * manifest is the input a reader is most likely to have edited by hand.
 */
function parseManifest(path) {
  const text = readText(path)
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new Error(`cannot parse ${path} as JSON: ${cause.message}. Pass --manifest <file> to name a different manifest.`)
  }
}

/** SHA256 of a file's bytes, uppercase hex, failing with the path in the message. */
const fileSha256 = (path) => {
  let buffer
  try {
    buffer = readFileSync(path)
  } catch (cause) {
    throw new Error(`cannot read ${path}: ${cause.message}`)
  }
  return createHash('sha256').update(buffer).digest('hex').toUpperCase()
}

/** Count non-overlapping occurrences of a literal substring. */
const countOf = (text, needle) => text.split(needle).length - 1

/** The tracked path list, or an explicit failure when git cannot provide it. */
function trackedPaths() {
  try {
    return execFileSync('git', ['ls-files'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
  } catch (cause) {
    throw new Error(
      `cannot list the tracked files: run inside a git checkout. The scope mapping, the machine-path ` +
        `scan and the @local/ classes are all defined over the tracked set, so this tool will not ` +
        `silently skip them (git said: ${cause.message.trim()})`,
    )
  }
}

/**
 * Is this path a directory on disk? Used to decide directory-ness for `files[]`
 * entries, which is not a property of the string: `npm pack` treats `"test"` and
 * `"test/"` identically.
 */
function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * Does this `files[]` entry name a directory? Three clauses, and the order is the
 * point — see `DIRECTORY_ENTRIES` for why the tracked tree is not consulted.
 *
 *   1. it ends with `/`, which is npm's own way of spelling a directory;
 *   2. it matches a `DIRECTORY_ENTRIES` entry once the trailing slash is stripped —
 *      the slashless spelling of a known directory, which is the spelling a tampered
 *      manifest is most likely to carry and the one a tracked-tree rule would skip;
 *   3. it is a directory on disk right now, which catches an entry spelled some other
 *      way while the directory exists.
 *
 * Clause 3 is defensive and, against the real gate, unobservable by any acceptance
 * criterion: it can only fire when the directory is present, and when it is present
 * the other two clauses already cover every entry the manifest actually carries. It
 * is kept because it costs nothing and covers a spelling this file has not seen.
 *
 * `root` is passed in rather than read from a module-level constant, because `ROOT` is
 * a local of `main`.
 */
function isDirectoryEntry(entry, root) {
  if (entry.endsWith('/')) return true
  const stripped = entry.replace(/\/+$/, '')
  if (DIRECTORY_ENTRIES.some((directory) => directory.replace(/\/+$/, '') === stripped)) return true
  return isDirectory(join(root, entry))
}

/**
 * The tracked paths under a directory that are also present on disk — the
 * intersection, which is the predicate A19 is built on.
 *
 * Both halves are load-bearing, and each is justified by a different state:
 * **tracked-only** stays green while the index still lists a directory whose files
 * have been removed from disk, and **present-only** would pass on a stray untracked
 * file that is not what the package ships. The intersection is the state `npm pack`
 * actually ships from.
 *
 * `trackedPaths()` shells out to `git ls-files` with **no `cwd`**, so it resolves
 * against the process working directory. That is correct here, because this tool is
 * invoked from the repository root, but a copy of it run from another directory
 * inspects the wrong index and reports a **false pass**.
 *
 * `root` is passed in rather than read from a module-level constant, because `ROOT` is
 * a local of `main`.
 */
function trackedAndPresentPathsUnder(directory, root) {
  // The prefix is built from the directory with its trailing slash stripped, because
  // the entries this is called with are spelled `test/` and `${directory}/` would
  // otherwise yield `test//`, which matches no tracked path and would fail every
  // directory — a false red rather than a false pass, but just as wrong.
  const prefix = `${directory.replace(/\/+$/, '')}/`
  return trackedPaths().filter((path) => path.startsWith(prefix) && existsSync(join(root, path)))
}

/**
 * Untracked paths under a directory, **ignored ones included**.
 *
 * `--exclude-standard` is deliberately absent. It hides ignored files, and an
 * ignored file inside a directory that `files[]` lists still ships, because
 * `npm pack` does not consult `.gitignore` when `files[]` is present. Measured:
 * `.gitignore`'s temporary-directory pattern carries a trailing slash and so
 * matches directories only, and a planted `test/.tmp-probe/x.txt` was ignored by
 * it and still appeared in the tarball. `git ls-files --others -- <dir>` lists
 * both classes, so one invocation covers the whole gap.
 *
 * @param directory - a `files[]` entry ending in a slash.
 */
function untrackedPathsUnder(directory) {
  try {
    return execFileSync('git', ['ls-files', '--others', '--', directory], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
  } catch (cause) {
    throw new Error(
      `cannot list the untracked files under ${directory}: run inside a git checkout, so that a stray ` +
        `file inside a directory this package ships can be detected before it ships (git said: ${cause.message.trim()})`,
    )
  }
}

/** The entries of one scope block, in declaration order. */
function scopeEntries(notice, marker) {
  const start = notice.indexOf(marker)
  if (start < 0) throw new Error(`NOTICE.md has no ${marker} marker`)
  const fenceStart = notice.indexOf('```', start)
  const fenceEnd = notice.indexOf('```', fenceStart + 3)
  if (fenceStart < 0 || fenceEnd < 0) throw new Error(`NOTICE.md has no fenced block after ${marker}`)
  return notice
    .slice(fenceStart + 3, fenceEnd)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
}

/**
 * The match rule exactly as `NOTICE.md` states it: a trailing-slash entry matches
 * every tracked path that starts with that directory prefix, implemented as a
 * literal string prefix rather than a glob, so a dotfile under `test/` matches;
 * anything else matches exactly one path; matching is case-sensitive.
 */
const entryMatches = (entry, path) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry)

/**
 * The heading slug rule GitHub uses, implemented here rather than depended on.
 *
 * The rule, verified against `github-slugger` 2.0.0 — the implementation GitHub's
 * own pipeline uses — on all 38 headings of the four documents with 0 disagreements:
 * lowercase; strip everything that is not a word character, a hyphen or whitespace;
 * keep CJK; spaces to hyphens.
 *
 * Two cases are worth keeping in mind, because they are the ones a naive
 * implementation gets wrong. `Peer 模型` slugs to `peer-模型`: CJK characters are word
 * characters and must survive, and only the ASCII space becomes a hyphen. And
 * `[0.1.0] — 2026-10-11` slugs to `010--2026-10-11`: the brackets and the em dash are
 * stripped, which leaves the two spaces that surrounded the dash adjacent, so they
 * become a double hyphen rather than a single one.
 *
 * The character class is written with Unicode property escapes and a negated set, so
 * "word character" means what it means to the slugger rather than what JavaScript's
 * ASCII-only `\w` would mean. Stripping is done by removing everything that is not
 * kept, which is the slugger's own order of operations.
 *
 * A third clause of the slugger is implemented in `headingSlugs` rather than here:
 * repeated headings are deduplicated by appending `-1`, `-2`. All 38 headings in this
 * repository are unique today, so it cannot bite, but it is implemented so that the
 * gate does not depend on that remaining true.
 */
const slugifyHeading = (text) =>
  text
    .trim()
    .replace(/[^\p{L}\p{N}\p{M}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-')
    .toLowerCase()

/** A `##` or `###` heading, capturing its text and ignoring a closing run of `#`. */
const HEADING_LINE = /^#{2,3}[ \t]+(.*?)[ \t]*#*[ \t]*$/

/** The target of an internal link: `](#…)`, capturing the fragment without the `#`. */
const INTERNAL_LINK = /\]\(#([^)\s]*)\)/g

/**
 * The heading slugs of one document, deduplicated the way the slugger does it, plus
 * the internal anchors its links target.
 *
 * Fenced code blocks are skipped on both sides. A `#` line inside a fence is sample
 * text rather than a heading, and a `](#…)` inside a fence is sample text rather than
 * a link; resolving either would invent a heading the renderer does not produce, or
 * fail a link the renderer never follows.
 */
function documentAnchors(text) {
  const slugs = new Set()
  const seen = new Map()
  const targets = []
  let inFence = false
  for (const line of text.split('\n')) {
    if (/^[ \t]*(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const heading = line.match(HEADING_LINE)
    if (heading !== null) {
      const base = slugifyHeading(heading[1])
      const count = seen.get(base) ?? 0
      seen.set(base, count + 1)
      slugs.add(count === 0 ? base : `${base}-${count}`)
      continue
    }
    for (const match of line.matchAll(INTERNAL_LINK)) targets.push(match[1])
  }
  return { slugs, targets }
}

/** The anchor targets of one document that no heading in that same document resolves. */
const unresolvedAnchors = (text) => {
  const { slugs, targets } = documentAnchors(text)
  return [...new Set(targets.filter((target) => !slugs.has(target)))]
}

function main() {
  const flags = parseArgs(process.argv.slice(2))
  const quiet = flags.quiet === true

  const ROOT = join(import.meta.dirname, '..')
  const PATCH = flags.patch ?? join(ROOT, 'cordis.patch.yml')
  const MANIFEST = flags.manifest ?? join(ROOT, 'package.json')
  const NOTICE = flags.notice ?? join(ROOT, 'NOTICE.md')
  const PERSONAS_DIR = join(ROOT, 'personas')

  const failures = []
  const checks = []
  const record = (id, path, detail) => checks.push({ id, path, detail })
  const fail = (id, path, message) => {
    failures.push(`${id} ${path}: ${message}`)
    checks.push({ id, path, detail: message, ok: false })
  }

  const patchText = readText(PATCH)
  const manifest = parseManifest(MANIFEST)
  const noticeText = readText(NOTICE)
  const packageName = manifest.name

  // A1: the manifest identity.
  if (manifest.name !== EXPECTED.name) fail('A1', MANIFEST, `name is ${JSON.stringify(manifest.name)}, expected ${JSON.stringify(EXPECTED.name)}`)
  if (manifest.version !== EXPECTED.version) fail('A1', MANIFEST, `version is ${JSON.stringify(manifest.version)}, expected ${JSON.stringify(EXPECTED.version)}`)
  if (manifest.private !== false) fail('A1', MANIFEST, `private is ${JSON.stringify(manifest.private)}, expected false`)
  record('A1', MANIFEST, `name=${manifest.name} version=${manifest.version} private=${manifest.private}`)

  // A2: the exports that make the package mountable.
  const exports = manifest.exports ?? {}
  for (const key of ['.', './persona', './cordis.patch.yml', './package.json']) {
    if (typeof exports[key] !== 'string') fail('A2', MANIFEST, `exports[${JSON.stringify(key)}] is missing; the eight persona anchors resolve <pkg>/package.json through createRequire and would throw ERR_PACKAGE_PATH_NOT_EXPORTED`)
  }
  record('A2', MANIFEST, `exports keys: ${Object.keys(exports).join(', ')}`)

  // A3: exactly two self-reference rows — one per preset that mounts the persona plugin
  // (the orchestrator preset and the deep-work preset).
  const selfReference = `name: '${packageName}/persona'`
  const selfReferences = countOf(patchText, selfReference)
  if (selfReferences !== 2) fail('A3', PATCH, `found ${selfReferences} occurrences of ${JSON.stringify(selfReference)}, expected exactly 2`)
  record('A3', PATCH, `${selfReferences} self-reference row(s)`)

  // A4: exactly eight persona anchors, each naming a real, non-empty persona. The deep-work
  // preset reads its persona pair through the persona plugin instead, so it carries no anchor.
  const anchorPattern =
    /process\.getBuiltinModule\('node:path'\)\.join\(process\.getBuiltinModule\('node:path'\)\.dirname\(process\.getBuiltinModule\('node:module'\)\.createRequire\(baseUrl\)\.resolve\('([^']+)\/package\.json'\)\), 'personas', '([^']+)'\)/g
  const personaAnchors = [...patchText.matchAll(anchorPattern)].map((match) => ({ package: match[1], file: match[2] }))
  if (personaAnchors.length !== 8) fail('A4', PATCH, `found ${personaAnchors.length} persona anchor expressions, expected exactly 8`)
  for (const anchor of personaAnchors) {
    if (anchor.package !== packageName) fail('A4', PATCH, `persona anchor for ${anchor.file} resolves ${JSON.stringify(anchor.package)}, expected ${JSON.stringify(packageName)}`)
    const personaPath = join(PERSONAS_DIR, anchor.file)
    if (!existsSync(personaPath)) {
      fail('A4', PATCH, `persona anchor names ${anchor.file}, which does not exist at ${personaPath}`)
      continue
    }
    const bytes = readFileSync(personaPath).length
    if (bytes === 0) fail('A4', personaPath, 'persona file is empty')
  }
  record('A4', PATCH, `${personaAnchors.length} anchor(s): ${personaAnchors.map((a) => a.file).join(', ')}`)

  // A5: files[] covers everything the package ships, and never a bare LICENSE.
  const files = Array.isArray(manifest.files) ? manifest.files : []
  for (const entry of REQUIRED_FILES) {
    if (!files.includes(entry)) fail('A5', MANIFEST, `files[] does not cover ${JSON.stringify(entry)}`)
  }
  if (files.includes('LICENSE')) fail('A5', MANIFEST, 'files[] contains a bare "LICENSE", which would make GitHub badge this SUL-1.0-dominant package as MIT')
  record('A5', MANIFEST, `files[] has ${files.length} entries`)

  // A6: the eleven persona files, with the frozen byte counts.
  const personaFiles = readdirSync(PERSONAS_DIR, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.md')).map((entry) => entry.name)
  const personas = {}
  if (personaFiles.length !== PERSONA_TABLE.length) {
    fail('A6', PERSONAS_DIR, `holds ${personaFiles.length} .md files, expected ${PERSONA_TABLE.length}`)
  }
  for (const [name, expectedBytes] of PERSONA_TABLE) {
    const personaPath = join(PERSONAS_DIR, name)
    if (!existsSync(personaPath)) {
      fail('A6', personaPath, 'missing')
      continue
    }
    const bytes = readFileSync(personaPath).length
    personas[name] = bytes
    if (bytes !== expectedBytes) fail('A6', personaPath, `is ${bytes} bytes, expected ${expectedBytes}`)
  }
  for (const name of personaFiles) {
    if (!PERSONA_TABLE.some(([expected]) => expected === name)) fail('A6', join(PERSONAS_DIR, name), 'unexpected persona file')
  }
  record('A6', PERSONAS_DIR, `${personaFiles.length} persona file(s)`)

  // A7: the license pointer in the manifest.
  if (manifest.license !== EXPECTED.license) fail('A7', MANIFEST, `license is ${JSON.stringify(manifest.license)}, expected ${JSON.stringify(EXPECTED.license)}`)
  record('A7', MANIFEST, `license=${manifest.license}`)

  // A8: the three license documents exist and no bare LICENSE does.
  for (const document of LICENSE_DOCUMENTS) {
    const documentPath = join(ROOT, document)
    if (!existsSync(documentPath)) fail('A8', documentPath, 'missing')
  }
  const bareLicense = join(ROOT, 'LICENSE')
  if (existsSync(bareLicense)) fail('A8', bareLicense, 'a bare LICENSE exists; it would make GitHub badge this SUL-1.0-dominant package as MIT')
  record('A8', ROOT, `license documents: ${LICENSE_DOCUMENTS.join(', ')}`)

  // A8b: the QA probe must not ship. `files[]` covers `test/`, and `npm pack`
  // packs the contents of a listed directory rather than the tracked set, so a
  // leftover probe would be published while every other assertion stayed green.
  // The requirement is recorded in the plan's decisions and nothing enforced it.
  // The check reads the filesystem on purpose: an untracked file still ships.
  for (const relative of FORBIDDEN_SHIPPED_PATHS) {
    const forbiddenPath = join(ROOT, relative)
    if (existsSync(forbiddenPath)) {
      fail('A8b', forbiddenPath, 'exists and would ship, because files[] covers its directory; this path must be removed before packing')
    }
    // Exact-match only: `files[]` legitimately lists `test/`, which covers the
    // probe's directory, so a prefix test here would fire on the required entry.
    if (files.includes(relative)) {
      fail('A8b', MANIFEST, `files[] names ${JSON.stringify(relative)}, which must never ship`)
    }
  }
  record('A8b', ROOT, `${FORBIDDEN_SHIPPED_PATHS.length} forbidden shipped path(s) absent: ${FORBIDDEN_SHIPPED_PATHS.join(', ')}`)

  // A8c: nothing untracked may sit inside a directory that `files[]` lists. A8b
  // closes one name; this closes the class, because a name list cannot enumerate
  // a file nobody has thought of yet. `npm pack` ships the contents of a listed
  // directory and does not consult `.gitignore`, so both untracked classes matter
  // and both are covered by one invocation without `--exclude-standard`.
  //
  // Directory-ness is decided from the filesystem, not from the string suffix: an
  // entry written without a trailing slash is still a directory to `npm pack` —
  // measured, `"test"` and `"test/"` pack identically — so a suffix-only test would
  // leave such an entry unscanned. A5 separately requires the slashed form for the
  // four directories it lists, so today this is defence in depth rather than the
  // only guard, but A8c should not depend on that coupling.
  const listedDirectories = files.filter((entry) => entry.endsWith('/') || isDirectory(join(ROOT, entry)))
  const untrackedUnderListed = listedDirectories.flatMap((directory) => untrackedPathsUnder(directory))
  // The entries above are taken from `files[]` as written, so the same directory can
  // appear more than once when it is spelled more than once — `files: ["test", "test/"]`
  // is two entries naming one directory. That is right for the scan, which must honour
  // every entry as npm would, but wrong for the message: it named the directory once
  // per spelling, so a reader saw `test/, test/` and had to work out that these are one
  // directory and not two. The names are therefore deduplicated for the message only,
  // keeping the first spelling seen so that an entry is still reported as `files[]`
  // writes it. The scan, the paths it inspects and the `git ls-files --others`
  // invocation are all untouched.
  const namedDirectories = []
  const namedSeen = new Set()
  for (const directory of listedDirectories) {
    const key = directory.replace(/\/$/, '')
    if (namedSeen.has(key)) continue
    namedSeen.add(key)
    namedDirectories.push(directory)
  }
  if (untrackedUnderListed.length !== 0) {
    fail(
      'A8c',
      MANIFEST,
      `files[] lists ${namedDirectories.join(', ')}, and these untracked paths sit inside them: ` +
        `${untrackedUnderListed.join(', ')}. npm pack ships the contents of a listed directory, so each of these would be published`,
    )
  }
  record('A8c', MANIFEST, `${namedDirectories.length} listed director(ies) hold no untracked path: ${namedDirectories.join(', ')}`)

  // A8d: the root-level names `npm pack` includes whatever `files[]` says. A8c
  // cannot see these, because they are not inside a listed directory, and the pack
  // step's tracked-set assertion only runs where a tarball is built — which in CI
  // is a clean checkout, so a stray root file would never appear there either. An
  // untracked `LICENSE.old.md` therefore shipped in a tarball with every gate
  // green. Measured, 34 entries to 35.
  const untrackedRoot = untrackedPathsUnder('.').filter((path) => !path.includes('/'))
  const autoIncludedRoot = untrackedRoot.filter((path) => NPM_AUTO_INCLUDED_ROOT.some((pattern) => pattern.test(path)))
  if (autoIncludedRoot.length !== 0) {
    fail(
      'A8d',
      ROOT,
      `these untracked root files match npm's auto-include patterns and would be published whatever files[] says: ` +
        `${autoIncludedRoot.join(', ')}. Remove them, or commit them if they are meant to ship`,
    )
  }
  record('A8d', ROOT, `${untrackedRoot.length} untracked root path(s), none matching npm's auto-include patterns`)

  // A9: the MIT document is a MIT document and carries its scope line.
  const mitPath = join(ROOT, 'LICENSE-MIT.md')
  const mitText = readText(mitPath)
  if (!mitText.includes('Applies to:')) fail('A9', mitPath, 'does not contain "Applies to:"')
  if (!mitText.includes('Permission is hereby granted')) fail('A9', mitPath, 'does not contain the MIT grant sentence')
  if (mitText.includes('SUL')) fail('A9', mitPath, 'mentions SUL, which does not belong in the MIT document')
  record('A9', mitPath, 'MIT body and scope line present')

  // A10: the upstream fingerprint, from whichever source was supplied.
  const licensePath = join(ROOT, 'LICENSE-SUL-1.0.md')
  const licenseText = readText(licensePath)
  const actualLicenseHash = fileSha256(licensePath)
  const fileSource = flags['upstream-license'] ?? (process.env.OMO_UPSTREAM_LICENSE === '' ? undefined : process.env.OMO_UPSTREAM_LICENSE)
  const fingerprintSource = process.env.OMO_UPSTREAM_LICENSE_SHA256 === '' ? undefined : process.env.OMO_UPSTREAM_LICENSE_SHA256

  let licenseHash = 'skipped'
  let licenseHashSource = 'skipped'
  const fileHash = fileSource === undefined ? undefined : fileSha256(fileSource)
  let fingerprintHash
  if (fingerprintSource !== undefined) {
    if (!/^[0-9a-fA-F]{64}$/.test(fingerprintSource)) {
      throw new Error(
        `$OMO_UPSTREAM_LICENSE_SHA256 is not a 64-character hex fingerprint: ${JSON.stringify(fingerprintSource)}. ` +
          'A malformed fingerprint is a hard error, never a silent skip, because skipping it would report success for a check that never ran.',
      )
    }
    fingerprintHash = fingerprintSource.toUpperCase()
  }

  if (fileHash !== undefined && fingerprintHash !== undefined) {
    if (fileHash !== fingerprintHash) {
      fail('A10', fileSource, `the file hashes to ${fileHash} but $OMO_UPSTREAM_LICENSE_SHA256 is ${fingerprintHash}; both sources are present and must agree`)
    }
    if (actualLicenseHash !== fileHash) {
      fail('A10', licensePath, `hashes to ${actualLicenseHash}, expected ${fileHash} (from ${fileSource})`)
    }
    licenseHash = actualLicenseHash === fileHash && fileHash === fingerprintHash ? 'ok' : 'mismatch'
    licenseHashSource = 'file'
  } else if (fileHash !== undefined) {
    if (actualLicenseHash !== fileHash) {
      fail('A10', licensePath, `hashes to ${actualLicenseHash}, expected ${fileHash} (from ${fileSource})`)
      licenseHash = 'mismatch'
    } else {
      licenseHash = 'ok'
    }
    licenseHashSource = 'file'
  } else if (fingerprintHash !== undefined) {
    if (actualLicenseHash !== fingerprintHash) {
      fail('A10', licensePath, `hashes to ${actualLicenseHash}, expected ${fingerprintHash} (from $OMO_UPSTREAM_LICENSE_SHA256)`)
      licenseHash = 'mismatch'
    } else {
      licenseHash = 'ok'
    }
    licenseHashSource = 'fingerprint'
  }
  record('A10', licensePath, `licenseHash=${licenseHash} licenseHashSource=${licenseHashSource} actual=${actualLicenseHash}`)

  // A11: the upstream terms must not claim MIT. Case-sensitive on purpose: the
  // word "Limitations" contains a lowercase "mit".
  if (licenseText.includes('MIT')) fail('A11', licensePath, 'contains the uppercase substring "MIT"; the upstream terms are SUL-1.0, not MIT')
  record('A11', licensePath, 'no uppercase "MIT" substring')

  // A12: the modification notice carries every claim the license relies on.
  const missingNoticeStrings = NOTICE_STRINGS.filter((needle) => !noticeText.includes(needle))
  if (missingNoticeStrings.length !== 0) fail('A12', NOTICE, `missing: ${missingNoticeStrings.join(', ')}`)
  record('A12', NOTICE, `${NOTICE_STRINGS.length - missingNoticeStrings.length}/${NOTICE_STRINGS.length} required strings present`)

  // A13: the scope mapping covers every tracked path, exactly once.
  const tracked = trackedPaths()
  const scopeBlocks = SCOPE_MARKERS.map(([id, marker]) => ({ id, marker, entries: scopeEntries(noticeText, marker) }))
  const licenseTexts = ['LICENSE-MIT.md', 'LICENSE-SUL-1.0.md']
  for (const path of tracked) {
    if (licenseTexts.includes(path)) continue
    const matched = scopeBlocks.filter((block) => block.entries.some((entry) => entryMatches(entry, path)))
    if (matched.length !== 1) {
      fail(
        'A13',
        path,
        matched.length === 0
          ? 'matches no scope block in NOTICE.md'
          : `matches ${matched.length} scope blocks (${matched.map((block) => block.id).join(', ')}), expected exactly one`,
      )
    }
  }
  // A13 also asserts the mapping is *correct*, not merely exhaustive. Coverage
  // alone would stay green if the two blocks' contents were swapped, or if a
  // single entry moved from one block to the other, and either mistake
  // misdeclares that file's licence.
  //
  // Every entry of both blocks is therefore pinned by name, not by a
  // representative path. A representative leaves the remaining entries free to
  // move: with five anchors for the MIT block's ten entries, moving `NOTICE.md`
  // into the sul block kept coverage at exactly one per path and kept every
  // anchor holding, while the shipped notice declared this repository's own text
  // to be upstream SUL-1.0 content. The path-level anchors below are kept as well,
  // because they assert a different property: that the prefix entries actually
  // cover a real file inside them.
  const EXPECTED_SCOPE = {
    sul: ['personas/', 'cordis.patch.yml', 'plan-aware-persona.mjs', 'index.js', 'baseline/cordis.patch.yml'],
    mit: ['tools/', 'test/', '.github/', 'baseline/README.md', 'package.json', 'caveman-autoload.mjs', 'tool-gate.mjs', 'skills/', '.gitignore', '.gitattributes', 'README.md', 'CHANGELOG.md', 'NOTICE.md'],
  }
  // The two anchor lists below carry a property the entry-set comparison above does
  // not: each path here is checked against both blocks, so a path that is covered by
  // the block it should not be in fails as well as one that is missing from the block
  // it should be in. Each list carries one anchor per entry of its `EXPECTED_SCOPE`
  // counterpart — ten mit anchors for the ten mit entries before this package shipped
  // its own module and skill, thirteen now — and a directory entry is anchored by a real
  // path inside it, so the prefix is proven to cover something rather than to exist.
  const SUL_ANCHORS = ['baseline/cordis.patch.yml', 'cordis.patch.yml', 'plan-aware-persona.mjs', 'index.js', 'personas/atlas.md']
  const MIT_ANCHORS = ['README.md', 'CHANGELOG.md', 'package.json', 'caveman-autoload.mjs', 'tool-gate.mjs', 'skills/caveman-ultra/SKILL.md', 'tools/check-package.mjs', 'test/parse-args.test.mjs', '.github/workflows/ci.yml', '.gitignore', '.gitattributes', 'baseline/README.md', 'NOTICE.md']
  const blockFor = (id) => scopeBlocks.find((block) => block.id === id)
  const blockCovers = (block, path) => block.entries.some((entry) => entryMatches(entry, path))
  for (const [id, expected] of Object.entries(EXPECTED_SCOPE)) {
    const actual = blockFor(id).entries
    const missing = expected.filter((entry) => !actual.includes(entry))
    const extra = actual.filter((entry) => !expected.includes(entry))
    if (missing.length !== 0) fail('A13', NOTICE, `the ${id}-scope block does not name ${missing.join(', ')}`)
    if (extra.length !== 0) fail('A13', NOTICE, `the ${id}-scope block names ${extra.join(', ')}, which the frozen mapping does not put there`)
  }
  for (const path of SUL_ANCHORS) {
    if (!blockCovers(blockFor('sul'), path)) fail('A13', NOTICE, `${path} is upstream-derived content but the sul-scope block does not cover it`)
    if (blockCovers(blockFor('mit'), path)) fail('A13', NOTICE, `${path} is upstream-derived content but the mit-scope block claims it`)
  }
  for (const path of MIT_ANCHORS) {
    if (!blockCovers(blockFor('mit'), path)) fail('A13', NOTICE, `${path} is this repository's own content but the mit-scope block does not cover it`)
    if (blockCovers(blockFor('sul'), path)) fail('A13', NOTICE, `${path} is this repository's own content but the sul-scope block claims it`)
  }
  record('A13-scope', NOTICE, `${EXPECTED_SCOPE.sul.length} sul entr(ies) and ${EXPECTED_SCOPE.mit.length} mit entr(ies) pinned by name; ${SUL_ANCHORS.length} + ${MIT_ANCHORS.length} path anchor(s) resolved against them`)
  record('A13', NOTICE, `${tracked.length} tracked path(s) classified against ${scopeBlocks.length} block(s)`)

  // A14: no machine path in any tracked file, including this one, except at the
  // enumerated tolerated positions. Three things are asserted, so the gate is
  // visible rather than vacuous: the allowlist has exactly the expected size, every
  // allowlist entry actually matches at its stated path and line (a stale entry
  // fails), and no other match exists anywhere in the tracked set.
  if (MACHINE_PATH_ALLOWLIST.length !== MACHINE_PATH_ALLOWLIST_SIZE) {
    fail('A14', join(ROOT, 'tools', 'check-package.mjs'), `the tolerated-position list has ${MACHINE_PATH_ALLOWLIST.length} entries, expected ${MACHINE_PATH_ALLOWLIST_SIZE}`)
  }
  const tolerated = new Set(MACHINE_PATH_ALLOWLIST.map((entry) => `${entry.path}:${entry.line}`))
  const toleratedSeen = new Set()
  let machinePathMatches = 0
  for (const path of tracked) {
    const lines = readText(path).split('\n')
    lines.forEach((line, index) => {
      if (!lineHasMachinePath(line)) return
      machinePathMatches += 1
      const key = `${path}:${index + 1}`
      if (tolerated.has(key)) {
        toleratedSeen.add(key)
        return
      }
      fail('A14', path, `line ${index + 1} carries a machine path: ${line.trim()}`)
    })
  }
  for (const entry of MACHINE_PATH_ALLOWLIST) {
    const key = `${entry.path}:${entry.line}`
    if (!toleratedSeen.has(key)) {
      fail('A14', join(ROOT, entry.path), `the tolerated-position list entry for line ${entry.line} (${entry.reason}) no longer matches; the list is stale and must be revisited`)
    }
  }
  record('A14', ROOT, `${tracked.length} tracked file(s) scanned, ${machinePathMatches} machine-path match(es), ${MACHINE_PATH_ALLOWLIST.length} tolerated position(s), ${MACHINE_PATH_ALLOWLIST.length - toleratedSeen.size} stale entr(ies)`)
  record('A14-allowlist', join(ROOT, 'tools', 'check-package.mjs'), `size=${MACHINE_PATH_ALLOWLIST.length} matched=${toleratedSeen.size} tolerated=${[...tolerated].join(', ')}`)

  // A15: the @local/ classes partition the tracked set. Assignment is first-match
  // over a priority-ordered list, so a path cannot land in two classes and cannot
  // land in none. Three things are asserted beyond the per-class counts: the class
  // list has exactly the declared ids in the declared order, no path matches more
  // than one specific class (an overlap would silently change which expectation
  // applies), and the catch-all is last and unique.
  const classIds = LOCAL_CLASSES.map((candidate) => candidate.id)
  if (classIds.join(',') !== LOCAL_CLASS_IDS.join(',')) {
    fail('A15', join(ROOT, 'tools', 'check-package.mjs'), `the class list is [${classIds.join(', ')}], expected [${LOCAL_CLASS_IDS.join(', ')}]`)
  }
  const localCounts = {}
  for (const path of tracked) {
    const specific = LOCAL_CLASSES.filter((candidate) => candidate.id !== LOCAL_CLASS_CATCH_ALL_ID && candidate.matches(path))
    if (specific.length > 1) {
      fail('A15', path, `matches ${specific.length} specific @local/ classes (${specific.map((candidate) => candidate.id).join(', ')}); the specific classes must be disjoint`)
    }
    const klass = specific.length === 1 ? specific[0] : LOCAL_CLASSES.find((candidate) => candidate.id === LOCAL_CLASS_CATCH_ALL_ID)
    if (klass === undefined) {
      fail('A15', path, 'belongs to no @local/ class, which means the class list no longer covers the tracked set')
      continue
    }
    const count = countOf(readText(path), '@local/')
    if (localCounts[klass.id] === undefined) localCounts[klass.id] = {}
    localCounts[klass.id][path] = count
    if (klass.expect !== null && count !== klass.expect) {
      fail('A15', path, `class ${klass.id} expects ${klass.expect} "@local/" occurrence(s) (${klass.description}), found ${count}`)
    }
  }
  const portPatchPath = 'tools/port-patch.mjs'
  const portPatchCount = localCounts['catch-all']?.[portPatchPath]
  if (portPatchCount === undefined) fail('A15', join(ROOT, portPatchPath), 'is not in the catch-all class')
  else if (portPatchCount < 1) fail('A15', join(ROOT, portPatchPath), `carries ${portPatchCount} "@local/" occurrence(s); the port tool must name the pre-port package at least once`)
  record('A15', ROOT, `${tracked.length} tracked path(s) partitioned into ${LOCAL_CLASSES.length} classes`)

  // A16: the patch's shape, counted as substrings because the rows are indented.
  const patchLines = patchText.split('\n').length - (patchText.endsWith('\n') ? 1 : 0)
  if (patchLines !== 1146) fail('A16', PATCH, `has ${patchLines} lines, expected 1146`)
  const idRows = countOf(patchText, '- id:')
  if (idRows !== 198) fail('A16', PATCH, `has ${idRows} "- id:" occurrences, expected 198 (counted as a substring: the rows are indented, so an anchored pattern reports 0)`)
  record('A16', PATCH, `${patchLines} line(s), ${idRows} "- id:" occurrence(s)`)

  // A17: the three modules the package copies out of this repository, pinned by
  // content hash. A4 asserts only that each exists and is non-empty, so until
  // this assertion existed a formatter, an editor or a stray write could change
  // either file's bytes with every gate still green.
  //
  // A byte count is deliberately **not** used here, although A6 uses one for the
  // personas. A count is length-sensitive only: a swapped character, a changed
  // identifier or a reordered token leaves the length identical and the file
  // semantically different, and that is exactly the class of edit a formatter
  // makes to a `.mjs`. Measured: XOR-ing one byte of `plan-aware-persona.mjs`
  // leaves it at 3720 bytes and changes its hash, so a count would have stayed
  // green where the hash below goes red.
  //
  // The values are frozen, not derived: they are the SHA256 of the files as
  // committed. `index.js` and `caveman-autoload.mjs` are recorded with the command
  // that produced them in `.dsh/evidence/task-1-content-gate.txt`;
  // `plan-aware-persona.mjs` was re-pinned when its persona file names became
  // plugin config, with the measurement in `.dsh/evidence/task-15-qa-happy.md`.
  // `fileSha256` reads bytes rather than text on purpose, so a line-ending or
  // encoding change is caught too.
  const GATED_MODULES = [
    ['index.js', 'A32DF6CA6466FF522C972932A84A5D1AA43E212B0CD2B1E0E29DD4ACF4908F44'],
    ['plan-aware-persona.mjs', '319FDEBD1F2324FCC89696E2CCB1EE91DFDD0510DF48F77084E94D578D4ADEAE'],
    ['caveman-autoload.mjs', 'B23B0835C854BF5D4FC1417B68E4543C89389C059D313B8A7E39E1D040EFE51C'],
  ]
  const gatedHashes = []
  for (const [moduleName, expectedHash] of GATED_MODULES) {
    const modulePath = join(ROOT, moduleName)
    const actualHash = fileSha256(modulePath)
    gatedHashes.push(`${moduleName} ${actualHash}`)
    if (actualHash !== expectedHash) {
      fail(
        'A17',
        modulePath,
        `hashes to ${actualHash}, expected ${expectedHash}; ${moduleName} ships to consumers and must stay byte-identical to the reviewed copy`,
      )
    }
  }
  record('A17', ROOT, `${GATED_MODULES.length} gated module(s): ${gatedHashes.join(', ')}`)

  // A18: every internal `](#…)` anchor resolves to a heading in the same document.
  //
  // Both sides are derived from each document separately. That is the whole point:
  // the English and Chinese READMEs carry the same two badge links, and the English
  // headings `Peer model` / `License` resolve them while the Chinese headings
  // `Peer 模型` / `许可` do not. A check that searched the repository for the anchor
  // text, or that pooled all headings into one set, would see the English document
  // satisfy both links and stay green on the broken Chinese pair — which is exactly
  // the defect this assertion exists to catch. Neither known-bad anchor is named
  // anywhere in this file; the assertion finds them by resolving, not by looking.
  //
  // The failure names every unresolved anchor verbatim, because a reader needs the
  // fragment to fix the link, and reports the documents it examined on success so
  // that a document silently dropped from the list is visible.
  const anchorReports = []
  for (const documentName of ANCHOR_DOCUMENTS) {
    const documentPath = join(ROOT, documentName)
    const text = readText(documentPath)
    const { slugs, targets } = documentAnchors(text)
    const unresolved = [...new Set(targets.filter((target) => !slugs.has(target)))]
    if (unresolved.length !== 0) {
      fail(
        'A18',
        documentPath,
        `these internal anchor(s) resolve to no heading in the same document: ${unresolved.join(', ')}. ` +
          `Each one is a link the reader can click and land nowhere; fix the link or add the heading it names`,
      )
    }
    anchorReports.push(
      targets.length === 0
        ? `${documentName} (no internal anchors, ${slugs.size} heading slug(s))`
        : `${documentName} (${targets.length} anchor(s) resolved, ${slugs.size} heading slug(s))`,
    )
  }
  record('A18', ROOT, `internal anchors checked: ${anchorReports.join('; ')}`)

  // A19: every `files[]` entry naming a directory resolves to a tracked path on disk.
  //
  // A5 (`:597`) is a containment check — `files.includes(entry)` — and never asks
  // whether the entry resolves to anything. That is the hole this closes. Measured:
  // `git rm -r test` with `"test/"` still in `files[]` leaves A5 satisfied and A14
  // reading nothing, because the files left the *index*; the tool exits **0** with
  // `verdict: OK` while `npm pack` ships 28 entries instead of 34. A package can lose
  // a whole directory in silence.
  //
  // What it proves: at least one path under the directory is both tracked and present
  // on disk. What it does **not** prove: that the directory holds anything beyond that
  // one path, nor that its contents match what `files[]` implies. It also does **not**
  // cover a `files[]` entry naming a missing *file* — the known files are covered
  // elsewhere (A4/A6 the personas, A17 the two copied modules, A9/A12/A13/A15 the
  // licence documents and the patch), and an entry for a file nobody asserts on would
  // still pass here.
  //
  // Every directory entry is named in the success record, so an entry silently dropped
  // from the covered set is visible — the same reasoning `ANCHOR_DOCUMENTS` documents
  // for A18.
  const directoryEntries = files.filter((filesEntry) => isDirectoryEntry(filesEntry, ROOT))
  const directoryReports = []
  for (const directory of directoryEntries) {
    const resolving = trackedAndPresentPathsUnder(directory, ROOT)
    if (resolving.length === 0) {
      fail(
        'A19',
        MANIFEST,
        `files[] entry ${JSON.stringify(directory)} names a directory with no tracked path present on disk. ` +
          `Either it is untracked, or its files have been removed from the working tree — the package would ` +
          `ship without them while the containment check above stays satisfied`,
      )
    }
    directoryReports.push(`${directory} (${resolving.length})`)
  }
  record('A19', MANIFEST, `files[] directories resolved: ${directoryReports.join(', ')}`)

  if (failures.length !== 0) {
    process.stderr.write(`check-package: ${failures.length} assertion failure(s):\n  - ${failures.join('\n  - ')}\n`)
    process.exitCode = 1
    return
  }

  const report = {
    verdict: 'OK',
    checks,
    personaAnchors,
    selfReferences,
    personas,
    license: manifest.license,
    licenseHash,
    licenseHashSource,
    localCounts,
  }
  if (!quiet) process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

/**
 * Run only when this module is the process entry point.
 *
 * Without this guard, importing the module — which the unit tests do, to reach
 * `parseArgs` — would also run the whole check and print its report during the
 * test run. The tool's behaviour when it is actually executed is unchanged; only
 * the import path is quietened.
 */
const isEntryPoint = () => process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (isEntryPoint()) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`check-package: ${error.message}\n`)
    process.exitCode = 1
  }
}
