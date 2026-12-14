import { Stage, Phone, Avatar, Icon, Badge, Count, Roll, States, type Act } from '../../kit'
import './wm.css'

// WorkoutMaxxing's home dashboard, redesigned: frosted glass sheets over a
// dark cyan field, one hero readout per screen.
//
// Story in two beats. The week strip is the control: tapping Thursday re-lights
// the session hero as that day's session (a completed one), and tapping Friday
// brings today back. The hero is the dashboard's one object in every state —
// planned, running, done — so it changes in place rather than being replaced.
//
// The loop needs no hidden reset: the selection simply moves back, so no value
// ever rewinds without a cause.
//
// Real strings: the wordmark, the week's letters and dates, TODAY/YESTERDAY,
// Push/Legs, the focus line, Ready/Completed, the readout, the set line, the
// action, and the two tiles. Everything else is shape.

type Day = 'today' | 'thu' | 'sat'

// `pick` moves the strip's pill at once, as a real control answers a tap;
// `shown` follows a beat later, so the hero reads as the consequence.
type S = { pick: Day; shown: Day }

const START: S = { pick: 'today', shown: 'today' }
const REST = { x: 220, y: 548 }

const CELL = 50
const INDEX: Record<Day, number> = { thu: 3, today: 4, sat: 5 }

const DAYS = [
  { letter: 'M', date: 8, state: 'done' },
  { letter: 'T', date: 9, state: 'done' },
  { letter: 'W', date: 10, state: 'rest' },
  { letter: 'T', date: 11, state: 'done' },
  { letter: 'F', date: 12, state: 'planned' },
  { letter: 'S', date: 13, state: 'planned' },
  { letter: 'S', date: 14, state: 'rest' },
]

const SCENES: Record<
  Day,
  {
    eyebrow: string
    title: string
    focus: string
    status: string
    tone: 'accent' | 'success' | 'neutral'
    mins: number
    meta: string
    action: string
    /** A session still to come is lit; one already logged has its light down. */
    lit: boolean
    /** Only today's session can be started, so only today's action is filled. */
    primary: boolean
  }
> = {
  today: {
    eyebrow: 'Today',
    title: 'Push',
    focus: 'Chest · Triceps · Shoulders',
    status: 'Ready',
    tone: 'accent',
    mins: 48,
    meta: '6 exercises · 18 sets',
    action: 'Start workout',
    lit: true,
    primary: true,
  },
  thu: {
    eyebrow: 'Yesterday',
    title: 'Legs',
    focus: 'Quads · Glutes · Calves',
    status: 'Completed',
    tone: 'success',
    mins: 52,
    meta: '5 exercises · 20 sets',
    action: 'View summary',
    lit: false,
    primary: false,
  },
  sat: {
    eyebrow: 'Tomorrow',
    title: 'Pull',
    focus: 'Back · Biceps · Rear delts',
    status: 'Planned',
    tone: 'neutral',
    mins: 44,
    meta: '6 exercises · 17 sets',
    action: 'View plan',
    lit: true,
    primary: false,
  },
}

// Low in the cell, over the dot: the finger never covers the date it picks
const pick = async (a: Act<S>, n: number, day: Day) => {
  await a.click({ at: `day-${n}`, x: 0.5, y: 0.78 })
  a.put({ pick: day })
  await a.wait(140)
  a.put({ shown: day })
}

const script = async (a: Act<S>) => {
  await a.wait(1150)
  a.mark('pick-thu')
  await pick(a, 3, 'thu')
  await a.wait(2600)

  a.mark('pick-sat')
  await pick(a, 5, 'sat')
  await a.wait(2600)

  // Today again: the selection simply moves back, so nothing rewinds
  a.mark('back-today')
  await pick(a, 4, 'today')
  await a.wait(900)

  await a.move(REST)
  await a.wait(150)
}

export default function WorkoutMaxxingDashboard() {
  return (
    <Stage<S>
      width={440}
      height={580}
      compact={{ below: 440, width: 358, height: 520 }}
      initial={START}
      poster={START}
      script={script}
      theme="dark"
      cursor={{ at: REST, style: 'touch' }}
      className="wm"
    >
      {(s, _rect, layout) => {
        const v = SCENES[s.shown]
        const at = INDEX[s.pick]
        return (
          <>
            <div className="wm-wash" />
            <Phone width={layout === 'compact' ? 326 : 360} className="wm-phone" dark wallpaper={FIELD}>
              <div className="wm-screen">
                <header className="wm-head">
                  <span className="wm-mark">workoutmaxxing</span>
                  <Avatar name="Atharva" size={34} tone="ios" />
                </header>

                <div className="wm-week wm-glass">
                  <span className="wm-week__pill" style={{ transform: `translateX(${at * CELL}px)` }} />
                  {DAYS.map((d, n) => (
                    <span key={d.date} className="wm-day" data-target={`day-${n}`} data-on={n === at || undefined}>
                      <span className="wm-day__letter">{d.letter}</span>
                      <span className="wm-day__date">{d.date}</span>
                      <span className="wm-day__dot" data-state={d.state} />
                    </span>
                  ))}
                </div>

                <section className="wm-hero">
                  <div className="wm-field" data-lit={v.lit || undefined}>
                    <span className="wm-field__lit" />
                    <span className="wm-field__rest" />
                    <span className="wm-hero__eyebrow">
                      <Roll>{v.eyebrow}</Roll>
                    </span>
                    <Badge className="wm-hero__badge" tone={v.tone} dot>
                      <Roll variant="fade">{v.status}</Roll>
                    </Badge>
                    <span className="wm-hero__text">
                      <span className="wm-hero__title">
                        <Roll delay={60}>{v.title}</Roll>
                      </span>
                      <span className="wm-hero__focus">
                        <Roll delay={120}>{v.focus}</Roll>
                      </span>
                    </span>
                  </div>

                  <div className="wm-body wm-glass">
                    <span className="wm-readout">
                      <Count value={v.mins} format={(n) => `${Math.round(n)} MIN`} duration={760} />
                    </span>
                    <span className="wm-meta">
                      <Roll delay={200}>{v.meta}</Roll>
                    </span>
                    <span className="wm-start" data-variant={v.primary ? 'primary' : 'secondary'}>
                      <States
                        value={s.shown}
                        states={{
                          today: (
                            <span className="wm-start__in">
                              <Icon name="play" size={16} filled /> {SCENES.today.action}
                            </span>
                          ),
                          thu: (
                            <span className="wm-start__in" data-plain>
                              {SCENES.thu.action}
                            </span>
                          ),
                          sat: (
                            <span className="wm-start__in" data-plain>
                              {SCENES.sat.action}
                            </span>
                          ),
                        }}
                      />
                    </span>
                  </div>
                </section>

                {/* The dashboard carries on below the fold: the stage crops
                    these tiles under their figures, never through them. */}
                <div className="wm-tiles">
                  <div className="wm-tile wm-glass">
                    <span className="wm-tile__label">Recovery</span>
                    <span className="wm-tile__value">82</span>
                    <span className="wm-tile__bar">
                      <span style={{ width: '82%' }} />
                    </span>
                  </div>
                  <div className="wm-tile wm-glass">
                    <span className="wm-tile__label">Week volume</span>
                    <span className="wm-tile__value">11.8k</span>
                    <span className="wm-tile__bar">
                      <span style={{ width: '64%' }} />
                    </span>
                  </div>
                </div>
              </div>
            </Phone>
          </>
        )
      }}
    </Stage>
  )
}

// The screen's ground: the app's "performance field" in cyan. The orbs sit
// where the sheets sit, so each one has light and colour to blur rather than
// a flat dark panel pretending to be glass.
const FIELD =
  'radial-gradient(68% 24% at 90% 12%, rgba(92, 230, 255, 0.34) 0%, transparent 68%),' +
  'radial-gradient(62% 20% at 2% 27%, rgba(44, 132, 200, 0.28) 0%, transparent 70%),' +
  'radial-gradient(86% 24% at 88% 56%, rgba(48, 176, 226, 0.30) 0%, transparent 74%),' +
  'radial-gradient(78% 24% at 16% 69%, rgba(34, 180, 216, 0.26) 0%, transparent 72%),' +
  'radial-gradient(70% 22% at 98% 83%, rgba(66, 124, 204, 0.24) 0%, transparent 70%),' +
  'linear-gradient(180deg, #06111A 0%, #050C12 55%, #04080C 100%)'
