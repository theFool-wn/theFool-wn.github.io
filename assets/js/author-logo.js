(() => {
    const toggle = document.querySelector("[data-avatar-toggle]");
    if (!toggle) return;

    const card = document.getElementById(toggle.getAttribute("aria-controls"));
    const logo = card?.querySelector(".author-logo__image--front");
    const avatar = card?.querySelector(".author-logo__image--avatar");
    if (!logo || !avatar) return;

    let angle = 0;
    toggle.hidden = false;
    toggle.addEventListener("click", (event) => {
        angle += 180;
        const showAvatar = angle % 360 === 180;
        card.style.setProperty("--author-logo-angle", angle + "deg");
        toggle.setAttribute("aria-pressed", String(showAvatar));
        logo.setAttribute("aria-hidden", String(showAvatar));
        avatar.setAttribute("aria-hidden", String(!showAvatar));
        if (event.detail > 0) toggle.blur();
    });
})();