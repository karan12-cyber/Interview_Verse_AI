export const MAX_RESUME_SIZE = 10 * 1024 * 1024;

const ACCEPTED_MIME_TYPES = {
  pdf: ['application/pdf'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

const SECTION_DEFINITIONS = [
  { key: 'contact', label: 'Contact information', aliases: [], detect: (text) => /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text) || /\+?[\d(][\d\s().-]{7,}\d/.test(text) },
  { key: 'summary', label: 'Professional summary', aliases: ['professional summary', 'summary', 'profile', 'career objective', 'objective'] },
  { key: 'education', label: 'Education', aliases: ['education', 'academic background', 'qualifications'] },
  { key: 'skills', label: 'Technical skills', aliases: ['technical skills', 'skills', 'core competencies', 'technologies', 'tech stack'] },
  { key: 'projects', label: 'Projects', aliases: ['projects', 'personal projects', 'academic projects', 'selected projects'] },
  { key: 'experience', label: 'Experience', aliases: ['experience', 'work experience', 'professional experience', 'employment history', 'internships'] },
  { key: 'certifications', label: 'Certifications', aliases: ['certifications', 'certificates', 'licenses'] },
];

const SKILL_CATALOG = [
  'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Express', 'Python', 'Java',
  'C++', 'C#', 'Golang', 'Ruby', 'PHP', 'HTML', 'CSS', 'SQL', 'PostgreSQL', 'MySQL',
  'MongoDB', 'Redis', 'AWS', 'Azure', 'Google Cloud', 'Docker', 'Kubernetes', 'Git',
  'REST API', 'GraphQL', 'Spring Boot', 'Django', 'Flask', 'FastAPI', 'Linux',
  'Terraform', 'CI/CD', 'TensorFlow', 'PyTorch', 'scikit-learn', 'Figma', 'Agile',
];

const ACTION_VERBS = [
  'built', 'created', 'designed', 'developed', 'implemented', 'improved', 'launched',
  'led', 'maintained', 'optimized', 'reduced', 'automated', 'delivered', 'managed',
  'analyzed', 'collaborated', 'deployed', 'increased', 'integrated', 'tested',
];

const METRIC_PATTERN = /(?:[$€£]\s?\d[\d,.]*|\b\d+(?:\.\d+)?\s?(?:%|percent\b|users?\b|customers?\b|clients?\b|projects?\b|team members?\b|hours?\b|days?\b|weeks?\b|months?\b|years?\b|k\b|m\b|x\b|ms\b|seconds?\b))/i;

function escapeRegExp(value) {
  return value.replace(/[.*+?^$[\]{}()|\\]/g, '\\$&');
}

function containsTerm(text, term) {
  const normalizedTerm = escapeRegExp(term.toLowerCase()).replace(/\s+/g, '\\s+');
  const pattern = new RegExp('(^|[^a-z0-9+#])' + normalizedTerm + '(?=$|[^a-z0-9+#])', 'i');
  return pattern.test(text);
}

function getDetectedSkills(text) {
  return SKILL_CATALOG.filter((skill) => containsTerm(text, skill));
}

function normalizeHeading(line) {
  return line.trim().toLowerCase().replace(/[:\s-]+$/g, '').replace(/^[\s-]+/g, '');
}

function findSectionContent(lines, aliases) {
  const start = lines.findIndex((line) => aliases.includes(normalizeHeading(line)));
  if (start < 0) return '';

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const normalized = normalizeHeading(lines[index]);
    if (SECTION_DEFINITIONS.some((section) => section.aliases.includes(normalized))) {
      end = index;
      break;
    }
  }

  return lines.slice(start + 1, end).join(' ').replace(/\s+/g, ' ').trim();
}

function scorePart(label, score, maximum, reason) {
  return { label, score, maximum, reason };
}

export function validateResumeFile(file) {
  if (!file) return { valid: false, error: 'Choose a resume file before starting the analysis.' };
  if (file.size <= 0) return { valid: false, error: 'This file is empty. Choose a resume with content.' };
  if (file.size > MAX_RESUME_SIZE) return { valid: false, error: 'The file is larger than 10 MB. Choose a smaller resume.' };

  const extension = file.name?.split('.').pop()?.toLowerCase();
  if (!['pdf', 'docx'].includes(extension)) {
    return { valid: false, error: 'Unsupported file format. Choose a PDF or DOCX resume.' };
  }

  const declaredType = file.type?.toLowerCase();
  const allowedTypes = ACCEPTED_MIME_TYPES[extension];
  if (declaredType && declaredType !== 'application/octet-stream' && !allowedTypes.includes(declaredType)) {
    return { valid: false, error: 'The selected file type does not match its .' + extension + ' extension.' };
  }

  return { valid: true, format: extension.toUpperCase() };
}

export function analyzeResumeText(text, details = {}) {
  const cleanText = (text || '').replaceAll(String.fromCharCode(0), ' ').replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!cleanText) {
    throw new Error('No selectable text was found. This may be a scanned document; try a text-based PDF or DOCX file.');
  }

  const lines = cleanText.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const lowerText = cleanText.toLowerCase();
  const resumeSkills = getDetectedSkills(cleanText);
  const jobDescription = (details.jobDescription || '').trim();
  const jobSkills = jobDescription ? getDetectedSkills(jobDescription) : [];
  const matchingSkills = jobSkills.filter((skill) => resumeSkills.includes(skill));
  const missingSkills = jobSkills.filter((skill) => !resumeSkills.includes(skill));
  const sectionAnalysis = SECTION_DEFINITIONS.map((section) => {
    const found = section.key === 'contact'
      ? section.detect(cleanText)
      : section.aliases.some((alias) => lines.some((line) => normalizeHeading(line) === alias));
    return {
      key: section.key,
      label: section.label,
      found,
      detail: found ? 'Detected in extracted text.' : 'Not detected in extracted text.',
    };
  });

  const hasMetrics = lines.some((line) => METRIC_PATTERN.test(line));
  const hasActionVerb = ACTION_VERBS.some((verb) => containsTerm(lowerText, verb));
  const sectionFound = (key) => sectionAnalysis.some((section) => section.key === key && section.found);
  const scoreBreakdown = [
    scorePart('Contact details', sectionFound('contact') ? 10 : 0, 10, sectionFound('contact') ? 'At least one email or phone pattern was detected.' : 'Add a clearly labeled email address and phone number where appropriate.'),
    scorePart('Professional summary', sectionFound('summary') ? 10 : 0, 10, sectionFound('summary') ? 'A summary or profile heading was detected.' : 'Add a short summary tailored to the roles you want.'),
    scorePart('Experience section', sectionFound('experience') ? 15 : 0, 15, sectionFound('experience') ? 'An experience heading was detected.' : 'Add an experience section, including internships or relevant work where applicable.'),
    scorePart('Projects section', sectionFound('projects') ? 15 : 0, 15, sectionFound('projects') ? 'A projects heading was detected.' : 'Add a projects section with your contribution and the tools used.'),
    scorePart('Skills section', sectionFound('skills') ? 15 : 0, 15, sectionFound('skills') ? 'A skills heading was detected.' : 'Group relevant technical skills under a clear heading.'),
    scorePart('Education section', sectionFound('education') ? 10 : 0, 10, sectionFound('education') ? 'An education heading was detected.' : 'Add an education heading and relevant qualification details.'),
    scorePart('Measurable outcomes', hasMetrics ? 15 : 0, 15, hasMetrics ? 'At least one number or measurable outcome pattern was detected.' : 'Where accurate, add numbers that show the scale or result of your work.'),
    scorePart('Action language', hasActionVerb ? 5 : 0, 5, hasActionVerb ? 'At least one common action verb was detected.' : 'Use clear action verbs to describe your contribution.'),
    scorePart(
      jobDescription ? 'Job keyword overlap' : 'Relevant skill terms',
      jobDescription ? (jobSkills.length ? Math.round((matchingSkills.length / jobSkills.length) * 5) : 3) : (resumeSkills.length >= 3 ? 5 : Math.min(resumeSkills.length, 2)),
      5,
      jobDescription
        ? (jobSkills.length
          ? (matchingSkills.length ? matchingSkills.length + ' listed job skill(s) also appear in the resume.' : 'No catalogued job-description skills were detected in the resume text.')
          : 'The job description contains no skills from the limited built-in matching list.')
        : resumeSkills.length + ' catalogued skill(s) were detected in the resume text.',
    ),
  ];
  const score = scoreBreakdown.reduce((total, part) => total + part.score, 0);
  const summary = findSectionContent(lines, ['professional summary', 'summary', 'profile', 'career objective', 'objective']);
  const scoreLabel = score >= 80 ? 'Strong content signals' : score >= 60 ? 'Good foundation' : 'Several areas to strengthen';

  const strengths = [];
  if (resumeSkills.length) strengths.push('Detected skills in the resume text: ' + resumeSkills.slice(0, 12).join(', ') + (resumeSkills.length > 12 ? ', and more' : '.') );
  if (matchingSkills.length) strengths.push('Skills also mentioned in the job description: ' + matchingSkills.join(', ') + '.');
  if (sectionFound('projects')) strengths.push('A projects section is present in the extracted text.');
  if (sectionFound('experience')) strengths.push('An experience section is present in the extracted text.');
  if (hasMetrics) strengths.push('At least one measurable number pattern appears in the extracted text.');
  if (!strengths.length) strengths.push('The document contains selectable text that can be reviewed. Add clear section headings and relevant evidence to surface more strengths.');

  const improvements = [];
  sectionAnalysis.filter((section) => !section.found && section.key !== 'certifications').forEach((section) => {
    improvements.push('No ' + section.label.toLowerCase() + ' heading or signal was detected in the extracted text.');
  });
  if (!hasMetrics) improvements.push('No clear measurable outcome pattern was detected. Add accurate numbers where they help explain impact.');
  if (!hasActionVerb) improvements.push('Use direct action verbs such as built, improved, led, or automated to describe your contribution.');
  if (jobDescription && missingSkills.length) improvements.push('The job description mentions ' + missingSkills.join(', ') + ', which were not detected in the resume text. Add them only if they accurately reflect your experience.');
  if (!improvements.length) improvements.push('Keep the resume tailored to each role and verify that every claim is accurate and easy to scan.');

  const recommendations = [];
  if (!jobDescription) recommendations.push('Add a job description to compare its skill terms with the resume. This report currently uses general content checks.');
  if (missingSkills.length) recommendations.push('If accurate, make relevant experience with ' + missingSkills.join(', ') + ' easier to find in the skills or project sections.');
  if (sectionFound('projects')) recommendations.push('For each relevant project, state the problem, your specific contribution, the tools used, and a result where you can support one.');
  if (sectionFound('experience')) recommendations.push('Prioritize experience bullets that show your own action and the outcome, rather than listing responsibilities alone.');
  if (!sectionFound('summary')) recommendations.push('Consider adding a concise, role-focused summary that is consistent with the evidence elsewhere in the resume.');
  recommendations.push('Review the original document for layout, columns, readability, and spelling; this text-based check cannot assess visual formatting.');

  return {
    fileName: details.fileName || 'Resume',
    format: details.format || 'Unknown',
    jobTitle: details.jobTitle?.trim() || '',
    companyName: details.companyName?.trim() || '',
    analysisMode: jobDescription ? 'Job-specific rule-based demo' : 'General rule-based demo',
    score,
    scoreLabel,
    scoreBreakdown,
    resumeSkills,
    jobSkills,
    matchingSkills,
    missingSkills,
    sectionAnalysis,
    summary: summary || '',
    extractedCharacterCount: cleanText.length,
    strengths,
    improvements,
    recommendations,
  };
}

export function buildAnalysisReport(analysis) {
  const lines = [
    'InterviewVerse AI — Resume Analyzer Report',
    '==========================================',
    '',
    'Analysis mode: ' + analysis.analysisMode,
    'Resume file: ' + analysis.fileName + ' (' + analysis.format + ')',
    'Job title: ' + (analysis.jobTitle || 'Not specified'),
    'Company: ' + (analysis.companyName || 'Not specified'),
    'Estimated resume quality score: ' + analysis.score + '/100 — ' + analysis.scoreLabel,
    'Extracted characters: ' + analysis.extractedCharacterCount,
    '',
    'Score checks',
    ...analysis.scoreBreakdown.map((part) => '- ' + part.label + ': ' + part.score + '/' + part.maximum + '. ' + part.reason),
    '',
    'Skills detected in resume text',
    analysis.resumeSkills.length ? analysis.resumeSkills.join(', ') : 'None from the built-in skill list.',
    '',
    'Skills detected in job description',
    analysis.jobSkills.length ? analysis.jobSkills.join(', ') : 'No job-description skills to compare.',
    '',
    'Matching skills',
    analysis.matchingSkills.length ? analysis.matchingSkills.join(', ') : 'None detected.',
    '',
    'Job skills not detected in resume text',
    analysis.missingSkills.length ? analysis.missingSkills.join(', ') : 'None.',
    '',
    'Section checks',
    ...analysis.sectionAnalysis.map((section) => '- ' + section.label + ': ' + (section.found ? 'Detected' : 'Not detected')),
    '',
    'Summary excerpt',
    analysis.summary || 'No summary section was detected.',
    '',
    'Strengths',
    ...analysis.strengths.map((item) => '- ' + item),
    '',
    'Areas for improvement',
    ...analysis.improvements.map((item) => '- ' + item),
    '',
    'Recommendations',
    ...analysis.recommendations.map((item) => '- ' + item),
    '',
    'This is a local, rule-based content review. The score is not an ATS acceptance probability. Layout, visual formatting, spelling, and semantic context were not assessed. No AI service or backend was used.',
  ];
  return lines.join('\n');
}
