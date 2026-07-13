// Talks to your real FastAPI backend (must be running on localhost:8000 —
// see the backend project's README for how to start it).
//
// This file only does two things:
//  1. Send HTTP requests (upload a PDF, ask a question)
//  2. Convert the backend's JSON shape into the shape App.tsx already
//     expects (Policy, Clause, Decision) so the rest of the UI code
//     doesn't need to change at all.

// Locally this falls back to localhost:8000. Once deployed, set VITE_API_BASE
// in your hosting platform's environment variables to your live backend URL
// (e.g. https://insureiq-backend.onrender.com) — no code change needed.
const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000'

// ---- Backend response shapes (what FastAPI actually sends back) ----

interface BackendClause {
  clause_number: string
  section_title: string
  page_number: number
  text: string
}

interface BackendPolicy {
  policy_id: string
  filename: string
  num_clauses: number
  clauses: BackendClause[]
  uploaded_at: string
  status: string
}

interface BackendDecision {
  decision: 'Covered' | 'Not Covered' | 'Not enough evidence'
  coverage: number
  confidence: number // 0–1
  reason: string
  clauses: string[] // clause numbers used, e.g. ["4.2"]
  source_clauses: BackendClause[]
}

// ---- Converters: backend shape -> the frontend's existing types ----
// (kept as `any` return types here on purpose so this file has zero
// dependency on App.tsx's internal type names — just plain objects that
// match the same fields.)

function toFrontendClause(c: BackendClause) {
  return {
    id: c.clause_number,
    number: c.clause_number,
    title: c.section_title,
    excerpt: c.text.length > 140 ? c.text.slice(0, 140).trim() + '…' : c.text,
    fullText: c.text,
  }
}

function toFrontendDecisionType(d: BackendDecision['decision']): 'covered' | 'not-covered' | 'insufficient' {
  if (d === 'Covered') return 'covered'
  if (d === 'Not Covered') return 'not-covered'
  return 'insufficient'
}

function formatRupees(amount: number) {
  if (!amount) return '₹0'
  return '₹' + amount.toLocaleString('en-IN')
}

// ---- Public functions used by App.tsx ----

export async function uploadPolicy(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: formData })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Upload failed (${res.status})`)
  }
  const data: BackendPolicy = await res.json()

  return {
    id: data.policy_id,
    name: data.filename.replace(/\.[^/.]+$/, ''),
    type: 'Individual Health',
    insurer: 'Uploaded Policy',
    uploadDate: new Date(data.uploaded_at).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    }),
    status: 'active' as const,
    premium: '₹—',
    sumInsured: '₹—',
    clauses: data.clauses.map(toFrontendClause),
  }
}

export interface HistoryEntry {
  question: string
  askedAt: string
  decision: {
    type: 'covered' | 'not-covered' | 'insufficient'
    coverageAmount: string
    confidence: number
    explanation: string
    clauses: ReturnType<typeof toFrontendClause>[]
  }
}

export async function getPolicyHistory(policyId: string): Promise<HistoryEntry[]> {
  const res = await fetch(`${API_BASE}/history/${policyId}`)
  if (!res.ok) return []
  const data: Array<{ question: string; asked_at: string; decision: BackendDecision }> = await res.json()

  return data.map((entry) => ({
    question: entry.question,
    askedAt: entry.asked_at,
    decision: {
      type: toFrontendDecisionType(entry.decision.decision),
      coverageAmount: entry.decision.decision === 'Covered' ? formatRupees(entry.decision.coverage) : '₹0',
      confidence: Math.round(entry.decision.confidence * 100),
      explanation: entry.decision.reason,
      clauses: (entry.decision.source_clauses || []).map(toFrontendClause),
    },
  }))
}
export interface CompareResult {
  policyA: { id: string; filename: string }
  policyB: { id: string; filename: string }
  rows: Array<{ label: string; answerA: string; answerB: string }>
  recommendation: string
}

export async function comparePolicies(policyIdA: string, policyIdB: string): Promise<CompareResult> {
  const res = await fetch(`${API_BASE}/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ policy_id_a: policyIdA, policy_id_b: policyIdB }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Compare failed (${res.status})`)
  }
  const data = await res.json()
  return {
    policyA: { id: data.policy_a.policy_id, filename: data.policy_a.filename },
    policyB: { id: data.policy_b.policy_id, filename: data.policy_b.filename },
    rows: data.rows.map((r: any) => ({ label: r.label, answerA: r.policy_a_answer, answerB: r.policy_b_answer })),
    recommendation: data.recommendation,
  }
}
export async function queryPolicy(policyId: string, question: string) {
  const res = await fetch(`${API_BASE}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ policy_id: policyId, question }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.detail || `Query failed (${res.status})`)
  }
  const data: BackendDecision = await res.json()

  return {
    type: toFrontendDecisionType(data.decision),
    coverageAmount: data.decision === 'Covered' ? formatRupees(data.coverage) : '₹0',
    confidence: Math.round(data.confidence * 100),
    explanation: data.reason,
    clauses: data.source_clauses.map(toFrontendClause),
  }
}