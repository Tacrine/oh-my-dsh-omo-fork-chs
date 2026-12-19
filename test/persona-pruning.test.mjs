import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Invert only the reviewed deletions. Every retained byte must reconstruct the
// frozen source fingerprint, even in a shallow checkout without local evidence.
const deleted = [
  "- 读取文件：`read`\n- 检索文件：`grep` / `glob`\n- 执行命令：`bash`（Windows 会话亦可用 `pwsh`）\n- 联网检索：`web_fetch` / `web_search`\n- 写入文件：`write` / `edit`\n- 派子代理：具名 `subagent_<name>`（explore → `subagent_explore` 等）\n- 待办清单：`todo_write`\n- 静态诊断：`lsp`\n- 加载技能：`skill(name=\"...\")`\n",
  "- **语义检索**（定义、引用）：`grep` + `read`\n- **结构模式**（函数形态、类结构）：用能识别模式的查询做 `grep`\n- **文本模式**（字符串、注释、日志）：`grep`\n- **文件模式**（按名称/扩展名查找）：`glob`\n",
  "- 读取文件：`read`\n- 检索文件：`grep` / `glob`\n- 执行命令：`bash`（Windows 会话亦可用 `pwsh`）\n- 联网检索：`web_fetch` / `web_search`\n- 写入文件：`write` / `edit`\n- 派子代理：具名 `subagent_<name>`（见上）\n- 待办清单：`todo_write`\n- 加载技能：`skill(name=\"...\")`\n",
  "### 按用途划分的主要工具\n\n- **查文档 URL**：`web_search` —— `\"library official documentation\"`\n- **Sitemap 发现**：`web_fetch` —— `web_fetch(docs_url + \"/sitemap.xml\")` 以理解文档结构\n- **读文档页**：`web_fetch` —— `web_fetch(specific_doc_page)` 做定向查文档\n- **最新信息**：`web_search` —— `\"query [current year]\"`\n- **快速代码检索**：经 `web_search` 或经 `pwsh` 的 `gh` 做 GitHub 代码检索 —— 按需给 query、language、regexp\n- **深度代码检索**：经 `bash` / `pwsh` 的 gh CLI —— `gh search code \"query\" --repo owner/repo`\n- **Clone repo**：经 `bash` / `pwsh` 的 gh CLI —— `gh repo clone owner/repo ${TMPDIR:-/tmp}/name -- --depth 1`\n- **Issues/PRs**：gh CLI —— `gh search issues/prs \"query\" --repo owner/repo`\n- **查看 Issue/PR**：gh CLI —— `gh issue/pr view <num> --repo owner/repo --comments`\n- **Release 信息**：gh CLI —— `gh api repos/owner/repo/releases/latest`\n- **Git 历史**：git —— `git log`、`git blame`、`git show`\n- **clone 之后的本地文件**：`read`、`grep`、`glob`\n\n",
  "- explore → `subagent_explore`\n- librarian → `subagent_librarian`\n- oracle → `subagent_oracle`\n- metis → `subagent_metis`\n- momus → `subagent_momus`\n- hephaestus → `subagent_hephaestus`\n- sisyphus-junior → `subagent_sisyphus_junior`\n- multimodal-looker → `subagent_multimodal_looker`\n"
]
const frozen = {
  "atlas.md": {
    "bytes": 41640,
    "sha256": "dfa300e1efd618fa7ae9f92f5a68f38762a2e0be2c780a5a0c395282f4d35456",
    "insertions": [
      [
        40641,
        0
      ]
    ]
  },
  "explore.md": {
    "bytes": 4722,
    "sha256": "73307ec3056feafe0e0f0a11a7ad18e80667f14592f79bdb6c63b1c145bf8181",
    "insertions": [
      [
        2718,
        1
      ],
      [
        3011,
        2
      ]
    ]
  },
  "hephaestus.md": {
    "bytes": 23411,
    "sha256": "ffba7e31e2307dc00516ff968da8e490eca8ffcbb57ca6c4e2ab996a78d5ddaf",
    "insertions": [
      [
        21353,
        2
      ]
    ]
  },
  "librarian.md": {
    "bytes": 11498,
    "sha256": "0ad0650864c12ff2acc6f1834fcd2fd12fdba4f900b65fff9b8b95b52a173bd6",
    "insertions": [
      [
        6846,
        3
      ],
      [
        8940,
        2
      ]
    ]
  },
  "metis.md": {
    "bytes": 10419,
    "sha256": "0656a4da82e95efab4066ae4eac714cc46a2516c77078208a9dcd659124986d9",
    "insertions": [
      [
        8975,
        2
      ]
    ]
  },
  "momus.md": {
    "bytes": 8451,
    "sha256": "b5fc63874f1a1f1bb54b280b3f36870ac04041af4d728bcc17640bc6c67a0b4b",
    "insertions": [
      [
        7007,
        2
      ]
    ]
  },
  "multimodal-looker.md": {
    "bytes": 3593,
    "sha256": "fe9f2b3e131e563b81e606e438a9526ab049778052ac5a6f5f455a4092bc600b",
    "insertions": [
      [
        2149,
        2
      ]
    ]
  },
  "oracle.md": {
    "bytes": 7700,
    "sha256": "6bcc1f003c530bf768752638530eb41689ab99c29c3ba21b55ce4b67487c3727",
    "insertions": [
      [
        6256,
        2
      ]
    ]
  },
  "prometheus.md": {
    "bytes": 50165,
    "sha256": "870973894af73bcbeff75bea6360896c92701cc2c63e42663b7261c523797e09",
    "insertions": [
      [
        48361,
        2
      ]
    ]
  },
  "sisyphus-junior.md": {
    "bytes": 4018,
    "sha256": "950e9d2b8f457ab7334627104094a1b0206196bc87096d074dd7182e5e78ab52",
    "insertions": [
      [
        2574,
        2
      ]
    ]
  },
  "sisyphus.md": {
    "bytes": 30413,
    "sha256": "96f743b39d801c931582a6220d9dcd9a7aadcff8d9df62de9328a29899b052ac",
    "insertions": [
      [
        28241,
        2
      ],
      [
        28461,
        4
      ]
    ]
  }
}
const protectedAtlas = {"call":[3625,3692],"mixed":[40641,41273],"duty":[40425,40497]}
const directory = new URL('../personas/', import.meta.url)
const bytes = name => readFileSync(new URL(name, directory))

function verify(name, result) {
  const { bytes: length, sha256, insertions } = frozen[name]
  const pieces = []
  let cursor = 0
  for (const [offset, key] of insertions) {
    assert.ok(offset >= cursor && offset <= result.length, name + ': deletion boundary mismatch')
    pieces.push(result.subarray(cursor, offset), Buffer.from(deleted[key], 'utf8'))
    cursor = offset
  }
  pieces.push(result.subarray(cursor))
  const original = Buffer.concat(pieces)
  assert.equal(original.length, length, name + ': reconstructed length mismatch')
  assert.equal(createHash('sha256').update(original).digest('hex'), sha256, name + ': reconstructed digest mismatch')
}

test('all eleven reviewed persona documents are present', () => {
  assert.deepEqual(readdirSync(directory).filter(name => name.endsWith('.md')).sort(), Object.keys(frozen).sort())
})
for (const name of Object.keys(frozen)) {
  test(name + ': only the classified ranges were removed', () => verify(name, bytes(name)))
}
for (const [kind, mutate] of [
  ['alter delegation example', (b) => {
    const [start] = protectedAtlas.call
    b[start] ^= 1
    return b
  }],
  ['move mixed permission and recovery block', (b) => {
    const [start, end] = protectedAtlas.mixed
    return Buffer.concat([b.subarray(start, end), b.subarray(0, start), b.subarray(end)])
  }],
  ['delete coordination duty', (b) => {
    const [start, end] = protectedAtlas.duty
    return Buffer.concat([b.subarray(0, start), b.subarray(end)])
  }],
]) {
  test('rejects mutation: ' + kind, () => {
    const name = 'atlas.md'
    const original = bytes(name)
    verify(name, original)
    const changed = mutate(Buffer.from(original))
    assert.ok(!changed.equals(original))
    assert.throws(() => verify(name, changed), /mismatch/)
  })
}
