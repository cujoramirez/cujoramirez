// Run locally with an authenticated GitHub CLI. Never give the public workflow
// a personal token. Only the combined, rounded shares go into the snapshot.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

assert(!process.env.GITHUB_ACTIONS, 'Local refresh only')
const query = `query($cursor:String) {
  viewer {
    login
    repositories(first:100, after:$cursor, ownerAffiliations:OWNER, isFork:false) {
      pageInfo { endCursor hasNextPage }
      nodes {
        isPrivate
        languages(first:100) { totalSize edges { size node { name } } }
      }
    }
  }
}`
let cursor, privateAccess = false
const totals = new Map()
do {
  const args = ['api','graphql','-f','query='+query]
  if (cursor) args.push('-f','cursor='+cursor)
  const {data:{viewer}} = JSON.parse(execFileSync('gh',args,{encoding:'utf8'}))
  assert.equal(viewer.login,'cujoramirez')
  const {nodes,pageInfo} = viewer.repositories
  for (const {isPrivate,languages} of nodes) {
    privateAccess ||= isPrivate
    assert.equal(languages.totalSize,languages.edges.reduce((t,e)=>t+e.size,0))
    for (const {node,size} of languages.edges) {
      if (node.name !== 'Jupyter Notebook') totals.set(node.name,(totals.get(node.name)||0)+size)
    }
  }
  cursor = pageInfo.hasNextPage && pageInfo.endCursor
} while (cursor)
assert(privateAccess, 'Missing private repository access')
const total = [...totals.values()].reduce((a,b)=>a+b,0)
assert(total>0)
const ranked = [...totals].sort((a,b)=>b[1]-a[1])
const top = ranked.filter(([,v])=>v/total>=0.02).slice(0,6)
const rest = total-top.reduce((t,[,v])=>t+v,0)
if (rest) top.push(['Other',rest])
// Round to whole percentages while keeping the displayed sum at 100.
const shares = top.map(([,v])=>100*v/total)
const rounded = shares.map(Math.floor)
const order = shares.map((v,i)=>i).sort((a,b)=>(shares[b]%1)-(shares[a]%1))
for (const i of order.slice(0,100-rounded.reduce((a,b)=>a+b,0))) rounded[i]++
const languages = top.map(([name],i)=>[name,rounded[i]]).filter(([,p])=>p)
const month = new Date().toISOString().slice(0,7)
writeFileSync('assets/languages.json',JSON.stringify({month,languages},null,2)+'\n')
