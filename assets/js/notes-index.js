(() => {
    "use strict";

    const catalog = document.querySelector("[data-notes-catalog]");
    if (!catalog) return;

    const list = catalog.querySelector("[data-notes-list]");
    const empty = catalog.querySelector("[data-notes-empty]");
    const search = catalog.querySelector("[data-content-search]");
    const buttons = [...catalog.querySelectorAll("[data-note-keyword]")];
    const normalize = (value) => value.normalize("NFKC").toLowerCase().trim();
    const rows = [...list.querySelectorAll("[data-note-keywords]")].map((element) => ({
        element,
        keywords: JSON.parse(element.dataset.noteKeywords),
        searchText: normalize(element.dataset.noteSearch)
    }));
    const selected = new Set();
    const chinese = document.documentElement.lang === "zh";
    const faces = ["(｡•́︿•̀｡)", "(´･ω･`)", "(•́ ᴗ •̀)"];
    const face = faces[Math.floor(Math.random() * faces.length)];

    function updateResults() {
        let visible = 0;
        const activeKeywords = [...selected];
        const query = normalize(search.value);

        for (const row of rows) {
            const matches =
                row.searchText.includes(query) && activeKeywords.every((keyword) => row.keywords.includes(keyword));
            row.element.hidden = !matches;
            if (matches) visible++;
        }

        list.hidden = visible === 0;
        empty.hidden = visible !== 0;
        empty.textContent = query || selected.size
            ? (chinese ? "还没有这方面的内容呢 " : "Nothing on this topic yet ") + face
            : (chinese ? "暂时还没有内容呢 " : "No notes yet ") + face;
    }

    for (const button of buttons) {
        button.addEventListener("click", () => {
            const keyword = button.dataset.noteKeyword;
            if (selected.has(keyword)) selected.delete(keyword);
            else selected.add(keyword);

            button.setAttribute("aria-pressed", String(selected.has(keyword)));
            updateResults();
        });
    }
    search.addEventListener("input", updateResults);
    updateResults();
})();