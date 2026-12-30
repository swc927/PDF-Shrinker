// PDF Shrinker SWC logic
// All work is done in the browser using pdf.js and pdf-lib

// Configure PDF.js worker source
if (typeof pdfjsLib !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const fileInput = document.getElementById("pdfFile");
const qualityInput = document.getElementById("quality");
const qualityValue = document.getElementById("qualityValue");
const compressButton = document.getElementById("compressButton");
const originalSizeEl = document.getElementById("originalSize");
const compressedSizeEl = document.getElementById("compressedSize");
const savedAmountEl = document.getElementById("savedAmount");
const statusMessage = document.getElementById("statusMessage");
const progressBar = document.getElementById("progressBar");
const progressFill = document.getElementById("progressFill");
const downloadLink = document.getElementById("downloadLink");

let currentFile = null;

fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (!file) {
        currentFile = null;
        originalSizeEl.textContent = "Not loaded";
        return;
    }

    if (file.type !== "application/pdf") {
        statusMessage.textContent = "Please choose a PDF file.";
        fileInput.value = "";
        currentFile = null;
        return;
    }

    currentFile = file;
    originalSizeEl.textContent = formatBytes(file.size);
    compressedSizeEl.textContent = "Not ready";
    savedAmountEl.textContent = "Not ready";
    statusMessage.textContent = "Ready to compress. Adjust the slider and click Compress.";
    resetProgress();
    hideDownload();
});

qualityInput.addEventListener("input", () => {
    qualityValue.textContent = qualityInput.value;
});

compressButton.addEventListener("click", async () => {
    if (!currentFile) {
        statusMessage.textContent = "Please choose a PDF file first.";
        return;
    }

    const qualityPercent = parseInt(qualityInput.value, 10);
    const jpegQuality = qualityPercent / 100; // 0.3 to 0.9 range after clamp
    const clampedQuality = Math.min(Math.max(jpegQuality, 0.3), 0.9);

    compressButton.disabled = true;
    statusMessage.textContent = "Preparing compression. This can take a while for large files.";
    resetProgress();
    showProgress();

    try {
        const arrayBuffer = await fileToArrayBuffer(currentFile);

        const result = await compressPdfPages(arrayBuffer, clampedQuality, updateProgressPerPage);

        const blob = result.blob;
        const pages = result.pages;
        const url = URL.createObjectURL(blob);

        downloadLink.href = url;
        downloadLink.download = buildDownloadName(currentFile.name);
        downloadLink.style.display = "inline-flex";

        compressedSizeEl.textContent = formatBytes(blob.size);

        const saved = currentFile.size - blob.size;
        if (saved <= 0) {
            savedAmountEl.textContent = "No reduction";
            statusMessage.textContent =
                "Done. This PDF was already compact. The new file may be similar in size.";
        } else {
            const savedPercent = ((saved / currentFile.size) * 100).toFixed(1);
            savedAmountEl.textContent = `${formatBytes(saved)} (${savedPercent}% smaller)`;
            statusMessage.textContent = `Done. Processed ${pages} pages.`;
        }

        setProgress(100);
    } catch (error) {
        console.error(error);
        statusMessage.textContent =
            "Compression failed. The PDF might be very large or protected.";
        resetProgress();
        hideDownload();
    } finally {
        compressButton.disabled = false;
    }
});

// Helper functions

function fileToArrayBuffer(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
    });
}

async function compressPdfPages(arrayBuffer, jpegQuality, onPageProgress) {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;

    const pdfDoc = await PDFLib.PDFDocument.create();

    for (let pageIndex = 1; pageIndex <= pageCount; pageIndex++) {
        const page = await pdf.getPage(pageIndex);

        // Adjust scale to balance quality and size
        const baseScale = 1.0;
        const scaleModifier = 0.6 + jpegQuality * 0.6; // roughly 0.78 to 1.14
        const scale = baseScale * scaleModifier;

        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({ canvasContext: context, viewport }).promise;

        const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
        const jpgBytes = dataUrlToUint8Array(dataUrl);

        const embeddedImage = await pdfDoc.embedJpg(jpgBytes);
        const { width, height } = embeddedImage.size();

        const pdfPage = pdfDoc.addPage([width, height]);
        pdfPage.drawImage(embeddedImage, {
            x: 0,
            y: 0,
            width,
            height
        });

        if (typeof onPageProgress === "function") {
            const progressValue = Math.round((pageIndex / pageCount) * 100);
            onPageProgress(progressValue, pageIndex, pageCount);
        }
    }

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes], { type: "application/pdf" });

    return {
        blob,
        pages: pageCount
    };
}

function dataUrlToUint8Array(dataUrl) {
    const parts = dataUrl.split(",");
    const base64Data = parts[1];
    const binaryString = atob(base64Data);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

function buildDownloadName(originalName) {
    const dotIndex = originalName.lastIndexOf(".");
    const baseName = dotIndex !== -1 ? originalName.slice(0, dotIndex) : originalName;
    return baseName + "_compressed.pdf";
}

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let value = bytes;
    while (value >= 1024 && i < units.length - 1) {
        value /= 1024;
        i++;
    }
    return value.toFixed(2) + " " + units[i];
}

function resetProgress() {
    setProgress(0);
}

function showProgress() {
    progressBar.style.opacity = "1";
}

function hideDownload() {
    downloadLink.style.display = "none";
}

function setProgress(percent) {
    progressFill.style.width = `${percent}%`;
}

function updateProgressPerPage(percent, pageIndex, pageCount) {
    setProgress(percent);
    statusMessage.textContent = `Compressing pages ${pageIndex} of ${pageCount}...`;
}

// Small attachment
;(() => {
  const field = id => document.getElementById(id);
  const control = field('toolExtra');
  control.addEventListener('click', () => {
    const values = {"quality": 45};
    for (const [key, value] of Object.entries(values)) {
      const input = field(key);
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
    }
  });
})();
