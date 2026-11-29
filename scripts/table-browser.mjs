// Isolated real V5 server at an immutable registration revision; no live room, key or save used.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {chromium,webkit} from 'playwright';
import {CAPABILITIES} from '../src/kobe/connect.js';
process.env.RPG_CONNECT_GM_KEY=randomBytes(32).toString('hex');
process.env.PORT='0';
const {server,wss,rooms}=await import('../.v5-test/rpg-connect-server.js');
if(!server.listening)await new Promise(r=>server.once('listening',r));
const endpoint='ws://127.0.0.1:'+server.address().port;
const http=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  try{const data=await readFile(join('dist',path==='/'?'index.html':path));
    res.setHeader('content-type',({'.js':'text/javascript','.css':'text/css', ".svg": "image/svg+xml",'.html':'text/html'})[extname(path)]||'text/html');res.end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>http.listen(0,'127.0.0.1',r));
const address='http://127.0.0.1:'+http.address().port+'/';
const until=async(fn,label)=>{const start=Date.now();while(Date.now()-start<12000){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,30));}throw Error('Timeout: '+label);};
await mkdir('screenshots',{recursive:true});
try{
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const gm=new WebSocket(endpoint),rx=[];
  gm.onmessage=e=>rx.push(JSON.parse(e.data));
  await new Promise((resolve,reject)=>{gm.onopen=resolve;gm.onerror=reject;});
  const send=m=>gm.send(JSON.stringify({v:1,...m}));
  send({type:'hello',role:'gm',protocolVersion:1,clientCapabilities:CAPABILITIES,sessionMode:'table-free',key:process.env.RPG_CONNECT_GM_KEY});
  const room=(await until(()=>rx.find(m=>m.type==='welcome'),'GM welcome')).room;
  send({type:'invite',characterId:'kobe'});const token=(await until(()=>rx.find(m=>m.type==='invite'),'invite')).payload.token;
  const browser=await engine.launch();
  try{
   const context=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true,reducedMotion:'reduce'});
   let page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(address);await page.getByRole('tab',{name:'Groupe',exact:true}).click();await page.getByRole('button',{name:'RPG Connect',exact:true}).click();
   const joinRoom=async()=>{
     await page.getByLabel('Invitation Kobe').fill('RPGCONNECT|'+endpoint+'|'+room+'|kobe|'+token);
     await page.getByRole('button',{name:'Rejoindre la partie'}).click();
     await page.getByText(/Connecté · MJ en ligne/).waitFor();
   };
   await joinRoom();
   const priorSocket=rooms.get(room).players.get('kobe');
   await page.reload();
   await until(()=>rooms.get(room).players.get('kobe')&&rooms.get(room).players.get('kobe')!==priorSocket,'automatic invitation resume after reload');
   await page.getByRole('tab',{name:'Groupe',exact:true}).click();
   await page.getByRole('button',{name:'RPG Connect',exact:true}).click();
   await page.getByText(/Connecté · MJ en ligne/).waitFor();
   await page.getByRole('button',{name:'RPG Connect',exact:true}).click();
   await page.getByRole('tab',{name:'Social',exact:true}).click();
   await page.locator('#physical').check();
   await page.locator('[data-roll=Persuasion]').click();
   await page.locator('[name=answer]').fill('12');await page.locator('[data-dialog-accept]').click();
   await page.waitForFunction(()=>document.querySelector('output.ribbon')?.textContent.includes('Persuasion'));
   assert.ok(!rx.some(m=>m.type==='event'),'private Social roll never broadcast');
   await page.getByRole('tab',{name:'Groupe',exact:true}).click();
   const touchCounts={};await page.evaluate(()=>{window.__taps=0;document.addEventListener('click',()=>window.__taps++,true);});
   const count=()=>page.evaluate(()=>window.__taps);let start=await count();
   const first=await until(()=>rx.find(m=>m.type==='state'),'HP state');
   assert.equal(first.state.hp.current,83);assert.equal(first.state.characterId,'kobe');assert.ok(!('resources' in first.state));
   const command=(id,type,payload)=>send({type:'command',room,characterId:'kobe',event:{id,type,payload,characterId:'kobe'}});
   command('group','state:sync',{syncEpoch:'A',groupRevision:1,conditionActors:[{id:'s',name:'Samoth',kind:'player',health:{current:45,max:60,temp:3},conditions:[{name:'À terre'}]},{id:'e',kind:'enemy',name:'Garde',health:{current:90,max:90}}]});
   await page.getByText(/45 \/ 60 PV/).waitFor();
   assert.equal(await page.locator('#rpgGroupView').getAttribute('data-has-roster'),'true');
   assert.equal(await page.locator('[data-group-actor=s] .rpg-monogram').textContent(),'S');
   assert.equal(await page.locator('[data-group-actor=s] progress').getAttribute('value'),'45');
   const prone=page.locator('[data-group-actor=s] .rpg-group-state');
   assert.equal(await prone.getAttribute('title'),'À terre');
   await page.waitForFunction(()=>document.querySelector('[data-group-actor=s] .rpg-group-state img')?.naturalWidth>0);
   assert.equal(await page.locator('.rpg-health-changes').count(),0,'initial roster is silent');
   const bar=page.locator('[data-group-actor=s] progress');
   assert.equal(await bar.evaluate(el=>el.style.getPropertyValue('--hp-color')),'hsl(96.5 62% 62%)');
   const syncHealth=(revision,current)=>command('health-'+revision,'state:sync',{
    syncEpoch:'A',groupRevision:revision,conditionActors:[{id:'s',name:'Samoth',kind:'player',health:{current,max:60,temp:3}}],
   });
   syncHealth(2,30);
   await page.locator('.rpg-health-changes summary').filter({hasText:/Samoth · −15 PV/}).waitFor();
   assert.equal(await bar.evaluate(el=>el.style.getPropertyValue('--hp-color')),'hsl(48 62% 62%)');
   syncHealth(3,0);
   await page.locator('.rpg-health-changes summary').filter({hasText:/Samoth · −30 PV/}).waitFor();
   assert.equal(await bar.evaluate(el=>el.style.getPropertyValue('--hp-color')),'hsl(4 62% 62%)');
   await page.locator('.rpg-health-changes summary').click();
   assert.equal(await page.locator('.rpg-health-changes li').count(),2);
   start=await count();
   command('initiative-1','initiative:request',{requestId:'fight-1'});
   await page.locator('[data-init-manual]').fill('12');await page.locator('[data-init-roll]').click();
   const ev=await until(()=>rx.find(m=>m.type==='event'&&m.event.type==='initiative:rolled'),'initiative');
   assert.equal(ev.event.payload.total,16);send({type:'event-ack',id:ev.event.id});
   touchCounts.initiative=(await count())-start;
   const turn=(revision,id,round,turnStartRevision)=>command('turn-'+revision,'state:sync',{
    syncEpoch:'A',session:{sessionRevision:revision,phase:'fight',combatId:'fight-1',round,
      activeCharacterId:id,activeParticipantId:'cc-'+id,activeName:id==='kobe'?'Kobe Kozzo':'Kentaro',turnStartRevision},
   });
   turn(1,'kobe',1,1);
   const signal=page.locator('.turn-finish[data-action=signal-turn-end]');
   await signal.waitFor();
   assert.equal(await page.locator('.turn-dock [data-action=local-next-turn]').count(),0);
   assert.equal(await page.locator('.rpg-session-banner,.rpg-connect-launch').count(),0);
   assert.equal(await page.locator('.turn-dock [aria-label="RPG Connect"]').count(),1);
   await signal.click();
   await until(()=>rx.some(m=>m.type==='event'&&m.event.type==='turn:end-request'),'one end-of-turn signal');
   const signalled=page.getByRole('button',{name:'Fin signalée au MJ',exact:true});
   await signalled.waitFor();assert.equal(await signalled.isDisabled(),true);
   assert.equal(await page.locator('.turn-number').textContent(),'Round 1 · Fin signalée au MJ');
   turn(2,'kentaro',1,1);
   await page.locator('.turn-number').getByText('Round 1 · Tour de Kentaro',{exact:true}).waitFor();
   assert(await page.getByRole('button',{name:'Tour de Kentaro',exact:true}).isDisabled());
   turn(3,'kobe',2,2);
   await signal.waitFor();
   assert.equal(await page.locator('.turn-number').textContent(),'Round 2 · À toi de jouer');
   await page.screenshot({path:'screenshots/'+name+'-table-turn-dock.png'});
   const correct=()=>command('correction-1','hp:set',{manualTable:true,expectedValue:83,value:60});
   correct();
   await page.waitForFunction(()=>document.querySelector('[data-rpg-unread]')?.hidden===false);
   assert.equal(await page.locator('#kobe-rpg-panel').isVisible(),false);
   await page.getByRole('button',{name:'RPG Connect',exact:true}).click();
   start=await count();await page.getByRole('button',{name:'Appliquer cette correction'}).click();
   await until(()=>rx.some(m=>m.type==='command-ack'&&m.id==='correction-1'),'accepted correction');
   touchCounts.reviewHp=(await count())-start;start=await count();
   const hp=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kobe-companion:v1')).state.hp.current);
   assert.equal(await hp(),60);
   correct();await until(()=>rx.some(m=>m.id==='correction-1'&&m.result==='already-reviewed'),'duplicate acknowledgment');
   command('initiative-fight','initiative:request',{requestId:'fight-1'});
   await until(()=>rx.some(m=>m.type==='command-ack'&&m.id==='initiative-fight'&&m.result==='initiative-closed-by-gm'),'initiative request received during combat');
   assert.equal(await page.locator('[data-init-manual]').isVisible(),false,'initiative entry closes once the GM starts combat');
   const old=rooms.get(room).players.get('kobe');
   old.terminate();await until(()=>rooms.get(room).players.get('kobe')!==old&&rooms.get(room).players.get('kobe'),'reconnected');
   assert.equal(await hp(),60);
   await page.locator('[data-toggle-config]').click();await page.getByRole('button',{name:'Déconnecter',exact:true}).click();
   await page.getByRole('tab',{name:'Combat',exact:true}).click();
   start=await count();await page.getByRole('button',{name:'Soin',exact:true}).click();await page.locator('[name=answer]').fill('5');await page.locator('[data-dialog-accept]').click();
   await page.locator('#hp[value="65"]').waitFor();
   touchCounts.heal=(await count())-start;console.log(name+' FRICTION measured DOM clicks (text entry and native prompt excluded): '+JSON.stringify(touchCounts));
   await page.close();page=await context.newPage();await page.goto(address);
   await page.locator('#hp[value="65"]').waitFor();
   await page.getByRole('tab',{name:'Groupe',exact:true}).click();await page.getByRole('button',{name:'RPG Connect',exact:true}).click();await joinRoom();
   await until(()=>rx.some(m=>m.type==='state'&&m.state.hp.current===65),'current snapshot only');
   correct();await until(()=>rx.filter(m=>m.id==='correction-1'&&m.result==='already-reviewed').length>=2,'persisted duplicate receipt');
   assert.equal(await hp(),65);assert.ok(!rx.some(m=>m.type==='event'&&/heal|damage/.test(m.event.type)));
   command('group2','state:sync',{syncEpoch:'A',groupRevision:4,conditionActors:[{id:'s',name:'Samoth',kind:'player',health:{current:45,max:60,temp:3}}]});
   await page.getByText(/45 \/ 60 PV/).waitFor();await page.locator('#rpg-connect').scrollIntoViewIfNeeded();
   await page.screenshot({path:'screenshots/'+name+'-lot5-table.png'});assert.deepEqual(errors,[]);
   console.log(name+': real V5 invite, private projection, group, correction/replay, initiative 12+4, reconnect, closed tab, latest HP snapshot and persistent receipt PASS');
  }finally{await browser.close();gm.close();}
 }
}finally{for(const ws of wss.clients)ws.terminate();wss.close();server.close();http.close();}
