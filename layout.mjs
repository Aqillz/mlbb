export const sectionNames = {
  standings: "Standings",
  scouting: "Scouting notes",
  results: "Series results",
  teams: "Team performance",
};

const key = "matchlab.layout.v1";
const defaults = () => ({
  title: "Matchlab", density: "comfortable",
  sections: Object.keys(sectionNames).map(id => ({ id, visible: true })),
});

export function loadLayout() {
  const layout = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!saved) return layout;
    if (typeof saved.title === "string" && saved.title.trim()) layout.title = saved.title.trim().slice(0, 36);
    if (saved.density === "compact") layout.density = "compact";
    if (Array.isArray(saved.sections)) {
      const order = new Map(saved.sections.filter(row => row && Object.hasOwn(sectionNames, row.id))
        .map(row => [row.id, { id: row.id, visible: row.visible !== false }]));
      for (const section of layout.sections) if (!order.has(section.id)) order.set(section.id, section);
      layout.sections = [...order.values()];
    }
  } catch {
    return layout;
  }
  return layout;
}

export function applyLayout(layout) {
  document.querySelector("#dashboard-name").textContent = layout.title;
  document.title = "MLBB " + layout.title;
  document.body.dataset.density = layout.density;
}

export function enableLayoutEditor(getLayout, onSave) {
  const dialog = document.querySelector("#layout-dialog");
  const form = document.querySelector("#layout-form");
  const status = document.querySelector("#layout-status");
  const list = document.querySelector("#layout-sections");
  let draft;

  function refreshSections(focusId) {
    list.replaceChildren(...draft.sections.map((section, index) => {
      const row = document.createElement("div");
      row.className = "layout-row";
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = section.visible;
      checkbox.addEventListener("change", () => { section.visible = checkbox.checked; });
      label.append(checkbox, sectionNames[section.id]);
      row.append(label);
      for (const [caption, direction] of [["Up", -1], ["Down", 1]]) {
        const move = document.createElement("button");
        move.type = "button";
        move.className = "button";
        move.textContent = caption;
        move.id = `move-${section.id}-${caption}`;
        move.setAttribute("aria-label", `Move ${sectionNames[section.id]} ${caption.toLowerCase()}`);
        const next = index + direction;
        move.disabled = next < 0 || next >= draft.sections.length;
        move.addEventListener("click", () => {
          [draft.sections[index], draft.sections[next]] = [draft.sections[next], section];
          refreshSections(move.id);
        });
        row.append(move);
      }
      return row;
    }));
    if (focusId) {
      const button = document.getElementById(focusId);
      (button.disabled ? button.parentElement.querySelector("button:enabled") : button)?.focus();
    }
  }

  function populate(layout) {
    draft = structuredClone(layout);
    form.elements.title.value = draft.title;
    form.elements.density.value = draft.density;
    status.textContent = "";
    refreshSections();
  }

  document.querySelector("#edit-layout").addEventListener("click", () => {
    populate(getLayout());
    dialog.showModal();
  });
  document.querySelector("#layout-cancel").addEventListener("click", () => dialog.close());
  document.querySelector("#layout-reset").addEventListener("click", () => populate(defaults()));
  form.addEventListener("submit", event => {
    event.preventDefault();
    draft.title = form.elements.title.value.trim();
    draft.density = form.elements.density.value;
    if (!draft.title) {
      status.textContent = "Enter a dashboard name.";
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      status.textContent = "Browser storage is unavailable. The layout could not be saved.";
      return;
    }
    onSave(draft);
    dialog.close();
  });
}
