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
    "bytes": 5052,
    "sha256": "c905be3ed7207d6b5c1498a6a19833a4a3b38af9fb82cb1c176d28f396cf9b05",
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
    "bytes": 23741,
    "sha256": "96d91262ccffda64f912cef588d1f624a365a8af719f3b123d0c22883dcda552",
    "insertions": [
      [
        21353,
        2
      ]
    ]
  },
  "librarian.md": {
    "bytes": 11828,
    "sha256": "86f9e85ea67cbdba35c8c309cca534621b4b5fcbb8bc11794f2e14cfc77596d9",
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
    "bytes": 10749,
    "sha256": "08df9e0a4a630cbf69353e896f9d99955c95ec59ceae331796b86eb85bd7cfbf",
    "insertions": [
      [
        8975,
        2
      ]
    ]
  },
  "momus.md": {
    "bytes": 8781,
    "sha256": "b6974ee673e60e2612c47b0884564238ee8a55af5c597c05fab5203c7c2c845e",
    "insertions": [
      [
        7007,
        2
      ]
    ]
  },
  "multimodal-looker.md": {
    "bytes": 3923,
    "sha256": "99d317f178824e5f034a0d087b01e07bad35f786b1b44ca524f1b109a0cc05d4",
    "insertions": [
      [
        2149,
        2
      ]
    ]
  },
  "oracle.md": {
    "bytes": 8030,
    "sha256": "2bd0de2998317ca7aa65e948c17ac07250e2bd6cb146f286bb78a4a355f11155",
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
    "bytes": 4348,
    "sha256": "eb3aac8748210c93028253cca8fd372fe27cc333181475cbe46dd80e6fb81089",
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
