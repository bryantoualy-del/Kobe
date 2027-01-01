import {groups,resolveRoll} from '../kobe/social.js';

const modes={normal:'Normal',adv:'Avantage',dis:'Désavantage'};
const panes={skills:'Compétences',abilities:'Carac. & JdS',info:'Infos utiles'};
let pane='skills',mode='normal',physical=false;
const buttons=(choices,selected,attribute)=>Object.entries(choices).map(([id,label])=>
 `<button type="button" ${attribute}="${id}" aria-pressed="${id===selected}">${label}</button>`).join('');

export function rollPanel(state){
 const last=state.journal.slice().reverse().find(e=>e.sourceId==='private-roll');
 const tables=Object.entries(groups).map(([title,rows])=>{
  const group=title==='Compétences'?'skills':'abilities';
  const rolls=rows.map(([name,bonus,rank])=>
   `<button data-roll="${name}"><span>${name}</span> <b>${bonus>=0?'+':''}${bonus}</b><small>${rank}</small></button>`).join('');
  return `<section class="v3-card" data-roll-group="${group}" ${group===pane?'':'hidden'}><h3>${title}</h3><div class="roll-grid v3-roll-grid">${rolls}</div></section>`;
 }).join('');
 return `<section id="v3-root" class="social-desk"><h2>Social · Kobe</h2>
 <div class="social-switch v3-sheet-tabs" role="group" aria-label="Type de jet">${buttons(panes,pane,'data-roll-pane')}</div>
 <div class="social-modebar v3-switch v3-social-mode" role="group" aria-label="Mode du jet">${buttons(modes,mode,'data-roll-mode')}
 <label><input type="checkbox" id="physical" ${physical?'checked':''}> Dé physique</label></div>
 ${last?'<output class="ribbon"></output>':''}${tables}
 <p class="v3-card" data-roll-group="info" ${pane==='info'?'':'hidden'}><img src="./src/ui/portrait.jpg" alt="Portrait de Kobe" width="62"> Passifs · Perception 20 · Intuition 19 · Investigation 11</p></section>`;
}

export function selectRollControl(target){
 const control=target.closest('[data-roll-pane],[data-roll-mode]');
 if(!control)return false;
 const container=control.closest('[role=group]');
 if(control.dataset.rollPane){
  pane=control.dataset.rollPane;
  for(const group of document.querySelectorAll('[data-roll-group]'))group.hidden=group.dataset.rollGroup!==pane;
 }else mode=control.dataset.rollMode;
 for(const button of container.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===control));
 return true;
}

export async function roll(name,dispatch,state){
 physical=document.querySelector('#physical')?.checked ?? physical;
 if(groups.Sauvegardes.some(([label])=>label===name)){
   await quickSave(name,mode,state,0,physical,dispatch);return;
 }
 const count=mode==='normal'?1:2;
 const raw=physical?await RPGDialogs.prompt(`Résultat de ${count} d20 (séparés par un espace)`):'';
 if(raw===null)return;
 const dice=physical?raw.trim().split(/\s+/).map(Number):Array.from({length:count},()=>1+Math.floor(Math.random()*20));
 try{
  const payload={name,mode,dice};
  const result=resolveRoll(payload);
  if((await dispatch('private-roll',payload))?.ok)window.CompanionSocialDice.show(result);
 }catch(error){await RPGDialogs.alert(error.message)}
}

const combatEffectsKey = 'kobe:manual-save-effects';
function manualCombatEffects() {
 try { return JSON.parse(localStorage.getItem(combatEffectsKey) || '{}') || {}; }
 catch { return {}; }
}
let sharedBlessing;
function activeBlessing(effects) {
 return Boolean(effects.bless || sharedBlessing && effects.disabledBlessing !== sharedBlessing);
}
export function updateSharedBlessing(view) {
 const blessing = view?.connected && !view.stale ? view.group?.find(actor=>actor.companionId==='kobe')?.blessing : null;
 if (blessing === sharedBlessing) return false;
 sharedBlessing = blessing;
 const form = document.querySelector('[data-combat-save-form]');
 if(form){
  const checked=activeBlessing(manualCombatEffects());
  form.elements.bless.checked=checked;
 }
 return true;
}
export function rollAttackBlessing() {
 return activeBlessing(manualCombatEffects()) ? 1+Math.floor(Math.random()*4) : 0;
}
export function activeSaveModifiers() {
 const effects = manualCombatEffects();
 return [activeBlessing(effects) && 'Bénédiction', effects.aura && 'Aura'].filter(Boolean);
}
export function setManualCombatEffect(field) {
 try {
  const effects = manualCombatEffects();
  if(field.name==='bless' && sharedBlessing) {
   effects.bless=false;
   effects.disabledBlessing=field.checked ? null : sharedBlessing;
  } else effects[field.name] = field.checked;
  localStorage.setItem(combatEffectsKey, JSON.stringify(effects));
 } catch {}
}

let quickSaveBusy=false;
export async function quickSave(name,mode='normal',state,dc=0,physical=false,dispatch=null){
 if(quickSaveBusy)return;
 const row=groups.Sauvegardes.find(([label])=>label===name);
 if(!row)return;
 const conditions=state?.combat?.conditions||[];
 const dex=name==='Sauvegarde Dextérité';
 if((dex||name==='Sauvegarde Force')&&['stunned','paralyzed','unconscious','petrified'].some(c=>conditions.includes(c))){
  quickSaveBusy=true;try{await RPGDialogs.alert(name+' · Échec automatique (état actif).');}finally{quickSaveBusy=false;}return;
 }
 if(dex&&conditions.includes('restrained'))mode=mode==='adv'?'normal':'dis';
 const effects=manualCombatEffects(),aura=effects.aura===true,bless=activeBlessing(effects);
 quickSaveBusy=true;
 try{
  const count=mode==='normal'?1:2;
  const raw=physical?await RPGDialogs.prompt(`Résultat de ${count} d20 (séparés par un espace)`):'';
  if(raw===null)return;
  const dice=physical?raw.trim().split(/\s+/).map(Number):Array.from({length:count},()=>1+Math.floor(Math.random()*20));
  const payload={name,mode,dice,aura};
  const result=resolveRoll(payload);
  const chosen=mode==='adv'?Math.max(...dice):Math.min(...dice);
  // A provisional total is never recorded as a completed private roll.
  if(dispatch&&!bless&&!(await dispatch('private-roll',payload))?.ok)return;
  await window.CompanionSaveUI.show({label:name+(dc?' · Concentration':''),mode,rolls:dice,chosen,total:result.total,
   verdict:bless?'Total provisoire':'Jet de sauvegarde',
   saveBreakdown:{base:row[1],aura:aura?4:0,bless,dc:Number(dc)||0}});
 }catch(error){await RPGDialogs.alert(error.message);}finally{quickSaveBusy=false;}
}

export function combatSaveForm() {
 const effects=manualCombatEffects();
 return `<form data-combat-save-form>
  <fieldset class="turn-save-modifiers"><legend>Modificateurs</legend>
   <label><input type="checkbox" name="aura" data-manual-effect ${effects.aura ? 'checked' : ''}> Aura de Zéphyr (+4 à 3 m)</label>
   <label><input type="checkbox" name="bless" data-manual-effect ${activeBlessing(effects) ? 'checked' : ''}> Bénédiction (+1d4)</label>
  </fieldset>
 </form>`;
}
