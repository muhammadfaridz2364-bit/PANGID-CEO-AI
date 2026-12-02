import { useEffect, useState } from 'react';
import type { Settings } from '../../shared/types';
import { api } from '../api';
import { useStore } from '../store';
import { Badge, Btn, Panel } from '../components/ui';

export default function SettingsPage() {
  const { state, refresh, pushToast } = useStore();
  const [draft, setDraft] = useState<Settings | null>(state?.settings ?? null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (state?.settings && !draft) setDraft(state.settings);
  }, [state?.settings, draft]);

  if (!state || !draft) return null;

  const dirty = JSON.stringify(draft) !== JSON.stringify(state.settings);

  const chooseOutfit = async (outfit: Settings['ceoOutfit']) => {
    setDraft((d) => (d ? { ...d, ceoOutfit: outfit } : d));
    try {
      await api.saveSettings({ ceoOutfit: outfit });
      await refresh();
      pushToast(outfit === 'polo' ? 'Outfit CEO: black polo.' : 'Outfit CEO: oversized hoodie.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.saveSettings(draft);
      await refresh();
      pushToast('Settings disimpan.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid-main">
      <div className="stack">
        <Panel
          title="Simulation"
          subtitle="Kecepatan waktu kantor dan perilaku agent (tidak menghentikan task AI)"
          actions={<Badge tone={draft.paused ? 'warn' : 'success'}>{draft.paused ? 'paused' : 'running'}</Badge>}
        >
          <div className="stack">
            <div>
              <div className="field-label" style={{ marginBottom: 7 }}>
                Simulation speed
              </div>
              <div className="tabs">
                {[1, 2, 4].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    className={`tab ${draft.simulationSpeed === sp ? 'active' : ''}`}
                    onClick={() => setDraft({ ...draft, simulationSpeed: sp as 1 | 2 | 4 })}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
              <p className="field-hint" style={{ marginTop: 6 }}>
                Mempengaruhi kecepatan pergerakan karakter. Jam kantor mengikuti waktu lokal perangkat; pekerjaan AI
                tetap berjalan penuh meski simulasi dipause.
              </p>
            </div>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.paused}
                onChange={(e) => setDraft({ ...draft, paused: e.target.checked })}
              />
              Pause simulasi (agent berhenti berjalan, AI tetap bekerja)
            </label>

            <div className="divider" />

            <div className="field-label">Display</div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.showLabels}
                onChange={(e) => setDraft({ ...draft, showLabels: e.target.checked })}
              />
              Tampilkan nama agent di atas karakter
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.scanlines}
                onChange={(e) => setDraft({ ...draft, scanlines: e.target.checked })}
              />
              Efek scanline CRT pada peta kantor
            </label>
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>
                Tema
              </div>
              <select
                className="select"
                style={{ maxWidth: 220 }}
                value={draft.theme}
                onChange={(e) => setDraft({ ...draft, theme: e.target.value as Settings['theme'] })}
              >
                <option value="dark">Dark (default)</option>
                <option value="midnight">Midnight</option>
              </select>
            </div>

            <div className="divider" />

            <label className="checkbox">
              <input
                type="checkbox"
                checked={draft.audio}
                onChange={(e) => setDraft({ ...draft, audio: e.target.checked })}
              />
              Suara notifikasi (chime sintetis)
            </label>

            <div className="wrap-gap">
              <Btn variant="primary" onClick={() => void save()} disabled={!dirty || saving}>
                {saving ? 'Menyimpan…' : dirty ? 'Simpan settings' : 'Tersimpan'}
              </Btn>
              <Btn onClick={() => setDraft(state.settings)} disabled={!dirty}>
                Batalkan perubahan
              </Btn>
            </div>
          </div>
        </Panel>
      </div>

      <div className="stack">
        <Panel title="Kamera & Performa" subtitle="Kualitas render 3D dan posisi kamera tersimpan otomatis">
          <div className="stack-sm">
            <label className="field-label" htmlFor="quality-select">
              Render quality
            </label>
            <select
              id="quality-select"
              className="select"
              style={{ maxWidth: 220 }}
              value={draft.quality}
              onChange={(e) => setDraft({ ...draft, quality: e.target.value as Settings['quality'] })}
            >
              <option value="auto">Auto (deteksi performa)</option>
              <option value="high">High (shadow + antialias)</option>
              <option value="low">Low (hemat GPU)</option>
            </select>
            <p className="field-hint">
              Auto menurunkan shadow dan resolusi render bila FPS di bawah 30. Kamera (rotasi, zoom, follow, pan)
              tersimpan di database dan dipulihkan saat aplikasi dibuka kembali.
            </p>
            <div className="wrap-gap">
              <Btn onClick={() => window.dispatchEvent(new CustomEvent('pangid:reset-camera'))}>Reset kamera</Btn>
            </div>
          </div>
        </Panel>

        <Panel title="Penampilan CEO" subtitle="PANGID · black polo (default) atau oversized hoodie">
          <div className="stack-sm">
            <div className="tabs">
              <button
                type="button"
                className={`tab ${draft.ceoOutfit === 'polo' ? 'active' : ''}`}
                onClick={() => void chooseOutfit('polo')}
              >
                Black polo
              </button>
              <button
                type="button"
                className={`tab ${draft.ceoOutfit === 'hoodie' ? 'active' : ''}`}
                onClick={() => void chooseOutfit('hoodie')}
              >
                Oversized hoodie
              </button>
            </div>
            <p className="field-hint">
              Karakter CEO 3D memakai polo hitam berkerah, baggy charcoal trousers, dan black loafers dengan low taper
              fade. Pilihan outfit tersimpan dan dipakai di dunia 3D maupun portrait.
            </p>
          </div>
        </Panel>

        <Panel title="Reset Simulasi" subtitle="Mengembalikan PANGID & agent ke posisi awal.">
          <div className="stack-sm">
            <p className="tiny muted">
              Reset hanya menyentuh dunia kantor (posisi karakter). Jam kantor tetap mengikuti waktu lokal; task,
              riwayat chat, settings, dan Company Archive tidak dihapus.
            </p>
            <Btn
              variant="danger"
              onClick={() => {
                if (!window.confirm('Reset simulasi kantor? Posisi karakter akan kembali ke awal.')) return;
                window.dispatchEvent(new CustomEvent('pangid:reset-sim'));
                pushToast('Simulasi kantor direset.', 'success');
              }}
            >
              Reset simulation
            </Btn>
          </div>
        </Panel>

        <Panel title="Data & Penyimpanan" subtitle="Semua state persisten ada di server">
          <dl className="kv">
            <dt>Database</dt>
            <dd className="mono">data/pangid-office.db (SQLite)</dd>
            <dt>Tasks</dt>
            <dd>{state.stats.totalTasks} total</dd>
            <dt>Archive</dt>
            <dd>{state.stats.archiveCount} deliverable</dd>
            <dt>Chat</dt>
            <dd>tersimpan per agent</dd>
            <dt>Token</dt>
            <dd className="mono">
              {(state.stats.tokensIn + state.stats.tokensOut).toLocaleString('id-ID')} terpakai
            </dd>
          </dl>
        </Panel>

        <Panel title="Profil CEO" subtitle="Bio PANGID yang dipakai di prompt AI dan tampilan kantor">
          <div className="stack-sm">
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>
                Bio CEO
              </div>
              <textarea
                className="textarea"
                rows={4}
                value={draft.ceoBio ?? ''}
                onChange={(e) => setDraft((d) => (d ? { ...d, ceoBio: e.target.value } : d))}
                placeholder="Ceritakan siapa Anda, fokus kerja, dan preferensi komunikasi…"
              />
              <p className="field-hint" style={{ marginTop: 6 }}>
                Bio ini disimpan di database dan disertakan ke prompt seluruh agent, sehingga mereka memahami konteks Anda.
              </p>
            </div>
          </div>
        </Panel>

        <Panel title="Tentang" subtitle="PANGID CORPORATION">
          <div className="stack-sm">
            <div>
              <div className="field-label">Perusahaan</div>
              <div>PANGID CORPORATION · AI-Powered Virtual Corporation</div>
            </div>
            <div>
              <div className="field-label">Kantor</div>
              <div>PANGID AI OFFICE</div>
            </div>
            <div>
              <div className="field-label">CEO & Founder</div>
              <div>PANGID</div>
            </div>
            <div>
              <div className="field-label">Agent</div>
              <div className="tiny muted">{state.agents.map((a) => a.name).join(' · ')}</div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
