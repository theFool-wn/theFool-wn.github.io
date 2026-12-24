(() => {
    const root = document.documentElement;
    const navigation = document.querySelector("[data-site-nav]");
    const navigationBar = navigation?.querySelector(".site-nav__bar");
    const backToTop = document.querySelector("[data-back-to-top]");
    const footer = document.querySelector(".site-footer");

    function updateScrollEffects() {
        const pageBounds = root.getBoundingClientRect();
        const barTop = navigationBar?.getBoundingClientRect().top;
        const footerTop = footer?.getBoundingClientRect().top ?? window.innerHeight;
        const visible = window.scrollY > 0;

        if (navigationBar) {
            navigationBar.style.setProperty("--site-nav-gradient-height", pageBounds.height + "px");
            navigationBar.style.setProperty("--site-nav-gradient-y", pageBounds.top - barTop + "px");
        }

        if (backToTop) {
            if (!visible && document.activeElement === backToTop) {
                navigation?.focus({ preventScroll: true });
            }
            const footerInset = Math.max(0, window.innerHeight - footerTop);
            backToTop.classList.toggle("site-back-top--visible", visible);
            backToTop.tabIndex = visible ? 0 : -1;
            backToTop.style.setProperty("--site-back-top-footer-inset", footerInset + "px");
        }
    }

    if (backToTop) {
        backToTop.hidden = false;
        backToTop.addEventListener("click", (event) => {
            if (event.detail > 0) backToTop.blur();
            window.scrollTo({
                top: 0,
                behavior: "smooth"
            });
        });
    }

    if (navigationBar || backToTop) {
        window.addEventListener("scroll", updateScrollEffects, { passive: true });
        window.addEventListener("resize", updateScrollEffects);
        window.addEventListener("pageshow", updateScrollEffects);
        if (typeof ResizeObserver === "function") {
            new ResizeObserver(updateScrollEffects).observe(root);
        }
        updateScrollEffects();
    }

    const navigationRow = navigation?.querySelector(".site-nav__inner");
    const menuToggle = navigation?.querySelector("[data-nav-toggle]");
    const menuPanel = navigation?.querySelector(".site-nav__panel");
    const drawer = navigation?.querySelector(".site-nav__drawer");
    const closeButton = drawer?.querySelector("[data-nav-close]");

    if (navigationRow && menuToggle && menuPanel && closeButton && typeof drawer.showModal === "function") {
        const mobile = window.matchMedia("(max-width: 720px)");
        let historyBackPending = false;

        function isMenuHistoryEntry() {
            return window.history.state?.siteNavigationDrawer === true;
        }

        function leaveMenuHistoryEntry() {
            if (historyBackPending || !isMenuHistoryEntry()) return;
            historyBackPending = true;
            window.history.back();
        }

        function showMenu() {
            if (!drawer.open) drawer.showModal();
            drawer.classList.remove("site-nav__drawer--closing");
            drawer.style.removeProperty("--site-nav-drawer-close-from");
            menuToggle.setAttribute("aria-expanded", "true");
            root.classList.add("site-nav--drawer-open");
        }

        function closeMenu(restoreFocus = false) {
            if (drawer.open) drawer.close();
            drawer.classList.remove("site-nav__drawer--closing");
            drawer.style.removeProperty("--site-nav-drawer-close-from");
            menuToggle.setAttribute("aria-expanded", "false");
            root.classList.remove("site-nav--drawer-open");

            if (restoreFocus && mobile.matches) {
                menuToggle.focus({ preventScroll: true });
            } else if (document.activeElement === menuToggle) {
                menuToggle.blur();
            }
        }

        async function dismissMenu(restoreFocus = false) {
            if (!drawer.open || drawer.classList.contains("site-nav__drawer--closing")) return;

            // Continue from the current position if the drawer is still opening.
            drawer.style.setProperty("--site-nav-drawer-close-from", getComputedStyle(drawer).transform);
            drawer.classList.add("site-nav__drawer--closing");
            const animation = drawer.getAnimations().find((item) => item.animationName === "site-nav-drawer-out");

            if (animation) {
                try {
                    await animation.finished;
                } catch {
                    // Resizing or reopening can cancel the closing animation.
                    return;
                }
            }

            closeMenu(restoreFocus);
        }

        function requestMenuClose(restoreFocus = false) {
            dismissMenu(restoreFocus);
            leaveMenuHistoryEntry();
        }

        function syncMenuWithHistory() {
            historyBackPending = false;
            if (mobile.matches && isMenuHistoryEntry()) {
                showMenu();
                return;
            }

            const activeElement = document.activeElement;
            dismissMenu(drawer.contains(activeElement) && activeElement.matches(":focus-visible"));
        }

        function placeMenu() {
            const activeElement = document.activeElement;
            const keyboardFocus = activeElement?.matches(":focus-visible");
            if (mobile.matches) {
                drawer.append(menuPanel);
                if (keyboardFocus && menuPanel.contains(activeElement)) menuToggle.focus({ preventScroll: true });
                if (!historyBackPending && isMenuHistoryEntry()) showMenu();
                return;
            }

            const menuHasFocus = keyboardFocus && (drawer.contains(activeElement) || activeElement === menuToggle);
            if (menuToggle.getAttribute("aria-expanded") === "true") {
                closeMenu();
                leaveMenuHistoryEntry();
            }
            navigationRow.append(menuPanel);
            if (menuHasFocus) {
                const activeLink = menuPanel.querySelector('[aria-current="page"]') || menuPanel.querySelector("a");
                activeLink?.focus({ preventScroll: true });
            }
        }

        placeMenu();
        mobile.addEventListener("change", placeMenu);
        window.addEventListener("popstate", syncMenuWithHistory);

        menuToggle.addEventListener("click", () => {
            if (!mobile.matches || drawer.open || historyBackPending) return;
            if (!isMenuHistoryEntry()) {
                try {
                    window.history.pushState({ ...window.history.state, siteNavigationDrawer: true }, "");
                } catch (error) {
                    if (error.name !== "SecurityError") throw error;
                }
            }
            showMenu();
        });
        closeButton.addEventListener("click", (event) => requestMenuClose(event.detail === 0));
        drawer.addEventListener("cancel", (event) => {
            event.preventDefault();
            requestMenuClose(true);
        });
        drawer.addEventListener("close", () => {
            if (drawer.open || menuToggle.getAttribute("aria-expanded") !== "true") return;
            closeMenu(menuToggle.matches(":focus-visible"));
            leaveMenuHistoryEntry();
        });
        drawer.addEventListener("click", (event) => {
            if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) requestMenuClose();
        });
        menuPanel.addEventListener("click", (event) => {
            const link = event.target.closest("a");
            if (!link || !drawer.open || event.defaultPrevented) return;
            if (drawer.classList.contains("site-nav__drawer--closing") || historyBackPending) {
                event.preventDefault();
                return;
            }

            const sameTab =
                event.button === 0 &&
                !event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                (!link.target || link.target === "_self") &&
                !link.hasAttribute("download");

            if (!sameTab || !isMenuHistoryEntry()) {
                requestMenuClose(event.detail === 0);
                return;
            }

            event.preventDefault();
            if (link.href === window.location.href) {
                requestMenuClose(event.detail === 0);
                return;
            }

            // Replace the temporary menu entry with the destination page.
            closeMenu();
            window.location.replace(link.href);
        });
        navigation.classList.add("site-nav--enhanced");
        menuToggle.disabled = false;
    }
})();