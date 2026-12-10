const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const lists=[...html.matchAll(/<ul class="knowledge-sources">([\s\S]*?)<\/ul>/g)];
const urls=[...new Set(lists.flatMap(m=>[...m[1].matchAll(/href="(https:\/\/[^"]+)"/g)].map(x=>x[1])))];
if(!urls.length) throw Error('No knowledge links found');
async function check(url){
  try{
    const response=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'GRIDIRON-QA link check','Accept':'text/html'}});
    await response.body?.cancel();
    const status=response.status;
    return {url,finalUrl:response.url,status,result:status>=200&&status<300?'reachable':[404,410].includes(status)?'broken':'unverified'};
  }catch(error){return {url,result:'unverified',error:String(error)};}
}
(async()=>{
  const results=[];
  for(let i=0;i<urls.length;i+=4) results.push(...await Promise.all(urls.slice(i,i+4).map(check)));
  for(const item of results){
    console.log(JSON.stringify(item));
    if(item.result!=='reachable') console.log('::warning::'+item.result+' '+item.url+' '+(item.status||item.error));
  }
  fs.mkdirSync('test-results',{recursive:true});
  fs.writeFileSync('test-results/source-links.json',JSON.stringify(results,null,2));
  if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## External source links\n\n'+results.map(x=>'- '+x.result+' ('+(x.status||'network error')+') '+x.url).join('\n')+'\n');
  if(results.some(x=>x.result==='broken')) process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
