# Store listing pack (Google Play and the App Store)

Written 2026-12-15 for the official launch (owner: "ok do all please"). Copy each block into the store
form it names. Every answer here comes from what the game really does: the privacy policy
(`PRIVACY` in `src/strings.ts`, shown at futasaku.com/privacy) is the source. **If the policy changes,
change these answers too**, or the store pages will say something the game does not.

What the apps are, for these answers: the same game as futasaku.com, with **email-code sign-in only**
(no Google sign-in in the apps), **nothing to buy**, no ads, no tracking.

## Links every form asks for

| Field | Value |
| --- | --- |
| Website / marketing URL | https://futasaku.com |
| Privacy policy URL | https://futasaku.com/privacy |
| Account deletion URL (Google asks for it) | https://futasaku.com/delete-account |
| Support URL (Apple) | https://futasaku.com/delete-account is the help page that exists today; any page with the email works |
| Support / contact email | info@futasaku.com |
| Developer name | Patryk Socha (as the privacy policy names the person responsible) |
| App name | FUTASAKU |
| Category | Google: Games → Strategy. Apple: Games, sub-categories Strategy and Board |
| Price | Free. No in-app purchases. No ads |

## The words

### App name (both stores, 30 characters max)

```
FUTASAKU
```

### Apple subtitle (30 max)

```
Hex strategy for two players
```

### Google short description (80 max)

```
Grow your land on a hex board, keep it connected and cut your opponent off.
```

### Apple promotional text (170 max; can change without a new review)

```
Out now. One board, two players, only one keeps growing. Play 100 campaign levels, practise against the computer, or challenge a friend online.
```

### Full description (both stores; 4000 max)

```
One board. Two players. Only one keeps growing.

FUTASAKU is a strategy card game for two on a hex board. Grow out from your home, keep your land connected and cut your opponent off. Every turn is a small, sharp decision: grow, bomb or blast.

PLAY YOUR WAY
• Campaign: 100 hand-made levels in 10 chapters, from your first move to puzzles that take real thought.
• Practice: play the computer any time, even with no connection.
• Online: invite a friend with a code, or find an opponent. Take your time, or play Blitz on a short clock.
• The Planet: hold land on a shared world map and defend it from challengers.

EARN NEW LOOKS
Finish chapters of the campaign to earn new tile sets for your side of the board.

MADE TO FEEL GOOD
A clean, dark board that reads at a glance, crisp sounds and a quiet soundtrack that steps aside when you are already listening to something else.

FAIR AND PRIVATE
No ads. No tracking. Nothing to buy. Play as a guest straight away; sign in with an email code only if you want your progress on another device. You can delete your account and your data from Settings at any time.

Questions or ideas: info@futasaku.com
```

### Apple keywords (100 characters max, commas, no spaces needed)

```
hex,strategy,board game,card game,two player,territory,puzzle,tactics,duel,campaign,offline
```

(91 characters. Apple already searches the app name and category, so they are not repeated.)

### What's new (first release)

```
The first release of FUTASAKU.
```

## Google Play: Data safety form

Answer **Yes, we collect data**, **all data is encrypted in transit** (everything goes over HTTPS),
and **users can ask for their data to be deleted** (Settings → Delete my account, or the web link).
**No data is shared with third parties** (Supabase runs our server for us: Google counts a provider
that works on our behalf as not "sharing"). **No data is sold.**

| Data type (Google's name) | Collected? | Optional? | Why (Google's purposes) | Where it comes from |
| --- | --- | --- | --- | --- |
| Personal info → Email address | Yes | Yes (only when signing in) | Account management | Email-code sign-in |
| Personal info → Name | Yes | No (a made-up name is given) | App functionality | The player name, e.g. MapleFox #7QK2 |
| Personal info → User IDs | Yes | No | App functionality, Account management | The random player id |
| Location → Approximate location | Yes | Yes (only when signing in) | App functionality | The country of the connection, shown on the profile |
| Messages → Other in-app messages | Yes | Yes (only if the player chats) | App functionality | Duel and Planet chat |
| App activity → App interactions | Yes | Yes (Settings switch) | Analytics | Days the game was opened, a few first steps (visit counts) |
| App activity → Other user-generated content | Yes | No | App functionality | Online moves and results, campaign and Practice results |
| App info and performance → Crash logs | Yes | Yes (sent only on a crash or a report) | App functionality (fixing problems) | Report a problem / crash report |
| App info and performance → Diagnostics | Yes | Yes (Settings switch) | Analytics | Speed reports (no player id) |
| Device or other IDs | **No** | | | The player id is a user id, not a device id |
| Financial info, Health, Photos, Audio, Files, Calendar, Contacts, Web history | **No** | | | |

Not collected in the apps: anything from Google (Google sign-in is web only).

## Apple: App Privacy ("nutrition label")

**Tracking: No.** The app does not track anyone across other companies' apps or websites.

**Data Linked to You**

| Apple's type | Purpose (Apple's word) |
| --- | --- |
| Contact Info → Email Address | App Functionality (sign-in) |
| Identifiers → User ID | App Functionality |
| Location → Coarse Location | App Functionality (country on the profile) |
| User Content → Other User Content (chat) | App Functionality |
| User Content → Gameplay Content (moves, results, progress) | App Functionality |
| Usage Data → Product Interaction (visit days, first steps) | Analytics |
| Diagnostics → Crash Data (problem and crash reports carry the player id) | App Functionality |

**Data Not Linked to You**

| Apple's type | Purpose |
| --- | --- |
| Diagnostics → Performance Data (speed reports, no player id) | Analytics |

Do not tick Name: Apple's "Name" means a real first or last name, and the apps never ask for one (the
player name is a game handle).

## Age rating

Aim: **13+**, as the privacy policy says ("not made for children under 13").

**Google (IARC questionnaire):** category Game. Violence: none (abstract tiles; "Bomb" and "Blast"
remove tiles, no characters are hurt). Sexuality, language, drugs, gambling: none. Users can interact
or exchange content: **Yes** (chat). Shares the user's location with other users: **Yes, country only**
(answer truthfully; it is the country on the profile). Digital purchases: **No**. In **Target audience
and content**, choose **13–15, 16–17 and 18+** only, so the app is not in the Families programme, and
answer that it is not designed to appeal to children.

**Apple (age rating questions):** every content question **None**. Messaging and Chat: **Yes**.
User-Generated Content: **Yes**. Advertising: No. Gambling and contests: No. Unrestricted web access:
No. Apple then sets the rating; choose 13+ if it offers a choice.

## Notes for the reviewers (both stores)

```
FUTASAKU works without an account: open the app and tap PLAY. The first three levels teach the game by lighting what to tap.

HOW TO REACH EVERYTHING AT ONCE: modes open as a player finishes levels. To open them all straight away, tap Settings, then tap the word "Settings" at the top seven times quickly. The menu then shows Practice, Play online and Planet.

Campaign and Practice work offline; online play starts as a guest automatically. To try an online match alone, use a second device, or futasaku.com in a browser: Play online, invite a friend, and enter the code.

Sign-in is optional and uses a one-time code sent to the email you enter (no password). There is no third-party sign-in in the app, so Sign in with Apple is not required.

Chat (duels and the Planet map): rude words are filtered before a message is stored, every message can be reported, and players can be blocked. Reports are reviewed by the developer.

Account deletion: Settings → Delete my account (Delete my data for a guest). It deletes the sign-in, the email and the player's data at once. Without the app: https://futasaku.com/delete-account

Nothing is sold in the app and there are no ads.
```

Google also asks for **App access**: choose "All functionality is available without special access".

## Pictures

Taken from the game itself and sent outside the repository (screenshots and build output are never committed):

```sh
FUTA_DIST=<a futa05 build> node --import tsx scripts/store-pictures.ts <folder>
```

That makes the menu, a match, the Planet, a late game and a win at Apple's 6.9" (1320 × 2868), 6.5" (1284 × 2778)
and iPad 13" (2064 × 2752) sizes and Google's phone size (1080 × 1920); no win on the iPad. The app runs on iPads, so
Apple asks for that set too. Take them again whenever the look changes: they must show the version that is sent in.
The pictures show the look on /test/ (`ROUTE=/` takes the live one), so the matching version has to be live before
the apps are built. Also needed: the 512 × 512 Play icon (made once), and the 1024 × 500 Play feature graphic (the same
script makes it with `SIZES=play`).
