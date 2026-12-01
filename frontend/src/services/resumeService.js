import { analyzeResumeText, buildAnalysisReport, validateResumeFile } from './resumeAnalysis';

export { validateResumeFile, analyzeResumeText, buildAnalysisReport };

export async function extractResumeText(file) {
  const validation = validateResumeFile(file);
  if (!validation.valid) throw new Error(validation.error);

  if (validation.format === 'DOCX') {
    const mammothModule = await import('mammoth/mammoth.browser.js');
    const mammoth = mammothModule.default || mammothModule;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value.trim();
  }

  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  });

  try {
    const document = await loadingTask.promise;
    const pageTexts = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pageTexts.push(content.items.map((item) => {
        if (typeof item.str !== 'string') return '';
        return item.str + (item.hasEOL ? '\n' : ' ');
      }).join(''));
    }
    return pageTexts.join('\n').trim();
  } finally {
    await loadingTask.destroy();
  }
}

export async function analyzeResume({ file, jobTitle, companyName, jobDescription }) {
  const validation = validateResumeFile(file);
  if (!validation.valid) throw new Error(validation.error);

  const text = await extractResumeText(file);
  const analysis = analyzeResumeText(text, {
    fileName: file.name,
    format: validation.format,
    jobTitle,
    companyName,
    jobDescription,
  });

  return analysis;
}

export function downloadAnalysisReport(analysis) {
  const report = buildAnalysisReport(analysis);
  const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = (analysis.fileName || 'resume')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'resume';

  anchor.href = url;
  anchor.download = safeName + '-analysis.txt';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
