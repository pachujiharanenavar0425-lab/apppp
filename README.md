# VoltWise (static version)

Home electricity estimator built with only **HTML, CSS and JavaScript**. No PHP, no MySQL, no server code, no libraries, no CDNs.

## What it does
- **Overview:** meter-style readout of estimated monthly kWh, estimated bill, and usage split by appliance
- **Appliances:** add, edit, delete (watts, quantity, hours/day, days/month) with a "load sample home" shortcut
- **Analysis:** ranked bar chart and cost table (per month and per year)
- **Savings lab:** reduce an appliance's daily hours and see kWh and money saved
- **History:** enter monthly bill readings, see a line chart and a next-month trend estimate (needs 3+ months)
- **Settings:** energy rate, fixed charge, currency label; CSV report, JSON backup/restore, erase data
- Installable as an app (PWA) and works offline after the first visit

Formula: `kWh = watts × quantity × hours per day × days ÷ 1000`
(Sample home: fan 18 + TV 15 + 4 LED bulbs 6.48 = 39.48 kWh.)

## Files
```
index.html            page shell
css/style.css         styles
js/app.js             all logic (data, views, charts, simulator)
manifest.webmanifest  app install info
sw.js                 offline support
icons/                app icons
```

## Run it
**Quickest:** double-click `index.html`. (Everything works except install/offline, which need http/https.)

**Local server (optional):**
```bash
python -m http.server 8000      # then open http://localhost:8000
```

## Host it (free options)
Upload the whole folder, keeping the structure, to any static host: GitHub Pages, Netlify, Cloudflare Pages, Vercel, or your existing hosting's public folder. No database or PHP setup is needed. Use HTTPS so "Install app" appears in the browser.

## Important to know
- **Data lives in each visitor's browser** (localStorage). There are no accounts and nothing is sent to a server. Data does not sync between devices. Use Settings → *Download backup* to move or keep data safe.
- Clearing site data in the browser erases it.
- Bills are simplified: one energy rate plus an optional fixed charge. Real bills often use slabs, taxes and surcharges.
- The next-month figure is a simple straight-line trend, not a trained AI model. Don't describe it as AI in a report.
- If you later want accounts or cross-device sync, you would need a backend (for example Firebase or Supabase) added to this front end.

## Turn it into a desktop or Android app
This folder is a normal web app, so the Electron and Capacitor wrappers from `VoltWise_Apps.zip` work with it: point the URL at wherever you host this version.
