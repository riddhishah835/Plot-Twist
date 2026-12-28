# Plot Twist

A party game for phones where whoever comes last changes the rules for everyone. It runs in the browser and as an Android app.

A cup is 3, 5 or 8 games. Random party games earn cup points, last place adds a twist after each one, and the best players meet in the final.

| Game | Players | What happens |
| --- | --- | --- |
| Wrong Question | 3+ | One player was asked something else. Spot who |
| Fake Friend | 4+ | Everyone answers as one friend, who writes the truth |
| Who Ate the Cake? | 5+ | Thieves strike at night, everyone argues in the morning |
| Sabotage Sketch | 5+ | Drawings pass round while a saboteur sneaks something in |
| Worst Alibi | 3+ | The final. The silliest excuse wins the cup |

There are also teams, eight twists, three themes, chat, GIF attacks with shields, a scoreboard for a TV at `/tv/CODE`, and an admin panel at `/admin`.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.19 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:8787 in three browser windows that don't share cookies, such as a normal window, a private one and another browser. Host a room in one and join it from the others.

To use the admin panel locally, first make a file called `.dev.vars` containing `ADMIN_PASSWORD=` and at least 12 characters.

| Command | What it does |
| --- | --- |
| `npm test` | Tests the rules, and a real local server with pretend phones |
| `npm run typecheck` | Checks the code for type mistakes |
| `npm run simulate -- 50` | Plays a whole cup with 50 pretend players (start `npm run dev` first) |

## Put it online

Cloudflare can publish every change on GitHub by itself, so no keys need to be shared. In the Cloudflare dashboard, open **Workers & Pages**, choose **Create application**, then **GitHub**, and pick this repository. Use:

| Setting | Value |
| --- | --- |
| Name | `plot-twist` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

For the admin panel, open the Worker's **Settings**, then **Variables and Secrets**, and add a secret called `ADMIN_PASSWORD` with at least 12 characters. The panel stays shut without it.

## Make the Android app

1. On GitHub, open **Settings**, **Secrets and variables**, **Actions**, **Variables**. Add `SITE_URL` with the game's address, such as `https://plot-twist.example.workers.dev`.
2. Run `sh mobile/make-key.sh` once and follow what it says. It makes the key that lets new versions install over old ones. Skip it for a first try: the app is then signed with a throwaway key.
3. Open the **Actions** tab, choose **Android app**, then **Run workflow**. The APK appears under **Releases** a few minutes later.

Screens and code inside the app change only with a new APK. Themes, prompts, twists and settings come from the admin panel at once.

## What is where

| Folder | Contents |
| --- | --- |
| `themes` | Prompts, twists and settings the game ships with, as plain data |
| `shared` | What phones and rooms say to each other, and checks on content |
| `server` | Live rooms, room codes and the admin panel's data, on Cloudflare |
| `web` | The screens, the TV scoreboard and the admin panel |
| `mobile` | The Android wrapper around `web` |

- How a cup runs is in `server/src/game/cup.ts`, with each party game in its own file beside it. A new game is one file that fills in `PartyGame` from `state.ts`, plus its screens.
- Every phone is sent only what its player may know, so secrets can't be found by looking at the traffic.
- A room's other rules are in `server/src/room-state.ts`, away from the networking, so they are easy to change and test.
- The admin panel edits a draft. Publishing makes it live for new cups, and any of the last 30 versions can be brought back.
- Players' own GIFs are redrawn and checked for flashing on their phone, seen only in their room, and deleted with it.
- New rooms pause when today's free Cloudflare requests are 90% used, so games already running can finish.

Never commit passwords, keys or the Android signing key.
