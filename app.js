import { createClient } from "@supabase/supabase-js";

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = import.meta.env;

const participantName = document.querySelector("#participant-name");
const drawButton = document.querySelector("#draw-button");
const drawButtonLabel = document.querySelector("#draw-button-label");
const formError = document.querySelector("#form-error");
const connectionStatus = document.querySelector("#connection-status");
const progressCount = document.querySelector("#progress-count");
const progressFill = document.querySelector("#progress-fill");
const revealCard = document.querySelector("#reveal-card");
const revealRecipient = document.querySelector("#reveal-recipient");
const allDone = document.querySelector("#all-done");

let supabase;
let totalNames = 0;
let remainingNames = 0;
let isDrawing = false;
let resultForName = "";

function normalizedName(name) {
  return name.trim().toLowerCase();
}

function showError(message) {
  formError.textContent = message;
  formError.hidden = false;
  connectionStatus.classList.add("status-error");
}

function clearError() {
  formError.textContent = "";
  formError.hidden = true;
  connectionStatus.classList.remove("status-error");
}

function updateButton() {
  const ready = totalNames >= 2 && participantName.value.trim().length > 0;
  drawButton.disabled = isDrawing || !ready;
  drawButtonLabel.textContent = totalNames < 2 ? "Not ready yet" : "See my person";
}

function renderProgress(total, remaining) {
  totalNames = total;
  remainingNames = remaining;
  const picked = total - remaining;

  progressCount.textContent = `${picked} / ${total}`;
  progressFill.style.width = total === 0 ? "0%" : `${(picked / total) * 100}%`;
  allDone.hidden = total === 0 || remaining !== 0;
  updateButton();
}

function revealName(name, enteredName) {
  revealRecipient.textContent = name;
  resultForName = normalizedName(enteredName);
  revealCard.hidden = false;
}

async function refreshStatus() {
  const { data, error } = await supabase.rpc("get_draw_status");
  if (error) throw error;
  if (
    !data ||
    !Number.isSafeInteger(Number(data.total)) ||
    !Number.isSafeInteger(Number(data.remaining))
  ) {
    throw new Error("The draw returned an invalid count.");
  }

  const total = Number(data.total);
  const remaining = Number(data.remaining);
  if (total < 0 || remaining < 0 || remaining > total) {
    throw new Error("The draw returned an invalid count.");
  }

  renderProgress(total, remaining);
  connectionStatus.textContent =
    total === 0
      ? "The host is getting the names ready."
      : total < 2
        ? "At least two names are needed."
        : "Ready when you are.";
  connectionStatus.classList.remove("status-error");
}

function showDrawError(code) {
  const messages = {
    name_required: "Enter your name first.",
    name_not_found: "We couldn't find that name. Check the spelling and try again.",
    not_enough_names: "There aren't enough names to start the draw yet.",
    draw_setup: "The draw isn't ready yet. Please ask the host for help.",
  };
  showError(messages[code] || "Couldn't draw a name. Please try again.");
}

async function drawForParticipant() {
  const enteredName = participantName.value.trim();
  if (!enteredName) {
    showError("Enter your name first.");
    participantName.focus();
    return;
  }

  isDrawing = true;
  clearError();
  updateButton();
  connectionStatus.textContent = "Finding your name…";

  try {
    const { data, error } = await supabase.rpc("draw_random_name", {
      p_drawer_name: enteredName,
    });
    if (error) throw error;
    if (!data || typeof data !== "object") {
      throw new Error("The draw returned an invalid result.");
    }

    if (typeof data.error === "string") {
      showDrawError(data.error);
      return;
    }

    if (
      typeof data.name !== "string" ||
      data.name.length === 0 ||
      !Number.isSafeInteger(Number(data.total)) ||
      !Number.isSafeInteger(Number(data.remaining)) ||
      Number(data.total) < 0 ||
      Number(data.remaining) < 0 ||
      Number(data.remaining) > Number(data.total) ||
      typeof data.already_drawn !== "boolean"
    ) {
      throw new Error("The draw returned an invalid result.");
    }

    renderProgress(Number(data.total), Number(data.remaining));
    revealName(data.name, enteredName);
    connectionStatus.textContent = data.already_drawn
      ? "You already drew. This is the same name."
      : "Your person is ready. Keep it a secret.";
    document.querySelector("#hide-button").focus();
  } catch (error) {
    console.error("Unable to complete the name draw.", error);
    showError("Couldn't draw a name. Please try again.");
    connectionStatus.textContent = "The draw isn't available right now.";
  } finally {
    isDrawing = false;
    updateButton();
  }
}

function handleNameInput() {
  clearError();
  if (
    !revealCard.hidden &&
    normalizedName(participantName.value) !== resultForName
  ) {
    revealCard.hidden = true;
    resultForName = "";
  }
  updateButton();
}

function hideName() {
  revealCard.hidden = true;
  resultForName = "";
  participantName.value = "";
  clearError();
  updateButton();
  participantName.focus();
}

async function initialize() {
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) {
    showError("This draw isn't ready yet. Please try again later.");
    connectionStatus.textContent = "The draw isn't ready yet.";
    return;
  }

  try {
    supabase = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY);
  } catch (error) {
    console.error("Invalid draw settings.", error);
    showError("Something went wrong. Please try again later.");
    connectionStatus.textContent = "The draw isn't ready yet.";
    return;
  }

  try {
    await refreshStatus();
  } catch (error) {
    console.error("Unable to load the draw.", error);
    showError("Couldn't load the draw. Please refresh and try again.");
    connectionStatus.textContent = "The draw isn't available right now.";
  }

  window.setInterval(async () => {
    try {
      await refreshStatus();
    } catch (error) {
      console.error("Unable to update the draw count.", error);
      connectionStatus.textContent = "Can't update the count right now.";
      connectionStatus.classList.add("status-error");
    }
  }, 15000);
}

participantName.addEventListener("input", handleNameInput);
drawButton.addEventListener("click", drawForParticipant);
document.querySelector("#hide-button").addEventListener("click", hideName);

renderProgress(0, 0);
initialize();
