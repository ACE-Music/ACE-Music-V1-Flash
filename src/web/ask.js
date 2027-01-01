// What the page asks a person: yes or no, or a line of text. A browser has windows of its own for
// that. The desktop client shows none of them (its webview takes confirm() for a yes at once, and
// has no prompt()), so there the page draws the window itself, as it does before it deletes a song.
import {el} from "/dom.js";
import {t} from "/i18n.js";

const CLIENT = new URLSearchParams(location.search).get("client") === "desktop";

/** Show the question with what is under it; whether OK was pressed. */
function show(text, first, ...fields) {
  return new Promise((done) => {
    const say = el("p", {id: "ask-text", textContent: text, dir: "auto"});
    const cancel = el("button", {type: "button", value: "", textContent: t("song.cancel")}), ok = el("button", {type: "submit", value: "ok", className: "primary", textContent: t("ask.ok")});
    const form = el("form", {method: "dialog"}, say, ...fields, el("div", {}, cancel, ok)), dialog = el("dialog", {className: "ask-dialog", returnValue: ""}, form);
    dialog.setAttribute("aria-labelledby", "ask-text");
    cancel.onclick = () => dialog.close("");
    dialog.onkeydown = (event) => event.stopPropagation();      // the page has shortcuts of its own
    dialog.onclose = () => { dialog.remove(); done(dialog.returnValue === "ok"); };
    document.body.append(dialog);
    dialog.showModal();
    (first || cancel).focus();
    first?.select();
  });
}

/** Whether the person agrees. */
export const confirmed = async (question) => CLIENT ? show(question) : confirm(question);

/** The line the person enters, or null when they think better of it. */
export async function entered(label, value = "") {
  if (!CLIENT) return prompt(label, value);
  const field = el("input", {type: "text", value, autocomplete: "off", dir: "auto"});
  field.setAttribute("aria-labelledby", "ask-text");
  return await show(label, field, field) ? field.value : null;
}
