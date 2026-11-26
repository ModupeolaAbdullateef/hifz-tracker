import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import TipsMarquee from '../../components/TipsMarquee'
import InterestForm from '../../components/InterestForm'
import PublicLayout from '../../components/PublicLayout'
import { getActiveTips } from '../../lib/api'
import { getPublicGroups, type PublicGroup } from '../../hifdh/api'
import { FAQS, HERO, HIGHLIGHTS, LESSONS } from '../../content/home'
import type { Tip } from '../../lib/types'
import { Icon, Panel, type IconName } from '../../ui'

export default function Home() {
  const [tips, setTips] = useState<Tip[]>([])
  const [groups, setGroups] = useState<PublicGroup[] | null>(null)
  const formRef = useRef<HTMLElement>(null)

  useEffect(() => {
    getActiveTips().then(setTips).catch(() => setTips([]))
    getPublicGroups()
      .then((g) => setGroups(Array.isArray(g) ? g : []))
      .catch(() => setGroups([]))
  }, [])

  // The app uses HashRouter, so in-page #anchors would be read as routes: scroll directly instead.
  function scrollToForm() {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const shown: PublicGroup[] =
    groups && groups.length
      ? groups
      : [
          { id: 1, name: 'Brothers', class_days: null, class_time: null },
          { id: 2, name: 'Sisters', class_days: null, class_time: null },
        ]

  return (
    <PublicLayout strip={<TipsMarquee tips={tips} />}>
      <section className="hero">
        <div>
          <p className="hero__eyebrow">{HERO.eyebrow}</p>
          <h1 className="hero__title">{HERO.title}</h1>
          <p className="hero__subtitle">{HERO.subtitle}</p>
          <div className="hero__actions">
            <button type="button" className="btn btn-hl" onClick={scrollToForm}>
              Register interest
            </button>
            <Link to="/record" className="btn btn-onbrand">
              Already enrolled? My record
            </Link>
          </div>
        </div>
        <div className="hero__days">
          <div className="hero__arabic" lang="ar">
            وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ
          </div>
          <span className="eyebrow">Class days</span>
          {shown.map((g) => (
            <div className="dayrow" key={g.id}>
              <i style={{ background: /sister/i.test(g.name) ? '#c79ae0' : 'var(--hl)' }} />
              <div>
                <b>{g.name}</b>
                <span>
                  {g.class_days || 'Days confirmed when you register'}
                  {g.class_time ? ` · ${g.class_time}` : ''}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="grid g4">
          {HIGHLIGHTS.map((h) => (
            <div className="feature" key={h.title}>
              <span className="fi">
                <Icon name={h.icon as IconName} />
              </span>
              <b>{h.title}</b>
              <p>{h.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section grid g2" style={{ alignItems: 'start' }}>
        <Panel title="How the course works">
          <p className="muted" style={{ marginTop: -4 }}>
            Each term runs for 10 weekly classes and follows the same pattern.
          </p>
          <ol className="journey">
            {LESSONS.map((l, i) => (
              <li key={l.when}>
                <span className={`dot ${i === LESSONS.length - 1 ? 'hl' : ''}`}>{i === 0 ? '1' : i === LESSONS.length - 1 ? '10' : '2–9'}</span>
                <div className="step">
                  <span className="eyebrow">{l.when}</span>
                  <b>{l.title}</b>
                  <ul>
                    {l.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="stack">
          <Panel title="Students: your record" accent="info">
            <p>
              Open the <strong>personal link</strong> your teacher sent you and enter your 4-digit PIN. You will see this week’s targets,
              your 10-week record, your revision partner and your progress.
            </p>
            <Link to="/record" className="btn btn-secondary btn-sm">
              How to open my record
            </Link>
          </Panel>
          <Panel title="Questions" flush>
            <ul className="list">
              {FAQS.map((f) => (
                <li key={f.q} className="row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                  <b>{f.q}</b>
                  <span className="muted small">{f.a}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </section>

      <section className="section" ref={formRef}>
        <Panel title="Interested in joining?">
          <p className="muted">Leave your details and the class admin will get back to you with dates and next steps.</p>
          <InterestForm />
        </Panel>
      </section>
    </PublicLayout>
  )
}
