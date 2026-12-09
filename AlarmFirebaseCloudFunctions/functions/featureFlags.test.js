const {test} = require("node:test");
const assert = require("node:assert/strict");
const {flagsFor, installId} = require("./featureFlags");

const marko = "11111111-1111-1111-1111-111111111111";
const config = {
  a: {ids: [marko], push: true, radio: true},
  b: {push: false, radio: false},
};
const off = {push: false, radio: false};

test("an enrolled install gets its group's features", () => {
  assert.deepEqual(flagsFor(config, marko), {cohort: "a", flags: {push: true, radio: true}});
});

test("everybody else is in the default group", () => {
  assert.deepEqual(flagsFor(config, "22222222-2222-2222-2222-222222222222"), {cohort: "b", flags: off});
  assert.deepEqual(flagsFor(config, ""), {cohort: "b", flags: off});
});

test("the default group can be given a feature without touching the list", () => {
  const later = {a: config.a, b: {push: true, radio: false}};
  assert.deepEqual(flagsFor(later, ""), {cohort: "b", flags: {push: true, radio: false}});
  assert.deepEqual(flagsFor(later, marko), {cohort: "a", flags: {push: true, radio: true}});
});

test("no document, no group and no feature all read as off", () => {
  assert.deepEqual(flagsFor(null, marko), {cohort: "b", flags: off});
  assert.deepEqual(flagsFor({}, ""), {cohort: "b", flags: off});
  assert.deepEqual(flagsFor({b: {}}, ""), {cohort: "b", flags: off});
});

test("only a real true counts, so a mistyped value cannot turn a feature on", () => {
  assert.deepEqual(flagsFor({b: {push: "true", radio: 1}}, ""), {cohort: "b", flags: off});
});

test("an ids field that is not a list does not throw", () => {
  const broken = {a: {ids: marko, push: true, radio: true}};
  assert.deepEqual(flagsFor(broken, marko), {cohort: "b", flags: off});
});

test("unknown features in the document are not passed on to the app", () => {
  const extra = {a: {ids: [marko], push: true, sonos: true}};
  assert.deepEqual(flagsFor(extra, marko), {cohort: "a", flags: {push: true, radio: false}});
});

test("only a UUID is looked up", () => {
  assert.equal(installId(marko), marko);
  assert.equal(installId(marko.toUpperCase()), marko.toUpperCase());
  assert.equal(installId("marko"), "");
  assert.equal(installId(`${marko} or 1=1`), "");
  assert.equal(installId(undefined), "");
  assert.equal(installId(["a", "b"]), "");
});
