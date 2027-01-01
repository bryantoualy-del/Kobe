import {groups} from '../kobe/social.js';

const abilities = [["FOR", "Force", "strength"], ["DEX", "Dextérité", "dexterity"], ["CON", "Constitution", "constitution"], ["INT", "Intelligence", "intelligence"], ["SAG", "Sagesse", "wisdom"], ["CHA", "Charisme", "charisma"]];
const image = src => `<img class="ds-icon" src="${src}" width="19" height="19" alt="">`;
export const goldIcon = key => image(`./assets/icons/gold/v1.0.1/webp/${key}.webp`);
export const sharedIcon = file => image(`./assets/icons/shared/v1.0.0/${file}`);
const signed = value => `${value >= 0 ? '+' : '−'}${Math.abs(value)}`;

export function characteristics() {
  const cards = abilities.map(([abbr, name, icon], index) => {
    const [checkName, modifier, rank] = groups.Caractéristiques[index];
    const score = rank.match(/Score (\d+)/)[1];
    const [saveName, saveModifier, mastery] = groups.Sauvegardes[index];
    return `<article class="rpg-ds-characteristic" data-proficient="${Boolean(mastery)}">
      <strong><img class="rpg-ds-characteristic-icon" src="./assets/icons/gold/v1.0.1/webp/characteristics/${icon}.webp" width="27" height="27" alt=""><span>${abbr}</span><b>${score}</b></strong>
      <button type="button" data-roll="${checkName}" aria-label="Test de ${name} · ${signed(modifier)}"><span>Test</span><b>${signed(modifier)}</b></button>
      <button type="button" data-ds-save="${saveName}" aria-description="Appui long : choisir le mode du jet" aria-label="Jet de sauvegarde de ${name}${mastery ? ' · maîtrisé' : ''} · ${signed(saveModifier)}"><span>JDS</span><b>${signed(saveModifier)}</b></button>
    </article>`;
  });
  return `<section class="rpg-ds-characteristics" aria-label="Caractéristiques et jets de sauvegarde">
    <h2 class="rpg-ds-characteristics-heading">Caractéristiques</h2>${cards.join('')}
  </section>`;
}
