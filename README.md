# OMP × Orca Wrapped

Your AI agents review you as their boss. It is a 24 second film, made from your own numbers, with your face on the orca.

![My own review: Swarm Lord, 4.5 stars](docs/film.jpg)

```
npx github:Dylansius11/boss-review
```

A page opens on your computer. Drop in your profile picture, type your handle, save the film or the card. Saving the film took 81 seconds on my laptop, keep that tab in front.

You need [OMP](https://github.com/can1357/oh-my-pi), Node 22.13 or newer, and Chrome. [Orca](https://github.com/stablyai/orca) is optional: without it the film counts the helpers OMP started. If your numbers look old, run `omp stats` once and try again.

## Or let your agent do it

Paste this:

```
Run `npx github:Dylansius11/boss-review --json` and show me the result.
Then write four new pairs of lines about how I work, one good and one bad each,
at most 42 characters per line, using only numbers from that result.
Save them as mine.json in the shape {"lines": [["good", "bad"], ...]}
and run `npx github:Dylansius11/boss-review --data mine.json`.
```

## What it reads

- `~/.omp/stats.db`, opened read only: tokens, replies, how often you stopped one, when you write.
- `orca-stats.json`, if you have Orca: how many agents it started.

Your messages are in that first file, so this part matters. The program counts words in them and searches for four phrases: "let's go", "fix", "please" and "why". Only the counts leave the reader. No message, path, project name or key ever reaches the page, and a test plants fake secrets in every column to prove it.

The page runs on 127.0.0.1. Nothing is uploaded, there is no tracking, and there are no dependencies. The code is short enough to read first: start with `read.js`.

## How the stars work

You start at 4.5. Nobody gets 5, the last half always goes to spelling.

- Minus 1 if you stopped 5% or more of all replies.
- Minus 1 if a quarter or more of your messages came between midnight and 4 in the morning.

## Which boss are you?

The first one that fits wins.

| Boss | How you earn it |
|---|---|
| Swarm Lord | 1,000 agents or more |
| Kill Switch | you stopped 3% of all replies, and at least 50 |
| Midnight Boss | 20% of your messages came between midnight and 4 |
| Token Whale | 5 billion tokens or more |
| Caps Lock | 5% of your messages are shouting |
| The Novelist | 150 words or more per message |
| Ghost Boss | 60 replies or more for every message you send |
| New Boss | everybody else |

## Options

| Option | What it does |
|---|---|
| `--handle name` | puts your handle on the film |
| `--pic file` | uses this picture for the head |
| `--data file.json` | replaces any of the numbers or lines with your own |
| `--db file`, `--orca file` | reads the numbers from another place |
| `--json` | prints the data and stops |
| `--no-open` | does not open the browser |

## Credits

Made by [@dylanbuildss](https://x.com/dylanbuildss), a fan of both tools. This is not an official OMP or Orca project.

- The OMP and Orca icons come from their own repositories, both MIT. The names and logos belong to their makers.
- Fonts: Geist and JetBrains Mono, SIL Open Font License, texts in `web/fonts/`.
- Sound effects made with [ElevenLabs](https://elevenlabs.io).
- Everything you see is drawn in code, in the browser. MIT, see [LICENSE](LICENSE).
