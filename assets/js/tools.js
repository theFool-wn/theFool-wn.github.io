(() => {
    "use strict";

    const page = document.querySelector("[data-tools-page]");
    if (!page) return;

    const search = page.querySelector("[data-content-search]");
    const empty = page.querySelector("[data-tools-empty]");
    const normalize = (value) => value.normalize("NFKC").toLowerCase().trim();
    const groups = [...page.querySelectorAll("[data-tools-group]")].map((element) => ({
        element,
        list: element.querySelector("ul"),
        cards: [...element.querySelectorAll("[data-tools-card]")].map((card) => ({
            element: card,
            searchText: normalize(card.dataset.toolSearch)
        }))
    }));

    function updateResults() {
        const query = normalize(search.value);
        let total = 0;

        groups.forEach((group, index) => {
            let visible = 0;
            for (const card of group.cards) {
                const matches = card.searchText.includes(query);
                card.element.hidden = !matches;
                if (matches) visible++;
            }
            group.list.hidden = visible === 0;
            group.element.hidden = index > 0 && visible === 0;
            total += visible;
        });

        empty.hidden = total !== 0;
    }

    search.addEventListener("input", updateResults);
    updateResults();
})();