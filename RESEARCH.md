# Research rules

Every feature in Study Hub maps to one of these rules. A short plain-language version is in **Settings → About → Why it works**.

| # | Rule | Source | Feature |
|---|---|---|---|
| R1 | Retrieval practice beats rereading | Roediger & Karpicke 2006; Dunlosky et al. 2013; Rowland 2014 | Every mode makes her produce the answer before she sees it |
| R2 | Successive relearning: recall to a criterion, then relearn across spaced sessions | Rawson & Dunlosky 2011/2013; Dunlosky et al. 2023 | Learn mode criterion (2 first session, 1 later); box schedule |
| R3 | Don't drop items after one correct answer | Kornell & Bjork 2008 | Multiple choice never counts; typed criterion; misses come back later in the session |
| R4 | Spacing gap grows with time until the test | Cepeda et al. 2008 | Expanding gaps; exam-date compression |
| R5 | Immediate corrective feedback | Butler et al. 2007; Pashler et al. 2005 | Always show the correct answer plus a word diff after a miss |
| R6 | Mixed question formats help | Adesope et al. 2017 | Multiple choice → typed; blurt; cover-and-recite |
| R7 | Interleaving hurts definition learning | Brunmair & Richter 2019 | Per-lesson sessions by default |
| R8 | Free recall (blurting) is strong retrieval practice | Roediger & Karpicke 2006 | Blurt mode before Learn in the daily plan |
| R9 | Read–recite–review beats rereading | McDaniel, Howard & Einstein 2009 | Cover-and-recite mode over the real reviewer |
| R10 | Students over-grade partial definitions; idea-unit standards fix it | Rawson & Dunlosky 2007; Dunlosky et al. 2011 | Idea-unit checklist for long answers; overrides logged; warning if overrides exceed 30% |
| R11 | Pictures on flashcards hurt vocabulary learning | van den Broek et al. 2021 | Cards are text only; images live only in the reviewer view |
| R12 | Provided questions beat self-generated ones | Myers et al. 2023 | No "write your own card" step required (editing cards is allowed) |
| R13 | Fixed short breaks beat self-chosen breaks | Biwer et al. 2023 | Optional 25/5 focus timer |
| R14 | Sleep consolidates memory | Mazza et al. 2016; Diekelmann & Born 2010 | Exam-eve plan: tonight + morning, "no all-nighter" |
| R15 | A few choices help motivation; too many hurt | Patall et al. 2008 | Small settings screen, sensible defaults |
| R16 | Signaling, plain layout, examples next to definitions | Mayer; Schneider et al. 2018; Rawson et al. 2015 | Reviewer view keeps the house style: bold terms, key-terms line, figures beside their text, no decoration |
| R17 | Decoration inside the learning content distracts (seductive details); a pleasant, emotionally positive *frame* gives a small motivation/learning boost; disfluent fonts don't help | Rey 2012; Plass et al. 2014; Brom et al. 2018; Huff et al. 2022 | Themed frame (Toon/Arcana) with flat, high-legibility reading surfaces for all study content |

## Where each rule lives in the code

- R2, R3, R4, R14: `src/core/scheduler.ts`, `src/core/learnSession.ts`, `src/core/plan.ts`
- R5, R10: `src/core/grade.ts`, `src/core/ideaUnits.ts`, `src/ui/screens/LearnRunner.tsx`
- R6: `src/core/distractors.ts`, Learn / Blurt / Recite screens
- R7: Learn starts per lesson; "All lessons (exam rehearsal)" is opt-in
- R8: `src/core/blurt.ts`, `src/ui/screens/Blurt.tsx`
- R9: `src/ui/components/Block.tsx` (cover mode), `src/ui/screens/Recite.tsx`
- R13: `FocusTimer` in `src/ui/components/Bits.tsx`
- R16, R17: `src/themes.css`, `src/styles.css` (`.reading` surfaces), `tests/unit/contrast.test.ts`
