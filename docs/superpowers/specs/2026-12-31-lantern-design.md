# Lantern: design

**Intent.** Rebuild Helios Tether's one great feeling (your weapon is a second body on a string) around a fresh idea: the lantern on the string is also your eyesight. The player asked for a new idea and styling, liked the ink-wash and cut-paper looks best, and wanted a fourth go at the one-night prototype.

**The world.** Cut-paper lands being eaten by ink. Land is layered paper with shadows that swing away from the lantern. Monsters and darkness are wet black ink. Dawn shows the whole land for the first time.

**Rules that must not be lost**
- One thumb plays everything: hold and push to fly, tap to set the lantern down or pull it back. The button does the same as the tap. Nothing else to learn.
- You see eyes in the dark before you see what owns them.
- Light shrinks all night and is refilled only by embers from burned monsters.
- Only a moving lantern burns. Set down, it lures for six seconds and burns light faster: a move, never a place to hide.
- Ink runs in the dark and drags in the light, so where the light is always matters.

**Shape.** Five nights, each with its own land, one new creature or feature, three watches and a boss. A charm (one of three) after each first clear. The Long Night is endless, with a charm each watch and a boss every third.

**Non-goals.** Currencies, shops, gauges, stat screens.

**Approaches considered**
1. Reskin Helios: cheapest, but its heat, modules and pacts fight the simplicity.
2. Replace Helios at its address: loses a working game before the new one is proven.
3. *Chosen:* a separate game in `lantern/`, same plain JavaScript and no dependencies, live beside Helios.

**Builder's calls.** The world is 560 units tall and as wide as the screen allows, so phones and desktops play alike. The simulation has no drawing or browser code, so tests and scripted players can run whole nights.

**Added in 1.1.** Fire makes the lure a real choice: paper burns, which helps you and costs the land. Lost moths are the reason to go where it is dark. A daily omen gives a reason to come back. None of them adds a control.
