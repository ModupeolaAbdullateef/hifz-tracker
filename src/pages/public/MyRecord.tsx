import PublicLayout from '../../components/PublicLayout'
import { Icon, PageHead, Panel } from '../../ui'

/** Students open their record from their own personal link, so there is no public name search. */
export default function MyRecord() {
  return (
    <PublicLayout narrow>
      <PageHead eyebrow="Students" title="My Hifdh record" sub="Your own record, on your phone, at any time." />
      <Panel title="How to open it">
        <ol className="journey">
          <li>
            <span className="dot">1</span>
            <div className="step">
              <b>Open your personal link</b>
              <p>Your teacher sent it to you. It stays the same all course, like your old PDF link.</p>
            </div>
          </li>
          <li>
            <span className="dot">2</span>
            <div className="step">
              <b>Enter your 4-digit PIN</b>
              <p>Tick “Remember on this phone” and you will not need it again on that phone.</p>
            </div>
          </li>
          <li>
            <span className="dot hl">
              <Icon name="check" />
            </span>
            <div className="step">
              <b>See this week first</b>
              <p>Your targets, current juz, revision partner, your 10 weeks and how you are doing.</p>
            </div>
          </li>
        </ol>
      </Panel>
      <div className="infobox">
        Lost your link or PIN? Ask your teacher. They can send it again from the portal. Only you can see your own record.
      </div>
    </PublicLayout>
  )
}
