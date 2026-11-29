import test from 'node:test';
import assert from 'node:assert/strict';
import {vfxForCommand} from '../src/ui/kobe-vfx.js';

test('Boule de feu retains its immediate cast FX',()=>{
 assert.equal(vfxForCommand('spell-cast',{spellId:'fireball'}),'fireball');
 assert.equal(vfxForCommand('spell-resolve',{spellId:'fireball',result:'hit'}),null);
});
test('Manteau and Khar-Vek preserve their healing FX',()=>{
 assert.equal(vfxForCommand('mantle',{table:true}),'mantle');
 assert.equal(vfxForCommand('mantle',{table:true,survivors:true}),'kharvek');
 assert.equal(vfxForCommand('kharvek-power',{power:'pulse'}),'kharvek');
 assert.equal(vfxForCommand('kharvek-power',{power:'rally'}),'kharvek');
 assert.equal(vfxForCommand('kharvek-dawn',{confirmed:true}),null);
 assert.equal(vfxForCommand('correct',{field:'charges'}),null);
});
test('Trait de feu only animates after a confirmed hit, miss or critical',()=>{
 assert.equal(vfxForCommand('spell-cast',{spellId:'fire-bolt'}),null);
 assert.equal(vfxForCommand('spell-cast',{spellId:'firebolt'}),null);
 assert.equal(vfxForCommand('fire-bolt'),null);
 for(const result of ['refused',undefined]){
  assert.equal(vfxForCommand('spell-resolve',{spellId:'fire-bolt',result}),null);
  assert.equal(vfxForCommand('resolve',{kind:'fire',result}),null);
 }
 assert.equal(vfxForCommand('spell-resolve',{spellId:'fire-bolt',result:'miss'}),'firebolt-miss');
 for(const result of ['hit','critical']){
  assert.equal(vfxForCommand('spell-resolve',{spellId:'fire-bolt',result}),result==='critical'?'firebolt-critical':'firebolt');
  assert.equal(vfxForCommand('spell-resolve',{spellId:'firebolt',result}),result==='critical'?'firebolt-critical':'firebolt');
  assert.equal(vfxForCommand('resolve',{kind:'fire',result}),result==='critical'?'firebolt-critical':'firebolt');
 }
 assert.equal(vfxForCommand('spell-resolve',{spellId:'fireball',result:'hit'}),null);
 assert.equal(vfxForCommand('spell-resolve',{result:'hit'}),null);
});

test('Every castable grimoire entry has an FX hook; Trait de feu waits for resolution',async()=>{
 const {SPELLS}=await import('../src/kobe/spell-catalog.js');
 for(const spell of SPELLS){
  if(spell.id==='fire-bolt')assert.equal(vfxForCommand('spell-cast',{spellId:spell.id}),null);
  else assert.ok(vfxForCommand('spell-cast',{spellId:spell.id}),spell.name);
 }
});
