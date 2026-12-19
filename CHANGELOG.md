# CHANGELOG

## 0.9.2

- **Princess Donut Pauses the Game:** Importing the Core Rulebook can now make the Game Paused banner Princess Donut on her pillow, pulsing slowly, instead of Foundry's spinning icon.
  - Worlds that already imported the book can import it again with only Pause Banner checked.

## 0.9.1

- **Sort Mob Kills:** Buttons at the top of Mob Kills sort the list by when each Mob was added, by name, or by kills.
- **AI Text for Pets and Vehicles:** Hovering over a Pet's or a Vehicle's token now shows its AI Text, as the novels print it: a Pet's name, species, Level, and owner, or a Vehicle's model and name.
  - Each has a new AI Text box below its Biography for the AI's commentary.

## 0.9.0

- **AI Favor for Wimpy Attacks:** When a fight ends, each crawler gains the AI Favor of the attack they used most, and a chat card shows everyone's most-used attack.
  - Spells now have an AI Favor field like Skills, filled in for the compendium Spells and for existing copies provided AI Favor is listed in the description.
- **Mob Kills:** Landing the killing blow on a Mob adds it to a new Mob Kills section at the bottom of the Details tab. A Boss goes in Important Things I've Killed instead.
  - Damage from a Debuff counts for whoever put it on, so a Mob that bleeds out from Blood Trail is still your kill.
  - Multiple crawlers stacking a Debuff that kills gives credit to the most recent person to apply said Debuff.
  - The GM can edit the list, for example to add kills from grinding.
- **Dead Mobs Stop Bleeding:** A Mob at 0 HB no longer takes damage from Blood Trail or any other Debuff at the end of each round.

## 0.8.11

- **Skills from Trying Rules Correction:** On the Tutorial Floors, the 2-Hour Tick now gives each crawler Rank 1 in only one Skill they tried untrained that session, chosen by their player. The rest are unmarked.
- **Grinding Errata Correction:** A Passive Skill that reaches its grinding hours now makes an Advancement Check right away, like any other Skill, instead of gaining the Rank automatically. It still isn't marked.

## 0.8.10

- **Tattoos Have Their Own Section:** Tattoos are no longer Accessories. They go in a new Tattoos section under the Accessories, with no limit on how many a crawler wears.
  - The section counts the Stat and Skill bonuses your tattoos give against the limit in the core rulebook. It warns if you go over the limit, but doesn't stop you, since dungeon-made tattoos can break the rules.
  - "Equipping" a tattoo prompts you to select or enter a body part. The tooltip shows where it is and a pin button allows you to set or change this location.
- **Grinding Errata:** Passive Skills can now be ground. They Rank up on their own once you've ground enough hours, with no Advancement Check. This is as per errata confirmed on the Renegade server and should be updated in PDFs soon.
  - Skills that only increase by magical means still can't be ground... grinded? Grindhoused? Anyway. This includes Skills like Cockroach, which are only closed past a certain Rank.
  - Only inherent Ranks count. Gear that gives you a Skill doesn't make it grindable. Class and race additions do.
  - I decided that Character Actor can't be ground either, since its Rank only goes up when you descend. This is my interpretation based on the novels but a strict reading of the rules suggests differently. If you disagree... you'll have to manually Rank it up.
- **More Variety in Magic Items:** Rolled magic items pick from a lot more base items for every body part, so you shouldn't see a Hoodie every time a torso item is rolled.
  - A review of the novels showed that the dungeon mixes modern and fantasy items much more than I remembered. Each list is roughly a third modern, a third fantasy, and a third that could be either.
- **More Weak Magic in Bronze Boxes:** Bronze boxes now have a bunch of new +1 DR armor for every slot, from football helmets to mail coifs.
  - These stack across slots, so a lucky crawler can collect more Damage Resistance from Bronze boxes than before.
- **No Gold on the First Floor:** Loot boxes opened on the First Floor no longer contain gold, the same as First-Floor Mobs (#54).
- **GM Stat Editing:** The Spend Stat Points dialog has a GM-only Change Freely checkbox, so a GM can move Stat points around however they like (#58).
  - Useful for fixing mistakes or building Mobs by hand.
  - Points are still counted, and the dialog warns when the Stats are overspent for the current Level.
- **Junk Tracking:** A Junk count now sits beside Gold in the Inventory, so Misc. Junk no longer needs its own item (#60).
- **Vehicle Rules Pass:** Vehicles now cover much more of the core rulebook's vehicle rules in combat (#57).
  - A vehicle's DR protects its occupants from every hit, and their tokens ride along when the vehicle moves.
  - Mobs can drive, ram, and fire built-in weapons. Ramming is the driver's Attack Action.
  - Built-in weapons are now Mob Attack items with Areas, Debuffs, and cooldowns, and the Vehicle tab matches the other sheets.
  - By the rules, vehicles move on the pilot's initiative, so add the pilot Mob to the combat tracker rather than the vehicle itself.
- **Kills and Crawler AI Text:** A new Kills section at the top of a crawler's Details tab tracks their skulls, golden skulls, and Boss stars. The GM Toolbox's Crawler Kill and Boss Kill add them.
  - Hovering a crawler's token now shows their AI Text the way the HUD does in the books: crawler number, name, kills, Level, Race, and Class.
- **Untrained Check:** A new button at the top of the Skills tab rolls most Utility Skills the crawler doesn't have, at Rank 0 with Disadvantage. On the Tutorial Floors, attempting an untrained Skill adds it to the sheet.
- **Roll Dialog:** The Roll With section has been tidied up. This got a little messy during the dialog rework.

## 0.8.9

- **Area Attacks on the Map:** Skills, Spells, thrown explosives, and Mob Attacks with an area gain a template which is placed on the map for targeting.
  - Attacks that use Figure 3 (pg 200), like Fireball, scatter on a miss.
  - A Mob's area is read from its Range or set by hand in the Attack's Area field.
  - The template is removed at the end of the round, when combat ends, or once the damage is applied outside a fight.
- **Ranges Shown:** Skill and Spell range is now displayed in its tooltip, its details on the sheet, and its chat card.
- **Hotlisted Gear in the Inventory:** After some feedback from my players, Gear in the Hotlist is also displayed in the Inventory with its star filled to reduce confusion.
- **Spells Need Enough Mana:** A Crawler or Pet with too little Mana can no longer cast a Spell. Mobs no longer have Mana, as they do not use it (#51).
- **Situational Modifiers in the Roll Dialog:** Roll Dialog completely redesigned. It now lists all modifiers in one table and shows the calculated values at the bottom (#49).
  - Untrained Disadvantage now shows as a row, so Advantage from other sources can cancel it the way the rules describe.
  - Anything changed by hand is flagged in the dialog and on the chat card.
  - The Difficulty can now be changed on any roll, combat included, and every dialog has a Modifier field.
- **Identical Items Stack:** Gaining an item identical to a pre-existing item adds to that item's quantity instead of making a second entry (#44).
  - This covers opened loot boxes, Treasure Chests, and anything dropped on a sheet.
- **Inventory Order:** Drag items and folders to put the Inventory in any order. Sorting by name now places folders among the items (#45).
- **Dodge:** Evading marks Dodge for advancement until it reaches Rank 5 (#46).
- **Pending Achievements:** The Achievements window can show only the achievements whose loot box a crawler has not opened yet (#48).
- **Export and Import Achievements:** Move your achievements to another world (#39).
- **Light Theme Fix:** The system's windows no longer turn their buttons black when Foundry's Applications theme is set to Light (#43). Note that the system does not support a light theme; this just prevents the light theme from breaking things.

## 0.8.8

- **Magic Item Tables:** Your own copy in a world compendium now replaces the system's table, the same as every other table. This includes Random Spells.
- **Untrained Taunt and Shield Block:** Any crawler can now Taunt, or Shield Block with a Shield in hand, even without the Skill. They roll with Disadvantage, as the rules allow.
  - On the Tutorial Floors, this adds the Skill to the sheet, marked for advancement, like other untrained Skills.
- **Achievement Cards:** The achievement's name on its chat card is no longer dark text on a dark background.

## 0.8.7

- **Sheet Images**: Should maintain their aspect ratio instead of stretching or squishing.
- **Skill Ranks Include Gear:** A Skill's Rank on the sheet now shows what you roll with, gear and Buffs included. Hover it to see the sum (#37).
- **Skills From Gear:** Gear that gives Ranks in a Skill you don't have puts that Skill on your sheet while it's worn or held (#37).
  - If you mark it, the next Advancement Check makes it a permanent Skill.
  - A Skill that gear raises above Rank 0 is now marked when used, on any Floor.
- **Untrained Attacks:** The Attack! button also offers a held or Hotlisted weapon whose Skill you lack, rolled at Rank 0 with Disadvantage (p.58).
- **Skills From Trying:** On the first two Floors, rolling a Skill untrained (an Attack, a Party Check, Command Pet, driving, or grinding) adds it to your sheet at Rank 0, marked for advancement (p.58).
- **Enhanced and Unenhanced Stats:** A crawler's Stats show both, as on the printed sheet (p.57).
- **Defenses Row Fixes:** Move and Step show their totals instead of an editable base, and Resistances of more than one kind show as icons with counts, so the row stays on one line (#38).
  - A Pet's Evade is now a button in a Defenses box, as on a crawler's sheet.
  - Mob and Pet Defenses spread across their box.
- **Bonus Formulas:** A Bonus value can be a formula, like "@floor - 2" or "floor(@rank / 2)", not just a number. Hover the Value field for the @ values it can use.
- **Item Sheets Keep Their Place:** Editing an item no longer scrolls its sheet back to the top.
- **Inventory Tidied:** The Use button is gone: click the item's icon, which now turns into a d20 on hover to indicate interactability. Re-arranged a little to use the space better.
- **Round Debuffs Outside a Fight:** A Debuff that lasts rounds, gained outside a fight, now runs out on the clock at 10 seconds a round.
- **Shocked:** In a fight, the tracker spends the Shocked creature's next Action and ends the Debuff. For Mobs, it only considers the next attack action (green in the combat tracker) and ignores the move action (yellow).
- **Upgrade Durations:** Spells with longer durations at higher Ranks now correctly account for this.

## 0.8.6

- **Treasure Chests:** The map Loot Box is now a Treasure Chest and its functionality has been brought closer in line with the way other loot works.
- **Injuries After Combat:** Failed Evades now give their Injuries when combat ends (p.80).
  - Injuries given should follow the rules given in the core rulebook, including converting to long-term injuries.
  - A chat card lists each crawler's Injuries, what they do, and how to heal them.
  - An Attack card's apply injury button now only shows for Evades made outside a fight.
- **Size Matters:** Attacks now take size into account (p.85).
  - Decided that melee should mean a range of 10' or less, so reach weapons like polearms count, but areas like a 10' cone don't.
  - Size modifier has a checkbox in the roll dialog. If unchecked, it will not be applied.
  - Against several targets, it only applies when they all give the same result. The rules aren't super clear about how this should work, so it will require GM ruling and having the player modify their rule.
- **Crawler Kill:** A new GM Toolbox button for when one crawler kills another (p.170).
  - The killer rolls 1d6 Levels, plus or minus the Level difference. If the victim has no actor, you can enter their Level instead.
  - GM can award the killer a Silver or Gold Savage Box (p.88).
- **More Grinding Rules:** The GM Toolbox's Grind now handles Endurance checks and adds checkboxes for map bonuses.
- **Mob Building Help:** A few shortcuts from the book's Mob building rules (p.272).
  - Stats and DR should have sensible defaults for Mobs and Bosses now.
  - The Attacks list shows the typical damage dice for the Mob's Level (Table 51).
- **Light From Held Gear:** A Torch or Lantern held in a hand now lights its holder's token (p.69).
  - Gear and Spells have a new Light field.
  - Torches, Lanterns and Torch Spells already in a world get their Light automatically.
- **Inventory Folders:** Characters, Mobs, Pets and Vehicles can sort their Inventory into folders (#29).
- **Spells With No Roll:** Spells like Puddle Jumper can now be cast. They spend their Mana, start their cooldown and post a card (#30).
- **Inherent Spells:** Gear can now hold an Inherent Spell, cast from the Spells section's From Items list while it's worn or held (#31).
  - Magic items rolled before this update have theirs filled in automatically.
- **Weight Removed:** It had no use in this system (#32).
- **Cooldowns:** Gear and Mob Attacks now have cooldowns too, and owners get a whispered message when a timed cooldown is over (#33).
- **Target's Evade:** A Mob Attack can now give its target Advantage or Disadvantage on their Evade, for stat blocks that call for it (#34).
- **Sheet Layout Fixes:** Clipped fields, misaligned columns, and a few misplaced or mislabeled fields across the sheets.
- **AI Tooltips:** Map pins can show the AI's comment on a door or object when hovered, like a Mob's AI Text, to everyone without sharing its journal page (#22).
  - Mark a journal as AI Text from its right-click menu, and pins linked to it start as AI Tooltips.
- **Boons Are Now Benefits:** The item type for Race/Class perks, titles and church benefits is now called a Benefit, so it isn't confused with the Boon you get from worship (p.164).

## 0.8.5

- **Degrees of Success on Combat Cards:** Every target row on Attack, Reaction and Damage cards now shows its Degree (Amazing, Success, Near Miss, Fail, Major Fail, Crit Fail, Crit Hit) as a tag under its status
  - Details in the tooltip.
  - A Major or Critical Fail Evade shows even under a Shield Block.
  - An Attack at several targets no longer shows the first target's Degree in its header, and every row of an Area Attack shows the shared roll.
- **A Modifier for Combat Rolls:** The roll dialog for an Attack, Evade or Shield Block shows the Difficulty the rules give it but no longer lets you change it.
  - A Modifier field allows more intuitive modifications.
  - Evading or blocking several Attacks, or attacking several targets, now applies that Modifier to every one of them, instead of a changed Difficulty reaching only the first.
- **Leaner, Themed Loot Boxes:** Boxes follow the book's shape: one headline item, a consumable or two, and gold.
  - A review of both the rules and the novels showed that we were giving out too many items per box.
  - A Bronze box's mundane item is sometimes swapped for weak magic instead of giving both.
  - Silver boxes no longer add a mundane item.
  - A box's theme (Goblin, Pet, Crafter's, Mechanic's, Survivor's, Lucky Bastard, Weapon supported so far) now picks a themed table based on the name in the Reward field.
  - The Bronze mundane table has a bunch of new stuff: kits, odd props, odd or funny d6 weapons. Torches and biscuits as common filler.
- **On-Hit Debuffs With Both Boxes Ticked** (Critical Hit only and Amazing Success only) now trigger on either a Critical Hit or an Amazing Success. Before, they never triggered, since a natural 20 is never also an Amazing Success.
- **Day and Night:** A sun/moon toggle in the GM Toolbox sets whether it's day or night.
  - **Lajabless** (p.136): +5 Intelligence and half Strength by day; +5 Strength, then double Strength, by night. Spells cost half the Mana by day and double by night (rounded up, at least 1), shown on the sheet, the Hotlist and the roll dialog. Mana above the new maximum comes down at nightfall.
    - This is handled via some bespoke code, so you can't reproduce this on another race and renaming the race will break this functionality.
  - **Night Elves** (p.134) roll Hide in Shadows with Advantage at night.
  - **Gobblin' Hogs** swap their Int and Dex Mods at night, and their Surprise and Evade with them.
- **Deleting Asks First:** Deleting an item from a Character, Mob, Pet, Vehicle or Map Loot Box sheet now has a confirmation dialog, as does throwing away a loot box's prepared contents (Roll When Opened). Shift-click skips the question.
- **Homebrew Character Creation Tables:** A copy of a background, Past Traumas, Loose Ends or Regrets table in a world compendium now replaces the system's, as one in the world already did and as loot box tables do.
- **Description Boxes:** Fixed a lot of description boxes across various items and actors that were weird sizes or inconsistent between the view and edit modes.
- **A Wiki:** The system now has a [wiki](https://github.com/SobranDM/carl-rpg/wiki) covering how everything works, from making a crawler to opening loot boxes.
- **Links in the Settings Sidebar:** The Settings tab now links to the wiki, next to the system's name.
  - Below it are links to report bugs on GitHub and to buy me a coffee on Ko-fi.
- **Grinding Together:** The GM Toolbox's Grind now lets you pick several crawlers at once.
  - Everyone picked grinds the same hours, each on their own Skill, all picked in one dialog.
  - The clock moves forward once for the whole group.
- **Grinding Toward Levels:** The book's lowest-Level rule for leveling when grinding is now handled (p.171).
  - The lowest Level among the crawlers grinding gains 1d2 Levels instead of 1 when grinding levels them up. The roll shows in chat.
  - On a tie for lowest, no one rolls 1d2.
  - A crawler with no Skill that can take the hours still counts toward their next Level.

## 0.8.4

- **Taunt Only Mob Attacks:** A crawler's or Pet's Attack card no longer offers Taunt This Attack.
- **Clearer Damage Applied:** The GM's digest now names the target, then shows slots lost as a chip, followed by the math, e.g. "4 - 1 (DR) = 3 damage".
- **Quicker Mob Attacks:** In the Declare Attacks panel, clicking an Attack declares it at once with no modifiers. The button beside it (Modify Roll) opens the dialog as before. Area Attacks always open the dialog, to pick who's splashed.
- **Hotlist Tooltips:** Hovering a Hotlist item shows what clicking it does, then the item's name and description.
- **Achievement GM Secrets Stay Secret:** Secret blocks in an achievement's description no longer show to players in the New Achievement! splash, the sheet's tooltip or the chat card.

## 0.8.3

- **The Loot Forge:** A magic item now takes a description and an image. A weapon also takes Two-Handed, Armor-Piercing and on-hit Debuffs. Rerolling an item keeps its description and image, and Reforge picks up changes made on the item's sheet.

## 0.8.2

- **Mobs Have AI Text:** What the System AI tells crawlers who look at a Mob. It's on the Mob's Notes tab, and appears beside its token when anyone hovers over it (the GM can turn that off in the system settings). The rulebook import now reads it from the core rulebook and the Gamemaster's Toolkit. Require re-import.
- **Room to Type a Description:** On gear, consumable, Skill, Spell, Damage Effect and Loot Box sheets, the editor should now properly accommodate... editing.
- **The Achievements Window:** Editor now in a column beside the list. Independent scrollbars. Category names are now collapsible. Can now search the list by name or category.
- **Stats and Skill Ranks Are Whole Numbers:** Once multiplied by gear, a Skill or a Boon drops any fraction once every bonus is in (a Strength of 2 ×1.25 is 2, not 2.5). Fix applies to Characters, Mobs and Pets.

## 0.8.1

- **Achievement Descriptions** have room to write in, in the Achievements window and on the Achievement sheet.

## 0.8.0

Achievements and loot boxes, a floor collapse timer and Opposed Checks, plus behind-the-scenes tidying to make future work easier.

### Deprecation Warning

- **The Map Loot Box Actor Is Deprecated** and will be removed in a later release. Its Generate Loot now rolls a whole box per crawler but no gold (gold goes to the crawler who opens a box), and Reroll works on magic items only. It's labelled "Loot Box (Map)" when creating an Actor.

### Achievements and Loot Boxes

- **Achievements:** a new Achievement item with a description, a Reward, a grade (Bronze to Celestial, which sets its icon) and an option to give a loot box. The GM makes, edits and awards them all in the GM Toolbox's Achievements window; they're kept in an Achievements compendium the system looks after.
  - The crawler's player sees a New Achievement! splash, which stays until they close it, even if they were offline when it was awarded.
  - An optional Category groups achievements together in the window, Bronze to Celestial.
  - A world setting posts awarded achievements to chat (off by default).
  - A Character's Details tab lists their achievements.
- **Loot Boxes Live in the Inventory** (p.21), behind a Show Loot Boxes button: from an achievement (titled from its Reward), a Boss kill (p.22), or given from the GM Toolbox. Players see a box's art and title, never what's inside, and can't change or delete it. The GM can prepare each crawler's box ahead of time, even before an achievement is awarded, or leave it to be rolled when it's opened.
- **Opening Loot Boxes Together:** the GM Toolbox's Open Loot Boxes starts a session everyone watches, one crawler at a time. Each box shakes, glows and shows what came out, which goes straight onto the sheet. Only that crawler's player or the GM can move on, and the GM can skip a player.
- **Fuller Loot** (pp.215-220): boxes hold gold, consumables and mundane items as well as magic items, from new Roll Tables for each tier. Magic items get real bonuses, in their tier's range and to a Skill the crawler has.
  - 13 new items from the book's sample boxes: potions, dynamite, a canoe, a bicycle, coupons and more.
  - A copy of a box table in the world or a world compendium replaces the system's, so GMs can change what boxes hold.
- **The Loot Forge:** where the GM prepares a box's contents: gold, quantities, and each magic item's name, slot, bonuses and (for a mundane item) the Weapon Skill that makes it a weapon, with rerolls. Something Unique shows how powerful it is: one step for each roll it stopped (p.220). Reforge reopens a rolled magic item later.
- **Sounds:** earning an achievement and gaining a Level play a sound for the crawler's player, and opening a loot box plays one for everyone. Each can be muted in your own settings.
- **Potions Can Mend All Injuries**, as the Heal Severe Injury Potion does (p.218).
- **The Rulebook Import** puts achievements in the Achievements compendium, a folder per book, with their grade and loot box read from the Reward, instead of a journal. An earlier import's journal is left as it is.

### Floors

- **The Floor Collapse Timer** (pp.62-63): everyone sees the Floor and the time left before it collapses, in 30-hour days, on a bar just above the hotbar that each player can drag elsewhere.
  - It follows Foundry's in-world clock, so rests, grinding and combat move it. Automatically compatible with Calendar modules as a result.
  - End Floor starts the next floor's timer at the book's length, the GM Toolbox's Collapse Timer changes or stops it, and each floor keeps its own, so a misclick can be corrected without losing the old timer.
  - The bar turns amber in the last 30 hours and red in the last 24, when everyone gets a warning.

### Sheets

- **Descriptions of Races, Classes, Features and Mob Attacks** on the character sheet now show links and inline rolls as their own sheets do.
- **Bonuses on Skills, Spells and Damage Effects** can be set on the Main tab, applying from Rank 1, so a Passive Spell such as Oakhide shows its bonus. Before, those bonuses applied but couldn't be seen or edited.
- **The GM Toolbox** is reorganized into Downtime, Rewards and Party sections, and its button is now a tool in Token Controls instead of a category of its own.

### Combat and Rolls

- **Opposed Checks** (p.59): any Skill or Stat Check, and the Party Skill Check, can be Opposed. Pick who (a targeted or on-scene creature, or a number such as a Spell Rank) and their Stat, and the Difficulty becomes 10 + their Mod + the Floor. Skills and Spells the book calls Opposed (Stealth, Intimidate, Detect Lies, Turn Undead and more) start Opposed against a targeted creature; with several targeted, the hardest counts. Crawlers' existing copies of those Skills and Spells are updated when the world loads, keeping their Ranks.
- **Opposed Checks That Aren't Actions** (Party Skill Checks, Driving Checks, ramming) no longer suffer or use up Queasy and Staggered.
- **A Negative Rank Counts as Untrained** and roll with Disadvantage.
- **A Natural 20 Evade's Advantage** follows the fight the crawler is in, resolving issues when multiple fights are running.

### Characters and Items

- **The Taint Stops Mending Too:** Mending an injury counts as healing, so a potion that heals or mends is kept, and a Heal Spell's Mend Debuff is refused, while The Taint lasts.
- **Items Copied from a Compendium** remember where they came from, so later updates can refresh them.

## 0.7.0

### Before you update

- **Back up your world** before installing 0.7.0. This release reorganises a lot of world data, and some of those changes can only be undone from a backup.
- Requires **Foundry VTT v14**.

### Combat

- **Phased combat** implemented (pp.80-82): Declaration, Reaction, Resolution and Crawler Actions, with an optional Surprise step. It's on by default for fights with a Mob; turn off "Phased combat" in the world settings to keep normal turns.
  - **The Combat Tracker** shows the phase and groups Mobs and Crawlers.
  - **Declaring:** the GM declares Mob Attacks from a panel on the map.
  - **The Reaction card:** crawlers respond to every incoming Attack in one place.
  - **The Damage card:** the GM rolls each Attack once, and Area, Splash, Major Fail and Natural 1 damage are worked out for you.
- **Action tracking** implemented (pp.61, 64, 80-81): Action bubbles in the tracker, spent automatically, with an AI Favor Action. Click a spent bubble to undo what it did, and the GM can adjust Actions from the tracker's right-click menu.
- **Intervene** implemented (p.82): other crawlers in the fight can add +1d6 to a roll with one click.
- **Shield Block** implemented (p.198). One Action rolls a separate Check against every Attack you can block that round, as Evade does. Damage halving, shield damage on failure, Spell blocking and Shield Bash automated. A Repair button on the shield fixes the damage.
- **Armor-Piercing and Anti-Piercing** implemented (p.95, p.225).
- **Taunt range and Catcher DR** automated (p.200, p.187). After a successful Taunt, the GM can also redirect that Mob's Area Attacks.
- **Defenses and movement** automated: bonuses and Debuffs that change Move, Step, Evade and DR now apply on their own.
- **Armor stacks by slot** (p.225): the best piece in each slot counts. Before, only one piece of armor counted at all.
- **The roll dialog:**
  - **Off-Stat rolls** (p.58): pick another Stat for a Skill; the card says which.
  - **The Difficulty is filled in for you** from the book's formulas (p.59): Unopposed, Stat Check, or Opposed against your target. A hint says which. The GM adjusts it for circumstances; the separate situational modifier is gone.
  - **Damage Effects** are buttons that default to None.
  - **Cancel** no longer rolls anyway.
- **AI Favor rerolls** update the original card in place, and Evades rolled from an Attack card stay on that card.
- **Combat rounds move the clock** 10 seconds each (p.62). Healing at the end of a round now ends Dying and other "until healed" Debuffs.

### Characters

- **Create Crawler wizard:** a new Character opens a step-by-step First Floor creation wizard, animal crawlers included. World settings choose how Stats and backgrounds are generated. Crawlers you already have are left alone.
- **A reorganised Character sheet:** the tabs are now Combat, Inventory, Skills, Benefits, Conditions and Details.
  - **The Combat tab comes first,** with your Stats, defenses, an Attack! button and the Hotlist.
  - **The header** gains a Mana bar; Gold moved to the Inventory.
  - **Defense tooltips** say where each bonus comes from.
  - **Token buttons:** the Prototype Token, Configure Token and art buttons are back.
- **The Hotlist** shows what each slot does: Cast, Roll, Use or Ready. Click an empty slot, or star an item, to fill it. In a fight it follows the book: Retrieve cards, weapon swaps, and Spells cast from the Hotlist (p.86). Worn gear stays out of it (p.98).
- **Deity block** on the Benefits tab, with worship tracking and a Receive a Boon button (pp.163-164). Your old Deity text is kept as its notes. Church benefits above your Deity's Tier don't apply.
- **The Details tab:**
  - **Rich text:** Clubs, Sponsors, Important Kills and Story are now rich-text boxes; your old entries are carried over.
  - **Potions Used:** a counter for permanent potions (p.218).
- **Base DR is always 0;** DR now comes from your Race, Class, gear and abilities. Any base DR typed on a Character is cleared, and the GM gets a list of the old values. **Add any you still want as a bonus on an item.**
- **Adding a Race sets your Size.** A Race or Class dragged from another Character now gives its bonuses, and replacing your Race or Class makes the new one active.
- **Clearing a number on a sheet** no longer resets it (a blank Level no longer drops you to Level 1).

### Pets and vehicles

- **Pets are their own actors** (pp.228-232), including mounts and minions.
  - **Implemented:** levelling with their crawler, Roles, and Command Pet.
  - **Your existing Pets and Mounts are converted automatically**, and the old Pet tab is gone. Anything that didn't fit goes into the new actor's Biography.
- **Vehicles are their own actors** (pp.72-76). **Your existing vehicles are converted the same way.**
  - **Implemented:** boarding, driving and Stop Checks, ramming, explosions, built-in weapons and upgrades.

### Mobs

- **A redesigned Mob sheet** to match the Character sheet. Evade and Surprise show the book's formula and the current value, e.g. "13+F (16)".
- **Mob Attacks are items** with their own sheet (p.267), and each Attack on the Mob sheet has an Attack button.
  - **Your existing Mobs' Attacks are converted** automatically, but not their Debuffs. **The GM gets a list of Mobs to check: set their Debuffs by hand.**
- **Mob Debuffs** land automatically by their trigger: on a hit, a bad Evade, or a Critical Fail.
- **Mob Size is a dropdown** of the book's sizes (p.92). Existing sizes are converted; any that can't be read are left blank.

### Gear and items

- **Gear slots** implemented (pp.98-99): the Equipment Doll only accepts gear where it's worn, with two-handed weapons, one belt and one cape. Dragging an item lights up where it fits.
  - **Your existing gear is given slots,** guessed from its "Gear Slot:" line or name. Gear worn where it no longer fits is taken off, and **the GM gets a list of who had gear taken off.**
- **Weapons have a Weapon Skill:** an Attack needs a weapon in hand with a matching Weapon Skill (hand-to-hand and natural attacks excepted).
  - **Filled in from names:** the update fills it in where a weapon's name matches. A "Longsword" or "Greatsword" gets Longsword.
  - **The rest by hand:** the GM gets a list of weapons in hand that still need one. **Open each and set its Weapon Skill.**
- **Potions, scrolls and spellbooks** can be used, with the book's limits and Potion Sickness automated (p.218).
- **Debuffs on weapons:** gear can inflict Debuffs with its wielder's Attacks, optionally only with certain Skills or on an Amazing Success.
- **Gear sheets fit on one page.** "Changes" are now called "Bonuses".
- **Healing and potions** no longer lower Health or Mana that's above its maximum.

### Skills and Spells

- **Healing others** implemented (p.206). Healing Skills and Spells say who they can heal: yourself, others, pets and minions, or anyone. They heal the token you target. Before, a heal cast on someone else healed the caster.
- **Durations and cooldowns** run themselves.
  - **A cooldown chip** shows how long until you can use something again.
  - **Using one early** asks first, and the card says "Used before cooldown." so the GM can see.
- **Timed Debuffs** wear off on their own (Table 11, pp.96-97), however the clock moves: a round, a rest, Foundry's time controls or a calendar module.
- **Debuffs at any Rank:** Skills and Spells can carry Debuffs from Rank 1, not just in their Upgrades.
- **Hand-to-Hand box** on Skills (p.179), ticked on the book's hand-to-hand Skills, including copies you already own.
- **Reorganised sheets:** the description comes first, and each Rank's Upgrades are tidy cards.
- **Rules fixes:**
  - Dodge adds to Evade instead of replacing it.
  - Races, Classes and Skills now carry their DR, Move, Step and Evade bonuses. Copies you already own are refreshed, so hand edits to those bonuses are overwritten.
  - Oakhide is a Spell you switch on.
  - Bang Bro triggers on an Amazing Success.
  - Powerful Strike multiplies only your base damage dice, then adds your modifiers (p.180). Choke Out and Smush multiply the whole hit.
  - Skullcracker's conditional Rank damage die is added, and conditional base dice double on a Critical Hit.
  - Untrained (Rank 0) Skills no longer advance from use on the Third Floor and deeper (p.58).
  - Gear that adds Ranks to a Skill unlocks its Upgrades while you wear it.
  - A Race or Class grant that would take a Skill past 10 stops at 10 without lowering a higher Rank (p.127).

### GM Toolbox

- **One Rest button** replaces Short, Long and Full Day, showing the book's text for each rest (p.94). Rest, Mend and Grind can move the clock forward.
- **Party Skill Check** implemented (p.59).
- **New scene** resets "once per scene" cooldowns.
- **The character picker** splits crawlers into logged in and not logged in, and names who plays each one.

### Compendiums and tokens

- **New Gear compendium:** a basic version of every weapon (plus a Greatsword and Greataxe), mundane armor and a shield, and adventuring gear like torches and rope. The Create Crawler wizard takes your starting weapon from here.
- **New Consumables compendium:** potions, an antidote, bandages, a scroll and a spellbook.
- **Armor-Piercing** marked on Dagger, Javelin, Icicles, Paladin's Smite, Thunderlash and Vine Porn.
- **Token defaults for new actors:**
  - **Characters and Pets** are linked, see, and are Friendly.
  - **Mobs** are unlinked and Hostile.
  - **Vehicles and Loot Boxes** are linked and Neutral.
  - **Names** show on hover.

  Your world's own token settings still win.

### Importing

- **Rulebook import:**
  - **Each book gets its own GM-only compendiums.** Mobs are filed by Floor, then Neighborhood or Quest, for both the core book and the Gamemaster's Toolkit.
  - **Mob Attacks come with their Debuffs and Armor-Piercing,** and Bosses and Elites with linked tokens.
  - **Spells and gear** you already have are copied from our compendiums.
  - **Re-importing** updates only what you haven't edited. Select no maps to skip them.
  - **The download watermark** is left out, and maps come straight from the book's images.
  - **The low-quality (LQ) edition is refused.**
  - **Books imported with 0.6.0** stay in their old folders. Delete those if you re-import, or you'll have two copies.
- **CrawlerForge import:**
  - **Compendium copies:** Skills, Spells and gear come from our compendiums where they match.
  - **Invented Skills and Spells** come in marked "Not in rulebook". CrawlerForge invents a few.
  - **Gear** is put on by the Equipment Doll's rules.
  - **The GM gets a report** of anything that didn't match.

### Not in this release

- **Point Mongo** (Achoobert's module) hasn't been updated: its gear has no slots or Weapon Skill.
- **Deferred:**
  - Third to Fifth Floor crawler creation;
  - mounts and riding;
  - minion details;
  - some vehicle rules (racing, chases, vehicle DR for passengers);
  - light from held torches.
- **Not automated:** Size Advantage, Action types, ammunition, lift limits and "once per Floor" cooldowns.
- **Won't be implemented:** crafting and enchanting. The book leaves too much to the GM.
- **Kept on purpose:** External Buffs stay as text, and the Dying countdown uses your CON Mod. Fights between crawlers use the PvP rules.
- **Timers only move when the clock moves:** when time is advanced, a round passes or someone rests.

## 0.6.0

### New

- Rulebook PDF importer (Settings → Carl RPG; thanks to Achoobert)
  - Import your own copies of the books into your world: gear and Spells become Items, stat blocks become Mob Actors, achievements go into a Journal Entry, and maps become Scenes.
  - Everything goes into folders named after the book. No book content ships with the system.
  - Importing the same book again updates the documents, but leaves alone any you've edited since the last import.
- CrawlerForge importer (Actor Directory button): turns a CrawlerForge crawler export into a Character.
- Loot Boxes: a new lootable actor type. The GM generates loot by tier, and players take items onto their own sheets.
- Character sheet
  - A Hotlist, plus gear and accessory slots that equip whatever you drag onto them.
  - Pet and Mount blocks, story fields, and Clubs, Deity and Important Kills lists.
  - Pronouns, Crawler #, Popularity, AI Favor and Gold in the header.
  - Click a column header to sort Skills, Spells and gear.
- AI Favor rerolls (p.61): crawler Stat, Skill, Opposed, Attack and Evade Checks get a "Reroll (AI Favor)" button.
  - It spends 1 AI Favor and rerolls the d20, keeping all modifiers.
  - Once per Check, never on a Natural 1, and not after the result has been used.

### Rules fixes

- Immunity: a target Immune to every damage type in a hit also ignores that Attack's Debuffs (p.93).
- Damage types: other spellings are read as the book's 13 types. For example, Cold is Ice, Radiant is Holy, Psionic is Psychic and Lightning is Electric, so Resistances apply to them.
- Opposed Spells: opposed Spell Checks now spend Mana.

### Fixes

- Loot taking: a player can only take items out of Loot Boxes, not from other crawlers. If giving an item out fails, it goes back into the box.
- PDF import on prefixed servers: works when Foundry runs under a URL prefix (such as host/foundry/).
- CrawlerForge imports: keep the Hotlist positions and put gold in the Gold field.

### Notes

- License: changes from 2026-11-11 on are MIT with the Commons Clause (no selling).
- Old field data: some character fields moved to system.details.\*. Values entered in the old fields before this release aren't carried over.
