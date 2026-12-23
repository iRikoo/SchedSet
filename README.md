# SchedSet

Turns a messy class schedule into a clean one. Free, no sign-up, and your schedule stays in your browser.

By [Raiven Ramos](https://github.com/iRikoo). Part of [DirectKit](https://direct-kit.vercel.app).

## What it does

- Reads a schedule pasted from a school portal, or a photo or screenshot of a class list or weekly grid, or lets you type it in. Anything it is unsure about, it asks.
- Shows classes that overlap, and has you confirm the days and times before saving.
- Saves a phone wallpaper (PNG) or an A4 page to print (PDF), in three styles.
- Makes a link that classmates open as their own copy.

## Privacy

There is no account and no server that receives your classes. They are saved in your own browser. A photo is read on your device and is not kept. The link for classmates holds the classes in the link itself, after the `#`, which browsers don't send to the website. Anyone who has the link can read them.

## Run it

Needs Node 26.

```bash
npm install
npm run dev
```

## Check it

```bash
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

## Put it online

`npm run build` makes a plain website in `build`, which any static host can serve. `vercel.json` has the settings for Vercel.

The live address is `url` in `src/lib/site.ts`. Chat apps use it to find the picture for a link. Keep the address: links already shared stop working if it changes.
