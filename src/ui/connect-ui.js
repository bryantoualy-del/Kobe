import {fxPreference,setFxPreference} from './kobe-vfx.js';
import {CONDITION_NAMES, conditionId, conditionName} from '../kobe/conditions.js';
import {conditionGlyph} from './icons.js';
import {createConnect} from '../kobe/connect.js';
import {connectFrame} from '../companion/connect-frame.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function conditionBadge(name){
  const id=conditionId(name), exhaustion=/^(?:épuisé|épuisement|exhaustion)$/i.test(name);
  return `<span class="rpg-group-state">${conditionGlyph(id??(exhaustion?'exhaustion':undefined))}${escape(id?conditionName(id):name)}</span>`;
}
function text(tag,value,cls){const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n;}
function healthChangeLabel(change){
  const signed=value=>(value<0?'−':'+')+Math.abs(value);
  return change.name+' · '+[[change.delta,'PV'],[change.maximum,'PV max'],[change.temporary,'PV temp.']]
    .filter(([value])=>value).map(([value,unit])=>signed(value)+' '+unit).join(' · ');
}
/**
 * One initiative die is used for both the authoritative V5 event and the visible
 * d20 animation. The presentation is intentionally after a successful submission:
 * publish() closes the modal dialog so it cannot obscure the full-screen overlay.
 * Visual failures must never replay or invalidate an already submitted initiative.
 */
export async function submitInitiativeWithDice(client,eventId,manualValue,{presenter=globalThis.CompanionSocialDice,random=Math.random}={}){
  const raw=String(manualValue??'').trim();
  const die=raw===''?1+Math.floor(random()*20):Number(raw);
  if(!Number.isInteger(die)||die<1||die>20)return {ok:false,message:'Un d20 de 1 à 20 est requis.'};
  const result=await client.initiative(eventId,die);
  if(result.ok){
    try{presenter?.show?.({label:'Initiative',dice:[die],bonus:4,total:die+4,mode:'normal'});}
    catch(error){console.warn('Animation d’initiative indisponible, résultat conservé.',error);}
  }
  return result;
}

export function mountConnect(store,quickActions,dispatch,onStatus){
  const root=document.createElement('section');root.className='group-surface';root.id='rpg-connect';document.body.append(root);
  const shell=document.createElement('div');shell.className='rpg-connect kobe-connect';shell.innerHTML=connectFrame;document.body.append(shell);
  const panel=shell.querySelector('.rpg-connect-panel');
  panel.id='kobe-rpg-panel';
  for(const selector of ['.rpg-connect-launch','.rpg-session-banner','.rpg-self-conditions','.rpg-targets-block','.rpg-target-active','.rpg-resolution-toast'])shell.querySelector(selector)?.remove();
  const invitation=panel.querySelector('[name=invite]');invitation.setAttribute('aria-label','Invitation Kobe');invitation.dataset.invite='';
  const settings=document.createElement('details');
  settings.className='kobe-visual-settings';
  settings.innerHTML=`<summary>Préférences visuelles</summary>
    <label>Animations de combat
      <select aria-label="Animations de combat">
        <option value="cinematic">Cinématiques</option>
        <option value="light">Discrètes</option>
        <option value="off">Désactivées</option>
      </select>
    </label>
    <small>La réduction des animations de l’appareil est respectée.</small>`;
  const fxSelect=settings.querySelector('select');
  fxSelect.value=fxPreference();
  fxSelect.onchange=()=>setFxPreference(fxSelect.value);
  const offlineStatus=text('small','','rpg-offline-status');
  offlineStatus.dataset.cacheStatus='';
  panel.append(settings,offlineStatus);
  const requests=document.createElement('div');requests.className='rpg-request-list';panel.append(requests);
  const localButton=text('button','Reprendre en local');
  localButton.type='button';
  localButton.hidden=true;
  panel.insertBefore(localButton,requests);
  const config=panel.querySelector('.rpg-connect-config');
  config.hidden=true;
  panel.querySelector('[data-toggle-config]').onclick=()=>{config.hidden=!config.hidden;shell.classList.toggle('rpg-show-config',!config.hidden);};
  panel.querySelector('[data-forget]').onclick=()=>{client.disconnect();invitation.value='';for(const input of config.querySelectorAll('input'))input.value='';};
  const setPanel=open=>{
    panel.hidden=!open;
    document.querySelector('.turn-rpg')?.setAttribute('aria-expanded',String(open));
    if(open)(current?.connected?panel.querySelector('[data-close]'):invitation).focus();
  };
  const close=()=>setPanel(false);
  localButton.onclick=async()=>{
    if(!await window.RPGDialogs.confirm('Quitter le tour partagé et reprendre en mode local ?'))return;
    client.disconnect();
    close();
    document.querySelector('.turn-finish')?.focus();
  };
  panel.querySelector('[data-close]').onclick=()=>{close();document.querySelector('.turn-rpg')?.focus();};
  document.addEventListener('pointerdown',e=>{if(!shell.contains(e.target)&&!e.target.closest('.turn-rpg'))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  const live=text('div','','sr-only');
  live.setAttribute('aria-live','polite');
  live.setAttribute('aria-atomic','true');
  document.body.append(live);
  let current,notice='',lastHealthChange=0;
  function render(v){
    current=v;
    localButton.hidden=!v.shared;
    onStatus(v);
    shell.querySelector('.rpg-quick-connect')?.toggleAttribute('hidden',v.connected);
    shell.classList.toggle('rpg-connected',v.connected);
    const self=store.getState();
    const rows=[...v.group].sort((a,b)=>(b.initiative??-100)-(a.initiative??-100));
    const changes=v.healthChanges??[];
    const recent=changes.at(-1);
    const feedOpen=root.querySelector('.rpg-health-changes')?.open;
    const listScroll=root.querySelector('[data-initiative-list]')?.scrollTop??0;
    const status=v.stale&&rows.length?'Tour partagé non confirmé':v.session?.round?'Round '+v.session.round:'';
    const presence=v.connected?(v.gmOnline?'MJ en ligne':'MJ absent'):'Mode local';
    root.innerHTML=`<section class="rpg-group-view" id="rpgGroupView" data-has-roster="${rows.length>0}">
      <section class="card rpg-initiative"><header>
        <div><h2>Groupe</h2><small>${presence}${rows.length?' · Initiative partagée':''}</small></div>
        <small data-group-status>${status}</small>
      </header>${recent?`<details class="rpg-health-changes" ${feedOpen?'open':''}>
        <summary>${escape(healthChangeLabel(recent))}<small>Variations de PV</small></summary>
        <ol aria-label="Variations récentes des PV">${changes.slice().reverse().map(change=>`<li>${escape(healthChangeLabel(change))}</li>`).join('')}</ol>
      </details>`:''}<div data-initiative-list></div></section>
      <aside class="card rpg-quick-column"><h2>Actions rapides</h2>
        <div data-group-quick>${quickActions(self)}</div>
        <button type="button" data-edit-self class="ability">Modifier mon état</button>
      </aside>
    </section>`;
    root.querySelector('[data-edit-self]').onclick=()=>openSelf();
    shell.querySelector('.rpg-connect-status').textContent=v.connected?(v.gmOnline?'Connecté · MJ en ligne':'Connecté · MJ absent'):'Hors ligne · compagnon autonome';
    shell.querySelector('.rpg-connect-message').textContent=notice;
    requests.innerHTML=(v.pending??[]).filter(x=>!['initiative:request','initiative:retry'].includes(x.event.type)).map(({event:e})=>`<article class="rpg-request"><strong>${escape(e.payload?.text||({'hp:set':'Correction des PV','tempHp:set':'Correction des PV temporaires','conditions:set':'États personnels'}[e.type]||'Demande du MJ'))}</strong>${['hp:set','tempHp:set'].includes(e.type)?'<p>Valeur proposée '+escape(e.payload.value)+'</p><button data-accept="'+escape(e.id)+'">Appliquer cette correction</button>':e.type==='conditions:set'?'<div class="rpg-group-states">'+(e.payload.conditions||[]).map(c=>conditionBadge(c?.name??c)).join('')+'</div><button data-accept="'+escape(e.id)+'">Appliquer ces états</button>':''}<button data-decline="${escape(e.id)}">Traité à la table</button></article>`).join('');
    renderInitiative(v);
    if(recent&&recent.id>lastHealthChange){
      if(!root.hidden)live.textContent=changes.filter(change=>change.id>lastHealthChange).map(healthChangeLabel).join('. ');
      lastHealthChange=recent.id;
    }
    const list=root.querySelector('[data-initiative-list]');
    list.style.setProperty('--rpg-group-count',String(Math.max(1,rows.length)));
    for(const actor of rows){
      const row=document.createElement('article');
      row.className='rpg-initiative-row';
      row.dataset.groupActor=actor.id;
      const activeId=v.session?.activeParticipantId;
      const active=!v.stale&&(activeId?activeId===actor.id:actor.activeTurn===true);
      const own=actor.id==='kobe'||actor.companionId==='kobe';
      row.classList.toggle('is-current-turn',active);
      row.append(text('strong',Number.isFinite(actor.initiative)?actor.initiative:'—','rpg-initiative-value'));
      const monogram=text('span',Array.from(actor.name.trim())[0]?.toLocaleUpperCase('fr')??'·','rpg-monogram');
      monogram.setAttribute('aria-hidden','true');
      row.append(monogram);
      const identity=document.createElement('div');
      identity.className='rpg-actor-name';
      const heading=document.createElement('div');heading.className='rpg-group-heading';
      heading.append(text('strong',actor.name));
      if(active)heading.append(text('small',own?'À toi de jouer':'Tour actif','rpg-active-label'));
      const states=document.createElement('div');states.className='rpg-group-states';
      const conditions=own?self.combat.conditions:actor.conditions;
      for(const name of conditions||[]){
        if(!name)continue;
        const holder=document.createElement('span');holder.innerHTML=conditionBadge(name);
        const badge=holder.firstElementChild;
        badge.title=badge.textContent.trim()||name;
        if(badge.querySelector('img'))badge.lastChild.remove();
        states.append(badge);
      }
      if(states.childElementCount)heading.append(states);
      identity.append(heading);
      const main=document.createElement('div');main.className='rpg-kobe-row-main';main.append(identity);
      row.append(main);
      if(actor.health){
        const {current,max,temp}=actor.health;
        const health=document.createElement('div');
        health.className='rpg-actor-health';
        health.append(text('span',`${current} / ${max} PV${temp?' · +'+temp+' temp.':''}`));
        const bar=document.createElement('progress');
        bar.max=max;
        bar.value=current;
        const ratio=Math.min(1,current/max);
        const hue=ratio<=.5?4+ratio*88:48+(ratio-.5)*194;
        bar.style.setProperty('--hp-color',`hsl(${hue} 62% 62%)`);
        bar.classList.toggle('is-empty',current===0);
        bar.setAttribute('aria-label','PV de '+actor.name);
        health.append(bar);
        main.append(health);
      }
      const right=document.createElement('div');right.className='rpg-kobe-row-right';
      const meta=[];
      if(Number.isFinite(actor.ac))meta.push('CA '+actor.ac);
      if(actor.kind!=='enemy'&&actor.concentration)meta.push('Concentration');
      if(meta.length)right.append(text('small',meta.join(' · '),'rpg-actor-meta'));
      if(actor.kind!=='enemy'){
        const economy=document.createElement('div');economy.className='rpg-group-economy';
        for(const [code,title,key] of [['A','Action','action'],['B','Action bonus','bonus'],['R','Réaction','reaction']]){
          const value=own?self.economy[{action:'actionAvailable',bonus:'bonusAvailable',reaction:'reactionAvailable'}[key]]:actor[key];
          const indicator=text('span',code,'rpg-economy-indicator');
          indicator.dataset.economy=code;indicator.dataset.available=value===true?'yes':value===false?'no':'unknown';
          indicator.title=title+' · '+(value===true?'disponible':value===false?'utilisée':'non communiquée');
          indicator.setAttribute('aria-label',indicator.title);economy.append(indicator);
        }
        right.append(economy);
      }
      row.append(right);
      list.append(row);
    }
    list.scrollTop=listScroll;
    if(!rows.length){
      const empty=document.createElement('div');
      empty.className='rpg-local';
      empty.append(text('p',v.connected?'En attente de l’ordre d’initiative partagé par Encounter.':'Les actions rapides restent disponibles en local.'));
      const open=text('button','Ouvrir RPG Connect');
      open.type='button';
      open.onclick=()=>setPanel(true);
      empty.append(open);
      list.append(empty);
    }
  }
  const initiative=shell.querySelector('.rpg-initiative-request');
  function renderInitiative(v){
    const pending=v.pending?.find(x=>['initiative:request','initiative:retry'].includes(x.event.type));
    if(!pending){if(initiative.open)initiative.close();initiative.hidden=true;return;}
    initiative.dataset.request=pending.event.id;
    initiative.querySelector('[data-init-profile]').textContent='Kobe · initiative +4';
    if(!initiative.open){initiative.hidden=false;initiative.showModal();}
  }
  initiative.querySelector('[data-init-roll]').onclick=async()=>{
    const button=initiative.querySelector('[data-init-roll]');if(button.disabled)return;button.disabled=true;
    try{
      const value=initiative.querySelector('[data-init-manual]').value;
      const r=await submitInitiativeWithDice(client,initiative.dataset.request,value);
      notice=r.message||'Initiative envoyée';render(client.status());
      if(!r.ok)initiative.querySelector('[data-init-result]').textContent=notice;
    }finally{button.disabled=false;}
  };
  const client=createConnect({store,connectionStorage:localStorage,onChange:render,onActivity:(room,rows)=>document.dispatchEvent(new CustomEvent('kobe-activity',{detail:{room,rows}}))});
  shell.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    try{
      if(b.hasAttribute('data-connect')){
        const advanced=['endpoint','room','token'].map(n=>config.querySelector('[name='+n+']').value.trim());
        client.connect(invitation.value.trim()||'RPGCONNECT|'+advanced[0]+'|'+advanced[1]+'|kobe|'+advanced[2]);
        invitation.value='';
      }
      if(b.hasAttribute('data-disconnect'))client.disconnect();
      if(b.dataset.accept||b.dataset.decline){b.disabled=true;const r=await client.review(b.dataset.accept||b.dataset.decline,!!b.dataset.accept);notice=r.ok?'Décision enregistrée.':r.message;render(client.status());}
    }catch(error){notice=error.message;render(client.status());}
  });
  const editor=document.createElement('dialog');editor.className='rpg-self-editor';

  editor.innerHTML=`<h2>Mon personnage</h2><form><label>PV <input name="hp" type="number" min="0" required></label><label>PV temporaires <input name="temp" type="number" min="0" max="10000" required></label><label>CA <input name="ac" type="number" min="0" max="100" required></label><label><input name="reaction" type="checkbox"> Réaction disponible</label><label>Concentration <input name="concentration" maxlength="120"></label><p>États personnels</p><div data-self-conditions>${Object.entries(CONDITION_NAMES).map(([id,name])=>`<label><input type="checkbox" data-self-condition="${id}">${conditionGlyph(id)}${name}</label>`).join('')}</div><p role="alert"></p><button type="submit">Appliquer</button><button type="button" data-cancel>Fermer</button></form>`;
  document.body.append(editor);
  function openSelf(){
    const s=store.getState(),f=editor.querySelector('form');
    f.elements.hp.value=s.hp.current;f.elements.hp.max=s.hp.max;f.elements.temp.value=s.hp.temp;f.elements.ac.value=s.profile.ac;f.elements.reaction.checked=s.economy.reactionAvailable;f.elements.concentration.value=s.concentration?.name||'';
    for(const c of editor.querySelectorAll('[data-self-condition]'))c.checked=s.combat.conditions.includes(c.dataset.selfCondition);
    editor.showModal();
  }
  editor.querySelector('[data-cancel]').onclick=()=>editor.close();
  editor.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const b=editor.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;
    try{
      const f=e.target.elements;
      const r=await dispatch('self-correct',{hp:Number(f.hp.value),temp:Number(f.temp.value),ac:Number(f.ac.value),reaction:f.reaction.checked,concentration:f.concentration.value.trim(),conditions:[...editor.querySelectorAll('[data-self-condition]:checked')].map(c=>c.dataset.selfCondition)});
      if(r?.ok)editor.close();else editor.querySelector('[role=alert]').textContent=r?.message||'Correction refusée';
    }finally{b.disabled=false;}
  };
  client.togglePanel=()=>setPanel(panel.hidden);
  store.subscribe(()=>render(client.status()));render(client.status());client.resume();
  return client;
}
