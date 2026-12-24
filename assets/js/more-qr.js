(() => {
    const qr = document.querySelector(".more-qr");
    if (!qr) return;

    document.addEventListener("click", (event) => {
        if (qr.open && !qr.contains(event.target)) {
            qr.open = false;
        }
    }, true);

    window.addEventListener("blur", () => {
        if (!qr.open) return;
        requestAnimationFrame(() => {
            if (document.activeElement?.matches("iframe")) {
                qr.open = false;
            }
        });
    });
})();