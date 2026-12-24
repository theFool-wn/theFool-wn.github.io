import CSL from "./vendor/citation/citeproc.js";

const styleDirectory = new URL("./vendor/citation/csl/", import.meta.url).href;
const localeDirectory = styleDirectory;
const chineseGbtStyle = styleDirectory + "china-national-standard-gb-t-7714-2025-numeric.csl";
const styles = {
    gbt: styleDirectory + "gbt-7714-2025-bilingual.csl",
    apa: styleDirectory + "apa.csl",
    mla: styleDirectory + "modern-language-association.csl",
    chicago: styleDirectory + "chicago-author-date.csl",
    ieee: styleDirectory + "ieee.csl"
};
const files = new Map();
const assetVersion = new URL(import.meta.url).search;

function loadXml(address) {
    if (!files.has(address)) {
        files.set(
            address,
            fetch(address + assetVersion)
                .then((response) => {
                    if (!response.ok) throw new Error(address + " HTTP " + response.status);
                    return response.text();
                })
                .catch((error) => {
                    files.delete(address);
                    throw error;
                })
        );
    }
    return files.get(address);
}

export async function formatCitation(record, format) {
    const chineseGbt = format === "gbt" && record.language === "zh-CN";
    const locale = chineseGbt ? "zh-CN" : "en-US";
    const [style, english, chinese] = await Promise.all([
        loadXml(chineseGbt ? chineseGbtStyle : styles[format]),
        loadXml(localeDirectory + "locales-en-US.xml"),
        chineseGbt ? loadXml(localeDirectory + "locales-zh-CN.xml") : null
    ]);
    // The bilingual GB/T template uses the item language to select its English layout.
    const citationRecord = format === "gbt" ? { ...record, language: locale } : record;
    const engine = new CSL.Engine(
        {
            retrieveItem: () => structuredClone(citationRecord),
            retrieveLocale: (language) => (language.startsWith("zh") && chinese ? chinese : english)
        },
        style,
        locale
    );
    engine.setOutputFormat("text");
    engine.updateItems([record.id]);
    const bibliography = engine.makeBibliography();
    const entry = bibliography && bibliography[1][0]?.trim();
    if (!entry) throw new Error("The citation style produced no reference");
    return entry;
}