import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    orderIndex: {
      type: Number,
      required: true
    },
    questionType: {
      type: String,
      enum: ['technical', 'coding', 'hr'],
      required: true
    },
    questionText: {
      type: String,
      required: true
    },
    hints: {
      type: String,
      default: ''
    },
    expectedCriteria: {
      type: [String],
      default: []
    },
    starterCode: {
      type: String,
      default: ''
    },
    userAnswer: {
      type: String,
      default: ''
    },
    userCodeLanguage: {
      type: String,
      default: ''
    },
    score: {
      type: Number,
      default: null
    },
    feedback: {
      type: String,
      default: null
    },
    strengths: {
      type: String,
      default: null
    },
    weaknesses: {
      type: String,
      default: null
    },
    modelAnswer: {
      type: String,
      default: ''
    },
    evaluatedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

const interviewSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    roleTitle: {
      type: String,
      required: true,
      trim: true
    },
    category: {
      type: String,
      enum: ['technical', 'coding', 'hr', 'mixed'],
      required: true
    },
    difficulty: {
      type: String,
      enum: ['entry', 'mid', 'senior'],
      required: true
    },
    topics: {
      type: [String],
      default: []
    },
    questionCount: {
      type: Number,
      required: true,
      default: 5
    },
    durationMinutes: {
      type: Number,
      required: true,
      default: 30
    },
    timeSpentSeconds: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['in_progress', 'completed', 'abandoned'],
      default: 'in_progress'
    },
    overallScore: {
      type: Number,
      default: null
    },
    hiringVerdict: {
      type: String,
      default: null
    },
    evaluationSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    questions: {
      type: [questionSchema],
      default: []
    },
    completedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

interviewSchema.index({ userId: 1, createdAt: -1 });

export function serializeQuestion(q, interviewId) {
  const obj = typeof q.toObject === 'function' ? q.toObject() : q;
  return {
    id: obj._id.toString(),
    interview_id: interviewId.toString(),
    order_index: obj.orderIndex,
    question_type: obj.questionType,
    question_text: obj.questionText,
    hints: obj.hints || '',
    expected_criteria: Array.isArray(obj.expectedCriteria) ? obj.expectedCriteria : [],
    starter_code: obj.starterCode || '',
    user_answer: obj.userAnswer || '',
    user_code_language: obj.userCodeLanguage || '',
    score: obj.score ?? null,
    feedback: obj.feedback ?? null,
    strengths: obj.strengths ?? null,
    weaknesses: obj.weaknesses ?? null,
    model_answer: obj.modelAnswer || '',
    evaluated_at: obj.evaluatedAt || null,
    created_at: obj.createdAt || null
  };
}

interviewSchema.methods.toApiObject = function ({ includeQuestions = true } = {}) {
  const id = this._id.toString();
  const base = {
    id,
    user_id: this.userId.toString(),
    role_title: this.roleTitle,
    category: this.category,
    difficulty: this.difficulty,
    topics: Array.isArray(this.topics) ? this.topics : [],
    question_count: this.questionCount,
    duration_minutes: this.durationMinutes,
    time_spent_seconds: this.timeSpentSeconds ?? 0,
    status: this.status,
    overall_score: this.overallScore ?? null,
    hiring_verdict: this.hiringVerdict ?? null,
    evaluation_summary: this.evaluationSummary || {},
    created_at: this.createdAt,
    completed_at: this.completedAt ?? null
  };

  if (includeQuestions && Array.isArray(this.questions)) {
    base.questions = [...this.questions]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((q) => serializeQuestion(q, id));
  }

  return base;
};

interviewSchema.set('toJSON', {
  transform: (doc) => doc.toApiObject({ includeQuestions: true })
});

const Interview = mongoose.model('Interview', interviewSchema);

export default Interview;
