const {test} = require("node:test");
const assert = require("node:assert/strict");
const {testerEmail, playCsv, feedbackEntry, quotedCsv} = require("./testers");

test("normalises an address and rejects anything that is not one", () => {
  assert.equal(testerEmail("  Pera.Peric@Gmail.com "), "pera.peric@gmail.com");
  assert.equal(testerEmail("pera"), "");
  assert.equal(testerEmail("pera@gmail"), "");
  assert.equal(testerEmail("a/b@gmail.com"), "");
  assert.equal(testerEmail(42), "");
  assert.equal(testerEmail(undefined), "");
  assert.equal(testerEmail("x".repeat(250) + "@g.com"), "");
});

test("writes the CSV Play Console expects", () => {
  assert.equal(playCsv(["a@gmail.com", "b@gmail.com"]), "a@gmail.com\nb@gmail.com\n");
  assert.equal(playCsv([]), "");
});

test("keeps feedback with a message and tidies the optional fields", () => {
  assert.equal(feedbackEntry({message: "   "}), null);
  assert.equal(feedbackEntry(undefined), null);
  const sent = {message: " Puca na CarPlay-u ", kind: "nonsense", email: "nije imejl", device: " Pixel 8 "};
  assert.deepEqual(feedbackEntry(sent),
      {kind: "bug", message: "Puca na CarPlay-u", device: "Pixel 8", email: ""});
  assert.equal(feedbackEntry({message: "x".repeat(5000)}).message.length, 4000);
  assert.equal(feedbackEntry({message: "Super", kind: "praise", email: "A@B.com"}).email, "a@b.com");
});

test("quotes every field so commas, quotes and new lines survive", () => {
  assert.equal(quotedCsv(["a", "b"], [["x, \"y\"", "line\nbreak"], [undefined, 3]]),
      "\"a\",\"b\"\n\"x, \"\"y\"\"\",\"line\nbreak\"\n\"\",\"3\"\n");
});
