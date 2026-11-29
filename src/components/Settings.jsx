import { useState } from 'react'

const MODES = [
  { id: 'kcal', label: 'Calories', hint: 'Green when you reach the calorie target' },
  { id: 'protein', label: 'Protein', hint: 'Green when you reach the protein target' },
  { id: 'both', label: 'Both', hint: 'Green only when calories AND protein are hit' },
]

export default function Settings({ goals, setGoals, mode, setMode, thresholds, setThresholds }) {
  const [open, setOpen] = useState(false)

  const set = (key, value) => setGoals((g) => ({ ...g, [key]: Math.max(0, +value || 0) }))
  const setT = (key, value) =>
    setThresholds((t) => ({ ...t, [key]: Math.min(0.99, Math.max(0.05, +value || 0.05)) }))

  return (
    <section className="settings-panel">
      <button className="settings-toggle" onClick={() => setOpen((s) => !s)}>
        <span>
          ⚙️ Settings
          <em>
            {goals.kcal} kcal · {goals.protein}g protein target
          </em>
        </span>
        <span className="chev">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <div className="settings-body">
          <div className="sgroup">
            <h3>Daily targets</h3>
            <div className="sgrid">
              <label>
                <span>Calories</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={goals.kcal}
                    onChange={(e) => set('kcal', e.target.value)}
                  />
                  <em>kcal</em>
                </div>
              </label>
              <label>
                <span>Protein</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={goals.protein}
                    onChange={(e) => set('protein', e.target.value)}
                  />
                  <em>g</em>
                </div>
              </label>
              <label>
                <span>Carbs</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={goals.carbs}
                    onChange={(e) => set('carbs', e.target.value)}
                  />
                  <em>g</em>
                </div>
              </label>
              <label>
                <span>Fat</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={goals.fat}
                    onChange={(e) => set('fat', e.target.value)}
                  />
                  <em>g</em>
                </div>
              </label>
            </div>
          </div>

          <div className="sgroup">
            <h3>Green squares mean</h3>
            <div className="mode-picker">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  className={`mode-btn ${mode === m.id ? 'active' : ''}`}
                  onClick={() => setMode(m.id)}
                >
                  <strong>{m.label}</strong>
                  <em>{m.hint}</em>
                </button>
              ))}
            </div>
          </div>

          <div className="sgroup">
            <h3>Shades below target</h3>
            <p className="shint">
              Where the lighter shades sit. Anything under 100% stays lighter than green — green is
              reserved for hitting the target.
            </p>
            <div className="sgrid">
              <label>
                <span>Light shade up to</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="5"
                    max="99"
                    value={Math.round(thresholds.low * 100)}
                    onChange={(e) => setT('low', e.target.value / 100)}
                  />
                  <em>%</em>
                </div>
              </label>
              <label>
                <span>Mid shade up to</span>
                <div className="sinput">
                  <input
                    type="number"
                    min="5"
                    max="99"
                    value={Math.round(thresholds.mid * 100)}
                    onChange={(e) => setT('mid', e.target.value / 100)}
                  />
                  <em>%</em>
                </div>
              </label>
            </div>
          </div>

          <div className="sgroup">
            <h3>Preview</h3>
            <div className="preview-legend">
              <div>
                <i className="cell l0" /> <span>no meals</span>
              </div>
              <div>
                <i className="cell l1" /> <span>under {Math.round(thresholds.low * 100)}%</span>
              </div>
              <div>
                <i className="cell l2" />{' '}
                <span>
                  {Math.round(thresholds.low * 100)}–{Math.round(thresholds.mid * 100)}%
                </span>
              </div>
              <div>
                <i className="cell l3" /> <span>under 100%</span>
              </div>
              <div>
                <i className="cell l4" /> <span>target hit</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
