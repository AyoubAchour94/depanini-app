# Store listing kit

> **DRAFT. Everything here is a proposal for the owner to confirm.** Anything that sounds legal (privacy answers, age rating, claims about verification or deletion) must be checked by the owner, and by a lawyer where it matters, before it is entered in App Store Connect or Play Console. Nothing here has been submitted.

Part of [#164](https://github.com/AyoubAchour94/depanini-app/issues/164), under [#151](https://github.com/AyoubAchour94/depanini-app/issues/151).

| File                                                      | What                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`listings.json`](listings.json)                          | Names, subtitles, keywords, short and full descriptions: 2 apps x fr / ar / en |
| [`categories-and-ratings.md`](categories-and-ratings.md)  | Category and age-rating questionnaire answers                                  |
| [`privacy-forms.md`](privacy-forms.md)                    | Draft Play data-safety form and App Store privacy label, with code references  |
| [`checklist.md`](checklist.md)                            | Store requirements: met, pending, risks                                        |
| [`contact-sheets/`](contact-sheets)                       | Small overviews of the screenshots and Play feature graphics                   |

**Nothing has been submitted to either store.** The pictures and banners are for the owner to review.

`listings.json` is the single source for the copy (fields: `appName`/`subtitle`/`keywords` for the App Store, `title`/`shortDescription`/`fullDescription` for Google Play; the App Store description is the same as `fullDescription`).

## The two apps

Both come from `apps/mobile/app.config.ts` and `apps/mobile/src/variant/variants.json`.

| Variant | On-device name  | Bundle id / package   |
| ------- | --------------- | --------------------- |
| user    | Depanini        | `com.depanini.app`    |
| driver  | Depanini Driver | `com.depanini.driver` |

The localized store names for the driver app differ (French "Depanini Dépanneur", Arabic "Depanini سائق الجرّ"). If the owner wants the home-screen name to match, that is a separate app change (localized display name), not part of this kit.

Wording: French uses "dépanneur" for the tow operator; Arabic uses "سائق الجرّ", consistent with `apps/mobile/src/i18n/locales/ar` on the `mobile/arabic-rtl` branch (PR #186). Re-check against that file once it is merged. Arabic copy is a draft and should be read by a native speaker.

## Limits check

`scripts/store-listing.test.mjs` (run by `pnpm test:scripts`) checks every field of `listings.json` against the store limits: App Store name 30, subtitle 30, keywords 100; Play title 30, short description 80, full description 4000.

```sh
node --test scripts/store-listing.test.mjs
```

## Screenshots and Play feature graphics

```sh
EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=pk.... pnpm store:shots
```

The token is a public Mapbox one (`pk.`). One command makes every picture, from the web build: it starts the Auth emulator (needs Java) and both Expo web apps on ports 9164, 4464, 4564, 8164 and 8165, runs `e2e/web/store-screenshots.spec.ts` per language and size, drops the alpha channel, compresses without loss, checks the result and stops what it started. It needs no API or database: the browser answers the API with one made-up trip (`e2e/web/store/data.ts`). The map is real Mapbox; the token is read from the environment, the apps are built with a placeholder and the real one is added to the requests as they leave the test browser, so it is written to no file. `--stub-map`, `--lang`, `--app`, `--device`, `--out` and `--sheets <dir>` help while working on them.

Output: `docs/store/screenshots/<app>/<fr|ar>/<device>/NN-name.png`, 24-bit PNG without alpha, or the same tree under `--out <dir>`. The full set is about 27 MiB, so that folder is git-ignored: generate it when you need it. Only the contact sheets in `docs/store/contact-sheets` are committed; a full run writes them again (a partial or `--stub-map` run does not). Each run checks what it made (size, format, count, weight) and fails if something is off.

| Folder          | Pixels      | Upload to                                                            |
| --------------- | ----------- | -------------------------------------------------------------------- |
| `iphone-medium` | 1206 x 2622 | App Store, iPhone with Dynamic Island (medium): the required size    |
| `iphone-large`  | 1320 x 2868 | App Store, iPhone with Dynamic Island (large)                        |
| `android-phone` | 1242 x 2208 | Google Play, phone (9:16)                                            |

Each app and language also gets `<app>/<fr|ar>/feature-graphic-DRAFT.png` (1024 x 500), Google Play's banner: the app name and subtitle from `listings.json` on the app's colour, beside the top of a real screen. No badge, price, ranking or call to action. It is a draft: the owner decides on design and wording.

No iPad pictures: the apps do not support iPad (`ios.supportsTablet` is not set).

| Customer app              | Driver app                       |
| ------------------------- | -------------------------------- |
| 1. Pickup on the map      | 1. Nearby requests               |
| 2. Naming your fare       | 2. A request: fare and counters  |
| 3. Comparing three offers | 3. The job, towing to drop-off   |
| 4. Live tracking          | 4. Earnings                      |
| 5. Trip complete, rating  |                                  |
| 6. Receipt                |                                  |

The first two carry the listing: they show what is different (the map and your own fare; requests near you and the price you choose). They are plain screens, with no frames or captions.

### Store rules used (read 2026-12-31)

- [Apple screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/): 1 to 10 per size, `.png`/`.jpg`, no alpha. Required for iPhone: Dynamic Island (medium), 1179 x 2556 or 1206 x 2622. The same page asks for Face ID (large) only when there are no Dynamic Island (large) pictures (1260 x 2736, 1290 x 2796 or 1320 x 2868). iPad 13" only if the app runs on iPad.
- [Google Play preview assets](https://support.google.com/googleplay/android-developer/answer/9866151), feature graphic: 1024 x 500, JPEG or 24-bit PNG (no alpha), required to publish. Highly recommended: keep the name and focal point towards the centre and away from the edges, no device frames, no store badges, no ranking, price or promotion wording, avoid pure white, black or dark grey. Add alt text in Play Console (up to 140 characters).
- Google Play preview assets, screenshots: 2 to 8 phone screenshots, JPEG or 24-bit PNG (no alpha), up to 8 MB, sides 320 to 3840 px, longer side at most 2.3 times the shorter; at least four at 1080 px or more to be eligible for promotion.
- [App Review Guideline 2.3.3](https://developer.apple.com/app-store/review/guidelines/): show the app in use, not the sign-in or splash screen. So no sign-in pictures (the web Apple button is only a stand-in).

`scripts/store-shots/targets.json` holds these numbers; `scripts/store-shots/check.mjs` applies them to each run, and `scripts/store-shots.test.mjs` (run by `pnpm test:scripts`) tests the checker. Re-read the pages before submitting.

### Before submitting: compare with a real phone

Both stores want pictures of the real app. These come from the web build, so install a release build on an iPhone and an Android phone and compare, screen by screen. Replace a picture with a capture from the phone where they differ noticeably.

- Status bar, notch and home indicator: the web pictures have none, so check that the top and bottom spacing looks natural.
- The map: style, labels, markers (the truck), zoom around the pins, and the place of the Mapbox logo and (i) button.
- Fonts and text: weight, line breaks, Arabic shaping and right-to-left mirroring.
- Bottom sheet heights and what each one shows without scrolling.
- Native controls: the Online switch, the headers and back arrows, text fields and keyboard.
- Confirmation dialogs and notification prompts (not in the pictures).
- The driver home has no test-location card (development builds show one; it is hidden here).
- The receipt picture may have a little empty space added under the trip so that it starts at a card.
- The map's street names come from the map style, so the French app shows Arabic names too.
