# Florence-based design

The Azizi Florence page is the base design for every page Farhan's site generates. Florence's own files stay untouched and are checksum-protected.

Where things live
- `platform/project-page.js`: the one page design for all generated project guides.
- `platform/project-facts.js`: reads payment stages, handover dates, collection size and photo choice from the verified record. Returns nothing when a fact is missing, so its section hides. It depends on the field names in `platform/verified-portfolio.js`.
- `platform/home-page.js`: home page with photo slideshow and handover calendar.
- `public/experience.css` and `public/experience.js`: the shared look, countdown, image viewer, payment calculator and shortlist. Load after `platform.css`.
- `scripts/generate-platform.mjs`: every other page, the shared menu, footer and enquiry fields.
- Sorrento, privacy, unsubscribe and investor-discovery are hand-written and link the shared look themselves.

Rules
- Urgency comes only from published facts: developer target dates, payment stages and the published size of a project. No invented scarcity, visitor counts, unit availability or guaranteed returns.
- Dates are worded as developer targets, and the source and check date stay visible.
- `tests/florence-design.test.js` holds these rules.

Going back
The last version before this design is commit `ca161ea` on main. Revert the merge commit to restore it, or promote that deployment in Vercel.
