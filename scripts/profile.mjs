import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const query = `query($cursor:String) {
  user(login:"cujoramirez") {
    contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount } } } }
    repositories(first:100, after:$cursor, ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false) {
      pageInfo { endCursor hasNextPage }
      nodes { name languages(first:100) { totalSize edges { size node { name } } } }
    }
  }
}`
let cursor, days
const totals = new Map()
do {
  const args = ['api','graphql','-f','query='+query]
  if (cursor) args.push('-f','cursor='+cursor)
  const {data:{user}} = JSON.parse(execFileSync('gh',args,{encoding:'utf8'}))
  days = user.contributionsCollection.contributionCalendar.weeks.flatMap(w=>w.contributionDays).slice(-365)
  const {nodes,pageInfo} = user.repositories
  for (const {name,languages} of nodes) {
    if (name === 'cujoramirez') continue // Ignore the profile generator itself.
    assert.equal(languages.totalSize,languages.edges.reduce((t,e)=>t+e.size,0))
    for (const {node,size} of languages.edges) totals.set(node.name,(totals.get(node.name)||0)+size)
  }
  cursor = pageInfo.hasNextPage && pageInfo.endCursor
} while (cursor)

assert.equal(days.length,365)
const counts = days.map(d=>d.contributionCount)
const sum = list=>list.reduce((a,b)=>a+b,0)
let current=0, best=0
for (const n of counts.slice(0,counts.at(-1) ? 365 : 364)) {
  current = n ? current+1 : 0 // Give the unfinished day until midnight.
  best = Math.max(best,current)
}
const weeks = Array.from({length:52},(_,i)=>sum(counts.slice(1+i*7,8+i*7)))
const date = new Date(days.at(-1).date).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
const ranked = [...totals].sort((a,b)=>b[1]-a[1])
const total = sum([...totals.values()])
assert(total>0)
const langs = ranked.slice(0,6)
if (ranked.length>6) langs.push(['Other',sum(ranked.slice(6).map(l=>l[1]))])
const colors=['#65e6f7','#4e9cff','#a69aff','#f9aa82','#67dfb7','#ed93ca','#93a6c3']
const ink='#edf4ff', muted='#b4c5df'
const escape = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const text=(x,y,s,size=15,c=ink,weight=500,anchor='start',font='Arial, sans-serif')=>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${c}">${escape(s)}</text>`
const rect=(x,y,w,h,c,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const metrics=[[sum(counts).toLocaleString('en-US'),'Contributions'],[counts.filter(Boolean).length,'Active days'],[current,'Current streak'],[best,'Best streak']]
console.log(date,metrics,langs)
function render(mobile) {
  const w=mobile?352:880, h=mobile?570:358, p=mobile?20:28
  const chartW=mobile?w-2*p:424, x=mobile?p:498, y=mobile?309:42
  const svg=[`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc">
<title id="title">GitHub activity · 365 days through ${date}</title>
<desc id="desc">${metrics.map(([v,k])=>k+' '+v).join(', ')}. Streaks in days. Public source by bytes: ${langs.map(([n,v])=>escape(n)+' '+(100*v/total).toFixed(1)+'%').join(', ')}.</desc>
<defs>
<radialGradient id="bg" cx="0%" cy="0%" r="115%"><stop stop-color="#162c4b"/><stop offset="1" stop-color="#090f19"/></radialGradient>
<linearGradient id="bars" x2="0" y2="1"><stop stop-color="#68ecfa"/><stop offset="1" stop-color="#3163d8"/></linearGradient>
<pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r=".8" fill="#91b9ff" opacity=".16"/></pattern>
</defs>
<rect x="1" y="1" width="${w-2}" height="${h-2}" rx="22" fill="url(#bg)" stroke="#334764"/>`,
  rect(1,1,w-2,h-2,'url(#dots)',22),
  text(p,39,'GitHub · 365 days',mobile?19:23,ink,700),
  text(p+chartW,38,date,13,muted,500,'end','monospace')]
  metrics.forEach(([v,k],i)=>{
    const left=p+(i%2)*(chartW/2+6), top=(mobile?82:96)+Math.floor(i/2)*(mobile?64:79)
    svg.push(text(left,top,v,mobile?31:40,i===2?colors[0]:ink,700))
    if(i>=2) svg.push(text(left+String(v).length*(mobile?18:23)+5,top-1,v===1?'day':'days',15,muted))
    svg.push(text(left,top+20,k,15,muted))
  })
  const base=mobile?232:292
  weeks.forEach((n,i)=>{
    const height=Math.max(2,(mobile?48:73)*n/Math.max(1,...weeks))
    svg.push(rect(p+i*chartW/52,base-height,chartW/52-2,height,n?'url(#bars)':'#384865',2))
  })
  svg.push(text(p,base+23,'Weekly contributions',13,muted),text(p+chartW,base+23,'52 weeks',13,muted,500,'end'))
  svg.push(mobile?rect(p,276,chartW,1,'#30405a'):rect(474,28,1,h-56,'#30405a'))
  svg.push(text(x,y,'Most used languages',mobile?19:23,ink,700))
  let offset=x
  langs.forEach(([name,size],i)=>{
    const width=size/total*(w-p-x)
    svg.push(rect(offset,y+20,width,10,colors[i]))
    offset+=width
    const row=y+58+i*(mobile?26:30)
    svg.push(rect(x,row-10,10,10,colors[i],3),text(x+20,row,name,15),text(w-p,row,(size*100/total).toFixed(1)+'%',14,ink,500,'end','monospace'))
  })
  svg.push(text(x,h-21,'Public repositories · by file size',13,muted),'</svg>')
  writeFileSync('assets/activity'+(mobile?'-mobile':'')+'.svg',svg.join('\n')+'\n')
}
render(false)
render(true)
