const loginPanel = document.querySelector("#login-panel");
const calculator = document.querySelector("#calculator");
const loginForm = document.querySelector("#login-form");
const loginStatus = document.querySelector("#login-status");
const passwordInput = document.querySelector("#password");
const logoutButton = document.querySelector("#logout-button");
const participantSlider = document.querySelector("#participant-slider");
const participantCount = document.querySelector("#participant-count");
const pendingToggle = document.querySelector("#pending-toggle");
const costToggles = [...document.querySelectorAll("[data-cost]")];
const fixedExpenseForm = document.querySelector("#fixed-expense-form");
const fixedExpenseName = document.querySelector("#fixed-expense-name");
const fixedExpenseAmount = document.querySelector("#fixed-expense-amount");
const customExpenseList = document.querySelector("#custom-expense-list");
const sessionKey = "wild-calculation-access";
const passwordKey = "wild-calculation-password";
const fixedExpensesKey = "wild-custom-fixed-expenses";
const fixedExpenseOverridesKey = "wild-fixed-expense-overrides";
const passwordHash = "bc105b6a1dfce9b5ad6a2e9b9f9dad98888a6f0e6bff7d64bee58eb3d59d1279";

const constants = {
  confirmedGuests: 0,
  confirmedIncome: 0,
  pendingGuests: 0,
  pendingIncome: 0,
  fixedExpenses: [
    { id: "torches", name: "Fackeln", amount: 22 },
    { id: "spirits", name: "Grey Goose + Kahlúa", amount: 70 }
  ],
  variableCostPerGuest: 10.326,
  bidWeights: []
};
let customFixedExpenses = loadCustomFixedExpenses();
let fixedExpenseOverrides = loadFixedExpenseOverrides();
let registrationPassword = sessionStorage.getItem(passwordKey) || "";

const euro = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const percent = new Intl.NumberFormat("de-DE", {
  style: "percent",
  maximumFractionDigits: 0
});
const decimal = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatSignedEuro(value) {
  if (Math.abs(value) < .5) return "0 €";
  return `${value > 0 ? "+" : "−"}${euro.format(Math.abs(value)).replace(" ", " ")}`;
}

async function hashPassword(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function selectedFixedCosts() {
  const definedFixedCosts = constants.fixedExpenses.reduce((sum, expense) => {
    const override = fixedExpenseOverrides[expense.id];
    return sum + Number(override?.amount ?? expense.amount);
  }, 0);
  const customFixedCosts = customFixedExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  return definedFixedCosts + customFixedCosts + costToggles.reduce(
    (sum, toggle) => sum + (toggle.checked ? Number(toggle.dataset.cost) : 0),
    0
  );
}

function loadFixedExpenseOverrides() {
  try {
    const saved = JSON.parse(localStorage.getItem(fixedExpenseOverridesKey) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function persistFixedExpenseOverrides() {
  localStorage.setItem(fixedExpenseOverridesKey, JSON.stringify(fixedExpenseOverrides));
}

function loadCustomFixedExpenses() {
  try {
    const saved = JSON.parse(localStorage.getItem(fixedExpensesKey) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((expense) =>
      typeof expense.name === "string" &&
      expense.name.trim() &&
      Number.isFinite(expense.amount) &&
      expense.amount > 0
    );
  } catch {
    return [];
  }
}

function persistCustomFixedExpenses() {
  localStorage.setItem(fixedExpensesKey, JSON.stringify(customFixedExpenses));
}

function renderCustomFixedExpenses() {
  customExpenseList.replaceChildren();

  customFixedExpenses.forEach((expense, index) => {
    const row = document.createElement("div");
    row.className = "custom-expense-row";

    const name = document.createElement("input");
    name.className = "expense-name-input";
    name.value = expense.name;
    name.setAttribute("aria-label", "Name der zusätzlichen Fixkosten");
    name.addEventListener("input", () => {
      expense.name = name.value.trim() || "Zusätzliche Fixkosten";
      persistCustomFixedExpenses();
    });
    const label = document.createElement("small");
    label.textContent = "Zusätzlich";
    const amount = document.createElement("label");
    amount.className = "expense-amount-input";
    const amountInput = document.createElement("input");
    amountInput.type = "number";
    amountInput.min = "0";
    amountInput.max = "10000";
    amountInput.step = "0.01";
    amountInput.value = String(expense.amount);
    amountInput.setAttribute("aria-label", `Betrag ${expense.name}`);
    const currency = document.createElement("span");
    currency.textContent = "€";
    amount.append(amountInput, currency);
    amountInput.addEventListener("input", () => {
      expense.amount = Math.max(0, Number(amountInput.value) || 0);
      persistCustomFixedExpenses();
      update();
    });
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-expense";
    removeButton.setAttribute("aria-label", `${expense.name} entfernen`);
    removeButton.textContent = "×";
    removeButton.addEventListener("click", () => {
      customFixedExpenses.splice(index, 1);
      persistCustomFixedExpenses();
      renderCustomFixedExpenses();
      update();
    });

    row.append(name, label, amount, removeButton);
    customExpenseList.append(row);
  });
}

function initializeEditableExpenses() {
  document.querySelectorAll("[data-expense-id]").forEach((row) => {
    const id = row.dataset.expenseId;
    const nameText = row.querySelector(".expense-name");
    const noteText = row.querySelector(".expense-note");
    const amountText = row.querySelector(".expense-amount");
    const editButton = row.querySelector(".edit-expense");
    const toggle = row.querySelector("[data-cost]");
    const override = fixedExpenseOverrides[id] || {};

    if (nameText && override.name) nameText.textContent = override.name;
    if (noteText && override.note) noteText.textContent = override.note;
    if (amountText && Object.hasOwn(override, "amount") && Number.isFinite(Number(override.amount))) {
      amountText.dataset.amount = String(override.amount);
      amountText.textContent = euro.format(override.amount);
      if (toggle) toggle.dataset.cost = String(override.amount);
    }
    nameText.dataset.value = nameText.textContent.trim();
    noteText.dataset.value = noteText.textContent.trim();

    const finish = () => {
      if (!row.classList.contains("editing")) return;
      const amountInputValue = amountText.querySelector("input")?.value;
      const next = {
        name: nameText.querySelector("input")?.value.trim() || nameText.dataset.value,
        note: noteText.querySelector("input")?.value.trim() || noteText.dataset.value,
        amount: Math.max(0, amountInputValue === "" ? Number(amountText.dataset.amount) : Number(amountInputValue))
      };
      fixedExpenseOverrides[id] = next;
      nameText.textContent = next.name;
      noteText.textContent = next.note;
      nameText.dataset.value = next.name;
      noteText.dataset.value = next.note;
      amountText.dataset.amount = String(next.amount);
      amountText.textContent = euro.format(next.amount);
      if (toggle) toggle.dataset.cost = String(next.amount);
      persistFixedExpenseOverrides();
      row.classList.remove("editing");
      update();
    };

    editButton?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      row.classList.add("editing");
      nameText.innerHTML = `<input class="expense-name-input" value="">`;
      noteText.innerHTML = `<input class="expense-note-input" value="">`;
      amountText.innerHTML = `<input class="expense-amount-value" type="number" min="0" max="10000" step="0.01"><span>€</span>`;
      const nameInput = nameText.querySelector("input");
      const noteInput = noteText.querySelector("input");
      const amountInput = amountText.querySelector("input");
      nameInput.value = fixedExpenseOverrides[id]?.name || nameText.dataset.value || "";
      noteInput.value = fixedExpenseOverrides[id]?.note || noteText.dataset.value || "";
      amountInput.value = fixedExpenseOverrides[id]?.amount ?? amountText.dataset.amount ?? "0";
      [nameInput, noteInput, amountInput].forEach((input) => {
        input.addEventListener("keydown", (keyEvent) => {
          if (keyEvent.key === "Enter") {
            keyEvent.preventDefault();
            finish();
          }
        });
        input.addEventListener("blur", () => {
          window.setTimeout(() => {
            if (!row.contains(document.activeElement)) finish();
          });
        });
      });
      nameInput.focus();
      nameInput.select();
    });

    const visualToggle = row.querySelector(".toggle");
    visualToggle?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggle.checked = !toggle.checked;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
}

function expectedAdditionalIncome(additionalGuests) {
  if (!constants.bidWeights.length) return 0;
  const expectedBid = constants.bidWeights.reduce(
    (sum, bid) => sum + bid.amount * bid.weight,
    0
  );
  return additionalGuests * expectedBid;
}

function variableCostForGuests(guests) {
  const foodCost = guests * 4.011;
  const beerCost = Math.ceil(guests * .7 * 1.5 / 5) * 5 * 3;
  const wineCost = Math.ceil(guests * .55 * .6 / .75) * .75 * 8;
  const mixerAmountPerType = guests * .75 / 4;
  const mixerCost =
    (guests ? Math.max(6, Math.ceil(mixerAmountPerType / 1.5)) : 0) * 1.5 * 1.5 +
    (guests ? Math.max(6, Math.ceil(mixerAmountPerType / 1.5)) : 0) * 1.5 * 1 +
    (guests ? Math.ceil(mixerAmountPerType / 1) : 0) * 1 * 2 +
    (guests ? Math.ceil(mixerAmountPerType / 1.5) : 0) * 1.5 * 1.5;
  return { total: foodCost + beerCost + wineCost + mixerCost, foodCost, beerCost, wineCost, mixerCost };
}

function model(additionalGuests) {
  const includedPendingGuests = pendingToggle.checked ? constants.pendingGuests : 0;
  const baseIncome = constants.confirmedIncome + (pendingToggle.checked ? constants.pendingIncome : 0);
  const guests = constants.confirmedGuests + includedPendingGuests + additionalGuests;
  const variableCosts = variableCostForGuests(guests);
  const costs = selectedFixedCosts() + variableCosts.total;
  const expectedIncome = baseIncome + expectedAdditionalIncome(additionalGuests);
  return { guests, costs, expectedIncome, result: expectedIncome - costs, baseIncome, variableCosts };
}

function outcomeDistribution(additionalGuests, calculation) {
  if (!constants.bidWeights.length) {
    return [{ result: calculation.baseIncome - calculation.costs, probability: 1 }];
  }
  let distribution = new Map([[0, 1]]);

  for (let index = 0; index < additionalGuests; index += 1) {
    const next = new Map();
    for (const [total, probability] of distribution) {
      for (const bid of constants.bidWeights) {
        const nextTotal = total + bid.amount;
        next.set(nextTotal, (next.get(nextTotal) || 0) + probability * bid.weight);
      }
    }
    distribution = next;
  }

  return [...distribution]
    .map(([income, probability]) => ({
      result: calculation.baseIncome + income - calculation.costs,
      probability
    }))
    .sort((a, b) => a.result - b.result);
}

function probabilitiesFor(points) {
  return points.reduce((totals, point) => {
    if (point.result < -10) totals.loss += point.probability;
    else if (point.result <= 10) totals.breakEven += point.probability;
    else totals.profit += point.probability;
    return totals;
  }, { loss: 0, breakEven: 0, profit: 0 });
}

function pathFor(points) {
  if (!points.length) return "";
  return points.map(([x, y], index) => `${index ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
}

function renderChart(outcomes) {
  const chartLeft = 18;
  const chartRight = 702;
  const chartTop = 16;
  const chartBottom = 230;
  const fullWidth = chartRight - chartLeft;
  const fullHeight = chartBottom - chartTop;
  const minResult = Math.min(-200, ...outcomes.map((point) => Math.floor(point.result / 10) * 10));
  const maxResult = Math.max(100, ...outcomes.map((point) => Math.ceil(point.result / 10) * 10));
  const range = Math.max(1, maxResult - minResult);
  const maxProbability = Math.max(.01, ...outcomes.map((point) => point.probability));
  const xFor = (value) => chartLeft + ((value - minResult) / range) * fullWidth;
  const yFor = (value) => chartBottom - (value / maxProbability) * fullHeight * .82;
  const plotted = outcomes.map((point) => [xFor(point.result), yFor(point.probability)]);
  const chartLine = pathFor(plotted);
  const zeroX = xFor(0);
  const leftPoints = plotted.filter((point) => point[0] <= zeroX);
  const rightPoints = plotted.filter((point) => point[0] >= zeroX);
  const splitArea = (points, edgeX) => {
    if (!points.length) return "";
    const line = pathFor(points);
    return `${line} L ${points.at(-1)[0].toFixed(2)} ${chartBottom} L ${edgeX.toFixed(2)} ${chartBottom} Z`;
  };

  document.querySelector("#chart-line").setAttribute("d", chartLine);
  document.querySelector("#loss-area").setAttribute("d", splitArea(leftPoints, pointsLeftEdge(leftPoints)));
  document.querySelector("#profit-area").setAttribute("d", splitArea(rightPoints, zeroX));
  document.querySelector("#break-even-line").setAttribute("x1", zeroX);
  document.querySelector("#break-even-line").setAttribute("x2", zeroX);
  document.querySelector("#break-even-line").setAttribute("y1", chartTop);
  document.querySelector("#break-even-line").setAttribute("y2", chartBottom);

  const grid = document.querySelector("#chart-grid");
  grid.replaceChildren();
  for (const ratio of [.25, .5, .75, 1]) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", chartLeft);
    line.setAttribute("x2", chartRight);
    line.setAttribute("y1", chartBottom - ratio * fullHeight);
    line.setAttribute("y2", chartBottom - ratio * fullHeight);
    line.setAttribute("class", "grid-line");
    grid.append(line);
  }

  const labels = document.querySelector("#chart-labels");
  labels.replaceChildren();
  for (const value of [minResult, Math.round(minResult + range / 3), Math.round(minResult + range * 2 / 3), maxResult]) {
    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", xFor(value));
    text.setAttribute("y", 259);
    text.setAttribute("text-anchor", value === minResult ? "start" : value === maxResult ? "end" : "middle");
    text.setAttribute("class", "axis-label");
    text.textContent = `${value < 0 ? "−" : ""}${Math.abs(value)} €`;
    labels.append(text);
  }

  const zeroLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
  zeroLabel.setAttribute("x", zeroX);
  zeroLabel.setAttribute("y", 24);
  zeroLabel.setAttribute("text-anchor", "middle");
  zeroLabel.setAttribute("class", "axis-label zero-label");
  zeroLabel.textContent = "Break-even";
  labels.append(zeroLabel);
}

function pointsLeftEdge(points) {
  return points.length ? points[0][0] : 0;
}

function breakEvenGuests() {
  for (let additional = 0; additional <= 30; additional += 1) {
    const candidate = model(additional);
    if (candidate.result >= 0) {
      return candidate.guests;
    }
  }
  return null;
}

function renderShoppingList(guests) {
  const items = [
    { name: "Hähnchen", need: guests * .3, pack: 1, suffix: "Stück", unit: "Stück", packPrice: 7.5 },
    { name: "Kartoffeln", need: guests * .25, pack: 2.5, suffix: "Säcke", unit: "kg", oneSuffix: "Sack", packLabel: "2,5-kg-Sack", packPrice: 3 },
    { name: "Schnittlauch", need: guests * .08, pack: 1, suffix: "Bündel", unit: "Bund", packPrice: 1.2 },
    { name: "Sour Cream", need: guests * .15, pack: 1, suffix: "Becher", unit: "Becher", packPrice: 1.5 },
    { name: "Bacon", need: guests * .04, pack: .5, suffix: "Packs", unit: "kg", oneSuffix: "Pack", packLabel: "500-g-Pack", packPrice: 5 },
    { name: "Butter", need: guests * .015, pack: .25, suffix: "Packs", unit: "kg", oneSuffix: "Pack", packLabel: "250-g-Pack", packPrice: 2 },
    { name: "Tacos", need: guests * 1.5, pack: 12, suffix: "Packs", unit: "Stück", oneSuffix: "Pack", packLabel: "12er-Pack", packPrice: 2.4 },
    { name: "Salsa", need: guests * .08, pack: 1, suffix: "Portionen", unit: "Portionen", oneSuffix: "Portion", packPrice: 2.5 },
    { name: "Rotkohl-Slaw", need: guests * .08, pack: 1, suffix: "Portionen", unit: "Portionen", oneSuffix: "Portion", packPrice: 1.5 },
    { name: "Bier", need: guests * .7 * 1.5, pack: 5, suffix: "Fässer", unit: "l", oneSuffix: "Fass", packLabel: "5-l-Fass", packPrice: 15 },
    { name: "Wein", need: guests * .55 * .6, pack: .75, suffix: "Flaschen", unit: "l", oneSuffix: "Flasche", packLabel: "0,75-l-Flasche", packPrice: 6 },
    { name: "Cola", need: guests * .75 / 4, pack: 1.5, minimumPacks: 6, suffix: "Flaschen", unit: "l", oneSuffix: "Flasche", packLabel: "1,5-l-Flasche · mindestens 6er-Pack" },
    { name: "Soda", need: guests * .75 / 4, pack: 1.5, minimumPacks: 6, suffix: "Flaschen", unit: "l", oneSuffix: "Flasche", packLabel: "1,5-l-Flasche · mindestens 6er-Pack", packPrice: 1.5 },
    { name: "Tonic Water", need: guests * .75 / 4, pack: 1, suffix: "Flaschen", unit: "l", oneSuffix: "Flasche", packLabel: "1-l-Flasche", packPrice: 2 },
    { name: "Sprite", need: guests * .75 / 4, pack: 1.5, suffix: "Flaschen", unit: "l", oneSuffix: "Flasche", packLabel: "1,5-l-Flasche", packPrice: 2.25 }
  ];
  items[11].packPrice = 2.25;

  const list = document.querySelector("#shopping-list");
  list.replaceChildren();
  document.querySelector("#shopping-list-guests").textContent = `Für ${guests} Gäste aufrunden`;

  items.forEach((item) => {
    const packs = Math.max(item.minimumPacks || 0, Math.ceil(item.need / item.pack));
    const row = document.createElement("div");
    row.className = "shopping-item";
    const label = document.createElement("span");
    label.textContent = item.name;
    const need = document.createElement("small");
    need.textContent = `Bedarf: ${decimal.format(item.need)} ${item.unit} · ${item.packLabel || `${item.pack} ${item.unit} je Packung`}`;
    label.append(need);
    const quantity = document.createElement("strong");
    const cost = packs * (item.packPrice || 0);
    quantity.innerHTML = `${packs} ${packs === 1 && item.oneSuffix ? item.oneSuffix : item.suffix}<small>${euro.format(cost)}</small>`;
    row.append(label, quantity);
    list.append(row);
  });
}

function update() {
  const additionalGuests = Number(participantSlider.value);
  const includedPendingGuests = pendingToggle.checked ? constants.pendingGuests : 0;
  const calculation = model(additionalGuests);
  const outcomes = outcomeDistribution(additionalGuests, calculation);
  const probabilities = probabilitiesFor(outcomes);

  participantCount.textContent = additionalGuests;
  participantSlider.style.setProperty("--progress", `${additionalGuests / 30 * 100}%`);
  document.querySelector("#total-guests").textContent = `${calculation.guests} Gäste`;
  document.querySelector("#participant-breakdown").textContent =
    `${constants.confirmedGuests} bestätigt + ${includedPendingGuests} pending + ${additionalGuests} zusätzlich`;
  document.querySelector("#expected-income").textContent = euro.format(calculation.expectedIncome);
  document.querySelector("#expected-costs").textContent = euro.format(calculation.costs);
  const averageVariableCost = calculation.guests
    ? calculation.variableCosts.total / calculation.guests
    : 0;
  document.querySelector("#average-variable-cost").textContent = euro.format(averageVariableCost);
  document.querySelector("#variable-cost-summary").textContent =
    `Variable Kosten ansehen · ${euro.format(averageVariableCost)} pro Gast`;
  document.querySelector("#beer-variable-cost").textContent = euro.format(calculation.variableCosts.beerCost);
  document.querySelector("#wine-variable-cost").textContent = euro.format(calculation.variableCosts.wineCost);
  document.querySelector("#mixer-variable-cost").textContent = euro.format(calculation.variableCosts.mixerCost);
  const expectedBid = constants.bidWeights.reduce(
    (sum, bid) => sum + bid.amount * bid.weight,
    0
  );
  document.querySelector("#expected-contribution").textContent = calculation.guests
    ? euro.format(expectedBid - (calculation.variableCosts.total / calculation.guests))
    : euro.format(expectedBid - constants.variableCostPerGuest);
  const fixedCosts = selectedFixedCosts();
  document.querySelector("#fixed-expense-total").textContent = euro.format(fixedCosts);
  document.querySelector("#details-fixed-costs").textContent = euro.format(fixedCosts);
  renderShoppingList(calculation.guests);
  document.querySelector("#expected-result").textContent = formatSignedEuro(calculation.result);
  document.querySelector("#loss-probability").textContent = percent.format(probabilities.loss);
  document.querySelector("#break-even-probability").textContent = percent.format(probabilities.breakEven);
  document.querySelector("#profit-probability").textContent = percent.format(probabilities.profit);

  const verdict = document.querySelector("#verdict");
  verdict.className = "verdict";
  if (calculation.result < -10) {
    verdict.textContent = "Verlust";
    verdict.classList.add("loss");
  } else if (calculation.result <= 10) {
    verdict.textContent = "Kostendeckung";
  } else {
    verdict.textContent = "Gewinn";
    verdict.classList.add("profit");
  }

  const requiredGuests = breakEvenGuests();
  document.querySelector("#break-even-guests").textContent = requiredGuests
    ? decimal.format(requiredGuests)
    : "30,00+";

  renderChart(outcomes);
}

async function loadRegistrations() {
  const response = await fetch("/api/analytics/registrations", {
    headers: { "x-analytics-password": registrationPassword }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Anmeldungen konnten nicht geladen werden.");

  const amountCounts = new Map();
  const confirmedAmounts = payload.confirmedAmounts || [];
  confirmedAmounts.forEach((amountValue) => {
    const amount = Number(amountValue);
    if (amount > 0) amountCounts.set(amount, (amountCounts.get(amount) || 0) + 1);
  });

  constants.confirmedGuests = confirmedAmounts.length;
  constants.confirmedIncome = confirmedAmounts.reduce((sum, amount) => sum + (Number(amount) || 0), 0);
  const pendingAmounts = payload.pendingAmounts || [];
  constants.pendingGuests = pendingAmounts.length;
  constants.pendingIncome = pendingAmounts.reduce((sum, amount) => sum + (Number(amount) || 0), 0);
  constants.bidWeights = [...amountCounts].map(([amount, count]) => ({
    amount,
    weight: count / confirmedAmounts.length
  }));

  document.querySelector("#confirmed-registration-count").textContent = String(confirmedAmounts.length);
  document.querySelector("#confirmed-registration-income").textContent = euro.format(constants.confirmedIncome);
  document.querySelector("#pending-registration-count").textContent = String(constants.pendingGuests);
  document.querySelector("#pending-toggle-amount").textContent = `+ ${euro.format(constants.pendingIncome)}`;
  document.querySelector("#pending-toggle-description").textContent =
    `${constants.pendingGuests} offene 19:30-Anmeldung${constants.pendingGuests === 1 ? "" : "en"}`;
  document.querySelector("#details-confirmed-income").textContent = euro.format(constants.confirmedIncome);
  document.querySelector("#registration-sync-status").textContent =
    payload.dataSource === "local"
      ? "Lokale Testdaten · Im Deployment werden die echten D1-Anmeldungen angezeigt"
      : "Live synchronisiert · Änderungen an Anmeldungen werden direkt übernommen";
  update();
}

function unlock(reloadRegistrations = true) {
  loginPanel.hidden = true;
  calculator.hidden = false;
  sessionStorage.setItem(sessionKey, "true");
  if (reloadRegistrations) {
    loadRegistrations().catch((error) => {
      document.querySelector("#registration-sync-status").textContent = error.message;
    });
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginStatus.textContent = "";
  const valid = await hashPassword(passwordInput.value) === passwordHash;
  if (!valid) {
    loginStatus.textContent = "Das Passwort stimmt nicht.";
    passwordInput.select();
    return;
  }
  registrationPassword = passwordInput.value;
  sessionStorage.setItem(passwordKey, registrationPassword);
  loginStatus.textContent = "Anmeldungen laden …";
  try {
    await loadRegistrations();
  } catch (error) {
    sessionStorage.removeItem(passwordKey);
    registrationPassword = "";
    loginStatus.textContent = error.message === "Unauthorized"
      ? "Passwort stimmt nicht mit den Live-Anmeldungen überein."
      : error.message;
    return;
  }
  unlock(false);
});

logoutButton.addEventListener("click", () => {
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(passwordKey);
  registrationPassword = "";
  calculator.hidden = true;
  loginPanel.hidden = false;
  loginForm.reset();
  passwordInput.focus();
});

participantSlider.addEventListener("input", update);
pendingToggle.addEventListener("change", update);
costToggles.forEach((toggle) => toggle.addEventListener("change", update));
initializeEditableExpenses();
fixedExpenseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = fixedExpenseName.value.trim();
  const amount = Number(fixedExpenseAmount.value);
  if (!name || !Number.isFinite(amount) || amount <= 0) return;

  customFixedExpenses.push({ name, amount });
  persistCustomFixedExpenses();
  renderCustomFixedExpenses();
  fixedExpenseForm.reset();
  fixedExpenseName.focus();
  update();
});
renderCustomFixedExpenses();

if (sessionStorage.getItem(sessionKey) === "true" && registrationPassword) {
  unlock();
}
