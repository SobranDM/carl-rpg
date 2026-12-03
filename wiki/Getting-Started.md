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

- **Phased combat:** runs fights against Mobs in the book's phases (Declaration, Reaction, Resolution, Crawler Actions). On by default.
  - Turn it off to use Foundry's normal turns instead. Mob Attacks then resolve as soon as they're rolled.
  - Fights between crawlers always use initiative either way.
- **Character creation: Stats:** the Standard Array (2, 3, 4, 5, 6), rolling (1d6 in order, rerolling 1s), or let players pick.
- **Character creation: backgrounds:** choosing, rolling, or either.
- **Character creation: animal crawlers:** whether players can make an animal crawler.
- **Post achievements to chat:** off by default, so only the crawler's player sees the achievement splash.
- **Show AI Text on Hover:** shows a Mob's AI Text beside its token, and an AI Tooltip pin's text beside the pin, when anyone hovers over it.

Each player also has their own settings to mute the achievement, Level-up, and loot box sounds.

![The system's settings](images/settings.png)

## Where Things Are

- **The GM Toolbox** is a tool in the Token Controls on the left of the screen (GM only). See [GM Toolbox](GM-Toolbox).
- **The floor collapse timer** is the bar just above the hotbar. Each player can drag it somewhere else.
- **The compendiums** (Skills and Spells, Classes and Races, Gear, Consumables, Roll Tables) are in the Compendium sidebar.
- **Import Rulebook PDF** is in the system's settings, and also in the Items sidebar (GM only).
- **Import CrawlerForge** is a button in the Actors sidebar.
- **Inventory folders:** the folder button in the Inventory's header makes a folder. Drag items onto a folder to file them.
- **AI Tooltips** are map pins made with the robot tool in the Journal Notes controls. See below.

## AI Tooltips on the Map

An AI Tooltip is a map pin that shows the System AI's comment on something, such as a door or a statue, when anyone hovers over it. It looks the same as a Mob's AI Text.

- **Making one:** Tick **AI Tooltip** in any map pin's settings or right-click a journal and select "Mark as AI Text". All future pages dragged from this journal will default to AI Text.
- **The text** comes from the linked page. A pin linked to a whole journal shows the first text page. One journal with a page per tooltip helps keep the Journal sidebar tidy.
- **Who sees it:** Everyone, without sharing the page to your players, so it won't show up in their Journal sidebar. Fog of war hides it until it comes into view, unless the pin is set to be globally visible. Players don't see the pin's label or the page's secret blocks, and can't open the page unless you share it.
- **Doors:** Place the pin beside a door, not on it. A pin on top of a door can't be hovered.
- **Turning it off:** The Show AI Text on Hover setting turns these off too. AI Tooltip pins then act like any other map pin.
