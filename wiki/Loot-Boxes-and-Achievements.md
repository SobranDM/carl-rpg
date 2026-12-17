# Loot Boxes and Achievements

Achievements and loot boxes work together. Awarding an achievement can (optionally) give the crawler a loot box. Opening boxes is a group activity, with everyone watching who gets what.

## Achievements

The GM makes, edits, and awards achievements in the **Achievements** window, opened from the [GM Toolbox](GM-Toolbox).

![The Achievements window](images/achievements-window.png)

Each achievement has:

- a description
- a **Reward** (e.g. "You've received a Bronze Crafter's Box!")
- a grade, Bronze to Celestial, which sets its icon and the tier of the loot box (if applicable)
- an option to give a loot box
- an optional **Category**, to group it with others in the Achievements window

Good to know:

- The list is on the left and the editor on the right. Click a category's name to collapse it; use the search box to find achievements by name or category.
- Achievements are kept in a compendium the achievements system maintains. The [rulebook import](Importing) will create the book's achievements here as well.
- GM Secrets in an achievement's description stay hidden from players.
- Tick **Pending** to show only achievements that have been awarded but whose loot box a crawler has not opened yet.
- **Export** saves every achievement in the world to a file, and **Import** adds them to another world. An achievement already there (by name) is skipped, and who was awarded what stays in the old world.

### Awarding

Award an achievement to a crawler from the Achievements window.

- The crawler's player gets a **New Achievement!** splash. An offline player will see the splash the next time they log on.
- A world setting can also post it to chat for everyone (off by default) to read.
- A Character's Details tab lists their achievements.
- To leave a character who isn't really a crawler (a game guide, say) out of the Achievements window, the GM ticks **Hide from Achievements** on that Character's Details tab. That character will stay hidden even when offline crawlers are shown in the interface.

![The New Achievement! splash](images/achievement-splash.png)

## Loot Boxes

Loot boxes live in the crawler's Inventory, behind a **Show Loot Boxes** button (p.21).

- Achievements, the Boss Kill button in the GM Toolbox, and the GM's **Give Box** in the Toolbox all award loot boxes.
- Players see a box's art and title in their inventory but cannot see the contents.
- Players can't change or delete their boxes, but the GM can prepare the contents from player inventory, in case that's easier than finding the relevant achievement.

### What's Inside

The rules are a little unclear on _exactly_ what should be inside a loot box. It gives ideas, but I had to make some decisions to flesh this out a bit based on the novels, what is given in the rulebook, and a little developer fiat. If you don't agree with some of my decisions, the tables used to generate loot boxes can be customized to your liking. See [Using Your Own Tables](#using-your-own-tables) below. By default, a loot box contains: one headline item, a consumable or two, and gold. Boxes opened on the First Floor have no gold, the same as First-Floor Mobs.

- **Bronze:** a mundane item, swapped for a weak magic item about a third of the time.
- **Silver and up:** a magic item, with bonuses in its tier's range.
- Magic items get bonuses, to a Skill the crawler actually has. The GM can change this during preparation if they want to award a skill the crawler doesn't have.
- When the loot box is opened, the information in the loot box prep is transformed into an actual item on the crawler sheet, with skill/stat bonuses or inherent spells that actually function.

### Themed Boxes

A box's theme comes from its name: "Bronze Goblin Box" is a Goblin box. For an achievement's box, that's the name in its Reward field.

Themes with their own tables so far: Goblin, Pet, Crafter's, Mechanic's, Survivor's, Lucky Bastard, and Weapon.

- A Goblin box gives explosives and things to go with them. A Pet box gives pet supplies, and so on.
- Any other theme, or no theme, uses the normal tables for its tier.
- Themed mundane items only matter for Bronze boxes, since Silver and up don't give a mundane item.
- **Weapon boxes** are the exception. From Silver up, the magic item is a weapon drawn from the Weapon Box table, with its enchantments rolled on the Enchanted Mundane Item or Weapon table. Upgrade scrolls are also possible in Weapon boxes.

### Preparing a Box Ahead of Time (GM)

The GM can decide what's in a box before it's opened or leave it to be rolled when it's opened.

- Prepare a crawler's box from their sheet (on the inventory tab), or by right-clicking the trophy from the Achievements window. This works both before or after the achievement is awarded, provided the box hasn't yet been opened.
- The **Loot Forge** is where you set the gold, quantities, and each magic item's name, slot, bonuses, image, and description. A weapon also takes Two-Handed, Armor-Piercing, and on-hit Debuffs.
- **Roll When Opened** throws away whatever you had prepared, so it's rolled randomly instead. There is a confirmation prompt, so you don't accidentally lose your hard-earned brainstorming.

![The Loot Forge](images/loot-forge.png)

### Opening Boxes Together

The GM starts a session with **Open Loot** in the Toolbox and can select who is currently opening boxes and in what order. Everyone watches the boxes open, one crawler and one box at a time.

- Each box shakes, glows, and shows what you won. All of the loot goes straight onto the sheet.
- If a player steps away or loses connection, the GM can open their boxes for them or skip that player to avoid holding up the session.

![Opening loot boxes together](images/opening-session.png)

## Treasure Chests

A Treasure Chest is loot the party finds in the world: a chest in a dungeon room, or the stash on a body. Unlike a loot box, it isn't bonded to one crawler. The party opens it together and shares it out.

Make one in the Actors sidebar as a **Treasure Chest**, then drag it onto the map.

### Filling a Chest (GM)

- Set its **Tier**, **Theme**, and **Size**. Size is how many loot boxes' worth of lucre it holds.
- **Prepare Contents** rolls it in the Loot Forge, ready to change before you save.
- Magic items come out finished, aimed at your party: a Skill bonus goes to a Skill someone in the party has, and a percentage Stat is worked out from the party's average.
- You can change any of it in the Loot Forge, or drop items onto the chest from the items sidebar or a compendium to add them.

### Opening and Sharing

- Anyone who can see the chest can **Open** it. When the chest is opened, everyone sees the contents on a chat card. Your _characters_ might lie to each other about what they found, but the _players_ cannot.
- Players can use the **Take** button or drag items onto their sheet to claim them. An item identical to one already possessed adds to that item's quantity.
- The **Take Gold** button takes some (or all) of the gold. **Split Evenly** shares it between the crawlers you pick, and what doesn't divide evenly stays in the chest for the greediest player to steal.
- The GM can change how much gold is left in an already opened chest.
- Once a chest is empty, the GM can click the **Close Chest** button to fill it again in case they want to reuse it elsewhere. Any gold left in it stays, however.

## Using Your Own Tables

You can change what boxes hold by making your own copy of a box table, with exactly the same name. The system uses yours instead of its own. The easiest way is to import the system's table from the **Roll Tables** compendium and edit your copy.

- **Your copy can live** in your world or in a world compendium. Roll tables in the world take priority over world compendiums; both take priority over the system compendiums. If several world compendiums contain a given table, the first compendium the world lists wins. This is decided by Foundry in the order they were created, not the order shown in the sidebar, so try to avoid doing this.
- Each box draws from up to three tables: **Mundane** (Bronze only), **Weak Magic** (Bronze only, about a third of the time instead of the mundane item), and **Consumables** (every tier).

### The Tables

The system ships these:

- **For every box of a tier:** `Bronze Box: Mundane`, `Bronze Box: Weak Magic`, and `<Tier> Box: Consumables` for Bronze, Silver, Gold, Platinum, Legendary, and Celestial.
- **For themed boxes:** `Goblin Box`, `Pet Box`, `Crafter's Box`, `Mechanic's Box`, `Survivor's Box`, and `Lucky Bastard Box`, each with a `: Mundane` and a `: Consumables` table, plus `Weapon Box: Mundane`.

### Which Table a Box Uses

For each draw, the system tries these names in order and uses the first one it finds:

1. `<Tier> <Theme> Box: <Kind>`, for example "Gold Crafter's Box: Consumables"
2. `<Theme> Box: <Kind>`, for example "Crafter's Box: Consumables"
3. `<Tier> Box: <Kind>`, for example "Gold Box: Consumables"

Good to know:

- At each step, your copy of the table in the world or a world compendium takes priority over the system's table. But a more specific name always wins first, so a themed box uses the system's themed table even if you've edited the plain tier table. To change what a Goblin box holds, import and change "Goblin Box: Mundane" and "Goblin Box: Consumables".
- "Crafter Box" and "Crafter's Box" are treated the same.
- **To add a new theme,** just make a table for it, such as "Adventurer Box: Consumables". Any box with that theme starts using it.
- **To make one tier's themed box different,** use the first form, such as "Gold Pet Box: Consumables".
- Only Bronze boxes draw a mundane item, so a Mundane table for Silver and up would never be used.

### Table Rows

- **A text row** becomes a simple item with that name. "Torch ×10" gives 10 Torches, and the row's description becomes the item's description.
- **A row linked to an item** (from the Gear or Consumables compendium, or your own) gives a copy of that item. Use this for anything with stats, like weapons.

### Magic Item Tables

The magic item tables are from the core rulebook. A copy in your world or a world compendium overrides them, as usual.

- `Item Type`
- `Enchanted Accessory (Jewel, Belt, Patch, Tattoo, etc.)`
- `Enchanted Clothing`
- `Enchanted Mundane Item or Weapon`
- `Something Unique`
- `Random Spells`, used for scrolls and spellbooks

A rolled magic item is named "The [thing] of the [adjective] [creator]". The thing comes from a long built-in list for each type: household objects for a Mundane Item, about a dozen things for each body slot for Clothing, and jewellery, patches, belts, cloaks, and tattoos for an Accessory. Clothing picks the body slot first, so every slot is as likely as another. The lists mix modern, fantasy, and neutral things, as the dungeon does in the books. A rolled Tattoo goes in the Tattoos, not the Accessories.
