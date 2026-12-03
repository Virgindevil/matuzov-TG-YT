import {fetchTrack, MAX_INPUT_BYTES, mergeTracks} from "./merge.js?v=stream";

const search = document.querySelector("#search");
const url = document.querySelector("#url");
const find = document.querySelector("#find");
const message = document.querySelector("#msg");
const card = document.querySelector("#card");
const qualities = document.querySelector("#qualities");
const mergePanel = document.querySelector("#merge-panel");
const manual = document.querySelector("#merge-manual");
const mergeStatus = document.querySelector("#merge-status");
const saveMp4 = document.querySelector("#save-mp4");
const videoFile = document.querySelector("#video-file");
const audioFile = document.querySelector("#audio-file");
const mergeFiles = document.querySelector("#merge-files");
const extensionSetup = document.querySelector("#extension-setup");
const tryBrowser = document.querySelector("#try-browser");
const mobile = navigator.userAgentData?.mobile
    || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

if (mobile) {
    videoFile.removeAttribute("accept");
    audioFile.removeAttribute("accept");
}

document.querySelector("#check-extension").addEventListener("click", () => location.reload());
let outputUrl;
let outputName;

function addDirectLink(href, label) {
    const link = document.createElement("a");
    link.className = "download";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    qualities.append(link);
}

function clearOutput() {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl = undefined;
    saveMp4.removeAttribute("href");
    saveMp4.classList.add("hidden");
}

function setMerging(busy) {
    find.disabled = busy;
    mergeFiles.disabled = busy;
    for (const button of qualities.querySelectorAll("button")) button.disabled = busy;
}

async function assemble(video, audio) {
    mergeStatus.textContent = "Объединяем дорожки…";
    const mp4 = await mergeTracks(video, audio);
    outputUrl = URL.createObjectURL(mp4);
    saveMp4.href = outputUrl;
    saveMp4.download = outputName;
    saveMp4.classList.remove("hidden");
    mergeStatus.textContent = "MP4 готов.";
}

async function saveTracksToDisk(video, audio) {
    const handle = await window.showSaveFilePicker({
        suggestedName: outputName,
        types: [{description: "Видео MP4", accept: {"video/mp4": [".mp4"]}}],
    });
    const writable = await handle.createWritable();
    let writtenMiB = 0;
    mergeStatus.textContent = "Читаем дорожки и записываем MP4…";
    try {
        await mergeTracks(video, audio, {
            writable,
            onWrite: (_start, end) => {
                const size = Math.floor(end / (1024 * 1024));
                if (size <= writtenMiB) return;
                writtenMiB = size;
                mergeStatus.textContent = "Записано " + size + " МБ…";
            },
        });
    } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
    }
    mergeStatus.textContent = "MP4 со звуком сохранён.";
}

function openChromeDownload(pair) {
    return new Promise((resolve) => {
        const event = "video-downloader-hd-result";
        function onResult(result) {
            clearTimeout(timeout);
            resolve(result.detail === true);
        }
        const timeout = setTimeout(() => {
            document.removeEventListener(event, onResult);
            resolve(false);
        }, 5000);
        document.addEventListener(event, onResult, {once: true});
        document.dispatchEvent(new CustomEvent("video-downloader-hd-save", {
            detail: JSON.stringify({video: pair.video_url, audio: pair.audio_url, name: outputName}),
        }));
    });
}

async function downloadAndMerge(pair, title, browserOnly = false) {
    clearOutput();
    mergePanel.classList.remove("hidden");
    manual.classList.add("hidden");
    extensionSetup.classList.add("hidden");
    videoFile.value = "";
    audioFile.value = "";
    document.querySelector("#video-track").href = pair.video_url;
    document.querySelector("#audio-track").href = pair.audio_url;
    outputName = (title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().slice(0, 120) || "Видео")
        + " - " + pair.label + ".mp4";
    const extensionAvailable = document.documentElement.dataset.videoDownloaderHd === "1";
    tryBrowser.onclick = () => downloadAndMerge(pair, title, true);
    if (!browserOnly && !extensionAvailable) {
        mergeStatus.textContent = "Для этого качества YouTube отдаёт видео и звук отдельно.";
        (mobile ? manual : extensionSetup).classList.remove("hidden");
        return;
    }
    setMerging(true);
    try {
        if (!browserOnly) {
            if (!await openChromeDownload(pair)) throw new Error("Расширение не ответило.");
            mergeStatus.textContent = "В открывшейся вкладке нажмите «Сохранить MP4».";
            return;
        }
        if (typeof window.showSaveFilePicker === "function") {
            await saveTracksToDisk(pair.video_url, pair.audio_url);
            return;
        }
        mergeStatus.textContent = "Загружаем дорожки напрямую с CDN…";
        const video = await fetchTrack(pair.video_url, MAX_INPUT_BYTES);
        const audio = await fetchTrack(pair.audio_url, MAX_INPUT_BYTES - video.size);
        await assemble(video, audio);
    } catch (error) {
        if (error.name === "AbortError") {
            mergeStatus.textContent = "Сохранение отменено.";
            return;
        }
        mergeStatus.textContent = browserOnly
            ? "Не удалось собрать MP4 в браузере. Попробуйте расширение или сохраните дорожки отдельно."
            : "Расширение не ответило. Проверьте, включено ли оно в Chrome.";
        if (!mobile) extensionSetup.classList.remove("hidden");
        manual.classList.remove("hidden");
    } finally {
        setMerging(false);
    }
}

mergeFiles.addEventListener("click", async () => {
    const video = videoFile.files[0];
    const audio = audioFile.files[0];
    if (!video || !audio) {
        mergeStatus.textContent = "Выберите оба файла.";
        return;
    }
    const saveToDisk = typeof window.showSaveFilePicker === "function";
    if (!saveToDisk && video.size + audio.size > MAX_INPUT_BYTES) {
        mergeStatus.textContent = "Для сборки в этом браузере выберите качество, при котором оба файла весят до 200 МБ вместе.";
        return;
    }
    clearOutput();
    setMerging(true);
    try {
        if (saveToDisk) {
            await saveTracksToDisk(video, audio);
        } else {
            await assemble(video, audio);
        }
    } catch (error) {
        mergeStatus.textContent = error.name === "AbortError"
            ? "Сохранение отменено."
            : "Не удалось собрать MP4. Проверьте формат файлов и доступное место.";
    } finally {
        setMerging(false);
    }
});

search.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = url.value.trim();
    if (!input || find.disabled) return;

    message.textContent = "";
    clearOutput();
    mergePanel.classList.add("hidden");
    card.classList.add("hidden");
    qualities.replaceChildren();
    find.disabled = true;
    find.textContent = "Ищем…";
    try {
        const response = await fetch("/api/analyze", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({url: input}),
        });
        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
            throw new Error("Загрузчик временно недоступен. Повторите поиск через несколько секунд.");
        }
        const data = await response.json();
        if (!response.ok) {
            throw new Error(typeof data.detail === "string" ? data.detail : "Не удалось найти видео.");
        }

        history.replaceState(null, "", "#" + new URLSearchParams({url: input}));
        document.querySelector("#title").textContent = data.title;
        document.querySelector("#source").textContent = data.source;
        for (const quality of data.qualities) {
            addDirectLink(quality.url, "Скачать MP4 · " + quality.label);
        }
        for (const pair of data.track_pairs ?? []) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "download";
            button.textContent = pair.label + (mobile ? " · Видео и звук" : " · Скачать со звуком");
            button.addEventListener("click", () => downloadAndMerge(pair, data.title));
            qualities.append(button);
        }
        card.classList.remove("hidden");
    } catch (error) {
        message.textContent = error.message;
    } finally {
        find.disabled = false;
        find.textContent = "Найти";
    }
});

const selectedUrl = new URLSearchParams(location.hash.slice(1)).get("url");
if (selectedUrl && selectedUrl.length <= 2048) {
    url.value = selectedUrl;
    search.requestSubmit();
}
