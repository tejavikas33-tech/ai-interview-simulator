import express from 'express';
import {
  setupInterviewSchema,
  submitAnswerSchema,
  updateInterviewSchema,
  evaluateInterviewSchema
} from '../schemas.js';
import {
  createInterview,
  getOwnedInterview,
  updateInterviewById,
  deleteInterviewById,
  updateQuestionAnswer,
  saveInterviewEvaluation,
  getUserInterviews,
  getUserAnalytics
} from '../db.js';
import {
  generateInterviewQuestions,
  evaluateInterviewAnswers
} from '../gemini.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// Apply auth middleware to all interview routes
router.use(requireAuth);

async function handleListInterviews(req, res) {
  try {
    const list = await getUserInterviews(req.user.id);
    return res.json({ interviews: list });
  } catch (err) {
    console.error('Fetch interviews error:', err);
    return res.status(500).json({ error: 'Failed to retrieve interview history' });
  }
}

async function handleCreateInterview(req, res) {
  try {
    const validated = setupInterviewSchema.safeParse(req.body);
    if (!validated.success) {
      return res.status(400).json({
        error: 'Invalid interview setup parameters',
        details: validated.error.errors.map(e => e.message)
      });
    }

    const {
      roleTitle,
      category,
      difficulty,
      topics,
      questionCount,
      durationMinutes
    } = validated.data;

    // Generate questions using Gemini AI
    const rawQuestions = await generateInterviewQuestions({
      roleTitle,
      category,
      difficulty,
      topics,
      questionCount
    });

    // Create interview record in database
    const createdInterview = await createInterview({
      userId: req.user.id,
      roleTitle,
      category,
      difficulty,
      topics,
      questionCount: rawQuestions.length,
      durationMinutes,
      questions: rawQuestions
    });

    return res.status(201).json({
      message: 'Interview session generated successfully',
      interview: createdInterview
    });
  } catch (err) {
    console.error('Interview setup error:', err);
    return res.status(500).json({ error: 'Failed to generate interview session' });
  }
}

async function handleUpdateInterview(req, res) {
  try {
    const validated = updateInterviewSchema.safeParse(req.body);
    if (!validated.success) {
      return res.status(400).json({
        error: 'Invalid interview update payload',
        details: validated.error.errors.map(e => e.message)
      });
    }

    const { errorStatus, error, interview } = await updateInterviewById(
      req.params.id,
      req.user.id,
      validated.data
    );

    if (errorStatus) {
      return res.status(errorStatus).json({ error });
    }

    return res.json({
      message: 'Interview updated successfully',
      interview
    });
  } catch (err) {
    console.error('Update interview error:', err);
    return res.status(500).json({ error: 'Failed to update interview' });
  }
}

// GET /api/interviews & GET /api/interviews/history
router.get('/', handleListInterviews);
router.get('/history', handleListInterviews);

// GET /api/interviews/analytics
router.get('/analytics', async (req, res) => {
  try {
    const stats = await getUserAnalytics(req.user.id);
    return res.json({ analytics: stats });
  } catch (err) {
    console.error('Fetch analytics error:', err);
    return res.status(500).json({ error: 'Failed to retrieve analytics' });
  }
});

// POST /api/interviews & POST /api/interviews/setup
router.post('/', handleCreateInterview);
router.post('/setup', handleCreateInterview);

// GET /api/interviews/:id
router.get('/:id', async (req, res) => {
  try {
    const { errorStatus, error, interview } = await getOwnedInterview(req.params.id, req.user.id);
    if (errorStatus) {
      return res.status(errorStatus).json({ error });
    }

    return res.json({ interview });
  } catch (err) {
    console.error('Get interview error:', err);
    return res.status(500).json({ error: 'Failed to retrieve interview details' });
  }
});

// PUT & PATCH /api/interviews/:id
router.put('/:id', handleUpdateInterview);
router.patch('/:id', handleUpdateInterview);

// DELETE /api/interviews/:id
router.delete('/:id', async (req, res) => {
  try {
    const { errorStatus, error, deletedId } = await deleteInterviewById(req.params.id, req.user.id);
    if (errorStatus) {
      return res.status(errorStatus).json({ error });
    }

    return res.json({
      message: 'Interview session deleted successfully',
      deletedId
    });
  } catch (err) {
    console.error('Delete interview error:', err);
    return res.status(500).json({ error: 'Failed to delete interview' });
  }
});

// PUT /api/interviews/:id/answer
router.put('/:id/answer', async (req, res) => {
  try {
    const { id: interviewId } = req.params;
    const validated = submitAnswerSchema.safeParse(req.body);
    if (!validated.success) {
      return res.status(400).json({
        error: 'Invalid answer data',
        details: validated.error.errors.map(e => e.message)
      });
    }

    const { questionId, answer, codeLanguage } = validated.data;

    // Verify ownership of interview
    const { errorStatus, error } = await getOwnedInterview(interviewId, req.user.id);
    if (errorStatus) {
      return res.status(errorStatus).json({ error });
    }

    const updated = await updateQuestionAnswer({
      questionId,
      interviewId,
      userId: req.user.id,
      answer,
      codeLanguage
    });

    if (!updated) {
      return res.status(404).json({ error: 'Question not found in this interview session' });
    }

    return res.json({
      message: 'Answer saved successfully',
      question: updated
    });
  } catch (err) {
    console.error('Answer submission error:', err);
    return res.status(500).json({ error: 'Failed to update answer' });
  }
});

// POST /api/interviews/:id/evaluate
router.post('/:id/evaluate', async (req, res) => {
  try {
    const { id: interviewId } = req.params;
    const validated = evaluateInterviewSchema.safeParse(req.body);
    const timeSpentSeconds = validated.success ? validated.data.timeSpentSeconds : 0;

    const { errorStatus, error, interview } = await getOwnedInterview(interviewId, req.user.id);
    if (errorStatus) {
      return res.status(errorStatus).json({ error });
    }

    if (interview.status === 'completed') {
      return res.status(409).json({
        error: 'Interview has already been evaluated',
        interview
      });
    }

    // Call Gemini AI to evaluate all answers
    const evaluation = await evaluateInterviewAnswers({
      roleTitle: interview.role_title,
      category: interview.category,
      difficulty: interview.difficulty,
      questionsWithAnswers: interview.questions
    });

    // Save evaluation to DB
    await saveInterviewEvaluation({
      interviewId,
      overallScore: evaluation.overallScore,
      hiringVerdict: evaluation.hiringVerdict,
      evaluationSummary: {
        categoryScores: evaluation.categoryScores,
        strengths: evaluation.strengths,
        mistakes: evaluation.mistakes,
        improvementTips: evaluation.improvementTips,
        weakAreas: evaluation.weakAreas
      },
      questionEvaluations: evaluation.questionEvaluations,
      timeSpentSeconds
    });

    // Return the completed interview with all evaluations
    const { interview: updatedInterview } = await getOwnedInterview(interviewId, req.user.id);

    return res.json({
      message: 'Interview evaluated successfully',
      interview: updatedInterview,
      evaluation
    });
  } catch (err) {
    console.error('Interview evaluation error:', err);
    return res.status(500).json({ error: 'Failed to evaluate interview' });
  }
});

export default router;
