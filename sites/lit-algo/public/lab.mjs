import { S, pc, luck } from "./sample.mjs";
import { run, methods, evidence, probability } from "./studies.mjs";
import { watchRuns } from "./count.mjs";

watchRuns("lit-algo");

const $ = (id) => document.getElementById(id);
const buttons = [...$("belief").children];
const testExamples = [
  `Three right out of four must score ${pc(3, 4)}%.`,
  "Remove every copied answer. The remaining hits must equal total hits minus hits on copies.",
  `Two models guessing twice each have a ${100 * luck(2, 2, 2).toFixed(4)}% chance of at least one perfect score.`,
  "A clean score just above the coin range passes. The same score with a leak fails.",
];
const count = () => window.dispatchEvent(new Event("lit-algo:run"));
const params = new URLSearchParams(location.search);
function param(name, max) {
  const value = Number(params.get(name));
  return Number.isInteger(value) && value >= 1 && value <= max ? value : 1;
}
let seed = param("seed", 0xffffffff),
  current = param("study", S.length) - 1,
  studies;
const verdicts = {
  promising: [
    "Promising",
    "It passed all four. That earns it another look, not a headline.",
  ],
  parked: [
    "Parked",
    "There isn’t enough here to say yes or no. Parked is an answer too.",
  ],
  dead: ["Dead", "The score was real. The finding wasn’t."],
};
function histogram(q) {
  const min = Math.min(...q.guesses),
    max = Math.max(q.best, ...q.guesses);
  const bins = Array(max - min + 1).fill(0);
  for (const score of q.guesses) bins[score - min]++;
  const peak = Math.max(...bins);
  const bars = bins.map((value, i) => {
    const height = (90 * value) / peak;
    return `<rect x="${i * 10}" y="${100 - height}" width="8" height="${height}"><title>${value} scored ${i + min}</title></rect>`;
  });
  return `<figure><svg viewBox="0 0 ${10 * bins.length} 100" preserveAspectRatio="none" aria-hidden="true">
    ${bars.join("")}<rect class="winner" x="${10 * (q.best - min) + 2}" width="4" height="100"/></svg>
    <div class="scale"><span>${min} right</span><span>${max} right</span></div>
    <figcaption>${q.guesses.length} guessers. Taller bars mean more guessers. Winner marked at ${q.best} right. ${q.guesses.filter((v) => v >= q.best).length} matched or beat it.</figcaption></figure>`;
}
function bar(name, k, n) {
  return `<span>${name}: ${pc(k, n)}%<progress aria-label="${name}" value="${k}" max="${n}"></progress></span>`;
}
function draw(reveal = false) {
  const { q, step, belief, first } = studies[current],
    s = S[current];
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({ study: current + 1, seed });
  url.hash = "title";
  $("share").href = url.href;
  for (const [i, button] of [...$("pick").children].entries()) {
    const item = studies[i];
    button.setAttribute("aria-pressed", i === current);
    const status = button.lastElementChild;
    status.textContent =
      item.step === 4
        ? verdicts[item.q.verdict][0]
        : `${pc(item.q.best, item.q.n)}% correct`;
    status.className = "v " + (item.step === 4 ? item.q.verdict : "");
  }
  $("title").textContent = s.t;
  $("claim").textContent = s.c;
  buttons.forEach((button) =>
    button.setAttribute("aria-pressed", button.textContent === belief),
  );
  const leak = step >= 2 && q.leaks;
  const dots = $("dots");
  dots.className = `dots ${q.n < 50 ? "ten" : q.n < 150 ? "twenty" : ""} ${reveal ? (["", "rebuild", "inspect"][step] ?? "") : ""}`;
  dots.innerHTML = q.answers
    .map(
      (correct, i) =>
        `<i class="${leak && q.seen[i] ? "l" : correct ? "y" : ""}"></i>`,
    )
    .join("");
  dots.setAttribute(
    "aria-label",
    `${q.best} of ${q.n} right${step >= 2 ? `, ${q.leaks} leaked` : ""}`,
  );
  $("legend").textContent = leak
    ? "Filled: right. Orange with a dashed edge: the model had already seen it."
    : "Each square is one test question. Filled: right.";
  const rows = evidence(s, q);
  const illustrations = [
    `<div class="bars">${bar("Rebuilt", q.best, q.n)}</div>`,
    `<div class="bars">${bar("Unseen", q.n - q.leaks, q.n)}</div>`,
    histogram(q),
    `<div class="bars">${bar("Old", q.best, q.n)}${bar("Fresh", q.fresh, q.total)}</div>`,
  ];
  $("steps").innerHTML = methods
    .map(([name, formula], i) => {
      const [score, description] = rows[i];
      return `<li class="${i >= step ? "off" : reveal && i === step - 1 ? "reveal" : ""}">
      <h3>${name}</h3><span class="r">${i < step ? score : "?"}</span>
      ${
        i < step
          ? `<p>${description}</p>${illustrations[i]}
      <details><summary>How it works: ${name.toLowerCase()}</summary><p>${formula}</p><p>Unit test: “${name}”. ${testExamples[i]}</p></details>`
          : ""
      }</li>`;
    })
    .join("");
  $("next").disabled = !belief;
  $("next").textContent =
    step === 4
      ? "Next study"
      : step
        ? "Run the next check"
        : "Run the first check";
  const [label, reason] = verdicts[q.verdict];
  $("verdict").innerHTML =
    step === 4
      ? `<div class="verdict ${q.verdict}"><p class="big">${label}</p><p>${reason}</p><p class="m">You started at “${first}” and ended at “${belief}”.</p></div>`
      : "";
  const done = studies.filter((x) => x.step === 4);
  $("score").textContent = done.length
    ? `${done.filter((x) => x.q.verdict === "promising").length} of ${done.length} survived`
    : "";
  $("summary").textContent = done.length
    ? `${done.length === S.length ? "That’s all six." : `${S.length - done.length} to go.`} You believed ${done.filter((x) => x.q.verdict === "dead" && x.first === "Yes").length} of the dead ones at first sight.`
    : "";
  $("announcement").textContent = reveal
    ? rows[step - 1].join(". ") + (step === 4 ? ` ${label}. ${reason}` : "")
    : s.t;
}
function reset() {
  studies = S.map((_, i) => ({ q: run(i, seed), step: 0 }));
  draw();
}
S.forEach((study, i) => {
  const button = document.createElement("button");
  button.append(study.t, document.createElement("span"));
  button.onclick = () => {
    current = i;
    draw();
    $("title").focus();
  };
  $("pick").append(button);
});
buttons.forEach(
  (button) =>
    (button.onclick = () => {
      const item = studies[current];
      item.belief = button.textContent;
      item.first ??= item.belief;
      draw();
    }),
);
$("next").onclick = () => {
  const item = studies[current];
  if (!item.belief) return;
  if (item.step === 4) {
    const next = studies.findIndex((x) => x.step < 4);
    current = next < 0 ? (current + 1) % S.length : next;
    draw();
    $("title").focus();
  } else {
    item.step++;
    draw(true);
    if (item.step === 4) count();
    $("steps").children[item.step - 1].scrollIntoView({ block: "nearest" });
    if (item.step === 4) $("verdict").scrollIntoView({ block: "nearest" });
  }
};
$("reset").onclick = () => {
  seed = seed === 0xffffffff ? 1 : seed + 1;
  reset();
  $("title").focus();
};
reset();
$("game").hidden = $("own").hidden = false;

let worker;
let headerChosen = false;
const drops = [...document.querySelectorAll(".drop")];
function clearResult() {
  worker?.terminate();
  $("output").replaceChildren();
  $("go").disabled = false;
}
for (const drop of drops) {
  const file = drop.querySelector("input"),
    text = drop.querySelector("textarea");
  file.onchange = () => {
    clearResult();
    if (file.files.length) text.value = "";
  };
  text.oninput = () => {
    clearResult();
    file.value = "";
    if (!headerChosen && drops.every(d => !d.querySelector("input").files.length)) {
      const [a, b] = drops.map(d => d.querySelector("textarea").value.split(/\r?\n/, 1)[0].trim());
      $("header").checked = Boolean(a && a === b && !a.split(/[,;\t]/).some(value => Number.isFinite(Number(value))));
    }
  };
  drop.ondragover = (e) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      drop.classList.add("over");
    }
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    drop.classList.remove("over");
    file.files = e.dataTransfer.files;
    file.onchange();
  };
}
$("header").onchange = () => {
  headerChosen = true;
  clearResult();
};
function scan(manual) {
  clearResult();
  const out = $("output");
  const files = drops.map((d) => d.querySelector("input").files);
  if (files.some((f) => f.length > 1)) {
    out.textContent = "Drop only one CSV per box.";
    return;
  }
  const inputs = files.map(
    (f, i) => f[0] ?? drops[i].querySelector("textarea").value,
  );
  out.textContent = "Checking rows…";
  $("go").disabled = true;
  worker = new Worker("./worker.mjs", { type: "module" });
  worker.onerror = () => {
    clearResult();
    out.textContent = "Could not check the rows. Try a smaller file.";
  };
  worker.onmessage = ({ data }) => {
    clearResult();
    if (data.error) {
      out.textContent = data.error;
      return;
    }
    const { copies, near, total, matches } = data;
    out.innerHTML = `<p class="big sp">${copies + near} of ${total} test rows</p>
      <p>${copies} exact and ${near} near ${near === 1 ? "copy" : "copies"}. ${matches.length ? "Your score may be too good." : "No copies found. Leaks can still hide in time or in a disguised column."}</p>`;
    if (matches.length) {
      const list = document.createElement("ul");
      list.className = "out";
      list.tabIndex = 0;
      list.setAttribute("aria-label", "Matching rows");
      for (const match of matches) {
        const li = document.createElement("li");
        li.textContent = `${match.exact ? "Copy" : "Near copy"}. Test line ${match.test} ${match.exact ? "matches" : "differs in one value from"} training line ${match.training}: ${match.text}`;
        list.append(li);
      }
      if (copies + near > matches.length)
        out.append(`Showing the first ${matches.length} matches.`);
      out.append(list);
    }
    if (manual) count();
  };
  worker.postMessage({ inputs, header: $("header").checked });
}
$("go").onclick = () => scan(true);
const fields = ["models", "questions", "percent"].map($);
function calculate() {
  const [models, n, percent] = fields.map((field) => field.valueAsNumber);
  if (
    !fields.every((field) => field.validity.valid) ||
    !Number.isSafeInteger(models)
  ) {
    $("chance").textContent = "";
    $("hint").textContent =
      "Use whole numbers for models and questions (1 to 5,000 questions), and a score from 0 to 100%.";
    return false;
  }
  const p = luck(n, Math.ceil((n * percent) / 100 - 1e-10), models);
  $("chance").textContent = probability(p) + " of the time";
  $("hint").textContent =
    "That’s how often pure guessing would do at least this well. " +
    (p > 0.2
      ? "This score doesn’t show your model learned anything."
      : p > 0.05
        ? "Not enough to be sure. Test the winner once on fresh data."
        : "Luck is an unlikely explanation. Check for leaks next.") +
    " Assumes independent models and fair yes-or-no guesses.";
  return true;
}
fields.forEach((field) => {
  field.oninput = calculate;
  field.onchange = () => {
    if (calculate()) count();
  };
});
calculate();
scan(false);
document.getElementById(location.hash.slice(1))?.scrollIntoView();
