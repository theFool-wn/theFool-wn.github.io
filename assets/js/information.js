const assetVersion = new URL(import.meta.url).search;
const [{ mountClock, utcOffset }, { mountMap }] = await Promise.all([
    import("./information-clock.js" + assetVersion),
    import("./information-map.js" + assetVersion)
]);

const addresses = {
    ipv4: "https://api-ipv4.ip.sb/ip",
    ipv6: "https://api-ipv6.ip.sb/ip"
};
const locationFields = ["coordinates", "accuracy", "altitude", "speed", "heading", "fix_time"];

async function lookup(url, format) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
        const response = await fetch(url, {
            signal: controller.signal,
            credentials: "omit",
            cache: "no-store",
            referrerPolicy: "no-referrer"
        });
        return response.ok ? await response[format]() : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}

function addressFamily(value) {
    if (typeof value !== "string") return "";
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split(".").every((part) => +part <= 255)) {
        return "ipv4";
    }
    if (/^[\da-f:.]+$/i.test(value) && value.includes(":")) {
        try {
            new URL("https://[" + value + "]/");
            return "ipv6";
        } catch {
            return "";
        }
    }
    return "";
}

function pointAt(latitude, longitude) {
    if (latitude == null || latitude === "" || longitude == null || longitude === "") return null;
    const lat = Number(latitude);
    const lon = Number(longitude);
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
        ? { latitude: lat, longitude: lon }
        : null;
}

async function lookupIpDetails() {
    const ipQuery = await lookup("https://api.ipquery.io/?format=json", "json");
    if (addressFamily(ipQuery?.ip || "")) {
        const isp = ipQuery.isp || {};
        const location = ipQuery.location || {};
        return {
            address: ipQuery.ip,
            source: "IPQuery",
            country: location.country,
            countryCode: location.country_code,
            region: location.state,
            city: location.city,
            postal: location.zipcode,
            timeZone: location.timezone,
            provider: isp.isp,
            asn: isp.asn,
            organization: isp.org,
            point: pointAt(location.latitude, location.longitude),
            risk: ipQuery.risk || {}
        };
    }

    const ipSb = await lookup("https://api.ip.sb/geoip", "json");
    if (!addressFamily(ipSb?.ip || "")) return null;
    return {
        address: ipSb.ip,
        source: "IP.SB",
        country: ipSb.country,
        countryCode: ipSb.country_code,
        region: ipSb.region,
        city: ipSb.city,
        postal: ipSb.postal_code,
        timeZone: ipSb.timezone,
        provider: ipSb.isp,
        asn: ipSb.asn,
        organization: ipSb.organization || ipSb.asn_organization,
        point: pointAt(ipSb.latitude, ipSb.longitude),
        risk: {}
    };
}

function browserName(brands, userAgent) {
    const product = (brands || []).find(({ brand }) =>
        /^(?:Microsoft Edge|Opera(?: GX)?|Brave|Google Chrome|Vivaldi|Samsung Internet)$/i.test(brand)
    );
    if (product) return product.brand + " " + product.version;
    const patterns = [
        [/\bEdg(?:A|iOS)?\/([\d.]+)/, "Microsoft Edge"],
        [/\bOPR\/([\d.]+)/, "Opera"],
        [/\bSamsungBrowser\/([\d.]+)/, "Samsung Internet"],
        [/\b(?:Firefox|FxiOS)\/([\d.]+)/, "Firefox"],
        [/\b(?:Chrome|CriOS)\/([\d.]+)/, "Chrome"],
        [/\bVersion\/([\d.]+).*\bSafari\//, "Safari"]
    ];
    for (const [pattern, name] of patterns) {
        const version = userAgent.match(pattern)?.[1];
        if (version) return name + " " + version;
    }
    const chromium = (brands || []).find(({ brand }) => brand === "Chromium");
    return chromium && chromium.brand + " " + chromium.version;
}

function operatingSystem(userAgent) {
    if (/Android/.test(userAgent)) return "Android";
    if (/iPad/.test(userAgent)) return "iPadOS";
    if (/iPhone|iPod/.test(userAgent)) return "iOS";
    if (/Windows/.test(userAgent)) return "Windows";
    if (/CrOS/.test(userAgent)) return "ChromeOS";
    if (/Macintosh/.test(userAgent)) return "macOS";
    if (/Linux/.test(userAgent)) return "Linux";
    return "";
}

function showInformation(page) {
    const labels = JSON.parse(page.querySelector("[data-info-strings]").textContent);
    const language = document.documentElement.lang;
    const fields = new Map(
        [...page.querySelectorAll("[data-info-value]")].map((field) => [field.dataset.infoValue, field])
    );
    const refresh = page.querySelector("[data-info-refresh]");
    const networkStatus = page.querySelector("[data-info-network-status]");
    const locate = page.querySelector("[data-info-locate]");
    const locationStatus = page.querySelector("[data-info-location-status]");
    const mapCaption = page.querySelector("[data-info-map-caption]");
    const sourceButtons = [...page.querySelectorAll("[data-info-map-source]")];
    const plot = mountMap(
        page.querySelector("[data-info-map]"),
        page.querySelector("[data-info-map-mode]"),
        page.dataset.worldMap,
        labels
    );
    const connection = navigator.connection ?? navigator.mozConnection ?? navigator.webkitConnection;
    const userAgent = navigator.userAgent;
    const userAgentData = navigator.userAgentData;
    const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
    const fixTime = new Intl.DateTimeFormat(language, { dateStyle: "short", timeStyle: "medium" });
    const countryNames =
        typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames([language], { type: "region" }) : null;
    let ipPoint;
    let devicePoint;
    let mapSource = "ip";
    let locating = false;
    let selectDeviceOnSuccess = false;
    let locationRequest = 0;

    function show(values) {
        for (const [key, value] of Object.entries(values)) {
            const node = fields.get(key);
            node.textContent = value == null || value === "" ? labels.unreported : String(value);
        }
    }

    function boolean(value) {
        return typeof value === "boolean" ? labels[value ? "yes" : "no"] : "";
    }

    function classification(value) {
        return typeof value === "boolean" ? labels[value ? "flagged" : "not_flagged"] : labels.provider_unreported;
    }

    function measured(value, unit) {
        return Number.isFinite(value) ? number.format(value) + " " + unit : "";
    }

    function coordinates(point, digits) {
        return point && point.latitude.toFixed(digits) + ", " + point.longitude.toFixed(digits);
    }

    function refreshConnection() {
        const type = connection?.type;
        show({
            online: labels[navigator.onLine ? "online" : "offline"],
            connection: type && type !== "unknown" ? labels[type] || type : labels.browser_unreported,
            effective_type: connection?.effectiveType?.toUpperCase(),
            downlink: measured(connection?.downlink, "Mb/s"),
            rtt: measured(connection?.rtt, "ms"),
            save_data: boolean(connection?.saveData)
        });
    }

    function showDevice(hints = {}) {
        const platform = hints.platform || userAgentData?.platform || operatingSystem(userAgent);
        const platformMajor = Number.parseInt(hints.platformVersion, 10);
        const system =
            platform === "Windows" && platformMajor > 0
                ? labels[platformMajor >= 13 ? "windows_11" : "windows_10"]
                : platform;
        const formFactors = hints.formFactors?.map((factor) => labels[factor.toLowerCase()] || factor);
        const tablet = /iPad|Android(?!.*Mobile)/.test(userAgent);
        const mobile = userAgentData?.mobile ?? /Mobile|iPhone|iPod/.test(userAgent);
        show({
            browser: browserName(hints.fullVersionList || userAgentData?.brands, userAgent),
            system,
            system_version: hints.platformVersion,
            form:
                formFactors?.join(" / ") ||
                (tablet ? labels.tablet : mobile ? labels.mobile : system && labels.desktop),
            model: hints.model || labels.browser_unreported,
            architecture: [hints.architecture, hints.bitness && hints.bitness + "-bit"].filter(Boolean).join(" · "),
            cpu: navigator.hardwareConcurrency,
            memory: measured(navigator.deviceMemory, "GB"),
            touch: navigator.maxTouchPoints,
            cookies: boolean(navigator.cookieEnabled),
            secure: boolean(window.isSecureContext),
            privacy_signal: boolean(navigator.globalPrivacyControl),
            platform: navigator.platform,
            user_agent: userAgent
        });
    }

    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    function showDisplay() {
        const orientation = screen.orientation?.type?.split("-")[0];
        const pointer = window.matchMedia("(pointer: coarse)").matches
            ? "touch"
            : window.matchMedia("(pointer: fine)").matches
              ? "fine"
              : "none";
        show({
            screen: screen.width + " × " + screen.height + " CSS px",
            available_screen: screen.availWidth + " × " + screen.availHeight + " CSS px",
            viewport: window.innerWidth + " × " + window.innerHeight + " CSS px",
            visual_zoom: measured(window.visualViewport?.scale, "×"),
            dpr: number.format(window.devicePixelRatio || 1),
            color: measured(screen.colorDepth, "bit"),
            orientation: labels[orientation],
            color_scheme: labels[dark.matches ? "dark" : "light"],
            languages: navigator.languages?.slice(0, 2).join(", ") || navigator.language,
            time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            utc_offset: utcOffset(),
            pointer: labels[pointer],
            hovering: boolean(window.matchMedia("(hover: hover)").matches)
        });
    }

    function showMap() {
        const point = mapSource === "device" ? devicePoint : ipPoint;
        for (const button of sourceButtons) {
            button.setAttribute("aria-pressed", String(button.dataset.infoMapSource === mapSource));
            button.disabled = button.dataset.infoMapSource === "device" && !devicePoint;
        }
        plot(point);
        mapCaption.textContent =
            labels[point ? (mapSource === "device" ? "device_point" : "ip_point") : "no_map_point"];
    }

    async function refreshNetwork() {
        refresh.disabled = true;
        networkStatus.textContent = labels.network_checking;
        show({ ipv4: labels.checking, ipv6: labels.checking });

        const detected = {};
        const checks = Object.entries(addresses).map(async ([family, url]) => {
            const address = (await lookup(url, "text"))?.trim();
            if (addressFamily(address || "") === family) detected[family] = address;
            show({ [family]: detected[family] || labels.not_detected });
        });
        const [result] = await Promise.all([lookupIpDetails(), ...checks]);
        if (result) detected[addressFamily(result.address)] ||= result.address;

        const country = /^[A-Z]{2}$/.test(result?.countryCode || "")
            ? countryNames?.of(result.countryCode) || result.country
            : result?.country;
        const asn = String(result?.asn ?? "");
        const risk = result?.risk;
        const score = risk?.risk_score;
        const ipType =
            risk?.is_datacenter === true
                ? labels.ip_hosting
                : risk?.is_mobile === true
                  ? labels.ip_mobile
                  : typeof risk?.is_datacenter === "boolean" || typeof risk?.is_mobile === "boolean"
                    ? labels.ip_unclassified
                    : labels.provider_unreported;
        show({
            ipv4: detected.ipv4 || labels.not_detected,
            ipv6: detected.ipv6 || labels.not_detected,
            ip_type: ipType,
            risk_score:
                Number.isFinite(score) && score >= 0 && score <= 100
                    ? number.format(score) + " / 100 · IPQuery"
                    : labels.provider_unreported,
            classified_ip: result?.address,
            isp: result?.provider,
            asn: /^\d+$/.test(asn) ? "AS" + asn : asn,
            organization: result?.organization,
            ip_source: result?.source,
            country,
            region: result?.region,
            city: result?.city,
            postal: result?.postal || labels.provider_unreported,
            ip_zone: result?.timeZone,
            ip_coordinates: coordinates(result?.point, 2),
            proxy: classification(risk?.is_proxy),
            vpn: classification(risk?.is_vpn),
            tor: classification(risk?.is_tor),
            hosting: classification(risk?.is_datacenter)
        });
        ipPoint = result?.point;
        showMap();
        networkStatus.textContent = result
            ? ""
            : detected.ipv4 || detected.ipv6
              ? labels.network_no_location
              : labels.network_error;
        refresh.disabled = false;
    }

    function clearDeviceLocation(status, fieldText) {
        locationRequest++;
        locating = false;
        selectDeviceOnSuccess = false;
        devicePoint = undefined;
        locate.textContent = locate.dataset.allowLabel;
        if (mapSource === "device") mapSource = "ip";
        locationStatus.textContent = status;
        show(Object.fromEntries(locationFields.map((field) => [field, fieldText])));
        showMap();
    }

    function requestLocation(selectOnSuccess) {
        if (locating) return;
        locating = true;
        selectDeviceOnSuccess = selectOnSuccess;
        const request = ++locationRequest;

        locate.disabled = true;
        locationStatus.textContent = labels.locating;
        navigator.geolocation.getCurrentPosition(
            ({ coords, timestamp }) => {
                if (request !== locationRequest) return;
                locating = false;
                locate.disabled = false;
                const point = pointAt(coords.latitude, coords.longitude);
                if (!point) {
                    locationStatus.textContent = labels.locate_unavailable;
                    return;
                }
                const metres = coords.accuracy > 0 && Number.isFinite(coords.accuracy) ? coords.accuracy : null;
                const digits = metres ? Math.max(0, Math.min(6, Math.ceil(Math.log10(111320 / metres)))) : 2;
                devicePoint = { ...point, accuracy: metres };
                if (selectDeviceOnSuccess) mapSource = "device";
                locationStatus.textContent = labels.device_ready;
                locate.textContent = labels.update_location;
                show({
                    coordinates: coordinates(devicePoint, digits),
                    accuracy:
                        metres >= 1000
                            ? "± " + measured(metres / 1000, "km")
                            : metres
                              ? "± " + measured(metres, "m")
                              : "",
                    altitude: measured(coords.altitude, "m"),
                    speed: measured(coords.speed, "m/s"),
                    heading: measured(coords.heading, "°"),
                    fix_time: Number.isFinite(timestamp) ? fixTime.format(timestamp) : ""
                });
                showMap();
            },
            (error) => {
                if (request !== locationRequest) return;
                locating = false;
                locate.disabled = false;
                if (error.code === 1) {
                    clearDeviceLocation(labels.locate_denied, labels.needs_permission);
                } else {
                    locationStatus.textContent = error.code === 3 ? labels.locate_timeout : labels.locate_unavailable;
                }
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
        );
    }

    async function prepareLocation() {
        if (!window.isSecureContext || !navigator.geolocation) {
            clearDeviceLocation(
                labels[window.isSecureContext ? "locate_unavailable" : "locate_insecure"],
                labels.unreported
            );
            return;
        }

        locate.disabled = false;
        locate.addEventListener("click", () => requestLocation(true));
        try {
            const permission = await navigator.permissions?.query({ name: "geolocation" });
            if (!permission) return;
            const apply = () => {
                if (permission.state === "granted" && !devicePoint) requestLocation(false);
                else if (permission.state !== "granted" && (devicePoint || permission.state === "denied")) {
                    if (locating && permission.state === "prompt") return;
                    clearDeviceLocation(
                        permission.state === "denied" ? labels.locate_denied : labels.needs_permission,
                        labels.needs_permission
                    );
                    locate.disabled = false;
                }
            };
            permission.addEventListener?.("change", apply);
            apply();
        } catch {
            // Browsers without a geolocation permission query still support the explicit button.
        }
    }

    mountClock(page, labels, language);
    refreshConnection();
    showDevice();
    showDisplay();
    const navigation = performance.getEntriesByType("navigation")[0];
    const protocol = navigation?.nextHopProtocol;
    const protocolNames = { h2: "HTTP/2", h3: "HTTP/3", "http/1.1": "HTTP/1.1", "http/1.0": "HTTP/1.0" };
    show({
        page_response:
            navigation?.requestStart > 0 && navigation.responseStart >= navigation.requestStart
                ? measured(navigation.responseStart - navigation.requestStart, "ms")
                : "",
        site_protocol: protocolNames[protocol] || protocol,
        document_size:
            navigation?.encodedBodySize > 0 && navigation.decodedBodySize > 0
                ? measured(navigation.encodedBodySize / 1024, "KiB") +
                  " / " +
                  measured(navigation.decodedBodySize / 1024, "KiB")
                : ""
    });
    userAgentData
        ?.getHighEntropyValues?.([
            "fullVersionList",
            "platformVersion",
            "architecture",
            "bitness",
            "model",
            "formFactors"
        ])
        .then(showDevice)
        .catch(() => {});
    connection?.addEventListener("change", refreshConnection);
    window.addEventListener("online", refreshConnection);
    window.addEventListener("offline", refreshConnection);
    window.addEventListener("resize", showDisplay);
    window.visualViewport?.addEventListener("resize", showDisplay);
    dark.addEventListener?.("change", showDisplay);
    refresh.addEventListener("click", refreshNetwork);
    for (const button of sourceButtons) {
        button.addEventListener("click", () => {
            selectDeviceOnSuccess = false;
            mapSource = button.dataset.infoMapSource;
            showMap();
        });
    }
    prepareLocation();
    refreshNetwork();
}

const root = document.querySelector("[data-information]");
if (root) showInformation(root);