import {powerGlyph} from './icons.js';
import {POWERS,kharvekAvailability} from '../kobe/kharvek.js';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function kharvekActions(s){
 const labels={pulse:['Pulsation réparatrice','Action · 1 charge','3d8 + 5 PV · un bénéficiaire'],rally:['Rythme de ralliement','Action · 3 charges','2d8 + 5 PV chacun · jusqu’à 3'],survivors:['Manteau + soin','Bonus · 1 Inspiration · 1 charge','Manteau des survivants · 11 PV temporaires + 1d10 + 5 PV à un bénéficiaire']};
 return `<div class="power-list support-actions" aria-label="Soins de Khar-Vek">${Object.entries(labels).map(([id,[name,cost,effect]])=>{const av=kharvekAvailability(s,id);return `<button type="button" data-kharvek="${id}" ${av.ok?'':'disabled'}>${powerGlyph(id)}<span class="power-copy"><strong>${name}</strong><span>${effect}</span><small>${cost}${av.ok?'':' · '+esc(av.label)}</small></span></button>`;}).join('')}</div>`;
}
export function kharvekPanel(s){
 const charges=s.resources.charges;
 return `<section class="panel span kharvek-panel" id="kharvek" aria-label="Khar-Vek"><div class="kharvek-art"><h2>Khar-Vek</h2><p class="subtitle">Le Battement des Survivants</p><p class="charge-total"><b data-charge-count>${charges} / 6</b> charges</p><div class="charge-marks" aria-label="${charges} charges sur 6">${Array.from({length:7},(_,i)=>`<button type="button" data-charge-value="${i}" class="charge-mark ${i>0&&i<=charges?'lit':''}" aria-label="Régler Khar-Vek à ${i} charge${i>1?'s':''}" aria-pressed="${i===charges}">${i}</button>`).join('')}</div></div><div class="kharvek-controls">${kharvekActions(s)}<div class="actions"><button type="button" data-kharvek="dawn">Nouvelle aube · 6 charges</button></div><details><summary>Règles du vestige</summary><p>À 18 m, bénéficiaires visibles. Tambour accessible, une main libre, hors Silence. Le Manteau + soin active le Manteau d’inspiration et soigne un de ses bénéficiaires dans une seule action bonus. Recharge à l’aube, donc lors d’un repos court ou long dans cette campagne.</p></details><div class="turn-last-result"><div id="turn-result-slot"></div></div></div></section>`;
}
export function healingRolls(raw,power){const spec=POWERS[power];if(raw.trim())return raw.trim().split(/\s+/).map(Number);return Array.from({length:spec.count},()=>{const a=new Uint32Array(1),limit=Math.floor(4294967296/spec.faces)*spec.faces;do{crypto.getRandomValues(a);}while(a[0]>=limit);return a[0]%spec.faces+1;});}
export function openKharvekForm(power,s,dispatch){
 if(power==='survivors')return dispatch('mantle',{table:true,survivors:true,healRolls:healingRolls('',power)});
 if(POWERS[power])return dispatch('kharvek-power',{table:true,power,healRolls:healingRolls('',power)});

 const d=document.createElement('dialog');d.className='combat-dialog';const spec=POWERS[power];
 let fields='';
 if(power==='dawn')fields='<p>Confirmer une nouvelle aube dans la fiction : toutes les charges reviennent à 6. Le repos ne recharge pas le tambour.</p>';
 else fields=`<label>Charges corrigées<input type="number" name="value" min="0" max="6" value="${s.resources.charges}" required></label>`;
 d.innerHTML=`<form><h2>${esc(spec?.name??(power==='dawn'?'Nouvelle aube':'Correction de Khar-Vek'))}</h2>${fields}<p class="form-error" role="alert"></p><div class="actions"><button class="primary" type="submit">Confirmer</button><button type="button" data-cancel>Annuler</button></div></form>`;
 document.body.append(d);d.showModal();d.onclose=()=>d.remove();d.querySelector('[data-cancel]').onclick=()=>d.close();
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=d.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;const f=new FormData(e.target);let type,p;
 if(power==='dawn'){type='kharvek-dawn';p={confirmed:true};}
 else{type='correct';p={field:'charges',value:Number(f.get('value')),reason:'Correction de table'};}
 const r=await dispatch(type,p);if(r?.ok)d.close();else{d.querySelector('.form-error').textContent=r?.message??'Commande non validée.';b.disabled=false;}
 };
}
