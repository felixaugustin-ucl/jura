const loginPanel = document.querySelector("#login-panel");
const dashboard = document.querySelector("#dashboard");
const loginForm = document.querySelector("#login-form");
const loginStatus = document.querySelector("#login-status");
const passwordInput = document.querySelector("#password");
const logoutButton = document.querySelector("#logout-button");
const dashboardStatus = document.querySelector("#dashboard-status");
const registrationsBody = document.querySelector("#registrations-body");

let password = sessionStorage.getItem("majid-moderator-password") || "";

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-admin-password": password,
      ...(options.headers || {})
    }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Aktion fehlgeschlagen.");
  return payload;
}

function renderRegistrations(registrations, proposals) {
  registrationsBody.replaceChildren();
  const pendingByRegistration = new Map(
    proposals.map((proposal) => [proposal.registration_id, proposal])
  );

  for (const registration of registrations) {
    const proposal = pendingByRegistration.get(registration.id);
    const row = document.createElement("tr");

    for (const value of [
      `${registration.first_name} ${registration.last_name}`,
      registration.phone,
      registration.slot,
      registration.amount ? `${registration.amount} €` : "—",
      registration.status
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "actions";

    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "action-button action-confirm";
    accept.textContent = proposal?.proposed_status === "confirmed" ? "Approval proposed" : "Approve asap";
    accept.disabled = proposal?.proposed_status === "confirmed";
    accept.addEventListener("click", () => propose(registration.id, "confirmed"));

    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "action-button";
    reject.textContent = proposal?.proposed_status === "rejected" ? "Rejection proposed" : "Propose rejection";
    reject.disabled = proposal?.proposed_status === "rejected";
    reject.addEventListener("click", () => {
      if (window.confirm(`Ablehnung für ${registration.first_name} ${registration.last_name} vorschlagen?`)) {
        propose(registration.id, "rejected");
      }
    });

    actions.append(accept, reject);
    actionsCell.append(actions);
    row.append(actionsCell);
    registrationsBody.append(row);
  }
}

async function loadDashboard() {
  try {
    const payload = await api("/api/moderator/registrations");
    renderRegistrations(payload.registrations || [], payload.proposals || []);
    dashboardStatus.textContent = "";
  } catch (error) {
    if (error.message === "Unauthorized") {
      sessionStorage.removeItem("majid-moderator-password");
      password = "";
      showLogin();
    }
    dashboardStatus.textContent = error.message;
  }
}

async function propose(id, status) {
  try {
    await api("/api/moderator/propose", {
      method: "POST",
      body: JSON.stringify({ password, id, status })
    });
    dashboardStatus.textContent = "Vorschlag gespeichert. Felix muss ihn freigeben.";
    await loadDashboard();
  } catch (error) {
    dashboardStatus.textContent = error.message;
  }
}

function showDashboard() {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  loadDashboard();
}

function showLogin() {
  dashboard.hidden = true;
  loginPanel.hidden = false;
  passwordInput.value = "";
  passwordInput.focus();
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  password = passwordInput.value;
  loginStatus.textContent = "Prüfe...";
  try {
    await api("/api/moderator/registrations");
    sessionStorage.setItem("majid-moderator-password", password);
    loginStatus.textContent = "";
    showDashboard();
  } catch (error) {
    loginStatus.textContent = error.message === "Unauthorized" ? "Passwort falsch." : error.message;
  }
});

logoutButton.addEventListener("click", () => {
  sessionStorage.removeItem("majid-moderator-password");
  password = "";
  showLogin();
});

if (password) showDashboard();
else showLogin();
