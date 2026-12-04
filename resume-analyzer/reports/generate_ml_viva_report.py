from __future__ import annotations

from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / "reports"
OUT = REPORTS / "InterviewVerse_AI_Resume_Analyzer_ML_Viva_Report.pdf"
FONT_DIR = Path(r"C:\Windows\Fonts")

pdfmetrics.registerFont(TTFont("Arial", str(FONT_DIR / "arial.ttf")))
pdfmetrics.registerFont(TTFont("Arial-Bold", str(FONT_DIR / "arialbd.ttf")))
pdfmetrics.registerFont(TTFont("Arial-Italic", str(FONT_DIR / "ariali.ttf")))
pdfmetrics.registerFontFamily("Arial", normal="Arial", bold="Arial-Bold", italic="Arial-Italic", boldItalic="Arial-Bold")

NAVY = colors.HexColor("#122642")
BLUE = colors.HexColor("#2767B2")
PALE = colors.HexColor("#EAF2FB")
PALE_BLUE = colors.HexColor("#F4F8FD")
INK = colors.HexColor("#26364A")
MUTED = colors.HexColor("#617188")
LINE = colors.HexColor("#D8E1EC")
GREEN = colors.HexColor("#1D765A")
AMBER = colors.HexColor("#9A6412")
RED = colors.HexColor("#A33B3B")

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="BodyIV", fontName="Arial", fontSize=8.6, leading=12.1, textColor=INK, spaceAfter=5))
styles.add(ParagraphStyle(name="BodySmallIV", fontName="Arial", fontSize=7.2, leading=9.5, textColor=INK, spaceAfter=2))
styles.add(ParagraphStyle(name="TinyIV", fontName="Arial", fontSize=6.7, leading=8.6, textColor=MUTED))
styles.add(ParagraphStyle(name="TitleIV", fontName="Arial-Bold", fontSize=28, leading=33, textColor=NAVY, alignment=TA_CENTER, spaceAfter=12))
styles.add(ParagraphStyle(name="SubtitleIV", fontName="Arial", fontSize=12, leading=17, textColor=MUTED, alignment=TA_CENTER, spaceAfter=12))
styles.add(ParagraphStyle(name="H1IV", fontName="Arial-Bold", fontSize=17, leading=21, textColor=NAVY, spaceBefore=3, spaceAfter=8, keepWithNext=True))
styles.add(ParagraphStyle(name="H2IV", fontName="Arial-Bold", fontSize=11.2, leading=14, textColor=BLUE, spaceBefore=8, spaceAfter=4, keepWithNext=True))
styles.add(ParagraphStyle(name="H3IV", fontName="Arial-Bold", fontSize=9.3, leading=12, textColor=NAVY, spaceBefore=5, spaceAfter=3, keepWithNext=True))
styles.add(ParagraphStyle(name="QIV", fontName="Arial-Bold", fontSize=8.3, leading=11, textColor=NAVY, spaceAfter=2))
styles.add(ParagraphStyle(name="AIV", fontName="Arial", fontSize=8, leading=11.2, textColor=INK, leftIndent=9, spaceAfter=6))
styles.add(ParagraphStyle(name="CalloutIV", fontName="Arial", fontSize=8.5, leading=12.2, textColor=NAVY, backColor=PALE_BLUE, borderColor=LINE, borderWidth=0.6, borderPadding=8, spaceBefore=5, spaceAfter=8))
styles.add(ParagraphStyle(name="CoverFactIV", fontName="Arial", fontSize=9, leading=13, textColor=INK, alignment=TA_CENTER))
styles.add(ParagraphStyle(name="TableHeadIV", fontName="Arial-Bold", fontSize=7.3, leading=9.2, textColor=colors.white))
styles.add(ParagraphStyle(name="TableIV", fontName="Arial", fontSize=7.15, leading=9.3, textColor=INK))
styles.add(ParagraphStyle(name="TableSmallIV", fontName="Arial", fontSize=6.65, leading=8.4, textColor=INK))


def p(text: str, style: str = "BodyIV") -> Paragraph:
    return Paragraph(text, styles[style])


def cell(text: str, small: bool = False) -> Paragraph:
    return p(text, "TableSmallIV" if small else "TableIV")


def table(rows, widths, header=True, small=False):
    converted = []
    for r_idx, row in enumerate(rows):
        converted.append([
            (p(str(v), "TableHeadIV") if header and r_idx == 0 else cell(str(v), small=small))
            for v in row
        ])
    t = Table(converted, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    cmds = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
    ]
    if header:
        cmds.append(("BACKGROUND", (0, 0), (-1, 0), NAVY))
        if len(converted) > 1:
            cmds.append(("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PALE_BLUE]))
    elif len(converted):
        cmds.append(("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, PALE_BLUE]))
    t.setStyle(TableStyle(cmds))
    return t


def bullet(text: str):
    return p("<font color='#2767B2'><b>&bull;</b></font>&nbsp; " + text)


def section(title: str, subtitle: str | None = None):
    out = [p(title, "H1IV")]
    if subtitle:
        out.append(p(subtitle, "BodyIV"))
    return out


def add_question(story, number: int, question: str, answer: str):
    story.append(KeepTogether([
        p(f"Q{number}. {escape(question)}", "QIV"),
        p(f"<b>Suggested answer:</b> {escape(answer)}", "AIV"),
    ]))


def add_chart(story, filename: str, caption: str, max_height=83 * mm):
    path = REPORTS / "figures" / filename
    if path.exists():
        image = Image(str(path), width=166 * mm, height=max_height, kind="proportional", hAlign="CENTER")
        story.extend([image, p(caption, "TinyIV"), Spacer(1, 3 * mm)])


def page_chrome(canvas, doc):
    canvas.saveState()
    width, height = A4
    if doc.page > 1:
        canvas.setStrokeColor(LINE)
        canvas.setLineWidth(0.5)
        canvas.line(18 * mm, height - 13 * mm, width - 18 * mm, height - 13 * mm)
        canvas.setFont("Arial-Bold", 7)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, height - 10.5 * mm, "INTERVIEWVERSE AI  /  RESUME ANALYZER ML VIVA REPORT")
    canvas.setStrokeColor(LINE)
    canvas.line(18 * mm, 13 * mm, width - 18 * mm, 13 * mm)
    canvas.setFont("Arial", 7)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 8.5 * mm, "Prepared from project source code and saved evaluation reports | 03 Dec 2026")
    canvas.drawRightString(width - 18 * mm, 8.5 * mm, f"Page {doc.page}")
    canvas.restoreState()


story = []

# Cover
story.extend([Spacer(1, 23 * mm)])
story.append(p("INTERVIEWVERSE AI", "SubtitleIV"))
story.append(p("Resume Analyzer<br/>Machine Learning &amp; Viva Guide", "TitleIV"))
story.append(p("A project-specific guide to the datasets, models, scoring logic, API flow, measured results, limitations, and teacher viva questions.", "SubtitleIV"))
story.extend([Spacer(1, 6 * mm)])
cover_rows = [
    ["WHAT IS INSIDE", "PROJECT FACTS"],
    ["3 ML / NLP tracks, 4 datasets, cleaning and EDA, score formulas with a worked example, interview-question and roadmap logic, system flow, and 69 likely viva Q&amp;As.", "Resume + job-description analyzer; Python / scikit-learn / Sentence Transformers; FastAPI private service; Node.js API; MongoDB history."],
]
story.append(table(cover_rows, [84 * mm, 84 * mm]))
story.extend([Spacer(1, 13 * mm)])
story.append(p("A straight answer to the viva question: what exactly is ML here?", "H2IV"))
story.append(p("The research pipeline trains two classical text models (Ridge Regression and Linear SVM) and evaluates one pretrained Sentence-BERT encoder. The live student guidance also uses explicit skill-dictionary and evidence rules. These are separate methods, with separate purposes; the application does not combine them into one ATS score.", "CalloutIV"))
story.extend([Spacer(1, 18 * mm)])
story.append(p("Prepared on 03 December 2026<br/>Based on this project's source code and saved reports generated on 02 December 2026", "CoverFactIV"))
story.append(PageBreak())

# Executive summary
story.extend(section("1. Viva quick sheet", "Use this page for a 30-second project explanation before going into the model details."))
story.append(p("<b>Short project explanation:</b> InterviewVerse AI reads a PDF or DOCX resume, extracts its selectable text, compares that evidence with a supplied job description, and returns job-specific skills, evidence gaps, improvement suggestions, interview prompts, coding practice, and a seven-day study roadmap. The codebase also contains offline model-training and evaluation work.", "CalloutIV"))
quick = [
    ["Question", "Answer from this project"],
    ["What ML models?", "Ridge Regression with word + character TF-IDF; Logistic Regression, Linear SVM, and Multinomial Naive Bayes for category comparison; pretrained all-MiniLM-L6-v2 sentence embeddings for semantic similarity."],
    ["What is the best category model?", "Linear SVM: 83.7% out-of-fold accuracy and 0.793 macro F1 on 166 cleaned resumes across 25 classes."],
    ["How good is ATS-score regression?", "Validation MAE 19.57 points, RMSE 22.35, R-squared 0.201, Spearman 0.421. It is a weak-to-moderate proxy for the dataset's score, not a job match."],
    ["What does the semantic model do?", "Creates resume and job-description embeddings; cosine similarity measures semantic closeness. It is not a hiring probability and is not fine-tuned here."],
    ["What does the live score do?", "The analyzer calculates Resume Quality, Job Match, and Skill Readiness separately; Node persists each score and its supporting counts/checks. Weighted Job Suitability is saved separately."],
    ["Most important limitation?", "Dataset labels and match scores do not have established human verification or source provenance, so reported metrics do not prove real hiring accuracy."],
]
story.append(table(quick, [45 * mm, 123 * mm], small=True))
story.append(p("Keep these outputs distinct", "H2IV"))
story.append(table([
    ["Output", "What it measures", "Is it a trained ML output?"],
    ["Resume Quality", "Presence of standard resume sections and contact information.", "No. Weighted section-presence rules."],
    ["Job Match", "Share of detected JD skills explicitly found in the resume.", "No. Skill dictionary and phrase evidence."],
    ["Skill Readiness", "Share of detected JD skills also evidenced under Projects or Experience.", "No. Section-aware phrase evidence."],
    ["Job Suitability", "Weighted evidence coverage of skills and other assessable JD requirements.", "No. Separate rules-based guidance score."],
    ["ATS proxy / semantic similarity / category", "Research-model outputs in the Python inference pipeline.", "Yes, but not used as the student-facing suitability score."],
], [34 * mm, 91 * mm, 43 * mm], small=True))
story.append(p("Terminology note: the report calls the weighted requirements-coverage result <b>Job Suitability</b> to distinguish it from the narrower skill-only <b>Job Match</b> value.", "TinyIV"))
story.append(PageBreak())

# Data and preparation
story.extend(section("2. Dataset rows, columns, and purpose", "The source CSVs and saved inspection / cleaning reports are local to this workspace. Cleaned datasets remain separate; they are never merged."))
dataset_rows = [
    ["Dataset", "Raw rows x cols", "Clean rows x cols", "Purpose / target"],
    ["train.csv", "5,099 x 3", "5,099 x 4", "Resume text + ats_score + original_label. Model A fits ats_score."],
    ["validation.csv", "1,275 x 3", "1,236 x 4", "Held-out resumes for Model A; 39 exact resume overlaps with train were removed."],
    ["job_resume_fit.csv", "2,385 x 10", "2,384 x 12", "Resume / JD pairs, skill lists, and three source match scores. Used for semantic and skill-overlap analysis."],
    ["UpdatedResumeDataSet.csv", "962 x 2", "166 x 4", "Resume text labelled with one of 25 occupation categories. 796 exact duplicate records removed."],
]
story.append(table(dataset_rows, [34 * mm, 31 * mm, 34 * mm, 69 * mm], small=True))
story.append(p("Column names", "H2IV"))
story.append(table([
    ["Dataset", "Raw column names", "Added during cleaning"],
    ["train / validation", "text, ats_score, original_label", "label_clean"],
    ["job_resume_fit", "ID, resume_text, job_text, category, job_required_skills, resume_skill_list, ai_matched_skills, ai_match_score, skill_string_match_score, fuzzy_match_score", "original_label, label_clean"],
    ["UpdatedResumeDataSet", "Category, Resume", "original_label, label_clean"],
], [35 * mm, 96 * mm, 37 * mm], small=True))
story.append(p("What the labels mean", "H2IV"))
story.append(bullet("ATS train source labels: No Fit 2,565; Potential Fit 1,273; Good Fit 1,261."))
story.append(bullet("ATS validation labels after overlap removal: No Fit 624; Potential Fit 306; Good Fit 306."))
story.append(bullet("Category dataset has 25 classes; smallest classes have only 3 records and largest has 13."))
story.append(bullet("The job/resume-pair dataset has 23 job categories, 2,384 retained pairs, 2,382 distinct resumes, and 23 distinct job descriptions."))
story.append(p("Important: a row is one dataset record. In the pair dataset, one row represents a resume / job-description pair, not necessarily a unique person.", "CalloutIV"))

story.extend(section("3. Data cleaning, leakage checks, and EDA"))
story.append(p("Cleaning steps in the project", "H2IV"))
for item in [
    "Read original CSVs without editing them; write cleaned copies to data/processed/.",
    "Normalize Unicode to NFC, remove control / zero-width artifacts, and collapse whitespace while retaining case, punctuation, skills, and technical terms.",
    "Copy source labels to original_label and add label_clean; validate numeric score fields and mark invalid or out-of-range values missing. No label or score imputation is done.",
    "Remove exact duplicate records. Remove repeated resume or pair records only if all associated non-key values agree; keep and report conflicting examples.",
    "Remove 39 train/validation shared resumes from validation using normalized resume text keys; zero exact shared keys remain after cleaning.",
    "Do not concatenate different datasets. The cleaned reports show zero missing cells across the four outputs.",
]:
    story.append(bullet(escape(item)))
story.append(p("EDA completed", "H2IV"))
story.append(p("The saved EDA report covers missing values, exact and repeated-resume duplicates, text length, numeric score distributions, class balance, frequent explicit skills, frequent text terms, and correlations among the three job/resume-pair source scores. The category model's 25-class dataset is small and uneven; the ATS labels are also moderately imbalanced.", "BodyIV"))
add_chart(story, "category_distributions.png", "Figure: class counts by dataset. Category balance matters when evaluating classification models.", 68 * mm)
add_chart(story, "top_skills.png", "Figure: frequent skills extracted from the job / resume pair data. Counts are descriptive of this dataset.", 68 * mm)
story.append(PageBreak())

# Model A
story.extend(section("4. Model A: ATS-score regression", "Question it tries to answer: from resume text alone, can we estimate the numeric ats_score supplied by the training dataset?"))
story.append(table([
    ["Component", "Implementation"],
    ["Target", "Continuous ats_score; source values ranged from 19.16 to 90.05 in train and 20.0 to 89.9 in validation."],
    ["Text features", "Word TF-IDF, 1-2 grams, min_df=2, up to 120,000 features; plus character-within-word TF-IDF, 3-5 grams, min_df=2, up to 250,000 features."],
    ["Feature handling", "Sublinear term frequency; character feature block weighted 0.8; sparse text vectors."],
    ["Estimator", "Ridge Regression, alpha=10, lsqr solver, random seed 42."],
    ["Evaluation split", "Train on 5,099 cleaned rows. Score once on 1,236 cleaned validation rows. The validation data is not used to fit the model."],
], [38 * mm, 130 * mm], small=True))
story.append(p("Validation results", "H2IV"))
story.append(table([
    ["Metric", "Result", "Interpretation"],
    ["MAE", "19.57", "Average absolute miss is about 19.6 points on the dataset's score scale."],
    ["RMSE", "22.35", "Penalizes larger errors more; also measured in score points."],
    ["R-squared", "0.201", "Explains about 20% of target variance on this validation set; limited predictive fit."],
    ["Spearman correlation", "0.421", "Moderate positive rank association between predicted and supplied score."],
], [38 * mm, 28 * mm, 102 * mm], small=True))
story.append(p("Correct interpretation", "H2IV"))
story.append(p("The training file contains resume text and ats_score, but no job-description column. Model A therefore predicts a source-dataset ATS-like score from resume text alone. It does <b>not</b> calculate match to a specific job, verify ATS behavior, or predict probability of getting hired. The reported validation error is substantial, and label provenance is unknown.", "CalloutIV"))
add_chart(story, "model_comparison_ats_train_validation.png", "Figure: saved training-sample versus official validation results. Training figures are in-sample and optimistic; validation is the meaningful estimate.", 78 * mm)
story.append(PageBreak())

# Model B
story.extend(section("5. Model B: resume category classification", "Question it tries to answer: which of the dataset's 25 category labels is most associated with this resume text?"))
story.append(table([
    ["Component", "Implementation"],
    ["Dataset", "166 cleaned resumes; 25 supplied categories; 3 to 13 examples per category."],
    ["Text representation", "Word TF-IDF, unigrams and bigrams, min_df=1, up to 300,000 features, sublinear TF."],
    ["Compared algorithms", "Logistic Regression (C=4, balanced class weights); Linear SVM (C=1, balanced class weights); Multinomial Naive Bayes (alpha=0.2)."],
    ["Evaluation", "3-fold StratifiedGroupKFold with random_state=42; normalized resume text SHA-256 is the group key. Out-of-fold predictions cover the 166 rows."],
    ["Selected artifact", "Linear SVM is the strongest evaluated candidate by accuracy, macro F1, and weighted F1. Final artifacts are fit on all 166 rows after OOF evaluation."],
], [38 * mm, 130 * mm], small=True))
story.append(p("Saved out-of-fold model comparison", "H2IV"))
story.append(table([
    ["Model", "Accuracy", "Macro F1", "Weighted F1"],
    ["Logistic Regression", "0.747", "0.675", "0.712"],
    ["Linear SVM", "0.837", "0.793", "0.816"],
    ["Multinomial Naive Bayes", "0.373", "0.237", "0.309"],
], [70 * mm, 32 * mm, 32 * mm, 34 * mm]))
story.append(p("Why use both macro and weighted F1?", "H2IV"))
story.append(p("Macro F1 gives each class equal weight, which makes it useful when class sizes differ. Weighted F1 weights each class by its number of records, so large classes affect it more. The Linear SVM's 0.793 macro F1 is a better view of performance across rare classes than accuracy alone, but with only 166 examples the estimates remain uncertain.", "BodyIV"))
add_chart(story, "model_comparison_category_metrics.png", "Figure: saved category-model metric comparison.", 72 * mm)
story.append(p("Model B limitation", "H2IV"))
story.append(p("These labels are category names from the source CSV, not verified proof that a candidate is qualified for that occupation. There is no independent external test set, and a class with three examples cannot support a strong reliability claim.", "CalloutIV"))
story.append(PageBreak())

# Model C
story.extend(section("6. Model C: semantic resume / job-description matching", "Question it studies: do the full resume and job-description texts have similar contextual meaning?"))
story.append(table([
    ["Component", "Implementation"],
    ["Encoder", "Pretrained sentence-transformers/all-MiniLM-L6-v2. The project pins a model revision and stores a local artifact."],
    ["Fine-tuning", "None. It uses pretrained weights and runs deterministic CPU inference."],
    ["Long documents", "Set max sequence length to 256. Tokenize the complete text into consecutive chunks, encode each chunk, mean-pool chunk embeddings, and normalize the document vector."],
    ["Similarity", "Cosine similarity: dot product of the normalized resume and job vectors. Higher means more semantically similar in this embedding space."],
    ["Dataset", "2,384 resume/job pairs, 2,382 unique resumes, and 23 unique job descriptions."],
    ["Separate skill check", "Normalize explicit required-skill and resume-skill lists, then use exact set overlap. Report matched skill count, precision, recall, and Jaccard."],
], [38 * mm, 130 * mm], small=True))
story.append(p("Saved dataset diagnostics", "H2IV"))
story.append(table([
    ["Measure", "Saved value", "Meaning / caution"],
    ["Mean cosine similarity", "0.559", "Average similarity in the observed pair dataset; not an accuracy score."],
    ["Median cosine similarity", "0.567", "Middle of the observed score distribution."],
    ["Spearman vs ai_match_score", "0.682", "Ranks move together in this dataset; ai_match_score provenance is not established."],
    ["Spearman vs skill_string_match_score", "0.460", "Descriptive association only."],
    ["Spearman vs fuzzy_match_score", "0.586", "Descriptive association only."],
    ["Mean exact matched skills", "3.60", "Average set-overlap count per pair."],
    ["Mean skill Jaccard", "0.060", "Average intersection / union of listed skill sets."],
], [51 * mm, 39 * mm, 78 * mm], small=True))
story.append(p("What cosine similarity does not say", "H2IV"))
story.append(p("It is not a calibrated probability, a percentage of skills matched, a measure of proficiency, or a hiring decision. Correlation with dataset-provided scores is not validation against human judgments because their origin and human verification are unknown.", "CalloutIV"))
add_chart(story, "model_comparison_semantic_score_proxies.png", "Figure: saved comparison between semantic cosine and unverified dataset score proxies.", 76 * mm)
story.append(PageBreak())

# Three scores and live system
story.extend(section("7. The three separate student scores", "The analyzer defines the three dimensions independently. They are not added into one ATS score."))
story.append(table([
    ["Score", "Project method", "What it can and cannot tell the student"],
    ["Resume Quality", "Presence checks with fixed weights: contact 20; summary 10; education 15; technical skills 15; projects 15; experience 15; certifications 5; achievements 5. Total possible = 100.", "Shows whether common sections are present in extracted text. It cannot judge visual layout, writing quality, truthfulness, or how persuasive the content is."],
    ["Job Match", "100 x (explicit JD skill phrases detected in resume / explicit JD skill phrases detected in JD). Uses canonical skill names and documented aliases.", "Shows literal skill evidence overlap for that JD. If no JD skills are detected, it returns no score. Not detected is not proof of lacking ability."],
    ["Skill Readiness", "100 x (detected JD skills also found in Projects or Experience / detected JD skills).", "Checks whether skill mentions have practical-section evidence. A skill listed only in the Skills section does not count as practical evidence."],
], [31 * mm, 78 * mm, 59 * mm], small=True))
story.append(p("Worked example: how all three values are calculated", "H2IV"))
story.append(p("Suppose the JD skill dictionary detects four canonical skills: Python, SQL, React, and AWS. The resume has all six quality checks listed below, mentions Python only in Skills, SQL in Projects, React in Experience, and does not mention AWS.", "BodyIV"))
story.append(table([
    ["Score", "Calculation for this example", "Result"],
    ["Resume Quality", "Contact 20 + summary 10 + education 15 + technical skills 15 + projects 15 + experience 15 = 90 points.", "90 / 100"],
    ["Job Match", "3 detected resume skills (Python, SQL, React) / 4 JD skills x 100.", "75%"],
    ["Skill Readiness", "2 JD skills evidenced inside Projects or Experience (SQL, React) / 4 x 100. Python is only in Skills, so it does not count here.", "50%"],
], [31 * mm, 108 * mm, 29 * mm], small=True))
story.append(p("If the JD skill dictionary detects zero skills, Job Match and Skill Readiness are unavailable (N/A), rather than zero. These are text-detection heuristics: a detected phrase does not verify ability, and a missing phrase does not prove the student lacks it.", "CalloutIV"))
story.append(p("Separate weighted Job Suitability guidance", "H2IV"))
story.append(p("The career-guidance module assesses required skills (3 points each), preferred skills (1), and each responsibility / experience / education requirement (2). A partial responsibility match earns half credit. It reports earned points divided by assessable points; if there are no assessable requirements, it returns no percentage. This is different from the skill-only Job Match ratio.", "BodyIV"))
story.append(p("Current integration status in this checkout", "H2IV"))
story.append(p("The private Python /analyze response returns the three independent scores and supporting counts/checks. The authenticated Node controller validates and persists Resume Quality, Job Match, Skill Readiness, ATS proxy availability, and weighted Job Suitability separately; history and report responses serialize those fields. Older analyses created before these values were integrated can still show N/A and need to be re-analyzed to calculate the new fields.", "CalloutIV"))

story.extend(section("8. Live analysis flow and privacy", "The live service is a private inference microservice behind the authenticated Node API."))
flow = [
    ["Step", "What happens"],
    ["1. Student uploads", "Authenticated Node API validates a PDF / DOCX and job description; upload is held in memory."],
    ["2. Private analyzer", "Node sends the file and JD to FastAPI over the configured internal URL with a shared service token."],
    ["3. Text extraction", "FastAPI extracts selectable PDF text or DOCX paragraphs in memory; scanned image-only PDFs need OCR and are unsupported."],
    ["4. Analyze", "Python normalizes inputs, applies the skill dictionary, creates evidence-linked job guidance, runs configured model diagnostics, and generates a structured result."],
    ["5. Persist summary", "Node stores the authenticated student's file name, score/status and bounded guidance/evidence; full resume text and full JD are not stored."],
    ["6. PDF report", "The private service can render a downloadable PDF from saved career guidance in memory."],
]
story.append(table(flow, [35 * mm, 133 * mm], small=True))
story.append(p("How interview questions are generated", "H2IV"))
story.append(p("The Python guidance module uses deterministic templates and the extracted resume/JD evidence; it does not call a generative LLM. It creates up to three technical prompts from the first assessed JD skills, up to two project prompts from project-section lines with at least four words, then one role-fit prompt. The role-fit prompt uses the first detected responsibility; if there is none, it asks why the student is interested in the role. Each prompt includes its type, question, answer guidance, and supporting JD/resume evidence. In the current rules this usually produces at most six questions, even though the result list has an eight-question cap.", "BodyIV"))
story.append(table([
    ["Prompt type", "How the template is filled"],
    ["Technical (up to 3)", "Insert a detected JD skill and its JD description; show matched resume evidence or say Not detected. Ask how the skill would apply to the role and how the result would be checked."],
    ["Project (up to 2)", "Insert a project line from the resume. Ask what problem it solved, what the student's contribution was, and how the outcome was verified."],
    ["Role fit (1)", "Use the first extracted responsibility, or fall back to a role-interest question when no responsibility was extracted."],
], [40 * mm, 128 * mm], small=True))
story.append(p("The answer guidance reminds the student to use real examples, explain personal contribution and trade-offs, and be honest about skills they have not used. The question text is templated; it is not an AI-written prediction of what a real employer will ask.", "TinyIV"))
story.append(p("How the seven-day interview-preparation roadmap is filled", "H2IV"))
story.append(p("The roadmap is also a fixed rule template personalized with detected gaps, matched skills, one coding prompt, and the first available project example. It prioritizes up to two missing required skills; if there are none, it falls back to other missing skills, then to a skill already supported by the resume. If no project or coding prompt is available, it uses a real experience/coursework or JD responsibility fallback.", "BodyIV"))
story.append(table([
    ["Day", "Generated focus"],
    ["1", "Map top JD requirements to resume evidence and separate detected evidence from gaps."],
    ["2-3", "Study and practice the first and second selected skill gaps; write down what still needs review."],
    ["4", "Complete the first role-related coding exercise, or explain a key responsibility with a real example; review high-priority JD topics."],
    ["5", "Prepare a 90-second explanation of the first resume project, or use an honest experience/coursework fallback."],
    ["6", "Answer generated technical questions aloud and practice the role-fit question with a real example."],
    ["7", "Review the resume against the JD, add only truthful evidence, and plan next steps for any remaining gap."],
], [20 * mm, 148 * mm], small=True))
story.append(p("This is a short study plan, not a claim that a student will master a missing skill in seven days. The scoring and preparation templates are deterministic, evidence-based guidance; the separate trained research models do not write these questions or roadmap tasks.", "CalloutIV"))
story.append(p("Guidance features", "H2IV"))
for item in [
    "Detect JD required / preferred skills, responsibilities, experience, education, tools, and keywords using section parsing and a categorized skill dictionary with aliases.",
    "Compare phrases to extracted resume text, show short evidence, mark missing evidence, and avoid claiming a student lacks the underlying ability.",
    "Suggest truthful resume edits, relevant topics, role-focused coding practice, interview prompts, and a seven-day roadmap.",
    "Redact email and phone patterns from saved evidence excerpts and cap excerpt lengths; ownership of history is scoped to the authenticated student.",
]:
    story.append(bullet(escape(item)))
story.append(PageBreak())

# Limitations and improvements
story.extend(section("9. Limitations and sensible next steps"))
story.append(table([
    ["Limitation", "Why it matters", "Practical next step"],
    ["Unknown label provenance", "Scores and labels may not represent expert-reviewed outcomes.", "Document source, collection method, label definitions, and obtain expert-reviewed ground truth."],
    ["ATS regression has sizeable error", "MAE is about 19.6 points and R-squared is 0.201.", "Do not present it as job fit; collect trustworthy labels and evaluate on a genuinely external set."],
    ["Category data is tiny", "166 records for 25 categories; minimum class has 3 examples.", "Collect more balanced examples; report per-class confidence intervals and external performance."],
    ["Semantic score is uncalibrated", "Cosine is contextual similarity, not compatibility probability.", "Collect expert pair relevance judgments and calibrate against a held-out pair dataset."],
    ["Phrase matching can miss context", "Aliases and detected text can miss synonyms, implicit skills, or scanned text.", "Expand verified aliases, review extraction quality, add OCR only with a privacy plan, and retain human review."],
    ["Practical evidence is a heuristic", "A skill only in the Skills section is not counted as practical evidence; heading detection can fail on unusual layouts.", "Test varied resume formats and show evidence snippets so students can correct parsing errors."],
    ["Older analysis may show N/A", "Records created before score persistence was integrated do not have the three values saved; old resumes are not retained for recalculation.", "Re-upload the resume and run a new analysis to create a report with the current scores."],
], [37 * mm, 66 * mm, 65 * mm], small=True))
story.append(p("Safe wording for a presentation", "H2IV"))
story.append(p('Say: <b>"The system detects text evidence and gives learning guidance."</b> Avoid saying: <b>"The system proves the student has a skill"</b> or <b>"The score predicts hiring."</b> Resume text is evidence for the software, not proof of actual proficiency.', "CalloutIV"))

story.extend(section("10. Model and software vocabulary"))
vocab = [
    ["Term", "Plain-language definition"],
    ["Supervised learning", "Learn a mapping from examples that have supplied target labels or numeric values."],
    ["Regression", "Predict a numeric target, such as the source ats_score."],
    ["Classification", "Choose among discrete labels, such as the 25 resume categories."],
    ["TF-IDF", "Represent text using term frequency adjusted by how common a term is across documents."],
    ["N-gram", "A run of adjacent tokens. Unigrams are single tokens; bigrams are adjacent pairs."],
    ["Ridge Regression", "Linear regression with an L2 penalty that reduces overly large weights."],
    ["Linear SVM", "Find a separating hyperplane with a margin; useful with high-dimensional sparse text features."],
    ["Embedding", "A dense vector representation designed to retain some semantic information about text."],
    ["Cosine similarity", "A normalized dot-product measure of vector direction similarity."],
    ["Cross-validation", "Repeat train/evaluation splits so each example gets an out-of-fold prediction."],
    ["Data leakage", "Information from evaluation data or duplicate records improperly influencing training."],
    ["Calibration", "Whether predicted values or probabilities correspond to real-world frequencies or outcomes."],
]
story.append(table(vocab, [42 * mm, 126 * mm], small=True))
story.append(PageBreak())

# Viva questions
story.extend(section("11. Teacher viva questions and suggested answers", "These 69 questions cover the implemented ML pipeline, the live product, evaluation, and limitations. Answers are phrased so you can say them aloud and then expand if asked."))

groups = [
    ("A. Project and architecture", [
        ("Explain your project in one minute.", "InterviewVerse AI analyzes a resume against a target job description. It extracts resume text, identifies skill and requirement evidence, reports gaps, and gives job-specific preparation guidance. The repository also contains offline model training and evaluation."),
        ("What is the main problem you are solving?", "A student needs to know whether their resume shows evidence for a specific role and what to improve or practice next."),
        ("What are the inputs and outputs?", "The inputs are a PDF or DOCX resume and a required job-description text. Outputs include skill matches, missing evidence, guidance, interview questions, coding practice, and a roadmap."),
        ("What is the architecture?", "The authenticated Node API receives the upload and calls a private FastAPI Python analyzer. Python extracts text and analyzes it; Node stores the student-scoped report history in MongoDB."),
        ("Which part is machine learning?", "The offline research pipeline has Ridge Regression, category classifiers using TF-IDF, and a pretrained Sentence-BERT semantic encoder. The live career guidance also uses transparent rules and a skill dictionary."),
        ("Is this a generative AI or LLM system?", "The scoring path does not require a generative LLM. It uses scikit-learn models, a pretrained sentence encoder, dictionary matching, and deterministic templates for guidance."),
        ("Why have three separate scores?", "Resume structure, explicit job-skill overlap, and practical evidence are different questions. Keeping them separate tells a student where an issue may be."),
        ("What scores are stored by the student API?", "The current Node path stores Resume Quality, Job Match, and Skill Readiness independently, with supporting checks/counts, plus a separate weighted Job Suitability score. Older records may lack the three newer values and need re-analysis."),
    ]),
    ("B. Data and cleaning", [
        ("How many datasets did you use?", "Four CSVs: train, validation, job_resume_fit, and UpdatedResumeDataSet."),
        ("How many rows and columns are in each raw dataset?", "Train is 5,099 by 3; validation 1,275 by 3; job_resume_fit 2,385 by 10; UpdatedResumeDataSet 962 by 2."),
        ("How many rows and columns remain after cleaning?", "Train 5,099 by 4; validation 1,236 by 4; job_resume_fit 2,384 by 12; category data 166 by 4."),
        ("What are the ATS training columns?", "text, ats_score, and original_label. The cleaned file adds label_clean."),
        ("What is one row in job_resume_fit?", "One resume and job-description pair, with extracted skill lists and dataset-provided matching-score columns."),
        ("Why keep datasets separate?", "They have different schemas, targets, and meanings. Combining them would mix unrelated labels and could create misleading training data."),
        ("Why were 39 validation rows removed?", "Their normalized resume text also occurred in train. Removing them prevents the same resume from appearing on both sides of Model A evaluation."),
        ("Why were 796 category rows removed?", "They were exact duplicate records in the 962-row source category dataset; deduplication left 166 unique records."),
        ("Did you remove every repeated resume?", "No. Repeated resumes with conflicting scores or metadata are retained and reported. Only exact duplicate rows or safe identical records are removed."),
        ("What text cleaning did you do?", "Unicode normalization, removal of control and zero-width artifacts, and whitespace cleanup. Case, punctuation, technical terms, and skills are preserved."),
        ("Did you impute missing values?", "No. Required text or labels are checked, numeric scores are validated, and no target values are invented. The saved cleaned datasets have zero missing cells."),
        ("Did you balance the categories?", "The category model uses class_weight='balanced' for Logistic Regression and Linear SVM, but the source data is still small and uneven. It was not synthetically oversampled."),
    ]),
    ("C. NLP and the trained models", [
        ("What is TF-IDF?", "It gives a text feature more weight when it is frequent in one document but less common across the whole corpus."),
        ("Why use TF-IDF for resumes?", "It converts text to numeric sparse vectors that classical classifiers and regressors can process, while emphasizing informative terms."),
        ("What are unigrams and bigrams?", "A unigram is one token, such as Python. A bigram is two adjacent tokens, such as machine learning."),
        ("Why include character n-grams in Model A?", "Character fragments can help represent spelling variants, formatting differences, and substrings in technical terms."),
        ("What is a sparse vector?", "A high-dimensional vector with mostly zero values. Most resumes use only a small portion of the vocabulary."),
        ("What is Model A?", "Ridge Regression over weighted word and character TF-IDF features, trained to predict the numeric ats_score column."),
        ("Why Ridge Regression?", "It is a linear regression model with L2 regularization, which can stabilize estimates when text produces many correlated features."),
        ("What does alpha=10 do?", "It controls the strength of Ridge's L2 penalty. A larger penalty shrinks feature coefficients more strongly."),
        ("What is the target in Model A?", "The dataset-provided ats_score number, not job fit and not hiring probability."),
        ("What is Model B?", "A resume-category classifier that compares Logistic Regression, Linear SVM, and Multinomial Naive Bayes over word TF-IDF features."),
        ("Why did Linear SVM perform best?", "On the saved out-of-fold comparison it had the strongest accuracy, macro F1, and weighted F1. That does not guarantee it will generalize to new populations."),
        ("What is class_weight balanced?", "It raises the penalty for errors in less frequent classes so the classifier does not focus only on the largest classes."),
        ("Why did you also evaluate Naive Bayes?", "It is a fast probabilistic baseline often used for text classification; comparing it shows whether a simple word-count-based model is competitive here."),
        ("What is Model C?", "A pretrained Sentence Transformer that embeds resume and job text, then compares normalized vectors with cosine similarity."),
        ("Was Sentence-BERT fine-tuned on your dataset?", "No. The project uses a pinned pretrained all-MiniLM-L6-v2 checkpoint and evaluates its semantic similarities; it does not train new weights."),
        ("How do you handle long resumes?", "The complete text is split into tokenizer-sized chunks, each chunk is embedded, vectors are mean-pooled, and the document vector is normalized."),
    ]),
    ("D. Metrics and validation", [
        ("What was Model A's validation MAE?", "About 19.57 points. That is the average absolute difference between predicted and supplied scores."),
        ("What does RMSE tell you?", "It is the square root of mean squared error. Large prediction errors affect it more than they affect MAE."),
        ("What does R-squared 0.201 mean?", "The model explains about 20 percent of the variation in the supplied validation scores under this evaluation; its fit is limited."),
        ("What does Spearman 0.421 mean?", "Predicted and source scores have a moderate positive rank relationship. It does not mean 42.1 percent accuracy."),
        ("What is accuracy?", "The share of classification examples whose predicted class equals the supplied label."),
        ("What is F1?", "The harmonic mean of precision and recall. It balances false positive and false negative behavior."),
        ("Macro F1 versus weighted F1?", "Macro F1 averages classes equally. Weighted F1 weights each class by its support, so large classes count more."),
        ("What was Model B's best result?", "Linear SVM achieved 0.837 accuracy, 0.793 macro F1, and 0.816 weighted F1 from out-of-fold predictions."),
        ("What is cross-validation?", "Repeated train/validation folds. Here, three folds produce an out-of-fold prediction for each category example."),
        ("Why StratifiedGroupKFold?", "It tries to preserve category proportions while keeping records from the same normalized resume group in one fold, reducing duplicate leakage."),
        ("What is data leakage?", "Evaluation information accidentally influencing training, which can make results look better than performance on genuinely unseen data."),
        ("Do you have an independent external test set?", "No. Model A has a supplied validation split; Model B uses grouped out-of-fold evaluation on its small dataset. External validation is still needed."),
    ]),
    ("E. Semantic matching and the three scores", [
        ("What is an embedding?", "A numeric vector representation of text that places some semantically similar texts in similar directions."),
        ("How is cosine similarity calculated?", "For normalized vectors it is their dot product; it measures direction similarity in the encoder's vector space."),
        ("Is cosine similarity a job-match percentage?", "No. It is uncalibrated semantic similarity. It is not a probability or direct skill-overlap percentage."),
        ("What is exact skill overlap?", "Normalize the listed skills and compare sets. The project reports matched skills and can calculate precision, recall, and Jaccard."),
        ("What is the Resume Quality formula?", "Add fixed points for detected sections: contact 20, summary 10, education, technical skills, projects, and experience 15 each, certifications 5, achievements 5."),
        ("What is the Job Match formula?", "Matched explicit JD skill phrases divided by all detected JD skill phrases, times 100. It is unavailable if no JD skills are detected."),
        ("What is the Skill Readiness formula?", "JD skill phrases also found in Projects or Experience divided by detected JD skill phrases, times 100."),
        ("How does weighted Job Suitability differ?", "It uses weighted coverage for required and preferred skills plus responsibility, experience, and education requirements. It is a separate guidance score."),
        ("What does Not detected mean?", "The analyzer did not find a listed phrase or alias in the extracted text. It cannot prove the student does not know that skill."),
        ("Why not combine every result into one ATS score?", "They represent different targets and different evidence. Combining them would hide whether a problem is resume structure, skill overlap, practical evidence, or requirement coverage."),
        ("Does the live analyzer use an ATS model for suitability?", "No. Its weighted job-suitability score is computed from explicit requirement evidence. The ATS regression model is only a research proxy and is not a compatibility score."),
    ]),
    ("F. Product, privacy, and limitations", [
        ("What happens when a student uploads a resume?", "Node validates the authenticated upload and forwards it to the private FastAPI analyzer. The Python service extracts text, analyzes it, and returns structured results."),
        ("Are resumes saved to MongoDB?", "The full original resume and full extracted text are not saved. The account history stores a file name, bounded guidance and evidence, score/status, and limited metadata."),
        ("Why use a private service token?", "It restricts internal analysis and report-generation endpoints to calls from the configured Node backend."),
        ("Can the system read scanned PDFs?", "Not currently. It extracts selectable PDF text; image-only scans need OCR, which is not implemented in this project path."),
        ("Where does the roadmap come from?", "It is generated from matched and missing job requirements, skills, coding prompts, and available resume project evidence using deterministic guidance logic."),
        ("What is the biggest limitation of the dataset?", "The provenance and human verification of labels and matching scores are unknown, so they are not proven ground truth."),
        ("What is a limitation of dictionary matching?", "It can miss an unlisted synonym or a skill described indirectly; it can also find a phrase without proving proficiency."),
        ("How would you improve the ML evaluation?", "Collect documented, expert-reviewed labels; increase and balance data; use external test sets; report per-class and calibration metrics; and audit errors across groups."),
        ("How are the three scores integrated in the student product?", "The result UI shows Resume Quality, Job Match, and Skill Readiness as separate cards, while the history and PDF paths carry their saved values and supporting evidence. Weighted Job Suitability and the ATS proxy remain separate. Older records that predate score persistence show N/A and need a new analysis."),
        ("How would you demonstrate the project?", "Use a readable resume and a real JD; show extracted skills, evidence and gaps; explain each of the three score formulas; then show the separate weighted guidance, preparation plan, and report PDF."),
    ]),
]

q_no = 1
for group_title, questions in groups:
    story.append(p(group_title, "H2IV"))
    for question, answer in questions:
        add_question(story, q_no, question, answer)
        q_no += 1

story.append(PageBreak())
story.extend(section("12. Final revision card"))
story.append(p("Say this confidently", "H2IV"))
story.append(p(""""My project contains three analysis tracks. First, a Ridge regression model estimates the ATS-like numeric score supplied in resume-only data using word and character TF-IDF. Second, I compare Logistic Regression, Linear SVM, and Naive Bayes for 25-class resume categorization; the Linear SVM has the best saved out-of-fold results. Third, I use a pretrained Sentence Transformer to calculate semantic similarity for resume/job pairs, without fine-tuning it. For students, Resume Quality, Job Match, and Skill Readiness are independent evidence checks. A separate weighted Job Suitability score supports career guidance. These scores show detected text evidence; they do not prove ability or predict hiring.""", "CalloutIV"))
story.append(p("Key numbers to memorize", "H2IV"))
story.append(table([
    ["Fact", "Number"],
    ["ATS model train / validation rows", "5,099 / 1,236"],
    ["Category dataset after deduplication", "166 rows; 25 classes"],
    ["Job/resume pairs", "2,384"],
    ["Best category classifier", "Linear SVM; accuracy 0.837; macro F1 0.793"],
    ["ATS validation error", "MAE 19.57; RMSE 22.35; R-squared 0.201"],
    ["Semantic encoder", "sentence-transformers/all-MiniLM-L6-v2; pretrained; no fine-tuning"],
    ["Student-facing scores", "Resume Quality, Job Match, Skill Readiness, and separate weighted Job Suitability"],
], [75 * mm, 93 * mm]))
story.append(p("Project evidence files", "H2IV"))
story.append(p("Source code: src/models/train_model_a_ats_score.py; src/models/train_model_b_resume_category.py; src/models/train_model_c_semantic_matching.py; src/inference_pipeline.py; src/job_guidance.py; api/main.py; backend/src/controllers/resumeController.js. Saved reports: reports/dataset_inspection.md; reports/cleaning_report.json; reports/eda_summary.md; reports/model_metrics.json; reports/model_training_configs.json; reports/model_comparison.json.", "BodySmallIV"))
story.append(p("Report values reproduce the saved project evaluation reports generated on 02 December 2026. The report writer did not retrain the models.", "TinyIV"))

doc = SimpleDocTemplate(
    str(OUT), pagesize=A4,
    rightMargin=18 * mm, leftMargin=18 * mm,
    topMargin=19 * mm, bottomMargin=19 * mm,
    title="InterviewVerse AI Resume Analyzer - Machine Learning and Viva Guide",
    author="InterviewVerse AI project report",
    subject="Dataset dimensions, NLP models, evaluation, live score logic, and viva questions",
)
doc.build(story, onFirstPage=page_chrome, onLaterPages=page_chrome)
print(f"Created: {OUT}")
print(f"Size: {OUT.stat().st_size:,} bytes")
print(f"Viva questions: {q_no - 1}")
