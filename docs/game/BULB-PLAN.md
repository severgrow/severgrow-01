# The bulb: plan (2026-12-31, not built, waits for the owner)

Owner: "it has to show what player needs to see so it has to be smart, on levels 1-10 should explain moves clearly, easily,
act smart and be 2027 level … ultra ambitious in its simplicity."

## Today

- Two helpers do half a job each: "?" lights a move and gives no reason; the bulb opens a window with three tabs to read.
- The window covers the lower half of the board, the part being talked about.
- 721 Grow steps of 40 simulated games: in 31% the top tip names nothing you can do ("They hold 7 tiles to your 4").
- In the first levels it is dimmed, so the newest player is helped least.

## One bulb, one tap, one answer, on the board

1. **Tap.** The room dims as in the first games. The one thing that matters now is lit: the cards, where they go, and what it
   does. Under it one short line in cream: "Three 7s. Bloom here", "This tile holds four. Guard it", "Take the 6, it cuts three".
   No window. Touch anything and it is gone; the move is still yours to make.
2. **Tap again:** the second idea, if there is a real one. Then off.
3. **Hold (right-click on a computer):** the full rules and the match record, for those who want to read.
4. **It knows when it is needed.** Dark: nothing special. Soft: there is something good you may not have seen. Warm: your home or a
   weak link is in danger. It never flashes and never spoils: it says that there is something, not what.
5. **Levels 1 to 10:** always lit; says the reason in the lesson's own words, once per idea. Later it only answers when asked.
6. **It learns you.** It counts, on the phone only, what you miss and what you have learned: a rule you use well is not explained again.
7. "?" goes; its key keeps Undo, Skip and Full map.

**Fair.** It reads only what the player can see. Practice and levels: free. Online: off in Blitz and Ranked; in normal online games it
warns of danger and explains rules, and never picks a move.

**How.** The bots already rank every move from the player's view and `intel-guide.ts` already finds dangers and cuts (0.4 ms). New: one
pure module that turns the two into a single answer with cards, tiles and a line; the first games' light and words show it. No server,
no new download of weight, nothing running while it waits.

**Judged by:** the answer is never worse than the level 5 bot's own move; every line names a card or a tile; eight-year-old wording; no
frame drawn at rest; the board is never covered.

**Order:** answer module with tests over thousands of positions; light and line on the board; the bulb's own glow; hold for rules, "?" out;
levels 1 to 10; both engines, all sizes, measurements.

## After it: three things that would show what this game is

1. **The last match, understood.** After a match one button plays the moment that decided it: ten seconds on your own board, "here you
   could have cut five". You then play that moment again from there.
2. **An opponent that grows with you.** One bot that finds the level where you win about half, and has a manner of its own on the display.
3. **The Dot remembers.** "Last time you forgot the Bloom. Not today." Display, bulb and opponent are one character, all on the phone.

Never: daily tasks, countdowns, streak guilt, random prizes.
