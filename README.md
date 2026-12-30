# RSC Tennis Tournament

An offline tournament tracker for club coaches. It works on phones, tablets, PCs and Macs from one copy.

## Put it online once

Phones only install an app like this from a secure (https) web address, so this folder is served with GitHub Pages: Settings, Pages, Deploy from a branch, main, / (root). Any other host for plain files works too. No server or database is needed.

## Install it on each device

Open the address once while online and check that Settings says "Saved for offline use".

- iPhone or iPad: in Safari, tap Share, then Add to Home Screen.
- Android: open the browser menu, then Install app.
- PC or Mac: in Chrome or Edge, use the install icon in the address bar. In Safari on a Mac, choose File, then Add to Dock.

After that it needs no signal. On iPhone, install first and enter players afterwards, because the installed app keeps its own data.

## Data

Players and scores stay on the device that entered them. Use Back up and Restore in Settings to keep a copy or move to another device. Clearing browser data or removing the app deletes them.

## Levels

Each player has a level: Novice, Intermediate, High Intermediate or Advanced. A shuffle only matches players of the same level, puts each level on its own courts (set in the tournament), and each level has its own standings. Team tournaments also add every level into one team score.

## Changing the app

- `engine.js` makes the match-ups and standings. `app.js` is the screens. `sw.js` handles offline use.
- After any change, raise `VERSION` in `sw.js` so installed copies pick it up the next time they are online. The app then shows "New version ready" with an Update button.
- Run the tests with `node --test tests/*.test.js`.
