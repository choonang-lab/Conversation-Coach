# CLAUDE.md: Conversation Coach

> **Read `~/app-kit/APPS.md` first** (on the owner's Mac): how the apps connect, one session per app,
> the `todo.json` contract, privacy and token rules. Update it if a change alters how apps connect.

Vanilla-JS PWA for deliberate conversation practice. **The practice happens by voice in the Claude app,
never in here**: no role-play, no API key. This app hands over the prompt, reads the result back, keeps
it, and shows what changed. Claude reviews the results weekly and writes the next lesson.

Loop: Start (copies the prompt, opens Claude) → practise → copy the result block → Paste result →
backup → weekly review → new `plan.json` → the app picks it up on opening.

## Files
- `index.html`: the app. Tabs: Practise · Progress · More. One bare inline `<script>`; other script tags carry an id.
- `sw.js` (network first, icons and title font cache first, clears only `cc-` caches), `manifest.json`, icons.
- `test-logic.js`: checks with fake data and a fake GitHub.

## Rules on every change
1. Bump two markers together: `BUILD` in index.html and `CACHE` in sw.js. The checks compare them.
2. Run `node test-logic.js` (must print ALL GREEN), then preview at phone width in light and dark.
3. **Public code: generic text only.** No names, family details, places of work or school, personal
   habits, real results or real plan text, also not in tests, comments or commit messages.
4. Personal App Kit (`~/app-kit/DESIGN.md`): domain `family`, every colour a token, no emoji, no streaks,
   no score out of 100, one primary button per card.
5. Never rename the repo once it is live: the address is where the iPhone keeps the data.
6. Publish or push only on the owner's OK.
7. Left out on purpose: people database, lesson library, reminders, streaks, voice recording.

## The result block
```
CC1 | date | scene | level | offered | picked | asked back | worked | moment | better line | line to use
```
`resultRules()` writes it into every prompt, also when a plan replaces the prompt, so the two can't drift.
`parseResult()` accepts text around it, code fences, stray line breaks, bold, escaped or full-width pipes,
"4 of 6", number words, and a pipe inside a sentence where the split is clear. It is strict about level
and counts: missing counts, or more picked than offered, mean "can't read", never a guess.
- Read: saved with its counts. `check: 'split'` = a stray pipe may have mixed the sentences; `'short'` = some were missing.
- A `CC1` block it can't read: saved as `{ok:false, raw}`; it counts as a practice and can be fixed by hand.
- Text with no block: stays in the box on the phone, saved only if the owner taps Save this (it may be anything they had copied).
- The date is trusted only if it falls in the last 60 days; otherwise it becomes the day of pasting.
- Two blocks in one text: the newest is used. Same block twice: one result (the id is a hash of the block).

## The daily three lines (v3)
```
CW1 | date | verdict 1 | they said 1 | I said 1 | verdict 2 | they said 2 | I said 2 | verdict 3 | they said 3 | I said 3 | one fix
```
`buildWit()` writes the prompt, `readWit()` reads the block. Verdicts are `laugh` (out loud, rare), `smile`, `flat`, for the
first answer only, decided before any coaching. **Don't change those definitions**: the counts are compared over time.
All three verdicts must be readable, or the block is kept as text. The raw lines are kept so the weekly review can
mark them again without looking at the saved verdict. Pasting ticks the day (the Claude app can't write to the repo itself).
Either Paste button takes either block (`blockKind()`); text with no block goes to the card it was pasted in.
It is not counted in the weekly practices. Days this week are shown, never a streak.

## Private data repo: `conversation-coach-data`
| File | Written by | Read by |
|---|---|---|
| `results.json` | the app | the app (restore, merge), Claude weekly |
| `todo.json` | the app | the Today hub |
| `plan.json` | **Claude only** | the app |
| `review.md` | **Claude only** | Claude, the owner: the full running review with its evidence |

### `plan.json`
Only `v` and `level` are required. Anything missing falls back to the built-in text.
```json
{
  "v": 1,
  "date": "2027-01-03",
  "level": 1,
  "skill": "Stay on their last point",
  "lesson": ["Line one.", "Line two."],
  "example": { "they": "What they said", "said": "What was asked (optional)", "better": "A better line" },
  "scenes": [ { "t": "Short title", "brief": "The full scene, for Claude only", "check": true } ],
  "notes": ["Personal habits and style, one per line. Go into the prompt under ABOUT ME."],
  "prompt": "",
  "note": ["The weekly assessment,", "two lines."],
  "ladder": [ { "skill": "Level 1 name", "mark": "Its mark" } ]
}
```
- `level` is a whole number 1–5. Lower levels show as Done. Only Claude moves it, on this rule: the last
  three practices reach the mark AND one real conversation shows it. Real conversations outrank practices.
- `lesson` and `note`: a string or a list of lines. Two short lines each.
- `scenes[].t` goes into the result block, so keep it short, with no `|`, and **keep it the same from week
  to week**: the app offers the scene done longest ago by matching this title. `check: true` marks the
  monthly check scene; never change that one's brief, so months can be compared.
- `prompt`: leave empty to use the built-in one. If set, it replaces everything except the result rules.
  Placeholders: `{{SKILL}}`, `{{LESSON}}`, `{{NOTES}}`, `{{SCENE}}`. Without `{{SCENE}}` the scene is added after it.
- `ladder`: all five in order, to reword a skill or adjust a mark. Leave out to keep the built-in ones.
- `wit` (optional): `{focus: "short", notes: ["…"]}`. The focus shows on the daily card; both go only into the three-lines prompt.
- `review` (optional): `{date, talk: {trend, how, good: [], gap: [], next}, wit: {the same}}`. Shows on Progress in place of `note`.
  `trend`: `early` | `up` | `steady` | `down`. Stay on `early` until there are 30 wit lines (15 against 15), or 3 voice practices
  and 3 real talks. `how` gives the counts behind the word. Two strengths and two gaps at most.
- A file the app can't use is ignored: the last good plan stays, and More says so.

### `results.json`
`{v:1, app:'conversation-coach', savedAt, results:{id:…}, talks:{id:…}, wit:{id:…}, deleted:{id:time}}` (ids start with r, t, w)
- `results`: `{date, upd, ok:true, level, scene, offered, picked, back, backOf, worked, moment, better, use, check, raw}`, or `{date, upd, ok:false, raw}`.
  `back` = times they asked back; `backOf` = out of how many, if given, else null.
- `talks` (real conversations): `{date, upd, said, asked, how:'stuck'|'okay'|'flowed'}`.
- `wit`: `{date, upd, ok:true, lines:[{v, they, me} ×3], fix, check, raw}`, or `{date, upd, ok:false, raw}`.
- Merge: missing entries are added, the newer `upd` wins, and a removal in `deleted` beats older copies.
  To correct an entry from outside, change it and set a newer `upd`.

### `todo.json`
The APPS.md contract with two items. The second is `{id:'wit', t:'Three funny lines', min:5, done}`: done today or not, never a
count or a streak; Today shows it as one row. The first is "Conversation practice", `sub` "This week: 1 of 2", and
`week {n, aim:2, days}`. The week is Monday to Sunday. `n` counts practices the same way as the Practise
tab, so two on one day make `n` 2 with one entry in `days`. `done` = practised today, or the week is full.

## GitHub backup
Same pattern as Guitar Trainer: 8 s after a change, on leaving the app, and on the first open each day.
Differences: every push first merges what GitHub holds, so an empty or older phone can't wipe it and no
"back up anyway" is needed; an unchanged `results.json` is not sent again; and before each push it checks
the repo is private. It refuses this app's own repo by name, any public repo, and a `results.json` that
isn't its own. The token is only in `cc_gh` on the phone: never in a backup, a file or an address.

## Storage keys
`cc_data` (backed up) · `cc_ui` (half-written text, picked scene) · `cc_plan`, `cc_plan_at` (last good plan) ·
`cc_gh`, `cc_gh_hash`, `cc_gh_at` · `cc_theme` · `cc_data_unread` (a copy set aside if `cc_data` can't be read).

## Frame (v2, 24 Dec 2026)
The shared App Kit frame (`~/app-kit/DESIGN.md`, Layout shell): icon-and-word tab bar, scrolling header with the app name on the first tab and the tab name elsewhere, More page in the shared order and words, a Theme switch.
