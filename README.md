# Word Guess Daily

Live site: [https://peterkuo.github.io/word-guess-daily/](https://peterkuo.github.io/word-guess-daily/)

A clean, ad-free 5-letter English word guessing game built for phones, tablets, and desktop browsers. Works offline with zero trackers beyond anonymous online page-view counting.

## Features

- **Daily puzzle**: Everyone worldwide gets the same 5-letter word each calendar day (deterministic seeded shuffle) with a countdown to the next word.
- **Unlimited Practice**: Play as many random words as you like (avoids repeating your last 100 words), with two-step reveal protection if you get stuck.
- **Curated offline dictionary**: Built-in 2,200+ everyday answer words and 3,500+ total valid guesses, plus an optional relaxed mode in Help → Preferences.
- **Physical & on-screen keyboards**: Full color state sync (`correct` > `present` > `absent`), accurate two-pass duplicate letter evaluation, and smooth tile flip animations (respects `prefers-reduced-motion`).
- **Accessible & focused**: High-contrast colorblind mode (orange/blue), optional Hard Mode, English & Traditional Chinese (Taiwan) UI, spoiler-free emoji grid sharing, guess distribution bars, and a 30-game streak trend curve.
- **Zero ads, zero login**: Everything is saved locally in your browser.

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/word-guess-daily/`. The request uses a fixed title and a random cache buster, excluding URL parameters, fragments, guesses, and actions. Local previews, offline launches, and downloaded HTML files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy — use **? → Check for updates and install** to upgrade it. Both modes can use their last complete copy offline.

Press **Ctrl+S** / **⌘S** or open **? → Download offline HTML** to save a fixed standalone HTML file that never updates itself automatically, even when online.

- **iPhone / iPad**: Open in Safari → tap **Share** → **Add to Home Screen** → **Add**.
- **Android**: Open in Chrome → tap **⋮** → **Install** or **Add to Home screen**.

## Version history

Open **?** and expand **Version history** while online to open or download earlier releases in isolated tabs.

## Development

Requires Node.js 22.15+ (or 24+) and Git.

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

All 18 localized catalog names live in `tools/directory-names.json`. The UI currently ships in English and Traditional Chinese (`Beta` release); additional interface languages are planned before removing the Beta badge.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md) · [Public directory](https://peterkuo.github.io/webApps/)
