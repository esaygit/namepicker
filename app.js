import { createClient } from "@supabase/supabase-js";

const STORAGE_PENDING_KEY = "little-secret-pending-draw";
const STORAGE_LAST_KEY = "little-secret-last-draw";
const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = import.meta.env;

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

function renderProgress(total, remaining) {
  totalNames = total;
  remainingNames = remaining;
  const picked = total - remaining;

  progressCount.textContent = `${picked} / ${total}`;
  progressFill.style.width = total === 0 ? "0%" : `${(picked / total) * 100}%`;
  allDone.hidden = total === 0 || remaining !== 0;
  drawButton.disabled = isDrawing || total === 0 || remaining === 0;
  drawButtonLabel.textContent =
    total === 0 ? "Not ready yet" : remaining === 0 ? "All names drawn" : "Draw a name";
}

function revealName(name) {
  revealRecipient.textContent = name;
  revealCard.hidden = false;
}

function savePendingDraw(requestId) {
  window.sessionStorage.setItem(STORAGE_PENDING_KEY, requestId);
}

function clearPendingDraw() {
  window.sessionStorage.removeItem(STORAGE_PENDING_KEY);
}

function restoreLastDraw() {
  try {
    const saved = window.sessionStorage.getItem(STORAGE_LAST_KEY);
    if (!saved) return;
    const result = JSON.parse(saved);
    if (typeof result.name === "string" && result.name.length > 0) {
      revealName(result.name);
    }
  } catch (error) {
    window.sessionStorage.removeItem(STORAGE_LAST_KEY);
    console.error("Unable to restore the most recent draw.", error);
  }
}

async function refreshStatus() {
  const { data, error } = await supabase.rpc("get_draw_status");
  if (error) throw error;
  if (
    !data ||
    !Number.isSafeInteger(Number(data.total)) ||
    !Number.isSafeInteger(Number(data.remaining))
  ) {
    throw new Error("Supabase returned an invalid draw status.");
  }

  const total = Number(data.total);
  const remaining = Number(data.remaining);
  if (total < 0 || remaining < 0 || remaining > total) {
    throw new Error("Supabase returned inconsistent draw counts.");
  }

  renderProgress(total, remaining);
  connectionStatus.textContent =
    total === 0
      ? "The host is getting the names ready."
      : "Ready when you are.";
  connectionStatus.classList.remove("status-error");
}

async function performDraw(requestId) {
  isDrawing = true;
  drawButton.disabled = true;
  drawButtonLabel.textContent = "Drawing…";
  clearError();
  connectionStatus.textContent = "Picking a name…";

  try {
    const { data, error } = await supabase.rpc("draw_random_name", {
      p_request_id: requestId,
    });
    if (error) throw error;
    if (
      !data ||
      typeof data !== "object" ||
      !Number.isSafeInteger(Number(data.total)) ||
      !Number.isSafeInteger(Number(data.remaining)) ||
      Number(data.total) < 0 ||
      Number(data.remaining) < 0 ||
      Number(data.remaining) > Number(data.total) ||
      (data.name !== null && typeof data.name !== "string")
    ) {
      throw new Error("Supabase returned an invalid draw result.");
    }

    clearPendingDraw();
    renderProgress(Number(data.total), Number(data.remaining));
    if (typeof data.name === "string" && data.name.length > 0) {
      window.sessionStorage.setItem(STORAGE_LAST_KEY, JSON.stringify({ name: data.name }));
      revealName(data.name);
      document.querySelector("#hide-button").focus();
    } else {
      revealCard.hidden = true;
      window.sessionStorage.removeItem(STORAGE_LAST_KEY);
    }
    connectionStatus.textContent =
      data.name === null
        ? "All names have been drawn."
        : "Your person has been picked. Keep it a secret.";
  } catch (error) {
    console.error("Unable to draw a name from Supabase.", error);
    showError("Couldn't draw a name. Please try again.");
    connectionStatus.textContent = "The draw isn't available right now.";
  } finally {
    isDrawing = false;
    drawButton.disabled = totalNames === 0 || remainingNames === 0;
    if (remainingNames > 0 && drawButtonLabel.textContent === "Drawing…") {
      drawButtonLabel.textContent = "Pick a name";
    }
  }
}

async function startDraw() {
  const requestId =
    window.sessionStorage.getItem(STORAGE_PENDING_KEY) || window.crypto.randomUUID();
  savePendingDraw(requestId);
  await performDraw(requestId);
}

async function initialize() {
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) {
    showError("This draw isn't ready yet. Please try again later.");
    connectionStatus.textContent = "The draw isn't ready yet.";
    drawButton.disabled = true;
    return;
  }

  try {
    supabase = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY);
  } catch (error) {
    console.error("Invalid Supabase configuration.", error);
    showError("Something went wrong. Please try again later.");
    connectionStatus.textContent = "The draw isn't ready yet.";
    drawButton.disabled = true;
    return;
  }

  restoreLastDraw();

  try {
    await refreshStatus();
  } catch (error) {
    console.error("Unable to connect to the shared draw in Supabase.", error);
    showError("Couldn't load the draw. Please refresh and try again.");
    connectionStatus.textContent = "The draw isn't available right now.";
    drawButton.disabled = true;
  }

  const pendingRequest = window.sessionStorage.getItem(STORAGE_PENDING_KEY);
  if (pendingRequest) await performDraw(pendingRequest);

  window.setInterval(async () => {
    try {
      await refreshStatus();
    } catch (error) {
      console.error("Unable to refresh the shared draw status.", error);
      connectionStatus.textContent = "Can't update the count right now.";
      connectionStatus.classList.add("status-error");
    }
  }, 15000);
}

drawButton.addEventListener("click", startDraw);
document.querySelector("#hide-button").addEventListener("click", () => {
  revealCard.hidden = true;
  window.sessionStorage.removeItem(STORAGE_LAST_KEY);
});

renderProgress(0, 0);
initialize();
