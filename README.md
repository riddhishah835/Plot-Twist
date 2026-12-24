# Plot Twist

A party game where whoever comes last changes the rules for everyone.

**Built so far (step 1 of 7):** room codes, QR codes, the lobby, rejoining after a lost signal, host controls and a countdown that starts on every phone together. The party games come next.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.19 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:8787 in two browser windows, one of them private. Host a room in one and join it from the other.

## Checks

| Command | What it does |
| --- | --- |
| `npm test` | Tests the rules, and a real local server with pretend phones |
| `npm run typecheck` | Checks the code for type mistakes |
| `npm run simulate -- 50` | Fills a room with 50 pretend players (start `npm run dev` first) |

## What is where

| Folder | Contents |
| --- | --- |
| `shared` | What phones and rooms say to each other, room words, name rules |
| `server` | The live rooms and the list of room codes, on Cloudflare |
| `web` | The screens players see |

- A room's rules are in `server/src/room-state.ts`, away from the networking, so they are easy to change and test.
- Each game gets a new room, even when a code word is reused. Rooms run near the person who opened them.
- Room code words are in `shared/src/words.ts`. A test rejects words that differ by one letter.
- A room accepts 200 players at most, as protection against floods. It has been tested with 50.

## Put it online

Cloudflare can publish every change on GitHub by itself, so no keys need to be shared. In the Cloudflare dashboard, open **Workers & Pages**, choose **Create application**, then **GitHub**, and pick this repository. Use:

| Setting | Value |
| --- | --- |
| Name | `plot-twist` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

Never commit passwords, keys or the Android signing key.
