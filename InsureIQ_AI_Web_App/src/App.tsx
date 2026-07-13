import { useState, useEffect, useRef, useCallback } from 'react'
import { uploadPolicy, queryPolicy, getPolicyHistory, comparePolicies, type HistoryEntry, type CompareResult } from './api'
import {
  Shield, Upload, FileText, MessageSquare, Clock, History,
  CheckCircle2, XCircle, AlertCircle, HelpCircle, BarChart2,
  Users, LogOut, Plus, Search, Sparkles, BookOpen,
  ExternalLink, Menu, X, ChevronDown, ArrowLeft, TrendingUp,
  Activity, Eye, Check, Download, RefreshCw, FileSearch,
  ChevronUp, Layers, Bell, Settings, ChevronRight, ClipboardCheck,
  MoreVertical, UserPlus,
} from 'lucide-react'

// ─── TYPES ───────────────────────────────────────────────────────────────────

type Role = 'customer' | 'agent' | 'admin'
type View =
  | 'auth'
  | 'customer-policies'
  | 'customer-upload'
  | 'customer-policy-detail'
  | 'customer-claim-sim'
  | 'customer-history'
  | 'customer-compare'
  | 'agent-queue'
  | 'agent-claim-detail'
  | 'admin-overview'
  | 'admin-users'
  | 'admin-audit'

type PolicyStatus = 'active' | 'processing' | 'expired'
type DecisionType = 'covered' | 'not-covered' | 'insufficient' | 'pending'
type AgentStatus = 'pending' | 'approved' | 'rejected' | 'under-review'

interface UserAccount {
  name: string
  email: string
  role: Role
  initials: string
}

interface Clause {
  id: string
  number: string
  title: string
  excerpt: string
  fullText: string
}

interface Decision {
  type: DecisionType
  coverageAmount: string
  confidence: number
  explanation: string
  clauses: Clause[]
}

interface Message {
  id: string
  role: 'user' | 'ai'
  content: string
  timestamp: string
  decision?: Decision
}

interface Policy {
  id: string
  name: string
  type: string
  insurer: string
  uploadDate: string
  status: PolicyStatus
  premium: string
  sumInsured: string
  clauses: Clause[]
}

interface ClaimRecord {
  id: string
  policyId: string
  policyName: string
  patientName: string
  patientAge: number
  treatment: string
  amount: string
  hospital: string
  hospitalTier: string
  date: string
  decision: Decision
  agentStatus: AgentStatus
  flaggedReason?: string
  agentNote?: string
}

// ─── MOCK DATA ───────────────────────────────────────────────────────────────

const CLAUSES: Clause[] = [
  {
    id: 'c1',
    number: '3.1',
    title: 'Hospitalization Benefits',
    excerpt: 'Hospitalization expenses for illness or injury are covered up to the Sum Insured.',
    fullText:
      'The insured shall be entitled to hospitalization benefits for treatment of any illness or accidental bodily injury during the policy period. Expenses covered include room rent (limited to 1% of Sum Insured/day), nursing charges, surgeon fees, anaesthesia, diagnostic tests, and medicines directly related to the treatment. The maximum benefit shall not exceed the Sum Insured of ₹5,00,000 in any given policy year.',
  },
  {
    id: 'c2',
    number: '4.2',
    title: 'Orthopaedic Procedures',
    excerpt: 'Knee replacement (TKR/PKR) is covered after 24 months of continuous coverage, up to ₹3,00,000.',
    fullText:
      'Orthopaedic procedures including Total Knee Replacement (TKR), Partial Knee Replacement (PKR), Hip Replacement, and Spinal Disc surgeries are covered under this policy provided the insured has maintained continuous coverage for a minimum period of 24 months. The maximum payable amount for knee replacement procedures shall be ₹3,00,000 per surgery, with a maximum of one procedure per policy year. Pre-authorization from the insurer is mandatory for all planned orthopaedic procedures.',
  },
  {
    id: 'c3',
    number: '5.1',
    title: 'Pre-existing Disease Exclusion',
    excerpt: 'Pre-existing conditions are excluded for 36 months from policy inception.',
    fullText:
      'Any disease, illness, or injury which the insured was suffering from, or had symptoms of, prior to the commencement of this policy shall be excluded from coverage for a period of 36 (thirty-six) consecutive months from the date of inception. After the expiry of the 36-month waiting period, such conditions shall be covered subject to the terms and conditions of this policy. The insured is required to disclose all pre-existing conditions at the time of application.',
  },
  {
    id: 'c4',
    number: '6.1',
    title: 'Day Care Procedures',
    excerpt: 'Listed day care procedures not requiring 24-hour hospitalization are fully covered.',
    fullText:
      'Listed day care procedures, which do not require 24-hour hospitalization due to technological advancements, are covered under this policy when performed in a registered hospital or day care centre. Covered procedures include: cataract surgery, dialysis, chemotherapy, radiotherapy, lithotripsy (kidney stone removal), tonsillectomy, and hysteroscopy. Room charges for day care procedures are capped at ₹5,000 per day.',
  },
  {
    id: 'c5',
    number: '7.3',
    title: 'Maternity and Newborn Cover',
    excerpt: 'Maternity expenses covered after 9-month waiting period — ₹50,000 (normal) / ₹75,000 (C-section).',
    fullText:
      'Maternity expenses including normal delivery, caesarean section, and complications arising from pregnancy are covered under this policy after a waiting period of 9 (nine) months from the date of policy inception. Coverage includes pre-natal check-ups, delivery charges, and post-natal care up to 30 days post-delivery. Maximum payable: ₹50,000 for normal delivery, ₹75,000 for caesarean section. Newborn baby is automatically covered for the first 90 days from birth.',
  },
  {
    id: 'c6',
    number: '8.1',
    title: 'Network Hospital Cashless Facility',
    excerpt: 'Cashless treatment available at 11,000+ empanelled network hospitals across India.',
    fullText:
      'The insured is entitled to avail cashless hospitalization services at any of the 11,000+ network hospitals empanelled with Star Health Insurance. To avail cashless treatment, the insured or a representative must notify the insurer within 2 hours of emergency admission or 48 hours prior to planned admission. The insurer reserves the right to limit cashless authorization to the admissible amount, and any excess or non-admissible charges shall be borne by the insured.',
  },
  {
    id: 'c7',
    number: '9.2',
    title: 'Exclusions — Cosmetic and Elective',
    excerpt: 'Cosmetic surgery, dental treatment, and vision correction (LASIK/LASEK/PRK) are excluded.',
    fullText:
      'The following are excluded from coverage under this policy: (a) Cosmetic or aesthetic treatments, including rhinoplasty, liposuction, and breast augmentation; (b) Dental treatments except those arising from accidental injury; (c) Vision correction procedures including LASIK, LASEK, and PRK; (d) Hearing aids and cochlear implants; (e) Weight reduction programs or bariatric surgery unless BMI > 40 with physician prescription; (f) Experimental treatments not recognized by the Indian Medical Association.',
  },
  {
    id: 'c8',
    number: '10.1',
    title: 'Co-payment and Sub-limits',
    excerpt: '20% co-payment applies for policyholders above 60 years at policy inception.',
    fullText:
      'Co-payment: For insured persons above the age of 60 years at the time of policy inception or renewal, a co-payment of 20% of the admissible claim amount shall be applicable. Room rent sub-limits: limited to 1% of the Sum Insured per day for a standard single private room, and 2% for an ICU room. Expenses in excess of these sub-limits shall be borne by the insured, and proportionate deductions shall be applied to associated medical expenses.',
  },
]

const MOCK_POLICIES: Policy[] = [
  {
    id: 'p1',
    name: 'Star Health Comprehensive Care',
    type: 'Individual Health',
    insurer: 'Star Health Insurance',
    uploadDate: '15 Jun 2025',
    status: 'active',
    premium: '₹18,500 / yr',
    sumInsured: '₹5,00,000',
    clauses: CLAUSES,
  },
  {
    id: 'p2',
    name: 'HDFC ERGO Optima Restore',
    type: 'Family Floater',
    insurer: 'HDFC ERGO',
    uploadDate: '08 Mar 2025',
    status: 'active',
    premium: '₹24,200 / yr',
    sumInsured: '₹10,00,000',
    clauses: CLAUSES.slice(0, 6),
  },
  {
    id: 'p3',
    name: 'LIC Jeevan Arogya Critical',
    type: 'Critical Illness',
    insurer: 'Life Insurance Corporation',
    uploadDate: '20 Jan 2025',
    status: 'processing',
    premium: '₹12,800 / yr',
    sumInsured: '₹15,00,000',
    clauses: [],
  },
]

const INITIAL_CHAT: Record<string, Message[]> = {
  p1: [
    {
      id: 'm1',
      role: 'user',
      content: 'Is knee replacement surgery covered under my policy?',
      timestamp: '10:23 AM',
    },
    {
      id: 'm2',
      role: 'ai',
      content:
        "Yes, knee replacement surgery is covered under your Star Health Comprehensive Care policy. Per Clause 4.2, both Total and Partial Knee Replacement are covered — provided you've maintained 24 months of continuous coverage. Your policy was active since June 2023, so this requirement is satisfied.\n\nThe maximum payable is ₹3,00,000 per procedure. Pre-authorization from Star Health is mandatory before the surgery.",
      timestamp: '10:23 AM',
      decision: {
        type: 'covered',
        coverageAmount: '₹3,00,000',
        confidence: 87,
        explanation:
          "Knee replacement is explicitly covered under Clause 4.2 (Orthopaedic Procedures). Your 24-month continuous coverage requirement is met (policy active since Jun 2023). Pre-authorization is required before the procedure.",
        clauses: [CLAUSES[1], CLAUSES[0]],
      },
    },
    {
      id: 'm3',
      role: 'user',
      content: 'I was diagnosed with diabetes 2 years before taking this policy — is it covered?',
      timestamp: '10:26 AM',
    },
    {
      id: 'm4',
      role: 'ai',
      content:
        "Since you were diagnosed before the policy started, diabetes is classified as a pre-existing disease under Clause 5.1. The policy enforces a 36-month waiting period for all pre-existing conditions.\n\nYour policy started in June 2023, so the waiting period ends in June 2026. Any diabetes-related hospitalization before that date will not be covered.",
      timestamp: '10:27 AM',
      decision: {
        type: 'not-covered',
        coverageAmount: '—',
        confidence: 94,
        explanation:
          "Diabetes was disclosed as a pre-existing condition. Clause 5.1 enforces a mandatory 36-month waiting period. Your waiting period expires in June 2026. Claims related to diabetes or its complications will be rejected until then.",
        clauses: [CLAUSES[2]],
      },
    },
  ],
  p2: [],
}

type QuickQ = { q: string; response: string; decision: Decision }
const QUICK_ANSWERS: QuickQ[] = [
  {
    q: 'maternity',
    response:
      'Maternity expenses are covered under Clause 7.3 after a 9-month waiting period. Your policy has been active for 14 months, so maternity benefits are available. Normal delivery: up to ₹50,000. Caesarean section: up to ₹75,000. Your newborn will be automatically covered for 90 days post-birth.',
    decision: {
      type: 'covered',
      coverageAmount: '₹50,000 – ₹75,000',
      confidence: 91,
      explanation:
        "Maternity is covered under Clause 7.3. The 9-month waiting period has been satisfied (policy active 14 months). Normal delivery cap: ₹50,000. C-section cap: ₹75,000. Newborn auto-covered for 90 days.",
      clauses: [CLAUSES[4]],
    },
  },
  {
    q: 'cataract',
    response:
      'Cataract surgery is listed as a covered day care procedure under Clause 6.1 and does not require 24-hour hospitalization. Pre-authorization is required. Proceeding at a network hospital entitles you to cashless treatment under Clause 8.1.',
    decision: {
      type: 'covered',
      coverageAmount: 'Up to ₹5,000/day',
      confidence: 89,
      explanation:
        "Cataract is explicitly listed under Clause 6.1 (Day Care Procedures). No waiting period applies. Use a network hospital for cashless facility per Clause 8.1.",
      clauses: [CLAUSES[3], CLAUSES[5]],
    },
  },
  {
    q: 'lasik',
    response:
      'LASIK eye surgery is specifically excluded under Clause 9.2 (Cosmetic and Elective Procedures). This exclusion covers LASIK, LASEK, PRK, and all other vision correction procedures. No exceptions apply.',
    decision: {
      type: 'not-covered',
      coverageAmount: '—',
      confidence: 97,
      explanation:
        "LASIK is explicitly excluded under Clause 9.2. All vision correction procedures are excluded regardless of medical necessity. No exceptions apply under this policy.",
      clauses: [CLAUSES[6]],
    },
  },
  {
    q: 'dental',
    response:
      "Routine dental treatment is excluded under Clause 9.2. However, if the dental injury arose from an accident (e.g., a fall), it may be covered. Please clarify the cause — I need more context to give you a definitive answer.",
    decision: {
      type: 'insufficient',
      coverageAmount: 'Conditional',
      confidence: 58,
      explanation:
        'Routine dental is excluded per Clause 9.2. However, dental injury from accidents may be covered. Additional information about cause of injury is required to determine coverage.',
      clauses: [CLAUSES[6]],
    },
  },
  {
    q: 'dialysis',
    response:
      'Dialysis is listed as a covered day care procedure under Clause 6.1. It is covered at empanelled network hospitals with cashless facility available. Pre-authorization is required for each session cycle.',
    decision: {
      type: 'covered',
      coverageAmount: 'Up to Sum Insured',
      confidence: 93,
      explanation:
        'Dialysis is explicitly covered as a day care procedure under Clause 6.1. Cashless available at network hospitals per Clause 8.1. Pre-auth needed per session cycle.',
      clauses: [CLAUSES[3], CLAUSES[5]],
    },
  },
]

const MOCK_CLAIMS: ClaimRecord[] = [
  {
    id: 'cl1',
    policyId: 'p1',
    policyName: 'Star Health Comprehensive Care',
    patientName: 'Priya Mehta',
    patientAge: 34,
    treatment: 'Laparoscopic Appendectomy',
    amount: '₹1,24,500',
    hospital: 'Apollo Hospitals, Bangalore',
    hospitalTier: 'Tier 1 Network',
    date: '14 Jul 2025',
    decision: {
      type: 'covered',
      coverageAmount: '₹1,24,500',
      confidence: 93,
      explanation:
        'Appendectomy is a covered surgical procedure under Clause 3.1. Apollo Hospitals is a Tier 1 network hospital qualifying for cashless. No waiting periods apply.',
      clauses: [CLAUSES[0], CLAUSES[5]],
    },
    agentStatus: 'pending',
  },
  {
    id: 'cl2',
    policyId: 'p2',
    policyName: 'HDFC ERGO Optima Restore',
    patientName: 'Rajesh Kumar',
    patientAge: 58,
    treatment: 'Cardiac Bypass Surgery (CABG)',
    amount: '₹4,85,000',
    hospital: 'Fortis Memorial Research Institute, Gurugram',
    hospitalTier: 'Tier 1 Network',
    date: '10 Jul 2025',
    decision: {
      type: 'covered',
      coverageAmount: '₹3,88,000',
      confidence: 41,
      explanation:
        'CABG is generally covered. However, insured is 58 at inception with a possible cardiac pre-existing condition disclosure gap. Additionally, if age crosses 60 at renewal, 20% co-payment triggers. Low confidence — human review required.',
      clauses: [CLAUSES[7], CLAUSES[2]],
    },
    agentStatus: 'under-review',
    flaggedReason: 'Confidence 41% — possible undisclosed cardiac pre-existing, co-payment applicability unclear',
  },
  {
    id: 'cl3',
    policyId: 'p1',
    policyName: 'Star Health Comprehensive Care',
    patientName: 'Ananya Singh',
    patientAge: 28,
    treatment: 'Normal Delivery',
    amount: '₹48,200',
    hospital: 'Cloudnine Hospital, Mumbai',
    hospitalTier: 'Tier 2 Network',
    date: '09 Jul 2025',
    decision: {
      type: 'covered',
      coverageAmount: '₹48,200',
      confidence: 88,
      explanation:
        'Normal delivery covered under Clause 7.3. 9-month waiting period satisfied (policy active 14 months). Amount is within ₹50,000 cap. Cloudnine is a Tier 2 network hospital.',
      clauses: [CLAUSES[4]],
    },
    agentStatus: 'approved',
  },
  {
    id: 'cl4',
    policyId: 'p2',
    policyName: 'HDFC ERGO Optima Restore',
    patientName: 'Mohammed Salim',
    patientAge: 45,
    treatment: 'Total Knee Replacement (TKR)',
    amount: '₹3,20,000',
    hospital: 'Narayana Orthopaedics, Chennai',
    hospitalTier: 'Tier 1 Network',
    date: '07 Jul 2025',
    decision: {
      type: 'covered',
      coverageAmount: '₹3,00,000',
      confidence: 56,
      explanation:
        'TKR is covered. However, claim amount (₹3,20,000) exceeds the ₹3,00,000 sub-limit. Policy also shows a possible 3-month lapse in 2023 that may affect the 24-month continuity requirement.',
      clauses: [CLAUSES[1]],
    },
    agentStatus: 'under-review',
    flaggedReason: 'Amount exceeds sub-limit by ₹20,000; possible continuity lapse needs verification',
  },
  {
    id: 'cl5',
    policyId: 'p3',
    policyName: 'LIC Jeevan Arogya Critical',
    patientName: 'Sunita Rao',
    patientAge: 52,
    treatment: 'LASIK Eye Surgery',
    amount: '₹62,000',
    hospital: 'Centre for Sight, Delhi',
    hospitalTier: 'Non-Network',
    date: '05 Jul 2025',
    decision: {
      type: 'not-covered',
      coverageAmount: '—',
      confidence: 97,
      explanation:
        'LASIK is explicitly excluded under Clause 9.2 (Cosmetic and Elective Procedures). Non-network hospital further disqualifies for cashless. Claim should be rejected.',
      clauses: [CLAUSES[6]],
    },
    agentStatus: 'rejected',
  },
]

const MOCK_USERS = [
  { id: 'u1', name: 'Priya Mehta', email: 'priya.mehta@email.com', role: 'customer' as Role, status: 'active', policies: 2, joinDate: '12 Jan 2025' },
  { id: 'u2', name: 'Rajesh Kumar', email: 'rajesh.k@email.com', role: 'customer' as Role, status: 'active', policies: 1, joinDate: '03 Mar 2025' },
  { id: 'u3', name: 'Arjun Sharma', email: 'arjun.s@agent.insureiq.ai', role: 'agent' as Role, status: 'active', policies: 0, joinDate: '28 Nov 2024' },
  { id: 'u4', name: 'Meena Krishnan', email: 'meena.k@insureiq.ai', role: 'admin' as Role, status: 'active', policies: 0, joinDate: '01 Oct 2024' },
  { id: 'u5', name: 'Vikram Patel', email: 'vikram.p@email.com', role: 'customer' as Role, status: 'inactive', policies: 3, joinDate: '19 Apr 2025' },
  { id: 'u6', name: 'Divya Nair', email: 'divya.n@agent.insureiq.ai', role: 'agent' as Role, status: 'active', policies: 0, joinDate: '15 Feb 2025' },
]

const AUDIT_LOGS = [
  { id: 'al1', ts: '14 Jul 2025, 11:42 AM', user: 'Priya Mehta', action: 'Policy Uploaded', detail: 'Star Health Comprehensive Care (PDF, 2.4 MB)', type: 'upload' },
  { id: 'al2', ts: '14 Jul 2025, 11:45 AM', user: 'InsureIQ AI', action: 'Clauses Extracted', detail: '8 clauses indexed successfully', type: 'ai' },
  { id: 'al3', ts: '14 Jul 2025, 11:52 AM', user: 'Priya Mehta', action: 'Query Submitted', detail: '"Is knee replacement covered?"', type: 'query' },
  { id: 'al4', ts: '14 Jul 2025, 11:52 AM', user: 'InsureIQ AI', action: 'Decision Generated', detail: 'Covered — Confidence 87%, Clause 4.2', type: 'ai' },
  { id: 'al5', ts: '14 Jul 2025, 02:11 PM', user: 'Arjun Sharma (Agent)', action: 'Claim Reviewed', detail: 'Claim CL-002 marked Under Review', type: 'review' },
  { id: 'al6', ts: '14 Jul 2025, 02:35 PM', user: 'Arjun Sharma (Agent)', action: 'Claim Approved', detail: 'Claim CL-003 approved — ₹48,200', type: 'approve' },
  { id: 'al7', ts: '13 Jul 2025, 09:18 AM', user: 'Sunita Rao', action: 'Claim Submitted', detail: 'LASIK Surgery — ₹62,000', type: 'upload' },
  { id: 'al8', ts: '13 Jul 2025, 09:18 AM', user: 'InsureIQ AI', action: 'Decision Generated', detail: 'Not Covered — Confidence 97%, Clause 9.2', type: 'ai' },
]

const DEMO_ACCOUNTS: UserAccount[] = [
  { name: 'Priya Mehta', email: 'priya@demo.com', role: 'customer', initials: 'PM' },
  { name: 'Arjun Sharma', email: 'arjun@demo.com', role: 'agent', initials: 'AS' },
  { name: 'Meena Krishnan', email: 'meena@demo.com', role: 'admin', initials: 'MK' },
]

// ─── SHARED COMPONENTS ────────────────────────────────────────────────────────

function DecisionBadge({ type, large }: { type: DecisionType; large?: boolean }) {
  const cfg = {
    covered: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', icon: CheckCircle2, label: 'Covered' },
    'not-covered': { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', icon: XCircle, label: 'Not Covered' },
    insufficient: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', icon: AlertCircle, label: 'Insufficient Evidence' },
    pending: { bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', icon: Clock, label: 'Pending Review' },
  }[type]
  const Icon = cfg.icon
  const sz = large ? 'px-4 py-2 text-sm gap-2' : 'px-3 py-1 text-xs gap-1.5'
  return (
    <span className={`inline-flex items-center rounded-full border font-medium ${sz} ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      <Icon size={large ? 16 : 13} />
      {cfg.label}
    </span>
  )
}

function ConfidenceMeter({ value, animate }: { value: number; animate?: boolean }) {
  const color = value >= 80 ? 'bg-emerald-500' : value >= 55 ? 'bg-amber-500' : 'bg-red-500'
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500 font-mono">Confidence</span>
        <span className="text-xs font-mono font-medium text-slate-700">{value}%</span>
      </div>
      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${color} ${animate ? 'confidence-fill' : ''}`}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  )
}

function ClauseChip({
  clause,
  onClick,
}: {
  clause: Clause
  onClick: (c: Clause) => void
}) {
  return (
    <button
      onClick={() => onClick(clause)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-violet-50 border border-violet-200 text-violet-700 text-xs font-medium hover:bg-violet-100 transition-colors group"
    >
      <span className="font-mono text-violet-500">§{clause.number}</span>
      <span className="truncate max-w-[120px]">{clause.title}</span>
      <ExternalLink size={10} className="opacity-0 group-hover:opacity-60 transition-opacity flex-shrink-0" />
    </button>
  )
}

function ThinkingIndicator() {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-full bg-violet-600 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Sparkles size={13} className="text-white" />
      </div>
      <div className="bg-violet-50 border border-violet-200 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
        <div className="w-1.5 h-1.5 rounded-full bg-violet-500 thinking-dot" />
        <div className="w-1.5 h-1.5 rounded-full bg-violet-500 thinking-dot" />
        <div className="w-1.5 h-1.5 rounded-full bg-violet-500 thinking-dot" />
        <span className="ml-2 text-xs text-violet-500 font-medium">Analyzing policy…</span>
      </div>
    </div>
  )
}

function EmptyState({ icon: Icon, title, description, action }: {
  icon: React.ElementType
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
        <Icon size={24} className="text-slate-400" />
      </div>
      <h3 className="font-semibold text-slate-800 mb-1">{title}</h3>
      <p className="text-sm text-slate-500 max-w-xs mb-4">{description}</p>
      {action}
    </div>
  )
}

function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  const cfg = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    processing: 'bg-amber-50 text-amber-700 border-amber-200',
    expired: 'bg-slate-50 text-slate-500 border-slate-200',
  }[status]
  const labels = { active: 'Active', processing: 'Processing', expired: 'Expired' }
  return (
    <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${cfg}`}>
      {labels[status]}
    </span>
  )
}

function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const cfg = {
    pending: { cls: 'bg-slate-50 text-slate-600 border-slate-200', label: 'Pending' },
    approved: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Approved' },
    rejected: { cls: 'bg-red-50 text-red-700 border-red-200', label: 'Rejected' },
    'under-review': { cls: 'bg-blue-50 text-blue-700 border-blue-200', label: 'Under Review' },
  }[status]
  return (
    <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  )
}

function AiBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded">
      <Sparkles size={9} />AI
    </span>
  )
}

// ─── AUTH SCREEN ──────────────────────────────────────────────────────────────

function AuthScreen({ onLogin }: { onLogin: (u: UserAccount) => void }) {
  const [tab, setTab] = useState<'login' | 'signup'>('login')
  const [selectedRole, setSelectedRole] = useState<Role>('customer')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (tab === 'login') {
      const found = DEMO_ACCOUNTS.find((a) => a.email === email)
      if (found && password === 'demo') {
        onLogin(found)
      } else {
        setError('Invalid credentials. Try priya@demo.com / arjun@demo.com / meena@demo.com with password: demo')
      }
    } else {
      const initials = name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2) || 'U'
      onLogin({ name, email, role: selectedRole, initials })
    }
  }

  const quickLogin = (acc: UserAccount) => onLogin(acc)

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Left panel */}
      <div className="hidden lg:flex flex-col w-[480px] bg-slate-900 text-white relative overflow-hidden flex-shrink-0 p-10">
        <div className="flex items-center gap-2.5 mb-12">
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center">
            <Shield size={18} className="text-white" />
          </div>
          <span className="text-xl font-bold tracking-tight">InsureIQ AI</span>
        </div>

        <div className="mt-8">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-400 bg-violet-900/40 border border-violet-800 px-3 py-1.5 rounded-full mb-6">
            <Sparkles size={11} />
            RAG-powered Policy Intelligence
          </div>
          <h2 className="text-3xl font-bold leading-snug mb-4">
            Understand every<br />clause of your<br />coverage.
          </h2>
          <p className="text-slate-400 text-sm leading-relaxed max-w-xs">
            Ask plain-language questions about your insurance policies and get explainable answers with exact clause citations — not guesswork.
          </p>
        </div>

        <div className="mt-10 space-y-4">
          {[
            { q: '"Is my knee replacement covered?"', a: 'Covered · ₹3,00,000 · Clause 4.2', type: 'covered' },
            { q: '"Will this diabetes claim be approved?"', a: 'Not Covered · 36-month wait · Clause 5.1', type: 'not-covered' },
            { q: '"Is LASIK surgery reimbursable?"', a: 'Not Covered · Excluded · Clause 9.2', type: 'not-covered' },
          ].map((item, i) => (
            <div key={i} className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
              <p className="text-sm text-slate-300 mb-2">{item.q}</p>
              <div className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${item.type === 'covered' ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-800' : 'bg-red-900/50 text-red-400 border border-red-800'}`}>
                {item.type === 'covered' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                {item.a}
              </div>
            </div>
          ))}
        </div>

        {/* Background decoration */}
        <div className="absolute bottom-0 right-0 w-64 h-64 bg-blue-600/5 rounded-full translate-x-1/2 translate-y-1/2" />
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <div className="w-8 h-8 rounded-lg bg-blue-700 flex items-center justify-center">
              <Shield size={15} className="text-white" />
            </div>
            <span className="text-lg font-bold text-slate-900">InsureIQ AI</span>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Tab switcher */}
            <div className="flex border-b border-slate-100">
              {(['login', 'signup'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setError('') }}
                  className={`flex-1 py-4 text-sm font-medium transition-colors ${tab === t ? 'text-blue-700 border-b-2 border-blue-700 -mb-px' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  {t === 'login' ? 'Sign In' : 'Create Account'}
                </button>
              ))}
            </div>

            <div className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                {tab === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Priya Mehta"
                      required
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                    required
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                  />
                </div>

                {tab === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Account Type</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['customer', 'agent', 'admin'] as Role[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSelectedRole(r)}
                          className={`py-2 px-3 rounded-lg border text-xs font-medium capitalize transition-all ${selectedRole === r ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'}`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {error && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm transition-colors"
                >
                  {tab === 'login' ? 'Sign In' : 'Create Account'}
                </button>
              </form>

              {tab === 'login' && (
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-xs text-slate-400 text-center mb-3">Quick demo access</p>
                  <div className="space-y-2">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.email}
                        onClick={() => quickLogin(acc)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-100 transition-colors group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className={`w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-bold text-white ${acc.role === 'customer' ? 'bg-blue-600' : 'bg-slate-600'}`}>
                            {acc.initials}
                          </div>
                          <div className="text-left">
                            <p className="text-xs font-medium text-slate-700">{acc.name}</p>
                            <p className="text-[10px] text-slate-400 capitalize">{acc.role}</p>
                          </div>
                        </div>
                        <ChevronRight size={13} className="text-slate-400 group-hover:text-slate-600 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── LAYOUT ───────────────────────────────────────────────────────────────────

const NAV_ITEMS: Record<Role, { id: View; icon: React.ElementType; label: string }[]> = {
  customer: [
    { id: 'customer-policies', icon: FileText, label: 'My Policies' },
    { id: 'customer-claim-sim', icon: FileSearch, label: 'Claim Simulator' },
    { id: 'customer-history', icon: History, label: 'Query History' },
    { id: 'customer-compare', icon: Layers, label: 'Compare Policies' },
  ],
  agent: [
    { id: 'agent-queue', icon: ClipboardCheck, label: 'Review Queue' },
  ],
  admin: [
    { id: 'admin-overview', icon: BarChart2, label: 'Analytics' },
    { id: 'admin-users', icon: Users, label: 'Users' },
    { id: 'admin-audit', icon: Activity, label: 'Audit Log' },
  ],
}

function Sidebar({
  role, view, setView, onLogout, collapsed, onToggle,
}: {
  role: Role
  view: View
  setView: (v: View) => void
  onLogout: () => void
  collapsed: boolean
  onToggle: () => void
}) {
  const items = NAV_ITEMS[role]
  const isActive = (id: View) =>
    id === view ||
    (id === 'customer-policies' && (view === 'customer-upload' || view === 'customer-policy-detail'))

  return (
    <aside className={`flex flex-col bg-slate-900 flex-shrink-0 transition-all duration-200 ${collapsed ? 'w-16' : 'w-60'} h-screen sticky top-0`}>
      {/* Logo */}
      <div className={`flex items-center gap-2.5 px-4 h-14 border-b border-slate-800 flex-shrink-0 ${collapsed ? 'justify-center' : ''}`}>
        <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0">
          <Shield size={14} className="text-white" />
        </div>
        {!collapsed && <span className="text-sm font-bold text-white tracking-tight">InsureIQ AI</span>}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-4 space-y-0.5">
        {items.map((item) => {
          const active = isActive(item.id)
          const Icon = item.icon
          return (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-left ${active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'} ${collapsed ? 'justify-center' : ''}`}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={16} className="flex-shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* Bottom */}
      <div className="px-2 py-3 border-t border-slate-800 space-y-0.5">
        <button
          onClick={onToggle}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          title="Toggle sidebar"
        >
          <Menu size={16} className="flex-shrink-0" />
          {!collapsed && <span className="text-sm font-medium">Collapse</span>}
        </button>
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          title="Sign out"
        >
          <LogOut size={16} className="flex-shrink-0" />
          {!collapsed && <span className="text-sm font-medium">Sign Out</span>}
        </button>
      </div>
    </aside>
  )
}

const MOCK_NOTIFICATIONS = [
  { id: 'n1', title: 'Claim CL-002 flagged for review', sub: 'Confidence 41% — cardiac pre-existing possible', time: '2 min ago', unread: true },
  { id: 'n2', title: 'Policy processing complete', sub: 'LIC Jeevan Arogya Critical is ready to query', time: '18 min ago', unread: true },
  { id: 'n3', title: 'New query from Priya Mehta', sub: '"Is LASIK surgery covered under my plan?"', time: '1 hr ago', unread: false },
]

function TopBar({ user, breadcrumb }: { user: UserAccount; breadcrumb: string }) {
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false)
    }
    if (bellOpen) document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [bellOpen])

  // Purple is reserved for AI — agent avatar uses slate instead
  const avatarColor = user.role === 'customer' ? 'bg-blue-600' : 'bg-slate-600'

  return (
    <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-6 flex-shrink-0">
      <div className="flex items-center gap-1 text-sm text-slate-500">
        <span className="font-medium text-slate-900">InsureIQ AI</span>
        <ChevronRight size={14} />
        <span>{breadcrumb}</span>
      </div>
      <div className="flex items-center gap-3">
        {/* Notification bell */}
        <div className="relative" ref={bellRef}>
          <button
            onClick={() => setBellOpen(!bellOpen)}
            className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${bellOpen ? 'bg-slate-100 text-slate-700' : 'hover:bg-slate-50 text-slate-400 hover:text-slate-600'}`}
          >
            <Bell size={16} />
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-blue-600" />
          </button>

          {bellOpen && (
            <div className="absolute top-11 right-0 w-80 bg-white rounded-xl border border-slate-200 shadow-lg z-50 overflow-hidden msg-enter">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Notifications</span>
                <button onClick={() => setBellOpen(false)} className="text-[10px] text-blue-600 hover:text-blue-700 font-medium">Mark all read</button>
              </div>
              {MOCK_NOTIFICATIONS.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-slate-50 last:border-b-0 hover:bg-slate-50 cursor-pointer flex items-start gap-3 transition-colors ${n.unread ? 'bg-blue-50/40' : ''}`}
                  onClick={() => setBellOpen(false)}
                >
                  <div className={`w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0 ${n.unread ? 'bg-blue-500' : 'bg-slate-200'}`} />
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs leading-snug ${n.unread ? 'font-semibold text-slate-800' : 'font-medium text-slate-600'}`}>{n.title}</p>
                    {n.sub && <p className="text-[10px] text-slate-400 mt-0.5 truncate">{n.sub}</p>}
                    <p className="text-[10px] text-slate-400 mt-0.5">{n.time}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <button className="w-8 h-8 rounded-lg hover:bg-slate-50 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
          <Settings size={16} />
        </button>

        <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white ${avatarColor}`}>
            {user.initials}
          </div>
          <div>
            <p className="text-xs font-medium text-slate-800 leading-none">{user.name}</p>
            <p className="text-[10px] text-slate-400 capitalize mt-0.5">{user.role}</p>
          </div>
        </div>
      </div>
    </header>
  )
}

// ─── CUSTOMER: POLICY LIST ────────────────────────────────────────────────────

function CustomerPolicyList({
  policies, onSelectPolicy, onUpload,
}: {
  policies: Policy[]
  onSelectPolicy: (p: Policy) => void
  onUpload: () => void
}) {
  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Policies</h1>
          <p className="text-sm text-slate-500 mt-0.5">Upload and chat with your insurance documents</p>
        </div>
        <button
          onClick={onUpload}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors"
        >
          <Plus size={15} />
          Upload Policy
        </button>
      </div>

      {policies.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <EmptyState
            icon={FileText}
            title="No policies yet"
            description="Upload your first insurance policy PDF or document to start asking questions and checking coverage."
            action={
              <button
                onClick={onUpload}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium"
              >
                <Plus size={15} />Upload your first policy
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-4">
          {policies.map((policy) => (
            <div
              key={policy.id}
              onClick={() => policy.status !== 'processing' && onSelectPolicy(policy)}
              className={`bg-white rounded-xl border border-slate-200 shadow-sm p-5 transition-all ${policy.status !== 'processing' ? 'hover:border-blue-300 hover:shadow-md cursor-pointer' : 'opacity-75 cursor-not-allowed'} group`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <FileText size={18} className="text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-slate-900 text-sm">{policy.name}</h3>
                      <PolicyStatusBadge status={policy.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{policy.insurer} · {policy.type}</p>
                    <div className="flex items-center gap-4 mt-3">
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">Sum Insured</p>
                        <p className="text-sm font-mono font-semibold text-slate-800 mt-0.5">{policy.sumInsured}</p>
                      </div>
                      <div className="w-px h-8 bg-slate-100" />
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">Premium</p>
                        <p className="text-sm font-mono font-semibold text-slate-800 mt-0.5">{policy.premium}</p>
                      </div>
                      <div className="w-px h-8 bg-slate-100" />
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">Uploaded</p>
                        <p className="text-sm text-slate-700 mt-0.5">{policy.uploadDate}</p>
                      </div>
                      {policy.status === 'active' && (
                        <>
                          <div className="w-px h-8 bg-slate-100" />
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">Clauses</p>
                            <p className="text-sm font-mono text-slate-700 mt-0.5">{policy.clauses.length} indexed</p>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {policy.status === 'processing' ? (
                  <div className="flex items-center gap-1.5 text-amber-600 text-xs font-medium">
                    <RefreshCw size={13} className="animate-spin" />
                    Processing
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); onSelectPolicy(policy) }}
                      className="px-3 py-1.5 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 text-xs font-medium hover:bg-violet-100 transition-colors flex items-center gap-1.5"
                    >
                      <Sparkles size={12} />
                      Ask AI
                    </button>
                    <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── CUSTOMER: UPLOAD ─────────────────────────────────────────────────────────

type UploadStage = 'idle' | 'uploading' | 'processing' | 'done'

function CustomerUpload({ onComplete, onBack }: { onComplete: (p: Policy) => void; onBack: () => void }) {
  const [stage, setStage] = useState<UploadStage>('idle')
  const [dragActive, setDragActive] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [steps, setSteps] = useState<boolean[]>([false, false, false])
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [realPolicy, setRealPolicy] = useState<Policy | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const startUpload = (file: File) => {
    setSelectedFile(file.name)
    setUploadError(null)
    setStage('uploading')

    // Real upload to the backend, kicked off immediately in the background.
    const uploadPromise = uploadPolicy(file)

    // Fake progress bar for visual feedback while the real request is in flight
    // (a real upload of a few-page PDF is usually faster than this animation).
    let p = 0
    const t = setInterval(() => {
      p += Math.random() * 15 + 5
      if (p >= 90) {
        clearInterval(t)
        setUploadProgress(90) // hold here until the real upload actually finishes
      } else {
        setUploadProgress(p)
      }
    }, 150)

    uploadPromise
      .then((policy) => {
        clearInterval(t)
        setUploadProgress(100)
        setRealPolicy(policy)
        setTimeout(() => {
          setStage('processing')
          setTimeout(() => setSteps([true, false, false]), 400)
          setTimeout(() => setSteps([true, true, false]), 900)
          setTimeout(() => setSteps([true, true, true]), 1400)
          setTimeout(() => setStage('done'), 1900)
        }, 200)
      })
      .catch((err) => {
        clearInterval(t)
        setUploadError(err.message || 'Upload failed. Is the backend running on localhost:8000?')
        setStage('idle')
      })
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files[0]
    if (file) startUpload(file)
  }

  const handleComplete = () => {
    if (realPolicy) onComplete(realPolicy)
  }

  const PROCESSING_STEPS = [
    'Parsing document structure…',
    'Extracting clauses and definitions…',
    'Building semantic index for RAG…',
  ]

  return (
    <div className="max-w-xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
          <ArrowLeft size={16} />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Upload Policy</h1>
          <p className="text-sm text-slate-500">Accepts PDF (DOCX/TXT coming soon)</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        {uploadError && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {uploadError}
          </div>
        )}
        {stage === 'idle' && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all ${dragActive ? 'drop-active' : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'}`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) startUpload(f) }}
            />
            <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-4">
              <Upload size={24} className="text-blue-500" />
            </div>
            <p className="text-sm font-semibold text-slate-800 mb-1">
              {dragActive ? 'Drop it here' : 'Drag & drop your policy document'}
            </p>
            <p className="text-xs text-slate-400">or click to browse — PDF accepted</p>
          </div>
        )}

        {stage === 'uploading' && (
          <div className="py-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                <FileText size={18} className="text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{selectedFile}</p>
                <p className="text-xs text-slate-400">Uploading…</p>
              </div>
              <span className="text-sm font-mono text-slate-600">{Math.round(uploadProgress)}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {(stage === 'processing' || stage === 'done') && (
          <div className="py-2">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                <FileText size={18} className="text-blue-600" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800 truncate">{selectedFile}</p>
                <p className="text-xs text-emerald-600 font-medium">Upload complete</p>
              </div>
            </div>

            <div className="space-y-3">
              {PROCESSING_STEPS.map((step, i) => (
                <div key={i} className={`flex items-center gap-3 ${steps[i] ? 'step-enter' : 'opacity-30'}`}>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${steps[i] ? 'bg-emerald-100' : 'bg-slate-100'}`}>
                    {steps[i] ? <Check size={11} className="text-emerald-600" /> : <div className="w-1.5 h-1.5 rounded-full bg-slate-400" />}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm transition-colors ${steps[i] ? 'text-slate-700 font-medium' : 'text-slate-400'}`}>{step}</span>
                    {steps[i - 1] && !steps[i] && stage === 'processing' && (
                      <RefreshCw size={12} className="text-blue-500 animate-spin" />
                    )}
                  </div>
                </div>
              ))}
            </div>

            {stage === 'done' && (
              <div className="mt-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                <div className="flex items-center gap-2.5 mb-3">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <p className="text-sm font-semibold text-emerald-800">Policy ready to query</p>
                </div>
                <p className="text-xs text-emerald-700 mb-4">8 clauses extracted and indexed. You can now ask questions about your coverage.</p>
                <button
                  onClick={handleComplete}
                  className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
                >
                  <MessageSquare size={14} />
                  Start asking questions
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── CUSTOMER: POLICY DETAIL ─────────────────────────────────────────────────

function DecisionCard({ decision, clauses, onClauseClick, animate }: {
  decision: Decision
  clauses: Clause[]
  onClauseClick: (c: Clause) => void
  animate?: boolean
}) {
  return (
    <div className={`bg-white rounded-xl border border-violet-200 shadow-sm overflow-hidden ${animate ? 'decision-card-enter' : ''}`}>
      {/* Header */}
      <div className="bg-violet-50 border-b border-violet-200 px-4 py-3 flex items-center gap-2">
        <AiBadge />
        <span className="text-xs font-semibold text-violet-700">AI Decision</span>
      </div>

      <div className="p-4 space-y-4">
        {/* Decision + amount */}
        <div className="flex items-center justify-between gap-3">
          <DecisionBadge type={decision.type} large />
          {decision.coverageAmount !== '—' && (
            <div className="text-right">
              <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">Coverage</p>
              <p className="text-lg font-mono font-bold text-slate-900">{decision.coverageAmount}</p>
            </div>
          )}
        </div>

        {/* Confidence */}
        <ConfidenceMeter value={decision.confidence} animate={animate} />

        {/* Explanation */}
        <div>
          <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-1.5">Plain-language explanation</p>
          <p className="text-sm text-slate-700 leading-relaxed">{decision.explanation}</p>
        </div>

        {/* Cited clauses */}
        {clauses.length > 0 && (
          <div>
            <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-2">Cited clauses</p>
            <div className="flex flex-wrap gap-1.5">
              {clauses.map((c) => (
                <ClauseChip key={c.id} clause={c} onClick={onClauseClick} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function DocumentViewer({ policy, highlightedClauseId, onClose }: {
  policy: Policy
  highlightedClauseId: string | null
  onClose: () => void
}) {
  const clauseRefs = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    if (highlightedClauseId && clauseRefs.current[highlightedClauseId]) {
      clauseRefs.current[highlightedClauseId]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [highlightedClauseId])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 flex-shrink-0">
        <div className="flex items-center gap-2">
          <BookOpen size={14} className="text-slate-500" />
          <span className="text-sm font-medium text-slate-700">Document Viewer</span>
          {highlightedClauseId && (
            <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
              Clause highlighted
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button className="p-1.5 rounded-md hover:bg-slate-50 text-slate-400 hover:text-slate-600 transition-colors">
            <Download size={13} />
          </button>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-slate-50 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-slate-100 p-4">
        <div className="bg-white shadow-sm rounded-lg max-w-2xl mx-auto px-8 py-10 min-h-full">
          {/* Mock PDF header */}
          <div className="border-b-2 border-slate-900 pb-4 mb-6">
            <h2 className="text-lg font-bold text-slate-900">{policy.name}</h2>
            <p className="text-sm text-slate-500 mt-0.5">{policy.insurer} · Policy Document · {policy.type}</p>
            <p className="text-xs text-slate-400 mt-1">Sum Insured: {policy.sumInsured} · Premium: {policy.premium}</p>
          </div>

          {/* Intro text */}
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            This Policy Document sets out the terms and conditions of your health insurance coverage. Please read this document carefully and keep it safe. All coverage is subject to the terms, conditions, exclusions, and limitations described herein.
          </p>

          {/* Clauses */}
          {policy.clauses.map((clause) => {
            const isHighlighted = highlightedClauseId === clause.id
            return (
              <div
                key={clause.id}
                ref={(el) => { clauseRefs.current[clause.id] = el }}
                className={`mb-5 rounded-lg p-4 transition-all duration-500 ${isHighlighted ? 'clause-highlight border-l-4 border-amber-400 bg-yellow-50' : 'border-l-4 border-transparent'}`}
              >
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-xs font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                    {clause.number}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900">{clause.title}</h3>
                  {isHighlighted && (
                    <span className="text-xs font-medium text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      ← Cited clause
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{clause.fullText}</p>
              </div>
            )
          })}

          {/* Footer */}
          <div className="mt-8 pt-6 border-t border-slate-200 text-xs text-slate-400 text-center">
            This document is for reference only. Generated by InsureIQ AI RAG Pipeline · Document ID: {policy.id.toUpperCase()}
          </div>
        </div>
      </div>
    </div>
  )
}

function CustomerPolicyDetail({
  policy, chatSessions, onUpdateChat, onBack,
}: {
  policy: Policy
  chatSessions: Record<string, Message[]>
  onUpdateChat: (policyId: string, messages: Message[]) => void
  onBack: () => void
}) {
  const messages = chatSessions[policy.id] || []
  const [input, setInput] = useState('')
  const [isThinking, setIsThinking] = useState(false)
  const [activeDecision, setActiveDecision] = useState<Decision | null>(
    messages.findLast((m) => m.decision)?.decision || null
  )
  const [activeDecisionClauses, setActiveDecisionClauses] = useState<Clause[]>(
    messages.findLast((m) => m.decision)?.decision?.clauses || []
  )
  const [showDocViewer, setShowDocViewer] = useState(false)
  const [highlightedClauseId, setHighlightedClauseId] = useState<string | null>(null)
  const [decisionAnimate, setDecisionAnimate] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => { scrollToBottom() }, [messages, isThinking, scrollToBottom])

  const handleSend = () => {
    if (!input.trim() || isThinking) return
    const userMsg: Message = {
      id: `m${Date.now()}`,
      role: 'user',
      content: input.trim(),
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    }
    const newMessages = [...messages, userMsg]
    onUpdateChat(policy.id, newMessages)
    const question = userMsg.content
    setInput('')
    setIsThinking(true)

    queryPolicy(policy.id, question)
      .then((decision) => {
        const aiMsg: Message = {
          id: `m${Date.now() + 1}`,
          role: 'ai',
          content: decision.explanation,
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          decision,
        }
        onUpdateChat(policy.id, [...newMessages, aiMsg])
        setActiveDecision(decision)
        setActiveDecisionClauses(decision.clauses)
        setDecisionAnimate(true)
        setTimeout(() => setDecisionAnimate(false), 1000)
      })
      .catch((err) => {
        const aiMsg: Message = {
          id: `m${Date.now() + 1}`,
          role: 'ai',
          content: `Sorry, something went wrong talking to the AI backend: ${err.message || err}. Make sure the backend server is running on localhost:8000.`,
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        }
        onUpdateChat(policy.id, [...newMessages, aiMsg])
      })
      .finally(() => setIsThinking(false))
  }

  const handleClauseClick = (clause: Clause) => {
    setShowDocViewer(true)
    setHighlightedClauseId(clause.id)
  }

  const SUGGESTIONS = ['Is knee replacement covered?', 'Are maternity expenses covered?', 'What about LASIK surgery?', 'Is dialysis covered?']

  return (
    <div className="flex flex-col h-full max-h-[calc(100vh-56px)] overflow-hidden">
      {/* Policy header */}
      <div className="flex items-center gap-3 px-6 py-3 border-b border-slate-200 bg-white flex-shrink-0">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-slate-50 text-slate-400 hover:text-slate-600 transition-colors">
          <ArrowLeft size={16} />
        </button>
        <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
          <FileText size={14} className="text-blue-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">{policy.name}</h2>
          <p className="text-xs text-slate-400">{policy.insurer} · {policy.clauses.length} clauses indexed</p>
        </div>
        <div className="flex items-center gap-2">
          <PolicyStatusBadge status={policy.status} />
          <button
            onClick={() => setShowDocViewer(!showDocViewer)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${showDocViewer ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
          >
            <BookOpen size={12} />
            {showDocViewer ? 'Hide' : 'View'} Document
          </button>
        </div>
      </div>

      {/* Main split content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: chat + decision */}
        <div className={`flex flex-col ${showDocViewer ? 'w-[55%]' : 'flex-1'} border-r border-slate-200 transition-all duration-200`}>
          {/* Chat area */}
          <div className="flex flex-1 overflow-hidden">
            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.length === 0 && !isThinking && (
                <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
                  <div className="w-12 h-12 rounded-2xl bg-violet-50 border border-violet-200 flex items-center justify-center mb-4">
                    <Sparkles size={22} className="text-violet-600" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-800 mb-1.5">Ask about your coverage</h3>
                  <p className="text-sm text-slate-500 max-w-xs mb-6">Get instant, clause-cited answers to any question about your policy.</p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => { setInput(s) }}
                        className="text-xs px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div key={msg.id} className={`flex gap-3 msg-enter ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${msg.role === 'user' ? 'bg-blue-600' : 'bg-violet-600'}`}>
                    {msg.role === 'user' ? <span className="text-white text-[10px] font-bold">PM</span> : <Sparkles size={13} className="text-white" />}
                  </div>
                  <div className={`max-w-[80%] space-y-2 ${msg.role === 'user' ? 'items-end flex flex-col' : ''}`}>
                    {msg.role === 'ai' && (
                      <div className="flex items-center gap-1.5">
                        <AiBadge />
                        <span className="text-[10px] text-slate-400">{msg.timestamp}</span>
                      </div>
                    )}
                    <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${msg.role === 'user' ? 'bg-blue-700 text-white rounded-tr-sm' : 'bg-violet-50 border border-violet-200 text-slate-800 rounded-tl-sm'}`}>
                      {msg.content.split('\n').map((line, i) => (
                        <span key={i}>{line}{i < msg.content.split('\n').length - 1 && <br />}</span>
                      ))}
                    </div>
                    {msg.role === 'user' && <span className="text-[10px] text-slate-400">{msg.timestamp}</span>}
                    {msg.decision && msg.role === 'ai' && (
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {msg.decision.clauses.map((c) => (
                          <ClauseChip key={c.id} clause={c} onClick={handleClauseClick} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {isThinking && <ThinkingIndicator />}
              <div ref={messagesEndRef} />
            </div>

            {/* Right: decision panel (when no doc viewer) */}
            {!showDocViewer && activeDecision && (
              <div className="w-72 border-l border-slate-200 p-4 overflow-y-auto flex-shrink-0 bg-slate-50">
                <DecisionCard
                  decision={activeDecision}
                  clauses={activeDecisionClauses}
                  onClauseClick={handleClauseClick}
                  animate={decisionAnimate}
                />
              </div>
            )}
          </div>

          {/* Input */}
          <div className="px-4 py-3 border-t border-slate-200 bg-white flex-shrink-0">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                placeholder="Ask about your coverage…"
                disabled={isThinking}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 disabled:opacity-50 transition-all"
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || isThinking}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors flex items-center gap-1.5 font-medium text-sm"
              >
                <Sparkles size={14} />
                Ask
              </button>
            </div>
            <p className="text-[10px] text-slate-400 mt-1.5 text-center">
              AI answers are based on your uploaded policy document. Always verify with your insurer.
            </p>
          </div>
        </div>

        {/* Right: document viewer */}
        {showDocViewer && (
          <div className="flex-1 overflow-hidden flex flex-col">
            <DocumentViewer
              policy={policy}
              highlightedClauseId={highlightedClauseId}
              onClose={() => { setShowDocViewer(false); setHighlightedClauseId(null) }}
            />
          </div>
        )}
      </div>

      {/* Bottom: decision card when doc viewer is open */}
      {showDocViewer && activeDecision && (
        <div className="border-t border-slate-200 bg-slate-50 p-4 flex-shrink-0">
          <div className="flex items-start gap-4 max-w-3xl">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <AiBadge />
                <span className="text-xs font-semibold text-violet-700">Latest Decision</span>
              </div>
              <div className="flex items-center gap-4 flex-wrap">
                <DecisionBadge type={activeDecision.type} large />
                {activeDecision.coverageAmount !== '—' && (
                  <span className="text-base font-mono font-bold text-slate-900">{activeDecision.coverageAmount}</span>
                )}
                <div className="flex-1 min-w-[160px] max-w-xs">
                  <ConfidenceMeter value={activeDecision.confidence} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeDecision.clauses.map((c) => (
                    <ClauseChip key={c.id} clause={c} onClick={handleClauseClick} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── CUSTOMER: CLAIM SIMULATOR ────────────────────────────────────────────────

function CustomerClaimSim({ policies }: { policies: Policy[] }) {
  const [form, setForm] = useState({ age: '', treatment: '', amount: '', tier: 'tier1', policyId: '' })
  const [result, setResult] = useState<Decision | null>(null)
  const [loading, setLoading] = useState(false)

  const activePolicies = policies.filter((p) => p.status === 'active')

  useEffect(() => {
    if (!form.policyId && activePolicies.length > 0) {
      setForm((f) => ({ ...f, policyId: activePolicies[0].id }))
    }
  }, [activePolicies, form.policyId])

  const TREATMENTS = [
    'Knee Replacement (TKR)', 'Cardiac Bypass (CABG)', 'Appendectomy', 'Normal Delivery',
    'Cataract Surgery', 'LASIK Eye Surgery', 'Dialysis', 'Chemotherapy', 'Dental Treatment',
  ]

  const simulate = (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setResult(null)

    const question = `Patient age ${form.age}. Treatment: ${form.treatment}. ` +
      `Hospital bill amount: ₹${form.amount}. Hospital tier: ${form.tier === 'non-network' ? 'Non-network hospital' : form.tier === 'tier1' ? 'Tier 1 network hospital' : 'Tier 2 network hospital'}. ` +
      `Will this claim be covered, and if so how much?`

    queryPolicy(form.policyId, question)
      .then((decision) => setResult(decision))
      .catch((err) => {
        setResult({
          type: 'insufficient',
          coverageAmount: '₹0',
          confidence: 0,
          explanation: `Could not reach the AI backend: ${err.message || err}. Make sure the backend server is running on localhost:8000.`,
          clauses: [],
        })
      })
      .finally(() => setLoading(false))
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Claim Simulator</h1>
        <p className="text-sm text-slate-500 mt-0.5">Check if your claim will be approved before filing — no commitment required</p>
      </div>

      <div className={`grid gap-5 ${result ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Claim Details</h2>
          <form onSubmit={simulate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Policy</label>
              <select
                value={form.policyId}
                onChange={(e) => setForm({ ...form, policyId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
              >
                {activePolicies.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Patient Age</label>
                <input
                  type="number"
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                  placeholder="35"
                  min={1} max={99}
                  required
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Hospital Tier</label>
                <select
                  value={form.tier}
                  onChange={(e) => setForm({ ...form, tier: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                >
                  <option value="tier1">Tier 1 Network</option>
                  <option value="tier2">Tier 2 Network</option>
                  <option value="non-network">Non-Network</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Treatment Type</label>
              <select
                value={form.treatment}
                onChange={(e) => setForm({ ...form, treatment: e.target.value })}
                required
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
              >
                <option value="">Select treatment…</option>
                {TREATMENTS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Hospital Bill Amount (₹)</label>
              <input
                type="text"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="e.g. 2,50,000"
                required
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !form.policyId}
              className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  Analyzing…
                </>
              ) : !form.policyId ? (
                'Upload a policy first'
              ) : (
                <>
                  <Sparkles size={14} />
                  Simulate Claim
                </>
              )}
            </button>
          </form>
        </div>

        {result && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-violet-200 shadow-sm overflow-hidden decision-card-enter">
              <div className="bg-violet-50 border-b border-violet-200 px-4 py-3 flex items-center gap-2">
                <AiBadge />
                <span className="text-xs font-semibold text-violet-700">Simulated Decision</span>
              </div>
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <DecisionBadge type={result.type} large />
                  {result.coverageAmount !== '—' && (
                    <div className="text-right">
                      <p className="text-[10px] text-slate-400">Eligible amount</p>
                      <p className="text-xl font-mono font-bold text-slate-900">{result.coverageAmount}</p>
                    </div>
                  )}
                </div>
                <ConfidenceMeter value={result.confidence} animate />
                <div>
                  <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-1.5">AI Analysis</p>
                  <p className="text-sm text-slate-700 leading-relaxed">{result.explanation}</p>
                </div>
                {result.clauses.length > 0 && (
                  <div>
                    <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-2">Relevant clauses</p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.clauses.map((c) => <ClauseChip key={c.id} clause={c} onClick={() => {}} />)}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              <p className="text-xs text-amber-800">
                <span className="font-semibold">Disclaimer:</span> This simulation is based on your uploaded policy document and is for informational purposes only. Actual claim approval is subject to insurer verification.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── CUSTOMER: HISTORY ────────────────────────────────────────────────────────

function CustomerHistory({
  policies,
}: {
  policies: Policy[]
}) {
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [allSessions, setAllSessions] = useState<Array<{ policy: Policy; question: string; askedAt: string; decision: HistoryEntry['decision'] }>>([])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all(
      policies.map((policy) =>
        getPolicyHistory(policy.id)
          .then((entries) => entries.map((e) => ({ policy, question: e.question, askedAt: e.askedAt, decision: e.decision })))
          .catch(() => [])
      )
    ).then((results) => {
      if (cancelled) return
      const merged = results.flat().sort((a, b) => (a.askedAt < b.askedAt ? 1 : -1))
      setAllSessions(merged)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [policies])

  const filtered = allSessions.filter(({ question }) =>
    !search || question.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Query History</h1>
          <p className="text-sm text-slate-500 mt-0.5">All AI coverage queries across your policies</p>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search queries…"
            className="pl-9 pr-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 w-56 transition-all"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
          <RefreshCw size={14} className="animate-spin" /> Loading history…
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <EmptyState icon={History} title="No queries yet" description="Ask questions about your policies to build your query history." />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ policy, question, askedAt, decision }, i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 hover:border-slate-300 transition-colors">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs text-slate-500 font-medium">{policy.name}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs text-slate-400">{new Date(askedAt).toLocaleString('en-IN')}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-800 mb-1.5">{question}</p>
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{decision.explanation}</p>
                </div>
                <div className="flex-shrink-0">
                  <DecisionBadge type={decision.type} />
                </div>
              </div>
              {decision.clauses.length > 0 && (
                <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-slate-100 flex-wrap">
                  <span className="text-[10px] text-slate-400 font-medium mr-1">Cited:</span>
                  {decision.clauses.map((c) => (
                    <span key={c.id} className="text-[10px] font-mono text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded">§{c.number}</span>
                  ))}
                  <span className="ml-auto text-[10px] font-mono text-slate-400">{decision.confidence}% confidence</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── CUSTOMER: COMPARE ────────────────────────────────────────────────────────

function CustomerCompare({ policies }: { policies: Policy[] }) {
  const activePolicies = policies.filter((p) => p.status === 'active')
  const [policyIdA, setPolicyIdA] = useState(activePolicies[0]?.id || '')
  const [policyIdB, setPolicyIdB] = useState(activePolicies[1]?.id || '')
  const [result, setResult] = useState<CompareResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const policyA = activePolicies.find((p) => p.id === policyIdA)
  const policyB = activePolicies.find((p) => p.id === policyIdB)

  const runCompare = () => {
    if (!policyIdA || !policyIdB || policyIdA === policyIdB) return
    setLoading(true)
    setError(null)
    setResult(null)
    comparePolicies(policyIdA, policyIdB)
      .then(setResult)
      .catch((err) => setError(err.message || 'Something went wrong comparing these policies.'))
      .finally(() => setLoading(false))
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Compare Policies</h1>
        <p className="text-sm text-slate-500 mt-0.5">Side-by-side coverage comparison with AI recommendation</p>
      </div>

      {activePolicies.length < 2 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <EmptyState icon={Layers} title="Upload two policies" description="You need at least two active policies uploaded to compare them." />
        </div>
      ) : (
        <>
          {/* Policy pickers */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-5 flex items-end gap-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Policy A</label>
              <select
                value={policyIdA}
                onChange={(e) => setPolicyIdA(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
              >
                {activePolicies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Policy B</label>
              <select
                value={policyIdB}
                onChange={(e) => setPolicyIdB(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
              >
                {activePolicies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <button
              onClick={runCompare}
              disabled={loading || !policyIdA || !policyIdB || policyIdA === policyIdB}
              className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-medium transition-colors flex items-center gap-2"
            >
              {loading ? <><RefreshCw size={14} className="animate-spin" /> Comparing…</> : <><Sparkles size={14} /> Compare</>}
            </button>
          </div>
          {policyIdA === policyIdB && (
            <p className="text-xs text-amber-600 mb-4 -mt-2">Pick two different policies to compare.</p>
          )}

          {loading && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10 flex flex-col items-center justify-center gap-2 text-sm text-slate-400">
              <RefreshCw size={18} className="animate-spin" />
              Asking the AI about both policies — this runs several real queries, give it a few seconds…
            </div>
          )}

          {error && (
            <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 mb-4">{error}</div>
          )}

          {!loading && result && (
            <>
              {/* AI Recommendation banner */}
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 mb-5 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Sparkles size={15} className="text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <AiBadge />
                    <span className="text-xs font-semibold text-violet-700">AI Recommendation</span>
                  </div>
                  <p className="text-sm text-violet-800 leading-relaxed">{result.recommendation}</p>
                </div>
              </div>

              {/* Comparison table */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="grid grid-cols-3 border-b border-slate-200">
                  <div className="px-5 py-4 border-r border-slate-100">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Feature</p>
                  </div>
                  <div className="px-5 py-4 border-r border-slate-100">
                    <p className="text-sm font-semibold text-slate-900 leading-tight">{policyA?.name}</p>
                  </div>
                  <div className="px-5 py-4">
                    <p className="text-sm font-semibold text-slate-900 leading-tight">{policyB?.name}</p>
                  </div>
                </div>
                {result.rows.map((row, i) => (
                  <div key={i} className="grid grid-cols-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50 transition-colors">
                    <div className="px-5 py-3.5 border-r border-slate-100">
                      <p className="text-xs font-medium text-slate-600">{row.label}</p>
                    </div>
                    <div className="px-5 py-3.5 border-r border-slate-100">
                      <p className="text-sm text-slate-700 leading-relaxed">{row.answerA}</p>
                    </div>
                    <div className="px-5 py-3.5">
                      <p className="text-sm text-slate-700 leading-relaxed">{row.answerB}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {!loading && !result && !error && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
              <EmptyState icon={Layers} title="Ready to compare" description="Pick two policies above and click Compare to see a real AI-generated side-by-side." />
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ─── AGENT: REVIEW QUEUE ─────────────────────────────────────────────────────

function AgentReviewQueue({
  claims, onSelectClaim,
}: {
  claims: ClaimRecord[]
  onSelectClaim: (c: ClaimRecord) => void
}) {
  const [sortBy, setSortBy] = useState<'confidence' | 'date' | 'amount'>('confidence')
  const [filter, setFilter] = useState<AgentStatus | 'all'>('all')

  const filtered = claims
    .filter((c) => filter === 'all' || c.agentStatus === filter)
    .sort((a, b) => {
      if (sortBy === 'confidence') return a.decision.confidence - b.decision.confidence
      if (sortBy === 'amount') return parseInt(b.amount.replace(/[^\d]/g, '')) - parseInt(a.amount.replace(/[^\d]/g, ''))
      return b.date.localeCompare(a.date)
    })

  const FILTER_OPTIONS: Array<{ value: AgentStatus | 'all'; label: string }> = [
    { value: 'all', label: 'All Claims' },
    { value: 'pending', label: 'Pending' },
    { value: 'under-review', label: 'Under Review' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
  ]

  const stats = {
    total: claims.length,
    flagged: claims.filter((c) => c.decision.confidence < 60).length,
    pending: claims.filter((c) => c.agentStatus === 'pending').length,
    approved: claims.filter((c) => c.agentStatus === 'approved').length,
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Claims Review Queue</h1>
        <p className="text-sm text-slate-500 mt-0.5">Low-confidence claims are prioritized and require human review</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total Claims', value: stats.total, color: 'text-slate-900' },
          { label: 'Flagged (AI <60%)', value: stats.flagged, color: 'text-amber-700' },
          { label: 'Awaiting Review', value: stats.pending, color: 'text-blue-700' },
          { label: 'Approved', value: stats.approved, color: 'text-emerald-700' },
        ].map((s, i) => (
          <div key={i} className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
            <p className="text-xs text-slate-400 font-medium mb-1">{s.label}</p>
            <p className={`text-2xl font-bold font-mono ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filters + Sort */}
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setFilter(opt.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filter === opt.value ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Sort by:</span>
          {(['confidence', 'date', 'amount'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSortBy(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${sortBy === s ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Patient</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Treatment</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Amount</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">AI Decision</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Confidence</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((claim) => (
              <tr
                key={claim.id}
                className="border-b border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer"
                onClick={() => onSelectClaim(claim)}
              >
                <td className="px-4 py-3.5">
                  <div>
                    <p className="font-medium text-slate-900">{claim.patientName}</p>
                    <p className="text-xs text-slate-400">{claim.date}</p>
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  <div>
                    <p className="text-slate-700">{claim.treatment}</p>
                    <p className="text-xs text-slate-400 truncate max-w-[160px]">{claim.hospital}</p>
                  </div>
                </td>
                <td className="px-4 py-3.5 font-mono font-semibold text-slate-800">{claim.amount}</td>
                <td className="px-4 py-3.5">
                  <DecisionBadge type={claim.decision.type} />
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-20">
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${claim.decision.confidence >= 80 ? 'bg-emerald-500' : claim.decision.confidence >= 55 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${claim.decision.confidence}%` }}
                        />
                      </div>
                    </div>
                    <span className={`text-xs font-mono font-semibold ${claim.decision.confidence < 60 ? 'text-red-600' : 'text-slate-600'}`}>
                      {claim.decision.confidence}%
                    </span>
                    {claim.decision.confidence < 60 && (
                      <AlertCircle size={12} className="text-amber-500" />
                    )}
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  <AgentStatusBadge status={claim.agentStatus} />
                </td>
                <td className="px-4 py-3.5">
                  <button className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1 group">
                    Review
                    <ChevronRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <EmptyState icon={ClipboardCheck} title="No claims found" description="No claims match the current filter." />
        )}
      </div>
    </div>
  )
}

// ─── AGENT: CLAIM DETAIL ─────────────────────────────────────────────────────

function AgentClaimDetail({
  claim, onBack, onUpdateClaim,
}: {
  claim: ClaimRecord
  onBack: () => void
  onUpdateClaim: (id: string, updates: Partial<ClaimRecord>) => void
}) {
  const [note, setNote] = useState(claim.agentNote || '')
  const [status, setStatus] = useState<AgentStatus>(claim.agentStatus)
  const [saved, setSaved] = useState(false)

  const handleAction = (action: AgentStatus) => {
    setStatus(action)
    onUpdateClaim(claim.id, { agentStatus: action, agentNote: note })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
          <ArrowLeft size={16} />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Claim Review</h1>
          <p className="text-sm text-slate-500">{claim.id.toUpperCase()} · {claim.policyName}</p>
        </div>
        <div className="ml-auto">
          <AgentStatusBadge status={status} />
        </div>
      </div>

      <div className="grid grid-cols-5 gap-5">
        {/* Left: claim info + AI decision */}
        <div className="col-span-3 space-y-4">
          {/* Patient info */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-700 mb-4">Claim Details</h2>
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: 'Patient Name', value: claim.patientName },
                { label: 'Patient Age', value: `${claim.patientAge} years` },
                { label: 'Treatment', value: claim.treatment },
                { label: 'Claim Amount', value: claim.amount },
                { label: 'Hospital', value: claim.hospital },
                { label: 'Hospital Tier', value: claim.hospitalTier },
                { label: 'Date', value: claim.date },
                { label: 'Policy', value: claim.policyName },
              ].map(({ label, value }) => (
                <div key={label}>
                  <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">{label}</p>
                  <p className="text-sm text-slate-800 mt-0.5 font-medium">{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* AI Decision */}
          <div className="bg-white rounded-xl border border-violet-200 shadow-sm overflow-hidden">
            <div className="bg-violet-50 border-b border-violet-200 px-4 py-3 flex items-center gap-2">
              <AiBadge />
              <span className="text-xs font-semibold text-violet-700">AI Decision</span>
              <span className="ml-auto text-xs text-violet-500 font-mono">{claim.decision.confidence}% confidence</span>
            </div>
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <DecisionBadge type={claim.decision.type} large />
                <div className="text-right">
                  <p className="text-[10px] text-slate-400">Eligible amount</p>
                  <p className="text-xl font-mono font-bold text-slate-900">{claim.decision.coverageAmount}</p>
                </div>
              </div>
              <ConfidenceMeter value={claim.decision.confidence} />
              {claim.flaggedReason && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertCircle size={14} className="text-amber-600 mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-amber-800">{claim.flaggedReason}</p>
                </div>
              )}
              <div>
                <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-1.5">AI Explanation</p>
                <p className="text-sm text-slate-700 leading-relaxed">{claim.decision.explanation}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium mb-2">Cited clauses</p>
                <div className="flex flex-wrap gap-1.5">
                  {claim.decision.clauses.map((c) => (
                    <ClauseChip key={c.id} clause={c} onClick={() => {}} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: agent controls */}
        <div className="col-span-2 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-700 mb-4">Agent Action</h2>
            <div className="space-y-3">
              <button
                onClick={() => handleAction('approved')}
                className={`w-full flex items-center gap-2 px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all ${status === 'approved' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-700'}`}
              >
                <CheckCircle2 size={16} />
                Approve Claim
              </button>
              <button
                onClick={() => handleAction('rejected')}
                className={`w-full flex items-center gap-2 px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all ${status === 'rejected' ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-red-400 hover:text-red-700'}`}
              >
                <XCircle size={16} />
                Reject Claim
              </button>
              <button
                onClick={() => handleAction('under-review')}
                className={`w-full flex items-center gap-2 px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all ${status === 'under-review' ? 'bg-blue-700 border-blue-700 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700'}`}
              >
                <Eye size={16} />
                Request More Docs
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <h2 className="text-sm font-semibold text-slate-700 mb-3">Agent Note</h2>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add reasoning for your decision…"
              rows={4}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all resize-none"
            />
            <button
              onClick={() => { onUpdateClaim(claim.id, { agentNote: note }); setSaved(true); setTimeout(() => setSaved(false), 2000) }}
              className="mt-2 w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              {saved ? <><Check size={14} /> Saved</> : 'Save Note'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── ADMIN: OVERVIEW ──────────────────────────────────────────────────────────

function AdminOverview() {
  const TOPIC_DATA = [
    { label: 'Orthopaedic / Knee', pct: 78, count: 1248 },
    { label: 'Hospitalization', pct: 65, count: 1040 },
    { label: 'Pre-existing Conditions', pct: 52, count: 832 },
    { label: 'Maternity Benefits', pct: 41, count: 656 },
    { label: 'Day Care Procedures', pct: 33, count: 528 },
    { label: 'Exclusions / LASIK', pct: 27, count: 432 },
  ]

  const WEEKLY = [
    { day: 'Mon', queries: 320, confidence: 78 },
    { day: 'Tue', queries: 448, confidence: 82 },
    { day: 'Wed', queries: 512, confidence: 76 },
    { day: 'Thu', queries: 390, confidence: 81 },
    { day: 'Fri', queries: 621, confidence: 79 },
    { day: 'Sat', queries: 284, confidence: 85 },
    { day: 'Sun', queries: 196, confidence: 88 },
  ]
  const maxQ = Math.max(...WEEKLY.map((w) => w.queries))

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Analytics Overview</h1>
        <p className="text-sm text-slate-500 mt-0.5">Platform intelligence metrics · Last 30 days</p>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total Queries', value: '16,024', delta: '+12.4%', icon: MessageSquare, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Avg AI Confidence', value: '79.3%', delta: '+2.1%', icon: Activity, color: 'text-violet-600', bg: 'bg-violet-50' },
          { label: 'Avg Response Time', value: '2.4s', delta: '-0.3s', icon: Clock, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Policies Indexed', value: '3,841', delta: '+284', icon: FileText, color: 'text-amber-600', bg: 'bg-amber-50' },
        ].map((kpi, i) => {
          const Icon = kpi.icon
          return (
            <div key={i} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs text-slate-500 font-medium">{kpi.label}</p>
                <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                  <Icon size={15} className={kpi.color} />
                </div>
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mb-1">{kpi.value}</p>
              <p className={`text-xs font-medium ${kpi.delta.startsWith('-') && kpi.label !== 'Avg Response Time' ? 'text-red-600' : 'text-emerald-600'}`}>
                <TrendingUp size={10} className="inline mr-1" />
                {kpi.delta} vs last month
              </p>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-2 gap-5">
        {/* Weekly query volume */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Weekly Query Volume</h2>
          <div className="flex items-end gap-2 h-32">
            {WEEKLY.map((w, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full flex flex-col justify-end" style={{ height: '96px' }}>
                  <div
                    className="w-full bg-blue-600 rounded-t-sm hover:bg-blue-700 transition-colors"
                    style={{ height: `${(w.queries / maxQ) * 96}px` }}
                    title={`${w.queries} queries`}
                  />
                </div>
                <span className="text-[10px] text-slate-400 font-medium">{w.day}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top query topics */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Top Query Topics</h2>
          <div className="space-y-3">
            {TOPIC_DATA.map((topic, i) => (
              <div key={i}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-700 font-medium">{topic.label}</span>
                  <span className="text-xs font-mono text-slate-500">{topic.count.toLocaleString()}</span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-violet-500 rounded-full" style={{ width: `${topic.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Decision distribution */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">AI Decision Distribution</h2>
          <div className="space-y-3">
            {[
              { label: 'Covered', pct: 58, count: '9,294', color: 'bg-emerald-500' },
              { label: 'Not Covered', pct: 27, count: '4,326', color: 'bg-red-500' },
              { label: 'Insufficient Evidence', pct: 11, count: '1,762', color: 'bg-amber-500' },
              { label: 'Pending Human Review', pct: 4, count: '641', color: 'bg-slate-400' },
            ].map((d, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className={`w-2.5 h-2.5 rounded-full ${d.color} flex-shrink-0`} />
                <div className="flex-1">
                  <div className="flex justify-between mb-0.5">
                    <span className="text-xs text-slate-700">{d.label}</span>
                    <span className="text-xs font-mono text-slate-500">{d.count}</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${d.color}`} style={{ width: `${d.pct}%` }} />
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-500 w-8 text-right">{d.pct}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Confidence distribution */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-slate-800 mb-4">Confidence Score Heatmap</h2>
          <div className="grid grid-cols-7 gap-1">
            {WEEKLY.flatMap((w, wi) =>
              Array.from({ length: 4 }, (_, hi) => {
                const conf = w.confidence + (Math.random() - 0.5) * 20
                const clamped = Math.max(30, Math.min(98, conf))
                const intensity = (clamped - 30) / 68
                return (
                  <div
                    key={`${wi}-${hi}`}
                    className="h-8 rounded-sm transition-opacity"
                    style={{
                      backgroundColor: `rgba(124, 58, 237, ${0.1 + intensity * 0.8})`,
                    }}
                    title={`${Math.round(clamped)}% confidence`}
                  />
                )
              })
            )}
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-[10px] text-slate-400">Low confidence</span>
            <div className="flex gap-0.5">
              {[0.1, 0.3, 0.5, 0.7, 0.9].map((o) => (
                <div key={o} className="w-4 h-2 rounded-sm" style={{ backgroundColor: `rgba(124, 58, 237, ${o})` }} />
              ))}
            </div>
            <span className="text-[10px] text-slate-400">High confidence</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── ADMIN: USERS ─────────────────────────────────────────────────────────────

function AdminUsers() {
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all')
  const [showInvite, setShowInvite] = useState(false)
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'customer' as Role })
  const [toast, setToast] = useState<string | null>(null)
  const [openMenu, setOpenMenu] = useState<string | null>(null)

  const filtered = MOCK_USERS.filter((u) =>
    (roleFilter === 'all' || u.role === roleFilter) &&
    (!search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()))
  )

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault()
    const email = inviteForm.email
    setShowInvite(false)
    setInviteForm({ name: '', email: '', role: 'customer' })
    setToast(`Invitation sent to ${email}`)
    setTimeout(() => setToast(null), 3500)
  }

  // Purple reserved for AI — role badges use blue/slate only
  const roleBadgeClass = (role: Role) =>
    role === 'customer'
      ? 'bg-blue-50 text-blue-700 border border-blue-200'
      : role === 'agent'
      ? 'bg-slate-100 text-slate-700 border border-slate-200'
      : 'bg-slate-800 text-slate-100 border border-slate-700'

  const avatarBg = (role: Role) =>
    role === 'customer' ? 'bg-blue-600' : 'bg-slate-600'

  return (
    <div className="max-w-5xl mx-auto">
      {/* Success toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-slate-900 text-white text-sm px-4 py-3 rounded-xl shadow-lg msg-enter">
          <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
          {toast}
        </div>
      )}

      {/* Invite modal */}
      {showInvite && (
        <div
          className="fixed inset-0 bg-black/30 z-40 flex items-center justify-center p-4"
          onClick={() => setShowInvite(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-6 msg-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                  <UserPlus size={15} className="text-blue-600" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">Invite User</h2>
              </div>
              <button onClick={() => setShowInvite(false)} className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
                <X size={15} className="text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Full Name</label>
                <input
                  type="text"
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                  required
                  placeholder="Ravi Shankar"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Email Address</label>
                <input
                  type="email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  required
                  placeholder="ravi@email.com"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Role</label>
                <select
                  value={inviteForm.role}
                  onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as Role })}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
                >
                  <option value="customer">Customer</option>
                  <option value="agent">Agent</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowInvite(false)}
                  className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
                >
                  <UserPlus size={14} />
                  Send Invite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">User Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">{MOCK_USERS.length} total users across all roles</p>
        </div>
        <button
          onClick={() => setShowInvite(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors"
        >
          <UserPlus size={15} />Invite User
        </button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users…"
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
          />
        </div>
        {(['all', 'customer', 'agent', 'admin'] as const).map((r) => (
          <button
            key={r}
            onClick={() => setRoleFilter(r)}
            className={`px-3 py-2 rounded-lg text-xs font-medium capitalize transition-colors ${roleFilter === r ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}
          >
            {r === 'all' ? 'All Roles' : r}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden" onClick={() => setOpenMenu(null)}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">User</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Role</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Policies</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Joined</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((user) => {
              const initials = user.name.split(' ').map((w) => w[0]).join('').slice(0, 2)
              const menuOpen = openMenu === user.id
              return (
                <tr key={user.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0 ${avatarBg(user.role)}`}>
                        {initials}
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">{user.name}</p>
                        <p className="text-xs text-slate-400">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-medium capitalize ${roleBadgeClass(user.role)}`}>
                      {user.role}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${user.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-500'}`}>
                      {user.status}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-slate-700 text-sm">{user.policies}</td>
                  <td className="px-4 py-3.5 text-slate-500 text-sm">{user.joinDate}</td>
                  <td className="px-4 py-3.5">
                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setOpenMenu(menuOpen ? null : user.id)}
                        className={`p-1.5 rounded-md transition-colors ${menuOpen ? 'bg-slate-100 text-slate-700' : 'hover:bg-slate-100 text-slate-400 hover:text-slate-600'}`}
                      >
                        <MoreVertical size={14} />
                      </button>
                      {menuOpen && (
                        <div className="absolute right-0 top-8 w-44 bg-white rounded-xl border border-slate-200 shadow-lg z-20 overflow-hidden msg-enter">
                          {[
                            { label: 'Edit role', icon: Settings },
                            { label: 'Deactivate user', icon: XCircle },
                            { label: 'Reset password', icon: RefreshCw },
                          ].map(({ label, icon: Icon }) => (
                            <button
                              key={label}
                              onClick={() => setOpenMenu(null)}
                              className="w-full text-left px-4 py-2.5 text-xs text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-2.5"
                            >
                              <Icon size={12} className="text-slate-400" />
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <EmptyState
            icon={Users}
            title={search ? `No users found for "${search}"` : 'No users'}
            description={search ? 'Try a different search term or clear the role filter.' : 'No users match the selected role filter.'}
          />
        )}
      </div>
    </div>
  )
}

// ─── ADMIN: AUDIT LOG ─────────────────────────────────────────────────────────

function AdminAuditLog() {
  const TYPE_ICONS = {
    upload: { icon: Upload, bg: 'bg-blue-50', color: 'text-blue-600' },
    ai: { icon: Sparkles, bg: 'bg-violet-50', color: 'text-violet-600' },
    query: { icon: MessageSquare, bg: 'bg-slate-50', color: 'text-slate-600' },
    review: { icon: Eye, bg: 'bg-amber-50', color: 'text-amber-600' },
    approve: { icon: CheckCircle2, bg: 'bg-emerald-50', color: 'text-emerald-600' },
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Audit Log</h1>
        <p className="text-sm text-slate-500 mt-0.5">Timestamped trail of all platform actions</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {AUDIT_LOGS.map((log, i) => {
          const cfg = TYPE_ICONS[log.type as keyof typeof TYPE_ICONS] || TYPE_ICONS.query
          const Icon = cfg.icon
          return (
            <div key={log.id} className={`flex items-start gap-4 px-5 py-4 ${i < AUDIT_LOGS.length - 1 ? 'border-b border-slate-100' : ''} hover:bg-slate-50 transition-colors`}>
              <div className={`w-8 h-8 rounded-lg ${cfg.bg} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                <Icon size={14} className={cfg.color} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{log.action}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{log.detail}</p>
                  </div>
                  <span className="text-xs text-slate-400 font-mono whitespace-nowrap flex-shrink-0">{log.ts}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">by {log.user}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── BREADCRUMB HELPER ────────────────────────────────────────────────────────

function getBreadcrumb(view: View, selectedPolicy?: Policy | null): string {
  const MAP: Record<View, string> = {
    auth: 'Login',
    'customer-policies': 'My Policies',
    'customer-upload': 'Upload Policy',
    'customer-policy-detail': selectedPolicy?.name || 'Policy Detail',
    'customer-claim-sim': 'Claim Simulator',
    'customer-history': 'Query History',
    'customer-compare': 'Compare Policies',
    'agent-queue': 'Review Queue',
    'agent-claim-detail': 'Claim Detail',
    'admin-overview': 'Analytics',
    'admin-users': 'Users',
    'admin-audit': 'Audit Log',
  }
  return MAP[view] || view
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────

export default function App() {
  const [view, setView] = useState<View>('auth')
  const [user, setUser] = useState<UserAccount | null>(null)
  const [selectedPolicy, setSelectedPolicy] = useState<Policy | null>(null)
  const [selectedClaim, setSelectedClaim] = useState<ClaimRecord | null>(null)
  const [chatSessions, setChatSessions] = useState<Record<string, Message[]>>(INITIAL_CHAT)
  const [policies, setPolicies] = useState<Policy[]>([])
  const [claims, setClaims] = useState<ClaimRecord[]>(MOCK_CLAIMS)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const handleLogin = (u: UserAccount) => {
    setUser(u)
    if (u.role === 'customer') setView('customer-policies')
    else if (u.role === 'agent') setView('agent-queue')
    else setView('admin-overview')
  }

  const handleLogout = () => {
    setUser(null)
    setView('auth')
    setSelectedPolicy(null)
    setSelectedClaim(null)
  }

  const handleSelectPolicy = (p: Policy) => {
    setSelectedPolicy(p)
    setView('customer-policy-detail')
  }

  const handleUploadComplete = (p: Policy) => {
    setPolicies((prev) => [...prev, p])
    setChatSessions((prev) => ({ ...prev, [p.id]: [] }))
    setSelectedPolicy(p)
    setView('customer-policy-detail')
  }

  const handleUpdateChat = (policyId: string, messages: Message[]) => {
    setChatSessions((prev) => ({ ...prev, [policyId]: messages }))
  }

  const handleSelectClaim = (c: ClaimRecord) => {
    setSelectedClaim(c)
    setView('agent-claim-detail')
  }

  const handleUpdateClaim = (id: string, updates: Partial<ClaimRecord>) => {
    setClaims((prev) => prev.map((c) => c.id === id ? { ...c, ...updates } : c))
    if (selectedClaim?.id === id) {
      setSelectedClaim((prev) => prev ? { ...prev, ...updates } : prev)
    }
  }

  if (view === 'auth' || !user) {
    return <AuthScreen onLogin={handleLogin} />
  }

  const isFullscreen = view === 'customer-policy-detail'

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 font-sans">
      <Sidebar
        role={user.role}
        view={view}
        setView={(v) => {
          setView(v)
          if (v !== 'customer-policy-detail') setSelectedPolicy(null)
          if (v !== 'agent-claim-detail') setSelectedClaim(null)
        }}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex flex-col flex-1 overflow-hidden">
        <TopBar user={user} breadcrumb={getBreadcrumb(view, selectedPolicy)} />

        <main className={`flex-1 overflow-hidden ${isFullscreen ? 'flex flex-col' : 'overflow-y-auto'}`}>
          {!isFullscreen && (
            <div className="p-6">
              {view === 'customer-policies' && (
                <CustomerPolicyList
                  policies={policies}
                  onSelectPolicy={handleSelectPolicy}
                  onUpload={() => setView('customer-upload')}
                />
              )}
              {view === 'customer-upload' && (
                <CustomerUpload onComplete={handleUploadComplete} onBack={() => setView('customer-policies')} />
              )}
              {view === 'customer-claim-sim' && (
                <CustomerClaimSim policies={policies} />
              )}
              {view === 'customer-history' && (
                <CustomerHistory policies={policies} />
              )}
              {view === 'customer-compare' && (
                <CustomerCompare policies={policies} />
              )}
              {view === 'agent-queue' && (
                <AgentReviewQueue claims={claims} onSelectClaim={handleSelectClaim} />
              )}
              {view === 'agent-claim-detail' && selectedClaim && (
                <AgentClaimDetail claim={selectedClaim} onBack={() => setView('agent-queue')} onUpdateClaim={handleUpdateClaim} />
              )}
              {view === 'admin-overview' && <AdminOverview />}
              {view === 'admin-users' && <AdminUsers />}
              {view === 'admin-audit' && <AdminAuditLog />}
            </div>
          )}

          {isFullscreen && selectedPolicy && (
            <CustomerPolicyDetail
              policy={selectedPolicy}
              chatSessions={chatSessions}
              onUpdateChat={handleUpdateChat}
              onBack={() => setView('customer-policies')}
            />
          )}
        </main>
      </div>
    </div>
  )
}