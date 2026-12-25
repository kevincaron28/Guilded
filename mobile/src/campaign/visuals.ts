// What the campaign adds to the game screen (render.ts and hud.ts read these): how each zone's arena looks, the named foes
// drawn with a monster's picture, and the bosses' yells. Kept apart from content.ts so the balance sim (Node) never loads Skia.
import { ARENA_THEMES, BOSS_LOOKS } from "../play/looks";
import { EXTRA_YELLS } from "../play/hud";
import { LOOKS, ensureCampaignContent } from "./content";

let done = false;
export function ensureCampaignVisuals(): void {
  ensureCampaignContent();
  if (done) return;
  done = true;
  Object.assign(BOSS_LOOKS, LOOKS);
  Object.assign(ARENA_THEMES, {
    vale: { dark: 0.18, decals: ["grass", "flowers", "grass", "stones", "grass"], night: [0.05, 0.08, 0.03] },
    fields: { dark: 0.22, decals: ["wheat", "grass", "stones", "wheat", "hay"], night: [0.08, 0.06, 0.02] },
    gloam: { dark: 0.58, decals: ["leaves", "mushrooms", "roots", "bones", "leaves"], night: [0.03, 0.02, 0.07] },
    fen: { dark: 0.5, decals: ["puddle", "reeds", "moss", "lilies", "moss"], night: [0.02, 0.06, 0.05] },
    dunes: { dark: 0.12, decals: ["ripples", "bones", "stones", "ripples", "cactus"], night: [0.1, 0.06, 0.02] },
    frost: { dark: 0.28, decals: ["snow", "ice", "stones", "snow", "snow"], night: [0.02, 0.05, 0.1] },
    cinder: { dark: 0.52, decals: ["embers", "crack", "ash", "embers", "rubble"], night: [0.1, 0.02, 0.01] },
    blight: { dark: 0.5, decals: ["blight", "bones", "skull", "crack", "blight"], night: [0.05, 0.07, 0.02] },
    // Trash Pull 1.3's Frost Crypt: Frosthollow's ice underground, darker and colder, with its pillars and graves
    frost_crypt: { dark: 0.6, decals: ["ice", "snow", "bones", "ice", "skull"], night: [0.01, 0.04, 0.1], props: "frost" },
    // the raids' own ground; `props` is only for a sheet without their pillars and graves
    sunken_court: { dark: 0.42, decals: ["puddle", "crack", "stones", "puddle", "moss"], night: [0.01, 0.06, 0.07], props: "fen" },
    roost: { dark: 0.4, decals: ["embers", "bones", "rubble", "ash", "skull"], night: [0.08, 0.03, 0.02], props: "ossuary" },
    hollow_crown: { dark: 0.46, decals: ["crack", "rubble", "candles", "skull", "crack"], night: [0.05, 0.02, 0.08], props: "blight" }
  });
  const y = (arrive: [string, string], half: [string, string], enrage: [string, string], fall: [string, string]) => ({
    arrive: { en: arrive[0], fr: arrive[1] }, half: { en: half[0], fr: half[1] }, enrage: { en: enrage[0], fr: enrage[1] }, fall: { en: fall[0], fr: fall[1] }
  });
  Object.assign(EXTRA_YELLS, {
    old_bristleback: y(["SNORT! The vale is MINE!", "GROIN ! Le val est À MOI !"], ["Bristleback does not stop!", "Dos-Hérissé ne s'arrête pas !"], ["CHARGE! CHARGE! CHARGE!", "CHARGE ! CHARGE ! CHARGE !"], ["Old bones... finally rest...", "Mes vieux os... enfin le repos..."]),
    foreman_grisk: y(["Who let a hero in my mine? Dig, you lot, DIG!", "Qui a laissé entrer un héros dans ma mine ? Creusez, vous autres, CREUSEZ !"], ["More diggers! More!", "Plus de creuseurs ! Plus !"], ["Light the whole mine!", "Allumez toute la mine !"], ["My candle... is out...", "Ma chandelle... s'éteint..."]),
    harvest_reaper: y(["HARVEST PROTOCOL ENGAGED.", "PROTOCOLE DE MOISSON ENCLENCHÉ."], ["CROP YIELD BELOW TARGET.", "RENDEMENT SOUS L'OBJECTIF."], ["CLEAR THE FIELD. CLEAR THE FIELD.", "VIDER LE CHAMP. VIDER LE CHAMP."], ["Harvest... complete...", "Moisson... terminée..."]),
    captain_saltbeard: y(["Ahoy! Fresh fish for the cove!", "Ohé ! Du poisson frais pour la crique !"], ["Slingers! Give 'em a broadside!", "Frondeurs ! Une bordée !"], ["I'll sink you with me ship!", "Je te coule avec mon navire !"], ["Tell the sea... Saltbeard...", "Dites à la mer... Barbe-de-sel..."]),
    queen_sekhra: y(["My hive has a guest. How rude.", "Ma ruche a un invité. Quelle impolitesse."], ["Children of the sand, sting!", "Enfants du sable, piquez !"], ["I will bury you in my nest!", "Je t'enterrerai dans mon nid !"], ["The hive... will choose... a new queen...", "La ruche... choisira... une nouvelle reine..."]),
    the_sand_king: y(["Who wakes the king beneath the dunes?", "Qui réveille le roi sous les dunes ?"], ["The sun answers to me!", "Le soleil m'obéit !"], ["Then be buried with my kingdom!", "Alors sois enterré avec mon royaume !"], ["Back... to the sand...", "Retour... au sable..."]),
    hrimgar: y(["HRIMGAR SMASH THE WARM ONE!", "HRIMGAR ÉCRASER LE TIÈDE !"], ["Cold make Hrimgar strong!", "Le froid rendre Hrimgar fort !"], ["MOUNTAIN FALL ON YOU!", "LA MONTAGNE TOMBER SUR TOI !"], ["Hrimgar... melt...", "Hrimgar... fondre..."]),
    ilsabet: y(["You came all this way to freeze?", "Tout ce chemin pour geler ?"], ["Hold still. Ice is patient.", "Ne bouge pas. La glace est patiente."], ["Winter forever!", "L'hiver pour toujours !"], ["The thaw... comes...", "Le dégel... arrive..."]),
    hoarfrost_warden: y(["Warm blood in my crypt? Not for long.", "Du sang chaud dans ma crypte ? Pas pour longtemps."], ["Wisps! Drink their warmth!", "Feux follets ! Buvez leur chaleur !"], ["Let the whole glacier fall!", "Que tout le glacier s'effondre !"], ["The ice... lets go...", "La glace... me lâche..."]),
    forgemaster_kragg: y(["Another lump of iron for my anvil!", "Encore un morceau de fer pour mon enclume !"], ["Golems! To the forge!", "Golems ! À la forge !"], ["I'll hammer you flat!", "Je vais t'aplatir au marteau !"], ["The forge... goes cold...", "La forge... refroidit..."]),
    stitched_colossus: y(["MOTHER SAYS... PLAY...", "MÈRE DIT... JOUER..."], ["MORE PIECES! NEED MORE PIECES!", "PLUS DE MORCEAUX ! BESOIN DE MORCEAUX !"], ["SMASH SMALL ONE!", "ÉCRASER LE PETIT !"], ["Mother... it hurts...", "Mère... ça fait mal..."]),
    // The Searing Depths
    cindermaw: y(["Fresh meat for the pack!", "De la viande fraîche pour la meute !"], ["HOOOWL! Run, little ones, run!", "AOUUUH ! Courez, petits, courez !"], ["All hounds! ALL OF THEM!", "Tous les molosses ! TOUS !"], ["The pack... scatters...", "La meute... se disperse..."]),
    baron_smolder: y(["Guests! Do hold still while I light you.", "Des invités ! Ne bougez pas, que je vous allume."], ["Tick, tock, little bomb. Run along now.", "Tic, tac, petite bombe. Va-t'en vite."], ["Everyone burns! Spread out, if you can!", "Tout le monde brûle ! Écartez-vous, si vous pouvez !"], ["Snuffed... out...", "Éteint... pour de bon..."]),
    steward_ashveil: y(["You dare trespass in my master's hall? Priests, to me!", "Vous osez entrer dans la salle de mon maître ? Prêtres, à moi !"], ["The master must NOT be disturbed!", "Le maître ne doit PAS être dérangé !"], ["You leave me no choice!", "Vous ne me laissez pas le choix !"], ["Enough! I yield! The master will see you now... and burn you.", "Assez ! Je me rends ! Le maître va vous recevoir... et vous brûler."]),
    pyrrhos: y(["TOO SOON! You woke me TOO SOON, steward!", "TROP TÔT ! Tu m'as réveillé TROP TÔT, intendant !"], ["Rise, my sons! Rise from the lake!", "Levez-vous, mes fils ! Sortez du lac !"], ["Now you will know the fire under the mountain!", "Connaissez donc le feu sous la montagne !"], ["The fire... will rise... again...", "Le feu... renaîtra..."]),
    // Obsidra's Roost
    whelpmaster_grubb: y(["Wake up, little ones! Lunch is here!", "Debout, les petits ! Le dîner est servi !"], ["More eggs! Crack ALL the eggs!", "Encore des œufs ! Cassez TOUS les œufs !"], ["Many whelps! Handle THAT!", "Plein de dragonnets ! Débrouillez-vous avec ÇA !"], ["My... babies...", "Mes... bébés..."]),
    overseer_vrakk: y(["Intruders in the hall! Sound the alarm!", "Des intrus dans la salle ! Sonnez l'alarme !"], ["Suppression devices, full power!", "Dispositifs de suppression, pleine puissance !"], ["No one leaves my hall alive!", "Personne ne sort vivant de ma salle !"], ["The alarms... stop...", "Les alarmes... s'arrêtent..."]),
    chromara: y(["Which breath will it be? Even I don't know!", "Quel souffle ce sera ? Même moi, je ne sais pas !"], ["Red, blue, green... I lose count.", "Rouge, bleu, vert... je ne compte plus."], ["ALL the colours at once!", "TOUTES les couleurs à la fois !"], ["Grey... at last...", "Gris... enfin..."]),
    obsidra: y(["How fortunate. My whelps were hungry.", "Quelle chance. Mes dragonnets avaient faim."], ["Enough. I will rain fire from the sky!", "Assez. Je ferai pleuvoir le feu du ciel !"], ["Obsidra takes a DEEP breath...", "Obsidra prend une GRANDE inspiration..."], ["The roost... is yours...", "Le perchoir... est à vous..."]),
    // The Hollow Crown
    gatewarden_vorn: y(["None pass the Hollow Gate.", "Nul ne passe la Porte creuse."], ["Guard! To me! Hold the gate!", "Garde ! À moi ! Tenez la porte !"], ["Then the gate falls ON you!", "Alors la porte tombe SUR vous !"], ["The gate... is open...", "La porte... est ouverte..."]),
    matron_vexis: y(["Five little flies in my web.", "Cinq petites mouches dans ma toile."], ["Run apart, little flies. Run!", "Séparez-vous, petites mouches. Courez !"], ["My children are SO hungry.", "Mes enfants ont TELLEMENT faim."], ["My... silk...", "Ma... soie..."]),
    sireth: y(["Sing with us. Sing forever.", "Chantez avec nous. Chantez pour toujours."], ["The tide rises with the chorus!", "La marée monte avec le chœur !"], ["Drown in the final verse!", "Noyez-vous au dernier couplet !"], ["The song... ends...", "Le chant... s'achève..."]),
    king_malcor: y(["Who dares stand in my hall? KNEEL.", "Qui ose se tenir dans ma salle ? À GENOUX."], ["My crown is hollow. So is your hope.", "Ma couronne est creuse. Ton espoir aussi."], ["Burn, all of you! BURN!", "Brûlez, tous ! BRÛLEZ !"], ["The crown... falls... at last...", "La couronne... tombe... enfin..."]),
    // The Sunken Court
    sir_coralmere: y(["Halt! The court is not receiving visitors.", "Halte ! La cour ne reçoit pas de visiteurs."], ["Guard! The gate holds, as it always has!", "Garde ! La porte tient, comme toujours !"], ["I have stood here a THOUSAND years!", "Je suis ici depuis MILLE ans !"], ["Did the palace... really sink...?", "Le palais a... vraiment coulé... ?"]),
    the_twice_drowned: y(["Clean water or foul? Let's find out.", "Eau claire ou croupie ? On va voir."], ["The tide comes in. Again.", "La marée monte. Encore."], ["Drown with me! Twice!", "Noie-toi avec moi ! Deux fois !"], ["Third time... is the charm...", "Jamais deux... sans trois..."]),
    gorrlo_tidecaller: y(["GORRLO STAMP. FISHIES COME.", "GORRLO TAPER. POISSONS VENIR."], ["More snappers! More!", "Plus de claqueurs ! Plus !"], ["The whole court shakes!", "Toute la cour tremble !"], ["Gorrlo... sink...", "Gorrlo... couler..."]),
    queen_velassa: y(["You stand before the Tide-Crowned. Bow, or drown.", "Tu es devant la Couronnée des marées. Incline-toi, ou noie-toi."], ["My pearls will shield me. Break them, if you dare.", "Mes perles me protègent. Brise-les, si tu l'oses."], ["The whole sea answers to its queen!", "Toute la mer obéit à sa reine !"], ["The tide... goes out...", "La marée... se retire..."]),
    archlich_morvane: y(["Kneel. Everything kneels to me in the end.", "À genoux. Tout finit à genoux devant moi."], ["You cannot kill what is already dead.", "On ne tue pas ce qui est déjà mort."], ["Rise, all of you! RISE!", "Levez-vous, tous ! LEVEZ-VOUS !"], ["The march... ends... with me...", "La marche... finit... avec moi..."])
  });
}
