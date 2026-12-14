import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { apply } from './index.js'

function fixture(services = {}, config = {}) {
  const routes = new Map(), disposers = []
  const ctx = {
    webServer: { register(route) { routes.set(route.path.split('/').pop(),route.handler) } },
    inject(_,cb) { cb(ctx) },
    effect(cb) { const off = cb(); if (off) disposers.push(off) },
    get(name) { return ({
      connection:{authorizeIndex:()=>true},
      sessionQuery:{listSessions:async()=>[{header:{id:'s',cwd:process.cwd()}}]},
      agentDefaultModel:{currentSelection:()=>({provider:'test',model:'test'})},
      ...services
    })[name] }
  }
  apply(ctx,config)
  const call = async (name, body, headers={}, start=()=>{}) => {
    const req = new PassThrough()
    Object.assign(req,{method:body?'POST':'GET',url:'/dsh-triad-console/'+name+'?sessionId=s',headers:{'content-type':'application/json',host:'localhost',...headers}})
    const res = Object.assign(new EventEmitter(),{data:'',writeHead(status){this.status=status;this.headersSent=true},write(s){this.data+=s;start(this)},end(s=''){this.data+=s;this.writableEnded=true}})
    start(res)
    req.end(JSON.stringify(body))
    await routes.get(name)(req,res)
    return res
  }
  return {call,dispose:()=>disposers.forEach(f=>f())}
}
const body = {source:'dsh',sessionId:'s',text:'hello'}
test('no unauthenticated, foreign-origin, invalid workspace or history access',async()=>{
  assert.equal((await fixture({connection:null}).call('info')).status,503)
  assert.equal((await fixture({connection:{authorizeIndex:()=>false}}).call('info')).status,401)
  const {call} = fixture()
  assert.equal((await call('chat',body,{origin:'http://bad.invalid'})).status,403)
  assert.equal((await call('chat',body,{'content-type':'text/plain'})).status,415)
  assert.equal((await call('chat',{...body,sessionId:'unknown'})).status,409)
  assert.equal((await call('history')).status,403)
  assert.equal(JSON.parse((await call('info')).data).cwd,process.cwd())
})
test('partial replies are not committed, complete turns persist until reset',async()=>{
  const sizes=[]
  const {call}=fixture({llm:{async *stream({messages}) {
    sizes.push(messages.length)
    yield {type:'text-delta',text:'ok'}
    if (sizes.length>1) yield {type:'finish',reason:{kind:'stop'}}
  }}})
  assert.match((await call('chat',body)).data,/Incomplete/)
  assert.match((await call('chat',body)).data,/"done"/)
  await call('chat',body)
  await call('reset',body)
  await call('chat',body)
  assert.deepEqual(sizes,[1,1,3,1])
})
test('overlap and reset blocked until response cancellation releases the session',async()=>{
  const entered=Promise.withResolvers()
  const {call}=fixture({llm:{async *stream({signal}){
    entered.resolve()
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))
    signal.throwIfAborted()
  }}})
  let live
  const run=call('chat',body,{},res=>{live=res})
  await entered.promise
  assert.equal((await call('chat',body)).status,409)
  assert.equal((await call('reset',body)).status,409)
  live.emit('close')
  await run
  assert.equal((await call('reset',body)).status,200)
})
test('agy handles unterminated final frame and starts fresh after reset', async t=>{
  const calls=[]
  t.mock.method(childProcess,'spawn',(name,args,opts)=>{
    assert.equal(opts.cwd,process.cwd())
    calls.push(args)
    const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stderr:new PassThrough(),stdout:new PassThrough(),kill(){}})
    setImmediate(()=>{
      proc.stdout.write(JSON.stringify({event:'result',result:{conversation_id:'continued',status:'SUCCESS'}}))
      proc.emit('close',0)
    })
    return proc
  })
  syncBuiltinESMExports()
  try {
    const {call}=fixture()
    const agy={...body,source:'agy'}
    assert.match((await call('chat',agy)).data,/"done"/)
    await call('chat',agy)
    await call('reset',agy)
    await call('chat',agy)
    assert.deepEqual(calls.map(a=>a.includes('--conversation')),[false,true,false])
  } finally { t.mock.restoreAll(); syncBuiltinESMExports() }
})

test('Codex filters other threads and interrupts the matching turn only',async t=>{
  const seen=[]
  t.mock.method(childProcess,'spawn',()=>{
    const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stderr:new PassThrough(),stdout:new PassThrough(),kill(){}})
    const send=obj=>proc.stdout.write(JSON.stringify(obj)+'\n')
    proc.stdin.on('data',chunk=>{
      const {method,id,params}=JSON.parse(String(chunk))
      seen.push({method,params})
      setImmediate(()=>{
        if(method==='initialize') send({id,result:{}})
        if(method==='thread/start') send({id,result:{thread:{id:'thread-a'}}})
        if(method==='turn/start'){
          send({id,result:{turn:{id:'turn-a'}}})
          for(const threadId of ['other','thread-a']) send({method:'item/agentMessage/delta',params:{threadId,turnId:'turn-a',delta:threadId+'-delta'}})
        }
      })
    })
    return proc
  })
  syncBuiltinESMExports()
  const f=fixture({}, {turnTimeoutMs:1500})
  try {
    const res=await f.call('chat',{...body,source:'codex'},{},res=>{if(res.data.includes('thread-a-delta'))res.emit('close')})
    assert.doesNotMatch(res.data,/other-delta/)
    assert.equal(seen.find(e=>e.method==='thread/start').params.sandbox,'read-only')
    assert.deepEqual(seen.find(e=>e.method==='turn/interrupt').params,{threadId:'thread-a',turnId:'turn-a'})
  } finally { f.dispose(); t.mock.restoreAll(); syncBuiltinESMExports() }
})

test('on-demand quotas distinguish login wallet from API billing and invalidate the model cache',async t=>{
  let provider='deepseek-official',starts=0,walletCalls=0
  t.mock.method(childProcess,'spawn',(name,args)=>{
    starts++
    const p=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stderr:new PassThrough(),stdout:new PassThrough(),kill(){}})
    if(args.includes('/usage'))setImmediate(()=>{p.stdout.end('Demo\tLimit Remaining\t42%\n');p.emit('close',0)})
    else p.stdin.on('data',chunk=>{
      const {method,id}=JSON.parse(String(chunk))
      if(id==null)return
      const result=method==='initialize'?{}:{rateLimits:{primary:{usedPercent:99,resetsAt:1e30,windowDurationMins:300}}}
      setImmediate(()=>p.stdout.write(JSON.stringify({id,result})+'\n'))
    })
    return p
  })
  syncBuiltinESMExports()
  const f=fixture({
    agentDefaultModel:{currentSelection:()=>({provider,model:'Demo'})},
    deepseekAccount:{getBalance(){walletCalls++;return {status:'ready',value:[{currency:'CNY',balance:'0.00',extra:'not-for-client'}]}}}
  })
  try{
    const quota=async()=>JSON.parse((await f.call('quota')).data)
    assert.equal(starts,0)
    const api=await quota()
    assert.equal(api.dsh.hint,'apiBilling')
    assert.equal(walletCalls,0)
    assert.equal(api.codex.primary.resetsAt,null)
    assert.equal(api.agy.rows[0][2],'42%')
    const count=starts
    assert.deepEqual(await quota(),api)
    assert.equal(starts,count)
    provider='deepseek-account'
    const account=await quota()
    assert.deepEqual(account.dsh.wallets,[{currency:'CNY',balance:'0.00'}])
    provider='another-provider'
    assert.equal((await quota()).dsh.hint,'provider')
    assert.equal(walletCalls,1)
  }finally{f.dispose();t.mock.restoreAll();syncBuiltinESMExports()}
})
