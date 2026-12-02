# Marker Packs

An [axidps](https://github.com/darkharasho/axidps) plugin that loads TacO and Blish HUD marker
packs and draws their icons and trails in the game world. Packs come from the Blish HUD pack list,
or from a `.taco` / `.zip` file you already have.

![Marker Packs](media/thumb.png)

## What it does

- **Pack browser.** Lists the Blish HUD pack list, installs a pack in one click, and shows which
  installed packs have an update. Remove a pack and its markers go with it. Sort the list by most
  downloaded (the default), recently updated or name, and narrow it with the search box or a
  category button (Gathering, Raids, Festivals, ...).
- **Your axidps theme.** The windows take the theme you picked in axidps (colours, font, corners,
  compact mode, text size and the see-through background), so they sit with your other windows.
- **Markers in the world.** Icons and trails of every pack you installed show on the map you are
  on, at the size and fade distance the pack asks for. Trails follow the ground.
- **Categories.** One window lists every pack's category tree. Turn a category off and its whole
  subtree hides at once; your choices are kept between sessions. "This map only" hides categories
  with nothing on the map you are on.
- **Pack behaviors.** Markers that hide when you use them (once, daily, weekly, per character or per
  shard), markers that appear only for a profession, specialization, race, mount or festival, and
  markers tied to an achievement you have not finished all work as the pack's author set them.
- **Info bubble.** A marker with text shows it in a small bubble when you stand near it.

## Looks

Pack images are a mix of sizes, styles and quality, so the plugin can draw markers in one of
three matching themes of its own. Icons and trails each take their own choice:

- **Beacon** (the default): a coloured pin per kind of marker with a white symbol.
- **Gilded**: a dark medallion with a gold rim and an ivory symbol.
- **Glyph**: the symbol alone, outlined in the kind's colour.
- **Pack**: the pack's own images, exactly as the pack draws them.

A theme replaces the icons it recognises (waypoints, vistas, hero points, hearts, chests,
gathering, jumping puzzles and so on) and keeps the pack's image for anything else, for icons
the pack turns or enlarges, and for invisible trigger points. On trails it replaces direction
and plain trail textures, keeping the pack's colour, width and route; walls and effect textures
(fire, water, glows) stay the pack's. Trails for travel on foot, by mount, gliding or a jumping
puzzle get small badges along the way. Choose at the top of the **Markers** window: the
**Icons** and **Trails** rows; a click redraws at once and the choice is kept between sessions.

## Using it

1. Open **Marker Packs** from the axidps hub and press **Install** on a pack. **Sort** puts the most
   downloaded packs first; the search box matches a pack's name, author, description and
   categories, on both tabs, and the category buttons under it fill it in with a click. A pack is indexed once
   it is downloaded; its markers show as soon as that finishes. A pack hosted somewhere the plugin
   can't reach says so and offers **Import file...**: download it yourself and pick it there.
2. Open **Markers** to choose categories. Tick a box to show a category, untick to hide it and
   everything under it. **Packs...** opens the browser again. The map you are on, how many markers
   show and how many you used today read beside the window's title.
3. Walk up to a marker. Press **F** (the interact key) to use it: markers that hide on use
   disappear and stay hidden, daily and weekly ones come back after the reset (00:00 UTC daily,
   Monday 07:30 UTC weekly). The key also goes on to the game, so the game interacts as usual.
   Rebind it in the hub's hotkey list.

Typing in the search box needs the overlay to pass keys on to plugin windows; where it only
passes mouse clicks, the category buttons and the sort still narrow and order the list.

## Options

Beyond the key, the options are the icon and trail looks (see [Looks](#looks)). The window
states (open or folded categories, "This map only", the pack list's sort) are remembered.

## Permissions

- `world`: draws the marker icons and trails in the game world, and the info bubble.
- `files`: the plugin's own folder holds the downloaded packs, their index, your category and
  look choices, which markers you have used, and a copy of the theme art (world textures are
  drawn from there). Import file uses the file picker for a pack you choose.
- `position`: where you stand, to show markers near you and to trigger them.
- `game`: the map, shard, character and mount you are on, to pick the right markers and filters.
- `build`: your character's build feed, for the profession and specialization filters packs use.
- `gw2api`, with the GW2 API permissions `progression` and `characters`: a short-lived token made
  from your key (the plugin never sees the key itself). `progression` is read for achievement
  markers (hidden once you finish the achievement); `characters` is read for your character's
  race. Without a key those filters are simply off.

Network hosts, and what each is for:

| Host | Used for |
| --- | --- |
| `mp-repo.blishhud.com` | The Blish HUD pack list (repository index) |
| `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | Pack downloads hosted on GitHub, and their redirects |
| `fast.farming-community.eu`, `moar-loot.web.app`, `www.heinze.fr`, `www.tekkitsworkshop.net`, `cap.blishhud.com` | Pack downloads hosted by those pack authors |
| `api.guildwars2.com` | Map names in the Markers window (no token); achievement progress and character race, with your token |

A pack whose download lives on any other host isn't fetched; import it by hand instead. Nothing
leaves your machine except these requests.

## Credits

Markers and trails come from the TacO pack format, by the TacO author, and from the Blish HUD
Markers and Paths module and pack list that keep it alive. The packs belong to their authors;
this plugin only reads them. Credit and thanks to everyone who makes and shares one.

## Developing

`node --test` runs the tests of the pure logic in `lib/` (XML, pack, index, filters, behaviors,
themes, layer building, the engine, the repository list) and the category tree.
The theme art in `themes/` is rendered from SVG sources by `node dev/art/render.js`.
`node dev/preview.js` writes stubbed pages `dev/preview-*.html` (ignored by git) for a look in a
browser: serve the folder (`python3 -m http.server`) and open `dev/preview-browser.html`,
`dev/preview-categories.html` or `dev/preview-bubble.html`. Each shows the window in a mock axidps
window with a switch for every axidps theme, the see-through background, compact mode and a
larger text size. The store images in `media/` were captured from them.
