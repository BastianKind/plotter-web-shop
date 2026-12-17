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

## Run it on a server (with real orders)

On GitHub Pages and with `npm run dev`, orders stay in the browser they were placed in. For the pitch, the Docker image adds a small order server (`server/server.mjs`, no dependencies): the shop and the admin run on one machine, and orders from any phone or laptop show up in `#/admin` within a few seconds.

Every push to `master` or a `feature/…` branch builds `ghcr.io/bastiankind/plotter-web-shop` (amd64 and arm64) with the "Docker image" workflow. Builds from `master` are tagged `:latest`, builds from any other branch `:dev` (the newest branch push wins). To run a branch build, change the image in the compose file to `:dev`. On the server, next to [docker-compose.yml](docker-compose.yml):

```bash
echo "ADMIN_PASSWORD=choose-one" > .env
docker compose pull
docker compose up -d
```

The shop is then at `http://<server>:8080` and the orders at `http://<server>:8080/#/admin`, behind the password. Orders are kept in `orders.json` in the `orders` volume. To update, run `pull` and `up -d` again.

- The first image push creates a **private** package. Either make it public (GitHub → Packages → plotter-web-shop → Package settings → Change visibility) or run `docker login ghcr.io` on the server with a token that can read packages.
- It's plain HTTP. For phones outside your network, put it behind a tunnel or reverse proxy with HTTPS (e.g. Cloudflare Tunnel or Caddy) instead of opening the port.
- It's made for a demo: one JSON file, one shared password, no accounts or backups. Use the example addresses, not real ones.

To try it locally: `npm run build` with `BASE_PATH=/`, then `ADMIN_PASSWORD=test npm run server` and open http://localhost:8080.

## What you can click through

- **One note:** choose the paper (A4, A5, business card), write and arrange the note, check out, see the confirmation.
- **Many copies:** the same design many times without recipients, e.g. business cards with name, business, role and logo. Pick a quantity (10–2000), get volume prices, and everything is delivered to you.
- **Bulk order:** pick "Sending to many", upload a recipient list (Excel `.xlsx` or CSV) or use the example list, write one message with `{first_name}`, and check every personal card before checkout.
- **Editor:** drag, resize (corners evenly, edges one axis) and turn text and icons on the paper, add text boxes, icons from a searchable library of 1,300+ [Iconoir](https://iconoir.com) icons (MIT license) or your own SVG (turned into one ink colour and cropped to the artwork; filled areas are hatched by the pen), undo/redo (Ctrl+Z / Ctrl+Y), zoom, alignment, handwriting style, pen and a full-size preview.
- **Your own handwriting:** write each letter once on a writing pad; the preview and the pen then use your own strokes. Plan and screenshots: [docs/own-handwriting.md](docs/own-handwriting.md).
- **Pop-ups:** help/FAQ, preview, "start a fresh design?" confirmation, tooltips, toasts.

## Admin: orders and plotting

Open **`#/admin`** (the "Admin" link in the footer). With the [order server](#run-it-on-a-server-with-real-orders), orders come from there. Without it, every order placed in the shop is kept in this browser's `localStorage` (cookies only hold ~4 KB, too little for a design). Four demo orders (A4, A5, business cards and a bulk A5 order) are seeded the first time; "Restore demo orders" brings them back.

For each order you see the customer, the order details, a status (New / Plotting / Done) and two previews: what the customer saw, and what the pen will actually draw. Bulk orders let you step through the recipients.

The export is set up for a **Bambu Lab A1 with the spring-loaded [pen holder v4](hardware/pen-holder-v4/README.md) and a Stabilo pen**, whose tip sits 4 mm below the nozzle:

- **G-code**: goes straight to the printer (SD card or Bambu Studio). No extrusion; the printer's own pause warms the nozzle to 90 °C unless you set timed pauses. Start it with the pen *parked* (held up by the park pin): it homes and probes the plate under the paper for a height mesh (the nozzle touches the plate, and a pen below it would hit first), pauses so you can pull the pin, then draws. Heights follow from the pen depth: tip touches the paper at Z = 4 + paper thickness, drawing compresses the spring 1.5 mm past that, travel lifts 2 mm. Bulk orders can go in one file that pauses for a fresh sheet between cards. Business cards can also go several to an A5 (4) or A4 (8, the part the pen reaches on the plate) sheet, with cut lines along every card edge; on their own, an option draws the card's full outline for cutting it from a bigger sheet.
- **Pen-height test**: on an A5 sheet, 19 lines that step the pen down 0.1 mm per row, from 0.8 mm above the expected touch height to 1 mm below it. Pick the best row in the admin and it sets the pen depth so the pen draws at that height. With the spring holder this is rarely needed.
- **STL**: only for holders made to be sliced with their own profile (e.g. TeQiller's A1 Plotter Module). Not for holder v4: a slicer's start G-code homes without a pause, so the pen can't be dropped.
- **SVG**: the same strokes, for checking or other plotters.

A printable [paper jig](hardware/paper-jig/README.md) puts A4, A5 and business cards in the positions the G-code expects, and the [pen holder v4](hardware/pen-holder-v4/README.md) holds the pen. The full setup is in [Set up a Bambu Lab A1 as a pen plotter](#set-up-a-bambu-lab-a1-as-a-pen-plotter). Paper position and thickness, pen offset (measure it once with the alignment frame option), pen depth, press, lift and speeds are under "Printer & pen settings" and saved in the browser; a new browser starts from the defaults in `src/lib/plot/export.ts`. Text is drawn with single-stroke pen fonts (`src/assets/plotter-fonts`, SIL OFL / Hershey licence), since the web handwriting fonts are outlines. Uploaded photos can't be drawn and are skipped with a warning. STEP export is not included: a one-layer drawing has no use for solid CAD geometry, and Bambu Studio slices STL directly.

Prices are in CHF and based on the cost calculation in [PRICING.md](PRICING.md) (paper, ink, power, machine wear, handling and margin). Card fields at checkout show fixed demo values and can't be edited.

For bulk orders, small lists can be typed straight into the table (or pasted from Excel); uploading an `.xlsx` or `.csv` file is meant for long lists.

## Set up a Bambu Lab A1 as a pen plotter

Step by step, from a plain A1 to a finished note. The admin's defaults were calibrated on our A1 with the parts below, so a second A1 built the same way should draw first time. The tests in step 4 tell you for sure.

### What you need

| Part | Where | Notes |
| --- | --- | --- |
| Bambu Lab A1 | | Any build plate. The paper jig hooks over the plate's edges. |
| Pen holder **v4** | [`hardware/pen-holder-v4`](hardware/pen-holder-v4/README.md) | Spring-loaded, with a park pin. Built on the backplate of [pen plotter v1](https://makerworld.com/en/models/3023537-pen-plotter-v1) (download it from MakerWorld). |
| 2 × M3 × 12 mm screws, 1.75 mm filament | | Pen clamp screws; two short pieces of filament hold the spring. |
| Pen, e.g. **STABILO point 88, black** | [stabilo.com](https://www.stabilo.com/com/fineliner-stabilo-point-88/88-46) | 0.4 mm fineliner with a metal-clad tip. Any 7–13 mm pen fits the clamp. |
| Paper jig | [`hardware/paper-jig`](hardware/paper-jig/README.md) | Two edge bars and an A4 front stop. |
| Magnets | | To hold the paper on the plate, placed right at the paper's edges. |
| Paper | | A4 and A5 (80 g/m², about 0.1 mm thick) and business cards (85 × 55 mm, about 0.35 mm thick). |
| SD card, or Bambu Studio | | To get the G-code onto the printer. |

### 1. Print the parts

1. **Pen holder:** build and print it as [`hardware/pen-holder-v4`](hardware/pen-holder-v4/README.md) describes (holder, sled and park pin), assemble it, mount it on the A1's toolhead and fit the pen once (nozzle at Z 4, tip resting on the plate).
2. **Paper jig:** print [`hardware/paper-jig/paper-jig-plate.stl`](hardware/paper-jig/paper-jig-plate.stl) as it comes: PLA, 0.2 mm, no supports, with a brim (the A4 stop stands on its end). You get two edge bars and the A4 front stop.

Push an edge bar against the plate edge to check the fit: the bar should lie flat on the plate.

### 2. Open the admin

Open the shop's admin at **[bastiankind.github.io/plotter-web-shop/#/admin](https://bastiankind.github.io/plotter-web-shop/#/admin)** (or `#/admin` on `npm run dev`). Orders and printer settings are saved in that browser only. A new browser starts from the defaults: pen tip 4 mm below the nozzle, press 1.5 mm, plate leveling on, paper positions matching the jig. A browser that used the v1 holder keeps its old values: click "Reset to defaults" under "Printer & pen settings".

### 3. Run a job

Every job runs the same way. The sections below say how to place each paper.

1. Place the paper with the jig, hold it down with magnets right at its edges, and **take the jig parts off**. The pen holder hangs low and would catch on them. Designs keep 10 mm from every paper edge, so the magnets are safe there. Use flat magnets: the pen travels only 2 mm above the paper.
2. In the admin, open the order and click **G-code for the A1**. Copy the file to the SD card, or in Bambu Studio use File → Import → G-code, then Print.
3. Start it with the **pen parked** (pushed up, park pin in). The printer homes, then probes the plate under the paper for about a minute. A lowered pen would hit the plate first.
4. The printer pauses with the bed forward. The nozzle is warm (about 90 °C), so keep your fingers off it. Pull the park pin: the pen drops onto its stop.
5. Press **Resume**. The printer draws, then brings the bed forward with the finished note.
6. Push the pen up and put the park pin back before the next job: the next file homes and probes again.

Bulk orders ("G-code for all … cards") and many copies ("Sheets in one G-code file", or "Cards in one G-code file" when business cards go on A5 / A4 sheets) pause between sheets. Put in the next sheet the same way (jig on, paper in, magnets, jig off) and press Resume. The pen stays in.

### 4. Test a new printer, pen or paper

Do this once on a new A1, and again after changing the pen or the paper.

**Pen height** (is the pen pressing the right amount?)

1. Place an A5 sheet (see A5 below). In the admin, open any order and click **Pen-height test (A5)**.
2. Run it like a job. It draws 19 lines, 1 cm apart, stepping the pen down 0.1 mm per line. The top lines are in the air, then lines appear and get thicker. You can stop the print once they get clearly thick.
3. Pick the best line: even from start to end, not squashed. Line n is n cm below the paper's top edge. Choose it under **Best row…** in the admin's how-to and click **Use it**.

With holder v4 the spring takes up small height errors, so this test is only needed when lines look faint or squashed. If your best line is far from the default, check how the pen was fitted (nozzle at Z 4, tip on the plate) before changing settings.

**Position** (does the drawing land where it should on the paper?)

1. Under "Printer & pen settings", tick **Also draw an alignment frame**.
2. Plot any A5 order on an A5 sheet. The frame should be 10 mm from every paper edge.
3. Measure the gaps. If the left gap is 12 mm, add −2 to pen offset X. If the front gap (the edge nearest you) is 8 mm, add +2 to pen offset Y. A4 and business cards use the same plate edges, so one correction covers all three. The defaults (X −3, Y 25) were measured on our A1 with pen holder v4.
4. Untick the frame again.

Settings you change are saved in that browser only. To make them the default for every browser, change `DEFAULT_SETTINGS` in [`src/lib/plot/export.ts`](src/lib/plot/export.ts).

### A5 notes

The A5 sheet lies portrait, with the note's top edge at the back of the printer.

1. Put one edge bar on the **left** plate edge and one on the **front** plate edge, in the middle of each edge, pushed flush.
2. Slide the sheet into the corner the two fences make. Its front-left corner sits 23 mm in from the plate's left and front edges.
3. Magnets at the paper's edges, then take both bars off.
4. Run the job (step 3).

### A4 notes

A4 (297 mm) is longer than the 256 mm plate, so it hangs about 20 mm over the front edge, resting on the A4 front stop.

1. Put one edge bar on the **left** plate edge and the **A4 front stop** on the **front** plate edge, both in the middle of the edge.
2. Lay the sheet portrait, with the note's top edge at the back, over the stop. Push it against the stop's wall at the front and the bar's fence on the left.
3. Magnets at the paper's edges, then take the bar and the stop off.
4. Run the job (step 3).

### Business cards

A card lies landscape (85 mm wide, 55 mm deep), with the card's top edge at the back, in the same corner as A5.

1. Put the two edge bars on the **left** and **front** plate edges, as for A5.
2. Slide the card into the corner the fences make.
3. Hold it with magnets at its edges. A card is small, so use small magnets right at the edges; the design keeps 10 mm clear.
4. Take both bars off and run the job (step 3).

The admin expects 0.35 mm card stock. If your cards are thicker or thinner, measure one and set "Business card paper thickness" under "Printer & pen settings". Otherwise the pen presses too hard or too lightly on cards.

### When something looks wrong

| What you see | What to do |
| --- | --- |
| Lines faint, broken, or missing | Raise "Press" by 0.5 mm. Check the park pin is out and the sled slides freely. |
| Pen tip bends, lines squashed | Lower "Press" by 0.5 mm. |
| Nothing drawn at all | Park pin still in, or the pen slipped in the clamp: refit it (nozzle at Z 4, tip on the plate). |
| Lines thin on one side of the sheet | Make sure "Level the plate under the paper" is ticked. |
| Drawing shifted on the paper | Run the alignment frame (step 4) and correct the pen offset. |
| Warning about the paper edge or the plate | The design comes within 10 mm of an edge (move the magnets), or the paper position puts pen moves off the plate. |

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
server/         order server for the Docker image (serves dist/ and /api/orders)
```

## Scripts

- `npm run dev`: start the dev server
- `npm run build`: type-check and build to `dist/`
- `npm run typecheck`: type-check only
- `npm run server`: serve `dist/` with the order server on port 8080 (`PORT`, `DATA_DIR`, `ADMIN_PASSWORD`)
