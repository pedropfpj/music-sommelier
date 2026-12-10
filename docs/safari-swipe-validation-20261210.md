# Safari swipe position

Curti and Não curti could recenter the discovery section after the listener had already positioned the card. On mobile this moved the card and pushed its buttons toward Safari's toolbar. Unforced result-panel scrolling now stops while web swipe feedback is active. First-listen navigation, explicit forced scrolling and packaged native behavior retain their existing handling. Ranking, catalog data and playback selection are unchanged.

The browser regression used a real WebKit touch tap on a hit-tested button, with the card already positioned and both buttons visible. The original scroll method was observed without replacing its behavior. The previous source moved the card by 200 pixels and put the controls outside the viewport. The candidate recorded no native scroll request and preserved the position. Both versions selected the same next recording, stored one Like and released the controls. This diagnostic used catalog/selection fixtures and blocked provider requests; it is not an audio test.

Candidate validation:

- `node scripts/test-swipe-viewport.mjs`: 17 viewport, force, reduced-motion and web/native behavior checks. The previous implementation fails five preservation cases.
- `node scripts/test-swipe-pointer-capture.mjs`: eight pointer transfer/cancellation checks.
- `node scripts/test-swipe-feedback-liveness.mjs`: 23 feedback, failure and race checks.
- `node scripts/test-web-swipe-touch.mjs --bundle`: nine trusted-touch cases against the canonical compiled bundle, including cover/title drags, vertical scrolling, cancellation, short gestures, multitouch and reduced motion.

The earlier published source `f73a5125` was also exercised in native Safari 26.5 on an iPhone simulator through XCTest: 20 decisions, 10 coordinate drags and 10 button taps, with 21 distinct visible artist/title pairs. That baseline required 13 additional positioning pans to keep the controls accessible. A separate desktop WebKit mobile session completed 20 decisions with 21 distinct recording identities; 19 previews were confirmed through the owned audio element and two Bandcamp players requested manual Play.

These are automated browser/simulator observations. They do not establish a physical-iPhone frame-rate guarantee or verify every preview in the 204-style catalog. Native accessibility playback timing and source-bound browser audio evidence have separate scopes.
