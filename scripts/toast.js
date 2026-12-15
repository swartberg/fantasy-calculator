/*
    A short message that slides up from the bottom of the
    screen and goes away by itself, e.g. "Nunn replaced Larkin".
*/

const TOAST_DURATION = 3200;

let toast = null;
let hideTimer = null;


export function showToast(message) {
    if (!toast) {
        toast = document.createElement("div");

        toast.className = "toast";

        // Read out by screen readers without moving focus
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");

        document.body.appendChild(toast);
    }

    toast.textContent = message;

    // Restart the slide-in if a toast is already showing
    toast.classList.remove("is-visible");
    void toast.offsetWidth;
    toast.classList.add("is-visible");

    clearTimeout(hideTimer);

    hideTimer = setTimeout(() => {
        toast.classList.remove("is-visible");
    }, TOAST_DURATION);
}


// "HEZONJA, MARIO" → "Mario Hezonja"
export function displayName(name = "") {
    const [last, first] = String(name).split(",").map(part => part.trim());

    const full = first ? `${first} ${last}` : last;

    return full
        .toLowerCase()
        .replace(/(^|[\s'-])(\p{L})/gu, (_, gap, letter) => gap + letter.toUpperCase());
}
