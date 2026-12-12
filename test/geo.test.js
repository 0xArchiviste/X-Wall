const test = require("node:test");
const assert = require("node:assert/strict");
const geo = require("../src/shared/geo.js");

test("country from plain names, native names and demonym-ish aliases", () => {
  assert.equal(geo.parseLocation("Mumbai, India").country, "IN");
  assert.equal(geo.parseLocation("Bharat").country, "IN");
  assert.equal(geo.parseLocation("भारत").country, "IN");
  assert.equal(geo.parseLocation("Tamil Nadu").country, "IN");
});

test("country from a flag emoji or a dialing code", () => {
  assert.equal(geo.parseLocation("🇮🇳").country, "IN");
  assert.equal(geo.parseLocation("dm me +91 98xxxxxx").country, "IN");
});

test("cities resolve to their country and keep old names", () => {
  const r = geo.parseLocation("Bangalore");
  assert.equal(r.country, "IN");
  assert.deepEqual(r.cities, ["Bengaluru"]);
  assert.equal(geo.parseLocation("Gurgaon, Haryana").country, "IN");
});

test("first place mentioned wins, all are listed", () => {
  const r = geo.parseLocation("London | Mumbai");
  assert.equal(r.country, "GB");
  assert.deepEqual(r.countries, ["GB", "IN"]);
});

test("common words are not read as places", () => {
  assert.equal(geo.parseLocation("in the cloud").country, null);
  assert.equal(geo.parseLocation("living in my head").country, null);
  assert.equal(geo.parseLocation("Rio Tinto fan").country, null); // "rio" only as the whole string
  assert.equal(geo.parseLocation("LA").country, "US");
});

test("X's account-based-in labels", () => {
  assert.deepEqual(geo.parseBasedIn("India"), { code: "IN", region: null });
  assert.deepEqual(geo.parseBasedIn("United States"), { code: "US", region: null });
  assert.deepEqual(geo.parseBasedIn("South Asia"), { code: null, region: "South Asia" });
  assert.deepEqual(geo.parseBasedIn(""), { code: null, region: null });
});

test("lookupCountry accepts codes and names", () => {
  assert.equal(geo.lookupCountry("in"), "IN");
  assert.equal(geo.lookupCountry("India"), "IN");
  assert.equal(geo.lookupCountry("Narnia"), null);
});

test("city helpers", () => {
  assert.equal(geo.cityCountry("Belgaum"), "IN");
  assert.equal(geo.cityCountry("Trichur"), "IN");
  assert.equal(geo.cityCountry("Atlantis"), null);
  assert.ok(geo.cityCount("IN") > 200);
});
