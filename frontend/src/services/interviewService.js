const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const demoQuestions = {
  Technical: [
    { category: 'JavaScript', question: 'Explain the difference between Java and JavaScript.' },
    { category: 'Web fundamentals', question: 'What happens in the browser after you enter a URL and press Enter?' },
    { category: 'Problem solving', question: 'How would you find the first non-repeating character in a string?' },
    { category: 'Frontend', question: 'How do you keep a web interface responsive and accessible?' },
    { category: 'Engineering', question: 'Tell me how you would debug a slow page load.' },
    { category: 'Data structures', question: 'When would you choose a hash map over an array?' },
    { category: 'Systems', question: 'What is the difference between concurrency and parallelism?' },
    { category: 'Testing', question: 'What makes a useful unit test, and what should it avoid?' },
    { category: 'APIs', question: 'How would you design error handling for a REST API?' },
    { category: 'Collaboration', question: 'How do you approach a code review when you disagree with feedback?' },
    { category: 'Architecture', question: 'How would you structure a feature that needs to grow over time?' },
    { category: 'Security', question: 'What are common ways to protect a web application from cross-site scripting?' },
    { category: 'Databases', question: 'When might you add an index to a database table?' },
    { category: 'Performance', question: 'How do you measure whether a performance change helped?' },
    { category: 'Deployment', question: 'Describe a safe approach to rolling out a change to production.' },
  ],
  HR: [
    { category: 'Motivation', question: 'Why should we hire you?' },
    { category: 'Career goals', question: 'What are you looking for in your next role?' },
    { category: 'Values', question: 'What kind of team environment helps you do your best work?' },
    { category: 'Self-awareness', question: 'What is one skill you are actively working to improve?' },
    { category: 'Motivation', question: 'Why are you interested in this role?' },
  ],
  Behavioral: [
    { category: 'Project experience', question: 'Tell me about a challenging project you have worked on.' },
    { category: 'Teamwork', question: 'Describe a time you had to work through a disagreement with a teammate.' },
    { category: 'Adaptability', question: 'Tell me about a time a plan changed unexpectedly. How did you respond?' },
    { category: 'Ownership', question: 'Describe a mistake you made and what you learned from it.' },
    { category: 'Prioritization', question: 'Tell me about a time you had to balance competing deadlines.' },
  ],
};

const mixedQuestions = [...demoQuestions.Technical.slice(0, 3), ...demoQuestions.Behavioral.slice(0, 2), ...demoQuestions.HR.slice(0, 2)];

export async function startInterview(config) {
  // No interview endpoint exists yet; questions below are fixed demo content.
  return { id: `demo-${Date.now()}`, config, source: 'demo' };
}

export async function getInterviewQuestions(config) {
  // Demo questions are selected locally until a backend question endpoint is available.
  const source = config.type === 'Mixed' ? mixedQuestions : demoQuestions[config.type] || demoQuestions.Technical;
  return Array.from({ length: Number(config.questions) }, (_, index) => source[index % source.length]);
}

export async function submitInterviewAnswer(sessionId, payload) {
  // Keep the contract ready for POST /interviews/:id/answers; no API call is made yet.
  return { sessionId, ...payload, submittedAt: new Date().toISOString(), source: 'local-demo' };
}

export async function evaluateInterview(session) {
  // No AI evaluation endpoint is available. This transparent rule measures response coverage only.
  const responses = session.answers.filter((answer) => answer?.text?.trim());
  const coverage = responses.length ? Math.round(responses.reduce((sum, answer) => sum + Math.min(answer.text.trim().split(/\s+/).length / 30, 1), 0) / responses.length * 100) : 0;
  return {
    isDemo: true,
    coverage,
    answered: responses.length,
    total: session.questions.length,
    feedback: 'Demo review only: no model evaluated your answers. Use the prompts below to reflect on clarity, relevant detail, and concrete examples.',
  };
}

export async function saveInterviewResult(result) {
  // Persistence is not configured. Return no simulated success response.
  return { saved: false, reason: 'Interview history storage is not connected.', result };
}

export { API_URL };
