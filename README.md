# plotter web shop

Clickable prototype of the plotter web shop, built for the M241/M245 user tests and the "Höhle der Löwen" pitch. Customers write a note, and a machine writes it on paper with a real pen. Nothing is ordered, sent or charged.

**Live:** https://bastiankind.github.io/plotter-web-shop/

Every push to `master` builds the site and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). The repo's Pages source has to be set to **GitHub Actions** once in Settings → Pages.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## What you can click through

- **One note:** choose the paper (A4, A5, business card), write and arrange the note, check out, see the confirmation.
- **Many copies:** the same design many times without recipients, e.g. business cards with name, business, role and logo. Pick a quantity (10–2000), get volume prices, and everything is delivered to you.
- **Bulk order:** pick "Sending to many", upload a recipient list (Excel `.xlsx` or CSV) or use the example list, write one message with `{first_name}`, and check every personal card before checkout.
- **Editor:** drag and resize text and icons on the paper, add text boxes, icons from a searchable library of 1,300+ [Iconoir](https://iconoir.com) icons (MIT license) or your own SVG, undo/redo (Ctrl+Z / Ctrl+Y), zoom, alignment, handwriting style, ink colour and a full-size preview.
- **Pop-ups:** help/FAQ, preview, "start a fresh design?" confirmation, tooltips, toasts.

## Admin: orders and plotting

Open **`#/admin`** (the "Admin" link in the footer). There is no backend yet, so every order placed in the shop is kept in this browser's `localStorage` (cookies only hold ~4 KB, too little for a design). Three demo orders are seeded the first time; "Restore demo orders" brings them back.

For each order you see the customer, the order details, a status (New / Plotting / Done) and two previews: what the customer saw, and what the pen will actually draw. Bulk orders let you step through the recipients.

The export is set up for a **Bambu Lab A1 with the rigid, screw-in [pen plotter v1](https://makerworld.com/en/models/3023537-pen-plotter-v1) holder and a Stabilo pen**, whose tip sits 2.3 mm below the nozzle when fitted with the v1 pen spacer (found with the pen-height test):

- **G-code**: goes straight to the printer (SD card or Bambu Studio). No extrusion; the printer's own pause warms the nozzle to 90 °C unless you set timed pauses. Start it *without* the pen fitted: it homes and probes the plate under the paper for a height mesh (the nozzle touches the plate, and a pen below it would hit first), pauses so you can screw the pen in, then draws. Heights follow from the pen depth: tip touches the paper at Z = 2.3 + paper thickness, drawing presses 0.3 mm past that, travel lifts 2 mm. Bulk orders can go in one file that pauses for a fresh sheet between cards.
- **Pen-height test**: on an A5 sheet, 19 lines that step the pen down 0.1 mm per row, from 0.8 mm above the expected touch height to 1 mm below it. Pick the best row in the admin and it sets the pen depth so the pen draws at that height, so the pen doesn't have to sit at an exact depth.
- **STL**: only for spring-loaded holders sliced with their own profile (e.g. TeQiller's A1 Plotter Module); with a rigid holder a slicer's 0.2 mm first layer would drive the pen into the bed.
- **SVG**: the same strokes, for checking or other plotters.

A printable [paper jig](hardware/paper-jig/README.md) puts A4, A5 and business cards in the positions the G-code expects. Paper position and thickness, pen offset (measure it once with the alignment frame option), pen depth, press, lift and speeds are under "Printer & pen settings" and saved in the browser; a new browser starts from the defaults in `src/lib/plot/export.ts`. Text is drawn with single-stroke pen fonts (`src/assets/plotter-fonts`, SIL OFL / Hershey licence), since the web handwriting fonts are outlines. Uploaded photos can't be drawn and are skipped with a warning. STEP export is not included: a one-layer drawing has no use for solid CAD geometry, and Bambu Studio slices STL directly.

Prices are in CHF and based on the cost calculation in [PRICING.md](PRICING.md) (paper, ink, power, machine wear, handling and margin). Card fields at checkout show fixed demo values and can't be edited.

For bulk orders, small lists can be typed straight into the table (or pasted from Excel); uploading an `.xlsx` or `.csv` file is meant for long lists.

## Stack

React 18, TypeScript and Vite. No UI library: styles live in `src/styles`, colours come from the plotter logo (`tokens.css`).

```
src/
  pages/        one file per step (ChoosePaper, Recipients, Design, Checkout, ThankYou), plus Admin
  components/   paper rendering, editor, dropdown, modal, tooltip, toast, header
  state/shop.tsx  all order state in one reducer, including undo/redo
  lib/          pricing, dates, CSV/Excel import, placeholder handling, drag maths, stored orders
  lib/plot/     design → pen strokes (fonts, SVG paths), G-code / STL / SVG export
  data/         paper formats, handwriting styles, starter designs, example recipients
```

## Scripts

- `npm run dev`: start the dev server
- `npm run build`: type-check and build to `dist/`
- `npm run typecheck`: type-check only
