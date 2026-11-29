# The Long Unmaking — content editor

**Live:** https://reigansander-cloud.github.io/unmaking-editor/ (repo: github.com/reigansander-cloud/unmaking-editor)

**Sheet:** "The Long Unmaking — Content" — https://docs.google.com/spreadsheets/d/1W_7__md1kC2KcHKbiwL2nfCqQpel9NyKeFhKnBBVd8Q/edit . Its script project is separate from the sheet (it finds the sheet by ID and installs its own edit/open triggers); the web app is deployed. The link and key are in the local, un-committed `sheet_link.js`.

A web editor for the game's content, built the same way as the Glimpses editor:

**Google Sheet** (the database) ⇄ **Apps Script web app** (`sheet/EditorApi.gs`) ⇄ **this site** (hosted on GitHub Pages).

It has a tab for each sheet (Skills, Created, Components, Characters, Adversaries, Rites, Sanctuary, Rules), and each tab has three parts:
- **List:** search and filter chips (status, family, keyword, stretch).
- **Form:** a keyword picker, a dice-slot builder (including red Story slots), effect quick-inserts and a picture picker.
- **Live preview:** shows the row the way the game draws it.

Edits save to the sheet a moment after you stop typing and mark the row **Update**. Each row also shows whether it's in the game yet, and which reading of its effect the game uses.

Without a link, **Browse without a sheet** opens the built-in snapshot. Any edits you make then stay in your browser.

## One-time setup (done for this project — kept for reference)

1. **Make the sheet.**
   1. Upload `The_Long_Unmaking_Content.xlsx` to Google Drive.
   2. Open it with Google Sheets, then **File → Save as Google Sheets**.
2. **Add the scripts.**
   1. In the sheet, open **Extensions → Apps Script**.
   2. Replace `Code.gs` with `sheet/Code.gs`.
   3. Add a file named `EditorApi` and paste in `sheet/EditorApi.gs`.
   4. Save, then reload the sheet. An **Unmaking** menu appears.
3. **Run Unmaking → Set up for the editor.** This adds:
   - a Status column with a dropdown (Good / Update / Delete / Idea) to every tab;
   - an **Art** column on Skills, so each Skill keeps its picture when rows move.
4. **Deploy the web app.**
   1. **Deploy → New deployment → Web app**.
   2. Set **Execute as: Me** and **Who has access: Anyone**, then **Deploy** and allow access.
5. **Link the editor.**
   1. In the sheet, choose **Unmaking → Editor link and key**.
   2. In the editor, press ⚙ and paste the link and the key.
   3. Optional: to fill the link in automatically on your computer, copy `sheet_link.example.js` to `sheet_link.js` and add them there. `sheet_link.js` is never committed, because the key grants write access.
6. **Put the site online.** Done: this folder is the `unmaking-editor` repo, served by GitHub Pages from `main`. To update the live site, commit here and run `git push`.

## Getting sheet changes into the game

The game never reads the sheet by itself; this is the same rule as Glimpses.

To bring changes in:
1. Ask Claude to **"implement the sheet"**, or run **Pull Sheet Into Game.bat**.
2. That pulls every tab through the web app into `Unmaking.Core/Content/content.json`, using the link and key from `sheet_link.js`.
3. New or changed effects still need a line in `effects.txt`. The validator lists any row that has none.
4. After implementing, run `node TheLongUnmaking/Tools/build_editor.mjs`. This refreshes the editor's snapshot, its "in the game" badges, and any new art.

## Files
| File | What it is |
|---|---|
| `index.html`, `editor.js`, `render.js`, `editor.css` | The site. |
| `editor_data.js` | Content snapshot and effect mapping. Built by `Tools/build_editor.mjs`. |
| `art/` | Web-sized pictures. Built by `Tools/build_editor.mjs`. |
| `sheet/Code.gs`, `sheet/EditorApi.gs` | The Apps Script for the sheet. |
| `serve.mjs` | Try the editor locally: `node serve.mjs`, then open http://localhost:8737. |
