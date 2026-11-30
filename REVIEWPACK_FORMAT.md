# How to make a Study Hub review pack (`.reviewpack.json`)

Give this whole file to an AI together with your class material (slides, notes, a reviewer). Ask it to reply with **one JSON file** named `<something>.reviewpack.json`. Then in Study Hub: **Study → Import files…**.

There is **no separate setting for Cover, Blurt, Learn or the Today plan**. Every mode reads the same pack. What the modes can do depends on *which block types* the pack uses, so the "How each mode uses the pack" table below is the part that matters.

---

## Instructions for the AI (copy from here to the end)

You are making a review pack for **Allen's Study Hub**, an offline study app. Output **only valid JSON** (UTF-8, no comments, no trailing commas) matching the format below. Copy the source text **verbatim**: don't paraphrase definitions, don't invent facts, and keep Filipino and English text exactly as written (Taglish is fine). Don't add facts that aren't in the source.

### 1. Top level

```json
{
  "format": "reviewpack",
  "version": 2,
  "studyStyle": "termdef",
  "id": "pklp-term-exam",
  "title": "PKLP Term Exam Reviewer",
  "subject": "Araling Panlipunan",
  "created": "2026-11-29T08:00:00.000Z",
  "lessons": [ ... ],
  "cards": [ ... ],
  "images": {}
}
```

| Field | Rules |
|---|---|
| `format` | Always `"reviewpack"`. |
| `version` | `2` (Study Hub also still opens `1`). Version 2 allows a card with **no term** (definition only), `studyStyle`, and image `caption` + `alt`. **An older build of Study Hub refuses version 2** with "made by a newer make-reviewer": reload the app online to update. |
| `studyStyle` | Optional. `"termdef"` (term + definition), `"defonly"` (only definitions with their green words hidden, no term) or `"both"` (a card with a term alternates between the two; a card without a term is always definition only). Leave it out and the app uses his default. An older build ignores an unknown value. |
| `id` | A short lowercase slug (`a-z`, `0-9`, `-`). **Keep it the same** whenever you remake the same reviewer, so the app updates the pack and keeps progress instead of creating a copy. |
| `title`, `subject` | Plain text. |
| `created` | ISO date-time. |
| `lessons` | At least one lesson, in reviewer order. |
| `cards` | The flashcards (see section 4). Can be empty, but then Learn has nothing to quiz. |
| `images` | Optional. `{ "img1": "data:image/png;base64,..." }`. Use `{}` if there are no images. |

### 2. Lessons

```json
{ "id": "L1", "title": "Aralin 1: Ang Katipunan", "keyTerms": ["Katipunan", "Andrés Bonifacio"], "blocks": [ ... ] }
```

- `id`: short and unique (`L1`, `L2`, …). Keep the same ids when remaking the pack.
- `title`: the lesson heading exactly as in the source.
- `keyTerms`: the lesson's 5–15 most important terms. Blurt shows **only these** as cues. If it's empty, Blurt shows the lesson's card answers instead.
- `blocks`: the lesson's content, in order (section 3).

### 3. Blocks (the reviewer text)

Inline text may use markup: `**bold**`, `__underline__`, `*italic*` (they can nest, like `**__x__**`). Bold the key terms inside paragraphs, as a reviewer would.

| Block | JSON | Notes |
|---|---|---|
| Subheading | `{ "type": "h2", "text": "Mga Katangian ng Wika (3)" }` | Plain text. If the source shows how many items to recall, end the heading with the count, like `(3)` or `(4):`. **Keep that count**: Recite and Learn use it (see the next table). |
| Paragraph | `{ "type": "p", "text": "Ang **Katipunan** ay itinatag noong 1892." }` | |
| Student's note | `{ "type": "note", "text": "Itanong kay Ma'am ang halimbawa." }` | Shown in blue with a "* " in front. Don't type the "* " yourself. |
| Bullet list | `{ "type": "list", "items": [ { "text": "Arbitraryo", "level": 0 }, { "text": "walang tiyak na dahilan", "level": 1 } ] }` | `level` 0 = •, 1 = ◦ (indented). For numbered steps, write the number in the text: `"1. Pagtatatag"`. |
| **Definition list** | `{ "type": "defs", "items": [ { "term": "Dayalekto", "def": [ { "type": "p", "text": "Barayti ng wika batay sa lugar." } ] } ] }` | **The most important block.** Use it for every term + definition pair. `def` is a list of blocks (usually one `p`). |
| Table | `{ "type": "table", "firstCol": true, "head": [[{"type":"p","text":"Pinuno"}], [{"type":"p","text":"Ginampanan"}]], "rows": [ [[{"type":"p","text":"Andrés Bonifacio"}], [{"type":"p","text":"Supremo ng Katipunan"}]] ] }` | Each cell is a **list of blocks**. `head` is one header row (use `[]` for none). Put the "name" of each row in the first column and set `firstCol: true`. |
| Image | `{ "type": "image", "src": "img1", "width": 300, "caption": "Mapa ng Cebu", "alt": "Mapa ng gitnang Pilipinas na may Cebu na may marka" }` | `src` is a key in `images`; `width` is in CSS pixels at 100% zoom (it grows with Zoom). `caption` (optional) is the visible text under the picture. `alt` (optional) is a hidden description for screen readers. In version 1 packs, `alt` was the visible caption: the app still shows an old `alt` as the caption when there is no `caption`. |
| Text beside a figure | `{ "type": "side", "text": [ {"type":"p","text":"..."} ], "images": ["img1"] }` | Text on the left, picture(s) on the right. |
| Columns | `{ "type": "row", "cols": [ [ {"type":"p","text":"..."} ], [ {"type":"p","text":"..."} ] ] }` | Equal side-by-side columns without borders. |

**Optional block fields (v3):**

| Field | On | Meaning |
|---|---|---|
| `"exclude": ["blurt"]` | any block, any `defs` item, any card | Leave it out of those modes. Values: `"learn"`, `"blurt"`, `"recite"`. Example: a long table that's only for reading gets `["blurt", "recite"]`. Leave the field out to use it everywhere. |
| `"count": true` | `list` | Recite reveals the items one at a time ("how many" list), even without an `(N)` heading above it. |
| `"cover": [1]` | `table` | Columns (0-based) that start covered in Recite. |

### 4. Cards (flashcards)

```json
{ "lesson": "L1", "kind": "D", "term": "Katipunan (KKK)", "prompt": "Lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya.", "alts": ["KKK"] }
```

| Field | Rules |
|---|---|
| `lesson` | The `id` of the lesson it belongs to. |
| `kind` | `"D"` = definition card (prompt is the definition, copied verbatim). `"Q"` = question card (prompt is a question; use when there's no definition to copy). |
| `term` | **The answer he types** (in `"termdef"` packs). In a **definition-only** card (version 2) it may be `""` as long as the card has at least one `highlights` entry: the app then makes a display title from the first 5 words of the definition (used only in lists, never in a question). Otherwise: Keep it short: a term, a name, or a 1–5-word answer. Don't put the whole definition here. Parentheses are fine: `Tejeros Convention (1897)`. The app also accepts the part outside the parentheses, an acronym or year inside them, and either side of ` / ` or ` o `. |
| `prompt` | What he sees. For `D`: the definition exactly as in the reviewer. For `Q`: a clear question ending with `?`. Don't put the answer word inside the prompt. |
| `alts` | Optional extra accepted answers (other names, spellings, acronyms). |
| `highlights` | **Recommended for D cards.** 1–3 key words or short phrases (1–4 words each) copied **exactly** from the `prompt` (or the term). These are the "green words" that Learn's Definition style blanks out, like Gizmo: `"highlights": ["lihim na samahan", "kalayaan"]`. Pick the words a teacher would underline: names, numbers, the core idea. Don't pick small words like "ang" or "the". |
| `exclude` | Optional, as for blocks: `["learn"]` keeps a card out of Learn. |
| `id` | **Leave it out.** The app makes a stable id from the card's content, so progress is kept when you remake the pack. |

Make **one D card for every `defs` item**, using the **same term** text and the **same definition** text. This links the card to the reviewer: misses in Recite and Blurt then put that card back in the study plan. Add Q cards for important facts that aren't definitions: who, when, where, how many. Never invent facts.

### 5. How each mode uses the pack

| Study Hub mode | What it reads | So make sure… |
|---|---|---|
| **Document window / reviewer** | All blocks, rendered in reviewer style | the blocks follow the source's order and headings |
| **Cover** | Everything. Level 1: every green word (`highlights`) hides behind a small tap-to-reveal chip, in paragraphs, notes, list items, side text, table cells and definitions. Level 2 adds auto-picked key words to sentences with no bold. Level 3 hides every sentence. Cover side: Terms (the term is covered, and blanked inside its own definition), Definitions, Key words or Both. `list`s right after an `h2` ending in a count like `(4)` reveal one item at a time. `table` columns in `cover` start covered. Headings, captions and picture text stay visible. | **to make something hideable, give the card `highlights`** (bold is formatting only and never hides anything); every definition is a `defs` item; "how many" lists sit right under a counted `h2` |
| **Blurt** | Cues: `keyTerms` (or card terms). Facts checked: every `defs` item, every table row (first cell + the rest), and every card not already linked to a `defs` item | `keyTerms` filled in; tables have the "name" in the first column |
| **Learn** (multiple choice, typing, true/false, match, flashcards) | `cards` only (text only, no images). Wrong options come from other cards' terms in the same lesson | short `term`s, verbatim `prompt`s, enough cards per lesson (4+) for good wrong options |
| **Learn: ordering questions** | `list` blocks under a counted `h2`, or lists whose items start with `1.` `2.` …, with 3–7 items of ≤ 120 characters | ordered steps are a list in the right order |
| **Learn: Definition style (default)** | The card's `highlights`. Without them: the term if it appears in the prompt, then **bold** phrases in the linked definition. Cards with none of these are asked in Term style. | every D card has 1–3 `highlights` copied exactly from its prompt |
| **Learn: Term style / fill-in-the-blank** | The term, plus numbers, names and **bold** words in the linked `defs` definition | key words in definitions are **bold** |
| **Modes on/off** | `exclude` on blocks, `defs` items and cards | only exclude things he really doesn't need for that mode |
| **Explain** (in Learn) | The reviewer block that contains the card's definition or term | the card's prompt is copied from the reviewer text |
| **Today plan / scheduling** | Lessons and cards (progress is stored in the app, not the file) | lesson ids stay the same between versions |
| **Search** | All text | — |

### 5b. Definition-only packs (no terms)

If the source is just paragraphs of definitions with no terms, make a **definition-only** pack: `"studyStyle": "defonly"`, every card has `"term": ""`, a verbatim `prompt`, and 1–3 `highlights` copied exactly from the prompt. Learn then shows the definition with its green words hidden as numbered blanks and never asks for a term. Cover hides the green words and bold phrases. Blurt checks the green words. Put each definition in a `defs` item with `"term": ""` as well, so Cover and Explain can find it.

```json
{ "lesson": "L1", "kind": "D", "term": "", "prompt": "Lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya.", "highlights": ["1892", "kalayaan", "Espanya"] }
```

### 6. Checklist before you answer

- [ ] Valid JSON with `"format": "reviewpack"` and `"version": 2`.
- [ ] Pack `id` is a stable slug; lesson ids are `L1`, `L2`, …
- [ ] Every definition in the source is a `defs` item **and** has a matching `D` card (same term, same definition text).
- [ ] Card `term`s are short answers; `prompt`s don't contain the answer.
- [ ] Every D card has 1–3 `highlights`, each copied exactly from its `prompt`.
- [ ] Headings that say how many items to recall end with `(N)`, with the list right below.
- [ ] `keyTerms` filled for every lesson.
- [ ] Text copied verbatim; nothing invented.
- [ ] `images` is `{}` unless you were given real images as base64.

### 7. Small complete example

```json
{
  "format": "reviewpack",
  "version": 1,
  "id": "ap-katipunan",
  "title": "AP Reviewer: Ang Katipunan",
  "subject": "Araling Panlipunan",
  "created": "2026-11-29T08:00:00.000Z",
  "lessons": [
    {
      "id": "L1",
      "title": "Aralin 1: Ang Katipunan",
      "keyTerms": ["Katipunan", "Andrés Bonifacio", "Tejeros Convention"],
      "blocks": [
        { "type": "p", "text": "Ang **Katipunan** ay itinatag noong **1892** sa Tondo." },
        { "type": "h2", "text": "Mga Antas ng Kasapi (3)" },
        { "type": "list", "items": [ { "text": "Katipon", "level": 0 }, { "text": "Kawal", "level": 0 }, { "text": "Bayani", "level": 0 } ] },
        { "type": "defs", "items": [
          { "term": "Katipunan (KKK)", "def": [ { "type": "p", "text": "Lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya." } ] },
          { "term": "Tejeros Convention (1897)", "def": [ { "type": "p", "text": "Pulong kung saan nahalal si **Emilio Aguinaldo** bilang pangulo." } ] }
        ] },
        { "type": "note", "text": "Tandaan: si Bonifacio ang Supremo." }
      ]
    }
  ],
  "cards": [
    { "lesson": "L1", "kind": "D", "term": "Katipunan (KKK)", "prompt": "Lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya.", "alts": ["KKK"] },
    { "lesson": "L1", "kind": "D", "term": "Tejeros Convention (1897)", "prompt": "Pulong kung saan nahalal si Emilio Aguinaldo bilang pangulo." },
    { "lesson": "L1", "kind": "Q", "term": "Andrés Bonifacio", "prompt": "Sino ang tinaguriang Supremo ng Katipunan?", "alts": ["Bonifacio"] },
    { "lesson": "L1", "kind": "Q", "term": "1892", "prompt": "Kailan itinatag ang Katipunan?" }
  ],
  "images": {}
}
```

Note: in a card's `prompt`, write the definition as plain text, without the `**bold**` marks used in the reviewer block.
