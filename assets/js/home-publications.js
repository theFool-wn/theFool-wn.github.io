import { Cite, plugins } from "./vendor/citation/core.js";
import "./vendor/citation/plugin-bibtex.js";

const nameFields = ["literal", "given", "dropping-particle", "non-dropping-particle", "family", "suffix"];
const correspondingMark = /\s*(?:<sup>\s*[*∗⁎]\s*<\/sup>|\\?[*∗⁎])+\s*$/iu;
const referenceTypes = {
    "article-journal": "J",
    "article-magazine": "J",
    "article-newspaper": "N",
    "paper-conference": "C",
    book: "M",
    chapter: "M",
    thesis: "D",
    patent: "P",
    report: "R",
    standard: "S",
    article: "PP",
    dataset: "DS",
    webpage: "EB"
};
const section = document.querySelector("[data-home-publications]");

if (section) loadPublications(section);

function plainText(value) {
    return String(value ?? "").replace(/<\/?(?:i|b|sup|sub|span)(?:\s+[^>]*)?>/gi, "");
}

function normalizeName(name) {
    return name
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\s,，]+/g, "");
}

function publicationLanguage(paper, fields) {
    const language = (fields.language || fields.langid || paper.language || "").trim();
    if (/^(?:zh(?:[-_].+)?|chinese|中文)$/i.test(language)) return "zh-CN";
    if (/^(?:en(?:[-_].+)?|english|american|british)$/i.test(language)) return "en-US";
    return language || (/\p{Script=Han}/u.test(paper.title) ? "zh-CN" : "en-US");
}

function abbreviatedName(author) {
    const han = /^\p{Script=Han}+$/u;
    if (author.literal) return author.literal;
    if (han.test(author.family) && han.test(author.given)) return author.family + author.given;
    const initials = (author.given || "")
        .split(/[\s.\p{Pd}]+/u)
        .map((part) => part.match(/^\p{L}\p{M}*/u)?.[0] || "")
        .join("")
        .toUpperCase();
    return [author["non-dropping-particle"], author.family, initials, author["dropping-particle"], author.suffix]
        .filter(Boolean)
        .join(" ");
}

function prepareAuthors(authors, markedPositions, aliases) {
    return authors.map((author, index) => {
        const cleaned = { ...author };
        let corresponding = markedPositions.has(index + 1);
        for (const field of nameFields) {
            if (!cleaned[field]) continue;
            if (correspondingMark.test(cleaned[field])) corresponding = true;
            cleaned[field] = plainText(cleaned[field].replace(correspondingMark, "")).trim();
        }
        const givenFirst =
            cleaned.literal ||
            nameFields
                .slice(1)
                .map((field) => cleaned[field])
                .filter(Boolean)
                .join(" ");
        const familyFirst = [cleaned["non-dropping-particle"], cleaned.family, cleaned.given, cleaned.suffix]
            .filter(Boolean)
            .join(" ");
        const own = [givenFirst, familyFirst].some((name) => aliases.has(normalizeName(name)));
        return { name: abbreviatedName(cleaned), own, corresponding, cleaned };
    });
}

function renderAuthors(node, authors, limit, chinese, correspondingLabel) {
    const namedAuthors = authors.at(-1)?.name === "others" ? authors.slice(0, -1) : authors;
    const visible = limit ? namedAuthors.slice(0, limit) : namedAuthors;
    if (!visible.length) return;
    const separator = chinese ? "，" : ", ";
    visible.forEach((author, index) => {
        if (index > 0) node.append(separator);
        if (author.own) {
            const strong = document.createElement("strong");
            strong.textContent = author.name;
            node.append(strong);
        } else {
            node.append(author.name);
        }
        if (author.corresponding) {
            const mark = document.createElement("sup");
            mark.textContent = "*";
            mark.title = correspondingLabel;
            mark.setAttribute("aria-label", correspondingLabel);
            node.append(mark);
        }
    });
    if (visible.length < authors.length) {
        node.append(separator, chinese ? "等. " : "et al. ");
    } else {
        node.append(node.textContent.endsWith(".") ? " " : ". ");
    }
}

function publicationYear(paper) {
    return paper.issued?.["date-parts"]?.[0]?.[0];
}

function endSentence(text) {
    return text && (/[.!?。！？]$/.test(text) ? text : text + ".");
}

function referenceText(paper, entry, chinese) {
    const type = referenceTypes[paper.type] || "Z";
    const title = plainText(paper.title) || entry?.label || paper.id;
    const year = publicationYear(paper);
    const venue = plainText(paper["container-title"] || paper["event-title"]);
    const comma = chinese ? "，" : ", ";
    const colon = chinese ? "：" : ": ";
    const patentNumber = type === "P" && paper.number ? colon + paper.number : "";
    const markedTitle = `${title}${patentNumber}[${type}]`;

    if (["J", "N"].includes(type)) {
        const issue = paper.issue ? (chinese ? `（${paper.issue}）` : `(${paper.issue})`) : "";
        const yearAndVolume = [year, paper.volume].filter(Boolean).join(comma) + issue;
        const periodical = [venue, yearAndVolume].filter(Boolean).join(comma);
        // Citation.js maps BibLaTeX eid to number when a journal uses article numbers.
        const locator = paper.page || paper.number || entry?.properties?.articleno;
        const publication = [periodical, locator].filter(Boolean).join(colon);
        return [endSentence(markedTitle), endSentence(publication)].filter(Boolean).join(" ");
    }

    const work = venue ? `${markedTitle}//${venue}` : markedTitle;
    const publisher = [paper["publisher-place"], paper.publisher || paper.authority].filter(Boolean).join(colon);
    const imprint = [publisher, year].filter(Boolean).join(comma);
    const publication = [imprint, paper.page].filter(Boolean).join(colon);
    return [endSentence(work), endSentence(publication)].filter(Boolean).join(" ");
}

function webUrl(value, base) {
    if (!value) return "";
    try {
        const url = new URL(value, base);
        return ["https:", "http:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
}

function doiIdentifier(doi) {
    const identifier = doi?.trim().replace(/^(https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "");
    return /^10\.\d{4,9}\/\S+$/i.test(identifier) ? identifier : "";
}

function appendReferenceLink(node, text, url, prefix = "") {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = text;
    node.append(" " + prefix, link, ".");
}

function formatBibtex(paper, entry) {
    const bibtex = entry ?? new Cite([paper]).format("bibtex", { format: "object" })[0];
    const fields = Object.entries(bibtex.properties).map(([field, value]) => `    ${field} = {${value}}`);
    return `@${bibtex.type}{${bibtex.label},\n${fields.join(",\n")}\n}`;
}

function bindCitation(row, id, labels, getText) {
    const toggle = row.querySelector("[data-cite-toggle]");
    const panel = row.querySelector("[data-cite-panel]");
    const title = panel.querySelector("[data-cite-title]");
    const close = panel.querySelector("[data-cite-close]");
    const formats = [...panel.querySelectorAll("[data-cite-format]")];
    const preview = panel.querySelector("[data-cite-text]");
    const copy = panel.querySelector("[data-copy-citation]");
    const status = panel.querySelector("[data-cite-status]");
    let currentFormat;
    let revision = 0;
    let copyRevision = 0;
    let copyFeedbackTimer;
    let pressedOnBackdrop = false;

    function resetCopyFeedback() {
        copyRevision += 1;
        clearTimeout(copyFeedbackTimer);
        copy.textContent = labels.copy;
    }

    function isBackdrop(event) {
        if (event.target !== panel) return false;
        const { left, right, top, bottom } = panel.getBoundingClientRect();
        return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
    }

    async function selectFormat(button) {
        const format = button.dataset.citeFormat;
        const currentRevision = ++revision;
        resetCopyFeedback();
        currentFormat = button;
        formats.forEach((format) => format.setAttribute("aria-pressed", String(format === button)));
        preview.dataset.format = format;
        preview.value = "";
        copy.disabled = true;
        status.textContent = labels.loading;

        try {
            const citation = await getText(format);
            if (currentRevision !== revision) return;
            preview.value = citation;
            copy.disabled = false;
            status.textContent = "";
        } catch (error) {
            if (currentRevision !== revision) return;
            status.textContent = labels.error;
            console.error("Could not format homepage citation", error);
        }
    }

    panel.id = id;
    title.id = `${id}-title`;
    panel.setAttribute("aria-labelledby", title.id);
    toggle.setAttribute("aria-controls", id);
    toggle.addEventListener("click", () => {
        panel.showModal();
        toggle.setAttribute("aria-expanded", "true");
        if (!preview.value) selectFormat(currentFormat ?? formats[0]);
    });
    close.addEventListener("click", () => panel.close());
    panel.addEventListener("close", () => {
        toggle.setAttribute("aria-expanded", "false");
        pressedOnBackdrop = false;
        resetCopyFeedback();
    });
    panel.addEventListener("pointerdown", (event) => {
        pressedOnBackdrop = isBackdrop(event);
    });
    panel.addEventListener("click", (event) => {
        if (pressedOnBackdrop && isBackdrop(event)) panel.close();
        pressedOnBackdrop = false;
    });
    formats.forEach((format) => format.addEventListener("click", () => selectFormat(format)));
    copy.addEventListener("click", async () => {
        resetCopyFeedback();
        const text = preview.value;
        const copiedRevision = copyRevision;
        status.textContent = "";
        try {
            await navigator.clipboard.writeText(text);
            if (copiedRevision !== copyRevision || !panel.open) return;
            const check = document.createElement('i');
            check.className = 'fa-solid fa-check';
            check.setAttribute('aria-hidden', 'true');
            copy.replaceChildren(check, ' ' + labels.copied);
            copyFeedbackTimer = setTimeout(resetCopyFeedback, 1800);
        } catch {
            if (copiedRevision !== copyRevision || !panel.open) return;
            preview.focus();
            preview.select();
            status.textContent = labels.copy_error;
        }
    });
}

function renderPaper(paper, entry, index, options) {
    const row = options.template.content.cloneNode(true);
    const authorField = paper.author?.length ? "author" : "editor";
    const fields = entry?.properties ?? {};
    const markedPositions = new Set((fields.corresponding || "").split(/[\s,]+/).map(Number));
    const authors = prepareAuthors(paper[authorField] || [], markedPositions, options.aliases);
    const reference = row.querySelector("[data-paper-text]");
    const language = publicationLanguage(paper, fields);
    const chinese = language === "zh-CN";
    row.querySelector("[data-paper-number]").textContent = `[${index + 1}]`;
    renderAuthors(reference, authors, options.limit, chinese, options.labels.corresponding);
    reference.append(referenceText(paper, entry, chinese));

    const doi = doiIdentifier(paper.DOI || fields.doi);
    const doiLink = doi && "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/");
    const address = paper.URL || fields.url;
    const url = webUrl(address, options.base);
    if (url && url !== doiLink) appendReferenceLink(reference, address.trim(), url);
    if (doiLink) appendReferenceLink(reference, doi, doiLink, "DOI:");

    // The Chinese-language export needs only the original bibliographic metadata.
    if (chinese) {
        for (const button of row.querySelectorAll("[data-cite-format]")) {
            if (!["gbt", "bibtex"].includes(button.dataset.citeFormat)) button.remove();
        }
    }
    const record = { ...paper, language };
    if (authors.length) record[authorField] = authors.map(({ cleaned }) => cleaned);
    bindCitation(row, `home-cite-${index + 1}`, options.labels, async (format) => {
        if (format === "bibtex") return formatBibtex(paper, entry);
        const citationModule = new URL("./home-citations.js", import.meta.url);
        citationModule.search = new URL(import.meta.url).search;
        const { formatCitation } = await import(citationModule.href);
        return formatCitation(record, format);
    });
    return row;
}

async function loadPublications(container) {
    try {
        const response = await fetch(container.dataset.source);
        if (!response.ok) throw new Error("BibTeX HTTP " + response.status);
        const source = await response.text();
        const entries = plugins.input.data(source, "@biblatex/text");
        if (!entries.length) return;

        const papers = new Cite(source).data;
        if (!papers.length) return;
        const entriesByKey = new Map(entries.map((entry) => [entry.label, entry]));
        const limit = Number(container.dataset.authorLimit);
        const options = {
            labels: JSON.parse(container.dataset.labels),
            aliases: new Set((JSON.parse(container.dataset.authorName) || []).map(normalizeName)),
            base: new URL(container.dataset.siteRoot, document.baseURI),
            limit: Number.isSafeInteger(limit) && limit >= 0 ? limit : 0,
            template: container.querySelector("[data-paper-template]")
        };
        const rows = papers.map((paper, index) => {
            const entry = entriesByKey.get(paper["citation-key"] || paper.id);
            return renderPaper(paper, entry, index, options);
        });
        container.querySelector("[data-paper-list]").append(...rows);
        container.hidden = false;
    } catch (error) {
        console.error("Could not load homepage BibTeX", error);
    }
}