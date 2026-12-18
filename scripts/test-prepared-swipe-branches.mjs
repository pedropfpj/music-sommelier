import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Exercise which additional styles the real background selector will try.
// Its caller still validates recordings, playback and artist exclusions.
function fixture() {
  const c = createAppRuntimeTestContext();
  c.Math = Object.assign(Object.create(Math), { random: () => 0 });
  c.catalog = ["house", "progressive_house", "deep_house", "tech_house", "idm"].map(style => ({ style }));
  c.swipeStyleExposureCounts.set("house", 1);
  const at = n => new Date(Date.UTC(2026, 11, 17, 12, 0, n)).toISOString();
  const seeds = (occupied = ["house"]) => {
    const taste = c.recentSwipeTaste({});
    const styles = new Map(occupied.map(style => [style, 1]));
    return Array.from(c.preparedSwipeSeeds("techno", taste, styles)).filter(Boolean).map(t => t.style);
  };
  return { c, at, seeds };
}

test("a recent like opens an unplayed neighbor after a skip, even when the exact style is already in reserve", () => {
  const { c, at, seeds } = fixture();
  c.likedTrackHistory = [{ style: "house", likedAt: at(1), source: "swipe_like" }];
  c.dislikedTrackHistory = [{ style: "techno", likedAt: at(2), source: "swipe_pass" }];
  assert.equal(seeds()[0], "deep_house", "a curated neighbor precedes a generic sibling");
  c.swipeStyleExposureCounts.set("deep_house", 1);
  assert.equal(seeds()[0], "tech_house");
  assert.equal(seeds(["house", "tech_house"])[0], "progressive_house");
  c.adaptiveModel.dislikedStyles.set("tech_house", 4);
  assert.equal(seeds()[0], "progressive_house");
  c.dislikedTrackHistory.unshift({ style: "house", likedAt: at(3), source: "swipe_pass" });
  assert.ok(!seeds().includes("progressive_house"), "recent reversals override earlier family affinity");
});

test("only the current account's explicit preferences seed cold sessions", () => {
  const { c, seeds, at } = fixture();
  c.socialState = {
    session: { user: { id: "a" } },
    profile: { id: "a", musical_preferences: ["idm"], favorite_styles: ["progressive_house"] }
  };
  assert.equal(seeds()[0], "idm");
  c.dislikedTrackHistory = [{ style: "idm", likedAt: at(3), source: "unheard_pass" }];
  assert.equal(seeds()[0], "idm");
  c.dislikedTrackHistory[0].source = "swipe_pass";
  assert.ok(!seeds().includes("idm"));
  c.dislikedTrackHistory = [];
  c.socialState.session.user.id = "b";
  assert.ok(!seeds().includes("idm"));
  c.socialState.session = null;
  assert.ok(!seeds().includes("idm"));
});

test("if the strongest style has no eligible recording, another recently liked sibling can fill its slot", () => {
  const { c, at, seeds } = fixture();
  c.catalog = [{ style: "house" }, { style: "deep_house" }];
  c.swipeStyleExposureCounts.set("deep_house", 1);
  c.likedTrackHistory = [
    { style: "house", likedAt: at(2), source: "swipe_like" },
    { style: "deep_house", likedAt: at(1), source: "swipe_like" }
  ];
  // Leave the seeds unclaimed, as if every artist in the first style was blocked.
  assert.deepEqual(seeds([]), ["house", "deep_house"]);
  c.adaptiveModel.dislikedStyles.set("deep_house", 4);
  assert.deepEqual(seeds([]), ["house"]);
});

test("returning listeners can rediscover proven styles without overriding new feedback", () => {
  const { c, seeds, at } = fixture();
  c.adaptiveModel.likedStyles.set("idm", 1);
  assert.ok(!seeds().includes("idm"));
  c.adaptiveModel.likedStyles.set("idm", 3);
  assert.equal(seeds()[0], "idm");
  assert.ok(!seeds(["house", "idm"]).includes("idm"));
  c.swipeStyleExposureCounts.set("idm", 1);
  assert.ok(!seeds().includes("idm"));
  c.swipeStyleExposureCounts.delete("idm");
  c.dislikedTrackHistory = [{ style: "idm", likedAt: at(3), source: "unheard_pass" }];
  assert.equal(seeds()[0], "idm");
  c.dislikedTrackHistory[0].source = "swipe_pass";
  assert.ok(!seeds().includes("idm"));
  c.dislikedTrackHistory = [];
  c.adaptiveModel.dislikedStyles.set("idm", 2);
  assert.ok(!seeds().includes("idm"));
});

test("explicit preferences and fresh likes outrank old favorites, and recent family rejection vetoes them", () => {
  const { c, seeds, at } = fixture();
  c.adaptiveModel.likedStyles.set("deep_house", 6);
  assert.equal(seeds()[0], "deep_house");
  c.dislikedTrackHistory = [{ style: "house", likedAt: at(3), source: "swipe_pass" }];
  assert.ok(!seeds().includes("deep_house"));
  c.dislikedTrackHistory = [];
  c.socialState = {
    session: { user: { id: "a" } },
    profile: { id: "a", musical_preferences: ["idm"] }
  };
  assert.equal(seeds()[0], "idm");
  c.socialState = {};
  c.likedTrackHistory = [{ style: "idm", likedAt: at(4), source: "swipe_like" }];
  assert.equal(seeds()[0], "idm");
});

test("only sustained positive family feedback gives unheard siblings the additional bonus", () => {
  const { c } = fixture();
  const family = c.familyOf("house");
  const rank = score => c.preparedSwipeReaction("deep_house", "house", true, "", {
    families: new Map([[family, score]]), rotate: ""
  }, false);
  const initial = rank(1);
  const established = rank(1.73);
  assert.ok(established > initial);
  c.swipeStyleExposureCounts.set("deep_house", 1);
  assert.ok(rank(1.73) < established);
  assert.equal(rank(-1), rank(1));
});
