# Florence-based redesign: where it stands

Branch `redesign/florence-base`, paused on 1 January 2027. Not merged. Farhan has not approved the look yet.

Done
- `platform/project-page.js`: one page design for all 17 generated project guides, based on Azizi Florence.
- `platform/project-facts.js`: reads payment stages, handover dates, collection size and photo choice from the verified record. Returns nothing when a fact is missing, so its section hides. Field names in `verified-portfolio.js` are unchanged.
- `platform/home-page.js`: new home page with photo slideshow and handover calendar.
- `public/experience.css` and `public/experience.js`: the shared look, image viewer, payment calculator, shortlist. Loaded after `platform.css` on every page.
- Sorrento, privacy, unsubscribe and investor-discovery carry the look. Florence's own files are untouched.

Next
1. Five tests still fail (442 of 447 pass). They check the old page markup: numbers 166, 184, 242, 243 and 319 in `npm test`. Read each, keep what it protects, and update it only where the design really changed. 319 expects `p.mediaGroups.floorPlans.length?` in the generator; it now lives in `project-page.js`.
2. Add tests for `project-facts.js`, and for `timeToHandover` and `stageAmount` in `experience.js`.
3. Test clicks in a browser: form submit with the two new answers (`preferred_home`, `first_request`), image viewer, shortlist, calendar filter, mobile menu.
4. Check page speed, the W Residences card image on the home page (missing in one screenshot), and keyboard use.
5. Remove the old project-page rules from `platform.css`.
6. Get Farhan's view on the preview, then open a pull request. Merging to main publishes the site.

Rules kept: no invented scarcity, counters or availability; dates are worded as developer targets; no new projects.
