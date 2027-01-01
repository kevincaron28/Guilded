-- Copied from addon/Guilded/Locale.lua by scripts/build-dungeons-addon.mjs. Edit the original, then run npm run dungeons:sync.
-- Member-facing English, French, German and Spanish. English text is the key;
-- French comes from FR below (accents written as byte escapes so this file
-- stays plain ASCII). Language: /guilded lang en|fr|de|es|auto; "auto" (default)
-- follows frFR, deDE, esES or esMX; other clients use English. The tools window's buttons and labels (officer pages
-- too) go through ns.L by themselves (Minimap.lua's newButton / newLabel).
-- To add a translation, add a line to FR below.
local addonName, ns = ...
ns = ns or {}

local FR = {
  -- Test switch: never on an account with data (1 January 2027)
  -- Test switch: reload by hand (1 January 2027)
  -- The test switch for a second account (1 January 2027)
  -- Practice raid (1 January 2027)
  -- Posting the loot needs a group.
  -- The raid's loot list (Modules/RaidLoot.lua).
  -- One announcement, one roll (Modules/Council.lua): MS > OS +1 cores and /guilded rolls.
  -- Items to hand over (Modules/Trades.lua): cleared when either of the two has the addon, or by the Done button.
  -- Recruiting for a core raid and the game's calendar (31 Dec 2026)
  -- 31 Dec 2026: when a click or a post gets to Discord, in words (Modules/GroupFinder.lua, RaidSignup.lua)
  -- The event window's choices (31 Dec 2026)
  -- A raid's hours when it has a planned end (31 December 2026)
  -- 31 Dec 2026: the list beside the game's calendar event (Modules/RaidSignup.lua).
  -- 31 Dec 2026: answers shared between guildmates in game (Modules/SignupSync.lua).
  -- 31 Dec 2026: the raid sign-up page with everyone's name (Modules/RaidSignup.lua).
  -- Options > Officers: says who can change the ranks.
  -- 31 Dec 2026: the loot page and messages in the way the core picked, and no GP named that was not recorded (game check).
  -- Rolls in chat (Modules/Council.lua, the roll kind).
  ["/guilded rolls <item> [seconds] - everybody types /roll (main spec) or /roll 99 (off-spec) and Guilded lists them, the fewest +1 first"] = "/guilded rolls <objet> [secondes] - tout le monde tape /roll (sp\195\169 principale) ou /roll 99 (secondaire) et Guilded les liste, le moins de +1 d'abord",
  -- Shared officer ranks: the leader setup page.
  -- Shared officer ranks (Modules/OfficerRanks.lua).
  ["This is for officers. Your guild master picks the officer ranks in Guilded: Options, Officers."] = "C'est pour les officiers. Ton ma\195\174tre de guilde choisit les rangs officiers dans Guilded : Options, Officiers.",
  ["officer"] = "officier",
  ["Who is an officer in Guilded"] = "Qui est officier dans Guilded",
  -- Trade button: the pages that open the list.
  -- Trade button for items still to hand over (Modules/Trades.lua).
  -- Rolls that end on a timer (Modules/LootRoll.lua).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass, officer ranks and trade time).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  ["none yet"] = "aucun pour l'instant",
  ["No score yet"] = "Pas encore de score",
  ["Your score for each dungeon shows here after your first counted run."] = "Ton score par donjon s'affiche ici apr\195\168s ton premier donjon compt\195\169.",
  ["No season scores yet"] = "Pas encore de scores de saison",
  ["No points recorded for this season."] = "Aucun point enregistr\195\169 cette saison.",
  -- 24 Dec 2026: PvP groups on the Guild groups page (Modules/GroupFinder.lua).
  ["The flasks and food the next raid needs, and who brings them."] = "Les flacons et la nourriture dont le prochain raid a besoin, et qui les apporte.",
  -- 24 Dec 2026: raid supplies (Modules/RaidSupplies.lua).
  -- 24 Dec 2026: the raid recap card (Modules/RaidRecap.lua).
  ["Your raid night on one card: bosses, tries, loot, who came."] = "Ta soir\195\169e de raid sur une carte : boss, essais, butin, joueurs pr\195\169sents.",
  -- 23 Dec 2026: the Guild groups page (Modules/GroupFinder.lua).
  ["The guild's open groups from the Discord group finder and the phone: join, leave, invite."] = "Les groupes ouverts de la guilde, du chercheur de groupe Discord et du t\195\169l\195\169phone : rejoindre, quitter, inviter.",
  -- 12 Dec 2026: Dragonflight-style crafting orders (CraftCatalog.lua, the Request sub-tab of CraftOrders.lua).
  ["Click for the next profession; after the last one, all professions again."] = "Clique pour le m\195\169tier suivant ; apr\195\168s le dernier, tous les m\195\169tiers.",
  ["Weapons"] = "Armes",
  ["One-handed"] = "\195\128 une main",
  ["Two-handed"] = "\195\128 deux mains",
  ["Ammo"] = "Munitions",
  ["Projectiles"] = "Projectiles",
  ["Arrows"] = "Fl\195\168ches",
  ["Bullets"] = "Balles",
  ["Armor"] = "Armure",
  ["Cloth"] = "Tissu",
  ["Shoulders"] = "\195\137paules",
  ["Wrists"] = "Poignets",
  ["Leather"] = "Cuir",
  ["Mail"] = "Mailles",
  ["Plate"] = "Plaques",
  ["Cloaks"] = "Capes",
  ["Shields"] = "Boucliers",
  ["Jewelry and trinkets"] = "Bijoux et babioles",
  ["Off-hand"] = "Main gauche",
  ["Shirts"] = "Chemises",
  ["Relics"] = "Reliques",
  ["Consumables"] = "Consommables",
  ["Potions"] = "Potions",
  ["Elixirs"] = "\195\137lixirs",
  ["Flasks"] = "Flacons",
  ["Food and drink"] = "Nourriture et boissons",
  ["Bandages"] = "Bandages",
  ["Explosives"] = "Explosifs",
  ["Devices"] = "Appareils",
  ["Item enhancements"] = "Am\195\169liorations d'objet",
  ["Scrolls"] = "Parchemins",
  ["Enchants"] = "Enchantements",
  ["Weapon"] = "Arme",
  ["Two-hand weapon"] = "Arme \195\160 deux mains",
  ["Boots"] = "Bottes",
  ["Bracer"] = "Brassards",
  ["Gloves"] = "Gants",
  ["Cloak"] = "Cape",
  ["Shield"] = "Bouclier",
  ["Necklace"] = "Collier",
  ["Tinkers"] = "Bricolages",
  ["Bags"] = "Sacs",
  ["Reagent bags"] = "Sacs de composants",
  ["Special bags"] = "Sacs sp\195\169ciaux",
  ["Parts"] = "Pi\195\168ces",
  ["Metal and stone"] = "M\195\169tal et pierre",
  ["Elemental"] = "\195\137l\195\169mentaire",
  ["Rods and oils"] = "B\195\162tonnets et huiles",
  ["Miscellaneous"] = "Divers",
  ["Fireworks and toys"] = "Feux d'artifice et jouets",
  ["Gadgets"] = "Gadgets",
  ["Stations and furniture"] = "Ateliers et mobilier",
  -- 12 Dec 2026: layer swap auto leave, hourly limit and world refresh (LayerInvite.lua).
  -- 11 Dec 2026: the Guild crafters panel beside a profession window (CrafterPanel.lua).
  -- 11 Dec 2026: Guilded's panel beside the game's Create Event window (Calendar.lua).
  -- 7 Dec 2026: open guild raids (RaidSignup.lua).
  ["You asked to lead %s. You send the invites and fill missing seats with pugs. It reaches Discord with the next companion upload."] = "Tu as demand\195\169 \195\160 mener %s. Tu envoies les invitations et tu compl\195\168tes les places libres avec des joueurs hors guilde. La demande arrive sur Discord au prochain envoi du compagnon.",
  -- 5 Dec 2026: native UI polish (side tabs, menus, quick settings, sidebar footer, standalone options).
  ["Who in the guild can craft the selected recipe."] = "Qui dans la guilde peut fabriquer la recette choisie.",
  ["Duel results, a rating that starts at 1000 each season and head-to-head records. /gduels opens the window."] = "R\195\169sultats de duels, une cote qui part de 1000 \195\160 chaque saison et les bilans face \195\160 face. /gduels ouvre la fen\195\170tre.",
  ["A small card with the result, the record and the rank change after each of your duels."] = "Une petite carte avec le r\195\169sultat, le bilan et le changement de rang apr\195\168s chacun de tes duels.",
  ["One line in your own chat after each of your duels: who won. Only you see it."] = "Une ligne dans ta propre discussion apr\195\168s chacun de tes duels : qui a gagn\195\169. Toi seul la vois.",
  ["Open the duels window"] = "Ouvrir la fen\195\170tre des duels",
  ["Dungeon run timer and personal records. /gdg opens the dungeons window, also a tab of the game's group finder."] = "Chronom\195\168tre de donjon et records personnels. /gdg ouvre la fen\195\170tre des donjons, aussi un onglet de la recherche de groupe du jeu.",
  -- 9.4 chat and window lines that were English only (test raids, calendar check, modules, chat tab).
  -- 9.3.6 quiet login.
  -- 9.3.2 records carried for players near you.
  ["Carrying records is turned off for the whole guild by an officer."] = "Le relais est d\195\169sactiv\195\169 pour toute la guilde par un officier.",
  ["Carrying records is allowed for the guild again."] = "Le relais est de nouveau permis pour la guilde.",
  ["Guilded now hands your duel results to a nearby player's companion, and does the same for other players, so they reach Discord without a companion of your own. Type /guilded carry off to stop."] = "Guilded confie d\195\169sormais tes r\195\169sultats de duel au compagnon d'un joueur proche, et fait de m\195\170me pour les autres joueurs, afin qu'ils arrivent sur Discord sans compagnon de ton c\195\180t\195\169. Tape /guilded carry off pour arr\195\170ter.",
  ["Carrying records is off. Type /guilded carry on to turn it on."] = "Le relais de donn\195\169es est d\195\169sactiv\195\169. Tape /guilded carry on pour l'activer.",
  ["Your companion carries records for players near you: %d waiting for its next upload."] = "Ton compagnon relaie les donn\195\169es des joueurs proches de toi : %d en attente de son prochain envoi.",
  ["1 record waits for a companion: one is in range and will take it."] = "1 donn\195\169e attend un compagnon : il y en a un \195\160 port\195\169e, il la prendra.",
  ["1 record waits for a companion. No companion heard yet."] = "1 donn\195\169e attend un compagnon. Aucun compagnon rep\195\169r\195\169 pour l'instant.",
  ["1 record waits for a companion"] = "1 donn\195\169e attend un compagnon",
  ["%d records wait for a companion"] = "%d donn\195\169es attendent un compagnon",
  ["1 handed over to a companion"] = "1 confi\195\169e \195\160 un compagnon",
  ["%d handed over to a companion"] = "%d confi\195\169es \195\160 un compagnon",
  ["1 record handed over to a companion, waiting for its receipt."] = "1 donn\195\169e confi\195\169e \195\160 un compagnon, en attente de son accus\195\169 de r\195\169ception.",
  ["%d records handed over to a companion, waiting for their receipts."] = "%d donn\195\169es confi\195\169es \195\160 un compagnon, en attente des accus\195\169s de r\195\169ception.",
  ["%d records wait for a companion: one is in range and will take them."] = "%d donn\195\169es attendent un compagnon : il y en a un \195\160 port\195\169e, il les prendra.",
  ["%d records wait for a companion. No companion heard yet."] = "%d donn\195\169es attendent un compagnon. Aucun compagnon rep\195\169r\195\169 pour l'instant.",
  ["Your records were uploaded by a companion near you."] = "Tes donn\195\169es ont \195\169t\195\169 envoy\195\169es par un compagnon proche de toi.",
  ["Nothing to carry. A player near you with the companion will take your records."] = "Rien \195\160 relayer. Un joueur proche de toi avec le compagnon prendra tes donn\195\169es.",
  ["Carrying records is off: the shared channel is left and nothing is offered, kept or announced."] = "Le relais est d\195\169sactiv\195\169 : le canal commun est quitt\195\169, plus rien n'est propos\195\169, gard\195\169 ni annonc\195\169.",
  ["Carrying records is on."] = "Le relais de donn\195\169es est activ\195\169.",
  ["Carriers heard: %d. Shared channel: %s. Type /guilded carry off to stop."] = "Relais rep\195\169r\195\169s : %d. Canal commun : %s. Tape /guilded carry off pour arr\195\170ter.",
  ["carry channel joined"] = "rejoint",
  ["carry channel not available, using guild and group"] = "indisponible, la guilde et le groupe sont utilis\195\169s",
  ["carry channel not joined"] = "non rejoint",
  ["1 record is waiting."] = "1 donn\195\169e attend.",
  ["%d records are waiting."] = "%d donn\195\169es attendent.",
  ["1 record is waiting, since %s."] = "1 donn\195\169e attend, depuis %s.",
  ["%d records are waiting, since %s."] = "%d donn\195\169es attendent, depuis %s.",
  ["Carrying is off."] = "Le relais est d\195\169sactiv\195\169.",
  ["Sent, waiting for confirmation."] = "Envoy\195\169e, en attente de confirmation.",
  ["A player near you with the companion will take them."] = "Un joueur proche de toi avec le compagnon les prendra.",
  ["No player with the companion is near you yet."] = "Aucun joueur avec le compagnon n'est encore proche de toi.",
  ["Installing the companion sends them at once."] = "Installer le compagnon les envoie tout de suite.",
  ["Asking for a carrier is off. Guild and group carriers still work."] = "La recherche d'un relais est d\195\169sactiv\195\169e. Les relais de la guilde et du groupe fonctionnent toujours.",
  ["Asking for a carrier is on."] = "La recherche d'un relais est activ\195\169e.",
  -- 9.3 an abandoned run says why it will not count.
  ["This dungeon run (%s) ended before its final boss was killed (%d boss(es) down), so it will not count. If you did kill the final boss, type %s and tell an officer what it says."] = "Ce donjon (%s) s'est termin\195\169 avant la mort du boss final (%d boss vaincu(s)) : il ne comptera donc pas. Si tu as bien tu\195\169 le boss final, tape %s et dis aux officiers ce qui s'affiche.",
  -- 9.0.8 waiting dungeon runs and run receipts.
  ["%d dungeon run(s) have not reached Discord yet. Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "%d donjon(s) ne sont pas encore arriv\195\169s sur Discord. L'application Guilded Companion est-elle ouverte sur ce PC ? Lance-la depuis le menu D\195\169marrer de Windows : elle envoie tes donjons quand tu fais /reload ou te d\195\169connectes.",
  ["Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "L'application Guilded Companion est-elle ouverte sur ce PC ? Lance-la depuis le menu D\195\169marrer de Windows : elle envoie tes donjons quand tu fais /reload ou te d\195\169connectes.",
  ["They go to Discord when you /reload or log out while the Guilded Companion app is running."] = "Ils partent vers Discord quand tu fais /reload ou te d\195\169connectes pendant que l'application Guilded Companion est ouverte.",
  ["Received by Discord. Not scored: %s"] = "Re\195\167u par Discord. Sans points : %s",
  ["Counted with a guildmate's copy of this run"] = "Compt\195\169 avec la copie d'un membre de la guilde",
  ["Not completed"] = "Non termin\195\169",
  ["Played before the dungeon reset"] = "Jou\195\169 avant la remise \195\160 z\195\169ro des donjons",
  ["Run data could not be read"] = "Donn\195\169es illisibles",
  ["Outside the season window"] = "Hors de la p\195\169riode de la saison",
  ["Final boss kill not detected"] = "Boss final non d\195\169tect\195\169",
  ["Invite"] = "Inviter",
  ["Invite caller"] = "Inviter l'appelant",
  ["Invited %s to your party."] = "%s invit\195\169 dans ton groupe.",
  ["Could not invite %s."] = "Impossible d'inviter %s.",
  ["/guilded sos now | clear | status | defender on|off | chat on|off"] = "/guilded sos now | clear | status | defender on|off | chat on|off",
  ["You will get a loud alert when a guildmate in your zone calls for help."] = "Tu auras une alerte sonore quand un membre de ta zone appelle \195\160 l'aide.",
  ["You will only see a chat line when a guildmate calls for help."] = "Tu ne verras qu'une ligne de discussion quand un membre appelle \195\160 l'aide.",
  ["Call for help: defender %s, guild chat line %s."] = "Appel \195\160 l'aide : d\195\169fenseur %s, ligne de guilde %s.",
  ["Pick a raid core"] = "Choisir un core de raid",
  ["Choose or create the raid core (team) that loot and standings use."] = "Choisis ou cr\195\169e le core de raid utilis\195\169 pour le butin et les classements.",
  ["Opens Guilded inside the game's guild window: standings, crafting."] = "Ouvre Guilded dans la fen\195\170tre de guilde du jeu : classements, artisanat.",
  ["Opens Guilded inside the game's calendar."] = "Ouvre Guilded dans le calendrier du jeu.",
  ["Preview"] = "Aper\195\167u",
  ["Language follows your game client. /reload to update the window."] = "La langue suit celle du client du jeu. /reload pour actualiser la fen\195\170tre.",
  ["Language: German. /reload to update the window."] = "Langue : allemand. /reload pour actualiser la fen\195\170tre.",
  ["Language: Spanish. /reload to update the window."] = "Langue : espagnol. /reload pour actualiser la fen\195\170tre.",
  ["Public rankings: guildedwow.com/leaderboards/. This addon snapshot contains only your character."] = "Classements publics : guildedwow.com/leaderboards/. Cet instantan\195\169 contient uniquement ton personnage.",
  ["Public season rules. Legacy results may lack full evidence. Role totals are separate."] = "R\195\168gles de saison publiques. Preuves parfois incompl\195\168tes pour les anciens r\195\169sultats. Totaux par r\195\180le s\195\169par\195\169s.",
  ["Public season score: %d"] = "Score de saison public : %d",
  ["Public personal scores. Sync the companion, then reload. Guild scores may differ."] = "Scores publics personnels. Synchronise le compagnon, puis /reload. Les scores de guilde peuvent varier.",
  ["Administration"] = "Administration",
  ["Guild tools"] = "Outils de guilde",
  ["Guild rankings"] = "Classement de guilde",
  ["My progress"] = "Ma progression",
  ["Page %d / %d"] = "Page %d / %d",
  ["Run"] = "Donjon",
  ["Last result"] = "Dernier r\195\169sultat",
  ["Live timer"] = "Chronom\195\168tre",
  ["Click again"] = "Confirmer",
  ["Guilded dungeons"] = "Donjons Guilded",
  ["Enter a dungeon to start recording automatically."] = "Entre dans un donjon pour lancer le suivi automatique.",
  ["Dungeon recording is off in Settings."] = "Le suivi des donjons est d\195\169sactiv\195\169 dans Options.",
  ["Guilded will finish this after combat."] = "Guilded terminera apr\195\168s le combat.",
  ["Your standing"] = "Ton classement",
  ["Saving on this PC"] = "Sauvegarde sur ce PC",
  ["Dungeon runs are recorded locally. Verified seasonal scores require the optional connection."] = "Les donjons sont enregistr\195\169s localement. Les scores saisonniers v\195\169rifi\195\169s exigent la connexion facultative.",
  ["Guild members only. Best time / fixed target. Past seasons keep their original rules."] = "Guilde uniquement. Meilleur temps / cible fixe. Chaque saison garde ses r\195\168gles.",
  ["100 per dungeon + up to 20 speed. Only your best run counts."] = "100 par donjon + jusqu\226\128\153\195\160 20 de vitesse. Meilleure tentative uniquement.",
  ["Historical rules: 100 per distinct dungeon, no speed bonus."] = "Anciennes r\195\168gles : 100 par donjon distinct, sans bonus de vitesse.",
  ["Per-dungeon breakdown unavailable in this snapshot."] = "D\195\169tails par donjon indisponibles dans ce classement.",
  ["Breakdown unavailable"] = "D\195\169tails indisponibles",
  ["Not completed this season"] = "Non termin\195\169 cette saison",
  ["No target"] = "Sans cible",
  ["No current season score received yet."] = "Aucun score de la saison actuelle re\195\167u.",
  ["Guilded season score: %d"] = "Score saisonnier Guilded : %d",
  ["Previous"] = "Pr\195\169c\195\169dent",
  ["Next"] = "Suivant",
  ["Close"] = "Fermer",
  ["Dungeon overview"] = "Vue des donjons",
  ["Guilded scores"] = "Scores Guilded",
  ["Recorded bests - all time. Season standings are separate below."] = "Records locaux - toutes saisons. Classements saisonniers ci-dessous.",
  ["Guild members only. Local records and shared snapshots may be incomplete."] = "Guilde uniquement. Les records locaux et classements peuvent \195\170tre incomplets.",
  ["%s: %d recorded points / %d dungeons"] = "%s : %d points enregistr\195\169s / %d donjons",
  ["Not recorded"] = "Non enregistr\195\169",
  ["Dungeons %d / %d"] = "Donjons %d / %d",
  ["Past season"] = "Saison pass\195\169e",
  ["Current season"] = "Saison actuelle",
  ["Your season score"] = "Ton score saisonnier",
  ["Your score this week"] = "Ton score cette semaine",
  ["This week"] = "Cette semaine",
  ["This month"] = "Ce mois-ci",
  ["No scores this week yet."] = "Aucun score cette semaine.",
  ["Season scores arrive through your companion or a guild officer."] = "Les scores arrivent via le compagnon ou un officier de guilde.",
  ["Newer season"] = "Saison suivante",
  ["Older season"] = "Saison pr\195\169c\195\169dente",
  ["No saved dungeon result yet."] = "Aucun r\195\169sultat de donjon enregistr\195\169.",
  ["RUN COMPLETE"] = "DONJON TERMIN\195\137",
  ["Graveyard"] = "Cimeti\195\168re",
  ["Library"] = "Biblioth\195\168que",
  ["Armory"] = "Armurerie",
  ["Cathedral"] = "Cath\195\169drale",
  ["Bosses"] = "Boss",
  ["%d deaths"] = "%d mort(s)",
  ["%s DPS"] = "%s DPS",
  ["%s HPS"] = "%s HPS",
  ["%s damage taken"] = "%s d\195\169g\195\162ts subis",
  ["%d interrupts"] = "%d interruption(s)",
  ["%d dispels"] = "%d dissipation(s)",
  ["Role grades: each member's best grade (0-100) in each dungeon this season, averaged. A grade compares a run with the same role in the same dungeon. It never changes the dungeon rating."] = "Notes par r\195\180le : la meilleure note (0-100) de chaque membre dans chaque donjon cette saison, en moyenne. Une note compare un parcours au m\195\170me r\195\180le dans le m\195\170me donjon. Elle ne change jamais la cote des donjons.",
  ["Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change."] = "B\195\170ta : les notes par r\195\180le sont nouvelles. Leurs temps et leurs poids seront ajust\195\169s \195\160 mesure que d'autres parcours arrivent, alors les notes peuvent encore changer.",
  ["Tanks"] = "Tanks",
  ["Healers"] = "Soigneurs",
  ["Grade"] = "Note",
  ["Best"] = "Meilleure",
  ["No graded members yet. A run counts here once 20 runs of the same role and dungeon compare (every guild counts), and a member shows here with such runs in 3 dungeons. From 10 runs, a run shows an early grade, marked ~."] = "Aucun membre not\195\169 pour l'instant. Un parcours compte ici quand 20 parcours du m\195\170me r\195\180le et du m\195\170me donjon se comparent (toutes les guildes comptent), et un membre appara\195\174t ici avec de tels parcours dans 3 donjons. D\195\168s 10 parcours, un parcours montre une note provisoire, marqu\195\169e ~.",
  ["~ Early grade: fewer than 20 runs of that role compare here so far. It can still change by about 10 points."] = "~ Note provisoire : moins de 20 parcours de ce r\195\180le se comparent ici. Elle peut encore bouger d'environ 10 points.",
  ["No role grade yet (%s): this dungeon needs %d more runs of that role this season, all guilds counted."] = "Pas encore de note (%s) : ce donjon a besoin de %d parcours de plus de ce r\195\180le cette saison, toutes guildes confondues.",
  ["No role grade: the game's damage meter gave no numbers in this run."] = "Pas de note par r\195\180le : le compteur de d\195\169g\195\162ts du jeu n'a donn\195\169 aucun chiffre dans ce donjon.",
  ["deaths unknown"] = "morts non suivies",
  ["Received by Discord. See Season for official points."] = "Re\195\167u par Discord. Voir Saison pour les points officiels.",
  ["Saved in game. Type /reload or log out to let your companion upload it. Discord validates the run and awards points."] = "Enregistr\195\169 en jeu. Tape /reload ou d\195\169connecte-toi pour permettre l'envoi par le compagnon. Discord valide les points.",
  ["scores from recorded dungeon runs"] = "scores des donjons enregistr\195\169s",
  ["Your answers reach Discord with the next companion upload; Discord signups show here after it refreshes the standings."] = "Tes r\195\169ponses arrivent sur Discord avec le prochain envoi du compagnon ; les inscriptions Discord s'affichent ici apr\195\168s la mise \195\160 jour du classement.",
  ["Sign up"] = "S'inscrire",
  ["Tentative"] = "Provisoire",
  ["Race to 60"] = "Course au 60",
  ["Guild events in the Guilded tab: joins"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : arriv\195\169es",
  ["Guild events in the Guilded tab: leaves"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : d\195\169parts",
  ["Guild events in the Guilded tab: removals"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : renvois",
  ["Guild events in the Guilded tab: promotions"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : promotions",
  ["Guild events in the Guilded tab: demotions"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : r\195\169trogradations",
  ["Guild events in the Guilded tab: coming online"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : connexions",
  ["Guild events in the Guilded tab: going offline"] = "\195\137v\195\169nements de guilde dans l'onglet Guilded : d\195\169connexions",
  ["none"] = "aucun",
  ["unknown"] = "inconnu",
  ["sent"] = "accept\195\169",
  ["refused"] = "refus\195\169",
  ["error"] = "erreur",
  ["throttled"] = "limit\195\169",
  ["request"] = "demand\195\169",

  -- The tools window, officer pages included (Modules/Minimap.lua), and 4.6 loot lines
  ["%s: %d thing(s) to fix (see Me)."] = "%s : %d chose(s) \195\160 corriger (voir Moi).",
  ["Add player"] = "Ajouter un joueur",
  ["Boss"] = "Boss",
  ["Boss fight: %s - %s"] = "Combat de boss : %s - %s",
  ["Boss fight times"] = "Temps des combats de boss",
  ["Show live boss timer"] = "Afficher le chrono du boss",
  ["Hide the live timer without stopping fight recording or results."] = "Masquer le chrono sans arr\195\170ter l'enregistrement des combats ni les r\195\169sultats.",
  ["Defeated"] = "Vaincu",
  ["Failed attempt"] = "Tentative manqu\195\169e",
  ["Fight not timed"] = "Combat non chronom\195\169tr\195\169",
  ["Call the roll"] = "Lancer les d\195\169s",
  ["Click again to confirm"] = "Clique encore pour confirmer",
  ["Deletes every test raid and test dungeon run from this PC."] = "Supprime de ce PC tous les raids et donjons de test.",
  ["EP, GP and PR from Discord"] = "EP, GP et PR depuis Discord",
  ["Everything here is also a chat command: /guilded help lists them."] = "Tout ici est aussi une commande : /guilded help les liste.",
  ["Export and send"] = "Exporter et envoyer",
  ["Export data"] = "Exporter",
  ["Give loot"] = "Donner du butin",
  ["Loot and GP bidding are on the Loot tab."] = "Le butin et les ench\195\168res GP sont dans l'onglet Butin.",
  ["No bidding: give it to the selected Player for Min GP"] = "Sans ench\195\168re : le donner au joueur choisi pour les GP min.",
  ["No gear check yet. Press Check my gear."] = "Pas encore de v\195\169rification. Appuie sur V\195\169rifier mon \195\169quipement.",
  ["No standing yet."] = "Pas encore de classement.",
  ["Remind"] = "Rappeler",
  ["Run a raid"] = "Mener un raid",
  ["Send to Discord now"] = "Envoyer \195\160 Discord maintenant",
  ["Sending your data to Discord"] = "Envoi de tes donn\195\169es \195\160 Discord",
  ["Start duel"] = "Lancer le duel",
  ["Test tools (fake players, nothing reaches Discord)"] = "Outils de test (faux joueurs, rien ne va sur Discord)",
  ["Unsent changes"] = "Changements non envoy\195\169s",
  ["Your data reaches Discord after you /reload or log out (an officer's companion sends it)."] = "Tes donn\195\169es arrivent sur Discord apr\195\168s un /reload ou une d\195\169connexion (le compagnon d'un officier les envoie).",
  ["Your standing (from Discord)"] = "Ton classement (depuis Discord)",
  ["guild calendar and Discord raids"] = "calendrier de guilde et raids Discord",
  ["switch parts on or off, diagnostics"] = "activer ou couper des parties, diagnostic",
  ["the run being recorded, points"] = "la course en cours, les points",
  ["who can craft what, cooldowns"] = "qui fabrique quoi, temps de recharge",
  -- Options page (Modules/Options.lua)
  ["Switches for you only. Officers turn modules off for the whole guild with /guilded modules guild."] = "R\195\169glages pour toi seulement. Les officiers d\195\169sactivent un module pour toute la guilde avec /guilded modules guild.",
  ["Too many messages just now: wait a moment and try again."] = "Trop de messages en ce moment : patiente un instant et r\195\169essaie.",
  ["Flask and food are read from each player's buffs. Ask everyone to check refreshes gear and enchants too."] = "Flacons et nourriture sont lus dans les buffs de chaque joueur. Demander \195\160 tous de v\195\169rifier met aussi \195\160 jour l'\195\169quipement et les enchantements.",
  ["off"] = "d\195\169sactiv\195\169",
  ["Dungeons"] = "Donjons",
  ["on"] = "activ\195\169",
  ["opt-in provisional own-character postmatch capture"] = "capture provisoire de ton personnage apr\195\168s le match, sur option",
  ["Minimap button hidden? /guilded minimap show. Problem? Press Diagnostics and send a screenshot to an officer."] = "Bouton cach\195\169 ? /guilded minimap show. Un probl\195\168me ? Appuie sur Diagnostic et envoie une capture \195\160 un officier.",
  ["Start now"] = "D\195\169marrer",
  ["Complete"] = "Termin\195\169",
  ["Abandon"] = "Abandonner",
  ["Check"] = "V\195\169rifier",
  ["Recent runs"] = "Donjons r\195\169cents",
  ["Deaths %d"] = "Morts %d",
  ["waiting for the first pull"] = "en attente du premier pull",
  ["No dungeon run in progress. Enter a dungeon: the timer starts on the first pull and stops on the last boss."] = "Aucun donjon en cours. Entre dans un donjon : le chrono part au premier pull et s'arr\195\170te au dernier boss.",
  ["%d received by Discord, not counted yet: %s."] = "%d re\195\167u(s) par Discord, pas encore compt\195\169(s) : %s.",
  ["No dungeon run in progress. Saved runs: %d (%d waiting to reach Discord)."] = "Aucun donjon en cours. Donjons enregistr\195\169s : %d (%d en attente d'envoi vers Discord).",
  ["Your run %s was uploaded by %s's companion."] = "Ton donjon %s a \195\169t\195\169 envoy\195\169 par le compagnon de %s.",
  ["Your companion carries the runs of players in your group: on."] = "Ton compagnon transmet les donjons des joueurs de ton groupe : activ\195\169.",
  ["Your companion carries the runs of players in your group: off."] = "Ton compagnon transmet les donjons des joueurs de ton groupe : d\195\169sactiv\195\169.",
  ["Some old dungeon runs of another guild could no longer be sent and were removed."] = "Certains anciens donjons d'une autre guilde n'ont plus pu \195\170tre envoy\195\169s et ont \195\169t\195\169 retir\195\169s.",
  ["Not uploaded yet: %d of your runs."] = "Pas encore envoy\195\169s : %d de tes donjons.",
  ["%d guildmate run(s) are waiting: /reload sends them to your companion."] = "%d donjon(s) de guildmates attendent : /reload les envoie \195\160 ton compagnon.",
  ["on Discord"] = "sur Discord",
  ["waiting to sync"] = "en attente d'envoi",
  ["None yet."] = "Aucun pour l'instant.",
  ["Dungeon points - %s (from Discord)"] = "Points de donjon - %s (de Discord)",
  ["Dungeon points"] = "Points de donjon",
  ["No points yet. They come from Discord after an officer imports the runs."] = "Aucun point pour l'instant. Ils viennent de Discord apr\195\168s l'import par un officier.",
  ["Player"] = "Joueur",
  ["Target"] = "Cible",
  ["Right-click: check my gear"] = "Clic droit : v\195\169rifier mon \195\169quipement",
  ["Top by PR (from Discord, %s):"] = "Meilleurs PR (Discord, %s) :",
  ["Hide minimap button"] = "Cacher le bouton",
  ["Yours"] = "\195\128 toi",
  ["Crafted by"] = "Fabriqu\195\169 par",
  ["you"] = "toi",
  ["online"] = "en ligne",
  ["%s costs %d GP. Want it? Answer in the Guilded popup, or whisper me want or pass. The highest PR gets it (%ds)."] = "%s co\195\187te %d GP. Vous le voulez ? R\195\169pondez dans la fen\195\170tre Guilded, ou chuchotez-moi want ou pass. Le PR le plus \195\169lev\195\169 l'obtient (%ds).",
  ["No GP price is set for %s in %s. Set it on Discord (/core items), or run it with a price: /guilded council priority <GP> <item>."] = "Aucun prix GP n'est fix\195\169 pour %s dans %s. Fixe-le sur Discord (/core items), ou lance-le avec un prix : /guilded council priority <GP> <objet>.",
  ["Language: English. /reload to update the window."] = "Langue : anglais. /reload pour mettre la fen\195\170tre \195\160 jour.",
  ["Language: French. /reload to update the window."] = "Langue : fran\195\167ais. /reload pour mettre la fen\195\170tre \195\160 jour.",
  ["Explain Duel"] = "Expliquer le duel",
  ["Highest roll wins. A tie rolls again between the tied players. Just for fun, no gold."] = "Le plus haut gagne. En cas d'\195\169galit\195\169, les joueurs \195\160 \195\169galit\195\169 relancent. Pour le plaisir, sans or.",
  ["The lowest roll is out. The next round rolls up to that lowest number. Last one left wins. Just for fun, no gold."] = "Le plus bas est \195\169limin\195\169. Le tour suivant se joue jusqu'\195\160 ce nombre. Le dernier restant gagne. Pour le plaisir, sans or.",
  ["Then each rolls up to the number the other got (rolled 57? type /roll 57). Whoever rolls 1 loses. Just for fun, no gold."] = "Ensuite chacun lance jusqu'au nombre obtenu par l'autre (57 ? tapez /roll 57). Celui qui fait 1 perd. Pour le plaisir, sans or.",
  ["Your position is shared with the guild."] = "Ta position est partag\195\169e avec la guilde.",
  ["Your position is no longer shared."] = "Ta position n'est plus partag\195\169e.",
  ["%s has no dungeon score yet (a completed run recorded by Guilded)."] = "%s n'a pas encore de score de donjon (un donjon termin\195\169 enregistr\195\169 par Guilded).",
  ["%s: dungeon score %d (%d dungeons)"] = "%s : score de donjon %d (%d donjons)",
  ["(some of their runs were never seen by this client)"] = "(certains de ses donjons n'ont jamais \195\169t\195\169 vus par ce client)",
  ["Alert me for"] = "M'alerter pour",
  ["Close mine"] = "Fermer le mien",
  ["DPS"] = "DPS",
  ["Dungeon"] = "Donjon",
  ["Dungeon scores are off (Tools)."] = "Les scores de donjon sont d\195\169sactiv\195\169s (Outils).",
  ["Guild best"] = "Meilleurs de la guilde",
  ["Guild dungeon scores:"] = "Scores de donjon de la guilde :",
  ["Guilded dungeon score: %d (%d dungeons)"] = "Score de donjon Guilded : %d (%d donjons)",
  ["Healer"] = "Heal",
  ["Leveling"] = "Mont\195\169e de niveau",
  ["No dungeon scores yet: complete a dungeon with Guilded running."] = "Pas encore de scores de donjon : termine un donjon avec Guilded actif.",
  ["Other"] = "Autre",
  ["Post"] = "Publier",
  ["PvP"] = "PvP",
  ["Save alerts"] = "Enregistrer",
  ["Tank"] = "Tank",
  ["World"] = "Monde",
  ["any"] = "tous",
  ["as"] = "comme",
  ["deaths"] = "morts",
  ["guild record"] = "record de la guilde",
  ["post a group to the guild, dungeon scores"] = "publier un groupe pour la guilde, scores de donjon",
  ["score"] = "score",
  ["Clear all marks"] = "Effacer toutes les marques",
  ["Raid target icon on your target"] = "Ic\195\180ne de cible sur ta cible",
  ["Saved plans: "] = "Plans enregistr\195\169s : ",
  ["Skull, cross, square... on the group's tanks (from the roles in the raid frame, or main tanks)."] = "Cr\195\162ne, croix, carr\195\169... sur les tanks du groupe (selon les r\195\180les du cadre de raid, ou les tanks principaux).",
  ["World markers (click a number, then click the ground; leader or assistant)"] = "Marqueurs au sol (clique un num\195\169ro, puis le sol ; chef ou assistant)",
  -- Officer ledger sync (Modules/LedgerSync.lua)
  ["Only an officer can change ledger sync."] = "Seul un officier peut changer la synchro du registre.",
  ["Ledger sync is on. Officers who turn it on share EP/GP entries in game; nothing is deleted."] = "Synchro du registre activ\195\169e. Les officiers qui l'activent partagent leurs entr\195\169es EP/GP en jeu ; rien n'est supprim\195\169.",
  ["Ledger sync is off. Entries already received stay."] = "Synchro du registre d\195\169sactiv\195\169e. Les entr\195\169es d\195\169j\195\160 re\195\167ues restent.",
  ["Ledger sync is off. An officer turns it on with /guilded ledgersync on."] = "Synchro du registre d\195\169sactiv\195\169e. Un officier l'active avec /guilded ledgersync on.",
  ["Ledger sync: asked online officers to compare ledgers."] = "Synchro du registre : comparaison demand\195\169e aux officiers en ligne.",
  ["No other officer with ledger sync on has been seen yet. Sync needs two officers online at the same time."] = "Aucun autre officier avec la synchro du registre n'a encore \195\169t\195\169 vu. La synchro demande deux officiers en ligne en m\195\170me temps.",
  ["Over a week without another officer: entries sync only when two officers with sync on are online together."] = "Plus d'une semaine sans autre officier : les entr\195\169es se synchronisent seulement quand deux officiers avec la synchro sont en ligne ensemble.",
  -- 8.5 Track K: guildmate relay (Modules/GuildRelay.lua)
  -- 8.5: Forever full names
  -- Companion download window (9.0.1)
  ["Get the companion"] = "Obtenir le compagnon",
  ["Get the Windows companion"] = "Obtenir le compagnon Windows",
  ["The game cannot open web pages. Press Ctrl+C to copy the link, then paste it (Ctrl+V) in your browser."] = "Le jeu ne peut pas ouvrir de pages web. Appuie sur Ctrl+C pour copier le lien, puis colle-le (Ctrl+V) dans ton navigateur.",
  -- Roster admin sections (9.1)
  ["Notes"] = "Notes",
  ["GRM archive"] = "Archive GRM",
  ["Guild message"] = "Message de guilde",
  ["Local audit"] = "Audit local",
  ["Asks the game for a fresh guild roster. Do this before a bulk preview."] = "Demande au jeu une liste de guilde \195\160 jour. \195\128 faire avant un aper\195\167u group\195\169.",
  ["What this officer client changed, with the result of each change."] = "Ce que ce client officier a modifi\195\169, avec le r\195\169sultat de chaque changement.",
  ["Members who meet the promotion rules."] = "Membres qui remplissent les r\195\168gles de promotion.",
  ["Bulk changes: paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "Changements group\195\169s : colle des actions s\195\169par\195\169es par tabulation ou une archive GGRM1 convertie. Pr\195\169visualise avant de confirmer.",
  ["These use the paste box and confirmation phrase above. Confirm with IMPORT; recover with UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "Ces boutons utilisent la zone de collage et la phrase de confirmation ci-dessus. Confirme avec IMPORT ; annule avec UNDO IMPORT. Les archives restent sur ce personnage ; aucune note de guilde n'est modifi\195\169e.",
  -- Info and data page (9.1)
  ["Info and data"] = "Infos et donn\195\169es",
  ["status of data sync, relay, versions and more"] = "\195\169tat de la synchro, du relais, des versions et plus",
  -- Guilded Dungeons lines (9.0.1)
  ["Guilded is installed, so it records your dungeon runs: use /guilded dungeon. Guilded Dungeons stays quiet."] = "Guilded est install\195\169 et enregistre tes donjons : utilise /guilded dungeon. Guilded Dungeons reste silencieux.",
  ["Commands: /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto"] = "Commandes : /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto",
  -- In-game guild board (9.1)
  ["Guild board"] = "Classement",
  ["officers' news and open polls, vote from the game"] = "nouvelles des officiers et sondages ouverts, vote depuis le jeu",
  ["Guild news"] = "Nouvelles de la guilde",
  ["Open polls"] = "Sondages ouverts",
  ["More options"] = "Plus d'options",
  ["Post news"] = "Publier la nouvelle",
  -- First-run setup (20 Nov 2026)
  ["/guilded probe maps - write the game's map ids, names and rectangles to the saved variables for diagnostics; /guilded probe comm [auto] - test addon messages on a temporary channel and by whisper; /guilded probe auctions - check read-only what this client offers for auction achievements; /guilded probe guids - print the player, party and roster GUIDs the client gives (developer probe)"] = "/guilded probe maps - \195\169crit les identifiants, noms et rectangles des cartes du jeu dans les donn\195\169es sauvegard\195\169es pour le diagnostic ; /guilded probe comm [auto] - teste les messages d'addon sur un canal temporaire et en chuchotement ; /guilded probe auctions - v\195\169rifie en lecture seule ce que ce client offre pour les hauts faits de l'h\195\180tel des ventes ; /guilded probe guids - affiche les GUID du joueur, du groupe et de la liste de guilde fournis par le client (sonde pour le d\195\169veloppeur)",
  ["/guilded calendar check | sync | list | create [n]"] = "/guilded calendar check | sync | list | create [n]",
  ["/guilded dungeon status | results | start | complete | abandon | check | carry on|off"] = "/guilded dungeon status | results | start | complete | abandon | check | carry on|off",
  ["/guilded dungeons - open the dungeons window"] = "/guilded dungeons - ouvrir la fen\195\170tre des donjons",
  ["/guilded dungeon status | results | start | complete | abandon | check - dungeon runs"] = "/guilded dungeon status | results | start | complete | abandon | check - parties de donjon",
  ["/guilded carry ask on | off"] = "/guilded carry ask on | off",
  ["/guilded carry guild on | off"] = "/guilded carry guild on | off",
  ["/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - records carried for and by players near you"] = "/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - les dossiers transport\195\169s pour et par les joueurs proches",
  ["/guilded ready [ask||post||settings||require <check> on||off] - who in your group is ready (officers and group leaders; it runs by itself on every ready check; ask = every addon re-checks, post = tell the group)"] = "/guilded ready [ask||post||settings||require <check> on||off] - qui dans ton groupe est pr\195\170t (officiers et chefs de groupe ; se lance \195\160 chaque v\195\169rification ; ask = chaque addon rev\195\169rifie, post = le dire au groupe)",
  ["/guilded score [player||top [bracket]] - dungeon scores from the runs Guilded recorded"] = "/guilded score [joueur||top [tranche]] - cotes de donjon d'apr\195\168s les parties enregistr\195\169es par Guilded",
  ["Here: %s (id %s, %s, difficulty %s). Final boss from journal: %s"] = "Ici : %s (id %s, %s, difficult\195\169 %s). Boss final selon le journal : %s",
  ["not available (use Complete)"] = "inconnu (utilise Terminer)",
  ["/gdg cards reset - put the result and duel cards back where they start"] = "/gdg cards reset - remettre les cartes de r\195\169sultat et de duel \195\160 leur place de d\195\169part",
  ["/guilded cards reset - put the result and duel cards back where they start"] = "/guilded cards reset - remettre les cartes de r\195\169sultat et de duel \195\160 leur place de d\195\169part",
  -- 16 Dec 2026: streamer mode (Modules/StreamerMode.lua).
}

-- German and Spanish: all catalogued French-reference strings translated; unknown runtime text stays unchanged.
-- Translators edit a CSV, not these blocks: npm run locale -- export de, then import de (see
-- scripts/addon-locale.mjs), then npm run dungeons:sync.
-- BEGIN DE (written by npm run locale -- import; edit the CSV, not these lines)
local DE = {
  -- Test switch: never on an account with data (1 January 2027)
  -- Test switch: reload by hand (1 January 2027)
  -- The test switch for a second account (1 January 2027)
  -- Practice raid (1 January 2027)
  -- Posting the loot needs a group.
  -- The raid's loot list (Modules/RaidLoot.lua).
  -- One announcement, one roll (Modules/Council.lua): MS > OS +1 cores and /guilded rolls.
  -- Items to hand over (Modules/Trades.lua): cleared when either of the two has the addon, or by the Done button.
  -- Recruiting for a core raid and the game's calendar (31 Dec 2026)
  -- 31 Dec 2026: when a click or a post gets to Discord, in words (Modules/GroupFinder.lua, RaidSignup.lua)
  -- The event window's choices (31 Dec 2026)
  -- A raid's hours when it has a planned end (31 December 2026)
  -- 31 Dec 2026: the list beside the game's calendar event (Modules/RaidSignup.lua).
  -- 31 Dec 2026: answers shared between guildmates in game (Modules/SignupSync.lua).
  -- 31 Dec 2026: the raid sign-up page with everyone's name (Modules/RaidSignup.lua).
  -- Options > Officers: says who can change the ranks.
  -- 31 Dec 2026: the loot page and messages in the way the core picked, and no GP named that was not recorded (game check).
  -- Rolls in chat (Modules/Council.lua, the roll kind).
  ["/guilded rolls <item> [seconds] - everybody types /roll (main spec) or /roll 99 (off-spec) and Guilded lists them, the fewest +1 first"] = "/guilded rolls <Gegenstand> [Sekunden] - alle tippen /roll (Hauptspezialisierung) oder /roll 99 (Zweitspezialisierung) und Guilded listet sie, die wenigsten +1 zuerst",
  -- Shared officer ranks: the leader setup page.
  -- Shared officer ranks (Modules/OfficerRanks.lua).
  ["This is for officers. Your guild master picks the officer ranks in Guilded: Options, Officers."] = "Das ist f\195\188r Offiziere. Dein Gildenmeister w\195\164hlt die Offiziersr\195\164nge in Guilded: Optionen, Offiziere.",
  ["officer"] = "Offizier",
  ["Who is an officer in Guilded"] = "Wer in Guilded Offizier ist",
  -- Trade button: the pages that open the list.
  -- Trade button for items still to hand over (Modules/Trades.lua).
  -- Rolls that end on a timer (Modules/LootRoll.lua).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass, officer ranks and trade time).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  ["none yet"] = "noch keine",
  ["No score yet"] = "Noch keine Wertung",
  ["Your score for each dungeon shows here after your first counted run."] = "Deine Wertung pro Dungeon steht hier nach deinem ersten gez\195\164hlten Lauf.",
  ["No season scores yet"] = "Noch keine Saisonwertungen",
  ["No points recorded for this season."] = "Diese Saison noch keine Punkte.",
  -- 24 Dec 2026: PvP groups on the Guild groups page (Modules/GroupFinder.lua).
  ["The flasks and food the next raid needs, and who brings them."] = "Die Fl\195\164schchen und das Essen f\195\188r den n\195\164chsten Raid und wer sie mitbringt.",
  -- 24 Dec 2026: raid supplies (Modules/RaidSupplies.lua).
  -- 24 Dec 2026: the raid recap card (Modules/RaidRecap.lua).
  ["Your raid night on one card: bosses, tries, loot, who came."] = "Dein Raidabend auf einer Karte: Bosse, Versuche, Beute, wer dabei war.",
  -- 23 Dec 2026: the Guild groups page (Modules/GroupFinder.lua).
  ["The guild's open groups from the Discord group finder and the phone: join, leave, invite."] = "Die offenen Gruppen der Gilde aus der Discord-Gruppensuche und vom Handy: beitreten, verlassen, einladen.",
  -- 12 Dec 2026: Dragonflight-style crafting orders (CraftCatalog.lua, the Request sub-tab of CraftOrders.lua).
  ["Click for the next profession; after the last one, all professions again."] = "Klicke f\195\188r den n\195\164chsten Beruf; nach dem letzten wieder alle Berufe.",
  ["Weapons"] = "Waffen",
  ["One-handed"] = "Einh\195\164ndig",
  ["Two-handed"] = "Zweih\195\164ndig",
  ["Ammo"] = "Munition",
  ["Projectiles"] = "Projektile",
  ["Arrows"] = "Pfeile",
  ["Bullets"] = "Kugeln",
  ["Armor"] = "R\195\188stung",
  ["Cloth"] = "Stoff",
  ["Shoulders"] = "Schultern",
  ["Wrists"] = "Handgelenke",
  ["Leather"] = "Leder",
  ["Mail"] = "Kette",
  ["Plate"] = "Platte",
  ["Cloaks"] = "Umh\195\164nge",
  ["Shields"] = "Schilde",
  ["Jewelry and trinkets"] = "Schmuck und Schmuckst\195\188cke",
  ["Off-hand"] = "Nebenhand",
  ["Shirts"] = "Hemden",
  ["Relics"] = "Reliquien",
  ["Consumables"] = "Verbrauchsg\195\188ter",
  ["Potions"] = "Tr\195\164nke",
  ["Elixirs"] = "Elixiere",
  ["Flasks"] = "Fl\195\164schchen",
  ["Food and drink"] = "Essen und Trinken",
  ["Bandages"] = "Verb\195\164nde",
  ["Explosives"] = "Sprengstoffe",
  ["Devices"] = "Ger\195\164te",
  ["Item enhancements"] = "Gegenstandsverbesserungen",
  ["Scrolls"] = "Schriftrollen",
  ["Enchants"] = "Verzauberungen",
  ["Weapon"] = "Waffe",
  ["Two-hand weapon"] = "Zweihandwaffe",
  ["Boots"] = "Stiefel",
  ["Bracer"] = "Armschiene",
  ["Gloves"] = "Handschuhe",
  ["Cloak"] = "Umhang",
  ["Shield"] = "Schild",
  ["Necklace"] = "Halskette",
  ["Tinkers"] = "Basteleien",
  ["Bags"] = "Taschen",
  ["Reagent bags"] = "Reagenzientaschen",
  ["Special bags"] = "Spezialtaschen",
  ["Parts"] = "Teile",
  ["Metal and stone"] = "Metall und Stein",
  ["Elemental"] = "Elementar",
  ["Rods and oils"] = "Ruten und \195\150le",
  ["Miscellaneous"] = "Verschiedenes",
  ["Fireworks and toys"] = "Feuerwerk und Spielzeug",
  ["Gadgets"] = "Apparate",
  ["Stations and furniture"] = "Stationen und M\195\182bel",
  -- 12 Dec 2026: layer swap auto leave, hourly limit and world refresh (LayerInvite.lua).
  -- 11 Dec 2026: the Guild crafters panel beside a profession window (CrafterPanel.lua).
  -- 11 Dec 2026: Guilded's panel beside the game's Create Event window (Calendar.lua).
  -- 7 Dec 2026: open guild raids (RaidSignup.lua).
  ["You asked to lead %s. You send the invites and fill missing seats with pugs. It reaches Discord with the next companion upload."] = "Du hast angefragt, %s zu leiten. Du verschickst die Einladungen und f\195\188llst freie Pl\195\164tze mit Spielern von au\195\159erhalb. Das erreicht Discord mit dem n\195\164chsten Upload des Companions.",
  ["Who in the guild can craft the selected recipe."] = "Wer in der Gilde das gew\195\164hlte Rezept herstellen kann.",
  ["Duel results, a rating that starts at 1000 each season and head-to-head records. /gduels opens the window."] = "Duellergebnisse, eine Wertung, die jede Saison bei 1000 beginnt, und direkte Bilanzen. /gduels \195\182ffnet das Fenster.",
  ["A small card with the result, the record and the rank change after each of your duels."] = "Eine kleine Karte mit Ergebnis, Bilanz und Rang\195\164nderung nach jedem deiner Duelle.",
  ["One line in your own chat after each of your duels: who won. Only you see it."] = "Eine Zeile in deinem eigenen Chat nach jedem deiner Duelle: wer gewonnen hat. Nur du siehst sie.",
  ["Open the duels window"] = "Duellfenster \195\182ffnen",
  ["Dungeon run timer and personal records. /gdg opens the dungeons window, also a tab of the game's group finder."] = "Dungeon-Timer und pers\195\182nliche Rekorde. /gdg \195\182ffnet das Dungeon-Fenster, auch ein Reiter der Gruppensuche des Spiels.",
  -- 9.3.6 quiet login.
  -- Result card party table (9.3.5)
  ["Lv"] = "Stufe",
  ["This run"] = "Dieser Lauf",
  -- 9.3.2 records carried for players near you.
  ["Carrying records is turned off for the whole guild by an officer."] = "Das Weitergeben von Daten ist f\195\188r die ganze Gilde von einem Offizier ausgeschaltet.",
  ["Carrying records is allowed for the guild again."] = "Das Weitergeben von Daten ist f\195\188r die Gilde wieder erlaubt.",
  ["Guilded now hands your duel results to a nearby player's companion, and does the same for other players, so they reach Discord without a companion of your own. Type /guilded carry off to stop."] = "Guilded gibt deine Duellergebnisse jetzt an den Companion eines Spielers in der N\195\164he weiter und tut das auch f\195\188r andere Spieler, damit sie ohne eigenen Companion bei Discord ankommen. Mit /guilded carry off beendest du es.",
  ["Carrying records is off. Type /guilded carry on to turn it on."] = "Das Weitergeben von Daten ist aus. Mit /guilded carry on schaltest du es ein.",
  ["Your companion carries records for players near you: %d waiting for its next upload."] = "Dein Companion gibt Daten von Spielern in deiner N\195\164he weiter: %d warten auf seinen n\195\164chsten Upload.",
  ["1 record waits for a companion: one is in range and will take it."] = "1 Eintrag wartet auf einen Companion: einer ist in Reichweite und nimmt ihn mit.",
  ["1 record waits for a companion. No companion heard yet."] = "1 Eintrag wartet auf einen Companion. Noch keiner in der N\195\164he gefunden.",
  ["1 record waits for a companion"] = "1 Eintrag wartet auf einen Companion",
  ["%d records wait for a companion"] = "%d Eintr\195\164ge warten auf einen Companion",
  ["1 handed over to a companion"] = "1 an einen Companion \195\188bergeben",
  ["%d handed over to a companion"] = "%d an einen Companion \195\188bergeben",
  ["1 record handed over to a companion, waiting for its receipt."] = "1 Eintrag an einen Companion \195\188bergeben, Best\195\164tigung ausstehend.",
  ["%d records handed over to a companion, waiting for their receipts."] = "%d Eintr\195\164ge an einen Companion \195\188bergeben, Best\195\164tigungen ausstehend.",
  ["%d records wait for a companion: one is in range and will take them."] = "%d Eintr\195\164ge warten auf einen Companion: einer ist in Reichweite und nimmt sie mit.",
  ["%d records wait for a companion. No companion heard yet."] = "%d Eintr\195\164ge warten auf einen Companion. Noch keiner in der N\195\164he gefunden.",
  ["Your records were uploaded by a companion near you."] = "Deine Eintr\195\164ge wurden von einem Companion in deiner N\195\164he hochgeladen.",
  ["Nothing to carry. A player near you with the companion will take your records."] = "Nichts weiterzugeben. Ein Spieler in deiner N\195\164he mit dem Companion nimmt deine Eintr\195\164ge mit.",
  ["Carrying records is off: the shared channel is left and nothing is offered, kept or announced."] = "Das Weitergeben ist aus: der gemeinsame Kanal ist verlassen, nichts wird angeboten, gespeichert oder angek\195\188ndigt.",
  ["Carrying records is on."] = "Das Weitergeben von Daten ist an.",
  ["Carriers heard: %d. Shared channel: %s. Type /guilded carry off to stop."] = "Gefundene \195\156bermittler: %d. Gemeinsamer Kanal: %s. Mit /guilded carry off beendest du es.",
  ["carry channel joined"] = "beigetreten",
  ["carry channel not available, using guild and group"] = "nicht verf\195\188gbar, Gilde und Gruppe werden genutzt",
  ["carry channel not joined"] = "nicht beigetreten",
  ["1 record is waiting."] = "1 Eintrag wartet.",
  ["%d records are waiting."] = "%d Eintr\195\164ge warten.",
  ["1 record is waiting, since %s."] = "1 Eintrag wartet, seit %s.",
  ["%d records are waiting, since %s."] = "%d Eintr\195\164ge warten, seit %s.",
  ["Carrying is off."] = "Weitergabe ist aus.",
  ["Sent, waiting for confirmation."] = "Gesendet, Best\195\164tigung ausstehend.",
  ["A player near you with the companion will take them."] = "Ein Spieler in deiner N\195\164he mit dem Companion nimmt sie mit.",
  ["No player with the companion is near you yet."] = "Noch kein Spieler mit dem Companion in deiner N\195\164he.",
  ["Installing the companion sends them at once."] = "Mit dem installierten Companion werden sie sofort gesendet.",
  ["Asking for a carrier is off. Guild and group carriers still work."] = "Die Suche nach einem \195\156bermittler ist aus. Gilden- und Gruppen-\195\156bermittler funktionieren weiter.",
  ["Asking for a carrier is on."] = "Die Suche nach einem \195\156bermittler ist an.",
  ["This dungeon run (%s) ended before its final boss was killed (%d boss(es) down), so it will not count. If you did kill the final boss, type %s and tell an officer what it says."] = "Dieser Dungeon (%s) endete, bevor der letzte Boss besiegt war (%d Boss(e) erledigt), und z\195\164hlt daher nicht. Falls Ihr den letzten Boss doch besiegt habt, gebt %s ein und sagt einem Offizier, was dort steht.",
  -- 9.0.8 waiting dungeon runs and run receipts.
  ["%d dungeon run(s) have not reached Discord yet. Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "%d Dungeonlauf/-l\195\164ufe sind noch nicht bei Discord angekommen. L\195\164uft die App Guilded Companion auf diesem PC? Starte sie \195\188ber das Windows-Startmen\195\188: Sie sendet deine L\195\164ufe bei /reload oder beim Ausloggen.",
  ["%d dungeon run(s) waiting for the companion (%s for help)."] = "%d Dungeonlauf/-l\195\164ufe warten auf den Companion (%s f\195\188r Hilfe).",
  ["Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "L\195\164uft die App Guilded Companion auf diesem PC? Starte sie \195\188ber das Windows-Startmen\195\188: Sie sendet deine L\195\164ufe bei /reload oder beim Ausloggen.",
  ["They go to Discord when you /reload or log out while the Guilded Companion app is running."] = "Sie gehen bei /reload oder beim Ausloggen an Discord, wenn die App Guilded Companion l\195\164uft.",
  ["Received by Discord. Not scored: %s"] = "Von Discord empfangen. Keine Punkte: %s",
  ["Counted with a guildmate's copy of this run"] = "Mit der Kopie eines Gildenmitglieds gez\195\164hlt",
  ["Not completed"] = "Nicht abgeschlossen",
  ["Played before the dungeon reset"] = "Vor dem Dungeon-Reset gespielt",
  ["Run data could not be read"] = "Daten nicht lesbar",
  ["Outside the season window"] = "Au\195\159erhalb der Saison",
  ["Final boss kill not detected"] = "Endboss-Sieg nicht erkannt",
  ["Invite"] = "Einladen",
  ["Invite caller"] = "Rufer einladen",
  ["Invited %s to your party."] = "%s in deine Gruppe eingeladen.",
  ["Could not invite %s."] = "%s konnte nicht eingeladen werden.",
  ["/guilded sos now | clear | status | defender on|off | chat on|off"] = "/guilded sos now | clear | status | defender on|off | chat on|off",
  ["You will get a loud alert when a guildmate in your zone calls for help."] = "Du bekommst einen lauten Alarm, wenn ein Gildenmitglied in deiner Zone Hilfe ruft.",
  ["You will only see a chat line when a guildmate calls for help."] = "Du siehst nur eine Chatzeile, wenn ein Gildenmitglied Hilfe ruft.",
  ["Call for help: defender %s, guild chat line %s."] = "Hilferuf: Verteidiger %s, Gildenchat-Zeile %s.",
  ["-"] = "-",
  [", shared by %s"] = ", geteilt von %s",
  ["(some of their runs were never seen by this client)"] = "(dieser Client hat einige der L\195\164ufe nie gesehen)",
  ["%d deaths"] = "%d Tode",
  ["%s DPS"] = "%s DPS",
  ["%s HPS"] = "%s HPS",
  ["%s damage taken"] = "%s erlittener Schaden",
  ["%d interrupts"] = "%d Unterbrechungen",
  ["%d dispels"] = "%d Bannungen",
  ["Role grades: each member's best grade (0-100) in each dungeon this season, averaged. A grade compares a run with the same role in the same dungeon. It never changes the dungeon rating."] = "Rollennoten: die beste Note (0-100) jedes Mitglieds in jedem Dungeon dieser Saison, gemittelt. Eine Note vergleicht einen Lauf mit derselben Rolle im selben Dungeon. Sie \195\164ndert nie die Dungeon-Wertung.",
  ["Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change."] = "Beta: Rollennoten sind neu. Ihre Zeiten und Gewichtungen werden angepasst, sobald mehr L\195\164ufe eintreffen, daher k\195\182nnen sich Noten noch \195\164ndern.",
  ["Tanks"] = "Tanks",
  ["Healers"] = "Heiler",
  ["Grade"] = "Note",
  ["No graded members yet. A run counts here once 20 runs of the same role and dungeon compare (every guild counts), and a member shows here with such runs in 3 dungeons. From 10 runs, a run shows an early grade, marked ~."] = "Noch keine benoteten Mitglieder. Ein Lauf z\195\164hlt hier, sobald 20 L\195\164ufe derselben Rolle im selben Dungeon vergleichbar sind (alle Gilden z\195\164hlen), und ein Mitglied erscheint hier mit solchen L\195\164ufen in 3 Dungeons. Ab 10 L\195\164ufen zeigt ein Lauf eine vorl\195\164ufige Note, markiert mit ~.",
  ["~ Early grade: fewer than 20 runs of that role compare here so far. It can still change by about 10 points."] = "~ Vorl\195\164ufige Note: Bisher sind hier weniger als 20 L\195\164ufe dieser Rolle vergleichbar. Sie kann sich noch um etwa 10 Punkte \195\164ndern.",
  ["No role grade yet (%s): this dungeon needs %d more runs of that role this season, all guilds counted."] = "Noch keine Rollennote (%s): Dieser Dungeon braucht diese Saison noch %d L\195\164ufe dieser Rolle, alle Gilden z\195\164hlen.",
  ["No role grade: the game's damage meter gave no numbers in this run."] = "Keine Rollennote: Die Schadensanzeige des Spiels hat in diesem Lauf keine Zahlen geliefert.",
  ["%d:%02d"] = "%d:%02d",
  ["%s costs %d GP. Want it? Answer in the Guilded popup, or whisper me want or pass. The highest PR gets it (%ds)."] = "%s kostet %d GP. M\195\182chtest du es? Antworte im Guilded-Fenster oder fl\195\188stere mir want oder pass. Der h\195\182chste PR gewinnt (%ds).",
  ["%s has no dungeon score yet (a completed run recorded by Guilded)."] = "%s hat noch keine Dungeon-Wertung (abgeschlossener, von Guilded aufgezeichneter Lauf).",
  ["%s: %d recorded points / %d dungeons"] = "%s: %d aufgezeichnete Punkte / %d Dungeons",
  ["%s: %d thing(s) to fix (see Me)."] = "%s: %d Problem(e) zu beheben (siehe Ich).",
  ["%s: +%d points (season %d)."] = "%s: +%d Punkte (Saison %d).",
  ["%s: best %d distinct routes. * = provisional target; shared and locked for the season."] = "%s: beste %d unterschiedliche Routen. * = vorl\195\164ufige Zielzeit; f\195\188r die Saison gemeinsam festgelegt.",
  ["%s: best %d distinct routes. * = provisional target."] = "%s: beste %d unterschiedliche Routen. * = vorl\195\164ufige Zielzeit.",
  ["%s: best %d distinct routes. Verified route evidence required."] = "%s: beste %d unterschiedliche Routen. Gepr\195\188fte Routennachweise erforderlich.",
  ["%s: dungeon score %d (%d dungeons)"] = "%s: Dungeon-Wertung %d (%d Dungeons)",
  ["+"] = "+",
  ["100 per dungeon + up to 20 speed. Only your best run counts."] = "100 pro Dungeon + bis zu 20 f\195\188r Tempo. Nur dein bester Lauf z\195\164hlt.",
  ["200 at target. Best run per dungeon. Hover for boss records."] = "200 bei Zielzeit. Bester Lauf je Dungeon. F\195\188r Bossrekorde dar\195\188berfahren.",
  ["A new guild message is ready. Click the Update guild message button (the game only allows it from a click)."] = "Eine neue Gildennachricht ist bereit. Klicke auf die Schaltfl\195\164che Gildennachricht aktualisieren (das Spiel erlaubt es nur per Klick).",
  ["A new guild message is ready. Click the Update guild message button, then press Enter in the chat box."] = "Eine neue Gildennachricht ist bereit. Klicke auf die Schaltfl\195\164che Gildennachricht aktualisieren und dr\195\188cke dann Enter im Chatfenster.",
  ["Abandon"] = "Aufgeben",
  ["Add player"] = "Spieler hinzuf\195\188gen",
  ["Administration"] = "Verwaltung",
  ["Affixes"] = "Affixe",
  ["Alert me for"] = "Mich benachrichtigen f\195\188r",
  ["Your answers reach Discord with the next companion upload; Discord signups show here after it refreshes the standings."] = "Deine Antworten kommen mit dem n\195\164chsten Upload des Companions zu Discord; Discord-Anmeldungen erscheinen hier, sobald die Rangliste aktualisiert ist.",
  ["Sign up"] = "Anmelden",
  ["Tentative"] = "Vorl\195\164ufig",
  ["Race to 60"] = "Rennen auf 60",
  ["Guild events in the Guilded tab: joins"] = "Gildenereignisse im Guilded-Tab: Beitritte",
  ["Guild events in the Guilded tab: leaves"] = "Gildenereignisse im Guilded-Tab: Austritte",
  ["Guild events in the Guilded tab: removals"] = "Gildenereignisse im Guilded-Tab: Entfernungen",
  ["Guild events in the Guilded tab: promotions"] = "Gildenereignisse im Guilded-Tab: Bef\195\182rderungen",
  ["Guild events in the Guilded tab: demotions"] = "Gildenereignisse im Guilded-Tab: Degradierungen",
  ["Guild events in the Guilded tab: coming online"] = "Gildenereignisse im Guilded-Tab: Anmeldungen",
  ["Guild events in the Guilded tab: going offline"] = "Gildenereignisse im Guilded-Tab: Abmeldungen",
  ["any"] = "beliebig",
  ["ANY"] = "BELIEBIG",
  ["Any ranked clear"] = "Beliebiger gewerteter Abschluss",
  ["Apply next action"] = "N\195\164chste Aktion ausf\195\188hren",
  ["as"] = "als",
  ["The last boss kill was not recorded: this run cannot be rated."] = "Der letzte Boss-Kill wurde nicht aufgezeichnet: Dieser Lauf kann nicht gewertet werden.",
  ["Automatic guild message"] = "Automatische Gildennachricht",
  ["Away"] = "Abwesend",
  ["Below level range"] = "Unter dem Stufenbereich",
  ["Best next improvement"] = "N\195\164chste beste Verbesserung",
  ["Beta: best 8 distinct routes. Level 30. Maximum 3200. Provisional targets."] = "Beta: beste 8 unterschiedliche Routen. Stufe 30. Maximum 3200. Vorl\195\164ufige Zielzeiten.",
  ["Blizzard group finder"] = "Blizzard-Gruppensuche",
  ["Boss"] = "Boss",
  ["Boss fight times"] = "Bosskampfzeiten",
  ["Boss fight: %s - %s"] = "Bosskampf: %s - %s",
  ["Bosses"] = "Bosse",
  ["Bracket"] = "Stufenbereich",
  ["Breakdown unavailable"] = "Keine Aufschl\195\188sselung verf\195\188gbar",
  ["Bulk format: character [TAB] action [TAB] value. Actions: public, officer, promote, demote, kick."] = "Sammelformat: character [TAB] action [TAB] value. Aktionen: public, officer, promote, demote, kick.",
  ["Busy"] = "Besch\195\164ftigt",
  ["Call the roll"] = "Zum W\195\188rfeln aufrufen",
  ["Cancel plan"] = "Plan abbrechen",
  ["Check"] = "Pr\195\188fen",
  ["Only WoW Forever runs are scored"] = "Nur WoW-Forever-L\195\164ufe werden gewertet",
  ["Choose or create the raid core (team) that loot and standings use."] = "W\195\164hle oder erstelle die Raid-Stammgruppe f\195\188r Beute und Ranglisten.",
  ["Clear all marks"] = "Alle Markierungen l\195\182schen",
  ["Click again"] = "Erneut klicken",
  ["Click again to confirm"] = "Zum Best\195\164tigen erneut klicken",
  ["Close"] = "Schlie\195\159en",
  ["Close mine"] = "Meinen schlie\195\159en",
  ["Companion receipt recorded. Check the website or guild Season for validation and visibility."] = "Companion-Empfang best\195\164tigt. Pr\195\188fe Webseite oder Gildensaison auf Validierung und Sichtbarkeit.",
  ["Guilded recovered %d dungeon run(s) whose final boss was killed; they upload with your next sync."] = "Guilded hat %d Dungeon-Durchlauf/-D\195\188rchl\195\164ufe wiederhergestellt, bei denen der letzte Boss get\195\182tet wurde; sie werden bei deiner n\195\164chsten Synchronisierung hochgeladen.",
  ["Guilded recovered %d dungeon run(s) whose final boss was killed; they are offered to your group and guild."] = "Guilded hat %d Dungeon-Durchlauf/-D\195\188rchl\195\164ufe wiederhergestellt, bei denen der letzte Boss get\195\182tet wurde; sie werden deiner Gruppe und Gilde angeboten.",
  ["Sent to a group member's companion, not confirmed yet."] = "An das Companion-Programm eines Gruppenmitglieds gesendet, noch nicht best\195\164tigt.",
  ["Competitive boss records"] = "Wettbewerbs-Bossrekorde",
  ["Complete"] = "Abgeschlossen",
  ["COMPLETED"] = "ABGESCHLOSSEN",
  ["Completed"] = "Abgeschlossen",
  ["Abandoned"] = "Abgebrochen",
  ["Confirm plan"] = "Plan best\195\164tigen",
  ["Confirmation phrase / history search"] = "Best\195\164tigungsphrase / Verlaufssuche",
  ["Crafted by"] = "Hergestellt von",
  ["you"] = "du",
  ["online"] = "online",
  ["Removed the in-game event %s: its raid was cancelled on Discord."] = "Spieltermin %s entfernt: der Raid wurde auf Discord abgesagt.",
  ["Current season"] = "Aktuelle Saison",
  ["DAMAGER"] = "SCHADEN",
  ["deaths"] = "Tode",
  ["Deaths %d"] = "Tode %d",
  ["deaths unknown"] = "Tode unbekannt",
  ["Defeated"] = "Besiegt",
  ["Deletes every test raid and test dungeon run from this PC."] = "L\195\182scht alle Test-Raids und Test-Dungeon-L\195\164ufe von diesem PC.",
  ["Details"] = "Details",
  ["Different difficulty"] = "Andere Schwierigkeit",
  ["Different difficulty from the public rules"] = "Andere Schwierigkeit als die \195\182ffentlichen Regeln",
  ["DPS"] = "DPS",
  ["Duels: %d wins, %d losses (%d%%), streak %s."] = "Duelle: %d Siege, %d Niederlagen (%d%%), Serie %s.",
  ["Dungeon"] = "Dungeon",
  ["Dungeon overview"] = "Dungeon-\195\156bersicht",
  ["Dungeon points"] = "Dungeon-Punkte",
  ["Dungeon points - %s (from Discord)"] = "Dungeon-Punkte - %s (von Discord)",
  ["Dungeon recording is off in Settings."] = "Die Dungeon-Aufzeichnung ist in den Einstellungen aus.",
  ["Dungeon route unknown"] = "Dungeon-Route unbekannt",
  ["Dungeon runs are recorded locally. Verified seasonal scores require the optional connection."] = "Dungeon-L\195\164ufe werden lokal aufgezeichnet. Gepr\195\188fte Saisonwertungen erfordern die optionale Verbindung.",
  ["Dungeon scores are off (Tools)."] = "Dungeon-Wertungen sind aus (Werkzeuge).",
  ["Dungeons"] = "Dungeons",
  ["Dungeons %d / %d"] = "Dungeons %d / %d",
  ["Enter a dungeon to start recording automatically."] = "Betritt einen Dungeon, um die Aufzeichnung automatisch zu starten.",
  ["EP, GP and PR from Discord"] = "EP, GP und PR von Discord",
  ["error"] = "Fehler",
  ["Estimated public score / recorded duration"] = "Gesch\195\164tzte \195\182ffentliche Wertung / aufgezeichnete Dauer",
  ["Everything here is also a chat command: /guilded help lists them."] = "Alles hier ist auch als Chatbefehl verf\195\188gbar: /guilded help listet die Befehle auf.",
  ["Exact character names; one row per character. Notes: 31 bytes. Empty value for rank/removal."] = "Exakte Charakternamen; eine Zeile je Charakter. Notizen: 31 Bytes. Leerer Wert f\195\188r Rang\195\164nderung/Entfernung.",
  ["Explain Duel"] = "Duell erkl\195\164ren",
  ["Export and send"] = "Exportieren und senden",
  ["Export data"] = "Daten exportieren",
  ["Export GRM archive"] = "GRM-Archiv exportieren",
  ["Failed attempt"] = "Fehlversuch",
  ["Fight not timed"] = "Kampf nicht gemessen",
  ["Last season"] = "Letzte Saison",
  ["Flask and food are read from each player's buffs. Ask everyone to check refreshes gear and enchants too."] = "Fl\195\164schchen und Essen werden aus den St\195\164rkungszaubern jedes Spielers gelesen. Alle um Pr\195\188fung bitten aktualisiert auch Ausr\195\188stung und Verzauberungen.",
  ["Free"] = "Frei",
  ["Fri"] = "Fr",
  ["Friday"] = "Freitag",
  ["Fun and runs"] = "Spa\195\159 und L\195\164ufe",
  ["Give loot"] = "Beute vergeben",
  ["GRM confirmation: IMPORT. Recovery: UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "GRM-Best\195\164tigung: IMPORT. R\195\188ckg\195\164ngig: UNDO IMPORT. Archive bleiben auf diesem Charakter; Gildennotizen werden nicht ge\195\164ndert.",
  ["Group above the level range: -%d%%"] = "Gruppe \195\188ber dem Stufenbereich: -%d%%",
  ["Guild"] = "Gilde",
  ["Guild best"] = "Gildenbestzeit",
  ["guild calendar and Discord raids"] = "Gildenkalender und Discord-Raids",
  ["Guild dungeon scores:"] = "Dungeon-Wertungen der Gilde:",
  ["Guild members only. Best time / fixed target. Past seasons keep their original rules."] = "Nur Gildenmitglieder. Bestzeit / feste Zielzeit. Fr\195\188here Saisons behalten ihre urspr\195\188nglichen Regeln.",
  ["Guild members only. Local records and shared snapshots may be incomplete."] = "Nur Gildenmitglieder. Lokale Aufzeichnungen und geteilte Datenst\195\164nde k\195\182nnen unvollst\195\164ndig sein.",
  ["Guild message"] = "Gildennachricht",
  ["Guild message ready: click the Update guild message button (%s)."] = "Gildennachricht bereit: Klicke auf die Schaltfl\195\164che Gildennachricht aktualisieren (%s).",
  ["Guild message ready: click the Update guild message button, then press Enter (%s)."] = "Gildennachricht bereit: Klicke auf die Schaltfl\195\164che Gildennachricht aktualisieren und dr\195\188cke dann Enter (%s).",
  ["Guild rankings"] = "Gildenrangliste",
  ["guild record"] = "Gildenrekord",
  ["Guild tools"] = "Gildenwerkzeuge",
  ["Guild-wide: allowed (click to turn off for all)"] = "Gildenweit: erlaubt (klicken, um f\195\188r alle auszuschalten)",
  ["Guild-wide: turned off (click to allow)"] = "Gildenweit: ausgeschaltet (klicken zum Erlauben)",
  ["Guilded"] = "Guilded",
  ["Guilded dungeon score: %d (%d dungeons)"] = "Guilded-Dungeon-Wertung: %d (%d Dungeons)",
  ["Guilded dungeons"] = "Guilded-Dungeons",
  ["Guilded scores"] = "Guilded-Wertungen",
  ["Guilded season score: %d"] = "Guilded-Saisonwertung: %d",
  ["Healer"] = "Heiler",
  ["HEALER"] = "HEILER",
  ["Hide minimap button"] = "Minikartenknopf ausblenden",
  ["Hide the live timer without stopping fight recording or results."] = "Live-Timer ausblenden, ohne Kampfaufzeichnung oder Ergebnisse zu stoppen.",
  ["Highest roll wins. A tie rolls again between the tied players. Just for fun, no gold."] = "Der h\195\182chste Wurf gewinnt. Bei Gleichstand w\195\188rfeln nur die gleichstehenden Spieler erneut. Nur zum Spa\195\159, ohne Gold.",
  ["Historical rules: 100 per distinct dungeon, no speed bonus."] = "Historische Regeln: 100 pro unterschiedlichem Dungeon, kein Tempobonus.",
  ["Hover for the scenario."] = "F\195\188r das Szenario dar\195\188berfahren.",
  ["Import GRM"] = "GRM importieren",
  ["In time"] = "In der Zeit",
  ["Too many messages just now: wait a moment and try again."] = "Zu viele Nachrichten gerade: kurz warten und erneut versuchen.",
  ["Keeps the in-game guild message of the day current from an officer's game. Off by default; a manual edit pauses it."] = "H\195\164lt die Gildennachricht des Tages \195\188ber das Spiel eines Offiziers aktuell. Standardm\195\164\195\159ig aus; eine manuelle \195\132nderung pausiert sie.",
  ["Keystone level / official timer"] = "Schl\195\188sselsteinstufe / offizieller Timer",
  ["Language follows your game client. /reload to update the window."] = "Die Sprache folgt deinem Spielclient. /reload, um das Fenster zu aktualisieren.",
  ["Language: English. /reload to update the window."] = "Sprache: Englisch. /reload, um das Fenster zu aktualisieren.",
  ["Language: French. /reload to update the window."] = "Sprache: Franz\195\182sisch. /reload, um das Fenster zu aktualisieren.",
  ["Language: German. /reload to update the window."] = "Sprache: Deutsch. /reload, um das Fenster zu aktualisieren.",
  ["Language: Spanish. /reload to update the window."] = "Sprache: Spanisch. /reload, um das Fenster zu aktualisieren.",
  ["Last result"] = "Letztes Ergebnis",
  ["Ledger sync is off. An officer turns it on with /guilded ledgersync on."] = "Kassenbuch-Sync ist aus. Ein Offizier aktiviert ihn mit /guilded ledgersync on.",
  ["Ledger sync is off. Entries already received stay."] = "Kassenbuch-Sync ist aus. Bereits empfangene Eintr\195\164ge bleiben erhalten.",
  ["Ledger sync is on. Officers who turn it on share EP/GP entries in game; nothing is deleted."] = "Kassenbuch-Sync ist an. Offiziere, die ihn einschalten, teilen EP/GP-Eintr\195\164ge im Spiel; nichts wird gel\195\182scht.",
  ["Ledger sync: asked online officers to compare ledgers."] = "Kassenbuch-Sync: Offiziere, die online sind, um einen Vergleich gebeten.",
  ["Less detail"] = "Weniger Details",
  ["Level %d"] = "Stufe %d",
  ["Level 60: best 8 distinct routes. Maximum 3200. Verified route evidence required."] = "Stufe 60: beste 8 unterschiedliche Routen. Maximum 3200. Gepr\195\188fte Routennachweise erforderlich.",
  ["Level range not configured"] = "Stufenbereich nicht konfiguriert",
  ["Leveling"] = "Leveln",
  ["Levels %d-%d"] = "Stufen %d-%d",
  ["Live timer"] = "Live-Timer",
  ["Card art"] = "Kartenbild",
  ["Shows the dungeon's painting behind the result card. Turn it off to save a little memory."] = "Zeigt das Bild des Dungeons hinter der Ergebniskarte. Ausschalten spart etwas Speicher.",
  ["Local audit"] = "Lokales Pr\195\188fprotokoll",
  ["Loot and GP bidding are on the Loot tab."] = "Beute und GP-Gebote findest du im Reiter Beute.",
  ["Losses"] = "Niederlagen",
  ["milestones in guild chat"] = "Meilensteine im Gildenchat",
  ["Milestones: duel wins"] = "Meilensteine: Duellsiege",
  ["Milestones: profession skill"] = "Meilensteine: Berufsfertigkeit",
  ["Milestones: first dungeon clears"] = "Meilensteine: erste Dungeons",
  ["Milestones: honorable kills"] = "Meilensteine: ehrenhafte Kills",
  ["Milestones: level 10, 20..."] = "Meilensteine: Stufe 10, 20...",
  ["Minimap button hidden? /guilded minimap show. Problem? Press Diagnostics and send a screenshot to an officer."] = "Minikartenknopf verborgen? /guilded minimap show. Problem? Klicke auf Diagnose und sende einem Offizier einen Screenshot.",
  ["Mon"] = "Mo",
  ["Monday"] = "Montag",
  ["My progress"] = "Mein Fortschritt",
  ["Newer season"] = "Neuere Saison",
  ["Next"] = "Weiter",
  ["No bidding: give it to the selected Player for Min GP"] = "Ohne Gebote: an ausgew\195\164hlten Spieler f\195\188r min. GP vergeben",
  ["No current season score received yet."] = "Noch keine Wertung der aktuellen Saison empfangen.",
  ["No dungeon run in progress. Enter a dungeon: the timer starts on the first pull and stops on the last boss."] = "Kein Dungeon-Lauf aktiv. Betritt einen Dungeon: Der Timer startet beim ersten Pull und endet beim letzten Boss.",
  ["%d received by Discord, not counted yet: %s."] = "%d von Discord empfangen, noch nicht gez\195\164hlt: %s.",
  ["No dungeon run in progress. Saved runs: %d (%d waiting to reach Discord)."] = "Kein Dungeon-Lauf aktiv. Gespeicherte L\195\164ufe: %d (%d warten auf die \195\156bertragung an Discord).",
  ["Your run %s was uploaded by %s's companion."] = "Dein Lauf %s wurde vom Companion von %s hochgeladen.",
  ["Your companion carries the runs of players in your group: on."] = "Dein Companion \195\188bertr\195\164gt die L\195\164ufe der Spieler in deiner Gruppe: an.",
  ["Your companion carries the runs of players in your group: off."] = "Dein Companion \195\188bertr\195\164gt die L\195\164ufe der Spieler in deiner Gruppe: aus.",
  ["Some old dungeon runs of another guild could no longer be sent and were removed."] = "Einige alte L\195\164ufe einer anderen Gilde konnten nicht mehr gesendet werden und wurden entfernt.",
  ["Not uploaded yet: %d of your runs."] = "Noch nicht hochgeladen: %d deiner L\195\164ufe.",
  ["%d guildmate run(s) are waiting: /reload sends them to your companion."] = "%d Lauf/L\195\164ufe von Gildenmitgliedern warten: /reload sendet sie an deinen Companion.",
  ["No dungeon scores yet: complete a dungeon with Guilded running."] = "Noch keine Dungeon-Wertungen: Schlie\195\159e einen Dungeon mit laufendem Guilded ab.",
  ["No eligible timed boss kills recorded."] = "Keine zul\195\164ssigen zeitgemessenen Boss-Siege aufgezeichnet.",
  ["No further seasonal gain on this route."] = "Kein weiterer Saisonzuwachs auf dieser Route.",
  ["No gear check yet. Press Check my gear."] = "Noch kein Ausr\195\188stungscheck. Klicke auf Ausr\195\188stung pr\195\188fen.",
  ["No GP price is set for %s in %s. Set it on Discord (/core items), or run it with a price: /guilded council priority <GP> <item>."] = "F\195\188r %s in %s ist kein GP-Preis festgelegt. Lege ihn in Discord fest (/core items) oder starte mit einem Preis: /guilded council priority <GP> <item>.",
  ["No other officer with ledger sync on has been seen yet. Sync needs two officers online at the same time."] = "Noch kein anderer Offizier mit aktivem Kassenbuch-Sync gesehen. Zwei Offiziere m\195\188ssen gleichzeitig online sein.",
  ["No points yet. They come from Discord after an officer imports the runs."] = "Noch keine Punkte. Sie kommen von Discord, nachdem ein Offizier die L\195\164ufe importiert hat.",
  ["No public target for this route"] = "Keine \195\182ffentliche Zielzeit f\195\188r diese Route",
  ["No saved dungeon result yet."] = "Noch kein gespeichertes Dungeon-Ergebnis.",
  ["No scores this week yet."] = "Diese Woche noch keine Wertungen.",
  ["No scores yet."] = "Noch keine Wertungen.",
  ["No standing yet."] = "Noch kein Ranglistenstand.",
  ["No target"] = "Keine Zielzeit",
  ["none"] = "keine",
  ["None yet."] = "Noch keine.",
  ["Not completed this season"] = "Diese Saison nicht abgeschlossen",
  ["Not counted in best %d"] = "Z\195\164hlt nicht zu den besten %d",
  ["Not counted in best 8"] = "Z\195\164hlt nicht zu den besten 8",
  ["Not recorded"] = "Nicht aufgezeichnet",
  ["Nothing runs automatically. Refresh the roster before a bulk preview."] = "Nichts l\195\164uft automatisch. Aktualisiere den Kader vor einer Sammelvorschau.",
  ["Observed / not observed / unknown; potential class providers. This is not a required-buff checklist."] = "Beobachtet / nicht beobachtet / unbekannt; m\195\182gliche Klassenanbieter. Dies ist keine Liste erforderlicher St\195\164rkungszauber.",
  ["off"] = "aus",
  ["Older season"] = "\195\132ltere Saison",
  ["on"] = "an",
  ["on Discord"] = "auf Discord",
  ["On. Another officer's game writes the message (the lowest name online)."] = "An. Das Spiel eines anderen Offiziers schreibt die Nachricht (der niedrigste Name online).",
  ["On. The guild message was just updated."] = "An. Die Gildennachricht wurde gerade aktualisiert.",
  ["On. Waiting until you leave combat."] = "An. Wartet, bis du den Kampf verl\195\164sst.",
  ["Only an officer can change ledger sync."] = "Nur ein Offizier kann die Kassenbuch-Synchronisierung \195\164ndern.",
  ["Guilded will finish this after combat."] = "Guilded erledigt das nach dem Kampf.",
  ["Opens Guilded inside the game's calendar."] = "\195\150ffnet Guilded im Kalender des Spiels.",
  ["Opens Guilded inside the game's guild window: standings, crafting."] = "\195\150ffnet Guilded im Gildenfenster des Spiels: Ranglisten, Handwerk.",
  ["opt-in provisional own-character postmatch capture"] = "vorl\195\164ufige, freiwillige Aufzeichnung deines eigenen Charakters nach dem Match",
  ["Other"] = "Sonstiges",
  ["Over a week without another officer: entries sync only when two officers with sync on are online together."] = "Seit \195\188ber einer Woche kein anderer Offizier: Eintr\195\164ge werden nur synchronisiert, wenn zwei Offiziere mit aktivem Sync gleichzeitig online sind.",
  ["Overall"] = "Gesamt",
  ["Overlevel carry"] = "Hilfe durch \195\188berstufige Spieler",
  ["Overlevel: this route cannot add ranked points."] = "\195\156berstufig: Diese Route kann keine Ranglistenpunkte hinzuf\195\188gen.",
  ["Overtime"] = "\195\156ber der Zeit",
  ["Overview"] = "\195\156bersicht",
  ["Page %d / %d"] = "Seite %d / %d",
  ["Participation-only route"] = "Route nur f\195\188r Teilnahme",
  ["Party levels missing"] = "Gruppenstufen fehlen",
  ["Party levels outside the public range"] = "Gruppenstufen au\195\159erhalb des \195\182ffentlichen Bereichs",
  ["Party levels unknown"] = "Gruppenstufen unbekannt",
  ["Past season"] = "Vergangene Saison",
  ["Past season: recorded results only."] = "Fr\195\188here Saison: nur aufgezeichnete Ergebnisse.",
  ["Paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "F\195\188ge tabulatorgetrennte Aktionen oder ein konvertiertes GGRM1-Archiv ein. Vor dem Best\195\164tigen Vorschau pr\195\188fen.",
  ["Per-dungeon breakdown unavailable in this snapshot."] = "Keine Aufschl\195\188sselung nach Dungeon in diesem Datenstand verf\195\188gbar.",
  ["Pick a raid core"] = "Raid-Stammgruppe w\195\164hlen",
  ["Player"] = "Spieler",
  ["Post"] = "Posten",
  ["post a group to the guild, dungeon scores"] = "Gruppe in der Gilde ausschreiben, Dungeon-Wertungen",
  ["Potential providers"] = "M\195\182gliche Anbieter",
  ["Prepares the guild message of the day from an officer's game: one click on a button updates it (the game does not allow it automatically). Off by default; a manual edit pauses it."] = "Bereitet die Gildennachricht des Tages vom Spiel eines Offiziers aus vor: Ein Klick auf eine Schaltfl\195\164che aktualisiert sie (das Spiel erlaubt es nicht automatisch). Standardm\195\164\195\159ig aus; eine manuelle \195\132nderung pausiert sie.",
  ["Prepares the guild message of the day: a click on a button opens the chat box with the game's /gmotd command, and you press Enter (the game does not let addons set it). Off by default; a manual edit pauses it."] = "Bereitet die Gildennachricht des Tages vor: Ein Klick auf eine Schaltfl\195\164che \195\182ffnet das Chatfenster mit dem /gmotd-Befehl des Spiels, und du dr\195\188ckst Enter (das Spiel erlaubt Addons nicht, sie zu setzen). Standardm\195\164\195\159ig aus; eine manuelle \195\132nderung pausiert sie.",
  ["Practice run"] = "\195\156bungslauf",
  ["Preview"] = "Vorschau",
  ["Preview actions"] = "Aktionsvorschau",
  ["Preview GRM"] = "GRM-Vorschau",
  ["Previous"] = "Zur\195\188ck",
  ["Provisional targets, fixed for this season. Hover for boss records."] = "Vorl\195\164ufige Zielzeiten, f\195\188r diese Saison festgelegt. F\195\188r Bossrekorde dar\195\188berfahren.",
  ["Public personal scores. Sync the companion, then reload. Guild scores may differ."] = "Pers\195\182nliche \195\182ffentliche Wertungen. Synchronisiere den Companion und lade dann mit /reload neu. Gildenwertungen k\195\182nnen abweichen.",
  ["Public rankings: guildedwow.com/leaderboards/. This addon snapshot contains only your character."] = "\195\150ffentliche Ranglisten: guildedwow.com/leaderboards/. Dieser Addon-Datenstand enth\195\164lt nur deinen Charakter.",
  ["Public season rules. Legacy results may lack full evidence. Role totals are separate."] = "\195\150ffentliche Saisonregeln. \195\132lteren Ergebnissen k\195\182nnen vollst\195\164ndige Nachweise fehlen. Rollensummen werden getrennt gef\195\188hrt.",
  ["Public season score: %d"] = "\195\150ffentliche Saisonwertung: %d",
  ["PvP"] = "PvP",
  ["Raid target icon on your target"] = "Raid-Zielsymbol auf deinem Ziel",
  ["Ready: press Enter in the chat box to apply the guild message."] = "Bereit: Dr\195\188cke Enter im Chatfenster, um die Gildennachricht zu \195\188bernehmen.",
  ["Received by Discord. See Season for official points."] = "Von Discord empfangen. Offizielle Punkte findest du unter Saison.",
  ["Recent runs"] = "Letzte L\195\164ufe",
  ["Recorded bests - all time. Season standings are separate below."] = "Aufgezeichnete Bestleistungen - insgesamt. Saisonranglisten stehen getrennt darunter.",
  ["Recovery preview"] = "Wiederherstellungsvorschau",
  ["refused"] = "abgelehnt",
  ["Remind"] = "Erinnern",
  ["Reopen: /gdg results"] = "Erneut \195\182ffnen: /gdg results",
  ["Reopen: /guilded dungeon results"] = "Erneut \195\182ffnen: /guilded dungeon results",
  ["Replaces: "] = "Ersetzt: ",
  ["request"] = "Anfrage",
  ["Required encounter evidence missing"] = "Erforderlicher Begegnungsnachweis fehlt",
  ["Requires the route's minimum level."] = "Erfordert die Mindeststufe der Route.",
  ["Right-click: check my gear"] = "Rechtsklick: Ausr\195\188stung pr\195\188fen",
  ["Role scores are separate; unknown roles are not assigned."] = "Rollenwertungen sind getrennt; unbekannte Rollen werden nicht zugewiesen.",
  ["Run"] = "Lauf",
  ["Run a raid"] = "Raid leiten",
  ["RUN COMPLETE"] = "LAUF ABGESCHLOSSEN",
  ["Graveyard"] = "Friedhof",
  ["Library"] = "Bibliothek",
  ["Armory"] = "Waffenkammer",
  ["Cathedral"] = "Kathedrale",
  ["Run not completed"] = "Lauf nicht abgeschlossen",
  ["Sat"] = "Sa",
  ["Saturday"] = "Samstag",
  ["Save"] = "Speichern",
  ["Save alerts"] = "Benachrichtigungen speichern",
  ["Saved in game. Type /reload or log out to let your companion upload it. Discord validates the run and awards points."] = "Im Spiel gespeichert. Nutze /reload oder logge dich aus, damit dein Companion hochladen kann. Discord pr\195\188ft den Lauf und vergibt Punkte.",
  ["Saved in game. Type /reload or log out, then let your paired companion sync. Upload and public listing are not confirmed here."] = "Im Spiel gespeichert. Nutze /reload oder logge dich aus und lasse den verkn\195\188pften Companion synchronisieren. Upload und \195\182ffentliche Auflistung werden hier nicht best\195\164tigt.",
  ["Saved plans: "] = "Gespeicherte Pl\195\164ne: ",
  ["Saving on this PC"] = "Auf diesem PC speichern",
  ["Say your milestones (levels, first dungeon clears, honorable kills, duel wins) once in guild chat so guildmates can cheer. On by default; untick to turn them off."] = "Sage deine Meilensteine (Stufen, erste Dungeon-Abschl\195\188sse, ehrenvolle Siege, Duellsiege) einmal im Gildenchat an, damit deine Gildenmitglieder jubeln k\195\182nnen. Standardm\195\164\195\159ig an; Haken entfernen zum Ausschalten.",
  ["Say your milestones in guild chat (on by default)."] = "Sage deine Meilensteine im Gildenchat an (standardm\195\164\195\159ig an).",
  ["Scenario at level %d (party maximum)."] = "Szenario auf Stufe %d (Gruppenmaximum).",
  ["Scenario only: final-boss evidence and 80% presence required. No confirmation yet."] = "Nur ein Szenario: Nachweis des letzten Bosses und 80% Anwesenheit erforderlich. Noch keine Best\195\164tigung.",
  ["score"] = "Wertung",
  ["scores from recorded dungeon runs"] = "Wertungen aus aufgezeichneten Dungeon-L\195\164ufen",
  ["Search GRM history"] = "GRM-Verlauf durchsuchen",
  ["Season"] = "Saison",
  ["Season scores arrive through your companion or a guild officer."] = "Saisonwertungen werden \195\188ber deinen Companion oder einen Gildenoffizier \195\188bertragen.",
  ["Season: %s"] = "Saison: %s",
  ["Send to Discord now"] = "Jetzt an Discord senden",
  ["Sending your data to Discord"] = "Deine Daten an Discord senden",
  ["sent"] = "gesendet",
  ["Show live boss timer"] = "Live-Bosstimer anzeigen",
  ["Skull, cross, square... on the group's tanks (from the roles in the raid frame, or main tanks)."] = "Totenkopf, Kreuz, Quadrat ... auf den Tanks der Gruppe (laut Rollen im Raidfenster oder Haupttanks).",
  ["Start duel"] = "Duell starten",
  ["Start now"] = "Jetzt starten",
  ["Sun"] = "So",
  ["Sunday"] = "Sonntag",
  ["switch parts on or off, diagnostics"] = "Teile ein- oder ausschalten, Diagnose",
  ["Switches for you only. Officers turn modules off for the whole guild with /guilded modules guild."] = "Nur deine eigenen Schalter. Offiziere deaktivieren Module gildenweit mit /guilded modules guild.",
  ["Sync your companion for improvement scenarios and role details."] = "Synchronisiere deinen Companion f\195\188r Verbesserungsszenarien und Rollendetails.",
  ["Talents, level, chosen blessings and party range affect coverage. Hidden or offline auras remain unknown."] = "Talente, Stufe, gew\195\164hlte Segen und Gruppenreichweite beeinflussen die Abdeckung. Verborgene oder Offline-Auren bleiben unbekannt.",
  ["Tank"] = "Tank",
  ["TANK"] = "TANK",
  ["Target"] = "Ziel",
  ["Target %s / time %s\nTime rating %d (50-400) / level penalty %d%%\nProvisional public estimate; guild rules may differ."] = "Zielzeit %s / Zeit %s\nZeitwertung %d (50-400) / Stufenabzug %d%%\nVorl\195\164ufige \195\182ffentliche Sch\195\164tzung; Gildenregeln k\195\182nnen abweichen.",
  ["Target %s / time %s\nTime rating %d (50-400) / bosses %s / level penalty %d%%\nEstimate with this season's rules; the Discord receipt is final."] = "Zielzeit %s / Zeit %s\nZeitwertung %d (50-400) / Bosse %s / Stufenabzug %d%%\nSch\195\164tzung nach den Regeln der Saison; die Discord-Best\195\164tigung z\195\164hlt.",
  ["Party too small"] = "Gruppe zu klein",
  ["Waits for an officer's review: much faster than the target"] = "Wartet auf die Pr\195\188fung eines Offiziers: viel schneller als die Zielzeit",
  ["Target not calibrated"] = "Zielzeit nicht kalibriert",
  ["Test tools (fake players, nothing reaches Discord)"] = "Testwerkzeuge (erfundene Spieler, nichts erreicht Discord)",
  ["Test tools (fake players; saved tests can sync to Discord)"] = "Tests (fiktive Spieler; gespeicherte Tests k\195\182nnen Discord erreichen)",
  ["The lowest roll is out. The next round rolls up to that lowest number. Last one left wins. Just for fun, no gold."] = "Der niedrigste Wurf scheidet aus. In der n\195\164chsten Runde wird bis zu dieser niedrigsten Zahl gew\195\188rfelt. Der letzte verbleibende Spieler gewinnt. Nur zum Spa\195\159, ohne Gold.",
  ["the run being recorded, points"] = "aktueller aufgezeichneter Lauf, Punkte",
  ["Then each rolls up to the number the other got (rolled 57? type /roll 57). Whoever rolls 1 loses. Just for fun, no gold."] = "Dann w\195\188rfelt jeder bis zur Zahl des anderen (57 gew\195\188rfelt? Nutze /roll 57). Wer 1 w\195\188rfelt, verliert. Nur zum Spa\195\159, ohne Gold.",
  ["This game client cannot change the guild message from an addon, so nothing is written."] = "Dieser Spielclient erlaubt es einem Addon nicht, die Gildennachricht zu \195\164ndern, daher wird nichts geschrieben.",
  ["This game client cannot prepare the guild message command (/gmotd), so nothing is offered."] = "Dieser Spielclient kann den Gildennachrichten-Befehl (/gmotd) nicht vorbereiten, daher wird nichts angeboten.",
  ["This month"] = "Dieser Monat",
  ["This week"] = "Diese Woche",
  ["throttled"] = "gedrosselt",
  ["Thu"] = "Do",
  ["Thursday"] = "Donnerstag",
  ["today %s"] = "heute %s",
  ["Top by PR (from Discord, %s):"] = "Beste nach PR (von Discord, %s):",
  ["Tue"] = "Di",
  ["Tuesday"] = "Dienstag",
  ["Undo GRM import"] = "GRM-Import r\195\188ckg\195\164ngig machen",
  ["unknown"] = "unbekannt",
  ["Unknown"] = "Unbekannt",
  ["Unranked"] = "Ungewertet",
  ["Unrated"] = "Ungewertet",
  ["Unsent changes"] = "Ungesendete \195\132nderungen",
  ["Updated %s%s."] = "Aktualisiert %s%s.",
  ["View plan / status"] = "Plan / Status ansehen",
  ["waiting for the first pull"] = "warte auf den ersten Pull",
  ["waiting to sync"] = "warte auf Synchronisierung",
  ["Wed"] = "Mi",
  ["Wednesday"] = "Mittwoch",
  ["who can craft what, cooldowns"] = "wer was herstellen kann, Abklingzeiten",
  ["Win rate"] = "Siegquote",
  ["Wins"] = "Siege",
  ["World"] = "Welt",
  ["World markers (click a number, then click the ground; leader or assistant)"] = "Weltmarkierungen (Zahl anklicken, dann den Boden; Leiter oder Assistent)",
  ["yesterday %s"] = "gestern %s",
  ["You are not in a guild."] = "Du bist in keiner Gilde.",
  ["Your data reaches Discord after you /reload or log out (an officer's companion sends it)."] = "Deine Daten erreichen Discord nach /reload oder dem Ausloggen (ein Offiziers-Companion sendet sie).",
  ["Your position is no longer shared."] = "Deine Position wird nicht mehr geteilt.",
  ["Your position is shared with the guild."] = "Deine Position wird mit der Gilde geteilt.",
  ["Your score this week"] = "Deine Wertung diese Woche",
  ["Your season score"] = "Deine Saisonwertung",
  ["Your standing"] = "Dein Stand",
  ["Your standing (from Discord)"] = "Dein Ranglistenstand (von Discord)",
  ["Yours"] = "Deine",
  ["Share EP/GP history with guildmates"] = "EP/GP-Verlauf mit Gildenmitgliedern teilen",
  -- 8.5 Track K: guildmate relay (Modules/GuildRelay.lua)
  -- 8.5: Forever full names
  ["Promote from the guild roster: right-click the name, then Promote (or set the rank to Member)."] = "In der Gildenliste bef\195\182rdern: Namen rechtsklicken, dann Bef\195\182rdern (oder Rang Mitglied setzen).",
  ["Copy name"] = "Namen kopieren",
  ["Login summary on"] = "Login-Zusammenfassung an",
  ["Login summary off"] = "Login-Zusammenfassung aus",
  ["Stop the login summary."] = "Beendet die Login-Zusammenfassung.",
  ["Login summary: what changed since your last login. Main names: an alt's main name shown in guild chat."] = "Login-Zusammenfassung: was sich seit deinem letzten Login ge\195\164ndert hat. Hauptnamen: der Hauptname eines Alts im Gildenchat.",
  -- NEEDS NATIVE REVIEW (9.5.2): the nine promotion copy-mode lines below (Copy command ... paste it in chat) are machine-written.
  ["%d steps"] = "%d Schritte",
  ["Open guild roster"] = "Gildenliste \195\182ffnen",
  ["An alt rank is in the way. Promote from the guild roster."] = "Ein Alt-Rang ist im Weg. In der Gildenliste bef\195\182rdern.",
  ["Copy %s for the highlighted row (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Kopiere %s f\195\188r die markierte Zeile (Strg+C), f\195\188ge es im Chatfeld ein (Strg+V) und dr\195\188cke Enter.",
  ["%d waiting for a guild invite."] = "%d warten auf eine Gildeneinladung.",
  ["Copy %s (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Kopiere %s (Strg+C), f\195\188ge es im Chatfeld ein (Strg+V) und dr\195\188cke Enter.",
  ["Copy with Ctrl+C, then paste in chat"] = "Mit Strg+C kopieren, dann im Chat einf\195\188gen",  ["Type %s to invite them."] = "Tippe %s, um den Spieler einzuladen.",
  ["The game would not send the invite. Invite them by hand."] = "Das Spiel hat die Einladung nicht gesendet. Lade den Spieler von Hand ein.",
  -- Companion download window (9.0.1)
  ["Get the companion"] = "Companion holen",
  ["Get the Windows companion"] = "Windows-Companion holen",
  ["The game cannot open web pages. Press Ctrl+C to copy the link, then paste it (Ctrl+V) in your browser."] = "Das Spiel kann keine Webseiten \195\182ffnen. Dr\195\188cke Strg+C, um den Link zu kopieren, und f\195\188ge ihn (Strg+V) in deinem Browser ein.",
  ["Press %s to promote %s (one key press each)."] = "Dr\195\188cke %s, um %s zu bef\195\182rdern (ein Tastendruck pro Mitglied).",
  ["rank %s to the next rank up (linked to Discord)"] = "Rang %s zum n\195\164chsth\195\182heren Rang (mit Discord verkn\195\188pft)",
  -- Roster admin sections (9.1)
  ["Notes"] = "Notizen",
  ["GRM archive"] = "GRM-Archiv",
  ["Asks the game for a fresh guild roster. Do this before a bulk preview."] = "Fordert eine neue Gildenliste an. Vor einer Sammelvorschau ausf\195\188hren.",
  ["What this officer client changed, with the result of each change."] = "Was dieser Offiziersclient ge\195\164ndert hat, mit dem Ergebnis jeder \195\132nderung.",
  ["Members who meet the promotion rules."] = "Mitglieder, die die Bef\195\182rderungsregeln erf\195\188llen.",
  ["Bulk changes: paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "Sammel\195\164nderungen: F\195\188ge tab-getrennte Aktionen oder ein konvertiertes GGRM1-Archiv ein. Vor dem Best\195\164tigen Vorschau ansehen.",
  ["These use the paste box and confirmation phrase above. Confirm with IMPORT; recover with UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "Diese nutzen das Einf\195\188gefeld und die Best\195\164tigungsphrase oben. Mit IMPORT best\195\164tigen; mit UNDO IMPORT r\195\188ckg\195\164ngig machen. Archive bleiben auf diesem Charakter; keine Gildennotizen werden ge\195\164ndert.",
  -- Info and data page (9.1)
  ["Info and data"] = "Info und Daten",
  ["status of data sync, relay, versions and more"] = "Stand von Sync, Weiterleitung, Versionen und mehr",
  -- Guilded Dungeons lines (9.0.1)
  ["Guilded is installed, so it records your dungeon runs: use /guilded dungeon. Guilded Dungeons stays quiet."] = "Guilded ist installiert und zeichnet deine Dungeon-Durchl\195\164ufe auf: nutze /guilded dungeon. Guilded Dungeons bleibt still.",
  ["Commands: /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto"] = "Befehle: /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto",
  -- In-game guild board (9.1)
  ["Guild board"] = "Gildenbrett",
  ["officers' news and open polls, vote from the game"] = "Neuigkeiten der Offiziere und offene Umfragen, im Spiel abstimmen",
  ["Guild news"] = "Gildenneuigkeiten",
  ["Open polls"] = "Offene Umfragen",
  ["More options"] = "Weitere Optionen",
  ["Post news"] = "Neuigkeit posten",
  ["My season"] = "Meine Saison",
  ["Runs"] = "L\195\164ufe",
  ["More"] = "Mehr",
  ["Current run"] = "Aktueller Lauf",
  ["Show role"] = "Rolle anzeigen",
  ["Recording starts and ends by itself in a dungeon. Use these only to fix a run."] = "Die Aufzeichnung startet und endet im Dungeon von selbst. Nutze diese nur, um einen Lauf zu korrigieren.",
  ["Shows the result card of your last run."] = "Zeigt die Ergebniskarte deines letzten Laufs.",
  ["Shows the run clock and boss splits on screen while you are in a dungeon."] = "Zeigt im Dungeon die Laufzeit und die Bosszeiten auf dem Bildschirm.",
  ["Your season score, the best next improvement and your best run per dungeon."] = "Deine Saisonwertung, die beste n\195\164chste Verbesserung und dein bester Lauf pro Dungeon.",
  ["The guild's season ranking, this month or this week."] = "Die Saisonrangliste der Gilde, diesen Monat oder diese Woche.",
  ["The run being recorded now and your recent runs."] = "Der gerade aufgezeichnete Lauf und deine letzten L\195\164ufe.",
  ["Less common options: role, level bracket, older seasons, run corrections."] = "Seltenere Optionen: Rolle, Stufenbereich, \195\164ltere Saisons, Laufkorrekturen.",
  ["Your score as tank, healer or damage, or overall."] = "Deine Wertung als Tank, Heiler oder Schaden, oder gesamt.",
  ["Level bracket. Click to see the next one."] = "Stufenbereich. Klicke f\195\188r den n\195\164chsten.",
  ["Switch the guild board between this month (the season) and this week."] = "Wechselt die Gildentafel zwischen diesem Monat (der Saison) und dieser Woche.",
  ["You: #%d of %d (top %d%%)"] = "Du: #%d von %d (Top %d%%)",
  ["Guild best: %s %d"] = "Gildenbestwert: %s %d",
  ["Average: %d"] = "Durchschnitt: %d",
  ["No run of yours saved here yet."] = "Noch kein Lauf von dir hier gespeichert.",
  ["Your runs"] = "Deine L\195\164ufe",
  ["completed"] = "abgeschlossen",
  ["Best time"] = "Bestzeit",
  ["avg"] = "\195\152",
  ["Deaths per run"] = "Tode pro Lauf",
  ["Your rank"] = "Dein Rang",
  ["Back"] = "Zur\195\188ck",
  ["Average time"] = "Durchschnittszeit",
  ["You and the guild"] = "Du und die Gilde",
  ["Boss splits"] = "Bosszeiten",
  ["Gap"] = "Abstand",
  ["From runs saved by your addon and shared by guildmates' addons."] = "Aus L\195\164ufen, die dein Addon gespeichert und die Addons deiner Gilde geteilt haben.",
  ["Season points"] = "Saisonpunkte",
  ["Ranked best"] = "Gewertete Bestzeit",
  ["Completed / runs"] = "Abgeschlossen / L\195\164ufe",
  ["Your best is #%d of %d guild members (top %d%%)."] = "Deine Bestzeit ist #%d von %d Gildenmitgliedern (Top %d%%).",
  ["%d guild members have a time here. Complete a run to be ranked."] = "%d Gildenmitglieder haben hier eine Zeit. Schlie\195\159e einen Lauf ab, um gewertet zu werden.",
  ["No other guild member has a time here yet."] = "Noch kein anderes Gildenmitglied hat hier eine Zeit.",
  ["No completed run here yet."] = "Hier noch kein abgeschlossener Lauf.",
  ["You"] = "Du",
  ["Guild average"] = "Gildendurchschnitt",
  ["Best"] = "Bestwert",
  ["No boss kill times saved for this dungeon yet."] = "F\195\188r diesen Dungeon sind noch keine Bosszeiten gespeichert.",
  ["Your runs and the guild"] = "Deine L\195\164ufe und die Gilde",
  ["Click for details."] = "Klicke f\195\188r Details.",
  ["%d runs"] = "%d L\195\164ufe",
  ["(#%d of %d, top %d%%)"] = "(#%d von %d, Top %d%%)",
  ["This character: %d runs, %d completed, %d dungeons. Click a dungeon for details."] = "Dieser Charakter: %d L\195\164ufe, %d abgeschlossen, %d Dungeons. Klicke auf einen Dungeon f\195\188r Details.",
  ["present"] = "vorhanden",
  ["absent"] = "fehlt",
  ["registers"] = "registriert sich",
  ["does not register"] = "registriert sich nicht",
  ["Sync with Discord in 3 steps (Windows only):"] = "In 3 Schritten mit Discord synchronisieren (nur Windows):",
  ["1) Get it from the Microsoft Store (search \"Guild Sync Companion\"), or copy the download link."] = "1) Hol ihn dir im Microsoft Store (suche \"Guild Sync Companion\") oder kopiere den Download-Link.",
  ["2) Run the installer. It finds WoW and your guild's Discord server by itself."] = "2) Installer ausf\195\188hren. Er findet WoW und den Discord-Server deiner Gilde von selbst.",
  ["3) Keep it open (it starts with Windows). Signing in with Discord is optional."] = "3) Offen lassen (startet mit Windows). Die Anmeldung mit Discord ist optional.",
  ["Commands: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto"] = "Befehle: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto",
  ["Alchemy"] = "Alchimie",
  ["Blacksmithing"] = "Schmiedekunst",
  ["Enchanting"] = "Verzauberkunst",
  ["Engineering"] = "Ingenieurskunst",
  ["Herbalism"] = "Kr\195\164uterkunde",
  ["Inscription"] = "Inschriftenkunde",
  ["Jewelcrafting"] = "Juwelenschleifen",
  ["Leatherworking"] = "Lederverarbeitung",
  ["Mining"] = "Bergbau",
  ["Skinning"] = "K\195\188rschnerei",
  ["Tailoring"] = "Schneiderei",
  ["Cooking"] = "Kochkunst",
  ["First Aid"] = "Erste Hilfe",
  ["Fishing"] = "Angeln",
  ["Archaeology"] = "Arch\195\164ologie",
  ["Dungeon data is not loaded yet. Try again in a moment, or /reload."] = "Die Dungeon-Daten sind noch nicht geladen. Versuche es gleich noch einmal oder /reload.",
  ["The dungeon command failed. /guilded diag shows the details."] = "Der Dungeon-Befehl ist fehlgeschlagen. /guilded diag zeigt die Details.",
  ["Guilded Dungeons %s is installed next to Guilded %s. Guilded records your runs; update Guilded Dungeons with the Guilded Companion (or remove it)."] = "Guilded Dungeons %s ist neben Guilded %s installiert. Guilded zeichnet deine L\195\164ufe auf; aktualisiere Guilded Dungeons mit dem Guilded Companion (oder entferne es).",
  ["the achievement probe finished its job."] = "die Erfolgssonde hat ihre Aufgabe erledigt.",
  ["Digest on"] = "Zusammenfassung an",
  ["Digest off"] = "Zusammenfassung aus",
  ["Names on"] = "Namen an",
  ["Names off"] = "Namen aus",
  ["GRM archive import"] = "GRM-Archiv importieren",
  ["Opens Roster admin, where a GRM archive is previewed and imported."] = "\195\150ffnet die Rosterverwaltung, wo ein GRM-Archiv vorab angezeigt und importiert wird.",
  ["/guilded map - the guild map"] = "/guilded map - die Gildenkarte",
  ["Help guildmates change layer?"] = "Gildenmitgliedern beim Layer-Wechsel helfen?",
  ["Type what you need above. Results show who can craft it; Request asks the guild."] = "Gib oben ein, was du brauchst. Die Treffer zeigen, wer es herstellen kann; Anfragen fragt die Gilde.",
  ["Fewer options"] = "Weniger Optionen",
  ["Ask: %s"] = "Anfrage an: %s",
  ["Ask: anyone"] = "Anfrage an: jeden",
  ["Open dungeons window"] = "Dungeon-Fenster \195\182ffnen",
  ["Back to the Guilded window."] = "Zur\195\188ck zum Guilded-Fenster.",
  ["Group finder"] = "Gruppensuche",
  ["Shows this page in the game's group finder instead."] = "Zeigt diese Seite stattdessen in der Gruppensuche des Spiels.",
  ["+%d points"] = "+%d Punkte",
  ["Duel card: %s. /guilded duels card on | off | test"] = "Duellkarte: %s. /guilded duels card on | off | test",
  ["30 days"] = "30 Tage",
  ["All kept"] = "Alle",
  ["Pts"] = "Pkt.",
  ["You have not duelled %s in this period."] = "Du hast in diesem Zeitraum nicht gegen %s geduelliert.",
  ["Your record: %d wins, %d losses (%d%%), streak %s. Click a player to see your record against them."] = "Deine Bilanz: %d Siege, %d Niederlagen (%d%%), Serie %s. Klicke auf einen Spieler f\195\188r eure Bilanz.",
  -- 9.3 settings page (Modules/SettingsPage.lua)
  ["A /ginvite line when someone whispers a phrase."] = "Eine /ginvite-Zeile, wenn jemand eine bestimmte Phrase fl\195\188stert.",
  ["A dungeon score per player from recorded runs, on tooltips."] = "Eine Dungeon-Wertung pro Spieler aus aufgezeichneten Durchl\195\164ufen, in den Tooltips.",
  ["BiS / upgrade / off-spec answers for loot council guilds."] = "Antworten BiS / Verbesserung / Zweitskillung f\195\188r Gilden mit Loot-Rat.",
  ["Companion"] = "Companion",
  ["Copy this guild's saved data as one code."] = "Kopiert die gespeicherten Daten dieser Gilde als einen Code.",
  ["Duel results between guildmates and a leaderboard."] = "Duellergebnisse zwischen Gildenmitgliedern und eine Rangliste.",
  ["Dungeon run tracking and points."] = "Aufzeichnung von Dungeon-Durchl\195\164ufen und Punkte.",
  ["Fake raid and dungeon runs for officers."] = "Gespielte Raids und Dungeon-Durchl\195\164ufe f\195\188r Offiziere.",
  ["Gives a loud alert when a guildmate in your zone calls for help; off means only a chat line."] = "L\195\182st einen lauten Alarm aus, wenn ein Gildenmitglied in deiner Zone um Hilfe ruft; aus bedeutet nur eine Chatzeile.",
  ["Guild calendar check."] = "Pr\195\188fung des Gildenkalenders.",
  ["Guilded's own lines in a separate chat tab."] = "Guildeds eigene Zeilen in einem eigenen Chatreiter.",
  ["Guildmates on your world map and minimap."] = "Gildenmitglieder auf deiner Weltkarte und Minikarte.",
  ["In-game GP bids on loot."] = "Spielinterne GP-Gebote auf Beute.",
  ["Item level and missing enchants of group members from outside the guild."] = "Gegenstandsstufe und fehlende Verzauberungen von Gruppenmitgliedern au\195\159erhalb der Gilde.",
  ["Joins, leaves, promotions and removals, kept longer than the game keeps them."] = "Beitritte, Austritte, Bef\195\182rderungen und Entfernungen, l\195\164nger gespeichert als vom Spiel.",
  ["Level, first dungeon clear, honorable kills and duel wins in guild chat, if you turn them on."] = "Stufe, erster Dungeon-Abschluss, ehrenhafte Siege und Duellsiege im Gildenchat, wenn du sie einschaltest.",
  ["Loud alert for calls in my zone"] = "Lauter Alarm f\195\188r Rufe in meiner Zone",
  ["Officers' prospect list."] = "Die Interessentenliste der Offiziere.",
  ["Open-world kills, deaths, defends and calls for help; kills and deaths are shown by zone and position on the public pages of guilds that publish."] = "Siege, Tode, Verteidigungen und Hilferufe in der offenen Welt; Siege und Tode werden nach Zone und Position auf den \195\182ffentlichen Seiten von Gilden angezeigt, die ver\195\182ffentlichen.",
  ["Opt-in availability and local activity observations."] = "Freiwillige Verf\195\188gbarkeit und lokale Aktivit\195\164tsbeobachtungen.",
  ["Provisional own-character postmatch capture (always on where supported)."] = "Vorl\195\164ufige Erfassung deines eigenen Charakters nach dem Spiel (immer an, wo unterst\195\188tzt).",
  ["Reserve items for a raid, see who reserved what."] = "Gegenst\195\164nde f\195\188r einen Raid reservieren und sehen, wer was reserviert hat.",
  ["Sign up for guild raids in game, with role and class counts."] = "F\195\188r Gildenraids im Spiel anmelden, mit Z\195\164hlung von Rollen und Klassen.",
  ["Softres.it lists and That's My BiS priorities."] = "Softres.it-Listen und That's-My-BiS-Priorit\195\164ten.",
  ["The main's name next to an alt in guild and officer chat."] = "Der Name des Hauptcharakters neben einem Twink im Gilden- und Offizierschat.",
  ["What changed since your last login."] = "Was sich seit deiner letzten Anmeldung ge\195\164ndert hat.",
  ["What the guild bank held when it was last opened."] = "Was die Gildenbank enthielt, als sie zuletzt ge\195\182ffnet wurde.",
  ["Who can craft what, profession cooldowns."] = "Wer was herstellen kann, Berufs-Abklingzeiten.",
  ["Who is missing a flask or food."] = "Wer ein Fl\195\164schchen oder Essen vergessen hat.",
  ["Who wants an item and what it costs, on item tooltips."] = "Wer einen Gegenstand will und was er kostet, in den Tooltips.",
  -- 9.3 settings page (Modules/SettingsPage.lua)
  ["All settings"] = "Alle Einstellungen",
  -- Officer "To invite" window in three sections (9.3)
  -- To invite window: copied vs invited, per-officer marks (9.3)
  -- 9.3 world PvP deaths (Modules/WorldPVP.lua)
  -- Duel card: painted background, stat columns, non-guild duels (9.3)
  ["Points"] = "Punkte",
  ["total %d"] = "gesamt %d",
  -- 9.3 UI polish (Modules/LayerInvite.lua)
  -- 9.3 UI polish (Modules/RunResults.lua)
  ["The result and duel cards are back in their usual place."] = "Die Ergebnis- und Duellkarten sind wieder an ihrem \195\188blichen Platz.",
  -- 9.3 UI polish (Modules/RunResults.lua)
  -- 9.3.1 UI polish
  ["Guilded opens the dungeons window after combat. Try again when the fight is over."] = "Guilded \195\182ffnet das Dungeonfenster nach dem Kampf. Versuche es erneut, wenn der Kampf vorbei ist.",
  ["The dungeons window is turned off. /guilded modules on dungeon turns it on."] = "Das Dungeonfenster ist ausgeschaltet. /guilded modules on dungeon schaltet es ein.",
  ["The dungeons window is not available."] = "Das Dungeonfenster ist nicht verf\195\188gbar.",
  -- 9.3.1 UI polish
  -- 9.3.1 UI polish
  -- 9.3.2 invite replies
  -- 9.3.4 window polish
  ["%d run"] = "%d Lauf",
  ["Score"] = "Wertung",
  ["Level"] = "Stufe",
  -- 9.3.4 window polish
  ["Unranked - no points"] = "Ohne Wertung - keine Punkte",
  -- 9.3.4 window polish
  -- 9.3.4 window polish
  ["A Save button and reminder so the companion uploads sooner."] = "Eine Speichern-Schaltfl\195\164che und eine Erinnerung, damit der Companion fr\195\188her hochl\195\164dt.",
  -- 9.4 layer auto-invite, direct invite test, Guild invites menu entry (Modules/LayerInvite.lua, Util.lua, Minimap.lua).
  ["Invited %s."] = "%s eingeladen.",
  ["Show guildmates' layer requests"] = "Layer-Anfragen der Gilde anzeigen",
  ["A small window when a guildmate on your continent asks to be invited onto another layer."] = "Ein kleines Fenster, wenn ein Gildenmitglied auf deinem Kontinent um eine Einladung auf einen anderen Layer bittet.",
  -- 9.4 Crafting window.
  ["Reagents are shown for recipes you can make. Open your profession window once so Guilded can read them."] = "Reagenzien werden f\195\188r Rezepte angezeigt, die du herstellen kannst. \195\150ffne einmal dein Berufsfenster, damit Guilded sie lesen kann.",
  ["Materials: I bring them"] = "Materialien: ich bringe sie mit",
  ["Materials: crafter provides"] = "Materialien: der Hersteller liefert",
  ["Pick a recipe on the left, or type what you need above. The star keeps it in Favourites."] = "W\195\164hle links ein Rezept oder tippe oben, was du brauchst. Der Stern merkt es in den Favoriten.",
  ["... and %d more. Type a name to narrow."] = "... und %d weitere. Tippe einen Namen zum Eingrenzen.",
  ["*"] = "*",
  ["The run hasn't started yet (no pull). Use /guilded dungeon start first, or abandon it."] = "Der Lauf hat noch nicht begonnen (kein Pull). Nutze zuerst /guilded dungeon start oder brich ihn ab.",
  ["Dungeon run started: %s. Good luck!"] = "Dungeon-Lauf gestartet: %s. Viel Gl\195\188ck!",
  ["Dungeon run %s: %s%s."] = "Dungeon-Lauf %s: %s%s.",
  [" in %d:%02d"] = " in %d:%02d",
  ["Dungeon detected: %s. The timer starts on the first pull (or /guilded dungeon start)."] = "Dungeon erkannt: %s. Der Timer startet beim ersten Pull (oder mit /guilded dungeon start).",
  ["Guilded recovered a dungeon run (%s) from a guildmate's copy: its final boss was killed; it uploads with your next sync."] = "Guilded hat einen Dungeon-Lauf (%s) aus der Kopie eines Gildenmitglieds wiederhergestellt: Der Endboss wurde besiegt; er wird bei deiner n\195\164chsten Synchronisierung hochgeladen.",
  ["Not in a tracked dungeon run."] = "Du bist in keinem verfolgten Dungeon-Lauf.",
  ["Only the group leader or an officer can do that."] = "Das kann nur der Gruppenleiter oder ein Offizier tun.",
  -- First-run setup (20 Nov 2026)
  ["It is large; paste it into a text file, not a chat window."] = "Er ist gro\195\159: f\195\188ge ihn in eine Textdatei ein, nicht in ein Chatfenster.",
  -- Promotion alts (20 Nov 2026)
  -- NEEDS NATIVE REVIEW (2 Dec 2026): new members in the Alt rank, machine-written.
  ["Move to the Alt rank from the guild roster: right-click the name, then set the rank to Alt."] = "Setze den Rang Alt in der Gildenliste: Rechtsklick auf den Namen, dann den Rang Alt w\195\164hlen.",
  -- Crafting UI polish (20 Nov 2026)
  ["Fav"] = "Fav",
  ["Refine the search for more."] = "Verfeinere die Suche f\195\188r mehr.",
  ["^"] = "^",
  ["v"] = "v",
  ["Favourite"] = "Favorit",
  ["Pick a recipe on the left, or type what you need above. Favourite keeps it at the top of the list."] = "W\195\164hle links ein Rezept oder tippe oben, was du brauchst. Favorit h\195\164lt es oben in der Liste.",
  ["Dungeon tracking on this client:"] = "Dungeon-Erfassung auf diesem Client:",
  ["now:"] = "jetzt:",
  ["Joins, leaves and rank changes in your chat, and a list of the recent ones."] = "Beitritte, Austritte und Rang\195\164nderungen im Chat und eine Liste der letzten.",
  ["/guilded probe maps - write the game's map ids, names and rectangles to the saved variables for diagnostics; /guilded probe comm [auto] - test addon messages on a temporary channel and by whisper; /guilded probe auctions - check read-only what this client offers for auction achievements; /guilded probe guids - print the player, party and roster GUIDs the client gives (developer probe)"] = "/guilded probe maps - Karten-IDs, Namen und Rechtecke des Spiels zur Diagnose in die gespeicherten Daten schreiben; /guilded probe comm [auto] - Addon-Nachrichten in einem tempor\195\164ren Kanal und per Fl\195\188stern testen; /guilded probe auctions - nur lesend pr\195\188fen, was dieser Client f\195\188r Auktionserfolge bietet; /guilded probe guids - die GUIDs von Spieler, Gruppe und Gildenliste ausgeben (Entwicklerpr\195\188fung)",
  ["/guilded calendar check | sync | list | create [n]"] = "/guilded calendar check | sync | list | create [n]",
  ["/guilded dungeon status | results | start | complete | abandon | check | carry on|off"] = "/guilded dungeon status | results | start | complete | abandon | check | carry on|off",
  ["/guilded dungeons - open the dungeons window"] = "/guilded dungeons - das Dungeonfenster \195\182ffnen",
  ["/guilded dungeon status | results | start | complete | abandon | check - dungeon runs"] = "/guilded dungeon status | results | start | complete | abandon | check - Dungeonl\195\164ufe",
  ["/guilded carry ask on | off"] = "/guilded carry ask on | off",
  ["/guilded carry guild on | off"] = "/guilded carry guild on | off",
  ["/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - records carried for and by players near you"] = "/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - f\195\188r und von Spielern in deiner N\195\164he mitgetragene Eintr\195\164ge",
  ["/guilded ready [ask||post||settings||require <check> on||off] - who in your group is ready (officers and group leaders; it runs by itself on every ready check; ask = every addon re-checks, post = tell the group)"] = "/guilded ready [ask||post||settings||require <Pr\195\188fung> on||off] - wer in deiner Gruppe bereit ist (Offiziere und Gruppenleiter; l\195\164uft bei jedem Bereitschaftscheck; ask = jedes Addon pr\195\188ft neu, post = der Gruppe sagen)",
  ["/guilded score [player||top [bracket]] - dungeon scores from the runs Guilded recorded"] = "/guilded score [Spieler||top [Bereich]] - Dungeonwertungen aus den von Guilded erfassten L\195\164ufen",
  ["Here: %s (id %s, %s, difficulty %s). Final boss from journal: %s"] = "Hier: %s (ID %s, %s, Schwierigkeit %s). Endboss laut Journal: %s",
  ["not available (use Complete)"] = "nicht verf\195\188gbar (nutze Abschlie\195\159en)",
  ["/gdg cards reset - put the result and duel cards back where they start"] = "/gdg cards reset - Ergebnis- und Duellkarten zur\195\188ck an den Startplatz",
  ["/guilded cards reset - put the result and duel cards back where they start"] = "/guilded cards reset - Ergebnis- und Duellkarten zur\195\188ck an den Startplatz",
  -- Guilded Duels (standalone duel addon).
  ["Guilded is installed, so it records your duels: use /guilded duels. Guilded Duels stays quiet."] = "Guilded ist installiert und zeichnet deine Duelle auf: nutze /guilded duels. Guilded Duels bleibt still.",
  ["Saved duels: %d with guildmates, %d with other players."] = "Gespeicherte Duelle: %d mit Gildenmitgliedern, %d mit anderen Spielern.",
  ["Your companion runs on this PC: it sends your duels to the duel ladders after each /reload or logout."] = "Dein Companion l\195\164uft auf diesem PC: Er sendet deine Duelle nach jedem /reload oder Ausloggen an die Duell-Ranglisten.",
  ["No companion on this PC: a guild duel counts when your opponent's companion sends it, and your other duels go to a nearby player's companion. /gduels companion shows how to get one."] = "Kein Companion auf diesem PC: Ein Gildenduell z\195\164hlt, wenn der Companion deines Gegners es sendet, und deine anderen Duelle gehen an den Companion eines Spielers in der N\195\164he. /gduels companion zeigt, wie du einen bekommst.",
  ["Duels waiting for a companion: %d (%d handed to a nearby player, waiting for the bot)."] = "Duelle, die auf einen Companion warten: %d (%d an einen Spieler in der N\195\164he \195\188bergeben, warten auf den Bot).",
  ["Commands: /gduels (window) | me | top | YYYY-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto"] = "Befehle: /gduels (Fenster) | me | top | JJJJ-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto",
  ["This is a trial or veteran account: WoW does not let it send addon messages, so Guilded cannot sync with your guildmates from it."] = "Dies ist ein Test- oder Veteranenkonto: WoW l\195\164sst es keine Addon-Nachrichten senden, daher kann Guilded von diesem Konto nicht mit deiner Gilde synchronisieren.",
  -- (5 Dec 2026) The companion guide of the standalone addons.
  ["A Guilded companion has synced from this PC before. If it stopped, start it again (or install it again):"] = "Ein Guilded-Companion hat von diesem PC schon synchronisiert. Wenn er angehalten hat, starte ihn neu (oder installiere ihn neu):",
  ["Microsoft Store (recommended)"] = "Microsoft Store (empfohlen)",
  ["Or download it from the website"] = "Oder lade ihn von der Webseite herunter",
  ["Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion."] = "Deine Dungeonl\195\164ufe k\195\182nnen mit dem kostenlosen Guild Sync Companion (Windows) in den Guilded-Ranglisten z\195\164hlen: tippe /gdungeons companion.",
  ["Your duels can count on the Guilded duel ladders with the free Guild Sync Companion (Windows): type /gduels companion."] = "Deine Duelle k\195\182nnen mit dem kostenlosen Guild Sync Companion (Windows) in den Guilded-Duellranglisten z\195\164hlen: tippe /gduels companion.",
  ["How to get the free Guild Sync Companion, which sends your runs to the Guilded leaderboards."] = "So bekommst du den kostenlosen Guild Sync Companion, der deine Dungeonl\195\164ufe an die Guilded-Ranglisten sendet.",
  ["Find the item: type its name, shift-click it, or open a profession on the left."] = "Finde den Gegenstand: tippe seinen Namen, klicke ihn mit Umschalt an oder \195\182ffne links einen Beruf.",
  ["Pick it, set how many, and press Request. Click a crafter to ask that one."] = "W\195\164hle es, gib die Menge an und dr\195\188cke Anfragen. Klicke auf einen Hersteller, um ihn zu fragen.",
  ["A crafter claims it and makes it. You get a Discord message when it is done."] = "Ein Hersteller \195\188bernimmt und fertigt es. Du bekommst eine Discord-Nachricht, wenn es fertig ist.",
  ["Jan"] = "Jan",
  ["Feb"] = "Feb",
  ["Mar"] = "M\195\164r",
  ["Apr"] = "Apr",
  ["May"] = "Mai",
  ["Jun"] = "Jun",
  ["Jul"] = "Jul",
  ["Aug"] = "Aug",
  ["Sep"] = "Sep",
  ["Oct"] = "Okt",
  ["Nov"] = "Nov",
  ["Dec"] = "Dez",
  -- 16 Dec 2026: streamer mode (Modules/StreamerMode.lua).
  -- 31 Dec 2026: the version check (Modules/AddonCheck.lua).
  ["Version"] = "Version",
  -- 31 Dec 2026: the fair bench (Modules/FairBench.lua).
  -- 26 Dec 2026: the Hardcore page (Modules/Graveyard.lua).
  ["On a Hardcore character, its death and time alive go to your guild: the graveyard and longest-alive board in this window, and a death card in the guild's Discord."] = "Bei einem Hardcore-Charakter gehen sein Tod und seine Lebenszeit an deine Gilde: der Friedhof und die Rangliste der \195\156berlebenden in diesem Fenster und eine Todeskarte im Discord der Gilde.",
}
-- END DE
-- BEGIN ES (written by npm run locale -- import; edit the CSV, not these lines)
local ES = {
  -- Test switch: never on an account with data (1 January 2027)
  -- Test switch: reload by hand (1 January 2027)
  -- The test switch for a second account (1 January 2027)
  -- Practice raid (1 January 2027)
  -- Posting the loot needs a group.
  -- The raid's loot list (Modules/RaidLoot.lua).
  -- One announcement, one roll (Modules/Council.lua): MS > OS +1 cores and /guilded rolls.
  -- Items to hand over (Modules/Trades.lua): cleared when either of the two has the addon, or by the Done button.
  -- Recruiting for a core raid and the game's calendar (31 Dec 2026)
  -- 31 Dec 2026: when a click or a post gets to Discord, in words (Modules/GroupFinder.lua, RaidSignup.lua)
  -- The event window's choices (31 Dec 2026)
  -- A raid's hours when it has a planned end (31 December 2026)
  -- 31 Dec 2026: the list beside the game's calendar event (Modules/RaidSignup.lua).
  -- 31 Dec 2026: answers shared between guildmates in game (Modules/SignupSync.lua).
  -- 31 Dec 2026: the raid sign-up page with everyone's name (Modules/RaidSignup.lua).
  -- Options > Officers: says who can change the ranks.
  -- 31 Dec 2026: the loot page and messages in the way the core picked, and no GP named that was not recorded (game check).
  -- Rolls in chat (Modules/Council.lua, the roll kind).
  ["/guilded rolls <item> [seconds] - everybody types /roll (main spec) or /roll 99 (off-spec) and Guilded lists them, the fewest +1 first"] = "/guilded rolls <objeto> [segundos] - todos escriben /roll (principal) o /roll 99 (secundaria) y Guilded las lista, primero quien tenga menos +1",
  -- Shared officer ranks: the leader setup page.
  -- Shared officer ranks (Modules/OfficerRanks.lua).
  ["This is for officers. Your guild master picks the officer ranks in Guilded: Options, Officers."] = "Esto es para oficiales. Tu maestro de hermandad elige los rangos de oficial en Guilded: Opciones, Oficiales.",
  ["officer"] = "oficial",
  ["Who is an officer in Guilded"] = "Qui\195\169n es oficial en Guilded",
  -- Trade button: the pages that open the list.
  -- Trade button for items still to hand over (Modules/Trades.lua).
  -- Rolls that end on a timer (Modules/LootRoll.lua).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass, officer ranks and trade time).
  -- 31 Dec 2026: plainer words for a guild that has just installed Guilded (10.4.0 newcomer pass).
  ["none yet"] = "ninguna todav\195\173a",
  ["No score yet"] = "Sin puntuaci\195\179n todav\195\173a",
  ["Your score for each dungeon shows here after your first counted run."] = "Tu puntuaci\195\179n por mazmorra aparece aqu\195\173 tras tu primera mazmorra contada.",
  ["No season scores yet"] = "A\195\186n no hay puntuaciones de temporada",
  ["No points recorded for this season."] = "A\195\186n no hay puntos esta temporada.",
  -- 24 Dec 2026: PvP groups on the Guild groups page (Modules/GroupFinder.lua).
  ["The flasks and food the next raid needs, and who brings them."] = "Los frascos y la comida que necesita la pr\195\179xima banda, y qui\195\169n los trae.",
  -- 24 Dec 2026: raid supplies (Modules/RaidSupplies.lua).
  -- 24 Dec 2026: the raid recap card (Modules/RaidRecap.lua).
  ["Your raid night on one card: bosses, tries, loot, who came."] = "Tu noche de banda en una tarjeta: jefes, intentos, bot\195\173n, qui\195\169n vino.",
  -- 23 Dec 2026: the Guild groups page (Modules/GroupFinder.lua).
  ["The guild's open groups from the Discord group finder and the phone: join, leave, invite."] = "Los grupos abiertos de la hermandad del buscador de grupos de Discord y del m\195\179vil: unirse, salir, invitar.",
  -- 12 Dec 2026: Dragonflight-style crafting orders (CraftCatalog.lua, the Request sub-tab of CraftOrders.lua).
  ["Click for the next profession; after the last one, all professions again."] = "Haz clic para la siguiente profesi\195\179n; tras la \195\186ltima, todas otra vez.",
  ["Weapons"] = "Armas",
  ["One-handed"] = "De una mano",
  ["Two-handed"] = "De dos manos",
  ["Ammo"] = "Munici\195\179n",
  ["Projectiles"] = "Proyectiles",
  ["Arrows"] = "Flechas",
  ["Bullets"] = "Balas",
  ["Armor"] = "Armadura",
  ["Cloth"] = "Tela",
  ["Shoulders"] = "Hombros",
  ["Wrists"] = "Mu\195\177ecas",
  ["Leather"] = "Cuero",
  ["Mail"] = "Malla",
  ["Plate"] = "Placas",
  ["Cloaks"] = "Capas",
  ["Shields"] = "Escudos",
  ["Jewelry and trinkets"] = "Joyas y abalorios",
  ["Off-hand"] = "Mano izquierda",
  ["Shirts"] = "Camisas",
  ["Relics"] = "Reliquias",
  ["Consumables"] = "Consumibles",
  ["Potions"] = "Pociones",
  ["Elixirs"] = "Elixires",
  ["Flasks"] = "Frascos",
  ["Food and drink"] = "Comida y bebida",
  ["Bandages"] = "Vendas",
  ["Explosives"] = "Explosivos",
  ["Devices"] = "Dispositivos",
  ["Item enhancements"] = "Mejoras de objeto",
  ["Scrolls"] = "Pergaminos",
  ["Enchants"] = "Encantamientos",
  ["Weapon"] = "Arma",
  ["Two-hand weapon"] = "Arma de dos manos",
  ["Boots"] = "Botas",
  ["Bracer"] = "Brazal",
  ["Gloves"] = "Guantes",
  ["Cloak"] = "Capa",
  ["Shield"] = "Escudo",
  ["Necklace"] = "Collar",
  ["Tinkers"] = "Ajustes",
  ["Bags"] = "Bolsas",
  ["Reagent bags"] = "Bolsas de componentes",
  ["Special bags"] = "Bolsas especiales",
  ["Parts"] = "Piezas",
  ["Metal and stone"] = "Metal y piedra",
  ["Elemental"] = "Elemental",
  ["Rods and oils"] = "Varillas y aceites",
  ["Miscellaneous"] = "Miscel\195\161nea",
  ["Fireworks and toys"] = "Fuegos artificiales y juguetes",
  ["Gadgets"] = "Artilugios",
  ["Stations and furniture"] = "Estaciones y mobiliario",
  -- 12 Dec 2026: layer swap auto leave, hourly limit and world refresh (LayerInvite.lua).
  -- 11 Dec 2026: the Guild crafters panel beside a profession window (CrafterPanel.lua).
  -- 11 Dec 2026: Guilded's panel beside the game's Create Event window (Calendar.lua).
  -- 7 Dec 2026: open guild raids (RaidSignup.lua).
  ["You asked to lead %s. You send the invites and fill missing seats with pugs. It reaches Discord with the next companion upload."] = "Pediste liderar %s. T\195\186 env\195\173as las invitaciones y completas las plazas libres con jugadores de fuera. Llega a Discord con la pr\195\179xima subida del companion.",
  ["Who in the guild can craft the selected recipe."] = "Qui\195\169n de la hermandad puede fabricar la receta elegida.",
  ["Duel results, a rating that starts at 1000 each season and head-to-head records. /gduels opens the window."] = "Resultados de duelos, una puntuaci\195\179n que empieza en 1000 cada temporada y los historiales cara a cara. /gduels abre la ventana.",
  ["A small card with the result, the record and the rank change after each of your duels."] = "Una peque\195\177a tarjeta con el resultado, el historial y el cambio de puesto tras cada uno de tus duelos.",
  ["One line in your own chat after each of your duels: who won. Only you see it."] = "Una l\195\173nea en tu propio chat tras cada uno de tus duelos: qui\195\169n gan\195\179. Solo t\195\186 la ves.",
  ["Open the duels window"] = "Abrir la ventana de duelos",
  ["Dungeon run timer and personal records. /gdg opens the dungeons window, also a tab of the game's group finder."] = "Cron\195\179metro de mazmorras y r\195\169cords personales. /gdg abre la ventana de mazmorras, tambi\195\169n una pesta\195\177a del buscador de grupos del juego.",
  -- 9.3.6 quiet login.
  -- Result card party table (9.3.5)
  ["Lv"] = "Nv",
  ["This run"] = "Esta partida",
  -- 9.3.2 records carried for players near you.
  ["Carrying records is turned off for the whole guild by an officer."] = "El reenv\195\173o de datos est\195\161 desactivado para toda la hermandad por un oficial.",
  ["Carrying records is allowed for the guild again."] = "El reenv\195\173o de datos vuelve a estar permitido para la hermandad.",
  ["Guilded now hands your duel results to a nearby player's companion, and does the same for other players, so they reach Discord without a companion of your own. Type /guilded carry off to stop."] = "Guilded ahora entrega tus resultados de duelo al companion de un jugador cercano, y hace lo mismo con otros jugadores, para que lleguen a Discord sin un companion propio. Escribe /guilded carry off para detenerlo.",
  ["Carrying records is off. Type /guilded carry on to turn it on."] = "El reenv\195\173o de datos est\195\161 desactivado. Escribe /guilded carry on para activarlo.",
  ["Your companion carries records for players near you: %d waiting for its next upload."] = "Tu companion reenv\195\173a datos de jugadores cercanos: %d esperando su pr\195\179xima subida.",
  ["1 record waits for a companion: one is in range and will take it."] = "1 registro espera a un companion: hay uno cerca y lo llevar\195\161.",
  ["1 record waits for a companion. No companion heard yet."] = "1 registro espera a un companion. Todav\195\173a no se ha detectado ninguno.",
  ["1 record waits for a companion"] = "1 registro espera a un companion",
  ["%d records wait for a companion"] = "%d registros esperan a un companion",
  ["1 handed over to a companion"] = "1 entregado a un companion",
  ["%d handed over to a companion"] = "%d entregados a un companion",
  ["1 record handed over to a companion, waiting for its receipt."] = "1 registro entregado a un companion, a la espera de su confirmaci\195\179n.",
  ["%d records handed over to a companion, waiting for their receipts."] = "%d registros entregados a un companion, a la espera de sus confirmaciones.",
  ["%d records wait for a companion: one is in range and will take them."] = "%d registros esperan a un companion: hay uno cerca y los llevar\195\161.",
  ["%d records wait for a companion. No companion heard yet."] = "%d registros esperan a un companion. Todav\195\173a no se ha detectado ninguno.",
  ["Your records were uploaded by a companion near you."] = "Tus registros fueron enviados por un companion cercano.",
  ["Nothing to carry. A player near you with the companion will take your records."] = "Nada que reenviar. Un jugador cercano con el companion llevar\195\161 tus registros.",
  ["Carrying records is off: the shared channel is left and nothing is offered, kept or announced."] = "El reenv\195\173o est\195\161 desactivado: se sale del canal com\195\186n y no se ofrece, guarda ni anuncia nada.",
  ["Carrying records is on."] = "El reenv\195\173o de datos est\195\161 activado.",
  ["Carriers heard: %d. Shared channel: %s. Type /guilded carry off to stop."] = "Portadores detectados: %d. Canal com\195\186n: %s. Escribe /guilded carry off para detenerlo.",
  ["carry channel joined"] = "unido",
  ["carry channel not available, using guild and group"] = "no disponible, se usan la hermandad y el grupo",
  ["carry channel not joined"] = "sin unirse",
  ["1 record is waiting."] = "1 registro espera.",
  ["%d records are waiting."] = "%d registros esperan.",
  ["1 record is waiting, since %s."] = "1 registro espera, desde %s.",
  ["%d records are waiting, since %s."] = "%d registros esperan, desde %s.",
  ["Carrying is off."] = "El reenv\195\173o est\195\161 desactivado.",
  ["Sent, waiting for confirmation."] = "Enviado, a la espera de confirmaci\195\179n.",
  ["A player near you with the companion will take them."] = "Un jugador cercano con el companion los llevar\195\161.",
  ["No player with the companion is near you yet."] = "Todav\195\173a no hay ning\195\186n jugador con el companion cerca.",
  ["Installing the companion sends them at once."] = "Instalar el companion los env\195\173a al instante.",
  ["Asking for a carrier is off. Guild and group carriers still work."] = "La b\195\186squeda de un transmisor est\195\161 desactivada. Los de la hermandad y el grupo siguen funcionando.",
  ["Asking for a carrier is on."] = "La b\195\186squeda de un transmisor est\195\161 activada.",
  ["This dungeon run (%s) ended before its final boss was killed (%d boss(es) down), so it will not count. If you did kill the final boss, type %s and tell an officer what it says."] = "Esta mazmorra (%s) termin\195\179 antes de matar al jefe final (%d jefe(s) derrotado(s)), as\195\173 que no contar\195\161. Si mataste al jefe final, escribe %s y dile a un oficial lo que muestra.",
  -- 9.0.8 waiting dungeon runs and run receipts.
  ["%d dungeon run(s) have not reached Discord yet. Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "%d recorrido(s) de mazmorra a\195\186n no han llegado a Discord. \194\191Est\195\161 abierta la aplicaci\195\179n Guilded Companion en este PC? In\195\173ciala desde el men\195\186 Inicio de Windows: env\195\173a tus recorridos cuando usas /reload o cierras sesi\195\179n.",
  ["%d dungeon run(s) waiting for the companion (%s for help)."] = "%d recorrido(s) de mazmorra esperan al companion (%s para ayuda).",
  ["Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out."] = "\194\191Est\195\161 abierta la aplicaci\195\179n Guilded Companion en este PC? In\195\173ciala desde el men\195\186 Inicio de Windows: env\195\173a tus recorridos cuando usas /reload o cierras sesi\195\179n.",
  ["They go to Discord when you /reload or log out while the Guilded Companion app is running."] = "Se env\195\173an a Discord cuando usas /reload o cierras sesi\195\179n con la aplicaci\195\179n Guilded Companion abierta.",
  ["Received by Discord. Not scored: %s"] = "Recibido por Discord. Sin puntos: %s",
  ["Counted with a guildmate's copy of this run"] = "Contado con la copia de un miembro de la hermandad",
  ["Not completed"] = "No completado",
  ["Played before the dungeon reset"] = "Jugado antes del reinicio de mazmorras",
  ["Run data could not be read"] = "Datos ilegibles",
  ["Outside the season window"] = "Fuera de la temporada",
  ["Final boss kill not detected"] = "Jefe final no detectado",
  ["Invite"] = "Invitar",
  ["Invite caller"] = "Invitar al que llama",
  ["Invited %s to your party."] = "%s invitado a tu grupo.",
  ["Could not invite %s."] = "No se pudo invitar a %s.",
  ["/guilded sos now | clear | status | defender on|off | chat on|off"] = "/guilded sos now | clear | status | defender on|off | chat on|off",
  ["You will get a loud alert when a guildmate in your zone calls for help."] = "Recibir\195\161s una alerta sonora cuando un miembro de tu zona pida ayuda.",
  ["You will only see a chat line when a guildmate calls for help."] = "Solo ver\195\161s una l\195\173nea de chat cuando un miembro pida ayuda.",
  ["Call for help: defender %s, guild chat line %s."] = "Llamada de ayuda: defensor %s, l\195\173nea en el chat de hermandad %s.",
  ["-"] = "-",
  [", shared by %s"] = ", compartida por %s",
  ["(some of their runs were never seen by this client)"] = "(este cliente no ha visto algunos de sus recorridos)",
  ["%d deaths"] = "%d muertes",
  ["%s DPS"] = "%s DPS",
  ["%s HPS"] = "%s HPS",
  ["%s damage taken"] = "%s da\195\177o recibido",
  ["%d interrupts"] = "%d interrupciones",
  ["%d dispels"] = "%d disipaciones",
  ["Role grades: each member's best grade (0-100) in each dungeon this season, averaged. A grade compares a run with the same role in the same dungeon. It never changes the dungeon rating."] = "Notas por rol: la mejor nota (0-100) de cada miembro en cada mazmorra esta temporada, en promedio. Una nota compara una partida con el mismo rol en la misma mazmorra. Nunca cambia la puntuaci\195\179n de mazmorras.",
  ["Beta: role grades are new. Their timings and weights will be adjusted as more runs come in, so grades can still change."] = "Beta: las notas por rol son nuevas. Sus tiempos y pesos se ajustar\195\161n a medida que lleguen m\195\161s partidas, as\195\173 que las notas a\195\186n pueden cambiar.",
  ["Tanks"] = "Tanques",
  ["Healers"] = "Sanadores",
  ["Grade"] = "Nota",
  ["No graded members yet. A run counts here once 20 runs of the same role and dungeon compare (every guild counts), and a member shows here with such runs in 3 dungeons. From 10 runs, a run shows an early grade, marked ~."] = "A\195\186n no hay miembros con nota. Una partida cuenta aqu\195\173 cuando 20 partidas del mismo rol y mazmorra se pueden comparar (cuentan todas las hermandades), y un miembro aparece aqu\195\173 con esas partidas en 3 mazmorras. Desde 10 partidas, una partida muestra una nota provisional, marcada con ~.",
  ["~ Early grade: fewer than 20 runs of that role compare here so far. It can still change by about 10 points."] = "~ Nota provisional: por ahora se comparan aqu\195\173 menos de 20 partidas de ese rol. A\195\186n puede cambiar unos 10 puntos.",
  ["No role grade yet (%s): this dungeon needs %d more runs of that role this season, all guilds counted."] = "A\195\186n sin nota de rol (%s): esta mazmorra necesita %d partidas m\195\161s de ese rol esta temporada, contando todas las hermandades.",
  ["No role grade: the game's damage meter gave no numbers in this run."] = "Sin nota de rol: el medidor de da\195\177o del juego no dio n\195\186meros en esta partida.",
  ["%d:%02d"] = "%d:%02d",
  ["%s costs %d GP. Want it? Answer in the Guilded popup, or whisper me want or pass. The highest PR gets it (%ds)."] = "%s cuesta %d GP. \194\191Lo quieres? Responde en la ventana de Guilded o sus\195\186rrame want o pass. Gana el PR m\195\161s alto (%ds).",
  ["%s has no dungeon score yet (a completed run recorded by Guilded)."] = "%s a\195\186n no tiene puntuaci\195\179n de mazmorra (recorrido completado y registrado por Guilded).",
  ["%s: %d recorded points / %d dungeons"] = "%s: %d puntos registrados / %d mazmorras",
  ["%s: %d thing(s) to fix (see Me)."] = "%s: %d problema(s) por resolver (ver Yo).",
  ["%s: +%d points (season %d)."] = "%s: +%d puntos (temporada %d).",
  ["%s: best %d distinct routes. * = provisional target; shared and locked for the season."] = "%s: las %d mejores rutas distintas. * = tiempo objetivo provisional; compartido y fijo para la temporada.",
  ["%s: best %d distinct routes. * = provisional target."] = "%s: las %d mejores rutas distintas. * = tiempo provisional.",
  ["%s: best %d distinct routes. Verified route evidence required."] = "%s: las %d mejores rutas distintas. Se requieren pruebas de ruta verificadas.",
  ["%s: dungeon score %d (%d dungeons)"] = "%s: puntuaci\195\179n de mazmorra %d (%d mazmorras)",
  ["+"] = "+",
  ["100 per dungeon + up to 20 speed. Only your best run counts."] = "100 por mazmorra + hasta 20 por velocidad. Solo cuenta tu mejor recorrido.",
  ["200 at target. Best run per dungeon. Hover for boss records."] = "200 al tiempo objetivo. Mejor recorrido por mazmorra. Pasa el cursor para ver r\195\169cords de jefes.",
  ["A new guild message is ready. Click the Update guild message button (the game only allows it from a click)."] = "Hay un nuevo mensaje de hermandad. Pulsa el bot\195\179n Actualizar mensaje de hermandad (el juego solo lo permite con un clic).",
  ["A new guild message is ready. Click the Update guild message button, then press Enter in the chat box."] = "Hay un nuevo mensaje de hermandad. Pulsa el bot\195\179n Actualizar mensaje de hermandad y luego Intro en el cuadro de chat.",
  ["Abandon"] = "Abandonar",
  ["Add player"] = "A\195\177adir jugador",
  ["Administration"] = "Administraci\195\179n",
  ["Affixes"] = "Afijos",
  ["Alert me for"] = "Avisarme de",
  ["Your answers reach Discord with the next companion upload; Discord signups show here after it refreshes the standings."] = "Tus respuestas llegan a Discord con la pr\195\179xima subida del companion; las inscripciones de Discord aparecen aqu\195\173 cuando se actualiza la clasificaci\195\179n.",
  ["Sign up"] = "Inscribirme",
  ["Tentative"] = "Provisional",
  ["Race to 60"] = "Carrera al 60",
  ["Guild events in the Guilded tab: joins"] = "Eventos de hermandad en la pesta\195\177a Guilded: entradas",
  ["Guild events in the Guilded tab: leaves"] = "Eventos de hermandad en la pesta\195\177a Guilded: salidas",
  ["Guild events in the Guilded tab: removals"] = "Eventos de hermandad en la pesta\195\177a Guilded: expulsiones",
  ["Guild events in the Guilded tab: promotions"] = "Eventos de hermandad en la pesta\195\177a Guilded: ascensos",
  ["Guild events in the Guilded tab: demotions"] = "Eventos de hermandad en la pesta\195\177a Guilded: degradaciones",
  ["Guild events in the Guilded tab: coming online"] = "Eventos de hermandad en la pesta\195\177a Guilded: conexiones",
  ["Guild events in the Guilded tab: going offline"] = "Eventos de hermandad en la pesta\195\177a Guilded: desconexiones",
  ["any"] = "cualquiera",
  ["ANY"] = "CUALQUIERA",
  ["Any ranked clear"] = "Cualquier finalizaci\195\179n v\195\161lida para clasificaci\195\179n",
  ["Apply next action"] = "Aplicar siguiente acci\195\179n",
  ["as"] = "como",
  ["The last boss kill was not recorded: this run cannot be rated."] = "No se registr\195\179 la muerte del \195\186ltimo jefe: este recorrido no se puede puntuar.",
  ["Automatic guild message"] = "Mensaje de hermandad autom\195\161tico",
  ["Away"] = "Ausente",
  ["Below level range"] = "Por debajo del intervalo de niveles",
  ["Best next improvement"] = "Mejor siguiente mejora",
  ["Beta: best 8 distinct routes. Level 30. Maximum 3200. Provisional targets."] = "Beta: las 8 mejores rutas distintas. Nivel 30. M\195\161ximo 3200. Tiempos objetivo provisionales.",
  ["Blizzard group finder"] = "Buscador de grupos de Blizzard",
  ["Boss"] = "Jefe",
  ["Boss fight times"] = "Tiempos de combate contra jefes",
  ["Boss fight: %s - %s"] = "Combate contra jefe: %s - %s",
  ["Bosses"] = "Jefes",
  ["Bracket"] = "Intervalo",
  ["Breakdown unavailable"] = "Desglose no disponible",
  ["Bulk format: character [TAB] action [TAB] value. Actions: public, officer, promote, demote, kick."] = "Formato en bloque: character [TAB] action [TAB] value. Acciones: public, officer, promote, demote, kick.",
  ["Busy"] = "Ocupado",
  ["Call the roll"] = "Anunciar tirada",
  ["Cancel plan"] = "Cancelar plan",
  ["Check"] = "Revisar",
  ["Only WoW Forever runs are scored"] = "Solo se punt\195\186an las partidas de WoW Forever",
  ["Choose or create the raid core (team) that loot and standings use."] = "Elige o crea el equipo de banda que usan el bot\195\173n y las clasificaciones.",
  ["Clear all marks"] = "Borrar todas las marcas",
  ["Click again"] = "Haz clic otra vez",
  ["Click again to confirm"] = "Haz clic otra vez para confirmar",
  ["Close"] = "Cerrar",
  ["Close mine"] = "Cerrar el m\195\173o",
  ["Companion receipt recorded. Check the website or guild Season for validation and visibility."] = "Recepci\195\179n del companion registrada. Consulta la web o la temporada de hermandad para comprobar la validaci\195\179n y visibilidad.",
  ["Guilded recovered %d dungeon run(s) whose final boss was killed; they upload with your next sync."] = "Guilded recuper\195\179 %d mazmorra(s) cuyo \195\186ltimo jefe fue derrotado; se suben en tu pr\195\179xima sincronizaci\195\179n.",
  ["Guilded recovered %d dungeon run(s) whose final boss was killed; they are offered to your group and guild."] = "Guilded recuper\195\179 %d mazmorra(s) cuyo \195\186ltimo jefe fue derrotado; se ofrecen a tu grupo y a tu hermandad.",
  ["Sent to a group member's companion, not confirmed yet."] = "Enviado al companion de un miembro del grupo, a\195\186n sin confirmar.",
  ["Competitive boss records"] = "R\195\169cords competitivos de jefes",
  ["Complete"] = "Completado",
  ["COMPLETED"] = "COMPLETADO",
  ["Completed"] = "Completada",
  ["Abandoned"] = "Abandonada",
  ["Confirm plan"] = "Confirmar plan",
  ["Confirmation phrase / history search"] = "Frase de confirmaci\195\179n / b\195\186squeda en historial",
  ["Crafted by"] = "Fabricado por",
  ["you"] = "t\195\186",
  ["online"] = "en l\195\173nea",
  ["Removed the in-game event %s: its raid was cancelled on Discord."] = "Evento del juego %s eliminado: su banda se cancel\195\179 en Discord.",
  ["Current season"] = "Temporada actual",
  ["DAMAGER"] = "DA\195\145O",
  ["deaths"] = "muertes",
  ["Deaths %d"] = "Muertes %d",
  ["deaths unknown"] = "muertes desconocidas",
  ["Defeated"] = "Derrotado",
  ["Deletes every test raid and test dungeon run from this PC."] = "Elimina todas las bandas y mazmorras de prueba de este PC.",
  ["Details"] = "Detalles",
  ["Different difficulty"] = "Dificultad distinta",
  ["Different difficulty from the public rules"] = "Dificultad distinta de las reglas p\195\186blicas",
  ["DPS"] = "DPS",
  ["Duels: %d wins, %d losses (%d%%), streak %s."] = "Duelos: %d victorias, %d derrotas (%d%%), racha %s.",
  ["Dungeon"] = "Mazmorra",
  ["Dungeon overview"] = "Resumen de mazmorras",
  ["Dungeon points"] = "Puntos de mazmorra",
  ["Dungeon points - %s (from Discord)"] = "Puntos de mazmorra - %s (de Discord)",
  ["Dungeon recording is off in Settings."] = "La grabaci\195\179n de mazmorras est\195\161 desactivada en Ajustes.",
  ["Dungeon route unknown"] = "Ruta de mazmorra desconocida",
  ["Dungeon runs are recorded locally. Verified seasonal scores require the optional connection."] = "Las mazmorras se graban localmente. Las puntuaciones de temporada verificadas requieren la conexi\195\179n opcional.",
  ["Dungeon scores are off (Tools)."] = "Las puntuaciones de mazmorra est\195\161n desactivadas (Herramientas).",
  ["Dungeons"] = "Mazmorras",
  ["Dungeons %d / %d"] = "Mazmorras %d / %d",
  ["Enter a dungeon to start recording automatically."] = "Entra en una mazmorra para iniciar la grabaci\195\179n autom\195\161ticamente.",
  ["EP, GP and PR from Discord"] = "EP, GP y PR de Discord",
  ["error"] = "error",
  ["Estimated public score / recorded duration"] = "Puntuaci\195\179n p\195\186blica estimada / duraci\195\179n registrada",
  ["Everything here is also a chat command: /guilded help lists them."] = "Todo lo de aqu\195\173 tambi\195\169n tiene un comando de chat: /guilded help los enumera.",
  ["Exact character names; one row per character. Notes: 31 bytes. Empty value for rank/removal."] = "Nombres de personaje exactos; una fila por personaje. Notas: 31 bytes. Valor vac\195\173o para cambiar rango o expulsar.",
  ["Explain Duel"] = "Explicar duelo",
  ["Export and send"] = "Exportar y enviar",
  ["Export data"] = "Exportar datos",
  ["Export GRM archive"] = "Exportar archivo GRM",
  ["Failed attempt"] = "Intento fallido",
  ["Fight not timed"] = "Combate sin cronometrar",
  ["Last season"] = "Temporada pasada",
  ["Flask and food are read from each player's buffs. Ask everyone to check refreshes gear and enchants too."] = "El frasco y la comida se leen de los beneficios de cada jugador. Pedir que todos revisen tambi\195\169n actualiza el equipo y los encantamientos.",
  ["Free"] = "Libre",
  ["Fri"] = "Vie",
  ["Friday"] = "viernes",
  ["Fun and runs"] = "Diversi\195\179n y recorridos",
  ["Give loot"] = "Dar bot\195\173n",
  ["GRM confirmation: IMPORT. Recovery: UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "Confirmaci\195\179n GRM: IMPORT. Recuperaci\195\179n: UNDO IMPORT. Los archivos permanecen en este personaje; no se cambian notas de hermandad.",
  ["Group above the level range: -%d%%"] = "Grupo por encima del intervalo de niveles: -%d%%",
  ["Guild"] = "Hermandad",
  ["Guild best"] = "Mejor marca de hermandad",
  ["guild calendar and Discord raids"] = "calendario de hermandad y bandas de Discord",
  ["Guild dungeon scores:"] = "Puntuaciones de mazmorra de la hermandad:",
  ["Guild members only. Best time / fixed target. Past seasons keep their original rules."] = "Solo miembros de la hermandad. Mejor tiempo / objetivo fijo. Las temporadas anteriores conservan sus reglas originales.",
  ["Guild members only. Local records and shared snapshots may be incomplete."] = "Solo miembros de la hermandad. Los registros locales y las instant\195\161neas compartidas pueden estar incompletos.",
  ["Guild message"] = "Mensaje de hermandad",
  ["Guild message ready: click the Update guild message button (%s)."] = "Mensaje de hermandad listo: pulsa el bot\195\179n Actualizar mensaje de hermandad (%s).",
  ["Guild message ready: click the Update guild message button, then press Enter (%s)."] = "Mensaje de hermandad listo: pulsa el bot\195\179n Actualizar mensaje de hermandad y luego Intro (%s).",
  ["Guild rankings"] = "Clasificaci\195\179n de hermandades",
  ["guild record"] = "r\195\169cord de hermandad",
  ["Guild tools"] = "Herramientas de hermandad",
  ["Guild-wide: allowed (click to turn off for all)"] = "Hermandad: permitido (clic para desactivar a todos)",
  ["Guild-wide: turned off (click to allow)"] = "Hermandad: desactivado (clic para permitir)",
  ["Guilded"] = "Guilded",
  ["Guilded dungeon score: %d (%d dungeons)"] = "Puntuaci\195\179n de mazmorra de Guilded: %d (%d mazmorras)",
  ["Guilded dungeons"] = "Mazmorras de Guilded",
  ["Guilded scores"] = "Puntuaciones de Guilded",
  ["Guilded season score: %d"] = "Puntuaci\195\179n de temporada de Guilded: %d",
  ["Healer"] = "Sanador",
  ["HEALER"] = "SANADOR",
  ["Hide minimap button"] = "Ocultar bot\195\179n del minimapa",
  ["Hide the live timer without stopping fight recording or results."] = "Oculta el cron\195\179metro en directo sin detener la grabaci\195\179n del combate ni los resultados.",
  ["Highest roll wins. A tie rolls again between the tied players. Just for fun, no gold."] = "Gana la tirada m\195\161s alta. En caso de empate, vuelven a tirar solo los empatados. Solo por diversi\195\179n, sin oro.",
  ["Historical rules: 100 per distinct dungeon, no speed bonus."] = "Reglas hist\195\179ricas: 100 por mazmorra distinta, sin bonificaci\195\179n de velocidad.",
  ["Hover for the scenario."] = "Pasa el cursor para ver el escenario.",
  ["Import GRM"] = "Importar GRM",
  ["In time"] = "Dentro de tiempo",
  ["Too many messages just now: wait a moment and try again."] = "Demasiados mensajes en este momento: espera un instante y vuelve a intentarlo.",
  ["Keeps the in-game guild message of the day current from an officer's game. Off by default; a manual edit pauses it."] = "Mantiene al d\195\173a el mensaje del d\195\173a de la hermandad desde el juego de un oficial. Desactivado por defecto; una edici\195\179n manual lo pausa.",
  ["Keystone level / official timer"] = "Nivel de piedra angular / cron\195\179metro oficial",
  ["Language follows your game client. /reload to update the window."] = "El idioma sigue a tu cliente del juego. /reload para actualizar la ventana.",
  ["Language: English. /reload to update the window."] = "Idioma: ingl\195\169s. /reload para actualizar la ventana.",
  ["Language: French. /reload to update the window."] = "Idioma: franc\195\169s. /reload para actualizar la ventana.",
  ["Language: German. /reload to update the window."] = "Idioma: alem\195\161n. /reload para actualizar la ventana.",
  ["Language: Spanish. /reload to update the window."] = "Idioma: espa\195\177ol. /reload para actualizar la ventana.",
  ["Last result"] = "\195\154ltimo resultado",
  ["Ledger sync is off. An officer turns it on with /guilded ledgersync on."] = "La sincronizaci\195\179n del registro est\195\161 desactivada. Un oficial la activa con /guilded ledgersync on.",
  ["Ledger sync is off. Entries already received stay."] = "La sincronizaci\195\179n del registro est\195\161 desactivada. Se conservan las entradas ya recibidas.",
  ["Ledger sync is on. Officers who turn it on share EP/GP entries in game; nothing is deleted."] = "La sincronizaci\195\179n del registro est\195\161 activada. Los oficiales que la activen compartir\195\161n entradas de EP/GP en el juego; no se elimina nada.",
  ["Ledger sync: asked online officers to compare ledgers."] = "Sincronizaci\195\179n del registro: se ha pedido a los oficiales conectados que comparen los registros.",
  ["Less detail"] = "Menos detalles",
  ["Level %d"] = "Nivel %d",
  ["Level 60: best 8 distinct routes. Maximum 3200. Verified route evidence required."] = "Nivel 60: las 8 mejores rutas distintas. M\195\161ximo 3200. Se requieren pruebas de ruta verificadas.",
  ["Level range not configured"] = "Intervalo de niveles sin configurar",
  ["Leveling"] = "Subir de nivel",
  ["Levels %d-%d"] = "Niveles %d-%d",
  ["Live timer"] = "Cron\195\179metro",
  ["Card art"] = "Arte",
  ["Shows the dungeon's painting behind the result card. Turn it off to save a little memory."] = "Muestra la pintura de la mazmorra detr\195\161s de la tarjeta de resultado. Desact\195\173vala para ahorrar algo de memoria.",
  ["Local audit"] = "Registro de auditor\195\173a local",
  ["Loot and GP bidding are on the Loot tab."] = "El bot\195\173n y las pujas de GP est\195\161n en la pesta\195\177a Bot\195\173n.",
  ["Losses"] = "Derrotas",
  ["milestones in guild chat"] = "hitos en el chat de hermandad",
  ["Milestones: duel wins"] = "Hitos: duelos ganados",
  ["Milestones: profession skill"] = "Hitos: habilidad de profesi\195\179n",
  ["Milestones: first dungeon clears"] = "Hitos: primeras mazmorras",
  ["Milestones: honorable kills"] = "Hitos: muertes honorables",
  ["Milestones: level 10, 20..."] = "Hitos: nivel 10, 20...",
  ["Minimap button hidden? /guilded minimap show. Problem? Press Diagnostics and send a screenshot to an officer."] = "\194\191Bot\195\179n del minimapa oculto? /guilded minimap show. \194\191Problemas? Pulsa Diagn\195\179stico y env\195\173a una captura a un oficial.",
  ["Mon"] = "Lun",
  ["Monday"] = "lunes",
  ["My progress"] = "Mi progreso",
  ["Newer season"] = "Temporada m\195\161s reciente",
  ["Next"] = "Siguiente",
  ["No bidding: give it to the selected Player for Min GP"] = "Sin pujas: dar al jugador seleccionado por los GP m\195\173nimos",
  ["No current season score received yet."] = "A\195\186n no se ha recibido ninguna puntuaci\195\179n de la temporada actual.",
  ["No dungeon run in progress. Enter a dungeon: the timer starts on the first pull and stops on the last boss."] = "No hay una mazmorra en curso. Entra en una: el cron\195\179metro empieza en el primer combate y termina con el \195\186ltimo jefe.",
  ["%d received by Discord, not counted yet: %s."] = "%d recibido(s) por Discord, a\195\186n sin contar: %s.",
  ["No dungeon run in progress. Saved runs: %d (%d waiting to reach Discord)."] = "No hay una mazmorra en curso. Mazmorras guardadas: %d (%d esperando para llegar a Discord).",
  ["Your run %s was uploaded by %s's companion."] = "Tu mazmorra %s fue subida por el companion de %s.",
  ["Your companion carries the runs of players in your group: on."] = "Tu companion env\195\173a las mazmorras de los jugadores de tu grupo: activado.",
  ["Your companion carries the runs of players in your group: off."] = "Tu companion env\195\173a las mazmorras de los jugadores de tu grupo: desactivado.",
  ["Some old dungeon runs of another guild could no longer be sent and were removed."] = "Algunas mazmorras antiguas de otra hermandad ya no se pudieron enviar y se eliminaron.",
  ["Not uploaded yet: %d of your runs."] = "A\195\186n sin subir: %d de tus mazmorras.",
  ["%d guildmate run(s) are waiting: /reload sends them to your companion."] = "%d mazmorra(s) de compa\195\177eros de hermandad esperan: /reload las env\195\173a a tu companion.",
  ["No dungeon scores yet: complete a dungeon with Guilded running."] = "A\195\186n no hay puntuaciones de mazmorra: completa una con Guilded activo.",
  ["No eligible timed boss kills recorded."] = "No se han registrado muertes de jefes cronometradas v\195\161lidas.",
  ["No further seasonal gain on this route."] = "Esta ruta ya no puede mejorar tu puntuaci\195\179n de temporada.",
  ["No gear check yet. Press Check my gear."] = "A\195\186n no hay revisi\195\179n de equipo. Pulsa Revisar mi equipo.",
  ["No GP price is set for %s in %s. Set it on Discord (/core items), or run it with a price: /guilded council priority <GP> <item>."] = "No hay precio de GP para %s en %s. F\195\173jalo en Discord (/core items) o inicia con un precio: /guilded council priority <GP> <item>.",
  ["No other officer with ledger sync on has been seen yet. Sync needs two officers online at the same time."] = "A\195\186n no se ha visto a otro oficial con la sincronizaci\195\179n del registro activada. Debe haber dos oficiales conectados a la vez.",
  ["No points yet. They come from Discord after an officer imports the runs."] = "A\195\186n no hay puntos. Llegan desde Discord cuando un oficial importa los recorridos.",
  ["No public target for this route"] = "No hay tiempo objetivo p\195\186blico para esta ruta",
  ["No saved dungeon result yet."] = "A\195\186n no hay resultados de mazmorra guardados.",
  ["No scores this week yet."] = "A\195\186n no hay puntuaciones esta semana.",
  ["No scores yet."] = "A\195\186n no hay puntuaciones.",
  ["No standing yet."] = "A\195\186n no hay clasificaci\195\179n.",
  ["No target"] = "Sin tiempo objetivo",
  ["none"] = "ninguna",
  ["None yet."] = "A\195\186n no hay nada.",
  ["Not completed this season"] = "Sin completar esta temporada",
  ["Not counted in best %d"] = "No cuenta entre las %d mejores",
  ["Not counted in best 8"] = "No cuenta entre las 8 mejores",
  ["Not recorded"] = "Sin registrar",
  ["Nothing runs automatically. Refresh the roster before a bulk preview."] = "Nada se ejecuta autom\195\161ticamente. Actualiza la plantilla antes de previsualizar acciones en bloque.",
  ["Observed / not observed / unknown; potential class providers. This is not a required-buff checklist."] = "Observado / no observado / desconocido; posibles clases proveedoras. No es una lista de beneficios obligatorios.",
  ["off"] = "desactivado",
  ["Older season"] = "Temporada anterior",
  ["on"] = "activado",
  ["on Discord"] = "en Discord",
  ["On. Another officer's game writes the message (the lowest name online)."] = "Activado. El juego de otro oficial escribe el mensaje (el nombre m\195\161s bajo conectado).",
  ["On. The guild message was just updated."] = "Activado. El mensaje de hermandad se acaba de actualizar.",
  ["On. Waiting until you leave combat."] = "Activado. Esperando a que salgas de combate.",
  ["Only an officer can change ledger sync."] = "Solo un oficial puede cambiar la sincronizaci\195\179n del registro.",
  ["Guilded will finish this after combat."] = "Guilded lo terminar\195\161 tras el combate.",
  ["Opens Guilded inside the game's calendar."] = "Abre Guilded en el calendario del juego.",
  ["Opens Guilded inside the game's guild window: standings, crafting."] = "Abre Guilded en la ventana de hermandad del juego: clasificaciones, artesan\195\173a.",
  ["opt-in provisional own-character postmatch capture"] = "captura provisional y opcional de tu propio personaje tras la partida",
  ["Other"] = "Otros",
  ["Over a week without another officer: entries sync only when two officers with sync on are online together."] = "M\195\161s de una semana sin otro oficial: las entradas solo se sincronizan cuando hay dos oficiales conectados a la vez con la sincronizaci\195\179n activada.",
  ["Overall"] = "General",
  ["Overlevel carry"] = "Ayuda de jugadores de nivel superior",
  ["Overlevel: this route cannot add ranked points."] = "Nivel excesivo: esta ruta no puede sumar puntos de clasificaci\195\179n.",
  ["Overtime"] = "Fuera de tiempo",
  ["Overview"] = "Resumen",
  ["Page %d / %d"] = "P\195\161gina %d / %d",
  ["Participation-only route"] = "Ruta solo de participaci\195\179n",
  ["Party levels missing"] = "Faltan los niveles del grupo",
  ["Party levels outside the public range"] = "Niveles del grupo fuera del intervalo p\195\186blico",
  ["Party levels unknown"] = "Niveles del grupo desconocidos",
  ["Past season"] = "Temporada pasada",
  ["Past season: recorded results only."] = "Temporada anterior: solo resultados registrados.",
  ["Paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "Pega acciones separadas por tabuladores o un archivo GGRM1 convertido. Revisa la vista previa antes de confirmar.",
  ["Per-dungeon breakdown unavailable in this snapshot."] = "Esta instant\195\161nea no incluye el desglose por mazmorra.",
  ["Pick a raid core"] = "Elegir equipo de banda",
  ["Player"] = "Jugador",
  ["Post"] = "Publicar",
  ["post a group to the guild, dungeon scores"] = "publicar un grupo en la hermandad, puntuaciones de mazmorra",
  ["Potential providers"] = "Posibles proveedores",
  ["Prepares the guild message of the day from an officer's game: one click on a button updates it (the game does not allow it automatically). Off by default; a manual edit pauses it."] = "Prepara el mensaje del d\195\173a de la hermandad desde el juego de un oficial: un clic en un bot\195\179n lo actualiza (el juego no lo permite autom\195\161ticamente). Desactivado por defecto; una edici\195\179n manual lo pausa.",
  ["Prepares the guild message of the day: a click on a button opens the chat box with the game's /gmotd command, and you press Enter (the game does not let addons set it). Off by default; a manual edit pauses it."] = "Prepara el mensaje del d\195\173a de la hermandad: un clic en un bot\195\179n abre el cuadro de chat con el comando /gmotd del juego y t\195\186 pulsas Intro (el juego no permite que los addons lo establezcan). Desactivado por defecto; una edici\195\179n manual lo pausa.",
  ["Practice run"] = "Recorrido de pr\195\161ctica",
  ["Preview"] = "Vista previa",
  ["Preview actions"] = "Vista previa de acciones",
  ["Preview GRM"] = "Vista previa de GRM",
  ["Previous"] = "Anterior",
  ["Provisional targets, fixed for this season. Hover for boss records."] = "Tiempos objetivo provisionales, fijos esta temporada. Pasa el cursor para ver r\195\169cords de jefes.",
  ["Public personal scores. Sync the companion, then reload. Guild scores may differ."] = "Puntuaciones p\195\186blicas personales. Sincroniza el companion y usa /reload. Las puntuaciones de hermandad pueden diferir.",
  ["Public rankings: guildedwow.com/leaderboards/. This addon snapshot contains only your character."] = "Clasificaciones p\195\186blicas: guildedwow.com/leaderboards/. Esta instant\195\161nea del addon solo contiene tu personaje.",
  ["Public season rules. Legacy results may lack full evidence. Role totals are separate."] = "Reglas de temporada p\195\186blicas. Los resultados antiguos pueden carecer de pruebas completas. Los totales por funci\195\179n se calculan por separado.",
  ["Public season score: %d"] = "Puntuaci\195\179n p\195\186blica de temporada: %d",
  ["PvP"] = "JcJ",
  ["Raid target icon on your target"] = "Icono de objetivo de banda en tu objetivo",
  ["Ready: press Enter in the chat box to apply the guild message."] = "Listo: pulsa Intro en el cuadro de chat para aplicar el mensaje de hermandad.",
  ["Received by Discord. See Season for official points."] = "Recibido por Discord. Consulta Temporada para ver los puntos oficiales.",
  ["Recent runs"] = "Recorridos recientes",
  ["Recorded bests - all time. Season standings are separate below."] = "Mejores marcas registradas de todos los tiempos. Las clasificaciones de temporada aparecen por separado debajo.",
  ["Recovery preview"] = "Vista previa de recuperaci\195\179n",
  ["refused"] = "rechazado",
  ["Remind"] = "Recordar",
  ["Reopen: /gdg results"] = "Reabrir: /gdg results",
  ["Reopen: /guilded dungeon results"] = "Reabrir: /guilded dungeon results",
  ["Replaces: "] = "Reemplaza: ",
  ["request"] = "solicitud",
  ["Required encounter evidence missing"] = "Faltan pruebas del encuentro requeridas",
  ["Requires the route's minimum level."] = "Requiere el nivel m\195\173nimo de la ruta.",
  ["Right-click: check my gear"] = "Clic derecho: revisar mi equipo",
  ["Role scores are separate; unknown roles are not assigned."] = "Las puntuaciones por funci\195\179n son independientes; las funciones desconocidas no se asignan.",
  ["Run"] = "Recorrido",
  ["Run a raid"] = "Dirigir una banda",
  ["RUN COMPLETE"] = "RECORRIDO COMPLETADO",
  ["Graveyard"] = "Cementerio",
  ["Library"] = "Biblioteca",
  ["Armory"] = "Armer\195\173a",
  ["Cathedral"] = "Catedral",
  ["Run not completed"] = "Recorrido sin completar",
  ["Sat"] = "S\195\161b",
  ["Saturday"] = "s\195\161bado",
  ["Save"] = "Guardar",
  ["Save alerts"] = "Guardar avisos",
  ["Saved in game. Type /reload or log out to let your companion upload it. Discord validates the run and awards points."] = "Guardado en el juego. Usa /reload o cierra sesi\195\179n para que el companion lo suba. Discord valida el recorrido y otorga los puntos.",
  ["Saved in game. Type /reload or log out, then let your paired companion sync. Upload and public listing are not confirmed here."] = "Guardado en el juego. Usa /reload o cierra sesi\195\179n y deja que el companion vinculado sincronice. Aqu\195\173 no se confirma la subida ni la publicaci\195\179n.",
  ["Saved plans: "] = "Planes guardados: ",
  ["Saving on this PC"] = "Guardar en este PC",
  ["Say your milestones (levels, first dungeon clears, honorable kills, duel wins) once in guild chat so guildmates can cheer. On by default; untick to turn them off."] = "Anuncia tus hitos (niveles, primeras mazmorras, muertes honorables, duelos ganados) una vez en el chat de hermandad para que tus compa\195\177eros te feliciten. Activado por defecto; desmarca para desactivarlo.",
  ["Say your milestones in guild chat (on by default)."] = "Anuncia tus hitos en el chat de hermandad (activado por defecto).",
  ["Scenario at level %d (party maximum)."] = "Escenario de nivel %d (m\195\161ximo del grupo).",
  ["Scenario only: final-boss evidence and 80% presence required. No confirmation yet."] = "Solo es un escenario: requiere pruebas del \195\186ltimo jefe y un 80 % de presencia. A\195\186n sin confirmar.",
  ["score"] = "puntuaci\195\179n",
  ["scores from recorded dungeon runs"] = "puntuaciones de mazmorras registradas",
  ["Search GRM history"] = "Buscar en historial de GRM",
  ["Season"] = "Temporada",
  ["Season scores arrive through your companion or a guild officer."] = "Las puntuaciones de temporada llegan mediante tu companion o un oficial de la hermandad.",
  ["Season: %s"] = "Temporada: %s",
  ["Send to Discord now"] = "Enviar a Discord ahora",
  ["Sending your data to Discord"] = "Enviar tus datos a Discord",
  ["sent"] = "enviado",
  ["Show live boss timer"] = "Mostrar cron\195\179metro de jefe en directo",
  ["Skull, cross, square... on the group's tanks (from the roles in the raid frame, or main tanks)."] = "Calavera, cruz, cuadrado... sobre los tanques del grupo (seg\195\186n las funciones del marco de banda o los tanques principales).",
  ["Start duel"] = "Iniciar duelo",
  ["Start now"] = "Empezar ahora",
  ["Sun"] = "Dom",
  ["Sunday"] = "domingo",
  ["switch parts on or off, diagnostics"] = "activar o desactivar partes, diagn\195\179stico",
  ["Switches for you only. Officers turn modules off for the whole guild with /guilded modules guild."] = "Estas opciones solo te afectan a ti. Los oficiales desactivan m\195\179dulos para toda la hermandad con /guilded modules guild.",
  ["Sync your companion for improvement scenarios and role details."] = "Sincroniza el companion para ver escenarios de mejora y detalles por funci\195\179n.",
  ["Talents, level, chosen blessings and party range affect coverage. Hidden or offline auras remain unknown."] = "Los talentos, el nivel, las bendiciones elegidas y el alcance del grupo afectan a la cobertura. Las auras ocultas o de jugadores desconectados siguen siendo desconocidas.",
  ["Tank"] = "Tanque",
  ["TANK"] = "TANQUE",
  ["Target"] = "Objetivo",
  ["Target %s / time %s\nTime rating %d (50-400) / level penalty %d%%\nProvisional public estimate; guild rules may differ."] = "Objetivo %s / tiempo %s\nPuntuaci\195\179n de tiempo %d (50-400) / penalizaci\195\179n de nivel %d%%\nEstimaci\195\179n p\195\186blica provisional; las reglas de hermandad pueden diferir.",
  ["Target %s / time %s\nTime rating %d (50-400) / bosses %s / level penalty %d%%\nEstimate with this season's rules; the Discord receipt is final."] = "Objetivo %s / tiempo %s\nPuntuaci\195\179n de tiempo %d (50-400) / jefes %s / penalizaci\195\179n de nivel %d%%\nEstimaci\195\179n con las reglas de la temporada; el recibo de Discord es el definitivo.",
  ["Party too small"] = "Grupo demasiado peque\195\177o",
  ["Waits for an officer's review: much faster than the target"] = "Espera la revisi\195\179n de un oficial: mucho m\195\161s r\195\161pido que el objetivo",
  ["Target not calibrated"] = "Tiempo objetivo sin calibrar",
  ["Test tools (fake players, nothing reaches Discord)"] = "Herramientas de prueba (jugadores ficticios, no se env\195\173a nada a Discord)",
  ["Test tools (fake players; saved tests can sync to Discord)"] = "Pruebas (jugadores ficticios; pueden sincronizarse con Discord)",
  ["The lowest roll is out. The next round rolls up to that lowest number. Last one left wins. Just for fun, no gold."] = "Se elimina la tirada m\195\161s baja. La siguiente ronda tiene como m\195\161ximo ese n\195\186mero. Gana el \195\186ltimo que quede. Solo por diversi\195\179n, sin oro.",
  ["the run being recorded, points"] = "recorrido que se est\195\161 grabando, puntos",
  ["Then each rolls up to the number the other got (rolled 57? type /roll 57). Whoever rolls 1 loses. Just for fun, no gold."] = "Despu\195\169s, cada uno tira hasta el n\195\186mero del otro (\194\191ha sacado 57? Usa /roll 57). Pierde quien saque 1. Solo por diversi\195\179n, sin oro.",
  ["This game client cannot change the guild message from an addon, so nothing is written."] = "Este cliente de juego no permite que un addon cambie el mensaje de hermandad, as\195\173 que no se escribe nada.",
  ["This game client cannot prepare the guild message command (/gmotd), so nothing is offered."] = "Este cliente de juego no puede preparar el comando del mensaje de hermandad (/gmotd), as\195\173 que no se ofrece nada.",
  ["This month"] = "Este mes",
  ["This week"] = "Esta semana",
  ["throttled"] = "limitado",
  ["Thu"] = "Jue",
  ["Thursday"] = "jueves",
  ["today %s"] = "hoy %s",
  ["Top by PR (from Discord, %s):"] = "Mejores por PR (de Discord, %s):",
  ["Tue"] = "Mar",
  ["Tuesday"] = "martes",
  ["Undo GRM import"] = "Deshacer importaci\195\179n de GRM",
  ["unknown"] = "desconocido",
  ["Unknown"] = "Desconocido",
  ["Unranked"] = "Sin clasificaci\195\179n",
  ["Unrated"] = "Sin puntuar",
  ["Unsent changes"] = "Cambios sin enviar",
  ["Updated %s%s."] = "Actualizado %s%s.",
  ["View plan / status"] = "Ver plan / estado",
  ["waiting for the first pull"] = "esperando al primer combate",
  ["waiting to sync"] = "esperando sincronizaci\195\179n",
  ["Wed"] = "Mi\195\169",
  ["Wednesday"] = "mi\195\169rcoles",
  ["who can craft what, cooldowns"] = "qui\195\169n fabrica qu\195\169, reutilizaciones",
  ["Win rate"] = "Porcentaje de victorias",
  ["Wins"] = "Victorias",
  ["World"] = "Mundo",
  ["World markers (click a number, then click the ground; leader or assistant)"] = "Marcadores del mundo (haz clic en un n\195\186mero y luego en el suelo; l\195\173der o ayudante)",
  ["yesterday %s"] = "ayer %s",
  ["You are not in a guild."] = "No est\195\161s en una hermandad.",
  ["Your data reaches Discord after you /reload or log out (an officer's companion sends it)."] = "Tus datos llegan a Discord tras /reload o al cerrar sesi\195\179n (los env\195\173a el companion de un oficial).",
  ["Your position is no longer shared."] = "Tu posici\195\179n ya no se comparte.",
  ["Your position is shared with the guild."] = "Tu posici\195\179n se comparte con la hermandad.",
  ["Your score this week"] = "Tu puntuaci\195\179n esta semana",
  ["Your season score"] = "Tu puntuaci\195\179n de temporada",
  ["Your standing"] = "Tu posici\195\179n",
  ["Your standing (from Discord)"] = "Tu clasificaci\195\179n (de Discord)",
  ["Yours"] = "Tuyas",
  ["Share EP/GP history with guildmates"] = "Compartir el historial de EP/GP con la hermandad",
  -- 8.5 Track K: guildmate relay (Modules/GuildRelay.lua)
  -- 8.5: Forever full names
  ["Promote from the guild roster: right-click the name, then Promote (or set the rank to Member)."] = "Asciende desde la lista de la hermandad: clic derecho en el nombre y Ascender (o rango Miembro).",
  ["Copy name"] = "Copiar nombre",
  ["Login summary on"] = "Resumen de inicio activado",
  ["Login summary off"] = "Resumen de inicio desactivado",
  ["Stop the login summary."] = "Detiene el resumen de inicio.",
  ["Login summary: what changed since your last login. Main names: an alt's main name shown in guild chat."] = "Resumen de inicio: lo que cambi\195\179 desde tu \195\186ltima sesi\195\179n. Nombres de principales: el nombre del principal de un alt en el chat de hermandad.",
  -- NEEDS NATIVE REVIEW (9.5.2): the nine promotion copy-mode lines below (Copy command ... paste it in chat) are machine-written.
  ["%d steps"] = "%d pasos",
  ["Open guild roster"] = "Abrir lista de la hermandad",
  ["An alt rank is in the way. Promote from the guild roster."] = "Un rango de alt est\195\161 en medio. Asciende desde la lista de la hermandad.",
  ["Copy %s for the highlighted row (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Copia %s para la fila resaltada (Ctrl+C), p\195\169galo en tu cuadro de chat (Ctrl+V) y pulsa Intro.",
  ["%d waiting for a guild invite."] = "%d esperan una invitaci\195\179n a la hermandad.",
  ["Copy %s (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Copia %s (Ctrl+C), p\195\169galo en tu cuadro de chat (Ctrl+V) y pulsa Intro.",
  ["Copy with Ctrl+C, then paste in chat"] = "Copia con Ctrl+C y pega en el chat",  ["Type %s to invite them."] = "Escribe %s para invitarlo.",
  ["The game would not send the invite. Invite them by hand."] = "El juego no envi\195\179 la invitaci\195\179n. Invita al jugador a mano.",
  -- Companion download window (9.0.1)
  ["Get the companion"] = "Obtener el companion",
  ["Get the Windows companion"] = "Obtener el companion de Windows",
  ["The game cannot open web pages. Press Ctrl+C to copy the link, then paste it (Ctrl+V) in your browser."] = "El juego no puede abrir p\195\161ginas web. Pulsa Ctrl+C para copiar el enlace y p\195\169galo (Ctrl+V) en tu navegador.",
  ["Press %s to promote %s (one key press each)."] = "Pulsa %s para ascender a %s (una pulsaci\195\179n por miembro).",
  ["rank %s to the next rank up (linked to Discord)"] = "del rango %s al siguiente rango (vinculado a Discord)",
  -- Roster admin sections (9.1)
  ["Notes"] = "Notas",
  ["GRM archive"] = "Archivo GRM",
  ["Asks the game for a fresh guild roster. Do this before a bulk preview."] = "Pide al juego una lista de hermandad nueva. Hazlo antes de una vista previa en bloque.",
  ["What this officer client changed, with the result of each change."] = "Lo que cambi\195\179 este cliente de oficial, con el resultado de cada cambio.",
  ["Members who meet the promotion rules."] = "Miembros que cumplen las reglas de ascenso.",
  ["Bulk changes: paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "Cambios en bloque: pega acciones separadas por tabulaciones o un archivo GGRM1 convertido. Revisa la vista previa antes de confirmar.",
  ["These use the paste box and confirmation phrase above. Confirm with IMPORT; recover with UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "Estos usan el cuadro de pegado y la frase de confirmaci\195\179n de arriba. Confirma con IMPORT; recupera con UNDO IMPORT. Los archivos se quedan en este personaje; no se cambia ninguna nota de hermandad.",
  -- Info and data page (9.1)
  ["Info and data"] = "Info y datos",
  ["status of data sync, relay, versions and more"] = "estado de la sincronizaci\195\179n, el relevo, las versiones y m\195\161s",
  -- Guilded Dungeons lines (9.0.1)
  ["Guilded is installed, so it records your dungeon runs: use /guilded dungeon. Guilded Dungeons stays quiet."] = "Guilded est\195\161 instalado y registra tus mazmorras: usa /guilded dungeon. Guilded Dungeons permanece en silencio.",
  ["Commands: /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto"] = "Comandos: /gdungeons status | results | start | complete | abandon | check | score | lang en||fr||auto",
  -- In-game guild board (9.1)
  ["Guild board"] = "Clasificaci\195\179n",
  ["officers' news and open polls, vote from the game"] = "noticias de los oficiales y encuestas abiertas, vota desde el juego",
  ["Guild news"] = "Noticias de la hermandad",
  ["Open polls"] = "Encuestas abiertas",
  ["More options"] = "M\195\161s opciones",
  ["Post news"] = "Publicar noticia",
  ["My season"] = "Mi temporada",
  ["Runs"] = "Recorridos",
  ["More"] = "M\195\161s",
  ["Current run"] = "Recorrido actual",
  ["Show role"] = "Mostrar rol",
  ["Recording starts and ends by itself in a dungeon. Use these only to fix a run."] = "La grabaci\195\179n empieza y termina sola en una mazmorra. \195\154salos solo para corregir un recorrido.",
  ["Shows the result card of your last run."] = "Muestra la tarjeta de resultado de tu \195\186ltimo recorrido.",
  ["Shows the run clock and boss splits on screen while you are in a dungeon."] = "Muestra el reloj y los tiempos por jefe en pantalla durante una mazmorra.",
  ["Your season score, the best next improvement and your best run per dungeon."] = "Tu puntuaci\195\179n de temporada, la mejor mejora siguiente y tu mejor recorrido por mazmorra.",
  ["The guild's season ranking, this month or this week."] = "La clasificaci\195\179n de temporada de la hermandad, este mes o esta semana.",
  ["The run being recorded now and your recent runs."] = "El recorrido que se graba ahora y tus recorridos recientes.",
  ["Less common options: role, level bracket, older seasons, run corrections."] = "Opciones menos comunes: rol, rango de nivel, temporadas anteriores, correcciones de recorrido.",
  ["Your score as tank, healer or damage, or overall."] = "Tu puntuaci\195\179n como tanque, sanador o da\195\177o, o general.",
  ["Level bracket. Click to see the next one."] = "Rango de nivel. Haz clic para ver el siguiente.",
  ["Switch the guild board between this month (the season) and this week."] = "Cambia la tabla de la hermandad entre este mes (la temporada) y esta semana.",
  ["You: #%d of %d (top %d%%)"] = "T\195\186: #%d de %d (top %d%%)",
  ["Guild best: %s %d"] = "Mejor de la hermandad: %s %d",
  ["Average: %d"] = "Media: %d",
  ["No run of yours saved here yet."] = "A\195\186n no hay ning\195\186n recorrido tuyo guardado aqu\195\173.",
  ["Your runs"] = "Tus recorridos",
  ["completed"] = "completados",
  ["Best time"] = "Mejor tiempo",
  ["avg"] = "media",
  ["Deaths per run"] = "Muertes por recorrido",
  ["Your rank"] = "Tu puesto",
  ["Back"] = "Volver",
  ["Average time"] = "Tiempo medio",
  ["You and the guild"] = "T\195\186 y la hermandad",
  ["Boss splits"] = "Tiempos por jefe",
  ["Gap"] = "Diferencia",
  ["From runs saved by your addon and shared by guildmates' addons."] = "A partir de los recorridos guardados por tu addon y compartidos por los de tu hermandad.",
  ["Season points"] = "Puntos de temporada",
  ["Ranked best"] = "Mejor clasificado",
  ["Completed / runs"] = "Completados / recorridos",
  ["Your best is #%d of %d guild members (top %d%%)."] = "Tu mejor tiempo es el n.\194\186 %d de %d miembros de la hermandad (top %d%%).",
  ["%d guild members have a time here. Complete a run to be ranked."] = "%d miembros de la hermandad tienen un tiempo aqu\195\173. Completa un recorrido para clasificarte.",
  ["No other guild member has a time here yet."] = "Ning\195\186n otro miembro de la hermandad tiene a\195\186n un tiempo aqu\195\173.",
  ["No completed run here yet."] = "A\195\186n no hay ning\195\186n recorrido completado aqu\195\173.",
  ["You"] = "T\195\186",
  ["Guild average"] = "Media de la hermandad",
  ["Best"] = "Mejor",
  ["No boss kill times saved for this dungeon yet."] = "A\195\186n no hay tiempos de jefes guardados para esta mazmorra.",
  ["Your runs and the guild"] = "Tus recorridos y la hermandad",
  ["Click for details."] = "Haz clic para ver los detalles.",
  ["%d runs"] = "%d recorridos",
  ["(#%d of %d, top %d%%)"] = "(n.\194\186 %d de %d, top %d%%)",
  ["This character: %d runs, %d completed, %d dungeons. Click a dungeon for details."] = "Este personaje: %d recorridos, %d completados, %d mazmorras. Haz clic en una mazmorra para ver los detalles.",
  ["present"] = "presente",
  ["absent"] = "ausente",
  ["registers"] = "se registra",
  ["does not register"] = "no se registra",
  ["Sync with Discord in 3 steps (Windows only):"] = "Sincroniza con Discord en 3 pasos (solo Windows):",
  ["1) Get it from the Microsoft Store (search \"Guild Sync Companion\"), or copy the download link."] = "1) Cons\195\173guelo en la Microsoft Store (busca \"Guild Sync Companion\") o copia el enlace de descarga.",
  ["2) Run the installer. It finds WoW and your guild's Discord server by itself."] = "2) Ejecuta el instalador. Encuentra WoW y el servidor de Discord de tu hermandad por s\195\173 solo.",
  ["3) Keep it open (it starts with Windows). Signing in with Discord is optional."] = "3) D\195\169jalo abierto (arranca con Windows). Iniciar sesi\195\179n con Discord es opcional.",
  ["Commands: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto"] = "Comandos: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto",
  ["Alchemy"] = "Alquimia",
  ["Blacksmithing"] = "Herrer\195\173a",
  ["Enchanting"] = "Encantamiento",
  ["Engineering"] = "Ingenier\195\173a",
  ["Herbalism"] = "Herborister\195\173a",
  ["Inscription"] = "Inscripci\195\179n",
  ["Jewelcrafting"] = "Joyer\195\173a",
  ["Leatherworking"] = "Peleter\195\173a",
  ["Mining"] = "Miner\195\173a",
  ["Skinning"] = "Desuello",
  ["Tailoring"] = "Sastrer\195\173a",
  ["Cooking"] = "Cocina",
  ["First Aid"] = "Primeros auxilios",
  ["Fishing"] = "Pesca",
  ["Archaeology"] = "Arqueolog\195\173a",
  ["Dungeon data is not loaded yet. Try again in a moment, or /reload."] = "Los datos de mazmorra a\195\186n no est\195\161n cargados. Int\195\169ntalo de nuevo en un momento o /reload.",
  ["The dungeon command failed. /guilded diag shows the details."] = "El comando de mazmorra ha fallado. /guilded diag muestra los detalles.",
  ["Guilded Dungeons %s is installed next to Guilded %s. Guilded records your runs; update Guilded Dungeons with the Guilded Companion (or remove it)."] = "Guilded Dungeons %s est\195\161 instalado junto a Guilded %s. Guilded registra tus recorridos; actualiza Guilded Dungeons con el Guilded Companion (o qu\195\173talo).",
  ["the achievement probe finished its job."] = "la sonda de logros termin\195\179 su trabajo.",
  ["Digest on"] = "Resumen s\195\173",
  ["Digest off"] = "Resumen no",
  ["Names on"] = "Nombres s\195\173",
  ["Names off"] = "Nombres no",
  ["GRM archive import"] = "Importar archivo GRM",
  ["Opens Roster admin, where a GRM archive is previewed and imported."] = "Abre la administraci\195\179n del roster, donde se previsualiza e importa un archivo GRM.",
  ["/guilded map - the guild map"] = "/guilded map - el mapa de la hermandad",
  ["Help guildmates change layer?"] = "\194\191Ayudar a la hermandad a cambiar de capa?",
  ["Type what you need above. Results show who can craft it; Request asks the guild."] = "Escribe arriba lo que necesitas. Los resultados muestran qui\195\169n puede fabricarlo; Pedir se lo pide a la hermandad.",
  ["Fewer options"] = "Menos opciones",
  ["Ask: %s"] = "Pedir a: %s",
  ["Ask: anyone"] = "Pedir a: cualquiera",
  ["Open dungeons window"] = "Abrir la ventana de mazmorras",
  ["Back to the Guilded window."] = "Volver a la ventana de Guilded.",
  ["Group finder"] = "Buscador de grupos",
  ["Shows this page in the game's group finder instead."] = "Muestra esta p\195\161gina en el buscador de grupos del juego.",
  ["+%d points"] = "+%d puntos",
  ["Duel card: %s. /guilded duels card on | off | test"] = "Tarjeta de duelo: %s. /guilded duels card on | off | test",
  ["30 days"] = "30 d\195\173as",
  ["All kept"] = "Todo",
  ["Pts"] = "Pts",
  ["You have not duelled %s in this period."] = "No has duelado con %s en este periodo.",
  ["Your record: %d wins, %d losses (%d%%), streak %s. Click a player to see your record against them."] = "Tu marca: %d victorias, %d derrotas (%d%%), racha %s. Haz clic en un jugador para ver tu marca contra \195\169l.",
  -- 9.3 settings page (Modules/SettingsPage.lua)
  ["A /ginvite line when someone whispers a phrase."] = "Una l\195\173nea /ginvite cuando alguien susurra una frase.",
  ["A dungeon score per player from recorded runs, on tooltips."] = "Una puntuaci\195\179n de mazmorra por jugador seg\195\186n las partidas registradas, en las descripciones emergentes.",
  ["BiS / upgrade / off-spec answers for loot council guilds."] = "Respuestas BiS / mejora / secundaria para hermandades con consejo de bot\195\173n.",
  ["Companion"] = "Companion",
  ["Copy this guild's saved data as one code."] = "Copia los datos guardados de esta hermandad como un solo c\195\179digo.",
  ["Duel results between guildmates and a leaderboard."] = "Resultados de duelos entre miembros de la hermandad y una clasificaci\195\179n.",
  ["Dungeon run tracking and points."] = "Seguimiento de partidas de mazmorra y puntos.",
  ["Fake raid and dungeon runs for officers."] = "Bandas y mazmorras simuladas para oficiales.",
  ["Gives a loud alert when a guildmate in your zone calls for help; off means only a chat line."] = "Da una alerta fuerte cuando un miembro de tu zona pide ayuda; desactivado, solo una l\195\173nea de chat.",
  ["Guild calendar check."] = "Revisi\195\179n del calendario de la hermandad.",
  ["Guilded's own lines in a separate chat tab."] = "Las l\195\173neas propias de Guilded en una pesta\195\177a de chat aparte.",
  ["Guildmates on your world map and minimap."] = "Los miembros de la hermandad en tu mapa del mundo y minimapa.",
  ["In-game GP bids on loot."] = "Pujas de GP en el juego por el bot\195\173n.",
  ["Item level and missing enchants of group members from outside the guild."] = "Nivel de objeto y encantamientos que faltan de miembros del grupo ajenos a la hermandad.",
  ["Joins, leaves, promotions and removals, kept longer than the game keeps them."] = "Altas, bajas, ascensos y expulsiones, guardados m\195\161s tiempo que en el juego.",
  ["Level, first dungeon clear, honorable kills and duel wins in guild chat, if you turn them on."] = "Nivel, primera mazmorra, muertes honorables y victorias en duelos en el chat de hermandad, si los activas.",
  ["Loud alert for calls in my zone"] = "Alerta fuerte para peticiones en mi zona",
  ["Officers' prospect list."] = "La lista de aspirantes de los oficiales.",
  ["Open-world kills, deaths, defends and calls for help; kills and deaths are shown by zone and position on the public pages of guilds that publish."] = "Eliminaciones, muertes, defensas y peticiones de ayuda en el mundo abierto; las eliminaciones y las muertes se muestran por zona y posici\195\179n en las p\195\161ginas p\195\186blicas de las hermandades que publican.",
  ["Opt-in availability and local activity observations."] = "Disponibilidad voluntaria y observaciones de actividad locales.",
  ["Provisional own-character postmatch capture (always on where supported)."] = "Captura provisional de tu propio personaje tras la partida (siempre activa donde se admite).",
  ["Reserve items for a raid, see who reserved what."] = "Reserva objetos para una banda y mira qui\195\169n ha reservado qu\195\169.",
  ["Sign up for guild raids in game, with role and class counts."] = "Ap\195\186ntate a las bandas de la hermandad en el juego, con recuento de roles y clases.",
  ["Softres.it lists and That's My BiS priorities."] = "Listas de softres.it y prioridades de That's My BiS.",
  ["The main's name next to an alt in guild and officer chat."] = "El nombre del principal junto a un alter en el chat de hermandad y de oficiales.",
  ["What changed since your last login."] = "Lo que cambi\195\179 desde tu \195\186ltima sesi\195\179n.",
  ["What the guild bank held when it was last opened."] = "Lo que conten\195\173a el banco de la hermandad la \195\186ltima vez que se abri\195\179.",
  ["Who can craft what, profession cooldowns."] = "Qui\195\169n puede fabricar qu\195\169, y enfriamientos de profesiones.",
  ["Who is missing a flask or food."] = "Qui\195\169n no lleva frasco o comida.",
  ["Who wants an item and what it costs, on item tooltips."] = "Qui\195\169n quiere un objeto y cu\195\161nto cuesta, en las descripciones.",
  -- 9.3 settings page (Modules/SettingsPage.lua)
  ["All settings"] = "Todos los ajustes",
  -- Officer "To invite" window in three sections (9.3)
  -- To invite window: copied vs invited, per-officer marks (9.3)
  -- 9.3 world PvP deaths (Modules/WorldPVP.lua)
  -- Duel card: painted background, stat columns, non-guild duels (9.3)
  ["Points"] = "Puntos",
  ["total %d"] = "total %d",
  -- 9.3 UI polish (Modules/LayerInvite.lua)
  -- 9.3 UI polish (Modules/RunResults.lua)
  ["The result and duel cards are back in their usual place."] = "Las tarjetas de resultado y de duelo vuelven a su lugar habitual.",
  -- 9.3 UI polish (Modules/RunResults.lua)
  -- 9.3.1 UI polish
  ["Guilded opens the dungeons window after combat. Try again when the fight is over."] = "Guilded abre la ventana de mazmorras tras el combate. Int\195\169ntalo de nuevo cuando termine la pelea.",
  ["The dungeons window is turned off. /guilded modules on dungeon turns it on."] = "La ventana de mazmorras est\195\161 desactivada. /guilded modules on dungeon la activa.",
  ["The dungeons window is not available."] = "La ventana de mazmorras no est\195\161 disponible.",
  -- 9.3.1 UI polish
  -- 9.3.1 UI polish
  -- 9.3.2 invite replies
  -- 9.3.4 window polish
  ["%d run"] = "%d partida",
  ["Score"] = "Puntuaci\195\179n",
  ["Level"] = "Nivel",
  -- 9.3.4 window polish
  ["Unranked - no points"] = "Sin clasificar - sin puntos",
  -- 9.3.4 window polish
  -- 9.3.4 window polish
  ["A Save button and reminder so the companion uploads sooner."] = "Un bot\195\179n Guardar y un recordatorio para que el companion suba los datos antes.",
  -- 9.4 layer auto-invite, direct invite test, Guild invites menu entry (Modules/LayerInvite.lua, Util.lua, Minimap.lua).
  ["Invited %s."] = "%s invitado.",
  ["Show guildmates' layer requests"] = "Mostrar las solicitudes de capa de la hermandad",
  ["A small window when a guildmate on your continent asks to be invited onto another layer."] = "Una peque\195\177a ventana cuando un miembro de la hermandad de tu continente pide una invitaci\195\179n a otra capa.",
  -- 9.4 Crafting window.
  ["Reagents are shown for recipes you can make. Open your profession window once so Guilded can read them."] = "Los componentes se muestran para las recetas que puedes hacer. Abre una vez la ventana de tu profesi\195\179n para que Guilded los lea.",
  ["Materials: I bring them"] = "Materiales: los traigo yo",
  ["Materials: crafter provides"] = "Materiales: los pone el artesano",
  ["Pick a recipe on the left, or type what you need above. The star keeps it in Favourites."] = "Elige una receta a la izquierda o escribe arriba lo que necesitas. La estrella la guarda en favoritos.",
  ["... and %d more. Type a name to narrow."] = "... y %d m\195\161s. Escribe un nombre para acotar.",
  ["*"] = "*",
  ["The run hasn't started yet (no pull). Use /guilded dungeon start first, or abandon it."] = "La carrera a\195\186n no ha empezado (ning\195\186n pull). Usa primero /guilded dungeon start o canc\195\169lala.",
  ["Dungeon run started: %s. Good luck!"] = "Mazmorra iniciada: %s. \194\161Buena suerte!",
  ["Dungeon run %s: %s%s."] = "Mazmorra %s: %s%s.",
  [" in %d:%02d"] = " en %d:%02d",
  ["Dungeon detected: %s. The timer starts on the first pull (or /guilded dungeon start)."] = "Mazmorra detectada: %s. El cron\195\179metro empieza en el primer pull (o con /guilded dungeon start).",
  ["Guilded recovered a dungeon run (%s) from a guildmate's copy: its final boss was killed; it uploads with your next sync."] = "Guilded recuper\195\179 una mazmorra (%s) de la copia de un compa\195\177ero de hermandad: su jefe final fue derrotado; se sube en tu pr\195\179xima sincronizaci\195\179n.",
  ["Not in a tracked dungeon run."] = "No est\195\161s en una mazmorra registrada.",
  ["Only the group leader or an officer can do that."] = "Solo el l\195\173der del grupo o un oficial puede hacer eso.",
  -- First-run setup (20 Nov 2026)
  ["It is large; paste it into a text file, not a chat window."] = "Es grande: p\195\169galo en un archivo de texto, no en una ventana de chat.",
  -- Promotion alts (20 Nov 2026)
  -- NEEDS NATIVE REVIEW (2 Dec 2026): new members in the Alt rank, machine-written.
  ["Move to the Alt rank from the guild roster: right-click the name, then set the rank to Alt."] = "Pasa a Alt desde la lista de la hermandad: clic derecho en el nombre y elige el rango Alt.",
  -- Crafting UI polish (20 Nov 2026)
  ["Fav"] = "Fav",
  ["Refine the search for more."] = "Afina la b\195\186squeda para ver m\195\161s.",
  ["^"] = "^",
  ["v"] = "v",
  ["Favourite"] = "Favorito",
  ["Pick a recipe on the left, or type what you need above. Favourite keeps it at the top of the list."] = "Elige una receta a la izquierda o escribe arriba lo que necesitas. Favorito la mantiene arriba en la lista.",
  ["Dungeon tracking on this client:"] = "Seguimiento de mazmorras en este cliente:",
  ["now:"] = "ahora:",
  ["Joins, leaves and rank changes in your chat, and a list of the recent ones."] = "Entradas, salidas y cambios de rango en tu chat y una lista de los m\195\161s recientes.",
  ["/guilded probe maps - write the game's map ids, names and rectangles to the saved variables for diagnostics; /guilded probe comm [auto] - test addon messages on a temporary channel and by whisper; /guilded probe auctions - check read-only what this client offers for auction achievements; /guilded probe guids - print the player, party and roster GUIDs the client gives (developer probe)"] = "/guilded probe maps - escribe los identificadores, nombres y rect\195\161ngulos de los mapas del juego en los datos guardados para diagn\195\179stico; /guilded probe comm [auto] - prueba mensajes de addon en un canal temporal y por susurro; /guilded probe auctions - comprueba sin modificar nada qu\195\169 ofrece este cliente para los logros de subastas; /guilded probe guids - muestra los GUID del jugador, grupo y hermandad que da el cliente (sonda de desarrollo)",
  ["/guilded calendar check | sync | list | create [n]"] = "/guilded calendar check | sync | list | create [n]",
  ["/guilded dungeon status | results | start | complete | abandon | check | carry on|off"] = "/guilded dungeon status | results | start | complete | abandon | check | carry on|off",
  ["/guilded dungeons - open the dungeons window"] = "/guilded dungeons - abrir la ventana de mazmorras",
  ["/guilded dungeon status | results | start | complete | abandon | check - dungeon runs"] = "/guilded dungeon status | results | start | complete | abandon | check - partidas de mazmorra",
  ["/guilded carry ask on | off"] = "/guilded carry ask on | off",
  ["/guilded carry guild on | off"] = "/guilded carry guild on | off",
  ["/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - records carried for and by players near you"] = "/guilded carry [status | on | off | ask on | ask off | guild on | guild off] - registros llevados para y por jugadores cercanos",
  ["/guilded ready [ask||post||settings||require <check> on||off] - who in your group is ready (officers and group leaders; it runs by itself on every ready check; ask = every addon re-checks, post = tell the group)"] = "/guilded ready [ask||post||settings||require <control> on||off] - qui\195\169n de tu grupo est\195\161 listo (oficiales y l\195\173deres; se ejecuta en cada comprobaci\195\179n; ask = cada addon vuelve a comprobar, post = avisar al grupo)",
  ["/guilded score [player||top [bracket]] - dungeon scores from the runs Guilded recorded"] = "/guilded score [jugador||top [tramo]] - puntuaciones de mazmorra seg\195\186n las partidas registradas",
  ["Here: %s (id %s, %s, difficulty %s). Final boss from journal: %s"] = "Aqu\195\173: %s (id %s, %s, dificultad %s). Jefe final seg\195\186n el diario: %s",
  ["not available (use Complete)"] = "no disponible (usa Completar)",
  ["/gdg cards reset - put the result and duel cards back where they start"] = "/gdg cards reset - devolver las tarjetas de resultado y duelo a su sitio inicial",
  ["/guilded cards reset - put the result and duel cards back where they start"] = "/guilded cards reset - devolver las tarjetas de resultado y duelo a su sitio inicial",
  -- Guilded Duels (standalone duel addon).
  ["Guilded is installed, so it records your duels: use /guilded duels. Guilded Duels stays quiet."] = "Guilded est\195\161 instalado y registra tus duelos: usa /guilded duels. Guilded Duels permanece en silencio.",
  ["Saved duels: %d with guildmates, %d with other players."] = "Duelos guardados: %d con compa\195\177eros de hermandad, %d con otros jugadores.",
  ["Your companion runs on this PC: it sends your duels to the duel ladders after each /reload or logout."] = "Tu companion funciona en este PC: env\195\173a tus duelos a las clasificaciones tras cada /reload o desconexi\195\179n.",
  ["No companion on this PC: a guild duel counts when your opponent's companion sends it, and your other duels go to a nearby player's companion. /gduels companion shows how to get one."] = "No hay companion en este PC: un duelo de hermandad cuenta cuando el companion de tu rival lo env\195\173a, y tus otros duelos pasan al companion de un jugador cercano. /gduels companion explica c\195\179mo conseguir uno.",
  ["Duels waiting for a companion: %d (%d handed to a nearby player, waiting for the bot)."] = "Duelos esperando un companion: %d (%d entregados a un jugador cercano, esperando al bot).",
  ["Commands: /gduels (window) | me | top | YYYY-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto"] = "Comandos: /gduels (ventana) | me | top | AAAA-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto",
  ["This is a trial or veteran account: WoW does not let it send addon messages, so Guilded cannot sync with your guildmates from it."] = "Esta es una cuenta de prueba o veterana: WoW no le permite enviar mensajes de addon, as\195\173 que Guilded no puede sincronizar con tu hermandad desde ella.",
  -- (5 Dec 2026) The companion guide of the standalone addons.
  ["A Guilded companion has synced from this PC before. If it stopped, start it again (or install it again):"] = "Un companion de Guilded ya sincroniz\195\179 desde este PC. Si se detuvo, in\195\173cialo de nuevo (o vuelve a instalarlo):",
  ["Microsoft Store (recommended)"] = "Microsoft Store (recomendado)",
  ["Or download it from the website"] = "O desc\195\161rgalo desde el sitio web",
  ["Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion."] = "Tus mazmorras pueden contar en las clasificaciones de Guilded con el Guild Sync Companion gratuito (Windows): escribe /gdungeons companion.",
  ["Your duels can count on the Guilded duel ladders with the free Guild Sync Companion (Windows): type /gduels companion."] = "Tus duelos pueden contar en las clasificaciones de duelos de Guilded con el Guild Sync Companion gratuito (Windows): escribe /gduels companion.",
  ["How to get the free Guild Sync Companion, which sends your runs to the Guilded leaderboards."] = "C\195\179mo conseguir el Guild Sync Companion gratuito, que env\195\173a tus mazmorras a las clasificaciones de Guilded.",
  ["Find the item: type its name, shift-click it, or open a profession on the left."] = "Busca el objeto: escribe su nombre, haz May\195\186s-clic en \195\169l o abre una profesi\195\179n a la izquierda.",
  ["Pick it, set how many, and press Request. Click a crafter to ask that one."] = "El\195\173gelo, indica cu\195\161ntos y pulsa Pedir. Haz clic en un artesano para ped\195\173rselo a \195\169l.",
  ["A crafter claims it and makes it. You get a Discord message when it is done."] = "Un artesano lo acepta y lo fabrica. Recibes un mensaje de Discord cuando est\195\161 listo.",
  ["Jan"] = "ene",
  ["Feb"] = "feb",
  ["Mar"] = "mar",
  ["Apr"] = "abr",
  ["May"] = "may",
  ["Jun"] = "jun",
  ["Jul"] = "jul",
  ["Aug"] = "ago",
  ["Sep"] = "sep",
  ["Oct"] = "oct",
  ["Nov"] = "nov",
  ["Dec"] = "dic",
  -- 16 Dec 2026: streamer mode (Modules/StreamerMode.lua).
  -- 31 Dec 2026: the version check (Modules/AddonCheck.lua).
  ["Version"] = "Versi\195\179n",
  -- 31 Dec 2026: the fair bench (Modules/FairBench.lua).
  -- 26 Dec 2026: the Hardcore page (Modules/Graveyard.lua).
  ["On a Hardcore character, its death and time alive go to your guild: the graveyard and longest-alive board in this window, and a death card in the guild's Discord."] = "Con un personaje Hardcore, su muerte y su tiempo con vida llegan a tu hermandad: el cementerio y la clasificaci\195\179n de supervivientes en esta ventana, y una tarjeta de muerte en el Discord de la hermandad.",
}
-- END ES

local TABLES = { fr = FR, de = DE, es = ES }
local CLIENT_LANGUAGES = { frFR = "fr", deDE = "de", esES = "es", esMX = "es" }

local function language()
  local settings = ns.getSettings and ns.getSettings()
  local chosen = settings and settings.language
  if chosen == "en" or TABLES[chosen] then return chosen end
  return GetLocale and CLIENT_LANGUAGES[GetLocale()] or "en"
end
ns.language = language

-- ns.L("English text") -> text in the player's language (English if no
-- translation exists).
function ns.L(text)
  local translations = TABLES[language()]
  return translations and translations[text] or text
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["lang"] = function(args)
  local settings = ns.getSettings and ns.getSettings()
  if not settings then return end
  local choice = string.lower(args[1] or "")
  if choice == "fr" or choice == "french" or choice == "francais" then
    settings.language = "fr"
    ns.message(ns.L("Language: French. /reload to update the window."))
  elseif choice == "en" or choice == "english" or choice == "anglais" then
    settings.language = "en"
    ns.message(ns.L("Language: English. /reload to update the window."))
  elseif choice == "de" or choice == "deutsch" or choice == "german" then
    settings.language = "de"
    ns.message(ns.L("Language: German. /reload to update the window."))
  elseif choice == "es" or choice == "espanol" or choice == "spanish" then
    settings.language = "es"
    ns.message(ns.L("Language: Spanish. /reload to update the window."))
  elseif choice == "auto" then
    settings.language = nil
    ns.message(ns.L("Language follows your game client. /reload to update the window."))
  else
    ns.message("/guilded lang en | fr | de | es | auto   (" .. (ns.L and ns.L("now:") or "now:") .. " " .. language() .. ")")
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded lang en||fr||de||es||auto - language / langue / Sprache / idioma")

-- Dungeon competition. French accents are written as escape sequences (the validator rejects non-ASCII).
FR["the achievement probe finished its job."] = "la sonde des succ\195\168s a termin\195\169 son travail."
-- 9.3 settings page: tabs, groups and descriptions (Modules/SettingsPage.lua).
FR["A /ginvite line when someone whispers a phrase."] = "Une ligne /ginvite quand quelqu'un chuchote une phrase."
FR["A dungeon score per player from recorded runs, on tooltips."] = "Un score de donjon par joueur, calcul\195\169 sur les donjons enregistr\195\169s, dans les infobulles."
FR["BiS / upgrade / off-spec answers for loot council guilds."] = "R\195\169ponses BiS / am\195\169lioration / hors-sp\195\169 pour les guildes \195\160 conseil de butin."
FR["Companion"] = "Compagnon"
FR["Copy this guild's saved data as one code."] = "Copie les donn\195\169es enregistr\195\169es de cette guilde en un seul code."
FR["Duel results between guildmates and a leaderboard."] = "R\195\169sultats des duels entre membres de la guilde et classement."
FR["Dungeon run tracking and points."] = "Suivi des donjons et points."
FR["Fake raid and dungeon runs for officers."] = "Faux raids et faux donjons pour les officiers."
FR["Gives a loud alert when a guildmate in your zone calls for help; off means only a chat line."] = "D\195\169clenche une alerte sonore quand un membre de ta zone appelle \195\160 l'aide ; d\195\169sactiv\195\169, seule une ligne de discussion appara\195\174t."
FR["Guild calendar check."] = "V\195\169rification du calendrier de guilde."
FR["Guilded's own lines in a separate chat tab."] = "Les lignes de Guilded dans un onglet de discussion \195\160 part."
FR["Guildmates on your world map and minimap."] = "Les membres de la guilde sur ta carte du monde et ta minicarte."
FR["In-game GP bids on loot."] = "Offres de GP en jeu pour le butin."
FR["Item level and missing enchants of group members from outside the guild."] = "Niveau d'objet et enchantements manquants des membres du groupe ext\195\169rieurs \195\160 la guilde."
FR["Joins, leaves, promotions and removals, kept longer than the game keeps them."] = "Arriv\195\169es, d\195\169parts, promotions et renvois, conserv\195\169s plus longtemps que dans le jeu."
FR["Level, first dungeon clear, honorable kills and duel wins in guild chat, if you turn them on."] = "Niveau, premi\195\168re victoire en donjon, victoires honorables et duels dans le chat de guilde, si tu les actives."
FR["Loud alert for calls in my zone"] = "Alerte sonore pour les appels dans ma zone"
FR["Officers' prospect list."] = "Liste des recrues potentielles des officiers."
FR["Open-world kills, deaths, defends and calls for help; kills and deaths are shown by zone and position on the public pages of guilds that publish."] = "Victoires, morts, d\195\169fenses et appels \195\160 l'aide en monde ouvert ; les \195\169liminations et les morts sont affich\195\169es par zone et par position sur les pages publiques des guildes qui publient."
FR["Opt-in availability and local activity observations."] = "Disponibilit\195\169 sur inscription et observations d'activit\195\169 locales."
FR["Provisional own-character postmatch capture (always on where supported)."] = "Capture provisoire de ton propre personnage apr\195\168s le match (toujours active quand le jeu le permet)."
FR["Reserve items for a raid, see who reserved what."] = "R\195\169serve des objets pour un raid et vois qui a r\195\169serv\195\169 quoi."
FR["Sign up for guild raids in game, with role and class counts."] = "Inscris-toi aux raids de guilde en jeu, avec le d\195\169compte des r\195\180les et des classes."
FR["Softres.it lists and That's My BiS priorities."] = "Listes softres.it et priorit\195\169s That's My BiS."
FR["The main's name next to an alt in guild and officer chat."] = "Le nom du principal \195\160 c\195\180t\195\169 d'un reroll dans le chat de guilde et d'officiers."
FR["What changed since your last login."] = "Ce qui a chang\195\169 depuis ta derni\195\168re connexion."
FR["What the guild bank held when it was last opened."] = "Ce que contenait la banque de guilde \195\160 sa derni\195\168re ouverture."
FR["Who can craft what, profession cooldowns."] = "Qui peut fabriquer quoi, et les d\195\169lais de r\195\169cup\195\169ration des m\195\169tiers."
FR["Who is missing a flask or food."] = "Qui n'a pas de flacon ou de nourriture."
FR["Who wants an item and what it costs, on item tooltips."] = "Qui veut un objet et combien il co\195\187te, dans les infobulles."
-- 9.3 settings page: tabs, groups and descriptions (Modules/SettingsPage.lua).
FR["All settings"] = "Tous les r\195\169glages"
-- 9.3 world PvP deaths (Modules/WorldPvP.lua).
-- 9.3 UI polish (Modules/LayerInvite.lua).
-- 9.3 UI polish (Modules/RunResults.lua).
FR["The result and duel cards are back in their usual place."] = "Les cartes de r\195\169sultat et de duel sont revenues \195\160 leur place habituelle."
-- 9.3 UI polish (Modules/RunResults.lua).
-- 9.3.1 UI polish.
FR["Guilded opens the dungeons window after combat. Try again when the fight is over."] = "Guilded ouvre la fen\195\170tre des donjons apr\195\168s le combat. R\195\169essaie quand le combat est termin\195\169."
FR["The dungeons window is turned off. /guilded modules on dungeon turns it on."] = "La fen\195\170tre des donjons est d\195\169sactiv\195\169e. /guilded modules on dungeon la r\195\169active."
FR["The dungeons window is not available."] = "La fen\195\170tre des donjons n'est pas disponible."
-- 9.3.1 UI polish.
-- 9.3.1 UI polish.
-- 9.3.2 invite replies.
-- 9.3.4 window polish.
FR["%d run"] = "%d course"
FR["Score"] = "Score"
FR["Level"] = "Niveau"
-- 9.3.4 window polish.
FR["Unranked - no points"] = "Non class\195\169 - aucun point"
-- 9.3.4 window polish.
-- 9.3.4 window polish.
FR["A Save button and reminder so the companion uploads sooner."] = "Un bouton Enregistrer et un rappel pour que le compagnon envoie plus vite."
FR["Digest on"] = "R\195\169sum\195\169 oui"
FR["Digest off"] = "R\195\169sum\195\169 non"
FR["Names on"] = "Noms oui"
FR["Names off"] = "Noms non"
FR["GRM archive import"] = "Import d'archive GRM"
FR["Opens Roster admin, where a GRM archive is previewed and imported."] = "Ouvre l\226\128\153administration du roster, o\195\185 une archive GRM est pr\195\169visualis\195\169e et import\195\169e."
FR["/guilded map - the guild map"] = "/guilded map - la carte de la guilde"
FR["Help guildmates change layer?"] = "Aider les guildmates \195\160 changer de couche ?"
FR["Type what you need above. Results show who can craft it; Request asks the guild."] = "Tape l'objet voulu ci-dessus. Les r\195\169sultats montrent qui peut le fabriquer ; Demander s'adresse \195\160 la guilde."
FR["Fewer options"] = "Moins d'options"
FR["Ask: %s"] = "Demander \195\160 : %s"
FR["Ask: anyone"] = "Demander \195\160 : n'importe qui"
FR["200 at target. Best run per dungeon. Hover for boss records."] = "200 \195\160 la cible. Meilleur essai par donjon. Survole pour les boss."
FR["Competitive boss records"] = "Records de boss comp\195\169titifs"
FR["No eligible timed boss kills recorded."] = "Aucun boss admissible chronom\195\169tr\195\169."
FR["Unranked"] = "Non class\195\169"
FR["Level range not configured"] = "Niveaux non configur\195\169s"
FR["Different difficulty"] = "Difficult\195\169 diff\195\169rente"
FR["Party levels unknown"] = "Niveaux du groupe inconnus"
FR["Overlevel carry"] = "Aide d'un joueur de trop haut niveau"
FR["Below level range"] = "Niveau trop bas"
FR["Target not calibrated"] = "Cible non calibr\195\169e"

FR["Dungeon route unknown"] = "Aile du donjon inconnue"
FR["Required encounter evidence missing"] = "Preuves de boss requises manquantes"
FR["Participation-only route"] = "Parcours de participation seulement"
FR["Level 60: best 8 distinct routes. Maximum 3200. Verified route evidence required."] = "Niveau 60 : 8 meilleurs parcours. Maximum 3200. Preuves de parcours requises."
FR["Provisional targets, fixed for this season. Hover for boss records."] = "Cibles provisoires fixes pour la saison. Survole pour les boss."

-- Addon-only guilds and separate party games.

FR["Beta: best 8 distinct routes. Level 30. Maximum 3200. Provisional targets."] = "B\195\170ta : 8 meilleurs parcours. Niveau 30. Maximum 3200. Cibles provisoires."
FR["Not counted in best 8"] = "Hors des 8 meilleurs"
FR["Not counted in best %d"] = "Hors des %d meilleurs"
FR["Level %d"] = "Niveau %d"
FR["Levels %d-%d"] = "Niveaux %d-%d"
FR["%s: best %d distinct routes. Verified route evidence required."] = "%s : %d meilleurs parcours. Preuves de parcours requises."
FR["%s: best %d distinct routes. * = provisional target; shared and locked for the season."] = "%s : %d meilleurs parcours. * = cible provisoire; commune et fixe pour la saison."
FR["%s: best %d distinct routes. * = provisional target."] = "%s : %d meilleurs parcours. * = cible provisoire."
FR["No scores yet."] = "Aucun score."
FR["Bracket"] = "Tranche"
FR["Group above the level range: -%d%%"] = "Groupe au-dessus de la plage de niveaux : -%d%%"

-- Sidebar sections, bidding status and backup (6.3: these showed in English in French clients).
FR["Overview"] = "Vue d'ensemble"
FR["Fun and runs"] = "Jeux et donjons"
FR["Guild"] = "Guilde"

-- 6.3: data freshness on Home and the loot system when each core decides.
FR["today %s"] = "aujourd'hui %s"
FR["yesterday %s"] = "hier %s"
FR["Season: %s"] = "Saison : %s"
FR[", shared by %s"] = ", partag\195\169 par %s"
FR["Updated %s%s."] = "Mis \195\160 jour %s%s."

-- 6.3: ledger sync partners.

-- 6.6: spreadsheet copy (/guilded sheet) and the support link.
FR["Last season"] = "Saison pass\195\169e"

-- 7.3: Raid page notes, templates and the attendance report (/guilded raids report).
FR["Overall"] = "Global"
FR["Past season: recorded results only."] = "Saison pass\195\169e : r\195\169sultats enregistr\195\169s seulement."
FR["TANK"] = "Tank"
FR["HEALER"] = "Heal"
FR["DAMAGER"] = "DPS"
FR["Best next improvement"] = "Meilleure prochaine am\195\169lioration"
FR["Hover for the scenario."] = "Survole pour le sc\195\169nario."
FR["Any ranked clear"] = "Tout essai class\195\169"
FR["Sync your companion for improvement scenarios and role details."] = "Synchronise le compagnon pour les sc\195\169narios et les r\195\180les."
FR["Overlevel: this route cannot add ranked points."] = "Niveau trop \195\169lev\195\169 : aucun point class\195\169 sur ce parcours."
FR["Scenario at level %d (party maximum)."] = "Sc\195\169nario au niveau %d (maximum du groupe)."
FR["Requires the route's minimum level."] = "N\195\169cessite le niveau minimum du parcours."
FR["%s: +%d points (season %d)."] = "%s : +%d points (saison %d)."
FR["Replaces: "] = "Remplace : "
FR["No further seasonal gain on this route."] = "Aucun gain de saison suppl\195\169mentaire sur ce parcours."
FR["Scenario only: final-boss evidence and 80% presence required. No confirmation yet."] = "Sc\195\169nario seulement : preuve du boss final et pr\195\169sence de 80 % requises. Aucune confirmation."
FR["Role scores are separate; unknown roles are not assigned."] = "Scores par r\195\180le s\195\169par\195\169s; r\195\180les inconnus non attribu\195\169s."
-- 7.5.0: launch-week officer tools (guild log, recruiting, guild bank, pug check, imports, speed recorder).
FR["Joins, leaves and rank changes in your chat, and a list of the recent ones."] = "Arriv\195\169es, d\195\169parts et changements de rang dans ton clavardage, et une liste des plus r\195\169cents."
FR["Dungeon tracking on this client:"] = "Suivi des donjons sur ce client :"
FR["now:"] = "maintenant :"
-- Exit result card. Estimates are local public-rule previews, never upload receipts.
FR["Companion receipt recorded. Check the website or guild Season for validation and visibility."] = "Re\195\167u du compagnon enregistr\195\169. Consulte le site ou la saison de guilde pour la validation et la visibilit\195\169."
FR["Saved in game. Type /reload or log out, then let your paired companion sync. Upload and public listing are not confirmed here."] = "Enregistr\195\169 en jeu. Tape /reload ou d\195\169connecte-toi, puis laisse le compagnon associ\195\169 synchroniser. L'envoi et la publication ne sont pas confirm\195\169s ici."
FR["Guilded recovered %d dungeon run(s) whose final boss was killed; they upload with your next sync."] = "Guilded a r\195\169cup\195\169r\195\169 %d donjon(s) dont le dernier boss a \195\169t\195\169 tu\195\169 ; ils sont envoy\195\169s \195\160 ta prochaine synchronisation."
FR["Guilded recovered %d dungeon run(s) whose final boss was killed; they are offered to your group and guild."] = "Guilded a r\195\169cup\195\169r\195\169 %d donjon(s) dont le dernier boss a \195\169t\195\169 tu\195\169 ; ils sont propos\195\169s \195\160 ton groupe et \195\160 ta guilde."
FR["Sent to a group member's companion, not confirmed yet."] = "Envoy\195\169 au compagnon d'un membre du groupe, pas encore confirm\195\169."
FR["Run not completed"] = "Donjon non termin\195\169"
FR["The last boss kill was not recorded: this run cannot be rated."] = "La mort du dernier boss n'a pas \195\169t\195\169 enregistr\195\169e : cette course ne peut pas \195\170tre cot\195\169e."
FR["No public target for this route"] = "Aucune cible publique pour ce parcours"
FR["Different difficulty from the public rules"] = "Difficult\195\169 diff\195\169rente des r\195\168gles publiques"
FR["Party levels missing"] = "Niveaux du groupe manquants"
FR["Party levels outside the public range"] = "Niveaux du groupe hors de la plage publique"
FR["Target %s / time %s\nTime rating %d (50-400) / level penalty %d%%\nProvisional public estimate; guild rules may differ."] = "Cible %s / temps %s\nCote de temps %d (50-400) / p\195\169nalit\195\169 de niveau %d%%\nEstimation publique provisoire ; r\195\168gles de guilde variables."
FR["Target %s / time %s\nTime rating %d (50-400) / bosses %s / level penalty %d%%\nEstimate with this season's rules; the Discord receipt is final."] = "Cible %s / temps %s\nCote de temps %d (50-400) / boss %s / p\195\169nalit\195\169 de niveau %d%%\nEstimation selon les r\195\168gles de la saison ; le re\195\167u Discord fait foi."
FR["Party too small"] = "Groupe trop petit"
FR["Waits for an officer's review: much faster than the target"] = "Attend la v\195\169rification d'un officier : bien plus rapide que la cible"
FR["Estimated public score / recorded duration"] = "Score public estim\195\169 / dur\195\169e enregistr\195\169e"
FR["Unrated"] = "Non cot\195\169"
FR["Less detail"] = "Moins de d\195\169tails"
FR["Details"] = "D\195\169tails"
FR["In time"] = "Dans le temps imparti"
FR["Overtime"] = "Hors d\195\169lai"
FR["Affixes"] = "Affixes"
FR["Practice run"] = "Entra\195\174nement"
FR["Keystone level / official timer"] = "Niveau de cl\195\169 / chrono officiel"
FR["Only WoW Forever runs are scored"] = "Seules les parties WoW Forever sont not\195\169es"
FR["Reopen: /gdg results"] = "Rouvrir : /gdg results"
FR["Reopen: /guilded dungeon results"] = "Rouvrir : /guilded dungeon results"

-- Local availability and observation controls.
FR["Free"] = "Disponible"
FR["Busy"] = "Occup\195\169"
FR["Away"] = "Absent"
FR["Mon"] = "Lun"
FR["Tue"] = "Mar"
FR["Wed"] = "Mer"
FR["Thu"] = "Jeu"
FR["Fri"] = "Ven"
FR["Sat"] = "Sam"
FR["Sun"] = "Dim"
FR["ANY"] = "TOUS"
FR["DPS"] = "DPS"

-- Local review: client shortcuts and availability filters.
FR["Blizzard group finder"] = "Recherche de groupe Blizzard"

-- Local review: roster operations, GRM archive and edition buff coverage.
FR["Preview actions"] = "Aper\195\167u des actions"
FR["Confirm plan"] = "Confirmer le plan"
FR["Apply next action"] = "Appliquer la suivante"
FR["View plan / status"] = "Voir le plan / \195\169tat"
FR["Cancel plan"] = "Annuler le plan"
FR["Recovery preview"] = "Aper\195\167u du r\195\169tablissement"
FR["Local audit"] = "Journal local"
FR["Preview GRM"] = "Aper\195\167u GRM"
FR["Import GRM"] = "Importer GRM"
FR["Undo GRM import"] = "Annuler l\226\128\153import GRM"
FR["Export GRM archive"] = "Exporter l\226\128\153archive GRM"
FR["Search GRM history"] = "Chercher dans GRM"
FR["Confirmation phrase / history search"] = "Phrase de confirmation / recherche"
FR["Nothing runs automatically. Refresh the roster before a bulk preview."] = "Rien ne s\226\128\153ex\195\169cute automatiquement. Actualise les membres avant l\226\128\153aper\195\167u."
FR["Paste tab-separated actions or a converted GGRM1 archive. Preview before confirming."] = "Colle des actions s\195\169par\195\169es par tabulations ou une archive GGRM1 convertie. V\195\169rifie avant de confirmer."
FR["Bulk format: character [TAB] action [TAB] value. Actions: public, officer, promote, demote, kick."] = "Format : character [TAB] action [TAB] value. Actions : public, officer, promote, demote, kick."
FR["Exact character names; one row per character. Notes: 31 bytes. Empty value for rank/removal."] = "Noms exacts; une ligne par personnage. Notes : 31 octets. Valeur vide pour les rangs/exclusions."
FR["GRM confirmation: IMPORT. Recovery: UNDO IMPORT. Archives stay on this character; no guild notes are changed."] = "Confirmation GRM : IMPORT. Annulation : UNDO IMPORT. Archives locales \195\160 ce personnage; aucune note de guilde modifi\195\169e."
FR["Observed / not observed / unknown; potential class providers. This is not a required-buff checklist."] = "Observ\195\169 / non observ\195\169 / inconnu; classes sources potentielles. Ces effets ne sont pas tous obligatoires."
FR["Talents, level, chosen blessings and party range affect coverage. Hidden or offline auras remain unknown."] = "Talents, niveau, b\195\169n\195\169dictions et port\195\169e du groupe modifient la couverture. Effets masqu\195\169s ou hors ligne : inconnus."
FR["Potential providers"] = "Sources potentielles"


-- Reviewed authored UI strings shared by all four supported addon languages.
FR["Removed the in-game event %s: its raid was cancelled on Discord."] = "\195\137v\195\169nement en jeu %s supprim\195\169 : son raid a \195\169t\195\169 annul\195\169 sur Discord."
FR["-"] = "-"
FR["+"] = "+"
FR["Unknown"] = "Inconnu"
FR["Guilded"] = "Guilded"
FR["RUN COMPLETE"] = "DONJON TERMIN\195\137"
FR["Season"] = "Saison"
FR["COMPLETED"] = "TERMIN\195\137"
FR["Completed"] = "Termin\195\169"
FR["Abandoned"] = "Abandonn\195\169"
FR["Test tools (fake players; saved tests can sync to Discord)"] = "Tests (faux joueurs; donn\195\169es synchronisables vers Discord)"

-- Milestone announcements and guild duels (8.4.5). Accents as byte escapes (the validator rejects non-ASCII).
FR["Milestones: level 10, 20..."] = "Jalons : niveaux 10, 20..."
FR["Milestones: first dungeon clears"] = "Jalons : premiers donjons termin\195\169s"
FR["Milestones: honorable kills"] = "Jalons : mises \195\160 mort honorables"
FR["Milestones: duel wins"] = "Jalons : duels gagn\195\169s"
FR["Milestones: profession skill"] = "Jalons : comp\195\169tence de m\195\169tier"
FR["Player"] = "Joueur"
FR["Wins"] = "Victoires"
FR["Losses"] = "D\195\169faites"
FR["Win rate"] = "Taux de victoire"
FR["Duels: %d wins, %d losses (%d%%), streak %s."] = "Duels : %d victoires, %d d\195\169faites (%d%%), s\195\169rie %s."
FR["%d:%02d"] = "%dh%02d"
FR["Sunday"] = "dimanche"
FR["Monday"] = "lundi"
FR["Tuesday"] = "mardi"
FR["Wednesday"] = "mercredi"
FR["Thursday"] = "jeudi"
FR["Friday"] = "vendredi"
FR["Saturday"] = "samedi"
FR["You are not in a guild."] = "Tu n'es pas dans une guilde."
FR["This game client cannot change the guild message from an addon, so nothing is written."] = "Ce client de jeu ne permet pas \195\160 un addon de changer le message de guilde : rien n'est \195\169crit."
FR["On. Another officer's game writes the message (the lowest name online)."] = "Activ\195\169. Le jeu d'un autre officier \195\169crit le message (le nom le plus bas en ligne)."
FR["On. Waiting until you leave combat."] = "Activ\195\169. En attente de la fin du combat."
FR["On. The guild message was just updated."] = "Activ\195\169. Le message de guilde vient d'\195\170tre mis \195\160 jour."
FR["on"] = "activ\195\169"
FR["off"] = "d\195\169sactiv\195\169"
FR["Automatic guild message"] = "Message de guilde automatique"
FR["Keeps the in-game guild message of the day current from an officer's game. Off by default; a manual edit pauses it."] = "Garde le message du jour de la guilde \195\160 jour depuis le jeu d'un officier. D\195\169sactiv\195\169 par d\195\169faut ; une modification manuelle le met en pause."
FR["Save"] = "Enregistrer"
FR["Guild message"] = "Message de guilde"
FR["milestones in guild chat"] = "jalons dans le chat de guilde"
FR["Say your milestones (levels, first dungeon clears, honorable kills, duel wins) once in guild chat so guildmates can cheer. On by default; untick to turn them off."] = "Annonce tes jalons (niveaux, premiers donjons, victoires honorables, duels gagn\195\169s) une fois dans le chat de guilde pour que tes camarades te f\195\169licitent. Activ\195\169 par d\195\169faut ; d\195\169coche pour le d\195\169sactiver."
FR["Guild-wide: turned off (click to allow)"] = "Guilde : d\195\169sactiv\195\169 (cliquer pour autoriser)"
FR["Guild-wide: allowed (click to turn off for all)"] = "Guilde : autoris\195\169 (cliquer pour d\195\169sactiver pour tous)"
FR["Say your milestones in guild chat (on by default)."] = "Annoncer tes jalons dans le chat de guilde (activ\195\169 par d\195\169faut)."
FR["Guild message ready: click the Update guild message button (%s)."] = "Message de guilde pr\195\169t : clique sur le bouton Mettre \195\160 jour le message de guilde (%s)."
FR["A new guild message is ready. Click the Update guild message button (the game only allows it from a click)."] = "Un nouveau message de guilde est pr\195\169t. Clique sur le bouton Mettre \195\160 jour le message de guilde (le jeu ne l'autorise que par un clic)."
FR["Prepares the guild message of the day from an officer's game: one click on a button updates it (the game does not allow it automatically). Off by default; a manual edit pauses it."] = "Pr\195\169pare le message du jour de la guilde depuis le jeu d'un officier : un clic sur un bouton le met \195\160 jour (le jeu ne l'autorise pas automatiquement). D\195\169sactiv\195\169 par d\195\169faut ; une modification manuelle le met en pause."
FR["A new guild message is ready. Click the Update guild message button, then press Enter in the chat box."] = "Un nouveau message de guilde est pr\195\169t. Clique sur le bouton Mettre \195\160 jour le message de guilde, puis appuie sur Entr\195\169e dans la zone de discussion."
FR["Ready: press Enter in the chat box to apply the guild message."] = "Pr\195\169t : appuie sur Entr\195\169e dans la zone de discussion pour appliquer le message de guilde."
FR["This game client cannot prepare the guild message command (/gmotd), so nothing is offered."] = "Ce client de jeu ne peut pas pr\195\169parer la commande du message de guilde (/gmotd) : rien n'est propos\195\169."
FR["Guild message ready: click the Update guild message button, then press Enter (%s)."] = "Message de guilde pr\195\169t : clique sur le bouton Mettre \195\160 jour le message de guilde, puis appuie sur Entr\195\169e (%s)."
FR["Prepares the guild message of the day: a click on a button opens the chat box with the game's /gmotd command, and you press Enter (the game does not let addons set it). Off by default; a manual edit pauses it."] = "Pr\195\169pare le message du jour de la guilde : un clic sur un bouton ouvre la zone de discussion avec la commande /gmotd du jeu, et tu appuies sur Entr\195\169e (le jeu ne permet pas aux addons de le d\195\169finir). D\195\169sactiv\195\169 par d\195\169faut ; une modification manuelle le met en pause."
FR["Share EP/GP history with guildmates"] = "Partager l'historique EP/GP avec la guilde"
-- 8.5 track C: professions on the roster and the promotion panel.
FR["Invite"] = "Inviter"
FR["%d waiting for a guild invite."] = "%d en attente d'une invitation de guilde."
FR["Copy %s for the highlighted row (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Copie %s pour la ligne surlign\195\169e (Ctrl+C), colle-le dans ta zone de discussion (Ctrl+V) et appuie sur Entr\195\169e."
FR["Copy %s (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."] = "Copie %s (Ctrl+C), colle-le dans ta zone de discussion (Ctrl+V) et appuie sur Entr\195\169e."
FR["Copy with Ctrl+C, then paste in chat"] = "Copie avec Ctrl+C, puis colle dans le chat"
FR["Type %s to invite them."] = "Tape %s pour l'inviter."
FR["The game would not send the invite. Invite them by hand."] = "Le jeu n'a pas envoy\195\169 l'invitation. Invite le joueur \195\160 la main."
-- 9.1 officer notes, promotions and greeting (Modules/OfficerNotes.lua).
FR["Press %s to promote %s (one key press each)."] = "Appuie sur %s pour promouvoir %s (une touche par membre)."

-- 9.1 guild bank requests and low stock (Modules/GuildBank.lua).
-- Guild overview page (ROADMAP item 17, Modules/GuildOverview.lua).
-- Dungeon season page tabs and More menu (Modules/DungeonScorePanel.lua).
FR["My season"] = "Ma saison"
FR["Runs"] = "Courses"
FR["More"] = "Plus"
FR["Current run"] = "Donjon en cours"
FR["Show role"] = "R\195\180le affich\195\169"
FR["Recording starts and ends by itself in a dungeon. Use these only to fix a run."] = "L'enregistrement d\195\169marre et s'arr\195\170te tout seul en donjon. Utilise ces boutons seulement pour corriger un donjon."
FR["Shows the result card of your last run."] = "Affiche la carte de r\195\169sultat de ton dernier donjon."
FR["Shows the run clock and boss splits on screen while you are in a dungeon."] = "Affiche le chrono et les temps par boss \195\160 l'\195\169cran pendant un donjon."
FR["Card art"] = "Illustration"
FR["Shows the dungeon's painting behind the result card. Turn it off to save a little memory."] = "Affiche la peinture du donjon derri\195\168re la carte de r\195\169sultat. D\195\169sactive-la pour \195\169conomiser un peu de m\195\169moire."
FR["Your season score, the best next improvement and your best run per dungeon."] = "Ton score de saison, la meilleure am\195\169lioration suivante et ton meilleur passage par donjon."
FR["The guild's season ranking, this month or this week."] = "Le classement de saison de la guilde, ce mois-ci ou cette semaine."
FR["The run being recorded now and your recent runs."] = "Le donjon enregistr\195\169 en ce moment et tes donjons r\195\169cents."
FR["Less common options: role, level bracket, older seasons, run corrections."] = "Options moins courantes : r\195\180le, tranche de niveau, anciennes saisons, corrections de donjon."
FR["Your score as tank, healer or damage, or overall."] = "Ton score en tank, heal ou DPS, ou global."
FR["Level bracket. Click to see the next one."] = "Tranche de niveau. Clique pour voir la suivante."
FR["Switch the guild board between this month (the season) and this week."] = "Bascule le tableau de guilde entre ce mois-ci (la saison) et cette semaine."
-- Dungeon stats: detail page, card tooltips and guild board comparison (Modules/DungeonStats.lua).
FR["You: #%d of %d (top %d%%)"] = "Toi : n\194\176%d sur %d (top %d%%)"
FR["Guild best: %s %d"] = "Meilleur de la guilde : %s %d"
FR["Average: %d"] = "Moyenne : %d"
FR["No run of yours saved here yet."] = "Aucun de tes donjons enregistr\195\169 ici pour l'instant."
FR["Your runs"] = "Tes donjons"
FR["completed"] = "termin\195\169s"
FR["Best time"] = "Meilleur temps"
FR["avg"] = "moy."
FR["Deaths per run"] = "Morts par donjon"
FR["Your rank"] = "Ton rang"
FR["Back"] = "Retour"
FR["Average time"] = "Temps moyen"
FR["You and the guild"] = "Toi et la guilde"
FR["Boss splits"] = "Temps par boss"
FR["Gap"] = "\195\137cart"
FR["From runs saved by your addon and shared by guildmates' addons."] = "D'apr\195\168s les donjons enregistr\195\169s par ton addon et partag\195\169s par ceux de la guilde."
FR["Season points"] = "Points de saison"
FR["Ranked best"] = "Meilleur class\195\169"
FR["Completed / runs"] = "Termin\195\169s / donjons"
FR["Your best is #%d of %d guild members (top %d%%)."] = "Ton meilleur temps est n\194\176%d sur %d membres de la guilde (top %d%%)."
FR["%d guild members have a time here. Complete a run to be ranked."] = "%d membres de la guilde ont un temps ici. Termine un donjon pour \195\170tre class\195\169."
FR["No other guild member has a time here yet."] = "Aucun autre membre de la guilde n'a encore de temps ici."
FR["No completed run here yet."] = "Aucun donjon termin\195\169 ici pour l'instant."
FR["You"] = "Toi"
FR["Guild average"] = "Moyenne de la guilde"
FR["Best"] = "Meilleur"
FR["No boss kill times saved for this dungeon yet."] = "Aucun temps de boss enregistr\195\169 pour ce donjon pour l'instant."
FR["Your runs and the guild"] = "Tes donjons et la guilde"
FR["Click for details."] = "Clique pour les d\195\169tails."
FR["%d runs"] = "%d courses"
FR["(#%d of %d, top %d%%)"] = "(n\194\176%d sur %d, top %d%%)"
FR["This character: %d runs, %d completed, %d dungeons. Click a dungeon for details."] = "Ce personnage : %d donjons, %d termin\195\169s, %d donjons diff\195\169rents. Clique sur un donjon pour les d\195\169tails."

-- Client probe (Modules/Probe.lua)
FR["present"] = "pr\195\169sent"
FR["absent"] = "absent"
FR["registers"] = "s'enregistre"
FR["does not register"] = "ne s'enregistre pas"

-- Achievements as milestones (Modules/GameAchievements.lua)

-- Secret achievements (Modules/SecretAchievements.lua)

-- Companion in three steps (9.1: Util.lua companionSteps, Home page, /guilded companion)
FR["Sync with Discord in 3 steps (Windows only):"] = "Synchroniser avec Discord en 3 \195\169tapes (Windows seulement) :"
FR["1) Get it from the Microsoft Store (search \"Guild Sync Companion\"), or copy the download link."] = "1) Prends-le dans le Microsoft Store (cherche \"Guild Sync Companion\") ou copie le lien de t\195\169l\195\169chargement."
FR["2) Run the installer. It finds WoW and your guild's Discord server by itself."] = "2) Lance l'installateur. Il trouve WoW et le serveur Discord de ta guilde tout seul."
FR["3) Keep it open (it starts with Windows). Signing in with Discord is optional."] = "3) Laisse-le ouvert (il d\195\169marre avec Windows). La connexion avec Discord est facultative."
FR["Commands: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto"] = "Commandes : /gdungeons status | results | start | complete | abandon | check | score | companion | lang en||fr||auto"

-- (9.0.10) Profession names: the stored and sent name is the English one; the player sees their own language's.
FR["Alchemy"] = "Alchimie"
FR["Blacksmithing"] = "Forge"
FR["Enchanting"] = "Enchantement"
FR["Engineering"] = "Ing\195\169nierie"
FR["Herbalism"] = "Herboristerie"
FR["Inscription"] = "Calligraphie"
FR["Jewelcrafting"] = "Joaillerie"
FR["Leatherworking"] = "Travail du cuir"
FR["Mining"] = "Minage"
FR["Skinning"] = "D\195\169pe\195\167age"
FR["Tailoring"] = "Couture"
FR["Cooking"] = "Cuisine"
FR["First Aid"] = "Premiers soins"
FR["Fishing"] = "P\195\170che"
FR["Archaeology"] = "Arch\195\169ologie"

-- (9.1.3) Real-client findings on a French client: readiness notes, the dungeon command and mixed versions.
FR["Dungeon data is not loaded yet. Try again in a moment, or /reload."] = "Les donn\195\169es de donjon ne sont pas encore charg\195\169es. R\195\169essaie dans un instant, ou fais /reload."
FR["The dungeon command failed. /guilded diag shows the details."] = "La commande de donjon a \195\169chou\195\169. /guilded diag montre les d\195\169tails."
FR["Guilded Dungeons %s is installed next to Guilded %s. Guilded records your runs; update Guilded Dungeons with the Guilded Companion (or remove it)."] = "Guilded Dungeons %s est install\195\169 \195\160 c\195\180t\195\169 de Guilded %s. Guilded enregistre tes donjons ; mets Guilded Dungeons \195\160 jour avec le Guilded Companion (ou retire-le)."
FR["Open dungeons window"] = "Ouvrir la fen\195\170tre des donjons"
FR["Back to the Guilded window."] = "Retour \195\160 la fen\195\170tre Guilded."
FR["Group finder"] = "Recherche de groupe"
FR["Shows this page in the game's group finder instead."] = "Affiche plut\195\180t cette page dans la recherche de groupe du jeu."

-- Duel leaderboard page and end-of-duel card (9.2.x). Accents as byte escapes (the validator rejects non-ASCII).
FR["+%d points"] = "+%d points"
FR["Duel card: %s. /guilded duels card on | off | test"] = "Carte de duel : %s. /guilded duels card on | off | test"
FR["30 days"] = "30 jours"
FR["All kept"] = "Tout"
FR["Pts"] = "Pts"
FR["You have not duelled %s in this period."] = "Tu n'as pas affront\195\169 %s sur cette p\195\169riode."
FR["Your record: %d wins, %d losses (%d%%), streak %s. Click a player to see your record against them."] = "Ton bilan : victoires %d, d\195\169faites %d (%d%%), s\195\169rie %s. Clique sur un joueur pour voir ton bilan contre lui."

-- Duel card: painted background, stat columns, non-guild duels (9.3)
FR["Points"] = "Points"
FR["total %d"] = "total %d"
-- Officer "To invite" window in three sections (9.3)
-- To invite window: copied vs invited, per-officer marks (9.3)
-- Result card party table (9.3.5)
FR["Lv"] = "Niv"
FR["This run"] = "Cette run"
-- Duel rating (9.3)
-- World PvP places and the map probe
FR["%d dungeon run(s) waiting for the companion (%s for help)."] = "%d donjon(s) en attente du compagnon (%s pour de l'aide)."
-- 9.4 layer auto-invite, direct invite test, Guild invites menu entry (Modules/LayerInvite.lua, Util.lua, Minimap.lua).
FR["Show guildmates' layer requests"] = "Afficher les demandes de couche de la guilde"
FR["A small window when a guildmate on your continent asks to be invited onto another layer."] = "Une petite fen\195\170tre quand un membre de la guilde sur ton continent demande une invitation vers une autre couche."
FR["Invited %s."] = "%s invit\195\169."

-- 9.4 Crafting window: sub-tabs.

-- 9.4 Crafting window: My requests chips.

-- 9.4 Crafting window: Request tab (list, filter, detail pane).
FR["Reagents are shown for recipes you can make. Open your profession window once so Guilded can read them."] = "Les composants s'affichent pour les recettes que tu connais. Ouvre une fois ta fen\195\170tre de m\195\169tier pour que Guilded les lise."
FR["Materials: I bring them"] = "Mat\195\169riaux : je les apporte"
FR["Materials: crafter provides"] = "Mat\195\169riaux : l'artisan les fournit"
FR["Pick a recipe on the left, or type what you need above. The star keeps it in Favourites."] = "Choisis une recette \195\160 gauche, ou tape ce qu'il te faut ci-dessus. L'\195\169toile la garde dans les favoris."
FR["... and %d more. Type a name to narrow."] = "... et %d de plus. Tape un nom pour affiner."

-- 9.4 Crafting window: shopping list.
-- November 2026: /guilded verify retired, links are confirmed by sync.
FR["Promote from the guild roster: right-click the name, then Promote (or set the rank to Member)."] = "Promouvoir depuis la liste de la guilde : clic droit sur le nom, puis Promouvoir (ou rang Membre)."
FR["Copy name"] = "Copier le nom"
FR["Open guild roster"] = "Ouvrir la liste de la guilde"
FR["An alt rank is in the way. Promote from the guild roster."] = "Un rang d'alt bloque le chemin. Promeus depuis la liste de la guilde."
FR["*"] = "*"
-- 9.4 chat lines that were English only (dungeon, raid and window prompts).
FR["The run hasn't started yet (no pull). Use /guilded dungeon start first, or abandon it."] = "Le donjon n'a pas encore commenc\195\169 (aucun pull). Utilise d'abord /guilded dungeon start, ou abandonne-le."
FR["Dungeon run started: %s. Good luck!"] = "Donjon commenc\195\169 : %s. Bonne chance !"
FR["Dungeon run %s: %s%s."] = "Donjon %s : %s%s."
FR[" in %d:%02d"] = " en %d:%02d"
FR["Dungeon detected: %s. The timer starts on the first pull (or /guilded dungeon start)."] = "Donjon d\195\169tect\195\169 : %s. Le chrono d\195\169marre au premier pull (ou avec /guilded dungeon start)."
FR["Guilded recovered a dungeon run (%s) from a guildmate's copy: its final boss was killed; it uploads with your next sync."] = "Guilded a r\195\169cup\195\169r\195\169 un donjon (%s) depuis la copie d'un membre de la guilde : son boss final est mort ; il sera envoy\195\169 \195\160 ta prochaine synchro."
FR["Not in a tracked dungeon run."] = "Tu n'es pas dans un donjon suivi."
FR["Only the group leader or an officer can do that."] = "Seul le chef du groupe ou un officier peut faire \195\167a."
FR["It is large; paste it into a text file, not a chat window."] = "Il est volumineux : colle-le dans un fichier texte, pas dans le chat."
-- Promotion alts (20 Nov 2026)
FR["Move to the Alt rank from the guild roster: right-click the name, then set the rank to Alt."] = "Passe au rang Alt depuis la liste de guilde : clic droit sur le nom, puis choisis le rang Alt."
-- Crafting UI polish (20 Nov 2026)
FR["Fav"] = "Fav"
FR["Refine the search for more."] = "Affine la recherche pour en voir plus."
FR["^"] = "^"
FR["v"] = "v"
FR["Favourite"] = "Favori"
FR["Pick a recipe on the left, or type what you need above. Favourite keeps it at the top of the list."] = "Choisis une recette \195\160 gauche, ou tape ci-dessus ce qu'il te faut. Favori la garde en haut de la liste."
-- Help guildmates, join the caller's layer (20 Nov 2026)

-- Quebec voice (20 Nov 2026, owner request): only the hype and celebration lines members see in French
-- (guild-chat milestone announcements, the duel end card and its chat line, the call-for-help replies and
-- the secret achievement notice). Errors, setup, settings, help and every other text stay formal French.
-- Guild chat is public to the guild, so the sacres are the mild exclamation kind ("tabarnak", "crisse",
-- "caline"): never an insult, never aimed at a member. Set QUEBEC_SWEARING to false for the joual-only
-- twins (same slang, no sacres). Accents as byte escapes (the validator rejects non-ASCII).
do
  local QUEBEC_SWEARING = true
  local function Q(swear, clean) if QUEBEC_SWEARING then return swear end return clean end
  FR["%s reached level %d!"] = Q("C\195\162line, %s a atteint le niveau %d !", "Wow, %s a atteint le niveau %d !")
  FR["%s reached the maximum level (%d)!"] = Q("Tabarnak, %s a atteint le niveau maximum (%d) ! Pas pire pantoute !", "Ben voyons donc, %s a atteint le niveau maximum (%d) ! Pas pire pantoute !")
  FR["%s cleared %s for the first time!"] = Q("Ostie, %s a termin\195\169 %s pour la premi\195\168re fois !", "Ben bravo, %s a termin\195\169 %s pour la premi\195\168re fois !")
  FR["%s scored a first honorable kill!"] = Q("Crisse, %s a fait une premi\195\168re mise \195\160 mort honorable !", "Wow, %s a fait une premi\195\168re mise \195\160 mort honorable !")
  FR["%s reached %d honorable kills!"] = Q("Tabarouette, %s a atteint %d mises \195\160 mort honorables !", "Ben coudonc, %s a atteint %d mises \195\160 mort honorables !")
  FR["%s reached skill %d in %s!"] = Q("C\195\162line, %s a atteint la comp\195\169tence %d en %s !", "Wow, %s a atteint la comp\195\169tence %d en %s !")
  FR["%s reached the gold milestone: %s!"] = Q("Tabarouette, %s a atteint le palier d'or : %s !", "Ben coudonc, %s a atteint le palier d'or : %s !")
  FR["%s reached the auction house milestone: %s!"] = Q("C\195\162line, %s a atteint le palier de l'h\195\180tel des ventes : %s !", "Wow, %s a atteint le palier de l'h\195\180tel des ventes : %s !")
  FR["%s earned the achievement %s!"] = Q("Tabarouette, %s a obtenu le succ\195\168s %s !", "Ben bravo, %s a obtenu le succ\195\168s %s !")
  FR["%s unlocked a secret achievement: %s!"] = Q("Crisse, %s a d\195\169bloqu\195\169 un succ\195\168s secret : %s !", "Wow, %s a d\195\169bloqu\195\169 un succ\195\168s secret : %s !")
  FR["Secret achievement unlocked: %s!"] = Q("Tabarnak, succ\195\168s secret d\195\169bloqu\195\169 : %s !", "Ben voyons, succ\195\168s secret d\195\169bloqu\195\169 : %s !")
  FR["%s won a first duel!"] = Q("C\195\162line, %s a gagn\195\169 un premier duel !", "Wow, %s a gagn\195\169 un premier duel !")
  FR["%s has won %d duels!"] = Q("Tabarnak, %s a gagn\195\169 %d duels ! Qui va l'arr\195\170ter ?", "Ben coudonc, %s a gagn\195\169 %d duels ! Qui va l'arr\195\170ter ?")
  -- The end-of-duel card and the one chat line only the duellist sees ("tu": it speaks to the player).
  FR["VICTORY"] = Q("GAGN\195\137, CRISSE !", "GAGN\195\137 !")
  FR["DEFEAT"] = Q("PERDU, TABARNAK !", "OUCH, PERDU !")
  FR["New best streak!"] = Q("Record, tabarnak !", "Record, ben bon !")
  FR["Rematch? Target %s and choose Duel."] = "Revanche ? Cible %s et choisis Duel."
  FR["the opponent fled"] = Q("l'adversaire a criss\195\169 son camp", "l'adversaire a pris le bord")
  FR["you fled"] = "t'as pris le bord"
  FR["Duel won against %s."] = Q("Tabarnak, duel gagn\195\169 contre %s !", "Duel gagn\195\169 contre %s, ben jou\195\169 !")
  FR["Duel lost against %s."] = "Duel perdu contre %s. T'auras ta revanche !"
  FR["Duel won: %s fled."] = Q("Duel gagn\195\169 : %s a criss\195\169 son camp !", "Duel gagn\195\169 : %s a pris la poudre d'escampette !")
  FR["Duel lost: you fled from %s."] = "Duel perdu : t'as pris le bord devant %s."
  -- Call for help: the replies and the button, never the alert title or the line posted in guild chat.
  FR["On my way"] = "J'm'en viens !"
  FR["%s is on the way."] = Q("Tabarnak, %s s'en vient !", "%s s'en vient !")
  FR["Help is coming: %s"] = Q("C\195\162line, du renfort s'en vient : %s", "Du renfort s'en vient : %s")
  FR["%s is coming to help you"] = Q("%s s'en vient t'aider, c\195\162line !", "%s s'en vient t'aider !")
end
FR["%d steps"] = "%d \195\169tapes"
FR["Login summary on"] = "R\195\169sum\195\169 de connexion activ\195\169"
FR["Login summary off"] = "R\195\169sum\195\169 de connexion d\195\169sactiv\195\169"
FR["Stop the login summary."] = "Arr\195\170te le r\195\169sum\195\169 de connexion."
FR["Login summary: what changed since your last login. Main names: an alt's main name shown in guild chat."] = "R\195\169sum\195\169 de connexion : ce qui a chang\195\169 depuis ta derni\195\168re connexion. Noms des persos principaux : le nom du perso principal d'un alt dans le clavardage de guilde."
-- Guilded Duels (standalone duel addon).
FR["Guilded is installed, so it records your duels: use /guilded duels. Guilded Duels stays quiet."] = "Guilded est install\195\169 et enregistre tes duels : utilise /guilded duels. Guilded Duels reste silencieux."
FR["Saved duels: %d with guildmates, %d with other players."] = "Duels enregistr\195\169s : %d avec des membres de la guilde, %d avec d'autres joueurs."
FR["Your companion runs on this PC: it sends your duels to the duel ladders after each /reload or logout."] = "Ton compagnon fonctionne sur ce PC : il envoie tes duels aux classements apr\195\168s chaque /reload ou d\195\169connexion."
FR["No companion on this PC: a guild duel counts when your opponent's companion sends it, and your other duels go to a nearby player's companion. /gduels companion shows how to get one."] = "Aucun compagnon sur ce PC : un duel de guilde compte quand le compagnon de ton adversaire l'envoie, et tes autres duels passent par le compagnon d'un joueur proche. /gduels companion explique comment en obtenir un."
FR["Duels waiting for a companion: %d (%d handed to a nearby player, waiting for the bot)."] = "Duels en attente d'un compagnon : %d (%d remis \195\160 un joueur proche, en attente du bot)."
FR["Commands: /gduels (window) | me | top | YYYY-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto"] = "Commandes : /gduels (fen\195\170tre) | me | top | AAAA-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto"
-- (2 Dec 2026) New members in the Alt rank, in the Ready to promote window.
-- (9.5.11) Calls for help that were not sent, the trial account notice, a backup too large to restore.
FR["This is a trial or veteran account: WoW does not let it send addon messages, so Guilded cannot sync with your guildmates from it."] = "C'est un compte d'essai ou v\195\169t\195\169ran : WoW ne le laisse pas envoyer de messages d'addon, donc Guilded ne peut pas synchroniser avec ta guilde depuis ce compte."
-- (5 Dec 2026) The companion guide of the standalone addons (GuildedDungeons/Shim.lua): window, first-run line, button.
FR["A Guilded companion has synced from this PC before. If it stopped, start it again (or install it again):"] = "Un compagnon Guilded a d\195\169j\195\160 synchronis\195\169 depuis ce PC. S'il s'est arr\195\170t\195\169, relance-le (ou r\195\169installe-le) :"
FR["Microsoft Store (recommended)"] = "Microsoft Store (recommand\195\169)"
FR["Or download it from the website"] = "Ou t\195\169l\195\169charge-le sur le site web"
FR["Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion."] = "Tes donjons peuvent compter dans les classements Guilded avec le Guild Sync Companion gratuit (Windows) : tape /gdungeons companion."
FR["Your duels can count on the Guilded duel ladders with the free Guild Sync Companion (Windows): type /gduels companion."] = "Tes duels peuvent compter dans les classements de duels Guilded avec le Guild Sync Companion gratuit (Windows) : tape /gduels companion."
FR["How to get the free Guild Sync Companion, which sends your runs to the Guilded leaderboards."] = "Comment obtenir le Guild Sync Companion gratuit, qui envoie tes donjons aux classements Guilded."
-- (9.5.16) This character left the guild (Core.lua noteGuildLeft).
-- (9.5.16) Restore box: codes are read over several frames, and no code longer than a safe paste is handed out (Backup.lua).
FR["Find the item: type its name, shift-click it, or open a profession on the left."] = "Trouve l'objet : tape son nom, fais Maj-clic dessus, ou ouvre un m\195\169tier \195\160 gauche."
FR["Pick it, set how many, and press Request. Click a crafter to ask that one."] = "Choisis-le, indique combien, puis appuie sur Demander. Clique sur un artisan pour le lui demander."
FR["A crafter claims it and makes it. You get a Discord message when it is done."] = "Un artisan le prend et le fabrique. Tu re\195\167ois un message Discord quand c'est fait."
FR["Jan"] = "janv."
FR["Feb"] = "f\195\169vr."
FR["Mar"] = "mars"
FR["Apr"] = "avr."
FR["May"] = "mai"
FR["Jun"] = "juin"
FR["Jul"] = "juil."
FR["Aug"] = "ao\195\187t"
FR["Sep"] = "sept."
FR["Oct"] = "oct."
FR["Nov"] = "nov."
FR["Dec"] = "d\195\169c."
-- 31 Dec 2026: the version check (Modules/AddonCheck.lua).
FR["Version"] = "Version"
-- 31 Dec 2026: the fair bench (Modules/FairBench.lua).
-- 26 Dec 2026: the Hardcore page (Modules/Graveyard.lua).
FR["On a Hardcore character, its death and time alive go to your guild: the graveyard and longest-alive board in this window, and a death card in the guild's Discord."] = "Avec un personnage Hardcore, sa mort et son temps en vie sont partag\195\169s avec ta guilde : le cimeti\195\168re et le classement des survivants dans cette fen\195\170tre, et une carte de mort dans le Discord de la guilde."
