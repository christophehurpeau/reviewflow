const { document: page, findBar: bridge } = globalThis;
const [form, input, matches, previous, next, close] = [
  "bar",
  "text",
  "matches",
  "previous",
  "next",
  "close",
].map((id) => page.querySelector(`#${id}`));

const show = (text) => {
  matches.textContent = text;
  for (const button of [previous, next]) {
    button.disabled = text === "" || text === "No results";
  }
};

input.addEventListener("input", () => {
  if (input.value === "") show("");
  bridge.find(input.value);
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
});
page.addEventListener("keydown", (event) => {
  if (event.key === "Escape") bridge.close();
  else if (event.key === "Enter" && event.target === input) {
    bridge.step(!event.shiftKey);
  }
});
previous.addEventListener("click", () => {
  bridge.step(false);
});
next.addEventListener("click", () => {
  bridge.step(true);
});
close.addEventListener("click", () => {
  bridge.close();
});

bridge.onOpen(() => {
  input.focus();
  input.select();
});
bridge.onResult(({ active, count }) => {
  if (input.value === "") return;
  show(count === 0 ? "No results" : `${active} of ${count}`);
});
show("");
