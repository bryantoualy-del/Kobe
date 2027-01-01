import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {chromium} from 'playwright';

const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const file=path==='/'?'index.html':path.slice(1);
 try{
  const bytes=await readFile(join('dist',file));
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'}).end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
 });
 for(const options of [
  {natural:17,label:'Touché',fx:'firebolt',offline:true},
  {natural:20,label:'Critique',fx:'firebolt-critical',resume:true,discrete:true},
  {natural:1,label:'Raté',fx:'firebolt-miss',combat:true},
  {natural:17,label:'Touché',fx:null,reduced:true},
 ]){
  const context=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,reducedMotion:options.reduced?'reduce':'no-preference'});
  await context.addInitScript(({natural,discrete})=>{
   const original=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=values=>values instanceof Uint32Array&&values.length===1?(values[0]=natural-1,values):original(values);
   if(discrete)localStorage.setItem('kobe-fx-cinematic','false');
   window.fxTrace=[];
   new MutationObserver(()=>{
    const fx=document.querySelector('[data-effect^=firebolt],.kfx-v2--firebolt,.kfx-localized');
    const card=document.querySelector('#companion-result-focus:not([hidden])');
    const damage=card?.querySelector('.crf-damage');
    const state=JSON.stringify({fx:fx?.dataset.effect??(fx?'discrete':null),damage:damage?card.querySelector('.crf-title').textContent:null});
    if(window.fxTrace.at(-1)!==state)window.fxTrace.push(state);
   }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  },options);
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  const url='http://127.0.0.1:'+server.address().port+'/';
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#app [data-cache-status]')?.textContent==='Prêt hors ligne'&&!!navigator.serviceWorker.controller);
  if(options.offline){
   await context.setOffline(true);
   await page.reload();
   await page.waitForFunction(()=>document.querySelector('#app [data-cache-status]')?.textContent==='Prêt hors ligne'&&!!navigator.serviceWorker.controller);
   assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);
  }
  if(options.combat){
   await page.locator('.turn-lane [data-cast=fire-bolt]').click();
  }else{
   await page.getByRole('tab',{name:'Sorts & pouvoirs',exact:true}).click();
   await page.locator('[data-spell-filter=Offensif]').click();
   await page.locator('[data-book-select=fire-bolt]').click();
   await page.locator('[data-spell-detail-id=fire-bolt] [data-cast=fire-bolt]').click();
  }
  await page.locator('.hit-box[open]').waitFor();
  assert.equal(await page.locator('#companion-result-focus:not([hidden])').count(),0);
  assert.equal(await page.locator('#ribbon:not([hidden])').count(),0);
  const castLabel=await page.evaluate(()=>JSON.parse(localStorage.getItem('kobe-companion:v1')).state.journal.at(-1).label);
  assert.doesNotMatch(castLabel,/feu bruts|dégâts/);
  assert.equal((await page.evaluate(()=>window.fxTrace.map(JSON.parse))).some(step=>step.fx),false);
  if(options.resume){
   await page.keyboard.press('Escape');
   await page.getByRole('tab',{name:'Combat',exact:true}).click();
   await page.locator('.turn-pending > summary').click();
   await page.getByRole('button',{name:'Saisir le résultat MJ'}).click();
   assert.doesNotMatch(await page.locator('dialog[open]').innerText(),/dégâts bruts/);
   await page.locator('dialog[open] select[name=result]').selectOption('critical');
   await page.locator('dialog[open] button[type=submit]').click();
  }else{
   await page.locator('.hit-box').getByRole('button',{name:options.label,exact:true}).click();
  }
  const card=page.locator('#companion-result-focus:not([hidden])');
  await card.locator('.crf-damage').waitFor();
  assert.match(await card.locator('.crf-title').innerText(),new RegExp(options.label+'$'));
  // Leave the page idle long enough to catch a wrongly scheduled follow-up FX.
  await page.waitForTimeout(650);
  const trace=await page.evaluate(()=>window.fxTrace.map(JSON.parse));
  const result=trace.findIndex(step=>step.damage);
  const effect=trace.findIndex(step=>step.fx);
  assert.ok(result>=0);
  if(options.fx){
   assert.ok(effect>=0&&effect<result,JSON.stringify(trace));
   assert.equal(trace[effect].fx,options.discrete?'discrete':options.fx);
   assert.equal(trace[result].fx,null,JSON.stringify(trace));
   assert.equal(trace.filter(step=>step.fx).length,1,JSON.stringify(trace));
   assert.ok(trace.slice(0,result).every(step=>!step.damage));
  }else assert.equal(effect,-1);
  console.log(options.label, options.offline?'hors ligne':options.resume?'reprise en FX discrets':options.reduced?'animations réduites':'Combat', 'PASS');
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true});
 const page=await context.newPage();
 page.setDefaultTimeout(10000);
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.getByRole('tab',{name:'Sorts & pouvoirs',exact:true}).click();
 await page.locator('[data-spell-filter=Offensif]').click();
 await page.locator('[data-book-select=fireball]').click();
 await page.locator('[data-spell-detail-id=fireball] [data-cast=fireball]').click();
 const damage=page.locator('#companion-result-focus:not([hidden]) .crf-damage');
 const canvas=page.locator('canvas[data-effect=fireball]');
 await canvas.waitFor({state:'attached'});
 assert.deepEqual(await canvas.evaluate(c=>[c.width,c.height]),[720,500]);
 assert.equal(await damage.count(),0);
 assert.equal(await page.locator('#ribbon:not([hidden])').count(),0);
 await canvas.waitFor({state:'detached'});
 await damage.waitFor();
 const potentialCard=page.locator('#companion-result-focus:not([hidden])');
 const outcomes=(await potentialCard.innerText()).match(/DEX DD17\s*·\s*Échec : (\d+) feu\s*·\s*Réussite : (\d+) dégâts/i);
 assert.ok(outcomes,'both save outcomes visible in result card');
 assert.equal(Number(outcomes[2]),Math.floor(Number(outcomes[1])/2));
 assert.equal(await page.locator('dialog[open]').count(),0);
 await context.close();
 console.log('Boule de feu Table Libre : annonce, WebGL allégé et fin du FX PASS');
}finally{
 await browser?.close();
 server.closeAllConnections();
 server.close();
}
