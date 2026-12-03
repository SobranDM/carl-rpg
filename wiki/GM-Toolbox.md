# GM Toolbox

The GM Toolbox is where most of the GM's actions live. Open it from the tool in the Token Controls on the left of the screen. Only the GM can see it.

![The GM Toolbox](images/gm-toolbox.png)

## Real-World Play Timer

- **Day/night toggle:** The sun or moon button sets whether it's day or night in the dungeon. Click it to switch. Lajabless, Night Elves, and Gobblin' Hogs receive appropriate changes.
  - Entirely manual; it isn't automatically set by the clock, since the book doesn't say how long a dungeon night lasts and homebrew floors might differ.
- **Start Timer:** A real-world timer for your session. At 2 hours, you get a reminder to level up Crawlers.
- **Resolve 2-Hour Tick:** Pick who's eligible. Each gains 1 Level, and their marked Skills at Rank 4 or lower roll Advancement Checks.

## Floor Progress

- **Floor + and -:** Change the current Floor. This will prompt you to start the floor timer for the new floor.
- **Collapse:** Set the time until this floor collapses, or stop it. Useful for the first floor or if you skipped starting the timer when changing floors.
- **Crawler Kill:** When one crawler kills another, the killer rolls 1d6 for Levels, adjusted by the difference in Level (p.170). The victim doesn't need a sheet: pick "Someone else" and enter their Level. Can also give the killer a Savage Box (p.88).
- **End Floor:** For everyone descending, marked Skills at Rank 5+ roll Advancement Checks, all marks are erased, and Popularity changes by Charisma.
- **Boss Kill:** Awards Levels for a Boss kill by its tier (p.170), and a Boss Box (p.22).

### The Floor Collapse Timer

Everyone sees the Floor and the time left before it collapses (pp.62-63), on a bar just above the hotbar.

- It counts down in 30-hour dungeon days.
- It follows Foundry's in-world clock, so rests, grinding, and combat move it. It works with calendar modules too.
- It turns amber in the last 30 hours and red in the last 24.
- Each floor keeps an independent timer, so a misclick can be fixed without losing the old timer.

## Downtime

- **Rest:** A Short Rest (2 hours), Long Rest (8 hours), or Full Day's Rest (30 hours), for only the characters you choose. Each shows the book's text for that rest (p.94), and moves the clock forward.
- **Mend:** Each full hour outside combat or stress gives +1 Health Bar slot and +5 Mana (p.95), and moves the clock forward.
- **Grind:** Log hours of grinding a Skill. Once enough hours build up, it rolls an Advancement Check. Players will be prompted to apply surplus hours to a new skill. Applies 1d2 levels to the lowest level Crawler, unless there is a tie.
  - Each hour past 5 needs an Endurance Check. A failed one doesn't count, and the crawler gains Fatigued (p.170).
  - Pick a Neighborhood Map or Borough Field Guide for each crawler to add its bonus hours.

Rest, Mend, and Grind each have an "Advance time" box. Untick it when those hours are already counted, such as when some crawlers rest while others grind.

## Rewards

- **Achievements:** Make, edit, and award achievements. See [Loot Boxes and Achievements](Loot-Boxes-and-Achievements).
- **Give Box:** Give crawlers an unopened loot box. Useful for miscellaneous random loot, if you missed a box, or you just feel like being a benevolent ~~god~~ AI.
- **Open Loot:** The party opens its unopened loot boxes together, one crawler at a time, so you can make an event out of it.

## Party

- **Party Check:** A Party Skill Check (p.59). Prompts for the skill, everyone rolls; if half or more succeed, the party succeeds.
- **New Scene:** Every "Once per scene" cooldown ends, for every actor in the world.
