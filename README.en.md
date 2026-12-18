# Heptabase to Obsidian

[繁體中文](README.md)｜English

[![搬家測試](https://github.com/hansai-art/heptabase-to-obsidian/actions/workflows/test.yml/badge.svg)](https://github.com/hansai-art/heptabase-to-obsidian/actions/workflows/test.yml)

Move your Heptabase whiteboards, cards and images to Obsidian in one go, and preview everything in a browser before and after the move, with nothing to install.

![Drag a Heptabase backup into the browser and the whiteboards, cards and images show up](docs/images/demo.gif)

I (Hans Lin) built this while moving an online course out of Heptabase. The whole workspace had 19 whiteboards, 181 cards and 371 images and attachments; the course itself was 4 whiteboards and 72 cards. Every problem I hit along the way is handled in the code and written up in [docs/pitfalls.md](docs/pitfalls.md) (Traditional Chinese), so that you can get it right the first time.

> [!TIP]
> **Just want to look at your whiteboards?** Download [`tools/Heptabase離線白板檢視器.html`](tools/Heptabase離線白板檢視器.html), open it in a browser and drop your Heptabase backup zip onto it. Everything is read locally; nothing is uploaded.

## Before and after

All screenshots use real data from the course *Solo Leveling! Build Your Solo Business with ChatGPT*. The interface text is Traditional Chinese.

| Before: Heptabase | After: no-install HTML whiteboard |
|---|---|
| ![Course map in Heptabase](docs/images/before-heptabase-map.jpg) | ![Course map in the HTML viewer](docs/images/after-html-map.jpg) |
| ![Chapter 2 whiteboard in Heptabase](docs/images/before-heptabase-ch2.jpg) | ![Chapter 2 whiteboard in the HTML viewer](docs/images/after-html-ch2.jpg) |

| Obsidian: whiteboard summary note | Obsidian: card note |
|---|---|
| ![Whiteboard summary note](docs/images/obsidian-board.jpg) | ![Card note with properties and images](docs/images/obsidian-card.jpg) |

| Obsidian: home note | Obsidian: graph view |
|---|---|
| ![Home note](docs/images/obsidian-home.jpg) | ![Graph view, one cluster per whiteboard](docs/images/obsidian-graph.jpg) |

## What you get

```
output/
├─ 0-開啟白板.html      double-click to see the original whiteboard layout (Mac and Windows)
├─ 0-總覽.md            entry note for Obsidian
├─ <Whiteboard>/
│  ├─ <Whiteboard>.md   summary note: every card, text, image and connection, by section and position
│  ├─ <Card>.md         one note per card
│  └─ <Sub-whiteboard>/ nested whiteboards become sub-folders
├─ 未放上白板的卡片/     cards that are not on any whiteboard
├─ assets/              images, shared by the Markdown and the HTML
└─ _搬家紀錄/           migration report: Heptabase count vs Obsidian count for every item
```

Three rules:

1. **Nothing is lost silently.** Every card, whiteboard and image maps to the output or is listed in the report, and missing images are marked in place with a warning callout.
2. **Nothing is overwritten.** The output folder must be new or empty. Your existing vault and your backup are never touched.
3. **Markdown is the source of truth.** The HTML whiteboard is a snapshot for people without Obsidian.

## Steps

1. **Export a full backup** from Heptabase: **Settings → Backup → Export now**. If you see **Include files and images**, tick it. Don't unzip the file. A backup without images is suspiciously small (mine was 2.4 MB without images, 141 MB with them).
2. **Preview without installing anything**: open `tools/Heptabase離線白板檢視器.html` in Chrome, Edge or Arc and drop the zip onto it. Check the conversion report in the bottom-left corner.
3. **Migrate** with Python 3.8+ (standard library only):

   ```bash
   python3 scripts/migrate.py ~/Downloads/Heptabase-Data-Backup-XXXX.zip ~/Desktop/heptabase-export
   ```

   Options: `--board KEYWORD` to move only matching whiteboards (and their sub-whiteboards), `--exclude-board KEYWORD` to skip some, including their sub-whiteboards (for example Heptabase's built-in tutorial board), `--theme light`, `--title TITLE`.
4. **Read the report** in `_搬家紀錄/搬家報告.md`. The two count columns should match; anything that doesn't is explained.
5. **Open it in Obsidian**: drag the folder into your vault, or use *Open folder as vault*. Start from `0-總覽.md`.
6. **Cross-platform check** (optional): `python3 scripts/verify.py <output>` checks every link, image, filename encoding, Windows-illegal characters and path length.

Try it first with the bundled demo backup (fictional content):

```bash
python3 scripts/migrate.py examples/demo-backup.zip demo-output
```

## Using it with Claude Code

Clone this repo into your skills folder and ask Claude to move your Heptabase data to Obsidian:

```bash
git clone https://github.com/hansai-art/heptabase-to-obsidian ~/.claude/skills/heptabase-to-obsidian
```

The steps Claude follows are in [SKILL.md](SKILL.md).

## Key pitfalls

| Pitfall | Symptom | How this tool handles it |
|---|---|---|
| Backup exported without images | Every image is empty after the move | Detected up front; the report says so explicitly |
| Using only the Markdown export | Whiteboard positions, sections and connections are gone | Reads `All-Data.json`, which has every object's coordinates |
| Unzipping on Windows | Long card titles make extraction fail | Reads the zip directly |
| Duplicate image names | The backup renames `image.png` to `image 1.png`; images land on the wrong card | Matches by file ID first, then name plus file size |
| NFD vs NFC filenames | Images break after syncing between Mac and Windows | All filenames normalised to NFC |
| `/ : ? *` in titles | Files can't be created on Windows | Replaced with full-width look-alikes; note titles unchanged |
| Opening the HTML by double-click | Browsers block reading a local JSON file; blank page | Data is shipped as a `.js` file loaded by `<script>` |
| Rebuilding whiteboards in Canvas | Layout still drifts; hard to maintain | Layout lives in the HTML; Markdown holds the content |
| Links with full paths | Moving the folder breaks every link | Unique note names, bare `[[name]]` links |

## Known limitations

- The HTML viewer has been tested in Chromium-based browsers only (Chrome, Edge, Arc).
- Journals, PDF cards, AI insights and mind maps are not migrated; the report lists how many there are.
- In Obsidian, each whiteboard becomes a summary note, not a 1:1 canvas. Open the HTML for the original layout.
- Colours and underlines are kept as inline HTML, which Obsidian renders but some other editors don't.
- Heptabase's export format is undocumented. This tool was built against a September 2026 backup (Heptabase 1.112). If the format changes, please open an issue with your report attached.

## Advanced: a course package

After the move I packaged the course into a folder with just one HTML and one Markdown file at the top, so students can browse it like Heptabase. See [docs/case-study.md](docs/case-study.md) and [`examples/course-package/`](examples/course-package/). It is tailored to that course and meant as a template.

![Course package overview](docs/images/case-reader-home-light.jpg)

## License

MIT.

**Author** Hans Lin (林思翰), AI director and developer, creator of AITerms.tw and key contributor to Taiwan.md. [About](https://www.techhanlin.tw/about-en/)
