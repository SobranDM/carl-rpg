# Character Creation

Creating a new Character opens the **Create Crawler** wizard. It walks a player through making a First Floor crawler, step by step.

![The Create Crawler wizard's first step, Who You Were](images/chargen-wizard-a.png)

## The Steps

1. **Who You Were:** a human crawler or an animal crawler (if the GM allows animals).
2. **Establish Your Background:** pick or roll each stage of your life. Each one gives you Skills.
   - Humans: Childhood, Adolescence, Career, and Hobby.
   - Animals: Youth, Training, Adult, and Quirk.
3. **Choose Your Weapon:** your starting Attack.
   - An attack Spell needs Intelligence 4 or higher, and comes with 5 Mana Potions in one Hotlist slot.
   - Hand-to-hand also gives you its Damage Effect at Rank 3, and the GM owes you a Bronze Weapon Box.
4. **Choose Stats:** the Standard Array (place 2, 3, 4, 5, and 6), or roll 1d6 for each Stat in order, rerolling 1s. The GM's settings decide which you can use.
5. **Past Traumas, Loose Ends, and Regrets:** pick from the tables, roll, or write your own. These tell your GM what stories you want to tell.
6. **Starting Stuff:** whatever was on you when the collapse happened. Pick an example set or write your own.
7. **Review:** check everything, then create the crawler. Every crawler also gets Heal at Rank 1.

![Establish Your Background: a background and two Skills for each stage](images/chargen-wizard-b.png)

Good to know:

- Your GM can change which Stat and background methods are allowed in the system's settings.
- The GM can swap in their own background and past tables. See [Using Your Own Tables](#using-your-own-tables) below.
- The wizard makes First Floor crawlers only. Making a crawler for the Third to Fifth Floor is done by hand for now.

## Using Your Own Tables

The GM can replace the creation wizard's tables with their own. Make a table with exactly the same name, in your world or in a world compendium, and the wizard uses yours instead of the system's table.

- **Backgrounds:** `Childhood Background Skills`, `Adolescence Background Skills`, `Career Skills`, and `Hobby Skills`.
- **Animal backgrounds:** `Animal Youth Skills`, `Animal Training Skills`, `Animal Adult Skills`, and `Animal Quirk Skills`.
- **The past:** `Past Traumas`, `Loose Ends`, and `Regrets`.

Good to know:

- Keep each background row in the same shape as the system's, naming the three Skills it offers, so the wizard can read them.
- The CrawlerForge import always checks a crawler's past against the system's own tables, not yours.

## The Character Sheet

Once your crawler is made, everything about them is on their sheet: Level, Health Bar, and Mana up top, and tabs for Combat, Inventory, Skills, Benefits, Conditions, and Details. The Combat tab has the **Attack!** button, your Stats, your Defenses, and your Hotlist.

![A Character sheet's Combat tab](images/character-sheet.png)

- **Stats** read Enhanced / Unenhanced, as on the printed sheet (p.57): "20 / 10" is 10 of your own (Race and Class included) plus 10 from gear, Spells, and Buffs. The Mod comes from the Enhanced value.
- **Move and Step** show your totals. A crawler's base is the human 20 and 10 feet; your Race, Class, gear, and Skills add to it. Hover to see where it comes from.
- **Skill Ranks** show what you roll with, gear included. Hover a Rank to see the sum, e.g. "4 (base) +1 (Enchanted Hockey Pads) = **5**".
- **Stat points** from Levels are spent in the Spend Stat Points dialog. The GM can tick **Change Freely** there to move points around however they like, to fix a mistake or build a Mob by hand. The dialog still warns when the Stats are over what the Level gives.
- **Inventory:** click an item's icon, which turns into a d20 when you hover it, to use a Potion or other consumable, or to post the item's card to chat.
  - Drag items and folders to put them in any order. Clicking a column header sorts the list instead, folders included.
  - **Junk:** Misc. Junk (p.99) is a count beside your Gold.
- **Tattoos** have their own section on the Equipment Doll, under the Accessories, with no limit on how many you wear.
  - The badges beside its heading count the Stat and Skill bonuses your tattoos give against the 2 of each the rules allow (p.228). A badge turns gold at the limit. The sheet doesn't stop you, since tattoos made in the dungeon can go past it.
  - Putting a tattoo on asks where on your body it goes: pick a body part, or **Custom** to type your own, for a tail or a third arm. Each part of the body can hold one magical tattoo (p.228). The sheet doesn't enforce it, but the tattoo's tooltip shows where it is, so the GM can check.
  - The pin button on a worn tattoo sets or changes its body part. It's gold while a tattoo has none, such as one you were wearing before this was added.
- **Skills from gear:** Gear that gives Ranks in a Skill you don't have puts that Skill on your sheet while you wear or hold it, marked with a small shirt icon. Take the gear off and it goes. If you mark it and its Advancement Check comes up, it becomes your own Skill, and the gear adds to it as usual.
- **Untrained Check:** The button at the top of the Skills tab rolls a Skill you don't have. Pick it from the list, and it's rolled at Rank 0 with Disadvantage (p.58). The list leaves out Passive Skills, which can't be tried untrained, Attack Skills, which the **Attack!** button offers with a weapon, and Skills that only a Race, Class, item, or potion can give.
- **Skills from trying:** On the first two Floors (the Tutorial Floors), rolling a Skill you don't have, untrained, adds it to your sheet at Rank 0, marked. When the GM resolves the 2-Hour Tick, you gain Rank 1 in one Skill you tried that session, chosen on a chat card, and the rest are unmarked (p.58). You can't save them for a later session. This covers the Untrained Check, Attacks with a weapon whose Skill you lack, Taunt, Shield Block, Party Checks, Command Pet, driving, and grinding. From the Third Floor on, trying a Skill untrained no longer adds it.

## Kills

The Kills section at the top of the Details tab tracks what a crawler has killed, as the HUD shows it in the books (p.17):

- **Skulls:** one for each crawler killed.
- **Golden Skulls:** one for each leaderboard (top ten) crawler killed.
- **Boss Stars:** one for each Boss killed.

The GM Toolbox's **Crawler Kill** and **Boss Kill** add these for you, or you can edit the numbers by hand. They show next to the crawler's name when someone hovers over their token: a large skull for every ten, gold skulls before white, then the stars.

## Races and Classes

Races and Classes come later, on the Third Floor. Drag one from the **Classes and Races** compendium onto the character sheet.

- Its Stat and Skill bonuses are added for you.
- Adding a Race sets your Size.
- Replacing your Race or Class makes the new one active.

### Races That Change With Day and Night

A few Races change depending on whether it's day or night. The GM sets which it is with the sun/moon toggle in the [GM Toolbox](GM-Toolbox).

- **Lajabless** (p.136):
  - By day: +5 Intelligence and half Strength, and Spells cost half the Mana.
  - By night: +5 Strength, then double Strength, and Spells cost double the Mana.
  - Mana costs round up and never drop below 1. The sheet, the Hotlist, and the roll dialog all show the cost you'll actually pay.
  - This is handled via some bespoke code, so renaming the Race will break it.
- **Night Elves** (p.134) roll Hide in Shadows with Advantage at night.

## Importing a Crawler

Characters made on CrawlerForge can be brought in instead. See [Importing](Importing#importing-from-crawlerforge).
