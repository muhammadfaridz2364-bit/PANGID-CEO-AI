import { useEffect, useState, type ReactNode } from 'react';
import type { AgentId, AgentConfig, ProviderId, ProviderStatus } from '../../shared/types';
import { AGENTS } from '../../shared/agents';
import {
  api,
  type AgentRoutingVersion,
  type AgentRoutingVersionSource,
  type StaleAgentModel,
  type StaleDefaultModel,
  type StaleRepairPlan,
  type StaleRoutingReport,
} from '../api';
import { useStore } from '../store';
import { Badge, Btn, Field, Modal, Panel } from '../components/ui';

const STATUS_LABELS: Record<ProviderStatus['status'], string> = {
  connected: 'connected',
  busy: 'busy · key OK',
  testing: 'menguji…',
  failed: 'failed',
  disconnected: 'disconnected',
};

/** Model tanpa biaya token: endpoint :free OpenRouter, router gratis, dan seluruh katalog Groq. */
function isFreeModel(providerId: ProviderId, model: string): boolean {
  return model.endsWith(':free') || model === 'openrouter/free' || providerId === 'groq';
}

function shortModelName(model: string): string {
  if (model === 'openrouter/free') return 'auto gratis';
  return model.replace(/:free$/, '').split('/').pop() ?? model;
}

/** Katalog bawaan saja agar chip tidak memuat embedding/audio/image dari hasil "Muat model". */
function freeChatModels(provider?: ProviderStatus): string[] {
  return provider ? provider.catalog.filter((m) => isFreeModel(provider.id, m)) : [];
}

function FreeModelPicker({
  provider,
  value,
  onPick,
}: {
  provider?: ProviderStatus;
  value: string;
  onPick: (model: string) => void;
}) {
  const models = freeChatModels(provider);
  if (!models.length) return null;
  return (
    <div className="chip-row">
      <span className="tiny muted" style={{ alignSelf: 'center' }}>
        Gratis
      </span>
      {models.map((m) => (
        <button
          key={m}
          type="button"
          className={`chip-btn ${m === value ? 'chip-btn--on' : ''}`}
          onClick={() => onPick(m)}
          aria-pressed={m === value}
          title={`Pakai ${m} — model gratis`}
          style={{ fontSize: 10.5, padding: '4px 8px' }}
        >
          {shortModelName(m)}
        </button>
      ))}
    </div>
  );
}

function ProviderCard({ provider }: { provider: ProviderStatus }) {
  const { state, refresh, pushToast } = useStore();
  const [key, setKey] = useState('');
  const [model, setModel] = useState(provider.model);
  const [models, setModels] = useState(provider.models);
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [manualModel, setManualModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(provider.lastError);
  const statusTone =
    provider.status === 'connected'
      ? 'success'
      : provider.status === 'failed'
        ? 'danger'
        : provider.status === 'busy' || provider.hasKey
          ? 'warn'
          : 'neutral';
  const statusLabel = STATUS_LABELS[provider.status] ?? provider.status;

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const updated = await api.saveProvider(provider.id, {
        apiKey: key.trim() || undefined,
        model,
        baseUrl: provider.builtin ? undefined : baseUrl.trim(),
      });
      const next = updated.find((p) => p.id === provider.id);
      if (next) {
        setModel(next.model);
        setModels(next.models.length ? next.models : models);
      }
      setKey('');
      await refresh();
      pushToast(`Konfigurasi ${provider.label} disimpan.`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    setError(null);
    try {
      const res = await api.testProvider(provider.id, { apiKey: key.trim() || undefined, model });
      if (res.model) {
        setModel(res.model);
        setModels((prev) => (prev.includes(res.model) ? prev : [...prev, res.model]));
      }
      if (res.ok) {
        pushToast(`${provider.label} terhubung · ${res.model} · ${res.latencyMs} ms`, 'success');
      } else if (res.keyValid === 'valid') {
        setError(res.error ?? 'Provider sedang sibuk.');
        pushToast(`${provider.label} sedang sibuk — API key valid, coba lagi sebentar.`, 'info');
      } else {
        setError(res.error ?? 'Tes koneksi gagal.');
        pushToast(`Tes ${provider.label} gagal.`, 'error');
      }
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      pushToast(message, 'error');
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const makeDefault = async () => {
    setBusy('default');
    try {
      await api.saveProvider(provider.id, { model });
      await api.saveSettings({ activeProvider: provider.id, activeModel: model });
      await refresh();
      pushToast(`${provider.label} · ${model} menjadi provider default.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const loadModels = async () => {
    setBusy('models');
    setError(null);
    try {
      const res = await api.listModels(provider.id);
      setModels(res.models);
      if (res.models.length && !res.models.includes(model)) {
        setModel(res.models[0]);
      }
      await refresh();
      pushToast(`${res.models.length} model tersedia untuk ${provider.label}.`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      pushToast(`Gagal memuat daftar model: ${message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const clearKey = async () => {
    if (!window.confirm(`Hapus API key ${provider.label} dari server?`)) return;
    setBusy('clear');
    try {
      await api.clearProviderKey(provider.id);
      await refresh();
      pushToast(`API key ${provider.label} dihapus.`, 'success');
    } finally {
      setBusy(null);
    }
  };

  const addManualModel = async () => {
    const next = manualModel.trim();
    if (!next) return;
    setBusy('model-add');
    setError(null);
    try {
      const updated = await api.addProviderModel(provider.id, next);
      const latest = updated.find((p) => p.id === provider.id);
      if (latest) {
        setModels(latest.models);
        if (!model) setModel(latest.model);
      } else {
        setModels((prev) => (prev.includes(next) ? prev : [...prev, next]));
        if (!model) setModel(next);
      }
      setManualModel('');
      await refresh();
      pushToast(`Model ${next} ditambahkan ke ${provider.label}.`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      pushToast(message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const removeProvider = async () => {
    if (!window.confirm(`Hapus provider ${provider.label} beserta API key dan daftar modelnya?`)) return;
    setBusy('delete');
    try {
      await api.deleteProvider(provider.id);
      await refresh();
      pushToast(`Provider ${provider.label} dihapus.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
      setBusy(null);
    }
  };

  const removeManualModel = async () => {
    if (!model) return;
    const affected = (state?.agentConfigs ?? []).filter(
      (c) => c.model === model && (c.provider === provider.id || (c.provider === null && provider.isActive)),
    ).length;
    const warning = affected
      ? `\n${affected} agent memakai model ini; routing mereka dikembalikan ke default provider.`
      : '';
    if (!window.confirm(`Hapus model manual ${model} dari ${provider.label}?${warning}`)) return;
    setBusy('model-remove');
    setError(null);
    try {
      const updated = await api.deleteProviderModel(provider.id, model);
      const latest = updated.find((p) => p.id === provider.id);
      if (latest) {
        setModels(latest.models);
        setModel(latest.model);
      }
      await refresh();
      pushToast(
        `Model ${model} dihapus dari ${provider.label}${
          affected ? ` · ${affected} routing agent dikembalikan ke default` : ''
        }.`,
        'success',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={`provider-card ${provider.isActive ? 'active' : ''}`}>
      <div className="provider-title">
        <h3>{provider.label}</h3>
        <Badge tone={provider.isActive ? 'info' : 'neutral'}>{provider.isActive ? 'default' : 'cadangan'}</Badge>
        {!provider.builtin && <Badge tone="violet">custom</Badge>}
        <span className="spacer" />
        <Badge tone={statusTone}>{statusLabel}</Badge>
      </div>

      <div className="split-between tiny muted">
        <span>API key</span>
        <span className="mono">{provider.hasKey ? provider.keyMask : 'belum diset'}</span>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <input
          className="input input--mono"
          type={showKey ? 'text' : 'password'}
          placeholder={provider.hasKey ? 'Ganti API key (opsional)' : 'Tempel API key…'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <Btn onClick={() => setShowKey((v) => !v)} title="Tampilkan / sembunyikan input">
          {showKey ? '•••' : '👁'}
        </Btn>
      </div>

      {!provider.builtin && (
        <Field label="Base URL" hint="OpenAI-compatible, mis. https://host/v1 — chat dikirim ke /chat/completions.">
          <input
            className="input input--mono"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://host/v1"
            spellCheck={false}
          />
        </Field>
      )}

      <Field label="Model">
        <input
          className="input input--mono"
          list={`models-${provider.id}`}
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="nama model"
        />
        <datalist id={`models-${provider.id}`}>
          {models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </Field>

      <FreeModelPicker provider={provider} value={model} onPick={setModel} />

              <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input input--mono"
            value={manualModel}
            onChange={(e) => setManualModel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addManualModel();
            }}
            placeholder="Tambah model manual…"
            spellCheck={false}
          />
          <Btn
            onClick={() => void addManualModel()}
            disabled={busy !== null || !manualModel.trim()}
            title="Tambahkan nama model ke provider ini"
          >
            Tambah
          </Btn>
          <Btn
            variant="danger"
            onClick={() => void removeManualModel()}
            disabled={busy !== null || !model}
            title="Hapus model manual dari daftar provider ini"
          >
            Hapus model
          </Btn>
        </div>

      <div className="tiny muted">
        {provider.envKey ? 'API key environment terdeteksi · ' : ''}
        {provider.lastTested ? `terakhir diuji ${new Date(provider.lastTested).toLocaleString('id-ID')} · ` : ''}
        {(provider.tokensIn + provider.tokensOut).toLocaleString('id-ID')} token
      </div>

      {error && (
        <div
          className={`badge badge--${provider.status === 'busy' ? 'warn' : 'danger'}`}
          style={{ whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.5 }}
        >
          {error}
        </div>
      )}

      <div className="wrap-gap">
        <Btn variant="primary" onClick={() => void save()} disabled={busy !== null}>
          Simpan
        </Btn>
        <Btn onClick={() => void test()} disabled={busy !== null || (!provider.hasKey && !key.trim())} icon="play">
          {busy === 'test' ? 'Menguji…' : 'Test connection'}
        </Btn>
        <Btn
          onClick={() => void loadModels()}
          disabled={busy !== null || (!provider.hasKey && !key.trim())}
          title="Ambil daftar model yang tersedia untuk API key ini"
        >
          {busy === 'models' ? 'Memuat…' : 'Muat model'}
        </Btn>
        <Btn onClick={() => void makeDefault()} disabled={busy !== null}>
          Jadikan default
        </Btn>
        {provider.hasKey && (
          <Btn variant="danger" onClick={() => void clearKey()} disabled={busy !== null}>
            Hapus key
          </Btn>
        )}
        {!provider.builtin && (
          <Btn variant="danger" onClick={() => void removeProvider()} disabled={busy !== null}>
            Hapus provider
          </Btn>
        )}
      </div>
    </div>
  );
}

const ROUTING_SOURCE_LABEL: Record<AgentRoutingVersionSource, string> = {
  initial: 'sebelum perubahan',
  edit: 'diubah manual',
  match: 'cocokkan model',
  revert: 'dipulihkan',
  cleanup: 'model dihapus',
};

const ROUTING_SOURCE_TONE = {
  initial: 'neutral',
  edit: 'info',
  match: 'violet',
  revert: 'success',
  cleanup: 'warn',
} as const;

function describeRouting(version: AgentRoutingVersion, providers: ProviderStatus[]): string {
  const label = version.provider ? (providers.find((p) => p.id === version.provider)?.label ?? version.provider) : 'provider default';
  return `${label} · ${version.model || 'model default'} · temp ${version.temperature}`;
}

function formatRoutingDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Riwayat routing model satu agent: setiap perubahan menyimpan snapshot, versi lama bisa dikembalikan. */
function RoutingHistory({
  agentId,
  name,
  current,
  providers,
}: {
  agentId: AgentId;
  name: string;
  current: AgentConfig;
  providers: ProviderStatus[];
}) {
  const { refresh, pushToast } = useStore();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<AgentRoutingVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setError(null);
    api
      .agentRoutingHistory(agentId)
      .then((res) => {
        if (alive) setVersions(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [open, agentId, current.provider, current.model, current.temperature]);

  const restore = async (version: AgentRoutingVersion) => {
    setBusyId(version.id);
    try {
      await api.restoreAgentRouting(agentId, version.id);
      await refresh();
      pushToast(`Routing ${name} dikembalikan ke ${describeRouting(version, providers)}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack-sm">
      <div className="split-between">
        <Btn className="btn--sm" onClick={() => setOpen((v) => !v)}>
          {open ? 'Tutup riwayat' : 'Riwayat perubahan'}
        </Btn>
        {open && <span className="tiny muted">{versions ? `${versions.length} versi` : 'memuat…'}</span>}
      </div>
      {open &&
        (error ? (
          <p className="tiny" style={{ color: '#ff5c6e' }}>
            Gagal memuat riwayat: {error}
          </p>
        ) : versions === null ? (
          <p className="tiny muted">Memuat riwayat…</p>
        ) : versions.length === 0 ? (
          <p className="tiny muted">Belum ada riwayat untuk agent ini.</p>
        ) : (
          versions.map((version) => {
            const sameAsCurrent =
              (version.provider ?? null) === (current.provider ?? null) &&
              version.model === current.model &&
              version.temperature === current.temperature;
            const providerGone = version.provider !== null && !providers.some((p) => p.id === version.provider);
            return (
              <div key={version.id} className="version-row">
                <div className="split-between">
                  <div className="wrap-gap">
                    <Badge tone={ROUTING_SOURCE_TONE[version.source]}>{ROUTING_SOURCE_LABEL[version.source]}</Badge>
                    <span className="tiny muted">{formatRoutingDate(version.savedAt)}</span>
                  </div>
                  <Btn
                    className="btn--sm"
                    variant="primary"
                    disabled={sameAsCurrent || providerGone || busyId !== null}
                    title={providerGone ? 'Provider versi ini sudah tidak ada.' : undefined}
                    onClick={() => void restore(version)}
                  >
                    {busyId === version.id ? 'Memulihkan…' : 'Kembalikan'}
                  </Btn>
                </div>
                <p className="tiny muted" style={{ marginTop: 4 }}>
                  {describeRouting(version, providers)}
                  {sameAsCurrent ? ' · sedang dipakai' : ''}
                  {providerGone ? ' · provider sudah tidak ada' : ''}
                </p>
              </div>
            );
          })
        ))}
    </div>
  );
}

/** Peringatan routing yang perlu diperbaiki sebelum tugas berjalan, beserta tombol perbaikan. */
function RoutingWarning({
  children,
  onRepair,
  disabled,
}: {
  children: ReactNode;
  onRepair: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      className="badge badge--danger"
      style={{
        whiteSpace: 'normal',
        textTransform: 'none',
        lineHeight: 1.5,
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <span style={{ flex: 1 }}>{children}</span>
      <Btn className="btn--sm" onClick={onRepair} disabled={disabled}>
        Perbaiki
      </Btn>
    </div>
  );
}

function RoutingRow({
  config,
  providers,
  stale,
  confirmedLive,
  onRepairStale,
  repairingStale,
}: {
  config: AgentConfig;
  providers: ProviderStatus[];
  /** Hasil "Periksa routing usang": model agent tidak ada di daftar live providernya. */
  stale?: StaleAgentModel;
  /** Model agent ini sudah dipastikan ada di daftar live, walau daftar tersimpan belum memuatnya. */
  confirmedLive?: boolean;
  /** Perbaiki agent ini ke saran model live, seperti "Perbaiki semua". */
  onRepairStale: () => void;
  repairingStale?: boolean;
}) {
  const { refresh, pushToast } = useStore();
  const [provider, setProvider] = useState<ProviderId | ''>(config.provider ?? '');
  const [model, setModel] = useState(config.model);
  const [temperature, setTemperature] = useState(config.temperature);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testInfo, setTestInfo] = useState<{ ok: boolean; text: string; detail?: string } | null>(null);

  // "Cocokkan model" mengubah routing di server lalu me-refresh state; tanpa sinkronisasi ini
  // field tetap menampilkan nilai lama sehingga perubahan tidak terlihat.
  useEffect(() => {
    setProvider(config.provider ?? '');
    setModel(config.model);
    setTemperature(config.temperature);
  }, [config.provider, config.model, config.temperature]);

  const agent = AGENTS.find((a) => a.id === config.agentId)!;
  const effectiveProvider =
    provider === '' ? providers.find((p) => p.isActive) : providers.find((p) => p.id === provider);
  // Routing menggantung: provider sudah dihapus, atau model tidak ada lagi di daftar provider.
  // Ditandai sebelum dipakai agar kegagalan 404 tidak baru ketahuan saat tugas berjalan.
  const providerMissing = provider !== '' && !effectiveProvider;
  // Daftar tersimpan adalah hasil deteksi terakhir dan bisa ketinggalan dari katalog API key ini,
  // jadi model yang sudah dikonfirmasi ada di daftar live bukan routing menggantung.
  const modelMissing =
    !!model && !!effectiveProvider && !effectiveProvider.models.includes(model) && !confirmedLive;
  // Routing usang dari daftar live didahulukan atas dugaan dari daftar tersimpan: model yang
  // tidak ada di daftar tersimpan justru kasus utama routing usang. Provider yang sudah hilang
  // tetap ditandai menggantung karena masalahnya berbeda.
  const staleModel = providerMissing ? undefined : stale;
  const dangling = providerMissing || (modelMissing && !staleModel);

  const save = async () => {
    setSaving(true);
    try {
      await api.saveAgentConfig(config.agentId as AgentId, {
        provider: provider === '' ? null : (provider as ProviderId),
        model,
        temperature,
      });
      await refresh();
      pushToast(`Routing model ${agent.name} disimpan.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  // Kosongkan model agar agent kembali ke default provider; provider ikut dikosongkan bila
  // provider lama sudah tidak ada. Hanya untuk routing menggantung — routing usang diperbaiki ke
  // model pengganti live supaya tidak jatuh ke model default yang mungkin ikut usang.
  const repair = async (nextProvider: ProviderId | '', nextTemperature: number) => {
    setSaving(true);
    try {
      await api.saveAgentConfig(config.agentId as AgentId, {
        provider: nextProvider === '' ? null : nextProvider,
        model: '',
        temperature: nextTemperature,
      });
      await refresh();
      pushToast(`Routing ${agent.name} dikembalikan ke default provider.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const testModel = async () => {
    if (!effectiveProvider || !model) return;
    setTesting(true);
    setTestInfo(null);
    try {
      const res = await api.testProviderModel(effectiveProvider.id, model);
      setTestInfo(
        res.ok
          ? { ok: true, text: `bisa dipakai · ${res.latencyMs} ms`, detail: res.reply }
          : { ok: false, text: 'tidak bisa dipakai', detail: res.error },
      );
    } catch (err) {
      setTestInfo({ ok: false, text: 'gagal diuji', detail: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="panel" style={{ background: 'rgba(10,16,27,0.7)' }}>
      <div className="panel-body" style={{ display: 'grid', gap: 9 }}>
        <div className="split-between">
          <strong style={{ color: agent.color, fontSize: 12.5 }}>{agent.name}</strong>
          <span className="tiny muted">{agent.role}</span>
        </div>
        {dangling && (
          <RoutingWarning
            onRepair={() => void repair(providerMissing ? '' : provider, temperature)}
            disabled={saving}
          >
            Routing menggantung —{' '}
            {providerMissing
              ? `provider ${config.provider} sudah tidak ada`
              : `model ${config.model} tidak ada di daftar ${effectiveProvider?.label}`}
            . Tugas agent ini akan gagal saat model dipanggil.
          </RoutingWarning>
        )}
        {staleModel && (
          <RoutingWarning
            onRepair={onRepairStale}
            disabled={saving || repairingStale || !staleModel.suggestion}
          >
            Routing usang — model {staleModel.model} tidak ada lagi di daftar live {staleModel.providerLabel}.
            Tugas agent ini akan gagal saat model dipanggil.
            {staleModel.suggestion
              ? ` Perbaiki menggantinya ke ${staleModel.suggestion}.`
              : ' Pilih model lain di kolom Model.'}
          </RoutingWarning>
        )}
        <div className="grid-3" style={{ gap: 8 }}>
          <Field label="Provider">
            <select
              className="select"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value as ProviderId | '');
                // Model terikat ke provider; kosongkan agar tidak tersisa model provider lama.
                setModel('');
                setTestInfo(null);
              }}
            >
              <option value="">Ikuti default</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Model">
            <input
              className="input input--mono"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestInfo(null);
              }}
              placeholder="default"
              style={{ fontSize: 11 }}
            />
          </Field>
          <Field label="Temperature">
            <input
              className="input"
              type="number"
              min={0}
              max={1.5}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </Field>
        </div>
        <FreeModelPicker
          provider={effectiveProvider}
          value={model}
          onPick={(next) => {
            // Model gratis terikat ke providernya — pin provider agar routing tidak salah saat default berubah.
            if (effectiveProvider) setProvider(effectiveProvider.id);
            setModel(next);
          }}
        />
        <div className="wrap-gap" style={{ alignItems: 'center' }}>
          <span className="tiny muted" style={{ flex: '1 1 160px' }}>
            Kosongkan model untuk memakai default provider.
          </span>
          <div className="wrap-gap" style={{ marginLeft: 'auto' }}>
            <Btn
              className="btn--sm"
              onClick={() => void testModel()}
              disabled={testing || saving || !effectiveProvider || !model}
              title={
                !model
                  ? 'Isi model dulu untuk menguji.'
                  : !effectiveProvider
                    ? 'Provider agent ini belum dipilih.'
                    : `Uji ${model} tanpa mengubah status provider`
              }
            >
              {testing ? 'Menguji…' : 'Uji model'}
            </Btn>
            <Btn className="btn--sm" onClick={() => void save()} disabled={saving}>
              Simpan
            </Btn>
          </div>
        </div>
        {testInfo && (
          <p className="tiny" style={{ margin: 0, color: testInfo.ok ? '#3ef2a4' : '#ff5c6e' }} title={testInfo.detail}>
            {testInfo.ok ? '✓ Model ' : '✗ Model '}
            {testInfo.text}
            {testInfo.detail ? ` — ${testInfo.detail.slice(0, 140)}` : ''}
          </p>
        )}
        <RoutingHistory agentId={config.agentId} name={agent.name} current={config} providers={providers} />
      </div>
    </div>
  );
}

function AddProviderForm({ onClose }: { onClose: () => void }) {
  const { refresh, pushToast } = useStore();
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!label.trim() || !baseUrl.trim() || !apiKey.trim()) {
      setError('Nama provider, base URL, dan API key wajib diisi.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createProvider({
        label: label.trim(),
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        model: model.trim() || undefined,
      });
      let detected: number | null = null;
      let detectionError = '';
      try {
        const listed = await api.listModels(created.id);
        detected = listed.models.length;
      } catch (err) {
        detectionError = err instanceof Error ? err.message : String(err);
      }
      await refresh();
      onClose();
      if (detected === null) {
        pushToast(
          `${label.trim()} ditambahkan, tetapi deteksi model gagal: ${detectionError}`,
          'info',
        );
      } else {
        pushToast(`${label.trim()} ditambahkan · ${detected} model terdeteksi.`, 'success');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="provider-card" style={{ borderColor: 'rgba(180,121,255,0.4)' }}>
      <div className="provider-title">
        <h3>Tambah provider OpenAI-compatible</h3>
        <span className="spacer" />
        <Badge tone="violet">baru</Badge>
      </div>
      <Field label="Nama provider">
        <input
          className="input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="mis. DeepInfra, Together, Ollama lokal"
          maxLength={60}
        />
      </Field>
      <Field label="Base URL" hint="Tanpa /chat/completions. Contoh: https://api.deepinfra.com/v1/openai">
        <input
          className="input input--mono"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="https://host/v1"
          spellCheck={false}
        />
      </Field>
      <Field label="API key" hint="Disimpan di SQLite server dan tidak pernah dikirim balik ke browser.">
        <input
          className="input input--mono"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="Tempel API key…"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <Field label="Model awal (opsional)" hint="Boleh dikosongkan — daftar model akan dideteksi dari GET /models.">
        <input
          className="input input--mono"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="mis. meta-llama/Meta-Llama-3.1-8B-Instruct"
          spellCheck={false}
        />
      </Field>
      {error && (
        <div className="badge badge--danger" style={{ whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.5 }}>
          {error}
        </div>
      )}
      <div className="wrap-gap">
        <Btn variant="primary" onClick={() => void submit()} disabled={busy}>
          {busy ? 'Menambahkan…' : 'Tambah provider'}
        </Btn>
        <Btn onClick={onClose} disabled={busy}>
          Batal
        </Btn>
      </div>
    </div>
  );
}

export default function AISettings() {
  const { state, refresh, pushToast } = useStore();
  const [adding, setAdding] = useState(false);
  const [matching, setMatching] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // Pratinjau "Cocokkan model": daftar perubahan ditampilkan dulu, routing baru ditimpa
  // setelah pengguna menekan Terapkan.
  const [preview, setPreview] = useState<{
    changes: { agentId: AgentId; name: string; model: string; previous: string }[];
    skipped: number;
    overwrite: boolean;
    models: string[];
    modelsSource: 'live' | 'detected';
    modelsNote: string;
  } | null>(null);
  // Paket "Cocokkan model" terakhir; tombol batal ditampilkan selama masih ada agent yang
  // belum diubah setelah pencocokan itu.
  const [lastRun, setLastRun] = useState<{
    runId: string;
    savedAt: string;
    total: number;
    applicable: number;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);
  // Hasil pemeriksaan routing usang terhadap daftar model live. Tidak disimpan otomatis:
  // pemeriksaan memanggil API provider, jadi hanya berjalan saat tombolnya ditekan.
  const [staleReport, setStaleReport] = useState<StaleRoutingReport | null>(null);
  const [checkingStale, setCheckingStale] = useState(false);
  const [repairingDefault, setRepairingDefault] = useState<ProviderId | null>(null);
  const [staleRepairPreview, setStaleRepairPreview] = useState(false);
  const [repairingStaleAll, setRepairingStaleAll] = useState(false);
  // Agent yang sedang diperbaiki lewat tombol "Perbaiki" di peringatan routing usang.
  const [repairingStaleAgent, setRepairingStaleAgent] = useState<AgentId | null>(null);
  // Hasil uji model per agent di tabel pratinjau (kunci: agentId).
  const [modelTests, setModelTests] = useState<
    Record<string, { status: 'testing' | 'ok' | 'fail'; text: string; detail?: string }>
  >({});
  // Hasil uji model pengganti di pratinjau perbaikan routing usang (kunci: `agent:<id>` /
  // `default:<provider>`, sama dengan kunci item pratinjau).
  const [staleRepairTests, setStaleRepairTests] = useState<
    Record<string, { status: 'testing' | 'ok' | 'fail'; text: string; detail?: string }>
  >({});
  // Terapkan hanya pengganti yang sudah diuji dan berhasil, sehingga model yang gagal uji tidak ikut.
  const [onlyTestedStaleRepairs, setOnlyTestedStaleRepairs] = useState(false);
  // Ringkasan routing dipakai sebagai dependensi: array config berubah identitas pada setiap
  // polling `/api/state`, dan itu memicu permintaan ulang terus-menerus tanpa perlu.
  const routingSignature = state
    ? state.agentConfigs.map((c) => `${c.agentId}:${c.provider ?? ''}:${c.model}:${c.temperature}`).join('|')
    : '';
  // Pemeriksaan juga mencakup model default provider, jadi perubahan model provider atau model
  // aktif ikut membatalkan hasilnya — bukan hanya perubahan routing agent.
  const healthSignature = state
    ? `${routingSignature}|${state.providers.map((p) => `${p.id}:${p.model}`).join(',')}|${state.settings.activeModel ?? ''}`
    : '';
  useEffect(() => {
    let alive = true;
    api
      .lastRoutingRun()
      .then((res) => {
        if (alive) setLastRun(res.run);
      })
      .catch(() => {
        if (alive) setLastRun(null);
      });
    return () => {
      alive = false;
    };
  }, [routingSignature]);
  // Hasil "Periksa routing usang" hanya berlaku untuk routing dan model default saat diperiksa.
  // Begitu salah satunya berubah (simpan manual, cocokkan model, pulihkan riwayat, ganti model
  // provider), badge lama harus hilang agar tidak menunjuk model yang sudah tidak dipakai.
  useEffect(() => {
    setStaleReport(null);
    setStaleRepairPreview(false);
    // Hasil uji mengacu ke pengganti dari pemeriksaan lama; jangan dipakai untuk paket baru.
    setStaleRepairTests({});
  }, [healthSignature]);
  if (!state) return null;
  const active = state.providers.find((p) => p.isActive);
  const staleIssueCount = (staleReport?.stale.length ?? 0) + (staleReport?.staleDefaults.length ?? 0);
  // Rencana yang ditampilkan di pratinjau dan dikirim apa adanya saat "Terapkan semua": paket yang
  // diterapkan sama persis dengan yang disetujui, walau daftar live provider sudah berubah. Model
  // default provider diganti di pengaturannya, jadi agent tanpa model sendiri tetap ikut default.
  const staleRepairPlan: StaleRepairPlan = {
    agents: (staleReport?.stale ?? [])
      .filter((s) => s.suggestion)
      .map((s) => ({ agentId: s.agentId, provider: s.provider, model: s.suggestion })),
    defaults: (staleReport?.staleDefaults ?? [])
      .filter((d) => d.suggestion)
      .map((d) => ({ provider: d.provider, model: d.suggestion })),
  };
  const stalePlanSize = staleRepairPlan.agents.length + staleRepairPlan.defaults.length;
  const staleRepairItems = [
    ...staleRepairPlan.agents.map((repair) => {
      const entry = staleReport?.stale.find((s) => s.agentId === repair.agentId);
      return {
        key: `agent:${repair.agentId}`,
        provider: repair.provider,
        model: repair.model,
        label: `${AGENTS.find((a) => a.id === repair.agentId)?.name ?? repair.agentId} · ${
          entry?.providerLabel ?? repair.provider
        } · ${entry?.model ?? ''} → ${repair.model}`,
      };
    }),
    ...staleRepairPlan.defaults.map((repair) => {
      const entry = staleReport?.staleDefaults.find((d) => d.provider === repair.provider);
      return {
        key: `default:${repair.provider}`,
        provider: repair.provider,
        model: repair.model,
        label: `Model default ${entry?.providerLabel ?? repair.provider} · ${entry?.model ?? ''} → ${
          repair.model
        } (${entry?.agents.length ?? 0} agent tetap mengikuti default)`,
      };
    }),
  ];
  // Paket yang akan dikirim: seluruh pratinjau, atau hanya pengganti yang lolos uji bila opsi itu
  // dipilih. Uji hanya dijalankan untuk pengganti yang memang ditampilkan di pratinjau ini.
  const staleRepairSelection: StaleRepairPlan = onlyTestedStaleRepairs
    ? {
        agents: staleRepairPlan.agents.filter(
          (repair) => staleRepairTests[`agent:${repair.agentId}`]?.status === 'ok',
        ),
        defaults: staleRepairPlan.defaults.filter(
          (repair) => staleRepairTests[`default:${repair.provider}`]?.status === 'ok',
        ),
      }
    : staleRepairPlan;
  const staleApplySize = staleRepairSelection.agents.length + staleRepairSelection.defaults.length;

  // Uji satu model pengganti lewat endpoint yang sama dengan "Uji model" (tidak mengubah status
  // provider maupun pesan error-nya).
  const testStaleReplacement = async (key: string, providerId: ProviderId, replacement: string) => {
    setStaleRepairTests((prev) => ({ ...prev, [key]: { status: 'testing', text: 'Menguji…' } }));
    try {
      const res = await api.testProviderModel(providerId, replacement);
      setStaleRepairTests((prev) => ({
        ...prev,
        [key]: res.ok
          ? { status: 'ok', text: `OK · ${res.latencyMs} ms`, detail: res.reply }
          : { status: 'fail', text: 'Gagal', detail: res.error },
      }));
    } catch (err) {
      setStaleRepairTests((prev) => ({
        ...prev,
        [key]: { status: 'fail', text: 'Gagal', detail: err instanceof Error ? err.message : String(err) },
      }));
    }
  };

  const loadPreview = async (overwrite: boolean) => {
    if (!active) return;
    if (!active.hasKey) {
      pushToast('Hubungkan API key provider default dulu, lalu cocokkan model.', 'error');
      return;
    }
    setPreviewing(true);
    try {
      const res = await api.matchAgentModels({ provider: active.id, overwrite, dryRun: true });
      setPreview({
        changes: res.changes,
        skipped: res.skipped,
        overwrite,
        models: res.models,
        modelsSource: res.modelsSource,
        modelsNote: res.modelsNote,
      });
      setModelTests({});
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setPreviewing(false);
    }
  };

  const applyMatch = async () => {
    if (!active || !preview) return;
    setMatching(true);
    try {
      const res = await api.matchAgentModels({ provider: active.id, overwrite: preview.overwrite });
      await refresh();
      setPreview(null);
      if (!res.changes.length) {
        pushToast(
          res.skipped
            ? `Tidak ada perubahan: ${res.skipped} agent memakai model pilihannya sendiri.`
            : 'Model agent sudah cocok dengan kebutuhan masing-masing.',
          'info',
        );
        return;
      }
      pushToast(`${res.changes.length} agent dicocokkan ke ${active.label}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setMatching(false);
    }
  };

  const testPreviewModel = async (agentId: AgentId, model: string) => {
    if (!active) return;
    setModelTests((prev) => ({ ...prev, [agentId]: { status: 'testing', text: 'Menguji…' } }));
    try {
      const res = await api.testProviderModel(active.id, model);
      setModelTests((prev) => ({
        ...prev,
        [agentId]: res.ok
          ? { status: 'ok', text: `OK · ${res.latencyMs} ms`, detail: res.reply }
          : { status: 'fail', text: 'Gagal', detail: res.error },
      }));
    } catch (err) {
      setModelTests((prev) => ({
        ...prev,
        [agentId]: { status: 'fail', text: 'Gagal', detail: err instanceof Error ? err.message : String(err) },
      }));
    }
  };

  const undoMatch = async () => {
    if (!lastRun) return;
    setUndoing(true);
    try {
      const res = await api.undoAgentModelMatch({ runId: lastRun.runId });
      await refresh();
      setLastRun(res.run);
      const skipped = res.skipped.length;
      // "dikembalikan" = kembali ke routing sebelumnya; "direset" = belum pernah punya routing
      // sendiri sehingga dikosongkan agar mengikuti provider default. Dua hal berbeda.
      const done = [
        res.restored.length ? `${res.restored.length} agent dikembalikan` : '',
        res.reset.length ? `${res.reset.length} agent direset ke routing kosong (mengikuti provider default)` : '',
        res.defaultsRestored.length ? `${res.defaultsRestored.length} model default provider dikembalikan` : '',
      ].filter(Boolean);
      if (!done.length) {
        pushToast(
          skipped
            ? `Tidak ada yang dikembalikan: ${skipped} agent sudah diubah manual setelah pencocokan.`
            : 'Tidak ada agent yang bisa dikembalikan.',
          'info',
        );
        return;
      }
      pushToast(
        `${done.join(' · ')}${skipped ? ` · ${skipped} dilewati karena sudah diubah manual` : ''}.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setUndoing(false);
    }
  };

  const applyStaleRepair = async () => {
    // Rencana dari pratinjau dikirim apa adanya; server tidak memeriksa ulang daftar live sehingga
    // perubahan katalog provider sejak pratinjau tidak mengubah paket.
    if (!staleApplySize) return;
    setRepairingStaleAll(true);
    try {
      const res = await api.repairStaleRouting({ plan: staleRepairSelection });
      await refresh();
      setLastRun(res.run);
      setStaleRepairPreview(false);
      setStaleReport(null);
      const parts = [
        res.repaired ? `${res.repaired} routing agent diperbaiki` : '',
        res.defaultsRepaired ? `${res.defaultsRepaired} model default provider diganti` : '',
      ].filter(Boolean);
      pushToast(
        `${parts.join(' · ') || 'Tidak ada perubahan'}${res.run ? ' · bisa dibatalkan sebagai satu paket' : ''}.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setRepairingStaleAll(false);
    }
  };

  // "Perbaiki" pada satu agent memakai saran live yang sama dengan "Perbaiki semua". Model lama
  // tidak dikosongkan: agent tanpa model sendiri justru jatuh ke model default provider yang bisa
  // ikut usang. Perubahannya tetap satu paket agar "Batalkan pencocokan ini" berlaku.
  const repairStaleAgent = async (agentId: AgentId) => {
    setRepairingStaleAgent(agentId);
    try {
      const res = await api.repairStaleRouting({ agentId });
      await refresh();
      setLastRun(res.run);
      const name = AGENTS.find((agent) => agent.id === agentId)?.name ?? agentId;
      const repair = res.repairs.find((row) => row.agentId === agentId);
      if (!repair) {
        pushToast(
          `Belum ada model pengganti untuk ${name} di daftar live provider. Muat model provider lalu periksa ulang.`,
          'info',
        );
        return;
      }
      pushToast(`Routing ${name} diperbaiki ke ${repair.model}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setRepairingStaleAgent(null);
    }
  };

  // Model default dipakai semua agent tanpa model sendiri, jadi perbaikannya mengubah konfigurasi
  // provider (dan model aktif bila provider itu yang default) ke model live yang disarankan.
  const repairDefault = async (entry: StaleDefaultModel) => {
    if (!entry.suggestion) return;
    setRepairingDefault(entry.provider);
    try {
      await api.saveProvider(entry.provider, { model: entry.suggestion });
      if (active?.id === entry.provider) await api.saveSettings({ activeModel: entry.suggestion });
      await refresh();
      pushToast(`Model default ${entry.providerLabel} diganti ke ${entry.suggestion}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setRepairingDefault(null);
    }
  };

  const checkStale = async () => {
    setCheckingStale(true);
    try {
      const res = await api.checkStaleRouting();
      setStaleReport(res);
      setStaleRepairTests({});
      const unverified = res.unknown.length;
      const problems: string[] = [];
      if (res.stale.length) {
        problems.push(`${res.stale.length} agent memakai model yang tidak ada lagi di daftar live provider`);
      }
      if (res.staleDefaults.length) {
        problems.push(`${res.staleDefaults.length} model default provider tidak tersedia`);
      }
      if (problems.length) {
        pushToast(
          `${problems.join(' · ')}.` + (unverified ? ` ${unverified} provider tidak bisa diperiksa.` : ''),
          'error',
        );
      } else if (unverified) {
        pushToast(
          `Tidak ada model usang yang terdeteksi, tetapi ${unverified} provider tidak bisa diperiksa.`,
          'info',
        );
      } else {
        pushToast(`Semua ${res.checked} model agent masih tersedia di provider.`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setCheckingStale(false);
    }
  };

  return (
    <div className="stack">
      <Panel
        title="AI Provider"
        subtitle="Provider bawaan plus endpoint OpenAI-compatible kustom. API key disimpan di server (SQLite) dan tidak pernah dikirim ke browser."
        actions={
          <Btn variant="soft" icon="plus" onClick={() => setAdding((v) => !v)}>
            Tambah provider
          </Btn>
        }
      >
        <div className="stack-sm">
          <div className="split-between">
            <div className="split">
              <span
                className="status-dot"
                style={{
                  background: active?.status === 'connected' ? '#3ef2a4' : active?.hasKey ? '#ffd24a' : '#ff5c6e',
                }}
              />
              <span className="tiny">
                Provider default: <strong>{active?.label ?? '—'}</strong> · model <strong>{active?.model ?? '—'}</strong>
              </span>
            </div>
            <Badge
              tone={
                active?.status === 'connected'
                  ? 'success'
                  : active?.status === 'failed'
                    ? 'danger'
                    : active?.hasKey
                      ? 'warn'
                      : 'danger'
              }
            >
              {active?.status === 'connected'
                ? 'connected'
                : active?.status === 'busy'
                  ? 'key OK · provider sibuk'
                  : active?.status === 'testing'
                    ? 'menguji…'
                    : active?.status === 'failed'
                      ? 'gagal diuji'
                      : active?.hasKey
                        ? 'belum diuji'
                        : 'disconnected'}
            </Badge>
          </div>
          <p className="tiny muted">
            Alternatif: set environment variable <code>GEMINI_API_KEY</code>, <code>OPENAI_API_KEY</code>,{' '}
            <code>OPENROUTER_API_KEY</code>, atau <code>GROQ_API_KEY</code> sebelum menjalankan server. Aplikasi tidak
            akan menampilkan jawaban AI palsu bila provider belum terhubung.
          </p>
          <p className="tiny muted">
            Gratis: OpenRouter <code>:free</code>, Groq, dan Gemini Flash lewat kuota Google AI Studio — tetap butuh
            API key provider.
          </p>
          <p className="tiny muted">
            Provider kustom memakai format OpenAI-compatible: model dideteksi dari <code>GET /models</code> dan chat
            dikirim ke <code>/chat/completions</code>. Model juga bisa ditambahkan manual per provider.
          </p>
        </div>
      </Panel>

      <div className="grid-2">
        {adding && <AddProviderForm onClose={() => setAdding(false)} />}
        {state.providers.map((p) => (
          <ProviderCard key={p.id} provider={p} />
        ))}
      </div>

      <Panel
        title="Agent Model Configuration"
        subtitle={
          'Atur provider & model spesifik untuk tiap agent (opsional). "Cocokkan model" memilihkan model yang sesuai kebutuhan tiap agent dari provider default.'
        }
        actions={
          <div className="wrap-gap">
            <Btn
              variant="soft"
              onClick={() => void checkStale()}
              disabled={checkingStale || matching || previewing}
              title="Bandingkan model tiap agent dengan daftar model live provider yang dipakainya"
            >
              {checkingStale ? 'Memeriksa…' : 'Periksa routing usang'}
            </Btn>
            <Btn variant="soft" onClick={() => void loadPreview(true)} disabled={matching || previewing}>
              {previewing ? 'Menghitung…' : 'Cocokkan model'}
            </Btn>
          </div>
        }
      >
        {staleReport && (
          <div className="wrap-gap" style={{ alignItems: 'center', marginBottom: 12 }}>
            <span className="tiny muted">
              Pemeriksaan {formatRoutingDate(staleReport.checkedAt)} · {staleReport.checked} model dibandingkan ke daftar
              live
              {staleReport.stale.length ? ` · ${staleReport.stale.length} agent usang` : ''}
              {staleReport.staleDefaults.length ? ` · ${staleReport.staleDefaults.length} model default usang` : ''}
              {!staleReport.stale.length && !staleReport.staleDefaults.length ? ' · semua tersedia' : ''}
              {staleReport.skipped ? ` · ${staleReport.skipped} agent dilewati` : ''}
            </span>
            {staleReport.unknown.length > 0 && (
              <span
                className="tiny"
                style={{ color: '#ffd24a' }}
                title={staleReport.unknown.map((u) => `${u.providerLabel}: ${u.reason}`).join('\n')}
              >
                {staleReport.unknown.length} provider tidak bisa diperiksa
              </span>
            )}
          </div>
        )}
        {staleReport?.staleDefaults.map((entry) => (
          <div key={entry.provider} style={{ marginBottom: 8 }}>
            <RoutingWarning
              onRepair={() => void repairDefault(entry)}
              disabled={repairingDefault !== null || !entry.suggestion}
            >
              Model default {entry.providerLabel} — {entry.model} tidak ada lagi di daftar live.{' '}
              {entry.agents.length} agent tanpa model sendiri akan gagal saat model dipanggil.
              {entry.suggestion
                ? ` Perbaiki menggantinya ke ${entry.suggestion}.`
                : ' Pilih model lain di kartu provider.'}
            </RoutingWarning>
          </div>
        ))}
        {staleIssueCount > 0 && (
          <div className="wrap-gap" style={{ alignItems: 'center', marginBottom: 12 }}>
            <Btn
              className="btn--sm"
              variant="soft"
              onClick={() => setStaleRepairPreview((v) => !v)}
              disabled={repairingStaleAll}
            >
              {staleRepairPreview ? 'Tutup pratinjau' : `Pratinjau perbaiki semua (${stalePlanSize})`}
            </Btn>
            {staleRepairPreview && (
              <Btn
                className="btn--sm"
                variant="primary"
                onClick={() => void applyStaleRepair()}
                disabled={repairingStaleAll || !staleApplySize}
                title={
                  staleApplySize
                    ? undefined
                    : onlyTestedStaleRepairs
                      ? 'Belum ada pengganti yang lolos uji. Uji model di pratinjau dulu.'
                      : 'Tidak ada model pengganti di daftar live untuk routing usang yang terdeteksi.'
                }
              >
                {repairingStaleAll ? 'Memperbaiki…' : onlyTestedStaleRepairs ? 'Terapkan yang lolos uji' : 'Terapkan semua'}
              </Btn>
            )}
          </div>
        )}
        {staleRepairPreview && (
          <div className="stack-sm" style={{ marginBottom: 12 }}>
            {staleRepairItems.map((item) => (
              <div key={item.key} className="wrap-gap" style={{ alignItems: 'center' }}>
                <span className="tiny" style={{ flex: '1 1 240px' }}>
                  {item.label}
                </span>
                <Btn
                  className="btn--sm"
                  onClick={() => void testStaleReplacement(item.key, item.provider, item.model)}
                  disabled={staleRepairTests[item.key]?.status === 'testing' || repairingStaleAll}
                  title={`Uji ${item.model} tanpa mengubah status provider`}
                >
                  {staleRepairTests[item.key]?.status === 'testing' ? 'Menguji…' : 'Uji'}
                </Btn>
                {staleRepairTests[item.key] && staleRepairTests[item.key].status !== 'testing' && (
                  <span
                    className="tiny"
                    title={staleRepairTests[item.key].detail}
                    style={{ color: staleRepairTests[item.key].status === 'ok' ? '#3ef2a4' : '#ff5c6e' }}
                  >
                    {staleRepairTests[item.key].text}
                  </span>
                )}
              </div>
            ))}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={onlyTestedStaleRepairs}
                disabled={repairingStaleAll}
                onChange={(e) => setOnlyTestedStaleRepairs(e.target.checked)}
              />
              Terapkan hanya pengganti yang lolos uji
              {onlyTestedStaleRepairs ? ` (${staleApplySize} dari ${stalePlanSize})` : ''}
            </label>
            <p className="tiny muted" style={{ margin: 0 }}>
              Setiap perubahan dicatat sebagai satu paket dan bisa dibatalkan lewat "Batalkan pencocokan ini".
            </p>
          </div>
        )}
        {lastRun && lastRun.applicable > 0 && (
          <div className="wrap-gap" style={{ alignItems: 'center', marginBottom: 12 }}>
            <span className="tiny muted">
              Pencocokan terakhir {formatRoutingDate(lastRun.savedAt)} · {lastRun.applicable} perubahan bisa dibatalkan
              {lastRun.total > lastRun.applicable ? ` · ${lastRun.total - lastRun.applicable} sudah berubah` : ''}
            </span>
            <Btn className="btn--sm" onClick={() => void undoMatch()} disabled={undoing || matching}>
              {undoing ? 'Mengembalikan…' : 'Batalkan pencocokan ini'}
            </Btn>
          </div>
        )}
        <div className="route-grid">
          {state.agentConfigs.map((c) => (
            <RoutingRow
              key={c.agentId}
              config={c}
              providers={state.providers}
              stale={staleReport?.stale.find((s) => s.agentId === c.agentId)}
              confirmedLive={staleReport?.confirmed.some((entry) => entry.agentId === c.agentId)}
              repairingStale={repairingStaleAgent === c.agentId}
              onRepairStale={() => void repairStaleAgent(c.agentId)}
            />
          ))}
        </div>
      </Panel>

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title="Pratinjau pencocokan model"
        wide
        footer={
          <>
            <Btn variant="soft" onClick={() => setPreview(null)} disabled={matching}>
              Batalkan
            </Btn>
            <Btn
              variant="primary"
              onClick={() => void applyMatch()}
              disabled={matching || previewing || !preview?.changes.length}
            >
              {matching
                ? 'Menerapkan…'
                : preview?.changes.length
                  ? `Terapkan ${preview.changes.length} perubahan`
                  : 'Tidak ada perubahan'}
            </Btn>
          </>
        }
      >
        {preview && (
          <>
            <p className="tiny muted" style={{ margin: 0 }}>
              {preview.changes.length
                ? `${preview.changes.length} agent akan diarahkan ke ${active?.label}. Routing belum diubah sebelum Anda menekan Terapkan.`
                : 'Tidak ada routing yang perlu diubah untuk pilihan ini.'}
            </p>
            <p className="tiny" style={{ margin: 0 }}>
              Dipilih dari{' '}
              <strong>{preview.models.length} model yang tersedia untuk API key ini</strong>{' '}
              {preview.modelsSource === 'live'
                ? '(baru dimuat dari provider, bukan katalog bawaan).'
                : '(deteksi terakhir — daftar langsung tidak bisa dimuat).'}
            </p>
            {preview.modelsNote && (
              <p className="tiny" style={{ margin: 0, color: '#ffd24a' }}>
                {preview.modelsNote}
              </p>
            )}
            <label className="split" style={{ gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={preview.overwrite}
                disabled={previewing || matching}
                onChange={(e) => void loadPreview(e.target.checked)}
              />
              <span className="tiny">Timpa model yang sudah diatur manual</span>
            </label>
            {!preview.overwrite && preview.skipped > 0 && (
              <p className="tiny muted" style={{ margin: 0 }}>
                {preview.skipped} agent dilewati karena sudah punya model sendiri.
              </p>
            )}
            {preview.changes.length > 0 && (
              <table className="table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Model lama</th>
                    <th>Model baru</th>
                    <th>Uji</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.changes.map((c) => (
                    <tr key={c.agentId}>
                      <td>{c.name}</td>
                      <td className="num">{c.previous || '— default provider'}</td>
                      <td className="num" style={{ color: '#cfe7ff' }}>
                        {c.model}
                      </td>
                      <td>
                        <div className="wrap-gap" style={{ alignItems: 'center' }}>
                          <Btn
                            className="btn--sm"
                            onClick={() => void testPreviewModel(c.agentId, c.model)}
                            disabled={modelTests[c.agentId]?.status === 'testing'}
                          >
                            {modelTests[c.agentId]?.status === 'testing' ? 'Menguji…' : 'Uji'}
                          </Btn>
                          {modelTests[c.agentId] && modelTests[c.agentId].status !== 'testing' && (
                            <span
                              className="tiny"
                              title={modelTests[c.agentId].detail}
                              style={{ color: modelTests[c.agentId].status === 'ok' ? '#3ef2a4' : '#ff5c6e' }}
                            >
                              {modelTests[c.agentId].text}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
