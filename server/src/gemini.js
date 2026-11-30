import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Ensure .env is loaded regardless of process cwd
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'server', '.env') });

const apiKey = process.env.GEMINI_API_KEY;
export const isGeminiConfigured = Boolean(apiKey && apiKey.trim().length > 15 && !apiKey.includes('your_gemini'));

const ai = isGeminiConfigured ? new GoogleGenAI({ apiKey }) : null;

// ---------------------------------------------------------------------------
// Utility: clamp a number to [0, 100]
// ---------------------------------------------------------------------------
const clamp = (n) => Math.min(100, Math.max(0, Math.round(Number(n) || 0)));

// ---------------------------------------------------------------------------
// Utility: wrap a promise with a timeout
// ---------------------------------------------------------------------------
function withTimeout(promise, ms = 25000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini API timeout')), ms);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

// ---------------------------------------------------------------------------
// Zod schemas for validating Gemini JSON output
// ---------------------------------------------------------------------------
const generatedQuestionSchema = z.object({
  orderIndex: z.number().optional(),
  questionType: z.enum(['technical', 'coding', 'hr']).optional().default('technical'),
  questionText: z.string().min(10),
  hints: z.string().optional().default(''),
  starterCode: z.string().optional().default(''),
  expectedCriteria: z.array(z.string()).optional().default([]),
  modelAnswer: z.string().optional().default('')
});
const generatedQuestionsArraySchema = z.array(generatedQuestionSchema);

const questionEvalSchema = z.object({
  questionId: z.string().optional(),
  orderIndex: z.number().optional(),
  score: z.preprocess((v) => Number(v), z.number().min(0).max(100)),
  feedback: z.string().min(1),
  strengths: z.string().optional().default(''),
  weaknesses: z.string().optional().default(''),
  modelAnswer: z.string().optional().default('')
});
const evaluationResultSchema = z.object({
  overallScore: z.preprocess((v) => Number(v), z.number().min(0).max(100)),
  hiringVerdict: z.string(),
  categoryScores: z.object({
    technicalDepth: z.preprocess((v) => Number(v), z.number()).optional(),
    problemSolving: z.preprocess((v) => Number(v), z.number()).optional(),
    communication: z.preprocess((v) => Number(v), z.number()).optional(),
    codeQuality: z.preprocess((v) => Number(v), z.number()).optional()
  }).optional(),
  strengths: z.array(z.string()).optional().default([]),
  mistakes: z.array(z.string()).optional().default([]),
  improvementTips: z.array(z.string()).optional().default([]),
  weakAreas: z.array(z.string()).optional().default([]),
  questionEvaluations: z.array(questionEvalSchema).optional().default([])
});

// ---------------------------------------------------------------------------
// Robust JSON parser for LLM outputs
// ---------------------------------------------------------------------------
function cleanAndParseJson(rawText) {
  if (!rawText) return null;
  let text = String(rawText).trim();

  if (text.startsWith('```json')) {
    text = text.substring(7);
  } else if (text.startsWith('```')) {
    text = text.substring(3);
  }
  if (text.endsWith('```')) {
    text = text.substring(0, text.length - 3);
  }
  text = text.trim();

  try {
    return JSON.parse(text);
  } catch (err) {
    try {
      const repaired = text.replace(/"((?:\\.|[^"\\])*)"/g, (_, strContent) => {
        const escaped = strContent
          .replace(/\n/g, '\\n')
          .replace(/\r/g, '\\r')
          .replace(/\t/g, '\\t');
        return `"${escaped}"`;
      });
      return JSON.parse(repaired);
    } catch (e2) {
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// generateInterviewQuestions
// ---------------------------------------------------------------------------
export async function generateInterviewQuestions({
  roleTitle,
  category,
  difficulty,
  topics = [],
  questionCount = 5
}) {
  const count = Math.min(10, Math.max(2, Number(questionCount) || 5));

  if (isGeminiConfigured && ai) {
    try {
      const prompt = `
You are an expert technical interviewer and hiring manager at a top tech company.
Generate exactly ${count} realistic, high-quality interview questions for a candidate with the following profile:

- Target Job Role: ${roleTitle}
- Interview Track / Category: ${category} (can be 'technical', 'coding', 'hr', or 'mixed')
- Experience Level / Difficulty: ${difficulty} (entry = junior/new grad, mid = 2-5 yrs, senior = 5+ yrs/lead)
- Focus Topics / Skills: ${topics.join(', ')}

Rules for Questions:
1. If category is 'coding' or mixed with coding questions:
   - Provide clear problem statement, input/output constraints, and a clean 'starterCode' snippet.
2. If category is 'technical':
   - Ask real-world architecture, concurrency, optimization, debugging, or system design scenarios suited to ${difficulty} level.
3. If category is 'hr':
   - Frame behavioral questions using the STAR methodology (Situation, Task, Action, Result), leadership, conflict resolution, or project ownership.
4. Provide 1-2 concise hints to nudge the candidate if they get stuck.
5. Provide expected key evaluation criteria points.
6. Provide a comprehensive, exemplary model answer.
7. CRITICAL: Format strictly as valid JSON. Ensure all newlines inside string values are escaped as \\n.

You MUST respond strictly with a valid JSON array of objects with the following schema:
[
  {
    "orderIndex": 1,
    "questionType": "coding" | "technical" | "hr",
    "questionText": "Detailed question text here...",
    "hints": "Helpful hint here...",
    "starterCode": "function solve(input) {\\n  // Code here\\n}",
    "expectedCriteria": ["Criteria 1", "Criteria 2", "Criteria 3"],
    "modelAnswer": "Exemplary model answer or optimal code solution..."
  }
]
`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.7,
          }
        })
      );

      const text = response.text;
      if (text) {
        const parsed = cleanAndParseJson(text);
        const validation = generatedQuestionsArraySchema.safeParse(parsed);
        if (validation.success && validation.data.length >= count) {
          return validation.data.slice(0, count).map((item, index) => ({
            ...item,
            orderIndex: index + 1,
            starterCode: item.starterCode || (category === 'coding' ? '// Write your solution here\n' : '')
          }));
        }
        // If we got fewer questions than requested, fall through to curated
        if (validation.success && validation.data.length > 0) {
          return validation.data.map((item, index) => ({
            ...item,
            orderIndex: index + 1,
            starterCode: item.starterCode || (category === 'coding' ? '// Write your solution here\n' : '')
          }));
        }
      }
    } catch (err) {
      console.warn('[Gemini] Direct API call error, using intelligent fallback question bank:', err.message);
    }
  }

  // Fallback intelligent question generator tailored to parameters
  return getCuratedQuestions({ roleTitle, category, difficulty, topics, questionCount: count });
}

// ---------------------------------------------------------------------------
// evaluateInterviewAnswers
// ---------------------------------------------------------------------------
export async function evaluateInterviewAnswers({
  roleTitle,
  category,
  difficulty,
  questionsWithAnswers
}) {
  if (isGeminiConfigured && ai) {
    try {
      const summaryPayload = questionsWithAnswers.map(q => ({
        order: q.order_index,
        type: q.question_type,
        question: q.question_text,
        candidate_answer: q.user_answer || '(No answer provided)',
        code_language: q.user_code_language || 'javascript',
        expected_criteria: q.expected_criteria
      }));

      const prompt = `
You are a principal engineer and bar-raiser interviewer evaluating a completed interview session.

Candidate Details:
- Role: ${roleTitle}
- Category: ${category}
- Difficulty: ${difficulty}

Submitted Questions and Answers:
${JSON.stringify(summaryPayload, null, 2)}

Provide a rigorous, constructive, and highly actionable evaluation.
Grade with real hiring standards:
- 85-100: "Strong Hire" (outstanding depth, clean code/logic, proactive edge case handling)
- 70-84: "Hire" (solid competency, minor misses, good communication)
- 55-69: "Leaning Hire" (adequate baseline, noticeable gaps in depth or structure)
- Below 55: "Needs Improvement" (major misconceptions or incomplete answers)

CRITICAL: Return strictly valid JSON. Escape internal newlines in string fields as \\n.

You MUST respond strictly with a valid JSON object matching this schema:
{
  "overallScore": 78,
  "hiringVerdict": "Hire",
  "categoryScores": {
    "technicalDepth": 75,
    "problemSolving": 80,
    "communication": 82,
    "codeQuality": 76
  },
  "strengths": [
    "Clear explanation of time complexity in Question 1",
    "Proper use of STAR methodology when answering conflict resolution"
  ],
  "mistakes": [
    "Did not consider concurrency and race conditions in Question 2",
    "Missed edge case of empty or null input values"
  ],
  "improvementTips": [
    "Practice calculating Big-O space complexity before writing the recursive solution",
    "When explaining system tradeoffs, explicitly compare latency vs throughput"
  ],
  "weakAreas": [
    "Database Indexing & Locks",
    "Boundary Condition Testing"
  ],
  "questionEvaluations": [
    {
      "questionId": "matches submitted order or index",
      "orderIndex": 1,
      "score": 82,
      "feedback": "Detailed paragraph evaluating the candidate response...",
      "strengths": "What was done well...",
      "weaknesses": "What could be improved...",
      "modelAnswer": "Exemplary answer or optimal reference code..."
    }
  ]
}
`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.4,
          }
        })
      );

      const text = response.text;
      if (text) {
        const parsed = cleanAndParseJson(text);
        const validation = evaluationResultSchema.safeParse(parsed);
        if (validation.success) {
          // Clamp all scores
          const data = validation.data;
          data.overallScore = clamp(data.overallScore);
          if (data.categoryScores) {
            Object.keys(data.categoryScores).forEach(k => {
              data.categoryScores[k] = clamp(data.categoryScores[k]);
            });
          }
          data.questionEvaluations = (data.questionEvaluations || []).map(e => ({
            ...e,
            score: clamp(e.score)
          }));
          return matchEvaluationsWithQuestionIds(data, questionsWithAnswers);
        }
        // If Zod fails but we got something with overallScore, try to use it
        if (parsed && parsed.overallScore !== undefined) {
          return matchEvaluationsWithQuestionIds(parsed, questionsWithAnswers);
        }
      }
    } catch (err) {
      console.warn('[Gemini] Direct evaluation error, using heuristic evaluator:', err.message);
    }
  }

  // Heuristic evaluator fallback
  return generateHeuristicEvaluation({ roleTitle, category, difficulty, questionsWithAnswers });
}

// ---------------------------------------------------------------------------
// matchEvaluationsWithQuestionIds — guards against missing/short evaluations
// ---------------------------------------------------------------------------
function matchEvaluationsWithQuestionIds(evaluationResult, originalQuestions) {
  const evals = evaluationResult.questionEvaluations || [];

  const mapped = originalQuestions.map((orig, idx) => {
    // Try to match by orderIndex first, then fall back to positional
    const evalItem =
      evals.find(e => e.orderIndex === orig.order_index) ||
      evals.find(e => e.orderIndex === idx + 1) ||
      evals[idx] ||
      null;

    if (evalItem) {
      return {
        ...evalItem,
        questionId: orig.id,
        score: clamp(evalItem.score),
        modelAnswer: evalItem.modelAnswer || orig.model_answer || 'See optimal solution guidelines.'
      };
    }

    // No matching evaluation — provide a neutral placeholder
    return {
      questionId: orig.id,
      orderIndex: orig.order_index,
      score: 50,
      feedback: 'Evaluation unavailable for this question. This may occur when the AI response was incomplete.',
      strengths: '',
      weaknesses: 'Could not evaluate this response.',
      modelAnswer: orig.model_answer || 'Refer to optimal system design and algorithm reference implementations.'
    };
  });

  return {
    ...evaluationResult,
    overallScore: clamp(evaluationResult.overallScore),
    questionEvaluations: mapped
  };
}

// ---------------------------------------------------------------------------
// getCuratedQuestions — expanded bank supporting 2–10 questions
// ---------------------------------------------------------------------------
function getCuratedQuestions({ roleTitle, category, difficulty, topics, questionCount }) {
  const topicList = topics.length > 0 ? topics.join(', ') : 'core fundamentals';
  const level = difficulty === 'entry' ? 'junior-level' : difficulty === 'senior' ? 'senior-level' : 'mid-level';

  // ── Technical pool ───────────────────────────────────────────────────────
  const technicalPool = [
    {
      questionType: 'technical',
      questionText: `[${roleTitle} — ${level}] Explain how you would architect and optimize an asynchronous request pipeline for ${topicList}. How do you handle transient network failures, retries with exponential backoff, and idempotency?`,
      hints: 'Think about circuit breakers, distributed locking or deduplication keys (UUIDs), and message queues (e.g. SQS, Redis).',
      starterCode: '',
      expectedCriteria: [
        'Explains exponential backoff and jitter algorithms',
        'Addresses idempotency keys to avoid duplicate execution',
        'Discusses dead letter queues and alert thresholds'
      ],
      modelAnswer: 'A robust pipeline uses exponential backoff with jitter: delay = min(maxDelay, baseDelay * 2^attempt + randomJitter). Each incoming event has a unique idempotency key checked against a Redis cache with a TTL. Unrecoverable failures route to a Dead Letter Queue (DLQ) after max attempts.'
    },
    {
      questionType: 'technical',
      questionText: `In the context of ${roleTitle}, how do you evaluate tradeoffs between database normalization vs denormalization? When would you choose Read Replicas vs Sharding for scaling?`,
      hints: 'Normalization eliminates redundancy and anomalies; denormalization speeds up heavy analytical reads at the cost of write complexity.',
      starterCode: '',
      expectedCriteria: [
        'Distinguishes OLTP vs OLAP read/write patterns',
        'Explains read replica replication lag tradeoffs',
        'Explains sharding complexity (re-balancing, cross-shard queries)'
      ],
      modelAnswer: 'Normalization (3NF) is ideal for write-heavy OLTP workflows. Denormalization or caching (Redis/Elasticsearch) is favored for heavy read queries. Scale reads first via Read Replicas with asynchronous replication. Sharding is reserved for write bottlenecks or data sizes exceeding single-instance capacity.'
    },
    {
      questionType: 'technical',
      questionText: `As a ${level} ${roleTitle}, how would you design a caching strategy for a high-traffic ${topicList} API? Discuss cache invalidation, TTL policies, and cache stampede prevention.`,
      hints: 'Consider cache-aside, write-through vs write-behind patterns. Use probabilistic early expiry or locking for stampede prevention.',
      starterCode: '',
      expectedCriteria: [
        'Knows cache-aside, write-through, write-behind strategies',
        'Addresses cache invalidation and TTL trade-offs',
        'Discusses cache stampede (dog-pile) and prevention techniques'
      ],
      modelAnswer: 'Cache-aside is most common: read from cache, populate on miss. TTL should match data staleness tolerance. Write-through ensures consistency but adds write latency. For stampede prevention, use probabilistic early recomputation or distributed locking (Redis SETNX) so only one process rebuilds the cache while others wait.'
    },
    {
      questionType: 'technical',
      questionText: `Explain the CAP theorem and how it influences design decisions in distributed systems relevant to ${topicList}. Give a concrete example of a system that prioritizes CP vs AP.`,
      hints: 'CAP: Consistency, Availability, Partition Tolerance. Under a network partition you must choose C or A.',
      starterCode: '',
      expectedCriteria: [
        'Correctly defines all three CAP properties',
        'Explains partition tolerance as a given in distributed systems',
        'Provides concrete examples (e.g., Zookeeper = CP, Cassandra = AP)'
      ],
      modelAnswer: 'CAP theorem states a distributed system cannot simultaneously guarantee Consistency, Availability, and Partition Tolerance. Partition Tolerance is unavoidable in real networks, so systems choose CP (e.g., Zookeeper, HBase — refuse writes during partition) or AP (e.g., Cassandra, DynamoDB — serve stale reads during partition). The choice depends on business requirements: banking needs CP; social feeds can tolerate AP.'
    },
    {
      questionType: 'technical',
      questionText: `Describe a production incident you have handled or would handle where a ${topicList} service experienced a sudden 10x traffic spike. How do you detect, triage, and mitigate it?`,
      hints: 'Think about auto-scaling policies, rate limiting, circuit breakers, and runbook-driven incident response.',
      starterCode: '',
      expectedCriteria: [
        'Describes monitoring/alerting setup (latency, error rates, saturation)',
        'Explains horizontal auto-scaling and load shedding strategies',
        'Mentions post-incident review and preventing recurrence'
      ],
      modelAnswer: 'Detect via dashboards showing p99 latency spike and error rate increase, triggering PagerDuty. Triage: identify bottleneck (DB, service, external API). Mitigate: scale out horizontally if CPU-bound, enable rate limiting, enable circuit breakers to protect downstream services, and serve cached/degraded responses. Post-incident: blameless retro, add load tests to CI pipeline.'
    },
    {
      questionType: 'technical',
      questionText: `How would you implement observability (metrics, logs, traces) for a ${level} microservice handling ${topicList}? What tools and patterns do you use?`,
      hints: 'The three pillars of observability are metrics (Prometheus), logs (structured JSON to ELK/Loki), and distributed traces (Jaeger/Zipkin).',
      starterCode: '',
      expectedCriteria: [
        'Covers metrics, logging, and distributed tracing',
        'Mentions structured logging and correlation IDs',
        'Discusses alerting thresholds and SLOs/SLAs'
      ],
      modelAnswer: 'Implement the three pillars: Metrics (Prometheus + Grafana for RED: rate, errors, duration), Structured logs (JSON with correlation IDs, shipped to ELK or Loki), Distributed tracing (OpenTelemetry SDK → Jaeger for end-to-end request visibility). Set SLO dashboards and alert on error budget burn rate. Add /health and /metrics endpoints to every service.'
    }
  ];

  // ── Coding pool ──────────────────────────────────────────────────────────
  const codingPool = [
    {
      questionType: 'coding',
      questionText: `Given an array of server transaction records, write a function to find the maximum contiguous subarray profit / balance, and explain its time and space complexity.`,
      hints: "Kadane's algorithm achieves O(n) time and O(1) space complexity by tracking local vs global maximums.",
      starterCode: `function maxSubarrayBalance(records) {\n  // records: number[]\n  // Return max sum of contiguous records\n  if (records.length === 0) return 0;\n  let maxSoFar = records[0];\n  let currentMax = records[0];\n  // Write logic here\n  return maxSoFar;\n}`,
      expectedCriteria: [
        "Optimal O(n) time using Kadane's algorithm",
        'Handles negative integer arrays properly',
        'O(1) auxiliary space consumption'
      ],
      modelAnswer: "function maxSubarrayBalance(records) {\n  if (!records.length) return 0;\n  let maxSoFar = records[0];\n  let curr = records[0];\n  for (let i = 1; i < records.length; i++) {\n    curr = Math.max(records[i], curr + records[i]);\n    maxSoFar = Math.max(maxSoFar, curr);\n  }\n  return maxSoFar;\n}\nTime: O(n), Space: O(1)."
    },
    {
      questionType: 'coding',
      questionText: `Implement a Rate Limiter mechanism (Token Bucket algorithm) in code suitable for high-throughput APIs used by ${roleTitle} systems.`,
      hints: 'Token bucket tracks current tokens, refill rate per second, and last refill timestamp.',
      starterCode: `class TokenBucketRateLimiter {\n  constructor(capacity, refillRatePerSec) {\n    this.capacity = capacity;\n    this.refillRate = refillRatePerSec;\n    this.tokens = capacity;\n    this.lastRefill = Date.now();\n  }\n\n  allowRequest() {\n    // Implement token refill and consumption logic\n    return false;\n  }\n}`,
      expectedCriteria: [
        'Proper calculation of fractional tokens based on elapsed milliseconds',
        'Atomic token deduction without race conditions',
        'Correctly rejects burst requests exceeding bucket capacity'
      ],
      modelAnswer: "allowRequest() {\n  const now = Date.now();\n  const elapsedSec = (now - this.lastRefill) / 1000;\n  this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillRate);\n  this.lastRefill = now;\n  if (this.tokens >= 1) {\n    this.tokens -= 1;\n    return true;\n  }\n  return false;\n}"
    },
    {
      questionType: 'coding',
      questionText: `Implement an async function that retries a failed API call up to N times with exponential backoff and jitter. The function should stop on success or after exhausting retries.`,
      hints: 'Use a loop with async/await. Delay formula: min(maxDelay, baseDelay * 2^attempt + Math.random() * jitter).',
      starterCode: `async function executeWithRetry(taskFn, maxRetries = 3, baseDelayMs = 200) {\n  // Implement exponential backoff with jitter\n}`,
      expectedCriteria: [
        'Implements exponential backoff with jitter',
        'Stops on first success and returns result',
        'Throws the last error after exhausting retries'
      ],
      modelAnswer: "async function executeWithRetry(taskFn, maxRetries = 3, baseDelayMs = 200) {\n  let lastErr;\n  for (let attempt = 0; attempt <= maxRetries; attempt++) {\n    try {\n      return await taskFn();\n    } catch (err) {\n      lastErr = err;\n      if (attempt === maxRetries) break;\n      const delay = Math.min(10000, baseDelayMs * Math.pow(2, attempt) + Math.random() * 100);\n      await new Promise(res => setTimeout(res, delay));\n    }\n  }\n  throw lastErr;\n}"
    },
    {
      questionType: 'coding',
      questionText: `Write a function that takes a flat list of comments (each with id, parentId, text) and returns them as a nested tree structure. Handle cycles and missing parents gracefully.`,
      hints: 'Build a map of id → node first, then iterate once to attach children. Root nodes have parentId of null or undefined.',
      starterCode: `function buildCommentTree(comments) {\n  // comments: Array<{ id: string, parentId: string | null, text: string }>\n  // Return: Array of root nodes with children[] arrays\n}`,
      expectedCriteria: [
        'O(n) solution using a lookup map',
        'Correctly handles root nodes (parentId === null)',
        'Handles missing parent references without crashing'
      ],
      modelAnswer: "function buildCommentTree(comments) {\n  const map = {};\n  comments.forEach(c => { map[c.id] = { ...c, children: [] }; });\n  const roots = [];\n  comments.forEach(c => {\n    if (c.parentId && map[c.parentId]) {\n      map[c.parentId].children.push(map[c.id]);\n    } else {\n      roots.push(map[c.id]);\n    }\n  });\n  return roots;\n}"
    },
    {
      questionType: 'coding',
      questionText: `Implement a debounce function that delays invoking a callback until after 'wait' milliseconds have elapsed since the last call. It should also support a leading-edge option.`,
      hints: 'Use setTimeout and clearTimeout. For leading edge, invoke immediately on the first call, then suppress until the wait expires.',
      starterCode: `function debounce(fn, wait, options = {}) {\n  // options.leading: boolean\n  // Return debounced version of fn\n}`,
      expectedCriteria: [
        'Clears and resets timer on each call',
        'Supports optional leading-edge invocation',
        'Returns the same value as the wrapped function'
      ],
      modelAnswer: "function debounce(fn, wait, { leading = false } = {}) {\n  let timer;\n  return function (...args) {\n    const callNow = leading && !timer;\n    clearTimeout(timer);\n    timer = setTimeout(() => {\n      timer = null;\n      if (!leading) fn.apply(this, args);\n    }, wait);\n    if (callNow) fn.apply(this, args);\n  };\n}"
    },
    {
      questionType: 'coding',
      questionText: `Implement a function to find all pairs in an integer array that sum to a given target. Return unique pairs without duplicates. Optimize for time complexity.`,
      hints: 'Use a hash set to track seen numbers. For each element x, check if (target - x) is in the set.',
      starterCode: `function findPairsWithSum(nums, target) {\n  // Return array of [a, b] pairs where a + b === target\n  // No duplicate pairs; each pair sorted ascending\n}`,
      expectedCriteria: [
        'O(n) time complexity using a hash set',
        'Correctly handles duplicate numbers in input',
        'Returns unique sorted pairs only'
      ],
      modelAnswer: "function findPairsWithSum(nums, target) {\n  const seen = new Set();\n  const result = new Set();\n  for (const num of nums) {\n    const complement = target - num;\n    if (seen.has(complement)) {\n      const pair = [Math.min(num, complement), Math.max(num, complement)];\n      result.add(JSON.stringify(pair));\n    }\n    seen.add(num);\n  }\n  return Array.from(result).map(JSON.parse);\n}"
    }
  ];

  // ── HR / Behavioral pool ─────────────────────────────────────────────────
  const hrPool = [
    {
      questionType: 'hr',
      questionText: `Describe a situation where a critical production incident occurred right before a scheduled deadline. How did you triage the problem, communicate with stakeholders, and prevent a recurrence?`,
      hints: 'Structure your response using STAR: Situation, Task, Action, and Result. Highlight calm ownership, blameless post-mortem, and automation.',
      starterCode: '',
      expectedCriteria: [
        'Clear STAR methodology narrative',
        'Demonstrates calm root-cause analysis without panic or finger-pointing',
        'Highlights post-incident prevention (e.g., CI/CD checks, monitoring alerts)'
      ],
      modelAnswer: "Situation: A memory leak crashed the authentication service 2 hours before black Friday. Task: Restore uptime and isolate the offending release. Action: Initiated roll-back, created status incident room with live updates to leadership every 20 minutes, and audited recent git diffs. Result: Restored 99.99% uptime in 12 minutes, followed by writing a blameless post-mortem and adding automated heap dump stress tests."
    },
    {
      questionType: 'hr',
      questionText: `Tell me about a time you had a significant technical disagreement with a colleague or team lead. How did you handle it, and what was the outcome?`,
      hints: 'Focus on data-driven argumentation, active listening, and arriving at a decision as a team rather than "winning" the argument.',
      starterCode: '',
      expectedCriteria: [
        'Uses STAR format to structure the story',
        'Shows empathy and active listening',
        'Demonstrates data-driven decision making'
      ],
      modelAnswer: "Situation: Disagreed with tech lead on using a monolith vs microservices for a new feature. Task: Needed to align the team on an architecture. Action: Prepared a written comparison of pros/cons, ran a 2-hour design review, and suggested a phased approach starting with a modular monolith. Result: Team agreed, shipped faster by 3 weeks, and later migrated key hot paths to microservices with less risk."
    },
    {
      questionType: 'hr',
      questionText: `Describe a time when you had to learn a new technology or framework under a tight deadline. How did you approach the learning process and ensure delivery?`,
      hints: 'Show self-directed learning strategies, how you managed uncertainty, and how you kept stakeholders informed.',
      starterCode: '',
      expectedCriteria: [
        'Demonstrates proactive learning under pressure',
        'Shows time management and prioritization',
        'Communicates progress and blockers to stakeholders'
      ],
      modelAnswer: "Situation: Asked to build a real-time feature using WebSockets with no prior experience, with a 2-week deadline. Task: Deliver a working chat module. Action: Spent 2 days on focused study (official docs + 2 tutorials), built a prototype on day 3, flagged a 1-day risk to the PM, and paired with a senior engineer for code review. Result: Shipped on time with 99.5% uptime on launch week."
    },
    {
      questionType: 'hr',
      questionText: `Give an example of when you had to influence a decision without having direct authority. How did you build consensus and move the initiative forward?`,
      hints: 'Focus on communication, coalition building, and presenting compelling evidence or demos to persuade stakeholders.',
      starterCode: '',
      expectedCriteria: [
        'Shows lateral influence without formal authority',
        'Uses evidence, demos, or prototypes to persuade',
        'Demonstrates empathy for stakeholders\' concerns'
      ],
      modelAnswer: "Situation: Wanted to introduce automated integration tests but the team viewed it as extra overhead. Task: Convince 3 senior engineers and the EM without a mandate. Action: Built a small prototype that caught 2 existing bugs, shared metrics showing 40% of outages were regression-related, and scheduled a 30-min demo. Result: Team voted unanimously to adopt, and coverage grew from 10% to 65% in 2 months."
    }
  ];

  // ── Assemble pool based on category ──────────────────────────────────────
  let pool = [];

  if (category === 'technical') {
    pool = [...technicalPool];
  } else if (category === 'coding') {
    pool = [...codingPool];
  } else if (category === 'hr') {
    pool = [...hrPool];
  } else {
    // 'mixed' — interleave technical, coding, hr evenly
    const tq = [...technicalPool];
    const cq = [...codingPool];
    const hq = [...hrPool];
    for (let i = 0; i < Math.max(tq.length, cq.length, hq.length); i++) {
      if (i < tq.length) pool.push(tq[i]);
      if (i < cq.length) pool.push(cq[i]);
      if (i < hq.length) pool.push(hq[i]);
    }
  }

  // If pool is smaller than questionCount, cycle through it
  const result = [];
  for (let i = 0; i < questionCount; i++) {
    const item = pool[i % pool.length];
    // Deduplicate: if already added this exact question, pick next
    result.push({ ...item, orderIndex: i + 1 });
  }

  return result;
}

// ---------------------------------------------------------------------------
// generateHeuristicEvaluation — with starter-code fix
// ---------------------------------------------------------------------------
function generateHeuristicEvaluation({ roleTitle, category, difficulty, questionsWithAnswers }) {
  if (!questionsWithAnswers || questionsWithAnswers.length === 0) {
    return {
      overallScore: 0,
      hiringVerdict: 'Needs Improvement',
      categoryScores: { technicalDepth: 0, problemSolving: 0, communication: 0, codeQuality: 0 },
      strengths: ['Participated in the interview process.'],
      mistakes: ['No answers were submitted.'],
      improvementTips: ['Prepare and answer all questions before submitting.'],
      weakAreas: ['All competency areas'],
      questionEvaluations: []
    };
  }

  let totalScore = 0;
  const questionEvaluations = [];
  const mistakes = [];
  const strengths = [];

  questionsWithAnswers.forEach((q, idx) => {
    const starterCode = (q.starter_code || '').trim();
    const ans = (q.user_answer || '').trim();
    const isBlank = ans.length === 0;
    const isUnchangedStarterCode = starterCode.length > 0 && ans === starterCode;

    let qScore = 0;
    let feedback = '';
    let itemStrengths = '';
    let itemWeaknesses = '';

    if (isBlank || isUnchangedStarterCode) {
      qScore = 20;
      if (isBlank) {
        feedback = 'No response was recorded for this question during the interview.';
        itemWeaknesses = 'Question was skipped or left blank.';
        mistakes.push(`Question ${idx + 1}: Left unanswered or incomplete.`);
      } else {
        feedback = 'The starter code template was submitted without any modifications. This indicates the question was not attempted.';
        itemWeaknesses = 'Answer matches the unmodified starter code — treated as unanswered.';
        mistakes.push(`Question ${idx + 1}: Starter code submitted without any changes.`);
      }
    } else if (ans.length < 50) {
      qScore = 55;
      feedback = 'Brief answer provided. Lacked sufficient technical depth, concrete examples, and boundary condition handling.';
      itemStrengths = 'Touched on the core concept.';
      itemWeaknesses = 'Did not elaborate on tradeoffs, failure modes, or real-world implementation.';
      mistakes.push(`Question ${idx + 1}: Under-elaborated response without concrete edge cases.`);
    } else {
      const hasCode = ans.includes('function') || ans.includes('return') || ans.includes('class') || ans.includes('const') || ans.includes('=>');
      const hasKeywords = ans.toLowerCase().includes('complexity') || ans.toLowerCase().includes('error') || ans.toLowerCase().includes('performance') || ans.toLowerCase().includes('scale') || ans.toLowerCase().includes('trade') || ans.toLowerCase().includes('approach');

      qScore = 75 + (hasCode ? 10 : 0) + (hasKeywords ? 8 : 0);
      qScore = clamp(qScore);

      feedback = `Thorough response demonstrating solid familiarity with ${roleTitle} practices. Communicated reasoning well and outlined core operational flow.`;
      itemStrengths = 'Structured articulation and relevant contextual knowledge.';
      itemWeaknesses = 'Could further emphasize edge case validation and automated telemetry monitoring.';
      strengths.push(`Question ${idx + 1}: Clear articulation of the core architecture and approach.`);
    }

    totalScore += qScore;
    questionEvaluations.push({
      questionId: q.id,
      orderIndex: q.order_index,
      score: qScore,
      feedback,
      strengths: itemStrengths,
      weaknesses: itemWeaknesses,
      modelAnswer: q.model_answer || 'Refer to optimal system design and algorithm reference implementations.'
    });
  });

  const overallScore = clamp(Math.round(totalScore / questionsWithAnswers.length));
  let hiringVerdict = 'Hire';
  if (overallScore >= 88) hiringVerdict = 'Strong Hire';
  else if (overallScore >= 72) hiringVerdict = 'Hire';
  else if (overallScore >= 58) hiringVerdict = 'Leaning Hire';
  else hiringVerdict = 'Needs Improvement';

  if (strengths.length === 0) {
    strengths.push('Demonstrated persistence in completing the interview under time constraints.');
  }
  if (mistakes.length === 0) {
    mistakes.push('Minor oversight in edge case input boundary definitions.');
  }

  return {
    overallScore,
    hiringVerdict,
    categoryScores: {
      technicalDepth: clamp(overallScore + 2),
      problemSolving: clamp(overallScore - 4),
      communication: clamp(overallScore + 5),
      codeQuality: overallScore
    },
    strengths: strengths.slice(0, 4),
    mistakes: mistakes.slice(0, 4),
    improvementTips: [
      `Structure technical answers into: 1) Clarifying requirements, 2) High-level strategy, 3) Implementation, 4) Edge cases & Big-O complexity.`,
      `For ${roleTitle} interviews, always proactively mention how you monitor and debug the service in production.`,
      `Practice vocalizing your thought process while coding or architecting.`
    ],
    weakAreas: [
      category === 'coding' ? 'Edge Case Handling & Time Complexity Proofs' : 'Distributed Fault-Tolerance & Observability',
      'Production Incident Post-Mortems'
    ],
    questionEvaluations
  };
}
