const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../src/shared/rules.js");
const T = require("../src/shared/timeline.js");

// Old schema (legacy.*) and new schema (core / location / relationship_perspectives).
const legacyUser = (screen_name, location, following = false) => ({ __typename: "User", rest_id: screen_name + "-id", legacy: { screen_name, location, following } });
const newUser = (screen_name, location, following = false) => ({ __typename: "User", rest_id: screen_name + "-id", core: { screen_name }, location: { location }, relationship_perspectives: { following } });
const tweet = (id, user, extra = {}) => ({ __typename: "Tweet", rest_id: id, core: { user_results: { result: user } }, legacy: { full_text: "hi", ...extra } });
const item = (id, t, sortIndex, extra = {}) => ({ entryId: `tweet-${id}`, sortIndex, content: { entryType: "TimelineTimelineItem", itemContent: { itemType: "TimelineTweet", tweet_results: { result: t }, ...extra } } });

function home(entries) {
  return { data: { home: { home_timeline_urt: { instructions: [{ type: "TimelineAddEntries", entries }] } } } };
}

function ctxFor(settings, seen = []) {
  return {
    promote: settings.promoteBoosted,
    onUser: u => seen.push(u),
    decide: (post, scope) => R.decide({ user: post.author, retweeter: post.retweeter, postId: post.postId, scope }, settings),
  };
}

test("operationFromUrl", () => {
  assert.equal(T.operationFromUrl("https://x.com/i/api/graphql/abc123/HomeTimeline?variables=%7B%7D"), "HomeTimeline");
  assert.equal(T.operationFromUrl("https://x.com/home"), null);
});

test("blocks Indian authors, keeps followed ones, others, cursors and ads", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] });
  const payload = home([
    item("1", tweet("1", legacyUser("delhi_dev", "New Delhi")), "1009"),
    item("2", tweet("2", newUser("followed_in", "Mumbai", true)), "1008"),
    item("3", tweet("3", newUser("us_person", "Austin, TX")), "1007"),
    item("4", tweet("4", newUser("ad_in", "Pune")), "1006", { promotedMetadata: { advertiser: {} } }),
    { entryId: "cursor-bottom-1", sortIndex: "1000", content: { entryType: "TimelineTimelineCursor", value: "x" } },
  ]);
  const seen = [];
  assert.equal(T.transform(payload, "HomeTimeline", ctxFor(s, seen)), true);
  const ids = payload.data.home.home_timeline_urt.instructions[0].entries.map(e => e.entryId);
  assert.deepEqual(ids, ["tweet-2", "tweet-3", "tweet-4", "cursor-bottom-1"]);
  assert.ok(seen.some(u => u.handle === "followed_in" && u.following === true && u.location === "Mumbai"));
});

test("a repost is judged by the original author", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] });
  const original = tweet("10", newUser("blr_user", "Bangalore"));
  const rt = tweet("11", newUser("friend", "Berlin", true), { retweeted_status_result: { result: original } });
  const payload = home([item("11", rt, "5")]);
  T.transform(payload, "HomeTimeline", ctxFor(s));
  assert.equal(payload.data.home.home_timeline_urt.instructions[0].entries.length, 0);
});

test("TweetWithVisibilityResults is unwrapped", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] });
  const wrapped = { __typename: "TweetWithVisibilityResults", tweet: tweet("20", newUser("chennai", "Chennai")) };
  const payload = home([item("20", wrapped, "5")]);
  T.transform(payload, "HomeTimeline", ctxFor(s));
  assert.equal(payload.data.home.home_timeline_urt.instructions[0].entries.length, 0);
});

test("conversation modules drop blocked items and vanish when empty", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] });
  const mod = (id, users) => ({ entryId: `home-conversation-${id}`, sortIndex: "9", content: { entryType: "TimelineTimelineModule", items: users.map((u, i) => ({ entryId: `m${id}-${i}`, item: { itemContent: { itemType: "TimelineTweet", tweet_results: { result: tweet(`${id}${i}`, u) } } } })) } });
  const payload = home([mod("a", [newUser("x1", "Kolkata"), newUser("x2", "Hyderabad, India")]), mod("b", [newUser("y1", "Paris"), newUser("y2", "Lucknow")])]);
  T.transform(payload, "HomeTimeline", ctxFor(s));
  const entries = payload.data.home.home_timeline_urt.instructions[0].entries;
  assert.deepEqual(entries.map(e => e.entryId), ["home-conversation-b"]);
  assert.equal(entries[0].content.items.length, 1);
});

test("on a post page the focal post is never removed, replies are", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] });
  const payload = { data: { threaded_conversation_with_injections_v2: { instructions: [{ type: "TimelineAddEntries", entries: [
    item("30", tweet("30", newUser("op_in", "Delhi")), "9"),
    { entryId: "conversationthread-31", sortIndex: "8", content: { entryType: "TimelineTimelineModule", items: [{ entryId: "x", item: { itemContent: { itemType: "TimelineTweet", tweet_results: { result: tweet("31", newUser("reply_in", "Noida")) } } } }] } },
  ] }] } } };
  T.transform(payload, "TweetDetail", ctxFor(s));
  const ids = payload.data.threaded_conversation_with_injections_v2.instructions[0].entries.map(e => e.entryId);
  assert.deepEqual(ids, ["tweet-30"]);
});

test("boosted posts move to the top of the batch and take the top sortIndex", () => {
  const s = R.withDefaults({ rules: [{ type: "country", value: "JP", weight: 400 }] });
  const survivors = ["1900000000000000001", "1900000000000000002"];
  const payload = home([
    item(survivors[0], tweet(survivors[0], { ...newUser("br1", "São Paulo"), about_profile: { account_based_in: "Brazil" } }), "1800000000000000300"),
    item(survivors[1], tweet(survivors[1], { ...newUser("br2", "Rio de Janeiro"), about_profile: { account_based_in: "Brazil" } }), "1800000000000000200"),
    item("77", tweet("77", { ...newUser("jp1", "Tokyo"), about_profile: { account_based_in: "Japan" } }), "1800000000000000100"),
  ]);
  T.transform(payload, "HomeTimeline", ctxFor(s));
  const entries = payload.data.home.home_timeline_urt.instructions[0].entries;
  assert.equal(entries[0].entryId, "tweet-77");
  assert.equal(entries[0].sortIndex, "1800000000000000300");
  assert.deepEqual(entries.slice(1).map(e => e.entryId), [`tweet-${survivors[0]}`, `tweet-${survivors[1]}`]);
});

test("about_profile in a user result is harvested as basedIn", () => {
  const u = T.userFromResult({ __typename: "User", core: { screen_name: "Someone" }, about_profile: { account_based_in: "India" } });
  assert.equal(u.handle, "someone");
  assert.equal(u.basedIn, "India");
});

test("non-timeline operations are only harvested", () => {
  const payload = { data: { user: { result: newUser("abc", "Goa") } } };
  const seen = [];
  assert.equal(T.transform(payload, "UserByScreenName", ctxFor(R.withDefaults({ rules: [{ type: "country", value: "IN", weight: 0 }] }), seen)), false);
  assert.equal(seen[0].handle, "abc");
});

test("post text includes long-form note text and the quoted post", () => {
  const quoted = tweet("41", newUser("q", "Paris"), { full_text: "quoted crypto giveaway" });
  const t = tweet("40", newUser("p", "Paris"), { full_text: "short…" });
  t.note_tweet = { note_tweet_results: { result: { text: "the long version" } } };
  t.quoted_status_result = { result: quoted };
  const post = T.postFromItem({ itemType: "TimelineTweet", tweet_results: { result: t } });
  assert.match(post.text, /the long version/);
  assert.match(post.text, /quoted crypto giveaway/);
});

test("keyword rules filter a timeline", () => {
  const s = R.withDefaults({ rules: [{ type: "keyword", value: "giveaway", weight: 0 }] });
  const payload = home([
    item("50", tweet("50", newUser("a", "Paris"), { full_text: "Big GIVEAWAY!!" }), "2"),
    item("51", tweet("51", newUser("b", "Paris"), { full_text: "hello" }), "1"),
  ]);
  T.transform(payload, "HomeTimeline", { decide: (post, scope) => R.decide({ user: post.author, postId: post.postId, text: post.text, scope }, s) });
  assert.deepEqual(payload.data.home.home_timeline_urt.instructions[0].entries.map(e => e.entryId), ["tweet-51"]);
});
