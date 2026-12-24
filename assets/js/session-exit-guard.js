export function guardSessionExit() {
    function confirmExit(event) {
        event.preventDefault();
        event.returnValue = true;
    }

    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
}