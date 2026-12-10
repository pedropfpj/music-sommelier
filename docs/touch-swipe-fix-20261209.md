# Touch swipe capture fix

Dragging from the track artwork or title could stop after the first horizontal movement. Touch input implicitly captures the pointer on that child. When the card took capture, the child's bubbling `lostpointercapture` event canceled the active gesture even though the card still owned the pointer. Mouse drags did not reproduce this failure.

`finishSwipePointer` now ignores that child capture-loss event only while the card owns the same pointer. Genuine card capture loss, pointer cancellation, vertical scrolling, multitouch, short gestures and stale recommendation sessions retain their cancellation behavior. The app bundle and its URL are versioned as `20261209touch1`.

Validation against the final local bundle:

- `scripts/test-swipe-pointer-capture.mjs`: eight transfer, cancellation and ownership checks. The previous implementation fails the transfer regression.
- `scripts/test-swipe-feedback-liveness.mjs`: 23 existing feedback, race and failure checks.
- `scripts/test-web-swipe-touch.mjs --bundle`: nine Chromium CDP touch cases, including drags starting on the image and title, vertical scrolling, short gestures, cancellation, multitouch and reduced motion. This fixture isolates gesture mechanics and does not verify media availability.
- Separate ordinary guest session, without selection or app-state injection: initial playback, rightward finger drag from the real cover and leftward finger drag from the real title. All three recordings played for at least three seconds; each drag recorded one decision and released the controls. The event trace included the child-to-card capture transfer that previously canceled the gesture.

Continuous touch gestures were generated through Chromium's trusted touch input. These checks do not constitute a test on a physical iPhone or an audit of every catalog preview.

To repeat the isolated gesture check after publishing the matching bundle:

```sh
node scripts/test-web-swipe-touch.mjs --bundle --origin=https://sonicsearch.app --published-confirmed --report=.vercel/touch-swipe-20261209/public-new-run.json
```

Set `SONIC_PLAYWRIGHT_MODULE` if Playwright is supplied outside the project's dependencies. Report paths must be new; the runner preserves existing receipts.
