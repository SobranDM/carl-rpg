# Importing

The system doesn't ship any rulebook art, maps, or mobs. If you own the PDFs, you can pull their content into your world. Characters made on CrawlerForge can be brought in too.

## Importing a Rulebook PDF

A GM can import a book from the system's settings, under **Import Rulebook PDF** or the Items sidebar.

![The Import Rulebook PDF window](images/import-pdf.png)

What you get:

- **Gear and Spells.** When this system's compendiums already have the item, that copy is used.
- **Mobs,** with their Attacks, Debuffs, and AI Text, organized by Floor and then by Neighborhood or Quest.
- **Achievements,** into the Achievements compendium, in a folder per book. This populates the [Achievements](Loot-Boxes-and-Achievements#achievements) interface.
- **Maps** import as gridless Scenes; select only the images you want. Map images are saved to `carl-rpg/<book>/maps/` in your Foundry Data folder.
- **Pause Banner (Princess Donut),** from the core rulebook only. The Game Paused banner becomes Princess Donut on her pillow, pulsing slowly. The image is saved to `carl-rpg/core/art/`. Without it, the banner is Foundry's own.

Good to know:

- Each book gets its own GM-only compendiums.
- Importing a book again (such as after a feature update) updates items and actors you haven't edited, but leaves changed documents as they are.
- Both the core rulebook and the Gamemaster's Toolkit are supported.
- The low-quality (LQ) edition of the PDF is **NOT** supported. The importer will reject it. This is due to some inconsistencies in the way the PDF is formatted, which causes errors in the parser.

## Importing From CrawlerForge

Use the **Import CrawlerForge** button in the Actors sidebar and pick a CrawlerForge export.

- Skills, spells, and gear are copied from this system's compendiums when names match.
- Skills and spells CrawlerForge invented come in marked "Not in rulebook" to avoid confusion.
- Gear is put on the Equipment Doll whenever possible.
- The GM gets a report of anything that didn't match with existing skills, spells, items, etc.

## Using Your Own Tables

Many of the system's Roll Tables can be replaced with your own copy:

- **Loot box and magic item tables.** See [Loot Boxes and Achievements](Loot-Boxes-and-Achievements#using-your-own-tables).
- **Character creation tables.** See [Character Creation](Character-Creation#using-your-own-tables).

The Boons table can't be replaced.
