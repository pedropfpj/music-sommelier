# Automatic previews after swipe — 2026-12-10

Build: `20261210autoplay1`.

Web discovery now selects recordings with a prepared, approved direct preview. A like or pass starts that recording during the initiating gesture, before asynchronous catalog work. Opening an embedded player no longer counts as successful autoplay.

Automatic playback stays bound to the displayed recording. Artist-only substitutes, expired authorization, stale prewarm keys, disabled-provider redirects and manual-only embeds cannot qualify. One bounded recovery can present a different eligible recording; it must update the card before starting its audio. Exhaustion preserves filters and exclusions rather than replaying an accepted/passed recording or silently changing the style.

Bandcamp’s official embedded player does not support auto-start ([Bandcamp help](https://get.bandcamp.help/en/articles/15263187-how-do-i-make-the-embedded-player-auto-start)). Manual Library/shared-recording playback remains available. The affected HOTMOOD “It’s Mood” and Oliver Dollar “Doin’ Ya Thang” entries have no approved direct alternative in this catalog, so their manual Bandcamp embeds are excluded from automatic discovery. No temporary Bandcamp stream URL was extracted or shipped.

An offline inventory of the 204 style shards and reviewed packs found 2,803 automatic-preview style entries across 167 styles; 37 styles have no known approved direct candidate. These are catalog capability counts, not a live playback audit of every recording. All 204 styles remain in the catalog. When selected filters have no new automatic preview, the interface explains that another style or filter is needed. Deezer remains disabled and the existing provider research pause remains in place.

## Validation

- The new 18-case behavioral regression covers selection, exact-source ownership, manual access, expired/stale sources, strict exhaustion, renderer success, recovery order and no replay. The previous implementation reproduces the relevant failures.
- Existing explicit-context, preview ownership, no-repeat fallback, queue, ranking, swipe liveness, viewport and pointer-capture regressions passed.
- The canonical minified bundle matches source; the discovery performance contract and all nine trusted-touch cases passed.
- A local canonical-bundle WebKit mobile guest session completed 20 alternating like/pass touches and 21 unique, source-bound direct previews. Each advanced at least three seconds without another Play. It used one initial viewport adjustment and no scrolling helper between decisions; this establishes button/audio continuity, not native iPhone layout.

The browser and published Safari simulator campaigns are recorded separately; the offline checks do not establish mobile autoplay or full-catalog audio availability.
