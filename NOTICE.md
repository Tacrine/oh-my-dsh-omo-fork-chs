# NOTICE

This repository is the **chs** fork, a fork of the upstream project **oh-my-opencode** (also
published as **oh-my-openagent**). It is **not affiliated with, endorsed by, or sponsored
by** the upstream project or its author. The upstream names, logos and trademarks belong to
their owners, and nothing in this repository implies any affiliation with, or endorsement
by, the upstream project.

## This software has been modified

**The content in this repository is a modified copy of the upstream project's content.**
This is a prominent notice, required by the upstream license, stating that the software has
been modified. The modifications are listed in the `## Modifications` section below.

## Modifications

The changes made to the upstream content, relative to upstream commit
`3c711483856207ef530c09d062fa9077c225debb`, are:

1. **The persona prose was translated into Simplified Chinese.** The eleven persona
   documents under `personas/` were translated from the upstream English originals. The
   translation is a derivative work of the upstream text, not an independent work.
2. **The leading `<dsh_environment_note>` block was removed** from every persona document,
   and **the `## Tool Mapping` table was replaced** by a short Chinese `## DSH 工具速查`
   list. The upstream English persona documents contain 22 occurrences of
   `dsh_environment_note` and 33 occurrences of `Tool Mapping`; this repository's persona
   documents contain zero occurrences of either, and 11 occurrences of `DSH 工具速查`.
3. **Tool names were rewritten to DSH tool names**, so that the persona documents instruct
   the agent using the tools this harness actually exposes.
4. **The multimodal subagent's machine-local `agentOptions` route does not ship here.** The
   upstream content carried a machine-local `provider` and `model` route for the multimodal
   subagent; that route is not portable, and this repository's bundle carries no
   `agentOptions` row at all.
5. **The declaration anchor was re-anchored from `@local/dsh-preset-omo-fork-chs` to this
   package.** The bundle patch's plugin self-reference and its nine persona path anchors
   previously pointed at a machine-local package name; they now resolve through this
   package's own name and its `package.json`, so the bundle installs from a registry instead
   of from one machine's local profile.
6. **The bundle was repackaged as a DSH Cordis bundle.** The packaging shape changed from a
   private local dependency into a publishable package with a Cordis patch, a package
   manifest, and tools that generate and verify the patch.
7. **`index.js` and `plan-aware-persona.mjs` were copied unchanged** from the bundle this
   fork was derived from. They carry no translation and no functional change.
8. **The vendored persona prose was made machine-path portable.** Ten lines across three
   persona documents used to name absolute paths from the machine the localization work was
   done on: one illustrative Windows temporary-directory example, and nine invocations of a
   local helper script that lives under the harness home directory. All ten now carry
   portable placeholders instead — `<DSH_X_HOME>` for the helper script path and
   `<临时目录>` for the temporary-directory example — so no committed file names a machine
   absolute path. The machine-path scan applies zero tolerance: the list of exempt positions
   it used to accept was drained from ten entries to empty, and the gate fails on any new
   occurrence anywhere and also fails if a listed position is no longer needed. The personas
   are no longer required to match the upstream content byte for byte: each persona's byte
   count is pinned to its measured size, and the pruning fingerprints in
   `test/persona-pruning.test.mjs` describe the reconstructed original of the edited prose.
   The paths are not reproduced here because this document is itself covered by that scan.

9. **A tool gate makes MCP servers opt-in, per workspace, inside the omo-fork preset.** The
   bundle mounts a new `tool-gate` module (this repository's own work, MIT-licensed) in the
   preset's plugin list, where a per-agent scope is available. The gate reads the MCP
   inventory from the bundle's `@deepseek-ai/dsh-mcp-client` loader entries — each entry's
   `config.serverName`, falling back to the entry id when that key is absent, and skipping
   `disabled: true` entries — and keeps every one of their tools masked by default. Which
   servers a workspace may use is workspace-local: `<cwd>/.dsh/mcp-servers.json` carries
   `allow` and `deny` lists, `deny` wins, and a missing file or an empty `allow` means no
   MCP server is available at all. The model lifts the mask one server at a time through
   the `list_mcp_servers`, `enable_mcp` and `disable_mcp` tools; an enable takes effect from
   the next step, and a hand edit to the config file is picked up on the next such tool
   call. A server that is configured but not connected is still listed, with
   `connected: false`. The mask is applied per agent rather than from the plugin's own
   context, because a preset is mounted once and shared by every session. The re-entry
   guard, signature deduplication and per-agent child mount follow the same pattern as
   `dsh-skill-mcp-panel`'s `tool-filter` (MIT-licensed); the concept is reused, not the code.
   In DSH 0.4, tool-gate uses only the public `tools.getAll`, `tools.restrict` and `tools.guard`
   APIs: it lifts its own restriction before reading the raw inventory, re-applies the mask before
   dispatch, and refuses any `mcp__` call that is not for a configured, workspace-allowed,
   session-enabled server; the guard covers direct calls, PTC nested calls and the on-demand
   `mcp__server__load_tools` entry. ptc-mode-gate filters PTC MCP bindings from the same
   per-agent policy, and no new Cordis service is registered for this handoff.

10. **The persona documents were pruned.** Only classified tool-reference lines were removed. Delegation examples and mixed responsibility, permission, and recovery instructions were retained.

11. **Every subagent preset mounts the point-to-point messaging plugin, without
    `interrupt_agent`.** The eight subagent presets this bundle declares — `omo-explore`,
    `omo-librarian`, `omo-oracle`, `omo-momus`, `omo-metis`, `omo-sisyphus-junior`,
    `omo-hephaestus` and `omo-multimodal-looker` — each carry one
    `@deepseek-ai/dsh-tool-subagent-control` row configured `interrupt: false`. That single
    configuration field registers `send_message`, `list_agents` and `wait_agent` while
    omitting the `interrupt_agent` schema, so a subagent can address a sibling in the same
    tree directly instead of routing through the session agent, and interruption stays
    ancestor-only — which is also why the field is sound: none of these eight presets
    declares a spawn row, so none of them has a descendant to interrupt. The two presets
    that do create descendants, `omo-fork-chs` and `omo-sisyphus`, keep the plugin's
    default `interrupt: true` and are unchanged. The comment block above the preset
    declarations in `cordis.patch.yml` was rewritten to state this, and
    `test/subagent-control-mount.test.mjs` pins the row count, the four-line shape, the
    indentation and the leaf invariant.

## Attribution

- Upstream project: **oh-my-opencode**, also published as **oh-my-openagent**
- Upstream repository: https://github.com/code-yeongyu/oh-my-openagent
- Upstream author: **YeonGyu-Kim (code-yeongyu)**
- Upstream commit this content is derived from: `3c711483856207ef530c09d062fa9077c225debb`
- Upstream version at that commit: **5.0.1**

## License scope

This repository is dual-licensed, and the scope of each license is declared below in a
machine-readable form. The licenses are not alternatives you may choose between: each file
is covered by exactly one of them, as the mapping states.

**Match rule.** The two blocks below are the authoritative mapping. Each block contains one
entry per line, and each entry is either a repository-relative path or a directory prefix.
An entry that ends in `/` matches every tracked path that starts with that directory prefix.
Any other entry matches exactly one path. Matching is **case-sensitive**. Every tracked path
must match exactly **one** block. An entry that currently matches no tracked file is allowed;
later work in this repository creates those files. The direction of the mapping is one way
only, from a tracked path to the block that covers it.

The terms of the upstream license are **not** reproduced here. They live in
`LICENSE-SUL-1.0.md`, which is the byte-for-byte copy of the upstream terms.

<!-- sul-scope -->
```
personas/
cordis.patch.yml
plan-aware-persona.mjs
index.js
baseline/cordis.patch.yml
```

<!-- mit-scope -->
```
tools/
test/
.github/
baseline/README.md
package.json
caveman-autoload.mjs
tool-gate.mjs
ptc-mode.mjs
ptc-mode-gate.mjs
lib/caveman/catalog.mjs
lib/caveman/activation.mjs
lib/sisyphus-root-goal.mjs
skills/
.gitignore
.gitattributes
README.md
CHANGELOG.md
NOTICE.md
```

### Scope of the upstream Sustainable Use License 1.0

Everything in the `sul-scope` block above is a derivative work of upstream content, and it
is licensed under the **Sustainable Use License 1.0**, whose full terms are in
`LICENSE-SUL-1.0.md`. In particular, the upstream terms allow you to use, copy, distribute,
make available, and prepare derivative works of that content only for your own internal
business purposes or for non-commercial or personal use, and they allow you to distribute it
or provide it to others only if you do so free of charge for non-commercial purposes. The
upstream license is **not sublicensable**, which is why the license covering the files we
authored ourselves cannot be extended over the upstream-derived files.

The Sustainable Use License 1.0 is a **source-available** license. It is **not** an
open-source license approved by the Open Source Initiative, and this repository does not
claim otherwise.

### Scope of the MIT license

Everything in the `mit-scope` block above is our own work and is licensed under the **MIT**
license, whose full text is in `LICENSE-MIT.md`.

One carve-out applies to that block: the files under `tools/` and `test/` are our own work
and are licensed under MIT, but they embed verbatim fragments of the upstream bundle patch
expressions, quoted so that the patch can be generated and verified. Those quoted fragments
remain subject to the upstream **SUL-1.0** terms and are not relicensed by the MIT license
that covers the surrounding code.

## Distribution terms

This package is distributed **free of charge** and for **non-commercial** purposes only.
You may not sell it, resell it, charge for access to it, or place it behind a paywall or any
other paid gate. Redistributing it is permitted only if you do so free of charge and for
non-commercial purposes, and only if the terms in `LICENSE-SUL-1.0.md` travel with every
copy you pass on.

## Terms travel with copies

`LICENSE-SUL-1.0.md` holds the upstream Sustainable Use License 1.0 terms verbatim. The
upstream terms require that anyone who receives a copy of any part of the upstream-derived
content from you also receives a copy of those terms. Any copy, mirror, fork, package or
archive of this repository, or of any part of its upstream-derived content, must therefore
include `LICENSE-SUL-1.0.md` alongside it. Removing that file, or replacing it with a
different license, would break the terms under which this content may be used and
distributed at all.

## Files

- `LICENSE-MIT.md` covers our own work, as mapped above.
- `LICENSE-SUL-1.0.md` is the verbatim copy of the upstream terms, and covers the
  upstream-derived content, as mapped above.
- `NOTICE.md` is this file: the modification notice, the attribution, and the
  machine-readable license scope mapping.
