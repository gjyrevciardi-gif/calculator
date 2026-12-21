const display = document.querySelector("#display");
const expression = document.querySelector("#expression");
const keys = document.querySelector(".keys");
const menuButton = document.querySelector("#menuButton");
const markupPanel = document.querySelector("#markupPanel");
const markupInput = document.querySelector("#markupInput");
const historyButton = document.querySelector("#historyButton");
const closeHistoryButton = document.querySelector("#closeHistoryButton");
const historyPanel = document.querySelector("#historyPanel");
const historyList = document.querySelector("#historyList");
const clearButton = document.querySelector("#clearButton");

const state = {
  current: "0",
  queuedNumbers: [],
  queuedOperations: [],
  history: loadHistory(),
  markupPercent: 20,
  lastExpression: "",
  waitingForNumber: false,
};

syncViewportSize();
window.addEventListener("resize", syncViewportSize);
window.addEventListener("orientationchange", () => {
  setTimeout(syncViewportSize, 250);
});

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncViewportSize);
  window.visualViewport.addEventListener("scroll", syncViewportSize);
}

["gesturestart", "gesturechange", "gestureend", "dblclick"].forEach((eventName) => {
  document.addEventListener(eventName, (event) => {
    event.preventDefault();
  }, { passive: false });
});

let lastTouchEnd = 0;
document.addEventListener("touchstart", (event) => {
  if (event.touches.length > 1) {
    event.preventDefault();
  }
}, { passive: false });

document.addEventListener("touchend", (event) => {
  const now = Date.now();
  if (now - lastTouchEnd < 450) {
    event.preventDefault();
  }
  lastTouchEnd = now;
}, { passive: false });

document.addEventListener("touchmove", (event) => {
  if (event.target.closest(".history-list") || event.target.closest("input")) return;
  event.preventDefault();
}, { passive: false });

bindControlButton(menuButton, () => {
  markupPanel.hidden = !markupPanel.hidden;
  menuButton.setAttribute("aria-expanded", String(!markupPanel.hidden));
  fitReadout();
});

bindControlButton(historyButton, () => {
  historyPanel.hidden = false;
  renderHistory();
});

bindControlButton(closeHistoryButton, () => {
  historyPanel.hidden = true;
});

markupInput.addEventListener("input", () => {
  state.markupPercent = Number(markupInput.value) || 0;
  render();
});

keys.addEventListener("touchstart", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  event.preventDefault();
  button.classList.add("is-pressed");
  pressKey(button);
}, { passive: false });

keys.addEventListener("touchend", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  event.preventDefault();
  button.classList.remove("is-pressed");
}, { passive: false });

keys.addEventListener("touchcancel", clearPressedKey);

// Keyboard and assistive-technology activation has no pointerup event.
keys.addEventListener("click", (event) => {
  if (event.detail !== 0) return;
  const button = event.target.closest("button");
  if (button) pressKey(button);
});

keys.addEventListener("pointerdown", (event) => {
  const button = event.target.closest("button");
  if (!button || event.pointerType === "touch") return;
  event.preventDefault();
  button.setPointerCapture?.(event.pointerId);
  button.classList.add("is-pressed");
});

keys.addEventListener("pointerup", (event) => {
  const button = event.target.closest("button");
  if (!button || event.pointerType === "touch") return;
  event.preventDefault();
  button.classList.remove("is-pressed");
  button.releasePointerCapture?.(event.pointerId);
  pressKey(button);
});

["pointercancel", "pointerleave"].forEach((eventName) => {
  keys.addEventListener(eventName, clearPressedKey);
});

function pressKey(button) {
  if (button.dataset.digit) inputDigit(button.dataset.digit);
  if (button.dataset.operation) inputOperation(button.dataset.operation);
  if (button.dataset.action === "decimal") inputDecimal();
  if (button.dataset.action === "all-clear") allClear();
  if (button.dataset.action === "backspace") backspace();
  if (button.dataset.action === "percent") percent();
  if (button.dataset.action === "sign") toggleSign();
  if (button.dataset.action === "equals") evaluate();

  render();
}

function syncViewportSize() {
  const viewport = window.visualViewport;
  const height = viewport?.height || window.innerHeight;
  const top = viewport?.offsetTop || 0;

  document.documentElement.style.setProperty("--viewport-height", `${height}px`);
  document.documentElement.style.setProperty("--viewport-top", `${top}px`);

  // Installed phones can report a viewport that excludes the status bar.
  // Use the physical screen height only for a full-width portrait phone app.
  const installed = window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
  const screenWidth = Math.min(window.screen.width, window.screen.height);
  const screenHeight = Math.max(window.screen.width, window.screen.height);
  const fullScreenPhone = installed && window.matchMedia("(pointer: coarse)").matches
    && window.innerWidth <= 500 && window.innerHeight > window.innerWidth
    && Math.abs(window.innerWidth - screenWidth) <= 1;
  if (fullScreenPhone) {
    document.documentElement.style.setProperty("--standalone-screen-height", `${screenHeight}px`);
  } else {
    document.documentElement.style.removeProperty("--standalone-screen-height");
  }
  requestAnimationFrame(fitReadout);
}

function fitReadout() {
  for (const element of [display, expression]) {
    element.style.fontSize = "";
    if (!element.textContent) continue;
    const style = getComputedStyle(element);
    const canvas = fitReadout.canvas || (fitReadout.canvas = document.createElement("canvas"));
    const context = canvas.getContext("2d");
    if (!context) continue;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const width = context.measureText(element.textContent).width;
    if (width > element.clientWidth) {
      element.style.fontSize = `${parseFloat(style.fontSize) * element.clientWidth / width * .98}px`;
    }
  }
}

function bindControlButton(button, handler) {
  let lastTouch = 0;

  button.addEventListener("touchstart", (event) => {
    event.preventDefault();
    lastTouch = Date.now();
    button.classList.add("is-pressed");
    handler();
  }, { passive: false });

  button.addEventListener("touchend", (event) => {
    event.preventDefault();
    button.classList.remove("is-pressed");
  }, { passive: false });

  button.addEventListener("touchcancel", () => {
    button.classList.remove("is-pressed");
  });

  button.addEventListener("click", () => {
    if (Date.now() - lastTouch < 700) return;
    handler();
  });
}

function clearPressedKey(event) {
  const button = event.target.closest("button");
  if (!button) return;
  button.classList.remove("is-pressed");
}

function inputDigit(digit) {
  if (state.lastExpression && state.waitingForNumber) {
    state.current = "0";
    state.lastExpression = "";
  }

  if (state.waitingForNumber || state.current === "0" || state.current === "") {
    state.current = digit;
    state.waitingForNumber = false;
    return;
  }

  state.current += digit;
}

function inputDecimal() {
  if (state.lastExpression && state.waitingForNumber) {
    state.current = "0";
    state.lastExpression = "";
  }

  if (state.waitingForNumber) {
    state.current = "0.";
    state.waitingForNumber = false;
    return;
  }

  if (!state.current.includes(".")) {
    state.current += ".";
  }
}

function inputOperation(operation) {
  if (state.lastExpression && state.waitingForNumber) {
    state.queuedNumbers.push(parseCurrent());
    state.queuedOperations.push(operation);
    state.lastExpression = "";
    return;
  }

  if (state.waitingForNumber && state.queuedOperations.length > 0) {
    state.queuedOperations[state.queuedOperations.length - 1] = operation;
    return;
  }

  if (state.current === "") return;

  state.queuedNumbers.push(parseCurrent());
  state.queuedOperations.push(operation);
  state.waitingForNumber = true;
}

function evaluate() {
  if (state.queuedOperations.length === 0 || state.waitingForNumber || state.current === "") return;

  const numbers = [...state.queuedNumbers, parseCurrent()];
  let subtotal = numbers[0];

  state.queuedOperations.forEach((operation, index) => {
    const next = numbers[index + 1];

    if (operation === "+") subtotal += next;
    if (operation === "-") subtotal -= next;
    if (operation === "x") subtotal *= next;
    if (operation === "/") subtotal /= next;
  });

  const total = Math.round(subtotal + subtotal * (state.markupPercent / 100));
  const expressionText = buildExpression();

  state.current = formatWhole(total);
  state.lastExpression = expressionText;
  state.history.unshift({
    expression: `${expressionText} + ${formatWhole(state.markupPercent)}%`,
    result: state.current,
  });
  state.history = state.history.slice(0, 4);
  saveHistory();
  state.queuedNumbers = [];
  state.queuedOperations = [];
  state.waitingForNumber = true;
}

function allClear() {
  state.current = "0";
  state.queuedNumbers = [];
  state.queuedOperations = [];
  state.lastExpression = "";
  state.waitingForNumber = false;
}

function backspace() {
  if (state.lastExpression && state.waitingForNumber) {
    state.lastExpression = "";
    state.current = "";
    state.waitingForNumber = false;
    return;
  }

  if (state.waitingForNumber) {
    state.queuedOperations.pop();
    const previousNumber = state.queuedNumbers.pop();

    if (previousNumber !== undefined) {
      state.current = String(previousNumber);
      state.waitingForNumber = false;
    }

    return;
  }

  if (state.current.length <= 1 || (state.current.length === 2 && state.current.startsWith("-"))) {
    if (state.queuedOperations.length > 0) {
      state.queuedOperations.pop();
      const previousNumber = state.queuedNumbers.pop();
      state.current = previousNumber === undefined ? "" : String(previousNumber);
      state.waitingForNumber = false;
      return;
    }

    state.current = "";
    return;
  }

  state.current = state.current.slice(0, -1);
}

function percent() {
  state.current = format(parseCurrent() / 100);
}

function toggleSign() {
  if (state.current === "" || state.current === "0") return;
  state.current = state.current.startsWith("-")
    ? state.current.slice(1)
    : `-${state.current}`;
}

function buildExpression() {
  const parts = [];

  state.queuedNumbers.forEach((number, index) => {
    parts.push(format(number));
    if (state.queuedOperations[index]) {
      parts.push(displayOperation(state.queuedOperations[index]));
    }
  });

  if (!state.waitingForNumber && state.queuedOperations.length > 0) {
    if (state.current === "") return parts.join(" ");
    parts.push(state.current);
  }

  return parts.join("");
}

function format(value) {
  return Number(value).toLocaleString("en-US", {
    maximumFractionDigits: 8,
  });
}

function formatWhole(value) {
  return Math.round(Number(value)).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
}

function parseCurrent() {
  return Number(String(state.current).replaceAll(",", ""));
}

function render() {
  const activeExpression = buildExpression();
  const displayText = state.lastExpression ? state.current : activeExpression || state.current || "0";

  expression.textContent = state.lastExpression;
  display.textContent = displayText;
  fitReadout();
  expression.style.visibility = state.lastExpression ? "visible" : "hidden";
  clearButton.textContent = (state.lastExpression && state.waitingForNumber)
    || (state.current === "0" && state.queuedOperations.length === 0)
    ? "AC"
    : "C";
  renderHistory();

  document.querySelectorAll("[data-operation]").forEach((button) => {
    const selected = state.waitingForNumber
      && state.queuedOperations[state.queuedOperations.length - 1] === button.dataset.operation;
    button.classList.toggle("selected", selected);
  });
}

function displayOperation(operation) {
  if (operation === "/") return "\u00f7";
  if (operation === "x") return "\u00d7";
  if (operation === "-") return "\u2212";
  return operation;
}

function renderHistory() {
  if (state.history.length === 0) {
    historyList.innerHTML = `<div class="history-empty">No calculations yet</div>`;
    return;
  }

  historyList.innerHTML = state.history
    .map((entry) => `
      <div class="history-item">
        <div class="history-expression">${entry.expression}</div>
        <div class="history-result">${entry.result}</div>
      </div>
    `)
    .join("");
}

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem("calculatorHistory")) || [];
  } catch {
    return [];
  }
}

function saveHistory() {
  localStorage.setItem("calculatorHistory", JSON.stringify(state.history));
}

render();
