# Research rules

Every feature in Study Hub maps to one of these rules. A plain-language version is in **Control Panel → About → Why it works**.

| # | Rule | Source | Feature |
|---|---|---|---|
| R1 | Retrieval practice beats rereading | Roediger & Karpicke 2006; Dunlosky et al. 2013; Rowland 2014 | Every mode makes him produce the answer before he sees it |
| R2 | Successive relearning: recall to a criterion, then relearn across spaced sessions | Rawson & Dunlosky 2011/2013; Dunlosky et al. 2023 | Learn mode criterion (2 first session, 1 later); box schedule |
| R3 | Don't drop items after one correct answer | Kornell & Bjork 2008 | Multiple choice never counts; typed criterion; misses come back later in the session |
| R4 | Spacing gap grows with time until the test | Cepeda et al. 2008 | Expanding gaps; exam-date compression |
| R5 | Immediate corrective feedback | Butler et al. 2007; Pashler et al. 2005 | Always show the correct answer plus a word diff after a miss |
| R6 | Mixed question formats help | Adesope et al. 2017 | Gizmo-style Mixed: multiple choice, typing, true/false, match, ordering, flip; blurt; cover-and-recite |
| R7 | Interleaving hurts definition learning | Brunmair & Richter 2019 | Per-lesson sessions by default |
| R8 | Free recall (blurting) is strong retrieval practice | Roediger & Karpicke 2006 | Blurt mode before Learn in the daily plan |
| R9 | Read–recite–review beats rereading | McDaniel, Howard & Einstein 2009 | Cover-and-recite mode over the real reviewer |
| R10 | Students over-grade partial definitions; idea-unit standards fix it | Rawson & Dunlosky 2007; Dunlosky et al. 2011 | Idea-unit checklist for long answers; overrides logged; warning if overrides exceed 30% |
| R11 | Pictures on flashcards hurt vocabulary learning | van den Broek et al. 2021 | Cards are text only; images live only in the reviewer view |
| R12 | Provided questions beat self-generated ones | Myers et al. 2023 | No "write your own card" step required (editing cards is allowed) |
| R13 | Systematic breaks reduce fatigue and distraction and raise concentration and motivation vs self-regulated breaks (Biwer); but Flowtime/self-regulated breaks perform as well in other samples, so flexibility matters | Biwer et al. 2023; Smits et al. 2025; Göksu et al. 2026; Mabalda et al. 2026 | Full Timer app: Research 24/6 default, 12/3, 25/5, 50/10, Flowtime, Custom; focus log |
| R14 | Sleep consolidates memory | Mazza et al. 2016; Diekelmann & Born 2010 | Exam-eve plan: tonight + morning, "no all-nighter" |
| R15 | A few choices help motivation; too many hurt | Patall et al. 2008 | Small settings screen, sensible defaults |
| R16 | Signaling, plain layout, examples next to definitions | Mayer; Schneider et al. 2018; Rawson et al. 2015 | Reviewer view keeps the house style: bold terms, key-terms line, figures beside their text, no decoration |
| R17 | Decoration inside the learning content distracts (seductive details); a pleasant *frame* can help motivation; disfluent fonts don't help | Rey 2012; Plass et al. 2014; Brom et al. 2018; Huff et al. 2022 | Classic chrome frame; plain document surfaces with a legible reading font for all study content |
| R18 | Flat UIs make clickable things slower and more error-prone to find; bevelled 3D controls are clearer affordances; skeuomorphic icons are recognised better | Burmistrov et al. 2015; Urbano et al. 2020; Shen et al. 2024 | One "Classic 2000" bevelled style, minimal icon count |
| R19 | Game elements: keep feedback and progress; never block practice when the learner struggles | Gizmo help center (mechanics); R1/R2 (retrieval must continue) | Hearts lockout turns into a break with Flashcards/Reviewer/Blurt still open; Hearts can be switched off |
| R20 | Gamification has a small-to-medium positive effect on learning when it gives clear goals, progress and feedback; points alone and punishment/competition against others help less | Sailer & Homner 2020; Bai, Hew & Huang 2020; Zeng et al. 2024 | Levels, daily goal ring, 3 daily quests, achievements; ghost race only against last-week you; no leaderboards; nothing is ever taken away |
| R21 | Feedback works when it is read: learners who process the correct answer learn more than when it flashes past | Butler, Karpicke & Roediger 2007; Hattie & Timperley 2007; Wisniewski et al. 2020 | Auto-advance off by default; Continue (Enter/Space/tap) after every answer; per-blank results |
| R22 | Cued recall of key words inside the full definition (cloze) is effective retrieval, and gradually fading more cues raises difficulty as learning grows | Rawson & Dunlosky 2011; Fiorella & Mayer 2015 (generative learning); desirable difficulties, Bjork 1994 | Definition style: green words blanked, more blanks at higher boxes; the answer is never visible (audit test) |
| R23 | Extra retrieval before the due date doesn't harm long-term retention, but very early repetitions add little spacing benefit | Cepeda et al. 2006; Kornell 2009 | Early-review rule: practice ahead any time; a card only moves up a box if at least half its gap has passed |
| R24 | Sleep after study helps retention; late-night study cuts sleep | Diekelmann & Born 2010; Okano et al. 2019 | Gentle bedtime banner after 11 pm (changeable), never a lockout |

## Where each rule lives in the code

- R2, R3, R4, R14: `src/core/memorise.ts`, `src/core/scheduler.ts`, `src/core/plan.ts`
- R5, R10: `src/core/grade.ts`, `src/core/ideaUnits.ts`, `src/apps/Learn/Round.tsx`
- R6: `src/core/questions.ts`, `src/core/highlights.ts`, `src/core/distractors.ts`
- R7: Learn starts per lesson from Today; the Start window scopes to a lesson or the whole pack
- R8: `src/core/blurt.ts`, `src/apps/Blurt/Blurt.tsx`
- R9: `src/apps/shared/Reviewer.tsx` (cover mode), `src/apps/DocumentViewer/DocumentViewer.tsx`
- R13: `src/core/timer.ts`, `src/os/timerService.ts`, `src/apps/Timer/Timer.tsx`
- R16, R17, R18: `src/styles/*.css`, `src/os/icons`, `tests/unit/contrast.test.ts`
- R19: `src/core/rewards.ts`, the "Out of hearts" dialog in `src/apps/Learn/Round.tsx`
- R20, R24: `src/core/gamify.ts`, `src/apps/Trophies/Trophies.tsx`, `src/apps/Today/Today.tsx`
- R21: `src/apps/Learn/Round.tsx` (Continue), `src/db/schema.ts` (v3 migration turns auto-advance off)
- R22: `src/core/highlights.ts`, `src/core/defcards.ts`, `src/core/audit.ts`, `tests/unit/audit.test.ts`
- R23: `scheduleAfterSession(..., { early })` in `src/core/scheduler.ts`
