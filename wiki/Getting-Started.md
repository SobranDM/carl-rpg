# Getting Started

Install the system, make a world, and set a few options before your first session.

## Installing

In Foundry's **Game Systems** tab, choose **Install System** and paste this manifest URL:

```
https://github.com/SobranDM/carl-rpg/releases/latest/download/system.json
```

- Requires **Foundry VTT v14**.
- Updates show up in the same tab, like any other system.

## Your First World

1. Create a world using the **Dungeon Crawler Carl RPG** system.
2. If you own the rulebook PDFs, import them. See [Importing](Importing).
3. Have your players make their crawlers. Creating a new Character opens the Create Crawler wizard. See [Character Creation](Character-Creation).

## World Settings

These are in **Game Settings → Configure Settings → Dungeon Crawler Carl RPG**.

- **Phased combat:** Runs fights against Mobs in phases (Declaration, Reaction, Resolution, Crawler Actions). On by default.
  - Turn it off to use Foundry's normal turns instead. Mob Attacks then resolve as soon as they're rolled.
  - Fights between crawlers always use initiative either way.
- **Character Creation: Stats:** The Standard Array (2, 3, 4, 5, 6), rolling (1d6 in order, rerolling 1s), or let players pick which method to use.
- **Character Creation: Backgrounds:** Allow players to choose backgrounds, roll backgrounds, or select either as per their own preference.
- **Character Creation: Animal Crawlers:** Whether players are allowed to make an animal crawler.
- **Post achievements to chat:** Post achievements to chat for everyone to read. Off by default.
- **Show AI Text on Hover:** Shows AI Text when anyone hovers over a token or an AI Tooltip pin. A Mob shows its AI Text, and a crawler shows what the HUD shows in the books: their crawler number, name, kills, Level, Race, and Class. A Pet shows its name, species, Level, and owner, and a Vehicle shows its model and name, each followed by the AI Text written on its Biography tab. On by default.

Each player also has their own settings to mute the achievement, Level-up, and loot box sounds.

![The system's settings](images/settings.png)

## Where Things Are

- **The GM Toolbox** is a tool in the Token Controls on the left of the screen (GM only). See [GM Toolbox](GM-Toolbox).
- **The floor collapse timer** is the bar just above the hotbar. Each player can drag it somewhere else.
- **The compendiums** (Skills and Spells, Classes and Races, Gear, Consumables, Roll Tables) are in the Compendium sidebar.
- **Import Rulebook PDF** is in the system's settings, and also in the Items sidebar (GM only).
- **Import CrawlerForge** is a button in the Actors sidebar.
- **AI Tooltips** are map pins made with the robot tool in the Journal Notes controls or by designating an entire journal AI Text. See below.

## AI Tooltips on the Map

An AI Tooltip is a map pin that shows the System AI's comment on something, such as a door or a statue, when anyone hovers over it. It looks the same as a Mob's AI Text.

- **Making one:** Tick **AI Tooltip** in any map pin's settings or right-click a journal and select "Mark as AI Text". All future pages dragged from this journal will default to AI Text.
- **The text** comes from the linked page. A pin linked to a whole journal shows the first text page. One journal with a page per tooltip helps keep the Journal sidebar tidy.
- **Who sees it:** Everyone, without sharing the page to your players, so it won't show up in their Journal sidebar. Fog of war hides it until it comes into view, unless the pin is set to be globally visible. Players don't see the pin's label or the page's secret blocks, and can't open the page unless you share it.
- **Doors:** Place the pin beside a door, not on it. A pin on top of a door can't be hovered.
- **Turning it off:** The Show AI Text on Hover setting turns these off too. AI Tooltip pins then act like any other map pin.
