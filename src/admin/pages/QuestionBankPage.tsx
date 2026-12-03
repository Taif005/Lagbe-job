import { useState } from 'react'
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, errorMessage, formatDate } from '../lib'
import { Badge, EmptyState, ErrorBox, FilterSelect, Modal, PageHeader, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { scoreAnswer, type ScoringConcept } from '../../lib/interviewScoring'
import { CATEGORY_LABEL, categoryLabel, DIFFICULTY_LABEL, TYPE_LABEL, type PracticeQuestion } from '../../applicant/practice/data'

type Row = PracticeQuestion & { updated_at: string }

const EMPTY: Omit<Row, 'id' | 'updated_at'> = {
  slug: '', category: 'general', job_role: null, difficulty: 'beginner', question_type: 'hr', question: '',
  concepts: [{ id: 'idea-1', label: '', weight: 2, keywords: [] }], sample_answer: '', explanation: '', tips: [], is_active: true,
}

/** Validate the concepts JSON typed by an admin. */
function parseConcepts(text: string): { concepts: ScoringConcept[] | null; error: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { concepts: null, error: 'Concepts must be valid JSON.' } }
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 15) return { concepts: null, error: 'Concepts must be a list of 1–15 items.' }
  const ids = new Set<string>()
  for (const [i, c] of raw.entries()) {
    const item = c as Partial<ScoringConcept>
    if (!item || typeof item.id !== 'string' || !item.id.trim()) return { concepts: null, error: `Item ${i + 1}: "id" is required.` }
    if (ids.has(item.id)) return { concepts: null, error: `Duplicate id "${item.id}".` }
    ids.add(item.id)
    if (typeof item.label !== 'string' || !item.label.trim()) return { concepts: null, error: `Item ${i + 1}: "label" is required.` }
    if (item.weight !== undefined && (typeof item.weight !== 'number' || item.weight <= 0 || item.weight > 100)) return { concepts: null, error: `Item ${i + 1}: "weight" must be a number between 0 and 100.` }
    if (!Array.isArray(item.keywords) || item.keywords.some((k) => typeof k !== 'string')) return { concepts: null, error: `Item ${i + 1}: "keywords" must be a list of text.` }
  }
  return { concepts: raw as ScoringConcept[], error: '' }
}

export function QuestionBankPage() {
  const admin = useAdmin()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [active, setActive] = useState('all')
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('interview_questions').select('*')
    if (category !== 'all') q = q.eq('category', category)
    if (active !== 'all') q = q.eq('is_active', active === 'active')
    if (cleanSearch(term)) q = q.ilike('question', `%${cleanSearch(term)}%`)
    const { data: rows, error: e } = await q.order('category').order('question').limit(500)
    if (e) throw e
    return (rows ?? []) as Row[]
  }, [term, category, active, admin.refreshKey])

  const toggle = async (r: Row) => {
    setBusyId(r.id)
    try {
      await admin.ensureAdmin()
      const { error: e } = await db().from('interview_questions').update({ is_active: !r.is_active }).eq('id', r.id)
      if (e) throw e
      admin.toast(r.is_active ? 'Question hidden from applicants.' : 'Question is now available to applicants.', 'success')
      admin.notifyChanged()
    } catch (e) { admin.toast(errorMessage(e), 'error') } finally { setBusyId(null) }
  }

  const remove = async (r: Row) => {
    const { confirmed } = await admin.confirm({ title: 'Delete question permanently', message: `Delete “${r.question}”? Every applicant's practice answers and bookmarks for this question are deleted too. To keep history, deactivate it instead.`, confirmLabel: 'Delete', danger: true, requireText: 'DELETE' })
    if (!confirmed) return
    setBusyId(r.id)
    try {
      await admin.ensureAdmin()
      const { error: e } = await db().from('interview_questions').delete().eq('id', r.id)
      if (e) throw e
      admin.toast('Question deleted.', 'success')
      admin.notifyChanged()
    } catch (e) { admin.toast(errorMessage(e), 'error') } finally { setBusyId(null) }
  }

  const cats = [...new Set([...Object.keys(CATEGORY_LABEL), ...(data ?? []).map((q) => q.category)])]

  return (
    <>
      <PageHeader title="Interview question bank" description="Questions used in applicants' Interview Practice. Scoring is keyword coverage (no AI): each question's concepts, synonyms and weights decide the score."
        actions={<button type="button" className="adm-btn adm-btn-primary" onClick={() => setEditing('new')}><Plus size={14} /> New question</button>} />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search questions" value={search} onChange={setSearch} placeholder="Question text…" />
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All categories' }, ...cats.map((c) => ({ value: c, label: categoryLabel(c) }))]} />
          <FilterSelect label="Status" value={active} onChange={setActive} options={[{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Question</th><th className="adm-hide-md">Category</th><th className="adm-hide-sm">Level</th><th className="adm-num adm-hide-sm">Concepts</th><th>Status</th><th className="adm-hide-lg">Updated</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={7} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data ?? []).map((r) => (
                    <tr key={r.id}>
                      <td><button type="button" className="adm-link" onClick={() => setEditing(r)}>{r.question}</button><span className="adm-cell-sub">{r.slug}</span></td>
                      <td className="adm-hide-md">{categoryLabel(r.category)}</td>
                      <td className="adm-hide-sm"><Badge tone="olive">{DIFFICULTY_LABEL[r.difficulty]}</Badge> <Badge>{TYPE_LABEL[r.question_type]}</Badge></td>
                      <td className="adm-num adm-hide-sm">{Array.isArray(r.concepts) ? r.concepts.length : 0}</td>
                      <td>{r.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
                      <td className="adm-hide-lg adm-nowrap">{formatDate(r.updated_at)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === r.id} onClick={() => void toggle(r)}>{r.is_active ? 'Deactivate' : 'Activate'}</button>
                          <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Edit" aria-label="Edit question" onClick={() => setEditing(r)}><Pencil size={14} /></button>
                          <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Delete" aria-label="Delete question" disabled={busyId === r.id} onClick={() => void remove(r)}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.length === 0 && <EmptyState icon={<BookOpen size={20} />} title="No questions found" message="Run supabase/seeds/interview_questions.sql to load the starter question bank, or create a question." />}
          </div>
        )}
      </Panel>
      {editing && <QuestionEditor row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function QuestionEditor({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const admin = useAdmin()
  const base = row ?? { ...EMPTY, id: '', updated_at: '' }
  const [f, setF] = useState({
    slug: base.slug, category: base.category, job_role: base.job_role ?? '', difficulty: base.difficulty, question_type: base.question_type,
    question: base.question, sample_answer: base.sample_answer, explanation: base.explanation ?? '', tips: (base.tips ?? []).join('\n'),
    concepts: JSON.stringify(base.concepts, null, 2), is_active: base.is_active,
  })
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const [trial, setTrial] = useState('')
  const parsed = parseConcepts(f.concepts)
  const trialResult = parsed.concepts ? scoreAnswer(trial || f.sample_answer, parsed.concepts) : null

  const save = async () => {
    if (saving) return
    if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(f.slug)) { setErr('Slug: 3–81 lowercase letters, numbers or hyphens (e.g. "react-hooks-basics").'); return }
    if (f.question.trim().length < 5) { setErr('Enter the question.'); return }
    if (f.sample_answer.trim().length < 10) { setErr('Enter a model answer.'); return }
    if (!/^[a-z0-9_ -]{2,60}$/i.test(f.category)) { setErr('Enter a category key such as "react" (letters, numbers, _ or -).'); return }
    if (!parsed.concepts) { setErr(parsed.error); return }
    setErr('')
    setSaving(true)
    try {
      await admin.ensureAdmin()
      const payload = {
        slug: f.slug, category: f.category.trim(), job_role: f.job_role.trim() || null, difficulty: f.difficulty, question_type: f.question_type,
        question: f.question.trim(), sample_answer: f.sample_answer.trim(), explanation: f.explanation.trim() || null,
        tips: f.tips.split('\n').map((t) => t.trim()).filter(Boolean), concepts: parsed.concepts, is_active: f.is_active,
      }
      const res = row
        ? await db().from('interview_questions').update(payload).eq('id', row.id).select('id').maybeSingle()
        : await db().from('interview_questions').insert({ ...payload, created_by: admin.me.id }).select('id').single()
      if (res.error) throw res.error.code === '23505' ? new Error('That slug is already used by another question.') : res.error
      if (!res.data) throw new Error('The change was not permitted.')
      admin.toast(row ? 'Question updated.' : 'Question created.', 'success')
      admin.notifyChanged()
      onClose()
    } catch (e) { setErr(errorMessage(e)) } finally { setSaving(false) }
  }

  return (
    <Modal open wide title={row ? 'Edit question' : 'New question'} onClose={onClose} footer={<>
      <button type="button" className="adm-btn" onClick={onClose} disabled={saving}>Cancel</button>
      <button type="button" className="adm-btn adm-btn-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save question'}</button>
    </>}>
      <div className="adm-form">
        <div className="adm-form-grid">
          <label className="adm-field adm-field-full"><span>Question *</span><textarea rows={2} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} maxLength={500} /></label>
          <label className="adm-field"><span>Slug (stable id) *</span><input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} maxLength={81} disabled={!!row} /></label>
          <label className="adm-field"><span>Category key *</span><input list="qb-cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} maxLength={60} /><datalist id="qb-cats">{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</datalist></label>
          <label className="adm-field"><span>Job role (optional)</span><input value={f.job_role} onChange={(e) => setF({ ...f, job_role: e.target.value })} maxLength={80} /></label>
          <label className="adm-field"><span>Difficulty</span><select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value as Row['difficulty'] })}>{Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="adm-field"><span>Type</span><select value={f.question_type} onChange={(e) => setF({ ...f, question_type: e.target.value as Row['question_type'] })}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="adm-field adm-field-full"><span>Model answer *</span><textarea rows={5} value={f.sample_answer} onChange={(e) => setF({ ...f, sample_answer: e.target.value })} maxLength={4000} /></label>
          <label className="adm-field adm-field-full"><span>Why this answer works</span><textarea rows={2} value={f.explanation} onChange={(e) => setF({ ...f, explanation: e.target.value })} maxLength={2000} /></label>
          <label className="adm-field adm-field-full"><span>Improvement tips (one per line)</span><textarea rows={3} value={f.tips} onChange={(e) => setF({ ...f, tips: e.target.value })} /></label>
          <label className="adm-field adm-field-full"><span>Concepts (JSON) * — <code>[{'{'}"id", "label", "weight", "keywords": [synonyms…]{'}'}]</code></span>
            <textarea rows={10} className="adm-mono" value={f.concepts} onChange={(e) => setF({ ...f, concepts: e.target.value })} spellCheck={false} aria-invalid={!parsed.concepts} />
            {!parsed.concepts && <span className="adm-field-error">{parsed.error}</span>}
          </label>
        </div>
        <label className="adm-check"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active (visible to applicants)</label>
        <div className="adm-study">
          <strong className="adm-small">Test the keywords</strong>
          <textarea rows={3} value={trial} onChange={(e) => setTrial(e.target.value)} placeholder="Type a sample answer to test. Empty = test the model answer." />
          {trialResult && <span className="adm-small">Score {trialResult.score}% · matched: {trialResult.matched.map((m) => m.label).join(', ') || 'none'} · missing: {trialResult.missing.map((m) => m.label).join(', ') || 'none'}</span>}
          <span className="adm-muted adm-small">The model answer should usually score 100%. If it does not, add the wording it uses as a keyword.</span>
        </div>
        {err && <span className="adm-field-error" role="alert">{err}</span>}
      </div>
    </Modal>
  )
}
