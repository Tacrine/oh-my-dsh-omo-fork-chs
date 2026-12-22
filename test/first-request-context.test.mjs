/**
 * First-request wiring checks, not live model observations. Set DSH_BIN to run
 * the installed Cordis scope, prompt and skill services against the product patch.
 * Set DSH_TEST_CONTEXT_HOOK to the trusted SessionStart script to test hook delivery.
 * Only the loopback peer chooses a tool call; the host tool executes that call.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'

import * as catalog from '../lib/caveman/catalog.mjs'
import * as activation from '../lib/caveman/activation.mjs'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const pkg = manifest.name
const ultra = 'caveman-ultra'
const aliases = new Set(['caveman', ultra])
const sources = {
  native: '[fixture:native] Before writing any answer text in a turn, invoke the `caveman` skill.',
  hook: '[fixture:hook] Before writing any answer text in a turn, invoke the `caveman` skill.',
}
// Only unit cases manufacture catalog text. Integration uses the skill tool's pre-step output.
const sampleCatalog = '<available_skills>\n- `caveman-ultra`: sample\n</available_skills>'
const msg = (source, content) => ({role:'system', source, content})
const activationRE = /Before writing any answer text in a turn, invoke the `caveman` skill\.|本部署生效的 caveman skill 是 `caveman-ultra`。每轮写答案之前先调用这个 skill/g
const styleRE = /<caveman-mode>\s*本会话你产出的每一次回复都强制使用此默认风格。不可协商。/g
const terms = {
  plan: /^Active plan: .+[/\\]verification-plan\.md\r?$/gm,
  path: /^Read skills: .+[/\\]skills\r?$/gm,
  startup: /^Follow its Todos and Final verification wave\./gm,
  bootstrap: /^Verify the fixture bootstrap\.\r?$/gm,
  recovery: /^Recovery fixture: resume task 41\.\r?$/gm,
  rule: /^Preserve the workspace fixtures\.\r?$/gm,
  directory: /^Current working directory: /gm,
}
function measure(messages, paths) {
  const bySource = {}
  const catalogNames = []
  let activationCount = 0, styleCount = 0
  for (const {source, content} of messages) {
    const tally = bySource[source] ??= {}
    for (const [key, regex] of Object.entries({...terms, activation:activationRE, style:styleRE})) {
      const n = [...content.matchAll(regex)].length
      if (n) tally[key] = (tally[key] ?? 0) + n
    }
    if (paths) {
      const lines = content.split(/\r?\n/)
      for (const [key, exact] of Object.entries(paths)) {
        const n = lines.filter(line => line === exact).length
        if (n) tally[key] = (tally[key] ?? 0) + n
      }
    }
    activationCount += [...content.matchAll(activationRE)].length
    styleCount += [...content.matchAll(styleRE)].length
    for (const [,body] of content.matchAll(/<available_skills>([\s\S]*?)<\/available_skills>/g)) {
      for (const [,name] of body.matchAll(/^- `(caveman(?:-ultra)?)`:/gm)) {
        catalogNames.push(name)
        tally.catalog = (tally.catalog ?? 0) + 1
      }
    }
  }
  return {bySource:Object.fromEntries(Object.entries(bySource).filter(([,t]) => Object.keys(t).length)),
    catalogNames, activationCount, styleCount}
}
function verifyRequest(reading, {on, catalogVisible, baseline}) {
  assert.deepEqual(reading.catalogNames, catalogVisible ? [ultra] : [], 'catalog')
  assert.equal(reading.activationCount, Number(on), 'activation count')
  assert.deepEqual(reading.bySource, baseline, 'per-source counts')
}
function verifyEvents(events, expected) {
  assert.equal(events[0]?.type, 'first-request', 'window start')
  assert.equal(events.at(-1)?.type, 'turn/end', 'window end')
  const calls = events.filter(e => e.type === 'call' && e.tool === 'skill' && aliases.has(e.name))
  assert.equal(calls.length, expected, 'call count')
  assert.equal(new Set(calls.map(c => c.id)).size, expected, 'duplicate call ID')
  for (const call of calls) {
    const results = events.slice(events.indexOf(call) + 1).filter(e => e.type === 'result' && e.id === call.id)
    assert.equal(results.length, 1, 'result correlation')
    assert.equal(results[0].loaded, ultra, 'successful ultra load')
  }
}

const unit = (...extra) => measure([msg('catalog',sampleCatalog),...extra])
test('classify native and hook separately, including both together', () => {
  for (const keys of [[], ['native'], ['hook'], ['native','hook']]) {
    const reading = unit(...keys.map(k => msg(k,sources[k])))
    assert.equal(reading.activationCount, keys.length)
    assert.deepEqual(reading.bySource, {catalog:{catalog:1}, ...Object.fromEntries(keys.map(k => [k,{activation:1}]))})
  }
})

const start = {type:'first-request'}, end = {type:'turn/end'}
const call = {type:'call', id:'fixture-call', tool:'skill', name:ultra}
const result = {type:'result', id:call.id, loaded:ultra}
const expectedOn = {on:true,catalogVisible:true,baseline:{catalog:{catalog:1},native:{activation:1}}}
const expectedOff = {on:false,catalogVisible:true,baseline:{catalog:{catalog:1}}}
const negativeCases = {
  duplicateActivation: [() => verifyRequest(unit(msg('native',sources.native),msg('hook',sources.hook)),expectedOn), /activation count/],
  missingActivation: [() => verifyRequest(unit(), expectedOn), /activation count/],
  offActivation: [() => verifyRequest(unit(msg('native',sources.native)),expectedOff), /activation count/],
  deletedCatalog: [() => verifyRequest(measure([]), expectedOff), /catalog/],
  secondCall: [() => verifyEvents([start,call,result,{...call,id:'second'},end],1), /call count/],
  failedCall: [() => verifyEvents([start,call,{...result,loaded:null},end],1), /successful ultra load/],
  unsolicitedCall: [() => verifyEvents([start,{...call,name:'caveman'},result,end],0), /call count/],
  incompleteWindow: [() => verifyEvents([start],0), /window end/],
  mismatchedResult: [() => verifyEvents([start,call,{...result,id:'other'},end],1), /result correlation/],
}
for (const [key, [mutate, diagnostic]] of Object.entries(negativeCases))
  test('reject ' + key, () => assert.throws(mutate, diagnostic))

test('catalog alone never activates', () => verifyRequest(unit(), expectedOff))
test('separate entry points register only their own capability', () => {
  const names = [], sections = []
  catalog.apply({effect: fn => fn(), skills:{register: s => names.push(s.name)}})
  activation.apply({effect: fn => fn(), systemPrompt:{section: s => sections.push(s)}})
  assert.deepEqual(names,[ultra])
  assert.deepEqual(sections.map(s => s.name), ['caveman:loader'])
  assert.equal(measure([msg('package',sections[0].text())]).activationCount, 1)
})


// Execute the selected, trusted SessionStart implementation with fixture-only I/O.
// Recovery is a stub: this test checks its delivery, not recovery discovery.
function hookOutput(script, cwd, home, rule) {
  const skills = path.join(home,'skills')
  const plans = path.join(cwd,'.dsh','plans')
  const docs = new Map([[0,JSON.stringify({cwd})], [path.join(home,'AGENTS.md'),rule],
    [path.join(skills,'using-superpowers','SKILL.md'),'Verify the fixture bootstrap.']])
  let output = ''
  const fs = {
    readFileSync(p) { assert.ok(docs.has(p)); return docs.get(p) },
    readdirSync(p) { assert.equal(p,plans); return ['verification-plan.md'] },
    statSync: () => ({mtimeMs:1,isDirectory:() => true}),
    existsSync: p => p === plans, mkdirSync() {}, appendFileSync() {},
  }
  vm.runInNewContext(script,{
    __dirname:path.join(home,'hooks','scripts'),
    require(n) {
      if (n === 'fs') return fs
      if (n === 'path') return path
      if (n === './recovery.cjs') return {buildRecoveryPacket:() => 'Recovery fixture: resume task 41.'}
      throw Error('unsupported hook dependency: ' + n)
    },
    process:{env:{},argv:['node','fixture'],platform:process.platform,cwd:() => cwd,
      stdout:{write:s => {output += s}}},
  }, {timeout:1000})
  return JSON.parse(output).hookSpecificOutput.additionalContext
}

// Decode the specific reviewed filename anchor without evaluating JS from YAML.
// A new or unsupported expression is an error, not an enabled-by-default row.
function personaConfig(row) {
  const expr = row.config.prefix.__jsExpr
  const anchor = /^process\.getBuiltinModule\('node:fs'\)\.readFileSync\(process\.getBuiltinModule\('node:path'\)\.join\(process\.getBuiltinModule\('node:path'\)\.dirname\(process\.getBuiltinModule\('node:module'\)\.createRequire\(baseUrl\)\.resolve\('([^']+)\/package\.json'\)\), 'personas', '([a-z-]+\.md)'\), 'utf8'\)$/.exec(expr)
  assert.equal(anchor?.[1],pkg,'unsupported persona path anchor')
  return {...row.config,prefix:readFileSync(new URL('../personas/'+anchor[2],import.meta.url),'utf8')}
}
function enabledRow(row) {
  assert.ok(row.disabled === undefined || typeof row.disabled === 'boolean', 'unresolved disabled expression: '+row.id)
  return row.disabled !== true
}

test('isolated DSH registry plus conditional loopback peer', {
  skip: !process.env.DSH_BIN && 'requires DSH_BIN; host sources were not measured',
}, async t => {
  const req = createRequire(process.env.DSH_BIN)
  const {Context} = req('@deepseek-ai/cordis')
  const {createScope,scopeOf,scopeChainOf} = req('@deepseek-ai/dsh-scope')
  const prompt = req('@deepseek-ai/dsh-system-prompt')
  const { parseEntryYaml } = req('@deepseek-ai/cordis-plugin-include')
  const rows = parseEntryYaml(readFileSync(new URL('../cordis.patch.yml',import.meta.url),'utf8')).flatMap(p => p.insert ?? [])
  const presets = rows.filter(r => r.name === '@deepseek-ai/dsh-agent-preset' && enabledRow(r))
  const activationName = pkg + '/caveman-activation', catalogName = pkg + '/caveman-catalog'
  const cavemanRows = entries => entries.filter(r => r.name.startsWith(pkg + '/caveman') && enabledRow(r))
  assert.deepEqual(cavemanRows(rows).map(r => r.name), [catalogName])
  assert.equal(presets.length,10)
  const root = new Context(), fibers = [], mounts = []
  const mount = async (ctx,module,config = {}) => {
    const fiber = ctx.plugin(module,config)
    fibers.push(fiber); await fiber.inertia
    return fiber
  }
  t.after(async () => { for (const f of fibers.reverse()) await f.dispose() })
  await mount(root,req('@deepseek-ai/dsh-session-data-persisted').default)
  await mount(root,req('@deepseek-ai/dsh-session-projection').default)
  await mount(root,prompt.default)
  await mount(root,req('@deepseek-ai/dsh-skill').default)
  async function mountRows(ctx,entries) {
    for (const row of cavemanRows(entries)) {
      const fiber = await mount(ctx,await import(row.name),row.config)
      mounts.push({module:row.name,owner:scopeOf(fiber.ctx)})
    }
  }
  await mountRows(root,rows)
  const cwd = process.cwd(), home = path.join(cwd,'fixture-home')
  const rule = 'Preserve the workspace fixtures.'
  const native = req('@deepseek-ai/dsh-agent-instructions').renderAgentInstructions(
    [{absolutePath:path.join(home,'AGENTS.md'),displayPath:'fixture/AGENTS.md',content:rule}],{maxBytes:65536}).text
  const hook = process.env.DSH_TEST_CONTEXT_HOOK
    ? hookOutput(readFileSync(process.env.DSH_TEST_CONTEXT_HOOK,'utf8'),cwd,home,rule) : undefined
  if (hook === undefined) await t.test('SessionStart output and damage controls',
    {skip:'DSH_TEST_CONTEXT_HOOK not configured; hook integration unverified'}, () => {})
  // Real runtime renderer and directory lookup; projection state is a fixture, not a running Session.
  const wd = Object.create(req('@deepseek-ai/dsh-working-directory').WorkingDirectoryService.prototype)
  wd.defaultDirectory = cwd
  wd.workingDirectoryProjectionHandle = {stateOf: session => session.cwd ?? null}
  root.systemPrompt.context({name:'working-directory:current',order:root.systemPrompt.getContextOrder('WORKING_DIRECTORY'),
    required:true,interpolate:false,
    text:({agent}) => agent ? `Current working directory: ${JSON.stringify(wd.get(agent.session))}.` : ''})

  const onId = 'omo-explore', offId = 'omo-multimodal-looker'
  const base = presets.find(r => r.config.id === onId)
  const disabled = structuredClone(base)
  disabled.config.id += '-disabled-fixture'
  disabled.config.plugins.find(r => r.name === activationName).disabled = true
  const scopes = new Map()
  for (const p of [...presets,disabled]) {
    const plugins = p.config.plugins, id = p.config.id, key = {id}
    const scope = createScope(root,key)
    t.after(() => scope.dispose())
    await mountRows(scope.ctx,plugins)
    const hasTool = plugins.some(r => r.name === '@deepseek-ai/dsh-tool-skill' && enabledRow(r))
    const on = cavemanRows(plugins).some(r => r.name === activationName)
    assert.ok(!on || hasTool,id+' has activation but no skill tool')
    const persona = plugins.find(r => r.name === '@deepseek-ai/dsh-persona' && enabledRow(r))
    if ([onId,offId,disabled.config.id].includes(id)) {
      assert.ok(persona)
      await mount(scope.ctx,req(persona.name),personaConfig(persona))
    }
    scopes.set(id,{key,hasTool,on})
    const {sections} = await root.systemPrompt.assemble({scope:key})
    assert.equal(sections.filter(s => s.name === 'caveman:loader').length,Number(on),id)
  }
  assert.equal(scopes.get(offId).hasTool,false)
  assert.equal(scopes.get(offId).on,false)
  assert.equal(scopes.get(disabled.config.id).on,false)
  assert.equal(scopes.get(disabled.config.id).hasTool,true)

  const peer = createServer(async (request,response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const {messages} = JSON.parse(body)
    const counts = measure(messages, {planTarget:'Active plan: '+path.join(cwd,'.dsh','plans','verification-plan.md'),
      pathTarget:'Read skills: '+path.join(home,'skills')})
    const explicit = messages.at(-1).content === 'Load caveman-ultra explicitly.'
    const calls = counts.activationCount || explicit ? [{id:randomUUID(),tool:'skill',name:ultra}] : []
    response.end(JSON.stringify({counts,calls}))
  })
  await new Promise((resolve,reject) => { peer.once('error',reject); peer.listen(0,'127.0.0.1',resolve) })
  t.after(() => new Promise(resolve => peer.close(resolve)))
  const send = async messages => (await fetch('http://127.0.0.1:'+peer.address().port,
    {method:'POST',body:JSON.stringify({messages})})).json()
  const phase = [], toolPlugin = req('@deepseek-ai/dsh-tool-skill')
  let tool
  toolPlugin.apply({tools:{register:r => {tool = r},get:() => tool},skills:root.skills,
    workingDirectory:{host:() => undefined,get:() => cwd,ensure:async () => cwd},get:() => undefined,
    on:(event,fn) => {assert.equal(event,'agent/pre-step'); phase.push(fn)} })
  const testedNegativeModes = new Set()
  for (const [id,manual] of [[onId,false],[offId,false],[onId,false],[offId,false],[disabled.config.id,false],[disabled.config.id,true]]) {
    const {key,on,hasTool} = scopes.get(id)
    const agent = {id:randomUUID(),session:{cwd,surface:{nodes:[]},seq:0}}
    const scope = createScope(root,agent,{parent:key})
    try {
      const chain = scopeChainOf(agent)
      assert.deepEqual(mounts.filter(m => !m.owner || chain.includes(m.owner)).map(m => m.module),
        on ? [catalogName,activationName] : [catalogName])
      const registered = (await root.skills.list({scope:agent})).map(s => s.name)
      assert.deepEqual(registered,[ultra],'registry')
      const assembled = await root.systemPrompt.assemble({scope:agent,agent})
      // Source labels identify producing channels, not what those channels should contain.
      const messages = [msg('native',native),...hook === undefined ? [] : [msg('hook',hook)],
        msg('runtime',prompt.renderContextSnapshot(assembled)),
        ...assembled.sections.map(section => msg(section.name,prompt.renderPrompt({...assembled,sections:[section]})))]
      if (hasTool) {
        const input = {agent,signal:new AbortController().signal,messages:[]}
        const decision = await phase.reduceRight((next,fn) => () => fn(input,next),
          async () => ({kind:'continue',messages:[]}))()
        for (const m of decision.messages) messages.push(msg(m.source.kind,m.content.map(b => b.text).join('\n')))
      }
      messages.push({role:'user',source:'user',content:manual ? 'Load caveman-ultra explicitly.' : 'What is two plus two?'})
      const {counts,calls} = await send(messages)
      const baseline = {native:{rule:1},...hook !== undefined && {hook:{plan:1,planTarget:1,path:1,pathTarget:1,startup:1,bootstrap:1,recovery:1,rule:1}},
        runtime:{directory:1},'deployment:persona-prefix':{style:1},...on && {'caveman:loader':{activation:1}},...hasTool && {'skill-catalog':{catalog:1}}}
      const expected = {on,catalogVisible:hasTool,baseline}
      verifyRequest(counts,expected)
      const events = [start]
      for (const c of calls) {
        assert.ok(hasTool,'scope cannot execute a skill call')
        events.push({type:'call',...c})
        const loaded = await tool.execute({name:c.name},{agent,signal:new AbortController().signal})
        assert.ok(loaded.content.trim()); events.push({type:'result',id:c.id,loaded:loaded.name})
      }
      events.push(end)
      verifyEvents(events,Number(on || manual))
      t.diagnostic(JSON.stringify({id,manual,registry:registered.length,visible:counts.catalogNames.length,style:counts.styleCount,
        activation:counts.activationCount,calls:calls.length,bySource:counts.bySource}))
      if (hook !== undefined && !manual && hasTool && !testedNegativeModes.has(on)) {
        testedNegativeModes.add(on)
        for (const [name,change] of [
          ['missing active plan',s => s.replace(terms.plan,'')],
          ['duplicate skills pointer',s => s.replace(terms.path,'$&\n$&')],
          ['missing pointer despite visible catalog',s => s.replace(terms.path,'')],
        ]) await t.test(id+': '+name,async () => {
          const damaged = messages.map(m => m.source === 'hook' ? {...m,content:change(m.content)} : m)
          const observed = await send(damaged)
          assert.equal(observed.counts.activationCount,Number(on))
          assert.deepEqual(observed.counts.catalogNames,[ultra])
          assert.equal(observed.calls.length,Number(on))
          assert.throws(() => verifyRequest(observed.counts,expected),/per-source counts/)
        })
      }
    } finally {await scope.dispose()}
  }
  if (hook !== undefined) assert.deepEqual(testedNegativeModes,new Set([true,false]))
  assert.equal(scopes.get(onId).on,true,'positive preset must exercise activation')
  assert.equal([...scopes.values()].filter(s => s.on).length,9,'production declarations')
})
