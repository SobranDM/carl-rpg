# Combat

Fights against Mobs run in the book's phases (pp.80-82). The GM moves the fight from one phase to the next from the Combat Tracker.

You can turn phased combat off in the system's settings. Combat then uses Foundry's normal turns, and Mob Attacks resolve as soon as they're rolled. Fights between crawlers only always use initiative.

![The Combat Tracker in phased combat](images/combat-tracker.png)

## The Phases

Each round goes through these phases, in order. The tracker shows which one you're in, and the GM's button moves to the next.

1. **Surprise Round** (optional): If the crawlers surprised their foes, each crawler gets one free Action before the Mobs act.
2. **Mob Action Declaration:** The GM declares what each Mob is doing: its movement, its Attacks, and their targets.
3. **Crawler Reaction Phase:** Crawlers answer the declared Attacks: Evade, Taunt, Shield Block, Catcher, Heal, or Intervene.
4. **Mob Attack Resolution:** The Mobs' Attacks hit everyone that didn't successfully avoid them. Damage is rolled and applied.
5. **Crawler Action Phase:** Crawlers spend their remaining Actions, in any order.

## Actions

Each combatant's Actions show as bubbles in the Combat Tracker. They're spent automatically when taking an appropriate action.

- Click a spent bubble to undo what it did.
- The GM can adjust anyone's Actions from the tracker's right-click menu.
- The AI Favor Action has its own bubble.

## Declaring Mob Attacks (GM)

During Declaration, selecting a Mob's token opens the **Declare Attacks** panel in the bottom right of the screen.

![The Declare Attacks panel](images/declare-panel.png)

1. Select the Mob or Mobs.
2. Target the crawlers it's attacking (the `T` key, or double-right-click). An Area Attack needs no targets: you place it on the map instead (see [Area Attacks](#area-attacks)).
3. Click one of its Attacks. It's declared against your targets right away, with no modifiers.
   - When multiple mobs are selected, all of their attacks will be shown, allowing the GM to quickly allocate groups of mobs to a single crawler.

Good to know:

- The button next to each Attack (**Modify Roll**) opens the Mob Attack dialog first, so you can change the to-hit or untick a Debuff.
- **An Area Attack placed on the map** affects everyone inside it. Without a map, it opens the dialog so you can pick which crawlers take full or Splash damage.
- Declared Attacks are listed under the Mob. The X removes that attack so that you can reallocate it.
- **Target's Evade** on a Mob Attack gives the crawlers it hits Advantage or Disadvantage on their Evade against it. Crawlers see it as a row in their Evade dialog, under that Attack, and can untick it. Unticked, it stays off for Attacks that land later that round.

### Building Mobs

A few shortcuts from the book's Mob building rules (p.272):

- A new Mob starts with DR equal to the current Floor.
- Making a Mob a Boss raises its Stats to the Boss base of 5, unless you've already set them.
- The Attacks list shows the typical main Attack dice for the Mob's Level (Table 51).

## Reacting: the Reaction Card

When the Reaction phase starts, every crawler's incoming Attacks show up together on one **Reaction card** in chat.

![The Reaction card](images/reaction-card.png)

- **Evade:** One Evade Action covers every Attack aimed at you that round. You make a separate Check against each one, from a single dialog with a **Roll with** line for each Attack. Evading marks your Dodge Skill (if applicable) for Advancement until it reaches Rank 5 (p.190).
- **Shield Block** (p.198): As Evade, one Action for every Attack you can block. You need a Shield in hand. Without the Skill, you can still try it untrained: Rank 0, with Disadvantage.
- **Taunt:** Pull a Mob's Attack onto yourself. Without the Skill, you can still try it untrained: Rank 0, with Disadvantage.
- **Intervene** (p.82): Another crawler adds +1d6 to someone's roll with one click.

Once a crawler reacts, their section of the card shows each Attack's result: whether it hit or was evaded, and its Degree. The card counts how many Attacks are settled. When everyone's done, the GM clicks **Lock Results** to end the Reaction phase.

![An Evade against three Attacks, before the results are locked](images/evade-card.png)

## Resolving: the Damage Card

Once Reaction ends, the GM rolls each Mob Attack once on the **Damage card**. Area, Splash, Major Fail, and Natural 1 damage are all worked out for you.

![The Damage card](images/damage-card.png)

## Making Attacks

Crawlers attack from the **Attack!** button on the Combat tab of their sheet, or from a Skill, Spell, or Hotlist slot.

1. Target the Mobs you're attacking.
2. Make the Attack. The chat card gets one row per target, each with its own hit or miss.
3. Apply the damage from each row.

The **Attack!** button also offers a weapon you're holding or have in your Hotlist even when you lack its Skill. That Attack is untrained: Rank 0, rolled with Disadvantage. On the first two Floors it also adds the Skill to your sheet at Rank 0, marked for advancement (see [Character Creation](Character-Creation)). From the Third Floor on, the Skill is not added.

![An Attack card with a row per target](images/attack-card.png)

## Area Attacks

Skills, Spells, thrown explosives, and Mob Attacks with an area (a Blast, Burst, Cone, Line, or Splash) are placed on the map.

1. Make the Attack. Its area follows the pointer: a Burst, Cone, or Line starts at your token and a Blast is centred on any square in range.
2. Click to place it, or right-click to cancel.
3. Everyone inside gets a row on the attack card, with the appropriate zone. The Full zone takes full damage and the Splash zone takes half (p.84).

![A Fireball placed on two Rat Brutes and a Rat Shaman, with the dialog asking which one the roll is against](images/area-attack.png)

- **Who To Roll Against:** a crawler's Attack is rolled against one foe in the Full zone. With several, a dialog asks which. With no foe you can see inside, the roll is Unopposed, to see whether it hits the area.
- **Allies Inside** take the damage too. A crawler caught in another crawler's area Evades against the Attack's total (p.87).
- **Scatter:** an Attack that uses Figure 3 (p.200), such as Fireball or a thrown stick of dynamite, scatters on a miss. A d8 gives the direction and the amount missed by gives the distance. The area moves there and catches whoever is inside.
- **Mob Area Attacks** are placed the same way, from the Declare Attacks panel or the Mob's sheet. Mobs don't roll attacks, so there's no target pick. The area is read from the Attack's Range ("20ft Cone +10ft Splash"). Set it by hand in the Attack's **Area** field.
- **Hidden Creatures** inside still get rows on the attack card, but players cannot see the rows for hidden creatures.
- **The drawing is removed** at the end of the round, or when the fight ends. Outside a fight, it's removed once the card's damage is all applied, or when the card is deleted.
- A Skill's or Spell's **range** shows in its tooltip, in its details on the sheet, and on its chat card.

## Size

A crawler's or Pet's Attack takes size into account (p.85). The roll dialog shows a ticked **Size** row when it applies; untick it to leave size out.

- **A target 4+ sizes larger:** Advantage.
- **A target 4+ sizes smaller:** Disadvantage, but a Melee hit adds the attacker's size to the damage.
- **Melee** means a range of 10ft or less, so reach weapons count. An area, like a 10ft Cone, doesn't count.
- **Several targets:** Size only applies when they all give the same result. Otherwise the dialog says why there's no row: the sizes disagree, or a target's size isn't set.

## The Roll Dialog

![An Attack's roll dialog: Queasy and a Held target in the Situational table](images/roll-dialog.png)

Every roll's dialog lists what changes it in a **Situational** table: Debuffs, a Held target, size, gear and Skill conditions, and the rows that always apply, shown with a lock (an untrained Skill's Disadvantage, a Night Elf's Hide in Shadows at night, and the Nat 20 Evade bonus).

- Each row shows what it does to the roll, the Difficulty, and Advantage or Disadvantage. Green helps you; red hurts you.
- The **Calculated** row adds up the ticked rows. Advantage and Disadvantage cancel one for one (p.60).
- **Roll with** starts at the calculated Difficulty, Modifier, and Normal/Advantage/Disadvantage, and what it says is what gets rolled. Ticking a row recalculates it. Under the Difficulty, it says where the Difficulty came from, such as "Unopposed: 12".
- **Opposed** (p.59): Tick it when someone or something stands in the way, then pick who and which of their Stats, or a number such as a Spell Rank or a size class. The Difficulty becomes 10 + their Stat Mod + the Floor.
- Change any of them by hand and the dialog says **Changed by hand**, as does the chat card.
- The Difficulty can be changed on any roll, in combat too. The Modifier also takes a formula, like `1d4`.
- A quick roll (no dialog) uses the calculated values.

## Degrees of Success

Every row on an Attack, Reaction, or Damage card shows its Degree as a tag under its status: Amazing, Success, Near Miss, Fail, Major Fail, Crit Fail, or Crit Hit.

- Hover over the tag to see what that Degree does.
- A Major or Critical Fail Evade shows even if a Shield Block worked, since that's the roll that decides the damage.
- An Area Attack's rows all show the shared roll.

## Damage

Damage goes through DR, Resistances, Vulnerabilities, and Immunities, then comes off in whole Health Bar slots.

- **Shields** are a second pool that soaks up non-magical damage first.
- **Armor-Piercing** damage ignores DR, except from Anti-Piercing gear (p.95, p.225).
- The GM sees a **Damage Applied** note on the card, with the math for each target and the slots lost.

## Injuries

A failed Evade in a fight gives its Injury when combat ends (p.80): a Minor Injury for failing by 10 or more, a Major Injury for a Natural 1.

- A second Injury of the same kind becomes Long-Term.
- A chat card lists each crawler's Injuries, what they do, and how to heal them.
- Outside a fight, the Attack card has a button to add the Injury instead.

## AI Favor for Wimpy Attacks

Some Attack Skills and Spells have an AI Favor rating, like Pugilism's 2 (p.175). Use one more than any other attack in a fight of at least three rounds, and you gain its AI Favor when the combat ends.

- A chat card lists each crawler's most-used attack, how many times they used it, and the AI Favor they gained.
- If two attacks are tied for the most, the one with more AI Favor counts.
- Hand-to-hand Skills only give AI Favor without a Damage Effect (p.179). Uses with one are counted on their own, as "Pugilism (Damage Effect)", and give nothing.
- Only Attacks made during the fight count. Undoing an Attack takes it back off the count.
- AI Favor printed on gear, like a weapon's "AI Favor: 2 when fighting Bosses", is left to the GM.

## Kills

The crawler whose hit takes a Mob to 0 HB gets the kill. So does the crawler who put on a Debuff, like Blood Trail, that deals the final damage.

- A Mob is added to **Mob Kills** at the bottom of the Details tab, one line per Mob with a count.
- A Boss goes in **Important Things I've Killed** instead, on a line of its own. Its Boss star and Levels still come from the GM Toolbox's Boss Kill.
- A Pet's kills and a Mob's kills count for no one, and neither does a GM's own change to a Mob's HB.
- Only the GM can edit the Mob Kills lines, for example to add kills from grinding.
- Anyone looking at the sheet can sort Mob Kills by when they were added, by name, or by kills, using the buttons at the top of the list.

## Cooldowns

Skills, Spells, Damage Effects, gear, and Mob Attacks can have a Cooldown ("5 minutes", "Once per round", "Once per day").

- While it runs, a Skill's, Spell's, or Mob Attack's row shows how long is left. Gear shows it in its tooltip, in the Inventory, and on the Equipment Doll.
- A Mob Attack declared before its cooldown is over warns the GM.
- Using it sooner asks first, and the card says it was used before its cooldown.
- When a cooldown measured in minutes, hours, or days ends, its owners and the GM get a whispered chat message.

## Spells You Switch On

A Spell you switch on and off, like Oakhide, switches itself off when its Duration runs out on the world clock. If an Upgrade you've unlocked gives it a new duration ("the duration increases to 3 minutes"), the highest one counts.

## Spells With No Roll

Spells that don't roll a Check, like Puddle Jumper, are cast by clicking them as usual: they spend their Mana, start their cooldown, and post a card with what they do at your Rank.

## Inherent Spells

An item can hold one Inherent Spell, set on the item's sheet with its Rank.

- While the item is worn or held (or ticked Equipped, for a Mob or Pet), the Spell shows under **From Items**, at the foot of the Spells section. Casting it costs no Mana.
- Its cooldown is the item's Inherent Spell cooldown (2 hours per Rank unless set) plus the Spell's own. An item cooldown of "Once per round" or "Once per scene" works as it does for a Skill.
- A Spell you switch on and off switches off when the item is taken off.

## Light From Held Gear

A Torch or Lantern held in a hand lights its holder's token (p.69), and the Torch Spell does while it's switched on.

- Gear and Spells have a **Light** field: feet of bright light, then feet of dim light past that. A torch is 20 and 20.
- Holding several, the brightest wins. Putting them all away gives the token its own light back.

## Debuffs

Debuffs apply their own penalties, change Mob Difficulties, and wear off on their own when their time is up.

- A weapon, Skill, or Spell can inflict Debuffs on a hit, or only on a Critical Hit or an Amazing Success.
- A Mob's Debuffs land by their trigger: on a hit, on a bad Evade, or on a Critical Fail.
- A Debuff that lasts a number of rounds counts them in a fight. Gained outside a fight, it runs on the clock instead, at 10 seconds a round.
- **Shocked** costs its creature an Action in a fight: the tracker spends its next Action ("Lost to Shocked"), this round if it has one left or else next round, and Shocked ends. A Mob's Move Action and the AI Favor Action are never taken. Outside a fight the GM removes it.

## Rerolls

Crawler Checks get a **Reroll (AI Favor)** button (p.61). It spends 1 AI Favor and rerolls the d20, keeping all modifiers.

- Once per Check.
- Never on a Natural 1.
- Not once the result has been used.
