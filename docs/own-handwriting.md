# Your own handwriting: plan and showcase

Branch `feature/own-handwriting`. It contains a working showcase; it isn't merged into `master` yet.

## Why

"Your own handwriting" was already on sale for CHF 0.50 extra per piece, but the pen only used a stand-in font. The FAQ promised a paper template that we never built. In the tests, people wanted the cards to feel personal and not to look artificial or identical. Writing in the customer's own letters is the strongest answer to that.

## How it works for the customer

1. In the design step, pick "Your own handwriting". The writing pad opens.
2. Write each letter once between the guide lines, with a finger, a stylus or the mouse. The tab "Your note" lists only the letters this note needs (27 for the A5 sample). For bulk orders it also includes every name in the recipient list.
3. The paper preview updates after every stroke. Letters that aren't written yet show in grey, in our stand-in style.
4. If letters are still missing, checkout says so.
5. In the admin, the pen font for the order is "Customer's own handwriting", and the G-code is made as usual.

## Approach: write on screen, not on paper

| | Writing pad in the browser (chosen) | Paper template, scanned |
|---|---|---|
| What we get | The strokes themselves: exactly the paths the pen needs | A photo. The centre line of each stroke has to be traced back out of it |
| Effort for the customer | About 3 minutes, right in the order | Print, write, scan or photograph, upload, then wait for us |
| Preview | Immediately, while ordering | Only after we have processed the scan |
| Weak point | Writing with a mouse looks shaky; on glass people write a bit differently than on paper | Tracing breaks on thick or crossing lines, and the stroke order is lost |

We use the pad now and keep the paper template as a possible fallback for later.

## What the branch changes

- **Data** (`src/types.ts`): `Handwriting` stores, per character, the strokes as written. Units are pad units: 1000 wide, baseline at 0, small-letter line at 400. It sits in `look.handwriting`, so it travels with the order to the admin. 27 letters take about 6 KB.
- **`src/lib/handwriting.ts`**:
  - Character sets, and which letters a design needs.
  - Stroke clean-up: Ramer–Douglas–Peucker simplification, and a tap becomes a dot.
  - Turns the letters into a pen font, with room on both sides of each letter. It measures the real height of the small letters, so Small, Medium and Large still fit.
  - Missing letters come from the stand-in font (EMS Tech), scaled to match.
- **`src/lib/plot/layout.ts`**:
  - The text layout moved here from `font.ts`, so the shop can use it without loading all pen fonts.
  - For own handwriting, every letter gets a small seeded wobble in size (±3.5 %), slant (±1.4°) and baseline, so repeated letters are never identical.
  - Because the wobble is seeded, the preview and the G-code show exactly the same strokes.
- **`src/components/HandwritingStudio.tsx`**: the pad (pointer events become strokes), the letter strip, and the live preview.
- **`src/components/Paper.tsx`**: own handwriting is drawn as the real pen strokes (SVG), so the preview is the plot.
- **`src/lib/plot/plot.ts`, `src/pages/Admin.tsx`**: the pen font "Customer's own handwriting", plus warnings for missing letters.
- **Texts**: design page, checkout notice, confirmation page and FAQ.

## Plan

| # | Step | Status |
|---|---|---|
| 1 | Writing pad and letter data | Done (showcase) |
| 2 | Preview in the customer's letters, with the same layout as the pen | Done (showcase) |
| 3 | Pen font and G-code in the admin | Done (showcase) |
| 4 | Warnings for missing letters (design, checkout, admin) | Done (showcase) |
| 5 | Test on the A1: about 5 people write their alphabet on a phone or tablet, then plot one card each. Check size, smoothness, and pen speed on very short strokes | Open |
| 6 | A second version of frequent letters (e, n, r, s, t) that the pen takes turns with | Data model ready, UI open |
| 7 | Phone hand-off: a QR code on the computer opens the pad on the phone | Needs a backend |
| 8 | Storage and privacy: letters in the customer account on a server, consent, deletion 30 days after the last delivery | Needs a backend |
| 9 | Joined-up cursive: connecting strokes between letters | Later |
| 10 | Envelope addresses in the customer's letters | Once envelopes are plotted |

## Risks

- **Mouse writing:** it looks shaky. We recommend a phone or tablet, which step 7 makes easy.
- **Uneven letter sizes:** guide lines and the measured small-letter height help. Per-letter correction is possible later.
- **Cursive:** separate letters don't join up, so print-style writing works best for now (step 9).
- **Privacy:** handwriting can be misused like a signature. We use it only for the customer's own orders, delete it after 30 days and never ask for a signature. Privacy also came up in the tests.
- **Price:** the CHF 0.50 surcharge stays. The extra work is mostly a one-time effort per customer.

## Showcase

Try it locally:

```bash
git switch feature/own-handwriting
npm install
npm run dev
```

Open http://localhost:5173, click "Make it yours", and choose "Your own handwriting" under Handwriting.

The letters in these screenshots were written by a script: it traced a script font (EMS Allure) with a slight wobble, so the screenshots could be made automatically. In the shop you write them yourself.

**1. Halfway:** 14 of 27 letters written. The rest of the note still shows in the grey stand-in.

![Writing pad, halfway](own-handwriting/1-writing-pad-halfway.png)

**2. Every letter the note needs is written.**

![Writing pad, done](own-handwriting/2-writing-pad-done.png)

**3. Design page:** the paper shows the strokes the pen will draw. Own handwriting costs CHF 0.50 extra.

![Design page with own handwriting](own-handwriting/3-design-page.png)

**4. Admin:** the order comes with the customer's letters, the pen font is set to them, and the pen preview matches what the customer saw.

![Admin pen preview](own-handwriting/4-admin-pen-preview.png)
