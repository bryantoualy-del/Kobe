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

export async function roll(name,dispatch){
 physical=document.querySelector('#physical')?.checked ?? physical;
 const count=mode==='normal'?1:2;
 const raw=physical?await RPGDialogs.prompt(`Résultat de ${count} d20 (séparés par un espace)`):'';
 if(raw===null)return;
 const dice=physical?raw.trim().split(/\s+/).map(Number):Array.from({length:count},()=>1+Math.floor(Math.random()*20));
 try{
  const save=groups.Sauvegardes.some(([label])=>label===name);
  const effects=manualCombatEffects();
  const payload={name,mode,dice,aura:save&&effects.aura===true};
  let result=resolveRoll(payload);
  if(save&&activeBlessing(effects)){
   const rawBless=await RPGDialogs.prompt(`Total provisoire ${result.total}. Lancez un d4 de Bénédiction et saisissez le résultat (1 à 4).`);
   if(rawBless===null)return;
   payload.blessDie=readBlessDie(rawBless);
   result=resolveRoll(payload);
  }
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
  if(form.elements.bless.checked!==checked)resetSaveCompletion(form);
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

const pendingSave=new WeakMap();

function readBlessDie(raw){
 const value=Number(raw);
 if(!Number.isInteger(value)||value<1||value>4)throw Error('Saisissez le résultat du d4, de 1 à 4.');
 return value;
}

export function resetSaveCompletion(form){
 if(!pendingSave.delete(form))return;
 form.querySelector('[data-bless-completion]').hidden=true;
 form.elements.blessDie.value='';
 form.querySelector('output').textContent='';
}

export function combatSaveForm({save,dc}) {
 const effects = manualCombatEffects();
 const abilities = ['FOR','DEX','CON','INT','SAG','CHA'];
 const options = groups.Sauvegardes.map(([name,bonus], index) =>
  `<option value="${name}" ${name===save?'selected':''}>${abilities[index]} ${bonus >= 0 ? '+' : ''}${bonus}</option>`
 ).join('');
 return `<form data-combat-save-form ${dc?`data-concentration-dc="${Number(dc)}"`:''}>
  ${save?`<label>Sauvegarde <select name="ability" data-combat-save-ability>${options}</select></label>
  <label>Mode <select name="mode"><option value="normal">Normal</option><option value="adv">Avantage</option><option value="dis">Désavantage</option></select></label>
  <label>Dé physique <input name="physical" placeholder="d20 ou deux d20 séparés par un espace"></label>`:''}
  <fieldset class="turn-save-modifiers"><legend>Modificateurs</legend>
   <label><input type="checkbox" name="aura" data-manual-effect ${effects.aura ? 'checked' : ''}> Aura de Zéphyr (+4 à 3 m)</label>
   <label><input type="checkbox" name="bless" data-manual-effect ${activeBlessing(effects) ? 'checked' : ''}> Bénédiction (+1d4)</label>
  </fieldset>
  ${save?`<button type="submit" class="primary">Lancer le JDS</button>
   <output role="status">${dc?'Concentration · DD '+Number(dc):''}</output>
   <div data-bless-completion hidden>
    <label>Résultat du d4<input name="blessDie" type="number" min="1" max="4" inputmode="numeric"></label>
    <button type="submit" name="completeBless">Ajouter le d4</button>
   </div>`:''}
 </form>`;
}

export function rollCombatSave(form,completeBless=false) {
 const output=form.querySelector('output');
 const dc=form.dataset.concentrationDc?' · DD '+form.dataset.concentrationDc:'';
 try{
  let payload=pendingSave.get(form);
  if(completeBless){
   if(!payload)return;
   payload={...payload,blessDie:readBlessDie(form.elements.blessDie.value)};
   resetSaveCompletion(form);
  }else{
   resetSaveCompletion(form);
   const fields=new FormData(form);
   const mode=fields.get('mode');
   const physical=fields.get('physical').trim();
   const dice=physical?physical.split(/\s+/).map(Number):
     Array.from({length:mode==='normal'?1:2},()=>1+Math.floor(Math.random()*20));
   payload={name:fields.get('ability'),mode,dice,aura:fields.has('aura')};
   if(fields.has('bless')){
    const provisional=resolveRoll(payload);
    pendingSave.set(form,payload);
    output.textContent=`Total provisoire ${provisional.total}${dc}${payload.aura?' · Aura +4':''}. Lancez un d4 de Bénédiction pour compléter le JDS.`;
    form.querySelector('[data-bless-completion]').hidden=false;
    form.elements.blessDie.focus();
    return;
   }
  }
  const result=resolveRoll(payload);
  output.textContent='Total '+result.total+dc+(payload.aura?' · Aura +4':'')
   +(payload.blessDie?' · Bénédiction +'+payload.blessDie:'');
  window.CompanionSocialDice.show(result,{host:form.closest('dialog')});
 }catch(error){output.textContent=error.message;}
}
