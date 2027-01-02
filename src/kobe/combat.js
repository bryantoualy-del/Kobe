import {conditionName, preventsAction} from './conditions.js';
import {survivorMantle} from "./kharvek.js";
import {spellById} from './spell-catalog.js';
import {removeSpellEffects,validateSpellState} from './spell-lifecycle.js';
// Pure local rules. External targets are declarations, never remote state mutations.
export const freshCombat = () => ({round:1, phase:'active', elapsed:0, hitDice:10, death:{success:0,failure:0,stable:false,dead:false}, performance:1, targets:[], bonusSpell:false, conditions:[]});
const need=(v,m)=>{if(!v)throw new Error(m);};
const num=(v,min,max)=>need(Number.isSafeInteger(v)&&v>=min&&v<=max,'Nombre hors limites.');
const txt=v=>typeof v==='string'&&v.trim().length>0&&v.length<=120;
export function validateCombat(s){
 const b=s.combat;need(b&&Array.isArray(b.targets)&&Array.isArray(b.conditions),'Combat invalide.');
 num(b.turnDamage??0,0,Number.MAX_SAFE_INTEGER);num(b.incomingTurnDamage??0,0,Number.MAX_SAFE_INTEGER);num(b.round,1,1000000);num(b.elapsed,0,100000000);num(b.hitDice,0,10);num(b.performance,0,1);
 need(['active','ended'].includes(b.phase)&&typeof b.bonusSpell==='boolean','Tour invalide.');
 num(b.death.success,0,3);num(b.death.failure,0,3);need(typeof b.death.stable==='boolean'&&typeof b.death.dead==='boolean','Mort invalide.');
 need(b.targets.length<=100&&new Set(b.targets.map(t=>t.id)).size===b.targets.length,'Cibles invalides.');
 for(const t of b.targets){need(txt(t.id)&&txt(t.name)&&['ally','enemy'].includes(t.side),'Cible invalide.');if(t.hp){num(t.hp.max,1,10000);num(t.hp.current,0,t.hp.max);num(t.hp.temp,0,10000);}if(t.temp!==null)num(t.temp,0,10000);need([null,true,false].includes(t.reaction),'Réaction invalide.');}
 for(const c of b.conditions)need(txt(c),'État invalide.');
 need(Array.isArray(s.effects)&&s.effects.length<=200&&Array.isArray(s.pendingResolutions)&&s.pendingResolutions.length<=100,'Effets invalides.');
 for(const e of s.effects){need(txt(e.id)&&txt(e.kind)&&Array.isArray(e.targetIds)&&e.targetIds.every(txt),'Effet invalide.');if(e.kind==='condition'&&e.untilTurn!==undefined){need(txt(e.conditionName),'État invalide.');num(e.untilTurn,1,Number.MAX_SAFE_INTEGER);}else num(e.expires,0,100000000);}
 if(s.concentration!==null)need(txt(s.concentration.id)&&txt(s.concentration.name),'Concentration invalide.');
 validateSpellState(s,spellById);
 for(const p of s.pendingResolutions)need(txt(p.id)&&['concentration','fire','command','performance','spell'].includes(p.kind),'Résolution invalide.');
}
export function endConcentration(s){const id=s.concentration?.id;s.concentration=null;if(id)removeSpellEffects(s,e=>e.concentrationId===id);s.pendingResolutions=s.pendingResolutions.filter(p=>p.kind!=='concentration'&&(!id||p.concentrationId!==id));}
export function advance(s,seconds){s.combat.elapsed+=seconds;const expired=s.effects.filter(e=>e.expires<=s.combat.elapsed);removeSpellEffects(s,e=>e.expires<=s.combat.elapsed);for(const e of expired)if(e.kind==='condition')s.combat.conditions=s.combat.conditions.filter(x=>x!==e.conditionName);if(expired.some(e=>e.id===s.concentration?.id))endConcentration(s);s.pendingResolutions=s.pendingResolutions.filter(r=>!r.expires||r.expires>s.combat.elapsed);return expired;}
export function afterDamage(s,amount,id,oldHP,critical=false,absorbed=0){
 s.combat.incomingTurnDamage=(s.combat.incomingTurnDamage??0)+amount;
 if(s.hp.current===0){endConcentration(s);if(oldHP===0){s.combat.death.stable=false;s.combat.death.failure=Math.min(3,s.combat.death.failure+(critical?2:1));}if(amount-absorbed-oldHP>=s.hp.max||s.combat.death.failure===3)s.combat.death.dead=true;}
 else if(amount>0&&s.concentration)s.pendingResolutions.push({id,kind:'concentration',dc:Math.max(10,Math.floor(amount/2)),concentrationId:s.concentration.id});
}
const bardicCosts={inspiration:'inspiration',mantle:'inspiration',cry:'cry',majesty:'majesty','majesty-command':null};
export function bardicAvailability(s,type){
 try{
  assertCanAct(s);
  need(s.combat.phase==='active','Hors tour');
  need(s.economy.bonusAvailable,'Action bonus utilisée');
  const resource=bardicCosts[type];
  if(resource)need(s.resources[resource]>0,'Ressource épuisée');
  if(type!=='mantle')need(!s.combat.conditions.includes('silenced'),'Silence');
  if(type.startsWith('majesty'))need(!s.combat.leveledAction,'Sort de niveau déjà lancé');
  if(type==='majesty-command')need(s.effects.some(e=>e.kind==='majesty'&&e.concentrationId===s.concentration?.id),'Majesté inactive');
  return {ok:true,label:'Disponible'};
 }catch(error){return {ok:false,label:error.message};}
}
export function combatCommand(s,c){
 const p=c.payload??{},b=s.combat;let label,kind='info',targetIds=['kobe'],costs={},rolls=[];
 const active=()=>assertCanAct(s);
 const spend=(key,resource)=>spendAction(s,key,resource,costs);
 const audible=()=>need(!b.conditions.includes('silenced'),'Impossible sous Silence.');
 const targets=(max,side)=>{if(p.table===true){targetIds=[];return [];}need(Array.isArray(p.targetIds)&&p.targetIds.length>=1&&p.targetIds.length<=max&&new Set(p.targetIds).size===p.targetIds.length,'Sélection de cibles invalide.');const ts=p.targetIds.map(id=>b.targets.find(t=>t.id===id));need(ts.every(t=>t&&(!side||t.side===side)),'Cible inconnue ou inéligible.');targetIds=p.targetIds;need(p.eligible===true,'Confirmez portée et conditions des cibles.');return ts;};
 const effect=(kind,duration,extra={})=>{const e={id:c.id,kind,targetIds:[...targetIds],expires:b.elapsed+duration,...extra};s.effects.push(e);return e;};
 const commandSpell=()=>{audible();targets(1,'enemy');if(p.table===true){b.bonusSpell=true;return;}need(p.commandEligible===true&&txt(p.word)&&!p.word.trim().includes(' '),'Injonction : un mot, cible visible à 18 m, non morte-vivante, comprend la langue, ordre non directement dangereux.');s.pendingResolutions.push({id:c.id,kind:'command',targetIds,word:p.word,automaticFailure:p.charmedByKobe===true,dc:17});b.bonusSpell=true;};
 if(Object.hasOwn(bardicCosts,c.type)){const available=bardicAvailability(s,c.type);need(available.ok,available.label);}
 switch(c.type){
 case 'target-save': {need(txt(p.id)&&p.id!=='kobe'&&txt(p.name)&&['ally','enemy'].includes(p.side),'Nom/cible invalide.');const old=b.targets.find(t=>t.id===p.id);const t={...old,id:p.id,name:p.name,side:p.side,temp:p.temp??null,reaction:p.reaction??null};if(t.hp&&p.temp!==null&&p.temp!==undefined)t.hp.temp=p.temp;if(old)Object.assign(old,t);else b.targets.push(t);label=`Suivi local : ${t.name} (aucune connexion)`;break;}
 case 'inspiration':{
 if(p.sharedTarget!==undefined){
  audible();need(p.table===true&&['rufus','kentaro','wonq'].includes(p.sharedTarget)&&/^[\w-]{6,32}$/.test(p.room)&&Number.isSafeInteger(p.expiresAt),'Bénéficiaire invalide.');
  need(!s.effects.some(e=>e.kind==='inspiration'&&e.sharedTarget===p.sharedTarget&&e.room===p.room&&e.expiresAt>p.expiresAt-600000&&e.id!==p.usedInspiration),'Ce joueur possède déjà un d10.');
  targetIds=[p.sharedTarget];spend('bonusAvailable','inspiration');
  s.effects=s.effects.filter(e=>e.kind!=='inspiration'||e.sharedTarget!==p.sharedTarget||e.room!==p.room);
  effect('inspiration',600,{die:10,sharedTarget:p.sharedTarget,room:p.room,expiresAt:p.expiresAt});
  label='Inspiration d10 attribuée · disponible 10 minutes';break;
 }
 const ts=targets(1,'ally');audible();need(p.table===true||!s.effects.some(e=>e.kind==='inspiration'&&e.targetIds.includes(ts[0].id)),'Cette cible possède déjà une Inspiration suivie.');need(p.table===true||p.noExistingDie===true,'Confirmez que la cible ne détient aucun dé bardique.');spend('bonusAvailable','inspiration');effect('inspiration',600,{die:10});label='Inspiration d10 attribuée · disponible 10 minutes';break;}
 case 'inspiration-use':{const e=s.effects.find(e=>e.id===p.effectId&&e.kind==='inspiration');need(e,'Inspiration indisponible.');num(p.roll,1,10);need(['attack','save','check'].includes(p.check),'Jet incompatible.');targetIds=e.targetIds;s.effects=s.effects.filter(x=>x!==e);rolls=[p.roll];label='Dé d’Inspiration utilisé après le d20, avant annonce du résultat';break;}
 case 'mantle':{const ts=targets(5,'ally');spend('bonusAvailable','inspiration');for(const t of ts){const choice=p.choices?.[t.id];need(choice&&['keep','replace'].includes(choice.temp),'Choisissez les PV temporaires pour chaque cible.');if(choice.temp==='replace'){t.temp=11;t.tempSource='Manteau d’inspiration';if(t.hp){t.hp.temp=11;t.hp.source='Manteau d’inspiration';}}if(choice.move===true){need(choice.temp==='replace','Le déplacement suit la réception des nouveaux PV temporaires.');need(t.reaction===true&&choice.confirmed===true,'Déplacement : réaction disponible et accord du joueur requis.');t.reaction=false;}else need(choice.move===false,'Confirmez le choix de déplacement.');}const survivor= p.survivorTargetId||p.table===true&&p.survivors===true ? survivorMantle(s,c,targetIds,costs) : null;if(survivor)rolls=survivor.rolls;kind=survivor?'heal':'temp';label='Manteau : 11 PV temporaires · jusqu’à 5 alliés · déplacement avec leur réaction';if(survivor)label+=' · '+survivor.label;costs.movements=structuredClone(p.choices);break;}
 case 'majesty':{need(!b.leveledAction,'Un sort de niveau a déjà été lancé avec une action ce tour.');need(p.table===true||!s.concentration||p.replaceConcentration===true,'Concentration existante : remplacement à confirmer.');spend('bonusAvailable','majesty');commandSpell();endConcentration(s);s.concentration={id:c.id,name:'Manteau de majesté'};effect('majesty',60,{concentrationId:c.id});label='Manteau de majesté · concentration 1 minute · Injonction SAG DD17';break;}
 case 'majesty-command':need(!b.leveledAction,'Un sort de niveau a déjà été lancé avec une action ce tour.');need(s.effects.some(e=>e.kind==='majesty'&&e.concentrationId===s.concentration?.id),'Majesté inactive.');spend('bonusAvailable');commandSpell();label='Injonction · SAG DD17';break;
 case 'cry':targets(100,'enemy');audible();spend('bonusAvailable','cry');effect('cry',6,{untilTurn:s.turn.startRevision+1});label='Cri draconique : avantage pour Kobe et alliés contre les ennemis éligibles à 3 m, jusqu’au début du prochain tour';break;
 case 'fire-bolt':targets(1,'enemy');audible();need(p.handFree===true,'Trait de feu requiert une main libre (V, S), cible à 36 m et trajet dégagé.');spend('actionAvailable');s.pendingResolutions.push({id:c.id,kind:'fire',targetIds,dice:2,attack:9,damageType:'fire'});label='Trait de feu · attaque +9 · 2d10 feu · résultat MJ attendu';break;
 case 'resolve':{const r=s.pendingResolutions.find(r=>r.id===p.id);need(r&&r.kind!=='spell','Résolution introuvable : utilisez le moteur de sorts pour un sort.');targetIds=r.targetIds??['kobe'];
 if(r.kind==='concentration'){if(p.result==='ignored')label=`Concentration DD ${r.dc} : test ignoré`;
 else {need(typeof p.success==='boolean','Résultat CON requis.');if(!p.success&&s.concentration?.id===r.concentrationId)endConcentration(s);label=`Concentration DD ${r.dc} : ${p.success?'maintenue':'perdue'}`;}}
 else if(r.kind==='fire'){need(['miss','hit','critical','refused'].includes(p.result),'Résultat MJ requis.');if(['hit','critical'].includes(p.result)){num(p.damage, r.dice*(p.result==='critical'?2:1),r.dice*10*(p.result==='critical'?2:1));rolls=[p.damage];}label=`Trait de feu : ${{miss:'raté',hit:'touché',critical:'critique',refused:'refus MJ'}[p.result]} · ${['hit','critical'].includes(p.result)?p.damage:0} dégâts feu bruts à annoncer, défenses au MJ`;}
 else {need(['success','failure','refused'].includes(p.result),'Résultat MJ requis.');if(r.automaticFailure)need(p.result!=='success','Cible charmée par Kobe : échec automatique, sauf refus MJ.');if(p.result==='failure'){targetIds=r.targetIds;effect(r.kind==='performance'?'charmed':'command',r.kind==='performance'?3600:6,{sourceId:r.id});}label=`${r.kind==='performance'?'Représentation':'Injonction'} : ${{success:'sauvegarde réussie',failure:'sauvegarde échouée',refused:'refus MJ'}[p.result]} · effet local à annoncer`;}
 s.pendingResolutions=s.pendingResolutions.filter(x=>x.id!==r.id);break;}
 case 'concentration':active();need(txt(p.name),'Nom requis.');need(!s.concentration||p.replace===true,'Remplacement de concentration à confirmer.');endConcentration(s);s.concentration={id:c.id,name:p.name};label=`Concentration suivie : ${p.name} (coûts du sort à gérer séparément)`;break;
 case 'concentration-end':endConcentration(s);label='Concentration terminée';break;
 case 'condition': {
  need(txt(p.name)&&typeof p.enabled==='boolean','État invalide.');
  const turns=p.turns??0;
  num(turns,0,999);
  num(p.duration??0,0,86400);
  need(!(turns&&p.duration),'Choisissez une seule durée.');
  b.conditions=b.conditions.filter(x=>x!==p.name);
  s.effects=s.effects.filter(e=>e.kind!=='condition'||e.conditionName!==p.name);
  if(p.enabled){
   b.conditions.push(p.name);
   if(turns)s.effects.push({id:c.id,kind:'condition',targetIds,conditionName:p.name,untilTurn:s.turn.startRevision+turns});
   else if(p.duration)effect('condition',p.duration,{conditionName:p.name});
   if(preventsAction(b.conditions))endConcentration(s);
  }
  label=`État ${conditionName(p.name)} : ${p.enabled?'actif':'retiré'}`;
  break;
 }
 case 'effect-end':need(s.effects.some(e=>e.id===p.id),'Effet absent.');{const ended=s.effects.find(e=>e.id===p.id);if(ended.kind==='condition')b.conditions=b.conditions.filter(x=>x!==ended.conditionName);}if(s.concentration?.id===p.id)endConcentration(s);else removeSpellEffects(s,e=>e.id===p.id);label='Effet terminé sur décision de table';break;
 case 'move':active();need(b.phase==='active','Hors tour.');num(p.meters,1,9);need(s.economy.movementRemaining>=p.meters,'Déplacement insuffisant.');s.economy.movementRemaining-=p.meters;label=`Déplacement : ${p.meters} m`;break;
 case 'turn-end':need(p.tableKey===undefined||p.tableKey===s.turn.tableKey,'Le tour partagé a changé.');need(b.phase==='active','Tour déjà terminé.');removeSpellEffects(s,e=>e.untilEndTurn!==undefined&&e.untilEndTurn<=s.turn.startRevision);b.phase='ended';label='Fin du tour de Kobe (réaction conservée jusqu’au prochain début de tour)';break;
 case 'time':num(p.seconds,1,86400);need(p.confirmed===true,'Temps écoulé à confirmer.');advance(s,p.seconds);label=`Temps narratif écoulé : ${p.seconds} s`;break;
 case 'death-save':need(s.hp.current===0&&!b.death.stable&&!b.death.dead,'Jet de mort non applicable.');num(p.roll,1,20);rolls=[p.roll];if(p.roll===20){s.hp.current=1;b.death={success:0,failure:0,stable:false,dead:false};}else{const k=p.roll>=10?'success':'failure';b.death[k]=Math.min(3,b.death[k]+(p.roll===1?2:1));b.death.stable=b.death.success===3;b.death.dead=b.death.failure===3;if(b.death.stable){b.death.success=0;b.death.failure=0;}}label=`Sauvegarde contre la mort : ${p.roll}`;break;
 case 'rest':{need(['short','long'].includes(p.kind)&&p.confirmed===true,'Repos terminé à confirmer.');need(!b.death.dead,'Un repos ne ressuscite pas.');if(p.kind==='long'){need(s.hp.current>0&&p.longEligible===true,'Repos long : au moins 1 PV au début, 8 h, un seul bénéfice par 24 h.');advance(s,28800);s.hp.current=s.hp.max;s.hp.temp=0;b.hitDice=Math.min(10,b.hitDice+5);s.resources.cry=4;s.resources.majesty=1;s.slots=[0,4,3,3,3,2];endConcentration(s);}else{advance(s,3600);need(Array.isArray(p.dice??[]),'Dés invalides.');need((p.dice??[]).length<=b.hitDice,'Dés de vie insuffisants.');for(const die of p.dice??[]){num(die,1,8);s.hp.current=Math.min(s.hp.max,s.hp.current+die+3);b.hitDice--;}rolls=p.dice??[];if(p.song!==undefined){need(rolls.length>0&&p.songEligible===true,'Chant reposant : repos entendu et au moins un dé de vie.');num(p.song,1,8);s.hp.current=Math.min(s.hp.max,s.hp.current+p.song);rolls=[...rolls,p.song];}}s.resources.inspiration=5;s.resources.charges=6;b.performance=1;if(s.hp.current>0)b.death={success:0,failure:0,stable:false,dead:false};label=`Repos ${p.kind==='long'?'long':'court'} terminé (Khar-Vek rechargé à 6/6 : repos = aube)`;break;}
 case 'performance':{active();audible();targets(5);need((p.table===true||p.minuteComplete===true)&&b.performance>0,'Une minute de représentation vue et entendue et ressource disponible requises.');need(p.table===true||p.humanoids===true,'Humanoïdes uniquement.');b.performance=0;advance(s,60);for(const id of targetIds)s.pendingResolutions.push({id:c.id+':'+id,kind:'performance',targetIds:[id],dc:17});label='Représentation captivante · sauvegardes SAG DD17 à annoncer par le MJ';break;}
 case 'combat-correct':need(typeof p.reason==='string'&&p.reason.trim(),'Motif requis.');if(['actionAvailable','bonusAvailable','reactionAvailable'].includes(p.field)){need(typeof p.value==='boolean','Valeur invalide.');s.economy[p.field]=p.value;}else if(p.field==='hitDice'){num(p.value,0,10);b.hitDice=p.value;}else if(p.field==='maxHP'){num(p.value,1,10000);s.hp.max=p.value;s.hp.current=Math.min(s.hp.current,p.value);}else throw Error('Correction inconnue.');label=`Correction MJ ${p.field} → ${p.value} · ${p.reason}`;break;
 default:return null;
 }
 return {label,kind,targetIds,costs,rolls,options:structuredClone(p)};
}

export const canAct = s => s.hp.current>0&&!s.combat.death.dead&&!preventsAction(s.combat.conditions);
export function assertCanAct(s){need(canAct(s),'Kobe ne peut pas agir.');}

export function expireTurnEffects(s,turn){
 const expired=s.effects.filter(e=>e.untilTurn!==undefined&&e.untilTurn<=turn);
 s.effects=s.effects.filter(e=>!expired.includes(e));
 const states=new Set(expired.filter(e=>e.kind==='condition').map(e=>e.conditionName));
 s.combat.conditions=s.combat.conditions.filter(id=>!states.has(id));
 return [...states].map(conditionName);
}
export function spendAction(s,key,resource,costs={}){assertCanAct(s);need(s.combat.phase==='active','Commencez le tour de Kobe.');need(s.economy[key],'Action déjà consommée.');if(resource){need(s.resources[resource]>0,'Ressource épuisée.');s.resources[resource]--;costs[resource]=1;}s.economy[key]=false;costs[key]=1;}
