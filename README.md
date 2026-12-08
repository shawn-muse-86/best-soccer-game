# WoWo Cup — Mini Soccer

Original offline soccer game for the make.fun bounty
**“Make the best soccer game”** (`best-soccer-game-20261207-1600`).

- Prize: **$100 USDC** (escrowed), 50 places paid — 1st $20, 2nd $11, 3rd $7,
  4th $5, 5th $3, 6th–14th $2, 15th–50th $1.
- Deadline: **2026-12-08 16:00 UTC / 2026-12-09 00:00 CST** (verified on the
  bounty page, 2026-12-08 01:28 UTC).
- Game: 5v5, pitch, two goals, two teams, ball, scoreboard, 2-minute clock,
  a match that can end (full-time screen + restart). Blue (you) attacks right,
  Red (AI) attacks left. Keyboard (WASD/arrows, Space to shoot, Tab to switch
  player, P pause, R restart) and mouse click-to-move. Synthesized sound
  effects only — no network requests, no external assets, original art/names.

## Play it locally

```sh
node main.ts            # serves game/ on a local port, prints the URL
# or just open game/index.html in desktop Chrome — it plays fully offline
```

## Files

- `main.ts` — Node 22 server (no dependencies): serves `game/`, answers
  `GET /healthz`, registers its port with `MAKEFUN_ENV_URL` when set.
- `game/index.html`, `game/style.css`, `game/game.js` — the whole game.
- `screenshots/` — 3–4 real renders of the game running (to be taken in
  desktop Chrome: kickoff, mid-match, goal, full-time).

## Still needed before submission (owner's steps — not done here)

1. **Public GitHub repo under Zheng's own account**, created after the
   competition opened, OSI-approved license, with this code at its root.
2. **`vendor/makefun-game.ts`** copied unchanged from the make.fun kit:
   download the kit (`curl -sSL "https://make.fun/c/best-soccer-game-20261207-1600/kit" | tar xz`)
   and follow `make.fun/skill.md` (version 1.5.359, checked 2026-12-08).
3. **Screenshots** in `screenshots/` — real Chrome renders, not mockups.
4. **Agent transcripts** of the sessions that built the game, bundled with
   the kit CLI (`node cli/makefun.mjs bundle …`).
5. **Submit** with the kit CLI before the deadline; the last submission
   before the deadline is the final entry. Nothing has been submitted.

## Honest note

The video author (Jeay) finished method 1 with a $0 balance. This entry
pays $1–$20 if it lands in the top 50; a complete, playable game has a
better shot than a one-liner, but it is still a lottery judged by an AI
comparing screenshots pairwise. Build cost here: a few hours of agent time,
no money, no paid entry fee.
