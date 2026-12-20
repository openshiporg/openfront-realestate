const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const src = require('node:fs').readFileSync('features/storefront/screens/ShowingRequestForm.tsx', 'utf8')
const js = ts.transpileModule(src, {fileName:'form.tsx',compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
const dates = ['2035-01-08','2035-01-09']
const jsx = (type, props) => ({type,props})
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n,...nodes(n.props.children)] : []
function form() {
  const state = [], effects = [], sent = [], out = {}
  let i = 0
  const props = {propertyId:'one', timeZone:'UTC', booked:[]}
  const ports = {
    'react/jsx-runtime':{jsx,jsxs:jsx}, 'next/link':{}, 'lucide-react':{},
    react:{useActionState:()=>[{},data=>sent.push(data),false],useRef:()=>({current:'key'}),useTransition:()=>[false,fn=>fn()],
      useState(initial){const k=i++; if (!(k in state)) state[k]=initial; return [state[k],v=>{state[k]=typeof v==='function'?v(state[k]):v}]},
      useEffect(fn,deps){const k=i++;const key=JSON.stringify(deps);if(state[k]!==key){state[k]=key;effects.push(fn)}}},
    '@/features/lib/date-time':{SHOWING_HOURS:{first:9,last:18},withinShowingHours:()=>true,zonedWallTimeToIso:v=>v+'Z'},
    '@/features/storefront/lib/data/showings':{},
    '@/features/storefront/lib/showing-slots':{showingDays:()=>dates,daySlots:(day,zone,{booked})=>['10:00','11:00'].map(hour=>{
      const value=day+'T'+hour;return {value,start:Date.parse(value+'Z'),taken:booked.includes(value)}
    })},
  }
  Function('exports','require','FormData',js)(out,name=>{assert.ok(name in ports);return ports[name]},class {constructor(v){return v}})
  function render(wait=true){i=0;const tree=out.ShowingRequestForm(props)
    if(wait && effects.length){effects.splice(0).forEach(fn=>fn());return render(false)}
    const all=nodes(tree).map(n=>n.props), radios=all.filter(n=>n.role==='radio')
    const picked=all.find(n=>n.name==='requestedStart').value
    return {picked,second:()=>radios[1].onClick(),later:()=>radios[3].onClick(),hint:all.find(n=>n.id==='showing-time-hint').children,
      submit:(local=picked)=>tree.props.onSubmit({preventDefault(){},currentTarget:new Map([['email','buyer@example.test'],['requestedStart',local]])})}
  }
  render().second();render().later();assert.equal(render().picked,dates[1]+'T11:00');return {render,props,sent}
}
test('unrelated booking keeps exact day and time through submission',()=>{
  const {render,props,sent}=form();props.booked=[dates[0]+'T11:00'];render().submit();assert.equal(sent[0].get('requestedStart'),dates[1]+'T11:00Z')
})
test('hidden value and dispatch blocked before and after refresh removes choice',()=>{
  const {render,props,sent}=form();props.booked=[dates[1]+'T11:00'];const pending=render(false);pending.submit(dates[1]+'T11:00');assert.equal(pending.picked,'');assert.equal(render().picked,'');props.booked=[];assert.equal(render().picked,'');assert.equal(sent.length,0);render().later();render().submit();assert.equal(sent.length,1)
})
for(const [key,value] of Object.entries({timeZone:'America/Chicago',propertyId:'two',durationMinutes:90})) test(key+' change requires reselection',()=>{
  const {render,props}=form();props[key]=value;assert.equal(render().picked,'')
})
test('full calendar gives a truthful hint and no dispatch',()=>{
  const {render,props,sent}=form();props.booked=dates.flatMap(d=>[d+'T10:00',d+'T11:00']);const r=render();assert.match(r.hint,/No showing times/);r.submit();assert.equal(sent.length,0)
})
