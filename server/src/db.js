import mongoose from 'mongoose';
import Interview, { serializeQuestion } from './models/Interview.js';

const VALID_QUESTION_TYPES = new Set(['technical', 'coding', 'hr']);

function normalizeQuestionType(rawType, category) {
  const candidate = String(rawType || (category === 'mixed' ? 'technical' : category)).toLowerCase();
  return VALID_QUESTION_TYPES.has(candidate) ? candidate : 'technical';
}

// ====================================================================
// INTERVIEW OPERATIONS (MongoDB via Mongoose Interview Model)
// ====================================================================

export async function createInterview({
  userId,
  roleTitle,
  category,
  difficulty,
  topics,
  questionCount,
  durationMinutes,
  questions
}) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new Error('Invalid user ID');
  }

  const preparedQuestions = (questions || []).map((q, idx) => ({
    orderIndex: idx + 1,
    questionType: normalizeQuestionType(q.questionType, category),
    questionText: q.questionText,
    hints: q.hints || '',
    expectedCriteria: Array.isArray(q.expectedCriteria) ? q.expectedCriteria : [],
    starterCode: q.starterCode || '',
    userAnswer: '',
    userCodeLanguage: q.starterCode ? 'javascript' : '',
    score: null,
    feedback: null,
    strengths: null,
    weaknesses: null,
    modelAnswer: q.modelAnswer || '',
    evaluatedAt: null
  }));

  const created = await Interview.create({
    userId,
    roleTitle,
    category,
    difficulty,
    topics: Array.isArray(topics) ? topics : [],
    questionCount,
    durationMinutes,
    timeSpentSeconds: 0,
    status: 'in_progress',
    overallScore: null,
    hiringVerdict: null,
    evaluationSummary: {},
    questions: preparedQuestions,
    completedAt: null
  });

  return created.toApiObject({ includeQuestions: true });
}

async function findInterviewWithOwnership(interviewId, userId) {
  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    return { errorStatus: 400, error: 'Invalid interview ID format', doc: null };
  }
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return { errorStatus: 401, error: 'Invalid user session', doc: null };
  }

  const doc = await Interview.findById(interviewId);
  if (!doc) {
    return { errorStatus: 404, error: 'Interview session not found', doc: null };
  }
  if (doc.userId.toString() !== String(userId)) {
    return { errorStatus: 403, error: 'Access denied. You do not own this interview.', doc: null };
  }

  return { errorStatus: null, error: null, doc };
}

export async function getOwnedInterview(interviewId, userId) {
  const { errorStatus, error, doc } = await findInterviewWithOwnership(interviewId, userId);
  if (errorStatus) {
    return { errorStatus, error, interview: null };
  }
  return { errorStatus: null, error: null, interview: doc.toApiObject({ includeQuestions: true }) };
}

export async function getInterviewById(interviewId, userId) {
  const { interview } = await getOwnedInterview(interviewId, userId);
  return interview;
}

export async function updateInterviewById(interviewId, userId, updates) {
  const { errorStatus, error, doc } = await findInterviewWithOwnership(interviewId, userId);
  if (errorStatus) {
    return { errorStatus, error, interview: null };
  }

  const allowedFields = [
    'roleTitle',
    'category',
    'difficulty',
    'topics',
    'durationMinutes',
    'timeSpentSeconds',
    'status'
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      doc[field] = updates[field];
    }
  }

  if (updates.status === 'completed' && !doc.completedAt) {
    doc.completedAt = new Date();
  } else if (updates.status === 'in_progress') {
    doc.completedAt = null;
  }

  await doc.save();
  return { errorStatus: null, error: null, interview: doc.toApiObject({ includeQuestions: true }) };
}

export async function deleteInterviewById(interviewId, userId) {
  const { errorStatus, error, doc } = await findInterviewWithOwnership(interviewId, userId);
  if (errorStatus) {
    return { errorStatus, error, deletedId: null };
  }

  await Interview.deleteOne({ _id: doc._id, userId });
  return { errorStatus: null, error: null, deletedId: doc._id.toString() };
}

export async function updateQuestionAnswer({ questionId, interviewId, userId, answer, codeLanguage }) {
  if (!mongoose.Types.ObjectId.isValid(interviewId) || !mongoose.Types.ObjectId.isValid(questionId)) {
    return null;
  }

  const query = { _id: interviewId, 'questions._id': questionId };
  if (userId && mongoose.Types.ObjectId.isValid(userId)) {
    query.userId = userId;
  }

  const updateSet = {
    'questions.$.userAnswer': answer
  };
  if (codeLanguage) {
    updateSet['questions.$.userCodeLanguage'] = codeLanguage;
  }

  const updatedInterview = await Interview.findOneAndUpdate(
    query,
    { $set: updateSet },
    { returnDocument: 'after' }
  );

  if (!updatedInterview) return null;

  const updatedQuestion = updatedInterview.questions.id(questionId);
  return updatedQuestion ? serializeQuestion(updatedQuestion, updatedInterview._id) : null;
}

export async function saveInterviewEvaluation({
  interviewId,
  overallScore,
  hiringVerdict,
  evaluationSummary,
  questionEvaluations = [],
  timeSpentSeconds = 0
}) {
  if (!mongoose.Types.ObjectId.isValid(interviewId)) {
    throw new Error('Invalid interview ID');
  }

  const interview = await Interview.findById(interviewId);
  if (!interview) {
    throw new Error('Interview session not found');
  }

  const completedAt = new Date();
  interview.status = 'completed';
  interview.overallScore = overallScore;
  interview.hiringVerdict = hiringVerdict;
  interview.evaluationSummary = evaluationSummary || {};
  interview.timeSpentSeconds = timeSpentSeconds;
  interview.completedAt = completedAt;

  for (const qEval of questionEvaluations) {
    const qDoc =
      (qEval.questionId && mongoose.Types.ObjectId.isValid(qEval.questionId)
        ? interview.questions.id(qEval.questionId)
        : null) ||
      interview.questions.find((q) => q.orderIndex === qEval.orderIndex);

    if (qDoc) {
      qDoc.score = qEval.score;
      qDoc.feedback = qEval.feedback;
      qDoc.strengths = qEval.strengths;
      qDoc.weaknesses = qEval.weaknesses;
      qDoc.evaluatedAt = completedAt;
      if (qEval.modelAnswer) {
        qDoc.modelAnswer = qEval.modelAnswer;
      }
    }
  }

  await interview.save();
  return true;
}

export async function getUserInterviews(userId) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return [];
  }

  const interviews = await Interview.find({ userId })
    .select('-questions')
    .sort({ createdAt: -1 });

  return interviews.map((doc) => doc.toApiObject({ includeQuestions: false }));
}

export async function getUserAnalytics(userId) {
  const interviews = await getUserInterviews(userId);
  const completed = interviews.filter(
    (i) => i.status === 'completed' && typeof i.overall_score === 'number'
  );

  const totalInterviews = interviews.length;
  const completedCount = completed.length;

  const averageScore =
    completedCount > 0
      ? Math.round(completed.reduce((acc, curr) => acc + (curr.overall_score || 0), 0) / completedCount)
      : 0;

  const roleBreakdown = {};
  completed.forEach((i) => {
    roleBreakdown[i.role_title] = (roleBreakdown[i.role_title] || 0) + 1;
  });

  const recentWeakAreas = [];
  const recentStrengths = [];

  completed.slice(0, 5).forEach((i) => {
    const weakList = i.evaluation_summary?.weakAreas || i.evaluation_summary?.weak_areas;
    if (Array.isArray(weakList)) {
      recentWeakAreas.push(...weakList);
    }
    if (Array.isArray(i.evaluation_summary?.strengths)) {
      recentStrengths.push(...i.evaluation_summary.strengths);
    }
  });

  const scoreHistory = completed
    .slice(0, 8)
    .reverse()
    .map((i) => ({
      id: i.id,
      date: new Date(i.completed_at || i.created_at).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
      }),
      score: i.overall_score,
      role: i.role_title,
      category: i.category
    }));

  return {
    totalInterviews,
    completedCount,
    averageScore,
    roleBreakdown,
    recentWeakAreas: [...new Set(recentWeakAreas)].slice(0, 5),
    recentStrengths: [...new Set(recentStrengths)].slice(0, 5),
    scoreHistory
  };
}
